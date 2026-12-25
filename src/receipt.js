// Restore the evidence saved by trackSummary for both replay and same-day
// reuse. Missing availability in an older receipt must stay unknown.
export function trackFromReceipt(t) {
  return {
    id: t.id, name: t.name, album: { name: t.album, id: t.albumId }, duration_ms: t.durationMs,
    artists: t.artists.map((name, i) => ({ name, id: t.artistIds?.[i] })), is_playable: t.playable,
    disc_number: t.disc, track_number: t.track, external_ids: { isrc: t.isrc },
  }
}

// A date marker alone cannot establish which playlist was written. Unknown
// outcomes require reconciliation, never an automatic second replacement.
export function successfulReceipt(sync, date = sync?.lastSuccessfulRun?.date) {
  const r = sync?.lastSuccessfulRun
  if (!date || r?.ok !== true || r.date !== date || !sync.playlistId || r.playlistId !== sync.playlistId ||
    (sync.ownerId && r.ownerId && sync.ownerId !== r.ownerId) ||
    !Array.isArray(r.matches) || !Array.isArray(r.unmatched) || !r.matches.length ||
    r.matchedCount !== r.matches.length || r.sourceCount !== r.matches.length + r.unmatched.length ||
    (r.unmatchedCount != null && r.unmatchedCount !== r.unmatched.length)) return
  const validSource = s => /^[1-9]\d*$/.test(s?.id)
  if (!r.unmatched.every(validSource)) return
  let count = 0
  for (const match of r.matches) {
    if (!validSource(match?.source) || !Array.isArray(match.additionalTracks ?? [])) return
    for (const t of [match.spotify, ...match.additionalTracks ?? []]) {
      if (typeof t?.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(t.id) || (t.uri && t.uri !== 'spotify:track:' + t.id)) return
      count++
    }
  }
  if (r.playlistItemCount != null && count !== r.playlistItemCount) return
  return r
}

export function receiptDecision(sync, date) {
  if (successfulReceipt(sync, date)) return 'already-synced'
  if (sync.lastSyncedDate === date || sync.lastSuccessfulRun?.date === date) return 'receipt-unverified'
}
