// Smoke tests: pure helper/file-level, no Cordis runtime, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  normalizeWorkspacePath, parentWorkspaceIdOf, resolveEffectivePreset, installWorkspacePresetInheritance,
  collectLegacyPresetCandidates, importLegacyWorkspacePresets,
} from '../src/workspace-presets.js'
import { openPresetStore, presetStoreFile, normalizePresetStore } from '../src/preset-store.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
// The client half is one entry plus official package-local chunks. Source
// assertions keep reading the whole shipped text; chunks come FIRST so the
// dictionary slices (zh -> en -> LOCALES -> helpers) stay contiguous.
const CLIENT_CHUNKS = ['src/client.locales.js', 'src/client.styles.js']
const clientText = () => [...CLIENT_CHUNKS.map(read), read('src/client.js')].join('\n')

test('package.json declares a dual-face dsh web plugin', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, 'dsh-better-workspace')
  assert.equal(pkg.main, 'src/index.js')
  assert.equal(pkg.exports['./client'], './src/client.js')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.files.includes('src/client.js'), 'client entry must ship')
  for (const chunk of CLIENT_CHUNKS) {
    assert.ok(pkg.files.includes(chunk), chunk + ' must ship')
    assert.equal(pkg.exports['./' + chunk.split('/').pop()], undefined, 'a chunk is not a package subpath')
  }
  assert.ok(pkg.files.includes('src/index.js'), 'host entry must ship')
})

test('package.json declares the dsh peer the dual-generation compatibility gate reads', () => {
  // app-boot's plugin-compatibility check compares the plugin's dsh range with
  // prereleases participating. v0.50.0 supports BOTH live host lines from one
  // code path (0.2.2-rc.x desktop / 0.3.0-rc.1 web), so the floor stays at the
  // older line: dsh >= 0.2.2-rc.1. No upper bound — a bound would disable the
  // plugin on the next line before any real break was observed.
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.peerDependencies['@deepseek-ai/dsh'], '>=0.2.2-rc.1')
  assert.doesNotMatch(pkg.peerDependencies['@deepseek-ai/dsh'], /</, 'the dsh peer stays open-ended')
  // Still OPTIONAL: autoInstallPeers resolves the range against the registry,
  // and published dsh versions are prereleases that a plain range excludes
  // (ERR_PNPM_NO_MATCHING_VERSION) unless the peer is optional.
  assert.equal(pkg.peerDependenciesMeta?.['@deepseek-ai/dsh']?.optional, true)
  assert.equal(pkg.peerDependenciesMeta?.['@deepseek-ai/dsh-settings'], undefined, 'the removed settings peer stays gone')
  // zod is a direct dependency: hoisted nodeLinker + autoInstallPeers=false can lift zod@3
  // from other plugins to the profile root; a peer dependency would bind to that zod@3
  // and fail version diagnostics, while a direct dependency isolates zod@4 locally.
  assert.equal(pkg.dependencies && pkg.dependencies.zod, '^4.4.3', 'zod must be a direct dependency')
  assert.equal(pkg.peerDependencies.zod, undefined, 'zod must not be a peer dependency')
  assert.equal(pkg.peerDependenciesMeta && pkg.peerDependenciesMeta.zod, undefined, 'zod must not be an optional peer')
  assert.deepEqual(Object.keys(pkg.peerDependenciesMeta || {}), ['@deepseek-ai/dsh'])
})

test('dsh.plugin.json version matches package.json', () => {
  const pkg = JSON.parse(read('package.json'))
  const manifest = JSON.parse(read('dsh.plugin.json'))
  assert.equal(manifest.id, 'dsh-external/dsh-better-workspace')
  assert.equal(manifest.version, pkg.version)
  assert.equal(manifest.main, './src/index.js')
  assert.equal(manifest.engines.dsh, '>=0.2.2-rc.1')
})

test('cordis.patch.yml inserts exactly one plugin row', () => {
  const text = read('cordis.patch.yml')
  assert.match(text, /^- insert:/m)
  assert.match(text, /id: better-workspace/)
  assert.match(text, /name: 'dsh-better-workspace'/)
  const insertRows = text.match(/name: 'dsh-better-workspace'/g) || []
  assert.equal(insertRows.length, 2) // comment example + real row
})

test('package.json declares the dsh engine floor (plugin market requirement)', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.engines.node, '>=24.9.0')
  assert.equal(pkg.engines.dsh, '>=0.2.2-rc.1')
})

test('client half is a __ModuleLoader__ bundle with baseline requires only', () => {
  const text = clientText()
  assert.match(text, /window\.__ModuleLoader__\.load\(/)
  assert.match(text, /id: 'dsh-better-workspace'/)
  const requires = [...text.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1])
  const baseline = new Set([
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client',
    '@deepseek-ai/cordis',
    '@deepseek-ai/dsh-client-store',
    '@deepseek-ai/dsh-client-ui-slots',
    '@deepseek-ai/dsh-client-ui-primitives',
  ])
  for (const specifier of requires) {
    assert.ok(baseline.has(specifier), 'non-baseline require: ' + specifier)
  }
  assert.ok(requires.length > 0, 'expected at least one require')
})

test('client half loads dictionaries and styles as official package-local chunks', () => {
  const entry = read('src/client.js')
  // The entry keeps the one __ModuleLoader__.load; each face is fetched on
  // demand and degrades locally when the request fails.
  assert.match(entry, /localeTables = await require\.async\('\.\/client\.locales\.js'\)/)
  assert.match(entry, /await require\.async\('\.\/client\.styles\.js'\)/)
  assert.match(entry, /if \(localeTables && ctx\.locale && typeof ctx\.locale\.register === 'function'\)/)
  assert.match(entry, /let CSS_TEXT = ''/)
  assert.doesNotMatch(entry, /const zh = \{/, 'the dictionaries moved to client.locales.js')
  assert.doesNotMatch(entry, /const CSS_TEXT = \[/, 'the stylesheet moved to client.styles.js')
  for (const chunk of CLIENT_CHUNKS) {
    const text = read(chunk)
    const file = chunk.split('/').pop()
    assert.match(text, /window\.__ModuleLoader__\.load\(\{/)
    assert.match(text, /id: 'dsh-better-workspace'/)
    assert.match(text, new RegExp("chunk: '" + file.replace('.', '\\.') + "'"))
    assert.match(text, /factory: \(\) => \{/)
    // A chunk factory has no require parameter and no package subpath; it may
    // only hand values back to the entry.
    assert.doesNotMatch(text, /require\(/)
    assert.doesNotMatch(text, /(^|\n)\s*import\s/)
    assert.doesNotMatch(text, /(^|\n)\s*export\s/)
  }
  assert.match(read('src/client.locales.js'), /return \{ zh, en, LOCALES \}/)
  assert.match(read('src/client.styles.js'), /return \{ CSS_TEXT \}/)
})

test('client half registers the expected seats (v0.12.1)', () => {
  const text = clientText()
  assert.match(text, /slots\.inject\('sidebar\.workspaces'/)
  assert.match(text, /priority: -1/, 'browser shadowing needs the lowest rank')
  // NO children declaration, ever (the v0.12.0 regression): a child-hole
  // declaration is EXCLUSIVE and the shipped browser entry keeps owning
  // 'sidebar.workspaces.directoryFlow' even after losing the render race —
  // re-declaring throws and silently unregisters this whole seat.
  assert.doesNotMatch(text, /children:\s*\{[^}]*directoryFlow/,
    'a children declaration for the directory-flow hole must never return')
  // v0.16.0: NEITHER directory-flow hole is occupied. Shadowing the sidebar
  // seat forfeits the child-hole render authorization for good (ui-renderer:
  // "not declared by this entry's children"), so the shipped occupant — the OS
  // chooser driver on native, the 1052-line in-app browser on browse — stays
  // with the official owners instead of a second-hand copy.
  assert.doesNotMatch(text, /slots\.inject\('sidebar\.workspaces\.directoryFlow'/,
    'the sidebar hole must stay official (v0.16.0)')
  assert.doesNotMatch(text, /slots\.inject\('conversation\.hero\.workspace\.directoryFlow'/,
    'the hero hole must stay official')
  // Only the bundle-config seat exists since v0.39.0.
  assert.doesNotMatch(text, /settings\.plugin\.item/, 'the legacy settings-list seat must stay gone')
  assert.match(text, /slots\.inject\('plugins\.bundle\.config',[\s\S]*?key: 'dsh-better-workspace',/)
  assert.match(text, /props\.view === 'page'/)
})

test('hero picker: the sidebar tree shadows the shipped flat picker (v0.22.0)', () => {
  const text = clientText()
  // Same shadowing rule as the sidebar seat: lowest rank renders, and the
  // shipped entry keeps its registration (and its child-hole declaration).
  assert.match(text, /slots\.inject\('conversation\.hero\.workspace', enhanced\(/)
  assert.match(text, /name: 'conversation\.hero\.workspace',\s*\n\s*priority: -1,/)
  // Still NO children declaration for the hero flow hole, and no injection
  // into the hole itself: the shipped occupant component is rendered from the
  // slot ledger (component + its own injected face) instead.
  assert.doesNotMatch(text, /'conversation\.hero\.workspace\.directoryFlow':\s*\{/)
  assert.match(text, /slots\.entries\(HERO_FLOW_HOLE\)/)
  assert.match(text, /function HeroWorkspacePicker\(props\)/)
  const hero = text.slice(text.indexOf('function HeroWorkspacePicker('), text.indexOf('function BetterBrowser('))
  // alpha.3 anchors a portal Menu on the owner's chip element only
  // (anchorRef); the old rect predicate was dropped from the contract.
  assert.match(hero, /anchorRef,/)
  // Dual host lines: 0.3.x positions from anchorRef, 0.2.2-rc.x still reads the
  // rect predicate (each host ignores the prop it does not know).
  assert.match(hero, /getAnchorRect: \(\) => \(anchorRef && anchorRef\.current \? anchorRef\.current\.getBoundingClientRect\(\) : null\)/,
    '0.2.2-rc.x still positions the picker from the rect predicate')
  assert.match(text, /function PickerRow\(/)
  // The tree reads the SAME view-store selectors the sidebar reads, so a view
  // option changed on either surface moves both.
  assert.match(text, /workspaceGroupModeOf\(state && state\.workspaceGroupMode, state && state\.workspaceTitleSlash\)/)
  // v0.47.0: explicit groups keep one row each; the picker must not merge
  // a parent away (that hid its rename/delete/move entry points).
  assert.doesNotMatch(hero, /compressTree|materializeChain/)
  assert.match(hero, /buildTree\(items, groupMode, wsFolders, pickerFolderOrder, groups\)/)
  // Rows are the primitives' keyboard currency, and a host without that Menu
  // keeps the shipped picker instead of being left with no popover.
  assert.match(text, /role: 'menuitem'/)
  assert.match(text, /if \(typeof ui\.Menu === 'function'\) \{\s*\n\s*const heroInjected/)
  // Search filters the same tree on both host lines; the plugin's own empty
  // state covers hosts whose Menu only measures `items`, which stay empty
  // because the rows ride as children.
  assert.match(hero, /const searchEmptyNode = showSearch && rows\.length === 0/)
  assert.match(hero, /placeholder: officialLabel\(ot, 'picker\.search', undefined, t\('picker\.search'\)\)/)
  assert.match(hero, /\.\.\.\(nativeSearch \? \{\s*\n\s*search: \{/)
})

test('customize dialog seeds the draft by row identity, not the rebuilt initial (v0.22.0)', () => {
  const text = clientText()
  assert.match(text, /function CustomizeDialog\(\{ open, seedKey, initial, defaults, kind, onChange, onReset, onClose, t \}\)/)
  assert.match(text, /seedKey: customize \? customize\.entryKey : undefined,/)
  assert.match(text, /\}, \[open, seedKey\]\)/)
  // A running Session re-renders the browser every few seconds; keying the
  // seed on the rebuilt initial object threw the operator's picks away.
  assert.doesNotMatch(text, /\}, \[open, initial\]\)/,
    'the rebuilt initial object must never re-seed the draft')
})

test('client plugin exports the cordis plugin triple', () => {
  const text = clientText()
  assert.match(text, /name: 'dsh-better-workspace'/)
  // rc.1 has no settingsScope and no settings.register: only
  // rc.1-guaranteed services stay in the hard inject; the settings face is
  // acquired softly through configForms inside apply.
  assert.match(text, /inject: \['slots', 'sessions', 'workspaces', 'locale', 'uiWorkspace'\]/)
  assert.match(text, /ctx\.inject\(\['configForms'\]/)
  assert.doesNotMatch(text, /settingsScope|settings\.register/)
  assert.match(text, /async function apply\(ctx\)/)
})

test('client half stays plain JavaScript (no import/JSX/TS syntax)', () => {
  const text = clientText()
  assert.doesNotMatch(text, /(^|\n)\s*import\s/)
  assert.doesNotMatch(text, /(^|\n)\s*export\s/)
  assert.doesNotMatch(text, /=> </, 'JSX arrow syntax is forbidden')
  assert.doesNotMatch(text, /:\s*(string|number|boolean)\b/, 'TypeScript annotations are forbidden')
  // Compiles as a function body (never executed — window is absent in Node).
  new Function(text)
})

/**
 * Extract the pure title-splitting helpers from the client bundle and run
 * them for real. Everything between splitPlainSegs and normPath is plain,
 * dependency-free JavaScript, so evaluating the slice in one Function scope
 * executes exactly what ships.
 */
const loadTitleSegs = () => {
  const text = clientText()
  const start = text.indexOf('const splitPlainSegs = (text) => {')
  const end = text.indexOf('const normPath =')
  assert.ok(start !== -1 && end !== -1 && start < end, 'splitting helpers not found')
  const scope = new Function(text.slice(start, end) + '\nreturn { splitTitleSegs }')
  return scope()
}

test('splitTitleSegs: paired quotes verbatim, lone quotes are plain text', () => {
  const { splitTitleSegs } = loadTitleSegs()
  // Unquoted slashes split (deliberate user grouping).
  assert.deepEqual(splitTitleSegs('插件开发/更好的左侧边栏'), ['插件开发', '更好的左侧边栏'])
  // Paired quotes: one verbatim leaf including the quote characters.
  assert.deepEqual(splitTitleSegs('“插件开发/更好的左侧边栏”'), ['“插件开发/更好的左侧边栏”'])
  assert.deepEqual(splitTitleSegs('"a/b" and c/d'), ['"a/b"', 'and c', 'd'])
  // A lone opener (no matching closer) is an ORDINARY character — 0.9.1
  // swallowed the rest of the title instead.
  assert.deepEqual(splitTitleSegs('插件开发/"abc'), ['插件开发', '"abc'])
  assert.deepEqual(splitTitleSegs('say “hello'), ['say “hello'])
  // A closer without an opener never started a span.
  assert.deepEqual(splitTitleSegs('a/b”c'), ['a', 'b”c'])
  // URL tail stays opaque from the first :// onward.
  assert.deepEqual(splitTitleSegs('see https://x.dev/a/b'), ['see https://x.dev/a/b'])
  // v0.37.2 (issue #17): a title quoting an absolute path is ONE row. The
  // host auto-title echoes the first message, and "/Users/x/y" used to shred
  // into one fake folder per segment.
  assert.deepEqual(splitTitleSegs('读一下 /Users/mars/jobs/zgci.ac.cn/PhotoStory/docs/deploy.md ，按这里配置'),
    ['读一下 /Users/mars/jobs/zgci.ac.cn/PhotoStory/docs/deploy.md ，按这里配置'])
  assert.deepEqual(splitTitleSegs('看看 /etc/passwd 权限'), ['看看 /etc/passwd 权限'])
  assert.deepEqual(splitTitleSegs('/Users/mars/a.md'), ['/Users/mars/a.md'])
  assert.deepEqual(splitTitleSegs('C:/Users/mars/a.md'), ['C:/Users/mars/a.md'])
  // v0.39.2 (issue #19): ~ paths, ./ and ../ paths are prose too, and a
  // paired quote that carries no slash must not become its own node.
  assert.deepEqual(splitTitleSegs('读取 ~/.dsh/读取凭证文件前三行'), ['读取 ~/.dsh/读取凭证文件前三行'])
  assert.deepEqual(splitTitleSegs('~/.dsh'), ['~/.dsh'])
  assert.deepEqual(splitTitleSegs('./a/b'), ['./a/b'])
  assert.deepEqual(splitTitleSegs('../a/b'), ['../a/b'])
  assert.deepEqual(splitTitleSegs('目标显示"受阻"的含义'), ['目标显示"受阻"的含义'])
  assert.deepEqual(splitTitleSegs('web/"受阻"'), ['web', '"受阻"'])
  // An opaque source (host provenance says this is an auto title) never splits.
  assert.deepEqual(splitTitleSegs('A/B', false), ['A/B'])
  // Deliberate name groups and relative pairs still split.
  assert.deepEqual(splitTitleSegs('web/前端/登录页'), ['web', '前端', '登录页'])
  assert.deepEqual(splitTitleSegs('a/b'), ['a', 'b'])
  // A quoted path stays opaque; a real prefix outside the quotes still
  // groups (the drag-into-group path quotes the leaf before prefixing).
  assert.deepEqual(splitTitleSegs('web/“读一下 /Users/mars/a.md”'), ['web', '“读一下 /Users/mars/a.md”'])
})

test('v0.47.0: provenance only gates the one-shot migration (issue #19)', () => {
  const text = clientText()
  assert.match(text, /const TITLE_SOURCE_KEY = 'betterWorkspace\/titleSource'/)
  assert.match(text, /const titleSourceOf = \(summary\) => \{/)
  // v0.47.0: membership is explicit, so an automatic title must never hide a
  // grouping action. Provenance survives only as the migration filter.
  assert.doesNotMatch(text, /groupsAllowedFor/, 'the live provenance gate is gone')
  assert.match(text, /if \(titleSourceOf\(summary\) !== 'user'\) continue/,
    'only a host-recorded user title may be migrated')
  // Titles are labels now: the session tree never splits one into groups.
  const treeStart = text.indexOf('function buildSessionTree(')
  const treeEnd = text.indexOf('function reorderIds', treeStart)
  assert.ok(treeStart !== -1 && treeEnd > treeStart)
  assert.doesNotMatch(text.slice(treeStart, treeEnd), /splitTitleSegs|sessionGroupParentPath|sessionGroupLeafName/,
    'the live tree no longer parses title text')
  // A title is only parsed once, by the one-shot migration planner.
  const planAt = text.indexOf('const legacyGroupPlan = (')
  assert.ok(planAt !== -1, 'the migration planner exists')
  assert.ok(text.indexOf('splitTitleSegs(member.title', planAt) !== -1
    || text.indexOf('splitTitleSegs(row.title', planAt) !== -1,
  'the migration planner is the only title parser')
  // Regression: the disk-parent map carries a key for EVERY workspace (its
  // value is undefined at the root), so a `has()` test found zero roots and
  // migrated only declared groups, silently dropping every title prefix.
  assert.match(text, /const roots = storedItems\.filter\(\(workspace\) => diskParentMap\.get\(workspace\.workspaceId\) === undefined\)/,
    'root workspaces are the ones whose disk parent VALUE is undefined')
  assert.doesNotMatch(text, /!diskParentMap\.has\(/, 'the map is keyed for every workspace, so has() never means root')
  // The old text heuristic wrote a synthetic “…” title and pinned the host
  // name for 20 seconds. It is gone: a user rename reaches the host, whose
  // session/title source becomes 'user' (and becomes migratable on the next
  // list tick).
  assert.doesNotMatch(text, /blankSeenRef|humanTouchedRef|TITLE_STABLE_MS|stableTick|quote-on-land/)
  assert.doesNotMatch(text, /renameSession\([^)]*[“”]/)
  assert.match(text, /const renameByUser = \(sessionId, title\) => \{/)
  assert.equal((text.match(/renameByUser\(/g) || []).length, 1, 'only the official rename dialog still renames')

  // The pure reader still reports the host's provenance verbatim.
  const start = text.indexOf('const TITLE_SOURCE_KEY')
  const end = text.indexOf('const splitPlainSegs')
  assert.ok(start !== -1 && end > start, 'provenance helpers stay self-contained')
  const { titleSourceOf } = new Function(text.slice(start, end) + '\nreturn { titleSourceOf }')()
  const row = (source) => ({ projectionValues: { 'betterWorkspace/titleSource': source } })
  assert.equal(titleSourceOf(row('user')), 'user')
  assert.equal(titleSourceOf(row('fallback')), 'fallback')
  assert.equal(titleSourceOf(row('provider')), 'provider')
  assert.equal(titleSourceOf(row(null)), null)
  assert.equal(titleSourceOf({}), undefined, 'a missing projection reads as undefined')
  assert.equal(titleSourceOf({ projectionValues: null }), undefined)
})

test('v0.39.2: title provenance projection folds session/title source.kind', async () => {
  const { TITLE_SOURCE_KEY, titleSourceProjection } = await import('../src/title-source.js')
  const { z } = await import('zod')
  const definition = titleSourceProjection(z)
  assert.equal(definition.key, TITLE_SOURCE_KEY)
  assert.equal(definition.stateVersion, 1)
  assert.equal(definition.init(), null)
  assert.equal(definition.apply(null, { type: 'session/title', data: { source: { kind: 'fallback' } } }), 'fallback')
  assert.equal(definition.apply('fallback', { type: 'message' }), 'fallback', 'unrelated events keep the reference/value')
  assert.equal(definition.apply('user', { type: 'session/title', data: {} }), 'user', 'a malformed title event does not clear provenance')
  assert.equal(definition.apply(null, { type: 'session/title', data: { source: { kind: 'provider' } } }), 'provider')
  assert.equal(definition.wire.viewSchema.safeParse('user').success, true)
  assert.equal(definition.wire.viewSchema.safeParse(7).success, false)
})

test('alpha.3: the official context menu owns session/workspace rows (v0.38.0)', () => {
  const text = clientText()
  const pkg = JSON.parse(read('package.json'))
  const inject = pkg.dsh.client.inject
  assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-context-menu'),
    'the shared menu bundle is declared for prefetch (optional service)')
  assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-primitives'),
    'alpha.3 resolves ui-primitives through the client boot graph, so declare it')
  // The service is optional, so it is adopted through ctx.get + a soft child
  // fiber: a hard cordis inject would pend the seat if it is ever absent.
  assert.match(text, /const useActiveContextMenu = \(faceOf\) => \{/)
  assert.match(text, /active && typeof active\.subscribe === 'function'/)
  assert.match(text, /ctx\.get\('contextMenus'\)/)
  assert.match(text, /ctx\.inject\(\['contextMenus'\]/)
  assert.match(text, /contextMenuFaceOf: \(\) => contextMenus/)
  assert.match(text, /setMenuBridge,/)
  // Only the two official target families move to the shared popup; the
  // plugin's virtual folder/session-group rows keep the local menu.
  assert.match(text, /kind === 'session' \|\| kind === 'workspace'/)
  assert.match(text, /face\.open\(\{[\s\S]{0,80}kind: 'session'/)
  assert.match(text, /face\.open\(\{[\s\S]{0,80}kind: 'workspace'/)
  assert.match(text, /console\.warn\('\[dsh-better-workspace\] official context menu open failed; using local menu'/)
  assert.match(text, /setCtx\(\{ kind, payload, \.\.\.point \}\)/)
  // Keyboard parity: the same trigger as the shared menu (ContextMenu or
  // Shift+F10), attached to all four row families, and a keyboard point
  // anchored at the focused row instead of the viewport corner.
  assert.match(text, /const menuTriggerProps = \(onContextMenu\) =>/)
  assert.match(text, /event\.key !== 'ContextMenu' && !\(event\.shiftKey && event\.key === 'F10'\)/)
  // Session and workspace rows ride the shared menu bindings (which own the
  // same ContextMenu / Shift+F10 keyboard handling); the plugin's virtual
  // folder and session-group rows keep the local trigger helper.
  assert.equal((text.match(/\.\.\.menuTriggerProps\(onContextMenu\)/g) || []).length, 2,
    'folder and session-group rows keep the local keyboard trigger')
  assert.equal((text.match(/\.\.\.trigger,/g) || []).length, 3,
    'session, workspace rows and workspace capsules use the shared trigger')
  assert.match(text, /menuHook\.getTriggerProps\(menuTarget, \{ tabIndex: 0, onKeyDown: rowKeyDown \}, openerId\)/)
  assert.match(text, /const menuPointOf = \(e\) => \{/)
  assert.match(text, /return rect \? \{ x: rect\.left, y: rect\.bottom \} : \{ x, y \}/)
  // Extras ride AFTER the official contributions (order 700) and the first
  // one carries the separator the retired local menu had.
  assert.match(text, /const registerContextMenus = \(menus\) => \{/)
  assert.match(text, /order: 700/)
  assert.match(text, /id: 'bw-session-extras',[\s\S]{0,80}target: 'session'/)
  assert.match(text, /id: 'bw-workspace-extras',[\s\S]{0,80}target: 'workspace'/)
  assert.match(text, /separatorBefore: true/)
  assert.match(text, /ctx\.effect\(\(\) => \{[\s\S]{0,600}?menus\.register\(sessionExtras\)/)
})

test('official row parity: status lines, hover path, factory button, marquee hold and drag MIME', () => {
  const text = clientText()
  // Status is a list in official priority order; the primary entry draws
  // the dot and its trailingLabel replaces the row time while at rest.
  assert.match(text, /const sessionStatusesOf = \(row, t\) => \{/)
  assert.match(text, /const statuses = sessionStatusesOf\(node\.archived \? \{ \.\.\.node, completed: false \} : node, sessionActions && sessionActions\.ot\)/)
  assert.match(text, /primary\.trailingLabel/)
  // Hover cards show the working directory (home abbreviated) and every
  // status line; the workspace card also shows createdAt.
  assert.match(text, /const workspaceHoverBody = \(workspace\) => \{[\s\S]*?folders\.map\(\(path, index\) => E\('div', \{[\s\S]*?'data-bw-folder-role': index === 0 \? 'main' : 'extra'[\s\S]*?homePathOf\(path, home\)/)
  assert.match(text, /node\.cwd \? E\('div', \{ className: 'bw-hover-path' \}, homePathOf\(node\.cwd, home\)\) : null/)
  assert.match(text, /E\('div', \{ className: 'bw-hover-title' \}, node\.title \|\| node\.leaf\)/)
  // The workspace card copies the full path with the host's own labels.
  assert.match(text, /copyText: String\(workspace\.path\), copyLabel, copiedLabel/)
  // The official ellipsis factory button is the host's contribution; it
  // shares the row's menu opener and blank rows never render one.
  assert.match(text, /renderFactorySlot\('contextMenu\.button', \{/)
 assert.match(text, /const factoryButton = !node\.blank && menuTarget/)
  // The row menu is open when either host store names it: the active
  // target or the opener token. A single-store read leaves hover cards
  // enabled on a host that publishes the other one.
  assert.match(text, /const menuOpen = menuOpenProp === true \|\| targetOpen === true \|\| openerOpen === true/)
  assert.match(text, /const menuOpen = targetOpen === true \|\| openerOpen === true/)
  // Marquee holds while the row menu is open and ignores touch pointers.
  // The host marquee pair owns the title element and row handlers when
  // exported; otherwise the local implementation runs.
  assert.match(text, /const hostTitle = !!ui\.MarqueeText && typeof ui\.useHoverMarquee === 'function'/)
  assert.match(text, /const useHostMarquee = hostTitle \? ui\.useHoverMarquee : useNoHoverMarquee/)
  assert.match(text, /E\(ui\.MarqueeText, \{ className: 'bw-row-label _title bw-title', ref: hostTitleRef \}, title\)/)
  assert.match(text, /onPointerEnter: hostTitle \? hostMarquee\.onPointerEnter : marquee\.onPointerEnter/)
  assert.match(text, /const marquee = useTitleMarquee\(menuOpen\)/)
  assert.match(text, /if \(event && event\.pointerType === 'touch'\) return/)
  // A dragged session exposes the official transfer type and advertises
  // copy as well as move, so the right dock can open it.
  assert.match(text, /event\.dataTransfer\.setData\('application\/x-dsh-session', session\.id\)/)
  assert.match(text, /effectAllowed = canReorderSessions \? 'copyMove' : 'copy'/)
})

test('host half imports cleanly, registers title provenance, and survives a missing service', async () => {
  const plugin = await import('../src/index.js')
  assert.equal(plugin.name, 'dsh-better-workspace')
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(plugin.inject, ['sessionProjections'])
  let logged = ''
  const registered = []
  const ctx = {
    logger: { info: (m) => { logged = String(m) } },
    sessionProjections: { register: async (definition) => { registered.push(definition); return {} } },
  }
  await plugin.apply(ctx)
  assert.match(logged, /dsh-better-workspace/)
  assert.match(logged, /session title provenance projection registered/)
  assert.equal(registered.length, 1)
  assert.equal(registered[0].key, 'betterWorkspace/titleSource')
  // Registration is best-effort: without the service the row still mounts and
  // the client keeps its text fallback.
  await plugin.apply({ logger: { info: (m) => { logged = String(m) } } })
  assert.match(logged, /title provenance unavailable/)
  await plugin.apply(undefined) // must not throw without a ctx/logger
})

/**
 * Host-half self-containment (0.21.1): `@deepseek-ai/schemastery` is a peer,
 * and a STATIC import of it made the whole row unloadable wherever the module
 * does not resolve (isolated profile / desktop runtime) — no fiber, no
 * `dsh.client` scan, no client half in the boot graph, and a silent fallback to
 * the official sidebar. The import must stay dynamic so the row always mounts.
 */
test('host half keeps its schemastery peer import lazy (0.21.1)', () => {
  const text = read('src/index.js')
  assert.doesNotMatch(text, /^import\s+\w+\s+from\s+'@deepseek-ai\/schemastery'/m, 'no static schemastery import may come back')
  assert.match(text, /await import\('@deepseek-ai\/schemastery'\)/, 'the module is resolved lazily')
  assert.match(text, /export const Config = Schema === null/, 'Config degrades to absent instead of throwing')
})

test('locale dictionaries cover every static t() key in both languages', () => {
  const text = clientText()
  const slice = (startMarker, endMarker) => {
    const start = text.indexOf(startMarker)
    assert.ok(start !== -1, 'missing block: ' + startMarker)
    const end = text.indexOf(endMarker, start)
    assert.ok(end !== -1, 'missing end marker for ' + startMarker)
    return text.slice(start, end)
  }
  const keysOf = (block) => new Set([...block.matchAll(/'([a-zA-Z][^']*)':/g)].map((m) => m[1]))
  const zhBlock = slice('const zh = {', 'const en = {')
  const enBlock = slice('const en = {', 'const LOCALES = {')
  const zhKeys = keysOf(zhBlock)
  const enKeys = keysOf(enBlock)
  assert.ok(zhKeys.size > 20, 'zh dictionary looks too small')
  assert.deepEqual([...enKeys].sort(), [...zhKeys].sort(), 'zh/en dictionaries must be key-aligned')
  const used = new Set([...text.matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1]))
  for (const key of used) {
    assert.ok(zhKeys.has(key), 't("' + key + '") missing from zh dictionary')
    assert.ok(enKeys.has(key), 't("' + key + '") missing from en dictionary')
  }
  // dynamic time keys
  for (const unit of ['minutes', 'hours', 'days', 'months', 'years']) {
    assert.ok(zhKeys.has('time.' + unit) && enKeys.has('time.' + unit), 'missing time.' + unit)
  }
})

test('workspace group options name explicit groups, not titles', () => {
  const text = read('src/client.locales.js')
  const zhBlock = text.slice(text.indexOf('const zh = {'), text.indexOf('const en = {'))
  const enBlock = text.slice(text.indexOf('const en = {'), text.indexOf('const LOCALES = {'))
  assert.match(zhBlock, /'viewOptions\.wsByDiskSlash': ['"]磁盘 \+ 分组['"]/)
  assert.match(zhBlock, /'viewOptions\.wsBySlash': ['"]仅分组['"]/)
  assert.match(enBlock, /'viewOptions\.wsByDiskSlash': ['"]Disk \+ groups['"]/)
  assert.match(enBlock, /'viewOptions\.wsBySlash': ['"]Groups only['"]/)
  assert.doesNotMatch(zhBlock, /磁盘 \+ 名称|仅名称/)
  assert.doesNotMatch(enBlock, /Disk \+ names|Names only/)
})

// Same guard as dsh-ide-git's smoke suite. Every third-language block is
// preceded by a /* locale: <tag> */ marker, so the blocks can be sliced out of
// the file without parsing it. Equality matters because a key missing from a
// third language falls back to English at lookup time — a silent
// half-translated panel, which is exactly what this catches.
const SHIPPED_LOCALES = [
  'ar', 'de', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'nl', 'pl',
  'pt', 'ru', 'sv', 'th', 'tr', 'vi', 'zh-HK', 'zh-MO', 'zh-TW',
]

test('every shipped dictionary carries the same key set as zh', () => {
  const text = clientText()
  // Values may be single- OR double-quoted (apostrophe-bearing copy), so
  // the line pattern stops at the key's closing colon.
  const keyLines = (segment) => [...segment.matchAll(/^ +'([^']+)': (?!\{)/gm)].map((m) => m[1]).sort()
  const zhKeys = keyLines(text.slice(text.indexOf('const zh = {'), text.indexOf('const en = {')))
  assert.ok(zhKeys.length >= 80, 'the zh dictionary looks truncated: ' + zhKeys.length)

  const start = text.indexOf('const LOCALES = {')
  const end = text.indexOf('/* ============================= helpers', start)
  assert.ok(start !== -1 && end !== -1 && start < end, 'the LOCALES table is missing')
  const parts = text.slice(start, end).split('/* locale: ')
  assert.ok(
    parts.length - 1 >= SHIPPED_LOCALES.length,
    'expected at least ' + SHIPPED_LOCALES.length + ' third-language dictionaries, saw ' + (parts.length - 1),
  )
  const tags = []
  for (let index = 1; index < parts.length; index += 1) {
    const tag = parts[index].slice(0, parts[index].indexOf(' */'))
    tags.push(tag)
    assert.deepEqual(keyLines(parts[index]), zhKeys, 'dictionary ' + tag + ' does not match the zh key set')
  }
  assert.deepEqual(tags, SHIPPED_LOCALES, 'the shipped language list changed')
  // All dictionaries ride the one register call the host locale service reads;
  // a dropped locale here would leave that language on English.
  assert.match(
    text,
    /ctx\.locale\.register\(NS, Object\.assign\(\{ zh: localeTables\.zh, en: localeTables\.en \}, localeTables\.LOCALES\)\)/,
    'every dictionary must be published through ctx.locale.register',
  )

  // Live switching is the host's job here. `t` is a seat the renderer binds
  // from the registration's locale: NS and rebuilds on every locale revision,
  // so nothing may resolve or capture a dictionary plugin-side — a
  // translatorOf / dictionaryFor (which dsh-ide-git needs only because its
  // panel is not a DSH slot) would fork that single source of truth and pin
  // the language until the next page load.
  assert.match(text, /locale: NS/, 'every registration must name the dictionary namespace')
  assert.doesNotMatch(
    text,
    /translatorOf|dictionaryFor|dictionaryOf\(/,
    'dictionary resolution belongs to the host locale service, not this plugin',
  )
})

/**
 * Cold-restart title fallback (0.9.4). The host list serves titles only from
 * the persisted projection cache; fork-born and never-checkpointed sessions
 * restart with title absent and displayTitle degraded to the workspace
 * basename. The plugin remembers last-known real wire titles and feeds them
 * through sessionTitleOf's third parameter.
 */
test('sessionTitleOf: wire title wins, remembered fills the cold-restart window', () => {
  const text = clientText()
  const start = text.indexOf('const sessionTitleOf =')
  const end = text.indexOf('/**', start)
  assert.ok(start !== -1 && end !== -1, 'sessionTitleOf not found')
  const { sessionTitleOf } = new Function(text.slice(start, end) + '\nreturn { sessionTitleOf }')()
  const t = (k) => k
  assert.equal(sessionTitleOf({ blank: true }, t, 'x'), 'session.new', 'blank stays New Session')
  assert.equal(sessionTitleOf({ title: 'wire/real' }, t, 'old/name'), 'wire/real', 'wire title beats memory')
  assert.equal(sessionTitleOf({ displayTitle: 'basename' }, t, 'web/前端'), 'web/前端', 'remembered beats the basename fallback')
  // v0.36.14 (issue #16): an unnamed row renders the official Untitled label.
  // The host displayTitle used to leak through as its basename fallback, so
  // every title-less session showed up as a duplicate workspace name.
  assert.equal(sessionTitleOf({ displayTitle: 'basename' }, t), 'session.untitled', 'no memory: official Untitled, never the basename')
  assert.equal(sessionTitleOf({ displayTitle: 'basename' }, t, ''), 'session.untitled', 'blank memory never masks the official label')
  assert.doesNotMatch(text.slice(start, end), /summary\.displayTitle/, 'the host displayTitle fallback must never reach a row')
  assert.equal(sessionTitleOf(undefined, t, 'x'), '', 'no summary renders nothing')
})

test('title cache: persisted key, batch learning, debounced save, bounded eviction (0.9.6)', async () => {
  const text = clientText()
  // 0.9.6 shape (issue #1): the cache is plain module state — no reactive
  // store, no per-session dispatch; one batch pass + one debounced save.
  assert.doesNotMatch(text, /createTitleCacheStore|actions\.rememberTitle/)
  assert.match(text, /const TITLE_CACHE_KEY = 'dsh\.betterWorkspace\.titles\.v1'/)
  // Learning discipline kept: only real wire titles (summary.title), never blank rows.
  assert.match(text, /if \(!summary \|\| summary\.blank\) continue/)
  assert.match(text, /typeof title !== 'string' \|\| title === ''\) continue/)
  assert.match(text, /titleCacheRef\.rememberAllTitles\(list\)/)
  // Rows render through the remembered fallback (v0.47.0: titles are plain
  // labels — no grafting wrapper, no title-derived grouping).
  assert.match(text, /const rowTitleOf = \(id, summary\) => sessionTitleOf\(summary, t, rememberedTitleOf\(id\)\)/)
  assert.match(text, /title: rowTitleOf\(id, summary\)/)
  assert.match(text, /leaf: rowTitleOf\(id, summary\)/)
  assert.match(text, /rowTitleOf\(dialog\.sessionId, summary\)/)
  assert.doesNotMatch(text, /graftedOn|graftTitleDisplay|rememberedDisplayOf/)
  // Manual renames forget the cached display AND update the cached baseline
  // with the typed title (issue #25).
  assert.match(text, /forgetDisplay\(String\(sessionId\), title\)/)
  assert.match(text, /forgetDisplay: \(id, title\) => \{/)
  assert.match(text, /entry\.title = next/)
  // Drive the real block with a mocked localStorage.
  const start = text.indexOf('const TITLE_CACHE_LIMIT =')
  const end = text.indexOf('/* ================== host settings (per profile)')
  assert.ok(start !== -1 && end !== -1 && start < end, 'title cache block not found')
  const saved = new Map()
  const fakeLocalStorage = {
    getItem: (k) => (saved.has(k) ? saved.get(k) : null),
    setItem: (k, v) => { saved.set(k, String(v)) },
  }
  const scope = new Function('localStorage', 'setTimeout', 'clearTimeout',
    text.slice(start, end)
    + '\nreturn { titleCache, loadTitleCache, rememberAllTitles, TITLE_CACHE_LIMIT, TITLE_CACHE_KEEP }')
  const api = scope(fakeLocalStorage, setTimeout, clearTimeout)
  // Hydration: existing persisted state replaces the empty seed.
  saved.set('dsh.betterWorkspace.titles.v1', JSON.stringify({ byId: { old: { title: 'a/b', at: 1 } } }))
  api.loadTitleCache()
  assert.equal(api.titleCache.byId.old.title, 'a/b')
  // Batch learning: blank and empty-title rows never learn; real titles do.
  const list = { byId: { a: { title: 'web/one' }, b: { blank: true }, c: { title: '' }, d: { title: 'web/two' } } }
  assert.equal(api.rememberAllTitles(list), true, 'first pass learns')
  assert.ok(api.titleCache.byId.a && api.titleCache.byId.d)
  assert.ok(!api.titleCache.byId.b && !api.titleCache.byId.c)
  assert.equal(typeof api.titleCache.byId.a.at, 'number')
  // Same values again: nothing changes, nothing schedules a save.
  assert.equal(api.rememberAllTitles(list), false, 'unchanged pass is a no-op')
  // Eviction past the cap keeps the newest TITLE_CACHE_KEEP entries.
  const big = { byId: {} }
  for (let i = 0; i < api.TITLE_CACHE_LIMIT + 1; i++) big.byId['k' + i] = { title: 't' + i }
  api.rememberAllTitles(big)
  assert.equal(Object.keys(api.titleCache.byId).length, api.TITLE_CACHE_KEEP)
  assert.ok(api.titleCache.byId['k' + api.TITLE_CACHE_LIMIT], 'newest survives')
  assert.ok(!api.titleCache.byId.old, 'oldest evicted')
  // Debounced save lands under the same persist key (~200 ms).
  await new Promise((r) => setTimeout(r, 260))
  assert.ok(saved.has('dsh.betterWorkspace.titles.v1'), 'debounced save persisted')
  const persisted = JSON.parse(saved.get('dsh.betterWorkspace.titles.v1'))
  assert.ok(persisted && typeof persisted.byId === 'object')
  // v0.47.0: titles are plain labels. A display field written by the old
  // grafting experiment is dropped on the next snapshot, and nothing ever
  // writes one again; "/" in a title carries no special meaning.
  api.titleCache.byId.g1 = { title: 'A/one', at: 1, display: 'A/one' }
  assert.equal(api.rememberAllTitles({ byId: { g1: { title: 'A/one' } } }), true,
    'a legacy record carrying a display is rewritten')
  assert.equal(api.titleCache.byId.g1.title, 'A/one')
  assert.equal(api.titleCache.byId.g1.display, undefined, 'the legacy display is dropped')
  api.titleCache.byId.g2 = { title: 'A/one', at: 1 }
  assert.equal(api.rememberAllTitles({ byId: { g2: { title: 'A/two' } } }), true)
  assert.equal(api.titleCache.byId.g2.title, 'A/two', 'a slash title is stored verbatim')
  assert.equal(api.titleCache.byId.g2.display, undefined, 'no display is ever grafted')
  assert.equal(api.rememberAllTitles({ byId: { g2: { title: 'A/two' } } }), false,
    'a clean record with the same title is a no-op')
})

/**
 * Appearance defaults + the derived text outline (0.10.0). The outline color is
 * never picked by hand: it is the pole that contrasts with the label color, so
 * it survives a theme or background-plugin light/dark flip.
 */
test('appearance: native stroke default, gray color and field-by-field overrides', () => {
  const text = clientText()
  const start = text.indexOf('const colorToRgb =')
  const end = text.indexOf('function FolderRow(')
  assert.ok(start !== -1 && end !== -1 && start < end, 'appearance helpers not found')
  const loaded = new Function(text.slice(start, end) +
    '\nreturn { DEFAULT_APPEARANCE, readAppearance, mergeAppearance, contrastStrokeColor, parseCssColor, strokeStyleOf }')()
  const { DEFAULT_APPEARANCE, readAppearance, mergeAppearance, contrastStrokeColor, parseCssColor, strokeStyleOf } = loaded
  // Native labels have no outline unless explicitly enabled.
  assert.equal(DEFAULT_APPEARANCE.stroke, false)
  assert.equal(DEFAULT_APPEARANCE.strokeWidth, 1)
  assert.equal(DEFAULT_APPEARANCE.color, '')
  assert.equal(DEFAULT_APPEARANCE.strokeColor, '#808080', 'the outline defaults to gray')
  // Hydration replaces state wholesale: every read tolerates missing keys.
  assert.deepEqual(readAppearance(undefined), DEFAULT_APPEARANCE)
  assert.equal(readAppearance({}).stroke, false, 'a missing stroke key follows the native default')
  assert.equal(readAppearance({}).strokeColor, '#808080', 'a missing color key keeps the gray default')
  assert.equal(readAppearance({ stroke: true }).stroke, true, 'an explicit on survives')
  assert.equal(readAppearance({ stroke: false }).stroke, false, 'an explicit off survives')
  assert.equal(readAppearance({ strokeWidth: 99 }).strokeWidth, 2, 'width clamps to the slider range')
  assert.equal(readAppearance({ strokeWidth: 0 }).strokeWidth, 1, 'a zero width falls back to the default')
  // Row entries override the default FIELD BY FIELD: entries written before the
  // outline existed still inherit the effective base of their install.
  const merged = mergeAppearance(readAppearance(undefined), { color: '#f85149', glow: 6 })
  assert.equal(merged.color, '#f85149')
  assert.equal(merged.glow, 6)
  assert.equal(merged.stroke, false, 'row entries inherit the default when stroke is absent')
  assert.equal(merged.strokeWidth, 1)
  assert.equal(mergeAppearance(DEFAULT_APPEARANCE, { color: '#f85149' }).stroke, false, 'fresh installs inherit OFF')
  assert.equal(mergeAppearance(DEFAULT_APPEARANCE, { stroke: false }).stroke, false, 'a row can turn it off')
  assert.equal(mergeAppearance(DEFAULT_APPEARANCE, { stroke: true }).stroke, true, 'a row can turn it on')
  // The pole follows the LABEL color (WCAG contrast against both poles).
  assert.equal(contrastStrokeColor([255, 255, 255]), '#000000')
  assert.equal(contrastStrokeColor([0, 0, 0]), '#ffffff')
  assert.equal(contrastStrokeColor([230, 230, 230]), '#000000')
  assert.equal(contrastStrokeColor([91, 141, 239]), '#000000')
  assert.equal(contrastStrokeColor(null), '#000000')
  assert.equal(parseCssColor('rgb(230, 230, 230)')[0], 230)
  assert.equal(parseCssColor('rgba(18, 18, 20, 0.9)')[2], 20)
  assert.equal(parseCssColor('color(srgb 0.9 0.9 0.9)')[0], 229.5, 'color(srgb ...) is understood too')
  assert.equal(parseCssColor('nonsense'), null)
  // Custom colors compute their own pole; rows without one read the sampled
  // variable so a palette flip needs no React render.
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2 }).WebkitTextStrokeColor, '#808080', 'gray is the default pick')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2, strokeColor: '#f85149' }).WebkitTextStrokeColor, '#f85149', 'a picked color wins')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2, strokeColor: 'not-a-color' }).WebkitTextStrokeColor, '#808080', 'a malformed pick falls back to gray')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2, strokeColor: 'auto' }).WebkitTextStrokeColor, '#000000', 'auto derives the pole')
  assert.equal(strokeStyleOf({ color: '#0b0b0b', stroke: true, strokeWidth: 1, strokeColor: 'auto' }).WebkitTextStrokeColor, '#ffffff')
  assert.match(strokeStyleOf({ color: '', stroke: true, strokeWidth: 1, strokeColor: 'auto' }).WebkitTextStrokeColor, /--bw-stroke-color/)
  // paint-order hides the inner half of the band, so the painted width is TWICE
  // the rim the slider promises: painting the configured value left a 0.5px rim
  // that antialiasing blended away into the pale, uneven edge users reported.
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 1 }).WebkitTextStrokeWidth, '2px', 'a 1px rim is painted 2px wide')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2 }).WebkitTextStrokeWidth, '4px')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2 }).paintOrder, 'stroke fill')
  assert.equal(strokeStyleOf({ color: '#fff', stroke: false }), null, 'off renders no stroke style')
  // 0.11.1's offset-copy rim is gone: eight directions are four diagonal
  // samples, so slopes and curves came out as detached blocks.
  assert.doesNotMatch(text, /STROKE_DIRECTIONS|strokeShadowsOf/, 'the rim must stay a real geometric stroke')
  // Host schema + the per-profile ConfigForm carry the new field.
  assert.match(read('src/index.js'), /appearance: Schema\.dict/, 'host namespace must declare appearance')
  assert.match(text, /HOST_CONFIG_FIELDS = new Set\(\[[^\]]*'appearance'/, 'the push path must carry appearance')
  assert.match(text, /HOST_CONFIG_FIELDS\.has\(key\)/, 'only real Config fields are written to the host')
  assert.match(text, /--bw-stroke-color/, 'the sampled variable is what unattributed rows read')
  // Fresh installs never hydrate: createViewStore's init bakes the shipped
  // default (stroke OFF) into prefs.appearance, and the baked literal must
  // stay in lockstep with DEFAULT_APPEARANCE.
  const initPrefs = /prefs: \{ sessionLimit: 'dsh', sessionAgeDays: 0, appearance: \{([^}]*)\}/.exec(text)
  assert.ok(initPrefs, 'init must bake an appearance record for fresh installs')
  const baked = {}
  for (const pair of initPrefs[1].matchAll(/(\w+): ('[^']*'|[^,}]+)/g)) baked[pair[1]] = String(pair[2]).replace(/^'|'$/g, '')
  assert.equal(baked.stroke, String(DEFAULT_APPEARANCE.stroke), 'init appearance must match DEFAULT_APPEARANCE.stroke')
  assert.equal(baked.strokeWidth, String(DEFAULT_APPEARANCE.strokeWidth), 'init appearance must match DEFAULT_APPEARANCE.strokeWidth')
  assert.equal(baked.strokeColor, DEFAULT_APPEARANCE.strokeColor, 'init appearance must match DEFAULT_APPEARANCE.strokeColor')
})

/**
 * Outline clipping + meta-column rules (0.10.1): an outer outline overflows the
 * glyph box, so the label's overflow:hidden (needed for the ellipsis) cut it off
 * at the left edge; the 11px meta column must not be stroked at all.
 */
test('outline: label keeps a bleed, meta column stays unstroked (0.10.1)', () => {
  const text = clientText()
  assert.match(text, /\.bw-row-label\{[^}]*padding:3px;margin:-3px/, 'the label needs a bleed for the rim')
  assert.match(text, /\.bw-row-label\{[^}]*overflow:hidden/, 'the ellipsis overflow must stay')
  assert.match(text, /\.bw-preview-label\{[^}]*padding:3px;margin:-3px/, 'the preview label bleeds too')
  assert.match(text, /\.bw-row-count,\.bw-row-time\{-webkit-text-stroke-width:0\}/, 'count/time must not be stroked')
  // The rim never travels through text-shadow, so the halo and the breathing
  // keyframes keep working exactly as they did before 0.11.1.
  assert.doesNotMatch(text, /--bw-stroke-shadow|--bw-glow-shadow|--bw-text-glow/, 'the rim must not ride in text-shadow')
  assert.match(text, /@keyframes bw-breathe-text\{0%,100%\{text-shadow:0 0 1px var\(--bw-pulse-color\)/, 'the pulse keyframes are untouched')
})

/**
 * Icon compatibility (0.10.2, retained as user-data migration): the primitives
 * icon set has been renamed across host versions (IconSendOutline16 ->
 * IconPaperPlaneOutline14 and friends), so a persisted custom icon naming a
 * retired glyph must resolve to a surviving equivalent instead of rendering an
 * empty cell.
 */
test('icons: retired glyphs resolve to a survivor; the picker follows the host set (0.10.2)', () => {
  const text = clientText()
  const start = text.indexOf('const resolveIconName = (name) => {')
  const end = text.indexOf('/** Render a primitives icon by name')
  assert.ok(start !== -1 && end !== -1 && start < end, 'icon resolution helpers not found')
  const load = (ui) => new Function('ui', text.slice(start, end) + '\nreturn { resolveIconName }')(ui)

  const oldUi = { IconSendOutline16: () => null, IconSendOutline14: () => null, IconSearchOutline16: () => null }
  assert.equal(load(oldUi).resolveIconName('IconSendOutline16'), 'IconSendOutline16', 'a live glyph is used as-is')
  assert.equal(load(oldUi).resolveIconName('IconNope'), '', 'an unknown glyph degrades to empty')
  assert.equal(load(oldUi).resolveIconName(''), '')
  assert.equal(load(oldUi).resolveIconName(undefined), '')
  assert.equal(load(oldUi).resolveIconName('solid'), '', 'legacy slots are not glyph names')

  const added = ['IconPaperPlaneOutline14', 'IconShieldOutline16', 'IconCompactOutline16', 'IconWrapLinesOutline16', 'IconPlanOutline14']
  const newUi = { IconSendOutlineRegular: () => null }
  for (const name of added) newUi[name] = () => null
  assert.equal(load(newUi).resolveIconName('IconSendOutline16'), 'IconSendOutlineRegular', 'a retired pixel name lands on the Regular glyph')
  assert.equal(load(newUi).resolveIconName('IconSendOutline14'), 'IconSendOutlineRegular', 'a historical 14px name lands there too')
  assert.equal(load(newUi).resolveIconName('IconSendOutlineRegular'), 'IconSendOutlineRegular', 'a current name is used as-is')
  assert.equal(load({}).resolveIconName('IconSendOutline16'), '', 'a name with no survivor stays empty rather than crashing')

  const choicesStart = text.indexOf('const ICON_CHOICES = [')
  const choicesEnd = text.indexOf('})()', choicesStart) + 4
  assert.ok(choicesStart !== -1 && choicesEnd > choicesStart, 'icon choice list not found')
  const aliasCode = text.slice(start, end)
  const pickerCode = aliasCode + '\n' + text.slice(choicesStart, choicesEnd)
  const listOf = (ui) => new Function('ui', pickerCode + '\nreturn { ICON_CHOICES, ICON_PICKER_CHOICES }')(ui)
  const onNew = listOf(newUi)
  assert.ok(onNew.ICON_CHOICES.includes('IconSendOutline14'), 'the historical candidate stays committed')
  assert.ok(onNew.ICON_PICKER_CHOICES.includes('IconSendOutline14'), 'the historical spelling remains the deduped cell')
  assert.ok(!onNew.ICON_PICKER_CHOICES.includes('IconSendOutlineRegular'), 'the same glyph is not offered twice')
  assert.equal(new Set(onNew.ICON_PICKER_CHOICES).size, onNew.ICON_PICKER_CHOICES.length, 'no duplicate cells')
  assert.ok(onNew.ICON_PICKER_CHOICES.includes('solid') && onNew.ICON_PICKER_CHOICES.includes('none'), 'legacy slots always survive')
  assert.ok(onNew.ICON_PICKER_CHOICES.length < onNew.ICON_CHOICES.length, 'glyphs this host lacks are filtered out')
  for (const name of added) {
    assert.ok(onNew.ICON_CHOICES.includes(name), name + ' is part of the committed list')
    assert.ok(onNew.ICON_PICKER_CHOICES.includes(name), name + ' is offered on a host that exports it')
  }
  // A host that lacks the newer glyphs still offers the survivors, never them.
  const bare = listOf({ IconSendOutline14: () => null })
  for (const name of added) assert.ok(!bare.ICON_PICKER_CHOICES.includes(name), name + ' must be filtered out on a host that lacks it')
  assert.ok(bare.ICON_PICKER_CHOICES.includes('IconSendOutline14'), 'the survivor stays offered')
})

/**
 * The primitives users pair used by the agent-team / subagent surfaces.
 * Invariant 12: a new glyph is committed to the candidate list first; the
 * runtime filter is what keeps a host without it from rendering an empty
 * cell. The generation fallback must also land the retired pixel-suffix
 * spelling on the current name.
 */
test('icons: the users pair is committed and host-filtered (0.21.1)', () => {
  const text = clientText()
  const start = text.indexOf('const resolveIconName = (name) => {')
  const end = text.indexOf('/** Render a primitives icon by name')
  const choicesStart = text.indexOf('const ICON_CHOICES = [')
  const choicesEnd = text.indexOf('})()', choicesStart) + 4
  const pickerCode = text.slice(start, end) + '\n' + text.slice(choicesStart, choicesEnd)
  const listOf = (ui) => new Function('ui', pickerCode + '\nreturn { ICON_CHOICES, ICON_PICKER_CHOICES, resolveIconName }')(ui)

  const pair = ['IconUsersOutlineRegular', 'IconUsersOutlineMedium']
  const withPair = { IconFolderOpenRegular: () => null }
  for (const name of pair) withPair[name] = () => null
  const onHost = listOf(withPair)
  for (const name of pair) {
    assert.ok(onHost.ICON_CHOICES.includes(name), name + ' is committed to the candidate list')
    assert.ok(onHost.ICON_PICKER_CHOICES.includes(name), name + ' is offered on a host that exports it')
  }
  assert.equal(
    onHost.resolveIconName('IconUsersOutline16'), 'IconUsersOutlineRegular',
    'the pixel-suffix spelling lands on the new generation name',
  )
  // A host that does not export the pair: both disappear from the grid
  // (never an empty cell) while the retired spellings keep resolving.
  const withoutPair = listOf({ IconFolderOpen16: () => null })
  for (const name of pair) {
    assert.ok(!withoutPair.ICON_PICKER_CHOICES.includes(name), name + ' must not become an empty icon cell')
    assert.equal(withoutPair.resolveIconName(name), '', name + ' resolves to nothing there')
  }
  assert.ok(withoutPair.ICON_PICKER_CHOICES.includes('IconFolderOpen16'), 'the host’s own spellings stay offered')
  assert.ok(withoutPair.ICON_PICKER_CHOICES.includes('solid') && withoutPair.ICON_PICKER_CHOICES.includes('none'), 'legacy slots always survive')
})

/**
 * Emoji icons (issue #24): the stored value carries an explicit prefix so a
 * text glyph can never be mistaken for a primitives name, and the picker grows
 * a second tab instead of one long wall of cells. The same test pins the three
 * private DOM contracts dsh-sidebar-session-provider-icon reads — aligning them
 * is a deliberate unilateral compatibility choice, not a host API.
 */
test('icons: emoji tab plus the provider-badge DOM contracts (0.42.0)', () => {
  const text = clientText()
  const start = text.indexOf('const ICON_EMOJI_PREFIX')
  const end = text.indexOf('const FALLBACK_UNITS')
  assert.ok(start !== -1 && end !== -1 && start < end, 'emoji helpers not found')
  const helpers = new Function(text.slice(start, end) + '\nreturn { ICON_EMOJI_PREFIX, emojiIconValue, isEmojiIcon, parseEmojiIcon }')()
  assert.equal(helpers.ICON_EMOJI_PREFIX, 'emoji:')
  assert.equal(helpers.emojiIconValue('emoji:🚀'), '🚀')
  assert.equal(helpers.emojiIconValue('🚀'), '', 'a bare glyph is not a stored value')
  assert.equal(helpers.isEmojiIcon('emoji:🚀'), true)
  assert.equal(helpers.isEmojiIcon('solid'), false)
  assert.equal(helpers.parseEmojiIcon('🚀'), '🚀')
  assert.equal(helpers.parseEmojiIcon(' 👨‍👩‍👧‍👦 '), '👨‍👩‍👧‍👦', 'a ZWJ family sequence is one glyph')
  assert.equal(helpers.parseEmojiIcon('🏳️‍🌈'), '🏳️‍🌈', 'variation selectors join the run')
  assert.equal(helpers.parseEmojiIcon('abc'), '', 'plain text is rejected')
  assert.equal(helpers.parseEmojiIcon('IconFolderClose16'), '', 'a primitives name is never text-rendered')
  assert.equal(helpers.parseEmojiIcon('🚀 x'), '', 'whitespace cannot smuggle extra text in')
  assert.equal(helpers.parseEmojiIcon(''), '')
  assert.match(text, /const EMOJI_CHOICES = \[/, 'the common emoji grid exists')
  const emojiBlock = text.slice(text.indexOf('const EMOJI_CHOICES = ['), text.indexOf('].map((emoji) => ICON_EMOJI_PREFIX + emoji)'))
  assert.ok((emojiBlock.match(/[\u{1F000}-\u{1FAFF}]/gu) || []).length >= 50, 'the grid should stay a real choice, not a token few')
  assert.match(text, /bw-icon-tabs/, 'the picker splits into tabs')
  assert.match(text, /iconTab === 'emoji'/, 'the emoji tab renders its own panel')
  assert.match(text, /bw-emoji-input/, 'free emoji input rides the same tab')
  assert.match(text, /custom\.icon\.defaults/)
  assert.match(text, /custom\.icon\.emojiHint/)
  // Provider badge contracts: class token suffix, title class suffix, row key prefix.
  assert.match(text, /cls\('bw-row', 'bw-session-row', 'bw-sessionRow'/, 'the row must end in a sessionRow class token')
  assert.match(text, /className: 'bw-row-label _title bw-title'/, 'the title class must expose _title and end in title')
  assert.match(text, /key: 'session:' \+ session\.id/, 'the session React key must carry the session: prefix')
  assert.match(text, /\[data-dsh-provider-logo\]\{margin-left:0\}/, 'the injected badge sits flush in the leading cell')
  // Issue #43: dsh-tag decorates titles through [data-row-key] [class*="_title"].
  // The token is a unilateral third-party compatibility hook; bw-title stays
  // last so the provider badge contract above keeps working.
  assert.match(text, /cls\('bw-row-label', '_title'/, 'workspace titles expose the _title token')
  assert.match(text, /_title bw-title'/, 'the session _title token precedes the final bw-title')
  // dsh-tag also keys its workspace color rules and its row scan by the
  // official workspace:<id> row key (Rows.tsx). AnimatedRows reads positions
  // through the same data-row-key, so the React key must carry this prefix.
  assert.match(text, /key: 'workspace:' \+ workspace\.workspaceId/, 'workspace rows use the official workspace: row key')
  assert.doesNotMatch(text, /key: 'ws-' \+ workspace\.workspaceId/, 'the legacy ws- prefix must not come back')
})

/**
 * Session reorder fallback (0.10.2): the injected WorkspaceService may lack
 * insertSessionBefore, which was the only reorder channel — the browser keeps
 * its own flat order so the gesture keeps working.
 */
test('session reorder: host action preferred, browser-local order as the fallback (0.10.2)', () => {
  const text = clientText()

  const start = text.indexOf('function reorderIds(ids, id, anchor)')
  const end = text.indexOf('const countSessionTree = (node) =>')
  assert.ok(start !== -1 && end !== -1 && start < end, 'reorderIds not found')
  const { reorderIds } = new Function(text.slice(start, end) + '\nreturn { reorderIds }')()
  assert.deepEqual(reorderIds(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b'], 'move before an anchor')
  assert.deepEqual(reorderIds(['a', 'b', 'c'], 'a', 'c'), ['b', 'a', 'c'])
  assert.deepEqual(reorderIds(['a', 'b', 'c'], 'a', undefined), ['b', 'c', 'a'], 'no anchor appends')
  assert.deepEqual(reorderIds(['a', 'b', 'c'], 'b', 'gone'), ['a', 'c', 'b'], 'a vanished anchor appends')
  assert.deepEqual(reorderIds([], 'a', undefined), ['a'])
  assert.deepEqual(reorderIds(undefined, 'a', undefined), ['a'], 'a missing list is tolerated')

  // Store action: hydration replaces state wholesale, so a state persisted
  // before this key existed must still accept the write.
  const storeStart = text.indexOf('const createViewStore = () => storeKit.defineStore({')
  const storeEnd = text.indexOf('/* ========================= title cache store')
  assert.ok(storeStart !== -1 && storeEnd !== -1 && storeStart < storeEnd, 'view store not found')
  const def = new Function('storeKit', text.slice(storeStart, storeEnd) + '\nreturn createViewStore()')({ defineStore: (d) => d })
  assert.deepEqual(def.init().sessionOrder, {}, 'init carries the new key')
  const setSessionOrder = def.actions.setSessionOrder
  const stale = { folders: [] }
  setSessionOrder(stale, 'ws1', ['a', 'b'])
  assert.deepEqual(stale.sessionOrder.ws1, ['a', 'b'])
  setSessionOrder(stale, 'ws1', [])
  assert.equal('ws1' in stale.sessionOrder, false, 'an empty order clears the entry')
  setSessionOrder(stale, 'ws2', undefined)
  assert.equal('ws2' in stale.sessionOrder, false)
  setSessionOrder(stale, 'ws3', 'not-a-list')
  assert.equal('ws3' in stale.sessionOrder, false)

  // Wiring: the host action stays authoritative; the local order only applies
  // where the host no longer injects one.
  assert.match(text, /typeof insertSessionBefore === 'function' \? \[\] : sessionOrderOf\(workspace\.workspaceId\)/,
    'the host order must win wherever the action exists')
  assert.match(text, /actions\.setSessionOrder\(workspaceId, reorderIds\(sessionsOf\(workspace\)\.map/,
    'the fallback commits the move into the local order')
  assert.match(text, /const sessionOrderMap = useStore \? \(useStore\(s => s\.sessionOrder\) \|\| \{\}\) : \{\}/,
    'the browser subscribes to the local order')
  // v0.18.0 wrapped the commit in a `reorder` closure — the cross-group rename
  // runs first, then the order. What this guards is unchanged: the host
  // channel is still tried before the browser-local fallback.
  const dropStart = text.indexOf('const commitSessionDrop = (workspaceId, targetSessionId, half) => {')
  const dropEnd = text.indexOf('const commitSessionMoveOut = (workspaceId) => {', dropStart)
  assert.ok(dropStart !== -1 && dropEnd !== -1 && dropStart < dropEnd, 'the session drop commit is missing')
  const dropBody = text.slice(dropStart, dropEnd)
  assert.ok(
    dropBody.indexOf("typeof insertSessionBefore === 'function'") < dropBody.indexOf('actions.setSessionOrder'),
    'the host channel is tried first in the drop commit',
  )
  // issue #46: the target row comes from the flat host order and has no
  // groupId; membership must be read from the group document (and only while
  // the group layer is on). Reading target.groupId moved nested drops to root.
  assert.match(dropBody, /sessionDragGroupIdOf\(groups, sessionSlash, targetSessionId\)/,
    'the drop target group comes from the group document')
  assert.match(dropBody, /sessionDragGroupIdOf\(groups, sessionSlash, source\.sessionId\)/,
    'the drop source group uses the same authority')
  assert.ok(!/const targetGroup\s*=\s*target\.groupId/.test(dropBody),
    'the flat target row is not treated as group membership')
})

/**
 * The two-layer tree (v0.47.0). Disk nesting follows the official
 * owningParentFolder semantics — a workspace row nests under its nearest
 * registered ancestor directory, no virtual nodes for unregistered paths —
 * while EXPLICIT groups live INSIDE each level. Titles are labels: a "/" in
 * one neither creates nor nests anything. This drives buildTree for real.
 */
test('v0.47.0: disk nesting + explicit workspace groups at each level', () => {
  const text = clientText()
  const helpers = new Function(text.slice(
    text.indexOf('const basename ='),
    text.indexOf('const splitPlainSegs ='),
  ) + text.slice(
    text.indexOf('const splitPlainSegs ='),
    text.indexOf('const normPath ='),
  ) + text.slice(
    text.indexOf('const DISK_SEP ='),
    text.indexOf('const countWorkspaces ='),
  ) + text.slice(
    text.indexOf('const groupOrderCompare ='),
    text.indexOf('// rc.1: the shared context menu'),
  ) + '\nreturn { buildTree, diskParentMapOf, normDiskPath }')()
  const { buildTree, diskParentMapOf, normDiskPath } = helpers

  // Windows paths normalize for comparison without interpreting POSIX
  // backslashes as separators.
  assert.equal(normDiskPath('C:\\Users\\kanna'), 'c:/users/kanna', 'Windows paths case-fold for prefix identity')
  assert.equal(normDiskPath('c:\\users\\kanna\\'), 'c:/users/kanna')
  assert.equal(normDiskPath('/home/u/'), '/home/u')
  assert.equal(normDiskPath('/Home/U'), '/Home/U', 'POSIX stays case-sensitive')

  const items = [
    { workspaceId: 'a', title: 'web/前端', path: '/home/u/web' },
    { workspaceId: 'b', title: 'api', path: '/home/u/web/api' },
    { workspaceId: 'c', title: 'web/后端', path: '/home/u/other' },
    { workspaceId: 'd', title: 'deep/nested/x', path: '/home/u/web/api/d' },
    { workspaceId: 'top', title: '独立', path: '/srv' },
  ]
  // Disk ancestry: b and d nest under a; nothing nests under c (its
  // directory /home/u/other has no registered child).
  const parents = diskParentMapOf(items)
  assert.equal(parents.get('a'), undefined)
  assert.equal(parents.get('b'), 'a')
  assert.equal(parents.get('d'), 'b')
  assert.equal(parents.get('top'), undefined)

  // Explicit groups at two disk levels. Titles keep their '/' verbatim and
  // never decide where a row goes (v0.47.0).
  const groups = {
    version: 1,
    revision: 3,
    sessionGroups: {},
    sessionMembers: {},
    workspaceGroups: {
      wg_web: { scopeKey: '', parentId: null, name: 'web', order: 0 },
      wg_fe: { scopeKey: '', parentId: 'wg_web', name: '前端', order: 0 },
      wg_other_level: { scopeKey: 'a', parentId: null, name: 'ignored-elsewhere', order: 0 },
      wg_deep: { scopeKey: 'a//b', parentId: null, name: 'deep', order: 0 },
    },
    workspaceMembers: {
      a: { scopeKey: '', groupId: 'wg_fe' },
      c: { scopeKey: '', groupId: 'wg_web' },
      d: { scopeKey: 'a//b', groupId: 'wg_deep' },
    },
    migration: {},
  }
  const tree = buildTree(items, 'disk-slash', null, null, groups)
  // Root level: the explicit group web (with its nested 前端) comes first;
  // the bare workspace keeps registry order after it.
  assert.deepEqual(tree.folders.map((f) => f.name), ['web'])
  assert.deepEqual(tree.folders.map((f) => f.id), ['wg_web'])
  assert.deepEqual(tree.folders[0].workspaces.map((w) => w.workspaceId), ['c'])
  assert.deepEqual(tree.folders[0].folders.map((f) => f.name), ['前端'])
  assert.deepEqual(tree.folders[0].folders[0].workspaces.map((w) => w.workspaceId), ['a'])
  assert.deepEqual(tree.workspaces.map((w) => w.workspaceId), ['top'])
  assert.deepEqual(tree.seq.map((s) => s.kind), ['folder', 'ws'], 'groups render before bare workspaces')
  const a = tree.folders[0].folders[0].workspaces[0]
  assert.equal(a.leaf, 'web/前端', 'a title is a label, not a path')
  assert.equal(a.levelKey, 'wg_fe')
  assert.ok(a.sub, 'a has nested workspaces')
  // Disk nesting still decides levels: b is a's child and its own sub level
  // is the scope 'a//b' where the deep group lives.
  assert.deepEqual(a.sub.workspaces.map((w) => w.workspaceId), ['b'])
  assert.deepEqual(a.sub.folders.map((f) => f.name), ['ignored-elsewhere'],
    'a group belongs to the disk level named by its scopeKey')
  const b = a.sub.workspaces[0]
  assert.equal(b.levelKey, 'a')
  assert.ok(b.sub)
  assert.deepEqual(b.sub.folders.map((f) => f.name), ['deep'])
  assert.equal(b.sub.folders[0].idPath, 'wg_deep', 'group identity is the id, never a path')
  assert.deepEqual(b.sub.folders[0].workspaces.map((w) => w.workspaceId), ['d'])
  assert.equal(b.sub.folders[0].workspaces[0].levelKey, 'wg_deep')
  assert.equal(b.sub.folders[0].workspaces[0].folderPath, 'wg_deep')
  // A group declared for another scope never leaks into this level.
  assert.equal(b.sub.folders.some((f) => f.id === 'wg_other_level'), false,
    "another level's group never leaks down")
  // c has no nested level: sub is null, the row stays a leaf.
  assert.equal(tree.folders[0].workspaces[0].sub, null)

  // 'disk' hides the explicit group layer and keeps only official nesting.
  const diskOnly = buildTree(items, 'disk', null, null, groups)
  assert.deepEqual(diskOnly.folders, [])
  assert.deepEqual(diskOnly.workspaces.map((w) => w.workspaceId), ['a', 'c', 'top'])
  assert.equal(diskOnly.workspaces[0].sub.workspaces[0].workspaceId, 'b')
  // 'slash' drops disk nesting but still renders explicit groups at the root.
  const slashOnly = buildTree(items, 'slash', null, null, groups)
  assert.deepEqual(slashOnly.workspaces.map((w) => w.workspaceId), ['b', 'd', 'top'])
  assert.deepEqual(slashOnly.folders.map((f) => f.name), ['web'])
  assert.equal(slashOnly.workspaces[0].sub, null, 'no disk levels in slash mode')
})

/**
 * View options (v0.13): the official group/order menu plus the two
 * slash-grouping toggles. Guards the store contract (defaults in init,
 * fallback reads), the toggle-aware tree builders, and the menu wiring
 * (feature-probed primitives Menu, disabled rows for options that cannot
 * affect the current mode, anchor suppression while recency sorts).
 */
test('view options: group/order menu + the two slash toggles (0.13.0)', () => {
  const text = clientText()
  // No persisted override: read the host view defaults without pinning them.
  assert.match(text, /groupBy: null, orderBy: null, sessionPosition: 'after', archivedFilter: null, workspaceArchivedFilters: \{\}, workspaceGroupMode: 'disk-slash', sessionTitleSlash: true, workspaceTitleSlash: true, ungroupedOpen: true/)
  // v0.20.0: the archived filter rides the same store (official mirror).
  assert.match(text, /setArchivedFilter: \(d, value\)/)
  assert.match(text, /useStore\(s => s\.archivedFilter\) \|\| 'default'/)
  // v0.21.0: grouping strategy, collapsible Ungrouped, listing quota.
  assert.match(text, /setWorkspaceGroupMode: \(d, value\)/)
  assert.match(text, /setUngroupedOpen: \(d, value\)/)
  // v0.31.0: init bakes prefs.appearance (stroke ships OFF) for fresh installs.
  assert.match(text, /prefs: \{ sessionLimit: 'dsh', sessionAgeDays: 0, appearance: \{ color: '', glow: 0, weight: 0, shadow: false, stroke: false, strokeWidth: 1, strokeColor: '#808080' \}, currentHighlight: false, groupNewSessions: true, workspaceTabs: true, filterBar: true, filterStatusLights: true, tabStatusLights: true, autoOpenTabSession: true, sessionCornerLamp: true, showRowMenuButton: false, tabIcons: true, shortStatusLabels: true, tabRows: 2, expBadgeIcon: 'list', nativeWorkspace: false \}/)
  assert.match(text, /useStore\(s => s\.ungroupedOpen\) !== false/)
  for (const action of ['setGroupBy', 'setOrderBy', 'setSessionTitleSlash', 'setWorkspaceTitleSlash']) {
    assert.ok(text.includes(action + ': (d, value)'), 'store action ' + action)
  }
  assert.match(text, /useStore\(s => s\.groupBy\) \|\| 'workspace'/)
  assert.match(text, /useStore\(s => s\.sessionTitleSlash\) !== false/)

  const helpers = new Function(text.slice(
    text.indexOf('const basename ='),
    text.indexOf('const splitPlainSegs ='),
  ) + text.slice(
    text.indexOf('const splitPlainSegs ='),
    text.indexOf('const normPath ='),
  ) + text.slice(
    text.indexOf('function buildSessionTree'),
    text.indexOf('function reorderIds'),
  ) + text.slice(
    text.indexOf('const DISK_SEP ='),
    text.indexOf('const countWorkspaces ='),
  ) + text.slice(
    text.indexOf('const groupOrderCompare ='),
    text.indexOf('// rc.1: the shared context menu'),
  ) + '\nreturn { buildTree, buildSessionTree }')()
  const { buildTree, buildSessionTree } = helpers

  const items = [
    { workspaceId: 'a', title: 'web/前端', path: '/home/u/web' },
    { workspaceId: 'b', title: 'api', path: '/home/u/web/api' },
  ]
  // Titles never create the name layer, so with no persisted groups all
  // three strategies differ only in DISK nesting.
  const flat = buildTree(items, 'disk')
  assert.deepEqual(flat.folders, [], 'the title slash creates no group')
  assert.deepEqual(flat.workspaces.map((w) => w.workspaceId), ['a'])
  assert.equal(flat.workspaces[0].leaf, 'web/前端', 'leaf keeps the full title')
  assert.equal(flat.workspaces[0].folderPath, '')
  assert.ok(flat.workspaces[0].sub, 'disk nesting survives')
  assert.equal(flat.workspaces[0].sub.workspaces[0].leaf, 'api')
  // 'slash' drops disk nesting; without explicit groups the rows flatten.
  const slashOnly = buildTree(items, 'slash')
  assert.deepEqual(slashOnly.workspaces.map((w) => w.workspaceId), ['a', 'b'], 'no disk inference')
  assert.deepEqual(slashOnly.folders, [], 'no title-derived folder')
  assert.equal(slashOnly.workspaces[0].sub, null, 'no disk children exist')
  // 'disk-slash' is disk nesting plus the explicit group layer.
  const both = buildTree(items, 'disk-slash')
  assert.deepEqual(both.folders, [], 'still no title-derived folder')
  assert.ok(both.workspaces[0].sub, 'disk nesting survives')

  // Explicit state is the only source of groups, in every mode that shows the
  // name layer.
  const wsGroups = {
    version: 1,
    revision: 1,
    sessionGroups: {},
    sessionMembers: {},
    workspaceGroups: { wg_web: { scopeKey: '', parentId: null, name: 'web', order: 0 } },
    workspaceMembers: { a: { scopeKey: '', groupId: 'wg_web' } },
    migration: {},
  }
  const groupedWs = buildTree(items, 'disk-slash', null, null, wsGroups)
  assert.deepEqual(groupedWs.folders.map((f) => f.id), ['wg_web'])
  assert.equal(groupedWs.folders[0].name, 'web')
  assert.equal(groupedWs.folders[0].workspaces[0].workspaceId, 'a')
  assert.equal(groupedWs.folders[0].workspaces[0].leaf, '前端',
    'a migrated title under the matching group path shows its leaf')
  assert.equal(groupedWs.folders[0].workspaces[0].title, 'web/前端',
    'the host title itself is never rewritten')
  assert.deepEqual(buildTree(items, 'disk', null, null, wsGroups).folders, [], 'disk mode hides groups')
  assert.deepEqual(buildTree(items, 'slash', null, null, wsGroups).folders.map((f) => f.id), ['wg_web'])

  // v0.47.1: the display leaf is compatibility for titles migrated from the
  // old "/" hierarchy. It applies only while the live parentId chain still
  // equals the title prefix; the title stays intact and a slash typed after
  // v0.47.0 (or a group renamed later) keeps the whole string visible.
  const legacyItems = [{ workspaceId: 'legacy', title: 'web/前端/登录', path: '/tmp/legacy' }]
  const legacyGroups = {
    ...wsGroups,
    workspaceGroups: {
      ...wsGroups.workspaceGroups,
      wg_fe: { scopeKey: '', parentId: 'wg_web', name: '前端', order: 0 },
    },
    workspaceMembers: { legacy: { scopeKey: '', groupId: 'wg_fe' } },
  }
  const legacyTree = buildTree(legacyItems, 'disk-slash', null, null, legacyGroups)
  assert.equal(legacyTree.folders[0].folders[0].workspaces[0].leaf, '登录',
    'legacy title under matching groups shows only the leaf')
  assert.equal(legacyTree.folders[0].folders[0].workspaces[0].title, 'web/前端/登录',
    'shortening is display-only')
  const renamedGroups = {
    ...legacyGroups,
    workspaceGroups: {
      ...legacyGroups.workspaceGroups,
      wg_fe: { ...legacyGroups.workspaceGroups.wg_fe, name: '改名' },
    },
  }
  assert.equal(buildTree(legacyItems, 'disk-slash', null, null, renamedGroups)
    .folders[0].folders[0].workspaces[0].leaf, 'web/前端/登录',
  'a renamed group no longer claims the old title prefix')
  const typedItems = [{ workspaceId: 'typed', title: 'custom/name', path: '/tmp/typed' }]
  const typedGroups = { ...wsGroups, workspaceMembers: { typed: { scopeKey: '', groupId: 'wg_web' } } }
  assert.equal(buildTree(typedItems, 'disk-slash', null, null, typedGroups).folders[0].workspaces[0].leaf,
    'custom/name', 'an arbitrary slash is not a legacy title prefix')

  const rows = [
    { id: '1', title: 'proj/设计' },
    { id: '2', title: 'plain' },
  ]
  // The session toggle still decides whether the explicit layer renders.
  const sess = buildSessionTree(rows, false)
  assert.deepEqual(sess.groups, [])
  assert.deepEqual(sess.sessions.map((s) => s.leaf), ['proj/设计', 'plain'])
  // Toggle ON with no persisted groups leaves every row at the root: the
  // title slash no longer groups.
  const ungrouped = buildSessionTree(rows, true)
  assert.deepEqual(ungrouped.groups, [])
  assert.deepEqual(ungrouped.sessions.map((s) => s.id), ['1', '2'])
  const sessGroups = {
    version: 1,
    revision: 1,
    sessionGroups: { sg_proj: { workspaceId: '', parentId: null, name: 'proj', order: 0 } },
    sessionMembers: { 1: { workspaceId: '', groupId: 'sg_proj' } },
    workspaceGroups: {},
    workspaceMembers: {},
    migration: {},
  }
  const grouped = buildSessionTree(rows, true, null, null, null, sessGroups)
  assert.equal(grouped.groups.length, 1)
  assert.equal(grouped.groups[0].name, 'proj')
  assert.deepEqual(grouped.groups[0].sessions.map((s) => s.id), ['1'])
  assert.deepEqual(grouped.sessions.map((s) => s.id), ['2'])

  // The menu mirrors the official ViewOptionsMenu and feature-probes Menu;
  // options that cannot affect the current mode render disabled.
  assert.match(text, /function ViewOptionsMenu/)
  assert.match(text, /typeof ui\.Menu !== 'function'\) return null/)
  assert.match(text, /disabled: groupBy === 'flat'/)
  // v0.15: the workspace slash toggle LEFT this menu (it lives in the settings
  // card now), so the workspace-tree-only disable rule is gone with it.
  assert.doesNotMatch(text, /id: 'workspace-slash'/, 'workspace toggle no longer rides the view menu')
  // Recency ordering is presentational: same-container session hovers are
  // refused instead of drawing a reorder anchor.
  assert.match(text, /if \(orderBy === 'updated'\) \{\n            const sourceGroup = sessionDragGroupIdOf/)
  // alpha.2 retention contract: open goes through the navigation service.
  assert.match(text, /open: \(sessionId\) => \{ uiWorkspace\.openSession\(sessionId\) \}/)
  assert.match(text, /mainSessionIdOf/)
})

/**
 * The add-workspace flow runs the OFFICIAL interaction (v0.12.0): the
 * browser is the owner (open/busy/onPicked/onCancel/onError), the composed
 * picker serves the declared child hole, and a picked directory is adopted
 * with createWorkspace + startSession — the shipped browser's behavior.
 * v0.28.0: a browse Host renders the SHIPPED in-app dialog right in the
 * sidebar — the occupant's component read off the sidebar hole's ledger
 * (the v0.22.0 hero read) — instead of being pointed at the empty-state
 * page; the pointer dialog stays as the floor when the ledger hides the
 * entry.
 */
test('add-workspace flow: official chooser, browse Host renders the shipped dialog in place (v0.28.0)', () => {
  const text = clientText()
  // The affordance probes the composed backend and rides the OFFICIAL chooser;
  // a browse Host opens 'add-flow', which renders the SHIPPED occupant read
  // off the sidebar hole's ledger (never a plugin-built browser — the seat
  // shadowing makes that unrenderable for good).
  assert.match(text, /pickerCapabilityNow\(\)/)
  assert.match(text, /const startAddFlow = \(\) => \{/)
  assert.match(text, /if \(kind === 'browse'\) \{\n              setDialog\(machineAware \? \{ kind: 'add-flow', initialTab: 'remote' \} : \{ kind: 'add-flow' \}\)/)
  assert.match(text, /if \(pickerRefusal\(reason\)\) \{\n                  setDialog\(machineAware \? \{ kind: 'add-flow', initialTab: 'remote' \} : \{ kind: 'add-flow' \}\)/)
  // The ledger read: browserInjected exposes it, the browser consumes it, and
  // the dialog branch renders the occupant with this seat's owner
  // conversation — falling back to the add-guide pointer when absent.
  assert.match(text, /sidebarFlowEntry: \(\) => \{/)
  assert.match(text, /slots\.entries\('sidebar\.workspaces\.directoryFlow'\)/)
  assert.match(text, /pickDirectory, listDirectory, createDirectory,\s*\n\s*sidebarFlowEntry,/)
  assert.match(text, /if \(dialog\.kind === 'add-guide' \|\| dialog\.kind === 'add-flow'\) \{/)
  assert.match(text, /const flowEntry = dialog\.kind === 'add-flow'/)
  assert.match(text, /E\(flowEntry\.component, \{/)
  assert.match(text, /onPicked: \(path\) => \{ setDialog\(null\); if \(path\) adoptDirectory\(String\(path\)\) \}/)
  assert.match(text, /'add\.guide'/, 'the pointer dialog stays as the fallback floor')
  assert.doesNotMatch(text, /DirectoryBrowseDialog|BetterFlow|markPickerBrowse/,
    'the hand-made directory browser must never return')
  // Native Hosts ride the SAME official host service (no custom chooser).
  assert.match(text, /pickDirectory: \(\) => uiWorkspace\.pickDirectory\(\)/)
  // The owner adopts with create + startSession; no parent-group popup.
  assert.match(text, /createWorkspace\(workspaceCreateRequest\(path, accepted\)\)/)
  assert.match(text, /acceptInstallationDirectory: true/)
  assert.match(text, /startSession\(workspace\.workspaceId\)/)
  assert.doesNotMatch(text, /'flow\.parent'|'flow\.picked'|initialParent/,
    'the parent-group popup must not return')
})

/**
 * alpha.4: browse/native surfaces became Component Factories and the shipped
 * hole occupant is a plain DirectoryFlowOutlet that renders 'directory.browser'
 * through the framework-issued renderFactorySlot. Both bw add-workspace paths
 * render that occupant directly, so they must forward the seat; rendering it
 * without one calls undefined and crashes the dialog. The direct component
 * path (alpha.3, entry.inject face) stays untouched.
 */
test('alpha.4: directory flow forwards the renderer factory seat to the shipped outlet', () => {
  const text = clientText()
  const hero = text.slice(text.indexOf('function HeroWorkspacePicker('), text.indexOf('function BetterBrowser('))
  const sidebarStart = text.indexOf("if (dialog.kind === 'add-guide' || dialog.kind === 'add-flow') {")
  const sidebar = text.slice(sidebarStart, text.indexOf("if (dialog.kind === 'ws-preset')", sidebarStart))
  assert.ok(sidebarStart !== -1, 'the add-flow dialog branch exists')
  assert.match(hero, /const renderFactorySlot = props\.renderFactorySlot/)
  assert.match(hero, /const flowSeat = flowFace \|\| \(typeof renderFactorySlot === 'function' \? \{ renderFactorySlot \} : EMPTY_FOLDERS\)/)
  assert.match(hero, /const flowRenderable = flowComponent !== null && \(flowFace !== null \|\| typeof renderFactorySlot === 'function'\)/)
  assert.match(hero, /\.\.\.flowSeat,/)
  assert.match(sidebar, /typeof renderFactorySlot === 'function' \? \{ renderFactorySlot \} : null/)
  assert.match(sidebar, /if \(flowSeat !== null\) \{/)
  assert.match(sidebar, /\.\.\.flowSeat,/)
  assert.doesNotMatch(text, /renderFactorySlot\('directory\.browser'/,
    'bw forwards the seat; it never calls the unified factory itself')
})

/**
 * Issue #20: a workspace with no standing blank still edits its default preset
 * by preparing a workspace MEMBER through the official blank path. BetterBrowser
 * is a module-level component with no `sessions` service in scope, so
 * openWorkspace rides browserInjected from apply() where the service is
 * acquired. A bare `sessions.create` crashed with "sessions is not defined";
 * it also left the new Session orphaned (not a workspace member, invisible),
 * and connectWorkspace alone leaves it hidden (blank rows draw only while current).
 */
test('workspace preset: no blank prepares and reveals the injected workspace blank (issue #20)', () => {
  const text = clientText()
  const start = text.indexOf('const openWorkspacePresetDialog = (payload) => {')
  const end = text.indexOf('// Per-workspace archived visibility (v0.40.0)', start)
  assert.ok(start !== -1 && end > start, 'openWorkspacePresetDialog sits before the archive-filter section')
  const body = text.slice(start, end)
  assert.match(body, /openWorkspace\(raw\.workspaceId, undefined, \{ agentPreset: presetId \}\)/,
    'the no-blank branch prepares and reveals a workspace member through the injected channel')
  assert.doesNotMatch(body, /sessions\.create\(/,
    'the component scope must not reach for a service it cannot see')
  assert.doesNotMatch(body, /createSession\(/,
    'the orphan-prone raw create channel is gone')
  assert.doesNotMatch(body, /connectWorkspace\(/,
    'connectWorkspace alone leaves the blank hidden until reload')
  assert.match(text, /archiveSession, archiveAllSessions, openWorkspace, createWorkspace, pinSession,/,
    'BetterBrowser destructures the workspace blank channel')
  assert.match(text, /openWorkspace: \(workspaceId, beforeOpen, options\) => uiWorkspace\.openWorkspace\(workspaceId, beforeOpen, options\)/,
    'browserInjected exposes the official workspace blank navigation channel')
  assert.match(text, /hasBlank: dialog\.hasBlank/,
    'the preset dialog learns whether a standing blank exists')
  assert.match(body, /reason instanceof Error \? reason\.message : String\(reason \|\| 'session create failed'\)/,
    'a SessionCreateError lands in the dialog as an inline refusal')
})


/**
 * Context menu (v0.14.0): mirrors the OFFICIAL row menus item-for-item —
 * same ids, icons, danger semantics, and the official 'workspace'
 * dictionary COPY bound at apply time so upstream rewording follows
 * without a release. Customize appearance appends after a separator; the
 * session archive entry is deliberately NOT destructive (official
 * semantics), and the menu renders through the official primitives Menu.
 */
test('context menu: official alignment via the workspace dictionary (0.14.0)', () => {
  const text = clientText()
  assert.match(text, /ctx\.locale\.bind\('workspace'\)/, 'binds the official dictionary')
  assert.match(text, /let officialT = null/)
  assert.match(text, /officialT,/)
  // Menu entries follow official ids, icons, and danger semantics; the
  // v0.20.0 mirror (pin/rename/fork/archive-unarchive) reads the official
  // dictionary through the params-aware official() wrapper.
  assert.match(text, /ot\('delete\.workspace'\)/)
  assert.match(text, /official\('menu\.fork', t\('menu\.fork'\)\)/)
  assert.match(text, /official\('menu\.archiveSession', t\('menu\.archive'\)\)/)
  assert.match(text, /official\('menu\.unarchiveSession', t\('menu\.archive'\)\)/)
  assert.match(text, /official\(pinned \? 'menu\.unpinSession' : 'menu\.pinSession'/)
  assert.match(text, /official\('rename', t\('menu\.rename'\)\)/)
  assert.match(text, /icon\('IconArchiveOutline20', 16\)/)
  assert.match(text, /icon\('IconTrashOutline16', 16\), danger: true/)
  // The archive entry must NOT be destructive (official Rows.tsx comment).
  assert.match(text, /deliberately NOT styled destructive/)
  // Rendered through the official primitives Menu, positioned by the event.
  assert.match(text, /typeof ui\.Menu === 'function'\) \? E\(ui\.Menu/)
  assert.match(text, /anchorPoint: \{ x: ctx\.x, y: ctx\.y \},/)
  // Dual host lines: 0.3.x positions from the point, 0.2.2-rc.x from the rect.
  assert.match(text, /getAnchorRect: \(\) => new DOMRect\(ctx\.x, ctx\.y, 0, 0\)/,
    '0.2.2-rc.x still positions the row menu from the rect predicate')
  // dsh 0.2.1-alpha.5's fifth official entry rides after archive (order 450):
  // the clipboard write is feature-probed on the host primitive, so the whole
  // row hides where the primitives lack it.
  assert.match(text, /official\('menu\.sessionId', t\('menu\.sessionId'\)\)/)
  assert.match(text, /id: 'copy-id',/)
  assert.match(text, /icon\('IconCopyOutlineRegular', 16\)/)
  assert.match(text, /typeof ui\.writeClipboard === 'function' \? \[\{\n\s*id: 'copy-id',/)
  // The bw-only entries ride after a separator.
  assert.match(text, /id: 'customize', label: t\('custom\.title'\), icon: icon\('IconPersonalizationOutline16', 16\)/)
})

/**
 * Official 0.1.7 mirror (v0.20.0): the session-action surface follows the
 * shipped row entries — pin/rename/fork/archive(-unarchive) in official
 * order, the stop-and-archive confirmation on the Host refusal, the
 * archived-filter view option, pinned-row fronting, and the two settings
 * gates (right-click trigger vs the official-style "..." button, row hover
 * buttons). Also guards the single rc.1 status source and the icon-name
 * generation fallback that keeps retired glyph spellings rendering.
 */
test('official mirror: pin/archive surface, archived filter, gates, status migration (v0.20.0)', () => {
  const text = clientText()
  // One status source on rc.1: useSessionStatus, with summary
  // fields filling whatever it does not carry.
  assert.match(text, /useSessions, useSessionStatus, useWorkspaces,/)
  assert.match(text, /statusMap = typeof useSessionStatus === 'function' \? useSessionStatus\(s => s\) : null/)
  assert.match(text, /pending: visiblePendingKind\(st && st\.pendingInteraction && st\.pendingInteraction\.kind\)/)
  assert.equal((text.match(/completed: unreadOf[(]statusMap, st, summary[)]/g) || []).length, 2, 'session status builders only; workspace recency map removed in v1.0.0')
  // Pin/unpin/unarchive reach the injected face feature-probed; archive
  // passes the stopActivity hop through for the confirmation flow.
  assert.match(text, /pinSession: typeof uiWorkspace\.pinSession === 'function'/)
  assert.match(text, /unpinSession: typeof uiWorkspace\.unpinSession === 'function'/)
  assert.match(text, /unarchiveSession: typeof uiWorkspace\.unarchiveSession === 'function'/)
  assert.match(text, /archiveSession: \(sessionId, options\) => uiWorkspace\.archiveSession\(sessionId, options\)/)
  assert.match(text, /reason\.name === 'WorkspaceArchiveError'/)
  assert.match(text, /stopActivity: true/)
  // The archived filter mirrors the official ArchivedFilter semantics and
  // lives in the view store next to groupBy/orderBy.
  assert.match(text, /if \(archivedFilter === 'show'\) return true/)
  assert.match(text, /if \(archivedFilter === 'only'\) return !!archived/)
  assert.match(text, /setArchivedFilter: \(d, value\)/)
  // Pinned rows front their section (official sectionMembers partition) and
  // archived rows never open or drag.
  assert.match(text, /const pinnedPartition = \(rows\)/)
  assert.match(text, /pinnedSet\.has\(id\) && !archivedSet\.has\(id\)/)
  assert.match(text, /dragEvents: workspaceId && !session\.archived \? sessionDragEvents/)
  // The settings gate: the hover quick buttons (absent key = enabled). The
  // right-click menu is the only ctx trigger since the in-row "..."
  // affordances retired — session row (v0.35.0) and workspace row (v0.35.1):
  // no onMenu prop, no ellipsis icon, no sessionMenu setting anywhere.
  assert.match(text, /rowActionsEnabled = prefsMap\.rowActions !== false/)
  assert.match(text, /quick: rowActionsEnabled/)
  assert.doesNotMatch(text, /sessionMenuEnabled/)
  assert.doesNotMatch(text, /'settings\.sessionMenu/)
  assert.doesNotMatch(text, /IconEllipsisOutline16/)
  assert.doesNotMatch(text, /function WorkspaceRow\(\{ workspace, depth, count, sessionsOpen, onToggle, onStart, onMenu,/)
  // v0.35.2 (issue #14): rename tiers, cheapest first — open rows borrow the
  // retained binding directly, closed rows go through manager.rename ("without
  // opening its history"), and the public sessions.using path is the
  // last-resort fallback (slow but always legal).
  assert.match(text, /const manager = sessions\.manager/)
  assert.match(text, /typeof manager\.rename === 'function'/)
  assert.match(text, /await manager\.rename\(sessionId, title\)/)
  const tierFast = text.indexOf('const face = binding ? binding.session : undefined')
  const tierMgr = text.indexOf('typeof manager.rename === \'function\'')
  const tierUsing = text.indexOf('(reference) => reference.binding.session.rename(title)')
  assert.ok(tierFast !== -1 && tierMgr !== -1 && tierUsing !== -1, 'all three rename tiers present')
  assert.ok(tierFast < tierMgr && tierMgr < tierUsing, 'rename tier order: binding < manager < using')
  // The view options menu rides the OFFICIAL dictionary for the filter
  // section and hides it entirely where the host lacks the keys.
  assert.match(text, /official\('filterBy\.label'\)/)
  assert.match(text, /hasFilter \? \[/)
  // Icon-set generation fallback: pre-0.1.7 pixel-suffix names resolve to
  // the Regular/Medium spellings before degrading to null.
  assert.match(text, /if \(ui\[base \+ 'Regular'\]\) return base \+ 'Regular'/)
  assert.match(text, /const C = ui\[resolveIconName\(name\)\]/)
})

/**
 * dsh 0.2.1-alpha.5 mirror (v0.30.0): the session-id menu row reports through
 * the official primitives Toast when the host ships it (body portal, official
 * look) and falls back to the plugin's own chip otherwise; the quota's
 * always-visible set follows the official attention semantics (see the issue
 * round test).
 */
test('copy-session-id notice: official toast or fallback chip (v0.30.0)', () => {
  const text = clientText()
  // Feature probes, both directions.
  assert.match(text, /const officialToast = typeof ui\.Toast === 'function' \? ui\.Toast : null/)
  assert.match(text, /id === 'copy-id' && typeof ui\.writeClipboard === 'function'/)
  // Official wiring: copied === true is success, everything else fails.
  assert.match(text, /ok: copied === true/)
  // The official path keys on seq; the fallback chip rides the fork-notice
  // styling with its own close button; both self-dismiss (onDone / cap).
  assert.match(text, /key: 'bw-copy-' \+ copyNotice\.seq/)
  assert.match(text, /tone: copyNotice\.ok \? 'success' : undefined/)
  assert.match(text, /onDone: \(\) => setCopyNotice\(null\)/)
  assert.match(text, /\(copyNotice && !officialToast\)\n\s*\? E\('div', \{ className: 'bw-toast', role: 'status' \}/)
  assert.match(text, /onClick: \(\) => setCopyNotice\(null\),/)
  // Copy rides the official dictionary with the aligned local fallback, for
  // both outcomes.
  assert.match(text, /officialText\(copyNotice\.ok \? 'toast\.sessionIdCopied' : 'toast\.sessionIdCopyFailed',/)
  // Dictionary: all three keys are local (the official dictionary may not
  // carry copy keys) — zh carries them and the key-set test pins the other 20.
  const zhKeys = text.slice(text.indexOf('const zh = {'), text.indexOf('const en = {'))
  assert.match(zhKeys, /'menu\.sessionId': '复制 Session ID',/)
  assert.match(zhKeys, /'toast\.sessionIdCopied': 'Session ID 已复制',/)
  assert.match(zhKeys, /'toast\.sessionIdCopyFailed': '复制失败，请重试',/)
})

/**
 * Issue round v0.21.0: four reports, one release. #9's two defects (the
 * missing ./package.json export that kept the client half out of the desktop
 * boot graph, and the customize-dialog icon pick that overwrote itself),
 * #6's collapsible Ungrouped block, #7's tri-state grouping wired to BOTH
 * faces, and #8's progressive session listing.
 */
test('issue round: exports fix, icon pick, ungrouped fold, tri-state, quota (v0.21.0)', () => {
  const text = clientText()
  // #9-1: desktop module discovery resolves <pkg>/package.json through the
  // exports map; without this row the client half never enters the boot
  // graph (ERR_PACKAGE_PATH_NOT_EXPORTED, silently swallowed).
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.exports['./package.json'], './package.json', 'the manifest subpath is exported')
  // #9-2: the dialog fallback only FILLS the field readAppearance drops —
  // a fresh pick must always win over it.
  assert.match(text, /icon: patch\.icon \|\| prev\.icon \|\| 'solid'/)
  assert.doesNotMatch(text, /icon: prev\.icon \|\| 'solid'/)
  // #6: the Ungrouped bucket folds like a group row; search keeps it open.
  assert.match(text, /const open = searching \|\| filtering \|\| ungroupedOpen/)
  assert.match(text, /setUngroupedOpen\(!open\)/)
  // #7: the menu section and the settings segmented control write the ONE
  // store key through the same action; buildTree speaks all three modes and
  // slash-only skips the disk parent map entirely.
  assert.match(text, /id: 'ws-disk-slash'/)
  assert.match(text, /onWsGroupPick\(id\.slice\(3\)\)/)
  const wsGroupSeg = text.slice(text.indexOf("segSetting(t('settings.workspaceGroup')"), text.indexOf("segSetting(t('settings.workspaceGroup')") + 420)
  assert.match(wsGroupSeg, /\['slash', t\('viewOptions\.wsBySlash'\)\]/)
  assert.match(wsGroupSeg, /callAction\('setWorkspaceGroupMode', value\)/)
  assert.match(text, /const diskParentOf = diskOn \? diskParentMapOf\(list\) : new Map\(\)/)
  assert.match(text, /d\.workspaceTitleSlash = d\.workspaceGroupMode !== 'disk'/, 'the legacy boolean rides along for downgrades')
  // #8: the quota skips blank/running/subagent/pinned rows (v0.30.0: plus the
  // official attention window — pending/completed/current stay visible within
  // the first 50 non-blank rows, the shipped watermark's auto cap); the
  // overflow row rides the legacy sessions.expand copy; search bypasses the
  // quota.
  assert.match(text, /row\.blank \|\| row\.running \|\| row\.subagents > 0 \|\| row\.pinned/)
  assert.match(text, /const SESSION_ATTENTION_WINDOW = 50/)
  assert.match(text, /row\.pending \|\| row\.completed \|\| row\.id === currentId/)
  assert.match(text, /limitSessionsForRender\(full, sessionLimit, searching \|\| filtering \|\| extra === Infinity, currentId, extra, countActive\)/)
  assert.match(text, /t\('sessions\.expand', \{ n: limited\.hidden \}\)/)
})

/**
 * Group discoverability (v0.15.0): a row could always be grouped by retyping
 * its title, but nothing in the UI said so — no "new group" affordance, and
 * drag-into-group only worked once a group already existed. The header button
 * + drop slot and the menu entry funnel into one dialog, and grouping stays a
 * name projection: no empty group container, no new store key.
 */
test('workspace overflow progressively shows five rows, then offers one local reset', () => {
  const source = read('src/client.js')
  const slice = (start, finish) => {
    const a = source.indexOf(start)
    const b = source.indexOf(finish, a)
    assert.ok(a >= 0 && b > a, start)
    return source.slice(a, b)
  }
  const hasActiveQuota = source.includes('countActive, extra = 0')
  const render = new Function('state', 'workspace', 'options', `
    const { countActive, searching, filtering = false, sessionLimit } = options;
    const currentId = undefined, normalizedQuery = 'history';
    const limitLifted = state.lifted;
    const setLimitLifted = apply => { state.lifted = apply(state.lifted) };
    const sessionsOpenOf = () => true;
    const visibleSessionsOf = workspace => workspace.rows;
    const sessionSlash = false, sessFolders = {};
    const buildSessionTree = sessions => ({ sessions, groups: [] });
    const getGroupState = () => ({});
    const groupMemberIds = new Map()
    const hideFilteredSessionGroups = tree => tree;
    const sessionGroupOrderMap = {}, sessionGroupOpen = () => true;
    const renderSessionRow = session => session.title;
    const hasDeclared = () => false;
    const E = (tag, props, label) => ({ tag, props, label });
    const t = (key, args) => [key, args?.n];
    ${slice('const SESSION_PREVIEW_STEP', hasActiveQuota ? 'function SessionLimitField' : 'const createViewStore')}
    ${slice('const renderSessionTree =', 'const renderSessionRow =')}
    return renderSessionTree(workspace, 0);
  `)
  const make = (id, total, protectedRows = 0) => ({ workspaceId: id, rows: Array.from({ length: total }, (_, n) => ({
    id: id + ':' + n, title: 'history ' + n, pinned: n < protectedRows,
  })) })
  for (const countActive of hasActiveQuota ? [false, true] : [false]) {
    const state = { lifted: {} }
    const options = { countActive, searching: false, sessionLimit: 2 }
    const parent = make('parent', 19, 4), sibling = make('sibling', 13)
    const initial = countActive ? 4 : 6
    const draw = (workspace = parent) => render(state, workspace, options)
    const titles = workspace => draw(workspace).filter(row => typeof row === 'string')
    const button = workspace => draw(workspace).find(row => row?.tag === 'button')
    const expect = (count, label, remaining) => {
      assert.equal(titles().length, count)
      assert.deepEqual(button().label, [label, remaining])
      assert.equal(button().props['aria-expanded'], label === 'sessions.collapse')
    }
    expect(initial, 'sessions.expand', 19 - initial)
    button().props.onClick()
    expect(initial + 5, 'sessions.expand', 19 - initial - 5)
    button(sibling).props.onClick()
    assert.equal(titles(sibling).length, 7)
    button().props.onClick()
    expect(initial + 10, 'sessions.expand', 19 - initial - 10)
    button().props.onClick()
    expect(19, 'sessions.collapse', undefined)
    parent.rows.push({ id: 'new', title: 'history 19' })
    expect(20, 'sessions.collapse', undefined)
    button().props.onClick()
    expect(initial, 'sessions.expand', 20 - initial)
    assert.equal(titles(sibling).length, 7)
    options.sessionLimit = 0
    assert.equal(titles().length, 20)
    assert.equal(button(), undefined)
    if (hasActiveQuota) {
      options.sessionLimit = 2
      options.searching = true
      assert.equal(titles().length, 20)
      assert.equal(button(), undefined)
    }
  }
})


test('group move: one shared menu entry on every row kind, one dialog for both entry paths', () => {
  const text = clientText()
  // One shared item object, gated PER NAME LAYER (v0.15): a workspace row
  // offers "move to group" only while "/" grouping is on for workspaces, a
  // session row while its own layer is on. The two switches are independent —
  // a disk-only workspace tree must not promise a container it cannot render.
  assert.match(text, /const groupItem = \{ id: 'move-group', label: t\('menu\.moveToGroup'\)/, 'shared group item')
  assert.match(text, /const wsGroupItems = workspaceSlash \? \[groupItem\] : \[\]/, 'workspace rows gate on the workspace layer')
  assert.match(text, /const sgroupItems = sessionSlash \? \[groupItem\] : \[\]/, 'session rows gate on the session layer')
  assert.equal((text.match(/\.\.\.wsGroupItems,/g) || []).length, 2, 'workspace + folder branches')
  assert.equal((text.match(/\.\.\.sgroupItems,/g) || []).length, 2, 'session + session-group branches')
  assert.ok(text.includes("if (dialog.kind === 'group-move') return E(GroupDialog"))
  assert.ok(text.includes('function GroupDialog({ options, onConfirm, onClose, t })'))
  assert.ok(text.includes('onConfirm: destination => submitGroupMove(dialog.target, destination)'))
})

test('group move: the header "New group" button doubles as the drop slot', () => {
  const text = clientText()
  // v0.17.0: the button is an ICON now and its label tracks the live layers.
  assert.match(text, /'aria-label': newGroupLabel\(\)/, 'header button is labelled by the live layers')
  assert.match(text, /const newGroupLabel = \(\) => \(workspaceSlash && sessionSlash \? t\('group\.new\.both'\)/, 'both layers live -> "session or workspace"')
  assert.ok(text.includes("icon('IconLayersOutlineRegular', 16) || icon('IconFolderOpen16', 16)"))
  assert.ok(text.includes("(workspaceSlash || sessionSlash) ? toolbarHint(newGroupLabel(), E('button'"))
  assert.match(text, /'data-bw-drop-key': 'newgroup'/, 'the header button is the imperative drop target')
  // The slot refuses rows whose layer is off — while hovering AND on drop.
  assert.match(text, /if \(drag\.kind === 'workspace' && !workspaceSlash\) return/, 'hover refused on a disk-only workspace layer')
  assert.match(text, /if \(\(drag\.kind === 'workspace' && !workspaceSlash\) \|\| \(\(drag\.kind === 'session' \|\| drag\.kind === 'sgroup'\) && !sessionSlash\)\) \{/, 'drop refused on a disabled layer (sessions and session groups share the session layer)')
  assert.match(text, /setDragOver\(\{ kind: 'newgroup' \}, event\)/, 'drag over the button marks the new-group target')
  assert.ok(text.includes("setDialog({ kind: 'group-move', target })"))
  // v0.17.0: the header click opens the NEW-group dialog, not the move picker.
  assert.match(text, /setDialog\(\{ kind: 'group-new', layer: defaultNewGroupLayer\(\) \}\)/, 'header opens the new-group dialog')
  assert.match(text, /const defaultNewGroupLayer = \(\) => \(workspaceSlash && !sessionSlash \? 'workspace' : 'session'\)/, 'a disk-only host defaults to the session layer')
  assert.ok(text.includes('options: movePlanOf(dialog.target).options'))
  assert.match(text, /\.bw-drop-into-strong\{outline:2px solid var\(--dsw-alias-brand-primary/, 'drop highlight')
})

test('v0.47.0: move-to-group writes membership, never titles', () => {
  const text = clientText()
  const start = text.indexOf('const submitGroupMove = async (target, destination) =>')
  const end = text.indexOf('/* ------------------------- drag & drop --------------------------')
  assert.ok(start !== -1 && end > start, 'submitGroupMove sits before the drag section')
  const body = text.slice(start, end)
  // The dialog input is a group NAME, not a path: it is resolved (or created)
  // inside the target scope, then assigned. '/' is ordinary text.
  assert.ok(body.includes('options.some(row => row.id === groupId)'))
  assert.ok(body.includes("{ type: 'assignSession', sessionId, workspaceId: scope, groupId }"))
  assert.ok(body.includes("{ type: 'assignWorkspace', workspaceId: target.id, groupId }"))
  assert.ok(body.includes("{ type: 'moveGroup', groupId: target.groupId, parentId: groupId }"))
  assert.doesNotMatch(body, /split\(|ensureGroupPath/)
  assert.doesNotMatch(body, /renameWorkspace|renameByUser|splitTitleSegs|retitleGroupMember/,
    'moving never rewrites a title')
})

/**
 * Rename tiers: the public binding face for an OPEN session, the documented
 * PRIVATE BRIDGE (sessions.manager.rename) for a closed one, and the public
 * using() retention contract as the slow fallback. The private field is the
 * only way to rename a closed session without loading its whole history.
 */
test('session rename: binding, private manager bridge, public using fallback', () => {
  const text = clientText()
  const start = text.indexOf('const renameSession = async (sessionId, title) =>')
  const end = text.indexOf('const forkSession = (sessionId)')
  assert.ok(start !== -1 && end > start, 'renameSession sits before forkSession')
  const body = text.slice(start, end)
  assert.match(body, /typeof sessions\.binding === 'function' \? sessions\.binding\(sessionId\) : undefined/, 'the public binding face is probed')
  assert.match(body, /face\.rename\(title\)/, 'open sessions rename through the binding face')
  assert.match(body, /const manager = sessions\.manager/, 'the private manager bridge is still reached')
  assert.match(body, /typeof manager\.rename === 'function'/, 'the bridge is feature-probed')
  assert.match(body, /sessions\.using\(/, 'the public slow path stays as fallback')
  assert.match(body, /source: 'workspaceOperation'/, 'the fallback keeps the explicit retention source')
  assert.match(body, /throw new Error\('session rename is unavailable on this host'\)/, 'fails loud when no contract exists')
})

/**
 * The current session comes from the mainView retention source only: rc.1
 * SessionListState carries ids/byId/phase and no `current` wire field.
 */
test('current session: mainView retention decides (both host generations)', () => {
  const text = clientText()
  const start = text.indexOf('const mainSessionIdOf = (list, walksLineage) => {')
  const end = text.indexOf('const DEFAULT_WORKSPACE_TITLE')
  assert.ok(start !== -1 && end > start, 'mainSessionIdOf sits before DEFAULT_WORKSPACE_TITLE')
  const { mainSessionIdOf } = new Function(text.slice(start, end) + '\nreturn { mainSessionIdOf }')()

  assert.equal(mainSessionIdOf({ byId: { a: { id: 'a' }, b: { id: 'b', retainedBy: { mainView: 1 } } } }, false), 'b')
  assert.equal(mainSessionIdOf({ byId: { a: { id: 'a' }, b: { id: 'b', retainedBy: { mainView: 1 } } } }, true), 'b')
  // Nothing open (or no list at all): undefined, never a throw.
  assert.equal(mainSessionIdOf({ byId: { a: { id: 'a' } } }, false), undefined)
  assert.equal(mainSessionIdOf({ byId: { a: { id: 'a' } } }, true), undefined)
  assert.equal(mainSessionIdOf({ byId: {} }, true), undefined)
  assert.equal(mainSessionIdOf(null, true), undefined)
  // The wire field is gone: a stray `current` must not resurrect the highlight.
  assert.equal(mainSessionIdOf({ byId: { a: { id: 'a' } }, current: 'a' }, true), undefined)

  // 0.2.2-rc.x: currentRowSessionId is the first mainView-retained row itself,
  // even when that row is a subagent (the old host has no side origin).
  // 0.3.0-rc.1: subagent and side rows are retained under mainView but belong
  // to their parent's row; walk parentId like currentRowSessionId.
  const chain = {
    byId: {
      s: { id: 's', origin: 'side', parentId: 'sub', retainedBy: { mainView: 1 } },
      sub: { id: 'sub', origin: 'subagent', parentId: 'root' },
      root: { id: 'root', retainedBy: { mainView: 1 } },
    },
  }
  assert.equal(mainSessionIdOf(chain, false), 's', 'the legacy host keeps the first retained row')
  assert.equal(mainSessionIdOf(chain, true), 'root', 'the rc.1 host walks to the real row')
  // A malformed cycle stops at the last visited row instead of looping.
  const cycle = {
    byId: {
      a: { id: 'a', origin: 'side', parentId: 'b', retainedBy: { mainView: 1 } },
      b: { id: 'b', origin: 'side', parentId: 'a' },
    },
  }
  assert.equal(mainSessionIdOf(cycle, true), 'a')

  assert.match(text, /summary\.origin === 'subagent' \|\| summary\.origin === 'side'/,
    'side sessions stay out of the visible session list')
  assert.doesNotMatch(text.slice(start, end), /list\.current/, 'mainSessionIdOf never reads the removed wire field')
  assert.match(text, /\[list \? list\.byId : null\]/, 'currentId memo watches byId only')

  // The render path passes the probed generation into the pure helper; the
  // probe accepts the colon service and the older dotted alias.
  assert.match(text, /hostWalksParentLineage = \['uiSession:sessionStatus', 'uiSession\.sessionStatus'\]\.some\(/,
    'apply probes both status service names for the host generation')
  assert.match(text, /mainSessionIdOf\(list, hostWalksParentLineage\)/,
    'the render path passes the probed generation in')
})

/**
 * v0.15: the workspace NAME layer became opt-in. Fresh installs render the
 * official disk folders only; a browser that already ran the 0.13 view options
 * keeps whichever value it stored; a pre-0.13 snapshot — which grouped by "/"
 * by default with no switch to turn it off — stays ON, so upgrading never
 * silently reorganizes a tree someone already lives in. Hydration replaces the
 * whole state and only runs when a snapshot exists, which is exactly what
 * makes those three cases separable from one read (no migration pass).
 */
test('workspace "/" grouping: opt-in default, pre-0.13 snapshots stay on', () => {
  const text = clientText()
  assert.match(text, /workspaceGroupMode: 'disk-slash', sessionTitleSlash: true, workspaceTitleSlash: true, ungroupedOpen: true/, 'init shows disk nesting plus explicit groups')
  assert.match(text, /orderBy: null, sessionPosition: 'after', archivedFilter: null/, 'child workspaces precede sessions by default')
  assert.match(text, /const workspaceSlashOf = \(value\) => value === undefined \? true : value === true/, 'tri-state read')
  const start = text.indexOf('const workspaceSlashOf = (value) =>')
  const end = text.indexOf('\n', start)
  const { workspaceSlashOf } = new Function(text.slice(start, end) + '\nreturn { workspaceSlashOf }')()
  assert.equal(workspaceSlashOf(undefined), true, 'a pre-0.13 snapshot keeps grouping (upgrade must not reorganize)')
  assert.equal(workspaceSlashOf(true), true, 'explicit on')
  assert.equal(workspaceSlashOf(false), false, 'explicit off')

  // v0.21.0 (issue #7): the strategy is TRI-STATE and lives in BOTH faces —
  // the view menu section and the settings card segmented control write the
  // one store key, so they can never disagree.
  const modeStart = text.indexOf('const workspaceGroupModeOf = (mode, legacySlash) =>')
  const modeEnd = text.indexOf('const limitSessionsForRender', modeStart)
  const { workspaceGroupModeOf } = new Function('workspaceSlashOf', text.slice(modeStart, modeEnd) + ' return { workspaceGroupModeOf }')(workspaceSlashOf)
  assert.equal(workspaceGroupModeOf('slash', false), 'slash', 'a persisted mode always wins')
  assert.equal(workspaceGroupModeOf(undefined, true), 'disk-slash', 'legacy on migrates to disk+slash')
  assert.equal(workspaceGroupModeOf(undefined, false), 'disk', 'legacy off migrates to disk-only')
  assert.equal(workspaceGroupModeOf(undefined, undefined), 'disk-slash', 'a pre-0.13 snapshot keeps grouping')
  assert.doesNotMatch(text, /id: 'workspace-slash'/, 'still gone from the view menu')
  assert.doesNotMatch(text, /t\('settings\.workspaceSlash'\)/, 'the retired switch copy is gone')
  assert.match(text, /id: 'ws-disk-slash'/, 'the menu carries the tri-state section')
  assert.match(text, /t\('settings\.workspaceGroup'\)/, 'carried by the settings card')
  const wsGroupCardSeg = text.slice(text.indexOf("segSetting(t('settings.workspaceGroup')"), text.indexOf("segSetting(t('settings.workspaceGroup')") + 420)
  assert.match(wsGroupCardSeg, /\['disk-slash', t\('viewOptions\.wsByDiskSlash'\)\]/, 'the card carries disk-slash option')
  assert.match(wsGroupCardSeg, /callAction\('setWorkspaceGroupMode', value\)/, 'the card writes the store key')
  // Same strategy read on both surfaces: a mismatch would show the switch in
  // one state and render the tree in the other.
  assert.match(text, /workspaceGroupModeOf\(useStore\(s => s\.workspaceGroupMode\), useStore\(s => s\.workspaceTitleSlash\)\)/, 'tree normalises workspaceGroupMode through workspaceGroupModeOf')
  const cardWsSlice = text.slice(text.indexOf('function BetterWorkspaceSettings('), text.indexOf('/* --------- settings → plug-ins card'))
  assert.match(cardWsSlice, /useStore\(s => s\.workspaceGroupMode\)/, 'card reads the same store key as the tree')
  assert.match(cardWsSlice, /workspaceGroupMode = workspaceGroupModeOf\(wsGroupModeRaw, wsTitleSlashRaw\)/, 'card normalises through workspaceGroupModeOf')
})

/**
 * v0.47.0: a workspace drag carries the PERSISTED group id, never a path
 * derived from its title. With explicit groups a drop is a membership change
 * or a pure registry reorder, so no title is ever rewritten to make a row
 * "belong" somewhere.
 */
test('v0.47.0: workspace drag source carries the persisted group id', () => {
  const text = clientText()
  const start = text.indexOf('const workspaceDragEvents = (workspace) => ({')
  const end = text.indexOf('onDragEnd:', start)
  assert.ok(start !== -1 && end > start, 'workspaceDragEvents sits before onDragEnd')
  const body = text.slice(start, end)
  assert.match(body, /groupId: workspace\.groupId \|\| null/, 'the source records the group id')
  assert.match(body, /folderPath: workspace\.groupId \|\| ''/, 'folderPath mirrors the id for legacy readers')
  assert.match(body, /levelKey: workspace\.levelKey \|\| ''/, 'the level key stays for sibling reorders')
  assert.match(body, /disk: diskParentMap\.get\(workspace\.workspaceId\)/, 'disk ancestry is an official fact')
  assert.doesNotMatch(body, /splitPlainSegs|sourceFolder|title\s*\.\s*split/, 'no title parsing in the drag source')
})

test('group move shows destinations directly; preset dropdown keeps the themed Menu', () => {
  const text = clientText()
  assert.match(text, /function MenuPicker\(\{ options, value, onPick, placeholder, chevronOnly, title, t \}\)/, 'one shared picker')
  assert.match(text, /const menuReady = typeof ui\.Menu === 'function'/, 'the primitives are probed')
  assert.match(text, /selectedId: current === null \? undefined : String\(current\.value\)/, 'the current row is checked')
  assert.match(text, /className: cls\('bw-menu-block', chevronOnly && 'bw-menu-inline'\)/, 'the wrapper width follows the shape')
  assert.ok(text.includes("t('group.move.empty')"))
  assert.ok(text.includes("'aria-pressed': selected === row"))
  assert.ok(text.includes("'aria-label': t('group.pick')"))
  const preSettings = text.slice(0, text.indexOf('function BetterWorkspaceSettings('))
  assert.equal((preSettings.match(/E\('select', \{/g) || []).length, 1, 'only the preset picker fallback outside settings')
  assert.match(text, /className: 'bw-select', value: tabRows/, 'tabRows uses a settings-only row-count select')
  assert.doesNotMatch(text, /E\('datalist'/, 'the datalist is gone')
  assert.doesNotMatch(text, /list: 'bw-group-paths'/, 'no field is wired to a native suggestion list')
})

/**
 * The official "workspace" grouping mode (v0.13) rendered every row WITHOUT A
 * NAME: it handed the raw WorkspaceView to renderWorkspaceEntry, and a raw item
 * carries no leaf field — the exact field WorkspaceRow renders as its label
 * (the title it also passes is only the tooltip). The tree path fills leaf
 * while building, so only this flat path lost it. Reported 2026-09-19.
 */
test('official "workspace" grouping: flat rows carry a label', () => {
  const text = clientText()
  assert.match(text, /renderWorkspaceEntry\(\{ workspace: flatWorkspaceEntry\(workspace\) \}, 0, wsPulseOf\(workspace\)\)/, 'the flat mode builds a labelled entry')
  // The bare { workspace } form stays CORRECT on the tree path — those entries
  // carry a leaf by construction. What must never come back is the raw form
  // over `items`, which has none.
  assert.doesNotMatch(text, /for \(const workspace of items \|\| \[\]\) bodyRows\.push\(\.\.\.renderWorkspaceEntry\(\{ workspace \}/, 'the flat branch never hands over a raw item again')
  // Drive the real helper: the two slices supply basename, its one dependency.
  const baseStart = text.indexOf('const basename = ')
  const baseEnd = text.indexOf('\n    }\n', baseStart) + 6
  const flatStart = text.indexOf('const flatWorkspaceEntry = ')
  const flatEnd = text.indexOf('function buildTree')
  assert.ok(baseStart !== -1 && baseEnd > baseStart && flatStart !== -1 && flatEnd > flatStart, 'both helpers located')
  const { flatWorkspaceEntry } = new Function(
    text.slice(baseStart, baseEnd) + '\n' + text.slice(flatStart, flatEnd) + '\nreturn { flatWorkspaceEntry }')()
  // The FULL title is the label: this mode renders no name groups, so a slash
  // has nothing to group into and must stay in the text.
  assert.equal(flatWorkspaceEntry({ workspaceId: 'w', title: 'web/前端', path: '/a/b' }).leaf, 'web/前端')
  // Same fallback chain the tree path uses when the title is empty.
  assert.equal(flatWorkspaceEntry({ workspaceId: 'w', title: '', path: '/a/b' }).leaf, 'b')
  assert.equal(flatWorkspaceEntry({ workspaceId: 'w', path: '' }).leaf, 'w')
  assert.equal(flatWorkspaceEntry({ workspaceId: 'w', title: 'x' }).folderPath, '')
})




/**
 * Declared-empty groups (v0.17.0). A group used to be a pure projection of "/"
 * in member titles, so a member-less one could not be represented at all and
 * "create a group" had nothing to write. The store gained a `folders` bag for
 * the declaration; these tests drive the real reducer and the real tree walk.
 */
test('v0.47.0: group records own create/rename/delete, memberships own placement', () => {
  const text = clientText()
  // The UI no longer writes the old declared-path bags: every action is one
  // explicit op against the host group store.
  assert.doesNotMatch(text, /actions\.addFolder|actions\.removeFolder/,
    'no UI path declares a group through the legacy folder bags')
  assert.match(text, /\{ type: 'createGroup', kind, workspaceId: scope/, 'session group create')
  assert.match(text, /\{ type: 'createGroup', kind, scopeKey: scope/, 'workspace group create')
  assert.match(text, /commitGroupOps\(\[\{ type: 'renameGroup', groupId, name \}\]\)/, 'rename changes only the record name')
  assert.match(text, /commitGroupOps\(\[\{ type: 'deleteGroup', groupId: dialog\.groupId \}\]\)/, 'folder delete removes the record')
  assert.match(text, /commitGroupOps\(\[\{ type: 'deleteGroup', groupId: dialog\.target\.id \|\| dialog\.target\.path \}\]\)/, 'session-group delete removes the record')
  // The store's delete lifts children and members; nothing here deletes a
  // session or a workspace.
  assert.match(text, /sessionGroupsOf\(getGroupState\(\), workspace\.workspaceId\)\.length === 0/,
    'empty session workspaces still short-circuit unless real group records exist')
})

test('v0.47.0: a member-less group still renders', () => {
  const text = clientText()
  assert.doesNotMatch(text, /hasDeclared|explicitSegsOf/, 'the old title-projection resolvers are gone')
  // The empty-workspace guard now asks whether any group RECORD exists.
  assert.match(text, /sessionGroupsOf\(getGroupState\(\), workspace\.workspaceId\)\.length === 0/,
    'an empty workspace hides groups only when none were declared')

  const helpers = new Function(text.slice(
    text.indexOf('const basename ='),
    text.indexOf('const splitPlainSegs ='),
  ) + text.slice(
    text.indexOf('const splitPlainSegs ='),
    text.indexOf('const normPath ='),
  ) + text.slice(
    text.indexOf('function buildSessionTree'),
    text.indexOf('function reorderIds'),
  ) + text.slice(
    text.indexOf('const DISK_SEP ='),
    text.indexOf('const countWorkspaces ='),
  ) + text.slice(
    text.indexOf('const groupOrderCompare ='),
    text.indexOf('// rc.1: the shared context menu'),
  ) + '\nreturn { buildTree, buildSessionTree }')()
  const groups = {
    version: 1,
    revision: 1,
    sessionGroups: { sg_empty: { workspaceId: 'w', parentId: null, name: 'empty', order: 0 } },
    sessionMembers: {},
    workspaceGroups: { wg_empty: { scopeKey: '', parentId: null, name: 'empty', order: 0 } },
    workspaceMembers: {},
    migration: {},
  }
  const wsTree = helpers.buildTree([{ workspaceId: 'w', title: 'x', path: '/x' }], 'disk-slash', null, null, groups)
  assert.deepEqual(wsTree.folders.map((f) => f.id), ['wg_empty'])
  assert.deepEqual(wsTree.folders[0].workspaces, [])
  const sessTree = helpers.buildSessionTree([], true, null, 'w', null, groups)
  assert.deepEqual(sessTree.groups.map((g) => g.id), ['sg_empty'])
  assert.deepEqual(sessTree.groups[0].sessions, [])
})

/**
 * The new-group dialog (v0.17.0): a two-way layer switch plus an expandable
 * container TREE, because the parent is a place in the hierarchy — picking it
 * from a flat dropdown lost the "under which workspace / which group" reading.
 * The move dialog keeps its own shape; the two are separate entry points now.
 */
test('v0.47.0: new-group dialog picks a parent id and writes one group record', () => {
  const text = clientText()
  assert.match(text, /function GroupNewDialog\(props\)/, 'the dialog exists')
  assert.match(text, /const newGroupLayers = \(\) => \(workspaceSlash && sessionSlash \? \['session', 'workspace'\]/, 'both layers are offered when both are live')
  assert.match(text, /layer: defaultNewGroupLayer\(\)/, 'the header hands the dialog its default layer')
  assert.match(text, /kinds\.length > 1 \? E\('div', \{ className: 'bw-seg'/, 'the switch renders only with two layers')
  assert.match(text, /function GroupNewDialog[\s\S]*?treeOf\(kind\)/, 'the container tree follows the selected layer')
  assert.match(text, /const pick = \(node\) => \{ if \(node\.pickable === false\) return; setPicked\(node\); setError\(''\) \}/, 'clicking a node picks the container (containers refuse)')
  assert.match(text, /const treeView = groupBy === 'workspace-tree'\n          \|\| \(groupBy === 'workspace' && workspaceGroupMode !== 'disk'\)/,
    'the dialog follows the live view mode')
  assert.match(text, /if \(treeView\) return \{ hint: t\('group\.new\.pickWorkspace'\), nodes: sessNodesOf\(rawTree\) \}/,
    'tree view: session layer walks the tree')
  assert.match(text, /const rawTree = tree\b/,
    'the dialog walks the uncompressed tree with the persisted groups and the shared last-updated order')
  assert.match(text, /const folderLabelOf = \(node\) => String\(node\.name \|\| \(Array\.isArray\(node\.segs\)/, 'labels survive a node shape that carries segs but no name')
  assert.match(text, /const sessNodesOf = \(node\) => \{/, 'the recursive walk exists')
  assert.match(text, /for \(const f of node\.folders \|\| \[\]\) out\.push\(\.\.\.sessNodesOf\(f\)\)/,
    'a workspace filed inside an explicit group is still listed by the session-group picker')
  assert.match(text, /children: \[\.\.\.sessGroupNodesOf\(w\.workspaceId\), \.\.\.subNodes\]/, 'a workspace node carries its session groups AND its disk-nested children')
  assert.match(text, /const flat = \[\]/, 'one-level modes fall back to a flat list')
  assert.ok(text.includes('if (!picked) { setError(plan.hint); return }'))
  assert.match(text, /plan\.nodes\.length > 0 \? renderNodes\(plan\.nodes, 0\) : E\('div', \{ className: 'bw-gn-empty' \}/, 'an empty workspace list explains itself')
  assert.match(text, /onConfirm\(kind, picked\.scope, picked\.parentId \|\| '', clean\)/, 'the picked node contributes a parent id, not a title path')
  assert.doesNotMatch(text, /picked\.path \+ '\/' \+ clean/, 'the name is not spliced into a path')
  assert.match(text, /const groupChildNodes = \(kind, scope, parentId\) => siblingGroupIdsOf\(getGroupState\(\), kind, scope, parentId\)\.map/,
    'container rows come from the group records')
  assert.match(text, /parentId: id, label:/, 'picking a group means create INSIDE it, not beside it')
  assert.match(text, /children: groupChildNodes\(kind, scope, id\)/, 'nesting recurses by parent id')
  assert.ok(text.includes('hideFilteredSessionGroups(tree, tree, state, workspaceId, groupMemberIds.get(workspaceId))'))
  assert.match(text, /nodes: \[\.\.\.groups, \{ id: '@top', scope: '', parentId: '', label: t\('group\.new\.independent'\), kind: 'new', children: \[\] \}\]/,
    'the dedicated top-level row exists and trails the containers')
  assert.match(text, /const groups = treeView \? wsGroupNodesOf\(\) : \[\]/, 'the workspace layer lists group rows only')
  assert.match(text, /node\.kind === 'new' \? icon\('IconPlusOutline16', 15\)/, 'the top-level row reads as an action, not a folder')
  assert.match(text, /const id = newGroupId\(kind\)/, 'the client mints the record id')
  assert.match(text, /\? \{ type: 'createGroup', kind, workspaceId: scope, parentId: parentId \|\| null, name, id \}/, 'session groups file under a workspace')
  assert.match(text, /: \{ type: 'createGroup', kind, scopeKey: scope, parentId: parentId \|\| null, name, id \}/, 'workspace groups file under a disk scope')
  assert.doesNotMatch(text, /actions\.addFolder/, 'the old declaration writer is gone')
  assert.match(text, /icon\('IconFolderOpenOutline16', 16\) \}/, 'move-to-group uses a glyph this host ships')
  assert.doesNotMatch(text, /icon\('IconFolderOutline16'/, 'the retired glyph must not come back')
  assert.match(text, /id: 'delete-folder', label: t\('menu\.deleteGroup'\)/, 'the workspace group delete entry exists')
  assert.match(text, /deleteFolderEntry,\n          \{ type: 'separator'/, 'any workspace group can be deleted, not only an empty one')
  assert.match(text, /deleteSgroupEntry,\n          \.\.\.sgroupItems/, 'any session group can be deleted too')
  assert.doesNotMatch(text, /ctx\.payload\.empty/, 'menu gating no longer pretends only empty groups are deletable')
})

/**
 * Group-leaving drags (v0.18.0, reworked in v0.47.0). Removing a session from
 * a group is a membership write now; the old implementation rewrote the title
 * prefix and that is exactly how a blank session got a bogus manual title
 * (issue #33).
 */
test('v0.47.0: leaving a group writes membership, never titles (issue #33)', () => {
  const text = clientText()
  assert.doesNotMatch(text, /titleMovedToGroup/, 'the title-prefix mover is gone')
  // The drag source remembers which group the row lives in.
  assert.match(text, /groupId: session\.groupId \|\| null/)
  // A cross-group drop is a membership write; a same-group drop is a reorder.
  assert.match(text, /const targetGroup = sessionDragGroupIdOf\(groups, sessionSlash, targetSessionId\) \|\| null/)
  assert.match(text, /const sourceGroup = sessionDragGroupIdOf\(groups, sessionSlash, source\.sessionId\) \|\| null/)
  assert.match(text, /if \(sourceGroup === targetGroup\) \{/)
  assert.match(text, /const ops = sourceGroup !== targetGroup\n          \? \[\{ type: 'assignSession', sessionId: source\.sessionId, workspaceId, groupId: targetGroup \}\]\n          : \[\]/,
    'cross-group drops assign a group id')
  assert.match(text, /insertSessionBefore\(workspaceId, source\.sessionId, anchor\)/, 'the row still lands at the drop anchor')
  // The workspace row is the root of the session tree: the drop that always
  // exists OUTSIDE every group.
  assert.match(text, /const commitSessionMoveOut = \(workspaceId\) => \{/)
  assert.match(text, /commitGroupOps\(\[\{ type: 'assignSession', sessionId: source\.sessionId, workspaceId, groupId: null \}\]\)/,
    'moving out clears the membership')
  assert.match(text, /insertSessionBefore\(workspaceId, source\.sessionId\) : undefined/)
  assert.match(text, /setDragOver\(\{ kind: 'ws-root', target: workspace\.workspaceId \}, event\)/)
  assert.match(text, /if \(over\.kind === 'ws-root'\) \{\n        return \{ key: 'workspace:' \+ over\.target, classes: \['bw-drop-into', 'bw-drop-into-strong'\] \}/)
  assert.match(text, /dropInto && 'bw-drop-into'/)
  assert.match(text, /\{ id: 'move-out', label: t\('menu\.moveOutGroup'\)/, 'the same move is reachable from the context menu')
  // Every session verb routes through the shared dispatcher.
  assert.match(text, /const pickSessionAction = \(payload, id\) => \{/)
  assert.match(text, /if \(!pickSessionAction\(payload, id\)\) return/)
  // Outside every group is a way out; a nested session group leaves the same way.
  assert.match(text, /const sessionCouldLeaveGroup = dragMatches\('session'\) && sessionSlash && drag\.source && !!drag\.source\.groupId/)
  assert.match(text, /const sgroupCouldLeaveGroup = dragMatches\('sgroup'\) && sessionSlash && drag\.source && groupParent\(drag\.source\.id\) !== null/)
  assert.match(text, /const couldLeaveGroup = sessionCouldLeaveGroup \|\| sgroupCouldLeaveGroup/)
  assert.match(text, /couldLeaveGroup && 'bw-root-drop-out'/)
  // The context-menu path writes the same membership clear, not a title.
  assert.match(text, /type: 'assignSession', sessionId: payload\.id, workspaceId, groupId: null/)
})


test('new-group dialog components stay at module scope (React discipline)', () => {
  const text = clientText()
  const head = text.indexOf('function GroupNewDialog(props) {')
  const start = text.indexOf('\n', head) + 1
  const end = text.indexOf('\n    function ', start)
  const body = text.slice(start, end)
  assert.ok(body.length > 0, 'component body found')
  // Hooks before any early return; no nested component definitions.
  assert.doesNotMatch(body, /function [A-Z]\w*\(/, 'no component defined inside the component')
})

/**
 * rc.1 alignment (v0.23.0). The sidebar/session-tree surface changed
 * most in this release, and two of the changes BROKE this plugin silently:
 * the active-Schedule list projection was deleted (official moved the mark
 * into a seat the shadowed entry declares) and the shortcut layer routes
 * session.search / workspace.add into the shadowed browser's private request
 * store. Both are consumed through the ledger instead, and both degrade to
 * "nothing" when the shipped side is not there.
 */
test('archived filter: three explicit picks (v0.23.0)', () => {
  const text = clientText()
  const start = text.indexOf('function ViewOptionsMenu(')
  const end = text.indexOf('\n    function ', start + 10)
  const menu = text.slice(start, end)
  assert.ok(menu.length > 0, 'ViewOptionsMenu not found')
  assert.match(menu, /const hideLabel = official\('viewOptions\.hideArchived'\)/)
  assert.match(menu, /\{ id: 'hide-archived', label: hideLabel, icon: icon\('IconArchiveOffOutlineRegular', 16\) \}/)
  assert.match(menu, /\{ id: 'show-archived', label: showLabel, icon: icon\('IconQueueOutlineRegular', 16\) \}/)
  assert.match(menu, /\{ id: 'only-archived', label: onlyLabel, icon: icon\('IconArchiveCheckOutlineRegular', 16\) \}/)
  // Picks a state directly instead of toggling back to the default...
  assert.match(menu, /if \(id === 'hide-archived'\) \{ onFilterPick\('default'\)/)
  assert.match(menu, /onFilterPick\('show'\)/)
  assert.match(menu, /onFilterPick\('only'\)/)
  // ...and keeps exactly one of the three selected.
  assert.match(menu, /filter === 'show' \? \['show-archived'\] : filter === 'only' \? \['only-archived'\] : \['hide-archived'\]/)
  assert.doesNotMatch(menu, /threeState/, 'the pre-rc.2 two-toggle era is gone')
})

test('rc.2 archived-only view drops Workspaces without archived Sessions (v0.23.0)', () => {
  const text = clientText()
  // Official tree.ts groupByWorkspace: `if (archivedFilter === 'only' &&
  // members.length === 0) continue` — the inventory is not the archive list.
  assert.match(text, /const archivedOnly = archivedFilter === 'only'/)
  assert.match(text, /const workspaceVisible = \(workspace\) => \{/)
  assert.match(text, /if \(!workspaceVisible\(workspace\)\) return \[\]/)
  // A name group emptied by the filter goes with its members, disk sub-levels
  // included (official re-parents a survivor onto the nearest rendered one).
  assert.match(text, /if \(\(archivedOnly \|\| filtering\) && countVisibleAt\(node\) === 0\) return \[\]/)
  assert.match(text, /const countVisibleAt = \(level\) => \{/)
  // The empty body names the mode and offers the way back (official
  // EmptySessions: empty.noneArchived + empty.viewOthers).
  assert.match(text, /shippedText\('empty\.noneArchived', t\('empty\.noneArchived'\)\)/)
  assert.match(text, /shippedText\('empty\.viewOthers', t\('empty\.viewOthers'\)\)/)
  assert.match(text, /className: 'bw-empty-action'/)
  assert.match(text, /actions\.setArchivedFilter\('default'\)/)
})

test('per-workspace archived filter overrides the global one (v0.40.0)', () => {
  const text = clientText()
  // Store contract: absent = follow global, the three literals are shared with
  // the global filter, and hydration from older snapshots gets an empty map.
  assert.match(text, /archivedFilter: null, workspaceArchivedFilters: \{\}/)
  assert.match(text, /setWorkspaceArchivedFilter: \(d, workspaceId, value\) => \{[\s\S]*?delete d\.workspaceArchivedFilters\[workspaceId\]/)
  assert.match(text, /const workspaceArchivedFilters = useStore \? \(useStore\(s => s\.workspaceArchivedFilters\) \|\| \{\}\) : \{\}/)
  assert.match(text, /const effectiveArchivedFilterOf = \(workspace\) => \{[\s\S]*?return override \|\| archivedFilter/)
  // Every session consumer goes through sessionsOf, so the row list, counts,
  // search, drag anchors and flat view inherit the workspace override.
  assert.match(text, /const filter = effectiveArchivedFilterOf\(workspace\)/)
  assert.match(text, /sessionVisible\(summary, currentId, archivedSet, filter\)/)
  // An empty workspace whose own mode is "only archived" must survive: its
  // row carries the only menu that can switch it back to follow-global.
  assert.match(text, /return workspaceArchivedFilterOf\(workspace\.workspaceId\) === 'only'/)
  // Local primitives menu: submenu when Menu exists, flat same-id items when
  // the no-primitives fallback renders (a nested submenu would be unreachable).
  assert.match(text, /const archiveFilterOptions = \(workspaceId\) => \{/)
  assert.match(text, /option\(null, 'bw-archive-follow'/)
  assert.match(text, /option\('default', 'bw-archive-hide'/)
  assert.match(text, /if \(typeof ui\.Menu !== 'function'\) \{[\s\S]*?return options\.map/)
  assert.match(text, /submenu: options\.map\(\(option\) => \(\{ id: option\.id, label: option\.label \}\)\)/)
  assert.match(text, /\.\.\.archiveFilterEntries\(ctx\.payload\.workspaceId\)/)
  assert.match(text, /const archiveValue = id === 'bw-archive-follow' \? null/)
  assert.match(text, /actions\.setWorkspaceArchivedFilter\(payload\.workspaceId, archiveValue\)/)
  // Official shared menu: the bridge exposes the same checked option list,
  // and the contribution renders it as a submenu (contextMenus has no
  // selectedIds channel, so the check lives in the label).
  assert.match(text, /archiveOptions: \(workspaceId\) => archiveFilterOptions\(workspaceId\)/)
  assert.match(text, /children: archive\.map\(\(option\) => \(\{[\s\S]*?run: \(\) => bridge\.setArchiveFilter\(target\.workspaceId, option\.value\)/)
  const locales = read('src/client.locales.js')
  for (const key of ['archiveFilter', 'archiveFollow', 'archiveHide', 'archiveShow', 'archiveOnly']) {
    const marker = "'menu." + key + "':"
    assert.equal(locales.split(marker).length - 1, 21, 'menu.' + key + ' must exist in all 21 dictionaries')
  }
})

test('rc.2 first-use Workspace name: display-only substitution, both surfaces (v0.23.0)', () => {
  const text = clientText()
  // Official api/workspace-controller/default-workspace.ts: the registry's
  // automatic first-use title is the on-disk leaf, and consumers label exactly
  // that title with the localized name.
  assert.match(text, /const DEFAULT_WORKSPACE_TITLE = 'default-workspace'/)
  assert.match(text, /const withDisplayTitles = \(items, localizedDefault\) => \{/)
  assert.match(text, /Object\.assign\(\{\}, workspace, \{ title: String\(localizedDefault\) \}\)/)
  // Sidebar AND hero picker build their trees from the resolved list, so both
  // surfaces (and the rename prefill fed from them) agree.
  assert.match(text, /const storedItems = useWorkspaces\(s => s\.items\)/)
  assert.match(text, /withDisplayTitles\(storedItems, defaultWorkspaceName\)/)
  assert.match(text, /const defaultWorkspaceName = t\('workspace\.defaultName'\)/)
  const hero = text.slice(text.indexOf('function HeroWorkspacePicker('), text.indexOf('function BetterBrowser('))
  assert.match(hero, /withDisplayTitles\(/, 'the hero picker resolves the same name')
  // Display only: nothing writes the localized name back to the registry.
  assert.doesNotMatch(text, /renameWorkspace\([^)]*defaultWorkspaceName/)
})

test('leading seat: every shipped occupant renders, with or without inject (v0.23.0, issue #30)', () => {
  const text = clientText()
  // rc.2 deleted packages/schedule/schedule/src/projection.ts, so
  // projectionValues.schedule never exists there: the new source is the seat
  // the SHIPPED browser declares, read off the ledger like the hero occupant.
  // That seat (`sidebar.session.row.leading`) is declared kind:'list', and the
  // official renderer draws EVERY occupant — so this plugin does too (issue
  // #30). The Schedule mark (order 10) is only the first of them.
  assert.match(text, /seatEntriesReader: \(name\) => \{/)
  assert.match(text, /slots\.entries\(name\)/)
  assert.match(text, /const leadingSeats = seatEntriesOf \? seatEntriesOf\('sidebar\.session\.row\.leading'\) : EMPTY_LIST/)
  assert.match(text, /leading\.map\(\(seat, index\) => E\(QuietBoundary, \{ key: 'leading-seat-' \+ index \}/)
  // `inject` is OPTIONAL in the slot contract (ui-slots register inject?):
  // dsh-session-menu registers leading / hover / row.action with no face at
  // all, and the old typeof gate silently dropped those occupants.
  assert.match(text, /if \(!entry \|\| !entry\.component\) return null/)
  assert.match(text, /if \(typeof entry\.inject === 'function'\) \{/)
  assert.match(text, /return \{ component: entry\.component, face, t: seatT, module: typeof entry\.module === 'string' \? entry\.module : '' \}/)
  // The occupant's hooks compartment is bound to the `use<Name>` props the
  // slot renderer would synthesize (its use-sync-external-store shim is not on
  // the client baseline whitelist).
  assert.match(text, /const bindOccupantFace = \(face\) => \{/)
  assert.match(text, /\['use' \+ key\.charAt\(0\)\.toUpperCase\(\) \+ key\.slice\(1\)\] = bindSelectorHook\(observable\)/)
  assert.match(text, /return React\.useSyncExternalStore\(subscribe, getSelection\)/)
  // Shipped row rule: the leading cell belongs to the list only while the
  // row's own primary state is idle, and never on an archived/blank row.
  assert.match(text, /const markNode = !showStatus && !node\.archived && !node\.blank && leading\.length > 0/)
  // Breathing lamps (sessionCornerLamp=true) split by whether the row reserves
  // the 16px leading cell: tree rows put breathing lamps inside that slot;
  // rows without it (flat / ungrouped) keep the absolute corner badge.
  assert.match(text, /const slotLampMode = sessionCornerLamp && reserveLeading/)
  assert.match(text, /ongoingBreathDot\(E, 'bw-row-slot-light'\)/)
  assert.match(text, /ongoingBreathDot\(E, 'bw-row-corner-light'\)/)
  assert.match(text, /const cornerLamp = sessionCornerLamp && !slotLampMode \? cornerBadgeLamp : null/)
  assert.match(text, /const \{ spacer: leadingSpacer, hasLeading, hideIfEmpty: hideEmptyLeading \} = leadingSeatLayout\(reserveLeading, leadingMarker, selecting\)/)
  assert.match(text, /leadingMarker\n\s+\? E\('span', \{ className: cls\('bw-row-icon', hideEmptyLeading && 'bw-leading-seat'\)/)
  // Every foreign occupant renders behind the render-crash boundary.
  assert.match(text, /E\(QuietBoundary, \{ key: 'leading-seat-' \+ index \}/)
})

const loadLeadingSeatLayout = () => {
  const text = read('src/client.js')
  const start = text.indexOf('    function leadingSeatLayout(')
  const end = text.indexOf('    const SessionRow = React.memo(function SessionRow(', start)
  assert.ok(start !== -1 && end > start, 'leadingSeatLayout slice')
  return new Function(text.slice(start, end) + '\nreturn leadingSeatLayout')()
}

test('leading seat: an empty occupant collapses only outside a workspace', () => {
  const text = clientText()
  const styles = read('src/client.styles.js')
  const layout = loadLeadingSeatLayout()
  // A seat can be in the ledger while rendering nothing for this session
  // (ui-schedule registers globally and returns null without an active task).
  // Such a wrapper may collapse on :empty only when the row has no workspace
  // indent cell to preserve.
  assert.match(styles, /'\.bw-row-icon\.bw-leading-seat:empty\{display:none\}'/)
  assert.match(text, /className: cls\('bw-row-icon', hideEmptyLeading && 'bw-leading-seat'\)/)
  assert.deepEqual(layout(false, [null], false), { spacer: false, hasLeading: true, hideIfEmpty: true })
  assert.deepEqual(layout(false, null, false), { spacer: false, hasLeading: false, hideIfEmpty: false })
  assert.deepEqual(layout(true, null, false), { spacer: true, hasLeading: true, hideIfEmpty: false })
  assert.deepEqual(layout(true, [null], false), { spacer: false, hasLeading: true, hideIfEmpty: false })
  assert.deepEqual(layout(true, [null], true), { spacer: false, hasLeading: true, hideIfEmpty: false })
})

test('leading seat: workspace-tree rows keep their title cell, including depth-zero children', () => {
  const text = clientText()
  const layout = loadLeadingSeatLayout()
  assert.match(text, /const markNode = !showStatus && !node\.archived && !node\.blank && leading\.length > 0/)
  // A row in the workspace tree may be at depth zero (top-level workspace
  // child) or any deeper level (nested workspace or session group). Tree
  // membership, not depth or SessionGroupRow recursion, decides whether the
  // idle title cell stays in layout; ungrouped and flat-list rows do not.
  assert.match(text, /const SessionRow = React\.memo\(function SessionRow\(\{ node, depth, reserveLeading, current, onOpen,/)
  assert.equal(layout(true, [null], false).hasLeading, true)
  assert.equal(layout(true, [null], false).hideIfEmpty, false)
  assert.match(text, /reserveLeading: workspaceId !== undefined,/)
  assert.match(text, /const renderSessionRow = \(session, depth, workspaceId, selectScopeId\) => \{/)
  assert.match(text, /const renderSessionNode = \(view, workspaceId, depth\) => \{/)
  assert.match(text, /if \(open\) out\.push\(\.\.\.renderSessionNode\(group, workspaceId, groupDepth\)\)/)
  assert.match(text, /for \(const s of view\.sessions\) out\.push\(renderSessionRow\(s, depth, workspaceId\)\)/)
  assert.match(text, /const out = renderSessionNode\(hideFilteredSessionGroups\(limitedTree, fullTree, getGroupState\(\), id, groupMemberIds\.get\(id\)\), id, depth\)/)
  assert.match(text, /return ordered\.map\(\(s\) => renderSessionRow\(\{ \.\.\.s, leaf: s\.title \}, 0, undefined, ownerIndex\.get\(s\.id\)\)\)/)
  assert.match(text, /for \(const s of visible\) rows\.push\(renderSessionRow\(s, 0\)\)/)
  assert.doesNotMatch(text, /className: 'bw-row-icon bw-leading-seat'/)
  assert.doesNotMatch(text, /leadingMarker\n\s+\? E\('span', \{ className: cls\('bw-row-icon', !nested/)
})

test('rc.2 shortcuts: the shadowed browser\'s request channel is consumed here (v0.23.0)', () => {
  const text = clientText()
  // session.search / workspace.add resolve into the SHIPPED browser's private
  // store, whose only consumer is that component's effect. The seat is
  // shadowed at priority -1, so the channel is read off the ledger...
  assert.match(text, /const shippedBrowserFaceOf = \(slots, ownComponent\) => \{/)
  assert.match(text, /slots\.entries\('sidebar\.workspaces'\)/)
  assert.match(text, /entry\.component === ownComponent/)
  // ...and version-gated on the face's own shape: a face without
  // requestSearch has no channel AND consumes nothing.
  assert.match(text, /typeof face\.requestSearch === 'function'\) return face/)
  assert.match(text, /shippedBrowserFace: \(\) => shippedBrowserFaceOf\(slots, BetterBrowser\)/)
  // Consumption mirrors the shipped effect: search opens + focuses the field,
  // add runs the same flow as the header button, and both clear the request.
  assert.match(text, /if \(searchRequest === 0\) return/)
  assert.match(text, /if \(typeof closeAddWorkspace === 'function'\) closeAddWorkspace\(\)/)
  assert.match(text, /if \(!addRequested\) return/)
  assert.match(text, /const flow = startAddFlowRef\.current/)
  // The in-flight directory interaction is reported back so a second
  // Cmd/Ctrl+O is answered with the host's own reason instead of stacking.
  assert.match(text, /if \(typeof reportDirectoryBusy === 'function'\) reportDirectoryBusy\(true\)/)
  assert.match(text, /const settle = \(\) => \{[\s\S]*?addFlowActiveRef\.current = false[\s\S]*?reportDirectoryBusy\(false\)[\s\S]*?\}/)
  assert.match(text, /const adoptHeaderWorkspace = \(path\) => \{[\s\S]*?if \(!flowAvailable \|\| directoryAdoptionRef\.current \|\| addFlowActiveRef\.current/)

  // Sidebar shows the CURRENT binding next to the command it belongs to.
  assert.match(text, /const shortcutLabel = \(label, id\) => \{/)
  assert.match(text, /'aria-keyshortcuts': shortcutAria\('session\.search'\)/)
  assert.match(text, /'aria-keyshortcuts': shortcutAria\('workspace\.add'\)/)
  assert.match(text, /newSessionLabel: shortcutLabel\(t\('session\.new'\), 'session\.new'\)/)
  // The catalog is a bare observable: subscribed without a selector.
  assert.match(text, /const useObservableSnapshot = \(observable\) => \{/)
})

test('issue #22: the shadowed browser\'s workspace action request opens the local dialogs', () => {
  const text = clientText()
  // The official rename/delete menu items resolve into the shipped browser's
  // private request store. This plugin shadows that browser, so it must read
  // the request off the same face and settle it through the face's channel.
  assert.match(text, /const workspaceRequest = useObservableSnapshot\(/)
  assert.match(text, /shippedFace\.hooks\.workspaceActionRequest \|\| null/)
  assert.match(text, /const settleWorkspaceAction = shippedFace && typeof shippedFace\.settleWorkspaceAction === 'function'/)
  assert.match(text, /const settleWorkspaceRequest = \(\) => \{/)
  assert.match(text, /if \(action !== 'rename' && action !== 'delete'\) return/)
  assert.match(text, /kind: action === 'rename' \? 'ws-rename' : 'ws-delete'/)
  assert.match(text, /workspace: \{ workspaceId, title, leaf: title \}/)
  // Every exit settles: cancel, unchanged submit, success, and failure.
  assert.match(text, /onClose: \(\) => \{ settleWorkspaceRequest\(\); setDialog\(null\) \}/)
  assert.match(text, /then\(\(\) => \{ settleWorkspaceRequest\(\); setDialog\(null\) \}\)/)
  assert.match(text, /const fail = \(text\) => \{ settleWorkspaceRequest\(\); setDialog\(null\)/)
  // The plugin consumes the store; it must never write it itself.
  assert.doesNotMatch(text, /workspaceActionRequest\.set\(/)
})

test('rc.1 design tokens: radii and focus rings follow the host scale (v0.23.0)', () => {
  const text = clientText()
  // rc.1 published --dsw-radius-* and --dsw-focus-ring-*; every adopted value
  // keeps the previous pixel value as the fallback for a host without the token.
  for (const token of ['--dsw-radius-xs', '--dsw-radius-sm', '--dsw-radius-md']) {
    assert.ok(text.includes('var(' + token + ','), 'token without a fallback: ' + token)
  }
  assert.match(text, /outline:var\(--dsw-focus-ring-width,2px\) solid var\(--dsw-focus-ring-color,var\(--dsw-alias-state-business-primary,#5b8def\)\);outline-offset:-2px/)
})

/**
 * Auto appearance for new items (v0.24.0, prefs.autoStyle — OFF by default).
 * The palette is FIXED in code and every entry has to stay readable as the
 * row's text color on the light AND the dark sidebar, so the readability rule
 * is asserted here rather than trusted.
 */
const loadAutoStyle = () => {
  const text = clientText()
  // Two pure slices: the slot table + resolvers (kept beside colorToRgb, where
  // strokeColorOf can reach them) and the icon pool + shuffle bag.
  const slotsStart = text.indexOf('/* ---------- auto palette slots + theme resolution (v0.25.0, pure) ---------- */')
  const slotsEnd = text.indexOf('/* ---------- end of the auto palette slot block ---------- */')
  const bagStart = text.indexOf('const AUTO_ICON_POOL = [')
  const bagEnd = text.indexOf('/* ------------------ end of the pure auto-style block')
  assert.ok(slotsStart !== -1 && slotsEnd !== -1 && slotsStart < slotsEnd, 'auto palette slot block not found')
  assert.ok(bagStart !== -1 && bagEnd !== -1 && bagStart < bagEnd, 'auto-style block not found')
  const block = text.slice(slotsStart, slotsEnd) + '\n' + text.slice(bagStart, bagEnd)
  return new Function(block + '\nreturn { AUTO_COLOR_SLOTS, AUTO_COLOR_TOKENS, AUTO_TOKEN_RE, isAutoColorToken, resolveAutoColor, resolveColorValue, AUTO_ICON_POOL, AUTO_RECENT_WINDOW, createAutoStyler, autoShuffle }')()
}

const relativeLuminance = (hex) => {
  const value = parseInt(hex.slice(1), 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((raw) => {
    const s = raw / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}
const contrastRatio = (a, b) => {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const hexRgb = (hex) => {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}
const mixHexOver = (foreground, percent, background) => {
  const front = hexRgb(foreground)
  const back = hexRgb(background)
  return '#' + back.map((channel, index) => Math.round(channel * (1 - percent / 100) + front[index] * (percent / 100)).toString(16).padStart(2, '0')).join('')
}

test('issue #50: the current session has an accent tint and leading bar in both themes', () => {
  const styles = read('src/client.styles.js')
  const client = read('src/client.js')

  // Split the quoted one-line rules so combined selectors (hover/menu-open)
  // and theme-scoped overrides can be inspected by their exact selector.
  const rules = new Map()
  for (const line of styles.split('\n')) {
    const match = line.match(/^\s*'([^']+)',?$/)
    if (!match || !match[1].includes('{')) continue
    const css = match[1]
    const open = css.indexOf('{')
    const body = css.slice(open + 1, -1)
    for (const selector of css.slice(0, open).split(',')) rules.set(selector.trim(), (rules.get(selector.trim()) || '') + body)
  }
  const bodyOf = (selector) => {
    assert.ok(rules.has(selector), 'missing CSS rule: ' + selector)
    return rules.get(selector)
  }

  // Resolved --dsw-alias-state-business-primary and the sidebar fill from
  // both supported host generations. The dark fallback is deepseek-400 and
  // the light fallback is deepseek-500, so an unresolved token keeps the
  // same contrast instead of falling back to a low-contrast neutral.
  const themes = {
    dark: { base: '#1b1b1c', accent: '#7aaaff', idle: 14, hover: 16, label: '#f9fafb', secondary: '#cfd3d6' },
    light: { base: '#f9fafb', accent: '#4176e6', idle: 10, hover: 14, label: '#0f1115', secondary: '#61666b' },
  }
  const { AUTO_COLOR_SLOTS } = loadAutoStyle()
  const barSelectors = []
  for (const [theme, spec] of Object.entries(themes)) {
    const prefix = theme === 'light' ? 'body:not([data-ds-dark-theme]) ' : ''
    const backgroundOf = (selector) => {
      const body = bodyOf(selector)
      const match = body.match(/^background:color-mix\(in srgb,var\(--dsw-alias-state-business-primary,(#[0-9a-f]{6})\) (\d+)%,transparent\)$/)
      assert.ok(match, selector + ' must use the business-accent mix')
      return { accent: match[1], alpha: Number(match[2]) }
    }
    const idle = backgroundOf(prefix + '.bw-row-current')
    const hover = backgroundOf(prefix + '.bw-row.bw-row-current:hover')
    const open = backgroundOf(prefix + '.bw-row.bw-row-current.menu-open')
    assert.deepEqual(idle, { accent: spec.accent, alpha: spec.idle }, theme + ': current-row tint')
    assert.deepEqual(hover, { accent: spec.accent, alpha: spec.hover }, theme + ': hovered current-row tint')
    assert.deepEqual(open, hover, theme + ': the open menu keeps the current-row treatment')
    assert.ok(hover.alpha > idle.alpha, theme + ': hover stays stronger than the resting current row')
    const barSelector = prefix + '.bw-session-row.bw-row-current'
    const bar = bodyOf(barSelector)
    barSelectors.push(barSelector)
    assert.equal(bar, 'box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,' + spec.accent + ')')

    for (const [state, alpha] of [['idle', idle.alpha], ['hover', hover.alpha]]) {
      const surface = mixHexOver(spec.accent, alpha, spec.base)
      assert.ok(contrastRatio(spec.accent, surface) >= 3,
        theme + ' ' + state + ': accent bar is below 3:1 on its own row surface: ' + contrastRatio(spec.accent, surface).toFixed(2))
      assert.ok(contrastRatio(spec.label, surface) >= 4.5, theme + ' ' + state + ': primary label fell below normal-text AA')
      assert.ok(contrastRatio(spec.secondary, surface) >= 4.5, theme + ' ' + state + ': secondary label fell below normal-text AA')
      assert.ok(contrastRatio(surface, spec.base) >= (theme === 'dark' ? 1.25 : 1.1),
        theme + ' ' + state + ': tint is indistinguishable from the sidebar fill')
      for (const slot of AUTO_COLOR_SLOTS) {
        assert.ok(contrastRatio(slot[theme], surface) >= 4.5,
          theme + ' ' + state + ': ' + slot.name + ' ' + slot[theme] + ' fell below normal-text AA on ' + surface + ': ' + contrastRatio(slot[theme], surface).toFixed(2))
      }
    }
  }
  const barRules = [...rules].filter(([, body]) => body.includes('box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary')).map(([selector]) => selector).sort()
  assert.deepEqual(barRules, barSelectors.sort(), 'only the current session row carries the accent bar; ancestors share the tint')
  assert.match(client, /'aria-current': current \? 'true' : undefined,/)
})

test('current session highlight: toggleable effect, 4 configurable styles, and content-aligned capsule', () => {
  const client = clientText()
  const styles = read('src/client.styles.js')
  // Default is OFF ('minimal'): only explicit currentHighlight === true enables an effect.
  assert.ok(client.includes('currentHighlight: false'), 'viewStore initial prefs disables currentHighlight by default')
  assert.match(client, /const currentHighlightAttr = currentHighlightAttrOf\(prefsMap\)/)
  const fnStart = client.indexOf('const currentHighlightAttrOf = (prefs) => {')
  const fnEnd = client.indexOf('\n    }', fnStart) + '\n    }'.length
  assert.ok(fnStart >= 0 && fnEnd > fnStart)
  const { currentHighlightAttrOf } = new Function(client.slice(fnStart, fnEnd) + '\nreturn { currentHighlightAttrOf }')()
  assert.equal(currentHighlightAttrOf(undefined), 'minimal')
  assert.equal(currentHighlightAttrOf({}), 'minimal')
  assert.equal(currentHighlightAttrOf({ currentHighlight: false, currentHighlightStyle: 'pill' }), 'minimal')
  assert.equal(currentHighlightAttrOf({ currentHighlight: true, currentHighlightStyle: 'accent' }), '')
  assert.equal(currentHighlightAttrOf({ currentHighlight: true }), '')
  assert.equal(currentHighlightAttrOf({ currentHighlight: true, currentHighlightStyle: 'unknown' }), '')
  for (const mode of ['pill', 'tint', 'outline']) {
    assert.equal(currentHighlightAttrOf({ currentHighlight: true, currentHighlightStyle: mode }), mode)
  }
  assert.match(client, /\['accent', 'pill', 'tint', 'outline'\]\.map/)
  assert.match(client, /t\('settings\.currentHighlight'\)/)
  assert.match(client, /t\('settings\.currentHighlightStyle'\)/)
  assert.match(client, /E\(HighlightPreview,/)
  assert.match(client, /disabled: !currentHighlight/)
  assert.ok(client.includes('highlight: currentHighlightAttr'))
  assert.ok(client.includes("'data-bw-current-highlight': highlight || undefined"))
  // All non-default modes are styled in client.styles.js without mutating default rules.
  for (const mode of ['minimal', 'pill', 'tint', 'outline']) {
    assert.ok(styles.includes(`data-bw-current-highlight="${mode}"`), 'missing highlight mode CSS: ' + mode)
  }
  // Title-edge highlight trim leaves tree indent and leading status/spacer cell
  // outside the capsule with a gap before the capsule edge.
  assert.ok(styles.includes('margin-inline-start:calc(var(--bw-indent,0px) + 33px);padding-inline-start:0}'))
  assert.ok(styles.includes('.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon:not(.bw-leading-seat))'))
  assert.match(styles, /position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto/)
  // The pill bar sits ahead of a title-trimmed capsule rather than on the title glyphs.
  assert.match(styles, /\.bw-tree\[data-bw-current-highlight="pill"\] \.bw-session-row\.bw-row-current:not\(\.bw-selecting\):has\(> \.bw-row-icon:not\(\.bw-leading-seat\)\)::before/)
  assert.match(styles, /\.bw-tree\[data-bw-current-highlight="pill"\] \.bw-session-row\.bw-row-current:not\(\.bw-selecting\):has\(> \.bw-row-icon\.bw-leading-seat:not\(:empty\)\)::before\{inset-inline-start:-4px\}/)
  // Settings row wraps cleanly so multi-option segmented controls never overlap labels.
  assert.match(styles, /\.bw-setting-row\{[^}]*flex-wrap:wrap/)
})

test('auto style: two theme palettes, each ≥4.5 (normal-text AA) on its own background (v0.25.0)', () => {
  const { AUTO_COLOR_SLOTS, AUTO_COLOR_TOKENS, resolveAutoColor, resolveColorValue, isAutoColorToken, AUTO_ICON_POOL } = loadAutoStyle()
  // "内置定死十几个颜色": a dozen-plus, capped so a shuffled bag still reads as variety.
  assert.ok(AUTO_COLOR_SLOTS.length >= 12 && AUTO_COLOR_SLOTS.length <= 16, 'slot count: ' + AUTO_COLOR_SLOTS.length)
  assert.equal(AUTO_COLOR_TOKENS.length, AUTO_COLOR_SLOTS.length, 'one token per slot')
  assert.equal(new Set(AUTO_COLOR_TOKENS).size, AUTO_COLOR_TOKENS.length, 'tokens must be unique')
  // Measured surfaces (see CHANGELOG v0.25.0): light base #ffffff with a hover /
  // current overlay around #f7f8fa, dark base #151517 with layer tokens up to
  // #2c2c2e. The CONSERVATIVE ends are asserted, so every slot clears normal-text
  // AA even on a hovered/selected row, not merely on the base surface.
  const LIGHT_STRICT = '#ebedf0'
  const LIGHT_BASE = '#ffffff'
  const DARK_STRICT = '#2c2c2e'
  const DARK_BASE = '#151517'
  const seenLight = new Set()
  const seenDark = new Set()
  for (const slot of AUTO_COLOR_SLOTS) {
    assert.match(slot.light, /^#[0-9a-f]{6}$/, 'light slot must be a plain hex: ' + slot.light)
    assert.match(slot.dark, /^#[0-9a-f]{6}$/, 'dark slot must be a plain hex: ' + slot.dark)
    // On the CONSERVATIVE (strictest realistic) surface of its own theme:
    assert.ok(contrastRatio(slot.light, LIGHT_STRICT) >= 4.5,
      slot.name + ' light ' + slot.light + ' below normal-text AA on ' + LIGHT_STRICT + ': ' + contrastRatio(slot.light, LIGHT_STRICT).toFixed(2))
    assert.ok(contrastRatio(slot.dark, DARK_STRICT) >= 4.5,
      slot.name + ' dark ' + slot.dark + ' below normal-text AA on ' + DARK_STRICT + ': ' + contrastRatio(slot.dark, DARK_STRICT).toFixed(2))
    // …and therefore also on the real base surfaces (asserted so a future edit
    // cannot trade the strict surface for the easy one).
    assert.ok(contrastRatio(slot.light, LIGHT_BASE) >= 4.5, slot.name + ' light fails on white')
    assert.ok(contrastRatio(slot.dark, DARK_BASE) >= 4.5, slot.name + ' dark fails on the dark base')
    seenLight.add(slot.light)
    seenDark.add(slot.dark)
  }
  assert.equal(seenLight.size, AUTO_COLOR_SLOTS.length, 'light palette entries must be unique')
  assert.equal(seenDark.size, AUTO_COLOR_SLOTS.length, 'dark palette entries must be unique')
  // Hue continuity: a slot keeps its hue across themes (a flip must not jump
  // from red to blue), and the two palettes are genuinely different colours.
  for (const slot of AUTO_COLOR_SLOTS) assert.notEqual(slot.light, slot.dark, slot.name + ' paints the same colour in both themes')
  // The light pool is the DARKER family and the dark pool the lighter one —
  // that is what makes each side clear AA on its own background.
  for (const slot of AUTO_COLOR_SLOTS) {
    assert.ok(relativeLuminance(slot.light) < relativeLuminance(slot.dark),
      slot.name + ': the light-theme colour must be darker than its dark-theme sibling')
  }
  // The cross-theme numbers are recorded, not required: a light-theme colour on
  // the dark sidebar is not a promise this feature makes (the token resolves to
  // the other pool there). Asserted only so the values stay honest in the docs.
  const cross = AUTO_COLOR_SLOTS.map((slot) => ({
    name: slot.name,
    lightOnDark: +contrastRatio(slot.light, DARK_STRICT).toFixed(2),
    darkOnLight: +contrastRatio(slot.dark, LIGHT_STRICT).toFixed(2),
  }))
  assert.equal(cross.length, AUTO_COLOR_SLOTS.length)
  // Tokens, not hexes, are what gets stored — and they resolve per theme.
  assert.match(AUTO_COLOR_TOKENS[0], /^auto:0$/)
  assert.equal(resolveAutoColor('auto:0', false), AUTO_COLOR_SLOTS[0].light)
  assert.equal(resolveAutoColor('auto:0', true), AUTO_COLOR_SLOTS[0].dark)
  assert.equal(resolveAutoColor('auto:12', true), AUTO_COLOR_SLOTS[12].dark, 'the last slot must resolve')
  assert.equal(resolveAutoColor('#123456', false), '', 'a hex is not a token')
  assert.equal(resolveAutoColor('auto:999', false), AUTO_COLOR_SLOTS[0].light, 'an unknown index clamps to slot 0 (append-only table)')
  assert.equal(resolveColorValue('#123456', true), '#123456', 'manual hex passes through untouched')
  assert.equal(resolveColorValue('auto:3', true), AUTO_COLOR_SLOTS[3].dark, 'a token resolves against the given theme')
  assert.equal(resolveColorValue('', false), '')
  assert.equal(isAutoColorToken('auto:3'), true)
  assert.equal(isAutoColorToken('#c40d00'), false)
  // Icons come from the existing candidate list — never a new icon set.
  // (The theme-subscription guards live in their own tests below, so a mutation
  // in either shape reports independently.)
  const text = clientText()
  const choices = text.slice(text.indexOf('const ICON_CHOICES = ['), text.indexOf('const ICON_PICKER_CHOICES'))
  assert.ok(AUTO_ICON_POOL.length >= 10, 'icon pool too small: ' + AUTO_ICON_POOL.length)
  for (const name of AUTO_ICON_POOL) {
    assert.ok(choices.includes("'" + name + "'"), 'icon outside the existing candidate list: ' + name)
    assert.notEqual(name, 'none', 'an invisible icon must never be drawn')
  }
})

/**
 * P1 guards, split on purpose (v0.25.0). The verifier mutated the fix and saw
 * only "fail 1" while both assertions lived in one test: the first throw masked
 * the second, so a half-fix ("subscription present but never used") looked the
 * same as "no subscription at all". Two tests report independently.
 */
test('auto style: the row renderer subscribes to the theme flip (v0.25.0 P1 guard 1/2)', () => {
  const text = clientText()
  const browserStart = text.indexOf('function BetterBrowser(props) {')
  assert.ok(browserStart !== -1, 'BetterBrowser not found')
  const rowStyleStart = text.indexOf('const rowStyleOf = (key) => {', browserStart)
  assert.ok(rowStyleStart > browserStart, 'rowStyleOf not found inside BetterBrowser')
  assert.match(text.slice(browserStart, rowStyleStart), /const autoDarkTheme = useAutoThemeDark\(\)/,
    'BetterBrowser must subscribe to the theme flip (useAutoThemeDark), or a switch never repaints the rows')
})

test('auto style: the row colour resolves with the SUBSCRIBED theme (v0.25.0 P1 guard 2/2)', () => {
  const text = clientText()
  // "Subscription present but unused" is the half-fix this catches: reading the
  // theme without passing it keeps the old implicit DOM read, and a switch then
  // repaints only after some unrelated re-render.
  assert.match(text, /const color = resolveColorValue\(appearance\.color \|\| '', autoDarkTheme\)/,
    'the row colour must be resolved with the SUBSCRIBED theme, not a DOM read')
})

test('auto style: shuffle bag + recent-dedup drawer, colors and icons independent (v0.24.0)', () => {
  const { createAutoStyler, autoShuffle } = loadAutoStyle()
  const colors = ['c1', 'c2', 'c3', 'c4', 'c5']
  const icons = ['i1', 'i2', 'i3']
  let seed = 42
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const styler = createAutoStyler(colors, icons, random)
  // One bag cycle draws every entry exactly once — no repeat while the bag lasts.
  const cycle = []
  for (let i = 0; i < colors.length; i += 1) cycle.push(styler.nextColor())
  assert.deepEqual(cycle.slice().sort(), colors.slice().sort(), 'a bag cycle must cover the pool exactly once')
  // Across a refill the recent window is skipped: with the real 13-slot pool
  // (drawn as `auto:N` TOKENS since v0.25.0 — the draw must not depend on the
  // theme) the next pool-window draws are exactly the entries the refill left in.
  const { AUTO_COLOR_TOKENS, AUTO_RECENT_WINDOW } = loadAutoStyle()
  const big = createAutoStyler(AUTO_COLOR_TOKENS, icons, random)
  const first = []
  for (let i = 0; i < AUTO_COLOR_TOKENS.length; i += 1) first.push(big.nextColor())
  assert.deepEqual(first.slice().sort(), AUTO_COLOR_TOKENS.slice().sort(), 'a bag cycle must cover the pool exactly once')
  const blocked = first.slice(-AUTO_RECENT_WINDOW)
  const refilled = []
  for (let i = 0; i < AUTO_COLOR_TOKENS.length - AUTO_RECENT_WINDOW; i += 1) refilled.push(big.nextColor())
  for (const value of refilled) assert.ok(!blocked.includes(value), 'repeat inside the recent window: ' + value)
  assert.equal(new Set(refilled).size, refilled.length, 'a refilled bag must not repeat either')
  // Over a long run no two CONSECUTIVE draws are ever equal — the property the
  // user actually sees when adding several items in a row.
  let previous = null
  for (let i = 0; i < 120; i += 1) {
    const value = big.nextColor()
    assert.notEqual(value, previous, 'two consecutive items drew the same color')
    previous = value
  }
  // The icon bag is independent of the color bag.
  assert.ok(icons.includes(styler.nextIcon()))
  assert.ok(colors.includes(styler.nextColor()))
  // Shuffle is a permutation, and an injectable random keeps it reproducible.
  assert.deepEqual(autoShuffle(colors, () => 0).slice().sort(), colors.slice().sort())
  assert.deepEqual(autoShuffle(colors, () => 0), autoShuffle(colors, () => 0))
  // Degenerate pools degrade to "nothing to assign", never a crash.
  const empty = createAutoStyler([], [], random)
  assert.equal(empty.nextColor(), null)
  assert.equal(empty.nextIcon(), null)
})

test('auto style: opt-in switch, blank-only sessions, settled-inventory workspaces (v0.24.0)', () => {
  const text = clientText()
  // Default OFF: the store never seeds the key, and the reader demands `true`
  // (an absent key on every persisted snapshot therefore means off).
  assert.match(text, /const autoStyle = prefsMap\.autoStyle === true/)
  assert.match(text, /const autoStyle = prefs\.autoStyle === true/)
  assert.doesNotMatch(text, /init: \(\) => \(\{[\s\S]{0,400}autoStyle/)
  // The settings card exposes it as a real switch (same shape as the others).
  assert.match(text, /toggleSetting\(t\('settings\.autoStyle'\), autoStyle,\s*value => setPref\('autoStyle', value\)/, 'autoStyle toggle binds the autoStyle pref')
  assert.match(text, /function ToggleSwitch\(\{ checked, onChange, label, disabled \}\)[\s\S]{0,420}checked,/)
  assert.match(text, /value => setPref\('autoStyle', value\)/, 'autoStyle switch onChange writes the next boolean value')
  // Sessions are recognized as new ONLY while blank (a pre-existing row is
  // never blank), AND only after the first authoritative session snapshot was
  // seeded: a blank row that already existed at that point is recorded without
  // being styled, so "only items created after you turn it on" holds exactly
  // (an independent reviewer caught the missing seed as a slight deviation).
  assert.match(text, /summary\.blank !== true \|\| seen\.sessions\.has\(id\)/)
  assert.match(text, /if \(list && list\.byId && list\.phase !== 'pending'\) \{/)
  assert.match(text, /if \(!seen\.sessionsSeeded\) \{ seen\.sessions\.add\(id\); continue \}/)
  // The seed flag must NOT be consumed by an incomplete intermediate snapshot:
  // a cold-started Host can answer `ready` with an empty list while the real
  // rows are still arriving, and a flag set there styles every pre-existing row
  // that shows up next (one cold start in eight, caught by an independent
  // acceptance run). Both sides therefore set the flag only when the snapshot
  // actually registered rows.
  assert.match(text, /if \(sessionRowsSeen\) seen\.sessionsSeeded = true/)
  assert.match(text, /if \(workspaceRowsSeen\) seen\.seeded = true/)
  assert.doesNotMatch(text, /^\s*seen\.sessionsSeeded = true\s*$/m, 'the session seed flag must not be set unconditionally')
  assert.doesNotMatch(text, /^\s*seen\.seeded = true\s*$/m, 'the workspace seed flag must not be set unconditionally')
  assert.match(text, /sessionsSeeded: false, seeded: false,/)
  // Workspaces only after the first authoritative inventory is recorded.
  assert.match(text, /if \(phase === 'ready' && workspaceStreamState !== 'loading'\) \{/)
  assert.match(text, /if \(!seen\.seeded\) \{ seen\.workspaces\.add\(id\); continue \}/)
  assert.match(text, /if \(seen\.workspaces\.has\(id\)\) continue/)
  // Never overwrite: an existing entry (hand-set or pulled from the host copy)
  // makes the item skip — for both kinds.
  assert.match(text, /if \(!autoStyle \|\| stylingMap\['session:' \+ id\]\) continue/)
  assert.match(text, /if \(!autoStyle \|\| stylingMap\['workspace:' \+ id\]\) continue/)
  // Turning the toggle off stops assignment but keeps what was assigned: the
  // effect only writes, and the ledger/sets are never cleared.
  assert.doesNotMatch(text, /actions\.setStyling\([^)]*, null\)[\s\S]{0,80}autoStyle/)
  assert.doesNotMatch(text, /seen\.sessions\.clear\(|seen\.workspaces\.clear\(/)
  // Colors and icons draw from independent bags, and the batch write keeps the
  // host copy from holding only the last assignment.
  assert.match(text, /const color = autoStyler\.nextColor\(\)[\s\S]{0,200}const icon = autoStyler\.nextIcon\(\)/)
  assert.match(text, /if \(pending\.length > 0\) shared\.setStylingMany\(pending\)/)
  assert.match(text, /setStylingMany: \(entries\) => \{/)
  // Copy keys exist for every shipped language (the key-set test covers the
  // rest); both are actually rendered by the card.
  const zhBlock = text.slice(text.indexOf('const zh = {'), text.indexOf('const en = {'))
  assert.ok(zhBlock.includes("'settings.autoStyle':"), 'zh label missing')
  assert.ok(zhBlock.includes("'settings.autoStyle.hint':"), 'zh hint missing')
  assert.match(text, /t\('settings\.autoStyle'\)/)
  assert.match(text, /t\('settings\.autoStyle\.hint'\)/)
})

/**
 * The honest-copy guard covers ALL 21 shipped languages: the previous wording
 * ("都保证可读" / "stays readable") over-promised, because 3.0 is the WCAG
 * graphics / large-text threshold while the 13px regular row label is normal
 * text (AA = 4.5). Matching stays language-agnostic on purpose: word order and
 * decimal separator differ (ja 「コントラスト 3.0 以上」, ko 「대비 3.0 이상」,
 * de/fr use 3,0), and a strict pattern once mis-flagged correct translations.
 */
test('auto style: all 21 hints promise ≥4.5 (normal-text AA) per theme, no stale "not AA" copy (v0.25.0)', () => {
  const text = clientText()
  const hints = [...text.matchAll(/'settings\.autoStyle\.hint':\s*(?:'([^']*)'|"([^"]*)")/g)]
    .map((match) => match[1] !== undefined ? match[1] : match[2])
  const locales = [...text.matchAll(/\/\* locale: ([\w-]+) \*\//g)].map((match) => match[1])
  assert.equal(locales.length, 19, 'the LOCALES table must still carry 19 marked languages')
  assert.equal(hints.length, 21, 'expected exactly one hint per shipped language (zh + en + 19)')
  hints.forEach((hint, index) => {
    const tag = index === 0 ? 'zh' : index === 1 ? 'en' : locales[index - 2]
    assert.ok(hint.length > 60, tag + ': hint looks truncated')
    // The claim is now the AA one: 4.5 with the AA token, in whatever order and
    // with whichever decimal separator the language uses (ja 「コントラスト 4.5
    // 以上(本文の AA)」, ko 「대비 4.5 이상(본문 AA)」, de/fr 「4,5」).
    assert.match(hint, /4[.,]5/, tag + ': the ≥4.5 (AA) threshold must be stated')
    assert.match(hint, /AA/, tag + ': the AA token must be stated')
    // …and the OLD threshold/caveat must be gone: 3.0 is no longer the promise,
    // so stale copy saying "≥3.0" or "AA not reached" must fail here.
    assert.doesNotMatch(hint, /3[.,]0/, tag + ': stale ≥3.0 wording must be gone')
  })
  assert.doesNotMatch(hints[0], /未达/, 'the zh copy must not claim AA is unreached')
  assert.doesNotMatch(hints[0], /保证可读/, 'the zh over-promising wording must not come back')
  assert.doesNotMatch(hints[1], /does not reach/, 'the EN copy must not claim AA is unreached')
  assert.doesNotMatch(hints[1], /stays readable/, 'the old EN over-promising wording must not come back')
})

test('customize dialog honors the Modal height contract (v0.27.1, issue #10)', () => {
  const text = clientText()
  // The Modal .dialog frame is overflow:hidden; a card that grows past the
  // window gets clipped on BOTH ends (title unreachable on top, footer's
  // reset/done unreachable below ~1074px). The official contract caps growth
  // against the Modal padding box (max-height:100%) and scrolls the content
  // region (contentClassName), exactly like the in-tree RiskConfirmation.
  assert.ok(text.includes("'.bw-custom-dialog{max-height:100%}'"),
    'the card needs the max-height cap')
  assert.ok(text.includes("'.bw-custom-scroll{min-height:0;overflow-y:auto;overscroll-behavior:contain}'"),
    'the content region needs its own scroll + overscroll containment')
  assert.ok(text.includes("@supports (height:100dvh){.bw-custom-dialog{max-height:calc(100dvh - 48px)}}"),
    'the 100dvh fallback must stay for hosts sizing against viewport units')
  // The CustomizeDialog call must actually wire both classes into ui.Modal —
  // CSS alone is inert if the call site never passes it.
  const head = text.slice(text.indexOf('function CustomizeDialog'))
  const seg = head.slice(0, head.indexOf('StyleNode()'))
  assert.ok(seg.includes("className: 'bw-custom-dialog'"),
    'CustomizeDialog must pass className to ui.Modal')
  assert.ok(seg.includes("contentClassName: 'bw-custom-scroll'"),
    'CustomizeDialog must pass contentClassName to ui.Modal')
  // No accidental spread: exactly the CSS declarations + the one call site.
  assert.equal((text.match(/bw-custom-dialog/g) || []).length, 3,
    'bw-custom-dialog must appear exactly 3 times (css ×2 + className ×1)')
  assert.equal((text.match(/bw-custom-scroll/g) || []).length, 2,
    'bw-custom-scroll must appear exactly 2 times (css ×1 + contentClassName ×1)')
})


test('v0.47.0: rowTitleOf is a plain label lookup, never a grafting wrapper', () => {
  const text = clientText()
  const start = text.indexOf('const remembered = (titleCacheRef')
  const end = text.indexOf('// Learn real titles from every snapshot')
  assert.ok(start !== -1 && end !== -1 && start < end, 'rowTitleOf block not found')
  // The real sessionTitleOf already prefers the wire title and only falls
  // back to the remembered one; this mock mirrors that contract.
  const { rowTitleOf } = new Function('sessionTitleOf', 'titleCacheRef', 't',
    text.slice(start, end) + '\nreturn { rowTitleOf }')(
    (summary, t, remembered) => (summary && summary.title) || remembered || 'none',
    { getSnapshot: () => ({ byId: { s1: { title: 'cached/title', display: 'ignored/display' } }, rememberAllTitles() {} }) },
    (k) => k)
  assert.equal(rowTitleOf('s1', { title: 'wire title' }), 'wire title',
    'the wire title always wins')
  assert.equal(rowTitleOf('s2', {}), 'none', 'no wire title and no cache: the fallback')
  assert.equal(rowTitleOf('s1', {}), 'cached/title',
    'a cold-start fallback uses the cached title, never a display field')
  assert.equal(rowTitleOf('s1', undefined), 'cached/title',
    'a missing summary falls back to the cache')
  assert.equal(rowTitleOf('s1', { title: 'web/前端/登录页' }), 'web/前端/登录页',
    'slashes are ordinary text and stand verbatim')
  assert.doesNotMatch(text, /graftedOn|graftTitleDisplay|rememberedDisplayOf/)
})

test('issue #12: the in-row "..." menu is retired, row.action seat renders in a boundary', () => {
  const text = clientText()
  // The menu.item seat must never even be READ again: its occupants need
  // slot-level inject hooks (useShortcuts on 0.2.1-rc.2) that an in-row
  // reproduction cannot supply — one missing hook blanked the whole sidebar.
  assert.ok(!text.includes("seatEntriesOf('sidebar.workspaces.session.menu.item')"),
    'menu.item seat must not be read anymore')
  assert.ok(!text.includes('sessionActions.menuItems'), 'menuItems field must be gone')
  assert.ok(!text.includes('menuSeatChildren'), 'the in-row menu children must be gone')
  // The retired surface must not come back through the trigger path either.
  assert.ok(!text.includes('inlineMenu'), 'no inlineMenu reproduction may remain')
  // row.action seat: the official pin/archive buttons RENDER (the v0.34.0
  // regression was a step-aside with no render point), each inside a
  // QuietBoundary so one broken seat degrades to a missing button.
  assert.ok(text.includes('E(QuietBoundary, { key: \'row-action-seat-\' + index }'),
    'row.action occupants must render inside a QuietBoundary')
  assert.ok(text.includes('ownerProps: { sessionId: node.id, displayTitle: node.leaf || node.title },'),
    'row.action occupants need the slot owner props')
  // The fallback buttons step aside ONLY where the seat has entries.
  assert.ok(text.includes('const quickSeatUsed = Array.isArray(sessionActions.rowActionSeat) && sessionActions.rowActionSeat.length > 0'),
    'the seat/fallback switch must stay')
})

test('alpha.3: shipped seat occupants receive the global standard hooks', () => {
  const text = clientText()
  // The official pin/archive row buttons call the GLOBAL standard hooks
  // directly. alpha.3 widened that set (theme, responsive, document portal,
  // retain info, resources), so the in-row reproduction forwards every hook
  // this host exposes exactly like the slot renderer.
  assert.match(text, /useWorkspaces,\n        useSessionAccess, useSessionRetainInfo,/,
    'the browser must read the rc.1 global access hook')
  assert.match(text, /const seatStandardProps = \{ useSessions, useWorkspaces, useSessionStatus, useSessionAccess \}/,
    'the core hooks are always handed down')
  assert.match(text, /if \(typeof props\[name\] === 'function'\) seatStandardProps\[name\] = props\[name\]/,
    'optional host hooks are forwarded when offered')
  assert.match(text, /function ShippedSeatOccupant\(\{ seat, ownerProps, standardProps, t, useMenuOpenState \}\)/,
    'the seat occupant accepts standard props')
  assert.match(text, /Object\.assign\(\{\}, standardProps \|\| null, ownerProps, bound/,
    'standard hooks merge before the mirror props')
  assert.match(text, /ownerProps: \{ sessionId: node\.id, displayTitle: node\.leaf \|\| node\.title \},\s+standardProps: sessionActions\.standardProps,/,
    'the official row.action seat receives the hook')
})

test('alpha.2: sidebar.session.row.trailing renders inside the row, between time and pin', () => {
  const text = clientText()
  // alpha.2 declares a row-inline trailing seat (ui-workspace Rows.tsx:744:
  // resting cell order time → trailing → pinned). It is where the official
  // experimental worktree/PR icon registers; a custom sidebar that never reads
  // the seat silently hides that surface.
  assert.ok(text.includes("const trailingSeat = seatEntriesOf ? seatEntriesOf('sidebar.session.row.trailing') : []"),
    'the trailing seat must be read from the ledger')
  assert.ok(text.includes('        trailingSeat,\n        rename:'),
    'the seat must reach SessionRow through sessionActions')
  assert.ok(text.includes('const trailingNode = !node.blank && trailingSeats.length > 0'),
    'blank rows carry no trailing cell (shipped rule)')
  assert.ok(text.includes("E(QuietBoundary, {\n          key: 'trailing-seat-' + index,"),
    'each occupant renders behind the render-crash boundary')
  assert.ok(text.includes('ownerProps: { sessionId: node.id }'),
    'the seat owner receives only the sessionId alpha.2 declares')
  // Resting-cell order must mirror Rows.tsx, or the icon lands left of the time.
  const timeAt = text.indexOf("className: 'bw-row-time'")
  const trailingAt = text.indexOf('        trailingNode,', timeAt)
  const pinAt = text.indexOf("className: 'bw-pin-indicator'", timeAt)
  assert.ok(timeAt > 0 && trailingAt > timeAt && pinAt > trailingAt,
    'trailing must sit between the time cell and the pin marker')
  // Same visibility rule as the shipped resting cell: hidden while hover
  // actions replace it.
  assert.ok(text.includes("'.bw-row-trailing{flex:none;display:inline-flex;align-items:center;gap:6px;"),
    'the trailing strip needs its resting-cell layout')
  assert.ok(text.includes('.bw-row:hover .bw-row-trailing'),
    'the trailing strip must yield to the hover actions like time/pin')
})

test('collapsed rail add button never reaches startAddFlow before initialization', () => {
  const text = clientText()
  // Regression: the rail renders before the main tree, but startAddFlow is a
  // const declared later in the component body. An early return placed above
  // it left the click handler in the temporal dead zone; the first collapsed
  // click threw "Cannot access 'startAddFlow' before initialization".
  const flowAt = text.indexOf('const startAddFlow = () => {')
  const refAt = text.indexOf('startAddFlowRef.current = startAddFlow')
  const railAt = text.indexOf('      if (!wide) {')
  assert.ok(flowAt > 0 && refAt > flowAt && railAt > refAt,
    'the collapsed rail must render only after startAddFlow is initialized')
  assert.ok(text.includes('onClick: () => { expandSidebar(); startAddFlow() }'),
    'the rail button must still expand and start the add flow')
})

test('issue #13: local reads and writes ride the PRIVATE store instance', () => {
  const text = clientText()
  // The bundle creates its own instance once (defineStore returns a HANDLE;
  // only .create() yields actions + a live snapshot source).
  assert.ok(text.includes('const viewInstance = viewStore.create()'),
    'the private instance must be created in apply')
  assert.ok(text.includes('const useViewStore = typeof React.useSyncExternalStore === \'function\''),
    'the private selector hook must exist')
  // Both seats switch to it through the inject face, keeping the ORIGINAL
  // prop names so a shadowing occupant cannot reach local state anymore.
  // Both seats (BetterBrowser + BetterWorkspacePluginCard) switch the same
  // way — rename the injected props, rebind to the private face.
  assert.equal((text.match(/useStore: injectedUseStore, actions: injectedActions,/g) || []).length, 2,
    'both seats must rename the injected props')
  assert.equal((text.match(/const actions = localStoreFace && localStoreFace.actions \? localStoreFace\.actions : injectedActions/g) || []).length, 2,
    'both seats must rebind actions to the private face')
  // The frame-wide group picker shares the same state as the browser and settings.
  assert.equal((text.match(/localStore: \(\) => \(\{ useStore: useViewStore, actions: viewInstance.actions \}\)/g) || []).length, 3,
    'browser, settings and new session overlay must carry the private store getter')
})

/* ------------------------------ v0.36.0 ------------------------------ */

test('v0.47.0: workspace and folder drops write ids and registry order, never titles', () => {
  const text = clientText()
  // A workspace drag remembers its membership and its level.
  assert.match(text, /groupId: workspace\.groupId \|\| null/)
  assert.match(text, /levelKey: workspace\.levelKey \|\| ''/)
  // Dropped on a row: join that row's group, anchor in the host registry.
  assert.match(text, /const targetGroup = targetWorkspace\.groupId \|\| null/)
  assert.match(text, /type: 'assignWorkspace', workspaceId: source\.workspaceId, groupId: targetGroup/)
  assert.match(text, /insertWorkspaceBefore\(source\.workspaceId, anchor\)/)
  // Dropped on a group edge: join the group's PARENT, anchor beside the block.
  assert.match(text, /const targetParent = groupParent\(targetIdPath\)/)
  assert.match(text, /const members = node \? collectMemberIds\(node\) : \[\]/)
  assert.match(text, /nextRegistryIdAfter\(members\[members\.length - 1\]\)/)
  // Dropped INTO a group: the assignment is the whole move.
  assert.match(text, /const commitWorkspaceMoveInto = \(folderIdPath\) => \{/)
  assert.match(text, /type: 'assignWorkspace', workspaceId: source\.workspaceId, groupId: folderIdPath/)
  // Group moves only ever place a group id under a parent id.
  assert.match(text, /const targetLevel = workspace\.levelKey \|\| ''/)
  assert.match(text, /const targetParent = levelParentOf\(targetLevel\)/)
  assert.match(text, /if \(groupScope\(source\.id\) !== targetScope\)/)
  assert.match(text, /isGroupDescendant\(targetParent, source\.id\)/)
  assert.match(text, /placeGroup\(source\.id, targetParent, zone === 'after' \? 'after' : 'before', null\)/)
  assert.match(text, /placeGroup\(source\.id, targetIdPath, 'into', null\)/)
  assert.match(text, /if \(groupParent\(source\.id\) !== parent\)/)
  assert.match(text, /placeGroup\(source\.id, parent, zone, targetIdPath\)/)
  const start = text.indexOf('const commitWorkspaceDrop')
  const end = text.indexOf('/* ---------------------- session drag & drop')
  assert.ok(start !== -1 && end > start, 'the commit block exists')
  assert.doesNotMatch(text.slice(start, end), /renameWorkspace|renameByUser|retitleGroupMember/, 'no commit path rewrites a title')
})

test('v0.47.0: group hover refuses only self, descendants and cross-scope drops', () => {
  const text = clientText()
  assert.match(text, /const folderDropEvents = \(idPath, path, node\) => \(\{/)
  assert.match(text, /idPath,\n                id: idPath,\n                path: idPath,\n                memberIds: collectMemberIds\(node\),\n                levelKey: groupParent\(idPath\) \|\| '',/,
    'the drag source is a group id')
  assert.match(text, /if \(source\.id === idPath\) \{ clearOver\('folder', idPath\); return \}/, 'a group cannot land on itself')
  assert.match(text, /if \(isGroupDescendant\(idPath, source\.id\)\) \{ clearOver\('folder', idPath\); return \}/, 'nor inside its own subtree')
  assert.match(text, /if \(isGroupDescendant\(source\.id, idPath\) && zone !== 'into'\) \{ clearOver\('folder', idPath\); return \}/, 'on an ancestor only INTO is meaningful')
  assert.match(text, /if \(isOwnDescendantScope\(diskScopeOf\(idPath\), drag\.source\.workspaceId\)\) \{ clearOver\('folder', idPath\); return \}/, 'a workspace cannot enter its own disk subtree')
  assert.match(text, /if \(isOwnDescendantScope\(diskScopeOf\(idPath\), drag\.source\.workspaceId\)\) return/)
  // Session-group hover: same rule, and the parent decides the level.
  assert.match(text, /const parentPath = zone === 'into' \? path : groupParent\(path\)/)
  assert.match(text, /if \(parentPath === source\.id \|\| isGroupDescendant\(parentPath, source\.id\)\) \{/)
  assert.match(text, /parentPath, anchorId: zone === 'into' \? null : path/)
})

test('v0.47.0: group order is persisted per level, groups never interleave with workspaces', () => {
  const text = clientText()
  // v0.47.0: single-child chains are NOT merged — a parent that disappeared
  // into "parent/child" could no longer be renamed, moved or deleted.
  assert.doesNotMatch(text, /compressTree|materializeChain/)
  assert.match(text, /const reorderGroupsOp = \(kind, scope, parentId, ids\) => \(kind === 'session'/)
  assert.match(text, /\? \{ type: 'reorderGroups', kind, workspaceId: scope, parentId: parentId \|\| null, ids \}/)
  assert.match(text, /: \{ type: 'reorderGroups', kind, scopeKey: scope, parentId: parentId \|\| null, ids \}/)
  assert.match(text, /const ids = siblingGroupIdsOf\(groupState, kind, scope, parentId \|\| null\)/)
  assert.match(text, /\{ type: 'moveGroup', groupId, parentId: parentId \|\| null \},/)
  // The rendered level is groups first, then bare workspaces in registry order.
  assert.match(text, /node\.seq = node\.folders\.map\(\(child\) => \(\{ kind: 'folder', node: child \}\)\)\n            \.concat\(node\.workspaces\.map\(\(entry\) => \(\{ kind: 'ws', entry \}\)\)\)/)
  assert.doesNotMatch(text, /orderTokensWith|orderTokensWithout|writeLevelOrder/, 'the mixed-token ordering machinery is gone')
})

test('v0.47.0: a container workspace cannot be dropped inside its own disk subtree', () => {
  const text = clientText()
  assert.match(text, /const diskScopeOf = \(id\) => \{\n        const scope = groupScope\(id\)\n        return scope && diskParentMap\.has\(scope\) \? scope : null\n      \}/)
  assert.match(text, /const isOwnDescendantScope = \(diskScope, workspaceId\) => \{/)
  assert.match(text, /if \(isOwnDescendantScope\(diskScopeOf\(idPath\), drag\.source\.workspaceId\)\) \{ clearOver\('folder', idPath\); return \}/)
  assert.match(text, /if \(isOwnDescendantScope\(diskScopeOf\(idPath\), drag\.source\.workspaceId\)\) return/)
  assert.equal((text.match(/isOwnDescendantScope\(/g) || []).length, 4, 'one definition, three drop gates')
})

test('v0.47.0: a level-mate group nests, lifts and survives a resting drag', () => {
  const text = clientText()
  assert.match(text, /beginDrag\(\{ kind: 'sgroup', source: \{ workspaceId, id: path, path, name: groupNameOf\(path\) \}, over: null \}\)/)
  assert.match(text, /if \(over\.kind === 'ws-root' && over\.target === workspaceId\) \{\n            commitSgroupPlace\(live\.source, null, null, 'after'\)/)
  assert.match(text, /commitSgroupPlace\(live\.source, groupParent\(over\.target\), over\.target, over\.zone\)/)
  assert.match(text, /commitSgroupPlace\(live\.source, over\.target, null, 'into'\)/)
  assert.match(text, /const commitSgroupPlace = \(source, parentId, anchorId, zone\) => \{/)
  assert.match(text, /const parent = parentId \|\| null/)
  assert.match(text, /if \(isGroupDescendant\(parent, source\.id\)\) return/)
  assert.match(text, /placeGroup\(source\.id, parent, zone === 'after' \? 'after' : 'before', anchorId \|\| null\)/)
  const start = text.indexOf('const commitSgroupPlace')
  const end = text.indexOf('const commitSessionMoveInto')
  assert.ok(start !== -1 && end > start)
  assert.doesNotMatch(text.slice(start, end), /rename|retitle/, 'a group move never touches a session title')
})


test('flat last-updated order is global, preserving blank and pinned sections', () => {
  const source = clientText()
  const helperStart = source.indexOf('    const pinnedPartition = (rows) => {')
  const helperEnd = source.indexOf('    const sessionTitleOf = ', helperStart)
  const flatStart = source.indexOf('      const renderFlatRows = (')
  const flatEnd = source.indexOf('      const renderUngroupedBlock = ', flatStart)
  assert.ok(helperStart !== -1 && helperEnd > helperStart && flatStart !== -1 && flatEnd > flatStart)
  const render = new Function('items', 'visibleSessionsOf', 'ungrouped', 'orderBy', 'currentId', 'renderSessionRow',
    'const sessionAgeDays = 0, searching = false;\n' + source.slice(helperStart, helperEnd) + '\n' + source.slice(flatStart, flatEnd) + '\nreturn renderFlatRows({ids:null}, ungrouped)')

  const workspaces = [{ workspaceId: 'a' }, { workspaceId: 'b' }]
  const sessions = {
    a: [
      { id: 'a-old', title: 'a/old', updatedAt: 10 },
      { id: 'a-pin', title: 'a/pin', updatedAt: 20, pinned: true },
    ],
    b: [
      { id: 'b-recent', title: 'b/recent', updatedAt: 80 },
      { id: 'b-pin', title: 'b/pin', updatedAt: 60, pinned: true },
    ],
  }
  const ungrouped = [
    { id: 'loose-newest', title: 'loose', updatedAt: 100 },
    { id: 'blank', title: 'New Session', updatedAt: 0, blank: true },
  ]
  const run = (orderBy, rows = ungrouped) => render(
    workspaces, (w) => sessions[w.workspaceId], rows, orderBy, 'blank', (s) => s)
  assert.deepEqual(run('updated').map(s => s.id), [
    'blank', 'b-pin', 'a-pin', 'loose-newest', 'b-recent', 'a-old',
  ])
  // Preserve full names in flat mode; only grouping modes split by '/'.
  assert.equal(run('updated').find(s => s.id === 'b-recent').leaf, 'b/recent')
  // Manual view deliberately retains caller order; no global sort.
  assert.deepEqual(run('manual').map(s => s.id), [
    'a-old', 'a-pin', 'b-recent', 'b-pin', 'loose-newest', 'blank',
  ])
  // Blank still leads when there are NO pinned sessions.
  const noPins = Object.fromEntries(Object.entries(sessions).map(([key, value]) =>
    [key, value.map(s => ({ ...s, pinned: false }))]))
  const noPinRender = (w) => noPins[w.workspaceId]
  const withoutPins = render(workspaces, noPinRender, ungrouped, 'updated', 'blank', (s) => s)
  assert.deepEqual(withoutPins.map(s => s.id), [
    'blank', 'loose-newest', 'b-recent', 'b-pin', 'a-pin', 'a-old',
  ])
})
test('issue #52: last-updated orders workspace containers and groups to the active subtree', () => {
  const text = clientText()
  const helpers = new Function(text.slice(
    text.indexOf('const basename ='),
    text.indexOf('const splitPlainSegs ='),
  ) + text.slice(
    text.indexOf('const splitPlainSegs ='),
    text.indexOf('const normPath ='),
  ) + text.slice(
    text.indexOf('const DISK_SEP ='),
    text.indexOf('const countWorkspaces ='),
  ) + text.slice(
    text.indexOf('const groupOrderCompare ='),
    text.indexOf('// rc.1: the shared context menu'),
  ) + '\nreturn { buildTree, orderWorkspaceTreeByRecency, orderWorkspaceListByRecency }')()
  const { buildTree, orderWorkspaceTreeByRecency, orderWorkspaceListByRecency } = helpers

  const items = [
    { workspaceId: 'a', title: 'A', path: '/repo/a' },
    { workspaceId: 'b', title: 'B', path: '/repo/b' },
    { workspaceId: 'c', title: 'C', path: '/repo/c' },
    { workspaceId: 'd', title: 'D', path: '/repo/d' },
  ]
  const groups = {
    version: 1,
    revision: 1,
    sessionGroups: {},
    sessionMembers: {},
    workspaceGroups: {
      g1: { scopeKey: '', parentId: null, name: 'G1', order: 0 },
      g1a: { scopeKey: '', parentId: 'g1', name: 'G1A', order: 0 },
      g1b: { scopeKey: '', parentId: 'g1', name: 'G1B', order: 1 },
      g2: { scopeKey: '', parentId: null, name: 'G2', order: 1 },
    },
    workspaceMembers: {
      a: { scopeKey: '', groupId: 'g1a' },
      b: { scopeKey: '', groupId: 'g1b' },
      c: { scopeKey: '', groupId: 'g2' },
    },
    migration: {},
  }
  const activity = { a: 15, b: 70, c: 50, d: 70 }
  const labelOfSeq = (tree) => tree.seq.map((row) => (row.kind === 'ws'
    ? row.entry.workspaceId.toUpperCase() : row.node.name))
  const manual = buildTree(items, 'slash', null, null, groups)
  assert.deepEqual(labelOfSeq(manual), ['G1', 'G2', 'D'], 'manual keeps the registry and group order')
  assert.deepEqual(manual.folders[0].folders.map((f) => f.name), ['G1A', 'G1B'])

  assert.equal(orderWorkspaceTreeByRecency(manual, (id) => activity[id]), manual)
  assert.deepEqual(labelOfSeq(manual), ['G1', 'D', 'G2'], 'groups and bare workspaces are ranked together')
  assert.deepEqual(manual.folders[0].folders.map((f) => f.name), ['G1B', 'G1A'],
    'a nested group ranks by the newest session in its own subtree')
  assert.equal(manual.folders[0].activityAt, 70)
  assert.equal(manual.folders[1].activityAt, 50)
  assert.equal(manual.activityAt, 70)

  const tied = buildTree(items, 'slash', null, null, groups)
  orderWorkspaceTreeByRecency(tied, (id) => activity[id])
  assert.deepEqual(labelOfSeq(tied), ['G1', 'D', 'G2'], 'ties keep the pre-sort order (G1 before D)')
  const zero = buildTree(items, 'slash', null, null, groups)
  orderWorkspaceTreeByRecency(zero, () => 0)
  assert.deepEqual(labelOfSeq(zero), ['G1', 'G2', 'D'], 'no activity writes nothing over the manual order')
  assert.deepEqual(orderWorkspaceListByRecency(items, (id) => activity[id]).map((w) => w.workspaceId),
    ['b', 'd', 'c', 'a'], 'the official flat workspace view gets the same stable recency sort')

  const diskItems = [
    { workspaceId: 'c', title: 'C', path: '/repo/c' },
    { workspaceId: 'd', title: 'D', path: '/repo/d' },
    { workspaceId: 'a', title: 'A', path: '/repo/a' },
    { workspaceId: 'b', title: 'B', path: '/repo/a/b' },
  ]
  const disk = buildTree(diskItems, 'disk')
  assert.deepEqual(disk.workspaces.map((w) => w.workspaceId), ['c', 'd', 'a'])
  orderWorkspaceTreeByRecency(disk, (id) => ({ a: 10, b: 90, c: 50, d: 40 }[id]))
  assert.deepEqual(disk.workspaces.map((w) => w.workspaceId), ['a', 'c', 'd'],
    'a disk child activity lifts its owning parent workspace')
  assert.equal(disk.activityAt, 90)
  assert.equal(disk.workspaces[0].sub.activityAt, 90)

  // v1.0.0: orderBy orders sessions ONLY — workspaces, groups and capsules keep manual order.
  assert.ok(!text.includes('orderWorkspaceTreeByRecency(built'), 'BetterBrowser never recency-sorts workspace tree by orderBy')
  assert.ok(!text.includes('orderWorkspaceListByRecency(items'), 'BetterBrowser never recency-sorts flat workspace list by orderBy')
  assert.ok(!text.includes('workspaceActivityAt'), 'no workspace activity recency map drives container ordering')
  assert.ok(!text.includes('recencyReorderBlocked'), 'orderBy never blocks workspace or group manual drag reorder')
  assert.ok(text.includes('const onTabReorderStart = () => {}'), 'capsule reorder start never flips session orderBy to manual')
  assert.ok(text.includes('const flatWorkspaces = items || []'), 'flat workspace list keeps host order regardless of orderBy')
  assert.ok(text.includes("if (orderBy === 'updated') return orderSessionsByRecency(rows, currentId)"), 'sessions inside workspaces still recency-sort when orderBy is updated')
})

test('sidebar integrations mount at the native workspace scroller', () => {
  const text = clientText()
  assert.ok(text.includes("className: 'bw-tree', id: panelId, ref: treeRef, 'data-sidebar-list-area': ''"))
  assert.equal((text.match(/'data-sidebar-list-area'/g) || []).length, 1,
    'one mount marker on the single sidebar root')
})

/**
 * Regression (v0.36.9): a workspace that CONTAINS the drop target — the disk
 * scope ancestor, e.g. the "用户目录" container dragged onto its own group
 * "工作" or onto a workspace row inside it — must refuse every band. The old
 * code renamed the container under its own subtree ("工作/用户目录"; the lift
 * path even wrote the raw scope id into the title, "2d412faa…/用户目录").
 */

test('v0.36.13: every tree-shaped surface shares ONE view rule (no per-surface drift)', () => {
  const text = clientText()
  // THE recurring bug class: a surface renders a hierarchy but keeps its own
  // private view condition, so toggling a grouping mode leaves ONE surface
  // scattering rows the others keep as a tree (v0.36.11 sidebar vs v0.36.13
  // picker). The rule lives once per surface, and all of them agree:
  // "workspaces" + a name layer ON renders the tree; only a purely-disk flat
  // view or 'flat' collapses.
  const rule = /groupBy === 'workspace' && workspaceGroupMode !==? 'disk'/
  const surfaces = [
    ['sidebar tree memo', /const mode = branchLayout === 'workspace' && workspaceGroupMode !== 'disk' \? 'slash' : workspaceGroupMode/],
    ['sidebar rawTree', /const rawTree = tree\b/],
    ['new-group chooser treeView', /const treeView = groupBy === 'workspace-tree'\s*\n\s*\|\| \(groupBy === 'workspace' && workspaceGroupMode !== 'disk'\)/],
    ['session picker flatMode', /const flatMode = groupBy === 'flat'\s*\n\s*\|\| \(groupBy === 'workspace' && groupMode === 'disk'\)/],
  ]
  for (const [name, re] of surfaces) assert.match(text, re, name + ' must carry the shared view rule')
  // HeroWorkspacePicker owns its local selector `groupMode`; referencing the outer
  // `workspaceGroupMode` name throws ReferenceError under groupBy='workspace' + non-flat group.
  const heroPickerStart = text.indexOf('function HeroWorkspacePicker(')
  const heroPickerEnd = text.indexOf('function BetterBrowser(', heroPickerStart)
  assert.ok(heroPickerStart >= 0 && heroPickerEnd > heroPickerStart, 'picker block locates cleanly')
  const heroPickerSrc = text.slice(heroPickerStart, heroPickerEnd)
  assert.ok(!/(?<![.\w])workspaceGroupMode(?!\w)/.test(heroPickerSrc), 'HeroWorkspacePicker must not reference bare workspaceGroupMode')
  assert.ok(/const groupMode\b/.test(heroPickerSrc), 'HeroWorkspacePicker declares local groupMode')
  assert.match(text, rule, 'the shared rule names groupBy and the name layer together')
  // The ancestor-active walk (v0.36.12) must be view-agnostic: it recurses the
  // mixed sequence itself instead of asking which mode produced it.
  assert.match(text, /const nodeHoldsCurrent = \(level\) => \{[\s\S]{0,220}for \(const item of levelSeqOf\(level\)\)/,
    'ancestor folder active walks the rendered tree, not a view branch')
})

test('v0.36.14: unnamed rows use the official Untitled label in every language (issue #16)', () => {
  const text = clientText()
  const locales = [...text.matchAll(/\/\* locale: ([\w-]+) \*\//g)].map((match) => match[1])
  assert.equal(locales.length, 19, 'the LOCALES table must still carry 19 marked languages')
  const entries = [...text.matchAll(/'session\.untitled':\s*'([^']*)'/g)].map((match) => match[1])
  assert.equal(entries.length, 21, 'every shipped language must define session.untitled')
  entries.forEach((value, index) => {
    const tag = index === 0 ? 'zh' : index === 1 ? 'en' : locales[index - 2]
    assert.ok(value.length > 0, tag + ': session.untitled must not be empty')
  })
  assert.equal(entries[0], '未命名')
  assert.equal(entries[1], 'Untitled')
  // The official label is the ONLY terminal fallback: the host displayTitle
  // (project basename) must never become a row title again.
  const start = text.indexOf('const sessionTitleOf =')
  const end = text.indexOf('/**', start)
  assert.ok(start !== -1 && end !== -1)
  const body = text.slice(start, end)
  assert.match(body, /return t\('session\.untitled'\)/)
  assert.doesNotMatch(body, /summary\.displayTitle/)
})

test('v0.39.1: only real subagents count as running children (issue #18)', () => {
  const text = clientText()
  // The reported defect: an ordinary Fork keeps parentId for lineage, so a raw
  // parent-link walk treated the running fork as a running subagent of its
  // idle parent. The walk must key on origin === 'subagent', and a live status
  // must override the summary's stale running flag.
  const start = text.indexOf('    const subagentRunningCounts =')
  const end = text.indexOf('    /**\n     * Session tree inside one workspace', start)
  assert.ok(start !== -1 && end > start, 'subagentRunningCounts stays a self-contained helper')
  const subagentRunningCounts = new Function(
    text.slice(start, end) + '\nreturn subagentRunningCounts',
  )()
  const byId = {
    parent: { id: 'parent', running: false },
    sub: { id: 'sub', parentId: 'parent', origin: 'subagent', running: true },
    nested: { id: 'nested', parentId: 'sub', origin: 'subagent', running: true },
    fork: { id: 'fork', parentId: 'parent', running: true },
  }
  const counts = subagentRunningCounts(byId, new Map())
  assert.equal(counts.get('parent'), 2, 'real subagent plus its running descendant')
  assert.equal(counts.get('sub'), 1)
  assert.equal(counts.get('fork'), 0, 'an ordinary fork is never a subagent child')
  const live = new Map([['sub', { running: false }]])
  assert.equal(subagentRunningCounts(byId, live).get('parent'), 1,
    'live status false overrides a stale summary running flag')
  assert.match(text, /running: \(st && st\.running !== undefined \? st\.running : summary\.running\) === true,/,
    'row status also prefers an explicit live false')
})

test('session age filter hides old rows without archiving them', () => {
  const source = clientText()
  const helperStart = source.indexOf('    const filterSessionsByAge = (')
  const helperEnd = source.indexOf('    const sessionTitleOf = ', helperStart)
  assert.ok(helperStart !== -1 && helperEnd > helperStart, 'the age filter helper is present')
  const filter = new Function('rows', 'days', 'currentId', 'searching',
    source.slice(helperStart, helperEnd) + '\nreturn filterSessionsByAge')()

  const now = Date.now()
  const stale = now - 10 * 86400000
  const recent = now - 86400000
  const rows = [
    { id: 'old', updatedAt: stale },
    { id: 'recent', updatedAt: recent },
    { id: 'blank', updatedAt: stale, blank: true },
    { id: 'current', updatedAt: stale },
    { id: 'pinned', updatedAt: stale, pinned: true },
    { id: 'running', updatedAt: stale, running: true },
    { id: 'pending', updatedAt: stale, pending: true },
    { id: 'completed', updatedAt: stale, completed: true },
    { id: 'subagents', updatedAt: stale, subagents: 1 },
    { id: 'unknown', updatedAt: 0 },
  ]
  const visible = (days, currentId = 'current', searching = false) =>
    filter(rows, days, currentId, searching).map(row => row.id)
  assert.deepEqual(visible(7), [
    'recent', 'blank', 'current', 'pinned', 'running', 'pending', 'completed', 'subagents', 'unknown',
  ], 'only an old idle row disappears; every active/blank/unknown row is exempt')
  assert.deepEqual(visible(7, 'other'), [
    'recent', 'blank', 'pinned', 'running', 'pending', 'completed', 'subagents', 'unknown',
  ], 'the current-session exemption belongs to the actual current id')
  assert.equal(filter(rows, 0, 'current', false), rows, 'off returns the original list')
  assert.equal(filter(rows, 7, 'current', true), rows, 'search always returns everything')
  assert.deepEqual(visible(3), [
    'recent', 'blank', 'current', 'pinned', 'running', 'pending', 'completed', 'subagents', 'unknown',
  ], 'a 3-day window still hides the 10-day-old row')

  const text = clientText()
  assert.match(text, /const filterSessionsByAge = \(rows, days, currentId, searching\)/)
  assert.match(text, /row\.blank \|\| row\.id === currentId \|\| row\.pinned/)
  assert.match(text, /row\.running \|\| row\.pending \|\| row\.completed \|\| row\.subagents > 0/)
  assert.match(text, /if \(!rows \|\| rows\.length === 0 \|\| searching \|\| !\(days > 0\)\) return rows \|\| \[\]/)
  assert.match(text, /sessionLimit: 'dsh', sessionAgeDays: 0, appearance:/)
  // The settings card reads the preference from its own prefs; the browser
  // reads prefsMap. A missing definition used to crash both surfaces.
  const settings = text.slice(text.indexOf('    function BetterWorkspaceSettings('), text.indexOf('    function BetterBrowser('))
  assert.match(settings, /Number\(prefs\.sessionAgeDays\)/)
  assert.doesNotMatch(settings, /prefsMap/)
  assert.match(text, /const rawAgeDays = Math\.floor\(Number\(prefsMap\.sessionAgeDays\)\)/)
  assert.match(text, /const sessionAgeDays = Number\.isFinite\(rawAgeDays\)/)
  assert.match(text, /const ageVisible = workspace => filterSessionsByAge\(sessionsOf\(workspace\), sessionAgeDays, currentId, searching\)/)
  assert.match(text, /const visibleSessionsOf = workspace => filteredRows .* : ageVisible\(workspace\)/)
  assert.match(text, /const full = visibleSessionsOf\(workspace\)/)
  assert.match(text, /const count = countSessionTree\(buildSessionTree\(visibleSessionsOf\(workspace\)/)
  assert.match(text, /if \(Array\.isArray\(workspace\.sessionIds\) && visibleSessionsOf\(workspace\)\.length > 0\) return true/)
  assert.match(text, /t\('settings\.sessionAge'\)/)
  assert.match(text, /setPref\('sessionAgeDays', value\)/)
})

test('settings page: tabs, tooltip hints, isolated blocks and day units (issues #37/#38/#39/#40/#41)', () => {
  const text = clientText()
  const settings = text.slice(
    text.indexOf('    function BetterWorkspaceSettings('),
    text.indexOf('    /* --------- settings → plug-ins card'),
  )
  assert.ok(settings.length > 1000, 'the settings component is present')
  // #41: one caller-owned tab panel, never the old collapsible sections.
  assert.match(settings, /E\(SettingsTabList, \{ value: tab, onChange: setTab, t \}\)/)
  assert.match(settings, /role: 'tabpanel'/)
  assert.match(settings, /id: 'bw-settings-panel-' \+ tab/)
  assert.doesNotMatch(settings, /bw-fold|fold\('settings\.group/)
  assert.match(text, /const SETTINGS_TABS = \[[\s\S]{0,400}'tree',[\s\S]{0,200}'interaction',[\s\S]{0,200}'appearance'/)
  assert.match(text, /E\(ui\.SegmentedTabs, \{[\s\S]{0,220}size: 'sm'/)
  // SettingsInfo stays available for compact supplementary help (Tooltip when host provides it).
  assert.match(text, /function SettingsInfo\(\{ label \}\)/)
  assert.match(text, /E\(ui\.Tooltip, \{ label, side: 'top', maxWidth: 320, portal: true, openOnClick: true \}/)
  assert.match(text, /'aria-label': label,/)
  // Each setting owns its label row, visible hint text, and bottom divider.
  assert.match(settings, /className: 'bw-setting'/)
  assert.match(settings, /className: 'bw-setting-head'/)
  assert.match(settings, /className: 'bw-settings-panel'/)
  assert.match(text, /\.bw-setting\{[^}]*gap:8px/)
  assert.match(text, /\.bw-settings-panel\{[^}]*gap:0/)
  assert.match(settings, /className: 'bw-setting-hint'/)
  assert.match(text, /\.bw-setting-hint\{[^}]*font-size:12px/)
  assert.ok(text.includes("className: 'bw-settings-page'"), 'page container drops legacy bordered card')
  // #40: full-day labels in all 21 dictionaries, selected by the card.
  assert.equal((text.match(/'settings\.sessionAge\.days':/g) || []).length, 21)
  assert.match(text, /settings\.sessionAge\.days'\)\.replace\('\{n\}', String\(days\)\)/)
  assert.match(text, /'settings\.sessionAge': ['"]Hide sessions not updated for['"]/)
  assert.match(text, /'settings\.sessionAge\.days': ['"]\{n\} days['"]/)
  // #37: active segments and primary buttons keep their label readable.
  assert.match(text, /\.bw-seg-btn-active\{[^}]*color:var\(--dsw-alias-label-primary-foreground/)
  assert.match(text, /\.bw-btn-primary\{[^}]*color:var\(--dsw-alias-label-primary-foreground/)
  assert.doesNotMatch(text, /bw-fold(?:Head|Chevron|Title)/)
  assert.doesNotMatch(text, /\.bw-fold\{/)
})

test('closing an expanded workspace restores the per-workspace preview for its own branch only', () => {
  const source = read('src/client.js')
  const slice = (start, end) => {
    const from = source.indexOf(start)
    const to = source.indexOf(end, from)
    assert.ok(from >= 0 && to > from)
    return source.slice(from, to)
  }
  const render = new Function('state', 'searching', 'workspace', `
    const filtering = false
    const E = (type, props, ...children) => ({ type, props, children })
    const WorkspaceRow = 'workspace', workspaceVisible = () => true
    const visibleSessionsOf = entry => entry.sessions
    const countSessionTree = node => node.sessions.length
    const buildSessionTree = sessions => ({ sessions, groups: [] })
    const getGroupState = () => ({})
    const groupMemberIds = new Map()
    const hideFilteredSessionGroups = tree => tree
    const sessionGroupOrderMap = {}, sessionGroupOpen = () => true
    const renderSessionRow = node => node.title
    const hasDeclared = () => false, sessionSlash = false, sessFolders = {}
    const sessionLimit = 5, countActive = false, currentId = undefined, normalizedQuery = 'no match'
    const contentShownIds = new Set()
    const sessionPosition = 'before'
    const limitLifted = state.lifted
    const setLimitLifted = update => { state.lifted = update(state.lifted) }
    const sessionsOpenOf = id => state.open[id] !== false
    const actions = { setSessionsExpanded: (id, open) => { state.open[id] = open } }
    const noop = () => undefined, t = key => key, openCtx = noop, wsHasCurrent = noop
    const wsDropHalf = noop, wsRootDropActive = noop, wsGroupIntoActive = noop
    const workspaceDragEvents = noop, rowStyleOf = noop, styleEntry = noop, treeIconColorOf = () => null
    const shortcutRowOf = noop, shortcutLabel = noop, shortcutAria = noop, workspaceHoverBody = undefined
    const ctx = null, activeContextMenu = null, startSession = noop
    const useContextMenu = undefined, useContextMenuOpener = undefined, useContextMenuTarget = undefined
    const renderFactorySlot = undefined
    const prefsMap = {}
    const officialT = undefined
    ${slice('const SESSION_PREVIEW_STEP =', 'const createViewStore')}
    ${slice('const levelSeqOf =', 'const levelTokenOf =')}
    ${slice('const renderSessionTree =', 'const renderSessionRow =')}
    ${slice('const clearBranchSessionLimits =', '// Official folderActive semantics')}
    const renderLevelRows = (level, depth) => levelSeqOf(level).flatMap(item => {
      if (item.kind === 'ws') return renderWorkspaceEntry({ workspace: item.entry }, depth)
      if (item.node.kind === 'ws') return renderWorkspaceEntry({ workspace: item.node.workspace }, depth)
      return renderLevelRows(item.node, depth)
    })
    return renderWorkspaceEntry({ workspace }, 0)
  `)
  const make = workspaceId => ({
    workspaceId,
    sessions: Array.from({ length: 6 }, (_, index) => ({
      id: `${workspaceId}-${index}`, title: `${workspaceId} ${index}`,
    })),
  })
  const parent = make('parent'), child = make('child'), nested = make('nested'), sibling = make('sibling')
  parent.sub = { seq: [
    { kind: 'ws', entry: child },
    { kind: 'folder', node: { folders: [{ kind: 'ws', workspace: nested }] } },
  ] }
  const state = { open: { nested: false }, lifted: {} }
  const toggle = (id, root = parent, search = false) => render(state, search, root)
    .find(row => row?.type === 'workspace' && row.props.workspace.workspaceId === id).props.onToggle()
  const histories = (id, root = parent) => render(state, false, root)
    .filter(row => typeof row === 'string' && row.startsWith(id + ' ')).length
  const showMore = (id, root = parent) => render(state, false, root)
    .find(row => row?.type === 'button' && row.props.key === 'lim-' + id).props.onClick()
  for (const id of ['parent', 'child']) {
    assert.equal(histories(id), 5)
    showMore(id)
    assert.equal(histories(id), 6)
  }
  showMore('sibling', sibling)
  state.lifted.nested = true // a previously lifted descendant with a saved collapsed toggle
  toggle('parent', parent, true)
  assert.deepEqual(state.lifted, { parent: Infinity, child: Infinity, nested: true, sibling: Infinity })
  assert.deepEqual(state.open, { nested: false })
  toggle('parent')
  assert.deepEqual(state.lifted, { sibling: Infinity })
  assert.deepEqual(state.open, { nested: false, parent: false })
  assert.equal(histories('parent'), 0)
  toggle('parent')
  assert.equal(histories('parent'), 5)
  assert.equal(histories('child'), 5)
  assert.equal(histories('nested'), 0)
  assert.equal(histories('sibling', sibling), 6)
})
test('v0.48.0: session position places own sessions before or after nested workspaces (issue #34)', () => {
  const source = read('src/client.js')
  const slice = (start, end) => {
    const from = source.indexOf(start)
    const to = source.indexOf(end, from)
    assert.ok(from >= 0 && to > from)
    return source.slice(from, to)
  }
  const render = new Function('position', 'workspace', 'searching', `
    const filtering = false
    const E = (type, props, ...children) => ({ type, props, children })
    const WorkspaceRow = 'workspace', workspaceVisible = () => true
    const visibleSessionsOf = entry => entry.sessions
    const countSessionTree = node => node.sessions.length
    const buildSessionTree = sessions => ({ sessions, groups: [] })
    const getGroupState = () => ({})
    const groupMemberIds = new Map()
    const hideFilteredSessionGroups = tree => tree
    const sessionGroupOrderMap = {}, sessionGroupOpen = () => true
    const renderSessionRow = node => node.title
    const hasDeclared = () => false, sessionSlash = false, sessFolders = {}
    const sessionLimit = 0, countActive = false, currentId = undefined, normalizedQuery = ''
    const sessionPosition = position
    const limitLifted = {}, setLimitLifted = () => {}
    const sessionsOpenOf = () => true
    const actions = { setSessionsExpanded: () => undefined }
    const noop = () => undefined, t = key => key, openCtx = noop, wsHasCurrent = noop
    const wsDropHalf = noop, wsRootDropActive = noop, wsGroupIntoActive = noop
    const workspaceDragEvents = noop, rowStyleOf = noop, styleEntry = noop, treeIconColorOf = () => null
    const shortcutRowOf = noop, shortcutLabel = noop, shortcutAria = noop, workspaceHoverBody = undefined
    const ctx = null, activeContextMenu = null, startSession = noop
    const useContextMenu = undefined, useContextMenuOpener = undefined, useContextMenuTarget = undefined
    const renderFactorySlot = undefined
    const prefsMap = {}
    const officialT = undefined
    ${slice('const SESSION_PREVIEW_STEP =', 'const createViewStore')}
    ${slice('const levelSeqOf =', 'const levelTokenOf =')}
    ${slice('const renderSessionTree =', 'const renderSessionRow =')}
    ${slice('const clearBranchSessionLimits =', '// Official folderActive semantics')}
    const renderLevelRows = (level, depth) => levelSeqOf(level).flatMap(item => {
      if (item.kind === 'ws') return renderWorkspaceEntry({ workspace: item.entry }, depth)
      if (item.node.kind === 'ws') return renderWorkspaceEntry({ workspace: item.node.workspace }, depth)
      return renderLevelRows(item.node, depth)
    })
    return renderWorkspaceEntry({ workspace }, 0)
  `)
  const make = (workspaceId, count) => ({
    workspaceId,
    sessions: Array.from({ length: count }, (_, index) => ({ id: workspaceId + '-' + index, title: workspaceId + ' ' + index })),
  })
  const child = make('child', 1)
  const parent = make('parent', 2)
  parent.sub = { seq: [{ kind: 'ws', entry: child }] }
  const shape = rows => rows.map(row => row && row.type === 'workspace'
    ? 'ws:' + row.props.workspace.workspaceId
    : typeof row === 'string' ? row : '?')
  assert.deepEqual(shape(render('before', parent, false)), ['ws:parent', 'parent 0', 'parent 1', 'ws:child', 'child 0'], 'own sessions render first by default')
  assert.deepEqual(shape(render('after', parent, false)), ['ws:parent', 'ws:child', 'child 0', 'parent 0', 'parent 1'], 'nested workspaces render first when picked')
})
test('workspace preset inheritance follows the nearest explicit disk ancestor', () => {
  const workspaces = [
    { id: 'outer', path: '/repo' },
    { id: 'packages', path: '/repo/packages' },
    { id: 'app', path: '/repo/packages/app' },
    { id: 'unrelated', path: '/repo2' },
    { id: 'lookalike', path: '/repo-other' },
  ]
  assert.equal(normalizeWorkspacePath('/repo/packages/app/'), '/repo/packages/app')
  assert.equal(normalizeWorkspacePath('C:\\repo\\app\\'), 'c:/repo/app')
  assert.equal(normalizeWorkspacePath('c:/repo/app'), 'c:/repo/app')
  assert.equal(normalizeWorkspacePath('/Repo/App'), '/Repo/App', 'POSIX stays case-sensitive')
  assert.equal(parentWorkspaceIdOf('app', [
    { id: 'outer', path: 'C:\\Repo' },
    { id: 'app', path: 'c:/repo/app' },
  ]), 'outer', 'Windows drive-letter case never breaks the ancestor chain')
  assert.equal(parentWorkspaceIdOf('app', [
    { id: 'outer', path: '/Repo' },
    { id: 'app', path: '/repo/app' },
  ]), undefined, 'POSIX case-different paths are not ancestors')
  assert.equal(parentWorkspaceIdOf('app', workspaces), 'packages', 'nearest registered ancestor wins')
  assert.equal(parentWorkspaceIdOf('packages', workspaces), 'outer')
  assert.equal(parentWorkspaceIdOf('outer', workspaces), undefined)
  assert.equal(parentWorkspaceIdOf('unrelated', workspaces), undefined)
  assert.equal(parentWorkspaceIdOf('lookalike', workspaces), undefined, 'a prefix without a / boundary is not an ancestor')

  // No override anywhere: the host leaves the request alone (global default).
  assert.equal(resolveEffectivePreset('app', workspaces, {}), null)
  // The outer workspace flows down to every inner workspace.
  assert.deepEqual(resolveEffectivePreset('packages', workspaces, { outer: 'ptc' }),
    { presetId: 'ptc', sourceWorkspaceId: 'outer' })
  assert.deepEqual(resolveEffectivePreset('app', workspaces, { outer: 'ptc' }),
    { presetId: 'ptc', sourceWorkspaceId: 'outer' })
  // An inner override breaks the link for itself and its own children only.
  assert.deepEqual(resolveEffectivePreset('app', workspaces, { outer: 'ptc', packages: 'minimal' }),
    { presetId: 'minimal', sourceWorkspaceId: 'packages' })
  assert.equal(resolveEffectivePreset('unrelated', workspaces, { outer: 'ptc' }), null)
  // Defensive: an empty preset string is not an override.
  assert.equal(resolveEffectivePreset('app', workspaces, { outer: '', packages: '' }), null)

  const host = read('src/workspace-presets.js')
  assert.match(host, /ctx\.inject\(\['workspaceRegistry', 'sessionController'\]/)
  assert.match(host, /controller\.create = patchedCreate/)
  assert.match(host, /agentPreset: effective/)
  assert.match(host, /if \(!request \|\| request\.agentPreset !== undefined\) return await originalCreate/)
  assert.match(host, /isPresetResolutionError/)
})

test('workspace preset state lives in the plugin store, not Config', () => {
  const index = read('src/index.js')
  assert.doesNotMatch(index, /workspacePresets: Schema/, 'overrides are not a Config field')
  assert.match(index, /openPresetStore\(\{ warn \}\)/)
  assert.match(index, /installWorkspacePresetInheritance\(ctx/)
  assert.match(index, /registerWorkspacePresetApi\(ctx, presetStore/)
  assert.match(index, /importLegacyWorkspacePresets\(ctx, presetStore/)
  assert.match(index, /whenReady: \(\) => legacyReady/)
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.files.includes('src/workspace-presets.js'), 'the host helper ships')
  assert.ok(pkg.files.includes('src/preset-store.js'), 'the state store ships')

  const host = read('src/workspace-presets.js')
  assert.match(host, /export const PRESET_API_PREFIX = '\/api\/better-workspace\/presets'/)
  assert.match(host, /connection\.fetch\.register/)
  assert.match(host, /kind: 'prefix'/)
  assert.match(host, /trustedNodeRequest/)

  const text = clientText()
  assert.match(text, /HOST_CONFIG_FIELDS = new Set\(\['statusPulse', 'styling', 'appearance'\]\)/)
  assert.doesNotMatch(text, /scopeSet\('workspacePresets'/)
  assert.match(text, /const PRESET_API = '\/api\/better-workspace\/presets'/)
  assert.match(text, /globalThis\.__DSH_TRANSPORT__/)
  assert.match(text, /const loadWorkspacePresetOverrides = /)
  assert.match(text, /const WS_PRESET_INHERIT = '__inherit__'/)
  assert.match(text, /const inheritedWorkspacePresetOf = /)
  assert.match(text, /const useWorkspacePresetOverrides = /)
  assert.match(text, /persistWorkspacePresetOverride\(payload\.workspaceId, presetId\)/)
  assert.match(text, /saveOverride: \(presetId\) => persistWorkspacePresetOverride/)
  assert.match(text, /picked === WS_PRESET_INHERIT/)
  assert.match(text, /const presetBlankSwitchStale = \(result\) =>/)
  assert.match(text, /scope key is already bound to a parent/)
  assert.match(text, /onApplied\(result\.cleared === true, result\.blankStale === true\)/)
  assert.match(text, /const staleText = staleLabel === 'wsPreset\.savedBlankStale' \? t\('wsPreset\.done'\) : staleLabel/)
  assert.match(text, /text: blankStale \? staleText : cleared \? t\('wsPreset\.resetDone'\) : t\('wsPreset\.done'\)/)
  assert.match(text, /inheritLabel \+ \(effectiveInherited \? ' \(' \+ nameOf\(effectiveInherited\) \+ '\)' : ''\)/)

  const locales = read('src/client.locales.js')
  for (const key of ['wsPreset.inheritFrom', 'wsPreset.inheritGlobal', 'wsPreset.inheritedFrom', 'wsPreset.ownOverride', 'wsPreset.resetDone', 'wsPreset.saveFailed', 'wsPreset.savedBlankStale']) {
    assert.equal((locales.match(new RegExp("'" + key.replace('.', '\\.') + "'", 'g')) || []).length, 21, key + ' exists in all 21 dictionaries')
  }
})

test('preset store persists explicit overrides atomically and tolerates malformed data', async () => {
  assert.match(presetStoreFile({ DSH_HOME: '/tmp/home' }).replace(/\\/g, '/'), /\/tmp\/home\/storages\/better-workspace\/presets\.json$/)
  assert.deepEqual(normalizePresetStore({ workspaces: { a: { presetId: 'ptc' }, b: { presetId: '' }, c: 1 } }).workspaces,
    { a: { presetId: 'ptc' } }, 'malformed records drop without failing the store')

  const dir = await mkdtemp(join(tmpdir(), 'bw-preset-store-'))
  try {
    const file = join(dir, 'presets.json')
    const store = await openPresetStore({ file })
    assert.deepEqual(store.map(), {})
    // Two concurrent writers must both survive the serialized write chain.
    await Promise.all([store.setOverride('w1', 'ptc'), store.setOverride('w2', 'minimal')])
    assert.deepEqual(store.map(), { w1: 'ptc', w2: 'minimal' })
    const reopened = await openPresetStore({ file })
    assert.deepEqual(reopened.map(), { w1: 'ptc', w2: 'minimal' }, 'state survives a restart')
    await reopened.clearOverride('w1')
    assert.deepEqual((await openPresetStore({ file })).map(), { w2: 'minimal' }, 'clearing one override restores inheritance only for it')

    await writeFile(file, 'not json', 'utf8')
    assert.deepEqual((await openPresetStore({ file })).map(), {}, 'a corrupt store starts empty')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('legacy preset import writes a one-shot marker that survives restarts and clears', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bw-preset-legacy-'))
  try {
    const file = join(dir, 'presets.json')
    const store = await openPresetStore({ file })
    assert.equal(store.needsLegacyImport(), true)
    await store.setOverride('w1', 'ptc')
    await store.importLegacy({ w1: 'minimal', w2: 'cordis', '': 'ignored' })
    assert.deepEqual(store.map(), { w1: 'ptc', w2: 'cordis' }, 'an explicit choice is never overwritten')
    assert.equal(store.needsLegacyImport(), false, 'the marker is written even with existing entries')
    await store.clearOverride('w1')
    assert.deepEqual(store.map(), { w2: 'cordis' })
    assert.equal(store.needsLegacyImport(), false)
    const reopened = await openPresetStore({ file })
    await reopened.importLegacy({ w1: 'minimal' })
    assert.deepEqual(reopened.map(), { w2: 'cordis' }, 'a cleared override is never re-imported')
    await reopened.setOverride('w3', 'ptc')
    assert.equal((await openPresetStore({ file })).needsLegacyImport(), false, 'ordinary writes preserve the marker')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('legacy preset import recovers the newest standing blank per workspace', () => {
  const workspaces = [
    { id: 'w1', sessionIds: ['s1', 's2'] },
    { id: 'w2', sessionIds: ['s3'] },
    { id: 'w3', sessionIds: ['s4'] },
    { id: 'w4', sessionIds: ['s5'] },
    { id: 'w5', sessionIds: ['s6'] },
    { id: 'w6', sessionIds: ['s7'] },
  ]
  const summaries = [
    { sessionId: 's1', blank: true, updatedAt: 10 },
    { sessionId: 's2', blank: true, updatedAt: 20 },
    { sessionId: 's3', blank: false, updatedAt: 30 },
    { sessionId: 's4', blank: true, origin: 'subagent', updatedAt: 40 },
    { sessionId: 's5', blank: true, parentSessionId: 'parent', updatedAt: 50 },
    { sessionId: 's6', blank: true, updatedAt: 60 },
    { sessionId: 's7', blank: true, updatedAt: 70 },
  ]
  const headers = [
    { id: 's1', agentPreset: 'minimal' },
    { id: 's2', agentPreset: 'ptc' },
    { id: 's3', agentPreset: 'cordis' },
    { id: 's4', agentPreset: 'cordis' },
    { id: 's5', agentPreset: 'cordis' },
    { id: 's6', agentPreset: 'global' },
    { id: 's7', agentPreset: 'minimal', parentSession: 'parent' },
  ]
  assert.deepEqual(
    collectLegacyPresetCandidates({ workspaces, summaries, headers, defaultId: 'global' }),
    { w1: 'ptc' },
    'newest non-delegated blank wins; the global default is inheritance, not an override',
  )
  assert.deepEqual(
    collectLegacyPresetCandidates({ workspaces, summaries, headers, defaultId: undefined }),
    { w1: 'ptc', w5: 'global' },
    'without a known default every explicit blank preset is preserved; a header-level parent link still filters out',
  )
  assert.deepEqual(
    collectLegacyPresetCandidates({ workspaces, summaries, headers: [], defaultId: 'global' }),
    {},
    'a blank whose header is gone contributes nothing',
  )
})

test('legacy preset import prefers the live agentPreset projection over the creation header', () => {
  const workspaces = [
    { id: 'w1', sessionIds: ['s1'] },
    { id: 'w2', sessionIds: ['s2'] },
    { id: 'w3', sessionIds: ['s3'] },
  ]
  const summaries = [
    // Choosing a workspace default appends agent-preset/selected and leaves the
    // creation header untouched, so the projection is the authoritative value.
    {
      sessionId: 's1', blank: true, updatedAt: 10,
      projections: { kind: 'cached', asOfSeq: 4, values: { agentPreset: 'minimal' } },
    },
    { sessionId: 's2', blank: true, updatedAt: 20, projections: { values: {} } },
    { sessionId: 's3', blank: true, updatedAt: 30, projections: { values: { agentPreset: 'cordis' } } },
  ]
  const headers = [
    { id: 's1', agentPreset: 'standard' },
    { id: 's2', agentPreset: 'ptc' },
    // s3 has no persisted header at all; the projection alone must carry it.
  ]
  assert.deepEqual(
    collectLegacyPresetCandidates({ workspaces, summaries, headers, defaultId: 'standard' }),
    { w1: 'minimal', w2: 'ptc', w3: 'cordis' },
    'projection wins, an empty projection falls back to the header, and a projection without a header still migrates',
  )
})

test('legacy preset import reads summaries, headers, and the host default once', async () => {
  const workspaces = [{ id: 'w1', sessionIds: ['s1'] }]
  const store = {
    imported: null,
    needsLegacyImport: () => true,
    async importLegacy(candidates) { this.imported = candidates; return {} },
  }
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['workspaceRegistry', 'sessionController', 'sessionPersistence'])
      callback({
        workspaceRegistry: { list: () => workspaces },
        sessionController: {
          async list() {
            return { items: [{
              sessionId: 's1', blank: true, updatedAt: 1,
              projections: { values: { agentPreset: 'minimal' } },
            }] }
          },
        },
        sessionPersistence: { async list() { return [{ header: { id: 's1', agentPreset: 'standard' } }] } },
        get(name) { return name === 'agentPresets' ? { defaultId: 'global' } : undefined },
        effect(callback) { callback() },
      })
    },
  }
  await importLegacyWorkspacePresets(ctx, store, { timeoutMs: 500 })
  assert.deepEqual(store.imported, { w1: 'minimal' }, 'the async path reads the projection, not the creation header')
})

test('workspace preset inheritance waits for the one-shot legacy import', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const calls = []
  const workspaces = [{ id: 'w1', path: '/repo' }]
  const sessionController = {
    async create(request) { calls.push(request); return { sessionId: 's' } },
  }
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['workspaceRegistry', 'sessionController'])
      callback({
        workspaceRegistry: { list: () => workspaces, async resolveByPath() { return undefined } },
        sessionController,
        effect(callback) { callback() },
      })
    },
  }
  installWorkspacePresetInheritance(ctx, {
    getOverrides: () => ({ w1: 'ptc' }),
    whenReady: () => gate,
  })
  const pending = sessionController.create({ workspaceId: 'w1' })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls.length, 0, 'creation is gated until the import settles')
  release()
  await pending
  assert.equal(calls[0].agentPreset, 'ptc')
})

test('host create interception injects the inherited preset and respects explicit ones', async () => {
  const workspaces = [
    { id: 'outer', path: '/repo' },
    { id: 'app', path: '/repo/app' },
  ]
  const calls = []
  let failNext = null
  const sessionController = {
    async create(request) {
      calls.push(request)
      if (failNext !== null) { const error = failNext; failNext = null; throw error }
      return { sessionId: 's' }
    },
  }
  const workspaceRegistry = {
    list: () => workspaces,
    async resolveByPath(path) { return workspaces.find((workspace) => workspace.path === path) },
  }
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['workspaceRegistry', 'sessionController'])
      callback({
        workspaceRegistry,
        sessionController,
        effect(callback) { callback() },
      })
    },
  }
  installWorkspacePresetInheritance(ctx, { getOverrides: () => ({ outer: 'ptc' }) })

  await sessionController.create({ workspaceId: 'app' })
  assert.equal(calls.at(-1).agentPreset, 'ptc', 'an inner workspace inherits the outer override')

  await sessionController.create({ cwd: '/repo/app' })
  assert.equal(calls.at(-1).agentPreset, 'ptc', 'cwd is resolved through the registry')

  await sessionController.create({ workspaceId: 'app', agentPreset: 'cordis' })
  assert.equal(calls.at(-1).agentPreset, 'cordis', 'an explicit preset is never replaced')

  await sessionController.create({ workspaceId: 'elsewhere' })
  assert.equal(calls.at(-1).agentPreset, undefined, 'an unknown workspace keeps the host default')

  const deleted = Object.assign(new Error('unknown preset'), { code: 'agent-preset/not-found' })
  failNext = deleted
  await sessionController.create({ workspaceId: 'app' })
  assert.equal(calls.at(-1).agentPreset, undefined, 'a stale override falls back to the original request')
})

test('settings page copy: static keys resolve in all 21 locales and stale orphan keys are removed', () => {
  let bundle = null
  const localesSrc = read('src/client.locales.js')
  new Function('window', localesSrc)({ __ModuleLoader__: { load: spec => { bundle = spec.factory() } } })
  assert.ok(bundle && bundle.zh && bundle.en && bundle.LOCALES)
  const dicts = { zh: bundle.zh, en: bundle.en, ...bundle.LOCALES }
  assert.equal(Object.keys(dicts).length, 21)
  const zhKeys = Object.keys(bundle.zh).sort()
  for (const [tag, dict] of Object.entries(dicts)) {
    assert.deepEqual(Object.keys(dict).sort(), zhKeys, `locale ${tag} must share the exact zh key set`)
  }
  const src = clientText()
  const sStart = src.indexOf('function ToggleSwitch(')
  const sEnd = src.indexOf('/* --------- settings → plug-ins card', sStart)
  assert.ok(sStart >= 0 && sEnd > sStart)
  const slice = src.slice(sStart, sEnd) + src.slice(src.indexOf('const SETTINGS_TABS = '), src.indexOf('function SettingsInfo('))
  const keys = new Set()
  for (const m of slice.matchAll(/\bt\('([^']+)'/g)) { if (!m[1].endsWith('.')) keys.add(m[1]) }
  for (const mode of ['accent', 'pill', 'tint', 'outline']) keys.add('settings.currentHighlightStyle.' + mode)
  assert.ok(keys.size >= 40, 'settings copy references a substantial set of dictionary keys: ' + keys.size)
  for (const k of keys) {
    assert.ok(Object.prototype.hasOwnProperty.call(bundle.zh, k), `missing zh key referenced by settings: ${k}`)
    for (const [tag, dict] of Object.entries(dicts)) {
      assert.ok(Object.prototype.hasOwnProperty.call(dict, k) && String(dict[k]).length > 0, `missing ${k} in ${tag}`)
    }
  }
  assert.ok(!('settings.sessionLimit.countActiveHint' in bundle.zh), 'old orphan countActiveHint key is gone')
  for (const [tag, dict] of Object.entries(dicts)) {
    assert.ok(dict['settings.sessionAge.days'].includes('{n}'), `sessionAge.days keeps {n} in ${tag}`)
    const autoHint = dict['settings.autoStyle.hint']
    assert.ok(autoHint.includes('4.5') || autoHint.includes('4,5'), `autoStyle.hint states 4.5 contrast in ${tag}`)
    assert.ok(autoHint.includes('AA'), `autoStyle.hint states AA in ${tag}`)
    assert.ok(!autoHint.includes('3.0') && !autoHint.includes('3,0'), `autoStyle.hint avoids 3.0 promises in ${tag}`)
  }
})

test('v0.54.1: sidebar search streams host content hits through sessions.searchStream', () => {
  const client = read('src/client.js')
  assert.match(client, /typeof sessions\.searchStream === 'function'/)
  assert.ok(client.includes('sessions.searchStream(request, signal)'))
  assert.ok(!client.includes('sessions.search('), 'the removed unary session search API must not be called')
  assert.ok(!client.includes('const searchSessions ='), 'the dead wrapper is removed')
  assert.match(client, /search\.contentSearching/)
  assert.match(client, /bw-search-excerpt/)
  assert.ok(client.includes('search.hits.has(row.id)'))
})

test('v0.54.1: searchExcerptSpans turns host highlight ranges into marked segments', () => {
  const client = read('src/client.js')
  const start = client.indexOf('    function searchExcerptSpans(item) {')
  const end = client.indexOf('    function renderSearchExcerpt(', start)
  assert.ok(start >= 0 && end > start, 'function found')
  const fn = new Function(client.slice(start, end) + '; return searchExcerptSpans')()
  assert.deepEqual(fn({ snippet: 'hello world hello', highlights: [{ start: 0, end: 5 }, { start: 6, end: 17 }] }), [
    { text: 'hello', hit: true }, { text: ' ', hit: false }, { text: 'world hello', hit: true },
  ])
  assert.deepEqual(fn({ snippet: 'abc', highlights: [{ start: -5, end: 2 }, { start: 2, end: 99 }, { start: 1, end: 1 }] }), [
    { text: 'ab', hit: true }, { text: 'c', hit: true },
  ])
  assert.deepEqual(fn({ snippet: 'ab', highlights: [[0, 1]] }), [
    { text: 'a', hit: true }, { text: 'b', hit: false },
  ])
  assert.deepEqual(fn({ snippet: '', highlights: [] }), [])
})

test('workspace and session ellipses are opt-in without disabling the row menu', () => {
  const source = read('src/client.js')
  for (const marker of ['function WorkspaceRow(', 'function SessionRow(']) {
    const start = source.indexOf(marker)
    const end = source.indexOf(': null', source.indexOf('const factoryButton =', start)) + 6
    const body = source.slice(start, end)
    const render = new Function('showRowMenuButton', 'renderFactorySlot', `
      const menuHook = { getTriggerProps: target => ({ onContextMenu: () => target }) }
      const menuTriggerProps = () => ({}), onContextMenu = null, rowKeyDown = () => {}, openerId = 'opener'
      const menuTarget = 'target', node = {}, title = 'title', ot = null, sessionActions = {}, officialLabel = () => title
      ${body.slice(body.indexOf('const fallbackTrigger ='), body.indexOf('//', body.indexOf('const trigger =')))}
      ${body.slice(body.indexOf('const factoryButton ='))}
      return [trigger.onContextMenu(), factoryButton]
    `)
    for (const value of [undefined, false, true]) {
      const [target, button] = render(value, (slot, props) => [slot, props.target])
      assert.equal(target, 'target')
      assert.deepEqual(button, value ? ['contextMenu.button', 'target'] : null)
    }
  }
})

test('v0.54.2: session-row quick actions sit inside a display:contents wrapper', () => {
  const client = read('src/client.js')
  const styles = read('src/client.styles.js')
  const start = client.indexOf('const strip = !node.blank && sessionActions && sessionActions.quick')
  const end = client.indexOf('const marquee = useTitleMarquee(menuOpen)', start)
  assert.ok(start >= 0 && end > start, 'SessionRow action strip found')
  const strip = client.slice(start, end)
  const wrapper = strip.indexOf("E('span', { className: 'bw-row-quick-actions' }")
  assert.ok(wrapper > strip.indexOf('factoryButton,'), 'the quick-action wrapper follows the shared menu factory')
  assert.ok(strip.indexOf('sessionActions.rowActionSeat.map(') > wrapper, 'the row.action seat is inside the wrapper')
  assert.ok(strip.indexOf('pinControl,') > wrapper, 'the fallback pin sits inside the wrapper')
  assert.ok(strip.indexOf('archiveControl,') > wrapper, 'the fallback archive sits inside the wrapper')
  assert.ok(styles.includes('.bw-row-quick-actions{display:contents}'),
    'the wrapper must stay layout-transparent so row actions remain flex children of the actions strip')
})

test('v0.54.2: current-row capsule leaves a 6px gap before the leading icon', () => {
  const styles = read('src/client.styles.js')
  const withIcon = '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon:not(.bw-leading-seat)),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon.bw-leading-seat:not(:empty))'
  assert.ok(styles.includes(withIcon + '{margin-inline-start:calc(var(--bw-indent,0px) + 33px);padding-inline-start:0}'),
    'the current capsule starts at the ordinary title edge (indent + 33px)')
  const iconRule = '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon:not(.bw-leading-seat),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon.bw-leading-seat:not(:empty)'
  assert.ok(styles.includes(iconRule + '{position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto}'),
    'the leading icon keeps its ordinary indent + 8px position outside the capsule')
  assert.ok(styles.includes('.bw-highlight-preview-tree .bw-session-row{position:relative;margin-inline-start:30px;padding-inline-start:0;'),
    'the settings preview mirrors the current-row capsule edge')
  assert.ok(styles.includes('.bw-highlight-preview-tree .bw-session-row > .bw-row-icon{position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto}'),
    'the settings preview mirrors the leading icon position')
  // Leading cell spans [8, 24); capsule starts at 30 — a 6px gap with the title unmoved.
  assert.equal(30 - (8 + 16), 6)
})

test('v0.55.0: built-in preset labels follow the 0.4.1 agent-preset display keys', () => {
  const client = read('src/client.js')
  const start = client.indexOf('const BUILT_IN_PRESET_LABEL_KEYS = {')
  const end = client.indexOf('const presetDisplayLabel', start)
  assert.ok(start >= 0 && end > start, 'built-in preset label table found')
  const block = client.slice(start, end)
  assert.match(block, /standard: 'presetStandardName'/)
  assert.match(block, /chat: 'presetChatName'/)
  assert.match(block, /ptc: 'presetAgentName'/)
  assert.match(block, /minimal: 'presetMinimalName'/)
  assert.match(block, /cordis: 'presetCordisName'/)
  assert.doesNotMatch(block, /presetPtcName/, 'ptc now resolves through the agent-mode copy key')
  const locales = read('src/client.locales.js')
  for (const key of ['presetStandardName', 'presetChatName', 'presetAgentName', 'presetMinimalName', 'presetCordisName']) {
    assert.equal((locales.match(new RegExp("'" + key + "'", 'g')) || []).length, 21, key + ' exists in all 21 dictionaries')
  }
  assert.ok(!/'presetPtcName'/.test(locales), 'the retired PTC copy key is gone')
  let bundle = null
  new Function('window', locales)({ __ModuleLoader__: { load: spec => { bundle = spec.factory() } } })
  assert.equal(bundle.zh.presetStandardName, '传统模式')
  assert.equal(bundle.zh.presetChatName, '聊天模式')
  assert.equal(bundle.zh.presetAgentName, '智能体模式')
  assert.equal(bundle.en.presetStandardName, 'Legacy mode')
  assert.equal(bundle.en.presetChatName, 'Chat mode')
  assert.equal(bundle.en.presetAgentName, 'Agent Mode')
})


test('#65: drag-over feedback stays off React state (memo, imperative classes, geometry guard)', () => {
  const text = clientText()
  const client = read('src/client.js')
  const css = read('src/client.styles.js')

  // SessionRow is memoized; drag state commits only at dragstart/drop/dragend.
  assert.match(text, /const SessionRow = React\.memo\(function SessionRow\(\{ node, depth, reserveLeading, current, onOpen,/)
  assert.match(client, /const beginDrag = \(next\) => \{/)
  assert.match(client, /const endDrag = \(\) => \{/)
  assert.match(client, /const setDragOver = \(nextOver, event\) => \{/)
  assert.equal((client.match(/setDrag\(/g) || []).length, 2,
    'setDrag is called only by beginDrag and endDrag, never per dragover')
  assert.doesNotMatch(client, /setDrag\(current/)
  // Render-time drop-property helpers are gone; hover classes are imperative.
  assert.doesNotMatch(client, /sessDropHalf|wsDropHalf|wsDropInto|sgroupDropInto|sgroupSlotOf|wsFolderSlotOf|wsRootDropActive|wsGroupIntoActive|groupDropTarget/)
  assert.match(client, /const target = over && !\(orderBy === 'updated' && over\.kind === 'session'\) \? dropVisualOf\(over\) : null/)
  assert.match(client, /'data-bw-drop-key': 'newgroup'/)
  // A foreign re-render during a drag re-asserts the imperative classes.
  assert.match(client, /if \(drag !== null && drag\.over\) applyDropVisual\(null\)/)

  // A stationary pointer sees the same bands before and after the insertion line appears.
  const geo = client.slice(client.indexOf('const rowHalf = (event)'), client.indexOf('const dragMatches = (kind)'))
  const { rowHalf, rowZone } = new Function(geo + '\nreturn { rowHalf, rowZone }')()
  const currentTarget = { getBoundingClientRect: () => ({ top: 100, bottom: 132 }) }
  for (const [y, want] of [[99, null], [102, 'before'], [116, 'into'], [131, 'after']]) {
    assert.equal(rowZone({ currentTarget, clientY: y }), want)
  }
  assert.equal(rowHalf({currentTarget, clientY: 110}), 'before')
  assert.equal(rowHalf({currentTarget, clientY: 120}), 'after')

  // Recency order refuses same-container session hovers without letting the
  // event bubble to the root "move out" zone, and clears any stale highlight.
  const sessionStart = client.indexOf('const sessionDragEvents = (session, workspaceId) => ({')
  const sessionEnd = client.indexOf('const sgroupDropEvents =', sessionStart)
  const sessionDrag = client.slice(sessionStart, sessionEnd)
  assert.match(sessionDrag, /if \(orderBy === 'updated'\) \{\n            const sourceGroup = sessionDragGroupIdOf\(groups, sessionSlash, drag\.source\.sessionId\) \|\| null\n            const targetGroup = sessionDragGroupIdOf\(groups, sessionSlash, session\.id\) \|\| null\n            if \(sourceGroup === targetGroup\) \{\n              event\.stopPropagation\(\)\n              clearDragOver\(\)\n              return\n            \}\n          \}/)
  assert.match(sessionDrag, /setDragOver\(\{ kind: 'session', target: session\.id, half \}, event\)/)

  assert.doesNotMatch(css, /[.]bw-slot-(above|below)[{][^}]*padding/)
  assert.match(css, /[.]bw-slot-above::before[{][^}]*position:absolute/)

  const start = client.indexOf('    const flowEntrySupportsRemote = (entry) => {')
  const end = client.indexOf('    const pickerCapabilityNow = () => {', start)
  assert.ok(start !== -1 && end > start, 'pure drag/remote helpers slice')
  const helpers = new Function(client.slice(start, end) + '\nreturn { flowEntrySupportsRemote, flowRequestPropsOf, dropVisualOf }')()

  assert.deepEqual(helpers.dropVisualOf({ kind: 'session', target: 's1', half: 'before' }),
    { key: 'session:s1', classes: ['bw-drop-before'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'session', target: 's1', half: 'after' }),
    { key: 'session:s1', classes: ['bw-drop-after'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'session', target: 's1', half: null }),
    { key: 'session:s1', classes: [] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'sgroup', workspaceId: 'w1', target: 'g1', zone: 'into' }),
    { key: 'sg-w1|g1', classes: ['bw-drop-into', 'bw-drop-into-strong'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'sgroup', workspaceId: 'w1', target: 'g1', zone: 'before' }),
    { key: 'sg-w1|g1', classes: ['bw-slot-above'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'folder', target: 'g1', zone: 'after' }),
    { key: 'f-g1', classes: ['bw-slot-below'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'folder', target: 'g1', zone: 'into' }),
    { key: 'f-g1', classes: ['bw-drop-into', 'bw-drop-into-strong'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'workspace', target: 'w1', half: 'before', folderLift: true }),
    { key: 'workspace:w1', classes: ['bw-slot-above', 'bw-drop-into', 'bw-drop-into-strong'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'ws-root', target: 'w1' }),
    { key: 'workspace:w1', classes: ['bw-drop-into', 'bw-drop-into-strong'] })
  assert.deepEqual(helpers.dropVisualOf({ kind: 'newgroup' }),
    { key: 'newgroup', attr: 'data-bw-drop-key', classes: ['bw-drop-into-strong'] })
  assert.equal(helpers.dropVisualOf(null), null)
})

test('#64: directory-flow occupant props pass-through and native remote entry', () => {
  const text = clientText()
  const client = read('src/client.js')

  // Native add flow prefers a machine-aware ledger occupant (remote tab) and
  // falls back to the official OS chooser when no ledger entry can render.
  assert.match(client, /const entry = typeof sidebarFlowEntry === 'function' \? sidebarFlowEntry\(\) : null\n            const machineAware = flowEntrySupportsRemote\(entry\)\n            const inApp = !!entry && !!entry\.component\n              && \(flowFaceOf\(entry\) !== null \|\| typeof renderFactorySlot === 'function'\)/)
  assert.match(client, /if \(machineAware && inApp\) \{\n              setDialog\(\{ kind: 'add-flow', initialTab: 'remote' \}\)\n              return undefined\n            \}/)
  assert.match(client, /\.then\(\(\) => pickDirectory\(\)\)/)
  // Sidebar dialog forwards the request props to a machine-aware occupant.
  const start = text.indexOf("if (dialog.kind === 'add-guide' || dialog.kind === 'add-flow') {")
  const sidebar = text.slice(start, text.indexOf("if (dialog.kind === 'ws-preset')", start))
  assert.ok(start !== -1 && sidebar.length > 0)
  assert.match(sidebar, /\.\.\.\(flowRequestPropsOf\(flowEntry, dialog\) \|\| EMPTY_FOLDERS\),/)
  // Hero picker footer add flow also opens on the remote tab for that occupant.
  const hero = text.slice(text.indexOf('function HeroWorkspacePicker('), text.indexOf('function BetterBrowser('))
  assert.match(hero, /const flowRemote = flowEntrySupportsRemote\(flowEntry\)/)
  assert.match(hero, /setFlowRequest\(flowRemote \? \{ initialTab: 'remote' \} : null\)/)
  assert.match(hero, /\.\.\.\(flowRequestPropsOf\(flowEntry, flowRequest\) \|\| EMPTY_FOLDERS\),/)
  // No new exclusive directoryFlow child declarations were introduced.
  assert.doesNotMatch(client, /'sidebar\.workspaces\.directoryFlow'\s*:\s*\{ kind/)
  assert.doesNotMatch(client, /'conversation\.hero\.workspace\.directoryFlow'\s*:\s*\{ kind/)

  const startH = client.indexOf('    const flowEntrySupportsRemote = (entry) => {')
  const endH = client.indexOf('    const pickerCapabilityNow = () => {', startH)
  assert.ok(startH !== -1 && endH > startH)
  const helpers = new Function(client.slice(startH, endH) + '\nreturn { flowEntrySupportsRemote, flowRequestPropsOf }')()

  const official = { component: function DirectoryFlowOutlet({ open, busy, onPicked, onCancel, onError }) { return null }, options: {} }
  const remote = {
    component: function DirPicker({ open, busy, onPicked, onCancel, initialMachineId, initialTab }) { return null },
    options: { id: 'dsh-remote', priority: -100 },
    module: 'dsh-remote',
  }
  assert.equal(helpers.flowEntrySupportsRemote(official), false)
  assert.equal(helpers.flowEntrySupportsRemote({ component: ({ open }) => null }), false)
  assert.equal(helpers.flowEntrySupportsRemote(remote), true)
  assert.equal(helpers.flowEntrySupportsRemote({ component: ({ initialTab }) => null }), true)
  assert.equal(helpers.flowEntrySupportsRemote({ component: () => null, options: { id: 'dsh-remote' } }), true)
  assert.equal(helpers.flowEntrySupportsRemote(null), false)
  assert.equal(helpers.flowRequestPropsOf(official, { initialTab: 'remote' }), null,
    'official occupants never receive unrecognized request props')
  assert.deepEqual(helpers.flowRequestPropsOf(remote, { initialTab: 'remote', initialMachineId: 'm1' }),
    { initialTab: 'remote', initialMachineId: 'm1' })
  assert.deepEqual(helpers.flowRequestPropsOf(remote, { initialMachineId: 'm1' }), { initialMachineId: 'm1' })
  assert.equal(helpers.flowRequestPropsOf(remote, { initialTab: '' }), null)
  assert.equal(helpers.flowRequestPropsOf(remote, null), null)

  // The fallback copy no longer claims the host lacks a desktop chooser or
  // points at the New Session page's same add flow.
  const locales = read('src/client.locales.js')
  assert.ok(locales.includes('No directory picker is available.'))
  assert.ok(locales.includes('未找到可用的目录选择器'))
  assert.doesNotMatch(locales, /This host has no desktop directory chooser/)
  assert.doesNotMatch(locales, /此主机不提供桌面目录选择器/)
  assert.doesNotMatch(locales, /Use the official "Add workspace" entry on the New Session page/)
})

test('v0.59.0: workspace tabs and the layout/status bar have independent settings with drawn previews', () => {
  const client = read('src/client.js')
  const styles = read('src/client.styles.js')
  const settingsStart = client.indexOf('    function BetterWorkspaceSettings(')
  const settingsEnd = client.indexOf('    /* --------- settings → plug-ins card', settingsStart)
  const settings = client.slice(settingsStart, settingsEnd)
  assert.match(client, /const workspaceTabs = prefs\.workspaceTabs !== false\s*\n\s*const filterBar = prefs\.filterBar !== false/)
  assert.match(client, /const filterBarEnabled = prefsMap\.filterBar !== false/)
  assert.match(client, /function FiltersPreview\(\{ part, t \}\)/)
  assert.match(settings, /E\(FiltersPreview, \{ part: 'tabs', t \}\)/)
  assert.match(settings, /E\(FiltersPreview, \{ part: 'bar', t \}\)/)
  assert.match(settings, /toggleSetting\(t\('settings\.workspaceTabs'\), workspaceTabs,/)
  assert.match(settings, /toggleSetting\(t\('settings\.filterBar'\), filterBar,/)
  assert.match(settings, /reset\(\(\) => setPref\('workspaceTabs', false\)\)/)
  assert.match(settings, /reset\(\(\) => setPref\('filterBar', false\)\)/)
  assert.match(client, /const showFilters = showTabs \|\| showBar/)
  assert.match(client, /const activeTab = tabsEnabled \? selectedTab : 'all'/)
  assert.match(client, /const activeStatus = filterBarEnabled \? statusFilter : 'all'/)
  assert.match(client, /showTabs && tabs\.length \? E\(TabStrip, \{/)
  assert.ok(client.includes('bw-tabs-more'))
  assert.ok(client.includes('bw-tabs-resize'))
  assert.ok(client.includes('const TAB_LONG_PRESS_MS ='))
  assert.ok(client.includes('const TAB_MOUSE_DRAG_SLOP_PX = 4'))
  assert.ok(client.includes('const reorderTargetOf ='))
  assert.ok(client.includes('const commitTabReorder ='))
  assert.ok(client.includes('commitFolderReorder({ id: sourceId }, targetId'))
  assert.ok(client.includes('insertWorkspaceBefore(wsSource, anchor)'))
  assert.ok(client.includes('tabStyleKeyOf'))
  assert.match(client, /showBar \? E\('div', \{ className: 'bw-view-switch' \}/)
  const tabsRule = styles.match(/'\.bw-tabs\{[^}]*\}'/)?.[0] || ''
  const viewRule = styles.match(/'\.bw-view-switch\{[^}]*\}'/)?.[0] || ''
  assert.ok(tabsRule.includes('border:1px solid var(--dsw-alias-border-l4'), 'workspace tabs share the outlined frame')
  assert.ok(viewRule.includes('border:1px solid var(--dsw-alias-border-l4'), 'view switch keeps the outlined frame')
  assert.ok(!tabsRule.includes('background'), 'workspace tabs row has no tinted fill')
  assert.ok(!viewRule.includes('background'), 'view switch row has no tinted fill')
  assert.ok(styles.includes('.bw-filters-preview'), 'settings preview styles are shipped')
  assert.match(client, /const TAB_LIGHT_RANK = \{ error: 4, warning: 3, ongoing: 2, done: 1 \}/)
  assert.match(client, /const tabLightStateOfRows = \(rows\) => \{/)
  assert.match(client, /const counts = \{ unread: 0, pending: 0, running: 0, failed: 0 \}/)
  assert.match(client, /const tabStatusLights = prefs\.tabStatusLights !== false/)
  assert.match(client, /const filterStatusLights = prefs\.filterStatusLights !== false/)
  assert.match(settings, /toggleSetting\(t\('settings\.tabStatusLights'\), tabStatusLights,/)
  assert.match(settings, /toggleSetting\(t\('settings\.filterStatusLights'\), filterStatusLights,/)
  assert.match(settings, /toggleSetting\(t\('settings\.sessionCornerLamp'\), sessionCornerLamp,/)
  assert.ok(settings.includes("reset(() => setPref('sessionCornerLamp', false))"), 'sessionCornerLamp reset restores DSH default false')
  assert.ok(client.includes('sessionCornerLamp: sessionCornerLampEnabled'))
  assert.match(client, /className: 'bw-tab-light', state: light, size: 9/)
  assert.match(client, /showStatusLights && count && typeof ui\.StateDot === 'function'/)
  assert.ok(styles.includes('.bw-tabs .bw-tab-light{position:absolute;top:-4px;inset-inline-end:-3px;z-index:1;pointer-events:none}'))
  assert.match(client, /!active && light/)
  assert.match(client, /light === 'ongoing' \? ongoingBreathDot\(E, 'bw-tab-light'\)/)
  assert.match(client, /statusFilters\[key\] === 'ongoing'/)
  assert.ok(styles.includes('.bw-view-switch .bw-layout,.bw-view-switch .bw-seg,.bw-status-filter{min-width:0;border-radius:999px;corner-shape:round;background:transparent}'))
  assert.ok(styles.includes('@keyframes bw-ongoing-breathe'))
  assert.ok(!styles.includes('bw-status-breathe'), 'square-clipped drop-shadow keyframes removed')
  assert.ok(styles.includes('.bw-status-filter .bw-status-light{position:absolute;top:-4px;inset-inline-end:0;z-index:1;pointer-events:none;background:transparent}'))
  const ongoingKf = styles.slice(styles.indexOf('@keyframes bw-ongoing-breathe'), styles.indexOf('@keyframes bw-ongoing-halo'))
  assert.ok(ongoingKf && !ongoingKf.includes('box-shadow') && !ongoingKf.includes('filter'), 'ongoing color keyframes never paint box-shadow or filter')
})
