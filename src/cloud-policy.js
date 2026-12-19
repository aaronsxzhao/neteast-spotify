import { dateInTimezone, hourInTimezone } from './config.js'
import { classifySyncError } from './sync-errors.js'

// Reports separate matches and misses. Reordering either list cannot prove
// a refresh. Require every NetEase ID from the same playlist's last success.
function previousBatch(status, today) {
  const report = status.lastSuccessfulRun
  if (!report?.ok || !report.date || report.date >= today || report.date !== status.lastSyncedDate ||
    !status.playlistId || report.playlistId !== status.playlistId ||
    !Array.isArray(report.matches) || !Array.isArray(report.unmatched)) return
  const ids = [...report.matches.map(m => m?.source?.id), ...report.unmatched.map(s => s?.id)]
  if (!ids.length || ids.length !== report.sourceCount || !ids.every(id => /^[1-9]\d*$/.test(id))) return
  return new Set(ids.map(String))
}

// Date-bound fallback requests can be delayed in the GitHub queue.
// Both the submitting client and the runner must check local time.
export function inMorningWindow(timezone, now) {
  const hour = hourInTimezone(timezone, now)
  return hour >= 7 && hour < 12
}

export function cloudGate({ spotify, settings, sync: status }, {
  force = false, scheduledTrigger = false, recoveryOnly = false, applyBudgetMigration = false,
  reviewDate, retryUnmatched = false,
} = {}, now = new Date()) {
  const skip = details => ({ skipped: true, ...details })
  const today = dateInTimezone(settings.timezone, now)
  if (reviewDate && (reviewDate !== today || force || retryUnmatched)) {
    return skip({ reason: 'invalid-review-request' })
  }
  const retryAt = Number(spotify.retryAfterUntil || 0)
  if (retryAt > now.getTime()) {
    return skip({ reason: 'provider-cooldown', retryAt: new Date(retryAt).toISOString() })
  }
  // Apply the same obsolete-budget migration to the read-only preflight.
  const obsoleteBudget = applyBudgetMigration && spotify.budgetPolicyVersion !== 2 && spotify.pauseReason === 'request-budget'
  const localRetryAt = obsoleteBudget ? 0 : Number(spotify.retryNotBefore || 0)
  if (localRetryAt > now.getTime()) {
    return skip({ reason: spotify.pauseReason || 'local-backoff', retryAt: new Date(localRetryAt).toISOString() })
  }
  const recoveryPending = (Number.isFinite(retryAt) && retryAt > 0) || (Number.isFinite(localRetryAt) && localRetryAt > 0)
  if (!force && (!recoveryPending || reviewDate) && (status.lastSyncedDate === today ||
    (status.lastSuccessfulRun?.ok && status.lastSuccessfulRun.date === today))) {
    return skip({ reason: 'already-synced' })
  }
  const automatic = !force && (scheduledTrigger || recoveryOnly || reviewDate)
  const previousIds = automatic && previousBatch(status, today)
  if (automatic && !inMorningWindow(settings.timezone, now)) {
    const hour = hourInTimezone(settings.timezone, now)
    // A multi-day gap would make yesterday's stale batch look new at 06:00.
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    if (hour >= 12) return skip({ reason: 'after-daily-window' })
    if (reviewDate || hour !== 6 || !previousIds || status.lastSyncedDate !== yesterday) {
      return skip({ reason: 'before-daily-window' })
    }
  }
  return { recoveryPending, previousIds }
}

export async function runCloudSync(sync, options = {}, now = new Date()) {
  const { force = false, recoveryOnly = false, onDecision = () => {} } = options
  const decision = details => { try { onDecision(details) } catch { /* Logging cannot affect policy. */ } }
  const gate = cloudGate(sync.store.state, options, now)
  if (gate.skipped) {
    decision({ result: 'skipped', reason: gate.reason, retryAt: gate.retryAt })
    return gate
  }
  const { recoveryPending } = gate
  const { settings, sync: { checkpoint } } = sync.store.state
  const resumeRepair = !force && recoveryPending && checkpoint?.date === dateInTimezone(settings.timezone, now) &&
    Array.isArray(checkpoint.retrySourceIds)
  const retryUnmatched = Boolean(options.retryUnmatched || resumeRepair)
  const retrySourceIds = options.retryUnmatched ? options.retrySourceIds || [] : checkpoint?.retrySourceIds
  // A failed forced update may follow a successful sync on the same day.
  // Its pending cooldown still needs one recovery, cleared only on success.
  try {
    decision({ result: 'sync-starting', force, recoveryOnly, recoveryPending, retryUnmatched })
    return await sync.run({
      scheduled: !force && !recoveryPending, requireExistingPlaylist: true, rejectEmptyMatches: true,
      ...(gate.previousIds ? { previousIds: gate.previousIds } : {}),
      ...(options.reviewDate ? { reviewDate: options.reviewDate } : {}),
      ...(retryUnmatched ? { retryUnmatched: true, retrySourceIds } : {}),
    })
  } catch (error) {
    // GitHub persistence failures are not music-provider failures. Do not write
    // again to uncertain state or impose exponential Spotify backoff for a 409.
    if (error.source === 'github-state') throw error
    if (error.pauseReason && Number.isFinite(error.retryAt)) {
      return { paused: true, reason: error.pauseReason, retryAt: new Date(error.retryAt).toISOString(),
        completedSongs: sync.store.state.sync.checkpoint?.completed || 0 }
    }
    // Spotify safety already persisted its pause. Only an explicitly identified
    // provider/network failure may create another transient backoff. Program,
    // authorization and unknown errors must not be disguised as rate limits.
    if (classifySyncError(error) === 'provider-transient' && sync.store.update) {
      await sync.store.update(state => {
        const failures = (state.spotify.transientFailures || 0) + 1
        state.spotify.transientFailures = failures
        state.spotify.pauseReason = 'transient-backoff'
        state.spotify.retryNotBefore = Math.max(state.spotify.retryNotBefore || 0,
          Date.now() + Math.min(4 * 60 * 60_000, 15 * 60_000 * 2 ** Math.min(failures - 1, 4)))
      })
    }
    throw error
  }
}

export function cloudRunSummary(run) {
  if (run.paused) return `Sync paused (${run.reason}) until ${run.retryAt}; ${run.completedSongs} songs processed, saved progress retained. This is not a completed sync. A morning check will resume eligible work.`
  if (!run.skipped) return `Synced ${run.matchedCount} of ${run.sourceCount} tracks for ${run.date}.` +
    (run.playlistItemCount > run.matchedCount ? ` Wrote ${run.playlistItemCount} Spotify items including split tracks.` : '') +
    (run.alternateVersionCount ? ` Includes ${run.alternateVersionCount} alternate versions by the same artists.` : '')
  if (run.reason === 'provider-cooldown') return `Waiting for provider cooldown until ${run.retryAt}; no music-provider requests made. A morning check can resume after expiry.`
  if (run.reason === 'before-daily-window') return 'Before 07:00 local time, checks start at 06:00 only with a complete prior-day report. No music-provider requests made.'
  if (run.reason === 'after-daily-window') return 'The morning sync window ended at noon. No music-provider requests made.'
  if (run.reason === 'source-date-changed') return 'The recommendation date changed before the batch could be verified. No sync was recorded.'
  if (run.reason === 'source-unchanged') return 'NetEase returned no new source IDs. Kept the playlist and checkpoint intact. No Spotify requests made. A later check can retry.'
  if (run.reason === 'invalid-review-request') return 'Skipped a stale or incompatible date-bound review request. No music-provider requests made.'
  if (run.retryAt) return `Local safety pause (${run.reason}) until ${run.retryAt}; no music-provider requests made. Saved progress will resume on a later run.`
  return 'Already synced today; no playlist changes.'
}
