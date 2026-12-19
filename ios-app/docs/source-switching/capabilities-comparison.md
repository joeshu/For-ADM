# 8 站换源能力对比

> 汇总自 5 张研究父卡（全部只读，各父卡 git status 均为空，未改仓库）：
> 代码根 `Web/`，文中 file:line 以实际文件为准。父卡间冲突一律以代码为准，修正项见 §6。

## 0. 统一术语与全站共用的 App 层引擎

**换源四层**：L1 数据线路（API 入口域名池）→ L2 播放线路（详情页线路卡 playSources）→ L3 清晰度/取票解析（如有）→ L4 播放地址（每次 play 返回的可播 URL 条数）。

**App 层自动恢复引擎（8 站共用，与适配器正交）**：
- 中断恢复 `recoverPlayback`（app.mjs:975-1013）：C1 同集备用地址两两并行验证、先通过先播（≤4 条，app.mjs:991-1006）→ C2 跨线（`orderLinesByHealth` 前 5 条，player-controller.mjs:40-51；同集 `matchingEpisode` + 时间轴 `samePlaybackTimeline` 校验，playback.mjs:46-55/70-107）→ 90s 总预算（app.mjs:983-984）、起播重启<3、跨线≤2（app.mjs:969-970）、后台验证每集主动换线≤2（app.mjs:1112-1115）。
- 起播快路径 `resolveFirstCandidate`（playback.mjs:26-45）：逐线 play，**普通 Error 记 last 继续换线，ServiceError 直接 rethrow 终止本轮**（:42）。
- `authorizationFailure` 按文案正则判定（`/权限|授权|会员|付费|登录|账号|账户|HTTP 401|403/i`，app.mjs:954），命中即恢复全面停止（app.mjs:978/1006-1012）。
- 站点级换源一律手动：`act==='source'` 持久化 `sanyuan:site`（app.mjs:1218），8 站均无跨站自动换源。

---

## 1. 对比总表

| 站点 | 数据节点（数量/选择/降级策略） | 线路来源与命名 | 地址深度（每集几条） | 特殊机制 | 主要限制 |
|---|---|---|---|---|---|
| **可可影视 kkapp** | 3 启动镜像自助轮换（site-api.mjs:67-75,101-115，7s/入口，4xx 不换 :118，持久化 `sanyuan:id:bootstrapOrigin`）+ 服务端下发 cache/logic 双组数据线路；降级序 内存首选→持久化→服务端顺序（:153-154）、成功粘住+持久化（:159）、手动锁定（:77-80）、可测速（app.mjs:387-407） | 服务端 `detail.capi` **原生即标准 playSources**（site-api.mjs:176，无转换点）；siteId/episodeVodId/selected/preview 全由后端定 | **1~4 条**同级备用地址（app.mjs:1082 上限 4），m3u8 优先（playback.mjs:10-16） | 游客 anonymous 会话+HmacSHA1 签名+x-token（site-api.mjs:49-60）；40401 仅游客单次重试（:141-150）；镜像只取配置不承载流量 | 无清晰度列表（靠 HLS master 推断，playback.mjs:115-159）；跨线只能按「第N集」标题对齐（playback.mjs:83-87）；会员/登录类拒绝三层短路禁换源 |
| **网飞猫 ncat** | 同 kkapp（同后端三品牌，代码零分支），差异仅镜像顺序 自家→kkapp06→happ3（sites.json:82-86） | 同 kkapp | 同 kkapp | 同 kkapp；appId=ncat | 同 kkapp |
| **好好看 happ** | 同 kkapp，镜像顺序 自家→kkapp06→napp03（sites.json:157-161） | 同 kkapp | 同 kkapp | 同 kkapp；appId=hkan | 同 kkapp（端口 51111 不影响 validAPIOrigin） |
| **一起看 yqk** | **11 条**静态 https 域名（sites.json:238-250），**3 路并发竞速**：批 3+3+3+2、12s/请求、先成者胜+abort 兄弟+持久化首选（yqk-api.mjs:44-64）；手动选择 cache/logic 同步（:22-25）；冷启动 baseUrlList.js 动态发现为保险丝、当前永不触发（:65-71） | `playerList`→`playSources`（yqk-api.mjs:118-119）；siteId=`vodPlayerKind:index`，name=playerName；数量服务端定、可变；**无 preview 标记** | **恒 1 条**（epDetail `canPlay===true` 过滤+`defaultSelect` 选清晰度后单 playUrl，:127-133）→ L4 深度=1，地址失效只能换线 | 全仓唯一竞速引擎；base64 JSON+MD5 参数签名（:29-33）；非空清单首轮 post 失败自动重试一轮（:73） | 公开访问无会话（anonymous/login 均 403，:135-136）；鉴权/业务拒绝立即止损不换线（:59/:13）；单地址、无同线备用 |
| **青柠TV qntv** | 同 yqk 100% 共码（同一 `YqkClient`，source-clients.mjs:9,13-15）；11 条 apiOrigins 与 yqk **同值同序**（sites.json:264-276）→ 两站共享同一 API 域名池 | 同 yqk | 同 yqk（恒 1 条） | 同 yqk；差异仅 origin/appId/appKey/version | 同 yqk |
| **电影猎手 dyls** | **无**。单 origin 硬编码（`buildRequest` 忽略 `_base`，dyls-api.mjs:57-59；config.urls.cache/logic 均单条 :99；sites.json:279-293 无 bootstrapOrigins/apiOrigins）→ `canChooseAPIOrigin` 恒 false（app.mjs:382），只有站点级 | `play_from[].code` 即 siteId（dyls-api.mjs:142，name 仅显示）；选集按线 `/movie_addr/list` 拉（:146），play() 每次重拉（:152）；无 selected → 默认第 0 条 | **恒 1 条**（:159）；needsDylsParsing 链（parseUrl > need_to_parse/player_need_to_parse > !ready_to_play，:15-19）→ `/movie_addr/parse_url` 带 `refresh:1` 现签地址，**重试即换一次签名** | `open:false` 恒走 play()（:137；playback.mjs:17-18）；请求头白名单+禁 CR/LF+`player_user_agent`（:45-52）；无 Referer 则 `no-referrer`（:159） | 单点+单地址；401/403 或文案含 登录/授权/会员/付费/权限 → ServiceError（:77/:84）→ App 文本正则命中**终止换线**：单线路会员限制被升格为账号级失败；媒体 403 也被误判（playback.mjs:114） |
| **搜剧AI souju** | **无**。单节点（souju-api.mjs:46 硬编 site.origin；:91 config.urls 单条）；契约只要求 `protocol.signingKey`（source-contract.mjs:13）→ 设计上就没留多节点位置 | 第 1 集 `line_options` 的直连线（souju-api.mjs:142-143）；`auto`「智能直连」第一 + lineKey 去重（`playback_source_id丨id丨provider_id`，:14）；**无排序**（=原站返回顺序，souju 无 lineOrder） | **1..N 条**：auto=该集**全部**直连线路地址按 URL 去重（:151-152）；命名线=同 lineKey 全部条目；App 上限 4（app.mjs:1082） | 网页公开协议+匿名会话（ai_movie_session cookie，vault schema2，401 静默续期重放 :71-74）；HMAC-SHA256 三头签名 `x-ai-movie-*`（:44-45）；媒体头清洗+`no-referrer`（:16-19） | 只暴露**免登录+HTTPS+可直接播**的直连线：会员线/取票线整体丢弃、**无取票解析兜底**（对比 kanju-api.mjs:227-237）；单节点无降级；**429 全局 30s 冷却**（:42/:48）；线路卡只看第 1 集 |
| **看剧AI kanju** | **3 域名**（ai.kanju25.com/kanju.ai/kanju25.com）**顺序降级、非竞速**（kanju-api.mjs:66-89：for 串行、8s/请求、slice(0,3)、最坏 ≈24s）；badOrigins 60s 隔离纯内存（:78/:85）；≥5xx 换线但**不写健康**（:78）；手动锁定已覆写（:41-44，cache/logic 共享一个 preferredOrigin）；自动收敛不落盘（:83 无 setItem） | 第 1 集 `line_options`（:208）；`auto` + `kanju_<sha256[0:24]>`；lineKey=`provider_id丨play_from丨url_kind`（:12）；**直连/取票双体系**（:14/:15）；排序 selected→default_priority→preference_weight→m3u8（:16-21）；所有卡共用同一份 episodes（:210/:219 零请求）→ **跨线永不失配** | **auto ≤3 条**（直连优先取前 3；无直连则取票解析 ≤3）；命名直连 1、命名取票 1（:226-237）；每次播放 ≥2 个签名请求（episodes 页 :183 + resolve :200） | **双阶段取票**：resolve 得票 → `POST /v1/playback/resolve-line`；票仅内存、不缓存不重试、每次播放重取（:32-33）；**429 全局 30s 冷却**（:68/:76）；串集保护（:201）；L232/L239 缺线保护 | 3 域名是同一后端（单 signingKey、签名不含主机名）→ 只买可达性不买覆盖面；只暴露 level-0 线、无登录路径（:116/:242）→ 会员线永远换不出；卡面来自第 1 集 → 后续集缺线（L232）；403「暂未开放此资源」**不命中** App 权限正则 → 徒劳换线烧预算 |

---

## 2. 分站要点

### 2.1 可可影视（kkapp，sites.json:3-76）
- 三站共用无 provider 的基类 `SiteClient`（source-clients.mjs:13-15），换源三块 UI 正交：数据节点（app.mjs:576）/播放线路（:684）/备用地址（:675）。
- **L1 镜像 + 数据线路双层**：镜像 `[自身 origin,...bootstrapOrigins]` 去重（site-api.mjs:67-75），上次成功入口排第一（:101-102）、7s 超时（:106-107）、成功持久化（:115）、4xx/403 不换镜像直接抛（:118）；bootstrap 成功后 `config.urls.cache/logic` 成为可手动选的数据线路，`setPreferredAPIOrigin` 仅允许 cache/logic 且必须白名单内（:77-80）。
- `request()` 降级序 = 内存首选 → 持久化首选 → 服务端顺序（:153-154），成功即粘住并持久化（:159），`recordHealth` 按 (url,kind) 仅内存（:167）；cache=片库/详情/选集、logic=搜索与 /vod/episodePlayUrl（:168-178）。
- **L2**：`detail()` 透传 `/v2/vod/detail.capi`，服务端原生即标准 playSources（site-api.mjs:176）——App 侧唯一处理是防御兜底 `if(!Array.isArray(...))`（app.mjs:750）；episodes 按线懒加载（app.mjs:751）。
- **L4**：`/vod/episodePlayUrl` 走 logic 线，兼容四种返回形状（playback.mjs:5），https-only（model.mjs:63），上限 4 条备用（app.mjs:1082）；无服务端清晰度菜单，qualityLabel 靠验证时解析 HLS master（playback.mjs:115-159）。
- **鉴权**：游客 anonymous 自动建会话（site-api.mjs:131-140/181）+HmacSHA1 签名+x-token（:49-60）；40401 仅游客单次重试（:141-150）。
- **边界**：业务拒绝三层短路（request :162 不换线 → playback :42/189 直抛 → app.mjs:954/978 终止恢复）；跨线只能按「第N集」标题对齐（playback.mjs:83-87 注释点名）；不能自建镜像、不能禁用单条线路、单条线路站 UI 不可切（app.mjs:382）。

### 2.2 网飞猫（ncat，sites.json:78-151）
- 与 kkapp 逐字节同代码、同后端（signKey/initKey/initIV/responseKeys/assetKeys 完全相同），差异仅 bootstrap 顺序（自家→kkapp06→happ3，:82-86）、appId=ncat、version 2.5.31、origin `a.napp03.com:51111`。
- 换源行为、线路命名、地址深度（1~4 条）、鉴权、限制全部同 §2.1；服务端按 appId 下发各自线路表/片库，客户端零感知。
- 端口 51111 不影响 `validAPIOrigin` 判定；`sourceSha256` 仅格式校验不参与运行期。

### 2.3 好好看（happ，sites.json:153-226）
- 同上，差异仅 bootstrap 顺序（自家→kkapp06→napp03，:157-161）、appId=hkan、version 2.5.24、origin `a.happ3.com:51111`。
- 三站互为镜像意味着：**站点级换源（app.mjs:1218）在这三站之间切换，防的是 appId 级片库/线路表差异，不提供物理后端多样性**。

### 2.4 一起看（yqk，sites.json:230-250）
- **L1 是全仓最激进**：11 条静态 https 域名进入 `post()` 竞速池 `[preferred.cache,...apiOrigins]`（yqk-api.mjs:45），批内最多 3 个并发、批与批串行（:46），11 条 → 3+3+3+2 共 4 批；单请求 12s（:36）→ 最坏 ~48s 报「没有可用的网站数据线路」（:63）。
- 先成者胜：abort 同批其余、`preferred.cache=preferred.logic=胜者` 并持久化 `sanyuan:<siteId>:preferredApiOrigin`（:58）；普通失败不连坐（:56-57）；被同伴胜出而 abort 的不记失败（:53 守卫）。
- 冷启动 `baseUrlList.js` 正则提取 baseApiList 的动态发现只在 apiOrigins 为空时执行（:65-67）——当前 11 条静态清单下**是永不触发的保险丝**；发现项持久化并与静态清单合并、发现项在前（:18-19/:70）。
- **L2**：`playerList` → playSources（:118-119），siteId=`vodPlayerKind:index`，数量可变、无写死上限，**无 preview 关键字**（全文件无该字段）→ 所有线路都参与自动恢复（player-controller.mjs:43 只排 `preview===true`）。
- **L3/L4 薄**：epDetail `canPlay===true` 严格布尔过滤 + `defaultSelect` 否则第一个（:128），app-only 线路即使 metadata 成功也不请求被拒 URL（:129-130）；`playUrl` 单条 + safeHTTPS（:132-133）→ **L4 深度=1**，播放失败只能换线（C1 阶段必然空转）。
- **鉴权**：公开访问，anonymous/login 恒抛 403（:135-136），`supportsAccount:false`（:67/:76）；API 带 Content-Type/Referer/Origin + MD5 排序参数签名（:29-34），媒体请求只带 Referer（:133+playback.mjs:6-9）。
- 鉴权类（operateCode∈{10001,10006,10012} 或文案含 登录/注册/会员/付费/权限/下载APP/客户端限制）抛 ServiceError、其余 businessDenial——两类**立即 abort 全批不换线重试**（:59/:51/:13）。

### 2.5 青柠TV（qntv，sites.json:256-276）
- 与 yqk 100% 共码（同一 `YqkClient`，source-clients.mjs:9，无分站分支），11 条 apiOrigins 与 yqk **同值同序**（:264-276）→ 两站共享同一 API 域名池，租户仅靠 appId/appKey+reqDomain 区分（yqk-api.mjs:29）。
- 换源能力与限制同 §2.4（L1 竞速最强、L4 恒 1）；状态按站隔离（storage 前缀 `sanyuan:yqk:`/`sanyuan:qntv:`，site-api.mjs:44）。

### 2.6 电影猎手（dyls，sites.json:279-293）
- **L1 不存在**：单 origin，三处硬编码堵死——`buildRequest` 忽略 `_base` 恒打 `this.site.origin`（dyls-api.mjs:57-59）、bootstrap 覆写为单入口且 cache/logic 同源（:90-92/:99）、`api()` 覆写后无节点循环（:69-89）→ 基类多节点回退（site-api.mjs:151-166）不生效；UI 关死（设置页单 host 且 disabled，app.mjs:576）。
- **L2**：siteId=`play_from[].code`（:142），`from_code` 是请求参数名、值同 code（:146/:155）；`play_from[].list` 常为空，选集只能靠 `/movie_addr/list` 按线拉（tests/dyls-api.test.mjs:78-79）；play() 每次播放**无条件重拉选集**（:152，App 层懒加载后仍多一次请求）。
- **L4 恒 1 条**（:159 单元素数组）；解析开关链 `parseUrl 非空→不解析；否则 need_to_parse/player_need_to_parse（兼容 1/"true"）；字段全缺→!ready_to_play`（:15-19，「字段缺失不能当作不需要解析」docs/website-playback-investigation.md:52-54）；`refresh:1` 现签（:155）→ **重试=换一次签名地址**，同线稍后重试可能复活。
- `open:false` 恒成立（:137）→ 必走 client.play()（playback.mjs:17-18）；媒体 403/404/410 会换线但**同次不重解析**（playback.mjs:187 对 open:false 不触发 refresh）。
- **鉴权/误杀**：公开访客无 Authorization 头（:60），anonymous/login 均 403（:161-162）；HTTP 401/403 两分支（:74-78）与业务码文案 `/登录|登陆|授权|会员|付费|权限/`（:80-86）都升 ServiceError → App 层 `authorizationFailure`（app.mjs:954）命中即终止换线（playback.mjs:42/:189；app.mjs:978/1008）——**单条线路报「会员专享」即整次起播放弃**，即使别的线路可播；`MediaError('视频线路返回 HTTP 403')`（playback.mjs:114）同样被正则误判为权限。
- 跨线只能按标题数字/标题相等对齐（playback.mjs:91-104），**正片↔抢先版禁止自动对应**（docs/website-playback-investigation.md:63）。

### 2.7 搜剧AI（souju，sites.json:295-304）
- **L1 不存在**：单节点 `https://ai.baipiaozhe.com`（souju-api.mjs:46 硬编；:91 config.urls 单条），source-contract 只要求 signingKey（source-contract.mjs:13）⇒ 网页公开协议+匿名访客，多节点在设计上没留位置；**签名不按节点变化**（待签串 method\npath(含query)\nts\nnonce，不含 Host；密钥全站唯一，:44）。
- **L2**：线路卡取自**第 1 集** resolve 的直连线（:142）；`auto`「智能直连」无条件第 0 卡 + lineKey 去重的命名卡（:143）；**无排序**——顺序=原站返回顺序（souju 无 lineOrder，那是 kanju 的 kanju-api.mjs:209；App 层另有健康分排序）。
- **`auto` 不是选线算法**：play() 把该集**全部直连线路地址**返回、按 URL 去重（:151-152），挑选交给 App（m3u8 优先+健康分+先播后验）；命名线=同 lineKey 全部条目 → **L4 深度 1..N，全站最厚**（App 上限 4，app.mjs:1082）。
- 每次播放现取 fresh token（分集不缓存 token，:130/:137-138）→ 不复用旧地址。
- **鉴权**：匿名会话 `POST /v1/users/anonymous` → ai_movie_session cookie（vault schema2），401+session 静默续期重放一次（:71-74）；401+code 含 signature →「协议已更新，请更新 App」（:49）；不支持登录（:155）。
- **仅暴露直连线**：会员/等级线、resolve_required/parse/resolve_ticket 线、非 HTTPS 线**全部丢弃**（:15），无 kanju 式取票兜底 → 原站只给票/解析线时整集真空。
- **429 全局 30s 冷却**（:42/:48）：冷却期内自动恢复的换线请求同样直接 429；单请求 16s 超时（:35）。
- 失败链：play 抛「此集暂未提供当前直连线路」（:151）→ 起播跨线试（playback.mjs:26-45）→ 中断后同线备用→跨线→90s 止损（app.mjs:975-1013）；权级失败 402/403 终止自动换线（:47-50 → app.mjs:978/1006-1008）。

### 2.8 看剧AI（kanju，sites.json:306-325）
- **L1**：3 域名合并去重（`[...new Set([origin,...apiOrigins])]`，kanju-api.mjs:36）**顺序降级而非竞速**（:66-89 for 串行、首选优先、8s/请求、最坏 ≈24s）；badOrigins 60s 隔离纯内存（:78/:85），全隔离时回退全量重试（:70）；≥5xx 换线**但不写健康**（:78，诊断页「未检测」）；429 不换线、全局 30s 冷却（:68/:76）；401/403/业务错误不换线（:77/:81）。
- `setPreferredAPIOrigin` 已覆写（:41-44），cache/logic **共享同一个 preferredOrigin**（:43 同时写两个 kind）；`apiOrigins(kind)` 未覆写、两 kind 同一份 3 节点（:116）→ 设置页两组显示相同域名；**自动收敛不落盘**（:83 无 setItem；手动选择才写 `sanyuan:kanju:preferredOrigin`，:38/:43）。
- **L2**：直连六条件 / 取票三条件互相排斥（:14/:15），会员线/parse 线/HTTP 线静默丢弃；卡面来自**第 1 集**（:208）→ 后续集可能缺线；`_kanjuRoutes` 以哈希 siteId 查 {key,type}（:210/:217/:223），查不到抛「播放线路已更新」（:224）。
- **所有卡共用同一份 episodes**（:210，`episodes()` 零请求 :219）→ **跨线不存在对不齐集**，这是 8 站中唯一恒成立同集校验的站。
- **L3/L4**：每次播放先 `GET /v1/playback/resolve/{token}` 重取（:200，票仅内存 :32-33）；auto 直连优先取前 3（:226），无直连则取票前 3 逐条 `POST /v1/playback/resolve-line`（:228-229）；命名直连/取票各 1 条（:233/:237）→ **每次播放 ≥2 个签名请求**，取票线再 +1~3 跳。
- **失败语义**：L232「此集未提供所选线路，请切换同集线路」是**普通 Error** → App 自动换线消化（playback.mjs:42 继续换线，最多 5 条）；ServiceError（401/403/业务/429）硬终止本轮；**403「暂未开放此资源」文案不命中** app.mjs:954 正则 → 引擎继续徒劳换线；429 冷却期内换线请求全被 :68 拒绝，90s 预算烧在 429 上。
- **边界**：3 域名同一后端（单 signingKey、签名不含主机名）→ 换节点只防网络不可达；只暴露 level-0 线 + login 抛 403（:242）→ 会员线无解锁路径；取票多一跳依赖 `/v1/playback/resolve-line` 且无票重试。

---

## 3. 横向结论

### 3.1 健壮度：哪站最强、哪站最脆弱

**综合最健壮：可可影视/网飞猫/好好看（三站等价）**——8 站中唯一**每层都有冗余**的组合：L1 有 3 镜像自动轮换+服务端双 kind 数据线路（粘住/手动锁定/测速/持久化四件套，site-api.mjs:67-75/77-80/151-166）；L2 服务端原生多线路带 selected/preview；L4 每集 1~4 条同级备用地址。结构性弱点只有两个：跨线靠标题对齐（playback.mjs:83-87）、业务拒绝三层短路。

**L1 单项最强：一起看/青柠TV**（11 节点 3 路竞速、失败不连坐、鉴权止损，yqk-api.mjs:44-64）——但它们 **L4 恒 1 条是全站最薄**（:133），头重脚轻：数据层几乎打不死，任何一个地址失效却只能跨线，单片单线时直接无解。

**L4 单项最厚：搜剧AI**（每集 1..N 条、auto 聚合全部直连地址，souju-api.mjs:151-152）——但 L1 单节点是硬伤，接口挂了整站挂。

**体系最复杂但自有脆弱面：看剧AI**——auto 多地址+取票兜底+跨线永不失配（共享 episodes）看似全能，实际被三件事拖累：取票线多一跳失败点（resolve-line）、429 全局 30s 冷却冻结一切换线（:68）、每次换线 ≥2 签名请求越换越容易再触发 429；且卡面只看第 1 集（:208），命名线 L232/L239 缺线要靠 App 换线兜底。

**最脆弱：电影猎手**——三条叠加：L1 单点硬编码（dyls-api.mjs:57-59，无任何节点级换源）、L4 恒 1 条（:159，C1 备用地址阶段必然空转）、401/403+权限文案升 ServiceError 后被 App 文本正则命中**提前终止整个自动恢复**（:77/:84 → app.mjs:954）——一条线路报「会员专享」就能放弃整次起播；媒体 403 还会被正则误判为权限（playback.mjs:114）。相对优势仅剩：解析地址现签（refresh:1），重试即换签名，同线稍后重试可能复活。

**站群真相**：8 站实为 **5 个物理后端**——kkapp/ncat/happ 是同一后端三品牌（signKey 等逐字节相同）、yqk/qntv 共享同一 11 域名池且同一 `YqkClient`。站点级换源在这两组内部切换，防的是 appId 级片库/线路差异，**不提供物理多样性**；真正的跨后端换源对只有：{kkapp 组} ↔ {yqk 组} ↔ dyls ↔ souju ↔ kanju。

### 3.2 App 层自动恢复引擎在不同站上的实际效果

| 维度 | 最佳 | 最差 | 依据 |
|---|---|---|---|
| C1 同线备用地址 | souju（1..N 条）、kkapp 系（1~4 条） | **yqk/qntv、dyls 恒 1 条 → C1 必然空转**，预算全押在跨线 2 次上；kanju 命名线同样空转 | app.mjs:991-1006 vs yqk-api.mjs:133 / dyls-api.mjs:159 / kanju-api.mjs:233/:237 |
| C2 跨线对齐 | **kanju 恒成立**（所有卡共享同一 episodes 对象，matchingEpisode/samePlaybackTimeline 恒真，kanju-api.mjs:210/:219）；souju 同样共享全集（souju-api.mjs:143） | kkapp 系只能按「第N集」标题对齐（playback.mjs:83-87）；yqk 仅纯集数标题才生成 timelineId（yqk-api.mjs:11）；dyls 禁止正片↔抢先版（playback.mjs:91-104）→ 对不齐时只能提示用户重选 |
| 提前终止（误杀） | — | **dyls 最严重**：line 级会员文案被升格为账号级失败（dyls-api.mjs:84 → app.mjs:954/978），另有媒体 403 误判（playback.mjs:114）；kkapp 系同样三层短路（site-api.mjs:162） | |
| 漏判（徒劳换线） | — | **kanju**：403「暂未开放此资源」不命中正则 → 引擎在注定失败的线路上烧 90s 预算（kanju 错误文案 vs app.mjs:954） | |
| 全局冷却冻结 | souju（429 冷却 30s，souju-api.mjs:42/:48） | **kanju**（429 冷却 30s + 每次换线 ≥2 签名请求 → 连环 429，kanju-api.mjs:68/:76 + :183/:200） | |
| 换线成本 | yqk 详情可重用缓存（yqk-api.mjs:121/:123） | kanju 每次换线 ≥2 签名请求（取票线 +1~3 跳）；dyls 每次换线重拉选集（dyls-api.mjs:152，App 已懒加载后仍多一倍请求） | |

一句话总结引擎效果差异：**单地址站（yqk/qntv、dyls、kanju 命名线）只能靠换线；取票站（kanju）多一跳失败点且换一次线的请求成本最高；多地址站（souju、kkapp 系）引擎第一阶段就有牌可打；kanju/souju 的 429 冷却会让 90s 预算整体失效。**

### 3.3 鉴权与「禁换」边界（全站共性）

所有站的权限/会员类失败都被设计成**硬边界**，路径不同但殊途同归：kkapp 系三层短路（site-api.mjs:162 → playback.mjs:42/189 → app.mjs:954）；yqk 鉴权/业务拒绝立即 abort 全批（yqk-api.mjs:59/:13）；dyls 文本升 ServiceError（:77/:84）；souju 402/403 判 denial（:47-50）；kanju 401/403/业务错误不换线（:77/:81）。只有 kanju 因文案不命中正则出现「漏判徒劳换线」的反例。此外 yqk/qntv/dyls/souju 均为公开访问或匿名会话、`supportsAccount:false`——**「登录解锁会员线」这条路在 8 站全部不存在**，会员区内容只能换站点。

---

## 4. 对 App 层换源引擎的含义（缺口 → 上层兜底）

1. **单地址站的 C1 空转**（yqk/qntv、dyls 全线；kanju 命名线）：play 恒返 1 条，`recoverPlayback` 的备用地址并行验证阶段（app.mjs:991-1006）注定空转却仍占流程时间。引擎应感知站点地址深度（或直接按「备用地址条数」跳过 C1），把预算倾斜给跨线与手动建议；单片单线时提前给出「换站点」指引而非烧满 90s。
2. **取票失败的错误分级**（kanju）：取票被拒/解析失败当前走业务错误 → ServiceError → `resolveFirstCandidate` 直接终止（playback.mjs:42）。但 kanju 票据每次 play 重取（:32-33/:200），**跨线或重试 play 就能拿新票**——引擎可把「取票类失败」降级为线路级可重试错误，保留这条本可用的恢复路径。
3. **429 冷却对齐**（kanju :68/:76、souju :42/:48）：恢复引擎并不知道冷却窗口存在，90s 预算内的连续换线请求会被全部拒绝。应读取/适配器上报冷却截止时间做退避，避免预算烧在 429 上；kanju 还应感知「换线一次 ≥2 签名请求」的成本，放慢节奏。
4. **`authorizationFailure` 文本正则需结构化**（app.mjs:954）：dyls 的 line 级会员文案被升格为账号级整场终止；dyls 媒体层 403（playback.mjs:114）被误判为权限；kanju 403「暂未开放」反向漏判导致徒劳换线。应改为「错误码+错误来源」的结构化分类，至少区分「媒体地址 403」与「API 权限 403」「线路级限制」与「账号级限制」，line 级限制降级为换线信号。
5. **单数据节点站无 L1 兜底**（dyls、souju）：详情/搜索持续失败时引擎只能撞墙。可在同一片名连续多线失败后主动建议站点级换源（app.mjs:1218 手动路径），或做跨站搜索聚合提示；同时注意 §3.1 的「5 后端」事实——在 kkapp/ncat/happ 之间或 yqk/qntv 之间互切收益有限，建议顺序应指向真正独立的后端。
6. **线路卡集合取自第 1 集的站**（kanju :208、souju :142）：只出现在后续集的线路 UI 与引擎都感知不到。触发 L232 类「此集未提供所选线路」或 souju「此集暂未提供当前直连线路」（:151）时，可对当前集重跑 resolve 刷新线路集合，而非仅提示切换/重开详情。
7. **跨线对齐弱站的对齐失败兜底**（kkapp 系、yqk、dyls）：对齐失败已有提示（app.mjs:1352-1355），但属于被动失败；引擎可在对齐失败时直接列出候选集/候选线供用户一键选择，减少「静默不换」。
8. **会员线硬缺口**：kanju/souju 丢弃会员线、其余站无账号体系——换源引擎永远无法解锁这类内容，不应为其消耗任何恢复预算，直接引导换站点。

---

## 5. 各站能力速查（补：L1 降级策略对照）

| 站点 | L1 策略 | 单请求超时 | 最坏收敛 | 5xx 处理 | 4xx/鉴权处理 |
|---|---|---|---|---|---|
| kkapp/ncat/happ | 镜像 7s 轮换 + 数据线路降级粘住 | 7s（bootstrap 入口） | ≈3×7s=21s（镜像全超时，推算） | 超时/网络/5xx 换下一个 | 4xx/403 不换镜像直接抛（site-api.mjs:118）；业务拒绝不换线（:162） |
| yqk/qntv | 3 路竞速、先成者胜、批 3+3+3+2 | 12s | ~48s | 换批继续（不连坐） | 鉴权/业务拒绝立即 abort 全批（yqk-api.mjs:59） |
| dyls | 无（单点） | 12s | 12s 后直接报错 | 无重试（Error） | 401/403/文案 → ServiceError 终止 |
| souju | 无（单点） | 16s（souju-api.mjs:35） | 16s 后报错 | 无重试 | 401/402/403/429 → ServiceError；429 另加 30s 冷却 |
| kanju | 顺序降级（首选→其余）+60s 隔离 | 8s | ≈24s | 换节点+隔离 60s，**不写健康**（:78） | 401/403/业务不换线；429 全局 30s 冷却（:68） |

## 6. 父卡数据冲突与修正记录（以代码为准）

1. **souju 卡修正**：任务描述称 souju 有「排序 lineOrder」——实际 souju 适配层**无排序**，顺序=原站返回顺序；lineOrder 是 kanju 的机制（kanju-api.mjs:209）。已在 §2.7 按代码修正。
2. **kkapp 系卡修正**：任务要求找这三站的 playerList→playSources 转换点——实际**不存在**：detail.capi 原生即标准 playSources（site-api.mjs:176）；正牌转换点在 yqk 适配器（yqk-api.mjs:118-119）。
3. **行号勘误**（以实际文件为准）：`yqk-api.mjs` 138 行（任务写 139）；`dyls-api.mjs` 164 行（任务写 165）；`kanju-api.mjs` 244 行。
4. 五张父卡对共享机制的引用（recoverPlayback 预算 app.mjs:983-984/970、authorizationFailure app.mjs:954、playback.mjs ServiceError 语义 :42/:189、orderLinesByHealth player-controller.mjs:40-51）**完全一致，无冲突**。
5. 时间性说明：各父卡为完成时刻的代码快照（2026-12-19），仓库此后若有改动需复核。
