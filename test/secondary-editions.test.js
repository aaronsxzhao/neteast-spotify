import test from 'node:test'
import assert from 'node:assert/strict'
import { pickBestMatch, pickAlternateVersion, findTrackMatch } from '../src/matcher.js'

const theme = { id: 4989685, name: 'ロマンティックあげるよ', ar: [{ name: '橋本潮' }], dt: 230066,
  al: { name: 'ドラゴンボール全曲集' }, tns: ['TVアニメ「DRAGON BALL」ED1テーマ'] }
const film = { id: 2788529, name: 'Loving Strangers', ar: [{ name: 'Jocelyn Pook' }, { name: 'Russian Red' }],
  al: { name: 'Habitación En Roma' }, dt: 239000 }
// Simulate future availability. No fixture certifies a market entitlement.
function track(id, name, artist, artistId, album, albumId, duration_ms) {
  return { id, name, artists: [{ id: artistId, name: artist }], album: { id: albumId, name: album }, duration_ms, is_playable: true }
}
const studio = track('5quSebVkMjqDdc7JwPGgQV', film.name, 'Russian Red', '47wB3vlOd130dM3k5fADQw',
  film.al.name, '7B63OUx67Z3AeNh6DWg0Xu', 239080)
const collection = track('0PpDlU1d96vDp1xTOp3fCj', film.name, 'Russian Red', '47wB3vlOd130dM3k5fADQw',
  'Tarifa Groove Collections 11', '4nXvf4f86n8xxFTpYGriwX', 229213)
const remakes = [
  track('6jrUkiTkD90JPUWcPfO8w1', theme.name + ' (21st century ver.)', '橋本潮', '6rh54tROaLOFxWkHMPIs3q',
    'アニソン No.1 Vol.2 Self Cover Best Hit Selection', '1r6tlmd0G6GGLisI6zBg6j', 240453),
  track('2AjDoF7ztOsQONrBb5yMfO', 'Romantic Ageru Yo - 21st Century Version', 'Ushio Hashimoto', '3bLgzFw53ebHGdsJxGeNVS',
    'Anison No.1 Vol.2', '7vBIXQY4Fzvs6NZzkSTyUf', 240453),
  track('74J7y0GHbxsLdhJzU8ayqd', theme.name + ' (ドラゴンボール)', 'Ushio Hashimoto', '3bLgzFw53ebHGdsJxGeNVS',
    'アニソンLive大全集 熱烈!アニソン魂「アニたまLive」vol.1 in AJF 2004', '7I0rhR7ROC1jJGKEHYVQDW', 229200),
]
const choose = (s, t) => pickBestMatch(s, [t]) || pickAlternateVersion(s, [t])

test('alternate releases bind track, ordered performer, album, duration and fresh playability', () => {
  for (const t of [...remakes, collection]) {
    const song = t === collection ? film : theme
    assert.equal(pickBestMatch(song, [t]), null)
    assert.equal(pickAlternateVersion(song, [t])?.alternateVersion, true, t.name)
    for (const patch of [{ is_playable: false }, { is_playable: undefined }, { restrictions: { reason: 'market' } },
      { artists: [{ ...t.artists[0], id: 'other' }] }, { artists: [...t.artists, { name: 'Other' }] },
      { album: { ...t.album, id: 'other' } }, { duration_ms: t.duration_ms + 1 }, { name: 'Other song' }]) {
      assert.equal(choose(song, { ...t, ...patch }), null, t.name + ' ' + JSON.stringify(patch))
    }
  }
  assert.equal(choose({ ...film, ar: [{ name: 'Other' }, film.ar[1]] }, collection), null)
  assert.equal(choose({ ...theme, id: 18 }, remakes[1]), null)
})

test('delimited century labels only support a different edition, never another performer or composition', () => {
  const s = { name: 'Moonlight', dt: 200000, ar: [{ name: 'Singer' }] }
  const t = track('track', 'Moonlight - 21st Century Version', 'Singer', 's', 'New release', 'a', 235000)
  assert.equal(choose(s, t)?.alternateVersion, true)
  assert.equal(choose(s, { ...t, name: 'Moonlight (20th Century Ver.)' })?.alternateVersion, true)
  for (const name of ['Moonlight in the 21st Century', 'Moonlight (Another Day)', 'Moonlight - Instrumental - 21st Century Version']) {
    assert.equal(choose(s, { ...t, name }), null, name)
  }
  assert.equal(choose(s, { ...t, artists: [{ name: 'Cover band' }] }), null)
})

test('concert series credit requires theme metadata, full series, primary, timing and a live album', () => {
  const s = { name: '朝の風', dt: 200000, ar: [{ name: '朝田' }], al: { name: '星の海主題歌集' },
    tns: ['TVアニメ「星の海」OPテーマ'] }
  const t = track('song', '朝の風 (星の海)', '朝田', 'singer', 'Live 2018', 'release', 201000)
  assert.equal(choose(s, t)?.alternateVersion, true)
  assert.equal(choose({ ...s, tns: [] }, t), null)
  assert.equal(choose({ ...s, al: { name: '星の海' } }, t), null)
  for (const patch of [{ name: '朝の風 (星の空)' }, { album: { name: 'Studio', id: 'a' } },
    { album: { name: 'Live' } }, { artists: [{ name: '別人' }] }, { duration_ms: 202501 }, { is_playable: undefined }]) {
    assert.equal(choose(s, { ...t, ...patch }), null)
  }
})

async function probe(song, tracks, options = {}) {
  const calls = [], diagnostics = {}
  const hit = await findTrackMatch(song, async q => { calls.push(q); return [] }, diagnostics, {
    allowAlternateVersions: true, findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.equal(ids.length, 1)
      if (!takeQuery()) return []
      calls.push(ids[0])
      return tracks.filter(t => t.id === ids[0])
    }, ...options,
  })
  assert.equal(diagnostics.catalogQueryCount, calls.length)
  assert.equal(diagnostics.knownTrackQueryCount + diagnostics.queryCount, calls.length)
  assert.ok(calls.length <= (options.maxQueries ?? 18))
  return { hit, calls }
}

test('only explicit denial unlocks a direct collection lookup, charged against the same budget', async () => {
  const denied = { ...studio, is_playable: false }
  assert.deepEqual((await probe(film, [studio, collection])).calls, [studio.id])
  for (const tracks of [[collection], [{ ...studio, is_playable: undefined }, collection], [{ ...studio, album: {} }, collection]]) {
    assert.equal((await probe(film, tracks)).calls.includes(collection.id), false)
  }
  const { hit } = await probe(film, [denied, collection])
  assert.equal(hit.candidate.id, collection.id)
  assert.equal(hit.alternateVersion, true)
  assert.equal((await probe(film, [denied, collection], { maxQueries: 1 })).hit, null)
  assert.equal((await probe(film, [denied, collection], { allowAlternateVersions: false })).hit, null)
})

test('direct edition probes share second pass, skip denied IDs, stop on success, propagate cooldown', async () => {
  for (const [i, t] of remakes.entries()) {
    const { hit, calls } = await probe(theme, [t])
    assert.equal(hit.candidate.id, t.id)
    assert.equal(hit.alternateVersion, true)
    assert.deepEqual(calls.filter(id => remakes.some(r => r.id === id)), remakes.slice(0, i + 1).map(r => r.id))
  }
  assert.equal((await probe(theme, remakes.map(t => ({ ...t, is_playable: false })))).hit, null)
  assert.equal((await probe(theme, remakes, { maxQueries: 2 })).hit, null)
  assert.equal((await probe({ ...theme, dt: theme.dt + 1 }, remakes)).hit, null)
  let reads = 0
  await assert.rejects(findTrackMatch(theme, async () => [{ ...remakes[0], is_playable: false }], {}, {
    allowAlternateVersions: true, findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [remakes[1].id])
      assert.ok(takeQuery())
      reads++
      throw Object.assign(Error('cooldown'), { status: 429 })
    },
  }), { status: 429 })
  assert.equal(reads, 1)
})
