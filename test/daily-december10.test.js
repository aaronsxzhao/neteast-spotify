import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const reviewed = JSON.parse(readFileSync(new URL('./fixtures/december10-reviewed.json', import.meta.url), 'utf8'))

for (const { source, candidate, rivals, searchArtist, expectedQueries, previousQueries } of reviewed) {
  test(`December 10 reviewed catalog match: ${source.name}`, async () => {
    const diagnostics = {}
    const variant = searchArtist ? {} : {
      findKnownTracks: async (_, { ids, takeQuery }) => {
        assert.deepEqual(ids, [candidate.id])
        assert.ok(takeQuery())
        return [candidate]
      },
    }
    const match = await findTrackMatch(source, async query => searchArtist && query.includes(`artist:"${searchArtist}"`)
      ? [candidate, ...rivals] : [], diagnostics, { ...variant, allowAlternateVersions: true })
    assert.equal(match?.candidate.id, candidate.id)
    assert.equal(diagnostics.catalogQueryCount, expectedQueries)
    assert.ok(diagnostics.catalogQueryCount < previousQueries)
    assert.equal(pickBestMatch(source, [{ ...candidate, is_playable: false }]), null)
    assert.equal(pickAlternateVersion(source, [{ ...candidate, is_playable: false }]), null)
  })
}

test('Japanese alternate title annotation requires the supplied title, same artist, release, timing and language', () => {
  const { source, candidate, rivals } = reviewed.find(row => row.source.id === 1400462554)
  assert.equal(pickBestMatch(source, [candidate, ...rivals])?.titleEvidence, 'corroborated-localized-title')
  for (const changed of [
    { album: { name: 'Another release' } },
    { artists: [{ name: 'Judy Ongg' }] },
    { name: '魅せられて (愛的迷戀 韓文版)' },
    { name: '魅せられて (愛的迷戀 伴奏 日文版)' },
    { duration_ms: source.dt + 251 },
  ]) {
    assert.equal(pickBestMatch(source, [{ ...candidate, ...changed }]), null)
    assert.equal(pickAlternateVersion(source, [{ ...candidate, ...changed }]), null)
  }
  assert.equal(pickBestMatch({ ...source, tns: [] }, [candidate]), null)
  assert.equal(pickBestMatch({ ...source, name: 'Love is Calling Me (Korean Version)' }, [candidate]), null)
  const other = { name: 'A Letter at Night', tns: ['夜の便り'], ar: [{ name: 'Singer' }], al: { name: 'Letters' }, dt: 200000 }
  const recording = { name: '夜の便り (夜之信 日文版)', artists: other.ar, album: other.al, duration_ms: 200000 }
  assert.equal(pickBestMatch(other, [recording])?.titleEvidence, 'corroborated-localized-title')
})

test('soundtrack vocalist needs a match in both feature titles and the structured credits', () => {
  const { source, candidate, rivals } = reviewed.find(row => row.source.id === 488093)
  assert.equal(pickBestMatch(source, [candidate, ...rivals])?.identityEvidence, 'corroborated-soundtrack-vocalist')
  for (const changed of [
    { name: 'Love Squall' },
    { name: 'Love Squall feat. Another Singer' },
    { name: 'Love Squall feat. Yoshie Nakano (from Another Group)' },
    { artists: candidate.artists.slice(0, 2) },
    { album: { name: 'LUPIN THE THIRD JAZZ ー Christmas' } },
    { duration_ms: source.dt + 251 },
  ]) assert.equal(pickBestMatch(source, [{ ...candidate, ...changed }]), null)
  const other = { name: 'A River feat. Singer', ar: [{ name: 'Singer' }], al: { name: 'A Film Soundtrack' }, dt: 200000 }
  const recording = { name: other.name, artists: [{ name: 'Score Composer' }, ...other.ar], album: other.al, duration_ms: other.dt }
  assert.equal(pickBestMatch(other, [recording])?.identityEvidence, 'corroborated-soundtrack-vocalist')
  assert.equal(pickBestMatch({ ...other, name: 'A River' }, [recording]), null)
})

test('artist aliases keep the three original performers distinct from their covers', () => {
  const { source: kit } = reviewed.find(row => row.source.id === 110669)
  const { source: yoshie, rivals } = reviewed.find(row => row.source.id === 599055)
  const { source: judy } = reviewed.find(row => row.source.id === 303014)
  const { candidate: joanna } = reviewed.find(row => row.source.id === 1400462554)
  assert.equal(pickBestMatch(kit, [{ name: kit.name, artists: [{ name: '杭泰辉' }], album: kit.al, duration_ms: kit.dt }]), null)
  for (const rival of rivals) {
    assert.equal(pickBestMatch(yoshie, [{ ...rival, duration_ms: yoshie.dt }]), null)
    assert.equal(pickAlternateVersion(yoshie, [rival]), null)
  }
  assert.equal(pickBestMatch(judy, [joanna]), null)
  assert.equal(pickAlternateVersion(judy, [joanna]), null)
})
