import { getDailyRecommendations } from './netease.js'
import { findTrackMatch, sourceSongView, knownTrackIds, pickBestMatch, pickAlternateVersion } from './matcher.js'
import { cachedTrackIds, saveTrackHints } from './match-cache.js'
import { createHash } from 'node:crypto'
import { dateInTimezone, hourInTimezone, resolvePlaylistName } from './config.js'

export { dateInTimezone, hourInTimezone }

function sameSource(left, right) {
  return left.id === right.id && left.name === right.name && left.album === right.album &&
    left.durationMs === right.durationMs && JSON.stringify(left.artists) === JSON.stringify(right.artists)
}

function reusableMatch(song, { spotify, alternateVersion }) {
  if (!spotify?.uri?.startsWith('spotify:track:')) return false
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

  async #run({ scheduled = false, requireExistingPlaylist = false, rejectEmptyMatches = false, retryUnmatched = false, retrySourceIds = [] } = {}) {
    const { settings, sync } = this.store.state
    const date = dateInTimezone(settings.timezone)
    this.progress('sync-preflight')
    if (scheduled && sync.lastSyncedDate === date) return { skipped: true, reason: 'already-synced' }
    this.spotify.safety?.check()
    if (this.spotify.beginRun) this.spotify.beginRun({ deferCatalogPersistence: true })
    else this.spotify.safety?.beginRun()
    if (!settings.neteaseCookie) throw new Error('Save a NetEase cookie first')
    if (!this.store.state.spotify.refreshToken) throw new Error('Connect Spotify first')
    if (requireExistingPlaylist && !sync.playlistId) throw new Error('Configure the existing Spotify playlist ID')

    const startedAt = new Date().toISOString()
    if (scheduled) {
      this.progress('save-attempt')
      await this.store.update((data) => { data.sync.lastScheduledAttemptAt = Date.now() })
    }
    try {
      this.progress('netease-fetch')
      const songs = await this.getRecommendations(settings.neteaseCookie)
      const sources = songs.map(sourceSongView)
      this.progress('checkpoint-load', { sourceCount: songs.length })
      const signature = createHash('sha256').update(JSON.stringify({ version: 2, date,
        playlistId: sync.playlistId, songs: sources, retryUnmatched, retrySourceIds })).digest('hex')
      if (sync.checkpoint?.signature !== signature) {
        await this.store.update(state => {
          state.sync.checkpoint = { signature, date, completed: 0, matches: [], unmatched: [] }
          state.sync.searchCache = {}
        })
      }
      const checkpoint = this.store.state.sync.checkpoint
      const matches = [...checkpoint.matches]
      const unmatched = [...checkpoint.unmatched]
      const saveProgress = async completed => {
        this.progress('checkpoint-save', { completedSongs: completed, matchedCount: matches.length, unmatchedCount: unmatched.length })
        await this.store.update(state => {
          state.sync.checkpoint = { signature, date, completed, matches: [...matches], unmatched: [...unmatched] }
          state.sync.searchCache = {}
        })
      }
      const previous = sync.lastSuccessfulRun
      const sameDayRepair = retryUnmatched && previous?.date === date && previous.playlistId === sync.playlistId
      const reusable = sameDayRepair ? previous.matches || [] : []
      const selected = new Set(retrySourceIds.map(String))

      for (let index = checkpoint.completed; index < songs.length; index++) {
        this.progress('matching', { completedSongs: index, sourceCount: songs.length })
        const song = songs[index]
        const source = sources[index]
        // Explicit repair mode only: keep today's already confirmed entries,
        // but re-search if any identity field changed. Never reuse misses.
        const cached = reusable.find(match => sameSource(match.source, source) && reusableMatch(song, match))
        if (cached) {
          matches.push({ ...cached, source, searchStage: 'same-day-confirmed' })
          await saveProgress(index + 1)
          continue
        }
        const deferred = sameDayRepair && selected.size && !selected.has(String(song.id)) &&
          previous.unmatched?.find(miss => sameSource(miss, source))
        if (deferred) {
          unmatched.push({ ...deferred, ...source })
          await saveProgress(index + 1)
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
          matches.push({
            source,
            spotify: {
              id: match.candidate.id,
              uri: match.candidate.uri,
              name: match.candidate.name,
              artists: (match.candidate.artists || []).map((artist) => artist.name),
              url: match.candidate.external_urls?.spotify,
              image: match.candidate.album?.images?.at(-1)?.url,
              album: match.candidate.album?.name,
              durationMs: match.candidate.duration_ms,
            },
            score: match.score,
            searchStage: match.searchStage,
            searchDiagnostics: match.searchDiagnostics,
            alternateVersion: Boolean(match.alternateVersion),
            substitutionReasons: match.substitutionReasons || [],
          })
        } else {
          unmatched.push({ ...source, diagnostics })
        }
        await saveProgress(index + 1)
      }

      if (rejectEmptyMatches && matches.length === 0) throw new Error('No confident matches; keeping the existing playlist')

      let playlistId = sync.playlistId
      let playlistUrl = sync.playlistUrl
      if (!playlistId) {
        const playlist = await this.spotify.createPlaylist(resolvePlaylistName(settings.playlistName), settings.playlistPublic)
        playlistId = playlist.id
        playlistUrl = playlist.external_urls?.spotify
      }

      if (this.store.state.sync.checkpoint.itemsWrittenFor !== playlistId) {
        this.progress('playlist-write', { matchedCount: matches.length, unmatchedCount: unmatched.length })
        const uris = matches.map(match => match.spotify.uri)
        try {
          await this.spotify.replacePlaylist(playlistId, uris)
        } catch (error) {
          if (error.status !== 404 || requireExistingPlaylist) throw error
          const playlist = await this.spotify.createPlaylist(resolvePlaylistName(settings.playlistName), settings.playlistPublic)
          playlistId = playlist.id
          playlistUrl = playlist.external_urls?.spotify
          await this.spotify.replacePlaylist(playlistId, uris)
        }
        await this.store.update(state => { state.sync.checkpoint.itemsWrittenFor = playlistId })
      }

      const alternateVersionCount = matches.filter(match => match.alternateVersion).length
      this.progress('playlist-metadata')
      await this.spotify.updatePlaylist(playlistId, {
        name: resolvePlaylistName(settings.playlistName),
        public: settings.playlistPublic,
        description: `NetEase daily recommendations for ${date}. Matched ${matches.length} of ${songs.length} tracks.${alternateVersionCount ? ` Includes ${alternateVersionCount} alternate versions by the same artists.` : ''}`,
      })

      const run = {
        ok: true,
        ...(this.runtime ? { runtime: this.runtime } : {}),
        date,
        startedAt,
        finishedAt: new Date().toISOString(),
        sourceCount: songs.length,
        matchedCount: matches.length,
        unmatchedCount: unmatched.length,
        alternateVersionCount,
        matches,
        unmatched,
        playlistId,
        playlistUrl,
      }
      this.progress('save-success')
      await this.store.update((data) => {
        data.sync.playlistId = playlistId
        data.sync.playlistUrl = playlistUrl
        data.sync.lastSyncedDate = date
        data.sync.lastRun = run
        data.sync.lastSuccessfulRun = run
        saveTrackHints(data, matches, unmatched)
        delete data.spotify.retryAfterUntil
        delete data.spotify.retryNotBefore
        delete data.spotify.pauseReason
        delete data.spotify.transientFailures
        delete data.sync.checkpoint
        delete data.sync.searchCache
        data.sync.history = [run, ...(data.sync.history || [])].slice(0, 14)
      })
      return run
    } catch (error) {
      if (error.source === 'github-state') throw error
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
    const attemptedRecently = Date.now() - Number(sync.lastScheduledAttemptAt || 0) < 60 * 60_000
    return !attemptedRecently && sync.lastSyncedDate !== today && hourInTimezone(settings.timezone, date) >= settings.scheduleHour
  }
}
