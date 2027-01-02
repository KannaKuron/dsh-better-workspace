import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
function section(start, end) {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from + start.length)
  assert.ok(from >= 0 && to > from, start)
  return source.slice(from, to)
}
const view = new Function('storeKit', [
  section('const workspaceSlashOf =', 'function SessionLimitField('),
  section('const nativeViewDefaults =', '/* ========================= title cache'),
  'return { nativeViewDefaults, resolvedView, watchWorkspaceMode, ...createViewStore() }',
].join('\n'))({ defineStore: spec => spec })

const defaults = { groupBy: 'workspace', orderBy: 'updated', archivedFilter: 'default' }
const next = { groupBy: 'workspace-tree', orderBy: 'manual', archivedFilter: 'show' }

test('read shipped defaults without creating, reading or writing the live host store', () => {
  const entry = {
    children: { 'sidebar.workspaces.directoryFlow': {} },
    store: { spec: { init: () => next }, create: () => assert.fail() },
  }
  const host = view.nativeViewDefaults({ entries: () => [{ store: { spec: { init: () => defaults } } }, entry] })
  assert.deepEqual(host, next)
  assert.deepEqual(view.nativeViewDefaults({}), defaults)
  entry.store.spec.init = () => ({ ...next, orderBy: 'unexpected' })
  assert.deepEqual(view.nativeViewDefaults({ entries: () => [entry] }), { ...next, orderBy: 'updated' })
  const fresh = view.init()
  assert.equal(fresh.prefs.sessionLimit, 'dsh')
  assert.equal(view.resolvedView(fresh, host).orderBy, next.orderBy)
  assert.equal(fresh.orderBy, null)
})

test('native mode retires the two replacements and grouping observer without accumulating registrations', () => {
  const state = view.init()
  const listeners = new Set()
  const active = new Set()
  const store = { getSnapshot: () => state, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) } }
  const slots = ['sidebar.workspaces', 'conversation.hero.workspace', 'shell.overlay']
  const cleanup = slots.map(slot => {
    assert.ok(source.includes(`slots.inject('${slot}', enhanced(`))
    return view.watchWorkspaceMode(store, () => {
      assert.ok(!active.has(slot))
      active.add(slot)
      return () => assert.ok(active.delete(slot))
    })
  })
  for (const native of [false, true, true, false, true, false]) {
    view.actions.setPref(state, 'nativeWorkspace', native)
    for (const fn of listeners) fn()
    assert.deepEqual([...active], native ? [] : slots)
  }
  cleanup.forEach(fn => fn())
  assert.equal(active.size + listeners.size, 0)
  state.prefs.nativeWorkspace = true
  view.watchWorkspaceMode(store, () => assert.fail())()
})

// Render settings with inert UI controls; invoke the actual label-adjacent reset callbacks.
function settings(tab, state, hostWrites) {
  const render = new Function('React', 'scopeSet', 'storeKit', [
    'const E = (type, props, ...children) => ({ type, props, children })',
    'const StyleNode = () => null, SettingsTabList = 1, ToggleSwitch = 2, SegGroup = 3, BTN = 4',
    'const AppearanceControls = 5, HighlightPreview = 6, FiltersPreview = 7, STROKE_MAX = 2',
    section('const workspaceSlashOf =', 'function SessionLimitField('),
    section('function SessionLimitField(', 'const nativeViewDefaults ='),
    section('const DEFAULT_APPEARANCE =', 'const mergeAppearance ='),
    section('const HOST_CONFIG_FIELDS =', 'const scopeSet ='),
    section('const TAB_ROW_MIN =', 'const tabIconGlyphEl ='),
    section('function ResetSetting(', '/* --------- settings → plug-ins card'),
    'return BetterWorkspaceSettings',
  ].join('\n'))({ useState: () => [tab, () => {}] }, (...args) => hostWrites.push(args), {})
  const actions = Object.fromEntries(Object.entries(view.actions).map(([name, fn]) => [name, (...args) => fn(state, ...args)]))
  const tree = render({ useStore: fn => fn(view.resolvedView(state, defaults)), actions, t: k => k })
  const reset = new Map()
  function visit(node) {
    if (node?.type?.name === 'ResetSetting') reset.set(node.props.label, node.props)
    node?.children?.forEach(visit)
  }
  visit(tree)
  return reset
}

test('per-setting reset clears only the chosen override and follows changed DSH defaults', () => {
  const state = view.init()
  Object.assign(state, { groupBy: 'flat', orderBy: 'manual', archivedFilter: 'only', sessionPosition: 'before' })
  Object.assign(state.prefs, { sessionLimit: 0, countActiveSessions: true, workspaceTabs: true, filterBar: true, tabStatusLights: true, filterStatusLights: true, statusPulse: true })
  state.workspaceArchivedFilters.a = 'show'
  const writes = []
  const tree = settings('tree', state, writes)
  const interaction = settings('interaction', state, writes)
  const appearance = settings('appearance', state, writes)
  assert.deepEqual([tree.size, interaction.size, appearance.size], [14, 5, 12])
  tree.get('settings.groupBy').onReset()
  assert.equal(view.resolvedView(state, defaults).groupBy, defaults.groupBy)
  assert.equal(view.resolvedView(state, next).groupBy, next.groupBy)
  assert.equal(state.orderBy, 'manual')
  assert.equal(state.prefs.sessionLimit, 0)
  tree.get('settings.sessionLimit').onReset()
  assert.equal(state.prefs.sessionLimit, 'dsh')
  assert.equal(state.prefs.countActiveSessions, true)
  assert.equal(tree.get('settings.workspaceTabs').plugin, false)
  assert.equal(tree.get('settings.filterBar').plugin, false)
  tree.get('settings.workspaceTabs').onReset()
  assert.equal(state.prefs.workspaceTabs, false)
  assert.equal(state.prefs.filterBar, true)
  tree.get('settings.filterBar').onReset()
  assert.equal(state.prefs.filterBar, false)
  Object.assign(state.prefs, { tabIcons: false, tabRows: 5, expBadgeIcon: 'chevrons', shortStatusLabels: false })
  for (const key of ['settings.tabIcons', 'settings.tabRows', 'settings.expBadgeIcon', 'settings.shortStatusLabels']) {
    assert.equal(tree.get(key).plugin, true, key + ' resets to plugin default')
  }
  tree.get('settings.tabIcons').onReset()
  tree.get('settings.tabRows').onReset()
  tree.get('settings.expBadgeIcon').onReset()
  tree.get('settings.shortStatusLabels').onReset()
  assert.equal(state.prefs.tabIcons, true)
  assert.equal(state.prefs.tabRows, 2)
  assert.equal(state.prefs.expBadgeIcon, 'list')
  assert.equal(state.prefs.shortStatusLabels, true)
  interaction.get('settings.orderBy').onReset()
  interaction.get('settings.archivedFilter').onReset()
  interaction.get('viewOptions.sessionPosition').onReset()
  assert.equal(view.resolvedView(state, defaults).orderBy, defaults.orderBy)
  assert.equal(view.resolvedView(state, next).archivedFilter, next.archivedFilter)
  assert.deepEqual(state.workspaceArchivedFilters, { a: 'show' })
  assert.equal(state.sessionPosition, 'after')
  assert.deepEqual(writes, [])
  appearance.get('settings.statusPulse').onReset()
  assert.deepEqual(writes, [['statusPulse', false]])
  assert.equal(appearance.get('settings.tabStatusLights').plugin, false)
  assert.equal(appearance.get('settings.filterStatusLights').plugin, false)
  appearance.get('settings.tabStatusLights').onReset()
  appearance.get('settings.filterStatusLights').onReset()
  assert.equal(state.prefs.tabStatusLights, false)
  assert.equal(state.prefs.filterStatusLights, false)
  assert.equal(state.prefs.workspaceTabs, false)
  assert.equal(state.prefs.showRowMenuButton, false)
  view.actions.setPref(state, 'showRowMenuButton', true)
  assert.equal(state.prefs.showRowMenuButton, true)
  assert.equal(appearance.get('settings.showRowMenuButton').plugin, true)
  appearance.get('settings.showRowMenuButton').onReset()
  assert.equal(state.prefs.showRowMenuButton, false)
  assert.equal(state.prefs.autoOpenTabSession, true)
  appearance.get('settings.autoOpenTabSession').onReset()
  assert.equal(state.prefs.autoOpenTabSession, false)
  assert.equal(view.init().prefs.sessionCornerLamp, true, 'session corner status lamp is on by default')
  assert.equal(appearance.get('settings.sessionCornerLamp').plugin, false, 'reset uses DSH default label')
  state.prefs.sessionCornerLamp = true
  appearance.get('settings.sessionCornerLamp').onReset()
  assert.equal(state.prefs.sessionCornerLamp, false, 'reset restores official DSH inline status indicator')
})
