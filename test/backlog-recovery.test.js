import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findTrackMatch, pickBestMatch, pickAlternateVersion, knownTrackIds, songSearchQueries, songTitles } from '../src/matcher.js'
import { reviewedSequence, matchesSequencePart } from '../src/reviewed-recordings.js'
import { SyncService } from '../src/sync.js'
import { SpotifyClient } from '../src/spotify.js'
import { cachedTrackIds } from '../src/match-cache.js'
import { cloudRunSummary } from '../src/cloud-policy.js'

const credits = (...names) => names.map(name => ({ name }))
const choose = (s, t) => pickBestMatch(s, [t]) || pickAlternateVersion(s, [t])
const { source } = JSON.parse(readFileSync(new URL('./fixtures/november13.json', import.meta.url)))
  .find(row => row.source.id === 5057823)
const album = { id: '2Rosrqy5gnHaKLrh2ctnVq', name: 'Pulp Fiction (Music From The Motion Picture)' }
const parts = [
  { id: '1FaU01TqZoXyaaUtB04Ms1', name: 'Jack Rabbit Slims Twist Contest', duration_ms: 32253,
    artists: [{ name: 'Jerome Patrick Hoban', id: '0VKYMZwdVIzv4WUlEk1VdR' }] },
  { id: '7p6ZGUXjUe0ctAu5RNnghu', name: 'You Never Can Tell', duration_ms: 161453,
    artists: [{ name: 'Chuck Berry', id: '293zczrfYafIItmnmM3coR' }] },
].map(track => ({ ...track, uri: 'spotify:track:' + track.id, album, is_playable: true }))
const readIds = candidates => async (_, { ids, takeQuery }) => {
  assert.equal(ids.length, 1)
  assert.ok(takeQuery())
  return candidates.filter(t => ids.includes(t.id))
}

test('reviewed two-part sources require both fresh fingerprints and two units of budget', async () => {
  const lookup = (tracks, maxQueries, d) => findTrackMatch(source, async () => assert.fail('no partial fallback'), d,
    { findKnownTracks: readIds(tracks), maxQueries, allowAlternateVersions: true })
  const d = {}
  const hit = await lookup([...parts].reverse(), 2, d)
  assert.deepEqual(hit.components, parts)
  assert.equal(d.catalogQueryCount, 2)
  assert.equal(d.knownTrackQueryCount, 2)
  for (const max of [0, 1]) {
    const diag = {}
    assert.equal(await lookup(parts, max, diag), null)
    assert.equal(diag.catalogQueryCount, 0)
    assert.equal(diag.knownTrackStatus, 'budget-deferred')
  }
  for (const patch of [{ id: 0 }, { name: 'You Never Can Tell' }, { ar: source.ar.slice(1) },
    { ar: [...source.ar].reverse() }, { dt: source.dt + 1 }, { al: { name: 'Other' } }]) {
    assert.equal(reviewedSequence({ ...source, ...patch }), undefined)
  }
  for (const i of [0, 1]) {
    assert.equal(choose(source, parts[i]), null)
    for (const change of [{ id: 'different' }, { name: 'Edited' }, { artists: credits(parts[i].artists[0].name) },
      { artists: [...parts[i].artists, ...credits('Extra')] }, { album: { ...album, id: 'other' } },
      { duration_ms: parts[i].duration_ms + 1 }, { disc_number: 2 }, { track_number: 12 - i },
      { is_playable: false }, { is_playable: undefined },
      { restrictions: { reason: 'market' } }]) {
      const diag = {}
      assert.equal(await lookup(parts.with(i, { ...parts[i], ...change }), 18, diag), null)
      assert.equal(diag.reason, 'incomplete-sequence')
      assert.equal(diag.catalogQueryCount, i + 1)
    }
  }
  const other = { album: { id: 'second', name: 'Other' }, parts: [
    { id: 'a', name: 'Prelude', durationMs: 41000, artists: [{ id: 'x', name: 'Performer' }] },
    { id: 'b', name: 'Song', durationMs: 140000, artists: [{ id: 'y', name: 'Singer' }] },
  ] }
  for (const [i, t] of other.parts.entries()) {
    const track = { ...t, album: other.album, duration_ms: t.durationMs, is_playable: true }
    assert.ok(matchesSequencePart(other, i, track))
    assert.ok(!matchesSequencePart(other, 1 - i, track))
  }
})

function fixture() {
  const state = { settings: { timezone: 'Asia/Shanghai', neteaseCookie: 'fixture' },
    spotify: { refreshToken: 'fixture', profile: { id: 'owner' } }, sync: { playlistId: 'existing' } }
  const store = { state, async update(fn) { await fn(state) } }
  const writes = [], calls = []
  const client = new SpotifyClient(store, async () => assert.fail('offline only'))
  const other = { name: 'Another Song', ar: credits('Performer'), id: 101, dt: 190000 }
  const extra = { name: other.name, artists: other.ar, id: 'extra', duration_ms: other.dt, uri: 'spotify:track:extra' }
  client.request = async (path, opts) => {
    if (opts?.body) {
      if (path.endsWith('/items')) writes.push(JSON.parse(opts.body).uris)
      return
    }
    if (path.startsWith('/search?')) return { tracks: { items: [extra] } }
    calls.push(path)
    return parts.find(t => path.endsWith('/' + t.id))
  }
  const service = () => new SyncService(store, client, async () => [other, source, other])
  return { service, client, state, writes, calls }
}

test('a split counts once, preserves surrounding repeats and survives metadata failure without a second write', async () => {
  const { service, client, state, writes, calls } = fixture()
  client.updatePlaylist = async () => { throw Error('metadata interrupted') }
  await assert.rejects(service().run(), /metadata interrupted/)
  assert.equal(state.sync.checkpoint.completed, 3)
  assert.equal(state.sync.checkpoint.itemsWrittenFor, 'existing')
  client.updatePlaylist = async () => {}
  const run = await service().run()
  assert.deepEqual([run.matchedCount, run.unmatchedCount, run.playlistItemCount], [3, 0, 4])
  assert.match(cloudRunSummary(run), /4 Spotify items/)
  assert.deepEqual(writes, [['spotify:track:extra', ...parts.map(p => p.uri), 'spotify:track:extra']])
  assert.equal(calls.length, 2)
  assert.deepEqual(cachedTrackIds(state, run.matches[1].source), [])
  client.findKnownTracks = readIds([parts[0]])
  const repair = await service().run({ retryUnmatched: true })
  assert.equal(repair.unmatched[0].id, source.id)
  assert.deepEqual(writes[1], ['spotify:track:extra', 'spotify:track:extra'])
})

test('interrupting the second read cannot publish just the first part', async () => {
  const { service, client, state, writes } = fixture()
  const request = client.request
  client.request = async (path, opts) => {
    if (path.endsWith(parts[1].id)) throw Error('paused')
    return request(path, opts)
  }
  await assert.rejects(service().run(), /paused/)
  assert.equal(state.sync.checkpoint.completed, 1)
  assert.deepEqual(writes, [])
  client.request = request
  const run = await service().run()
  assert.equal(run.playlistItemCount, 4)
  assert.deepEqual(writes[0].slice(1, 3), parts.map(p => p.uri))
})

test('playlist chunking keeps both items in the same request across 100-item boundaries', async () => {
  for (const start of [0, 98, 99, 100, 199, 200]) {
    const client = new SpotifyClient({})
    const batches = []
    client.request = async (_, { method, body }) => {
      assert.equal(method, batches.length ? 'POST' : 'PUT')
      batches.push(JSON.parse(body).uris)
    }
    const uris = [...Array.from({ length: start }, (_, i) => 'spotify:track:' + i), ...parts.map(t => t.uri)]
    await client.replacePlaylist('list', uris, new Set([start + 1]))
    assert.deepEqual(batches.flat(), uris)
    assert.ok(batches.every(batch => batch.length <= 100))
    assert.ok(batches.some(batch => parts.every(t => batch.includes(t.uri))))
  }
})

test('distribution references to another recording are not aliases or retrieval probes', () => {
  const rain = { name: '雨宿り', ar: credits('西崎みど'), dt: 235266, tns: ['避雨', '林志美“雨夜鋼琴”原曲'] }
  for (const note of ['林志美“雨夜鋼琴”原曲', '歌手《其他作品》原曲', 'Artist「Other Title」原曲']) {
    const song = { ...rain, alia: [note] }
    assert.deepEqual(songTitles(song), ['雨宿り', '避雨'])
    assert.ok(!songSearchQueries(song).some(q => q.includes('原曲')))
    assert.equal(choose(song, { id: 'wrong', name: note, artists: rain.ar, duration_ms: rain.dt }), null)
    assert.ok(songTitles({ ...song, name: note }).includes(note))
  }
  assert.ok(songTitles({ ...rain, alia: ['原曲', '新しい原曲'] }).includes('新しい原曲'))
})

test('a composer credited before a separately billed ensemble does not identify the solo recording', () => {
  const song = { name: 'クリスマス・イブ', ar: [{ name: '山下達郎', alias: ['Tatsuro Yamashita'] }],
    dt: 255866, al: { name: 'クリスマス・イブ' } }
  const instrumental = { name: song.name, id: '0tgLamEUZ7P1AtOJ2U1w3J', artists: credits('Tatsuro Yamashita', '石田組'),
    duration_ms: 259565, album: { name: '石田組 2025・冬' }, is_playable: true }
  assert.equal(choose(song, instrumental), null)
  assert.ok(choose(song, { ...instrumental, artists: credits('Tatsuro Yamashita'), album: song.al }))
  const solo = { ...song, name: 'Summer Song', ar: credits('Singer') }
  const duet = { ...instrumental, name: solo.name, artists: credits('Singer', 'Ensemble'), album: { name: 'Ensemble 2026' } }
  assert.equal(choose(solo, duet), null)
  assert.ok(choose({ ...solo, ar: duet.artists }, duet))
})

test('market-restricted editions require fresh availability and complete evidence if access changes', async () => {
  const cases = [
    [22671888, 'HEARTでふりむいて', ['和田加奈子'], 'DESSERTに星くずのゼリーを', 243093, '7uovKpetIbsLiJi0yJ4Psd',
      'Heart de Furimuite', 'Kanako Wada', '1YincourPAP98F71R1rglp', 'Dessert ni Hoshikuzu no Zerry wo', '0Dlkz2fuppWlSrRuwUSJXI', 243760],
    [2788529, 'Loving Strangers', ['Jocelyn Pook', 'Russian Red'], 'Habitación En Roma', 239000, '5quSebVkMjqDdc7JwPGgQV',
      'Loving Strangers', 'Russian Red', '47wB3vlOd130dM3k5fADQw', 'Habitación En Roma', '7B63OUx67Z3AeNh6DWg0Xu', 239080],
  ]
  for (const [id, name, ar, al, dt, target, title, artist, credit, albumName, albumId, duration_ms] of cases) {
    const song = { id, name, ar: credits(...ar), al: { name: al }, dt }
    const t = { id: target, name: title, artists: [{ id: credit, name: artist }], album: { id: albumId, name: albumName }, duration_ms }
    assert.deepEqual(knownTrackIds(song), [target])
    const lookup = patch => findTrackMatch(song, async () => [], {}, {
      allowAlternateVersions: true, findKnownTracks: readIds([{ ...t, ...patch }]),
    })
    assert.equal((await lookup({ is_playable: true })).searchDiagnostics.catalogQueryCount, 1)
    for (const change of [{}, { is_playable: false }, { is_playable: true, restrictions: { reason: 'market' } },
      { is_playable: true, artists: credits(artist) }, { is_playable: true, album: { ...t.album, id: 'other' } }]) {
      assert.equal(await lookup(change), null)
    }
    assert.deepEqual(knownTrackIds({ ...song, dt: dt + 1 }), [])
    assert.deepEqual(knownTrackIds({ ...song, ar: credits('Other') }), [])
  }
})

test('verified alternate artist spellings retrieve the primary without turning covers into matches', () => {
  for (const [name, jp, en, dt] of [['竹とんぼ', '堀内孝雄', 'Takao Horiuchi', 269160], ['涙そうそう', '森 恵', 'Megumi Mori', 293786]]) {
    const song = { name, ar: credits(jp), dt, al: { name: 'Source album' } }
    const track = { name, artists: credits(en), duration_ms: dt - 614, album: { name: 'Another release' }, is_playable: true }
    assert.ok(songSearchQueries(song).some(q => q.includes(en)))
    assert.ok(choose(song, track))
    assert.equal(choose(song, { ...track, is_playable: false }), null)
    assert.equal(choose(song, { ...track, artists: credits('Cover Singer') }), null)
  }
})
