// Host-follow check script: checked-in baseline shape and CLI behavior against
// a temporary fixture source (no external official checkout required).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const scriptPath = join(root, 'scripts', 'check-workspace-host.mjs')
const baselinePath = join(root, 'scripts', 'workspace-host-baseline.json')
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
const scriptText = readFileSync(scriptPath, 'utf8')
const runCheck = (args) => spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' })

test('compare the available official checkout with the reviewed workspace baseline', t => {
  const source = process.env.DSH_SOURCE_DIR || [
    join(root, '..', 'deepseek-harness'), join(homedir(), 'project', 'deepseek-harness'),
  ].find(dir => existsSync(join(dir, 'packages/client/ui-workspace/src/client/index.ts')))
  if (!source) return t.skip('Set DSH_SOURCE_DIR to check the host checkout')
  const result = runCheck(['--source', source])
  assert.equal(result.status, 0, result.stderr || result.error?.message)
})

test('checked-in workspace host baseline covers the shadowed official surfaces', () => {
  assert.equal(baseline.schema, 1)
  assert.ok(baseline.hostVersion, 'baseline records the reviewed host version')
  const files = Object.keys(baseline.files)
  const required = [
    'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx',
    'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.module.css',
    'packages/client/ui-workspace/src/client/rows/Rows.tsx',
    'packages/client/ui-workspace/src/client/rows/Rows.module.css',
    'packages/client/ui-workspace/src/client/WorkspacePicker.tsx',
    'packages/client/ui-workspace/src/client/WorkspacePicker.module.css',
    'packages/client/ui-workspace/src/client/contract/slots.ts',
    'packages/client/ui-workspace/src/client/index.ts',
    'packages/client/ui-workspace/src/client/locales.ts',
    'packages/client/ui-sidebar/src/client/SidebarRoot.tsx',
    'packages/client/ui-sidebar/src/client/SidebarRoot.module.css',
    'packages/client/ui-sidebar/src/client/contract/slots.ts',
    'packages/client/ui-conversation/src/client/contract/slots.ts',
    'packages/client/ui-primitives/src/client/AnimatedRows.tsx',
    'packages/client/ui-primitives/src/client/AnimatedRows.module.css',
    'packages/client/ui-primitives/src/client/Tooltip.tsx',
    'packages/client/ui-primitives/src/client/Tooltip.module.css',
    'packages/client/ui-theme/src/styles/base.css',
  ]
  for (const rel of required) assert.ok(files.includes(rel), 'baseline tracks ' + rel)
  assert.ok(files.length >= 25, 'baseline covers sidebar, hero, rows, motion and hint sources')
  for (const rel of files) {
    assert.match(baseline.files[rel].sha256, /^[0-9a-f]{64}$/, rel + ' has a sha256')
    assert.ok(baseline.files[rel].bytes > 0, rel + ' has a byte count')
    assert.ok(scriptText.includes(rel), 'script tracks ' + rel)
  }
  const contracts = baseline.contracts
  assert.equal(contracts.entry.workspace.version, baseline.hostVersion)
  assert.equal(contracts.entry.sidebar.version, baseline.hostVersion)
  assert.ok(contracts.entry.workspace.exports.includes('./client'))
  assert.ok(contracts.entry.workspace.exports.includes('./package.json'))
  assert.ok(contracts.entry.workspace.clientInject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
  assert.ok(contracts.entry.sidebar.clientInject.includes('@deepseek-ai/dsh-client-ui-workspace'))
  assert.deepEqual(contracts.workspaceEntryExports, ['ArchiveNotice', 'apply', 'inject'])
  for (const slot of [
    'sidebar.workspaces',
    'sidebar.workspaces.directoryFlow',
    'sidebar.workspaces.header.action',
    'sidebar.workspaces.session.row.action',
    'sidebar.session.row.leading',
    'conversation.hero.workspace',
    'conversation.hero.workspace.directoryFlow',
  ]) assert.ok(contracts.slots.includes(slot), 'baseline slots include ' + slot)
  assert.ok(contracts.localeKeys.workspace.length > 100, 'workspace dictionary keys captured')
  assert.ok(contracts.localeKeys.sidebar.length >= 8, 'sidebar dictionary keys captured')
  assert.deepEqual(contracts.cssTokens['--workspace-toolbar-height'], ['packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.module.css: 36px'])
  assert.deepEqual(contracts.cssTokens['--dsh-sidebar-inline-padding'], ['packages/client/ui-sidebar/src/client/SidebarRoot.module.css: 8px'])
  assert.deepEqual(contracts.cssTokens['--dsh-sidebar-row-padding'], ['packages/client/ui-sidebar/src/client/SidebarRoot.module.css: 12px'])
  assert.ok(contracts.cssTokens['--dsw-radius-md'][0].endsWith(': calc(9px * var(--dsw-corner-radius-scale))'))
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.scripts['check:workspace-host'], 'node scripts/check-workspace-host.mjs')
})

const fixtureSource = (tmp, tracked) => {
  const source = join(tmp, 'source')
  for (const rel of tracked) {
    const abs = join(source, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, '// fixture ' + rel + '\n')
  }
  const pkg = (name, inject) => JSON.stringify({
    name,
    version: '9.9.9-fixture',
    exports: { '.': './lib/index.js', './client': './lib/client.js', './package.json': './package.json' },
    dsh: { client: { platform: 'web', inject } },
  }, null, 2) + '\n'
  writeFileSync(join(source, 'packages/client/ui-workspace/package.json'), pkg('@deepseek-ai/dsh-client-ui-workspace', ['@deepseek-ai/dsh-client-ui-sidebar']))
  writeFileSync(join(source, 'packages/client/ui-sidebar/package.json'), pkg('@deepseek-ai/dsh-client-ui-sidebar', ['@deepseek-ai/dsh-client-ui-workspace']))
  writeFileSync(join(source, 'packages/client/ui-workspace/src/client/index.ts'), "export const inject = []\nexport function apply() {}\n")
  writeFileSync(join(source, 'packages/client/ui-workspace/src/client/contract/slots.ts'), "'sidebar.workspaces'\n'conversation.hero.workspace'\n")
  writeFileSync(join(source, 'packages/client/ui-workspace/src/client/locales.ts'), "export const zh = {\n  'section.workspaces': 'Workspaces',\n}\n")
  writeFileSync(join(source, 'packages/client/ui-sidebar/src/client/locales.ts'), "export const zh = {\n  'toggle.open': 'Open',\n}\n")
  writeFileSync(join(source, 'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.module.css'), ':root { --workspace-toolbar-height: 36px; }\n')
  writeFileSync(join(source, 'packages/client/ui-sidebar/src/client/SidebarRoot.module.css'), ':root { --dsh-sidebar-inline-padding: 8px; --dsh-sidebar-row-padding: 12px; }\n')
  writeFileSync(join(source, 'packages/client/ui-theme/src/styles/base.css'), ':root { --dsw-radius-md: 9px; }\n')
  return source
}

test('checker passes, reports changed/missing files and contracts, and supports explicit update', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'bw-host-check-'))
  try {
    const source = fixtureSource(tmp, Object.keys(baseline.files))
    const fixtureBaseline = join(tmp, 'baseline.json')
    const update = runCheck(['--source', source, '--update', '--baseline', fixtureBaseline])
    assert.equal(update.status, 0, update.stderr)
    assert.match(update.stdout, /updated:/)
    assert.ok(existsSync(fixtureBaseline))
    const generated = JSON.parse(readFileSync(fixtureBaseline, 'utf8'))
    assert.equal(generated.hostVersion, '9.9.9-fixture')
    assert.deepEqual(generated.contracts.slots, ['conversation.hero.workspace', 'sidebar.workspaces'])
    assert.deepEqual(generated.contracts.localeKeys, { workspace: ['section.workspaces'], sidebar: ['toggle.open'] })
    assert.ok(generated.contracts.cssTokens['--workspace-toolbar-height'][0].endsWith(': 36px'))
    const ok = runCheck(['--source', source, '--baseline', fixtureBaseline])
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /ok: workspace host surface matches baseline/)
    // A changed tracked file names that file.
    const rows = join(source, 'packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx')
    const originalRows = readFileSync(rows, 'utf8')
    writeFileSync(rows, originalRows + '// drift\n')
    const changed = runCheck(['--source', source, '--baseline', fixtureBaseline])
    assert.equal(changed.status, 1)
    assert.match(changed.stderr, /changed: packages\/client\/ui-workspace\/src\/client\/rows\/WorkspaceBrowser\.tsx \(\d+ -> \d+ bytes; sha256 [0-9a-f]{12} -> [0-9a-f]{12}\)/)
    writeFileSync(rows, originalRows)
    // A contract-only change (slot added) is reported by slot name.
    const slotsPath = join(source, 'packages/client/ui-workspace/src/client/contract/slots.ts')
    const originalSlots = readFileSync(slotsPath, 'utf8')
    writeFileSync(slotsPath, originalSlots + "'conversation.hero.workspace.extra'\n")
    const slotsChanged = runCheck(['--source', source, '--baseline', fixtureBaseline])
    assert.equal(slotsChanged.status, 1)
    assert.match(slotsChanged.stderr, /contracts slots: added \[conversation\.hero\.workspace\.extra\]/)
    writeFileSync(slotsPath, originalSlots)
    // A deleted tracked file is named as missing.
    const rowsPath = join(source, 'packages/client/ui-workspace/src/client/rows/Rows.tsx')
    const originalRowsTsx = readFileSync(rowsPath, 'utf8')
    unlinkSync(rowsPath)
    const missing = runCheck(['--source', source, '--baseline', fixtureBaseline])
    assert.equal(missing.status, 1)
    assert.match(missing.stderr, /missing: packages\/client\/ui-workspace\/src\/client\/rows\/Rows\.tsx/)
    const refusedUpdate = runCheck(['--source', source, '--update', '--baseline', fixtureBaseline])
    assert.equal(refusedUpdate.status, 1)
    assert.match(refusedUpdate.stderr, /Cannot update baseline; the source is missing tracked files/)
    writeFileSync(rowsPath, originalRowsTsx)
    // Host version drift is a failure even when source files are untouched.
    const workspacePkgPath = join(source, 'packages/client/ui-workspace/package.json')
    const originalPkg = readFileSync(workspacePkgPath, 'utf8')
    writeFileSync(workspacePkgPath, originalPkg.replace('9.9.9-fixture', '9.9.9-next'))
    const versionDrift = runCheck(['--source', source, '--baseline', fixtureBaseline])
    assert.equal(versionDrift.status, 1)
    assert.match(versionDrift.stderr, /host version: baseline 9\.9\.9-fixture -> source 9\.9\.9-next/)
    assert.match(versionDrift.stderr, /contracts entry\.workspace\.version: "9\.9\.9-fixture" -> "9\.9\.9-next"/)
    writeFileSync(workspacePkgPath, originalPkg)
    // Explicit update refreshes the baseline after review.
    const refreshed = runCheck(['--source', source, '--update', '--baseline', fixtureBaseline])
    assert.equal(refreshed.status, 0, refreshed.stderr)
    assert.equal(runCheck(['--source', source, '--baseline', fixtureBaseline]).status, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('checker rejects missing usage, non-checkout sources and missing baselines with exit 2', () => {
  const noArgs = runCheck([])
  assert.equal(noArgs.status, 2)
  assert.match(noArgs.stderr, /--source <dir> is required/)
  const tmp = mkdtempSync(join(tmpdir(), 'bw-host-check-usage-'))
  try {
    const missingSource = runCheck(['--source', join(tmp, 'does-not-exist')])
    assert.equal(missingSource.status, 2)
    assert.match(missingSource.stderr, /--source is not a readable directory/)
    const notCheckout = runCheck(['--source', tmp])
    assert.equal(notCheckout.status, 2)
    assert.match(notCheckout.stderr, /not a DeepSeek Harness official source checkout/)
    const unknown = runCheck(['--wat'])
    assert.equal(unknown.status, 2)
    assert.match(unknown.stderr, /unknown argument: --wat/)
    const source = fixtureSource(tmp, Object.keys(baseline.files))
    const noBaseline = runCheck(['--source', source, '--baseline', join(tmp, 'nope.json')])
    assert.equal(noBaseline.status, 2)
    assert.match(noBaseline.stderr, /baseline not found/)
    const help = runCheck(['--help'])
    assert.equal(help.status, 0)
    assert.match(help.stdout, /Usage:/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
