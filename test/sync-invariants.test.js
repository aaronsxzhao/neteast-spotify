import assert from 'node:assert/strict'
import test from 'node:test'
import { SyncService, dateInTimezone } from '../src/sync.js'
import { runCloudSync } from '../src/cloud-policy.js'
import { RequestSafety } from '../src/request-safety.js'
import { SpotifyClient } from '../src/spotify.js'

const songs = ['Alpha', 'Beta', 'Gamma'].map((name, id) => ({ name, id, ar: [{ name: 'Artist' }], dt: 200000 }))
const tracks = songs.map(({ name, id, ar, dt }) => ({
  id: String(id), name, uri: 'spotify:track:' + id, artists: ar, duration_ms: dt, is_playable: true,
}))

function fixture() {
  const state = {
    settings: { timezone: 'Asia/Shanghai', neteaseCookie: 'fixture', spotifyClientId: 'client' },
    spotify: { refreshToken: 'fixture', profile: { id: 'owner' } },
    sync: { playlistId: 'existing' },
  }
  const store = { state, async update(change) { await change(state) } }
  const writes = []
  const spotify = {
    async searchTracks() { return tracks },
    async replacePlaylist(id, uris) { writes.push({ id, uris }) },
    async updatePlaylist() {},
  }
  const service = () => new SyncService(store, spotify, async () => songs)
  return { state, store, writes, spotify, service }
}

test('all 8 hit masks × 3 interruption boundaries preserve order and never publish an empty or partial scan', async () => {
  for (let mask = 0; mask < 8; mask++) for (let stop = 0; stop < 3; stop++) {
    const { service, state, writes, spotify } = fixture()
    const available = tracks.filter((_, i) => mask & (1 << i))
    let interrupted = false
    spotify.searchTracks = async () => {
      if (!interrupted && state.sync.checkpoint.completed === stop) {
        interrupted = true
        throw Error('interrupted')
      }
      return available
    }
    await assert.rejects(service().run(), /interrupted/)
    assert.equal(state.sync.checkpoint.completed, stop)
    assert.deepEqual(writes, [])
    if (!mask) {
      await assert.rejects(service().run(), /No confident matches/)
      assert.deepEqual(writes, [])
      assert.equal(state.sync.checkpoint, undefined)
      available.push(...tracks)
    }
    const run = await service().run()
    assert.equal(run.matchedCount + run.unmatchedCount, songs.length)
    assert.deepEqual(writes, [{ id: 'existing', uris: available.map(t => t.uri) }])
  }
})

test('a torn checkpoint cannot omit a song, redirect a track or fake a completed write', async () => {
  for (const corrupt of [
    c => { c.completed++ }, c => c.matches.pop(), c => { c.matches[0].spotify.uri = 'spotify:track:other' },
    c => { c.itemsWrittenFor = 'existing' }, c => c.matches.reverse(),
  ]) {
    const { state, service, writes, spotify } = fixture()
    const replace = spotify.replacePlaylist
    spotify.replacePlaylist = async () => { throw Error('write failed') }
    await assert.rejects(service().run(), /write failed/)
    corrupt(state.sync.checkpoint)
    spotify.replacePlaylist = replace
    await service().run()
    assert.deepEqual(writes, [{ id: 'existing', uris: tracks.map(t => t.uri) }])
  }
})

test('first creation and 404 replacement persist the destination before a failed write', async () => {
  for (const existing of [undefined, 'deleted']) {
    const { service, state, spotify } = fixture()
    state.sync.playlistId = existing
    let creates = 0, searches = 0, attempts = 0
    spotify.searchTracks = async () => { searches++; return tracks }
    spotify.createPlaylist = async () => ({ id: 'new-' + (++creates) })
    spotify.replacePlaylist = async id => {
      if (id === 'deleted') throw Object.assign(Error('missing'), { status: 404 })
      assert.equal(state.sync.playlistId, id)
      if (++attempts === 1) throw Error('transport failure')
    }
    await assert.rejects(service().run(), /transport failure/)
    await service().run()
    assert.deepEqual([creates, searches, attempts], [1, 3, 2])
  }
})

test('reject stale owner and malformed URI before playlist mutation', async () => {
  for (const fault of ['owner', 'uri']) {
    const { service, spotify, state, writes } = fixture()
    spotify.searchTracks = async () => {
      if (fault === 'owner') state.spotify.profile.id = 'other'
      return fault === 'owner' ? tracks : tracks.map(t => ({ ...t, uri: 'spotify:track:wrong' }))
    }
    await assert.rejects(service().run(), /destination changed|track URI/)
    assert.deepEqual(writes, [])
  }
})

test('a scheduled recovery retains the explicit repair selection only for the same date', async () => {
  const { state, store } = fixture()
  state.spotify.retryAfterUntil = Date.now() - 1
  const date = dateInTimezone(state.settings.timezone)
  state.sync.checkpoint = { date, retrySourceIds: ['2'] }
  const service = { store, run: options => options }
  assert.deepEqual((await runCloudSync(service)).retrySourceIds, ['2'])
  assert.deepEqual((await runCloudSync(service, { force: true, retryUnmatched: true, retrySourceIds: ['1'] })).retrySourceIds, ['1'])
  state.sync.checkpoint.date = '1999-01-01'
  assert.equal((await runCloudSync(service)).retryUnmatched, undefined)
})

test('unsorted reservations, early timers and variable persistence delays respect both pacing limits', async () => {
  for (const interval of [0, 2, 6]) {
    const { store, state } = fixture()
    let now = 100, update = 0
    state.spotify.requestTimes = [99, 90, 95]
    store.update = async change => { now += [5, 0, 1][update++ % 3]; change(state) }
    const guard = new RequestSafety(store, { now: () => now, sleep: async ms => { now += Math.ceil(ms / 2) },
      minIntervalMs: interval, windowMs: 12, maxPerWindow: 3 })
    const times = [90, 95, 99]
    await Promise.all(Array.from({ length: 15 }, () => guard.fetch(async () => {
      times.push(now)
      return Response.json({})
    }, 'search')))
    for (let i = 3; i < times.length; i++) {
      assert.ok(times[i] - times[i - 1] >= interval)
      assert.ok(times[i] - times[i - 3] >= 12)
    }
  }
})

test('identical concurrent reads share one request and distinct reads share one refresh', async () => {
  const { store } = fixture()
  let refreshes = 0, searches = 0
  const client = new SpotifyClient(store, async url => {
    if (url.includes('/api/token')) {
      refreshes++
      return Response.json({ access_token: 'access', refresh_token: 'rotated', expires_in: 3600 })
    }
    searches++
    return Response.json({ tracks: { items: tracks } })
  }, { minIntervalMs: 0 })
  const responses = await Promise.all(['a', 'a', 'b', 'a', 'b'].map(query => client.searchTracks(query)))
  assert.equal(responses.length, 5)
  assert.deepEqual([refreshes, searches], [1, 2])
  assert.equal(store.state.spotify.refreshToken, 'rotated')
})

test('failed reads and malformed 200s never become cached empty catalogs', async () => {
  const { store, state } = fixture()
  state.sync.checkpoint = {}
  const replies = [{}, { access_token: 'ok', expires_in: 3600 }, {},
    { tracks: { items: [{ ...tracks[0], artists: [null] }] } }, { tracks: { items: [null, tracks[0]] } }]
  const client = new SpotifyClient(store, async () => Response.json(replies.shift()), { minIntervalMs: 0 })
  client.beginRun({ deferCatalogPersistence: true })
  for (const operation of ['token', 'catalog', 'track']) {
    await assert.rejects(client.searchTracks('x'), new RegExp('Invalid Spotify ' + operation))
    assert.equal(state.sync.searchCache, undefined)
  }
  assert.equal((await client.searchTracks('x'))[0].id, tracks[0].id)
  assert.equal(replies.length, 0)
})

test('a late token rotation or invalid_grant never overwrites another login', async () => {
  for (const status of [200, 400]) {
    const { store, state } = fixture()
    const client = new SpotifyClient(store, async () => {
      state.spotify.refreshToken = 'other'
      return Response.json(status === 200 ? { access_token: 'old', expires_in: 3600 } : { error: 'invalid_grant' }, { status })
    })
    await assert.rejects(client.accessToken())
    assert.equal(state.spotify.refreshToken, 'other')
    assert.equal(state.spotify.accessToken, undefined)
  }
})

test('profile verification and destination switching are atomic, sign-out retains provider cooldown', async () => {
  const { state, store } = fixture()
  state.spotify.oauth = { state: 'nonce', createdAt: Date.now(), verifier: 'test' }
  const replies = [{ access_token: 'access', refresh_token: 'new', expires_in: 3600 }, { id: 'another' }]
  const client = new SpotifyClient(store, async () => {
    assert.equal(state.spotify.refreshToken, 'fixture')
    assert.equal(state.sync.playlistId, 'existing')
    return Response.json(replies.shift())
  }, { minIntervalMs: 0 })
  await client.completeAuthorization('code', 'nonce')
  assert.equal(state.sync.playlistId, undefined)
  assert.equal(state.spotify.profile.id, 'another')
  state.spotify.retryAfterUntil = Date.now() + 60000
  await client.disconnect()
  assert.equal(state.spotify.refreshToken, undefined)
  assert.equal(state.spotify.requestTimes.length, 2)
  assert.throws(() => client.safety.check(), { status: 429 })
})

test('an in-flight batch can finish just past midnight without claiming the next day', async t => {
  const start = Date.parse('2026-12-15T23:59:32+08:00')
  t.mock.timers.enable({ apis: ['Date'], now: start })
  for (const phase of ['matching', 'playlist-write', 'playlist-metadata']) {
    t.mock.timers.setTime(start)
    const { service, spotify, state, writes } = fixture()
    const sync = service()
    let crossed = false
    sync.onProgress = event => {
      if (!crossed && event.phase === phase) {
        t.mock.timers.tick(35000)
        crossed = true
      }
    }
    let description
    spotify.updatePlaylist = async (_, details) => { description = details.description }
    const run = await sync.run()
    assert.equal(crossed, true)
    assert.equal(run.ok, true)
    assert.equal(run.date, '2026-12-15')
    assert.equal(dateInTimezone('Asia/Shanghai', new Date(run.finishedAt)), '2026-12-16')
    assert.equal(state.sync.lastSyncedDate, '2026-12-15')
    assert.match(description, /2026-12-15/)
    assert.equal(writes.length, 1)
    assert.equal(state.sync.checkpoint, undefined)
    const morning = await runCloudSync({ store: sync.store, run: () => 'eligible' }, { scheduledTrigger: true },
      new Date('2026-12-16T07:03:00+08:00'))
    assert.equal(morning, 'eligible')
  }
})

test('do not publish a batch fetched across midnight, an expired batch or one superseded by a newer day', async t => {
  const start = Date.parse('2026-12-31T23:59:59+08:00')
  t.mock.timers.enable({ apis: ['Date'], now: start })
  for (const fault of ['fetch', 'late', 'newer-success', 'newer-checkpoint', 'timezone']) {
    t.mock.timers.setTime(start)
    const { service, spotify, state, writes } = fixture()
    const sync = service()
    if (fault === 'fetch') sync.getRecommendations = async () => { t.mock.timers.tick(2000); return songs }
    spotify.searchTracks = async () => {
      t.mock.timers.tick(fault === 'late' ? 40 * 60000 + 1 : 2000)
      if (fault === 'newer-success') state.sync.lastSyncedDate = '2027-01-01'
      if (fault === 'newer-checkpoint') state.sync.checkpoint = { date: '2027-01-01', completed: 1 }
      if (fault === 'timezone') state.settings.timezone = 'Asia/Tokyo'
      return tracks
    }
    if (fault === 'timezone') await assert.rejects(sync.run(), /timezone/)
    else assert.equal((await sync.run()).reason, 'source-date-changed')
    assert.deepEqual(writes, [])
    if (fault === 'newer-checkpoint') assert.equal(state.sync.checkpoint.date, '2027-01-01')
    assert.equal(state.sync.lastSyncedDate, fault === 'newer-success' ? '2027-01-01' : undefined)
  }
})

test('a pause raised during the final write survives success bookkeeping', async () => {
  const { service, state, spotify } = fixture()
  const until = Date.now() + 60000
  spotify.updatePlaylist = async () => { state.spotify.retryAfterUntil = until }
  await service().run()
  assert.equal(state.spotify.retryAfterUntil, until)
})

test('a stale 401 cannot replay a write with a different login', async () => {
  const { state, store } = fixture()
  Object.assign(state.spotify, { accessToken: 'old', expiresAt: Date.now() + 60000 })
  const headers = []
  const client = new SpotifyClient(store, async (_url, options) => {
    headers.push(options.headers.authorization)
    Object.assign(state.spotify, { profile: { id: 'other' }, accessToken: 'other', refreshToken: 'other' })
    return new Response('', { status: 401 })
  }, { minIntervalMs: 0 })
  await assert.rejects(client.replacePlaylist('existing', ['spotify:track:one']), /login changed/)
  assert.deepEqual(headers, ['Bearer old'])
})

test('no stale login or destination may send after waiting, persisting a reservation or retrying a read', async () => {
  for (const phase of ['wait', 'save', 'retry']) {
    const { store, state } = fixture()
    let now = Date.now(), calls = 0
    Object.assign(state.spotify, { accessToken: 'old', expiresAt: now + 60000, requestTimes: phase === 'wait' ? [now] : [] })
    if (phase === 'save') store.update = async change => { await change(state); state.sync.playlistId = 'other' }
    const client = new SpotifyClient(store, async () => {
      calls++
      return new Response('', { status: 502 })
    }, { now: () => now, sleep: async ms => { now += ms; state.spotify.profile.id = 'other' } })
    await assert.rejects(phase === 'retry' ? client.searchTracks('x') :
      client.replacePlaylist('existing', ['spotify:track:one']), /login changed/)
    assert.equal(calls, phase === 'retry' ? 1 : 0)
    assert.equal(client.safety.stats.requests, calls)
  }
})

test('invalid request limits cannot silently disable the run or hourly budget', () => {
  const { store } = fixture()
  for (const key of ['maxPerRun', 'maxPerHour']) for (const bad of [-1, NaN, 1.2, '300']) {
    assert.throws(() => new RequestSafety(store, { [key]: bad }), RangeError)
  }
})

test('a damaged source batch fails before spending requests or replacing a good playlist', async () => {
  const { store, writes, spotify } = fixture()
  let queries = 0
  spotify.searchTracks = async () => { queries++; return tracks }
  for (const change of [{ dt: -1 }, { ar: [null] }, { ar: 'Singer' }, { name: ' ' }]) {
    const service = new SyncService(store, spotify, async () => [songs[0], { ...songs[1], ...change }])
    await assert.rejects(service.run(), { source: 'netease', code: 'invalid-response' })
  }
  assert.equal(queries, 0)
  assert.deepEqual(writes, [])
})

test('local scheduling uses the supplied clock for cooldown and attempt spacing alike', () => {
  const { state, service } = fixture()
  const now = new Date('2025-04-01T01:00:00Z')
  Object.assign(state.settings, { scheduleEnabled: true, scheduleHour: 8 })
  state.sync.lastScheduledAttemptAt = now.getTime() - 3600000 + 1
  assert.equal(service().shouldRun(now), false)
  state.sync.lastScheduledAttemptAt--
  assert.equal(service().shouldRun(now), true)
  for (const field of ['retryNotBefore', 'retryAfterUntil']) {
    state.spotify[field] = now.getTime() + 1
    assert.equal(service().shouldRun(now), false)
    state.spotify[field]--
    assert.equal(service().shouldRun(now), true)
  }
})
