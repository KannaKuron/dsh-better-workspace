import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')

const block = (a, b) => {
  const s = source.indexOf(a), e = source.indexOf(b, s + a.length)
  assert.ok(s >= 0 && e > s, 'slice ' + a)
  return source.slice(s, e)
}

test('orderBy never reorders or blocks workspaces, groups, or capsules anywhere in BetterBrowser', () => {
  const start = source.indexOf('function BetterBrowser(props)')
  assert.ok(start > 0)
  const body = source.slice(start)
  assert.ok(!body.includes('orderWorkspaceTreeByRecency('), 'BetterBrowser never calls orderWorkspaceTreeByRecency')
  assert.ok(!body.includes('orderWorkspaceListByRecency('), 'BetterBrowser never calls orderWorkspaceListByRecency')
  assert.ok(!body.includes('workspaceActivityAt'), 'no workspace activity recency map in BetterBrowser')
  assert.ok(!body.includes('recencyReorderBlocked'), 'no recency reorder blocker in BetterBrowser')
  const commitTabs = block('const commitTabReorder =', 'const moveFolderToLevelEnd =')
  assert.ok(!commitTabs.includes('orderBy'), 'commitTabReorder never checks session orderBy')
  assert.ok(source.includes('const flatWorkspaces = items || []'), 'flat workspace view keeps host order')
  assert.ok(source.includes('const onTabReorderStart = () => {}'), 'dragging capsules never sets session orderBy')
})

test('sessions still sort by orderBy (manual vs updated) inside workspaces and flat view', () => {
  const needleA = "if (orderBy === 'updated') return orderSessionsByRecency(rows, currentId)"
  const needleB = "const ordered = orderBy === 'updated' ? orderSessionsByRecency(visible, currentId) : visible"
  assert.ok(source.includes(needleA), 'workspace sessions recency-sort on orderBy updated')
  assert.ok(source.includes(needleB), 'flat view sessions recency-sort on orderBy updated')
})

test('adjacent list items carry a 2px gap that survives HoverCard span wrappers', () => {
  const gapRule = ".bw-tree .bw-list > * + *{margin-top:2px}"
  assert.ok(styles.includes(gapRule), 'list sibling rule applies margin-top:2px to all direct children regardless of wrapper tag')
  assert.ok(!styles.includes('.bw-list>.bw-row+.bw-row'), 'old HoverCard-incompatible direct .bw-row selector is gone')
})
