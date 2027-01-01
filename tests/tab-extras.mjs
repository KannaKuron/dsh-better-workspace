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
  'return { createViewStore, tabRowsOf, expBadgeVariantOf, tabStyleKeyOf, stableAutoColorTokenOf, iconColorOf, tabIconSpecOf, tabMeasureOfElements, tabVpHeightForRows, reorderTargetOf, previewOrderAtPointer, commitArgsFromPreviewOrder, isSortableTabId, EXP_BADGE_VARIANTS, TAB_LONG_PRESS_MS, TAB_PRESS_SLOP_PX, TAB_MOUSE_DRAG_SLOP_PX, ongoingBreathDot }',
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
  let idSeq = 0
  const winListeners = new Map()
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
  let domOrder = propsNow.tabs.map(t => t.id)
  const domById = new Map()
  const allAnimations = []
  const txTyOf = (tf) => {
    const m = /translate3d\(([^)]+)\)/.exec(tf || '') || /translate\(([^)]+)\)/.exec(tf || '')
    if (!m) return { tx: 0, ty: 0 }
    const p = m[1].split(',').map(v => parseFloat(v))
    return { tx: p[0] || 0, ty: p[1] || 0 }
  }
  for (const tab of propsNow.tabs) {
    const el = {
      style: {},
      getAttribute: (name) => (name === 'data-bw-tab-id' ? tab.id : null),
      getBoundingClientRect: () => {
        const i = Math.max(0, domOrder.indexOf(tab.id))
        const g = geometry[i] || geometry[0] || { top: 6, h: 24, left: 5, right: 65 }
        const { tx, ty } = txTyOf(el.style.transform)
        return { left: g.left + tx, right: g.right + tx, top: g.top + ty, bottom: g.top + g.h + ty, width: g.right - g.left, height: g.h }
      },
      animate: (keyframes, opts) => {
        const anim = { id: tab.id, keyframes, opts, cancelled: false, onfinish: null, cancel() { this.cancelled = true } }
        allAnimations.push(anim)
        return anim
      },
    }
    domById.set(tab.id, el)
  }
  const vpDom = {
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 260, height: 64 }),
    querySelectorAll: (selector) => {
      assert.equal(selector, '.bw-tab')
      return domOrder.map(id => domById.get(id)).filter(Boolean)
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
    useId() { idSeq += 1; return 'tid-' + idSeq },
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useEffect() { hookIndex++ },
    useLayoutEffect(fn) { hookIndex++; layoutEffects.push(fn) },
  }

  const E = (type, p, ...children) => {
    if (p && p.ref && typeof p.ref === 'object') p.ref.current = vpDom
    if (typeof type === 'function' && type.name === 'WorkspaceTabPill') return type({ ...(p || {}), children })
    return { type, props: p || {}, children }
  }
  const ui = propsNow.ui || { Pill: 'Pill', StateDot: 'StateDot' }
  const icon = (name, size) => E('svg', { 'data-icon': name, 'data-size': size })
  const toolbarHint = (label, element) => element

  const factory = new Function('React', 'E', 'ui', 'icon', 'SegGroup', 'toolbarHint', 'setTimeout', 'clearTimeout', 'window',
    block('const statusFilters =', 'function SettingsTabList(') + '\nreturn { TabStrip, tabRowsOf, tabVpHeightForRows }')
  const windowObj = {
    getSelection: () => ({ removeAllRanges() {} }),
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type).add(fn)
    },
    removeEventListener: (type, fn) => {
      if (winListeners.has(type)) winListeners.get(type).delete(fn)
    },
  }
  const compiled = factory(React, E, ui, icon, 'SegGroup', toolbarHint, fakeSetTimeout, fakeClearTimeout, windowObj)

  const flush = () => {
    let guard = 0
    do {
      dirty = false
      hookIndex = 0
      idSeq = 0
      layoutEffects = []
      tree = compiled.TabStrip(propsNow)
      domOrder = findAll(tree, n => n.type === 'Pill').map(p => p.props['data-bw-tab-id'])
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
  const winFire = (type, extra = {}) => {
    const ev = { type, pointerId: 1, clientX: 0, clientY: 18, cancelable: true, preventDefault() {}, stopPropagation() {}, ...extra }
    for (const fn of Array.from(winListeners.get(type) || [])) fn(ev)
    flush()
  }
  const pillById = (id) => pills().find(p => p.props['data-bw-tab-id'] === id)
  const animations = () => allAnimations
  const domIds = () => domOrder.slice()
  const transformOf = (id) => (domById.get(id) || { style: {} }).style.transform
  return {
    advance, flush, pills, pillAt, pillById, animations, domIds, transformOf, fire, setGeometry, handleEl, badgeEl, winFire,
    setProps(next) { Object.assign(propsNow, next); flush(); advance(20) },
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
test('iconColorOf unifies capsule and tree row icon colour without touching row text styling', () => {
  const resolveColor = (token) => '#' + String(token).replace('auto:', '').padStart(2, '0')
  const styling = { 'workspace:w1': { icon: 'IconCubeOutlineRegular' }, 'group:g1': { icon: 'IconFolderClose16' } }
  const snapBefore = JSON.stringify(styling)
  const wsTabColor = logic.tabIconSpecOf({ id: 'workspace:w1' }, styling, false, resolveColor, 13).color
  const wsRowColor = logic.iconColorOf('workspace:w1', styling['workspace:w1'], false, resolveColor, 13)
  assert.equal(wsRowColor, wsTabColor, 'workspace tree icon colour equals capsule icon colour')
  const groupTabColor = logic.tabIconSpecOf({ id: 'g1' }, styling, false, resolveColor, 13).color
  const groupRowColor = logic.iconColorOf('group:g1', styling['group:g1'], false, resolveColor, 13)
  assert.equal(groupRowColor, groupTabColor, 'group tree icon colour equals group capsule icon colour')
  assert.equal(JSON.stringify(styling), snapBefore, 'auto icon colour never writes styling.color')
  const customColor = logic.iconColorOf('workspace:w1', { color: '#ff0000' }, false, c => c, 13)
  assert.equal(customColor, '#ff0000', 'explicit custom colour overrides auto slot on icon')
})
test('tabMeasureOfElements and tabVpHeightForRows compute exact row-snapped heights', () => {
  const mk = (top, height = 24) => ({ offsetTop: top, offsetHeight: height, getBoundingClientRect: () => ({ top: top + 100, height }) })
  const els = [mk(6), mk(6), mk(34), mk(34), mk(62), mk(90)]
  const m = logic.tabMeasureOfElements(els, 100)
  assert.deepEqual(m.tops, [6, 34, 62, 90])
  assert.equal(m.pillH, 24)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 1), 36)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 2), 64)
  assert.equal(logic.tabVpHeightForRows(m.tops, m.pillH, 3), 92)
})
test('wrapped pills with relative offsetParent still group into distinct rows', () => {
  const wrapped = [
    { getBoundingClientRect: () => ({ top: 106, height: 24 }), offsetTop: 0 },
    { getBoundingClientRect: () => ({ top: 134, height: 24 }), offsetTop: 0 },
  ]
  assert.deepEqual(logic.tabMeasureOfElements(wrapped, 100), { tops: [6, 34], pillH: 24 }, 'offsetTop=0 inside HoverCard span must not collapse rows')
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

test('previewOrderAtPointer and commitArgsFromPreviewOrder keep endpoints pinned and produce consistent insert commits', () => {
  const order = ['all', 'a', 'b', 'c', 'ungrouped']
  const items = [
    { id: 'all', left: 0, right: 30, top: 0, bottom: 20 },
    { id: 'a', left: 34, right: 84, top: 0, bottom: 20 },
    { id: 'b', left: 88, right: 138, top: 0, bottom: 20 },
    { id: 'c', left: 142, right: 192, top: 0, bottom: 20 },
    { id: 'ungrouped', left: 196, right: 256, top: 0, bottom: 20 },
    { id: 'd', left: 34, right: 84, top: 28, bottom: 48 },
  ]
  const farLeft = logic.previewOrderAtPointer(order, items, 0, 10, 'c')
  assert.equal(farLeft[0], 'all')
  assert.equal(farLeft[farLeft.length - 1], 'ungrouped')
  assert.deepEqual(farLeft, ['all', 'c', 'a', 'b', 'ungrouped'], 'c moves right after all when pointer at far left')
  assert.deepEqual(logic.commitArgsFromPreviewOrder(farLeft, 'c'), { targetId: 'a', zone: 'before' })
  const farRight = logic.previewOrderAtPointer(order, items, 999, 10, 'a')
  assert.deepEqual(farRight.slice(-2), ['a', 'ungrouped'], 'a moves just before ungrouped at far right')
  assert.deepEqual(logic.commitArgsFromPreviewOrder(farRight, 'a'), { targetId: 'c', zone: 'after' }, 'no sortable after a before ungrouped so it commits after c (same slot)')
  const sameSet = new Set(farRight)
  assert.equal(sameSet.size, order.length)
})

test('ongoingBreathDot renders a non-spinner grey-white breathing dot and slop constants', () => {
  assert.equal(logic.TAB_MOUSE_DRAG_SLOP_PX, 4)
  assert.equal(logic.TAB_PRESS_SLOP_PX, 7)
  assert.equal(logic.TAB_LONG_PRESS_MS, 260)
  const dot = logic.ongoingBreathDot((type, props) => ({ type, props }), 'bw-tab-light')
  assert.equal(dot.type, 'span')
  assert.equal(dot.props.className, 'bw-tab-light bw-ongoing-dot')
  assert.equal(dot.props['data-state'], 'ongoing')
  assert.equal(dot.props['aria-hidden'], 'true')
})

test('mouse drag gesture: press + small move lifts immediately without hold timer; click still selects; commits once', () => {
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

  // 1) Tiny wobble below 4px + quick release -> ordinary click, never reorders.
  m.fire(1, 'onPointerDown')
  m.fire(1, 'onPointerMove', { clientX: 105, clientY: 19 })
  m.advance(80)
  m.fire(1, 'onPointerUp', { clientX: 105, clientY: 19 })
  m.click(1)
  assert.deepEqual(selected, ['wg_a'])
  assert.deepEqual(commits, [])
  assert.equal(m.root().props['data-bw-reorder'], 'false')

  // 1b) Stationary mouse hold (no movement) does NOT start a drag either.
  m.fire(1, 'onPointerDown')
  m.advance(600)
  assert.equal(m.root().props['data-bw-reorder'], 'false', 'holding still without moving never lifts the pill')
  m.fire(1, 'onPointerUp')
  m.click(1)
  assert.deepEqual(selected, ['wg_a', 'wg_a'], 'hold-then-release without move still clicks')
  assert.deepEqual(commits, [])

  // 2) Phone-launcher style: source floats under pointer; neighbor Beta shifts via FLIP, no static insertion bar.
  // Alpha rect left=73 right=133 (center 103). Press and move only +6px (>=4px slop), NO 260ms hold:
  // it must lift on that very first move with zero jump (tx = +6px).
  m.fire(1, 'onPointerDown')
  assert.equal(m.root().props['data-bw-reorder'], 'false', 'press alone before moving is not yet reorder')
  m.fire(1, 'onPointerMove', { clientX: 109, clientY: 18 })
  assert.equal(m.root().props['data-bw-reorder'], 'true', 'mouse press + small move activates without any timer advance')
  assert.ok(m.pillById('wg_a').props.className.includes('bw-tab-floating'), 'source pill lifts visually on first move')
  assert.ok(m.transformOf('wg_a').includes('translate3d(6.00px,0.00px,0) scale(1.06)'), 'pill tracks exact mouse delta from initial press with zero jump, got ' + m.transformOf('wg_a'))
  // Sweep past Beta midpoint (left=141 right=201 mid=171) to x=190.
  m.fire(1, 'onPointerMove', { clientX: 190, clientY: 18 })
  assert.deepEqual(m.domIds(), ['all', 'wg_b', 'wg_a', 'wg_c', 'ungrouped'], 'preview DOM order moves source past Beta so Beta avoids')
  const betaFlips = m.animations().filter(a => a.id === 'wg_b' && !a.cancelled)
  assert.ok(betaFlips.length >= 1, 'neighbor Beta gets a FLIP slide animation to make room')
  assert.ok(/translate\(0\.00px/.test(betaFlips[betaFlips.length - 1].keyframes[1].transform) || betaFlips[betaFlips.length - 1].keyframes[1].transform.includes('scale(1)'), 'FLIP ends at identity')
  assert.ok(m.pills().every(p => !String(p.props.className).includes('bw-tab-drop-')), 'no static insertion bar classes')
  m.fire(1, 'onContextMenu')
  assert.equal(contextMenuCalls, 0, 'context menu suppressed during active long-press drag')
  assert.equal(commits.length, 0, 'nothing commits before pointer release')
  m.fire(1, 'onPointerUp', { clientX: 190, clientY: 18 })
  assert.equal(commits.length, 1, 'one commit on release')
  assert.equal(commits[0][0], 'wg_a')
  // Inserting wg_a before wg_c (or after wg_b) yields [all, wg_b, wg_a, wg_c]
  const simOrder = ['wg_a', 'wg_b', 'wg_c']
  simOrder.splice(simOrder.indexOf('wg_a'), 1)
  const argsIdx = commits[0][2] === 'before' ? simOrder.indexOf(commits[0][1]) : simOrder.indexOf(commits[0][1]) + 1
  simOrder.splice(argsIdx, 0, 'wg_a')
  assert.deepEqual(simOrder, ['wg_b', 'wg_a', 'wg_c'], 'commit arguments produce exact preview order')
  assert.ok(m.transformOf('wg_a') === '' || m.transformOf('wg_a') === 'none', 'inline floating transform cleared on drop')
  const landFlips = m.animations().filter(a => a.id === 'wg_a')
  assert.ok(landFlips.some(a => String(a.keyframes[0].transform).includes('scale(1.06)')), 'dropped source lands with smooth scale-down settle animation')
  m.click(1)
  assert.deepEqual(selected, ['wg_a', 'wg_a'], 'post-drag click was swallowed')
  m.advance(200)
  m.click(1) // preview order is [all, wg_b, wg_a, wg_c], so index 1 is now wg_b
  assert.deepEqual(selected, ['wg_a', 'wg_a', 'wg_b'], 'later normal click on current pill works again')

  const before = commits.length
  // 3) Right mouse button never starts drag; pointercancel mid-drag never commits.
  m.fire(2, 'onPointerDown', { button: 2 })
  m.fire(2, 'onPointerMove', { clientX: 200, clientY: 18, button: 2 })
  m.fire(2, 'onPointerUp', { clientX: 200, clientY: 18, button: 2 })
  assert.equal(commits.length, before)
  m.fire(2, 'onPointerDown', { clientX: 109, clientY: 18 })
  m.fire(2, 'onPointerMove', { clientX: 160, clientY: 18 })
  assert.equal(m.root().props['data-bw-reorder'], 'true', 'mouse move started drag before cancel')
  m.fire(2, 'onPointerCancel', { clientX: 160, clientY: 18 })
  assert.equal(commits.length, before, 'pointercancel abandons drag without commit')
  assert.equal(m.root().props['data-bw-reorder'], 'false')

  // 4) reorderEnabled false disables drag on every pill.
  const m2 = mountStrip({ reorderEnabled: false })
  assert.ok(m2.pills().every(p => p.props.onPointerDown === undefined))
})

test('touch gesture: keeps 260ms hold timer for reorder and yields to finger pan beyond 7px', () => {
  const commits = []
  const selected = []
  const m = mountStrip({
    onTabReorder: (s, t, z) => commits.push([s, t, z]),
    select: id => selected.push(id),
  })
  // 1) Touch hold 259ms has not lifted yet; 260ms lifts.
  m.fire(1, 'onPointerDown', { pointerType: 'touch' })
  m.advance(259)
  assert.equal(m.root().props['data-bw-reorder'], 'false', 'touch does not lift before hold delay')
  m.advance(1)
  assert.equal(m.root().props['data-bw-reorder'], 'true', 'touch hold 260ms activates')
  m.fire(1, 'onPointerMove', { clientX: 190, clientY: 18, pointerType: 'touch' })
  m.fire(1, 'onPointerUp', { clientX: 190, clientY: 18, pointerType: 'touch' })
  assert.equal(commits.length, 1, 'touch hold-drag commits once')
  m.advance(400)

  // 2) Touch finger pan > 7px before hold timer -> yields to scroll, never drags, swallows click.
  const before = commits.length
  m.fire(1, 'onPointerDown', { pointerType: 'touch' })
  m.fire(1, 'onPointerMove', { clientX: 115, clientY: 30, pointerType: 'touch' })
  m.advance(30)
  assert.equal(m.pills().some(p => p.props.className.includes('bw-tab-floating')), false)
  assert.equal(m.root().props['data-bw-reorder'], 'false')
  m.fire(1, 'onPointerUp', { clientX: 115, clientY: 30, pointerType: 'touch' })
  m.click(1)
  assert.deepEqual(selected, [], 'click after scroll pan is swallowed')
  assert.equal(commits.length, before, 'scroll-pan never triggers reorder')
  m.advance(300)
  assert.equal(m.root().props['data-bw-reorder'], 'false', 'hold timer was cancelled by pan and never fires later')
  m.click(1)
  assert.deepEqual(selected, ['wg_a'], 'later deliberate tap selects normally')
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


test('workspace capsules render the exact official HoverCard and official workspace menu target', () => {
  const ws = { workspaceId: 'ws1', title: 'AI视频生成', leaf: 'AI视频生成', path: 'E:\\H3', createdAt: 1763717660000, sessionIds: [] }
  const targets = []
  const opened = []
  const fakeGetTriggerProps = (target, handlers, opener) => ({
    tabIndex: 0,
    onContextMenu: (ev) => { if (ev && ev.defaultPrevented) return; opened.push([target, handlers, opener]); if (ev) ev.preventDefault() },
    onKeyDown: (ev) => { if (handlers && handlers.onKeyDown) handlers.onKeyDown(ev); if (ev && ev.key === 'ContextMenu') opened.push(['kbd', target]) },
  })
  const useMenuHook = () => ({ getTriggerProps: fakeGetTriggerProps })
  const HoverCardFn = function HoverCard() {}
  const HoverCardGroupFn = function HoverCardGroup() {}
  const ui = { Pill: 'Pill', StateDot: 'StateDot', HoverCard: HoverCardFn, HoverCardGroup: HoverCardGroupFn }
  const hoverBody = (w) => ({ type: 'HoverContent', props: { workspace: w } })
  const otParams = []
  const officialT = (key, params) => { otParams.push([key, params]); return key === 'copy' ? '复制' : key === 'hover.copied' ? '已复制' : key === 'date.ymd' ? (params.y + '年' + params.m + '月' + params.d + '日') : key === 'hover.created' ? ('创建于 ' + params.time) : '' }
  const m = mountStrip({
    ui,
    tabs: [{ id: 'all', name: '全部' }, { id: 'workspace:ws1', name: 'AI视频生成', path: ws.path }, { id: 'ungrouped', name: '未分组' }],
    workspacesById: { ws1: ws }, hoverBody, officialT, useContextMenu: useMenuHook,
  })
  const cards = findAll(m.root(), n => n.type === HoverCardFn)
  assert.equal(cards.length, 1, 'only the workspace tab gets a HoverCard; all/ungrouped never do')
  const card = cards[0]
  assert.equal(card.props.openDelayMs, 800)
  assert.equal(card.props.grouped, true)
  assert.equal(card.props.disabled, false)
  assert.equal(card.props.copyText, 'E:\\H3')
  assert.equal(card.props.copyLabel, '复制')
  assert.equal(card.props.copiedLabel, '已复制')
  const body = card.props.content
  assert.equal(body.type, 'div')
  assert.equal(body.props.style.gap, '8px')
  const rows = body.children
  assert.equal(rows.length, 3, 'exact 3 lines like official WorkspaceHoverContent: title, single path, created time')
  assert.equal(rows[0].children[0], 'AI视频生成')
  assert.equal(rows[1].children[0], 'E:\\H3', 'single workspace.path not multi-folder list')
  const ymParams = otParams.find(p => p[0] === 'date.ymd')[1]
  assert.equal(typeof ymParams.m, 'number', 'month/day not zero-padded like official createdLabel')
  assert.ok(String(rows[2].children[0]).startsWith('创建于 '), 'created line localized via official workspace dictionary')
  const cardPill = card.props.anchor
  assert.equal(cardPill.type, 'Pill')
  assert.equal(typeof cardPill.props.onContextMenu, 'function')
  assert.equal(typeof cardPill.props.onKeyDown, 'function', 'official keyboard ContextMenu/Shift+F10 trigger present')
  cardPill.props.onContextMenu({ preventDefault() {}, stopPropagation() {} })
  assert.equal(opened.length, 1, 'right click on workspace capsule goes to official getTriggerProps menu')
  assert.deepEqual(opened[0][0], { kind: 'workspace', value: { workspaceId: 'ws1', path: 'E:\\H3', displayTitle: 'AI视频生成' } })

  // When the official menu for this workspace is open, hover card suppresses like official row.
  const mOpen = mountStrip({
    ui, tabs: m.root() ? [{ id: 'all', name: '全部' }, { id: 'workspace:ws1', name: 'AI视频生成', path: ws.path }] : [],
    workspacesById: { ws1: ws }, hoverBody, officialT, useContextMenu: useMenuHook,
    activeContextMenu: { kind: 'workspace', value: { workspaceId: 'ws1' } },
  })
  assert.equal(findAll(mOpen.root(), n => n.type === HoverCardFn)[0].props.disabled, true)
})

test('WorkspaceDeleteDialog mirrors official WorkspaceDialogs Modal spec and state machine', () => {
  const states = []
  let hookIdx = 0
  const effects = []
  const ReactStub = {
    Fragment: 'Fragment',
    useState: (init) => { const i = hookIdx++; if (!(i in states)) states[i] = init; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v }] },
    useEffect: (fn) => { effects.push(fn) },
  }
  const E = (type, p, ...children) => ({ type, props: p || {}, children })
  const ui = { Modal: 'Modal', Button: 'Button' }
  const BTN = (p) => E('Button', p)
  const cls = (...a) => a.filter(Boolean).join(' ')
  const slice = source.slice(source.indexOf('    function WorkspaceDeleteDialog('), source.indexOf('    function ConfirmDialog('))
  const Comp = new Function('React', 'E', 'ui', 'BTN', 'cls', slice + '\nreturn WorkspaceDeleteDialog')(ReactStub, E, ui, BTN, cls)
  let settled = 0, deletedId = null, resolveDel
  const ot = (key, params) => key === 'delete.workspace' ? '删除工作区' : key === 'delete.desc' ? ('将把“' + params.name + '”从工作区列表中移除。文件夹与会话记录会保留，其会话将显示在“未分组”下。') : key === 'close' ? '关闭' : key === 'cancel' ? '取消' : key === 'delete' ? '删除' : key === 'delete.pending' ? '正在删除工作区…' : key
  const props = { request: { workspaceId: 'w9', displayTitle: 'AI视频生成' }, workspaces: [{ workspaceId: 'w9' }],
    deleteWorkspace: (id) => { deletedId = id; return new Promise(r => { resolveDel = r }) }, onSettle: () => { settled += 1 }, t: k => k, ot }
  const run = () => { hookIdx = 0; effects.length = 0; const v = Comp(props); const e = effects.slice(); for (const fn of e) fn(); return v }
  let vnode = run()
  assert.equal(vnode.type, 'Modal')
  assert.equal(vnode.props.tone, 'warning')
  assert.equal(vnode.props.title, '删除工作区')
  assert.equal(vnode.props.description, '将把“AI视频生成”从工作区列表中移除。文件夹与会话记录会保留，其会话将显示在“未分组”下。')
  assert.equal(vnode.props.closeLabel, '关闭')
  const btns = vnode.props.footer.children
  assert.equal(btns.length, 2)
  assert.equal(btns[0].props.variant, 'outline')
  assert.equal(btns[1].props.variant, 'outline')
  assert.equal(btns[1].children[0], '删除')
  assert.ok(String(btns[1].props.style.color).includes('error-primary'))

  vnode.props.footer.children[1].props.onClick()
  assert.equal(deletedId, 'w9')
  vnode = run()
  assert.equal(vnode.props.footer.children[1].props.disabled, true)
  const statusDivs = vnode.children.filter(Boolean).filter(x => x && x.props && x.props.role === 'status')
  assert.equal(statusDivs.length, 1, 'deleting shows 正在删除工作区… status')
  vnode.props.onClose()
  assert.equal(settled, 0, 'close blocked while deleting')
  resolveDel()
})

test('press-move from recency mode calls onTabReorderStart, expands all rows and drags via window listeners', () => {
  const commits = []
  const starts = []
  const tabs = [{ id: 'all', name: 'All' }]
  for (let i = 1; i <= 10; i += 1) tabs.push({ id: 'wg_' + i, name: 'G' + i })
  tabs.push({ id: 'ungrouped', name: 'U' })
  const m = mountStrip({
    tabs, tabRows: 2,
    onTabReorderStart: () => starts.push('manual'),
    onTabReorder: (s, t, z) => commits.push([s, t, z]),
  })
  assert.equal(m.root().props['data-bw-expanded'], 'false', 'starts collapsed at 2 rows')
  m.fire(2, 'onPointerDown', { clientX: 141, clientY: 18 })
  assert.deepEqual(starts, [], 'press alone does not switch mode before pointer moves')
  m.fire(2, 'onPointerMove', { clientX: 146, clientY: 18 })
  assert.deepEqual(starts, ['manual'], 'small mouse move switches sorting mode to manual immediately')
  assert.equal(m.root().props['data-bw-reorder'], 'true')
  assert.equal(m.root().props['data-bw-expanded'], 'true')
  assert.equal(m.root().props.style.height, 'auto', 'outer box height is auto so zero extra rows')
  const vp = findAll(m.root(), n => n.props && n.props.className === 'bw-tabs-viewport')[0]
  assert.equal(vp.props.style.overflowY, 'visible')
  assert.equal(vp.props.style.maxHeight, 'none')
  assert.equal(vp.props.style.clipPath, 'none')
  assert.equal(vp.props.style.touchAction, 'none')

  // Row 3 pills (indices 9, 10) live at top=62, beyond the 2-row collapsed budget.
  const before = commits.length
  m.winFire('pointermove', { clientX: 75, clientY: 70 })
  assert.equal(commits.length, before, 'window move never commits early')
  m.winFire('pointerup', { clientX: 75, clientY: 70 })
  assert.equal(commits.length, 1, 'window pointerup commits once even off source pill')
  assert.equal(commits[0][0], 'wg_2', 'source is held pill wg_2')
  assert.ok(commits[0][1] && commits[0][1] !== 'wg_2', 'dropped on a real target including hidden row')
  assert.equal(m.root().props['data-bw-reorder'], 'false', 'reorder mode exits after drop')
  m.winFire('pointerup', { clientX: 75, clientY: 70 })
  assert.equal(commits.length, 1, 'listeners detached so repeated pointerup never double-commits')
})
test('top TabStrip renders a measured sliding grey indicator that moves on selection and yields during drag', () => {
  const m = mountStrip({ current: 'all', tabs: [{ id: 'all', name: 'All' }, { id: 'wg_a', name: 'Alpha' }, { id: 'wg_b', name: 'Beta' }, { id: 'ungrouped', name: 'Ungrouped' }] })
  const indicator = () => {
    const vp = findAll(m.root(), n => n.props && n.props.className === 'bw-tabs-viewport')[0]
    return vp.children.find(n => n && n.props && n.props.className === 'bw-tab-indicator')
  }
  const initial = indicator()
  assert.ok(initial, 'indicator span rendered inside viewport')
  assert.equal(initial.props.style.transform, 'translate3d(5px, 6px, 0)', 'initial indicator sits on All at fake geometry')
  assert.equal(initial.props.style.transition, 'none', 'initial placement does not slide from corner')
  m.setProps({ current: 'wg_b' })
  const moved = indicator()
  assert.equal(moved.props.style.transform, 'translate3d(141px, 6px, 0)', 'indicator moves to selected Beta slot geometry (5 + 2*68 = 141)')
  assert.ok(moved.props.style.transition.includes('transform 180ms ease'), 'selection change animates transform slide')
  assert.ok(m.root().props.className.includes('bw-tabs-slider'), 'slider class set when indicator active')
  m.advance(200)
  assert.equal(indicator().props.style.transform, moved.props.style.transform, 'later frames stay on target without drift')
})
test('top TabStrip hides its sliding indicator during reorder drag so it never fights capsule dragging', () => {
  const m = mountStrip({ current: 'wg_a' })
  m.fire(1, 'onPointerDown', { clientX: 80, clientY: 18 })
  m.fire(1, 'onPointerMove', { clientX: 85, clientY: 18 })
  assert.equal(m.root().props['data-bw-reorder'], 'true')
  m.advance(20)
  const vp = findAll(m.root(), n => n.props && n.props.className === 'bw-tabs-viewport')[0]
  const ind = vp.children.find(n => n && n.props && n.props.className === 'bw-tab-indicator')
  assert.equal(ind.props.style.opacity, 0, 'indicator hidden while capsule drag reorder is active')
  assert.ok(!m.root().props.className.includes('bw-tabs-slider'), 'active pill restores normal highlight during drag')
  m.winFire('pointerup', { clientX: 85, clientY: 18 })
})

test('resize grip is square and symmetrically inset from right and bottom inner borders', () => {
  const m = styles.split('\n').find(l => l.includes("'.bw-tabs-resize{"))
  assert.ok(m, 'resize rule present')
  const end = /inset-inline-end:(\d+(?:\.\d+)?)px/.exec(m)
  const bot = /(?:^|[;{])bottom:(\d+(?:\.\d+)?)px/.exec(m)
  assert.ok(end && bot, 'both insets specified')
  assert.equal(Number(end[1]), Number(bot[1]), 'right inset equals bottom inset so grip is not skewed down/left')
  assert.ok(m.includes('width:12px;height:12px'), 'square container')
  assert.ok(source.includes("viewBox: '0 0 12 12'"), 'square viewBox')
  // Geometric non-overlap proof (user m03088: grip overlapped last pill 'DSH'):
  // pills sit at >= (border 1 + padding-inline 5) = 6px from outer right and >= 7px from outer bottom.
  const inset = Number(end[1])
  const unit = 12
  const segs = [...source.matchAll(/E\('path', \{ d: 'M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)' \}\)/g)].slice(0, 3)
  assert.equal(segs.length, 3, 'three grip line paths')
  for (const s of segs) {
    const [x1, y1, x2, y2] = s.slice(1).map(Number)
    const pts = [[x1, y1], [x2, y2]]
    for (let t = 0; t <= 20; t += 1) {
      const f = t / 20
      const x = pts[0][0] + f * (pts[1][0] - pts[0][0])
      const y = pts[0][1] + f * (pts[1][1] - pts[0][1])
      const u = inset + (unit - x) // distance from outer right border
      const v = inset + (unit - y) // distance from outer bottom border
      assert.ok(!(u > 6 && v > 7), 'grip stroke never enters last pill rect (u=' + u.toFixed(2) + ', v=' + v.toFixed(2) + ')')
      assert.ok(u > 1.2 && v > 1.2, 'grip stroke stays clear inside 1px outer border')
    }
  }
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

test('commitTabReorder reuses tree commit functions, respects fixed endpoints and manual order', async () => {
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
  assert.equal(recency.calls.group.length, 1, 'commit no longer silently drops manual drag on recency')
  assert.equal(recency.calls.ws.length, 1)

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
  assert.ok(source.includes('menuHook.getTriggerProps(menuTarget'), 'workspace capsule binds official menu trigger')
  assert.ok(source.includes('E(ui.HoverCard, {'), 'workspace capsule uses official HoverCard')
  assert.ok(source.includes("openCtx('workspace', ws, event)"), 'capsule fallback context menu routes workspace tabs to official workspace menu')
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
