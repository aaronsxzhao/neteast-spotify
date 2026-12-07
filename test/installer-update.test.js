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
  assert.deepEqual(requests, [channel])
  const update = await newerCloudRelease({ version: preceding, followReleases: true }, { fetchImpl })
  assert.equal(update.release.sourceCommit, sourceCommit)
  assert.equal(update.entries.some(entry => entry.path === 'test/fixtures/november14-confirmed.json'), true)
  assert.deepEqual(requests, [channel, channel, cloudAsset.browser_download_url])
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
