/**
 * Durable store for explicit workspace default-preset overrides.
 *
 * This is APPLICATION STATE, not configuration: it changes from the sidebar
 * dialog at runtime and must not live in `cordis.patch.yml`. The store is one
 * plugin-owned JSON document under `$DSH_HOME/storages/better-workspace/`,
 * written atomically (temp file + rename) after every mutation.
 *
 * Only EXPLICIT overrides are stored. A workspace without an entry inherits
 * from its nearest disk ancestor; an absent map therefore means "follow the
 * hierarchy / global default", never "set everything to null".
 *
 * The file format is intentionally boring and forward-compatible:
 *   { version: 1, workspaces: { [workspaceId]: { presetId, updatedAt } },
 *     legacyImportedAt?: string }
 * Unknown keys are ignored on read, and malformed records are dropped instead
 * of failing the whole plugin. `legacyImportedAt` is the one-shot marker for
 * the pre-v0.45 blank-session migration: once written, a workspace whose
 * override the user later clears is never re-imported.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

/** On-disk format version. Bump only for a breaking record-layout change. */
export const PRESET_STORE_VERSION = 1

/** Absolute path of the store document for this DSH home. */
export function presetStoreFile(env = process.env) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  const home = configured !== '' ? resolve(configured) : join(homedir(), '.dsh')
  return join(home, 'storages', 'better-workspace', 'presets.json')
}

/** An empty document. */
export function emptyPresetStore() {
  return { version: PRESET_STORE_VERSION, workspaces: {} }
}

/** Copy the one-shot migration marker onto a rebuilt document. */
function withLegacyMarker(store, source) {
  if (typeof source.legacyImportedAt === 'string' && source.legacyImportedAt !== '') {
    store.legacyImportedAt = source.legacyImportedAt
  }
  return store
}

/** Accept only a usable preset identity. */
export function normalizePresetId(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/**
 * Coerce one parsed document into the in-memory shape.
 * Invalid records are dropped; the rest of the store stays usable.
 */
export function normalizePresetStore(raw) {
  const store = emptyPresetStore()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return store
  if (typeof raw.legacyImportedAt === 'string' && raw.legacyImportedAt !== '') {
    store.legacyImportedAt = raw.legacyImportedAt
  }
  const records = raw.workspaces
  if (records === null || typeof records !== 'object' || Array.isArray(records)) return store
  for (const [workspaceId, record] of Object.entries(records)) {
    if (typeof workspaceId !== 'string' || workspaceId === '') continue
    if (record === null || typeof record !== 'object' || Array.isArray(record)) continue
    const presetId = normalizePresetId(record.presetId)
    if (presetId === undefined) continue
    store.workspaces[workspaceId] = {
      presetId,
      ...(typeof record.updatedAt === 'string' && record.updatedAt !== '' ? { updatedAt: record.updatedAt } : {}),
    }
  }
  return store
}

/** Flatten the document to the sparse `{ workspaceId: presetId }` map. */
export function presetOverridesOf(store) {
  const map = {}
  const records = store && store.workspaces
  if (records === null || typeof records !== 'object' || Array.isArray(records)) return map
  for (const [workspaceId, record] of Object.entries(records)) {
    const presetId = normalizePresetId(record && record.presetId)
    if (presetId !== undefined) map[workspaceId] = presetId
  }
  return map
}

/** Warning sink that never throws. */
function warn(options, message, error) {
  if (typeof options.warn !== 'function') return
  try {
    options.warn(message + (error === undefined ? '' : ': ' + String(error)))
  } catch { /* a logger must not break storage */ }
}

/**
 * Load or create the plugin store.
 *
 * Reads happen once at open; every successful write updates memory only after
 * the atomic file write resolves, so a failed write leaves the previous state
 * intact and the caller sees the failure.
 *
 * @param options - `{ file?, warn? }`
 * @returns a store handle with `map`, `setOverride`, and `clearOverride`
 */
export async function openPresetStore(options = {}) {
  const file = typeof options.file === 'string' && options.file !== '' ? options.file : presetStoreFile()
  let data = emptyPresetStore()
  let chain = Promise.resolve()

  try {
    const text = await readFile(file, 'utf8')
    data = normalizePresetStore(JSON.parse(text))
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      warn(options, '[dsh-better-workspace] workspace preset store was unreadable; starting empty', error)
    }
  }

  /** Serialize one read-modify-write so concurrent callers cannot lose entries. */
  const mutate = (build) => {
    const task = chain.then(async () => {
      const next = normalizePresetStore(build(data))
      await mkdir(dirname(file), { recursive: true })
      const temporary = `${file}.tmp-${process.pid}-${Date.now()}`
      await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', 'utf8')
      await rename(temporary, file)
      data = next
      return presetOverridesOf(data)
    })
    chain = task.then(() => undefined, () => undefined)
    return task
  }

  return {
    /** Sparse explicit override map. Always a fresh object. */
    map() {
      return presetOverridesOf(data)
    },
    /** Store or replace one explicit override. */
    async setOverride(workspaceId, presetId) {
      const id = typeof workspaceId === 'string' ? workspaceId.trim() : ''
      const preset = normalizePresetId(presetId)
      if (id === '' || preset === undefined) throw new Error('workspaceId and presetId are required')
      return await mutate((current) => withLegacyMarker({
        version: PRESET_STORE_VERSION,
        workspaces: {
          ...current.workspaces,
          [id]: { presetId: preset, updatedAt: new Date().toISOString() },
        },
      }, current))
    },
    /** Remove one explicit override, restoring inheritance. */
    async clearOverride(workspaceId) {
      const id = typeof workspaceId === 'string' ? workspaceId.trim() : ''
      if (id === '') throw new Error('workspaceId is required')
      return await mutate((current) => {
        if (current.workspaces[id] === undefined) return current
        const workspaces = { ...current.workspaces }
        delete workspaces[id]
        return withLegacyMarker({ version: PRESET_STORE_VERSION, workspaces }, current)
      })
    },
    /** True until the pre-v0.45 blank-session migration has run once. */
    needsLegacyImport() {
      return typeof data.legacyImportedAt !== 'string' || data.legacyImportedAt === ''
    },
    /**
     * One-shot import of the pre-v0.45 workspace defaults.
     *
     * The old default lived only in the workspace's standing blank Session, so
     * an empty new store would otherwise make every workspace look inherited
     * and silently replace the user's choice. `candidates` is the sparse map
     * recovered from those blanks. Existing explicit entries always win; the
     * marker is written even when nothing was recovered, so a later clear is
     * never undone by a second import.
     */
    async importLegacy(candidates) {
      const source = candidates !== null && typeof candidates === 'object' && !Array.isArray(candidates)
        ? candidates
        : {}
      return await mutate((current) => {
        // The marker is authoritative even if a caller forgets to check
        // needsLegacyImport(): once imported, a user's later clear stands.
        if (typeof current.legacyImportedAt === 'string' && current.legacyImportedAt !== '') return current
        const workspaces = { ...current.workspaces }
        const now = new Date().toISOString()
        for (const [workspaceId, value] of Object.entries(source)) {
          const id = typeof workspaceId === 'string' ? workspaceId.trim() : ''
          const presetId = normalizePresetId(value)
          if (id === '' || presetId === undefined || workspaces[id] !== undefined) continue
          workspaces[id] = { presetId, updatedAt: now }
        }
        return withLegacyMarker({
          version: PRESET_STORE_VERSION,
          workspaces,
          legacyImportedAt: now,
        }, current)
      })
    },
    /** The file this handle persists to (diagnostics/tests). */
    file,
  }
}
