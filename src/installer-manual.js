import { InstallerError } from './installer-github.js'

export function localSyncAllowed(state) {
  return !state.installer?.repository && !state.installer?.deployed && !state.installer?.maintenance
}

export async function runManualSync(store, spotify, getRecommendations, onProgress) {
  if (!localSyncAllowed(store.state)) throw new InstallerError('云端已接管或正在配置，请使用云端同步，或先完成云端配置。')
  if (!store.state.settings.neteaseCookie || !store.state.spotify.refreshToken || !store.state.settings.spotifyClientId) {
    throw new InstallerError('请先连接网易云和 Spotify。')
  }
  const { SyncService } = await import('./sync.js')
  await store.update(state => {
    state.settings.scheduleEnabled = false
    if (!state.sync.playlistId) state.settings.playlistPublic = false
  })
  return new SyncService(store, spotify, getRecommendations, onProgress).run({
    requireExistingPlaylist: Boolean(store.state.sync.playlistId),
  })
}
