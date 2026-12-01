import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, pickAlternateVersion, pickBestMatch, songSearchQueries } from '../src/matcher.js'

const windMedley = {
  id: 300289,
  name: 'Wind Medley: 如风+季候风+有一天我会+浪漫风暴+Kisses In The Wind(Live)',
  ar: [{ name: '王菲' }],
  al: { name: '最精彩的演唱会' },
  dt: 772249,
}
const windRecording = {
  id: '75KIuEyrq8qt6IHxANklKG',
  name: 'Wind Medley - Live in Hong Kong / 1995',
  artists: [{ name: 'Faye Wong' }],
  album: { name: '王菲最精彩的演唱會' },
  duration_ms: 772200,
  is_playable: true,
}

test('a named live medley can omit its component titles with corroborating recording metadata', async () => {
  const query = 'track:"Wind Medley" artist:"Faye Wong"'
  const diagnostics = {}
  const hit = await findTrackMatch(windMedley, async value => value === query ? [windRecording] : [], diagnostics)
  assert.equal(hit?.candidate.id, windRecording.id)
  assert.equal(hit.titleEvidence, 'corroborated-live-medley')
  assert.equal(diagnostics.catalogQueryCount, 2)
  assert.equal(diagnostics.queryTrace.at(-1).query, query)

  for (const changes of [
    { name: '季候風 / 有一天我會 - Live From 王菲最精彩的演唱會 / 1995', duration_ms: 177959 },
    { name: 'Wind Medley: Broken Clock + Street Lamp (Live in Hong Kong / 1995)' },
    { name: windMedley.name.replace('如风+季候风', '季候风+如风') },
    { name: 'Wind Medley' },
    { name: 'Wind Medley - Live in Hong Kong / 1995 (Instrumental)' },
    { duration_ms: 772500 },
    { album: { name: '最精彩的演唱會 2000' } },
    { album: { name: 'Another Performer 最精彩的演唱會' } },
    { artists: [{ name: 'Another Performer' }] },
    { artists: [...windRecording.artists, { name: 'Guest' }] },
    { is_playable: false },
  ]) {
    const rival = { ...windRecording, ...changes }
    assert.equal(pickBestMatch(windMedley, [rival]), null, JSON.stringify(changes))
    assert.equal(pickAlternateVersion(windMedley, [rival]), null, JSON.stringify(changes))
  }
})

test('the listed title can be on either catalog and explicit venue or year conflicts stay rejected', () => {
  const source = {
    name: 'Ocean Medley - Live at Shore Hall / 2019',
    ar: [{ name: 'Artist Name' }],
    al: { name: 'Artist Name Concert Album' },
    dt: 312000,
  }
  const recording = {
    id: 'ocean-medley',
    name: 'Ocean Medley: Tide / Waves (Live at Shore Hall, 2019)',
    artists: [{ name: 'Artist Name' }],
    album: { name: 'Concert Album' },
    duration_ms: 312100,
    is_playable: true,
  }
  assert.equal(pickBestMatch(source, [recording])?.titleEvidence, 'corroborated-live-medley')
  assert.equal(pickBestMatch(source, [{ ...recording, name: recording.name.replace('2019', '2020') }]), null)
  assert.equal(pickBestMatch(source, [{ ...recording, name: recording.name.replace('Shore Hall', 'City Hall') }]), null)
  assert.equal(pickAlternateVersion(source, [{ ...recording, name: 'Ocean Medley - Live at Shore Hall / 2020' }]), null)
  assert.ok(!songSearchQueries({ ...source, name: 'Ocean Medley: Extended Story (Live)' })
    .some(query => query === 'track:"Ocean Medley" artist:"Artist Name"'))
})

test('the Leslie Cheung credit retrieves Monica and prefers a verified remaster over shorter live versions', async () => {
  const source = { id: 186372, name: 'Monica', ar: [{ name: '张国荣' }], al: { name: 'Leslie Cheung Four Seasons' }, dt: 234973 }
  const original = {
    id: '26RK68hcCRv2Mxcgh4zTMr', name: 'Monica - Remastered 2026', artists: [{ name: 'Leslie Cheung' }],
    album: { name: 'ETERNAL' }, duration_ms: 233253, is_playable: true,
  }
  const compilation = { ...original, id: '1B9OQxCuWdWlyVICqoGcut', name: 'Monica', album: { name: '哥哥的歌' }, duration_ms: 231280 }
  const live = { ...original, id: '6eOIWz5256CMUNsytE0oNg', name: 'Monica - Live 88', album: { name: '張國榮演唱會' }, duration_ms: 106120 }
  const cover = { ...compilation, id: 'another-artist', artists: [{ name: 'The Linda Lindas' }] }
  const query = 'track:"Monica" artist:"Leslie Cheung"'
  const diagnostics = {}
  const hit = await findTrackMatch(source, async value => value === query ? [compilation, live, cover, original] : [],
    diagnostics, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, original.id)
  assert.equal(hit.alternateVersion, true)
  assert.ok(diagnostics.queryTrace.some(entry => entry.query === query))
  assert.equal(diagnostics.catalogQueryCount, 4)
  assert.equal(pickBestMatch(source, [cover]), null)
  assert.equal(pickAlternateVersion(source, [cover]), null)
  assert.equal(pickBestMatch(source, [{ ...original, is_playable: false }]), null)
})
