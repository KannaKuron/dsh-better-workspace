import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')
const localesSrc = readFileSync(new URL('../src/client.locales.js', import.meta.url), 'utf8')

function block(start, end) {
  const a = source.indexOf(start)
  const b = source.indexOf(end, a + start.length)
  assert.ok(a !== -1 && b > a, 'slice not found: ' + start + ' -> ' + end)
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
  'return { createViewStore, tabRowsOf, expBadgeVariantOf, tabStyleKeyOf, stableAutoColorTokenOf, tabIconSpecOf, tabMeasureOfElements, tabVpHeightForRows, reorderTargetOf, isSortableTabId, EXP_BADGE_VARIANTS, TAB_LONG_PRESS_MS, TAB_PRESS_SLOP_PX }',
].join('\n'))({ defineStore: x => x })

function loadLocales() {
  let reg = null
  const windowStub = { __ModuleLoader__: { load: (entry) => { reg = entry } } }
  new Function('window', localesSrc)(windowStub)
  assert.ok(reg && typeof reg.factory === 'function')
  return reg.factory()
}

function findAll(node, pred, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, pred, out)
    return out
  }
  if (pred(node)) out.push(node)
  findAll(node.children, pred, out)
  return out
}

// Mounts TabStrip with a synchronous stateful hook runtime + controllable timers.
function mountStrip(props = {}) {
  const defaults = {
    t: key => key,
    tabs: [
      { id: 'all', name: 'All' },
      { id: 'wg_a', name: 'Alpha' },
      { id: 'wg_b', name: 'Beta' },
      { id: 'wg_c', name: 'Gamma' },
      { id: 'ungrouped', name: 'Ungrouped' },
    ],
    current: 'all',
    select: () => {},
    dropProps: () => ({}),
    tabLights: {},
    showTabLights: true,
    tabIcons: false,
    badgeVariant: 'list',
    tabRows: 2,
    onRowsChange: () => {},
    onTabReorder: () => {},
    reorderEnabled: true,
  }
  const propsNow = { ...defaults, ...props }

  let now = 0
  let timerSeq = 1
  const timers = new Map()
  const fakeSetTimeout = (fn, ms = 0) => { const id = timerSeq++; timers.set(id, { at: now + Number(ms || 0), fn }); return id }
  const fakeClearTimeout = (id) => { timers.delete(id) }

  const states = []
  const refs = []
  let hookIndex = 0
  let layoutEffects = []
  let dirty = false
  let tree = null

  // Default geometry: 4 pills per row (tops 6, 34, 62...), height 24, pitch 68, left 5.
  let geometry = propsNow.tabs.map((_, i) => ({
    top: 6 + Math.floor(i / 4) * 28,
    h: 24,
    left: 5 + (i % 4) * 68,
    right: 5 + (i % 4) * 68 + 60,
  }))
  const vpDom = {
    querySelectorAll: (selector) => {
      assert.equal(selector, '.bw-tab')
      return propsNow.tabs.map((tab, i) => {
        const g = geometry[i] || geometry[0] || { top: 6, h: 24, left: 5, right: 65 }
        return {
          offsetTop: g.top,
          offsetHeight: g.h,
          getBoundingClientRect: () => ({ left: g.left, right: g.right, top: g.top, bottom: g.top + g.h, width: g.right - g.left, height: g.h }),
        }
      })
    },
  }

  const React = {
    useState(initial) {
      const i = hookIndex++
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
      const setState = (next) => {
        const value = typeof next === 'function' ? next(states[i]) : next
        if (!Object.is(value, states[i])) { states[i] = value; dirty = true }
      }
      return [states[i], setState]
    },
    useRef(initial) {
      const i = hookIndex++
      if (!(i in refs)) refs[i] = { current: initial }
      return refs[i]
    },
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useEffect() { hookIndex++ },
    useLayoutEffect(fn) { hookIndex++; layoutEffects.push(fn) },
  }

  const E = (type, p, ...children) => {
    if (p && p.ref && typeof p.ref === 'object') p.ref.current = vpDom
    return { type, props: p || {}, children }
  }
  const ui = { Pill: 'Pill', StateDot: 'StateDot' }
  const icon = (name, size) => E('svg', { 'data-icon': name, 'data-size': size })
  const toolbarHint = (label, element) => element

  const factory = new Function('React', 'E', 'ui', 'icon', 'SegGroup', 'toolbarHint', 'setTimeout', 'clearTimeout', 'window',
    block('const statusFilters =', 'function SettingsTabList(') + '\nreturn { TabStrip, tabRowsOf, tabVpHeightForRows }')
  const compiled = factory(React, E, ui, icon, 'SegGroup', toolbarHint, fakeSetTimeout, fakeClearTimeout, {
    getSelection: () => ({ removeAllRanges() {} }),
  })

  const flush = () => {
    let guard = 0
    do {
      dirty = false
      hookIndex = 0
      layoutEffects = []
      tree = compiled.TabStrip(propsNow)
      const effects = layoutEffects
      for (const fn of effects) fn()
      guard += 1
      if (guard > 25) throw new Error('TabStrip render loop detected')
    } while (dirty)
    return tree
  }

  const advance = (ms) => {
    const target = now + ms
    for (let guard = 0; guard < 200; guard += 1) {
      let nextId = null
      let next = null
      for (const [id, timer] of timers) {
        if (timer.at <= target && (!next || timer.at < next.at)) { nextId = id; next = timer }
      }
      if (!next) break
      timers.delete(nextId)
      now = next.at
      next.fn()
    }
    now = target
    flush()
  }

  const pills = () => findAll(tree, n => n.type === 'Pill')
  const pillAt = (index) => pills()[index]
  const pointerEvent = (index, extra = {}) => {
    const handle = { setPointerCapture() {}, releasePointerCapture() {} }
    const g = geometry[index] || geometry[0]
    return {
      type: (extra && extra.type) || 'pointer', button: 0, pointerId: 1, clientX: (g.left + g.right) / 2, clientY: g.top + g.h / 2,
      currentTarget: handle,
      preventDefault() { this.defaultPrevented = true },
      stopPropagation() { this.stopped = true },
      ...extra,
    }
  }
  const fire = (index, handlerName, extra) => {
    const pill = pillAt(index)
    assert.ok(pill, 'pill ' + index + ' exists')
    const handler = pill.props[handlerName]
    assert.equal(typeof handler, 'function', 'pill ' + index + ' has ' + handlerName)
    handler(pointerEvent(index, extra))
    flush()
  }
  const handleEl = () => findAll(tree, n => n.props && n.props.className === 'bw-tabs-resize')[0]
  const badgeEl = () => findAll(tree, n => n.props && typeof n.props.className === 'string' && n.props.className.split(' ')[0] === 'bw-tabs-more')[0] || null

  const setGeometry = (tops, height = 24) => {
    const nextTops = Array.isArray(tops) ? tops : []
    geometry = propsNow.tabs.map((_, i) => ({
      top: nextTops[Math.min(i, nextTops.length - 1)] ?? 6,
      h: height,
      left: 5 + (i % 4) * 68,
      right: 5 + (i % 4) * 68 + 60,
    }))
    flush()
    assert.equal(dirty, false, 'layout effects never call setState synchronously (v0.60.0 Error #185 regression)')
    advance(20)
  }

  flush()
  assert.equal(dirty, false, 'initial layout effect only schedules async measure, never sync setState')
  advance(20)
  return {
    advance, flush, pills, pillAt, fire, setGeometry, handleEl, badgeEl,
    root: () => tree,
    click: (index) => fire(index, 'onClick'),
    handleDown: (extra) => { handleEl().props.onPointerDown(pointerEvent(0, extra)); flush() },
    handleMove: (extra) => { handleEl().props.onPointerMove(pointerEvent(0, extra)); flush() },
    handleUp: (extra) => { handleEl().props.onPointerUp(pointerEvent(0, extra)); flush() },
    badgeClick: () => { badgeEl().props.onClick({ stopPropagation() {} }); flush() },
  }
}

test('v0.60 prefs defaults and row / badge clamping helpers', () => {
  const fresh = logic.createViewStore().init()
  assert.equal(fresh.prefs.tabIcons, true)
  assert.equal(fresh.prefs.shortStatusLabels, true)
  assert.equal(fresh.prefs.tabRows, 2)
  assert.equal(fresh.prefs.expBadgeIcon, 'list')
  assert.equal(fresh.prefs.workspaceTabs, true)
  assert.equal(fresh.prefs.filterBar, true)
  assert.equal(logic.tabRowsOf(undefined), 2)
  assert.equal(logic.tabRowsOf({}), 2)
  assert.equal(logic.tabRowsOf({ tabRows: 1 }), 1)
  assert.equal(logic.tabRowsOf({ tabRows: 3.8 }), 3)
  assert.equal(logic.tabRowsOf({ tabRows: 0 }), 2)
  assert.equal(logic.tabRowsOf({ tabRows: 99 }), 2)
  assert.equal(logic.expBadgeVariantOf({}), 'list')
  assert.equal(logic.expBadgeVariantOf({ expBadgeIcon: 'chevrons' }), 'chevrons')
  assert.equal(logic.expBadgeVariantOf({ expBadgeIcon: 'count' }), 'count')
  assert.equal(logic.expBadgeVariantOf({ expBadgeIcon: 'bogus' }), 'list')
  assert.deepEqual(Array.from(logic.EXP_BADGE_VARIANTS), ['chevrons', 'count', 'list'])
})

test('tabStyleKeyOf and tabIconSpecOf share tree styling keys without tinting tree text', () => {
  assert.equal(logic.tabStyleKeyOf({ id: 'workspace:w1' }), 'workspace:w1')
  assert.equal(logic.tabStyleKeyOf({ id: 'wg_q' }), 'group:wg_q')
  assert.equal(logic.tabStyleKeyOf({ id: 'all' }), 'tab:all')
  assert.equal(logic.tabStyleKeyOf({ id: 'ungrouped' }), 'tab:ungrouped')
  const resolveColor = (token) => '#' + String(token).replace('auto:', '').padStart(2, '0')
  const allSpec = logic.tabIconSpecOf({ id: 'all' }, {}, false, resolveColor, 13)
  const ungSpec = logic.tabIconSpecOf({ id: 'ungrouped' }, {}, false, resolveColor, 13)
  assert.equal(allSpec.mode, 'builtin:all')
  assert.equal(allSpec.color, '', 'All tab icon is neutral by default')
  assert.equal(ungSpec.color, '', 'Ungrouped tab icon is neutral by default')
  const wSpec = logic.tabIconSpecOf({ id: 'workspace:w1' }, { 'workspace:w1': { icon: 'IconCubeOutlineRegular' } }, false, resolveColor, 13)
  assert.equal(wSpec.mode, 'IconCubeOutlineRegular')
  assert.match(wSpec.color, /^#[0-9a-f]{2}$/, 'workspace icon gets a stable auto colour without needing styling.color')
  const styled = logic.tabIconSpecOf({ id: 'workspace:w1' }, { 'workspace:w1': { color: '#ff0000' } }, false, c => c, 13)
  assert.equal(styled.color, '#ff0000')
  assert.equal(logic.stableAutoColorTokenOf('workspace:a', 13), logic.stableAutoColorTokenOf('workspace:a', 13))
  assert.ok(/^auto:(?:[0-9]|1[0-2])$/.test(logic.stableAutoColorTokenOf('workspace:a', 13)))
})

test('reorderTargetOf midpoint insertion, row grouping and fixed endpoints', () => {
  assert.equal(logic.isSortableTabId('all'), false)
  assert.equal(logic.isSortableTabId('ungrouped'), false)
  assert.equal(logic.isSortableTabId('wg_a'), true)
  assert.equal(logic.isSortableTabId('workspace:w1'), true)

  const rects = [
    { id: 'all', left: 0, right: 40, top: 6, bottom: 30, sortable: false },
    { id: 'a', left: 44, right: 104, top: 6, bottom: 30, sortable: true },
    { id: 'b', left: 108, right: 168, top: 6, bottom: 30, sortable: true },
    { id: 'ungrouped', left: 172, right: 230, top: 6, bottom: 30, sortable: false },
    { id: 'c', left: 44, right: 104, top: 34, bottom: 58, sortable: true },
    { id: 'd', left: 108, right: 168, top: 34, bottom: 58, sortable: true },
  ]
  assert.deepEqual(logic.reorderTargetOf(10, 18, rects, 'c'), { targetId: 'a', zone: 'before' })
  assert.deepEqual(logic.reorderTargetOf(50, 18, rects, 'b'), { targetId: 'a', zone: 'before' })
  assert.deepEqual(logic.reorderTargetOf(90, 18, rects, 'a'), { targetId: 'b', zone: 'before' })
  assert.deepEqual(logic.reorderTargetOf(150, 18, rects, 'a'), { targetId: 'b', zone: 'after' })
  assert.deepEqual(logic.reorderTargetOf(200, 18, rects, 'a'), { targetId: 'b', zone: 'after' })
  assert.deepEqual(logic.reorderTargetOf(60, 46, rects, 'c'), { targetId: 'd', zone: 'before' })
  assert.deepEqual(logic.reorderTargetOf(200, 500, rects, 'd'), { targetId: 'c', zone: 'after' })
  assert.notEqual(logic.reorderTargetOf(60, 18, rects, 'a').targetId, 'a')
  assert.equal(logic.reorderTargetOf(10, 10, [{ id: 'a', left: 0, right: 50, top: 0, bottom: 20, sortable: true }], 'a'), null)
})

test('tabMeasureOfElements and tabVpHeightForRows compute exact row-snapped heights', () => {
  const els = [
    { offsetTop: 6, offsetHeight: 24 }, { offsetTop: 7, offsetHeight: 24 },
    { offsetTop: 34, offsetHeight: 24 },
    { offsetTop: 62, offsetHeight: 24 },
    { offsetTop: 90, offsetHeight: 24 },
  ]
  const m = logic.tabMeasureOfElements(els)
  assert.deepEqual(m.tops, [6, 34, 62, 90])
  assert.equal(m.pillH, 24)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 1), 36)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 2), 64)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 3), 92)
})

test('long-press gesture: short click selects, long-press drag commits once and never misfires click', () => {
  const commits = []
  const selected = []
  let contextMenuCalls = 0
  const m = mountStrip({
    onTabReorder: (s, t, z) => commits.push([s, t, z]),
    select: id => selected.push(id),
    onTabContextMenu: () => { contextMenuCalls += 1 },
  })
  assert.equal(m.pills()[0].props.onPointerDown, undefined, 'All tab is not long-press sortable')
  assert.equal(m.pills()[4].props.onPointerDown, undefined, 'Ungrouped tab is not long-press sortable')

  // 1) Quick click on Alpha: < 260ms hold -> selects, never reorders.
  m.fire(1, 'onPointerDown')
  m.advance(80)
  m.fire(1, 'onPointerUp')
  m.click(1)
  assert.deepEqual(selected, ['wg_a'])
  assert.deepEqual(commits, [])

  // 2) Long press Alpha (index 1, rect 73..133 -> mid 103) and drag onto right half of Beta (index 2, rect 141..201 -> mid 171).
  // Target candidates exclude source Alpha: Beta (141..201, mid 171) and Gamma (209..269, mid 239).
  // x = 150 < 171 -> zone 'before' on Beta.
  m.fire(1, 'onPointerDown')
  m.advance(260)
  assert.ok(m.pillAt(1).props.className.includes('bw-tab-reorder-source'), 'source pill lifts visually after hold')
  m.fire(1, 'onPointerMove', { clientX: 150, clientY: 18 })
  assert.ok(m.pillAt(2).props.className.includes('bw-tab-drop-before'), 'target pill shows insertion bar')
  m.fire(1, 'onContextMenu')
  assert.equal(contextMenuCalls, 0, 'context menu suppressed during active long-press drag')
  assert.equal(commits.length, 0, 'nothing commits before pointer release')
  m.fire(1, 'onPointerUp', { clientX: 150, clientY: 18 })
  assert.deepEqual(commits, [['wg_a', 'wg_b', 'before']], 'one commit on release with source/target/zone')
  m.click(1)
  assert.deepEqual(selected, ['wg_a'], 'post-drag click was swallowed')
  m.advance(100)
  m.click(1)
  assert.deepEqual(selected, ['wg_a', 'wg_a'], 'later normal click works again')

  // 3) Move > 7px before hold timer -> scroll gesture, timer cancelled.
  const before = commits.length
  m.fire(1, 'onPointerDown')
  m.fire(1, 'onPointerMove', { clientX: 200, clientY: 18 })
  m.advance(500)
  assert.equal(m.pills().some(p => p.props.className.includes('bw-tab-reorder-source')), false)
  m.fire(1, 'onPointerUp', { clientX: 200, clientY: 18 })
  assert.equal(commits.length, before, 'scroll-pan never triggers reorder')

  // 4) Right mouse button never starts long press; pointercancel never commits.
  m.fire(2, 'onPointerDown', { button: 2 })
  m.advance(500)
  m.fire(2, 'onPointerUp', { button: 2 })
  assert.equal(commits.length, before)
  m.fire(2, 'onPointerDown')
  m.advance(260)
  m.fire(2, 'onPointerCancel', { clientX: 160, clientY: 18 })
  assert.equal(commits.length, before, 'pointercancel abandons drag without commit')

  // 5) reorderEnabled false disables long-press on every pill.
  const m2 = mountStrip({ reorderEnabled: false })
  assert.ok(m2.pills().every(p => p.props.onPointerDown === undefined))
})

test('right-corner handle resizes locally while dragging, commits once, and never adds an extra row height', () => {
  const commits = []
  const m = mountStrip({ tabRows: 2, onRowsChange: rows => commits.push(rows) })
  assert.equal(m.root().props['data-bw-rows'], '2')
  assert.equal(m.root().props.style.height, '66px')
  assert.equal(m.badgeEl(), null, 'no overflow with 2 measured rows and 2 rows budget -> badge absent')

  m.handleDown({ clientY: 60 })
  m.handleMove({ clientY: 92 })
  assert.equal(m.root().props['data-bw-rows'], '3', 'live preview follows rows during drag')
  assert.deepEqual(commits, [], 'row count is NOT persisted mid-drag')
  m.handleUp({ clientY: 92 })
  assert.deepEqual(commits, [3], 'commits once on pointerup')
})

test('bottom expand badge: hidden when it fits, neutral CSS (no blue), A/B/C shapes and expand toggle without extra row', () => {
  const m = mountStrip({ badgeVariant: 'list' })
  m.setGeometry([6, 34, 62], 24)
  assert.equal(m.root().props['data-bw-rows'], '2')
  assert.equal(m.root().props.style.height, '66px', 'outer box stays at exactly 2 rows even when 3 rows exist')
  assert.equal(m.root().props['data-bw-expanded'], 'false')
  const badge = m.badgeEl()
  assert.ok(badge, 'overflow produces bottom expand badge')
  assert.equal(badge.props['data-variant'], 'list')
  assert.equal(badge.props['aria-expanded'], 'false')
  assert.equal(badge.props.onPointerDown, undefined, 'badge is click-only (never draggable)')

  m.badgeClick()
  assert.equal(m.root().props['data-bw-expanded'], 'true')
  assert.equal(m.root().props.style.height, 'auto', 'expanding grows the same tag box instead of adding a footer row')
  assert.equal(m.badgeEl().props['aria-expanded'], 'true')
  m.badgeClick()
  assert.equal(m.root().props['data-bw-expanded'], 'false')
  assert.equal(m.root().props.style.height, '66px')

  const mA = mountStrip({ badgeVariant: 'chevrons' })
  mA.setGeometry([6, 34, 62, 90], 24)
  assert.equal(findAll(mA.badgeEl(), n => n.type === 'span').length, 0, 'A has no numeric badge text')
  const expComponent = findAll(mA.badgeEl(), n => typeof n.type === 'function')[0]
  assert.ok(expComponent && expComponent.type.name === 'ExpBadgeSvg', 'A renders ExpBadgeSvg component')
  assert.equal(expComponent.props.kind, 'chevrons')
  const renderSvg = (kind, up) => new Function('E', block('    function ExpBadgeSvg(', '    function TabResizeGripSvg(') + '\nreturn ExpBadgeSvg')((t, p, ...c) => ({ type: t, props: p, children: c }))({ kind, up })
  assert.equal(renderSvg('chevrons', false).type, 'svg')
  assert.notDeepEqual(renderSvg('chevrons', false).children, renderSvg('chevrons', true).children, 'chevrons flips direction between collapsed and expanded')

  const mB = mountStrip({ badgeVariant: 'count' })
  mB.setGeometry([6, 34, 62, 90], 24)
  const countText = findAll(mB.badgeEl(), n => n.props && n.props.className === 'bw-tabs-more-n')
  assert.equal(countText.length, 1, 'B shows hidden-count text')
  assert.equal(String(countText[0].children[0]).startsWith('+'), true)

  const badgeComp = findAll(badge, n => typeof n.type === 'function')[0]
  assert.ok(badgeComp && badgeComp.props.kind === 'list', 'default variant C renders list-style ExpBadgeSvg')

  for (const rule of ['.bw-tabs-more{', '.bw-tabs-more:hover{', '.bw-tabs-more.is-expanded{']) {
    const idx = styles.indexOf(rule)
    assert.ok(idx >= 0, rule)
    const decl = styles.slice(idx, styles.indexOf("'", idx))
    assert.equal(decl.includes('brand'), false, rule + ' must not use brand blue')
    const hexes = decl.match(/#[0-9a-fA-F]{6}/g) || []
    for (const hex of hexes) {
      assert.ok(hex.slice(1, 3).toLowerCase() === hex.slice(3, 5).toLowerCase() && hex.slice(3, 5).toLowerCase() === hex.slice(5, 7).toLowerCase(), rule + ' only neutral grey hex fallbacks allowed, got ' + hex)
    }
  }
})

test('v0.60.1 regression: slot entries abdicate via host SlotErrorBoundary and viewport align-content never stretches', () => {
  const clientSrc = source
  assert.ok(clientSrc.includes('return slots.register(options, component)'), 'guarded registers component directly so host SlotErrorBoundary handles abdication')
  assert.equal(clientSrc.includes('slots.register(options, (props) => E(QuietBoundary'), false, 'guarded must not wrap slot entries in inner QuietBoundary that swallows errors without abdication')
  assert.equal(clientSrc.includes('React.useLayoutEffect(() => { syncMeasure() })'), false, 'no unconditional layout-effect sync setState')
  const vpCss = styles.split('\n').find(line => line.includes("'.bw-tabs-viewport{"))
  assert.ok(vpCss && vpCss.includes('align-content:flex-start'), 'viewport aligns flex lines to start so offsetTop is independent of vpHeight')
})

test('short status labels render dual MID/TINY spans with full labels on aria-label while off keeps single span', () => {
  const E = (type, p, ...children) => ({ type, props: p || {}, children })
  const ReactStub = {
    useState: v => [typeof v === 'function' ? v() : v, () => {}],
    useRef: v => ({ current: v }), useCallback: f => f, useMemo: f => f(), useEffect() {}, useLayoutEffect() {},
  }
  const { WorkspaceFilters } = new Function('React', 'E', 'ui', 'icon', 'SegGroup', 'toolbarHint',
    block('const statusFilters =', 'function SettingsTabList(') + '\nreturn { WorkspaceFilters }')(ReactStub, E, { SegmentedTabs: 'SegTabs', Pill: 'Pill' }, n => E(n, {}), 'SegGroup', (l, el) => el)
  const baseProps = {
    t: k => k, tabs: [{ id: 'all', name: 'All' }], current: 'all', select() {}, dropProps: () => ({}),
    flat: false, layout() {}, status: 'all', setStatus() {}, panelId: 'p', filterRef: null,
    clearOver() {}, tabIcons: false,
  }
  const on = WorkspaceFilters({ ...baseProps, shortLabels: true })
  const radiosOn = findAll(on, n => n.props && n.props.role === 'radio')
  assert.equal(radiosOn.length, 5)
  assert.equal(radiosOn[0].props['aria-label'], 'tabs.all')
  const dual = findAll(radiosOn[1], n => n.props && n.props.className === 'bw-status-text bw-status-text-dual')
  assert.equal(dual.length, 1)
  assert.equal(dual[0].children[0].children[0], 'tabs.shortUnread')
  assert.equal(dual[0].children[1].children[0], 'tabs.tinyUnread')

  const off = WorkspaceFilters({ ...baseProps, shortLabels: false })
  const radiosOff = findAll(off, n => n.props && n.props.role === 'radio')
  assert.equal(findAll(radiosOff[0], n => n.props && n.props.className === 'bw-status-mid').length, 0)
})

test('commitTabReorder reuses tree commit functions and respects fixed endpoints and recency order', async () => {
  const slice = block('      const commitTabReorder = (sourceId, targetId, zone) => {', '      const moveFolderToLevelEnd =')
  const make = (opts = {}) => {
    const calls = { group: [], ws: [], fail: [] }
    const orderBy = opts.orderBy || 'manual'
    const tabs = opts.tabs || [{ id: 'all' }, { id: 'wg_a' }, { id: 'wg_b' }, { id: 'wg_c' }, { id: 'ungrouped' }]
    const insertWorkspaceBefore = opts.noInsert ? undefined : (ws, anchor) => { calls.ws.push([ws, anchor]) }
    const commitFolderReorder = (src, target, zone) => { calls.group.push([src.id, target, zone]) }
    const fail = (e) => { calls.fail.push(e) }
    const isSortableTabId = id => typeof id === 'string' && id !== 'all' && id !== 'ungrouped'
    const fn = new Function('orderBy', 'tabs', 'workspaceTabPrefix', 'insertWorkspaceBefore', 'commitFolderReorder', 'isSortableTabId', 'fail',
      slice + '\nreturn commitTabReorder')
    return { fn: fn(orderBy, tabs, 'workspace:', insertWorkspaceBefore, commitFolderReorder, isSortableTabId, fail), calls }
  }

  const g = make()
  g.fn('wg_c', 'wg_a', 'before')
  assert.deepEqual(g.calls.group, [['wg_c', 'wg_a', 'before']])
  g.fn('wg_a', 'wg_b', 'after')
  assert.deepEqual(g.calls.group[1], ['wg_a', 'wg_b', 'after'])

  const wsTabs = [{ id: 'all' }, { id: 'workspace:w1' }, { id: 'workspace:w2' }, { id: 'workspace:w3' }, { id: 'ungrouped' }]
  const w = make({ tabs: wsTabs })
  w.fn('workspace:w3', 'workspace:w1', 'before')
  w.fn('workspace:w1', 'workspace:w2', 'after')
  w.fn('workspace:w1', 'workspace:w3', 'after')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(w.calls.ws[0], ['w3', 'w1'])
  assert.deepEqual(w.calls.ws[1], ['w1', 'w3'])
  assert.deepEqual(w.calls.ws[2], ['w1', undefined])
  assert.equal(w.calls.group.length, 0)
  await new Promise(resolve => setTimeout(resolve, 0))

  const guardCase = make({ tabs: wsTabs })
  guardCase.fn('all', 'wg_a', 'before')
  guardCase.fn('ungrouped', 'wg_a', 'before')
  guardCase.fn('wg_a', 'ungrouped', 'before')
  guardCase.fn('wg_a', 'wg_a', 'before')
  assert.equal(guardCase.calls.group.length + guardCase.calls.ws.length, 0)

  const recency = make({ orderBy: 'updated' })
  recency.fn('wg_a', 'wg_b', 'before')
  recency.fn('workspace:w2', 'workspace:w1', 'before')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(recency.calls.group.length + recency.calls.ws.length, 0)

  const cross = make({ tabs: wsTabs })
  cross.fn('workspace:w1', 'wg_a', 'before')
  cross.fn('wg_a', 'workspace:w1', 'before')
  assert.equal(cross.calls.group.length + cross.calls.ws.length, 0)
})

test('source invariants: no TDZ on tabs in effects, icon auto-distribute preserves manual icon and never writes color, menu + styles wired', () => {
  const tabsMemoIdx = source.indexOf('const tabs = React.useMemo(')
  const autoIconIdx = source.indexOf('// Sidebar workspace tab icons (v0.60.0)')
  assert.ok(tabsMemoIdx > 0 && autoIconIdx > tabsMemoIdx, 'tab auto-icon effect must come AFTER const tabs declaration (no TDZ)')
  const autoSlice = source.slice(autoIconIdx, autoIconIdx + 2000)
  const endIdx = autoSlice.indexOf('}, [tabsEnabled, tabIconsEnabled, tabs, stylingMap, phase, workspaceStreamState])')
  assert.ok(endIdx > 0)
  const effectBody = autoSlice.slice(0, endIdx)
  assert.ok(effectBody.includes('existing.icon'))
  assert.ok(effectBody.includes('shared.setStylingMany(pendingIcons)'))
  assert.equal(effectBody.includes('color:'), false)

  assert.ok(source.includes("if (ctx.kind === 'tab') return ["))
  assert.ok(source.includes("id === 'tab-random-icon'"))
  assert.ok(source.includes("id === 'tab-customize-icon'"))
  assert.ok(source.includes("onContextMenu: typeof onTabContextMenu === 'function'"))
  assert.ok(styles.includes('.bw-tab-icon{'))
  assert.ok(styles.includes('.bw-tabs-resize{'))
  assert.ok(styles.includes('user-select:none'))
})

test('21 locale dictionaries stay key-aligned and cover all v0.60 keys with non-empty strings and {n} placeholder', () => {
  const { zh, en, LOCALES } = loadLocales()
  const all = [['zh', zh], ['en', en], ...Object.entries(LOCALES)]
  assert.equal(all.length, 21, '21 shipped languages')
  const baseKeys = Object.keys(zh).sort()
  const NEW_KEYS = [
    'tabs.shortAll', 'tabs.shortUnread', 'tabs.shortPending', 'tabs.shortRunning', 'tabs.shortFailed',
    'tabs.tinyAll', 'tabs.tinyUnread', 'tabs.tinyPending', 'tabs.tinyRunning', 'tabs.tinyFailed',
    'tabs.resizeHint', 'tabs.expandTabs', 'tabs.collapseTabs',
    'menu.tabRandomIcon', 'menu.tabCustomizeIcon',
    'settings.tabIcons', 'settings.tabIcons.hint',
    'settings.tabRows', 'settings.tabRows.hint', 'settings.tabRows.option',
    'settings.expBadgeIcon', 'settings.expBadgeIcon.hint', 'settings.expBadgeIcon.a', 'settings.expBadgeIcon.b', 'settings.expBadgeIcon.c',
    'settings.shortStatusLabels', 'settings.shortStatusLabels.hint',
  ]
  for (const [tag, dict] of all) {
    assert.deepEqual(Object.keys(dict).sort(), baseKeys, tag + ' key set equals zh')
    for (const key of NEW_KEYS) {
      assert.equal(typeof dict[key], 'string', tag + ' missing ' + key)
      assert.ok(dict[key].length > 0, tag + ' empty ' + key)
    }
    assert.ok(dict['settings.tabRows.option'].includes('{n}'), tag + ' tabRows option has {n}')
    assert.notEqual(dict['menu.tabRandomIcon'], dict['menu.tabCustomizeIcon'])
    assert.notEqual(dict['settings.expBadgeIcon.a'], dict['settings.expBadgeIcon.c'])
  }
  assert.notEqual(zh['tabs.shortPending'], undefined)
})
