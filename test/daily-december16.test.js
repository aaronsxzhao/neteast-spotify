import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, pickAlternateVersion, pickBestMatch } from '../src/matcher.js'

const credits = (...names) => names.map(name => ({ name }))
const choose = (song, pool) => pickBestMatch(song, pool) || pickAlternateVersion(song, pool)
const single = { id: 491857, name: '幸せな結末', ar: credits('大瀧詠一'),
  al: { name: '幸せな結末' }, dt: 276921, tns: ['幸福的结局'] }
const original = { id: '5osxC77ZVAIXIE5Q3DMUuu', name: '幸せな結末', artists: credits('大滝詠一'),
  album: { name: '幸せな結末' }, duration_ms: 276866, is_playable: true }

test('one corroborated Japanese glyph change resolves the original in the first search', async () => {
  const remaster = { ...original, id: '230o9anxmclXSaH6c2CbmW', name: '幸せな結末 - 2023 Remaster',
    album: { name: '幸せな結末 (2023 Remaster)' }, duration_ms: 277186 }
  const karaoke = { ...remaster, id: '3mJjAYzc0rmCPH8HkP8dsk', name: '幸せな結末 (カラオケ) - 2023 Remaster' }
  const match = await findTrackMatch(single, async query => {
    assert.equal(query, 'track:"幸せな結末" artist:"大瀧詠一"')
    return [karaoke, remaster, original]
  }, {}, { allowAlternateVersions: true })
  assert.equal(match?.candidate.id, original.id)
  assert.equal(match.identityEvidence, 'corroborated-japanese-glyph')
  assert.equal(match.searchDiagnostics.catalogQueryCount, 1)
  assert.equal(choose(single, [karaoke, remaster]), null)
})

test('old and modern forms work in both directions only with independent recording evidence', () => {
  const song = { name: '星の旅', ar: credits('沢田研二'), al: { name: '夜空' }, dt: 200000 }
  const target = { id: 'synthetic', name: song.name, artists: credits('澤田研二'),
    album: song.al, duration_ms: 200250, is_playable: true }
  assert.equal(pickBestMatch(song, [target])?.identityEvidence, 'corroborated-japanese-glyph')
  for (const change of [
    { duration_ms: 200251 }, { name: '星の旅 - Live' }, { album: { name: '夜空 - Deluxe' } },
    { is_playable: false }, { is_playable: undefined }, { restrictions: { reason: 'market' } },
    { artists: credits('澤田研一') }, { artists: credits('澤田研二', 'Guest') },
  ]) assert.equal(choose(song, [{ ...target, ...change }]), null)
  assert.equal(choose({ ...song, ar: credits('沢田研二', 'Guest') }, [target]), null)
  assert.equal(choose({ ...song, ar: credits('滝沢秀明') }, [{ ...target, artists: credits('瀧澤秀明') }]), null)
  assert.equal(choose({ ...song, ar: credits('滝沢') }, [{ ...target, artists: credits('滝澤') }]), null)
  assert.equal(choose({ ...song, name: 'Star' }, [{ ...target, name: 'Star' }]), null)
  assert.equal(choose(single, [{ ...original, artists: credits('大滝詠二') }]), null)
})

test('a solo source cannot borrow a composer-first credit on an unrelated performer album', async () => {
  const source = { id: 26389381, name: '真夏の果実', ar: credits('桑田佳祐'),
    al: { name: 'オリジナル' }, dt: 281133 }
  const arrangement = { id: '2MrAO8klwPhuSsbhdpNgst', name: source.name, artists: credits('Keisuke Kuwata', '小原孝'),
    album: { name: '弾き語りフォーユーPresents～アルハンブラの想い出' }, duration_ms: 187720, is_playable: true }
  assert.equal(choose(source, [arrangement]), null)
  const diagnostics = {}
  assert.equal(await findTrackMatch(source, async () => [arrangement], diagnostics, { allowAlternateVersions: true }), null)
  assert.ok(diagnostics.candidates[0].rejectionReasons.includes('unconfirmed-performer'))
  assert.equal(diagnostics.identityReviewRequired, true)
  const solo = { ...arrangement, id: 'solo', artists: credits('Keisuke Kuwata'), name: '真夏の果実 - Live' }
  assert.equal(pickAlternateVersion(source, [arrangement, solo])?.candidate.id, 'solo')
})

test('unmarked extra credits require corroboration but a clear alternate performance remains allowed', () => {
  const song = { name: 'Skyline', ar: credits('Soloist'), al: { name: 'City Lights' }, dt: 240000 }
  const target = { id: 'duo', name: song.name, artists: credits('Soloist', 'Pianist'),
    album: { name: 'Piano Anthology' }, duration_ms: 144000 }
  assert.equal(choose(song, [target]), null)
  assert.ok(pickAlternateVersion(song, [{ ...target, name: 'Skyline - Live' }])?.alternateVersion)
  assert.ok(pickAlternateVersion(song, [{ ...target, album: song.al }])?.alternateVersion)
  assert.ok(pickBestMatch(song, [{ ...target, duration_ms: song.dt }]))
})
