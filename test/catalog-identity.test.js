import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, pickBestMatch, pickAlternateVersion } from '../src/matcher.js'
import { reviewedCandidate, reviewedRecording } from '../src/reviewed-recordings.js'

const rows = JSON.parse(readFileSync(new URL('./fixtures/december20-confirmed.json', import.meta.url)))
const byId = id => rows.find(row => row.source.id === id)
const choose = (s, pool) => pickBestMatch(s, pool) || pickAlternateVersion(s, pool)

test('verified singles survive direct lookup or a mixed catalog response in one query', async () => {
  for (const { source, candidate } of rows) {
    const diag = {}
    const match = await findTrackMatch(source, async () => rows.map(r => r.candidate), diag, {
      allowAlternateVersions: true,
      findKnownTracks: async (_, { takeQuery, ids }) => {
        assert.deepEqual(ids, [candidate.id])
        assert.ok(takeQuery())
        return [candidate]
      },
    })
    assert.equal(match?.candidate.id, candidate.id, source.name)
    assert.equal(diag.catalogQueryCount, 1)
    assert.ok(!match.alternateVersion)
  }
})

test('an identical release under a second ID still needs recording code, track position and full roster', async () => {
  const { source, candidate } = byId(22669496)
  const other = { ...candidate, id: '3FgMOyET4QqNO9c2WHrYn2', album: { id: '1A84EfaPGuBdtLSEG0K0Fz', name: 'APRIL' } }
  assert.equal(reviewedCandidate(source, other)?.source.id, source.id)
  const match = await findTrackMatch(source, async () => [], {}, {
    findKnownTracks: async (_, { takeQuery }) => takeQuery() ? [other] : [],
  })
  assert.equal(match?.candidate.id, other.id)
  for (const patch of [
    { external_ids: undefined }, { external_ids: { isrc: 'JPVI00305771' } },
    { is_playable: undefined }, { restrictions: { reason: 'market' } },
    { disc_number: 2 }, { track_number: undefined }, { track_number: 6 },
    { artists: [{ ...other.artists[0], id: 'different' }] }, { album: { name: 'APRIL' } },
    { duration_ms: other.duration_ms + 1 }, { name: 'Day by Day (Live)' },
  ]) assert.equal(reviewedCandidate(source, { ...other, ...patch }), null)
})

test('localized recording fingerprints reject stale source or provider evidence', async () => {
  for (const id of [22669496, 3341008905, 2118794415, 26334360]) {
    const { source, candidate } = byId(id)
    assert.equal(reviewedRecording(source)?.target.id, candidate.id)
    assert.equal(reviewedRecording({ ...source, ar: [...source.ar, { name: 'Guest' }] }), undefined)
    assert.equal(reviewedRecording({ ...source, dt: source.dt + 1 }), undefined)
    for (const patch of [
      { external_ids: { isrc: 'USAAA0000000' } }, { track_number: 7 }, { is_playable: false },
      { artists: [{ ...candidate.artists[0], id: 'unrelated' }] },
      { album: { ...candidate.album, id: 'other' } }, { name: candidate.name + ' - Piano Accompaniment Part' },
    ]) {
      const wrong = { ...candidate, ...patch }
      assert.equal(reviewedCandidate(source, wrong), null)
      assert.equal(await findTrackMatch(source, async () => [wrong], {}, { allowAlternateVersions: true }), null)
    }
  }
})

test('matching Japanese stems with Chinese and English captions require mirrored singles and exact credits', () => {
  const { source, candidate } = byId(3345664565)
  assert.equal(pickBestMatch(source, [candidate])?.titleEvidence, 'localized-single-caption')
  const single = (s, name) => ({ ...s, id: 99, name, al: { name } })
  const edition = name => ({ ...candidate, name, album: { name } })
  assert.ok(pickBestMatch(single(source, '青い鳥（青鸟）'), [edition('青い鳥 (Blue Bird)')]))
  for (const wrong of [
    edition('白クロ (Remix)'), edition('白クロ (Live)'), edition('白クロ (Japanese Version)'),
    edition('白クロ (Monochrome) Sound of the Sea'), edition('白クロ (Instrumental)'),
    { ...candidate, album: { name: 'Compilation' } }, { ...candidate, duration_ms: source.dt + 1 },
    { ...candidate, track_number: 2 }, { ...candidate, disc_number: undefined },
    { ...candidate, artists: candidate.artists.toReversed() },
    { ...candidate, artists: candidate.artists.slice(1) }, { ...candidate, is_playable: undefined },
  ]) assert.equal(choose(source, [wrong]), null, wrong.name)
  for (const suffix of ['伴奏', '中文版', '翻唱', '加速', '合唱', '钢琴版', '白色伴奏', '白色加速', '白中文版', '白合唱']) {
    assert.equal(choose(single(source, '白クロ (' + suffix + ')'), [candidate]), null, suffix)
  }
  const live = single(source, '白クロ (现场版)')
  assert.equal(pickBestMatch(live, [candidate]), null)
  assert.equal(pickAlternateVersion(live, [candidate])?.alternateVersion, true)
})

test('a confirmed singer beats a cover with the same title and album, regardless of order', () => {
  const { source, candidate } = byId(625096)
  const cover = { ...candidate, id: '3pKglUzNr4ahBIQrFoJd6L', artists: [{ name: 'Hideaki Tokunaga' }],
    duration_ms: 340533, external_ids: { isrc: 'JPPO00614870' }, album: { name: '雪の華' } }
  for (const pool of [[cover, candidate], [candidate, cover]]) assert.equal(choose(source, pool)?.candidate.id, candidate.id)
  assert.equal(choose(source, [cover]), null)
  const duet = byId(2642161579)
  assert.equal(choose(duet.source, [{ ...duet.candidate, artists: [{ name: 'Other' }, duet.candidate.artists[1]] }]), null)
  for (const guest of [[], [{ name: '其他人' }], [{ name: 'Another singer' }]]) {
    const artists = [duet.candidate.artists[0], ...guest]
    assert.equal(choose(duet.source, [{ ...duet.candidate, artists }]), null)
  }
})

test('a translated lead does not prove a missing duet partner, even if their name occurs inside the song title', () => {
  const { source, candidate } = byId(625096)
  const duet = { ...source, ar: [...source.ar, { name: '雪' }] }
  assert.equal(choose(duet, [candidate]), null)
  const name = '雪の華 (with 雪)'
  assert.ok(choose({ ...duet, name, al: { name } }, [{ ...candidate, name, album: { name } }]))
})
