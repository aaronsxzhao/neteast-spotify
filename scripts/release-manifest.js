import { createHash } from 'node:crypto'
import { releaseDetails, compareReleaseVersions } from '../src/release-channel.js'

export function publication(release, sourceCommit, cloudOnly, files, previous) {
  const details = releaseDetails(release, cloudOnly)
  if (!details?.cloud || details.sourceCommit !== sourceCommit || release.draft !== false ||
      release.assets.length !== files.size || (cloudOnly !== release.tag_name.startsWith('cloud-v'))) {
    throw Error('Release identity mismatch')
  }
  for (const [name, bytes] of files) {
    const asset = release.assets.find(a => a.name === name)
    if (asset?.state !== 'uploaded' || asset.size !== bytes.length ||
      asset.digest !== 'sha256:' + createHash('sha256').update(bytes).digest('hex')) throw Error('Remote checksum mismatch')
  }
  if (previous) {
    const prior = releaseDetails(previous.release, cloudOnly)
    if (previous.schema !== 1 || !prior || compareReleaseVersions(details.version, prior.version) <= 0) {
      throw Error('Refusing to replace an invalid or newer channel')
    }
  }
  const { tag_name, target_commitish, draft, assets } = release
  return { schema: 1, release: { tag_name, target_commitish, draft,
    assets: assets.map(({ name, browser_download_url, digest, size, state }) => ({ name, browser_download_url, digest, size, state })) } }
}
