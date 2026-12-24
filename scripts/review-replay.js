import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pickBestMatch, pickAlternateVersion, findTrackMatch } from '../src/matcher.js'
import { reviewedSequence } from '../src/reviewed-recordings.js'
import { records, readJson } from './review-storage.js'

export function sourceSong(s) {
  return { id: s.id, name: s.name, dt: s.durationMs, tns: s.titles,
    ar: s.artists.map((name,i) => ({ name, alia: s.artistNames?.[i] })),
    al: { name: s.album, tns: s.albumNames } }
}

export function tracksFor(owner, playlist, directories = [join(records, '..'), records]) {
  const tracks = new Map()
  for (const directory of directories) {
    for (const name of readdirSync(directory).filter(n => n.endsWith('.json'))) {
      const progress = readJson(join(directory, name))
      if (progress.accountId !== owner || progress.playlistId !== playlist) continue
      for (const row of Object.values(progress.results || {})) {
        for (const track of row.tracks || []) {
          if (!track.id || typeof track.is_playable !== 'boolean') continue
          const old = tracks.get(track.id)
          if (!old || old.checkedAt < row.checkedAt || (old.checkedAt === row.checkedAt && !track.is_playable)) {
            tracks.set(track.id, { ...track, checkedAt: row.checkedAt })
          }
        }
      }
    }
  }
  return tracks
}

async function check(source, ids, pool, expectedAlternate) {
  if (!ids?.length || !pool.length) return false
  if (reviewedSequence(source)) {
    const result = await findTrackMatch(source, async () => [], {}, {
      findKnownTracks: async (_, o) => o.ids.filter(id => o.takeQuery()).map(id => pool.find(t => t.id === id)).filter(Boolean),
    })
    return result?.components?.map(t => t.id).join(',') === ids.join(',')
  }
  const result = pickBestMatch(source, pool) || pickAlternateVersion(source, pool)
  if (expectedAlternate != null && Boolean(result?.alternateVersion) !== expectedAlternate) return false
  return Boolean(result && ids.includes(result.candidate.id))
}

export async function replay(ledger, report, { owner, playlist }, tracks = tracksFor(owner, playlist)) {
  const failures = []
  let historical = 0, today = 0
  for (const e of ledger.entries) {
    if (e.status !== 'verified-playable-offline-recovery-tested') continue
    const ids = e.verifiedCandidateIds || e.verifiedCandidates?.map(t => t.id) || e.candidateIds
    const pool = ids?.map(id => tracks.get(id)).filter(t => t?.is_playable === true && !t.restrictions?.reason) || []
    if (!await check(e.source, ids, pool, e.recoveryAlternate)) failures.push({ id: e.sourceId, group: 'history', available: pool.length })
    else historical++
  }
  for (const m of report?.matches || []) {
    const pool = [m.spotify, ...m.additionalTracks || []].map(t => ({
      id: t.id, name: t.name, album: { name: t.album, id: t.albumId }, duration_ms: t.durationMs,
      artists: t.artists.map((name,i) => ({ name, id: t.artistIds?.[i] })), is_playable: t.playable,
      disc_number: t.disc, track_number: t.track, external_ids: { isrc: t.isrc },
    }))
    if (!await check(sourceSong(m.source), pool.map(t => t.id), pool)) failures.push({ id: m.source.id, group: 'receipt' })
    else today++
  }
  return { historical, today, failures }
}
