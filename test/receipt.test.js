import test from 'node:test'
import assert from 'node:assert/strict'
import { successfulReceipt, receiptDecision } from '../src/receipt.js'
import { CloudStore, encryptState } from '../src/cloud-state.js'
import { cloudGate } from '../src/cloud-policy.js'

const date = '2026-12-22'
const base = { ok: true, date, playlistId: 'library', ownerId: 'owner', matchedCount: 1, sourceCount: 2,
  playlistItemCount: 2, matches: [{ source: { id: 1 }, spotify: { id: 'one' }, additionalTracks: [{ id: 'two' }] }], unmatched: [{ id: 2 }] }
const state = { ownerId: 'owner', playlistId: 'library', lastSyncedDate: date, lastSuccessfulRun: base }
test('a success marker cannot certify an incomplete, foreign or partial write', () => {
  assert.equal(receiptDecision(state, date), 'already-synced')
  assert.equal(successfulReceipt({ ...state, lastSyncedDate: undefined }, date), base)
  for (const lastSuccessfulRun of [undefined, ...[{ ok: false }, { playlistId: 'other' }, { ownerId: 'other' },
    { matchedCount: 0 }, { unmatched: [] }, { playlistItemCount: 1 }, { matches: [null] }, { unmatched: [{}] }, { matches: [{ ...base.matches[0], source: {} }] }].map(change => ({...base, ...change}))]) {
    const sync = { ...state, lastSuccessfulRun }
    assert.equal(receiptDecision(sync, date), 'receipt-unverified')
    assert.equal(cloudGate({ sync, spotify: {}, settings: { timezone: 'Asia/Shanghai' } },
      { scheduledTrigger: true }, new Date(date+'T01:00:00Z')).reason, 'receipt-unverified')
  }
})

test('display settings preserve receipts and rotated credentials, account changes preserve only safety data', async () => {
  const config = { spotifyClientId: 'client', spotifyRefreshToken: 'initial', neteaseCookie: 'sample', playlistId: 'library' }
  const key = 'af'.repeat(32)
  const store = new CloudStore(config, key, {})
  Object.assign(store.state.sync, state)
  const safety = { requestTimes: [10,20], retryAfterUntil: 3000, retryNotBefore: 4000, pauseReason: 'transient-backoff' }
  Object.assign(store.state.spotify, safety, { refreshToken: 'rotated' })
  const load = async (change, snapshot = store.snapshot()) =>
    new CloudStore({...config, ...change}, key, {load:async()=>encryptState(snapshot, key)}).load({readOnly:true})
  const display = await load({ playlistName: 'new', playlistPublic: true })
  assert.equal(display.spotify.refreshToken, 'rotated')
  assert.deepEqual(successfulReceipt(display.sync), base)
  const legacy = store.snapshot()
  delete legacy.binding
  for (const s of [display, await load({spotifyRefreshToken:'new'}), await load({playlistId:'new'}), await load({timezone:'UTC'}, legacy)]) {
    for (const [k,v] of Object.entries(safety)) assert.deepEqual(s.spotify[k],v)
    if (s !== display) {
      assert.notEqual(s.spotify.refreshToken, 'rotated')
      assert.equal(s.sync.ownerId, undefined)
      assert.equal(s.sync.lastSuccessfulRun, undefined)
    }
  }
})
