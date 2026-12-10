import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { classifySyncError, providerFailure } from './sync-errors.js'

const require = createRequire(import.meta.url)
let api

function loadApi() {
  if (!api) api = require('@neteasecloudmusicapienhanced/api')
  return api
}

const REQUEST_TIMEOUT_MS = 15_000

export async function getDailyRecommendations(cookie, { request, sleep = delay } = {}) {
  if (!cookie?.includes('MUSIC_U=')) {
    throw new Error('NetEase cookie must include MUSIC_U=…')
  }

  const recommend = request || loadApi().recommend_songs
  if (typeof recommend !== 'function') {
    throw new Error('The installed NetEase API does not expose recommend_songs')
  }

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await Promise.resolve().then(() => recommend({ cookie, timeout: REQUEST_TIMEOUT_MS }))
        .catch(error => { throw providerFailure('netease', error) })
      const body = response?.body || response
      if (body?.code !== 200) throw providerFailure('netease', { status: body?.code })
      const songs = body?.data?.dailySongs || body?.recommend || []
      if (!Array.isArray(songs) || songs.length === 0) {
        throw new Error('NetEase returned no daily recommendations; the cookie may be expired')
      }
      return songs
    } catch (error) {
      if (attempt || classifySyncError(error) !== 'provider-transient') throw error
      await sleep(2000)
    }
  }
}

export async function createQrLogin() {
  const netease = loadApi()
  const keyResponse = await netease.login_qr_key({ timestamp: Date.now(), timeout: REQUEST_TIMEOUT_MS })
  const key = keyResponse?.body?.data?.unikey
  if (!key) throw new Error('NetEase could not create a login QR code')

  const qrResponse = await netease.login_qr_create({
    key,
    qrimg: true,
    platform: 'web',
    timestamp: Date.now(),
    timeout: REQUEST_TIMEOUT_MS,
  })
  const qrimg = qrResponse?.body?.data?.qrimg
  if (!qrimg) throw new Error('NetEase returned an empty login QR code')
  return { key, qrimg }
}

export async function checkQrLogin(key) {
  const netease = loadApi()
  const response = await netease.login_qr_check({
    key,
    noCookie: true,
    timestamp: Date.now(),
    timeout: REQUEST_TIMEOUT_MS,
  })
  const body = response?.body || {}
  const cookie = body.cookie || (Array.isArray(response?.cookie) ? response.cookie.join(';') : '')
  return {
    code: Number(body.code || 0),
    message: body.message || body.msg || '',
    cookie,
  }
}
