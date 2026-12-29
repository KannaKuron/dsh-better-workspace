import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// The no-build client keeps its helpers inside the DSH module factory.
const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
function section(start, end) {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from)
  assert.ok(from >= 0 && to > from)
  return source.slice(from, to)
}
const helpers = section('const groupArchiveIds =', 'const sessionGroupIdOf =')
const { groupArchiveIds, archiveGroupMembers } = runInNewContext(helpers + '\n;({groupArchiveIds, archiveGroupMembers})')
const group = (parentId, workspaceId = 'w') => ({ name: 'same', parentId, workspaceId })
const member = (groupId, workspaceId = 'w') => ({ workspaceId, groupId })
const state = {
  sessionGroups: { a: group(null), b: group('a'), c: group('b'), sibling: group(null), other: group('a', 'x') },
  sessionMembers: { direct: member('a'), deep: member('c'), hidden: member('b'), stale: member('a'),
    wrong: member('a', 'x'), archived: member('a'), outside: member('sibling'), foreign: member('other', 'x') },
}
const workspace = { workspaceId: 'w', sessionIds: ['direct', 'deep', 'hidden', 'direct', 'wrong', 'archived', 'outside', 'foreign', 'loose'] }
const archived = new Set(['archived'])

test('selects only current members of the explicit subtree in workspace order', () => {
  assert.deepEqual([...groupArchiveIds(state, workspace, 'a', archived)], ['direct', 'deep', 'hidden'])
  assert.deepEqual([...groupArchiveIds(state, workspace, 'b', archived)], ['deep', 'hidden'])
  for (const root of ['other', 'gone']) assert.equal(groupArchiveIds(state, workspace, root, archived).length, 0)
  assert.equal(groupArchiveIds(state, undefined, 'a', archived).length, 0)
})

test('group menu disables empty selections and never calls workspace archive', async () => {
  const menu = section('const groupCandidates =', "if (kind === 'workspace' && id === 'archive-all'")
  const injection = section('archiveSessionGroup: typeof uiWorkspace', '// alpha.4: one Verb')
  const calls = []
  const live = structuredClone(state)
  const ctx = { kind: 'sgroup', payload: { workspaceId: 'w', path: 'a' } }
  const result = runInNewContext(`${helpers}\nconst props = {${injection}}\n${menu}\n}\n;({menuEntries, handleCtxPick})`, {
    ctx, getGroupState: () => live, archivedSet: archived, storedItems: [workspace],
    archivingGroup: { current: false }, workspaceSlash: true, sessionSlash: true,
    icon: () => null, t: key => key, setCtx: () => {}, setCopyNotice: update => calls.push(update(null).text),
    workspaces: { list: { getSnapshot: () => ({ items: [workspace], archivedSessionIds: [...archived] }) } },
    uiWorkspace: { archiveSession: async (...args) => {
      calls.push(args)
      live.sessionMembers.deep = member('sibling')
    } },
  })
  const entry = () => result.menuEntries().find(item => item.id === 'archive-sgroup')
  assert.equal(entry().disabled, false)
  result.handleCtxPick(entry().id)
  assert.equal(entry().disabled, true)
  result.handleCtxPick(entry().id)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [['direct'], ['hidden'], 'toast.archiveAllDone'])
  ctx.payload.path = 'gone'
  assert.equal(entry().disabled, true)
})

test('counts refusals and failures independently and continues without stopping work', async () => {
  const result = await archiveGroupMembers(['busy', 'error', 'ok'], () => true, async id => {
    if (id === 'busy') throw Object.assign(new Error(), { rpcError: { code: 'workspace/session-active' } })
    if (id === 'error') throw new Error('offline')
  })
  assert.deepEqual({ ...result }, { done: 1, active: 1, failed: 1 })
})
