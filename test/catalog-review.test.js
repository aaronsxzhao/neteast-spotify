import test from 'node:test'
import assert from 'node:assert/strict'
import { remainingReviewRequests, runCatalogReview, reviewJobKey } from '../src/catalog-review.js'

test('a follow-up review can only spend the remaining request allowance', () => {
  assert.equal(remainingReviewRequests(), 50)
  assert.equal(remainingReviewRequests(35), 15)
  assert.equal(remainingReviewRequests(49), 1)
  for (const count of [-1, 1.5, '1', null, NaN, Infinity, 50, 51]) {
    assert.throws(() => remainingReviewRequests(count), RangeError)
  }
})

test('only valid recording codes and actual disc and track positions survive a review', async () => {
  const c = client()
  const request = c.request.bind(c)
  c.request = async path => path.startsWith('/albums/') ? {
    id: 'a'.repeat(22), name: 'Album', tracks: { items: [
      { id: 'a', name: 'A', external_ids: { isrc: 'jpab12345678', private: 'do not save' }, disc_number: 2, track_number: 11 },
      { id: 'b', name: 'B', external_ids: { isrc: 'invalid' }, disc_number: 0, track_number: '12' },
    ] },
  } : request(path)
  const review = await runCatalogReview(c, { accountId, playlistId, jobs: [{ type: 'album', id: 'a'.repeat(22) }] })
  const [first, second] = Object.values(review.results)[0].tracks
  assert.deepEqual(first.external_ids, { isrc: 'JPAB12345678' })
  assert.deepEqual([first.disc_number, first.track_number], [2, 11])
  assert.deepEqual([second.external_ids, second.disc_number, second.track_number], [undefined, undefined, undefined])
  assert.equal(first.is_playable, undefined)
})
const accountId='aaron',playlistId='p'.repeat(22)
const jobs=[{type:'track',id:'a'.repeat(22)},{type:'track',id:'b'.repeat(22)}]
function client(wrong=false){const calls=[];let fail=true;return {calls,setFail(v){fail=v},async request(path){calls.push(path);if(path==='/me')return {id:wrong?'other':accountId};if(path.startsWith('/playlists/'))return {id:playlistId,owner:{id:accountId},name:'NetEase Daily',items:{total:22}};if(path.endsWith(jobs[1].id)&&fail)throw Object.assign(Error('private'),{pauseReason:'provider-cooldown',retryAt:1000,status:429});return {id:path.split('/').at(-1),name:'Song',is_playable:true,privateToken:'never save',artists:[]}}}}
test('review resumes completed jobs, verifies account each time and preserves pause',async()=>{const c=client(),progress={};let saves=0;const args={accountId,playlistId,jobs,progress,save:async()=>saves++};await assert.rejects(runCatalogReview(c,args),{status:429});assert.equal(Object.keys(progress.results).length,1);assert.equal(progress.blocked.retryAt,1000);assert.doesNotMatch(JSON.stringify(progress),/private|never save/);c.setFail(false);await runCatalogReview(c,args);assert.equal(c.calls.filter(x=>x.endsWith(jobs[0].id)).length,1);assert.equal(c.calls.filter(x=>x==='/me').length,2);assert.equal(progress.requestPlanComplete,true);assert.ok(saves>=3)})
test('wrong account and malformed destinations cannot reach catalog',async()=>{const c=client(true);await assert.rejects(runCatalogReview(c,{accountId,playlistId,jobs}),/Wrong/);assert.deepEqual(c.calls,['/me']);assert.throws(()=>reviewJobKey({type:'album',id:'https://evil.example'}));assert.throws(()=>reviewJobKey({type:'write',id:'a'.repeat(22)}))})
test('restricted album evidence is never represented as playable',async()=>{
 const progress={};const c=client();c.setFail(false);const original=c.request.bind(c)
 c.request=async path=>path.startsWith('/albums/')?{id:'a'.repeat(22),name:'Album',tracks:{items:[{id:'restricted',name:'Song',is_playable:true,restrictions:{reason:'market'},artists:[]}]}}:original(path)
 await runCatalogReview(c,{accountId,playlistId,progress,jobs:[{type:'album',id:'a'.repeat(22)}]})
 assert.equal(Object.values(progress.results)[0].tracks[0].is_playable,false)
 assert.equal(progress.blocked,undefined)
})

test('review requires an expected owner and never checkpoints a malformed page as an empty album', async () => {
  const c = client(), progress = {}
  await assert.rejects(runCatalogReview(c, { playlistId, jobs }), /account/)
  assert.deepEqual(c.calls, [])
  const request = c.request.bind(c)
  c.request = async path => path.startsWith('/albums/') ? {} : request(path)
  await assert.rejects(runCatalogReview(c, { accountId, playlistId, progress,
    jobs: [{ type: 'album', id: 'a'.repeat(22) }] }), /Invalid album/)
  assert.equal(progress.requestPlanComplete, false)
  assert.deepEqual(progress.results, {})
  const a = { type: 'search', id: 'optional-label', query: 'alpha' }
  assert.notEqual(reviewJobKey(a), reviewJobKey({ ...a, query: 'beta' }))
})

test('album continuations must follow a saved page and never follow external URLs', async () => {
  const c = client(), original = c.request, progress = {}, id = 'A'.repeat(22)
  c.request = async path => {
    if (path === '/albums/' + id) return { id, name: 'LP', tracks: {
      items: [{ id: 'one', name: 'Intro' }], next: 'https://other.example/' } }
    if (path === '/albums/' + id + '/tracks?limit=50&offset=1') return { offset: 1, items: [{ id: 'two', name: 'Song' }] }
    return original(path)
  }
  const run = (...offsets) => runCatalogReview(c, { accountId, playlistId, progress, jobs: offsets.map(offset => ({ type: 'album', id, offset })) })
  await run(undefined)
  assert.deepEqual(progress.albumPagesPending, [id])
  await assert.rejects(run(2), /Unexpected album/)
  await run(undefined, 1)
  assert.deepEqual(progress.albumPagesPending, [])
  assert.equal(Object.values(progress.results)[1].tracks[0].album.name, 'LP')
})

test('an ordered playlist read verifies every item, including the second half of a split', async () => {
  const c = client(), original = c.request, progress = {}, expectedIds = jobs.map(j => j.id)
  c.request = async path => {
    if (path.includes('/items?')) return { total: 2, offset: 0, items: [{ item: {id: jobs[0].id} }, { track: {id: jobs[1].id} }] }
    if (path.startsWith('/playlists/')) return { ...await original(path), items: { total: 2 } }
    return original(path)
  }
  const run = ids => runCatalogReview(c, { accountId, playlistId, progress, jobs: [], expectedIds: ids })
  await run(expectedIds)
  assert.equal(progress.readback.exact, true)
  await assert.rejects(run([...expectedIds].reverse()), /mismatch/)
  assert.equal(progress.readback.exact, false)
  assert.equal(progress.requestPlanComplete, false)
})
