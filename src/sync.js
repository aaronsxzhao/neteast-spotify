import { receiptDecision } from './receipt.js'
import { getDailyRecommendations } from './netease.js'
import { findTrackMatch, sourceSongView, knownTrackIds, pickBestMatch, pickAlternateVersion } from './matcher.js'
import { cachedTrackIds, saveTrackHints } from './match-cache.js'
import { reviewedSequence } from './reviewed-recordings.js'
import { createHash } from 'node:crypto'
import { dateInTimezone, hourInTimezone, resolvePlaylistName } from './config.js'

export { dateInTimezone, hourInTimezone }

// Bound midnight handoff to one normal workflow lifetime. The report keeps
// the day its recommendations were fetched, even if publishing ends later.
const MAX_ROLLOVER_MS = 40 * 60_000

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function sameSource(left, right) {
  return left && Object.keys(right).every(key => JSON.stringify(left[key]) === JSON.stringify(right[key]))
}

function trackUri(track) {
  return /^spotify:track:[a-zA-Z0-9_-]+$/.test(track?.uri) && (!track.id || track.uri === 'spotify:track:' + track.id)
}

function trackSummary(track) {
  if (!trackUri(track)) throw new Error('Invalid Spotify track URI')
  return {
    id: track.id, uri: track.uri, name: track.name,
    artists: (track.artists || []).map(artist => artist.name),
    url: track.external_urls?.spotify, image: track.album?.images?.at(-1)?.url,
    album: track.album?.name, durationMs: track.duration_ms,
    ...(track.album?.id && { albumId: track.album.id }),
    ...(track.artists?.every(a => a.id) && { artistIds: track.artists.map(a => a.id) }),
    ...(typeof track.is_playable === 'boolean' && { playable: track.is_playable }),
    ...(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(track.external_ids?.isrc) && { isrc: track.external_ids.isrc.toUpperCase() }),
    ...(track.disc_number && { disc: track.disc_number }),
    ...(track.track_number && { track: track.track_number }),
  }
}

function validSource(song) {
  const credits = song?.ar ?? song?.artists ?? []
  const duration = song?.dt ?? song?.duration
  return typeof song?.name === 'string' && song.name.trim() && Array.isArray(credits) &&
    credits.every(artist => typeof artist?.name === 'string' && artist.name.trim()) &&
    (duration == null || (Number.isFinite(duration) && duration > 0))
}

// Bind the cursor, ordered decisions and write acknowledgment together.
// This detects torn/local edits. Cloud confidentiality and authentication
// are independently provided by encrypted storage.
function seal(checkpoint) {
  const { digest: checksum, ...fields } = checkpoint
  return digest(fields)
}

function resumable(saved, signature, songs, sources, legacySignature) {
  if (!saved || !Number.isSafeInteger(saved.completed) || saved.completed > songs.length ||
    !Array.isArray(saved.matches) || !Array.isArray(saved.unmatched) ||
    saved.completed !== saved.matches.length + saved.unmatched.length ||
    (saved.itemsWrittenFor && saved.completed !== songs.length) ||
    !saved.matches.every(match => trackUri(match?.spotify) && (match.additionalTracks === undefined ||
      (Array.isArray(match.additionalTracks) && match.additionalTracks.length === 1 &&
        match.searchStage === 'reviewed-parts' && match.additionalTracks.every(trackUri))))) return false
  if (saved.signature === signature) return saved.digest === seal(saved)
  // v2 had no decision checksum. Validate each source against the prefix and
  // re-score the available evidence before reusing a legacy cloud checkpoint.
  if (saved.digest || saved.signature !== legacySignature()) return false
  let hit = 0, miss = 0
  for (let i = 0; i < saved.completed; i++) {
    const match = saved.matches[hit]
    if (sameSource(match?.source, sources[i]) && reusableMatch(songs[i], match)) hit++
    else if (sameSource(saved.unmatched[miss], sources[i])) miss++
    else return false
  }
  return true
}

function reusableMatch(song, { spotify, alternateVersion, additionalTracks }) {
  // A single stored URI never proves a complete sequence. Recheck both
  // components for a new repair. Sealed checkpoints resume as a unit.
  if (!trackUri(spotify) || additionalTracks || reviewedSequence(song)) return false
  // Older reports may have only a URI. Reports with metadata must still pass
  // the current rules, so repairing other tracks cannot preserve an old false match.
  if (!spotify.name || !spotify.artists?.length) return true
  const candidate = { id: spotify.id, name: spotify.name,
    artists: spotify.artists.map(name => ({ name })), album: { name: spotify.album }, duration_ms: spotify.durationMs }
  return Boolean(pickBestMatch(song, [candidate]) || (alternateVersion && pickAlternateVersion(song, [candidate])))
}

export class SyncService {
  #running = null

  constructor(store, spotify, getRecommendations = getDailyRecommendations, onProgress = () => {}, runtime = null) {
    this.store = store
    this.spotify = spotify
    this.getRecommendations = getRecommendations
    this.onProgress = onProgress
    this.runtime = runtime
  }

  progress(phase, fields = {}) {
    try { this.onProgress({ phase, ...fields }) } catch { /* Logging is best effort. */ }
  }

  get running() {
    return this.#running !== null
  }

  run(options = {}) {
    if (this.#running) return this.#running
    this.#running = this.#run(options).finally(() => { this.#running = null })
    return this.#running
  }

  async #run({ scheduled = false, requireExistingPlaylist = false, retryUnmatched = false, retrySourceIds = [],
    previousIds, reviewDate } = {}) {
    const { sync } = this.store.state
    const settings = { ...this.store.state.settings }
    const started = new Date()
    const date = dateInTimezone(settings.timezone, started)
    if (reviewDate && reviewDate !== date) return { skipped: true, reason: 'invalid-review-request' }
    const ownerOf = state => state.spotify.profile?.id ?? state.sync.ownerId
    const owner = ownerOf(this.store.state)
    const initialDestination = sync.playlistId
    const initialCheckpoint = sync.checkpoint
    let playlistId = initialDestination
    let playlistUrl = sync.playlistUrl
    const checkAccount = current => {
      if (current.sync.playlistId !== playlistId || ownerOf(current) !== owner ||
        current.settings.spotifyClientId !== settings.spotifyClientId || !current.spotify.refreshToken ||
        current.settings.neteaseCookie !== settings.neteaseCookie || current.settings.timezone !== settings.timezone) {
        throw new Error('Sync account, timezone or destination changed. Start a fresh sync.')
      }
    }
    const checkDestination = () => {
      const current = this.store.state
      checkAccount(current)
      const now = new Date()
      const today = dateInTimezone(settings.timezone, now)
      // A timezone change between runs can leave a future-dated checkpoint.
      // Replace that stale plan, but never overwrite a newer in-flight batch.
      const checkpoint = current.sync.checkpoint
      if (current.sync.lastSyncedDate > date || current.sync.lastSuccessfulRun?.date > date ||
        (checkpoint?.date > date && (checkpoint !== initialCheckpoint || today !== date)) ||
        (today !== date && (today < date || now - started > MAX_ROLLOVER_MS))) {
        throw Object.assign(new Error('Expired recommendation batch'), { code: 'source-date-changed' })
      }
    }
    this.progress('sync-preflight')
    if (sync.ownerId && sync.ownerId !== owner) throw new Error('Spotify playlist owner changed')
    const receipt = scheduled && receiptDecision(sync, date)
    if (receipt) return { skipped: true, reason: receipt }
    this.spotify.safety?.check()
    if (this.spotify.beginRun) this.spotify.beginRun({ deferCatalogPersistence: true })
    else this.spotify.safety?.beginRun()
    if (!settings.neteaseCookie) throw new Error('Save a NetEase cookie first')
    if (!this.store.state.spotify.refreshToken) throw new Error('Connect Spotify first')
    if (requireExistingPlaylist && !sync.playlistId) throw new Error('Configure the existing Spotify playlist ID')

    const startedAt = started.toISOString()
    if (scheduled) {
      this.progress('save-attempt')
      await this.store.update((data) => { data.sync.lastScheduledAttemptAt = Date.now() })
    }
    try {
      this.progress('netease-fetch')
      const songs = await this.getRecommendations(settings.neteaseCookie)
      if (!Array.isArray(songs) || !songs.length || !songs.every(validSource)) {
        throw Object.assign(new Error('Invalid or empty NetEase recommendations'),
          { source: 'netease', code: 'invalid-response', transient: true })
      }
      // If the fetch itself straddled midnight, the source day is ambiguous.
      if (dateInTimezone(settings.timezone) !== date) {
        return { skipped: true, reason: 'source-date-changed', date }
      }
      // Reuse this exact response for matching. Do not replace an in-progress
      // checkpoint, spend Spotify budget or mark the day done on a stale batch.
      if (previousIds) {
        this.progress('source-check', { sourceCount: songs.length })
        if (!songs.every(song => /^[1-9]\d*$/.test(song.id))) throw new Error('Invalid NetEase recommendation IDs')
        if (songs.every(song => previousIds.has(String(song.id)))) {
          return { skipped: true, reason: 'source-unchanged', date, sourceCount: songs.length }
        }
      }
      const sources = songs.map(sourceSongView)
      this.progress('checkpoint-load', { sourceCount: songs.length })
      const repair = retryUnmatched ? { retrySourceIds: [...new Set(retrySourceIds.map(String))].sort() } : {}
      const plan = digest({ version: 3, date, owner, client: settings.spotifyClientId, songs: sources, ...repair })
      const signatureFor = id => digest([plan, id])
      const legacy = () => digest({ version: 2, date, playlistId, songs: sources, retryUnmatched, retrySourceIds })
      const saved = resumable(sync.checkpoint, signatureFor(playlistId), songs, sources, legacy) ? sync.checkpoint : null
      const matches = [...(saved?.matches || [])]
      const unmatched = [...(saved?.unmatched || [])]
      const saveProgress = async (itemsWrittenFor, destination) => {
        checkDestination()
        const completed = matches.length + unmatched.length
        this.progress('checkpoint-save', { completedSongs: completed, matchedCount: matches.length, unmatchedCount: unmatched.length })
        const id = destination?.id || playlistId
        const next = { signature: signatureFor(id), date, ...repair, completed,
          matches: [...matches], unmatched: [...unmatched], itemsWrittenFor }
        next.digest = seal(next)
        const record = state => {
          checkAccount(state)
          if (destination) {
            state.sync.playlistId = id
            state.sync.playlistUrl = destination.external_urls?.spotify
          }
          state.sync.ownerId = owner
          state.sync.checkpoint = next
          state.sync.searchCache = {}
        }
        // Only replayable, intermediate decisions may share the next durable
        // request reservation. Never defer a destination or a write receipt.
        if (completed > 0 && completed < songs.length && !destination && !itemsWrittenFor &&
          this.store.stageProgress && this.spotify.safety?.store === this.store) {
          await this.store.stageProgress(record)
        } else await this.store.update(record)
      }
      if (!saved) await saveProgress()
      const previous = sync.lastSuccessfulRun
      const sameDayRepair = retryUnmatched && previous?.date === date && previous.playlistId === sync.playlistId
      const reusable = sameDayRepair ? previous.matches || [] : []
      const selected = new Set(repair.retrySourceIds)

      for (let index = saved?.completed || 0; index < songs.length; index++) {
        checkAccount(this.store.state)
        this.progress('matching', { completedSongs: index, sourceCount: songs.length })
        const song = songs[index]
        const source = sources[index]
        // Explicit repair mode only: keep today's already confirmed entries,
        // but re-search if any identity field changed. Never reuse misses.
        const cached = reusable.find(match => sameSource(match.source, source) && reusableMatch(song, match))
        const deferred = !cached && sameDayRepair && selected.size && !selected.has(String(song.id)) &&
          previous.unmatched?.find(miss => sameSource(miss, source))
        if (cached || deferred) {
          if (cached) matches.push({ ...cached, source, searchStage: 'same-day-confirmed' })
          else unmatched.push({ ...deferred, ...source })
          await saveProgress()
          continue
        }
        const diagnostics = {}
        const match = await findTrackMatch(song, (query, limit) => this.spotify.searchTracks(query, limit), diagnostics, {
          allowAlternateVersions: true,
          findAlbumTracks: this.spotify.findAlbumTracks ? (source, budget) => this.spotify.findAlbumTracks(source, budget) : undefined,
          findKnownTracks: this.spotify.findKnownTracks ? (source, budget) => this.spotify.findKnownTracks(source, budget) : undefined,
          knownIds: [...knownTrackIds(song), ...cachedTrackIds(this.store.state, source)].slice(0, 1),
        })
        this.progress('match-result', {
          completedSongs: index + 1, result: match ? 'matched' : 'unmatched',
          queryCount: diagnostics.queryCount, catalogQueryCount: diagnostics.catalogQueryCount,
          albumQueryCount: diagnostics.albumQueryCount, queryBudget: diagnostics.queryBudget,
          knownTrackQueryCount: diagnostics.knownTrackQueryCount,
          queryLimitsApplied: diagnostics.queryLimitsApplied,
          identityReviewRequired: diagnostics.identityReviewRequired,
        })

        if (match) {
          const [spotify, ...additionalTracks] = (match.components || [match.candidate]).map(trackSummary)
          matches.push({
            source,
            spotify,
            ...(additionalTracks.length && { additionalTracks }),
            score: match.score,
            searchStage: match.searchStage,
            searchDiagnostics: match.searchDiagnostics,
            alternateVersion: Boolean(match.alternateVersion),
            substitutionReasons: match.substitutionReasons || [],
          })
        } else {
          unmatched.push({ ...source, diagnostics })
        }
        await saveProgress()
      }

      if (!matches.length) {
        // A terminal empty checkpoint would replay the same empty decision
        // forever. Preserve the last good playlist and allow fresh retrieval.
        await this.store.update(({ sync }) => { delete sync.checkpoint; delete sync.searchCache })
        throw new Error('No confident matches; keeping the existing playlist')
      }

      const uris = [], joined = new Set()
      for (const match of matches) {
        uris.push(match.spotify.uri)
        for (const track of match.additionalTracks || []) {
          joined.add(uris.length)
          uris.push(track.uri)
        }
      }
      const createDestination = async () => {
        checkDestination()
        const playlist = await this.spotify.createPlaylist(resolvePlaylistName(settings.playlistName), settings.playlistPublic)
        if (!playlist?.id) throw new Error('Spotify did not return a playlist ID')
        await saveProgress(undefined, playlist)
        playlistId = playlist.id
        playlistUrl = playlist.external_urls?.spotify
      }
      if (!playlistId) await createDestination()
      checkDestination()
      if (saved?.itemsWrittenFor !== playlistId) {
        this.progress('playlist-write', { matchedCount: matches.length, unmatchedCount: unmatched.length })
        try {
          await this.spotify.replacePlaylist(playlistId, uris, joined)
        } catch (error) {
          if (error.status !== 404 || requireExistingPlaylist || !initialDestination || error.operation === 'authorization') throw error
          await createDestination()
          checkDestination()
          await this.spotify.replacePlaylist(playlistId, uris, joined)
        }
        await saveProgress(playlistId)
      }
      checkDestination()

      const alternateVersionCount = matches.filter(match => match.alternateVersion).length
      this.progress('playlist-metadata')
      await this.spotify.updatePlaylist(playlistId, {
        ...(!reviewDate && { name: resolvePlaylistName(settings.playlistName), public: settings.playlistPublic }),
        description: `NetEase daily recommendations for ${date}. Matched ${matches.length} of ${songs.length} tracks.${alternateVersionCount ? ` Includes ${alternateVersionCount} alternate versions by the same artists.` : ''}`,
      })

      const run = {
        ok: true,
        ...(this.runtime ? { runtime: this.runtime } : {}),
        date,
        startedAt,
        finishedAt: new Date().toISOString(),
        sourceCount: songs.length,
        ...(owner && { ownerId: owner }),
        matchedCount: matches.length,
        playlistItemCount: uris.length,
        unmatchedCount: unmatched.length,
        alternateVersionCount,
        matches,
        unmatched,
        playlistId,
        playlistUrl,
      }
      checkDestination()
      this.progress('save-success')
      await this.store.update((data) => {
        checkAccount(data)
        data.sync.playlistId = playlistId
        data.sync.playlistUrl = playlistUrl
        data.sync.lastSyncedDate = date
        data.sync.lastRun = run
        data.sync.lastSuccessfulRun = run
        saveTrackHints(data, matches, unmatched)
        const now = this.spotify.safety?.now?.() ?? Date.now()
        if (!(data.spotify.retryAfterUntil > now)) delete data.spotify.retryAfterUntil
        if (!(data.spotify.retryNotBefore > now)) {
          delete data.spotify.retryNotBefore
          delete data.spotify.pauseReason
          delete data.spotify.transientFailures
        }
        delete data.sync.checkpoint
        delete data.sync.searchCache
        data.sync.history = [run, ...(data.sync.history || [])].slice(0, 14)
      })
      return run
    } catch (error) {
      if (error.source === 'github-state') throw error
      if (error.code === 'source-date-changed') return { skipped: true, reason: error.code, date }
      const run = {
        ok: false,
        date,
        startedAt,
        finishedAt: new Date().toISOString(),
        error: error.message,
      }
      await this.store.update((data) => {
        data.sync.lastRun = run
        data.sync.history = [run, ...(data.sync.history || [])].slice(0, 14)
      })
      throw error
    }
  }

  shouldRun(date = new Date()) {
    const { settings, spotify, sync } = this.store.state
    if (!settings.scheduleEnabled) return false
    if (!settings.neteaseCookie || !spotify.refreshToken) return false
    const today = dateInTimezone(settings.timezone, date)
    const now = date.getTime()
    if (spotify.retryAfterUntil > now || spotify.retryNotBefore > now) return false
    const attemptedRecently = now - Number(sync.lastScheduledAttemptAt || 0) < 60 * 60_000
    return !attemptedRecently && !receiptDecision(sync, today) && hourInTimezone(settings.timezone, date) >= settings.scheduleHour
  }
}
