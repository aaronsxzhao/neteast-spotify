import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findTrackMatch, pickBestMatch } from '../src/matcher.js'

const tsaiChin = {
  id: 211535,
  name: '迟来的人',
  ar: [{ name: '蔡琴' }],
  al: { name: '你不要那样看着我的眼睛' },
  dt: 354333,
}
const tsaiRecording = {
  id: '6IULWG6XgceLHnM0rW6pIy',
  name: '迟来的人',
  artists: [{ name: 'Tsai Chin' }],
  album: { name: '你不要那样看着我的眼睛' },
  duration_ms: 351373,
  is_playable: true,
}
const otherPerformer = {
  ...tsaiRecording,
  id: '1uxv8VVxKIlslX3RLIbwOV',
  artists: [{ name: '阿曼' }],
  album: { name: '迟来的人' },
  duration_ms: 180819,
}

test('the verified Tsai Chin credit retrieves the original release in two queries', async () => {
  const diagnostics = {}
  const aliasQuery = 'track:"迟来的人" artist:"Tsai Chin"'
  const hit = await findTrackMatch(tsaiChin, async query =>
    query === aliasQuery ? [tsaiRecording] : [otherPerformer], diagnostics)
  assert.equal(hit?.candidate.id, tsaiRecording.id)
  assert.equal(hit?.earlyExit, true)
  assert.equal(diagnostics.catalogQueryCount, 2)
  assert.equal(diagnostics.queryTrace.at(-1).query, aliasQuery)

  const sameTitleCover = { ...tsaiRecording, id: otherPerformer.id, artists: otherPerformer.artists }
  assert.equal(pickBestMatch(tsaiChin, [sameTitleCover]), null)
  assert.equal(pickBestMatch(tsaiChin, [{ ...tsaiRecording, is_playable: false }]), null)
})

test('a playable exact title, primary artist and release can avoid repeated queries for a small timing difference', async () => {
  const history = JSON.parse(readFileSync(new URL('./fixtures/november14-confirmed.json', import.meta.url), 'utf8'))
  const { source, candidate } = history.find(row => row.source.name === '英雄')
  const find = recording => findTrackMatch(source, async () => [recording])
  const hit = await find(candidate)
  assert.equal(hit?.candidate.id, candidate.id)
  assert.equal(hit?.earlyExit, true)
  assert.equal(hit?.searchDiagnostics.catalogQueryCount, 1)

  for (const changes of [
    { album: { name: 'Another Release' } },
    { duration_ms: source.dt + 4001 },
    { name: `${candidate.name} (Remix)` },
    { artists: [...candidate.artists, { name: 'Another Singer' }] },
    { is_playable: undefined },
    { is_playable: false },
  ]) {
    const result = await find({ ...candidate, ...changes })
    assert.ok(!result?.earlyExit, JSON.stringify(changes))
  }

  const competing = { ...candidate, id: 'distinct-recording', duration_ms: 2 * source.dt - candidate.duration_ms }
  const result = await findTrackMatch(source, async () => [candidate, competing])
  assert.equal(result, null)
})

test('the Deep Side to Git Fresh rename retrieves the official Booty Music instead of a cover', async () => {
  const song = { id: 2526625, name: 'Booty Music', ar: [{ name: 'Deep Side' }], al: { name: 'Git Fresh' }, dt: 181812 }
  const original = {
    id: '0a3ycm3Izx52W7Dekpp5rB',
    name: song.name,
    artists: [{ id: '1nsURHyRMwZA5oipZwM4bA', name: 'Git Fresh' }],
    album: { name: 'Booty Music' },
    duration_ms: 190640,
    is_playable: true,
  }
  const edited = { ...original, id: '46E0Viezr6IhLFbQ2YfGbc', name: 'Booty Music - Album Version (Edited)', duration_ms: 191226 }
  const cover = { ...original, id: '7ve4UOxDtSRCgjx3eO3Kcz', artists: [{ name: '戚爷' }], duration_ms: 171552 }
  const diagnostics = {}
  const aliasQuery = 'track:"Booty Music" artist:"Git Fresh"'
  const hit = await findTrackMatch(song, async query =>
    query === aliasQuery ? [original, edited] : [cover], diagnostics, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, original.id)
  assert.equal(diagnostics.catalogQueryCount, 2)
  assert.equal(pickBestMatch(song, [cover, { ...original, is_playable: false }]), null)
})
