/**
 * dsh-better-workspace — host half (plain JavaScript, no build step).
 *
 * The feature lives in the client half (src/client.js): the hierarchy tree,
 * the add-workspace flow, and view state (persisted in the browser through the
 * dsh client store). This host half exists so the cordis plugin row has a
 * valid Node entry and so Config metadata is available to the Loader.
 */
import { registerTitleSource } from './title-source.js'
import { openGroupStore } from './group-store.js'
import { registerGroupApi } from './group-api.js'
import { openPresetStore } from './preset-store.js'
import { importLegacyWorkspacePresets, installWorkspacePresetInheritance, registerWorkspacePresetApi } from './workspace-presets.js'

export const name = 'dsh-better-workspace'

/**
 * The schemastery module, resolved LAZILY: it is a PEER, so a profile whose
 * node_modules does not hoist it — the desktop app's bundled runtime, or any
 * install that resolved the peers elsewhere — would otherwise fail the static
 * import at the top of this file. The Loader treats a failed plugin import as
 * a non-fatal skip (ctx.logger.error + no fiber), so the row silently never
 * mounted: no host half, no dsh.client scan, no client bundle in the boot
 * graph, and the official sidebar quietly took the seat — the same
 * all-green-log failure class as issue #9. Deferring the import hides the
 * schema where the module is absent instead of killing the row. Null when
 * unresolvable.
 */
let Schema = null
try {
  Schema = (await import('@deepseek-ai/schemastery')).default
} catch (error) {
  Schema = null
  console.warn(
    '[dsh-better-workspace] @deepseek-ai/schemastery is not resolvable here; the row Config surface is absent'
    + ' (the browser features do not depend on it): ' + (error && error.message || String(error)),
  )
}

/**
 * Row Config = the settings surface on both supported host lines (>= 0.2.2-rc.1:
 * 0.2.2-rc.x desktop and 0.3.0-rc.1 web). Values persist in
 * this profile's plugin patch; the shared-settings-home era is gone. Every
 * field is volatile so the settings card can live-edit it without a remount.
 * Absent when schemastery is unresolvable (cordis then passes the row config
 * through unvalidated; the browser half reads every value with its own
 * fallbacks either way).
 */
export const Config = Schema === null
  ? undefined
  : Schema.object({
    statusPulse: Schema.boolean().default(false).volatile(),
    styling: Schema.dict(Schema.any()).default({}).volatile(),
    appearance: Schema.dict(Schema.any()).default({}).volatile(),
  })

export const inject = ['sessionProjections']

export async function apply(ctx) {
  const log = ctx && ctx.logger && typeof ctx.logger.info === 'function'
    ? (msg) => ctx.logger.info(msg)
    : (msg) => console.log(msg)
  const warn = ctx && ctx.logger && typeof ctx.logger.warn === 'function'
    ? (msg) => ctx.logger.warn(msg)
    : (msg) => console.warn(msg)
  const registered = await registerTitleSource(ctx, log)

  // Workspace preset overrides are runtime state, not configuration: one
  // plugin-owned document under $DSH_HOME/storages/better-workspace/. The
  // browser edits it through authenticated POST routes; the host applies the
  // resulting hierarchy when it creates a session.
  let presetStore = null
  try {
    presetStore = await openPresetStore({ warn })
  } catch (error) {
    warn('[dsh-better-workspace] workspace preset store unavailable: ' + (error && error.message || String(error)))
  }
  // One-shot upgrade path: the old per-workspace default lived only in the
  // resident blank Session. Recover it into explicit overrides BEFORE the
  // first create can read the store; create itself awaits this readiness.
  const legacyReady = presetStore === null
    ? Promise.resolve()
    : importLegacyWorkspacePresets(ctx, presetStore, { warn, log })
  const inheritance = presetStore === null
    ? false
    : installWorkspacePresetInheritance(ctx, {
      warn,
      getOverrides: () => presetStore.map(),
      whenReady: () => legacyReady,
    })
  const presetApi = presetStore === null
    ? false
    : registerWorkspacePresetApi(ctx, presetStore, { warn })

  // Explicit groups are application state too, but unlike presets the host
  // never acts on them: the browser reads and writes the whole tree. One
  // document under $DSH_HOME/storages/better-workspace/groups.json, edited
  // through three authenticated POST routes. An unreadable/unwritable store
  // degrades to "no explicit groups" (titles still render flat), never to a
  // half-applied mutation.
  let groupStore = null
  try {
    groupStore = await openGroupStore({ warn })
  } catch (error) {
    warn('[dsh-better-workspace] group store unavailable: ' + (error && error.message || String(error)))
  }
  const groupApi = groupStore === null ? false : registerGroupApi(ctx, groupStore, { warn })
  log('[dsh-better-workspace] host half loaded; UI runs in the browser (client half)'
    + (registered ? '; session title provenance projection registered' : '; title provenance unavailable')
    + (inheritance ? '; workspace preset inheritance armed' : '; workspace preset inheritance unavailable')
    + (presetApi ? '; preset store API registered' : '; preset store API unavailable')
    + (groupApi ? '; group store API registered' : '; group store API unavailable'))
}
