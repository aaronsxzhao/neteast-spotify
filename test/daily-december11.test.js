import assert from 'node:assert/strict'
import test from 'node:test'
import { findTrackMatch, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const credits = (...names) => names.map(name => ({ name }))
const sourceSong = (id, name, artist, album, dt) => ({ id, name, ar: credits(artist), al: { name: album }, dt })
const spotifySong = (id, name, artists, album, duration_ms) => ({
  id, name, artists: credits(...artists), album: { name: album }, duration_ms, is_playable: true,
})

const remember = sourceSong(580129, 'REMEMBER?', '早見優', 'SINCE 1982, Best Of Yu', 303506)
const original = spotifySong('5vOWy6lmXnOjgPYe6bERtj', remember.name, ['Yu Hayami'], 'WOW!', 303506)
const partTwo = spotifySong('0pydPpMTdKgcNq1h8C3TaI', 'REMEMBER? (PART II)', ['Yu Hayami'], 'KIDS', 296706)
const live = spotifySong('3iLXGgTSRafuzNSOs7NiWN', 'REMEMBER? - Live At 愛知厚生年金会館 / 1985',
  ['Yu Hayami'], "EXCITING YOU '85 STAND UP", 304360)
const moon = sourceSong(680551, '月に濡れたふたり', '安全地帯', 'THE VERY BEST of 安全地帯', 282373)
const studio = spotifySong('6kwSCrL6xJ5IeWmbZnt9Ug', moon.name, ['Anzen Chitai'], '安全地帯Ⅵ～月に濡れたふたり', 282373)
const cover = spotifySong('5xfvFG2golo6mWuf3pFfDn', moon.name, ['Hiromi Go'],
  'THE GREATEST HITS OF HIROMI GO VOL.Ⅱ ～Ballads～', 299493)

for (const { source, target, rivals } of [
  { source: remember, target: original, rivals: [partTwo, live] },
  { source: moon, target: studio, rivals: [cover] },
]) {
  test(`December 11 verified artist credit recovers ${source.name} from its saved Spotify ID`, async () => {
    const match = await findTrackMatch(source, async () => assert.fail('known recording needs no search'), undefined, {
      knownIds: [target.id],
      findKnownTracks: async (_source, { ids, takeQuery }) => {
        assert.deepEqual(ids, [target.id])
        assert.ok(takeQuery())
        return [target]
      },
    })
    assert.equal(match?.candidate.id, target.id)
    assert.equal(match?.searchDiagnostics.catalogQueryCount, 1)
    const qualified = `track:"${source.name}" artist:"${target.artists[0].name}"`
    const cold = await findTrackMatch(source, async query => query === qualified ? [...rivals, target] : [],
      undefined, { allowAlternateVersions: true })
    assert.equal(cold?.candidate.id, target.id)
    assert.equal(cold?.searchDiagnostics.catalogQueryCount, 2)
    assert.equal(pickBestMatch(source, [...rivals, target])?.candidate.id, target.id)
    assert.equal(pickBestMatch(source, rivals), null)
    assert.equal(pickBestMatch(source, [{ ...target, is_playable: false }]), null)
  })
}

test('Roman and Arabic part numbers preserve the installment even with the same singer and timing', () => {
  const secondPart = { ...remember, name: partTwo.name, al: partTwo.album, dt: partTwo.duration_ms }
  const equalTiming = { ...partTwo, duration_ms: remember.dt }
  assert.equal(pickBestMatch(remember, [partTwo, equalTiming]), null)
  assert.equal(pickBestMatch(secondPart, [original]), null)
  assert.equal(pickBestMatch(secondPart, [{ ...partTwo, name: 'REMEMBER? (PART III)' }]), null)
  assert.equal(pickBestMatch(secondPart, [{ ...partTwo, name: 'REMEMBER? Pt. 2' }])?.titleEvidence,
    'corroborated-numbered-part')
  assert.equal(pickAlternateVersion({ ...remember, tns: [partTwo.name] }, [partTwo]), null)
  assert.equal(pickAlternateVersion(remember, [partTwo, live])?.candidate.id, live.id)
})

test('Roman-number formatting matches the same installment on a separately confirmed release', () => {
  const source = { ...sourceSong(22821100, 'Luv(sic.) Part III (feat. Shing02)', 'Nujabes', 'modal soul', 336866),
    ar: credits('Nujabes', 'Shing02') }
  const candidate = spotifySong('4uKHcHM23YxcZQcixLxjWZ', 'Luv (sic.) pt3', ['Nujabes', 'Shing02'], 'Modal Soul', 337880)
  assert.equal(pickBestMatch(source, [candidate])?.titleEvidence, 'corroborated-numbered-part')
  assert.equal(pickBestMatch(source, [{ ...candidate, album: { name: 'Luv(sic) Hexalogy' } }]), null)
})

test('an orchestral cover and a similarly timed vocal cover cannot stand in for the original singer', () => {
  const source = sourceSong(540931, 'クリスマス・イブ', '山下達郎', 'クリスマス・イブ', 255866)
  const strings = spotifySong('0tgLamEUZ7P1AtOJ2U1w3J', source.name, ['Tatsuro Yamashita', '石田組'],
    '石田組 2025・冬', 259565)
  const chemistry = spotifySong('04utPBobXAMjh3QF0MxyqA', 'クリスマス･イブ', ['CHEMISTRY'], 'Winter of Love', 256346)
  assert.equal(pickBestMatch(source, [strings, chemistry]), null)
  assert.equal(pickAlternateVersion(source, [strings, chemistry]), null)
  assert.equal(pickBestMatch(moon, [{ ...cover, duration_ms: moon.dt }]), null)
  assert.equal(pickAlternateVersion(moon, [cover]), null)
})
