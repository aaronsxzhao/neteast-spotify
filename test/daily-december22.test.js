import test from 'node:test'
import assert from 'node:assert/strict'
import {
  albumSearchQueries, findTrackMatch, songAlbumNames, songSearchQueries, songTitles,
} from '../src/matcher.js'

const single = (name, artist, dt) => ({ name, ar: [{ name: artist }], al: { name }, dt })
const note = '剧场版动画《数码宝贝02:The Beginning》成熟期进化曲'
const film = { ...single('brave heart-THE BEGINNING Ver.-', '宮﨑歩', 258173), tns: [note] }
const beat = single('[Free]"Your Body"-2000s x Drake Type Beat', 'MORROW', 174222)

// Synthetic search responses test retrieval and rejection, not live availability.
function response(song, name = song.name, artist = song.ar[0].name) {
  return { id: 'mock', name, artists: [{ name: artist }], album: { name }, duration_ms: song.dt, is_playable: true }
}
async function probe(song, query, candidates, maxQueries = 2) {
  const calls = []
  const hit = await findTrackMatch(song, async q => {
    calls.push(q)
    return q === query ? candidates : []
  }, {}, { allowAlternateVersions: true, maxQueries })
  assert.ok(calls.length <= maxQueries)
  return hit?.candidate.id
}

test('animation usage captions are excluded from aliases, including album traversal and the second pass', async () => {
  const series = 'TV动画《数码宝贝大冒险》进化曲专辑'
  const song = { ...film, al: { ...film.al, tns: [series, '勇敢的心'] }, alia: ['勇敢的心'] }
  assert.deepEqual(songTitles(song), [film.name, '勇敢的心'])
  assert.deepEqual(songAlbumNames(song), [film.name, '勇敢的心'])
  const queries = [...songSearchQueries(song), ...albumSearchQueries(song)]
  await findTrackMatch(song, async q => { queries.push(q); return [] }, {}, { allowAlternateVersions: true })
  assert.ok(queries.every(q => !q.includes('进化曲')))
  const literal = { ...single(note, 'Test', 120000), tns: ['进化曲', '动画《新世界》'] }
  assert.deepEqual(songTitles(literal), [note, '进化曲', '动画《新世界》'])
  assert.deepEqual(songAlbumNames(literal), [note])
})

test('a closing edition dash yields one early artist-qualified hint without authorizing the stem', async () => {
  const q = 'track:"brave heart" artist:"宮﨑歩"'
  assert.equal(songSearchQueries(film)[0], 'track:"brave heart-THE BEGINNING Ver.-" artist:"宮﨑歩"')
  assert.equal(await probe(film, q, [response(film)]), 'mock')
  assert.equal(await probe(film, q, [response(film)], 1), undefined)
  const foreign = response(film, film.name, 'KAZ')
  assert.equal(await probe(film, q, [foreign]), undefined)
  assert.equal(await probe(film, q, [{ ...foreign, album: {} }]), undefined)
  assert.equal(await probe(film, q, [
    response(film, 'brave heart'), response(film, 'ZERO -The Beginning-'),
    response(film, film.name + ' (off vocal)'),
  ].map((t, i) => ({ ...t, id: String(i) }))), undefined)
  assert.ok(!songSearchQueries({ ...film, name: 'brave heart-THE BEGINNING-' }).includes(q))
})

test('a translated primary credit still validates a self-titled edition', async () => {
  const song = single('Sunrise-Extended Ver.-', '歌手', 220000)
  song.ar[0].alia = ['The Singer']
  assert.equal(await probe(song, 'track:"Sunrise" artist:"歌手"', [response(song, song.name, 'The Singer')]), 'mock')
})

test('quoted Type Beat titles can search without the free tag, retaining style and artist', async () => {
  // Three related MORROW releases omit the bracketed prefix on Spotify.
  for (const [title, style] of [['梦幻岛', 'Dream Guitar'], ['离别', 'Juice WRLD'], ['暴雨', 'Juice WRLD']]) {
    const song = single(`[Free]"${title}"-${style} Type Beat`, 'MORROW', 180000)
    assert.equal(songSearchQueries(song)[1], `track:"${title} ${style} Type Beat" artist:"MORROW"`)
  }
  const q = 'track:"Your Body 2000s x Drake Type Beat" artist:"MORROW"'
  const title = '"Your Body"-2000s x Drake Type Beat'
  assert.deepEqual(songTitles(beat), [beat.name])
  assert.equal(await probe(beat, q, [response(beat, title)]), 'mock')
  assert.equal(await probe(beat, q, [response(beat, title, 'Elias Morrowen')]), undefined)
  assert.equal(await probe(beat, q, [response(beat, '"Your Body"-Juice WRLD Type Beat')]), undefined)
  for (const name of ['Free Your Body', '[Free]"Your Body"-2000s x Drake', '[Free] Your Body - Dance Type Beat']) {
    assert.ok(songSearchQueries(single(name, 'MORROW', 174222)).filter(q => q.includes('Your Body')).every(q => q.includes('Free')))
  }
})

test('stagnant recovery spends at most one combined filter on punctuation of the same single', async () => {
  for (const song of [film, beat]) for (const empty of [true, false]) {
    const queries = []
    await findTrackMatch(song, async q => {
      queries.push(q)
      return empty ? [] : [response(song, 'Different recording', 'Someone else')]
    }, {}, { allowAlternateVersions: true })
    assert.equal(queries.filter(q => q.includes('" album:"')).length, 1)
    assert.ok(queries.length <= (empty ? 12 : 9))
  }
})
