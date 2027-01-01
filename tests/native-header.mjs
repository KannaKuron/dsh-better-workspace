// Native header / rail / tree-seat alignment for the installed dsh 0.4.1-alpha.1
// sidebar shell. Pure file-level assertions plus an eval of ViewOptionsMenu.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const client = read('src/client.js')
const styles = read('src/client.styles.js')

// CSS_TEXT is an array of single-quoted rule strings, one rule per line/array item.
const cssRule = (selector) => {
  const token = "'" + selector + '{'
  const start = styles.indexOf(token)
  assert.notEqual(start, -1, 'missing CSS rule ' + selector)
  const end = styles.indexOf("}',", start)
  assert.ok(end > start, 'unterminated CSS rule ' + selector)
  return styles.slice(start + 1, end + 1)
}

const sliceBetween = (from, to) => {
  const start = client.indexOf(from)
  assert.notEqual(start, -1, 'missing anchor ' + from)
  const end = client.indexOf(to, start + from.length)
  assert.ok(end > start, 'missing end anchor ' + to)
  return client.slice(start, end)
}

const loadViewOptionsMenu = () => {
  const start = client.indexOf('function ViewOptionsMenu(')
  const end = client.indexOf('\n    }\n', start + 10)
  assert.ok(start !== -1 && end > start, 'ViewOptionsMenu anchors')
  const React = { useState: (initial) => [initial, () => {}], cloneElement: (el, props) => ({ ...el, props: { ...el.props, ...props } }) }
  const ui = { Menu: (props) => props }
  const icon = (name, size) => ({ name, size })
  const E = (type, props, ...children) => ({ type, props, children })
  const body = sliceBetween('function toolbarHint(', '// Only hosts without a status channel') + client.slice(start, end + 6) + '\nreturn ViewOptionsMenu'
  const ViewOptionsMenu = new Function('React', 'ui', 'icon', 'E', body)(React, ui, icon, E)
  return { ViewOptionsMenu }
}

test('header toolbar matches the official 0.4.1-alpha.1 section header', () => {
  const header = cssRule('.bw-header')
  for (const part of [
    'flex:none', 'display:flex', 'align-items:center', 'justify-content:flex-end',
    'gap:4px', 'height:36px', 'padding-left:var(--dsh-sidebar-row-padding,12px)',
    'box-sizing:border-box', 'border-radius:var(--dsw-radius-md,9px)',
    'overflow:hidden', 'color:var(--dsw-alias-label-tertiary,#9a9a9a)',
  ]) assert.ok(header.includes(part), 'header rule must include ' + part)
  const title = cssRule('.bw-header-title')
  for (const part of [
    'position:relative', 'left:-1px', 'flex:0 1 auto', 'max-width:45%',
    'font-size:14px', 'font-weight:400', 'line-height:20px',
    'text-overflow:ellipsis', 'color:var(--dsw-alias-label-tertiary,#9a9a9a)',
  ]) assert.ok(title.includes(part), 'title rule must include ' + part)
  const tools = cssRule('.bw-header-tools')
  assert.ok(title.includes('margin-right:auto'), 'title yields space to the trailing actions')
  assert.ok(tools.includes('gap:4px'))
  const searching = cssRule('.bw-header.bw-header-searching')
  assert.ok(searching.includes('padding-inline:calc(var(--dsh-sidebar-paint-inset,3px) + 1px)'))
  assert.ok(searching.includes('gap:0'))
  const hidden = cssRule('.bw-header-searching .bw-header-title,.bw-header-searching .bw-header-tools,.bw-header-searching .bw-newgroup-btn')
  assert.ok(hidden.includes('max-width:0') && hidden.includes('visibility:hidden') && hidden.includes('pointer-events:none'))
  assert.ok(styles.includes('@media (prefers-reduced-motion:reduce)'))
})

test('header icon buttons and the action seat use the official 28px geometry', () => {
  const btn = cssRule('.bw-header .bw-icon-btn')
  assert.ok(btn.includes('width:28px') && btn.includes('height:28px'))
  assert.ok(btn.includes('border-radius:var(--dsw-radius-sm,6px)'))
  assert.ok(btn.includes('color:var(--dsw-alias-label-secondary,#b8b8b8)'))
  // Row quick actions keep their own 24px .bw-icon-btn base.
  assert.ok(cssRule('.bw-icon-btn').includes('width:24px'), 'base icon button stays 24px for row actions')
  const actions = cssRule('.bw-header-actions')
  assert.ok(actions.startsWith('.bw-header-actions{flex:none;display:none;'), 'existing seat contract prefix preserved')
  assert.ok(actions.includes('gap:4px'))
  assert.ok(actions.includes('max-width:calc(var(--bw-header-action-count,1) * 32px - 4px)'))
  const actionButton = cssRule('.bw-header-actions button')
  assert.ok(actionButton.includes('width:28px') && actionButton.includes('height:28px'))
  assert.ok(actionButton.includes('border-radius:var(--dsw-radius-sm,6px)'))
  assert.ok(actionButton.includes('color:var(--dsw-alias-label-secondary,#b8b8b8)'))
  assert.ok(cssRule('.bw-header-actions:has([data-slot-item]:not(:empty))').includes('display:flex'))
})

test('inline search mirrors the official expanded search control', () => {
  const search = cssRule('.bw-search') + cssRule('.bw-header-searching .bw-search')
  assert.ok(search.includes('flex:1'))
  assert.ok(search.includes('height:32px'))
  assert.ok(search.includes('border:0.5px solid var(--dsw-alias-border-l4'))
  assert.ok(search.includes('border-radius:var(--dsw-radius-md,9px)'))
  assert.ok(search.includes('background:transparent'))
  assert.ok(search.includes('padding:0 4px 0 0'))
  const button = cssRule('.bw-search-btn') + cssRule('.bw-header-searching .bw-search-btn')
  assert.ok(button.includes('width:28px') && button.includes('height:32px') && button.includes('background:transparent'))
  const input = cssRule('.bw-search-input') + cssRule('.bw-header-searching .bw-search-input')
  for (const part of ['flex:1', 'width:0', 'min-width:0', 'margin-left:-2px', 'border:none', 'outline:none', 'font-size:13px', 'line-height:18px', 'color:var(--dsw-alias-label-primary,#e6e6e6)']) {
    assert.ok(input.includes(part), 'search input must include ' + part)
  }
  assert.ok(cssRule('.bw-search-input::placeholder').includes('color:var(--dsw-alias-label-tertiary,#9a9a9a)'))
  const clear = cssRule('.bw-search-clear')
  assert.ok(clear.includes('width:24px') && clear.includes('height:24px'))
  assert.ok(clear.includes('border-radius:var(--dsw-radius-sm,6px)'))
  assert.ok(styles.includes('.bw-search-btn:focus-visible'), 'search button keeps the inner focus ring')
  assert.ok(styles.includes('.bw-search-clear:focus-visible'), 'clear button keeps the inner focus ring')
  assert.ok(styles.includes('outline-offset:-2px'), 'focus ring stays inside the clipped toolbar')
})

test('header markup preserves search, new-group discoverability and header.action', () => {
  const header = sliceBetween("E('div', { className: cls('bw-header'", 'showFilters ? E(WorkspaceFilters')
  assert.ok(header.includes("'data-sidebar-workspace-header': ''"))
  assert.ok(header.includes("className: cls('bw-header', searchExpanded && 'bw-header-searching')"))
  assert.ok(header.includes("'data-bw-drop-key': 'newgroup'"))
  assert.ok(header.includes("...groupDropEvents"))
  assert.ok(header.includes('onClick: () => setDialog({ kind: \'group-new\', layer: defaultNewGroupLayer() })'))
  assert.ok(header.includes("'data-slot': 'sidebar.workspaces.header.action'"))
  assert.ok(header.includes('headerActionSeats.length > 0') && header.includes('inert: searchExpanded'))
  assert.ok(header.includes("'--bw-header-action-count': String(Math.max(headerActionSeats.length, Number(headerActionCount) || 0))"))
  assert.ok(header.includes('addWorkspace: adoptHeaderWorkspace'))
  assert.ok(header.includes('className: \'bw-search-input\''))
  assert.ok(header.includes("shippedText('search.clear', t('close'))"))
  assert.ok(header.includes("placeholder: showFilters ? searchLabel : shippedText('search.placeholder', t('search.placeholder'))"))
  assert.ok(header.includes("if (event.key === 'Escape') { event.stopPropagation(); closeSearch() }"))
  assert.ok(client.includes('if (searchRoot.current?.contains(event.target)) return'))
  assert.ok(header.includes("icon('IconSearchOutlineRegular', searchExpanded ? 11 : 14)"))
  assert.ok(header.includes("icon('IconCloseFillRegular', 14)"))
  assert.ok(header.includes('E(ViewOptionsMenu, {'))
  assert.ok(header.includes('setSearchOpen(true)') && header.includes('setFocusPending(true)'))
  assert.ok(header.includes('onClick: startAddFlow'))
  assert.ok(!header.includes("style: { width: 130, flex: 'none' }"), 'legacy fixed-width search input is gone')
  assert.ok(!header.includes("className: 'bw-input'"), 'header search no longer uses the dialog input')
})

test('rail matches official 36px controls with 12px rhythm', () => {
  const rail = cssRule('.bw-rail')
  assert.ok(rail.includes('display:flex') && rail.includes('flex-direction:column'))
  assert.ok(rail.includes('align-items:center') && rail.includes('gap:12px') && rail.includes('padding:0'))
  const btn = cssRule('.bw-rail-btn')
  assert.ok(btn.includes('width:36px') && btn.includes('height:36px'))
  assert.ok(btn.includes('border-radius:var(--dsw-radius-md,9px)'))
  assert.ok(btn.includes('color:var(--dsw-alias-label-primary,#e6e6e6)'))
  const hover = cssRule('.bw-rail-btn:hover')
  assert.ok(hover.includes('background:var(--dsw-alias-interactive-bg-hover'))
  assert.ok(!styles.includes('body:not([data-ds-dark-theme]) .bw-rail-btn:hover'), 'rail uses theme tokens, not hard washes')
  const railSlice = sliceBetween('if (!wide) {', '// Blank space outside the tree')
  assert.ok(railSlice.includes("'aria-label': shortcutLabel(t('rail.search'), 'session.search')"))
  assert.ok(railSlice.includes("'aria-label': shortcutLabel(t('rail.add'), 'workspace.add')"))
  assert.ok(railSlice.includes('onClick: () => { expandSidebar(); setSearchOpen(true); setFocusPending(true) }'))
  assert.ok(railSlice.includes('onClick: () => { expandSidebar(); startAddFlow() }'))
  assert.ok(railSlice.includes('disabled: flowBusy'))
  assert.ok(railSlice.includes("icon('IconSearchOutline16', 18)"))
  assert.ok(railSlice.includes("icon('IconProjectAddOutline16', 18)"))
})

test('list motion and hover coordination are delegated to the shared primitives', () => {
  const rows = sliceBetween('function WorkspaceRows(', 'const SEARCH_QUERY_MAX_CODE_UNITS')
  assert.ok(rows.includes("E(ui.HoverCardGroup || 'div', { className: 'bw-tree-body' }, rows)"))
  assert.ok(rows.includes("E(ui.AnimatedRows, { ...motion, className: 'bw-list', role: 'tree' }, children)"))
  assert.ok(rows.includes("ref: treeRef, 'data-sidebar-list-area': ''"))
  assert.ok(cssRule('.bw-tree-body').includes('position:relative'))
  assert.ok(client.includes("ready: list?.phase === 'ready' && phase === 'ready' && workspaceStreamState !== 'loading' && drag === null"))
  assert.ok(client.includes('rowKeys: bodyRowKeys'))
  assert.ok(!client.includes('class AnimatedRows'))
})

test('tooltips and directory actions preserve the native order after the independent group entry', () => {
  const head = sliceBetween("E('div', { className: cls('bw-header'", 'showFilters ? E(WorkspaceFilters')
  const positions = ["'data-bw-drop-key': 'newgroup'", "'bw-search-btn'", 'E(ViewOptionsMenu,', 'onClick: startAddFlow', 'headerActionSeats.map'].map(key => head.indexOf(key))
  assert.ok(positions.every((n, i) => n >= 0 && (!i || positions[i-1] < n)))
  assert.ok(head.includes("flowAvailable ? toolbarHint(shippedText('workspace.add'"))
  for (const id of ['session.search', 'workspace.add']) {
    assert.ok(head.includes(`shortcutKeys: shortcutRowOf('${id}')?.keys`))
  }
  assert.ok(head.includes("icon('IconProjectAddOutlineRegular', 16)"))
  assert.ok(head.includes("icon('IconLayersOutlineRegular', 16)"))
  assert.ok(client.includes("E(ui.Tooltip, { label, side: 'bottom', delayMs: 500, portal: true, ...options }, button)"))
  assert.ok(client.includes("anchor: toolbarHint(official('viewOptions.label')"))
  assert.ok(!head.includes('title: shortcutLabel('))
})

test('search respects the host query limit and never cuts a surrogate pair', () => {
  const search = new Function(sliceBetween('const SEARCH_QUERY_MAX_CODE_UNITS', 'function toolbarHint(') + '\nreturn sanitizeSearchQuery')()
  assert.equal(search('abc\0def'), 'abcdef')
  assert.equal(search('a'.repeat(499) + '🌏'), 'a'.repeat(499))
  assert.equal(search('a'.repeat(498) + '🌏z'), 'a'.repeat(498) + '🌏')
  assert.equal(search('a'.repeat(501)).length, 500)
})

test('tree seat mirrors the official listArea box and keeps row margins aligned', () => {
  const tree = cssRule('.bw-tree')
  assert.ok(tree.includes('flex:1') && tree.includes('min-height:0'))
  assert.ok(tree.includes('overflow-y:auto') && tree.includes('overflow-x:hidden'))
  assert.ok(tree.includes('padding:0'), 'the base tree has no authored padding')
  const seat = cssRule('.bw-root>.bw-tree')
  assert.ok(seat.includes('margin-left:-4px'))
  assert.ok(seat.includes('margin-right:calc(-1 * var(--dsh-sidebar-inline-padding,8px))'))
  assert.ok(seat.includes('padding:8px calc(var(--dsh-sidebar-inline-padding,8px) - var(--dsh-scrollbar-width,5px) - 2px) 16px 2px'), '8px top padding keeps corner-lamp breathing halo unclipped at first row')
  assert.ok(seat.includes('scrollbar-gutter:stable'))
  // Geometry at the shipped sidebar defaults: sidebar content 8..272 (264 wide).
  const inlinePadding = 8, scrollbar = 5, rootLeft = 8, rootWidth = 264
  const rootRight = rootLeft + rootWidth
  const treeContentLeft = rootLeft - 4 + 2
  const treeContentRight = rootRight + inlinePadding - (inlinePadding - scrollbar - 2) - scrollbar
  assert.equal(treeContentLeft, 6)
  assert.equal(treeContentRight, 274)
  // The row's intentional 2px margin puts its box back on the native 264px column.
  assert.equal(treeContentLeft + 2, 8, 'row box starts at the sidebar content edge')
  assert.equal(treeContentRight - 2, 272, 'row box ends at the sidebar content edge')
  assert.ok(cssRule('.bw-highlight-preview-tree').includes('padding:4px 6px'), 'preview tree keeps its own padding')
})

test('ViewOptionsMenu uses official option icons and keeps the archived filter radio', () => {
  const { ViewOptionsMenu } = loadViewOptionsMenu()
  const picks = []
  const element = ViewOptionsMenu({
    groupBy: 'workspace', orderBy: 'manual', sessionSlash: true, sessionPosition: 'before',
    archivedFilter: 'show', workspaceGroupMode: 'disk',
    onPick: (kind, value) => picks.push(['pick', kind, value]),
    onToggle: (key, value) => picks.push(['toggle', key, value]),
    onSessionPositionPick: (value) => picks.push(['position', value]),
    onFilterPick: (value) => picks.push(['filter', value]),
    onWsGroupPick: (value) => picks.push(['wsgroup', value]),
    ot: (key) => ({ 'filterBy.label': 'Filter by', 'viewOptions.hideArchived': 'Hide', 'viewOptions.showArchived': 'Show', 'viewOptions.onlyArchived': 'Only' })[key] || key,
    t: (key) => key,
  })
  const menu = element && element.props
  assert.ok(menu, 'primitives Menu receives props')
  assert.equal(menu.align, 'end')
  assert.equal(menu.dense, true)
  assert.equal(menu.portal, true)
  assert.equal(menu.listClassName, 'bw-view-options-menu')
  assert.ok(cssRule('.bw-view-options-menu').includes('min-width:200px'))
  const byId = new Map(menu.items.filter((item) => item.id).map((item) => [item.id, item]))
  assert.deepEqual(byId.get('workspace').icon, { name: 'IconFolderCloseRegular', size: 16 })
  assert.deepEqual(byId.get('workspace-tree').icon, { name: 'IconWorkspaceTreeOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('flat').icon, { name: 'IconFlatListOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('manual').icon, { name: 'IconChevronsUpDownOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('updated').icon, { name: 'IconClockOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('hide-archived').icon, { name: 'IconArchiveOffOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('show-archived').icon, { name: 'IconQueueOutlineRegular', size: 16 })
  assert.deepEqual(byId.get('only-archived').icon, { name: 'IconArchiveCheckOutlineRegular', size: 16 })
  for (const id of ['workspace', 'manual', 'session-slash', 'show-archived', 'ws-disk', 'session-before']) {
    assert.ok(menu.selectedIds.includes(id), 'selectedIds includes ' + id)
  }
  assert.equal(menu.anchor.props.className, 'bw-icon-btn')
  assert.equal(menu.anchor.props['aria-label'], 'viewOptions.label')
  assert.deepEqual(menu.anchor.children, [{ name: 'IconSlidersTwoOutlineRegular', size: 16 }])
  menu.onSelect('flat')
  menu.onSelect('updated')
  menu.onSelect('hide-archived')
  menu.onSelect('session-slash')
  menu.onSelect('session-after')
  menu.onSelect('ws-slash')
  assert.deepEqual(picks, [
    ['pick', 'groupBy', 'flat'],
    ['pick', 'orderBy', 'updated'],
    ['filter', 'default'],
    ['toggle', 'sessionTitleSlash', false],
    ['position', 'after'],
    ['wsgroup', 'slash'],
  ])
})

test('dialog input styles and search behavior untouched by the header restyle', () => {
  assert.ok(cssRule('.bw-input').includes('height:26px'))
  assert.ok(client.includes("className: 'bw-input bw-gn-input'"))
  assert.ok(client.includes("const [searchOpen, setSearchOpen] = React.useState(false)"))
  assert.ok(client.includes("setSearchOpen(true)\n        setFocusPending(true)"), 'shortcut search request still expands and focuses')
  assert.ok(client.includes("const searchInputRef = React.useRef(null)"))
})
