import { resolve } from 'node:path'
import { dateInTimezone } from '../src/config.js'
import { Store } from '../src/store.js'
import { SpotifyClient } from '../src/spotify.js'
import { resumeCatalogReview } from '../src/catalog-review.js'
import { successfulReceipt } from '../src/receipt.js'
import { inspection, timezone } from './review-context.js'
import { records, exclusive, readJson, atomicWrite, reviewBudget } from './review-storage.js'

async function run() {
  const [planFile, progressFile] = process.argv.slice(2)
  if (!planFile || !progressFile || resolve(planFile) === resolve(progressFile) ||
      ![planFile, progressFile].every(f => resolve(f).startsWith(resolve(records) + '/') &&
        /^[\w-]+\.json$/.test(resolve(f).slice(resolve(records).length + 1))) ||
      /^(review-backlog|http-.*|catchup-.*)\.json$/.test(resolve(progressFile).split('/').pop())) throw Error('Invalid private paths')
  const plan = readJson(planFile)
  const progress = readJson(progressFile, {})
  if (Object.keys(progress).length && (!progress.accountId || !progress.playlistId)) throw Error('Not a progress file')
  const date = dateInTimezone(timezone)
  const budget = reviewBudget(records, plan.priorRequests)
  const destination = { owner: plan.accountId, playlist: plan.playlistId }
  const guard = () => {
    const { sync, busy, retryAt } = inspection(destination)
    if (busy || retryAt || dateInTimezone(timezone) !== date) {
      throw Object.assign(Error('Blocked'), { retryAt, pauseReason: busy ? 'sync-busy' : 'review-paused' })
    }
    return successfulReceipt(sync, date)
  }
  const report = guard()
  if (plan.readback && !report) throw Error('No current receipt')
  const expectedIds = plan.readback ? report.matches.flatMap(m => [m.spotify, ...m.additionalTracks || []].map(t => t.id)) : undefined
  const store = new Store({ directory: resolve('.data') })
  await store.load()
  const client = new SpotifyClient(store, undefined, { reserveRequest: budget.reserve, minIntervalMs: 8000 })
  try {
    await resumeCatalogReview(client, { accountId: plan.accountId, playlistId: plan.playlistId, jobs: plan.jobs,
      expectedIds, progress, beforeCycle: (attempt) => {
        if (budget.count + 2 + Number(!!expectedIds) > 50) throw Object.assign(Error('Budget'), { pauseReason: 'review-budget' })
        if (attempt && guard()?.finishedAt !== report?.finishedAt) throw Error('Report changed')
      }, save: async value => {
        atomicWrite(progressFile, value)
        console.log(JSON.stringify({ completedJobs: Object.keys(value.results || {}).length, planComplete: value.requestPlanComplete,
          pendingAlbums: value.albumPagesPending?.length, readbackExact: value.readback?.exact, blocked: value.blocked }))
      } }, { onWait: async resume => console.log(JSON.stringify({ waitingForResume: resume })) })
  } finally { console.log(JSON.stringify({ ...client.safety.stats, reservedToday: budget.count })) }
}

try { await exclusive(records, run) }
catch (e) {
  console.error(JSON.stringify({ reason: e.pauseReason || (e.code === 'EEXIST' ? 'review-locked' : 'verification-failed'),
    retryAt: e.retryAt, status: e.status, networkCode: e.networkCode }))
  process.exitCode = 1
}
