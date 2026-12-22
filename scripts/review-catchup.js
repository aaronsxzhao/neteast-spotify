// Owner's local review only. Keep the dispatch target fixed to this repository.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { cloudGate, inMorningWindow } from '../src/cloud-policy.js'
import { dateInTimezone } from '../src/config.js'

import { snapshot } from './review-workspace.js'
import { api, checkLogin, readDestination, repository, workflow, timezone } from './review-context.js'

export function reviewCatchup({ date, owner, playlist, dispatch = false },
  { request = api, directory = '.data', now = () => new Date() } = {}) {
  const clock = now()
  if (date !== dateInTimezone(timezone, clock) || !inMorningWindow(timezone, clock)) {
    return { reason: 'outside-review-window' }
  }
  checkLogin(request)
  if (request(workflow).state !== 'active') return { reason: 'workflow-disabled' }
  const runs = request(workflow + '/runs?branch=main&per_page=100').workflow_runs
  if (runs.some(run => run.status !== 'completed')) return { reason: 'workflow-busy' }

  const { cloud, local } = readDestination({ owner, playlist }, request, directory)
  for (const { sync, spotify } of [cloud, local]) {
    const gate = cloudGate({ sync, spotify, settings: { timezone } }, { reviewDate: date }, now())
    if (gate.skipped) return { reason: gate.reason, retryAt: gate.retryAt }
  }
  if (!dispatch) return { reason: 'eligible-dry-run' }

  // Reserve the one daily attempt before POST. A timeout can mean GitHub
  // accepted the request. Never repeat it just because the response was lost.
  const records = join(directory, 'catalog-review', 'records')
  mkdirSync(records, { recursive: true, mode: 0o700 })
  try {
    writeFileSync(join(records, 'catchup-' + date + '.json'), JSON.stringify({ date, reservedAt: now() }),
      { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code === 'EEXIST') return { reason: 'already-attempted' }
    throw error
  }
  try {
    request(workflow + '/dispatches', { ref: 'main', inputs: { review_date: date, force: false, retry_unmatched: false } })
    return { reason: 'submitted' }
  } catch {
    return { reason: 'dispatch-unconfirmed' }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      date: { type: 'string' }, owner: { type: 'string' }, playlist: { type: 'string' }, dispatch: { type: 'boolean' },
    } })
    if (values.dispatch) {
      const local = snapshot()
      if (local.branch !== 'main' || local.files.length || local.head !== api('repos/' + repository + '/git/ref/heads/main').object.sha) {
        throw Error('Catch-up requires a clean, current main')
      }
    }
    const result = reviewCatchup(values)
    console.log(JSON.stringify(result))
    if (result.reason === 'dispatch-unconfirmed') process.exitCode = 1
  } catch {
    console.error('Review catch-up preflight failed. Check GitHub login, state and destination. No dispatch attempted.')
    process.exitCode = 1
  }
}
