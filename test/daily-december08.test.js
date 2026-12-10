import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findTrackMatch, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'
import { dateInTimezone, SyncService } from '../src/sync.js'
import { sourceSongView } from '../src/matcher.js'

const conflicts = JSON.parse(readFileSync(new URL('./fixtures/cross-language-conflicts.json', import.meta.url), 'utf8'))

for (const { source, candidate } of conflicts) {
  test(`same-title recording by a different artist is refused: ${source.name}`, () => {
    assert.equal(pickBestMatch(source, [candidate], 0.68, { manual: false }), null)
    assert.equal(pickBestMatch(source, [{ ...candidate, duration_ms: source.dt }]), null)
    assert.equal(pickAlternateVersion(source, [candidate]), null)
  })
}

test('same-day repair rechecks a saved wrong performer under the current matcher', async () => {
  const { source, candidate } = conflicts[0]
  const state = {
    settings: { neteaseCookie: 'MUSIC_U=test', timezone: 'Asia/Shanghai' },
    spotify: { refreshToken: 'test' },
    sync: { playlistId: 'test', lastSuccessfulRun: {
      date: dateInTimezone('Asia/Shanghai'), playlistId: 'test',
      matches: [{ source: sourceSongView(source), spotify: { id: candidate.id, name: candidate.name,
        artists: candidate.artists.map(a => a.name), album: candidate.album.name, durationMs: candidate.duration_ms,
        uri: `spotify:track:${candidate.id}` } }],
    } },
  }
  const store = { state, async update(change) { change(state) } }
  const spotify = {
    async searchTracks() { return [candidate] },
    async replacePlaylist() { assert.fail('the old wrong recording must not be republished') },
  }
  const sync = new SyncService(store, spotify, async () => [source])
  await assert.rejects(sync.run({ retryUnmatched: true, rejectEmptyMatches: true }), /No confident matches/)
})

test('the verified Black Skirts credit retrieves the original single before broader searches', async () => {
  const source = {
    id: 401723020, name: 'EVERYTHING', ar: [{ name: '黑裙子' }],
    al: { name: 'EVERYTHING' }, dt: 293000,
  }
  const original = {
    id: '4vb7g4GrE9cOrhEzUWadN8', name: 'EVERYTHING',
    artists: [{ name: 'The Black Skirts', id: '6WeDO4GynFmK4OxwkBzMW8' }],
    album: { name: 'EVERYTHING' }, duration_ms: 293000, is_playable: true,
  }
  const reissue = { ...original, id: '19Hg1UCZaCdpHB37L7x63X', album: { name: 'TEAM BABY' } }
  const unrelated = { ...original, id: '6lSMJu5zJOQNjZNlQpYDlg', artists: [{ name: 'LuLuYam' }], duration_ms: 228013 }
  const queries = []
  const match = await findTrackMatch(source, async query => {
    queries.push(query)
    return query.includes('artist:"The Black Skirts"') ? [reissue, original] : []
  })
  assert.equal(match?.candidate.id, original.id)
  assert.deepEqual(queries, [
    'track:"EVERYTHING" artist:"黑裙子"',
    'track:"EVERYTHING" artist:"The Black Skirts"',
  ])
  assert.equal(pickBestMatch(source, [unrelated]), null)
  assert.equal(pickBestMatch(source, [{ ...unrelated, duration_ms: source.dt }]), null)
  assert.equal(pickBestMatch(source, [{ ...original, name: 'EVERYTHING (Japanese Ver.)' }]), null)
})

test('a release translation in source metadata still corroborates cross-script artist names', () => {
  const source = {
    name: '续集', ar: [{ name: '容祖儿' }], dt: 319130,
    al: { name: '續集', tns: ['The Sequel'] },
  }
  const song = {
    id: '0vG6VyHA4kKt793ErzQuB5', name: '續集', artists: [{ name: 'Joey Yung' }],
    album: { name: 'The Sequel' }, duration_ms: 319130, is_playable: true,
  }
  assert.equal(pickBestMatch(source, [song], 0.68, { manual: false })?.candidate.id, song.id)
  assert.equal(pickBestMatch(source, [{ ...song, album: { name: 'Different album' } }], 0.68, { manual: false }), null)
})
