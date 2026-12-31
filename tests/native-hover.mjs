// Native hover cards and row-button tooltips (dsh 0.4.1-alpha.1):
// official Rows/primitives contracts for grouped HoverCards, Tooltip labels/
// shortcuts, hover-card copy/time, and the full official status line order.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const client = read('src/client.js')
const styles = read('src/client.styles.js')

const rowSlice = () => {
  const start = client.indexOf('    function WorkspaceRow(')
  const end = client.indexOf('    function SessionGroupRow(', start)
  assert.ok(start !== -1 && end > start, 'row slice anchors')
  return client.slice(start, end)
}

const loadStatusHelpers = () => {
  const start = client.indexOf('    const sessionStatusLabels =')
  const end = client.indexOf('    const PULSE_RANK =', start)
  assert.ok(start !== -1 && end > start, 'status helper anchors')
  const shell = "const shellText = (t, key, params) => { if (typeof t !== 'function') return key; const v = params === undefined ? t(key) : t(key, params); return typeof v === 'string' && v !== '' ? v : key };\n"
  return new Function(shell + client.slice(start, end) + '\nreturn { sessionStatusesOf, primaryStatusOf }')()
}

test('hover status lines follow official sessionStatuses order and companions', () => {
  const h = loadStatusHelpers()
  const t = (key) => key
  assert.deepEqual(h.sessionStatusesOf({}, t), [{ state: 'idle', label: 'status.idle' }])
  assert.deepEqual(h.sessionStatusesOf(null, t), [])
  assert.deepEqual(h.sessionStatusesOf({ running: true, subagents: 2, completed: true, failed: true }, t), [
    { state: 'ongoing', label: 'status.running' },
    { state: 'ongoing', label: 'status.subagentsRunning.other' },
    { state: 'error', label: 'status.failed' },
  ])
  assert.deepEqual(h.sessionStatusesOf({ running: true, completed: true }, t), [
    { state: 'ongoing', label: 'status.running' },
    { state: 'done', label: 'status.unread' },
  ])
  assert.deepEqual(h.sessionStatusesOf({ subagents: 1, completed: true }, t), [
    { state: 'ongoing', label: 'status.subagentsRunning.one' },
    { state: 'done', label: 'status.unread' },
  ])
  const pending = h.sessionStatusesOf({ pending: 'approval', running: true, subagents: 2, completed: true, failed: true }, t)
  assert.deepEqual(pending.map((entry) => entry.state), ['warning', 'ongoing', 'error'])
  assert.equal(pending[0].label, 'status.waitingApproval')
  assert.equal(pending[0].trailingLabel, 'status.compact.approval')
  assert.equal(pending[1].label, 'status.subagentsRunning.other')
  assert.equal(pending[2].label, 'status.failed')
  // The primary state (what the sidebar status filter reads) stays first and
  // is never displaced by a companion unread/subagent line.
  assert.equal(h.primaryStatusOf(h.sessionStatusesOf({ running: true, completed: true, failed: true }, t)).state, 'ongoing')
  assert.equal(h.primaryStatusOf(h.sessionStatusesOf({ pending: 'approval', running: true }, t)).state, 'warning')
})

test('row HoverCards opt into grouped compact cards with official timings', () => {
  const rows = rowSlice()
  const grouped = rows.match(/grouped: true/g) || []
  assert.ok(grouped.length >= 2, 'both workspace and session HoverCards pass grouped: true')
  const openDelay = rows.match(/openDelayMs: 800/g) || []
  assert.ok(openDelay.length >= 2, 'both cards open after the official 800ms dwell')
  assert.match(rows, /disabled: menuOpen,/)
  assert.match(rows, /disabled: menuOpen \|\| dragActive === true,/)
  assert.match(rows, /copyText: String\(workspace\.path\), copyLabel, copiedLabel/)
  assert.match(rows, /const copyText = node\.blank \|\| !node\.title \|\| node\.title === '' \? undefined : node\.title/)
  assert.match(rows, /E\(ui\.HoverCard, \{/)
  assert.match(rows, /E\(ui\.HoverCard, Object\.assign\(/)
})

test('workspace new-session button uses the official Tooltip and shortcut keys', () => {
  const rows = rowSlice()
  assert.match(rows, /function WorkspaceRow\(\{[^}]*newSessionKeys[^}]*\}\)/)
  assert.ok(rows.includes("officialLabel(ot, 'actions.newSession', undefined, newSessionLabel || t('session.new'))"))
  assert.ok(rows.includes("officialLabel(ot, 'actions.newSession.aria', { name: title }, newSessionTooltipLabel)"))
  assert.ok(rows.includes("title: typeof ui.Tooltip === 'function' ? undefined : newSessionTooltipLabel,"))
  assert.match(rows, /E\(ui\.Tooltip, \{ label: newSessionTooltipLabel, shortcutKeys: newSessionKeys, side: 'bottom', align: 'end', delayMs: 500, portal: true \}, newSessionButton\)/)
  assert.match(rows, /'aria-keyshortcuts': newSessionAria,/)
  assert.match(client, /newSessionKeys: shortcutRowOf\('session\.new'\)\?\.keys,/)
})

test('fallback pin and archive row buttons use the official Tooltip props', () => {
  const rows = rowSlice()
  assert.ok(rows.includes("const pinTip = official(node.pinned ? 'actions.unpin' : 'actions.pin')"))
  assert.ok(rows.includes("const archiveTip = official(node.archived ? 'actions.unarchive' : 'actions.archive')"))
  assert.match(rows, /E\(ui\.Tooltip, \{ label: pinTip, side: 'bottom', align: 'end', delayMs: 500, portal: true \}, pinButton\)/)
  assert.match(rows, /E\(ui\.Tooltip, \{ label: archiveTip, side: 'bottom', align: 'end', delayMs: 500, portal: true \}, archiveButton\)/)
  assert.match(rows, /'aria-label': official\(node\.pinned \? 'menu\.unpinSession' : 'menu\.pinSession'\)/)
  assert.match(rows, /'aria-label': official\(node\.archived \? 'menu\.unarchiveSession' : 'menu\.archiveSession'\)/)
  assert.match(rows, /title: hasRowTooltip \? undefined : pinTip \|\| undefined,/)
  assert.match(rows, /title: hasRowTooltip \? undefined : archiveTip \|\| undefined,/)
})

test('hover-card bodies keep official path, time, seat, status and archived details', () => {
  const start = client.indexOf('      const workspaceHoverBody = (workspace) => {')
  const end = client.indexOf('      const pinAvailable =', start)
  assert.ok(start !== -1 && end > start, 'hover body anchors')
  const body = client.slice(start, end)
  assert.match(body, /folders\.map\(\(path, index\) => E\('div', \{[\s\S]*?'data-bw-folder-role': index === 0 \? 'main' : 'extra',[\s\S]*?homePathOf\(path, home\)/)
  assert.match(body, /workspace\.createdAt !== undefined \? E\('div', \{ className: 'bw-hover-time' \}, workspaceCreatedLabel\(workspace\.createdAt\)\) : null/)
  assert.ok(body.includes("officialText('date.ymd', { y, m, d }"))
  assert.ok(body.includes("officialText('hover.created', { time: `${ymd} ${hh}:${mm}` }"))
  assert.match(body, /const sessionHoverTime = \(node\) => \{[\s\S]*?officialText\('time\.now'[\s\S]*?officialText\('time\.' \+ r\.unit[\s\S]*?officialText\('time\.ago'/)
  assert.match(body, /E\('div', \{ className: 'bw-hover-title' \}, node\.title \|\| node\.leaf\)/)
  assert.match(body, /node\.cwd \? E\('div', \{ className: 'bw-hover-path' \}, homePathOf\(node\.cwd, home\)\) : null/)
  assert.match(body, /!node\.blank \? E\('div', \{ className: 'bw-hover-time' \}, sessionHoverTime\(node\)\) : null/)
  assert.match(body, /hoverSeat\.map\(\(seat, index\) => E\(QuietBoundary/)
  assert.match(body, /statuses\.map\(\(entry, index\) => E\('div', \{ className: 'bw-hover-status'/)
  assert.match(body, /E\(ui\.StateDot, \{ state: entry\.state \}\), E\('span', null, entry\.label\)/)
  assert.match(body, /node\.archived && officialText\('row\.archived', undefined, ''\)/)
})

test('hover-card styles use the official hover-card label aliases', () => {
  assert.ok(styles.includes(".bw-hover-card{display:flex;flex-direction:column;gap:8px}"))
  assert.ok(styles.includes(".bw-hover-title{font-size:14px;line-height:20px;color:var(--dsw-alias-hovercard-label-primary,#FFFFFF);overflow-wrap:break-word}"))
  assert.ok(styles.includes(".bw-hover-path{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-secondary,#CFD3D6);word-break:break-all}"))
  assert.ok(styles.includes(".bw-hover-time{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-secondary,#CFD3D6)}"))
  assert.ok(styles.includes(".bw-hover-status{display:flex;align-items:center;gap:8px;font-size:12px;line-height:20px;color:var(--dsw-alias-hovercard-label-tertiary,#ADB2B8)}"))
  assert.ok(styles.includes(".bw-hover-archived svg{flex-shrink:0;margin:0 -4px}"))
})
