import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { feedback, mergeReport, reviewQueue } from '../scripts/review-engine.js'
import { atomicWrite, readJson, exclusive, updateLedger, reviewBudget } from '../scripts/review-storage.js'
import { replay, tracksFor } from '../scripts/review-replay.js'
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
  assert.equal(reviewQueue(ledger, date).open, 0)
  assert.equal(reviewQueue(ledger, date).waiting, 1)
})

test('workspace comparison preserves existing edits and reports an unexpected branch or status change', async () => {
  const { changes } = await import('../scripts/review-workspace.js')
  const current = { branch: 'main', branches: ['main'], files: [' M local'] }
  const result = changes(current, { ...current, branches: ['main', 'other'], files: ['M  local', '?? extra'] })
  assert.deepEqual(result.addedBranches, ['other'])
  assert.deepEqual(result.changed, ['M  local', '?? extra'])
  assert.deepEqual(result.missing, [' M local'])
})

const tomorrow = '2026-12-23'
const unresolved = { date, sourceId: 8, verdict: 'unresolved', evidence: 'unrelated cover', next: 'new edition' }
const plausible = { id: candidateId, primaryMatch: true, difference: 900, title: 1, playable: false }
function report(ledger, day, patch = {}) {
  const song = { id: 8, name: 'Winter', artists: ['Singer'], album: 'Record', titles: ['Winter', '冬'],
    durationMs: 175000, diagnostics: { candidates: [plausible] }, ...patch }
  const run = { date: day, finishedAt: day + 'T02:00:00Z', ok: true, playlistId: 'p', sourceCount: 2, matchedCount: 1,
    matches: [{ source: { id: 1 }, spotify: { id: 'one' } }], unmatched: [song] }
  return mergeReport(ledger, { playlistId: 'p', lastSuccessfulRun: run }, day)
}

test('reviewed misses remain searchable but do not regrow the queue, dates, reports or notes', () => {
  const ledger = { entries: [] }
  report(ledger, date)
  assert.equal(reviewQueue(ledger, date).open, 1)
  feedback(ledger, unresolved)
  const snapshot = structuredClone(ledger.entries[0])
  report(ledger, tomorrow, { titles: ['冬', 'WINTER'], diagnostics: { candidates: [
    { id: 'noise', primaryMatch: false, title: 0.3 }, { ...plausible, score: 0.91 }] } })
  feedback(ledger, { ...unresolved, date: tomorrow })
  assert.deepEqual(ledger.entries, [{ ...snapshot, lastMissDate: tomorrow }])
  const queue = reviewQueue(ledger, tomorrow)
  assert.equal(queue.open, 0)
  assert.equal(queue.waiting, 1)
  assert.equal(queue.repeatedToday, 1)
  assert.deepEqual(Object.values(queue.groups).flat(), [])
  assert.deepEqual(ledger.receipts[tomorrow][0].missed, [8])
  assert.deepEqual(ledger.receipts[tomorrow][0].imported, [1])
  feedback(ledger, { ...unresolved, date: tomorrow, evidence: 'no official counterpart' })
  assert.equal(ledger.entries[0].reviewHistory.length, 1)
  assert.equal(ledger.entries[0].waitingForEvidence.evidence, 'no official counterpart')
})

test('only material changes or a new credible lead reopen a miss once and preserve previous evidence', () => {
  for (const patch of [{ artists: ['New Singer'] }, { titles: ['Winter', '冬', 'Hiver'] },
    { album: 'Reissue' }, { durationMs: 174900 }, { name: 'Winter II' },
    { diagnostics: { candidates: [{ ...plausible, playable: true }] } },
    { diagnostics: { candidates: [{ ...plausible, id: 'Y'.repeat(22) }] } }]) {
    const ledger = { entries: [] }
    report(ledger, date)
    feedback(ledger, unresolved)
    report(ledger, tomorrow, patch)
    report(ledger, tomorrow, patch)
    assert.deepEqual(reviewQueue(ledger, tomorrow).groups.today, [8])
    assert.equal(reviewQueue(ledger, tomorrow).waiting, 0)
    assert.equal(ledger.entries.length, 1)
    assert.equal(ledger.entries[0].missReports.length, 2)
    assert.equal(ledger.entries[0].reviewHistory[0].evidence, unresolved.evidence)
    feedback(ledger, { ...unresolved, date: tomorrow })
    assert.equal(reviewQueue(ledger, tomorrow).open, 0)
  }
})

test('directly checked restricted pressings stay quiet until new evidence or playback returns', () => {
  for (const historical of [false, true]) {
    const ledger = { entries: [] }
    report(ledger, date, { diagnostics: { candidates: [] } })
    const row = ledger.entries[0]
    if (historical) row.historyReview = { verified: [{ id: candidateId, available: false }] }
    feedback(ledger, historical ? unresolved : { ...unresolved, verdict: 'restricted', candidateId })
    const snapshot = structuredClone(row)
    report(ledger, tomorrow)
    assert.deepEqual(row, { ...snapshot, lastMissDate: tomorrow })
    assert.equal(reviewQueue(ledger, tomorrow).repeatedToday, 1)
    for (const candidate of [{ ...plausible, playable: true }, { ...plausible, id: 'Z'.repeat(22) }]) {
      const copy = structuredClone(ledger)
      report(copy, '2026-12-24', { diagnostics: { candidates: [plausible, candidate] } })
      assert.deepEqual(reviewQueue(copy, '2026-12-24').groups.today, [8])
    }
  }
})

test('a reviewed restriction is not an identity alert, listener corrections and new evidence take priority', () => {
  for (const verdict of ['lead', 'wrong-track', 'wrong-artist']) {
    const ledger = { entries: [] }
    report(ledger, date)
    const decision = { ...unresolved, candidateId, verdict: 'restricted', evidence: 'market' }
    feedback(ledger, decision)
    feedback(ledger, { ...decision, date: tomorrow })
    assert.equal(Object.values(ledger.identityReviews)[0].decisions.length, 1)
    assert.deepEqual(reviewQueue(ledger, date).flags, [])
    assert.equal(reviewQueue(ledger, date).open, 0)
    feedback(ledger, { ...decision, date: tomorrow, verdict, evidence: 'listener' })
    const queue = reviewQueue(ledger, tomorrow)
    assert.deepEqual(queue.flags, [[8, candidateId, verdict]])
    assert.deepEqual(queue.groups.actionable, [8])
    assert.throws(() => feedback(ledger, decision), /Stale/)
  }
})

test('a market restriction closes only on a verified write of that exact track', () => {
  for (const [id, flagged, confirmed] of [[candidateId, false, true], [candidateId, true, false], ['other', false, false]]) {
    const ledger = { entries: [] }
    report(ledger, date)
    feedback(ledger, { ...unresolved, candidateId, verdict: 'restricted' })
    const run = { date: tomorrow, ok: true, playlistId: 'p', sourceCount: 1, matchedCount: 1, unmatched: [],
      matches: [{ source: { id: 8 }, spotify: { id }, searchDiagnostics: { identityReviewRequired: flagged } }] }
    mergeReport(ledger, { playlistId: 'p', lastSuccessfulRun: run }, tomorrow)
    assert.equal(ledger.entries[0].status === 'imported-confirmed', confirmed)
    assert.equal(reviewQueue(ledger, tomorrow).waiting, confirmed ? 0 : 1)
    assert.equal(reviewQueue(ledger, tomorrow).flags.length, flagged ? 1 : 0)
  }
})

test('a checked lead stays out of alerts across repeated misses without muting listener corrections', () => {
  const ledger = { entries: [] }
  report(ledger, date)
  const lead = { ...unresolved, candidateId, verdict: 'lead', evidence: 'playlist mention' }
  feedback(ledger, lead)
  feedback(ledger, unresolved)
  feedback(ledger, { ...lead, date: tomorrow })
  report(ledger, tomorrow)
  assert.deepEqual(reviewQueue(ledger, tomorrow).flags, [])
  assert.equal(reviewQueue(ledger, tomorrow).open, 0)
  feedback(ledger, { ...lead, verdict: 'wrong-track', date: tomorrow })
  assert.equal(reviewQueue(ledger, tomorrow).flags.length, 1)
})

test('a verified offline selection closes only the exact miss receipt, without creating an import', () => {
  const ledger = { entries: [] }
  report(ledger, date)
  const receipt = structuredClone(ledger.receipts)
  const note = { date, sourceId: 8, candidateId, verdict: 'verified-identity', offlineRecovery: true, evidence: 'label release' }
  const track = { id: candidateId, name: 'Winter', artists: [{ name: 'Singer' }], album: { name: 'Record' },
    duration_ms: 175000, is_playable: true, checkedAt: date + 'T03:00:00Z' }
  const context = patch => ({ date, tracks: new Map([[candidateId, { ...track, ...patch }]]) })
  for (const patch of [{ is_playable: undefined }, { is_playable: false }, { name: 'Summer' }, { artists: [{ name: 'Other' }] },
    { checkedAt: '2026-12-21T00:00:00Z' }, { checkedAt: date + 'T01:00:00Z' }, { restrictions: { reason: 'market' } }]) {
    assert.throws(() => feedback(structuredClone(ledger), note, context(patch)))
  }
  assert.throws(() => feedback(structuredClone(ledger), note))
  assert.throws(() => feedback(structuredClone(ledger), { ...note, verdict: 'lead' }, context()))
  feedback(ledger, note, context())
  feedback(ledger, note, context())
  assert.deepEqual(ledger.receipts, receipt)
  assert.equal(reviewQueue(ledger, date).open, 0)
  assert.equal(reviewQueue(ledger, date).waiting, 0)
  assert.deepEqual(ledger.entries[0].verifiedCandidateIds, [candidateId])
  const correction = structuredClone(ledger)
  feedback(correction, { ...note, offlineRecovery: false, verdict: 'wrong-artist' })
  assert.equal(reviewQueue(correction, date).open, 1)
  report(ledger, tomorrow)
  assert.equal(reviewQueue(ledger, tomorrow).open, 1)
  assert.deepEqual(reviewQueue(ledger, '2026-12-24').groups.actionable, [8])
  assert.throws(() => feedback(ledger, note, context()))
})

test('only a fresh, explicitly reviewed alternate can close an alternate miss', async () => {
  const ledger = { entries: [] }
  report(ledger, date)
  const snapshot = structuredClone(ledger.receipts)
  const note = { date, sourceId: 8, candidateId, verdict: 'alternate-version', evidence: 'same performer, live release' }
  const track = { id: candidateId, name: 'Winter', artists: [{ name: 'Singer' }], album: { name: 'Live' },
    duration_ms: 181000, is_playable: true, checkedAt: date + 'T03:00:00Z' }
  const context = patch => ({ date, tracks: new Map([[candidateId, { ...track, ...patch }]]) })
  feedback(ledger, note)
  assert.equal(reviewQueue(ledger, date).flags.length, 1)
  assert.equal(reviewQueue(ledger, date).open, 1)
  const recovery = { ...note, offlineRecovery: true }
  for (const patch of [{ album: { name: 'Record' } }, { is_playable: false }, { name: 'Winter (Instrumental)' },
    { artists: [{ name: 'Someone else' }] }, { checkedAt: date + 'T01:59:00Z' }]) {
    assert.throws(() => feedback(structuredClone(ledger), recovery, context(patch)))
  }
  assert.throws(() => feedback(structuredClone(ledger), { ...recovery, verdict: 'verified-identity' }, context()))
  feedback(ledger, recovery, context())
  feedback(ledger, recovery, context())
  assert.equal(Object.values(ledger.identityReviews)[0].decisions.length, 2)
  assert.equal(reviewQueue(ledger, date).flags.length, 0)
  assert.equal(reviewQueue(ledger, date).open, 0)
  assert.deepEqual(ledger.receipts, snapshot)
  assert.equal((await replay(ledger, null, {}, context().tracks)).historical, 1)
  assert.equal((await replay(ledger, null, {}, context({ album: { name: 'Record' } }).tracks)).failures.length, 1)
  report(ledger, tomorrow)
  assert.equal(reviewQueue(ledger, tomorrow).open, 1)
  feedback(ledger, { ...note, date: tomorrow, verdict: 'wrong-track' })
  assert.equal(reviewQueue(ledger, tomorrow).flags.length, 1)
  assert.equal(ledger.entries[0].recoveryAlternate, undefined)
})
