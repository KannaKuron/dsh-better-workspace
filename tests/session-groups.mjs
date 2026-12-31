// Session-group ordering / nesting / batch selection (v0.44.0, issue #29).
// Pure helpers are sliced out of the shipped source and executed, so the
// assertions describe BEHAVIOUR (what the tree builder and the drop-commit
// helpers actually return); the remaining guards are file-level and protect
// the wiring that a pure test cannot reach (drag handlers, store keys,
// dictionaries).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const CLIENT_CHUNKS = ['src/client.locales.js', 'src/client.styles.js']
const clientText = () => [...CLIENT_CHUNKS.map(read), read('src/client.js')].join('\n')

/**
 * Slice the module-level pure helpers the same way the shipped bundle runs
 * them: plain functions over plain data, no React, no store.
 * - basename..normPath: the title splitter buildSessionTree depends on;
 * - folderLabelOf..buildTree: the explicit-group tree builder;
 * - buildSessionTree..DISK_SEP: the session tree builder plus its ordering
 *   helper (reorderIds); there is no title parsing left in this path.
 * - the row-state helpers mirrored from official Rows.tsx (status priority,
 *   directory resolution) and the picker search predicates.
 */
const loadHelpers = () => {
  const text = read('src/client.js')
  const cut = (from, to) => {
    const start = text.indexOf(from)
    const end = text.indexOf(to, start)
    assert.ok(start !== -1 && end !== -1 && end > start, 'slice anchors ' + from + ' -> ' + to)
    return text.slice(start, end)
  }
  const src = cut('const basename =', 'const normPath =')
    + cut('const sessionDirectoryOf =', 'let hostWalksParentLineage')
    + cut('const workspaceFoldersOf =', 'const pickerFuzzyMatch =')
    + cut('const pickerFuzzyMatch =', 'const shippedBrowserFaceOf =')
    + cut('const normDiskPath =', 'const inheritedWorkspacePresetOf =')
    + cut('const folderLabelOf =', 'function orderWorkspaceTreeByRecency')
    + cut('function buildSessionTree', 'const DISK_SEP =')
    + cut('const groupOrderCompare =', '// rc.1: the shared context menu')
    + cut('const sessionStatusLabels =', 'const PULSE_RANK =')
    + cut('const relayStateOf =', '// Official title marquee')
    + '\nreturn { buildTree, buildSessionTree, hideFilteredSessionGroups, reorderIds, sessionGroupsOf, sessionGroupIdOf, sessionDragGroupIdOf, groupRecordOf, groupKindOf, groupScopeOf, groupParentOf, groupIsDescendantOf, siblingGroupIdsOf, sessionDirectoryOf, homePathOf, pickerMatches, sessionStatusesOf, primaryStatusOf, relayStateOf }'
  return new Function(src)()
}

const groupNames = (node) => node.groups.map((g) => g.name)

test('v0.50.1: a drop target reads its group from the group document, not the flat row (issue #46)', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      outer: { workspaceId: 'w1', parentId: null, name: 'outer', order: 0 },
      inner: { workspaceId: 'w1', parentId: 'outer', name: 'inner', order: 0 },
    },
    sessionMembers: {
      inside: { workspaceId: 'w1', groupId: 'inner' },
      loose: { workspaceId: 'w1', groupId: 'outer' },
    },
  }
  // A nested member keeps its OWN group when it is the drop target; reading
  // target.groupId (undefined on the flat host row) moved it to the root.
  assert.equal(h.sessionDragGroupIdOf(state, true, 'inside'), 'inner')
  assert.equal(h.sessionDragGroupIdOf(state, true, 'loose'), 'outer')
  assert.equal(h.sessionDragGroupIdOf(state, true, 'ungrouped'), undefined)
  // With the group layer off every rendered row is flat: a drop is a pure
  // reorder and must not assign membership.
  assert.equal(h.sessionDragGroupIdOf(state, false, 'inside'), undefined)
})

test('v0.47.0: buildSessionTree renders explicit groups in persisted order', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      sg_alpha: { workspaceId: 'w1', parentId: null, name: 'alpha', order: 0 },
      sg_beta: { workspaceId: 'w2', parentId: null, name: 'beta', order: 1 },
      sg_gamma: { workspaceId: 'w1', parentId: null, name: 'gamma', order: 2 },
    },
    sessionMembers: {
      '1': { workspaceId: 'w1', groupId: 'sg_alpha' },
      '2': { workspaceId: 'w1', groupId: 'sg_beta' },
      '3': { workspaceId: 'w1', groupId: 'sg_gamma' },
    },
  }
  const rows = [
    { id: '1', title: 'one' },
    { id: '2', title: 'two' },
    { id: '3', title: 'three' },
  ]
  const tree = h.buildSessionTree(rows, true, {}, 'w1', {}, state)
  // Persisted order is the only source: alpha and gamma belong to w1, beta to
  // w2, so the foreign group is not rendered here.
  assert.deepEqual(groupNames(tree), ['alpha', 'gamma'])
  assert.deepEqual(tree.groups.map((g) => g.sessions.map((s) => s.id)), [['1'], ['3']])
  // A title is never parsed: the rows keep their whole title as the leaf.
  assert.equal(tree.groups[0].sessions[0].leaf, 'one')
  // Membership only exists through sessionMembers, not through the title.
  const ungrouped = h.buildSessionTree([{ id: '9', title: 'alpha/nine' }], true, {}, 'w1', {}, state)
  assert.deepEqual(ungrouped.sessions.map((s) => s.id), ['9'])
  assert.deepEqual(groupNames(ungrouped), ['alpha', 'gamma'])
})

test('v0.47.0: group nesting is parentId-based and ordered per level', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      outer: { workspaceId: 'w1', parentId: null, name: 'outer', order: 1 },
      top: { workspaceId: 'w1', parentId: null, name: 'top', order: 0 },
      innerB: { workspaceId: 'w1', parentId: 'outer', name: 'inner-b', order: 0 },
      innerA: { workspaceId: 'w1', parentId: 'outer', name: 'inner-a', order: 1 },
    },
    sessionMembers: {
      one: { workspaceId: 'w1', groupId: 'innerB' },
      two: { workspaceId: 'w1', groupId: 'innerA' },
      three: { workspaceId: 'w1', groupId: 'top' },
    },
  }
  const rows = [{ id: 'one', title: 'x' }, { id: 'two', title: 'y' }, { id: 'three', title: 'z' }]
  const tree = h.buildSessionTree(rows, true, {}, 'w1', {}, state)
  assert.deepEqual(groupNames(tree), ['top', 'outer'], 'root level follows order')
  const outer = tree.groups.find((g) => g.name === 'outer')
  assert.deepEqual(groupNames(outer), ['inner-b', 'inner-a'], 'nested level has its own order')
  // Renaming a group changes only its display name; membership is by id.
  const renamed = { ...state, sessionGroups: { ...state.sessionGroups, outer: { ...state.sessionGroups.outer, name: 'renamed' } } }
  const again = h.buildSessionTree(rows, true, {}, 'w1', {}, renamed)
  assert.deepEqual(groupNames(again.groups.find((g) => g.id === 'outer')), ['inner-b', 'inner-a'])
})

test('v0.51.3: a migrated legacy prefix is stripped from the grouped session leaf', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      sg_work: { workspaceId: 'w1', parentId: null, name: '工作', order: 0 },
      sg_plugins: { workspaceId: 'w1', parentId: 'sg_work', name: '插件', order: 0 },
    },
    sessionMembers: {
      deep: { workspaceId: 'w1', groupId: 'sg_plugins' },
      shallow: { workspaceId: 'w1', groupId: 'sg_work' },
    },
  }
  const rows = [
    { id: 'deep', title: '工作/插件/看视频插件' },
    { id: 'shallow', title: '工作/写脚本' },
    { id: 'root', title: '普通/标题' },
  ]
  const tree = h.buildSessionTree(rows, true, {}, 'w1', {}, state)
  const work = tree.groups[0]
  const plugins = work.groups[0]
  assert.equal(plugins.sessions[0].leaf, '看视频插件', 'nested group path leaves only the last segment')
  assert.equal(plugins.sessions[0].title, '工作/插件/看视频插件', 'the stored title stays intact')
  assert.equal(work.sessions[0].leaf, '写脚本')
  assert.equal(tree.sessions[0].leaf, '普通/标题', 'an ungrouped title is never shortened')
  // A renamed group no longer describes the prefix, so the whole title
  // returns — matching the README migration contract.
  const renamed = {
    ...state,
    sessionGroups: {
      ...state.sessionGroups,
      sg_plugins: { ...state.sessionGroups.sg_plugins, name: '插件改' },
    },
  }
  const after = h.buildSessionTree(rows, true, {}, 'w1', {}, renamed)
  assert.equal(after.groups[0].groups[0].sessions[0].leaf, '工作/插件/看视频插件')
  // The explicit no-group view is flat and keeps whole titles by design.
  const flat = h.buildSessionTree(rows, false, {}, 'w1', {}, state)
  assert.equal(flat.sessions[0].leaf, '工作/插件/看视频插件')
})

test('v0.47.0: an explicitly declared empty group renders with no members', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      zeta: { workspaceId: 'w1', parentId: null, name: 'zeta', order: 0 },
      alpha: { workspaceId: 'w1', parentId: null, name: 'alpha', order: 1 },
    },
    sessionMembers: { one: { workspaceId: 'w1', groupId: 'alpha' } },
  }
  const tree = h.buildSessionTree([{ id: 'one', title: 'alpha/one' }], true, {}, 'w1', {}, state)
  assert.deepEqual(groupNames(tree), ['zeta', 'alpha'])
  assert.equal(tree.groups[0].sessions.length, 0)
})

test('a group whose members are all filtered out is hidden; a declared empty group stays', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      archived: { workspaceId: 'w1', parentId: null, name: 'archived', order: 0 },
      empty: { workspaceId: 'w1', parentId: null, name: 'empty', order: 1 },
    },
    sessionMembers: { hiddenSession: { workspaceId: 'w1', groupId: 'archived' } },
  }
  const visible = []
  const fullTree = h.buildSessionTree(visible, true, {}, 'w1', {}, state)
  const tree = h.buildSessionTree(visible, true, {}, 'w1', {}, state)
  const filtered = h.hideFilteredSessionGroups(tree, fullTree, state, 'w1', ['hiddenSession'])
  assert.deepEqual(groupNames(filtered), ['empty'])
  // Showing archived sessions again makes the group's member visible and the
  // same group comes straight back.
  const restoredTree = h.buildSessionTree([{ id: 'hiddenSession', title: 'archived one' }], true, {}, 'w1', {}, state)
  assert.deepEqual(groupNames(restoredTree), ['archived', 'empty'])
  const restored = h.hideFilteredSessionGroups(restoredTree, restoredTree, state, 'w1', ['hiddenSession'])
  assert.deepEqual(groupNames(restored), ['archived', 'empty'])
  // With the group layer off the flat list is never touched.
  const flat = h.buildSessionTree(visible, false, {}, 'w1', {}, state)
  assert.equal(h.hideFilteredSessionGroups(flat, flat, state, 'w1', ['hiddenSession']), flat)
})

test('a hidden nested group hides its member-only ancestors but keeps visible sibling groups', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      outer: { workspaceId: 'w1', parentId: null, name: 'outer', order: 0 },
      gone: { workspaceId: 'w1', parentId: 'outer', name: 'gone', order: 0 },
      live: { workspaceId: 'w1', parentId: 'outer', name: 'live', order: 1 },
      lone: { workspaceId: 'w1', parentId: null, name: 'lone', order: 1 },
    },
    sessionMembers: {
      hiddenSession: { workspaceId: 'w1', groupId: 'gone' },
      visibleSession: { workspaceId: 'w1', groupId: 'live' },
      loneSession: { workspaceId: 'w1', groupId: 'lone' },
    },
  }
  const rows = [{ id: 'visibleSession', title: 'visible' }]
  const fullTree = h.buildSessionTree(rows, true, {}, 'w1', {}, state)
  const filtered = h.hideFilteredSessionGroups(fullTree, fullTree, state, 'w1', ['hiddenSession', 'visibleSession', 'loneSession'])
  assert.deepEqual(groupNames(filtered), ['outer'])
  assert.deepEqual(groupNames(filtered.groups[0]), ['live'])
  assert.deepEqual(filtered.groups[0].groups[0].sessions.map((s) => s.id), ['visibleSession'])

  const noVisible = h.buildSessionTree([], true, {}, 'w1', {}, state)
  assert.deepEqual(groupNames(h.hideFilteredSessionGroups(noVisible, noVisible, state, 'w1', ['hiddenSession', 'visibleSession', 'loneSession'])), [])
})

test('a declared empty nested group keeps its filtered parent visible', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: {
      outer: { workspaceId: 'w1', parentId: null, name: 'outer', order: 0 },
      gone: { workspaceId: 'w1', parentId: 'outer', name: 'gone', order: 0 },
      empty: { workspaceId: 'w1', parentId: 'outer', name: 'empty', order: 1 },
    },
    sessionMembers: { hiddenSession: { workspaceId: 'w1', groupId: 'gone' } },
  }
  const tree = h.buildSessionTree([], true, {}, 'w1', {}, state)
  const filtered = h.hideFilteredSessionGroups(tree, tree, state, 'w1', ['hiddenSession'])
  assert.deepEqual(groupNames(filtered), ['outer'])
  assert.deepEqual(groupNames(filtered.groups[0]), ['empty'])
})

test('a group whose rows are only behind the progressive limit is not hidden', () => {
  const h = loadHelpers()
  const state = {
    sessionGroups: { later: { workspaceId: 'w1', parentId: null, name: 'later', order: 0 } },
    sessionMembers: { later1: { workspaceId: 'w1', groupId: 'later' } },
  }
  const fullTree = h.buildSessionTree([{ id: 'later1', title: 'one' }], true, {}, 'w1', {}, state)
  const limitedTree = h.buildSessionTree([], true, {}, 'w1', {}, state)
  const filtered = h.hideFilteredSessionGroups(limitedTree, fullTree, state, 'w1', ['later1'])
  assert.deepEqual(groupNames(filtered), ['later'])
})

test('the rendered session tree folds filtered groups at its full pre-limit tree', () => {
  const text = clientText()
  assert.match(text, /const fullTree = buildSessionTree\(full, sessionSlash, sessFolders, id, sessionGroupOrderMap\)/)
  assert.match(text, /const limitedTree = buildSessionTree\(limited\.rows, sessionSlash, sessFolders, id, sessionGroupOrderMap\)/)
  assert.match(text, /renderSessionNode\(hideFilteredSessionGroups\(limitedTree, fullTree, getGroupState\(\), id, workspace\.sessionIds\), id, depth\)/)
})

test('v0.44.0: group-by-names off keeps every row flat (order is irrelevant)', () => {
  const h = loadHelpers()
  const rows = [{ id: '1', title: 'a/x' }, { id: '2', title: 'b/y' }]
  const flat = h.buildSessionTree(rows, false, {}, 'w1', { 'w1|': ['b', 'a'] })
  assert.deepEqual(flat.groups, [], 'no groups when the layer is off')
  assert.deepEqual(flat.sessions.map((s) => s.id), ['1', '2'], 'members stay in host order')
  assert.equal(flat.sessions[0].leaf, 'a/x', 'the whole title is the leaf')
})

test('v0.44.0: reorderIds keeps the insertSessionBefore anchor semantics', () => {
  const h = loadHelpers()
  assert.deepEqual(h.reorderIds(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b'])
  assert.deepEqual(h.reorderIds(['a', 'b', 'c'], 'a', undefined), ['b', 'c', 'a'], 'missing anchor appends')
  assert.deepEqual(h.reorderIds(['a', 'b', 'c'], 'b', 'zzz'), ['a', 'c', 'b'], 'unknown anchor appends')
  assert.deepEqual(h.reorderIds([], 'a', undefined), ['a'])
})

test('v0.47.0: session group drag wiring (three bands, draggable, cycle guard)', () => {
  const text = clientText()
  // The row is draggable now — before this version only sessions were.
  assert.match(text, /const sgroupDropEvents = \(workspaceId, path\) => \(\{\s*\n\s*draggable: !searching,/)
  // The drag arm is delayed one frame, like the workspace rows: Chromium
  // cancels a drag whose source element moves out from under the cursor.
  // The source carries the group ID; the display name is read from the store.
  assert.match(text, /beginDrag\(\{ kind: 'sgroup', source: \{ workspaceId, id: path, path, name: groupNameOf\(path\) \}, over: null \}\)/)
  // Edges reorder and the center nests, regardless of the last highlight.
  assert.match(text.slice(text.indexOf('const sgroupDropEvents =')), /const zone = rowZone\(event\)/)
  // A group can never be dropped inside itself or one of its own children —
  // the guard walks parentId links, not the name text.
  assert.match(text, /if \(parentPath === source\.id \|\| isGroupDescendant\(parentPath, source\.id\)\) \{\s*\n\s*clearOver\('sgroup', path\)/)
  assert.match(text, /if \(zone === 'into'\) commitSgroupPlace\(source, path, null, 'into'\)/)
  assert.match(text, /else commitSgroupPlace\(source, groupParent\(path\), path, zone\)/)
  // The resting-drag fallback exists for groups too (a drop that landed
  // without the drop event being dispatched still commits).
  assert.match(text, /if \(over\.kind !== 'sgroup' \|\| over\.workspaceId !== workspaceId\) return/)
  // A SESSION dropping on a group row keeps the old move-in behaviour.
  assert.match(text, /if \(dragMatches\('session'\)\) \{\s*\n\s*if \(!sessionSlash \|\| drag\.source\.workspaceId !== workspaceId \|\| zone === null\) return/)
})

test('v0.44.0: group rows carry the insertion slot class and its metric', () => {
  const text = clientText()
  // The component takes dropSlot and paints the same slot classes the
  // workspace rows do...
  assert.match(text, /function SessionGroupRow\(\{ name, depth, expanded, count, onToggle, onContextMenu, dropInto, dropSlot, dragEvents, custStyle, pulse, dataRowKey, t \}\)/)
  assert.match(text, /dropSlot === 'before' && 'bw-slot-above', dropSlot === 'after' && 'bw-slot-below'/)
  // ...and the drag-over path toggles those classes directly on the row DOM
  // (drop feedback no longer re-renders the tree through React state).
  assert.match(text, /const key = 'sg-' \+ over\.workspaceId \+ '\|' \+ over\.target\n        if \(over\.zone === 'before'\) return \{ key, classes: \['bw-slot-above'\] \}/)
  assert.match(text, /return \{ key, classes: \['bw-drop-into', 'bw-drop-into-strong'\] \}/)
  const css = read('src/client.styles.js')
  assert.match(css, /[.]bw-slot-above::before[{]content:/)
  assert.match(css, /[.]bw-slot-below::after[{]content:/)
  assert.doesNotMatch(css, /[.]bw-slot-(above|below)[{][^}]*padding/)
})

test('v0.47.0: committing a group move writes ids, never titles', () => {
  const text = clientText()
  const start = text.indexOf('const commitSgroupPlace = (source, parentId, anchorId, zone) => {')
  const end = text.indexOf('const commitSessionMoveInto =', start)
  assert.ok(start !== -1 && end > start, 'the sgroup commit sits before the session move-in')
  const body = text.slice(start, end)
  assert.doesNotMatch(body, /retitle|rename|title/, 'a group move never edits a session title')
  assert.match(body, /if \(isGroupDescendant\(parent, source\.id\)\) return/)
  assert.match(body, /placeGroup\(source\.id, parent, zone === 'after' \? 'after' : 'before', anchorId \|\| null\)/)
  // placeGroup sends one move + one sibling reorder in a single atomic mutate.
  assert.match(text, /const placeGroup = \(groupId, parentId, zone, targetId\) => \{/)
  assert.match(text, /\{ type: 'moveGroup', groupId, parentId: parentId \|\| null \}/)
  assert.match(text, /reorderGroupsOp\(kind, scope, parentId \|\| null, ids\)/)
})

test('v0.47.0: lifting a group out of its parent reaches the root and the workspace row', () => {
  const text = clientText()
  assert.match(text, /const sgroupCouldLeaveGroup = dragMatches\('sgroup'\) && sessionSlash && drag\.source && groupParent\(drag\.source\.id\) !== null/)
  assert.match(text, /const couldLeaveGroup = sessionCouldLeaveGroup \|\| sgroupCouldLeaveGroup/)
  assert.match(text, /couldLeaveGroup && 'bw-root-drop-out'/)
  assert.match(text, /commitSgroupPlace\(source, '', null, 'after'\)/)
  // The workspace row accepts the lift too, so dropping onto your own
  // workspace row is the same gesture as dropping on the tree background.
  assert.match(text, /if \(!sessionSlash \|\| drag\.source\.workspaceId !== workspace\.workspaceId \|\| !groupParent\(drag\.source\.id\)\) return/)
})

test('v0.44.0: the store persists a second, separate order bag for session groups', () => {
  const text = clientText()
  // init bakes the default so a fresh install never reads undefined...
  assert.match(text, /sessionGroupOrder: \{\}/)
  // ...and the action tolerates a snapshot that predates the key (hydration
  // replaces the whole state object — see the store's own comment).
  assert.match(text, /setSessionGroupOrder: \(d, parentKey, names\) => \{\s*\n\s*if \(!d\.sessionGroupOrder \|\| typeof d\.sessionGroupOrder !== 'object'\) d\.sessionGroupOrder = \{\}/)
  // The bag is separate from folderOrder on purpose: same shape, different
  // key namespace, so a workspace level can never overwrite a session level.
  assert.match(text, /folderOrder: \{\}, sessionGroupOrder: \{\}/)
  // Selector read falls back to the frozen empty bag when the key is absent.
  assert.match(text, /useStore\(s => s\.sessionGroupOrder\) \|\| EMPTY_FOLDERS/)
})

test('v0.47.0: multi-select files several sessions into one group', () => {
  const text = clientText()
  // Selection is a gesture, not a preference: component state, never the store.
  assert.match(text, /const \[selection, setSelection\] = React\.useState\(null\)/)
  assert.match(text, /const toggleSelected = \(workspaceId, sessionId\) => setSelection\(/)
  // The batch branch ensures one target group and assigns every picked id in
  // ONE atomic mutate — no per-row title rewrite.
  assert.match(text, /if \(target\.kind === 'batch'\) \{/)
  assert.match(text, /const groupId = await ensureGroupPath\('session', target\.workspaceId, path\)/)
  assert.match(text, /const ops = ids\.map\(\(sessionId\) => \(\{ type: 'assignSession', sessionId, workspaceId: target\.workspaceId, groupId \}\)\)/)
  assert.match(text, /await commitGroupOps\(ops\)/)
  const batchAt = text.indexOf("if (target.kind === 'batch') {")
  const ensureAt = text.indexOf("const groupId = await ensureGroupPath('session', target.workspaceId, path)")
  assert.ok(batchAt !== -1 && ensureAt !== -1 && batchAt < ensureAt, 'the batch branch owns its own target resolution')
  assert.doesNotMatch(text.slice(batchAt, ensureAt + 400), /renameByUser|retitleGroupMember|safeLeaf/)
  // The row asks for selection instead of navigating while a pick is open.
  assert.match(text, /if \(selecting && typeof onSelectToggle === 'function'\) \{ onSelectToggle\(node\.id\); return \}/)
  // Dragging one selected row carries the whole bag.
  assert.match(text, /const batchIds = isSelected\(workspaceId, session\.id\) \? liveSelectionIdsOf\(\) : \[\]/)
  assert.match(text, /const batchIds = Array\.isArray\(source\.batchIds\) && source\.batchIds\.length > 1 \? source\.batchIds : null/)
  // The batch bar only exists while something is picked, and clears after.
  assert.match(text, /className: 'bw-batch-bar', role: 'region', 'aria-label': t\('batch\.title'\)/)
  assert.match(text, /setSelection\(null\)/)
  // The DOM contract of the provider-icon plugin survives selection: the row
  // token and the title classes are untouched by the new props.
  assert.match(text, /cls\('bw-row', 'bw-session-row', 'bw-sessionRow'/)
  assert.match(text, /'bw-row-label _title bw-title'/)
})

test('v0.44.0: the five batch strings exist in all 21 dictionaries', () => {
  const text = clientText()
  const KEYS = ['batch.select', 'batch.deselect', 'batch.title', 'batch.count', 'batch.clear']
  const keyLines = (segment) => [...segment.matchAll(/^ +'([^']+)': (?!\{)/gm)].map((m) => m[1]).sort()
  const zh = text.slice(text.indexOf('const zh = {'), text.indexOf('const en = {'))
  const en = text.slice(text.indexOf('const en = {'), text.indexOf('const LOCALES = {'))
  const zhKeys = keyLines(zh)
  for (const key of KEYS) {
    assert.ok(zhKeys.includes(key), 'zh has ' + key)
    assert.ok(keyLines(en).includes(key), 'en has ' + key)
  }
  // Every shipped locale mirrors the zh key set exactly (a missing key falls
  // back to English silently, which is the half-translated panel we refuse).
  const localesSegment = text.slice(text.indexOf('const LOCALES = {'), text.indexOf('/* ============================= helpers'))
  const blocks = localesSegment.split(/\/\* locale: /).slice(1)
  assert.equal(blocks.length, 19, '19 shipped locales beyond zh/en')
  for (const block of blocks) {
    const tag = block.slice(0, block.indexOf(' ')).trim()
    const body = block.slice(block.indexOf('{'))
    assert.deepEqual(keyLines(body), zhKeys, 'dictionary ' + tag + ' matches zh')
  }
  // The batch count uses the same {n} placeholder convention as the rest.
  assert.match(zh, /'batch\.count': '已选 \{n\} 个会话'/)
  assert.match(en, /'batch\.count': '\{n\} selected'/)
})

test('v0.44.0: menu + shared context menu can enter and leave a selection', () => {
  const text = clientText()
  assert.match(text, /const selectItem = \{\s*\n\s*id: sessionSelected \? 'deselect' : 'select',/)
  assert.match(text, /const sessionSelected = !!payload && selection !== null && selection\.ids\.indexOf\(payload\.id\) !== -1/)
  assert.match(text, /if \(id === 'select' \|\| id === 'deselect'\) \{/)
  // The official shared context menu (host-provided) gets the same entry
  // through the menu bridge.
  assert.match(text, /selectedIn: \(sessionId\) => selection !== null && selection\.ids\.indexOf\(sessionId\) !== -1/)
  assert.match(text, /toggleSelect: \(sessionId\) => \{/)
  assert.match(text, /id: 'bw-select'/)
})

test('v0.44.0: a batch pick answers in the flat view too (selection scope is not the drag scope)', () => {
  const text = clientText()
  // The drag scope and the selection scope are two different questions: the
  // flat list renders rows with NO workspaceId (they are not reorder sources),
  // yet a pick there must still show its checkbox and answer the click.
  assert.match(text, /const renderSessionRow = \(session, depth, workspaceId, selectScopeId\) => \{/)
  assert.match(text, /const scope = selectScopeId === undefined \? workspaceId : selectScopeId/)
  assert.match(text, /selecting: scope != null && selection !== null && selection\.workspaceId === scope,/)
  assert.match(text, /selected: scope != null && isSelected\(scope, session\.id\),/)
  assert.match(text, /onSelectToggle: scope == null \? undefined : \(id\) => toggleSelected\(scope, id\),/)
  // Workspace-owned idle rows keep their leading title cell; globally
  // ungrouped rows still collapse an empty seat.
  assert.match(text, /const \{ spacer: leadingSpacer, hasLeading, hideIfEmpty: hideEmptyLeading \} = leadingSeatLayout\(reserveLeading, leadingMarker, selecting\)/)
  assert.match(text, /reserveLeading: workspaceId !== undefined,/)
  assert.match(text, /renderSessionNode\(group, workspaceId, groupDepth\)\)/)
  // The flat view resolves the owning workspace once and hands it over; the
  // drag scope stays undefined so those rows never become reorder sources.
  assert.match(text, /const ownerIndex = new Map\(\)/)
  assert.match(text, /if \(!ownerIndex\.has\(id\)\) ownerIndex\.set\(id, workspace\.workspaceId\)/)
  assert.match(text, /renderSessionRow\(\{ \.\.\.s, leaf: s\.title \}, 0, undefined, ownerIndex\.get\(s\.id\)\)/)
  // Ungrouped rows have no workspace at all — a session group is a title prefix
  // INSIDE a workspace tree, so there is nothing there to file them into.
  assert.match(text, /for \(const s of visible\) rows\.push\(renderSessionRow\(s, 0\)\)/)
})

test('official status priority: pending work keeps its running and unread companions', () => {
  const h = loadHelpers()
  const t = (key) => key
  const pending = h.sessionStatusesOf({ pending: 'approval', subagents: 2, completed: true, failed: true, running: true }, t)
  assert.deepEqual(pending.map((s) => s.state), ['warning', 'ongoing', 'error'])
  assert.equal(pending[0].label, 'status.waitingApproval')
  assert.equal(pending[0].trailingLabel, 'status.compact.approval')
  assert.equal(pending[1].label, 'status.subagentsRunning.other')
  assert.equal(pending[2].label, 'status.failed')
  assert.equal(h.sessionStatusesOf({ pending: 'plan-review' }, t)[0].trailingLabel, 'status.compact.planReview')
  assert.equal(h.sessionStatusesOf({ pending: 'question' }, t)[0].trailingLabel, 'status.compact.answer')
  assert.deepEqual(h.sessionStatusesOf({ running: true, subagents: 1 }, t), [
    { state: 'ongoing', label: 'status.running' },
    { state: 'ongoing', label: 'status.subagentsRunning.one' },
  ])
  assert.deepEqual(h.sessionStatusesOf({ running: true, completed: true }, t), [
    { state: 'ongoing', label: 'status.running' },
    { state: 'done', label: 'status.unread' },
  ])
  assert.deepEqual(h.sessionStatusesOf({ subagents: 2, completed: true, failed: true }, t), [
    { state: 'ongoing', label: 'status.subagentsRunning.other' },
    { state: 'error', label: 'status.failed' },
  ])
  assert.deepEqual(h.sessionStatusesOf({ subagents: 1 }, t), [{ state: 'ongoing', label: 'status.subagentsRunning.one' }])
  assert.deepEqual(h.sessionStatusesOf({ completed: true, failed: true }, t), [{ state: 'error', label: 'status.failed' }])
  assert.deepEqual(h.sessionStatusesOf({ completed: true }, t), [{ state: 'done', label: 'status.unread' }])
  assert.deepEqual(h.sessionStatusesOf({}, t), [{ state: 'idle', label: 'status.idle' }])
  assert.deepEqual(h.sessionStatusesOf(null, t), [])
  // relayStateOf runs on every render without a translator; the default
  // identity keeps that path from throwing and still filters ongoing work.
  assert.deepEqual(h.sessionStatusesOf({}), [{ state: 'idle', label: 'status.idle' }])
  assert.equal(h.relayStateOf({ running: true }), null)
  assert.equal(h.relayStateOf({ completed: true }), 'done')
  assert.equal(h.relayStateOf({ completed: true, failed: true }), 'error')
  assert.deepEqual(h.primaryStatusOf([]), null)
})

test('session directory reads the live projection, then the cached one, then cwd', () => {
  const h = loadHelpers()
  const list = {
    projectionsBySession: { live: { values: { workingDirectory: '/live' } }, empty: { values: { workingDirectory: '' } } },
    byId: {
      live: { projectionValues: { workingDirectory: '/cached' }, cwd: '/cwd' },
      empty: { projectionValues: { workingDirectory: '/cached' }, cwd: '/cwd' },
      cached: { projectionValues: { workingDirectory: '/cached' }, cwd: '/cwd' },
      cwd: { cwd: '/cwd' },
      bare: {},
    },
  }
  assert.equal(h.sessionDirectoryOf(list, 'live'), '/live')
  assert.equal(h.sessionDirectoryOf(list, 'empty'), '/cached')
  assert.equal(h.sessionDirectoryOf(list, 'cached'), '/cached')
  assert.equal(h.sessionDirectoryOf(list, 'cwd'), '/cwd')
  assert.equal(h.sessionDirectoryOf(list, 'bare'), undefined)
  assert.equal(h.sessionDirectoryOf(list, 'missing'), undefined)
  assert.equal(h.sessionDirectoryOf(null, 'live'), undefined)
})

test('buildTree workspace rows retain defaultEnvironmentId for the environment snapshot join', () => {
  const h = loadHelpers()
  const tree = h.buildTree([{ workspaceId: 'ws-alpha', title: 'Alpha', path: '/projects/alpha', defaultEnvironmentId: 'env-alpha', createdAt: 'then', sessionIds: [] }], 'slash', [], {}, { workspaceGroups: {}, workspaceMembers: {} })
  assert.equal(tree.workspaces.length, 1)
  assert.equal(tree.workspaces[0].workspaceId, 'ws-alpha')
  assert.equal(tree.workspaces[0].defaultEnvironmentId, 'env-alpha')
  assert.equal(tree.workspaces[0].path, '/projects/alpha')
})

test('hover paths abbreviate a POSIX home and leave Windows paths intact', () => {
  const h = loadHelpers()
  assert.equal(h.homePathOf('/Users/u', '/Users/u'), '~')
  assert.equal(h.homePathOf('/Users/u/', '/Users/u/'), '~')
  assert.equal(h.homePathOf('/Users/u/project', '/Users/u'), '~/project')
  assert.equal(h.homePathOf('/Users/u/project/', '/Users/u'), '~/project/')
  assert.equal(h.homePathOf('/Users/u2/a', '/Users/u'), '/Users/u2/a')
  assert.equal(h.homePathOf('/Users/u/a', undefined), '/Users/u/a')
  assert.equal(h.homePathOf('/Users/u/a', '/'), '/Users/u/a')
  assert.equal(h.homePathOf('C:\\Users\\u\\a', 'C:\\Users\\u'), 'C:\\Users\\u\\a')
})

test('workspace picker search is fuzzy on the title and substring on the path', () => {
  const h = loadHelpers()
  assert.equal(h.pickerMatches('bw', { title: 'Better Workspace', path: '/tmp' }), true)
  assert.equal(h.pickerMatches('better ws', { title: 'Better Workspace', path: '/tmp' }), true)
  assert.equal(h.pickerMatches('wb', { title: 'Better Workspace', path: '/tmp' }), false)
  assert.equal(h.pickerMatches('workspace', { title: 'Better Workspace', path: '/tmp' }), true)
  assert.equal(h.pickerMatches('users', { title: 'Better Workspace', path: '/Users/kanna' }), true)
  assert.equal(h.pickerMatches('zzz', { title: 'Better Workspace', path: '/Users/kanna' }), false)
  assert.equal(h.pickerMatches('', { title: 'mine', path: '/tmp' }), true)
  // Saved environments supply every directory of a workspace; search covers
  // each folder, not only the default environment main directory.
  const workspace = { title: 'Better Workspace', path: '/Users/kanna/main', defaultEnvironmentId: 'env:1' }
  const environments = [{ environmentId: 'env:1', resources: [
    { kind: 'dir', path: '/Users/kanna/main' },
    { kind: 'dir', path: '/Users/kanna/extra-notes' },
  ] }]
  assert.equal(h.pickerMatches('extra-notes', workspace, environments), true)
  assert.equal(h.pickerMatches('kanna/mai', workspace, environments), true)
  assert.equal(h.pickerMatches('nowhere', workspace, environments), false)
  assert.equal(h.pickerMatches('better ws', workspace, environments), true)
  // A workspace bound to another environment never borrows its folders.
  assert.equal(h.pickerMatches('extra-notes', workspace, [{ environmentId: 'env:2', resources: [{ kind: 'dir', path: '/Users/kanna/extra-notes' }] }]), false)
})
