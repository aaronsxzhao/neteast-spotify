import assert from 'node:assert/strict'
import test from 'node:test'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const song = { id: 432821964, name: '恋', ar: [{ name: '星野源' }], al: { name: '恋' },
  dt: 253333, tns: ['日剧《逃避虽可耻但有用》主题曲'] }
const single = { id: '1vNwRQj10QOLTOTyQYvD0s', name: 'Koi', duration_ms: 253333, is_playable: true,
  artists: [{ name: 'Gen Hoshino', id: '1S2S00lgLYLGHWA44qGEUs' }], album: { name: 'Koi' } }
const album = { ...single, id: '4nmjL1mUKOAfAbo9QG9tSE', album: { name: 'POP VIRUS' }, duration_ms: 251266 }
const lookup = track => async (_, { ids, takeQuery }) => {
  assert.deepEqual(ids, [single.id])
  return takeQuery() ? [track] : []
}

test('Koi prefers the verified single, even if the album appears first', async () => {
  const hit = await findTrackMatch(song, () => assert.fail('unexpected search'), {},
    { findKnownTracks: lookup(single), allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, single.id)
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  assert.equal(hit.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(pickBestMatch(song, [album, single])?.candidate.id, single.id)
  assert.equal(pickBestMatch(song, [album]), null)
  assert.equal(pickAlternateVersion(song, [album], { manual: false }), null)
  const fallback = await findTrackMatch(song, async query =>
    query === 'track:"Koi" artist:"Gen Hoshino"' ? [album] : [], {},
    { findKnownTracks: lookup({ ...single, is_playable: false }), allowAlternateVersions: true })
  assert.equal(fallback?.candidate.id, album.id)
  assert.equal(fallback.searchDiagnostics.catalogQueryCount, 2)
  assert.equal(fallback.alternateVersion, true)
  assert.deepEqual(fallback.substitutionReasons, ['alternate-release'])
  assert.equal(await findTrackMatch(song, async () => [album]), null)
  for (const availability of [undefined, false]) {
    const later = await findTrackMatch(song, async q => q.includes('星野源') ? [single] : [album], {}, {
      findKnownTracks: lookup({ ...single, is_playable: availability, catalogAvailability: 'unknown' }),
      allowAlternateVersions: true,
    })
    assert.equal(later?.candidate.id, single.id)
  }
  assert.equal(await findTrackMatch(song, async () => [album], {},
    { findKnownTracks: lookup({ ...single, is_playable: false }), allowAlternateVersions: true, maxQueries: 1 }), null)
})

test('both localized editions require intact fingerprints, artist ID and explicit playability', async () => {
  for (const change of [{ id: 0 }, { name: '別曲' }, { al: { name: 'Other' } },
    { ar: [...song.ar, { name: 'Guest' }] }, { dt: song.dt + 1 }]) {
    const changed = { ...song, ...change }
    assert.deepEqual(knownTrackIds(changed), [])
    assert.equal(pickBestMatch(changed, [single]), null)
    assert.equal(pickAlternateVersion(changed, [album]), null)
  }
  for (const candidate of [single, album]) {
    for (const patch of [{ id: 'other' }, { artists: [{ name: 'Gen Hoshino', id: 'other' }] },
      { artists: [{ name: 'Gen Hoshino' }] }, { artists: [...candidate.artists, { name: 'Guest' }] },
      { name: 'Koi (Arr. for String Quartet by Aiki Imamura)' }, { name: 'Koi - Instrumental' },
      { album: { name: 'Other' } }, { duration_ms: candidate.duration_ms + 1 },
      { is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } }]) {
      const wrong = { ...candidate, ...patch }
      assert.equal(pickBestMatch(song, [wrong]), null)
      assert.equal(pickAlternateVersion(song, [wrong]), null)
      assert.equal(await findTrackMatch(song, async () => [wrong], {},
        { allowAlternateVersions: true, maxQueries: 2 }), null)
    }
  }
})

test('unverified localized singles stay visible for review without guessing either identity', async () => {
  const other = { name: '夢', ar: [{ name: '山田花子' }], al: { name: '夢' }, dt: 198000 }
  const translated = { ...single, id: 'lead', name: 'Dream', album: { name: 'Dream' },
    artists: [{ id: 'singer', name: 'Hanako Yamada' }], duration_ms: other.dt }
  for (const [source, lead] of [[{ ...song, id: 0 }, single], [other, translated]]) {
    const rivals = Array.from({ length: 6 }, (_, i) => ({ ...lead, id: 'cover' + i, name: source.name,
      artists: [{ name: 'Other' }], duration_ms: source.dt + 60000 }))
    const d = {}
    const result = await findTrackMatch(source, async () => [...rivals, lead], d, { allowAlternateVersions: true })
    assert.equal(result, null)
    assert.ok(d.reviewReasons.includes('localized-single-unconfirmed'))
    assert.equal(d.identityReviewRequired, true)
    assert.equal(d.candidates[0].id, lead.id)
    assert.equal(d.candidates[0].eligible, false)
    assert.equal(d.stageQueryCounts['budget-recovery'], undefined)
  }
  for (const change of [{ duration_ms: other.dt + 251 }, { is_playable: undefined },
    { restrictions: { reason: 'market' } }, { album: { name: 'Compilation' } },
    { artists: [{ name: '別人' }] }, { artists: [...translated.artists, { name: 'Guest' }] }]) {
    const d = {}
    assert.equal(await findTrackMatch(other, async () => [{ ...translated, ...change }], d), null)
    assert.ok(!d.reviewReasons.includes('localized-single-unconfirmed'))
  }
})
