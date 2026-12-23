import test from 'node:test'
import assert from 'node:assert/strict'
import { songTitles, songSearchQueries, findTrackMatch, pickBestMatch, pickAlternateVersion, knownTrackIds } from '../src/matcher.js'

const single = (name, artist, dt) => ({ name, ar: [{ name: artist }], al: { name }, dt })
const choose = (song, track) => pickBestMatch(song, [track]) || pickAlternateVersion(song, [track])
const ep = single('我们有一整晚 We Got a Whole Night', '玫瑰岛RoseIsland乐队', 251872)
const local = {
  id: '3acuaJWn9xx4f1vXwEdZ1F', name: '我们有一整晚', is_playable: true, duration_ms: 251872,
  artists: [{ id: '6ej8sCAKgDzQjP13thMnUC', name: '玫瑰岛' }],
  album: { id: '20ocKwca4ClkGmyJM3KKOE', name: '我们有一整晚' },
  disc_number: 1, track_number: 1, external_ids: { isrc: 'CN2DY2507043' },
}
const studio = { ...single('单身旅记', '八仙 8Immortals', 238956), id: 2097814963, alia: ['录音室版'] }
const session = {
  id: '5NwebCtC7RF78RRTCcgPc6', name: '单身旅记 - 录音室版', duration_ms: 238956, is_playable: true,
  album: { id: '6YoPqxzNKlbx3XXgzAmWI3', name: '单身旅记 (录音室版)' },
  artists: [{ name: '保质期艺术家', id: '5tcIdHcEbbXTiOAmwMMT3D' }, { name: '八仙8Immortals', id: '1WNGzGFLVVbuComaiSZ4Iz' },
    { name: '网易音乐人', id: '1840oxJvI0wXiRU42BSmoY' }],
  disc_number: 1, track_number: 1, external_ids: { isrc: 'HKG731662363' },
}

test('an exact bilingual band release can be found with a single local-language query', async () => {
  const queries = [], d = {}
  const hit = await findTrackMatch(ep, async q => { queries.push(q); return [local] }, d)
  assert.deepEqual(queries, ['track:"我们有一整晚" artist:"玫瑰岛"'])
  assert.equal(hit.candidate.id, local.id)
  assert.equal(hit.identityEvidence, 'bilingual-band-release')
  assert.equal(d.identityReviewRequired, true)
  assert.deepEqual(songTitles(ep), [ep.name])
  const s = single('午夜航线 Night Flight', '新航线NewFlight樂隊', 201111)
  const other = { ...local, name: '午夜航线', duration_ms: s.dt, artists: [{ id: 'abc', name: '新航线' }],
    album: { name: '午夜航线', id: 'ep' } }
  assert.equal(pickBestMatch(s, [other])?.identityEvidence, 'bilingual-band-release')
})

test('no standalone alias or suffix stripping for editions, members, other releases or near durations', () => {
  for (const patch of [
    { duration_ms: ep.dt - 1 }, { is_playable: false }, { is_playable: undefined }, { restrictions: { reason: 'market' } },
    { album: { ...local.album, name: '专辑' } }, { album: { name: local.name } }, { external_ids: {} },
    { track_number: 2 }, { artists: [{ name: '玫瑰岛' }] }, { artists: [...local.artists, { name: 'Guest' }] },
    { artists: [{ name: '玫瑰湾', id: 'other' }] }, { name: local.name + ' (Live)' },
  ]) assert.equal(choose(ep, { ...local, ...patch }), null, JSON.stringify(patch))
  for (const suffix of ['Live Version', 'Remix Version', 'Part Two', 'We Got a Whole Night feat. Guest']) {
    assert.equal(choose(single(local.name + ' ' + suffix, ep.ar[0].name, ep.dt), local), null)
  }
  assert.equal(choose({ ...ep, ar: [...ep.ar, { name: 'Guest' }] }, local), null)
  assert.equal(choose({ ...ep, no: 3 }, local), null)
  assert.equal(choose({ ...ep, al: { name: 'Collection' } }, local), null)
})

test('reviewed studio cast is scoped to the full release, with one budgeted read', async () => {
  assert.deepEqual(knownTrackIds(studio), [session.id])
  assert.deepEqual(knownTrackIds({ ...studio, alia: ['现场版'] }), [])
  assert.deepEqual(knownTrackIds({ ...studio, alia: [], tns: ['录音室版'] }), [session.id])
  assert.deepEqual(knownTrackIds({ ...studio, dt: 260842 }), [])
  assert.deepEqual(knownTrackIds({ ...studio, ar: [{ name: 'Other' }] }), [])
  const d = {}
  const hit = await findTrackMatch(studio, async () => assert.fail('unneeded text query'), d, {
    maxQueries: 1, findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [session.id])
      assert.ok(takeQuery())
      return [session]
    },
  })
  assert.equal(hit.candidate.id, session.id)
  assert.equal(hit.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(d.catalogQueryCount, 1)
  assert.equal(choose({ ...studio, id: 555 }, session), null)
  for (const patch of [{ duration_ms: 260842 }, { name: '单身旅记 (Live)' }, { is_playable: false },
    { is_playable: undefined }, { restrictions: { reason: 'market' } }, { external_ids: {} }, { track_number: 2 },
    { artists: session.artists.slice(0, 2) }, { artists: [...session.artists].reverse() },
    { artists: session.artists.map((a,i) => i === 1 ? { ...a, id: 'wrong' } : a) },
    { album: { ...session.album, id: 'other' } }]) {
    assert.equal(choose(studio, { ...session, ...patch }), null, JSON.stringify(patch))
  }
})

test('studio notes are not titles, and paired Japanese and Chinese query hints remain retrieval-only', () => {
  assert.deepEqual(songTitles({ ...studio, id: 1, tns: ['錄音室版'] }), ['单身旅记'])
  assert.deepEqual(songTitles(single('录音室版', 'Artist', 200000)), ['录音室版'])
  const s = single('雪の海岸（下雪的海岸 ）', '歌手甲', 230000)
  const queries = songSearchQueries(s)
  assert.ok(queries.includes('track:"雪の海岸" artist:"歌手甲"'))
  assert.ok(queries.includes('track:"下雪的海岸"'))
  assert.ok(!songTitles(s).includes('下雪的海岸'))
  assert.ok(!songSearchQueries({ ...s, name: '雪の海岸（现场版）' }).includes('track:"现场版"'))
})
