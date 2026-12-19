import { createHash } from 'node:crypto'

// Only a retrieval hint: every use goes through a fresh, budgeted Spotify ID
// lookup and the current matcher. Never cache misses or reuse a stale verdict.
const VERSION = 1
const TTL = 30 * 24 * 60 * 60_000
const LIMIT = 400
const keyFor = source => createHash('sha256').update(JSON.stringify(source)).digest('hex')
function scopeFor(state) {
  const owner = state.spotify?.profile?.id ?? state.sync.ownerId
  const scope = [state.settings.spotifyClientId || '', state.sync.playlistId || '']
  return owner ? JSON.stringify([...scope, owner]) : scope.join(':')
}
const valid = (entry, now) => Number.isFinite(entry?.at) && entry.at <= now && now - entry.at < TTL &&
  typeof entry.id === 'string' && /^[a-zA-Z0-9]{22}$/.test(entry.id)

export function cachedTrackIds(state, source, now = Date.now()) {
  const cache = state.sync.confirmedTrackHints
  if (cache?.version !== VERSION || cache.scope !== scopeFor(state)) return []
  const entry = cache.entries?.[keyFor(source)]
  return valid(entry, now) ? [entry.id] : []
}

export function saveTrackHints(state, matches, unmatched, now = Date.now()) {
  const previous = state.sync.confirmedTrackHints
  const entries = previous?.version === VERSION && previous.scope === scopeFor(state) ? { ...previous.entries } : {}
  for (const match of matches) {
    if (match.additionalTracks?.length || match.searchDiagnostics?.identityReviewRequired) {
      delete entries[keyFor(match.source)]
      continue
    }
    if (match.searchStage === 'same-day-confirmed') continue
    if (/^[a-zA-Z0-9]{22}$/.test(match.spotify?.id) &&
      match.spotify.uri === `spotify:track:${match.spotify.id}`) {
      entries[keyFor(match.source)] = { id: match.spotify.id, at: now }
    }
  }
  for (const { diagnostics, ...source } of unmatched) delete entries[keyFor(source)]
  state.sync.confirmedTrackHints = { version: VERSION, scope: scopeFor(state), entries: Object.fromEntries(
    Object.entries(entries).filter(([, entry]) => valid(entry, now))
      .sort((a, b) => b[1].at - a[1].at).slice(0, LIMIT)) }
}
