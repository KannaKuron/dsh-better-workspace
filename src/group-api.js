/**
 * Browser API for the explicit group store.
 *
 * Three authenticated POST routes, in the same style as the preset API:
 *   POST /api/better-workspace/groups/snapshot -> { snapshot }
 *   POST /api/better-workspace/groups/mutate   -> { snapshot }
 *   POST /api/better-workspace/groups/migrate  -> { applied, snapshot }
 *
 * The host's authenticated `connection.fetch` carrier is preferred; a
 * loopback/same-site-checked `webServer` prefix route is the fallback. A host
 * with neither service keeps working, but the browser then shows the read
 * failure instead of persisting a half-applied tree.
 */
import { GroupStoreError } from './group-store.js'

export const GROUP_API_PREFIX = '/api/better-workspace/groups'
const GROUP_BODY_LIMIT = 1024 * 1024
const GROUP_METHODS = ['snapshot', 'mutate', 'migrate']

class GroupApiError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'GroupApiError'
    this.code = code
    this.status = status
  }
}

function jsonValue(value) {
  return Response.json({ ok: true, value })
}

function jsonError(error) {
  if (error instanceof GroupStoreError) {
    const status = error.code === 'not-found' ? 404 : error.code === 'conflict' ? 409 : 400
    return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status })
  }
  if (error instanceof GroupApiError) {
    return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status })
  }
  return Response.json({
    ok: false,
    error: { code: 'internal', message: error instanceof Error ? error.message : String(error) },
  }, { status: 500 })
}

async function readWebBody(request) {
  const length = Number(request.headers.get('content-length') || '0')
  if (Number.isFinite(length) && length > GROUP_BODY_LIMIT) {
    throw new GroupApiError('bad-request', 'request body is too large', 413)
  }
  const text = await request.text()
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new GroupApiError('bad-request', 'request body is not valid JSON')
  }
}

async function readNodeBody(request) {
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    total += buffer.length
    if (total > GROUP_BODY_LIMIT) throw new GroupApiError('bad-request', 'request body is too large', 413)
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new GroupApiError('bad-request', 'request body is not valid JSON')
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
  const status = error instanceof GroupStoreError
    ? (error.code === 'not-found' ? 404 : error.code === 'conflict' ? 409 : 400)
    : error instanceof GroupApiError ? error.status : 500
  const code = error instanceof GroupStoreError || error instanceof GroupApiError ? error.code : 'internal'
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

/** Dispatch one store operation (shared by both transports). */
export async function dispatchGroupApi(store, method, payload, sessions) {
  if (method === 'snapshot') {
    // Fork placeholders can also be blank. Never return a session header to the client.
    const id = payload?.newSessionId
    const header = typeof id === 'string' ? sessions?.get?.(id)?.header : undefined
    if (header?.isSeeded || header?.parentSession || header?.origin) return { skip: true }
    return { snapshot: store.snapshot() }
  }
  const request = payload !== null && typeof payload === 'object' ? payload : {}
  if (method === 'mutate') {
    if (!Array.isArray(request.ops)) throw new GroupApiError('bad-request', 'ops must be an array')
    if (request.ops.length > 5000) throw new GroupApiError('bad-request', 'too many operations in one request', 413)
    return { snapshot: await store.mutate(request.ops) }
  }
  if (method === 'migrate') {
    const result = await store.migrate(request)
    return { applied: result.applied, snapshot: result.snapshot }
  }
  throw new GroupApiError('not-found', `unknown group API method "${String(method)}"`, 404)
}

/**
 * Register the browser-facing group routes.
 *
 * @param ctx - plugin host context
 * @param store - handle returned by openGroupStore
 * @param options - { warn }
 * @returns whether an injection was scheduled
 */
export function registerGroupApi(ctx, store, options = {}) {
  if (!ctx || typeof ctx.inject !== 'function' || !store) return false
  const warn = (message, error) => {
    if (typeof options.warn === 'function') options.warn(message + ': ' + String(error))
  }
  try {
    ctx.inject(['webServer'], (child) => {
      try {
        let sessions
        try { sessions = child.get('sessions') } catch { /* Optional live header lookup. */ }
        const connection = (() => {
          try { return child.get('connection') } catch { return undefined }
        })()
        if (connection && connection.fetch && typeof connection.fetch.register === 'function') {
          child.effect(() => {
            const disposers = GROUP_METHODS.map((method) => connection.fetch.register({
              path: `${GROUP_API_PREFIX}/${method}`,
              methods: ['POST'],
              requestBody: 'buffered',
              fetch: async (request) => {
                try {
                  return jsonValue(await dispatchGroupApi(store, method, await readWebBody(request), sessions))
                } catch (error) {
                  return jsonError(error)
                }
              },
            }))
            return async () => {
              await Promise.allSettled(disposers.map((dispose) => dispose()))
            }
          }, 'dsh-better-workspace: group API (authenticated)')
          return
        }
        child.effect(() => child.webServer.register({
          kind: 'prefix',
          path: GROUP_API_PREFIX,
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
            const method = url.pathname.startsWith(`${GROUP_API_PREFIX}/`)
              ? url.pathname.slice(GROUP_API_PREFIX.length + 1)
              : undefined
            if (method === undefined || !GROUP_METHODS.includes(method)) {
              writeNodeJson(response, 404, { ok: false, error: { code: 'not-found', message: 'unknown route' } })
              return
            }
            try {
              const payload = await readNodeBody(request)
              writeNodeJson(response, 200, { ok: true, value: await dispatchGroupApi(store, method, payload, sessions) })
            } catch (error) {
              writeNodeError(response, error)
            }
          },
        }), 'dsh-better-workspace: group API (loopback fallback)')
      } catch (error) {
        warn('[dsh-better-workspace] group API registration failed', error)
      }
    })
    return true
  } catch (error) {
    warn('[dsh-better-workspace] group API soft injection failed', error)
    return false
  }
}
