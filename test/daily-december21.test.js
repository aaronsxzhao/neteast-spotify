import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch, songSearchQueries } from '../src/matcher.js'
import { reviewedCandidate } from '../src/reviewed-recordings.js'

const rows = JSON.parse(readFileSync(new URL('./fixtures/december21-confirmed.json', import.meta.url)))
const [single, kana, masked, translated, acoustic, soundtrack, collaboration, localized] = rows
const choose = (s, t) => pickBestMatch(s, [t]) || pickAlternateVersion(s, [t])
const credits = [{ name: 'Another Band' }]
const song = (name, album = name) => ({ name, al: { name: album }, ar: credits, dt: 212000 })
const track = (name, album = name) => ({ id: 'other', name, album: { name: album }, artists: credits,
  duration_ms: 212000, track_number: 1, is_playable: true })

test('only a complete masked word expands, never an arbitrary pair of letters', () => {
  const { source, candidate } = masked
  assert.equal(choose(source, candidate)?.titleEvidence, 'masked-word')
  assert.equal(choose(song('Oh S**t'), track('Oh Shit'))?.titleEvidence, 'masked-word')
  for (const name of ['Born To Funk', 'Born To Fork', 'Born To Fuck (Remix)']) {
    assert.equal(choose(source, { ...candidate, name }), null, name)
  }
  assert.equal(choose({ ...source, name: 'Born To ****' }, candidate), null)
  assert.equal(choose({ ...source, name: '歌F**k' }, { ...candidate, name: '歌Fuck' }), null)
})

test('reordered bilingual singles require both native labels, supplied translation and matching releases', () => {
  const { source, candidate } = translated
  assert.equal(choose(source, candidate)?.titleEvidence, 'reordered-single')
  const s = { ...song('明天 またね'), transNames: ['See You'] }
  const t = track('See You またね明天')
  assert.equal(choose(s, t)?.titleEvidence, 'reordered-single')
  assert.equal(choose({ ...source, tns: [] }, candidate), null)
  for (const patch of [{ track_number: 2 }, { album: { name: 'Other' } }, { name: 'Nice to meet you よろしく' },
    { name: candidate.name + ' (Live)' }]) assert.equal(choose(source, { ...candidate, ...patch }), null)
})

test('recording-label formatting keeps every title and edition word at a fixed duration', async () => {
  const { source, candidate } = acoustic
  const calls = []
  const hit = await findTrackMatch(source, async query => {
    calls.push(query)
    return query === 'track:"moonlight" artist:"moumoon"' ? [candidate] : []
  }, {}, { maxQueries: 2 })
  assert.equal(calls.length, 2)
  assert.equal(hit?.titleEvidence, 'recording-label')
  const s = song('Sunrise-Stereo recording ver.- (Spring -VOL-)', 'Spring')
  const t = track('Sunrise - (Stereo recording ver.) Spring -VOL-', 'Spring')
  assert.equal(choose(s, t)?.titleEvidence, 'recording-label')
  for (const patch of [{ album: { name: 'Other' } }, { name: candidate.name.replace('Binaural', 'Mono') },
    { name: candidate.name.replace('moonlight', 'cocoon') }]) {
    assert.equal(choose(source, { ...candidate, ...patch }), null)
  }
})

test('all three rescues require a complete ordered roster, exact time and explicit availability', () => {
  for (const { source, candidate } of [masked, translated, acoustic]) {
    assert.deepEqual(knownTrackIds(source), [])
    for (const patch of [{ is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } },
      { duration_ms: source.dt + 1 }, { artists: [...candidate.artists, ...credits] }, { artists: credits }]) {
      assert.equal(choose(source, { ...candidate, ...patch }), null, source.name + JSON.stringify(patch))
    }
  }
})

test('the English subtitle is an early retrieval hint only, with no change to scoring', () => {
  const q = 'track:"Stay With Me" artist:"Miki Matsubara" Single'
  assert.ok(songSearchQueries(single.source).slice(0, 3).includes(q))
  const s = song('朝焼け～First Light (Single Ver.)')
  assert.equal(songSearchQueries(s)[1], 'track:"First Light" artist:"Another Band" Single')
  assert.equal(choose(s, track('First Light')), null)
  assert.ok(!songSearchQueries(song('Sunrise~First Light (Single Version)')).includes(songSearchQueries(s)[1]))
})

test('reviewed localization and credit changes are bound to both fingerprints and one current lookup', async () => {
  for (const { source, candidate } of [single, kana, soundtrack, collaboration, localized]) {
    const hit = await findTrackMatch(source, async () => assert.fail('unexpected search'), {}, {
      findKnownTracks: async (_, { ids, takeQuery }) => {
        assert.deepEqual(ids, [candidate.id])
        assert.ok(takeQuery())
        return [candidate]
      },
    })
    assert.equal(hit?.identityEvidence, 'reviewed-recording-fingerprint')
    assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
    for (const patch of [{ ar: [...source.ar, ...credits] }, { al: { name: 'Other' } }, { dt: source.dt + 1 }]) {
      assert.ok(!reviewedCandidate({ ...source, ...patch }, candidate))
    }
    for (const patch of [{ is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } },
      { artists: candidate.artists.map(a => ({ ...a, id: 'other' })) }, { track_number: 99 },
      { external_ids: { isrc: 'USAAA2200001' } }, { duration_ms: source.dt + 4000 }]) {
      assert.ok(!reviewedCandidate(source, { ...candidate, ...patch }))
    }
  }
})
