import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dispatchGroupApi } from '../src/group-api.js'
import { applyGroupOps, emptyGroupStore } from '../src/group-store.js'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('const groupOrderCompare ='), source.indexOf('const sessionDragGroupIdOf ='))
const load = (apply, get) => new Function('applyGroupOps', 'getGroupState',
  helpers + `\nreturn { createSessionTracker, newSessionGroupPlan, placeNewSession }`)(apply, get)
const { createSessionTracker, newSessionGroupPlan } = load()
const workspace = { workspaceId: 'w', sessionIds: ['prev', 'new'] }
const request = { sessionId: 'new', previousId: 'prev' }
const create = (id, workspaceId = 'w', parentId = null) => ({
  type: 'createGroup', kind: 'session', workspaceId, parentId, id, name: 'Test / ' + id,
})
const assign = (sessionId, groupId) => ({ type: 'assignSession', workspaceId: 'w', sessionId, groupId })
const store = (...ops) => applyGroupOps(emptyGroupStore(), ops)
const plan = (...ops) => newSessionGroupPlan(store(...ops), workspace, request)

test('only a fresh main blank after restoration is considered, exactly once', () => {
  const track = createSessionTracker()
  const visit = (id, blank = true, enabled = true) => track(true, ['old', 'draft'], id, blank, enabled)
  assert.equal(track(false, [], undefined, false, true), null)
  assert.equal(visit(undefined), null)
  assert.equal(visit('old'), null)
  assert.equal(visit('draft'), null)
  assert.equal(visit('prev', false), null)
  assert.deepEqual(visit('new'), request)
  assert.equal(visit('new'), null)
  assert.equal(visit('prev', false), null)
  assert.equal(visit('new'), null)
  assert.equal(visit('disabled', true, false), null)
  assert.equal(visit('disabled'), null)
  assert.equal(track(false, [], undefined, false, true), null)
  assert.equal(visit('restored'), null)
})

test('the first creation from an empty view is new; a preexisting draft is not', () => {
  const track = createSessionTracker()
  assert.equal(track(true, ['draft'], undefined, false, true), null)
  assert.deepEqual(track(true, ['draft', 'new'], 'new', true, true), { sessionId: 'new', previousId: undefined })
  assert.equal(track(true, ['draft', 'new'], 'draft', true, true), null)
  assert.equal(track(true, [], undefined, false, true), null)
  assert.deepEqual(track(true, ['next'], 'next', true, true), { sessionId: 'next', previousId: undefined })
})

test('only explicit session groups of the target workspace count, including empty groups', () => {
  const other = create('sg_other', 'other')
  assert.equal(plan(), null)
  assert.equal(plan(other, { type: 'createGroup', kind: 'workspace', name: 'w', scopeKey: '', id: 'wg_a' }), null)
  assert.equal(plan(other, create('sg_a')).groupId, 'sg_a')
  assert.equal(plan(create('sg_a'), create('sg_b')).groupId, null)
  assert.equal(plan(create('sg_a'), assign('new', 'sg_a')), null)
})

test('follow the previous nested group by id, never across a workspace boundary', () => {
  const state = store(create('sg_a'), create('sg_b', 'w', 'sg_a'), assign('prev', 'sg_b'))
  assert.equal(newSessionGroupPlan(state, workspace, request).groupId, 'sg_b')
  assert.equal(newSessionGroupPlan(state, { ...workspace, sessionIds: ['new'] }, request).groupId, null)
  assert.equal(newSessionGroupPlan(state, { ...workspace, sessionIds: ['prev'] }, request), null)
  state.sessionMembers.prev.workspaceId = 'other'
  assert.equal(newSessionGroupPlan(state, workspace, request).groupId, null)
})

test('a seeded fork never gets a group picker and ordinary snapshot reads stay unchanged', async () => {
  const snapshot = store(create('sg_a'))
  const db = { snapshot: () => snapshot }
  const sessions = { get: id => ({ header: { isSeeded: id === 'fork' } }) }
  const read = id => dispatchGroupApi(db, 'snapshot', { newSessionId: id }, sessions)
  assert.deepEqual(await read('fork'), { skip: true })
  assert.deepEqual(await read('new'), { snapshot })
  const side = { get: () => ({ header: { origin: 'side' } }) }
  assert.deepEqual(await dispatchGroupApi(db, 'snapshot', { newSessionId: 'side' }, side), { skip: true })
  assert.deepEqual(await dispatchGroupApi(db, 'snapshot', {}), { snapshot })
})

test('automatic and manual picks persist through the group API, reveal ancestors and respect racing moves', async () => {
  let state = store(create('sg_a'), create('sg_b', 'w', 'sg_a'))
  const db = { mutate: ops => (state = applyGroupOps(state, ops)) }
  const save = async ops => !!(await dispatchGroupApi(db, 'mutate', { ops })).snapshot
  const { placeNewSession } = load(save, () => state)
  const expanded = []
  const actions = {
    setSessionsExpanded: (key, open) => expanded.push([key, open]),
    setSessionGroupExpanded: (key, open) => expanded.push([key, open]),
  }
  const target = newSessionGroupPlan(state, workspace, request)
  assert.equal(await placeNewSession(target, 'sg_b', actions), true)
  assert.equal(state.sessionMembers.new.groupId, 'sg_b')
  assert.deepEqual(expanded, [['w|sg_b', true], ['w|sg_a', true]])
  await save([assign('new', 'sg_a')])
  await placeNewSession(target, 'sg_b', actions)
  assert.equal(state.sessionMembers.new.groupId, 'sg_a')
  assert.equal(await load(async () => false).placeNewSession(target, 'sg_b', {}), false)
})

test('the picker uses the host overlay, setting and explicit ids, not a key listener', () => {
  assert.ok(source.includes("name: 'shell.overlay', id: 'better-workspace.new-session-group'"))
  assert.ok(source.includes("setPref('groupNewSessions', value)"))
  assert.ok(source.includes('s.prefs?.groupNewSessions !== false'))
  assert.ok(source.includes('onClick: () => pick(child.id)'))
  assert.ok(source.includes("onClick: onClose }, t('group.ungrouped')"))
})
