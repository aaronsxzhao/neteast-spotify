import { appendFile, mkdir, mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { newerCloudRelease } from '../src/release-channel.js'

const root = process.cwd()
const pinned = await readFile(path.join(root, 'daily-relay-build.json'), 'utf8')
  .then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return null; throw error })

async function verify(directory) {
  const files = (await readdir(path.join(directory, 'test'))).filter(name => name.endsWith('.test.js'))
  if (!files.length) throw new Error('Cloud tests are missing')
  const options = { cwd: directory, stdio: 'inherit' }
  execFileSync('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], options)
  execFileSync(process.execPath, ['--test', ...files.map(name => `test/${name}`)], options)
}

let selected = root
let selectedBuild = pinned
let updateFailed = false
let staging
try {
  const update = await newerCloudRelease(pinned)
  if (update) {
    staging = await mkdtemp(path.join(process.env.RUNNER_TEMP, 'daily-relay-update-'))
    for (const entry of update.entries) {
      const target = path.join(staging, entry.path)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, entry.content, { flag: 'wx' })
    }
    await verify(staging)
    selected = staging
    selectedBuild = update.release
  }
} catch {
  updateFailed = true
  if (staging) await rm(staging, { recursive: true, force: true })
  console.warn('Daily Relay release check or tests failed. Preparing the installed version.')
}
if (selected === root) await verify(root)
const runtimeLabel = selectedBuild?.version
  ? `${selectedBuild.version} (${selectedBuild.sourceCommit || process.env.GITHUB_SHA})`
  : process.env.GITHUB_SHA
const summary = `Runtime: ${runtimeLabel}${updateFailed ? ' · update unavailable, using installed version' : ''}`
console.log(summary)
await appendFile(process.env.GITHUB_OUTPUT, `directory=${selected}\n`)
await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
