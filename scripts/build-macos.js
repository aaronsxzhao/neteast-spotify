import { cp, mkdir, readFile, writeFile, chmod, readdir, stat } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cloudEntries } from '../src/installer-payload.js'
import { copyPortableDependencies } from './portable-dependencies.js'

if (process.platform !== 'darwin') throw new Error('Build this bundle on macOS for the target architecture.')
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const arch = process.arch
if (arch !== 'arm64') throw new Error('The verified release target is macOS arm64.')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const version = process.env.DAILY_RELAY_BUILD_VERSION || pkg.version
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw new Error('Invalid build version')
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
if (execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()) throw new Error('Commit all source changes before building a traceable release')
const build = { version, sourceCommit, architecture: arch, builtAt: new Date().toISOString(), notarized: false }
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const output = path.join(root, 'dist', `Daily-Relay-macOS-${arch}-${stamp}`)
const app = path.join(output, 'Daily Relay.app')
const resources = path.join(app, 'Contents', 'Resources')
const tools = JSON.parse(await readFile(path.join(root, '.build-tools', 'tools.json'), 'utf8'))
await mkdir(path.join(app, 'Contents', 'MacOS'), { recursive: true })
await mkdir(path.join(resources, 'runtime'), { recursive: true })
// Explicit allowlist: never copy the working directory, .git, .data or user state.
// Only the actual deployment tests and fixtures are needed on a friend's Mac.
// Never ship maintainer tools, installer test data, reports or release jobs.
const deployment = await cloudEntries(root, { build })
const files = ['src', 'installer', 'package.json', 'pnpm-lock.yaml', 'README.md',
  'docs/friend-installer.md', 'docs/github-actions.md', 'docs/releases.md',
  'scripts/installer-launcher.js', 'scripts/verify-cloud-payload.js', 'scripts/verify-bundle.js',
  'scripts/prepare-cloud-runtime.js', '.github/workflows/daily-sync.yml',
  ...deployment.map(e => e.path).filter(name => name.startsWith('test/'))]
for (const entry of files) {
  await mkdir(path.dirname(path.join(resources, entry)), { recursive: true })
  await cp(path.join(root, entry), path.join(resources, entry), { recursive: true })
}
await copyPortableDependencies(path.join(root, 'node_modules'), path.join(resources, 'node_modules'))
// Share the existing UI, copying only the served frontend assets (no design sources).
await mkdir(path.join(resources, 'public', 'assets'), { recursive: true })
for (const entry of ['index.html', 'app.js', 'styles.css', 'assets/daily-relay-cover-citypop-no-text.jpg']) {
  await cp(path.join(root, 'public', entry), path.join(resources, 'public', entry))
}
await cp(process.execPath, path.join(resources, 'runtime', 'node'))
await writeFile(path.join(resources, 'build-info.json'), JSON.stringify(build, null, 2) + '\n')
await chmod(path.join(resources, 'runtime', 'node'), 0o755)
// Run from inside the bundle: a homepage-only smoke test misses lazy imports.
// A fake QR key exercises rendering without contacting any music service.
execFileSync(path.join(resources, 'runtime', 'node'), ['--input-type=module', '-e', `
  import { createRequire } from 'node:module';
  import path from 'node:path';
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const api = require('@neteasecloudmusicapienhanced/api');
  require(path.join(path.dirname(require.resolve('@neteasecloudmusicapienhanced/api')), 'util/request.js'));
  const result = await api.login_qr_create({ key: 'offline-packaging-check', qrimg: true, platform: 'web' });
  if (!result.body?.data?.qrimg?.startsWith('data:image/png;base64,')) throw new Error('Packaged QR rendering failed');
`], { cwd: resources, timeout: 30000, stdio: 'pipe', env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' } })
const gh = process.env.DAILY_RELAY_BUILD_GH || tools.gh
if (!gh) throw new Error('Set DAILY_RELAY_BUILD_GH to the verified official gh binary for this architecture.')
await mkdir(path.join(resources, 'vendor'))
await cp(gh, path.join(resources, 'vendor', 'gh'))
await chmod(path.join(resources, 'vendor', 'gh'), 0o755)
await cp(path.join(root, 'packaging', 'NOTICE.txt'), path.join(resources, 'NOTICE.txt'))
await cp(path.join(root, 'packaging', '开始使用.txt'), path.join(output, '开始使用.txt'))
// Include the full redistribution licenses, not only a link to upstream.
for (const [name, filename] of [['GitHub-CLI-LICENSE.txt', process.env.DAILY_RELAY_GH_LICENSE || tools.ghLicense], ['Node-LICENSE.txt', process.env.DAILY_RELAY_NODE_LICENSE || tools.nodeLicense]]) {
  if (!filename) throw new Error(`Missing ${name} for redistribution`)
  await cp(filename, path.join(resources, name))
}
const launcher = '#!/bin/sh\nAPP_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../Resources" && pwd)"\nexec "$APP_ROOT/runtime/node" "$APP_ROOT/scripts/installer-launcher.js"\n'
await writeFile(path.join(app, 'Contents', 'MacOS', 'DailyRelay'), launcher, { mode: 0o755 })
await chmod(path.join(app, 'Contents', 'MacOS', 'DailyRelay'), 0o755)
await writeFile(path.join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleName</key><string>Daily Relay</string><key>CFBundleDisplayName</key><string>Daily Relay</string><key>CFBundleIdentifier</key><string>local.dailyrelay.installer</string><key>CFBundleExecutable</key><string>DailyRelay</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${pkg.version.split('-')[0]}</string><key>CFBundleVersion</key><string>${Number(process.env.GITHUB_RUN_NUMBER) || 3}</string><key>LSUIElement</key><true/><key>LSMinimumSystemVersion</key><string>13.0</string></dict></plist>`)
const forbidden = new Set(['.data', '.git', 'state.json', 'state.enc', 'hosts.yml', 'launcher.json', 'DAILY_RELAY_CONFIG.txt', 'DAILY_RELAY_STATE_KEY.txt'])
async function audit(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (forbidden.has(item.name)) throw new Error(`Private state found in bundle: ${item.name}`)
    if (item.isDirectory()) await audit(path.join(dir, item.name))
  }
}
await audit(app)
// Exercise the actual shipped code, not just the developer checkout.
for (const [script, args] of [['verify-cloud-payload.js', []], ['verify-bundle.js', [resources]]]) {
  execFileSync(path.join(resources, 'runtime', 'node'), [path.join(resources, 'scripts', script), ...args],
    { cwd: resources, timeout: 120000, stdio: 'inherit', env: { PATH: process.env.PATH, NODE_OPTIONS: '', NODE_PATH: '' } })
}
// Ad-hoc signing ensures bundle integrity locally; this is NOT Apple notarization.
execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'pipe' })
const zip = path.join(root, 'dist', `Daily-Relay-${version}-macOS-${arch}.zip`)
try { await stat(zip); throw new Error('Refusing to overwrite an existing versioned installer') } catch (error) { if (error.code !== 'ENOENT') throw error }
execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', output, zip])
const sha256 = createHash('sha256').update(await readFile(zip)).digest('hex')
await writeFile(zip + '.sha256', `${sha256}  ${path.basename(zip)}\n`)
const release = { ...build, zip, checksum: zip + '.sha256', sha256, bytes: (await stat(zip)).size }
await writeFile(path.join(root, 'dist', 'release.json'), JSON.stringify(release, null, 2) + '\n')
console.log(JSON.stringify(release))
