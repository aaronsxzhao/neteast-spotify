import { appendFile, readFile } from 'node:fs/promises'
import { CloudStore, GitHubState, parseConfig } from './cloud-state.js'
import { SpotifyClient, spotifyFetch } from './spotify.js'
import { dateInTimezone, hourInTimezone } from './config.js'
import { cloudGate, runCloudSync, cloudRunSummary } from './cloud-policy.js'
import { migrateRequestBudget } from './request-safety.js'
import { createCloudAudit } from './cloud-audit.js'
import { safeFailureDetails } from './sync-errors.js'

const audit = createCloudAudit()
let phase = 'config'
function progress(details) {
  phase = details.phase
  audit('app-stage', details)
}

function mask(value) {
  if (typeof value !== 'string' || !value) return
  console.log(`::add-mask::${value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`)
}

async function main() {
  audit('app-start', { phase })
  mask(process.env.DAILY_RELAY_CONFIG)
  mask(process.env.DAILY_RELAY_STATE_KEY)
  const config = parseConfig(process.env.DAILY_RELAY_CONFIG)
  mask(config.spotifyRefreshToken)
  mask(config.neteaseCookie)
  for (const cookie of config.neteaseCookie.split(';')) {
    const value = cookie.slice(cookie.indexOf('=') + 1).trim()
    // Non-secret flags like 0 and / would corrupt every date and URL in logs.
    if (value.length >= 8) mask(value)
  }
  const remote = new GitHubState({ repository: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN, commit: process.env.GITHUB_SHA,
    onDiagnostic: fields => audit('state-storage', fields) })
  const store = new CloudStore(config, process.env.DAILY_RELAY_STATE_KEY, remote)
  const options = {
    force: process.env.FORCE_SYNC === 'true',
    reviewDate: process.env.REVIEW_DATE,
    scheduledTrigger: process.env.GITHUB_EVENT_NAME === 'schedule',
    recoveryOnly: process.env.RECOVERY_ONLY === 'true',
    retryUnmatched: process.env.RETRY_UNMATCHED === 'true',
    retrySourceIds: (process.env.RETRY_SOURCE_IDS || '').split(',').map(id => id.trim()).filter(Boolean),
    onDecision: details => audit('policy-decision', details),
  }
  progress({ phase: 'state-load' })
  const preflight = process.argv.includes('--preflight')
  await store.load({ readOnly: preflight })
  if (preflight) {
    const gate = cloudGate(store.state, { ...options, applyBudgetMigration: true })
    audit('preflight-result', { result: gate.skipped ? 'skipped' : 'eligible', reason: gate.reason, retryAt: gate.retryAt })
    audit('state-request-metrics', remote.stats)
    if (gate.skipped) {
      const summary = cloudRunSummary(gate)
      console.log(summary)
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
    }
    await appendFile(process.env.GITHUB_OUTPUT, `proceed=${!gate.skipped}\n`)
    return
  }
  progress({ phase: 'state-migration' })
  await migrateRequestBudget(store)
  mask(store.state.spotify.refreshToken)
  const spotify = new SpotifyClient(store, async (url, options) => {
    const response = await spotifyFetch(url, options)
    if (url === 'https://accounts.spotify.com/api/token') {
      const result = await response.clone().json().catch(() => ({}))
      mask(result.access_token)
      mask(result.refresh_token)
    }
    return response
  }, options.reviewDate ? { minIntervalMs: 8000 } : {})
  const build = await readFile(new URL('../daily-relay-build.json', import.meta.url), 'utf8')
    .then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return {}; throw error })
  const runtime = { version: build.version, sourceCommit: build.sourceCommit || process.env.GITHUB_SHA }
  const { SyncService } = await import('./sync.js')
  const { getDailyRecommendations } = await import('./netease.js')
  const sync = new SyncService(store, spotify, async (cookie) => {
    // The upstream library logs raw error objects/cookies. This standalone job
    // emits only our sanitized failure, never the provider's debug payload.
    const methods = ['log', 'info', 'warn', 'error', 'debug']
    const originals = methods.map((name) => console[name])
    for (const name of methods) console[name] = () => {}
    try { return await getDailyRecommendations(cookie) }
    finally { methods.forEach((name, index) => { console[name] = originals[index] }) }
  }, progress, runtime)
  progress({ phase: 'policy', date: dateInTimezone(store.state.settings.timezone),
    localHour: hourInTimezone(store.state.settings.timezone), timezone: store.state.settings.timezone,
    lastSyncedDate: store.state.sync.lastSyncedDate })
  let run
  try { run = await runCloudSync(sync, options) } finally {
    const { requests, cacheHits, retries, lastStatus, lastOperation, lastHttpError } = spotify.safety.stats
    if (lastHttpError) console.log(`Spotify HTTP diagnostic: ${JSON.stringify(lastHttpError)}`)
    console.log(`Spotify request metrics: requests=${requests}, cachedQueries=${cacheHits}, retries=${retries}, lastOperation=${lastOperation ?? 'none'}, lastStatus=${lastStatus ?? 'none'}, completedSongs=${run?.sourceCount ?? store.state.sync.checkpoint?.completed ?? 0}.`)
    audit('request-metrics', { requests, cacheHits, retries, status: lastStatus })
    audit('state-request-metrics', remote.stats)
  }
  audit('app-result', { phase, result: run.paused ? 'paused' : run.skipped ? 'skipped' : 'success',
    reason: run.reason, retryAt: run.retryAt, date: run.date, sourceCount: run.sourceCount,
    matchedCount: run.matchedCount, unmatchedCount: run.unmatchedCount, completedSongs: run.completedSongs })
  progress({ phase: 'summary' })
  const summary = cloudRunSummary(run)
  console.log(summary)
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
  audit('app-end', { result: run.paused ? 'paused' : run.skipped ? 'skipped' : 'success' })
}

main().catch((error) => {
  const failure = safeFailureDetails(error)
  audit('app-end', { phase, result: 'failed', status: error.status, ...failure, operation: error.operation, code: error.code })
  // Provider errors may embed private request data. Public logs only get a code.
  if (error.source === 'github-state') {
    console.error(`Daily Relay stopped: GitHub state storage ${error.operation} failed (${error.status || 'network'}; ${error.code}). Saved checkpoint retained; this is not a Spotify cooldown. A fresh run must reload cloud state.`)
  } else if (failure.failureKind === 'program-error') {
    console.error(`Daily Relay stopped: internal ${failure.errorType} during ${phase}. Fix the code before retrying; no provider cooldown was created for this error. Saved progress retained.`)
  } else if (failure.failureKind === 'authorization-required') {
    console.error(`Daily Relay stopped: ${failure.source} authorization requires attention. Reconnect the account; this is not a transient network failure.`)
  } else console.error(`Daily Relay failed (${failure.failureKind}; ${Number.isFinite(error.status) ? error.status : 'Error'}) during ${phase}. Saved progress retained; inspect the bounded failure classification before retrying.`)
  if (Number.isFinite(error.retryAfterSeconds)) console.error(`Provider cooldown: retry after ${error.retryAfterSeconds} seconds.`)
  if (Number.isFinite(error.retryAt)) audit('retry-state', { reason: error.pauseReason, retryAt: new Date(error.retryAt).toISOString() })
  process.exitCode = 1
})
