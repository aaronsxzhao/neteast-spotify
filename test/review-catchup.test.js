import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encryptState } from '../src/cloud-state.js'
import { reviewCatchup } from '../scripts/review-catchup.js'

const date = '2026-12-15'
const now = () => new Date(date + 'T07:12:00+08:00')
const key = 'a8'.repeat(32)
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'relay-review-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const options = { date, owner: 'verified', playlist: 'daily' }
  const local = { sync: { playlistId: 'daily' }, spotify: { profile: { id: 'verified' } } }
  const cloud = { sync: { playlistId: 'daily', lastSyncedDate: '2026-12-14' }, spotify: {} }
  const github = { login: 'aaronsxzhao', state: 'active', workflow_runs: [{ status: 'completed' }] }
  const posts = []
  const request = (path, body) => {
    if (body) {
      posts.push({ path, body })
      if (github.timeout) throw Error('unknown POST result')
      return
    }
    if (path.includes('/contents/')) return { content: Buffer.from(encryptState(cloud, key)).toString('base64') }
    return github
  }
  writeFileSync(join(directory, 'DAILY_RELAY_STATE_KEY.txt'), key)
  const check = overrides => {
    writeFileSync(join(directory, 'state.json'), JSON.stringify(local))
    return reviewCatchup({ ...options, ...overrides }, { request, directory, now }).reason
  }
  return { check, github, posts, local, cloud }
}

test('morning review defaults to read-only and reserves just one dated non-forced dispatch', t => {
  const { check, posts } = fixture(t)
  assert.equal(check(), 'eligible-dry-run')
  assert.equal(posts.length, 0)
  assert.equal(check({ dispatch: true }), 'submitted')
  assert.equal(check({ dispatch: true }), 'already-attempted')
  assert.deepEqual(posts, [{
    path: 'repos/aaronsxzhao/neteast-spotify/actions/workflows/daily-sync.yml/dispatches',
    body: { ref: 'main', inputs: { review_date: date, force: false, retry_unmatched: false } },
  }])
})

test('timeout after dispatch keeps the reservation across a repeat of the same review', t => {
  const { check, github, posts } = fixture(t)
  github.timeout = true
  assert.equal(check({ dispatch: true }), 'dispatch-unconfirmed')
  assert.equal(check({ dispatch: true }), 'already-attempted')
  assert.equal(posts.length, 1)
})

test('wrong account, foreign playlist or missing identity cannot submit a morning run', t => {
  const { check, github, cloud, posts } = fixture(t)
  assert.throws(() => check({ dispatch: true, owner: 'other' }), /destination/)
  assert.throws(() => check({ dispatch: true, playlist: '' }), /identity/)
  cloud.sync.playlistId = 'other'
  assert.throws(() => check({ dispatch: true }), /destination/)
  github.login = 'another-user'
  assert.throws(() => check({ dispatch: true }), /identity/)
  assert.equal(posts.length, 0)
})

test('morning checks honor local and cloud pauses, active workflows, dates and actual successes', t => {
  const { check, github, posts, cloud, local } = fixture(t)
  const run = () => check({ dispatch: true })
  assert.equal(check({ date: '2026-12-14', dispatch: true }), 'outside-review-window')
  github.state = 'disabled_manually'
  assert.equal(run(), 'workflow-disabled')
  github.state = 'active'
  github.workflow_runs.push({ status: 'queued' })
  assert.equal(run(), 'workflow-busy')
  github.workflow_runs.pop()
  for (const state of [local, cloud]) {
    state.spotify.retryAfterUntil = now().getTime() + 60000
    assert.equal(run(), 'provider-cooldown')
    delete state.spotify.retryAfterUntil
    state.spotify.retryNotBefore = now().getTime() + 60000
    assert.equal(run(), 'local-backoff')
    delete state.spotify.retryNotBefore
  }
  cloud.sync.lastSuccessfulRun = { ok: true, date, playlistId: 'daily', matchedCount: 1,
    sourceCount: 1, matches: [{ source: { id: 1 }, spotify: { id: 'x' } }], unmatched: [] }
  assert.equal(run(), 'already-synced')
  assert.equal(posts.length, 0)
})

test('morning helper never calls GitHub outside the same Beijing morning', () => {
  for (const time of ['00:28:10', '06:59:59', '12:00:00', '18:30:00', '23:59:12']) {
    const result = reviewCatchup({ date, owner: 'verified', playlist: 'daily', dispatch: true },
      { now: () => new Date(date + 'T' + time + '+08:00'), request: () => assert.fail('network call') })
    assert.equal(result.reason, 'outside-review-window')
  }
})
