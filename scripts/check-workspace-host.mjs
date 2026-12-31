#!/usr/bin/env node
// Development host-follow check for the official surfaces this plugin shadows
// or ports: the sidebar shell, workspace browser, hero picker, rows, motion,
// menus, tooltips and their entry exports / slot contracts.
//
// Compare a trusted checkout with the reviewed baseline, never the user profile.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASELINE_SCHEMA = 1
const DEFAULT_BASELINE = join(dirname(fileURLToPath(import.meta.url)), 'workspace-host-baseline.json')

// Files that this plugin shadows, mirrors or ports behavior from. Paths are
// relative to an official deepseek-harness checkout.
const TRACKED_FILES = [
  // Sidebar shell, workspace browser and its header / search / rail.
  'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx',
  'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.module.css',
  'packages/client/ui-workspace/src/client/rows/Rows.tsx',
  'packages/client/ui-workspace/src/client/rows/Rows.module.css',
  'packages/client/ui-workspace/src/client/rows/SearchResultItem.tsx',
  'packages/client/ui-workspace/src/client/rows/WorkspaceDialogs.tsx',
  // Hero (conversation.hero.workspace) picker.
  'packages/client/ui-workspace/src/client/WorkspacePicker.tsx',
  'packages/client/ui-workspace/src/client/WorkspacePicker.module.css',
  // Workspace contract, entry, data helpers, dictionaries and menus.
  'packages/client/ui-workspace/src/client/contract/slots.ts',
  'packages/client/ui-workspace/src/client/index.ts',
  'packages/client/ui-workspace/src/client/locales.ts',
  'packages/client/ui-workspace/src/client/tree.ts',
  'packages/client/ui-workspace/src/client/shortcuts.ts',
  'packages/client/ui-workspace/src/client/session-actions/SessionMenu.tsx',
  'packages/client/ui-workspace/src/client/session-actions/context-menus.tsx',
  'packages/client/ui-workspace/src/client/toast/Toast.tsx',
  // Sidebar shell entry, contracts and dictionaries.
  'packages/client/ui-sidebar/src/client/SidebarRoot.tsx',
  'packages/client/ui-sidebar/src/client/SidebarRoot.module.css',
  'packages/client/ui-sidebar/src/client/contract/slots.ts',
  'packages/client/ui-sidebar/src/client/index.ts',
  'packages/client/ui-sidebar/src/client/locales.ts',
  // Conversation hero slot contract.
  'packages/client/ui-conversation/src/client/contract/slots.ts',
  // Shared primitives: public surface, motion, tooltips, hover coordination and menus.
  'packages/client/ui-primitives/src/client/index.ts',
  'packages/client/ui-primitives/src/client/HoverCardGroup.tsx',
  'packages/client/ui-primitives/src/client/AnimatedRows.tsx',
  'packages/client/ui-primitives/src/client/AnimatedRows.module.css',
  'packages/client/ui-primitives/src/client/Tooltip.tsx',
  'packages/client/ui-primitives/src/client/Tooltip.module.css',
  'packages/client/ui-primitives/src/client/HoverCard.tsx',
  'packages/client/ui-primitives/src/client/StateDot.tsx',
  'packages/client/ui-primitives/src/client/Menu.tsx',
  'packages/client/ui-primitives/src/client/Menu.module.css',
  // Theme radius tokens mirrored by the plugin stylesheet.
  'packages/client/ui-theme/src/styles/base.css',
]

const WORKSPACE_PACKAGE = 'packages/client/ui-workspace/package.json'
const SIDEBAR_PACKAGE = 'packages/client/ui-sidebar/package.json'
const WORKSPACE_LOCALES = 'packages/client/ui-workspace/src/client/locales.ts'
const SIDEBAR_LOCALES = 'packages/client/ui-sidebar/src/client/locales.ts'
const WORKSPACE_INDEX = 'packages/client/ui-workspace/src/client/index.ts'

const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const sortedUnique = (values) => Array.from(new Set(values)).sort()

const readJson = (root, rel) => {
  const abs = join(root, rel)
  if (!existsSync(abs) || !statSync(abs).isFile()) return null
  try { return JSON.parse(readFileSync(abs, 'utf8')) } catch { return null }
}

const extractSlots = (texts) => {
  const slots = []
  const pattern = /['"`]((?:sidebar|conversation)\.[A-Za-z0-9_.-]+)['"`]/g
  for (const text of Object.values(texts)) {
    for (const match of text.matchAll(pattern)) slots.push(match[1])
  }
  return sortedUnique(slots)
}

const extractCssTokens = (texts) => {
  const tokens = {}
  const pattern = /(--(?:workspace-toolbar-height|dsh-sidebar-[a-z-]+|dsw-radius-(?:xs|sm|md|lg|xl)))\s*:\s*([^;]+);/g
  for (const [rel, text] of Object.entries(texts)) {
    if (!rel.endsWith('.css')) continue
    for (const match of text.matchAll(pattern)) {
      const list = tokens[match[1]] || (tokens[match[1]] = [])
      list.push(rel + ': ' + match[2].trim())
    }
  }
  for (const key of Object.keys(tokens)) tokens[key] = sortedUnique(tokens[key])
  return tokens
}

const extractLocaleKeys = (text) => {
  if (typeof text !== 'string') return []
  const block = /export const zh = \{([\s\S]*?)\n\}/.exec(text)
  if (!block) return []
  const keys = []
  for (const match of block[1].matchAll(/^\s*'([^']+)'\s*:/gm)) keys.push(match[1])
  return sortedUnique(keys)
}

const extractEntryExports = (text) => {
  if (typeof text !== 'string') return []
  const names = []
  for (const match of text.matchAll(/^export\s+(?:declare\s+)?(?:const|function|interface|type|class)\s+([A-Za-z0-9_$]+)/gm)) {
    names.push(match[1])
  }
  return sortedUnique(names)
}

const entryContract = (pkg) => {
  if (!pkg || typeof pkg !== 'object') return null
  return {
    version: typeof pkg.version === 'string' ? pkg.version : null,
    exports: Object.keys(pkg.exports && typeof pkg.exports === 'object' ? pkg.exports : {}).sort(),
    platform: pkg.dsh && pkg.dsh.client ? (pkg.dsh.client.platform || null) : null,
    clientInject: sortedUnique(Array.isArray(pkg.dsh && pkg.dsh.client && pkg.dsh.client.inject) ? pkg.dsh.client.inject : []),
  }
}

const collectHost = (root) => {
  const files = {}
  const texts = {}
  const missing = []
  for (const rel of TRACKED_FILES) {
    const abs = join(root, rel)
    if (!existsSync(abs) || !statSync(abs).isFile()) { missing.push(rel); continue }
    const buffer = readFileSync(abs)
    files[rel] = { sha256: sha256(buffer), bytes: buffer.length }
    texts[rel] = buffer.toString('utf8')
  }
  const workspacePkg = readJson(root, WORKSPACE_PACKAGE)
  const sidebarPkg = readJson(root, SIDEBAR_PACKAGE)
  if (workspacePkg === null) missing.push(WORKSPACE_PACKAGE)
  if (sidebarPkg === null) missing.push(SIDEBAR_PACKAGE)
  const contracts = {
    entry: { workspace: entryContract(workspacePkg), sidebar: entryContract(sidebarPkg) },
    workspaceEntryExports: extractEntryExports(texts[WORKSPACE_INDEX]),
    slots: extractSlots(texts),
    localeKeys: {
      workspace: extractLocaleKeys(texts[WORKSPACE_LOCALES]),
      sidebar: extractLocaleKeys(texts[SIDEBAR_LOCALES]),
    },
    cssTokens: extractCssTokens(texts),
  }
  const hostVersion = workspacePkg && typeof workspacePkg.version === 'string' ? workspacePkg.version : null
  return { hostVersion, files, missing, contracts }
}

const arrayDelta = (before, after) => {
  const a = new Set(Array.isArray(before) ? before : [])
  const b = new Set(Array.isArray(after) ? after : [])
  return {
    added: Array.from(b).filter((value) => !a.has(value)).sort(),
    removed: Array.from(a).filter((value) => !b.has(value)).sort(),
  }
}

const describeArrayDelta = (label, before, after) => {
  const delta = arrayDelta(before, after)
  if (delta.added.length === 0 && delta.removed.length === 0) return null
  const parts = []
  if (delta.added.length > 0) parts.push('added [' + delta.added.join(', ') + ']')
  if (delta.removed.length > 0) parts.push('removed [' + delta.removed.join(', ') + ']')
  return 'contracts ' + label + ': ' + parts.join('; ')
}

const diffContracts = (before, after) => {
  const issues = []
  const a = before && typeof before === 'object' ? before : {}
  const b = after && typeof after === 'object' ? after : {}
  for (const face of ['workspace', 'sidebar']) {
    const left = a.entry && a.entry[face] ? a.entry[face] : null
    const right = b.entry && b.entry[face] ? b.entry[face] : null
    if (left === null || right === null) {
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        issues.push('contracts entry.' + face + ': ' + JSON.stringify(left) + ' -> ' + JSON.stringify(right))
      }
      continue
    }
    for (const key of ['version', 'platform']) {
      if (left[key] !== right[key]) {
        issues.push('contracts entry.' + face + '.' + key + ': ' + JSON.stringify(left[key]) + ' -> ' + JSON.stringify(right[key]))
      }
    }
    for (const key of ['exports', 'clientInject']) {
      const issue = describeArrayDelta('entry.' + face + '.' + key, left[key], right[key])
      if (issue !== null) issues.push(issue)
    }
  }
  const single = describeArrayDelta('workspaceEntryExports', a.workspaceEntryExports, b.workspaceEntryExports)
  if (single !== null) issues.push(single)
  const slots = describeArrayDelta('slots', a.slots, b.slots)
  if (slots !== null) issues.push(slots)
  for (const face of ['workspace', 'sidebar']) {
    const left = a.localeKeys && a.localeKeys[face]
    const right = b.localeKeys && b.localeKeys[face]
    const issue = describeArrayDelta('localeKeys.' + face, left, right)
    if (issue !== null) issues.push(issue)
  }
  const leftTokens = a.cssTokens && typeof a.cssTokens === 'object' ? a.cssTokens : {}
  const rightTokens = b.cssTokens && typeof b.cssTokens === 'object' ? b.cssTokens : {}
  for (const key of sortedUnique([...Object.keys(leftTokens), ...Object.keys(rightTokens)])) {
    if (JSON.stringify(leftTokens[key] || []) !== JSON.stringify(rightTokens[key] || [])) {
      issues.push('contracts cssTokens ' + key + ': ' + JSON.stringify(leftTokens[key] || []) + ' -> ' + JSON.stringify(rightTokens[key] || []))
    }
  }
  return issues
}

const loadBaseline = (baselinePath) => {
  if (!existsSync(baselinePath) || !statSync(baselinePath).isFile()) throw new Error('baseline not found: ' + baselinePath)
  let parsed
  try { parsed = JSON.parse(readFileSync(baselinePath, 'utf8')) } catch (error) { throw new Error('baseline is not valid JSON: ' + baselinePath) }
  if (!parsed || parsed.schema !== BASELINE_SCHEMA || typeof parsed.hostVersion !== 'string' || !parsed.files || typeof parsed.files !== 'object') {
    throw new Error('baseline has an unsupported shape (expected schema ' + BASELINE_SCHEMA + '): ' + baselinePath)
  }
  return parsed
}

const checkHost = (root, baselinePath) => {
  const baseline = loadBaseline(baselinePath)
  const current = collectHost(root)
  const issues = []
  if (current.hostVersion !== baseline.hostVersion) {
    issues.push('host version: baseline ' + baseline.hostVersion + ' -> source ' + (current.hostVersion || '<unreadable>'))
  }
  for (const rel of current.missing) issues.push('missing: ' + rel)
  for (const rel of TRACKED_FILES) {
    if (!Object.prototype.hasOwnProperty.call(baseline.files, rel)) { issues.push('baseline has no entry for tracked file: ' + rel); continue }
    const old = baseline.files[rel]
    const now = current.files[rel]
    if (!now) continue
    if (!old || old.sha256 !== now.sha256 || old.bytes !== now.bytes) {
      issues.push('changed: ' + rel + ' (' + (old && old.bytes !== undefined ? old.bytes : '?') + ' -> ' + now.bytes + ' bytes; sha256 ' + String(old && old.sha256 || '?').slice(0, 12) + ' -> ' + now.sha256.slice(0, 12) + ')')
    }
  }
  for (const rel of Object.keys(baseline.files)) {
    if (!TRACKED_FILES.includes(rel)) issues.push('baseline has an entry no longer tracked: ' + rel)
  }
  issues.push(...diffContracts(baseline.contracts, current.contracts))
  if (issues.length > 0) {
    console.error('FAIL: workspace host surface differs from baseline')
    console.error('  source:   ' + root)
    console.error('  baseline: ' + baselinePath)
    console.error('  host: baseline ' + baseline.hostVersion + ', source ' + (current.hostVersion || '<unreadable>'))
    for (const issue of issues) console.error('  - ' + issue)
    console.error('Review the affected overrides, then refresh explicitly with --update.')
    return 1
  }
  const contracts = current.contracts
  console.log('ok: workspace host surface matches baseline')
  console.log('  source:   ' + root)
  console.log('  baseline: ' + baselinePath)
  console.log('  host:     @deepseek-ai/dsh-client-ui-workspace ' + current.hostVersion)
  console.log('  tracked:  ' + TRACKED_FILES.length + ' source files (sha256) + workspace/sidebar package entry contracts')
  console.log('  contracts: ' + contracts.slots.length + ' slots, ' + contracts.localeKeys.workspace.length + ' workspace locale keys, ' + contracts.localeKeys.sidebar.length + ' sidebar locale keys, ' + Object.keys(contracts.cssTokens).length + ' CSS tokens')
  return 0
}

const updateBaseline = (root, baselinePath) => {
  const current = collectHost(root)
  if (current.missing.length > 0) {
    console.error('Cannot update baseline; the source is missing tracked files:')
    for (const rel of current.missing) console.error('  - ' + rel)
    return 1
  }
  if (current.hostVersion === null) {
    console.error('Cannot update baseline; the workspace package version is unreadable')
    return 1
  }
  const next = {
    schema: BASELINE_SCHEMA,
    hostVersion: current.hostVersion,
    files: current.files,
    contracts: current.contracts,
  }
  mkdirSync(dirname(baselinePath), { recursive: true })
  writeFileSync(baselinePath, JSON.stringify(next, null, 2) + '\n')
  console.log('updated: ' + baselinePath)
  console.log('  host:    @deepseek-ai/dsh-client-ui-workspace ' + current.hostVersion)
  console.log('  tracked: ' + TRACKED_FILES.length + ' source files + package entry contracts')
  console.log('  slots:   ' + current.contracts.slots.length + ', locale keys: ' + current.contracts.localeKeys.workspace.length + '/' + current.contracts.localeKeys.sidebar.length)
  return 0
}

const printUsage = () => {
  console.log([
    'Usage:',
    '  node scripts/check-workspace-host.mjs --source <dsh-official-checkout> [--baseline <file>]',
    '  node scripts/check-workspace-host.mjs --source <dsh-official-checkout> --update [--baseline <file>]',
    '',
    '  --source <dir>       trusted local DeepSeek Harness checkout at the installed host line',
    '                       (plain Node cannot read app.asar; use the matching extracted/checkout source)',
    '  --update             rewrite the baseline from --source (explicit, after reviewing changes)',
    '  --baseline <file>    baseline path (default: scripts/workspace-host-baseline.json)',
    '  -h, --help           show this help',
    '',
    'Exit codes: 0 match/updated, 1 host surface differs or source is incomplete, 2 usage/source error.',
  ].join('\n'))
}

const parseArgs = (argv) => {
  const args = { source: null, update: false, baseline: DEFAULT_BASELINE, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--update') { args.update = true; continue }
    if (arg === '--help' || arg === '-h') { args.help = true; continue }
    if (arg === '--source' || arg === '--baseline') {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith('--')) throw new Error(arg + ' requires a value')
      index += 1
      args[arg.slice(2)] = value
      continue
    }
    if (arg.startsWith('--source=')) { args.source = arg.slice('--source='.length); continue }
    if (arg.startsWith('--baseline=')) { args.baseline = arg.slice('--baseline='.length); continue }
    throw new Error('unknown argument: ' + arg)
  }
  return args
}

const main = () => {
  let args
  try { args = parseArgs(process.argv.slice(2)) } catch (error) {
    console.error('error: ' + error.message)
    printUsage()
    return 2
  }
  if (args.help) { printUsage(); return 0 }
  if (!args.source) { console.error('error: --source <dir> is required'); printUsage(); return 2 }
  const root = resolve(args.source)
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    console.error('error: --source is not a readable directory: ' + root)
    return 2
  }
  const marker = join(root, 'packages/client/ui-workspace/src/client/index.ts')
  if (!existsSync(marker)) {
    console.error('error: --source is not a DeepSeek Harness official source checkout (missing packages/client/ui-workspace/src/client/index.ts): ' + root)
    return 2
  }
  try {
    return args.update ? updateBaseline(root, resolve(args.baseline)) : checkHost(root, resolve(args.baseline))
  } catch (error) {
    console.error('error: ' + (error && error.message ? error.message : String(error)))
    return 2
  }
}

process.exitCode = main()
