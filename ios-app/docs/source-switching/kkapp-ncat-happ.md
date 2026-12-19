# 可可影视 / 网飞猫 / 好好看 换源能力研究报告（共用 site-api 适配器）

> 只读研究，未修改仓库任何文件（`git status --porcelain` 为空）。代码根目录 `Web/`。
> **一句话结论**：这三站共用同一个 `SiteClient`，「换源」分三层——**启动镜像**（3 个静态域名互为镜像，仅用于取配置）、**数据线路**（bootstrap 下发的 `cache`/`logic` 两组 origin，自动降级 + 手动锁定 + 持久化）、**播放线路/地址**（服务端 `detail` 直接给标准 `playSources`，每集 1~N 条同级备用地址）。**没有** `playerList → playSources` 转换点——那是 yqk 适配器（一起看/青柠 TV）的事。

## 0. 三站的代码身份

- 三条配置都**没有** `provider` 字段（sites.json:3-76、78-151、153-226），所以 `createSourceClient` 落到基类 `SiteClient`（source-clients.mjs:13-15 → site-api.mjs:42-183），12 个契约方法全部由基类实现（source-contract.mjs:5-8；site-api.mjs:99/168/169/170/175/176/177/178/179/180/181/182）。
- 契约要求 `BASE_FIELDS = appId/signKey/initKey/initIV/responseKeys`（source-contract.mjs:16）；`bootstrapOrigins` ≤8 条、不重复、必须是合法源站（source-contract.mjs:66-73、100-108）。三站各 3 条，齐备。
- 代码里唯一的站点级硬编码是 UI 文案 `SITE_FEATURES`（app.mjs:325-334），不参与换源逻辑。

## 1. 数据线路

### 1.1 三镜像 = 同一组物理主机的三种排列

| 站 | origin | bootstrapOrigins 顺序 |
| --- | --- | --- |
| kkapp 可可影视 | `https://a.kkapp06.com`（443） | kkapp06 → napp03:51111 → happ3:51111（sites.json:6-11） |
| ncat 网飞猫 | `https://a.napp03.com:51111` | napp03:51111 → kkapp06 → happ3:51111（sites.json:81-86） |
| happ 好好看 | `https://a.happ3.com:51111` | happ3:51111 → kkapp06 → napp03:51111（sites.json:156-161） |

`bootstrapOrigins()`（site-api.mjs:67-75）= `[site.origin, ...site.bootstrapOrigins]` 去重后过滤：只许 https（`allowInsecureOrigin===true` 时放行 http）、必须是纯源站（`url.origin===origin && pathname==='/' && 无 search/hash`）。三站列表元素**完全相同**，只是自家 `origin` 排第一 → **「互为镜像」是字面意思**：任一站的启动入口都能为另外两站取配置（服务端按 appId/version 返回的线路表可能不同，客户端不做假设）。

### 1.2 bootstrap() 的轮换、超时、健康、持久化（site-api.mjs:99-123）

1. 先 `restoreSession()`（100 → 124-127），从 Keychain vault 恢复会话，不发请求。
2. 候选顺序（101-102）：`sanyuan:<id>:bootstrapOrigin` 里的上次成功入口排第一，其余按 bootstrapOrigins 顺序。
3. 每入口独立 **7 秒**超时（106-107 `setTimeout(...,7000)` + 独立 AbortController），外部取消以 `aborted` Promise 参与 `Promise.race`（108-113），取消优先于超时（117）。
4. 成功判定（114）：`config.urls.cache`、`config.urls.logic` 必须都是数组，否则 `ServiceError('站点初始化数据格式已变化')`。
5. 成功（115）：`this.config=config`；写回 `bootstrapOriginKey`（= `sanyuan:<id>:bootstrapOrigin`，44 行）；`recordHealth(origin,'bootstrap',ms,true)`。
6. 失败分流（116-120）：
   - 外部 abort / 非超时的 AbortError → 直接抛（117）；
   - 带业务码且**非 5xx** 的 ServiceError → 直接抛（118）——4xx/403 **不会**换镜像（镜像内容相同，服务端已明确拒绝）；
   - 其它（超时 / 网络 / 5xx / 解码失败无码）→ `recordHealth(...,false,error)` 后继续下一个入口（119）。
7. 全失败 → 抛最后一个错误或 `'没有可用启动入口'`（122）。

`setBootstrapOrigin`（85-88）：只接受 `bootstrapOrigins()` 成员，否则 `ServiceError('此启动入口不属于当前片源')`；持久化到 `sanyuan:<id>:bootstrapOrigin`。
`useBootstrapOrigin`（89-92）：先落盘，再把 `config` 置空重跑 bootstrap；失败回滚旧 config。
`probeBootstrapOrigin`（93-98）：校验成员 → 真请求 `/config/prod/appInit.html` 并校验 urls 形状 → 只 `recordHealth(origin,'bootstrap',ms,true)` 并返回 `{ms,config}`，**不安装配置**（纯探测）。

### 1.3 config.urls.cache/logic → 可手动选择的数据线路

- `apiOrigins(kind)`（76）：`(config.urls[kind]||[]).filter(validAPIOrigin)` 去重；`validAPIOrigin`（3-8）要求 https、无 userinfo、主机名非 IPv4 字面量、不含 `:`（IPv6 方括号被剥掉）。→ **端口（ncat/happ 的 51111）允许**，http 线路一律丢弃。
- `setPreferredAPIOrigin(kind,origin)`（77-80）：**kind 只允许 `'cache' | 'logic'`**；origin 必须属于当前 config 的该 kind，否则 `ServiceError('此数据线路不属于当前片源')`；持久化 `sanyuan:<id>:apiOrigin:<kind>`。
- `preferredAPIOrigin(kind)`（81-84）：内存 preferred → 持久化值，取第一个仍在当前列表内的（服务端换表后旧偏好自动失效）。
- UI：设置页两组「片库数据节点(cache) / 搜索与鉴权节点(logic)」（app.mjs:413），逐 host 显示健康与选中态（app.mjs:576）；`canChooseAPIOrigin` 要求该 kind >1 条且客户端有 `setPreferredAPIOrigin`（app.mjs:382），否则只读展示（**服务端只下发 1 条就完全不可换**）。
- 探测：`probeConfiguredLines`（app.mjs:387-407）对每个 cache/logic origin 发 `GET {origin}/heartbeat.check`（6s 超时，393-394）；对 **非 provider** 站点（正是这三站，399 行 `!site().provider`）再用 `probeBootstrapOrigin` 把每个启动入口真拉一次配置（399-406，7s）。

### 1.4 request() 的降级顺序与 recordHealth（site-api.mjs:151-166）

- 没有 config 先 bootstrap（152）。
- 候选（153-154）：`[...new Set([preferred[kind], 持久化值, ...configured])].filter(base=>configured.includes(base))` —— **内存首选 → 上次持久化 → 服务端声明顺序**，全部限定在当前配置内。
- 串行尝试（156-164）：成功即 `preferred[kind]=base` **并持久化**（159）→ 成功线路自动「粘住」为下次首选；`recordHealth(base,kind,ms,true)`。
- 失败（160-163）：AbortError 直接抛；其余记健康后换下一条；**带业务码且非 5xx 的 ServiceError 立即抛，不算线路故障**（162 行注释：「Authentication, payment and other business denials are not line failures.」）→ 会员/登录/试看限制**永远不会**触发数据线路漂移。
- 全失败 → `'没有可用数据线路'`（165）。
- `recordHealth(url,kind,ms,ok,error)`（167）：按 `(url,kind)` 保留一条 `{url,kind,ms,ok}`；失败时追加 `code` 与 `failureLabel(error)`（9-28 把 -1001/503/证书错误翻译成中文短语）。**只在内存**（`this.health=[]`，46 行），不落盘；设置页直接读 `c.health`。
- 接口与线路类别的映射：home/channel/collection/detail/episodes → `'cache'`（168-177）；search/play → `sessionRequest` → `'logic'`（175、178、141-143）；login/anonymous → `'logic'`（179、181）。**即：片库/详情/选集走 cache 线，搜索与 `/vod/episodePlayUrl` 走 logic 线。**

## 2. 播放线路（playSources）

### 2.1 关键更正：这三站没有 playerList → playSources 的转换点

- `detail()` 就是一行透传（site-api.mjs:176）：`request('/v2/vod/detail.capi',{vodId:id},'cache',signal)`；`requestAt` 里 `decodeResponse`（31-37：先 base64→UTF8 试 JSON，失败才用 `responseKeys[index===1]` 做 AES-CBC/PKCS7）→ `unwrap`（38-41：`code!==200` 抛 ServiceError）→ 原样返回。**服务端 `detail.capi` 的 payload 本身就是标准契约**，顶层带 `playSources`，条目带 `siteId/name/total/list/episodeVodId`。
- App 侧唯一的「转换」是防御性兜底：`if(!Array.isArray(d.playSources))d.playSources=[]`（app.mjs:750）；随后渲染（684）、选集（751）、原生快照（821）都直接消费。
- 任务提到的 `playerList` 转换点确实存在，但在**另一个适配器**：`yqk-api.mjs:118-119`（一起看/青柠 TV）把 `d.playerList.map(...)` 映射成 playSources。**对这三站不适用。**
- 跨线路同集识别的特殊规则也点名了这三站：`playback.mjs:83-87`「The first three legacy catalogs issue a different episode ID and URL for every playback line, without publishing any cross-line media identity」。所以跨线只按**标题集数**对齐：`matchingEpisode`（playback.mjs:46-55）把「第01集/第1集」归一化，`samePlaybackTimeline`（70-107）在无 `timelineId/mediaId` 时退化为「数字相等 / 标题相等 / 地址集合相交」。

### 2.2 线路条目的字段语义（均由服务端 `detail.capi` 下发）

| 字段 | 含义 | 消费点 |
| --- | --- | --- |
| `siteId` | 该站后端里的「播放源/线路」标识 | `episodes` 请求参数（site-api.mjs:177）；线路健康键（player-controller.mjs:5-6）；原生快照（app.mjs:812）；「上次可用」标记（app.mjs:684） |
| `name` | 线路显示名 | 线路卡片/下拉（app.mjs:675、684） |
| `total` | 该线路总集数 | 与 `list.length` 比较决定是否懒加载（app.mjs:751；playback.mjs:35、167） |
| `list` | 选集数组 `{id,title,...}`，可为空 → 懒加载 | 同上；条目若带 `open:true` 与自带 playUrls 可跳过 `play()`（playback.mjs:18） |
| `episodeVodId` | 该线路的「剧集实体 id」，作为 `episodes` 请求的游标（缺省 0 = 从头取） | site-api.mjs:177 |
| `selected` | 服务端默认线路 | 首选线路（app.mjs:750） |
| `preview` | 试看线路 | 排序时除当前线路外排除（player-controller.mjs:43）；`isPreviewPlayback`（app.mjs:611）；试看不续播（player-controller.mjs:53-60） |

### 2.3 episodes() 按线路取选集

`episodes(id,source,signal)`（site-api.mjs:177）= `GET /v2/vod/episodes.capi?vodId=<id>&siteId=<line.siteId>&episodeVodId=<line.episodeVodId||0>`，走 **cache** 线。调用时机：`loadEpisodes` 仅当 `line.list` 为空或长度 < `total`（app.mjs:751）；播放/恢复路径同样按此条件补拉（playback.mjs:35、167）；手动换线先 `loadEpisodes` 再对齐集数（app.mjs:1350-1352）。

`preferredPlaybackSiteId` 只是 client 实例上的**内存**字段（唯一写入点 playback.mjs:188，成功播放后写入），不持久化 →「上次可用线路」只在本次运行内有效；持久化的是线路健康 `sanyuan:lineHealth`（app.mjs:19、1070、1075）。

## 3. 播放地址（playUrls）

### 3.1 调用与入参

`play()`（site-api.mjs:178）→ `sessionRequest('/vod/episodePlayUrl', params, signal)`（141-150）→ `request(path, params, 'logic', signal)`，**默认 GET**。唯一调用点 `playback.mjs:18`：

```
client.play({vodId, siteId: line.siteId, episodeId: episode.id}, signal)
```

GET 参数自动补 `os=webapp&appId&userLevel`（site-api.mjs:51）；头部带 `os/appId/appVersion/package/channelId:c1/deviceId/deviceCreatedAt/st:2/ts/sign/Referer`（54）；登录态再加 `userId` + `x-token`（55）。

### 3.2 返回结构与最终进 playUrls 的字段

`urlsFrom`（playback.mjs:5）兼容四种形状：**数组** / `{playUrls:[...]}` / `{urls:[...]}` / `{url:"..."}`（单条）。每条经 `playbackURLs`（model.mjs:63）`{...entry, url: safeHTTPS(entry.url)}` 过滤，**只保留 https**（model.mjs:2）。客户端真正会用的条目字段：

- `url`（必需）；
- `name`（备用地址下拉与诊断，app.mjs:675、764）；
- `headers`（与默认 `Referer: site.origin/` 合并，playback.mjs:6-9；条目可用 `referrerPolicy:'no-referrer'` 关闭 Referer）；
- `preview`（试看标记 → 不续播、不自动跨线，app.mjs:611、player-controller.mjs:43/53）；
- `warmPlaylists`（不是服务端字段；验证 HLS 后回填给原生播放器，playback.mjs:150-157、app.mjs:1098-1102）。

### 3.3 单条还是多条？有没有清晰度列表？

- **条数由服务端决定**，客户端最多取前 4 条（`state.playURLs=result.urls.slice(0,4)`，app.mjs:1082；恢复也只遍历前 4，app.mjs:991）。这些是**同一集、同一线路的备用地址**（UI 文案「当前集备用地址」，app.mjs:675），**不是清晰度档位**。
- **播放顺序**：m3u8 优先于其它（playback.mjs:10-16），再按验证通过顺序。
- **没有服务端清晰度列表**：`playQualityLabel/playBandwidth` 是后台验证时从 HLS master 的 `#EXT-X-STREAM-INF`（`RESOLUTION` + `BANDWIDTH` → 4K/1080p/720p/高码率）解析出来的（playback.mjs:115-159），只用于诊断与自动选最高码率子流（`variants[0]`），**不是用户可选菜单**。
- 每个候选都会验证：HLS 用 GET 读清单，直链用 HEAD（容 405/501），Content-Type 为 html/json 判为「网页冒充媒体」（playback.mjs:140-147）。缓存地址失效（403/404/410）且 `episode.open` 或复用了首播地址时会 `refresh` 重取一次（playback.mjs:187）。

## 4. 鉴权与限制

### 4.1 游客 anonymous

- 播放与搜索走 `sessionRequest` → `ensureSession`（site-api.mjs:132-140）：无 config 先 bootstrap；无 `user.id`/`user.token` 时 `POST /user/anonymous`（181；`apiVer: v2`，58），并发去重（`guestPending`），成功后 `saveSession('guest')` 写入 Keychain vault（128-131）。
- 会话恢复（124-127）：`schema:1` 记录恢复 kind；旧记录按 `bindLogin/bindPhone/bindEmail/bindAccount` 全 false/0 判为 guest。
- 登录：`POST /user/loginAccount`（179），`sessionKind='account'`。三站未声明 `supportsAccount:false`，设置页展示登录表单（app.mjs:584）。

### 4.2 签名与 x-token

`buildRequest`（49-60）：`HmacSHA1('METHOD|path|query|ts|session|', signKey)` 作 `sign`；`session` 串固定为 `appId&deviceCreatedAt&deviceId&st=2[&userId]`；headers 见 54 行；GET 业务参数进 query（56），非 GET 走 JSON body（57-59）；有 token 才加 `userId` + `x-token`（55）。

→ **三站 signKey 完全相同**（sites.json:13 / 88 / 163 都是 `a1id2db7ced05pwnc323gezxyb`），`initKey/initIV/responseKeys/assetKeys` 也逐字节相同（sites.json:14-75、89-150、164-225）——同一套协议、同一批镜像；**站点身份由 `appId`（kkdy / ncat / hkan）+ `version` 区分**（52、54 行），品牌片库由服务端按 appId 决定。

### 4.3 40401 重试

`sessionRequest`（141-150）：**只有** `code===40401` 且 `sessionKind==='guest'` 且 `this.user` 未被并发替换时，才重试一次——丢掉 user、重新 `ensureSession`（重新申请游客）、重放同一请求（146-148）。注释明确：账号会话不自动续，VIP 拒绝不重试。这是游客 token 失效的唯一自愈路径。

### 4.4 401/403 如何变成 ServiceError，与 authorizationFailure 的关系

两条路径：
1. HTTP 非 2xx 且 body 不可解码 → `ServiceError('线路返回 HTTP '+status, status)`（site-api.mjs:63）；
2. HTTP 2xx 但业务 `code!==200`（或非 2xx 但 body 可解码）→ `ServiceError(data.message||..., data.code||status)`（64、39）。

之后：`request()` 认定业务拒绝、**不换线路**立即抛（162）；`playback.mjs` 的 `resolveFirstCandidate`/`resolvePlayableEpisode` 对 `ServiceError` 直接 rethrow、不试其它线路（42、189）；App 层 `recoverPlayback` 用 `authorizationFailure(message)`（app.mjs:954，正则含 `unauthori[sz]ed|forbidden|HTTP 401/403|401|403|权限|授权|会员|付费|登录|账号|账户`）判定，命中就**中止一切自动恢复**并提示「原站返回了权限或账号限制，请按原站提示处理。」（978、1002、1006-1008），不再换备用地址、不再跨线。

→ 关系是：**ServiceError 携带的是码；authorizationFailure 是 App 层按「错误文案」做的策略判定**。两者叠加的结果：401/403 或含会员/登录字样的拒绝被当作**账号级失败**，而不是线路失败，从而禁止换源。

### 4.5 其它限制点

- `preview` 线路：排序时除当前线路外被排除（player-controller.mjs:43）；试看不续播、不自动跨线（app.mjs:611；player-controller.mjs:53-60）。
- 自动恢复预算：同一集 90 秒总时限（app.mjs:984）；Web 端 `restarts<3`、跨线 `crossLineRestarts<2`（app.mjs:970）；原生端由 `native.authorizeRecovery(context, crossLine, attemptID)` 裁决（app.mjs:959-973）。跨线还须通过 `samePlaybackTimeline`（app.mjs:1011、playback.mjs:38/169）。

## 5. 换源能力边界

### 5.1 镜像级（启动入口）

**能**
- 3 镜像自动轮换（超时 7s / 网络 / 5xx / 配置损坏），上次成功入口优先；
- 手动指定（设置页「启动入口」→ `useBootstrapOrigin`，app.mjs:1371-1376），立即重取配置并刷新当前页；
- 逐镜像真实测速（`probeBootstrapOrigin`，app.mjs:399-406），支持「切到最快」（app.mjs:1372）；
- 持久化 `sanyuan:<id>:bootstrapOrigin`。

**不能**
- 不能自定义/新增镜像（`setBootstrapOrigin` 白名单，85-88；清单上限 8 条 https 源站，source-contract.mjs:66-73）；
- 4xx/403 不换镜像（site-api.mjs:118 直接抛）；
- 镜像**不承载业务流量**：所有接口都发往 config 下发的 `urls.cache/logic`（151-166），镜像只负责取配置 → 换镜像改变的是**线路表的来源与新鲜度**，不是当次请求的出口；
- 换镜像会换掉整张线路表 → per-kind 手动偏好若不在新表里自动失效（81-84、154）。

### 5.2 数据线路级（cache / logic）

**能**
- 每个 kind 独立首选、独立持久化（`sanyuan:<id>:apiOrigin:cache|logic`）；
- 自动降级：首选 → 持久化 → 配置顺序，直到成功（153-166），成功即粘住；
- 手动指定 / 切到最快（app.mjs:1364-1370 → site-api.mjs:77-80），两 kind 互不影响；
- 测活（`/heartbeat.check`，6s）。

**不能**
- 不能输入任意 origin（必须在当前 `config.urls[kind]` 内，否则 `ServiceError`）；
- 不能禁用某条线、不能自定义顺序（只能靠首选 + 失败自动前移）；
- 站点只下发 1 条时 UI 直接不可切换（app.mjs:382）；
- 业务拒绝（会员/付费/登录/试看）不会因为换线路而消失：site-api.mjs:162、playback.mjs:42/189、app.mjs:978 三处短路；
- cache/logic 的划分由**服务端配置**决定，客户端无法把某个接口改到另一类线路上跑。

### 5.3 播放线路 / 地址级

**能**
- 在 `playSources` 内换线（线路卡片 `play-source`，app.mjs:1345-1358），保留当前集（标题对齐 + 时间轴校验），对不上就提示重选（1355）；
- 自动跨线恢复：按健康分排序（`orderLinesByHealth`，player-controller.mjs:40-51，前 5 条、排除试看），受 90s / 3 次 / 跨线 2 次预算约束；
- 同线路内换备用地址（最多 4 条，m3u8 优先）；
- 线路健康持久化 `sanyuan:lineHealth`（app.mjs:19、1070、1075），键 `siteId:line.siteId`（player-controller.mjs:4-7）。

**不能**
- 不能新增/导入线路；线路集合完全由服务端 `detail.capi` 决定；
- 不能跨站自动换源：播放失败只在本站 `playSources` 内轮换；kkapp→ncat 是站点级手动动作（`act:'source'`，app.mjs:1218）；
- 没有清晰度菜单（无服务端清晰度列表）；
- 无法证明同一时间轴时不允许强制跨线（只能按标题数字/标题相等/地址集合相交，playback.mjs:70-107）。

## 6. 按站差异（全部来自 sites.json，代码零分支）

| 项 | 可可影视 kkapp | 网飞猫 ncat | 好好看 happ |
| --- | --- | --- | --- |
| id / name | sites.json:3-4 | 78-79 | 153-154 |
| version（→ `appVersion` 头；签名 session 串不含 version） | 2.5.16（:5） | 2.5.31（:80） | 2.5.24（:155） |
| origin | a.kkapp06.com（:6，443） | a.napp03.com:51111（:81） | a.happ3.com:51111（:156） |
| bootstrapOrigins（首项=自家 origin） | kkapp06→napp03→happ3（:7-11） | napp03→kkapp06→happ3（:82-86） | happ3→kkapp06→napp03（:157-161） |
| appId / package | kkdy（:12） | ncat（:87） | hkan（:162） |
| signKey / initKey / initIV | 相同（:13-15） | 相同（:88-90） | 相同（:163-165） |
| responseKeys（AES-CBC index 1） | 相同（:16-22） | 相同（:91-97） | 相同（:166-172） |
| assetKeys 1-10 | 相同（:24-75） | 相同（:99-150） | 相同（:174-225） |
| sourceSha256（配置指纹；Web 运行期只做格式校验 source-contract.mjs:77-79，不计算摘要） | :23 | :98 | :173 |
| 端口 | 443 | 51111 | 51111 |
| allowInsecureOrigin / provider | 均未声明 | 均未声明 | 均未声明 |

差异如何影响换源：
1. **启动镜像集合完全相同**，仅顺序不同 → 三站镜像级能力一致；任一站的镜像都能取到配置。
2. **appId + version 不同** → 请求头与签名会话串不同（site-api.mjs:51-55），服务端按品牌下发不同线路表/片库/权限；客户端不感知，因此三站实际 `cache/logic` 条数与域名是否一致**只能实测**。
3. **端口不同**（51111）→ `validAPIOrigin` 不限制端口（3-8），不影响可选性。
4. `sourceSha256` 三站不同只是配置内容指纹不同，不影响运行期换源。

## 7. 共性结论

1. **换源分三层且相互正交**：启动镜像（取配置）→ 数据线路（cache/logic，所有接口出口）→ 播放线路/地址（内容源）。改一层不影响另一层；UI 也分三块（数据节点 app.mjs:576、播放线路 684、备用地址 675）。
2. **「能换什么」由服务端配置决定**：镜像清单来自 sites.json（本地静态），线路清单来自 appInit，播放线路来自 detail。客户端只做**白名单校验 + 健康排序 + 同集对齐**，从不臆造入口。
3. **业务拒绝是硬边界**：40401 游客自愈一次；其余 401/403/会员/试看一律短路，不换线、不换节点、不重试（site-api.mjs:118、162；playback.mjs:42、189；app.mjs:978/1008）。这是三站共同「不能换源」的部分。
4. **健康数据两层、都不跨站共享**：数据线路健康在内存（site-api.mjs:167），播放线路健康落 localStorage（`sanyuan:lineHealth`），键均含 siteId。
5. **三站是同一后端的三种品牌**（同 signKey / 同加密材料 / 同三镜像），换源能力只差镜像顺序与 appId/version；对用户而言真正的「换源」是换站点，站内只能换镜像、数据节点、播放线路、同集备用地址四件事。
6. 对汇总报告的输入：这三站的**数据线路级**换源是 8 站中最完整的一档（3 镜像 + 服务端下发多线路 + 逐 kind 手动锁定 + 测速 + 持久化）；但**地址深度只有单层多条备用地址**，清晰度靠客户端解析 HLS 推断；跨线依赖标题对齐（无 timelineId），正是 `playback.mjs:83-87` 点名的「前三个老片源」特例。
