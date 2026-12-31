// Workspace environments and directory affordances of the installed host.
// Pure helpers run against plain snapshots; the directory adoption guard is
// sliced from the shipped browser body so one interaction cannot overlap.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const client = read('src/client.js')
const styles = read('src/client.styles.js')

const loadDirectoryHelpers = () => {
  const start = client.indexOf('    const workspaceFoldersOf =')
  const end = client.indexOf('    /** A host-owned dictionary key', start)
  assert.ok(start !== -1 && end > start, 'directory helper anchors')
  return new Function(client.slice(start, end) + '\nreturn { workspaceFoldersOf, workspaceMainFolderOf, pickerFuzzyMatch, pickerMatches }')()
}

const waitForHostCall = () => new Promise((resolve) => setImmediate(resolve))

const loadInstallationDirectoryHelpers = () => {
  const start = client.indexOf('    const installationDirectoryRefusalOf =')
  const end = client.indexOf('    const basename =', start)
  assert.ok(start !== -1 && end > start, 'installation-directory helper anchors')
  return new Function(client.slice(start, end) + '\nreturn { installationDirectoryRefusalOf, workspaceCreateRequest }')()
}
const installationHelpers = loadInstallationDirectoryHelpers()

const loadAdoption = () => {
  const start = client.indexOf('      const adoptDirectory = (path) => {')
  const end = client.indexOf('      // v0.16.0: the sidebar add affordance', start)
  assert.ok(start !== -1 && end > start, 'adoption anchors')
  const body = client.slice(start, end) + '\nreturn { adoptDirectory, adoptHeaderWorkspace }'
  return (bindings) => new Function(...Object.keys(bindings), body)(...Object.values(bindings))
}

test('workspaceFoldersOf reads the default environment resources in order', () => {
  const h = loadDirectoryHelpers()
  const environments = [
    { environmentId: 'env-other', resources: [{ kind: 'dir', path: '/other/only' }] },
    { environmentId: 'env-alpha', resources: [
      { kind: 'dir', path: '/projects/alpha' },
      { kind: 'file', path: '/projects/alpha/README.md' },
      { kind: 'dir', path: '/projects/alpha-extra' },
      { kind: 'dir', path: '/projects/alpha' },
      { kind: 'dir', path: '' }, null,
    ] },
  ]
  const workspace = { workspaceId: 'ws-alpha', defaultEnvironmentId: 'env-alpha', path: '/wire/main-only' }
  assert.deepEqual(h.workspaceFoldersOf(environments, workspace), ['/projects/alpha', '/projects/alpha-extra'])
  assert.equal(h.workspaceMainFolderOf(environments, workspace), '/projects/alpha')
  assert.equal(h.workspaceMainFolderOf(environments, { ...workspace, defaultEnvironmentId: 'env-other' }), '/other/only',
    'the environment id selects the directory set, not the workspace order')
  assert.equal(h.workspaceMainFolderOf(environments, { ...workspace, defaultEnvironmentId: 'missing' }), '/wire/main-only')
})

test('workspaceFoldersOf falls back to the wire main path for hosts without environment snapshots', () => {
  const h = loadDirectoryHelpers()
  const workspace = { defaultEnvironmentId: 'env-alpha', path: '/projects/main' }
  assert.deepEqual(h.workspaceFoldersOf(undefined, workspace), ['/projects/main'])
  assert.deepEqual(h.workspaceFoldersOf([], workspace), ['/projects/main'])
  assert.deepEqual(h.workspaceFoldersOf([{ environmentId: 'env-alpha', resources: [{ kind: 'host', path: '/projects/remote' }] }], workspace), ['/projects/main'])
  assert.deepEqual(h.workspaceFoldersOf([], { cwd: '/projects/legacy' }), ['/projects/legacy'])
  assert.deepEqual(h.workspaceFoldersOf([], { path: '', cwd: '/projects/legacy' }), ['/projects/legacy'])
  assert.deepEqual(h.workspaceFoldersOf([], null), [])
  assert.equal(h.workspaceMainFolderOf([], undefined), '')
})

test('workspace picker matches the title fuzzily and every directory of the bound environment literally', () => {
  const h = loadDirectoryHelpers()
  const environments = [
    { environmentId: 'env-alpha', resources: [{ kind: 'dir', path: '/projects/Alpha' }, { kind: 'dir', path: '/projects/Notes Extra' }] },
    { environmentId: 'env-beta', resources: [{ kind: 'dir', path: '/projects/beta-unbound-dir' }] },
  ]
  const workspace = { title: 'Better Workspace', defaultEnvironmentId: 'env-alpha', path: '/projects/Alpha' }
  assert.equal(h.pickerMatches('', workspace, environments), true, 'empty query matches every row')
  assert.equal(h.pickerMatches('bw', workspace, environments), true, 'fuzzy subsequence on the title')
  assert.equal(h.pickerMatches('notes extra', workspace, environments), true, 'substring of an extra directory')
  assert.equal(h.pickerMatches('PROJECTS/ALPHA', workspace, environments), true, 'directory matching ignores case')
  assert.equal(h.pickerMatches('beta-unbound', workspace, environments), false, 'an unbound environment never matches')
  assert.equal(h.pickerMatches('nowhere', workspace, environments), false)
  assert.equal(h.pickerMatches('anything', null, environments), false)
})

test('header directory adoption shares the single interaction guard and reports busy until settled', async () => {
  const bind = loadAdoption()
  const events = []
  const busyMarks = []
  let releaseCreate
  let attempts = 0
  let opened = []
  const failures = []
  const make = (overrides = {}) => bind({
    ...installationHelpers,
    flowAvailable: true,
    directoryAdoptionRef: { current: false },
    addFlowActiveRef: { current: false },
    dialog: null,
    installPromptRef: { current: null },
    reopenAfterAdoptRef: { current: false },
    setInstallPrompt: () => {},
    startAddFlowRef: { current: null },
    setFlowBusy: (value) => events.push('busy:' + value),
    reportDirectoryBusy: (value) => busyMarks.push(value),
    createWorkspace: (input) => { attempts += 1; return new Promise((resolve) => { releaseCreate = () => resolve(input.path === '/refused' ? undefined : { workspaceId: 'ws-' + input.path }) }) },
    startSession: (id) => opened.push(id),
    fail: (message) => failures.push(message),
    messageOf: (reason) => reason instanceof Error ? reason.message : String(reason),
    ...overrides,
  })

  const denied = make({ flowAvailable: false })
  assert.equal(await denied.adoptHeaderWorkspace('/projects/new'), false)
  assert.equal(attempts, 0, 'a hidden or unavailable flow does not create')
  const invalid = make()
  assert.equal(await invalid.adoptHeaderWorkspace(''), false)
  assert.equal(await invalid.adoptHeaderWorkspace(undefined), false)
  assert.equal(attempts, 0, 'only a non-empty directory string can be adopted')

  const h = make()
  const first = h.adoptHeaderWorkspace('/projects/new')
  assert.equal(await h.adoptHeaderWorkspace('/projects/second'), false, 'a second request while busy is refused before creating')
  assert.deepEqual(busyMarks, [true], 'the host sees busy immediately')
  releaseCreate()
  assert.equal(await first, true)
  assert.equal(attempts, 1)
  assert.deepEqual(opened, ['ws-/projects/new'])
  assert.deepEqual(busyMarks, [true, false])
  assert.deepEqual(events, ['busy:true', 'busy:false'])

  // The region's own add flow and header actions share the same lock.
  const shared = make()
  const picking = shared.adoptDirectory('/projects/pick')
  assert.equal(await shared.adoptHeaderWorkspace('/projects/header'), false)
  releaseCreate()
  assert.equal(await picking, true)
  const next = shared.adoptHeaderWorkspace('/projects/header')
  await waitForHostCall()
  releaseCreate()
  assert.equal(await next, true)
  assert.deepEqual(opened.slice(-2), ['ws-/projects/pick', 'ws-/projects/header'])

  const decline = make()
  const refused = decline.adoptHeaderWorkspace('/refused')
  await waitForHostCall()
  releaseCreate()
  assert.equal(await refused, false, 'a host that returns no workspace is a refusal, not success')
  assert.deepEqual(opened, ['ws-/projects/new', 'ws-/projects/pick', 'ws-/projects/header'])
  const retried = decline.adoptHeaderWorkspace('/projects/retry')
  await waitForHostCall()
  releaseCreate()
  assert.equal(await retried, true, 'the guard clears after a refusal')
})

test('header directory adoption turns an exception into a false refusal and releases busy', async () => {
  const bind = loadAdoption()
  const failures = []
  const busyMarks = []
  const opened = []
  const events = []
  let reject = () => { throw new Error('must be replaced') }
  let release = () => reject()
  const make = bind({
    ...installationHelpers,
    flowAvailable: true,
    directoryAdoptionRef: { current: false },
    addFlowActiveRef: { current: false },
    dialog: null,
    installPromptRef: { current: null },
    reopenAfterAdoptRef: { current: false },
    setInstallPrompt: () => {},
    startAddFlowRef: { current: null },
    setFlowBusy: (value) => events.push(value),
    reportDirectoryBusy: (value) => busyMarks.push(value),
    createWorkspace: () => new Promise((resolve, rejectCreate) => { reject = rejectCreate; release = () => rejectCreate(new Error('cannot add')) }),
    startSession: (id) => opened.push(id),
    fail: (message) => failures.push(message),
    messageOf: (reason) => reason instanceof Error ? reason.message : String(reason),
  })
  const pending = make.adoptHeaderWorkspace('/projects/new')
  await waitForHostCall()
  release()
  assert.equal(await pending, false)
  assert.deepEqual(failures, ['cannot add'])
  assert.deepEqual(opened, [])
  assert.deepEqual(busyMarks, [true, false])
  assert.deepEqual(events, [true, false])
  const retried = make.adoptHeaderWorkspace('/projects/retry')
  await waitForHostCall()
  release()
  assert.equal(await retried, false, 'a failed adopt releases the guard and reports its failure')
  assert.deepEqual(failures, ['cannot add', 'cannot add'])
})

test('sidebar header action and multi-directory presentation stay wired to the installed host faces', () => {
  assert.match(client, /'data-slot': 'sidebar\.workspaces\.header\.action'/)
  assert.ok(client.includes('headerActionSeats.length > 0') && client.includes('inert: searchExpanded'))
  assert.match(client, /addWorkspace: adoptHeaderWorkspace/)
  assert.match(client, /'--bw-header-action-count': String\(Math\.max\(headerActionSeats\.length, Number\(headerActionCount\) \|\| 0\)\)/)
  assert.match(client, /const environmentFace = workspaces && workspaces\.environments\s+&& typeof workspaces\.environments\.getSnapshot === 'function'\s+&& typeof workspaces\.environments\.subscribe === 'function'/) 
  assert.match(client, /environmentFaceOf: \(\) => environmentFace/)
  assert.match(client, /workspaceFoldersOf\(environmentRows, workspace\)/)
  assert.match(client, /\.\.\.folders\.map\(\(path, index\) => E\('div'/) 
  assert.match(client, /'data-bw-folder-role': index === 0 \? 'main' : 'extra'/)
  assert.match(client, /className: 'bw-pick-detail'/)
  assert.match(styles, /\.bw-pick-detail\{font-size:11px;line-height:15px;/)
  assert.match(styles, /\.bw-header-actions{flex:none;display:none;/)
})
test('installation-directory refusals are recognised by error name and code', () => {
  const h = loadInstallationDirectoryHelpers()
  const refusal = (name, code, details) => Object.assign(new Error('workspace create failed'), {
    name,
    rpcError: { code, message: 'refused', ...(details === undefined ? {} : { details }) },
  })
  assert.equal(h.installationDirectoryRefusalOf(refusal('WorkspaceCreateError', 'workspace/installation-directory', { path: '/dsh/app' })), '/dsh/app')
  assert.equal(h.installationDirectoryRefusalOf(refusal('WorkspaceCreateError', 'workspace/installation-directory')), '')
  assert.equal(h.installationDirectoryRefusalOf(refusal('WorkspaceCreateError', 'workspace/invalid-path', { path: '/dsh/app' })), null)
  assert.equal(h.installationDirectoryRefusalOf(refusal('WorkspaceCommandError', 'workspace/installation-directory', { path: '/dsh/app' })), null)
  assert.equal(h.installationDirectoryRefusalOf(new Error('other failure')), null)
  assert.equal(h.installationDirectoryRefusalOf(null), null)
  assert.deepEqual(h.workspaceCreateRequest('/projects/a', false), { path: '/projects/a' })
  assert.deepEqual(h.workspaceCreateRequest('/projects/a', true), { path: '/projects/a', acceptInstallationDirectory: true })
})

test('sidebar adoption asks before retrying a folder inside the installation directory', async () => {
  const bind = loadAdoption()
  const make = (overrides = {}) => {
    const calls = []
    const prompts = []
    const opened = []
    const failures = []
    const busy = []
    const reopened = []
    const refs = { reopenAfterAdoptRef: { current: false } }
    const makeRefusal = () => Object.assign(new Error('workspace create failed'), {
      name: 'WorkspaceCreateError',
      rpcError: { code: 'workspace/installation-directory', message: 'inside', details: { path: '/dsh/app' } },
    })
    const host = bind({
      ...installationHelpers,
      flowAvailable: true,
      directoryAdoptionRef: { current: false },
      addFlowActiveRef: { current: false },
      dialog: null,
      installPromptRef: { current: null },
      ...refs,
      setInstallPrompt: (prompt) => { prompts.push(prompt) },
      startAddFlowRef: { current: () => { reopened.push(Date.now()) } },
      setFlowBusy: (value) => { busy.push(value) },
      reportDirectoryBusy: () => {},
      createWorkspace: (input) => {
        calls.push(input)
        if (input.acceptInstallationDirectory === true) return Promise.resolve({ workspaceId: 'ws-inside' })
        return Promise.reject(makeRefusal())
      },
      startSession: (id) => { opened.push(id) },
      fail: (message) => { failures.push(message) },
      messageOf: (reason) => (reason instanceof Error ? reason.message : String(reason)),
      ...overrides,
    })
    return { host, calls, prompts, opened, failures, busy, reopened, refs }
  }

  const accepted = make()
  const pending = accepted.host.adoptDirectory('/dsh/app')
  await waitForHostCall()
  assert.deepEqual(accepted.calls, [{ path: '/dsh/app' }], 'the first request carries no acceptance')
  assert.equal(accepted.prompts.length, 1, 'the confirmation waits for the person')
  assert.equal(accepted.prompts[0].pickedInFlow, true)
  assert.deepEqual(accepted.opened, [])
  assert.deepEqual(accepted.busy, [true], 'the adoption stays busy while the dialog is open')
  assert.equal(await accepted.host.adoptHeaderWorkspace('/dsh/other'), false, 'the single-interaction guard remains held')
  accepted.prompts[0].resolve(true)
  assert.equal(await pending, true)
  assert.deepEqual(accepted.calls, [
    { path: '/dsh/app' },
    { path: '/dsh/app', acceptInstallationDirectory: true },
  ])
  assert.deepEqual(accepted.opened, ['ws-inside'])
  assert.deepEqual(accepted.failures, [])
  assert.deepEqual(accepted.busy, [true, false])

  const declined = make()
  const refused = declined.host.adoptDirectory('/dsh/app')
  await waitForHostCall()
  declined.prompts[0].resolve(false)
  assert.equal(await refused, false)
  assert.equal(declined.calls.length, 1, 'declining never retries the create')
  assert.deepEqual(declined.opened, [])
  assert.deepEqual(declined.failures, [], 'declining is not an error')
  assert.deepEqual(declined.busy, [true, false])

  const rechoose = make()
  const rechoosing = rechoose.host.adoptDirectory('/dsh/app')
  await waitForHostCall()
  rechoose.refs.reopenAfterAdoptRef.current = true
  rechoose.prompts[0].resolve(false)
  assert.equal(await rechoosing, false)
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(rechoose.reopened.length, 1, 'choosing again reopens the directory flow once the guard is released')
})

test('header action adoption confirms an installation-directory folder before retrying', async () => {
  const bind = loadAdoption()
  const make = () => {
    const calls = []
    const prompts = []
    const opened = []
    const failures = []
    const busy = []
    const reported = []
    const host = bind({
      ...installationHelpers,
      flowAvailable: true,
      directoryAdoptionRef: { current: false },
      addFlowActiveRef: { current: false },
      dialog: null,
      installPromptRef: { current: null },
      reopenAfterAdoptRef: { current: false },
      setInstallPrompt: (prompt) => { prompts.push(prompt) },
      startAddFlowRef: { current: null },
      setFlowBusy: (value) => { busy.push(value) },
      reportDirectoryBusy: (value) => { reported.push(value) },
      createWorkspace: (input) => {
        calls.push(input)
        if (input.acceptInstallationDirectory === true) return Promise.resolve({ workspaceId: 'ws-header' })
        return Promise.reject(Object.assign(new Error('refused'), {
          name: 'WorkspaceCreateError',
          rpcError: { code: 'workspace/installation-directory', message: 'inside', details: { path: input.path } },
        }))
      },
      startSession: (id) => { opened.push(id) },
      fail: (message) => { failures.push(message) },
      messageOf: (reason) => (reason instanceof Error ? reason.message : String(reason)),
    })
    return { host, calls, prompts, opened, failures, busy, reported }
  }

  const accepted = make()
  const pending = accepted.host.adoptHeaderWorkspace('/dsh/app')
  await waitForHostCall()
  assert.equal(accepted.prompts.length, 1)
  assert.equal(accepted.prompts[0].pickedInFlow, false, 'the header action offers Cancel instead of reopening a flow')
  assert.deepEqual(accepted.reported, [true], 'the host stays busy while the person answers')
  accepted.prompts[0].resolve(true)
  assert.equal(await pending, true)
  assert.deepEqual(accepted.calls, [
    { path: '/dsh/app' },
    { path: '/dsh/app', acceptInstallationDirectory: true },
  ])
  assert.deepEqual(accepted.opened, ['ws-header'])
  assert.deepEqual(accepted.busy, [true, false])
  assert.deepEqual(accepted.reported, [true, false])
  assert.deepEqual(accepted.failures, [])

  const declined = make()
  const refusal = declined.host.adoptHeaderWorkspace('/dsh/app')
  await waitForHostCall()
  declined.prompts[0].resolve(false)
  assert.equal(await refusal, false)
  assert.equal(declined.calls.length, 1)
  assert.deepEqual(declined.opened, [])
  assert.deepEqual(declined.failures, [], 'declining the location settles false without an error dialog')
  assert.deepEqual(declined.reported, [true, false])
  const retried = declined.host.adoptHeaderWorkspace('/elsewhere')
  await waitForHostCall()
  assert.equal(declined.prompts.length, 2, 'a declined adoption releases the single-interaction guard')
  declined.prompts[1].resolve(false)
  assert.equal(await retried, false)
})

test('installation-directory confirmation is wired into every adoption path', () => {
  assert.match(client, /function InstallationDirectoryDialog\(/)
  assert.match(client, /'data-bw-installation-directory': ''/)
  const heroStart = client.indexOf('function HeroWorkspacePicker')
  const heroEnd = client.indexOf('/* ============================= browser', heroStart)
  assert.ok(heroStart !== -1 && heroEnd > heroStart)
  const hero = client.slice(heroStart, heroEnd)
  assert.match(hero, /installationDirectoryRefusalOf\(reason\) !== null/)
  assert.match(hero, /createWorkspace\(workspaceCreateRequest\(path, accepted === true\)\)/)
  assert.match(hero, /E\(InstallationDirectoryDialog/)
  const sidebarStart = client.indexOf('const adoptDirectory = (path) => {')
  const sidebar = client.slice(sidebarStart, client.indexOf('// v0.16.0: the sidebar add affordance', sidebarStart))
  assert.match(sidebar, /createWorkspace\(workspaceCreateRequest\(path, accepted\)\)/)
  assert.match(sidebar, /createWorkspace\(workspaceCreateRequest\(directory, accepted\)\)/)
  assert.equal((sidebar.match(/installationDirectoryRefusalOf\(reason\) !== null/g) || []).length, 2)
  const dialogStart = client.indexOf('function InstallationDirectoryDialog(')
  const dialog = client.slice(dialogStart, client.indexOf('\n    /**', dialogStart))
  assert.match(dialog, /ui\.Modal/)
  assert.match(dialog, /variant: 'outline'/)
  assert.match(dialog, /'installationDirectory\.title'/)
  assert.match(dialog, /'installationDirectory\.body'/)
  assert.match(dialog, /'installationDirectory\.proceed'/)
  assert.match(dialog, /'installationDirectory\.chooseAgain'/)
  const locales = read('src/client.locales.js')
  for (const key of ['installationDirectory.title', 'installationDirectory.body', 'installationDirectory.proceed', 'installationDirectory.chooseAgain']) {
    assert.equal((locales.match(new RegExp("'" + key.replace('.', '\\.') + "'", 'g')) || []).length, 21, key + ' exists in all 21 dictionaries')
  }
})
