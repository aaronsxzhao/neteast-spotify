import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { dateInTimezone } from '../src/config.js'
import { timezone } from './review-context.js'

export const records = '.data/catalog-review/records'
export const backlogFile = join(records, 'review-backlog.json')
export function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback
    throw error
  }
}

export function atomicWrite(file, value) {
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx', flush: true })
  renameSync(tmp, file)
}

// A stale lock requires an operator check. Never race another review on restart.
export async function exclusive(directory, action) {
  const lock = join(directory, 'review.lock')
  writeFileSync(lock, String(process.pid), { mode: 0o600, flag: 'wx' })
  try { return await action() } finally { unlinkSync(lock) }
}

export function updateLedger(file, edit) {
  const before = readFileSync(file, 'utf8')
  const ledger = JSON.parse(before)
  if (!Array.isArray(ledger.entries) || !ledger.entries.length) throw Error('Check private ledger')
  const result = edit(ledger)
  if (JSON.stringify(ledger) === JSON.stringify(JSON.parse(before))) return result
  if (readFileSync(file, 'utf8') !== before) throw Error('Ledger changed')
  atomicWrite(file + '.bak', JSON.parse(before))
  ledger.updatedAt = new Date().toISOString()
  atomicWrite(file, ledger)
  return result
}

export function reviewBudget(directory, priorRequests = 0, now = () => new Date()) {
  const date = dateInTimezone(timezone, now())
  const file = join(directory, 'http-' + date + '.json')
  const daily = readJson(join(directory, 'review-backlog.json')).dailyReview
  const saved = readJson(file, { date, reserved: 0 })
  const totals = [priorRequests, saved.reserved]
  if (daily?.date === date) totals.push(daily.reviewRequests ?? (daily.apiRequests + (daily.publicPageRequests ?? 0)))
  if (saved.date !== date || totals.some(x => !Number.isSafeInteger(x) || x < 0)) throw Error('Invalid review budget')
  let count = Math.max(...totals)
  const save = () => atomicWrite(file, { date, reserved: count })
  if (count > saved.reserved) save()
  return {
    get count() { return count },
    reserve() {
      if (date !== dateInTimezone(timezone, now())) throw Error('Review date changed')
      if (count >= 50) throw Object.assign(Error('Budget'), { pauseReason: 'review-budget' })
      count++
      save()
    },
  }
}
