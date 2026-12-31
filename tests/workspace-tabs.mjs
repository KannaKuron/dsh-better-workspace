import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { applyGroupOps, emptyGroupStore } from '../src/group-store.js'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
function block(start, end) {
  const a = source.indexOf(start)
  const b = source.indexOf(end, a + start.length)
  assert.ok(a !== -1 && b > a, start)
  return source.slice(a, b)
}
const logic = new Function('storeKit', [
  block('const basename =', 'const normPath ='),
  block('const DISK_SEP =', 'const countWorkspaces ='),
  block('const groupOrderCompare =', 'const groupArchiveIds ='),
  block('const workspaceGroupIdOf =', 'const groupRecordOf ='),
  block('const createViewStore =', '/* ========================= title cache'),
  block('const shellText =', 'const officialLabel ='),
  block('const sessionStatusLabels =', 'const PULSE_RANK ='),
  block('const statusFilters =', 'function WorkspaceFilters('),
  'return { buildTree, workspaceScope, matchesSessionStatus, statusProjection, tabMoveOf, createViewStore }',
].join('\n'))({ defineStore: x => x })
const { buildTree, workspaceScope, matchesSessionStatus, statusProjection, tabMoveOf } = logic

const items = [['a', '/a'], ['child', '/a/api'], ['grand', '/a/api/tests'], ['b', '/b'], ['c', '/c']]
  .map(([workspaceId, path]) => ({ workspaceId, path, title: workspaceId + '/title' }))
const create = (id, parentId, scopeKey = '') => ({ type: 'createGroup', kind: 'workspace', id, parentId, scopeKey, name: id })
const put = (workspaceId, groupId) => ({ type: 'assignWorkspace', workspaceId, groupId })
const state = applyGroupOps(emptyGroupStore(), [
  create('wg_p'), create('wg_sub', 'wg_p'), create('wg_q'), create('wg_disk', null, 'a'),
  put('a', 'wg_sub'), put('b', 'wg_q'), put('child', 'wg_disk'),
])
const render = groups => buildTree(items, 'disk-slash', {}, {}, groups)
const tree = render(state)

test('tabs partition root workspaces once with all descendants and preserve tree order', () => {
  const nested = workspaceScope(tree, 'wg_p')
  assert.deepEqual([...nested.ids].sort(), ['a', 'child', 'grand'])
  assert.equal(nested.level.folders[0].id, 'wg_sub')
  assert.deepEqual([...workspaceScope(tree, 'wg_q').ids], ['b'])
  const loose = workspaceScope(tree, 'ungrouped')
  assert.deepEqual([...loose.ids], ['c'])
  assert.deepEqual(loose.level.seq.map(item => item.entry.workspaceId), ['c'])
  assert.equal(workspaceScope(tree, 'all').level, tree)
  assert.equal(workspaceScope(tree, 'missing').ids, null)
  assert.equal(workspaceScope(tree, 'wg_disk').ids, null)
})

test('tab drops update host membership once and leave disk children and names alone', () => {
  const source = { workspaceId: 'a', groupId: 'wg_sub' }
  const move = tabMoveOf(tree, source, 'wg_q')
  assert.deepEqual(move, put('a', 'wg_q'))
  const moved = applyGroupOps(state, [move])
  const next = render(moved)
  assert.deepEqual([...workspaceScope(next, 'wg_q').ids].sort(), ['a', 'b', 'child', 'grand'])
  assert.deepEqual(moved.workspaceMembers.child, state.workspaceMembers.child)
  assert.equal(tabMoveOf(next, source, 'ungrouped'), null, 'stale drag')
  const detach = tabMoveOf(next, { ...source, groupId: 'wg_q' }, 'ungrouped')
  assert.deepEqual(detach, put('a', null))
  const loose = workspaceScope(render(applyGroupOps(moved, [detach])), 'ungrouped')
  assert.deepEqual([...loose.ids].sort(), ['a', 'c', 'child', 'grand'])
  assert.equal(loose.level.workspaces[0].title, 'a/title')
})

test('invalid targets and cross-disk drops never produce an operation', () => {
  for (const id of ['all', 'wg_q', 'wg_disk', 'missing']) {
    assert.equal(tabMoveOf(tree, { workspaceId: 'b', groupId: 'wg_q' }, id), null)
  }
  assert.equal(tabMoveOf(tree, { workspaceId: 'child', groupId: 'wg_disk' }, 'wg_q'), null)
  assert.equal(tabMoveOf(tree, { workspaceId: 'grand' }, 'wg_q'), null)
  assert.equal(tabMoveOf(tree, { workspaceId: 'c' }, 'ungrouped'), null)
})

test('the visible primary lamp wins over concurrent work and unread completion', () => {
  const filters = ['all', 'pending', 'running', 'unread', 'failed']
  const selected = row => filters.filter(key => matchesSessionStatus(row, key))
  for (const pending of ['approval', 'plan-review', 'question']) {
    assert.deepEqual(selected({ pending, running: true, completed: true }), ['all', 'pending'])
  }
  assert.deepEqual(selected({ running: true, completed: true }), ['all', 'running'])
  assert.deepEqual(selected({ subagents: 1 }), ['all', 'running'])
  assert.deepEqual(selected({ completed: true }), ['all', 'unread'])
  assert.deepEqual(selected({ completed: true, failed: true }), ['all', 'failed'])
  assert.deepEqual(selected({ completed: true, archived: true }), ['all'])
  assert.deepEqual(selected({ archived: true, pending: 'approval' }), ['all', 'pending'])
  assert.deepEqual(selected({ failed: true, completed: false }), ['all'])
})

test('status filtering retains ancestors, not unrelated groups, workspaces or sessions', () => {
  const rows = entry => entry.workspaceId === 'grand' ? [{ completed: true }, { pending: 'approval' }] : []
  const result = statusProjection(tree, rows, 'pending')
  assert.deepEqual([...result.keys()].sort(), ['a', 'child', 'grand'])
  assert.deepEqual(result.get('a'), [])
  assert.deepEqual(result.get('grand'), [{ pending: 'approval' }])
  assert.equal(statusProjection(workspaceScope(tree, 'wg_q').level, rows, 'pending').size, 0)
})

test('layout switch remembers tree variant; opt-out persists without changing disclosure state', () => {
  const { init, actions } = logic.createViewStore()
  const d = init()
  assert.equal(d.prefs.workspaceTabs, true)
  actions.setExpanded(d, 'wg_q', false)
  actions.setGroupBy(d, 'workspace')
  actions.setGroupBy(d, 'flat')
  actions.setGroupBy(d, 'flat')
  assert.equal(d.treeLayout, 'workspace')
  actions.setGroupBy(d, d.treeLayout)
  actions.setPref(d, 'workspaceTabs', false)
  assert.equal(d.prefs.workspaceTabs, false)
  assert.deepEqual(d.expanded, { wg_q: false })
})

function renderFilters({ flat = false, status = 'all', ui = {}, tabs = [] } = {}) {
  const E = (type, props, ...children) => ({ type, props, children })
  const component = new Function('E', 'ui', 'icon', 'SegGroup', 'toolbarHint',
    block('const statusFilters =', 'function SettingsTabList(') + '\nreturn WorkspaceFilters'
  )(E, ui, name => E(name, {}), 'SegGroup', (label, element) => element)
  const changes = []
  const root = component({ t: key => key, tabs, flat, status, panelId: 'list', dropProps: () => ({}),
    layout: value => changes.push(['layout', value]), setStatus: value => changes.push(['status', value]) })
  const [groups, row] = root.children
  const [layout, choices] = row.children
  return { groups, layout, choices, radios: choices.children[0], changes }
}

test('workspace groups sit above independent icon layout and text status controls', () => {
  const ui = { SegmentedTabs() {}, Pill() {} }
  const { groups, layout, choices, radios, changes } = renderFilters({ ui, status: 'pending', tabs: [{ id: 'all', name: 'All' }] })
  assert.equal(groups.props['aria-label'], 'tabs.groups')
  assert.equal(layout.type, ui.SegmentedTabs)
  assert.equal(layout.props.value, 'tree')
  assert.deepEqual(layout.props.items.map(({ label }) => [label.props['aria-label'], label.children[0].type]), [
    ['tabs.tree', 'IconWorkspaceTreeOutlineRegular'], ['tabs.flat', 'IconFlatListOutlineRegular'],
  ])
  assert.equal(choices.props.role, 'radiogroup')
  assert.deepEqual(radios.map(r => r.children[0].children[0]), ['tabs.all', 'tabs.unread', 'tabs.pending', 'tabs.running', 'tabs.failed'])
  assert.ok(radios.every(r => r.type === ui.Pill && r.props.role === 'radio'))
  assert.deepEqual(radios.filter(r => r.props['aria-checked']), [radios[2]])
  assert.deepEqual(radios.map(r => r.props.tabIndex), [-1, -1, 0, -1, -1])
  radios[2].props.onClick()
  radios[4].props.onClick()
  layout.props.onChange('flat')
  assert.deepEqual(changes, [['status', 'failed'], ['layout', 'flat']])
})

test('status radios stay keyboard accessible without primitives, group tabs or a menu', () => {
  const { groups, radios, changes, layout } = renderFilters({ flat: true })
  assert.equal(groups, null)
  assert.equal(layout.props.value, 'flat')
  assert.ok(radios.every(r => r.type === 'button'))
  const focus = []
  const parentElement = { querySelectorAll: () => radios.map((_, i) => ({ focus: () => focus.push(i) })) }
  const press = (i, key) => radios[i].props.onKeyDown({ key, currentTarget: { parentElement }, preventDefault() {}, stopPropagation() {} })
  press(0, 'ArrowLeft')
  press(4, 'ArrowRight')
  press(0, 'End')
  press(4, 'Home')
  press(0, 'Tab')
  assert.deepEqual(focus, [4, 0, 4, 0])
  assert.deepEqual(changes.map(([, value]) => value), ['failed', 'all', 'failed', 'all'])
})

test('a read receipt overrides stale summary completion, including after status removal', () => {
  const unread = new Function(block('const unreadOf =', 'const visiblePendingKind =') + '\nreturn unreadOf')()
  const summary = { completed: true }
  assert.equal(unread(null, undefined, summary), true)
  assert.equal(unread(new Map(), undefined, summary), false)
  assert.equal(unread(new Map(), { completionUnread: false }, summary), false)
  assert.equal(unread(new Map(), { completionUnread: true }, {}), true)
})
