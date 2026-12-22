import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { validatePayload } from './release-channel.js'

export { validatePayload }

// Explicit trust boundary: only runtime modules and cloud tests enter a friend's
// repository. Dependency closure checks fail closed when new modules are added.
const runtime = ['receipt.js', 'reviewed-recordings.js', 'spotify-transport.js', 'catalog-review.js', 'cloud-state.js', 'cloud-policy.js', 'cloud-run.js', 'cloud-audit.js', 'config.js',
  'matcher.js', 'match-cache.js', 'netease.js', 'request-safety.js', 'spotify.js', 'sync.js', 'sync-errors.js',
  'release-channel.js']

export async function buildInfo(root) {
  try { return JSON.parse(await readFile(path.join(root, 'build-info.json'), 'utf8')) }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    return { version: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version, sourceCommit: null }
  }
}

export async function cloudEntries(root, { build, followReleases = false } = {}) {
  const tests = (await readdir(path.join(root, 'test'))).filter(name => name.endsWith('.test.js') &&
    !name.startsWith('installer') && !['review-catchup.test.js', 'review-engine.test.js'].includes(name))
  const fixtures = (await readdir(path.join(root, 'test', 'fixtures'), { withFileTypes: true }))
    .filter(file => file.isFile() && /^[\w-]+\.json$/.test(file.name))
  const files = ['package.json', 'pnpm-lock.yaml', '.github/workflows/daily-sync.yml', 'scripts/prepare-cloud-runtime.js',
    ...runtime.map(name => `src/${name}`), ...tests.map(name => `test/${name}`),
    ...fixtures.map(file => `test/fixtures/${file.name}`)]
  const entries = await Promise.all(files.sort().map(async name => ({ path: name, mode: '100644', type: 'blob',
    content: await readFile(path.join(root, name), 'utf8') })))
  // Installations can use a different timezone. Check every UTC hour and
  // let the preflight enforce the same morning window in their own timezone.
  const workflow = entries.find(entry => entry.path === '.github/workflows/daily-sync.yml')
  workflow.content = installedWorkflow(workflow.content)
  validatePayload(entries)
  const digest = createHash('sha256').update(JSON.stringify(entries)).digest('hex')
  entries.push({ path: 'daily-relay-build.json', mode: '100644', type: 'blob',
    content: JSON.stringify({ ...(build || await buildInfo(root)), followReleases, payloadSha256: digest }, null, 2) + '\n' })
  return entries
}

export function installedWorkflow(text) {
  const cron = /^([ \t]*- cron: ')([0-9,]+) [0-9,*-]+ \* \* \*'$/gm
  if ([...text.matchAll(cron)].length !== 1 || text.match(/- cron:/g)?.length !== 1) throw Error('Unexpected workflow schedule')
  return text.replace(cron, "$1$2 * * * *'").replace('Beijing 06:03–11:48.', 'Installed timezone varies.')
}
