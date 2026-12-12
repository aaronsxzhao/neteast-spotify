import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, pickBestMatch, pickAlternateVersion } from '../src/matcher.js'

const folder = new URL('./fixtures/', import.meta.url)
const expected = {
  november07: 26, november08: 27, november09: 25, november10: 26, november13: 19, november14: 24,
  november15: 22, november16: 26, november17: 20, november18: 26, november23: 25, november24: 26,
  november25: 26, november28: 23, december01: 28, december04: 24, december06: 25,
}
const fixtures = readdirSync(folder).filter(name => name.endsWith('-confirmed.json'))
const choose = (source, candidates) => pickBestMatch(source, candidates) || pickAlternateVersion(source, candidates)

test('previously confirmed datasets cannot silently disappear', () => {
  for (const day of Object.keys(expected)) assert.ok(fixtures.includes(day + '-confirmed.json'), day)
})

for (const file of fixtures) test(file + ' retains every confirmed ID and rejects counterfactual recordings', () => {
  const rows = JSON.parse(readFileSync(new URL(file, folder)))
  const count = expected[file.split('-')[0]]
  if (count) assert.equal(rows.length, count)
  assert.ok(rows.length)
  for (const { source, candidate } of rows) {
    const wrong = [
      { artists: [{ name: candidate.artists[0].name + ' Tribute' }] },
      { name: candidate.name + ' Part XII' },
      { name: candidate.name + ' (No Vocals)' },
      { is_playable: true, restrictions: { reason: 'market' } },
    ].map((patch, i) => ({ ...candidate, ...patch, id: 'rival-' + i }))
    assert.equal(choose(source, [candidate])?.candidate.id, candidate.id, source.name)
    for (const item of wrong) assert.equal(choose(source, [item]), null, source.name + ' / ' + item.id)
    assert.equal(choose(source, [...wrong, candidate])?.candidate.id, candidate.id, source.name)
    const rival = { ...candidate, id: 'different-recording', artists: [{ name: 'Unrelated Performer' }] }
    for (const pool of [[candidate, rival], [rival, candidate]]) {
      assert.notEqual(choose(source, pool)?.candidate.id, rival.id, source.name)
    }
  }
})

const source = { name: 'A Night Like This', ar: [{ name: 'Original Singer' }], dt: 203000, al: { name: 'Night' } }
const hit = { id: 'right', name: source.name, artists: source.ar, duration_ms: source.dt, album: source.al }

test('fuzzy text, editions in credits and installments cannot forge an identity', () => {
  for (const artist of ['Original Singer Tribute', 'Original Singers', 'Original Singer & The Choir', 'Original Singer Live']) {
    assert.equal(choose(source, [{ ...hit, artists: [{ name: artist }] }]), null, artist)
  }
  for (const suffix of [' 2', ' Pt. XLVIII', ' Part XII', ' Tomorrow', ' (No Vocals)', ' - Minus One']) {
    assert.equal(choose(source, [{ ...hit, name: source.name + suffix }]), null, suffix)
  }
  assert.ok(pickBestMatch({ ...source, name: source.name + ' Part XLVIII' }, [{ ...hit, name: source.name + ' Pt. 48' }]))
  assert.equal(pickAlternateVersion(source, [{ ...hit, name: source.name + ' (Live)' }]).alternateVersion, true)
  const band = [{ name: 'Live' }]
  assert.ok(pickBestMatch({ ...source, ar: band }, [{ ...hit, artists: band }]))
})

test('all permutations of overlapping credit sets admit a complete matching, but no slot is reused', () => {
  const singers = [{ name: 'Alpha (阿尔法)' }, { name: 'Alpha' }]
  const targets = [{ name: 'Alpha' }, { name: '阿尔法' }]
  for (const ar of [singers, singers.toReversed()]) for (const artists of [targets, targets.toReversed()]) {
    assert.equal(pickBestMatch({ ...source, ar }, [{ ...hit, artists }])?.artist, 1)
  }
  assert.equal(pickBestMatch({ ...source, ar: singers }, [{ ...hit, artists: [{ name: 'Unrelated' }, targets[0]] }]), null)
})

test('alternate fallback cannot break a tie between distinct artist IDs', async () => {
  const rivals = ['A', 'B'].map(id => ({ ...hit, id, artists: [{ ...source.ar[0], id }] }))
  for (const candidates of [rivals, rivals.toReversed()]) {
    assert.equal(await findTrackMatch(source, async () => candidates, {}, { allowAlternateVersions: true }), null)
  }
})

test('unknown direct availability fails closed, denial persists until explicitly playable', async () => {
  for (const is_playable of [undefined, true]) {
    const match = await findTrackMatch(source, async () => [{ ...hit, is_playable }], {}, {
      knownIds: ['right'], allowAlternateVersions: true,
      findKnownTracks: async (_, { takeQuery }) => takeQuery() ? [hit] : [],
    })
    assert.equal(match?.candidate.id, is_playable ? 'right' : undefined)
  }
})

test('bounded traversal exhaustively respects every budget and first-hit position', async () => {
  const verbose = { ...source, tns: ['Other Name', '更多标题', '第三区'], ar: [...source.ar, { name: 'Guest' }] }
  for (let budget = -1; budget <= 20; budget++) for (let at = 1; at <= 19; at++) {
    let calls = 0
    const trace = [], diagnostics = {}
    const request = () => ++calls === at ? [hit] : []
    const adapter = async (_, { takeQuery }) => {
      const items = []
      while (takeQuery()) items.push(...request())
      return items
    }
    const match = await findTrackMatch(verbose, async q => { trace.push(q); return request() }, diagnostics,
      { maxQueries: budget, knownIds: ['pointer'], findKnownTracks: adapter, findAlbumTracks: adapter, allowAlternateVersions: true })
    assert.equal(calls, diagnostics.catalogQueryCount)
    assert.ok(calls <= Math.min(18, Math.max(0, budget)))
    assert.equal(calls, trace.length + diagnostics.knownTrackQueryCount + diagnostics.albumQueryCount)
    assert.equal(new Set(trace).size, trace.length)
    if (match) assert.ok(at <= calls)
  }
})

test('leading edition words may be the actual song title', async () => {
  const live = { ...source, name: 'Live Forever' }
  assert.equal(choose(live, [{ ...hit, name: 'Forever' }]), null)
  const song = { ...source, name: 'Live' }
  assert.equal((await findTrackMatch(song, async () => [{ ...hit, name: song.name }]))?.candidate.id, hit.id)
})
