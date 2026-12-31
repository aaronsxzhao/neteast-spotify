import test from 'node:test'
import assert from 'node:assert/strict'
import { CloudStore } from '../src/cloud-state.js'
import { SyncService } from '../src/sync.js'
import { runCloudSync, cloudRunSummary } from '../src/cloud-policy.js'

const config = { spotifyClientId: 'client', spotifyRefreshToken: 'test-token', neteaseCookie: 'MUSIC_U=test', playlistId: 'a'.repeat(22), timezone: 'Asia/Shanghai' }
function fixture() {
  const remote = { text: null, async load() { return this.text }, async save(text) { this.text = text } }
  const store = new CloudStore(config, 'a1'.repeat(32), remote)
  const calls = []
  const source = { id: 44, name: 'A Specific Test Track', ar: [{ name: 'Test Artist' }], dt: 200000 }
  const spotify = {
    async searchTracks() { calls.push('search'); return [{ id: 'test', uri: 'spotify:track:test', name: source.name, artists: source.ar, duration_ms: source.dt }] },
    async replacePlaylist() { calls.push('replace') },
    async updatePlaylist() { calls.push('details') },
  }
  const sync = new SyncService(store, spotify, async () => { calls.push('netease'); return [source] })
  return { store, remote, calls, spotify, sync }
}

test('morning, hourly and forced runs make no provider calls during saved cooldown', async () => {
  const f = fixture()
  const now = new Date('2026-09-09T01:00:00Z')
  f.store.state.spotify.retryAfterUntil = Date.parse('2026-09-09T01:28:55Z')
  for (const options of [{}, { recoveryOnly: true }, { force: true }]) {
    const run = await runCloudSync(f.sync, options, now)
    assert.equal(run.reason, 'provider-cooldown')
    assert.match(cloudRunSummary(run), /2026-09-09T01:28:55.000Z/)
  }
  assert.deepEqual(f.calls, [])
})

test('hourly check with no pending cooldown does not sync early, even on a new day', async () => {
  const f = fixture()
  const run = await runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-09T22:59:59Z'))
  assert.equal(run.reason, 'before-daily-window')
  assert.match(cloudRunSummary(run), /Before 07:00/)
  assert.deepEqual(f.calls, [])
})

test('expired cooldown recovers once and persists clearance across fresh runners', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-16T08:10:00+08:00') })
  const f = fixture()
  await f.store.load()
  await f.store.update(state => { state.spotify.retryAfterUntil = Date.now() - 1000 })
  const recovered = await runCloudSync(f.sync, { recoveryOnly: true })
  assert.equal(recovered.matchedCount, 1)
  assert.equal(f.store.state.spotify.retryAfterUntil, undefined)
  const next = new CloudStore(config, 'a1'.repeat(32), f.remote)
  await next.load()
  assert.equal(next.state.spotify.retryAfterUntil, undefined)
  f.sync.store = next
  f.calls.length = 0
  assert.equal((await runCloudSync(f.sync, { recoveryOnly: true })).reason, 'already-synced')
  assert.equal((await runCloudSync(f.sync)).reason, 'already-synced')
  assert.deepEqual(f.calls, [])
})

test('pending recovery still runs after an earlier same-day success, including at exact expiry', async () => {
  const now = new Date('2026-09-09T01:28:55Z')
  const calls = []
  const sync = { store: { state: { settings: { timezone: 'Asia/Shanghai' }, spotify: { retryAfterUntil: now.getTime() }, sync: policyFixture().state.sync } },
    async run(options) { calls.push(options); return { ok: true } } }
  await runCloudSync(sync, { recoveryOnly: true }, now)
  assert.deepEqual(calls, [{ scheduled: false, requireExistingPlaylist: true, rejectEmptyMatches: true }])
})

test('failed recovery retains pending state for the next check', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-16T09:00:00+08:00') })
  const f = fixture()
  await f.store.load()
  const deadline = Date.now() - 1000
  await f.store.update(state => { state.spotify.retryAfterUntil = deadline })
  f.spotify.searchTracks = async () => { throw new Error('temporary provider failure') }
  await assert.rejects(runCloudSync(f.sync, { recoveryOnly: true }), /temporary/)
  const next = new CloudStore(config, 'a1'.repeat(32), f.remote)
  await next.load()
  assert.equal(next.state.spotify.retryAfterUntil, deadline)
  assert.equal(next.state.sync.lastSyncedDate, undefined)
})

function policyFixture(lastSyncedDate = '2026-09-09', timezone = 'Asia/Shanghai') {
  const calls = []
  const state = { settings: { timezone }, spotify: {}, sync: { lastSyncedDate, playlistId: 'daily',
    lastSuccessfulRun: { ok: true, playlistId: 'daily', date: lastSyncedDate, sourceCount: 1, matchedCount: 1,
      matches: [{ source: { id: 1 }, spotify: { id: 'a' } }], unmatched: [] } } }
  return { calls, state, sync: { store: { state }, async run(options) { calls.push(options); return { matchedCount: 1 } } } }
}

test('a delayed morning schedule makes no provider calls before the next day’s 07:00 window', async () => {
  const f = policyFixture('2026-12-02')
  const options = { scheduledTrigger: true }
  const overnight = await runCloudSync(f.sync, options, new Date('2026-12-02T18:02:38Z'))
  assert.equal(overnight.reason, 'before-daily-window')
  assert.deepEqual(f.calls, [])
  assert.equal(f.state.sync.lastSyncedDate, '2026-12-02')

  const morning = await runCloudSync(f.sync, options, new Date('2026-12-02T23:00:00Z'))
  assert.equal(morning.matchedCount, 1)
  assert.deepEqual(f.calls, [{ scheduled: true, requireExistingPlaylist: true, rejectEmptyMatches: true, previousIds: new Set(['1']) }])
})

test('expected safety pause has an explicit pending result, not success or generic failure', async () => {
  const f = policyFixture()
  f.state.sync.checkpoint = { completed: 12 }
  f.sync.run = async () => { throw Object.assign(new Error('run-budget'), { pauseReason: 'run-budget', retryAt: Date.now() + 900000 }) }
  const run = await runCloudSync(f.sync)
  assert.equal(run.paused, true)
  assert.equal(run.completedSongs, 12)
  assert.equal(run.matchedCount, undefined)
  assert.match(cloudRunSummary(run), /not a completed sync/)
  assert.equal(f.state.sync.lastSyncedDate, '2026-09-09')
})

test('quarter-hour catch-up runs at 07:00 and later, including the previous UTC date', async () => {
  for (const time of ['2026-09-09T23:00:00Z', '2026-09-09T23:05:00Z', '2026-09-10T00:00:00Z', '2026-09-10T03:35:00Z', '2026-09-10T03:59:59Z']) {
    const f = policyFixture()
    assert.equal((await runCloudSync(f.sync, { recoveryOnly: true }, new Date(time))).matchedCount, 1)
    assert.deepEqual(f.calls, [{ scheduled: true, requireExistingPlaylist: true, rejectEmptyMatches: true, previousIds: new Set(['1']) }])
  }
})

test('07:00 catch-up respects provider cooldown and skips an already successful Beijing day', async () => {
  const now = new Date('2026-09-09T23:00:00Z') // Sept 10, 07:00 Beijing
  const completed = policyFixture('2026-09-10')
  assert.equal((await runCloudSync(completed.sync, { recoveryOnly: true }, now)).reason, 'already-synced')
  assert.deepEqual(completed.calls, [])
  const cooling = policyFixture()
  cooling.state.spotify.retryAfterUntil = now.getTime() + 3600000
  assert.equal((await runCloudSync(cooling.sync, { recoveryOnly: true }, now)).reason, 'provider-cooldown')
  assert.deepEqual(cooling.calls, [])
  const paused = policyFixture()
  paused.state.spotify.retryNotBefore = now.getTime() + 3600000
  assert.equal((await runCloudSync(paused.sync, { recoveryOnly: true }, now)).reason, 'local-backoff')
  assert.deepEqual(paused.calls, [])
})

test('hourly catch-up skips a successful day without provider calls', async () => {
  const f = policyFixture('2026-09-10')
  assert.equal((await runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-10T03:35:00Z'))).reason, 'already-synced')
  assert.deepEqual(f.calls, [])
})

test('ordinary failed catch-up without cooldown remains eligible for next hourly check', async () => {
  const f = policyFixture()
  f.sync.run = async () => { throw new Error('temporary failure') }
  await assert.rejects(runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-10T03:35:00Z')), /temporary/)
  f.sync.run = async () => { f.calls.push('retry'); return { matchedCount: 1 } }
  await runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-10T03:50:00Z'))
  assert.deepEqual(f.calls, ['retry'])
})

test('catch-up uses configured timezone and does not sync at local midnight', async () => {
  const f = policyFixture('2026-09-09', 'UTC')
  assert.equal((await runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-10T00:35:00Z'))).reason, 'before-daily-window')
  assert.deepEqual(f.calls, [])
  await runCloudSync(f.sync, { recoveryOnly: true }, new Date('2026-09-10T07:00:00Z'))
  assert.equal(f.calls.length, 1)
})

test('expired cooldown cannot start an overnight run, while manual sync remains available', async () => {
  const now = new Date('2026-09-10T00:35:00+08:00')
  for (const options of [{ scheduledTrigger: true }, { recoveryOnly: true }]) {
    const f = policyFixture()
    f.state.spotify.retryAfterUntil = now.getTime()
    assert.equal((await runCloudSync(f.sync, options, now)).reason, 'before-daily-window')
    assert.deepEqual(f.calls, [])
  }
  const manual = policyFixture()
  await runCloudSync(manual.sync, {}, now)
  assert.equal(manual.calls.length, 1)
})

function withYesterday(f, date) {
  const { sync } = f.store.state
  sync.lastSyncedDate = date
  sync.lastSuccessfulRun = {
    ok: true, date, sourceCount: 3, playlistId: sync.playlistId,
    matchedCount: 2, matches: [{ source: { id: 11 }, spotify: { id: 'a' } }, { source: { id: 22 }, spotify: { id: 'b' } }], unmatched: [{ id: 33 }],
  }
  return f
}

test('06:04 compares the entire prior batch and uses a single refreshed response for matching', async t => {
  const now = new Date('2026-12-14T22:04:21Z')
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  const f = withYesterday(fixture(), '2026-12-14')
  const old = f.store.state.sync.lastSuccessfulRun
  const checkpoint = { completed: 1, date: '2026-12-15' }
  f.store.state.sync.checkpoint = checkpoint
  const fetch = f.sync.getRecommendations
  for (const [hour, ids] of [[6, ['33', 11, 22]], [7, [11, 33]], [10, [22, 22, 11, 33]]]) {
    f.sync.getRecommendations = async () => ids.map(id => ({ id, name: 'Old song' }))
    const run = await runCloudSync(f.sync, { recoveryOnly: true }, new Date(now.getTime() + (hour - 6) * 3600000))
    assert.equal(run.reason, 'source-unchanged')
    assert.match(cloudRunSummary(run), /No Spotify requests/)
    assert.deepEqual(f.calls, [])
    assert.equal(f.store.state.sync.lastSuccessfulRun, old)
    assert.equal(f.store.state.sync.lastSyncedDate, '2026-12-14')
    assert.equal(f.store.state.sync.checkpoint, checkpoint)
  }
  f.sync.getRecommendations = async () => [{ ...(await fetch())[0], id: 44 }]
  const run = await runCloudSync(f.sync, { recoveryOnly: true }, now)
  assert.equal(run.ok, true)
  assert.equal(run.date, '2026-12-15')
  assert.deepEqual(f.calls, ['netease', 'search', 'replace', 'details'])
  assert.equal((await runCloudSync(f.sync, { scheduledTrigger: true }, now)).reason, 'already-synced')
  assert.equal(f.calls.length, 4)
})

test('early check requires yesterday in the configured timezone and a complete, same-playlist report', async t => {
  // The cloud gate and SyncService both read the clock. UTC is still Dec 31.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-01T05:59:59+08:00') })
  const f = withYesterday(fixture(), '2026-12-31')
  assert.equal((await runCloudSync(f.sync, { recoveryOnly: true })).reason, 'before-daily-window')
  assert.deepEqual(f.calls, [])

  t.mock.timers.tick(1000)
  for (const changes of [{ sourceCount: 4 }, { unmatched: [{}] }, { playlistId: 'other' }, { ok: false }, { date: '2026-12-29' }]) {
    const invalid = withYesterday(fixture(), '2026-12-31')
    Object.assign(invalid.store.state.sync.lastSuccessfulRun, changes)
    const run = await runCloudSync(invalid.sync, { scheduledTrigger: true })
    assert.equal(run.reason, 'before-daily-window')
    assert.deepEqual(invalid.calls, [])
  }
  f.sync.getRecommendations = async () => [{ id: 11, name: 'Same' }]
  const run = await runCloudSync(f.sync, { scheduledTrigger: true })
  assert.equal(run.reason, 'source-unchanged')
  assert.equal(run.date, '2027-01-01')
  assert.deepEqual(f.calls, [])

  t.mock.timers.tick(4 * 60_000)
  const stale = withYesterday(fixture(), '2026-12-30')
  assert.equal((await runCloudSync(stale.sync, { recoveryOnly: true })).reason, 'before-daily-window')
  assert.deepEqual(stale.calls, [])
})

test('source verification fails closed on malformed new IDs, and active cooldown precedes the source read', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T06:04:00+08:00') })
  const f = withYesterday(fixture(), '2026-12-14')
  f.store.state.spotify.retryAfterUntil = Date.now() + 1
  assert.equal((await runCloudSync(f.sync, { scheduledTrigger: true })).reason, 'provider-cooldown')
  assert.deepEqual(f.calls, [])
  delete f.store.state.spotify.retryAfterUntil
  const original = f.sync.getRecommendations
  f.sync.getRecommendations = async () => (await original()).map(song => ({ ...song, id: null }))
  await assert.rejects(runCloudSync(f.sync, { scheduledTrigger: true }), /Invalid NetEase recommendation IDs/)
  assert.deepEqual(f.calls, ['netease'])
  assert.equal(f.store.state.sync.lastSyncedDate, '2026-12-14')
})

test('morning fallback ignores stale jobs, conflicts and late successes even after a cooldown expires', async () => {
  const now = new Date('2026-12-15T00:12:00Z')
  const f = withYesterday(fixture(), '2026-12-14')
  const reviewDate = '2026-12-15'
  for (const extra of [{ reviewDate: '2026-12-14' }, { force: true }, { retryUnmatched: true }]) {
    assert.equal((await runCloudSync(f.sync, { reviewDate, ...extra }, now)).reason, 'invalid-review-request')
  }
  f.store.state.spotify.retryNotBefore = now.getTime() + 1
  assert.equal((await runCloudSync(f.sync, { reviewDate }, now)).reason, 'local-backoff')
  f.store.state.spotify.retryNotBefore = now.getTime()
  f.store.state.sync.lastSyncedDate = reviewDate
  f.store.state.sync.lastSuccessfulRun = policyFixture(reviewDate).state.sync.lastSuccessfulRun
  f.store.state.sync.lastSuccessfulRun.playlistId = config.playlistId
  assert.equal((await runCloudSync(f.sync, { reviewDate }, now)).reason, 'already-synced')
  assert.deepEqual(f.calls, [])
})

test('morning fallback rejects stale source data, then syncs once without changing name or visibility', async t => {
  const now = new Date('2026-12-15T00:12:00Z')
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  const f = withYesterday(fixture(), '2026-12-14')
  const options = { reviewDate: '2026-12-15' }
  const fetch = f.sync.getRecommendations
  let id = 22
  f.sync.getRecommendations = async () => [{ ...(await fetch())[0], id }]
  f.spotify.updatePlaylist = async (_, details) => assert.deepEqual(Object.keys(details), ['description'])
  assert.equal((await runCloudSync(f.sync, options, now)).reason, 'source-unchanged')
  id = 44
  assert.equal((await runCloudSync(f.sync, options, now)).ok, true)
  assert.equal((await runCloudSync(f.sync, options, now)).reason, 'already-synced')
  assert.deepEqual(f.calls, ['netease', 'netease', 'search', 'replace'])
})

test('late schedules and morning dispatches cannot start at noon, in the evening or after a date change', async () => {
  const reviewDate = '2026-12-16'
  for (const time of ['12:00:00', '18:30:00', '23:59:12']) {
    const now = new Date(reviewDate + 'T' + time + '+08:00')
    for (const options of [{ scheduledTrigger: true }, { recoveryOnly: true }, { reviewDate }]) {
      for (const expired of [false, true]) {
        const f = policyFixture('2026-12-14')
        if (expired) f.state.spotify.retryAfterUntil = now.getTime() - 1
        const run = await runCloudSync(f.sync, options, now)
        assert.equal(run.reason, 'after-daily-window')
        assert.deepEqual(f.calls, [])
        assert.match(cloudRunSummary(run), /No music-provider requests/)
      }
    }
  }
  const f = policyFixture('2026-12-14')
  assert.equal((await runCloudSync(f.sync, { reviewDate }, new Date('2026-12-17T07:12:00+08:00'))).reason, 'invalid-review-request')
  assert.equal((await runCloudSync(f.sync, { scheduledTrigger: true }, new Date('2026-12-16T00:28:10+08:00'))).reason, 'before-daily-window')
  assert.equal(f.calls.length, 0)
})

test('morning fallback still works after a missed day and is confined to 07:00 through 11:59', async () => {
  const reviewDate = '2026-12-16'
  const f = policyFixture('2026-12-14')
  for (const time of ['06:59:59', '07:00:00', '11:59:59', '12:00:00']) {
    const result = await runCloudSync(f.sync, { reviewDate }, new Date(reviewDate + 'T' + time + '+08:00'))
    assert.equal(result.matchedCount === 1, ['07:00:00', '11:59:59'].includes(time))
  }
  assert.equal(f.calls.length, 2)
})
