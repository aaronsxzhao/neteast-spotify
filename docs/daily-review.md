# Daily review procedure

Review every source track missing from the latest successful report for the Beijing date. First verify the report date, playlist ID and account identity. If no successful report exists, diagnose that run before calling anything a catalog miss.

Complete evidence gathering for the entire missing-track list before editing the matcher. Reuse saved candidates first. For each source, check original and translated titles, credited artists and aliases, official releases, album track lists and acceptable recordings by the same primary artist. A public catalog entry does not establish availability for AaronZ.

Record one conclusion per source, with candidate IDs and supporting evidence where available. Distinguish verified recording identity, verified unavailability, unresolved retrieval and checks deferred by rate limits. Do not infer catalog absence from an empty search, or mark the whole review complete with unexamined tracks remaining.

Use existing request safety for any authenticated check. Verify `/me`, inspect local and cloud cooldown state, set a small explicit request cap, retain pacing and stop on 429. Do not use a browser account of unknown identity. Do not relax identity or language/version checks to improve the reported match rate.

After every miss has a documented conclusion, implement only supported fixes as one review batch. Add positive and negative regressions, replay all previously confirmed songs and run the full suite. Stage only related files, commit and push normally to main, then verify the remote SHA. If there is no matching change justified by evidence, say so; do not manufacture aliases or pointers. Retain useful evidence and regression coverage. Report failures or conflicts without forcing a push.

Report actual imported count separately from candidate recovery or offline test coverage. Include every unresolved song and the checked scope. The only automatic write allowed by this review is the evening catch-up below. Never force a second sync after a successful import or a matcher change. Preserve the playlist title, visibility and cover.

## Evening catch-up for the owner

At the 18:30 Beijing review, check the encrypted success report first. If missing, diagnose the runs before catalog queries. The local helper targets only the owner's repository and requires the expected GitHub login, Spotify identity and playlist. Use the GitHub CLI on PATH or set `DAILY_RELAY_GH_PATH` to the verified CLI. The read-only check uses this command.

```sh
node scripts/review-catchup.js --date YYYY-MM-DD --owner SPOTIFY_USER_ID --playlist PLAYLIST_ID
```

For the scheduled evening review, add `--dispatch` only if today's successful report is missing. The helper checks pending runs and local and cloud pauses, then reserves one attempt under `.data/catalog-review/records/` before submitting a non-forced request for that date. Keep the reservation on timeout. Never resubmit a possibly accepted request. If a run is active, wait and check its result before deciding. Verify the resulting encrypted report before counting imports or starting catalog requests. A missing report, a skipped run or an active cooldown remains pending. This local fallback depends on the review running and the CLI retaining access.

## Carry unfinished work forward

`.data/catalog-review/records/review-backlog.json` is the private working queue. Keep reports and evidence there alongside it. Leave the legacy snapshot in `docs/` unchanged. Merge today's misses into it instead of replacing yesterday's list. Keep source metadata, dates, evidence, recording-identity result, account-market result, blocking deadline and next action. A cached offline match does not close an entry. A public album link is a release lead, not a verified track. Checked unavailable releases do not prove all releases unavailable.

For a bounded read-only batch, prepare a plan with `accountId`, `playlistId` and `jobs` (`track`, `album`, `search`). Run `node scripts/review-catalog.js PLAN.json PROGRESS.json`. Store private operational files under `.data/catalog-review/records/`. The runner checks `/me` and playlist ownership, uses the normal persistent request guard, caps each run at 50 HTTP requests with eight-second spacing, and atomically saves completed request evidence. It never writes a playlist or dispatches sync. Resume the same plan/progress after a permitted deadline to avoid repeating completed requests. Preserve original `checkedAt` timestamps; cached availability is not fresh availability. An album with more than its embedded first page remains in `albumPagesPending` and requires explicit follow-up. `requestPlanComplete` means only that the planned requests finished; it is never a claim that every source has a correct candidate.

Network failures must retain a controlled error code and endpoint category from `spotify.lastNetworkError`. Distinguish DNS, connect/body timeout, certificate, authentication, HTTP5xx and Spotify429. Never save raw exception messages, headers, tokens or full request URLs. Diagnose connectivity before spending more catalog budget. Do not erase cooldown or backoff. When blocked, retain partial work and explicitly mark the overall review incomplete; resume the pending work rather than starting a new list.

## Measure general repairs

Group verified failures by retrieval, title metadata, artist identity, edition/language, availability or source/target structure. Prefer rules that work across unrelated songs. Add a real motivating case, a second independent/synthetic positive case, and near-miss negatives. Measure request counts with bounded mock retrieval and replay all saved confirmed fixtures. Report general algorithm changes separately from individual artist aliases or catalog pointers. Never claim an offline test or a request-completed flag is an actual import.

Commit and push only after the scoped full regression passes. If verification is interrupted, reliable partial changes can be retained, but do not call the entire review complete. For an explicitly requested full backlog batch, finish that batch or clearly retain its pending status and continuation; do not silently downgrade the task to a daily spot check.

## Required evidence-to-fix completion

For each independently confirmed matching/retrieval defect, finish the same review cycle: reproduce → classify cause → implement a reusable rule or clearly identify an evidence-only lookup row → add real positives and close negatives → measure per-song request count → replay all historical confirmed fixtures → full suite → commit/push and remote SHA. A findings-only report is not completion when an evidenced fix is feasible. Do not invent a code change for regional restrictions or unconfirmed identity.

The reviewed-recording mechanism in `src/reviewed-recordings.js` permits complete, independently verified source/target identity snapshots. Require current target metadata to match its fingerprint and current availability to be checked by the normal adapter. Do not automatically add rows from scorer output. Full-roster/source-album/source-duration guards must survive future refactors. In reports, call curated correspondences evidence rows; distinguish them from a general transliteration or identity algorithm.

## Automatic continuation and5xx diagnostics

Use the default `scripts/review-catalog.js` wrapper. For transient-backoff it persists progress, waits until the existing deadline in≤30second slices, and automatically starts at most two fresh review cycles within a60minute window. Same client/budget and saved completed jobs survive; reverify identity and owner each time. Do not clear RequestSafety state or immediately replay a tokenPOST. On429/auth/budget exhaustion or a deadline beyond this bound, stop and retain the next action for the next scheduled run. Automatic continuation works while the CLI process is alive; reopening after process exit resumes persisted progress through the scheduled review.

Inspect `spotify.lastHttpError` / CLI statistics / sanitized cloud diagnostic for5xx. Use status, operation, timestamp, gateway categories, response type and validated request IDs; never print response bodies or arbitrary headers. Do not attribute a502 to Spotify versus an intermediary without supporting evidence. A later successful run does not retroactively identify an earlier gateway failure.
