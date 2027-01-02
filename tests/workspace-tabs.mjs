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
  'return { buildTree, orderWorkspaceTreeByRecency, diskParentMapOf, workspaceTabsOf, workspaceScope, statusProjection, tabMoveOf, createViewStore, tabLightStateOfRows, attentionSessionOf, tabLightsOfTabs, TAB_LIGHT_RANK, tabRowsOf, expBadgeVariantOf, tabStyleKeyOf, stableAutoColorTokenOf, tabIconSpecOf, tabMeasureOfElements, tabVpHeightForRows, reorderTargetOf, isSortableTabId, bindSessionTab }',
].join('\n'))({ defineStore: x => x })
const { buildTree, workspaceScope, statusProjection, tabMoveOf } = logic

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

const parents = logic.diskParentMapOf(items)
const tabsFor = level => logic.workspaceTabsOf(level, parents, key => key)
const tabIds = level => tabsFor(level).map(tab => tab.id)
const roots = ['all', 'workspace:a', 'workspace:b', 'workspace:c']

test('new session follows the active workspace, not the previous blank', () => {
  const proto = { startSession(id, options) { return [id ?? this.current, options] } }
  const nav = Object.assign(Object.create(proto), { current: 'a' })
  const registry = { getSnapshot: () => ({ phase: 'ready', items }) }
  for (const id of ['b', 'c', 'b']) {
    const release = logic.bindSessionTab(nav, registry, 'workspace:' + id)
    assert.deepEqual(nav.startSession(), [id, undefined]) // shortcut
    assert.deepEqual(nav.startSession(undefined), [id, undefined]) // sidebar
    assert.deepEqual(nav.startSession('child'), ['child', undefined])
    const options = { prompt: 'keep' }
    assert.deepEqual(nav.startSession(undefined, options), ['a', options])
    release()
    assert.equal(Object.hasOwn(nav, 'startSession'), false)
  }
  for (const tab of ['all', 'ungrouped', 'wg_p', 'workspace:deleted']) {
    const release = logic.bindSessionTab(nav, registry, tab)
    assert.deepEqual(nav.startSession(), ['a', undefined])
    release?.()
  }
})

test('a removed target falls back immediately and cleanup respects later wrappers', () => {
  const snapshot = { phase: 'ready', items }
  const registry = { getSnapshot: () => snapshot }
  const nav = { startSession: id => id ?? 'native' }
  const original = nav.startSession
  const reset = logic.bindSessionTab(nav, registry, 'workspace:b')
  reset()
  assert.equal(nav.startSession, original)
  const release = logic.bindSessionTab(nav, registry, 'workspace:b')
  snapshot.items = []
  assert.equal(nav.startSession(), 'native')
  snapshot.items = items
  const wrapped = nav.startSession
  const later = () => wrapped()
  nav.startSession = later
  assert.equal(nav.startSession(), 'b')
  release()
  assert.equal(nav.startSession, later)
  assert.equal(nav.startSession(), 'native')
})

test('only live root group members switch workspace tabs to group tabs and back', () => {
  const empty = applyGroupOps(emptyGroupStore(), [create('wg_p'), create('wg_sub', 'wg_p')])
  assert.deepEqual(tabIds(render(empty)), roots)
  const grouped = applyGroupOps(empty, [put('a', 'wg_sub')])
  assert.deepEqual(tabIds(render(grouped)), ['all', 'wg_p', 'ungrouped'])
  assert.deepEqual(tabIds(render(applyGroupOps(grouped, [put('a', null)]))), roots)
  assert.deepEqual(tabIds(buildTree(items.slice(3), 'disk-slash', {}, {}, grouped)), ['all', 'workspace:b', 'workspace:c'])
  assert.deepEqual(tabIds(buildTree([], 'disk-slash', {}, {}, empty)), [])
  assert.deepEqual(tabIds(buildTree(items, 'disk', {}, {}, grouped)), roots)
  const nested = applyGroupOps(empty, [create('wg_disk', null, 'a'), put('child', 'wg_disk')])
  assert.deepEqual(tabIds(render(nested)), roots)
  assert.deepEqual([...workspaceScope(render(nested), 'workspace:a', parents).ids], ['a', 'child', 'grand'])
})

test('recency view option auto-orders workspace and group capsules from the shared sorted tree', () => {
  // Workspace-only tabs follow orderWorkspaceTreeByRecency root order.
  const plain = buildTree(items, 'disk', {}, {}, emptyGroupStore())
  const activity = new Map([['a', 100], ['b', 500], ['c', 300]])
  const sortedPlain = logic.orderWorkspaceTreeByRecency(plain, id => activity.get(id))
  const t = key => key === 'tabs.all' ? '全部' : key === 'tabs.ungrouped' ? '未分组' : key
  const pTabs = logic.workspaceTabsOf(sortedPlain, logic.diskParentMapOf(items), t)
  assert.deepEqual(pTabs.map(x => x.id), ['all', 'workspace:b', 'workspace:c', 'workspace:a'], 'workspace capsules follow recency order')

  // Group tabs follow recency-sorted tree.folders order; ties keep manual group order.
  const gStore = applyGroupOps(emptyGroupStore(), [
    { type: 'createGroup', kind: 'workspace', id: 'g1', parentId: null, scopeKey: '', name: 'G1' },
    { type: 'createGroup', kind: 'workspace', id: 'g2', parentId: null, scopeKey: '', name: 'G2' },
    { type: 'createGroup', kind: 'workspace', id: 'g3', parentId: null, scopeKey: '', name: 'G3' },
    { type: 'assignWorkspace', workspaceId: 'a', groupId: 'g1' },
    { type: 'assignWorkspace', workspaceId: 'b', groupId: 'g2' },
    { type: 'assignWorkspace', workspaceId: 'c', groupId: 'g3' },
  ])
  const gTree = buildTree(items, 'disk-slash', {}, {}, gStore)
  const sortedG = logic.orderWorkspaceTreeByRecency(gTree, id => activity.get(id))
  assert.deepEqual(sortedG.folders.map(f => f.id), ['g2', 'g3', 'g1'])
  const gTabs = logic.workspaceTabsOf(sortedG, logic.diskParentMapOf(items), t)
  assert.deepEqual(gTabs.map(x => x.id), ['all', 'g2', 'g3', 'g1', 'ungrouped'], 'group capsules follow recency order of groups')
})

test('renames update workspace labels without changing selection or splitting slashes', () => {
  const names = title => {
    const renamed = items.map(row => row.workspaceId === 'a' ? { ...row, title } : row)
    return tabsFor(buildTree(renamed, 'disk-slash', {}, {}, emptyGroupStore()))
  }
  const before = names('')
  assert.equal(before[1].name, 'a')
  const renamed = names('客户端 / 独立项目')
  assert.equal(renamed[1].id, before[1].id)
  assert.equal(renamed[1].name, '客户端 / 独立项目')
  const duplicate = names('b/title')
  assert.notEqual(duplicate[1].id, duplicate[2].id)
  const { groups, pills, changes } = renderFilters({ tabs: duplicate, current: before[1].id })
  assert.equal(groups.props['aria-label'], 'title')
  assert.equal(pills[1].props['aria-pressed'], true)
  assert.equal(pills[1].props.title, 'b/title\n/a')
  assert.equal(pills[2].props.title, 'b/title\n/b')
  assert.ok(pills.every(pill => !pill.props.onDrop))
  pills[2].props.onClick()
  assert.deepEqual(changes, [['scope', 'workspace:b']])
  assert.ok(renderFilters({ tabs: tabsFor(tree) }).pills.slice(1).every(pill => pill.props.onDrop))
})

test('disk descendants stay in scope and drive lights in nested and single-level views', () => {
  for (const mode of ['disk', 'disk-slash', 'slash']) {
    const level = buildTree(items, mode, {}, {}, emptyGroupStore())
    assert.deepEqual(tabIds(level), roots)
    const scope = workspaceScope(level, 'workspace:a', parents)
    assert.deepEqual([...scope.ids], ['a', 'child', 'grand'])
    const top = mode === 'slash' ? ['a', 'child', 'grand'] : ['a']
    assert.deepEqual(scope.level.seq.map(item => item.entry.workspaceId), top)
    const rows = w => w.workspaceId === 'a' ? [] : w.workspaceId === 'grand' ? [{ completed: true }] : [{ pending: 'question' }]
    const view = statusProjection(scope, rows, 'pending', [{ completed: true }])
    assert.deepEqual(view.counts, { unread: 1, pending: 1, running: 0, failed: 0 })
    assert.deepEqual(view.unowned, [])
    assert.deepEqual(view.rows.get('child'), [{ pending: 'question' }])
    assert.ok(!view.rows.has('b'))
  }
})

test('flat sessions and plain workspace lists both apply the root tab selection', () => {
  const scope = workspaceScope(render(emptyGroupStore()), 'workspace:a', parents)
  const run = new Function('items', 'scoped', 'groupBy', [
    "const orderBy = 'manual', workspaceGroupMode = 'disk', bodyRows = [], visibleLoose = []",
    'const visibleSessionsOf = w => [{ id: w.workspaceId }], renderSessionRow = row => row.id',
    'const renderWorkspaceEntry = ({ workspace }) => [workspace.workspaceId], wsPulseOf = () => null',
    'const flatWorkspaceEntry = w => w, renderUngroupedBlock = () => []',
    block('const renderFlatRows =', 'const renderUngroupedBlock ='),
    'const searching = false',
    block("if (groupBy === 'flat') {\n        bodyRows.push(...renderFlatRows", 'if (searching && contentSearchFn !== null)'),
    'return bodyRows',
  ].join('\n'))
  for (const layout of ['workspace', 'flat']) assert.deepEqual(run(items, scope, layout), ['a', 'child', 'grand'])
})

test('search keeps the selected disk subtree, status and content budget in tree and flat views', () => {
  const root = render(emptyGroupStore())
  const query = { query: 'needle', hits: new Map(['b', 'other', 'body', 'later'].map(id => [id, true])), limit: 1 }
  const rows = {
    a: [{ id: 'other', title: 'other', completed: true }, { id: 'miss', title: 'other', pending: 'question' }],
    child: [{ id: 'body', title: 'child', pending: 'approval' }, { id: 'later', title: 'later', pending: 'question' }],
    grand: [{ id: 'title', title: 'Needle', pending: 'question' }],
    b: [{ id: 'b', title: 'b', pending: 'approval' }],
  }
  const loose = [{ id: 'loose', title: 'needle', pending: 'question' }]
  const run = (tab, search) => statusProjection(workspaceScope(root, tab, parents),
    entry => rows[entry.workspaceId] || [], 'pending', loose, search)
  const narrow = run('workspace:a', query)
  assert.deepEqual(narrow.rows.get('a'), [])
  assert.deepEqual(narrow.rows.get('child'), [rows.child[0]])
  assert.deepEqual(narrow.rows.get('grand'), rows.grand)
  assert.equal(narrow.rows.has('b'), false)
  assert.deepEqual(narrow.unowned, [])
  assert.deepEqual(narrow.counts, { unread: 1, pending: 3, running: 0, failed: 0 })
  assert.equal(narrow.contentCount, 2)
  const all = run('all', { ...query, limit: 20 })
  assert.deepEqual(all.rows.get('b'), rows.b)
  assert.deepEqual(all.unowned, loose)
  assert.deepEqual(run('workspace:a', null).rows.get('a'), [rows.a[1]])
  assert.ok(source.includes('const showFilters = showTabs || showBar\n'))
  assert.ok(source.includes('const filterBarEnabled = prefsMap.filterBar !== false'))
  assert.ok(source.includes('filterRef.current?.contains(event.target)'))
  assert.ok(!source.includes("const searchUngrouped = ungrouped.filter"))
})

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
  const selected = row => filters.filter(key => statusProjection(workspaceScope(tree, 'all'), () => [], key, [row]).unowned.length)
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
  const result = statusProjection(workspaceScope(tree, 'all'), rows, 'pending').rows
  assert.deepEqual([...result.keys()].sort(), ['a', 'child', 'grand'])
  assert.deepEqual(result.get('a'), [])
  assert.deepEqual(result.get('grand'), [{ pending: 'approval' }])
  assert.equal(statusProjection(workspaceScope(tree, 'wg_q'), rows, 'pending').rows.size, 0)
})

test('layout switch remembers tree variant; opt-out persists without changing disclosure state', () => {
  const { init, actions } = logic.createViewStore()
  const d = init()
  assert.equal(d.prefs.workspaceTabs, true)
  assert.equal(d.prefs.filterBar, true)
  actions.setExpanded(d, 'wg_q', false)
  actions.setGroupBy(d, 'workspace')
  actions.setGroupBy(d, 'flat')
  actions.setGroupBy(d, 'flat')
  assert.equal(d.treeLayout, 'workspace')
  actions.setGroupBy(d, d.treeLayout)
  actions.setPref(d, 'workspaceTabs', false)
  assert.equal(d.prefs.workspaceTabs, false)
  actions.setPref(d, 'filterBar', false)
  assert.equal(d.prefs.filterBar, false)
  assert.deepEqual(d.expanded, { wg_q: false })
})

function renderFilters({ flat = false, status = 'all', ui = {}, tabs = [], counts, current = 'all', showTabs, showBar, tabLights, showTabLights, showStatusLights, shortLabels = false, tabIcons = false, tabIconSpecs, workspacesById } = {}) {
  let idSeq = 0
  const E = (type, props, ...children) => {
    if (typeof type === 'function' && type.name === 'WorkspaceTabPill') {
      return type({ ...(props || {}), children })
    }
    return { type, props, children }
  }
  const ReactStub = {
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
    useRef: value => ({ current: value }),
    useId: () => 'wid-' + (++idSeq),
    useCallback: fn => fn, useMemo: fn => fn(), useEffect() {}, useLayoutEffect() {},
  }
  const { WorkspaceFilters, TabStrip } = new Function('React', 'E', 'ui', 'icon', 'SegGroup', 'toolbarHint',
    block('const statusFilters =', 'function SettingsTabList(') + '\nreturn { WorkspaceFilters, TabStrip }'
  )(ReactStub, E, ui, (name, size) => E(name, { size }), 'SegGroup', (label, element) => element)
  const changes = []
  const root = WorkspaceFilters({ t: key => key, tabs, current, flat, status, counts, panelId: 'list', showTabs, showBar, tabLights, showTabLights, showStatusLights,
    shortLabels, tabIcons, tabIconSpecs, workspacesById,
    dropProps: () => ({ onDrop() {} }), select: id => changes.push(['scope', id]),
    layout: value => changes.push(['layout', value]), setStatus: value => changes.push(['status', value]) })
  const stripEl = root.children[0]
  const groups = stripEl ? TabStrip(stripEl.props) : null
  const row = root.children[1] || null
  const [layout, choices] = row ? row.children : []
  const vp = groups ? groups.children[0] : null
  const vpInner = vp && Array.isArray(vp.children[0]) ? vp.children[0] : (vp ? vp.children : [])
  const pills = vp ? vpInner : []
  return { groups, pills, row, layout, choices, radios: choices ? choices.children[0] : [], changes }
}
test('workspace tabs and the layout/status bar hide independently', () => {
  const ui = { SegmentedTabs() {}, Pill() {} }
  const tabs = [{ id: 'all', name: 'All' }]
  const tabsOnly = renderFilters({ ui, tabs, showBar: false })
  assert.ok(tabsOnly.groups, 'the tab row survives when the lower bar is hidden')
  assert.equal(tabsOnly.row, null, 'the lower bar is absent')
  const barOnly = renderFilters({ ui, showTabs: false })
  assert.equal(barOnly.groups, null, 'the tab row is absent')
  assert.ok(barOnly.row, 'the lower bar survives when tabs are hidden')
  assert.equal(barOnly.row.props.className, 'bw-view-switch')
  const off = renderFilters({ ui, showTabs: false, showBar: false })
  assert.equal(off.groups, null)
  assert.equal(off.row, null)
})

test('browser gates workspace tabs and the status filter without erasing remembered choices', () => {
  const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('const activeTab = tabsEnabled ? selectedTab : \'all\''))
  assert.ok(source.includes('const activeStatus = filterBarEnabled ? statusFilter : \'all\''))
  assert.ok(source.includes("const selectedTab = tabs.some(tab => tab.id === workspaceTab) ? workspaceTab : 'all'"),
    'a temporarily missing tab falls back only in the derived selection, not in stored state')
  assert.ok(!source.includes("if (!tabsEnabled) setWorkspaceTab('all')"),
    'hiding the tab bar in Settings must NOT overwrite the stored workspace tab')
  assert.ok(!source.includes("if (!filterBarEnabled) setStatusFilter('all')"),
    'hiding the status filter bar in Settings must NOT overwrite the stored status filter')
  assert.ok(!source.includes('React.useState(\'all\')') || !source.includes('const [workspaceTab, setWorkspaceTab] = React.useState'),
    'workspace tab selection is not component-local state lost on remount')
  assert.ok(!source.includes('const [statusFilter, setStatusFilter] = React.useState'),
    'status filter selection is not component-local state lost on remount')
  assert.ok(source.includes('actions.setWorkspaceTab(value)'))
  assert.ok(source.includes('actions.setStatusFilter(value)'))
  assert.ok(source.includes('useStore(s => (typeof s.workspaceTab ==='))
  assert.ok(source.includes('useStore(s => (s.statusFilter ==='))
  assert.ok(source.includes('showTabs, showBar,'))
  assert.ok(source.includes('const showFilters = showTabs || showBar'))
})

test('remembered workspace tab and status filter persist in the view store with safe hydration', () => {
  const { init, actions } = logic.createViewStore()
  const fresh = init()
  assert.equal(fresh.workspaceTab, 'all')
  assert.equal(fresh.prefs.autoOpenTabSession, true)
  assert.equal(fresh.statusFilter, 'all')
  actions.setWorkspaceTab(fresh, 'workspace:a')
  actions.setStatusFilter(fresh, 'running')
  assert.equal(fresh.workspaceTab, 'workspace:a')
  assert.equal(fresh.statusFilter, 'running')

  // Toggle controls off/on in Settings (prefs only) never touches remembered filters.
  actions.setPref(fresh, 'workspaceTabs', false)
  actions.setPref(fresh, 'filterBar', false)
  assert.equal(fresh.workspaceTab, 'workspace:a')
  assert.equal(fresh.statusFilter, 'running')
  actions.setPref(fresh, 'workspaceTabs', true)
  actions.setPref(fresh, 'filterBar', true)
  assert.equal(fresh.workspaceTab, 'workspace:a')
  assert.equal(fresh.statusFilter, 'running')

  // A snapshot written by an older version (hydration replaces the whole record)
  // lacks both keys: setters and selectors must tolerate it, bad values fall back.
  const legacy = { prefs: {} }
  actions.setStatusFilter(legacy, 'unread')
  assert.equal(legacy.statusFilter, 'unread')
  actions.setWorkspaceTab(legacy, 42)
  assert.equal(legacy.workspaceTab, 'all')
  for (const bad of ['bogus', '', null, undefined]) {
    actions.setStatusFilter(legacy, bad)
    assert.equal(legacy.statusFilter, 'all')
  }
  actions.setWorkspaceTab(legacy, 'wg_p')
  assert.equal(legacy.workspaceTab, 'wg_p')
})

test('workspace tabs and the view switch share the outline-only frame style', () => {
  const css = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')
  const tabs = css.match(/[.]bw-tabs\{[^}]*\}/)[0]
  const view = css.match(/[.]bw-view-switch\{[^}]*\}/)[0]
  assert.ok(tabs.includes('border:1px solid var(--dsw-alias-border-l4'))
  assert.ok(view.includes('border:1px solid var(--dsw-alias-border-l4'))
  assert.ok(!tabs.includes('background'))
  assert.ok(!view.includes('background'))
})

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

test('attention lights count the whole tab even while another status is selected', () => {
  const sessions = {
    a: [{ completed: true, failed: true }, { pending: 'question', completed: true }],
    child: [{ running: true, completed: true }, { completed: true, archived: true }],
    grand: [{ completed: true }, { pending: 'plan-review' }],
    b: [{ completed: true }],
  }
  const loose = [{ pending: 'approval' }, { completed: true }]
  const project = (tab, filter) => statusProjection(workspaceScope(tree, tab), entry => sessions[entry.workspaceId] || [], filter, loose)
  for (const filter of ['all', 'pending', 'unread', 'running', 'failed']) {
    const result = project('wg_p', filter)
    assert.deepEqual(result.counts, { unread: 1, pending: 2, running: 1, failed: 1 })
    assert.deepEqual(result.unowned, [])
    if (filter === 'unread' || filter === 'pending') {
      assert.equal([...result.rows.values()].flat().length, result.counts[filter])
    }
  }
  assert.deepEqual(project('wg_q', 'pending').counts, { unread: 1, pending: 0, running: 0, failed: 0 })
  assert.deepEqual(project('ungrouped', 'all').counts, { unread: 0, pending: 0, running: 0, failed: 0 })
  assert.deepEqual(project('all', 'running').counts, { unread: 3, pending: 3, running: 1, failed: 1 })
  assert.deepEqual(project('all', 'unread').unowned, [loose[1]])
  sessions.grand[0].completed = false
  sessions.grand[1].pending = undefined
  assert.deepEqual(project('wg_p', 'all').counts, { unread: 0, pending: 1, running: 1, failed: 1 })
  sessions.a.length = 0
  assert.deepEqual(project('wg_p', 'all').counts, { unread: 0, pending: 0, running: 1, failed: 0 })
  // Pure running / subagent-running rows (completed falsy, pending falsy) must
  // also light the Running filter lamp while 'all' is selected (user bug report).
  const pure = {
    b: [{ running: true }, { subagents: 2 }, { running: true, completed: false }, { pending: 'approval', running: true }, { completed: true, failed: true }, { completed: true }],
  }
  const projectPure = (tab, filter) => statusProjection(workspaceScope(tree, tab), entry => pure[entry.workspaceId] || [], filter, [], null)
  const expectedPure = { unread: 1, pending: 1, running: 3, failed: 1 }
  for (const filter of ['all', 'unread', 'pending', 'running', 'failed']) {
    assert.deepEqual(projectPure('wg_q', filter).counts, expectedPure, 'all statuses counted identically in filter=' + filter)
  }
  assert.deepEqual(projectPure('all', 'all').counts, expectedPure)
})

test('status filter lamps render on every non-all pill including Running while All is selected', () => {
  const ui = { SegmentedTabs() {}, Pill() {}, StateDot() {} }
  const counts = { unread: 1, pending: 2, running: 3, failed: 1 }
  const { radios } = renderFilters({ ui, counts, status: 'all' })
  assert.equal(radios[0].props['aria-checked'], true)
  assert.equal(radios[0].children[1] || null, null, 'All pill itself has no status lamp')
  for (const i of [1, 2, 3, 4]) {
    const lamp = radios[i].children[1]
    assert.ok(lamp, 'status lamp ' + i + ' renders while All is selected')
    assert.equal(lamp.props.className.includes('bw-status-light'), true)
  }
  assert.equal(radios[3].children[1].props.className, 'bw-status-light bw-ongoing-dot', 'Running lamp on All is the grey-white breathing dot')
})

test('selected filter capsule hides its own lamp while unselected capsules keep theirs and counts stay accessible', () => {
  const ui = { StateDot() {}, Pill() {} }
  const counts = { unread: 2, pending: 3, running: 4, failed: 1 }
  const { radios } = renderFilters({ counts, ui, status: 'pending' })
  assert.deepEqual(radios.map(r => r.children[1]?.props.state || undefined), [undefined, 'done', undefined, undefined, 'error'], 'selected Pending capsule hides its amber lamp')
  assert.equal(radios[3].children[1].props.className, 'bw-status-light bw-ongoing-dot', 'unselected Running capsule still lights its grey-white breathing dot')
  for (const [i, expected] of [[1, 'unread'], [2, 'pending'], [3, 'running'], [4, 'failed']]) {
    const r = renderFilters({ counts, ui, status: expected }).radios
    assert.equal(r[i].children[1], null, 'selected ' + expected + ' capsule shows no corner lamp')
    for (const j of [1, 2, 3, 4]) {
      if (j !== i) assert.ok(r[j].children[1], 'unselected ' + j + ' keeps its lamp while ' + expected + ' is selected')
    }
    assert.equal(r[0].children[1] || null, null, 'All never shows a lamp')
    const expectedCounts = { 1: 2, 2: 3, 3: 4, 4: 1 }
    for (const k of [1, 2, 3, 4]) {
      assert.equal(r[k].props['aria-label'], r[k].children[0].children[0] + ' (' + expectedCounts[k] + ')', 'count remains accessible even when selected lamp is hidden')
    }
  }
  const lampChecks = renderFilters({ counts, ui, status: 'all' }).radios
  for (const i of [1, 2, 4]) {
    const lamp = lampChecks[i].children[1]
    assert.equal(lamp.type, ui.StateDot)
    assert.equal(lamp.props.className, 'bw-status-light')
    assert.equal(lamp.props.size, 10)
  }
  const runningLamp = lampChecks[3].children[1]
  assert.equal(runningLamp.type, 'span', 'Running filter uses the grey-white breathing dot, not the official spinner StateDot')
  assert.equal(runningLamp.props.className, 'bw-status-light bw-ongoing-dot')
  assert.equal(runningLamp.props['data-state'], 'ongoing')
  assert.equal(runningLamp.props['aria-hidden'], 'true')
  assert.equal(radios.filter(r => r.props.tabIndex === 0).length, 1)
  assert.ok(renderFilters({ ui }).radios.every(r => r.children[1] === null))
  const noStateDot = renderFilters({ counts }).radios
  assert.deepEqual(noStateDot.map(r => r.children[1] === null), [true, true, true, false, true], 'without host StateDot primitive the self-contained grey-white breathing dot still renders and other dots hide')
  const hidden = renderFilters({ counts, ui, showStatusLights: false }).radios
  assert.ok(hidden.every(r => r.children[1] === null), 'the switch hides every filter lamp')
})

test('tab switch chooses one actionable session within the lamp scope', () => {
  const rows = { a: [], child: [], b: [{ id: 'outside', completed: true, failed: true }] }
  const choose = (tab = 'wg_p') => logic.attentionSessionOf(workspaceScope(tree, tab, parents).ids, items, w => rows[w.workspaceId] || [])
  rows.a.push({ id: 'busy', running: true, completed: true }, { id: 'sub', subagents: 1 },
    { id: 'archived', archived: true, completed: true }, { id: 'read', failed: true })
  assert.equal(choose(), undefined)
  rows.a.push({ id: 'done', completed: true, updatedAt: 10 })
  assert.equal(choose(), 'done')
  rows.child.push({ id: 'ask', running: true, pending: 'question', updatedAt: 5 })
  assert.equal(choose(), 'ask')
  rows.a.push({ id: 'error', completed: true, failed: true, updatedAt: 1 })
  assert.equal(choose(), 'error')
  rows.child.push({ id: 'recent', completed: true, failed: true, updatedAt: 2 })
  assert.equal(choose(), 'recent')
  assert.equal(choose('all'), undefined)
  assert.equal(choose('wg_q'), 'outside')
})

test('workspace tab lamps light specific tabs only, never All, and can be hidden', () => {
  assert.equal(logic.tabLightStateOfRows([]), null)
  assert.equal(logic.tabLightStateOfRows([{ running: true }, { completed: true }]), 'ongoing')
  assert.equal(logic.tabLightStateOfRows([{ completed: true }, { completed: true, failed: true }]), 'error')
  assert.equal(logic.tabLightStateOfRows([{ running: true }, { pending: 'question' }]), 'warning')
  assert.equal(logic.tabLightStateOfRows([{ completed: true, failed: true }, { pending: 'approval' }]), 'error')
  assert.equal(logic.tabLightStateOfRows([{ completed: true }]), 'done')
  assert.ok(logic.TAB_LIGHT_RANK.error > logic.TAB_LIGHT_RANK.warning)
  assert.ok(logic.TAB_LIGHT_RANK.warning > logic.TAB_LIGHT_RANK.ongoing)
  assert.ok(logic.TAB_LIGHT_RANK.ongoing > logic.TAB_LIGHT_RANK.done)

  // tabLightsOfTabs: All never aggregates, each tab lights only from its own scope.
  const byWorkspace = new Map([['a', 'ongoing'], ['b', 'error']])
  const tabs = [{ id: 'all', name: 'All' }, { id: 'wg_p', name: 'P' }, { id: 'wg_q', name: 'Q' }]
  const scopedLights = logic.tabLightsOfTabs(tabs, tree, parents, byWorkspace)
  assert.equal(scopedLights.all, undefined, 'All tab never receives a lamp even while workspaces run')
  assert.equal(scopedLights.wg_p, 'ongoing', 'group tab aggregates its own subgroup member a')
  assert.equal(scopedLights.wg_q, 'error', 'the tab whose workspace b is failing lights up')
  assert.equal(scopedLights['workspace:c'], undefined, 'idle workspace c borrows no light from running a or failing b')
  const onlyA = new Map([['a', 'ongoing']])
  assert.equal(logic.tabLightsOfTabs(tabs, tree, parents, onlyA).wg_q, undefined,
    'an idle group tab never borrows a light from another group\'s running workspace')
  assert.deepEqual(logic.tabLightsOfTabs([{ id: 'workspace:missing', name: 'X' }], tree, parents, byWorkspace), {},
    'a missing workspace scope never falls back to the global light')

  // WorkspaceFilters also guards id !== 'all' even if a caller hands it an all entry.
  const ui = { SegmentedTabs() {}, Pill() {}, StateDot() {} }
  const tabLights = { all: 'error', wg_p: 'ongoing', wg_q: 'done' }
  const { pills } = renderFilters({ ui, tabs, tabLights })
  assert.equal(pills[0].children[2], null, 'All tab never renders a status dot, even if tabLights.all is set')
  assert.equal(pills[1].children[2].type, 'span', 'workspace/group tab ongoing light is the grey-white breathing dot, not a spinner')
  assert.equal(pills[1].children[2].props.className, 'bw-tab-light bw-ongoing-dot')
  assert.equal(pills[1].children[2].props['data-state'], 'ongoing')
  assert.equal(pills[2].children[2].type, ui.StateDot, 'non-ongoing tab lights still use official StateDot')
  assert.equal(pills[2].children[2].props.state, 'done')
  assert.equal(pills[2].children[2].props.className, 'bw-tab-light')
  const hidden = renderFilters({ ui, tabs, tabLights, showTabLights: false }).pills
  assert.ok(hidden.every(pill => pill.children[2] === null))
  // Selected tab never shows its aggregate lamp (any color); unselected tabs do.
  const selP = renderFilters({ ui, tabs, tabLights: { wg_p: 'ongoing', wg_q: 'error' }, current: 'wg_p' }).pills
  assert.equal(selP[1].children[2], null, 'selected tab hides ongoing breathing lamp')
  assert.equal(selP[2].children[2].props.state, 'error', 'unselected tab keeps error lamp when another tab is selected')
  const selQ = renderFilters({ ui, tabs, tabLights: { wg_p: 'ongoing', wg_q: 'error' }, current: 'wg_q' }).pills
  assert.equal(selQ[2].children[2], null, 'selected tab hides red error lamp too')
  assert.equal(selQ[1].children[2].props.className, 'bw-tab-light bw-ongoing-dot', 'switching back to All/other re-shows breathing lamp on unselected tab')
  // Session rows split: tree rows put breathing lamps in the reserved leading
  // slot; flat rows without a reserved slot keep the corner breathing badge.
  assert.ok(source.includes('const slotLampMode = sessionCornerLamp && reserveLeading'), 'slot lamp applies to rows with reserved leading slot')
  assert.ok(source.includes("ongoingBreathDot(E, 'bw-row-slot-light')"), 'tree slot ongoing lamp is grey-white breathing dot')
  assert.ok(source.includes("E(ui.StateDot, { className: 'bw-row-slot-light', state: primary.state, size: 10 })"), 'tree slot solid lamp is 10px StateDot with breathing halo')
  assert.ok(source.includes("ongoingBreathDot(E, 'bw-row-corner-light')"), 'flat corner ongoing lamp is grey-white breathing dot')
  assert.ok(source.includes("E(ui.StateDot, { className: 'bw-row-corner-light', state: primary.state, size: 9 })"), 'flat corner non-ongoing lamp uses 9px StateDot')
  assert.ok(source.includes('sessionCornerLamp: sessionCornerLampEnabled'), 'sessionCornerLamp pref is passed to session rows')
  const cssText = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')
  assert.ok(cssText.includes('.bw-tabs .bw-tab{position:relative;max-width:100%;min-width:0;cursor:pointer;padding-inline:7px;overflow:visible;transition:background-color 180ms ease,color 180ms ease,box-shadow 180ms ease,border-color 180ms ease}'), 'top capsule transitions color/box/background without transform')
  assert.ok(cssText.includes('.bw-status-filter [role=radio]{position:relative;overflow:visible;padding-inline:1px;transition:background-color 180ms ease,color 180ms ease,box-shadow 180ms ease,border-color 180ms ease}'), 'status radio transitions background without transform')
  assert.ok(cssText.includes('.bw-tabs .bw-tab.bw-tab-floating{z-index:40;pointer-events:none;cursor:grabbing;transition:none;'), 'floating drag capsule keeps transition:none')
  assert.ok(cssText.includes('@media (prefers-reduced-motion:reduce){.bw-tabs .bw-tab,.bw-status-filter [role=radio]{transition:none}}'), 'reduced-motion disables capsule transition')
  assert.ok(cssText.includes('.bw-session-row > .bw-row-corner-light{position:absolute;top:0;inset-inline-start:calc(var(--bw-indent,0px) - 4px);'), 'corner lamp sits further left at top-left')
  assert.ok(cssText.includes('.bw-status-slider{position:absolute;left:2px;top:2px;bottom:2px;width:calc((100% - 4px)/5);'), 'status bar renders sliding pill indicator geometry')
  assert.ok(cssText.includes('transition:transform 180ms ease'), 'status slider animates transform like SegmentedTabs')
  assert.ok(source.includes("className: 'bw-status-filter bw-has-slider'"), 'status filter opts into sliding pill background')
  assert.ok(source.includes("E('span', { className: 'bw-status-slider', 'aria-hidden': 'true', style: { transform: 'translateX(' + (activeStatusIndex * 100) + '%)' } })"), 'status slider translateX driven by selected index')
  assert.ok(cssText.includes("className: 'bw-tabs' + (tabIndicator ? ' bw-tabs-slider' : '')") || source.includes("className: 'bw-tabs' + (tabIndicator ? ' bw-tabs-slider' : '')"), 'top strip opts into sliding tab indicator')
  assert.ok(source.includes("transform: tabIndicator ? 'translate3d(' + tabIndicator.x + 'px, ' + tabIndicator.y + 'px, 0)'"), 'top tab indicator slides via translate3d')
  assert.ok(cssText.includes('.bw-tabs.bw-tabs-slider .bw-tab[aria-pressed=true],.bw-tabs.bw-tabs-slider .bw-tab[aria-pressed=true]:hover{background:transparent;box-shadow:none}'), 'selected tab background yields to sliding indicator so only one grey pill moves')
  assert.ok(source.includes("iconColor: treeIconColorOf('workspace:' + workspace.workspaceId)"), 'workspace row receives shared iconColor')
  assert.ok(source.includes("iconColor: treeIconColorOf('group:' + idPath)"), 'group row receives shared iconColor')
  assert.equal(source.split('style: iconColor && !pulse ? { color: iconColor } : undefined').length - 1, 2, 'icon cell style color applied on both row kinds')
})

test('workspace tab lamps are persisted, default on and independently switchable', () => {
  const { init } = logic.createViewStore()
  const fresh = init()
  assert.equal(fresh.prefs.tabStatusLights, true)
  assert.equal(fresh.prefs.filterStatusLights, true)
  assert.ok(source.includes('const tabStatusLightsEnabled = prefsMap.tabStatusLights !== false'))
  assert.ok(source.includes('const filterStatusLightsEnabled = prefsMap.filterStatusLights !== false'))
  assert.ok(source.includes('showTabLights: tabStatusLightsEnabled'))
  assert.ok(source.includes('showStatusLights: filterStatusLightsEnabled'))
  assert.ok(source.includes("reset(() => setPref('tabStatusLights', false))"))
  assert.ok(source.includes("reset(() => setPref('filterStatusLights', false))"))
})

test('one outlined selector row keeps lights out of layout and respects reduced motion', () => {
  const css = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')
  assert.match(css, /[.]bw-view-switch[{]display:grid;[^}]*border:1px solid var[(]--dsw-alias-border-l4/)
  assert.match(css, /[.]bw-status-light[{]position:absolute;top:-4px;inset-inline-end:0;[^}]*pointer-events:none/)
  assert.equal(css.includes('bw-status-breathe'), false, 'old filter drop-shadow keyframes removed so halos never clip into squares')
  assert.equal(css.includes('animation:bw-status-halo-breathe'), true)
  assert.ok(css.includes('.bw-status-filter .bw-status-light{position:absolute;top:-4px;inset-inline-end:0;z-index:1;pointer-events:none;background:transparent}'), 'status light outer box has no opaque backing disc')
  assert.ok(css.includes('content:"";position:absolute;inset:-7px;border-radius:50%') && css.includes('.bw-status-filter .bw-status-light:not(.bw-ongoing-dot)::before'), 'halo lives on oversized ::before radial gradient')
  assert.ok(css.includes('transparent 78%);opacity:.35}'), 'halo reaches fully transparent inside its box edges')
  assert.ok(css.includes('.bw-tab-light:not(.bw-ongoing-dot)::before'), 'capsule tab solid status lamps breathe too')
  assert.ok(css.includes('.bw-session-row > .bw-row-corner-light:not(.bw-ongoing-dot)::before'), 'session corner solid status dots breathe too')
  assert.ok(css.includes('.bw-session-row .bw-row-slot-light:not(.bw-ongoing-dot)::before'), 'tree slot solid status lamps breathe too')
  assert.ok(css.includes('.bw-session-row .bw-row-slot-light{position:relative;display:inline-block;flex:none;width:10px;height:10px;background:transparent;pointer-events:none}'), 'slot lamp box is in-flow relative and transparent')
  assert.ok(css.includes('@keyframes bw-status-core-breathe{0%,100%{opacity:.45}50%{opacity:1}}'), 'core opacity swing clearly visible')
  assert.ok(css.split('\n').filter(l => l.trim().startsWith("'")).filter(l => l.includes('bw-status-light') || l.includes('bw-ongoing')).every(l => !/(?:^|[;{])filter\s*:/.test(l)), 'no CSS filter property on status lamp rules')
  // Only the selected capsule in the lower bar has a grey background: no track fill.
  assert.ok(css.includes('.bw-view-switch .bw-layout,.bw-view-switch .bw-seg,.bw-status-filter{min-width:0;border-radius:999px;corner-shape:round;background:transparent}'))
  assert.ok(css.includes('.bw-status-filter [role=radio][aria-checked=false]:not(:hover){background:transparent'))
  assert.ok(css.includes('.bw-status-filter [role=radio][aria-checked=true]{border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-button-ghost-active-fill)'))
  // Grey-white breathing dot: dot-shaped inner core (same 20% inset as official StateDot) + gray->bright-white keyframes.
  assert.ok(css.includes('.bw-ongoing-dot::after{content:"";position:absolute;inset:20%;border-radius:50%'))
  assert.ok(css.includes('@keyframes bw-ongoing-breathe{0%,100%{background-color:var(--bw-ongoing-dim)'))
  assert.ok(css.includes('@media (prefers-reduced-motion:no-preference){.bw-ongoing-dot::after{animation:bw-ongoing-breathe'))
  assert.ok(source.includes('E(ui.StateDot, { state: entry.state })'), 'status hover card keeps official StateDot')
})

test('status filter renders a single sliding indicator span and top strip keeps viewport children stable', () => {
  const { choices, radios } = renderFilters({ status: 'running' })
  assert.equal(radios.length, 5, 'choices.children[0] still holds the 5 radios')
  const indicator = choices.children.find(n => n && n.props && n.props.className === 'bw-status-slider')
  assert.ok(indicator, 'sliding indicator span is rendered inside the status radio group')
  assert.equal(indicator.props.style.transform, 'translateX(300%)', 'Running is index 3 so slider translates to 300%')
  assert.equal(indicator.props['aria-hidden'], 'true')
  const { groups } = renderFilters({ current: 'all', tabs: [{ id: 'all', name: 'All' }] })
  const vp = groups.children[0]
  const ind = vp.children.find(n => n && n.props && n.props.className === 'bw-tab-indicator')
  assert.ok(ind, 'top viewport carries its sliding indicator span')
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

test('content continuation appends previous hits and stops if the host repeats a page', async () => {
  const requests = []
  const effects = []
  const start = new Function('React', 'setTimeout', 'contentSearchFn', 'setRemoteSearch', 'searchBefore', [
    "const normalizedQuery = 'needle', archivedSearchParam = 'exclude', searchScope = 'scope'",
    block('React.useEffect(() => {\n        if (normalizedQuery ===', '}, [normalizedQuery, archivedSearchParam, contentSearchFn, searchScope, searchBefore])'),
    '}, [normalizedQuery, archivedSearchParam, contentSearchFn, searchScope, searchBefore])',
  ].join('\n'))
  let state = {}
  const frames = async function* (request) {
    requests.push(request)
    yield { type: 'matches', items: [{ sessionId: 'new' }] }
    yield { type: 'done', hasMore: true, complete: true }
  }
  const page = async before => {
    start({ useEffect: callback => effects.push(callback()) }, fn => fn(), frames,
      update => { state = typeof update === 'function' ? update(state) : update }, before)
    await new Promise(resolve => setImmediate(resolve))
    effects.pop()()
  }
  await page([{ sessionId: 'old' }])
  assert.deepEqual(requests[0].seen, ['old'])
  assert.ok(requests[0].expanded && requests[0].continuation)
  assert.deepEqual(state.items.map(item => item.sessionId), ['old', 'new'])
  assert.equal(state.hasMore, true)
  await page(state.items)
  assert.equal(state.hasMore, false)
})
