// Run against a fresh isolated, Chinese-language DSH web profile with this plugin installed.
// The caller supplies its Playwright page and URL, and seeds the disposable storage below before boot.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function seedDialogs(home) {
  const storage = join(home, 'storages')
  await mkdir(join(storage, 'better-workspace'), { recursive: true })
  const stamp = new Date().toISOString()
  const tables = { workspaces: {}, environments: {} }
  const workspaceIds = ['ws-0', 'ws-1']
  for (const [index, id] of workspaceIds.entries()) {
    const path = join(home, id)
    await mkdir(path)
    const dates = { createdAt: stamp, updatedAt: stamp }
    tables.workspaces[id] = { title: index ? 'Other' : 'Test', defaultEnvironmentId: id, sessionIds: index ? [] : ['old-session'], ...dates }
    tables.environments[id] = { resources: [{ kind: 'dir', path }], ...dates }
  }
  const global = { initialized: true, workspaceIds, archivedSessionIds: ['old-session'], pinnedSessionIds: [] }
  const groups = {
    version: 1, revision: 2, workspaceGroups: {}, workspaceMembers: {},
    sessionGroups: {
      old: { name: 'ArchivedOnly', workspaceId: 'ws-0', order: 0, parentId: null },
      empty: { name: 'EmptyGroup', workspaceId: 'ws-0', order: 1, parentId: null },
    },
    sessionMembers: { 'old-session': { workspaceId: 'ws-0', groupId: 'old' } },
    migration: { legacyWorkspacesAt: stamp, legacySessions: {} },
  }
  await writeFile(join(storage, 'workspace.json'), JSON.stringify({ unit: { name: 'workspace', version: 3 }, global, tables }), { flag: 'wx' })
  await writeFile(join(storage, 'better-workspace', 'groups.json'), JSON.stringify(groups), { flag: 'wx' })
}

export async function checkDialogs(page, url, home) {
  const errors = []
  page.on('pageerror', error => errors.push(error))
  await page.addLocatorHandler(page.getByRole('dialog', { name: '开始使用' }), dialog =>
    dialog.getByRole('button', { name: '关闭', exact: true }).evaluate(button => button.click()))
  await page.addLocatorHandler(page.getByText('为新会话选择分组', { exact: true }), () =>
    page.getByRole('button', { name: '未分组', exact: true }).last().evaluate(button => button.click()))
  await page.addLocatorHandler(page.getByRole('dialog', { name: '预览版说明' }), dialog =>
    dialog.getByRole('button', { name: '继续' }).evaluate(button => button.click()))
  await page.goto(url)
  await page.locator('[data-bw-drop-key=newgroup]').click()
  const body = page.locator('.bw-modal-body:visible').last()
  const radios = body.getByRole('radio')
  const backgrounds = () => radios.evaluateAll(nodes => nodes.map(el => getComputedStyle(el).backgroundColor))
  await body.getByText('EmptyGroup', { exact: true }).waitFor()
  assert.deepEqual(await body.locator('.bw-gn-label').allTextContents(), ['Test', 'EmptyGroup', 'Other'])
  assert.equal(await body.locator('.bw-hint').count(), 0)
  assert.equal(await radios.first().getAttribute('aria-checked'), 'true')
  const initial = await backgrounds()
  assert.notEqual(initial[0], initial[1])
  await radios.last().click()
  await body.getByRole('radio', { name: '工作区分组', checked: true }).waitFor()
  await radios.evaluateAll(nodes => Promise.all(nodes.flatMap(n => n.getAnimations().map(a => a.finished))))
  assert.deepEqual(await backgrounds(), initial.reverse())
  await page.keyboard.press('Escape')
  const move = async id => {
    await page.locator('[data-row-key="workspace:' + id + '"]').click({ button: 'right' })
    await page.getByRole('menuitem', { name: /移动到分组/ }).click()
    await body.waitFor()
  }
  const confirm = page.getByRole('button', { name: '确定', exact: true }).last()
  await move('ws-0')
  assert.match(await body.innerText(), /暂无可选的顶层分组/)
  assert(await confirm.isDisabled())
  await body.locator('input').fill('A/B')
  await confirm.click()
  await body.waitFor({ state: 'hidden' })
  await move('ws-1')
  await body.getByRole('button', { name: 'A/B' }).click()
  await confirm.click()
  await body.waitFor({ state: 'hidden' })
  const state = JSON.parse(await readFile(join(home, 'storages', 'better-workspace', 'groups.json'), 'utf8'))
  const groups = Object.values(state.workspaceGroups)
  assert.deepEqual(groups.map(g => [g.name, g.parentId]), [['A/B', null]])
  for (const id of ['ws-0', 'ws-1']) assert.equal(state.workspaceMembers[id].groupId, groups[0].id)
  assert.deepEqual(errors, [])
}
