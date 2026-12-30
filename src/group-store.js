/**
 * Durable store for EXPLICIT sidebar groups (v0.47.0).
 *
 * Before v0.47.0 a group existed only as the "/" prefix of a title: the host
 * workspace title (or a session title) WAS the tree. Renaming a row therefore
 * created, moved, or deleted folders, and an automatically generated title
 * containing a slash could silently pin a session into a group. This store
 * separates the two ideas: the title is a plain label, the group tree is
 * application state.
 *
 * The document is plugin-owned and lives beside presets.json under
 * `$DSH_HOME/storages/better-workspace/groups.json`. It is written atomically
 * (temp file + rename) after every successful mutation.
 *
 * Layout (all records are plain JSON, unknown keys are ignored):
 *   {
 *     version: 1,
 *     revision: 7,
 *     sessionGroups:   { [groupId]: { workspaceId, parentId, name, order } },
 *     sessionMembers:  { [sessionId]: { workspaceId, groupId } },
 *     workspaceGroups: { [groupId]: { scopeKey, parentId, name, order } },
 *     workspaceMembers:{ [workspaceId]: { scopeKey, groupId } },
 *     migration: {
 *       legacyWorkspacesAt?: string,
 *       legacySessions?: { [workspaceId]: string },
 *     }
 *   }
 *
 * The two group namespaces share one id space so a styling key (`group:<id>`)
 * can never point at two different rows. `scopeKey` is the client's disk-level
 * prefix ('' at the top level, '<ancestor-workspace-id>//...' inside a nested
 * disk level); workspace folders never cross a disk level.
 *
 * The official workspace registry remains authoritative for membership and
 * ordering. Nothing here rewrites `workspace.title`, `sessionIds`, or the
 * registry order — this document only says WHERE a row is displayed.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

/** On-disk format version. Bump only for a breaking record-layout change. */
export const GROUP_STORE_VERSION = 1
export const SESSION_GROUP = 'session'
export const WORKSPACE_GROUP = 'workspace'
const GROUP_ID_PREFIX = Object.freeze({ [SESSION_GROUP]: 'sg_', [WORKSPACE_GROUP]: 'wg_' })
const MAX_NAME_LENGTH = 200

/** Absolute path of the group document for this DSH home. */
export function groupStoreFile(env = process.env) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  const home = configured !== '' ? resolve(configured) : join(homedir(), '.dsh')
  return join(home, 'storages', 'better-workspace', 'groups.json')
}

/** An empty document. */
export function emptyGroupStore() {
  return {
    version: GROUP_STORE_VERSION,
    revision: 0,
    sessionGroups: {},
    sessionMembers: {},
    workspaceGroups: {},
    workspaceMembers: {},
    migration: {},
  }
}

/** Domain error surfaced to the browser as { code, message }. */
export class GroupStoreError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GroupStoreError'
    this.code = code
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function textOf(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Normalize a user-visible group name. Throws for an unusable one. */
export function normalizeGroupName(value) {
  const name = textOf(value)
  if (name === '') throw new GroupStoreError('bad-request', 'group name is required')
  if (name.length > MAX_NAME_LENGTH) throw new GroupStoreError('bad-request', 'group name is too long')
  return name
}

function orderOf(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function parentOf(value) {
  return typeof value === 'string' && value !== '' ? value : null
}

function copy(value) {
  return JSON.parse(JSON.stringify(value))
}

/**
 * Coerce one parsed document into the in-memory shape.
 *
 * Invalid records are dropped instead of failing the whole plugin. Parent
 * pointers are repaired (missing parent or a foreign scope becomes root) and
 * cycles are broken so the renderer can always walk the tree.
 */
export function normalizeGroupStore(raw) {
  const store = emptyGroupStore()
  if (!isRecord(raw)) return store
  store.revision = typeof raw.revision === 'number' && Number.isFinite(raw.revision) && raw.revision >= 0
    ? Math.floor(raw.revision)
    : 0
  if (isRecord(raw.migration)) {
    const at = textOf(raw.migration.legacyWorkspacesAt)
    if (at !== '') store.migration.legacyWorkspacesAt = at
    if (isRecord(raw.migration.legacySessions)) {
      const sessions = {}
      for (const [workspaceId, value] of Object.entries(raw.migration.legacySessions)) {
        if (workspaceId === '' || typeof value !== 'string' || value === '') continue
        sessions[workspaceId] = value
      }
      if (Object.keys(sessions).length > 0) store.migration.legacySessions = sessions
    }
  }
  const seenIds = new Set()
  if (isRecord(raw.sessionGroups)) {
    for (const [id, record] of Object.entries(raw.sessionGroups)) {
      if (id === '' || seenIds.has(id) || !isRecord(record)) continue
      const workspaceId = textOf(record.workspaceId)
      const name = textOf(record.name)
      if (workspaceId === '' || name === '') continue
      seenIds.add(id)
      store.sessionGroups[id] = {
        id,
        workspaceId,
        parentId: parentOf(record.parentId),
        name: name.slice(0, MAX_NAME_LENGTH),
        order: orderOf(record.order),
      }
    }
  }
  if (isRecord(raw.workspaceGroups)) {
    for (const [id, record] of Object.entries(raw.workspaceGroups)) {
      if (id === '' || seenIds.has(id) || !isRecord(record)) continue
      const name = textOf(record.name)
      if (name === '') continue
      seenIds.add(id)
      store.workspaceGroups[id] = {
        id,
        scopeKey: typeof record.scopeKey === 'string' ? record.scopeKey : '',
        parentId: parentOf(record.parentId),
        name: name.slice(0, MAX_NAME_LENGTH),
        order: orderOf(record.order),
      }
    }
  }
  repairTree(store.sessionGroups, 'sessionGroups', 'workspaceId')
  repairTree(store.workspaceGroups, 'workspaceGroups', 'scopeKey')
  if (isRecord(raw.sessionMembers)) {
    for (const [sessionId, record] of Object.entries(raw.sessionMembers)) {
      if (sessionId === '' || !isRecord(record)) continue
      const workspaceId = textOf(record.workspaceId)
      const groupId = textOf(record.groupId)
      const group = store.sessionGroups[groupId]
      if (workspaceId === '' || group === undefined || group.workspaceId !== workspaceId) continue
      store.sessionMembers[sessionId] = { workspaceId, groupId }
    }
  }
  if (isRecord(raw.workspaceMembers)) {
    for (const [workspaceId, record] of Object.entries(raw.workspaceMembers)) {
      if (workspaceId === '' || !isRecord(record)) continue
      const groupId = textOf(record.groupId)
      const group = store.workspaceGroups[groupId]
      if (group === undefined) continue
      store.workspaceMembers[workspaceId] = { scopeKey: group.scopeKey, groupId }
    }
  }
  return store
}

/** Drop foreign/missing parents and break parent cycles in place. */
function repairTree(groups, label, scopeField) {
  for (const group of Object.values(groups)) {
    const seen = new Set([group.id])
    let cursor = group
    while (cursor.parentId !== null) {
      const parent = groups[cursor.parentId]
      if (parent === undefined || parent[scopeField] !== group[scopeField] || seen.has(parent.id)) {
        cursor.parentId = null
        break
      }
      seen.add(parent.id)
      cursor = parent
    }
  }
}

/** Copy the current document for the browser. */
export function groupSnapshotOf(store) {
  const source = normalizeGroupStore(store)
  return {
    version: source.version,
    revision: source.revision,
    sessionGroups: copy(source.sessionGroups),
    sessionMembers: copy(source.sessionMembers),
    workspaceGroups: copy(source.workspaceGroups),
    workspaceMembers: copy(source.workspaceMembers),
    migration: copy(source.migration),
  }
}

function groupRecord(store, kind, id) {
  const groups = kind === SESSION_GROUP ? store.sessionGroups : store.workspaceGroups
  return groups[id]
}

function scopeOfRecord(kind, record) {
  return kind === SESSION_GROUP ? record.workspaceId : record.scopeKey
}

function siblingOrder(groups, kind, scope, parentId, excludeId) {
  let max = -1
  for (const [id, record] of Object.entries(groups)) {
    if (id === excludeId) continue
    if (scopeOfRecord(kind, record) !== scope || record.parentId !== parentId) continue
    if (record.order > max) max = record.order
  }
  return max + 1
}

function assertGroupScope(kind, record, scope) {
  if (scopeOfRecord(kind, record) !== scope) {
    throw new GroupStoreError('bad-request', 'parent group belongs to a different scope')
  }
}

function assertNotDescendant(groups, kind, id, parentId) {
  let cursor = parentId
  const seen = new Set([id])
  while (cursor !== null) {
    if (seen.has(cursor)) throw new GroupStoreError('bad-request', 'a group cannot move inside itself')
    seen.add(cursor)
    const record = groups[cursor]
    if (record === undefined) return
    if (scopeOfRecord(kind, record) !== scopeOfRecord(kind, groups[id])) {
      throw new GroupStoreError('bad-request', 'parent group belongs to a different scope')
    }
    cursor = record.parentId
  }
}

function newGroupId(store, kind) {
  let id
  do {
    id = GROUP_ID_PREFIX[kind] + randomUUID()
  } while (store.sessionGroups[id] !== undefined || store.workspaceGroups[id] !== undefined)
  return id
}

function applyCreate(store, op) {
  const kind = op.kind === WORKSPACE_GROUP ? WORKSPACE_GROUP : op.kind === SESSION_GROUP ? SESSION_GROUP : null
  if (kind === null) throw new GroupStoreError('bad-request', 'group kind must be "session" or "workspace"')
  const groups = kind === SESSION_GROUP ? store.sessionGroups : store.workspaceGroups
  const scope = kind === SESSION_GROUP ? textOf(op.workspaceId) : (typeof op.scopeKey === 'string' ? op.scopeKey : '')
  if (kind === SESSION_GROUP && scope === '') throw new GroupStoreError('bad-request', 'workspaceId is required')
  const name = normalizeGroupName(op.name)
  const parentId = parentOf(op.parentId)
  if (parentId !== null) {
    const parent = groups[parentId]
    if (parent === undefined) throw new GroupStoreError('bad-request', 'parent group does not exist')
    assertGroupScope(kind, parent, scope)
  }
  let id = textOf(op.id)
  if (id === '') id = newGroupId(store, kind)
  if (store.sessionGroups[id] !== undefined || store.workspaceGroups[id] !== undefined) {
    throw new GroupStoreError('conflict', 'group id already exists')
  }
  const order = typeof op.order === 'number' && Number.isFinite(op.order)
    ? op.order
    : siblingOrder(groups, kind, scope, parentId, id)
  const record = kind === SESSION_GROUP
    ? { workspaceId: scope, parentId, name, order }
    : { scopeKey: scope, parentId, name, order }
  groups[id] = record
  return id
}

function applyRename(store, op) {
  const groupId = textOf(op.groupId)
  const entry = groupRecord(store, SESSION_GROUP, groupId) ?? groupRecord(store, WORKSPACE_GROUP, groupId)
  if (entry === undefined) throw new GroupStoreError('not-found', 'group does not exist')
  entry.name = normalizeGroupName(op.name)
}

function applyMove(store, op) {
  const groupId = textOf(op.groupId)
  const kind = store.sessionGroups[groupId] !== undefined ? SESSION_GROUP
    : store.workspaceGroups[groupId] !== undefined ? WORKSPACE_GROUP : null
  if (kind === null) throw new GroupStoreError('not-found', 'group does not exist')
  const groups = kind === SESSION_GROUP ? store.sessionGroups : store.workspaceGroups
  const record = groups[groupId]
  const parentId = parentOf(op.parentId)
  if (parentId !== null) {
    const parent = groups[parentId]
    if (parent === undefined) throw new GroupStoreError('bad-request', 'parent group does not exist')
    assertGroupScope(kind, parent, scopeOfRecord(kind, record))
    assertNotDescendant(groups, kind, groupId, parentId)
  }
  const order = typeof op.order === 'number' && Number.isFinite(op.order)
    ? op.order
    : siblingOrder(groups, kind, scopeOfRecord(kind, record), parentId, groupId)
  record.parentId = parentId
  record.order = order
}

function applyDelete(store, op) {
  const groupId = textOf(op.groupId)
  const kind = store.sessionGroups[groupId] !== undefined ? SESSION_GROUP
    : store.workspaceGroups[groupId] !== undefined ? WORKSPACE_GROUP : null
  if (kind === null) throw new GroupStoreError('not-found', 'group does not exist')
  const groups = kind === SESSION_GROUP ? store.sessionGroups : store.workspaceGroups
  const record = groups[groupId]
  const parentId = record.parentId
  const scope = scopeOfRecord(kind, record)
  // Children and members rise to the parent level; deleting a group must
  // never delete a session or a workspace.
  for (const child of Object.values(groups)) {
    if (child.parentId === groupId) child.parentId = parentId
  }
  const members = kind === SESSION_GROUP ? store.sessionMembers : store.workspaceMembers
  for (const [key, member] of Object.entries(members)) {
    if (member.groupId !== groupId) continue
    if (parentId === null) {
      delete members[key]
      continue
    }
    member.groupId = parentId
    if (kind === WORKSPACE_GROUP) member.scopeKey = scope
  }
  delete groups[groupId]
}

function applyAssignSession(store, op) {
  const sessionId = textOf(op.sessionId)
  const workspaceId = textOf(op.workspaceId)
  if (sessionId === '' || workspaceId === '') throw new GroupStoreError('bad-request', 'sessionId and workspaceId are required')
  const groupId = parentOf(op.groupId)
  if (groupId === null) {
    delete store.sessionMembers[sessionId]
    return
  }
  const group = store.sessionGroups[groupId]
  if (group === undefined) throw new GroupStoreError('not-found', 'session group does not exist')
  if (group.workspaceId !== workspaceId) throw new GroupStoreError('bad-request', 'session group belongs to a different workspace')
  // A manual assignment in another window wins over a pending creation hint.
  if (op.onlyIfUngrouped === true && store.sessionMembers[sessionId]) return
  store.sessionMembers[sessionId] = { workspaceId, groupId }
}

function applyAssignWorkspace(store, op) {
  const workspaceId = textOf(op.workspaceId)
  if (workspaceId === '') throw new GroupStoreError('bad-request', 'workspaceId is required')
  const groupId = parentOf(op.groupId)
  if (groupId === null) {
    delete store.workspaceMembers[workspaceId]
    return
  }
  const group = store.workspaceGroups[groupId]
  if (group === undefined) throw new GroupStoreError('not-found', 'workspace group does not exist')
  store.workspaceMembers[workspaceId] = { scopeKey: group.scopeKey, groupId }
}

function applyReorder(store, op) {
  const kind = op.kind === WORKSPACE_GROUP ? WORKSPACE_GROUP : op.kind === SESSION_GROUP ? SESSION_GROUP : null
  if (kind === null) throw new GroupStoreError('bad-request', 'group kind must be "session" or "workspace"')
  const groups = kind === SESSION_GROUP ? store.sessionGroups : store.workspaceGroups
  const scope = kind === SESSION_GROUP ? textOf(op.workspaceId) : (typeof op.scopeKey === 'string' ? op.scopeKey : '')
  if (kind === SESSION_GROUP && scope === '') throw new GroupStoreError('bad-request', 'workspaceId is required')
  const parentId = parentOf(op.parentId)
  const ids = Array.isArray(op.ids) ? op.ids.filter((id) => typeof id === 'string' && id !== '') : []
  const siblings = Object.entries(groups)
    .filter(([, record]) => scopeOfRecord(kind, record) === scope && record.parentId === parentId)
    .map(([id]) => id)
  for (const id of ids) {
    if (!siblings.includes(id)) throw new GroupStoreError('bad-request', 'reorder list contains a foreign group')
  }
  const ordered = ids.slice()
  for (const id of siblings.sort()) if (!ordered.includes(id)) ordered.push(id)
  ordered.forEach((id, index) => { groups[id].order = index })
}

/** Apply one operation list to a cloned document (pure, transactional). */
export function applyGroupOps(current, ops) {
  const store = normalizeGroupStore(current)
  const list = Array.isArray(ops) ? ops : []
  for (const op of list) {
    if (!isRecord(op)) throw new GroupStoreError('bad-request', 'operation must be an object')
    switch (op.type) {
      case 'createGroup': applyCreate(store, op); break
      case 'renameGroup': applyRename(store, op); break
      case 'moveGroup': applyMove(store, op); break
      case 'deleteGroup': applyDelete(store, op); break
      case 'assignSession': applyAssignSession(store, op); break
      case 'assignWorkspace': applyAssignWorkspace(store, op); break
      case 'reorderGroups': applyReorder(store, op); break
      default: throw new GroupStoreError('bad-request', `unknown group operation "${String(op.type)}"`)
    }
  }
  store.revision = normalizeGroupStore(current).revision + 1
  return normalizeGroupStore(store)
}

/**
 * One-shot import of the pre-v0.47 title hierarchy.
 *
 * `kind:'workspace'` imports the whole workspace-folder tree and is guarded by
 * one marker. `kind:'session'` imports one workspace's session tree and is
 * guarded by a per-workspace marker, because the browser only has session rows
 * for workspaces it has loaded. Existing groups are kept; ids must be unique.
 */
export function applyGroupMigration(current, payload) {
  const source = normalizeGroupStore(current)
  if (!isRecord(payload)) throw new GroupStoreError('bad-request', 'migration payload is required')
  const kind = payload.kind === WORKSPACE_GROUP ? WORKSPACE_GROUP : payload.kind === SESSION_GROUP ? SESSION_GROUP : null
  if (kind === null) throw new GroupStoreError('bad-request', 'migration kind must be "session" or "workspace"')
  const at = textOf(payload.at) || new Date().toISOString()
  if (kind === WORKSPACE_GROUP) {
    if (typeof source.migration.legacyWorkspacesAt === 'string' && source.migration.legacyWorkspacesAt !== '') {
      return { applied: false, store: source }
    }
  } else {
    const workspaceId = textOf(payload.workspaceId)
    if (workspaceId === '') throw new GroupStoreError('bad-request', 'workspaceId is required')
    const done = source.migration.legacySessions
    if (done !== undefined && typeof done[workspaceId] === 'string' && done[workspaceId] !== '') {
      return { applied: false, store: source }
    }
  }
  const groups = Array.isArray(payload.groups) ? payload.groups : []
  const members = Array.isArray(payload.members) ? payload.members : []
  for (const group of groups) {
    if (!isRecord(group)) throw new GroupStoreError('bad-request', 'migration group must be an object')
    const id = textOf(group.id)
    if (id === '') throw new GroupStoreError('bad-request', 'migration group id is required')
    if (source.sessionGroups[id] !== undefined || source.workspaceGroups[id] !== undefined) {
      throw new GroupStoreError('conflict', 'migration group id already exists')
    }
    applyCreate(source, { ...group, kind, type: 'createGroup' })
  }
  for (const member of members) {
    if (!isRecord(member)) throw new GroupStoreError('bad-request', 'migration member must be an object')
    if (kind === WORKSPACE_GROUP) applyAssignWorkspace(source, { ...member, type: 'assignWorkspace' })
    else applyAssignSession(source, { ...member, type: 'assignSession' })
  }
  if (kind === WORKSPACE_GROUP) {
    source.migration.legacyWorkspacesAt = at
  } else {
    const workspaceId = textOf(payload.workspaceId)
    source.migration.legacySessions = { ...(source.migration.legacySessions || {}), [workspaceId]: at }
  }
  source.revision = normalizeGroupStore(current).revision + 1
  return { applied: true, store: normalizeGroupStore(source) }
}

/** Warning sink that never throws. */
function warn(options, message, error) {
  if (typeof options.warn !== 'function') return
  try {
    options.warn(message + (error === undefined ? '' : ': ' + String(error)))
  } catch { /* a logger must not break storage */ }
}

/**
 * Load or create the group store.
 *
 * Reads happen once at open; every successful write updates memory only after
 * the atomic file write resolves, so a failed write leaves the previous state
 * intact and the caller sees the failure. Mutations are serialized.
 */
export async function openGroupStore(options = {}) {
  const file = typeof options.file === 'string' && options.file !== '' ? options.file : groupStoreFile()
  let data = emptyGroupStore()
  let chain = Promise.resolve()

  try {
    const text = await readFile(file, 'utf8')
    data = normalizeGroupStore(JSON.parse(text))
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      warn(options, '[dsh-better-workspace] group store was unreadable; starting empty', error)
    }
  }

  const write = async (next) => {
    await mkdir(dirname(file), { recursive: true })
    const temporary = `${file}.tmp-${process.pid}-${Date.now()}`
    await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', 'utf8')
    await rename(temporary, file)
    data = next
  }

  const mutate = (build) => {
    const task = chain.then(async () => {
      const next = build(data)
      await write(next)
      return groupSnapshotOf(data)
    })
    chain = task.then(() => undefined, () => undefined)
    return task
  }

  return {
    /** Full document copy for the browser. */
    snapshot() {
      return groupSnapshotOf(data)
    },
    /** Apply an operation list atomically; returns the new snapshot. */
    async mutate(ops) {
      return await mutate((current) => applyGroupOps(current, ops))
    },
    /** One-shot legacy import; returns { applied, snapshot }. */
    async migrate(payload) {
      let applied = false
      const snapshot = await mutate((current) => {
        const result = applyGroupMigration(current, payload)
        applied = result.applied
        return result.store
      })
      return { applied, snapshot }
    },
    /** True until the workspace title hierarchy has been imported once. */
    needsLegacyWorkspaceMigration() {
      return typeof data.migration.legacyWorkspacesAt !== 'string' || data.migration.legacyWorkspacesAt === ''
    },
    /** True until this workspace's session hierarchy has been imported once. */
    needsLegacySessionMigration(workspaceId) {
      const done = data.migration.legacySessions
      return done === undefined || typeof done[workspaceId] !== 'string' || done[workspaceId] === ''
    },
    /** The file this handle persists to (diagnostics/tests). */
    file,
  }
}
