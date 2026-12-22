import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { readJson, records } from './review-storage.js'
import { repository } from './review-context.js'

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trimEnd()
}
export function snapshot() {
  const remote = git('remote', 'get-url', 'origin').replace(/\.git$/, '')
  if (!['https://github.com/', 'git@github.com:', 'ssh://git@github.com/'].some(p => remote === p + repository)) throw Error('Wrong repository')
  return {
    branch: git('branch', '--show-current'),
    branches: git('for-each-ref', '--format=%(refname)', 'refs/heads/').split('\n'),
    files: git('status', '--porcelain=v1', '--untracked-files=all').split('\n').filter(Boolean),
    head: git('rev-parse', 'HEAD'),
  }
}

export function changes(before, after) {
  return { addedBranches: after.branches.filter(r => !before.branches.includes(r)),
    changed: after.files.filter(f => !before.files.includes(f)),
    missing: before.files.filter(f => !after.files.includes(f)),
    branch: after.branch, head: after.head }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , mode, id] = process.argv
    if (!/^[\w-]+$/.test(id || '') || !['start', 'finish'].includes(mode)) throw Error('Invalid parameters')
    const file = join(records, 'workspace-' + id + '.json')
    const current = snapshot()
    if (mode === 'start') {
      writeFileSync(file, JSON.stringify(current), { flag: 'wx', mode: 0o600 })
      console.log(JSON.stringify(current))
      if (current.branch !== 'main' || current.files.length) process.exitCode = 2
    } else {
      const delta = changes(readJson(file), current)
      console.log(JSON.stringify(delta))
      if (delta.branch !== 'main' || delta.addedBranches.length || delta.changed.length || delta.missing.length) process.exitCode = 2
    }
  } catch {
    console.error('Could not verify workspace, origin or unique baseline ID.')
    process.exitCode = 1
  }
}
