import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const credits = names => names.map(name => ({ name }))
const song = (id, name, artists, album, dt) => ({ id, name, ar: credits(artists), al: { name: album }, dt })
const track = (id, name, artists, album, duration_ms) => ({
  id, name, artists: credits(artists), album: { name: album }, duration_ms, is_playable: true,
})

const source = song(22821100, 'Luv(sic.) Part 3 (feat. Shing02)', ['Nujabes', 'Shing02'], 'modal soul', 336866)
const modalSoul = track('4uKHcHM23YxcZQcixLxjWZ', 'Luv (sic.) pt3', ['Nujabes', 'Shing02'], 'Modal Soul', 337880)
const hexalogy = track('1TIcTIFOOdqQzQOFrxgACz', modalSoul.name, ['Nujabes', 'Shing02'], 'Luv(sic) Hexalogy', 374200)

test('Part 3 and pt3 match within the same verified release in the first query', async () => {
  const query = 'track:"Luv(sic.) Part 3" artist:"Nujabes"'
  const hit = await findTrackMatch(source, async value => value === query ? [hexalogy, modalSoul] : [])
  assert.equal(hit?.candidate.id, modalSoul.id)
  assert.equal(hit?.titleEvidence, 'corroborated-numbered-part')
  assert.equal(hit?.searchDiagnostics.catalogQueryCount, 1)
  assert.equal(pickBestMatch(source, [hexalogy]), null)

  for (const changes of [
    { name: 'Luv (sic.) pt2' },
    { name: 'Luv (sic.) Part 2' },
    { name: 'Luv (sic.)' },
    { album: hexalogy.album },
    { duration_ms: source.dt + 2501 },
    { artists: credits(['Nujabes']) },
    { artists: credits(['Nujabes', 'Another Artist']) },
    { name: 'Luv (sic.) pt3 (Instrumental)' },
    { is_playable: false },
  ]) assert.equal(pickBestMatch(source, [{ ...modalSoul, ...changes }]), null, JSON.stringify(changes))
})

test('another numbered series keeps the chapter number and the complete album', () => {
  const source = song(0, 'Open Skies Part 12', ['A Composer'], 'Open Skies Suite', 200000)
  const original = track('same-part', 'Open Skies Pt.12', ['A Composer'], 'Open Skies Suite', 200200)
  const wrongPart = { ...original, id: 'wrong-part', name: 'Open Skies Part 11' }
  assert.equal(pickBestMatch(source, [wrongPart, original])?.titleEvidence, 'corroborated-numbered-part')
  assert.equal(pickBestMatch(source, [wrongPart]), null)
  assert.equal(pickAlternateVersion(source, [wrongPart]), null)
})

const reviewedCases = [
  {
    source: song(22833488, '소년이여', ['G-DRAGON'], 'Heartbreaker', 209293),
    target: track('4zXViIlvKDAjvIG5Keff87', 'A Boy', ['G-DRAGON'], 'Heartbreaker', 209293),
    rival: track('1LERA11k6mBQVtPON9xrxX', 'A Boy', ['G-DRAGON'], 'Shine A Light', 196893),
  },
  {
    source: song(2678565386, 'Luxury', ['한나'], '한나 Digital Single(Luxury)', 220577),
    target: track('5BJacoHenK3PeuWoO9SI7e', 'Luxury', ['Hannah'], 'Luxury', 220577),
    rival: track('3nbqTAfN2sU0LkwJpOaMjQ', 'Luxury(Club Version)', ['Hannah'], 'Luxury', 238080),
  },
  {
    source: song(518863391, '흐림', ['Kiggen', '颂乐'], '흐림', 209292),
    target: track('3PbIUvrRWj8b2W3lW6l2OO', 'Cloudy (feat. Solar)', ['Kiggen', 'Solar'], 'Cloudy', 209292),
    rival: track('3Et9ex6WrxoZBOE1EJrkIX', 'Partly Cloudy', ['Kiggen'], 'Cloudy', 100663),
  },
]

for (const { source, target, rival } of reviewedCases) {
  test(`reviewed ${source.name} requires current playable metadata and both fingerprints`, async () => {
    const hit = await findTrackMatch(source, async () => assert.fail('unnecessary search'), undefined, {
      findKnownTracks: async (_source, { ids, takeQuery }) => {
        assert.deepEqual(ids, [target.id])
        assert.equal(takeQuery(), true)
        return [target]
      },
    })
    assert.equal(hit?.candidate.id, target.id)
    assert.equal(hit?.identityEvidence, 'reviewed-recording-fingerprint')
    assert.equal(hit?.searchDiagnostics.catalogQueryCount, 1)
    assert.equal(pickBestMatch(source, [rival]), null)
    assert.equal(pickBestMatch(source, [{ ...target, is_playable: false }]), null)
    assert.equal(pickBestMatch(source, [{ ...target, album: { name: 'Another Release' } }]), null)
    assert.equal(pickBestMatch(source, [{ ...target, artists: credits(['Another Artist']) }]), null)
    assert.equal(pickBestMatch(source, [{ ...target, duration_ms: target.duration_ms + 1 }]), null)
    assert.deepEqual(knownTrackIds({ ...source, ar: [...source.ar, { name: 'Another Artist' }] }), [])
    assert.deepEqual(knownTrackIds({ ...source, al: { name: 'Another Release' } }), [])
    assert.deepEqual(knownTrackIds({ ...source, dt: source.dt + 1 }), [])
  })
}
