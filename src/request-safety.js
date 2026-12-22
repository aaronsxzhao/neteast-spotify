const NETWORK_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
  'EPIPE', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'])
export function safeNetworkDiagnostic(error) {
  const nested = error?.cause?.errors
  const code = [error?.code, error?.cause?.code, ...(Array.isArray(nested) ? nested.map(e => e?.code) : [])]
    .find(code => NETWORK_CODES.has(code))
  return code || (['AbortError', 'TimeoutError'].includes(error?.name) ? error.name : 'UNKNOWN_NETWORK_ERROR')
}

// Keep only bounded diagnostic categories and hexadecimal request identifiers.
// Raw response bodies, arbitrary headers, URLs and credentials never enter logs.
export function safeResponseDiagnostic(response, operation, at) {
  const get = name => String(response.headers?.get(name) || '')
  const gateway = ['envoy','edgeproxy','google','cloudflare','nginx','varnish','fastly']
    .filter(name => new RegExp(name, 'i').test(get('server') + ' ' + get('via')))
  const ids = {}
  for (const name of ['x-request-id','spotify-request-id','x-spotify-trace-id','cf-ray']) {
    const value = get(name)
    if (/^[a-f0-9-]{16,128}$/i.test(value)) ids[name] = value
  }
  const contentType = get('content-type').toLowerCase()
  return { status: response.status, operation, at, gateway,
    bodyType: contentType.includes('json') ? 'json' : contentType.includes('html') ? 'html' : contentType.startsWith('text/') ? 'text' : 'other',
    ...(Object.keys(ids).length ? { requestIds: ids } : {}),
    ...(response.headers?.get('retry-after') ? { retryAt: retryDeadline(get('retry-after'), at) } : {}) }
}

const HOUR = 60 * 60_000

// Retire only the old application's 60/hour pause. Provider and network
// deadlines, reservations and query checkpoints must survive the upgrade.
export async function migrateRequestBudget(store) {
  if (store.state.spotify.budgetPolicyVersion === 2) return
  await store.update(state => {
    if (state.spotify.pauseReason === 'request-budget') {
      delete state.spotify.retryNotBefore
      delete state.spotify.pauseReason
    }
    state.spotify.budgetPolicyVersion = 2
  })
}

export function pauseError(reason, until, status) {
  return Object.assign(new Error(reason), { name: 'SyncPaused', pauseReason: reason, retryAt: until, status })
}

export function retryDeadline(value, now, fallbackSeconds = 60) {
  const seconds = String(value ?? '').trim() ? Number(value) : NaN
  const date = Number.isFinite(seconds) ? now + Math.max(0, seconds) * 1000 : Date.parse(value)
  return Number.isFinite(date) && date > now ? date : now + fallbackSeconds * 1000
}

// These are our conservative limits, NOT a claim about Spotify's quota.
// Persist reservations BEFORE requests so fresh runners cannot reset budgets.
export class RequestSafety {
  constructor(store, { reserveRequest, sleep, now = Date.now, minIntervalMs = 6000, maxPerRun = 300, maxPerHour = Infinity,
    maxPerWindow = 5, windowMs = 30_000 } = {}) {
    this.store = store
    this.reserveRequest = reserveRequest
    this.sleep = sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)))
    this.now = now
    this.minIntervalMs = minIntervalMs
    this.maxPerRun = maxPerRun
    this.maxPerHour = maxPerHour
    this.maxPerWindow = maxPerWindow
    this.windowMs = windowMs
    if (![maxPerHour, maxPerRun].every(limit => limit === Infinity || (Number.isSafeInteger(limit) && limit >= 0)) ||
      !Number.isSafeInteger(maxPerWindow) || maxPerWindow < 1 || !Number.isFinite(windowMs) || windowMs <= 0 ||
      !Number.isFinite(minIntervalMs) || minIntervalMs < 0) throw new RangeError('Invalid Spotify pacing')
    this.sent = []
    this.beginRun()
    this.queue = Promise.resolve()
  }

  beginRun() {
    this.stats = { requests: 0, cacheHits: 0, retries: 0, lastStatus: null, lastOperation: null }
  }

  check() {
    const state = this.store.state.spotify
    const now = this.now()
    if (state.retryAfterUntil > now) throw pauseError('provider-cooldown', state.retryAfterUntil, 429)
    if (state.retryNotBefore > now) throw pauseError(state.pauseReason || 'local-backoff', state.retryNotBefore)
  }

  async backoff(reason, until, failures) {
    await this.store.update(state => {
      state.spotify.retryNotBefore = Math.max(state.spotify.retryNotBefore || 0, until)
      state.spotify.pauseReason = reason
      if (failures) state.spotify.transientFailures = failures
    })
    return pauseError(reason, this.store.state.spotify.retryNotBefore)
  }

  async transient(status, retryAfter) {
    const failures = (this.store.state.spotify.transientFailures || 0) + 1
    const until = Math.max(this.now() + Math.min(4 * HOUR, 15 * 60_000 * 2 ** Math.min(failures - 1, 4)),
      retryAfter ? retryDeadline(retryAfter, this.now()) : 0)
    const error = await this.backoff('transient-backoff', until, failures)
    error.status = status
    return error
  }

  fetch(fetchImpl, url, options, beforeSend) {
    const operation = this.queue.then(() => this.fetchWithRetries(fetchImpl, url, options, beforeSend))
    this.queue = operation.catch(() => {})
    return operation
  }

  async fetchWithRetries(fetchImpl, url, options, beforeSend) {
    // Retry only reads: a timed-out token rotation or playlist POST may have
    // already taken effect. Never replay these ambiguous writes automatically.
    const readOnly = ['GET', 'HEAD'].includes((options?.method || 'GET').toUpperCase())
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await this.sendOnce(fetchImpl, url, options, beforeSend)
        if (this.store.state.spotify.pauseReason === 'transient-retry') {
          await this.store.update(state => {
            if (state.spotify.pauseReason === 'transient-retry' && state.spotify.retryNotBefore <= this.now()) {
              delete state.spotify.retryNotBefore
              delete state.spotify.pauseReason
            }
          })
        }
        return response
      } catch (error) {
        if (!error.transient) throw error // In particular: never retry a 429.
        const until = Math.max(this.now() + [2000, 8000][Math.min(attempt, 1)],
          error.retryAfter ? retryDeadline(error.retryAfter, this.now()) : 0)
        if (!readOnly || attempt >= 2 || until - this.now() > 60_000) {
          const paused = await this.transient(error.status, error.retryAfter)
          if (error.networkCode) paused.networkCode = error.networkCode
          throw paused
        }
        // Persist BEFORE waiting: crashes/new runners cannot bypass the wait.
        await this.backoff('transient-retry', until)
        this.stats.retries++
        await this.sleep(Math.max(0, until - this.now()))
      }
    }
  }

  // Both a reservation and an actual send must satisfy the pacing rules.
  // Recalculate on wake: timers can wake early or another pause may appear.
  async reserve() {
    for (;;) {
      this.check()
      const now = this.now()
      const previous = this.store.state.spotify.requestTimes || []
      if (!Array.isArray(previous) || !previous.every(Number.isFinite)) throw new Error('Invalid Spotify request history')
      const recent = previous.filter(t => t > now - Math.max(HOUR, this.windowMs, this.minIntervalMs)).sort((a, b) => a - b)
      const due = times => Math.max((times.at(-1) ?? -Infinity) + this.minIntervalMs,
        (times.at(-this.maxPerWindow) ?? -Infinity) + this.windowMs)
      const wait = Math.max(due(recent), due(this.sent)) - now
      if (wait > 0) {
        await this.sleep(wait)
        continue
      }
      if (this.stats.requests >= this.maxPerRun) throw await this.backoff('run-budget', now + 15 * 60_000)
      const hourly = recent.filter(t => t > now - HOUR)
      if (hourly.length >= this.maxPerHour) {
        throw await this.backoff('request-budget', Math.max(now + 15 * 60_000, (hourly.at(-this.maxPerHour) ?? now) + HOUR))
      }
      await this.store.update(state => { state.spotify.requestTimes = [...recent, now] })
      this.check()
      this.sent.push(this.now())
      if (this.sent.length > this.maxPerWindow) this.sent.shift()
      return
    }
  }

  async sendOnce(fetchImpl, url, options, beforeSend) {
    beforeSend?.()
    await this.reserve()
    // A login may change while waiting for a slot or persisting its reservation.
    // A cancelled reservation stays counted. Never retry a failed identity guard.
    beforeSend?.()
    this.reserveRequest?.()
    this.stats.requests++
    this.stats.lastOperation = url.includes('/api/token') ? 'authorization' : url.includes('/search?') ? 'search' : 'playlist-or-profile'
    let response
    this.stats.lastStatus = null
    try { response = await fetchImpl(url, options) }
    catch (error) {
      const networkCode = safeNetworkDiagnostic(error)
      // Store only controlled codes and endpoint categories, never messages,
      // request headers, URLs, token bodies or arbitrary nested error data.
      const diagnostic = { code: networkCode, operation: this.stats.lastOperation, at: this.now() }
      this.stats.lastNetworkError = diagnostic
      await this.store.update(state => { state.spotify.lastNetworkError = diagnostic })
      throw Object.assign(new Error('network-error'), { transient: true, networkCode })
    }
    this.stats.lastStatus = response.status
    if (response.status === 429) {
      const until = retryDeadline(response.headers?.get('retry-after'), this.now())
      await this.store.update(state => {
        state.spotify.retryAfterUntil = Math.max(state.spotify.retryAfterUntil || 0, until)
      })
      throw pauseError('provider-cooldown', this.store.state.spotify.retryAfterUntil, 429)
    }
    if (response.status >= 500) {
      const diagnostic = safeResponseDiagnostic(response, this.stats.lastOperation, this.now())
      this.stats.lastHttpError = diagnostic
      await this.store.update(state => { state.spotify.lastHttpError = diagnostic })
      throw Object.assign(new Error('provider-error'), {
        transient: true, status: response.status, retryAfter: response.headers?.get('retry-after'),
      })
    }
    if (response.ok && this.store.state.spotify.transientFailures) {
      await this.store.update(state => { state.spotify.transientFailures = 0 })
    }
    return response
  }
}
