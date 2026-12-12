import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DEFAULT_SETTINGS, resolvePlaylistName } from './config.js'

const EMPTY_STATE = {
  settings: DEFAULT_SETTINGS,
  spotify: {},
  sync: { history: [] },
}

export class Store {
  #state = structuredClone(EMPTY_STATE)
  #queue = Promise.resolve()

  constructor({ directory = process.env.DAILY_RELAY_DATA_DIR || path.resolve('.data') } = {}) {
    this.directory = path.resolve(directory)
    this.statePath = path.join(this.directory, 'state.json')
    this.tempPath = path.join(this.directory, 'state.tmp.json')
  }

  async load() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    try {
      const saved = JSON.parse(await readFile(this.statePath, 'utf8'))
      this.#state = {
        ...structuredClone(EMPTY_STATE),
        ...saved,
        settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}), playlistName: resolvePlaylistName(saved.settings?.playlistName) },
        spotify: { ...(saved.spotify || {}) },
        sync: { history: [], ...(saved.sync || {}) },
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      await this.save()
    }
    return this.#state
  }

  get state() {
    return this.#state
  }

  update(mutator) {
    const operation = this.#queue.then(async () => {
      const draft = structuredClone(this.#state)
      await mutator(draft)
      await this.#write(draft)
      this.#state = draft
      return this.#state
    })
    this.#queue = operation.catch(() => {})
    return operation
  }

  save() {
    return this.update(() => {})
  }

  async #write(draft) {
    const body = `${JSON.stringify(draft)}\n`
    await writeFile(this.tempPath, body, { mode: 0o600 })
    await chmod(this.tempPath, 0o600)
    await rename(this.tempPath, this.statePath)
  }
}
