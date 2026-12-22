import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { feedback, mergeReport, reviewQueue } from '../scripts/review-engine.js'
import { atomicWrite, readJson, exclusive, updateLedger, reviewBudget } from '../scripts/review-storage.js'
import { tracksFor } from '../scripts/review-replay.js'
import { RequestSafety } from '../src/request-safety.js'

const date = '2026-12-22', candidateId = 'X'.repeat(22)
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'private-review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'review-backlog.json')
  atomicWrite(file, { dailyReview: { date, reviewRequests: 48 }, entries: [{ sourceId: 8, nextAction: 'preserve' }] })
  return { dir, file }
}

test('the ledger keeps history and corrections, never converts a decision to an import', t => {
  const { file } = fixture(t)
  const ledger = readJson(file)
  const song = { id: 8, name: 'A', artists: ['X'] }
  const run = { date, ok: true, playlistId: 'p', matchedCount: 1, sourceCount: 3, unmatched: [song, { ...song, id: 9 }],
    matches: [{ source: { ...song, id: 7 }, spotify: { id: candidateId }, searchDiagnostics: { identityReviewRequired: true } }] }
  const sync = { playlistId: 'p', lastSuccessfulRun: run }
  assert.equal(mergeReport(ledger, sync, '2026-12-21'), null)
  mergeReport(ledger, sync, date)
  const note = { sourceId: 7, candidateId, date, verdict: 'wrong-artist', evidence: 'confirmed by listener' }
  feedback(ledger, note)
  feedback(ledger, note)
  mergeReport(ledger, sync, date)
  assert.equal(ledger.entries.length, 2)
  assert.equal(ledger.entries[0].nextAction, 'preserve')
  assert.equal(ledger.entries[0].missReports.length, 1)
  const queue = reviewQueue(ledger, date)
  assert.deepEqual(queue.groups.today, [8, 9])
  assert.equal(queue.flags[0][2], 'wrong-artist')
  assert.throws(() => feedback(ledger, { ...note, evidence: '' }))
  assert.throws(() => feedback(ledger, { ...note, sourceId: 321 }))
  feedback(ledger, { ...note, verdict: 'verified-identity', evidence: 'label credits' })
  assert.equal(reviewQueue(ledger, date).flags.length, 0)
  assert.equal(Object.values(ledger.identityReviews)[0].decisions.length, 2)
  assert.deepEqual(ledger.receipts[date][0].imported, [7])
})

test('private writes are serialized, preserve backups and fail on concurrent changes', async t => {
  const { dir, file } = fixture(t)
  await exclusive(dir, async () => {
    await assert.rejects(exclusive(dir, () => {}), { code: 'EEXIST' })
    updateLedger(file, b => { b.comment = 'first' })
    assert.equal(readJson(file + '.bak').comment, undefined)
    assert.throws(() => updateLedger(file, b => { b.comment = 'second'; atomicWrite(file, { concurrent: true }) }))
    assert.equal(readJson(file).concurrent, true)
  })
})

test('review HTTP allowance counts retries and survives a fresh process and local midnight', async t => {
  const { dir } = fixture(t)
  let clock = new Date(date + 'T12:00:00Z')
  const budget = reviewBudget(dir, 0, () => clock)
  let hits = 0, time = clock.getTime()
  const store = { state: { spotify: {} }, update(fn) { fn(this.state) } }
  const safety = new RequestSafety(store, { reserveRequest: budget.reserve, now: () => time, sleep: async ms => { time += ms } })
  const send = () => new Response('', { status: ++hits === 1 ? 502 : 200 })
  await safety.fetch(send, 'https://example.org/')
  assert.equal(hits, 2)
  await assert.rejects(safety.fetch(send, 'https://example.org/'), { pauseReason: 'review-budget' })
  assert.equal(hits, 2)
  assert.equal(reviewBudget(dir, 1, () => clock).count, 50)
  clock = new Date(date + 'T16:01:00Z')
  assert.throws(() => budget.reserve(), /date changed/)
  assert.equal(reviewBudget(dir, 0, () => clock).count, 0)
})

test('latest market result wins and foreign playlists are ignored', t => {
  const { dir } = fixture(t)
  for (const [i, playlistId, is_playable] of [[1,'p',true],[2,'p',false],[3,'other',true]]) {
    atomicWrite(join(dir, 'test' + i + '.json'), { playlistId, accountId: 'a',
      results: { job: { checkedAt: String(i), tracks: [{ id: 'X', is_playable }] } } })
  }
  assert.equal(tracksFor('a', 'p', [dir]).get('X').is_playable, false)
  assert.equal(tracksFor('other', 'p', [dir]).size, 0)
})

test('missing candidate records a next action without inventing a Spotify ID or rewriting a prior conclusion', () => {
  const ledger = { entries: [{ sourceId: 6, status: 'unexamined', nextAction: { type: 'search' } }] }
  const decision = { sourceId: 6, date, verdict: 'unresolved', evidence: 'no matching credit', next: 'verify album artwork credits' }
  assert.throws(() => feedback(ledger, { ...decision, next: '' }))
  feedback(ledger, decision)
  feedback(ledger, decision)
  const row = ledger.entries[0]
  assert.equal(row.reviewHistory.length, 1)
  assert.equal(row.reviewHistory[0].previousAction.type, 'search')
  assert.equal(row.status, 'searched-no-confirmed-recording')
  assert.equal(reviewQueue(ledger, date).open, 1)
})

test('workspace comparison preserves existing edits and reports an unexpected branch or status change', async () => {
  const { changes } = await import('../scripts/review-workspace.js')
  const current = { branch: 'main', branches: ['main'], files: [' M local'] }
  const result = changes(current, { ...current, branches: ['main', 'other'], files: ['M  local', '?? extra'] })
  assert.deepEqual(result.addedBranches, ['other'])
  assert.deepEqual(result.changed, ['M  local', '?? extra'])
  assert.deepEqual(result.missing, [' M local'])
})
