import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cloudEntries } from '../src/installer-payload.js'
import { compareReleaseVersions, latestRelease, newerCloudRelease, readCloudRelease } from '../src/release-channel.js'
import { GitHubInstaller } from '../src/installer-github.js'

const version = '1.2.0-build.42.1'
const preceding = '1.2.0-build.9.1'
const sourceCommit = 'c'.repeat(40)
const base = 'https://github.com/aaronsxzhao/neteast-spotify/releases/download'
const index = 'https://api.github.com/repos/aaronsxzhao/neteast-spotify/releases?per_page=30'
const channel = 'https://raw.githubusercontent.com/aaronsxzhao/neteast-spotify/daily-relay-releases/latest.json'
const runtimeChannel = channel.replace('latest.json','cloud.json')
const bytes = JSON.stringify(await cloudEntries(process.cwd(), { build: { version, sourceCommit } }))
const asset = (version, suffix) => ({
  name: `Daily-Relay-${version}-${suffix}`,
  browser_download_url: `${base}/v${version}/Daily-Relay-${version}-${suffix}`,
  state: 'uploaded',
})
const cloudAsset = ({
  ...asset(version, 'cloud.json'), size: Buffer.byteLength(bytes),
  digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
})
function release(build = version, { draft = false, assets = [] } = {}) {
  return { tag_name: `v${build}`, target_commitish: sourceCommit, draft, prerelease: true,
    assets: [asset(build, 'macOS-arm64.zip'), asset(build, 'macOS-arm64.zip.sha256'), ...assets] }
}
const currentRelease = release(version, { assets: [cloudAsset] })

test('version lookup skips drafts, sorts build numbers and links only official artifacts', async () => {
  const calls = []
  const draft = release('1.2.0-build.100.1', { draft: true })
  const offsite = release('1.2.0-build.110.1')
  offsite.assets[0].browser_download_url = 'https://example.com/installer.zip'
  const fetchImpl = async url => {
    calls.push(url)
    if (url === channel) return new Response('', { status: 404 })
    return Response.json([offsite, draft, release(preceding), currentRelease])
  }
  const result = await latestRelease({ fetchImpl })
  assert.deepEqual(calls, [channel, index])
  assert.equal(result.version, version)
  assert.equal(result.installerUrl, currentRelease.assets[0].browser_download_url)
  assert.ok(compareReleaseVersions(preceding, version) < 0)
  assert.ok(compareReleaseVersions(version, '1.2.0') > 0)
  assert.ok(compareReleaseVersions(version, '1.2.0-build.42.2') < 0)
})

test('automatic selection only downloads a newer cloud release after opt-in and validates the digest and provenance', async () => {
  const requests = []
  const fetchImpl = async url => {
    requests.push(url)
    return url === channel ? Response.json({ schema: 1, release: currentRelease }) : new Response(bytes)
  }
  assert.equal(await newerCloudRelease({ version: preceding }, { fetchImpl }), null)
  assert.deepEqual(requests, [])
  assert.equal(await newerCloudRelease({ version, followReleases: true }, { fetchImpl }), null)
  assert.deepEqual(requests, [runtimeChannel, channel])
  const update = await newerCloudRelease({ version: preceding, followReleases: true }, { fetchImpl })
  assert.equal(update.release.sourceCommit, sourceCommit)
  assert.equal(update.entries.some(entry => entry.path === 'test/fixtures/november14-confirmed.json'), true)
  assert.deepEqual(requests, [runtimeChannel, channel, runtimeChannel, channel, cloudAsset.browser_download_url])
  await assert.rejects(readCloudRelease(update.release, { fetchImpl: async () => new Response(bytes + '\n') }), /checksum/)
  await assert.rejects(readCloudRelease({ ...update.release, sourceCommit: 'd'.repeat(40) }, { fetchImpl }), /provenance/)
})

test('installed cloud version and release catalog stay distinct in the update check', async () => {
  const github = new GitHubInstaller({ directory: '.', state: { installer: {
    deployed: true, repository: 'friend/daily-relay-123456', codeVersion: '1.2.0',
  } } }, '.', { releaseFetch: async () => Response.json([currentRelease]) })
  github.profile = async () => 'friend'
  github.cloudBuild = async () => ({ version: preceding, followReleases: true })
  const result = await github.checkVersions(version)
  assert.equal(result.latestVersion, version)
  assert.equal(result.deployedVersion, preceding)
  assert.equal(result.appUpdateAvailable, false)
  assert.equal(result.cloudUpdateAvailable, true)
  assert.equal(result.followReleases, true)
})

test('cloud-only release advances independently and is never offered as a Mac download', async () => {
  const { publication } = await import('../scripts/release-manifest.js')
  const asset = { ...cloudAsset, browser_download_url: cloudAsset.browser_download_url.replace('/v1.', '/cloud-v1.') }
  const row = { ...currentRelease, tag_name: 'cloud-v' + version, assets: [asset] }
  const files = new Map([[asset.name, Buffer.from(bytes)]])
  const descriptor = publication(row, sourceCommit, true, files)
  assert.throws(() => publication(row, sourceCommit, true, files, descriptor), /newer/)
  assert.throws(() => publication(row, sourceCommit, true, new Map([[asset.name, Buffer.from('modified')]])), /checksum/)
  assert.throws(() => publication(row, 'd'.repeat(40), true, files), /identity/)
  assert.throws(() => publication(row, sourceCommit, false, files), /identity/)
  const fetchImpl = async url => {
    if (url === runtimeChannel) return Response.json(descriptor)
    if (url === channel) return Response.json({ schema: 1, release: release(preceding) })
    if (url === asset.browser_download_url) return new Response(bytes)
    throw Error('unexpected request')
  }
  const update = await newerCloudRelease({ version: preceding, followReleases: true }, { fetchImpl })
  assert.equal(update.release.sourceCommit, sourceCommit)
  assert.equal(update.release.installerUrl, undefined)
  assert.equal((await latestRelease({fetchImpl})).version, preceding)
  const github = new GitHubInstaller({ state: {}, directory: '.' }, '.', { releaseFetch: fetchImpl })
  const status = await github.checkVersions(preceding)
  assert.equal(status.latestVersion, preceding)
  assert.equal(status.latestCloudVersion, version)
  assert.equal(status.appUpdateAvailable, false)
  assert.equal(status.cloudUpdateAvailable, true)
  const indexOnly = async url => url === index ? Response.json([row]) : new Response('', {status:404})
  assert.equal(await latestRelease({fetchImpl:indexOnly}), null)
})

test('the installed schedule adapts the hour field and fails on missing or ambiguous schedules', async () => {
  const { installedWorkflow } = await import('../src/installer-payload.js')
  const source = "    - cron: '7,23 1-4 * * *'"
  assert.equal(installedWorkflow(source), "    - cron: '7,23 * * * *'")
  assert.throws(() => installedWorkflow(source + '\n' + source))
  assert.throws(() => installedWorkflow('no schedule'))
})

test('delivery check distinguishes a cancelled installer from a current cloud tag and detects asset drift', async () => {
  const { delivery } = await import('../scripts/review-delivery.js')
  const asset = { ...cloudAsset, browser_download_url: cloudAsset.browser_download_url.replace('/v1.', '/cloud-v1.') }
  const runtime = { ...currentRelease, tag_name: 'cloud-v' + version, assets: [asset] }
  let changed = false
  const request = path => {
    if (path === 'user') return { login: 'aaronsxzhao' }
    if (path.includes('/git/ref/')) return { object: { sha: sourceCommit } }
    if (path.includes('release-macos.yml')) return { workflow_runs: [{ id: 5, head_sha: sourceCommit }] }
    if (path.endsWith('/jobs')) return { jobs: [{ name: 'release', conclusion: 'cancelled' }] }
    if (path.includes('contents?')) return [{ name: 'cloud.json' }]
    if (path.includes('contents/cloud.json')) return { content: Buffer.from(JSON.stringify({ schema: 1, release: runtime })).toString('base64') }
    if (path.includes('/tags/')) return changed ? { ...runtime, assets: [{ ...asset, size: 1 }] } : runtime
    throw Error('unexpected request')
  }
  const result = delivery(request)
  assert.equal(result.runtime.status, 'current')
  assert.equal(result.mac.status, 'missing')
  assert.equal(result.jobs[0].conclusion, 'cancelled')
  changed = true
  assert.equal(delivery(request).runtime.status, 'mismatch')
})
