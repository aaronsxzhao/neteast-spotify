import assert from 'node:assert/strict'
import test from 'node:test'
import { findTrackMatch, pickBestMatch, pickAlternateVersion } from '../src/matcher.js'

const song = { name: 'Midnight Train', dt: 230000, no: 6,
  ar: [{ name: 'June Reed' }, { name: 'Sam Green Jr.' }], al: { name: 'Greatest Hits: Midnight Skies' } }
const edit = { id: 'edit', name: 'Midnight Train (feat. June Reed) - Edit', duration_ms: 229800,
  artists: [{ id: 'a', name: 'Sam Green, Jr.' }, { id: 'b', name: 'June Reed' }],
  album: { id: 'release', name: 'Midnight Skies: The Best of June Reed' },
  is_playable: true, external_ids: { isrc: 'USABC9300011' }, disc_number: 1, track_number: 6 }
const rival = { ...edit, id: 'rival', name: song.name + ' (Edit)', duration_ms: 229400,
  album: { id: 'other', name: 'Other Songs' }, external_ids: { isrc: 'USABC9300012' } }

test('a comma before a personal suffix preserves the complete reordered duet, not a shared guest', () => {
  for (const suffix of ['Jr.', 'Sr']) {
    const source = { ...song, ar: [song.ar[0], { name: 'Sam Green ' + suffix }] }
    const correct = { ...edit, artists: [{ id: 'a', name: 'Sam Green, ' + suffix }, edit.artists[1]] }
    assert.equal(pickBestMatch(source, [correct])?.candidate.id, edit.id)
    for (const name of ['Sam Green', 'Sam Green, III', 'Sam Green, Jamie', 'Other Singer, ' + suffix]) {
      const wrong = { ...edit, artists: [{ id: 'other', name }, edit.artists[1]] }
      assert.equal(pickBestMatch(source, [wrong]), null)
      assert.equal(pickAlternateVersion(source, [wrong]), null)
    }
  }
  assert.equal(pickBestMatch(song, [{ ...edit, artists: [edit.artists[0]] }]), null)
  assert.equal(pickBestMatch(song, [{ ...edit, is_playable: false }]), null)
})

test('named compilation resolves a near-exact duet reissue across search order, with no broad tie break', async () => {
  for (const pool of [[rival, edit], [edit, rival]]) {
    const hit = await findTrackMatch(song, async () => pool, {}, { allowAlternateVersions: true, maxQueries: 3 })
    assert.equal(hit?.candidate.id, edit.id)
    assert.ok(!hit.alternateVersion)
    assert.ok(hit.searchDiagnostics.catalogQueryCount <= 3)
  }
  for (const patch of [
    { track_number: 4 }, { external_ids: {} }, { duration_ms: 229749 },
    { album: { id: 'x', name: 'Midnight Skies: The Best of Someone Else' } },
    { album: { id: 'x', name: 'Midnight Skies: Other Songs' } },
  ]) assert.equal(pickBestMatch(song, [rival, { ...edit, ...patch }]), null)
  for (const patch of [
    { duration_ms: 229900 }, { artists: [{ ...edit.artists[0], id: 'another' }, edit.artists[1]] },
    { album: edit.album },
  ]) assert.equal(pickBestMatch(song, [edit, { ...rival, ...patch }]), null)
})

test('a fully identified, time-aligned solo single cut beats a shorter alternate', async () => {
  const source = { ...song, name: '花道', ar: [song.ar[0]] }
  const single = { ...edit, name: '花道 - Single Version', artists: [edit.artists[1]] }
  const short = { ...rival, name: '花道', artists: single.artists, duration_ms: 205000 }
  const hit = await findTrackMatch(source, async () => [short, single], {}, { allowAlternateVersions: true })
  assert.equal(hit?.candidate.id, single.id)
  assert.equal(hit.titleEvidence, 'corroborated-single-cut')
  assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
  for (const patch of [
    { duration_ms: 229749 }, { external_ids: {} }, { is_playable: false }, { artists: edit.artists },
    { name: '花道 - Single Version Live' }, { name: '花道 - Club Version' },
    { artists: [{ id: 'x', name: 'Someone Else' }] },
  ]) assert.equal(pickBestMatch(source, [{ ...single, ...patch }]), null)
})

test('the exact concert alias, roster, release and venue corroborate the same live performance', () => {
  const concert = 'Live at West Hall / 2020'
  const source = { ...song, al: { name: 'Final at West Hall' }, alias: [concert] }
  const live = { ...edit, name: song.name + ' - ' + concert, album: { id: 'show', name: source.al.name },
    artists: [...edit.artists].reverse() }
  assert.equal(pickBestMatch(source, [live])?.candidate.id, live.id)
  for (const patch of [{ alias: [] }, { alias: ['Live at West Hall / 2021'] }, { no: 7 },
    { al: { name: 'Another show' } }, { ar: [source.ar[0], { name: 'Other Guest' }] }]) {
    assert.equal(pickBestMatch({ ...source, ...patch }, [live]), null)
  }
  for (const patch of [{ name: song.name + ' - Live at West Hall / 2020 (Remix)' },
    { duration_ms: 229749 }, { external_ids: {} }, { artists: live.artists.slice(0, 1) }]) {
    assert.equal(pickBestMatch(source, [{ ...live, ...patch }]), null)
  }
})
