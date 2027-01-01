import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')

test('panel-active suppresses session and ancestor highlight but keeps visibility currentId intact', () => {
  assert.ok(source.includes("const usePanelInfoHook = typeof usePanelInfo === 'function' ? usePanelInfo : useNoPanelInfo"), 'uses standard usePanelInfo with fallback hook')
  assert.ok(source.includes('const panelActive = usePanelInfoHook(info => !!(info && info.activePanelId != null))'), 'panelActive selector matches activePanelId != null')
  const hookPos = source.indexOf('const usePanelInfoHook = ')
  const earlyReturnPos = source.indexOf("if (typeof useWorkspaces !== 'function' || typeof useSessions !== 'function') {")
  assert.ok(hookPos > 0 && earlyReturnPos > hookPos, 'panelActive hook runs before BetterBrowser early return (React hook order rule)')
  assert.ok(source.includes('const highlightId = panelActive ? undefined : currentId'), 'highlight id cleared only when panel active')
  assert.ok(source.includes('current: !!highlightId && highlightId === session.id'), 'session row current highlight uses highlightId')
  assert.ok(source.includes('const wsHasCurrent = (w) => !!highlightId && !!w'), 'ancestor highlight helpers also use highlightId')
  assert.ok(source.includes('filterSessionsByAge(sessionsOf(workspace), sessionAgeDays, currentId, searching)'), 'visibility age filter keeps raw currentId')
  assert.ok(source.includes('sessionVisible(summary, currentId, archivedSet, archivedFilter)'), 'sessionVisible keeps raw currentId so blank stays visible')
})

test('panelActive selector reacts to plugin/automation panel ids and clears on null', () => {
  const selector = info => !!(info && info.activePanelId != null)
  assert.equal(selector({ activePanelId: 'plugins' }), true)
  assert.equal(selector({ activePanelId: 'automations' }), true)
  assert.equal(selector({ activePanelId: null }), false)
  assert.equal(selector({ activePanelId: undefined }), false)
  const currentId = 'sess-1'
  const highlightFor = panel => (panel ? undefined : currentId)
  assert.equal(highlightFor(selector({ activePanelId: 'plugins' })), undefined)
  assert.equal(highlightFor(selector({ activePanelId: null })), 'sess-1')
})

test('topmost session row leaves room above its breathing halo inside the scroll padding box', () => {
  const lampRule = styles.split(String.fromCharCode(10)).find(l => l.includes('.bw-session-row > .bw-row-corner-light{'))
  assert.ok(lampRule.includes('top:0;') && styles.includes('inset:-7px'), 'lamp sits at row top and halo extends 7px above')
  const treeRule = styles.split(String.fromCharCode(10)).find(l => l.includes('.bw-root>.bw-tree{'))
  assert.ok(treeRule.includes('padding:8px calc('), 'scroll container has 8px top padding so -7px halo stays inside visible box')
})
