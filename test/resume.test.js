import test from 'node:test'
import assert from 'node:assert/strict'
import { CloudStore, decryptState } from '../src/cloud-state.js'
import { SyncService } from '../src/sync.js'
import { SpotifyClient } from '../src/spotify.js'

const config = { spotifyClientId: 'client', spotifyRefreshToken: 'test', neteaseCookie: 'MUSIC_U=test', playlistId: 'a'.repeat(22), timezone: 'Asia/Shanghai' }
const key = 'ab'.repeat(32)
const sources = ['Alpha Specific Song', 'Beta Specific Song'].map((name, i) => ({ id: i + 1, name, ar: [{ name: 'Singer' }], dt: 200000 }))
sources[1].alia = ['Beta Alternate Title']
const candidate = source => ({ id: String(source.id), uri: `spotify:track:${source.id}`, name: source.name, artists: source.ar, duration_ms: source.dt })

test('31-track cloud run reserves every send, shares saves and stops at a failed flush', async t => {
  const batch = Array.from({ length: 31 }, (_, i) => ({ ...sources[0], id: i + 1, name: 'Summer day ' + (i + 1) }))
  for (const interrupt of [true, false]) {
    let now = Date.now(), sends = 0, searches = 0, saves = 0, written, snapshot
    const remote = {
      async load() {},
      async save(text) {
        const next = decryptState(text, key)
        if (interrupt && next.sync.checkpoint?.completed === 1) {
          throw Object.assign(Error('state conflict'), { source: 'github-state' })
        }
        saves++
        snapshot = next
      },
    }
    const store = new CloudStore(config, key, remote)
    await store.load()
    const client = new SpotifyClient(store, async (url, options) => {
      sends++
      assert.equal(snapshot.spotify.requestTimes.at(-1), now)
      assert.equal(snapshot.sync.checkpoint.completed, searches)
      if (url.includes('/api/token')) return Response.json({ access_token: 'token', expires_in: 3600 })
      if (url.includes('/search?')) {
        const song = batch[searches++]
        assert.ok(new URL(url).searchParams.get('q').includes(song.name))
        return Response.json({ tracks: { items: [candidate(song)] } })
      }
      assert.equal(searches, batch.length)
      if (url.endsWith('/items')) written = JSON.parse(options.body).uris
      else assert.equal(snapshot.sync.checkpoint.itemsWrittenFor, config.playlistId)
      return new Response(null, { status: 204 })
    }, { now: () => now, sleep: async ms => { now += ms } })
    const run = new SyncService(store, client, async () => batch).run()
    if (interrupt) {
      await assert.rejects(run, { source: 'github-state' })
      assert.deepEqual([searches, snapshot.sync.checkpoint.completed, written], [1, 0, undefined])
      continue
    }
    assert.equal((await run).matchedCount, batch.length)
    assert.deepEqual(written, batch.map(s => candidate(s).uri))
    assert.equal(snapshot.sync.checkpoint, undefined)
    t.diagnostic(JSON.stringify({ sends, searches, saves }))
    assert.equal(sends, batch.length + 3)
    assert.ok(saves <= sends + 5)
  }
})

for (const failure of ['503', 'budget']) test(`fresh cloud runner resumes songs and partial queries after ${failure} without changing playlist early`, async () => {
  const remote = { text: null, async load() { return this.text }, async save(text) { this.text = text } }
  let now = Date.now()
  const options = { now: () => now, sleep: async ms => { now += ms } }
  const queries = []; const writes = []
  let fail = true; let betaCount = 0
  const fetch = async (url, options) => {
    if (url.includes('/api/token')) return Response.json({ access_token: 'test', expires_in: 3600 })
    if (url.includes('/search?')) {
      const q = new URL(url).searchParams.get('q')
      queries.push(q)
      if (q.includes('Beta') && ++betaCount >= 2 && fail && failure === '503') return new Response('', { status: 503 })
      // The first Beta response is plausible but not near-exact. Keep this a
      // mid-search pause test now that exact candidates can finish in one call.
      return Response.json({ tracks: { items: sources.filter(s => q.includes(s.name)).map(s => ({
        ...candidate(s), ...(s.id === 2 && fail ? { duration_ms: s.dt + 10000 } : {}),
      })) } })
    }
    writes.push({ url, body: JSON.parse(options.body) })
    return new Response(null, { status: 204 })
  }
  const first = new CloudStore(config, key, remote)
  await first.load()
  await assert.rejects(new SyncService(first, new SpotifyClient(first, fetch, { ...options, maxPerRun: failure === 'budget' ? 3 : 60 }), async () => sources).run(),
    { pauseReason: failure === 'budget' ? 'run-budget' : 'transient-backoff' })
  assert.equal(first.state.sync.checkpoint.completed, 1)
  assert.equal(writes.length, 0)
  const previousQueries = [...queries]
  assert.ok(Object.keys(first.state.sync.searchCache).length > 0)
  const second = new CloudStore(config, key, remote)
  await second.load()
  now = second.state.spotify.retryNotBefore + 1
  fail = false
  queries.length = 0
  const client = new SpotifyClient(second, fetch, options)
  const run = await new SyncService(second, client, async () => sources).run()
  assert.equal(run.matchedCount, 2)
  assert.ok(!queries.some(q => q.includes('Alpha')))
  assert.ok(!queries.includes(previousQueries.find(q => q.includes('Beta'))), 'first successful Beta query must come from cache')
  assert.ok(client.safety.stats.cacheHits > 0)
  assert.deepEqual(writes[0].body.uris, ['spotify:track:1', 'spotify:track:2'])
  assert.equal(second.state.sync.checkpoint, undefined)
  assert.equal(second.state.sync.searchCache, undefined)
  assert.equal(second.state.spotify.retryNotBefore, undefined)
  assert.ok(second.state.spotify.requestTimes.length > 0, 'success must not erase rolling budget')
})

test('a failed playlist write resumes with no repeated searches; changed source invalidates checkpoint', async () => {
  const state = { settings: { ...config, neteaseCookie: 'MUSIC_U=test' }, spotify: { refreshToken: 'test' }, sync: { playlistId: config.playlistId } }
  const store = { state, async update(fn) { fn(state) } }
  let searches = 0; let failWrite = true
  const spotify = { async searchTracks() { searches++; return sources.map(candidate) },
    async replacePlaylist() { if (failWrite) throw Error('temporary write failure') }, async updatePlaylist() {} }
  await assert.rejects(new SyncService(store, spotify, async () => sources).run(), /temporary write/)
  assert.equal(state.sync.checkpoint.completed, 2)
  const previous = searches
  failWrite = false
  await new SyncService(store, spotify, async () => sources).run()
  assert.equal(searches, previous)
  failWrite = true
  await assert.rejects(new SyncService(store, spotify, async () => sources).run())
  const beforeChange = searches
  failWrite = false
  await new SyncService(store, spotify, async () => [...sources].reverse()).run()
  assert.ok(searches > beforeChange)
})

test('metadata failure resumes after the confirmed item write', async () => {
  const remote = { text: null, async load() { return this.text }, async save(text) { this.text = text } }
  let replaces = 0
  let metadata = 0
  const spotify = {
    async searchTracks() { return sources.map(candidate) },
    async replacePlaylist() { replaces++ },
    async updatePlaylist() { if (++metadata === 1) throw new Error('metadata failed') },
  }
  const first = new CloudStore(config, key, remote)
  await first.load()
  await assert.rejects(new SyncService(first, spotify, async () => sources).run(), /metadata failed/)
  const resumed = new CloudStore(config, key, remote)
  await resumed.load()
  const result = await new SyncService(resumed, spotify, async () => sources).run()
  assert.equal(result.matchedCount, 2)
  assert.equal(replaces, 1)
  assert.equal(metadata, 2)
})

test('local direct sync during a safety pause makes no NetEase requests', async () => {
  const store = new CloudStore(config, key, { async save() {}, async load() {} })
  store.state.spotify.retryNotBefore = Date.now() + 60000
  const client = new SpotifyClient(store, async () => { throw Error('must not fetch') })
  await assert.rejects(new SyncService(store, client, async () => { throw Error('must not fetch NetEase') }).run(), { pauseReason: 'local-backoff' })
})

test('a different local day invalidates saved song decisions and queries', async () => {
  const store = { state: { settings: { timezone: 'Pacific/Kiritimati', neteaseCookie: 'MUSIC_U=test' }, spotify: { refreshToken: 'test' }, sync: { playlistId: config.playlistId } }, async update(fn) { fn(this.state) } }
  let searches = 0
  const spotify = { async searchTracks() { searches++; return sources.map(candidate) }, async replacePlaylist() { throw Error('write failed') } }
  await assert.rejects(new SyncService(store, spotify, async () => sources).run())
  const before = searches
  const day = store.state.sync.checkpoint.date
  store.state.settings.timezone = 'Etc/GMT+12'
  await assert.rejects(new SyncService(store, spotify, async () => sources).run())
  assert.notEqual(store.state.sync.checkpoint.date, day)
  assert.ok(searches > before)
})
