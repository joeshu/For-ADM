# 一起看 / 青柠 TV 换源能力研究报告（共用 yqk 适配器）

> 只读研究，未修改仓库任何文件。代码根目录 `Web/`。`yqk-api.mjs` 实际 138 行（任务写 139），行号以实际文件为准。
> 全文把换源分四级：**L1 数据线路**（API 域名，所有接口共用）→ **L2 播放线路**（detail.playerList）→ **L3 清晰度**（epDetail 的 canPlay 列表）→ **L4 播放地址**（playUrl，单条）。

## 0. 谁在跑这份代码
- `sites.json:230` / `sites.json:256`：两条站点都声明 `"provider": "yqk"`。
- `source-clients.mjs:9` 注册表 `{yqk:YqkClient,…}`；`source-clients.mjs:13-15` 按 `site.provider` 实例化并做契约断言 → 两站共用同一个 `YqkClient` 类，无任何分站分支。
- `app.mjs:23` 启动时为每个站点创建 client；`app.mjs:330-331` 仅 UI 文案差异。

## 1. L1 数据线路

### 1.1 静态清单怎么用
- 配置：`sites.json:238-250`（yqk）、`sites.json:264-276`（qntv），各 11 条 https 域名。
- 构造：`yqk-api.mjs:18-19` 先读持久化发现（storage 键 `sanyuan:<siteId>:apiOrigins`），再与 `protocol.apiOrigins` 合并、经 `origin()`（`yqk-api.mjs:6`，只认 https）过滤、去重；**存储的发现项在前，静态清单垫后**。
- `yqk-api.mjs:20`：读取 `sanyuan:<siteId>:preferredApiOrigin`，若在清单内则恢复为首选。
- 使用点三处：竞速池 `yqk-api.mjs:45`；给 UI 的 `config.urls.cache/logic`（`yqk-api.mjs:67`、`:76`）；手动选择的成员校验（`yqk-api.mjs:23`、`:26`）。

### 1.2 动态发现（仅冷启动）
- `yqk-api.mjs:65-67`：`bootstrap()` 先判 `this.apiOrigins.length` —— **非空就直接请求首页 header 并返回，完全跳过发现逻辑**。当前两站各有 11 条静态 https 域名，因此 `baseUrlList.js` 发现永不执行，它是「配置缺失/全部非法」时的保险丝。
- 为空时 `yqk-api.mjs:68-71`：
  - `GET {site.origin}/js/baseUrlList.js`，仅带 `Referer: {origin}/`，超时 **8s**（`:68`；`network` 默认 12s 见 `:36`，此处第三参覆盖为 8000）。
  - 要求 HTTP 200；响应 body 先 base64→UTF-8 当**文本**处理（不是 JSON 协议），正则 `/\bbaseApiList\s*=\s*(\[[\s\S]*?\])/` 抠出数组字面量后 `JSON.parse`（`:69-70`）。
  - 结果经 `origin()` 过滤去重 → `this.apiOrigins=[...new Set([...discovered,...this.apiOrigins])]`（发现项置顶）→ `storage.setItem(key+'apiOrigins', JSON.stringify(discovered))`，**只持久化发现项**（`:70`）。
  - 下次启动在 `:18-19` 再次合并：发现项在前、静态 11 条兜底在后 —— 这就是「持久化 + 与静态列表合并」的完整规则。
- 失败语义 `:72`：AbortError 或发现后仍为空 → 抛出；否则吞掉继续 `:73`。由于 `:73` 会再发一次 `post('/v2/api/home/header')`，非空清单首轮 post 失败会被吞掉并**自动重试一轮**。

### 1.3 三路并发竞速（`post()`，`:44-64`）
- 竞速池 `:45`：`bases=[...new Set([preferred.cache,...apiOrigins])]` —— 首选恒在第一批第一槽。
- 批次节奏 `:46`：`for(offset=0;offset<bases.length;offset+=3)` —— **批内最多 3 个并发、批与批串行**；内层 `while(remaining.length)`（`:55-60`）要等本批 3 个全部落败才进下一批。11 条 → **3+3+3+2 共 4 批**。
- 单请求 `:48` + `:36-43`：各自独立 AbortController，父 signal 逐请求转发；每请求 **12s 超时**（`:36`），超时抛「网站接口请求超时」（`:41`），属线路失败而非取消。
- 成功判定 `:49-52`：HTTP 2xx → base64 JSON 解码 → `body.result===true`；成功即写 cache/logic 双份健康记录（`:52`）。
- **先成者胜、其余取消** `:58`：abort 同批其余 ≤2 个、移除父监听、`preferred.cache=preferred.logic=胜者`、持久化 `preferredApiOrigin`、返回 data。
- **失败不连坐** `:56-57`：`Promise.race` 出一个失败只把它从 `remaining` 移除，同批其他继续赛；全批失败才进下一批。
- **业务拒绝立即止损** `:59`+`:51`+`:13`：`result!==true` 时，鉴权类（operateCode ∈ {10001,10006,10012} 或消息含 登录/注册/会员/付费/权限/下载APP/客户端限制）抛 `ServiceError`，其余抛 `businessDenial` 错误；这两类一出现立即 abort 全批并抛出，**不换线重试**（服务器已明确答复，换域名无意义）。
- 全败 `:63`：抛最后一个错误，兜底「没有可用的网站数据线路」。
- 被同伴胜出而 abort 的请求不记失败：`:53` 有 `controller.signal.aborted` 守卫。
- 覆盖面：所有业务接口都走 `post()` —— header/body（`:67`、`:73`、`:87`）、频道（`:93`、`:105`）、搜索（`:108`）、专题（`:113`）、详情（`:117`）、清晰度（`:127`）、播放地址（`:132`）。唯一不竞速的是冷启动 `baseUrlList.js` GET。
- 最坏时延估算：4 批 ×（3 请求同起跑、各 12s 超时）≈ **~48s** 才报「没有可用的网站数据线路」。

### 1.4 健康记录与手动首选
- 每请求结果写 `recordHealth`（`site-api.mjs:167`，按 url+kind 覆盖）；yqk 对同一 base 同时记 cache 和 logic 两个 kind（`yqk-api.mjs:52-53`）。
- 设置页两组「片库数据节点 / 搜索与鉴权节点」（`app.mjs:413`）对 yqk 显示同一份 11 条（`apiOriginOptions` 读 `c.apiOrigins` 数组，`app.mjs:373-376`）。
- 「节点测速」`app.mjs:1394-1398` → `probeConfiguredLines`（`app.mjs:387-407`）：逐条 `GET {origin}/heartbeat.check`、6s 超时；provider 站点跳过启动入口探测（`app.mjs:399`）。
- 「切到最快/手动选择」`app.mjs:1364-1370` → `yqk-api.mjs:22-25`：校验成员后 **cache 与 logic 同步设为同一 base** 并持久化；下一次 `post()` 首批第一槽即它，换线立即生效。

## 2. L2 播放线路（detail）
- `yqk-api.mjs:118`：校验 `d.playerList` 为数组。
- `yqk-api.mjs:119` 构造 `playSources`：
  - `siteId = String(line.vodPlayerKind??'line')+':'+index`（缺省前缀 `line`；索引保证同 kind 多线路不撞车）；
  - `name = line.playerName||'线路 '+(index+1)`；
  - `total = Number(line.totalEpCount)||epList?.length||0`；
  - `list` = `epList` 过滤数字 `epId` 后映射 `{id,title,timelineId?,open:false}`；`timelineId` 仅在标题为纯集数时生成 `yqk:<vodId>:episode:<n>`（`yqk-api.mjs:11`），用于跨线同集校验。
- 线路数量 = `playerList.length`，**完全由服务端返回决定，可变、无写死上限**。
- **preview 标记：查代码确认没有**。`yqk-api.mjs` 全文无 `preview` 关键字；playSource 只有 siteId/name/total/list 四键。下游 `app.mjs:611` 以 `.preview===true` 判定预览线路 → 对 yqk 恒 false；`player-controller.mjs:43` 自动换线只排除 `preview===true` 的线路 → yqk 所有线路都可参与自动恢复。
- 详情缓存 LRU 12 条（`yqk-api.mjs:121`），`episodes()` 直接读缓存（`:123`）。

## 3. L4 播放地址（play，`:124-134`）
- 流程：缓存/重取 detail（`:125`）→ 校验选集属于该线路（`:126`，否则「此线路未找到对应选集」）→ `POST /v2/api/vodInfo/epDetail {vodEpId}`（`:127`）。
- 分辨率选择规则（`:128`）：`allowed=resolutions.filter(r=>r.canPlay===true)`（严格布尔 true）；再 `allowed.find(r=>r.defaultSelect===true)||allowed[0]`。无可用 → 抛「此线路暂不提供可播放清晰度，请选择其他线路」（`:131`；`:129-130` 注释说明 app-only 线路即使 metadata 成功也不请求被拒 URL）。
- `POST /v2/api/vodInfo/playUrl {vodResolution,epId}`（`:132`）→ `safeHTTPS(playUrl)`（`model.mjs:2` 只收 https，否则空串）→ 空则抛 `popMsg||此线路暂未返回可播放地址`（`:133`）。
- 返回值（`:133`）：`{playUrls:[{url,name:showName||'默认清晰度',headers:{Referer:origin+'/'}}]}` —— **恰好一条地址**；多清晰度元数据只用于选 1 条，其余不返回当备选。
- 结论：**L4 地址级换源深度=1，播放失败只能靠换线。**
- 下游印证：`playback.mjs:17-22` 转入候选后仍只有 1 条；失败进 `recoverPlayback`（`app.mjs:975-1012`），C1「同集备用地址」最多遍历 `state.playURLs` 4 条（`app.mjs:991`），对 yqk 恒为 1 条 → 无备用；随后 C2 按 `orderLinesByHealth` 逐条换线（`app.mjs:1009-1011`），跳过已试/失败线路并校验同一时间轴（`:1011`），跨线次数受限（`restarts<3`、`crossLineRestarts<2`，`app.mjs:970`），全程 90 秒总时限（`app.mjs:983-984`）。

## 4. 鉴权与请求头
- `yqk-api.mjs:135` `anonymous()` 恒抛 `ServiceError(…,403)`；`:136` `login()` 恒抛 403；`:137` `logout()` 仅清本地。即公开访问模式：无访客账号、无登录态。
- `config.supportsAccount:false`（`:67`、`:76`）→ 设置页显示「公开直连片库 / 无需登录」与「公开直连协议」横幅（`app.mjs:411-412`、`app.mjs:584`），不渲染登录表单/访客按钮。
- 每个 API POST 的请求头（`yqk-api.mjs:34`）：`Content-Type: application/json;charset=UTF-8`、`Referer: {site.origin}/`、`Origin: {site.origin}`。
- 参数与签名（`:29-33`）：`appId、reqDomain(=站点 host)、deviceInfo:'iPhone'、version、requestId(UUID)、cus1tom:'aabbcc'、udid`；按 key 排序、非空值拼 `k=v&`，尾部追加 `appKey=` 后 MD5 得 `sign`；缺 appId/appKey/version 直接报「缺少网站接口配置」。
- 媒体请求头（`:133` + `playback.mjs:6-9`）：仅 `Referer: {origin}/`（entry.headers 与默认 Referer 合并），无 Origin、无签名。
- 全程不调用 `ensureSession`/`restoreSession`（post 全自研）→ 无 cookie/token 依赖。

## 5. 一起看 vs 青柠 TV 逐字段对比
| 字段 | 一起看（yqk） | 青柠 TV（qntv） |
|---|---|---|
| provider | `"yqk"`（`sites.json:230`） | `"yqk"`（`:256`）→ 同一 `YqkClient`（`source-clients.mjs:9,13-15`） |
| origin | `https://yqk18.app`（`:231`） | `https://qntv28.app`（`:257`） |
| version | `1.2.7.194`（`:232`） | `1.0.0.109`（`:258`） |
| protocol.appId | `e6ddefe0…`（`:235`） | `0576435a…`（`:261`） |
| protocol.appKey | `3359de4…`（`:236`） | `99595b5…`（`:262`） |
| protocol.version | `1.2.7.194`（`:237`） | `1.0.0.109`（`:263`） |
| apiOrigins | 11 条（`:238-250`） | 11 条（`:264-276`），**同值同序，逐元素一致** |
| sourceSha256 | `8083cb…`（`:233`） | `c77aa6…`（`:259`） |

- 两站共用同一批 11 个后端 API 域名；租户区分靠 `appId/appKey` + `reqDomain`（`yqk-api.mjs:29`）。
- 状态按站点隔离：storage 前缀 `sanyuan:yqk:` / `sanyuan:qntv:`（`site-api.mjs:44`），发现列表、首选线路、device id、详情缓存各自独立。
- 结论：**代码 100% 共用**，差异仅 id/name/origin/version/sourceSha256/appId/appKey 与 UI 文案。

## 6. 结论
- 换源能力层级：L1 数据线路（11 条池、全 API 共用、3 并发竞速、胜者持久化）→ L2 线路（服务端可变、无 preview、自动跨线恢复）→ L3 清晰度（canPlay/defaultSelect 选 1）→ L4 地址（恒 1 条）。
- 全仓库最激进的换线策略在 L1：每请求最多 3 路同时打、12s 超时、按批 3+3+3+2 全败才报错，业务拒绝立即停手；包括详情、取地址在内的每个接口都自带这层保险。
- 最薄弱环节在 L4：单集单地址、深度=1；任何地址失效只能退到换线路，若该片只有 1 条线路则只能报错重试。
- 两站能力完全一致（同一适配器、同一 11 条线路池），一起看与青柠 TV 的差异仅在租户凭据与 UI 文案。