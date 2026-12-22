import { createHash } from 'node:crypto'
import path from 'node:path'

const repository = 'aaronsxzhao/neteast-spotify'
export const releaseChannelBranch = 'daily-relay-releases'
export const releaseChannelFile = 'latest.json'
export const cloudChannelFile = 'cloud.json'
const channelUrl = file => 'https://raw.githubusercontent.com/' + repository + '/' + releaseChannelBranch + '/' + file
const releasesUrl = `https://api.github.com/repos/${repository}/releases?per_page=30`
const buildPattern = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-build\.(\d{1,7})\.(\d{1,5}))?$/
const sha = /^[a-f0-9]{40}$/
const digest = /^sha256:[a-f0-9]{64}$/
const maximumPayloadBytes = 12 * 1024 * 1024

export function validatePayload(entries) {
  const names = new Set(entries.map(entry => entry.path))
  for (const entry of entries) {
    if (!entry.path.endsWith('.js')) continue
    for (const match of entry.content.matchAll(/(?:from\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(entry.path), match[1]))
      if (!names.has(target)) throw new Error(`Incomplete cloud payload: ${entry.path} requires ${target}`)
    }
  }
}

export function compareReleaseVersions(left, right) {
  const parse = version => String(version || '').match(buildPattern)?.slice(1).map(part => Number(part || 0))
  const a = parse(left), b = parse(right)
  if (!a || !b) throw new Error('Unrecognized Daily Relay version')
  return a.map((part, i) => part - b[i]).find(Boolean) || 0
}

export function releaseDetails(release, cloudOnly = false) {
  if (typeof release?.tag_name !== 'string') return null
  const separate = release.tag_name.startsWith('cloud-v')
  if (separate && !cloudOnly) return null
  const prefix = separate ? 'cloud-v' : 'v'
  const version = release.tag_name.slice(prefix.length)
  if (release.draft || !version?.includes('-build.') || !buildPattern.test(version) ||
    release.tag_name !== prefix + version || !Array.isArray(release.assets)) return null
  const url = `https://github.com/${repository}/releases/tag/${release.tag_name}`
  const download = name => {
    const expected = `https://github.com/${repository}/releases/download/${release.tag_name}/${name}`
    return release.assets.find(asset => asset.name === name && asset.state === 'uploaded' && asset.browser_download_url === expected)
  }
  const zip = download(`Daily-Relay-${version}-macOS-arm64.zip`)
  if (separate ? release.assets.length !== 1 : (!zip || !download(`${zip.name}.sha256`))) return null
  const cloud = download(`Daily-Relay-${version}-cloud.json`)
  return { version, url, installerUrl: zip?.browser_download_url, sourceCommit: sha.test(release.target_commitish) ? release.target_commitish : null,
    cloud: cloud && digest.test(cloud.digest) && cloud.size > 0 && cloud.size <= maximumPayloadBytes
      ? { url: cloud.browser_download_url, digest: cloud.digest, size: cloud.size } : null }
}

export async function latestRelease({ fetchImpl = fetch, cloudOnly = false } = {}) {
  const compatible = release => release && (!cloudOnly || (release.cloud && release.sourceCommit))
  // Published with the release so public checks are independent of the
  // anonymous REST API quota shared by networks and hosted runners.
  for (const file of cloudOnly ? [cloudChannelFile, releaseChannelFile] : [releaseChannelFile]) try {
    const response = await fetchImpl(channelUrl(file), { redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (response.ok) {
      const data = await response.json()
      const release = data?.schema === 1 && releaseDetails(data.release, cloudOnly)
      if (compatible(release)) return release
    }
  } catch { /* Older publications or a temporary channel outage use the index. */ }
  const response = await fetchImpl(releasesUrl, { redirect: 'error', signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`Release index unavailable (${response.status})`)
  const data = await response.json()
  if (!Array.isArray(data)) throw new Error('Invalid release index')
  return data.map(r => releaseDetails(r, cloudOnly)).filter(compatible)
    .sort((a, b) => compareReleaseVersions(b.version, a.version))[0] || null
}

const managedPath = /^(?:package\.json|pnpm-lock\.yaml|daily-relay-build\.json|\.github\/workflows\/daily-sync\.yml|src\/[\w-]+\.js|scripts\/prepare-cloud-runtime\.js|test\/[\w-]+\.test\.js|test\/fixtures\/[\w-]+\.json)$/

export async function readCloudRelease(release, { fetchImpl = fetch } = {}) {
  if (!release?.cloud || !sha.test(release.sourceCommit)) throw new Error('No verified cloud package for this release')
  const response = await fetchImpl(release.cloud.url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`Cloud download unavailable (${response.status})`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length !== release.cloud.size || `sha256:${createHash('sha256').update(bytes).digest('hex')}` !== release.cloud.digest) {
    throw new Error('Cloud package checksum mismatch')
  }
  const entries = JSON.parse(bytes.toString('utf8'))
  if (!Array.isArray(entries) || entries.some(entry => !managedPath.test(entry?.path) ||
    entry.mode !== '100644' || entry.type !== 'blob' || typeof entry.content !== 'string')) throw new Error('Invalid cloud package files')
  const files = new Map(entries.map(entry => [entry.path, entry]))
  if (files.size !== entries.length || !['package.json', 'pnpm-lock.yaml', 'src/cloud-run.js',
    'scripts/prepare-cloud-runtime.js', '.github/workflows/daily-sync.yml', 'daily-relay-build.json']
    .every(name => files.has(name))) throw new Error('Incomplete cloud package')
  const metadata = JSON.parse(files.get('daily-relay-build.json').content)
  const payload = entries.filter(entry => entry.path !== 'daily-relay-build.json')
  if (metadata.version !== release.version || metadata.sourceCommit !== release.sourceCommit ||
    metadata.payloadSha256 !== createHash('sha256').update(JSON.stringify(payload)).digest('hex')) throw new Error('Cloud package provenance mismatch')
  validatePayload(entries)
  return entries
}

export async function newerCloudRelease(installed, options = {}) {
  if (installed?.followReleases !== true) return null
  const release = await latestRelease({ ...options, cloudOnly: true })
  if (!release || compareReleaseVersions(release.version, installed.version) <= 0) return null
  return { release, entries: await readCloudRelease(release, options) }
}
