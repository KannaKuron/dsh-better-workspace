import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

import {
  GROUP_STORE_VERSION,
  GroupStoreError,
  SESSION_GROUP,
  WORKSPACE_GROUP,
  applyGroupMigration,
  applyGroupOps,
  emptyGroupStore,
  groupSnapshotOf,
  groupStoreFile,
  normalizeGroupName,
  normalizeGroupStore,
  openGroupStore,
} from '../src/group-store.js'

const id = (suffix) => 'sg_' + suffix
const wid = (suffix) => 'wg_' + suffix

function base() {
  return emptyGroupStore()
}

function codeOf(fn) {
  try {
    fn()
  } catch (error) {
    assert.ok(error instanceof GroupStoreError, 'expected GroupStoreError, got ' + String(error))
    return error.code
  }
  assert.fail('expected the operation to throw')
}

test('v0.47.0: group store file lives under the DSH home', () => {
  assert.equal(groupStoreFile({ DSH_HOME: '/tmp/example-home' }), join(resolve('/tmp/example-home'), 'storages', 'better-workspace', 'groups.json'))
  assert.match(groupStoreFile({}).replace(/\\/g, '/'), /\.dsh\/storages\/better-workspace\/groups\.json$/)
})

test('v0.47.0: createGroup stores explicit records with deterministic parent/order', () => {
  const store = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: ' Frontend ', id: id('a') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'Components', parentId: id('a'), id: id('a2') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'Backend', id: id('a3') },
  ])
  assert.equal(store.revision, 1)
  assert.deepEqual(Object.keys(store.sessionGroups).sort(), [id('a'), id('a2'), id('a3')].sort())
  assert.equal(store.sessionGroups[id('a')].name, 'Frontend')
  assert.equal(store.sessionGroups[id('a')].parentId, null)
  assert.equal(store.sessionGroups[id('a')].order, 0)
  assert.equal(store.sessionGroups[id('a2')].parentId, id('a'))
  assert.equal(store.sessionGroups[id('a2')].order, 0)
  assert.equal(store.sessionGroups[id('a3')].order, 1)
  assert.equal(store.sessionGroups[id('a2')].workspaceId, 'ws1')
})

test('v0.47.0: createGroup accepts client ids and keeps "/" as plain text', () => {
  const store = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'web/frontend', id: wid('web') },
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'Nested', parentId: wid('web'), id: wid('nested') },
  ])
  assert.equal(store.workspaceGroups[wid('web')].name, 'web/frontend')
  assert.equal(store.workspaceGroups[wid('nested')].parentId, wid('web'))
  assert.equal(store.workspaceGroups[wid('nested')].scopeKey, '')
})

test('v0.47.0: group creation rejects a foreign parent scope and duplicate ids', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
  ])
  assert.equal(codeOf(() => applyGroupOps(seed, [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws2', name: 'B', parentId: id('a') },
  ])), 'bad-request')
  assert.equal(codeOf(() => applyGroupOps(seed, [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'again', id: id('a') },
  ])), 'conflict')
  assert.equal(codeOf(() => applyGroupOps(seed, [
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'workspace id collision', id: id('a') },
  ])), 'conflict')
})

test('v0.47.0: names trim, reject empty and overlong values, and never split slashes', () => {
  assert.equal(normalizeGroupName('  a/b  '), 'a/b')
  assert.equal(codeOf(() => normalizeGroupName('   ')), 'bad-request')
  assert.equal(codeOf(() => normalizeGroupName('x'.repeat(201))), 'bad-request')
})

test('v0.47.0: renameGroup changes only the label', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'Old', id: id('a') },
    { type: 'assignSession', sessionId: 's1', workspaceId: 'ws1', groupId: id('a') },
  ])
  const store = applyGroupOps(seed, [{ type: 'renameGroup', groupId: id('a'), name: 'New/Name' }])
  assert.equal(store.sessionGroups[id('a')].name, 'New/Name')
  assert.deepEqual(store.sessionMembers.s1, { workspaceId: 'ws1', groupId: id('a') })
})

test('v0.47.0: moveGroup changes parent/order and refuses cycles or foreign scopes', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'B', parentId: id('a'), id: id('b') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws2', name: 'Other', id: id('other') },
  ])
  assert.equal(codeOf(() => applyGroupOps(seed, [{ type: 'moveGroup', groupId: id('a'), parentId: id('b') }])), 'bad-request')
  assert.equal(codeOf(() => applyGroupOps(seed, [{ type: 'moveGroup', groupId: id('a'), parentId: id('other') }])), 'bad-request')
  const store = applyGroupOps(seed, [{ type: 'moveGroup', groupId: id('b'), parentId: null }])
  assert.equal(store.sessionGroups[id('b')].parentId, null)
  assert.equal(store.sessionGroups[id('b')].order, 1)
})

test('v0.47.0: deleting a group promotes its children and members to the parent level', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'B', parentId: id('a'), id: id('b') },
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'C', parentId: id('b'), id: id('c') },
    { type: 'assignSession', sessionId: 's1', workspaceId: 'ws1', groupId: id('b') },
    { type: 'assignSession', sessionId: 's2', workspaceId: 'ws1', groupId: id('c') },
  ])
  const store = applyGroupOps(seed, [{ type: 'deleteGroup', groupId: id('a') }])
  assert.equal(store.sessionGroups[id('a')], undefined)
  assert.equal(store.sessionGroups[id('b')].parentId, null)
  assert.equal(store.sessionGroups[id('c')].parentId, id('b'))
  assert.deepEqual(store.sessionMembers.s1, { workspaceId: 'ws1', groupId: id('b') })
  assert.deepEqual(store.sessionMembers.s2, { workspaceId: 'ws1', groupId: id('c') })
})

test('v0.47.0: assignSession is scoped to one workspace and null returns to the root', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
  ])
  assert.equal(codeOf(() => applyGroupOps(seed, [
    { type: 'assignSession', sessionId: 's1', workspaceId: 'ws2', groupId: id('a') },
  ])), 'bad-request')
  assert.equal(seed.sessionMembers.s1, undefined)
  const moved = applyGroupOps(seed, [{ type: 'assignSession', sessionId: 's1', workspaceId: 'ws1', groupId: id('a') }])
  assert.deepEqual(moved.sessionMembers.s1, { workspaceId: 'ws1', groupId: id('a') })
  const cleared = applyGroupOps(moved, [{ type: 'assignSession', sessionId: 's1', workspaceId: 'ws1', groupId: null }])
  assert.equal(cleared.sessionMembers.s1, undefined)
})

test('v0.47.0: assignWorkspace records the group scope and null clears it', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'workspace', scopeKey: 'outer', name: 'A', id: wid('a') },
  ])
  const moved = applyGroupOps(seed, [{ type: 'assignWorkspace', workspaceId: 'w1', groupId: wid('a') }])
  assert.deepEqual(moved.workspaceMembers.w1, { scopeKey: 'outer', groupId: wid('a') })
  const cleared = applyGroupOps(moved, [{ type: 'assignWorkspace', workspaceId: 'w1', groupId: null }])
  assert.equal(cleared.workspaceMembers.w1, undefined)
  assert.equal(codeOf(() => applyGroupOps(seed, [{ type: 'assignWorkspace', workspaceId: 'w1', groupId: wid('missing') }])), 'not-found')
})

test('v0.47.0: reorderGroups accepts only siblings and appends unlisted ones', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'A', id: wid('a') },
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'B', id: wid('b') },
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'C', id: wid('c') },
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'Child', parentId: wid('a'), id: wid('child') },
  ])
  assert.equal(codeOf(() => applyGroupOps(seed, [
    { type: 'reorderGroups', kind: 'workspace', scopeKey: '', parentId: null, ids: [wid('child')] },
  ])), 'bad-request')
  const store = applyGroupOps(seed, [
    { type: 'reorderGroups', kind: 'workspace', scopeKey: '', parentId: null, ids: [wid('c'), wid('a')] },
  ])
  assert.deepEqual([wid('c'), wid('a'), wid('b')].map((key) => [key, store.workspaceGroups[key].order]), [
    [wid('c'), 0], [wid('a'), 1], [wid('b'), 2],
  ])
  assert.equal(store.workspaceGroups[wid('child')].order, 0)
})

test('v0.47.0: one failed op rolls the whole batch back, including the revision', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
  ])
  assert.throws(() => applyGroupOps(seed, [
    { type: 'renameGroup', groupId: id('a'), name: 'Renamed' },
    { type: 'assignSession', sessionId: 's1', workspaceId: 'ws2', groupId: id('a') },
  ]), (error) => error instanceof GroupStoreError && error.code === 'bad-request')
  assert.equal(seed.sessionGroups[id('a')].name, 'A')
  assert.equal(seed.revision, 1)
  assert.equal(seed.sessionMembers.s1, undefined)
})

test('v0.47.0: workspace migration runs once and keeps existing groups', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'Kept', id: wid('kept') },
  ])
  const first = applyGroupMigration(seed, {
    kind: 'workspace', at: '2026-12-01T00:00:00.000Z',
    groups: [{ id: wid('legacy'), scopeKey: '', parentId: null, name: 'Legacy', order: 0 }],
    members: [{ workspaceId: 'w1', groupId: wid('legacy') }],
  })
  assert.equal(first.applied, true)
  assert.equal(first.store.migration.legacyWorkspacesAt, '2026-12-01T00:00:00.000Z')
  assert.equal(first.store.workspaceGroups[wid('kept')].name, 'Kept')
  assert.deepEqual(first.store.workspaceMembers.w1, { scopeKey: '', groupId: wid('legacy') })
  const second = applyGroupMigration(first.store, {
    kind: 'workspace', at: 'later',
    groups: [{ id: wid('other'), scopeKey: '', parentId: null, name: 'Other', order: 0 }],
    members: [],
  })
  assert.equal(second.applied, false)
  assert.equal(second.store.workspaceGroups[wid('other')], undefined)
  assert.equal(second.store.workspaceGroups[wid('legacy')].name, 'Legacy')
})

test('v0.47.0: session migration is guarded per workspace', () => {
  const seed = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws2', name: 'Kept', id: id('kept') },
  ])
  const payload = (workspaceId, groupId, name) => ({
    kind: 'session', workspaceId, at: '2026-12-01T00:00:00.000Z',
    groups: [{ id: groupId, workspaceId, parentId: null, name, order: 0 }],
    members: [{ sessionId: 's-' + workspaceId, workspaceId, groupId }],
  })
  const first = applyGroupMigration(seed, payload('ws1', id('legacy'), 'Legacy'))
  assert.equal(first.applied, true)
  assert.equal(first.store.sessionGroups[id('legacy')].workspaceId, 'ws1')
  assert.deepEqual(first.store.sessionMembers['s-ws1'], { workspaceId: 'ws1', groupId: id('legacy') })
  const repeat = applyGroupMigration(first.store, payload('ws1', id('new'), 'New'))
  assert.equal(repeat.applied, false)
  assert.equal(repeat.store.sessionGroups[id('new')], undefined)
  const other = applyGroupMigration(first.store, payload('ws2', id('other'), 'Other'))
  assert.equal(other.applied, true)
  assert.equal(other.store.sessionMembers['s-ws1'].groupId, id('legacy'))
})

test('v0.47.0: normalize repairs foreign/missing parents, cycles and stale members', () => {
  const repaired = normalizeGroupStore({
    version: 1,
    revision: 4,
    sessionGroups: {
      [id('a')]: { workspaceId: 'ws1', parentId: id('b'), name: 'A' },
      [id('b')]: { workspaceId: 'ws1', parentId: id('a'), name: 'B' },
      [id('foreign')]: { workspaceId: 'ws1', parentId: id('other'), name: 'Child' },
      [id('bad')]: { workspaceId: '', name: 'No workspace' },
      [id('empty')]: { workspaceId: 'ws1', name: '   ' },
    },
    workspaceGroups: {
      [wid('other')]: { scopeKey: 'two', name: 'Other' },
    },
    sessionMembers: {
      's1': { workspaceId: 'ws1', groupId: id('a') },
      's2': { workspaceId: 'ws2', groupId: id('a') },
      's3': { workspaceId: 'ws1', groupId: id('empty') },
    },
    workspaceMembers: {
      'w1': { scopeKey: 'two', groupId: wid('other') },
      'w2': { scopeKey: 'one', groupId: wid('other') },
      'w3': { scopeKey: 'two', groupId: wid('missing') },
    },
    migration: { legacyWorkspacesAt: 'ok', legacySessions: { ws1: 'ok', '': 'bad', ws2: 5 } },
  })
  assert.equal(repaired.revision, 4)
  assert.equal(repaired.sessionGroups[id('bad')], undefined)
  assert.equal(repaired.sessionGroups[id('empty')], undefined)
  assert.equal(repaired.sessionGroups[id('foreign')].parentId, null)
  // The cycle is broken at exactly one edge, leaving a walkable root.
  assert.equal(repaired.sessionGroups[id('a')].parentId === null || repaired.sessionGroups[id('b')].parentId === null, true)
  assert.equal(repaired.sessionMembers.s2, undefined)
  assert.equal(repaired.sessionMembers.s3, undefined)
  assert.equal(repaired.sessionMembers.s1.groupId, id('a'))
  assert.equal(repaired.workspaceMembers.w1.scopeKey, 'two')
  assert.equal(repaired.workspaceMembers.w2.scopeKey, 'two')
  assert.equal(repaired.workspaceMembers.w3, undefined)
  assert.equal(repaired.migration.legacyWorkspacesAt, 'ok')
  assert.deepEqual(repaired.migration.legacySessions, { ws1: 'ok' })
  assert.equal(repaired.version, GROUP_STORE_VERSION)
})

test('v0.47.0: openGroupStore persists atomically and serializes concurrent mutations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bw-groups-'))
  const file = join(dir, 'nested', 'groups.json')
  const store = await openGroupStore({ file })
  assert.equal(store.needsLegacyWorkspaceMigration(), true)
  assert.equal(store.needsLegacySessionMigration('ws1'), true)
  await Promise.all([
    store.mutate([{ type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') }]),
    store.mutate([{ type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'B', id: id('b') }]),
  ])
  const reopened = await openGroupStore({ file })
  const snapshot = reopened.snapshot()
  assert.equal(snapshot.revision, 2)
  assert.equal(snapshot.sessionGroups[id('a')].name, 'A')
  assert.equal(snapshot.sessionGroups[id('b')].name, 'B')
  assert.equal(snapshot.migration.legacyWorkspacesAt, undefined)
  await assert.rejects(reopened.mutate([{ type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'again', id: id('a') }]), (error) => error.code === 'conflict')
  const afterFailure = await openGroupStore({ file })
  assert.equal(afterFailure.snapshot().revision, 2)
  assert.equal(afterFailure.snapshot().sessionGroups[id('a')].name, 'A')
  await rm(dir, { recursive: true, force: true })
})

test('v0.47.0: an unreadable store starts empty and rewrites on the next mutation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bw-groups-bad-'))
  const file = join(dir, 'groups.json')
  await writeFile(file, '{not json', 'utf8')
  const store = await openGroupStore({ file, warn: () => {} })
  assert.equal(store.snapshot().revision, 0)
  await store.mutate([{ type: 'createGroup', kind: 'workspace', scopeKey: '', name: 'A', id: wid('a') }])
  const text = await readFile(file, 'utf8')
  assert.match(text, /"revision": 1/)
  assert.match(text, /"A"/)
  await rm(dir, { recursive: true, force: true })
})

test('v0.47.0: group snapshots are deep copies', () => {
  const store = applyGroupOps(base(), [
    { type: 'createGroup', kind: 'session', workspaceId: 'ws1', name: 'A', id: id('a') },
  ])
  const snapshot = groupSnapshotOf(store)
  snapshot.sessionGroups[id('a')].name = 'mutated'
  assert.equal(store.sessionGroups[id('a')].name, 'A')
})