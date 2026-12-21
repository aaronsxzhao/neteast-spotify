import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, pickBestMatch, pickAlternateVersion } from '../src/matcher.js'

const folder = new URL('./fixtures/', import.meta.url)
const expected = {
  november07: 26, november08: 27, november09: 25, november10: 26, november13: 19, november14: 24,
  november15: 22, november16: 26, november17: 20, november18: 26, november23: 25, november24: 26,
  november25: 26, november28: 23, december01: 28, december04: 24, december06: 25, december20: 7, december21: 8,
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
      { name: candidate.name + ' - Live Part 200' },
      { album: { name: 'Karaoke - Backing Tracks' } },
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
  for (const suffix of ['', ' - Live']) {
    const pool = rivals.map((item, i) => ({ ...item, name: item.name + suffix, album: i ? { name: 'Other' } : source.al }))
    for (const candidates of [pool, pool.toReversed()]) {
      assert.equal(choose(source, candidates), null)
      assert.equal(await findTrackMatch(source, async () => candidates, {}, { allowAlternateVersions: true }), null)
    }
  }
})

test('localization preserves featured artists and does not license substitutions', async () => {
  const { source: song, candidate } = JSON.parse(readFileSync(new URL('november08-confirmed.json', folder)))
    .find(row => row.source.id === 2022402988)
  const result = await findTrackMatch(song, async () => [candidate])
  assert.equal(result.candidate.id, candidate.id)
  assert.equal(result.searchDiagnostics.identityReviewRequired, false)
  const guests = names => names.map(name => ({ name }))
  assert.equal(choose(song, [{ ...candidate, artists: guests(['haruno', 'Jane']) }]), null)
  const band = { ...source, ar: guests(['Singer', 'Alice', 'Frank']) }
  assert.equal(choose(band, [{ ...hit, artists: guests(['Singer', 'Alice', 'Alex']) }]), null)
  assert.ok(choose(band, [{ ...hit, artists: guests(['Singer', 'Frank', 'Alice']) }]))
})

test('invalid durations and playback flags cannot become an alternate version', () => {
  for (const patch of [{ duration_ms: -1 }, { duration_ms: NaN }, { artists: [null] }, { is_playable: 'false' }]) {
    assert.equal(choose(source, [{ ...hit, ...patch }]), null)
  }
  const numbered = n => ({ ...source, name: source.name + ' Part ' + n })
  const target = n => ({ ...hit, name: source.name + ' Pt. ' + n })
  assert.ok(choose(numbered('200'), [target('200')]))
  assert.equal(choose(numbered('9007199254740992'), [target('9007199254740993')]), null)
})

test('all 25 two-read availability transitions preserve denials until an explicit grant', async () => {
  // A 15s gap avoids the early return for an exact hit.
  const item = { ...hit, duration_ms: source.dt + 15000 }
  const events = [item, { ...item, is_playable: true }, { ...item, is_playable: false },
    { id: item.id, is_playable: false }, { ...item, is_playable: true, restrictions: { reason: 'market' } }]
  for (const first of events) for (const second of events) {
    const sequence = [first, second]
    let denied = false
    for (const e of sequence) {
      if (e.restrictions?.reason || e.is_playable === false) denied = true
      else if (e.is_playable === true) denied = false
    }
    const result = await findTrackMatch({ ...source, tns: ['Other', 'Third'] }, async () => [sequence.shift()],
      {}, { maxQueries: 2 })
    assert.equal(sequence.length, 0)
    assert.equal(Boolean(result), !denied)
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

test('strict pruning and full online scoring agree on both sides of every duration boundary', async () => {
  const song = { ...source, ar: [{ name: '歌手' }] }
  for (const gap of [0, 250, 251, 2500, 2501, 8000, 8001, 18000, 18001, null]) {
    for (const name of [song.name, 'A Night Like This Tomorrow', 'Unknown']) {
      for (const singer of ['歌手', '别的歌手', 'Singer']) {
        const item = { ...hit, name, artists: [{ name: singer }], duration_ms: gap == null ? undefined : song.dt + gap }
        const full = await findTrackMatch(song, async () => [item], {}, { maxQueries: 1 })
        const fast = pickBestMatch(song, [item])
        assert.equal(fast?.candidate.id, full?.candidate.id)
        assert.equal(fast?.score, full?.score)
      }
    }
  }
})

test('an inferred release still checks the unfiltered title before deciding', async () => {
  const song = { ...source, ar: [{ name: '新歌手' }] }
  const release = { ...hit, is_playable: true }
  const queries = []
  const first = await findTrackMatch(song, async q => {
    queries.push(q)
    return [release]
  })
  assert.equal(first.searchDiagnostics.identityReviewRequired, true)
  assert.equal(queries.length, 2)
  assert.match(queries[0], /artist:/)
  assert.doesNotMatch(queries[1], /artist:/)
  const rival = { ...release, id: 'rival', artists: [{ name: 'Another Singer' }] }
  assert.equal(await findTrackMatch(song, async q => q.includes('artist:') ? [release] : [release, rival]), null)
})

test('leading edition words may be the actual song title', async () => {
  const live = { ...source, name: 'Live Forever' }
  assert.equal(choose(live, [{ ...hit, name: 'Forever' }]), null)
  const song = { ...source, name: 'Live' }
  assert.equal((await findTrackMatch(song, async () => [{ ...hit, name: song.name }]))?.candidate.id, hit.id)
})
