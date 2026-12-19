import { createHash, randomBytes } from 'node:crypto'
import { SPOTIFY_REDIRECT_URI, SPOTIFY_SCOPES } from './config.js'
import { RequestSafety } from './request-safety.js'

const API_BASE = 'https://api.spotify.com/v1'
const ACCOUNTS_BASE = 'https://accounts.spotify.com'

function base64url(value) {
  return Buffer.from(value).toString('base64url')
}

async function readResponse(response) {
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function invalidReply(operation) {
  throw Object.assign(new Error('Invalid Spotify ' + operation + ' response'), {
    source: 'spotify', code: 'invalid-response', transient: true,
  })
}

function items(page) {
  if (!Array.isArray(page?.items)) invalidReply('catalog')
  const records = page.items.filter(item => item != null)
  if (page.items.length && !records.length) invalidReply('catalog')
  return records
}

// Signing out or changing client must not reset request reservations or 429s.
export function clearSpotifySession(state) {
  state.setupSpotifyUserId ||= state.spotify.profile?.id
  for (const key of ['oauth', 'profile', 'accessToken', 'refreshToken', 'scope', 'expiresAt', 'connectedAt']) {
    delete state.spotify[key]
  }
  if (state.sync) {
    delete state.sync.checkpoint
    delete state.sync.searchCache
  }
}

function projectCredits(item, kind) {
  if (typeof item?.id !== 'string' || !item.id.trim() || typeof item.name !== 'string' || !item.name.trim() ||
    (item.artists != null && (!Array.isArray(item.artists) ||
      item.artists.some(artist => typeof artist?.name !== 'string' || !artist.name.trim())))) invalidReply(kind)
  return { id: item.id, name: item.name, artists: item.artists?.map(({ id, name }) => ({ id, name })) }
}

function artwork(images) {
  const url = Array.isArray(images) && images.at(-1)?.url
  return typeof url === 'string' ? [{ url }] : undefined
}

function projectTrack(track) {
  const credits = projectCredits(track, 'track')
  if ((track.album?.name != null && typeof track.album.name !== 'string') ||
    (track.duration_ms != null && (!Number.isFinite(track.duration_ms) || track.duration_ms <= 0)) ||
    (track.is_playable != null && typeof track.is_playable !== 'boolean')) invalidReply('track')
  return {
    ...credits, uri: track.uri, duration_ms: track.duration_ms,
    ...(Number.isSafeInteger(track.disc_number) && track.disc_number > 0 && { disc_number: track.disc_number }),
    ...(Number.isSafeInteger(track.track_number) && track.track_number > 0 && { track_number: track.track_number }),
    is_playable: track.restrictions?.reason ? false : track.is_playable,
    album: { id: track.album?.id, name: track.album?.name, images: artwork(track.album?.images) },
    external_urls: { spotify: track.external_urls?.spotify },
    external_ids: track.external_ids?.isrc ? { isrc: track.external_ids.isrc } : undefined,
  }
}

export { spotifyFetch } from './spotify-transport.js'
import { spotifyFetch } from './spotify-transport.js'

export class SpotifyClient {
  // Only used by one client/run. Encrypted checkpoint cache below survives a
  // pause mid-song; memory avoids re-reading a shared album for later songs.
  #catalog = new Map()
  #refreshing = null
  constructor(store, fetchImpl = spotifyFetch, safetyOptions = {}) {
    this.store = store
    this.safety = new RequestSafety(store, safetyOptions)
    this.fetch = (url, options, beforeSend) => this.safety.fetch(fetchImpl, url, options, beforeSend)
  }

  beginRun({ deferCatalogPersistence = false } = {}) {
    this.#catalog = new Map()
    this.deferCatalogPersistence = deferCatalogPersistence
    this.safety.beginRun()
  }

  async beginAuthorization(action = null) {
    const clientId = this.store.state.settings.spotifyClientId
    if (!clientId) throw new Error('Save a Spotify Client ID first')

    const verifier = base64url(randomBytes(64))
    const challenge = base64url(createHash('sha256').update(verifier).digest())
    const state = base64url(randomBytes(24))
    await this.store.update((data) => {
      data.spotify.oauth = { verifier, state, action, createdAt: Date.now() }
    })

    const query = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
      scope: SPOTIFY_SCOPES.join(' '),
      show_dialog: 'true',
    })
    return `${ACCOUNTS_BASE}/authorize?${query}`
  }

  async completeAuthorization(code, state) {
    const oauth = this.store.state.spotify.oauth
    if (!oauth || oauth.state !== state || Date.now() - oauth.createdAt > 10 * 60_000) {
      throw new Error('Spotify login state is invalid or expired; please try connecting again')
    }

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
      client_id: this.store.state.settings.spotifyClientId,
      code_verifier: oauth.verifier,
    })
    const checkPending = (data = this.store.state) => {
      if (data.spotify.oauth?.state !== state || data.settings.spotifyClientId !== body.get('client_id')) throw new Error('Spotify login changed')
    }
    const result = await this.#token(body, checkPending)
    if (!result.refresh_token) invalidReply('authorization')
    // Do not expose new credentials alongside an old account's destination
    // while /me is pending or if verification fails.
    const response = await this.fetch(API_BASE + '/me', { headers: { authorization: 'Bearer ' + result.access_token } }, checkPending)
    const profile = await readResponse(response)
    if (!response.ok) throw Object.assign(new Error('Spotify profile verification failed'), { source: 'spotify', status: response.status })
    if (!profile?.id) invalidReply('profile')
    await this.store.update(data => {
      checkPending(data)
      const owner = data.spotify.profile?.id || data.setupSpotifyUserId || data.installer?.spotifyUserId || data.sync?.ownerId
      clearSpotifySession(data)
      if (owner && owner !== profile.id) data.sync = { history: [] }
      data.setupSpotifyUserId = profile.id
      Object.assign(data.spotify, {
        accessToken: result.access_token, refreshToken: result.refresh_token,
        expiresAt: Date.now() + result.expires_in * 1000 - 30_000,
        scope: result.scope || SPOTIFY_SCOPES.join(' '), connectedAt: new Date().toISOString(),
        profile: { id: profile.id, displayName: profile.display_name || profile.id },
      })
    })
    this.#catalog = new Map()
    return { profile, action: oauth.action }
  }

  async disconnect() {
    await this.store.update(clearSpotifySession)
    this.#catalog = new Map()
  }

  async #token(body, beforeSend) {
    const response = await this.fetch(ACCOUNTS_BASE + '/api/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body,
    }, beforeSend)
    const result = await readResponse(response)
    if (!response.ok) {
      const expired = result?.error === 'invalid_grant'
      const message = body.has('refresh_token') ? 'Could not refresh Spotify login' : 'Spotify login failed'
      throw Object.assign(new Error(expired ? 'Spotify authorization expired; connect Spotify again' : message),
        { source: 'spotify', operation: 'authorization', status: response.status, ...(expired ? { code: 'authorization-required' } : {}) })
    }
    if (typeof result?.access_token !== 'string' || !result.access_token || !Number.isFinite(result.expires_in) ||
      result.expires_in <= 0) invalidReply('token')
    return result
  }

  async accessToken() {
    const { refreshToken, accessToken, expiresAt } = this.store.state.spotify
    if (!refreshToken) throw new Error('Connect Spotify first')
    if (accessToken && expiresAt > Date.now()) return accessToken
    this.#refreshing ??= this.#refresh(refreshToken).finally(() => { this.#refreshing = null })
    return this.#refreshing
  }

  async #refresh(refreshToken) {
    const clientId = this.store.state.settings.spotifyClientId
    const current = data => data.spotify.refreshToken === refreshToken && data.settings.spotifyClientId === clientId
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId })
    try {
      const result = await this.#token(body, () => {
        if (!current(this.store.state)) throw new Error('Spotify login changed')
      })
      await this.store.update(data => {
        if (!current(data)) throw new Error('Spotify login changed')
        data.spotify.accessToken = result.access_token
        data.spotify.expiresAt = Date.now() + result.expires_in * 1000 - 30_000
        if (result.refresh_token) data.spotify.refreshToken = result.refresh_token
        if (result.scope) data.spotify.scope = result.scope
      })
      return result.access_token
    } catch (error) {
      if (error.code === 'authorization-required') {
        await this.store.update(data => { if (current(data)) clearSpotifySession(data) })
      }
      throw error
    }
  }

  async request(path, options = {}, attempt = 0) {
    this.safety.check() // Check before token refresh; paused reads must not authorize first.
    const session = ({ settings, spotify, sync }) => [settings?.spotifyClientId, spotify.profile?.id, spotify.connectedAt,
      sync?.playlistId, sync?.ownerId, settings?.neteaseCookie, settings?.timezone]
    const expected = session(this.store.state)
    const checkLogin = data => {
      if (!data.spotify.refreshToken || session(data).some((value, i) => value !== expected[i])) {
        throw new Error('Spotify login changed')
      }
    }
    const token = await this.accessToken()
    checkLogin(this.store.state)
    const response = await this.fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        authorization: `Bearer ${token}`,
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    }, () => checkLogin(this.store.state))

    checkLogin(this.store.state)
    if (response.status === 401 && attempt === 0) {
      await this.store.update(data => {
        checkLogin(data)
        if (data.spotify.accessToken === token) data.spotify.expiresAt = 0
      })
      checkLogin(this.store.state)
      return this.request(path, options, attempt + 1)
    }

    const result = await readResponse(response)
    checkLogin(this.store.state)
    if (!response.ok) {
      const message = result?.error?.message || result?.error_description || `Spotify returned HTTP ${response.status}`
      const error = new Error(message)
      error.source = 'spotify'
      error.status = response.status
      throw error
    }
    return result
  }

  async searchTracks(query, limit = 10) {
    // Per-song checkpoints clear this cache. A crashed/incomplete song resumes
    // successful queries, including empty results, without repeating requests.
    const key = createHash('sha256').update(JSON.stringify([query, limit])).digest('hex')
    const params = new URLSearchParams({ q: query, type: 'track', limit: String(limit) })
    return this.#cached('/search?' + params, result => items(result?.tracks).map(projectTrack), key)
  }

  async rememberCatalogResult(key, value) {
    if (!this.store.state.sync?.checkpoint) return
    if (this.deferCatalogPersistence && this.store.stageCatalogResult) return this.store.stageCatalogResult(key, value)
    await this.store.update(state => {
      state.sync.searchCache ||= {}
      state.sync.searchCache[key] = value
    })
  }

  async #cached(path, project, searchKey) {
    this.safety.check()
    const key = searchKey ?? createHash('sha256').update('album-v1:' + path).digest('hex')
    if (!this.store.state.spotify.refreshToken) throw new Error('Connect Spotify first')
    const cache = this.#catalog
    const cached = cache.get(key) ?? this.store.state.sync?.searchCache?.[key]
    if (cached !== undefined) {
      this.safety.stats.cacheHits++
      return cached
    }
    // Coalesce identical reads, never retain a failed promise or copy its
    // results into a different run's checkpoint.
    const read = this.request(path).then(async result => {
      const value = project(result)
      if (cache !== this.#catalog) throw new Error('Spotify session changed')
      await this.rememberCatalogResult(key, value)
      return value
    })
    cache.set(key, read)
    try {
      const value = await read
      if (!searchKey || this.deferCatalogPersistence) cache.set(key, value)
      return value
    } finally {
      if (cache.get(key) === read) cache.delete(key)
    }
  }

  async findKnownTracks(song, { takeQuery = () => true, ids } = {}) {
    ids ??= (await import('./matcher.js')).knownTrackIds(song)
    const tracks = []
    for (const id of ids.filter(id => /^[a-zA-Z0-9]{22}$/.test(id)).slice(0, 1)) {
      if (!takeQuery()) break
      try {
        const track = await this.#cached(`/tracks/${id}`, track => ({
          ...projectTrack(track),
          // Unknown availability is not proof a public catalog pointer plays
          // in this account. Search/reissue fallback may still find a match.
          is_playable: track.is_playable === true && !track.restrictions?.reason,
          catalogAvailability: track.restrictions?.reason || track.is_playable === false ? 'restricted' :
            track.is_playable === true ? 'playable' : 'unknown',
        }))
        tracks.push(track)
      } catch (error) {
        if (error.status !== 404 || error.operation === 'authorization') throw error
      }
    }
    return tracks
  }

  async findAlbumTracks(song, { takeQuery = () => true } = {}) {
    const { albumSearchQueries, selectSourceAlbums } = await import('./matcher.js')
    let albums = []
    for (const query of albumSearchQueries(song)) {
      if (!takeQuery()) return []
      const params = new URLSearchParams({ q: query, type: 'album', limit: '10' })
      const found = await this.#cached(`/search?${params}`, result => items(result?.albums).map(album => ({
        ...projectCredits(album, 'album'), images: artwork(album.images),
      })))
      albums = selectSourceAlbums(song, found)
      if (albums.length) break
    }
    const tracks = []
    // Breadth first: with a three-request allowance, read page one of both
    // plausible editions before spending the last slot on page two of one.
    // This prevents a long compilation from starving the original release.
    let pending = albums.map(album => ({ album, offset: 0 }))
    while (pending.length) {
      const next = []
      for (const { album, offset } of pending) {
        if (!takeQuery()) return tracks
        const page = await this.#cached(`/albums/${album.id}/tracks?limit=50&offset=${offset}`, result => ({
          more: Boolean(result?.next), items: items(result).map(projectTrack),
        }))
        tracks.push(...page.items.map(track => ({ ...track, album })))
        if (page.more && offset === 0) next.push({ album, offset: 50 })
      }
      pending = next
    }
    return tracks
  }

  async createPlaylist(name, isPublic) {
    return this.request('/me/playlists', {
      method: 'POST',
      body: JSON.stringify({
        name,
        public: isPublic,
        description: 'A daily mirror of NetEase Cloud Music recommendations.',
      }),
    })
  }

  async replacePlaylist(playlistId, uris, joined = new Set()) {
    // Do not split a source across the PUT/POST boundary. If a batch fails,
    // a retry starts with PUT so it cannot append a duplicate fragment.
    let index = 0
    do {
      let end = Math.min(index + 100, uris.length)
      while (end > index && joined.has(end)) end--
      if (end === index && index < uris.length) throw new Error('Oversized Spotify track group')
      await this.request(`/playlists/${playlistId}/items`, {
        method: index === 0 ? 'PUT' : 'POST',
        body: JSON.stringify({ uris: uris.slice(index, end) }),
      })
      index = end
    } while (index < uris.length)
  }

  async updatePlaylist(playlistId, details) {
    return this.request(`/playlists/${playlistId}`, {
      method: 'PUT',
      body: JSON.stringify(details),
    })
  }

  hasScope(scope) {
    return String(this.store.state.spotify.scope || '').split(/\s+/).includes(scope)
  }

  async uploadPlaylistCover(playlistId, jpegBase64) {
    return this.request(`/playlists/${playlistId}/images`, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: jpegBase64,
    })
  }
}
