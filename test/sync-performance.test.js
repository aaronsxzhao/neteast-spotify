import assert from 'node:assert/strict'
import test from 'node:test'
import { getDailyRecommendations } from '../src/netease.js'
import { pickBestMatch } from '../src/matcher.js'
import { SpotifyClient } from '../src/spotify.js'

test('NetEase recommendation reads have a timeout and one bounded transient retry', async () => {
  const song = { name: 'Example' }
  const attempts = []
  const waits = []
  const result = await getDailyRecommendations('MUSIC_U=test', {
    request: async ({ timeout }) => {
      attempts.push(timeout)
      if (attempts.length === 1) throw { status: 502 }
      return { body: { code: 200, data: { dailySongs: [song] } } }
    },
    sleep: async ms => waits.push(ms),
  })
  assert.deepEqual(result, [song])
  assert.deepEqual(attempts, [15000, 15000])
  assert.deepEqual(waits, [2000])
  for (const code of [301, 429]) {
    await assert.rejects(getDailyRecommendations('MUSIC_U=test', {
      request: async () => ({ body: { code } }),
      sleep: () => assert.fail('authorization and rate limits are not transient retries'),
    }), { status: code })
  }
})

test('repeated searches in one sync use the same reply and keep restriction and ISRC evidence', async () => {
  const state = { settings: {}, spotify: { refreshToken: 'test', accessToken: 'test', expiresAt: Date.now() + 120000 },
    sync: { checkpoint: {}, searchCache: {} } }
  const store = { state, async update(change) { change(state) } }
  const source = { name: 'Title', ar: [{ name: 'Artist' }], al: { name: 'First Album' }, dt: 200000 }
  const track = { id: 'one', name: source.name, artists: source.ar, album: source.al, duration_ms: source.dt,
    external_ids: { isrc: 'JPXX00123456', upc: 'omitted' } }
  let reads = 0
  const client = new SpotifyClient(store, async () => {
    reads++
    return Response.json({ tracks: { items: [
      { ...track, is_playable: true, restrictions: { reason: 'market' } },
      { ...track, id: 'two', artists: [{ name: 'Artist', id: 'market-two' }] },
      { ...track, id: 'three', artists: [{ name: 'Artist', id: 'market-three' }] },
    ] } })
  }, { minIntervalMs: 0 })
  client.beginRun({ deferCatalogPersistence: true })
  const hits = await client.searchTracks('Title')
  assert.equal(hits[0].is_playable, false)
  assert.equal(pickBestMatch(source, [hits[0]]), null)
  assert.deepEqual(hits[1].external_ids, { isrc: 'JPXX00123456' })
  assert.equal(pickBestMatch(source, hits)?.candidate.id, 'three')
  state.sync.searchCache = {}
  assert.deepEqual(await client.searchTracks('Title'), hits)
  assert.equal(reads, 1)
  client.beginRun({ deferCatalogPersistence: true })
  await client.searchTracks('Title')
  assert.equal(reads, 2)
})
