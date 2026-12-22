import test from 'node:test'
import assert from 'node:assert/strict'
import { findTrackMatch, pickBestMatch, pickAlternateVersion } from '../src/matcher.js'

// Public recording metadata only. Controlled responses do not assert market availability.
const rows = [
  ['アンビバレンス', ['すりぃ','相沢'], ['THREEE','Aizawa'],176100,176100,undefined,2053586973],
  ['SUN DAY',['平井 大'],['HIRAIDAI'],232549,232549,'THE GIFT'],
  ['Монополия',['монеточка'],['Monetochka'],217607,217607,'Молитвы. Анекдоты. Тосты.'],
  ['ベルガモット',['友成空'],['TOMONARI SORA\t'],196900,196900],
  ['深呼吸',['ハナレグミ'],['Hanare Gumi'],214826,214826],
  ['雨の中の噴水',['須藤薫'],['Kaoru Sudo'],252000,253640,'DROPS'],
  ['Cult.',['なとり'],['natori'],268260,268203],
]
const credits = values => values.map(name=>({ name }))
for (const [name,src,dst,dt,duration_ms,album = name,id] of rows) {
  test('verified multilingual credit excludes an unrelated artist for '+name, async () => {
    const source = { id, name, ar:credits(src), al:{name:album}, dt }
    const track = { id:'test', name, artists:credits(dst), album:source.al, duration_ms, is_playable:true }
    const wrong = { ...track, id:'other', artists:credits([...dst.slice(0,-1),'Another artist']) }
    assert.equal(pickBestMatch(source, [wrong]) || pickAlternateVersion(source, [wrong]), null)
    const d = {}
    assert.equal((await findTrackMatch(source, async()=>[wrong,track], d, {allowAlternateVersions:true}))?.candidate.id, track.id)
    assert.equal(d.identityReviewRequired,false)
    assert.equal(pickBestMatch(source,[{ ...track, is_playable:false }]),null)
  })
}

test('CJK spaces do not remove a known credit guard or turn a soloist into a duet', () => {
  const track = { id: 't', name: 'SUN DAY', artists: credits(['HIRAIDAI']), album: { name: 'THE GIFT' }, duration_ms: 232549 }
  const song = { name: track.name, ar: credits(['平 井　大']), dt: track.duration_ms, al: track.album }
  assert.equal(pickBestMatch(song, [track])?.primaryMatch, true)
  assert.equal(pickBestMatch(song, [{...track, artists: credits(['Different Artist'])}]), null)
  const duet = { id: 2053586973, name: 'アンビバレンス', ar: credits(['すりぃ', '相沢']), dt: 176100, al: { name: 'アンビバレンス' } }
  const solo = { ...track, name: duet.name, artists: credits(['THREEE']), album: duet.al, duration_ms: duet.dt }
  assert.equal(pickBestMatch(duet, [solo]) || pickAlternateVersion(duet, [solo]), null)
})
