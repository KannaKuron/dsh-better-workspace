/**
 * Workspace default-preset inheritance (host half).
 *
 * DSH itself has no per-workspace preset store: `agentPresets.selectedDefault`
 * is one GLOBAL value, and the per-workspace default this plugin historically
 * edited is just the standing blank Session's `agentPreset` projection. That
 * carrier answers "what does this one workspace start with" but cannot express
 * "the inner workspaces inherit the outer workspace's preset until one of them
 * overrides it".
 *
 * This module supplies just enough durable state for that hierarchy. Explicit
 * overrides are APPLICATION STATE, so they live in the plugin-owned store
 * (`src/preset-store.js`, under `$DSH_HOME/storages/better-workspace/`), never
 * in `cordis.patch.yml`. A workspace without an entry asks its nearest
 * disk-parent workspace; the first ancestor with an entry wins, otherwise the
 * host's global default applies. Overrides are resolved against the workspace
 * registry on every session creation, so moving a workspace between
 * directories changes what it inherits without any migration.
 *
 * Application to sessions rides the official creation path:
 *  - `sessionController.create` gets the effective preset injected when the
 *    caller named none. On the reuse path the host switches the reused blank
 *    to that preset itself (`reuseLive`), preserving an unsent draft.
 *  - A request that names a preset is left alone. That keeps one-off presets
 *    (Creator entries, a blank prepared by the preset dialog) authoritative
 *    instead of being re-targeted by the workspace default.
 *
 * The browser reaches the map through two authenticated POST routes in the
 * same style as the official settings surface: the host's authenticated
 * `connection.fetch` carrier when mounted, with a loopback-checked
 * `webServer` fallback. The module is plain JavaScript so the ancestry fold
 * can be unit-tested without Cordis; the installer is best-effort and leaves a
 * host without either service working with no inheritance.
 */

import { normalizePresetId } from './preset-store.js'

export const PRESET_API_PREFIX = '/api/better-workspace/presets'
const PRESET_BODY_LIMIT = 64 * 1024

/**
 * Normalize a disk path for prefix comparison (mirrors the client helper).
 * Windows paths (drive-letter or UNC) fold case: the registry stores a
 * realpath, but the same directory can still arrive as C:/Repo vs c:/repo.
 * POSIX stays case-sensitive, where two spellings are two directories.
 */
export function normalizeWorkspacePath(path) {
  const text = String(path || '')
  const windows = (text.length > 2 && text.charCodeAt(1) === 58 && (text.charAt(2) === '/' || text.charAt(2) === '\\'))
    || (text.charAt(0) === '\\' && text.charAt(1) === '\\')
  const unified = windows ? text.split('\\').join('/') : text
  let end = unified.length
  while (end > 0 && unified.charAt(end - 1) === '/') end -= 1
  const trimmed = unified.slice(0, end)
  return windows ? trimmed.toLowerCase() : trimmed
}

/** Workspace id from either the registry entity (`id`) or a client row (`workspaceId`). */
function idOf(workspace) {
  if (!workspace) return undefined
  return workspace.id !== undefined ? workspace.id : workspace.workspaceId
}

/**
 * Nearest registered disk ancestor of one workspace.
 * A workspace's own path never counts, and prefix matching requires a `/`
 * boundary so `/a/bc` is not nested under `/a/b`.
 * @param workspaceId - the child workspace id
 * @param workspaces - registry entities (or client rows) carrying id + path
 * @returns the parent workspace id, or undefined at the top level
 */
export function parentWorkspaceIdOf(workspaceId, workspaces) {
  const list = Array.isArray(workspaces) ? workspaces : []
  const self = list.find((workspace) => idOf(workspace) === workspaceId)
  if (self === undefined) return undefined
  const child = normalizeWorkspacePath(self.path)
  let parent
  let parentLength = -1
  for (const candidate of list) {
    const id = idOf(candidate)
    if (id === undefined || id === workspaceId) continue
    const path = normalizeWorkspacePath(candidate.path)
    if (path.length > parentLength && child !== path && child.startsWith(path + '/')) {
      parent = id
      parentLength = path.length
    }
  }
  return parent
}

/**
 * First explicit preset on the ancestor chain, starting with the workspace
 * itself. The returned source id lets the dialog say WHICH workspace the
 * value is inherited from.
 * @param workspaceId - workspace whose effective preset is wanted
 * @param workspaces - registry entities (or client rows)
 * @param overrides - sparse explicit map `{ [workspaceId]: presetId }`
 * @returns `{ presetId, sourceWorkspaceId }` or null when nobody set one
 */
export function resolveEffectivePreset(workspaceId, workspaces, overrides) {
  const explicit = overrides && typeof overrides === 'object' ? overrides : {}
  let current = workspaceId
  const seen = new Set()
  while (current !== undefined && !seen.has(current)) {
    seen.add(current)
    const preset = explicit[current]
    if (typeof preset === 'string' && preset !== '') return { presetId: preset, sourceWorkspaceId: current }
    current = parentWorkspaceIdOf(current, workspaces)
  }
  return null
}

/** Remote error class for a preset whose definition vanished or is broken. */
function isPresetResolutionError(error) {
  if (error === null || typeof error !== 'object') return false
  return error.code === 'agent-preset/not-found' || error.code === 'agent-preset/invalid'
}

/** Warn lazily: the host's logger is optional in isolated probes. */
function warn(options, message, error) {
  if (typeof options.warn === 'function') options.warn(message + ': ' + String(error))
}

/**
 * Install inheritance application on a host context.
 *
 * Uses a soft `ctx.inject` for the two optional services: a profile without
 * either of them still mounts the plugin and keeps its client half.
 * @param ctx - the plugin host context
 * @param options - `{ getOverrides, whenReady, warn }`; `getOverrides`
 *   returns the live map and `whenReady` gates creation on the one-shot
 *   legacy import so an upgraded profile never sees an empty store first
 * @returns whether an injection was scheduled
 */
export function installWorkspacePresetInheritance(ctx, options = {}) {
  if (!ctx || typeof ctx.inject !== 'function') return false
  const getOverrides = typeof options.getOverrides === 'function' ? options.getOverrides : () => ({})
  try {
    ctx.inject(['workspaceRegistry', 'sessionController'], (child) => {
      try {
        installOn(child, getOverrides, options)
      } catch (error) {
        warn(options, '[dsh-better-workspace] workspace preset inheritance unavailable', error)
      }
    })
    return true
  } catch (error) {
    warn(options, '[dsh-better-workspace] workspace preset soft injection failed', error)
    return false
  }
}

/** Wire the create interception once both services are present. */
function installOn(ctx, getOverrides, options) {
  const registry = ctx.workspaceRegistry
  const controller = ctx.sessionController
  if (!registry || !controller || typeof controller.create !== 'function') return

  /** Map a Session cwd to its registry workspace. A vanished cwd is not an error. */
  const workspaceIdOf = async (cwd) => {
    if (typeof cwd !== 'string' || cwd === '') return undefined
    try {
      return (await registry.resolveByPath(cwd))?.id
    } catch {
      return undefined
    }
  }

  // The legacy import runs asynchronously; gate the first creates on it so a
  // profile upgraded from the blank-Session era never gets an inherited value
  // because the store was still empty. A failed import resolves (warned) and
  // creation proceeds with whatever the store currently holds.
  let readiness
  const waitForReady = () => {
    if (typeof options.whenReady !== 'function') return Promise.resolve()
    if (readiness === undefined) {
      readiness = Promise.resolve()
        .then(() => options.whenReady())
        .catch((error) => {
          warn(options, '[dsh-better-workspace] legacy preset readiness failed; continuing', error)
        })
    }
    return readiness
  }

  const effectivePresetOf = (workspaceId) => {
    let workspaces
    try {
      workspaces = registry.list()
    } catch (error) {
      warn(options, '[dsh-better-workspace] workspace registry read failed', error)
      return undefined
    }
    const resolved = resolveEffectivePreset(workspaceId, workspaces, getOverrides())
    return resolved === null ? undefined : resolved.presetId
  }

  ctx.effect(() => {
    const originalCreate = controller.create
    const patchedCreate = async function create(request = {}) {
      if (!request || request.agentPreset !== undefined) return await originalCreate.call(controller, request)
      await waitForReady()
      let workspaceId = request.workspaceId
      try {
        if (workspaceId === undefined && request.cwd !== undefined) workspaceId = await workspaceIdOf(request.cwd)
        if (workspaceId === undefined) return await originalCreate.call(controller, request)
        const effective = effectivePresetOf(workspaceId)
        if (effective === undefined) return await originalCreate.call(controller, request)
        try {
          return await originalCreate.call(controller, { ...request, agentPreset: effective })
        } catch (error) {
          if (!isPresetResolutionError(error)) throw error
          warn(options, '[dsh-better-workspace] inherited preset could not be applied; using the global default', error)
          return await originalCreate.call(controller, request)
        }
      } catch (error) {
        if (isPresetResolutionError(error)) return await originalCreate.call(controller, request)
        throw error
      }
    }
    controller.create = patchedCreate

    return () => {
      if (controller.create === patchedCreate) controller.create = originalCreate
    }
  }, 'dsh-better-workspace: workspace preset inheritance')
}

/* ------------------------------------------------------------------ */
/* One-shot legacy default-preset import (pre-v0.45)                   */
/* ------------------------------------------------------------------ */

/** Workspace id carried by a legacy blank summary. */
function summaryWorkspaceIdOf(summary, workspaces) {
  const sessionId = summary && (summary.sessionId !== undefined ? summary.sessionId : summary.id)
  if (sessionId === undefined) return undefined
  for (const workspace of workspaces) {
    if (Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)) return idOf(workspace)
  }
  return undefined
}

/**
 * Recover the pre-v0.45 workspace defaults from standing blank Sessions.
 *
 * Before this store existed the dialog wrote straight into the workspace's
 * resident blank Session. The live `agentPreset` projection is the surviving
 * record of that choice: selecting a default appends `agent-preset/selected`
 * without rewriting the Session header, so the header keeps the preset the
 * blank was originally created with. Headers are therefore only a fallback for
 * listings that omit projections. A blank that still carries the host's global
 * default is not an override and is skipped; a blank that is seeded, delegated,
 * or belongs to no registered workspace is ignored. The newest blank per
 * workspace wins.
 *
 * Pure and synchronous so the shape can be unit-tested without Cordis.
 * @param input - object with workspaces, summaries, headers, and defaultId
 * @returns sparse workspaceId -> presetId map
 */
export function collectLegacyPresetCandidates(input = {}) {
  const workspaces = Array.isArray(input.workspaces) ? input.workspaces : []
  const summaries = Array.isArray(input.summaries) ? input.summaries : []
  const headers = input.headers instanceof Map
    ? input.headers
    : new Map((Array.isArray(input.headers) ? input.headers : []).map((header) => [header.id, header]))
  const globalDefault = normalizePresetId(input.defaultId)
  const candidates = {}
  const chosenAt = {}
  for (const summary of summaries) {
    if (summary === null || typeof summary !== 'object') continue
    if (summary.blank !== true) continue
    if (summary.origin !== undefined || summary.parentSessionId !== undefined) continue
    const sessionId = summary.sessionId !== undefined ? summary.sessionId : summary.id
    const header = headers.get(sessionId)
    if (header !== undefined && header !== null
      && (header.origin !== undefined || header.parentSession !== undefined)) continue
    const projected = summary.projections !== null && typeof summary.projections === 'object'
      && summary.projections.values !== null && typeof summary.projections.values === 'object'
      ? summary.projections.values.agentPreset
      : undefined
    const presetId = normalizePresetId(projected) !== undefined
      ? normalizePresetId(projected)
      : normalizePresetId(header && header.agentPreset)
    if (presetId === undefined) continue
    // A blank on the global default is inheritance, not an explicit choice.
    if (globalDefault !== undefined && presetId === globalDefault) continue
    const workspaceId = summaryWorkspaceIdOf(summary, workspaces)
    if (workspaceId === undefined || workspaceId === '') continue
    const headerCreatedAt = header !== null && header !== undefined && typeof header.createdAt === 'number'
      ? header.createdAt
      : 0
    const updatedAt = typeof summary.updatedAt === 'number' && Number.isFinite(summary.updatedAt)
      ? summary.updatedAt
      : headerCreatedAt
    if (chosenAt[workspaceId] !== undefined && updatedAt < chosenAt[workspaceId]) continue
    chosenAt[workspaceId] = updatedAt
    candidates[workspaceId] = presetId
  }
  return candidates
}

/**
 * Run the one-shot import once the services are ready.
 *
 * Returns a promise that settles after the attempt (or after a short grace
 * period when the services never arrive). Session creation awaits it, so the
 * very first create after an upgrade already sees the migrated defaults. Any
 * failure leaves the marker unwritten, and the next start retries.
 *
 * @param ctx - plugin host context
 * @param store - handle from openPresetStore
 * @param options - object with warn, log, and optional timeoutMs
 * @returns readiness promise (never rejects)
 */
export function importLegacyWorkspacePresets(ctx, store, options = {}) {
  let settle
  const ready = new Promise((resolve) => { settle = resolve })
  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    settle()
  }
  if (!ctx || typeof ctx.inject !== 'function' || !store || typeof store.importLegacy !== 'function') {
    finish()
    return ready
  }
  if (typeof store.needsLegacyImport === 'function' && !store.needsLegacyImport()) {
    finish()
    return ready
  }
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs >= 0 ? options.timeoutMs : 5000
  const timer = setTimeout(finish, timeoutMs)
  if (typeof timer.unref === 'function') timer.unref()
  try {
    ctx.inject(['workspaceRegistry', 'sessionController', 'sessionPersistence'], (child) => {
      try {
        child.effect(() => {
          const abort = new AbortController()
          const run = async () => {
            try {
              const imported = await runLegacyImport(child, store, options, abort.signal)
              if (imported !== undefined && typeof options.log === 'function') {
                options.log('[dsh-better-workspace] legacy workspace presets imported: ' + imported + ' workspace(s)')
              }
            } finally {
              clearTimeout(timer)
              finish()
            }
          }
          void run()
          return () => abort.abort()
        }, 'dsh-better-workspace: legacy preset import')
      } catch (error) {
        clearTimeout(timer)
        warn(options, '[dsh-better-workspace] legacy preset import wiring failed', error)
        finish()
      }
    })
  } catch (error) {
    clearTimeout(timer)
    warn(options, '[dsh-better-workspace] legacy preset import soft injection failed', error)
    finish()
  }
  return ready
}

/** Read one optional service without turning absence into a thrown proxy access. */
function serviceOf(ctx, name) {
  try { return ctx.get(name) } catch { return undefined }
}

/** Execute the migration once; returns the imported candidate count, or undefined on deferral. */
async function runLegacyImport(ctx, store, options, signal) {
  const registry = ctx.workspaceRegistry
  const controller = ctx.sessionController
  const persistence = ctx.sessionPersistence
  if (!registry || !controller || !persistence
    || typeof registry.list !== 'function' || typeof controller.list !== 'function'
    || typeof persistence.list !== 'function') {
    warn(options, '[dsh-better-workspace] legacy preset import deferred: host services unavailable')
    return undefined
  }
  let workspaces
  try {
    workspaces = registry.list()
  } catch (error) {
    if (!signal.aborted) warn(options, '[dsh-better-workspace] legacy preset import deferred: workspace registry read failed', error)
    return undefined
  }
  if (!Array.isArray(workspaces) || workspaces.length === 0) {
    // A fresh home can legitimately have no workspace yet; retry next start.
    warn(options, '[dsh-better-workspace] legacy preset import deferred: workspace registry is empty')
    return undefined
  }
  const presets = serviceOf(ctx, 'agentPresets')
  const defaultId = presets && typeof presets.defaultId === 'string' ? presets.defaultId : undefined
  if (defaultId === undefined) {
    warn(options, '[dsh-better-workspace] legacy preset import deferred: default preset unavailable')
    return undefined
  }
  let listed
  let snapshots
  try {
    [listed, snapshots] = await Promise.all([
      controller.list({}, signal),
      persistence.list({ signal }),
    ])
  } catch (error) {
    if (!signal.aborted) warn(options, '[dsh-better-workspace] legacy preset import deferred: session listing failed', error)
    return undefined
  }
  if (signal.aborted) return undefined
  const summaries = listed && Array.isArray(listed.items) ? listed.items : []
  const headers = new Map()
  for (const snapshot of Array.isArray(snapshots) ? snapshots : []) {
    const header = snapshot && snapshot.header
    if (header !== null && typeof header === 'object' && header.id !== undefined) headers.set(header.id, header)
  }
  const candidates = collectLegacyPresetCandidates({ workspaces, summaries, headers, defaultId })
  await store.importLegacy(candidates)
  return Object.keys(candidates).length
}

/* ------------------------------------------------------------------ */
/* Browser API                                                         */
/* ------------------------------------------------------------------ */

class PresetApiError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'PresetApiError'
    this.code = code
    this.status = status
  }
}

function jsonValue(value) {
  return Response.json({ ok: true, value })
}

function jsonError(error) {
  if (error instanceof PresetApiError) {
    return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status })
  }
  return Response.json({
    ok: false,
    error: { code: 'internal', message: error instanceof Error ? error.message : String(error) },
  }, { status: 500 })
}

async function readWebBody(request) {
  const length = Number(request.headers.get('content-length') || '0')
  if (Number.isFinite(length) && length > PRESET_BODY_LIMIT) {
    throw new PresetApiError('bad-request', 'request body is too large', 413)
  }
  const text = await request.text()
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new PresetApiError('bad-request', 'request body is not valid JSON')
  }
}

async function readNodeBody(request) {
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    total += buffer.length
    if (total > PRESET_BODY_LIMIT) throw new PresetApiError('bad-request', 'request body is too large', 413)
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new PresetApiError('bad-request', 'request body is not valid JSON')
  }
}

function writeNodeJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

function writeNodeError(response, error) {
  const status = error instanceof PresetApiError ? error.status : 500
  const code = error instanceof PresetApiError ? error.code : 'internal'
  writeNodeJson(response, status, {
    ok: false,
    error: { code, message: error instanceof Error ? error.message : String(error) },
  })
}

/** Refuse a cross-site write; the fallback route cannot ask the peer service. */
function trustedNodeRequest(request) {
  const host = request.headers.host
  if (typeof host !== 'string' || host === '') return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${host}`)
  } catch {
    return false
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = request.headers.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== hostUrl.host) return false
    } catch {
      return false
    }
  }
  return true
}

/**
 * Dispatch one store operation. Shared by the authenticated carrier and the
 * loopback fallback so both paths behave identically.
 */
async function dispatchPresetApi(store, method, payload) {
  if (method === 'list') return { overrides: store.map() }
  if (method === 'set') {
    const request = payload !== null && typeof payload === 'object' ? payload : {}
    const workspaceId = typeof request.workspaceId === 'string' ? request.workspaceId.trim() : ''
    if (workspaceId === '') throw new PresetApiError('bad-request', 'workspaceId is required')
    if (request.presetId === null || request.presetId === undefined) {
      return { overrides: await store.clearOverride(workspaceId) }
    }
    if (typeof request.presetId !== 'string' || request.presetId.trim() === '') {
      throw new PresetApiError('bad-request', 'presetId must be a non-empty string or null')
    }
    return { overrides: await store.setOverride(workspaceId, request.presetId) }
  }
  throw new PresetApiError('not-found', `unknown preset API method "${String(method)}"`, 404)
}

/**
 * Register the browser-facing store routes.
 *
 * Two POST endpoints:
 *   POST /api/better-workspace/presets/list  -> { overrides }
 *   POST /api/better-workspace/presets/set   -> { overrides }
 *
 * Uses the authenticated `connection.fetch` carrier when present, otherwise a
 * loopback/samesite-checked `webServer` prefix route. Missing services degrade
 * to no API; the client shows the save/load error rather than corrupting
 * configuration.
 *
 * @param ctx - plugin host context
 * @param store - handle returned by `openPresetStore`
 * @param options - `{ warn }`
 * @returns whether an injection was scheduled
 */
export function registerWorkspacePresetApi(ctx, store, options = {}) {
  if (!ctx || typeof ctx.inject !== 'function' || !store) return false
  try {
    ctx.inject(['webServer'], (child) => {
      try {
        const connection = (() => {
          try { return child.get('connection') } catch { return undefined }
        })()
        if (connection && connection.fetch && typeof connection.fetch.register === 'function') {
          child.effect(() => {
            const disposers = ['list', 'set'].map((method) => connection.fetch.register({
              path: `${PRESET_API_PREFIX}/${method}`,
              methods: ['POST'],
              requestBody: 'buffered',
              fetch: async (request) => {
                try {
                  return jsonValue(await dispatchPresetApi(store, method, await readWebBody(request)))
                } catch (error) {
                  return jsonError(error)
                }
              },
            }))
            return async () => {
              await Promise.allSettled(disposers.map((dispose) => dispose()))
            }
          }, 'dsh-better-workspace: preset API (authenticated)')
          return
        }
        child.effect(() => child.webServer.register({
          kind: 'prefix',
          path: PRESET_API_PREFIX,
          handler: async (request, response) => {
            if (request.method !== 'POST' || !trustedNodeRequest(request)) {
              writeNodeJson(response, request.method !== 'POST' ? 405 : 403, {
                ok: false,
                error: {
                  code: request.method !== 'POST' ? 'method-not-allowed' : 'forbidden',
                  message: request.method !== 'POST' ? 'method not allowed' : 'forbidden',
                },
              })
              return
            }
            const url = new URL(request.url || '/', 'http://dsh.internal')
            const method = url.pathname.startsWith(`${PRESET_API_PREFIX}/`)
              ? url.pathname.slice(PRESET_API_PREFIX.length + 1)
              : undefined
            if (method !== 'list' && method !== 'set') {
              writeNodeJson(response, 404, { ok: false, error: { code: 'not-found', message: 'unknown route' } })
              return
            }
            try {
              const payload = await readNodeBody(request)
              writeNodeJson(response, 200, { ok: true, value: await dispatchPresetApi(store, method, payload) })
            } catch (error) {
              writeNodeError(response, error)
            }
          },
        }), 'dsh-better-workspace: preset API (loopback fallback)')
      } catch (error) {
        warn(options, '[dsh-better-workspace] preset API registration failed', error)
      }
    })
    return true
  } catch (error) {
    warn(options, '[dsh-better-workspace] preset API soft injection failed', error)
    return false
  }
}
