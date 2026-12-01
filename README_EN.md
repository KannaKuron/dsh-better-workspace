# dsh-better-workspace

[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[简体中文](README.md) | English

> A **two-layer** sidebar workspace list — a **disk layer** nests workspaces by their directory paths (the official workspace-tree semantics: a workspace inside another workspace's directory nests under it), and an **explicit group layer** lets you create groups, drag rows in, rename, nest, reorder and delete them. Group records live in the host, not in titles: a `/` in a workspace title is just text. The two layers combine orthogonally.

```
disk layer (paths, automatic)         explicit groups (host records)
~/projects/                           web/
|- web/        <- workspace (dir)     |- frontend  <- workspace "web/frontend", assigned
|  `- api/     <- nested workspace    `- backend   <- workspace "web/backend", assigned
`- docs/       <- sibling workspace
```

## Features & preview

<table>
<tr>
<td align="center" width="58%"><img src="docs/screenshots/1-workspace-tree.png" alt="Hierarchical workspace tree"/></td>
<td valign="top"><b>Hierarchical tree</b><br/>Disk nesting is automatic; groups are explicit records you create, drag rows into, rename without touching titles, nest, reorder or delete. Because records live in the host (`groups.json`), every window sees the same structure, and a title may contain `/` freely without creating a folder.
</tr>
</table>

### Add workspace: the official directory flow

"Add workspace" runs the **official DSH picking flow** (since v0.12.0): a loopback-only webserver bind with a display session opens the host's **native OS chooser**; an all-interfaces/LAN bind, an SSH launch, or a headless host switches to the official **in-app directory browser** (Miller columns, root-anchored breadcrumbs, editable path, inline new-folder row, hidden-file toggle) — the exact scenario this plugin's hand-rolled browser polished until the official one landed. Picking a directory creates the workspace and starts a new session in it, exactly like the shipped browser; the conversation empty-state picker drives that same official flow from this plugin's tree popover (v0.22.0).

Grouping is explicit: create a group from the section header, drag workspaces onto it, or use **Move to group…**. Renaming a workspace never changes its group; renaming a group never rewrites member titles.

### Groups: first-class records

**Groups are records, not a side effect of titles.** Create one, drag rows in, or pick “Move to group…”; rename it without touching member titles, reorder it among siblings, nest it, or delete it — deletion lifts its subgroups and members one level and never deletes a session or workspace. Records and memberships live in `$DSH_HOME/storages/better-workspace/groups.json` behind authenticated `/api/better-workspace/groups/{snapshot,mutate,migrate}` routes. Each `mutate` runs create / rename / move / delete / assign / reorder in one transaction: any failure writes nothing. The official workspace registry (membership, order, sessionIds) stays the sole source of truth for workspace and session ownership; the plugin only overlays group ids and display state. A `/` in a title is plain text.

### Session groups use the same explicit records

**Session groups are explicit records scoped to one workspace.** They render in a secondary color with no folder icon, so they read differently from workspace groups. Session-group rows drag like workspace groups: outer bands sort siblings, the middle band nests, dropping on the workspace row or empty tree space lifts one level. Select several sessions and drag one to carry the whole batch into a group; **Move to group…** writes the same membership. An empty group is a real record — it appears immediately and survives until deleted. No title is ever parsed or rewritten.

**No title regression after a restart**: the cold list right after a DSH restart only carries titles for sessions that hit the persisted projection cache — fork-born and never-checkpointed sessions temporarily fall back to the workspace *basename*, even though the real title still lives in the session log. This plugin remembers each session's **last real wire title** in the browser (a debounced local cache: real changes coalesce into one write) and renders from memory during that window, so rows keep their real labels; the moment a session opens, the official data takes over and self-heals.

**Settings and appearance**: appearance, the default appearance, and toggles persist for the current DSH profile; explicit group records also live host-side, while collapse state and the local session order stay per-browser.

<table>
<tr>
<td align="center" width="58%"><img src="docs/screenshots/3-appearance-dialog.png" alt="Appearance dialog with live preview"/></td>
<td valign="top"><b>Appearance customization</b><br/>Right-click any row (workspace folder / workspace / session / session group) → Customize: color (swatches + picker + RGB), glow strength (0–14 slider, text only), font weight, font shadow, a <b>text outline</b> (toggle + 0.5–4px width, <b>off by default on fresh installs</b> — on a clean theme the rim reads as embossed noise, so turn it on when a background image needs it; its color is gray by default, with black / white / any-color picker and an Auto mode that derives the contrasting pole from the row's font color — light text gets a black rim, dark text a white one — following the theme or a background plugin's light/dark switch. Upgraded installs keep the outline they had), an icon grid (69 icons from the dsh primitives family or any emoji, split into Default / Emoji tabs; workspace &amp; folder rows only), with a live preview at the bottom. Reset returns to default in one click.</td>
</tr>
<tr>
<td align="center" width="58%"><img src="docs/screenshots/2-customized-tree.png" alt="Custom appearance result"/></td>
<td valign="top"><b>Applied immediately</b><br/>Color, text glow, font weight, shadow and icon apply per row and persist, together with expansion state, via the dsh client store in the current browser.</td>
</tr>
</table>

<table>
<tr>
<td align="center" width="58%"><img src="docs/screenshots/5-context-menu.png" alt="Context menu"/></td>
<td valign="top"><b>Context menu everywhere</b><br/>Actions live in the right-click menu: workspace rows — rename / show in folder / delete workspace / <b>filter sessions</b> (archived visibility, since v0.40.0) / customize; folder rows — rename group (changes only the group name) / delete group (subgroups and members move up) / customize; session rows — rename / fork / archive / customize; session-group rows — rename group / delete group / customize; session rows also get <b>Copy Session ID</b> (v0.30.0, mirroring dsh 0.2.1-alpha.5's fifth official menu entry — the clipboard write rides the host primitive, with a notice either way). The workspace default preset now inherits down the disk hierarchy: an outer workspace's preset flows to inner workspaces until one of them overrides it, and the same dropdown can reset an inner workspace to “inherit from parent”.<br/><b>Since v0.38.0 the shared host context menu owns session/workspace rows</b>: official entries and this plugin's extras (move to group / move out / customize / default preset, after a separator) share one popup, and future official entries appear automatically; group rows keep the plugin menu.<br/><b>Since v0.40.0 workspace rows add a “Filter sessions” submenu</b>: Follow global (default) / Hide archived / All conversations (show archived) / Archived only. The pick changes only that workspace, never the global filter, and every other workspace stays as it is.<br/><b>Since v0.40.2 the official workspace “Rename / Delete workspace” requests are consumed by this plugin's local dialogs</b>: once the custom sidebar shadows the shipped browser, the official dialogs never mount, so those menu items used to do nothing; confirm, cancel and failure all settle the request.<br/><b>Since v0.44.0 session rows add “Select session / Deselect”</b> (issue #29): once a selection is open a checkbox appears at the row start, clicking the row body toggles membership instead of opening it, and a batch bar appears at the top — “N sessions selected / Move to group… / Clear selection”. The batch commits through the same group dialog (an empty name unstacks the whole batch), and dragging any selected row carries the whole bag into the target group.</td>
</tr>
</table>

<table>
<tr>
<td align="center" width="58%"><img src="docs/screenshots/4-settings-card.png" alt="Settings card"/></td>
<td valign="top"><b>Settings card</b><br/>Settings → Plugins → Configuration adds a “Better Workspaces” card (official accordion style) with a <b>status breathing light</b> toggle (status dots hidden by collapse bubble outward as breathing glows; on by default); a <b>default appearance</b> section configures color / glow / weight / shadow / outline toggle / outline width once for every row that was never customized (the outline ships off on fresh installs, the rest matches “no customization”); a <b>Hide older sessions</b> window (off / 3 / 7 / 14 / 30 days, a pure view filter) is right below. Settings persist for the current DSH profile; expansion state and styling additionally persist via the dsh client store in the browser.</td>
</tr>
</table>

### More highlights

- **Folder-style collapse**: clicking a workspace row collapses/expands all of its sessions (the row keeps a session counter when collapsed); session groups collapse too; search force-expands everything.
- **Workspace default preset inherits down the disk hierarchy (v0.45.0, PR #32)**: set it once on an outer workspace and inner workspaces follow; an inner workspace can override it, and picking “Inherit from parent” in the dropdown removes that override. Overrides live in the plugin's own store (`$DSH_HOME/storages/better-workspace/presets.json`) behind authenticated `/api/better-workspace/presets/{list,set}` routes, never in host Config. The old default only existed on the workspace's standing blank session, so the first start after upgrading imports it once and writes a marker — existing explicit overrides are never replaced, a user's later clear is not re-imported, and a value equal to the global default is treated as inheritance rather than frozen into the workspace.
- **Hide older sessions (v0.41.0, PR #21)**: the settings card offers Off / 3 / 7 / 14 / 30 days. Sessions not updated within the window are hidden from the view only — nothing is archived and no session data is rewritten; choosing Off restores them immediately. The current session, pinned sessions, running / waiting / just-completed sessions, sessions with subagents, and blank placeholders always stay visible, and a search shows everything. Workspace counts, the flat list and the Ungrouped bucket follow the same window.
- **Dragging IS structure (v0.47.0)**: drag a workspace row above/below another to reorder it (writes back the host registry order) and follow that row into its group; drop it on a group row's middle band to assign it to that group without touching its title, or on an outer band to enter that group's level and take the anchor position. **Workspace-group rows drag the same way (three bands)**: outer bands reorder siblings, the middle band nests it inside the target group, dropping on another level's group/workspace edge lifts the whole group there, and dropping onto itself or a descendant is refused. **Groups and bare workspaces no longer interleave**: within a level groups always come first and direct workspaces follow; `reorderGroups` persists group order while the official registry keeps workspace order. **Container guard**: a workspace that contains other workspaces on disk cannot be dropped inside its own disk subtree. **Resting drop fallback**: when Chromium swallows a pointerup after roughly a second at rest as dragend, the last hovered target commits instead (Esc still cancels). **Session rows**: a same-group drop reorders, a drop on another group's row or a session-group's middle band assigns membership, and a drop on their own workspace row or any non-group space leaves the group; **Move out of group** appears only when the session really has a group. **Session-group rows** move as a whole (bands sort, middle nests, workspace row/empty space lifts). Dragging one of several selected sessions carries the whole batch. **Every drop writes group ids and membership only — never a title**; groups always precede bare workspaces, display order is the host manual order, and group order is the persisted sibling order. **The disk layer is a filesystem fact**: cross-disk drops are refused.
- **Native capabilities kept**: open/rename/fork/archive sessions, per-workspace new-session (the + button always expands the workspace first so the new session is immediately visible), current-session highlight, official status dots (blue running ring / amber pending / green done), **status breathing lights** (dots hidden by collapse bubble outward: workspace/folder rows breathe on their icon in the status color — amber pending / green done, custom-glow labels breathe along; running breathes blue only on the session row itself and never relays; off-able in settings), **active-schedule badge** (alarm clock icon for sessions with active Schedule records; since v0.23.0 it renders the occupant of the shipped `sidebar.session.row.leading` seat, so it is the same mark the official row would show), ungrouped-session fallback, UI copy in 21 languages following the DSH language preference (Simplified and Traditional Chinese included).
- **Auto color + icon for new items (v0.25.0, off by default)**: one switch in the plugin settings card. Turn it on and every newly created session gets a built-in color while every new workspace additionally gets an icon — for anyone who would rather not style rows one by one. Colors come from **13 fixed slots**, each shipping **two colors** — a darker one for the light theme, a lighter one for the dark theme — drawn with a shuffle bag plus a recent-draw window: nothing repeats inside a cycle, a refill never starts with the last three colors, and items added in a row look clearly different. **The readability claim is real**: every entry keeps contrast **≥ 4.5** on its own theme's background, i.e. WCAG **normal-text AA** (computed by script and asserted per color in the test suite, measured against conservative surfaces: a hovered row darker than pure white in the light theme, the brightest surface in the dark theme). A row stores the **slot id (`auto:3`), not a hex**, so **switching between light and dark repaints it with the matching sibling color** — nothing to reconfigure and no mismatch. **Only items created after you turn it on are touched**: rows you styled by hand (stored as hex) are never overwritten, turning it off does not undo assignments, and an item is never randomized twice. Icons come from the existing icon candidate set, filtered by what the host actually exports — and **workspaces only**: the session row's cell belongs to the official status dot and schedule mark, so it has no icon slot.
- **Emoji icons with tabs (v0.42.0, #24)**: the icon section of the appearance panel is split into **Default** and **Emoji** tabs. Default keeps the dsh-primitives candidates; Emoji offers 66 common glyphs plus a free-form field for any emoji (up to 24 UTF-16 units, plain text rejected), applied live to the preview. Values are stored as `emoji:<char>`, so they never collide with icon names, and survive reloads and theme switches. Icons still apply to workspace and workspace-folder rows only.
- **Coexists with session-provider icon plugins (v0.42.0, #23)**: three DOM contracts expected by `dsh-sidebar-session-provider-icon` are now preserved (session-row class token, title class order, and the `session:` row key), so its MutationObserver-injected provider badge appears before session titles. The other plugin needs no change, and the existing row layout is unaffected.
- **Official semantics and shortcuts wired up (v0.23.0, aligned with dsh 0.1.7-rc.2)**: ① the archived filter is the shipped three-way pick (**Hide archived** / **All conversations (show archived)** / **Archived only**); under "Archived only" a workspace without archived sessions disappears entirely, and an empty list offers "No archived sessions yet" + **View other sessions** as the way back. ② The shipped shortcuts **⌥⌘K search / ⌥⌘O add workspace / ⌥⌘N new session** (⌘K / ⌘O / ⌘N on desktop) really work in this plugin's own sidebar — the search key opens and focuses this sidebar's filter field, the add key runs the very same official directory flow (native chooser on a native host, the in-app pointer on a browse host), and the buttons show the host's current keybindings. ③ A first-use workspace reads as the localized "Default workspace" instead of the on-disk directory name. ④ **Since v0.40.0 a workspace's right-click “Filter sessions” submenu can override those three states per workspace** (Follow global / Hide archived / All conversations / Archived only): the default follows the global filter, the override touches only that workspace (neither the global pick nor other workspaces move), and a workspace that chose “Archived only” while holding no archived sessions keeps its empty row so the same menu can switch it back.
- **Titles are labels (v0.47.0)**: a `/` is ordinary text. Creating, renaming, dragging or moving groups never parses or rewrites a title, and **automatic titles can be grouped freely** — membership changes only through explicit actions. Structures built by older versions from title levels and empty-group declarations are **migrated once** into group records (see “User-data migration”); the migration only takes sessions whose host provenance is `user` and that are not blank. The `betterWorkspace/titleSource` projection therefore has one remaining job: deciding what the legacy migration may import.
- **The New Session workspace picker IS the sidebar tree (v0.22.0)**: the empty-state “Workspace” chip used to open the shipped one-level list of flat titles (no disk nesting at all). This plugin shadows that seat (lowest priority renders) and draws the **same** tree the sidebar draws — disk nesting, the tri-state explicit group layer — all from the one view store, so changing a view option on the sidebar moves this popover immediately. The current workspace carries a check, group rows fold (picker-local, fully expanded by default), and the pinned “Add workspace” action still renders the **shipped directory-picking occupant** (native chooser / official in-app browser) instead of a copy.

## Install

```bash
dsh plugin --profile web add dsh-better-workspace
```

Plain JavaScript, zero build, zero npm dependencies (dsh client baseline modules only). Restart DSH after installing.

## How it works

The sidebar browsing region is the public `sidebar.workspaces` slot; this plugin registers the same slot with a lower priority and replaces the shipped browser with the tree. All data flows through the slot’s standard snapshot hooks and injected host actions. The one exception is **renaming a closed session without opening its history**: rc.1 only exposes `sessions.binding` / `sessions.using` (`using` opens history), so the fast path still reads `sessions.manager`. The code marks it **PRIVATE BRIDGE**; remove it as soon as the host makes that path public.

The add flow is entirely official. This plugin **does not declare** either directory-flow child hole (child-hole declaration is exclusive, and the entry that shadows the seat cannot receive `renderSlot` authorization). The sidebar probes the backend: `native` calls the official `pickDirectory()`; `browse` reads the official occupant from the slot ledger (component plus its own inject face), supplies the owner callback contract (open / busy / onPicked / onCancel / onError), and renders it directly. The conversation empty-state picker uses the same reading. The official composed occupant (native chooser / in-app browser) owns the whole picking interaction; this plugin, as the owner, just creates the workspace and starts a session after the pick. Requires dsh >= 0.2.3-alpha.3.

Groups and memberships do not live in the browser: the host keeps them in `$DSH_HOME/storages/better-workspace/groups.json` and exposes authenticated `/api/better-workspace/groups/{snapshot,mutate,migrate}` routes. `mutate` applies create / rename / move / delete / assign / reorder atomically; the official workspace registry remains the only source of truth for workspace and session ownership, and the plugin never rewrites it. Legacy title levels, declared empty groups, group order and old appearance keys are migrated once behind a marker.

View state (folder collapse, session expansion), custom styling and plugin settings persist browser-side via the dsh client store (`dsh.betterWorkspace.view.v1`).

Workspace default-preset overrides live in the plugin's own store (`$DSH_HOME/storages/better-workspace/presets.json`). Both host and client compute the parent chain from the same normalized path (case-insensitive for Windows drive/UNC paths, case-sensitive on POSIX), and the browser reads and writes it through the authenticated routes; the host fills the effective preset in `sessionController.create` only when the request carries no `agentPreset`. The one-shot first-start migration reads the blank session's `agentPreset` projection (writing a default only appends `agent-preset/selected`, so the header keeps the creation preset; a missing projection falls back to the header); an unavailable workspace/service defers it to the next start instead of marking the legacy default as already imported.

## Relationship to dsh-better-sidebar

Same `dsh-better-*` family, zero overlap: [dsh-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) is the VSCode-like panel on the right; this plugin only takes over the left workspace list. They can be installed together.

## Version compatibility

- **Runtime floor: dsh >= 0.2.3-alpha.3, Node.js >= 24.9.0.** Since v0.46.0 this plugin maintains only the 0.2.3-alpha.3 host generation; it keeps no probes or fallbacks for older dsh releases.
- **0.2.3-alpha.3 contract**: the global standard hooks include `useSessionStatus` / `useSessionAccess` plus `useTheme` / `useMediaQuery` / `useMobile` / `useDocumentPortal` / `useDocumentViewport` / `useResource` (the in-row reproduction forwards every hook the host actually offers). Session/workspace rows use the shipped `contextMenus`; session rows render the shipped `sidebar.session.row.trailing` and `sidebar.session.row.leading` seats (leading is a **list** seat, so since v0.44.1 every occupant renders, including decorations registered without `inject`); settings register only the official `plugins.bundle.config` seat.
- **Session visibility (v0.46.0)**: alpha.3 adds `origin: 'side'`, which stays out of the sidebar list exactly like `subagent`. The current session still comes from `retainedBy.mainView`, but a side/subagent hit walks `parentId` up to the visible parent row (`seen` breaks malformed cycles), matching the shipped `ui-workspace` `currentRowSessionId`.
- **Popover positioning**: the shipped `Menu` uses `anchorRef` (element anchor) and `anchorPoint` (coordinate anchor); alpha.3 dropped the old `getAnchorRect` contract, so each popover sends only its own anchor. The `openWorkspaceMenu` / `openSessionMenu` injections removed from `ui-workspace` were never used here; the alpha.3 review found no other breaking changes.
- **Settings persistence**: the plugin Config exposes only three volatile fields — `statusPulse` / `styling` / `appearance`; other view preferences stay in the browser-local store and are never written to the host. Manual cross-device sync is gone with the shared `settings.yaml` era.
- **User-data migration**: old snapshots with `workspaceTitleSlash`, a missing `stroke` key, or retired icon names are still read with per-era defaults, so upgrading never changes existing grouping or appearance. Since v0.45.0 the workspace default preset stored on legacy blank sessions' `agentPreset` projection (falling back to the header when absent) is imported once (see “Workspace default preset inherits down the disk hierarchy” above). Since v0.47.0 legacy title levels, declared empty groups, sibling order and old appearance keys (`folder:` / `sgroup:`) are migrated once into explicit records and rewritten to `group:<id>`; the marker makes it a one-shot, and afterwards a `/` in a title is ordinary text. The migration never rewrites a title: while the row's live group names still equal its title prefix segment by segment, the tree shows only the last segment (the full title stays in the tooltip and rename dialog), so legacy prefixes do not repeat inside the group; renaming a group or moving the row restores the full title. This compatibility covers **this plugin's own old data only**, not old hosts.

## Limitations / roadmap

- Dragging a session **across workspaces** is still refused (a session belongs to its workspace); inside one workspace the group follows the drop — another group's row writes membership, the workspace row or non-group space removes it, and the context menu offers “Move out of group”. Titles are never rewritten.
- Search is local title filtering (both layers flattened, per-workspace matching); host content search (`session.search`) is planned.
- The flat view is not taken over; the hierarchical tree is the view.

## Develop

```bash
npm test        # smoke + host group store: manifest / baseline require / 21 dictionaries / atomic ops / syntax
npm pack        # tarball for local install verification
```

## License

[MIT](./LICENSE)
