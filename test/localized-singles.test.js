import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch, songSearchQueries } from '../src/matcher.js'
import { reviewedRecording } from '../src/reviewed-recordings.js'

const source = (id, name, artist, dt, album = name) => ({ id, name, ar: [{ name: artist }], dt, al: { name: album } })
const track = (name, artist, duration_ms, album = name) => ({
  id: 'track', name, artists: [{ name: artist, id: 'performer' }], duration_ms, album: { name: album }, is_playable: true,
})
const select = (song, candidates) => pickBestMatch(song, candidates) || pickAlternateVersion(song, candidates)

test('the artist-only slot preserves a potential translated single for review, never for playback', async () => {
  for (const song of [source(1, '春の空', 'Band', 212000), source(2, 'GO해', 'Group', 199000)]) {
    const artist = song.ar[0].name
    const q = 'artist:"' + artist + '"'
    const candidate = track('New title', artist, song.dt)
    const queries = songSearchQueries(song)
    assert.ok(queries.includes(q))
    assert.ok(!queries.includes('track:"' + song.name + '" album:"' + song.name + '"'))
    assert.ok(!songSearchQueries({ ...song, al: { name: 'Different release' } }).includes(q))
    for (const patch of [{}, { artists: [{ name: 'Other', id: 'other' }] }, { is_playable: undefined },
      { duration_ms: song.dt + 251 }, { album: { name: 'Other' } }, { artists: [{ name: artist }] }]) {
      const d = {}
      const result = await findTrackMatch(song, async query => query === q ? [{ ...candidate, ...patch }] : [], d,
        { allowAlternateVersions: true })
      assert.equal(result, null)
      assert.equal(d.queryTrace.filter(t => t.query === q).length, 1)
      assert.equal(d.reviewReasons.includes('localized-single-unconfirmed'), !Object.keys(patch).length)
      if (!Object.keys(patch).length) assert.equal(d.candidates[0].id, candidate.id)
    }
    const d = {}
    await findTrackMatch(song, async query => query === q ? [candidate] : [{ id: candidate.id, is_playable: false }], d)
    assert.equal(d.candidates.length, 0)
  }
})

test('a changed pressing or long single cannot silently count as the same recording', async () => {
  const limited = source(1, '永世のクレイドル', '鈴華ゆう子', 274933, 'CRADLE OF ETERNITY (数量限定生産盤)')
  const standard = track(limited.name, 'Yuko Suzuhana', 272293, 'CRADLE OF ETERNITY')
  const single = source(2, '愿为你', '石颖（石大侠）', 242010)
  const longer = track('願為你', '石大俠', 255200)
  for (const [song, candidate, query] of [
    [limited, standard, 'track:"永世のクレイドル" artist:"Yuko Suzuhana"'],
    [single, longer, 'track:"愿为你" artist:"石大侠"'],
  ]) {
    assert.equal(pickBestMatch(song, [candidate]), null)
    const result = await findTrackMatch(song, async q => q === query ? [candidate] : [], {}, { allowAlternateVersions: true })
    assert.equal(result?.alternateVersion, true)
    assert.ok(result.substitutionReasons.includes('recording-version'))
    const exact = { ...candidate, id: 'original', duration_ms: song.dt }
    assert.equal(select(song, [candidate, exact])?.candidate.id, 'original')
    for (const patch of [{ is_playable: false }, { artists: [{ name: 'Other' }] },
      { name: candidate.name + ' (伴奏版)' }, { name: candidate.name + ' - PIANO SOLO' }]) {
      assert.equal(select(song, [{ ...candidate, ...patch }]), null)
    }
  }
  const other = source(3, 'New Song', 'Band', 190000, 'Record（初回限定盤）')
  assert.ok(pickBestMatch(other, [track(other.name, 'Band', 192500, 'Record')]))
  assert.equal(pickBestMatch(other, [track(other.name, 'Band', 192501, 'Record')]), null)
  const same = source(4, 'Spring', 'Band', 190000)
  assert.ok(pickBestMatch(same, [track(same.name, 'Band', 198000)]))
  assert.equal(pickBestMatch(same, [track(same.name, 'Band', 198001)]), null)
  assert.equal(select(same, [track('Spring (Piano Solo)', 'Band', same.dt)]), null)
})

test('localized releases use one fresh recording lookup and reject conflicting metadata', async () => {
  for (const [song, id] of [
    [source(3445157240, 'GO해', 'YOUNG POSSE', 149782), '3ySdjUjy6RJmd5xDfHruWq'],
    [source(2034314487, '未来永劫期待ゼロ', 'みゆはん', 195483), '6qjHPF8j70hM1tgvOapEHM'],
    [source(2066534492, 'すれ違い', 'Soala', 226974), '3HWX8IWqeXR35Jz6IbmnAg'],
    [source(22693397, 'pipo pipo', 'Serani Poji', 262640, 'one-room survival'), '7GxUPZNxNPvDToM4FkXE6G'],
  ]) {
    const { target } = reviewedRecording(song)
    const candidate = { ...track(target.name, target.artists[0], song.dt), id, disc_number: 1, track_number: target.track,
      external_ids: { isrc: target.isrc }, album: { id: target.albumId, name: target.album },
      artists: [{ id: target.artistIds[0], name: target.artists[0] }] }
    const hit = await findTrackMatch(song, assert.fail, {}, { allowAlternateVersions: true,
      findKnownTracks: async (_, { ids, takeQuery }) => {
        assert.deepEqual(ids, [id])
        assert.ok(takeQuery())
        return [candidate]
      } })
    assert.equal(hit.candidate.id, id)
    assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
    assert.equal(hit.identityEvidence, 'reviewed-recording-fingerprint')
    assert.deepEqual(knownTrackIds({ ...song, dt: song.dt + 1 }), [])
    for (const patch of [{ is_playable: undefined }, { track_number: 2 }, { external_ids: { isrc: 'OTHER' } },
      { artists: [{ ...candidate.artists[0], id: 'another' }] }, { album: { ...candidate.album, id: 'other' } }]) {
      assert.equal(select(song, [{ ...candidate, ...patch }]), null)
    }
    if (song.name === 'pipo pipo') {
      const spedUp = track('pipo pipo (Sped Up Version)', 'Serani Poji', 218866)
      assert.equal(select(song, [spedUp])?.alternateVersion, true)
      assert.equal(select(song, [spedUp, candidate])?.candidate.id, id)
    }
  }
})
