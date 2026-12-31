// Native row parity (dsh 0.4.1-alpha.1): default 32px rows, 14px titles, the
// sidebar's 12px content column, shipped paint inset, hover token and row
// action geometry. Source assertions only; no Cordis runtime.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const client = read('src/client.js')
const styles = read('src/client.styles.js')

const ruleBody = (selector) => {
  const start = styles.indexOf("'" + selector + '{')
  assert.ok(start !== -1, 'missing rule ' + selector)
  const bodyStart = start + selector.length + 2
  const end = styles.indexOf('}', bodyStart)
  assert.ok(end > bodyStart, 'unterminated rule ' + selector)
  return styles.slice(bodyStart, end)
}

const rowSlice = () => {
  const start = client.indexOf('    function FolderRow(')
  const end = client.indexOf('    /* ------------------------- view options menu', start)
  assert.ok(start !== -1 && end > start, 'row component slice')
  return client.slice(start, end)
}

test('default row density matches the native 32px workspace and session rows', () => {
  const tree = ruleBody('.bw-tree')
  assert.match(tree, /--bw-row-h:32px/)
  assert.match(tree, /--bw-session-h:32px/)
  assert.match(styles, /'\.bw-tree\[data-bw-density="compact"\]\{--bw-row-h:28px;--bw-session-h:26px\}'/)
  assert.match(styles, /'\.bw-tree\[data-bw-density="roomy"\]\{--bw-row-h:40px;--bw-session-h:38px\}'/)
  assert.equal(ruleBody('.bw-row').includes('height:var(--bw-row-h,32px)'), true)
  assert.match(ruleBody('.bw-session-row'), /height:var\(--bw-session-h,32px\)/)
  assert.match(ruleBody('.bw-session-row'), /font-size:14px;line-height:20px/)
})

test('rows use the native sidebar content column and paint inset', () => {
  const row = ruleBody('.bw-row')
  assert.match(row, /gap:var\(--dsh-sidebar-label-gap,6px\)/)
  assert.match(row, /margin-inline:2px/)
  assert.match(row, /padding-inline-start:calc\(var\(--dsh-sidebar-row-padding,12px\) - var\(--dsh-sidebar-paint-inset,3px\) \+ var\(--bw-indent,0px\)\)/)
  assert.match(row, /border:0;border-inline:var\(--dsh-sidebar-paint-inset,3px\) solid transparent/)
  assert.match(row, /background-clip:padding-box/)
  assert.match(row, /font-size:14px;line-height:20px/)
  // Tree content starts 2px outside the 264px content box, the row takes no
  // extra width and its text starts at the native 12px column (20px from the
  // sidebar edge); the title lands at x = 8 + 3 + 9 + 16 + 6 = 42.
  const titleOffsetInsideTree = 2 + 3 + (12 - 3) + 16 + 6
  assert.equal(titleOffsetInsideTree, 36)
  const treeContentLeft = 6
  assert.equal(treeContentLeft + titleOffsetInsideTree, 42)
  const icon = ruleBody('.bw-row-icon')
  assert.match(icon, /width:16px;height:20px/)
  assert.match(ruleBody('.bw-chevron'), /width:16px;height:20px/)
  assert.match(ruleBody('.bw-chevron'), /color:var\(--dsw-alias-label-caption,#adb2b8\)/)
  assert.match(ruleBody('.bw-folder-active'), /--dsw-alias-state-business-primary/)
})

test('current-row capsule keeps the native title column and the 6px leading gap', () => {
  const trimmed = '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon:not(.bw-leading-seat)),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon.bw-leading-seat:not(:empty))'
  assert.ok(styles.includes(trimmed + '{margin-inline-start:calc(var(--bw-indent,0px) + 33px);padding-inline-start:0}'),
    'trimmed current capsule starts at the 36px title column inside the tree')
  assert.equal(33 + 3, 2 + 3 + (12 - 3) + 16 + 6)
  const titleColumn = 33 + 3
  const iconStart = titleColumn - 22
  assert.equal(iconStart, 2 + 3 + (12 - 3))
  assert.equal(titleColumn - (iconStart + 16), 6)
  const iconRule = '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon:not(.bw-leading-seat),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon.bw-leading-seat:not(:empty)'
  assert.ok(styles.includes(iconRule + '{position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto}'))
})

test('row hover and minimal current fill use the shipped interactive token', () => {
  assert.ok(styles.includes('.bw-row:hover,.bw-row.menu-open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}'))
  assert.ok(styles.includes('.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));box-shadow:none}'))
  assert.ok(styles.includes('.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current:hover,.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current.menu-open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));box-shadow:none}'))
  assert.equal(styles.includes('body:not([data-ds-dark-theme]) .bw-row:hover'), false)
})

test('session and workspace row meta and actions follow shipped metrics', () => {
  assert.match(ruleBody('.bw-row-time'), /margin-inline-end:-1px/)
  assert.match(ruleBody('.bw-row-time'), /font-size:10px;line-height:16px/)
  assert.match(ruleBody('.bw-row-count'), /line-height:20px/)
  assert.match(ruleBody('.bw-row-actions'), /gap:12px/)
  assert.match(ruleBody('.bw-container-row .bw-row-actions'), /height:20px/)
  assert.match(ruleBody('.bw-session-row .bw-row-actions'), /margin-left:1px/)
  const rowBtn = ruleBody('.bw-row-actions .bw-row-btn')
  assert.match(rowBtn, /width:24px;height:24px;margin:-4px/)
  assert.match(ruleBody('.bw-row-actions .bw-icon-btn'), /margin:-4px/)
  assert.match(ruleBody('.bw-row-actions .bw-icon-btn:hover'), /background:transparent/)
  assert.match(ruleBody('.bw-session-row .bw-pin-indicator'), /margin-left:0/)
  const label = ruleBody('.bw-session-row .bw-row-label')
  assert.match(label, /padding:0;margin:0 6px 0 0/)
  assert.ok(styles.includes('.bw-session-row.bw-has-leading .bw-row-label{margin-left:0}'))
  // Session title margin 6 + flex gap 6 = the native 12px title-to-rest gap.
  assert.equal(6 + 6, 12)
})

test('row components use native icon sizes and keep the open-menu hover state', () => {
  const rows = rowSlice()
  assert.ok(rows.includes("icon('IconNewChatOutline16', 14)"), 'workspace new-session glyph is 14px')
  assert.ok(rows.includes("icon('IconPinFillRegular', 14)"), 'pinned indicator glyph is 14px')
  assert.match(rows, /cls\('bw-row', 'bw-session-row', 'bw-sessionRow', current && 'bw-row-current', menuOpen && 'menu-open'/)
  assert.ok(rows.includes("E('span', { className: cls('bw-chevron', expanded && 'bw-chevron-open') }, E('span', { className: 'bw-arrow' }, icon('IconTriangleRightFill14', 14)))"))
  assert.match(rows, /className: cls\('bw-row-icon', 'bw-folder-cell', currentInside && !pulse && 'bw-folder-active'\)/)
})
