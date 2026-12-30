import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const choose = (song, tracks) => pickBestMatch(song, tracks) || pickAlternateVersion(song, tracks)

// Public session and pressing credits are cited alongside the reviewed row.
const source = { id: 1980004799, name: 'You Need Me', ar: [{ name: '野力奏一' }, { name: '国分友里恵' }],
  dt: 295896, al: { name: 'Noriki' }, no: 1 }
const original = { id: '2U8Q1DYVNLaUbImlFfY0hW', name: 'YOU NEED ME', is_playable: true,
  artists: [{ name: 'Noriki', id: '5l9VJDyuWpDcLRRMPV4iWo' }], duration_ms: 293466,
  album: { id: '6lxQfXC6TPFnNPtH4afah7', name: 'ノリキ' }, disc_number: 1, track_number: 1,
  external_ids: { isrc: 'JPTO09529220' } }
const compilation = { ...original, id: '48OEwwsCiRwL82VzbE5XFs', name: 'You Need Me', track_number: 3,
  album: { id: '4uuUTNIFvR4d1igJAwSm10', name: 'Pacific Coast Fusion Drive' } }

test('verified band billing prefers the source release and checks the original in one lookup', async () => {
  for (const pool of [[original, compilation], [compilation, original]]) {
    assert.equal(pickBestMatch(source, pool)?.candidate.id, original.id)
  }
  const hit = await findTrackMatch(source, async () => assert.fail('unexpected search'), {}, {
    maxQueries: 1, findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [original.id])
      assert.ok(takeQuery())
      return [original]
    },
  })
  assert.equal(hit.candidate.id, original.id)
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  const afterDenial = is_playable => findTrackMatch(source, async () => [compilation, { ...original, is_playable }], {}, {
    maxQueries: 2, findKnownTracks: async (_, { takeQuery }) => {
      assert.ok(takeQuery())
      return [{ ...original, is_playable: false }]
    },
  })
  const fallback = await afterDenial(undefined)
  assert.equal(fallback?.candidate.id, compilation.id)
  assert.ok(!fallback.alternateVersion)
  assert.equal((await afterDenial(true))?.candidate.id, original.id)
})

test('a compilation can change position only on the verified release with identical recording evidence', () => {
  for (const patch of [{ no: 2 }, { id: 0 }, { dt: source.dt + 1 }, { ar: source.ar.slice(0, 1) },
    { ar: [...source.ar].reverse() }, { al: { name: 'Other' } }]) {
    assert.deepEqual(knownTrackIds({ ...source, ...patch }), [])
    assert.equal(choose({ ...source, ...patch }, [original, compilation]), null)
  }
  for (const track of [original, compilation]) {
    for (const change of [{ name: 'You Need Me - Live' }, { is_playable: undefined }, { is_playable: false },
      { album: { ...track.album, id: 'other' } }, { album: { ...track.album, name: 'Other' } },
      { artists: [{ name: 'Noriki', id: 'wrong' }] }, { duration_ms: track.duration_ms + 1 },
      { external_ids: {} }, { external_ids: { isrc: 'USABC9900001' } }, { disc_number: 2 },
      { track_number: track.track_number + 1 }, { restrictions: { reason: 'market' } }]) {
      assert.equal(choose(source, [{ ...track, ...change }]), null, JSON.stringify(change))
    }
  }
  assert.equal(choose(source, [{ ...compilation, id: 'Z'.repeat(22) }]), null)
})

const song = { name: 'Quiet Shore', ar: [{ name: 'Maple' }], al: { name: 'Waves' }, dt: 220000 }
const cut = { name: 'Quiet Shore - 2025 Studio Version', id: 'studio', album: { name: 'Late', id: 'release' },
  artists: [{ name: 'Maple', id: 'one' }], duration_ms: 219500, track_number: 3, disc_number: 1,
  external_ids: { isrc: 'USABC2500001' }, is_playable: true }

test('a close studio re-recording is an alternate, ahead of a distant cut but behind an original', async () => {
  const short = { ...cut, id: 'short', name: song.name, duration_ms: 198000, external_ids: { isrc: 'USABC0100001' } }
  const same = { ...short, id: 'same', duration_ms: song.dt - 900, album: { name: 'Waves' } }
  assert.equal(pickBestMatch(song, [cut, short]), null)
  const hit = await findTrackMatch(song, async () => [short, cut], {}, { allowAlternateVersions: true })
  assert.equal(hit.candidate.id, cut.id)
  assert.equal(hit.alternateVersion, true)
  assert.equal(choose(song, [cut, same, short]).candidate.id, same.id)
  assert.equal(pickAlternateVersion(song, [cut, same]).candidate.id, same.id)
  for (const patch of [{ name: 'Quiet Shore - 2025 Studio Version Part II' }, { duration_ms: song.dt + 2501 },
    { artists: [{ name: 'Another', id: 'two' }] }, { is_playable: false }, { external_ids: {} },
    { artists: [...cut.artists, { name: 'Guest', id: 'two' }] }, { album: { name: 'Karaoke', id: 'bad' } }]) {
    assert.equal(choose(song, [{ ...cut, ...patch }]), null, JSON.stringify(patch))
  }
})

test('an infinitive in an album subtitle is not a concert label', () => {
  const bSide = { ...song, al: { name: 'The Prize (Live To Be Free)' } }
  const single = { ...cut, name: song.name, album: { name: song.name } }
  assert.ok(pickBestMatch(bSide, [single]))
  for (const name of ['The Prize (Live)', 'The Prize (Live at Dawn)', 'Live in Paris (Live To Be Free)',
    'The Prize (Live to Tape)', 'The Prize (Live To Be Free) Unplugged']) {
    assert.equal(pickBestMatch({ ...song, al: { name } }, [single]), null)
  }
  assert.equal(pickBestMatch(bSide, [{ ...single, name: song.name + ' - Live' }]), null)
})

test('verified performer spellings do not transfer to an unrelated cover on the same album', async () => {
  for (const [credit, name] of [['アナログフィッシュ', 'Analogfish'], ['阿川泰子', 'Yasuko Agawa']]) {
    const s = { ...song, ar: [{ name: credit }] }
    const track = { ...cut, name: song.name, album: song.al, artists: [{ name }], duration_ms: s.dt }
    const cover = { ...track, id: 'cover', artists: [{ name: 'Unrelated Performer' }] }
    assert.equal(choose(s, [cover]), null)
    const hit = await findTrackMatch(s, async () => [cover, track])
    assert.equal(hit.candidate.id, track.id)
    assert.equal(hit.searchDiagnostics.identityReviewRequired, false)
    assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  }
})
