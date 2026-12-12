import { dateInTimezone, hourInTimezone } from './config.js'
import { classifySyncError } from './sync-errors.js'

// GitHub can deliver a morning schedule after midnight. Use the actual local
// start time for both the morning jobs and their frequent catch-up checks.
export function cloudGate({ spotify, settings, sync: status }, {
  force = false, scheduledTrigger = false, recoveryOnly = false, applyBudgetMigration = false,
} = {}, now = new Date()) {
  const skip = details => ({ skipped: true, ...details })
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
  if (!force && !recoveryPending && status.lastSyncedDate === dateInTimezone(settings.timezone, now)) {
    return skip({ reason: 'already-synced' })
  }
  if ((scheduledTrigger || recoveryOnly) && !force && !recoveryPending && hourInTimezone(settings.timezone, now) < 7) {
    return skip({ reason: 'before-daily-window' })
  }
  return { recoveryPending }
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
    return await sync.run({ scheduled: !force && !recoveryPending, requireExistingPlaylist: true, rejectEmptyMatches: true, ...(retryUnmatched ? { retryUnmatched: true, retrySourceIds } : {}) })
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
  if (run.paused) return `Sync paused (${run.reason}) until ${run.retryAt}; ${run.completedSongs} songs processed, saved progress retained. This is not a completed sync. Scheduled recovery checks every 15 minutes will resume eligible work.`
  if (!run.skipped) return `Synced ${run.matchedCount} of ${run.sourceCount} tracks for ${run.date}.${run.alternateVersionCount ? ` Includes ${run.alternateVersionCount} alternate versions by the same artists.` : ''}`
  if (run.reason === 'provider-cooldown') return `Waiting for provider cooldown until ${run.retryAt}; no music-provider requests made. Scheduled recovery checks every 15 minutes will retry after expiry.`
  if (run.reason === 'before-daily-window') return 'Before 07:00 local time; no pending cooldown recovery. Daily catch-up will be checked after 07:00; no music-provider requests made.'
  if (run.retryAt) return `Local safety pause (${run.reason}) until ${run.retryAt}; no music-provider requests made. Saved progress will resume on a later run.`
  return 'Already synced today; no playlist changes.'
}
