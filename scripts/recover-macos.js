// A maintainer can replace a missing runner, never a failed build or a test.
// Work from the exact main archive and reuse all release checks and channels.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { api, checkLogin, repository } from './review-context.js'
import { snapshot } from './review-workspace.js'
import { publication } from './release-manifest.js'
import { cloudEntries } from '../src/installer-payload.js'

export function validateRecovery(run, jobs, annotations, sha) {
  const mac = jobs.find(j => j.name === 'release')
  if (run.head_sha !== sha || run.head_branch !== 'main' || run.repository?.full_name !== repository ||
      run.path !== '.github/workflows/release-macos.yml' || run.status !== 'completed' ||
      !Number.isSafeInteger(run.run_number) || !Number.isSafeInteger(run.run_attempt) ||
      !jobs.some(j => j.name === 'cloud' && j.conclusion === 'success') ||
      !mac || mac.conclusion !== 'cancelled' || mac.runner_name || mac.steps?.length ||
      !annotations.some(a => /not acquired by Runner of type hosted/i.test(a.message))) {
    throw Error('Recovery requires a verified cloud release and a cancelled unassigned Mac job')
  }
  return run.run_number + '.' + run.run_attempt
}

async function recover(id) {
  if (!/^\d+$/.test(id) || process.platform !== 'darwin' || process.arch !== 'arm64' ||
      !process.version.startsWith('v22.') || execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim() !== '9.15.9') {
    throw Error('Expected an Actions run ID, Apple Silicon Mac, Node 22 and pnpm 9.15.9')
  }
  const { head, branch, files } = snapshot()
  if (branch !== 'main' || files.length) throw Error('Expected clean main')
  checkLogin()
  const request = path => api('repos/' + repository + '/' + path)
  if (request('git/ref/heads/main').object.sha !== head) throw Error('Main differs')
  const path = 'actions/runs/' + id
  const run = request(path)
  const { jobs } = request(path + '/jobs')
  const mac = jobs.find(j => j.name === 'release')
  const notes = mac ? request('check-runs/' + mac.id + '/annotations') : []
  const sequence = validateRecovery(run, jobs, notes, head)
  const version = JSON.parse(readFileSync('package.json')).version + '-build.' + sequence
  const live = request('releases/tags/cloud-v' + version)
  const entries = await cloudEntries(process.cwd(), { build: { version, sourceCommit: head } })
  publication(live, head, true, new Map([['Daily-Relay-' + version + '-cloud.json', Buffer.from(JSON.stringify(entries))]]))
  mkdirSync('.build-tools', { recursive: true })
  const cwd = mkdtempSync(join(process.cwd(), '.build-tools', 'mac-recovery-'))
  const archive = execFileSync('git', ['archive', head], { maxBuffer: 128 * 1024 * 1024 })
  execFileSync('/usr/bin/tar', ['-xf', '-'], { cwd, input: archive })
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    DAILY_RELAY_BUILD_VERSION: version }
  const runCommand = (cmd, args) => execFileSync(cmd, args, { cwd, env, stdio: 'inherit' })
  runCommand('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'])
  runCommand('pnpm', ['test'])
  for (const script of ['verify-cloud-payload', 'prepare-macos-tools', 'build-macos']) runCommand(process.execPath, ['scripts/' + script + '.js'])
  const current = snapshot()
  if (current.head !== head || current.branch !== branch || current.files.length) throw Error('Checkout changed')
  checkLogin()
  // Pass verified repository facts to the same publisher. It rechecks main and
  // rejects a changed or newer channel. Never carry music credentials.
  Object.assign(env, { GITHUB_REPOSITORY: run.repository.full_name, GITHUB_REF: 'refs/heads/' + run.head_branch,
    GITHUB_SHA: run.head_sha, DAILY_RELAY_RECOVERY_RUN: id })
  runCommand(process.execPath, ['scripts/publish-release.js'])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[3] !== '--publish') throw Error('Explicit --publish required for maintainer recovery')
  await recover(process.argv[2])
}
