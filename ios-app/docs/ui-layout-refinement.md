# 原生 UI 布局与交互优化（2026-12）

本文记录对 `ios-app` 原生界面的一次系统性梳理与改造。范围只涉及 **iOS 原生 UIKit 界面**（`Sources/main.m` 中的 `SYAppScreenController` / `SYLiveScreenController`）。隐藏 WebKit 数据引擎、站点适配器、播放内核与接口协议未改动。

## 一、界面架构

- **数据层**：`Web/app.mjs` 在隐藏的 WKWebView 中运行，产出页面快照（页面 id、影片、筛选、播放线路、选集、设置等）。
- **渲染层**：`SYAppScreenController -applyState:` 读取快照，用 UIKit 逐项创建/复用视图；页面没有 Auto Layout，全部是显式 frame。
- **增量路径**：轮播、列表翻页、详情播放状态各有一条快速路径，只更新标签/颜色，不重建整页。
- **播放层**：详情页顶部 `SYDetailPlayerContainerView` 内嵌 AVPlayer/Cicada；直播页由 `SYLiveScreenController` 独立渲染。

因此“改 UI”主要是在原生渲染器里改 **尺寸计算、视图层级、交互手势与控制件**；网页 CSS 只影响浏览器预览，不影响手机上的实际界面。

## 二、审计发现

| # | 问题 | 影响 |
|---|------|------|
| 1 | `viewDidLayoutSubviews` 每次布局都把标题宽度重置为 `w-40`，覆盖 `applyState` 里为返回/主题/刷新按钮预留的宽度 | 长片名压住顶栏按钮，详情页标题与返回箭头重叠 |
| 2 | 页面所有 frame 在 `applyState` 时按当时宽度一次性算死；旋转、iPad 分屏、横竖屏切换没有重排 | 旋转后卡片/选集仍按旧宽度排列，右侧被裁切或留白 |
| 3 | iPad 没有内容宽度上限：默认 3 栏时单张海报约 229pt，选集固定 4 栏按钮约 167pt，底栏铺满 1024pt | iPad 上信息密度过低，按钮大得失去层级 |
| 4 | 直播播放器高度固定 `width × 9/16` | 横屏时播放器高于可视区域，下方列表高度变成负数 |
| 5 | 详情页“立即播放/继续观看”按钮排在演员、简介之后 | 用户要滚过海报、演员、最多 260pt 简介才能开始播放 |
| 6 | 首页轮播指示器是 30×32 的自绘 `●/○` 按钮 | 触控面积小于 44pt，样式与系统控件不一致 |
| 7 | 顶栏/底栏图标使用字符（⌂ ✦ ◉ ◔ ● ◐ ↻ ‹） | 不同字重/字号下视觉不统一，缺少 VoiceOver 标签 |
| 8 | 内容 `UIScrollView` 里嵌套了多个 `scrollsToTop` 默认为 YES 的横向列表 | 点击状态栏无法回到顶部（系统找不到唯一的回顶滚动视图） |
| 9 | 没有下拉刷新、按钮触感反馈、边缘返回手势 | 与 iOS 常见阅读/视频类应用的操作习惯不一致 |
| 10 | 搜索框不主动收起键盘，且默认开启自动纠错/首字母大写 | 中文片名容易被自动改写；键盘遮挡底部内容 |
| 11 | 横向 chip 行的 `contentSize` 高度被写成整屏宽度 | 滚动视图误以为可以纵向滚动，和整页上下滑动抢手势 |

## 三、本轮改动

### 1. 自适应内容栏（iPhone 不变，iPad/横屏重排）

- 新增 `layoutWidth` / `layoutInset` / `tabBarWidth`：
  - 内容宽度 `min(安全区可用宽度, 720pt)`，居中显示；
  - 左右安全区（横屏刘海）计入内边距；
  - 底栏宽度 `min(可用宽度 - 28, 560pt)`，iPad 上居中而不是铺满。
- 页面构建、卡片网格、选集网格、详情操作区、设置页输入框、线路列表、Toast 定位全部改用这套宽度。
- 顶部导航单独由 `layoutTopBarChrome` 统一摆放：
  - 有返回按钮时标题居中于 `back + 62 … 右边距 62` 区间；
  - 无返回按钮时为右侧主题/刷新按钮预留 104pt；
  - 标题 `adjustsFontSizeToFitWidth`，长片名缩放而不是压住按钮。

**尺寸对照**

| 设备 | 内容宽 | 左右留白 | 海报栏数（设置=3） | 选集栏数 | 底栏宽 |
|------|--------|----------|--------------------|----------|--------|
| iPhone SE 320 | 320 | 0 | 3（卡片 92.7） | 4 | 292 |
| iPhone 15 393 | 393 | 0 | 3（卡片 113.7） | 4 | 365 |
| iPhone 15 Pro Max 430 | 430 | 0 | 3（卡片 126） | 4 | 402 |
| iPhone 15 横屏 852（安全区 59+59） | 720 | 66 | 6（卡片 104.6） | 7 | 560 |
| iPad 1024 竖屏 | 720 | 152 | 6（卡片 104.6） | 7 | 560 |

### 2. 旋转 / 分屏 / 安全区变化重排

- `SYAppScreenController` 记录 `renderedLayoutWidth`；布局时发现宽度变化，异步清空状态并重新 `applyState`，保留滚动位置与当前页。
- `SYLiveScreenController` 同样记录 `renderedWidth`，直播页在旋转后重建列表。
- 重排有 `widthRebuildPending` 防重入；若重排前又来了新快照，使用最新状态而不是旧快照。
- 直播播放器高度改为 `min(16:9, 视口高度 × 55%)`，横屏不再出现负高度。

### 3. 详情页信息架构

- 把“错误卡（重新播放/换线/搜同名）”和“主播放 + 收藏”抽成两个 builder，移动到海报与标题之后、演员/简介之前。
- 播放失败时先看到失败原因与三个恢复动作；正常时首屏即可开始播放。
- 原有 `play-first` / `retry-play` / `player-switch-line` / `cross-site-search` 动作全部复用，未改数据协议。
- 简介折叠、下一集、季度、线路、备用地址、选集逻辑保持不变。

### 4. 网格密度

- 海报栏数：保留用户设置的 3–6 栏，同时在宽屏按 104pt 最小卡片宽度自动增加栏数（上限 6）。手机上用户选择多少就是多少。
- 选集栏数：手机 4 栏不变；宽屏按 92pt 最小按钮宽度自适应，最多 8 栏（720pt 内容宽时为 7 栏）。
- 选集分页高度按实际行数计算，不再假设固定 4 栏。
- 设置页“片库显示”增加一行说明，解释宽屏自动加栏。

### 5. 交互补齐

- **下拉刷新**：`UIRefreshControl` 绑定 `refresh` 页面动作；仅在 refresh 会真正重载的页面（首页/分类/搜索/专题/详情）启用，避免“我的/设置/诊断”出现无响应的转圈。任何页面快照更新后自动结束刷新，6 秒无响应兜底结束。
- **触感反馈**：`SYLiveActionButton` 统一在 `sendAction:` 触发轻量 `UIImpactFeedbackGenerator`，工具栏、卡片、选集、设置按钮一致；按钮视觉尺寸不变，命中区域四周各扩 3pt，让 36–38pt 的小按钮接近 44pt 的可点高度。
- **横向 chip 行**：`contentSize` 高度修正为行高 44pt，不再把整屏宽度当作纵向内容高度，避免和整页滚动抢手势。
- **边缘返回**：详情/专题/诊断页启用左边缘 `UIScreenEdgePanGestureRecognizer`，拖动超过 70pt 触发对应的返回动作。
- **当前 Tab 再点回顶**：点击当前底栏项时把内容滚动到顶部（仍会把动作转给数据层，保持原有语义）。
- **状态栏回顶**：内容主滚动视图 `scrollsToTop=YES`，所有横向 chip 行与海报网格 `scrollsToTop=NO`。
- **键盘**：滚动页面即收起键盘；搜索框关闭自动纠错、自动大写与拼写检查。

### 6. 视觉系统与无障碍

- 顶栏 `chevron.left` / `sun.max.fill` / `moon.fill` / `arrow.clockwise`，底栏 `house.fill`、`sparkles`、`square.grid.2x2.fill`、`tv.fill`、`person.crop.circle.fill` 全部改用 SF Symbols（模板渲染，跟随主题 tint，按图标位置配置 18–21pt 字号）。
- 首页轮播指示器改为原生 `UIPageControl`：系统圆点、当前页强调色、点击翻页、VoiceOver 可读。
- 图标按钮补充 `accessibilityLabel`：返回、切换深浅色主题、刷新当前页面、AirPlay 与投屏；底栏按钮补充中文标签与选中状态。
- 顶栏标题固定单行 + `adjustsFontSizeToFitWidth`，长片名不会换行撑破 35pt 的标题高度。
- 下拉刷新指示器颜色跟随主题 accent。

## 四、验证

在本机（Linux）可执行的部分：

- `node --test tests/*.test.mjs`：**233 项通过**（原 225 项 + 新增 8 项 UI 源码契约测试）。
- `npm run build:web`：通过（esbuild 打包 Web 引擎）。
- `npm run validate:sites`：8 个站点描述与适配器配置通过校验。
- 使用 tree-sitter Objective-C 语法树解析 `Sources/main.m`：0 个 ERROR/MISSING 节点。
- 新增 `tests/native-layout-refinement.test.mjs` 固定以下契约：内容栏宽度上限、顶栏标题不被覆盖、旋转重排、自适应栏数、下拉刷新、触感、边缘返回、SF Symbols、详情 CTA 顺序等。

**未能在本机验证**：UIKit 编译与真机/模拟器视觉验收。仓库的完整构建依赖 macOS + Xcode iPhoneOS SDK 与 Swift 工具链（见 README“Linux 构建限制”）。本轮没有新增 Swift 源文件，也没有改桥接头；建议在 Xcode/CI 跑一次 `bash tools/build-macos.sh`，并在 iPhone 竖屏、iPhone 横屏、iPad 竖屏三种尺寸上检查首页、详情、设置与直播页。

## 五、后续可选优化

1. ~~**加载骨架**~~：已完成，见第六节。
2. ~~**设置页分组卡片**~~：已完成，见第六节。
3. **iPad 详情双栏**：已完成海报 + 标题/错误卡/主操作的双栏头图，见第六节；选集与线路仍保持单列。
4. **动态字体**：为标题与正文接入 `UIFontMetrics`，同时为固定高度控件预留伸缩空间。
5. ~~**线路切换菜单**~~：已用 `UIMenu` 折叠 4 条以上的播放线路与备用地址，见第六节。
6. **真机 UI 回归**：把 `tools/simulator-smoke.sh` 的截图扩展到首页/详情/设置/直播四个页面，并加入 iPad 尺寸。

## 六、第二轮：分组卡片、菜单化长选项、骨架屏与 iPad 双栏

第二轮只动 `Sources/main.m` 的渲染层，Web 数据层与站点协议未变；新增 6 项契约测试（`tests/native-layout-round2.test.mjs`），累计 239 项测试全绿。

### 6.1 设置页与“我的”页改为分组卡片

新增 `beginGroupCardAtY:` / `endGroupCard:atY:`：卡片 inset 8pt、圆角 18pt、`kCACornerCurveContinuous`、0.5pt 边框，底色取主题 `[self surface]`，关闭时按内容高度自动撑开并留 18pt 组间距。

| 页面 | 卡片分组 |
| --- | --- |
| 我的 → 设置 | 全局主题 / 片库显示 / 播放设置 / 全网片源连通性监测 / 当前片源节点监测 / 维护操作 |
| 设置页（`page=settings`） | 全局主题 / 我的放映室 / 系统与诊断 |

共 9 张卡片，开合一一配对。行距保持原值，卡片只负责视觉包裹，不改变控件命中区域。

### 6.2 长选项收进 UIMenu

`addChipMenuAtY:items:action:selectedKey:label:` 生成一个 44pt 高的摘要按钮（`showsMenuAsPrimaryAction=YES`），菜单项用 `UIAction`，当前项 `UIActionStateOn` 打勾；选择后复用既有 `sendPageAction:payload:` 管线，无需新增桥接动作。

- 播放线路 > 4 条时折叠为「播放线路 · 当前 ▾」；≤ 4 条仍用原来的 chip 行。
- 备用播放地址 > 4 条时同样折叠；避免横向滚动条在详情页抢走滑动手势。
- 按钮带 `accessibilityLabel`（“选择播放线路，当前 …”），VoiceOver 可读。

### 6.3 内容页加载骨架

`addTransientStatusAtY:` 统一处理加载/错误行：错误仍是可点重试按钮；加载时若页面属于 home/browse/search/discover/collection 且 `stateHasVisibleContent` 为假，改渲染 `addSkeletonAtY:` —— 一张 150pt 主视觉占位 + 两行海报网格占位，`CABasicAnimation` 透明度 0.45↔1、0.9s、autoreverses、无限循环，整块 `isAccessibilityElement` 并朗读“正在加载内容”。详情等已有内容的页面仍用“正在加载…”按钮，避免骨架闪现。

### 6.4 iPad 详情双栏

`layoutWidth ≥ 620` 时详情头图改为双栏：左栏海报（宽 `MIN(340, 0.48×宽)`），右栏标题 → 错误卡 → 播放/收藏按钮；两栏底部取 `MAX(海报底, 右栏底)` 继续页面流。`addFeaturePoster:y:`、`addDetailErrorCardAtY:`、`addDetailPrimaryActionsAtY:` 保留原签名作为薄包装，转发到新增的 `x:width:` 变体，因此第一轮契约测试断言的入口不变。

### 6.5 顺带修掉的三处宽度硬编码

- 错误卡文案宽 `w-60` → `MAX(80, w-28)`（原来按“右侧有箭头”预留，实际没有箭头，长错误信息被过早截断）。
- 错误卡三按钮 `(w-76)/3` → `(w-44)/3`（左右各 14pt + 两处 8pt 间距的真实占位）。
- 主操作双按钮 `half=(w-40)/2` → `half=(w-8)/2`，配合传入的列宽计算，双栏下不再溢出。

### 6.6 验证

- `node --test tests/*.test.mjs`：**239/239 通过**（含新增 6 项第二轮契约）。
- tree-sitter Objective-C 解析：**0 ERROR/MISSING**。
- 仍未做 UIKit 编译与模拟器截图（本机无 Xcode/SDK），双栏断点 620pt 与菜单展开位置需在真机复核。

## 七、第三轮：长按快捷菜单与 iPad 硬件键盘

第三轮仍然是纯原生壳改动：给海报卡加 `UIContextMenuInteraction`，给 `SYAppScreenController` 加 `keyCommands`。没有新增桥接动作，Web 层零改动。

### 7.1 海报长按快捷菜单

`addShelf:` 里的每张海报卡（`shelfCardForMovie:`）挂一个 `UIContextMenuInteraction`，长按弹出：

| 菜单项 | 行为 | 复用的动作 |
| --- | --- | --- |
| 查看详情 / 打开专题 | 与点按卡片完全一致 | 卡片自身 `action` + `payload`（`detail` 或 `collection-link`） |
| 全网 8 站搜同名 | 跳到跨站搜索 | `cross-site-search`，`id=片名` |
| 复制片名 | 写入系统剪贴板 | 原生 `UIPasteboard`，不经过 Web |

菜单标题取片名，`previewProvider` 返回 nil 走系统默认高亮预览。`isCollection` 分支保证专题卡不会错误地发 `detail`。刻意**没有**放「收藏」：Web 层 `favorite` 动作只在首页 `state.sections` 里按 id 查片，从搜索/发现页的货架发过去会静默失败。

### 7.2 iPad 硬件键盘快捷键

`SYAppScreenController` 实现 `keyCommands`，只在没有文本框聚焦时发布（否则方向键会被快捷键吞掉，无法正常输入）：

| 按键 | 行为 | 动作 |
| --- | --- | --- |
| ← / →（仅详情页且有播放地址） | 快退 / 快进 15 秒 | `player-seek`，`id=-15/15`，与页面按钮同 payload |
| ⌘R | 刷新当前页 | `refresh` |
| Esc | 返回：详情 → 上一页，专题 → 专题列表，诊断 → 我的 | `back` / `collection-back` / `page(me)`，与边缘返回手势同一套分支 |
| ⌘1–⌘5 | 首页 / 发现 / 看啥片 / 直播 / 我的 | `page`，`id` 由 `keyGoTab:` 按 `cmd.input` 映射 |

每个 `UIKeyCommand.title` 都写了中文说明（“快退 15 秒”“切换到发现”等），iPad 长按 ⌘ 的快捷键面板可直接看到。

### 7.3 验证

- `node --test tests/*.test.mjs`：**243/243 通过**（新增 `tests/native-interaction-round3.test.mjs` 4 项）。
- tree-sitter Objective-C 解析：**0 ERROR/MISSING**。
- 长按菜单的弹出位置、键盘快捷键与输入法/外接键盘的实际抢占行为仍需真机验证。

## 八、第四轮：动态字体（Dynamic Type）

原生壳原先所有文字都用固定字号。本轮接入 `UIFontMetrics`，让文字跟随系统“设置 → 显示与亮度 → 文字大小”，并在字号变化时整页重建。Web 层仍零改动。

### 8.1 统一缩放工厂

新增顶层函数：

```objc
static UIFont* SYMetricsFont(CGFloat size, UIFontWeight weight, CGFloat maxScale);
```

内部走 `[[UIFontMetrics defaultMetrics] scaledFontForFont:base maximumPointSize:size*maxScale]`。上限不是“不缩放”，而是给固定行高的控件兜底——默认字号下保持原设计尺寸，放大字号时优先保证文字变大，达到上限后不再撑破行高。

| 用途 | 上限 | 原因 |
| --- | --- | --- |
| 应用页正文/标题（`label:` 工厂） | 1.4× | `numberOfLines=0` + `sizeToFit` 的段落随高度自然流动 |
| 直播页标签 | 1.35× | 行高按测量值推进，但面板更密 |
| 应用页按钮 / 直播页按钮 | 1.15× | 固定 36–46pt 行高，长标题还有 `adjustsFontSizeToFitWidth` 兜底 |
| Toast | 1.3× | 两行、宽度自适应 |
| “更多 ›” 内联链接 | 1.2× | 30pt 高的小按钮 |
| 直播 URL / 搜索输入框 | 1.25× | 输入框高度固定 40–42pt |

所有 `label:` 和按钮标题同时设置 `adjustsFontForContentSizeCategory=YES`，系统字号变化时先由 UIKit 更新字体，随后整页重建校正 frame。

### 8.2 字号变化时重建

两个屏幕控制器都在 `viewDidLoad` 注册 `UIContentSizeCategoryDidChangeNotification`：

- **应用页**：`self.state=nil` 后重放状态，绕开 `applyState:` 的同状态快速路径与增量路径，让所有固定 frame、`sizeToFit` 测量、栏数推导一起按新字号重算；`renderedPageKey` 保留，滚动位置由 `applyState:` 夹取恢复，不会跳回顶部。
- **直播页**：直接 `[self applyState:self.state]`（该实现本身无同状态短路），行高重新测量，`contentKey` 不变所以滚动位置保留。

### 8.3 覆盖范围与例外

- 覆盖：标题、正文、按钮、chips、菜单摘要、Toast、输入框、直播页全部标签。
- 例外：顶栏返回箭头（32pt 字形，固定 42×38 按钮）与底部页签 SF Symbol（24pt 图标）保持固定，理由是图标放大只会挤压标题与页签文字，不产生可读性收益。
- 已知取舍：按钮 1.15× 上限意味着“超大”辅助字号下按钮文字不会继续变大，靠 `adjustsFontSizeToFitWidth` 收缩；这是固定行高列表在 iOS 15 上的折中，后续若整体迁移 Auto Layout 可放开。

### 8.4 验证

- `node --test tests/*.test.mjs`：**246/246 通过**（新增 `tests/native-dynamic-type-round4.test.mjs` 4 项）。
- tree-sitter Objective-C 解析：**0 ERROR/MISSING**。
- 未验证：真机切换字号后的视觉回归（本机无 Xcode/模拟器），尤其是超大辅助字号下详情页播放器控制行的换行表现。
