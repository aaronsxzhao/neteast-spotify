// Private review queue. Receipt ingestion, independent decisions and replay
// are separate operations. None of them can write to a playlist.
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { successfulReceipt } from '../src/receipt.js'
import { pickAlternateVersion, pickBestMatch } from '../src/matcher.js'
import { dateInTimezone } from '../src/config.js'
import { inspection, timezone } from './review-context.js'
import { readJson, updateLedger, backlogFile, exclusive, records } from './review-storage.js'
import { replay, sourceSong, tracksFor } from './review-replay.js'

const unresolved = e => !/^(imported-confirmed|verified-playable-offline-recovery-tested)$/.test(e.status)
const keyOf = (id, target) => String(id) + '/' + target
const addDate = (dates, day) => [...new Set([...(dates || []), day])].sort()
// A review can be complete even when the track could not be identified.
// Keep its evidence on the source, separate from receipts and import status.
const waiting = e => Boolean(e.waitingForEvidence)
const text = value => String(value || '').normalize('NFKC').trim().toLowerCase()
function release(song) {
  return JSON.stringify([text(song.name), song.ar.map(a => text(a.name)), text(song.al?.name), song.dt])
}
function clues(song) {
  const base = new Set([song.name, song.al?.name, ...song.ar.map(a => a.name)].map(text))
  return [...new Set([...(song.tns || []), ...(song.ar || []).flatMap(a => a.alia || []),
    ...(song.al?.tns || [])].map(text).filter(t => t && !base.has(t)))]
}
function promising(source) {
  return (source?.diagnostics?.candidates || []).filter(t => t.id && (t.eligible ||
    t.primaryMatch && (t.title >= 0.98 || t.difference <= 2500) ||
    t.title >= 0.98 && t.difference <= 2500))
}

export function waitForEvidence(row, { date, evidence, next, verdict = 'unresolved' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !evidence?.trim() || !next?.trim() ||
      !['unresolved', 'restricted'].includes(verdict)) throw Error('Missing conclusion')
  if (date < row.lastEvidenceDate || date < row.lastMissDate) throw Error('Stale observation')
  const last = row.missReports?.at(-1)?.source
  const song = last ? sourceSong(last) : row.source
  const candidates = promising(last)
  row.waitingForEvidence = { date, verdict, evidence, next,
    release: song && release(song), clues: song ? clues(song) : [],
    candidates: candidates.map(t => t.id), playable: candidates.filter(t => t.playable === true).map(t => t.id) }
  row.lastEvidenceDate = date
  row.nextAction = { type: 'wait-for-evidence', details: next, avoidRepeatIdenticalQueries: true }
  if (row.status === 'unexamined') row.status = 'searched-no-confirmed-recording'
}

function hasNewEvidence(row, source, reviews) {
  const previous = row.waitingForEvidence
  const song = sourceSong(source)
  if (previous.release !== release(song) || clues(song).some(c => !previous.clues.includes(c))) return true
  const seen = new Set([...previous.candidates, ...(row.reviewedCandidateIds || []), ...(row.rejectedCandidateIds || [])])
  return promising(source).some(t => {
    // A second pressing can have been checked directly without appearing
    // in the previous search's short list. Only suppress an unchanged denial.
    const restricted = reviews?.[keyOf(row.sourceId, t.id)]?.status === 'restricted'
    if (restricted && t.playable === true) return true
    if (t.playable === false && (restricted ||
      row.historyReview?.verified?.some(v => v.id === t.id && v.available === false))) return false
    return !seen.has(t.id) || (t.playable === true && !previous.playable.includes(t.id))
  })
}

export function recordFlags(ledger, matches, date) {
  const reviews = ledger.identityReviews ||= {}
  for (const { source, spotify, searchDiagnostics, alternateVersion } of matches) {
    if (!searchDiagnostics?.identityReviewRequired) continue
    const key = keyOf(source.id, spotify.id)
    const row = reviews[key] ||= { sourceId: source.id, candidateId: spotify.id, status: 'needs-review',
      source, spotify, alternateVersion: Boolean(alternateVersion), decisions: [] }
    if (['unresolved', 'restricted'].includes(row.status) && row.decisions.at(-1)?.date < date) {
      // A newly written suspect recording is actionable even if the previous
      // *miss* had no lead. Do not suppress it together with repeated misses.
      Object.assign(row, { source, spotify, alternateVersion: Boolean(alternateVersion), status: 'needs-review' })
    }
    if (row.status === 'needs-review') row.dates = addDate(row.dates, date)
  }
}

export function mergeReport(ledger, sync, date) {
  const r = successfulReceipt(sync, date)
  if (!r) return null
  const byId = new Map(ledger.entries.map(e => [String(e.sourceId), e]))
  const imported = r.matches.map(m => m.source.id)
  const missed = r.unmatched.map(s => s.id)
  const days = ledger.receipts ||= {}
  const day = days[date] ||= []
  const snapshot = { imported, missed, finishedAt: r.finishedAt, items: r.matches.flatMap(m =>
    [m.spotify, ...m.additionalTracks || []].map(t => t.id)) }
  if (JSON.stringify(day.at(-1)) === JSON.stringify(snapshot)) return r
  if (day.at(-1)?.finishedAt > r.finishedAt) throw Error('Stale report')
  for (const { source, spotify, searchDiagnostics, additionalTracks } of r.matches) {
    if (searchDiagnostics?.identityReviewRequired || additionalTracks?.length) continue
    const e = byId.get(String(source.id))
    // A receipt alone does not confirm identity. Only close a known
    // restricted recording when the exact reviewed ID was really written.
    if (e?.waitingForEvidence?.verdict === 'restricted' &&
      (e.historyReview?.verified?.some(t => t.id === spotify.id) ||
       ledger.identityReviews?.[keyOf(source.id, spotify.id)]?.status === 'restricted')) {
      e.status = 'imported-confirmed'
      e.lastImportedDate = date
      e.nextAction = null
      delete e.waitingForEvidence
    }
  }
  for (const s of r.unmatched) {
    let e = byId.get(String(s.id))
    if (!e) {
      e = { sourceId: s.id, name: s.name, source: sourceSong(s), artists: s.artists, album: s.album, durationMs: s.durationMs,
        status: 'unexamined', reviewHistory: [], checkedRequests: [], nextAction: { type: 'review-saved-candidates' } }
      ledger.entries.push(e)
      byId.set(String(s.id), e)
    }
    if (waiting(e)) {
      if (!hasNewEvidence(e, s, ledger.identityReviews)) {
        if (!e.lastMissDate || date > e.lastMissDate) e.lastMissDate = date
        continue
      }
      delete e.waitingForEvidence
      e.nextAction = { type: 'review-new-evidence' }
    }
    e.missDates = addDate(e.missDates, date)
    e.lastMissDate = e.missDates.at(-1)
    // Keep previous independent conclusions and evidence even on a recurrent miss.
    if (!e.missReports) e.missReports = []
    e.missReports.push({ date, finishedAt: r.finishedAt, source: s })
  }
  day.push(snapshot)
  recordFlags(ledger, r.matches, date)
  if (missed.some(id => !waiting(byId.get(String(id)))) || reviewQueue(ledger, date).flags.length) ledger.reviewComplete = false
  return r
}

const verdicts = ['verified-identity', 'wrong-track', 'wrong-artist', 'alternate-version', 'restricted', 'lead', 'unresolved']
// Require an independently reviewed identity and replay the declared version.
// Never upgrade a substitute to an original or rewrite the import receipt.
function confirmRecovery(ledger, entry, decision, context) {
  const { date, sourceId, candidateId, verdict } = decision
  const receipt = ledger.receipts?.[date]?.at(-1)
  const miss = entry?.missReports?.at(-1)
  const track = context?.tracks?.get(candidateId)
  if (!['verified-identity', 'alternate-version'].includes(verdict) || context?.date !== date || !receipt?.finishedAt ||
      !receipt.missed.map(String).includes(String(sourceId)) || miss?.finishedAt !== receipt.finishedAt ||
      String(miss.source?.id) !== String(sourceId) || !Number.isFinite(Date.parse(receipt.finishedAt)) ||
      !track || track.id !== candidateId || track.is_playable !== true || track.restrictions?.reason ||
      dateInTimezone(timezone, new Date(track.checkedAt)) !== date ||
      Date.parse(track.checkedAt) < Date.parse(receipt.finishedAt)) throw Error('Unverified offline recovery')
  const source = sourceSong(miss.source)
  const strict = pickBestMatch(source, [track])
  const alternate = verdict === 'alternate-version'
  if (alternate ? strict || !pickAlternateVersion(source, [track])?.alternateVersion : !strict) {
    throw Error('Recovery failed replay')
  }
  Object.assign(entry, { source, status: 'verified-playable-offline-recovery-tested', lastEvidenceDate: date,
    verifiedCandidateIds: [candidateId], recoveryReceipt: receipt.finishedAt, recoveryAlternate: alternate, nextAction: null })
  delete entry.waitingForEvidence
}

export function feedback(ledger, decision, context) {
  const { sourceId, candidateId, evidence, verdict, date, next } = decision
  if (!/^[1-9]\d*$/.test(sourceId) ||
    !verdicts.includes(verdict) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof evidence !== 'string' || !evidence.trim()) throw Error('Invalid review evidence')
  const entry = ledger.entries.find(e => String(e.sourceId) === String(sourceId))
  if (decision.offlineRecovery != null && typeof decision.offlineRecovery !== 'boolean') throw Error('Invalid recovery flag')
  if (decision.offlineRecovery && (!/^[a-zA-Z0-9]{22}$/.test(candidateId) || !entry)) throw Error('Invalid recovery')
  const closed = verdict === 'unresolved' || verdict === 'restricted'
  if (!candidateId && verdict === 'unresolved') {
    if (!entry || typeof next !== 'string' || !next.trim()) throw Error('Missing next action')
    const previous = entry.waitingForEvidence
    if (previous?.verdict === verdict && previous.evidence === evidence && previous.next === next) return
    const history = entry.reviewHistory ||= []
    const previousAction = entry.nextAction
    waitForEvidence(entry, decision)
    if (!previous) history.push({ date, evidence, next, previousAction })
    return
  }
  if (!/^[a-zA-Z0-9]{22}$/.test(candidateId)) throw Error('Invalid candidate')
  const reviews = ledger.identityReviews ||= {}
  const key = keyOf(sourceId, candidateId)
  if (!reviews[key] && !entry &&
      !Object.values(ledger.receipts || {}).flat().some(r => r.imported.map(String).includes(String(sourceId)))) throw Error('Unknown source')
  const row = reviews[key] ||= { sourceId, candidateId, decisions: [] }
  const note = { date, verdict, evidence, ...(next && { next }) }
  const last = row.decisions.at(-1)
  if (decision.offlineRecovery) {
    if (last?.date > date || date < entry.lastEvidenceDate) throw Error('Stale decision')
    confirmRecovery(ledger, entry, decision, context)
    note.offlineRecovery = true
  }
  if (row.status === verdict && last?.verdict === verdict && last.evidence === evidence && last.next === note.next &&
    (!note.offlineRecovery || last.offlineRecovery) &&
    (!entry || !closed || waiting(entry) || last.date === date)) return
  if (last?.date > date || date < entry?.waitingForEvidence?.date) throw Error('Stale decision')
  if (entry && closed) {
    waitForEvidence(entry, { ...decision, next: next || 'Check a new release or availability change' })
  } else if (entry && ['lead', 'wrong-track', 'wrong-artist'].includes(verdict)) {
    if (verdict !== 'lead' && entry.recoveryReceipt && entry.verifiedCandidateIds?.includes(candidateId)) {
      delete entry.recoveryReceipt
      delete entry.recoveryAlternate
      delete entry.verifiedCandidateIds
      entry.status = 'unexamined'
    }
    delete entry.waitingForEvidence
    entry.nextAction = { type: 'review-new-evidence', candidateId }
  }
  if (closed && last?.verdict === verdict) row.decisions[row.decisions.length - 1] = note
  else row.decisions.push(note)
  row.status = verdict
  if (!closed && verdict !== 'verified-identity' && !note.offlineRecovery) ledger.reviewComplete = false
}

export function reviewQueue(ledger, date, now = Date.now()) {
  const parked = ledger.entries.filter(waiting)
  const archived = new Set(parked.map(e => String(e.sourceId)))
  const flags = Object.values(ledger.identityReviews || {}).filter(r =>
    !['verified-identity', 'restricted', 'unresolved'].includes(r.status) &&
    !(r.status === 'alternate-version' && r.decisions?.at(-1)?.offlineRecovery === true) &&
    !(r.status === 'lead' && archived.has(String(r.sourceId))))
  const receipt = ledger.receipts?.[date]?.at(-1)
  const missed = new Set(receipt?.missed.map(String))
  const rows = ledger.entries.filter(e => {
    if (waiting(e)) return false
    // A later miss needs another investigation even if the review is
    // interrupted and resumes after midnight.
    if (e.recoveryReceipt) return e.missReports?.at(-1)?.finishedAt !== e.recoveryReceipt
    return unresolved(e) || missed.has(String(e.sourceId))
  })
  const group = e => {
    if (Number(e.retryAt) > now || (typeof e.retryAt === 'string' && Date.parse(e.retryAt) > now)) return 'deferred'
    if (missed.has(String(e.sourceId))) return 'today'
    if (e.status === 'unexamined' || e.recoveryReceipt || e.pendingCatalogLead || e.nextAction?.type === 'review-new-evidence') return 'actionable'
    return 'awaiting-evidence'
  }
  const order = ['today', 'actionable', 'awaiting-evidence', 'deferred']
  rows.sort((a,b) => order.indexOf(group(a)) - order.indexOf(group(b)) ||
    String(a.lastEvidenceDate || '').localeCompare(String(b.lastEvidenceDate || '')))
  return { open: rows.length, waiting: parked.length,
    repeatedToday: parked.filter(e => missed.has(String(e.sourceId)) && e.waitingForEvidence.date < date).length,
    flags: flags.map(r => [r.sourceId, r.candidateId, r.status]),
    groups: Object.fromEntries(order.map(g => [g, rows.filter(e => group(e) === g).map(e => e.sourceId)])) }
}

async function main() {
  const { values: options } = parseArgs({ options: {
    owner: { type: 'string' }, playlist: { type: 'string' }, date: { type: 'string' },
    apply: { type: 'boolean' }, offline: { type: 'boolean' }, decisions: { type: 'string' },
  } })
  const date = options.date || dateInTimezone(timezone)
  if (!options.owner || !options.playlist || date !== dateInTimezone(timezone)) throw Error('Invalid review scope')
  const { sync, ...workflow } = options.offline ? {} : inspection(options)
  const decisions = options.decisions ? readJson(join(records, safeFile(options.decisions))) : []
  const ingest = ledger => {
    const report = mergeReport(ledger, sync, date)
    const context = decisions.some(d => d.offlineRecovery) && report
      ? { date, tracks: tracksFor(options.owner, options.playlist) } : undefined
    for (const decision of decisions) feedback(ledger, decision, context)
    return { report, ledger }
  }
  const { report, ledger } = options.apply
    ? await exclusive(records, () => updateLedger(backlogFile, ingest)) : ingest(readJson(backlogFile))
  const result = await replay(ledger, report, options)
  console.log(JSON.stringify({ date, applied: !!options.apply, workflow, lastVerified: successfulReceipt(sync)?.date,
    actual: report ? [report.matchedCount, report.sourceCount] : null, queue: reviewQueue(ledger, date), replay: result }))
  if (result.failures.length) process.exitCode = 1
}

export function safeFile(name) {
  if (!/^[\w-]+\.json$/.test(name)) throw Error('Invalid private file name')
  return name
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error('Review failed. Check identity, GitHub state, private ledger, lock and evidence. No Spotify calls.')
    process.exitCode = 1
  })
}
