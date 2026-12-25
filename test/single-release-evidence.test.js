import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, pickBestMatch, pickAlternateVersion, songSearchQueries } from '../src/matcher.js'
import { SyncService } from '../src/sync.js'

const select = (song, track) => pickBestMatch(song, [track]) || pickAlternateVersion(song, [track])
const source = (name, artist, dt) => ({ name, ar: [{ name: artist }], al: { name }, dt })
const single = (name, artist, duration_ms) => ({
  name, artists: [{ name: artist, id: 'band' }], duration_ms, is_playable: true, id: 'track',
  external_ids: { isrc: 'DGA052694131' }, track_number: 1, disc_number: 1, album: { name, id: 'single' },
})
const incomplete = [
  { is_playable: false }, { is_playable: undefined }, { restrictions: { reason: 'market' } },
  { track_number: 2 }, { disc_number: 2 }, { external_ids: {} }, { id: undefined },
]

test('the full Chinese band suffix requires an identical lead single and is flagged for review', async () => {
  const s = source('我们的盛宴', '盘尼西林', 256387)
  const t = single('我們的盛宴', '盤尼西林樂隊', s.dt)
  const d = {}
  const hit = await findTrackMatch(s, async query => {
    assert.equal(query, 'track:"我们的盛宴" artist:"盘尼西林"')
    return [t]
  }, d)
  assert.equal(hit.identityEvidence, 'corroborated-band-suffix')
  assert.equal(d.identityReviewRequired, true)
  assert.equal(d.catalogQueryCount, 1)
  for (const patch of [...incomplete, { album: { name: t.name } }, { album: { name: '合集', id: 'ep' } },
    { duration_ms: s.dt + 1 }, { artists: [{ name: '盤尼西林樂隊' }] },
    { artists: [...t.artists, { name: 'Guest' }] }, { name: t.name + ' (Live)' }]) {
    assert.equal(select(s, { ...t, ...patch }), null, JSON.stringify(patch))
  }
  for (const name of ['盤尼西林致敬樂隊', '盤尼西林合唱團', '盤尼西林樂隊主唱']) {
    assert.equal(select(s, single(t.name, name, s.dt)), null)
  }
  assert.equal(select({ ...s, no: 2 }, t), null)
  const other = source('山里的风', '新大陆', 175200)
  const release = single('山裡的風', '新大陸樂隊', other.dt)
  assert.equal(select(other, release)?.identityEvidence, 'corroborated-band-suffix')
  assert.equal(select({ ...other, al: { name: '唱片' } }, { ...release, album: { name: '唱片', id: 'album' } }), null)
})

test('a separate soundtrack single needs the original show, role, title, primary performer and timing', async () => {
  const s = { ...source('你的童话', '徐佳莹', 327001), al: { name: '《你也有今天》影视剧原声带' },
    tns: ['《你也有今天》影视剧片尾曲'] }
  const t = { ...single('你的童話', 'LaLa Hsu', s.dt), name: '你的童話 (電視劇《你也有今天》片尾曲)' }
  const d = {}
  const hit = await findTrackMatch(s, async q => q === 'track:"你的童话" artist:"LaLa Hsu"' ? [t] : [], d)
  assert.equal(hit?.titleEvidence, 'corroborated-soundtrack-single')
  assert.equal(d.catalogQueryCount, 2)
  assert.ok(!songSearchQueries({ ...s, tns: ['《你也有今天》影視劇片頭曲'] }).some(q => q.includes('片頭曲')))
  for (const patch of [...incomplete, { name: t.name.replace('今天', '明天') },
    { name: t.name.replace('片尾', '片頭') }, { name: t.name.replace('電視劇', '電影') },
    { name: t.name + ' (伴奏)' }, { name: '你' + t.name }, { duration_ms: s.dt + 1 },
    { album: { name: '另一首歌', id: 'other' } }, { artists: [{ name: 'Other', id: 'other' }] },
    { artists: [...t.artists, { name: 'Guest' }] }]) {
    assert.equal(select(s, { ...t, ...patch }), null, JSON.stringify(patch))
  }
  assert.equal(select({ ...s, tns: [] }, t), null)
  assert.equal(select({ ...s, al: { name: '《别的剧》影视剧原声带' } }, t), null)
  const film = { ...source('等风', 'Artist', 166100), al: { name: '《风起》电影原声带' }, alia: ['《风起》电影主题曲'] }
  const filmSingle = { ...single('等風', 'Artist', film.dt), name: '等風（電影《風起》主題曲）' }
  assert.equal(select(film, filmSingle)?.titleEvidence, 'corroborated-soundtrack-single')
})

const cinema = { ...source('シネマみたいな (feat. 重音テト)', '怠惰駄堕', 124800), id: 3435909229,
  ar: [{ name: '怠惰駄堕' }, { name: '重音テト' }] }
const intl = {
  ...single('Cinema (feat. KASANE TETO)', 'Taidada', cinema.dt),
  id: '1PXewzDWMUzDyDx4fGmrjf', uri: 'spotify:track:1PXewzDWMUzDyDx4fGmrjf',
  artists: [{ name: 'Taidada', id: '75uCf2npW3Rhy0448U8WUR' }, { name: 'Kasane Teto', id: '4JX0GdKx8EduY2Ck7qac4H' }],
  album: { name: 'Cinema (feat. KASANE TETO)', id: '6vEw7nWFP7x9RBPBVUNXvz' }, external_ids: { isrc: 'QT66T2670699' },
}

test('the playable international pressing needs both artist identities and the shared recording code', async () => {
  const hit = await findTrackMatch(cinema, assert.fail, {}, { findKnownTracks: async (_, { ids, takeQuery }) => {
    assert.deepEqual(ids, [intl.id])
    assert.ok(takeQuery())
    return [intl]
  } })
  assert.equal(hit?.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  for (const patch of [...incomplete, { external_ids: { isrc: 'QT66T2670700' } }, { track_number: undefined },
    { artists: [intl.artists[0], { name: 'Kasane Teto', id: 'other' }] }, { artists: intl.artists.slice(0, 1) },
    { name: 'Cinema (feat. KASANE TETO) [Sped Up]' }]) {
    assert.equal(select(cinema, { ...intl, ...patch }), null, JSON.stringify(patch))
  }
  assert.equal(select({ ...cinema, id: 1 }, intl), null)
})

test('same-day repair reuses complete recording evidence and never trusts a stale or denied pressing', async () => {
  const timezone = 'Asia/Shanghai'
  const state = { settings: { timezone, neteaseCookie: 'MUSIC_U=test' }, spotify: { refreshToken: 'test' },
    sync: { playlistId: 'playlist', history: [] } }
  const spotify = { async searchTracks() { return [intl] }, async replacePlaylist() {}, async updatePlaylist() {} }
  const service = new SyncService({ state, async update(fn) { fn(state) } }, spotify, async () => [cinema])
  const first = await service.run({ requireExistingPlaylist: true })
  assert.equal(first.matches[0].spotify.isrc, intl.external_ids.isrc)
  spotify.searchTracks = async () => { throw Error('new lookup') }
  const repair = await service.run({ retryUnmatched: true })
  assert.equal(repair.matches[0].searchStage, 'same-day-confirmed')
  for (const patch of [{ playable: false }, { isrc: 'WRONG' }, { artistIds: ['wrong'] }]) {
    state.sync.lastSuccessfulRun = structuredClone(first)
    Object.assign(state.sync.lastSuccessfulRun.matches[0].spotify, patch)
    await assert.rejects(service.run({ retryUnmatched: true }), /new lookup/)
  }
})

test('verified bilingual group names resolve without inferred cross-language credits', () => {
  for (const [s, t] of [
    [source('クルージング・オン', 'ブレッド&バター', 265868), single('クルージング・オン', 'Bread And Butter', 265800)],
    [source('妹', 'Tin Pan Alley', 387866), single('妹', 'ティン・パン・アレー', 387866)],
  ]) {
    assert.equal(pickBestMatch(s, [t])?.primaryMatch, true)
    assert.equal(select(s, { ...t, artists: [{ name: 'Other' }] }), null)
  }
})
