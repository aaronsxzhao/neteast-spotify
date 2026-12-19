import assert from 'node:assert/strict'
import test from 'node:test'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch, songSearchQueries } from '../src/matcher.js'

const credits = (...names) => names.map(name => ({ name }))
const song = (name, artist, album, dt) => ({ name, ar: credits(artist), al: { name: album }, dt })
const track = (id, name, artist, album, duration_ms) =>
  ({ id, name, artists: credits(artist), album: { name: album }, duration_ms, is_playable: true })
const choose = (s, t) => pickBestMatch(s, [t]) || pickAlternateVersion(s, [t])
const days = { ...song('永恒的奥古斯都', 'Fayzz', 'Days Gone', 301846), tns: ['Semper Augustus'] }
const joined = track('0G9slHEyeAOmLnC2ub7yCw', 'Semper Augustus 永恒的奥古斯都', 'Fayzz', 'Days Gone', 301846)

test('two full supplied titles in either order can identify one bilingual catalog label', async () => {
  const result = await findTrackMatch(days, async q => {
    assert.equal(q, 'track:"永恒的奥古斯都" artist:"Fayzz"')
    return [joined]
  })
  assert.equal(result?.candidate.id, joined.id)
  assert.equal(result.titleEvidence, 'joined-translation')
  assert.equal(result.searchDiagnostics.catalogQueryCount, 1)
  const other = { ...song('浪潮', 'Fayzz', 'Days Gone', 200000), transNames: ['Tide'] }
  const target = track('other', '浪潮  TIDE', 'Fayzz', 'Days Gone', 200250)
  assert.equal(pickBestMatch(other, [target])?.titleEvidence, 'joined-translation')
})

test('an incomplete translation, extra words or conflicting recording cannot prove the joined title', () => {
  for (const patch of [{ name: 'Semper 永恒的奥古斯都' }, { name: joined.name + ' (Piano)' },
    { name: joined.name + ' - Instrumental' }, { album: { name: 'Compilation' } },
    { artists: credits('Fayzz', 'Guest') }, { artists: credits('Someone else') },
    { duration_ms: 302097 }, { is_playable: undefined }, { restrictions: { reason: 'market' } }]) {
    assert.equal(choose(days, { ...joined, ...patch }), null, JSON.stringify(patch))
  }
  assert.equal(choose({ ...days, tns: [] }, joined), null)
  const other = { ...song('Blue', 'Band', 'Sky', 211000), tns: ['Moon'] }
  assert.equal(choose(other, track('other', 'Blue Moon', 'Band', 'Sky', 211000)), null)
})

test('the album and track with the same remaster year outrank another release', async () => {
  const source = song('遠く遠く', '槇原敬之', '君は僕の宝物', 277946)
  const record = track('3f7bdbdODQAOY9ZHE9ZKh5', '遠く遠く - 2012 Remaster', 'Noriyuki Makihara',
    '君は僕の宝物 (2012 Remaster)', 277946)
  const compilation = { ...record, id: '0Dge4UrTMuKu1AMOumthJz', album: { name: '秋うた、冬うた。〜もう恋なんてしない' } }
  const hit = await findTrackMatch(source, async () => [compilation, record])
  assert.equal(hit?.candidate.id, record.id)
  assert.equal(hit.albumSimilarity, 1)
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  const independent = song('Clouds', 'Band', 'Summer', 210000)
  const t = track('new', 'Clouds - 2004 Remaster', 'Band', 'Summer (2004 Remaster)', 210000)
  assert.equal(pickBestMatch(independent, [t])?.albumSimilarity, 1)
  const original = track('zzz', 'Clouds', 'Band', 'Summer', 210000)
  for (const pool of [[t, original], [original, t]]) {
    assert.equal(pickBestMatch(independent, pool)?.candidate.id, original.id)
  }
  const later = track('later', 'Clouds - 2018 Remaster', 'Band', 'Summer (2018 Remaster)', 210000)
  assert.equal(pickBestMatch(independent, [t, later]), null)
  for (const patch of [{ album: { name: 'Summer (2005 Remaster)' } }, { name: 'Clouds' },
    { duration_ms: 210251 }, { is_playable: undefined }]) {
    assert.notEqual(pickBestMatch(independent, [{ ...t, ...patch }])?.albumSimilarity, 1)
  }
  assert.equal(choose(source, { ...record, artists: credits('Other Singer') }), null)
})

test('a verified Japanese artist spelling allows a marked alternate, never an unrelated toast', async () => {
  const source = song('乾杯', '長渕剛', 'All Time Best 2014 傷つき打ちのめされても、長渕剛。', 333053)
  const live = track('1gqoxWunjATKtRgQkrekL2', '乾杯', 'Tsuyoshi Nagabuchi', "長渕剛 LIVE'89", 265066)
  const other = track('3LjTqDrRSNSa4Fo4G8bf02', '乾杯', 'Tsuyoshi Nagabuchi', 'JUST ONE', 260222)
  const rival = track('0IsLzyhtrHerm83VLfSjbP', '乾杯', 'Mayday', '步步', 285720)
  const pool = [rival, live, other]
  assert.equal(pickBestMatch(source, pool), null)
  assert.equal(pickAlternateVersion(source, [rival]), null)
  assert.equal(pickAlternateVersion(source, [{ ...other, is_playable: false }]), null)
  const hit = await findTrackMatch(source, async () => pool, {}, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, other.id)
  assert.equal(hit.alternateVersion, true)
  assert.ok(hit.substitutionReasons.includes('duration'))
  assert.ok(hit.searchDiagnostics.catalogQueryCount <= 3)
})

const sa = { id: 2724175255, name: '惑星間SA', ar: credits('窓辺リカ', 'グミねんど民放', '白迦'),
  al: { name: '惑星間SA' }, dt: 414967 }
const localized = { id: '6NyV7UGY1Q5Yl1p05BhlAI', name: 'Intersteller service area', duration_ms: 414967,
  album: { id: '0XqgO8uzpAl7zegK05iNj3', name: 'Intersteller service area' }, is_playable: true,
  artists: [{ id: '6tw0KvuGj85loJXBLjxePP', name: 'Madobe rika' }, { id: '408X1zblC0K8Gb0Ha48rS6', name: 'GUMINENDOMINPOU' },
    { id: '2AHAZRZn6hzX3ZyHvQMG75', name: 'paika' }] }

test('a reviewed localized collaboration requires the exact release and all artist IDs on a fresh lookup', async () => {
  const hit = await findTrackMatch(sa, async () => assert.fail('unexpected search'), {}, {
    findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [localized.id])
      assert.ok(takeQuery())
      return [localized]
    },
  })
  assert.equal(hit?.candidate.id, localized.id)
  assert.equal(hit.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  for (const patch of [{ dt: sa.dt + 1 }, { name: '惑星間' }, { al: { name: 'Other' } }, { ar: sa.ar.slice(0, 2) }]) {
    assert.deepEqual(knownTrackIds({ ...sa, ...patch }), [])
    assert.equal(choose({ ...sa, ...patch }, localized), null)
  }
  for (const patch of [{ id: 'other' }, { album: { ...localized.album, id: 'other' } }, { duration_ms: sa.dt + 1 },
    { artists: localized.artists.slice(0, 2) }, { artists: [...localized.artists].reverse() },
    { artists: localized.artists.map((a, i) => i === 1 ? { ...a, id: 'other' } : a) },
    { is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } }]) {
    assert.equal(choose(sa, { ...localized, ...patch }), null, JSON.stringify(patch))
  }
})

test('a localized collaboration discovered by artist alone stays a review lead within the same budget', async () => {
  const unreviewed = { ...sa, id: 0 }
  const query = 'artist:"窓辺リカ"'
  const queries = songSearchQueries(unreviewed)
  assert.ok(queries.includes(query))
  assert.ok(!queries.includes('track:"惑星間SA" album:"惑星間SA"'))
  assert.ok(!songSearchQueries({ ...sa, ar: [sa.ar[0]], id: 0 }).includes(query))
  const d = {}
  const search = async q => q === query ? [localized] : []
  assert.equal(await findTrackMatch(unreviewed, search, d, { allowAlternateVersions: true }), null)
  assert.equal(d.queryTrace.filter(x => x.query === query).length, 1)
  assert.equal(d.candidates[0].id, localized.id)
  assert.ok(d.reviewReasons.includes('localized-single-unconfirmed'))
  const unverified = { ...localized, name: sa.name, artists: sa.ar, album: sa.al }
  assert.ok(pickBestMatch(unreviewed, [unverified]))
  assert.equal(await findTrackMatch(unreviewed, async q => q === query ? [unverified] : []), null)
  const denied = {}
  assert.equal(await findTrackMatch(unreviewed, async q =>
    q === query ? [localized] : [{ id: localized.id, is_playable: false }], denied), null)
  assert.ok(!denied.reviewReasons.includes('localized-single-unconfirmed'))
  const other = { ...song('星の海', '山田花子', '星の海', 200000), ar: credits('山田花子', '星川空') }
  const alt = { ...track('new', 'Sea of Stars', 'Hanako Yamada', 'Sea of Stars', other.dt),
    artists: [{ name: 'Hanako Yamada', id: 'a' }, { name: 'Sora Hoshikawa', id: 'b' }] }
  for (const change of [{}, { artists: alt.artists.slice(0, 1) }, { is_playable: undefined }, { duration_ms: 200251 }]) {
    const diag = {}
    assert.equal(await findTrackMatch(other, async q => q === 'artist:"山田花子"' ? [{ ...alt, ...change }] : [], diag), null)
    assert.equal(diag.reviewReasons.includes('localized-single-unconfirmed'), !Object.keys(change).length)
  }
  const limited = {}
  assert.equal(await findTrackMatch(unreviewed, search, limited, { maxQueries: 1 }), null)
  assert.equal(limited.catalogQueryCount, 1)
})
