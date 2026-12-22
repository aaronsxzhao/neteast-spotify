import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { cloudEntries } from '../src/installer-payload.js'
import { publication } from './release-manifest.js'
import { releaseChannelBranch, releaseChannelFile, cloudChannelFile } from '../src/release-channel.js'

const repository = 'aaronsxzhao/neteast-spotify'
if (process.env.GITHUB_REPOSITORY !== repository || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Release publishing is limited to the maintainer main branch')
const cloudOnly = process.argv.includes('--cloud-only')
const versionBase = JSON.parse(await readFile('package.json', 'utf8')).version
const release = cloudOnly ? { sourceCommit: process.env.GITHUB_SHA, version: versionBase + '-build.' + process.env.BUILD_SEQUENCE }
  : JSON.parse(await readFile('dist/release.json', 'utf8'))
if (!/^[a-f0-9]{40}$/.test(release.sourceCommit) || release.sourceCommit !== process.env.GITHUB_SHA ||
    (!cloudOnly && release.architecture !== 'arm64') || !/^\d+\.\d+\.\d+-build\.\d+\.\d+$/.test(release.version)) throw Error('Release provenance mismatch')
if (!cloudOnly) {
  const checksum = createHash('sha256').update(await readFile(release.zip)).digest('hex')
  if (checksum !== release.sha256 || (await readFile(release.checksum, 'utf8')).trim() !== checksum + '  ' + path.basename(release.zip)) {
    throw Error('Installer checksum mismatch')
  }
}
await mkdir('dist', { recursive: true })
const cli = cloudOnly ? 'gh' : JSON.parse(await readFile('.build-tools/tools.json', 'utf8')).gh
const gh = (args, input) => execFileSync(cli, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim()
const api = (endpoint, { method = 'GET', data, missing = false } = {}) => {
  try {
    const args = ['api', `repos/${repository}/${endpoint}`, '--method', method]
    if (data) args.push('--input', '-')
    return JSON.parse(gh(args, data && JSON.stringify(data)))
  } catch (error) {
    if (missing && /HTTP 404/.test(error.stderr || '')) return null
    throw error
  }
}
const head = () => gh(['api', `repos/${repository}/git/ref/heads/main`, '--jq', '.object.sha'])
if (head() !== release.sourceCommit) {
  console.log('A newer main commit exists; its build will publish. Skipping obsolete release.')
} else {
  const tag = (cloudOnly ? 'cloud-v' : 'v') + release.version
  const notes = cloudOnly ? 'Daily Relay 云端运行包，供已启用自动更新的工作流使用。源代码 ' + release.sourceCommit +
    '\n\n[下载 macOS 安装包](https://github.com/' + repository + '/releases?q=macOS)' : `## macOS 自助安装包（内测）\n\n源代码提交：${release.sourceCommit}\n\n下载 ZIP（不要下载 Source code），解压打开 Daily Relay.app。仅支持 Apple Silicon、macOS 13+；未经过 Apple 公证。\n\n新用户：扫码连接网易云 → 按指引创建自己的 Spotify 应用并授权 → GitHub 授权 → 开启每日同步。\n\n老用户：先在旧助手中点「退出安装助手」，打开新版，再点「用此安装包更新云端程序」。保留账号、歌单、封面与冷却状态，不自动发起同步。请勿删除本机配置目录。\n\n通过：完整回归测试、隔离云端部署测试、包内依赖和空白账号启动检查。模拟测试不替代每位用户的真实授权验收。\n\nSHA-256：\`${release.sha256}\`\n\n[安装说明](https://github.com/${repository}/blob/${release.sourceCommit}/docs/friend-installer.md)\n`
  const notesPath = path.resolve('dist/release-notes.md')
  const cloudPath = path.resolve('dist', `Daily-Relay-${release.version}-cloud.json`)
  const { version, sourceCommit } = release
  const entries = await cloudEntries(process.cwd(), { build: { version, sourceCommit } })
  await writeFile(cloudPath, JSON.stringify(entries))
  const recovery = process.env.DAILY_RELAY_RECOVERY_RUN
  if (recovery && (!/^\d+$/.test(recovery) || cloudOnly || apiOwner() !== repository.split('/')[0])) throw Error('Invalid recovery account')
  function apiOwner() { return gh(['api', 'user', '--jq', '.login']) }
  await writeFile(notesPath, notes + (recovery ? '\n本次安装包由维护者在本地 Apple Silicon Mac 按相同提交和测试流程构建。[原任务](https://github.com/' + repository + '/actions/runs/' + recovery + ') 未能分配到机器。\n' : ''))
  // Assets are present before the draft is made public. Never modify an old
  // release's files; reruns get a separate build-attempt version.
  const paths = cloudOnly ? [cloudPath] : [release.zip, release.checksum, cloudPath]
  const files = new Map(await Promise.all(paths.map(async f => [path.basename(f), await readFile(f)])))
  const title = 'Daily Relay ' + release.version + (cloudOnly ? ' · 云端运行包' : ' · macOS 自助安装版')
  gh(['release', 'create', tag, ...paths, '--repo', repository, '--target', release.sourceCommit,
    '--title', title, '--notes-file', notesPath, '--draft', '--prerelease'])
  if (head() !== sourceCommit) throw Error('Main advanced while uploading. Retaining unpublished draft.')
  gh(['release', 'edit', tag, '--repo', repository, '--draft=false'])
  const published = api(`releases/tags/${tag}`)
  publication(published, sourceCommit, cloudOnly, files)
  if (!api(`git/ref/heads/${releaseChannelBranch}`, { missing: true })) {
    api('git/refs', { method: 'POST', data: { ref: `refs/heads/${releaseChannelBranch}`, sha: sourceCommit } })
  }
  const channel = 'contents/' + (cloudOnly ? cloudChannelFile : releaseChannelFile)
  const previous = api(`${channel}?ref=${releaseChannelBranch}`, { missing: true })
  const descriptor = publication(published, sourceCommit, cloudOnly, files,
    previous && JSON.parse(Buffer.from(previous.content, 'base64').toString()))
  if (head() !== sourceCommit) throw Error('Main advanced. Retaining previous channel.')
  api(channel, { method: 'PUT', data: { message: `Publish Daily Relay update channel for ${tag}`, branch: releaseChannelBranch,
    ...(previous ? { sha: previous.sha } : {}), content: Buffer.from(JSON.stringify(descriptor, null, 2) + '\n').toString('base64') } })
  console.log(`Published https://github.com/${repository}/releases/tag/${tag}`)
}
