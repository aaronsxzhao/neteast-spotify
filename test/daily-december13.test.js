import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch, songSearchQueries } from '../src/matcher.js'

const read = path => JSON.parse(readFileSync(new URL('./fixtures/' + path, import.meta.url)))
const rows = read('december13-reviewed.json')
const choose = (s, pool) => pickBestMatch(s, pool) || pickAlternateVersion(s, pool)

for (const { source, query, candidates, expectedId } of rows) {
  const candidate = candidates.find(item => item.id === expectedId)
  const artistOnly = source.id === 566502
  test(source.name + ' selects the verified release from the localized search response', async () => {
    assert.equal(knownTrackIds(source).length, artistOnly ? 0 : 1)
    const calls = []
    const hit = await findTrackMatch(source, async q => {
      calls.push(q)
      return q === query ? candidates : []
    }, {}, { allowAlternateVersions: true })
    assert.equal(hit?.candidate.id, expectedId)
    assert.ok(!hit.alternateVersion)
    assert.deepEqual(calls, artistOnly ? ['track:"残り火" artist:"五輪真弓"', query] : [query])
    assert.equal(hit.searchDiagnostics.catalogQueryCount, calls.length)
    assert.equal(choose(source, candidates.toReversed())?.candidate.id, expectedId)
    for (const patch of [
      { artists: [{ name: 'Different singer' }] }, { name: candidate.name + ' (Karaoke)' },
      { restrictions: { reason: 'market' } }, { is_playable: false },
    ]) assert.equal(choose(source, [{ ...candidate, ...patch }]), null)
  })

  if (artistOnly) continue
  test(source.name + ' rechecks identity, source scope, playability and shared budget on fallback', async () => {
    const lookup = items => async (_, { ids, takeQuery }) => {
      assert.deepEqual(ids, [expectedId])
      return takeQuery() ? items : []
    }
    const direct = await findTrackMatch(source, assert.fail, {}, { findKnownTracks: lookup([candidate]) })
    assert.equal(direct.candidate.id, expectedId)
    assert.equal(direct.searchDiagnostics.catalogQueryCount, 1)
    for (const maxQueries of [1, 2]) {
      const d = {}
      const hit = await findTrackMatch(source, async q => q === query ? candidates : [], d,
        { findKnownTracks: lookup([]), maxQueries })
      assert.equal(hit?.candidate.id, maxQueries === 2 ? expectedId : undefined)
      assert.equal(d.catalogQueryCount, maxQueries)
    }
    for (const patch of [{ id: 0 }, { dt: source.dt + 1 }, { al: { name: 'Other album' } },
      { ar: [...source.ar, { name: 'Other guest' }] }, { name: 'New title' }]) {
      assert.deepEqual(knownTrackIds({ ...source, ...patch }), [])
    }
    for (const patch of [{ is_playable: undefined }, { is_playable: false }, { restrictions: { reason: 'market' } },
      { duration_ms: candidate.duration_ms + 1 }, { album: { name: 'Other album' } },
      { name: candidate.name + ' - Live' }, { artists: [...candidate.artists, { name: 'Guest' }] }]) {
      const wrong = { ...candidate, ...patch }
      assert.equal(await findTrackMatch(source, async () => [wrong], {},
        { findKnownTracks: lookup([wrong]), maxQueries: 3, allowAlternateVersions: true }), null)
    }
  })
}

test('a missing reviewed ID cannot authorize an unrelated singer with identical release metadata', async () => {
  const { source } = rows.find(row => row.source.id === 424474255)
  const wrong = { id: 'other', name: source.name, artists: [{ name: 'Other singer' }],
    album: source.al, duration_ms: source.dt, is_playable: true }
  assert.equal(choose(source, [wrong]), null)
  const match = await findTrackMatch(source, async () => [wrong], {},
    { findKnownTracks: async (_, { takeQuery }) => { takeQuery(); return [] }, allowAlternateVersions: true })
  assert.equal(match, null)
  const alternate = { ...wrong, name: source.name + ' - Live', artists: source.ar }
  assert.ok(pickAlternateVersion(source, [alternate])?.alternateVersion)
})

test('the localized query also retrieves an earlier verified Japanese recording with an omitted edition label', async () => {
  const { source, candidate } = read('review-learning.json').find(r => r.source.id === 26343056)
  const query = 'track:"' + candidate.name + '" artist:"' + candidate.artists[0].name + '"'
  const match = await findTrackMatch(source, async q => q === query ? [candidate] : [], {}, { maxQueries: 1 })
  assert.equal(match?.candidate.id, candidate.id)
  assert.equal(match?.identityEvidence, 'reviewed-recording-fingerprint')
  assert.equal(await findTrackMatch(source, async () => [{ ...candidate, id: 'unverified' }], {}, { maxQueries: 1 }), null)
})

test('a verified artist spelling applies beyond one song but never licenses another singer', () => {
  const source = { name: '恋人よ', ar: [{ name: '五輪真弓' }], dt: 240000 }
  const target = { id: 'other', name: source.name, artists: [{ name: 'Mayumi Itsuwa' }], duration_ms: source.dt }
  assert.equal(pickBestMatch(source, [target])?.primaryMatch, true)
  assert.equal(choose(source, [{ ...target, artists: [{ name: 'Mayumi Itsuwa Tribute' }] }]), null)
})

test('the same named edition survives a delimiter change without losing its label or credits', () => {
  for (const [base, label, artist, duration] of [
    ['I Love You 3000', 'Bossa Nova Version', 'Stephanie Poetri', 220962],
    ['Northern Skies', 'String Quartet Version', 'Band', 180000],
  ]) {
    const bracket = base + ' (' + label + ')'
    const dash = base + ' - ' + label
    for (const [name, title] of [[bracket, dash], [dash, bracket]]) {
      const song = { name, ar: [{ name: artist }], dt: duration, al: { name: bracket } }
      const right = { name: title, artists: song.ar, duration_ms: duration, album: song.al }
      assert.equal(pickBestMatch(song, [right])?.titleEvidence, 'same-named-edition')
      assert.equal(choose(song, [{ ...right, artists: [{ name: 'Cover band' }] }]), null)
      assert.equal(pickBestMatch(song, [{ ...right, name: title.replace(label, 'Reggae Version') }]), null)
      assert.equal(choose(song, [{ ...right, name: title + ' (No Vocals)' }]), null)
    }
  }
})

test('do not repeat single titles as free text, preserve album filters and distinct album names', async () => {
  for (const name of ['Summer Fling', 'Hong Kong (feat. 王菲季候风)']) {
    const source = { name, ar: [{ name: 'Artist' }], al: { name } }
    const title = name.split(' (')[0]
    const d = {}
    await findTrackMatch(source, async () => [], d, { allowAlternateVersions: true })
    assert.equal(d.catalogQueryCount, 6)
    assert.ok(!songSearchQueries(source).includes(title + ' ' + title))
    assert.ok(songSearchQueries(source).includes('track:"' + title + '" album:"' + title + '"'))
    assert.ok(songSearchQueries({ ...source, al: { name: 'Other' } }).includes(title + ' Other'))
  }
})
