# dsh-better-workspace

[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[简体中文](README.md) | English

> Organize workspaces and sessions in the DeepSeek Harness sidebar. Group them by project or see every session waiting for your input.

## Install

**Desktop:** Open Plugins and install `dsh-better-workspace`.

**Web:** Run the following command, then restart DSH:

```bash
dsh plugin --profile web add dsh-better-workspace
```

## Workspace tabs and status filters

**Find sessions that need your input:** choose **All → Flat → Pending**. You’ll see requests for approval, questions, and plans awaiting review. Select a tab above the list to narrow it to one project.

<img src="docs/screenshots/8-workspace-status.png" width="290" alt="Flat view filtered to four pending sessions, with unread and pending indicators">

Green means an unread success. Amber means a session needs your input. Hover for counts, or choose **Failed** to see unread failures.

Status filters show a light when matching sessions exist (Running is a **grey-white breathing dot**, Unread green, Pending amber, Failed red), and each specific workspace / group tab shows one light for its highest-priority status (Failed > Pending > Running > Unread; Running also uses the grey-white breathing dot, with a gentle breathing pulse on Unread/Pending/Failed dots too). The **All** tab never lights a lamp, and **the currently selected capsule never lights one either** (no red, amber, green, or grey-white dot while you're already inside that tab — the session rows below show specifics). Switching to **All** or another tab lets unselected capsules light their lamps as usual — the same rule applies to status filter capsules below. Both sets of lights can be turned off separately in Appearance settings. Unselected status filter capsules now sit on the bare sidebar background just like the workspace tabs above — only the selected capsule gets the grey fill. The **All** status filter and any **currently selected status filter capsule** also hide their own corner lamp (just like workspace capsules), while unselected filter capsules and the session rows below keep showing their lamps (counts stay in tooltips and aria-labels). Session lamps split by layout in v1.0.1: **in tree view they sit inside each session row's reserved leading slot, replacing only what native puts there** — Running uses our grey-white breathing dot instead of the official ring spinner, and Pending / Unread / Failed use breathing amber / green / red dots, with native row indent and zero title shift even at deep nesting. **Flat lists keep the floating top-left corner badge** so titles never move sideways. Turn off “Breathing session lamps” in Settings → Appearance or click “Restore DSH default” to switch back to native DSH leading StateDots (official ring spinner when Running).

Your selected workspace tab and status filter are remembered. Hiding a filter bar, clicking its reset arrow, reloading the page, or disabling and re-enabling the plugin restores them instead of resetting to **All**.

Search keeps the selected tab and status. Choose **All** above the list to search every workspace without retyping.

**Tab icons & official hover/menu (aligned in v0.60.2)** (on by default): each workspace is given one random icon on first sight and keeps it, sharing the exact same icon record as the tree row’s Customize dialog. Icons share the exact same colour between capsules and tree rows (explicit custom colour first, else one stable automatic colour — icons only, labels never tinted), and selecting a text capsule on either row glides a single grey selection pill smoothly from the old capsule to the new one (just like the left layout icon switch); **All** uses a layers icon and **Ungrouped** a folder icon, both untinted. **Hovering a workspace tab opens the exact same official HoverCard as its workspace row** (title, path, created time, click-to-copy path), and **right-clicking a workspace tab opens the exact same official workspace context menu** (change icon/color via **Customize appearance**, never a separate icon-only popup). Group tabs never show a workspace card.

**Order modes & drag to reorder**: **Order mode** controls **session order only** (Manual / Last updated) — **it never reorders workspaces, groups, or capsules** (matching native DSH since v1.0.0). With a mouse (or pen), simply **press and move** any workspace / group capsule — **no long-press wait** since v0.61.5: after ~4 px of movement the tab lifts immediately with **phone-launcher FLIP motion** (since v0.61.0) and **tracks the pointer 1:1 from the exact spot you grabbed** (1.06 scale, elevated shadow, high z-index, `pointer-events: none`), and instead of a static insertion bar the other tabs **FLIP-slide out of the way smoothly** (~200 ms easing) as you sweep across them. On release it glides and scales into its new slot and commits once. Holding still without moving never starts a drag, so press-and-release stays an ordinary click; touch still uses a ~0.26 s hold (panning > 7 px before that yields to list scrolling). It **auto-expands all rows** (no clipping, no extra bar), and dragging capsules never changes the session Order setting. Capsules and tree share one order source; **All** (and **Ungrouped**) stay fixed at the ends.

**Rows and bottom expand badge**: two rows by default. Drag the diagonal grip at the bottom-right corner of the tab frame to snap between 1 and 10 rows (live local preview while dragging, persisted once on release, or pick a row count in settings). Only when tabs overflow do you get a small badge centred on the bottom border — never a footer text bar. Clicking it expands or collapses the tag box itself: collapsed height is always exactly your chosen row count, and its default, hover and expanded colours are all neutral grey (no blue glow). Styles: **A** (double chevrons), **B** (hidden count +N), **C** (list with arrow, default).

**Compact filter names** (on by default): the **Tree** and **Flat** buttons remain two separate buttons. Status filters use short names localised for all 21 shipped languages — MID terms when the bar container is at least 260 px wide and even shorter TINY terms with compact font sizing below that, with zero truncation. Hover hints and accessible labels still carry the full names.

## Organize your projects

1. Click the **layers icon** beside Workspaces to create a group, such as “Client projects”. The folder with a plus adds a workspace.
2. Drag a workspace into the group or right-click it and choose **Move to group…**. You can also group sessions within a workspace. Sessions can’t move between workspaces.
3. Use the tabs to switch groups. Before you group any workspaces, the tabs show top-level workspace names and follow renames. Selecting a parent includes its nested workspaces.

Grouping doesn’t move files on disk. Deleting a group keeps its workspaces and sessions.

## Where do new sessions go?

A new session uses the previous session’s group in the same workspace when possible. Otherwise, it joins the only group or asks you to choose if there are several. Press `Esc` to skip.

In **Plugins → Better Workspace → Tree & list**, you can toggle **Workspace group tabs**, **Layout and status filter bar**, **Group new sessions automatically**, and the four tab-bar additions (**Show icons on tabs**, **Rows shown in tab bar**, **Expand badge icon**, **Compact filter names**) independently. There are two kinds of reset arrow: **Restore plugin default** returns only the new tab-bar preferences to their recommended defaults (on, 2 rows, C, on), while **Restore DSH default** on Workspace group tabs / Layout and status filter bar turns that bar off to native DSH — turning it back on restores your previously chosen workspace tab and status filter.

## Follow DSH defaults

Use the arrow beside a setting to reset just that item. The **DSH** preview starts at five sessions and expands to the current session or those needing attention within the first 50. A custom limit of **5** and **All** are separate choices.

To use the built-in sidebar and picker as DSH evolves, turn on **Use native DSH workspaces**. Enhanced tabs, groups, and automatic grouping pause. Switch back to resume with your groups and preferences intact.

[Tree view](docs/screenshots/7-workspace-tabs.png) · [Group settings](docs/screenshots/9-tree-settings.png) · [Appearance](docs/screenshots/3-appearance-dialog.png)

---

[Release notes](https://github.com/KannaKuron/dsh-better-workspace/releases) · [Report an issue](https://github.com/KannaKuron/dsh-better-workspace/issues) · [MIT](LICENSE)
