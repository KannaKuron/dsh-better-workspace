/**
 * dsh-better-workspace — client half (plain JavaScript, no build step).
 *
 * Registrations:
 *  1. sidebar.workspaces (priority -1): replaces the shipped workspace
 *     browser with a two-layer hierarchy — disk nesting (a workspace row
 *     nests under its nearest registered ancestor directory, the official
 *     workspace-tree semantics) plus explicit groups inside each level.
 *     The registration neither
 *     declares nor occupies the sidebar.workspaces.directoryFlow child hole:
 *     the official entry keeps the declaration and the add-workspace flow
 *     reads its occupant from the slot ledger.
 *  2. plugins.bundle.config (the Plugins panel's bundle page, keyed by
 *     package name): the settings card — the only settings seat.
 *  3. shell.overlay: choose a session group when navigation is ambiguous.
 *
 * Every require below is a dsh client baseline module (see
 * @deepseek-ai/dsh-client-web seed.ts): react, @deepseek-ai/dsh-client-store,
 * @deepseek-ai/dsh-client-ui-primitives.
 */
window.__ModuleLoader__.load({
  id: 'dsh-better-workspace',
  factory: (require) => {
    const React = require('react')
    const storeKit = require('@deepseek-ai/dsh-client-store')
    const ui = require('@deepseek-ai/dsh-client-ui-primitives')

    const E = React.createElement
    const NS = 'betterWorkspace'
    // Official transient banner (rc.1 primitives Toast; body portal,
    // self-fading). If the primitives family has no Toast, the
    // copy-session-id notice falls back to this plugin's own chip.
    const officialToast = typeof ui.Toast === 'function' ? ui.Toast : null

    /* ============================== i18n ============================== */
    // All dictionaries ship in the package-local chunk client.locales.js.
    // apply() awaits it once (require.async) before registering NS.
    let localeTables = null

    /* ============================= helpers ============================ */

    const cls = (...xs) => xs.filter(Boolean).join(' ')
    const messageOf = (reason) => (reason instanceof Error ? reason.message : String(reason))

    /**
     * The Host's refusal of a Workspace whose folder lies inside its installation
     * directory: an application update replaces that directory, so the person
     * accepts the location before the create is repeated. Matched by error name
     * because each client bundle carries its own copy of the error class.
     */
    const installationDirectoryRefusalOf = (reason) => {
      if (!reason || typeof reason !== 'object' || reason.name !== 'WorkspaceCreateError') return null
      const failure = reason.rpcError
      if (!failure || failure.code !== 'workspace/installation-directory') return null
      return failure.details && typeof failure.details.path === 'string' ? failure.details.path : ''
    }
    /** Request shape for Workspace creation, carrying the acceptance on a confirmed retry. */
    const workspaceCreateRequest = (path, accepted) => (accepted === true
      ? { path: String(path), acceptInstallationDirectory: true }
      : { path: String(path) })

    const basename = (p) => {
      if (!p) return ''
      const s = String(p).replace(/[\\/]+$/, '')
      const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'))
      return i === -1 ? s : s.slice(i + 1)
    }

    // Host-recorded title provenance (src/title-source.js). A fresh session's
    // fallback/provider title never becomes a hierarchy; only a user rename or
    // an explicit grouping action may form groups. Undefined means the host
    // projection is not there (old cold cache), so the display falls back to
    // the text heuristics below.
    const TITLE_SOURCE_KEY = 'betterWorkspace/titleSource'
    const titleSourceOf = (summary) => {
      const values = summary && summary.projectionValues
      return values && typeof values === 'object' ? values[TITLE_SOURCE_KEY] : undefined
    }
    /**
     * Plain-text splitting with the URL tail kept opaque: a bare "/" split
     * shreds URLs ("https:" → empty → host → path...), so from the first
     * "://" onward the tail is ONE leaf; text before the marker splits
     * normally at the last "/" before it. This is the FALLBACK guard —
     * whether a session title is allowed to form groups at all is decided by
     * its host-recorded provenance (see TITLE_SOURCE_KEY), not by the text.
     */
    const splitPlainSegs = (text) => {
      const s = String(text || '')
      const schemeAt = s.indexOf('://')
      if (schemeAt === -1) return s.split('/').map(x => x.trim()).filter(Boolean)
      const cut = s.lastIndexOf('/', schemeAt)
      const segs = (cut === -1 ? '' : s.slice(0, cut)).split('/').map(x => x.trim()).filter(Boolean)
      const tail = s.slice(cut + 1).trim()
      if (tail !== '') segs.push(tail)
      return segs
    }

    /**
     * A title that QUOTES an absolute path is a sentence, not a name
     * hierarchy (v0.37.2, issue #17): the host auto-titles a new session by
     * echoing its first message verbatim, so "/Users/x/repo/file.md" used to
     * shred into one fake folder per segment. Detection stays narrow on
     * purpose — a token starts at line start / whitespace with "/" (or a
     * "C:/" drive form) and carries at least one more "/" — so plain name
     * groups ("web/前端") and relative pairs ("a/b") keep splitting.
     */
    const titleQuotesPath = (text) => {
      // A path inside a PAIRED quote span is already an opaque leaf (the
      // quote parser below keeps it verbatim), so only the unquoted remainder
      // can be mistaken for a name hierarchy. "~/.dsh/..." and "./..." are
      // paths even when they carry only one slash; drive-letter paths are
      // paths by construction. A bare "https://" is not matched (it does not
      // start with a slash).
      const s = String(text || '').replace(/"[^"]*"|“[^”]*”/g, ' ')
      const re = /(?:^|\s)(?:(?:[A-Za-z]:)?\/\S+|(?:~|\.{1,2})\/\S+)/g
      let m
      while ((m = re.exec(s)) !== null) {
        const token = m[0].trim()
        if (/^[A-Za-z]:[\\/]/.test(token)) return true
        if (/^(?:~|\.{1,2})\//.test(token)) return true
        if ((token.match(/\//g) || []).length >= 2) return true
      }
      return false
    }

    /**
     * Title → hierarchy segments, QUOTE-AWARE: a PAIRED “…” (or "…") span is
     * verbatim — slashes inside quotes never split, the quotes stay part of
     * the leaf. Text outside paired spans splits through splitPlainSegs
     * (URL-tail opaque). A LONE quote character — an opener with no matching
     * closer, or a closer without an opener — is an ORDINARY character and
     * splits normally around it (0.9.1 swallowed the tail after an
     * unterminated opener; the user wants lone quotes as plain text).
     * Grouping is a pure projection, so previously shredded titles re-flow
     * on reload.
     */
    const splitTitleSegs = (title, allowGroups = true) => {
      const s = String(title || '')
      if (allowGroups === false) return s.trim() === '' ? [] : [s.trim()]
      if (titleQuotesPath(s)) return [s.trim()]
      if (!/["“]/.test(s)) return splitPlainSegs(s)
      const out = []
      let plain = ''
      let i = 0
      while (i < s.length) {
        const ch = s[i]
        if (ch === '"' || ch === '“') {
          const close = ch === '“' ? '”' : '"'
          const j = s.indexOf(close, i + 1)
          if (j === -1) { // lone opener: ordinary character, keep scanning
            plain += ch
            i += 1
            continue
          }
          const end = j + 1
          const quoted = s.slice(i, end).trim()
          // Quotes protect a slash INSIDE a leaf; they do not manufacture a
          // group out of ordinary punctuation. "受阻" in a sentence stays
          // part of the surrounding leaf (issue #19), so the pending plain
          // text is only flushed when the quoted span itself carries a slash.
          if (quoted !== '' && quoted.includes('/')) {
            for (const seg of splitPlainSegs(plain)) out.push(seg)
            plain = ''
            out.push(quoted)
          } else {
            plain += quoted
          }
          i = end
          continue
        }
        plain += ch
        i += 1
      }
      for (const seg of splitPlainSegs(plain)) out.push(seg)
      return out
    }
    /**
     * Label compatibility for titles migrated from the old "/" tree.
     * The migration turns a title prefix into explicit groups but deliberately
     * leaves the stored title untouched, so a workspace or session member can
     * show the whole legacy path ("工作/平行帮/Web") inside its own group path
     * (工作 > 平行帮). Display the LAST segment ONLY when the live group path
     * still equals that title prefix; the stored title, the row's placement
     * and every group record stay unchanged. A title that no longer matches
     * (renamed group, moved row, or a "/" the user typed after the migration)
     * renders whole.
     */
    const legacyGroupLeafOf = (title, groupNames) => {
      const raw = String(title || '')
      if (raw === '' || !Array.isArray(groupNames) || groupNames.length === 0) return raw
      const segs = splitTitleSegs(raw)
      if (segs.length !== groupNames.length + 1) return raw
      for (let i = 0; i < groupNames.length; i += 1) {
        if (segs[i] !== groupNames[i]) return raw
      }
      return segs[segs.length - 1] || raw
    }
    const normPath = (p) => splitTitleSegs(p).join('/')

    // One-shot import of the pre-v0.47 title hierarchy. The old tree was a
    // pure projection of workspace.title / session.title, so migration turns
    // each title prefix into an explicit group id and never touches the title
    // itself. Ids are deterministic so the appearance keys of the old rows can
    // be remapped without another lookup table.
    const legacyGroupHash = (text) => {
      let hash = 2166136261
      const value = String(text == null ? '' : text)
      for (let i = 0; i < value.length; i += 1) {
        hash ^= value.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
      }
      return (hash >>> 0).toString(36)
    }
    const legacyGroupId = (kind, scope, path) => (kind === 'session' ? 'sg_' : 'wg_')
      + 'legacy_' + legacyGroupHash(String(scope == null ? '' : scope) + '|' + path) + '_' + String(path).length.toString(36)
    const legacyStyleKeyOf = (kind, scope, path) => kind === 'session'
      ? 'sgroup:' + scope + '|' + path
      : 'folder:' + (scope === '' ? path : scope + '//' + path)

    /**
     * Build one migration payload from the legacy title prefixes + declared
     * empty groups of one scope. `members` are { key, title, allowGroups };
     * only titles with a real prefix yield membership. Returns groups in
     * parent-before-child order plus the old appearance key of each group.
     */
    const legacyGroupPlan = (kind, scope, declaredPaths, members, orderNamesOf) => {
      const nodes = new Map()
      const ensure = (segs) => {
        let path = ''
        for (const seg of segs) {
          path = path === '' ? seg : path + '/' + seg
          if (!nodes.has(path)) nodes.set(path, { path, name: seg, parentPath: path === seg ? '' : path.slice(0, path.length - seg.length - 1) })
        }
      }
      for (const raw of Array.isArray(declaredPaths) ? declaredPaths : []) ensure(splitTitleSegs(raw, true))
      const assignments = []
      for (const member of members || []) {
        const segs = splitTitleSegs(member.title, member.allowGroups !== false)
        if (segs.length < 2) continue
        const prefix = segs.slice(0, -1)
        ensure(prefix)
        assignments.push({ key: member.key, path: prefix.join('/') })
      }
      const groups = []
      const styleKeys = []
      const visit = (parentPath) => {
        const children = []
        for (const node of nodes.values()) if (node.parentPath === parentPath) children.push(node)
        const names = typeof orderNamesOf === 'function' ? orderNamesOf(parentPath) : null
        const rank = new Map()
        for (let i = 0; i < (names || []).length; i += 1) rank.set(names[i], i)
        children.sort((a, b) => {
          const ra = rank.has(a.name) ? rank.get(a.name) : (names && names.length ? names.length : 0)
          const rb = rank.has(b.name) ? rank.get(b.name) : (names && names.length ? names.length : 0)
          return (ra - rb) || a.name.localeCompare(b.name, 'zh')
        })
        for (let i = 0; i < children.length; i += 1) {
          const node = children[i]
          const id = legacyGroupId(kind, scope, node.path)
          const group = { id, name: node.name, parentId: parentPath === '' ? null : legacyGroupId(kind, scope, parentPath), order: i }
          if (kind === 'session') group.workspaceId = scope
          else group.scopeKey = scope
          groups.push(group)
          styleKeys.push([legacyStyleKeyOf(kind, scope, node.path), id])
          visit(node.path)
        }
      }
      visit('')
      const membersOut = []
      for (const assignment of assignments) {
        const groupId = legacyGroupId(kind, scope, assignment.path)
        membersOut.push(kind === 'session'
          ? { sessionId: assignment.key, workspaceId: scope, groupId }
          : { workspaceId: assignment.key, groupId })
      }
      return { groups, members: membersOut, styleKeys }
    }

    /**
     * Resolve one configured icon value to a glyph the LOADED primitives
     * actually export (pure). The current icon set uses stroke-weight names
     * (…Regular / …Medium) while persisted choices from older plugin releases
     * carry pixel-size suffixes (…16 / …14 / …20); strip the suffix and try
     * the current spellings so those saved choices keep rendering. Unknown
     * names degrade to ''.
     */
    const resolveIconName = (name) => {
      if (typeof name !== 'string' || name === '') return ''
      if (ui[name]) return name
      const base = name.replace(/\d+$/, '')
      if (base !== '' && base !== name) {
        if (ui[base + 'Regular']) return base + 'Regular'
        if (ui[base + 'Medium']) return base + 'Medium'
      }
      return ''
    }

    /** Render a primitives icon by name; unknown names degrade to null, never crash. */
    const icon = (name, size) => {
      const C = ui[resolveIconName(name)]
      return C ? E(C, { size: size || 16 }) : null
    }

    /**
     * Custom emoji icon: the stored value keeps an explicit prefix so an
     * arbitrary string can never be mistaken for a primitives glyph. Only a
     * single pictographic run (ZWJ sequences and skin tones included) is
     * accepted; unknown names keep degrading to no glyph as before.
     */
    const ICON_EMOJI_PREFIX = 'emoji:'
    const emojiIconValue = (value) => {
      if (typeof value !== 'string' || !value.startsWith(ICON_EMOJI_PREFIX)) return ''
      return value.slice(ICON_EMOJI_PREFIX.length)
    }
    const isEmojiIcon = (value) => emojiIconValue(value) !== ''
    const parseEmojiIcon = (raw) => {
      const text = typeof raw === 'string' ? raw.trim() : ''
      if (text === '' || text.length > 24 || /\s/.test(text)) return ''
      let pictographic = false
      for (const ch of text) {
        const cp = ch.codePointAt(0)
        if (cp === 0x200d || cp === 0xfe0e || cp === 0xfe0f || (cp >= 0x1f3fb && cp <= 0x1f3ff)) continue
        if ((cp >= 0x1f000 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x27bf)) { pictographic = true; continue }
        return ''
      }
      return pictographic ? text : ''
    }

    const FALLBACK_UNITS = { minutes: 'm', hours: 'h', days: 'd', months: 'mo', years: 'y' }
    const timeLabel = (updatedAt, now, t) => {
      if (typeof ui.relativeTime !== 'function') return ''
      const r = ui.relativeTime(updatedAt, now)
      if (!r) return ''
      if (r.unit === 'now') return t('time.now')
      const key = 'time.' + r.unit
      const out = t(key, { n: r.n })
      if (typeof out === 'string' && out !== '' && out !== key) return out
      return String(r.n) + (FALLBACK_UNITS[r.unit] || '')
    }

    // The host owns motion and hover coordination. A host without a primitive
    // keeps the same keyed rows and scroller without the optional effect.
    function WorkspaceRows({ panelId, density, showCount, highlight, treeRef, children, ...motion }) {
      const rows = ui.AnimatedRows
        ? E(ui.AnimatedRows, { ...motion, className: 'bw-list', role: 'tree' }, children)
        : E('div', { className: 'bw-list', role: 'tree', 'aria-label': motion.label }, children)
      return E('div', { className: 'bw-tree', id: panelId, ref: treeRef, 'data-sidebar-list-area': '',
        'data-bw-density': density, 'data-bw-count': showCount ? '' : undefined,
        'data-bw-current-highlight': highlight || undefined,
      }, E(ui.HoverCardGroup || 'div', { className: 'bw-tree-body' }, rows))
    }

    // Match the workspace search stream's UTF-16 limit without splitting an emoji.
    const SEARCH_QUERY_MAX_CODE_UNITS = 500
    const sanitizeSearchQuery = value => {
      const clean = value.replaceAll('\0', '')
      if (clean.length <= SEARCH_QUERY_MAX_CODE_UNITS) return clean
      const end = SEARCH_QUERY_MAX_CODE_UNITS
      return clean.slice(0, clean.codePointAt(end - 1) > 0xffff ? end - 1 : end)
    }

    function toolbarHint(label, button, options = {}) {
      if (typeof ui.Tooltip === 'function') {
        return E(ui.Tooltip, { label, side: 'bottom', delayMs: 500, portal: true, ...options }, button)
      }
      const keys = options.shortcutKeys
      const title = keys?.length ? label + ' (' + keys.join('') + ')' : label
      return React.cloneElement(button, { title: options.disabled ? undefined : title })
    }

    // Only hosts without a status channel use summary completion as an unread signal.
    const unreadOf = (statusMap, status, summary) => statusMap == null
      ? summary.completed === true : status?.completionUnread === true

    // Official visiblePendingKind: only the three
    // navigation kinds light the warning lamp; anything else a domain
    // publishes stays off the sidebar.
    const visiblePendingKind = (kind) => (kind === 'approval' || kind === 'plan-review' || kind === 'question' ? kind : undefined)

    // In-place flavor for arrays built by the caller (same bucket order).
    const pinnedPartitionInPlace = (rows) => {
      const arranged = pinnedPartition(rows)
      if (arranged !== rows) rows.splice(0, rows.length, ...arranged)
      return rows
    }

    // Official pinned-block partition (sectionMembers): placeholders first,
    // then the non-archived pinned rows, then everything else — preserving
    // each caller-side order inside every bucket.
    const pinnedPartition = (rows) => {
      if (!rows || rows.length === 0) return rows
      const blanks = []
      const pins = []
      const rest = []
      for (const row of rows) {
        if (row.pinned) pins.push(row)
        else if (row.blank) blanks.push(row)
        else rest.push(row)
      }
      if (pins.length === 0) return rows
      return [...blanks, ...pins, ...rest]
    }

    // Global and per-workspace recency share the same ordering contract:
    // current blank first, then pinned Sessions, then ordinary Sessions.
    // In flat mode this must run AFTER collecting every workspace and Ungrouped.
    const orderSessionsByRecency = (rows, currentId) => {
      const sorted = rows.slice().sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      const blank = currentId !== undefined && sorted.find((row) => row.id === currentId && row.blank)
      if (blank) {
        const at = sorted.indexOf(blank)
        if (at > 0) { sorted.splice(at, 1); sorted.unshift(blank) }
      }
      return pinnedPartition(sorted)
    }

    /**
     * Pure view filter: hide Session rows whose last update is older than the
     * configured number of days. Nothing is archived and nothing is written
     * back: the rows reappear the moment the preference returns to 0.
     *
     * Exemptions mirror limitSessionsForRender: blank placeholders, the open
     * Session, pinned rows and attention rows (running / waiting / completed)
     * never disappear; a search always shows the full list.
     */
    const filterSessionsByAge = (rows, days, currentId, searching) => {
      if (!rows || rows.length === 0 || searching || !(days > 0)) return rows || []
      const cutoff = Date.now() - days * 86400000
      return rows.filter((row) => row.blank || row.id === currentId || row.pinned
        || row.running || row.pending || row.completed || row.subagents > 0
        || !(row.updatedAt > 0) || row.updatedAt >= cutoff)
    }

    /**
     * Resolve the data-bw-current-highlight attribute for the sidebar tree and
     * the settings preview from the same preference record. Minimal ('minimal')
     * is the default unless the user explicitly enabled currentHighlight.
     */
    const currentHighlightAttrOf = (prefs) => {
      const source = prefs && typeof prefs === 'object' ? prefs : {}
      if (source.currentHighlight !== true) return 'minimal'
      const mode = String(source.currentHighlightStyle || 'accent')
      return mode === 'pill' || mode === 'tint' || mode === 'outline' ? mode : ''
    }

    const sessionTitleOf = (summary, t, rememberedTitle) => {
      if (!summary) return ''
      if (summary.blank) return t('session.new')
      if (summary.title) return String(summary.title)
      // Cold-restart window: the wire serves only the projection cache, so a
      // title that was never checkpointed (fork-born, never-checkpointed) is
      // missing for the list row even though the durable title sits in the
      // session log. A title remembered from an earlier snapshot restores the
      // "/" grouping until the session opens and the wire catches up.
      if (typeof rememberedTitle === 'string' && rememberedTitle !== '') return rememberedTitle
      // Nothing remembered: stay official. Rows.tsx displayTitle() renders
      // t('session.untitled') for an unnamed row — NEVER the host's
      // displayTitle, which falls back to the project basename and turned
      // every title-less row into a duplicate workspace name (issue #16).
      return t('session.untitled')
    }

    /**
     * Official visibility rule (0.3.x ui-workspace tree.ts sessionVisible;
     * 0.2.2-rc.x only knows subagent, which this rule already covers): subagent
     * and side children live in their parent's
     * catalog, a blank row is the provisional New Session of the current
     * selection, and archived rows follow the archived filter — 'default'
     * hides them, 'show' mixes them into their kept slots, 'only' restricts
     * the view to them.
     */
    const sessionVisible = (summary, current, archivedSet, archivedFilter) => {
      if (!summary || summary.origin === 'subagent' || summary.origin === 'side') return false
      if (summary.blank && summary.id !== current) return false
      const archived = archivedSet && archivedSet.has(summary.id)
      if (archivedFilter === 'show') return true
      if (archivedFilter === 'only') return !!archived
      return !archived
    }

    /**
     * The directory a row opens in, read from the same projections the
     * shipped tree reads (selectSessionDirectory): the live projection wins,
     * then the summary's cached projection values, then its cwd.
     */
    const sessionDirectoryOf = (list, id) => {
      if (!list || !id) return undefined
      const projected = list.projectionsBySession && list.projectionsBySession[id]
      const live = projected && projected.values ? projected.values.workingDirectory : undefined
      if (typeof live === 'string' && live !== '') return live
      const summary = list.byId ? list.byId[id] : undefined
      const cached = summary && summary.projectionValues ? summary.projectionValues.workingDirectory : undefined
      if (typeof cached === 'string' && cached !== '') return cached
      return summary && typeof summary.cwd === 'string' && summary.cwd !== '' ? summary.cwd : undefined
    }

    // Official abbreviateHomePath: POSIX home and its descendants show as
    // `~`, Windows-style paths are left alone, and no home means no change.
    const homePathOf = (path, home) => {
      if (!path || !home) return path
      const windowsPath = (value) => /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\')
      if (windowsPath(path) || windowsPath(home)) return path
      const root = String(home).replace(/\/+$/, '')
      if (!root || root === '/') return path
      const clean = String(path).replace(/\/+$/, '')
      if (clean === root) return '~'
      return clean.startsWith(root + '/') ? '~' + String(path).slice(root.length) : path
    }

    /**
     * The "open" session: the one retained under the mainView source —
     * navigation belongs to the view owner (official ui-workspace
     * tree.ts currentRowSessionId). SessionListState has no `current` field.
     *
     * Two host generations share this code path (v0.50.0):
     *  - 0.2.2-rc.x currentRowSessionId is the first mainView-retained row, and
     *    its sessionVisible only knows the `subagent` origin;
     *  - 0.3.0-rc.1 moved subagent/side sessions (and their retention) into the
     *    parent's view, so the first retained row may itself be a subagent/side
     *    row: walk parentId until a real row is reached (seen stops a cycle).
     * apply() probes which generation is running once (hostWalksParentLineage)
     * and passes the flag in; tests call the pure helper with both values.
     */
    let hostWalksParentLineage = false
    const mainSessionIdOf = (list, walksLineage) => {
      if (!list || !list.byId) return undefined
      let session = Object.values(list.byId).find(
        (row) => row && row.retainedBy && (row.retainedBy.mainView || 0) > 0,
      )
      if (!session) return undefined
      if (!walksLineage) return session.id
      const seen = new Set()
      while (
        session
        && (session.origin === 'subagent' || session.origin === 'side')
        && session.parentId !== undefined
        && !seen.has(session.id)
      ) {
        seen.add(session.id)
        const parent = list.byId[session.parentId]
        if (parent === undefined) break
        session = parent
      }
      return session ? session.id : undefined
    }

    /**
     * First-use Workspace naming, official semantics (dsh 0.1.7-rc.2:
     * api workspace-controller default-workspace.ts). The registry derives the
     * automatic first-use title from the on-disk directory name
     * ('default-workspace', language-neutral so one installation keeps one path
     * across language switches), and every shipped browser surface labels
     * exactly that title with the LOCALIZED default name — the stored title
     * itself never changes. rc.2 dropped the old `defaultWorkspace.title`
     * dictionary path and resolves the label at the display site instead;
     * mirrored here so the tree, the hero picker and the rename prefill agree
     * with the shipped browser. The copy comes from this plugin's dictionaries,
     * which cover the 19 languages the official common dictionary leaves on its
     * English fallback. Without a localized name the stored title is kept —
     * the substitution is a display layer, never a write.
     */
    const DEFAULT_WORKSPACE_TITLE = 'default-workspace'
    const withDisplayTitles = (items, localizedDefault) => {
      const list = items || []
      if (!localizedDefault) return list
      let replaced = false
      const out = list.map((workspace) => {
        if (!workspace || workspace.title !== DEFAULT_WORKSPACE_TITLE) return workspace
        replaced = true
        return Object.assign({}, workspace, { title: String(localizedDefault) })
      })
      return replaced ? out : list
    }

    // Workspace directories come from the default environment's ordered
    // resources (main directory first). Hosts without environment snapshots
    // keep the wire path of the workspace as the single directory.
    const workspaceFoldersOf = (environments, workspace) => {
      if (!workspace) return []
      const environmentsList = Array.isArray(environments) ? environments : []
      const environment = environmentsList.find((row) => row && row.environmentId === workspace.defaultEnvironmentId)
      if (environment && Array.isArray(environment.resources)) {
        const paths = []
        for (const resource of environment.resources) {
          if (!resource || resource.kind !== 'dir') continue
          const path = typeof resource.path === 'string' ? resource.path : ''
          if (path !== '' && !paths.includes(path)) paths.push(path)
        }
        if (paths.length > 0) return paths
      }
      const fallback = typeof workspace.path === 'string' && workspace.path !== ''
        ? workspace.path
        : (typeof workspace.cwd === 'string' ? workspace.cwd : '')
      return fallback ? [fallback] : []
    }
    const workspaceMainFolderOf = (environments, workspace) => workspaceFoldersOf(environments, workspace)[0] || ''

    // WorkspacePicker search semantics: fuzzy (subsequence) match on the
    // title, substring match on every directory path.
    const pickerFuzzyMatch = (needle, text) => {
      if (needle === '') return true
      let at = 0
      const haystack = String(text || '').toLowerCase()
      for (let i = 0; i < haystack.length && at < needle.length; i += 1) {
        if (haystack[i] === needle[at]) at += 1
      }
      return at === needle.length
    }
    const pickerMatches = (needle, workspace, environments) => {
      if (!workspace) return false
      const query = String(needle || '').toLowerCase()
      const title = String(workspace.title || workspace.leaf || '')
      return pickerFuzzyMatch(query, title)
        || workspaceFoldersOf(environments, workspace).some((path) => path.toLowerCase().includes(query))
    }
    /** A host-owned dictionary key read through the official translate. */
    const shellText = (t, key, params) => {
      if (typeof t !== 'function') return key
      const value = params === undefined ? t(key) : t(key, params)
      return typeof value === 'string' && value !== '' ? value : key
    }
    /** Host dictionary copy with a caller-owned fallback for a missing key. */
    const officialLabel = (t, key, params, fallback) => {
      const value = shellText(t, key, params)
      return value === key ? fallback : value
    }
    /**
     * The SHIPPED sidebar's own business face, read off the slot ledger (rc.1).
     * The shipped shortcut layer routes session search and add-workspace into a
     * private request store whose ONLY consumer is the shipped browser's own
     * effect; a seat shadowed at priority -1 never mounts that consumer, so this
     * plugin consumes the same channel instead of leaving Cmd/Ctrl+K and
     * Cmd/Ctrl+O consumed-but-dead. Same ledger-read technique as the hero
     * picker's directory-flow occupant. Every read is best-effort and gated by
     * the face's own shape: a missing requestSearch means no channel and no
     * consumption, and a hidden ledger costs the channel only.
     */
    const shippedBrowserFaceOf = (slots, ownComponent) => {
      try {
        const entries = slots.entries('sidebar.workspaces')
        for (const entry of entries || []) {
          if (!entry || entry.component === ownComponent) continue
          if (typeof entry.inject !== 'function') continue
          const face = entry.inject()
          if (face && typeof face === 'object' && typeof face.requestSearch === 'function') return face
        }
      } catch (error) {
        return null
      }
      return null
    }

    /**
     * Bind one ledger occupant's `hooks` compartment into the `use<Name>`
     * selector-hook props the slot renderer would synthesize (ui-slots
     * PropsHooks): the occupant was written against that contract, so it is
     * reproduced here — subscribe/getSnapshot captured once per source, the
     * selected value cached across renders with the optional equality — the
     * semantics of the shipped bindSnapshotSelector, whose
     * use-sync-external-store shim is not on the client baseline whitelist.
     */
    const EMPTY_SELECTION = { empty: true }
    const NOOP_SUBSCRIBE = () => () => {}
    const NOOP_SNAPSHOT = () => null
    // Optional shared-menu hooks: a host generation without one still calls a
    // hook here, so the hook order never depends on the host surface.
    const useNoSharedMenu = () => null
    // Fallback when a host shell omits usePanelInfo: selector still runs (hook order stays stable).
    const useNoPanelInfo = (selector) => selector({ activePanelId: null })
    /**
     * Subscribe one bare observable source (HostObservable: getSnapshot +
     * subscribe) without a selector. The capture is memoized so a component
     * never resubscribes across renders, and a missing source degrades to a
     * constant null instead of a conditional hook.
     */
    const useObservableSnapshot = (observable) => {
      const subscribe = React.useMemo(
        () => (observable && typeof observable.subscribe === 'function' ? (notify) => observable.subscribe(notify) : NOOP_SUBSCRIBE),
        [observable],
      )
      const getSnapshot = React.useMemo(
        () => (observable && typeof observable.getSnapshot === 'function' ? () => observable.getSnapshot() : NOOP_SNAPSHOT),
        [observable],
      )
      return React.useSyncExternalStore(subscribe, getSnapshot)
    }

    const bindSelectorHook = (observable) => {
      const subscribe = (notify) => observable.subscribe(notify)
      const getSnapshot = () => observable.getSnapshot()
      return function useSelector(selector, isEqual) {
        const selectorRef = React.useRef(selector)
        selectorRef.current = selector
        const isEqualRef = React.useRef(isEqual)
        isEqualRef.current = isEqual
        const cached = React.useRef(EMPTY_SELECTION)
        const getSelection = React.useCallback(() => {
          const next = selectorRef.current(getSnapshot())
          const previous = cached.current
          if (previous !== EMPTY_SELECTION && typeof isEqualRef.current === 'function' && isEqualRef.current(previous, next)) {
            return previous
          }
          cached.current = next
          return next
        }, [])
        return React.useSyncExternalStore(subscribe, getSelection)
      }
    }

    /** Split an inject face into plain props + `use<Name>` selector hooks. */
    const bindOccupantFace = (face) => {
      const props = {}
      if (!face || typeof face !== 'object') return props
      for (const key of Object.keys(face)) {
        if (key === 'hooks' || key === 'keyedHooks') continue
        props[key] = face[key]
      }
      const hooks = face.hooks
      if (hooks && typeof hooks === 'object') {
        for (const key of Object.keys(hooks)) {
          const observable = hooks[key]
          if (!observable || typeof observable.subscribe !== 'function' || typeof observable.getSnapshot !== 'function') continue
          props['use' + key.charAt(0).toUpperCase() + key.slice(1)] = bindSelectorHook(observable)
        }
      }
      return props
    }

    /**
     * Render one occupant the SHIPPED browser seats (module level on purpose:
     * React discipline — the occupant mounts once per row and keeps its own
     * state across our re-renders).
     */
    function ShippedSeatOccupant({ seat, ownerProps, standardProps, t, useMenuOpenState }) {
      const bound = React.useMemo(() => bindOccupantFace(seat.face), [seat])
      return E(seat.component, Object.assign({}, standardProps || null, ownerProps, bound, t ? { t } : null,
        // The menu.item slot's hookContext factory (ui-slots) hands its
        // occupants the menu open-state pair through a useMenuOpenState
        // hook; the slot renderer would inject it, our in-row menu
        // reproduces the same shape here.
        typeof useMenuOpenState === 'function' ? { useMenuOpenState } : null))
    }

    /**
     * Running subagent descendants per session (light lineage walk over
     * parent links) — a parent row keeps its "ongoing" ring while a spawned
     * subagent is still working. The client SessionSummary exposes the
     * parent as parentId.
     *
     * Only origin === 'subagent' rows are children here. An ordinary Fork
     * also records parentId (it is a fork of, not a subagent of, its parent),
     * so walking raw parent links made an idle parent breathe while its fork
     * ran — issue #18. The live SessionStatus wins over the summary's
     * (possibly stale) running flag, exactly like the shipped row status.
     */
    const subagentRunningCounts = (byId, statusMap) => {
      const children = new Map()
      for (const id of Object.keys(byId || {})) {
        const summary = byId[id]
        const parentId = summary && summary.parentId
        if (!summary || !parentId || summary.origin !== 'subagent') continue
        let list = children.get(parentId)
        if (!list) { list = []; children.set(parentId, list) }
        list.push(summary)
      }
      const countFor = (rootId) => {
        let count = 0
        const queue = (children.get(rootId) || []).slice()
        const seen = new Set([rootId])
        while (queue.length > 0) {
          const summary = queue.shift()
          if (!summary || seen.has(summary.id)) continue
          seen.add(summary.id)
          const live = statusMap && typeof statusMap.get === 'function' ? statusMap.get(summary.id) : undefined
          const running = live && live.running !== undefined ? live.running : summary.running
          if (running === true) count += 1
          const kids = children.get(summary.id)
          if (kids) for (const kid of kids) queue.push(kid)
        }
        return count
      }
      const counts = new Map()
      for (const id of Object.keys(byId || {})) counts.set(id, countFor(id))
      return counts
    }

    const EMPTY_FOLDERS = Object.freeze({})

    /**
     * Session tree inside one workspace (v0.47.0). Group membership is
     * explicit state: a group node is rendered because groups.json says it
     * exists, not because some title happens to contain "/". Empty groups are
     * therefore first-class, and a title can never create or move a group.
     *
     * Rows keep the Host workspace.sessionIds (manual) order — drag-to-reorder
     * must stay visible. showGroups=false flattens the workspace: every row
     * lands at the root with its full title, exactly like the old "no slash
     * grouping" view option.
     */
    function buildSessionTree(rows, showGroups, explicitSess, groupScope, groupOrder, groupsParam) {
      const root = { path: '', id: null, name: '', groups: [], sessions: [] }
      if (showGroups === false) {
        for (const row of rows || []) root.sessions.push({ ...row, leaf: row.title, groupId: undefined })
        return root
      }
      const groups = groupsParam || (typeof groupState === 'undefined'
        ? { sessionGroups: {}, sessionMembers: {} }
        : groupState)
      const workspaceId = groupScope == null ? '' : String(groupScope)
      const records = sessionGroupsOf(groups, workspaceId)
      const nodes = new Map()
      for (const group of records) {
        nodes.set(group.id, {
          path: group.id,
          id: group.id,
          name: group.name,
          parentId: group.parentId || null,
          groups: [],
          sessions: [],
        })
      }
      // sessionGroupsOf() is already sorted by (order, name); appending in that
      // sequence keeps every sibling level ordered without a second sort.
      for (const group of records) {
        const node = nodes.get(group.id)
        const parent = group.parentId ? nodes.get(group.parentId) : null
        if (parent) parent.groups.push(node)
        else root.groups.push(node)
      }
      for (const row of rows || []) {
        const groupId = sessionGroupIdOf(groups, row.id)
        const node = groupId ? nodes.get(groupId) : null
        const target = node || root
        // A title migrated from the old "/" tree keeps its prefix in the
        // record; the row shows only the segment below its live group path
        // while that path still matches the prefix. Renaming or moving the
        // group makes legacyGroupLeafOf fall back to the whole title.
        const groupNames = []
        let cursor = node
        let guard = 0
        while (cursor && guard < 64) {
          groupNames.unshift(String(cursor.name || ''))
          cursor = cursor.parentId ? nodes.get(cursor.parentId) : null
          guard += 1
        }
        target.sessions.push({ ...row, leaf: legacyGroupLeafOf(row.title, groupNames), groupId: groupId || undefined })
      }
      return root
    }

    /**
     * Move one id inside a flat list: before `anchor`, or to the end when the
     * anchor is missing (pure). Mirrors the host action's insertSessionBefore
     * semantics, so the browser-local fallback orders rows exactly the way the
     * host would have.
     */
    function reorderIds(ids, id, anchor) {
      const next = (ids || []).filter((x) => x !== id)
      const at = anchor === undefined ? -1 : next.indexOf(anchor)
      if (at === -1) next.push(id)
      else next.splice(at, 0, id)
      return next
    }

    const countSessionTree = (node) => node.sessions.length + node.groups.reduce((sum, group) => sum + countSessionTree(group), 0)

    /**
     * Remove session groups that would look empty only because the active view
     * filter hides every member in their subtree. A group that was created
     * without members stays visible — an empty group is a valid drop target.
     * `fullTree` is built from the filtered rows before the progressive limit,
     * so a group whose only rows sit behind "Show more" is not removed.
     */
    const hideFilteredSessionGroups = (tree, fullTree, groupState, workspaceId, allSessionIds) => {
      const state = groupState || {}
      const groups = state.sessionGroups || {}
      const hasMember = new Set()
      for (const sessionId of allSessionIds || []) {
        const groupId = sessionGroupIdOf(state, sessionId)
        const record = groupId ? groups[groupId] : null
        if (!record || record.workspaceId !== workspaceId) continue
        let cursor = groupId
        const seen = new Set()
        while (cursor && !seen.has(cursor)) {
          const current = groups[cursor]
          if (!current || current.workspaceId !== workspaceId) break
          seen.add(cursor)
          hasMember.add(cursor)
          cursor = current.parentId || null
        }
      }
      const hidden = new Set()
      const visit = (node) => {
        let count = (node.sessions || []).length
        for (const group of node.groups || []) count += visit(group)
        if (count === 0 && node.id && hasMember.has(node.id)
          && (node.groups || []).every((group) => hidden.has(group.id))) hidden.add(node.id)
        return count
      }
      visit(fullTree)
      if (hidden.size === 0) return tree
      const prune = (node) => {
        if (!node.groups || node.groups.length === 0) return node
        let changed = false
        const kept = []
        for (const group of node.groups) {
          if (hidden.has(group.id)) { changed = true; continue }
          const next = prune(group)
          if (next !== group) changed = true
          kept.push(next)
        }
        return changed ? { ...node, groups: kept } : node
      }
      return prune(tree)
    }

    const collectSessionRows = (node) => {
      const out = node.sessions.slice()
      for (const group of node.groups) out.push(...collectSessionRows(group))
      return out
    }

    const findSessionGroup = (node, path) => {
      if (node.path === path) return node
      for (const group of node.groups) {
        const hit = findSessionGroup(group, path)
        if (hit) return hit
      }
      return null
    }


    /**
     * Build the hierarchy tree. Two orthogonal layers:
     * - the DISK layer nests a workspace under its nearest registered
     *   ancestor directory (owningParentFolder semantics — workspace rows
     *   nest, no virtual nodes for paths nobody registered; a filesystem
     *   fact this UI never changes);
     * - the GROUP layer renders the explicit workspace groups persisted by
     *   the host store. Group rows are keyed by id and nest by parentId;
     *   membership is a record, not a title projection. Titles never create
     *   or move a group (v0.47.0).
     * Returns the root level { path, name, folders, workspaces }; every
     * workspace entry carries .sub — the child LEVEL nested under that
     * workspace's directory (null when it has no nested workspaces).
     * Folder identity keys (idPath) are group ids, so expansion/styling
     * state stays stable across renames and never collides between levels.
     */
    const DISK_SEP = String.fromCharCode(92) // windows backslash
    /**
     * Normalize a disk path for prefix comparison: separators to "/", trailing
     * separators stripped, and Windows drive/UNC paths case-folded. The host
     * canonicalizes realpaths, but the same directory can still arrive as
     * C:/Repo vs c:/repo; POSIX stays case-sensitive.
     */
    const normDiskPath = (p) => {
      const s = String(p || '')
      const windows = (s.length > 2 && s.charCodeAt(1) === 58 && (s.charAt(2) === '/' || s.charAt(2) === DISK_SEP))
        || (s.charAt(0) === DISK_SEP && s.charAt(1) === DISK_SEP)
      const t = windows ? s.split(DISK_SEP).join('/') : s
      let end = t.length
      while (end > 0 && t.charAt(end - 1) === '/') end -= 1
      const trimmed = t.slice(0, end)
      return windows ? trimmed.toLowerCase() : trimmed
    }
    /** Nearest registered ancestor workspace id per workspace (undefined at top level). */
    const diskParentMapOf = (items) => {
      const list = items || []
      const idByPath = new Map()
      for (const w of list) idByPath.set(normDiskPath(w.path), w.workspaceId)
      const map = new Map()
      for (const w of list) {
        const child = normDiskPath(w.path)
        let ownerPath
        let length = -1
        for (const root of idByPath.keys()) {
          if (root.length > length && child !== root && child.startsWith(root + '/')) {
            ownerPath = root
            length = root.length
          }
        }
        map.set(w.workspaceId, ownerPath !== undefined ? idByPath.get(ownerPath) : undefined)
      }
      return map
    }
    /**
     * Nearest explicit workspace preset on the ANCESTOR chain (v0.45.0).
     * Sibling name groups are not ancestors: only disk nesting carries a
     * default down. The first override wins, so an outer workspace can set
     * the default once and an inner workspace can break the link by storing
     * its own entry.
     */
    const inheritedWorkspacePresetOf = (workspaceId, parentMap, overrides) => {
      const explicit = overrides && typeof overrides === 'object' ? overrides : {}
      let cursor = parentMap ? parentMap.get(workspaceId) : undefined
      const seen = new Set()
      while (cursor !== undefined && !seen.has(cursor)) {
        seen.add(cursor)
        const preset = explicit[cursor]
        if (typeof preset === 'string' && preset !== '') return { presetId: preset, workspaceId: cursor }
        cursor = parentMap.get(cursor)
      }
      return null
    }
    /**
     * The row entry the official 'workspace' grouping mode renders.
     *
     * A raw WorkspaceView carries no `leaf`, and WorkspaceRow renders exactly
     * that field as its label (the tree path fills it while building) — so
     * handing the raw item to renderWorkspaceEntry, as v0.13 did, drew every
     * row with its icon and sessions but NO NAME AT ALL. Reported 2026-09-19.
     *
     * The label is the FULL title: this mode renders no name groups, so a "/"
     * has nothing to group into and must stay in the text.
     */
    const flatWorkspaceEntry = (workspace) => ({
      ...workspace,
      leaf: String(workspace.title || '') || basename(workspace.path) || String(workspace.workspaceId || ''),
      folderPath: '',
    })

    /** Display name of a tree folder node: explicit groups always carry a
     * name; the segs/path fallbacks keep old migrated snapshots renderable.
     */
    const folderLabelOf = (node) => String(node.name || (Array.isArray(node.segs) ? node.segs.join('/') : '') || node.path || '')

    function buildTree(items, groupMode, explicitWs, folderOrder, groupsParam) {
      const list = items || []
      // v0.47.0: explicit groups are application state. `groupMode` decides
      // both layers: 'disk' shows only official disk folders (the name layer
      // is hidden), 'disk-slash' adds explicit groups above the disk tree,
      // 'slash' drops disk nesting and keeps explicit groups at the root. The
      // disk layer itself is a filesystem fact and is never edited by the
      // plugin; the group layer never rewrites a workspace title.
      const slashOn = groupMode !== 'disk'
      const diskOn = groupMode !== 'slash'
      const groups = groupsParam || (typeof groupState === 'undefined'
        ? { workspaceGroups: {}, workspaceMembers: {} }
        : groupState)
      const diskParentOf = diskOn ? diskParentMapOf(list) : new Map()
      const childrenOf = new Map()
      for (const w of list) {
        const parent = diskParentOf.get(w.workspaceId)
        if (parent === undefined) continue
        if (!childrenOf.has(parent)) childrenOf.set(parent, [])
        childrenOf.get(parent).push(w)
      }
      const buildLevel = (wsList, idPrefix) => {
        const scopeKey = idPrefix
        const root = { path: '', id: null, name: '', folders: [], workspaces: [], scope: scopeKey }
        const records = slashOn ? workspaceGroupsOf(groups, scopeKey) : []
        const nodes = new Map()
        for (const group of records) {
          nodes.set(group.id, {
            path: group.id,
            id: group.id,
            parentId: group.parentId || null,
            name: group.name,
            folders: [],
            workspaces: [],
            idPath: group.id,
            scope: scopeKey,
          })
        }
        // Sibling order comes from workspaceGroupsOf() already sorted by
        // (order, name); appending in sequence keeps each level ordered.
        for (const group of records) {
          const node = nodes.get(group.id)
          const parent = group.parentId ? nodes.get(group.parentId) : null
          if (parent) parent.folders.push(node)
          else root.folders.push(node)
        }
        for (const workspace of wsList) {
          const subList = childrenOf.get(workspace.workspaceId)
          // The disk level this workspace OWNS — its folders file here.
          const subPrefix = (idPrefix !== '' ? idPrefix + '//' : '') + workspace.workspaceId
          const fallback = basename(workspace.path) || String(workspace.title || '') || String(workspace.workspaceId || '')
          const entry = {
            workspaceId: workspace.workspaceId,
            title: String(workspace.title || ''),
            path: String(workspace.path || ''),
            defaultEnvironmentId: workspace.defaultEnvironmentId,
            createdAt: workspace.createdAt,
            sessionIds: Array.isArray(workspace.sessionIds) ? workspace.sessionIds : [],
            // A title is a label, never a path: keep the whole string.
            leaf: String(workspace.title || '') || fallback,
            folderPath: '',
            groupId: undefined,
            subPrefix,
            sub: subList ? buildLevel(subList, subPrefix) : null,
          }
          if (!slashOn) {
            root.workspaces.push(entry)
            continue
          }
          const groupId = workspaceGroupIdOf(groups, workspace.workspaceId, scopeKey)
          const node = groupId ? nodes.get(groupId) : null
          if (node) {
            // Walk the live group path (parentId chain, never a joined name
            // lookup) so a legacy title shows only its leaf while it still
            // describes exactly these groups.
            const groupNames = []
            let cursor = node
            let guard = 0
            while (cursor && guard < 64) {
              groupNames.unshift(String(cursor.name || ''))
              cursor = cursor.parentId ? nodes.get(cursor.parentId) : null
              guard += 1
            }
            const leaf = legacyGroupLeafOf(entry.title, groupNames)
            if (leaf !== entry.title) entry.leaf = leaf
            entry.folderPath = groupId
            entry.groupId = groupId
            node.workspaces.push(entry)
          } else {
            root.workspaces.push(entry)
          }
        }
        const sortRec = (node, parentKey) => {
          // Level identity every workspace row carries into its drag payload;
          // siblings-only reorder compares it with the target's levelKey.
          for (const w of node.workspaces) w.levelKey = parentKey
          // Explicit groups are rows too, so render groups first and the bare
          // workspaces after them in registry order (no title interleaving).
          node.seq = node.folders.map((child) => ({ kind: 'folder', node: child }))
            .concat(node.workspaces.map((entry) => ({ kind: 'ws', entry })))
          for (const child of node.folders) sortRec(child, child.id)
        }
        sortRec(root, idPrefix)
        return root
      }
      const topLevel = list.filter((w) => diskParentOf.get(w.workspaceId) === undefined)
      return buildLevel(topLevel, '')
    }

    /**
     * Last-updated view option for the workspace tree: each level ranks its
     * folders and bare workspaces by the newest visible session anywhere in
     * that subtree. A workspace's activity includes its disk-nested children;
     * a folder's is its subtree maximum. Ordering is presentational only:
     * ties keep the manual registry order and the host order is never written.
     */
    function orderWorkspaceTreeByRecency(tree, activityOfWorkspace) {
      const activityOf = typeof activityOfWorkspace === 'function' ? activityOfWorkspace : () => 0
      const visit = (level) => {
        if (!level) return 0
        for (const folder of level.folders || []) visit(folder)
        for (const entry of level.workspaces || []) if (entry.sub) visit(entry.sub)
        const sequence = Array.isArray(level.seq)
          ? level.seq
          : (level.folders || []).map((node) => ({ kind: 'folder', node }))
            .concat((level.workspaces || []).map((entry) => ({ kind: 'ws', entry })))
        const scored = sequence.map((item, index) => {
          const score = item.kind === 'ws'
            ? Math.max(Number(activityOf(item.entry.workspaceId)) || 0,
              item.entry.sub ? (item.entry.sub.activityAt || 0) : 0)
            : ((item.node && item.node.activityAt) || 0)
          return { item, index, score }
        })
        scored.sort((a, b) => (b.score - a.score) || (a.index - b.index))
        level.seq = scored.map((row) => row.item)
        level.folders = level.seq.filter((row) => row.kind === 'folder').map((row) => row.node)
        level.workspaces = level.seq.filter((row) => row.kind === 'ws').map((row) => row.entry)
        level.activityAt = scored.length > 0 ? scored[0].score : 0
        return level.activityAt
      }
      if (tree) visit(tree)
      return tree
    }

    /** Flat official 'workspace' mode: the same activity rule without subtree folding. */
    function orderWorkspaceListByRecency(list, activityOfWorkspace) {
      const activityOf = typeof activityOfWorkspace === 'function' ? activityOfWorkspace : () => 0
      return (list || []).map((workspace, index) => ({
        workspace, index, score: Number(activityOf(workspace.workspaceId)) || 0,
      })).sort((a, b) => (b.score - a.score) || (a.index - b.index)).map((row) => row.workspace)
    }

    const countWorkspaces = (node) => (node.kind === 'ws'
      ? 1
      : node.workspaces.reduce((sum, w) => sum + 1 + (w.sub ? countWorkspaces(w.sub) : 0), 0)
        + node.folders.reduce((sum, f) => sum + countWorkspaces(f), 0))

    /* ============================== styles ============================ */
    // CSS ships in the package-local chunk client.styles.js. The empty
    // default keeps StyleNode renderable before the chunk resolves (or if
    // that request fails); apply() replaces it with the published text.
    let CSS_TEXT = ''
    const StyleNode = () => E('style', null, CSS_TEXT)

    /* ========================== view store =========================== */

    /**
     * The workspace NAME layer ("/" grouping) is OPT-IN as of v0.15: a fresh
     * install shows the official disk folders only, and titles render whole.
     * Hydration REPLACES the whole state and only runs when a snapshot exists,
     * so this one read separates three populations with no migration pass:
     *   true / false -> this browser already ran the 0.13 view options; honour
     *                   the user's own choice.
     *   undefined    -> a pre-0.13 snapshot. Those versions grouped by "/" by
     *                   default and had no switch to turn it off, so undefined
     *                   means "an existing tree that was built with grouping
     *                   ON". Upgrading must not silently reorganize a tree
     *                   someone already lives in: they stay ON.
     *   (a fresh install never hydrates, so init's `false` stands as-is.)
     */
    const workspaceSlashOf = (value) => value === undefined ? true : value === true

    // Issue #7 grouping strategy: 'disk' (official nesting only, default),
    // 'disk-slash' (nesting + "/" name groups — the old workspaceSlash-on),
    // 'slash' (name groups ONLY; disk nesting off). Reads migrate in place:
    // a persisted mode wins; otherwise the pre-0.21 workspaceTitleSlash
    // boolean decides, keeping the v0.15 upgrade semantics (an old snapshot
    // without the key stays grouped — workspaceSlashOf treats undefined ON).
    const workspaceGroupModeOf = (mode, legacySlash) => {
      if (mode === 'disk' || mode === 'disk-slash' || mode === 'slash') return mode
      return workspaceSlashOf(legacySlash) ? 'disk-slash' : 'disk'
    }

    // The native preview and an explicit numeric quota are separate preferences.
    const normalizeSessionLimit = (raw) => {
      if (typeof raw !== 'number' && !(typeof raw === 'string' && /^[0-9]+$/.test(raw))) return 'dsh'
      const n = Math.floor(Number(raw))
      return Number.isFinite(n) && n >= 0 ? Math.min(n, 500) : 'dsh'
    }
    const SESSION_PREVIEW_STEP = 5
    const SESSION_ATTENTION_WINDOW = 50
    // WorkspaceBrowser keeps a contiguous prefix. Blank drafts never consume a slot.
    const sessionWatermark = (rows, currentId, reveal) => {
      let mark = SESSION_PREVIEW_STEP
      let index = 0
      for (const row of rows) {
        if (row.blank) continue
        index++
        if (index > SESSION_ATTENTION_WINDOW && !reveal) break
        if (row.id === reveal || (index <= SESSION_ATTENTION_WINDOW && (row.running || row.subagents > 0
          || row.pending || row.completed || row.id === currentId))) mark = Math.max(mark, index)
      }
      return mark
    }

    const legacySessionQuota = (rows, limit, currentId, extra = 0) => {
      const keep = []
      const idle = []
      let seen = 0
      for (const row of rows) {
        if (!row.blank) seen += 1
        const attention = row.blank || row.running || row.subagents > 0 || row.pinned
          || (seen <= SESSION_ATTENTION_WINDOW && (row.pending || row.completed || row.id === currentId))
        if (attention) keep.push(row)
        else idle.push(row)
      }
      const visibleIdle = limit + extra
      if (idle.length <= visibleIdle) return { rows, hidden: 0 }
      return { rows: [...keep, ...idle.slice(0, visibleIdle)], hidden: idle.length - visibleIdle }
    }

    const limitSessionsForRender = (rows, limit, lifted, currentId, extra = 0, countActive) => {
      if (!rows || !limit || lifted) return { rows: rows || [], hidden: 0 }
      if (limit === 'dsh') {
        const mark = Math.max(extra, sessionWatermark(rows, currentId))
        let count = 0
        const visible = rows.filter(row => row.blank || ++count <= mark)
        return { rows: visible, hidden: rows.length - visible.length }
      }
      if (countActive !== true) return legacySessionQuota(rows, limit, currentId, extra)
      const protectedSession = row =>
        row.running || row.subagents > 0 || row.pinned || row.pending || row.completed || row.id === currentId
      let fill = Math.max(0, limit + extra - rows.reduce(
        (count, row) => count + (!row.blank && protectedSession(row) ? 1 : 0), 0,
      ))
      const visible = rows.filter(row => {
        if (row.blank || protectedSession(row)) return true
        if (fill === 0) return false
        fill -= 1
        return true
      })
      return { rows: visible, hidden: rows.length - visible.length }
    }

    function SessionLimitField({ limit, save, label, unlimited }) {
      const display = limit === 'dsh' ? '' : String(limit)
      const [draft, setDraft] = React.useState(display)
      React.useEffect(() => { setDraft(display) }, [display])
      const n = Number(draft)
      const valid = /^[0-9]{1,3}$/.test(draft) && Number.isInteger(n) && n >= 0 && n <= 500
      return E('div', { className: 'bw-seg bw-limit-options', role: 'group', 'aria-label': label },
        ...[['dsh', 'DSH'], [0, unlimited], [5, '5'], [10, '10'], [25, '25']].map(([value, text]) =>
          E('button', {
            key: value, type: 'button', className: cls('bw-seg-btn', limit === value && 'bw-seg-btn-active'),
            'aria-pressed': limit === value, onClick: () => { save(value); setDraft(value === 'dsh' ? '' : String(value)) },
          }, text)),
        E('input', {
          type: 'number', min: 0, max: 500, step: 1, value: draft,
          'aria-label': label, 'aria-invalid': draft !== display && !valid, placeholder: '1–500',
          onChange: event => setDraft(event.target.value),
          onBlur: () => { if (valid && n !== limit) save(n); else setDraft(display) },
          onKeyDown: event => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          },
          className: 'bw-limit-input',
        })
      )
    }

    /**
     * Normalize a declared group path: split on "/", drop blank segments (so
     * "  " and "a//b" cannot create nameless levels), trim each name. Returns
     * '' when nothing is left — the store actions treat that as "do nothing".
     */
    const declaredPathOf = (raw) => String(raw == null ? '' : raw)
      .split('/').map((s) => s.trim()).filter((s) => s !== '').join('/')

    // A cleared override follows the shipped store initializer, not the user’s live DSH store.
    const nativeViewDefaults = slots => {
      const fallback = { groupBy: 'workspace', orderBy: 'updated', archivedFilter: 'default' }
      try {
        const entry = slots.entries('sidebar.workspaces').find(row => row.children?.['sidebar.workspaces.directoryFlow'])
        const initial = entry?.store?.spec?.init?.()
        if (!initial) return fallback
        return {
          groupBy: ['workspace', 'workspace-tree', 'flat'].includes(initial.groupBy) ? initial.groupBy : fallback.groupBy,
          orderBy: ['manual', 'updated'].includes(initial.orderBy) ? initial.orderBy : fallback.orderBy,
          archivedFilter: ['default', 'show', 'only'].includes(initial.archivedFilter) ? initial.archivedFilter : fallback.archivedFilter,
        }
      } catch { return fallback }
    }

    const resolvedView = (state, defaults) => ({
      ...state,
      groupBy: state.groupBy ?? defaults.groupBy,
      orderBy: state.orderBy ?? defaults.orderBy,
      archivedFilter: state.archivedFilter ?? defaults.archivedFilter,
      treeLayout: state.treeLayout ?? (defaults.groupBy === 'flat' ? 'workspace' : defaults.groupBy),
    })

    // Release our registrations entirely so DSH owns rendering, events and future changes.
    const watchWorkspaceMode = (store, register) => {
      let active
      let release
      const sync = () => {
        const enabled = store.getSnapshot().prefs?.nativeWorkspace !== true
        if (enabled === active) return
        active = enabled
        if (enabled) release = register()
        else { release?.(); release = undefined }
      }
      sync()
      const unsubscribe = store.subscribe(sync)
      return () => { unsubscribe(); release?.() }
    }

    const createViewStore = () => storeKit.defineStore({
      // Hydration replaces this record, so selectors also supply missing defaults.
      init: () => ({ expanded: {}, sessionsExpanded: {}, sessionGroups: {}, sessionOrder: {}, prefs: { sessionLimit: 'dsh', sessionAgeDays: 0, appearance: { color: '', glow: 0, weight: 0, shadow: false, stroke: false, strokeWidth: 1, strokeColor: '#808080' }, currentHighlight: false, groupNewSessions: true, workspaceTabs: true, filterBar: true, filterStatusLights: true, tabStatusLights: true, autoOpenTabSession: true, sessionCornerLamp: true, showRowMenuButton: false, tabIcons: true, shortStatusLabels: true, tabRows: 2, expBadgeIcon: 'list', nativeWorkspace: false }, treeLayout: null, styling: {}, groupBy: null, orderBy: null, sessionPosition: 'after', archivedFilter: null, workspaceArchivedFilters: {}, workspaceGroupMode: 'disk-slash', sessionTitleSlash: true, workspaceTitleSlash: true, ungroupedOpen: true, workspaceTab: 'all', statusFilter: 'all', folders: { ws: {}, sess: {} }, folderOrder: {}, sessionGroupOrder: {} }),
      persist: 'dsh.betterWorkspace.view.v1',
      actions: {
        setExpanded: (d, key, value) => { if (!d.expanded) d.expanded = {}; d.expanded[key] = value },
        setSessionsExpanded: (d, key, value) => { if (!d.sessionsExpanded) d.sessionsExpanded = {}; d.sessionsExpanded[key] = value },
        setSessionGroupExpanded: (d, key, value) => { if (!d.sessionGroups) d.sessionGroups = {}; d.sessionGroups[key] = value },
        setPref: (d, key, value) => { if (!d.prefs) d.prefs = {}; d.prefs[key] = value },
        // Remembered sidebar scope & status filter (persisted view store): they
        // survive remounts, settings toggles and plugin upgrades. Old snapshots
        // may omit either key — the actions tolerate that and validate values.
        setWorkspaceTab: (d, value) => { d.workspaceTab = typeof value === 'string' && value !== '' ? value : 'all' },
        setStatusFilter: (d, value) => { d.statusFilter = value === 'unread' || value === 'pending' || value === 'running' || value === 'failed' ? value : 'all' },
        setStyling: (d, key, value) => { if (!d.styling) d.styling = {}; if (value === null) delete d.styling[key]; else d.styling[key] = value },
        // Browser-local session order (v0.10.2): the fallback channel when the
        // injected WorkspaceService has no insertSessionBefore. Per-workspace
        // and per-browser on purpose — the host order stays authoritative
        // wherever the action exists, and this never leaves the browser profile.
        setSessionOrder: (d, workspaceId, order) => {
          if (!d.sessionOrder || typeof d.sessionOrder !== 'object') d.sessionOrder = {}
          if (!Array.isArray(order) || order.length === 0) delete d.sessionOrder[workspaceId]
          else d.sessionOrder[workspaceId] = order.slice()
        },
        setGroupBy: (d, value) => {
          if (value === 'flat' && d.groupBy !== 'flat') d.treeLayout = d.groupBy
          d.groupBy = value
        },
        setOrderBy: (d, value) => { d.orderBy = value },
        setSessionPosition: (d, value) => { d.sessionPosition = value === 'before' ? 'before' : 'after' },
        setArchivedFilter: (d, value) => { d.archivedFilter = value == null ? null : value === 'show' || value === 'only' ? value : 'default' },
        // Per-workspace override of the archived visibility filter (v0.40.0).
        // Absent means "follow the global archivedFilter"; a stored value is
        // one of the same three literals, so sessionsOf needs no translation
        // layer. null deletes the override and restores the follow state.
        setWorkspaceArchivedFilter: (d, workspaceId, value) => {
          if (!d.workspaceArchivedFilters || typeof d.workspaceArchivedFilters !== 'object') d.workspaceArchivedFilters = {}
          if (value === 'default' || value === 'show' || value === 'only') d.workspaceArchivedFilters[workspaceId] = value
          else delete d.workspaceArchivedFilters[workspaceId]
        },
        setSessionTitleSlash: (d, value) => { d.sessionTitleSlash = value !== false },
        setWorkspaceTitleSlash: (d, value) => { d.workspaceTitleSlash = value !== false },
        // v0.21.0 tri-state grouping (issue #7). The legacy boolean rides
        // along so a plugin downgrade keeps a sane tree.
        setWorkspaceGroupMode: (d, value) => {
          d.workspaceGroupMode = value === 'slash' || value === 'disk-slash' ? value : 'disk'
          d.workspaceTitleSlash = d.workspaceGroupMode !== 'disk'
        },
        // v0.21.0 collapsible Ungrouped block (issue #6).
        setUngroupedOpen: (d, value) => { d.ungroupedOpen = value },
        // Persisted GROUP order (v0.36.4), one name list per PARENT identity
        // (a level's idPrefix for the root level, else the parent group's
        // idPath). Only sibling reorders are written here — a cross-parent
        // move is a rename, not an order change, and stays refused in the
        // drop handler. An empty list deletes the entry so the name sort
        // comes back for that parent.
        setFolderOrder: (d, parentKey, names) => {
          if (!d.folderOrder || typeof d.folderOrder !== 'object') d.folderOrder = {}
          const key = String(parentKey == null ? '' : parentKey)
          const clean = (Array.isArray(names) ? names : []).map((n) => String(n)).filter((n) => n !== '')
          if (clean.length === 0) delete d.folderOrder[key]
          else d.folderOrder[key] = clean
        },
        // Persisted SESSION-group order (v0.44.0, issue #29). Same shape as
        // folderOrder but a separate bag on purpose: the two trees key their
        // levels differently (workspace levels by idPrefix, session levels by
        // '<workspaceId>|<parent group path>'), and two bags cannot collide
        // when a workspace id happens to look like a folder path.
        setSessionGroupOrder: (d, parentKey, names) => {
          if (!d.sessionGroupOrder || typeof d.sessionGroupOrder !== 'object') d.sessionGroupOrder = {}
          const key = String(parentKey == null ? '' : parentKey)
          const clean = (Array.isArray(names) ? names : []).map((n) => String(n)).filter((n) => n !== '')
          if (clean.length === 0) delete d.sessionGroupOrder[key]
          else d.sessionGroupOrder[key] = clean
        },
        // Explicit (possibly EMPTY) groups, v0.17.0. A group has always been a
        // projection of "/" in member titles, so a group with no members simply
        // did not exist and "create a group" had nothing to write. These two
        // actions are that missing write path: a declared path renders as a
        // real row even while it holds nothing, and disappears again when the
        // user deletes it. Scope keys follow the tree's own identities —
        // workspaces live in the DISK level they belong to (folders.ws keyed by
        // the level's idPrefix: '' for the top level, '<wsId>' one disk level
        // down, '<a>//<b>' deeper), sessions live in one workspace
        // (folders.sess keyed by workspaceId). Both bags are plain path lists.
        addFolder: (d, kind, scope, path) => {
          const clean = declaredPathOf(path)
          if (clean === '') return
          if (!d.folders || typeof d.folders !== 'object') d.folders = { ws: {}, sess: {} }
          const bagKey = kind === 'session' ? 'sess' : 'ws'
          if (!d.folders[bagKey] || typeof d.folders[bagKey] !== 'object') d.folders[bagKey] = {}
          const bag = d.folders[bagKey]
          const key = String(scope == null ? '' : scope)
          const cur = Array.isArray(bag[key]) ? bag[key].slice() : []
          if (cur.indexOf(clean) === -1) cur.push(clean)
          bag[key] = cur
        },
        // Deleting a declared group takes its declared DESCENDANTS with it —
        // "a", "a/b" and "a/b/c" are one branch, and leaving the children
        // behind would resurrect the parent as an implicit row.
        removeFolder: (d, kind, scope, path) => {
          const clean = declaredPathOf(path)
          if (clean === '') return
          if (!d.folders || typeof d.folders !== 'object') return
          const bag = d.folders[kind === 'session' ? 'sess' : 'ws']
          if (!bag || typeof bag !== 'object') return
          const key = String(scope == null ? '' : scope)
          const cur = Array.isArray(bag[key]) ? bag[key] : []
          const prefix = clean + '/'
          const next = cur.filter((p) => p !== clean && p.indexOf(prefix) !== 0)
          if (next.length === 0) delete bag[key]
          else bag[key] = next
        },
      },
    })

    /* ========================= title cache store ====================== */

    // Cold-restart title fallback. The host list serves titles only from the
    // persisted projection cache: sessions that never wrote a checkpoint —
    // and every fork-born (seeded) session, which the list skips entirely —
    // come back after a restart with title absent and displayTitle already
    // degraded to the workspace basename (dsh displayTitleOf: title → cwd
    // basename → id). The durable titles live on in each session's log, but
    // nothing reads a log for a cheap list row. This store remembers the
    // last REAL wire title per session id (learned only from snapshots where
    // summary.title exists — never from displayTitle, which is basename
    // degraded in exactly the window being patched), so the tree restores
    // the "/" grouping until the wire catches up. 0.9.6: plain module
    // state with one debounced whole-file save per real change batch
    // (issue #1: per-session reactive-store dispatches cost O(sessions)
    // immer produces per snapshot tick and froze large installs). Same-
    // value scans allocate nothing; entries evict oldest-at past the hard
    // cap. A stale remembered title (renamed
    // elsewhere, cleared browser storage) self-heals the moment the wire
    // carries the truth again; a missing entry just leaves today's fallback.
    const TITLE_CACHE_LIMIT = 3000
    const TITLE_CACHE_KEEP = 2400
    const TITLE_CACHE_KEY = 'dsh.betterWorkspace.titles.v1'
    const titleCache = { byId: {} }
    let titleSaveTimer = null
    const loadTitleCache = () => {
      try {
        const raw = localStorage.getItem(TITLE_CACHE_KEY)
        if (raw !== null) {
          const parsed = JSON.parse(raw)
          if (parsed && typeof parsed.byId === 'object' && parsed.byId !== null) titleCache.byId = parsed.byId
        }
      } catch (e) { /* storage unavailable/corrupt: cold start without cache */ }
    }
    const scheduleTitleSave = () => {
      clearTimeout(titleSaveTimer)
      titleSaveTimer = setTimeout(() => {
        try { localStorage.setItem(TITLE_CACHE_KEY, JSON.stringify(titleCache)) } catch (e) {}
      }, 200)
    }
    // One plain-object batch pass per snapshot (issue #1). Unchanged scans
    // cost one loop with zero allocation; only real changes mark dirty;
    // eviction runs once per changed batch followed by ONE debounced save.
    // v0.47.0: titles are plain labels. The cache only feeds the cold-restart
    // fallback window, so it records the wire title verbatim and never grafts
    // prefixes (the old "/" grouping hack is gone).
    const rememberAllTitles = (list) => {
      if (!list || !list.byId) return false
      const byId = titleCache.byId
      const now = Date.now()
      let changed = false
      for (const id of Object.keys(list.byId)) {
        const summary = list.byId[id]
        if (!summary || summary.blank) continue
        const title = summary.title
        if (typeof title !== 'string' || title === '') continue
        const prev = byId[id]
        if (prev && prev.title === title && prev.display === undefined) continue
        // Legacy entries may still carry a display grafted by an older
        // version; rewriting the record drops it on the next snapshot.
        byId[id] = { title: title, at: now }
        changed = true
      }
      if (!changed) return false
      const keys = Object.keys(byId)
      if (keys.length > TITLE_CACHE_LIMIT) {
        keys.sort((a, b) => ((byId[a] && byId[a].at) || 0) - ((byId[b] && byId[b].at) || 0))
        for (let i = 0; i < keys.length - TITLE_CACHE_KEEP; i++) delete byId[keys[i]]
      }
      scheduleTitleSave()
      return true
    }

    /* ================== host settings (per profile) =================== */

    // The browser localStorage view store stays the rendering source: every
    // write goes to BOTH stores (local action for immediate echo, and this
    // profile's ConfigForm for durable persistence). There is no pull or
    // mirror path — the local snapshot is authoritative at render time.
    let prefsScopeRef = null
    // Only fields that exist in the host Config schema are writable there.
    const HOST_CONFIG_FIELDS = new Set(['statusPulse', 'styling', 'appearance'])
    const scopeSet = (field, value) => {
      const scope = prefsScopeRef
      if (!scope || typeof scope.set !== 'function') return Promise.resolve(false)
      try {
        return Promise.resolve(scope.set(field, value)).then(
          (ok) => ok !== false,
          (error) => {
            console.warn('[dsh-better-workspace] host settings write failed: ' + field, error)
            return false
          },
        )
      } catch (error) {
        console.warn('[dsh-better-workspace] host settings write threw: ' + field, error)
        return Promise.resolve(false)
      }
    }
    const HAS_USE_SYNC_EXTERNAL_STORE = typeof React.useSyncExternalStore === 'function'

    /* ============== workspace default-preset overrides ============== */

    // Explicit overrides are runtime state, not configuration: the host owns
    // one JSON document under $DSH_HOME/storages/better-workspace/ and exposes
    // it through two POST routes. This cache is only the live browser copy.
    const PRESET_API = '/api/better-workspace/presets'
    const EMPTY_WORKSPACE_PRESETS = Object.freeze({})
    let workspacePresetOverrides = EMPTY_WORKSPACE_PRESETS
    let workspacePresetLoad = null
    const workspacePresetListeners = new Set()
    const notifyWorkspacePresetOverrides = () => {
      for (const listener of Array.from(workspacePresetListeners)) {
        try { listener() } catch { /* one stale subscriber must not stop the rest */ }
      }
    }
    const publishWorkspacePresetOverrides = (map) => {
      workspacePresetOverrides = map && typeof map === 'object' && !Array.isArray(map) ? map : EMPTY_WORKSPACE_PRESETS
      notifyWorkspacePresetOverrides()
    }
    const getWorkspacePresetOverrides = () => workspacePresetOverrides
    // A worker carrier may expose transport.fetch because it has no same-origin
    // page to reach the host; the ordinary web/desktop page uses the browser's
    // own fetch against the same relative URL. __DSH_TRANSPORT__ carries no
    // ConnectionHandle here — connection.fetch.register is the HOST-side route
    // registrar, used by registerWorkspacePresetApi on the other half.
    const presetRequest = async (method, payload) => {
      const init = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload || {}),
      }
      let response
      try {
        const transport = globalThis.__DSH_TRANSPORT__
        response = transport && typeof transport.fetch === 'function'
          ? await transport.fetch(`${PRESET_API}/${method}`, init)
          : await fetch(`${PRESET_API}/${method}`, init)
      } catch (error) {
        throw new Error('preset store unreachable: ' + (error instanceof Error ? error.message : String(error)))
      }
      let body = null
      try { body = await response.json() } catch { body = null }
      if (body === null || body.ok !== true) {
        throw new Error(body && body.error && body.error.message ? body.error.message : `HTTP ${response.status}`)
      }
      return body.value || {}
    }
    const loadWorkspacePresetOverrides = () => {
      if (workspacePresetLoad !== null) return workspacePresetLoad
      workspacePresetLoad = presetRequest('list', {}).then((value) => {
        publishWorkspacePresetOverrides(value.overrides)
        return workspacePresetOverrides
      }, (error) => {
        console.warn('[dsh-better-workspace] workspace preset store read failed', error)
        workspacePresetLoad = null
        return workspacePresetOverrides
      })
      return workspacePresetLoad
    }
    const subscribeWorkspacePresetOverrides = (listener) => {
      workspacePresetListeners.add(listener)
      void loadWorkspacePresetOverrides()
      return () => { workspacePresetListeners.delete(listener) }
    }
    const useWorkspacePresetOverrides = () => {
      React.useEffect(() => { void loadWorkspacePresetOverrides() }, [])
      if (!HAS_USE_SYNC_EXTERNAL_STORE) return workspacePresetOverrides
      return React.useSyncExternalStore(subscribeWorkspacePresetOverrides, getWorkspacePresetOverrides)
    }
    const persistWorkspacePresetOverride = (workspaceId, presetId) => presetRequest('set', {
      workspaceId,
      presetId: typeof presetId === 'string' && presetId !== '' ? presetId : null,
    }).then((value) => {
      publishWorkspacePresetOverrides(value.overrides)
      return true
    }, (error) => {
      console.warn('[dsh-better-workspace] workspace preset store write failed', error)
      return false
    })

    /* ================= explicit groups (v0.47.0) ================== */

    // Groups are application state hosted in one plugin-owned document
    // ($DSH_HOME/storages/better-workspace/groups.json). The browser keeps a
    // live copy for rendering and sends every change through the host so two
    // windows of the same profile converge. Titles are NOT part of this
    // protocol: a "/" in a name is plain text.
    const GROUP_API = '/api/better-workspace/groups'
    const EMPTY_GROUP_STATE = Object.freeze({
      version: 1,
      revision: 0,
      sessionGroups: {},
      sessionMembers: {},
      workspaceGroups: {},
      workspaceMembers: {},
      migration: {},
    })
    let groupState = EMPTY_GROUP_STATE
    let groupLoad = null
    const groupListeners = new Set()
    const notifyGroups = () => {
      for (const listener of Array.from(groupListeners)) {
        try { listener() } catch { /* one stale subscriber must not stop the rest */ }
      }
    }
    const publishGroupState = (snapshot) => {
      if (snapshot && snapshot.revision < groupState.revision) return
      groupState = snapshot && typeof snapshot === 'object' && snapshot.sessionGroups
        ? snapshot
        : EMPTY_GROUP_STATE
      notifyGroups()
    }
    const getGroupState = () => groupState
    const groupRequest = async (method, payload) => {
      const init = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload || {}),
      }
      let response
      try {
        const transport = globalThis.__DSH_TRANSPORT__
        response = transport && typeof transport.fetch === 'function'
          ? await transport.fetch(`${GROUP_API}/${method}`, init)
          : await fetch(`${GROUP_API}/${method}`, init)
      } catch (error) {
        throw new Error('group store unreachable: ' + (error instanceof Error ? error.message : String(error)))
      }
      let body = null
      try { body = await response.json() } catch { body = null }
      if (body === null || body.ok !== true) {
        throw new Error(body && body.error && body.error.message ? body.error.message : `HTTP ${response.status}`)
      }
      return body.value || {}
    }
    const loadGroupState = () => {
      if (groupLoad !== null) return groupLoad
      groupLoad = groupRequest('snapshot', {}).then((value) => {
        publishGroupState(value.snapshot)
        return groupState
      }, (error) => {
        console.warn('[dsh-better-workspace] group store read failed', error)
        groupLoad = null
        return groupState
      })
      return groupLoad
    }
    const subscribeGroupState = (listener) => {
      groupListeners.add(listener)
      void loadGroupState()
      return () => { groupListeners.delete(listener) }
    }
    const useGroupState = () => {
      React.useEffect(() => { void loadGroupState() }, [])
      if (!HAS_USE_SYNC_EXTERNAL_STORE) return groupState
      return React.useSyncExternalStore(subscribeGroupState, getGroupState)
    }
    const applyGroupOps = (ops) => {
      if (!Array.isArray(ops) || ops.length === 0) return Promise.resolve(true)
      return groupRequest('mutate', { ops }).then((value) => {
        publishGroupState(value.snapshot)
        return true
      }, (error) => {
        console.warn('[dsh-better-workspace] group store write failed', error)
        return false
      })
    }
    const migrateGroupState = (payload) => groupRequest('migrate', payload).then((value) => {
      if (value.snapshot) publishGroupState(value.snapshot)
      return value
    }, (error) => {
      console.warn('[dsh-better-workspace] group migration failed', error)
      return null
    })

    // Group rows are identified by id, never by a joined path. Sibling order
    // is the persisted `order` field; names are only a tiebreaker.
    const groupOrderCompare = (a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name), 'zh')
    const sessionGroupsOf = (state, workspaceId) => {
      const out = []
      for (const [id, group] of Object.entries((state && state.sessionGroups) || {})) {
        if (group && group.workspaceId === workspaceId) out.push({ ...group, id })
      }
      return out.sort(groupOrderCompare)
    }
    const workspaceGroupsOf = (state, scopeKey) => {
      const out = []
      for (const [id, group] of Object.entries((state && state.workspaceGroups) || {})) {
        if (group && group.scopeKey === scopeKey) out.push({ ...group, id })
      }
      return out.sort(groupOrderCompare)
    }
    // Use explicit membership even for collapsed groups and filtered-out rows.
    const groupArchiveIds = (state, workspace, root, archived) => {
      const groups = state.sessionGroups
      if (!workspace || !groups[root] || groups[root].workspaceId !== workspace.workspaceId) return []
      const children = new Map()
      for (const [id, group] of Object.entries(groups)) {
        if (group.workspaceId !== workspace.workspaceId) continue
        if (!children.has(group.parentId)) children.set(group.parentId, [])
        children.get(group.parentId).push(id)
      }
      const subtree = new Set([root])
      for (const parent of subtree) {
        for (const child of children.get(parent) || []) subtree.add(child)
      }
      return [...new Set(workspace.sessionIds)].filter(id => {
        const member = state.sessionMembers[id]
        return member && member.workspaceId === workspace.workspaceId && subtree.has(member.groupId) && !archived.has(id)
      })
    }

    // The Host only accepts individual sessions or a whole workspace. Never stop running work.
    const archiveGroupMembers = async (ids, stillMember, archive) => {
      const result = { done: 0, active: 0, failed: 0 }
      for (const id of ids) {
        if (!stillMember(id)) continue
        try {
          await archive(id)
          result.done++
        } catch (error) {
          if (error?.rpcError?.code === 'workspace/session-active') result.active++
          else result.failed++
        }
      }
      return result
    }

    const sessionGroupIdOf = (state, sessionId) => {
      const member = state && state.sessionMembers ? state.sessionMembers[sessionId] : undefined
      return member && state.sessionGroups && state.sessionGroups[member.groupId] ? member.groupId : undefined
    }
    // A restored selection and a reused draft are not new conversations.
    // Remember only the initial inventory and navigated ids, not every list tick.
    const createSessionTracker = () => {
      let seen = null
      let previousId
      return (ready, ids, currentId, blank, enabled) => {
        if (!ready) { seen = null; previousId = undefined; return null }
        if (!seen) {
          seen = new Set(ids)
          if (currentId) seen.add(currentId)
        }
        if (!currentId) { previousId = undefined; return null }
        const fresh = blank && enabled && !seen.has(currentId)
        const request = fresh ? { sessionId: currentId, previousId } : null
        seen.add(currentId)
        previousId = currentId
        return request
      }
    }

    const newSessionGroupPlan = (state, workspace, request) => {
      const { sessionId, previousId } = request
      const { workspaceId, sessionIds } = workspace
      if (!sessionIds.includes(sessionId) || state.sessionMembers[sessionId]) return null
      const groups = sessionGroupsOf(state, workspaceId)
      if (!groups.length) return null
      const previous = previousId && state.sessionMembers[previousId]
      const inherited = previous?.workspaceId === workspaceId && sessionIds.includes(previousId)
        && groups.find(group => group.id === previous.groupId)
      const target = inherited || (groups.length === 1 ? groups[0] : null)
      return { workspaceId, sessionId, groupId: target ? target.id : null }
    }

    const placeNewSession = async (plan, groupId, actions) => {
      const { workspaceId, sessionId } = plan
      const ok = await applyGroupOps([{ type: 'assignSession', workspaceId, sessionId, groupId, onlyIfUngrouped: true }])
      if (!ok) return false
      const state = getGroupState()
      const visited = new Set()
      let id = sessionGroupIdOf(state, sessionId)
      while (id && !visited.has(id) && state.sessionGroups[id]?.workspaceId === workspaceId) {
        visited.add(id)
        actions.setSessionGroupExpanded(workspaceId + '|' + id, true)
        id = state.sessionGroups[id].parentId
      }
      return true
    }

    // The drag source carries its group from the rendered row, but a drop
    // target is looked up in the FLAT host order — that row has no groupId.
    // Reading membership here (rather than target.groupId) is what keeps a
    // drop inside a nested group from being mistaken for a cross-group move
    // into the root (issue #46). With the group layer off the rendered rows
    // are flat, so the drop is a pure reorder and must not assign membership.
    const sessionDragGroupIdOf = (state, sessionSlash, sessionId) => (
      sessionSlash === false ? undefined : sessionGroupIdOf(state, sessionId)
    )
    const workspaceGroupIdOf = (state, workspaceId, scopeKey) => {
      const member = state && state.workspaceMembers ? state.workspaceMembers[workspaceId] : undefined
      if (!member) return undefined
      const group = state.workspaceGroups ? state.workspaceGroups[member.groupId] : undefined
      if (!group || group.scopeKey !== scopeKey) return undefined
      return member.groupId
    }

    // One group id resolves to exactly one record: session groups carry
    // workspaceId, workspace groups carry scopeKey. Everything below works on
    // ids so a rename never changes where a row lives.
    const groupRecordOf = (state, id) => {
      if (!state || !id) return null
      return (state.sessionGroups && state.sessionGroups[id])
        || (state.workspaceGroups && state.workspaceGroups[id])
        || null
    }
    const groupKindOf = (state, id) => {
      if (!state || !id) return null
      if (state.sessionGroups && state.sessionGroups[id]) return 'session'
      if (state.workspaceGroups && state.workspaceGroups[id]) return 'workspace'
      return null
    }
    const groupScopeOf = (state, id) => {
      const record = groupRecordOf(state, id)
      if (!record) return null
      return record.workspaceId !== undefined ? record.workspaceId : record.scopeKey
    }
    const groupParentOf = (state, id) => {
      const record = groupRecordOf(state, id)
      return record ? (record.parentId || null) : null
    }
    const groupIsDescendantOf = (state, id, ancestorId) => {
      let current = id
      const seen = new Set()
      while (current && !seen.has(current)) {
        if (current === ancestorId) return true
        seen.add(current)
        current = groupParentOf(state, current)
      }
      return false
    }
    const siblingGroupIdsOf = (state, kind, scope, parentId) => {
      const bag = kind === 'session' ? state.sessionGroups : state.workspaceGroups
      const out = []
      for (const [id, group] of Object.entries(bag || {})) {
        if (!group) continue
        const groupScope = kind === 'session' ? group.workspaceId : group.scopeKey
        if (groupScope !== scope) continue
        if ((group.parentId || null) !== (parentId || null)) continue
        out.push({ ...group, id })
      }
      return out.sort(groupOrderCompare).map((group) => group.id)
    }
    let groupIdSeed = 0
    const newGroupId = (kind) => {
      groupIdSeed += 1
      const rand = Math.random().toString(36).slice(2, 8)
      return (kind === 'session' ? 'sg_' : 'wg_') + Date.now().toString(36) + '_' + groupIdSeed.toString(36) + rand
    }

    // rc.1: the shared context menu owns the popup, so its captured target
    // (not our local ctx) decides which row keeps the open state. Capability
    // probing stays inside the callbacks — if the optional service is absent,
    // the hook degrades to a stable null.
    // Late-arriving shared menu: the row highlight subscribes to face.active,
    // but the face itself can be adopted AFTER the first render (soft inject).
    // A tiny module-level revision bus re-renders those rows once, so the
    // highlight starts following the official target without waiting for an
    // unrelated store tick.
    const menuFaceListeners = new Set()
    const subscribeMenuFace = (listener) => {
      menuFaceListeners.add(listener)
      return () => { menuFaceListeners.delete(listener) }
    }
    const notifyMenuFace = () => {
      for (const listener of Array.from(menuFaceListeners)) {
        try { listener() } catch { /* one stale row must not stop the rest */ }
      }
    }
    const useActiveContextMenu = (faceOf) => {
      const [, bumpFace] = React.useState(0)
      React.useEffect(() => {
        if (typeof faceOf === 'function' && faceOf()) return undefined
        return subscribeMenuFace(() => bumpFace((value) => value + 1))
      }, [])
      const face = typeof faceOf === 'function' ? faceOf() : null
      const active = face && face.active
      return HAS_USE_SYNC_EXTERNAL_STORE
        ? React.useSyncExternalStore(
          (onChange) => (active && typeof active.subscribe === 'function' ? active.subscribe(onChange) : () => {}),
          () => {
            try { return active && typeof active.getSnapshot === 'function' ? active.getSnapshot() : null } catch { return null }
          },
        )
        : null
    }

    // Shared write wrappers: local action first (immediate echo + fallback
    // store), then the durable per-profile write computed from the CURRENT
    // rendered values.
    const makeSharedWrites = (actions, stylingMap) => ({
      setStyling: (key, value) => {
        if (actions && typeof actions.setStyling === 'function') actions.setStyling(key, value)
        const next = { ...stylingMap }
        if (value === null) delete next[key]
        else next[key] = value
        scopeSet('styling', next)
      },
      /**
       * Auto-assignment writes SEVERAL keys in one pass (every new item of a
       * snapshot). The host write is derived from the rendered snapshot, so
       * writing them one by one would leave the host copy holding only the
       * last one — batch them into a single local+host update instead.
       * @param entries - `[key, value]` pairs; null values delete.
       */
      setStylingMany: (entries) => {
        if (!Array.isArray(entries) || entries.length === 0) return
        if (actions && typeof actions.setStyling === 'function') {
          for (const entry of entries) actions.setStyling(entry[0], entry[1])
        }
        const next = { ...stylingMap }
        for (const entry of entries) {
          if (entry[1] === null) delete next[entry[0]]
          else next[entry[0]] = entry[1]
        }
        scopeSet('styling', next)
      },
    })

    /* ==================== directory-picker capability ================== */

    // The host composes exactly ONE directory-picking backend
    // (@deepseek-ai/dsh-host-directory-picker-auto): a loopback-only webserver
    // bind on a display-bearing host gets `native` — one OS chooser on the
    // HOST's own screen — while every other bind (all-interfaces/LAN, SSH,
    // headless) gets `browse`, whose wire verbs are list/createDirectory ONLY
    // and whose `pick` is refused BY DESIGN with `directory-picker/unavailable`
    // ("... needs the native capability; the composed picker serves browse").
    // v0.16.0: the sidebar no longer draws its own in-app browser. The browse
    // backend SHIPS one (dsh-client-ui-directory-picker-browse, mounted as a
    // host+surface pair, its client half registering into both directory-flow
    // holes) — but it can only be RENDER-AUTHORIZED by the entry that
    // DECLARED the child hole (the shipped WorkspaceBrowser), and a child
    // declaration is exclusive, so shadowing that seat forfeits that
    // authorization for good (ui-renderer: "not declared by this entry's
    // children").
    // v0.28.0: that gap no longer punts browse hosts to the empty-state page.
    // The shipped occupant registers into BOTH holes (the sidebar hole
    // included), so the sidebar reads its component off the slot ledger —
    // the v0.22.0 hero read, third use of the shipped-occupant pattern — and
    // renders it with its own owner conversation. A native Host still gets
    // the official OS chooser; a ledger that hides the entry keeps the
    // add-guide pointer as the floor. The probe stays: it decides which of
    // the two this page gets, and a refused pick still classifies the
    // backend.
    const pickerState = { kind: 'unknown', probe: null, api: null }
    /**
     * True for the refusal a Host serving the OTHER capability throws: the wire
     * code when the caller still carries it, the Host's fixed sentence
     * otherwise (uiWorkspace.pickDirectory wraps the RPC failure in a plain
     * Error, so the code is gone by the time the flow sees it).
     */
    const pickerRefusal = (error) => {
      if (error && typeof error === 'object' && error.rpcError
        && error.rpcError.code === 'directory-picker/unavailable') return true
      const message = messageOf(error)
      return message.indexOf('needs the native capability') !== -1
        || message.indexOf('directory-picker/unavailable') !== -1
    }
    /**
     * Directory-flow occupants that understand remote-host selection accept
     * optional `initialTab` / `initialMachineId` request props (dsh-remote's
     * DirPicker). Official occupants (DirectoryFlowOutlet, native/browse
     * providers) only read the owner conversation, so only forward the extra
     * props to an occupant whose registered component shape supports them.
     */
    const flowEntrySupportsRemote = (entry) => {
      if (!entry || !entry.component) return false
      const options = entry.options && typeof entry.options === 'object' ? entry.options : null
      if (options && options.id === 'dsh-remote') return true
      if (entry.module === 'dsh-remote' || entry.registrant === 'dsh-remote') return true
      let target = entry.component
      try {
        if (typeof target !== 'function' && target && typeof target === 'object' && typeof target.type === 'function') target = target.type
        if (typeof target !== 'function') return false
        const source = Function.prototype.toString.call(target)
        return source.indexOf('initialTab') !== -1 || source.indexOf('initialMachineId') !== -1
      } catch (error) {
        return false
      }
    }
    /** Optional request props for a machine-aware directory-flow occupant; null for any other entry. */
    const flowRequestPropsOf = (entry, request) => {
      if (!flowEntrySupportsRemote(entry) || !request || typeof request !== 'object') return null
      const props = {}
      if (typeof request.initialTab === 'string' && request.initialTab !== '') props.initialTab = request.initialTab
      if (typeof request.initialMachineId === 'string' && request.initialMachineId !== '') props.initialMachineId = request.initialMachineId
      return Object.keys(props).length > 0 ? props : null
    }
    /** Imperative drop-feedback target for a drag `over` descriptor: row key + CSS classes to toggle. */
    const dropVisualOf = (over) => {
      if (!over || typeof over !== 'object') return null
      if (over.kind === 'session') {
        return {
          key: 'session:' + over.target,
          classes: over.half === 'before' ? ['bw-drop-before'] : over.half === 'after' ? ['bw-drop-after'] : [],
        }
      }
      if (over.kind === 'sgroup') {
        const key = 'sg-' + over.workspaceId + '|' + over.target
        if (over.zone === 'before') return { key, classes: ['bw-slot-above'] }
        if (over.zone === 'after') return { key, classes: ['bw-slot-below'] }
        return { key, classes: ['bw-drop-into', 'bw-drop-into-strong'] }
      }
      if (over.kind === 'folder') {
        const key = 'f-' + over.target
        if (over.zone === 'before') return { key, classes: ['bw-slot-above'] }
        if (over.zone === 'after') return { key, classes: ['bw-slot-below'] }
        return { key, classes: ['bw-drop-into', 'bw-drop-into-strong'] }
      }
      if (over.kind === 'workspace') {
        const classes = []
        if (over.half === 'before') classes.push('bw-slot-above')
        else if (over.half === 'after') classes.push('bw-slot-below')
        if (over.folderLift) classes.push('bw-drop-into', 'bw-drop-into-strong')
        return { key: 'workspace:' + over.target, classes }
      }
      if (over.kind === 'ws-root') {
        return { key: 'workspace:' + over.target, classes: ['bw-drop-into', 'bw-drop-into-strong'] }
      }
      if (over.kind === 'tab') return { key: 'tab:' + over.target, attr: 'data-bw-drop-key', classes: ['bw-drop-into-strong'] }
      if (over.kind === 'newgroup') {
        return { key: 'newgroup', attr: 'data-bw-drop-key', classes: ['bw-drop-into-strong'] }
      }
      return null
    }
    /**
     * Resolve which backend this page's Host composes. `list` succeeds exactly
     * on `browse` and is refused with the capability code on `native`, so one
     * call answers both worlds without ever opening a chooser or creating a
     * directory. An unclassified failure (a carrier still connecting at boot)
     * is NOT cached: the next open re-probes, and the flow falls back to trying
     * the chooser itself.
     */
    const pickerCapabilityNow = () => {
      if (pickerState.kind !== 'unknown') return Promise.resolve(pickerState.kind)
      if (pickerState.probe !== null) return pickerState.probe
      const api = pickerState.api
      if (!api || typeof api.listDirectory !== 'function') return Promise.resolve('unknown')
      const probe = Promise.resolve()
        .then(() => api.listDirectory(undefined, undefined))
        .then(
          () => 'browse',
          (error) => (pickerRefusal(error) ? 'native' : 'unknown'),
        )
      pickerState.probe = probe.then((kind) => {
        if (kind === 'unknown') { pickerState.probe = null; return kind }
        pickerState.kind = kind
        return kind
      })
      return pickerState.probe
    }

    /* ============================ flow dialog ========================= */

    const BTN = (props) => (
      ui.Button
        ? E(ui.Button, props)
        : E('button', { type: 'button', className: cls('bw-btn', props.variant === 'primary' && 'bw-btn-primary'), onClick: props.onClick, disabled: props.disabled }, props.children)
    )

    function TextDialog({ title, hint, initial, confirmLabel, onConfirm, onClose, t }) {
      const [value, setValue] = React.useState(initial)
      const inputRef = React.useRef(null)
      React.useEffect(() => { if (inputRef.current) { inputRef.current.focus(); inputRef.current.select() } }, [])
      const commit = () => onConfirm(value)
      return E(ui.Modal, {
        open: true,
        onClose,
        closeLabel: t('close'),
        title,
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: onClose }, t('cancel')),
          E(BTN, { variant: 'primary', onClick: commit }, confirmLabel || t('confirm')),
        ),
      },
        E('div', { className: 'bw-modal-body' },
          E('div', { className: 'bw-field' },
            E('input', {
              ref: inputRef,
              className: 'bw-input',
              value,
              onChange: (e) => setValue(e.target.value),
              onKeyDown: (e) => { if (e.key === 'Enter') commit() },
            }),
            hint ? E('div', { className: 'bw-hint' }, hint) : null,
          ),
        ),
        StyleNode(),
      )
    }

    // Exact state machine + Modal spec mirror of official WorkspaceDialogs.tsx
    // (ui-workspace rows/WorkspaceDialogs.tsx is not exported nor mounted in
    // shell.overlay when our plugin shadows WorkspaceBrowser). Uses official
    // 'workspace' dictionary copy + tone="warning" + two outline buttons with
    // red delete label + deleting lock + inline error + commit-list settle.
    function WorkspaceDeleteDialog({ request, workspaces, deleteWorkspace, onSettle, t, ot }) {
      const [deleting, setDeleting] = React.useState(false)
      const [committedId, setCommittedId] = React.useState(null)
      const [err, setErr] = React.useState(null)
      React.useEffect(() => {
        if (committedId === null || (workspaces || []).some(w => w && w.workspaceId === committedId)) return
        setDeleting(false)
        setCommittedId(null)
        onSettle()
      }, [committedId, workspaces, onSettle])
      const closeDelete = () => { if (deleting) return; setErr(null); onSettle() }
      const confirmDelete = () => {
        if (deleting || typeof deleteWorkspace !== 'function') return
        setDeleting(true)
        setCommittedId(null)
        setErr(null)
        Promise.resolve(deleteWorkspace(request.workspaceId)).then(() => {
          setCommittedId(request.workspaceId)
        }, (reason) => {
          setDeleting(false)
          setErr(reason instanceof Error ? reason.message : String(reason))
        })
      }
      const wt = (key, params, fallback) => {
        if (typeof ot === 'function') {
          try { const v = ot(key, params); if (typeof v === 'string' && v !== '' && v !== key) return v } catch { /* fallback */ }
        }
        return fallback
      }
      const titleText = wt('delete.workspace', undefined, t('ws.delete.title'))
      const descText = wt('delete.desc', { name: request.displayTitle }, t('ws.delete.body', { name: request.displayTitle }))
      const closeText = wt('close', undefined, t('close'))
      const cancelText = wt('cancel', undefined, t('cancel'))
      const deleteText = wt('delete', undefined, t('menu.delete'))
      const pendingText = wt('delete.pending', undefined, titleText)
      return E(ui.Modal, {
        open: true,
        onClose: closeDelete,
        closeLabel: closeText,
        tone: 'warning',
        title: titleText,
        description: descText,
        footer: E(React.Fragment, null,
          E(BTN, { variant: 'outline', disabled: deleting, onClick: closeDelete }, cancelText),
          E(BTN, {
            variant: 'outline',
            className: 'bw-delete-action',
            style: { color: deleting ? undefined : 'var(--dsw-alias-state-error-primary)' },
            disabled: deleting,
            onClick: confirmDelete,
          }, deleteText),
        ),
      },
        deleting ? E('div', { role: 'status', style: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } }, pendingText) : null,
        err !== null ? E('div', { role: 'alert', style: { marginTop: '8px', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' } }, err) : null,
      )
    }

    function ConfirmDialog({ title, body, confirmLabel, onConfirm, onClose, t }) {
      return E(ui.Modal, {
        open: true,
        onClose,
        closeLabel: t('close'),
        title,
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: onClose }, t('cancel')),
          E(BTN, { variant: 'primary', onClick: onConfirm }, confirmLabel || t('confirm')),
        ),
      }, E('div', { className: 'bw-modal-body' }, E('div', { className: 'bw-hint' }, body)), StyleNode())
    }

    /**
     * Ask before adding a folder inside the Host's installation directory, which an
     * application update replaces as a whole. Choosing again reopens the directory
     * flow when the folder came from it; otherwise Cancel stands in its place.
     */
    function InstallationDirectoryDialog({ chooseAgain, flowAvailable, onProceed, onChooseAgain, onDecline, t }) {
      return E(ui.Modal, {
        open: true,
        onClose: onDecline,
        closeLabel: t('close'),
        title: t('installationDirectory.title'),
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: onProceed }, t('installationDirectory.proceed')),
          chooseAgain
            ? E(BTN, { variant: 'primary', disabled: !flowAvailable, onClick: onChooseAgain }, t('installationDirectory.chooseAgain'))
            : E(BTN, { variant: 'primary', onClick: onDecline }, t('cancel')),
        ),
      }, E('div', { className: 'bw-modal-body', 'data-bw-installation-directory': '' },
        E('div', { className: 'bw-hint' }, t('installationDirectory.body')),
      ), StyleNode())
    }

    // Observe the host's actual main selection, including keyboard and header
    // actions, without taking ownership of navigation or key bindings.
    function NewSessionGrouping({ useSessions, useWorkspaces, localStore, t }) {
      const { useStore, actions } = localStore()
      const enabled = useStore(s => s.prefs?.groupNewSessions !== false && s.sessionTitleSlash !== false && s.groupBy !== 'flat')
      const ready = useSessions(s => s.phase === 'ready')
      const [seeded, setSeeded] = React.useState(false)
      const ids = useSessions(s => seeded ? null : s.ids)
      const currentId = useSessions(s => mainSessionIdOf(s, hostWalksParentLineage))
      const blank = useSessions(s => {
        const row = s.byId?.[currentId]
        return row?.blank === true && !row.parentId && !row.origin && row.retainedBy?.mainView > 0
      })
      const workspace = useWorkspaces(s => {
        if (!enabled || !blank || s.phase !== 'ready' || s.archivedSessionIds?.includes(currentId)) return null
        return s.items.find(item => item.sessionIds.includes(currentId))
      })
      const tracker = React.useRef(null)
      const [request, setRequest] = React.useState(null)
      React.useEffect(() => {
        if (!tracker.current) tracker.current = createSessionTracker()
        const next = tracker.current(ready, ids, currentId, blank, enabled)
        setSeeded(ready)
        // The host may create a blank while restoring a window before its first gesture.
        if (next && !next.previousId && globalThis.navigator?.userActivation?.hasBeenActive === false) return
        setRequest(old => next || (ready && enabled && blank && old?.sessionId === currentId ? old : null))
      }, [ready, ids, currentId, blank, enabled])
      if (!ready || !enabled || !workspace || request?.sessionId !== currentId) return null
      const onClose = () => setRequest(active => active === request ? null : active)
      return E(NewSessionDestination, { key: currentId, request, workspace, actions, t, onClose })
    }

    function NewSessionDestination({ request, workspace, actions, t, onClose }) {
      const state = useGroupState()
      const [plan, setPlan] = React.useState(null)
      const [error, setError] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const workspaceId = workspace.workspaceId
      React.useEffect(() => {
        let cancelled = false
        // Read once per creation: another window may have added or removed groups.
        groupRequest('snapshot', { newSessionId: request.sessionId }).then(async ({ snapshot, skip }) => {
          if (cancelled) return
          if (skip) { onClose(); return }
          actions.setSessionsExpanded(workspaceId, true)
          if (snapshot.revision > getGroupState().revision) publishGroupState(snapshot)
          const next = newSessionGroupPlan(getGroupState(), workspace, request)
          if (!next) { onClose(); return }
          if (!next.groupId) { setPlan(next); return }
          const saved = await placeNewSession(next, next.groupId, actions)
          if (cancelled) return
          if (saved) onClose()
          else setError(true)
        }).catch(reason => {
          if (!cancelled) { console.warn('[dsh-better-workspace] session grouping unavailable', reason); setError(true) }
        })
        return () => { cancelled = true }
      }, [workspaceId, request])
      if (!plan && !error) return null
      if (!plan) return officialToast
        ? E(officialToast, { text: t('group.autoFailed'), onDone: onClose })
        : E('button', { type: 'button', className: 'bw-toast', onClick: onClose }, t('group.autoFailed'))
      if (plan.workspaceId !== workspaceId || state.sessionMembers[plan.sessionId]) return null
      const pick = async id => {
        if (busy) return
        setBusy(true)
        if (await placeNewSession(plan, id, actions)) onClose()
        else { setBusy(false); setError(true) }
      }
      const rows = []
      const append = (node, path) => {
        for (const child of node.groups) {
          const names = [...path, child.name]
          const label = names.join(' › ')
          rows.push(E('button', {
            type: 'button', key: child.id, title: label, 'aria-label': label, disabled: busy,
            'data-modal-autofocus': rows.length === 0 ? '' : undefined,
            className: 'bw-gn-row bw-destination', style: { paddingLeft: 10 + Math.min(8, path.length) * 14 },
            onClick: () => pick(child.id),
          }, E('span', { className: 'bw-gn-label' }, label)))
          append(child, names)
        }
      }
      append(buildSessionTree([], true, null, workspaceId, null, state), [])
      if (!rows.length) return null
      return E(ui.Modal, {
        open: true, title: t('group.chooseSession'), closeLabel: t('close'),
        description: workspace.title || workspace.path || t('workspace.defaultName'),
        onClose: () => { if (!busy) onClose() },
        footer: E(BTN, { variant: 'outline', disabled: busy, onClick: onClose }, t('group.ungrouped')),
      }, StyleNode(),
        E('div', { className: 'bw-gn-tree', 'aria-busy': busy }, rows),
        busy ? E('progress', { 'aria-label': t('group.chooseSession') }) : null,
        error ? E('div', { className: 'bw-error-text', role: 'alert' }, t('group.saveFailed')) : null)
    }

    /** Create a named group under an explicitly chosen parent. */
    function GroupNewDialog(props) {
      const { kinds, initialKind, treeOf, label, onConfirm, onClose, t } = props
      const [kind, setKind] = React.useState(initialKind)
      const [picked, setPicked] = React.useState(null)
      const [openKeys, setOpenKeys] = React.useState({})
      const [name, setName] = React.useState('')
      const [error, setError] = React.useState('')
      const plan = treeOf(kind)
      const toggle = (id) => setOpenKeys((prev) => ({ ...prev, [id]: !prev[id] }))
      const pick = (node) => { if (node.pickable === false) return; setPicked(node); setError('') }
      const submit = () => {
        const clean = String(name).trim()
        if (clean === '') { setError(t('group.new.empty')); return }
        if (!picked) { setError(plan.hint); return }
        onConfirm(kind, picked.scope, picked.parentId || '', clean)
      }
      const renderNodes = (list, depth) => {
        const out = []
        for (const node of list) {
          const hasKids = node.children.length > 0
          // The first level opens by default: the root row is a header ("pick a
          // workspace"), so a collapsed tree would show the user a header and
          // nothing to pick. Deeper levels stay closed until asked for.
          const expanded = openKeys[node.id] === true || (depth === 0 && openKeys[node.id] !== false)
          out.push(E('div', {
            key: 'n-' + node.id,
            className: cls('bw-gn-row', node.pickable === false && 'bw-gn-row-hold', node.kind === 'new' && 'bw-gn-row-new', picked && picked.id === node.id && 'bw-gn-row-on'),
            style: { paddingLeft: 6 + depth * 14 },
            role: 'treeitem',
            'aria-selected': picked && picked.id === node.id ? 'true' : 'false',
            onClick: () => pick(node),
          },
            hasKids ? E('button', {
              type: 'button',
              className: cls('bw-gn-twist', expanded && 'bw-gn-twist-open'),
              tabIndex: -1,
              'aria-label': node.label,
              onClick: (e) => { e.stopPropagation(); toggle(node.id) },
            }, E('span', { className: 'bw-chevron' })) : E('span', { className: 'bw-gn-twist' }),
            E('span', { className: 'bw-gn-icon' },
              node.kind === 'new' ? icon('IconPlusOutline16', 15)
                : node.kind === 'ws' ? icon('IconFolderOpen16', 15)
                  : icon('IconFolderClose16', 15)),
            E('span', { className: 'bw-gn-label' }, node.label),
          ))
          if (hasKids && expanded) out.push(...renderNodes(node.children, depth + 1))
        }
        return out
      }
      return E(ui.Modal, {
        open: true,
        onClose,
        closeLabel: t('close'),
        title: label,
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: onClose }, t('cancel')),
          E(BTN, { variant: 'primary', onClick: submit }, t('confirm')),
        ),
      },
        E('div', { className: 'bw-modal-body' },
          kinds.length > 1 ? E('div', { className: 'bw-seg', role: 'radiogroup', 'aria-label': t('group.new.title') },
            kinds.map((layer) => E('button', {
              key: layer, type: 'button', role: 'radio', 'aria-checked': kind === layer ? 'true' : 'false',
              className: 'bw-seg-btn',
              onClick: () => {
                if (layer === kind) return
                setKind(layer); setPicked(null); setError('')
              },
            }, layer === 'session' ? t('group.new.sess') : t('group.new.ws'))),
          ) : null,
          E('div', { className: 'bw-gn-hint' }, plan.hint || t('group.new.where')),
          E('div', { className: 'bw-gn-tree', role: 'tree', 'aria-label': t('group.new.where') },
            plan.nodes.length > 0 ? renderNodes(plan.nodes, 0) : E('div', { className: 'bw-gn-empty' }, t('group.new.noWorkspace'))),
          E('div', { className: 'bw-field' },
            E('input', {
              className: 'bw-input bw-gn-input',
              value: name,
              autoFocus: true,
              placeholder: t('group.new.placeholder'),
              'aria-label': t('group.new.placeholder'),
              onChange: (e) => { setName(e.target.value); setError('') },
              onKeyDown: (e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit() },
            }),
          ),
          error !== '' ? E('div', { className: 'bw-error-text', role: 'alert' }, error) : null,
        ),
      )
    }

    function MenuPicker({ options, value, onPick, placeholder, chevronOnly, title, t }) {
      const [open, setOpen] = React.useState(false)
      const list = Array.isArray(options) ? options : []
      let current = null
      for (const option of list) { if (String(option.value) === String(value)) { current = option; break } }
      const chevron = icon('IconChevronDownOutline14', 14)
      return E(ui.Menu, {
        open,
        onClose: () => { setOpen(false) },
        items: list.map((option) => ({ id: String(option.value), label: String(option.label) })),
        selectedId: current === null ? undefined : String(current.value),
        onSelect: (id) => { setOpen(false); onPick(id) },
        align: 'start',
        dense: true,
        portal: true,
        className: cls('bw-menu-block', chevronOnly && 'bw-menu-inline'),
        anchor: E('button', {
          type: 'button',
          className: cls('bw-select', chevronOnly && 'bw-select-icon'),
          title: title === undefined ? undefined : title,
          onClick: () => setOpen(v => !v),
        },
          chevronOnly ? null : E('span', { className: 'bw-select-label' }, current === null ? (placeholder || '') : String(current.label)),
          E('span', { className: 'bw-select-chevron' }, chevron || '\u25be')),
      })
    }

    // Existing destinations are selected by id; typed names are always literal.
    function GroupDialog({ options, onConfirm, onClose, t }) {
      const [picked, setPicked] = React.useState(undefined)
      const [value, setValue] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const name = value.trim()
      const selected = options.find(row => row.id === picked)
      const canSubmit = !busy && (!!selected || !!name)
      const commit = async () => {
        if (!canSubmit) return
        setBusy(true)
        try {
          if (await onConfirm(selected ? { id: selected.id } : { name })) { onClose(); return }
        } catch { /* Keep the selection available for retry. */ }
        setBusy(false); setFailed(true)
      }
      return E(ui.Modal, {
        open: true, title: t('group.move.title'), closeLabel: t('close'),
        onClose: () => { if (!busy) onClose() },
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', disabled: busy, onClick: onClose }, t('cancel')),
          E(BTN, { variant: 'primary', disabled: !canSubmit, onClick: commit }, t('confirm')),
        ),
      }, StyleNode(),
        E('div', { className: 'bw-modal-body' },
          options.length ? E('div', { className: 'bw-gn-tree', role: 'group', 'aria-label': t('group.pick') },
            options.map(row => E('button', {
              key: row.id === null ? 'root' : 'group:' + row.id, type: 'button', disabled: busy,
              className: cls('bw-gn-row bw-destination', selected === row && 'bw-gn-row-on'),
              'aria-pressed': selected === row, title: row.label,
              onClick: () => { setPicked(row.id); setValue(''); setFailed(false) },
            }, E('span', { className: 'bw-gn-label' }, row.label))),
          ) : E('div', { className: 'bw-gn-hint' }, t('group.move.empty')),
          E('input', {
            className: 'bw-input bw-gn-input', value, autoFocus: !options.length, disabled: busy,
            placeholder: t('group.new.independent'), 'aria-label': t('group.new.independent'),
            onChange: e => { setValue(e.target.value); setPicked(undefined); setFailed(false) },
            onKeyDown: e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit() },
          }),
          failed ? E('div', { className: 'bw-error-text', role: 'alert' }, t('group.saveFailed')) : null,
        ),
      )
    }

    /**
     * "Change workspace default preset" (v0.32.0): a workspace's default
     * preset IS the agentPreset projection of its standing BLANK session, so
     * this dialog reads the preset roster (the same remote channel the
     * official hero chip reads) and swaps that blank's composition. Without a
     * blank the workspace follows the GLOBAL default — say so instead of
     * promising an edit; a host refusal surfaces inline with its own reason.
     * applyPreset is null exactly when no blank exists (or the face is
     * absent); the roster is a feature-probed plugin-side read.
     */
    /* BUILT-IN preset id → this plugin's dictionary key. Mirrors the official
     * display fold (agent-preset-registry display.ts isBuiltInPreset: built-ins
     * publish NO name) because that registry package is not on the client boot
     * graph and cannot be required here. Custom presets keep their authored
     * name; the id itself is the last-resort fallback. `cordis` stays mapped for
     * hosts that still ship that built-in. Host-follow: delete this fold and
     * require the official one once it ships on the boot graph. */
    const BUILT_IN_PRESET_LABEL_KEYS = {
      standard: 'presetStandardName',
      chat: 'presetChatName',
      ptc: 'presetAgentName',
      minimal: 'presetMinimalName',
      cordis: 'presetCordisName',
    }
    const presetDisplayLabel = (row, t) => {
      if (row && row.name === undefined && BUILT_IN_PRESET_LABEL_KEYS[row.id] !== undefined) return t(BUILT_IN_PRESET_LABEL_KEYS[row.id])
      return (row && row.name) || (row && row.id) || ''
    }
    /**
     * The host refuses to recompose a standing blank whose scope key was
     * already bound and then disposed ("dsh-scope: scope key is already bound
     * to a parent"). The workspace override is still saved and applies to the
     * next New Session; only this immediate blank switch is impossible, so the
     * dialog reports a non-blocking notice instead of a failed edit.
     */
    const presetBlankSwitchStale = (result) => {
      const refusal = result && typeof result.refusal === 'string' ? result.refusal : ''
      return refusal.indexOf('scope key is already bound to a parent') !== -1
    }

    const WS_PRESET_INHERIT = '__inherit__'
    function WorkspacePresetDialog({
      applyPreset, saveOverride, hasBlank, loadRoster,
      ownOverride, inheritedPreset, inheritedFromName,
      onApplied, onClose, t,
    }) {
      const menuReady = typeof ui.Menu === 'function'
      const [status, setStatus] = React.useState('loading') // loading | ready | error
      const [rows, setRows] = React.useState([])
      const [picked, setPicked] = React.useState('')
      const [errorText, setErrorText] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      React.useEffect(() => {
        if (typeof loadRoster !== 'function') { setStatus('error'); setErrorText(t('wsPreset.loadFailed')); return undefined }
        let alive = true
        Promise.resolve().then(loadRoster).then((roster) => {
          if (!alive) return
          if (!roster || !roster.ok) {
            setStatus('error')
            setErrorText(roster && roster.error ? String(roster.error) : t('wsPreset.loadFailed'))
            return
          }
          // Selector discipline (official preset picker): broken rows drop.
          const list = (Array.isArray(roster.presets) ? roster.presets : [])
            .filter((row) => row && row.id && row.broken !== true)
          setRows(list)
          // The default selection is the workspace's OWN override when it has
          // one, otherwise the inherit row. That row is never empty: an empty
          // selector (the pre-inheritance dialog with no standing draft) is
          // exactly what this version removes.
          setPicked(ownOverride || WS_PRESET_INHERIT)
          setStatus('ready')
        }, (reason) => {
          if (!alive) return
          setStatus('error')
          setErrorText(reason instanceof Error ? reason.message : String(reason || t('wsPreset.loadFailed')))
        })
        return () => { alive = false }
      }, [])
      const nameOf = (id) => {
        for (const row of rows) { if (row.id === id) return presetDisplayLabel(row, t) }
        return id
      }
      const globalDefaultId = (() => {
        for (const row of rows) { if (row.isDefault === true) return row.id }
        return undefined
      })()
      // A stale ancestor override (its preset was deleted) falls back to the
      // global default, matching the host's resolution fallback.
      const knownInherited = inheritedPreset && rows.some((row) => row.id === inheritedPreset)
      const effectiveInherited = knownInherited ? inheritedPreset : globalDefaultId
      const inheritLabel = inheritedFromName
        ? t('wsPreset.inheritFrom', { name: inheritedFromName })
        : t('wsPreset.inheritGlobal')
      const inheritOption = {
        value: WS_PRESET_INHERIT,
        label: inheritLabel + (effectiveInherited ? ' (' + nameOf(effectiveInherited) + ')' : ''),
      }
      // A stale override (its preset was deleted) still has to be visible so
      // the selector never falls back to an empty value; choosing the inherit
      // row is the way out.
      const staleOwn = ownOverride && !rows.some((row) => row.id === ownOverride)
        ? [{ value: ownOverride, label: nameOf(ownOverride) }]
        : []
      const options = [inheritOption].concat(staleOwn, rows.map((row) => ({
        value: row.id,
        label: presetDisplayLabel(row, t) + (row.isDefault ? ' (' + t('wsPreset.globalDefault') + ')' : ''),
      })))
      const currentLine = ownOverride
        ? t('wsPreset.current') + ': ' + nameOf(ownOverride) + ' · ' + t('wsPreset.ownOverride')
        : effectiveInherited
          ? (inheritedFromName
            ? t('wsPreset.inheritedFrom', { name: inheritedFromName })
            : t('wsPreset.globalDefault')) + ': ' + nameOf(effectiveInherited)
          : t('wsPreset.currentUnknown')
      const unchanged = picked === (ownOverride || WS_PRESET_INHERIT)
      const commit = () => {
        if (busy || !picked || unchanged) { onClose(); return }
        setBusy(true)
        setErrorText('')
        const run = async () => {
          if (picked === WS_PRESET_INHERIT) {
            const saved = await saveOverride(null)
            if (saved && saved.ok === false) return { ok: false, refusal: saved.error }
            // Reset also switches a standing blank to the inherited value so
            // the current draft already matches what the next New Session
            // would use. No blank → nothing to prepare; clearing the override
            // is the whole reset.
            if (hasBlank !== false && typeof applyPreset === 'function' && effectiveInherited) {
              const result = await applyPreset(effectiveInherited)
              if (!result || result.ok !== true) {
                if (presetBlankSwitchStale(result)) {
                  console.warn('[dsh-better-workspace] reset saved, but the standing draft kept its preset:', result.refusal)
                  return { ok: true, cleared: true, blankStale: true }
                }
                return { ok: false, refusal: result && result.refusal }
              }
            }
            return { ok: true, cleared: true }
          }
          const saved = await saveOverride(picked)
          if (saved && saved.ok === false) return { ok: false, refusal: saved.error }
          const result = await applyPreset(picked)
          if (!result || result.ok !== true) {
            if (presetBlankSwitchStale(result)) {
              console.warn('[dsh-better-workspace] override saved, but the standing draft kept its preset:', result.refusal)
              return { ok: true, preset: picked, blankStale: true }
            }
            return { ok: false, refusal: result && result.refusal }
          }
          return { ok: true, preset: picked }
        }
        Promise.resolve().then(run).then((result) => {
          if (result && result.ok) {
            onApplied(result.cleared === true, result.blankStale === true)
            onClose()
            return
          }
          setBusy(false)
          setErrorText(result && result.refusal ? String(result.refusal) : t('wsPreset.loadFailed'))
        }, (reason) => {
          setBusy(false)
          setErrorText(reason instanceof Error ? reason.message : String(reason || t('wsPreset.loadFailed')))
        })
      }
      return E(ui.Modal, {
        open: true,
        onClose,
        closeLabel: t('close'),
        title: t('wsPreset.title'),
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: onClose, disabled: busy }, t('cancel')),
          E(BTN, { variant: 'primary', onClick: commit, disabled: busy || !picked || unchanged }, t('confirm')),
        ),
      },
        E('div', { className: 'bw-modal-body' },
          status === 'error' ? E('div', { className: 'bw-error-text', role: 'alert' }, errorText) : null,
          status === 'ready' ? (
            rows.length === 0
              ? E('div', { className: 'bw-hint' }, t('wsPreset.empty'))
              : E('div', { className: 'bw-field' },
                menuReady
                  ? E(MenuPicker, { options, value: picked, onPick: setPicked, t })
                  : E('select', {
                    className: 'bw-input',
                    value: picked,
                    onChange: (e) => setPicked(e.target.value),
                  }, options.map((option) => E('option', { key: option.value, value: option.value }, option.label))),
              )
          ) : null,
          E('div', { className: 'bw-hint' }, currentLine),
          hasBlank === false ? E('div', { className: 'bw-hint' }, t('wsPreset.createHint')) : null,
          status === 'ready' && errorText !== ''
            ? E('div', { className: 'bw-error-text', role: 'alert' }, errorText)
            : null,
        ),
        StyleNode(),
      )
    }

    /**
     * Render crash insurance: dsh boots all-or-nothing (one failed entry
     * fails the whole web boot) and React unmounts the root on an uncaught
     * render error — so our registrations render behind this boundary and a
     * bug degrades to "region renders nothing", never a blank application.
     */
    class QuietBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      static getDerivedStateFromError() {
        return { failed: true }
      }
      componentDidCatch(error, info) {
        console.error('[dsh-better-workspace] render error (region degraded to empty)', error, info)
      }
      render() {
        return this.state.failed ? null : this.props.children
      }
    }




    /* ============================== rows ============================== */

    /** Folder glyph variants from the primitives family (solid / outline / hidden). */
    /**
     * Custom icon value → glyph: legacy slots (solid/outline/none) or any
     * primitives icon name, resolved through resolveIconName so a value
     * persisted before a host renamed its icon set still renders something.
     */
    const iconOf = (mode, expanded) => {
      if (!mode || mode === 'none') return null
      if (mode === 'solid') return icon(expanded ? 'IconFolderOpen16' : 'IconFolderClose16')
      if (mode === 'outline') return icon('IconFolderOpenOutline16')
      const emoji = emojiIconValue(mode)
      if (emoji !== '') return E('span', { className: 'bw-icon-emoji', 'aria-hidden': 'true' }, emoji)
      return icon(resolveIconName(mode))
    }

    const colorToRgb = (hex) => {
      if (!hex) return null
      const m = /^#?([0-9a-fA-F]{6})$/.exec(hex)
      if (!m) return null
      const v = parseInt(m[1], 16)
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
    }
    const rgbToHex = (r, g, b) => '#' + [r, g, b]
      .map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')

    /* ---------- auto palette slots + theme resolution (v0.25.0, pure) ---------- */
    /**
     * Two palettes, one slot table — the "auto color" of a row is stored as the
     * SLOT TOKEN (`auto:3`), never as a hex. Rendering resolves it against the
     * live theme, so a theme flip re-colours every auto-assigned row with no
     * migration and no rewrite of stored data (the profile's host settings copy
     * carries the token, and the live theme paints it). Manual colours stay
     * plain hex and are never touched.
     *
     * APPEND-ONLY, like ICON_CHOICES: a stored token must keep
     * resolving forever, so never reorder or delete a slot (an out-of-range index
     * clamps to slot 0 rather than rendering nothing).
     *
     * Contrast rule: each slot's LIGHT colour clears WCAG **4.5 (normal-text AA)**
     * against the measured light row surface, and each slot's DARK colour clears
     * 4.5 against the measured dark row surface. Backgrounds are not guesses —
     * they were read off a live instance (see CHANGELOG v0.25.0): light
     * `--dsw-alias-bg-base` #ffffff with a hover/current overlay around #f7f8fa,
     * dark base #151517 with tokens up to #2c2c2e. The pairs below are computed
     * against the CONSERVATIVE ends (#ebedf0 light, #2c2c2e dark), which is why
     * the numbers in the comments sit above 5.0 — on the real surfaces they are
     * higher still. Change a hex ⇒ re-run the contrast test in tests/smoke.mjs.
     */
    const AUTO_COLOR_SLOTS = [
      { name: 'red', light: '#c40d00', dark: '#ff7369' }, // h=4   5.26 / 5.25
      { name: 'amber', light: '#965000', dark: '#f08000' }, // h=32  5.20 / 5.17
      { name: 'lime', light: '#496e00', dark: '#74ad00' }, // h=80  5.10 / 5.12
      { name: 'green', light: '#007330', dark: '#00b54b' }, // h=145 5.12 / 5.12
      { name: 'teal', light: '#006e65', dark: '#00b0a1' }, // h=175 5.24 / 5.13
      { name: 'cyan', light: '#006a85', dark: '#00abd6' }, // h=192 5.27 / 5.17
      { name: 'sky', light: '#0065ad', dark: '#24a4ff' }, // h=205 5.17 / 5.20
      { name: 'blue', light: '#0055e8', dark: '#669eff' }, // h=218 5.17 / 5.24
      { name: 'indigo', light: '#5938ff', dark: '#a28fff' }, // h=250 5.21 / 5.25
      { name: 'violet', light: '#8700fc', dark: '#c480ff' }, // h=272 5.21 / 5.23
      { name: 'magenta', light: '#b50097', dark: '#ff59e3' }, // h=310 5.25 / 5.17
      { name: 'pink', light: '#c40052', dark: '#ff69a7' }, // h=335 5.16 / 5.20
      { name: 'grey', light: '#5e6268', dark: '#9b9ea4' }, // h=220 5.23 / 5.19
    ]
    /** The values the shuffle bag draws — slot tokens, not colours. */
    const AUTO_COLOR_TOKENS = AUTO_COLOR_SLOTS.map((slot, index) => 'auto:' + index)
    const AUTO_TOKEN_RE = /^auto:(\d+)$/
    const isAutoColorToken = (value) => typeof value === 'string' && AUTO_TOKEN_RE.test(value)
    /**
     * Token → hex for one theme. `dark` is explicit so the same function serves
     * rendering (live flag), tests (both themes) and the pickers (preview).
     */
    const resolveAutoColor = (token, dark) => {
      const match = AUTO_TOKEN_RE.exec(typeof token === 'string' ? token : '')
      if (!match) return ''
      const index = Number(match[1])
      // Append-only table: an unknown index clamps to slot 0 instead of painting
      // an invalid CSS colour (a row must never end up colourless by accident).
      const slot = AUTO_COLOR_SLOTS[index] || AUTO_COLOR_SLOTS[0]
      if (!slot) return ''
      return dark === true ? slot.dark : slot.light
    }
    /** Any stored colour value → the hex to paint: tokens resolve, hexes pass. */
    const resolveColorValue = (value, dark) => {
      if (typeof value !== 'string' || value === '') return ''
      return isAutoColorToken(value) ? resolveAutoColor(value, dark === undefined ? autoThemeDarkNow() : dark) : value
    }
    /* ---------- end of the auto palette slot block ---------- */


    /* ------------------- appearance: defaults + outline ------------------- */

    // Text outline. Width and color are DERIVED, never hand-picked: an outline
    // only helps when it contrasts with the label, and the label color is
    // whatever the theme — or a background plugin's light/dark switch — hands
    // us at that moment. contrastStrokeColor() reads the effective font color
    // and returns the opposite pole; rows without a custom color inherit
    // --bw-stroke-color, sampled from the live computed style (see the sampler
    // in BetterBrowser) so a palette flip needs no React render.
    // The slider is the rim the eye actually sees (0.5..2px). strokeStyleOf
    // paints twice that because paint-order hides the inner half of the band.
    const STROKE_MAX = 2
    // The outline color defaults to a plain gray: it reads on light and dark
    // backgrounds alike without shouting like pure black/white. "auto" derives
    // the contrasting pole from the font color instead.
    // Native default: no outline. An absent or pre-stroke appearance record
    // reads as stroke OFF; only an explicit stroke: true turns it on (see
    // readAppearance). createViewStore's init bakes this default into
    // prefs.appearance.
    const DEFAULT_APPEARANCE = { color: '', glow: 0, weight: 0, shadow: false, stroke: false, strokeWidth: 1, strokeColor: '#808080' }
    const APPEARANCE_FIELDS = ['color', 'glow', 'weight', 'shadow', 'stroke', 'strokeWidth', 'strokeColor']
    const clampStrokeWidth = (raw) => {
      const n = Number(raw)
      if (!isFinite(n) || n <= 0) return DEFAULT_APPEARANCE.strokeWidth
      return Math.min(STROKE_MAX, Math.max(0.5, Math.round(n * 2) / 2))
    }
    // Persisted values arrive from older plugin versions and from the other
    // surface: every read tolerates missing keys and falls back to the native
    // default (hydration replaces state wholesale). Only an explicit
    // stroke: true enables the outline; an absent stroke key is native OFF.
    const readAppearance = (raw) => {
      const src = raw && typeof raw === 'object' ? raw : {}
      return {
        color: typeof src.color === 'string' ? src.color : '',
        glow: Math.max(0, Number(src.glow) || 0),
        weight: Number(src.weight) || 0,
        shadow: src.shadow === true,
        stroke: src.stroke === true,
        strokeWidth: src.strokeWidth === undefined ? DEFAULT_APPEARANCE.strokeWidth : clampStrokeWidth(src.strokeWidth),
        strokeColor: typeof src.strokeColor === 'string' && src.strokeColor !== '' ? src.strokeColor : DEFAULT_APPEARANCE.strokeColor,
      }
    }
    // A row's own entry overrides the default appearance FIELD BY FIELD: an
    // entry without a stroke key inherits the effective base (native OFF unless
    // the base explicitly enabled it) while keeping its own color/glow/width.
    const mergeAppearance = (base, entry) => {
      if (!entry || typeof entry !== 'object') return readAppearance(base)
      const merged = { ...base }
      for (const field of APPEARANCE_FIELDS) {
        if (entry[field] !== undefined) merged[field] = entry[field]
      }
      return readAppearance(merged)
    }
    const parseCssColor = (css) => {
      const text = String(css || '')
      const rgb = /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/.exec(text)
      if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
      const srgb = /^color\(srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/.exec(text)
      if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255]
      return null
    }
    const relativeLuminance = (rgb) => {
      const [r, g, b] = rgb.map((channel) => {
        const s = Math.max(0, Math.min(255, Number(channel) || 0)) / 255
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // WCAG contrast against both poles: the outline takes whichever of black /
    // white stands out more from the label color.
    const contrastStrokeColor = (rgb) => {
      if (!rgb) return '#000000'
      const luminance = relativeLuminance(rgb)
      return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff'
    }
    const STROKE_FALLBACK = 'var(--bw-stroke-color, rgba(0,0,0,.75))'
    const STROKE_AUTO = 'auto'
    // A picked color wins; "auto" derives the contrasting pole from the row's
    // font color — computed in JS when the row carries one, read from the
    // sampled --bw-stroke-color variable otherwise (so a theme or background
    // plugin flip needs no render).
    const strokeColorOf = (appearance) => {
      const picked = appearance && typeof appearance.strokeColor === 'string' && appearance.strokeColor !== ''
        ? appearance.strokeColor
        : DEFAULT_APPEARANCE.strokeColor
      if (picked === STROKE_AUTO) {
        const fontColor = resolveColorValue(appearance.color)
        const rgb = fontColor ? colorToRgb(fontColor) : null
        return rgb ? contrastStrokeColor(rgb) : STROKE_FALLBACK
      }
      return colorToRgb(picked) ? picked : DEFAULT_APPEARANCE.strokeColor
    }
    // paint-order keeps the stroke UNDER the fill so the glyph does not thin out.
    // -webkit-text-stroke centres the band on the glyph outline and the fill
    // covers the inner half, so the painted width is TWICE the rim the slider
    // promises; a geometric stroke gives a continuous edge around curves.
    // Only an explicit stroke: true renders a stroke.
    const strokeStyleOf = (appearance) => {
      if (!appearance || appearance.stroke !== true) return null
      return {
        WebkitTextStrokeWidth: clampStrokeWidth(appearance.strokeWidth) * 2 + 'px',
        WebkitTextStrokeColor: strokeColorOf(appearance),
        paintOrder: 'stroke fill',
      }
    }

    // rc.1 keyboard trigger, mirroring the shared menu's own getTriggerProps:
    // ContextMenu or Shift+F10 opens the row menu and the row itself is
    // reachable with Tab. Kept local (not the official helper) so the SAME
    // openCtx path still owns the target payload and the fallback to the local
    // menu when the optional service is absent.
    const menuTriggerProps = (onContextMenu) => typeof onContextMenu !== 'function' ? {} : {
      tabIndex: 0,
      onKeyDown: (event) => {
        if (!event || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
        event.preventDefault()
        event.stopPropagation()
        try { event.currentTarget.focus() } catch { /* detached row */ }
        onContextMenu(event)
      },
    }

    function FolderRow({ node, depth, expanded, onToggle, onContextMenu, dropInto, dropSlot, dragEvents, custStyle, iconMode, iconColor, pulse, active, dataRowKey, t }) {
      const total = countWorkspaces(node)
      const iconEl = iconOf(iconMode, expanded)
      // Hidden status dots breathe on the icon; with the icon hidden (mode
      // "none" or a missing primitive) the official StateDot stands in.
      const iconChild = pulse
        ? E(PulseGlow, { state: pulse }, iconEl || (typeof ui.StateDot === 'function' ? E(ui.StateDot, { state: pulse, size: 10 }) : null))
        : iconEl
      return E('div', {
        // The edge marker paints over the boundary without changing row geometry.
        className: cls('bw-row', 'bw-container-row',
          dropSlot === 'before' && 'bw-slot-above',
          dropSlot === 'after' && 'bw-slot-below',
          dropInto && 'bw-drop-into', dropInto && 'bw-drop-into-strong'),
        'data-row-key': dataRowKey,
        style: { '--bw-indent': (depth * 12) + 'px', ...(custStyle || {}), ...(pulse ? { '--bw-pulse-color': PULSE_COLORS[pulse] || PULSE_COLORS.ongoing } : null) },
        onClick: onToggle,
        onContextMenu: onContextMenu,
        role: 'treeitem',
        'aria-expanded': expanded,
        ...(dragEvents || {}),
        ...menuTriggerProps(onContextMenu),
      },
        // Official projectRow duality (Rows.module.css): the chevron hides
        // until hover, swapping in for the folder glyph; the arrow spins
        // open with the row.
        E('span', { className: cls('bw-chevron', expanded && 'bw-chevron-open') }, E('span', { className: 'bw-arrow' }, icon('IconTriangleRightFill14', 14))),
        E('span', { className: cls('bw-row-icon', 'bw-folder-cell', active && !pulse && 'bw-folder-active'), style: iconColor && !pulse ? { color: iconColor } : undefined }, iconChild),
        // A row that already carries a custom label glow breathes in sync.
        E('span', { className: cls('bw-row-label', pulse && custStyle && custStyle.textShadow && 'bw-pulse-text') }, node.name),
        total > 0 ? E('span', { className: 'bw-row-count' }, String(total)) : null,
      )
    }

    function WorkspaceRow({ workspace, depth, count, sessionsOpen, onToggle, onStart, onContextMenu, currentInside, menuOpen: menuOpenProp, dropHalf, dropInto, dragEvents, custStyle, iconMode, iconColor, pulse, newSessionLabel, newSessionAria, newSessionKeys, hoverBody, dataRowKey, t, ot, useContextMenu, useContextMenuOpener, useContextMenuTarget, renderFactorySlot, showRowMenuButton = false }) {
      const title = workspace.title || workspace.leaf
      const menuTarget = workspace.workspaceId !== undefined && workspace.path
        ? { kind: 'workspace', value: { workspaceId: workspace.workspaceId, path: String(workspace.path), displayTitle: String(title || '') } }
        : undefined
      const useMenu = typeof useContextMenu === 'function' ? useContextMenu : useNoSharedMenu
      const useMenuOpener = typeof useContextMenuOpener === 'function' ? useContextMenuOpener : useNoSharedMenu
      const useMenuTarget = typeof useContextMenuTarget === 'function' ? useContextMenuTarget : useNoSharedMenu
      const menuHook = useMenu()
      const openerId = React.useId()
      const openerOpen = useMenuOpener(value => value === openerId)
      const targetOpen = useMenuTarget(value => !!(value && value.kind === 'workspace' && value.value && value.value.workspaceId === workspace.workspaceId))
      const menuOpen = menuOpenProp === true || targetOpen === true || openerOpen === true
      const rowKeyDown = (event) => {
        if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if ((event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') && event.target === event.currentTarget) {
          event.preventDefault()
          onToggle()
        }
      }
      const fallbackTrigger = menuTriggerProps(onContextMenu)
      const trigger = menuHook && typeof menuHook.getTriggerProps === 'function'
        ? menuHook.getTriggerProps(menuTarget, { tabIndex: 0, onKeyDown: rowKeyDown }, openerId)
        : { ...(fallbackTrigger || {}), tabIndex: 0, onKeyDown: (event) => { rowKeyDown(event); if (fallbackTrigger && fallbackTrigger.onKeyDown) fallbackTrigger.onKeyDown(event) } }
      // The shared button factory needs a target; folder rows that carry no
      // workspaceId keep the right-click path only.
      const factoryButton = menuTarget && showRowMenuButton && typeof renderFactorySlot === 'function'
        ? renderFactorySlot('contextMenu.button', {
          target: menuTarget,
          label: officialLabel(ot, 'actions.workspace.aria', { name: title }, String(title || '')),
          size: 'row',
          opener: openerId,
        })
        : null
      const iconEl = iconOf(iconMode, sessionsOpen)
      const iconChild = pulse
        ? E(PulseGlow, { state: pulse }, iconEl || (typeof ui.StateDot === 'function' ? E(ui.StateDot, { state: pulse, size: 10 }) : null))
        : iconEl
      // Official new-session row button: Tooltip carries the text and the
      // current shortcut keycaps; the hover-only title is only the fallback
      // for hosts without the primitives Tooltip.
      const newSessionTooltipLabel = officialLabel(ot, 'actions.newSession', undefined, newSessionLabel || t('session.new'))
      const newSessionButtonLabel = officialLabel(ot, 'actions.newSession.aria', { name: title }, newSessionTooltipLabel)
      const newSessionButton = E('button', {
        type: 'button',
        className: 'bw-row-btn',
        'aria-label': newSessionButtonLabel,
        'aria-keyshortcuts': newSessionAria,
        title: typeof ui.Tooltip === 'function' ? undefined : newSessionTooltipLabel,
        onClick: (e) => { e.stopPropagation(); onStart() },
      }, icon('IconNewChatOutline16', 14))
      const newSessionControl = typeof ui.Tooltip === 'function'
        ? E(ui.Tooltip, { label: newSessionTooltipLabel, shortcutKeys: newSessionKeys, side: 'bottom', align: 'end', delayMs: 500, portal: true }, newSessionButton)
        : newSessionButton
      let row = E('div', {
        className: cls('bw-row', 'bw-container-row', currentInside && 'bw-row-current', menuOpen && 'menu-open', dropHalf === 'before' && 'bw-slot-above', dropHalf === 'after' && 'bw-slot-below', dropInto && 'bw-drop-into', dropInto && 'bw-drop-into-strong'),
        'data-row-key': dataRowKey,
        style: { '--bw-indent': (depth * 12) + 'px', ...(custStyle || {}), ...(pulse ? { '--bw-pulse-color': PULSE_COLORS[pulse] || PULSE_COLORS.ongoing } : null) },
        onClick: onToggle,
        role: 'treeitem',
        'aria-expanded': sessionsOpen,
        ...(dragEvents || {}),
        ...trigger,
      },
        // Official projectRow duality (Rows.module.css): the chevron hides
        // until hover, swapping in for the folder glyph; the arrow spins
        // open with the row. A subtree holding the current session gets a
        // business-accent tint and folder glyph; its bar is session-only.
        E('span', { className: cls('bw-chevron', sessionsOpen && 'bw-chevron-open') }, E('span', { className: 'bw-arrow' }, icon('IconTriangleRightFill14', 14))),
        E('span', { className: cls('bw-row-icon', 'bw-folder-cell', currentInside && !pulse && 'bw-folder-active'), style: iconColor && !pulse ? { color: iconColor } : undefined }, iconChild),
        E('span', { className: cls('bw-row-label', '_title', pulse && custStyle && custStyle.textShadow && 'bw-pulse-text'), title: typeof ui.HoverCard === 'function' && hoverBody ? undefined : title }, workspace.leaf),
        count > 0 ? E('span', { className: 'bw-row-count' }, String(count)) : null,
        // The shared context-menu factory button is the in-row menu trigger;
        // the new-session button keeps its hover-only seat beside it.
        E('span', { className: 'bw-row-actions', onClick: (e) => e.stopPropagation() },
          factoryButton,
          newSessionControl,
        ),
      )
      // Official workspace hover card: full label, abbreviated path, created
      // line, and the path copy affordance.
      if (typeof ui.HoverCard === 'function' && typeof hoverBody === 'function') {
        const copyLabel = officialLabel(ot, 'copy', undefined, null)
        const copiedLabel = officialLabel(ot, 'hover.copied', undefined, null)
        row = E(ui.HoverCard, {
          key: 'hover',
          anchor: row,
          content: hoverBody(workspace),
          openDelayMs: 800,
          grouped: true,
          disabled: menuOpen,
          ...(workspace.path && copyLabel && copiedLabel ? { copyText: String(workspace.path), copyLabel, copiedLabel } : {}),
        })
      }
      return row
    }

    // Official session status model (rows/Rows.tsx sessionStatuses): a
    // pending interaction, running work, running subagents, and an unread
    // completion can coexist in that priority order. The first entry is the
    // row's primary state; each entry carries the compact label that replaces
    // the time cell while the row is at rest.
    const sessionStatusLabels = (row, t) => {
      if (row.pending === 'approval') return { label: shellText(t, 'status.waitingApproval'), trailingLabel: shellText(t, 'status.compact.approval') }
      if (row.pending === 'plan-review') return { label: shellText(t, 'status.planReview'), trailingLabel: shellText(t, 'status.compact.planReview') }
      if (row.pending === 'question') return { label: shellText(t, 'status.waitingAnswer'), trailingLabel: shellText(t, 'status.compact.answer') }
      return null
    }
    const sessionStatusesOf = (row, t) => {
      if (!row) return []
      const tr = typeof t === 'function' ? t : (key) => key
      const pending = sessionStatusLabels(row, tr)
      const subagents = row.subagents > 0
        ? { state: 'ongoing', label: shellText(tr, 'status.subagentsRunning.' + (row.subagents === 1 ? 'one' : 'other'), { n: row.subagents }) }
        : undefined
      const completion = row.completed
        ? { state: row.failed ? 'error' : 'done', label: row.failed ? shellText(tr, 'status.failed') : shellText(tr, 'status.unread') }
        : undefined
      const unread = completion === undefined ? [] : [completion]
      // Official sessionStatuses: pending outranks running, running outranks
      // subagents, and completion follows every live state as an unread line.
      if (pending) {
        const statuses = [{ state: 'warning', ...pending }]
        if (subagents !== undefined) statuses.push(subagents)
        statuses.push(...unread)
        return statuses
      }
      if (row.running) {
        const primary = { state: 'ongoing', label: shellText(tr, 'status.running') }
        return subagents === undefined ? [primary, ...unread] : [primary, subagents, ...unread]
      }
      if (subagents !== undefined) return [subagents, ...unread]
      if (completion !== undefined) return [completion]
      return [{ state: 'idle', label: shellText(tr, 'status.idle') }]
    }
    const primaryStatusOf = (statuses) => (statuses && statuses[0]) || null

    /**
     * Status breathing light (opt-in): status dots
     * hidden by a collapse bubble outward to the nearest visible container
     * row. Workspace/folder rows breathe on their icon (drop-shadow glow in
     * the status color; a hidden/no icon falls back to the official StateDot);
     * session-group rows carry a breathing StateDot in front of the label.
     * Running rings stay on their own session rows.
     */
    const PULSE_RANK = { warning: 4, error: 3, ongoing: 2, done: 1 }
    const PULSE_COLORS = { warning: '#d29922', error: '#f85149', ongoing: '#5b8def', done: '#3fb950' }
    const pulseRank = (state) => (state ? (PULSE_RANK[state] || 0) : 0)

    function PulseGlow({ state, children }) {
      return E('span', {
        className: 'bw-pulse',
        style: { '--bw-pulse-color': PULSE_COLORS[state] || PULSE_COLORS.ongoing },
      }, children)
    }

    // Relay pending, failed and unread indicators to a collapsed parent.
    const relayStateOf = (row) => {
      // Pulse relay runs outside any renderer seat, so it has no translator:
      // the label falls back to the official key and only the state matters.
      const primary = primaryStatusOf(sessionStatusesOf(row.archived ? { ...row, completed: false } : row))
      const s = primary && primary.state !== 'idle' ? primary.state : null
      return s === 'ongoing' ? null : s
    }

    // Official title marquee (Rows.tsx useTitleMarquee): on hover an
    // overflowing title scrolls at the shipped constant speed so the hidden
    // tail becomes readable; scroll progress is exposed through data
    // attributes that drive the CSS edge-fade masks. Reduced motion jumps
    // straight to the end; leaving the row resets instantly.
    const MIN_TITLE_REVEAL_PX = 8
    const TITLE_MARQUEE_PX_PER_MS = 0.03
    const marqueePlace = (title, left, range) => {
      if (!title) return
      if (typeof title.scrollTo === 'function') title.scrollTo({ left, behavior: 'instant' })
      else title.scrollLeft = left
      if (left > 0) title.dataset.scrolled = ''
      else delete title.dataset.scrolled
      if (left < range) title.dataset.clipped = ''
      else delete title.dataset.clipped
    }
    function useTitleMarquee(hold) {
      const titleRef = React.useRef(null)
      const frameRef = React.useRef(0)
      const hoveredRef = React.useRef(false)
      React.useEffect(() => () => {
        if (frameRef.current) cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
      }, [])
      const travel = () => {
        const title = titleRef.current
        if (!title) return
        const range = title.scrollWidth - title.clientWidth
        if (!(range > MIN_TITLE_REVEAL_PX)) return
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          marqueePlace(title, range, range)
          return
        }
        if (frameRef.current) return
        let position = Math.max(0, title.scrollLeft || 0)
        let previous = performance.now()
        const step = (timestamp) => {
          position = Math.min(position + (timestamp - previous) * TITLE_MARQUEE_PX_PER_MS, range)
          previous = timestamp
          marqueePlace(titleRef.current, position, range)
          frameRef.current = position < range ? requestAnimationFrame(step) : 0
        }
        frameRef.current = requestAnimationFrame(step)
      }
      const rest = () => {
        if (frameRef.current) cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
        const title = titleRef.current
        if (!title) return
        marqueePlace(title, 0, 0)
        delete title.dataset.scrolled
        delete title.dataset.clipped
      }
      // Holding travels even without the pointer (an opened row menu);
      // releasing only returns the text once the pointer has also left.
      React.useEffect(() => {
        if (hold) travel()
        else if (!hoveredRef.current) rest()
      }, [!!hold])
      const onPointerEnter = (event) => {
        if (event && event.pointerType === 'touch') return
        hoveredRef.current = true
        travel()
      }
      const onPointerLeave = () => {
        hoveredRef.current = false
        if (!hold) rest()
      }
      return { titleRef, onPointerEnter, onPointerLeave }
    }

    // Local title marquee, used when the host does not export its marquee
    // pair.
    function useNoHoverMarquee() {
      return { onPointerEnter: () => {}, onPointerLeave: () => {} }
    }

    function leadingSeatLayout(reserveLeading, leadingMarker, selecting) {
      const spacer = reserveLeading && !leadingMarker && !selecting
      return {
        spacer,
        hasLeading: !!leadingMarker || selecting || spacer,
        hideIfEmpty: !reserveLeading && !!leadingMarker,
      }
    }

    // Convert the host's ascending non-overlapping UTF-16 highlight ranges into
    // marked segments for one search excerpt. The host ships `{ start, end }`
    // spans; a `[start, end]` tuple is accepted too for older payloads.
    // Overlapping or out-of-bounds ranges are clamped or skipped rather than throwing.
    function searchExcerptSpans(item) {
      const snippet = item && typeof item.snippet === 'string' ? item.snippet : ''
      if (snippet === '') return []
      const raw = Array.isArray(item.highlights) ? item.highlights : []
      const spans = []
      for (const entry of raw) {
        if (entry === null || entry === undefined || typeof entry !== 'object') continue
        const startRaw = Array.isArray(entry) ? entry[0] : entry.start
        const endRaw = Array.isArray(entry) ? entry[1] : entry.end
        const start = Math.trunc(Number(startRaw))
        const end = Math.trunc(Number(endRaw))
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue
        if (end <= start) continue
        spans.push([Math.max(0, start), Math.min(snippet.length, end)])
      }
      spans.sort((a, b) => a[0] - b[0])
      const parts = []
      let cursor = 0
      for (const [start, end] of spans) {
        if (end <= cursor) continue
        const s = Math.max(start, cursor)
        if (s > cursor) parts.push({ text: snippet.slice(cursor, s), hit: false })
        parts.push({ text: snippet.slice(s, end), hit: true })
        cursor = end
      }
      if (cursor < snippet.length) parts.push({ text: snippet.slice(cursor), hit: false })
      return parts
    }

    function renderSearchExcerpt(item) {
      if (!item || item.field === 'title' || typeof item.snippet !== 'string' || item.snippet === '') return null
      const parts = searchExcerptSpans(item)
      if (parts.length === 0) return null
      return E('span', { className: 'bw-search-excerpt' }, parts.map((part, index) =>
        part.hit
          ? E('mark', { key: 'h' + index, className: 'bw-search-mark' }, part.text)
          : E('span', { key: 't' + index }, part.text)))
    }
    const SessionRow = React.memo(function SessionRow({ node, depth, reserveLeading, current, onOpen, onContextMenu, now, dropHalf, dragEvents, dragActive, custStyle, breathing, sessionCornerLamp = true, sessionActions, leadingSeats, dataRowKey, selecting, selected, onSelectToggle, excerpt, t, useContextMenu, useContextMenuOpener, useContextMenuTarget, renderFactorySlot, showRowMenuButton = false }) {
      const title = node.leaf || node.title
      // Archived rows answer every status entry as unread-free (official
      // {...node, completed:false}) and drop the idle placeholder.
      const statuses = sessionStatusesOf(node.archived ? { ...node, completed: false } : node, sessionActions && sessionActions.ot)
      const visibleStatuses = node.archived ? statuses.filter(entry => entry.state !== 'idle') : statuses
      const primary = primaryStatusOf(visibleStatuses)
      const showStatus = !!(primary && primary.state !== 'idle')
      const state = showStatus ? primary.state : null
      // Shared-menu wiring: the host may expose an opener id (the row and its
      // factory button must share ONE open state) or only the active target.
      // Both hooks are optional host surfaces.
      const useMenu = typeof useContextMenu === 'function' ? useContextMenu : useNoSharedMenu
      const useMenuOpener = typeof useContextMenuOpener === 'function' ? useContextMenuOpener : useNoSharedMenu
      const useMenuTarget = typeof useContextMenuTarget === 'function' ? useContextMenuTarget : useNoSharedMenu
      const menuHook = useMenu()
      const openerId = React.useId()
      const openerOpen = useMenuOpener(value => value === openerId)
      const targetOpen = useMenuTarget(value => !!(value && value.kind === 'session' && value.value && value.value.sessionId === node.id))
      const menuOpen = targetOpen === true || openerOpen === true
      const menuTarget = node.blank ? undefined : { kind: 'session', value: { sessionId: node.id, displayTitle: title } }
      const rowKeyDown = (event) => {
        if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if ((event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') && event.target === event.currentTarget) {
          event.preventDefault()
          if (node.archived) {
            if (sessionActions && typeof sessionActions.explainArchived === 'function') sessionActions.explainArchived()
            return
          }
          onOpen(node.id)
        }
      }
      const fallbackTrigger = menuTriggerProps(onContextMenu)
      const trigger = menuHook && typeof menuHook.getTriggerProps === 'function'
        ? menuHook.getTriggerProps(menuTarget, { tabIndex: 0, onKeyDown: rowKeyDown }, openerId)
        : {
          ...(fallbackTrigger || {}),
          tabIndex: 0,
          onKeyDown: (event) => {
            rowKeyDown(event)
            if (fallbackTrigger && typeof fallbackTrigger.onKeyDown === 'function') fallbackTrigger.onKeyDown(event)
          },
        }
      // The shipped row's leading seat LIST (`sidebar.session.row.leading`, a
      // kind:'list' slot declared by the entry this row shadows — issue #30).
      // The official renderer draws EVERY occupant of that list: the Schedule
      // mark (ui-schedule, order 10) plus third-party decorators such as
      // mark-unread and dsh-session-menu, whose entries may carry no `inject`
      // face at all. Reading only the first occupant silently dropped everyone
      // behind it. The leading cell is a list of decorations, separate from
      // the status marker; it renders only while the row's own primary state
      // is idle. Archived and blank rows carry no leading list.
      const leading = Array.isArray(leadingSeats) ? leadingSeats : EMPTY_LIST
      const markNode = !showStatus && !node.archived && !node.blank && leading.length > 0
        ? leading.map((seat, index) => E(QuietBoundary, { key: 'leading-seat-' + index },
          E(ShippedSeatOccupant, {
            seat,
            ownerProps: { sessionId: node.id },
            standardProps: sessionActions ? sessionActions.standardProps : null,
            t: seat.t,
          })))
        : null
      // An idle row in the workspace tree keeps a 16px leading cell so its
      // title aligns with the workspace or session-group header, even when a
      // registered seat renders null. Ungrouped top-level and flat-list rows
      // reserve a cell only for a visible marker; their empty wrappers collapse.
      // Breathing lamp rendered inside the row's reserved 16px leading cell
      // (replaces only what native puts in that slot: the ongoing ring spinner
      // becomes our grey-white breathing dot, solid states keep official dot
      // colors with our breathing core + halo). Position and deep-nesting
      // indent come from the slot's normal flex flow, never absolute offsets.
      const slotLamp = !showStatus
        ? null
        : (state === 'ongoing'
          ? ongoingBreathDot(E, 'bw-row-slot-light')
          : (typeof ui.StateDot === 'function' ? E(ui.StateDot, { className: 'bw-row-slot-light', state: primary.state, size: 10 }) : null))
      const cornerBadgeLamp = !showStatus
        ? null
        : (state === 'ongoing'
          ? ongoingBreathDot(E, 'bw-row-corner-light')
          : (typeof ui.StateDot === 'function' ? E(ui.StateDot, { className: 'bw-row-corner-light', state: primary.state, size: 9 }) : null))
      // Default (sessionCornerLamp=true) splits by whether the row reserves a
      // 16px leading slot, not one placement forced on both layouts:
      // - workspace tree rows (reserveLeading=true) put slotLamp into that
      //   leading slot; idle rows render markNode or the 16px spacer, so titles
      //   never shift and native row padding/indent handles deep nesting;
      // - flat / ungrouped rows without a reserved slot (reserveLeading=false)
      //   keep the floating top-left corner badge so titles stay put.
      // sessionCornerLamp=false (or Reset DSH) restores native inline StateDot
      // (official ring spinner when ongoing, solid dots otherwise) everywhere.
      const slotLampMode = sessionCornerLamp && reserveLeading
      const leadingMarker = slotLampMode
        ? (slotLamp || markNode)
        : (sessionCornerLamp
          ? markNode
          : (showStatus && typeof ui.StateDot === 'function'
            ? (state === 'ongoing' && breathing
              ? E(PulseGlow, { state: 'ongoing' }, E(ui.StateDot, { state: primary.state }))
              : E(ui.StateDot, { state: primary.state }))
            : markNode))
      const cornerLamp = sessionCornerLamp && !slotLampMode ? cornerBadgeLamp : null
      const { spacer: leadingSpacer, hasLeading, hideIfEmpty: hideEmptyLeading } = leadingSeatLayout(reserveLeading, leadingMarker, selecting)
      // Official alpha.2 row-trailing strip: a list seat nested INSIDE the
      // row, between the time cell and the pin marker, hidden while the hover
      // actions show. Officially populated by the experimental worktree/PR
      // icon; rendering it here keeps that surface visible in our sidebar.
      const trailingSeats = sessionActions && Array.isArray(sessionActions.trailingSeat)
        ? sessionActions.trailingSeat
        : []
      const trailingNode = !node.blank && trailingSeats.length > 0
        ? E('span', { className: 'bw-row-trailing' }, trailingSeats.map((seat, index) => E(QuietBoundary, {
          key: 'trailing-seat-' + index,
        }, E(ShippedSeatOccupant, {
          seat,
          ownerProps: { sessionId: node.id },
          standardProps: sessionActions ? sessionActions.standardProps : null,
          t: seat.t,
        }))))
        : null
      // Official row surface: pinned rows carry the pin marker; archived rows
      // render grayed and never open. The hover strip hosts the shared
      // context-menu factory button plus the pin/archive quick buttons; it
      // replaces the time cell on hover and never lets clicks reach the row.
      const ot = sessionActions ? sessionActions.ot : null
      const official = (key, params) => {
        if (typeof ot !== 'function') return null
        const value = ot(key, params)
        return typeof value === 'string' && value !== '' && value !== key ? value : null
      }
      const archivedTitle = official('row.archived')
      const pinnedTitle = official('row.pinned')
      // Row-trailing quick actions: the shipped row.action seat renders the
      // OFFICIAL pin/archive buttons; our own fallback buttons render only
      // where the seat has no entries, so the row never shows two sets. The
      // shared context menu owns every entry, so the row exposes no private
      // menu of its own. Each seat occupant sits in a QuietBoundary so a
      // broken seat degrades to a missing button, never a blank panel.
      const quickSeatUsed = Array.isArray(sessionActions.rowActionSeat) && sessionActions.rowActionSeat.length > 0
      // The shared context-menu button factory: the renderer hands every row
      // a button whose open state is the row's own opener, so third-party
      // entries keep their discoverable trigger. No registered kind renders
      // nothing.
      const factoryButton = !node.blank && menuTarget && showRowMenuButton && typeof renderFactorySlot === 'function'
        ? renderFactorySlot('contextMenu.button', {
          target: menuTarget,
          label: officialLabel(sessionActions && sessionActions.ot, 'actions.session.aria', { name: title }, String(title || '')),
          size: 'row',
          opener: openerId,
        })
        : null
      // Official PinSessionRowButton / ArchiveSessionRowButton: a row-icon
      // Tooltip carries the affordance copy; aria-label stays the menu text.
      const hasRowTooltip = typeof ui.Tooltip === 'function'
      const pinTip = official(node.pinned ? 'actions.unpin' : 'actions.pin') || official(node.pinned ? 'menu.unpinSession' : 'menu.pinSession')
      const pinButton = !quickSeatUsed && sessionActions.pin && !node.archived
        ? E('button', {
          type: 'button',
          className: 'bw-icon-btn',
          'aria-label': official(node.pinned ? 'menu.unpinSession' : 'menu.pinSession') || pinTip || '',
          title: hasRowTooltip ? undefined : pinTip || undefined,
          onClick: (e) => { e.stopPropagation(); sessionActions.pin(node.id, !node.pinned) },
        }, icon(node.pinned ? 'IconPinFillRegular' : 'IconPinOutlineRegular', 14))
        : null
      const pinControl = pinButton && hasRowTooltip && pinTip
        ? E(ui.Tooltip, { label: pinTip, side: 'bottom', align: 'end', delayMs: 500, portal: true }, pinButton)
        : pinButton
      const archiveTip = official(node.archived ? 'actions.unarchive' : 'actions.archive') || official(node.archived ? 'menu.unarchiveSession' : 'menu.archiveSession')
      const archiveButton = !quickSeatUsed && sessionActions.quick && sessionActions.archive
        ? E('button', {
          type: 'button',
          className: 'bw-icon-btn',
          'aria-label': official(node.archived ? 'menu.unarchiveSession' : 'menu.archiveSession') || archiveTip || '',
          title: hasRowTooltip ? undefined : archiveTip || undefined,
          onClick: (e) => { e.stopPropagation(); sessionActions.archive(node.id, !node.archived) },
        }, icon(node.archived ? 'IconUnarchiveOutlineRegular' : 'IconArchiveOutline20', 14))
        : null
      const archiveControl = archiveButton && hasRowTooltip && archiveTip
        ? E(ui.Tooltip, { label: archiveTip, side: 'bottom', align: 'end', delayMs: 500, portal: true }, archiveButton)
        : archiveButton
      // Hosts that export the marquee pair own travel and the shared title
      // element; hosts without it keep the local fallback.
      const hostTitle = !!ui.MarqueeText && typeof ui.useHoverMarquee === 'function'
      const useHostMarquee = hostTitle ? ui.useHoverMarquee : useNoHoverMarquee
      const hostTitleRef = React.useRef(null)
      const hostMarquee = useHostMarquee(hostTitleRef, { hold: menuOpen })
      const strip = !node.blank && sessionActions && sessionActions.quick && (factoryButton || quickSeatUsed || sessionActions.pin || sessionActions.archive)
        ? E('span', { className: 'bw-row-actions', onClick: (e) => e.stopPropagation() },
            factoryButton,
            E('span', { className: 'bw-row-quick-actions' },
              quickSeatUsed
                ? sessionActions.rowActionSeat.map((seat, index) => E(QuietBoundary, { key: 'row-action-seat-' + index },
                  E(ShippedSeatOccupant, {
                    key: 'row-action-seat-' + index,
                    seat,
                    ownerProps: { sessionId: node.id, displayTitle: node.leaf || node.title },
                    standardProps: sessionActions.standardProps,
                    t: seat.t,
                  })))
                : null,
              pinControl,
              archiveControl,
            ),
          )
        : null
      const marquee = useTitleMarquee(menuOpen)
      // Official HoverCard: the row is its own anchor; the card yields while
      // the row menu is open. Title copy rides the official copy/copyLabels;
      // a blank row copies nothing.
      const hoverCard = typeof ui.HoverCard === 'function' && sessionActions && typeof sessionActions.hoverBody === 'function'
      let row = E('div', {
        className: cls('bw-row', 'bw-session-row', 'bw-sessionRow', current && 'bw-row-current', menuOpen && 'menu-open',
          node.archived && 'bw-row-archived',
          selecting && 'bw-selecting', selected && 'bw-row-selected',
          excerpt ? 'bw-session-with-excerpt' : null,
          hasLeading && 'bw-has-leading',
          dropHalf === 'before' && 'bw-drop-before', dropHalf === 'after' && 'bw-drop-after'),
        'data-row-key': dataRowKey,
        style: { '--bw-indent': (depth * 12) + 'px', ...(custStyle || {}) },
        'aria-current': current ? 'true' : undefined,
        // While a selection is open the row's whole body toggles membership
        // instead of opening the session: picking rows must never navigate
        // away from the tree the user is assembling (v0.44.0, issue #29).
        'aria-selected': selected ? true : undefined,
        onClick: () => {
          if (selecting && typeof onSelectToggle === 'function') { onSelectToggle(node.id); return }
          if (node.archived) {
            // Official semantics (guardedOpen): an archived row is not
            // openable — the click explains instead of navigating.
            if (sessionActions && typeof sessionActions.explainArchived === 'function') sessionActions.explainArchived()
            return
          }
          onOpen(node.id)
        },
        onDoubleClick: node.blank ? undefined : (e) => {
          // Official rename affordance (Rows.tsx title onDoubleClick): the
          // double click never reaches the row's open handler.
          e.stopPropagation()
          if (sessionActions && typeof sessionActions.rename === 'function') sessionActions.rename(node)
        },
        onPointerEnter: hostTitle ? hostMarquee.onPointerEnter : marquee.onPointerEnter,
        onPointerLeave: hostTitle ? hostMarquee.onPointerLeave : marquee.onPointerLeave,
        role: 'treeitem',
        'aria-description': node.archived ? archivedTitle || undefined : undefined,
        ...(dragEvents || {}),
        ...trigger,
      },
        // Selection slot (v0.44.0, issue #29): a checkmark cell that appears
        // in the leading gap only while a selection is open, so the normal
        // row keeps its official metrics untouched.
        selecting
          ? E('span', {
            className: cls('bw-select-box', selected && 'bw-select-box-on'),
            role: 'checkbox',
            'aria-checked': selected ? true : false,
            'aria-label': t(selected ? 'batch.deselect' : 'batch.select'),
            title: t(selected ? 'batch.deselect' : 'batch.select'),
            onClick: (e) => { e.stopPropagation(); if (typeof onSelectToggle === 'function') onSelectToggle(node.id) },
          }, selected ? icon('IconCheckOutlineRegular', 12) : null)
          : null,
        cornerLamp,
        leadingMarker
          ? E('span', { className: cls('bw-row-icon', hideEmptyLeading && 'bw-leading-seat'), title: !hoverCard && primary ? primary.label : undefined }, leadingMarker)
          : leadingSpacer
            ? E('span', { className: 'bw-row-icon', 'aria-hidden': true })
            : null,
        hostTitle
          ? E(ui.MarqueeText, { className: 'bw-row-label _title bw-title', ref: hostTitleRef }, title)
          : E('span', { className: 'bw-row-label _title bw-title', ref: marquee.titleRef }, title),
        // Official blank rows carry no time, no pin, no actions (a standing
        // "new session" placeholder, not a session). A compact status label
        // takes the time cell's place while the row is at rest.
        !node.blank ? E('span', { className: 'bw-row-time' },
          primary && primary.trailingLabel
            ? E('span', { 'aria-hidden': true }, primary.trailingLabel)
            : timeLabel(node.updatedAt, now, t)) : null,
        trailingNode,
        !node.blank && node.pinned ? E('span', { className: 'bw-pin-indicator', role: 'img', 'aria-label': pinnedTitle || undefined, title: pinnedTitle || undefined }, icon('IconPinFillRegular', 14)) : null,
        strip,
        excerpt || null,
      )
      if (hoverCard) {
        const copyText = node.blank || !node.title || node.title === '' ? undefined : node.title
        const copyLabel = official('copy')
        const copiedLabel = official('hover.copied')
        row = E(ui.HoverCard, Object.assign({
          key: 'hover',
          anchor: row,
          content: sessionActions.hoverBody(node, visibleStatuses, primary),
          openDelayMs: 800,
          grouped: true,
          // A row that is being dragged must not grow a hover card (official
          // disabled: menuOpen || drag.active).
          disabled: menuOpen || dragActive === true,
          // copyText present REQUIRES both labels (primitives HoverCard
          // contract): copy only renders where the official copy survives.
        }, copyText && copyLabel && copiedLabel ? { copyText, copyLabel, copiedLabel } : {}))
      }
      return row
    })

    /**
     * Session sub-group inside a workspace (same "/" convention on session
     * titles). Deliberately NOT styled like a workspace folder — no folder
     * icon, tertiary color — so a session level never reads as a workspace.
     */
    // dropSlot (v0.44.0, issue #29) is the session-side twin of the group
    // rows' edge band: the outer thirds of the row split open as an insertion
    // slot for SIBLING ordering, the middle third stays "drop into".
    function SessionGroupRow({ name, depth, expanded, count, onToggle, onContextMenu, dropInto, dropSlot, dragEvents, custStyle, pulse, dataRowKey, t }) {
      return E('div', {
        className: cls('bw-row', 'bw-sgroup-row',
          dropSlot === 'before' && 'bw-slot-above', dropSlot === 'after' && 'bw-slot-below',
          dropInto && 'bw-drop-into', dropInto && 'bw-drop-into-strong'),
        'data-row-key': dataRowKey,
        style: { '--bw-indent': (depth * 12) + 'px', ...(custStyle || {}) },
        onClick: onToggle,
        onContextMenu: onContextMenu,
        role: 'treeitem',
        'aria-expanded': expanded,
        ...(dragEvents || {}),
        ...menuTriggerProps(onContextMenu),
      },
        // Session groups are a plugin concept: their chevron stays visible
        // (only the official container rows hide it until hover).
        E('span', { className: cls('bw-chevron', expanded && 'bw-chevron-open') }, E('span', { className: 'bw-arrow' }, icon('IconTriangleRightFill14', 14))),
        // Session groups have no icon slot: a collapsed group with hidden
        // status relays through a breathing official StateDot instead.
        pulse ? E(PulseGlow, { state: pulse }, typeof ui.StateDot === 'function' ? E(ui.StateDot, { state: pulse, size: 10 }) : null) : null,
        E('span', { className: 'bw-row-label' }, name),
        count > 0 ? E('span', { className: 'bw-row-count' }, String(count)) : null,
      )
    }

    /* ------------------------- view options menu ---------------------- */

    /**
     * View options (v0.13): mirrors the official browser's ViewOptionsMenu —
     * primitives Menu, label/separator/selectedIds structure, portal + dense
     * + end alignment. Group/order picks close the menu; the two slash
     * toggles flip in place (they ride selectedIds: present = on) and stay
     * open. Options that cannot affect the current mode render disabled:
     * slash toggles mean nothing in the flat list, and the WORKSPACE-name
     * toggle only shapes the tree mode (the flat workspace level has no
     * name layer). The primitives Menu is feature-probed like every
     * component — without it the button simply never renders.
     */
    function ViewOptionsMenu({ groupBy, orderBy, sessionSlash, sessionPosition, archivedFilter, workspaceGroupMode, onPick, onToggle, onSessionPositionPick, onFilterPick, onWsGroupPick, ot, t }) {
      const [open, setOpen] = React.useState(false)
      if (typeof ui.Menu !== 'function') return null
      // Archived filter (dsh 0.1.7 official ViewOptionsMenu mirror): the
      // section rides the OFFICIAL dictionary — when the host's 'workspace'
      // dictionary lacks the keys (pre-filter hosts) the whole section stays
      // hidden, matching that host's native menu. ot(key) returns the key
      // itself for a missing entry, which is the detection.
      const official = (key) => {
        if (typeof ot !== 'function') return null
        const value = ot(key)
        return typeof value === 'string' && value !== '' && value !== key ? value : null
      }
      const filterLabel = official('filterBy.label')
      const hideLabel = official('viewOptions.hideArchived')
      const showLabel = official('viewOptions.showArchived')
      const onlyLabel = official('viewOptions.onlyArchived')
      // Three explicit radio-style picks (hide / show / only); the default one
      // is a real item and stays selected. The whole section is optional only
      // because a host dictionary may lack the keys.
      const hasFilter = filterLabel !== null && showLabel !== null && onlyLabel !== null
        && typeof onFilterPick === 'function'
      const filter = archivedFilter === 'show' || archivedFilter === 'only' ? archivedFilter : 'default'
      return E(ui.Menu, {
        open,
        onClose: () => { setOpen(false) },
        items: [
          { type: 'label', id: 'bw-group-by', text: t('viewOptions.groupBy') },
          { id: 'workspace', label: t('viewOptions.byWorkspace'), icon: icon('IconFolderCloseRegular', 16) },
          { id: 'workspace-tree', label: t('viewOptions.byWorkspaceTree'), icon: icon('IconWorkspaceTreeOutlineRegular', 16) },
          { id: 'flat', label: t('viewOptions.flat'), icon: icon('IconFlatListOutlineRegular', 16) },
          { type: 'separator', id: 'bw-order-sep' },
          { type: 'label', id: 'bw-order-by', text: t('viewOptions.orderBy') },
          { id: 'manual', label: t('viewOptions.manualOrder'), icon: icon('IconChevronsUpDownOutlineRegular', 16) },
          { id: 'updated', label: t('viewOptions.updatedOrder'), icon: icon('IconClockOutlineRegular', 16) },
          ...(hasFilter ? [
            { type: 'separator', id: 'bw-filter-sep' },
            { type: 'label', id: 'bw-filter-by', text: filterLabel },
            { id: 'hide-archived', label: hideLabel, icon: icon('IconArchiveOffOutlineRegular', 16) },
            { id: 'show-archived', label: showLabel, icon: icon('IconQueueOutlineRegular', 16) },
            { id: 'only-archived', label: onlyLabel, icon: icon('IconArchiveCheckOutlineRegular', 16) },
          ] : []),
          { type: 'separator', id: 'bw-wsgroup-sep' },
          // Issue #7 grouping strategy (v0.21.0): the same tri-state the
          // settings card drives; both faces read and write the one store
          // key. Meaningless without the tree, so flat mode disables it.
          { type: 'label', id: 'bw-ws-group-by', text: t('viewOptions.wsGroupBy') },
          { id: 'ws-disk', label: t('viewOptions.wsByDisk'), disabled: groupBy === 'flat' },
          { id: 'ws-disk-slash', label: t('viewOptions.wsByDiskSlash'), disabled: groupBy === 'flat' },
          { id: 'ws-slash', label: t('viewOptions.wsBySlash'), disabled: groupBy === 'flat' },
          { type: 'separator', id: 'bw-slash-sep' },
          // Session grouping keeps its v0.13 toggle here; the workspace name
          // layer gained the strategy section above in v0.21.0.
          { id: 'session-slash', label: t('viewOptions.sessionSlash'), disabled: groupBy === 'flat' },
          { type: 'separator', id: 'bw-session-pos-sep' },
          // Issue #34: a workspace's own sessions can sit above or below its
          // disk-nested child workspaces. Flat mode has no nesting to reorder.
          { type: 'label', id: 'bw-session-pos', text: t('viewOptions.sessionPosition') },
          { id: 'session-before', label: t('viewOptions.sessionBefore'), disabled: groupBy === 'flat' },
          { id: 'session-after', label: t('viewOptions.sessionAfter'), disabled: groupBy === 'flat' },
        ],
        selectedIds: [groupBy, orderBy]
          .concat(sessionSlash ? ['session-slash'] : [])
          // Exactly one filter pick is selected; the default pick is a real
          // item.
          .concat(filter === 'show' ? ['show-archived'] : filter === 'only' ? ['only-archived'] : ['hide-archived'])
          .concat(workspaceGroupMode === 'disk' ? ['ws-disk'] : [])
          .concat(workspaceGroupMode === 'disk-slash' ? ['ws-disk-slash'] : [])
          .concat(workspaceGroupMode === 'slash' ? ['ws-slash'] : [])
          .concat(sessionPosition === 'after' ? ['session-after'] : ['session-before']),
        onSelect: (id) => {
          if (id === 'workspace' || id === 'workspace-tree' || id === 'flat') { onPick('groupBy', id); setOpen(false); return }
          if (id === 'manual' || id === 'updated') { onPick('orderBy', id); setOpen(false); return }
          if (id === 'hide-archived') { onFilterPick('default'); setOpen(false); return }
          if (id === 'show-archived') { onFilterPick('show'); setOpen(false); return }
          if (id === 'only-archived') { onFilterPick('only'); setOpen(false); return }
          if (id === 'ws-disk' || id === 'ws-disk-slash' || id === 'ws-slash') { onWsGroupPick(id.slice(3)); setOpen(false); return }
          if (id === 'session-slash') { onToggle('sessionTitleSlash', !sessionSlash); return }
          if (id === 'session-before' || id === 'session-after') { onSessionPositionPick(id === 'session-after' ? 'after' : 'before'); setOpen(false); return }
        },
        align: 'end',
        dense: true,
        portal: true,
        listClassName: 'bw-view-options-menu',
        anchor: toolbarHint(official('viewOptions.label') || t('viewOptions.label'), E('button', {
          type: 'button', className: 'bw-icon-btn',
          'aria-label': official('viewOptions.label') || t('viewOptions.label'),
          onClick: () => setOpen(v => !v),
        }, icon('IconSlidersTwoOutlineRegular', 16)), { disabled: open }),
      })
    }

    /* --------------------- customization dialog ----------------------- */

    const SWATCHES = ['', '#5b8def', '#3fb950', '#d29922', '#f85149', '#a371f7', '#39c5cf', '#ec6cb9', '#ff9f45', '#6e7681']
    // Outline-color presets: gray (the default), black, white, brand blue — the
    // native picker next to them covers everything else, and "auto" derives the
    // contrasting pole from the font color.
    const STROKE_PRESETS = ['#808080', '#000000', '#ffffff', '#5b8def']
    const GLOW_MAX = 14
    const ICON_CHOICES = [
      'solid', 'outline', 'none',
      'IconProjectAddOutline16', 'IconBranchOutline16', 'IconArchiveOutline20', 'IconCodeOutline16',
      'IconDataOutline16', 'IconGoalOutline16', 'IconGlobeOutline14', 'IconInspectOutline12',
      'IconCopyOutline16', 'IconLinkOutline16', 'IconListPenOutline16', 'IconChecklistOutline14',
      'IconBrowseOutline16', 'IconDownloadOutline16', 'IconContextInjectionOutline16',
      'IconCordisPluginOutline14', 'IconApiOutline14', 'IconAgentPresetOutline16', 'IconEnhanceOutline16',
      'IconSkillOutline16', 'IconSparkle16', 'IconNewChatOutline16',
      'IconCheckOutline14', 'IconCheckOutline16', 'IconChevronDownOutline14', 'IconChevronLeftOutline14',
      'IconChevronRightOutline14', 'IconChevronUpOutline14', 'IconCloseOutline16', 'IconDarkOutline16',
      'IconEditOutline16', 'IconFolderClose16', 'IconFolderOpen16',
      'IconFolderOpenOutline16', 'IconFullscreenOutline16', 'IconLightOutline16', 'IconLinkOutline14',
      'IconLoadingOutline16', 'IconPanelLeftOutline16', 'IconPaperclipOutline16', 'IconPersonalizationOutline16',
      'IconPlayOutline16', 'IconPauseOutline16', 'IconPlusOutline16', 'IconQuestionOutline14',
      'IconQueueOutline14', 'IconRefreshOutline14', 'IconRefreshOutline16', 'IconRightUpOutline14',
      'IconSearchOutline16', 'IconSendOutline14', 'IconSettingsOutline14',
      'IconSettingsOutline16', 'IconShareOutline16', 'IconStopFill16', 'IconThinkOutline14',
      'IconThinkOutline16', 'IconTrashOutline16', 'IconUserOutline16', 'IconWarningOutline16',
      'IconLikeOutline16', 'IconDislikeOutline16', 'IconFollowsystemOutline16',
      'IconAlarmClockOutline16', 'IconClockOutline16', 'IconDatabaseOutline16',
      // Historical candidates: ICON_PICKER_CHOICES keeps only what this host
      // actually exports, so names retired upstream simply drop out.
      'IconPaperPlaneOutline14', 'IconShieldOutline16', 'IconPlanOutline14',
      'IconWrapLinesOutline16', 'IconCompactOutline16',
      // Renamed Regular/Medium generation (pin/archive-check/tree/list glyphs).
      // Historical 14/16/20 names above resolve through resolveIconName's
      // suffix fallback, so both spellings coexist here.
      'IconPinOutlineRegular', 'IconPinFillRegular', 'IconSlidersTwoOutlineRegular',
      'IconArchiveCheckOutlineRegular', 'IconUnarchiveOutlineRegular',
      'IconWorkspaceTreeOutlineRegular', 'IconFlatListOutlineRegular',
      'IconChevronsUpDownOutlineRegular', 'IconGaugeOutlineRegular',
      'IconInfoOutlineRegular', 'IconWarningTriangleOutlineRegular',
      'IconCompareSplitOutlineRegular', 'IconPluginPinwheelOutlineRegular',
      'IconMicrophoneOutlineRegular', 'IconSendOutlineRegular',
      'IconTreeCornerRegular', 'IconDeliverDocRegular', 'IconWrapFillRegular',
      // Users pair (agent-team / subagent surfaces), filtered if this host
      // does not export it.
      'IconUsersOutlineRegular', 'IconUsersOutlineMedium',
    ]

    /**
     * What the picker actually offers on THIS host: every legacy slot, plus the
     * primitives this page's icon module really exports, deduped by resolved
     * name so two spellings can never double a cell. Computed once — the icon
     * module is fixed for the lifetime of the page.
     */
    const ICON_PICKER_CHOICES = (() => {
      const seen = new Set()
      return ICON_CHOICES.filter((mode) => {
        if (mode === 'solid' || mode === 'outline' || mode === 'none') return true
        const name = resolveIconName(mode)
        if (name === '' || seen.has(name)) return false
        seen.add(name)
        return true
      })
    })()

    /**
     * Emoji tab (issue #24): a short common set plus free input, deliberately
     * independent of ICON_CHOICES — these are text glyphs, not primitives
     * exports, so the host filter above must never see them.
     */
    const EMOJI_CHOICES = [
      '🚀', '✨', '🔥', '⭐', '🌟', '💡', '📦', '📁', '📂', '🗂️', '🧩', '🛠️',
      '⚙️', '🔧', '🔨', '🧪', '🧬', '🔬', '📊', '📈', '📉', '🗺️', '🌐', '🧭',
      '🏠', '🏢', '🏗️', '🧱', '🌱', '🌳', '🍀', '🌸', '🌈', '☀️', '🌙', '⚡',
      '❄️', '💧', '🌊', '🎯', '🎨', '🎵', '🎮', '🏆', '🥇', '💎', '🔑', '🔒',
      '🔓', '📌', '📎', '🔖', '🧠', '🤖', '👾', '🐙', '🐳', '🦊', '🐼', '🦄',
      '🍎', '🍋', '🍇', '🍩', '☕', '🧊',
    ].map((emoji) => ICON_EMOJI_PREFIX + emoji)

    /* ========= theme-aware auto appearance for NEW items (v0.25.0) ========= */

    /**
     * Live light/dark signal. The shipped theme runtime toggles the BOOLEAN
     * attribute `data-ds-dark-theme` on <body>
     * (packages/client/ui-theme/src/boot-theme.ts), so that attribute — not a
     * luminance guess and not `prefers-color-scheme` (the host resolves `system`
     * itself and may disagree with the OS) — is the authority.
     *
     * A module-level store lets every row re-render on a flip without threading a
     * prop through the tree, and it keeps the pure resolvers below testable:
     * they take the flag as an argument.
     */
    let autoThemeDark = false
    const autoThemeListeners = new Set()
    let autoThemeObserver = null
    const readThemeDark = () => {
      try { return document.body.hasAttribute('data-ds-dark-theme') === true } catch (error) { return false }
    }
    // getSnapshot must stay cheap and stable: a boolean read per render.
    const autoThemeDarkNow = () => {
      const next = readThemeDark()
      if (next !== autoThemeDark) autoThemeDark = next
      return autoThemeDark
    }
    const subscribeAutoTheme = (listener) => {
      autoThemeListeners.add(listener)
      if (autoThemeObserver === null) {
        autoThemeDarkNow()
        try {
          autoThemeObserver = new MutationObserver(() => {
            const next = readThemeDark()
            if (next === autoThemeDark) return
            autoThemeDark = next
            for (const fn of [...autoThemeListeners]) {
              try { fn() } catch (error) { /* a listener must never break the flip */ }
            }
          })
          autoThemeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
        } catch (error) { autoThemeObserver = undefined }
      }
      return () => { autoThemeListeners.delete(listener) }
    }
    /** Subscribe a component to the theme flip (rows repaint with the other pool). */
    const useAutoThemeDark = () => {
      if (typeof React.useSyncExternalStore !== 'function') return autoThemeDarkNow()
      return React.useSyncExternalStore(subscribeAutoTheme, autoThemeDarkNow, autoThemeDarkNow)
    }


    /**
     * Icon pool of the same toggle: names from the EXISTING candidate list
     * (ICON_CHOICES), so the set stays the host's own and the runtime filter
     * below drops whatever this host does not export — exactly like the icon
     * picker. Legacy folder modes (solid/outline) and 'none' stay out: the
     * point is a visible, distinct glyph per item.
     */
    const AUTO_ICON_POOL = [
      'IconBranchOutline16', 'IconCodeOutline16', 'IconDataOutline16', 'IconGoalOutline16',
      'IconGlobeOutline14', 'IconListPenOutline16', 'IconChecklistOutline14', 'IconBrowseOutline16',
      'IconDownloadOutline16', 'IconApiOutline14', 'IconSkillOutline16', 'IconSparkle16',
    ]

    /** How many recent draws the next draw tries to avoid (per pool). */
    const AUTO_RECENT_WINDOW = 3

    /** Fisher-Yates on a copy; `random` is injectable so tests are deterministic. */
    const autoShuffle = (list, random) => {
      const out = list.slice()
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1))
        const swap = out[i]
        out[i] = out[j]
        out[j] = swap
      }
      return out
    }

    /**
     * Draw-without-replacement drawer: a shuffled BAG per pool, refilled with
     * the pool minus the last AUTO_RECENT_WINDOW draws. One bag cycle never
     * repeats a value, and the refill keeps a value from coming back
     * immediately after the cycle boundary — consecutive new items therefore
     * look clearly different, which pure Math.random() would not guarantee.
     * Colors and icons draw from independent bags. (Pure; unit-tested.)
     * @param colors - fixed color pool.
     * @param icons - fixed icon pool (already filtered for this host).
     * @param random - [0,1) source, defaults to Math.random.
     * @returns `{ nextColor(), nextIcon() }`, each null when its pool is empty.
     */
    const createAutoStyler = (colors, icons, random = Math.random) => {
      const bags = { color: [], icon: [] }
      const recent = { color: [], icon: [] }
      const draw = (kind, pool) => {
        if (!Array.isArray(pool) || pool.length === 0) return null
        if (bags[kind].length === 0) {
          const blocked = new Set(recent[kind])
          const fresh = pool.filter((value) => !blocked.has(value))
          bags[kind] = autoShuffle(fresh.length > 0 ? fresh : pool.slice(), random)
          recent[kind] = []
        }
        const value = bags[kind].pop()
        recent[kind].push(value)
        while (recent[kind].length > AUTO_RECENT_WINDOW) recent[kind].shift()
        return value
      }
      return {
        nextColor: () => draw('color', colors),
        nextIcon: () => draw('icon', icons),
      }
    }

    /* ------------------ end of the pure auto-style block ------------------ */

    /** What this host can actually render, resolved once (the icon set is fixed per page). */
    const AUTO_ICON_CHOICES = AUTO_ICON_POOL.filter((name) => resolveIconName(name) !== '')
    // The bag draws SLOT TOKENS (not colours): the same draw stays valid in both
    // themes, so a theme flip never invalidates the recent-draw window.
    const autoStyler = createAutoStyler(AUTO_COLOR_TOKENS, AUTO_ICON_CHOICES)

    /** Tab icon draw pool: broader than row autoStyle's pool, filtered to glyphs this host exports. */
    const TAB_AUTO_ICON_POOL = [
      ...AUTO_ICON_POOL,
      'IconCubeOutlineRegular', 'IconTerminalOutlineRegular', 'IconHubOutlineRegular',
      'IconWindowOutlineRegular', 'IconScreenshotOutlineRegular', 'IconPackageAddOutlineRegular',
      'IconGaugeOutlineRegular', 'IconKeyboardOutlineRegular', 'IconCursorOutlineRegular',
      'IconQuoteOutlineRegular', 'IconDeliverDocRegular', 'IconCompareSplitOutlineRegular',
      'IconPluginPinwheelOutlineRegular', 'IconTreeCornerRegular', 'IconShieldOutline16',
      'IconArchiveOutline20', 'IconDatabaseOutline16', 'IconClockOutline16', 'IconPinOutlineRegular',
      'IconContextInjectionOutline16', 'IconCordisPluginOutline14', 'IconEnhanceOutline16',
      'IconLinkOutline16', 'IconSendOutline16',
    ]
    const TAB_AUTO_ICON_CHOICES = (() => {
      const seen = new Set()
      const out = []
      for (const name of TAB_AUTO_ICON_POOL) {
        const resolved = resolveIconName(name)
        if (resolved !== '' && !seen.has(resolved)) { seen.add(resolved); out.push(resolved) }
      }
      return out
    })()
    const tabAutoStyler = createAutoStyler(AUTO_COLOR_TOKENS, TAB_AUTO_ICON_CHOICES)

    /**
     * Appearance controls shared by the per-row dialog and the settings card's
     * "default appearance" section: color, glow, weight, shadow, the text
     * outline (on/off + width + color) and — where the row actually renders
     * one — the folder glyph. Since v0.10.1 the outline color is a normal
     * choice (presets + picker, gray by default); "auto" is the mode that
     * derives the contrasting pole from the effective font color, so a palette
     * flip keeps working without a re-render.
     */
    function AppearanceControls({ value, onChange, allowIcon, t }) {
      const appearance = readAppearance(value)
      // Subscribe to the theme flip: a row may carry an `auto:N` token, and the
      // controls must show/preview the colour that token paints right now.
      useAutoThemeDark()
      // Displayed/every control below uses the RESOLVED hex; the raw value stays
      // in the draft, so committing without touching the colour keeps the token
      // (and with it the theme-following behaviour).
      const color = resolveColorValue(appearance.color || '')
      const glow = appearance.glow
      const weight = appearance.weight
      const shadow = appearance.shadow
      const stroke = appearance.stroke
      const strokeWidth = appearance.strokeWidth
      const strokeColor = appearance.strokeColor
      const iconMode = value && value.icon ? value.icon : 'solid'
      // The glyph this choice actually resolves to on THIS host: a value saved
      // before the host renamed its icon set still highlights a real cell.
      const activeGlyph = resolveIconName(iconMode)
      // Issue #24: the picker grew an Emoji tab; keep its tab and free-input
      // draft in sync with the committed value without resetting the draft on
      // an invalid mid-IME composition.
      const [iconTab, setIconTab] = React.useState(isEmojiIcon(iconMode) ? 'emoji' : 'icons')
      const [emojiDraft, setEmojiDraft] = React.useState(emojiIconValue(iconMode))
      React.useEffect(() => {
        const next = emojiIconValue(iconMode)
        setEmojiDraft(next)
        if (next !== '') setIconTab('emoji')
      }, [iconMode])
      const patch = (next) => { if (typeof onChange === 'function') onChange(next) }
      const fieldLabel = (key, label) => E('div', { className: 'bw-setting-head' }, label,
        E(ResetSetting, {
          label, t, plugin: ['strokeWidth', 'strokeColor', 'icon'].includes(key),
          onReset: () => {
            if (key === 'icon') { setIconTab('icons'); setEmojiDraft(''); patch({ icon: 'solid' }) }
            else patch({ [key]: DEFAULT_APPEARANCE[key] })
          },
        }))
      const chooseEmoji = (raw) => {
        const parsed = parseEmojiIcon(raw)
        if (parsed === '') return
        setEmojiDraft(parsed)
        patch({ icon: ICON_EMOJI_PREFIX + parsed })
      }
      const channels = colorToRgb(color)
      const setChannel = (index, raw) => {
        const n = Math.max(0, Math.min(255, parseInt(raw, 10) || 0))
        const base = channels || [0, 0, 0]
        const next = base.slice()
        next[index] = n
        patch({ color: rgbToHex(next[0], next[1], next[2]) })
      }
      const previewShadows = []
      if (glow > 0 && color) previewShadows.push('0 0 ' + glow + 'px ' + color)
      if (shadow) previewShadows.push('1px 1px 2px rgba(0,0,0,.85)')
      // The preview must show the REAL outline: with no custom color the pole
      // comes from the preview text's own computed color, so it reads correctly
      // in the current theme (including a background plugin's light/dark flip).
      const previewRef = React.useRef(null)
      React.useEffect(() => {
        const el = previewRef.current
        if (!el || typeof getComputedStyle !== 'function') return undefined
        const sample = () => {
          try {
            const rgb = parseCssColor(getComputedStyle(el).color)
            if (rgb) el.style.setProperty('--bw-stroke-color', contrastStrokeColor(rgb))
          } catch (error) { /* best effort: the CSS fallback stays in place */ }
        }
        sample()
        const poll = setInterval(sample, 1500)
        return () => clearInterval(poll)
      }, [color, stroke])
      const previewStroke = strokeStyleOf(appearance)
      return E('div', { className: 'bw-appearance' },
        E('div', { className: 'bw-field' },
          fieldLabel('color', t('custom.color')),
          E('div', { className: 'bw-dialog-input-row' },
            SWATCHES.map((swatch) => E('button', {
              key: swatch || 'none',
              type: 'button',
              className: cls('bw-swatch', color === swatch && 'bw-swatch-active'),
              style: swatch === '' ? undefined : { background: swatch },
              'aria-label': swatch === '' ? t('custom.reset') : swatch,
              onClick: () => patch({ color: swatch }),
            })),
            E('input', {
              type: 'color',
              className: 'bw-color-input',
              value: color || '#5b8def',
              onChange: (e) => patch({ color: e.target.value }),
            }),
          ),
          E('div', { className: 'bw-rgb-row' },
            ['R', 'G', 'B'].map((label, index) => E('label', { key: label, className: 'bw-rgb-label' },
              label,
              E('input', {
                type: 'number',
                className: 'bw-rgb-input',
                min: 0,
                max: 255,
                value: channels ? channels[index] : '',
                placeholder: '—',
                onChange: (e) => setChannel(index, e.target.value),
              }),
            )),
          ),
        ),
        E('div', { className: 'bw-field' },
          fieldLabel('glow', t('custom.glow')),
          E('div', { className: 'bw-glow-row' },
            E('input', {
              type: 'range',
              className: 'bw-slider',
              min: 0,
              max: GLOW_MAX,
              step: 1,
              value: glow,
              'aria-label': t('custom.glow'),
              onChange: (e) => patch({ glow: Number(e.target.value) }),
            }),
            E('span', { className: 'bw-glow-value' }, glow === 0 ? t('custom.none') : glow + 'px'),
          ),
        ),
        E('div', { className: 'bw-field' },
          fieldLabel('weight', t('custom.weight')),
          E('div', { className: 'bw-seg' },
            [400, 500, 600, 700].map((wt) => E('button', {
              key: String(wt),
              type: 'button',
              className: cls('bw-seg-btn', weight === wt && 'bw-seg-btn-active'),
              onClick: () => patch({ weight: wt }),
            }, wt === 400 ? t('custom.weight.regular') : wt === 500 ? t('custom.weight.medium') : wt === 600 ? t('custom.weight.semibold') : t('custom.weight.bold'))),
          ),
        ),
        E('div', { className: 'bw-field' },
          fieldLabel('shadow', t('custom.shadow')),
          E('div', { className: 'bw-seg' },
            E('button', { type: 'button', className: cls('bw-seg-btn', !shadow && 'bw-seg-btn-active'), onClick: () => patch({ shadow: false }) }, t('custom.none')),
            E('button', { type: 'button', className: cls('bw-seg-btn', shadow && 'bw-seg-btn-active'), onClick: () => patch({ shadow: true }) }, t('settings.on')),
          ),
        ),
        E('div', { className: 'bw-field' },
          fieldLabel('stroke', t('custom.stroke')),
          E('div', { className: 'bw-seg' },
            E('button', { type: 'button', className: cls('bw-seg-btn', !stroke && 'bw-seg-btn-active'), onClick: () => patch({ stroke: false }) }, t('settings.off')),
            E('button', { type: 'button', className: cls('bw-seg-btn', stroke && 'bw-seg-btn-active'), onClick: () => patch({ stroke: true }) }, t('settings.on')),
          ),
          fieldLabel('strokeWidth', t('custom.strokeWidth')),
          E('div', { className: 'bw-glow-row' },
            E('input', {
              type: 'range',
              className: 'bw-slider',
              min: 0.5,
              max: STROKE_MAX,
              step: 0.5,
              value: strokeWidth,
              'aria-label': t('custom.strokeWidth'),
              onChange: (e) => patch({ strokeWidth: Number(e.target.value) }),
            }),
            E('span', { className: 'bw-glow-value' }, strokeWidth + 'px'),
          ),
        ),
        E('div', { className: 'bw-field' },
          fieldLabel('strokeColor', t('custom.strokeColor')),
          E('div', { className: 'bw-dialog-input-row' },
            E('button', {
              type: 'button',
              className: cls('bw-swatch', 'bw-swatch-wide', strokeColor === STROKE_AUTO && 'bw-swatch-active'),
              title: t('custom.strokeColor.auto'),
              onClick: () => patch({ strokeColor: STROKE_AUTO }),
            }, t('custom.strokeColor.auto')),
            STROKE_PRESETS.map((value) => E('button', {
              key: value,
              type: 'button',
              className: cls('bw-swatch', strokeColor === value && 'bw-swatch-active'),
              style: { background: value },
              'aria-label': value,
              title: value,
              onClick: () => patch({ strokeColor: value }),
            })),
            E('input', {
              type: 'color',
              className: 'bw-color-input',
              value: colorToRgb(strokeColor) ? strokeColor : DEFAULT_APPEARANCE.strokeColor,
              onChange: (e) => patch({ strokeColor: e.target.value }),
            }),
          ),
          E('div', { className: 'bw-hint' }, t('custom.stroke.hint')),
        ),
        allowIcon ? E('div', { className: 'bw-field' },
          fieldLabel('icon', t('custom.icon')),
          E('div', { className: 'bw-icon-tabs', role: 'tablist', 'aria-label': t('custom.icon') },
            E('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': iconTab === 'icons',
              className: cls('bw-icon-tab', iconTab === 'icons' && 'bw-icon-tab-active'),
              onClick: () => setIconTab('icons'),
            }, t('custom.icon.defaults')),
            E('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': iconTab === 'emoji',
              className: cls('bw-icon-tab', iconTab === 'emoji' && 'bw-icon-tab-active'),
              onClick: () => setIconTab('emoji'),
            }, t('custom.icon.emoji')),
          ),
          iconTab === 'emoji'
            ? E('div', { className: 'bw-emoji-panel' },
              E('div', { className: 'bw-icon-grid bw-emoji-grid' },
                EMOJI_CHOICES.map((mode) => E('button', {
                  key: mode,
                  type: 'button',
                  className: cls('bw-icon-cell', 'bw-emoji-cell', iconMode === mode && 'bw-icon-cell-active'),
                  title: mode.slice(ICON_EMOJI_PREFIX.length),
                  'aria-label': mode.slice(ICON_EMOJI_PREFIX.length),
                  onClick: () => chooseEmoji(mode.slice(ICON_EMOJI_PREFIX.length)),
                }, E('span', { className: 'bw-icon-emoji', 'aria-hidden': 'true' }, mode.slice(ICON_EMOJI_PREFIX.length)))),
              ),
              E('div', { className: 'bw-emoji-custom' },
                E('input', {
                  type: 'text',
                  className: 'bw-emoji-input',
                  value: emojiDraft,
                  maxLength: 24,
                  placeholder: '😀',
                  'aria-label': t('custom.icon.emoji'),
                  spellCheck: false,
                  autoComplete: 'off',
                  onChange: (e) => { const raw = e.target.value; setEmojiDraft(raw); chooseEmoji(raw) },
                }),
              ),
              E('div', { className: 'bw-hint' }, t('custom.icon.emojiHint')),
            )
            : E('div', { className: 'bw-icon-grid' },
              ICON_PICKER_CHOICES.map((mode) => E('button', {
                key: mode,
                type: 'button',
                // A value saved before an alias flip still highlights the cell it
                // now resolves to, instead of leaving the grid with no selection.
                className: cls('bw-icon-cell',
                  (iconMode === mode || (activeGlyph !== '' && resolveIconName(mode) === activeGlyph)) && 'bw-icon-cell-active'),
                title: mode === 'solid' ? t('custom.icon.solid') : (mode === 'outline' ? t('custom.icon.outline') : mode),
                'aria-label': mode === 'solid' ? t('custom.icon.solid') : (mode === 'outline' ? t('custom.icon.outline') : mode),
                onClick: () => patch({ icon: mode }),
              }, mode === 'none' ? E('span', { className: 'bw-icon-none' }) : iconOf(mode, false))),
            ),
        ) : null,
        E('div', { className: 'bw-field' },
          t('custom.preview'),
          E('div', {
            ref: previewRef,
            className: 'bw-preview',
            style: {
              color: color || undefined,
              fontWeight: weight > 0 ? weight : undefined,
              textShadow: previewShadows.length > 0 ? previewShadows.join(',') : undefined,
              ...(previewStroke || null),
            },
          },
            allowIcon ? E('span', { className: 'bw-preview-icon' }, iconOf(iconMode, true)) : null,
            E('span', { className: 'bw-preview-label' }, t('custom.preview.sample')),
          ),
        ),
      )
    }

    /**
     * Per-row appearance dialog: the shared controls plus the commit / reset
     * semantics. Committing exactly the default appearance (with the default
     * solid icon) clears the row's entry instead of pinning a redundant copy;
     * Reset removes the entry outright.
     */
    function CustomizeDialog({ open, seedKey, initial, defaults, kind, onChange, onReset, onClose, t }) {
      // Icons render only for workspace / workspace-folder rows. Session rows
      // already carry the official status dot (pending/running/done) in the
      // leading slot, and session sub-group rows have no icon either — so the
      // icon grid is offered only where it actually displays.
      const allowIcon = kind === 'folder' || kind === 'workspace'
      const fallback = readAppearance(defaults)
      const [draft, setDraft] = React.useState(DEFAULT_APPEARANCE)
      // The seed reads the CURRENT initial through a ref, and the effect keys
      // on the edited row (seedKey) instead of the initial object: the owner
      // rebuilds that object on every render, and a running Session re-renders
      // the browser every few seconds — keying on the object re-seeded the
      // draft mid-edit and threw the operator's picks away (the "flash back to
      // default" report). Only opening the dialog or switching rows re-seeds.
      const initialRef = React.useRef(initial)
      initialRef.current = initial
      React.useEffect(() => {
        if (!open) return
        const seed = initialRef.current
        const base = readAppearance(seed)
        setDraft({ ...base, icon: (seed && seed.icon) || 'solid' })
      }, [open, seedKey])
      if (!open) return null
      const unchanged = APPEARANCE_FIELDS.every((field) => draft[field] === fallback[field])
        && (!allowIcon || (draft.icon || 'solid') === 'solid')
      const commit = () => {
        const entry = {
          color: draft.color,
          glow: draft.glow,
          weight: draft.weight > 0 ? draft.weight : undefined,
          shadow: draft.shadow || undefined,
          stroke: draft.stroke,
          strokeWidth: draft.strokeWidth,
          ...(allowIcon ? { icon: draft.icon || 'solid' } : {}),
        }
        onChange(unchanged ? null : entry)
        onClose()
      }
      return E(ui.Modal, {
        open: true,
        onClose,
        closeLabel: t('close'),
        title: t('custom.title'),
        // issue #10: 限高 + 内容滚动,窗口矮于内容时 footer 按钮仍可见可点
        className: 'bw-custom-dialog',
        contentClassName: 'bw-custom-scroll',
        footer: E('div', { className: 'bw-modal-actions' },
          E(BTN, { variant: 'outline', onClick: () => { onReset(); onClose() } }, t('custom.reset')),
          E(BTN, { variant: 'primary', onClick: commit }, t('custom.done')),
        ),
      },
        E('div', { className: 'bw-modal-body' },
          E(AppearanceControls, {
            value: draft,
            // patch.icon must WIN: the trailing fallback only fills the
            // field readAppearance drops, never overrides a fresh pick
            // (issue #9: the old spelling made the icon grid a no-op).
            onChange: (patch) => setDraft((prev) => ({ ...readAppearance(prev), ...patch, icon: patch.icon || prev.icon || 'solid' })),
            allowIcon,
            t,
          }),
        ),
        StyleNode(),
      )
    }

    /* ------------------------- settings page ------------------------- */

    // Issues #37/#38/#39/#40/#41: settings are one tab per section, and each
    // setting is a self-contained block. Explanations live behind an info
    // affordance beside the label, so a long hint can never look like it
    // belongs to the row below it.
    const SETTINGS_TABS = [
      ['tree', 'settings.group.tree'],
      ['interaction', 'settings.group.interaction'],
      ['appearance', 'settings.group.appearance'],
    ]

    function SettingsInfo({ label }) {
      if (!label) return null
      const InfoIcon = ui.IconInfoOutlineRegular
      const glyph = InfoIcon
        ? E(InfoIcon, { className: 'bw-info-icon', 'aria-hidden': 'true' })
        : E('span', { className: 'bw-info-glyph', 'aria-hidden': 'true' }, 'i')
      const hasTooltip = typeof ui.Tooltip === 'function'
      const anchor = E('button', {
        type: 'button',
        className: 'bw-info',
        'aria-label': label,
        // With Tooltip mounted, a native title would pop up on top of it.
        title: hasTooltip ? undefined : label,
      }, glyph)
      // Tooltip is optional: a host without it still gets a native title.
      return hasTooltip
        ? E(ui.Tooltip, { label, side: 'top', maxWidth: 320, portal: true, openOnClick: true }, anchor)
        : anchor
    }

    // Select by the same primary indicator as the row; live work wins over completion.
    const statusFilters = { all: null, unread: 'done', pending: 'warning', running: 'ongoing', failed: 'error' }
    const filterStateOf = row => {
      const displayed = row.archived ? { ...row, completed: false } : row
      return primaryStatusOf(sessionStatusesOf(displayed)).state
    }

    // One status lamp per workspace tab: failure first, then pending, running
    // and unread completion. The values are the official StateDot states.
    const TAB_LIGHT_RANK = { error: 4, warning: 3, ongoing: 2, done: 1 }
    const tabLightStateOfRows = (rows) => {
      let best = null
      for (const row of rows || []) {
        const state = filterStateOf(row)
        if ((TAB_LIGHT_RANK[state] || 0) > (TAB_LIGHT_RANK[best] || 0)) best = state
      }
      return best
    }

    // Resolve only on a deliberate tab switch, never on refresh or a status update.
    const attentionSessionOf = (ids, items, rowsOf) => {
      let best, rank = 0
      for (const workspace of items || []) {
        if (!ids?.has(workspace.workspaceId)) continue
        for (const row of rowsOf(workspace)) {
          const state = filterStateOf(row)
          if (state === 'ongoing' || !TAB_LIGHT_RANK[state]) continue
          const next = TAB_LIGHT_RANK[state]
          if (next > rank || (next === rank && row.updatedAt > best.updatedAt)) {
            best = row
            rank = next
          }
        }
      }
      return best?.id
    }

    const workspaceTabPrefix = 'workspace:'
    // Sidebar passes undefined; session.new calls the same service with no args.
    // Scope the default to the mounted tab, never to the persisted filter alone.
    const bindSessionTab = (navigation, registry, tab) => {
      if (!tab.startsWith(workspaceTabPrefix) || typeof registry?.getSnapshot !== 'function') return
      const id = tab.slice(workspaceTabPrefix.length)
      const own = Object.getOwnPropertyDescriptor(navigation, 'startSession')
      const original = navigation.startSession
      if (!id || typeof original !== 'function' || (own ? !own.writable : !Object.isExtensible(navigation))) return
      let active = true
      function startSession(...args) {
        if (active && args[0] === undefined && args[1] === undefined) {
          const snapshot = registry.getSnapshot()
          if (snapshot.phase === 'ready' && snapshot.items.some(item => item.workspaceId === id)) args[0] = id
        }
        return original.apply(this, args)
      }
      if (!Reflect.defineProperty(navigation, 'startSession', own ? { value: startSession }
        : { configurable: true, writable: true, value: startSession })) return
      return () => {
        active = false
        // Cordis may proxy each method read. Compare the actual descriptor,
        // and leave any newer wrapper installed by another plugin alone.
        if (Object.getOwnPropertyDescriptor(navigation, 'startSession')?.value !== startSession) return
        if (own) Object.defineProperty(navigation, 'startSession', own)
        else delete navigation.startSession
      }
    }

    const groupHasMembers = group => group.workspaces.length > 0 || group.folders.some(groupHasMembers)
    const workspaceTabsOf = (tree, parents, t) => {
      const all = { id: 'all', name: t('tabs.all') }
      if (tree.folders.some(groupHasMembers)) {
        return [all,
          ...tree.folders.map(node => ({ id: node.id, name: folderLabelOf(node), drop: true })),
          { id: 'ungrouped', name: t('tabs.ungrouped'), drop: true },
        ]
      }
      const roots = tree.workspaces.filter(entry => parents.get(entry.workspaceId) === undefined)
      return roots.length ? [all, ...roots.map(entry => ({
        id: workspaceTabPrefix + entry.workspaceId, name: entry.title || entry.leaf, path: entry.path,
      }))] : []
    }

    // A workspace tab follows disk ancestry even when the list hides directory nesting.
    const inDiskSubtree = (parents, id, root) => {
      for (let cursor = id; cursor; cursor = parents.get(cursor)) {
        if (cursor === root) return true
      }
      return false
    }
    const workspaceScope = (tree, tab, parents) => {
      if (tab === 'all') return { level: tree, ids: null }
      let level
      if (tab === 'ungrouped' || tab.startsWith(workspaceTabPrefix)) {
        const root = tab === 'ungrouped' ? null : tab.slice(workspaceTabPrefix.length)
        const seq = tree.seq.filter(item => item.kind === 'ws' && (!root || inDiskSubtree(parents, item.entry.workspaceId, root)))
        if (root && !seq.length) return { level: tree, ids: null }
        level = { ...tree, folders: [], workspaces: seq.map(item => item.entry), seq }
      } else {
        level = tree.folders.find(node => node.id === tab)
      }
      if (!level) return { level: tree, ids: null }
      const ids = new Set()
      const walk = node => {
        for (const entry of node.workspaces) {
          ids.add(entry.workspaceId)
          if (entry.sub) walk(entry.sub)
        }
        for (const folder of node.folders) walk(folder)
      }
      walk(level)
      return { level, ids }
    }

    // Status lamp per specific workspace / group tab. The 'all' tab never gets
    // a lamp: a spinner on 'all' duplicates the specific workspace's lamp at
    // the same time without saying which workspace is running (user feedback).
    // Scope comes from workspaceScope so an empty scope never borrows another
    // tab's or the global light.
    const tabLightsOfTabs = (tabs, tree, parents, byWorkspace) => {
      const lights = {}
      for (const tab of tabs || []) {
        if (tab.id === 'all') continue
        const scope = workspaceScope(tree, tab.id, parents)
        if (!scope.ids) continue
        let best = null
        for (const id of scope.ids) {
          const state = byWorkspace.get(id)
          if ((TAB_LIGHT_RANK[state] || 0) > (TAB_LIGHT_RANK[best] || 0)) best = state
        }
        if (best) lights[tab.id] = best
      }
      return lights
    }

    // Match within the tab, count attention across statuses, then page only visible content hits.
    const statusProjection = (scope, visibleRows, filter, loose = [], search) => {
      const rows = new Map()
      const counts = { unread: 0, pending: 0, running: 0, failed: 0 }
      let contentCount = 0
      const select = (sessions, workspace) => {
        const all = filter === 'all'
        const result = all && !search ? sessions : []
        const workspaceHit = search && workspace && [workspace.title, workspace.leaf]
          .some(name => name && name.toLowerCase().includes(search.query))
        for (const row of sessions) {
          const contentOnly = search && !workspaceHit && !row.title.toLowerCase().includes(search.query)
          if (contentOnly && !search.hits.has(row.id)) continue
          // Status lamps count every row in scope regardless of the selected
          // filter: in 'all' mode result is pre-aliased to sessions, so the
          // display skip below must never run before counting (it used to
          // hide running rows from counts.running and unlight the lamp).
          const state = filterStateOf(row)
          if (state === statusFilters.unread) counts.unread++
          else if (state === statusFilters.pending) counts.pending++
          else if (state === statusFilters.running) counts.running++
          else if (state === statusFilters.failed) counts.failed++
          if (!search && all && !row.pending && !row.completed) continue
          if (!all && state !== statusFilters[filter]) continue
          if (contentOnly && ++contentCount > search.limit) continue
          if (search || !all) result.push(row)
        }
        return result
      }
      const visit = level => {
        let found = false
        for (const entry of level.workspaces) {
          const own = select(visibleRows(entry), entry)
          if ((entry.sub && visit(entry.sub)) || own.length > 0) {
            rows.set(entry.workspaceId, own)
            found = true
          }
        }
        for (const folder of level.folders) if (visit(folder)) found = true
        return found
      }
      visit(scope.level)
      const unowned = scope.ids ? [] : select(loose)
      return { rows, counts, unowned, contentCount }
    }

    const tabMoveOf = (tree, source, target) => {
      if (!source || target === 'all') return null
      const groupId = target === 'ungrouped' ? null : target
      if ((source.groupId || null) === groupId) return null
      if (groupId && !tree.folders.some(node => node.id === groupId)) return null
      // A workspace nested under a disk parent belongs to another scope.
      const level = source.groupId ? findWorkspaceGroup(tree, source.groupId) : tree
      if (!level || !level.workspaces.some(entry => entry.workspaceId === source.workspaceId)) return null
      return { type: 'assignWorkspace', workspaceId: source.workspaceId, groupId }
    }
    const findWorkspaceGroup = (level, id) => {
      for (const child of level.folders) {
        if (child.id === id) return child
        const match = findWorkspaceGroup(child, id)
        if (match) return match
      }
      return null
    }

    const TAB_ROW_MIN = 1
    const TAB_ROW_MAX = 10
    const TAB_ROW_DEFAULT = 2
    const EXP_BADGE_VARIANTS = ['chevrons', 'count', 'list']
    const SHORT_STATUS_KEYS = {
      all: ['tabs.shortAll', 'tabs.tinyAll'],
      unread: ['tabs.shortUnread', 'tabs.tinyUnread'],
      pending: ['tabs.shortPending', 'tabs.tinyPending'],
      running: ['tabs.shortRunning', 'tabs.tinyRunning'],
      failed: ['tabs.shortFailed', 'tabs.tinyFailed'],
    }
    const tabRowsOf = (prefs) => {
      const raw = Math.floor(Number(prefs && prefs.tabRows))
      return Number.isFinite(raw) && raw >= TAB_ROW_MIN && raw <= TAB_ROW_MAX ? raw : TAB_ROW_DEFAULT
    }
    const expBadgeVariantOf = (prefs) => {
      const raw = prefs && prefs.expBadgeIcon
      return EXP_BADGE_VARIANTS.includes(raw) ? raw : 'list'
    }
    // Workspaces and groups share the tree row's styling key so right-click edits
    // stay in sync between tabs and the tree. Synthetic tabs use private keys.
    const tabStyleKeyOf = (tab) => {
      if (!tab || typeof tab.id !== 'string') return 'tab:all'
      if (tab.id.startsWith(workspaceTabPrefix)) return tab.id
      if (tab.id === 'all') return 'tab:all'
      if (tab.id === 'ungrouped') return 'tab:ungrouped'
      return 'group:' + tab.id
    }
    // Stable colour slot per tab: the tab icon gets colour WITHOUT writing a
    // colour into styling (which would tint the tree row's label text).
    const stableAutoColorTokenOf = (key, slotCount) => {
      const count = Number.isInteger(slotCount) && slotCount > 0 ? slotCount : 13
      let hash = 0x811c9dc5
      const text = String(key || '')
      for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i)
        hash = Math.imul(hash, 0x01000193) >>> 0
      }
      return 'auto:' + (hash % count)
    }
    // Single source of truth for workspace/group icon colour across BOTH top
    // capsules and tree row icon cells: explicit styling[key].color wins;
    // otherwise the stable auto:N slot derived from the same styling key.
    const iconColorOf = (key, entry, dark, resolveColor, slotCount) => {
      const customColor = entry && typeof entry.color === 'string' && entry.color !== '' ? resolveColor(entry.color, dark) : ''
      return customColor || resolveColor(stableAutoColorTokenOf(key, slotCount), dark)
    }
    const tabIconSpecOf = (tab, stylingMap, dark, resolveColor, slotCount) => {
      const key = tabStyleKeyOf(tab)
      const entry = (stylingMap && stylingMap[key]) || null
      const explicitIcon = entry && typeof entry.icon === 'string' && entry.icon !== '' ? entry.icon : ''
      const id = tab && typeof tab.id === 'string' ? tab.id : 'all'
      const special = id === 'all' || id === 'ungrouped'
      let defaultMode = 'builtin:folder'
      if (id === 'all') defaultMode = 'builtin:all'
      else if (id === 'ungrouped') defaultMode = 'builtin:ungrouped'
      else if (id.startsWith(workspaceTabPrefix)) defaultMode = 'builtin:workspaceFallback'
      const mode = explicitIcon || defaultMode
      const customColor = entry && typeof entry.color === 'string' && entry.color !== '' ? resolveColor(entry.color, dark) : ''
      const color = special ? customColor : iconColorOf(key, entry, dark, resolveColor, slotCount)
      return { key, mode, color }
    }
    // Measure viewport-relative bounding tops, NOT offsetTop: HoverCard wraps
    // workspace capsules in a position:relative <span>, so offsetTop inside it
    // is 0 on every row. Bounding tops relative to the viewport are invariant
    // to offsetParent wrappers.
    const tabMeasureOfElements = (elements, viewportTop) => {
      const list = elements || []
      const baseTop = Number.isFinite(viewportTop) ? viewportTop : 0
      const tops = []
      let pillH = 0
      for (const el of list) {
        if (!el || typeof el.getBoundingClientRect !== 'function') continue
        const top = Math.round(el.getBoundingClientRect().top - baseTop)
        const h = Math.round(el.getBoundingClientRect().height)
        if (!tops.some(v => Math.abs(v - top) <= 4)) tops.push(top)
        if (h > pillH) pillH = h
      }
      tops.sort((a, b) => a - b)
      return { tops, pillH }
    }
    // Viewport height (incl. its 6px top + 6px bottom padding) for N rows.
    // flex-wrap depends only on width, so hidden rows keep natural offsetTop.
    const tabVpHeightForRows = (tops, pillH, rows) => {
      const r = Math.max(TAB_ROW_MIN, Math.floor(Number(rows) || TAB_ROW_DEFAULT))
      const h = pillH > 0 ? pillH : 24
      const list = Array.isArray(tops) ? tops : []
      const pitch = list.length > 1 ? Math.max(h, list[1] - list[0]) : h + 4
      if (list.length >= r && list.length > 0) return Math.round(list[r - 1] + h + 6)
      return Math.round(12 + r * h + (r - 1) * (pitch - h))
    }

    const tabIconGlyphEl = (mode, color) => {
      const style = color ? { color } : undefined
      let inner = null
      if (mode === 'none') return null
      if (mode === 'solid') inner = icon('IconFolderCloseRegular', 13) || icon('IconFolderClose16', 13)
      else if (mode === 'outline') inner = icon('IconFolderOpenOutlineRegular', 13) || icon('IconFolderOpenOutline16', 13)
      else if (mode === 'builtin:all') inner = icon('IconLayersOutlineRegular', 13) || icon('IconBrowseOutline16', 13)
      else if (mode === 'builtin:ungrouped') inner = icon('IconFolderOpenOutlineRegular', 13) || icon('IconFolderOpenOutline16', 13)
      else if (mode === 'builtin:folder') inner = icon('IconFolderCloseRegular', 13) || icon('IconFolderClose16', 13)
      else if (mode === 'builtin:workspaceFallback') inner = icon('IconCubeOutlineRegular', 13) || icon('IconDataOutline16', 13)
      else if (typeof mode === 'string' && mode.startsWith('emoji:')) {
        return E('span', { className: 'bw-tab-icon bw-tab-icon-emoji', style, 'aria-hidden': 'true' }, mode.slice(6))
      } else inner = icon(mode, 13) || icon('IconFolderClose16', 13)
      if (!inner) return null
      return E('span', { className: 'bw-tab-icon', style, 'aria-hidden': 'true' }, inner)
    }

    // Bottom-border expand badge icon (inherits currentColor; no colour of its
    // own so neutral CSS keeps the badge free of accent highlights).
    //   'chevrons' (A): double chevron; 'count' (B): chevron (+N added by parent);
    //   'list' (C, default): list bars + arrow.
    function ExpBadgeSvg({ kind, up }) {
      let paths
      if (kind === 'list') {
        paths = up
          ? ['M3 12h10M3 8.5h10', 'M8 2.5v3.5M6.2 4.3L8 2.5l1.8 1.8']
          : ['M3 4h10M3 7.5h10', 'M8 10v3.5M6.2 12l1.8 1.8 1.8-1.8']
      } else {
        paths = up
          ? ['M3.5 10.2L8 6.5l4.5 3.7', 'M3.5 6.5L8 2.8l4.5 3.7']
          : ['M3.5 5.8L8 9.5l4.5-3.7', 'M3.5 9.5L8 13.2l4.5-3.7']
      }
      return E('svg', {
        className: 'bw-exp-svg', width: 12, height: 11, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: kind === 'list' ? 1.6 : 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, paths.map((d, i) => E('path', { key: i, d })))
    }

    function TabResizeGripSvg() {
      return E('svg', {
        className: 'bw-tabs-grip-svg', width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', 'aria-hidden': 'true',
      },
        E('path', { d: 'M3.5 11L11 3.5' }),
        E('path', { d: 'M6 11L11 6' }),
        E('path', { d: 'M8.5 11L11 8.5' }))
    }

    const TAB_LONG_PRESS_MS = 260
    const TAB_PRESS_SLOP_PX = 7
    const TAB_MOUSE_DRAG_SLOP_PX = 4
    // Grey-white breathing dot for 'ongoing' on capsule corners (workspace/group
    // tab lamps and the Running filter lamp). Session rows keep the official
    // StateDot spinner; pure helper takes E explicitly for slice tests.
    const ongoingBreathDot = (E, className) => E('span', { className: className + ' bw-ongoing-dot', 'data-state': 'ongoing', 'aria-hidden': 'true' })
    const isSortableTabId = (id) => typeof id === 'string' && id !== 'all' && id !== 'ungrouped'
    // Pure midpoint insertion rule over visible pill rects. Ignores the source
    // pill itself and non-sortable pills ('all' stays first, 'ungrouped' last).
    const reorderTargetOf = (x, y, rects, sourceId) => {
      const items = (rects || []).filter(r => r && r.sortable && r.id !== sourceId)
      if (!items.length) return null
      const sorted = items.slice().sort((a, b) => (a.top - b.top) || (a.left - b.left))
      const rows = []
      for (const item of sorted) {
        const last = rows[rows.length - 1]
        if (last && Math.abs(item.top - last.top) <= 4) { last.items.push(item); last.bottom = Math.max(last.bottom, item.bottom) }
        else rows.push({ top: item.top, bottom: item.bottom, items: [item] })
      }
      for (const row of rows) row.items.sort((a, b) => a.left - b.left)
      let row = rows.find(r => y >= r.top && y <= r.bottom)
      if (!row) {
        let bestDist = Infinity
        for (const r of rows) {
          const dist = y < r.top ? r.top - y : y - r.bottom
          if (dist < bestDist) { bestDist = dist; row = r }
        }
      }
      if (!row || !row.items.length) return null
      for (const item of row.items) {
        const mid = (item.left + item.right) / 2
        if (x < mid) return { targetId: item.id, zone: 'before' }
      }
      const lastItem = row.items[row.items.length - 1]
      return { targetId: lastItem.id, zone: 'after' }
    }
    const hiddenTabsCount = (vp, lastVisibleTop) => {
      if (!vp || typeof vp.querySelectorAll !== 'function' || lastVisibleTop < 0) return 0
      const vpTop = typeof vp.getBoundingClientRect === 'function' ? vp.getBoundingClientRect().top : 0
      let hidden = 0
      for (const el of vp.querySelectorAll('.bw-tab')) { if (el.getBoundingClientRect().top - vpTop > lastVisibleTop + 4) hidden += 1 }
      return hidden
    }

    // One capsule for a workspace tab: the exact same official HoverCard
    // (workspaceHoverBody, 800ms, grouped, copyText, menuOpen suppression) and
    // the exact same contextMenus 'workspace' trigger target as WorkspaceRow.
    // Group / all / ungrouped tabs have no backing Workspace and keep the
    // local icon menu without a workspace hover card.
    // Mirror official Rows.tsx WorkspaceHoverContent + createdLabel 1:1:
    // single abbreviated workspace.path, unpadded month/day, official CSS
    // tokens and gap (Rows.module.css:412-437). Inner component is not exported
    // by official package, so its exact 3-div DOM + inline styles live here.
    const officialCapsulePath = (p, home) => {
      if (typeof p !== 'string' || p === '') return undefined
      if (!home || /^[A-Za-z]:[\/]/.test(p) || p.indexOf('\\\\') === 0) return p
      const root = String(home).replace(/\/+$/, '')
      if (root !== '' && p === root) return '~'
      if (root !== '' && p.indexOf(root + '/') === 0) return '~' + p.slice(root.length)
      return p
    }
    const officialCapsuleHoverBody = (workspace, fallbackPath, home, ot) => {
      const label = String(workspace.title || workspace.leaf || workspace.path || fallbackPath || '')
      const cwd = officialCapsulePath(typeof workspace.path === 'string' && workspace.path !== '' ? workspace.path : fallbackPath, home)
      const rawCreated = workspace.createdAt
      const d = rawCreated === undefined || rawCreated === null || rawCreated === '' ? null : new Date(rawCreated)
      const okTime = d !== null && !Number.isNaN(d.getTime())
      const askOt = (key, params, fallback) => {
        if (typeof ot === 'function') {
          try { const v = ot(key, params); if (typeof v === 'string' && v !== '' && v !== key) return v } catch { /* fallback */ }
        }
        return fallback
      }
      const pad2 = (v) => String(v).padStart(2, '0')
      const ymd = okTime ? askOt('date.ymd', { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()) : ''
      const createdLine = okTime ? askOt('hover.created', { time: ymd + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) }, ymd) : ''
      return E('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
        E('div', { style: { fontSize: '14px', lineHeight: '20px', color: 'var(--dsw-alias-hovercard-label-primary)', overflowWrap: 'break-word' } }, label),
        E('div', { style: { fontSize: '12px', lineHeight: '16px', color: 'var(--dsw-alias-hovercard-label-secondary)', wordBreak: 'break-all' } }, cwd),
        E('div', { style: { fontSize: '12px', lineHeight: '16px', color: 'var(--dsw-alias-hovercard-label-secondary)' } }, createdLine),
      )
    }

    function WorkspaceTabPill({
      tab, workspace, active, glyph, labelChild, light, pillClass, sortableHere,
      reorderActive, hoverBody, home, officialT, copyFallback, activeContextMenu,
      onSelect, onContextMenu, startPress, movePress, endPress,
      useContextMenu, useContextMenuOpener, useContextMenuTarget, dropProps,
    }) {
      const title = workspace ? String(workspace.title || workspace.leaf || tab.name) : tab.name
      const menuTarget = workspace && workspace.workspaceId !== undefined && workspace.path
        ? { kind: 'workspace', value: { workspaceId: workspace.workspaceId, path: String(workspace.path), displayTitle: title } }
        : undefined
      const noMenu = () => null
      const useMenu = typeof useContextMenu === 'function' ? useContextMenu : noMenu
      const useMenuOpener = typeof useContextMenuOpener === 'function' ? useContextMenuOpener : noMenu
      const useMenuTarget = typeof useContextMenuTarget === 'function' ? useContextMenuTarget : noMenu
      const menuHook = useMenu()
      const openerId = React.useId ? React.useId() : 'bw-tab-' + tab.id
      const openerOpen = useMenuOpener(value => value === openerId)
      const targetOpen = useMenuTarget(value => !!(workspace && value && value.kind === 'workspace' && value.value && value.value.workspaceId === workspace.workspaceId))
      const menuOpen = openerOpen === true || targetOpen === true || !!(activeContextMenu && workspace && activeContextMenu.kind === 'workspace' && activeContextMenu.value && activeContextMenu.value.workspaceId === workspace.workspaceId)
      const localContextMenu = (event) => {
        if (reorderActive) { event.preventDefault(); event.stopPropagation(); return }
        event.preventDefault()
        event.stopPropagation()
        if (typeof onContextMenu === 'function') onContextMenu(tab, event)
      }
      // getTriggerProps runs handlers.onContextMenu first and bails on
      // defaultPrevented: pass a cancel-only hook so active reorder suppresses
      // the popup, while a normal right-click opens the official menu natively.
      const trigger = menuTarget && menuHook && typeof menuHook.getTriggerProps === 'function'
        ? menuHook.getTriggerProps(menuTarget, { onContextMenu: (event) => { if (reorderActive) event.preventDefault() } }, openerId)
        : { onContextMenu: localContextMenu }
      const copyLabel = officialTabLabel(officialT, 'copy', copyFallback && copyFallback.copy)
      const copiedLabel = officialTabLabel(officialT, 'hover.copied', copyFallback && copyFallback.copied)
      const resolvedPillClass = menuOpen ? pillClass + ' bw-tab-menu-open' : pillClass
      // Selected tab hides its aggregate corner lamp (any color): you are already
      // looking at this tab's concrete session rows below (user v0.61.5). Selecting
      // 'all' or another tab lets this tab's lamp show again.
      const lampNode = !active && light
        ? (light === 'ongoing' ? ongoingBreathDot(E, 'bw-tab-light') : (typeof ui.StateDot === 'function' ? E(ui.StateDot, { className: 'bw-tab-light', state: light, size: 9 }) : null))
        : null
      const pill = E(ui.Pill || 'button', {
        key: tab.id, className: resolvedPillClass, 'aria-pressed': active, 'aria-description': workspace && workspace.path ? String(workspace.path) : (tab.path || undefined),
        'data-bw-tab-id': tab.id,
        draggable: false,
        title: typeof ui.HoverCard === 'function' || typeof ui.Tooltip === 'function' ? undefined : (tab.path ? tab.name + '\n' + tab.path : tab.name),
        ...(ui.Pill ? { active } : { type: 'button' }),
        onClick: () => onSelect(tab.id),
        onDragStart: (event) => event.preventDefault(),
        ...trigger,
        ...(sortableHere ? {
          onPointerDown: (event) => startPress(tab, event),
          onPointerMove: (event) => movePress(event),
          onPointerUp: (event) => endPress(false, event),
          onPointerCancel: (event) => endPress(true, event),
        } : {}),
        ...(tab.drop && typeof dropProps === 'function' ? dropProps(tab.id, tab.name) : {}),
      },
        glyph,
        labelChild,
        lampNode,
      )
      // Only real workspaces carry the official workspace hover card; the
      // ungrouped/all virtual tabs intentionally have none (Rows.tsx).
      if (workspace && typeof ui.HoverCard === 'function') {
        const isCopyable = workspace.path && copyLabel && copiedLabel
        return E(ui.HoverCard, {
          key: tab.id,
          anchor: pill,
          content: officialCapsuleHoverBody(workspace, tab.path, home, officialT),
          openDelayMs: 800,
          grouped: true,
          disabled: menuOpen || reorderActive,
          ...(isCopyable ? { copyText: String(workspace.path), copyLabel, copiedLabel } : {}),
        })
      }
      return pill
    }

    // Phone-launcher style preview reorder: move ONLY sourceId in a copy of
    // orderIds so every other tab (including pinned 'all'/'ungrouped') keeps its
    // relative order. Pure & slice-testable (no DOM access here).
    const previewOrderAtPointer = (orderIds, items, x, y, sourceId) => {
      if (!Array.isArray(orderIds) || !sourceId) return Array.isArray(orderIds) ? orderIds.slice() : []
      const rects = (Array.isArray(items) ? items : []).filter(item => item && item.id && item.id !== sourceId && typeof item.left === 'number' && typeof item.top === 'number')
      if (rects.length === 0) return orderIds.slice()
      const sorted = rects.slice().sort((a, b) => (a.top - b.top) || (a.left - b.left))
      const rows = []
      for (const r of sorted) {
        const last = rows[rows.length - 1]
        if (last && Math.abs(r.top - last.top) <= 4) last.items.push(r)
        else rows.push({ top: r.top, items: [r] })
      }
      for (const row of rows) row.items.sort((a, b) => a.left - b.left)
      let rowIndex = 0
      for (let i = 0; i < rows.length; i += 1) {
        if (y >= rows[i].top - 6) rowIndex = i
      }
      const rowItems = rows[rowIndex].items
      let beforeId = null
      for (const it of rowItems) {
        const mid = (it.left + it.right) / 2
        if (x < mid) { beforeId = it.id; break }
      }
      const others = orderIds.filter(id => id !== sourceId)
      let pos
      if (beforeId !== null) {
        pos = others.indexOf(beforeId)
      } else {
        const lastId = rowItems[rowItems.length - 1].id
        const lastIdx = others.indexOf(lastId)
        pos = lastIdx >= 0 ? lastIdx + 1 : others.length
      }
      if (pos < 0) pos = others.length
      const minPos = others[0] === 'all' ? 1 : 0
      const maxPos = others[others.length - 1] === 'ungrouped' ? others.length - 1 : others.length
      pos = Math.min(maxPos, Math.max(minPos, pos))
      const next = others.slice()
      next.splice(pos, 0, sourceId)
      return next
    }

    const commitArgsFromPreviewOrder = (orderIds, sourceId) => {
      if (!Array.isArray(orderIds) || !sourceId) return null
      const idx = orderIds.indexOf(sourceId)
      if (idx < 0) return null
      const after = orderIds.slice(idx + 1).find(id => isSortableTabId(id))
      if (after) return { targetId: after, zone: 'before' }
      const before = orderIds.slice(0, idx).reverse().find(id => isSortableTabId(id))
      if (before) return { targetId: before, zone: 'after' }
      return null
    }

    const sameIdList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i])

    // Pure layout rect without any active CSS/WAAPI transform translation, so
    // hit-testing and floating math never feed back on their own animation.
    const layoutRectOfTab = (el) => {
      const r = el.getBoundingClientRect()
      let tx = 0
      let ty = 0
      try {
        let tf = 'none'
        if (typeof getComputedStyle === 'function') tf = getComputedStyle(el).transform || 'none'
        else if (el.style && typeof el.style.transform === 'string') tf = el.style.transform
        const m3 = /matrix3d\(([^)]+)\)/.exec(tf)
        const m2 = /matrix\(([^)]+)\)/.exec(tf)
        const t3 = /translate3d\(([^)]+)\)/.exec(tf)
        const t2 = /translate\(([^)]+)\)/.exec(tf)
        const nums = (s) => s.split(',').map(v => parseFloat(v))
        if (m3) { const a = nums(m3[1]); tx = a[12] || 0; ty = a[13] || 0 }
        else if (m2) { const a = nums(m2[1]); tx = a[4] || 0; ty = a[5] || 0 }
        else if (t3) { const a = nums(t3[1]); tx = a[0] || 0; ty = a[1] || 0 }
        else if (t2) { const a = nums(t2[1]); tx = a[0] || 0; ty = a[1] || 0 }
      } catch { tx = 0; ty = 0 }
      return { left: r.left - tx, top: r.top - ty, right: r.right - tx, bottom: r.bottom - ty, width: r.width, height: r.height }
    }

    const prefersReducedMotion = () => {
      try { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch { return false }
    }

    function TabStrip({
      t, tabs, current, select, dropProps, tabLights, showTabLights = true, tabIcons = true, tabIconSpecs,
      tabRows = TAB_ROW_DEFAULT, onRowsChange, onTabContextMenu, badgeVariant = 'list', onTabReorder,
      onTabReorderStart, reorderEnabled = true, workspacesById, hoverBody, home, officialT,
      useContextMenu, useContextMenuOpener, useContextMenuTarget, activeContextMenu,
    }) {
      const vpRef = React.useRef(null)
      const [expanded, setExpanded] = React.useState(false)
      const [measure, setMeasure] = React.useState({ tops: [], pillH: 24 })
      const [tabIndicator, setTabIndicator] = React.useState(null)
      const tabIndicatorRef = React.useRef(null)
      const tabIndicatorTimerRef = React.useRef(null)
      const tabIndicatorAnimateRef = React.useRef(false)
      const lastActiveTabRef = React.useRef(current)
      const tabIndicatorDepsRef = React.useRef({ current, reorderActive: false })
      const [dragRows, setDragRows] = React.useState(null)
      const dragRef = React.useRef(null)
      const [reorder, setReorder] = React.useState(null)
      const reorderRef = React.useRef(null)
      // previewOrder is kept non-null for the reflow preview (including the short
      // settle window after drop) so capsules stay in previewed order without
      // snapping back before the host commit lands.
      const [previewOrder, setPreviewOrder] = React.useState(null)
      const previewOrderRef = React.useRef(null)
      const previewTimerRef = React.useRef(null)
      const pressRef = React.useRef(null)
      const suppressClickRef = React.useRef(false)
      const measureRef = React.useRef(measure)
      const measureTimerRef = React.useRef(null)
      const callbacksRef = React.useRef({ onTabReorder, onTabReorderStart })
      callbacksRef.current = { onTabReorder, onTabReorderStart }
      const flowRectsRef = React.useRef(new Map())
      const prevVisualRectsRef = React.useRef(null)
      const flipsRef = React.useRef(new Map())
      const dropScaleRef = React.useRef(null)
      const tabsIdsRef = React.useRef(tabs.map(tab => tab.id))
      tabsIdsRef.current = tabs.map(tab => tab.id)

      const effRows = tabRowsOf({ tabRows: dragRows !== null ? dragRows : tabRows })
      const reorderActive = reorder !== null
      const previewActive = previewOrder !== null
      const overflow = measure.tops.length > effRows
      // Long-press sorting expands EVERY row without clipping (user m02443).
      const isExpanded = previewActive || (expanded && overflow)
      const vpHeight = tabVpHeightForRows(measure.tops, measure.pillH, effRows)

      const orderedTabs = React.useMemo(() => {
        if (!previewOrder) return tabs
        const byId = new Map(tabs.map(tab => [tab.id, tab]))
        const seen = new Set()
        const out = []
        for (const id of previewOrder) {
          const tab = byId.get(id)
          if (tab && !seen.has(id)) { seen.add(id); out.push(tab) }
        }
        for (const tab of tabs) {
          if (!seen.has(tab.id)) out.push(tab)
        }
        return out
      }, [tabs, previewOrder])

      const findPillDom = (id) => {
        const vp = vpRef.current
        if (!vp || typeof vp.querySelectorAll !== 'function') return null
        const all = Array.from(vp.querySelectorAll('.bw-tab'))
        for (const el of all) if (el.getAttribute('data-bw-tab-id') === id) return el
        return null
      }

      const captureVisualRects = () => {
        const vp = vpRef.current
        if (!vp || typeof vp.querySelectorAll !== 'function') return null
        const map = new Map()
        for (const el of Array.from(vp.querySelectorAll('.bw-tab'))) {
          const id = el.getAttribute('data-bw-tab-id')
          const r = el.getBoundingClientRect()
          map.set(id, { left: r.left, top: r.top })
        }
        prevVisualRectsRef.current = map
      }

      const applyFloatingTransform = (session) => {
        if (!session || !session.active) return
        const el = findPillDom(session.id)
        if (!el || !el.style) return
        const flow = flowRectsRef.current.get(session.id)
        if (!flow) return
        const tx = (session.lastX - session.grabOffsetX) - flow.left
        const ty = (session.lastY - session.grabOffsetY) - flow.top
        el.style.transform = 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0) scale(1.06)'
      }

      // FLIP settle for every non-floating pill. Pure DOM animations: never
      // calls setState inside a layout effect (v0.60.1 rule).
      React.useLayoutEffect(() => {
        const vp = vpRef.current
        if (!vp || typeof vp.querySelectorAll !== 'function') return
        const sourceId = reorderRef.current && reorderRef.current.sourceId
        const prevMap = prevVisualRectsRef.current
        prevVisualRectsRef.current = null
        const reduced = prefersReducedMotion()
        const flips = flipsRef.current
        const els = Array.from(vp.querySelectorAll('.bw-tab'))
        const inlineSaved = []
        // Pass 1: snapshot current visual positions, cancel running FLIP tweens
        // and clear inline transforms so Pass 2 reads pure layout rects once.
        els.forEach((el, index) => {
          inlineSaved.push(el.style ? (el.style.transform || '') : '')
          const id = el.getAttribute('data-bw-tab-id')
          const visual = { left: el.getBoundingClientRect().left, top: el.getBoundingClientRect().top, visual: true }
          el.__bwVisualBefore = visual
          const running = flips.get(id)
          if (running) { try { running.cancel() } catch { /* noop */ } flips.delete(id) }
          if (el.style) el.style.transform = 'none'
        })
        // Pass 2: one layout read per pill, then kick FLIP tweens (no setState).
        const dropInfo = dropScaleRef.current
        els.forEach((el, index) => {
          const id = el.getAttribute('data-bw-tab-id')
          const r = el.getBoundingClientRect()
          flowRectsRef.current.set(id, { left: r.left, top: r.top, right: r.right, bottom: r.bottom })
          const visualBefore = el.__bwVisualBefore || { left: r.left, top: r.top }
          try { delete el.__bwVisualBefore } catch { el.__bwVisualBefore = undefined }
          if (id !== sourceId) {
            if (el.style) el.style.transform = inlineSaved[index] || ''
            const fromLeft = prevMap && prevMap.has(id) ? prevMap.get(id).left : visualBefore.left
            const fromTop = prevMap && prevMap.has(id) ? prevMap.get(id).top : visualBefore.top
            const dx = fromLeft - r.left
            const dy = fromTop - r.top
            const dropFrom = dropInfo && dropInfo.id === id ? dropInfo.scale : 1
            if (!reduced && typeof el.animate === 'function' && (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4 || Math.abs(dropFrom - 1) > 0.01)) {
              try {
                const anim = el.animate([
                  { transform: 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px) scale(' + dropFrom + ')' },
                  { transform: 'translate(0px,0px) scale(1)' },
                ], { duration: 200, easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)' })
                flips.set(id, anim)
                if (anim && 'onfinish' in anim) {
                  anim.onfinish = () => { if (flips.get(id) === anim) flips.delete(id) }
                }
              } catch { /* WAAPI unavailable */ }
            }
          }
        })
        dropScaleRef.current = null
        const session = pressRef.current
        if (session && session.active) applyFloatingTransform(session)
      }, [previewOrder, tabs, reorderActive])

      // Measure outside React's commit/layout-effect phase (v0.60.1 rule).
      const syncMeasureNow = React.useCallback(() => {
        const vp = vpRef.current
        if (!vp || typeof vp.querySelectorAll !== 'function') return
        const vpTop = typeof vp.getBoundingClientRect === 'function' ? vp.getBoundingClientRect().top : 0
        const next = tabMeasureOfElements(Array.from(vp.querySelectorAll('.bw-tab')), vpTop)
        const prev = measureRef.current
        if (prev.pillH === next.pillH && prev.tops.length === next.tops.length && prev.tops.every((v, i) => v === next.tops[i])) return
        measureRef.current = next
        setMeasure(next)
      }, [])
      const scheduleMeasure = React.useCallback(() => {
        if (measureTimerRef.current !== null) return
        const run = () => { measureTimerRef.current = null; syncMeasureNow() }
        if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
          measureTimerRef.current = requestAnimationFrame(run)
        } else {
          measureTimerRef.current = setTimeout(run, 16)
        }
      }, [syncMeasureNow])

      React.useLayoutEffect(() => { scheduleMeasure() }, [tabs, tabIcons, expanded, effRows, reorderActive, scheduleMeasure])
      React.useEffect(() => {
        if (typeof ResizeObserver !== 'function' || !vpRef.current) return undefined
        const ro = new ResizeObserver(() => scheduleMeasure())
        ro.observe(vpRef.current)
        return () => ro.disconnect()
      }, [scheduleMeasure])

      // Sliding grey selection pill (SegmentedTabs feel): measured asynchronously
      // outside commit (v0.60.1 rule) with ref dedup so it never loops. Animates
      // transform ONLY when the selected tab id changed; layout resizes snap.
      tabIndicatorDepsRef.current = { current, reorderActive }
      const syncTabIndicatorNow = React.useCallback(() => {
        const { current: activeTabId, reorderActive: draggingNow } = tabIndicatorDepsRef.current
        const vp = vpRef.current
        if (!vp || typeof vp.querySelectorAll !== 'function' || typeof vp.getBoundingClientRect !== 'function') return
        const vpRect = vp.getBoundingClientRect()
        let found = null
        const nodes = vp.querySelectorAll('.bw-tab')
        for (let i = 0; i < nodes.length; i += 1) {
          const el = nodes[i]
          if (el && typeof el.getAttribute === 'function' && el.getAttribute('data-bw-tab-id') === activeTabId) { found = el; break }
        }
        let next = null
        if (found && !draggingNow && typeof found.getBoundingClientRect === 'function') {
          const r = found.getBoundingClientRect()
          if (r && r.width > 0 && r.height > 0) {
            next = {
              x: Math.round((r.left - vpRect.left + (Number(vp.scrollLeft) || 0)) * 10) / 10,
              y: Math.round((r.top - vpRect.top + (Number(vp.scrollTop) || 0)) * 10) / 10,
              w: Math.round(r.width * 10) / 10,
              h: Math.round(r.height * 10) / 10,
            }
          }
        }
        const prev = tabIndicatorRef.current
        if (prev && next && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h) {
          tabIndicatorAnimateRef.current = false
          return
        }
        if (prev === null && next === null) return
        const animate = tabIndicatorAnimateRef.current === true
        tabIndicatorAnimateRef.current = false
        const applied = next ? { ...next, animate } : null
        tabIndicatorRef.current = applied
        setTabIndicator(applied)
      }, [])
      const scheduleTabIndicator = React.useCallback(() => {
        if (tabIndicatorTimerRef.current !== null) return
        const run = () => { tabIndicatorTimerRef.current = null; syncTabIndicatorNow() }
        if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
          tabIndicatorTimerRef.current = requestAnimationFrame(run)
        } else {
          tabIndicatorTimerRef.current = setTimeout(run, 16)
        }
      }, [syncTabIndicatorNow])
      React.useEffect(() => {
        if (typeof ResizeObserver !== 'function' || !vpRef.current) return undefined
        const ro = new ResizeObserver(() => scheduleTabIndicator())
        ro.observe(vpRef.current)
        return () => ro.disconnect()
      }, [scheduleTabIndicator])
      React.useLayoutEffect(() => {
        if (lastActiveTabRef.current !== current) {
          tabIndicatorAnimateRef.current = true
          lastActiveTabRef.current = current
        }
        scheduleTabIndicator()
      }, [current, tabs, tabIcons, measure, effRows, isExpanded, reorderActive, scheduleTabIndicator])
      React.useEffect(() => () => {
        if (tabIndicatorTimerRef.current === null) return
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(tabIndicatorTimerRef.current)
        else clearTimeout(tabIndicatorTimerRef.current)
        tabIndicatorTimerRef.current = null
      }, [])

      const setReorderBoth = React.useCallback((next) => {
        reorderRef.current = next
        setReorder(next)
      }, [])

      const setPreviewOrderBoth = (next) => {
        previewOrderRef.current = next
        setPreviewOrder(next)
      }

      const detachPressListeners = (session) => {
        if (!session || !session.winBound) return
        session.winBound = false
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('pointermove', session.onWinMove, true)
          window.removeEventListener('pointerup', session.onWinUp, true)
          window.removeEventListener('pointercancel', session.onWinCancel, true)
          window.removeEventListener('contextmenu', session.onWinContext, true)
        }
      }

      const moveActivePress = (event) => {
        const d = pressRef.current
        if (!d) return
        if (d.pointerId !== undefined && event.pointerId !== undefined && event.pointerId !== d.pointerId) return
        if (!d.active) {
          const moved = Math.hypot(event.clientX - d.startX, event.clientY - d.startY)
          if (d.pointerType === 'touch') {
            // Touch keeps the hold timer so a vertical finger pan scrolls instead.
            if (moved > TAB_PRESS_SLOP_PX) {
              if (d.timer) clearTimeout(d.timer)
              detachPressListeners(d)
              try { d.handle.releasePointerCapture(d.pointerId) } catch { /* released */ }
              pressRef.current = null
              suppressClickRef.current = true
              setTimeout(() => { suppressClickRef.current = false }, 60)
            }
            return
          }
          // Mouse / pen: press-and-move is already an explicit reorder gesture.
          // No hold timer — lift immediately once past the tiny movement slop.
          if (moved < TAB_MOUSE_DRAG_SLOP_PX) return
          d.lastX = event.clientX
          d.lastY = event.clientY
          activateLongPress(d)
          if (!d.active) return
        }
        if (event.cancelable) event.preventDefault()
        d.lastX = event.clientX
        d.lastY = event.clientY
        const vp = vpRef.current
        if (vp && typeof vp.querySelectorAll === 'function') {
          const items = []
          for (const el of Array.from(vp.querySelectorAll('.bw-tab'))) {
            const id = el.getAttribute('data-bw-tab-id')
            if (!id) continue
            const r = layoutRectOfTab(el)
            items.push({ id, left: r.left, right: r.right, top: r.top, bottom: r.bottom })
          }
          const curOrder = previewOrderRef.current || tabsIdsRef.current.slice()
          const nextOrder = previewOrderAtPointer(curOrder, items, event.clientX, event.clientY, d.id)
          if (!sameIdList(nextOrder, curOrder)) {
            captureVisualRects()
            setPreviewOrderBoth(nextOrder)
          }
        }
        applyFloatingTransform(d)
      }

      const endActivePress = (cancelled, event) => {
        const d = pressRef.current
        if (!d) return
        if (event && d.pointerId !== undefined && event.pointerId !== undefined && event.pointerId !== d.pointerId) return
        pressRef.current = null
        if (d.timer) clearTimeout(d.timer)
        detachPressListeners(d)
        try { d.handle.releasePointerCapture(d.pointerId) } catch { /* already released */ }
        if (d.active) {
          const curOrder = previewOrderRef.current || tabsIdsRef.current.slice()
          const initialOrder = tabsIdsRef.current.slice()
          const changed = !sameIdList(curOrder, initialOrder)
          // Capture release visual positions (source includes floating transform)
          // and clear inline floating transform so FLIP lands it smoothly.
          captureVisualRects()
          const srcEl = findPillDom(d.id)
          if (srcEl && srcEl.style) srcEl.style.transform = ''
          if (!cancelled) dropScaleRef.current = { id: d.id, scale: 1.06 }
          setReorderBoth(null)
          suppressClickRef.current = true
          setTimeout(() => { suppressClickRef.current = false }, 150)
          if (!cancelled && changed) {
            const args = commitArgsFromPreviewOrder(curOrder, d.id)
            const reorderFn = callbacksRef.current.onTabReorder
            if (args && args.targetId !== d.id && typeof reorderFn === 'function') {
              reorderFn(d.id, args.targetId, args.zone)
            }
          }
          // Settle window keeps preview order while the tree/host commits; then
          // release preview state with FLIP (glides back smoothly on cancel).
          if (previewTimerRef.current !== null) clearTimeout(previewTimerRef.current)
          previewTimerRef.current = setTimeout(() => {
            previewTimerRef.current = null
            captureVisualRects()
            previewOrderRef.current = null
            setPreviewOrder(null)
          }, 320)
        } else {
          previewOrderRef.current = null
          setPreviewOrder(null)
        }
      }

      const activateLongPress = (session) => {
        if (pressRef.current !== session || session.active) return
        session.active = true
        suppressClickRef.current = true
        const srcEl = findPillDom(session.id)
        let rect = { left: session.startX - 30, top: session.startY - 12 }
        if (srcEl) {
          const r = layoutRectOfTab(srcEl)
          rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
          flowRectsRef.current.set(session.id, rect)
          // Cancel any running FLIP on source before taking manual transform control.
          const running = flipsRef.current.get(session.id)
          if (running) { try { running.cancel() } catch { /* noop */ } flipsRef.current.delete(session.id) }
        }
        session.grabOffsetX = session.startX - rect.left
        session.grabOffsetY = session.startY - rect.top
        try { if (typeof window !== 'undefined' && window.getSelection) window.getSelection().removeAllRanges() } catch { /* best effort */ }
        // Switch recency mode to manual so both tree and tabs share the order
        // being edited, and expand all rows immediately for hit testing.
        if (typeof callbacksRef.current.onTabReorderStart === 'function') callbacksRef.current.onTabReorderStart()
        setExpanded(true)
        if (previewTimerRef.current !== null) { clearTimeout(previewTimerRef.current); previewTimerRef.current = null }
        setPreviewOrderBoth(tabsIdsRef.current.slice())
        setReorderBoth({ sourceId: session.id })
        // Keep session.lastX/Y at the latest pointer position (start point on
        // touch timer, live point on mouse/pen move) while grabOffset stays
        // anchored to startX/Y: the pill lifts with zero position jump. Layout
        // effect refreshes flowRectsRef after expansion and re-applies transform.
      }

      const startTabPress = (tab, event) => {
        if (!reorderEnabled || typeof onTabReorder !== 'function' || !isSortableTabId(tab.id)) return
        if (event.button !== undefined && event.button !== 0) return
        if (pressRef.current) endActivePress(true, event)
        const handle = event.currentTarget
        const pointerType = event.pointerType || 'mouse'
        const session = { id: tab.id, pointerId: event.pointerId, pointerType, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, handle, active: false, timer: null, winBound: false }
        session.onWinMove = (ev) => moveActivePress(ev)
        session.onWinUp = (ev) => endActivePress(false, ev)
        session.onWinCancel = (ev) => endActivePress(true, ev)
        session.onWinContext = (ev) => { ev.preventDefault() }
        if (pointerType === 'touch') session.timer = setTimeout(() => activateLongPress(session), TAB_LONG_PRESS_MS)
        pressRef.current = session
        try { handle.setPointerCapture(event.pointerId) } catch { /* synthetic event */ }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          session.winBound = true
          window.addEventListener('pointermove', session.onWinMove, { capture: true, passive: false })
          window.addEventListener('pointerup', session.onWinUp, true)
          window.addEventListener('pointercancel', session.onWinCancel, true)
          window.addEventListener('contextmenu', session.onWinContext, true)
        }
      }

      React.useEffect(() => () => {
        const mt = measureTimerRef.current
        if (mt !== null) {
          clearTimeout(mt)
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(mt)
          measureTimerRef.current = null
        }
        if (previewTimerRef.current !== null) clearTimeout(previewTimerRef.current)
        for (const anim of flipsRef.current.values()) { try { anim.cancel() } catch { /* noop */ } }
        flipsRef.current.clear()
        const p = pressRef.current
        if (p) {
          if (p.timer) clearTimeout(p.timer)
          detachPressListeners(p)
        }
        pressRef.current = null
      }, [])

      const clickTab = (id) => {
        if (suppressClickRef.current || reorderRef.current) { suppressClickRef.current = false; return }
        select(id)
      }

      const startHandleDrag = (event) => {
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        const handle = event.currentTarget
        dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startRows: effRows, rows: effRows, handle, moved: false }
        try { handle.setPointerCapture(event.pointerId) } catch { /* synthetic event */ }
      }
      const moveHandleDrag = (event) => {
        const d = dragRef.current
        if (!d) return
        event.preventDefault()
        const dy = event.clientY - d.startY
        if (Math.abs(dy) >= 2 && expanded) setExpanded(false)
        const pitch = measure.tops.length > 1 ? Math.max(measure.pillH, measure.tops[1] - measure.tops[0]) : (measure.pillH + 4)
        const next = Math.min(TAB_ROW_MAX, Math.max(TAB_ROW_MIN, Math.round(d.startRows + dy / (pitch || 28))))
        if (next !== d.rows) { d.rows = next; d.moved = true; setDragRows(next) }
      }
      const endHandleDrag = () => {
        const d = dragRef.current
        if (!d) return
        dragRef.current = null
        try { d.handle.releasePointerCapture(d.pointerId) } catch { /* already released */ }
        setDragRows(null)
        if (d.moved) {
          setExpanded(false)
          if (typeof onRowsChange === 'function' && d.rows !== tabRows) onRowsChange(d.rows)
        }
      }

      const byWorkspace = tabs.some(tab => tab.id.startsWith(workspaceTabPrefix))
      const showBadge = isExpanded || overflow
      const visibleRowCap = measure.tops.slice(0, effRows).length
      const lastVisibleTop = visibleRowCap > 0 ? measure.tops[visibleRowCap - 1] : -1
      const hiddenCount = isExpanded || lastVisibleTop < 0 ? 0 : hiddenTabsCount(vpRef.current, lastVisibleTop)

      const pillNodes = orderedTabs.map((tab) => {
        const { id, name } = tab
        const active = id === current
        const hint = tab.path ? name + '\n' + tab.path : name
        const light = showTabLights && id !== 'all' && tabLights ? tabLights[id] : null
        const spec = tabIconSpecs ? tabIconSpecs[id] : null
        const glyph = tabIcons && spec ? tabIconGlyphEl(spec.mode, spec.color) : null
        const isWsTab = id.startsWith(workspaceTabPrefix)
        const ws = isWsTab && workspacesById ? (workspacesById[id.slice(workspaceTabPrefix.length)] || null) : null
        const labelChild = !ws && typeof ui.Tooltip === 'function'
          ? toolbarHint(hint, E('span', { className: 'bw-tab-label' }, name), { onlyWhenClipped: true })
          : E('span', { className: 'bw-tab-label' }, name)
        const isSource = reorder && reorder.sourceId === id
        const pillClass = 'bw-tab' + (isSource ? ' bw-tab-floating' : '')
        const sortableHere = reorderEnabled && typeof onTabReorder === 'function' && isSortableTabId(id)
        return E(WorkspaceTabPill, {
          key: id, tab, workspace: ws, active, glyph, labelChild, light, pillClass, sortableHere,
          reorderActive, hoverBody, home, officialT, copyFallback: null, activeContextMenu,
          onSelect: clickTab, onContextMenu: onTabContextMenu,
          startPress: startTabPress, movePress: moveActivePress, endPress: endActivePress,
          useContextMenu, useContextMenuOpener, useContextMenuTarget, dropProps,
        })
      })

      const hoverGroup = typeof ui.HoverCardGroup === 'function'
        ? E(ui.HoverCardGroup, { as: 'span', className: 'bw-tabs-hover-group' }, pillNodes)
        : pillNodes

      return E('div', {
        className: 'bw-tabs' + (tabIndicator ? ' bw-tabs-slider' : ''), role: 'group',
        'aria-label': byWorkspace ? t('title') : t('tabs.groups'),
        'data-bw-expanded': isExpanded ? 'true' : 'false',
        'data-bw-rows': String(effRows),
        'data-bw-reorder': reorderActive ? 'true' : 'false',
        style: { height: isExpanded ? 'auto' : (vpHeight + 2) + 'px' },
      },
        E('div', {
          ref: vpRef, className: 'bw-tabs-viewport',
          style: {
            height: isExpanded ? 'auto' : vpHeight + 'px',
            maxHeight: isExpanded ? (previewActive ? 'none' : '360px') : undefined,
            overflowY: isExpanded ? (previewActive ? 'visible' : 'auto') : 'hidden',
            clipPath: isExpanded ? 'none' : 'inset(0 0 6px 0)',
            touchAction: reorderActive ? 'none' : undefined,
          },
        },
          hoverGroup,
          E('span', {
            className: 'bw-tab-indicator', 'aria-hidden': 'true',
            style: {
              width: tabIndicator ? tabIndicator.w + 'px' : '0px',
              height: tabIndicator ? tabIndicator.h + 'px' : '0px',
              transform: tabIndicator ? 'translate3d(' + tabIndicator.x + 'px, ' + tabIndicator.y + 'px, 0)' : 'translate3d(0px, 0px, 0px)',
              opacity: tabIndicator ? 1 : 0,
              transition: tabIndicator && tabIndicator.animate ? 'transform 180ms ease, width 180ms ease' : 'none',
            },
          }),
        ),
        E('span', {
          className: 'bw-tabs-resize', role: 'separator', 'aria-orientation': 'horizontal',
          'aria-label': t('tabs.resizeHint'), title: t('tabs.resizeHint'),
          onPointerDown: startHandleDrag, onPointerMove: moveHandleDrag,
          onPointerUp: endHandleDrag, onPointerCancel: endHandleDrag,
        }, E(TabResizeGripSvg, null)),
        showBadge ? E('button', {
          type: 'button', className: 'bw-tabs-more' + (isExpanded ? ' is-expanded' : ''),
          'data-variant': badgeVariant, 'aria-expanded': isExpanded ? 'true' : 'false',
          'aria-label': isExpanded ? t('tabs.collapseTabs') : t('tabs.expandTabs'),
          title: isExpanded ? t('tabs.collapseTabs') : t('tabs.expandTabs'),
          onClick: (event) => { event.stopPropagation(); setExpanded(!isExpanded) },
          onContextMenu: (event) => { event.preventDefault(); event.stopPropagation() },
        },
          badgeVariant === 'count' && !isExpanded ? E('span', { className: 'bw-tabs-more-n', 'aria-hidden': 'true' }, '+' + hiddenCount) : null,
          E(ExpBadgeSvg, { kind: badgeVariant === 'list' ? 'list' : 'chevrons', up: isExpanded }),
        ) : null,
      )
    }

    const officialTabLabel = (ot, key, fallback) => {
      const value = typeof ot === 'function' ? ot(key) : null
      return typeof value === 'string' && value !== '' && value !== key ? value : (fallback || '')
    }

    function WorkspaceFilters({ t, tabs, current, select, dropProps, flat, layout, status, counts = {}, setStatus, panelId, filterRef, clearOver, showTabs = true, showBar = true, tabLights, showTabLights = true, showStatusLights = true, tabIcons = true, tabIconSpecs, tabRows = 2, onTabRowsChange, onTabContextMenu, shortLabels = true, expBadgeIcon = 'list', onTabReorder, onTabReorderStart, reorderEnabled = true, workspacesById, hoverBody, home, officialT, useContextMenu, useContextMenuOpener, useContextMenuTarget, activeContextMenu }) {
      const modes = ['tree', 'flat'].map(value => {
        const name = t('tabs.' + value)
        const glyph = icon(value === 'tree' ? 'IconWorkspaceTreeOutlineRegular' : 'IconFlatListOutlineRegular', 16)
        return {
          value, id: panelId + '-' + value, panelId,
          label: glyph ? toolbarHint(name, E('span', { className: 'bw-layout-label', role: 'img', 'aria-label': name }, glyph)) : name,
        }
      })
      const value = flat ? 'flat' : 'tree'
      const statusOptions = Object.keys(statusFilters)
      const activeStatusIndex = Math.max(0, statusOptions.indexOf(status))
      const walkStatus = (event, index) => {
        const count = statusOptions.length
        let next
        switch (event.key) {
          case 'ArrowLeft': case 'ArrowUp': next = (index + count - 1) % count; break
          case 'ArrowRight': case 'ArrowDown': next = (index + 1) % count; break
          case 'Home': next = 0; break
          case 'End': next = count - 1; break
          default: return
        }
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.parentElement.querySelectorAll('[role=radio]')[next].focus()
        if (next !== index) setStatus(statusOptions[next])
      }

      return E('div', { className: 'bw-filters', ref: filterRef,
        onDragOver: event => { event.stopPropagation(); clearOver() },
        onDrop: event => { event.preventDefault(); event.stopPropagation(); clearOver() },
      },
        showTabs && tabs.length ? E(TabStrip, {
          key: 'tabs-strip', t, tabs, current, select, dropProps, tabLights, showTabLights, tabIcons, tabIconSpecs,
          tabRows, onRowsChange: onTabRowsChange, onTabContextMenu, badgeVariant: expBadgeIcon,
          onTabReorder, onTabReorderStart, reorderEnabled, workspacesById, hoverBody, home, officialT,
          useContextMenu, useContextMenuOpener, useContextMenuTarget, activeContextMenu,
        }) : null,
        showBar ? E('div', { className: 'bw-view-switch' },
          typeof ui.SegmentedTabs === 'function'
            ? E(ui.SegmentedTabs, { label: t('tabs.layout'), className: 'bw-layout', items: modes, size: 'sm', value, onChange: layout })
            : E(SegGroup, { label: t('tabs.layout'), value, options: modes.map(m => [m.value, m.label]), onPick: layout }),
          E('div', { className: 'bw-status-filter bw-has-slider', role: 'radiogroup', 'aria-label': t('tabs.status'), 'data-bw-short': shortLabels ? 'true' : undefined },
            statusOptions.map((key, index) => {
              const active = key === status
              const name = t('tabs.' + key)
              const count = counts[key] || 0
              const hint = count ? name + ' (' + count + ')' : name
              const shortPair = shortLabels && SHORT_STATUS_KEYS[key] ? SHORT_STATUS_KEYS[key] : null
              const labelChild = shortPair
                ? E('span', { className: 'bw-status-text bw-status-text-dual' },
                    E('span', { className: 'bw-status-mid' }, t(shortPair[0])),
                    E('span', { className: 'bw-status-tiny' }, t(shortPair[1])))
                : E('span', { className: 'bw-status-text' }, name)
              return E(ui.Pill || 'button', {
                key, role: 'radio', 'aria-label': hint, 'aria-checked': active, tabIndex: active ? 0 : -1,
                ...(ui.Pill ? { active } : { type: 'button' }),
                onClick: () => { if (!active) setStatus(key) },
                onKeyDown: event => walkStatus(event, index),
              }, toolbarHint(hint, labelChild, { onlyWhenClipped: !count }),
              // Selected filter capsule hides its own corner lamp, matching
              // WorkspaceTabPill's active rule: you're already viewing that
              // status below, so unselected capsules carry the summary lamps.
              // Session rows below are unaffected and keep their own lamps.
              !active && showStatusLights && count && statusFilters[key] === 'ongoing'
                ? ongoingBreathDot(E, 'bw-status-light')
                : (!active && showStatusLights && count && typeof ui.StateDot === 'function'
                  ? E(ui.StateDot, { className: 'bw-status-light', state: statusFilters[key], size: 10 }) : null))
            }),
          E('span', { className: 'bw-status-slider', 'aria-hidden': 'true', style: { transform: 'translateX(' + (activeStatusIndex * 100) + '%)' } })),
        ) : null,
      )
    }

    // Three miniature tab frames (A / B / C) for the badge style setting so the
    // segment above maps 1:1 to what appears on the bottom border.
    function ExpBadgePreview({ t }) {
      const mini = (variant, label, isDefault) => E('div', { key: variant, className: 'bw-exp-mini-item' },
        E('div', { className: 'bw-exp-mini-box' },
          E('div', { className: 'bw-exp-mini-tabs' },
            E('span', { className: 'bw-exp-mini-tab bw-exp-mini-on' }, t('tabs.all')),
            E('span', { className: 'bw-exp-mini-tab' }, t('tabs.groups'))),
          E('span', { className: 'bw-tabs-more bw-exp-mini-more' + (isDefault ? ' is-default' : '') },
            variant === 'count' ? E('span', { className: 'bw-tabs-more-n' }, '+2') : null,
            E(ExpBadgeSvg, { kind: variant === 'list' ? 'list' : 'chevrons', up: false }))),
        E('span', { className: 'bw-exp-mini-label' + (isDefault ? ' is-default' : '') }, label))
      return E('div', { className: 'bw-exp-mini-grid', 'aria-hidden': 'true' },
        mini('chevrons', 'A', false), mini('count', 'B', false), mini('list', 'C', true))
    }

    function SettingsTabList({ value, onChange, t }) {
      const items = SETTINGS_TABS.map(([tabValue, labelKey]) => ({
        value: tabValue,
        label: t(labelKey),
        id: 'bw-settings-tab-' + tabValue,
        panelId: 'bw-settings-panel-' + tabValue,
      }))
      if (typeof ui.SegmentedTabs === 'function') {
        return E(ui.SegmentedTabs, {
          items,
          value,
          onChange,
          label: t('settings.title'),
          size: 'sm',
          className: 'bw-settings-seg-tabs',
        })
      }
      // Hand-drawn fallback for hosts that do not expose SegmentedTabs.
      const onKeyDown = (event, index) => {
        let nextIndex
        if (event.key === 'ArrowLeft') nextIndex = (index + items.length - 1) % items.length
        else if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length
        else if (event.key === 'Home') nextIndex = 0
        else if (event.key === 'End') nextIndex = items.length - 1
        else return
        event.preventDefault()
        const tablist = event.currentTarget.parentElement
        const nextItem = items[nextIndex]
        if (!tablist || !nextItem) return
        const buttons = tablist.querySelectorAll('[role="tab"]')
        if (buttons[nextIndex] && typeof buttons[nextIndex].focus === 'function') buttons[nextIndex].focus()
        onChange(nextItem.value)
      }
      return E('div', {
        className: 'bw-settings-tabs',
        role: 'tablist',
        'aria-label': t('settings.title'),
      }, items.map((item, index) => E('button', {
        key: item.value,
        type: 'button',
        role: 'tab',
        id: item.id,
        'aria-controls': item.panelId,
        'aria-selected': value === item.value,
        tabIndex: value === item.value ? 0 : -1,
        className: cls('bw-settings-tab', value === item.value && 'bw-settings-tab-active'),
        onClick: () => { onChange(item.value) },
        onKeyDown: (event) => { onKeyDown(event, index) },
      }, item.label)))
    }

    function ToggleSwitch({ checked, onChange, label, disabled }) {
      const isDisabled = !!disabled
      if (typeof ui.Switch === 'function') {
        return E(ui.Switch, {
          checked: !!checked,
          onChange: (next) => { if (!isDisabled) onChange(!!next) },
          label,
          disabled: isDisabled,
        })
      }
      return E('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': !!checked,
        'aria-label': label,
        disabled: isDisabled,
        className: cls('bw-switch', checked && 'bw-switch-on'),
        onClick: () => { if (!isDisabled) onChange(!checked) },
      }, E('span', { className: 'bw-switch-thumb' }))
    }

    function SegGroup({ label, value, options, onPick, disabled }) {
      const isDisabled = !!disabled
      return E('div', { className: 'bw-seg', role: 'group', 'aria-label': label },
        options.map(([optionValue, text]) =>
          E('button', {
            key: String(optionValue),
            type: 'button',
            className: cls('bw-seg-btn', value === optionValue && 'bw-seg-btn-active'),
            'aria-pressed': value === optionValue,
            disabled: isDisabled,
            onClick: () => { if (!isDisabled) onPick(optionValue) },
          }, text)),
      )
    }

    function HighlightPreview({ enabled, styleMode, t }) {
      const attr = currentHighlightAttrOf({ currentHighlight: enabled, currentHighlightStyle: styleMode })
      const treeProps = {
        className: 'bw-highlight-preview-tree bw-tree',
        'aria-hidden': 'true',
      }
      if (attr) treeProps['data-bw-current-highlight'] = attr
      const row = (key, label, current) => E('div', {
        key,
        className: cls('bw-row', 'bw-session-row', 'bw-sessionRow', 'bw-has-leading', current && 'bw-row-current'),
        style: { '--bw-indent': '0px' },
      },
        E('span', { className: 'bw-row-icon', 'aria-hidden': 'true' }),
        E('span', { className: 'bw-row-label _title bw-title' }, label),
      )
      return E('div', { className: 'bw-highlight-preview' },
        E('div', { className: 'bw-highlight-preview-head' },
          E('span', null, t('settings.highlightPreview')),
          E(SettingsInfo, { label: t('settings.highlightPreview.hint') }),
        ),
        E('div', treeProps,
          row('before', t('settings.preview.regular'), false),
          row('current', t('settings.preview.current'), true),
          row('after', t('settings.preview.regular'), false),
        ),
      )
    }

    // Settings illustration for the two sidebar helper rows (v0.59.0): a
    // static mock of the real controls so the switches below clearly identify
    // what can be hidden on its own.
    function FiltersPreview({ part, t }) {
      const tabs = part === 'tabs'
      const swatchColors = ['#00b54b', '#24a4ff', '#c480ff']
      return E('div', { className: 'bw-filters-preview', 'aria-hidden': 'true' },
        tabs
          ? E('div', { className: 'bw-tabs' },
            E('span', { className: 'bw-filters-preview-tab bw-filters-preview-on' }, t('tabs.all')),
            E('span', { className: 'bw-filters-preview-tab' }, t('tabs.groups')),
            E('span', { className: 'bw-filters-preview-tab' }, t('tabs.ungrouped')))
          : part === 'tabIcons'
            ? E('div', { className: 'bw-tabs bw-filters-preview-icon-tabs' },
              [
                { label: t('tabs.all'), iconName: 'IconLayersOutlineRegular', color: '' },
                { label: t('tabs.groups'), iconName: 'IconFolderCloseRegular', color: swatchColors[0] },
                { label: 'DSH', iconName: 'IconBranchOutline16', color: swatchColors[1] },
                { label: 'API', iconName: 'IconCodeOutline16', color: swatchColors[2] },
              ].map((item, i) => E('span', {
                key: i, className: 'bw-filters-preview-tab' + (i === 0 ? ' bw-filters-preview-on' : ''),
              },
                E('span', { className: 'bw-tab-icon', style: item.color ? { color: item.color } : undefined },
                  icon(item.iconName, 13) || icon('IconFolderClose16', 13)),
                E('span', { className: 'bw-filters-preview-tab-name' }, item.label))))
            : part === 'expBadge'
              ? E(ExpBadgePreview, { t })
            : part === 'shortLabels'
              ? E('div', { className: 'bw-view-switch' },
                E('div', { className: 'bw-filters-preview-layout' },
                  E('span', { className: 'bw-filters-preview-layout-item bw-filters-preview-on' }, icon('IconWorkspaceTreeOutlineRegular', 14) || t('tabs.tree')),
                  E('span', { className: 'bw-filters-preview-layout-item' }, icon('IconFlatListOutlineRegular', 14) || t('tabs.flat'))),
                E('div', { className: 'bw-status-filter', 'data-bw-short': 'true' },
                  Object.keys(SHORT_STATUS_KEYS).map((key, index) =>
                    E('span', {
                      key,
                      className: index === 0 ? 'bw-filters-preview-status bw-filters-preview-on' : 'bw-filters-preview-status',
                    }, t(SHORT_STATUS_KEYS[key][0])))))
            : E('div', { className: 'bw-view-switch' },
              E('div', { className: 'bw-filters-preview-layout' },
                E('span', { className: 'bw-filters-preview-layout-item bw-filters-preview-on' }, icon('IconWorkspaceTreeOutlineRegular', 14) || t('tabs.tree')),
                E('span', { className: 'bw-filters-preview-layout-item' }, icon('IconFlatListOutlineRegular', 14) || t('tabs.flat'))),
              E('div', { className: 'bw-status-filter' },
                ['all', 'unread', 'pending', 'running', 'failed'].map((key, index) =>
                  E('span', {
                    key,
                    className: index === 0 ? 'bw-filters-preview-status bw-filters-preview-on' : 'bw-filters-preview-status',
                  }, t('tabs.' + key))))),
      )
    }

    function ResetSetting({ label, onReset, plugin, t }) {
      const action = plugin ? t('settings.resetPlugin') : t('settings.resetDsh')
      return toolbarHint(action, E('button', {
        type: 'button', className: 'bw-setting-reset', onClick: onReset,
        'aria-label': action + ' · ' + label,
      }, icon('IconRefreshOutlineRegular', 14) || action), { side: 'top' })
    }

    function BetterWorkspaceSettings({ useStore, actions, t }) {
      const prefs = useStore ? (useStore(s => s.prefs) || {}) : {}
      const groupBy = useStore ? (useStore(s => s.groupBy) || 'workspace') : 'workspace'
      const orderBy = useStore ? (useStore(s => s.orderBy) || 'updated') : 'updated'
      const sessionPosition = useStore && useStore(s => s.sessionPosition) === 'before' ? 'before' : 'after'
      const archivedFilterRaw = useStore ? (useStore(s => s.archivedFilter) || 'default') : 'default'
      const archivedFilter = archivedFilterRaw === 'show' || archivedFilterRaw === 'only' ? archivedFilterRaw : 'default'
      const sessionTitleSlash = useStore ? (useStore(s => s.sessionTitleSlash) !== false) : true
      const wsGroupModeRaw = useStore ? useStore(s => s.workspaceGroupMode) : undefined
      const wsTitleSlashRaw = useStore ? useStore(s => s.workspaceTitleSlash) : undefined
      const workspaceGroupMode = workspaceGroupModeOf(wsGroupModeRaw, wsTitleSlashRaw)
      const flatGroup = groupBy === 'flat'

      const statusPulse = prefs.statusPulse === true
      const rowActions = prefs.rowActions !== false
      const workspaceTabs = prefs.workspaceTabs !== false
      const filterBar = prefs.filterBar !== false
      const filterStatusLights = prefs.filterStatusLights !== false
      const tabStatusLights = prefs.tabStatusLights !== false
      const sessionCornerLamp = prefs.sessionCornerLamp !== false
      const tabIcons = prefs.tabIcons !== false
      const shortStatusLabels = prefs.shortStatusLabels !== false
      const tabRows = tabRowsOf(prefs)
      const expBadgeIcon = expBadgeVariantOf(prefs)
      const autoStyle = prefs.autoStyle === true
      // Progressive listing quota: 0 = unlimited.
      const sessionLimit = normalizeSessionLimit(prefs.sessionLimit)
      const countActive = prefs.countActiveSessions === true
      const rawAgeDays = Math.floor(Number(prefs.sessionAgeDays))
      const sessionAgeDays = Number.isFinite(rawAgeDays) && rawAgeDays > 0 ? Math.min(rawAgeDays, 365) : 0
      const densityRaw = String(prefs.density || 'comfortable')
      const density = densityRaw === 'compact' || densityRaw === 'roomy' ? densityRaw : 'comfortable'
      const showCount = prefs.showCount === true
      // Current-session highlight is opt-in: only an explicit true enables the
      // accent family; everything else renders the minimal neutral fill.
      const currentHighlight = prefs.currentHighlight === true
      const highlightStyleRaw = String(prefs.currentHighlightStyle || 'accent')
      const currentHighlightStyle = highlightStyleRaw === 'pill' || highlightStyleRaw === 'tint' || highlightStyleRaw === 'outline'
        ? highlightStyleRaw : 'accent'
      const appearance = readAppearance(prefs.appearance)

      const tabState = React.useState('tree')
      const tab = tabState[0]
      const setTab = tabState[1]
      const setPref = (key, value) => {
        if (actions && typeof actions.setPref === 'function') actions.setPref(key, value)
        // Only fields in the host Config schema exist on the ConfigForm;
        // browser-only view preferences never produce a rejected host write.
        if (HOST_CONFIG_FIELDS.has(key)) scopeSet(key, value)
      }
      const callAction = (name, ...args) => {
        if (actions && typeof actions[name] === 'function') actions[name](...args)
      }
      const setAppearance = (next) => setPref('appearance', readAppearance(next))

      const reset = (onReset, plugin = false) => ({ onReset, plugin })
      const toggleSetting = (label, value, onChange, hint, defaults, disabled) =>
        setting(label, E(ToggleSwitch, { checked: value, onChange, label, disabled: !!disabled }), hint, defaults)

      const setting = (label, control, hint, options) => E('div', { className: 'bw-setting' },
        E('div', { className: 'bw-setting-row' },
          E('div', { className: 'bw-setting-head' },
            E('div', { className: 'bw-setting-label' }, label),
            options?.onReset ? E(ResetSetting, { label, t, ...options }) : null,
          ),
          E('div', { className: 'bw-setting-control' }, control),
        ),
        hint ? E('p', { className: 'bw-setting-hint' }, hint) : null,
        options && options.body ? options.body : null,
      )

      const segSetting = (label, value, options, onPick, hint, defaults, disabled) =>
        setting(label, E(SegGroup, { label, value, options, onPick, disabled: !!disabled }), hint, defaults)

      const treePanel = E(React.Fragment, null,
        toggleSetting(t('settings.workspaceTabs'), workspaceTabs,
          value => setPref('workspaceTabs', value), t('settings.workspaceTabs.hint'),
          { ...reset(() => setPref('workspaceTabs', false)), body: E(FiltersPreview, { part: 'tabs', t }) }),
        toggleSetting(t('settings.tabIcons'), tabIcons,
          value => setPref('tabIcons', value), t('settings.tabIcons.hint'),
          { ...reset(() => setPref('tabIcons', true), true), body: E(FiltersPreview, { part: 'tabIcons', t }) }),
        setting(t('settings.tabRows'),
          E('select', {
            className: 'bw-select', value: tabRows, 'aria-label': t('settings.tabRows'),
            onChange: event => setPref('tabRows', tabRowsOf({ tabRows: Number(event.target.value) })),
          }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => E('option', { key: n, value: n }, t('settings.tabRows.option').replace('{n}', String(n))))),
          t('settings.tabRows.hint'), reset(() => setPref('tabRows', 2), true)),
        segSetting(t('settings.expBadgeIcon'), expBadgeIcon,
          [['chevrons', t('settings.expBadgeIcon.a')], ['count', t('settings.expBadgeIcon.b')], ['list', t('settings.expBadgeIcon.c')]],
          value => setPref('expBadgeIcon', expBadgeVariantOf({ expBadgeIcon: value })), t('settings.expBadgeIcon.hint'),
          { ...reset(() => setPref('expBadgeIcon', 'list'), true), body: E(FiltersPreview, { part: 'expBadge', t }) }),
        toggleSetting(t('settings.filterBar'), filterBar,
          value => setPref('filterBar', value), t('settings.filterBar.hint'),
          { ...reset(() => setPref('filterBar', false)), body: E(FiltersPreview, { part: 'bar', t }) }),
        toggleSetting(t('settings.shortStatusLabels'), shortStatusLabels,
          value => setPref('shortStatusLabels', value), t('settings.shortStatusLabels.hint'),
          { ...reset(() => setPref('shortStatusLabels', true), true), body: E(FiltersPreview, { part: 'shortLabels', t }) }),
        segSetting(t('settings.groupBy'), groupBy, [
          ['workspace', t('viewOptions.byWorkspace')],
          ['workspace-tree', t('viewOptions.byWorkspaceTree')],
          ['flat', t('viewOptions.flat')],
        ], value => callAction('setGroupBy', value), t('settings.groupBy.hint'),
          reset(() => callAction('setGroupBy', null))),
        segSetting(t('settings.workspaceGroup'), workspaceGroupMode, [
          ['disk', t('viewOptions.wsByDisk')],
          ['disk-slash', t('viewOptions.wsByDiskSlash')],
          ['slash', t('viewOptions.wsBySlash')],
        ], value => callAction('setWorkspaceGroupMode', value), t('settings.workspaceGroup.hint'),
          reset(() => callAction('setWorkspaceGroupMode', 'disk-slash'), true), flatGroup),
        toggleSetting(t('viewOptions.sessionSlash'), sessionTitleSlash,
          value => callAction('setSessionTitleSlash', value), t('settings.sessionSlash.hint'),
          reset(() => callAction('setSessionTitleSlash', true), true), flatGroup),
        toggleSetting(t('settings.groupNewSessions'), prefs.groupNewSessions !== false,
          value => setPref('groupNewSessions', value), t('settings.groupNewSessions.hint'),
          reset(() => setPref('groupNewSessions', true), true)),
        setting(t('settings.sessionLimit'),
          E(SessionLimitField, {
            limit: sessionLimit,
            save: value => setPref('sessionLimit', value),
            label: t('settings.sessionLimit'),
            unlimited: t('settings.sessionLimit.all'),
          }),
          sessionLimit === 'dsh' ? t('settings.nativeLimit') : t('settings.sessionLimit.hint'),
          reset(() => setPref('sessionLimit', 'dsh'))),
        toggleSetting(t('settings.sessionLimit.countActive'), countActive,
          value => setPref('countActiveSessions', value),
          sessionLimit === 'dsh' ? null : sessionLimit === 0
            ? t('settings.sessionLimit.countActive.hintUnlimited') : t('settings.sessionLimit.countActive.hint'),
          reset(() => setPref('countActiveSessions', false), true), sessionLimit === 0 || sessionLimit === 'dsh'),
        segSetting(t('settings.sessionAge'), sessionAgeDays,
          [[0, t('settings.sessionAge.off')]].concat([3, 7, 14, 30].map(days =>
            [days, t('settings.sessionAge.days').replace('{n}', String(days))])),
          value => setPref('sessionAgeDays', value), t('settings.sessionAge.hint'),
          reset(() => setPref('sessionAgeDays', 0))),
      )

      const interactionPanel = E(React.Fragment, null,
        segSetting(t('settings.orderBy'), orderBy, [
          ['manual', t('viewOptions.manualOrder')],
          ['updated', t('viewOptions.updatedOrder')],
        ], value => callAction('setOrderBy', value), t('settings.orderBy.hint'),
          reset(() => callAction('setOrderBy', null))),
        segSetting(t('viewOptions.sessionPosition'), sessionPosition, [
          ['before', t('viewOptions.sessionBefore')],
          ['after', t('viewOptions.sessionAfter')],
        ], value => callAction('setSessionPosition', value), t('settings.sessionPosition.hint'),
          reset(() => callAction('setSessionPosition', 'after')), flatGroup),
        segSetting(t('settings.archivedFilter'), archivedFilter, [
          ['default', t('menu.archiveHide')],
          ['show', t('settings.archivedFilter.show')],
          ['only', t('menu.archiveOnly')],
        ], value => callAction('setArchivedFilter', value), t('settings.archivedFilter.hint'),
          reset(() => callAction('setArchivedFilter', null))),
        toggleSetting(t('settings.rowActions'), rowActions,
          value => setPref('rowActions', value), t('settings.rowActions.hint'),
          reset(() => setPref('rowActions', true))),
      )

      const appearancePanel = E(React.Fragment, null,
        toggleSetting(t('settings.currentHighlight'), currentHighlight,
          value => setPref('currentHighlight', value), t('settings.currentHighlight.hint'),
          reset(() => setPref('currentHighlight', false))),
        setting(t('settings.currentHighlightStyle'),
          E(SegGroup, {
            label: t('settings.currentHighlightStyle'),
            value: currentHighlightStyle,
            options: ['accent', 'pill', 'tint', 'outline'].map((mode) => [mode, t('settings.currentHighlightStyle.' + mode)]),
            onPick: (mode) => { setPref('currentHighlightStyle', mode) },
            disabled: !currentHighlight,
          }),
          t('settings.currentHighlightStyle.hint'),
          { ...reset(() => setPref('currentHighlightStyle', 'accent'), true), body: E(HighlightPreview, { enabled: currentHighlight, styleMode: currentHighlightStyle, t }) }),
        toggleSetting(t('settings.statusPulse'), statusPulse,
          value => setPref('statusPulse', value), t('settings.statusPulse.hint'),
          reset(() => setPref('statusPulse', false))),
        toggleSetting(t('settings.tabStatusLights'), tabStatusLights,
          value => setPref('tabStatusLights', value), t('settings.tabStatusLights.hint'),
          reset(() => setPref('tabStatusLights', false))),
        toggleSetting(t('settings.autoOpenTabSession'), prefs.autoOpenTabSession !== false,
          value => setPref('autoOpenTabSession', value), t('settings.autoOpenTabSession.hint'),
          reset(() => setPref('autoOpenTabSession', false))),
        toggleSetting(t('settings.filterStatusLights'), filterStatusLights,
          value => setPref('filterStatusLights', value), t('settings.filterStatusLights.hint'),
          reset(() => setPref('filterStatusLights', false))),
        toggleSetting(t('settings.sessionCornerLamp'), sessionCornerLamp,
          value => setPref('sessionCornerLamp', value), t('settings.sessionCornerLamp.hint'),
          reset(() => setPref('sessionCornerLamp', false))),
        toggleSetting(t('settings.showRowMenuButton'), prefs.showRowMenuButton === true,
          value => setPref('showRowMenuButton', value), t('settings.showRowMenuButton.hint'),
          reset(() => setPref('showRowMenuButton', false), true)),
        segSetting(t('settings.density'), density,
          ['compact', 'comfortable', 'roomy'].map((mode) => [mode, t('settings.density.' + mode)]),
          value => setPref('density', value), t('settings.density.hint'),
          reset(() => setPref('density', 'comfortable'))),
        toggleSetting(t('settings.showCount'), showCount,
          value => setPref('showCount', value), t('settings.showCount.hint'),
          reset(() => setPref('showCount', false))),
        toggleSetting(t('settings.autoStyle'), autoStyle,
          value => setPref('autoStyle', value), t('settings.autoStyle.hint'),
          reset(() => setPref('autoStyle', false))),
        setting(t('settings.appearance'),
          E(BTN, { variant: 'outline', onClick: () => setAppearance(DEFAULT_APPEARANCE) }, t('settings.appearance.reset')),
          t('settings.appearance.hint'),
          {
            body: E('div', { className: 'bw-appearance-box' },
              E(AppearanceControls, {
                value: appearance,
                onChange: (patch) => setAppearance({ ...appearance, ...patch }),
                allowIcon: false,
                t,
              }),
            ),
          }),
      )

      const panelBody = tab === 'interaction'
        ? interactionPanel
        : tab === 'appearance'
          ? appearancePanel
          : treePanel
      const native = prefs.nativeWorkspace === true
      return E('div', { className: 'bw-settings' },
        StyleNode(),
        toggleSetting(t('settings.nativeWorkspace'), native, value => setPref('nativeWorkspace', value),
          t('settings.nativeWorkspace.hint'), reset(() => setPref('nativeWorkspace', false), true)),
        native ? null : E(SettingsTabList, { value: tab, onChange: setTab, t }),
        native ? null : E('div', {
          className: 'bw-settings-panel',
          role: 'tabpanel',
          id: 'bw-settings-panel-' + tab,
          'aria-labelledby': 'bw-settings-tab-' + tab,
        }, panelBody),
      )
    }

    /* --------- settings → plug-ins card (accordion like official cards) --------- */

    function BetterWorkspacePluginCard(props) {
      const { useStore: injectedUseStore, actions: injectedActions, localStore: localStoreProp, t } = props
      // Issue #13: same private-store switch as the browser seat — the card
      // keeps working no matter what a shadowing occupant does to the props.
      const localStoreFace = typeof localStoreProp === 'function' ? localStoreProp() : null
      const useStore = localStoreFace && typeof localStoreFace.useStore === 'function'
        ? localStoreFace.useStore
        : injectedUseStore
      const actions = localStoreFace && localStoreFace.actions ? localStoreFace.actions : injectedActions
      // The bundle page (plugins.bundle.config) renders
      // settings inline with view: 'page' — flat layout without card chrome,
      // since the host detail page already draws its own title and tabs.
      const pageView = props.view === 'page'
      const [open, setOpen] = React.useState(false)
      const Chevron = ui.IconChevronDownOutline14
      if (pageView) {
        return E('div', { className: 'bw-settings-page' },
          E('p', { className: 'bw-settings-lead' }, t('settings.desc')),
          E(BetterWorkspaceSettings, { useStore, actions, t }),
        )
      }
      return E('li', { className: cls('bw-plugin-card', open && 'bw-plugin-card-open') },
        E('button', {
          type: 'button',
          className: 'bw-plugin-head',
          'aria-expanded': open,
          'aria-label': (open ? t('settings.collapse') : t('settings.expand')) + ': ' + t('settings.title'),
          onClick: () => setOpen(!open),
        },
          E('span', { className: 'bw-plugin-headtext' },
            E('span', { className: 'bw-plugin-name' }, t('settings.title')),
            E('span', { className: 'bw-plugin-desc' }, t('settings.desc')),
          ),
          Chevron ? E(Chevron, { className: cls('bw-plugin-chevron', open && 'bw-plugin-chevron-open') }) : null,
        ),
        open ? E('div', { className: 'bw-plugin-body' },
          E(BetterWorkspaceSettings, { useStore, actions, t }),
        ) : null,
      )
    }

    /* ====================== hero workspace picker ===================== */

    /** The conversation empty-state picker's directory-flow hole (declared and owned by the shipped picker entry). */
    const HERO_FLOW_HOLE = 'conversation.hero.workspace.directoryFlow'
    /** Menu id of the picker's pinned add action — namespaced so it can never collide with a workspace id. */
    const HERO_ADD_ID = '::bw-hero-add'
    /** Stable empty array for memo dependencies. */
    const EMPTY_LIST = []
    const EMPTY_ENVIRONMENTS = []

    /**
     * One picker row. The row is drawn here rather than through the primitives
     * MenuItemButton because the tree needs its own layout — an indentation
     * gutter, the folder chevron and the trailing check — while the fixed
     * 14px icon cell of that row crops any indentation placed inside it. The
     * list chrome (card, scroll, outside click, arrow walk, focus return) is
     * still the primitives Menu's: its keyboard walk reads
     * `button[role="menuitem"]`, which is exactly what this renders.
     */
    function PickerRow({ depth, glyph, label, detail, folder, checked, onSelect }) {
      return E('button', {
        type: 'button',
        role: 'menuitem',
        className: 'bw-pick-row',
        onClick: onSelect,
      },
        E('span', { className: 'bw-pick-indent', style: { width: (depth * 14) + 'px' } }),
        E('span', { className: 'bw-pick-glyph' }, glyph),
        E('span', { className: 'bw-pick-text' },
          E('span', { className: cls('bw-pick-name', folder && 'bw-pick-folder') }, label),
          detail ? E('span', { className: 'bw-pick-detail', title: detail }, detail) : null,
        ),
        checked ? E('span', { className: 'bw-pick-check' }, icon('IconCheckOutlineRegular', 14)) : null,
      )
    }

    /**
     * Conversation empty-state workspace picker (v0.22.0).
     *
     * The shipped picker lists every workspace title flat, in one level, with
     * no disk nesting at all; this seat shadows it (priority -1 — lowest
     * renders) and draws the SAME store-backed tree the sidebar draws: disk
     * nesting by the official owning-parent semantics, the tri-state "/" name
     * layer and chain compression all read the one view store, so a view
     * option changed on either surface moves both. The chip, its anchor and
     * the pick semantics stay with ui-conversation — this component renders the
     * popover only and reports a pick through the owner's onPick.
     *
     * Adding a workspace stays official. Shadowing the seat forfeits the
     * child-hole render authorization (a children declaration is exclusive,
     * and the shipped entry keeps owning HERO_FLOW_HOLE), so the shipped
     * occupant COMPONENT is read off the slot ledger and rendered directly —
     * with this surface supplying the same owner conversation the shipped
     * picker would. Before alpha.4 the occupant also carried an injected face
     * (pick / list capabilities); alpha.4 ships a plain DirectoryFlowOutlet
     * with no inject, so the renderer-issued renderFactorySlot seat has to be
     * forwarded instead. Without that seat the outlet's unified
     * 'directory.browser' factory call is undefined and the dialog crashes.
     * Native and browse hosts keep the interaction they shipped with; a host
     * whose ledger hides the entry loses the add action, never the picker.
     */
    function HeroWorkspacePicker(props) {
      const t = typeof props.t === 'function' ? props.t : (key => key)
      const ot = typeof props.officialT === 'function' ? props.officialT : null
      const useWorkspaces = props.useWorkspaces
      const useStore = props.useWorkspaceView || props.useStore
      const useDirectoryFlow = props.useDirectoryFlow
      // Hook order must not depend on the injection face arriving: the fallback
      // is a plain function (not a hook), so both branches call the same way.
      const useFlowOccupancy = typeof useDirectoryFlow === 'function' ? useDirectoryFlow : () => 0
      const anchorRef = props.anchorRef
      const selectedId = props.selectedId
      const onPick = props.onPick
      const onClose = props.onClose
      const heroFlowEntry = props.heroFlowEntry
      const createWorkspace = props.createWorkspace
      // alpha.4: the shipped occupant is a plain outlet that renders the
      // unified 'directory.browser' factory through this render seat. The
      // seat comes from the renderer (one per entry) and must be forwarded
      // verbatim; without it the outlet would call undefined.
      const renderFactorySlot = props.renderFactorySlot
      const environments = useObservableSnapshot(typeof props.environmentFaceOf === 'function' ? props.environmentFaceOf() : null)
      const environmentRows = Array.isArray(environments) ? environments : EMPTY_ENVIRONMENTS

      const snapshot = typeof useWorkspaces === 'function' ? useWorkspaces(state => state) : null
      const groupBy = typeof useStore === 'function' ? useStore(state => state?.groupBy || 'workspace') : 'workspace'
      const groupMode = typeof useStore === 'function'
        ? useStore(state => workspaceGroupModeOf(state && state.workspaceGroupMode, state && state.workspaceTitleSlash))
        : 'disk'
      const wsFolders = typeof useStore === 'function'
        ? useStore(state => (state && state.folders && state.folders.ws) || EMPTY_FOLDERS)
        : EMPTY_FOLDERS
      // Same persisted group order the sidebar uses — a chooser that
      // listed groups alphabetically while the tree showed the dragged order
      // would contradict the surface it selects for.
      const pickerFolderOrder = typeof useStore === 'function'
        ? useStore(state => (state && state.folderOrder) || EMPTY_FOLDERS)
        : EMPTY_FOLDERS
      // Occupancy is the only reactive fact here: the ledger read re-runs on
      // every render, so the count just forces the re-render when the shipped
      // occupant loads or unloads (its identity is stable while occupied).
      const flowCount = useFlowOccupancy(count => count)
      /** Picker-local collapse: the tree opens fully expanded (a chooser must show its targets) and a folder row folds only here. */
      const [folded, setFolded] = React.useState(EMPTY_FOLDERS)
      const [flowOpen, setFlowOpen] = React.useState(false)
      const [flowRequest, setFlowRequest] = React.useState(null)
      const [picking, setPicking] = React.useState(false)
      const [errorText, setErrorText] = React.useState(null)
      const [installPrompt, setInstallPrompt] = React.useState(null)
      // The shipped chooser filters by a fuzzy title / substring path query
      // (WorkspacePicker): a long Workspace inventory is otherwise a manual
      // scan. Search only exists once there is more than one target.
      const [query, setQuery] = React.useState('')
      const groups = useGroupState()

      // Same resolved first-use name as the sidebar (see withDisplayTitles):
      // the picker must label a Workspace exactly like the tree does.
      const defaultWorkspaceName = t('workspace.defaultName')
      const rawItems = snapshot && Array.isArray(snapshot.items) ? snapshot.items : EMPTY_LIST
      const items = React.useMemo(
        () => withDisplayTitles(rawItems, defaultWorkspaceName),
        [rawItems, defaultWorkspaceName],
      )
      // Same construction the sidebar runs, so both surfaces answer the same
      // view options; explicit groups keep one row each.
      const tree = React.useMemo(
        () => buildTree(items, groupMode, wsFolders, pickerFolderOrder, groups),
        [items, groupMode, wsFolders, pickerFolderOrder, groups],
      )

      const rows = React.useMemo(() => {
        const out = []
        const needle = query.trim().toLowerCase()
        const filtered = needle !== ''
        // ONE view rule for every tree-shaped surface (sidebar memo, new-group
        // chooser, this picker): "workspaces" keeps the name tree whenever a
        // name layer is on — only a purely disk flat view or 'flat' collapses.
        const flatMode = groupBy === 'flat'
          || (groupBy === 'workspace' && groupMode === 'disk')
        const isFolded = (key) => folded[key] === true
        const toggle = (key) => {
          setFolded((prev) => {
            const next = { ...prev }
            if (next[key] === true) delete next[key]
            else next[key] = true
            return next
          })
        }
        const pick = (workspace) => {
          if (!workspace || workspace.workspaceId === undefined) return
          if (typeof onPick === 'function') onPick(workspace.workspaceId)
        }
        // Tree rows carry the leaf the sidebar shows; flat rows carry the full
        // title (official 'workspace' mode shows whole titles, and a picker
        // must stay unambiguous once the folder context is gone).
        const labelOf = (workspace) => String((flatMode || filtered ? workspace.title : workspace.leaf)
          || workspace.title || workspace.leaf || '')
        const workspaceRows = (entry, depth, deep) => {
          const workspace = entry.workspace || entry
          if (filtered && !pickerMatches(needle, workspace, environmentRows)) return
          const folders = workspaceFoldersOf(environmentRows, workspace)
          out.push(E(PickerRow, {
            key: 'w:' + String(workspace.workspaceId),
            depth,
            glyph: icon('IconFolderCloseRegular', 16),
            label: labelOf(workspace),
            detail: folders.length > 1 ? folders.join(' · ') : null,
            checked: workspace.workspaceId === selectedId,
            onSelect: () => pick(workspace),
          }))
          // Disk-nested child workspaces always render: folding them away would
          // put them out of reach of a chooser.
          if (deep !== false && entry.sub) levelRows(entry.sub, depth + 1)
        }
        const folderRows = (node, depth) => {
          const idPath = node.idPath || node.path
          const collapsed = isFolded(idPath)
          out.push(E(PickerRow, {
            key: 'f:' + String(idPath),
            depth,
            glyph: E('span', { className: cls('bw-chevron', !collapsed && 'bw-chevron-open') }, icon('IconTriangleRightFill14', 14)),
            label: folderLabelOf(node),
            folder: true,
            checked: false,
            onSelect: () => toggle(idPath),
          }))
          if (collapsed) return
          for (const child of node.folders) folderRows(child, depth + 1)
          for (const entry of node.workspaces) workspaceRows(entry, depth + 1, true)
        }
        const levelRows = (level, depth) => {
          for (const node of level.folders) folderRows(node, depth)
          for (const entry of level.workspaces) workspaceRows(entry, depth, true)
        }
        if (!flatMode && !filtered) levelRows(tree, 0)
        else {
          // Flat surfaces (official 'workspace' mode, and 'flat' where the
          // sidebar carries no workspace rows at all): one level, full titles —
          // a picker still has to offer every workspace.
          const all = []
          const collect = (level) => {
            for (const node of level.folders) collect(node)
            for (const entry of level.workspaces) { all.push(entry); if (entry.sub) collect(entry.sub) }
          }
          collect(tree)
          for (const entry of all) workspaceRows(entry, 0, false)
        }
        return out
      }, [tree, groupBy, folded, selectedId, onPick, query, environmentRows])

      const flowAvailable = flowCount > 0
      const addEntry = flowAvailable
        ? { id: HERO_ADD_ID, label: t('add'), icon: icon('IconPlusOutlineRegular', 16) }
        : null
      const flowEntry = flowAvailable && typeof heroFlowEntry === 'function' ? heroFlowEntry() : null
      const flowRemote = flowEntrySupportsRemote(flowEntry)
      const flowComponent = flowEntry && flowEntry.component ? flowEntry.component : null
      const flowFace = flowFaceOf(flowEntry)
      const flowSeat = flowFace || (typeof renderFactorySlot === 'function' ? { renderFactorySlot } : EMPTY_FOLDERS)
      const flowRenderable = flowComponent !== null && (flowFace !== null || typeof renderFactorySlot === 'function')
      const openFlow = () => {
        setErrorText(null)
        // A machine-aware occupant (dsh-remote) opens on its remote tab so the
        // remote entry is reachable from the picker footer too; official
        // occupants ignore the extra request props.
        setFlowRequest(flowRemote ? { initialTab: 'remote' } : null)
        setFlowOpen(true)
        if (typeof onClose === 'function') onClose()
      }
      const adoptPath = (path, accepted) => {
        setPicking(true)
        Promise.resolve()
          .then(() => createWorkspace(workspaceCreateRequest(path, accepted === true)))
          .then((workspace) => {
            setFlowOpen(false)
            setInstallPrompt(null)
            if (workspace && workspace.workspaceId !== undefined && typeof onPick === 'function') onPick(workspace.workspaceId)
            setPicking(false)
          })
          .catch((reason) => {
            if (accepted !== true && installationDirectoryRefusalOf(reason) !== null) {
              // Keep the flow busy until the person accepts or declines the location.
              setInstallPrompt({ path: String(path) })
              return
            }
            // The picker's own error surface: a failed adoption shows a retryable notice.
            setFlowOpen(false)
            setInstallPrompt(null)
            setPicking(false)
            setErrorText(messageOf(reason))
          })
      }
      const answerInstallPrompt = (proceed) => {
        const prompt = installPrompt
        if (!prompt) return
        setInstallPrompt(null)
        if (proceed) { adoptPath(prompt.path, true); return }
        setPicking(false)
      }
      const chooseInstallAgain = () => {
        setInstallPrompt(null)
        setPicking(false)
        openFlow()
      }
      const menuReady = typeof ui.Menu === 'function'
      const showSearch = menuReady && items.length > 1
      // When the host Menu owns the search field, pass the query in; hosts
      // without that slot get the same field above the rows.
      const nativeSearch = showSearch && hostWalksParentLineage
      const searchNode = showSearch && !nativeSearch
        ? E('div', { className: 'bw-picker-search', key: 'bw-picker-search' },
          E('input', {
            type: 'search',
            className: 'bw-picker-search-input',
            value: query,
            placeholder: officialLabel(ot, 'picker.search', undefined, t('picker.search')),
            'aria-label': officialLabel(ot, 'picker.search', undefined, t('picker.search')),
            autoFocus: true,
            onChange: (event) => setQuery(event.target.value),
            onKeyDown: (event) => {
              // The menu listens on document for arrow keys; typing in the
              // field must keep its own caret movement.
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Tab') event.stopPropagation()
            },
          }))
        : null
      // The picker renders its own tree, not a flat item list, so the empty
      // result notice belongs to the children on both host lines.
      const searchEmptyNode = showSearch && rows.length === 0
        ? E('div', { className: 'bw-picker-empty', key: 'bw-picker-empty' }, officialLabel(ot, 'picker.noResults', undefined, t('picker.noResults')))
        : null
      const menuChildren = searchNode || searchEmptyNode
        ? [searchNode, ...rows, searchEmptyNode].filter(Boolean)
        : rows
      const menuOpen = props.open === true && (rows.length > 0 || addEntry !== null || showSearch)
      const flowNode = flowRenderable && flowOpen
        ? E(flowComponent, {
          key: 'bw-hero-flow',
          open: true,
          busy: picking,
          onPicked: adoptPath,
          onCancel: () => { setFlowOpen(false); setFlowRequest(null) },
          onError: (message) => { setFlowOpen(false); setFlowRequest(null); setErrorText(String(message)) },
          ...(flowRequestPropsOf(flowEntry, flowRequest) || EMPTY_FOLDERS),
          ...flowSeat,
        })
        : null
      const errorNode = menuReady && errorText !== null
        ? E(ui.Modal, {
          open: true,
          title: t('heroPicker.error.title'),
          closeLabel: t('close'),
          onClose: () => { setErrorText(null) },
          footer: E('div', { className: 'bw-modal-actions' },
            E(BTN, { variant: 'outline', onClick: () => { setErrorText(null) } }, t('cancel')),
            E(BTN, { variant: 'primary', disabled: !flowAvailable, onClick: openFlow }, t('heroPicker.retry')),
          ),
        }, E('div', { className: 'bw-modal-body' }, E('div', { role: 'alert' }, errorText)))
        : null
      return E(React.Fragment, null,
        menuReady ? E(ui.Menu, {
          open: menuOpen,
          // portal mode anchored on the owner's chip: the menu is the popover,
          // never the trigger (ui-conversation renders the chip itself).
          anchor: null,
          items: EMPTY_LIST,
          ...(addEntry ? { footer: [addEntry] } : {}),
          portal: true,
          dense: true,
          side: 'bottom',
          ...(nativeSearch ? {
            search: {
              label: officialLabel(ot, 'picker.search', undefined, t('picker.search')),
              value: query,
              onChange: setQuery,
              skipAutoFocusOnTouch: true,
            },
            maxVisibleRows: 6,
          } : {}),
          // Dual host lines: 0.3.x positions a portal popover from anchorRef;
          // 0.2.2-rc.x still reads the rect predicate. Each host ignores the
          // prop it does not know, so both ride here.
          anchorRef,
          getAnchorRect: () => (anchorRef && anchorRef.current ? anchorRef.current.getBoundingClientRect() : null),
          onClose: () => { if (typeof onClose === 'function') onClose() },
          onSelect: (id) => { if (id === HERO_ADD_ID) openFlow() },
        }, menuChildren) : null,
        flowNode,
        errorNode,
        installPrompt !== null
          ? E(InstallationDirectoryDialog, {
              key: 'bw-hero-install',
              chooseAgain: true,
              flowAvailable,
              onProceed: () => answerInstallPrompt(true),
              onChooseAgain: chooseInstallAgain,
              onDecline: () => answerInstallPrompt(false),
              t,
            })
          : null,
      )
    }

    /* ============================= browser ============================ */

    function BetterBrowser(props) {
      const {
        wide, expandSidebar,
        useSessions, useSessionStatus, useWorkspaces,
        useSessionAccess, useSessionRetainInfo,
        useTheme, useMediaQuery, useMobile, usePanelInfo,
        useContextMenu, useContextMenuOpener, useContextMenuTarget, useWorkspaceAccess,
        useDocumentPortal, useDocumentViewport, useResource,
        useHostInfo,
        useStore: injectedUseStore, actions: injectedActions,
        localStore: localStoreProp,
        startSession, open, renameSession, forkSession, renameWorkspace, editProject, deleteWorkspace,
        archiveSession, archiveAllSessions, openWorkspace, createWorkspace, pinSession, unpinSession, unarchiveSession,
        insertWorkspaceBefore, insertSessionBefore,
        useDirectoryFlow,
        pickDirectory, listDirectory, createDirectory,
        sidebarFlowEntry,
        renderFactorySlot,
        shippedBrowserFace, seatEntriesReader,
        officialT,
        presetFaceOf, environmentFaceOf,
        contentSearch,
        contextMenuFaceOf, setMenuBridge, bindNewSessionTab,
        t,
      } = props
      // Issue #13: local reads and writes go through OUR store instance, never
      // the renderer-synthesized props — a shadowing occupant can swap those
      // props for its own store (issue #13). Host projections (useSessions /
      // useWorkspaces) stay on the injected props; only the plugin's OWN view
      // state switches. Names keep their original spelling so the component
      // body needs no other change.
      const localStoreFace = typeof localStoreProp === 'function' ? localStoreProp() : null
      const useStore = localStoreFace && typeof localStoreFace.useStore === 'function'
        ? localStoreFace.useStore
        : injectedUseStore
      const actions = localStoreFace && localStoreFace.actions ? localStoreFace.actions : injectedActions
      // Official hover cards abbreviate the account home; the hook is a
      // standard browser prop, and a generation without it keeps full paths.
      const useHostInfoHook = typeof useHostInfo === 'function' ? useHostInfo : useNoSharedMenu
      const home = useHostInfoHook(info => (info && info.home) || null)
      // v0.32.2: resolve the stable getter ONCE per render (see
      // browserInjected for why this is a function and not a value prop).
      // Every consumer below keeps reading this local, so a late-arriving
      // agent-preset service is picked up by the next render's menu build.
      const presetFace = typeof presetFaceOf === 'function' ? presetFaceOf() : null
      // Official menu integration (alpha.3): the active target drives the
      // workspace row's open state, while the bridge carries the live bw
      // extras into the apply-level contribution.
      const activeContextMenu = useActiveContextMenu(contextMenuFaceOf)
      // Explicit per-workspace preset overrides (v0.45.0), read reactively
      // from the plugin-owned store over authenticated POST routes. The host
      // applies the same map when it creates a session; the dialog below is
      // only the editing surface.
      const workspacePresetOverrides = useWorkspacePresetOverrides()
      // Explicit group state (v0.47.0): the host document is the single
      // authority for group rows and membership. Reading it here subscribes
      // the whole tree, so a write from another window lands as a re-render.
      const groups = useGroupState()
      // Official DSH parity (WorkspaceBrowser panelActive): when Plugins / Tasks / any
      // panel covers the main session view (activePanelId != null), session and ancestor
      // row highlight is suppressed, while visibility / limits still use raw currentId.
      const usePanelInfoHook = typeof usePanelInfo === 'function' ? usePanelInfo : useNoPanelInfo
      const panelActive = usePanelInfoHook(info => !!(info && info.activePanelId != null))

      if (typeof useWorkspaces !== 'function' || typeof useSessions !== 'function') {
        console.error('[dsh-better-workspace] standard snapshot hooks missing; browser renders nothing')
        return null
      }
      // Shipped seat occupants (row.action pin/archive) call the GLOBAL
      // standard hooks directly; the Forge bundle's row icon also destructures
      // useSessions. Hand down every hook this host exposes, exactly like the
      // slot renderer, so a shipped occupant added by a newer host still finds
      // what it calls.
      const seatStandardProps = { useSessions, useWorkspaces, useSessionStatus, useSessionAccess }
      for (const name of [
        'useSessionRetainInfo',
        'useTheme', 'useMediaQuery', 'useMobile', 'usePanelInfo',
        'useContextMenu', 'useWorkspaceAccess',
        'useDocumentPortal', 'useDocumentViewport', 'useResource',
      ]) {
        if (typeof props[name] === 'function') seatStandardProps[name] = props[name]
      }

      const storedItems = useWorkspaces(s => s.items)
      // Official rc.2 first-use naming (see withDisplayTitles): every surface
      // reads the RESOLVED name, exactly like the shipped browser's own
      // workspaces projection, so the tree, the group labels and the rename
      // prefill agree with the rest of the shell.
      const defaultWorkspaceName = t('workspace.defaultName')
      const items = React.useMemo(
        () => withDisplayTitles(storedItems, defaultWorkspaceName),
        [storedItems, defaultWorkspaceName],
      )
      const phase = useWorkspaces(s => s.phase)
      const archivedSessionIds = useWorkspaces(s => s.archivedSessionIds) || []
      // Registry-global pin set.
      const pinnedSessionIds = useWorkspaces(s => s.pinnedSessionIds) || []
      const list = useSessions(s => s)
      // Unified session UI status map (running / pendingInteraction /
      // completionUnread); summary fields fill whatever it does not carry.
      const statusMap = typeof useSessionStatus === 'function' ? useSessionStatus(s => s) : null
      const statusOf = (id) => {
        if (!statusMap || typeof statusMap.get !== 'function') return undefined
        return statusMap.get(id)
      }
      const expandedMap = useStore ? (useStore(s => s.expanded) || {}) : {}
      const sessionsExpandedMap = useStore ? (useStore(s => s.sessionsExpanded) || {}) : {}
      const sessionGroupsMap = useStore ? (useStore(s => s.sessionGroups) || {}) : {}
      const prefsMap = useStore ? (useStore(s => s.prefs) || {}) : {}
      const stylingMap = useStore ? (useStore(s => s.styling) || {}) : {}
      const sessionOrderMap = useStore ? (useStore(s => s.sessionOrder) || {}) : {}
      // Declared (possibly empty) groups, v0.17.0. Hydration replaces the whole
      // state, so a snapshot written by an older version has no `folders` key —
      // the fallback object keeps every read below total.
      const foldersMap = useStore ? (useStore(s => s.folders) || {}) : {}
      const wsFolders = foldersMap && typeof foldersMap.ws === 'object' && foldersMap.ws !== null ? foldersMap.ws : EMPTY_FOLDERS
      const sessFolders = foldersMap && typeof foldersMap.sess === 'object' && foldersMap.sess !== null ? foldersMap.sess : EMPTY_FOLDERS
      // Persisted group order (v0.36.4): { [parentKey]: name[] }. Absent on
      // every snapshot written before it existed — the seed name sort then
      // stands, so old states render unchanged.
      const folderOrderMap = useStore ? (useStore(s => s.folderOrder) || EMPTY_FOLDERS) : EMPTY_FOLDERS
      // Persisted SESSION-group order (v0.44.0, issue #29): same shape, own
      // bag — keyed '<workspaceId>|<parent group path>'. Absent on every
      // snapshot written before it existed, so the name sort stands then.
      const sessionGroupOrderMap = useStore ? (useStore(s => s.sessionGroupOrder) || EMPTY_FOLDERS) : EMPTY_FOLDERS
      // Selectors also handle partial snapshots restored by the host.
      const groupBy = useStore ? (useStore(s => s.groupBy) || 'workspace') : 'workspace'
      const orderBy = useStore ? (useStore(s => s.orderBy) || 'updated') : 'updated'
      const sessionPosition = useStore && useStore(s => s.sessionPosition) === 'before' ? 'before' : 'after'
      const sessionSlash = useStore ? (useStore(s => s.sessionTitleSlash) !== false) : true
      const workspaceGroupMode = useStore
        ? workspaceGroupModeOf(useStore(s => s.workspaceGroupMode), useStore(s => s.workspaceTitleSlash))
        : 'disk-slash'
      // The name layer carries the EXPLICIT workspace groups; 'disk' keeps the
      // official folder-only view and hides that layer (the group button too).
      const workspaceSlash = workspaceGroupMode !== 'disk'
      const tabsEnabled = prefsMap.workspaceTabs !== false
      const filterBarEnabled = prefsMap.filterBar !== false
      const filterStatusLightsEnabled = prefsMap.filterStatusLights !== false
      const tabStatusLightsEnabled = prefsMap.tabStatusLights !== false
      const sessionCornerLampEnabled = prefsMap.sessionCornerLamp !== false
      const tabIconsEnabled = prefsMap.tabIcons !== false
      const shortStatusLabelsEnabled = prefsMap.shortStatusLabels !== false
      const tabRowsSetting = tabRowsOf(prefsMap)
      const expBadgeIconSetting = expBadgeVariantOf(prefsMap)
      const onTabRowsChange = React.useCallback((value) => {
        if (actions && typeof actions.setPref === 'function') actions.setPref('tabRows', tabRowsOf({ tabRows: value }))
      }, [actions])
      const previousLayout = useStore ? useStore(s => s.treeLayout) : undefined
      // Remembered filter selections live in the persisted view store so
      // settings edits, plugin enable/disable, remounts and upgrades keep them.
      // Hydration replaces state wholesale, so selectors carry fallbacks.
      const workspaceTab = useStore
        ? useStore(s => (typeof s.workspaceTab === 'string' && s.workspaceTab !== '' ? s.workspaceTab : 'all'))
        : 'all'
      const statusFilter = useStore
        ? useStore(s => (s.statusFilter === 'unread' || s.statusFilter === 'pending' || s.statusFilter === 'running' || s.statusFilter === 'failed' ? s.statusFilter : 'all'))
        : 'all'
      const setWorkspaceTab = React.useCallback((value) => {
        if (actions && typeof actions.setWorkspaceTab === 'function') actions.setWorkspaceTab(value)
      }, [actions])
      const setStatusFilter = React.useCallback((value) => {
        if (actions && typeof actions.setStatusFilter === 'function') actions.setStatusFilter(value)
      }, [actions])
      const panelId = React.useId()
      const branchLayout = groupBy === 'flat' ? (previousLayout || 'workspace') : groupBy
      const ungroupedOpen = useStore ? (useStore(s => s.ungroupedOpen) !== false) : true
      const sessionLimit = normalizeSessionLimit(prefsMap.sessionLimit)
      const countActive = prefsMap.countActiveSessions === true
      // Pure view filter for older Sessions: 0 = off. Snapshots persisted
      // before this key existed read as 0 through the fallback.
      const rawAgeDays = Math.floor(Number(prefsMap.sessionAgeDays))
      const sessionAgeDays = Number.isFinite(rawAgeDays) && rawAgeDays > 0 ? Math.min(rawAgeDays, 365) : 0
      // Tree density + count badge (v0.34.0), read fresh every render.
      const densityRaw = String(prefsMap.density || 'comfortable')
      const density = densityRaw === 'compact' || densityRaw === 'roomy' ? densityRaw : 'comfortable'
      const showCount = prefsMap.showCount === true
      const currentHighlightAttr = currentHighlightAttrOf(prefsMap)
      // Only declared host fields are mirrored to the active profile.
      const shared = makeSharedWrites(actions, stylingMap)
      const statusPulse = prefsMap.statusPulse === true
      const rowActionsEnabled = prefsMap.rowActions !== false
      const autoStyle = prefsMap.autoStyle === true
      // Subscribe the ROW renderer to the theme flip (v0.25.0 P1): resolving a
      // stored `auto:N` token reads the live theme, but a read alone never
      // repaints — without this subscription the rows kept the light pool after
      // the Host switched to dark, so normal-text AA was broken on the switch
      // path (measured 2.49). The value is passed explicitly into the resolver
      // below so the colour and the outline pole come from one snapshot.
      //
      // Placement: this sits before every OTHER hook, so the hook order is fixed
      // for a mount. The one branch above it is the injected-hook shape gate
      // (`typeof useWorkspaces !== 'function' → return null`), which is constant
      // for the lifetime of a mount — the hook count therefore never varies, and
      // that branch renders no rows at all. If anyone ever turns that gate into a
      // condition that can CHANGE mid-mount, this subscription must move above it
      // first, or React sees a varying hook count.
      const autoDarkTheme = useAutoThemeDark()
      // Workspace stream state: a `ready` phase with a settled stream is the
      // first authoritative inventory — the point where "everything seen so
      // far is pre-existing" can be recorded once (an absent field reads
      // undefined, which is not 'loading').
      const workspaceStreamState = useWorkspaces(s => s.state)
      // Archived-row visibility (v0.20.0, official ArchivedFilter mirror);
      // persisted snapshots from older plugin versions lack the key.
      const archivedFilter = useStore ? (useStore(s => s.archivedFilter) || 'default') : 'default'
      // Per-workspace archived-visibility overrides (v0.40.0): hydrated
      // snapshots predate the key, so every read takes the empty-object
      // fallback and an unknown value means "follow the global filter".
      const workspaceArchivedFilters = useStore ? (useStore(s => s.workspaceArchivedFilters) || {}) : {}
      const workspaceArchivedFilterOf = (workspaceId) => {
        if (!workspaceArchivedFilters || typeof workspaceArchivedFilters !== 'object') return null
        const value = workspaceArchivedFilters[workspaceId]
        return value === 'default' || value === 'show' || value === 'only' ? value : null
      }
      const effectiveArchivedFilterOf = (workspace) => {
        const override = workspace ? workspaceArchivedFilterOf(workspace.workspaceId) : null
        return override || archivedFilter
      }
      const archivedSet = React.useMemo(() => new Set(archivedSessionIds), [archivedSessionIds])
      // The host can omit unindexed archived sessions from workspace.sessionIds.
      // Count their explicit memberships without treating real empty groups as hidden.
      const groupMemberIds = React.useMemo(() => {
        const byWorkspace = new Map()
        for (const [id, member] of Object.entries(groups.sessionMembers || {})) {
          if (!byWorkspace.has(member.workspaceId)) byWorkspace.set(member.workspaceId, [])
          byWorkspace.get(member.workspaceId).push(id)
        }
        return byWorkspace
      }, [groups])
      const pinnedSet = React.useMemo(() => new Set(pinnedSessionIds), [pinnedSessionIds])
      const subCounts = React.useMemo(
        () => subagentRunningCounts(list ? list.byId : {}, statusMap),
        [list ? list.byId : null, statusMap],
      )

      /* ------------- auto appearance for new items (v0.24.0) -------------- */
      // One mount-scoped ledger of what has already been accounted for, so an
      // item is NEVER assigned twice and NEVER overwritten:
      // · a session counts as new only while the wire still reports it blank —
      //   the trustworthy birth mark this plugin already relies on elsewhere
      //   (pre-existing sessions are never blank, so a reload can never restyle
      //   the inventory, and a late-arriving old row is not restyled either);
      // · a workspace counts as new only once the FIRST authoritative inventory
      //   has been recorded (`phase: 'ready'` with a settled stream), so the
      //   progressive fill of the workspace list cannot masquerade as creation.
      // The ledger is maintained even while the toggle is OFF — that is exactly
      // what keeps items created during the off period from being styled later.
      // Existing styling wins: an entry the user set (or one pulled from the
      // host copy) makes the item skip, so nothing manual is ever repainted.
      const autoSeenRef = React.useRef(null)
      React.useEffect(() => {
        if (autoSeenRef.current === null) {
          autoSeenRef.current = {
            sessions: new Set(), workspaces: new Set(), sessionsSeeded: false, seeded: false,
          }
        }
        const seen = autoSeenRef.current
        const pending = []
        // Sessions: the FIRST authoritative session snapshot that actually
        // carries rows seeds the ledger — a blank row that already existed when
        // the toggle (or this mount) started is pre-existing, so it is recorded
        // WITHOUT being styled. That makes "only items created after you turn it
        // on" exact, and it is the same shape as the workspace seeding below.
        //
        // The seed flag is set only when a snapshot really registered something:
        // a cold-started Host can answer `ready` with an EMPTY list while the
        // real rows are still on their way, and a flag consumed there would style
        // every pre-existing row that shows up next (observed once in eight cold
        // starts). An intermediate snapshot therefore leaves the flag alone and
        // the next populated one seeds instead. `phase` is 'pending' | 'ready'
        // in the Host contract; an absent field is treated as ready defensively.
        if (list && list.byId && list.phase !== 'pending') {
          let sessionRowsSeen = false
          for (const id of Object.keys(list.byId)) {
            const summary = list.byId[id]
            if (!summary || summary.blank !== true || seen.sessions.has(id)) continue
            sessionRowsSeen = true
            if (!seen.sessionsSeeded) { seen.sessions.add(id); continue }
            seen.sessions.add(id)
            if (!autoStyle || stylingMap['session:' + id]) continue
            const color = autoStyler.nextColor()
            if (color) pending.push(['session:' + id, { color }])
          }
          if (sessionRowsSeen) seen.sessionsSeeded = true
        }
        // Workspaces: same rule — the first authoritative inventory that actually
        // has rows seeds; an empty `ready` snapshot must not consume the flag.
        if (phase === 'ready' && workspaceStreamState !== 'loading') {
          let workspaceRowsSeen = false
          for (const workspace of items || []) {
            const id = workspace ? workspace.workspaceId : undefined
            if (id === undefined || id === null) continue
            workspaceRowsSeen = true
            if (!seen.seeded) { seen.workspaces.add(id); continue }
            if (seen.workspaces.has(id)) continue
            seen.workspaces.add(id)
            if (!autoStyle || stylingMap['workspace:' + id]) continue
            // Colors and icons draw from independent bags; a host that exports
            // none of the pool icons still gets the color.
            const value = {}
            const color = autoStyler.nextColor()
            if (color) value.color = color
            const icon = autoStyler.nextIcon()
            if (icon) value.icon = icon
            if (Object.keys(value).length > 0) pending.push(['workspace:' + id, value])
          }
          if (workspaceRowsSeen) seen.seeded = true
        }
        // One batched write: local store + the host copy in a single update.
        if (pending.length > 0) shared.setStylingMany(pending)
      }, [autoStyle, list ? list.byId : null, items, phase, workspaceStreamState, stylingMap])



      /* --------------- shipped-browser channel (0.1.7-rc.2) --------------- */
      // Read per render, never memoized: the shipped entry registers beside the
      // slot declaration and the ledger must be re-read until it lands.
      const shippedFace = typeof shippedBrowserFace === 'function' ? shippedBrowserFace() : null
      const shortcutChannel = shippedFace && shippedFace.hooks ? shippedFace.hooks.workspaceShortcuts || null : null
      const shortcutCatalog = shippedFace && shippedFace.hooks ? shippedFace.hooks.shortcuts || null : null
      const shortcutState = useObservableSnapshot(shortcutChannel)
      const shortcutRows = useObservableSnapshot(shortcutCatalog)
      const headerActionCount = useObservableSnapshot(
        shippedFace && shippedFace.hooks ? shippedFace.hooks.headerActionCount || null : null
      )
      // Workspace directories follow the default environment's resources; the
      // wire path remains the fallback for hosts without environment snapshots.
      const environments = useObservableSnapshot(typeof environmentFaceOf === 'function' ? environmentFaceOf() : null)
      const environmentRows = Array.isArray(environments) ? environments : EMPTY_ENVIRONMENTS
      // Issue #22: the official workspace.rename / workspace.delete menu items
      // resolve into this request store, whose only consumer is the shipped
      // browser's <WorkspaceDialogs>. This plugin shadows that browser, so the
      // request is consumed here and settled through the face's own channel.
      const workspaceRequest = useObservableSnapshot(
        shippedFace && shippedFace.hooks ? shippedFace.hooks.workspaceActionRequest || null : null
      )
      const settleWorkspaceAction = shippedFace && typeof shippedFace.settleWorkspaceAction === 'function'
        ? shippedFace.settleWorkspaceAction
        : null
      const shortcutStateOf = shortcutState && typeof shortcutState === 'object' ? shortcutState : null
      const searchRequest = shortcutStateOf ? shortcutStateOf.searchRequest : 0
      const addRequested = !!(shortcutStateOf && shortcutStateOf.addRequested)
      const closeAddWorkspace = shippedFace && typeof shippedFace.closeAddWorkspace === 'function'
        ? shippedFace.closeAddWorkspace
        : null
      const reportDirectoryBusy = shippedFace && typeof shippedFace.setDirectoryBusy === 'function'
        ? shippedFace.setDirectoryBusy
        : null
      // The shipped session-row seats (official Rows.tsx): leading draws the
      // Schedule mark PLUS every third-party decorator (a kind:'list' slot —
      // issue #30), row.action renders the official pin/archive quick buttons
      // (our own fallback buttons step aside), session.row.hover decorates the
      // hover card, trailing keeps the worktree/PR icon visible. The menu.item
      // seat is deliberately NOT read anymore: its occupants need slot-level
      // inject hooks (useShortcuts on 0.2.1-rc.2) and the in-row menu they
      // anchored was retired in issue #12. Every seat is read off the ledger.
      const seatEntriesOf = typeof seatEntriesReader === 'function' ? seatEntriesReader : null
      const headerActionSeats = seatEntriesOf ? seatEntriesOf('sidebar.workspaces.header.action') : EMPTY_LIST
      // The Schedule overlay being off just means this list starts with a
      // third-party entry instead — no mark, no special case.
      const leadingSeats = seatEntriesOf ? seatEntriesOf('sidebar.session.row.leading') : EMPTY_LIST
      const rowActionSeat = seatEntriesOf ? seatEntriesOf('sidebar.workspaces.session.row.action') : []
      const trailingSeat = seatEntriesOf ? seatEntriesOf('sidebar.session.row.trailing') : []
      const hoverSeat = seatEntriesOf ? seatEntriesOf('sidebar.session.row.hover') : []
      /** Effective catalog row of one shipped command (current keybinding, label). */
      const shortcutRowOf = (id) => {
        const rows = Array.isArray(shortcutRows) ? shortcutRows : EMPTY_LIST
        for (const row of rows) if (row && row.id === id) return row
        return null
      }
      // Text fallback for clients without keycap tooltips.
      const shortcutLabel = (label, id) => {
        const row = shortcutRowOf(id)
        const keys = row && Array.isArray(row.keys) ? row.keys : EMPTY_LIST
        return keys.length > 0 ? label + ' (' + keys.join('') + ')' : label
      }
      const shortcutAria = (id) => {
        const row = shortcutRowOf(id)
        return row && typeof row.aria === 'string' && row.aria !== '' ? row.aria : undefined
      }
      /**
       * Shipped-browser copy with this plugin's aligned fallback: the official
       * 'workspace' dictionary is the source of truth (upstream rewording lands
       * without a release), and a host that predates a key keeps the local copy
       * instead of printing the key itself.
       */
      const shippedText = (key, fallback) => {
        if (typeof officialT !== 'function') return fallback
        try {
          const value = officialT(key)
          return typeof value === 'string' && value !== '' && value !== key ? value : fallback
        } catch (error) {
          return fallback
        }
      }
      // The session retained under mainView (see mainSessionIdOf).
      const currentId = React.useMemo(
        () => mainSessionIdOf(list, hostWalksParentLineage),
        [list ? list.byId : null],
      )
      const highlightId = panelActive ? undefined : currentId
      // Last-known real titles for the cold-restart fallback window (see
      // the title-cache block). Read per render via getSnapshot: no
      // subscription, because a cache write only happens when summary.title
      // exists — at that moment the row already renders the wire truth and
      // no re-render is wanted.
      const remembered = (titleCacheRef && typeof titleCacheRef.getSnapshot === 'function')
        ? (titleCacheRef.getSnapshot().byId || {})
        : {}
      const rememberedTitleOf = (id) => (remembered[id] ? remembered[id].title : undefined)

      // v0.47.0: titles never group and never graft. A row shows the wire
      // title, or the cached one while a cold restart has not warmed up yet.
      const rowTitleOf = (id, summary) => sessionTitleOf(summary, t, rememberedTitleOf(id))
      // Learn real titles from every snapshot: remember exactly what the
      // wire carried (summary.title), never displayTitle — that is already
      // basename-degraded in the very window this patches. Blank rows are
      // provisional New Sessions and never learn. One plain-object batch
      // call per snapshot (issue #1): unchanged scans cost one loop with
      // zero allocation, real changes schedule one debounced save.
      React.useEffect(() => {
        if (!list || !list.byId) return
        if (titleCacheRef && typeof titleCacheRef.rememberAllTitles === 'function') {
          titleCacheRef.rememberAllTitles(list)
        }
      }, [list ? list.byId : null])

      // Outline color sampler. The outline has to contrast with the LABEL
      // color, and the palette can flip (theme, or a background plugin's
      // light/dark switch) without any React render. So sample the tree's live
      // computed color into --bw-stroke-color: attribute mutations on
      // <html>/<body> catch class- and style-driven flips at once, and the slow
      // poll catches stylesheet-only rewrites (CSSOM variable swaps). Rows with
      // their own color compute the pole in JS and never read the variable.
      const treeRef = React.useRef(null)
      React.useEffect(() => {
        const el = treeRef.current
        if (!el || typeof getComputedStyle !== 'function') return undefined
        let stopped = false
        let pending = null
        const sample = () => {
          if (stopped) return
          try {
            const rgb = parseCssColor(getComputedStyle(el).color)
            if (rgb) el.style.setProperty('--bw-stroke-color', contrastStrokeColor(rgb))
          } catch (error) { /* best effort: the CSS fallback stays in place */ }
        }
        const schedule = () => {
          if (stopped || pending !== null) return
          pending = setTimeout(() => { pending = null; sample() }, 150)
        }
        sample()
        let observer = null
        if (typeof MutationObserver === 'function') {
          observer = new MutationObserver(schedule)
          try {
            observer.observe(document.documentElement, { attributes: true })
            if (document.body && document.body !== document.documentElement) observer.observe(document.body, { attributes: true })
          } catch (error) { /* observing is optional */ }
        }
        const poll = setInterval(sample, 1500)
        return () => {
          stopped = true
          if (pending !== null) clearTimeout(pending)
          clearInterval(poll)
          if (observer) observer.disconnect()
        }
      }, [])

      // Modal surface handoff for dsh-any-background: that plugin sorts dialog
      // surfaces by [aria-labelledby] (settings panels have it; confirm dialogs
      // do not and are pinned OPAQUE by design, exemptDefaultRule). The official
      // ui-primitives Modal never emits aria-labelledby (Modal.tsx: root gets
      // aria-label only, the <h2> has no id), so every Modal-built dialog lands
      // in the confirm bucket and stays solid no matter the sliders. Patch ONLY
      // our own dialogs (recognizable by .bw-modal-body/.bw-modal-actions):
      // point aria-labelledby at the header <h2>. Host confirm dialogs keep
      // their intentional opaque treatment.
      React.useEffect(() => {
        if (typeof MutationObserver !== 'function' || !document.body) return undefined
        let seq = 0
        const sweep = () => {
          const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"][aria-label]:not([aria-labelledby])')
          for (const dlg of dialogs) {
            if (!dlg.querySelector('.bw-modal-body, .bw-modal-actions')) continue
            const heading = dlg.querySelector('h2')
            if (!heading) continue
            if (!heading.id) { seq += 1; heading.id = 'bw-dialog-label-' + seq }
            dlg.setAttribute('aria-labelledby', heading.id)
          }
        }
        const observer = new MutationObserver(sweep)
        observer.observe(document.body, { childList: true, subtree: true })
        sweep()
        return () => observer.disconnect()
      }, [])

      const [query, setQuery] = React.useState('')
      const [searchOpen, setSearchOpen] = React.useState(false)
      const [flowBusy, setFlowBusy] = React.useState(false) // createWorkspace in flight after a pick
      const addFlowActiveRef = React.useRef(false)
      const directoryAdoptionRef = React.useRef(false)
      // The installation-directory confirmation of an in-flight adoption:
      // { path, pickedInFlow, resolve(accept) }. The adoption stays busy and
      // holds its single-interaction guard until the person answers.
      const [installPrompt, setInstallPrompt] = React.useState(null)
      const installPromptRef = React.useRef(null)
      const reopenAfterAdoptRef = React.useRef(false)
      React.useEffect(() => () => {
        const pending = installPromptRef.current
        installPromptRef.current = null
        if (pending && typeof pending.resolve === 'function') pending.resolve(false)
      }, [])
      // Occupancy of this surface's directory-flow hole. Since v0.16.0 the
      // occupant is the official backend's client half (native: a renderless
      // OS-chooser driver; browse: the shipped in-app browser), so this only
      // gates the add affordance: an uncomposed host has no way to pick at all.
      const flowAvailable = typeof useDirectoryFlow === 'function' ? useDirectoryFlow(occupied => occupied) : false
      const [dialog, setDialog] = React.useState(null) // { kind, ... }
      // Manual reveals and automatic watermarks live only for this mounted view.
      const [limitLifted, setLimitLifted] = React.useState({})
      const [searchReveal, setSearchReveal] = React.useState(null)
      React.useLayoutEffect(() => {
        setLimitLifted(current => Object.keys(current).length ? {} : current)
        setSearchReveal(null)
      }, [sessionLimit, countActive])
      const raisedMarks = {}
      const [ctx, setCtx] = React.useState(null) // context menu { kind, payload, x, y }
      const archivingGroup = React.useRef(false)
      const [copyNotice, setCopyNotice] = React.useState(null) // { seq, ok } copy-session-id notice
      const [customize, setCustomize] = React.useState(null) // { kind, entryKey, name }
      const [errorText, setErrorText] = React.useState(null)
      const [drag, setDrag] = React.useState(null) // { kind: 'workspace'|'session'|'folder', source, over } | null
      // Workspace drags arm their state one frame LATE (see workspaceDragEvents):
      // arming synchronously re-renders during the dragstart dispatch, the chain
      // expansion inserts rows above the drag source, the cursor leaves the
      // source element, and Chromium cancels the whole gesture. dragEnd clears
      // the timer so a same-tick cancel never leaves a ghost drag behind.
      const wsDragArmTimer = React.useRef(null)
      // v0.36.10: Chromium CANCELS a drag whose pointer rests long enough —
      // the mouse-up arrives as dragleave+dragend and 'drop' never fires
      // (probe-measured: resting ~1-2s loses the drop every time). The
      // user reads that as "松手没反应". dragStateRef mirrors {drag} for a
      // dragEnd fallback that honors the armed {over}; dragDroppedRef
      // tells dragEnd a real drop already committed; Escape still cancels.
      const dragStateRef = React.useRef(null)
      const dragDroppedRef = React.useRef(false)
      const dragCancelledRef = React.useRef(false)
      React.useEffect(() => { dragStateRef.current = drag }, [drag])
      // Batch selection (v0.44.0, issue #29). A set of session ids inside ONE
      // workspace: the issue asks for "select the loose sessions, then file
      // them into a group in one go", which only makes sense within a
      // workspace because a session's group is a prefix of its own title.
      // Kept in plain component state (not the store): it is a momentary
      // gesture, not a preference — reloading the sidebar must not resurrect
      // a half-finished selection.
      const [selection, setSelection] = React.useState(null) // { workspaceId, ids: [] }
      const selectionIdsOf = (workspaceId) => (selection && selection.workspaceId === workspaceId ? selection.ids : [])
      const isSelected = (workspaceId, sessionId) => selectionIdsOf(workspaceId).indexOf(sessionId) !== -1
      const clearSelection = () => setSelection(null)
      const toggleSelected = (workspaceId, sessionId) => setSelection((current) => {
        if (!current || current.workspaceId !== workspaceId) return { workspaceId, ids: [sessionId] }
        const next = current.ids.indexOf(sessionId) === -1
          ? current.ids.concat([sessionId])
          : current.ids.filter((id) => id !== sessionId)
        return next.length === 0 ? null : { workspaceId, ids: next }
      })
      // A selection outlives the rows that carried it only while its sessions
      // still exist — the snapshot is the authority, so a vanished session
      // leaves the bag instead of becoming an invisible ghost member. Read
      // lazily: sessionsOf is declared further down (no TDZ in a component
      // body, where everything above runs in declaration order).
      const liveSelectionIdsOf = () => {
        if (!selection || (scoped.ids && !scoped.ids.has(selection.workspaceId))) return []
        const workspace = (items || []).find((w) => w.workspaceId === selection.workspaceId)
        if (!workspace) return []
        const live = visibleSessionsOf(workspace).map((s) => s.id)
        return selection.ids.filter((id) => live.indexOf(id) !== -1)
      }
      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape' && dragStateRef.current) dragCancelledRef.current = true }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [])
      const renameByUser = (sessionId, title) => {
        // A manual rename is authoritative: forget any grafted display so
        // the fresh wire title stands verbatim (no prefix re-applied).
        if (titleCacheRef && typeof titleCacheRef.forgetDisplay === 'function') titleCacheRef.forgetDisplay(String(sessionId), title)
        return renameSession(sessionId, title)
      }

      // The host shortcut channel and toolbar open the same mounted search field.
      const searchExpanded = searchOpen || query !== ''
      const searchRoot = React.useRef(null)
      const filterRef = React.useRef(null)
      const closeSearch = () => {
        searchInputRef.current?.blur()
        setQuery('')
        setSearchOpen(false)
      }
      React.useEffect(() => {
        if (!wide || !searchExpanded) return
        const outside = event => {
          if (searchRoot.current?.contains(event.target)) return
          if (filterRef.current?.contains(event.target)) return
          searchInputRef.current?.blur()
          if (!query.trim()) closeSearch()
        }
        document.addEventListener('click', outside, true)
        return () => document.removeEventListener('click', outside, true)
      }, [wide, searchExpanded, query])
      const [focusPending, setFocusPending] = React.useState(false)
      const searchInputRef = React.useRef(null)
      const startAddFlowRef = React.useRef(null)
      React.useEffect(() => {
        if (searchRequest === 0) return
        if (typeof closeAddWorkspace === 'function') closeAddWorkspace()
        // The shipped consumer expands the rail first: the field only exists in
        // the wide header, so the request has to surface the sidebar to land.
        if (!wide && typeof expandSidebar === 'function') expandSidebar()
        setSearchOpen(true)
        setFocusPending(true)
      }, [searchRequest])
      React.useEffect(() => {
        if (!focusPending) return
        const field = searchInputRef.current
        if (!field) return
        try { field.focus({ preventScroll: true }) } catch (error) { field.focus() }
        setFocusPending(false)
      }, [focusPending, searchOpen, wide])
      React.useEffect(() => {
        if (!addRequested) return
        // Clear the request first: the flow is asynchronous and a re-render
        // during it must not start a second one.
        if (typeof closeAddWorkspace === 'function') closeAddWorkspace()
        const flow = startAddFlowRef.current
        if (typeof flow === 'function') flow()
      }, [addRequested])
      // The copy notice normally self-dismisses (the official toast calls
      // onDone; the fallback chip rides this cap). Keyed on seq so a second
      // copy restarts the window.
      React.useEffect(() => {
        if (!copyNotice) return
        const timer = setTimeout(() => setCopyNotice(null), 6000)
        return () => clearTimeout(timer)
      }, [copyNotice ? copyNotice.seq : null])

      const normalizedQuery = query.trim().toLowerCase()
      const now = Date.now()

      // Host content search (sessions.searchStream) complements local title
      // matching. Hosts without searchStream leave contentSearch null and keep
      // title-only filtering. Each query runs in an AbortController scope with
      // debounce and bounded backoff while the host index is still building.
      const CONTENT_SEARCH_PAGE = 20
      const contentSearchFn = typeof contentSearch === 'function' ? contentSearch : null
      // Mixed archive overrides require both sets; sessionsOf enforces each workspace's choice.
      const mixedArchives = normalizedQuery && (items || []).some(w => effectiveArchivedFilterOf(w) !== archivedFilter)
      const archivedSearchParam = mixedArchives || archivedFilter === 'show' ? 'include' : (archivedFilter === 'only' ? 'only' : 'exclude')
      const searchScope = normalizedQuery + '\n' + archivedSearchParam
      const [searchPage, setSearchPage] = React.useState({ scope: searchScope, limit: CONTENT_SEARCH_PAGE, before: undefined })
      if (searchPage.scope !== searchScope) setSearchPage({ scope: searchScope, limit: CONTENT_SEARCH_PAGE, before: undefined })
      const [stream, setRemoteSearch] = React.useState({})
      const remoteSearch = stream.scope === searchScope ? stream
        : { status: 'loading', items: [], hasMore: false, complete: true }
      const searchBefore = searchPage.before
      React.useEffect(() => {
        if (normalizedQuery === '' || contentSearchFn === null) {
          setRemoteSearch({ query: '', status: 'idle', items: [], hasMore: false, complete: true })
          return undefined
        }
        const controller = new AbortController()
        const base = { query: normalizedQuery }
        const expanding = searchBefore !== undefined
        const seen = expanding ? searchBefore.map((item) => item.sessionId) : undefined
        setRemoteSearch((previous) => expanding
          ? { ...previous, status: 'loading' }
          : { scope: searchScope, status: 'loading', items: [], hasMore: false, complete: true })
        const run = async (refresh) => {
          const fresh = new Map((searchBefore || []).map(item => [item.sessionId, item]))
          const frames = await Promise.resolve(contentSearchFn({
            ...base,
            archived: archivedSearchParam,
            ...(seen ? { expanded: true, seen } : {}),
            ...(refresh || expanding ? { continuation: true } : {}),
          }, controller.signal))
          for await (const frame of frames) {
            if (controller.signal.aborted) return true
            if (!frame || typeof frame !== 'object') continue
            if (frame.type === 'matches') {
              for (const item of frame.items || []) {
                if (item && item.sessionId) fresh.set(item.sessionId, item)
              }
              if (!refresh && !expanding) {
                setRemoteSearch({ scope: searchScope, status: 'loading', items: [...fresh.values()], hasMore: false, complete: true })
              }
            } else if (frame.type === 'done') {
              const items = [...fresh.values()]
              setRemoteSearch({
                scope: searchScope,
                status: frame.available === false ? 'unavailable' : 'ready',
                items,
                hasMore: frame.hasMore === true && items.length > (searchBefore?.length || 0),
                complete: frame.complete !== false,
              })
              return frame.complete !== false || (frame.progress && frame.progress.state !== 'indexing')
            }
          }
          return true
        }
        let timer = 0
        const retryState = { delay: 2000 }
        const schedule = (refresh, delay) => {
          timer = setTimeout(() => {
            run(refresh).then((complete) => {
              if (complete || controller.signal.aborted) return
              schedule(true, retryState.delay)
              retryState.delay = Math.min(retryState.delay * 2, 15000)
            }, (error) => {
              if (controller.signal.aborted) return
              console.warn('[dsh-better-workspace] content search failed:', error)
              setRemoteSearch((previous) => ({ ...previous, status: 'error', complete: true, hasMore: false }))
            })
          }, delay)
        }
        schedule(false, expanding ? 0 : 250)
        return () => {
          clearTimeout(timer)
          controller.abort()
        }
      }, [normalizedQuery, archivedSearchParam, contentSearchFn, searchScope, searchBefore])

      // v0.36.4: no setFlowOpen here. flowOpen belongs to the PICKER component
      // (WorkspacePicker), not to this browser: referencing it from here threw
      // 'ReferenceError: setFlowOpen is not defined' on every failure path —
      // including the .catch(fail) of a group move-into, which then silently
      // aborted the rename ('变下级没反应').

      // Issue #22: settle the official request once, from every exit of a
      // bridged workspace dialog. A stale request would otherwise reopen the
      // dialog on the next render or stay pending until the plugin unmounts.
      const settleWorkspaceRequest = () => {
        if (typeof settleWorkspaceAction !== 'function') return
        try { settleWorkspaceAction() } catch (error) { /* a stale host must not trap the local dialog */ }
      }
      const fail = (text) => { settleWorkspaceRequest(); setDialog(null); setErrorText(String(text || 'unknown error')) }

      // The shipped browser's <WorkspaceDialogs> is the only consumer of this
      // store. Map its request into the SAME local dialogs the context menu
      // opens, so rename/delete keep one implementation under the shadow.
      React.useEffect(() => {
        if (!workspaceRequest || typeof workspaceRequest !== 'object') return
        const action = workspaceRequest.action
        if (action !== 'rename' && action !== 'delete') return
        const workspaceId = String(workspaceRequest.workspaceId || '')
        if (workspaceId === '') return
        const title = String(workspaceRequest.displayTitle || workspaceRequest.storedTitle || '')
        setDialog({
          kind: action === 'rename' ? 'ws-rename' : 'ws-delete',
          workspace: { workspaceId, title, leaf: title },
        })
      }, [workspaceRequest])

      const styleEntry = (key) => stylingMap[key] || null
      // Effective appearance = the settings card's default, overridden field by
      // field by this row's own entry.
      const defaultAppearance = readAppearance(prefsMap.appearance)
      const appearanceOf = (key) => mergeAppearance(defaultAppearance, styleEntry(key))
      const rowStyleOf = (key) => {
        const appearance = appearanceOf(key)
        // `auto:N` tokens resolve against the LIVE theme here, which is what makes
        // a theme flip re-colour every auto-assigned row. `autoDarkTheme` is the
        // subscribed snapshot, passed explicitly: reading the DOM would give the
        // same value, but only the subscription guarantees the repaint.
        const color = resolveColorValue(appearance.color || '', autoDarkTheme)
        const glow = Number(appearance.glow) || 0
        const weight = Number(appearance.weight) || 0
        const shadow = appearance.shadow === true
        const shadows = []
        if (glow > 0 && color) shadows.push('0 0 ' + glow + 'px ' + color)
        if (shadow) shadows.push('1px 1px 2px rgba(0,0,0,.85)')
        const style = {}
        if (color) style.color = color
        if (weight > 0) style.fontWeight = weight
        if (shadows.length > 0) style.textShadow = shadows.join(',')
        const stroke = strokeStyleOf(appearance)
        if (stroke) Object.assign(style, stroke)
        return Object.keys(style).length > 0 ? style : null
      }
      // Shared with tabIconSpecOf via iconColorOf so capsule and tree icon always
      // match; painted only on the icon cell so row text color stays untouched.
      const treeIconColorOf = (key) =>
        iconColorOf(key, styleEntry(key), autoDarkTheme, resolveColorValue, AUTO_COLOR_SLOTS.length)
      const keyOf = (kind, payload) => {
        // v0.47.0: groups are identified by a stable id, so appearance keys
        // survive rename and re-parenting. Workspaces and sessions keep their
        // existing keys.
        if (kind === 'folder' || kind === 'sgroup') return 'group:' + (payload.groupId || payload.id || payload.idPath || payload.path)
        if (kind === 'workspace') return 'workspace:' + payload.workspaceId
        if (kind === 'session') return 'session:' + payload.id
        return String(kind)
      }

      const accounted = new Set()
      for (const workspace of items || []) for (const id of workspace.sessionIds || []) accounted.add(id)
      const ungrouped = []
      if (list && Array.isArray(list.ids)) {
        for (const id of list.ids) {
          const summary = list.byId[id]
          if (accounted.has(id) || !sessionVisible(summary, currentId, archivedSet, archivedFilter)) continue
          const st = statusOf(id)
          ungrouped.push({
            id,
            title: rowTitleOf(id, summary),
            leaf: rowTitleOf(id, summary),
            blank: !!summary.blank,
            running: (st && st.running !== undefined ? st.running : summary.running) === true,
            completed: unreadOf(statusMap, st, summary),
            failed: !!(st && st.completionFailed === true),
            cwd: sessionDirectoryOf(list, id),
            subagents: subCounts.get(id) || 0,
            updatedAt: summary.updatedAt || 0,
            pending: visiblePendingKind(st && st.pendingInteraction && st.pendingInteraction.kind),
            pinned: pinnedSet.has(id) && !archivedSet.has(id),
            archived: archivedSet.has(id),
          })
        }
        ungrouped.sort((a, b) => b.updatedAt - a.updatedAt)
        pinnedPartitionInPlace(ungrouped)
      }

      // orderBy (manual / updated) orders SESSIONS only; workspaces, groups and tabs
      // keep their manual / registry order just like official DSH tree.ts (v1.0.0).

      // Keep the same disk ancestry when switching between tree and flat views.
      const tree = React.useMemo(() => {
        const mode = branchLayout === 'workspace' && workspaceGroupMode !== 'disk' ? 'slash' : workspaceGroupMode
        return buildTree(items, mode, wsFolders, folderOrderMap, groups)
      }, [items, branchLayout, workspaceGroupMode, wsFolders, folderOrderMap, groups])
      const rawTree = tree
      const diskParentMap = React.useMemo(() => diskParentMapOf(items), [items])

      /** Browser-local flat session order for one workspace (fallback channel). */
      const sessionOrderOf = (workspaceId) => {
        const map = sessionOrderMap && typeof sessionOrderMap === 'object' ? sessionOrderMap : {}
        const list = map[workspaceId]
        return Array.isArray(list) ? list : []
      }

      const sessionsOf = (workspace) => {
        const rows = []
        const filter = effectiveArchivedFilterOf(workspace)
        for (const id of workspace.sessionIds || []) {
          const summary = list && list.byId ? list.byId[id] : undefined
          if (!sessionVisible(summary, currentId, archivedSet, filter)) continue
          const st = statusOf(id)
          rows.push({
            id,
            title: rowTitleOf(id, summary),
            leaf: rowTitleOf(id, summary),
            blank: !!summary.blank,
            running: (st && st.running !== undefined ? st.running : summary.running) === true,
            completed: unreadOf(statusMap, st, summary),
            failed: !!(st && st.completionFailed === true),
            cwd: sessionDirectoryOf(list, id),
            subagents: subCounts.get(id) || 0,
            updatedAt: summary.updatedAt || 0,
            pending: visiblePendingKind(st && st.pendingInteraction && st.pendingInteraction.kind),
            pinned: pinnedSet.has(id) && !archivedSet.has(id),
            archived: archivedSet.has(id),
          })
        }
        // Browser-local reorder fallback: used only when the injected
        // WorkspaceService has no insertSessionBefore. The local flat order wins
        // for the workspaces the user dragged in, and is empty everywhere else —
        // so a host that exposes the action keeps its authoritative order
        // untouched.
        // Recency ordering (v0.13 view option, official orderBy semantics):
        // updatedAt descending with an id tie-break, and the CURRENT blank
        // session — the provisional New Session row — pinned on top. Purely
        // presentational: nothing is persisted, the host order is untouched,
        // and drag-to-reorder anchors are suppressed while active (an order
        // the very next render would re-sort is a lie).
        if (orderBy === 'updated') return orderSessionsByRecency(rows, currentId)
        const local = typeof insertSessionBefore === 'function' ? [] : sessionOrderOf(workspace.workspaceId)
        if (local.length === 0) return pinnedPartition(rows)
        const remaining = new Map(rows.map((row) => [row.id, row]))
        const out = []
        for (const id of local) {
          const row = remaining.get(id)
          if (row) { out.push(row); remaining.delete(id) }
        }
        for (const row of rows) if (remaining.has(row.id)) out.push(row)
        return pinnedPartition(out)
      }

      // v0.47.0 one-shot import of the pre-v0.47 title hierarchy. The old
      // tree was a projection of the titles, so this effect reads those
      // prefixes ONCE and writes explicit groups; from then on a title is a
      // label and a later rename never changes the structure. Workspace
      // folders migrate globally; session groups migrate per workspace as
      // soon as that workspace's session summaries are loaded. The host
      // marker makes each write idempotent, and a failed request is retried
      // on the next store tick instead of being remembered as done.
      const legacyMigrationRef = React.useRef({ workspace: false, sessions: {}, running: false })
      const legacyStyleMigratedRef = React.useRef(false)
      React.useEffect(() => {
        if (!useStore || phase !== 'ready') return
        const flags = legacyMigrationRef.current
        if (flags.running) return
        flags.running = true
        const workspacePayload = () => {
          const childMap = new Map()
          for (const workspace of storedItems) {
            const parent = diskParentMap.get(workspace.workspaceId)
            if (parent === undefined) continue
            if (!childMap.has(parent)) childMap.set(parent, [])
            childMap.get(parent).push(workspace)
          }
          const payload = { kind: 'workspace', groups: [], members: [] }
          const walk = (scopeKey, levelItems) => {
            const declared = wsFolders && Array.isArray(wsFolders[scopeKey]) ? wsFolders[scopeKey] : []
            // A legacy view that turned slash grouping OFF never treated those
            // prefixes as groups; importing them now would invent structure.
            const members = levelItems.map((workspace) => ({ key: workspace.workspaceId, title: String(workspace.title || ''), allowGroups: workspaceGroupMode !== 'disk' }))
            const orderNamesOf = (parentPath) => {
              const key = scopeKey === '' ? parentPath : scopeKey + '//' + parentPath
              const raw = folderOrderMap ? folderOrderMap[key] : null
              return Array.isArray(raw) ? raw.filter((token) => typeof token === 'string' && token !== '' && !token.startsWith('w:')) : null
            }
            const plan = legacyGroupPlan('workspace', scopeKey, declared, members, orderNamesOf)
            payload.groups.push(...plan.groups)
            payload.members.push(...plan.members)
            for (const workspace of levelItems) {
              const children = childMap.get(workspace.workspaceId)
              if (children && children.length > 0) {
                const subScope = scopeKey === '' ? workspace.workspaceId : scopeKey + '//' + workspace.workspaceId
                walk(subScope, children)
              }
            }
          }
          const roots = storedItems.filter((workspace) => diskParentMap.get(workspace.workspaceId) === undefined)
          walk('', roots)
          return payload
        }
        const sessionPayload = (workspace) => {
          const members = []
          for (const id of workspace.sessionIds || []) {
            const summary = list && list.byId ? list.byId[id] : undefined
            // A summary that has not arrived yet means this workspace is not
            // ready; do NOT write the marker, retry after the next list tick.
            if (!summary) return null
            if (summary.blank === true) continue
            // Only a host-recorded USER title may become structure: blank,
            // fallback and provider titles stay flat forever.
            if (titleSourceOf(summary) !== 'user') continue
            members.push({ key: id, title: String(summary.title || ''), allowGroups: sessionSlash })
          }
          const workspaceId = workspace.workspaceId
          const declared = sessFolders && Array.isArray(sessFolders[workspaceId]) ? sessFolders[workspaceId] : []
          const orderNamesOf = (parentPath) => {
            const raw = sessionGroupOrderMap ? sessionGroupOrderMap[workspaceId + '|' + parentPath] : null
            return Array.isArray(raw) ? raw.filter((token) => typeof token === 'string' && token !== '') : null
          }
          const plan = legacyGroupPlan('session', workspaceId, declared, members, orderNamesOf)
          return { kind: 'session', workspaceId, groups: plan.groups, members: plan.members }
        }
        const run = async () => {
          try {
            await loadGroupState()
            let state = getGroupState()
            if (!state.migration || !state.migration.legacyWorkspacesAt) {
              const result = await migrateGroupState(workspacePayload())
              if (result !== null) flags.workspace = true
              state = getGroupState()
            } else {
              flags.workspace = true
            }
            for (const workspace of storedItems) {
              const workspaceId = workspace.workspaceId
              if (state.migration && state.migration.legacySessions && state.migration.legacySessions[workspaceId]) {
                flags.sessions[workspaceId] = true
                continue
              }
              if (flags.sessions[workspaceId]) continue
              const payload = sessionPayload(workspace)
              if (payload === null) continue
              flags.sessions[workspaceId] = true
              const result = await migrateGroupState(payload)
              if (result === null) flags.sessions[workspaceId] = false
              state = getGroupState()
            }
          } finally {
            flags.running = false
          }
        }
        void run()
      }, [groups, phase, storedItems, list])

      // Old appearance keys were path-derived ('folder:<idPath>' /
      // 'sgroup:<workspaceId>|<path>'). Rewrite them to 'group:<id>' once the
      // group document exists, so a migrated group keeps its color/icon.
      React.useEffect(() => {
        if (!useStore || legacyStyleMigratedRef.current) return
        const state = getGroupState()
        const workspaceGroups = state && state.workspaceGroups ? state.workspaceGroups : {}
        const sessionGroups = state && state.sessionGroups ? state.sessionGroups : {}
        if (Object.keys(workspaceGroups).length === 0 && Object.keys(sessionGroups).length === 0) return
        const pathOf = (id, bag) => {
          const parts = []
          const seen = new Set()
          let current = id
          while (current && !seen.has(current)) {
            seen.add(current)
            const record = bag[current]
            if (!record) break
            parts.unshift(record.name)
            current = record.parentId || null
          }
          return parts.join('/')
        }
        const keyMap = new Map()
        for (const [id, group] of Object.entries(workspaceGroups)) {
          const path = pathOf(id, workspaceGroups)
          const scope = String(group.scopeKey || '')
          keyMap.set('folder:' + (scope === '' ? path : scope + '//' + path), id)
        }
        for (const [id, group] of Object.entries(sessionGroups)) {
          keyMap.set('sgroup:' + group.workspaceId + '|' + pathOf(id, sessionGroups), id)
        }
        const entries = []
        for (const [key, value] of Object.entries(stylingMap || {})) {
          if (!key.startsWith('folder:') && !key.startsWith('sgroup:')) continue
          const id = keyMap.get(key)
          if (!id) continue
          const nextKey = 'group:' + id
          if (!stylingMap[nextKey]) entries.push([nextKey, value])
          entries.push([key, null])
        }
        if (entries.length > 0) shared.setStylingMany(entries)
        legacyStyleMigratedRef.current = true
      }, [groups, stylingMap])

      const searching = normalizedQuery !== ''
      const tabs = React.useMemo(() => tabsEnabled ? workspaceTabsOf(tree, diskParentMap, t) : [], [tabsEnabled, tree, diskParentMap, t])

      // Sidebar workspace tab icons (v0.60.0): every workspace tab gets ONE
      // random icon from the draw bag on first sight (pre-existing tabs included),
      // saved permanently into styling['workspace:<id>'].icon. Only the icon
      // field is written: tab icon colour comes from a stable auto slot (or a
      // user-picked styling colour), so tree row text colours are never touched.
      // Existing manual icons always win and are never redrawn.
      React.useEffect(() => {
        if (!tabsEnabled || !tabIconsEnabled || phase !== 'ready' || workspaceStreamState === 'loading') return
        const pendingIcons = []
        for (const tab of tabs) {
          if (!tab.id.startsWith(workspaceTabPrefix)) continue
          const existing = stylingMap[tab.id]
          if (existing && typeof existing.icon === 'string' && existing.icon !== '') continue
          const drawn = tabAutoStyler.nextIcon()
          if (!drawn) continue
          pendingIcons.push([tab.id, { ...(existing || {}), icon: drawn }])
        }
        if (pendingIcons.length > 0) shared.setStylingMany(pendingIcons)
      }, [tabsEnabled, tabIconsEnabled, tabs, stylingMap, phase, workspaceStreamState])
      const showTabs = tabsEnabled && tabs.length > 0
      const showBar = filterBarEnabled
      const showFilters = showTabs || showBar
      const selectedTab = tabs.some(tab => tab.id === workspaceTab) ? workspaceTab : 'all'
      const activeTab = tabsEnabled ? selectedTab : 'all'
      React.useLayoutEffect(() => bindNewSessionTab?.(activeTab), [bindNewSessionTab, activeTab])
      const activeStatus = filterBarEnabled ? statusFilter : 'all'
      const filtering = searching || activeStatus !== 'all'
      const scoped = React.useMemo(() => workspaceScope(tree, activeTab, diskParentMap), [tree, activeTab, diskParentMap])
      const ageVisible = workspace => filterSessionsByAge(sessionsOf(workspace), sessionAgeDays, currentId, searching)
      const loose = filterSessionsByAge(ungrouped, sessionAgeDays, currentId, searching)
      // Specific workspace/group tab lamps aggregate their own scope only;
      // the tab row stays visible, so search does not hide an active state.
      const tabLights = (() => {
        if (!tabsEnabled || !tabStatusLightsEnabled || tabs.length === 0) return {}
        const byWorkspace = new Map()
        for (const workspace of items || []) {
          const state = tabLightStateOfRows(ageVisible(workspace))
          if (state) byWorkspace.set(workspace.workspaceId, state)
        }
        return tabLightsOfTabs(tabs, tree, diskParentMap, byWorkspace)
      })()
      const tabIconSpecs = React.useMemo(() => {
        const specs = {}
        if (!tabsEnabled || !tabIconsEnabled) return specs
        for (const tab of tabs) specs[tab.id] = tabIconSpecOf(tab, stylingMap, autoDarkTheme, resolveColorValue, AUTO_COLOR_SLOTS.length)
        return specs
      }, [tabsEnabled, tabIconsEnabled, tabs, stylingMap, autoDarkTheme])
      const onTabContextMenu = (tab, event) => {
        if (tab && typeof tab.id === 'string' && tab.id.startsWith(workspaceTabPrefix)) {
          const ws = (items || []).find(w => w.workspaceId === tab.id.slice(workspaceTabPrefix.length))
          if (ws) { openCtx('workspace', ws, event); return }
        }
        openCtx('tab', { id: tab && tab.id, name: tab && tab.name, path: tab && tab.path }, event)
      }
      const tabWorkspacesById = React.useMemo(() => {
        const map = {}
        for (const w of (items || [])) if (w && w.workspaceId !== undefined) map[w.workspaceId] = w
        return map
      }, [items])
      // Capsule order is always manual; dragging capsules never mutates session orderBy.
      const onTabReorderStart = () => {}
      const contentHitMap = new Map(remoteSearch.items.map(item => [item.sessionId, item]))
      const search = searching ? { query: normalizedQuery, hits: contentHitMap, limit: searchPage.limit } : null
      const projection = showFilters || searching ? statusProjection(scoped, ageVisible, activeStatus, loose, search) : null
      const filteredRows = projection?.rows
      const contentOverflow = searching && projection.contentCount > searchPage.limit
      const showMoreSearchResults = () => setSearchPage({
        scope: searchScope, limit: searchPage.limit + CONTENT_SEARCH_PAGE,
        before: remoteSearch.hasMore && !contentOverflow ? remoteSearch.items : searchBefore,
      })
      // The host only searches globally. Try one larger window automatically for a narrow tab,
      // then let the user request further windows rather than sweeping an unbounded history.
      React.useEffect(() => {
        if (!searching || (!scoped.ids && activeStatus === 'all') || searchBefore || !remoteSearch.hasMore) return
        if (remoteSearch.status !== 'ready' || projection.contentCount >= searchPage.limit) return
        setSearchPage({ ...searchPage, before: remoteSearch.items })
      }, [searching, scoped.ids, activeStatus, searchBefore, searchPage, remoteSearch, projection?.contentCount])
      const searchLabel = activeTab === 'all' ? t('search.all')
        : t('search.inScope').replace('{name}', () => tabs.find(tab => tab.id === activeTab).name)
      const visibleSessionsOf = workspace => filteredRows ? (filteredRows.get(workspace.workspaceId) || []) : ageVisible(workspace)
      const visibleLoose = projection ? projection.unowned : loose
      const resetFilters = () => { clearSelection(); setWorkspaceTab('all'); setStatusFilter('all') }
      // No effect resets workspaceTab / statusFilter when tabsEnabled or
      // filterBarEnabled turns false: activeTab / activeStatus above already
      // suspend the filter for display, and turning a filter control off in
      // Settings (or its reset arrow, which writes false) must not erase the
      // user's selection. A stored workspaceTab whose group/workspace is
      // missing or still loading likewise only falls back in selectedTab, and
      // is picked up again once the tab list contains it.
      React.useLayoutEffect(() => {
        if (treeRef.current) treeRef.current.scrollTop = 0
      }, [activeTab, activeStatus, groupBy, normalizedQuery])

      /* --------------------- status breathing relay -------------------- */

      // Highest-priority status across a whole session subtree (groups + rows).
      const nodePulseOf = (sessionNode) => {
        let best = null
        for (const group of sessionNode.groups || []) {
          const s = nodePulseOf(group)
          if (pulseRank(s) > pulseRank(best)) best = s
        }
        for (const row of sessionNode.sessions || []) {
          const s = relayStateOf(row)
          if (pulseRank(s) > pulseRank(best)) best = s
        }
        return best
      }
      // A COLLAPSED workspace row relays everything it hides — its session
      // tree AND its disk-nested child levels.
      const wsAllPulseOf = (workspace) => {
        if (!statusPulse || searching) return null
        let best = nodePulseOf(buildSessionTree(sessionsOf(workspace), sessionSlash, sessFolders, workspace.workspaceId, sessionGroupOrderMap))
        if (workspace.sub) {
          for (const folder of workspace.sub.folders) {
            const s = folderPulseOf(folder)
            if (pulseRank(s) > pulseRank(best)) best = s
          }
          for (const w of workspace.sub.workspaces) {
            const s = wsAllPulseOf(w)
            if (pulseRank(s) > pulseRank(best)) best = s
          }
        }
        return best
      }
      const wsPulseOf = (workspace) => (!statusPulse || searching || sessionsOpenOf(workspace.workspaceId))
        ? null
        : wsAllPulseOf(workspace)
      const folderPulseOf = (node) => {
        if (node.kind === 'ws') return wsAllPulseOf(node.workspace)
        let best = null
        for (const child of node.folders) {
          const s = folderPulseOf(child)
          if (pulseRank(s) > pulseRank(best)) best = s
        }
        for (const w of node.workspaces) {
          const s = wsAllPulseOf(w)
          if (pulseRank(s) > pulseRank(best)) best = s
        }
        return best
      }

      const folderExpanded = (path) => filtering || (expandedMap ? expandedMap[path] !== false : true)
      const sessionsOpenOf = (workspaceId) => filtering || (sessionsExpandedMap ? sessionsExpandedMap[workspaceId] !== false : true)
      const sessionGroupOpen = (key) => filtering || (sessionGroupsMap ? sessionGroupsMap[key] !== false : true)

      // Keyboard triggers carry clientX/clientY = 0. Mirror the shared menu's
      // own trigger: (0,0) anchors the popup at the focused row's bottom-left
      // instead of the viewport corner. Pointer events pass their point
      // through untouched.
      const menuPointOf = (e) => {
        const x = e && Number.isFinite(e.clientX) ? e.clientX : 0
        const y = e && Number.isFinite(e.clientY) ? e.clientY : 0
        if (x !== 0 || y !== 0) return { x, y }
        const target = e && e.currentTarget
        const rect = target && typeof target.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : null
        return rect ? { x: rect.left, y: rect.bottom } : { x, y }
      }
      const openCtx = (kind, payload, e) => {
        if (e) e.preventDefault()
        const point = menuPointOf(e)
        // dsh 0.2.2-alpha.3: session and workspace are official target
        // families, so the shared popup owns their entries (official ones
        // plus our order-700 extras). Folder/session-group rows are virtual
        // objects with no official family and keep the local menu. Hosts
        // without the service keep the local menu for everything.
        if (e && (kind === 'session' || kind === 'workspace')) {
          const face = typeof contextMenuFaceOf === 'function' ? contextMenuFaceOf() : null
          if (face && typeof face.open === 'function') {
            try {
              if (kind === 'session') {
                face.open({
                  kind: 'session',
                  value: { sessionId: payload.id, displayTitle: String(payload.title || '') },
                }, point)
              } else {
                face.open({
                  kind: 'workspace',
                  value: {
                    workspaceId: payload.workspaceId,
                    path: String(payload.path || ''),
                    displayTitle: String(payload.title || payload.leaf || ''),
                  },
                }, point)
              }
              setCtx(null)
              return
            } catch (error) {
              console.warn('[dsh-better-workspace] official context menu open failed; using local menu', error)
            }
          }
        }
        setCtx({ kind, payload, ...point })
      }

      // Session-action surface: the shared context menu, the row's factory
      // button, and the pin/archive quick buttons all
      // drive the same calls the official row entries make — pin/unpin and
      // unarchive go straight to the uiWorkspace service; archive raises the
      // stop-and-archive confirmation when the Host refuses a running
      // session (WorkspaceArchiveError, workspace/session-active). Copy rides
      // the official 'workspace' dictionary (auto-rewording), with graceful
      // degradation on hosts that lack a key.
      const officialText = (key, params, fallback) => {
        const value = typeof officialT === 'function' ? officialT(key, params) : null
        return typeof value === 'string' && value !== '' && value !== key ? value : fallback
      }

      // Official hover-card bodies (Rows.tsx WorkspaceHoverContent /
      // SessionHoverContent): copy, created time, relative time, hover seats
      // and status lines ride the official 'workspace' dictionary; a missing
      // key degrades to the aligned bw labels.
      const workspaceHoverBody = (workspace) => {
        const folders = workspaceFoldersOf(environmentRows, workspace)
        return E('div', { className: 'bw-hover-card' },
          E('div', { className: 'bw-hover-title' }, workspace.title || workspace.leaf),
          ...folders.map((path, index) => E('div', {
            key: 'folder:' + path,
            className: cls('bw-hover-path', index === 0 ? 'bw-hover-path-main' : 'bw-hover-path-extra'),
            'data-bw-folder-role': index === 0 ? 'main' : 'extra',
          }, homePathOf(path, home))),
          workspace.createdAt !== undefined ? E('div', { className: 'bw-hover-time' }, workspaceCreatedLabel(workspace.createdAt)) : null,
        )
      }
      // Official createdLabel: date.ymd then hover.created around the clock
      // time. The line only exists when the workspace carries createdAt.
      const workspaceCreatedLabel = (createdAt) => {
        const date = new Date(createdAt)
        if (!(date instanceof Date) || Number.isNaN(date.getTime())) return ''
        const pad = (value) => String(value).padStart(2, '0')
        const y = date.getFullYear()
        const m = pad(date.getMonth() + 1)
        const d = pad(date.getDate())
        const hh = pad(date.getHours())
        const mm = pad(date.getMinutes())
        const ymd = officialText('date.ymd', { y, m, d }, `${y}-${m}-${d}`)
        return officialText('hover.created', { time: `${ymd} ${hh}:${mm}` }, `${ymd} ${hh}:${mm}`)
      }
      const sessionHoverTime = (node) => {
        if (typeof ui.relativeTime !== 'function') return timeLabel(node.updatedAt, now, t)
        const r = ui.relativeTime(node.updatedAt, now)
        if (!r) return ''
        if (r.unit === 'now') return officialText('time.now', undefined, t('time.now'))
        const inner = officialText('time.' + r.unit, { n: r.n }, timeLabel(node.updatedAt, now, t))
        const ago = officialText('time.ago', { t: inner }, null)
        return ago || inner
      }
      const sessionHoverBody = (node, statuses, primary) => E('div', { className: 'bw-hover-card' },
        // The row shows the legacy leaf; the card keeps the full stored
        // title so the hidden prefix stays discoverable.
        E('div', { className: 'bw-hover-title' }, node.title || node.leaf),
        node.cwd ? E('div', { className: 'bw-hover-path' }, homePathOf(node.cwd, home)) : null,
        !node.blank ? E('div', { className: 'bw-hover-time' }, sessionHoverTime(node)) : null,
        // The shipped session.hover decorations render inside the card,
        // like the official renderSlot('sidebar.session.row.hover').
        ...(Array.isArray(hoverSeat) ? hoverSeat.map((seat, index) => E(QuietBoundary, { key: 'hover-seat-' + index }, E(ShippedSeatOccupant, {
          seat,
          ownerProps: { sessionId: node.id },
          standardProps: sessionActions ? sessionActions.standardProps : null,
          t: seat.t,
        }))) : []),
        // Every reported state gets its own line, including the idle
        // placeholder — the card is where an idle row explains itself.
        ...(Array.isArray(statuses) && typeof ui.StateDot === 'function'
          ? statuses.map((entry, index) => E('div', { className: 'bw-hover-status', key: 'hover-status-' + index },
            E(ui.StateDot, { state: entry.state }), E('span', null, entry.label)))
          : []),
        node.archived && officialText('row.archived', undefined, '')
          ? E('div', { className: 'bw-hover-status' }, icon('IconArchiveOutline20', 14), E('span', null, officialText('row.archived', undefined, '')))
          : null,
      )
      const pinAvailable = typeof pinSession === 'function' && typeof unpinSession === 'function'
      const unarchiveAvailable = typeof unarchiveSession === 'function'
      const sessionActions = {
        ot: officialT,
        // Right-click is the only ctx trigger: the in-row "..." affordances
        // are retired (session row in v0.35.0, workspace row likewise).
        quick: rowActionsEnabled,
        pin: pinAvailable
          ? (id, pinning) => {
            Promise.resolve().then(() => (pinning ? pinSession : unpinSession)(id)).catch((reason) => {
              fail(officialText(pinning ? 'toast.pinFailed' : 'toast.unpinFailed', undefined, reason instanceof Error ? reason.message : String(reason || 'pin failed')))
            })
          }
          : undefined,
        archive: typeof archiveSession === 'function'
          ? (id, archiving) => {
            if (!archiving) {
              if (!unarchiveAvailable) return
              Promise.resolve().then(() => unarchiveSession(id)).catch((reason) => { console.warn('session unarchive rejected:', reason) })
              return
            }
            Promise.resolve().then(() => archiveSession(id)).catch((reason) => {
              // Official refusal flow: running work refuses the plain archive
              // (WorkspaceArchiveError / workspace/session-active) and the
              // confirmation offers to stop it first. Anything else reports
              // through the error modal.
              if (reason && reason.name === 'WorkspaceArchiveError') {
                setDialog({ kind: 'sess-archive-confirm', sessionId: id })
                return
              }
              fail(reason)
            })
          }
          : undefined,
        openMenu: (node, e) => openCtx('session', node, e),
        // Row-trailing quick actions: the shipped row.action seat carries the
        // official pin/archive buttons; our own buttons render only where the
        // seat is empty. The in-row "..." menu is RETIRED (issue #12 — its
        // menu.item occupants need slot-level inject hooks an in-row
        // reproduction cannot supply); the context menu keeps every entry
        // through sessionMenuEntriesFor + handleCtxPick.
        standardProps: seatStandardProps,
        rowActionSeat,
        trailingSeat,
        rename: (node) => setDialog({ kind: 'sess-rename', session: node }),
        hoverBody: (node, statuses, primary) => sessionHoverBody(node, statuses, primary),
        explainArchived: () => {
          const text = officialText('toast.archivedNotOpenable', undefined, '') || officialText('row.archived', undefined, '')
          if (text) setErrorText(text)
        },
      }

      /* -------------------------- group helpers ------------------------ */
      const newGroupLayers = () => (workspaceSlash && sessionSlash ? ['session', 'workspace'] : (workspaceSlash ? ['workspace'] : ['session']))
      const defaultNewGroupLayer = () => (workspaceSlash && !sessionSlash ? 'workspace' : 'session')
      const newGroupLabel = () => (workspaceSlash && sessionSlash ? t('group.new.both') : (workspaceSlash ? t('group.new.ws') : t('group.new.sess')))

      /** Children of one group level as dialog rows, recursing by parentId. */
      const groupChildNodes = (kind, scope, parentId) => siblingGroupIdsOf(getGroupState(), kind, scope, parentId).map((id) => {
        const rec = groupRecordOf(getGroupState(), id)
        return {
          // Picking a group means "create inside it"; the top-level row is the
          // only way to file a new root. `scope` stays the disk workspace.
          id, scope, parentId: id, label: rec ? rec.name : '',
          kind: kind === 'workspace' ? 'folder' : 'sgroup',
          children: groupChildNodes(kind, scope, id),
        }
      })
      // Workspace groups exist per disk level (scopeKey). The dialog mirrors
      // every level: roots of each scope join the top, children hang by id.
      const wsGroupNodesOf = () => {
        const state = getGroupState()
        const scopes = new Set([''])
        for (const rec of Object.values(state.workspaceGroups || {})) scopes.add(rec.scopeKey || '')
        const out = []
        for (const scope of [...scopes].sort()) out.push(...groupChildNodes('workspace', scope, null))
        return out
      }
      /** The disk level (scopeKey) a registered workspace sits in, or null. */
      const workspaceLevelScopeOf = (node, workspaceId) => {
        if (!node) return null
        for (const w of node.workspaces || []) {
          if (w.workspaceId === workspaceId) return node.scope || ''
          if (w.sub) { const found = workspaceLevelScopeOf(w.sub, workspaceId); if (found !== null) return found }
        }
        for (const f of node.folders || []) { const found = workspaceLevelScopeOf(f, workspaceId); if (found !== null) return found }
        return null
      }
      // Match the sidebar before pagination. A genuinely empty group is still a valid parent.
      const sessGroupNodesOf = (workspaceId) => {
        const workspace = items.find(w => w.workspaceId === workspaceId)
        const state = getGroupState()
        if (!workspace || !sessionGroupsOf(state, workspaceId).length) return []
        const tree = buildSessionTree(ageVisible(workspace), true, null, workspaceId, null, state)
        const visible = hideFilteredSessionGroups(tree, tree, state, workspaceId, groupMemberIds.get(workspaceId))
        const toNode = group => ({
          id: group.id, scope: workspaceId, parentId: group.id, label: group.name, kind: 'sgroup',
          children: group.groups.map(toNode),
        })
        return visible.groups.map(toNode)
      }
      const newGroupTreeOf = (kind) => {
        const treeView = groupBy === 'workspace-tree'
          || (groupBy === 'workspace' && workspaceGroupMode !== 'disk')
        if (kind === 'workspace') {
          const groups = treeView ? wsGroupNodesOf() : []
          return {
            hint: t('group.new.where'),
            nodes: [...groups, { id: '@top', scope: '', parentId: '', label: t('group.new.independent'), kind: 'new', children: [] }],
          }
        }
        // A session group lives inside one workspace; the workspace tree IS
        // the top level. Disk nesting comes from the workspace registry, so
        // only workspaces (and their nested sub-levels) are containers here.
        const sessNodesOf = (node) => {
          const out = []
          // Explicit workspace groups sit in node.folders, NOT in
          // node.workspaces. A session group belongs to a workspace, so the
          // picker must keep listing a workspace even while that workspace is
          // filed inside a group; otherwise the layer switch claims there is
          // no workspace at all. Session groups never follow these groups.
          for (const f of node.folders || []) out.push(...sessNodesOf(f))
          for (const w of node.workspaces || []) {
            const subNodes = w.sub ? sessNodesOf(w.sub) : []
            out.push({
              id: 'ws:' + w.workspaceId, scope: w.workspaceId, parentId: '', label: w.leaf || w.title, kind: 'ws',
              children: [...sessGroupNodesOf(w.workspaceId), ...subNodes],
            })
          }
          return out
        }
        if (treeView) return { hint: t('group.new.pickWorkspace'), nodes: sessNodesOf(rawTree) }
        const flat = []
        for (const w of items) {
          flat.push({
            id: 'ws:' + w.workspaceId, scope: w.workspaceId, parentId: '', label: w.leaf || w.title, kind: 'ws',
            children: sessGroupNodesOf(w.workspaceId),
          })
        }
        return { hint: t('group.new.pickWorkspace'), nodes: flat }
      }
      const movePlanOf = target => {
        const state = getGroupState()
        const movingGroup = target.kind === 'folder' || target.kind === 'sgroup'
        const kind = target.kind === 'workspace' || target.kind === 'folder' ? 'workspace' : 'session'
        const scope = movingGroup ? groupScopeOf(state, target.groupId)
          : kind === 'session' ? target.workspaceId : workspaceLevelScopeOf(rawTree, target.id)
        const nodes = kind === 'workspace' ? groupChildNodes(kind, scope, null) : sessGroupNodesOf(scope)
        const options = []
        const add = (rows, prefix) => {
          for (const row of rows) {
            if (movingGroup && row.id === target.groupId) continue
            const label = prefix + row.label
            options.push({ id: row.id, label })
            add(row.children, label + ' › ')
          }
        }
        add(nodes, '')
        const grouped = movingGroup ? groupParentOf(state, target.groupId)
          : kind === 'workspace' ? workspaceGroupIdOf(state, target.id, scope)
            : (target.ids || [target.id]).some(id => sessionGroupIdOf(state, id))
        if (grouped) options.unshift({ id: null, label: movingGroup ? t('group.new.root') : t('group.ungrouped') })
        return { kind, scope, options, movingGroup }
      }
      const submitGroupMove = async (target, destination) => {
        const { kind, scope, options, movingGroup } = movePlanOf(target)
        if (scope == null) return false
        const ops = []
        let groupId = destination.id
        if (destination.name) {
          const state = getGroupState()
          groupId = options.find(row => row.id && !groupParentOf(state, row.id)
            && groupRecordOf(state, row.id).name === destination.name)?.id
          if (!groupId) {
            groupId = newGroupId(kind)
            const owner = kind === 'session' ? { workspaceId: scope } : { scopeKey: scope }
            ops.push({ type: 'createGroup', kind, ...owner, id: groupId, name: destination.name, parentId: null })
          }
        } else if (!options.some(row => row.id === groupId)) return false
        if (movingGroup) ops.push({ type: 'moveGroup', groupId: target.groupId, parentId: groupId })
        else if (kind === 'workspace') ops.push({ type: 'assignWorkspace', workspaceId: target.id, groupId })
        else {
          const ids = target.kind === 'batch' ? target.ids : [target.id]
          if (!ids.length) return false
          for (const sessionId of ids) ops.push({ type: 'assignSession', sessionId, workspaceId: scope, groupId })
        }
        const ok = await commitGroupOps(ops)
        if (ok && target.kind === 'batch') setSelection(null)
        return ok
      }

      /* ------------------------- drag & drop -------------------------- */

      // Drop feedback is applied directly to the target row's DOM classes:
      // `drag.over` mutates on the drag object and never commits React state,
      // so crossing rows or switching halves does not re-render the tree.
      // React state changes only at dragstart, drop and dragend.
      const DROP_CLASSES = ['bw-drop-before', 'bw-drop-after', 'bw-slot-above', 'bw-slot-below', 'bw-drop-into', 'bw-drop-into-strong']
      const dropVisualRef = React.useRef(null)
      const findDropElement = (target) => {
        const attr = target.attr || 'data-row-key'
        try {
          const key = String(target.key).replace(/["\\]/g, '\\$&')
          return document.querySelector('[' + attr + '="' + key + '"]')
        } catch (error) {
          return null
        }
      }
      const clearDropVisual = () => {
        const previous = dropVisualRef.current
        if (!previous) return
        dropVisualRef.current = null
        const el = previous.el
        if (!el) return
        for (const name of DROP_CLASSES) {
          try { el.classList.remove(name) } catch (error) { /* detached row */ }
        }
      }
      const applyDropVisual = (currentTarget) => {
        const over = drag !== null ? drag.over : null
        // Recency mode never draws a session insertion line; a cross-group
        // membership drop still keeps its hover target for the drop handler.
        const target = over && !(orderBy === 'updated' && over.kind === 'session') ? dropVisualOf(over) : null
        if (!target || target.classes.length === 0) { clearDropVisual(); return }
        const attr = target.attr || 'data-row-key'
        let node = currentTarget
        if (!(node && typeof node.getAttribute === 'function' && node.getAttribute(attr) === target.key)) node = findDropElement(target)
        const previous = dropVisualRef.current
        if (previous && previous.el && previous.el !== node) clearDropVisual()
        if (!node) { clearDropVisual(); return }
        for (const name of DROP_CLASSES) {
          try { node.classList.toggle(name, target.classes.indexOf(name) !== -1) } catch (error) { /* detached row */ }
        }
        dropVisualRef.current = { el: node, key: target.key, attr, classes: target.classes }
      }
      // Re-assert the imperative classes after any React commit (an unrelated
      // row prop change can rewrite className while a drag is active).
      React.useEffect(() => {
        if (drag !== null && drag.over) applyDropVisual(null)
        else if (dropVisualRef.current) clearDropVisual()
      })
      const beginDrag = (next) => {
        clearDropVisual()
        dragCancelledRef.current = false
        dragDroppedRef.current = false
        dragStateRef.current = next
        setDrag(next)
      }
      const endDrag = () => {
        clearDropVisual()
        dragStateRef.current = null
        setDrag(null)
      }
      const setDragOver = (nextOver, event) => {
        if (drag === null) return
        const current = drag.over
        if (current && current.kind === nextOver.kind && current.target === nextOver.target
          && current.half === nextOver.half && current.zone === nextOver.zone
          && current.folderLift === nextOver.folderLift && current.workspaceId === nextOver.workspaceId) return
        drag.over = nextOver
        applyDropVisual(event && event.currentTarget ? event.currentTarget : null)
      }
      const clearOver = (targetKind, target) => {
        if (drag === null || !drag.over || drag.over.kind !== targetKind || drag.over.target !== target) return
        drag.over = null
        clearDropVisual()
      }
      const clearDragOver = () => {
        if (drag === null || !drag.over) return
        drag.over = null
        clearDropVisual()
      }

      React.useEffect(() => {
        if (drag === null) return
        const accept = (event) => {
          event.preventDefault()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
        }
        const acceptDrop = (event) => { event.preventDefault() }
        document.addEventListener('dragover', accept)
        document.addEventListener('drop', acceptDrop)
        return () => {
          document.removeEventListener('dragover', accept)
          document.removeEventListener('drop', acceptDrop)
        }
      }, [drag === null])

      // The rendered and sortable order must agree on mixed workspace/group levels.
      const levelSeqOf = (level) => (level && Array.isArray(level.seq))
        ? level.seq
        : [
          ...(((level && level.folders) || []).map((node) => ({ kind: 'folder', node }))),
          ...(((level && level.workspaces) || []).map((entry) => ({ kind: 'ws', entry }))),
        ]
      const levelTokenOf = (item) => item.kind === 'ws' ? 'w:' + item.entry.workspaceId : item.node.name
      const rowHalf = (event) => {
        const box = event.currentTarget.getBoundingClientRect()
        const y = event.clientY
        if (y < box.top || y > box.bottom) return null
        return y < (box.top + box.bottom) / 2 ? 'before' : 'after'
      }
      // Group edges reorder; the middle 40% assigns membership without moving the target.
      const rowZone = (event) => {
        const box = event.currentTarget.getBoundingClientRect()
        const y = event.clientY
        if (y < box.top || y > box.bottom) return null
        const h = box.bottom - box.top
        if (h < 2) return 'into'
        const rel = (y - box.top) / h
        if (rel < 0.3) return 'before'
        if (rel > 0.7) return 'after'
        return 'into'
      }
      const dragMatches = (kind) => drag !== null && drag.kind === kind
      const canDragWorkspace = typeof insertWorkspaceBefore === 'function'
      // Session REORDER prefers the injected WorkspaceService's
      // insertSessionBefore (authoritative, visible to every surface); dragging
      // a session onto a sub-group row is a pure rename and stays available
      // without it. When the service lacks the action, reorder falls back to the
      // browser-local flat order (sessionOrder).
      const canReorderSessions = true
      // "最近更新" already orders every level from its own activity. Dropping
      // inside the same container would only rewrite the hidden manual order;
      // its anchor would promise a position the sort overrides. Changing the
      // container (another group, another parent) stays available.

      /* --------------------- workspace drag & drop -------------------- */

      const workspaceDragEvents = (workspace) => ({
        draggable: !searching && canDragWorkspace,
        onDragStart: (event) => {
          if (searching || !canDragWorkspace) return
          event.stopPropagation()
          try {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', workspace.workspaceId)
          } catch { /* drag payload is best-effort */ }
          if (wsDragArmTimer.current !== null) clearTimeout(wsDragArmTimer.current)
          wsDragArmTimer.current = setTimeout(() => {
            wsDragArmTimer.current = null
            beginDrag({
              kind: 'workspace',
              source: {
                workspaceId: workspace.workspaceId,
                groupId: workspace.groupId || null,
                leaf: workspace.leaf || String(workspace.workspaceId),
                folderPath: workspace.groupId || '',
                disk: diskParentMap.get(workspace.workspaceId),
                levelKey: workspace.levelKey || '',
              },
              over: null,
            })
          }, 0)
        },
        onDragEnd: () => {
          if (wsDragArmTimer.current !== null) { clearTimeout(wsDragArmTimer.current); wsDragArmTimer.current = null }
          const committed = dragDroppedRef.current
          dragDroppedRef.current = false
          const cancelled = dragCancelledRef.current
          dragCancelledRef.current = false
          const live = dragStateRef.current
          endDrag()
          if (committed || cancelled || !live || live.kind !== 'workspace' || !live.over) return
          const over = live.over
          if (over.kind === 'folder') {
            const zone = over.zone === 'before' || over.zone === 'after' ? over.zone : 'into'
            if (zone === 'into') commitWorkspaceMoveInto(over.target)
            else commitWorkspaceLift(live.source, over.target, zone)
          } else if (over.kind === 'workspace' && over.half && over.workspace) {
            commitWorkspaceDrop(over.workspace, over.half)
          }
        },
        onDragOver: (event) => {
          // A session dragged on the workspace row goes back to the
          // workspace's root level. Only rows that actually live in a group
          // light up, so the cursor tells the truth.
          if (dragMatches('session')) {
            if (!sessionSlash || drag.source.workspaceId !== workspace.workspaceId) return
            if (!drag.source.groupId) return
            event.preventDefault()
            event.stopPropagation()
            try { event.dataTransfer.dropEffect = 'move' } catch { }
            setDragOver({ kind: 'ws-root', target: workspace.workspaceId }, event)
            return
          }
          if (dragMatches('sgroup')) {
            if (!sessionSlash || drag.source.workspaceId !== workspace.workspaceId) return
            if (!groupParent(drag.source.id)) return
            event.preventDefault()
            event.stopPropagation()
            try { event.dataTransfer.dropEffect = 'move' } catch { }
            setDragOver({ kind: 'ws-root', target: workspace.workspaceId }, event)
            return
          }
          if (dragMatches('folder')) {
            const targetLevel = workspace.levelKey || ''
            const targetParent = levelParentOf(targetLevel)
            const targetScope = targetLevel && groupRec(targetLevel) ? groupScope(targetLevel) : targetLevel
            const source = drag.source
            if (groupScope(source.id) !== targetScope) { clearOver('workspace', workspace.workspaceId); return }
            if (targetParent === source.id || isGroupDescendant(targetParent, source.id)) { clearOver('workspace', workspace.workspaceId); return }
            if ((groupParent(source.id) || null) === (targetParent || null)) { clearOver('workspace', workspace.workspaceId); return }
            const half = rowHalf(event)
            if (half === null) return
            event.preventDefault()
            event.stopPropagation()
            try { event.dataTransfer.dropEffect = 'move' } catch { }
            setDragOver({ kind: 'workspace', target: workspace.workspaceId, half, workspace, folderLift: true }, event)
            return
          }
          if (!dragMatches('workspace')) return
          if (drag.source && drag.source.workspaceId === workspace.workspaceId) return
          if (isOwnDescendantScope(diskParentMap.get(workspace.workspaceId), drag.source.workspaceId)) return
          const half = rowHalf(event)
          if (half === null) return
          event.preventDefault()
          event.stopPropagation()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
          setDragOver({ kind: 'workspace', target: workspace.workspaceId, half, workspace }, event)
        },
        onDrop: (event) => {
          if (dragMatches('session')) {
            if (!sessionSlash || drag.source.workspaceId !== workspace.workspaceId || !drag.source.groupId) return
            event.preventDefault()
            event.stopPropagation()
            dragDroppedRef.current = true
            commitSessionMoveOut(workspace.workspaceId)
            return
          }
          if (dragMatches('sgroup')) {
            if (!sessionSlash || drag.source.workspaceId !== workspace.workspaceId || !groupParent(drag.source.id)) return
            event.preventDefault()
            event.stopPropagation()
            dragDroppedRef.current = true
            const source = drag.source
            endDrag()
            commitSgroupPlace(source, null, null, 'after')
            return
          }
          if (dragMatches('folder')) {
            const targetLevel = workspace.levelKey || ''
            const targetParent = levelParentOf(targetLevel)
            const targetScope = targetLevel && groupRec(targetLevel) ? groupScope(targetLevel) : targetLevel
            const source = drag.source
            if (groupScope(source.id) !== targetScope) return
            if (targetParent === source.id || isGroupDescendant(targetParent, source.id)) return
            if ((groupParent(source.id) || null) === (targetParent || null)) return
            const half = drag.over && drag.over.kind === 'workspace' && drag.over.target === workspace.workspaceId && drag.over.folderLift ? drag.over.half : rowHalf(event)
            if (!half) return
            event.preventDefault()
            event.stopPropagation()
            dragDroppedRef.current = true
            commitFolderLift(source, workspace, half)
            return
          }
          if (!dragMatches('workspace')) return
          if (isOwnDescendantScope(diskParentMap.get(workspace.workspaceId), drag.source.workspaceId)) return
          event.preventDefault()
          event.stopPropagation()
          dragDroppedRef.current = true
          const half = drag.over && drag.over.kind === 'workspace' && drag.over.target === workspace.workspaceId ? drag.over.half : rowHalf(event)
          commitWorkspaceDrop(workspace, half)
        },
      })
      // A folder row accepts BOTH drag kinds: a workspace drop regroups that
      // one workspace (commitWorkspaceMoveInto), a folder drop moves the
      // whole group — every member retitled under the target prefix
      // (commitFolderMoveInto, the drag twin of submitFolderRename).
      // Dropping a group onto itself or its own descendant would loop, so
      // the hover refuses there and the browser shows its "no drop" cursor.
      // ---- group id helpers (v0.47.0) ---------------------------------
      // A group row's path IS its stable id. Nothing here derives a
      // hierarchy from a title any more: "/" is plain text in a name.
      const groupRec = (id) => groupRecordOf(groupState, id)
      const groupScope = (id) => groupScopeOf(groupState, id)
      const groupParent = (id) => groupParentOf(groupState, id)
      const isGroupDescendant = (id, ancestorId) => groupIsDescendantOf(groupState, id, ancestorId)
      // The parent group an insertion level names: a group id, or null for
      // the scope's top level. A disk level key (a workspace id / '') is not
      // a group and therefore has no parent group.
      const levelParentOf = (levelKey) => (levelKey && groupRec(levelKey) ? levelKey : null)
      // The disk scope a workspace group renders in: the registered
      // workspace whose sub-tree contains the group, or null at the root.
      const diskScopeOf = (id) => {
        const scope = groupScope(id)
        return scope && diskParentMap.has(scope) ? scope : null
      }
      const isOwnDescendantScope = (diskScope, workspaceId) => {
        return inDiskSubtree(diskParentMap, diskScope, workspaceId)
      }
      // Group commit: one host write, one visible consequence. Returns the
      // promise so callers can chain host order edits after it.
      const commitGroupOps = (ops) => {
        if (!Array.isArray(ops) || ops.length === 0) return Promise.resolve(true)
        return applyGroupOps(ops)
      }
      const groupNameOf = (id) => {
        const record = groupRec(id)
        return record ? String(record.name || '') : ''
      }
      // Whole-block member ids of a name group, from this rendering level
      // down: a reorder slides EVERY nested workspace (prefixes untouched,
      // so sub-groups travel with the block; only the registry order
      // shifts).
      const collectMemberIds = (folderNode) => {
        const acc = []
        const walk = (level) => {
          for (const w of level.workspaces || []) acc.push(w.workspaceId)
          for (const f of level.folders || []) {
            if (f.kind === 'ws') acc.push(f.workspace.workspaceId)
            else walk(f)
          }
        }
        walk(folderNode)
        return acc
      }
      const folderDropEvents = (idPath, path, node) => ({
        draggable: !searching,
        onDragStart: (event) => {
          if (searching) return
          event.stopPropagation()
          try {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', idPath)
          } catch { /* drag payload is best-effort */ }
          if (wsDragArmTimer.current !== null) clearTimeout(wsDragArmTimer.current)
          wsDragArmTimer.current = setTimeout(() => {
            wsDragArmTimer.current = null
            beginDrag({
              kind: 'folder',
              source: {
                idPath,
                id: idPath,
                path: idPath,
                memberIds: collectMemberIds(node),
                levelKey: groupParent(idPath) || '',
              },
              over: null,
            })
          }, 0)
        },
        onDragEnd: () => {
          if (wsDragArmTimer.current !== null) { clearTimeout(wsDragArmTimer.current); wsDragArmTimer.current = null }
          const committed = dragDroppedRef.current
          dragDroppedRef.current = false
          const cancelled = dragCancelledRef.current
          dragCancelledRef.current = false
          const live = dragStateRef.current
          endDrag()
          if (committed || cancelled || !live || live.kind !== 'folder' || !live.over) return
          const over = live.over
          if (over.kind === 'folder') {
            if (over.zone === 'before' || over.zone === 'after') commitFolderReorder(live.source, over.target, over.zone)
            else commitFolderMoveInto(live.source, over.target)
          } else if (over.kind === 'workspace' && over.half && over.folderLift && over.workspace) {
            commitFolderLift(live.source, over.workspace, over.half)
          }
        },
        onDragOver: (event) => {
          const zone = rowZone(event)
          const isFolder = dragMatches('folder')
          const isWorkspace = dragMatches('workspace')
          if (isFolder) {
            const source = drag.source
            if (source.id === idPath) { clearOver('folder', idPath); return }
            // Target inside the source: moving there would create a cycle.
            if (isGroupDescendant(idPath, source.id)) { clearOver('folder', idPath); return }
            // Moving a group onto its own ancestor: only the middle band is
            // meaningful (put it at the end of that ancestor).
            if (isGroupDescendant(source.id, idPath) && zone !== 'into') { clearOver('folder', idPath); return }
          } else if (isWorkspace) {
            if (isOwnDescendantScope(diskScopeOf(idPath), drag.source.workspaceId)) { clearOver('folder', idPath); return }
          } else {
            return
          }
          if (zone === null) { clearOver('folder', idPath); return }
          event.preventDefault()
          event.stopPropagation()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
          const nextOver = { kind: 'folder', target: idPath, zone, node }
          setDragOver(nextOver, event)
        },
        onDrop: (event) => {
          if (dragMatches('folder')) {
            const over = drag.over && drag.over.kind === 'folder' && drag.over.target === idPath ? drag.over : null
            const zone = over ? over.zone : 'into'
            event.preventDefault()
            event.stopPropagation()
            dragDroppedRef.current = true
            if (zone === 'before' || zone === 'after') commitFolderReorder(drag.source, idPath, zone)
            else commitFolderMoveInto(drag.source, idPath)
            return
          }
          if (!dragMatches('workspace')) return
          if (isOwnDescendantScope(diskScopeOf(idPath), drag.source.workspaceId)) return
          const overZone = drag.over && drag.over.kind === 'folder' && drag.over.target === idPath && (drag.over.zone === 'before' || drag.over.zone === 'after') ? drag.over.zone : null
          const zone = overZone || rowZone(event) || 'into'
          event.preventDefault()
          event.stopPropagation()
          dragDroppedRef.current = true
          if (zone === 'before' || zone === 'after') commitWorkspaceLift(drag.source, idPath, zone)
          else commitWorkspaceMoveInto(idPath)
        },
      })
      const nextRegistryIdAfter = (workspaceId) => {
        const ids = (items || []).map((w) => w.workspaceId)
        const at = ids.indexOf(workspaceId)
        return at === -1 ? undefined : ids[at + 1]
      }
      // Kept as the workspace-order anchor helper: the registry is one flat
      // list, so the row after X is the same answer in every level.
      const nextWorkspaceAfter = (folderPath, workspaceId) => nextRegistryIdAfter(workspaceId)

      const reorderGroupsOp = (kind, scope, parentId, ids) => (kind === 'session'
        ? { type: 'reorderGroups', kind, workspaceId: scope, parentId: parentId || null, ids }
        : { type: 'reorderGroups', kind, scopeKey: scope, parentId: parentId || null, ids })

      // Move one group under a parent and place it beside a sibling. The
      // server validates containment; this only orders the sibling list.
      const placeGroup = (groupId, parentId, zone, targetId) => {
        const kind = groupKindOf(groupState, groupId)
        const scope = groupScope(groupId)
        if (!kind || scope === null) return Promise.resolve(false)
        const ids = siblingGroupIdsOf(groupState, kind, scope, parentId || null)
          .filter((id) => id !== groupId)
        if (targetId && ids.includes(targetId)) {
          const at = ids.indexOf(targetId)
          ids.splice(zone === 'after' ? at + 1 : at, 0, groupId)
        } else if (zone === 'before') ids.unshift(groupId)
        else ids.push(groupId)
        return commitGroupOps([
          { type: 'moveGroup', groupId, parentId: parentId || null },
          reorderGroupsOp(kind, scope, parentId || null, ids),
        ])
      }

      // A workspace drop: the target row's group is the destination, and the
      // host registry anchor decides where inside that group it lands. No
      // title is touched.
      const commitWorkspaceDrop = (targetWorkspace, half) => {
        const source = drag.source
        endDrag()
        if (!source || source.workspaceId === targetWorkspace.workspaceId) return
        const targetGroup = targetWorkspace.groupId || null
        const anchor = half === 'after'
          ? nextRegistryIdAfter(targetWorkspace.workspaceId)
          : targetWorkspace.workspaceId
        const ops = source.groupId !== targetGroup
          ? [{ type: 'assignWorkspace', workspaceId: source.workspaceId, groupId: targetGroup }]
          : []
        commitGroupOps(ops)
          .then(() => (typeof insertWorkspaceBefore === 'function' ? insertWorkspaceBefore(source.workspaceId, anchor) : undefined))
          .catch(fail)
      }
      // A workspace dropped on a group's edge: join that group's PARENT and
      // anchor beside the target block. The old lift renamed the title path;
      // now the membership assignment is the whole move.
      const commitWorkspaceLift = (source, targetIdPath, zone, anchorWorkspaceId) => {
        endDrag()
        const targetParent = groupParent(targetIdPath)
        let anchor
        if (anchorWorkspaceId) {
          anchor = zone === 'after' ? nextRegistryIdAfter(anchorWorkspaceId) : anchorWorkspaceId
        } else {
          const node = findTreeNode(tree, targetIdPath)
          const members = node ? collectMemberIds(node) : []
          anchor = zone === 'before' ? members[0] : nextRegistryIdAfter(members[members.length - 1])
        }
        if (source.groupId !== targetParent) {
          commitGroupOps([{ type: 'assignWorkspace', workspaceId: source.workspaceId, groupId: targetParent }])
            .then(() => (typeof insertWorkspaceBefore === 'function' ? insertWorkspaceBefore(source.workspaceId, anchor) : undefined))
            .catch(fail)
          return
        }
        if (typeof insertWorkspaceBefore === 'function') insertWorkspaceBefore(source.workspaceId, anchor)
      }
      const commitWorkspaceMoveInto = (folderIdPath) => {
        const source = drag.source
        endDrag()
        if (!source || source.groupId === folderIdPath) return
        commitGroupOps([{ type: 'assignWorkspace', workspaceId: source.workspaceId, groupId: folderIdPath }])
          .then(() => (typeof insertWorkspaceBefore === 'function' ? insertWorkspaceBefore(source.workspaceId) : undefined))
          .catch(fail)
      }
      // Group drag: membership only. A group dropped on another group's edge
      // becomes its sibling; dropped in the middle it becomes its child.
      const commitFolderLift = (source, workspace, zone) => {
        endDrag()
        const targetLevel = workspace.levelKey || ''
        const targetParent = levelParentOf(targetLevel)
        const targetScope = targetLevel && groupRec(targetLevel) ? groupScope(targetLevel) : targetLevel
        if (groupScope(source.id) !== targetScope) { console.warn('[bw] folder lift refused: cross-scope target'); return }
        if (isGroupDescendant(targetParent, source.id)) { console.warn('[bw] folder lift refused: target level inside the source'); return }
        placeGroup(source.id, targetParent, zone === 'after' ? 'after' : 'before', null).catch(fail)
      }
      const commitFolderMoveInto = (source, targetIdPath) => {
        endDrag()
        if (!source || source.id === targetIdPath) return
        if (isGroupDescendant(targetIdPath, source.id)) { console.warn('[bw] folder move refused: target is a descendant'); return }
        placeGroup(source.id, targetIdPath, 'into', null).catch(fail)
      }
      const commitFolderReorder = (source, targetIdPath, zone) => {
        endDrag()
        if (!source || source.id === targetIdPath) return
        const parent = groupParent(targetIdPath)
        if (groupParent(source.id) !== parent) { console.warn('[bw] folder reorder refused: cross-parent target'); return }
        placeGroup(source.id, parent, zone, targetIdPath).catch(fail)
      }

      // Long-press reorder on sidebar capsules shares the tree's exact order
      // sources of truth (never a tab-only local order list):
      // - group tabs -> commitFolderReorder -> placeGroup -> reorderGroups op
      //   on the host group store (same call as dragging a folder row in the tree);
      // - workspace tabs -> insertWorkspaceBefore on the host registry (same call
      //   as dragging a workspace row's edge in the tree).
      // 'all' stays first and 'ungrouped' stays last. Capsule/workspace manual
      // order is independent of the session-only orderBy view preference.
      const commitTabReorder = (sourceId, targetId, zone) => {
        if (!sourceId || !targetId || sourceId === targetId) return
        if (!isSortableTabId(sourceId) || !isSortableTabId(targetId)) return
        if (sourceId.startsWith(workspaceTabPrefix) || targetId.startsWith(workspaceTabPrefix)) {
          if (!sourceId.startsWith(workspaceTabPrefix) || !targetId.startsWith(workspaceTabPrefix)) return
          if (typeof insertWorkspaceBefore !== 'function') return
          const wsSource = sourceId.slice(workspaceTabPrefix.length)
          const wsTarget = targetId.slice(workspaceTabPrefix.length)
          let anchor
          if (zone === 'before') anchor = wsTarget
          else {
            const idx = tabs.findIndex(tab => tab.id === targetId)
            const nextTab = idx >= 0 ? tabs.slice(idx + 1).find(tab => tab.id.startsWith(workspaceTabPrefix)) : null
            anchor = nextTab ? nextTab.id.slice(workspaceTabPrefix.length) : undefined
          }
          Promise.resolve().then(() => insertWorkspaceBefore(wsSource, anchor)).catch(fail)
          return
        }
        commitFolderReorder({ id: sourceId }, targetId, zone === 'after' ? 'after' : 'before')
      }
      const moveFolderToLevelEnd = (source) => {
        const parent = groupParent(source.id)
        return placeGroup(source.id, parent, 'after', null)
      }
      const commitFolderMoveToLevelEnd = (source) => {
        endDrag()
        moveFolderToLevelEnd(source).catch(fail)
      }

      /* ---------------------- session drag & drop --------------------- */

      const sessionRowOf = (workspaceId, sessionId) => {
        const workspace = (items || []).find((w) => w.workspaceId === workspaceId)
        return workspace ? sessionsOf(workspace).find((s) => s.id === sessionId) : null
      }
      const nextSessionIdAfter = (workspaceId, sessionId) => {
        const row = sessionRowOf(workspaceId, sessionId)
        if (!row) return undefined
        const workspace = (items || []).find((w) => w.workspaceId === workspaceId)
        const flat = sessionsOf(workspace)
        const at = flat.findIndex((s) => s.id === sessionId)
        return at === -1 ? undefined : (flat[at + 1] ? flat[at + 1].id : undefined)
      }
      const commitSessionDrop = (workspaceId, targetSessionId, half) => {
        const source = drag.source
        endDrag()
        if (!canReorderSessions || !source || source.sessionId === targetSessionId) return
        const target = sessionRowOf(workspaceId, targetSessionId)
        if (!target) return
        // Membership comes from the group document, not from the flat row:
        // sessionsOf() is host order and deliberately carries no groupId, so
        // reading target.groupId here sent every nested-group drop to the
        // root (issue #46: the blue insertion line was ignored and the row
        // jumped one level up).
        const targetGroup = sessionDragGroupIdOf(groups, sessionSlash, targetSessionId) || null
        const sourceGroup = sessionDragGroupIdOf(groups, sessionSlash, source.sessionId) || null
        // Pure reorder inside a group stays a reorder; a cross-group drop is
        // a membership change. Pinned rows only reorder among pinned rows.
        if (sourceGroup === targetGroup) {
          const sourceRow = sessionRowOf(workspaceId, source.sessionId)
          if (sourceRow && !!sourceRow.pinned !== !!target.pinned) return
        }
        const anchor = half === 'after' ? nextSessionIdAfter(workspaceId, targetSessionId) : targetSessionId
        const ops = sourceGroup !== targetGroup
          ? [{ type: 'assignSession', sessionId: source.sessionId, workspaceId, groupId: targetGroup }]
          : []
        commitGroupOps(ops)
          .then(() => {
            if (typeof insertSessionBefore === 'function') return insertSessionBefore(workspaceId, source.sessionId, anchor)
            if (actions && typeof actions.setSessionOrder === 'function') {
              const workspace = (items || []).find((w) => w.workspaceId === workspaceId)
              return actions.setSessionOrder(workspaceId, reorderIds(sessionsOf(workspace).map((s) => s.id), source.sessionId, anchor))
            }
            return undefined
          })
          .catch(fail)
      }
      const commitSessionMoveOut = (workspaceId) => {
        const source = drag.source
        endDrag()
        if (!source || source.workspaceId !== workspaceId) return
        commitGroupOps([{ type: 'assignSession', sessionId: source.sessionId, workspaceId, groupId: null }])
          .then(() => (typeof insertSessionBefore === 'function' ? insertSessionBefore(workspaceId, source.sessionId) : undefined))
          .catch(fail)
      }
      const commitSgroupPlace = (source, parentId, anchorId, zone) => {
        if (!source || !source.id) return
        const parent = parentId || null
        if (isGroupDescendant(parent, source.id)) return
        endDrag()
        placeGroup(source.id, parent, zone === 'after' ? 'after' : 'before', anchorId || null).catch(fail)
      }
      const commitSessionMoveInto = (workspaceId, groupId) => {
        const source = drag.source
        endDrag()
        if (!source) return
        const batchIds = Array.isArray(source.batchIds) && source.batchIds.length > 1 ? source.batchIds : null
        const ops = (batchIds || [source.sessionId]).map((sessionId) => ({ type: 'assignSession', sessionId, workspaceId, groupId }))
        commitGroupOps(ops)
          .then(() => { if (batchIds) setSelection(null) })
          .catch(fail)
      }
      const sessionDragEvents = (session, workspaceId) => ({
        draggable: !searching,
        onDragStart: (event) => {
          if (searching) return
          event.stopPropagation()
          try {
            // The shipped shell accepts this MIME for cross-panel session
            // drops; text/plain is only the internal reorder payload, so a
            // non-reorderable view offers copy alone.
            event.dataTransfer.effectAllowed = canReorderSessions ? 'copyMove' : 'copy'
            event.dataTransfer.setData('application/x-dsh-session', session.id)
            if (canReorderSessions) event.dataTransfer.setData('text/plain', session.id)
          } catch { }
          const batchIds = isSelected(workspaceId, session.id) ? liveSelectionIdsOf() : []
          beginDrag({
            kind: 'session',
            source: {
              sessionId: session.id,
              workspaceId,
              groupId: session.groupId || null,
              title: session.title,
              leaf: session.leaf || session.title,
              batchIds,
            },
            over: null,
          })
        },
        onDragEnd: () => endDrag(),
        onDragOver: (event) => {
          if (!dragMatches('session') || !canReorderSessions || drag.source.workspaceId !== workspaceId) return
          // Recency ordering owns the order inside one container: hovering a
          // session row of the source's own group has nothing to reorder, so
          // accept nothing (cross-group membership drops stay available).
          if (orderBy === 'updated') {
            const sourceGroup = sessionDragGroupIdOf(groups, sessionSlash, drag.source.sessionId) || null
            const targetGroup = sessionDragGroupIdOf(groups, sessionSlash, session.id) || null
            if (sourceGroup === targetGroup) {
              event.stopPropagation()
              clearDragOver()
              return
            }
          }
          event.preventDefault()
          event.stopPropagation()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
          const half = rowHalf(event)
          setDragOver({ kind: 'session', target: session.id, half }, event)
        },
        onDrop: (event) => {
          if (!dragMatches('session') || !canReorderSessions || drag.source.workspaceId !== workspaceId) return
          event.preventDefault()
          event.stopPropagation()
          const half = drag.over && drag.over.kind === 'session' && drag.over.target === session.id ? drag.over.half : rowHalf(event)
          commitSessionDrop(workspaceId, session.id, half)
        },
      })

      const sgroupDropEvents = (workspaceId, path) => ({
        draggable: !searching,
        onDragStart: (event) => {
          if (searching) return
          event.stopPropagation()
          try {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', path)
          } catch { /* drag payload is best-effort */ }
          if (wsDragArmTimer.current !== null) clearTimeout(wsDragArmTimer.current)
          wsDragArmTimer.current = setTimeout(() => {
            wsDragArmTimer.current = null
            beginDrag({ kind: 'sgroup', source: { workspaceId, id: path, path, name: groupNameOf(path) }, over: null })
          }, 0)
        },
        onDragEnd: () => {
          if (wsDragArmTimer.current !== null) { clearTimeout(wsDragArmTimer.current); wsDragArmTimer.current = null }
          const committed = dragDroppedRef.current
          dragDroppedRef.current = false
          const cancelled = dragCancelledRef.current
          dragCancelledRef.current = false
          const live = dragStateRef.current
          endDrag()
          if (committed || cancelled || !live || live.kind !== 'sgroup' || !live.over) return
          const over = live.over
          if (over.kind === 'ws-root' && over.target === workspaceId) {
            commitSgroupPlace(live.source, null, null, 'after')
            return
          }
          if (over.kind !== 'sgroup' || over.workspaceId !== workspaceId) return
          if (over.zone === 'before' || over.zone === 'after') {
            commitSgroupPlace(live.source, groupParent(over.target), over.target, over.zone)
          } else {
            commitSgroupPlace(live.source, over.target, null, 'into')
          }
        },
        onDragOver: (event) => {
          const zone = rowZone(event)
          if (dragMatches('session')) {
            if (!sessionSlash || drag.source.workspaceId !== workspaceId || zone === null) return
            event.preventDefault()
            event.stopPropagation()
            try { event.dataTransfer.dropEffect = 'move' } catch { }
            setDragOver({ kind: 'sgroup', workspaceId, target: path, zone: 'into' }, event)
            return
          }
          if (!dragMatches('sgroup') || drag.source.workspaceId !== workspaceId || zone === null) return
          const source = drag.source
          const parentPath = zone === 'into' ? path : groupParent(path)
          if (parentPath === source.id || isGroupDescendant(parentPath, source.id)) {
            clearOver('sgroup', path)
            return
          }
          event.preventDefault()
          event.stopPropagation()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
          setDragOver({ kind: 'sgroup', workspaceId, target: path, zone, parentPath, anchorId: zone === 'into' ? null : path }, event)
        },
        onDrop: (event) => {
          const over = drag === null ? null : drag.over
          const armed = over !== null && over.kind === 'sgroup' && over.target === path ? over : null
          const zone = armed && armed.zone ? armed.zone : rowZone(event)
          if (dragMatches('session')) {
            if (!sessionSlash || drag.source.workspaceId !== workspaceId || zone === null) return
            event.preventDefault()
            event.stopPropagation()
            dragDroppedRef.current = true
            commitSessionMoveInto(workspaceId, path)
            return
          }
          if (!dragMatches('sgroup') || drag.source.workspaceId !== workspaceId || zone === null) return
          const source = drag.source
          const parentPath = zone === 'into' ? path : groupParent(path)
          if (parentPath === source.id || isGroupDescendant(parentPath, source.id)) return
          event.preventDefault()
          event.stopPropagation()
          dragDroppedRef.current = true
          if (zone === 'into') commitSgroupPlace(source, path, null, 'into')
          else commitSgroupPlace(source, groupParent(path), path, zone)
        },
      })

      /* ---------------------- group drop target ----------------------- */
      const tabDropProps = (id, name) => ({
        'data-bw-drop-key': 'tab:' + id,
        onDragOver: event => {
          if (!dragMatches('workspace') || !tabMoveOf(tree, drag.source, id)) return
          event.preventDefault()
          event.stopPropagation()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
          setDragOver({ kind: 'tab', target: id }, event)
        },
        onDragLeave: event => {
          if (!event.currentTarget.contains(event.relatedTarget)) clearOver('tab', id)
        },
        onDrop: event => {
          if (!dragMatches('workspace') || dragCancelledRef.current) return
          const op = tabMoveOf(tree, drag.source, id)
          if (!op) return
          event.preventDefault()
          event.stopPropagation()
          dragDroppedRef.current = true
          endDrag()
          commitGroupOps([op]).then(ok => {
            if (!ok) { setErrorText(t('group.saveFailed')); return }
            setCopyNotice(prev => ({ seq: (prev?.seq || 0) + 1, ok: true, text: t('tabs.moved', { name }) }))
          }).catch(fail)
        },
      })

      const groupDropEvents = {
        onDragOver: (event) => {
          if (drag === null) return
          // Only a layer that is ON accepts a drop; the slot never lights up
          // for a row whose name layer is off (see the header render guard).
          if (drag.kind === 'workspace' && !workspaceSlash) return
          if (drag.kind === 'session' && !sessionSlash) return
          // A session group can also be reparented here.
          if (drag.kind === 'sgroup' && !sessionSlash) return
          event.preventDefault()
          event.stopPropagation()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
          setDragOver({ kind: 'newgroup' }, event)
        },
        onDrop: (event) => {
          if (drag === null) return
          if ((drag.kind === 'workspace' && !workspaceSlash) || ((drag.kind === 'session' || drag.kind === 'sgroup') && !sessionSlash)) {
            endDrag()
            return
          }
          event.preventDefault()
          event.stopPropagation()
          const source = drag.source
          if (!source) { endDrag(); return }
          // A row dragged out of an open selection files the WHOLE bag, so
          // the dialog is asked about the batch, not the one row under the
          // cursor (v0.44.0, issue #29).
          const batchIds = drag.kind === 'session' && Array.isArray(source.batchIds) && source.batchIds.length > 1 ? source.batchIds : null
          const target = batchIds
            ? { kind: 'batch', ids: batchIds, workspaceId: source.workspaceId }
            : drag.kind === 'session'
            ? { kind: 'session', id: source.sessionId, title: source.title || source.leaf, workspaceId: source.workspaceId }
            : drag.kind === 'sgroup'
              ? { kind: 'sgroup', groupId: source.path, workspaceId: source.workspaceId }
              : { kind: 'workspace', id: source.workspaceId }
          setDialog({ kind: 'group-move', target })
          endDrag()
        },
      }

      /* --------------------------- actions --------------------------- */

      const submitWorkspaceRename = (workspace, nextTitle) => {
        const title = String(nextTitle || '').trim()
        if (title === '' || title === workspace.title) { settleWorkspaceRequest(); setDialog(null); return }
        Promise.resolve()
          .then(() => renameWorkspace(workspace.workspaceId, title))
          .then(() => { settleWorkspaceRequest(); setDialog(null) })
          .catch(fail)
      }

      const submitWorkspaceDelete = (workspace) => {
        Promise.resolve()
          .then(() => deleteWorkspace(workspace.workspaceId))
          .then(() => { settleWorkspaceRequest(); setDialog(null) })
          .catch(fail)
      }

      const submitSessionRename = (session, nextTitle) => {
        const title = String(nextTitle || '').trim()
        if (title === '' || title === session.title) { setDialog(null); return }
        Promise.resolve()
          .then(() => renameByUser(session.id, title))
          .then(() => setDialog(null))
          .catch(fail)
      }

      /**
       * Rename ONE explicit group record. The name is a label: a "/" inside it
       * is ordinary text and never splits into children (v0.47.0).
       */
      const submitGroupRename = (groupId, rawName) => {
        const name = String(rawName || '').trim()
        if (name === '') { setErrorText(t('folder.error.empty')); return }
        const rec = groupRecordOf(getGroupState(), groupId)
        if (!rec) { setDialog(null); return }
        if (name === rec.name) { setDialog(null); return }
        Promise.resolve()
          .then(() => commitGroupOps([{ type: 'renameGroup', groupId, name }]))
          .then((ok) => { if (ok) setDialog(null); else setErrorText(t('group.saveFailed')) })
          .catch(fail)
      }

      const findTreeNode = (node, path) => {
        if (path !== '' && node.path === path) return node
        for (const folder of node.folders) {
          const hit = findTreeNode(folder, path)
          if (hit) return hit
        }
        for (const w of node.workspaces || []) {
          if (w.sub) {
            const hit = findTreeNode(w.sub, path)
            if (hit) return hit
          }
        }
        return null
      }

      /* ---------------------------- rows ----------------------------- */

      const renderSessionTree = (workspace, depth) => {
        // Folder semantics: a closed workspace shows no sessions at all (the
        // row keeps its count badge); an open one shows the full session tree.
        if (!searching && !sessionsOpenOf(workspace.workspaceId)) return []
        const full = visibleSessionsOf(workspace)
        if (full.length === 0 && (filtering || sessionGroupsOf(getGroupState(), workspace.workspaceId).length === 0)) return []
        const id = workspace.workspaceId
        let extra = limitLifted[id] ?? 0
        if (sessionLimit === 'dsh' && !filtering && !searching && extra !== Infinity) {
          const mark = sessionWatermark(full, currentId, searchReveal)
          if (mark > Math.max(extra, SESSION_PREVIEW_STEP)) raisedMarks[id] = mark
          extra = Math.max(mark, extra)
        }
        const limited = limitSessionsForRender(full, sessionLimit, searching || filtering || extra === Infinity, currentId, extra, countActive)
        const showLess = !searching && !filtering && extra > 0 && limited.hidden === 0
          && limitSessionsForRender(full, sessionLimit, false, currentId, 0, countActive).hidden > 0
        const fullTree = buildSessionTree(full, sessionSlash, sessFolders, id, sessionGroupOrderMap)
        const limitedTree = buildSessionTree(limited.rows, sessionSlash, sessFolders, id, sessionGroupOrderMap)
        const out = renderSessionNode(hideFilteredSessionGroups(limitedTree, fullTree, getGroupState(), id, groupMemberIds.get(id)), id, depth)
        if (limited.hidden > 0 || showLess) {
          out.push(E('button', {
            key: 'lim-' + id,
            type: 'button',
            className: 'bw-row bw-overflow-row',
            style: { paddingLeft: 8 + depth * 12 },
            'aria-expanded': showLess,
            onClick: () => setLimitLifted((current) => {
              if (showLess) {
                const next = { ...current }
                delete next[id]
                return next
              }
              return {
                ...current,
                [id]: searching || limited.hidden <= SESSION_PREVIEW_STEP ? Infinity : (sessionLimit === 'dsh' ? extra : (current[id] ?? 0)) + SESSION_PREVIEW_STEP,
              }
            }),
          }, showLess ? t('sessions.collapse') : t('sessions.expand', { n: limited.hidden })))
        }
        return out
      }
      const renderSessionNode = (view, workspaceId, depth) => {
        const out = []
        for (const group of view.groups) {
          if (filtering && !countSessionTree(group)) continue
          const key = workspaceId + '|' + group.path
          const open = searching || sessionGroupOpen(key)
          const groupDepth = depth + 1
          out.push(E(SessionGroupRow, {
            key: 'sg-' + key,
            name: group.name,
            depth: groupDepth,
            expanded: open,
            pulse: (statusPulse && !open) ? nodePulseOf(group) : null,
            count: countSessionTree(group),
            onToggle: () => { if (!searching && !filtering) actions.setSessionGroupExpanded(key, !open) },
            onContextMenu: (e) => openCtx('sgroup', { workspaceId, path: group.path, name: group.name }, e),
            dragEvents: sgroupDropEvents(workspaceId, group.path),
            custStyle: rowStyleOf('group:' + group.id),
            t,
          }))
          if (open) out.push(...renderSessionNode(group, workspaceId, groupDepth))
        }
        for (const s of view.sessions) out.push(renderSessionRow(s, depth, workspaceId))
        return out
      }

      /**
       * `selectScopeId` (v0.44.0, issue #29) is where a batch selection is
       * allowed to answer, and it is deliberately NOT the same value as
       * `workspaceId`: the latter is the DRAG scope (the flat view passes
       * none, so its rows are not reorder sources), while a session picked in
       * the flat view still needs its checkbox and its hit target — without
       * this split, picking a row in the flat list would open the batch bar
       * while the row itself showed no mark.
       */
      const renderSessionRow = (session, depth, workspaceId, selectScopeId) => {
        const scope = selectScopeId === undefined ? workspaceId : selectScopeId
        return E(SessionRow, {
          key: 'session:' + session.id,
          node: session,
          excerpt: (searching && contentHitMap.has(session.id)) ? renderSearchExcerpt(contentHitMap.get(session.id)) : null,
          depth,
          reserveLeading: workspaceId !== undefined,
          current: !!highlightId && highlightId === session.id,
          now,
          onOpen: (id) => {
            if (searching) {
              if (sessionLimit === 'dsh') setSearchReveal(id)
              closeSearch()
            }
            open(id)
          },
          onContextMenu: (e) => openCtx('session', session, e),
          dragEvents: workspaceId && !session.archived ? sessionDragEvents(session, workspaceId) : undefined,
          dragActive: drag !== null,
          custStyle: rowStyleOf('session:' + session.id),
          sessionActions,
          leadingSeats,
          useContextMenu,
          useContextMenuOpener,
          useContextMenuTarget,
          renderFactorySlot,
          breathing: statusPulse,
          sessionCornerLamp: sessionCornerLampEnabled,
          showRowMenuButton: prefsMap.showRowMenuButton === true,
          // Batch selection wiring (v0.44.0, issue #29): a selection is scoped
          // to ONE workspace, so only rows of that workspace answer to it.
          selecting: scope != null && selection !== null && selection.workspaceId === scope,
          selected: scope != null && isSelected(scope, session.id),
          onSelectToggle: scope == null ? undefined : (id) => toggleSelected(scope, id),
          t,
        })
      }

      /**
       * rc.2 archived-only rule (official tree.ts groupByWorkspace): that view
       * lists archives, not the Workspace inventory, so a Workspace whose
       * visible Sessions are empty contributes no row at all — and a name group
       * left without one is dropped with it (the shipped browser re-parents a
       * surviving descendant onto the nearest rendered ancestor; our groups are
       * derived from the members, so an emptied one simply disappears).
       * `visibleSessionsOf` applies the SAME archive and age rules the rows
       * render with, so the row can never disagree with the list below it.
       */
      const archivedOnly = archivedFilter === 'only'
      const workspaceVisible = (workspace) => {
        if (!workspace) return false
        if (filtering) return filteredRows.has(workspace.workspaceId)
        if (effectiveArchivedFilterOf(workspace) !== 'only') return true
        if (Array.isArray(workspace.sessionIds) && visibleSessionsOf(workspace).length > 0) return true
        // Keep an EMPTY workspace that carries its own "only archived"
        // override: its row is the sole surface holding the menu that can
        // switch it back to "follow global". Hiding it would trap the user
        // in an empty view with no visible way out (the global empty-state
        // action edits the global filter, not this workspace's override).
        return workspaceArchivedFilterOf(workspace.workspaceId) === 'only'
      }
      const countVisibleAt = (level) => {
        let total = 0
        for (const folder of level.folders) {
          total += folder.kind === 'ws'
            ? (workspaceVisible(folder.workspace) ? 1 : 0)
            : countVisibleAt(folder)
        }
        for (const entry of level.workspaces) {
          if (workspaceVisible(entry)) total += 1
          if (entry.sub) total += countVisibleAt(entry.sub)
        }
        return total
      }

      // Match the native workspace tree: closing a branch clears its
      // temporary quota overrides without closing individual children.
      const clearBranchSessionLimits = (workspace) => {
        const ids = new Set()
        function visitWorkspace(entry) {
          if (ids.has(entry.workspaceId)) return
          ids.add(entry.workspaceId)
          visitLevel(entry.sub)
        }
        function visitLevel(level) {
          for (const item of levelSeqOf(level)) {
            if (item.kind === 'ws') visitWorkspace(item.entry)
            else if (item.node.kind === 'ws') visitWorkspace(item.node.workspace)
            else visitLevel(item.node)
          }
        }
        visitWorkspace(workspace)
        setLimitLifted((current) => {
          if (![...ids].some(id => current[id])) return current
          const next = { ...current }
          for (const id of ids) delete next[id]
          return next
        })
      }

      const renderWorkspaceEntry = (entry, depth, pulse) => {
        const { workspace } = entry
        if (!workspaceVisible(workspace)) return []
        const count = countSessionTree(buildSessionTree(visibleSessionsOf(workspace), sessionSlash, sessFolders, workspace.workspaceId, sessionGroupOrderMap))
        const rows = [E(WorkspaceRow, {
          // Official row-key contract (Rows.tsx workspace row): third-party
          // decorators such as dsh-tag match [data-row-key="workspace:<id>"]
          // [class*="_title"]. AnimatedRows keys its DOM positions by this same
          // value, so the React key and data-row-key must stay identical.
          key: 'workspace:' + workspace.workspaceId,
          workspace,
          depth,
          count,
          sessionsOpen: searching ? true : sessionsOpenOf(workspace.workspaceId),
          currentInside: wsHasCurrent(workspace),
          onToggle: () => {
            if (searching || filtering) return
            const open = sessionsOpenOf(workspace.workspaceId)
            if (open) clearBranchSessionLimits(workspace)
            actions.setSessionsExpanded(workspace.workspaceId, !open)
          },
          // Starting a session force-expands the workspace row: the user must
          // SEE the new session appear, even if the row was collapsed.
          onStart: () => { actions.setSessionsExpanded(workspace.workspaceId, true); startSession(workspace.workspaceId) },
          onContextMenu: (e) => openCtx('workspace', workspace, e),
          // The in-row ellipsis is optional; the ctx surface stays the
          // right-click path. While the menu is open the row still pins
          // (hover fill + visible actions), matching the official menuOpen
          // state — the shared popup reports its captured target through
          // contextMenus.active, while the local ctx covers folder/sgroup rows.
          menuOpen: !!(
            (ctx && ctx.kind === 'workspace' && ctx.payload && ctx.payload.workspaceId === workspace.workspaceId)
            || (activeContextMenu && activeContextMenu.kind === 'workspace'
              && activeContextMenu.value && activeContextMenu.value.workspaceId === workspace.workspaceId)
          ),
          hoverBody: workspaceHoverBody,
          useContextMenu,
          useContextMenuOpener,
          useContextMenuTarget,
          renderFactorySlot,
          showRowMenuButton: prefsMap.showRowMenuButton === true,
          dragEvents: workspaceDragEvents(workspace),
          custStyle: rowStyleOf('workspace:' + workspace.workspaceId),
          iconMode: (styleEntry('workspace:' + workspace.workspaceId) || {}).icon || 'solid',
          iconColor: treeIconColorOf('workspace:' + workspace.workspaceId),
          newSessionLabel: shortcutLabel(t('session.new'), 'session.new'),
          newSessionAria: shortcutAria('session.new'),
          newSessionKeys: shortcutRowOf('session.new')?.keys,
          pulse,
          t,
          ot: officialT,
        })]
        // Filtering opens matching paths without changing saved expansion.
        const nestedRows = workspace.sub && sessionsOpenOf(workspace.workspaceId)
          ? renderLevelRows(workspace.sub, depth + 1)
          : []
        // Sessions sit in their workspace's folder column; session groups add
        // one level and their sessions keep a title cell under the header.
        const sessionRows = renderSessionTree(workspace, depth)
        if (sessionPosition === 'after') {
          rows.push(...nestedRows)
          rows.push(...sessionRows)
        } else {
          rows.push(...sessionRows)
          rows.push(...nestedRows)
        }
        return rows
      }

      // Official folderActive semantics (Rows.tsx ProjectRow): a folder or
      // workspace whose SUBTREE holds the current session tints its folder
      // glyph blue, regardless of expansion. The plugin tree is path-folded,
      // so ancestor folders match by disk-path prefix, and disk-nested
      // workspace chains are walked through the sub levels.
      const pathHoldsCurrent = (ancestor, child) => !!ancestor && !!child
        && (child === ancestor || child.startsWith(ancestor.endsWith('/') ? ancestor : ancestor + '/'))
      const subHasCurrent = (level) => {
        if (!level || !highlightId) return false
        for (const w of level.workspaces || []) if (wsHasCurrent(w)) return true
        for (const f of level.folders || []) {
          if (f.kind === 'ws') { if (wsHasCurrent(f.workspace)) return true } else if (subHasCurrent(f)) return true
        }
        return false
      }
      const wsHasCurrent = (w) => !!highlightId && !!w
        && ((w.sessionIds || []).includes(highlightId) || subHasCurrent(w.sub))
      // Name groups (slash view) have no disk path to prefix-match; the
      // folder glyph lights up whenever its SUBTREE holds the current
      // session — the official ProjectRow rule, applied tree-wide.
      const nodeHoldsCurrent = (level) => {
        if (!level || !highlightId) return false
        for (const item of levelSeqOf(level)) {
          if (item.kind === 'ws') { if (wsHasCurrent(item.entry)) return true }
          else if (nodeHoldsCurrent(item.node)) return true
        }
        return false
      }
      const currentWsPath = highlightId
        ? ((items || []).find((w) => (w.sessionIds || []).includes(highlightId)) || {}).path
        : undefined
      const renderLevelRows = (level, depth) => {
        const rows = []
        for (const item of levelSeqOf(level)) {
          rows.push(...(item.kind === 'ws'
            ? renderWorkspaceEntry({ workspace: item.entry }, depth, wsPulseOf(item.entry))
            : renderPlainFolder(item.node, depth)))
        }
        return rows
      }

      const renderPlainFolder = (node, depth) => {
        if (node.kind === 'ws') return renderWorkspaceEntry({ workspace: node.workspace }, depth, wsPulseOf(node.workspace))
        // Archived-only view: a group whose Workspaces all lost their archived
        // Sessions is as empty as they are (see countVisibleAt).
        if ((archivedOnly || filtering) && countVisibleAt(node) === 0) return []
        // idPath disambiguates same-named name groups living in different
        // disk levels; path stays the semantic key (rename prefix logic).
        const idPath = node.idPath || node.path
        const expanded = searching || folderExpanded(idPath)
        const rows = [E(FolderRow, {
          key: 'f-' + idPath,
          node,
          depth,
          expanded,
          onToggle: () => { if (!searching && !filtering) actions.setExpanded(idPath, !expanded) },
          onContextMenu: (e) => openCtx('folder', { path: node.path, name: node.name, idPath, scope: node.scope }, e),
          dragEvents: folderDropEvents(idPath, node.path, node),
          custStyle: rowStyleOf('group:' + idPath),
          iconMode: (styleEntry('group:' + idPath) || {}).icon || 'solid',
          iconColor: treeIconColorOf('group:' + idPath),
          pulse: expanded ? null : folderPulseOf(node),
          active: pathHoldsCurrent(currentWsPath, node.path) || nodeHoldsCurrent(node),
          t,
        })]
        if (expanded) {
          for (const item of levelSeqOf(node)) {
            rows.push(...(item.kind === 'ws'
              ? renderWorkspaceEntry({ workspace: item.entry }, depth + 1, wsPulseOf(item.entry))
              : renderPlainFolder(item.node, depth + 1)))
          }
        }
        return rows
      }

      // Single flat list (v0.13 groupBy:'flat', official FlatList semantics):
      // every visible session — each workspace's rows plus the ungrouped
      // account — as one depth-0 list. Rows keep their FULL title (no leaf
      // split, no levels), and render through the workspaceId-less path,
      // which carries no drag anchors by construction.
      const renderFlatRows = (scope, loose) => {
        const rows = []
        for (const workspace of items || []) {
          if (!scope.ids || scope.ids.has(workspace.workspaceId)) rows.push(...visibleSessionsOf(workspace))
        }
        rows.push(...loose)
        const visible = rows
        const ordered = orderBy === 'updated' ? orderSessionsByRecency(visible, currentId) : visible
        // A flat row has no reorder scope, but a batch pick still belongs to
        // the workspace that OWNS the session — the checkbox and the hit target
        // must not disappear just because the tree is one list (v0.44.0, issue
        // #29). One pass builds the owner index, so the cost stays linear in
        // the session count instead of per rendered row.
        const ownerIndex = new Map()
        for (const workspace of items || []) {
          for (const id of workspace.sessionIds || []) if (!ownerIndex.has(id)) ownerIndex.set(id, workspace.workspaceId)
        }
        return ordered.map((s) => renderSessionRow({ ...s, leaf: s.title }, 0, undefined, ownerIndex.get(s.id)))
      }
      const renderUngroupedBlock = () => {
        const rows = []
        const visible = visibleLoose
        if (visible.length > 0) {
          // Issue #6: the Ungrouped bucket folds like every other group row
          // (chevron + live count); search keeps it expanded.
          const open = searching || filtering || ungroupedOpen
          rows.push(E('div', {
            key: 'ungrouped-label',
            className: 'bw-row bw-sgroup-row',
            style: { '--bw-indent': '0px' },
            onClick: () => { if (!searching && !filtering && actions && typeof actions.setUngroupedOpen === 'function') actions.setUngroupedOpen(!open) },
            role: 'treeitem',
            'aria-expanded': open,
          },
            E('span', { className: cls('bw-chevron', open && 'bw-chevron-open') }, E('span', { className: 'bw-arrow' }, icon('IconTriangleRightFill14', 14))),
            E('span', { className: 'bw-row-label' }, t('group.ungrouped')),
            E('span', { className: 'bw-row-count' }, String(visible.length)),
          ))
          // Ungrouped rows have NO workspace at all, and a session group is a
          // prefix of a title inside a workspace tree — so there is nothing
          // here to file them into, and they stay out of the batch gesture
          // (renderSessionRow is called without a selection scope).
          if (open) for (const s of visible) rows.push(renderSessionRow(s, 0))
        }
        return rows
      }
      let bodyRows = []
      if (groupBy === 'flat') {
        bodyRows.push(...renderFlatRows(scoped, visibleLoose))
      } else if (groupBy === 'workspace' && workspaceGroupMode === 'disk') {
        const flatWorkspaces = items || []
        for (const workspace of flatWorkspaces) {
          if (scoped.ids && !scoped.ids.has(workspace.workspaceId)) continue
          bodyRows.push(...renderWorkspaceEntry({ workspace: flatWorkspaceEntry(workspace) }, 0, wsPulseOf(workspace)))
        }
        bodyRows.push(...renderUngroupedBlock())
      } else {
        bodyRows.push(...renderLevelRows(scoped.level, 0), ...renderUngroupedBlock())
      }
      if (searching && contentSearchFn !== null) {
        if (remoteSearch.status === 'loading') {
          bodyRows.push(E('div', { key: 'bw-search-note', className: 'bw-search-note', role: 'status' }, t('search.contentSearching')))
        } else if (remoteSearch.status === 'ready' && !remoteSearch.complete) {
          bodyRows.push(E('div', { key: 'bw-search-note', className: 'bw-search-note', role: 'status' }, t('search.contentIndexing')))
        } else if (remoteSearch.status === 'error') {
          bodyRows.push(E('div', { key: 'bw-search-note', className: 'bw-search-note', role: 'status' }, t('search.contentError')))
        }
        if (remoteSearch.status !== 'loading' && (contentOverflow || remoteSearch.hasMore)) {
          bodyRows.push(E('button', {
            key: 'bw-search-more',
            type: 'button',
            className: 'bw-row bw-overflow-row',
            onClick: showMoreSearchResults,
          }, t('search.showMoreContent')))
        }
      }
      if (Object.keys(raisedMarks).length) setLimitLifted(current => ({ ...current, ...raisedMarks }))
      if (searchReveal) setSearchReveal(null)
      const isEmpty = bodyRows.length === 0
      if (isEmpty && (activeStatus !== 'all' || scoped.ids)) {
        const widen = searching && scoped.ids
        bodyRows = [E('div', { key: 'empty', className: 'bw-empty' },
          E('div', null, searching ? t('empty.search') : t('tabs.empty')),
          E('button', { type: 'button', className: 'bw-empty-action',
            onClick: widen ? () => { clearSelection(); setWorkspaceTab('all') } : resetFilters,
          }, widen ? t('search.all') : t('tabs.reset')),
        )]
      } else if (isEmpty) {
        bodyRows = archivedOnly && !searching
          ? [E('div', { key: 'empty', className: 'bw-empty' },
              E('div', null, shippedText('empty.noneArchived', t('empty.noneArchived'))),
              E('button', {
                type: 'button',
                className: 'bw-empty-action',
                onClick: () => { if (actions && typeof actions.setArchivedFilter === 'function') actions.setArchivedFilter('default') },
              }, shippedText('empty.viewOthers', t('empty.viewOthers'))),
            )]
          : [E('div', { key: 'empty', className: 'bw-empty' }, searching ? t('empty.search') : (phase === 'pending' ? '…' : t('empty')))]
      }
      // Keyed-row handoff for AnimatedRows: every body row carries a stable
      // data-row-key (the element's React key when present, array index
      // otherwise) and the key list feeds the component's sameRows guard.
      bodyRows = bodyRows.filter((el) => el !== null && el !== false && el !== undefined)
      const bodyRowKeys = []
      bodyRows = bodyRows.map((el, index) => {
        if (!el || typeof el !== 'object') return el
        const rowKey = el.key != null ? String(el.key) : 'row-' + index
        bodyRowKeys.push(rowKey)
        return React.cloneElement(el, typeof el.type === 'string' ? { 'data-row-key': rowKey } : { dataRowKey: rowKey })
      })

      /* ------------------------- context menu ------------------------ */

      // Context-menu entries mirror the OFFICIAL row menus item-for-item
      // (ui-workspace Rows.tsx workspaceMenuItems / sessionMenuItems): same
      // ids, same icons, same danger semantics, and — through the official
      // 'workspace' dictionary — the same copy, so upstream rewording lands
      // here without a plugin release. What the official menus cannot
      // provide is the bw-only surface: name-group / session-group rename
      // and Customize appearance, appended after a separator.
      const ot = typeof officialT === 'function' ? officialT : null
      // Shared session-menu builder + dispatcher: the right-click menu AND
      // the row's own "..." menu render the SAME entry list (official
      // mirror + bw extensions + trailing customize) and dispatch through
      // the SAME handler, so the two surfaces cannot drift. menuEntries
      // feeds it the ctx payload; sessionActions feeds it the row node.
      const sessionMenuEntriesFor = (payload) => {
        // Session ids are unique, so membership alone answers "is this row in
        // the open bag" — no workspace scope needed here.
        const sessionSelected = !!payload && selection !== null && selection.ids.indexOf(payload.id) !== -1
        const customizeEntry = { id: 'customize', label: t('custom.title'), icon: icon('IconPersonalizationOutline16', 16) }
        const groupItem = { id: 'move-group', label: t('menu.moveToGroup'), icon: icon('IconFolderOpenOutline16', 16) }
        const ungroupItem = { id: 'move-out', label: t('menu.moveOutGroup'), icon: icon('IconRightUpOutline16', 16) }
        const sgroupItems = sessionSlash ? [groupItem] : []
        const sessionUngroupItems = sessionSlash && payload && (payload.groupId || sessionGroupIdOf(getGroupState(), payload.id)) ? [ungroupItem] : []
        // Batch selection entry (v0.44.0, issue #29): a plain session row can
        // start a selection; rows already in the bag offer to leave it. It
        // sits with the other plugin entries, below the official separator.
        const selectItem = {
          id: sessionSelected ? 'deselect' : 'select',
          label: sessionSelected ? t('batch.deselect') : t('batch.select'),
          icon: icon(sessionSelected ? 'IconCloseOutline16' : 'IconCheckOutlineRegular', 16),
        }
        const official = (key, fallback) => {
          const value = typeof ot === 'function' ? ot(key) : null
          return typeof value === 'string' && value !== '' && value !== key ? value : fallback
        }
        const archived = !!(payload.archived || (archivedSet && archivedSet.has(payload.id)))
        const pinned = !!(payload.pinned || (pinnedSet && pinnedSet.has(payload.id)))
        // Official 0.1.7 mirror (Rows.tsx session menu + the shipped slot
        // entries): pin, rename, fork, archive — same order, same icons,
        // same archived-state behavior (pin hides; archive becomes
        // unarchive). Copy Session ID (order 450) rides the official
        // dictionary, so upstream rewording AND future item additions land
        // without a plugin release; every verb is gated on its service
        // method so a host without it never offers what it cannot do.
        return [
          ...(pinAvailable && !archived ? [{
            id: pinned ? 'unpin' : 'pin',
            label: official(pinned ? 'menu.unpinSession' : 'menu.pinSession', t('menu.archive')),
            icon: icon(pinned ? 'IconPinFillRegular' : 'IconPinOutlineRegular', 16),
          }] : []),
          { id: 'rename', label: official('rename', t('menu.rename')), icon: icon('IconEditOutline16', 16) },
          { id: 'fork', label: official('menu.fork', t('menu.fork')), icon: icon('IconBranchOutline16', 16) },
          // Official semantics: archive hides the row through the
          // registry-global archive set and never touches the session log
          // — deliberately NOT styled destructive. An archived row gets
          // the restore entry instead.
          archived
            ? { id: 'unarchive', label: official('menu.unarchiveSession', t('menu.archive')), icon: icon('IconUnarchiveOutlineRegular', 16) }
            : { id: 'archive', label: official('menu.archiveSession', t('menu.archive')), icon: icon('IconArchiveOutline20', 16) },
          ...(typeof ui.writeClipboard === 'function' ? [{
            id: 'copy-id',
            label: official('menu.sessionId', t('menu.sessionId')),
            icon: icon('IconCopyOutlineRegular', 16),
          }] : []),
          { type: 'separator', id: 'bw-sep' },
          selectItem,
          ...sessionUngroupItems,
          ...sgroupItems,
          customizeEntry,
        ]
      }
      // One group-LEAVING implementation for the local menu and the official
      // contribution: drop the membership record. The title is never touched.
      const workspaceOfSession = (sessionId) => (items || []).find((w) => sessionsOf(w).some((row) => row.id === sessionId))
      const moveSessionOut = (payload) => {
        const workspaceId = payload.workspaceId || (workspaceOfSession(payload.id) || {}).workspaceId
        const groupId = payload.groupId || sessionGroupIdOf(getGroupState(), payload.id)
        if (!workspaceId || !groupId) return
        Promise.resolve()
          .then(() => commitGroupOps([{ type: 'assignSession', sessionId: payload.id, workspaceId, groupId: null }]))
          .catch(fail)
      }
      const pickSessionAction = (payload, id) => {
        if (id === 'rename') { setDialog({ kind: 'sess-rename', session: payload }); return true }
        if (id === 'fork') { forkSession(payload.id); return true }
        if ((id === 'pin' || id === 'unpin') && pinAvailable) {
          Promise.resolve().then(() => (id === 'pin' ? pinSession : unpinSession)(payload.id)).catch((reason) => {
            fail(officialText(id === 'pin' ? 'toast.pinFailed' : 'toast.unpinFailed', undefined, reason instanceof Error ? reason.message : String(reason || 'pin failed')))
          })
          return true
        }
        if (id === 'unarchive' && unarchiveAvailable) {
          Promise.resolve().then(() => unarchiveSession(payload.id)).catch((reason) => { console.warn('session unarchive rejected:', reason) })
          return true
        }
        if (id === 'archive' && typeof archiveSession === 'function') {
          Promise.resolve().then(() => archiveSession(payload.id)).catch((reason) => {
            // Official refusal flow: running work refuses the plain archive
            // (WorkspaceArchiveError / workspace/session-active) and the
            // confirmation offers to stop it first. Anything else reports
            // through the error modal.
            if (reason && reason.name === 'WorkspaceArchiveError') {
              setDialog({ kind: 'sess-archive-confirm', sessionId: payload.id })
              return
            }
            fail(reason)
          })
          return true
        }
        if (id === 'copy-id' && typeof ui.writeClipboard === 'function') {
          // Official mirror: copied → success notice, anything else → the
          // failure notice (official sessionIdInjected wiring).
          Promise.resolve(ui.writeClipboard(payload.id)).then((copied) => {
            setCopyNotice((prev) => ({ seq: (prev ? prev.seq : 0) + 1, ok: copied === true }))
          }, () => {
            setCopyNotice((prev) => ({ seq: (prev ? prev.seq : 0) + 1, ok: false }))
          })
          return true
        }
        // Plain retitle back to the leaf: the row leaves its group and
        // returns to the top level of its workspace (v0.18.0).
        if (id === 'move-out') { moveSessionOut(payload); return true }
        // Batch selection verbs (v0.44.0, issue #29). The bag is scoped to the
        // row's workspace, derived from the snapshot because the menu payload
        // carries only the session.
        if (id === 'select' || id === 'deselect') {
          const workspace = (items || []).find((w) => (w.sessionIds || []).includes(payload.id))
          if (!workspace) return true
          toggleSelected(workspace.workspaceId, payload.id)
          return true
        }
        return false
      }
      // Shared workspace-preset flow: the local menu and the official
      // contribution both land here, so the blank-session rules cannot drift.
      const openWorkspacePresetDialog = (payload) => {
        if (!presetFace) return
        // Freeze the target NOW (the dialog outlives the menu ctx): the
        // blank lookup mirrors the official createInWorkspace rule — a
        // standing blank IS the workspace default (its preset projection
        // is what the hero chip shows). With NO standing blank the edit
        // still applies: uiWorkspace.openWorkspace prepares a workspace
        // MEMBER with the picked preset and reveals it (the official New
        // Session path), which makes it the workspace default.
        // Revealing matters: a blank row is only drawn while it is the
        // current selection, so creating without opening would leave the
        // new carrier invisible until the next reload. Creating a session
        // here is deliberate, not a side effect — the host has no other
        // per-workspace default store (agent-preset-registry selectedDefault
        // is GLOBAL; the standing blank IS the carrier).
        const raw = (storedItems || []).find((item) => item.workspaceId === payload.workspaceId)
        const blankIds = raw && Array.isArray(raw.sessionIds) ? raw.sessionIds : []
        const mainFolder = workspaceMainFolderOf(environmentRows, raw)
        const blankId = raw && mainFolder
          ? (list.ids || []).find((sid) => {
            const summary = list.byId[sid]
            return summary && summary.blank === true && summary.cwd === mainFolder
              && blankIds.indexOf(sid) !== -1 && !archivedSet.has(sid)
          })
          : undefined
        // Inheritance is derived from the SAME disk-parent map the tree uses:
        // the nearest ancestor workspace with an explicit override supplies
        // the default; the workspace's own entry breaks that link.
        const inherited = inheritedWorkspacePresetOf(payload.workspaceId, diskParentMap, workspacePresetOverrides)
        const inheritedSource = inherited
          ? (storedItems || []).find((item) => item.workspaceId === inherited.workspaceId)
          : undefined
        const ownOverride = workspacePresetOverrides && typeof workspacePresetOverrides[payload.workspaceId] === 'string'
          ? workspacePresetOverrides[payload.workspaceId]
          : undefined
        setDialog({
          kind: 'ws-preset',
          hasBlank: blankId !== undefined,
          applyPreset: blankId !== undefined
            ? (presetId) => presetFace.select(blankId, presetId)
            // Reuse declined / no draft to reuse: create WITH the preset.
            // Shape matches select's { ok } contract; a SessionCreateError
            // lands in the dialog as an inline refusal line.
            : (presetId) => Promise.resolve()
              // Issue #20: openWorkspace attaches the new blank to the
              // workspace and selects it; sessions.create alone leaves it
              // orphaned, and connectWorkspace alone leaves it hidden (a
              // blank row is only drawn while current). The component scope
              // has no `sessions` service — browserInjected carries this
              // channel in from apply().
              .then(() => openWorkspace(raw.workspaceId, undefined, { agentPreset: presetId }))
              .then(() => ({ ok: true }), (reason) => ({ ok: false, refusal: reason instanceof Error ? reason.message : String(reason || 'session create failed') })),
          saveOverride: (presetId) => persistWorkspacePresetOverride(payload.workspaceId, presetId)
            .then((ok) => (ok ? { ok: true } : { ok: false, error: t('wsPreset.saveFailed') })),
          ownOverride,
          inheritedPreset: inherited ? inherited.presetId : undefined,
          inheritedFromName: inheritedSource
            ? (inheritedSource.title || inheritedSource.leaf || inheritedSource.path || inheritedSource.workspaceId)
            : null,
        })
      }
      // Per-workspace archived visibility (v0.40.0). The four entries share
      // one id set across the primitives submenu, the flat no-Menu fallback
      // and the official shared menu, so dispatch is identical everywhere.
      // A leading check marks the stored value; `follow` is the absent key.
      const archiveFilterOptions = (workspaceId) => {
        const selected = workspaceArchivedFilterOf(workspaceId)
        const option = (value, id, label) => ({
          value,
          id,
          label: (selected === value ? '✓ ' : '') + label,
        })
        return [
          option(null, 'bw-archive-follow', t('menu.archiveFollow')),
          option('default', 'bw-archive-hide', t('menu.archiveHide')),
          option('show', 'bw-archive-show', t('menu.archiveShow')),
          option('only', 'bw-archive-only', t('menu.archiveOnly')),
        ]
      }
      const archiveFilterEntries = (workspaceId) => {
        const options = archiveFilterOptions(workspaceId)
        // The plugin's no-primitives fallback menu is a flat button list, so
        // a submenu would be unreachable there. Flatten into the parent menu
        // instead; ids stay the same, dispatch stays shared.
        if (typeof ui.Menu !== 'function') {
          return options.map((option) => ({ id: option.id, label: option.label }))
        }
        return [{
          id: 'bw-archive-filter',
          label: t('menu.archiveFilter'),
          icon: icon('IconArchiveOutlineRegular', 16),
          submenu: options.map((option) => ({ id: option.id, label: option.label })),
        }]
      }
      const groupCandidates = target => groupArchiveIds(getGroupState(),
        storedItems.find(item => item.workspaceId === target.workspaceId), target.path, archivedSet)
      const menuEntries = () => {
        if (ctx === null) return []
        const customizeEntry = { id: 'customize', label: t('custom.title'), icon: icon('IconPersonalizationOutline16', 16) }
        // The discoverability entry (v0.15): a row can be moved into a name
        // group — but ONLY while the matching name layer is ON. With "/"
        // grouping off for workspaces there is no workspace group to move into,
        // and offering the item would promise a container the tree no longer
        // renders. The two layers gate independently, so a session row keeps
        // the entry even when workspaces have gone disk-only.
        // IconFolderOutline16 is NOT in this host's icon set (retired early):
        // probing it silently yielded a glyph-less row. IconFolderOpenOutline16
        // is present and reads as "move into a group" just as well.
        const groupItem = { id: 'move-group', label: t('menu.moveToGroup'), icon: icon('IconFolderOpenOutline16', 16) }
        const wsGroupItems = workspaceSlash ? [groupItem] : []
        const sgroupItems = sessionSlash ? [groupItem] : []
        // v0.47.0: a group is a first-class record, so deleting one is always
        // meaningful — the host store lifts its subgroups and members to the
        // parent level and never touches a session or workspace. The confirm
        // dialog spells that out instead of pretending the row was empty.
        const deleteFolderEntry = { id: 'delete-folder', label: t('menu.deleteGroup'), icon: icon('IconTrashOutline16', 16), danger: true }
        const deleteSgroupEntry = { id: 'delete-sgroup', label: t('menu.deleteGroup'), icon: icon('IconTrashOutline16', 16), danger: true }
        if (ctx.kind === 'tab') return [
          { id: 'tab-random-icon', label: t('menu.tabRandomIcon'), icon: icon('IconSparkle16', 16) || icon('IconRefreshOutline16', 16) },
          { id: 'tab-customize-icon', label: t('menu.tabCustomizeIcon'), icon: icon('IconPersonalizationOutline16', 16) },
        ]
        if (ctx.kind === 'folder') return [
          { id: 'rename-folder', label: t('menu.renameFolder'), icon: icon('IconEditOutline16', 16) },
          deleteFolderEntry,
          { type: 'separator', id: 'bw-sep' },
          ...wsGroupItems,
          customizeEntry,
        ]
        if (ctx.kind === 'workspace') return [
          typeof editProject === 'function'
            ? { id: 'edit', label: officialText('project.edit', undefined, t('menu.rename')), icon: icon('IconEditOutline16', 16) }
            : { id: 'rename', label: ot ? ot('rename') : t('menu.rename'), icon: icon('IconEditOutline16', 16) },
          // alpha.4 mirrors the official workspace menu entry (order 250):
          // archive every unarchived Session of THIS workspace, nested
          // workspaces excluded exactly like the shipped action. Disabled
          // once every member is already archived, matching the Host menu.
          ...(typeof archiveAllSessions === 'function' ? [{
            id: 'archive-all',
            label: officialText('menu.archiveAllSessions', undefined, t('menu.archiveAllSessions')),
            icon: icon('IconArchiveOutline20', 16),
            disabled: (Array.isArray(ctx.payload.sessionIds) ? ctx.payload.sessionIds : []).every(id => archivedSet.has(id)),
          }] : []),
          { id: 'delete', label: ot ? ot('delete.workspace') : t('menu.delete'), icon: icon('IconTrashOutline16', 16), danger: true },
          { type: 'separator', id: 'bw-sep' },
          ...wsGroupItems,
          ...archiveFilterEntries(ctx.payload.workspaceId),
          customizeEntry,
          // v0.32.0: the workspace default preset. Rides the official
          // agent-preset roster + blank-composition channels (the hero
          // chip's remotes); hidden entirely where the host lacks them, so a
          // missing service never offers what it cannot do.
          ...(presetFace ? [{ id: 'ws-preset', label: t('menu.workspacePreset'), icon: icon('IconAgentPresetOutlineRegular', 16) }] : []),
        ]
        if (ctx.kind === 'session') {
          // The shared builder owns the session list (see
          // sessionMenuEntriesFor): the ctx menu and any future surface share
          // it, so the entries cannot drift.
          return sessionMenuEntriesFor(ctx.payload || {})
        }
        return [
          { id: 'rename-sgroup', label: t('menu.renameSgroup'), icon: icon('IconEditOutline16', 16) },
          ...(ctx.kind === 'sgroup' && typeof props.archiveSessionGroup === 'function' ? [{
            id: 'archive-sgroup', label: t('menu.archiveAllSessions'), icon: icon('IconArchiveOutline20', 16),
            disabled: archivingGroup.current || groupCandidates(ctx.payload).length === 0,
          }] : []),
          deleteSgroupEntry,
          ...sgroupItems,
          { type: 'separator', id: 'bw-sep' },
          customizeEntry,
        ]
      }
      const handleCtxPick = (id) => {
        const current = ctx
        if (current === null) return
        if (current.kind === 'tab') {
          const tabId = current.payload && current.payload.id ? String(current.payload.id) : 'all'
          const entryKey = tabStyleKeyOf({ id: tabId })
          if (id === 'tab-random-icon') {
            const spec = tabIconSpecOf({ id: tabId }, stylingMap, autoDarkTheme, resolveColorValue, AUTO_COLOR_SLOTS.length)
            let nextIcon = tabAutoStyler.nextIcon()
            for (let attempt = 0; attempt < 3 && nextIcon && nextIcon === spec.mode; attempt += 1) nextIcon = tabAutoStyler.nextIcon()
            setCtx(null)
            if (nextIcon) shared.setStyling(entryKey, { ...(styleEntry(entryKey) || {}), icon: nextIcon })
            return
          }
          if (id === 'tab-customize-icon') {
            const isGroupTab = tabId !== 'all' && tabId !== 'ungrouped' && !tabId.startsWith(workspaceTabPrefix)
            const fallbackMode = tabId === 'all' ? (resolveIconName('IconLayersOutlineRegular') || 'solid')
              : tabId === 'ungrouped' ? 'outline' : (isGroupTab ? 'solid' : 'solid')
            setCustomize({
              kind: isGroupTab ? 'folder' : 'workspace',
              entryKey,
              name: current.payload.name,
              defaultIconMode: (styleEntry(entryKey) || {}).icon || fallbackMode,
            })
            setCtx(null)
            return
          }
          setCtx(null)
          return
        }
        if (id === 'customize') {
          const payload = current.payload
          const name = current.kind === 'workspace' ? (payload.title || payload.leaf)
            : (current.kind === 'session' ? payload.title : payload.name)
          setCustomize({ kind: current.kind, entryKey: keyOf(current.kind, payload), name })
          setCtx(null)
          return
        }
        const { kind, payload } = current
        setCtx(null)
        const archiveValue = id === 'bw-archive-follow' ? null
          : id === 'bw-archive-hide' ? 'default'
            : id === 'bw-archive-show' ? 'show'
              : id === 'bw-archive-only' ? 'only'
                : undefined
        if (kind === 'workspace' && archiveValue !== undefined) {
          if (actions && typeof actions.setWorkspaceArchivedFilter === 'function') {
            actions.setWorkspaceArchivedFilter(payload.workspaceId, archiveValue)
          }
          return
        }
        if (kind === 'sgroup' && id === 'archive-sgroup' && typeof props.archiveSessionGroup === 'function') {
          if (archivingGroup.current) return
          const ids = groupCandidates(payload)
          if (!ids.length) return
          archivingGroup.current = true
          props.archiveSessionGroup(payload.workspaceId, payload.path, ids).then(({ done, active, failed }) => {
            const parts = [t('toast.archiveAllDone').replace('{n}', String(done))]
            if (active) parts.push(t('toast.archiveAllActive').replace('{n}', String(active)))
            if (failed) parts.push(t('toast.archiveAllFailed') + ' (' + failed + ')')
            setCopyNotice(prev => ({ seq: (prev ? prev.seq : 0) + 1, ok: !active && !failed, text: parts.join(' · ') }))
          }).catch(() => {
            setCopyNotice(prev => ({ seq: (prev ? prev.seq : 0) + 1, ok: false, text: t('toast.archiveAllFailed') }))
          }).finally(() => { archivingGroup.current = false })
          return
        }
        if (kind === 'workspace' && id === 'archive-all' && typeof archiveAllSessions === 'function') {
          // Same acceptance as the shipped action: success reports the count,
          // a Host refusal for running work names it and asks the user to
          // stop first, anything else is the generic failure notice.
          Promise.resolve()
            .then(() => archiveAllSessions(payload.workspaceId))
            .then((archived) => {
              const count = Array.isArray(archived) ? archived.length : 0
              const text = officialText(
                count === 1 ? 'toast.workspaceSessionsArchived.one' : 'toast.workspaceSessionsArchived.other',
                { n: count },
                t('toast.archiveAllDone').replace('{n}', String(count)),
              )
              setCopyNotice((prev) => ({ seq: (prev ? prev.seq : 0) + 1, ok: true, text }))
            })
            .catch((reason) => {
              const failure = reason instanceof Error && reason.name === 'WorkspaceArchiveError'
                ? reason.rpcError
                : undefined
              if (failure && failure.code === 'workspace/sessions-active') {
                const count = Array.isArray(failure.details && failure.details.sessions)
                  ? failure.details.sessions.length : 0
                const text = officialText(
                  count === 1 ? 'toast.workspaceSessionsActive.one' : 'toast.workspaceSessionsActive.other',
                  { n: count },
                  t('toast.archiveAllActive').replace('{n}', String(count)),
                )
                setCopyNotice((prev) => ({ seq: (prev ? prev.seq : 0) + 1, ok: false, text }))
                return
              }
              console.warn('workspace sessions archive rejected:', reason)
              setCopyNotice((prev) => ({
                seq: (prev ? prev.seq : 0) + 1,
                ok: false,
                text: officialText('toast.workspaceSessionsArchiveFailed', undefined, t('toast.archiveAllFailed')),
              }))
            })
          return
        }
        if (id === 'move-group') {
          const target = kind === 'workspace' ? { kind, id: payload.workspaceId }
            : kind === 'session' ? { kind, id: payload.id, workspaceId: payload.workspaceId }
              : { kind, groupId: payload.path || payload.id }
          setDialog({ kind: 'group-move', target })
        }
        else if (kind === 'folder' && id === 'rename-folder') setDialog({ kind: 'folder-rename', groupId: payload.path || payload.id, name: payload.name })
        else if (kind === 'folder' && id === 'delete-folder') setDialog({ kind: 'folder-delete', groupId: payload.path || payload.id, name: payload.name })
        else if (kind === 'sgroup' && id === 'delete-sgroup') setDialog({ kind: 'sgroup-delete', target: payload })
        else if (kind === 'workspace' && id === 'edit' && typeof editProject === 'function') editProject(payload.workspaceId)
        else if (kind === 'workspace' && id === 'rename') setDialog({ kind: 'ws-rename', workspace: payload })
        else if (kind === 'workspace' && id === 'delete') setDialog({ kind: 'ws-delete', workspace: payload })
        else if (kind === 'workspace' && id === 'ws-preset' && presetFace) openWorkspacePresetDialog(payload)
        else if (kind === 'sgroup' && id === 'rename-sgroup') setDialog({ kind: 'sgroup-rename', target: payload })
        else if (kind === 'session') {
          // The shared dispatcher owns every session verb (see
          // pickSessionAction); an unknown id falls through silently.
          if (!pickSessionAction(payload, id)) return
        }
      }

      // The official contribution runs outside this component, so it gets a
      // live bridge to the SAME action implementations (dialogs included).
      // The effect republishes after every render: slash switches, the preset
      // face and the current session inventory all feed availability.
      const menuBridgeValue = {
        slashes: { session: sessionSlash, workspace: workspaceSlash },
        hasPreset: () => !!presetFace,
        label: (key) => t(key),
        archiveOptions: (workspaceId) => archiveFilterOptions(workspaceId),
        setArchiveFilter: (workspaceId, value) => {
          if (actions && typeof actions.setWorkspaceArchivedFilter === 'function') {
            actions.setWorkspaceArchivedFilter(workspaceId, value)
          }
        },
        customize: (kind, payload) => {
          const name = kind === 'workspace' ? (payload.title || payload.leaf) : payload.title
          setCustomize({ kind, entryKey: keyOf(kind, payload), name })
        },
        moveGroup: (kind, payload) => {
          const workspace = kind === 'session' && !payload.workspaceId
            ? items.find(w => (w.sessionIds || []).includes(payload.id)) : null
          const target = kind === 'workspace' ? { kind, id: payload.workspaceId }
            : { kind, id: payload.id, workspaceId: payload.workspaceId || workspace?.workspaceId }
          setDialog({ kind: 'group-move', target })
        },
        moveOut: moveSessionOut,
        // Batch selection through the official shared menu (v0.44.0, issue
        // #29): the same toggle the local menu drives, resolved to its
        // workspace from the snapshot.
        selectedIn: (sessionId) => selection !== null && selection.ids.indexOf(sessionId) !== -1,
        toggleSelect: (sessionId) => {
          const workspace = (items || []).find((w) => (w.sessionIds || []).includes(sessionId))
          if (!workspace) return false
          toggleSelected(workspace.workspaceId, sessionId)
          return true
        },
        workspacePreset: (payload) => openWorkspacePresetDialog(payload),
      }
      React.useEffect(() => {
        if (typeof setMenuBridge !== 'function') return undefined
        setMenuBridge(menuBridgeValue)
        return () => setMenuBridge(null)
      })

      /* --------------------------- dialogs --------------------------- */
      // TextDialog / ConfirmDialog are module-level components: a per-render
      // inline definition would remount on every parent tick and drop input.

      /* ---------------------------- render --------------------------- */

      const dialogElement = (() => {
        if (dialog === null) return null
        if (dialog.kind === 'ws-rename') return E(TextDialog, {
          key: 'ws-rename',
          title: t('ws.rename.title'),
          // The "/" hint only tells the truth while the name layer is ON; with
          // workspaces rendering disk-only it would advertise grouping that is
          // switched off.
          hint: t('ws.rename.hint'),
          initial: dialog.workspace.title || dialog.workspace.leaf,
          onConfirm: (v) => submitWorkspaceRename(dialog.workspace, v),
          onClose: () => { settleWorkspaceRequest(); setDialog(null) },
          t,
        })
        // Deleting a group lifts its subgroups and members one level; the
        // localized body says so, so a non-empty group is never a surprise.
        if (dialog.kind === 'folder-delete') return E(ConfirmDialog, {
          key: 'folder-delete',
          title: t('group.delete.title'),
          body: t('group.delete.body', { name: dialog.name }),
          onConfirm: () => {
            Promise.resolve()
              .then(() => commitGroupOps([{ type: 'deleteGroup', groupId: dialog.groupId }]))
              .then(() => setDialog(null))
              .catch(fail)
          },
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'sgroup-delete') return E(ConfirmDialog, {
          key: 'sgroup-delete',
          title: t('group.delete.title'),
          body: t('group.delete.body', { name: dialog.target.name }),
          onConfirm: () => {
            Promise.resolve()
              .then(() => commitGroupOps([{ type: 'deleteGroup', groupId: dialog.target.id || dialog.target.path }]))
              .then(() => setDialog(null))
              .catch(fail)
          },
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'ws-delete') {
          const name = String(dialog.workspace.title || dialog.workspace.leaf || '')
          return E(WorkspaceDeleteDialog, {
            key: 'ws-delete/' + String(dialog.workspace.workspaceId || ''),
            request: { workspaceId: dialog.workspace.workspaceId, displayTitle: name },
            workspaces: storedItems || [],
            deleteWorkspace,
            onSettle: () => { setDialog(null); settleWorkspaceRequest() },
            t, ot: officialT,
          })
        }
        if (dialog.kind === 'sess-rename') return E(TextDialog, {
          key: 'sess-rename',
          title: t('menu.rename'),
          initial: dialog.session.title,
          onConfirm: (v) => submitSessionRename(dialog.session, v),
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'sess-archive-confirm') {
          // Official stop-and-archive confirmation (dsh 0.1.7
          // SessionArchiveConfirmDialog mirror): the Host refused the plain
          // archive because this session still runs; confirming asks the
          // Host to stop that work first. Copy rides the official dictionary.
          const summary = list && list.byId ? list.byId[dialog.sessionId] : undefined
          const displayTitle = summary ? rowTitleOf(dialog.sessionId, summary) : ''
          return E(ConfirmDialog, {
            key: 'sess-archive-confirm',
            title: officialText('archive.confirm.title', undefined, t('menu.archive')),
            body: officialText('archive.confirm.desc', { title: displayTitle }, ''),
            confirmLabel: officialText('archive.confirm.action', undefined, undefined),
            onConfirm: () => {
              Promise.resolve().then(() => archiveSession(dialog.sessionId, { stopActivity: true }))
                .then(() => setDialog(null))
                .catch(fail)
            },
            onClose: () => setDialog(null),
            t,
          })
        }
        if (dialog.kind === 'sgroup-rename') return E(TextDialog, {
          key: 'sgroup-rename',
          title: t('menu.renameSgroup'),
          hint: t('folder.rename.hint'),
          initial: dialog.target.name,
          onConfirm: (v) => submitGroupRename(dialog.target.id || dialog.target.path, v),
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'folder-rename') return E(TextDialog, {
          key: 'folder-rename',
          title: t('folder.rename.title'),
          hint: t('folder.rename.hint'),
          initial: dialog.name || groupNameOf(dialog.groupId),
          onConfirm: (v) => submitGroupRename(dialog.groupId, v),
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'group-new') return E(GroupNewDialog, {
          key: 'group-new',
          kinds: newGroupLayers(),
          initialKind: dialog.layer === 'workspace' ? 'workspace' : 'session',
          treeOf: newGroupTreeOf,
          // The heading names the layer(s) the button promised: with both
          // layers live the switch below decides, so the generic wording is
          // accurate there and only there.
          label: newGroupLabel(),
          onConfirm: (kind, scope, parentId, name) => {
            const id = newGroupId(kind)
            const op = kind === 'session'
              ? { type: 'createGroup', kind, workspaceId: scope, parentId: parentId || null, name, id }
              : { type: 'createGroup', kind, scopeKey: scope, parentId: parentId || null, name, id }
            Promise.resolve()
              .then(() => commitGroupOps([op]))
              .then((ok) => { if (ok) setDialog(null); else fail(new Error(t('group.saveFailed'))) })
              .catch(fail)
          },
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'group-move') return E(GroupDialog, {
          key: 'group-move',
          options: movePlanOf(dialog.target).options,
          onConfirm: destination => submitGroupMove(dialog.target, destination),
          onClose: () => setDialog(null),
          t,
        })
        if (dialog.kind === 'add-guide' || dialog.kind === 'add-flow') {
          // v0.28.0: a browse host gets the SHIPPED in-app dialog right here.
          // The occupant's component is read off the sidebar hole's ledger
          // (the hero read, v0.22.0) and rendered with this seat's owner
          // conversation: a confirmed directory is adopted exactly like a
          // native pick, dismissal just closes. alpha.4 ships a plain
          // DirectoryFlowOutlet without an inject face, so the renderer-issued
          // renderFactorySlot seat is forwarded below; older occupants still
          // bring their own injected folder face and skip that seat. The
          // ledger hiding the entry (or an 'add-guide' outright) keeps the
          // pointer dialog as the floor. All references below are
          // callback-scoped: adoptDirectory and fail are defined after this
          // IIFE, so no render-time TDZ.
          const flowEntry = dialog.kind === 'add-flow'
            && typeof sidebarFlowEntry === 'function' ? sidebarFlowEntry() : null
          if (flowEntry && flowEntry.component) {
            const flowFace = flowFaceOf(flowEntry)
            // alpha.4 ships a plain outlet here; the unified factory needs
            // the renderer-issued seat forwarded, exactly like the hero.
            const flowSeat = flowFace || (typeof renderFactorySlot === 'function' ? { renderFactorySlot } : null)
            if (flowSeat !== null) {
              return E(flowEntry.component, {
                key: 'bw-sidebar-flow',
                open: true,
                busy: flowBusy,
                onPicked: (path) => { setDialog(null); if (path) adoptDirectory(String(path)) },
                onCancel: () => { setDialog(null) },
                onError: (message) => { setDialog(null); fail(String(message)) },
                ...(flowRequestPropsOf(flowEntry, dialog) || EMPTY_FOLDERS),
                ...flowSeat,
              })
            }
          }
          return E(ui.Modal, {
            key: 'add-guide',
            open: true,
            onClose: () => setDialog(null),
            closeLabel: t('close'),
            title: t('add.guide.title'),
            footer: E('div', { className: 'bw-modal-actions' },
              E(BTN, { variant: 'primary', onClick: () => setDialog(null) }, t('confirm')),
            ),
          },
            E('div', { className: 'bw-modal-body' },
              E('div', { className: 'bw-hint' }, t('add.guide')),
            ),
          )
        }
        if (dialog.kind === 'ws-preset') return E(WorkspacePresetDialog, {
          key: 'ws-preset',
          applyPreset: dialog.applyPreset,
          saveOverride: dialog.saveOverride,
          hasBlank: dialog.hasBlank,
          loadRoster: presetFace ? presetFace.list : null,
          ownOverride: dialog.ownOverride,
          inheritedPreset: dialog.inheritedPreset,
          inheritedFromName: dialog.inheritedFromName,
          // Success closes with the same notice pipeline as copy-session-id
          // (see copyNoticeText); refusal errors stay inline in the dialog.
          onApplied: (cleared, blankStale) => {
            // The locale chunk can lag the entry on a live plugin reload; a
            // missing key would otherwise surface as a raw key in the toast.
            const staleLabel = t('wsPreset.savedBlankStale')
            const staleText = staleLabel === 'wsPreset.savedBlankStale' ? t('wsPreset.done') : staleLabel
            setCopyNotice((prev) => ({
              seq: (prev ? prev.seq : 0) + 1,
              ok: true,
              text: blankStale ? staleText : cleared ? t('wsPreset.resetDone') : t('wsPreset.done'),
            }))
          },
          onClose: () => setDialog(null),
          t,
        })
        return null
      })()

      // Adopt keeps the directory flow busy until the Host answers, then opens
      // the new Session. Groups never ride this flow: rename or drag instead.
      const adoptDirectory = (path) => {
        if (directoryAdoptionRef.current) return Promise.resolve(false)
        directoryAdoptionRef.current = true
        setFlowBusy(true)
        const attempt = (accepted) => Promise.resolve()
          .then(() => createWorkspace(workspaceCreateRequest(path, accepted)))
          .then((workspace) => {
            if (!workspace || workspace.workspaceId === undefined) return false
            if (typeof startSession === 'function') startSession(workspace.workspaceId)
            return true
          })
          .catch((reason) => {
            if (!accepted && installationDirectoryRefusalOf(reason) !== null) {
              // Keep the flow busy and the guard held until the person answers.
              return new Promise((resolve) => {
                const prompt = { path: String(path), pickedInFlow: true, resolve }
                installPromptRef.current = prompt
                setInstallPrompt(prompt)
              }).then((go) => (go ? attempt(true) : false))
            }
            fail(messageOf(reason))
            return false
          })
        return attempt(false)
          .then((adopted) => {
            directoryAdoptionRef.current = false
            setFlowBusy(false)
            if (reopenAfterAdoptRef.current) {
              reopenAfterAdoptRef.current = false
              const flow = startAddFlowRef.current
              if (typeof flow === 'function') setTimeout(flow, 0)
            }
            return adopted
          })
      }

      // Owner side of sidebar.workspaces.header.action: an action adding a
      // directory creates or reuses its workspace and opens a new Session,
      // answering true only when that sequence succeeded. It shares the
      // single directory interaction with the region's own add flow.
      const adoptHeaderWorkspace = (path) => {
        if (!flowAvailable || directoryAdoptionRef.current || addFlowActiveRef.current
          || (dialog && dialog.kind === 'add-flow')) return Promise.resolve(false)
        const directory = typeof path === 'string' ? path : ''
        if (directory === '') return Promise.resolve(false)
        directoryAdoptionRef.current = true
        setFlowBusy(true)
        if (typeof reportDirectoryBusy === 'function') reportDirectoryBusy(true)
        const attempt = (accepted) => Promise.resolve()
          .then(() => createWorkspace(workspaceCreateRequest(directory, accepted)))
          .then((workspace) => {
            if (!workspace || workspace.workspaceId === undefined) return false
            if (typeof startSession === 'function') startSession(workspace.workspaceId)
            return true
          })
          .catch((reason) => {
            if (!accepted && installationDirectoryRefusalOf(reason) !== null) {
              return new Promise((resolve) => {
                const prompt = { path: directory, pickedInFlow: false, resolve }
                installPromptRef.current = prompt
                setInstallPrompt(prompt)
              }).then((go) => (go ? attempt(true) : false))
            }
            fail(messageOf(reason))
            return false
          })
        return attempt(false)
          .then((adopted) => {
            directoryAdoptionRef.current = false
            setFlowBusy(false)
            if (typeof reportDirectoryBusy === 'function') reportDirectoryBusy(false)
            return adopted
          })
      }

      // Answer the installation-directory confirmation with whether the location
      // is accepted. Choosing again declines this adoption and reopens the
      // sidebar's directory flow once the single-interaction guard is released.
      const answerInstallPrompt = (proceed) => {
        const prompt = installPromptRef.current || installPrompt
        if (!prompt) return
        installPromptRef.current = null
        setInstallPrompt(null)
        prompt.resolve(proceed === true)
      }
      const chooseInstallAgain = () => {
        const prompt = installPromptRef.current || installPrompt
        if (!prompt) return
        installPromptRef.current = null
        setInstallPrompt(null)
        reopenAfterAdoptRef.current = true
        prompt.resolve(false)
      }

      // v0.16.0: the sidebar add affordance rides the OFFICIAL chooser only.
      // A `browse` host refuses that pick by design — the click used to
      // explain where the official in-app flow lives instead. v0.28.0: the
      // browse host now gets that flow RIGHT HERE: 'add-flow' opens the
      // dialog that reads the shipped occupant off the sidebar hole's ledger
      // (see the dialog rendering above; the renderSlot authorization stays
      // with the shipped entry, but the component is on the ledger).
      //
      // The shipped shortcut channel also reports this interaction
      // (setDirectoryBusy): a second Cmd/Ctrl+O while the chooser is open is
      // answered with the host's own "already adding" reason instead of
      // stacking a second picker.
      const startAddFlow = () => {
        if (addFlowActiveRef.current) return
        addFlowActiveRef.current = true
        if (typeof reportDirectoryBusy === 'function') reportDirectoryBusy(true)
        const settle = () => {
          addFlowActiveRef.current = false
          if (typeof reportDirectoryBusy === 'function') reportDirectoryBusy(false)
        }
        Promise.resolve(pickerCapabilityNow())
          .then((kind) => {
            const entry = typeof sidebarFlowEntry === 'function' ? sidebarFlowEntry() : null
            const machineAware = flowEntrySupportsRemote(entry)
            const inApp = !!entry && !!entry.component
              && (flowFaceOf(entry) !== null || typeof renderFactorySlot === 'function')
            if (kind === 'browse') {
              setDialog(machineAware ? { kind: 'add-flow', initialTab: 'remote' } : { kind: 'add-flow' })
              return undefined
            }
            // Native hosts: a machine-aware occupant (dsh-remote's DirPicker)
            // carries local and remote hosts in one dialog, so render it on
            // the remote tab; without one keep the native OS chooser.
            if (machineAware && inApp) {
              setDialog({ kind: 'add-flow', initialTab: 'remote' })
              return undefined
            }
            return Promise.resolve()
              .then(() => pickDirectory())
              .then((path) => (path ? adoptDirectory(String(path)) : undefined))
              .catch((reason) => {
                if (pickerRefusal(reason)) {
                  setDialog(machineAware ? { kind: 'add-flow', initialTab: 'remote' } : { kind: 'add-flow' })
                  return
                }
                fail(messageOf(reason))
              })
          })
          .catch((reason) => { fail(messageOf(reason)) })
          .then(settle, settle)
      }
      // The shortcut consumer runs from an effect declared above, after this
      // definition: the ref is the one stable handle it can call.
      startAddFlowRef.current = startAddFlow

      if (!wide) {
        return E('div', { className: 'bw-rail' },
          StyleNode(),
          toolbarHint(shippedText('search', t('rail.search')), E('button', {
            type: 'button', className: 'bw-rail-btn',
            'aria-label': shortcutLabel(t('rail.search'), 'session.search'),
            'aria-keyshortcuts': shortcutAria('session.search'),
            onClick: () => { expandSidebar(); setSearchOpen(true); setFocusPending(true) },
          }, icon('IconSearchOutline16', 18)), { side: 'right', delayMs: 0, shortcutKeys: shortcutRowOf('session.search')?.keys }),
          flowAvailable ? toolbarHint(shippedText('workspace.add', t('rail.add')), E('button', {
            type: 'button', className: 'bw-rail-btn',
            'aria-label': shortcutLabel(t('rail.add'), 'workspace.add'),
            'aria-keyshortcuts': shortcutAria('workspace.add'),
            onClick: () => { expandSidebar(); startAddFlow() }, disabled: flowBusy,
          }, icon('IconProjectAddOutline16', 18)), { shortcutKeys: shortcutRowOf('workspace.add')?.keys }) : null,
        )
      }

      // Blank space outside the tree is a drop target for leaving a group.
      const sessionCouldLeaveGroup = dragMatches('session') && sessionSlash && drag.source && !!drag.source.groupId
      const sgroupCouldLeaveGroup = dragMatches('sgroup') && sessionSlash && drag.source && groupParent(drag.source.id) !== null
      const couldLeaveGroup = sessionCouldLeaveGroup || sgroupCouldLeaveGroup
      const rootDropEvents = {
        onDragOver: (event) => {
          if (!couldLeaveGroup) return
          event.preventDefault()
          try { event.dataTransfer.dropEffect = 'move' } catch { }
        },
        onDrop: (event) => {
          if (!couldLeaveGroup) return
          event.preventDefault()
          if (sgroupCouldLeaveGroup) {
            const source = drag.source
            endDrag()
            commitSgroupPlace(source, '', null, 'after')
            return
          }
          commitSessionMoveOut(drag.source.workspaceId)
        },
      }

      // Copy-session-id notice copy: the official 'workspace' dictionary is
      // the source of truth; this plugin's aligned fallback covers a missing or
      // incomplete official dictionary. An explicit `text` override (v0.32.0
      // workspace-preset done notice) reuses the same toast pipeline.
      const copyNoticeText = copyNotice
        ? (typeof copyNotice.text === 'string' ? copyNotice.text
          : officialText(copyNotice.ok ? 'toast.sessionIdCopied' : 'toast.sessionIdCopyFailed',
              undefined, t(copyNotice.ok ? 'toast.sessionIdCopied' : 'toast.sessionIdCopyFailed')))
        : ''

      // Live selection count (v0.44.0, issue #29): the bag can outlive a row
      // that disappeared from the snapshot, so the bar counts what is really
      // on screen — a batch of ghosts must never be offered for moving.
      const batchCount = liveSelectionIdsOf().length

      return E('div', { className: cls('bw-root', couldLeaveGroup && 'bw-root-drop-out'), ...rootDropEvents },
        StyleNode(),
        // Copy-session-id notice (the dsh 0.2.1-alpha.5 menu mirror): the
        // official primitives Toast when this host ships it (body portal,
        // official look), otherwise the local chip below.
        (copyNotice && officialToast)
          ? E(officialToast, {
              key: 'bw-copy-' + copyNotice.seq,
              text: copyNoticeText,
              tone: copyNotice.ok ? 'success' : undefined,
              onDone: () => setCopyNotice(null),
            })
          : (copyNotice && !officialToast)
            ? E('div', { className: 'bw-toast', role: 'status' },
                E('span', { className: 'bw-toast-text' }, copyNoticeText),
                E('button', {
                  type: 'button',
                  className: 'bw-toast-close',
                  'aria-label': t('close'),
                  title: t('close'),
                  onClick: () => setCopyNotice(null),
                }, icon('IconCloseOutline16', 12)),
              )
            : null,
        E('div', { className: cls('bw-header', searchExpanded && 'bw-header-searching'), 'data-sidebar-workspace-header': '' },
          E('div', { className: 'bw-header-title', 'aria-hidden': searchExpanded },
            shippedText(groupBy === 'flat' ? 'section.sessions' : 'section.workspaces', t('title'))),
          (workspaceSlash || sessionSlash) ? toolbarHint(newGroupLabel(), E('button', {
            type: 'button', className: cls('bw-icon-btn', 'bw-newgroup-btn'),
            'data-bw-drop-key': 'newgroup', 'aria-label': newGroupLabel(),
            disabled: searchExpanded,
            onClick: () => setDialog({ kind: 'group-new', layer: defaultNewGroupLayer() }),
            ...groupDropEvents,
          }, icon('IconLayersOutlineRegular', 16) || icon('IconFolderOpen16', 16)), { disabled: searchExpanded || drag !== null }) : null,
          E('div', { className: 'bw-search', ref: searchRoot, onClick: () => {
            if (typeof closeAddWorkspace === 'function') closeAddWorkspace()
            setSearchOpen(true)
            setFocusPending(true)
          } },
            toolbarHint(shippedText('search', t('rail.search')), E('button', {
              type: 'button', className: 'bw-search-btn',
              'aria-label': shippedText('search.sessions.aria', t('search.placeholder')),
              'aria-keyshortcuts': shortcutAria('session.search'), 'aria-expanded': searchExpanded,
            }, icon('IconSearchOutlineRegular', searchExpanded ? 11 : 14)),
            { shortcutKeys: shortcutRowOf('session.search')?.keys, disabled: searchExpanded }),
            E('input', {
              ref: searchInputRef, className: 'bw-search-input', type: 'text', value: query,
              placeholder: showFilters ? searchLabel : shippedText('search.placeholder', t('search.placeholder')),
              'aria-label': showFilters ? searchLabel : shippedText('search.sessions.aria', t('search.placeholder')),
              maxLength: SEARCH_QUERY_MAX_CODE_UNITS, tabIndex: searchExpanded ? 0 : -1,
              'aria-hidden': !searchExpanded,
              onChange: event => setQuery(sanitizeSearchQuery(event.target.value)),
              onKeyDown: event => { if (event.key === 'Escape') { event.stopPropagation(); closeSearch() } },
            }),
            searchExpanded ? E('button', {
              type: 'button', className: 'bw-search-clear', 'aria-label': shippedText('search.clear', t('close')),
              onClick: event => { event.stopPropagation(); closeSearch() },
            }, icon('IconCloseFillRegular', 14)) : null,
          ),
          E('div', { className: 'bw-header-tools', inert: searchExpanded ? '' : undefined,
            style: { '--bw-extra-tools': headerActionSeats.length * 32 + 'px' },
          },
            E(ViewOptionsMenu, {
              groupBy,
              orderBy,
              sessionSlash,
              sessionPosition,
              archivedFilter,
              workspaceGroupMode,
              onPick: (kind, value) => { if (kind === 'groupBy') actions.setGroupBy(value); else actions.setOrderBy(value) },
              onSessionPositionPick: (value) => { if (actions && typeof actions.setSessionPosition === 'function') actions.setSessionPosition(value) },
              onFilterPick: (value) => { if (actions && typeof actions.setArchivedFilter === 'function') actions.setArchivedFilter(value) },
              onWsGroupPick: (value) => { if (actions && typeof actions.setWorkspaceGroupMode === 'function') actions.setWorkspaceGroupMode(value) },
              ot: officialT,
              onToggle: (key, value) => { if (key === 'sessionTitleSlash') actions.setSessionTitleSlash(value) },
              t,
            }),
            flowAvailable ? toolbarHint(shippedText('workspace.add', t('add')), E('button', {
              type: 'button', className: 'bw-icon-btn',
              'aria-label': shippedText('workspace.add', t('add')),
              'aria-keyshortcuts': shortcutAria('workspace.add'),
              onClick: startAddFlow,
              disabled: flowBusy || !!(shortcutStateOf && shortcutStateOf.directoryBusy),
            }, icon('IconProjectAddOutlineRegular', 16) || icon('IconProjectAddOutline16', 16)),
            { shortcutKeys: shortcutRowOf('workspace.add')?.keys, disabled: searchExpanded }) : null,
            headerActionSeats.length > 0 ? E('div', {
              className: 'bw-header-actions',
              'data-slot': 'sidebar.workspaces.header.action',
              style: { '--bw-header-action-count': String(Math.max(headerActionSeats.length, Number(headerActionCount) || 0)) },
            }, headerActionSeats.map((seat, index) => E(QuietBoundary, { key: 'header-action-' + index }, E('div', {
              'data-slot-item': '',
              'data-plugin': seat.module || '',
              style: { display: 'contents' },
            }, E(ShippedSeatOccupant, {
              seat,
              ownerProps: {
                busy: flowBusy || !!(dialog && dialog.kind === 'add-flow') || !!(shortcutStateOf && shortcutStateOf.directoryBusy),
                addWorkspace: adoptHeaderWorkspace,
              },
              standardProps: typeof renderFactorySlot === 'function' ? { renderFactorySlot } : null,
              t: seat.t,
            }))))) : null,
          ),
        ),
        showFilters ? E(WorkspaceFilters, {
          t, tabs, filterRef, current: activeTab, panelId, flat: groupBy === 'flat', status: activeStatus, counts: projection.counts,
          showTabs, showBar, tabLights, showTabLights: tabStatusLightsEnabled, showStatusLights: filterStatusLightsEnabled,
          tabIcons: tabIconsEnabled, tabIconSpecs, tabRows: tabRowsSetting, onTabRowsChange, onTabContextMenu,
          shortLabels: shortStatusLabelsEnabled, expBadgeIcon: expBadgeIconSetting,
          onTabReorder: commitTabReorder, onTabReorderStart, reorderEnabled: true,
          workspacesById: tabWorkspacesById, hoverBody: workspaceHoverBody, home, officialT,
          useContextMenu, useContextMenuOpener, useContextMenuTarget, activeContextMenu,
          select: id => {
            if (id === activeTab) return
            clearSelection()
            setWorkspaceTab(id)
            if (prefsMap.autoOpenTabSession === false || !tabLights[id] || searching) return
            const { ids } = workspaceScope(tree, id, diskParentMap)
            const target = attentionSessionOf(ids, items, ageVisible)
            if (target && target !== highlightId) open(target)
          },
          layout: mode => actions.setGroupBy(mode === 'flat' ? 'flat' : branchLayout),
          setStatus: value => { clearSelection(); setStatusFilter(value) },
          dropProps: tabDropProps, clearOver: clearDragOver,
        }) : null,
        batchCount > 0 ? E('div', { className: 'bw-batch-bar', role: 'region', 'aria-label': t('batch.title') },
          E('span', { className: 'bw-batch-count' }, t('batch.count', { n: batchCount })),
          E('button', {
            type: 'button',
            className: 'bw-batch-action',
            onClick: () => setDialog({
              kind: 'group-move',
              target: { kind: 'batch', ids: liveSelectionIdsOf(), workspaceId: selection.workspaceId },
            }),
          }, icon('IconFolderOpenOutline16', 14), E('span', null, t('menu.moveToGroup'))),
          E('button', {
            type: 'button',
            className: 'bw-batch-action',
            onClick: clearSelection,
          }, icon('IconCloseOutline16', 12), E('span', null, t('batch.clear'))),
        ) : null,
        E(WorkspaceRows, {
          panelId, treeRef, density, showCount, highlight: currentHighlightAttr,
          label: shippedText('section.sessions', t('title')), rowKeys: bodyRowKeys,
          ready: list?.phase === 'ready' && phase === 'ready' && workspaceStreamState !== 'loading' && drag === null,
          resetKey: JSON.stringify([density, showCount, archivedFilter, normalizedQuery, activeTab, activeStatus, groupBy, orderBy]),
        }, bodyRows),
        dialogElement,
        (ctx !== null && typeof ui.Menu === 'function') ? E(ui.Menu, {
          // Right-click opens the SAME menu surface the official ⋯ button
          // renders (primitives Menu, portal, dense): the event coordinates
          // are the anchor point, so no in-place wrapper is needed.
          open: true,
          onClose: () => setCtx(null),
          items: menuEntries(),
          onSelect: handleCtxPick,
          align: 'start',
          dense: true,
          portal: true,
          // Dual host lines: 0.3.x positions the popup from the captured
          // client point; 0.2.2-rc.x reads the rect predicate. Each host
          // ignores the prop it does not know.
          anchorPoint: { x: ctx.x, y: ctx.y },
          getAnchorRect: () => new DOMRect(ctx.x, ctx.y, 0, 0),
        }) : (ctx !== null ? E('div', {
          className: 'bw-ctx-overlay',
          onMouseDown: () => setCtx(null),
          onContextMenu: (e) => e.preventDefault(),
        },
          E('div', {
            className: 'bw-ctx-menu',
            style: { left: Math.min(ctx.x, window.innerWidth - 190), top: Math.min(ctx.y, window.innerHeight - 240) },
            onMouseDown: (e) => e.stopPropagation(),
            onContextMenu: (e) => e.preventDefault(),
          },
            menuEntries().map((item, index) => item.type === 'separator'
              ? E('div', { key: 'sep-' + index, className: 'bw-ctx-sep' })
              : E('button', {
                key: item.id,
                type: 'button',
                className: cls('bw-ctx-item', item.danger && 'bw-ctx-danger', item.disabled === true && 'bw-ctx-disabled'),
                disabled: item.disabled === true,
                'aria-disabled': item.disabled === true ? 'true' : undefined,
                onClick: () => { if (item.disabled !== true) handleCtxPick(item.id) },
              }, item.label),
            ),
          ),
        ) : null),
        E(CustomizeDialog, {
          open: customize !== null,
          kind: customize ? customize.kind : undefined,
          // Row identity, not the rebuilt initial object, is what re-seeds the
          // draft (see the dialog's seed effect).
          seedKey: customize ? customize.entryKey : undefined,
          defaults: defaultAppearance,
          initial: customize
            ? { ...appearanceOf(customize.entryKey), icon: (styleEntry(customize.entryKey) || {}).icon || customize.defaultIconMode || 'solid' }
            : undefined,
          onChange: (style) => { if (customize) shared.setStyling(customize.entryKey, style) },
          onReset: () => { if (customize) shared.setStyling(customize.entryKey, null) },
          onClose: () => setCustomize(null),
          t,
        }),
        installPrompt !== null
          ? E(InstallationDirectoryDialog, {
              key: 'bw-install-directory',
              chooseAgain: installPrompt.pickedInFlow === true,
              flowAvailable,
              onProceed: () => answerInstallPrompt(true),
              onChooseAgain: chooseInstallAgain,
              onDecline: () => answerInstallPrompt(false),
              t,
            })
          : null,
        E(ui.Modal, {
          open: errorText !== null,
          onClose: () => setErrorText(null),
          closeLabel: t('close'),
          title: t('error.title'),
          footer: E('div', { className: 'bw-modal-actions' }, E(BTN, { variant: 'primary', onClick: () => setErrorText(null) }, t('close'))),
        }, E('div', { className: 'bw-modal-body' }, E('div', { className: 'bw-error-text', role: 'alert' }, errorText || '')), StyleNode()),
      )
    }

    /* ============================ plugin ============================== */

    // Live title-cache store instance, set once per apply() and read directly
    // by BetterBrowser. NOT a registration store seat: remembered titles only
    // matter before the wire catches up, and every write happens when the
    // wire already carries the same truth, so selector-hook re-renders would
    // be pure noise. One instance per activation (never per mount) keeps the
    // persist key single-writer — dsh-client-store warns same-key instances
    // cross-pollinate one localStorage entry.
    let titleCacheRef = null

    const flowSource = (slots, hole) => ({
      getSnapshot: () => {
        try { return slots.entries(hole).length > 0 } catch { return false }
      },
      subscribe: (listener) => {
        try { return slots.subscribe(hole, listener) } catch { return () => {} }
      },
    })

    /**
     * Cached inject face of a shipped directory-flow ledger entry.
     *
     * We render the shipped occupant COMPONENT directly (the child-hole
     * declaration stays with the shipped browser entry), so the official
     * renderer's per-entry inject cache never applies to us. Calling
     * `entry.inject()` inline on every render hands BrowseDirectoryFlow a NEW
     * `listDirectory` closure each time; its open effect is keyed on `navigate`
     * (rebuilt whenever `listDirectory` changes), so every re-render of this
     * sidebar — a session/status snapshot tick is enough — re-ran that effect,
     * reset the Miller panes and re-listed the Host home directory. That is the
     * add-workspace dialog jumping back to `~` while you browse, and a fresh
     * folder losing its selection right after creation (the reset supersedes
     * the create flow's own listing).
     *
     * Entry objects are stable between slot mutations ("stable reference
     * between mutations" — SlotRegistry.entries), so a WeakMap on the entry is
     * exactly the official cache axis: one face per registration, dropped with
     * it. A face that fails to build is not cached, so a later render retries.
     */
    const flowFaceCache = new WeakMap()
    const flowFaceOf = (entry) => {
      if (!entry || typeof entry.inject !== 'function') return null
      const cached = flowFaceCache.get(entry)
      if (cached !== undefined) return cached
      let face = null
      try { face = entry.inject() } catch (error) { face = null }
      if (face !== null && typeof face === 'object') flowFaceCache.set(entry, face)
      return face
    }

    async function apply(ctx) {
      // Both faces ship as official package-local chunks (client.*.js), fetched
      // on demand through require.async. Each failure is local: the plugin keeps
      // every seat but that face renders unstyled / falls back to raw keys.
      try {
        localeTables = await require.async('./client.locales.js')
      } catch (localeChunkError) {
        console.warn('[dsh-better-workspace] locale chunk failed to load', localeChunkError)
      }
      try {
        const styles = await require.async('./client.styles.js')
        if (styles && typeof styles.CSS_TEXT === 'string') CSS_TEXT = styles.CSS_TEXT
      } catch (styleChunkError) {
        console.warn('[dsh-better-workspace] style chunk failed to load', styleChunkError)
      }

      const slots = ctx.get('slots')
      if (slots === undefined || typeof slots.register !== 'function') {
        console.error('[dsh-better-workspace] slots service unavailable; plugin idle')
        return
      }
      const sessions = ctx.get('sessions')
      const workspaces = ctx.get('workspaces')
      const uiWorkspace = ctx.get('uiWorkspace')
      if (!sessions || !workspaces || !uiWorkspace) {
        console.error('[dsh-better-workspace] required services missing', {
          sessions: !!sessions, workspaces: !!workspaces, uiWorkspace: !!uiWorkspace,
        })
        return
      }
      // The capability probe talks to the composed backend through this
      // service (list is served by browse alone), so the state module needs
      // the handle before any flow can open.
      pickerState.api = uiWorkspace

      // The standalone session status table is `uiSession:sessionStatus` on
      // current Cordis (dotted `uiSession.sessionStatus` on older hosts).
      // Hosts without that service keep the first-retained-row read.
      hostWalksParentLineage = ['uiSession:sessionStatus', 'uiSession.sessionStatus'].some((name) => {
        try {
          return ctx.get(name) !== undefined
        } catch (error) {
          return false
        }
      })

      // rc.1 context menus. The service is acquired SOFTLY for the same reason
      // as remote.agentPresets: a hard inject would pend the whole bundle
      // forever on a host that lacks it. The bridge is written by the
      // browser seat through browserInjected (a stable getter), so the
      // contribution resolves against the same dialogs and switches the
      // local menu uses.
      let contextMenus = null
      let menuBridge = null
      let menusRegistered = false
      const setMenuBridge = (bridge) => { menuBridge = bridge }

      // The OFFICIAL browser's own dictionary (NS 'workspace'), bound so the
      // context menu COPY follows upstream wording automatically — the menu
      // mirrors the official row menus item-for-item (Rows.tsx), and this
      // way upstream rewording lands here without a plugin release. Falls
      // back to this plugin's aligned dictionary when bind fails.
      let officialT = null
      try { officialT = ctx.locale.bind('workspace') } catch { officialT = null }

      // v0.32.2: the agent-preset face — {list, select} over the same remote
      // channels the official hero preset chip uses. Root cause of the hidden
      // menu row, straight from the dsh 0.2.1 source (cordis 4.0.5): 'remote'
      // is a fiber service provided by the api-gateway bundle, and
      // 'remote.agentPresets' is a NAMESPACE service installed by api-remotes
      // ($mount) on its own child fiber. `ctx.remote` resolves through the
      // property chain only along the reading fiber's ancestry — v0.32.1
      // probed it from a fiber outside that subtree, the chain threw, and the
      // row hid; v0.32.0's strict ctx.get ran before the gateway went ACTIVE
      // and read undefined. The fix keeps NO hard inject (the optional-service
      // lesson: a service the host lacks would pend this bundle forever):
      // probe synchronously for the common case, then WAIT with a soft
      // ctx.inject child fiber that fires once the two services go ACTIVE —
      // or pends harmlessly forever on hosts without them. The face reaches
      // the sidebar as a stable GETTER prop (see browserInjected) because the
      // slot renderer caches the inject result per entry and would otherwise
      // bake in a null until the entry re-registers.
      let presetFace = null
      const presetFaceReady = (candidate) => candidate
        && typeof candidate.list === 'function' && typeof candidate.select === 'function'
      const buildPresetFace = (agentPresets) => ({
        // readRoster mirror: a gateway hiccup
        // ('gateway/invocation-unavailable') maps to an EMPTY roster,
        // exactly like the official selector does; every other failure
        // surfaces with its message.
        list: async () => {
          try {
            const result = await agentPresets.list()
            if (result && result.ok) return { ok: true, presets: (result.value && result.value.presets) || [] }
            const code = result && result.error ? result.error.code : undefined
            if (code === 'gateway/invocation-unavailable') return { ok: true, presets: [] }
            return { ok: false, error: result && result.error ? result.error.message : 'preset roster read failed' }
          } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) }
          }
        },
        // seat-store apply() mirror: a refusal carries the host's reason
        // (error.details.reason when present); the outer call can throw,
        // so a throw folds into the same {ok:false} shape.
        select: async (sessionId, presetId) => {
          try {
            const result = await agentPresets.select(sessionId, presetId)
            if (result && result.ok) return { ok: true }
            const details = result && result.error ? result.error.details : undefined
            const reason = details && typeof details.reason === 'string'
              ? details.reason
              : (result && result.error ? result.error.message : 'preset select failed')
            return { ok: false, refusal: reason }
          } catch (error) {
            return { ok: false, refusal: error instanceof Error ? error.message : String(error) }
          }
        },
      })
      const findAgentPresets = (context) => {
        if (!context) return null
        for (const name of ['remote:agentPresets', 'remote.agentPresets']) {
          try {
            const service = typeof context.get === 'function' ? context.get(name) : undefined
            if (presetFaceReady(service)) return service
          } catch { /* provider not active yet */ }
        }
        for (const read of [() => context.get('remote'), () => context.remote]) {
          try {
            const remote = read()
            if (remote && presetFaceReady(remote.agentPresets)) return remote.agentPresets
          } catch { /* this fiber cannot reach the property chain */ }
        }
        return null
      }
      try {
        const agentPresets = findAgentPresets(ctx)
        if (agentPresets) presetFace = buildPresetFace(agentPresets)
      } catch (presetFaceError) {
        console.warn('[dsh-better-workspace] agent-preset face unavailable', presetFaceError)
        presetFace = null
      }
      if (!presetFace && ctx && typeof ctx.inject === 'function') {
        // Late arrival: soft child fibers for the colon service and its dotted
        // alias. Hosts that never mount the provider leave them pending.
        for (const serviceName of ['remote:agentPresets', 'remote.agentPresets']) {
          try {
            ctx.inject([serviceName], (fctx) => {
              if (presetFace) return
              try {
                const agentPresets = findAgentPresets(fctx)
                if (presetFaceReady(agentPresets)) {
                  presetFace = buildPresetFace(agentPresets)
                  console.info('[dsh-better-workspace] agent-preset face ready (late arrival)')
                }
              } catch (lateError) {
                console.warn('[dsh-better-workspace] agent-preset late face failed', lateError)
              }
            })
          } catch (injectError) {
            console.warn('[dsh-better-workspace] agent-preset soft inject failed', injectError)
          }
        }
      }

      // The official shared menu owns session/workspace rows from alpha.3 on.
      // The built-in contributions cover pin/rename/fork/copy/archive and
      // workspace rename/delete; these two bring the bw-only verbs (name
      // groups, Customize appearance, the workspace default preset) after
      // them. The first extra carries the separator, so the popup keeps the
      // same grouping the retired local menu had.
      const withMenuSeparator = (actions) => actions.map((action, index) => index === 0
        ? Object.assign({}, action, { separatorBefore: true })
        : action)
      const registerContextMenus = (menus) => {
        if (!menus || menusRegistered) return
        if (typeof menus.register !== 'function' || typeof menus.open !== 'function') return
        menusRegistered = true
        const sessionExtras = {
          id: 'bw-session-extras',
          target: 'session',
          order: 700,
          resolve: (target) => {
            const bridge = menuBridge
            if (!bridge) return []
            const title = String((target && target.displayTitle) || '')
            const actions = []
            if (bridge.slashes && bridge.slashes.session) {
              actions.push({
                id: 'bw-move-group',
                label: bridge.label('menu.moveToGroup'),
                run: () => bridge.moveGroup('session', { id: target.sessionId, title }),
              })
            }
            // Membership, not title text, decides whether "leave group" applies.
            if (sessionGroupIdOf(getGroupState(), target.sessionId)) {
              actions.push({
                id: 'bw-move-out',
                label: bridge.label('menu.moveOutGroup'),
                run: () => bridge.moveOut({ id: target.sessionId, title }),
              })
            }
            // Selection verb (v0.44.0, issue #29): sessions are the only rows
            // a batch can carry, so this rides the session contribution.
            if (bridge.toggleSelect) {
              const picked = !!(bridge.selectedIn && bridge.selectedIn(target.sessionId))
              actions.push({
                id: 'bw-select',
                label: bridge.label(picked ? 'batch.deselect' : 'batch.select'),
                run: () => bridge.toggleSelect(target.sessionId),
              })
            }
            actions.push({
              id: 'bw-customize',
              label: bridge.label('custom.title'),
              run: () => bridge.customize('session', { id: target.sessionId, title }),
            })
            return withMenuSeparator(actions)
          },
        }
        const workspaceExtras = {
          id: 'bw-workspace-extras',
          target: 'workspace',
          order: 700,
          resolve: (target) => {
            const bridge = menuBridge
            if (!bridge) return []
            const title = String((target && target.displayTitle) || '')
            const payload = { workspaceId: target.workspaceId, path: target.path, title, leaf: title }
            const actions = []
            if (bridge.slashes && bridge.slashes.workspace) {
              actions.push({
                id: 'bw-move-group',
                label: bridge.label('menu.moveToGroup'),
                run: () => bridge.moveGroup('workspace', payload),
              })
            }
            // A submenu, not four top-level rows: the official shared menu
            // only sees this plugin's contribution, so the workspace verb
            // block stays short while the four archive modes are one level
            // deeper. The check mark lives in the label because a shared
            // contextMenus action has no selectedIds channel.
            const archive = bridge.archiveOptions && bridge.archiveOptions(target.workspaceId)
            if (archive && archive.length > 0) {
              actions.push({
                id: 'bw-archive-filter',
                label: bridge.label('menu.archiveFilter'),
                children: archive.map((option) => ({
                  id: option.id,
                  label: option.label,
                  run: () => bridge.setArchiveFilter(target.workspaceId, option.value),
                })),
              })
            }
            actions.push({
              id: 'bw-customize',
              label: bridge.label('custom.title'),
              run: () => bridge.customize('workspace', payload),
            })
            if (bridge.hasPreset && bridge.hasPreset()) {
              actions.push({
                id: 'bw-ws-preset',
                label: bridge.label('menu.workspacePreset'),
                run: () => bridge.workspacePreset(payload),
              })
            }
            return withMenuSeparator(actions)
          },
        }
        try {
          ctx.effect(() => {
            const disposers = []
            try { disposers.push(menus.register(sessionExtras)) } catch (registerError) {
              console.warn('[dsh-better-workspace] session context menu registration failed', registerError)
            }
            try { disposers.push(menus.register(workspaceExtras)) } catch (registerError) {
              console.warn('[dsh-better-workspace] workspace context menu registration failed', registerError)
            }
            return () => {
              for (const dispose of disposers) {
                try { dispose() } catch { /* already withdrawn */ }
              }
            }
          }, 'better-workspace: context menu contributions')
        } catch (effectError) {
          console.warn('[dsh-better-workspace] context menu effect failed', effectError)
        }
      }
      const adoptContextMenus = (candidate) => {
        if (!candidate || typeof candidate.register !== 'function' || typeof candidate.open !== 'function') return
        const changed = contextMenus !== candidate
        contextMenus = candidate
        registerContextMenus(candidate)
        if (changed) notifyMenuFace()
      }
      try { adoptContextMenus(ctx.get('contextMenus')) } catch (contextMenuProbeError) {
        console.warn('[dsh-better-workspace] context menu probe failed', contextMenuProbeError)
      }
      if (!contextMenus && ctx && typeof ctx.inject === 'function') {
        // Late arrival: the shared menu service mounts after this bundle on
        // some boots. A soft child fiber waits for it; if the service never
        // appears the fiber stays pending and the local menu stays in charge.
        try {
          ctx.inject(['contextMenus'], (fctx) => {
            try { adoptContextMenus(fctx && fctx.contextMenus) } catch (lateError) {
              console.warn('[dsh-better-workspace] context menu late face failed', lateError)
            }
          })
        } catch (injectError) {
          console.warn('[dsh-better-workspace] context menu soft inject failed', injectError)
        }
      }

      if (localeTables && ctx.locale && typeof ctx.locale.register === 'function') {
        ctx.effect(() => {
          try {
            return ctx.locale.register(NS, Object.assign({ zh: localeTables.zh, en: localeTables.en }, localeTables.LOCALES))
          } catch (localeError) {
            console.warn('[dsh-better-workspace] dictionary registration failed', localeError)
            return () => {}
          }
        }, 'better-workspace: dictionaries')
      }

      const contentSearch = typeof sessions.searchStream === 'function'
        ? (request, signal) => sessions.searchStream(request, signal)
        : null
      // Rename performance (issue #14): sessions.using retains the session and
      // awaits reference.ready FIRST, so renaming a closed 5MB row stalled ~6s
      // loading its whole history just to send a 20ms rename RPC (the rename
      // itself is independent of the transcript). Tiered, cheapest first:
      //
      // 1. Open session → borrow binding directly. binding(id) only sees
      //    retained scopes, so "a binding comes back" IS the open test. Same
      //    SessionBinding object the using path borrows, so title projection
      //    and list refresh behave exactly the same.
      // 2. Closed session → PRIVATE BRIDGE: sessions.manager.rename(id, title)
      //    is "Rename a Session ... without opening its history"
      //    (manager.ts:578). `manager` is a TS-private field of ClientSessions
      //    (service.d.ts:105), not part of ISessions; it is reachable at
      //    runtime, so this tier is feature-probed. It is kept because the
      //    public using() path below loads the whole history first (multi-second
      //    on a large closed session). This is the plugin's ONLY private-API
      //    reach; if the host ever stops exposing the field, tier 3 still
      //    renames correctly (just slower).
      // 3. Fallback → sessions.using with an explicit source: public, but slow
      //    (loads history). Then fail loud.
      // Fork and open go through the uiWorkspace navigation service: ISessions
      // no longer carries open() at all (navigation belongs to the view owner,
      // replaceMain).
      const renameSession = async (sessionId, title) => {
        const fail = (result) => new Error(result && result.error ? result.error.message : 'session rename failed')
        const binding = typeof sessions.binding === 'function' ? sessions.binding(sessionId) : undefined
        const face = binding ? binding.session : undefined
        if (face && typeof face.rename === 'function') {
          const result = await face.rename(title)
          if (!result || !result.ok) throw fail(result)
          return
        }
        const manager = sessions.manager
        if (manager && typeof manager.rename === 'function') {
          const result = await manager.rename(sessionId, title)
          if (!result || !result.ok) throw fail(result)
          return
        }
        if (typeof sessions.using === 'function') {
          const result = await sessions.using(
            sessionId,
            { source: 'workspaceOperation' },
            (reference) => reference.binding.session.rename(title),
          )
          if (!result || !result.ok) throw fail(result)
          return
        }
        throw new Error('session rename is unavailable on this host')
      }
      const forkSession = (sessionId) => {
        uiWorkspace.forkSession(sessionId)
          .catch(() => { /* keep current selection */ })
      }

      // Host facts for the hover cards (home abbreviation). Same shape the
      // shipped browser injects: the connection's $host snapshot plus a reset
      // listener; absent remote keeps a stable empty snapshot.
      const remote = ctx.get('remote')
      // The host may publish the open-menu state as either the active target
      // or the opener token; wrap whichever exists lazily.
      const contextMenuStoreSource = (field) => ({
        getSnapshot: () => {
          const store = contextMenus && contextMenus[field]
          return store && typeof store.getSnapshot === 'function' ? store.getSnapshot() : null
        },
        subscribe: (listener) => {
          const store = contextMenus && contextMenus[field]
          return store && typeof store.subscribe === 'function' ? store.subscribe(listener) : () => {}
        },
      })
      const contextMenuOpenerSource = contextMenuStoreSource('opener')
      const contextMenuTargetSource = contextMenuStoreSource('active')
      const hostInfoSource = {
        getSnapshot: () => (remote && remote.$host) || {},
        subscribe: (listener) => (typeof ctx.on === 'function' ? ctx.on('connection/reset', listener) : () => {}),
      }
      // Saved environments keyed by environmentId; workspaces reference one
      // through defaultEnvironmentId. Older hosts expose no source.
      const environmentFace = workspaces && workspaces.environments
        && typeof workspaces.environments.getSnapshot === 'function'
        && typeof workspaces.environments.subscribe === 'function'
        ? workspaces.environments
        : null
      const bindNewSessionTab = tab => bindSessionTab(uiWorkspace, workspaces.list, tab)
      const browserInjected = () => ({
        bindNewSessionTab,
        // Official 'workspace' dictionary translate (menu copy follows upstream);
        // null when the bind failed — the menu then uses the aligned bw copy.
        officialT,
        // v0.32.2: the agent-preset face rides a stable GETTER, not a value.
        // The slot renderer caches the inject result per StoredEntry
        // (ui-renderer scoped-slots rootInjectCache), so a value prop would
        // bake in whatever presetFace was at first render — null whenever the
        // remote services arrived after this face was cached, permanently
        // hiding the workspace-preset menu row. The getter reads the apply
        // closure live, so every render and every menu build re-asks; hosts
        // without the service keep returning null, which simply hides the row.
        presetFaceOf: () => presetFace,
        environmentFaceOf: () => environmentFace,
        // rc.1: the shared context-menu service (getter for the same
        // late-arrival reason as presetFaceOf; null while the service is absent,
        // which keeps the local menu) and the live action bridge its contribution
        // reads. The getter is what openCtx probes on every right-click.
        contextMenuFaceOf: () => contextMenus,
        setMenuBridge,
        // Issue #13: the PRIVATE store face — a stable getter like presetFaceOf
        // (the slot renderer caches inject results; keep the same discipline
        // even though this face never changes).
        localStore: () => ({ useStore: useViewStore, actions: viewInstance.actions }),
        // The shipped sidebar's OWN face (dsh 0.1.7-rc.2): the shortcut request
        // channel and the catalog of effective keybindings. Both belong to the
        // entry this seat shadows, so they are read off the ledger and consumed
        // here (see shippedBrowserFaceOf) — otherwise Cmd/Ctrl+K and Cmd/Ctrl+O
        // would be consumed by the shipped command with no consumer left.
        shippedBrowserFace: () => shippedBrowserFaceOf(slots, BetterBrowser),
        // The shipped session-row seat occupants, read off the ledger as a
        // LIST: one reader serves every seat name (session.row.leading /
        // session.row.trailing / row.action / session.row.hover). `inject` is
        // OPTIONAL in the slot contract (ui-slots: register({ inject? })):
        // dsh-session-menu registers leading/hover/row.action with no face at
        // all, and requiring one silently dropped those occupants (issue #30).
        // An entry without a face simply carries no injected props.
        seatEntriesReader: (name) => {
          try {
            const entries = slots.entries(name)
            if (!Array.isArray(entries)) return []
            return entries.map((entry) => {
              if (!entry || !entry.component) return null
              let face = null
              if (typeof entry.inject === 'function') {
                try { face = entry.inject() } catch (error) { face = null }
              }
              let seatT = null
              if (entry.locale && ctx.locale && typeof ctx.locale.bind === 'function') {
                try { seatT = ctx.locale.bind(entry.locale) } catch (error) { seatT = null }
              }
              return { component: entry.component, face, t: seatT, module: typeof entry.module === 'string' ? entry.module : '' }
            }).filter(Boolean)
          } catch (error) {
            return []
          }
        },
        startSession: (workspaceId) => { uiWorkspace.startSession(workspaceId) },
        open: (sessionId) => { uiWorkspace.openSession(sessionId) },
        contentSearch,
        renameSession,
        forkSession,
        renameWorkspace: (workspaceId, title) => workspaces.rename(workspaceId, title),
        editProject: typeof uiWorkspace.editProject === 'function'
          ? (workspaceId) => uiWorkspace.editProject(workspaceId)
          : undefined,
        deleteWorkspace: (workspaceId) => workspaces.delete(workspaceId),
        insertWorkspaceBefore: typeof workspaces.insertBefore === 'function'
          ? (workspaceId, beforeWorkspaceId) => workspaces.insertBefore(workspaceId, beforeWorkspaceId)
          : undefined,
        // Official contract exposes session reorder through the WORKSPACES
        // service (see dsh ui-workspace client index.ts); feature-probed so a
        // service without it degrades to "group-move only" instead of a TypeError.
        insertSessionBefore: typeof workspaces.insertSessionBefore === 'function'
          ? (workspaceId, sessionId, beforeSessionId) => workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId)
          : undefined,
        // options rides through for the rc.1 stop-and-archive hop; a service
        // without that option simply never receives a second argument.
        archiveSession: (sessionId, options) => uiWorkspace.archiveSession(sessionId, options),
        archiveSessionGroup: typeof uiWorkspace.archiveSession === 'function' && workspaces.list?.getSnapshot ? (workspaceId, root, ids) =>
          archiveGroupMembers(ids, id => {
            const snapshot = workspaces.list.getSnapshot()
            const workspace = snapshot.items.find(item => item.workspaceId === workspaceId)
            return groupArchiveIds(getGroupState(), workspace, root, new Set(snapshot.archivedSessionIds)).includes(id)
          }, id => uiWorkspace.archiveSession(id)) : undefined,
        // alpha.4: one Verb archives every unarchived Session of a workspace.
        // The service lives here because BetterBrowser has no uiWorkspace.
        archiveAllSessions: typeof uiWorkspace.archiveAllSessions === 'function'
          ? (workspaceId) => uiWorkspace.archiveAllSessions(workspaceId)
          : undefined,
        pinSession: typeof uiWorkspace.pinSession === 'function' ? (sessionId) => uiWorkspace.pinSession(sessionId) : undefined,
        unpinSession: typeof uiWorkspace.unpinSession === 'function' ? (sessionId) => uiWorkspace.unpinSession(sessionId) : undefined,
        unarchiveSession: typeof uiWorkspace.unarchiveSession === 'function' ? (sessionId) => uiWorkspace.unarchiveSession(sessionId) : undefined,
        createWorkspace: (input) => workspaces.create(input),
        // Issue #20: a workspace with no standing blank needs the official
        // blank path, which writes workspace membership and reveals the new
        // row. The service lives in this apply() scope, so expose it through
        // the same injection face as the other browser actions.
        openWorkspace: (workspaceId, beforeOpen, options) => uiWorkspace.openWorkspace(workspaceId, beforeOpen, options),
        pickDirectory: () => uiWorkspace.pickDirectory(),
        // Browse-side primitives: the in-app dialog needs them whenever the
        // Host composes the browse backend instead of the OS chooser.
        listDirectory: (path, signal) => uiWorkspace.listDirectory(path, signal),
        createDirectory: (path, name) => uiWorkspace.createDirectory(path, name),
        // v0.28.0: the shipped occupant's ledger entry for the SIDEBAR flow
        // hole (same read as the hero one, v0.22.0). The browse surface
        // registers into both holes, so its in-app dialog renders from the
        // sidebar too; a native entry read this way is renderless and would
        // only re-run the OS chooser the native branch already drives
        // directly, so the browse probe keeps choosing the path.
        sidebarFlowEntry: () => {
          try {
            const list = slots.entries('sidebar.workspaces.directoryFlow')
            const entry = Array.isArray(list) && list.length > 0 ? list[0] : null
            return entry && entry.component ? entry : null
          } catch (error) {
            return null
          }
        },
        hooks: {
          directoryFlow: flowSource(slots, 'sidebar.workspaces.directoryFlow'),
          hostInfo: hostInfoSource,
          contextMenuOpener: contextMenuOpenerSource,
          contextMenuTarget: contextMenuTargetSource,
        },
      })


      // Registration helper: a thrown register (semantics drift, vanishing
      // hole declaration mid-transition) degrades this one seat, never the
      // plugin fiber. Slot entries must NOT be wrapped in our inner
      // QuietBoundary: host ui-renderer already wraps every entry in its own
      // SlotErrorBoundary with abdicate=true (shadowing slots fall back to the
      // next live entry, e.g. official WorkspaceBrowser). Swallowing errors
      // inside QuietBoundary keeps state.failed=true locally and never reports
      // abdication, leaving an occupied blank slot even across restarts
      // (v0.60.0 blank-sidebar incident).
      const guarded = (slotKey, options, component) => () => {
        try {
          return slots.register(options, component)
        } catch (registerError) {
          console.warn('[dsh-better-workspace] register skipped for ' + slotKey, registerError)
          return undefined
        }
      }

      // The shipped entries retain both directory-flow declarations in either mode.

      // One shared store handle: the browser and the settings page must see the
      // same persisted state (expansion, folder list, prefs, styling).
      const viewStore = createViewStore()
      // Use our own stable instance even inside a third-party wrapper with a different store.
      const viewInstance = viewStore.create()
      let snapshot, resolved, defaults
      const viewSnapshot = () => {
        const state = viewInstance.getSnapshot()
        if (snapshot !== state) {
          defaults ??= nativeViewDefaults(slots)
          resolved = resolvedView(state, defaults)
          snapshot = state
        }
        return resolved
      }
      const useViewStore = typeof React.useSyncExternalStore === 'function'
        ? (selector) => React.useSyncExternalStore(
          viewInstance.subscribe,
          () => { try { return selector(viewSnapshot()) } catch (error) { return undefined } })
        : null

      // Cold-restart title fallback (see the title-cache block). Hydration
      // reads localStorage synchronously here, before the first render, so a
      // restart's first tree already shows every remembered title.
      loadTitleCache()
      titleCacheRef = {
        getSnapshot: () => titleCache,
        rememberAllTitles,
        // Manual renames rewrite the cached baseline to the typed title so a
        // cold restart cannot resurrect the previous one; legacy display
        // fields left by older grafting builds are dropped here too.
        forgetDisplay: (id, title) => {
          const next = typeof title === 'string' ? title : undefined
          const entry = titleCache.byId[id]
          if (!entry) {
            if (next === undefined) return false
            titleCache.byId[id] = { title: next, at: Date.now() }
            scheduleTitleSave()
            return true
          }
          let changed = false
          if (entry.display !== undefined) { delete entry.display; changed = true }
          if (next !== undefined && entry.title !== next) { entry.title = next; entry.at = Date.now(); changed = true }
          if (changed) scheduleTitleSave()
          return changed
        },
      }

      // One ConfigForm per live profile entry is the rc.1 settings channel
      // (getSnapshot/set/subscribe). Values persist in THIS
      // profile's patch. The form id is the Host plugin entry id — the
      // cordis.patch.yml row id 'better-workspace', not the package name.
      prefsScopeRef = null
      try {
        if (ctx.inject) {
          ctx.inject(['configForms'], (fctx) => {
            try {
              const forms = fctx && fctx.configForms
              if (forms && typeof forms.get === 'function') {
                prefsScopeRef = forms.get('better-workspace')
              }
            } catch (error) {
              console.warn('[dsh-better-workspace] configForms acquisition failed', error)
            }
          })
        }
      } catch (error) {
        console.warn('[dsh-better-workspace] configForms wiring failed', error)
      }

      const enhanced = (...args) => () => watchWorkspaceMode(viewInstance, guarded(...args))
      if (useViewStore && typeof ui.Modal === 'function') {
        slots.inject('shell.overlay', enhanced(
          'shell.overlay',
          {
            name: 'shell.overlay', id: 'better-workspace.new-session-group', locale: NS,
            inject: () => ({ localStore: () => ({ useStore: useViewStore, actions: viewInstance.actions }) }),
          },
          NewSessionGrouping,
        ))
      }

      // Third-party configuration lives on the Plugins panel's bundle page:
      // plugins.bundle.config, keyed by PACKAGE name and rendered with
      // view: 'page'. This is the only settings seat.
      slots.inject('plugins.bundle.config', guarded(
        'plugins.bundle.config',
        {
          name: 'plugins.bundle.config',
          key: 'dsh-better-workspace',
          locale: NS,
          store: viewStore,
          // Read the same private view instance as the browser.
          inject: () => ({ localStore: () => ({ useStore: useViewStore, actions: viewInstance.actions }) }),
        },
        BetterWorkspacePluginCard,
      ))

      // Only enhanced mode occupies the two single slots. DSH retains its directory flows.
      slots.inject('sidebar.workspaces', enhanced(
        'sidebar.workspaces',
        {
          name: 'sidebar.workspaces',
          priority: -1,
          store: viewStore,
          inject: browserInjected,
          locale: NS,
        },
        BetterBrowser,
      ))

      if (typeof ui.Menu === 'function') {
        const heroInjected = () => ({
          useWorkspaceView: useViewStore,
          createWorkspace: (input) => workspaces.create(input),
          environmentFaceOf: () => environmentFace,
          officialT,
          /**
           * The shipped occupant's ledger entry for the hero flow hole: the
           * renderer picks the lowest-priority live entry, and so does this
           * read (entries arrive priority-sorted). Best-effort by design — a
           * host that hides the ledger costs the add action, never the picker.
           */
          heroFlowEntry: () => {
            try {
              const list = slots.entries(HERO_FLOW_HOLE)
              const entry = Array.isArray(list) && list.length > 0 ? list[0] : null
              return entry && entry.component ? entry : null
            } catch (error) {
              return null
            }
          },
          hooks: { directoryFlow: flowSource(slots, HERO_FLOW_HOLE) },
        })
        slots.inject('conversation.hero.workspace', enhanced(
          'conversation.hero.workspace',
          {
            name: 'conversation.hero.workspace',
            priority: -1,
            store: viewStore,
            inject: heroInjected,
            locale: NS,
          },
          HeroWorkspacePicker,
        ))
      }
    }

    return {
      name: 'dsh-better-workspace',
      // The list stays at the five services guaranteed on this host
      // generation (a hard inject of anything optional pends this whole
      // bundle forever). 'remote' + 'remote.agentPresets' are acquired SOFTLY
      // inside apply: a synchronous probe plus a ctx.inject child fiber that
      // waits for their ACTIVE transition (see the agent-preset face block).
      inject: ['slots', 'sessions', 'workspaces', 'locale', 'uiWorkspace'],
      apply,
    }
  },
})
