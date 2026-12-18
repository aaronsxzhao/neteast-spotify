import assert from 'node:assert/strict'
import test from 'node:test'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch, songTitles } from '../src/matcher.js'

const artists = (...names) => names.map(name => ({ name }))
const source = { name: 'Little Lou, Ugly Jack, Prophet John', ar: artists('Belle & Sebastian'),
  al: { name: 'Write About Love' }, dt: 273973 }
const studio = { id: '0e8toTNh5pK1kvvcZzGKa3', name: source.name, artists: artists('Belle and Sebastian'),
  album: source.al, duration_ms: source.dt, is_playable: true }

test('a corroborated band name with a spelled-out conjunction resolves on the first search', async () => {
  const live = { ...studio, id: '4M8vBY8DbcKK5OwY7LuRvV', name: source.name + ' - Live',
    album: { name: 'What to Look for in Summer' }, duration_ms: 315280 }
  const hit = await findTrackMatch(source, async q => {
    assert.equal(q, 'track:"Little Lou, Ugly Jack, Prophet John" artist:"Belle & Sebastian"')
    return [live, studio]
  }, {}, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, studio.id)
  assert.equal(hit.identityEvidence, 'corroborated-band-conjunction')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  const other = { ...source, name: 'Clouds', al: { name: 'Blue' }, ar: artists('River and Sky') }
  const target = { ...studio, name: other.name, album: other.al, artists: artists('River ＆ Sky'), duration_ms: other.dt + 250 }
  assert.equal(pickBestMatch(other, [target])?.identityEvidence, hit.identityEvidence)
})

test('conjunction equivalence cannot split, shorten or reorder credits or override recording evidence', () => {
  for (const patch of [
    { artists: artists('Belle') }, { artists: artists('Sebastian and Belle') },
    { artists: artists('Belle and Sebastian', 'Guest') }, { artists: artists('Belle and Sebastien') },
    { album: { name: 'Other' } }, { name: source.name + ' (Live)' }, { duration_ms: source.dt + 251 },
    { duration_ms: undefined }, { is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } },
  ]) {
    const rival = { ...studio, ...patch }
    assert.equal(pickBestMatch(source, [rival]), null, JSON.stringify(patch))
    assert.equal(pickAlternateVersion(source, [rival]), null, JSON.stringify(patch))
  }
  // Existing complete-roster matching expands "&". Do not extend it to "and".
  assert.equal(pickBestMatch({ ...source, ar: studio.artists },
    [{ ...studio, artists: artists('Belle', 'Sebastian') }]), null)
  for (const [left, right] of [['R&B', 'R and B'], ['Salt & Pepper & Lime', 'Salt and Pepper and Lime']]) {
    assert.equal(pickBestMatch({ ...source, ar: artists(left) }, [{ ...studio, artists: artists(right) }]), null)
  }
})

test('numbered TV theme credits do not consume title searches or erase real titles', async () => {
  const note = 'TVアニメ「DRAGON BALL」ED1テーマ'
  const song = { name: 'ロマンティックあげるよ', ar: artists('橋本潮'), al: { name: 'ドラゴンボール全曲集' },
    dt: 230066, tns: ['将浪漫献给你'], alia: [note, 'アニメ『別の作品』ＯＰ ２ テーマ'] }
  assert.deepEqual(songTitles(song), [song.name, '将浪漫献给你'])
  assert.ok(songTitles({ ...song, name: note }).includes(note))
  assert.ok(songTitles({ ...song, alia: ['ED1テーマのあと'] }).includes('ED1テーマのあと'))
  const diagnostics = {}
  assert.equal(await findTrackMatch(song, async () => [], diagnostics, { allowAlternateVersions: true }), null)
  assert.ok(diagnostics.queryTrace.every(({ query }) => !query.includes('アニメ')))
  assert.ok(diagnostics.queryTrace.some(({ query }) => query.includes('将浪漫献给你')))
})

const osaka = { id: 1320247722, name: 'Osaka Lover', ar: artists('DREAMS COME TRUE'),
  al: { name: 'Osaka Lover' }, dt: 266611 }
const single = { id: '2WpgKrUoWaZHQLTgT6aZBF', name: '大阪LOVER', album: { name: '大阪LOVER' },
  artists: [{ name: 'DREAMS COME TRUE', id: '2mJOGcLR3aCHkM1uAF93or' }], duration_ms: 266560, is_playable: true }
const edition = { ...single, id: '37J6Em3DXPaVOtqOTdL9rC', name: '大阪LOVER - ALBUM EDITION',
  album: { name: 'AND I LOVE YOU' }, duration_ms: 293026 }
const restricted = { ...single, is_playable: false, restrictions: { reason: 'market' } }
const lookup = track => async (_, { ids, takeQuery }) => {
  assert.deepEqual(ids, [single.id])
  return takeQuery() ? [track] : []
}

test('a longer reviewed album edition stays an explicit substitution after a denied single', async () => {
  const hit = await findTrackMatch(osaka, async q => {
    assert.equal(q, 'track:"大阪LOVER" artist:"DREAMS COME TRUE"')
    return [{ ...edition, id: 'music-box', name: '大阪LOVER - Music Box Ver.' }, edition]
  }, {}, { allowAlternateVersions: true, findKnownTracks: lookup(restricted) })
  assert.equal(hit?.candidate.id, edition.id)
  assert.equal(hit.alternateVersion, true)
  assert.deepEqual(hit.substitutionReasons, ['alternate-release', 'duration'])
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 2)
  assert.equal(pickBestMatch(osaka, [edition, single])?.candidate.id, single.id)
  assert.equal(pickBestMatch(osaka, [edition]), null)
  assert.equal(await findTrackMatch(osaka, async () => [edition], {}, { findKnownTracks: lookup(restricted) }), null)
  assert.equal(await findTrackMatch(osaka, async () => [edition], {},
    { findKnownTracks: lookup(restricted), maxQueries: 1, allowAlternateVersions: true }), null)
  const original = await findTrackMatch(osaka, async () => assert.fail('unexpected search'), {},
    { findKnownTracks: lookup(single), allowAlternateVersions: true })
  assert.equal(original?.candidate.id, single.id)
  assert.equal(original.searchDiagnostics.catalogQueryCount, 1)
})

test('an album edition label alone cannot authorize a different song or a stale fingerprint', () => {
  for (const patch of [{ id: 0 }, { name: 'Tokyo Lover' }, { ar: artists('DREAMS COME TRUE', 'Guest') },
    { dt: osaka.dt + 1 }, { al: { name: 'Other' } }]) {
    const changed = { ...osaka, ...patch }
    assert.deepEqual(knownTrackIds(changed), [])
    assert.equal(pickAlternateVersion(changed, [edition]), null)
  }
  for (const patch of [
    { id: 'other' }, { name: single.name }, { name: '大阪LOVER - Karaoke' }, { album: single.album },
    { duration_ms: edition.duration_ms + 1 }, { artists: artists('DREAMS COME TRUE') },
    { artists: [{ ...single.artists[0], id: 'other' }] }, { artists: [...single.artists, { name: 'Guest' }] },
    { is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } },
  ]) assert.equal(pickAlternateVersion(osaka, [{ ...edition, ...patch }]), null, JSON.stringify(patch))
})
