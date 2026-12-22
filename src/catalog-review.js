// Read-only, resumable catalog review. A completed request is evidence, not a
// completed song review: humans still establish identity from these results.
import { createHash } from 'node:crypto'

export function remainingReviewRequests(priorRequests = 0) {
  if (!Number.isSafeInteger(priorRequests) || priorRequests < 0) throw RangeError('Invalid prior request count')
  if (priorRequests >= 50) throw RangeError('Review request budget exhausted')
  return 50 - priorRequests
}

export function reviewJobKey(job) {
  if (!['track', 'album', 'search'].includes(job?.type)) throw Error('Invalid review job type')
  if (job.type !== 'search' && !/^[A-Za-z0-9]{22}$/.test(job.id || '')) throw Error('Invalid catalog ID')
  if (job.type === 'search' && (typeof job.query !== 'string' || !job.query.trim() || job.query.length > 400)) throw Error('Invalid review query')
  const parts = [job.type, job.type === 'search' ? job.query : job.id]
  if (job.offset !== undefined) {
    if (job.type !== 'album' || !Number.isSafeInteger(job.offset) || job.offset < 1 || job.offset > 10000) throw Error('Invalid album offset')
    parts.push(job.offset)
  }
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}
function trackMetadata(t) {
  // Retain release evidence for later checks without saving arbitrary
  // external IDs or inferring an album position from search result order.
  const isrc = t.external_ids?.isrc
  return { id: t.id, name: t.name, duration_ms: t.duration_ms, is_playable: t.restrictions?.reason ? false : t.is_playable,
    ...(typeof isrc === 'string' && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(isrc) && { external_ids: { isrc: isrc.toUpperCase() } }),
    ...(Number.isSafeInteger(t.disc_number) && t.disc_number > 0 && { disc_number: t.disc_number }),
    ...(Number.isSafeInteger(t.track_number) && t.track_number > 0 && { track_number: t.track_number }),
    restrictions: t.restrictions?.reason ? { reason: t.restrictions.reason } : undefined,
    artists: t.artists?.map(a => ({ id: a.id, name: a.name })),
    album: t.album && { id: t.album.id, name: t.album.name } }
}
export async function runCatalogReview(client, { accountId, playlistId, jobs, expectedIds, progress = {}, save = async () => {} }) {
  if (typeof accountId !== 'string' || !accountId.trim() || !/^[A-Za-z0-9]{22}$/.test(playlistId)) {
    throw Error('Expected an account and playlist for review')
  }
  for (const job of jobs) reviewJobKey(job)
  // A previous readback stays historical if this attempt fails identity checks.
  if (expectedIds) delete progress.readback
  if (progress.accountId && progress.accountId !== accountId) throw Error('Review account changed')
  if (progress.playlistId && progress.playlistId !== playlistId) throw Error('Review playlist changed')
  Object.assign(progress, { accountId, playlistId })
  progress.results ||= {}
  try {
    // No writes, no refresh/cooldown bypass. Every call uses the shared client.
    const me = await client.request('/me')
    if (me.id !== accountId) throw Error('Wrong Spotify account')
    const playlist = await client.request(`/playlists/${playlistId}?fields=id,name,owner(id),items(total)`)
    if (playlist.owner?.id !== accountId || playlist.id !== playlistId) throw Error('Wrong playlist owner')
    delete progress.blocked
    progress.requestPlanComplete = false
    progress.verifiedAt = new Date().toISOString()
    progress.playlist = { id: playlist.id, name: playlist.name, total: playlist.items?.total }
    if (expectedIds) {
      if (!Array.isArray(expectedIds) || !expectedIds.length || !expectedIds.every(id => /^[a-zA-Z0-9]{22}$/.test(id))) throw Error('Invalid report IDs')
      const observed = []
      const total = playlist.items?.total
      if (!Number.isSafeInteger(total) || total < 0) throw Error('Missing playlist total')
      while (observed.length < total && total === expectedIds.length) {
        const page = await client.request('/playlists/' + playlistId + '/items?limit=50&offset=' + observed.length)
        if (!page.items?.length || page.offset !== observed.length || page.total !== total) throw Error('Incomplete playlist page')
        observed.push(...page.items.map(row => (row.item || row.track)?.id ?? null))
      }
      progress.readback = { at: progress.verifiedAt, total, observed, expectedIds,
        exact: total === expectedIds.length && observed.length === total && observed.every((id,i) => id === expectedIds[i]) }
      await save(progress)
      if (!progress.readback.exact) throw Error('Playlist mismatch')
    }
    for (const job of jobs) {
      const key = reviewJobKey(job)
      if (progress.results[key]) continue
      let tracks
      if (job.type === 'track') tracks = [await client.request(`/tracks/${job.id}`)]
      else if (job.type === 'search') tracks = await client.searchTracks(job.query, 10)
      else {
        const pending = progress.albumOffsets ||= {}
        const prior = pending[job.id]
        if (job.offset && prior?.offset !== job.offset) throw Error('Unexpected album continuation')
        const album = job.offset ? { id: job.id, name: prior.name,
          tracks: await client.request('/albums/' + job.id + '/tracks?limit=50&offset=' + job.offset) }
          : await client.request('/albums/' + job.id)
        const page = album?.tracks
        const offset = job.offset || 0
        if (album?.id !== job.id || !Array.isArray(page?.items) || (page.offset ?? 0) !== offset ||
          (page.next && !page.items.length) || page.items.some(t => !t?.id || !t.name)) throw Error('Invalid album review response')
        tracks = page.items.map(t => ({ ...t, album: { id: album.id, name: album.name } }))
        const next = offset + tracks.length
        if (page.next || next < page.total) pending[job.id] = { name: album.name, offset: next }
        else delete pending[job.id]
        progress.albumPagesPending = [...new Set([...(progress.albumPagesPending || []).filter(id => id !== job.id), ...Object.keys(pending)])]
      }
      if (tracks.some(t => !t?.id || !t.name)) throw Error('Invalid track review response')
      const request = job.type === 'search' ? { type: job.type, query: job.query } : { type: job.type, id: job.id, ...(job.offset && { offset: job.offset }) }
      progress.results[key] = { job: request, checkedAt: new Date().toISOString(), tracks: tracks.map(trackMetadata) }
      await save(progress)
    }
    delete progress.blocked
    progress.requestPlanComplete = true
    await save(progress)
  } catch (error) {
    progress.requestPlanComplete = false
    progress.blocked = { reason: error.pauseReason || 'verification-failed', retryAt: error.retryAt,
      status: error.status, networkCode: error.networkCode, httpDiagnostic: client.safety?.stats?.lastHttpError, at: new Date().toISOString() }
    await save(progress)
    throw error
  }
  return progress
}

// A fresh authorized review cycle after a persisted deadline is distinct from
// replaying an ambiguous token POST immediately. Never clear safety state.
export async function resumeCatalogReview(client, options, { now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  maxResumes = 2, maxWaitMs = 60 * 60_000, onWait = async () => {} } = {}) {
  const deadline = now() + maxWaitMs
  const progress = options.progress || (options.progress = {})
  for (let resumed = 0; ; resumed++) {
    try {
      await options.beforeCycle?.(resumed)
      const result = await runCatalogReview(client, options)
      delete progress.resume
      await options.save?.(progress)
      return result
    } catch (error) {
      const allowed = error.pauseReason === 'transient-backoff'
      // A 429 ends this invocation. Preserve its provider deadline; no retry.
      if (!allowed || error.status === 429 || !Number.isFinite(error.retryAt) ||
        resumed >= maxResumes || error.retryAt > deadline || now() >= deadline) throw error
      progress.resume = { retryAt: error.retryAt, attempt: resumed + 1, deadline }
      await options.save?.(progress)
      while (now() < error.retryAt) {
        await onWait(progress.resume)
        await sleep(Math.min(30_000, error.retryAt - now()))
      }
      // Same client and budget counters survive every cycle. Completed jobs
      // remain cached; /me and playlist ownership are reverified on resumption.
    }
  }
}
