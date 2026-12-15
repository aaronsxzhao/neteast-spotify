// Owner's local review only. Keep the dispatch target fixed to this repository.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { decryptState } from '../src/cloud-state.js'
import { cloudGate } from '../src/cloud-policy.js'
import { dateInTimezone, hourInTimezone } from '../src/config.js'

const repository = 'aaronsxzhao/neteast-spotify'
const workflow = 'repos/' + repository + '/actions/workflows/daily-sync.yml'
const timezone = 'Asia/Shanghai'

function api(path, body) {
  const args = body ? ['--method', 'POST', '--input', '-'] : []
  const output = execFileSync(process.env.DAILY_RELAY_GH_PATH || 'gh', ['api', '--hostname', 'github.com', path, ...args], {
    encoding: 'utf8', stdio: 'pipe', timeout: 30_000, maxBuffer: 8_000_000,
    input: body && JSON.stringify(body),
  })
  if (!body) return JSON.parse(output)
}

export function reviewCatchup({ date, owner, playlist, dispatch = false },
  { request = api, directory = '.data', now = () => new Date() } = {}) {
  const clock = now()
  if (date !== dateInTimezone(timezone, clock) || hourInTimezone(timezone, clock) < 18) {
    return { reason: 'outside-review-window' }
  }
  if (!owner || !playlist || request('user').login !== repository.split('/')[0]) throw Error('Wrong identity')
  if (request(workflow).state !== 'active') return { reason: 'workflow-disabled' }
  const runs = request(workflow + '/runs?branch=main&per_page=100').workflow_runs
  if (runs.some(run => run.status !== 'completed')) return { reason: 'workflow-busy' }

  const file = request('repos/' + repository + '/contents/state.enc?ref=daily-relay-state')
  const read = name => readFileSync(join(directory, name), 'utf8').trim()
  const cloud = decryptState(Buffer.from(file.content, 'base64').toString(), read('DAILY_RELAY_STATE_KEY.txt'))
  const local = JSON.parse(read('state.json'))
  if (local.spotify.profile?.id !== owner || local.sync.playlistId !== playlist ||
    cloud.sync.playlistId !== playlist || (cloud.sync.ownerId && cloud.sync.ownerId !== owner) ||
    (cloud.sync.lastSuccessfulRun && cloud.sync.lastSuccessfulRun.playlistId !== playlist)) throw Error('Wrong destination')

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
    const result = reviewCatchup(values)
    console.log(JSON.stringify(result))
    if (result.reason === 'dispatch-unconfirmed') process.exitCode = 1
  } catch {
    console.error('Review catch-up preflight failed. Check GitHub login, state and destination. No dispatch attempted.')
    process.exitCode = 1
  }
}
