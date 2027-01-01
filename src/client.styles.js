/**
 * dsh-better-workspace — panel stylesheet (package-local client chunk).
 *
 * The plugin stylesheet lives here; apply() awaits this chunk once and StyleNode renders whatever CSS_TEXT it published.
 *
 * This is not a package entry: it is fetched on demand from src/client.js with
 * require.async('./client.styles.js') and must stay out of the package "exports" map.
 * The official ModuleLoader only accepts package-local chunk files whose names
 * match /^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/.
 */
window.__ModuleLoader__.load({
  id: 'dsh-better-workspace',
  chunk: 'client.styles.js',
  factory: () => {
    const CSS_TEXT = [
      '.bw-root{height:100%;display:flex;flex-direction:column;min-height:0;position:relative;color:var(--dsw-alias-label-primary,#e6e6e6)}',
      // Section toolbar mirrors the official browser header: 36px tall,
      // 12px leading padding (the shell row padding), 4px gaps, inline search
      // that takes the whole row while expanded, and 28px icon buttons.
      '.bw-header{flex:none;display:flex;align-items:center;justify-content:flex-end;gap:4px;height:36px;padding-left:var(--dsh-sidebar-row-padding,12px);margin-right:-4px;padding-right:1px;box-sizing:border-box;border-radius:var(--dsw-radius-md,9px);overflow:hidden;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:margin-right 180ms var(--ds-ease-in-out,ease-in-out),padding-inline 180ms var(--ds-ease-in-out,ease-in-out),gap 180ms var(--ds-ease-in-out,ease-in-out)}',
      '.bw-header.bw-header-searching{margin-right:0;padding-inline:calc(var(--dsh-sidebar-paint-inset,3px) + 1px);gap:0}',
      '.bw-header-title{position:relative;left:-1px;flex:0 1 auto;max-width:45%;min-width:0;margin-right:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:400;line-height:20px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-header-tools{flex:none;display:flex;align-items:center;gap:4px;min-width:0;max-width:calc(60px + var(--bw-extra-tools,0px));overflow:hidden}',
      '.bw-header .bw-newgroup-btn{max-width:28px;overflow:hidden}',
      '.bw-header-title,.bw-header-tools,.bw-header .bw-newgroup-btn{transition:max-width 180ms var(--ds-ease-in-out,ease-in-out),opacity 120ms var(--ds-ease-in-out,ease-in-out),transform 180ms var(--ds-ease-in-out,ease-in-out),visibility 0s linear}',
      '.bw-header-searching .bw-header-title,.bw-header-searching .bw-header-tools,.bw-header-searching .bw-newgroup-btn{max-width:0;opacity:0;visibility:hidden;pointer-events:none;transform:translateX(4px);transition-delay:0s,0s,0s,180ms}',
      '.bw-header-searching .bw-header-title,.bw-header-searching .bw-newgroup-btn{transform:translateX(-4px)}',
      '.bw-header-actions{flex:none;display:none;align-items:center;gap:4px;min-width:0;max-width:calc(var(--bw-header-action-count,1) * 32px - 4px);overflow:hidden}',
      '.bw-header-actions:has([data-slot-item]:not(:empty)){display:flex}',
      '.bw-header-actions button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:none;border-radius:var(--dsw-radius-sm,6px);padding:0;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-header-actions button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15))}',
      '.bw-header .bw-icon-btn{width:28px;height:28px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-header .bw-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15));color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-search{flex:1;display:flex;align-items:center;min-width:28px;max-width:28px;height:28px;overflow:hidden;box-sizing:border-box;border-radius:var(--dsw-radius-sm,6px);background:transparent;cursor:text;color:var(--dsw-alias-label-secondary);transition:max-width 180ms var(--ds-ease-in-out,ease-in-out),padding 180ms var(--ds-ease-in-out,ease-in-out),border-color 180ms var(--ds-ease-in-out,ease-in-out)}',
      '.bw-header-searching .bw-search{max-width:100%;height:32px;padding:0 4px 0 0;border:0.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.3));border-radius:var(--dsw-radius-md,9px);color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-search-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:none;border-radius:var(--dsw-radius-sm,6px);padding:0;background:transparent;cursor:pointer;color:inherit}',
      '.bw-header:not(.bw-header-searching) .bw-search-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.bw-header-searching .bw-search-btn{height:32px}',
      '.bw-search-input{flex:1;width:0;min-width:0;padding:0;border:none;outline:none;background:transparent;opacity:0;pointer-events:none;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary,#e6e6e6);font-family:inherit;transition:opacity 120ms var(--ds-ease-in-out,ease-in-out)}',
      '.bw-header-searching .bw-search-input{margin-left:-2px;opacity:1;pointer-events:auto}',
      '@keyframes bw-wide-in{from{opacity:0}}',
      '.bw-tree-body{position:relative;min-height:0;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);animation:bw-wide-in 200ms var(--ds-ease-in-out,ease-in-out)}',
      '@media (prefers-reduced-motion:reduce){.bw-header,.bw-header-title,.bw-header-tools,.bw-header .bw-newgroup-btn,.bw-search,.bw-search-input{transition:none}.bw-tree-body{animation:none}}',
      '.bw-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-search-clear{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:none;border-radius:var(--dsw-radius-sm,6px);padding:0;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15))}',
      '.bw-view-options-menu{min-width:200px}',
      '.bw-icon-btn{flex:none;width:24px;height:24px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);display:grid;place-items:center;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer;padding:0}',
      '.bw-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15));color:var(--dsw-alias-label-primary,#e6e6e6)}',
      // Official row iconButton (Rows.module.css): a bare 16px tertiary
      // square — the shipped strip buttons ride this, not the 24px
      // toolbox button above.
      '.bw-row-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border:none;border-radius:var(--dsw-radius-xs,4px);padding:0;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);cursor:pointer}',
      '.bw-row-btn:hover{color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-row-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8def));outline-offset:-2px}',
      // Focus ring parity with the shipped icon buttons (dsh 0.1.7-rc.2
      // focus.css + WorkspaceBrowser.module.css): the host publishes the ring
      // width/colour as tokens and keeps offsets inside controls that clip an
      // outer ring — ours sit in dense 28px rows, so they do the same. The
      // literal fallbacks keep the ring visible if a theme omits the tokens.
      '.bw-icon-btn:focus-visible,.bw-search-btn:focus-visible,.bw-search-clear:focus-visible,.bw-rail-btn:focus-visible,.bw-ctx-item:focus-visible,.bw-seg-btn:focus-visible,.bw-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8def));outline-offset:-2px}',
      '.bw-search-row{flex:none;padding:0 10px 6px}',
      '.bw-input{width:100%;box-sizing:border-box;height:26px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:var(--dsw-radius-sm,6px);color:inherit;padding:0 8px;font-size:13px;outline:none;font-family:inherit}',
      '.bw-input:focus{border-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-input::placeholder{color:var(--dsw-alias-label-quaternary,#8a8a8a)}',
      // Dropdown triggers (MenuPicker): the same surface as .bw-input so a
      // picker and a text field read as one family.
      '.bw-select{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;height:26px;padding:0 8px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:6px;color:inherit;font-size:13px;font-family:inherit;cursor:pointer;text-align:left}',
      '.bw-select:hover{border-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-select-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.bw-select-chevron{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-label-quaternary,#8a8a8a);font-size:10px;line-height:1}',
      '.bw-select-icon{width:26px;flex:none;justify-content:center;padding:0}',
      '.bw-combo{display:flex;align-items:center;gap:6px}',
      // The Menu root is a <span>; these make it fill the field, or sit inline
      // as the chevron-only button beside an input.
      '.bw-menu-block{display:block;width:100%}',
      '.bw-menu-inline{display:inline-block;width:auto;flex:none}',
      '.bw-tree{--bw-row-h:32px;--bw-session-h:32px;flex:1;overflow-y:auto;overflow-x:hidden;padding:0;min-height:0}',
      // Sidebar tree seat mirrors the official listArea box: rows keep the
      // content width, the scroller reaches 5px into the shell's inline padding
      // (the stable gutter), and the leading padding keeps row text at 12px.
      '.bw-root>.bw-tree{margin-left:-4px;margin-right:calc(-1 * var(--dsh-sidebar-inline-padding,8px));padding:0 calc(var(--dsh-sidebar-inline-padding,8px) - var(--dsh-scrollbar-width,5px) - 2px) 16px 2px;scrollbar-gutter:stable}',
      '.bw-list{min-height:0}',
      '.bw-tree[data-bw-density="compact"]{--bw-row-h:28px;--bw-session-h:26px}',
      '.bw-tree[data-bw-density="roomy"]{--bw-row-h:40px;--bw-session-h:38px}',
      '.bw-row{display:flex;align-items:center;gap:var(--dsh-sidebar-label-gap,6px);height:var(--bw-row-h,32px);margin-inline:2px;padding:0 8px;padding-inline-start:calc(var(--dsh-sidebar-row-padding,12px) - var(--dsh-sidebar-paint-inset,3px) + var(--bw-indent,0px));border:0;border-inline:var(--dsh-sidebar-paint-inset,3px) solid transparent;border-radius:var(--dsw-radius-md,8px);background-clip:padding-box;cursor:pointer;user-select:none;font-size:14px;line-height:20px;color:var(--dsw-alias-label-primary,#e6e6e6);position:relative;transition:height .15s ease-out}',
      '.bw-tree[data-bw-density="comfortable"] .bw-list>.bw-row+.bw-row{margin-top:2px}',
      '.bw-tree[data-bw-density="comfortable"] .bw-list>.bw-row+.bw-container-row{margin-top:4px}',
      '.bw-drop-before::before,.bw-slot-above::before{content:"";position:absolute;z-index:1;left:0;right:4px;top:-7px;height:12px;pointer-events:none;background:linear-gradient(55deg,transparent 0,var(--dsw-alias-state-business-primary,#5b8def) 50%,transparent 100%) 0 0/5px 7px no-repeat,linear-gradient(125deg,transparent 0,var(--dsw-alias-state-business-primary,#5b8def) 50%,transparent 100%) 0 5px/5px 7px no-repeat,linear-gradient(var(--dsw-alias-state-business-primary,#5b8def),var(--dsw-alias-state-business-primary,#5b8def)) 4px 5px/calc(100% - 4px) 2px no-repeat}',
      '.bw-drop-after::after,.bw-slot-below::after{content:"";position:absolute;z-index:1;left:0;right:4px;bottom:-7px;height:12px;pointer-events:none;background:linear-gradient(55deg,transparent 0,var(--dsw-alias-state-business-primary,#5b8def) 50%,transparent 100%) 0 0/5px 7px no-repeat,linear-gradient(125deg,transparent 0,var(--dsw-alias-state-business-primary,#5b8def) 50%,transparent 100%) 0 5px/5px 7px no-repeat,linear-gradient(var(--dsw-alias-state-business-primary,#5b8def),var(--dsw-alias-state-business-primary,#5b8def)) 4px 5px/calc(100% - 4px) 2px no-repeat}',
      '.bw-drop-into{outline:1.5px dashed var(--dsw-alias-brand-primary,#5b8def);outline-offset:-1.5px}',
      // Grouping drop lands on the header button / a group row: solid brand
      // rim + a tinted wash so "this drop joins a group" reads stronger than
      // the reorder dashes above.
      '.bw-drop-into-strong{outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:-2px;background:color-mix(in srgb, var(--dsw-alias-brand-primary,#5b8def) 16%, transparent)}',
      // Batch selection (v0.44.0, issue #29): the pick-up affordance is a
      // checkbox cell that only exists while a selection is open — the normal
      // row keeps its official leading metrics, so nothing shifts under the
      // cursor until the gesture starts.
      '.bw-select-box{flex:none;width:14px;height:14px;margin-inline-end:4px;border-radius:4px;border:1.5px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.28));display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-primary,#fff);background:transparent;cursor:pointer}',
      '.bw-select-box:hover{border-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-select-box-on{border-color:var(--dsw-alias-brand-primary,#5b8def);background:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-selecting .bw-row-time{display:none}',
      '.bw-row-selected{background:color-mix(in srgb, var(--dsw-alias-brand-primary,#5b8def) 14%, transparent)}',
      '.bw-filters{flex:none;min-width:0;padding:2px 4px 8px;display:grid;gap:8px;grid-template-columns:minmax(0,1fr);container-type:inline-size}',
      '.bw-tabs{display:flex;align-items:center;gap:4px;flex-wrap:wrap;max-height:120px;overflow-y:auto;padding:6px 5px;border:1px solid var(--dsw-alias-border-l4,rgba(127,127,127,.35));border-radius:var(--dsw-radius-lg,12px)}',
      '.bw-tabs .bw-tab{position:relative;max-width:100%;min-width:0;cursor:pointer;padding-inline:7px;overflow:visible}',
      '.bw-tabs .bw-tab-light{position:absolute;top:-4px;inset-inline-end:-3px;z-index:1;pointer-events:none}',
      '.bw-tabs .bw-tab[aria-pressed=false]:not(:hover){background:transparent}',
      '.bw-tab>span,.bw-status-filter .bw-status-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
      '.bw-view-switch{display:grid;grid-template-columns:56px minmax(0,1fr);gap:6px;align-items:stretch;box-sizing:border-box;padding:6px 5px;border:1px solid var(--dsw-alias-border-l4,rgba(127,127,127,.35));border-radius:var(--dsw-radius-lg,12px);--bw-status-size:12px}',
      '.bw-view-switch .bw-layout,.bw-view-switch .bw-seg,.bw-status-filter{min-width:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}',
      '.bw-view-switch .bw-layout [role=tab],.bw-view-switch .bw-seg-btn,.bw-status-filter [role=radio]{min-width:0;padding:0;height:26px;border-radius:999px;corner-shape:round;font-size:var(--bw-status-size);justify-content:center}',
      '.bw-layout-label{display:flex;align-items:center;justify-content:center;width:100%;height:100%}',
      '.bw-view-switch .bw-seg,.bw-status-filter{display:flex;flex-wrap:nowrap;gap:0;padding:2px;width:100%;box-sizing:border-box;border:0}',
      '.bw-view-switch .bw-seg-btn,.bw-status-filter [role=radio]{flex:1 1 auto;display:flex;align-items:center;border:0;cursor:pointer;line-height:18px}',
      '.bw-status-filter [role=radio]{position:relative;overflow:visible;padding-inline:1px}',
      '.bw-status-filter .bw-status-light{position:absolute;top:-4px;inset-inline-end:0;z-index:1;pointer-events:none;border-radius:50%;background:var(--dsw-alias-bg-layer-2)}',
      '@keyframes bw-status-breathe{0%,100%{opacity:.68;filter:drop-shadow(0 0 0 currentColor)}50%{opacity:1;filter:drop-shadow(0 0 3px currentColor)}}',
      '@media (prefers-reduced-motion:no-preference){.bw-status-filter .bw-status-light{animation:bw-status-breathe 2s ease-in-out infinite}}',
      '.bw-status-filter:lang(en){--bw-status-size:clamp(11px,4cqi,12px)}',
      '.bw-status-filter [role=radio][aria-checked=false]:not(:hover){background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.bw-view-switch .bw-layout > [aria-hidden=true],.bw-status-filter [role=radio][aria-checked=true]{border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}',
      '.bw-status-filter [role=radio][aria-checked=true]{font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.bw-view-switch .bw-layout [role=tab]:focus-visible,.bw-view-switch .bw-seg-btn:focus-visible,.bw-status-filter [role=radio]:focus-visible{text-decoration:none;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      '@container (max-width:239px){.bw-view-switch{grid-template-columns:48px minmax(0,1fr);gap:4px;padding-inline:3px;--bw-status-size:11px}}',
      '.bw-batch-bar{display:flex;align-items:center;gap:8px;padding:6px 10px;margin:0 6px 4px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(255,255,255,.06));border:1px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.12));font-size:12px;color:var(--dsw-alias-label-secondary,#a8a8a8)}',
      '.bw-batch-count{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#fff)}',
      '.bw-batch-action{display:inline-flex;align-items:center;gap:4px;flex:none;padding:3px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.16));background:transparent;color:inherit;font:inherit;cursor:pointer}',
      '.bw-batch-action:hover{background:color-mix(in srgb, var(--dsw-alias-brand-primary,#5b8def) 16%, transparent);color:var(--dsw-alias-label-primary,#fff)}',
      // Session drag whose source sits in a group: a quiet dashed line at the
      // bottom of the tree says "anywhere outside a group = out of it". Kept
      // faint on purpose — the row outlines are the loud feedback.
      '.bw-root-drop-out::after{content:"";position:absolute;left:10px;right:10px;bottom:6px;border-bottom:1px dashed var(--dsw-alias-border-secondary,rgba(230,230,230,.35));pointer-events:none}',
      // v0.17.0: the new-group entry is an ICON button now (same family as the
      // search / add buttons beside it); the wording moved into its tooltip.
      '.bw-newgroup-btn{flex:none}',
      '.bw-seg{display:flex;gap:0;width:fit-content;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:7px;overflow:hidden}',
      '.bw-seg-btn{border:none;background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);font:inherit;font-size:13px;padding:5px 14px;cursor:pointer}',
      '.bw-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-seg-btn-on{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e6e6);font-weight:500}',
      '.bw-seg-btn+.bw-seg-btn{border-left:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25))}',
      '.bw-gn-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      // A container-only node (a workspace name-group in the session layer):
      // still expandable, but it carries no workspaceId to file against.
      // The trailing "new top-level group" row: separated from the containers
      // above it, because it belongs to none of them.
      '.bw-gn-row-new{margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:0 0 6px 6px;padding-top:4px}',
      '.bw-gn-row-new .bw-gn-label{color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-gn-row-hold{cursor:default}',
      '.bw-gn-row-hold:hover{background:transparent}',
      '.bw-gn-row-hold .bw-gn-label{color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-gn-empty{font-size:12px;color:var(--dsw-alias-label-tertiary,#9a9a9a);padding:10px 8px;text-align:center}',
      '.bw-gn-tree{max-height:250px;overflow:auto;padding:4px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06))}',
      '.bw-gn-row{display:flex;align-items:center;gap:6px;min-height:26px;padding-right:8px;border-radius:6px;cursor:pointer;user-select:none}',
      '.bw-destination{width:100%;text-align:start;border:0;background:transparent;font:inherit;min-height:32px}',
      '.bw-gn-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.bw-gn-row-on{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-gn-twist{flex:none;display:grid;place-items:center;width:14px;height:14px;padding:0;border:none;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);cursor:pointer}',
      '.bw-gn-twist-open{transform:rotate(90deg)}',
      '.bw-gn-icon{flex:none;display:grid;place-items:center;width:16px;height:16px;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-gn-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-gn-input{width:100%;box-sizing:border-box}',
      // Row hover is a neutral wash. With current-session highlight enabled,
      // the current session and its containing rows (also marked bw-row-current)
      // use the host business accent, and session rows add a 2px inset bar. In the
      // default 'minimal' mode those rules are neutralised below.
      '.bw-row:hover,.bw-row.menu-open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
      '',
      '.bw-row-current{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#7aaaff) 14%,transparent)}',
      'body:not([data-ds-dark-theme]) .bw-row-current{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 10%,transparent)}',
      '.bw-row.bw-row-current:hover,.bw-row.bw-row-current.menu-open{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#7aaaff) 16%,transparent)}',
      'body:not([data-ds-dark-theme]) .bw-row.bw-row-current:hover,body:not([data-ds-dark-theme]) .bw-row.bw-row-current.menu-open{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 14%,transparent)}',
      '.bw-session-row.bw-row-current{box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,#7aaaff)}',
      'body:not([data-ds-dark-theme]) .bw-session-row.bw-row-current{box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,#4176e6)}',
      // Enhanced modes trim the fill to the title edge. The native selection spans the whole row.
      '.bw-tree .bw-session-row{transition:height .15s ease-out}',
      '.bw-tree .bw-session-row.bw-row-current{background-clip:padding-box}',
      '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon:not(.bw-leading-seat)),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon.bw-leading-seat:not(:empty)){margin-inline-start:calc(var(--bw-indent,0px) + 33px);padding-inline-start:0}',
      '.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon:not(.bw-leading-seat),.bw-tree:not([data-bw-current-highlight="minimal"]) .bw-session-row.bw-row-current:not(.bw-selecting) > .bw-row-icon.bw-leading-seat:not(:empty){position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto}',
      // Optional current-session highlight modes (data-bw-current-highlight on .bw-tree).
      // minimal: neutral shipped-style fill on the session row only (no bar, no ancestor tint).
      '.bw-tree[data-bw-current-highlight="minimal"] .bw-row-current{background:transparent}',
      '.bw-tree[data-bw-current-highlight="minimal"] .bw-row.bw-row-current:hover,.bw-tree[data-bw-current-highlight="minimal"] .bw-row.bw-row-current.menu-open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
      '.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));box-shadow:none}',
      '.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current:hover,.bw-tree[data-bw-current-highlight="minimal"] .bw-session-row.bw-row-current.menu-open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));box-shadow:none}',
      // pill: straight rounded vertical bar inset from the corners (never bends along border-radius).
      '.bw-tree[data-bw-current-highlight="pill"] .bw-session-row.bw-row-current{box-shadow:none}',
      '.bw-tree[data-bw-current-highlight="pill"] .bw-session-row.bw-row-current:not(.bw-drop-before)::before{content:"";position:absolute;inset-inline-start:2px;top:6px;bottom:6px;width:3px;border-radius:99px;background:var(--dsw-alias-state-business-primary,#7aaaff);pointer-events:none}',
      'body:not([data-ds-dark-theme]) .bw-tree[data-bw-current-highlight="pill"] .bw-session-row.bw-row-current:not(.bw-drop-before)::before{background:var(--dsw-alias-state-business-primary,#4176e6)}',
      // On a trimmed capsule the row starts at the title edge, so the pill sits in the gap before the capsule instead of over the title.
      '.bw-tree[data-bw-current-highlight="pill"] .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon:not(.bw-leading-seat))::before,.bw-tree[data-bw-current-highlight="pill"] .bw-session-row.bw-row-current:not(.bw-selecting):has(> .bw-row-icon.bw-leading-seat:not(:empty))::before{inset-inline-start:-4px}',
      // tint: accent tint only, no leading bar.
      '.bw-tree[data-bw-current-highlight="tint"] .bw-session-row.bw-row-current{box-shadow:none}',
      // outline: accent tint plus a clean 1px rounded inset border following border-radius.
      '.bw-tree[data-bw-current-highlight="outline"] .bw-session-row.bw-row-current{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary,#7aaaff) 55%,transparent)}',
      'body:not([data-ds-dark-theme]) .bw-tree[data-bw-current-highlight="outline"] .bw-session-row.bw-row-current{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 50%,transparent)}',
      '',
      '.bw-row-icon{flex:none;width:16px;height:20px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      // A registered leading seat outside the workspace tree may render null
      // for a session. Collapse that empty wrapper so neither its 16px cell nor
      // the flex gap shifts the title. Workspace-tree rows retain their cell.
      '.bw-row-icon.bw-leading-seat:empty{display:none}',
      '.bw-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;color:var(--dsw-alias-label-caption,#adb2b8)}',
      '.bw-chevron-open .bw-arrow{transform:rotate(90deg)}',
      '.bw-container-row .bw-chevron{display:none}',
      '.bw-container-row:hover .bw-chevron,.bw-container-row.menu-open .bw-chevron{display:inline-flex}',
      '.bw-container-row:hover .bw-folder-cell,.bw-container-row.menu-open .bw-folder-cell{display:none}',
      '.bw-arrow{flex:none;display:inline-flex;transition:transform 150ms var(--ds-ease-in-out,ease-in-out)}',
      '@media (prefers-reduced-motion:reduce){.bw-arrow{transition:none}}',
      '.bw-folder-active{color:var(--dsw-alias-state-business-primary,#5b8def)}',
      // Hero picker rows (v0.22.0): hierarchy rides the row itself — an
      // indentation gutter, a folder chevron or workspace glyph, and the
      // trailing check. The row mirrors the primitives menu cell (same hover
      // and focus fill) because the fixed 14px icon cell of that row crops any
      // indentation nested inside it.
      '.bw-pick-row{display:flex;align-items:center;gap:6px;width:100%;min-height:30px;padding:4px 8px;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;text-align:left}',
      '.bw-pick-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15))}',
      '.bw-pick-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15));outline:none}',
      '.bw-pick-indent{flex:none}',
      '.bw-pick-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-pick-glyph svg{width:16px;height:16px}',
      '.bw-pick-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;text-align:left}',
      '.bw-pick-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.bw-pick-detail{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9a9a9a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.bw-pick-folder{font-weight:600}',
      '.bw-pick-check{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-brand-primary,#5b8def)}',
      // overflow:hidden (needed for the ellipsis) clips the outline: 3px of
      // padding covers the widest rim (2px at the top of the slider). margin
      // cancels it, so text still starts and truncates where it did.
      '.bw-row-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px;margin:-3px}',
      '.bw-session-row .bw-row-label{padding:0;margin:0 6px 0 0}',
      '.bw-session-row.bw-has-leading .bw-row-label{margin-left:0}',
      /* Marquee: Chromium keeps painting the ellipsis at the right edge of a
         scrolling ellipsis element (engine behavior; official rows share it).
         Switch to clip while scrolling — the fade masks carry both edges and
         the full heading reads cleanly; the resting state keeps ellipsis. */
      '.bw-session-row .bw-row-label[data-scrolled]{text-overflow:clip;mask-image:linear-gradient(to right,transparent,#000 12px);-webkit-mask-image:linear-gradient(to right,transparent,#000 12px)}',
      '.bw-session-row .bw-row-label[data-clipped]{mask-image:linear-gradient(to left,transparent,#000 12px);-webkit-mask-image:linear-gradient(to left,transparent,#000 12px)}',
      '.bw-session-row .bw-row-label[data-scrolled][data-clipped]{mask-image:linear-gradient(to right,transparent,#000 12px,#000 calc(100% - 12px),transparent);-webkit-mask-image:linear-gradient(to right,transparent,#000 12px,#000 calc(100% - 12px),transparent)}',
      '.bw-row-count{flex:none;display:none;font-size:12px;line-height:20px;color:var(--dsw-alias-label-quaternary,#8a8a8a)}',
      '.bw-tree[data-bw-count] .bw-row-count{display:inline}',
      '.bw-row-time{flex:none;font-size:10px;line-height:16px;margin-inline-end:-1px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      // The outline is inherited from the row: the 10-12px meta column (session
      // count / relative time) opts out — stroked meta text outshines the title
      // it is supposed to support.
      '.bw-row-count,.bw-row-time{-webkit-text-stroke-width:0}',
      '.bw-row-trailing{flex:none;display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-row-actions{flex:none;display:none;align-items:center;gap:12px}',
      '.bw-container-row .bw-row-actions{height:20px}',
      '.bw-session-row .bw-row-actions{margin-left:1px}',
      '.bw-row-actions .bw-row-btn{width:24px;height:24px;margin:-4px}',
      '.bw-row-actions .bw-icon-btn{margin:-4px}',
      '.bw-row-actions .bw-icon-btn:hover{background:transparent}',
      '.bw-row-quick-actions{display:contents}',
      '.bw-row:hover .bw-row-actions,.bw-row.menu-open .bw-row-actions{display:flex}',
      '.bw-row:hover .bw-row-time,.bw-row:hover .bw-row-count,.bw-row:hover .bw-row-trailing,.bw-row:hover .bw-pin-indicator,.bw-row.menu-open .bw-row-time,.bw-row.menu-open .bw-row-count,.bw-row.menu-open .bw-row-trailing,.bw-row.menu-open .bw-pin-indicator{display:none}',
      '.bw-row-archived .bw-row-label{color:var(--dsw-alias-label-caption,#8a8a8a)}',
      '.bw-pin-indicator{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;color:var(--dsw-alias-label-caption,#adb2b8);margin:0 0 0 6px}',
      '.bw-session-row .bw-pin-indicator{margin-left:0}',
      '.bw-overflow-row{display:block;width:auto;text-align:left;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-size:12px;cursor:pointer;padding:4px 6px;font-family:inherit}',
      '.bw-overflow-row:hover{color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-session-row.bw-session-with-excerpt{height:auto;min-height:var(--bw-session-h,32px);flex-wrap:wrap;row-gap:1px;padding-top:4px;padding-bottom:4px}',
      '.bw-search-excerpt{flex:0 0 100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-inline-start:28px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a);pointer-events:none}',
      '.bw-search-excerpt .bw-search-mark{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#7aaaff) 24%,transparent);color:inherit;border-radius:2px;font-weight:600}',
      '.bw-search-note{padding:6px 10px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-session-row{font-size:14px;line-height:20px;color:var(--dsw-alias-label-primary,#e6e6e6);height:var(--bw-session-h,32px)}',
      '.bw-sgroup-row{font-size:14px;line-height:20px;color:var(--dsw-alias-label-tertiary,#9a9a9a);height:var(--bw-session-h,32px)}',
      '.bw-sgroup-row:hover{color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-session-row:hover{color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-empty{padding:28px 12px;text-align:center;font-size:13px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      // Archived-only empty state (dsh 0.1.7-rc.2 official EmptySessions): the
      // filter is a mode the user can get stuck in, so the body names it and
      // offers the way back.
      '.bw-empty-action{margin:8px auto 0;display:block;padding:0;border:none;background:none;cursor:pointer;font:inherit;font-size:13px;color:var(--dsw-alias-link,#5b8def)}',
      '.bw-empty-action:hover{text-decoration:underline}',
      // Session/workspace hover-card body (official Rows.module.css hover-card
      // label aliases, with the dark card palette as literal fallbacks).
      '.bw-hover-card{display:flex;flex-direction:column;gap:8px}',
      '.bw-hover-title{font-size:14px;line-height:20px;color:var(--dsw-alias-hovercard-label-primary,#FFFFFF);overflow-wrap:break-word}',
      '.bw-hover-path{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-secondary,#CFD3D6);word-break:break-all}',
      '.bw-hover-time{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-secondary,#CFD3D6)}',
      '.bw-picker-search{padding:4px 6px 6px}',
      '.bw-picker-search-input{width:100%;box-sizing:border-box;height:26px;padding:0 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-l1,transparent);color:var(--dsw-alias-label-primary,#e6e6e6);font:inherit;font-size:12px;outline:none}',
      '.bw-picker-search-input:focus{border-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-picker-empty{padding:8px 10px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}',
      '.bw-hover-status{display:flex;align-items:center;gap:8px;font-size:12px;line-height:20px;color:var(--dsw-alias-hovercard-label-tertiary,#ADB2B8)}',
      '.bw-hover-archived svg{flex-shrink:0;margin:0 -4px}',
      '.bw-toast{position:absolute;left:10px;right:10px;bottom:12px;z-index:30;display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.3));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-toast-bg,var(--dsw-specific-menu,rgba(28,28,32,.92)));color:var(--dsw-alias-toast-label,var(--dsw-alias-label-primary,#e6e6e6));font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.35)}',
      '.bw-toast-text{flex:1;min-width:0}',
      '.bw-toast-close{flex:none;width:20px;height:20px;border:none;background:transparent;color:inherit;border-radius:var(--dsw-radius-xs,4px);display:grid;place-items:center;cursor:pointer;padding:0;opacity:.75}',
      '.bw-toast-close:hover{opacity:1;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15))}',
      '.bw-swatch{width:20px;height:20px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));cursor:pointer;flex:none;background:transparent;padding:0}',
      '.bw-swatch-wide{width:auto;min-width:38px;padding:0 8px;font-size:11px;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-swatch-active{outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:1px}',
      '.bw-color-input{width:36px;height:26px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:6px;background:transparent;cursor:pointer;padding:0}',
      '.bw-seg{display:flex;gap:6px;flex-wrap:wrap}',
      '.bw-seg-btn{height:26px;padding:0 11px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);font-size:12px;line-height:1;cursor:pointer;font-family:inherit;transition:background .12s,border-color .12s,color .12s}',
      '.bw-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-seg-btn:disabled{opacity:.4;cursor:not-allowed}',
      '.bw-seg-btn:disabled:hover{background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-seg-btn-active{background:var(--dsw-alias-brand-primary,#5b8def);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.bw-seg-btn-active:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#5b8def));border-color:transparent}',
      '.bw-icon-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(30px,1fr));gap:4px}',
      '.bw-icon-cell{height:30px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:6px;background:transparent;display:grid;place-items:center;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer;padding:0}',
      '.bw-icon-cell:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-icon-cell-active{border-color:var(--dsw-alias-brand-primary,#5b8def);color:var(--dsw-alias-label-primary,#e6e6e6);outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:-2px}',
      '.bw-icon-none{width:12px;height:2px;background:currentColor;border-radius:1px;opacity:.7}',
      '.bw-icon-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));margin-bottom:6px}',
      '.bw-icon-tab{height:28px;padding:0 10px;border:none;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-size:12px;font-family:inherit;cursor:pointer}',
      '.bw-icon-tab:hover{color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-icon-tab-active{color:var(--dsw-alias-brand-primary,#5b8def);border-bottom-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-icon-emoji{font-size:18px;line-height:1;font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif}',
      '.bw-emoji-grid{max-height:216px;overflow-y:auto;overscroll-behavior:contain;padding-right:2px}',
      '.bw-emoji-cell{font-size:18px}',
      '.bw-emoji-custom{margin-top:8px}',
      '.bw-emoji-input{width:72px;height:28px;box-sizing:border-box;text-align:center;font-size:16px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-primary,#e6e6e6);font-family:inherit;padding:0 6px}',
      '.bw-session-row > span[data-dsh-provider-logo]{margin-left:0}',
      '.bw-rgb-row{display:flex;gap:10px;align-items:center}',
      '.bw-rgb-label{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-rgb-input{width:52px;height:26px;box-sizing:border-box;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:6px;color:inherit;font-size:12px;padding:0 6px;font-family:inherit}',
      '.bw-ctx-overlay{position:fixed;inset:0;z-index:40}',
      '.bw-ctx-menu{position:fixed;min-width:170px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay,rgba(28,28,32,.72)));-webkit-backdrop-filter:var(--dsh-any-blur-card-panels,blur(12px) saturate(1.15));backdrop-filter:var(--dsh-any-blur-card-panels,blur(12px) saturate(1.15));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,8px);padding:4px;box-shadow:0 8px 24px rgba(0,0,0,.35);display:flex;flex-direction:column}',
      '.bw-ctx-item{display:flex;align-items:center;gap:8px;height:28px;padding:0 10px;border:none;background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);font-size:13px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer;text-align:left;font-family:inherit}',
      '.bw-ctx-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
      '.bw-ctx-disabled{opacity:.45;cursor:default}',
      '.bw-ctx-disabled:hover{background:transparent}',
      '.bw-ctx-danger{color:var(--dsw-alias-state-error-primary,#f85149)}',
      '.bw-ctx-sep{height:1px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.2));margin:4px 6px}',
      '.bw-settings-page{display:flex;flex-direction:column;gap:14px;max-width:680px}',
      '.bw-settings-lead{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-settings{display:flex;flex-direction:column;gap:12px;max-width:680px}',
      '.bw-settings-seg-tabs.bw-settings-seg-tabs{max-width:380px;width:100%}',
      '.bw-plugin-card{list-style:none;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.05));transition:border-color .16s,background .16s}',
      '.bw-plugin-card:hover{border-color:var(--dsw-alias-label-dimmed,#7a7a7a)}',
      '.bw-plugin-card-open{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border-color:var(--dsw-alias-label-dimmed,#7a7a7a)}',
      '.bw-plugin-head{width:100%;appearance:none;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:12px}',
      '.bw-plugin-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:-2px}',
      '.bw-plugin-headtext{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}',
      '.bw-plugin-name{font-size:15px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-plugin-desc{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-plugin-chevron{flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:transform .16s}',
      '.bw-plugin-chevron-open{transform:rotate(180deg)}',
      '.bw-plugin-body{border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));margin:0 16px;padding:12px 0 16px}',
      '.bw-settings-panel{display:flex;flex-direction:column;gap:0;padding-top:2px}',
      '.bw-setting{display:flex;flex-direction:column;gap:8px;min-width:0;padding:13px 0;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.14))}',
      '.bw-setting:last-child{border-bottom:0;padding-bottom:2px}',
      '.bw-setting-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;min-width:0;font-size:13px;line-height:1.5}',
      '.bw-setting-label{flex:1;min-width:0;font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-setting-head{min-width:0;display:flex;align-items:center;gap:5px}',
      '.bw-setting-reset{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:24px;min-height:24px;padding:3px;border:0;border-radius:var(--dsw-radius-sm);background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer;font:inherit}',
      '.bw-setting-reset:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.bw-setting-reset:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color)}',
      '.bw-limit-options .bw-seg-btn{padding-inline:8px}',
      '.bw-setting-row .bw-setting-head{flex:1 0 140px}',
      '.bw-setting-control{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;max-width:100%;min-width:0}',
      '.bw-setting-hint{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#9a9a9a);max-width:64ch;word-break:break-word}',
      '.bw-limit-input{box-sizing:border-box;width:66px;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:6px;background:var(--dsw-alias-bg-layer-2,transparent);color:var(--dsw-alias-label-primary,#e6e6e6);font-size:12px;font-family:inherit}',
      '.bw-limit-input[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary,#f85149)}',
      '.bw-highlight-preview{margin-top:2px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.04));max-width:360px;display:flex;flex-direction:column;gap:8px;user-select:none}',
      '.bw-highlight-preview-head{display:flex;align-items:center;justify-content:space-between;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      '.bw-highlight-preview-tree{display:flex;flex-direction:column;gap:3px;padding:4px 6px;border-radius:8px;--bw-indent:0px;--bw-row-h:30px;pointer-events:none}',
      '.bw-highlight-preview-tree .bw-session-row{position:relative;margin-inline-start:30px;padding-inline-start:0;height:30px;min-height:30px;font-size:12px;line-height:18px;border-radius:6px;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:default}',
            '.bw-highlight-preview-tree .bw-session-row > .bw-row-icon{position:absolute;inset-inline-start:-22px;top:0;bottom:0;margin-block:auto}',
      '.bw-highlight-preview-tree .bw-session-row.bw-row-current{color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-filters-preview{margin-top:2px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.04));max-width:360px;display:grid;gap:6px;user-select:none;pointer-events:none}',
      '.bw-filters-preview .bw-tabs,.bw-filters-preview .bw-view-switch{max-width:100%;min-width:0;cursor:default}',
      '.bw-filters-preview .bw-tabs{gap:4px}',
      '.bw-filters-preview-tab{display:inline-flex;align-items:center;max-width:100%;min-width:0;padding:2px 9px;border-radius:999px;corner-shape:round;font-size:12px;line-height:20px;color:var(--dsw-alias-label-secondary,#b8b8b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.bw-filters-preview-tab.bw-filters-preview-on{font-weight:500;color:var(--dsw-alias-label-primary,#e6e6e6);background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}',
      '.bw-filters-preview-layout{display:flex;align-items:center;justify-content:center;gap:2px;min-width:0;height:26px;border-radius:999px;corner-shape:round;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-filters-preview-layout-item{display:inline-flex;align-items:center;justify-content:center;flex:1 1 0;min-width:0;height:26px;border-radius:999px;corner-shape:round;font-size:11px}',
      '.bw-filters-preview-layout-item.bw-filters-preview-on{color:var(--dsw-alias-label-primary,#e6e6e6);background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}',
      '.bw-status-filter .bw-filters-preview-status{flex:1 1 auto;display:flex;align-items:center;justify-content:center;min-width:0;height:26px;padding-inline:1px;border-radius:999px;corner-shape:round;font-size:12px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-status-filter .bw-filters-preview-status.bw-filters-preview-on{font-weight:500;color:var(--dsw-alias-label-primary,#e6e6e6);background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}',
      '.bw-setting-row .bw-seg{max-width:100%;min-width:0}',
      '.bw-setting-head .bw-setting-label{flex:0 1 auto}',
      '.bw-settings-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));margin-bottom:2px;align-self:flex-start;width:100%;max-width:380px}',
      '.bw-settings-tab{height:30px;padding:0 12px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-size:12px;font-family:inherit;cursor:pointer}',
      '.bw-settings-tab:hover{color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-settings-tab-active{color:var(--dsw-alias-brand-primary,#5b8def);border-bottom-color:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-info{flex:none;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);display:grid;place-items:center;cursor:help;font-family:inherit}',
      '.bw-info:hover,.bw-info:focus-visible{color:var(--dsw-alias-label-primary,#e6e6e6);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.bw-info:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:1px}',
      '.bw-info-icon{width:14px;height:14px}',
      '.bw-info-glyph{font-size:11px;font-weight:700;font-style:italic;line-height:1}',
      '.bw-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:10px;background:var(--dsw-alias-border-l3,rgba(127,127,127,.3));cursor:pointer;transition:background 120ms ease}',
      '.bw-switch:hover{background:var(--dsw-alias-label-dimmed,#7a7a7a)}',
      '.bw-switch:disabled{opacity:.45;cursor:not-allowed}',
      '.bw-switch-on{background:var(--dsw-alias-brand-primary,#5b8def)}',
      '.bw-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5b8def);outline-offset:2px}',
      '.bw-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground,#fff);transition:transform 120ms ease}',
      '.bw-switch-on .bw-switch-thumb{transform:translateX(16px)}',
      '.bw-plugin-body .bw-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}',
      // Rail rhythm follows the shell: 36px controls, 12px apart, md radius,
      // primary label color.
      '.bw-rail{display:flex;flex-direction:column;align-items:center;gap:12px;padding:0}',
      '.bw-rail-btn{width:36px;height:36px;border:none;background:transparent;border-radius:var(--dsw-radius-md,9px);display:grid;place-items:center;color:var(--dsw-alias-label-primary,#e6e6e6);cursor:pointer;padding:0}',
      '.bw-rail-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.15));color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-modal-body{display:flex;flex-direction:column;gap:10px;min-width:300px;max-width:380px;box-sizing:border-box}',
      // issue #10: Modal 高度契约 — 卡片按 Modal 的 padding box 限高,超高内容滚 contentClassName 区
      // (官方 RiskConfirmation 同款范式;.dialog 为 overflow:hidden,不限高则上下被裁)
      '.bw-custom-dialog{max-height:100%}',
      '.bw-custom-scroll{min-height:0;overflow-y:auto;overscroll-behavior:contain}',
      '@supports (height:100dvh){.bw-custom-dialog{max-height:calc(100dvh - 48px)}}',
      '.bw-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary,#b8b8b8)}',
      '.bw-appearance{display:flex;flex-direction:column;gap:10px}',
      '.bw-appearance-box{margin-top:2px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.04))}',
      '.bw-hint{font-size:11px;color:var(--dsw-alias-label-quaternary,#8a8a8a);line-height:1.5;white-space:normal;word-break:break-word}',
      '.bw-modal-actions{display:flex;justify-content:flex-end;gap:8px}',
      '.bw-btn{height:28px;padding:0 14px;border-radius:6px;font-size:13px;cursor:pointer;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);font-family:inherit}',
      '.bw-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.bw-btn-primary{background:var(--dsw-alias-brand-primary,#5b8def);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.bw-btn-primary:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#5b8def))}',
      '.bw-btn:disabled{opacity:.5;cursor:default}',
'.bw-error-text{font-size:13px;color:var(--dsw-alias-state-error-primary,#f85149);word-break:break-all;max-width:380px}',
      '.bw-dialog-input-row{display:flex;gap:6px;align-items:center}',
      '.bw-glow-row{display:flex;align-items:center;gap:10px}',
      '.bw-slider{flex:1;accent-color:var(--dsw-alias-brand-primary,#5b8def);height:22px}',
      '.bw-glow-value{min-width:44px;text-align:right;font-size:12px;color:var(--dsw-alias-label-secondary,#b8b8b8);font-variant-numeric:tabular-nums}',
      '.bw-preview{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:6px;min-height:28px}',
      '.bw-preview-icon{flex:none;display:grid;place-items:center;width:20px;height:20px;color:var(--dsw-alias-label-primary,#e6e6e6)}',
      '.bw-preview-icon svg{width:18px;height:18px}',
      '.bw-preview-label{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:18px;padding:3px;margin:-3px}',
      '.bw-pulse{animation:bw-breathe 1.8s ease-in-out infinite}',
      '@keyframes bw-breathe{0%,100%{filter:drop-shadow(0 0 1px var(--bw-pulse-color));opacity:.55}50%{filter:drop-shadow(0 0 6px var(--bw-pulse-color));opacity:1}}',
      '.bw-pulse-text{animation:bw-breathe-text 1.8s ease-in-out infinite}',
      '@keyframes bw-breathe-text{0%,100%{text-shadow:0 0 1px var(--bw-pulse-color);opacity:.65}50%{text-shadow:0 0 7px var(--bw-pulse-color);opacity:1}}',
    ].join('')

    return { CSS_TEXT }
  },
})
