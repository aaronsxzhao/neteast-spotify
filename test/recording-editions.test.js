import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const source = (name, names, dt, album = name) => ({ name, ar: names.map(name => ({ name })), dt, al: { name: album } })
const recording = (name, names, duration_ms, album = name) => ({
  name, duration_ms, id: 'recording', album: { id: 'release', name: album },
  artists: names.map((name, i) => ({ name, id: String(i) })), is_playable: true,
  external_ids: { isrc: 'AB1234567890' }, disc_number: 1, track_number: 1,
})
const choose = (song, track) => pickBestMatch(song, [track]) || pickAlternateVersion(song, [track])

test('numbered anniversary versions retain their number across delimiters and never displace the original', async () => {
  const song = source('Silver Line', ['Artist'], 200000)
  const original = recording(song.name, ['Artist'], 201000, 'First Release')
  const version = { ...recording('Silver Line - 21st Anniversary Version', ['Artist'], song.dt), id: 'later' }
  const reissue = { ...song, name: 'Silver Line (21st Anniversary Ver.)' }
  assert.equal(pickBestMatch(reissue, [version])?.candidate, version)
  assert.equal(pickBestMatch(reissue, [original]), null)
  assert.equal(pickBestMatch(reissue, [{ ...version, name: 'Silver Line [22nd Anniversary Version]' }]), null)
  for (const name of [version.name, 'Silver Line（23rd Anniversary ver.）', 'Silver Line [10th Anniversary Version]']) {
    const track = { ...version, name }
    assert.equal(pickBestMatch(song, [track]), null)
    assert.equal(pickAlternateVersion(song, [track])?.alternateVersion, true)
    assert.equal(pickBestMatch(song, [track, original])?.candidate, original)
  }
  const cached = await findTrackMatch(song, () => assert.fail('unexpected search'), {}, {
    knownIds: [version.id], allowAlternateVersions: true,
    findKnownTracks: async (_, { takeQuery }) => { assert.ok(takeQuery()); return [version] },
  })
  assert.equal(cached?.alternateVersion, true)
  assert.equal(cached?.searchDiagnostics.catalogQueryCount, 1)
})

test('anniversary metadata cannot license another title, singer, language or backing track', () => {
  const song = source('Silver Line', ['Artist'], 200000)
  const target = recording('Silver Line - 10th Anniversary Version', ['Artist'], song.dt)
  for (const change of [
    { name: 'Silver Line - 10th Anniversary Song' }, { name: 'Silver Line - 10th Anniversary' },
    { name: 'Silver Line Part 2 - 10th Anniversary Version' },
    { name: 'Silver Line (Japanese Version) - 10th Anniversary Version' },
    { artists: [{ name: 'Another' }, { name: 'Artist' }] }, { is_playable: false },
    { album: { name: 'Karaoke - Backing Tracks' } },
  ]) assert.equal(choose(song, { ...target, ...change }), null, JSON.stringify(change))
  const compilation = { ...target, name: song.name, album: { name: '10th Anniversary Edition' } }
  assert.equal(pickBestMatch(song, [compilation])?.candidate, compilation)
})

test('reordered co-billing requires both literal leads and the complete single', async () => {
  const song = source('雨后晴天', ['North', '林以晨river', 'West'], 198333)
  const track = recording(song.name, ['West', 'North', 'River'], song.dt)
  const d = {}
  const hit = await findTrackMatch(song, async () => [track], d, { allowAlternateVersions: true })
  assert.equal(hit?.identityEvidence, 'bilingual-roster-single')
  assert.equal(d.identityReviewRequired, true)
  assert.equal(d.catalogQueryCount, 1)
  for (const names of [['Other', 'North', 'River'], ['West', 'North'], ['West', 'North', 'Rivers'],
    ['River', 'North', 'West'], ['West', 'North', 'North'], ['West', 'Other', 'River']]) {
    assert.equal(choose(song, recording(song.name, names, song.dt)), null, names.join(','))
  }
  for (const change of [{ duration_ms: song.dt + 1 }, { is_playable: undefined }, { track_number: 2 },
    { album: { name: 'Compilation', id: 'release' } }, { external_ids: {} },
    { artists: track.artists.map(a => ({ ...a, id: 'duplicate' })) }]) {
    assert.equal(choose(song, { ...track, ...change }), null)
  }
  assert.equal(choose(source(song.name, ['North', '星乐队river', 'West'], song.dt), track), null)
})

test('a Chinese arrangement needs an explicit matching release, never a tempo edit or backing track', async () => {
  const song = source('雨后晴天', ['林以晨'], 166829)
  const version = label => recording(song.name + ' - ' + label, ['林以晨'], 165372, song.name + ' (' + label + ')')
  const piano = version('钢琴版')
  const other = { ...version('氛围版'), duration_ms: 178189, track_number: 3, id: 'other' }
  assert.equal(pickBestMatch(song, [piano, other]), null)
  assert.equal(pickAlternateVersion(song, [other])?.alternateVersion, true)
  assert.equal(choose({ ...song, dt: 0 }, { ...piano, duration_ms: 12000 }), null)
  const hit = await findTrackMatch(song, async () => [other, piano], {}, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, piano.id)
  assert.equal(hit.alternateVersion, true)
  const exact = recording(song.name, ['林以晨'], song.dt)
  assert.equal(pickBestMatch(song, [piano, exact])?.candidate, exact)
  for (const label of ['氛围版0.9x', '钢琴版伴奏', '伴奏版', '钢琴版加速版', '钢琴版 (Live)', '中文版', '翻唱版']) {
    assert.equal(choose(song, version(label)), null, label)
  }
  for (const change of [{ album: other.album }, { is_playable: undefined }, { external_ids: {} },
    { duration_ms: song.dt + 18001 }, { artists: [{ name: 'Other', id: 'other' }] }]) {
    assert.equal(choose(song, { ...piano, ...change }), null)
  }
})

test('prefer the named piano single over a shorter unmarked recording', async () => {
  const song = source('Distant Light (Piano Version)', ['Artist'], 271742)
  const piano = recording('Distant Light - Piano Version', ['Artist'], 265050, song.name)
  const regular = { ...recording('Distant Light', ['Artist'], 235915), id: 'studio' }
  const hit = await findTrackMatch(song, async () => [regular, piano], {}, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, piano.id)
  assert.equal(hit.titleEvidence, 'same-named-edition')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  assert.equal(pickBestMatch(song, [{ ...regular, duration_ms: song.dt }]), null)
  for (const change of [{ name: 'Distant Light - String Version' }, { album: regular.album },
    { track_number: 2 }, { external_ids: {} }, { duration_ms: song.dt - 8001 },
    { is_playable: undefined }, { artists: [{ name: 'Other', id: 'other' }] }]) {
    assert.equal(pickBestMatch(song, [{ ...piano, ...change }]), null)
  }
})

test('named re-recordings stay alternate and rank below a complete kana spelling', () => {
  const song = source('ありがとう···', ['Artist'], 250000, 'Collection')
  const romanized = recording('Arigatou…', ['Artist'], 251240, 'Anthology')
  const editions = ['the Shell edtion', 'the Pearl edition', 'from Artist 2007'].map(label =>
    recording('ありがとう…（' + label + '）', ['Artist'], 250050, 'Another Release'))
  for (const track of editions) {
    assert.equal(pickBestMatch(song, [track]), null)
    assert.equal(pickAlternateVersion(song, [track])?.alternateVersion, true)
  }
  assert.equal(pickAlternateVersion(song, [...editions, romanized])?.candidate, romanized)
  assert.equal(pickAlternateVersion({ ...song, name: 'ありがとう・・・' }, [romanized])?.alternateVersion, true)
  for (const change of [{ name: 'Arigato…' }, { name: 'Arigatou' }, { name: 'Arigatou… (Live)' },
    { duration_ms: 252501 }, { track_number: 2 }, { is_playable: undefined }, { album: { name: 'Karaoke', id: 'x' } }]) {
    assert.equal(choose(song, { ...romanized, ...change }), null)
  }
})

test('equal-duration English and Japanese tracks must not trade places', async () => {
  const song = { ...source('Forgotten Words 忘れじの言の葉 (feat. GUMI) [English Ver.]',
    ['未来古代楽団', 'GUMI'], 237377, 'Forgotten Words 忘れじの言の葉'), id: 2164298706, no: 1 }
  const english = {
    ...recording('Forgotten Words (feat. GUMI) - English Ver.', [], song.dt),
    id: '5QmxmKB9SOfN0ankT7hyNR', external_ids: { isrc: 'TCJPA2471508' },
    album: { id: '5J293tCRYSM0Y2Kg9Nv9Rs', name: 'Forgotten Words' },
    artists: [{ name: 'Mirai Kodai Orchestra', id: '4w7hVnrigmbR8fHUtt6rLr' },
      { name: 'GUMI', id: '2XEx6N3gknSmtshM0PVuxu' }],
  }
  const japanese = { ...english, id: '4Ssi19w04AUGGlvLbCd7Ed', name: 'Forgotten Words -Wasureji no Kotonoha- (feat. GUMI)',
    track_number: 2, external_ids: { isrc: 'TCJPA2471511' } }
  assert.deepEqual(knownTrackIds({ ...song, no: 2 }), [])
  assert.equal(pickBestMatch(song, [japanese, english])?.candidate.id, english.id)
  const hit = await findTrackMatch(song, () => assert.fail('unnecessary search'), {}, {
    findKnownTracks: async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [english.id])
      assert.ok(takeQuery())
      return [english]
    },
  })
  assert.equal(hit?.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  for (const patch of [japanese, { track_number: 2 }, { external_ids: japanese.external_ids },
    { external_ids: {} }, { artists: english.artists.slice().reverse() }, { is_playable: undefined },
    { restrictions: { reason: 'market' } }]) assert.equal(choose(song, { ...english, ...patch }), null)
})
