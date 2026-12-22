// Private review queue. Receipt ingestion, independent decisions and replay
// are separate operations. None of them can write to a playlist.
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { successfulReceipt } from '../src/receipt.js'
import { dateInTimezone } from '../src/config.js'
import { inspection, timezone } from './review-context.js'
import { readJson, updateLedger, backlogFile, exclusive, records } from './review-storage.js'
import { replay, sourceSong } from './review-replay.js'

const open = e => !/^(imported-confirmed|verified-playable-offline-recovery-tested)$/.test(e.status)
const keyOf = (id, target) => String(id) + '/' + target
const addDate = (dates, day) => [...new Set([...(dates || []), day])].sort()
export function recordFlags(ledger, matches, date) {
  const reviews = ledger.identityReviews ||= {}
  for (const { source, spotify, searchDiagnostics, alternateVersion } of matches) {
    if (!searchDiagnostics?.identityReviewRequired) continue
    const key = keyOf(source.id, spotify.id)
    const row = reviews[key] ||= { sourceId: source.id, candidateId: spotify.id, status: 'needs-review',
      source, spotify, alternateVersion: Boolean(alternateVersion), decisions: [] }
    row.dates = addDate(row.dates, date)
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
  for (const s of r.unmatched) {
    let e = byId.get(String(s.id))
    if (!e) {
      e = { sourceId: s.id, name: s.name, source: sourceSong(s), artists: s.artists, album: s.album, durationMs: s.durationMs,
        status: 'unexamined', reviewHistory: [], checkedRequests: [], nextAction: { type: 'review-saved-candidates' } }
      ledger.entries.push(e)
      byId.set(String(s.id), e)
    }
    e.missDates = addDate(e.missDates, date)
    e.lastMissDate = e.missDates.at(-1)
    // Keep previous independent conclusions and evidence even on a recurrent miss.
    if (!e.missReports) e.missReports = []
    e.missReports.push({ date, finishedAt: r.finishedAt, source: s })
  }
  day.push(snapshot)
  recordFlags(ledger, r.matches, date)
  if (missed.length || r.matches.some(m => m.searchDiagnostics?.identityReviewRequired)) ledger.reviewComplete = false
  return r
}

const verdicts = ['verified-identity', 'wrong-track', 'wrong-artist', 'alternate-version', 'restricted', 'lead', 'unresolved']
export function feedback(ledger, decision) {
  const { sourceId, candidateId, evidence, verdict, date, next } = decision
  if (!/^[1-9]\d*$/.test(sourceId) ||
    !verdicts.includes(verdict) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof evidence !== 'string' || !evidence.trim()) throw Error('Invalid review evidence')
  if (!candidateId && verdict === 'unresolved') {
    const row = ledger.entries.find(e => String(e.sourceId) === String(sourceId))
    if (!row || typeof next !== 'string' || !next.trim()) throw Error('Missing next action')
    const history = row.reviewHistory ||= []
    if (history.some(d => d.date === date && d.evidence === evidence && d.next === next)) return
    if (date < row.lastEvidenceDate) throw Error('Stale observation')
    history.push({ date, evidence, next, previousAction: row.nextAction })
    row.lastEvidenceDate = date
    row.nextAction = { type: 'follow-up', details: next, avoidRepeatIdenticalQueries: true }
    if (row.status === 'unexamined') row.status = 'searched-no-confirmed-recording'
    ledger.reviewComplete = false
    return
  }
  if (!/^[a-zA-Z0-9]{22}$/.test(candidateId)) throw Error('Invalid candidate')
  const reviews = ledger.identityReviews ||= {}
  const key = keyOf(sourceId, candidateId)
  if (!reviews[key] && !ledger.entries.some(e => String(e.sourceId) === String(sourceId)) &&
      !Object.values(ledger.receipts || {}).flat().some(r => r.imported.map(String).includes(String(sourceId)))) throw Error('Unknown source')
  const row = reviews[key] ||= { sourceId, candidateId, decisions: [] }
  const note = { date, verdict, evidence, ...(next && { next }) }
  if (row.decisions.some(d => JSON.stringify(d) === JSON.stringify(note))) return
  if (row.decisions.at(-1)?.date > date) throw Error('Stale decision')
  row.decisions.push(note)
  row.status = verdict
  if (verdict !== 'verified-identity') ledger.reviewComplete = false
}

export function reviewQueue(ledger, date, now = Date.now()) {
  const flags = Object.values(ledger.identityReviews || {}).filter(r => r.status !== 'verified-identity')
  const missed = new Set(ledger.receipts?.[date]?.at(-1)?.missed.map(String))
  const rows = ledger.entries.filter(e => open(e) || missed.has(String(e.sourceId)))
  const group = e => {
    if (Number(e.retryAt) > now || (typeof e.retryAt === 'string' && Date.parse(e.retryAt) > now)) return 'deferred'
    if (missed.has(String(e.sourceId))) return 'today'
    if (e.status === 'unexamined' || e.pendingCatalogLead) return 'actionable'
    return 'awaiting-evidence'
  }
  const order = ['today', 'actionable', 'awaiting-evidence', 'deferred']
  rows.sort((a,b) => order.indexOf(group(a)) - order.indexOf(group(b)) ||
    String(a.lastEvidenceDate || '').localeCompare(String(b.lastEvidenceDate || '')))
  return { open: ledger.entries.filter(open).length, flags: flags.map(r => [r.sourceId, r.candidateId, r.status]),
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
    for (const decision of decisions) feedback(ledger, decision)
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
