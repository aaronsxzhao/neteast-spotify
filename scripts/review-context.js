import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decryptState } from '../src/cloud-state.js'

function githubCli() {
  if (process.env.DAILY_RELAY_GH_PATH) return process.env.DAILY_RELAY_GH_PATH
  try { return JSON.parse(readFileSync('.build-tools/tools.json', 'utf8')).gh || 'gh' }
  catch { return 'gh' }
}

export const repository = 'aaronsxzhao/neteast-spotify'
export const workflow = 'repos/' + repository + '/actions/workflows/daily-sync.yml'
export const timezone = 'Asia/Shanghai'

export function api(path, body) {
  const args = body ? ['--method', 'POST', '--input', '-'] : []
  const output = execFileSync(githubCli(), ['api', '--hostname', 'github.com', path, ...args], {
    encoding: 'utf8', stdio: 'pipe', timeout: 30_000, maxBuffer: 8_000_000,
    input: body && JSON.stringify(body),
  })
  if (!body) return JSON.parse(output)
}

export function checkLogin(request = api) {
  if (request('user').login !== repository.split('/')[0]) throw Error('Wrong identity')
}

export function readDestination({ owner, playlist }, request = api, directory = '.data') {
  if (!owner || !playlist) throw Error('Missing identity')
  const file = request('repos/' + repository + '/contents/state.enc?ref=daily-relay-state')
  const read = name => readFileSync(join(directory, name), 'utf8').trim()
  const cloud = decryptState(Buffer.from(file.content, 'base64').toString(), read('DAILY_RELAY_STATE_KEY.txt'))
  const local = JSON.parse(read('state.json'))
  if (local.spotify.profile?.id !== owner || local.sync.playlistId !== playlist ||
    cloud.sync.playlistId !== playlist || (cloud.sync.lastSuccessfulRun?.ownerId && cloud.sync.lastSuccessfulRun.ownerId !== owner) || (cloud.sync.ownerId && cloud.sync.ownerId !== owner) ||
    (cloud.sync.lastSuccessfulRun && cloud.sync.lastSuccessfulRun.playlistId !== playlist)) throw Error('Wrong destination')

  return { local, cloud }
}

export function inspection(options, request = api, now = Date.now()) {
  checkLogin(request)
  const active = request(workflow).state === 'active'
  const runs = request(workflow + '/runs?branch=main&per_page=100').workflow_runs
  const busy = runs.some(run => run.status !== 'completed')
  const { local, cloud } = readDestination(options, request)
  const pauses = [local, cloud].flatMap(({ spotify }) => [spotify.retryAfterUntil ?? 0, spotify.retryNotBefore ?? 0]).map(Number)
  if (!pauses.every(Number.isFinite)) throw Error('Unknown safety deadline')
  const until = Math.max(...pauses)
  return { sync: cloud.sync, active, busy, retryAt: until > now ? until : null,
    latest: runs.slice(0, 3).map(({ id, status, conclusion, created_at }) => ({ id, status, conclusion, created_at })) }
}
