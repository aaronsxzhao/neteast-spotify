import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  findTrackMatch, pickBestMatch, pickAlternateVersion, songSearchQueries,
  songTitles, sourceSongView,
} from '../src/matcher.js'

const load = file => JSON.parse(readFileSync(new URL('./fixtures/' + file, import.meta.url)))
const rows = load('december14-reviewed.json')
const choose = (source, pool) => pickBestMatch(source, pool) || pickAlternateVersion(source, pool)

for (const { source, candidates, query, expectedId } of rows) {
  test(source.name + ' selects the verified release without guessing the artist', async () => {
    const calls = []
    const match = await findTrackMatch(source, async q => {
      calls.push(q)
      return q === query ? candidates : []
    }, {}, { allowAlternateVersions: true })
    assert.equal(match?.candidate.id, expectedId)
    assert.equal(match.searchDiagnostics.identityReviewRequired, false)
    assert.ok(!match.alternateVersion)
    assert.equal(calls.length, source.id === 1442021148 ? 1 : 2)
    assert.equal(match.searchDiagnostics.catalogQueryCount, calls.length)
    assert.equal(choose(source, candidates.toReversed())?.candidate.id, expectedId)
    const original = candidates.find(c => c.id === expectedId)
    const wrong = { ...original, id: 'wrong', name: source.name, album: source.al,
      artists: [{ name: 'Other Performer' }], duration_ms: source.dt }
    for (const rival of [wrong, { ...original, is_playable: false }, { ...original, restrictions: { reason: 'market' } },
      { ...original, name: original.name + ' (No Vocals)' }]) {
      assert.equal(choose(source, [rival]), null)
    }
  })
}

test('Kinokoteikoku outranks a much closer BIGBANG recording, even after a stale lookup', async () => {
  const { source, candidates, expectedId, query } = rows.find(r => r.source.id === 438580719)
  const wrong = load('cross-language-conflicts.json').find(row => row.source.id === source.id).candidate
  const match = await findTrackMatch(source, async q => q === query ? candidates : [wrong], {}, {
    knownIds: [wrong.id], allowAlternateVersions: true,
    findKnownTracks: async (_, { takeQuery }) => takeQuery() ? [wrong] : [],
  })
  assert.equal(match.candidate.id, expectedId)
  assert.equal(match.searchDiagnostics.catalogQueryCount, 3)
  assert.equal(choose(source, [{ ...candidates[0], is_playable: false }, wrong]), null)
})

test('verified single titles require independent album and credit evidence for early search', async () => {
  const { source, candidate } = load('december01-confirmed.json').find(r => r.source.id === 1416378346)
  const query = 'track:"Any song" artist:"Zico"'
  const result = await findTrackMatch(source, async q => q === query ? [candidate] : [], {}, { maxQueries: 1 })
  assert.equal(result?.candidate.id, candidate.id)
  for (const change of [{ id: 0 }, { ar: [{ name: 'Other Artist' }] }, { name: 'Another Song' },
    { al: { name: 'Any song - Live' } }, { al: { name: 'Other release' } }]) {
    assert.notEqual(songSearchQueries({ ...source, ...change })[0], query)
  }
  for (const variant of [{ artists: [{ name: 'Other Artist' }] }, { name: 'Any song - Instrumental' },
    { is_playable: false }, { duration_ms: source.dt + 60000 }]) {
    assert.equal(await findTrackMatch(source, async () => [{ ...candidate, ...variant }], {}, { maxQueries: 1 }), null)
  }
  const calls = []
  const fallback = await findTrackMatch(source, async q => {
    calls.push(q)
    return q === query ? [] : [{ ...candidate, name: source.name, album: source.al }]
  })
  assert.equal(fallback?.candidate.id, candidate.id)
  assert.equal(calls.length, 2)
})

test('sale notices keep original spelling searchable without licensing a suffix, sample or another artist', async () => {
  const source = { id: 494064179, name: '柴 鱼 の c a l l i n g【已售】', ar: [{ name: '幸子小姐拜托了' }],
    al: { name: '幸 子 さ ん は お 願 い し ま す' }, dt: 151823 }
  // The exact target is intentionally synthetic. No Spotify ID was verified.
  const candidate = { id: 'synthetic', name: '柴 鱼 の c a l l i n g', artists: source.ar,
    album: source.al, duration_ms: source.dt, is_playable: true }
  const query = 'track:"柴 鱼 の c a l l i n g" artist:"幸子小姐拜托了"'
  const hit = await findTrackMatch(source, async q => q === query ? [candidate] : [], {}, { maxQueries: 2 })
  assert.equal(hit?.candidate.id, candidate.id)
  assert.equal(sourceSongView(source).name, '柴 鱼 の c a l l i n g【已售】')
  assert.ok(!songSearchQueries(source).some(q => q.includes('已售')))
  for (const name of ['柴鱼のcalling', '柴魚の calling', source.name]) {
    assert.equal(pickBestMatch(source, [{ ...candidate, name }])?.title, 1)
  }
  for (const patch of [{ name: 'calling' }, { name: '已售' }, { name: '正 在 营 业', duration_ms: 109723 },
    { name: "I'm Callin'", artists: [{ name: 'Tennis' }] }, { artists: [{ name: '别的歌手' }] },
    { name: '柴鱼のcalling', artists: [{ name: 'Other Performer' }] },
    { name: '柴鱼のcalling (Karaoke)' }]) {
    assert.equal(choose(source, [{ ...candidate, ...patch }]), null)
  }
})

test('a sale label is never a translation and a real subtitle survives', () => {
  const song = { name: 'One Song【已售】', ar: [{ name: 'A' }], dt: 215000 }
  const c = { name: 'One Song', artists: song.ar, duration_ms: song.dt }
  assert.deepEqual(songTitles(song), ['One Song'])
  assert.equal(choose(song, [{ ...c, name: '已售' }]), null)
  assert.ok(pickBestMatch({ ...song, name: 'One Song [已出售]' }, [c]))
  assert.equal(choose(song, [{ ...c, name: 'Onesong' }]), null)
  assert.deepEqual(songTitles({ name: '冬天【回忆】' }), ['冬天【回忆】'])
  assert.deepEqual(songTitles({ name: '已售' }), ['已售'])
})
