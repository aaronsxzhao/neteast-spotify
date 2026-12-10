export const HOST = process.env.HOST || '127.0.0.1'
export const PORT = Number(process.env.PORT || 8787)
export const APP_ORIGIN = process.env.APP_ORIGIN || `http://${HOST}:${PORT}`
export const SPOTIFY_REDIRECT_URI = `${APP_ORIGIN}/auth/spotify/callback`

export const DEFAULT_SETTINGS = {
  spotifyClientId: '',
  neteaseCookie: '',
  playlistName: 'NetEase Daily',
  playlistPublic: false,
  scheduleEnabled: true,
  scheduleHour: 8,
  timezone: 'Asia/Shanghai',
}

export function dateInTimezone(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function hourInTimezone(timezone, date = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, hour: '2-digit', hourCycle: 'h23',
  }).format(date))
}

// Migrate the original default without overwriting other users' custom names.
export function resolvePlaylistName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  return !name || name === 'NetEase Daily Recommendations' ? DEFAULT_SETTINGS.playlistName : name
}

export const SPOTIFY_SCOPES = [
  'playlist-modify-private',
  'playlist-modify-public',
  'ugc-image-upload',
  'user-read-private',
]
