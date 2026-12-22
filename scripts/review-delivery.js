// Read the two published descriptors at one immutable channel commit.
// Compare each to main separately, even if the macOS queue is unavailable.
import { pathToFileURL } from 'node:url'
import { api, repository, checkLogin } from './review-context.js'
import { releaseChannelBranch, releaseChannelFile, cloudChannelFile, releaseDetails } from '../src/release-channel.js'

export function delivery(request = api) {
  checkLogin(request)
  const base = 'repos/' + repository + '/'
  const main = request(base + 'git/ref/heads/main').object.sha
  const ref = request(base + 'git/ref/heads/' + releaseChannelBranch).object.sha
  const runs = request(base + 'actions/workflows/release-macos.yml/runs?branch=main&per_page=10').workflow_runs
  const run = runs.find(r => r.head_sha === main)
  const jobs = run ? request(base + 'actions/runs/' + run.id + '/jobs').jobs : []
  const channels = request(base + 'contents?ref=' + ref)
  const inspect = (file, cloud) => {
    if (!channels.some(f => f.name === file)) return { status: 'missing' }
    const response = request(base + 'contents/' + file + '?ref=' + ref)
    const descriptor = JSON.parse(Buffer.from(response.content, 'base64').toString())
    const release = descriptor.schema === 1 && releaseDetails(descriptor.release, cloud)
    if (!release?.sourceCommit || !release.cloud) return { status: 'invalid' }
    const published = request(base + 'releases/tags/' + descriptor.release.tag_name)
    const live = releaseDetails(published, cloud)
    const assets = descriptor.release.assets
    if (!live || live.sourceCommit !== release.sourceCommit || published.assets.length !== assets.length ||
      !assets.every(a => published.assets.some(p => p.name === a.name && p.digest === a.digest &&
        p.size === a.size && p.browser_download_url === a.browser_download_url && p.state === 'uploaded'))) {
      return { status: 'mismatch' }
    }
    return { status: main === release.sourceCommit ? 'current' : 'behind', sourceCommit: release.sourceCommit,
      version: release.version, url: release.url }
  }
  return { main, run: run?.html_url, jobs: jobs.map(({ name, status, conclusion }) => ({ name, status, conclusion })),
    runtime: inspect(cloudChannelFile, true), mac: inspect(releaseChannelFile, false) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = delivery()
    console.log(JSON.stringify(result))
    if (result.runtime.status !== 'current' || result.mac.status !== 'current') process.exitCode = 2
  } catch {
    console.error('Unable to verify release channels. Check GitHub CLI, account and metadata.')
    process.exitCode = 1
  }
}
