import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, knownTrackIds, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const song = (id, name, artist, dt) => ({ id, name, dt, no: 1, ar: [{ name: artist }], al: { name } })
const lead = song(2040274521, 'はじめのいっぽ', 'このきち', 248111)
const albumTrack = {
  id: '6ZSGcsPgflpxEHdZd6d2Io', name: 'Hajimenoippo', duration_ms: 248111,
  album: { name: 'Hajimenoippo', id: '3y9jd0GLCBt0DnL3JuOoBg' },
  artists: [{ name: 'konokichi', id: '4mXVcAUQzvvpc0jG0aidPW' }],
  disc_number: 1, track_number: 1, external_ids: { isrc: 'TCJPV2338282' }, is_playable: true,
}
const single = { ...albumTrack, id: '55lT2IeyizCv94MhQVXb27', name: 'hajimenoippo',
  album: { name: 'hajimenoippo', id: '0FQRPUtQwP4v3pSZOg2mST' }, external_ids: { isrc: 'TCJPN2194654' } }
const ep = { ...song(2698278489, '⊇繧�レよ☆ス〒≠ナょ魔シ去!！⋆。:゜・*☽ (feat. 名前シレズ)', '佐藤乃子', 166666),
  no: 4, ar: [{ name: '佐藤乃子' }, { name: '名前シレズ' }], al: { name: 'WELCOME TO THE INTERNET' } }
const fourth = {
  id: '7stzSiRBLCkyOWWxmofeVD', name: 'This is a wonderful magic (feat. Namae Shirezu)', duration_ms: 166666,
  album: { name: 'WELCOME TO THE INTERNET', id: '4WCHe7sazSX2iDJ5LyCIpo' },
  artists: [{ name: 'sato noco', id: '18VhiGitw1aRTgdMPl49EV' }, { name: 'Namae Shirezu', id: '4J0dqdKJTomhPXDtTDygcW' }],
  disc_number: 1, track_number: 4, external_ids: { isrc: 'TCJPG2572019' }, is_playable: true,
}
const select = (source, options) => pickBestMatch(source, options) || pickAlternateVersion(source, options)

test('localized recordings require the verified release, ordered credits and fresh availability', async () => {
  for (const [source, target] of [[lead, albumTrack], [ep, fourth]]) {
    const hit = await findTrackMatch(source, () => assert.fail('unnecessary search'), {}, { allowAlternateVersions: true,
      findKnownTracks: async (_, { ids, takeQuery }) => {
        assert.deepEqual(ids, [target.id])
        assert.ok(takeQuery())
        return [target]
      } })
    assert.equal(hit?.candidate.id, target.id)
    assert.equal(hit.searchDiagnostics.catalogQueryCount, 1)
    assert.equal(hit.identityEvidence, 'reviewed-recording-fingerprint')
    assert.deepEqual(knownTrackIds({ ...source, no: 3 }), [])
    for (const patch of [{ is_playable: false }, { is_playable: undefined }, { restrictions: { reason: 'market' } },
      { album: { ...target.album, id: 'wrong' } }, { external_ids: {} }, { track_number: 3 }, { disc_number: 2 },
      { duration_ms: target.duration_ms + 1 }, { artists: target.artists.map(a => ({ ...a, id: 'other' })) },
      { name: target.name + ' (Live)' }]) assert.equal(select(source, [{ ...target, ...patch }]), null)
  }
  assert.equal(select(ep, [{ ...fourth, artists: fourth.artists.slice().reverse() }]), null)
  assert.equal(select(lead, [single, albumTrack])?.candidate.id, albumTrack.id)
  assert.equal(select(lead, [single]), null)
})

test('a full kana lead can use a paired spelling within budget and stays flagged for review', async () => {
  const source = { ...lead, id: 100 }
  const d = {}
  const hit = await findTrackMatch(source, async q =>
    q === 'track:"hajimenoippo" artist:"konokichi"' ? [albumTrack] : [], d, { maxQueries: 2 })
  assert.equal(hit?.identityEvidence, 'kana-lead-track')
  assert.equal(d.identityReviewRequired, true)
  assert.equal(d.catalogQueryCount, 2)
  assert.equal(select(source, [single, albumTrack]), null)
  assert.equal(select(source, [albumTrack, single]), null)
  assert.equal(await findTrackMatch(source, async () => [single, albumTrack], {}, { allowAlternateVersions: true }), null)
  assert.equal(select(source, [albumTrack, { ...albumTrack, id: single.id, artists: [{ name: 'konokichi', id: 'other' }] }]), null)
  const other = song(101, 'なつのそら', 'カゼノオト', 172441)
  const target = { ...albumTrack, name: 'Natsu No Sora', album: { name: 'Natsu No Sora', id: 'album' },
    artists: [{ id: 'artist', name: 'Kaze No Oto' }], duration_ms: other.dt }
  assert.equal(select(other, [target])?.identityEvidence, 'kana-lead-track')
  for (const title of ['はじめのいっぽっ', 'はじめのいっぽ。', 'はじめの一歩', 'はじめのいっぽー']) {
    assert.equal(select(song(102, title, 'このきち', lead.dt), [albumTrack]), null)
  }
  for (const patch of [{ no: 2 }, { name: 'はじめのいぽ' }, { ar: [{ name: 'このきじ' }] },
    { ar: [...source.ar, { name: 'Guest' }] }, { al: { name: 'Other' } }]) {
    assert.equal(select({ ...source, ...patch }, [albumTrack]), null)
  }
  for (const patch of [{ duration_ms: lead.dt + 1 }, { is_playable: undefined }, { is_playable: false },
    { external_ids: {} }, { track_number: 2 }, { disc_number: 2 }, { album: { name: 'Other', id: 'other' } },
    { artists: [...albumTrack.artists, { name: 'Guest' }] }, { name: 'Hajimenoippo - Acoustic ver.' },
    { name: 'Hajimenoipo', album: { ...albumTrack.album, name: 'Hajimenoipo' } }]) {
    assert.equal(select(source, [{ ...albumTrack, ...patch }]), null, JSON.stringify(patch))
  }
})
