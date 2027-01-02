# Changelog

## v1.2.0 — 2027-01-02

**feat**

- 默认隐藏工作区和会话行尾的「…」按钮，给标题留出更多空间。右键菜单、新建会话、归档和置顶不变。可在「外观」中开启“显示行尾「…」按钮”。

[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v1.2.0)

## v1.1.0 — 2027-01-02

**feat**

- 切换到亮灯的工作区或分组标签时，自动打开失败、待处理或未读完成的会话（依次优先，同级选最近更新）。跳过进行中；搜索中、全部、重复点击或关闭标签灯时仅保留原行为。
- 设置 → 外观可关闭自动打开，默认开启。仅点击时触发，不因新消息或刷新跳转。

[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v1.1.0)

## v1.0.1 — 2027-01-02

**fix**

- **树状会话呼吸灯放回行首预留槽（只替换槽内内容），平铺保留左上角角标（用户 m00168 拍板）**：
  - 背景：v0.61.7 为解决平铺行插灯把标题推右，把所有会话状态灯一律改为 `top:0` 左上角角标。实测截图发现两个问题：① 左上角角标的灯心距行顶仅 4.5px，比 32px 行内垂直居中的文字中线高 11.5px，在未高亮行上左上角没有可见边框可依附，灯心和 7px 光晕紧贴/渗入上一行高亮框底边，人眼会把下面那行的灯误认成上一行（如高亮的当前空白「新会话」）的角标；② 非平铺行本来就为对齐表头预留了 16px 行首槽（`reserveLeading`），灯被抽走后槽位在灰框左部空着，所以用户觉得「这边很空」。
  - 改动（`SessionRow`）：新增 `slotLamp`（`ongoing` 为 `ongoingBreathDot(E, 'bw-row-slot-light')` 灰白呼吸灯，替代官方转圈环；待处理/未读/失败为 `ui.StateDot` `size:10` + 类 `bw-row-slot-light`，带同款呼吸色核与光晕）。`slotLampMode = sessionCornerLamp && reserveLeading`：树状有预留槽行把 `slotLamp` 放进 `leadingMarker`（正常 flex 流、槽内居中，`cornerLamp = null`），空闲行仍走 `markNode` / 16px `leadingSpacer`，所有同层标题左缘完全一致；位置与缩进完全由原生行 `padding-inline-start`（`--bw-indent = depth*12px`）决定，深嵌套无需任何额外偏移公式。无预留槽行（平铺 `groupBy === 'flat'` 与无工作区零散行，`reserveLeading === false`）保留原左上角角标，不占位不推标题。
  - `sessionCornerLamp = false`（「还原 DSH 默认」）语义不变：两种视图都恢复纯官方行内 `ui.StateDot`（进行中官方旋转环），无角标、无自绘呼吸灯。设置项更名「会话呼吸状态灯」，21 门 `settings.sessionCornerLamp(.hint)` 同步说明树状入槽 / 平铺角标分流。
  - CSS：新增 `.bw-session-row .bw-row-slot-light` 基础规则（`position:relative; width:10px; height:10px; background:transparent; pointer-events:none`），并把 `.bw-session-row .bw-row-slot-light:not(.bw-ongoing-dot)` 加入既有 `bw-status-halo-breathe` / `bw-status-core-breathe` 选择器（沿用放大 `::before` 径向渐变 + 纯 `opacity` 动画，无 `filter`、无方形边界、遵守 `prefers-reduced-motion`）。
- **下排状态筛选胶囊选中时隐藏自身右上角状态灯（用户 m00305 明确要求，与上方工作区胶囊同逻辑）**：
  - `WorkspaceFilters` 状态灯条件加 `!active`：选中的「未读 / 待处理 / 进行中 / 失败」胶囊不再亮自己的灯（已经选中该筛选，下方就是对应会话）；其他未选中筛选胶囊照常亮，「全部」照旧不亮。
  - **下方会话行的状态灯完全不受筛选选中影响**，该亮还是亮；选中胶囊的 `aria-label` 与悬停提示仍保留 `名称 (数量)`，信息不丢。21 门 `settings.filterStatusLights.hint` 同步补充说明。
- **验证记录**：
  - 全量测试 `node --test` **285 项（284 pass / 0 fail / 1 skip）**：新增 `tests/session-lamp-placement.mjs`（6 项，直接执行 `SessionRow` 灯位决策切片验证树状四态入槽、空闲槽位一致、座位互斥、平铺保留角标、还原 DSH 默认、CSS 无 filter 且呼吸动画齐全），更新 `tests/smoke.mjs` 与 `tests/workspace-tabs.mjs`（含五档筛选逐一选中只灭自身灯、未选中与下方会话灯照亮的矩阵断言）。
  - 隔离真机（独立临时 `DSH_HOME` + 独立发布版 `@deepseek-ai/dsh@0.4.1-alpha.2` + 独立端口 2081 + 无头 Chrome，只通过官方控制器创建 15 个真实落盘会话并改名，测试夹具插件仅向 `uiSession:sessionStatus` 注入 running/pending/unread/failed 状态位）：**24/24 断言全过、0 未捕获 pageerror**。实测：树状所有亮灯行灯心相对槽心与行中线偏差均 **0px**；`0 / 12 / 24 / 36px` 四层缩进的灯心 X 精确按 `28 → 40 → 52 → 64`（每层 +12px）排布，同层有灯与无灯标题左缘完全一致；点选「进行中」时只有它自身灯灭，未读/待处理/失败灯亮、下方 4 行运行中会话灯照常亮；平铺切回左上角角标（`position:absolute`、11 盏灯、全部标题左缘差 0px）；还原 DSH 默认恢复官方旋转环行内灯。

## v1.0.0 — 2027-01-02

**fix**

- **「排序方式 / 会话排序」只影响会话排序，不再改变工作区、分组或上方胶囊的顺序（用户 m01326 明确要求，与 DSH 原生一致）**：
  - 根因：此前把会话排序选项 `orderBy === 'updated'`（最近更新）接到了工作区层——通过 `orderWorkspaceTreeByRecency` 重排整棵 `tree`（上方工作区 / 分组胶囊从 `tree` 派生所以跟着变）和平铺分支的 `flatWorkspaces`，同时用 `recencyReorderBlocked` 在「最近更新」下禁止了工作区 / 分组的同容器手动拖拽排序；此外拖动胶囊触发 `onTabReorderStart` 还会强写 `setOrderBy('manual')` 改掉会话排序设置。
  - 对照 DSH 官方 `tree.ts` / `WorkspaceBrowser.tsx`：官方 `orderBy`（SessionOrderBy）只决定**会话**在工作区 / 平铺列表内的排列顺序，工作区顺序来自官方 registry / 手动序、分组顺序来自宿主持久化 group store。
  - 修复：
    - `tree` 恒等于 `buildTree(items, mode, wsFolders, folderOrderMap, groups)` 的手动 / 注册顺序，删除驱动工作区活动时间的 `workspaceActivityAt`；平铺工作区分支恒用 `const flatWorkspaces = items || []`——无论「排序方式」选哪个，工作区、分组和上方胶囊顺序都保持稳定不变。
    - 删除 `recencyReorderBlocked` 及其在工作区 / 文件夹拖拽悬停与 drop 中的所有拦截（含文件夹边缘 drop 不再因 `orderBy === 'updated'` 拒绝），工作区与分组的拖拽排序在任何「排序方式」下都可用。
    - `onTabReorderStart` 改为空操作：拖动工作区 / 分组胶囊**不再改动会话的排序方式设置**。
    - 会话本身排序行为完整保留：工作区内会话与平铺会话列表在「最近更新」下仍按最近活跃时间从新到旧排列，置顶会话仍排前面。
    - 设置页标签更名「**会话排序**」（`settings.orderBy` 与 `viewOptions.orderBy` 同步），21 门语言词典同步更新标签与说明（hint 明确写出「只影响会话排序，不影响工作区和分组顺序」）。
- **修复高亮框之间太挤、几乎贴死的间距问题（用户 m01322 / m01324 反馈「两个中间这么挤，dsh 原生是有缝隙的」）**：
  - 根因：会话行在外层被官方 `ui.HoverCard` 包了一层 `display: block` 的 `<span>`，而旧样式只写了 `.bw-list > .bw-row + .bw-row`（只匹配 `.bw-list` 的直接 `.bw-row` 子元素）——中间隔着 `<span>` 时选择器完全匹配不上，相邻高亮行的 `margin-top` 变成 0，灰色高亮块直接首尾贴死。
  - 对照官方 `WorkspaceBrowser.module.css` 原生规则（`.groupSection > * { margin-top: 2px }`，32px 行高配 2px 缝隙 = 34px 行距），改为 `.bw-tree .bw-list > * + * { margin-top: 2px }`（匹配列表任意相邻直接子节点，无论是否包在 HoverCard 里），所有密度模式下相邻行之间都有稳定 2px 可见缝隙。
- **验证记录**：
  - `npm test` 279 项全绿（278 pass / 0 fail / 1 skip）：新增 `tests/orderby-session-only.mjs` 断言 `BetterBrowser` 内零工作区 recency 重排 / 零拖拽拦截 / 拖胶囊不改会话 `orderBy`、会话仍按 `orderBy` 排，以及新行距 CSS 选择器生效；更新 `tests/smoke.mjs` 中原工作区 recency 接线断言为反向断言。
  - 真实 Chromium（官方 `StateDot.module.css` + 插件 `CSS_TEXT`）按真实 DOM（`.bw-list` 内放 `<span style='position:relative;display:block'>` HoverCard 包裹层与裸行混排）实测：四行高度均为 `32px`、相邻高亮框垂直缝隙 `gaps = [2, 2, 2]`（精确 2px，零重叠）、行距 `pitch = 34px`，同时保持树顶 8px 留白让首行呼吸灯光晕完整不裁。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v1.0.0

## v0.61.10 — 2027-01-02

**fix**

- **打开「插件」「自动化任务」等非会话面板时取消侧栏当前会话高亮，与 DSH 原生一致（用户 m01225 反馈）**：
  - 官方 `ui-workspace/WorkspaceBrowser.tsx` 的标准逻辑是通过全局标准 hook `usePanelInfo(info => info.activePanelId !== null)` 计算 `panelActive`；一旦非会话面板（插件、自动化任务等）覆盖了会话主视图，传给会话行的选中 ID 即为 `undefined`，不再保留会话行高亮。
  - 本插件对齐同一标准 hook：在 `BetterBrowser` 顶层（所有 early return 之前）无条件调用 `usePanelInfoHook`（宿主未提供 `usePanelInfo` 时用 `useNoPanelInfo` 回退执行 selector，保证 hook 调用顺序稳定），selector 为 `info => !!(info && info.activePanelId != null)`（布尔返回值对 `useSyncExternalStore` 订阅稳定）。
  - 派生 `highlightId = panelActive ? undefined : currentId`，**仅用于高亮显示**：会话行 `current`（`!!highlightId && highlightId === session.id`，同时联动关掉 `aria-current` 与高亮类）、工作区行 `currentInside` 及祖先工作区 / 文件夹高亮辅助函数（`wsHasCurrent` / `subHasCurrent` / `nodeHoldsCurrent` / `currentWsPath`）。
  - **可见性逻辑绝不误伤**：`currentId` 原始值照旧传给 `sessionVisible`、`filterSessionsByAge`、`limitSessionsForRender`、置顶/最近更新排序豁免等——打开插件面板不会把当前空白草稿会话隐藏、也不会破坏会话预览名额豁免；切回会话视图时高亮立即恢复。
- **修复最上面一行会话角标呼吸灯光晕顶部被截平的小 bug（用户 m01256 反馈）**：
  - 根因：左上角角标灯 `top: 0`，柔光画在 `::before` 伪元素上向外扩展 7px（`inset: -7px`），而 `.bw-tree` 本身是滚动容器（`overflow-y: auto`）且 `.bw-root > .bw-tree` 原顶部 padding 为 `0`——第一行紧贴滚动框顶边，光晕向上超出的 7px 被容器顶边硬裁成平头。
  - 修复：`.bw-root > .bw-tree` 上内边距从 `0` 改为 `8px`（左右内边距和底部 `16px` 保持不变，行间间距不变、标题左缘不变），首行灯上方留出 8px 空间，7px 光晕在到达容器顶边前已自然渐隐到背景色，所有颜色（绿 / 琥珀 / 红 / 灰白）的左上角呼吸灯光晕在首行都完整不裁切。
- **验证记录**：
  - `npm test` 276 项全绿（275 pass / 0 fail / 1 skip）：新增 `tests/panel-highlight.mjs` 断言高亮与可见性分离、hook 在 early return 之前、`activePanelId` 开 / 关 selector 行为及首行光晕顶部留白；同步更新 `tests/native-header.mjs` 对 `.bw-root>.bw-tree` padding 的断言。
  - 真实 Chromium（官方 `StateDot.module.css` + 插件 `CSS_TEXT`）光晕峰值像素实测：第一行灯上方从滚动容器顶边到灯核的垂直亮度为 `31（背景 29–30）→ 35 → 39 → 44 → 50 → 55 → 60 → 81（核边）`——容器顶边像素等于纯背景（无平切硬边），灯核上方光晕完整渐隐。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.10

## v0.61.9 — 2027-01-02

**fix**

- **选中态改为「一整块灰色圆角滑块」物理滑到新胶囊（用户 m01113 明确要看灰块移动，而非 v0.61.8 的各自淡入淡出）**：
- 用户反馈：左边布局图标开关能看到一块灰底圆角块明显地滑过去，而上方工作区胶囊和右侧「未读 / 进行中」等胶囊还是直接闪过去。v0.61.8 只给按钮自身加了背景色过渡（淡入淡出），位置不动，看起来并不是灰底块在移动。
- 参照官方 `ui.SegmentedTabs` 的实现方式（绝对定位指示块 + `transform` 过渡，选中按钮自身背景透明）：
- **右侧状态筛选**：新增 `.bw-status-slider` 滑块（`aria-hidden` 的 span，作为 `.bw-status-filter` 末尾额外子节点渲染，不改变 5 个 radio 的子数组结构，也不带 role 因而不影响方向键遍历）。5 个 radio 在 `bw-has-slider` 模式下统一等宽且间距为 0，滑块宽按 1/5 容器宽计算、`transform: translateX(activeIdx * 100%)` 配 `transition: transform 180ms ease`——纯 CSS 公式，无 JS 测量需求、随容器宽度自适应。
- **上方工作区 / 分组胶囊**：新增 `.bw-tab-indicator` 滑块（放在 `.bw-tabs-viewport` 内 `hoverGroup` 之后，保证原视口子节点结构不变，并共享折叠裁剪）。位置按当前选中胶囊矩形相对视口计算（含滚动补偿），通过 `translate3d(x, y, 0)` 加宽高贴合不同宽度、不同行的胶囊。
- **动画时机严格区分**：只有选中胶囊 ID 变化时才给滑块挂 180ms `transform` 和宽高过渡，让灰底从旧胶囊平滑滑向新胶囊；侧栏缩放、标签增删或行高变化时无动画贴合；**拖拽排序期间隐藏滑块并恢复胶囊正常选中底色**，落座后无动画吸附，绝不干扰免长按 1:1 拖拽跟手。
- **单一灰底不叠影**：滑块激活时选中胶囊（含悬停）自身背景和阴影设为透明，只有滑动指示块绘制灰底与内描边；滑块在下、按钮文字在上且滑块不拦截指针，点击、右键、悬停、状态灯与键盘方向键行为完全不变；减少动态效果模式下关闭滑块过渡。
- **异步测量与防过期闭包竞态**：滑块测量严格在异步帧执行，绝不在布局副作用里同步 setState。测试发现并修复了「上一次布局安排的未执行定时器携带旧选中 ID / 拖拽态闭包」导致滑块量到旧胶囊的竞态：现通过 ref 读取最新值并保持回调身份稳定，按几何坐标去重，位置不变绝不触发 setState。
- **验证记录**：
- `npm test` 273 项全绿（272 pass / 0 fail / 1 skip）：覆盖下排滑块位移、上排假时钟测量落位、180ms 滑动过渡与拖拽期间隐藏滑块。
- 真实 Chromium 用 Web Animations API 精确控制动画时间采样全过：① 上方滑块跨行滑动轨迹 0/30/60/90/180ms 实测 (18,19) → (37.9,25.2) → (69.8,35.1) → (90.2,41.5) → (108,47)，X 与 Y 连续移动并精确落点；② 下排「全部 → 未读」横坐标 14 → 23.1 → 37.7 → 47 → 55.2 严格递增并精确落在「未读」；③ 全程选中按钮自身背景透明，只有一块灰底在动。
- Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.9

## v0.61.8 — 2027-01-02

**fix**

- **修复同一工作区图标在上方胶囊和下方树行颜色不一致的 bug（用户 m00943 反馈「颜色咋没统一」）**：
  - 根因：胶囊图标颜色走 `tabIconSpecOf`，没手选色时按 `stableAutoColorTokenOf`（`workspace:<id>` / `group:<id>` 哈希取 `auto:0..12`）上色；而树行图标根本没拿这套颜色，只继承行文字色（无自定义色时是灰字色）或被 `bw-folder-active`（当前会话所在工作区）强制染成主题蓝。于是「测试」胶囊是绿、树行是蓝，`DSH` 胶囊是紫、树行是灰。
  - 修复：新增纯函数 `iconColorOf(key, entry, dark, resolveColor, slotCount)` 作为**唯一取色源**（手动 `styling[key].color` 优先，否则同一个 key 的 `stableAutoColorTokenOf` 自动色槽），`tabIconSpecOf` 非 `all/ungrouped` 分支直接调用它；浏览器侧新增 `treeIconColorOf` 用同一函数和参数计算颜色并以 `iconColor` prop 传给 `WorkspaceRow` 与 `FolderRow`。行组件把颜色只写在图标格 `.bw-folder-cell` 的 `style.color`（`iconColor && !pulse ? { color: iconColor } : undefined`），盖过 `bw-folder-active` 蓝和行继承色，**但绝不写进行根 `custStyle.color`**——树行标题文字保持正常颜色，折叠隐藏状态的 `pulse` 呼吸光效不受影响。分组行与分组胶囊同样同色。
- **左上角会话状态灯再往左挪一点（用户 m00972 反馈「希望能再偏左一点点」）**：
  - `.bw-session-row > .bw-row-corner-light` 的 `inset-inline-start` 从 `calc(var(--bw-indent,0px) + 2px)` 改为 `calc(var(--bw-indent,0px) - 4px)`，向左收 6px 更贴会话行最左角；实测外盒完整落在树可见区域内不裁边，有灯行与无灯行标题左缘仍完全一致。
- **上下两排文字胶囊切换选中加平滑过渡，不再直接闪现（用户 m00998 + m00999 反馈）**：
  - 根因：左边两个布局图标按钮用的是官方 `ui.SegmentedTabs`（自带 `transform 180ms ease` 滑动灰底指示块和 `color 180ms ease`，所以切换有明显中间态）；而上方 `.bw-tab` 胶囊和下方 `.bw-status-filter [role=radio]` 都渲染官方 `ui.Pill`，官方 `Pill.module.css` 本身没有任何 `transition`，本插件也没补，导致点选时灰底直接跳变闪现。
  - 修复：给 `.bw-tabs .bw-tab` 与 `.bw-status-filter [role=radio]` 统一加上 `transition:background-color 180ms ease,color 180ms ease,box-shadow 180ms ease,border-color 180ms ease`（与官方 180ms ease 同节拍）。**刻意不把 `transform` 放进过渡**，`.bw-tab-floating` 保持 `transition:none` 且优先级更高，保证免长按拖拽依旧 1:1 零延迟跟手；补 `@media (prefers-reduced-motion:reduce)` 关闭过渡。
- **验证记录**：
  - `npm test` 270 项全绿（269 pass / 0 fail / 1 skip）：新增 `iconColorOf` 纯函数测试（胶囊与树行同色、分组同色、不写 `styling.color`、手动色优先）及胶囊过渡 / 拖拽零延迟 / 左上角左移静态断言，同步两个 `smoke.mjs` 切片沙箱提供 `treeIconColorOf` stub。
  - 真实 Chromium（官方 `Pill.module.css` + `StateDot.module.css` + 插件 `CSS_TEXT`）实测全过：① 带 `bw-folder-active` 类的当前行图标计算色 `rgb(0,181,75)` 与胶囊图标完全一致，而标题文字保持 `rgb(230,230,230)` 不染；② 左上角灯相对行左 11px（原 17px，精确左移 6px）、`inset-inline-start` 计算值 `8px`（indent 12 − 4）、完整在树边界内，有灯无灯行标题左缘均 `60px`；③ 点击切换后逐帧（`requestAnimationFrame`）采样计算 `background-color` 抓到连续中间值（下排如 alpha `0 → 0.024 → 0.063 → 0.12 → 0.28 → 0.53 → 1`、上排同样存在严格介于 0 和 1 的过渡帧），结束稳定落在 `rgb(67,69,74)`；`transition-property` 不含 `transform`、拖拽浮起态 `transition-property` 为 `none`。临时验证脚本已删除。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.8

## v0.61.7 — 2027-01-02

**feat**

- **会话状态灯默认改为悬浮在每个会话左上角（角标呼吸灯），不再挤开标题；可一键还原 DSH 原生（用户 m00595 + m00639 两次明确要求）**：
  - 用户实测反馈：行内行首插入状态灯会把部分会话的标题往右挤、和上下无灯行错位不美观，要求不管是进行中还是待处理/未读/失败，默认都放到每个会话的左上角显示，并同样提供单独入口变回 DSH 原生。
  - 新增 `prefs.sessionCornerLamp`（默认 `true`，含 `init` 默认值、`!== false` 读取容错与 `sessionCornerLampEnabled` 透传 `SessionRow`）。开启（默认）时，四种非空闲状态统一由 `cornerLamp` 以 `position: absolute` 悬浮在 `.bw-session-row` 左上角（`top:0; inset-inline-start:calc(var(--bw-indent,0px) + 2px)`，9×9 外盒、`pointer-events:none`）：进行中为与上两处同款的**灰白呼吸灯** `ongoingBreathDot(E, 'bw-row-corner-light')`，待处理/未读/失败为官方 `StateDot`（`size: 9`）+ 呼吸柔光。行内 `leadingMarker` 只保留原有非状态类 `markNode`（leading 座位），状态灯**完全不占 flex 行内空间、不触发 `bw-has-leading` 或 `:has(> .bw-row-icon)` 缩进变化**。
  - 设置 → 外观新增独立开关「会话左上角状态灯」（`settings.sessionCornerLamp` + `.hint`，zh/en + 19 门 `LOCALES` 共 21 门词典全部配齐、键集一致）。`reset` 写 `false` 且 `plugin` 为 `false` → 按钮显示「还原 DSH 默认」：点击或关闭开关立即隐藏左上角灯，行首恢复纯官方 `ui.StateDot`（进行中为 DSH 原生环状旋转环，其余为官方实心灯）。
- **状态灯呼吸效果补齐与统一（用户 m00551 反馈「这两个没呼吸效果」）**：
  - 原因：用户圈出的两颗绿灯是 `done`（完成未读）状态的 `StateDot`，胶囊灯的非进行中状态此前完全没有呼吸动画，所以看着是死点；截图那一刻会话恰好刚回复完已从运行态退回完成态。
  - 现将**下排筛选灯、未选中胶囊灯（`.bw-tab-light`）以及左上角角标灯**的非进行中状态（绿 `done` / 琥珀 `warning` / 红 `error`）统一接入同一组呼吸动画：色核 `bw-status-core-breathe`（`opacity: .45 ↔ 1` 明显明暗呼吸）+ 柔光 `bw-status-halo-breathe`（`opacity: 0 ↔ .95`），1.8s `ease-in-out` 同节拍；灰白呼吸灯柔光 `bw-ongoing-halo` 增强到 `0 ↔ .85`。
  - 全部沿用 v0.61.6 的 `::before` 径向渐变光晕（`inset:-7px`、盒内提前 100% 透明）纯 `opacity` 方案，**零方形边界**；`ongoing` 被 `:not` 选择器排除，不会给灰白呼吸灯或原生旋转环误套实心呼吸；选中胶囊依旧不显示灯（v0.61.5 规则不变），`prefers-reduced-motion` 下静止柔和显示。
- **验证记录**：
  - `npm test` 269 项（268 pass / 0 fail / 1 skip）全绿；冒烟断言 21 门词典键集一致、`init().prefs` 含 `sessionCornerLamp: true`、开关与「还原 DSH 默认」绑定；`tests/setting-resets.mjs` 验证外观设置 reset 计数（9→10）与 reset 写 `false` 恢复原生行首灯。
  - 代码切片 + 真实 Chromium 渲染实测（官方 `StateDot.module.css` + 插件 `CSS_TEXT`）：① 默认 `sessionCornerLamp=true` 时四种状态均输出 `bw-row-corner-light`，行内 `leadingMarker` 不塞状态灯；② 空闲、进行中、待处理、未读、失败 5 行实测标题左缘相对行左偏移**全部精确为 `46px`**（完全一致、零挤压错位），左上角灯 `position:absolute`、`9×9` 落在行左上角且右缘远离标题文字；③ 四种灯呼吸动画均生效，`ongoing` 灰白呼吸灯与色灯光晕外圈像素与背景偏差 **0**（无方形边界）；④ `sessionCornerLamp=false` 时 `cornerLamp` 为 `null`、行内精确还原官方 `ui.StateDot`（`ongoing` 旋转环）。临时验证脚本与隔离环境在收尾时清理干净。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.7

## v0.61.6 — 2027-01-02

**fix**

- **消除下方状态灯呼吸光晕的方形边界（用户 m00432 反馈，绿/琥珀/红一并修复）**：
  - 根因：`.bw-status-filter .bw-status-light` 外盒仅 10×10px，旧 `bw-status-breathe` 在外盒上跑 `filter: drop-shadow(...)` 并叠加 `opacity:.68→1`——CSS `filter` 为外盒分配 10×10 的矩形离屏渲染层，3px 模糊半径的光晕被外盒矩形边界截断成方形边缘；同时外盒铺了 `background: var(--dsw-alias-bg-layer-2)` 圆片，`filter: drop-shadow` 会把这层底片也投影并整体变淡。
  - 修复：彻底移除状态灯上的 `filter` 与 `bw-status-breathe`，外盒改 `background: transparent`（去掉底片）；绿（`done`）、琥珀（`warning`）、红（`error`）三色灯统一改为在放大的 `::before`（`inset:-7px`）上绘制 `radial-gradient(circle closest-side, currentColor ... transparent 78%)` 径向渐变光晕（在自身盒子边缘之前已衰减到 100% 全透明），动画只动 `opacity`（光晕 `bw-status-halo-breathe` + 色核 `bw-status-core-breathe`），纯合成器动画、无任何方形层边缘。
  - 灰白呼吸灯同步统一：去掉 `::after` 上的 `box-shadow` 光晕与 `--bw-ongoing-glow`，改为 `::before` 径向渐变柔光只动 `opacity`（`bw-ongoing-halo`），色核 `::after` 只呼吸灰→亮白颜色；浅色主题光晕色 `--bw-ongoing-halo-base` 用 `#8a8a8a` 柔和中性灰，保证在浅底色上也能看到自然渐隐呼吸。
  - 保留全部呼吸动画与 `prefers-reduced-motion` 降级（减少动态偏好下静止显示柔和柔光、不闪动）。
- **验证记录**：
  - `npm test` 269 项（268 pass / 0 fail / 1 skip）全绿；更新单测与冒烟断言：禁止 `bw-status-breathe` / 状态灯规则出现 CSS `filter` 属性 / 外盒不透明底色 / `bw-ongoing-breathe` 含 `box-shadow` 或 `filter`。
  - 真实 Chromium 像素级验证（载入官方 `StateDot.module.css` 原文 + 插件最新 `CSS_TEXT`、官方 `data-state` DOM 结构，DPR=1 精确截图逐像素比对）：绿 / 琥珀 / 红 / 灰白四色灯在深色（`#1d1d20`）与浅色（`#f7f8fa`）两主题下共 **32 项像素断言全过**——44×44 裁切框外圈像素与背景色最大偏差 **0**（零方形边界）、按真实欧氏半径同心环亮度单调衰减至背景（距圆心 9–11px 处与背景差 <1.5）、四个象限角向亮度差仅 0.07–0.22（完全圆形对称）、峰值与谷值呼吸幅度显著。测试进程与临时脚本已清理。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.6

## v0.61.5 — 2027-01-02

**fix**

- **鼠标拖动胶囊免长按、按下移动即跟手（用户手感反馈）**：
  - 鼠标 / 触控笔（`pointerType !== 'touch'`）不再启动长按计时器：左键按住后移动达到 `TAB_MOUSE_DRAG_SLOP_PX = 4` 像素立即激活拖拽并提起胶囊，不再要求静止按住 260ms；`session.lastX/Y` 保留最新指针位置、`grabOffset` 锚定起始按下点，起拖零跳变、1:1 跟手。
  - 原地按住不动不会误起拖（松开仍是普通点击选中胶囊）；右键与 `pointercancel` 依旧不提交。触屏保留 `TAB_LONG_PRESS_MS = 260` 长按与 7px 位移让位滚动（`touch-action: pan-y`），避免手指滑列表误重排。
  - 工作区胶囊与分组胶囊共用同一套 `TabStrip` 手势与手机桌面式 FLIP 避让，「全部」恒首、「未分组」恒尾不变。
- **进行中指示灯统一改灰白呼吸灯，会话行首保留旋转环（用户视觉反馈）**：
  - 工作区 / 分组胶囊右上角与状态筛选「进行中」右上角两处 `ongoing` 灯不再用 `StateDot` 旋转圆环，改由 `ongoingBreathDot` 渲染 `.bw-ongoing-dot`：`::after` 采用与官方实心 StateDot 完全相同的 `inset:20%` 圆核（筛选灯 6px、标签灯 5.4px），颜色在灰（`rgba(156,156,156,.40)`）到亮白（`#f5f5f5`）间 1.8s 呼吸并带柔和白色辉光，适配明暗主题与 `prefers-reduced-motion`。
  - 非进行中状态（未读 `done` 绿、待处理 `warning` 琥珀、失败 `error` 红）仍用官方 `StateDot`，会话行首 `ongoing` 依旧用官方旋转环。21 门 `settings.filterStatusLights.hint` 同步更新为灰白呼吸灯说明。
- **选中的工作区 / 分组胶囊不亮聚合灯（用户反馈避免灯太多）**：
  - 当前选中（`active` / `id === current`）的标签胶囊右上角一律不显示聚合状态灯——红灯、橙灯、绿灯、灰白呼吸灯全不亮，因为已经进入该工作区，下方会话行就能看到具体状态；切回「全部」或其他胶囊时，未选中胶囊的状态灯照常显示。
- **修复「全部」筛选下「进行中」灯不亮、点「进行中」才亮的 bug（用户 m00212 反馈，含四项灯排查）**：
  - 根因：`statusProjection` 的 `if (!search && all && !row.pending && !row.completed) continue` 放在了 `counts` 统计之前；在「全部」非搜索时 `result` 本就预置为完整 `sessions` 数组，该 `continue` 对结果列表毫无作用，唯一效果是把 `completed` 为空的纯运行中行与子代理运行中行跳过计数，使 `counts.running` 恒为 0。
  - 修复：把四项 `counts` 统计移到该展示层跳过之前，未读、待处理、进行中、失败四项灯在任意状态筛选选中时都按同一范围计数。补上纯 `{ running: true }`（不带 `completed:true`）与 `{ subagents }` 夹具回归测试——旧夹具恰好都是 `completed:true` 兼 `running:true` 才掩盖了此问题。
- **下排胶囊背景与上排统一：只有选中的胶囊有灰色背景**：
  - 去掉 `.bw-status-filter`、`.bw-layout`、`.bw-seg` 轨道的 `bg-layer-2` 灰色底轨填充（改 `background: transparent`），未选中状态胶囊直接透出侧栏背景（与上排 `.bw-tab` 一致），只有选中胶囊保留 `button-ghost-active-fill` 灰底与内描边。
- **验证记录**：
  - `npm test` 269 项（268 pass / 0 fail / 1 skip）全绿；新增鼠标免长按 4px 即激活零跳变、原地长按不误拖、触屏长按与滚动让位、灰白呼吸灯 DOM/动画与 `prefers-reduced-motion`、选中胶囊藏灯、纯运行中行计数与「全部」下四灯渲染断言。
  - 隔离实例真机（独立 `DSH_HOME` + 独立 profile + 发布版 `@deepseek-ai/dsh@0.4.1-alpha.2` 独立 CLI + 本地 OpenAI SSE 桩模型制造真实运行 / 完成未读 / 失败状态，真 Chrome 鼠标操作）：**27/27 断言全部通过、0 pageerror**。实测：鼠标移动 6px 在 **10ms** 内提起胶囊且 `translate3d(6px,0px,0) scale(1.06)` 精确跟手；工作区拖序与树顺序一致且刷新后持久；分组胶囊免长按真改序并把新顺序写入宿主 `groups.json`；「全部」选中时同时亮出 `未读 (1)` 绿点、`进行中 (1)` 灰白呼吸灯、`失败 (1)` 红灯，选中 `测试` 时其右上角灯消失、切回「全部」恢复；呼吸灯实测在 `rgba(156,156,156,.4)` 与 `rgba(245,245,245,1)` 间平滑呼吸，`6px×6px` 内核与相邻官方绿点一致，会话行首保留官方旋转环。测试结束后隔离宿主与测试进程树已全部清理，759MB 临时环境已删除，未触碰用户桌面客户端。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.5

## v0.61.4 — 2027-01-02

**fix**

- 移动到分组直接列出当前范围内的分组，无可选分组时提示如何创建。选择按 ID 移动，新建和移动一次提交，名称中的斜杠保留原样。
- 新建与移动弹窗沿用侧栏归档过滤，保留手动新建的空组；突出当前创建类型，移除旧层级说明。

## v0.61.3 — 2027-01-02

**fix**
- 侧栏工作区标签底边的展开／收起按钮和图标缩小 10%，保留原有点击范围。

## v0.61.2 — 2027-01-01

**fix**
- 选中具体工作区标签后，侧栏「新会话」和 Ctrl+N 在该工作区打开空白会话，即使上一工作区已有空白会话。只切标签不切换当前会话，也不搬移草稿。
- 「全部」、分组、未分组、关闭标签栏或目标已失效时沿用 DSH 原生选择。明确指定工作区或传入草稿选项的调用不变。
- 使用桌面版 0.4.1-alpha.2 的 Cordis 和原生 `startSession` 方法做隔离探针：模拟从 A 连续切到 B、C，两入口修复前均停在 A，修复后依次命中 B、C；解除绑定后沿用 C。
- 发布前验证：本地包在 DSH 0.4.1-alpha.2 独立实例中用 Edge 交替点击「新会话」和触发 Web 默认快捷键 Ctrl+Alt+N，工作区依次为 Alpha → Beta → Gamma → Alpha → Beta，「全部」沿用 Beta，页面无异常。

## v0.61.1 — 2027-01-01

**fix**
- **右下角手柄与末行胶囊文字轻微重叠修正（用户 m03086/m03088「稍微有点重叠,能不能再往外面靠一些」）**：
  - 原因：v0.60.3 将手柄定为 `inset-inline-end:3px;bottom:3px` 后虽然关于角平分线对称，但长斜线的左上端伸进了最后一行右侧胶囊的矩形范围（胶囊右缘距外右边约 `1px 边框 + 5px padding = 6px`、底缘距外底边约 `1px + 6px = 7px`，斜纹延伸进了 `u>6 且 v>7` 的胶囊内部），导致手柄压到末行 `DSH` 等胶囊的右下角。
  - 修复：手柄外移贴合角部 `inset-inline-end:1px;bottom:1px`（仍保持右/底 inset 相等对称、容器 `12×12` 正方形），SVG 三条平行 45° 线改为更靠角尖的 `M3.5 11L11 3.5`、`M6 11L11 6`、`M8.5 11L11 8.5`，`stroke-width` 调为 `1.2`，整组斜线完整落在胶囊矩形之外的 L 形角落间隙里，不压胶囊也不压外框线。
  - 验证：`tests/tab-extras.mjs` 新增手柄斜线逐点采样几何断言（不得进入距外右 >6px 且距外底 >7px 的胶囊区域，且距外框内缘 >1.2px），`npm test` 264 项（263 pass / 0 fail / 1 skip）全绿；Playwright DPR=1.25 真渲染 10 倍放大确认斜纹与左侧胶囊完全分离。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.1

## v0.61.0 — 2027-01-01

**feat**
- **手机桌面式胶囊拖拽重排（用户 m02938：「没动画,参考手机桌面,长按 app 图标拖住到处滑,插入其他一堆他们也会自动避开,智能一些」）**：
  - **提起悬浮跟手**：长按 0.26s 激活后，源胶囊加 `.bw-tab-floating`（`z-index:40;pointer-events:none;transition:none` + 加深阴影）与内联 `transform: translate3d(tx,ty,0) scale(1.06)`，由 `applyFloatingTransform` 按 `flowRectsRef` 缓存的纯布局坑位换算偏移，精确贴住指针（抓取点在胶囊内的偏移 `grabOffsetX/Y` 保持不变），不触发额外 React 重渲染；显式 `transition:none` 避免主题插件按钮过渡造成拖影。
  - **邻居实时 FLIP 避让（取代静态插入条）**：移除 `bw-tab-drop-before/after` 插入条逻辑，改为纯函数 `previewOrderAtPointer` 计算目标插入位置（按行聚类 + 中线比较，`all` 恒首、`ungrouped` 恒尾），经 `orderedTabs` 重排渲染（`key=tab.id` 保持组件复用）触发 `useLayoutEffect` FLIP 动画：两遍测量（先记录当前视觉位置、cancel 在跑的旧 FLIP、临时清 inline transform；再一次读取纯布局矩形写入 `flowRectsRef` 并用 `el.animate` 播放 `translate(dx,dy) → 0` 200ms `cubic-bezier(0.2,0.85,0.25,1)`），连续来回快速拖动不跳变、无反馈回路、layout effect 零 `setState`；遵循 `prefers-reduced-motion`。
  - **平滑落座与顺序提交**：松手时 `previewOrder` 保持 320ms 落座窗口（源胶囊清悬浮 transform、加 `scale(1.06)→1` 落座 FLIP 滑入新坑位），再调用 `commitArgsFromPreviewOrder` 得出与树同源的 `(targetId, zone)` 提交一次（顺序未变化不提交；取消拖拽则 FLIP 平滑回原位），落座完成后清理临时状态并自动收回用户设定行数。排序与下方树、持久存储完全同源。
  - 测试与真机验证：更新 `tests/tab-extras.mjs` 测试桩模拟 flex 槽位随 DOM 顺序重排并记录 `animate` 调用，新增 `previewOrderAtPointer`/`commitArgsFromPreviewOrder` 纯函数与 FLIP 避让/落座动画断言；`npm test` 264 项（263 pass / 0 fail / 1 skip）全绿。隔离完整桌面组合（DPR=1.25）真实鼠标多行来回滑动：指针中心偏差 **0.0px**、途中预览顺序变化 6 次、同帧最多 **8 个邻居胶囊并发 FLIP 避让**、拖动全程 0 张悬停卡误弹，松手后残留 transform 为 0、新顺序刷新后持久保持，0 pageerror（截图 `bw060-shots/flip-*`）。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.61.0

## v0.60.3 — 2027-01-01

**fix**
- **右下角拖拽手柄残余偏移根修（用户 v0.60.2 实测截图 m02880/m02882「还是偏移了一些」）**：
  - 根因（10 倍最近邻放大真机像素实证）：v0.60.2 手柄容器 CSS 为 `inset-inline-end:6px; bottom:2px` 且 `width:12px;height:10px` 非正方形，SVG 为 `10×10`（`viewBox='0 0 10 10'`、路径 `M1 9L9 1` 等），导致手柄相对外框右内边间距约 6px、底内边间距仅约 1.5px，沿右下角 45° 角平分线向下偏了约 4px，斜纹挤在底边框上、离右边远，在小尺寸与 DPR=1.25 下看起来像偏斜/错位。
  - 修复：容器改为正方形 `width:12px;height:12px`，定位改为左右/底部相等的 `inset-inline-end:3px;bottom:3px`；SVG 改 `width=12 height=12 viewBox='0 0 12 12'`，三条严格平行 45° 线 `M2 10L10 2`、`M5 10L10 5`、`M8 10L10 8`（bottom 端统一落在 `y=10`、right 端统一落在 `x=10`），斜纹图形重心精确落在角平分线上。
  - 验证：新增单测断言 `.bw-tabs-resize` 的 `inset-inline-end` 与 `bottom` 数值相等且容器为正方形、`viewBox` 为 `'0 0 12 12'`；`npm test` 263 项（262 pass / 0 fail / 1 skip）全绿；Playwright 在 DPR=1.25（与桌面客户端一致）实测 `innerRightGap=3.0px`、`innerBottomGap=3.0px` 完全相等，10 倍放大像素图确认对称贴合圆角框内。
  - Release: https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.60.3
 — dsh-better-workspace

> 倒序排列,新版本条目在最上面。条目格式:`## vX.Y.Z — YYYY-MM-DD` + 类型(feat / fix / docs / chore)+ 要点 + 相关链接。
> 纪律见 AGENTS.md「变更记录纪律」:发版前先更新本文件并随版本提交;事故复盘、复现与真机验证记录也记在这里。

## v0.60.2 — 2027-01-01

**类型**：fix · 胶囊悬停卡/右键菜单完全对齐官方工作区行、长按自动切手动并全展开拖拽、最近更新自动排胶囊、右下角手柄位置偏移修复（[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.60.2)）

- **用户反馈（原话要点）**：① 鼠标悬浮胶囊弹出的卡片不一样，得和 DSH 一开始的一样；② 长按胶囊没法拖拽排序，排序时要自动全展开；③ 右键弹窗不对，必须和直接右键工作区整个一样；④ 视图选项「最近更新」时工作区及工作区分组胶囊要自动排序（要求核查 DSH 官方排序语义）；⑤ 右下角斜纹拖拽手柄位置偏移。
- **官方排序事实核查（`@deepseek-ai/dsh-client-ui-workspace@0.4.1-alpha.1` 源码）**：官方 `orderBy` 类型为 `SessionOrderBy`（`stores.ts:18-19`「Session order: saved manual positions or current recency」），`WorkspaceBrowser.tsx:1049-1079` 只对会话（工作区内会话、未分组会话、单列表会话）按 `updatedAt` 排序，官方工作区本身保持宿主注册顺序（`tree.ts:436`）；官方 `setSessionOrder`（`stores.ts:121-126`）在手动拖动会话时会把 `orderBy` 切到 `manual`。本插件在 v0.13 起扩展了工作区/分组的展示层「最近更新」排序（`orderWorkspaceTreeByRecency` 按子树最新可见会话 `updatedAt` 排 `tree.folders` 与 `tree.workspaces`），胶囊由 `workspaceTabsOf(tree, ...)` 读取同一棵已排序树——因此「最近更新」下工作区胶囊与分组胶囊本来就随树自动重排；本次补测试与文档固化并在长按起拖时按官方同款规则自动切 `manual`。
- **修复明细**：
  - 悬停卡：抽出模块级 `WorkspaceTabPill`（保证 hooks 顺序与 DOM 节点稳定），`workspace:` 胶囊渲染与工作区行同一 `ui.HoverCard`（`openDelayMs:800`、`grouped:true`、`copyText`/`copyLabel`/`copiedLabel`、菜单打开与重排时 `disabled`）；内层内容官方 `WorkspaceHoverContent` 未导出，按 `Rows.tsx` 与 `Rows.module.css` 精确复刻为 3 行（标题、`abbreviateHomePath` 单条 `workspace.path`、月日不补零的 `date.ymd` + `hover.created`），inline style 逐 token 对齐 `14px/20px`、`12px/16px` 与 `hovercard-label-*`、`gap:8px`（不再复用树行多目录的 `workspaceHoverBody`），外层 `ui.HoverCardGroup` 用 `.bw-tabs-hover-group{display:contents}` 协作暖开组而不改变 flex 子项布局；`all`/`ungrouped`/分组胶囊不挂工作区卡片。
  - 右键菜单：工作区胶囊走 `useContextMenu().getTriggerProps`（`menuTarget={ kind:'workspace', value:{ workspaceId, path, displayTitle } }`，支持键盘 ContextMenu/Shift+F10、`menuOpen` 时 `.bw-tab-menu-open` 悬停高亮与卡片抑制），回退路径 `openCtx('workspace', ws, event)` 也打开官方 `contextMenus` 的 `workspace` 菜单。工作区胶囊不再出现两项换图标菜单（换图标走同一菜单里的「自定义外观」，与树行一致）；非工作区胶囊保留图标菜单。
  - 长按排序：去掉 `reorderEnabled: orderBy !== 'updated'` 禁用；长按 260ms 激活时调用 `onTabReorderStart` 切 `orderBy` 到 `manual`（`actions.setOrderBy('manual')`）并 `setExpanded(true)`，重排期间 `data-bw-reorder="true"`、视口 `height:auto;overflowY:visible;maxHeight:none;clip-path:none` 全展开所有胶囊、手柄触摸动作切 `none`；拖动/松手同时走 window 捕获监听（防移出胶囊或换行丢事件）并保留幂等的胶囊内兜底；松手一次 `commitTabReorder` 写回树同源顺序，`suppressClickRef` 120ms 防误点切换标签。
  - **行测量几何根因修复**：`HoverCard` 的包裹 `<span>` 带 `position:relative` 成为胶囊的 `offsetParent`，导致胶囊 `offsetTop` 恒为 `0`（所有工作区胶囊被测成同一行、外框缩成 38px 并与手柄挤在一起）。`tabMeasureOfElements` 与 `hiddenTabsCount` 改为 `getBoundingClientRect().top - vp.getBoundingClientRect().top`（相对视口坐标，不受 `offsetParent` 包裹层影响）。
  - **「删除工作区」确认框与官方 `WorkspaceDialogs` 完全对齐**：官方组件未导出且仅挂在被 shadow 的 `WorkspaceBrowser` 内部，新增 `WorkspaceDeleteDialog` 严格复刻其源码规格：官方 `'workspace'` 词典 `delete.workspace`/`delete.desc`/`close`/`cancel`/`delete`/`delete.pending`，`ui.Modal` `tone="warning"` + `description`，两个 `variant="outline"` 按钮（确认键为红字「删除」而非实心「确定」），`deleting` 期间禁关并显示「正在删除工作区…」、失败内联 `role="alert"` 红字且保留弹窗，成功后等待列表投影移除该工作区再 `settleWorkspaceAction`；对胶囊与树行右键删除同时生效。`.bw-tabs-resize` 原 `bottom:-4px` 跨压外框线，与线条本身叠加成上下两组错位斜纹；现改为外框内部右下角（`bottom:2px;inset-inline-end:6px`、容器 `align-items:center`），`TabResizeGripSvg` 改为 10×10 `viewBox` 等距三斜线（间距 3px、线宽 1.3），热区 `::before` 保持外扩便于抓取。
- **验证记录**：`npm test` 262 项（261 pass / 0 fail / 1 skip（另含精确三行悬停内容、官方规格 WorkspaceDeleteDialog 状态机测试），新增工作区胶囊 HoverCard 参数/菜单 target 测试、长按切手动全展开与 window 监听拖拽测试、`offsetTop=0` 回归测试、胶囊最近更新自动排序测试，并更新既有切片桩同步渲染 `WorkspaceTabPill`）。隔离实例（完整桌面 29 bundles + 用户真实数据副本 + 额外测试工作区）真 Chrome 鼠标实测：`PHASE1`（纯工作区胶囊）悬停卡文案/底色/圆角与树工作区行完全一致、右键菜单逐项文字与图标数量完全一致、在「最近更新」下长按自动切 `manual` 全展开（所有胶囊均在外框内）拖到第 3 行目标、胶囊顺序 = 树手动顺序 = 持久存储、切回「最近更新」后胶囊与树恢复自动排序，0 pageerror；`PHASE2`（分组胶囊）最近更新自动排分组胶囊、不弹工作区卡片、长按拖分组写回 `groups.json` 且胶囊=树=宿主持久序一致并刷新保持；2x DPR 截图核对手柄完全在外框内且拖动 2→1 行（38px）正常。
## v0.60.1 — 2027-01-01

**类型**：fix · 紧急修复侧栏工作区整个空白且重启后仍空白的恶性事故（[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.60.1)）

- **事故现象（用户真机报告，dsh 0.4.1-alpha.1 桌面端 / Electron `dsh-app://app`）**：v0.60.0 更新后拖拽工作区左下角想调整大小时，左侧栏 `sidebar.workspaces` 区域（含全部标签、筛选与树/会话列表）整个消失；重启 DSH 客户端后依然空白。截图可见品牌、`新会话`/`插件` 等原生顶部按钮及底部用户栏均正常，唯独 `sidebar.workspaces` 座位为空白容器。
- **根因（两层叠加，DevTools 实机堆栈 + React fiber 现场实证）**：
  1. **触发源——`TabStrip` 布局副作用内同步 `setState` 造成 React #185（Maximum update depth exceeded）死循环**：真机 DevTools 错误堆栈顶部 `getRootForUpdatedFiber` → `enqueueConcurrentHookUpdate` → `dispatchSetState` → `client.js:4595`（`setMeasure`）← `client.js:4598`（`React.useLayoutEffect(() => { syncMeasure() })`，无依赖数组），并伴随 `ResizeObserver` 回调再次调 `syncMeasure`。React 在提交阶段一旦 fiber 上已挂 pending lanes 会跳过 eager-state bailout（`objectIs(prev, next)` 不生效），把每次 `useLayoutEffect` 里的 `setMeasure` 都当成真更新走 `scheduleUpdateOnFiber` → `getRootForUpdatedFiber` 的 `nestedUpdateCount > 50` 检查抛 React Error 185。在用户机器的冷启动/换行/尺寸变化时序下触发；本地静态几何（固定 `offsetTop`、暖启动）未复现该时序。
  2. **放大成永久空白——内部 `QuietBoundary` 吞错阻断宿主 `SlotErrorBoundary` 的 abdicate 回退**：`guarded()` 给所有 `slots.register` 组件外面套了一层插件自写的 `QuietBoundary`（`getDerivedStateFromError` 置 `{ failed: true }` 后永久 `render null`）。DSH 0.4 的 `ui-renderer`（`scoped-slots.tsx` `GuardedEntry` / `SlotErrorBoundary`）本来对每个 slot 条目包了自己的错误边界，在 `abdicate={spec.kind !== 'chain'}` 下会把崩溃条目上报 `host.reportEntryError` 退位，让 `entriesOfSlot` 自动落到下一个存活条目（`sidebar.workspaces` 即官方 `WorkspaceBrowser`）。内部 `QuietBoundary` 先把错误吃掉、在本地永久渲染 `null`，宿主收不到退位信号——结果槽位 DOM 一直是 `<div data-plugin="dsh-better-workspace" data-slot="sidebar.workspaces">（空）</div>`，官方列表拿不到座位，插件侧连渲染错误日志也只打一次；重启后冷启动再次踩中第 1 层时序坑，再次进 `failed: true`，因此**重启也无法恢复**。实机验证：枚举全页 React fiber 找到唯一一个 `state.failed === true` 的 `QuietBoundary`（propsKeys 恰为 `children`），调 `stateNode.setState({ failed: false })` 强制复位后侧栏立刻完整恢复、`hasBwRoot` 回到 `true` 且无新增错误日志（在暖态时序下未再触发循环）。
- **修复**：
  - `TabStrip` 测量彻底移出 React 提交/布局副作用阶段：删除无依赖 `useLayoutEffect(() => { syncMeasure() })`，改为 `scheduleMeasure` 只排队 `requestAnimationFrame`（不可用时回退 `setTimeout(..., 16)`）并在回调中通过 `measureRef` 比对，仅在实测行 `tops` / `pillH` 真变化时才 `setMeasure`，卸载时清理定时器/rAF 与 `ResizeObserver`（`ResizeObserver` 回调同样只走 `scheduleMeasure` 合并到下一帧）。布局 effect 本身绝不直接 `setState`。同时 `.bw-tabs-viewport` 显式加 `align-content:flex-start`，让 flex 行从顶端排布不拉伸，`offsetTop` 只取决于容器宽度与换行、与当前视口高度 `vpHeight` 完全解耦，从结构上消灭高度→行偏移→高度的正反馈回路。
  - `guarded()` 注册 slot 组件时**直接传 `component`**（`slots.register(options, component)`），不再在槽位外层包内部 `QuietBoundary`：今后任何槽位渲染/布局效应异常都会落到宿主原生 `SlotErrorBoundary`，触发 `abdicate: true` 退位并**自动回退到官方工作区列表**（keyed/list/single 同理回退到同格下一条目或官方占用项），绝不再出现「占了座位渲染空白、官方也上不来」的永久黑区。内部行内小部件（如 `header.action` / `row.action` / hover 按钮 seat）仍保留小粒度 `QuietBoundary` 保护单按钮降级。
- **测试与验证**：`tests/tab-extras.mjs` 新增回归测试，锁定布局 effect 不同步置脏状态（只排异步帧任务）、`guarded` 直接用 `slots.register(options, component)` 且不包内部 `QuietBoundary`、`.bw-tabs-viewport` 带 `align-content:flex-start`；全部既有测试适配异步帧推进后通过（257 项：256 pass / 0 fail / 1 skip）。已在用户原出事的桌面客户端窗口实测 `QuietBoundary` 复位后侧栏与 v0.60.0 标签图标、徽章、状态灯正常显示。

## v0.60.0 — 2027-01-01

**类型**：feat · 标签图标回归与右键换图标、长按拖拽排序（与树同源）、手柄调行数与中性色底边展开徽章、21 门语言短词自适应（[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.60.0)）

- **用户拍板与迭代记录**：延续 v0.59.x 标签栏骨架（默认两行、保留树形/平铺两个独立布局按钮、不合并成单钮）与图标风格 1（矢量图标着色 + 文字保持正常色），按用户逐轮反馈收敛：① 行数默认 2 行，右下角手柄上下拖拽按行改 1–10 行，超出时给点击展开的提示、不超出时不显示，但**绝不因提示在下方多占一行或加「下方还有未显示的标签」文字栏**；② 展开提示徽章 A / B / C 三款全部可在设置选择，**默认 C**，**去掉蓝色高亮**（默认 / 悬停 / 展开全部走中性低对比 token）；③ 新设置全部进设置卡且带示意图与「恢复插件默认」reset（与旧两项的「还原 DSH 默认」区分）；④ 支持长按工作区 / 分组胶囊拖拽排序，且**顺序与正常树状排序顺序相通**。
- **标签图标（`prefs.tabIcons` 默认 true）**：
  - `tabIconSpecOf` / `tabStyleKeyOf` / `stableAutoColorTokenOf`：标签样式键直接复用树的 styling 键——工作区标签就是 `workspace:<id>`、分组标签就是 `group:<id>`（与树行 `iconMode` 数据源完全一致，改标签图标树图标立即同步，反之亦然）；「全部」与「未分组」分别用 `'builtin:all'`（图层）与 `'builtin:ungrouped'`（文件夹）内置图标、默认中性色不着色；普通分组/工作区默认色由稳定哈希 `stableAutoColorTokenOf`（FNV-1a % 13 → `auto:N`）经 `resolveColorValue` 解析成主题安全色，**绝不往 styling 写 `color`**（保护树行文字正常色，落实风格 1）。
  - 新工作区图标自动发放（位于 `BetterBrowser` 内 `const tabs = React.useMemo(...)` **之后**的 effect，防 TDZ）：工作区就绪（`phase === 'ready'` 且流非 `loading`）且标签栏/图标开关开启时，只为尚无显式 `styling[id].icon` 的 `workspace:` 标签从 `tabAutoStyler`（不放回抽袋，池子经 `resolveIconName` 过滤）抽一个图标，保留 `existing` 其余字段后经 `shared.setStylingMany` 批量写一次，已有图标永不覆盖，刷新不重新随机。
  - 右键标签菜单（`ctx.kind === 'tab'`，本地 `ui.Menu`，恰好两项）：`随机换一个图标`（最多抽 3 次避开当前同图标后写回 `icon` 字段）与 `自定义图标与颜色…`（复用树 `CustomizeDialog` / `AppearanceControls`：分组标签按 `kind: 'folder'`、工作区/特殊标签按 `'workspace'`，`initial.icon` 支持 `customize.defaultIconMode` 回退；`tabIconGlyphEl` 补齐 `'solid'` / `'outline'` / `'none'` 三种模式支持）。`tabIcons` 关闭时标签不渲染图标，重新开启即见。
- **长按胶囊拖拽排序（与树顺序同源）**：
  - 手势参数 `TAB_LONG_PRESS_MS = 260`、`TAB_PRESS_SLOP_PX = 7`：仅左键（`button === 0`）且可排序 id（`isSortableTabId`：排除 `all` 与 `ungrouped`）生效；7px 内按住 260ms 进入拖拽态（源胶囊 `.bw-tab-reorder-source` 半透明提起，同时捕获 pointer、`user-select: none`、清理选区），未到时移动超过 7px 取消计时器让位横向滚动（胶囊 `touch-action: pan-y`）；拖动中 `reorderTargetOf` 按行（top 差 ≤4px 聚行）与目标胶囊中线实时算 `before` / `after` 并画 3px 插入条（`.bw-tab-drop-before` / `.bw-tab-drop-after`），过程中不提交，`pointerup` 松手才调用一次 `onTabReorder(sourceId, targetId, zone)`。`pointercancel` 通过显式 `endTabPress(tab, event, cancelled = true)` 丢弃不提交；拖拽结束 80ms 内吞掉第一次尾随 `click`（`suppressClickRef`），避免拖完误切标签；拖拽中右键不弹菜单。非拖拽短按点击照常 `select(id)`。
  - 提交通道 `commitTabReorder` 直接复用树的提交函数（不另造顺序表）：分组标签调 `commitFolderReorder({ id: sourceId }, targetId, zone)`（走 `placeGroup` → `reorderGroups` 持久化同级 `order`）；工作区标签调 `insertWorkspaceBefore(wsSource, anchor)`（`before` anchor 为目标 ws id；`after` anchor 为目标后第一个根工作区标签的 id 或末尾 `undefined`，避免把目标子工作区夹进锚点）并 `.catch(fail)`。跨类型（工作区 vs 分组）、`all`、`ungrouped`、源等于目标均拒绝；**`orderBy === 'updated'` 时 `reorderEnabled` 为 false**（与树 `recencyReorderBlocked` 禁同容器重排一致），切为 `manual` 即启用。效果：标签顺序 = 树顺序 = 宿主 `groups.json` / `workspace.json` 持久顺序。
- **右下角手柄调行数与中性底边展开徽章**：
  - `TabStrip` 模块层组件接管标签框：折叠时外框高度固定 `vpHeight + 2`（上下边框），视口 `overflow-y: hidden` 并按实测行 `offsetTop` 行距（`tabMeasureOfElements` + `tabVpHeightForRows`）裁剪第 N 行底部，`clip-path: inset(0 0 6px 0)` 防止被裁行的右上角状态灯露边；展开时同一视口放开 `max-height: 360px` 内滚，**绝无任何额外底栏**（`.bw-tabs-foot` 不存在）。手柄 `.bw-tabs-resize` 位于框右下角末行胶囊下方的 padding 区（`16×11px` + 伪元素扩大热区），`pointerdown` 捕获后拖动按实测行高间距吸附算目标行数 `TAB_ROW_MIN=1..TAB_ROW_MAX=10`，拖动中只改本地 `dragRows` 跟手并退出展开态，松手才 `onRowsChange` 一次写入 `prefs.tabRows`（`tabRowsOf` 只接受 1–10 整数否则回退默认 2）。
  - 底边徽章 `.bw-tabs-more`：只在 `overflow || isExpanded` 时渲染——全部装得下时完全不渲染；位置 `left:50%; bottom:-7px` 骑在底边框上，也不遮挡可见胶囊（测试断言徽章 top ≥ 可见胶囊 bottom − 1.5px）；只负责点击展开/收起（无拖拽手势，与右下角手柄零歧义）。三变体 `expBadgeVariantOf`（默认 `'list'` = C）：A `'chevrons'`（双尖括号 SVG 随展开翻转方向）、B `'count'`（折叠时多显示隐藏数 `+N` 等宽小字）、C `'list'`（横线 + 方向箭头 SVG）。颜色全部走 `--dsw-alias-bg-layer-2` / `--dsw-alias-border-l3` / `--dsw-alias-label-secondary|primary` / `--dsw-alias-interactive-bg-hover` 中性 token，基础、`:hover`、`.is-expanded` 均无 brand 蓝（仅保留无障碍 `:focus-visible` 焦点环）。
- **多语言简短筛选名称（`prefs.shortStatusLabels` 默认 true）**：
  - 树/平铺双按钮不合并（`SegmentedTabs` 仍是两个 item）；`WorkspaceFilters` 在 `shortLabels` 开时给 `.bw-status-filter` 加 `data-bw-short="true"`，每项 label 用 `.bw-status-mid` + `.bw-status-tiny` 双 span 容器，CSS `@container`（查询 `.bw-filters` 自身 `container-type: inline-size` 的 content-box 宽 `C`）在 `max-width: 259px` 切 TINY（`gap: 0`、Latin `10px`、`:lang(zh|ja|ko|th)` `11px`），`>= 260px` 用 MID（`11px`、`gap: 1px`）；`shortLabels` 关时恢复单 `.bw-status-text` 完整词。`aria-label` 与 tooltip 始终用完整 `tabs.all/unread/pending/running/failed` 词，不随短词变化。
  - `src/client.locales.js` 21 门各新增 27 个 key（键集完全相等）：10 个 `tabs.short*` / `tabs.tiny*` 短词 + 17 个菜单/设置/提示 key。MID/TINY 按 56px 双布局按钮轨道下的实测字体宽度精算：21 门 MID 在 `C>=260` 总宽 ≤164px（仅 nl/pl/id 的未读用「新」Nieuw/Nowe/Baru，de 仍保住 `Ungelesen`），TINY 在窄栏全部达标。
- **设置卡与 reset 语义**：`BetterWorkspaceSettings` 树与列表页新增 4 项（各带 `FiltersPreview` 新 `part`：`tabIcons`、`expBadge` 并排画 A/B/C、`shortLabels`）：`settings.tabIcons`（switch，默认 true）、`settings.tabRows`（原生 `select.bw-select` 1–10 行，默认 2）、`settings.expBadgeIcon`（`SegGroup` A/B/C 三选，默认 `'list'` 即 C）、`settings.shortStatusLabels`（switch，默认 true）。这四项 reset 均带 `plugin: true` → zh 文案「恢复插件默认 · …」，点击回插件推荐值；旧两项 `workspaceTabs` / `filterBar` 仍无 `plugin` 标志，reset 写 `false`（zh「还原 DSH 默认 · …」），与 v0.59.1 的非破坏持久化记忆兼容。
- **测试（`npm test` 256 项：255 通过、0 失败、1 跳过）**：
  - 更新 `tests/workspace-tabs.mjs`（harness 同步驱动 `TabStrip` 返回 `pills`，灯在 `pill.children[2]`）、`tests/setting-resets.mjs`（tree reset 数 10→14，新增 4 项 `plugin: true` reset 回默认断言且不写宿主 `scopeSet`）、`tests/smoke.mjs`（init prefs 含 4 新键、非设置区 `E('select',` 仍为 2 个对话框回退并锁 `.bw-select`、v0.59 块断言改锁 `TabStrip` / `bw-tabs-more` / `bw-tabs-resize` / 长按与 `commitTabReorder` 标识）。
  - 新增 `tests/tab-extras.mjs`（11 个测试）：viewStore 默认值与 clamp、样式键/图标规格（无 `color` 写入、稳定哈希色）、`reorderTargetOf` 中线/多行/固定端点、`tabMeasureOfElements`/`tabVpHeightForRows`、假 timers + stateful hooks 的长按状态机（短按选择、长按一次提交且吞尾随 click、7px 前移动取消、右键与 `pointercancel` 不提交、`reorderEnabled=false` 全禁）、手柄松手一次提交、徽章显隐 / 展开高度 / A 无数字 B 带 `+N` / CSS 无 brand 蓝、短词双 span、`commitTabReorder` 复用树 commit（microtask 后断言）及跨类型/固定端点/updated 拒绝、TDZ 顺序守卫与自动发放不写 `color` 守卫、21 门 27 新 key 对齐。
  - **开发期抓出并修掉的两个真实运行时隐患**（仅靠纯函数单测抓不到）：① 自动发放图标的 `useEffect` 原放在 `BetterBrowser` 靠前位置，依赖数组引用了下方才声明的 `const tabs` 导致渲染期 TDZ `ReferenceError`——已移到 `const tabs` 声明之后并加顺序断言；② `tabIconGlyphEl` 原先不支持 `iconOf` 常用的 `'solid'` / `'outline'` 模式，已补齐显式分支与文件夹回退；另把 `pointercancel` 不提交从依赖 `event.type` 改为显式 `cancelled` 参数（合成事件缺 `type` 时也绝不误提交）。
- **真机验证（Windows 11，全新隔离 `DSH_HOME` = 临时目录、独立端口 39871 与 39872、本地 `npm pack` tarball 安装进 `verify` profile，发布版 CLI `@deepseek-ai/dsh@0.4.1-alpha.1`，预置 9 个工作区及分组模式/纯工作区两种标签数据源；Playwright 1.61.1 + Chrome headless 真实鼠标与键盘）**：
  - **分组标签模式全链路（0 pageerror、0 console error）**：默认 2 行（外框高 66px）、默认 C 徽章（`data-variant="list"`）、徽章只在溢出时出现且默认/悬停/展开实测计算色均为中性灰（如 `rgb(207, 211, 214)` 冷灰，通道差 ≤15，无蓝）、折叠高度在展开 3 行（94px）再收起后精确回到 66px 且 `.bw-tabs-foot` 为 0；9 个工作区自动获得图标写入 `styling` 且不写 `color`，标签图标着色而树文字颜色不变（`rgb(249,250,251)`）；设置卡 A/B/C 切换实时改徽章形态（B 显示 `+N`），行数设 5 不超出时徽章消失、reset 回 2 行；四项新设置 reset 均恢复插件默认，旧两项 reset 仍写 `false` 隐藏增强栏、重开恢复所选范围；真实鼠标拖右下角手柄：拖动中本地预览 3 行但 LS 仍 2，松手一次落盘为 3，往回拖回 2，大幅上拖钳制到 1 行；右键标签弹出恰好 2 项菜单，点「随机换一个图标」后标签与树行 `.bw-row-icon` 的 SVG `data-icon` 一致，点「自定义图标与颜色…」打开 `.bw-custom-dialog`（96 个图标按钮）正常选择关闭。
  - **长按排序真机与持久化互通（两类标签模式都验证）**：`orderBy` 默认 `updated` 下按住 400ms 不出现拖拽源态、松手无变化；切为 `manual` 后经底边徽章展开全部标签、真实鼠标按住分组胶囊 `wg_zeta` 420ms（出现 `.bw-tab-reorder-source` 与插入条）拖到 `wg_beta` 左侧松手：标签顺序变为 `wg_alpha, wg_zeta, wg_beta, …`，树 `[data-row-key^="f-wg_"]` 顺序完全一致，`groups.json` `revision` 增加，刷新后保持。纯工作区标签模式（无成员组时标签为 `all` + 9 个 `workspace:` 标签，无 `ungrouped`，与 v0.59 规则一致）：9 个标签图标 `data-icon` 与树行图标逐一相同、刷新不重新随机；长按把工作区 `srcId` 拖到 `dstId` 前松手后，**标签顺序、树 `[data-row-key^="workspace:"]` 顺序（在「全部」范围下读取）、宿主 `storages/workspace.json` 的 `global.workspaceIds` 三者逐项 deepEqual**，刷新后保持，且 `'all'` 永不出现插入条、恒在首位。
  - **21 门语言 × 4 档精确容器宽度 = 84 组零截断实测**：通过 CDP 取到活 `LocaleRuntime` 实例，测试侧用 `addLanguage`（仅给非宿主内置目录的 tag 在测试浏览器内存注册目录项，`fallback: 'en'`，不改宿主文件也不进插件代码）+ `publish` 切到全部 21 门真实词典渲染，用真实字体和真实 CSS 测量可见短词 span 的 Range 未挤压宽度，并同时测正常字重与全部按钮最坏 `font-weight: 500` 字重下的总宽和：在 `C = 216px`（侧栏根宽 240px，窄 48px 轨道 + TINY 10px/CJK 11px）、`C = 259px`（精确 `@container max-width:259px` 边界，TINY）、`C = 260px`（精确切 MID 边界）、`C = 276px`（侧栏根宽 300px，MID）四档下，**84/84 全部通过**：`cOk`、`modeOk`、`<html lang>` 与词典文本逐字匹配 `DICTS[tag]` 的 `tiny*`/`short*` 全部 100%，零截断。最紧的 `C = 216px` 下意大利语在五按钮全算 500 字重的极严口径下余量 1.0px（实际只有单个选中项是 500 字重，真实余量约 5px 以上），`C = 259px` 最小余量 30.0px，`C = 260px` 最小余量 14.0px，`C = 276px` 最小余量 30.0px。全量结果 JSON 与代表截图已留存供用户审阅。
- **验证后清场与限制**：隔离实例（端口 39871、39872 及其 node 子进程）全部终止并核实端口释放、删除隔离 home，未触碰用户 3080 实例（PID 66196 全程未动）也未重启桌面客户端。限制：① 非宿主内置目录语言在测试浏览器里经 CDP 辅助临时加入测试实例内存 catalog 后走真实 `LocaleRuntime` 渲染（插件代码本身遵守纪律绝不调 `addLanguage`）；② 拖拽行高行距基于真实浏览器实测 `offsetTop` 计算；③ 真机验证在 Windows Web 0.4.1-alpha.1 进行，0.2.2-rc / 0.3.0-rc 与桌面 Electron 未逐代重跑浏览器（所用 DOM/React/primitives 契约均在既有不变量覆盖内）。

## v0.59.1 — 2027-01-01

**类型**：fix · 状态灯只在具体工作区标签亮（「全部」不亮）+ 工作区与状态筛选持久化不重置

- **用户反馈**：①「测试」工作区在转圈时「全部」标签右上角也在转圈，只要具体那个工作区转圈就行，不要两个一起显示；②每次在设置里点几下（关闭/开启开关或点单项还原箭头），外面选的工作区标签和已读/未读等状态筛选就会跳回「全部」；插件关闭/开启、升级替换时也同样跳回「全部」。
- **根因 1（双转圈）**：v0.59.0 的「工作区标签状态灯」对 `id === 'all'` 的标签聚合了所有工作区的会话状态（`for (const state of byWorkspace.values())`），所以任一具体工作区 `ongoing` 转圈时「全部」同步转圈。此外非 `all` 分支在 `scope.ids` 为空（如空子树工作区）时也回退遍历了全局 `byWorkspace.values()`，可能借到其他工作区的灯。
- **根因 2（筛选重置）**：`workspaceTab` / `statusFilter` 只是 `BetterBrowser` 的 `React.useState('all')`——侧栏组件一旦重挂载（插件停用再启用、升级替换、HMR、刷新页面）就回到 `'all'`。更隐蔽的是两个 `useEffect`：`if (!tabsEnabled) setWorkspaceTab('all') else if (selectedTab !== workspaceTab) setWorkspaceTab(selectedTab)` 与 `if (!filterBarEnabled) setStatusFilter('all')`——而设置里单项「还原 DSH 默认」按钮（`bw-setting-reset`）写的正是 `workspaceTabs: false` / `filterBar: false`，开关一切换就把内部选择永久清成 `'all'`；`tabs` 短暂为空（加载中/切模式）时 `selectedTab` 回退 `'all'` 也被这个 effect 固化写回。实际上渲染层早已有非破坏门控 `activeTab = tabsEnabled ? selectedTab : 'all'` 与 `activeStatus = filterBarEnabled ? statusFilter : 'all'`，这两个 effect 纯属多馀清状态。
- **修复（全部在客户端半 `src/client.js`，不改宿主半）**：
  - 灯：新增纯函数 `tabLightsOfTabs(tabs, tree, parents, byWorkspace)`——跳过 `id === 'all'`，非 `all` 标签只遍历自身 `workspaceScope(tree, tab.id, parents).ids` 内的会话取最高优先级状态（`scope.ids` 为空则不亮，绝不借全局灯）；`WorkspaceFilters` 里也加 `id !== 'all'` 双重防线（即使外部传入 `tabLights.all` 也不会在「全部」上渲染圆点）。具体工作区/分组标签的状态灯开关 `prefs.tabStatusLights` 行为不变。
  - 持久化：`workspaceTab` 与 `statusFilter` 移入已持久化的 `viewStore`（`dsh.betterWorkspace.view.v1`，`createViewStore` 的 `init` 默认 `'all'`，新增 `actions.setWorkspaceTab` / `setStatusFilter`）。遵循不变量 6 的「hydration 整值替换不合并 init」纪律：selector 读取对缺失/非法键带回退（`workspaceTab` 须非空字符串，`statusFilter` 限 `all/unread/pending/running/failed`），action 也容错旧快照缺键与非法值。
  - 去破坏性同步：删除上述两个清空 effect；关闭标签栏/筛选条（或点其 reset 写 `false`）只通过 `activeTab` / `activeStatus` 临时停用显示，不擦除已记选择；`selectedTab`（`tabs.some(...) ? workspaceTab : 'all'`）继续只做显示层回退，目标标签稍后加载出来时自动恢复高亮。用户显式点「全部」「重置筛选」（`resetFilters`）仍正常清空回 `'all'` 并持久化。
- **测试**：`tests/workspace-tabs.mjs` 更新门控测试（断言破坏性 effect 已移除、使用 `actions.setWorkspaceTab/setStatusFilter` 与带回退的 `useStore` 读取）、新增 `viewStore` 持久化与旧快照缺键/非法值容错测试、扩展灯测试（`tabLightsOfTabs` 断言 `all` 永无灯、`wg_p` 只取自身子组、空闲工作区/组不借别的组的灯、空 `ids` 不亮；`renderFilters` 即使传 `tabLights.all` 也不给「全部」渲染 `StateDot`）。另修 Windows 本机 `npm test` 既有环境问题：补齐 `package.json` 已声明但未装的依赖（`zod`、`@deepseek-ai/schemastery`，用 `npm install --no-package-lock`，仓库仍无 lockfile），并把 `tests/group-store.mjs` 与 `tests/smoke.mjs` 写死 POSIX `'/tmp/…'` 路径的 3 处断言改为跨平台（`join(resolve(...), …)` 与 `\\` → `/` 归一）。结果：`npm test` **245 项、244 通过、0 失败、1 跳过**（基线 239 通过 + 4 Windows 环境失败；v0.59.0 的 4 项 Windows 失败全部修绿），`node --check src/client.js` 通过。
- **真机验证（Windows 11，隔离 `DSH_HOME` = 临时目录，发布版 CLI `@deepseek-ai/dsh@0.4.1-alpha.1` Web，127.0.0.1:3198，本地 `npm pack` tarball 安装，预置 3 个工作区「测试Alpha」「测试Beta」「gamma」，本地 Anthropic Messages 慢响应桩把模型回合保持 18 秒造出真实 `running` 会话）**：Playwright（Chrome headless）实测全过，0 未捕获 pageerror：
  - **运行转圈**：向「测试Alpha」内会话发送消息后，「测试Alpha」标签出现 `span.bw-tab-light[data-state="ongoing"]`（`getBoundingClientRect` 位于该 pill 右上角 `top:-4px, right:-3px`，`offsetParent` 为该 `BUTTON.bw-tab`）；「全部」「测试Beta」「gamma」的 `.bw-tab-light` 均为 **0**。把当前选中标签切到「测试Beta」后，转圈仍只在「测试Alpha」上。会话结束后灯消失。
  - **设置开关与 reset 箭头**：先点选「测试Beta」标签和状态筛选「失败」（`viewStore` 落盘 `workspaceTab: 'workspace:22222222-…', statusFilter: 'failed'`）。在「插件 → 更好的工作区」详情用真实鼠标点击把「工作区分组标签」「布局与状态筛选条」开关切到关（`aria-checked: true→false`），侧栏 `.bw-tabs` 与 `.bw-view-switch` 均隐藏，但存储中的 `workspaceTab`/`statusFilter` 保持不变；再点击两个 `.bw-setting-reset`（`aria-label="还原 DSH 默认 · …"`）按钮，选择仍保持不变。重新点开关打开后，侧栏立即恢复「测试Beta」高亮（`aria-pressed="true"`）和「失败」选中（`aria-checked="true"`）。
  - **整页刷新与插件启停**：`page.reload()` 后仍选中「测试Beta」+「失败」；在「插件」页点击「启用 更好的工作区」开关把插件**整个停用再启用**（`.bw-root .bw-tabs` 先归零、插件卸载后重新挂载，不经浏览器刷新），恢复后侧栏依然选中「测试Beta」+「失败」，全程 0 pageerror。
- **验证后清场**：隔离实例（含 3198 监听与其子进程）已全部终止并核实端口释放；未触碰用户 3080 实例，也未重启用户客户端。限制：真机浏览器验证在 Windows Web 0.4.1-alpha.1 进行，桌面 Electron 与旧代宿主未逐代重跑浏览器（持久化与状态灯逻辑不依赖代际 API）。

## v0.59.0 — 2027-01-01

**类型**：feat / fix · 独立显示开关、设置示意与状态灯（[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.59.0)）

- feat：侧栏顶部的「工作区分组标签」与「布局与状态筛选条」（树形 / 平铺切换 + 会话状态筛选）拆成两个独立设置，默认开启，可分别隐藏；设置页 reset 写 `false`，还原为 DSH 原生默认。旧快照缺 `filterBar` 时按默认开启读取；`bw-tabs` 与 `bw-view-switch` 各自只在对应开关开启时渲染。
- feat：设置页为上述两项各绘制一幅与真实控件一致的静态示意图（`FiltersPreview`，复用 `.bw-tabs` / `.bw-view-switch` 外框样式），直观标出可单独关闭的是哪一行。
- style：`.bw-tabs` 去掉浅灰填充底色，改为与 `.bw-view-switch` 相同的仅描边外框（`border-l4`、同内边距、圆角），两块顶部区域风格统一；预览同步继承该样式。
- fix：状态筛选的「未读 / 待处理 / 进行中 / 失败」只要有对应会话就在右上角显示官方 StateDot 状态灯（未读 `done` 绿、待处理 `warning` 琥珀、进行中 `ongoing` 旋转环、失败 `error` 红）；此前 `statusProjection.counts` 只统计未读与待处理，导致「进行中」「失败」永远无灯。
- feat：工作区 / 分组标签右上角显示该标签下会话的最高优先级状态灯（失败 > 待处理 > 进行中 > 未读），`all` 标签聚合全部工作区、空结果不亮灯；新增「工作区标签状态灯」「状态筛选灯」两个外观设置（默认开，`prefs.tabStatusLights` / `prefs.filterStatusLights`，reset 写 `false`）。
- docs：README / README_EN / AGENTS.md 同步当前行为。
- 验证：`npm test` 244 项、239 通过；4 项失败为 Windows 本机既有环境问题（路径分隔符 ×2、缺 `zod` 导致标题来源投影 ×2，改动前的基线同样 4 项失败），新增 6 项测试全部通过；`node --check` ×3 与 `git diff --check` 通过。Windows 隔离 `DSH_HOME` + 独立端口 39714（桌面 runtime CLI，dsh 0.4.1-alpha.1）+ Playwright 1.61.1 / Chrome 真机验证：设置页出现两个带示意的开关与两个状态灯开关；关闭「布局与状态筛选条」只隐藏底部条、保留标签行，关闭「工作区分组标签」后标签行消失、单独重开标签也正常；两个 reset 均还原为关（DSH 原生默认）；向标签注入 9px 状态点测得位于右上 (-4px, -3px)；0 pageerror / 0 console error。限制：隔离实例没有真实运行 / 待处理 / 失败会话，状态灯亮起条件与标签优先级由单测覆盖（并做标签灯定位注入验证），未对真实会话灯光做端到端观测；本机为 Windows，未在 macOS 复验。

## v0.58.0 — 2026-12-31

**类型**：feat / fix · 原生默认设置与工作区搜索（[Release](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.58.0)）

- fix：搜索保留工作区标签、状态和布局；标题与正文按当前范围显示，继续加载不会替换已命中的会话。
- feat：新增原生工作区开关，释放侧栏和新会话选择器，暂停自动归组。增强视图从官方初始化器读取分组、排序和归档默认值；逐项还原不清除其他偏好。
- feat：新增 DSH 会话预览，默认 5 条，自动扩展至前 50 条中的当前或需关注会话。保留已存的数字和「全部」，不猜测旧快照中的 0 是否由用户手选。

## v0.57.0 — 2026-12-31

**类型**：feat · 工作区标签与会话筛选（[issue #45](https://github.com/KannaKuron/dsh-better-workspace/issues/45)）

- 没有工作区归组时，标签显示「全部」和各顶层工作区，名称跟随重命名。点击父工作区会包含磁盘子树。可见顶层组或其子组有成员时，自动切换为分组标签和「未分组」。空组不会触发切换。
- 标签自动换行，可将工作区拖至分组标签移组。树形和平铺共用范围，状态可选全部、未读、待处理、进行中、失败。搜索时暂时忽略筛选，退出后恢复。
- 布局与状态胶囊共用圆角外框。未读和待处理分别显示绿色、橙色呼吸灯，悬停可看数量。开启减少动态效果时改为静态提示。
- 列表复用宿主 `AnimatedRows`、`HoverCardGroup` 和快捷键提示。区分新建分组与添加工作区入口。默认关闭文字描边和折叠行呼吸灯，保留已保存的外观偏好。拖动插入线不再挤动相邻行。

**类型**：feat · 新会话自动归组（[issue #61](https://github.com/KannaKuron/dsh-better-workspace/issues/61)）

- 新会话优先沿用同一工作区上一会话的组，其次选择唯一分组。没有分组时不弹窗，只有存在多个候选且无法推断时才询问。支持选择「未分组」或直接关闭。
- 跳过已知草稿、已归组会话及宿主标记的分叉，不覆盖并发手动归组。工作区标签和新会话自动归组均默认开启，可在「树与列表」中分别关闭。

**验证与文档**

- 更新 21 门词典、中英文说明和筛选配图。开发测试自动检查本地官方侧栏、工作区和共享组件源码差异。
- 232 项自动化测试通过。已在 280px 与 236px 深浅主题离线样例中核对双胶囊、角标与分组筛选；未进行本版 Web 和桌面端安装验收。

## v0.56.0 — 2026-12-30

**类型**:fix（[issue #65](https://github.com/KannaKuron/dsh-better-workspace/issues/65)：大量会话行拖拽掉帧；[issue #64](https://github.com/KannaKuron/dsh-better-workspace/issues/64)：native 宿主丢失远程主机添加入口）

- **#65 拖拽热路径与重渲染**：`BetterBrowser` 的 React state `drag` 只保存 `{ kind, source, over: null }`，仅在 dragstart / drop / dragend 经 `beginDrag` / `endDrag` 提交；dragover 的落点/半区写入同一个 `drag.over`（`setDragOver` / `clearOver` / `clearDragOver`），不调用 setDrag/setState。视觉反馈由纯函数 `dropVisualOf(over)` 映射为目标行 key 与 class 集，`applyDropVisual` / `clearDropVisual` 直接通过 `classList.toggle` 切换目标 DOM 行（`[data-row-key]` 与新分组按钮 `[data-bw-drop-key="newgroup"]`）的 `bw-drop-before/after`、`bw-slot-above/below`、`bw-drop-into(-strong)`；每次 React 提交后的无依赖 effect 会按当前 over 重贴，避免无关重渲染擦掉 class。`SessionRow` 改为 `React.memo`，删除渲染期落点辅助（`sessDropHalf` / `wsDropHalf` / `wsDropInto` / `sgroupDropInto` / `sgroupSlotOf` / `wsFolderSlotOf` / `wsRootDropActive` / `wsGroupIntoActive` / `groupDropTarget`）与逐行 drop props；`originalBoxOf` 只在行带 `bw-slot-above/below` 时读取 `getComputedStyle`；`.bw-row` 过渡只保留 height、移除 padding 过渡；`orderBy === 'updated'` 且目标会话与源同容器时，`sessionDragEvents.onDragOver` 停止冒泡并 `clearDragOver()`、不 preventDefault（同容器重排仍禁止，跨组落点保留且不画会话插入线）；补上 `folderDropEvents.onDragOver` 的 drag 为 null 守卫。所有既有拖拽语义（会话重排、会话入组/出组、工作区移动/排序、分组拖拽、插入线/half 指示、自动滚动、`wsDragArmTimer` 延迟 dragstart）保持不变。
- **#64 机器感知目录流占用项**：新增纯函数 `flowEntrySupportsRemote(entry)`（占位项 `options.id` / `module` / `registrant` 为 `dsh-remote`，或组件源码含 `initialTab` / `initialMachineId`）与 `flowRequestPropsOf(entry, request)`（只对机器感知占用项透传非空字符串 `initialTab` / `initialMachineId`，官方占用项不收未知 props）。侧栏 `add-flow` 对话框与对话空态 hero 选择器的 flow 节点在保留官方 owner 对话（`open` / `busy` / `onPicked` / `onCancel` / `onError`）和 `flowFace || renderFactorySlot` 转发的同时，按占用项形状透传请求 props。`startAddFlow()` 在 native 分支读取 ledger 占用项：存在可渲染的机器感知占用项时渲染该占用项并请求 `initialTab: 'remote'`（本机标签页仍可在组件内切回），否则继续调用官方 `uiWorkspace.pickDirectory()`；browse 分支同样对机器感知占用项请求远程标签页；picker 能力探测的 catch 分支也保留远程请求。侧栏与 hero 的对话空态入口共用这一读法；不新增任何独占的 `directoryFlow` 子洞声明。21 门词典的 `add.guide` 文案更新为当前事实（未找到可用的目录选择器，请确认目录选择器插件已启用后重试；远程主机入口由启用的远程目录流插件提供），键集保持对齐。
- **文档与契约**：README / README_EN 的添加工作区说明与限制、AGENTS.md 的项目概述/不变量 2/已知限制/拖拽热路径契约/tests 目录/验证清单同步为当前行为；`package.json` 与 `dsh.plugin.json` 版本同步为 0.56.0（包内无 package-lock）。
- **测试**：`npm test` **174/174** 通过（基线 172 + 新增 2 条回归）。`tests/smoke.mjs` 新增 `#65: drag-over feedback stays off React state...`（eval 验证 `dropVisualOf` 映射、`setDrag` 仅 2 处、`SessionRow` memo、`getComputedStyle` 守卫、`.bw-row` 只过渡 height、updated 守卫）与 `#64: directory-flow occupant props pass-through and native remote entry`（eval 验证 `flowEntrySupportsRemote` / `flowRequestPropsOf`、startAddFlow native/browse 分支、sidebar/hero 透传、21 门 `add.guide` 已不含误导文案）；更新既有源码断言与 `tests/session-groups.mjs` 的 `beginDrag` / imperative `dropVisualOf` 断言。`node --check src/client.js src/client.locales.js src/client.styles.js`、`git diff --check` 通过。
- **真机验证（macOS，隔离 `DSH_HOME=/tmp/bw-056-home`，dsh 0.4.1-alpha.1 Web（npm 安装到 `/tmp/bw-056-cli` 作 CLI），127.0.0.1:39614，Playwright 1.61.1 + 本机 Chrome；本地 `npm pack` 0.56.0 tarball 经官方 `dsh plugin --profile web add` 安装）**：
  - **夹具与加载**：在隔离 home 生成 106 个可见会话（默认工作区 100 个非空白会话 + 工作区 A/B 各 3 个；会话日志按宿主 v4 格式写入单 header 帧 + events 帧的 `session.v4.jsonl.zstd` 及投影缓存），全新页面加载 `.bw-tree` 1 个、可见会话行 106、工作区行 3，0 pageerror / 0 console error。
  - **#65 拖拽行为**：分帧合成 HTML5 拖拽（`DragEvent` + `DataTransfer`，`application/x-dsh-session` + `text/plain`）：会话行 001 拖到 008 下方，`dragover` 目标 005/008 时分别出现 `bw-drop-before` / `bw-drop-after` 且旧目标 class 清除，drop 后 DOM 顺序变为 `...006, 007, 008, 001, 009...`；工作区 A 拖到工作区 B 下方后侧栏顺序从「默认工作区, 工作区 A, 工作区 B」变为「默认工作区, 工作区 B, 工作区 A」。拖拽过程中 React 提交计数（`__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot` 探针）：dragstart 2、每次 dragover 0、drop 4、dragend 0。`orderBy` 切到「最近更新」后同组会话 dragover 不 cancel（不 preventDefault）、hover 期间 0 次 React 提交、目标行无任何 drop/slot class、无 `bw-drop-into`。会话行点击后当前行高亮切到目标会话，右键菜单正常出现官方条目与插件扩展（移动到分组… / 选择会话 / 自定义外观等）；最终脚本 0 pageerror / 0 console error。
  - **#65 性能测量**：同一套 100 帧（每 rAF 一次 dragover，遍历 100+ 可见会话行）探针在隔离实例、同一夹具上对比 0.55.0 与 0.56.0：**v0.55.0** React commits 137、`getComputedStyle` 94 次、`getBoundingClientRect` 402 次、class 属性变更 185、字符数据变更 3、事件后同帧可见插入线/落点 class 的帧数 0/100、帧间隔 avg 16.47ms / p95 17.1ms / max 18.6ms；**v0.56.0** React commits **0**、`getComputedStyle` **1**、`getBoundingClientRect` 401、class 属性变更 645（全部为目标行直接 classList 切换，`childList` 0、字符数据变更 0）、同帧可见落点 class 93/100、帧间隔 avg 16.47ms / p95 18.5ms / max 18.8ms；两者 `PerformanceObserver('longtask')` 均为 0。即在保持 ~60fps 合成帧节奏与无 long task 的同时，dragover 热路径的 React 提交与样式读取被消除（合成探针下未观察到帧间隔的显著差异，故不宣称实测帧率提升数字）。
  - **#64 browse 回归**：SSH_CONNECTION 存在（官方组合为 browse）时点击侧栏「添加工作区」弹出官方应用内目录选择器（role=dialog 文本含「选择文件夹」「打开」「取消」），无 pageerror。
  - **#64 native 无远程占用项**：去掉 SSH_CONNECTION 重启为 native（`/api/directoryPicker/list` 返回 `directory-picker/unavailable`，message 为 `directoryPicker.list needs the browse capability; the composed picker serves "native"`）。用 Playwright 路由拦截 `/api/directoryPicker/pick` 返回 `{ok:true,value:null}` 模拟取消：点击侧栏「添加工作区」恰好调用 1 次 pick，无对话框、无 add.guide、无「选择文件夹」；对话空态 hero 选择器点「添加工作区」同样恰好 1 次 pick，无对话框、无 add.guide；均 0 pageerror / 0 console error。
  - **#64 native 注入 ledger 占用项**：临时在隔离 profile 安装假占用者插件（client half 以 `slots.inject(slot, () => slots.register({ name: slot, id: 'dsh-remote', priority: -100 }, FakePicker))` 注册到 `conversation.hero.workspace.directoryFlow` / `sidebar.workspaces.directoryFlow` / `workspace.dialogs.directoryFlow`，组件源码接受 `initialTab` / `initialMachineId`，测试后已从 profile 移除）：native 下点击侧栏「添加工作区」直接渲染 FakePicker，`data-initial-tab=remote`、`data-initial-machine` 为空、收到的 owner props 为 `open,busy,onPicked,onCancel,onError,renderFactorySlot`；对话空态 hero 选择器点「添加工作区」同样渲染 FakePicker 且 `initialTab=remote`、owner props 相同；0 pageerror / 0 console error。
- **限制与未验证项**：真实 `dsh-remote@2.6.0` 未安装到 0.4.1-alpha.1 profile（其 `engines.dsh` 未声明 0.4.1-alpha.1），#64 真机用符合其 slot 注册形状（id `dsh-remote`、priority -100、组件接受 `initialTab`/`initialMachineId`）的临时占用者验证 props 透传与入口出现，未验证与真实 dsh-remote UI/后端交互；native 的 OS 选择器内容未真实弹出，真机以路由拦截 `directoryPicker/pick` 返回取消并观察调用次数验证 native 分支；拖拽真机验证用合成 `DragEvent`/`DataTransfer`（未用真实鼠标手势），性能用无头 Chrome 合成 1 事件/rAF 探针，未测真实鼠标 FPS、GPU paint 或 1000+ 会话；未验证 Windows/Linux、macOS Electron、`0.2.2-rc.x` / `0.3.0-rc.1` / `0.4.0-rc.x` 其他代真机（旧代路径按形状探测保留）；21 门语言文案只做键集与文本测试，未逐语言切换真机验证。
## v0.55.0 — 2026-12-30

**类型**:feat（适配 dsh 0.4.1-alpha.1：安装目录确认契约、会话模式预设展示名与侧栏影子面复核；兼容基线保持 `>=0.2.2-rc.1`）

- **适配审计（dsh 0.4.1-alpha.1，相对 0.4.0-rc.2）**：逐项核对 upgrade guide v0.4.1-alpha.1 的 `workspace-installation-directory`、`session-modes`、`agent-preset-select`、`inbox-admitting-projection`、`cordis-fiber-{error,liveness,signal}`、`cordis-bail-result`、`sidebar-text-preview`，以及官方 `ui-workspace`、`ui-primitives`、`ui-sidebar`、`ui-conversation`、`workspace-controller`、`agent-preset-registry` 的源码 diff。本插件只消费客户端 slot 与 remote 服务，不注册官方 preset 行、agent、工具、模型或 `conversation.chat.flow` 渲染器；不读取 `SessionSnapshot.pendingSubmissions` / `SessionSnapshot.inbox` / `AdmittingState`；不导入 `CordisError` / `isBailed` / `FiberError`，`ctx.on('connection/reset', listener)` 是普通事件而非 bail/serial 分发，软 `ctx.inject` 与 `ctx.get` 探测路径不受 fiber 存活/错误码重命名影响。`sidebar-text-preview` 与 `apps/cli config` 覆盖无关联。
- **安装目录确认（`workspace/installation-directory`）**：0.4.1 的 `workspace/create`（请求 `WorkspaceCreateRequest`，新增 `acceptInstallationDirectory?: boolean`）在 Host 配置安装目录后，对安装目录内的新文件夹抛 `WorkspaceCreateError`（`rpcError.code === 'workspace/installation-directory'`、`details.path` 给出路径）。三条采纳路径——侧栏添加流 `adoptDirectory`、空态页 `adoptPath`、官方头部动作 `adoptHeaderWorkspace`——现在通过纯函数 `installationDirectoryRefusalOf(reason)` 按错误 name + code 识别该拒绝，先显示插件自己的 `InstallationDirectoryDialog`（官方 `ui.Modal` + 21 门词典键 `installationDirectory.title/body/proceed/chooseAgain`，沿用官方设计令牌）：点「仍要添加」经 `workspaceCreateRequest(path, true)` 带 `acceptInstallationDirectory: true` 重试原请求；从目录流发起的采纳可点「重新选择」重开目录流（从官方头部动作发起时该位置是「取消」）；关闭/取消结束本次采纳并兑现 `false`，不显示通用错误框。确认期间添加交互保持忙碌并持有 `directoryAdoptionRef` 单请求守卫，其它目录交互被拒绝；组件卸载时挂起的采纳兑现 `false`。词典新增 4 个键并同步 21 门语言；`tests/workspace-environments.mjs` 新增纯函数识别、侧栏/头部采纳确认重试、取消不重试、重新选择释放守卫与三条路径接线断言。
- **会话模式与内置预设展示名**：0.4.1 默认 `ptc`、`standard` 改为 `legacy`、`minimal` 隐藏、内置 `cordis` 移除并在未自定义时解析为 `standard`；ui-agent-preset 内置文案键改为 `presetAgentName` / `presetAgentDescription` 并删除 `presetCordis*` / `presetPtc*`。本插件 `BUILT_IN_PRESET_LABEL_KEYS` 更新为 `standard → presetStandardName`、`chat → presetChatName`、`ptc → presetAgentName`、`minimal → presetMinimalName`，并保留 `cordis → presetCordisName` 供仍内置该预设的旧代宿主显示；21 门词典把 `presetPtcName` 改名为 `presetAgentName`、新增 `presetChatName`，同步「传统模式 / 智能体模式 / 聊天模式」等本语种文案（`presetMinimalName` 保留，`presetCordisName` 保留用于旧代）。默认 0.4.1 profile 的 `agentPresets/list` 只返回 `ptc` + `chat`（`standard` / `minimal` 位于 `unavailable`、`legacyIds: ['standard','cordis']`、`legacyEnabled: false`），工作区默认预设对话框继续按原始名单展示宿主实际列出的模式，文案实测为「智能体模式」「聊天模式」，不再出现 PTC / 标准 / 创造。
- **契约复核与官方能力评估**：`ui-workspace/src/client/contract/slots.ts` 仅把浏览器/picker 注入的 `createWorkspace` 入参改为 `WorkspaceCreateRequest`、给 `EditProjectDialogInjected` 增加 `insideInstallationDirectory` / `saveProject.acceptInstallationDirectory`、更新 `sidebar.workspaces.header.action.addWorkspace` 文档；本插件占用的 `sidebar.workspaces` 与 `conversation.hero.workspace` owner props、`directoryFlow` 读法与两代 menu 并集均未变，无需改座位契约。官方新增 `InstallationDirectoryDialog.tsx` 不从 `./client` 入口导出，无法 require，故按交互与文案逐项对照用本插件词典与官方 `ui.Modal` 实现。`ui-primitives` 新增 `DisclosureAccessoryProvider` / `RiskConfirmationRemember` / `PermissionIconAutoReviewOff*`，本插件当前界面不消费，无重复实现需让位；官方仍不 re-export `Rows` / `AnimatedRows`，侧栏影子面继续保留。`ui-sidebar` 无源码行为变化，`ui-conversation` 的队列/历史图像/输入变更不影响本插件。`agent-preset-select` 指南针对 Host 侧 `ctx.agentPresets.recompose`，本插件只调用 `remote:agentPresets` 的 `list` / `select(sessionId, id)`，与 0.4.1 官方 `ui-agent-preset` seat-store 的调用形状和结果 `{ ok, value / error }` 一致；`src/workspace-presets.js` 读取的宿主 `defaultId` 与 `sessionController.create` 拦截仍可用。
- **测试**：`npm test` **172/172** 通过（基线 167 + 新增 5 条：`tests/smoke.mjs` 内置预设展示键/词典检查，`tests/workspace-environments.mjs` 安装目录拒绝识别与请求构造、侧栏确认重试/取消/重新选择、头部动作确认重试/取消/守卫释放、三条采纳路径与 21 门词典接线）。
- **真机验证（macOS，隔离 `DSH_HOME=/tmp/dsh-041-better-workspace-home`，dsh 0.4.1-alpha.1 Web，127.0.0.1:39514，Playwright 1.61.1 + 本机 Chrome）**：重新打包并安装本地 tarball（`@deepseek-ai/dsh@0.4.1-alpha.1` 用 npm 装到 `/tmp/dsh-041-cli` 作临时 CLI，因本地 checkout 的 CLI 缺构建依赖）；在真实浏览器中验证 41/41 项全部通过、0 pageerror、0 console error：插件座位加载与全新 home 的「默认工作区」显示；通过官方目录流添加 parent / child / other，child 缩进 12px 挂在 parent 下；通过新建分组对话框创建显式工作区分组「工作分组A」与会话分组「会话分组A」，工作区右键「移动到分组…」把 other 移入工作区组，新建 child 的空白会话并用符合官方 `application/x-dsh-session` + `text/plain` 载荷的合成拖拽移入会话分组（缩进 12→24px），`groups.json` 落盘两份组名；悬停卡显示标题与路径；工作区共享右键菜单含官方与插件条目、分组行本地菜单含重命名/删除/移动到分组/自定义外观；工作区默认预设菜单显示「智能体模式」「聊天模式」，无 PTC / 标准 / 创造；三态切换（仅分组 / 磁盘目录 / 磁盘 + 分组）分别隐藏磁盘嵌套 / 显式工作区组并恢复两层。**安装目录确认真机注入**：用 Playwright 路由拦截真实 `POST /api/workspace/create`，对未带 `acceptInstallationDirectory` 的 `inside-*` 请求返回与 Host 同形的 `workspace/installation-directory` 错误信封（`server-response` + `rpcId` + `details.path`），共注入 4 次；侧栏添加流与空态页选择器均弹出安装目录确认框（含「仍要添加」「重新选择」），点「仍要添加」后重发请求体带 `acceptInstallationDirectory: true` 并成功创建工作区，点「重新选择」重开官方目录流，关闭对话框不重试、不建工作区、不弹通用错误框；侧栏与 hero 两条创建路径的请求序列均从 `accepted:false` 到 `accepted:true`。
- **限制**：真实 Host 的 `installationDirectory` 仅由 Windows 安装版 desktop profile 配置（且必须是 Windows 绝对路径），macOS Web 无法由真实 Host 产生该拒绝；本轮以单测 + 真机页面对真实 HTTP RPC 的等价错误信封注入验证对话框触发、重试参数、取消与重新选择。官方头部动作 `sidebar.workspaces.header.action` 在默认 Web profile 无占用者，`adoptHeaderWorkspace` 的确认/取消/守卫释放仅由单测覆盖，未做真机触发。未验证 Windows 桌面端、macOS Electron 及 `0.2.2-rc.x` / `0.3.0-rc.1` / `0.4.0-rc.x` 的另一代真机（旧代路径按形状探测保留）；未发送模型请求，会话菜单只验证了空白会话行为（0.4.1 官方对 `row.blank` 不挂共享菜单目标，与本插件一致），非空白会话的右键菜单未在真机出现；默认 0.4.1 roster 不含 `standard` / `minimal`，其标签映射由 21 门词典测试覆盖。


## v0.54.4 — 2026-12-29

**类型**:chore（修正 package 内 CHANGELOG 标题）

- **文档**：修正 v0.54.3 条目在 CHANGELOG 中的标题多出一个 `+` 前缀的问题（仅文档，代码无变化）；`npm test` 167/167 通过。

## v0.54.3 — 2026-12-29

**类型**:feat（[PR #63](https://github.com/KannaKuron/dsh-better-workspace/pull/63)：会话分组批量归档）+ fix（[issue #62](https://github.com/KannaKuron/dsh-better-workspace/issues/62)：短圆条高亮与标题重叠）

- **会话分组「归档所有会话」**（PR #63，感谢 @fffz）：会话分组右键菜单新增「归档所有会话」，按显式成员关系递归覆盖所选分组及其子组内的会话，折叠或筛选隐藏的成员同样处理；跳过已归档会话，不停止运行中的会话（被拒绝的计入 active 并提示先停止后重试）；保留分组与成员关系；逐个归档并在结束后提示已归档 / 运行中 / 失败数量，部分失败可重试。实现位于 `src/client.js` 的 `groupArchiveIds`、`archiveGroupMembers` 与实例动作 `archiveSessionGroup`，补 21 门语言词典与 `tests/session-group-archive.mjs`（3 条回归测试）。
- **短圆条高亮不再压住标题**（#62）：`pill`（短圆条）样式下，当当前会话高亮胶囊与标题左缘对齐（带行首图标槽或占位槽的缩进行）时，3px 圆条原本仍画在行内 `inset-inline-start:2px`，横向 2–5px 正好压住标题首字；设置页实时预览与侧栏实际行均复现。现在带 `> .bw-row-icon:not(.bw-leading-seat)` 或 `> .bw-row-icon.bw-leading-seat:not(:empty)` 的当前会话行把圆条移到胶囊前的空隙（`inset-inline-start:-4px`），标题仍与非当前行同列；无缩进 / 无图标槽的行保持原位置。冒烟测试补充两条选择器断言。
- **测试**：`npm test` **167/167** 通过。
- **真机验证（macOS，隔离 `DSH_HOME=/tmp/dsh-verify-1229/bw-home`，0.4.0-rc.1 Web，127.0.0.1:3098，本地打包 0.54.2 + 本条目改动）**：分组右键菜单出现「归档所有会话」，点击后父组与嵌套子组内 2 个会话写入 `archivedSessionIds`，兄弟分组会话未被归档；`groups.json` 中三个分组与成员关系保留、`workspace.sessionIds` 未改写，界面只剩未归档的保留组与工作区计数 1；无 pageerror。短圆条模式下实测侧栏当前会话行标题 x=56、圆条 `left:-4px` 宽 3px（52–55），不再覆盖标题；设置页实时预览同源 DOM 几何为行/标题 x=249、圆条 245–248（gap 1px，overlap −1px）；全程无 pageerror。
- **限制**：真机在 macOS 0.4.0-rc.1 Web 验证；运行中会话拒绝与部分失败重试由 `tests/session-group-archive.mjs` 与代码路径覆盖，未在真机构造正在运行的任务。


## v0.54.2 — 2026-12-27

**类型**:fix（[issue #59](https://github.com/KannaKuron/dsh-better-workspace/issues/59) 与 dsh-cost-meter 同用时重复显示费用金额、[issue #60](https://github.com/KannaKuron/dsh-better-workspace/issues/60) 当前会话高亮紧贴状态灯；兼容基线更新到 dsh 0.4.0-rc.1）

- **#59 会话行重复显示费用金额**：在 `.bw-row-actions` 内增加一层 `.bw-row-quick-actions`（`display:contents`）承载 `sidebar.workspaces.session.row.action` 与回退 pin/archive 按钮，共享的 `contextMenu.button` 工厂按钮留在外层，对齐官方 `Rows.tsx` 的 `rowActions > rowQuickActions` 结构。dsh-cost-meter 的 `span:has(>.cm-session-list-price){display:inline-flex}` 不再直接命中 `display:none` 的 `.bw-row-actions`：未悬停时只显示 trailing 金额，悬停时只显示操作区金额，不再同时出现两份。
- **#60 当前会话高亮与状态灯的间距**：带行首图标槽的当前会话行把外缩进从 `indent + 22px` 调到 `indent + 30px`，`padding-inline-start` 归零（标题起点仍在 `indent + 30px`），行首图标槽的绝对定位从 `-14px` 调到 `-22px`（仍在 `indent + 8px` 起、16px 宽）：胶囊左缘与状态灯/占位槽由重叠 2px 改为留出 6px 间距；`minimal` 与各强调样式共用该几何，设置页 `HighlightPreview` 同步；无图标 / 批量选择态几何不变。
- **兼容性**：复核 dsh 0.4.0-alpha.3 与 0.4.0-rc.1，运行时服务、官方 slot 契约、preset 行集和 primitives 导出均未发生破坏性变化，无需额外适配；README / AGENTS 兼容基线更新至 0.4.0-rc.1。
- **测试**：`tests/smoke.mjs` 新增 #59 的 `bw-row-quick-actions` 包装层 / `display:contents` 回归测试与 #60 的高亮胶囊、图标和预览几何测试，并更新旧间距断言；`npm test` **164/164** 通过。
- **真机验证（macOS，隔离 `DSH_HOME=/tmp/bw-0542-home`，0.4.0-rc.1 Web，127.0.0.1:41835，装 `dsh-cost-meter@1.9.131` + 本地 0.54.2 tarball）**：#59 在 `sessionListCosts` 开启的会话行中确认存在 `bw-row-trailing` 与 `bw-row-actions > bw-row-quick-actions` 两份 `.cm-session-list-price`；未悬停时 `.bw-row-actions` 计算样式为 `display:none`、仅 trailing 的 1 份可见，悬停后改为 `display:flex`、仅操作区 1 份可见，不再同时出现两份；切换到有金额的会话触发槽位渲染后，#60 的当前会话行 `.bw-row-current.bw-has-leading` 实测：行左缘 x=44、行首 16px 图标槽 x=22–38，间距 6px，标题左缘 x=44（`padding-inline-start:0`，与普通行的 indent+30px 同列）；`data-bw-current-highlight="minimal"` 下几何相同，全程无 pageerror / console error。
- **限制**：本轮真机为 macOS 0.4.0-rc.1 Web；未在原作者所用的 Windows 桌面端 0.3.0-rc.5 或 1.9.123 上重跑（跨代契约与 1.9.126/1.9.131 该块 CSS 一致已核对）。
- **发布**：https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.54.2

## v0.54.1 — 2026-12-26

**类型**:feat（侧栏全文搜索；适配 dsh 0.4.0-alpha.2）

- **侧栏内容全文搜索**：宿主 `sessions.searchStream` 可用时（0.4.0-alpha.2+）搜索框在本地标题/工作区匹配之外接入官方流式全文搜索——命中会话按原工作区归属展示，标题下方显示带高亮区间的摘要片段；支持归档筛选联动、索引构建中的温和状态提示与自动重试、`hasMore`/超预算时的「显示更多匹配」分页；`sessions.searchStream` 缺失的旧代宿主回退纯本地标题过滤，行为不变。
- **清理**：删除调用已被 alpha.2 移除的一元 `sessions.search` 的死代码 `searchSessions` 与 `searchResultLimit`，替换为运行时探测的 `contentSearch`；索引错误仅降级为本地匹配，不阻断搜索。
- **词典与样式**：21 门语言新增 `search.contentSearching` / `search.contentIndexing` / `search.contentError` / `search.showMoreContent`；新增 `.bw-search-excerpt` / `.bw-search-mark` / `.bw-search-note` / `.bw-session-with-excerpt` 样式。
- **文档与测试**：README/AGENTS 兼容基线更新至 0.4.0-alpha.2；`tests/smoke.mjs` 新增搜索接线与摘要高亮纯函数断言；`npm test` **162/162** 通过。
- **真机验证（macOS，隔离 `DSH_HOME=/tmp/dsh-alpha2-home`，0.4.0-alpha.2 Web，127.0.0.1:41831）**：搜索框输入 `message`（会话标题不含该词）命中正文会话，标题下 `.bw-search-excerpt` 显示摘要，`<mark class="bw-search-mark">message</mark>` 高亮正确；输入 `zqvx` 同样命中，清空后恢复列表；全程 0 pageerror（仅既有 `dsh-gitbash-shell/api/status` 2 条 404）。真机同时确认宿主返回的 `SessionSearchHighlightSpan` 是 `{ start, end }` 对象（非二元组），`searchExcerptSpans` 已按 `{ start, end }` 为主并兼容 `[start, end]`。
- **发布**：https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.54.1

## v0.54.0 — 2026-12-25

**类型**:feat + fix（[issue #58](https://github.com/KannaKuron/dsh-better-workspace/issues/58) 当前会话高亮默认关闭与设置页改版、[issue #57](https://github.com/KannaKuron/dsh-better-workspace/issues/57) 默认工作区分组依据下 hero 工作区选择器崩溃、[issue #56](https://github.com/KannaKuron/dsh-better-workspace/issues/56) hoisted 布局下 zod v3 顶替解析）

- **#57 默认工作区分组依据下 hero 选择器 ReferenceError**:HeroWorkspacePicker 内局部变量名为 `groupMode`（`workspaceGroupModeOf(...)`），但 `flatMode` 误引用 BetterBrowser 作用域的 `workspaceGroupMode`；侧栏分组依据为「按工作区」（`groupBy='workspace'`）时短路条件求值到未声明标识符，抛 `ReferenceError` 被 `QuietBoundary` 吞掉导致弹层空白（「磁盘目录」分组依据下同样触发）。改为读取局部 `groupMode === 'disk'`，并加冒烟断言禁止 HeroWorkspacePicker 块内出现裸 `workspaceGroupMode` 标识符。
- **#56 zod 从 peerDependencies 移入 dependencies**:hoisted（`nodeLinker: hoisted` + `autoInstallPeers: false`）profile 中，若其它依赖（如 billion-context → jimp → zod@3）把 zod v3 提升到 profile 顶层 `node_modules/zod`，peer 声明不会让本包安装嵌套 zod，运行期 `import('zod')` 会命中 zod v3 并触发插件市场的「实际版本低于声明下限」诊断。现改为顶层 `dependencies` 声明 `"zod": "^4.4.3"`（与官方 session-projection 一致），由包管理器装进本包自己的 `node_modules/zod` 隔离解析；`peerDependenciesMeta` 仍只保留 `@deepseek-ai/dsh` optional。`title-source.js` 的 `z.string().nullable()` 用法不变。
- **#58 当前会话高亮默认关闭 + 实时预览**:「当前会话高亮」改为仅在 `prefs.currentHighlight === true` 时开启（`currentHighlightAttrOf` 统一计算，侧栏与设置页共用）；从未显式开启的用户（含无该键的旧 localStorage 快照）默认关闭，切到 `minimal` 中性底纹（无左条、不染祖先），显式开启过的老用户保持开启。关闭时高亮样式分段组保留显示并置灰（不再卸载跳动），下方新增复用 `.bw-tree` / `.bw-row.bw-session-row` 真实样式的实时预览，随开关与四档（左条底纹 / 短圆条 / 仅底纹 / 细描边）即时变化。
- **设置页用词、说明与布局重整**:
  - 外壳：详情页 `view='page'` 去掉重复的卡片边框与顶部横线（改用 `.bw-settings-page` 平铺壳），副标题准确描述分组、列表筛选、交互与外观；顶部分段 tab 限宽 380px。
  - 说明展示：每个设置经 `setting(label, control, hint)` 在标签/控件下方直接显示 12px 简短说明（对齐官方设置表单做法），不再把说明全藏进 `ⓘ` 悬浮提示；精简状态呼吸灯、行密度、默认外观等超长说明；修正「活跃会话计入名额」的说明（此前说明键未接上界面且措辞有歧义；未设上限时说明原因并禁用该开关）；清理含历史迁移叙事的旧工作区分组 hint。
  - 控件官方化与分组补齐：开关优先使用官方 `ui.Switch`（缺包回退自绘开关）；取值分段组使用 `role="group"` + `aria-pressed`（不用 `role="tab"` 语义的 `SegmentedControl`）。「树与列表」补入侧栏已有的「分组方式」（`groupBy`）；「会话交互」从原来只有 1 个悬停按钮开关扩充为排序方式（手动 / 最近更新）、会话位置、归档会话显示、会话行悬停按钮 4 项。四档高亮样式中文文案改为「左条底纹 / 短圆条 / 仅底纹 / 细描边」（原 accent 只写「默认」看不出含左条）。
  - 词典：21 门语言 key 集合保持一致（215 个 key），清理孤儿键 `settings.sessionLimit.countActiveHint`，新增静态 `t('...')` 键全语种存在性冒烟守卫。
- **测试**:
  - 冒烟覆盖依赖声明（`dependencies.zod` 存在、`peerDependencies.zod` 与 meta 不存在）、HeroWorkspacePicker 裸 `workspaceGroupMode` 守卫、高亮默认关闭（`currentHighlightAttrOf` 行为矩阵：缺省 / `false` → `minimal`，`true` + 各样式 → 对应属性）、新设置项与预览挂载、21 门语言键集一致及静态引用键齐全。
  - 隔离真机验证（桌面端同版 dsh `0.4.0-alpha.1` runtime、隔离 `DSH_HOME`、`nodeLinker: hoisted` + `autoInstallPeers: false` 且 profile 顶层预装 `zod@3.25.76` 完全复刻桌面 profile 现场）：
    - **#56 A/B 实测**：装旧版 `0.53.0` 包时插件无嵌套 zod，插件内 `import('zod')` 解析到顶层 `3.25.76`；通过官方 `dsh plugin add` 安装新 tarball 后，顶层 `zod` 仍为 `3.25.76`，插件自带 `node_modules/zod`，`import('zod')` 解析到插件自己的 `zod@4.6.7`，`registerTitleSource` 成功注册，`wire.viewSchema.safeParse` 校验通过；`pnpm peers check` 不再出现 zod 告警。
    - **#57 新旧 bundle A/B 对照**：同一页面拦截替换旧版 client bundle，`groupBy=workspace` + `workspaceGroupMode=disk` 下点 hero 工作区芯片弹出菜单数为 0，控制台捕获 `ReferenceError: workspaceGroupMode is not defined`；替换为本版代码后，`disk` / `disk-slash` / `slash` 三种层级下点 hero 芯片均正常弹出菜单（当前工作区勾选、添加工作区项可见），0 ReferenceError、0 console error。
    - **#58 与设置页**：插件详情页（`view='page'`）渲染 `.bw-settings-page` 平铺外壳、副标题与三个分段 tab（树与列表 / 会话交互 / 外观），说明全部直接可见；高亮默认关闭，样式按钮置灰，预览为中性底色 `minimal`，开启后四档切换实时改变预览属性并持久化到 `prefs`；旧 localStorage 快照（无 `currentHighlight` 键）侧栏默认 `minimal` 无左条不染色，显式 `true` 保持 accent 左条+底纹+祖先染色。`npm test` 160 pass / 0 fail。
- **链接**:[issue #56](https://github.com/KannaKuron/dsh-better-workspace/issues/56) · [issue #57](https://github.com/KannaKuron/dsh-better-workspace/issues/57) · [issue #58](https://github.com/KannaKuron/dsh-better-workspace/issues/58)

## v0.53.0 — 2026-12-24

**类型**:feat（适配 DSH 0.4.0-alpha.1 的多目录工作区与环境模型；保留 0.2.2-rc.x / 0.3.0-rc.1 运行时兼容面）

- **适配审计**:按官方 `v0.4.0-alpha.1` 及 `v0.3.0-rc.2`~`rc.4` upgrade guide 核对 Cordis 服务键、事件选项、agent / auxiliary models / executor / session 持久化与 prompt preset 变更。本插件不注册模型、agent、工具、executor、定时任务或官方 preset 行，不调用 `ctx.on` 第三参布尔、不读 `parentAgentOptionsForDelegation` 或 `agentCarrier`；标题 / 翻译模型配置迁入 `auxiliary-model-*` 不改变宿主 group store 或本插件 behavior；官方 preset 的 `progress-updates`、delegation 行搬迁与 chat 工具表变更由宿主负责。需要调整的是客户端服务发现与工作区 / hero 影子面。
- **多目录默认环境**:`workspaceRows` 保留 `defaultEnvironmentId`；通过官方 `workspaces.environments` 响应式快照源解析该环境，按序显示全部 `kind:'dir'` 目录并去重，首项主目录。旧宿主没有环境源时回退 wire `path`；不借用其它工作区环境。悬停卡显示默认环境全部目录（`data-bw-folder-role` 标记 `main` / `extra`），hero 工作区选择项标题下以「 · 」列出目录并带完整 `title`，picker 搜索覆盖任一目录（大小写不敏感）。
- **官方编辑工作区**:工作区共享菜单 `workspace.edit` 接入新增的 `editProject(workspaceId)`，由官方独立 overlay 负责改名、增删目录、排序、设主目录与保存；旧宿主 `renameWorkspace` / `rename` 请求回退本地重命名。删除仍消费 `workspaceActionRequest` 并复用本地确认对话框。
- **侧栏影子跟随**:按官方 `WorkspaceBrowser` / `Rows` / `slots` 逐项对照 props、ledger、菜单、CSS；渲染官方新 list 座位 `sidebar.workspaces.header.action` 的全部占用者（保留各自 inject 面与 locale，透传 `busy` 与 `addWorkspace`），样式按官方 `display: contents` 锚点、`:has([data-slot-item]:not(:empty))`、动作数与搜索隐藏规则对齐。插件不注册任何 header action 占用者；`addWorkspace(path)` 与目录流共用同步单请求守卫，成功创建并请求会话时兑现 `true`，拒绝 / 忙 / 异常兑现 `false` 且不 reject。插件的 `environmentFaceOf` 对未提供环境源的宿主安全降级。
- **Cordis 服务发现**:`uiSession:sessionStatus`、`remote:agentPresets` 等经 `ctx.get` 优先读取官方冒号键并保留旧点分键；agent preset 获取同步或异步注入均支持。资源、locale、样式表与 host 半的 group store / 认证路由无存储格式变更。
- **测试**:`npm test` **159/159**（新增 `tests/workspace-environments.mjs` 6 条：多目录解析 / 去重 / 回退、picker 搜索、环境源与 header 接线、共享 adoption 守卫的兑现与释放；补充 `buildTree` 保留默认环境 id、hero hover / 状态探测回归断言）。
- **真机验证**:`0.4.0-alpha.1` CLI + 隔离 `DSH_HOME=/tmp/better-workspace-040a1`，从新 pack 的 tarball 重装并启动隔离 Web（非 3080 / 60647），使用 v3 `workspace.json` 与真实本地多目录夹具。DOM 级验证：hover 列主 / 附加目录；hero 选择项详情包含两目录且带完整 title；共享菜单「编辑工作区…」打开官方 overlay，显示两目录、设为主目录与添加文件夹按钮，两次保存改名与主目录切换均落盘（env 资源顺序随之翻转）；删除取消不变、确认后 workspace 与对应 environment 移除；新建显式组并拖拽空白会话入组，`groups.json` revision 递增且成员映射落盘，截图可见缩进，同页刷新仍显示持久组。全程页面 0 pageerror、0 console error / warning。
- **限制**:只在 macOS 隔离 Web 真机验证，未验证桌面 Electron、Windows 或 0.2.2-rc.x 实机；旧代只由单测覆盖。未发送模型请求，也没有持久非空会话，因此全新浏览器上下文中空白临时会话 / 空组不可见（同页刷新保留持久组）；未真机验证浏览器内目录流、新增目录的本机 OS 选择器或带注册占用者的 header 动作（由单测覆盖守卫与接线）。已随 `v0.53.0` 发布：`main` 合并、tag、GitHub Release 与 npm OIDC 发布完成。

## v0.52.0 — 2026-12-23

**类型**:feat([PR #55](https://github.com/KannaKuron/dsh-better-workspace/pull/55):当前会话高亮可开关、四档样式可选并与会话标题对齐，感谢 @leochien0102 的贡献)

- **可配置的高亮**:设置 → 插件 → 更好的工作区 → 外观新增「当前会话高亮特效」开关（默认开）与高亮样式四档：默认（语义强调底纹 + 2px 左条）、圆角竖条（3px 胶囊竖条，居中去掉圆角边缘的括号形阴影）、纯底纹（仅强调底纹）、细描边（强调底纹 + 1px 贴合圆角的内描边）。关闭特效切到最简中性底纹，无左条、不再给祖先工作区行染色。高亮颜色继续用宿主语义强调色并跟随浅色 / 深色主题；`currentHighlight` 与 `currentHighlightStyle` 是浏览器本地视图偏好，不写入宿主 Config。
- **高亮贴齐内容边界**:当前会话胶囊的左侧缩进与 22px 行首区移到背景外，标题文字与相邻非当前会话同列；状态灯、定时任务或占位槽保留在胶囊左侧槽内，空闲 / 运行态切换时胶囊起点不跳动。会话行只保留高度过渡，去掉 padding 过渡；右侧边缘仍与非当前行对齐。
- **窄窗设置行**:`.bw-setting-row` 可换行、标签有最小宽度、分段控件限制为容器宽度，长语种或窄侧栏下四档样式不再盖住设置标签。
- **词典与测试**:21 门语言词典补齐高亮开关 / 四档文案；新增冒烟断言覆盖开关、四档、胶囊边界规则与设置行换行，`npm test` **152/152**。
- **真机验证**:DSH 0.3.0-rc.4 隔离 Web（macOS）与隔离 macOS Electron 用真实设置控件独立复验：浅色 / 深色 / 360–1480px 窄宽，四档样式切换、关闭后四档控件隐藏并转为 minimal、刷新后选择保留、重新开启恢复所选项，标题与状态槽几何对齐。Web 另以挂起模型请求确认真实 ongoing 运行环位于胶囊外；Electron 以真实 UI 安装并启用最新包，全流程 0 pageerror / console.error。
- **限制**:本轮真机为 DSH 0.3.0-rc.4 的 macOS 隔离 Web 与 macOS Electron，未复验 Windows Electron 或 0.2.2-rc.x 代。
- **链接**:[PR #55](https://github.com/KannaKuron/dsh-better-workspace/pull/55) · [v0.52.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.52.0)

## v0.51.8 — 2026-12-22

**类型**:fix([issue #53](https://github.com/KannaKuron/dsh-better-workspace/issues/53):v0.51.7 仍折叠工作区直属空闲会话的标题缩进格,补齐 [issue #47](https://github.com/KannaKuron/dsh-better-workspace/issues/47) 的对齐诉求)

- **根因**:v0.51.7 以 `nested`(仅在会话分组内递归时为 true)决定是否保留空行首格。工作区直属会话在 `renderSessionTree` 里以 `depth=0`、`nested=false` 渲染;官方 `SessionScheduleMark` 常驻注册,空闲会话渲染 `null` 后 `leadingMarker` 仍是真值数组,这些行被标上 `bw-leading-seat` 并由 `:empty{display:none}` 连同 16px 格和 6px gap 一起折叠,标题退到侧栏左缘。嵌套工作区下的直属会话同理;上一版只修到了 `SessionGroupRow` 的子行。
- **修复**:`SessionRow` 改接收 `reserveLeading`,由 `renderSessionRow` 传 `workspaceId !== undefined`;新增 `leadingSeatLayout(reserveLeading, leadingMarker, selecting)` 统一决定 `spacer`、`hasLeading` 与 `hideIfEmpty`。工作区直属、嵌套工作区直属与会话分组内的空闲会话都保留 16px 行首格,注册 seat 渲染 `null` 时也不折叠;未归属顶层行与单列表没有 `workspaceId`,只在有可见 marker 时占位,空 wrapper 仍由 `:empty` 折叠。是否留格不再依赖 `depth` 或 `nested`。
- **测试**:`npm test` **151/151**。把只检查 `nested` 的断言改为执行 `leadingSeatLayout` 的空 seat / 真 marker / selecting 分支并校验 `reserveLeading` 在工作区树调用方的接线,覆盖顶层工作区直属 `depth=0`、嵌套工作区与会话分组。
- **真机验证**:DSH 0.3.0-rc.4 macOS 隔离 Web,同一夹具含两个工作区、各自的 blank 与空闲直属会话、一个带空闲成员的会话分组。已发布 v0.51.7 基线:工作区行 labelX 41px,组行 51px(组内空闲 56px),直属空闲与 blank 均为 22px、空 `.bw-leading-seat` 为 `display:none`;修复后直属空闲与 blank 均为 44px,首格 `.bw-row-icon` 位于 x=22px、16px 宽、`display:flex`,工作区行 41px、组行 51px、组内空闲 56px 不变。0 pageerror / 0 console error。
- **限制**:本轮真机对照只在 macOS 隔离 Web 完成,未在 Windows Electron 直接复验。
- **链接**:[issue #53](https://github.com/KannaKuron/dsh-better-workspace/issues/53)、[issue #47](https://github.com/KannaKuron/dsh-better-workspace/issues/47)

## v0.51.7 — 2026-12-22

**类型**:fix([issue #53](https://github.com/KannaKuron/dsh-better-workspace/issues/53):v0.51.6 误折叠会话分组内空闲会话的行首缩进格)

- **根因**:官方 `sidebar.session.row.leading` 的 `SessionScheduleMark` 对每个会话常驻注册。无活动定时任务的非 blank 空闲会话渲染 `null`,但 `markNode` 仍是非空数组,`leadingMarker` 为 truthy,`nested` 会话因此不会进入 `leadingSpacer` 分支,而是输出空的 `.bw-row-icon.bw-leading-seat`;v0.51.6 的 `:empty{display:none}` 把这个 16px 格连同 6px gap 一起折叠,标题左移到与分组 chevron 相同的 x=34px。
- **修复**:`SessionRow` 只对非 `nested` 的 `leadingMarker` 包装加 `bw-leading-seat` 折叠标记。分组内的包装始终留在布局内,即使注册的 seat 渲染 null 也保留 16px 缩进格;顶层空 seat 仍会被折叠,blank 与顶层非 blank 空闲会话标题保持同列。
- **测试**:`npm test` **151/151**(新增 issue #53 源码回归断言:leadingMarker 分支按 `nested` 区分折叠类,旧无条件类名消失,并锁定会话组子节点以 `nested=true` 渲染)。
- **真机验证**:DSH 0.3.0-rc.4 隔离 Web,真实 `groups.json` 组夹具配 blank / 顶层空闲 / 组内空闲三条会话。npm 已发布 v0.51.6 基线中组内空闲行 labelX 34px、空 leading span `display:none`;修复后 labelX 56px、16px `bw-row-icon` 占位恢复。顶层 blank 与顶层空闲 labelX 均 22px,0 pageerror / 0 console error。
- **限制**:本轮真机为 DSH 0.3.0-rc.4 的 macOS 隔离 Web,未验证桌面 Electron 与 0.2.2-rc.x 旧代。
- **链接**:[issue #53](https://github.com/KannaKuron/dsh-better-workspace/issues/53)

## v0.51.6 — 2026-12-22

**类型**:fix([issue #51](https://github.com/KannaKuron/dsh-better-workspace/issues/51):与 dsh-ssh 同装时侧栏通知挤压顶部导航;[issue #52](https://github.com/KannaKuron/dsh-better-workspace/issues/52):「最近更新」扩展到工作区与分组;#47 遗留的空 leading seat 会话错位)

- **新会话错位**:v0.51.2 的按需行首格用 `leadingSeats.length > 0` 判断是否占位,但官方 `sidebar.session.row.leading` 的 `SessionScheduleMark` 常驻注册、无活动任务时返回 null。非 blank 的空闲行因此仍留下空的 `.bw-row-icon` 包装(16px + 6px gap),标题比 blank 的「新会话」右移 22px;有状态灯时看不出来,点开回到空闲后出现。会话行的 leading seat 包装改用 `.bw-row-icon.bw-leading-seat`,新增 `:empty { display:none }`;有状态点或实际 seat 内容时仍占位,nested 分组缩进格不受影响。
- **#51**:`sidebar.workspaces` 根节点没有官方 `data-sidebar-list-area`,dsh-ssh 0.4.32 找不到官方 list area 后把 remote-projects host 作为 fallback 追加到 `[data-sidebar-scrollport]` 的 grid 第三项,宽度被压到 39px;「未配置 SSH 设备 / 去配置」竖排成 12×51 并叠到侧栏顶部「插件」导航上。`.bw-root` 现在暴露官方 `data-sidebar-list-area` 挂载标记;dsh-ssh 会找到 `.bw-tree` 并把通知座位挂在工作区列表末尾。修后通知 36×17 单行贴在列表下方,顶部导航「插件 / 自动化任务 / SSH / 更多」恢复正常,0 pageerror。
- **#52**:「最近更新」现在同时排序工作区容器与显式分组(不再只排会话)。每个工作区取通过当前可见性筛选(归档筛选、单工作区覆盖、年龄窗口、搜索)的会话的最大 `updatedAt`,显式分组取其子树最大值,工作区含磁盘子层;同一层 group 与直属 workspace 按分数稳定混排(同分保持手动序,无分数后置),递归到每层。只在 `orderBy === 'updated'` 的展示层生效,不改写 registry 或 `reorderGroups` 持久序;「手动排序」完全保持原样。此模式下同容器重排拖拽被抑制(边界悬停清空,不把无悬停 fallback 成「放进组」),跨组 / 跨层成员移动仍可用。`AGENTS.md` / `README.md` / `README_EN.md` 同步排序与拖拽规则。
- **测试**:`npm test` **150/150**(新增 leading seat 空占位、`data-sidebar-list-area`、递归排序 / 稳定性 / 磁盘子层 / 拖拽守卫断言)。
- **真机验证**:DSH 0.3.0-rc.4 隔离 Web:官方的会话行 leading seat 无活动时 idle 行 labelX 22px 与 blank 同列,error 状态行保持 44px;「最近更新」下 gamma 工作区、排序组二、排序组一按活动时间递归重排,刷新保持,切回手动复原;手动拖拽仍写回,updated 同容器拖拽无 mutation、跨组 into 成功;dsh-ssh 0.4.32 同装时通知落位与侧栏恢复正常(前后 DOM 测量)。
- **限制**:本轮真机为 DSH 0.3.0-rc.4 的 macOS 隔离 Web(含 dsh-ssh 0.4.32),未验证桌面 Electron 与 0.2.2-rc.x 旧代。
- **链接**:[issue #51](https://github.com/KannaKuron/dsh-better-workspace/issues/51) · [issue #52](https://github.com/KannaKuron/dsh-better-workspace/issues/52) · [issue #47](https://github.com/KannaKuron/dsh-better-workspace/issues/47)

## v0.51.5 — 2026-12-18

**类型**:fix([issue #50](https://github.com/KannaKuron/dsh-better-workspace/issues/50):深色主题下当前会话高亮难以辨认)

- **根因**:当前会话行使用 18% 黑色底纹,叠在近黑的深色侧栏底上只有约 1.05:1 对比,和普通行几乎看不出区别。
- **修复**:改用宿主语义强调色 `--dsw-alias-state-business-primary` 的 14% 暗色 / 10% 浅色 tint,仅为当前会话行加 2px 左侧 inset 竖条;悬停和菜单打开时分别提高到 16% / 14%,不被原有中性 hover 底纹覆盖。祖先工作区行只共享 tint,不画竖条;当前会话行补上 `aria-current="true"`。颜色保留 0.2.2-rc.5 与 0.3.0-rc.1 的明暗 fallback。
- **测试**:新增两种主题 idle / hover / menu-open 的强调色、对比度与唯一左条断言(指示条 ≥3:1、主次文字和 13 个自动色槽 ≥4.5:1);`npm test` **147/147**。
- **真机验证**:DSH 0.2.2-rc.5 与 0.3.0-rc.1 两套隔离 Web 实例各用 3 条非 blank 会话实测:浅色 10%、暗色 14%、暗色 hover 16% 的当前行 tint 与 2px 左条计算值均符合设计,0 pageerror。
- **限制**:真机为 macOS Web 隔离实例,未验证桌面 Electron。
- **链接**:[issue #50](https://github.com/KannaKuron/dsh-better-workspace/issues/50)

## v0.51.4 — 2026-12-15

**类型**:fix([issue #49](https://github.com/KannaKuron/dsh-better-workspace/issues/49):全部成员被筛选隐藏的会话分组仍显示为空组)

- **根因**:分组行由宿主持久化的 groups.json 驱动,而树只接收当前筛选后的会话;归档筛选把组内所有会话隐藏后,组仍渲染成 0 成员空组。
- **修复**:`renderSessionTree` 用「筛选后、分页前」的完整树调用新纯函数 `hideFilteredSessionGroups`。当组原本有成员(`workspace.sessionIds` + `sessionMembers`)但当前可见子树计数为 0 时递归隐藏该组和仅剩隐藏成员的后代组;只出现在 Show more 之外的行仍计入完整树,不误隐。声明空组(创建后从未加入成员)仍保留为空组,供拖入;有可见子组的父组保留。切到「全部对话（显示已归档）」或取消归档时,成员重新可见,组自动出现。
- **测试**:新增筛选隐藏、嵌套父子、声明空组、分页截断等断言,并锁定 renderSessionTree 调用位置;`npm test` **146/146**。
- **真机验证**:DSH 0.2.2-rc.5 与 0.3.0-rc.1 两套隔离 Web profile 加载同一份改动,使用 7 条非 blank 会话、5 个顶层组与 2 个嵌套子组的夹具:默认「隐藏已归档」下全归档组和已归档子组消失,可见组/混合组正常显示,声明空组及其父组保留;切到「全部对话（显示已归档）」后 7 组全部出现,再切回「隐藏已归档」回到初始结果;全程 0 pageerror、0 个 ≥400 请求。未验证桌面 Electron 与真实 UI 归档操作(归档状态由隔离夹具预置)。

## v0.51.3 — 2026-12-14

**类型**:fix([issue #48](https://github.com/KannaKuron/dsh-better-workspace/issues/48):迁移后的旧标题前缀在组内会话行重复)

- **根因**:旧标题迁移只把 `legacyGroupLeafOf` 接到工作区分支;`buildSessionTree` 仍直接写 `leaf: row.title`,所以显式分组里的会话标题保留 `组名/会话名` 前缀,组名出现两遍。
- **修复**:会话树节点保留 `parentId`,分组会话按实时 `parentId` 链收集组名后调用同一个 `legacyGroupLeafOf`;根层会话、组名被改、行被移出组时仍显示完整标题,无分组视图保持整标题。
- **悬浮卡**:会话卡标题改用完整 `title`,行上只显示 leaf,隐藏前缀仍可在悬停提示与重命名对话框查看。
- **测试**:新增嵌套组/根层/组改名/无分组视图四组断言,并锁住会话卡完整标题;`npm test` **141/141**。
## v0.51.2 — 2026-12-14

**类型**:fix([issue #47](https://github.com/KannaKuron/dsh-better-workspace/issues/47):会话标题左侧空状态格与缩进错位)

- 顶层空闲会话不再预留 16px 状态格,标题直接落在工作区文件夹列;只有状态灯或 sidebar.session.row.leading 装饰出现时才占格。
- 会话分组行与组内会话统一按 12px 一级缩进:组标题下移一级,组内会话保留标题格,和组标题对齐,不再比组标题更靠左。
- 会话树由 renderSessionTree(workspace, depth) 与分组递归的 groupDepth = depth + 1 共用同一缩进基准;nested 行只在组内补标题格。
- **测试**:npm test **140/140**;issue #47 截图场景补静态布局对照。

## v0.51.1 — 2026-12-14

**类型**:fix(设置页分组选项文案)

- 「磁盘 + 名称」改为「磁盘 + 分组」,「仅名称」改为「仅分组」。分组自 v0.47.0 起是宿主持久化的显式记录,不再从标题解析,选项名不再暗示标题。
- 21 门语言的选项名与「工作区分组」说明同步;说明明确三态,并写明分组靠新建、拖拽、移动显式维护,与标题无关。
- README / AGENTS 的对应描述同步;新增回归断言锁住中英文选项文案,旧词不再回流。
- **测试**:`npm test` **140/140**。

## v0.51.0 — 2026-12-14

**类型**:feat / fix(侧栏行、悬浮卡与工作区选择器对齐 dsh 0.2.2-rc.x / 0.3.0-rc.1)

- **行状态**:按官方 `sessionStatuses` 的顺序与并发规则渲染状态——待交互(warning,带官方 compact 行尾文案)> 运行中 > 子代理运行中 > 完成/失败 > 空闲;pending 可与子代理、完成提醒并列,失败会话走 error 红而不是 done。兜底 relay 同样识别 error。
- **悬浮卡**:会话卡补齐工作目录(home 缩写为 `~`)与每一条并列状态;工作区卡补齐创建时间;工作区卡按官方规格复制完整路径;菜单展开或行拖拽期间悬浮卡自动禁用。
- **行菜单与键盘**:会话/工作区行接官方 `getTriggerProps` 与 `contextMenu.button` 工厂按钮,菜单开启状态同时识别 0.3.0-rc.1 的 `contextMenuOpener` 与 0.2.2-rc.x 的 `contextMenuTarget`;行支持 Tab 聚焦与 Enter/Space 打开,blank 行不渲染菜单按钮。
- **拖拽**:会话 dragstart 写入官方 `application/x-dsh-session`,声明 `copyMove`(不可重排时 `copy`),保留内部排序所需的 `text/plain`;工作区拖拽仍为 `move`。
- **工作区选择器搜索**:工作区多于一个时提供搜索——标题子序列模糊匹配 + 路径子串匹配,无匹配显示本地化空态;0.3.0-rc.1 用官方 `Menu` 搜索,0.2.2-rc.x 用本地输入框,搜索结果扁平列出。
- **标题滚动**:0.3.0-rc.1 接入官方 `MarqueeText` / `useHoverMarquee`,菜单打开时保持;旧代继续用本地实现。
- **测试**:`npm test` **139/139**;新增状态优先级、失败态、目录三级回退、picker 匹配、官方行对齐与官方滚动组件断言。
- **真机验证**:dsh 0.3.0-rc.1 与 0.2.2-rc.5 两套 Web 隔离实例加载同一份源码——行状态/悬浮卡/首页路径缩写/创建时间/复制/factory 按钮/菜单抑制/Enter 键/`x-dsh-session` 拖拽/搜索过滤与空态均通过,两代均 0 pageerror。
- **限制**:真机为 macOS Web 隔离实例,未覆盖 Windows 专属拖拽与桌面 Electron 0.3.0-rc.1;搜索为本地标题/路径匹配,未接宿主内容搜索。

## v0.50.1 — 2026-12-13

**类型**:fix([issue #46](https://github.com/KannaKuron/dsh-better-workspace/issues/46):嵌套分组内拖动对话被误移到上一级)

- **根因**:拖放目标行来自平铺的宿主会话顺序(`sessionsOf`),这一行**不带 `groupId`**;而 `commitSessionDrop` 用 `const targetGroup = target.groupId || null` 取目标分组,值恒为 `null`。拖动源的 `groupId` 来自渲染树(有值),于是同组拖动被误判成跨组,先执行 `assignSession groupId: null` 把会话提到根,再按插入线排序——这正是 issue 里「蓝色插入线位置不被遵守、对话被移到上一级」的原因。
- **修复**:新增 `sessionDragGroupIdOf(state, sessionSlash, sessionId)`——分组层开启时从分组文档(`sessionMembers`)读成员关系,分组层关闭时返回 `undefined`。`commitSessionDrop` 的 `targetGroup` 与 `sourceGroup` 都改走它:两者相等是纯重排(保留嵌套层级与插入线),不等才写 `assignSession`;分组层关闭时仍然只重排、不写成员关系。
- **测试**:新增 v0.50.1 回归用例「a drop target reads its group from the group document, not the flat row」,覆盖嵌套组、外层组、未分组与分组层关闭四种输入;smoke 断言 target / source 都走分组文档,并禁止 `const targetGroup = target.groupId` 回流。`npm test` **134/134**。
- **真机验证**:dsh 0.2.2-rc.5 与 0.3.0-rc.1 两套隔离 profile(发布版 CLI + 独立 `DSH_HOME`)加载同一份 tarball:侧栏均渲染 1 个工作区容器行 + 1 个会话行,插件详情页显示 v0.50.1,设置卡「树与列表 / 会话交互 / 外观」三个 tab 正常;`POST /api/better-workspace/groups/snapshot` 两代均 200(revision 2),全程 0 pageerror。
- **限制**:本机 macOS 无法验证桌面 Electron 0.3.0-rc.1;本轮真机为 Web CLI 隔离实例。
- **链接**:[issue #46](https://github.com/KannaKuron/dsh-better-workspace/issues/46)

## v0.50.0 — 2026-12-13

**类型**:feat / fix(适配 dsh 0.3.0-rc.1,同时保留 dsh 0.2.2-rc.5 兼容;两代宿主运行时探测,一套代码路径)

- **双代运行时下限**:目标版本 0.50.0。`engines.dsh`、peer `@deepseek-ai/dsh` 与 `dsh.plugin.json` 的 `engines.dsh` 统一保持 `>=0.2.2-rc.1`(不写 `>=0.3.0-rc.1`),`engines.node` 保持 `>=24.9.0`;README / README_EN / AGENTS 的兼容段同步为「0.2.2-rc.x 桌面 + 0.3.0-rc.1 Web」双代契约并集。
- **恢复 0.49.0 删掉的旧宿主路径,改为运行时探测/并集**:
  - **Menu 弹层定位**:hero 工作区选择器与右键菜单在 `anchorRef` / `anchorPoint` 之外重新发送 `getAnchorRect`。0.3.x 按新锚点定位,0.2.2-rc.x 读旧 rect 谓词,各代忽略自己不认识的 prop。
  - **当前会话行**:新增 `hostWalksParentLineage` 探测(`ctx.get('uiSession.sessionStatus') !== undefined`)。0.3.0-rc.1 把会话状态注册成独立点号服务,当前行需要沿 `parentId` 上溯 side/subagent 到第一个真实祖先;0.2.2-rc.x 没有该服务,`currentRowSessionId` 仍是首条 `retainedBy.mainView` 行,直接返回。`mainSessionIdOf(list, walksLineage)` 双分支,探测在 `apply()` 启动时做一次。
  - **目录流工厂座位**:0.49.0 的 `renderFactorySlot` 转发与旧占用者的 `inject` 面继续并存 —— rc.1 的 `DirectoryFlowOutlet` 没有注入面,靠转发渲染器工厂渲染;0.2.2-rc.x 的旧占用者仍走原 `flowFace` 路径。
  - **能力型 API 继续 `typeof` 门控**:`archiveAllSessions`、`useSessionRetainInfo` / `useTheme` / `useMediaQuery` / `useMobile` / `useContextMenu` / `useWorkspaceAccess` / `useDocumentPortal` / `useDocumentViewport` / `useResource` 等标准 hooks 只在宿主暴露时转发;旧宿主自动降级,不会因此丢整个侧栏。
- **rc.1 契约核对**:`ui-slots` / `ui-primitives` / `ui-workspace` 在 alpha.4..rc.1 之间源码零 diff(只有版本号),0.49.0 的目录流工厂座位、归档全部会话、座位占用者单源渲染继续有效;rc.1 boot 图里 7 个 `dsh.client.inject` 包全部到达,`plugins.bundle.config` 设置卡正常渲染三个 tab。
- **测试**:`npm test` **133/133**;版本门槛断言改为 `>=0.2.2-rc.1`;当前会话行测试覆盖两代语义(0.2.2-rc.x 首条 mainView 行 / 0.3.0-rc.1 沿 parentId 上溯 + 环保护);Menu 两条断言从「不得出现 `getAnchorRect`」改为「新旧锚点并存」;新增代际探测源码断言。
- **真机验证(两套隔离 `DSH_HOME` + 发布版 CLI;均 0 pageerror、0 console error、0 warning)**:
  - **dsh 0.3.0-rc.1 Web**(端口 49402):默认工作区树渲染(侧栏 2 个 `.bw-row`、1 个 `.bw-sessionRow`,`data-row-key` 为 `workspace:<id>` 与 `session:<id>`);点击顶栏「新会话」后当前 blank 会话行保持正常(官方 blank 行复用,仍为 1 行,属预期);首页「选择工作区」弹层出现「默认工作区 / 添加工作区」;插件详情页显示 v0.50.0,设置卡三个 tab「树与列表 / 会话交互 / 外观」与 4 个 `.bw-setting` 正常;分组快照 API `POST /api/better-workspace/groups/snapshot` 200(revision 2)。截图:`/tmp/plugin-030rc1/dsh-better-workspace/rc1-{initial,newsession,hero,plugins,card,card-tabs}.png`。
  - **dsh 0.2.2-rc.5**(端口 49403,同一探针):默认树、新会话、hero 选择器、插件详情与设置卡全部通过,0 pageerror;截图 `/tmp/plugin-030rc1/dsh-better-workspace/rc5-*.png`。
  - **Forge #44 回归**:rc.1 隔离 profile 额外启用 `@deepseek-ai/dsh-experimental-forge-bundle`(boot 图含 `@deepseek-ai/dsh-experimental-client-ui-forge`;`sidebar.session.row.trailing` / `.hover` 的占用者 `SessionRowForge` / `SessionHoverForge` 无条件解构并调用 `useSessions`)。侧栏会话行照常渲染,0 pageerror / 0 console error,`useSessions is not a function` 未复现。
- **风险与限制**:
  - 桌面 App 当前为 0.2.2-rc.5,不能代表 0.3.0-rc.1;rc.1 真机证据来自 Web CLI。若桌面端后续跟进 rc.1,仍需在桌面宿主复验。
  - 「新会话」按钮在已有当前 blank 会话时复用该行(官方语义);本轮没有模型凭据,未覆盖发送首条消息后非 blank 会话行的创建链路。
  - Forge 场景没有真实变更请求数据,只验证了座位渲染不抛错,未覆盖行尾徽标 / 悬停卡片的数据态。
  - alpha.4..rc.1 的客户端工作区契约无源码差异,本轮适配主要是元数据与双路径恢复;rc.2 若改动座位 / 树契约需重新审计。

**链接**:[issue #44](https://github.com/KannaKuron/dsh-better-workspace/issues/44)

## v0.49.0 — 2026-12-11

**类型**:feat / fix(适配 dsh 0.2.3-alpha.4:目录流工厂座位、归档全部会话、单代门槛;修复 [issue #44](https://github.com/KannaKuron/dsh-better-workspace/issues/44) Forge 行尾座位崩溃)

- **修复 issue #44:Forge 行尾座位缺 `useSessions`**:自绘 `sidebar.session.row.trailing` 时,官方 occupant 的 standard props 只传了 `useSessionAccess`,漏传 `useSessions` / `useWorkspaces` / `useSessionStatus`。装了 `@deepseek-ai/dsh-experimental-forge-bundle` 的宿主会在每次渲染会话行时抛 `TypeError: useSessions is not a function`(console 135+ 条 `render error`,侧栏行降级为空);未装 Forge 的宿主不受影响。现在按宿主实际暴露的 standard hooks 逐个转发(只转发 `typeof === 'function'` 的,含 alpha.3 拓宽的 theme / responsive / document / resource hooks),`SessionRowForge` 与 `SessionHoverForge` 恢复渲染。
- **目录流跟上 alpha.4 的 Component Factory**:官方 browse / native 客户端不再直接向两个 `directoryFlow` 洞注册带注入面的流程组件;统一由 `directory-picker-auto` 注册 `directory.browser` 工厂,洞里放的是普通 `DirectoryFlowOutlet`。本插件仍按 ledger 读占用组件并补 owner 对话,但 outlet 没有 `inject` 面,必须把渲染器注入的 `renderFactorySlot` 原样转发,否则 outlet 调用的工厂座位是 `undefined`,打开「添加工作区」直接崩溃。hero 选择器与侧栏添加对话框都走这条座位;仍带 `inject` 面的旧占用者继续走原路径。
- **工作区菜单补「归档所有会话」**:对齐 alpha.4 官方工作区菜单(order 250),调用 `uiWorkspace.archiveAllSessions`;全部会话都已归档时置灰;成功 / 仍有会话在跑(`workspace/sessions-active`)/ 失败三种结果都经官方 toast 文案反馈,没有官方 toast 时回退本插件文案。本插件自绘 `sidebar.workspaces`,官方新增的这条菜单不会自动出现,所以在这里补镜像。
- **回退菜单支持禁用项**:宿主没有 primitives `Menu` 时使用的自绘右键菜单补上 `disabled` / `aria-disabled` 与灰显样式,与官方菜单的置灰语义一致。
- **21 门词典**:新增 `menu.archiveAllSessions`、`toast.archiveAllDone` / `archiveAllActive` / `archiveAllFailed` 四个键。
- **单代门槛升级**:`engines.dsh` 与 peer `@deepseek-ai/dsh` 从 `>=0.2.3-alpha.3` 升到 `>=0.2.3-alpha.4`;README / README_EN、源码注释与 AGENTS 的单代基线同步到 alpha.4。
- **测试**:新增目录流工厂座位与归档菜单的冒烟断言,版本门槛断言同步 alpha.4;`npm test` **133/133** 通过,`node --check` 与 `git diff --check` 通过。
- **真机验证**:独立 `DSH_HOME` + 发布版 `dsh 0.2.3-alpha.4` CLI,以非回环地址(192.168.100.100:3099)启动 browse 宿主。侧栏「添加工作区」与空态工作区选择器的「添加工作区」都正常弹出官方应用内目录浏览器(未出现 outlet 调 undefined 崩溃),全程 0 pageerror;工作区右键菜单出现「归档所有会话」,点击后成功归档当前会话并提示「已归档 1 个会话,可筛选已归档会话」。
- **说明**:本条是 `alpha适配` 分支的适配记录,对应下一轮 alpha 发布(v0.49.0);`engines.dsh` 保持 `>=0.2.3-alpha.4`。#44 修复另以兼容 0.2.2-rc.5 的 v0.48.2 同步发布在 `main` 线。
- **链接**:[issue #44](https://github.com/KannaKuron/dsh-better-workspace/issues/44)

## v0.48.2 — 2026-12-11

**类型**:fix([issue #44](https://github.com/KannaKuron/dsh-better-workspace/issues/44):Forge 行尾座位缺 `useSessions`)

- **修复 `TypeError: useSessions is not a function`**:`sidebar.session.row.trailing` 的 Forge 占用者(`@deepseek-ai/dsh-experimental-client-ui-forge` 的 `SessionRowForge`)直接解构 `useSessions`;本插件自绘会话行转发座位标准 props 时只给了 `useSessionAccess`,每渲染一行就在 `ErrorBoundary` 里炸一次(装了 Forge bundle 的宿主 135+ 条报错,侧栏整区降级为空)。现在始终转发 `useSessions` / `useWorkspaces` / `useSessionStatus` / `useSessionAccess`,并按 `typeof === 'function'` 追加宿主暴露的可选 hooks(`useSessionRetainInfo` / `useTheme` / `useMediaQuery` / `useMobile` / `useContextMenu` / `useWorkspaceAccess` / `useDocumentPortal` / `useDocumentViewport` / `useResource`)。
- **兼容性**:本版基于 v0.48.1,`engines.dsh` 保持 `>=0.2.2-rc.1`,**不含** 0.2.3-alpha.4 适配;`alpha适配` 分支的 v0.49.0 另行发布。装了 Forge bundle 的 0.2.2-rc.5 桌面端可直接升级。
- **测试**:`npm test` 132/132;断言改为「core hooks 始终转发 + 可选 hooks 按存在性转发」。
- **真机验证**(dsh 0.2.2-rc.5 隔离 profile,加载 Forge bundle):`dsh --dump-config` 确认 better-workspace 与 forge / forge-github / forge-session / forge-panel 均已加载;新建会话后侧栏会话行正常渲染,console 无 `useSessions` / `render error` / `region degraded` 相关报错(修复前该组合必现 135+ 条)。

## v0.48.1 — 2026-12-07

**类型**:fix([issue #43](https://github.com/KannaKuron/dsh-better-workspace/issues/43):与 dsh-tag 的标题选择器与行 key 兼容)

- **标题补上 `_title` token**:工作区标题 class 改为 `bw-row-label _title`,会话标题改为 `bw-row-label _title bw-title`。`dsh-tag@0.1.2` 用 `[data-row-key="session:<id>"] [class*="_title"]` 与 `[data-row-key="workspace:<id>"] [class*="_title"]` 给标题上色并给未读会话加粗;此前本插件标题没有该 token,两条规则都匹配不到。
- **工作区行改用官方 `workspace:<id>` 行 key**:此前工作区 React key(同时也是 `data-row-key`)是 `ws-<id>`,而 `dsh-tag` 的行扫描只认 `[data-row-key^="session:"]` / `[data-row-key^="workspace:"]` / `empty`,所以工作区颜色规则永远不命中。现在与官方 `Rows.tsx` 一致,使用 `'workspace:' + workspace.workspaceId`;会话行继续是 `'session:' + session.id`。`AnimatedRows` 按同一个 `data-row-key` 读取位置,React key 与 DOM key 因此必须保持同值。
- **不破坏既有 DOM 契约**:`bw-title` 仍排在最后,provider 图标插件继续用 `span[class$='title']` 找标题并插徽标;`bw-sessionRow` 行 token 与会话行 key 未变,`_title` 是跨插件兼容标记,已写进 AGENTS 不变量 16。
- **测试**:工作区/会话标题 class 断言锁定 `_title` 与 `bw-title` 顺序,新增工作区行 key 必须是 `workspace:`、旧 `ws-` 前缀不得回归的断言;`npm test` 全部通过,`node --check` 与 `git diff --check` 通过。
- **依据**:核对 `dsh-tag@0.1.2` 的 `lib/client.js`(选择器生成与行扫描)与官方 `packages/client/ui-workspace/src/client/rows/Rows.tsx`(工作区 / 会话行的 `data-row-key`),并用真实浏览器探针确认修复前工作区行是 `ws-<id>`、会话行是 `session:<id>`,修复后两类选择器均可命中。

**链接**:[issue #43](https://github.com/KannaKuron/dsh-better-workspace/issues/43)

## v0.48.0 — 2026-12-03

**类型**:feat / fix(设置页体验重做;[issues #36](https://github.com/KannaKuron/dsh-better-workspace/issues/36) [#37](https://github.com/KannaKuron/dsh-better-workspace/issues/37) [#38](https://github.com/KannaKuron/dsh-better-workspace/issues/38) [#39](https://github.com/KannaKuron/dsh-better-workspace/issues/39) [#40](https://github.com/KannaKuron/dsh-better-workspace/issues/40) [#41](https://github.com/KannaKuron/dsh-better-workspace/issues/41);[#34](https://github.com/KannaKuron/dsh-better-workspace/issues/34) 会话位置)

- **设置页改为三个 tab(#41)**:「树与列表 / 会话交互 / 外观」一次只展开一个分区,替换原先三个默认折叠的 `fold(...)`;默认停在「树与列表」。优先用官方 `ui-primitives` 的 `SegmentedTabs`(缺包时回退自绘 `role="tablist"`,支持 ←/→/Home/End 与焦点移动),tab 与 panel 用稳定的 `bw-settings-tab-*` / `bw-settings-panel-*` id 配对,`aria-selected` / `aria-controls` / `aria-labelledby` 齐全。
- **每个设置独立成块(#38)**:新增 `.bw-setting`(标签行 + 控件 + 说明)与 panel 级 `gap`,不再靠换行把开关和下一个设置挤在一起;`Count active sessions` 开关不再紧跟一段讲 1–500 的配额 hint,避免被读成该开关的说明。
- **暗色选中项可读(#37)**:`.bw-seg-btn-active` 的文字改用 `--dsw-alias-label-primary-foreground`(与开关滑块同款),暗色下不再白底白字;Customize 对话框共用的分段按钮一并生效。
- **长说明收进 info tooltip(#39)**:标签旁新增 `.bw-info` 按钮,优先用官方 `Tooltip`(hover / focus 打开,带 `maxWidth`),宿主没有 Tooltip 时回退原生 `title`;设置页不再渲染 `.bw-hint` 段落,「新增项自动配色」这类百字说明不再占版面。
- **「隐藏较早会话」改说人话(#40)**:标签改为「隐藏超过以下时长未更新的会话」/ `Hide sessions not updated for`,选项改成「关闭 / 3 天 / 7 天 / 14 天 / 30 天」(带单位);hint 只保留例外(当前、置顶、运行中、等待交互仍显示,搜索时显示全部)。21 门词典同步新增 `settings.sessionAge.days`,旧的 `settings.sessionLimit.countActiveHint` 保留但不再渲染。
- **会话位置(#34)**:侧栏「视图选项」新增「嵌套工作区之前 / 嵌套工作区之后」,默认 **之前**(工作区自己的会话先列出),选「之后」恢复内层工作区在前的旧顺序。选择进视图 store(`dsh.betterWorkspace.view.v1` 的 `sessionPosition`),与其它视图偏好一样按浏览器持久化;只改同级渲染顺序,不碰官方 registry 序、组记录或任何标题。
- **测试**:`npm test` **132/132**(新增设置页 tabs / tooltip / 块间距 / 天数单位与 sessionPosition 两条);`node --check` 全部通过。
- **真机验证**(dsh 0.2.2-rc.5 隔离 profile):设置卡三个 tab 的 ARIA 正确;暗色选中项计算样式为深字浅底、亮色为浅字深底;4 个设置块间距 46/46/40px、`.bw-hint` 计数 0;info 按钮 hover 出现官方 Tooltip;中文标签与天数选项正确;旧 `.bw-fold` 全部消失;视图菜单切「之后」后 `sessionPosition:"after"` 落盘、刷新后勾选保持;全程 0 pageerror。

**链接**:[issue #34](https://github.com/KannaKuron/dsh-better-workspace/issues/34) · [issue #36](https://github.com/KannaKuron/dsh-better-workspace/issues/36)

## v0.47.1 — 2026-12-01

**类型**:fix(旧标题显示兼容:迁移后组内不再重复显示完整旧路径)

- **迁移后行标题显示叶子**:v0.47.0 把旧标题里的 `/` 前缀迁成显式组,但有意不改写 `workspace.title`,于是「工作 > 平行帮」下的成员仍显示 `工作/平行帮/Web`,前缀在组内重复。现在只有「行所在上级组的名称按序逐段等于标题前缀」时,树上才显示最后一段;完整标题仍保留在悬停提示与重命名对话框里,标题本身、官方 registry 与组记录都不改。
- **不误短化**:组被改名、行被移到别的组,或用户在 v0.47.0 之后自己输入带 `/` 的标题时,显示恢复完整字符串(分段数或任一段不匹配即放弃兼容),不会把普通斜杠误当旧层级。
- **为什么不做标题重命名**:官方 workspace registry 的标题是**全局唯一**的(重名会报 `workspace/name-conflict: Workspace name 'Back' is already in use`),不同组里的两个 `Back` 也不能同名;自动改短标题既会制造冲突,也会破坏用户原本的命名。显示层兼容零数据改写,旧数据不需要第二次迁移。
- **测试**:冒烟新增「迁移标题显示叶子 / 标题原样 / 组改名后恢复完整 / 普通 `/` 不误判」四条断言;`npm test` **130/130**。

**链接**:[v0.47.1](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.47.1)

## v0.47.0 — 2026-12-01

**类型**:feat / breaking(结构化分组:v0.47.0 起组是宿主数据,不再从标题里的 `/` 派生;[issue #33](https://github.com/KannaKuron/dsh-better-workspace/issues/33))

- **分组成为一等数据**:工作区分组与会话分组不再是从成员标题 `/` 前缀反推的「投影」,而是宿主侧持久化的显式记录(分组 id / 名称 / 父分组 / 同级顺序 + 成员关系)。新建分组、拖拽进出、上下文菜单「移动到分组…」、重命名分组与删除分组都只写这份记录,**任何路径都不再改写工作区或会话标题**;标题里的 `/` 从此只是普通文字,重命名标题不会建组、拆组或改组。
- **宿主持久化**:新增 `$DSH_HOME/storages/better-workspace/groups.json` 与认证路由 `/api/better-workspace/groups/{snapshot,mutate,migrate}`。所有操作(createGroup / renameGroup / moveGroup / deleteGroup / assignSession / assignWorkspace / reorderGroups)在**一次 mutate 里原子执行**:任一操作失败整体不写,revision 不变;移动分组禁止移入自身后代,跨 scope 一律拒绝。删除分组只把子组与成员上移到父级,**绝不删会话或工作区**。宿主实现见 `src/group-store.js` / `src/group-api.js`。
- **官方 workspace registry 仍然是唯一的工作区事实来源**:成员关系、工作区顺序与 `sessionIds` 永远由官方 registry 拥有,本插件只额外记录「某个工作区属于哪个显式组」;从组里拖出工作区只清成员记录并恢复 registry 顺序,不碰官方数据。
- **旧数据一次性迁移**:升级后按 workspace 把旧快照里的 `folders.ws` 声明、旧标题 `/` 层级与 `folderOrder` 转成显式组;按 workspaceId 把旧会话标题层级与 `folders.sess` 转成会话组。workspace 迁移写 `legacyWorkspacesAt`,会话迁移按 `legacySessions[workspaceId]` 各写一次,失败不写标记、下次重试;只迁移 `titleSource === 'user'` 且非 blank 的会话标题,自动标题整条平铺。此前的 `workspaceGroupMode` / `sessionSlash` 开关在迁移时决定是否把标题层级转成组,旧 localStorage 快照保留作回滚。
- **外观键跟着身份走**:旧 `folder:<scope//path>` / `sgroup:<workspaceId>|<path>` 样式键在首轮加载时改写为稳定的 `group:<groupId>`;分组重命名或移动不再丢外观,`workspace:` / `session:` 键不变。
- **三态视图语义**:「磁盘目录」只显示官方磁盘层、隐藏显式组;「磁盘 + 名称」(新装默认)显示磁盘层 + 显式组;「仅名称」不显示磁盘层、只显示显式组。会话分组在三种模式下都显示(它是显式数据,不再受「是否按 / 分组」开关支配)。
- **移除已失去意义的「自动标题保留分组前缀」实验**:标题不再产生分组,嫁接显示层只会让行标题与官方会话名不一致;相关设置开关、缓存 `display` 字段与 `graftTitleDisplay` / `rememberedDisplayOf` 一并移除,旧缓存里的 `display` 在下一次快照丢弃。手动改名仍会更新缓存基线。
- **文档 / 文案**:21 门词典中「名称中的 / 即层级」的提示改为「名称是自由文字,分组由新建 / 拖拽 / 移动维护」;新增 `group.move.hint` 与 `group.saveFailed`,改写 `settings.workspaceGroup.hint` 的三态语义与重命名提示。README / README_EN 全面改写分组模型、迁移、外观键与模式说明。
- **删除任意分组**:分组行不再只有空组才能删除——删除是真实结构操作,子分组与成员上移一级,会话与工作区绝不被删除;21 门 `group.delete.body` 与菜单门控同步改写。
- **自动标题不再被运行时门控**:v0.39.2 的 `allowGroups` / `groupsAllowedFor` 与菜单里恒假的 `groupPrefix` 判断已删除——自动标题(回显首条消息 / LLM 总结)生成的会话同样能通过拖拽、菜单「移动到分组…」与「移出分组」自由分组;`betterWorkspace/titleSource` 投影只保留给旧数据迁移,运行时成员关系完全由显式操作决定。
- **迁移根级过滤修正**:真机迁移时发现旧数据里的工作区标题层级整批丢失——根级工作区的筛选误用了 `diskParentMap.has(workspaceId)`,而这张表对**每个**工作区都写入键(根工作区的值是 `undefined`),导致根集合恒为空,只有显式声明的空组被迁移。现改为 `diskParentMap.get(workspaceId) === undefined`,标题层级、成员关系与 `folderOrder` 顺序都正常进入首个迁移计划;冒烟测试锁死该表达式并禁止 `!diskParentMap.has(` 回潮。
- **单链压缩退役**:真机验证发现旧的「单子级合并」会把父组与子组合成 `父/子` 一行,父组的行消失后无法右键重命名 / 删除 / 移动,直接违背「任意组都可操作」。显式组的每个节点都是真实记录,合并行必然藏掉操作入口,因此 v0.47.0 删除 `compactChains` 偏好、`compressTree` / `materializeChain` 实现与设置卡开关;宿主 Config 从四个 volatile 字段减为 `statusPulse` / `styling` / `appearance` 三个。现在每个组恒占一行,组顺序只由 `reorderGroups` 维护。
- **会话分组选择器不再漏掉组内工作区**:桌面端真机发现,一旦工作区被归入显式工作区分组,「新建会话分组」对话框就显示「还没有工作区」——选择器只递归 `node.workspaces`,而 `buildTree` 把已分组的工作区放在 `node.folders` 的组节点里。现改为先递归 `node.folders` 再收集当前层的 `node.workspaces`,会话分组选择器仍按磁盘层级列出每个工作区(会话组本身不跟随工作区分组);冒烟测试锁死该递归。
- **测试**:`npm test` **130/130**;新增 `tests/group-store.mjs`(18 项:创建 / 重命名 / 移动环检测 / 删除上移 / 成员分配 / 同级重排 / 批量原子回滚 / 两种迁移标记幂等 / normalize 容错 / 原子写与并发串行);客户端旧「标题前缀」用例整体改写为显式分组用例,新增构建树、拖拽提交、新建 / 移动 / 重命名 / 删除对话框、空组渲染、外观键与 provenance 迁移门控断言。

**链接**:[issue #33](https://github.com/KannaKuron/dsh-better-workspace/issues/33)

## v0.46.0 — 2026-11-28

**类型**:chore / breaking + feat(适配 dsh `0.2.3-alpha.3`,并并入 main 的工作区默认预设继承)

- **版本门**:自本版起只服务 dsh `>=0.2.3-alpha.3` / Node.js >= 24.9.0;`engines.dsh`、`peerDependencies["@deepseek-ai/dsh"]` 与 `dsh.plugin.json` 的 `engines.dsh` 同步抬高,旧宿主不再保留双分支。
- **side 会话(v0.46.0 功能修正)**:alpha.3 的 `SessionOrigin` 新增 `'side'`。侧栏可见性与官方 `ui-workspace` `sessionVisible` 对齐——`subagent` 与 `side` 都不进入浏览器列表;`mainSessionIdOf` 改为官方 `currentRowSessionId` 语义:命中 `retainedBy.mainView` 的 side/subagent 行时沿 `parentId` 上溯到所属可见父行,`seen` 防环。修掉了 side 会话被当作普通行显示并计入工作区计数、以及当前行高亮落在不可见子行上的问题。
- **标准 hook 透传**:行内复刻的官方座位占用者不再只传 `useSessionAccess`,而是按宿主实际提供的 `useTheme` / `useMediaQuery` / `useMobile` / `useContextMenu` / `useWorkspaceAccess` / `useDocumentPortal` / `useDocumentViewport` / `useSessionRetainInfo` / `useResource` 等一并透传。
- **弹层锚点单代**:alpha.3 的 `Menu` 契约只剩 `anchorRef` / `anchorPoint`,已删除两处旧的 `getAnchorRect`;对话空态选择器只发 `anchorRef`,工作区/会话右键菜单只发 `anchorPoint`。
- **启动图声明**:`dsh.client.inject` 补上 `@deepseek-ai/dsh-client-ui-primitives`。alpha.3 把它改为立即加载的动态客户端包,自定义 roster 未声明时客户端图标/基础组件会永久降级。
- **并入 main v0.45.0 的工作区默认预设继承([PR #32](https://github.com/KannaKuron/dsh-better-workspace/pull/32))**:工作区默认 agent 预设沿磁盘父级链继承——外层工作区设一次,内层自动跟随;内层可显式覆盖,下拉框选「继承自上层」即清除自己的覆盖。显式覆盖存于插件自有 store(`$DSH_HOME/storages/better-workspace/presets.json`),经认证的 POST 路由 `/api/better-workspace/presets/{list,set}` 读写,不占用宿主 Config;`sessionController.create` 注入有效预设,请求显式带 `agentPreset` 时原样放行。
- **旧默认一次性迁移**:首次启动从 blank 会话的 `agentPreset` 投影读取旧默认(投影缺失才回退 `sessionPersistence.list` 的会话头),写入 `legacyImportedAt`;已有显式条目绝不覆盖,用户主动清除后不迁回,与 `agentPresets.defaultId` 相同的 blank 视为继承。Windows 盘符/UNC 路径按大小写不敏感比较,POSIX 保持敏感。
- **文档**:README / README_EN 的「版本兼容」段落到 alpha.3(运行时下限、side 会话、单代锚点、标准 hook);AGENTS.md 的当前下限、不变量 10 与可见性/锚点描述同步。
- **测试**:`npm test` **126/126** 全绿;覆盖 alpha.3 的 side 可见性、side/subagent 上溯与环、`ui-primitives` inject、无 `getAnchorRect`,以及并入的预设继承 / store / 投影迁移 / `whenReady` / Windows 大小写;peer / manifest / engines 三处断言锁到 `>=0.2.3-alpha.3`;`node --check` 与 `git diff --check` 通过。
- **真机**:dsh 0.2.3-alpha.3 隔离实例(端口 3101,`/tmp/alpha3-home`)装上 0.46.0 后,插件详情页显示 v0.46.0,设置卡 `.bw-plugin-card` 渲染 3 个 fold(`树与列表` / `会话交互` / `外观`),侧栏 `sidebar.workspaces` 树显示「默认工作区 / 新会话」、2 个 `.bw-row` 与 1 个 `.bw-sessionRow`;0 pageerror,控制台只有 3 条 macOS 非 win32 的 `/dsh-gitbash-shell/api/status` 404。
- **真机边界**:并入的预设继承功能沿用 main v0.45.0 在 dsh 0.2.2-rc.5 隔离 profile 的真机验证;本轮合并后只跑自动化测试(126/126),未在 alpha.3 真机重跑父/子工作区继承 UI。
- **分支**:仅提交到 `alpha适配`;已并入 `main` v0.45.0 的两个提交(预设继承功能),但不合并回 `main`、不发 npm(等 dsh 0.2.3 正式版)。

## v0.45.0 — 2026-11-30

**类型**:feat / fix([PR #32](https://github.com/KannaKuron/dsh-better-workspace/pull/32):工作区默认预设沿磁盘层级继承)

- **默认预设可继承**:工作区默认 agent 预设新增磁盘父级链继承——外层工作区设一次,内层工作区自动跟随;内层可显式覆盖,下拉框选「继承自上层」即清除自己的覆盖。显式覆盖存于插件自有 store($DSH_HOME/storages/better-workspace/presets.json),经认证的 POST 路由 `/api/better-workspace/presets/{list,set}` 读写,不占用宿主 Config;宿主在 `sessionController.create` 注入有效预设,请求显式带了 `agentPreset` 时原样放行。
- **旧默认不丢(review blocker)**:旧版的「工作区默认预设」只存在于该工作区常驻 blank 会话的 `agentPreset` 里,升级后 store 初始为空会把旧值当成未覆盖。现在首次启动从 `sessionController.list` 的 blank 会话 **`agentPreset` 投影**迁移一次——设置默认预设只追加 `agent-preset/selected` 事件,会话头仍是创建时的预设,因此投影才是存活记录,仅在投影缺失时回退 `sessionPersistence.list` 的会话头;写入 `legacyImportedAt` 标记。已有显式条目绝不覆盖,用户主动清除后不会被迁回;与 `agentPresets.defaultId` 相同的 blank 视为继承、不写条目。工作区注册表为空、服务未就绪或读取失败时只记录日志并**不写 marker**,下次启动重试;首次建会话会等迁移就绪(5s 上限),迁移失败不阻塞建会话。
- **Windows 路径大小写**:父级链比较对盘符/UNC 路径统一小写后再找最近祖先(host 与 client 同规则),避免 `C:/Repo` 与 `c:/repo/app` 断链;POSIX 路径保持大小写敏感。
- **客户端**:继承/覆盖 store 通过浏览器同源 `fetch` 读取(worker carrier 有 `transport.fetch` 时优先),不依赖宿主侧 `connection.fetch`;清除覆盖、覆盖失效与回继承都在同一对话框完成。
- **文档**:README / README_EN 补充继承、store 位置、认证路由与旧默认迁移说明。
- **真机验证**(dsh 0.2.2-rc.5 隔离 profile):删除 store 后重启,旧「极简」默认自动迁移为显式覆盖,设置对话框显示「极简模式」;在对话框改回「使用全局默认」后重启,store 保持空、`legacyImportedAt` 不变,不迁回;全程 0 pageerror。父/子工作区的继承链由纯函数与集成测试覆盖,未在真机 UI 里再建嵌套工作区。
- **测试**:`npm test` **126/126**;新增旧默认迁移一次性、候选收集、投影优先于会话头、与全局默认相同视为继承、`whenReady` 建会话门控与 Windows 大小写父链断言。

**链接**:[PR #32](https://github.com/KannaKuron/dsh-better-workspace/pull/32)

## v0.45.0-alpha.2 — 2026-11-28

**类型**:chore / breaking(适配 dsh `0.2.3-alpha.2`,抬高宿主下限;**alpha适配 分支内部版本,未发布 npm**)

- **版本门**:自本版起只服务 dsh `>=0.2.3-alpha.1` / Node.js >= 24.9.0;`engines.dsh`、`peerDependencies["@deepseek-ai/dsh"]` 与 `dsh.plugin.json` 的 `engines.dsh` 同步抬高,旧宿主不再保留双分支。`settings.register` 等旧面早已删除,本轮无新增单代清理。
- **alpha.2 契约复核**:逐项对照官方 0.2.3-alpha.2 源码复核本插件依赖的宿主面——`sessionProjections.register`(标题来源投影)、`hooks` / `contextMenus` 软探测、`sidebar.session.row.leading/trailing` 座位、`conversation.hero.workspace` 与 `sidebar.workspaces` 的 ledger 读法、`plugins.bundle.config` 卡片、`configForms` 与 `uiWorkspace.openWorkspace`。本轮未发现破坏性变化,功能代码零改动,只改版本门、注释与文档。
- **文档**:README / README_EN 的「版本兼容」段落到 alpha.2(运行时下限、自 v0.45.0 起单代、官方 hooks / contextMenus / seats / bundle config 契约、Menu 的 `anchorRef` / `anchorPoint` 两套定位);AGENTS.md 的当前下限与不变量 10 同步;`src/index.js` 的 Config 注释改 alpha.1。
- **测试**:`npm test` **117/117** 全绿;冒烟测试的 peer / manifest / engines 三处断言锁到 `>=0.2.3-alpha.1`;`node --check` 与 `git diff --check` 通过。
- **分支**:仅提交到 `alpha适配`;本版不合并 `main`、不发 npm(等 dsh 0.2.3 正式版)。

## v0.44.2 — 2026-11-28

**类型**:fix([PR #31](https://github.com/KannaKuron/dsh-better-workspace/pull/31):添加工作区面板不再自行跳回 `~`)

- **根因**:添加工作区面板的目录浏览状态以官方 slot 占用者的注入面(face)为依赖;侧栏每次快照 tick 都会重新调用 `entry.inject()`,返回一个新的 face 对象,于是任何无关的侧栏更新都会重跑面板 effect、清空 Miller 分栏并重新列出宿主 home 目录。表现为面板自己跳回 `~`、新建目录立刻丢失选中。
- **修法**:`src/client.js:8021` 新增 `flowFaceCache = new WeakMap()` 与 `flowFaceOf(entry)`;以官方在两次 mutation 之间保持稳定的 ledger entry 为键缓存注入面,只有成功返回对象时才写入缓存,构建失败不缓存以便下次渲染重试。两处内联 `entry.inject()` 都改走该函数,面板依赖不再随侧栏 tick 变化。
- **测试**:`npm test` **117/117**。

**链接**:[PR #31](https://github.com/KannaKuron/dsh-better-workspace/pull/31)

## v0.44.1 — 2026-11-21

**类型**:fix([#30](https://github.com/KannaKuron/dsh-better-workspace/issues/30):会话行首的第三方装饰不再被丢弃)

- **列表座位要画全部占用者**:`sidebar.session.row.leading` 在官方是 `kind: 'list'` 座位,官方 `Rows.tsx` 每行渲染 `renderSlot` 返回的**每一个**占用者;本插件旧实现 `scheduleSeatOf` 只取 `slots.entries(...)[0]` —— 而 `@deepseek-ai/dsh-client-ui-schedule` 的日程标记 order 10 常年排在首位,于是 dsh-plugin-mark-unread 的未读点、dsh-session-menu 的未读 / 错误点全部被静默丢弃。现在改读 `seatEntriesReader('sidebar.session.row.leading')` 列表,逐个包进 `QuietBoundary`(某一个抛错只丢自己);行首单元格与官方规则一致,仅在行主状态空闲、非 blank、非归档时绘制。
- **`inject` 是可选字段**:官方 `ctx.slots.register({ inject? })` 允许没有注入面的占用者;dsh-session-menu 0.1.3 的 leading / hover / row.action 三个座位都不带 `inject`,旧代码 `typeof entry.inject !== 'function'` 把它们整批过滤。现在只要求 `entry.component`:`inject` 在场时照旧绑定 `use<Name>` 选择器钩子,缺席时传 null 面(不注入任何额外 props);`inject()` 抛错也只丢该占用者的注入面,不牵连同座位的其他占用者。
- **真机验证**(隔离 profile:本插件 tarball + dsh-plugin-mark-unread 0.1.2 + dsh-session-menu 0.1.3 同装):同一会话行标记未读后,行首同时出现 `.dsm-dot[data-session-menu-mark="unread"]` 与 `.dsh-mu-dot[data-dsh-mark-unread="dot"]`;悬停卡出现 `.dsm-hover-lines`(工作目录 + 已标记为未读);两个插件的「标记为未读」右键项都在;全程 0 pageerror。
- **测试**:`npm test` **117/117**;冒烟断言改为列表渲染(`leadingSeats`)与 inject 可选(不再要求每一项都有 `inject`,`scheduleSeatReader` 已删)。
- **文档**:AGENTS.md「官方座位占用者的通用读法」改写为「`kind:'list'` 必须渲染全部占用者,single 才取 `[0]`;inject 可选」;README / README_EN 的 rc.1 契约行注明同一事实。

**链接**:[issue #30](https://github.com/KannaKuron/dsh-better-workspace/issues/30)

## v0.44.0 — 2026-11-21

**类型**:feat / fix([#29](https://github.com/KannaKuron/dsh-better-workspace/issues/29):会话分组拖拽排序、拖拽改层级、批量移入分组)

- **会话分组可拖拽**:会话分组行不再是只接会话的投放目标,它自己也能被拖。行分外/中/后三带(与工作区分组行同一套 30%/40%/30% 几何):中带落进该分组(成为它的子分组),外两带落在该分组前后(同级重排)。沿用工作区行的一帧延迟 arm(`wsDragArmTimer`)规避 Chromium 在 dragstart 同帧重渲染取消手势的老问题,并在 `onDragEnd` 保留 resting-drag 兜底提交。拖拽源与目标同父时**只写顺序、绝不改标题**;跨父时先按前缀批量改写成员标题,再迁移 `folders.sess` 里的显式空分组声明,保证空的声明分组拖走后不会凭空消失。
- **拖出回顶层**:把嵌套分组拖到它所属的工作区行、或树里任何空白处(根容器 `bw-root-drop-out`),即提升回该工作区的根层末尾。自环与后代目标一律拒绝(不 preventDefault,让平台自带「禁止」光标说真话)。
- **持久化**:视图 store 新增 `sessionGroupOrder`(parentKey → 分组名数组;parentKey = `workspaceId + '|' + 父分组路径`,根层是 `workspaceId + '|' + ''`),新 action `setSessionGroupOrder` 与既有 `setFolderOrder` 同构(空数组即删键);两个箱子**故意分开** —— 工作区层按 idPrefix 建键、会话层按 workspaceId 前缀建键,不可能碰撞。`buildSessionTree` 新增第 5 参读取该顺序,未列出的分组按名字兜底追加。顺序、折叠状态、显式分组声明三者都在既有的 `dsh.betterWorkspace.view.v1` 里,没有新增第三种持久化。
- **批量移入分组(多选)**:会话行右键新增「选择会话 / 取消选择」,进入选择态后行首出现勾选框、点行体即切换归属(绝不导航),顶部出现批量条(已选 N 个会话 / 移动到分组… / 取消选择);「移动到分组…」复用既有分组对话框,提交走 `submitGroupMove` 的 `batch` 分支逐个改前缀。选择是瞬时手势,**不进 store**(刷新不复活半截选择);快照里已消失的会话会惰性从选择袋里剔除,不留幽灵成员。选中多行时拖拽其中任一行,整批一起落进目标分组。
- **21 门词典**:新增 `batch.select` / `batch.deselect` / `batch.title` / `batch.count` / `batch.clear`,zh/en 加在 `menu.sessionId` 之后,其余 19 门逐门补齐;zh 与 en 各 178 键,19 门 LOCALES 键集与 zh 完全相等。
- **测试**:`npm test` **117/117** 全绿(新增 tests/session-groups.mjs 19 项)。测试抓出并修掉三个真实缺陷:① `orderTokensWith` 在 `name === targetName` 时会把行静默挪到末尾(现已短路返回原序);② `submitGroupMove` 的 `batch` 分支原本排在单目标前导之后,批量「移出分组」(空组名)会被「标题未变化」的短路吞掉(现已前置);③ 单列表视图里批量勾选只出了批量条、行上没有勾选框 —— 选择作用域与拖拽作用域本是两回事,现在 `renderSessionRow` 多一个独立的 `selectScopeId` 参数,flat 视图按会话归属的工作区作答。冒烟中若干计数守卫同步更新(renameByUser 11 处、`dragDroppedRef` 9 处、buildSessionTree 调用点 5 处)。
- **兼容**:会话行的三个 provider 图标 DOM 契约(class token `bw-sessionRow`、标题 `bw-row-label bw-title`、行键 `session:<id>`)**未改动**;折叠、置顶、归档、搜索、限量展开与既有拖拽语义全部保持。

**类型**:fix（对齐原生侧栏的「展开更多」收起行为）

- 手动收起工作区时，清除该工作区及其子工作区的临时「展开更多」状态。重新打开时恢复已设置的会话预览数量；兄弟分支、子工作区开关、搜索和现有必显会话规则不变。

**类型**:fix（会话预览逐批展开）

- 点击「展开更多」每次追加 5 条会话（不足 5 条则展开剩余），全部显示后可「收起」回到当前预览数量。现有数量设置和必显规则不变。

**类型**:feat / fix（[#8](https://github.com/KannaKuron/dsh-better-workspace/issues/8)）

- 保留会话数量预设和默认值，新增自定义数量及默认关闭的「活跃会话计入名额」。
- 搜索不受浏览时的会话数量限制，折叠在「展开更多」里的会话也能直接搜到。

## v0.43.1 — 2026-11-18

**类型**:fix(issue #25:手动改名后侧栏仍显示旧分组前缀)

- **用户改名是权威来源**:`rememberAllTitles` 读取宿主 `betterWorkspace/titleSource` 投影;来源为 `user` 时不再调用 `graftTitleDisplay`,并丢弃之前自动改名留下的 `display`。已被污染的 `display` 会在下一次快照自愈。
- **渲染门控**:`rowTitleOf` 的嫁接分支同样要求来源不是 `user`;自动标题(provider/fallback)仍保留“只换叶子、保留分组前缀”的原特性。
- **缓存基线同步**:`renameByUser` 把用户输入的新标题传给 `forgetDisplay(id, title)`,缓存里的 `title` 直接改成新名字,后续快照不会再把旧前缀拼回来;缺少缓存项时也会建立新基线。
- **测试**:`npm test` **90/90**;新增用户来源不嫁接、污染 display 自愈、provider 仍嫁接及 `rowTitleOf` 来源门控断言。
- **链接**:[issue #25](https://github.com/KannaKuron/dsh-better-workspace/issues/25)

## v0.43.0 — 2026-11-12

**类型**:fix(适配 dsh 0.2.2-rc.2 的 Menu 锚点契约)

- **菜单锚点**:官方 `Menu` 在 rc.2 删除了 `getAnchorRect`,改用 `anchorRef`(元素锚点)与 `anchorPoint`(坐标锚点)。对话空态工作区选择器改为把 owner chip 的 ref 传给 `anchorRef`;工作区/会话右键菜单把事件坐标传给 `anchorPoint`。两处都保留旧的 `getAnchorRect`,因此 rc.1 仍按原路径工作。
- **其余 rc.2 漂移复核**:`ui-workspace` 删除的 `openWorkspaceMenu` / `openSessionMenu` 注入本插件未使用;`contextMenus.open` 新增的可选 `{button}`、`ui-slots` 新增的 `hoc` 座位类型均无影响。
- **验证**:`node --check src/client.js` 通过;`npm test` **90 项全绿**;新增/更新的冒烟断言锁住两套锚点 prop。

## v0.42.0 — 2026-11-10

**类型**:feat(issue #24:图标选择分 tab + Emoji;issue #23:与 provider 图标插件共存)

### feat(#24)
- **图标区拆成两个 tab**:外观自定义的图标区新增 `role="tablist"`——「默认图标」保留原有 69 个 dsh primitives 候选网格;「Emoji」提供 66 个常用字形 + 自由输入(上限 24 个 UTF-16 单元,拒绝纯文本与不含 pictographic 码点的串)。选中即在底部实时预览生效。
- **存值与兼容**:Emoji 存为 `emoji:<字形>` 前缀值,不进入宿主导出过滤,也不影响旧图标名;刷新、切换主题、默认外观继承均照常。图标(含 Emoji)仍只作用于工作区与工作区分组行,会话行没有图标位。
- **21 门词典**:新增 `custom.icon.defaults` / `custom.icon.emoji` / `custom.icon.emojiHint`,21 份词典键集一致。

### fix(#23)
- **与会话 provider 图标插件共存**:`dsh-sidebar-session-provider-icon` 不是 slot 插件,而是用 MutationObserver 按官方 DOM 约定注入徽标。本插件补齐它依赖的三个标记:会话行 class token `bw-sessionRow`、标题 class `bw-row-label bw-title`(`bw-title` 最后)、行键 `session:<id>`(经 `data-row-key` 自动透传)。**只改本插件,对方无需修改**,也不引入依赖。
- **行内布局**:provider 徽标紧贴 leading cell(`.bw-session-row > span[data-dsh-provider-logo]{margin-left:0}`);对方未安装时选择器不命中。

### 验证
- 冒烟 `npm test`:90 项全绿(0 fail);`node --check` 三个 client 文件通过;新增静态守卫覆盖 Emoji 解析矩阵(ZWJ 家庭、彩虹旗、拒绝纯文本/图标名/空白)、tab 结构、21 门键集与三处 provider DOM 契约。
- 隔离 rc.1 Web 真机:Emoji tab 选择与自由输入、刷新持久化;安装 `dsh-sidebar-session-provider-icon@0.1.13` 后会话标题前出现 provider 徽标;零 pageerror。
- 桌面客户端本轮未单独复验;同一 client 渲染面,Web 隔离实例覆盖本次交互。
- 相关:#24(https://github.com/KannaKuron/dsh-better-workspace/issues/24)、#23(https://github.com/KannaKuron/dsh-better-workspace/issues/23)。

## v0.41.0 — 2026-11-07

**类型**:feat(新增「隐藏较早会话」纯视图过滤,整理自 PR #21)

### feat
- **设置卡时间窗**:新增「隐藏较早会话」分段控件——关闭 / 3 / 7 / 14 / 30 天,写入视图 store 的 `prefs.sessionAgeDays`(默认 0 = 关闭;旧快照缺键按 0 读取)。只按 `SessionSummary.updatedAt`(epoch ms)过滤当前视图,**不归档、不写回会话数据**;调回「关闭」立即恢复全部行。
- **豁免与搜索**:blank 占位、当前会话、置顶、运行中、等待交互、刚完成、带子代理(`subagents > 0`)以及 `updatedAt` 未知(0)的会话始终显示;搜索时绕过时间窗,显示全部匹配。
- **统一入口**:`visibleSessionsOf(workspace) = filterSessionsByAge(sessionsOf(workspace), sessionAgeDays, currentId, searching)` 同时服务会话树、工作区计数、flat 单列表、Ungrouped 桶与「仅显示已归档」的 `workspaceVisible`。全局 only 档下,年龄过滤后没有可见归档会话的工作区整行隐藏;工作区自己 override 为 only 的空行仍保留(唯一能改回来的入口)。
- **21 门词典**:新增 `settings.sessionAge` / `settings.sessionAge.off` / `settings.sessionAge.hint`,全部语言与 zh 键集一致。

### fix(整理 PR #21 时修复的阻断项)
- **设置卡崩溃**:`BetterWorkspaceSettings` 误读 `prefsMap.sessionAgeDays`(该作用域只有 `prefs`),改为 `prefs.sessionAgeDays`。
- **浏览器作用域缺变量**:`BetterBrowser` 原先没有定义 `sessionAgeDays`,树 / 计数 / flat / Ungrouped 多处会 ReferenceError;补 `prefsMap` 读取与 0–365 夹取。
- **only 档计数语义**:`workspaceVisible` 改用 `visibleSessionsOf`,避免全局「仅显示已归档」+ 归档会话全部超窗时渲染 count=0 的空工作区行。
- **文档与词典**:README / README_EN 新 bullet 拆行;英文不再复用中文、繁体中文不再使用简体、其余语言补齐本地化。
- **测试**:新增可执行的 `filterSessionsByAge` 纯函数断言(旧行隐藏、近期保留、关闭 / 搜索全显、各类豁免、当前 id 归属),并对设置卡与浏览器的作用域、`visibleSessionsOf` 接入点做静态守卫。

### 验证
- 冒烟 `npm test`:89 项全绿(0 fail);`node --check src/client.js`、`node --check src/client.locales.js` 通过。
- 隔离 rc.1 Web 真机(dsh 0.2.2-rc.1,合成 5 个会话覆盖 1 小时 / 10 天 / 置顶 / 归档 / 当前):43 项检查全绿,零 pageerror / console error。覆盖 0→3→7→14→30 天、旧 idle 隐藏与恢复、工作区计数同步、当前 / 置顶豁免、搜索绕过、flat、Ungrouped、本地 / 全局 only 组合与保留空行、关闭恢复、刷新后 `sessionAgeDays=3` 局部持久化。
- 桌面客户端本轮未单独复验;同一 client 渲染面,Web 隔离实例覆盖本次交互。
- 相关:PR #21(https://github.com/KannaKuron/dsh-better-workspace/pull/21)。

## v0.40.2 — 2026-11-07

**类型**:fix(修复 issue #22:官方工作区重命名 / 删除菜单在自绘侧栏下不弹窗)

### fix
- **官方工作区动作请求接回本地对话框**:官方 workspace browser 把「重命名 / 删除工作区」请求写入私有 `hooks.workspaceActionRequest`,唯一消费者是官方 `<WorkspaceDialogs>`。本插件以 priority -1 遮蔽 `sidebar.workspaces` 后官方 browser 不挂载,请求无人消费,点菜单没有任何反应(禁用插件、官方 browser 重新挂载后才补弹)。现在从被遮蔽座位的 entry 订阅该请求,复用本地 `ws-rename` / `ws-delete` 对话框;确认、取消、关闭与失败都调用 `settleWorkspaceAction()` 结清请求,避免积压重放。
- **只接管 rename / delete**:其它 action 不处理;目标 workspaceId 为空时忽略。本地右键菜单仍直接打开同一对话框,不修改官方菜单,也不写回请求字段。
- **失败不丢错误**:工作区动作失败时保留错误文本并结清请求;成功与取消先结清再关闭。

### 验证
- 冒烟 `npm test`:88 项全绿(新增静态守卫:订阅 `hooks.workspaceActionRequest`、读取 `settleWorkspaceAction`、action 过滤、dialog 映射、成功 / 取消 / 失败 settle,且禁止 `workspaceActionRequest.set(` 回写)。
- 隔离 rc.1 Web 真机(dsh 0.2.2-rc.1):官方右键菜单点「删除工作区」弹出本地删除对话框,取消后工作区保留;点「重命名」弹出本地重命名对话框,改为 `Issue22 Renamed` 后行文本立即更新,刷新后仍保持;零 pageerror / console error。
- 桌面客户端本轮未单独复验;同一 client 渲染面与官方共享菜单,Web 隔离实例覆盖本次交互。
- 相关:#22(https://github.com/KannaKuron/dsh-better-workspace/issues/22)。

## v0.40.1 — 2026-11-07

**类型**:fix(修复 issue #20:工作区没有待命新会话时设置默认预设崩溃)

### fix
- **无待命 blank 的默认预设编辑**:BetterBrowser 是模块层组件,作用域里没有 `sessions` 服务;原无 blank 分支直接调 `sessions.create`,既抛 `sessions is not defined`,又只创建孤立会话、不写工作区成员关系。现在经 `browserInjected` 注入 `uiWorkspace.openWorkspace(workspaceId, undefined, { agentPreset })`——官方 New Session 路径,同一次操作写入 membership、reveal 新 blank 并切换为当前会话,确认后侧栏立即出现新行。`connectWorkspace` 只建成员不导航,而 blank 行仅当前选中时绘制,会一直隐藏到刷新,不能替代 `openWorkspace`。
- **弹窗提示**:`WorkspacePresetDialog` 现在接收 `hasBlank`;无待命 blank 时显示「该工作区暂无待命的新会话,确认后将预备一个使用所选预设的新会话作为工作区默认」,不再显示「当前预设未知」。
- 保持 standing blank 的 `presetFace.select` 分支不变;创建失败仍以 `{ ok: false, refusal }` 显示在弹窗内,对话框不关闭。

### 验证
- 冒烟 `npm test`:87 项全绿(新增 issue #20 守卫:no-blank 分支走 `openWorkspace`、无裸 `sessions.create` / `createSession` / `connectWorkspace`、注入面、`hasBlank`、错误转 refusal)。
- 隔离 rc.1 Web 真机(dsh 0.2.2-rc.1):归档自动 blank 后工作区只剩一个非 blank 会话;打开「修改工作区默认预设」显示预备提示;选 PTC 确认后 253ms 内新行出现且带 `bw-row-current`,对话框关闭、toast「已更新工作区默认预设」,无 `sessions is not defined`,零 pageerror / console error;workspace store 的 `sessionIds` 含新会话,会话头 `agentPreset: "ptc"`、`cwd: "/Users/kanna/sandbox"`;无需刷新。
- 桌面客户端本轮未单独复验;同一 client 渲染面与官方 blank 路径,Web 隔离实例覆盖本次交互。
- 相关:#20(https://github.com/KannaKuron/dsh-better-workspace/issues/20)。

## v0.40.0 — 2026-11-06

**类型**:feat(工作区级归档筛选:单个工作区可覆盖全局三态,默认跟随全局)

### feat
- **工作区右键「筛选会话」子菜单**:工作区行新增四态选择——跟随全局(默认)/ 隐藏已归档 / 全部对话(显示已归档)/ 仅显示已归档。选择只写入该工作区的覆盖,不修改全局 `archivedFilter`,其他工作区保持原样;解决了「全局切到全部对话后所有工作区一起摊开」的问题。
- **存储**:视图 store 新增 `workspaceArchivedFilters`(workspaceId → `default|show|only`;缺键 = 跟随全局)。`setWorkspaceArchivedFilter` 只接受三字面量,选择「跟随全局」删除该键;旧快照缺键、坏值均回退跟随全局。
- **渲染语义**:`effectiveArchivedFilterOf(workspace)` 本地覆盖优先,`sessionsOf`、工作区可见性、计数、搜索、拖拽与 flat 视图全部继承。**only 档下工作区自己选了 only 且没有归档会话时仍保留空行**,否则唯一能改回来的右键入口会随行消失;全局 only 的原有「无归档会话工作区整行隐藏」不变。
- **菜单接入**:官方共享 `contextMenus` 通过 `children` 渲染子菜单(共享菜单无 selectedIds,勾选放在 label);无 primitives Menu 时同一批 id 平铺进自绘菜单,保证两条渲染路径行为一致。父项文案定为「筛选会话」/「Filter sessions」,与全局筛选用词一致。
- **词典**:新增 5 键并同步全部 21 门语言(zh / en + ar / de / fr / hi / id / it / ja / ko / nl / pl / pt / ru / sv / th / tr / vi / zh-HK / zh-MO / zh-TW)。

### 验证
- 冒烟 `npm test`:86 项全绿(新增工作区级归档筛选守卫:store/action/selector、`sessionsOf`、空 only 覆盖保留、子菜单与 fallback、官方 bridge children、21 门键计数)。
- 隔离 rc.1 Web 真机(dsh 0.2.2-rc.1,3 个工作区 14 个会话):默认 2/4/2;QQBot 单区「全部对话」2/5/2 且刷新后保持;全局「全部对话」8/5/2;QQBot 单区「隐藏」8/4/2、「仅显示」8/1/2;Web 单区「仅显示」8/1/0 且空工作区行仍在、可改回;全局 only 6/1/2 行为不变;勾选态与「跟随全局」清除覆盖均正确;零 pageerror / console error。
- `node --check src/client.js src/client.locales.js`:通过。
- 桌面客户端本轮未单独复验;同一 client 渲染面与官方共享菜单,Web 隔离实例覆盖本次交互。

## v0.39.2 — 2026-11-05

**类型**:fix(修复 issue #19:自动标题被按 `/` 拆成多级,`~/` 路径与成对引号漏判)

### fix
- **按标题来源决定是否分组**:客户端 `SessionSummary` 不携带标题来源,新增 host 半 summary projection `betterWorkspace/titleSource`(经 `sessionProjections.register`),只折叠 `session/title` 事件的 `data.source.kind`,以 `string|null` 随会话列表下发。client 半 `groupsAllowedFor` 仅允许 `source === undefined || source === 'user'` 按 `/` 分组:自动标题(fallback 回显 / provider/LLM 总结)整条单段,用户显式改名/拖组(user)才建层级。
- **删除 quote-on-land**:旧机制在会话落地 20s 后把带 `/` 的标题整串包 `“”` 并写宿主标题,会把自动标题 pin 成用户标题、阻断后续 AI 命名;整段删除,`renameByUser` 只做 forgetDisplay + renameSession。来源缺失(`{}` / 旧投影缓存)时回退到原有路径/引号解析兜底,不迁移任何数据。
- **标题解析修正**:`titleQuotesPath` 的路径 token 现在识别 `~/`、`./`、`../` 与盘符路径,不必凑满两个 `/`;成对引号段只有内部含 `/` 才成为树节点,否则并回普通文本——`目标显示"受阻"的含义` 不再被拆成三段,`读取 ~/.dsh/...` 整行平铺。
- **手动分组保持可用**:拖拽/菜单移入分组统一走 `leafForGroup`,opaque 源整串包 `“”` 再拼组前缀;opaque 行拖到根层也包引号,且不提供「移出分组」。
- **依赖**:host 半新增动态 `import('zod')`(注册投影用),peer/dev 声明 `zod ^4.4.3`;`files` 加入 `src/title-source.js`。

### 验证
- 冒烟 `npm test`:85 项全绿(新增 title provenance projection 折叠测试;标题解析/来源门控/拖拽测试覆盖 `~/...`、`./a/b`、`../a/b`、`目标显示"受阻"的含义`、`web/"受阻"`)。
- `node --check src/client.js src/index.js src/title-source.js`:通过。
- 隔离 rc.1 web 真机(dsh 0.2.2-rc.1):插件页显示 v0.39.2、设置卡与侧栏树正常、零 pageerror/console error;新会话 `读取 ~/.dsh/...`、`目标显示"受阻"的含义`、`alpha/beta` 的 fallback 与 provider 自动标题均单行平铺;手动重命名为 `web/"受阻"` 后正确成组。桌面客户端内置 dsh 低于本轮下限,未在本版复验。
- 相关:#19(https://github.com/KannaKuron/dsh-better-workspace/issues/19)。

## v0.39.1 — 2026-11-05

**类型**:fix(修复 issue #18:普通 Fork 被误计为运行中的子代理)

### fix
- **父行误显示运行环**:`subagentRunningCounts` 原来沿所有 `parentId` 链遍历,`SessionSummary` 里普通 Fork 也会保留父会话 id,于是空闲父行被正在运行的 Fork 计成子代理,显示运行环。现在只把 `origin === 'subagent'` 的会话当作子代理;Fork 不再进入计数,自己的运行环照常显示。
- **陈旧 running 覆盖实时状态**:子代理计数与行`running`都改为实时 `SessionStatus.running` 优先、仅在字段缺席时回退 summary;显式 `false` 不再被陈旧的 `summary.running === true` 压回 true。与官方 `ui-workspace` 的 `status?.running ?? s.running` 语义一致。
- 新增 #18 回归测试:普通 Fork 不计、真实子代理及其嵌套子代理计入、live `false` 覆盖陈旧 summary;冒烟 84/84 通过。

### 验证
- `npm test`:84 项全绿。
- `node --check src/client.js`:通过。
- 相关:#18(https://github.com/KannaKuron/dsh-better-workspace/issues/18)。

## v0.39.0 — 2026-11-05

**类型**:breaking(收敛到 dsh 0.2.2-rc.1 单代基线)

### breaking
- **运行时下限**:`engines.dsh` 与 `peerDependencies["@deepseek-ai/dsh"]` 改为 `>=0.2.2-rc.1`(不设上界),`engines.node` 改为 `>=24.9.0`,`@deepseek-ai/schemastery` 对齐到 `^3.19.0`。删除 `@deepseek-ai/dsh-settings` 的 peer 声明与 optional 标记——host 半已不再使用它。
- **host 半删除旧设置面**:`src/index.js` 移除 0.1.6 时代的 `settingsNamespace()` / `settings.register('better-workspace', ...)` 整段、`legacySettings` 探测、`live()` 与 `valueOf()`;rc.1 的 `Context.settings` 是 `SettingsForms`,没有 `register`。`Config` 继续静态导出四个 volatile 字段(compactChains / statusPulse / styling / appearance),schemastery 仍动态 import,解析失败时 `Config` 降级为 undefined。
- **client 半删除 rc.1 不可达分支**:`SessionListState.current` 回落(rc.1 只有 `retainedBy.mainView`)、`projectionValues.schedule` 自绘角标全链、`parentSessionId` 旧拼写、`useSessionPendingInteraction` 旧 pending 源、`forkError` 镜像与 toast(0.2.1-alpha.5 已退役)、`settingsScope` 探测与整段手动跨端同步 UI(含 `importHost` / `mergeHost` / `useHostScope` / `IS_DESKTOP_SURFACE`)、pre-rc.2 归档筛选两开关回退、`ICON_ALIASES` 死映射。
- **同步清理物化资产**:21 门词典各删 14 键(11 个 `settings.group.sync` / `sync.*`、`schedule.active`、`shortcut.forkFailed` / `shortcut.noCompletedTurn`),`src/client.locales.js` 3744 → 3450 行;样式删除 `.bw-sync-*`、`.bw-schedule-badge` 及其 hover 选择器、已退役 fork 提示注释与文件尾过时的 browse 注释。
- **只保留单设置座位**:`plugins.bundle.config`(按包名 `dsh-better-workspace`);`settings.plugin.item` 不再注册,冒烟断言不存在。`configForms.get('better-workspace')` 的参数是 Host plugin entry id(对应 `cordis.patch.yml` 的 row id),不是包名。
- **文档同步**:README / README_EN 的版本下限、跨端同步、旧宿主回退与「不碰私有 API」叙述重写;AGENTS 新增「单代基线与大版本清理纪律」,并改写双设置座位、`SessionListState.current`、schedule 双源、`useSessionPendingInteraction`、`settingsScope` / `register`、peer 门禁与跨端同步等旧事实。

### fix
- **设置写入只碰 Config 声明的字段**:`setPref` 现在仅在 `HOST_CONFIG_FIELDS`(compactChains / statusPulse / styling / appearance)内调用 `scopeSet`,其余视图偏好只写本地 store。此前 sessionLimit / graftTitlePrefix / rowActions / density / showCount / autoStyle 每次切换都会向 rc.1 提交一次非 volatile 字段写入,被 `Config field ... is not volatile` 拒绝并告警。
- **改名私有桥显式化**:保留 `sessions.binding → sessions.manager.rename → sessions.using` 三层。tier1 `binding` 与 tier3 `using` 是 rc.1 公开面;tier2 的 `sessions.manager` 是 `ClientSessions` 的 TS private 字段,仅为「改名不打开历史」保留,代码内已标注 PRIVATE BRIDGE,官方公开后删除。
- **用户数据迁移保留**:`workspaceSlashOf` / `workspaceGroupModeOf`(旧快照键)、`readAppearance`(缺 stroke 键按旧版开启)、`iconOf` 与 `resolveIconName`(去尾部数字 + `base + Regular/Medium`,覆盖 `IconSendOutline16 → IconSendOutlineRegular`)、`auto:N` 颜色 token 与标题缓存均未改动。

### 验证
- 冒烟 `npm test`:83 项全绿。
- `node --check` 覆盖 `src/client.js`、`src/index.js`、`src/client.locales.js`、`src/client.styles.js`。
- 隔离实例真机(dsh 0.2.2-rc.1,Web):插件面板显示 v0.39.0;侧栏 `.bw-root` 两层树、折叠、置顶/归档按钮正常,零 pageerror;设置卡 `.bw-settings` 三节可展开,切换「状态呼吸灯」后当前 profile 的 `cordis.patch.yml` 写入 `- id: better-workspace / config.statusPulse: false`。
- 桌面客户端内置 dsh 0.2.1-rc.5,低于本版 `engines.dsh` 下限,本轮未做 rc.1 桌面真机;客户端升级到 rc.1 后补验两端。

## v0.38.2 — 2026-11-04

**类型**:fix(适配 dsh 0.2.2-rc.1:侧栏官方行内按钮补 `useSessionAccess`)

### fix
- **首条会话渲染时侧栏降级**:rc.1 把 `useSessionAccess` 提升为全局标准 hook,官方 `sidebar.workspaces.session.row.action` 的 pin/archive 按钮直接调用它。本插件自绘侧栏用 `ShippedSeatOccupant` 手工复刻座位时只合并了 owner props、inject face 与 `t`,没有注入全局标准 hook,官方按钮收到 `undefined` 后抛 `TypeError: useSessionAccess is not a function`,整块侧栏被错误边界降级为空。
- **修复**:`BetterBrowser` 读取 rc.1 注入的 `useSessionAccess`,经 `sessionActions.standardProps` 透传给 row.action / trailing / hover / leading 四类官方座位;`ShippedSeatOccupant` 按官方顺序先合并标准 hook,再合并 owner props 与 inject face。旧宿主没有该 hook 时省略该 prop,不改变既有座位行为;官方按钮保留,自绘 fallback 按钮的退出条件不变。
- **真机**:dsh 0.2.2-rc.1 隔离实例新建会话后侧栏不再出现 render error;官方置顶按钮悬停出现、点击后变为「取消置顶」,再次点击恢复,无 `data-region-degraded`。唯一控制台 404 是 macOS 上不注册的 gitbash status 路由,与本插件无关。
- **兼容性复核**:ModuleLoader 与 package-local chunk 正常;`contextMenus` 补充项仍与官方条目同席;`ui-settings` 新增的可选 `settings.section.icon` 未使用;`ui-conversation` 的「固定浮层应 portal 到 body」不涉及本插件的注入面。
- 测试:84 项全绿(新增 1 项座位标准 hook 契约)。peer 下限保持 `>=0.1.6-alpha.2`,不设上界。

## v0.38.1 — 2026-11-04

**类型**:chore(把词典与样式表拆成官方 package-local client chunk,压缩主入口)

### chore
- **主入口从 11,927 行降到 7,945 行**:21 门语言的词典移入 `src/client.locales.js`,全量 CSS 移入 `src/client.styles.js`。两份文件都通过官方 ModuleLoader 的 package-local chunk 机制注册(`chunk: 'client.*.js'`),由 `src/client.js` 在 `apply()` 里用 `require.async('./client.*.js')` 按需拉取;不是 package entry,也不增加 `exports` 子路径。
- **仓库仍然无构建、单一客户端入口**:没有引入打包器、没有发布前拼接;chunk 工厂同步执行,内部只返回纯数据/字符串。`package.json` 的 `files[]` 收录两份 chunk,保证 npm tarball 与宿主静态路由都能取到。
- **加载失败局部降级**:词典 chunk 失败时保留英文回退键并 warn,样式 chunk 失败时界面保持无样式但座位照常注册;两种情况都不阻断侧栏、设置卡与右键菜单。
- `AGENTS.md` 更新目录地图,并把「无构建,单文件客户端」不变量改写为「单一客户端入口 + 官方 chunk」,记录文件名正则、`files[]` 与「chunk 不是 package subpath」的契约。

### fix
- 词典注册保持官方语言表形状:`ctx.locale.register(NS, Object.assign({ zh, en }, LOCALES))`。拆分时一度误写成把三张表摊平成单层对象,真机启动即报 `locale id "search.placeholder" is not a BCP 47-style tag` 并导致整本词典不生效;现在 chunk 只负责搬运三张表,注册仍按语言标签映射。

### 验证
- 冒烟 83/83 通过(基线 82 + 新增 chunk 契约测试);`node --check` 覆盖 `src/client.js`、`src/client.locales.js`、`src/client.styles.js`。
- `npm pack --dry-run` 共 13 个文件,两份 chunk 均以 `src/client.*.js` 入包。
- 隔离实例真机验证(dsh 0.2.2-alpha.3 + 本地 tarball 0.38.1,Playwright + 本机 Chrome):`/plugins/dsh-better-workspace/client.locales.js` 与 `client.styles.js` 均返回 200,侧栏正常渲染「工作区 / 默认工作区 / 新会话」等中文文案,样式生效,console 无 `dictionary registration failed`、无 chunk 加载错误。

## v0.38.0 — 2026-11-03

**类型**:feat(适配 dsh 0.2.2-alpha.3:会话/工作区右键菜单接入官方统一菜单)

### feat
- **会话/工作区行改用官方共享右键菜单**:宿主提供 `contextMenus` 时,这两类行直接 `contextMenus.open` 官方菜单,不再自绘条目——官方已有的置顶 / 重命名 / 分叉 / 复制 Session ID / 归档 / 工作区重命名 / 删除,以及官方今后新增的条目都会自动出现。插件只注册两条补充贡献(`bw-session-extras` / `bw-workspace-extras`,order 700):移动到分组…、移出分组、自定义外观、修改工作区默认预设;第一条带 `separatorBefore`,与官方条目分组隔开。
- **能力探测,不抬兼容下限**:服务经 `ctx.get('contextMenus')` + 软 `ctx.inject` 取得,不进入硬 inject;旧宿主没有该服务时仍走原有本地菜单。`package.json` 的 `dsh.client.inject` 只声明共享菜单 bundle 供预取,旧宿主 graph 缺这一行会直接跳过。
- **键盘同一入口**:会话 / 工作区 / 分组 / 会话分组四类行都接受 `ContextMenu` 键或 `Shift+F10`(与官方 trigger 同键位),按键后菜单锚定在该行左下角而不是视口角落;行本身可 Tab 聚焦。指针右键的坐标路径完全不变。
- **私有虚拟行保留本地菜单**:工作区分组 / 会话分组没有官方 target 族,继续用插件的本地菜单;会话/工作区的官方菜单打开失败也回退本地。
- **迟到服务补一次重渲染**:共享菜单服务若在首帧之后才挂载,行内 `menuOpen` 高亮现在会随服务采纳补一次渲染,不再等到下一次无关的 store tick。

### 兼容性
- 官方 session 重命名不经过本插件的 `renameByUser`;下一次快照的标题嫁接仍会把新名称放回原分组前缀下,改名继续生效,但不会写 `humanTouchedRef`。路径标题的 20 秒固定逻辑已在 v0.37.3 放过,故这一边缘不影响 AI 命名落地。
- 官方 MenuAction 只接受图标 key(`{key,src?}`),不接受 React 元素;本次补充条目暂不显示图标,保持纯文本。

### 验证
- 冒烟 82/82 通过;新增 `alpha.3` 专项断言:注入声明、`useActiveContextMenu`、仅 session/workspace 走官方 `open`、order 700 / 两条贡献 / separatorBefore、软探测与本地回退。
- 已做隔离实例真机验证(dsh 0.2.2-alpha.3 + 本地打包 0.38.0,Playwright):会话行官方菜单含置顶/重命名/分叉/归档/复制 Session ID,插件「移动到分组…」「自定义外观」在分隔线后;工作区行官方重命名、删除与插件「自定义外观」「修改工作区默认预设…」顺序正确;官方重命名工作区、改名持久化会话均实测生效。会话行、工作区行、工作区分组行、会话分组行四类行都可用 Shift+F10 打开菜单,菜单锚定在行左下角;folder/sgroup 仍走本地菜单,弹窗动作正常。
- blank 会话改名要等会话落盘(发出首条消息)后才在侧栏可见,属宿主 blank 会话语义,不是菜单迁移缺陷。

## v0.37.3 — 2026-11-03

**类型**:fix(路径标题不再被 20 秒稳定期固定,让 DSH 的 AI 命名仍能落地)

### fix
- **quote-on-land 放过路径标题**:20 秒稳定期一到,原逻辑会对任何含 `/` 的标题调用 `renameSession` 包上 `“”`;这是宿主的显式用户改名,会 pin 住标题并取消尚未完成的自动命名。v0.37.2 的 `titleQuotesPath` 已在显示层把路径标题平铺,这次让 effect 在路径标题上直接 `stable.delete(id)` 放过——AI 总结名仍可正常替换回显路径(即使生成超过 20 秒),失败时也由显示层兜底平铺。
- **其余斜杠标题不变**:非路径的 `/` 标题仍等 20 秒稳定期,标题再变即重置;用户手动改名、fork 会话、拖入分组等既有语义不动。

### 验证
- 冒烟 81/81;新增源码断言:quote-on-land 遇到 `titleQuotesPath(text)` 直接放过,不做固定改名。

### 链接
- Issue: https://github.com/KannaKuron/dsh-better-workspace/issues/17

## v0.37.2 — 2026-11-03

**类型**:fix(issue #17:含绝对路径的会话标题不再被拆成伪目录)

### fix
- **路径标题整条显示**:宿主自动生成的会话标题回显首条消息时,可能包含绝对路径(如 `/Users/mars/project/readme.md`)。`splitTitleSegs` 按 `/` 逐段拆分会把它变成一个层层嵌套的伪目录,侧栏里于是出现一串并不存在的文件夹。现在拆分前先过 `titleQuotesPath`:去掉成对引号段后,标题里只要出现「行首/空白 + 可选盘符 + `/`」且该路径 token 至少有 2 个 `/`,整条标题就原样作为一个会话行渲染;存量会话同样生效,不依赖只照顾新会话的 quote-on-land。`web/前端` 这类正常的名称分组不受影响。
- **引号感知的边界**:引号内的路径不触发整条保护,仍按既有引号规则处理——`web/“读一下 /Users/.../readme.md”` 只保留 `web` 组;路径标题拖入分组时,`titleMovedToGroup` 会先把 leaf 包上 `“”` 再拼组前缀,避免组前缀把它重新拆开。
- **默认值不变**:会话分组仍默认开启(与 0.13 起的既有行为一致),不需要的用户可在视图菜单关闭;本次不改升级用户的持久化快照。

### 验证
- 冒烟 81/81 通过:新增 `/Users/...`、`C:/Users/...`、句子中路径、引号内路径,以及正常 `web/前端/登录页`、`a/b` 的对照用例。

### 链接
- Issue: https://github.com/KannaKuron/dsh-better-workspace/issues/17

## v0.37.1 — 2026-11-01

**类型**:fix(兼容下限回落到 `>=0.1.6-alpha.2`,让旧宿主也能安装)

### fix
- **兼容下限回落**:0.37.0 为了 alpha.2 的会话行尾座位把 `engines.dsh`、`dsh.plugin.json` 与 `@deepseek-ai/dsh` peer 抬到了 `>=0.2.2-alpha.2`,旧宿主因此连侧栏树本身都装不上。实际上该座位是能力探测的:老宿主没有 `sidebar.session.row.trailing` 时座位读取结果为空,行外观与旧版一致,代码不需要 alpha.2 的其它 API。三处声明同步回落到 `>=0.1.6-alpha.2`,与 0.36.x 相同。
- **无行为变化**:0.37.0 的会话行尾座位、空白会话复用语义、折叠侧栏 TDZ 修复全部保留。

### 验证
- 冒烟 81/81 通过(两条版本门禁断言随声明同步)。
- 隔离 DSH 0.2.2-alpha.2 实例安装 0.37.1:侧栏工作区树与会话行正常,无 `data-slot-error`,无插件自身异常。

## v0.37.0 — 2026-10-30

**类型**:feat(适配 DSH 0.2.2-alpha.2:会话行尾座位 + 空白会话复用语义)

### feat
- **渲染 `sidebar.session.row.trailing` 行尾座位**:自绘会话行现在把官方行尾占用者画在「时间」之后、「置顶角标」之前;座位 owner 只拿到 `{ sessionId }`(与官方契约一致),空会话不渲染,每个占用者单独包 `QuietBoundary`,某个占用者缺失或抛错不会带崩整行。这样官方实验性工作树 / PR 图标(`ui-forge` 注册的 `forge-panel.row`)在插件接管侧栏后也能出现;老宿主没有该槽位时座位读取结果为空,行外观与旧版完全一致。
- **兼容下限抬到 `>=0.2.2-alpha.2`**:`engines.dsh`、`dsh.plugin.json` 与 `@deepseek-ai/dsh` peer 三处同步;alpha.2 之前没有 `sidebar.session.row.trailing`,继续声明更低下限会让用户在旧宿主上拿到一个永远不出现的座位。

### 适配说明
- **接受官方的空白会话复用语义**:rc.5 / alpha.2 的 `startSession(workspaceId)` 在不传 `agentPreset` 时会复用同一工作区里任意 preset 的空白会话(官方只在该参数是字符串时才过滤其他 preset)。本插件不接管、也不额外传 `agentPreset`,行为与官方一致;未发送的草稿仍由官方保留。这是宿主语义,不是本插件新增的开关。

### fix
- **折叠侧栏点「添加工作区」不再触发 TDZ**:折叠窄栏分支在 `startAddFlow` 这个后声明的 `const` 之前就提前引用了它,整块侧栏会因 `ReferenceError` 降级空白;现在该分支移到 `startAddFlowRef` 赋值之后,折叠态与宽态行为一致。

### 验证
- 冒烟 79 → **81**:新增会话行尾座位的渲染位置(时间之后、置顶之前)、空会话跳过、单个座位错误隔离,以及折叠侧栏添加工作区的 TDZ 回归断言。
- 隔离 DSH 0.2.2-alpha.2 实例(临时 DSH_HOME + 本地 mock 模型)安装 0.37.0:侧栏工作区树正常渲染、既有会话行可见、无 `data-slot-error`、无插件自身异常,启动日志没有 `register skipped`。

## v0.36.14 — 2026-10-30

**类型**:fix / 无标题会话行回退成工作区名(issue #16:侧栏出现一堆「点不开」的同名空会话行)。

### fix
- **无标题行改显官方「未命名」**:插件的 `sessionTitleOf` 在宿主 wire 缺 `title` 时,最后一档回退到宿主的 `displayTitle`(basename 兜底),于是每个没有投影标题的会话都显示成工作区 / cwd 目录名——issue #16 里同一工作区下 22 行全叫「OH-WorkSpace」。官方语义(Rows.tsx `displayTitle`)= `node.blank ? t('session.new') : (node.title || t('session.untitled'))`,空标题渲染本地化的「未命名」,绝不回退 basename。现在插件对齐官方:`wire title → 本机记住的最近真实标题(冷启动窗口)→ t('session.untitled')`,`displayTitle` 回退彻底移除。
- **21 门词典补齐 `session.untitled`**:zh「未命名」、en「Untitled」、ja「無題」等,其余语言按官方 / 通行译法补齐;每个已发布语言都必须带该词条(smoke 守卫)。

### 已知边界(留给宿主,不在插件可修范围)
- issue #16 的「点不开」:宿主 `navigation.ts` 的 `openSession → replaceMain → retain` 成功即静默,主视图内容缺失也不报错,插件层拿不到失败信号。
- 零轮次 header-only 空会话无法在插件侧可靠过滤:列表摘要不含 `createdAt` / 消息计数,`tokenUsage` 不进 `summary`,而冷会话缺 metadata 时 `sessionListMetadata.blank` 被宿主判为 `false`(list.ts `summarizeCold`)——没有可靠信号区分「零轮次空会话」与「有内容的会话」。这两项需宿主提供信号或修复。

### 验证
- 冒烟 78 → **79**(新增 v0.36.14:21 门词条齐全 + `displayTitle` 回退永不再现)。
## v0.36.13 — 2026-10-27

**类型**:fix / 会话选择器未跟上「按工作区」名称树(用户纪律:只要层级有渲染就必须处理,不允许切分组模式后任何消费面走样)。

### fix
- **会话空态页「工作区」选择器**:v0.36.11 只让侧栏与「新建分组」选择器跟上了名称树,这个选择器的平铺判定还是旧条件(`groupBy !== 'workspace-tree'` 一刀切)——侧栏已是名称树挂顶层,它仍散开成一层完整标题。现在四个树形消费面(侧栏 tree memo、rawTree、新建分组选择器、会话选择器)共用同一条视图规则:「按工作区」+ 名称层开 → 树;仅纯磁盘平铺视图或「单列表」才收敛。
- **祖先分组点亮(v0.36.12)补审**:确认按树形递归实现,视图无关——磁盘目录/磁盘+名称/纯名称/「按工作区」所有组合下,子树含当前会话的组行都会点亮。

### 纪律固化
- smoke 新增「视图不变式」守卫测试:四个树形消费面必须共用同一条视图规则,祖先 active 判定必须沿树递归而非读视图分支;新增消费面必须入测。
- 仓库 AGENTS.md 新增「层级不变式」一节(行为函数禁止读视图分支;视图分支只许出现在构建树的入口)。

### 验证
- 冒烟 77 → **78**(新增视图不变式守卫)。

## v0.36.12 — 2026-10-27

**类型**:fix / 选中会话时祖先名称分组不变色(第六轮真机反馈:选中「工作/Fis管理后台/Back」下的会话后,侧栏里「工作」「平行帮」「Fis管理后台」的文件夹图标不变色,看不出当前会话落在哪个分区里)。

### fix
- **祖先分组跟着点亮**:官方 ProjectRow 语义是「子树里含当前会话的文件夹,图标点亮」(Rows.tsx folderActive)。插件的组行 active 判定此前只做磁盘路径前缀匹配(pathHoldsCurrent),对**名称组**(slash 分组的「工作」「平行帮」…)永远匹配不上——它们没有磁盘身份,只有名称身份。现在补上树形递归判定(nodeHoldsCurrent):沿混合序列逐层下探,子树里任何工作区(含磁盘子层)持有当前会话,祖先组行图标即点亮;磁盘目录行的原有路径前缀判定保留,两通道并联。

### 验证
- 冒烟 77/77 全绿(levelSeqOf 遍历计数断言 4 → 5,新增祖先 active 通道)。

## v0.36.11 — 2026-10-26

**类型**:feat / 「按工作区」分组接上名称树(用户真机反馈:侧栏会话分组切到「按工作区」后,名称分组的工作区全部散开成顶层平铺——「工作」「平行帮」这些名称组没了,而磁盘树模式里它们好好挂在「用户目录」之下)。

- **feat「按工作区」不再是强制平铺**:官方 `SessionGroupBy:'workspace'` 的语义是磁盘嵌套整个关掉、所有工作区顶层散开(官方 WorkspaceBrowser.tsx:356 `if (!nestWorkspaces) return new Map()`——「按工作区」与「按工作区树」的唯一差别就是 nestWorkspaces 开关)。本插件此前照搬官方语义,无视「工作区分组」设置,名称分组开着也照样散开。现在「工作区分组」开着(磁盘+名称 / 仅名称)时,「按工作区」的树 = **名称树挂顶层**:名称组与磁盘容器(「用户目录」)平级,组内结构照旧;「工作区分组」设为「磁盘目录」时保持官方散开平铺。「按工作区树」不受影响。
- **feat 新会话页选择器同步镜像**:会话空态页「工作区」弹层与侧栏同源消费同一棵树,自动吃到新行为(侧栏切分组方式,选择器立即跟随)。
- **跨磁盘同名名称分区按名称身份合并**(纯名称视图的设计取舍,用户拍板):「拆分出去」需要磁盘骨架按容器分桶,而纯名称视图本就不渲染磁盘骨架——树模式(「按工作区树」)就是「按磁盘拆分、每个容器一棵新树」的视图,两模式互补。想在名称视图里区分同名组,用名称前缀区分。
- 两个模式的分组顺序互不干扰:磁盘树层的组序与名称树层的组序各自持久化,来回切换只是落位变化,不动任何数据。
- 冒烟测试 76 → **77**(新增 v0.36.11 场景:workspace + 非磁盘分组时侧栏与选择器都走名称树;磁盘目录分组保持官方平铺)。

## v0.36.10 — 2026-10-26

**类型**:fix / 平级组拖拽嵌套与提升(第五轮真机反馈)。

### fix
- **嵌套语义**:把组 A 拖进平级组 B 的中间带,现在是「A 变成 B 的子组」(`工作/平行帮` → `工作/Fis管理后台/平行帮`),成员标题跟着落到新组之下——天然不撞名。旧实现的「并入」语义会把 `平行帮/Web` 直接改成 `Fis管理后台/Web`,撞上目标组自己的 `Web` 就在第一个改名处报 name-conflict,整棵树纹丝不动——这就是「平级的没法拖动」的主因。
- **中间带解锁**:一个已打开的排序槽不再锁死判定。槽的垫区继续保槽,行的原始内容区重新按三带判定——从边带进入后,指针推到行中间就能翻成放入黑框(拖到另一个下面的自然路径此前永远不可达)。
- **组行提升**:组行拖到跨层工作区行的边带(同一磁盘范围、不在自己子树内)现在撑开让位并落成「提升」——整组改前缀挂到目标行所在层、锚定在那行旁边(「把平行帮拖到和用户目录、工作平级」)。改名 + 层序 token,不动磁盘。
- **静止松手兜底**:Chromium 会在指针静止约一秒后把松手吞成 dragleave+dragend(drop 不派发),用户看到的就是「松手没反应」。现在 dragEnd 会按最后悬停 armed 的目标补 commit(Escape 取消不受影响,真 drop 已提交的不会重复)。
- 防环语义(v0.36.9)不变:拖进自己子树依旧拒绝。

### 验证
- 冒烟 76/76 全绿(新增 v0.36.10 场景组:嵌套/提升/静止兜底/槽中带解锁/dropped 标记)。
- 探针端到端五场景:嵌套成子组、提升为顶层组、静止 1.8s 松手、开槽后推中带、拖进自己子树被拒,全部按预期。

## v0.36.9 — 2026-10-26

**类型**:fix / 拖拽防环(用户真机反馈:磁盘层的容器工作区「用户目录」可以被拖进它自己的名称组「工作」里,标题被改名成「工作/用户目录」或「2d412faa-…/用户目录」——容器成了自己的子孙)。

- **fix 容器工作区不能拖进自己的磁盘子树(v0.36.9)**:组行源早有 self/descendant 防环,但**工作区行源**没有任何防环门,两条成环路径全部放行——①拖到自己的组行中带(INTO 黑框照常亮起)→ commitWorkspaceMoveInto 把标题改写成「工作/用户目录」;②拖到自己子树内的工作区行边带 → commitWorkspaceLift 以目标层的 key 当名称前缀,磁盘层 key 是裸 workspaceId,标题被改写成「2d412faa-…/用户目录」。现在统一判据「目标的磁盘 scope 在源的磁盘子树内 → 拒绝」:新增 diskScopeOf(组行 idPath 沿 ownerPrefix 链解析到真实工作区 id)+ isOwnDescendantScope(沿 diskParentMap 上溯命中拖拽源即成环),四处入口同挡——组行悬停(任意落带,含 INTO 中带,拒绝并清残留反馈)、组行松手(几何兜底不得复活被拒的落点)、工作区行悬停、工作区行松手。拒绝 = 无黑框/无蓝线/无槽 + 浏览器原生 no-drop 光标;兄弟层、父容器放入(v0.36.7 黑框收纳)与普通排序全部不受影响。冒烟测试 74 → **75**。

## v0.36.8 — 2026-10-26

**类型**:fix / 外部贡献(PR #15,感谢 @Snest1)。

- **fix「In one list + Last updated」视图现在是全局排序**:`groupBy:'flat'`(单列表)+ `orderBy:'updated'` 时,侧栏把每个工作区各自排好序的会话段与「未分组」段首尾拼接——段内按 updatedAt 降序、段间不重排,几分钟前更新的会话会排在几天前的会话下面。现在把原有的「updatedAt 降序 + id 决胜 + 当前 blank 置顶 + pinned 分区」契约抽成共享 helper `orderSessionsByRecency`,flat 模式在收集完全部工作区与未分组行后做一次全局排序;分组视图行为不变(helper 为原契约的 1:1 抽取),手动排序不受影响。回归测试用 `new Function` 切片执行真实排序与渲染函数,覆盖交错工作区/未分组/pin/blank/无 pin/manual 六种场景;冒烟测试 73→74。

## v0.36.7 — 2026-10-23

**类型**:fix / 拖入反馈统一(用户真机复测:工作区行拖到所属工作区行上的黑框「拖入」反馈很好,但把「工作区分区」(组行)拖到它所属的「工作区」(磁盘层父行)上完全没有收纳反馈,要求风格统一——「完全更贴近到用户目录上去,就可以表示放入这个工作区下吗」)。

- **fix 组行拖到「自己所属的那一行」上现在有与拖入工作区一致的黑框(v0.36.7)**:组行拖拽的悬停门此前只区分同层/跨层——组行拖到它所属的磁盘层工作区行上时被判成跨层直接 clearOver,光标像什么都没发生。现在跨层多认一种「归属」落点:目标行正是该组的父容器(workspace.subPrefix === source.levelKey)时点亮 bw-drop-into 黑框(=拖入语义),松手把整组排到该层**末尾**;其它跨层目标仍不接管、不留反馈。
- **fix 组行拖到父级分组行中带同样是黑框放入**:祖先门从「一律拒绝」收窄——只有**直接父级**的中带(into)放行,松手把该组排到父容器末尾;直接父级的边带仍走同层排序,更远的祖先(祖父级)继续拒绝(改名会重复段)。
- **新增 moveFolderToLevelEnd**:组行「放入」不改写任何标题前缀——只在容器层的顺序 token 序列里把该组 token 挪到末尾(树渲染与工作区选择器同源消费),放完立即重排、刷新后保留;容器层里找不到该 token 时 warn 拒绝(不留静默失败)。
- 冒烟断言 72 → **73**(v0.36.7:组行拖到自己所属的容器行 = 黑框放入且排到该层末尾——含直接父级中带放行 / 边带与更远祖先仍拒 / token 末尾写入)。

## v0.36.6 — 2026-10-23(未发版)

**类型**:fix / 组行拖拽第四轮(用户真机复测:工作区行能拖,但「工作区文件夹没法拖」;撑开让位又没了;「想插到第一个永远没法成功——明明出现蓝色线,松开后变成最后一个」)。

- **fix 一个层级现在是一条「混合序列」,组行与工作区行真的可以互相排序(v0.36.5)**:此前组序与工作区序是两个来源——组行按名称排、工作区行按宿主 registry 排,渲染时先铺全部组行再铺裸工作区行;于是「把工作区拖到某组前面」「把组拖到某工作区后面」这类混排**在数据模型上根本不成立**,drop 只能退化成按组/按 registry 各自挪,松手后行看似没动或跳到末尾。现在每个容器(顶层 / 每个组)维护**一条顺序 token 列表**:组行 = 组名单段名、工作区行 = `w:<workspaceId>`,写入本地持久化 folderOrder,树渲染与工作区选择器同源消费。同层拖拽(组↔组 / 工作区↔工作区 / **组↔工作区**)一律走同一条 commitLevelReorder 写这条序列,拖完立即重排、刷新后保留。
- **fix 工作区行边带现在只与「同层」的行排序,跨层改成真正的「放置」(v0.36.6)**:工作区行拖到另一层的行上/下半时,旧逻辑把「改名称前缀进那一组」当排序处理——落点被重判成 move-into、锚点又是宿主 registry 的全局序,于是**「插到第一个」必然失败**(例如想把一个组内的前端/后端提到树最前,松手却落回组内最后)。现在同层边带=排序;跨层边带=**放置(lift)**:工作区先改名成目标层的名称前缀(离开原组变顶层、或进入目标组的层级),再用目标层的锚点写宿主 registry 序,最后在目标层的 token 列表里插到目标位置——**插入线画在哪就落在哪**,插到第一行就是第一行。
- **fix 跨层的「放置」不能跨磁盘**:磁盘层是文件系统事实(工作区路径决定),跨磁盘的 lift 无法定位锚点、必然静默失败。现在工作区行边带只有「同层的任意行」或「同一磁盘层(ownerPrefixOf 相同)的行」才接管光标,其余情况清掉悬停反馈——不留一条画得出、落不下的线。
- **fix 拒绝时悬停反馈不清(残留 INTO 框 / 残留槽)**:防环门(拖到自身/子孙/祖先)、跨父边带、跨磁盘门拒绝时只 `return`,drag 态里上一帧的 over 还在——用户看到框选/槽亮着,松手却什么都不发生。现在每个拒绝分支都调 clearOver 清掉对应目标的悬停态。
- **fix 槽开着时指针回扫不再重判成 INTO(v0.36.6)**:该行已持有本次拖拽的排序槽时,拖拽态里的 over 位置优先于现场几何;几何兜底也只在 over 丢失时才用。指针在槽空出的新区里来回不闪烁、不翻成移入。
- **fix 「变下级」仍可达,但只在首次进入时决定**:into(中带)语义保留(拖进组=改组名前缀),但不再自动展开目标组、不再在已开槽的行上抢回方向。展开状态只在点击时改变。
- 冒烟断言 69 → **72**(v0.36.5:一个层级是一条混合序列 / 工作区行与组行互相排序;v0.36.6:工作区跨层 lift 到任意同磁盘层级(插到第一个)——含 clearOver 五处拒绝分支、overZone 优先于几何兜底、同层 reorder 与跨层 lift 分流、行锚与组名 token 锚、insertLevelToken / removeLevelToken)。

## v0.36.4 — 2026-10-23(未发版)

**类型**:fix / 组行拖拽第三轮(用户真机复测:分组「完全没法改排序」、拖动中「变下级会被撑开」、工作区「只有一条蓝线、没撑开」)。

- **fix 组行排序现在真的生效了:组序改为按父容器持久化的名称序**。此前组行拖拽只改宿主 registry 的工作区顺序,而组行的渲染序由**名称排序**决定——drop 后 registry 变了、树看上去没动,用户视角就是「完全没法改排序」。现在拖完把目标父容器(顶层 / 某磁盘层 / 某分组)下的组名列表写入本地持久化(folderOrder,键=父容器身份,值=名称数组),树渲染与工作区选择器同源消费:拖完立即重排、刷新后保留。
- **fix 被拖的工作区行成了自己的投放目标**:排序槽会把行撑开一行高,拖拽起点的行仍覆盖指针第一次停留的位置——槽开在源行上、drop 落在自己身上、commitWorkspaceDrop 的 self 分支静默 no-op。现在源行永不接自己的投放,槽只开在真正的目标行。
- **fix 槽会「翻转方向」,拖到下半却插到前面**:指针从源行移到目标行时先经过上半 → 开出 before 槽 → 行撑开后指针落到空出的那半,旧判定(内容盒 pad 区回答本方向)把方向锁死在 before,用户明确拖到下半想插到后面,drop 后树不变。现在判定基准改为**行未撑开时的原始位置**(before 槽的原始位置=上方空出的那半,after 槽=内容盒);指针停在槽自己空出的新区时**保持当前方向**(不重判、不闪烁),越过原始中线仍可自由切换方向。
- **fix 已开槽的行不再被中带 INTO 抢回去(「抽搐」残留)**:判定基准换成原始位置后仍走三带——指针停在刚撑开行的原位置中带(行内 40%)就翻成 INTO,槽立刻关闭、drop 走 move-into(同层时是 no-op),用户看到的是「撑开一下就没了」「拖了没效果」。现在:**该行已持有本次拖拽的排序槽时,整行原位置只按中线二选一**(上半 before / 下半 after,不再有三带);三带只在**首次进入**时决定,中带 INTO(变下级)仍可达。
- **fix 槽高度不再重复声明**:bw-slot-above / bw-slot-below 去掉 height:calc(var(--bw-row-h,34px)*2),行保持逻辑行高、仅靠 padding 撑开——总高正好两行,原始位置可被 originalBoxOf 精确还原(高度声明 + padding 会变成三行,判定整体下移)。
- **fix 边带即时反馈、意图计时退役**:v0.36.3 的 200ms 意图确认退役——快拖时用户只看到一条线,慢拖时槽在指针下反复开合(「抽搐」)。现在进入边带第一帧就给槽。
- **fix 拖拽期间树不再重排**:单链临时展开会在拖拽开始时换掉整棵树,落点漂移、指针下的行突然换人。该特例退役:拖拽中树形保持稳定,落点才有意义。
- **fix 祖先行不再作为排序目标**:组在树中的位置由其父容器的序列表决定,拖到祖先行的边带无法定位(旧版短暂把直接父级边带当「拖出」,又因跨层锚定必然无效收回)。离开父级=改名称前缀的重命名手势,不是排序。
- **fix 归组成功后不再自动展开目标组**:v0.36.3 在 move-into 成功后 setExpanded(target, true),拖一个工作区进组、树却自己打开(「被撑开」体感之一)。展开状态只在用户点击时改变。
- **fix 组行「变下级」失败时静默无反馈(隐藏 ReferenceError)**:`fail()` 定义在浏览器组件里,却调用了兄弟组件 WorkspacePicker 作用域的 `setFlowOpen`(fiber 边界外)——任何失败路径(含组行 move-into 的 `.catch(fail)`)都抛 `ReferenceError: setFlowOpen is not defined`,错误文本不显示、拖拽像什么都没发生。现在 `fail()` 只关对话框并写错误文本;失败原因(如重名冲突)正常显示。
- 冒烟断言 67 → **69**(v0.36.1/2/3 三组断言按新几何与退役机制重写;新增 v0.36.4 两组:组序按父容器持久化并驱动树排序 / 已开槽行按原始中线二带判定、不再被 INTO 翻转)。

## v0.36.3 — 2026-10-23(未发版)

**类型**:fix / v0.36.x 组行拖拽第二轮真机反馈(用户报告:嵌套分组「完全没法改排序」、拖动中「变下级会被撑开」)。

- **fix 嵌套子分组被防环门整体拒绝,完全无法排序**:v0.36.0 的 onDragOver 防环门把「源是目标后代」(拖嵌套组到它的父级分组行)无差别 return——光标不接管、无任何反馈,而嵌套组的排序恰恰必须经过父级行。现在门拆成三档:拖到自身/自己的子孙组仍拒绝(环路);拖到祖先组**中带**(into)仍拒绝(组已在那);**拖到直接父级分组的上/下边带=合法的「拖出排序」**,整组滑到父层级参与排序;更远的祖先(祖父级)边带仍拒绝——reorder 只滑 registry 序不改名称前缀,跨层锚定必然无效。
- **fix 拖出场景的锚点落在移动子树内部**:commitFolderReorder 取目标组成员块做锚,拖出时源子树本就是目标块的一部分——先剔除 sourceIds 再取锚,否则锚点在移动块里,drop 空转。连带修掉 nextWorkspaceAfter 的隐藏 bug(嵌套容器组的块尾不在 node.workspaces 里,findIndex=-1 静默 append):after 锚直接用剔除后的块尾成员。
- **fix「拖动经过就被撑开」**:600ms 悬停自动展开退役——它把用户只是路过的折叠组打开了(「变下级会被撑开」的体感来源)。归组的确定性展开改在 commitFolderMoveInto 成功后执行(成员落地、目标组展开),悬停不再有副作用。
- **feat 边带即时反馈**:悬停边带立刻画官方 12px 插入线(与工作区行同款),停留约 200ms 意图确认后才撑开成槽——之前未 armed 的 8.5px 边带完全无反馈,几乎不可能命中。边带从上下各 25% 加宽到 **30%**(34px 行上 10px)。
- 冒烟断言 66 → **67**(新增 v0.36.3 组:直接父级边带放行门 / 锚点剔除源块 / hover-expand 机制全量退役 / move-into 成功展开)。

## v0.36.0 — 2026-10-23(未发版)

**类型**:fix ×2 / feat ×1 / issue #14(性能)。

- **fix #14([性能] 大会话改名卡 6 秒)**:改名此前走宿主 `sessions.using` retain 契约——它会 `await reference.ready()` 加载整段会话历史再执行操作,大会话(5MB transcript)改名要等历史加载完(api/session/rename 6s+),改名 RPC 本身只要 20ms;官方 ui-workspace 的 renameSession 是同款写法(宿主契约如此)。现在改三层快慢路径:已打开的会话直借 `sessions.binding(id)`(binding 存在即已 retain,与 using 内部同一 SessionBinding,行为等价);关闭的会话 feature-probe `sessions.manager.rename`(宿主 SessionManager 的不打开历史路径);老宿主回退 `sessions.using`(0.1.6 契约)。宿主把不打开历史的改名公开成正式 API 后整体切换(见 AGENTS.md 宿主跟随清单)。批量改名同名受益。
- **fix 名称组「自定义外观」完全失效**:外观对话框的保存 key 用的是 `payload.path`(纯名称路径),渲染读的是 `folder:'<idPath>'`(`<wsId>//<namePath>`,用于消歧不同磁盘层级的同名组)——顶层组两者恰好相同所以没暴露,子层级名称组(名称里的 `/` 派生的嵌套组)保存到渲染读不到的 key 上,设置即丢。keyOf 统一回退 `payload.idPath || payload.path`。历史脏数据无迁移价值(渲染本来就读不到)。
- **feat 工作区分组行可拖拽 + 三带悬停(整组移动 / 组间排序 / 撑开放入)**:名称组行此前只有投放区没有拖拽把手。现在组行可拖,悬停按**三带**判定——上下各 **12px 边带**=与该组**排序**(仅平级组间,registry 成员块整体滑动,锚点语义与工作区排序一致;非平级边带不接管光标),**中带**=移入该组(组成员逐个改写名称前缀,与「重命名分组」同一 sweep 语义,`namePathOf` 从 idPath 取纯名称路径)。**放入反馈是撑开让位,不是一条细线**:悬停排序带时目标组行原地撑高到 2 倍、内容贴远端、官方式插入线画在内缝里,落点所见即所得;悬停折叠组的**中带** 600ms 自动展开,不用盲投。防环:拖到自身/自己的子孙组光标禁止、落点不接管;**祖先组也不再错误改前缀**(旧版拖 工作/A 到 工作 会把名称写成 工作/工作/A,已挡)。工作区拖到组行保持整行归组不变。已知局限与重命名分组一致:名称路径是全局的,跨磁盘层的同名组会一起移动。
- 冒烟断言 +3(v0.36.0):外观 key 的 idPath 回退断言、组行拖拽五件套(draggable 门搜索 / 一帧 arm 拖拽态 / commitFolderMoveInto 成员 sweep / 防环 hover+commit 各一次 / wsDropInto 双源限中带)、三带悬停七件套(rowZone 12px 边带 / 同层门 / commitFolderReorder 锚点 / slot 撑高+内缝线 ×4 / dropSlot 接线 / 600ms 自动展开 / dragend 清 timer)。
## v0.35.1 — 2026-10-22

**类型**:fix / 用户验收反馈(工作区行内「⋯」退役收尾)。

- **工作区行内「⋯」退役**:与 v0.35.0 会话行同决策——右键菜单已承载全部条目,行内 ⋯ 只是多余的交互面。悬停工作区行现在只留「新会话」快捷钮,工作区菜单(重命名 / 删除 / 分叉 / 归档 / 自定义外观 / 修改工作区默认预设)一律走右键。右键菜单打开时的行 hover 钉住(`menuOpen`)语义保留,与官方行为一致。
- **遗留空壳开关退役**:`设置 → 会话右键菜单`(settings.sessionMenu)在 v0.35.0 行内 ⋯ 退役后已无任何行为差异(off 只是「什么都不发生」)——连同 21 门词典键、设置卡开关行、prefs 读取一并删除。连带清理:`sessionActions.trigger` 死字段、图标清单 `IconEllipsisOutline16`。已保存过该偏好的浏览器忽略这个键,行为不变(右键菜单恒可用)。
- 冒烟断言同步:删 sessionMenuEnabled/trigger 两断言,加退役否定断言 ×4(工作区行签名无 onMenu、无 sessionMenuEnabled、无 settings.sessionMenu 词典、无 IconEllipsisOutline16)。

## v0.35.0 — 2026-10-21

**类型**:fix / issue #12(P0)与 issue #13(社区反馈)。

- **fix #12(P0,行内「⋯」菜单退役)**:v0.34.0 引入的行内 ⋯ 菜单在 0.2.1-rc.2 上把整个侧边栏打空(Windows 11 实机报 `TypeError: useShortcuts is not a function at RenameSessionMenuItem`)。根因:行内 Menu 的 children 渲染官方 `sidebar.workspaces.session.menu.item` 座位条目,这些条目组件需要 slot 级 inject hooks(`menuOpenState` 之外还有 `shortcuts` → `useShortcuts`),而插件的行内复刻只能透传 `menuOpenState`——ui-renderer 的 slot hooks 机制(factory 型经 hookContext 产出)不经过条目 face,行内复刻在结构上就拿不到 `useShortcuts`。按用户决策直接移除行内 ⋯(右键菜单本就承载全部条目,功能无损失,还少一个崩溃面)。
- **连带修复(0.34.0 实施漏洞)**:`row.action` 座位(官方置顶/归档快捷钮)此前只有「自绘退位」判断、没有渲染点——宿主条目存在时行尾按钮整个消失。现在座位条目真正渲染,且各包 QuietBoundary(单个座位崩只丢一个按钮,不再炸整栏);座位为空时插件自绘按钮兜底。
- **fix #13(第三方占用者下设置失效)**:装 @michengai/dsh-im-connect 后「频道」页签里自定义外观/视图选项不生效不保存。根因比 issue 定位更深:im-connect 包裹工作区占用者时把 props 的 `useStore`/`actions` 换成它的频道 store,插件的本地读写(展开/分组/偏好/外观)全部断链。现在插件在 apply 里自建**私有 store 实例**(`viewStore.create()`),浏览器座位与设置卡都经 inject face 拿私有实例读写,本地状态不再依赖渲染器(或任何占用者)塞进 props 的 store;注入的实例仅剩宿主投影用途。持久化键不变(`dsh.betterWorkspace.view.v1`),健康宿主行为不变。
- 冒烟 60 → **62**(issue #12/#13 各一组结构断言)。
- **marquee 滚动省略号**(真机反馈):Chromium 对滚动中的 `text-overflow: ellipsis` 元素仍会在右缘持续绘制省略号——引擎行为,官方行同样如此(无头 Chrome 实证)。滚动开始(`data-scrolled`)后切 `text-overflow: clip`,省略号消失、左右由 12px 渐隐 mask 兜底;静止态 ellipsis 照旧。官方未做此切换,属插件侧视觉改进。

## v0.34.1 — 2026-10-21

**类型**:fix / 0.34.0 真机验收反馈两处(新会话图标 + 展开/收起动画)。

- **新会话按钮图标官方化**:工作区行悬停操作区的新会话钮从裸 `+`(IconPlus)改为官方 `IconNewChatOutlineRegular`(气泡+加号,与官方 Rows.tsx 新会话 Tooltip 按钮同图标)。
- **展开/收起动画真机无效修复**:AnimatedRows 移植(官方同款 FLIP+淡入淡出+exit overlay,armed/sameRows/resetKey/reduced-motion 守卫逐项对照)在真机上不生效——根因是行的 `data-row-key` 只经外层 `React.cloneElement` 挂载,而 bodyRows 顶层全部是自定义组件元素(WorkspaceRow/SessionRow/FolderRow/SessionGroupRow),cloneElement 加的属性只是组件 prop、到不了 DOM,行定位与 exit 克隆全部落空。现在四个行组件的根元素经 `dataRowKey` prop 自写 `data-row-key`,原生 div 行仍走 cloneElement。
- **真机验证**(playwright 驱动 web 端):树内 26 行全部携带 data-row-key;收起/展开各触发 **19 个同步动画**(exit 淡出 + FLIP,100ms 运行中、600ms 归零,视口外行按官方同款相交裁剪跳过)。

## v0.34.0 — 2026-10-21
- 选中背景改用 `color-mix` 派生的半透明底(hover 12% / 选中 20%,自动适配明暗主题):官方 8% alpha 在背景插件透明侧栏下不可辨
- 行底明暗跟随背景插件的界面明暗(body[data-ds-dark-theme]):暗色界面灰雾(label-tertiary 派生)、亮色界面白雾,不再恒为白色
- 暗色界面行底改固定黑雾(hover 12% / 选中 18%):背景插件暗色下把全部 label token 覆写为亮墨,任何文字色派生雾都会泛白
- 按官方 folderActive 语义扩展:子树含当前会话的祖先文件夹/工作区行,folder 图标着蓝(路径前缀 + 子工作区递归判定)
- 暗色黑雾口径下 rail 按钮悬停同步 12%(与行悬停一致)
- **弹窗透明适配(dsh-any-background 兼容)**:该插件以 `[aria-labelledby]` 有无区分「设置面板(吃透明/磨砂滑杆)」与「确认对话框(刻意钉实心)」,而官方 Modal 组件只输出 `aria-label`、从不给 `aria-labelledby`(h2 无 id)——所有 Modal 弹窗因此被划入确认桶钉成不透明。现在为插件自有弹窗(以 `.bw-modal-body`/`.bw-modal-actions` 识别,宿主确认框不受影响)补 `aria-labelledby` 指向标题 h2,恢复设置面板待遇;官方 Modal 按 ARIA 规范补 labelledby 后此补丁即可删除

**类型**:feat / 侧栏行渲染全面对齐官方(17 项审计 + 两个新设置 + 官方 seat 接入),来自 0.33.0 真机验收反馈(spinner 挤缩进触发全面比对)。

- **spinner 不再挤缩进(主诉)**:官方每行行首是**恒定 16px 状态槽**(`Rows.module.css .slot{width:16px;height:20px}`),转圈(StateDot ongoing 14px)与状态点(10px)都在槽内居中,标题起点恒定;本插件旧实现 `.bw-row-icon` 宽度随内容漂移(6/10px),运行转圈把标题往右顶。现在状态槽固定,StateDot 去掉硬编码 `size:10`(官方 ongoing 默认 14、其余 10,全局同相位由官方 syncSpinner 保持)。
- **行高与密度**:官方 workspace 行 34px / 会话行 32px 固定行高;新增设置**「行密度」**(紧凑 28/26 · 标准 34/32 · 宽松 40/38,默认=官方)。缩进统一为 `padding 0 8px + 行内缩进 depth*12px`(官方 WorkspaceBrowser 同款变量)。
- **选中与活动链着色**:选中会话行改**中性灰**(官方无蓝底选中);活动链祖先行(当前会话所在工作区/文件夹)**只有 folder 图标着蓝**(`--dsw-alias-state-business-primary`,官方 folderActive 语义:子树含当前)。
- **chevron 交互对齐**:展开箭头默认隐藏、悬停/菜单打开时显示并与 folder 图标互换位置(官方 hover 语义);箭头三角 `rotate(90deg)` 150ms 过渡,`prefers-reduced-motion` 直跳。
- **会话数角标默认隐藏**:官方行上无 count 徽标;新增设置**「显示会话数」**(默认关,开了才渲染)。
- **官方 HoverCard 悬停卡**(ui-primitives 入口导出直接消费):工作区行显示标题+路径;会话行显示标题+相对时间(`ui.relativeTime`)+状态行(StateDot+文字)+归档行,**接入 `sidebar.session.row.hover` 官方座位**(日历标记等宿主装饰照常出现);800ms 延迟、菜单/拖拽时禁用、非空标题支持复制。工作区无 `createdAt`(插件数据没有),不显示创建时间行。
- **标题 marquee**:超长标题悬停时按官方 `0.03px/ms` 匀速滚动到末尾停留(`MIN_TITLE_REVEAL_PX=8`、`prefers-reduced-motion` 直跳),两端 12px 渐隐 mask(`data-scrolled`/`data-clipped` 三态)。
- **双击标题重命名**:会话行 title `onDoubleClick`(blank 行不响应),打开既有的重命名对话框——官方同语义。
- **行内 "…" 菜单 + menuOpen 钉住**:会话行操作钮换官方 16px iconButton+Ellipsis 图标,点击开官方 `ui.Menu`(portal+closeOnPointerLeave);菜单打开期间行保持 hover 态(time/pin 隐、操作钮显,官方 menuOpen 语义)。
- **官方菜单/装饰 seat 接入**:`sidebar.workspaces.session.menu.item`(官方 pin/rename/fork/archive/copy-id 五条目由宿主渲染)与 `sidebar.workspaces.session.row.action`(官方归档/钉住快捷钮)——**宿主 seat 有条目时插件自绘镜像整体退位**,宿主缺 seat 时按旧镜像兜底;插件自有条目(移出/移动分组/自定义外观)仍追加在镜像项之后。右键上下文菜单的 session 分支收敛为 `pickSessionAction` 单一分发器(行内菜单与右键共用一套动词表)。
- **细节对齐**:drop 拖放指示改官方三层渐变斜纹(55°/125° 5x7px 平铺+2px 实线,12px 高);pin 指示改 caption 灰 16x20 槽(原品牌蓝);归档行标题用 caption 色(不再整体 opacity);time 10px/16px tertiary;blank 会话行不再渲染 time/pin/操作钮(官方空态行)。
- **词典**:21 门 × 7 新键(`settings.density` / `.compact` / `.comfortable` / `.roomy` / `.hint` + `settings.showCount` / `.hint`)。
- **冒烟**:60 项全绿(move-out 分发断言跟随新结构;hover 卡 archived 行改 `officialText` 无值不渲染,去掉无词典对应的 `t('row.archived')` fallback——该键属官方 workspace 词典,插件侧直接透传)。

## v0.33.0 — 2026-10-20

**类型**:feat / 行为变更(工作区默认预设对话框两处体验修正,来自 0.32.2 真机验收反馈)。

- **无待命新会话的工作区也能改默认预设**:此前对话框在此场景只显示「跟随全局默认」灰字、不给改——按用户反馈推翻。宿主侧「工作区默认预设」的唯一载体就是该工作区待命新会话(blank)的 agentPreset 投影(agent-preset-registry 的 `selectedDefault` 是**全局**单值,没有工作区级存储),所以无待命会话时确认将经 `ClientSessions.create({ cwd, agentPreset })` **预备一个带所选预设的新会话**作为工作区默认——与官方「新会话」按钮同一通道,创建即待命、不跑任务。创建失败(SessionCreateError)以行内拒绝形式呈现,不发多余请求。
- **内置预设显示官方本地化名**:下拉里 standard / ptc / minimal / cordis 不再显示英文 id,按官方 display 折叠(`agent-preset-registry/src/display.ts`:`isBuiltInPreset` = 内置预设不发布 name)显示 **标准模式 / PTC 模式 / 极简模式 / 创造模式**(zh 摘自官方 ui-agent-preset 词典,21 门全套自译补齐);自定义预设显示原名不变。该 registry 包不在 client boot 图上 require 不到,按「逐文件对照移植」纪律落地,官方一旦开放入口即切换。
- **实现**:`presetDisplayLabel` 折叠 + 词典 21 门 × 5 新键(`presetStandardName` / `presetPtcName` / `presetMinimalName` / `presetCordisName` / `wsPreset.createHint`),死键 `wsPreset.noBlank` 删除;对话框选择器在无待命会话时照常渲染,说明行 (`createHint`) 讲清「确认后预备新会话」语义;取消按钮恢复(此前该场景只有关闭)。
- **冒烟**:60 项全绿(词典键集一致性断言覆盖 5 新键)。

## v0.32.2 — 2026-10-20

**类型**:fix / v0.32.1 后「修改工作区默认预设」在真机上仍不出现(完整根因复盘)。

- **完整根因**(对照 dsh 0.2.1-rc.2 / cordis 4.0.5 源码逐行实证):`ctx.remote` 不是普通属性——cordis 把服务实例包成 traceable Proxy,`ctx.remote` 走**属性链**沿读方 fiber 的祖先链找服务缓存,`ctx.remote.agentPresets` 再经 tracker.associate 转成对 **独立 cordis 服务 `remote.agentPresets`**(api-remotes $mount 装的命名空间子 fiber)的读取。本插件 fiber 由 ModuleLoader 挂载,不在 api-gateway / api-remotes 的子树里,属性链**必然抛**「cannot get property」——v0.32.1 的探测因此失败,face 为 null,菜单项隐藏。v0.32.0 的 `ctx.get('remote')` 则是 strict 语义:探测时机早于 gateway ACTIVE,读到 undefined。**v0.32.1 补的 `dsh.client.inject`(`@deepseek-ai/dsh-api-remotes`)只决定 bundle 到达顺序,是必要非充分**——真正缺的是插件 fiber 自己对这两个服务的 **服务级注入**,而硬注入又受 settingsScope 纪律约束(宿主缺服务时整个插件永久 pending)。
- **修复**:①同步探测保留(属性链 + strict get 兜底,覆盖服务已就绪的常见时序);②失败后**软注入等待**——`ctx.inject(['remote', 'remote.agentPresets'], 回调)` 起子 fiber,两服务 ACTIVE 才回调,从子 fiber 按严格服务名取 namespace 重建 face;宿主没有这两服务时子 fiber 永久 pending、零副作用(settingsScope 教训的合规等价物);③**face 改为稳定 getter prop**(`presetFaceOf: () => presetFace`)——slot 渲染器对每个注册条目把 inject 结果**缓存固化**(ui-renderer `rootInjectCache` WeakMap),值 prop 会把晚到前的 null 永久烤进 props,getter 让每次渲染 / 每次菜单构建实时读闭包,晚到赋值后第一次右键即生效;组件解构处按渲染解析一次,三处消费点(菜单项构建 / select 对话框 / loadRoster)零改动。组件三件套 inject 名单**保持五包不变**,插件尾部代码零硬注入。
- **冒烟**:60 项全绿(inject 五包正则恢复断言;探测段与 getter 无既有断言锁定)。

## v0.32.1 — 2026-10-19

**类型**:fix / v0.32.0「修改工作区默认预设」在真机上不出现。

- **根因**:插件 `dsh.client.inject` 漏声明 `@deepseek-ai/dsh-api-remotes`——remote 通道由该包在客户端侧注册(宿主源码 `packages/api/remotes/src/client/index.ts:178`),不声明它宿主就不把 `remote.agentPresets` 装配给本插件;右键菜单按特性探测降级,拿不到 face 即整项隐藏。其余菜单项(重命名 / 删除 / 移动到分组)均为纯本地操作、不走 remote,故只有这一项消失。v0.32.0 的探测用的 `ctx.get('remote')` 在客户端侧本就无此 catalogued 服务,是官方组件不用的取法,雪上加霜。
- **修复**:inject 补上 `@deepseek-ai/dsh-api-remotes`(照官方 ui-agent-preset 的声明形式);探测改为官方同款 `ctx.remote.agentPresets` 属性链优先、`ctx.get('remote')` 仅作兜底;探测失败时输出带形状的诊断 warn(`[dsh-better-workspace] agent-preset probe: remote.agentPresets unavailable`),后续回归可直接从 console 定位。
- **冒烟**:60 项全绿(探测改动无既有断言锁定)。

## v0.32.0 — 2026-10-19

**类型**:feat / 工作区右键菜单新增「修改工作区默认预设」。

- **变化**:工作区行右键菜单在「自定义外观」之下多一项**「修改工作区默认预设」**:列出官方预设清单,改写**该工作区常驻新会话(blank)所用的 agent 预设**——工作区默认预设本质是该工作区待命 blank 会话的 `agentPreset` 投影,读写走宿主 `remote.agentPresets` 的 list / select 通道(与官方侧栏 hero 芯片同一通道);当前默认行标注「(全局默认)」。选定与当前一致的预设时直接关窗,不发多余请求。
- **边界语义**:工作区**没有待命新会话**时只显示「跟随全局默认预设」提示,**不替用户建会话**(改默认 ≠ 需要常驻);非 blank 会话拒绝 `agent-preset` / `locked` 预设,与官方 select 通道的 refusal 行为一致,拒绝原因行内呈现。
- **降级**:宿主未暴露 `agentPresets`(list + select 双方法)时整项菜单隐藏(特性探测,不硬编码宿主版本);`ui.Menu` 不可用时同款降级为原生 select(与 group-move 的 MenuPicker 降级同一纪律)。成功提示复用既有 toast 管线(officialToast / bw-toast 双形态)。
- **实现**:`WorkspacePresetDialog`(预选当前、error/refusal 行内)+ `presetFace`(list 镜像 readRoster 的 invocation-unavailable 容错,select 折叠 refusal);词典 21 门 × 9 键(`menu.workspacePreset`、`wsPreset.*`)。
- **冒烟**:60 项全绿(原生 select 降级计数 1→2,注释标明 group-move v0.16 起 / workspace-preset v0.32 起)。

## v0.31.0 — 2026-10-18

**类型**:feat / 行为变更(**新安装的字体描边默认关闭**;存量安装不受影响)。

- **变化**:「自定义外观」与「默认外观」里的**字体描边开关,新安装默认从开改为关**(粗细 0.5–4px 与灰色描边色的出厂值不变)。干净主题下描边读起来像浮凸噪点,只有配背景图(壁纸类插件)时才真正需要它——出厂默认应该服务大多数没用背景图的新用户,需要的人开一下开关即可。
- **升级安装零影响**:默认值走「读时分代、零迁移」(同 v0.15.0 `/` 分组、v0.21.0 会话分组模式的先例)——浏览器里已有持久化快照的安装,appearance 记录缺键时仍回退到旧默认「开」,已开的描边在升级后保持原样,**不会静默改样式**;只有从未持久化过的新安装由 store init 烤入新默认(关)。显式设置过的值(无论开/关)始终保留;设置卡「重置」恢复的是新出厂默认(关)。
- **实现**:`DEFAULT_APPEARANCE.stroke` 翻转为 `false`;`createViewStore` 的 init 给 `prefs.appearance` 烤入完整出厂默认;`readAppearance` 的 stroke 缺键回退维持「开」字面量(不再引用 DEFAULT_APPEARANCE),注释写明升级语义;`mergeAppearance` 注释改为「继承所在安装的有效基线」。
- **冒烟**:59 项全绿(外观测试改为双代断言:无记录快照回退 legacy 开、显式开/关均保留、新装烤入关且与 DEFAULT_APPEARANCE 一致)。
## v0.30.2 — 2026-10-19

### Added

- **Auto titles keep the "/" group prefix** (pairs with the dsh 0.2.1-rc.2 experimental

  session-titles bundle). The experiment renames sessions to group-less names

  ("A/xxx" becomes "yyyy"), dissolving the grouping this plugin exists for. The wire

  carries no user-vs-provider source marker, so grafting is shape-based:

  - while the fresh wire title has no "/", the view shows the remembered display —

    previous group prefix + new leaf ("A/yyyy");

  - a wire title that carries "/" itself (a deliberate regroup or a self-grouping

    auto name) stands verbatim and clears the remembered display;

  - manual renames are authoritative: the grafted display is forgotten, so the

    renamed title renders exactly as typed.

- The remembered display is learned in the same batch pass as the title cache

  (`display` on the LRU entry), survives restarts through the same localStorage key,

  and is covered by a settings-card switch ("自动标题保留分组前缀", on by default,

  21 languages).
## v0.30.1 — 2026-10-18

**类型**:fix(侧栏自绘 UI 字号整体对齐官方规格;修复「工作区标题偏小」报告)。

- **根因(官方源码实证,非字体大小设置不兼容)**:dsh 新版设置里的「字体大小」(ui-theme `FONT_SIZE_SPECS`)只发布 `--dsh-content-font-size` / `--dsh-code-font-size` / `--dsh-terminal-font-size` 三个变量,消费方仅限会话内容、markdown、代码块、终端等;**官方侧栏(ui-sidebar/ui-workspace)从不消费这些变量**——`SidebarRoot.module.css` 的 `.root` 固定 14px。本插件侧栏是 priority -1 接管的自绘 UI,字号全部硬编码,其中标题 `.bw-header-title` 写成 12px/font-weight:600——而官方 `.sectionLabel` 自 2026-08-22 创建(`d231c8777a`)起就**没有** font-size/weight(继承侧栏 14px/400/tertiary),0.1.7-rc.2 时代亦然。即:不是 dsh 改版导致,是初版手抄官方 CSS 时自创了小一号加粗的标题样式,并沿用至今。
- **修复:17 处字号全部归档到官方档位**(官方体系只有 10/11/12/13/14/15…,无 x.5 半像素值):标题 →14px/400/tertiary/line-height 20px(`.sectionLabel` + `.sectionHeader` 规格);树行 `.bw-row` →14px/20px(`.projectRow`/`.title`);会话行 →14px/**primary**(官方 `.sessionRow` 与工作区行同为 label-primary,层级靠缩进不靠灰阶,hover 变色规则保留但已等值);分组头行 →14px/tertiary(保留分组标签的弱化色);`count` →12px(官方 `.meta`)、`time` →10px(官方 `.time`);输入框/下拉 →13px(官方 `searchInput`);空态 →13px/tertiary(官方 `.empty`/`.emptyAction`);右键菜单项/弹窗按钮/错误文案/预览标签/分组弹窗标签与分段钮 12.5px →13px(官方 `Menu.module.css` item 13px)。settings 卡(15/13px)、hint(11px)、swatch/rgb 标签(11px)本就在官方档位,不动。
- **背景插件兼容**:diff 零新增实心背景/透明度变化(改动的行内 background 声明原样保留 transparent / 半透明 token);文字色仍全部走 `--dsw-alias-label-*` token + 字面 fallback,与壁纸类插件的背景层正交。
- **冒烟**:59 项全绿。桌面/web 双端真机验证待做(装新版后侧栏「工作区」标题应与纯净 dsh 同大)。

## v0.30.0 — 2026-10-17

**类型**:feat(会话菜单跟随 dsh 0.2.1-alpha.5 官方第五条目「复制 Session ID」;配额 keep 集对齐官方 attention 语义)。

> dsh 0.2.1-rc.1 与 alpha.5 **同码**(全仓 diff 仅 355 处 package.json 版本 bump,非 package.json 变化为零;`ui-workspace` 实测零 diff),本条目即 rc.1 的适配依据;rc.1 release notes 中「侧栏展开规则优化 + 复制会话 ID」正是本条目镜像的同一批官方工作。

- **复制 Session ID(v0.30.0 主项,镜像官方 order 450 SessionIdMenuItem)**:会话右键菜单在归档之后插入第五条目——文案 `official('menu.sessionId', t(...))` 直取官方词典,图标同款 `IconCopyOutlineRegular`;整行 feature-detect `ui.writeClipboard`(宿主原语缺失时整行隐藏,老宿主零噪音);点击后复制成功与否均有提示——宿主有 primitives `ui.Toast`(alpha.5 官方 portal/toast)时走官方样式(success/fail 两 tone),没有时回退自绘 `bw-toast` chip(复用 fork 提示样式 + 关闭钮);6 秒自动消失。**镜像官方行必须连反馈一起镜像**(官方 = copy + toast 一体)。
- **配额 keep 集对齐官方 attention 语义(修 issue #8 的残余缺陷)**:`limitSessionsForRender` 在 blank/running/子代理/置顶四类豁免之外,追加「前 50 条非 blank 内的 pending/completed/当前会话始终显示」(`SESSION_ATTENTION_WINDOW = 50` = 官方 watermark auto 上限,alpha.5 起官方折叠即此语义)——此前配额开启时**当前会话本身可能被收进 overflow**,与官方「等待你的会话始终显示」的 hint 相悖;计数基仍是配额 N,只放行豁免类。
- **alpha.5 官方侧对照(只读不改行为)**:官方折叠改用客户端 watermark(base 5 / auto 上限 50 / Show more 步进 +5),本插件的配额是插件侧可选语义(默认 0=不限量),两者并存不冲突;官方已退役 `WorkspaceBrowserInjected.dismissForkError`——本插件 fork 错误镜像在 alpha.5 上经 typeof 防御自然失活,代码保留供老宿主(rc.2 时代)继续工作,注释标注现状;watermark 机制为客户端行为,插件侧零改动。
- **词典**:`menu.sessionId` / `toast.sessionIdCopied` / `toast.sessionIdCopyFailed` × 21 门新增(zh/en 用官方原文,其余 19 门自译)。
- **冒烟**:59 项全绿(新增 copy-notice 双通道测试块;配额测试加 attention 窗口断言;菜单镜像测试加第五条目断言)。
- engines.dsh 维持 `>=0.1.6-alpha.2` 开放下界不抬门槛(alpha.4 门禁 engines 一票裁决,开放式下界全覆盖);Windows 双端真机验证待做。

## v0.29.0 — 2026-10-13

**类型**:feat(设置卡可折叠分区;家族跟进 dsh-gitbash-shell v0.38.4 已验收形态)。

- **设置卡四个折叠区**(默认全收起,点标题行展开):「树与列表」(单链分组、工作区分组、展开会话数)/「会话交互」(右键菜单、行悬停按钮)/「外观」(状态呼吸灯、自动配色、默认外观 + 重置)/「跨端同步」(手动互传区,仅 settingsScope 时代渲染,沿用原条件门控)。
- **自绘实现**(零外部组件):官方 DisclosureRow 在插件受限 require 下不可达(dsh-gitbash-shell v0.38.0–0.38.3 真机教训);CSS 沿用本文件 token 链(含 fallback 色与 focus-visible);删除失去使用点的 `.bw-settings-group-title`。
- **词典**:`settings.group.sync` × 21 门新增(值取各门 `sync.title` 既有译法);`sync.title` 被分区标题取代且无其它引用,逐门移除避免双键冗余。
- **功能零变化**:`setPref`/`setWorkspaceGroupMode`/appearance 写入调用、字段名、默认值原样(纯布局重组)。
- **冒烟**:58 项全绿;另以一次性 vm 渲染脚本做过执行级验证(两个宿主时代分别 3/4 分区、默认收起、展开/收起交互、分区内容结构原样)。

## v0.28.0 — 2026-10-10

**类型**:feat(browse 宿主下,侧栏「添加工作区」直接弹出官方应用内浏览器——不再指路对话空态)

- **背景**:remote-web-ui 之类插件把 webserver 绑到 `0.0.0.0`/LAN 时,宿主组装的是 browse 目录后端(`directory-picker-auto`:`bindHost !== '127.0.0.1'` 一律 browse,pick 被拒为 `directory-picker/unavailable`)。v0.16.0 的设计里本插件侧栏在这种宿主上只弹 `add-guide` 提示、把用户指到「新会话」页的官方入口——每次添加都要绕一大圈,用户实测直呼太麻烦。
- **关键事实(官方源码实证)**:官方 browse surface(`@deepseek-ai/dsh-client-ui-directory-picker-browse` 的 client 半)把 `BrowseDirectoryFlow` 注册进**两个** directoryFlow 洞——`conversation.hero.workspace.directoryFlow` **和** `sidebar.workspaces.directoryFlow`。v0.22.0 为对话空态发明的「ledger 读官方 occupant 直接渲染」手法(`slots.entries(<hole>)[0]` → `{ component, inject(), locale }`,v0.23.0 定型为通用读法)在侧栏洞上同样可用——v0.16.0 选指路不是平台不允许,而是当时还没有这个读法。
- **修法**:`startAddFlow()` 的 browse 分支与 pick 被拒分支从 `setDialog({ kind: 'add-guide' })` 改为 `setDialog({ kind: 'add-flow' })`;dialog 渲染读 `sidebarFlowEntry()`(browserInjected 新增,与 heroFlowEntry 同款的 try/catch ledger 读)拿官方 `BrowseDirectoryFlow` 组件 + 它自己的 inject 面(listDirectory/createDirectory/t),补本座位的 owner 对话(open/busy/onPicked/onCancel/onError)直接渲染;选定路径照旧 `adoptDirectory`(createWorkspace + startSession,与官方浏览器同款)。**ledger 读不到(老宿主/surface 未挂/中途卸载)降级回原有 `add-guide` 提示**,降级面一行未动。
- **安全性**:不是 children 声明(防回归断言仍在),不是自绘浏览器(`DirectoryBrowseDialog`/`BetterFlow`/`markPickerBrowse` 禁令仍在)——渲染的就是官方组件、官方注入面、官方词典。探测误判(native 被判成 browse)读到 native occupant 也无害:`NativeDirectoryFlow` 是 renderless 的,open 上升沿自动跑一次 pick,等于回到 OS 选择器路径。onPicked/onCancel/onError 全是回调引用,dialog IIFE 与 adoptDirectory/fail 的定义顺序不构成 TDZ。
- **native 路径零改动**:loopback/桌面宿主照旧直接调官方 `uiWorkspace.pickDirectory()`。
- **冒烟测试 58 项全绿**:add-workspace flow 守卫反转为新契约(browse/refusal → `add-flow`、`sidebarFlowEntry` 读法存在且读侧栏洞、dialog 合并分支渲染 `flowEntry.component`、`add.guide` 保留为降级面),自绘浏览器/父分组弹窗/native 直连断言原样保留。
- **隔离真机验证(独立 DSH_HOME + 0.0.0.0:3197 绑定 + headless Chrome over CDP,全程不碰用户实例)**:压掉首启弹层(ui-settings-general `welcomeNoticeVersion`,与用户真实 profile 同款)后,CDP 点击侧栏「添加工作区」(title=「添加工作区 (⌥⌘O)」,官方快捷键目录活着)→ **官方 DirectoryBrowser 弹出**(「选择工作区目录」标题在场、官方「新建文件夹」控件在场、add-guide 指路文案**缺席**)、console 零错误、零 `register skipped`;截图留档。宿主组装的正是 browse 后端(0.0.0.0 绑定,`directory-picker-auto` 规则),即用户 remote-web-ui 场景的同款路径。

## v0.27.2 — 2026-10-05

**类型**:chore(清理 `dsh.client.inject` 里的死引用 `@deepseek-ai/dsh-client-runtime`)

- **背景**:该包只在 dsh 0.1.0-rc.7 ~ 0.1.1-rc.2 期间存在(当时挂在 `packages/bundle/web-app` 的依赖里),自 **0.1.2-alpha.1 起被官方移除**(Web Client runtime unbundling;npm 上停在 `0.0.1-rc.1`);本插件源码对它已无任何引用,只剩 `dsh.client.inject` 这一条元数据残留。
- **原先的保留理由已失效**:此前复核曾有意保留该条,理由是「避免改变旧宿主排序」——0.1.0-rc.7~0.1.1-rc.2 上它确实是客户端启动图里的真实 row。自 v0.27.0 起本插件宿主下限为 `>=0.1.6-alpha.2`,**该理由保护的那批宿主已不在服务范围内**,死引用因此可安全清除。
- **安全性**:加载器对 `inject` 里无对应 row 的名字本就静默跳过(官方 `packages/client/modules/src/client/system.ts`),而在服务范围(`>=0.1.6-alpha.2`)内该包从未存在 ⇒ 删除前后行为一致,纯元数据清理。
- **验证**:`npm test` 全绿(58 项)。


## v0.27.1 — 2026-10-04

**类型**:fix(issue #10:「自定义外观」弹窗比窗口高时上下被裁)

- **现象**:对 workspace / workspace-folder 行点「自定义外观」,Modal 自然高约 1026px(六组控件 + 图标网格);
  窗口矮于约 1074px 时上下两端被 `.dialog` 的 `overflow:hidden` 直接切掉——顶部标题与底部
  「恢复默认外观 / 完成」都不可见,找不到提交按钮。200% 缩放矮窗口必现(报告者 WhatCannotBeSaid
  实测:1280×720 视口上下各裁 153px)。
- **根因**:`CustomizeDialog` 没遵守 `@deepseek-ai/dsh-client-ui-primitives` Modal 的高度契约
  (consumers cap growth with max-height:100%, never their own viewport calc);其余 8 处 ui.Modal 内容都矮,
  只有这一处超高暴露。
- **修复**(照官方 RiskConfirmation 范式):CSS 表新增 bw-custom-dialog(max-height:100%;@supports
  100dvh 下 calc(100dvh - 48px))+ bw-custom-scroll(min-height:0 / overflow-y:auto /
  overscroll-behavior:contain);CustomizeDialog 调用点把两类名经 className / contentClassName 传入。
  修复后卡片高 = 视口 − 48px,内容区滚动,footer 按钮常驻可点。
- **守卫**:smoke 新增字面量断言(CSS 三条声明 + 调用点两个 props + 出现次数锁定,防止类名被误删或
  扩散到其他 Modal)。
- 依据:issue #10 报告自带三档视口量测与补丁建议,本修复即其建议核实后的落地;报告者注明的
  「其余 8 处 Modal 不必一起动」一并采纳(内容都矮,零收益)。

## v0.27.0 — 2026-09-28

**类型**:chore(清理 0.1.6 以前的兼容:删旧设置座位与 settingsNamespace era 探测,宿主下限提高到 0.1.6-alpha.2)

- **删旧设置座位**:client 半不再注册 settings-list 旧座位;设置卡只挂插件详情页座位(plugins.bundle.config,0.1.6-alpha.2+)。冒烟断言反转为防回归守卫。
- **删 settingsNamespace() era 探测**:该 helper 在 dsh 0.1.2-alpha.2 就已移除;host 半旧时代注册直接传普通字符串命名空间,并随之去掉 @deepseek-ai/dsh-settings 的动态 import。0.1.7 分界的双时代探测(settings.register 软探测 / configForms)保留——0.1.6-alpha.2 宿主仍走旧路径。
- **宿主下限**:engines.dsh 与 peer @deepseek-ai/dsh 从 >=0.1.0 提到 >=0.1.6-alpha.2。冒烟字面量断言同步。
## v0.26.0 — 2026-09-28

**类型**:feat(设置卡内部分组)

- 设置卡内容此前是 9 组开关/控件连排平铺,没有视觉分层。现在按功能分成三组,以组标题
  隔开:
  - **树与列表**:工作区分组(三态)、单链分组折叠、展开时显示会话数;
  - **会话交互**:会话右键菜单、会话行悬停按钮;
  - **外观**:状态呼吸灯、新增项自动配色、默认外观(颜色/发光/粗细/阴影/描边)。
- 「展开时显示会话数」从「默认外观」之前移到「树与列表」组(它本来就是树行为,不是
  外观);组内条目的 `marginTop: 10` 分隔改由组标题承担;跨端手动同步区(旧宿主
  settingsScope 时代)保持条件渲染在最后,自带 `sync.title` 标题。
- 新增 `settings.group.tree` / `settings.group.interaction` / `settings.group.appearance`
  三组文案键,zh / en 与 19 门 LOCALES 全量同步(冒烟逐门键集对齐通过)。
- 验证:隔离实例(独立 DSH_HOME + 3099 端口)真机截图确认详情页三个分组渲染正确,
  验证后实例已清理。

## v0.25.0 — 2026-09-26

**类型**:feat(随机配色做到**正文级 AA**:双主题槽位色池 + 槽位 id 存储)

用户决策:**选 B** —— 随机配色的可读性要真正达到 WCAG **正文级 AA(对比度 4.5)**,而不是停在「两底 ≥3.0」。方案选择:**按主题两套色池 + 存槽位 id(`auto:3`)而非色值**(详见下)。

### 为什么是「槽位 id」而不是「分配时按当时主题挑色」

- 行文字色是固定 hex 存储,换主题后必然失配。**方案 ii**(分配时按当时主题选池)简单,但换主题后既有自动色全部错配;要缓解就得在主题切换时对「自动分配且未被手动改过」的项重映射 —— 而**「是否被手动改过」在纯 hex 存储下不可判定**(用户手动挑的颜色完全可能等于池内色),只能在存储里再加标记,最终还是要动数据形状。
- **方案 i(采用)**:存储 `color: 'auto:<index>'`,渲染时按**当前主题**解析成 `{light|dark}` 中的一个色。收益:换主题自动换色、**零迁移**、跨端同步天然正确(宿主副本存 token,各端各自上自己的主题色)、洗牌袋仍按槽位抽取(主题切换不会让「最近抽过」失效)。代价:多一层解析(一个正则 + 一次查表),以及**槽位表必须 append-only**(已存 token 要永远解析得出;越界索引夹到槽位 0,绝不渲染成空色)。
- 兼容性:①**旧 hex 数据照旧可用**(`resolveColorValue` 对非 token 原样透传,老的手动色/上一次自动分配出的 hex 都继续渲染);②**手动设置的颜色仍存 hex、永不被覆盖**(存在性门控只看键在不在,不看值);③与 `stylingMap` / `setStylingMany` **零改动**(token 只是字符串);④`colorToRgb()` 只认 6 位 hex ⇒ token 不会误入描边与取色器,相关调用点(`rowStyleOf` / `strokeColorOf` 的 auto 极色 / `AppearanceControls` 的展示值与预览)都已先解析。
- **不做自动迁移**:v0.24.0 从未发布(npm 上没有该版本),唯一的 hex 自动色存在于开发期 tarball;而「迁移旧 hex 到槽位」在纯 hex 下无法区分自动/手动,强行迁移会违背「绝不覆盖手动设置」。老 hex 保持原样渲染即可。

### 双主题色池(真实计算,非估算)

色值由脚本按「同色相槽位、饱和度优先、亮度贴近 5.2」搜索得到。**背景取自真机实测**(见下方真机段):浅色 `--dsw-alias-bg-base` = `#ffffff`、悬停/当前行叠加约 `#f7f8fa` ⇒ 判据取**更暗的 `#ebedf0`**(保守);深色 base `#151517`、layer-1 `#232324`、layer-2 `#2c2c2e` ⇒ 判据取**最亮的 `#2c2c2e`**(保守)。下表「对自主题」列为对上述**保守面**的实测对比度。

| 槽位 | 色相 | 浅色主题色 | 对 #ebedf0 | 对白 | 深色主题色 | 对 #2c2c2e | 对 #151517 |
|---|---|---|---|---|---|---|---|
| red | 4° | `#c40d00` | 5.26 | 6.17 | `#ff7369` | 5.25 | 6.87 |
| amber | 32° | `#965000` | 5.20 | 6.10 | `#f08000` | 5.17 | 6.77 |
| lime | 80° | `#496e00` | 5.10 | 5.98 | `#74ad00` | 5.12 | 6.70 |
| green | 145° | `#007330` | 5.12 | 6.01 | `#00b54b` | 5.12 | 6.70 |
| teal | 175° | `#006e65` | 5.24 | 6.14 | `#00b0a1` | 5.13 | 6.71 |
| cyan | 192° | `#006a85` | 5.27 | 6.18 | `#00abd6` | 5.17 | 6.77 |
| sky | 205° | `#0065ad` | 5.17 | 6.06 | `#24a4ff` | 5.20 | 6.80 |
| blue | 218° | `#0055e8` | 5.17 | 6.06 | `#669eff` | 5.24 | 6.86 |
| indigo | 250° | `#5938ff` | 5.21 | 6.11 | `#a28fff` | 5.25 | 6.87 |
| violet | 272° | `#8700fc` | 5.21 | 6.11 | `#c480ff` | 5.23 | 6.84 |
| magenta | 310° | `#b50097` | 5.25 | 6.16 | `#ff59e3` | 5.17 | 6.77 |
| pink | 335° | `#c40052` | 5.16 | 6.05 | `#ff69a7` | 5.20 | 6.80 |
| grey | 220° | `#5e6268` | 5.23 | 6.14 | `#9b9ea4` | 5.19 | 6.79 |

- 池内最小:浅色 **5.10**(对 #ebedf0)、深色 **5.12**(对 #2c2c2e);对真实底色更高(浅色池对白 ≥5.98,深色池对 base ≥6.70)。**13/13 全部达到正文级 AA**,且留了余量以吸收取整与悬停态。
- 同槽位同色相(如 slot 0 两主题都是红系)⇒ 换主题视觉连续;浅色池每色亮度都低于其深色池同槽位色 ⇒ 两套池确实一深一浅。
- 跨主题表现(如实记录,不作承诺):浅色池的色放到深色侧、深色池的色放到浅色侧都只有 2.2~2.4,明显不可用 —— 这正是**必须靠槽位解析换色**而不是「一个色凑合两边用」的原因。
- 旧的单池 13 色(两底 ≥3.0)在 AA 口径下**整池不合格**(其 4 个复用 swatch 在浅侧只有 3.2~3.7),因此被替换;`SWATCHES` 手动色板**保持不变**(手动选色是用户自己的决定,不在这条承诺范围内)。

### 主题信号与重渲染

- 判据 = **`document.body[data-ds-dark-theme]`**(官方 `packages/client/ui-theme/src/boot-theme.ts` 用 `toggleAttribute` 打的布尔属性),**不读 `prefers-color-scheme`** —— 宿主自己解析 `system`,可能与 OS 相反。
- 模块级 store + `React.useSyncExternalStore`(缺该 API 时退化为直接读)`useAutoThemeDark()` 挂在 BetterBrowser 与 AppearanceControls 上;官方换主题时 body 属性变更触发 MutationObserver → 重渲染 → 行色换成另一套池。渲染期与快照读的是同一个模块级标志,不存在两次渲染读到不同主题的撕裂。

### 文案口径(21 门语言全改)

hint / README(中英)/ 代码注释从「两底 ≥3.0;正文 AA 未达」改为「每个色在**对应主题**背景下 **≥4.5(WCAG 正文级 AA)**;切换主题自动换成同色系另一套」。冒烟守卫同步**反转**:逐门断言 21 份 hint 都含 `4.5`/`4,5` 与 `AA`,且**不得再出现 `3.0`/`3,0` 旧阈值**;另断言 zh 不再出现「未达」、en 不再出现「does not reach」。

### 独立验收发现并修复 P1(v0.25.0,未发版):切主题后行不重绘

- **现象(验收者真实点击复现)**:刷新到浅色 ⇒ 行 `#007330` ✓;点「设置→通用→深色」⇒ `data-ds-dark-theme` 已为 true 但行**仍是 `#007330`**(应 `#00b54b`),等 10 秒不变;不刷新、只点一下侧栏分组触发一次重渲染 ⇒ 立刻变对。反向(深→浅)同样失败,只有刷新才正确。**切换路径上实测对比度 2.49**,即正文级 AA 在这条主路径上失效。
- **根因**:`useAutoThemeDark()` 只接在 `AppearanceControls`(设置卡控件)上,**渲染行的 `BetterBrowser` 没接订阅**;`rowStyleOf` 里 `resolveColorValue(color)` 也没传主题 ⇒ 值来自渲染期 DOM 读取 —— 读 DOM 本身没错,错在**没有任何东西让行组件重渲染**(注释承诺的 "every row re-render on a flip" 没落到代码上)。
- **修法(2 处,`src/client.js`)**:①`BetterBrowser` 顶部(**其它 hook 之前**;组件最上方那个「宿主缺 hooks ⇒ return null」的形状门控除外 —— 它在一次挂载内恒定、且该分支根本不渲染行,验收者已判定不构成缺陷)加 `const autoDarkTheme = useAutoThemeDark()`;②`rowStyleOf` 改为 `resolveColorValue(appearance.color || '', autoDarkTheme)`,让**订阅到的快照**显式进入解析(颜色与描边极色同源,不依赖渲染期再读 DOM)。
- **守卫(此前缺失)**:`grep useAutoThemeDark tests/smoke.mjs` 原为 0 命中 —— 色值与 21 门文案都有守卫,唯独主题订阅没有。新增两条断言:BetterBrowser 源码段内必须出现 `const autoDarkTheme = useAutoThemeDark()`;`rowStyleOf` 必须以 `resolveColorValue(appearance.color || '', autoDarkTheme)` 解析。**可证伪性已核对**:把这两条断言跑在修复前的源码(`a4a5395`)上,两条都 FAIL。**两条随后拆成两个独立 `test()`**(验收者指出:同一测试内前一条先抛会遮蔽后一条,半吊子改法看起来与"完全没订阅"一样)。**变异验证(在副本仓库跑,主仓不受影响)**:①整体删掉订阅 ⇒ guard 1/2 FAIL、guard 2/2 PASS;②保留订阅但删掉显式传参 ⇒ guard 1/2 PASS、guard 2/2 FAIL —— 两种半吊子改法各自被独立捕获。
- **修复后真机验证(隔离 DSH_HOME + 端口 19417 + Playwright,13/13,双向均不刷新)**:新会话拿到 `auto:2`(青柠槽)。
  - 浅色基线:行 `rgb(73,110,0)` = `#496e00`,**实测对比度 5.63**(对 `rgb(247,248,250)`)。
  - **点「通用设置→深色」后不做任何其它交互**:切换后 **0.5s** 采样已是 `rgb(116,173,0)` = `#74ad00`(同槽位深色池),**实测 5.40**(对 `rgb(39,40,43)`);3.0s 再采样仍是同一值 ⇒ **不再需要"靠一次重渲染自愈"**,而是切换即重绘。
  - **反向**点回浅色:0.5s 采样即回到 `rgb(73,110,0)`,实测 5.63 ⇒ 双向都自动换池。
  - 两个方向都断言**存储里的 `auto:2` 一字未改**(换主题只重绘、不写数据);console 0 报错。
- **AGENTS**:不变量 15 补"承诺的边界"(第三方背景插件把侧栏底色改得比判据更极端时,AA 承诺不再自动成立;与不变量 14 同源)。注:AGENTS 里有两个编号 10(peer 声明那条与压缩树那条),该句按语义归入**不变量 15**(AA 承诺的所在地)。

### 真机验证(隔离 DSH_HOME + 端口 19416 + Playwright,22/22)

隔离实例装本地 0.25.0 tarball。**实测背景**:浅色 `body` = `rgb(255,255,255)`;深色 `body` = `rgb(21,21,23)`;行底色是把该行半透明叠加合成到底色后的有效值 —— 浅色下当前行 `rgb(247,248,250)`,深色下 `rgb(39,40,43)`(判据用的 #ebedf0 / #2c2c2e 都比它们更保守,实测对比度因此更高)。

- **A 段(13/13,双主题 + 换主题)**:
  - 存储:**分配的样式就是 token** —— `session:session-11f46d4b…` = `{"color":"auto:3"}`,没有任何 hex 写入。
  - 浅色主题:同一行渲染 `rgb(0,115,48)` = `#007330`(slot 3 浅色池绿),**实测对比度 5.66**(对 `rgb(247,248,250)`),≥4.5 ✓。
  - 切成深色主题(官方设置页 通用设置 → 深色,真实点击):**同一行自动变成 `rgb(0,181,75)` = `#00b54b`(同槽位深色池绿),实测对比度 5.39**(对 `rgb(39,40,43)`)✓;同时断言**存储里的 `auto:3` 一字未改**(换主题不写数据)✓。
  - 切回浅色:颜色**还原**为 `rgb(0,115,48)` ✓。
  - 深色主题下新建工作区:拿到 `{"color":"auto:4","icon":"IconSparkle16"}`(token + 图标),行渲染 `rgb(0,176,161)` = `#00b0a1`,实测 5.40 ✓。
  - console 0 报错。
- **B 段(9/9,既有红线回归)**:
  - 开关打开后刷新:首帧已存在的 blank 行**没有被染色**(播种逻辑在新代码里依旧生效)✓。
  - 新建会话被分配 `auto:4` → 右键「自定义外观」手动改成**不在任何池内**的 hex `#3fb950` → 刷新后仍是 `#3fb950`(存在性门控挡住覆盖)✓。
  - 关闭开关后新建项**零分配**,已分配的样式**不回收** ✓。
- 截图:`shot-aa-light.png`(浅色,绿字行)/ `shot-aa-dark-ws.png`(深色,新工作区青绿 + 图标、会话浅蓝)。收尾已 kill 实例、删隔离目录、确认端口关闭。

### 未验证 / 已知限制

- **桌面端(Electron renderer)未跑**:开关只读 `prefs`、只写 `styling`,主题信号读的是宿主打的 `body[data-ds-dark-theme]`(桌面与 web 同一套 shell 资产),但按仓库纪律如实标注。
- **行底色判据的边界**:判据取「浅色悬停面 #ebedf0 / 深色最亮面 #2c2c2e」两个保守值。若用户用第三方背景插件(dsh-any-background)把侧栏改得比这更亮/更暗,对比度承诺不再自动成立 —— 这与既有「透明/磨砂适配」纪律同源(自绘面跟随主题 token,但无法预知任意背景图)。
- **槽位表 append-only**:未来若删除/重排槽位,旧设备的旧快照可能只存在于宿主副本里 ⇒ 已明确「越界夹到 slot 0」并写进 AGENTS 不变量 15。

### 测试

`npm test` **55/55**。调色板测试整体重写为双主题 AA 断言:槽位数 12~16、token 唯一、浅色池逐色对 `#ebedf0` **且**对 `#ffffff` ≥4.5、深色池逐色对 `#2c2c2e` **且**对 `#151517` ≥4.5、浅色池亮度一律低于同槽位深色池、token 解析(两个主题各自解析、越界夹到 slot 0、hex 原样透传、空值透传);洗牌袋测试改为按 **token** 抽取(主题切换不影响「最近抽过」)。

## v0.24.0 — 2026-09-25

**类型**:feat(设置开关「新增项自动配色 + 图标」,默认关闭;内置 13 色调色板 + 洗牌去重抽取)

### feat:新增项自动配色 + 图标(prefs.autoStyle,默认关)

**需求(用户原话)**:「新增一个功能设置开关,那就是自动随机颜色和图标,默认关闭启动后,新增的会话和新增的工作区都会随机这两个,对懒得一个个设置的人很方便。」颜色口径:「不能太随意…尽可能有区分度但不会导致和背景混合…不要导致字反而难以看清,内置定死十几个颜色,随机选择」。

**落地**:设置卡新增开关(与「会话右键菜单 / 会话行悬停按钮 / 状态呼吸灯」同款 `role="switch"`,键 `prefs.autoStyle`,**缺省即关**)。开启后,新会话分到一个内置色、新工作区分到一个内置色 + 一个图标。

**颜色作用面(决定了调色板怎么挑)**:本插件的行级外观里 `color` 落在 `rowStyleOf()` 的 `style.color`,也就是**整行文字色**(外加可选 textShadow/描边),不是装饰色点。因此调色板按**文字可读性**定标:每个色在 `#ffffff`(浅色侧栏)与 `#1c1c1e`(深色侧栏)上的 WCAG 对比度**都 ≥ 3.0**——这是 **WCAG 图形 / 大字号阈值**,不是正文级阈值。

**口径说准确(独立验收指出,已按此改写全部文案)**:行字号 13px(会话行 12.5px)、常规字重 ⇒ 属 WCAG **normal text**,AA 要求 **4.5**;**本池 13/13 都至少有一个背景 <4.5,且不存在任何一色能两个背景都 ≥4.5**。原因不是配色没做好,而是**固定 hex 的数学约束**:同一颜色要在纯白与近黑两个极端背景上都达标,亮度要求互相拉扯。所以准确表述是:**≥3.0(图形/大字阈值),未达正文级 AA,与插件既有手动色板同档**(且已排除其中 5 个对比度更低的旧色)。README(中/英)、21 门语言的设置卡说明与代码注释已全部按此口径重写,冒烟里也把这条约束写成断言,避免后人误以为"达标 AA"或反过来"没做好"。

**13 色内置调色板(定死在代码里,不随主题生成)**——前 4 个是仓库现有自定义外观 SWATCHES 原值,其余是同风格补齐(括号内为 浅底/深底 对比度):

| 色值 | 名称 | 浅底 | 深底 |
|---|---|---|---|
| `#f85149` | 红(现有 swatch) | 3.35 | 5.08 |
| `#d97706` | 琥珀 | 3.19 | 5.34 |
| `#65a30d` | 青柠 | 3.09 | 5.51 |
| `#46a758` | 绿 | 3.03 | 5.61 |
| `#0d9488` | 蓝绿 | 3.74 | 4.54 |
| `#0891b2` | 青 | 3.68 | 4.62 |
| `#0090ff` | 天蓝 | 3.26 | 5.21 |
| `#5b8def` | 蓝(现有 swatch) | 3.23 | 5.27 |
| `#7c66dc` | 靛 | 4.38 | 3.88 |
| `#a371f7` | 紫(现有 swatch) | 3.35 | 5.07 |
| `#d6409f` | 品红 | 4.12 | 4.13 |
| `#e93d82` | 粉 | 3.85 | 4.42 |
| `#6e7681` | 灰(现有 swatch) | 4.59 | 3.70 |

现有 9 个 swatch 里**未进池**的 5 个:`#3fb950`(2.54)、`#d29922`(2.52)、`#39c5cf`(2.09)、`#ff9f45`(2.04)、`#ec6cb9`(2.83)——它们在白底上作为文字色偏淡,正是用户点名的「字看不清」风险;池里用**同色相压深一档**的等价色替代(绿→`#46a758`、琥珀→`#d97706`、青→`#0891b2`),深色主题下观感基本不变。测试里直接断言这条可读性规则,防止后续随手改色。

**去重/轮转(不是纯随机)**:`createAutoStyler()` = **洗牌袋 + 近期回避窗口(3)**。袋空时用「池 ∖ 最近 3 个」重新 Fisher-Yates 洗牌;一袋之内绝不重复,跨袋也不会立刻撞上刚出过的 3 个,连续新增几项时肉眼可辨。颜色袋与图标袋**各自独立**抽取(同一个新工作区不会因为抽了色就影响抽图标)。随机源可注入 ⇒ 冒烟测试用固定种子复现。

**图标池**:从**既有** `ICON_CHOICES` 候选清单里取 12 个(分支/代码/数据/目标/地球/清单/勾选清单/浏览/下载/API/技能/闪光),运行时经 `resolveIconName()` 过滤宿主真实导出的字形(与图标选择器同一套规则);宿主一个都没有时只分配颜色。**图标只给工作区**:会话行的图标位是官方状态灯(v0.23.0 起空闲时归官方 `sidebar.session.row.leading` 座位),仓库不变量 12 已定死「会话行没有图标位」,给会话随机图标等于写一个永远不显示的字段,故不做(报告里已向用户说明)。

**「新增」判定(不轮询,全部走官方 store 快照)**:
- **新会话** = wire 仍报 `blank === true`(仓库既有认定的唯一可信出生标记,quote-on-land 同款判据),**且首份权威会话快照已播种**(`list.phase !== 'pending'`):首次权威快照里就已经 blank 的行属于"开关打开前就存在",只登记不染色 —— 与工作区侧同构。存量会话永不 blank ⇒ 刷新页面不会把既有会话重新染色,也不会把开关打开前就待在侧栏里的 blank 占位行染色。
- **新工作区** = 在 `phase === 'ready'` 且流已 settle 的**首份权威清单**播下已见集合之后出现的 id。列表渐进填充不会把存量误判为新增。
- 已见集合**在开关关闭期间同样维护** ⇒ 关闭期间创建的项不会在开启后被补分配,符合「关闭后不再自动分配」。

**三条红线(冒烟各一条断言)**:① `stylingMap[key]` 已存在(用户手设 / 跨端同步带入 / 上一次自动分配)⇒ 跳过,**绝不覆盖**;② 同一项幂等(已见集合 + 存在性双重门控,重跑不换色);③ 关闭开关只停分配,**不回收**已分配的样式。
另外新增 `makeSharedWrites.setStylingMany(entries)`:一次快照里可能同时分配多个键,而宿主副本是从渲染期 `stylingMap` 快照推导的——逐个写会让宿主副本只留下最后一个,批量写一次成型。

### 词典

新增 2 键 × 21 门语言:`settings.autoStyle`(开关名)、`settings.autoStyle.hint`(说明:只影响开启后新建的项、不覆盖手设、关闭不回收)。

### 测试

`npm test` 54 项全绿(新增 3 组断言):调色板固定性 + 每个色在两主题下 ≥3.0 + 现有 swatch 保留 + 图标池来自图标候选清单;洗牌袋「一轮覆盖全池」「refill 后避开最近窗口」「长跑无相邻重复」「空池降级」「随机源可复现」;开关默认关、仅 blank 会话、工作区须权威清单后、`!autoStyle || 已有 entry` 双向跳过、不清理已分配、`setStylingMany` 批量写。

### 验证(隔离 DSH_HOME + 独立端口 + Playwright,36/36 断言全过)

隔离环境:`DSH_HOME=/Users/kanna/sandbox/_work-bw-random/verify/home`(本地 tarball 装进 profile + `dsh.profile.bundles`)+ 端口 19412 + 本机 Chrome(`channel: 'chrome'`)+ `SSH_CONNECTION=<非空>`(让官方目录拾取走 browse,好在应用内浏览器里认领新目录当"新工作区")。**未触碰用户 `~/.dsh/profiles/*` 与 19387 GUI**;收尾已 kill 实例、删 verify 目录、确认端口关闭;证据 JSON 与两张截图留在 `_work-bw-random/evidence/`。

- **A 段(14/14)**:默认关(`prefs.autoStyle` 未设置、`styling` 空);真实点击设置卡开关后 `prefs.autoStyle === true`;开启前已存在的 blank 占位会话**不被染色**(关闭期间创建的项不补分配);点工作区行 `+` 新建会话 → 立刻拿到 `#6e7681`,行内联样式就是 `rgb(110, 118, 129)`;刷新后同一项仍是 `#6e7681`(不重抽)、行仍带色;静置多个快照后不变(幂等);console 0 报错。
- **B 段(15/15)**:新工作区走官方应用内目录浏览器认领 `ws-target-7` → 拿到 `{color:'#65a30d', icon:'IconBrowseOutline16'}`,两者都在内置池内,行渲染出该色且图标位出现字形;刷新后颜色 + 图标原样保持;真实点击关闭开关后再认领 `ws-target-8` → **新工作区没有任何 entry**(截图里 `ws-target-8` 是默认黑字,`ws-target-7` 仍是绿字 + 字形),已分配的 `#65a30d` 未被回收;console 0 报错。
- **C 段(7/7,「不覆盖手动设置」的正面证据)**:开开关 → `+` 新建会话自动染色 `#0090ff` → 右键该行「自定义外观」手动改成**不在自动池**的 `#3fb950` → 刷新页面(该会话仍是 blank,自动分配会再次看到它)→ 值仍是 `#3fb950`、行仍渲染 `rgb(63, 185, 80)`。⇒ 存在性门控确实挡住了覆盖。
- 补充观察:同一实例里先后创建的多项拿到 `#6e7681 / #65a30d / #e93d82 / #0090ff / #d97706 / #0090ff …` 等不同色,肉眼可辨(洗牌袋生效);`IconDataOutline16 / IconSparkle16 / IconBrowseOutline16` 等图标各自不同。

### 独立验收后的两处修改(复验)

1. **文案改成准确口径(必改)**:独立验收自己复算了 WCAG 公式,确认 13 色的白底最小 3.03、深底最小 3.70 且与注释数字逐色一致;但指出行字号 13px(会话行 12.5px)、常规字重属 WCAG **normal text**,AA 要求 **4.5**,而本池 13/13 至少一侧 <4.5、无任何一色两侧都 ≥4.5。结论是**不用改颜色**(相对既有手动色板仍是净改善),但「都保证可读」这类表述过度承诺 ⇒ README(中/英)、21 门语言的设置卡 hint、代码注释全部重写为「≥3.0(WCAG 图形/大字号阈值);正文级 AA 需 4.5,本池未达,与既有手动色板同档(已排除 5 个对比度更低的旧色)」,并点明**固定 hex 的数学约束**。冒烟里新增断言:每个色两侧对比度都 <4.5(把"未达 AA"写成事实)且 hint 文案必须同时出现 `≥3.0` 与 `4.5`、不得再出现「保证可读」。
2. **会话侧补首帧播种(建议改,已做)**:原先只有工作区侧有"首份权威清单播种",会话侧缺,导致"开关打开时就已存在的 blank 占位行"会在下次加载被染色,与文案「只影响开启之后新建的项」有轻微偏差。现按 `list.phase !== 'pending'`(Host 契约 `SessionListPhase = 'pending' | 'ready'`)在**首份权威会话快照**播种:首帧就已 blank 的行只登记、不染色;之后出现的 blank 会话才染色。冒烟新增 4 条断言(播种门控、`sessionsSeeded` 标志、首帧跳过分支、两侧同一形状)。
   **复验(隔离 DSH_HOME + 端口 19413 + Playwright,8/8)**:阶段 1 不带开关加载让系统自己建出 blank 占位行 → 阶段 2 在加载前把 `autoStyle` 写进 store 再刷新:首帧就存在的 blank 行**没有被染色**(store 无 `session:` 条目、DOM 行也无 color)== 新行为生效;阶段 3 用掉该 blank(发消息)后点 `+` 新建 → 新会话拿到 `#e93d82`;阶段 4 再刷新 → 已染色项保持同一色、且**没有多出被染色的 blank 占位行**。console 0 报错。
   ⚠️ 说明:A/B/C 三段共 36 项是在**补种之前**的构建上跑过的;补种只改了会话侧"何时算新增"这一处(工作区侧代码未动),因此补种后针对性重跑了上面 8 项覆盖新行为与刷新/幂等,未整体重跑 A/B/C。

### 独立验收第二轮后的两处修改(再复验)

3. **偶发染色窗口(必改)**:验收者在**首个冷启动**实验里抓到 blank 行与首帧工作区**都被染色**(`session-af0f6fff…=#a371f7`、`workspace:cf762dd8…=#46a758`),随后 7 次未复现,并给出可解释的窗口:`seen.sessionsSeeded = true` / `seen.seeded = true` 原先在**循环外无条件执行** ⇒ 若某个 `phase !== 'pending'` 的**中间态快照**(宿主刚起、真实行还在路上)里还没有那些行,播种标志就被提前消耗,后到的存量行于是被当成"新增"染色。**修法**:两侧标志改为"该快照**确实登记了项**才置位"(`if (sessionRowsSeen) …` / `if (workspaceRowsSeen) …`),空快照不消耗标志、下一份有内容的快照来播种;对外的语义不变(首份**有内容的**权威快照里的行只登记、不染色)。冒烟新增 4 条断言(两个条件置位 + 两条"不得无条件置位"的反向断言)。
   **复验(冷启动 × 3 轮,每轮重启宿主 + 端口 19414 + Playwright,13/13)**:每轮都在页面加载前把 `autoStyle` 写进 store、宿主刚起就打开页面 —— 3 轮**都没有任何会话/工作区被染色**(store 无 `session:`/`workspace:` 条目、行内联样式无 color),第 3 轮随后用掉 blank 再点 `+` 新建 → 新会话照常拿到 `#0891b2`(播种没有把功能"冻住")。console 0 报错;实例已 kill、verify3 已删、19414/19415 已关闭。第一轮的 home 是全新的(宿主自己建默认工作区 + blank 占位会话),正是验收者撞到的那个场景。
4. **文案守卫扩到 21 门(建议改)**:原先只有 zh/en 被断言保护,其余 19 门靠人工核对。现新增一条测试,把 21 份 hint 全部取出逐门断言:①出现 `3.0`/`3,0`(两种小数分隔符都接受);②出现 `AA` 且出现 `4.5`/`4,5`;③不得出现「AA 达标 / compliant / conforme / erfüllt / 準拠 / 준수」这类达标表述;④zh/en 各自的旧过度承诺措辞(`保证可读` / `stays readable`)不得回归。**匹配刻意不写死语序与小数符号**——ja `コントラスト 3.0 以上`、ko `대비 3.0 이상`、de/fr `3,0` 都通过,避免像验收者第一版正则那样把正确译文判成失败。


### 已知限制 / 后续项(v0.24.0)

- **残余理论窗口(非缺陷,后续项):宿主分批推送会话列表时,"页面加载前就已存在"的 blank 行若晚到,仍可能被染色**。当前判据用「首份**有内容的**权威快照」播种,能覆盖三种情形:①快照为空(不消耗标志,等下一份);②快照只含已命名会话(没有 blank 行可登记 ⇒ 不置位,下一份再试);③快照含 blank 行(登记、不染色)。**覆盖不了的是「同一批存量被拆成多次推送、且首次推送里没有 blank 行」**——此时晚到的那个 blank 行在判据上就等同于"新会话"。要彻底关闭这个窗口,需要宿主提供"会话列表已完整/已收敛"的信号(工作区侧已有先例:`workspaceStreamState !== 'loading'`;会话侧目前只有 `phase: 'pending' | 'ready'`,没有等价的收敛态)。届时把播种条件从"有内容"改成"已收敛"即可,客户端逻辑不用重写。**影响评估**:需要宿主在极小的时间窗内分批推送、且用户恰好在首帧就有 blank 占位行、且开关已开;命中的后果只是"给一个从未用过的占位会话染了色",不会覆盖任何手动外观,也不影响已有会话。
- **验收置信度说明(如实记录)**:1/8 的偶发率下,3 轮冷启动全清的概率只有约 **67%**(0.875³ ≈ 0.67),所以**结论主要来自代码判据的结构性论证**(原先那个"空快照消耗播种标志"的窗口在判据层面已不成立:空快照不再置位),3 轮真机是**辅助证据**,不是"数学证明归零"。后续如需更强证据,应把宿主分批推送的场景做进夹具或加收敛信号。

⚠️ **未验证**:桌面端(Electron renderer)整条路径未跑——开关只读 `prefs` + 只写 `styling`,与 web 同构,但按仓库纪律如实标注。
✅ **blank 边界(独立验收后已收紧)**:会话侧原先缺少工作区侧那样的"首帧播种",导致"开关打开时就已存在的 blank 占位行"会在下次页面加载被染色,与文案「只影响开启之后新建的项」有轻微偏差。现已补上**首份权威会话快照播种**(`list.phase !== 'pending'`,与工作区侧同构):首帧已存在的 blank 行只登记、不染色;**开关开启之后新建的会话才被染色**。两条都有冒烟断言。存量有内容的会话永不 blank,本来就不受影响。

## v0.23.0 — 2026-09-25

**类型**:fix(rc.2 两处静默失效:定时任务角标与官方快捷键)+ feat/align(跟随官方 rc.2 的四处新语义与设计 token)+ 文档/冒烟同步

对齐目标:dsh **0.1.7-rc.2**(`git diff dsh-v0.1.7-rc.1 dsh-v0.1.7-rc.2 -- packages/client`)。本轮官方在侧边栏/会话树面动作最大,其中两条直接让本插件的既有能力**静默失效**——因为它们都走「官方 entry 自己消费」的通道,而该 entry 被本插件以 `priority: -1` 压制,消费者永不挂载。

### fix 1(静默全失效类):定时任务角标改读官方座位占用者

**机制**:rc.2 删除了 `packages/schedule/schedule/src/projection.ts` 与 `ctx.sessionProjections.register(scheduleProjectionDefinition)`(rc.1 仍在),官方 `Rows.tsx` 同时删掉 `ActiveScheduleIndicator` / `hasActiveSchedule` / `schedule.active` 词典键,把角标移进**两个新 list 座位** `sidebar.session.row.leading`(行首 16px 单元格)/ `sidebar.session.row.hover`(悬停卡),由 `@deepseek-ai/dsh-client-ui-schedule` 占用。本插件 v0.6.0 起的角标读的正是 `projectionValues.schedule` ⇒ rc.2 下**永远不显示**(无报错、无日志)。

**修法(跟随官方,不自绘)**:官方那两个座位由**被压制的官方 entry 声明**(`children` 表 = 声明 + 授权 + 运行时规格三合一),本插件作为 shadow 者拿不到渲染授权 —— 所以按 v0.22.0 hero flow 的同一套 ledger 手法,读 `slots.entries('sidebar.session.row.leading')[0]` 拿**占用者组件 + 它自己的注入面**,在自绘行里渲染官方 `SessionScheduleMark`:其 `hooks.catalog` 由本插件按 `ui-slots` 的 `use<Name>` 契约绑定(unsubscribe/getSnapshot 只捕获一次 + 选择器缓存,等价于官方 `bindSnapshotSelector`;其 `use-sync-external-store/shim/with-selector` 不在客户端基线白名单),`t` 按占用者自己的 locale 命名空间绑定,整个外来组件挂在 `QuietBoundary` 之后。官方行规则一并照搬:**该单元格只在行自身主状态空闲时归属角标**(有状态灯就不渲染座位)、归档行与 blank 行留空;座位缺席(Schedule overlay 关闭 = 官方默认,或更老的宿主没有这个座位)就什么都不渲染。
**旧宿主保留**:≤rc.1 的宿主只有投影、没有座位,自绘角标以 `node.hasActiveSchedule && !markNode` 门控保留 —— 两者在任何宿主上互斥,一行永远不会出现两个角标(冒烟断言)。

### fix 2(静默失效类):官方快捷键 ⌥⌘K / ⌥⌘O 在本插件下是死键

**机制**:rc.2 新增 `@deepseek-ai/dsh-client-shortcuts` + `ui-shortcuts` 与六条命令。`session.search` / `workspace.add` 的 `resolve` 只把请求写进官方 browser 的私有 store(`createWorkspaceShortcutControls`),**唯一消费者是该组件自己的 `useEffect`**;座位被压制 ⇒ 按键被消费(`preventDefault`)却什么也不发生(`session.new/rename/fork/archive` 走导航服务与 `shell.overlay`,不受影响)。

**修法**:同一套 ledger 读取(按 `requestSearch` 字段做版本门控,老宿主没有该字段 ⇒ 无通道也不消费)拿到官方 entry 的注入面,在本插件内**当它的消费者**:搜索键 = 打开并聚焦本插件的过滤框(本插件搜索是本地标题过滤,这是它自己的搜索面);添加键 = 跑与页头按钮同一个 `startAddFlow`;本插件自己的选择流程期间用 `setDirectoryBusy` 上报占用,第二次 ⌥⌘O 会得到官方那句「正在选择或添加工作区」而不是静默叠加;官方分叉失败的 toast 原本挂在被压制的浏览器上,这里用官方词典文案复现其通知并委托 `dismissForkError` 走官方通道。侧边栏同时按官方新版**显示当前键位**(`aria-keyshortcuts` + title 追加 `(⌥⌘K)` 这类键帽,覆盖搜索/添加/新建会话三个按钮)。

### align:跟随官方 rc.2 的四处新语义

1. **归档筛选三态**:官方视图菜单改为「隐藏已归档(`IconArchiveOffOutlineRegular`)/ 全部对话(显示已归档)(`IconQueueOutlineRegular`)/ 仅显示已归档(`IconArchiveCheckOutlineRegular`)」三条**直选**项,`selectedIds` 恒有一条选中,不再「再点一次回默认」;本插件自绘视图菜单照此对齐,**以 `viewOptions.hideArchived` 键做时代探测**:老宿主没有该键 ⇒ 保留原两态 toggle 语义(键探测降级,不猜版本)。
2. **「仅显示已归档」丢弃没有归档会话的工作区**(官方 `tree.ts groupByWorkspace` 新增 `if (archivedFilter === 'only' && members.length === 0) continue`):本插件按同一规则用 `sessionsOf()`(与行内渲染同一个可见性函数,不可能与列表打架)过滤工作区行,名称分组连同磁盘 `sub` 层一起递归判空 —— 分组成员消失后它自己也不再渲染。
3. **归档空态**:官方新增 `empty.noneArchived` / `empty.viewOthers`,空列表会点名当前筛选并给一键回退。本插件照做(官方词典优先、缺键回退本插件文案),回退直接写 `archivedFilter = 'default'`。
4. **首次使用的工作区命名**:官方删掉 `defaultWorkspace.title` 词典路径,新增 `@deepseek-ai/dsh-api-workspace-controller/default-workspace` 的 `workspaceDisplayTitle(title, t('workspace.defaultName'))` —— 标题等于常量 `default-workspace` 时**显示**本地化「默认工作区」,stored title 不动。本插件在侧栏与空态选择器两个出口做同一层显示替换(纯展示、绝不回写),词典自带该键(21 门语言,比官方只有 zh/en 更完整;官方其余 19 门靠 common 词典回退到英文)。**未替换前真机现象**:全新 DSH_HOME 里侧栏会显示裸 `default-workspace`。

### align:设计 token(圆角 / 焦点环)

rc.2 新增 `--dsw-radius-xs/sm/md/lg/xl/panel`(ui-theme base.css)与 `--dsw-focus-ring-width/color`(新 focus.css),并给官方 iconButton 加 `:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);outline-offset:-2px}`(dense 控件把环画在内侧)。本插件自绘 CSS 原为硬编码 6/8/12px 且按钮无 focus 环,现改为 token 引用并**保留原像素值作 fallback**(老宿主只拿到原样外观):行/图标按钮/输入框/右键菜单项/分段控件/应用卡片等。**菜单材质不动**:官方把 `--dsw-specific-menu` 拆出 `--dsw-menu-surface-fill` 并引入 `MenuSurface`(含 macOS 不透明 backing 门户),但 `design-platform.css` **保留**了 darwin 近不透明回退给「不用 MenuSurface 的浮层」——本插件自绘右键菜单正是该路径,不变量 14 的 token 链依旧正确,故不改(依据:官方注释「Overlays without MenuSurface's opaque backing cannot blur page content over native vibrancy reliably」)。

### 复核结论:本轮**不需要**改的面

- **slot 契约零漂移**:`sidebar.workspaces` 仍 single / 官方 priority 0;两个 `directoryFlow` 洞与空态洞的声明、占用者、owner props 未变;`sidebar.workspaces.session.menu.item` 的 inject 新增 `shortcuts`(加法,本插件自绘菜单不注册该座位);`RowToastProps` 新增 store(官方自用)。新座位 `sidebar.session.row.leading/hover` 只由本插件的 fix 1 以「读占用者」方式使用,**绝不在自己的 registration 里声明 children**(不变量 2)。
- **设置面**(行 Config volatile / `configForms` 软探测)、**locale 契约**、`dsh.client.inject` 数组:rc.2 无变化,本插件照旧双时代探测。
- **语法高亮统一 / 单文件改动与纯增删差异更紧凑 / 「代码工作工具」统一控制轨迹-差异-新任务模式、独立模式选择开关移除**:分别落在 ui-primitives(code-block)、ui-chat/ui-tool、ui-agent-preset;本插件不渲染代码块、差异或模式选择,**不适用**。
- **open issue / PR**:0 个(`gh issue list --state all` / `gh pr list --state all` 全为 closed/merged),无待办。

### 验证(隔离 DSH_HOME + 独立端口 + Playwright,全部实测)

隔离环境:`DSH_HOME=/Users/kanna/sandbox/_verify-bw/home`(`dsh-better-workspace` 以本地 tarball 装进 profile、`dsh.profile.bundles` 挂载)+ 端口 19411 + 本机 Chrome(playwright `channel: 'chrome'`,缓存里的 chromium 与 playwright 1.61.1 期望版本不一致)。**未触碰用户 `~/.dsh/profiles/*` 与 19387 GUI**。22 项断言全过:

- **默认工作区**:全新 home 首启后侧栏行显示「默认工作区」(非裸 `default-workspace`),空态选择器同字。
- **⌥⌘K**:按下后 `.bw-input` 出现且 `document.activeElement` 即该输入框 ⇒ 官方 `session.search` 请求被本插件消费(不是死键)。web 端官方默认键位是 `primary+alt`,即 ⌥⌘K,不是 ⌘K。
- **视图菜单**:恰好三条归档项,文案 = 隐藏已归档 / 全部对话(显示已归档)/ 仅显示已归档,无旧的裸「显示已归档」项。
- **仅显示已归档**:工作区行数归零、空态出现「暂无已归档会话」+「查看其他会话」,点回退回到默认视图并恢复工作区行。
- **⌥⌘O**:browse 后端下弹出本插件的「应用内添加工作区」提示 ⇒ 官方 `workspace.add` 请求同样被消费。
- **键位显示**:搜索/添加/新建会话按钮的 title 与 aria-label 带当前键位(`搜索工作区或会话 (⌥⌘K)`、`添加工作区 (⌥⌘O)`、`新会话 (⌥⌘N)`),`aria-keyshortcuts` 已发布。
- **空态选择器**:rc.2 下仍是侧栏同源的树(含默认工作区行 + 添加工作区入口)。
- **Schedule 座位**(在隔离 profile 临时把 `time-context` / `schedule` / `ui-schedule` 三行 `disabled: false`):非 blank 且空闲的会话行上,诊断属性确认本插件**读到了占用者并挂载了官方 `SessionScheduleMark`**(无任务时它按官方语义返回 null,故不绘制;blank 行则完全不给座位),console 无任何插件报错。
- console **零插件自身报错**,无 `register skipped` / `SlotOwnershipError`。

⚠️ **本轮未覆盖**(留给桌面端集成轮或下一轮):① 有**活动定时任务**时角标实际绘制(隔离实例无法在不调用模型的前提下创建定时任务);② native 后端下 ⌥⌘O 的 OS 选择器真机点击;③ 桌面端 Electron renderer 路径(自绘菜单材质、hotkey 的 desktop:macos 默认键 ⌘K/⌘O 分支、座位渲染)。

## v0.22.0 — 2026-09-24

**类型**:feat(新会话页的工作区选择器换成侧栏同源的树)+ fix(自定义外观弹窗在会话运行时闪回默认)+ 文档/冒烟同步

### feat:对话空态的工作区选择器 = 侧栏那棵树

**问题**:新会话页「工作区」按钮的弹层是官方的一层平铺标题列表——连磁盘目录嵌套都没有,与左侧已经树化的侧栏完全对不上。

**修法**:本插件以 `priority: -1` 注册同一个 single 座位 `conversation.hero.workspace`(官方 picker 优先级 0,lowest renders),弹层改为复用侧栏的 `buildTree` + `compressTree` + 同一个 viewStore(`groupBy` / `workspaceGroupMode` / `compactChains`),所以**侧栏任何视图选项改动这边立刻同步**;工作区行带缩进与文件夹字形、当前工作区带勾选、分组行可开合(选择器内本地记忆,默认全展开),底部「添加工作区」保留。侧栏切到「单列表 / 按工作区」时,选择器退化为一层完整标题(选择器必须能选到每个工作区)。

**官方占用者照旧(关键)**:该座位**不声明任何 children** —— 子洞声明独占,官方 entry 即便被 shadow 也仍持有 `conversation.hero.workspace.directoryFlow` 的声明,而 `renderSlot` 授权只属于声明者。所以「添加工作区」改为从 slot ledger 直接读出**官方占用者的组件 + 它自己的注入面**(`slots.entries(HERO_FLOW_HOLE)[0].component` / `.inject()`),由本插件补上 owner 对话(`open` / `busy` / `onPicked` / `onCancel` / `onError`)后渲染:native 宿主弹官方 OS 选择器,browse 宿主弹官方应用内浏览器,**一行拾取交互都没有复制**。ledger 读不到时只是少一个「添加工作区」项(`try/catch`),选择器不退化。

**菜单行自绘**:官方 `MenuItemButton` 的 `.itemIcon` 是**固定 14px**,缩进塞进去会被裁掉(真机首版实测:工作区行图标缺角),因此行内布局自己画(缩进槽 / chevron 或文件夹字形 / 标题 / 勾选);列表卡片、滚动、外部点击、方向键走查、焦点恢复仍由官方 `Menu` 承担 —— 它的键盘走查只认 `button[role="menuitem"]` 与 `button:not(:disabled)`,自绘行正好就是这个选择器。宿主没有 primitives `Menu` 时不注册该座位,官方 picker 继续工作。

### fix:自定义外观弹窗在会话运行时「闪回默认」

**机制**:`CustomizeDialog` 的 seed effect 依赖 `[open, initial]`,而 owner 每次渲染都重建 `initial` 对象;运行中的会话让浏览器每个快照 tick 都重渲染 ⇒ effect 反复用**已保存值**覆盖正在编辑的 draft。用户实测:「点开自定义选颜色,几秒后自己弹回默认,自定义手速被迫很快」。

**修法**:seed 改由**行身份**驱动 —— owner 传 `seedKey`(`customize.entryKey`),effect 依赖 `[open, seedKey]`,`initial` 经 ref 读最新值。只有打开对话框或切换目标行才 seed;运行中的会话再怎么 tick 也不动 draft。冒烟新增防回归断言。

### 词典

新增 2 个键(21 门语言全覆盖):`heroPicker.error.title`(无法添加工作区)、`heroPicker.retry`(重试)—— 添加失败时的可重试错误弹窗,与官方 picker 同语义(错误来自 `createWorkspace`,「重试」重新打开官方目录流,洞空了则禁用)。

### 验证(隔离实例 + Playwright,全部实测)

- 隔离 DSH_HOME(复用 `dsh-shot-home` 的 profile 结构 + 自造 `storages/workspace.json` 与 10 个真实目录)+ 独立端口 3099 + 无头 Chromium(playwright 1.61.1,dsh 仓库 pnpm store 里那份;`~/Library/Caches/ms-playwright/chromium-1187`)。
- **树结构**:「磁盘 + 名称」模式下弹层 = `工作 > 平行帮 > Web/Back`、`工作 > Fis管理后台 > Back/Web`、根层 `用户目录 / 测试 / 双点破解 / DSH / proj` + 磁盘嵌套 `sub`(缩进 14px),缩进序列 0/14/28px 与侧栏逐行一致;当前工作区带勾选。
- **选项同步**:在**侧栏**视图菜单点「仅名称」→ 弹层立即变化(磁盘嵌套层消失,`sub` 缩进 14px → 0px),无需刷新、无需重开。
- **交互**:点工作区行 → 空态页按钮文字 `工作/Fis管理后台/Back` → `工作/平行帮/Web`(即 owner 的 `onPick` + `selectWorkspace` 生效);点分组行 → 13 行折叠为 7 行;再点展开复原。
- **添加工作区(browse 后端)**:`SSH_CONNECTION=<非空>` 启动隔离实例让 `directory-picker-auto` 判定 browse(`--host 0.0.0.0` 被 dsh 0.1.7 CLI 以安全理由拒绝,SSH 标记是等价且不暴露网络的复现手段)→ 点「添加工作区」→ 官方「选择工作区目录」分栏式应用内浏览器正常弹出(说明 occupant 组件 + 其注入面 + owner 对话三者都对)。
- console **零插件自身报错**,也没有 `register skipped for conversation.hero.workspace`。

⚠️ **未覆盖**:native 后端下点「添加工作区」的**真机点击**(会弹 macOS 系统选择器,隔离验证机上不便自动关闭)。渲染路径与 browse 完全同一条(同一个 ledger 读取 + 同一套 owner 对话),差别只在 occupant 内部那次 `pick()` 的调用时机。

## v0.21.1 — 2026-09-23

**类型**:fix(适配 dsh 0.1.7-rc.1 的复核轮:两个静默失效类加固 + 一个 console 噪音修复 + 图标集补齐 + 声明 dsh peer;契约面复核零漂移)

### fix 1(加固,静默全失效类):host 半的 schemastery 改成惰性导入

**机制(已实证)**:`src/index.js` 顶层 `import Schema from '@deepseek-ai/schemastery'`,而 schemastery 是 **peer**——普通 Node 从本包位置**解析不到**它(实测 `createRequire(<插件目录>).resolve('@deepseek-ai/schemastery')` → `MODULE_NOT_FOUND`),只靠宿主自己的解析(profile shared fallback)供上来。一旦那次解析失败,ESM 导入即失败,dsh Loader 把插件行的导入失败当**非致命跳过**(`vendor/loader/src/config/entry.ts` 的 `_init()`:`catch { this.ctx.logger.error(error); return }`,fiber 永不建立)→ 没有 host 半 → `ClientModuleRegistry` 扫不到 `dsh.client` → **client 半不进启动图 → 官方 occupant 静默接管座位,而宿主日志全绿**。与 issue #9 同一失败类(全绿日志 + 永久失效),触发点在 host 半而不是 exports。

**证据**:① 用两个"除这一行外完全相同"的夹具插件实证该失败类——同一个 probe profile 启动后,静态导入版的 `apply()` **从不执行**,`await import` + try/catch 版照常执行(只是 `mod=null`);② 在本机 rc.1 上,发布版 `dsh-better-workspace@0.21.0`(仍是静态导入)装在**干净隔离 DSH_HOME** 里时**能正常加载**(`.bw-root` 在、`__DSH_BOOT__.entries` 含本包)——说明这条 fallback 在常规安装里是可用的,本次是**加固**,不是已观测到的失败。

**修法**:`src/index.js` 去掉静态导入,改 `await import('@deepseek-ai/schemastery')` + try/catch:`Schema` 拿不到时 `Config` 导出 `undefined`(cordis `resolveConfig` 对 `!runtime.Config` 直接放行配置),插件**照常挂载**、浏览器功能完整,只有「行 Config 设置面」缺席。真机复核(rc.1 隔离实例):`.bw-root` 与层级树照常渲染、client 半在启动图里、console 插件自身告警 0;有 schemastery 时行为不变(Config 校验 + volatile 探测照旧,冒烟与真机双覆盖)。

### fix 2:settingsScope 软探测在 0.1.7 上每次启动都写一条堆栈

0.1.7 删除了 settings 服务,而**读一个从未注入的服务属性**会在 cordis Context 代理上抛 `cannot get property "settingsScope" without inject`;旧写法 `ctx.settingsScope && …` 虽然被 try/catch 兜住(行为一直是正确的本地降级),但**每次启动**都往 console 打一条插件自报错误的堆栈 —— 噪音掩盖真问题,也让这次审计第一眼以为该座位坏了。改走时代安全的 `ctx.get('settingsScope')`:服务存在即返回,不存在只是 `undefined`,属性永不被读。真机复核:rc.1 上插件自身 console 告警归零(仅剩会话恢复的本环境 symlink 产物)。

### fix 3:图标集补 rc.1 新增的两个字形

dsh 0.1.7-rc.1 相对 alpha.1 只新增 `IconUsersOutlineRegular` / `IconUsersOutlineMedium`(用于 agent-team / tool details 面),按不变量 12「新增字形一律先提交进候选清单」补入 `ICON_CHOICES`。真机确认这两个名字出现在外观对话框图标网格里(89 格,**无空格单元**);旧宿主由 `ICON_PICKER_CHOICES` 运行时过滤掉,不会变成空图标位(单测锁定);历史拼写 `IconUsersOutline16` 经代际回退落到 `IconUsersOutlineRegular`(真机:旧快照里存该拼写时,网格高亮到 Regular 那一格)。

### fix 4:声明 `@deepseek-ai/dsh` peer(rc.1 唯一被强制执行的兼容机制)

rc.1 的 `packages/boot/app-boot/src/plugin-compatibility.ts` **只**读取 `peerDependencies` 里 `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` 的 range(`semver.satisfies(..., { includePrerelease: true })`),不匹配就在安装前拒绝、启动时把整行置 `disabled`;`engines.dsh` 没有任何读取方。本插件此前虽有 `@deepseek-ai/dsh-settings`(满足门禁),但没有 umbrella 的 `@deepseek-ai/dsh`,兼容性语义不完整。现补 `"@deepseek-ai/dsh": ">=0.1.0"`:下界与 `engines.dsh` 同口径、**不设上界**——本插件跨版本靠运行时探测自愈,加 `<0.2.0` 之类的上界只会在下一次 dsh 升级时先行把它停用,而那时并没有任何真实破坏被观察到(`dsh-any-background@0.3.0` 被 rc.1 拦下并被迫授予机器级例外,就是这个失败模式的现实样本)。**两个 dsh peer 都标 `peerDependenciesMeta.optional`**:门禁不读 meta,但包管理器(`autoInstallPeers` 默认开启)会去 registry 解析 range,而 `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-settings` 在 npm 上**已发布的版本全是 prerelease**、普通 range 按 semver 排除 prerelease ⇒ 不标 optional 会让这类安装整体失败(`ERR_PNPM_NO_MATCHING_VERSION`)。冒烟新增断言锁死这两点。

### rc.1 契约面复核结论(逐条,以 `/Users/kanna/project/deepseek-harness` @ `dsh-v0.1.7-rc.1` 为准)

- `ui-workspace` 自 alpha.1 起**只有 8 行 zh 词典改动**(`子代理 → 子智能体`,commit `995caa05ed`)+ package.json 版本号;**`contract/slots.ts`、`Rows.tsx`、`session-actions/*` 逐字节未变**。菜单文案键(`rename` / `menu.fork` / `menu.archiveSession` / `menu.unarchiveSession` / `menu.pinSession` / `menu.unpinSession` / `archive.confirm.*` / `toast.pinFailed`)全部仍在 ⇒ `officialT` 键探测继续成立;官方行的图标也从 `…16/…14` 换成了 `…Regular`,本插件的代际回退正好接住。
- `sidebar.workspaces`(single/root,官方 occupant 优先级 0,本插件 -1)、`sidebar.workspaces.directoryFlow` / `conversation.hero.workspace.directoryFlow`(single)声明与 owner 契约未变,标准钩子仍是 `useResource/useWorkspaces/usePanelInfo/useSessions/useSessionStatus/useSessionRetainInfo`;本插件「两个 directoryFlow 洞都不占用」的形态继续成立。
- `useSessionStatus`(`SessionStatus = { running, pendingInteraction, completionUnread }`,**无 runningSubagentCount**)未变:子代理计数仍来自 SessionSummary 血缘,状态优先级 official = pending > running > subagents > completed;本插件 `sessionStateOf` 与之一致(真机三层树 + 子代理计数正常)。
- `WorkspaceSnapshot.pinnedSessionIds` / `archivedSessionIds` 字段仍在(`packages/api/workspace-controller/src/client/model.ts:33-42`)。
- `plugins.bundle.config` 仍是 keyed/root、按**包名**、`view: 'page'`;rc.1 上真机打开「设置 → 插件」:`更好的工作区` 卡片渲染完整(15 个分段按钮 + 2 个滑杆 + 全部开关文案),`locale/zh.json` 的标题/描述经 `package-meta.ts` 正确显示;跨端同步区按时代**隐藏**。
- **设置写入链路真机实测**:卡片里把「单链分组折叠显示」关掉 → 隔离 profile 的 `cordis.patch.yml` 落盘 `- id: better-workspace / config: { compactChains: false }`,确认 `configForms` 消费面在 rc.1 有效(不只是能读)。
- `exports["." "./client" "./locale/*.json" "./package.json"]` 四行齐全,issue #9 的断言仍在(冒烟测试强制)。
- 0.1.7 的侧栏**没有**新增终端 / 网页 / 子智能体行:官方会话行仍是 `SessionNode` 一种;子智能体行不进列表(本插件同样按 origin 过滤),其「运行中」以 `runningSubagentCount` 表达。

### 审计了但**故意不改**(留据)

- 官方 0.1.7 把会话菜单/行按钮做成了官方槽 `sidebar.workspaces.session.menu.item` / `.row.action`(list 槽,带 `useMenuOpenState`)。本插件仍是**自绘菜单**:不变量 11 要求插件条目排在官方条目分隔线之后、且菜单必须承载本插件动作(移动到分组 / 移出分组 / 自定义外观),官方官方行渲染器不提供这些;按仓库「禁止顺手重构」纪律,本轮不改。**建议(下版议题)**:本插件既已自绘行,可把 pin/rename/fork/archive 四项改为注册进这两个官方 list 槽,由官方条目自己渲染 —— 但那是行为重构,需要用户确认。
- 官方 zh 词典把 subagent 统一为「子智能体」(docs/i18n/terminology.md 术语表),本插件 `status.subagents` 仍是「{n} 个子任务运行中」;改它要动 21 门词典且纯文案,本轮不动,记一笔。
- 官方 0.1.7 的行内 Toast(归档撤销 / 置顶失败提示)未镜像(见 v0.20.0 已知限制),本轮不改。

### 验证与证据

- `npm test`:42 项全绿(新增 2 项守卫:`IconUsersOutlineRegular/Medium` 候选+过滤+代际回退、host 半惰性导入不得回退;1 项旧断言跟上 fix 2)。
- 隔离真机(`DSH_HOME=/tmp/dsh-adapt-bw/home`,profile `probe`,端口 3112,headless Chrome over CDP 9455/9456/9457):
  - 启动无插件加载错误;侧栏 `.bw-root` 在,**磁盘层嵌套**(`工作/前端` → `工作/前端/子模块`,padding 6px → 18px)+ 名称分组两态同屏正确;
  - console **无** `register skipped for sidebar.workspaces`、无 slot entry crash,插件自身告警为 0;
  - `plugins.bundle.config` 卡片渲染 + 写入落盘(上文);
  - 图标网格 89 格、0 空格、含两个新字形;
  - **旧快照容错**:写入只含 `expanded/prefs/workspaceTitleSlash/styling` 的老 localStorage 快照(含已不存在的 `IconUsersOutline16` 图标值)后刷新 → 树按老语义(名称层开启)正常渲染、无错误弹窗、图标网格正常、旧值高亮到 `IconUsersOutlineRegular`。
- **未覆盖(明确说明)**:① 桌面客户端(Electron renderer)端到端 —— 本机 `dsh-app` 实例属于用户日常环境,本轮按红线未启动/未改用户 profile,`exports["./package.json"]` 的桌面路径只做了静态断言与代码复核;② 旧宿主(0.1.0…0.1.6)运行时复跑 —— 无旧运行时可用,只做了「探测 + 降级」的代码与单测复核(新增写入路径均带 `typeof` 门控,`ctx.get` 为 cordis 全代 API);③ 官方 LAN/browse 后端的点击行为 —— 本轮未改该路径,未复跑 v0.16.0 那套流程。
- 收尾:按端口 kill 掉隔离实例并删除 `/tmp/dsh-adapt-bw`。

## v0.21.0 — 2026-09-23

**类型**:feat + fix(一次收掉全部四个 open issue:#9 双修复 + #6/#7/#8 三特性)

- **fix #9-1(阻断,桌面端)**:exports 缺 "./package.json" 导致 client 半在桌面渲染进程永不进启动图——宿主模块发现(ctx.loader.internal 不可用时)回退 require.resolve(<pkg>/package.json),遵守 exports map,缺行抛 ERR_PACKAGE_PATH_NOT_EXPORTED 被静默吞掉,包被永久缓存为非 client 包。补上 exports 行;冒烟测试加断言锁住。感谢 @EnderMas 教科书级定位。
- **fix #9-2**:自定义外观弹窗的 onChange 把 patch.icon 覆盖回旧值(icon: prev.icon || 'solid'),图标选择永远无效。改为 patch.icon 优先(patch.icon || prev.icon || 'solid')。
- **feat #6:「未分组」可折叠**——折叠行与工作区分组同款(chevron + 实时计数),状态存视图 store(ungroupedOpen,默认展开,老快照缺键容错);搜索时强制展开。
- **feat #7:工作区分组三态**——磁盘目录(默认)/ 磁盘 + 名称 / 仅名称。「仅名称」完全不理会磁盘嵌套(buildTree 用空父 Map),只按标题里的 / 分组;视图菜单新增「工作区分组」区与设置卡分段控件**双入口写同一个 store 键**;store 新键 workspaceGroupMode,旧 workspaceTitleSlash 布尔自动迁移(显式值照旧、0.13 前快照保持分组),迁移函数 workspaceGroupModeOf 有测试;旧布尔随写随带,插件降级也不乱树。官方 flat 视图下三态菜单项禁用。
- **feat #8:展开时限量显示会话(可选)**——prefs.sessionLimit(全部(默认)/5/10/25),开启后展开的工作区先只显示前 N 条,其余收进「展开 {n} 个会话」一行(复用遗留的 sessions.expand 词典键),点击后本挂载内全量;置顶/空白/运行中/子代理行不占额度(官方 collapsedSessionRows 语义);搜索与官方 flat 视图永不限量。
- **词典**:9 键新增、2 键退役,21 门补齐;冒烟 39 → 40(v0.21.0 守卫:#9 两修复、#6 折叠、#7 三态双入口与迁移、#8 额度语义;buildTree 模式化后三态各补功能断言)。

## v0.20.0 — 2026-09-23

**类型**:feat(适配 dsh v0.1.7 侧边栏官方更新:置顶 / 归档筛选 / 图标集换代,保持旧版本完全兼容)

- **修复:头部与菜单图标全部不可见**(用户报告的第一张图)。dsh 0.1.7 把 ui-primitives 图标集整体改名(像素尺寸后缀 …16/…14/…20 → 笔画粗细后缀 …Regular/…Medium),头部/栏轨/菜单直接调 icon('IconSearchOutline16') 一类旧名查不到就渲染 null → 空按钮。修法:resolveIconName 增加**代际回退**——精确名 → ICON_ALIASES → 剥掉尾部数字尝试 …Regular / …Medium;icon() 一律先过 resolveIconName。ICON_CHOICES 补入 0.1.7 新字形(pin / sliders / archive-check / unarchive / workspace-tree / flat-list / chevrons-up-down 等 19 个,旧宿主由 ICON_PICKER_CHOICES 自动过滤)。
- **官方 0.1.7 会话动作面镜像**(此前插件菜单缺官方新增的置顶,行上也看不到官方的置顶/归档按钮):
  - 右键菜单按官方 Rows.tsx 顺序对齐:置顶/取消置顶 → 重命名 → 分叉 → 归档/取消归档(归档行变取消归档,归档行无置顶);文案经 officialT(官方 workspace 词典)自动跟随上游措辞,缺键回退本插件词典;每个动词按 uiWorkspace 服务方法存在性门控,旧宿主只显示它支持的动作。
  - 运行中会话归档被宿主拒绝(WorkspaceArchiveError / workspace/session-active)时,弹官方文案的「停止并归档」确认框,确认走 archiveSession 传 stopActivity: true;置顶/取消置顶失败按官方文案报错。
  - 置顶语义对齐官方:置顶(非归档)会话在分组内前置(PinnedIndicator 角标,PinFill),置顶行与普通行不互相拖越(纯排序场景);归档行灰显、不可打开(点击给官方解释文案)、不参与拖拽。
  - 会话行悬停操作条:官方样式 ⋯ 按钮 + 置顶 / 归档快捷按钮(与官方行内一致,悬停替换时间格,点击不冒泡)。
- **设置卡两个新开关**(默认均开,四键 × 21 门词典补齐):
  - **会话右键菜单**:开 = 右键点击会话行打开操作菜单(原行为);关 = 右键不再弹菜单,改为行尾悬停显示官方样式 ⋯ 按钮、点击打开同一菜单(= 官方触发方式)。
  - **会话行悬停按钮**:开 = 跟随官方显示置顶/归档快捷按钮;关 = 这些动作只保留在菜单里。
- **视图选项新增「筛选会话」区**(官方 ArchivedFilter 镜像):显示已归档 / 仅显示已归档,再次点选回到默认隐藏;存进视图 store(archivedFilter,老快照缺键读作 default)。区条目与文案直接读官方词典——旧宿主官方词典无这些键,整个区自动隐藏(与该宿主原生菜单一致),即“官方有什么这边就有什么,官方没有的不凭空造”。会话树按官方 sessionVisible 语义过滤,搜索同滤。
- **dsh 0.1.7 状态钩子迁移**:0.1.7 把标准钩子 useSessionPendingInteraction 换成了统一的 useSessionStatus(running / pendingInteraction / completionUnread)。优先读新钩子,旧钩子保留为 pre-0.1.7 来源,summary 字段兜底——状态灯在两代宿主上都保持官方语义(警告琥珀 > 运行蓝 > 子代理 > 完成绿)。
- **冒烟测试**:38 → 39(新增 v0.20.0 官方镜像守卫:状态钩子双时代、pin/unarchive 注入探测、stopActivity 透传、归档筛选语义、置顶分区、两个设置门、官方词典键探测、图标代际回退);两条旧断言跟上新代码形态(store init 增键、菜单改 official() 包装)。

**已知限制**:置顶行暂不支持在置顶块内互相拖拽排序(官方支持,置顶行当前不可拖);官方 0.1.7 的行内 Toast(归档撤销等)未镜像——归档/置顶失败走插件错误弹窗。留待下版。

## v0.19.0 — 2026-09-22

**类型**:feat(适配 dsh v0.1.7-alpha.1 设置体系,保持旧版本完全兼容)

- **设置面双时代**(dsh 0.1.7 删除 settings.register/SettingsScope,设置 = 插件行 Config + profile patch 存储):
  - host 半静态导出 `Config`(compactChains/statusPulse/styling/appearance 四字段,volatile 探测;行 id `better-workspace` 与旧命名空间同串,旧 settings.yaml 一次性导入直接落位);旧宿主的 settings.register 注册路径原样保留(时代探测门控)。
  - client 半 inject 数组去掉硬声明的 `settingsScope`(0.1.7 上硬注入会让 fiber 永远 PENDING,树与卡片全死)——旧式软探测保留,新增 `ctx.inject(['configForms'], …)` 取 `configForms.get('better-workspace')`(与旧 scope 同契约,偏好写入落到本 profile 的 patch)。
- **跨端手动同步区按时代渲染**:0.1.7 起设置按 profile 存储,共享的 settings.yaml 之家不复存在,同步按钮区在 configForms 时代隐藏(偏好仍双写持久化到本 profile;旧宿主上同步功能不变)。
- **插件管理页展示资产**:新增 icon.svg + locale/{en,zh}.json 多语言标题/描述(旧宿主忽略)。
- 仓库新增 devDependencies(schemastery),冒烟测试前需 `npm install`;38 项全绿(更新客户端注入断言)。
- sidebar.workspaces 槽位契约、directoryFlow 官方占用、useWorkspaces/useSessions 注入面在 0.1.7 上复核无漂移。

## v0.18.0 — 2026-09-19

**类型**:feat / fix(把「拖出分组」做成真的:跨组落点改写名称前缀、工作区行成为组外落点、右键补「移出分组」;用户实测反馈)

### 根因:会话拖出分组"有落点提示,松手却没反应"

用户实测:把会话从 `测试1` 分组里往外拖,拖动过程中**落点提示照常出现**,松手后会话**仍在 `测试1` 下**。

两个原因叠在一起:

- **可见顺序由名称分组决定,拖拽却只重排扁平序**。会话的层级是标题里 `/` 前缀的投影,旧实现里跨组 drop 只调 `insertSessionBefore` —— 扁平序确实变了,但渲染不按扁平序画、标题也没动,于是屏幕上"什么都没发生"。
- **工作区行根本不接受会话拖拽**。「拖到组外」在树上没有落点:除会话行 / 会话分组行 / 新分组按钮之外,工作区行只认工作区拖拽。

### 修复

1. **跨组拖到会话行 = 真的移动**:`titleMovedToGroup(source.title, target.title)` 把源会话的叶子拼到目标行所在分组(目标在根层 → 去掉前缀),先改名、再按锚点排序;同组内仍是纯排序(名称层关闭时所有分组都是 `''`,等价于纯排序,语义不变)。
2. **工作区行 = 移出分组的落点**:会话拖到**它自己的工作区行**即离开分组(去前缀 + 追加到根层末尾);`drag.kind==='session'` 时该行高亮 `bw-drop-into`。已在根层的会话拖上去**不高亮、不接管**(没有可离开的组,不撒谎);别人的工作区行同样不接管(跨工作区移动仍被守卫拒绝)。
3. **组外任意处都是出口**:工作区行、根层的会话行、以及整棵树的空白区域(容器级 handler)都接住会话拖拽 —— 拖到任何不属于分组的地方松手,结果都是"离开分组";拖拽期间树底部有一条淡虚线提示这个出口(行级 handler 先 `stopPropagation`,所以只有没被行接住的 drop 才会走到容器层)。
4. **右键菜单补「移出分组」**(21 门语言全量):只在**带分组前缀的会话行**上出现(名称层关闭、或行本来就在根层时都不出现),排在分隔线之后的插件条目区。

### 验证(隔离 DSH_HOME + headless Chrome over CDP,合成拖拽分帧派发)

- 用标题记忆把非 blank 会话渲染成 `测试1/组内会话` → 树里出现会话分组行(深度 3)。
- 菜单:该行右键出现「移出分组」;根层行不出现(菜单仍只有「移动到分组…」)。
- 手势:`dragstart` → `dragover` 工作区行(class 变 `bw-drop-into bw-drop-into-strong`)→ `drop` → **分组行消失、会话回到根层(padding 44px → 32px)并追加到根层末尾**;根层会话拖到工作区行不接管(工作区行 class 保持 `bw-row`)。
- 空白落点:同一个会话拖到 `.bw-root`(树的空白处)时容器挂上 `bw-root-drop-out`(底部一条淡虚线),松手后同样**分组行消失、会话回到根层**;根层会话拖到空白处不接管(容器 class 保持 `bw-root`)。
- 合成拖拽必须**分帧派发**(每次事件之间让出一个 turn):同一 tick 连发 dragstart/dragover/drop 时 React 还没提交 `drag` 状态,onDragOver 读到的仍是 null —— 这是探针的坑,不是实现的坑。

### 测试

- 新增 `session drag out of a group` 冒烟用例:文本契约(落点、菜单、提交链)+ `titleMovedToGroup` 纯函数(锚点分组、锚点在根层时移出、根层行可移入、空锚点保持叶子)。
- 既有 `renameByUser` 调用点计数 5 → 8(新增三处都是用户动作:跨组 drop、工作区行 drop、菜单项)。

## v0.17.2 — 2026-09-19

**类型**:fix / feat(新建分组:顶层独立分组入口、容器树跟随视图模式、压缩链导致的空白行;用户实测反馈)

### 1. 工作区分组层只列「分组」,并补一个顶层独立入口

用户实测指出两点,都改了:

- **只看到分组本身**。工作区标题是「分组/名字」(A/B、A/C、D、E/F),其中 B、C、D、F 是**工作区**(叶子),不是容器 —— 把它们列出来等于邀请用户建一个以叶子命名的分组。现在候选**只有 A 和 E**。
- **能建与 A、E 同级的独立分组**。原来只有「顶层」一个可展开又可选的节点,读起来像"在顶层**里面**挑个位置",没法表达"给我一个和 A、E 平级的"。现在改成列表**最下面**一行独立的「新建顶层分组」(加号图标 + 分隔线),不属于上面任何一个容器。

### 2. 容器树跟随「分组方式」设置

用户要求:"根据这里的设置来决定平铺还是树状"。构造容器树时原来**直接遍历了扁平的工作区列表**,磁盘嵌套与名称分组全丢 —— 侧栏把子项目嵌在父目录下,对话框里却是兄弟。

现在按 `groupBy` 分支:`按工作区树`走**同一棵**树;一层模式(`按工作区` / `单列表`)回退平铺(侧栏此时本来就不画层级,承诺它没显示的嵌套是撒谎)。

### 3. 两个实测中发现的真 bug

- **单链压缩行的标签是空的**。`compressTree` 把单子级链合并成 `kind:'ws'` 行,`materializeChain` 对**单工作区链**产出的对象带 `segs` 却**没有 `name`** —— 渲染读 `.name` 得到空串。实测:`E/F` 是单链,侧栏正常、对话框里那行**完全空白**。新增 `folderLabelOf`(name → segs.join('/') → path)兜底。
- **合并行让工作区消失**。那一行同时代表"分组 E"和"工作区 F",而选容器时两者必须分开(一个不可选、一个可选,合并行做不到)。**对话框改用未压缩的 `buildTree` 结果**(`rawTree`),压缩只是侧栏的显示优化。

### 验证(隔离实例,标题 A/B、A/C、D、E/F + headless Chrome)

```
会话分组层(选工作区)        工作区分组层(选分组)
A ▸                        A
  B                        E
  C                        新建顶层分组
E ▸
  F
D
```

另测得「按工作区」模式下同一对话框三行全部平铺(缩进 6px,无嵌套),确认跟随设置生效。测试 **37 项全绿**。

## v0.17.1 — 2026-09-19

**类型**:fix(新建分组的容器树没跟着「分组方式」走,且丢了磁盘层级;用户实测反馈)

### 问题

v0.17.0 的「新建分组」对话框里,工作区是**平铺**的 —— 明明侧栏「按工作区树」把 `子项目` 嵌在 `演示父目录` 下面,对话框里两者却是兄弟。根因:构造容器树时**直接遍历了扁平的工作区列表**(registry 序),而没用已经建好的那棵树(`buildTree` 产物),磁盘嵌套与名称分组全部丢失。

### 修法

容器树**镜像侧栏当前的视图模式**(用户要求:按这里的设置来决定平铺还是树状):

- `按工作区树`(默认)→ 走**同一棵** `buildTree` 树:名称分组作为**只能展开的容器**(会话分组必须落在某个工作区上,名称分组没有 workspaceId 可挂),`工作区`节点在本层可选,其子节点 = 该工作区的**会话分组** + **磁盘嵌套的子工作区**(递归);
- `按工作区` / `单列表`(一层模式)→ 回退**平铺**工作区列表 —— 侧栏此时本来就不画层级,承诺一个它没显示的嵌套是撒谎。

工作区层同理:`按工作区树`下提供完整名称分组树,一层模式下只留「顶层」这一个目标。

### 验证(隔离实例,真实父子目录 + headless Chrome)

侧栏树 `演示父目录 / 子项目` 与对话框**逐行比对缩进**:

| 分组方式 | 对话框行缩进 |
|---|---|
| 按工作区树 | `演示父目录` 6px → **`子项目` 20px(嵌套)** → `better-workspace` 6px |
| 按工作区 | 三行**全部 6px(平铺)** |

测试 **37 项全绿**(相关断言已随形态更新)。

## v0.17.0 — 2026-09-19

**类型**:feat(真正的「新建分组」——允许空分组、树状选择父级、图标按钮;右键菜单整理)

### 用户可见变化

1. **区头「新建分组」改成小图标按钮**(与同排的搜索 / 添加同款 `bw-icon-btn`,`IconFolderOpen16`),文案移进悬停提示,并且**随开关变化**:两层都开 = 「新建会话或工作区分组」;只开工作区 = 「新建工作区分组」;只开会话(默认)= 「新建会话分组」。
2. **点击后是真正的「新建分组」**,不再是「移动到分组」的 picker 形态。
3. **允许空分组**(恢复 v0.12.0 退役的能力):新建一个没有任何成员的分组**立刻出现在树里**,可以往里拖东西。空分组右键有「删除分组」;**非空分组不提供该项** —— 它的分组身份来自成员标题,删掉声明在屏幕上什么都不会变。
4. **对话框里用树状图选父级**(可展开),不再是扁平下拉:直接选「建在哪个工作区下」或「哪层已有分组下」。顶部**两态单选**(会话分组 / 工作区分组);只有一层可用时不渲染开关,默认层按开关决定(工作区命名分组关闭时默认会话分组)。
5. **右键菜单整理**:「移动到分组…」移到分隔线**之后**,与「自定义外观」同组(它是本插件的能力,不是官方条目)。

### 根因(为什么以前做不出「新建分组」)

分组一直是**成员标题里 "/" 的投影** —— 没有成员的分组无法被表示,所以「新建分组」无物可写,按钮只能退化成「移动到分组」。要让空分组存在,必须补上**声明**这条写路径。

### 附带修复

- **「移动到分组…」一直没有图标**:它引用 `IconFolderOutline16`,而这个字形在宿主图标集里**不存在**(早期退役),`icon()` 探测静默失败 → 渲染成无图标行。改用 `IconFolderOpenOutline16`。

### 实现要点

- 视图 store 新增 `folders` 箱:`folders.ws` 按**磁盘层级 idPrefix** 分箱(`''` 顶层、`<wsId>` 下一层、`<a>//<b>` 更深),`folders.sess` 按 `workspaceId` 分箱,值是路径列表。与折叠状态同类:**每端本地,不进跨端同步**。
- 树构建时在每层 `ensure` **之前**喂入声明 —— 声明与成员共用同一套节点,所以「先建空组再拖进去」与「直接按名字建组」得到同一个东西(`ensure` 幂等)。
- 会话侧:工作区没有会话时不再直接 `return []`,有声明分组就照常渲染。
- `declaredPathOf` 统一规范化声明路径(按 `/` 切、逐段 trim、丢空段):`"  "` 与 `"a//b"` 都不会造出无名层级。
- `removeFolder` 连带删除**子路径**(删 `a` 会带走 `a/b`),否则父级会被留下的子声明重新隐式创建。
- hydration 是整值替换(不合并 init),因此所有读取都带 `EMPTY_FOLDERS` 兜底 —— 老快照没有该键照样工作。

### 测试

新增 4 条:store 声明写入 / 子路径连带删除 / 空值拒绝(真跑 reducer)、空分组进入渲染路径(含"会话为空但有声明"的短路解除)、对话框与按钮契约、组件模块级定义纪律。**37 项全绿。**

## v0.16.0 — 2026-09-19

**类型**:feat / fix(侧栏不再自绘目录浏览器,添加工作区改走官方交互;净减约 470 行)

### 为什么

官方本来就有一套应用内目录浏览器 —— `@deepseek-ai/dsh-client-ui-directory-picker-browse`(`DirectoryBrowser.tsx` 1052 行,分栏式,含「主目录 / 新建文件夹 / 编辑路径 / 显示隐藏文件」)。宿主 `@deepseek-ai/dsh-host-directory-picker-auto` 在启动时把 host 半与 client 半**成对挂载**:即便 `pick` 在 browse 后端被拒,那份浏览器照样加载并注册进两个 directoryFlow 洞。v0.11.3 只看到「browse 后端没有 pick」,误判为「官方没有界面」而自绘了一份,并以 `priority: -1` 把官方 occupant **静默遮蔽**(slot 规则:不同优先级是 shadow,不报错)。

### 为什么不能简单「换回官方的」

子洞渲染授权(`renderSlot`)绑定在**声明该子洞的 entry** 上 —— `ui-slots` 契约里 `children` 表是「声明 + 授权 + 运行时规格」三合一,而子洞声明**独占**(再声明直接抛 `already declared`,即 v0.12.0 事故)。官方 `WorkspaceBrowser` entry 输掉渲染竞争后仍在 ledger 上、仍持有 `sidebar.workspaces.directoryFlow` 的声明,于是接管该座位的第三方**永远**拿不到渲染它的授权(`ui-renderer` 硬检查:`not declared by this entry's children`)。**「插件自己的侧栏」与「官方对话框」在 dsh 当前版本下互斥。**

### 改了什么

- **删除**自绘的 `DirectoryBrowseDialog`(约 330 行)、`BetterFlow` 占用者、Windows 盘符探测、`createFolderIn` seam,以及 `.bw-browse-*` 全部样式(33 条规则)。
- **不再占用** `sidebar.workspaces.directoryFlow`:该洞现由官方 occupant 填充,与对话空态一致。
- 侧栏添加按钮改走 `startAddFlow()`:`native` 宿主直接用官方 OS 选择器(`uiWorkspace.pickDirectory`);`browse` 宿主弹一个极简提示,指向「新会话」页那份**纯官方**的应用内浏览器。采纳语义不变(仍由本插件 `createWorkspace` + `startSession`)。
- 词典:21 门语言各删 13 个 `browse.*` 键,新增 `add.guide` / `add.guide.title`。
- 冒烟测试:座位断言改为「两个 directoryFlow 洞都不占用」,并加防回归(自绘浏览器、占用者、`markPickerBrowse` 不得回归)。

### 影响

- **LAN / `0.0.0.0` 绑定下,侧栏不再提供应用内目录选择** —— 添加工作区请在**对话空态**(「新会话」页)使用官方入口。loopback 宿主的侧栏行为不变(仍是官方 OS 选择器)。
- 洞交给官方后,官方 occupant 的渲染由其 owner(官方 entry)负责,本插件只读占用率门控按钮。

## v0.15.1 — 2026-09-19

**类型**:fix(「按工作区」分组模式下工作区名字不渲染,用户实测 v0.13.0 起既有;对话框下拉改用官方 Menu,替换不适配主题的原生控件)

- **fix(分组方式选「按工作区」后,每个工作区行只剩图标和会话、名字消失;用户实测,v0.13.0 起既有)**:该模式(`groupBy='workspace'`,v0.13.0 随官方视图选项一起引入)把**原始 WorkspaceView** 直接交给 `renderWorkspaceEntry`,而原始 item **没有 `leaf`** 字段——`WorkspaceRow` 渲染的恰恰就是 `workspace.leaf`(同时传的 `title` 只作 tooltip)。树路径在 `buildTree` 里会算好 `leaf`,只有这条平铺路径漏了,于是表现为"图标在、会话在、名字空白"。修法:新增 `flatWorkspaceEntry()` 构造与树路径同形的 entry——标签取**完整标题**(该模式不渲染名称分组,`/` 没有可归的组,必须留在文字里),`title` 为空时按 `basename` 回退(与树路径同一条链)。测试**真驱动**该 helper,并断言 `items` 循环不再交原始对象;反证:退回 v0.13 写法即变红。
- **fix(「移动到分组」对话框的两个下拉是原生 select / datalist,弹层跟随系统、完全不适配主题;用户实测)**:操作系统自己绘制原生控件的弹层,于是深色半透明面板上弹出来的是**系统浅色列表**。同一个缺陷 dsh-ide-git 踩过两次(见其 RepoSelect / FilterSelect 的注释),它不得不把替代菜单**画在自己面板内**(dsh-better-sidebar 声明 `contain: layout`,portal 浮层会被摆到屏幕外);本插件位于 DSH 原生槽位、没有这个约束,因此直接用**官方 primitives Menu**:官方外观与键盘模型、portal 层级 1100 高于 Modal 的 1000、自带 max-height + 滚动(工作区 × 会话的目标列表需要)。新增 `MenuPicker` 承担两处——**目标选择器**(按钮显示当前项,菜单里勾选当前项)与**分组名候选**(输入框旁的 chevron 按钮;手输新组名完全不受影响,datalist 彻底移除)。**降级**:宿主 primitives 没有 Menu 时目标选择器回退原生 select,绝不出现"选不了"。
- **测试 32 → 34 项**:新增「按工作区」模式的行标签(真驱动 `flatWorkspaceEntry`)与下拉组件守卫(探测、当前项勾选、两处接线、原生控件只剩一个降级位、datalist 绝迹);两条均**反证过**。
- 相关:[Release v0.15.1](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.15.1)

## v0.15.0 — 2026-09-19

**类型**:feat + fix(工作区名称分组改为可选、默认关闭,开关移入设置卡片;分组入口按开关各自显示;两处 0.1.5-rc.x 宿主兼容回归修复 + 一处本次改动自身引出的拖拽语义空洞)

- **feat(工作区 "/" 分组改为可选、默认关闭;用户明确决定)**:插件的立身功能一直是「名称里 / 即分组」,而官方目录流(磁盘层)本身已能表达"组"——两层叠加对只用官方文件夹的用户是多余的噪声。#3 请求显式分组入口、#5 实测后建议直接用官方目录流,两者其实指向同一件事:**工作区这一层的归属应当由官方文件夹决定**。v0.15.0 把工作区名称层改成**可选开关,默认关闭**:关闭时工作区只按官方文件夹(磁盘目录)嵌套、标题原样完整显示、不再按 / 拆组;开启后恢复既有名称分组。**会话分组不受影响**,保持名称解析(独立开关,默认仍开)。
- **feat(开关从侧栏菜单移入设置卡片)**:原「工作区按"/"分组」藏在侧栏头部的视图选项菜单里(0.13.0 引入),对"我的树为什么是平的"这类疑问不可发现。现移入 **设置 → 插件 → 更好的工作区** 卡片并配说明文案;侧栏菜单只保留会话开关(菜单项与 21 门词典键同步迁移,不遗留死键)。
- **feat(默认值与升级语义:三类人群一次读分清)**:hydration 是整值替换、且只在快照存在时执行,因此一个键即可分清三类——① 存过 true/false 的浏览器(0.13/0.14 装过)按用户自己的选择照旧;② 快照存在但**缺该键**(0.13 以前的安装,当时默认分组且无开关)**保持开启**,升级绝不静默重排一个已经在用的树;③ 全新安装从不 hydration,落到 init 的新默认 **false**。判定收敛在 workspaceSlashOf 一处,树与设置卡片共用(两处读法不一致会让开关显示与树渲染互相矛盾,测试锁住)。
- **feat(采纳 PR #4 / @zhuhaoxiangAndy:分组入口的可发现性)**:区头「新建分组」按钮(兼拖拽投放区:组在第一个成员落位时存在,不引入空分组、不新增持久化键)+ 四类行右键「移动到分组…」+ 更强的投放高亮。**入口按开关各自门控**:工作区行/工作区分组行只在工作区名称层开启时出现,会话行/会话分组行只看会话开关;header 按钮在两层都关时不渲染,投放区拒绝未开启那一层的行(不高亮、不接管),picker 候选按开启的层收窄。
- **fix(0.13.0 引入、0.1.5-rc.x 宿主上会话重命名全线失效;PR #4 实测暴露,此前无人上报)**:0.13.0 按 alpha.2 保留契约把重命名改成**无条件**调用 sessions.using(),而该契约是 dsh **0.1.6-alpha.2**(2026-09-17 的代际重构)才引入的;0.1.5-rc.x 宿主的 ISessions 只有 binding(id),于是会话行重命名 / 会话分组批量重命名 / 拖拽归组全部抛 "sessions.using is not a function"。现先探测 using()、缺失回退 binding().session.rename(),两条契约都没有才明确抛错。**本机(dsh 0.1.6-alpha.2)不受影响,所以一直没暴露——这是一颗只对别人炸的雷。**
- **fix(同类回归第二处:0.1.5-rc.x 上当前会话不高亮、新建会话行看不见)**:0.13.0 同时把"当前会话"从 wire 字段 SessionListState.current 改成按 retainedBy.mainView 判定,而 **retainedBy 同样是 alpha.2 才有的字段**;0.1.5-rc.x 上该读取恒为 undefined → 当前会话永不高亮,且 blank 行(发出第一条消息前的新会话)被 sessionVisible 整体滤掉。现补 wire 字段回退,并把 list.current 纳入 currentId 的 memo 依赖(0.1.5 切换当前会话不保证换新 byId,只依赖 byId 会把高亮冻住)。
- **fix(本次改动自身引出的语义空洞:关掉名称层后拖拽会静默改名)**:拖拽源的 leaf/folderPath 必须从**原始标题**推导(压缩行的显示 leaf 是假的,0.12.0 的教训),这个推导不随开关变化;而树的 folderPath 在关闭时恒为 '' → 每次拖拽都被判成"跨组移动",触发 renameWorkspace("web/前端" → "前端"),**树上一个组都看不见却改了名字**。现两处对齐:拖拽源在关闭时不携带名称前缀,提交处再兜一道 !workspaceSlash 强制走排序路径;重命名弹窗的 "/" 提示也在关闭时不再显示。
- **perf(PR 自身的小隐患,合并时收掉)**:分组对话框的候选列表 collectGroupPaths(遍历全部工作区 + 会话标题)原本挂在渲染路径上,对话框开着且 agent 在跑时每个 store tick 都要重走一遍(~44/s)。改为**打开时快照一次**存进 dialog 状态(与既有的 targets 快照同模式)。属 0.9.6 那条教训(issue #1)的同族问题,量级小得多。
- **测试 25 → 32 项**:新增分组入口逐层门控、header 按钮/投放区的开关守卫、workspaceSlashOf 三态真驱动(undefined / true / false)、开关座位迁移、两代"当前会话"契约、disk-only 拖拽不改名;全部**各自反证过**(去掉回退 / 改回默认值 / 去掉拖拽守卫均如期变红)。
- 相关:[Release v0.15.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.15.0) · 采纳 PR [#4](https://github.com/KannaKuron/dsh-better-workspace/pull/4)(@zhuhaoxiangAndy) · closes [#3](https://github.com/KannaKuron/dsh-better-workspace/issues/3) · 回应 [#5](https://github.com/KannaKuron/dsh-better-workspace/issues/5)

## v0.14.0 — 2026-09-18

**类型**:feat + fix(右键菜单官方对齐:primitives Menu + 官方 workspace 词典跟随;归档语义修正)

- **fix(菜单文案与官方差太多,用户实测)**:bw 会话行菜单显示「分叉 / 删除(红)」,官方是「分叉会话 / 归档会话」——bw 把归档动作标成 danger 红色,视觉上像删除,实际却是归档,语义双重误导。对齐官方 Rows.tsx 语义:**会话行 = 重命名 / 分叉会话 / 归档会话,归档刻意非破坏性(不再红色)**——官方注释:归档经注册表全局归档集隐藏行、不碰会话日志;**工作区行 = 重命名 / 删除工作区(红色 danger)**,与官方逐项一致。
- **feat(官方词典跟随)**:菜单文案经 `ctx.locale.bind('workspace')` 直接读**官方 workspace 词典**——官方改词自动跟随,不再需要插件发版;官方词典仅 zh/en,其余语言跟随官方同为英文回退(与官方浏览器表现一致)。bind 失败降级 bw 自己的对齐词典。
- **feat(官方 Menu 渲染)**:右键菜单从自绘 fixed overlay 迁移到官方 **primitives Menu**(portal + dense,图标 / danger / 分隔线全官方样式),右键坐标经 `getAnchorRect` 直接作为锚矩形;Escape / 点击外部关闭与官方一致。`ui.Menu` 缺失的宿主降级回旧自绘 overlay(保留兜底)。
- **feat(自定义外观入菜单)**:每类菜单底部以分隔线追加「自定义外观」(IconPersonalizationOutline16)——bw 特有项统一放官方项之后;分组 / 会话子分组(bw 特有概念)保留重命名入口。
- **升级对照纪律**:官方未来给行菜单加新项时,bw 需在 `menuEntries()` 同步(已在 AGENTS.md 验证清单记录);文案与样式层已自动跟随。
- **测试 24 → 25 项**:新增官方对齐守卫(词典绑定、逐项 id / 图标 / danger、归档非破坏、primitives Menu 渲染、坐标锚定)。
- 相关:[Release v0.14.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.14.0)

## v0.13.0 — 2026-09-18

**类型**:feat + fix(dsh 0.1.6-alpha.2 适配:会话导航保留契约迁移;官方视图选项菜单回归 + 会话 / 工作区按 "/" 分组开关)

- **fix(点击会话无法切换,用户实测 alpha.2;Windows 0.1.5 世代正常、mac 更新 dsh 后失效即此根因)**:alpha.2 把会话导航交给视图所有者——`ISessions` 不再有 `open()`(contract 注释 "navigation belongs to view owners"),`SessionListState.current` 字段一并删除。bw 继续调 `sessions.open` → 点击会话行抛 TypeError、静默无反应;`list.current` 恒 undefined → 当前会话永不高亮、blank 会话(新建未命名)被可见性规则整体滤掉。修复四件套:`open` 走 `uiWorkspace.openSession`(replaceMain);`forkSession` 走 `uiWorkspace.forkSession`;当前会话按官方语义从 byId 找 `retainedBy.mainView > 0`(模块级 `mainSessionIdOf`);重命名改用 `sessions.using` + `source: 'workspaceOperation'`(旧 `binding(id)` 只见过已保留会话,改名未打开的会话报 unknown session)。
- **feat(视图选项菜单)**:侧栏头部新增视图选项按钮,复刻官方 ViewOptionsMenu(primitives Menu:label / separator / selectedIds,dense + portal + end 对齐;`ui.Menu` 特征探测,缺失即按钮不渲染):**分组方式**(按工作区 / 按工作区树 / 单列表)+ **排序方式**(手动排序 / 最近更新)。默认 = 按工作区树 + 手动排序(bw 立身行为,升级不突变)。`updated` = 组内会话按 updatedAt 降序(id tie-break)、当前 blank 会话置顶(官方 pinCurrentBlank 语义)、纯展示层不落盘;recency 期间抑制会话重排锚点(下一次渲染就会被重排的锚点是谎言);工作区行顺序永远宿主序(不变量 7)。
- **feat(两个 "/" 分组开关)**:菜单内新增「会话按"/"分组」「工作区按"/"分组」(selectedIds 勾选形态,切换不关菜单、可连续操作),默认均开 = 现状。关闭后:工作区行挂磁盘层直取完整名称、会话行平铺完整标题;**磁盘层嵌套永远生效**(文件系统事实,不受开关影响)。无效选项置灰:单列表下会话开关无效;工作区开关只在树模式有意义。状态进 `dsh.betterWorkspace.view.v1`(groupBy / orderBy / sessionTitleSlash / workspaceTitleSlash 四键:init 默认值 + selector 回退,遵守 hydration 整值替换纪律;`'workspace-tree'` 模式即既有两层树,`'workspace'` 平铺磁盘根层,`'flat'` 官方单列表语义——全部可见会话一个深度 0 列表、完整标题、无拖拽锚点)。
- **词典**:21 门 × 10 键(viewOptions.*)。
- **测试 23 → 24 项**:新增视图选项守卫(store 契约与回退读取、开关感知的 buildTree / buildSessionTree、菜单装配与置灰、recency 锚点抑制、alpha.2 保留契约 open/mainSessionIdOf)。
- 相关:[Release v0.13.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.13.0)

## v0.12.1 — 2026-09-18

**类型**:fix(0.12.0 回归事故:bw 浏览器整个没注册,官方浏览器接管——右键菜单消失、名称 / 不解析)

- **现象(用户实测 v0.12.0)**:升级后右键菜单(自定义外观)打不开、工作区名称的 `/` 不再分组。
- **根因**:v0.12.0 给 sidebar.workspaces 注册加了 `children` 子洞声明,想以官方 WorkspaceBrowser 的「声明洞 + renderSlot」模式渲染官方拾取流。但**子洞声明互斥**(ui-slots register:childKey 已被声明即抛 `slot ... is already declared`):官方 WorkspaceBrowser 的 entry 输掉渲染竞争(priority 被压制)却仍在 ledger 上、仍拥有 'sidebar.workspaces.directoryFlow' 的声明,bw 再声明同洞 → register 抛错 → guarded 捕获降级 → **bw 浏览器座位整个不注册**,priority 0 的官方浏览器接管渲染。renderSlot 授权是运行时强制的(SlotOwnershipError),**压制官方浏览器与渲染官方流不可兼得**——这是平台约束,0.12.0 的设计在两处官方源码(register 的声明检查 + renderer 的授权检查)交叉验证后彻底证伪。
- **修法**:注册去掉 children 声明(树、两层模型、右键、外观全部即刻恢复);侧栏添加流回归 0.11.x 占用模式——bw 以 priority -1 占用官方声明的侧栏洞,占用者 BetterFlow 探测后端:native 宿主调**同一个官方宿主服务** uiWorkspace.pickDirectory()(OS 选择器),browse 宿主渲染 v0.11.4/0.11.5 打磨的自绘 DirectoryBrowseDialog;选完路径 adoptDirectory = createWorkspace + startSession(官方浏览器同款行为,**无**所属分组弹窗——分组靠改名/拖拽)。**hero 洞(conversation.hero.workspace.directoryFlow)绝不占用**:对话空态添加流保持纯官方。v0.12.0 的其余成果(两层树/磁盘嵌套、拖拽磁盘层固定、显式空分组退役、设置双座位、词典清理)全部保留。
- **冒烟测试 23 项**:新增**防回归守卫**——children 声明(带 directoryFlow)必须永远不再出现、侧栏洞占用注册必须存在、hero 洞必须不占;0.11.5 的 createFolderIn 接缝测试恢复(自绘对话框回归,其守卫随之回归)。
- **隔离真机验证(独立 DSH_HOME + 3180 端口 + 0.0.0.0 绑定 + headless Chrome over CDP,全程不碰用户实例)**:① DOM 断言 `.bw-root` 渲染、console 零 "register skipped"(0.12.0 根因消失);② CDP 点击侧栏「添加工作区」→ **自绘应用内目录浏览器出现**(browse 分支正确);截图留档。
- 相关:[Release v0.12.1](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.12.1) · 事故根因的官方源码位置:packages/client/ui-slots/src/index.ts register 的 children 检查 + renderer.ts SlotOwnershipError

## v0.12.0 — 2026-09-17

**类型**:feat(对齐 dsh 0.1.6-alpha.2:两层树 + 官方添加流回归;自绘拾取交互整体退役)

- **理念**:愿意保留官方的功能,本插件只做增强——v0.11.x 为解决 LAN 绑定下官方流不可用而自建的整套目录拾取(DirectoryBrowseDialog、后端探测、所属分组弹窗),在 alpha.2 有了官方完整实现(ui-directory-picker-browse 双面占用者),全部让位;遮蔽官方 workspace-tree 分组也不再成立,本版把它**吃进树模型**并与名称分组正交组合。
- **两层树(buildTree 重写)**:**磁盘层**按官方 owningParentFolder 语义嵌套——工作区行嵌在其最近已注册祖先目录的工作区行下(工作区嵌工作区,不凭空造目录节点;文件系统事实,UI 不可改);**名称层**在每个磁盘层内按标题 / 段分组(本插件立身之本)。两层正交:改标题只动名称层,磁盘层永远稳定。子层的分组身份键(idPath = 拥有链前缀)避免同名分组跨层串折叠/样式状态;折叠工作区行的状态呼吸灯聚合扩到整个子树(含嵌套层)。
- **拖拽语义**:名称层操作原样保留(拖到分组行 = 改前缀移入;拖到工作区行上/下半 = 改前缀 + 手动序);磁盘层不可拖拽改变——**跨磁盘层的放置只重组名称前缀**(注册表追加落位到自身磁盘层末尾),同层放置才走锚点序。
- **添加工作区回归官方**:删除两处 directoryFlow 洞占用(优先级 -1);sidebar.workspaces 注册改为**声明** directoryFlow 子洞(官方 WorkspaceBrowser 同款 children + renderSlot 模式),对话空态 hero 流与侧栏流都由官方组合占用者承载(loopback+显示 = 原生选择器;其余 = 官方应用内浏览器)。选完目录由本插件 adopt:createWorkspace + startSession(与官方浏览器行为一致);占用率门控添加按钮(无占用者时隐藏,占用者中途卸载自动撤回流)。
- **显式空分组退役**(与用户理念一致:分组是名称的投影,不留第二份数据):新建空分组 / 新增子分组 / 新增子工作区 / 删除空分组入口删除;store folders 通道与宿主命名空间 folders 字段删除(旧持久化数据含 folders 键无害,不再读取);分组重命名(批量改写成员前缀)保留。
- **设置卡片双座位**:settings.plugin.item(≤alpha.1 的 设置→插件)与 plugins.bundle.config(alpha.2+ 的 插件面板 bundle 页,按包名 dsh-better-workspace 挂 key,view:'page' 平铺渲染)双注册,slots.inject 各等各的声明,任一宿主年代恰好一个座位活。
- **词典清理**:27 个死键(flow.* / browse.* / folder.new.* / folder.error.exists|notEmpty / folder.delete.body / menu.newSub* / menu.removeFolder)× 21 门 = 567 行删除;sync.desc 21 门改写(不再提显式分组);bw-browse-*/bw-path-echo 等 35 行死 CSS 删除。
- **冒烟测试 23 → 22 项**:三个 0.11.x 拾取交互测试随功能删除;新增 buildTree 两层语义真驱动测试(磁盘嵌套 / 名称分组 / sub 层 / idPath 链 / Windows 路径归一)与官方流守卫(children 声明 + renderSlot 消费 + 无 directoryFlow 占用 + 双设置座位 + adopt 行为);键集守卫正则兼容双引号值。
- **版本兼容**:children 声明与 renderSlot 是 dsh 早期即有的通用槽机制,0.1.2+ 宿主均可跑;plugins.bundle.config 洞仅 alpha.2+ 声明,旧宿主该座位静默不存在(设置卡片仍在)。升级 dsh 与升级插件谁先谁后都收敛。
- 相关:[Release v0.12.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.12.0)

## v0.11.5 — 2026-09-17

**类型**:fix(选择目录弹窗「新建文件夹」静默失败:重构丢掉了真正落盘的那一次调用)

- **根因(issue #2,0.11.4 引入)**:0.11.3 的 `submitCreate` 是两条链——`.then(() => createDirectory(currentPath, name))` 负责落盘、`.then(() => {...})` 负责收尾。0.11.4 为了「新建后自动选中刚建的那个目录」把两条**合并成一条**,只留下结果消费端 `.then((created) => {...})`:**发出 `directoryPicker/createDirectory` 的那一步没有了**。于是 `Promise.resolve()` 自己 resolve 出 `undefined`,表单照常收起、`setSelected` 因 `created` 不是字符串而跳过、`go(currentPath, true)` 照常刷新列表——界面一切正常,**宿主文件系统里什么都没有**,Network 面板里也没有任何 `directoryPicker/*` 请求。这正是上报文案的逐字现象,也是它「没有报错」的原因:失败路径根本没被走到。
- **修法**:把创建动作放回链首,并抽成模块级接缝 `createFolderIn(createDirectory, path, name)`;成功回调仍按宿主 `createDirectory(path, name): Promise<string>` 的契约(browse 后端返回 `join(parent, name)`)选中新目录;重名 `directory-exists`、非法段名、父路径不可写等失败照旧落进 `setCreateError`,留在对话框内。
- **冒烟测试 22 → 23 项**:0.11.4 那条只钉住 UI 契约,而这次的缺陷**恰恰是字符串级断言看不见的**(函数在、参数在、调用没了)。新测试因此**真的驱动这个接缝**:断言 wire 动词收到浏览层路径与输入名、返回值就是被选中的路径、拒绝与同步抛错都要变成 rejection;接线侧再钉死 `submitCreate` 必须经由接缝、且「链首就消费 `created`」的 0.11.4 形态不得回归。**两条守卫各自反证过**:把 `src/client.js` 换回 0.11.4 的写法 → 红(`the create seam is missing`);只把接缝调用换回空链 → 红(`submitCreate must run the create through the seam`)。
- **A/B 真机实录**(隔离 DSH_HOME + webserver `0.0.0.0`(宿主组装 browse 后端)+ headless Chrome over CDP,全程不碰用户实例):
  - 对照组 `dsh-better-workspace@0.11.4`:点「添加工作区」→ 应用内浏览器 → 路径编辑进入目标层 → 「新建文件夹」→ 输入名称 → 「创建」→ **表单收起、零报错、footer 回到「选择此文件夹」**;wire 上只有四条 `POST /api/directoryPicker/list` 而**没有任何 `createDirectory`**,宿主目录里**什么都没建**——上报现象逐条复现。
  - 修复版 `0.11.5`:同一操作 → wire 上出现 `POST /api/directoryPicker/createDirectory → 200`,宿主目录**真实落盘**,列表刷新后**自动选中新目录**、footer 变成「选择「verify-fixed-folder」」,控制台零错误。
- **验证边界**:该对话框只在宿主组装 `browse` 后端时出现(非 loopback / SSH / 无显示会话);桌面客户端在 loopback + 有显示会话下走 native `pickDirectory` 分支,本次未触碰该分支(能力探测四分支仍由冒烟测试覆盖),两端共用同一份 `src/client.js`。
- 相关:[issue #2](https://github.com/KannaKuron/dsh-better-workspace/issues/2) · [Release v0.11.5](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.11.5)

## v0.11.4 — 2026-09-16

**类型**:fix(应用内目录浏览器的可用性:路径、盘符、选文件夹)

- **用户的实测反馈**:0.11.3 的 browse 对话框「不方便选文件夹,不方便看当前文件夹路径,不方便选盘符」。三条都成立——那一版的面包屑按官方对话框的做法**以 Home 为根**,于是看不到自己在哪;整行单击即进入,想选子文件夹必须先钻进去再点按钮;Windows 的多盘更是**完全没有入口**(browse API 只有 list/createDirectory)。
- **面包屑改为从文件系统根开始**(\C:\ → Users → kanna → Desktop),当前层是纯文本、其余可点;深路径自动贴右端(scrollLeft = scrollWidth),保证「我在哪」这一段始终可见;新增**「主目录」**按钮一键回 home。
- **Windows 盘符**:browse API 只能列路径、没有枚举磁盘的接口,因此在首次打开时**探测 C:–H:**(六次廉价列举,不存在的盘静默失败),把应答的盘做成右侧 chips 并按页缓存(模块级 browseDrives)。当前盘高亮;探测不到的盘仍可用路径编辑手输——那才是通用兜底。
- **选文件夹不再需要「钻进去再选」**:行改为单击**选中**(高亮 + 蓝框)、双击或行尾 › 进入(触摸必须有 chevron,双击不是手势),底部主按钮随选中变为 **「选择「AppData」」**;无选中时仍是「选择此文件夹」= 当前层。新建文件夹后自动选中刚建的那个目录。行支持 Enter 进入 / 空格选中。
- 新增 3 个词典键 × 21 门语言:browse.enter / browse.drives / browse.selectNamed(后者的 {name} 走宿主 locale 座位既有的参数形式 t(key, { name }))。
- **真机实录**(隔离 DSH_HOME + webserver 0.0.0.0 + headless Chrome over CDP):打开即显示「↑ C:\ Users kanna」面包屑与 C: D: E: F: 盘符条(本机四块盘全部探到);单击 AppData → 行高亮、底部按钮变「选择「AppData」」;点 D: → 面包屑变 D:\、列表切到 D 盘内容;点「主目录」→ 回到 C:\Users\kanna;全程零异常、零 console 错误。
- 冒烟测试 21 → **22 项**:新增一条钉住这次的三处交互契约(面包屑不再以 Home 为根、行选中而非直接进入、盘符探测与按页缓存、主按钮随选中变化、三个新键齐备、深路径贴右)。

## v0.11.3 — 2026-09-16

**类型**:fix(webserver 非 loopback 绑定时「添加工作区」必然失败)

- **根因:把「宿主一定组装 native 目录选择器」当成前提。** 宿主侧的 `@deepseek-ai/dsh-host-directory-picker-auto` 只在 `bindHost === '127.0.0.1'`、非 SSH 启动、且平台有可用显示会话时才组装 `native`;其余一切绑定(含 `0.0.0.0`、局域网、SSH 端口转发、无头)一律组装 `browse`——它的 wire 动词**只有** `list` / `createDirectory`,`pick` 被 `DirectoryPickerController.requireCapability('native','pick')` 明确拒绝为 `directory-picker/unavailable`。本插件两个 `directoryFlow` 洞以 `priority: -1` 压过官方 `browse` 占位者(该 profile 下 boot graph 里只有 `dsh-client-ui-directory-picker-browse`),而 BetterFlow 无条件 `pickDirectory()` → 客户端走原生流程、宿主只服务 browse,于是**必然**报错、一个工作区也加不上。**本机 web profile 的 webserver 正是 `host: '0.0.0.0'`**,所以从桌面浏览器走 loopback 访问同样中招——这不是手机/远程独有。
- **修法:先探测宿主组装的后端,再决定交互。** 新增 `pickerState` 与 `pickerCapabilityNow()`:用 `list`(只有 browse 后端会成功)做一次性探测,`native` 侧以能力码拒绝即判定 `native`;无法归类的失败(连接尚未就绪)**不缓存**,下次打开重探并照旧尝试 `pick`;`pickerRefusal()` 同时认「能力码」与「宿主那句固定文案」两种形状,`markPickerBrowse()` 供「pick 被拒」这条硬路径回写判定。判定结果同时决定两处入口(两个 `directoryFlow` 洞 + 侧栏内联流,二者共用同一状态)。
- **browse 后端下改用应用内目录浏览器(`DirectoryBrowseDialog`)**:Home 起点的可点面包屑链、可编辑路径、行内新建文件夹、隐藏文件开关、截断提示;一行 = 进入该目录,底部「选择此文件夹」= 采用当前层。浏览失败(例如 Windows 上 `「开始」菜单` 这类 junction 报 `EPERM`)**留在对话框内**显示,既不关闭流程、也不占用 owner 的 `onError`。选定目录后**照旧弹「所属分组」**,功能一点没少。
- 宿主组装的是未知 kind 时不猜测:直接把宿主的拒绝交给 owner 的错误面(与官方「未知 kind 默认隐藏 picking 交互」的取向一致)。
- **顺带修掉的窄对话框布局**:浏览工具(显示隐藏文件 / 新建文件夹)移到列表上方独立一行,footer 只留「取消 / 选择此文件夹」——0.11.2 的四个按钮在 460px 宽里会挤成两行。
- **A/B 真机实录**(隔离 DSH_HOME、同一台机器、webserver `0.0.0.0`、headless Chrome over CDP,全程不碰用户正在跑的实例):
  - 对照组 `dsh-better-workspace@0.11.2`:点「添加工作区」→ 错误弹窗逐字复现上报文案 `directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves "browse"`,应用内浏览器不存在;
  - 修复版 `0.11.3`:同一操作 → 应用内浏览器列出宿主主目录 → 进入 `Desktop` → 「选择此文件夹」→ 「所属分组」弹窗(填入 `web/验证`)→ 「创建」→ 侧栏树出现 **`web/验证/Desktop`**,控制台零错误、零异常。
- 冒烟测试 20 → **21 项**:新增一项直接驱动 capability 模块的四个分支(browse 判定与缓存、native 判定、未归类失败不缓存且可被硬路径改写、拒绝分类的两侧形状),并断言两处入口都注入了 browse 原语、流程确实查询探测结果。
- 文档:README 双语补上「用哪种选择器跟随宿主实际组装的后端」一段,并写明想强行走原生选择器的代价(LAN 客户端点不到、弹在服务器桌面)。

- 相关:[Release v0.11.3](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.11.3) · [上游讨论 deepseek-harness#6785](https://github.com/deepseek-ai/deepseek-harness/discussions/6785)(客户端拿不到 capability 的缺口已上报)

## v0.11.2 — 2026-09-15

**类型**:fix(回退 0.11.1 的描边实现)

- **0.11.1 的描边方向是错的,改回几何描边**。那一版把描边换成「八向偏移的字形拷贝」,依据是偏移落在整数设备像素上、实测「达到所选颜色的描边像素占比」从 0.19 升到 0.69。**指标变好了,观感变差了**:八个方向本质上只有四个斜向采样点,于是**每一条斜边、每一段曲线上的描边都碎成一串断开的方块**——字母 A / W / x 的斜线、中文「深」「远」的撇捺最明显,用户的原话是「碎碎的,填充的不好」。几何描边是真实的路径描边,轮廓**天然连续**,这是它不可替代的地方;它唯一的问题是太细时被抗锯齿稀释掉。
- **真正的修法:给几何描边足够的宽度**。`paint-order: stroke fill` 会把带宽的内侧一半盖掉,所以**绘制宽度必须是滑条承诺的两倍**——0.10.x 直接画配置值,留下的那 0.5px 外沿正是被稀释掉的一圈。现在 `WebkitTextStrokeWidth = 配置值 × 2`:滑条 1px 就是屏幕上 1px 的边,连续、饱满、不碎。滑条范围随之从 0.5–4 收敛到 **0.5–2**(对应可见 0.5–2px),默认仍是 1(可见 1px,比 0.10.x 明显、比 0.11.1 干净)。**嫌粗就滑到 0.5**,那正是 0.10.x 的观感。
- **0.11.1 引入的连带机制全部撤销**:描边不再经过 text-shadow,`--bw-stroke-shadow` / `--bw-glow-shadow` / `--bw-text-glow` 三个变量删除,呼吸灯 keyframes、11px 元信息列的 `-webkit-text-stroke-width:0`、以及「有光晕才让文字呼吸」的判据都回到 0.10.1 的写法——它们本来只是为了绕开 text-shadow 的整体替换语义,几何描边路线不需要。
- 保留 0.11.1 唯一站得住的部分:`.bw-row-label` 与 `.bw-preview-label` 的 3px 留白余量(覆盖滑条最大档的外扩)。
- **方法论教训**:「达到纯描边色的像素占比」是个会骗人的指标——它奖励「实」,而「实」可以用离散采样硬凑出来,代价是轮廓断裂。评估描边必须看**轮廓的连续性**,而连续性只有在放大到能看清斜边与曲线时才暴露;只测直线段、或只看统计量,都会得出错误结论。0.11.1 的验证记录因此也一并作废。
- 冒烟测试 20 项全绿:断言回到 `strokeStyleOf`,新增「绘制宽度 = 配置 ×2」与「必须仍是几何描边(不得再出现 STROKE_DIRECTIONS / strokeShadowsOf)」两条。

## v0.11.1 — 2026-09-15

**类型**:fix

- **字体描边不再"锯齿"**:描边从 `-webkit-text-stroke` 换成**八向偏移的字形拷贝**(text-shadow)。原实现是**几何描边**——带宽以字形轮廓为中心,`paint-order: stroke fill` 又把内侧一半盖掉,只剩约 0.5 CSS px 的外沿;而字形轮廓很少正好落在设备像素网格上,光栅器便把这半个像素摊到两三个像素上,描边于是**永远到不了自己选的颜色**,看上去又淡又毛——这就是"锯齿"的真正来源。改成偏移拷贝后,偏移量落在**整数设备像素**上(2x 下 0.5px 正好一个设备像素),描边是实心的:同一行文字在 2x 下实测「达到所选颜色的描边像素占比」从 **0.19 → 0.69**,而涂色面积只涨约 10%——**粗细不变,只是不再被稀释**。1x 屏同样改善(0.22 → 0.53),描边在非 Retina 上从"几乎看不见"变成看得见。
- **偏移量 = 粗细的一半,且不低于一个设备像素**:`strokeOffsetOf` 取 `max(width / 2, 1 / devicePixelRatio)`,所以既有配置的观感粗细不变(1px 设置仍是原来的宽度),而滑到最细一档也不会退化成一片模糊。
- **四处联动改写**:描边既走 text-shadow,(a) 行上额外发布 `--bw-stroke-shadow`(逗号结尾),呼吸灯的 keyframes 用 `var(--bw-stroke-shadow,)` 把描边带进动画——描边行呼吸时不再丢描边,空回退保证关描边的行呼吸行为与从前逐帧一致;(b) 11px 元信息列改为 `text-shadow: var(--bw-glow-shadow, none)`,继续只享受光晕、不带描边(0.10.1 的行为不变);(c) `--bw-text-glow` 取代原先的 `custStyle.textShadow` 作为"这一行要不要文字呼吸"的判据——描边默认开启后 text-shadow 恒非空,旧判据会让每一行都开始呼吸;(d) `.bw-row-label` 与预览标签的留白余量 1px → 3px,覆盖最粗一档的斜向外扩。
- **性能无回退**:400 行侧栏滚动重绘基准,中位帧时 16.7ms,与 `-webkit-text-stroke` 及完全无描边三者一致(DPR 2 / Chrome 152);八层 text-shadow 没有可测量的代价。
- **验证记录**(本机 Chrome 152 / macOS,13px 行、`#808080`、DPR 1 / 1.5 / 2 / 3 逐像素比对):真机页用插件自身 CSS + 真实行结构复现,确认 keyframes 变量展开、元信息列只去描边留光晕、空回退路径均符合预期。同时被试过并否决的方案——`text-rendering: geometricPrecision`(边缘变柔但纯色描边像素反而更少,且文字整体变细约 7%)、`-webkit-font-smoothing: antialiased`(同上)、把 `-webkit-text-stroke` 加宽到 2px(实心度 0.19 → 0.66,但视觉粗一倍)、`filter: drop-shadow` 与半透明描边色(均更差)。
- 冒烟测试 20 项全绿:原 `strokeStyleOf` 断言改写为 `strokeShadowsOf` / `strokeOffsetOf`(八向、颜色优先级、auto 反差、关闭即空数组、偏移钳到设备像素),0.10.1 用例增加预览留白、呼吸 keyframes 变量与"元信息只去描边"三条断言。

## v0.11.0 — 2026-09-15

**类型**:feat

- **界面支持 21 种语言**:原有 `zh` / `en` 两本词典之外,新增 19 门第三语言——`ar` `de` `fr` `hi` `id` `it` `ja` `ko` `nl` `pl` `pt` `ru` `sv` `th` `tr` `vi`,加繁体三件套 `zh-HK` / `zh-MO` / `zh-TW`(港式与台式各一份,`zh-MO` 复用 `zh-HK` 的用词)。每门语言在 `LOCALES` 表里只占一条,条目上一行是 `/* locale: <tag> */` 标记(冒烟测试据此切片),加一门语言 = 追加一条,不改任何逻辑。
- **词典交给 DSH 的 locale 服务**:`ctx.locale.register(NS, Object.assign({ zh, en }, LOCALES))` 一次注册,语言跟随 DSH 的 `ctx.locale`;`t` 仍是宿主渲染器按 slot 注册里 `locale: NS` 绑好的座位,切换语言经 locale revision 即时重渲染生效,本插件不自己解析词典、不缓存词典、也绝不调 `ctx.locale.addLanguage`(那是语言包插件的活)。
- **新增守护测试「每本词典的键集与中文完全相等」**:缺键在查表时静默回退英文,面板会变成半翻译状态而不报错,因此冒烟测试逐门比对 key 集(缺一个即红),并断言 19 门语言的标签顺序与单次注册调用不变。
- **译文为机器辅助翻译,欢迎在 issue / PR 里修正**:每门语言只占一处、互不影响,改一门不会动到别的语言。
- 顺带修掉的文档/文案 bug:README 双语把本地化说成「中英双语跟随界面语言」/「zh/en localization」(0.10.x 起早已不是事实),改为「界面文案跟随 DSH 的语言设置(内置 21 种语言,含简繁中文)」;`npm test` 说明同步改成 21 门词典键集对齐;AGENTS.md「词典纪律」按 21 门重写(标记、键集相等、不自己订阅语言、绝不 addLanguage)并更新目录地图里的冒烟测试描述。
- 冒烟测试 19 → 20 项,全绿。

- 相关:[Release v0.11.0](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.11.0)

## v0.10.2 — 2026-09-15

**类型**:fix + feat

- **图标集不再钉死(适配 dsh 0.1.6-alpha.1)**。新版换了一批 primitives 图标:删除 `IconSendOutline16`,新增 `IconPaperPlaneOutline14` / `IconWrapLinesOutline16` 等。旧实现把图标名钉在 `ICON_CHOICES` 里:**新宿主上会多出一个渲染为空的格子**,而且用户此前保存过该图标的话,那一行的图标会直接消失。现在 `ICON_CHOICES` 只是候选清单,渲染出口由 `ICON_PICKER_CHOICES` 运行时过滤(只留本宿主导出的字形、按解析后的名字去重),已保存的旧值经 `resolveIconName` → `ICON_ALIASES` 落到等价替代(`IconSendOutline16` → `IconSendOutline14`,两版都有)。新版新增的 5 个字形一并纳入候选清单,旧宿主自动滤掉;选过退役图标的行在新宿主上仍高亮正确的格子。
- **会话拖拽排序不再因宿主接口消失而失效**。dsh 0.1.6-alpha.1 把 `insertSessionBefore` 从浏览器注入面移除(官方改成 browser 本地排序),而本插件原来以 `typeof insertSessionBefore === 'function'` 门控——新宿主上拖拽排序会静默失效。现在双通道:宿主动作优先(权威、与其他界面一致),缺失时落到**浏览器本地扁平序**(store 新增 `sessionOrder`,按 workspaceId 存 id 数组;`reorderIds` 复刻 insertSessionBefore 的锚点语义)。本地序**只在宿主无该动作时生效**,且与折叠状态一样每端本地、不进跨端同步。
- 冒烟测试 17 → 19 项:图标解析 / 别名链 / 宿主过滤 / 已存值兜底、`reorderIds` 锚点语义、store 新键的 hydration 容错、两条通道的接线断言。

## v0.10.1 — 2026-09-15

**类型**:feat / fix

- **描边颜色可选**:新增「描边颜色」——预设**灰(默认)/ 黑 / 白 / 品牌蓝**加任意取色器,并保留「自动」(按该行字体颜色取 WCAG 反差色:浅色字配黑边、深色字配白边,且跟随主题与背景插件的界面明暗)。**默认改为灰色 #808080**——深浅背景上都可读,又不像纯黑/纯白那样抢眼。颜色随行级条目与「默认外观」一起持久化、跨端同步。
- **描边被裁切修复**:行标题 `.bw-row-label` 带 `overflow:hidden`(省略号所需),外描边在文字左边界溢出盒外会被切掉——实测「Web」「测试」等首字左侧缺边。改为 `padding:1px; margin:-1px` 预留 1px 余量:文字起点与省略号行为不变,描边四向完整。
- **右侧元信息不再描边**:行尾的会话计数与相对时间(`.bw-row-count` / `.bw-row-time`,11px 次级灰字)描边后比标题还重;统一 `-webkit-text-stroke-width:0`,只留标题、分组名等主干文字带描边。
- 冒烟测试 17/17 全绿:appearance 用例扩展(默认灰、手选色优先、非法色回退、auto 反差),并新增 0.10.1 的裁切补偿与元信息断言。

- **描边被裁切修复**:行标题 `.bw-row-label` 带 `overflow:hidden`(省略号所需),外描边在文字左边界溢出盒外会被切掉——实测「Web」「测试」等首字左侧缺边。改为 `padding:1px; margin:-1px` 预留 1px 余量:文字起点与省略号行为不变,描边四向完整。
- **右侧元信息不再描边**:行尾的会话计数与相对时间(`.bw-row-count` / `.bw-row-time`,11px 次级灰字)描边后比标题还重;统一 `-webkit-text-stroke-width:0`,只留标题、分组名等主干文字带描边。
- 冒烟测试新增样式断言(补偿规则与关描边规则存在),17/17 全绿。

## v0.10.0 — 2026-09-14

**类型**:feat

- **字体描边(新)**:行内文字可加外描边,**默认开启**(背景画面下不描边文字常常看不清),宽度 0.5–4px 可调、默认 1px,步进 0.5px。
- **描边颜色自动判定,不手选**:取该行**最终字体颜色**的反差色——浅色字配黑描边、深色字配白描边(WCAG 对比度取更亮的一极)。行有自定义颜色时按该色现算;没有自定义色的行读树容器采样的 CSS 变量 `--bw-stroke-color`(`getComputedStyle` 实时采样,html/body 属性 mutation + 1.5s 兜底轮询),因此**主题明暗与 dsh-any-background 之类插件的「界面明暗」切换都自动跟随**,且不需要 React 重渲染。`paint-order: stroke fill` 让描边画在填充之下,字形不会变细。
- **设置卡新增「默认外观」**:颜色 / 发光 / 字体粗细 / 字体阴影 / 字体描边开关 / 描边粗细一次配好,没有单独自定义过的行全部继承(其余项默认与「无自定义」一致,只有描边默认开)。行级「自定义外观」对话框与设置卡**共用同一组控件**,并新增描边开关与描边粗细;**实时预览同样显示描边**(默认色的预览按预览文字自身的实时颜色取反差色)。
- **行级条目按字段覆盖默认值**:老版本写下的条目(没有 stroke 键)照样继承新默认描边,而不是丢掉它;提交时若与默认外观完全一致则清除条目,不写冗余副本。
- **跨端同步**:默认外观随宿主设置命名空间 `better-workspace` 的 `appearance` 字段(形状自管,`Schema.dict(Schema.any())`),与其它外观项一样参与手动推送 / 获取。
- 冒烟测试新增 appearance 用例(默认开启、字段级合并、反差色取极、宽度钳制、`color(srgb …)` 解析、宿主字段与同步路径),16/16 全绿。

## v0.9.6 — 2026-09-13

**类型**:fix

- **标题缓存性能修复**([issue #1](https://github.com/KannaKuron/dsh-better-workspace/issues/1),已关闭):0.9.4/0.9.5 把冷重启标题记忆(`dsh.betterWorkspace.titles.v1`)做成了响应式 dsh-client-store——`rememberTitle` 每会话每次快照 dispatch 一次,每个 action 都是 immer produce + sync 广播 + 整串 JSON.stringify 持久化;大会话库下(报告环境 482 会话 × agent 运行时 ~44 快照/s)每秒数千次 action 直接冻结主线程(报告与复现:41% CPU、点击冻 ~0.9s)。修复:改为普通模块对象 `titleCache` + `rememberAllTitles(list)` 每快照**一次批处理**(同值零分配、只有真变化才置脏;淘汰每批一次)+ `scheduleTitleSave` 200ms 防抖整写 localStorage + `loadTitleCache()` 首渲染前同步恢复;`titleCacheRef = { getSnapshot, rememberAllTitles }` 组件直读不订阅;持久键与数据形状不变,升级无迁移。红线(已入 AGENTS.md):标题缓存绝不做响应式 store / 逐会话 dispatch——「reducer 内 no-op」不等于「action 免费」。
- 冒烟测试新增 title-cache 用例(mock localStorage),15/15 全绿;README 双语措辞更新(防抖本地缓存)。
- 相关:[issue #1](https://github.com/KannaKuron/dsh-better-workspace/issues/1) · [Release v0.9.6](https://github.com/KannaKuron/dsh-better-workspace/releases/tag/v0.9.6)

## v0.9.5 — 2026-09-09

**类型**:feat

- 手动跨端同步(web ↔ 桌面):宿主 settings 命名空间 `better-workspace`(~/.dsh/settings.yaml)承载 styling/folders/toggles 作为第三层持久化;偏好每次变更双写(本地即时回显 + 宿主);设置卡同步区按 IS_DESKTOP_SURFACE 方向感知,拉取支持覆盖/合并两模式,旧版本历史数据可显式「发送」。绝不自动镜像/自动迁移(用户明确决定);折叠状态永远每端本地。

## v0.9.4 — 2026-09-09

**类型**:feat

- 冷重启标题记忆:记住每会话最后真实 wire 标题(`dsh.betterWorkspace.titles.v1`),冷列表缺 title 时(fork 出生、从未写过检查点的低活动会话,官方列表只带投影缓存命中者)渲染记忆标题而非工作区 basename 回退;只学 summary.title 绝不学 displayTitle;声明 engines.dsh。——注:本版的响应式 store 形态即 issue #1 的性能根因,v0.9.6 已重写为普通对象 + 批处理。

## v0.9.3 — 2026-09-01

**类型**:chore

- 移除退役的 connectionGeneration 注入(上游已删该注入面);README 加 Awesome DSH Plugin 徽章(收录 PR #3961)。

## v0.9.2 — 2026-08-31

**类型**:fix

- quote-on-land 收紧:只对「本挂载内亲眼见过 blank 快照的会话」生效(0.9.1 按「首轮快照后首次出现」判新,store 渐进填充时存量旧会话被误包引号,实测事故);落地后过 20s 稳定期、期间标题再变即重置;孤立引号只是普通字符。

## v0.9.1 — 2026-08-31

**类型**:feat

- slash 标题 quote-on-land(自动命名带 / 的会话整串包引号,防误分层);移除 URL 嵌套(用户实测后明确不要任何 URL 层级,回到纯 / 切分)。

## v0.9.0 — 2026-08-31

**类型**:feat

- 状态呼吸灯取代完成 toast(toast 全套移除):被折叠遮蔽的状态沿层级向外冒泡到最近可见容器行;冒泡只含 warning 琥珀 > done 绿,ongoing 一律不外渗(用户明确觉得 running 外渗吵)。

## v0.8.0 — 2026-08-31

**类型**:feat

- URL 感知嵌套(0.9.1 已按用户要求回退)、相对链标签(VS Code 式)、右键菜单文件夹操作(新建子分组/子工作区)、完成 toast(0.9 已被呼吸灯取代)。

## v0.7.2 — 2026-08-31

**类型**:fix

- 注入 insertSessionBefore 并以 canReorderSessions 门控会话重排投放——≤0.7.1 拖会话排序即弹 TypeError(browserInjected 曾漏注入该动作)。

## v0.7.1 — 2026-08-31

**类型**:fix

- dragstart 的 setDrag 延迟一帧:Chromium 在拖拽手势建立前,同步重渲染把拖拽源元素从光标下移开会立即取消整个拖拽(参照 react-dnd #3649 同款 setTimeout 解法)。

## v0.7.0 — 2026-08-31

**类型**:feat

- 拖拽期单链展开:工作区拖拽激活期间 compressTree 暂停,单链展开回文件夹行、任意一级可投放,拖完自动合并。

## v0.6.0 — 2026-08-30

**类型**:fix / feat

- dsh ≥ 0.1.2-alpha.2 的 settingsNamespace() 移除适配(register 单次调用双 era 兼容);活跃定时任务角标(IconAlarmClockOutline16);图标网格扩充至 primitives 家族。

## v0.5.0 — 2026-08-30

**类型**:fix

- priority -1 影子化 shell 目录流选择器(hero 面目录流回退官方默认)。

## v0.4.3 — 2026-08-30

**类型**:release

- npm 正式通道切换为 Trusted Publishing(OIDC):0.4.2 用 npm login 令牌 bootstrap 建包,本版起 Release published 自动 OIDC 发布(实测全绿);README 截图排版(两栏布局)。

## v0.4.2 — 2026-08-30

**类型**:fix

- 纯文字发光(禁外框 boxShadow)、primitives 家族图标网格、RGB 输入、选中按钮 hover 态;npm 建包首版(令牌 bootstrap)。

## v0.4.1 — 2026-08-30(无独立版本 tag)

**类型**:fix

- 右键菜单适配透明/磨砂主题插件(dsh-any-background):自绘表面走「主题 token + 插件 CSS 变量」链。

## v0.4.0 — 2026-08-30(无独立版本 tag)

**类型**:feat

- VS Code 式单链压缩树、设置页(设置卡)、右键上下文菜单、外观自定义(颜色/发光/图标/字重)。

## v0.3.0 — 2026-08-30(无独立版本 tag)

**类型**:fix

- 恢复原生拖拽(工作区重排/移动、会话重排/移组),修会话分组折叠。

## v0.2.0 — 2026-08-30(无独立版本 tag)

**类型**:fix

- 对齐官方可见性/状态圆点语义,可折叠会话树,会话级层级。

## v0.1.0 — 2026-08-30(无独立版本 tag)

**类型**:feat

- 首版:侧边栏工作区列表升级为命名层级树(/ 虚拟分组、分组弹窗、重命名即时重排、空分组)。
