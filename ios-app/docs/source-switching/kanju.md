# 看剧AI（kanju）换源能力研究

> 只读研究，未修改仓库任何文件（`git status` 干净）。代码根：`Web/`。
> `kanju-api.mjs` 实际 244 行（24,257 B）。验证：`node --test tests/kanju-api.test.mjs` → 6/6 通过；另用只读探针 `probe-kanju.mjs`（本 workspace）实测 21 个场景，下文标「探针 Sn」处均为实测输出。
> 换源分四层：**L1 数据线路**（3 个 API 域名）→ **L2 播放线路**（auto/直连/取票三类卡）→ **L3 取票解析**（resolve-line）→ **L4 播放地址**（1~3 条/集）。

---

## 1. 数据线路（L1）

### 1.1 节点清单与来源
- `sites.json:306-325`：kanju 条目，`origin: https://ai.kanju25.com`（:309），`protocol.apiOrigins = [ai.kanju25.com, kanju.ai, kanju25.com]`（:313-317），`signingKey`（:318）、`clientName 'dianyingtiantang-frontend'`/`clientVersion '1.0.0'`/`buildVersion`/`protocolVersion`/`userAgent`（:319-323）。source-contract 要求 kanju 必备这六个字段（source-contract.mjs:14）。
- 构造时合并去重：`this.origins = [...new Set([site.origin, ...(protocol.apiOrigins||[])])]` 只留 https（kanju-api.mjs:36）→ **恰好 3 个节点**（origin 与 apiOrigins[0] 相同）。

### 1.2 顺序降级，不是竞速
- `api()`（kanju-api.mjs:66-89）：`candidates = [preferredOrigin, ...origins] 去重 → 过滤被隔离节点 → slice(0,3)`（:70），然后 **`for` 串行逐个试**（:72-87）。单请求超时 8s（network，:56-60）。与 yqk 的 3 路竞速（yqk-api.mjs:45-60）形成对照——kanju 是「首选优先 + 顺序 failover」。
- 探针 S1：节点1 返回 503 → 实际请求顺序 `ai.kanju25.com → kanju.ai`，成功者成为新的 `preferredOrigin`；S3：三个节点全 503 → 依次打满 3 次，最终抛「看剧AI线路暂时不可用（HTTP 503）」（:78/:88）。
- 最坏时延 ≈ 3 × 8s = 24s（无 yqk 那种「全批失败」的批间推进）。

### 1.3 apiOrigins(kind) / setPreferredAPIOrigin：支持手动选线，但不是「按 kind」的
- `setPreferredAPIOrigin(kind, origin)`（kanju-api.mjs:41-44）与 `preferredAPIOrigin(kind)`（:45）**已覆写**：校验 kind ∈ {cache,logic} 且 origin ∈ this.origins，否则 ServiceError「此数据线路不属于当前片源」（探针 S7 实测两条校验都拦截）。
- **apiOrigins(kind) 没有覆写**，继承基类（site-api.mjs:76，读 `config.urls[kind]`）；kanju 在 bootstrap 里把 `config.urls = {cache: this.origins, logic: this.origins}` **两个 kind 填同一份 3 节点**（kanju-api.mjs:116，探针 S1 实测两 kind 均为 3 条）。
- 后果1：设置页「片库数据节点 / 搜索与鉴权节点」两组显示相同的 3 个域名（app.mjs:413/576），**两组的选择共享同一个 `preferredOrigin`**——在任一组选一个，两组都指向它（:43 同时写 preferred.cache/logic）。
- 后果2：`this.preferredOrigin` 被 api() 成功时改写（:83）但**不落盘**；只有手动选择才持久化到 `storage['sanyuan:kanju:preferredOrigin']`（:43，构造时 :38 恢复）。即「自动收敛到最快节点」不跨启动，重启后回到配置顺序（除非用户手动选过）。
- App 层接线：canChooseAPIOrigin 要求 >1 节点且可设（app.mjs:382）→ kanju 为 true；「切到最快/手动选」走 app.mjs:1364-1370 → 适配器 `setPreferredAPIOrigin`；「节点测速」= 逐节点 `GET {origin}/heartbeat.check` 6s 超时（app.mjs:393，注意这是**无签名的探测端点**，与正式签名接口的可用性不完全等价），且 cache/logic 两组会各测一遍（同 3 个 URL 共 6 次请求，app.mjs:389-397）。

### 1.4 失败语义分叉（哪些换线、哪些不换）
| 情况 | 行为 | 出处 |
|---|---|---|
| 网络错误/8s 超时 | 换下一节点，隔离 60s，记健康✗ | kanju-api.mjs:55-60/:85 |
| 响应解不开/结构不对（base64→JSON） | 换下一节点，健康✗ | :11/:79/:82 |
| **HTTP ≥500** | 换下一节点 + 隔离 60s，**不写健康记录**（诊断页显示「未检测」） | :78；探针 S19 实测 health 里只有成功节点 |
| 其他非 2xx（可解码，如 404/400） | 换下一节点（普通 Error 继续跑），健康✗ | :80/:84-85；探针 S6：`ai.kanju25.com(404) → kanju.ai` 成功 |
| **HTTP 429** | 不换线；`cooldownUntil=now+30s` **全局冷却**，期间任何请求直接抛 ServiceError 429（连请求都不发） | :68/:76；探针 S4：第二次调用 0 次请求直接抛 |
| **HTTP 401/403** | 不换线，ServiceError（401「签名校验失败，请更新 App」/403「暂未开放此资源」） | :77；探针 S5a/S5b：只打 1 次 |
| 业务错误（body 里 error/success:false） | 不换线，ServiceError（服务端 code/message）；body 里 429 同样触发 30s 冷却 | :81 |

- 与文档一致：「主域名故障时只对网络错误和服务端 5xx 尝试备用域名；签名拒绝、权限拒绝和限流不会触发换身份或重复请求」（docs/kanju-source.md:21）。

### 1.5 健康记录与隔离
- 健康：`recordHealth(origin,'cache',ms,ok)` + `'logic'` 双份（:83/:85），基类按 url+kind 覆盖式去重（site-api.mjs:167）→ 最多 6 条（3 节点×2 kind），供设置页展示 ms/✕/○（app.mjs:576）。
- 隔离：`badOrigins.set(origin, now+60000)`（:78/:85），是**纯内存**（不持久化，重启清零）；全部节点都被隔离时回退为全量重试（:70 `healthy.length?healthy:ordered`；探针 S20：隔离过期后首选节点被重新启用并清除隔离）。
- 签名全节点恒一（一个 signingKey，不含主机名，:63），说明 3 个域名是同一后端的 3 个入口，换线只增加可达性，不增加内容面。

---

## 2. 线路体系（L2：auto / 直连 / 取票）

### 2.1 directLine 与 ticketLine 的判定（kanju-api.mjs:14-15）
- **直连线** `directLine(line)`（:14），六条全满足：① `minimum_user_level<=0`（:13）② `!resolve_required` ③ `resolved!==false` ④ `resolve_mode!=='parse'` ⑤ `url_kind ∈ {m3u8, mp4}`（忽略大小写）⑥ `safeHTTPS(url)` 非空（仅 https 可播，model.mjs:2）。
- **取票线** `ticketLine(line)`（:15）：① `minimum_user_level<=0` ② `url_kind==='resolve_ticket'` ③ `url` 形如 `resolve://...` 且 ≤8192 字符、无 CRLF。
- 两类互斥（url_kind 不同）；**会员线（minimum_user_level>0）、待解析线、parse 模式线、HTTP 线、非 resolve:// 的取票线全部静默丢弃**，连「卡」都不会出现（测试同样断言 会员线路 不出现，tests/kanju-api.test.mjs:114）。若第 1 集的 line_options 全不合格 → playSources 为空，详情页提示「这条线路暂无选集」（app.mjs:684）。

### 2.2 lineKey 去重 + lineOrder 排序
- `lineKey = provider_id|play_from|url_kind`，三段全空时退回 id/label（:12）。同 key 多条按 Map 首见保留（:209），**去重发生在排序之前**；同名不同源（provider_id 不同）不会合并。
- `lineOrder`（:16-21）：`selected` 降序 → `default_priority` 降序 → `preference_weight` 降序 → `url_kind==='m3u8'` 优先。

### 2.3 sourceFor(key,name,type)：siteId 生成规则（kanju-api.mjs:210）
- `type==='auto'` → siteId 固定 `'auto'`（名称「智能直连」，仅当 direct/tickets 非空才建卡，:211）。
- 直连/取票卡 → `'kanju_' + SHA256(lineKey).slice(0,24)`（24 个 hex，96 bit）。
- 撞号兜底：`'kanju_'+SHA256(key).slice(0,20)+'_'+n`（n=1,2,…）——96 bit 前缀实际不可能自然相撞，**这是防御性死代码**，实测正常卡的 siteId 都是 24 位（探针 S8：`kanju_b6c98d64ec56e19b9f8816e7` 等）。
- 卡内容 `{siteId, name, total: episodes.length, list: episodes, playMode: type}`；**`playMode` 全仓库无人读取（死字段）**，类型信息真正存放在 routes 表。

### 2.4 routes 与 `_kanjuRoutes`（L209-223）
- `routes: Map<siteId, {key, type}>`（:210）随建卡写入，再以 **不可枚举属性** 挂到 detail 对象上：`Object.defineProperty(out,'_kanjuRoutes',{value:routes})`（:217），并放进 `this.details` LRU（12 部，:217）。
- 作用：siteId 是哈希，本身不含语义；`play()` 只拿 siteId 来查 `{key,type}`（:223），才能在本集 line_options 里按 `key`（lineKey 找同一条线）+ `type`（决定直连播放还是取票）复现线路。detail 缓存被逐出后 `play()` 会重拉 detail（:221），routes 随之重建；routes 丢失时抛「看剧AI播放线路已更新，请重新打开详情」（:224）。
- **线路卡来自第 1 集**（detail 时 `firstLines = resolve(raw, episodes[0])`，:208）：后面每集的 line_options 可能不同步——这正是 L232 错误的来源（§4）。

### 2.5 所有卡共用同一份全集
- 每张卡的 `list` 都是同一个 `episodes` 数组引用（:210），`episodes()` 只是从 detail 里取出来返回、**不发任何网络请求**（:219；探针 S15：newCalls=0）。kanju 没有「每线路独立集数」概念（对比 dyls 的 /movie_addr/list）。
- 对 App 层的意义：`resolvePlayback` 前补拉 episodes 的逻辑（playback.mjs:35/167）对 kanju 是空转；跨线匹配 `matchingEpisode`/`samePlaybackTimeline`（playback.mjs:46-107）因为两线列表对象相同而恒成立——**kanju 跨线换源不存在「对不齐集」的风险**。

---

## 3. 地址与取票（L3/L4）

### 3.1 resolve()：本集线路刷新（kanju-api.mjs:197-202）
1. `episodePage(raw, episode.pageOffset)`：`GET /v1/catalog/{variant}/episodes?limit=200&offset=`（:183）——**为了找一集要拉整页最多 200 条**。
2. 找到该集行，校验 `page.variant_id===raw` 且 `row.token` 合法（:199）。
3. `GET /v1/playback/resolve/{episode_token}?view=compact`（:200）——**每次播放都重新取**，token 仅存内存（:32-33 注释；tests/kanju-api.test.mjs:116 断言不落盘）。
4. 防串集：`data.current_episode.id !== episode.id` → 抛「看剧AI返回了其他集的播放线路」（:201；探针 S21 实测）。返回 `line_options`。

### 3.2 play() 三种路径（kanju-api.mjs:220-240）
每次 `play()` 无论哪条线都先走一遍 resolve()（:223）→ **每次播放至少 2 个签名请求**（episodes 页 + resolve）。

- **auto（智能直连）**（:225-230）：
  - 直连候选：全量 line_options 过 `directLine` → 按 lineKey 去重 → `lineOrder` 排序 → **取前 3 条**（:226）直接 `mediaLine` 返回（:227）。名字用线路 label（:29）。
  - 一条直连都没有 → 取票候选：`ticketLine` 过滤 → 排序 → **取前 3 条**，逐条「取票」：`POST /v1/playback/resolve-line?view=compact`，body `{ticket}`（ticket = `line.url` 去掉 `resolve://` 前缀，:228-229）；返回的 `resolved.line` 若 `minimum_user_level>0` 或非 https 则**静默跳过**。全失败 → 抛「看剧AI此集暂未返回可用的 HTTPS 线路」（:230）。
  - 探针 S9：4 条直连 → 恰好 3 条；S12：仅 2 条取票线 → 2 条解析成功的地址，顺序按 lineOrder。
- **命名直连卡**（route.type==='direct'）：本集 options 里按 key 找到且仍满足 directLine → **恰好 1 条地址**（:233）。
- **命名取票卡**（route.type==='ticket'）：按 key 找到且仍满足 ticketLine → POST resolve-line 取**恰好 1 条**（:234-237）；返回媒体不合规（会员级/非 https）→ 抛「看剧AI解析线路未返回可用的 HTTPS 媒体地址」（:236；探针 S13）。

### 3.3 每集每线地址数（L4 深度）
| 线路 | 每集地址数 | 说明 |
|---|---|---|
| 智能直连 auto | ≤3（直连优先；无直连则 ≤3 条解析地址） | kanju-api.mjs:226/:228 |
| 命名直连卡 | 1 | :233 |
| 命名取票卡 | 1 | :237 |
- App 层保留上限 4 条备用地址（app.mjs:1082 `slice(0,4)`），验证时一次验 3 条（playback.mjs:176）→ **auto 是 kanju 唯一的「同线多地址」来源**；命名线永远单地址。
- 取票请求把 ticket 放在 POST body，绝不进 URL（探针 S11：`ticketInURL:false`；tests/kanju-api.test.mjs:142 同断言）。

### 3.4 「取票」阶段与票据失效
- 取票 = `POST /v1/playback/resolve-line?view=compact`，把第 1 阶段 resolve 拿到的 `resolve://ticket` 换成真媒体地址（docs/kanju-source.md:15）。所以是**两阶段**：先 resolve 换 line_options（含票据），需要时再 resolve-line 换媒体 URL。
- 票据只在当次播放请求内存中存在（:32-33）；**适配器不做票据重试/续期**，因为它从不缓存票据——每次播放都重新 resolve 出新票据。
- 票据真失效的表现：resolve-line 返回业务错误 → api() 抛 ServiceError（:81）→ 本次 play 失败；App 层恢复会**重新走 play() → 重新 resolve → 新票据**（playback.mjs:18/187 refresh 路径触发重解析），无需专门的重试逻辑。

### 3.5 mediaLine 的头清洗（kanju-api.mjs:22-30）
每条地址独立组头：白名单 header 键、剥 cookie/authorization/host/content-length/connection、UA 单带、name 取 label。所以地址可携带线路指定的 Referer/UA，但不会泄漏会话类头。

---

## 4. 失败语义

### 4.1 「看剧AI此集未提供所选线路，请切换同集线路」（kanju-api.mjs:232）的精确触发条件
前提：siteId 对应的 route 存在（:224 已通过）且 route.type ≠ 'auto'（auto 走 :225 分支，永不触发 232）。此时：
本集 `resolve()` 返回的 `line_options` 里，**找不到任何 lineKey === route.key 的线路**（:232）。典型成因：
1. 服务端在这一集没有下挂该线路（线路逐集动态，卡面来自第 1 集）；
2. 线路的 `provider_id|play_from|url_kind` 变了 → lineKey 变了 → 同名线也认不出（名字只是显示，不参与匹配）；
3. 第 1 集是预告/花絮、正集线路不同。
注意：如果 key 找到了但**资格变了**（比如这一集该线变会员线/变成 HTTP/变成待解析），走的是 :239「看剧AI此线路当前不可用，请切换同集线路」（route.type==='direct' 但 directLine 不成立，:233 落空；探针 S17 实测）或 :236（取票线解析结果不合规）。

### 4.2 play() 全部错误清单
| 文案 | 触发条件 | 类型 | 出处 |
|---|---|---|---|
| 看剧AI此线路未找到所选集 | detail 里没有该 siteId 卡或该集不在列表 | Error | :222 |
| 看剧AI播放线路已更新，请重新打开详情 | `_kanjuRoutes` 里查不到该 siteId（缓存被逐出后重拉的正常年内罕见） | Error | :224 |
| 看剧AI此集暂未返回可用的 HTTPS 线路 | auto：直连 0 条且取票全不合规/为空 | Error | :230 |
| **看剧AI此集未提供所选线路，请切换同集线路** | 命名卡：本集 options 无该 key | **Error** | :232 |
| 看剧AI解析线路未返回可用的 HTTPS 媒体地址 | 命名取票卡：resolve-line 返回的媒体是会员级或非 https | Error | :236 |
| 看剧AI此线路当前不可用，请切换同集线路 | 命名卡：key 在但资格不符（变会员/变 parse/变 HTTP 等）| Error | :239 |
| 此影片中未找到所选集，请刷新选集 | 本集 token 缺失 | Error | :199 |
| 看剧AI返回了其他集的播放线路 | resolve 串集保护 | Error | :201 |
| ServiceError（401/403/4xx 业务码/429 冷却中） | 数据线路层鉴权/限流/业务拒绝 | ServiceError | :76/:77/:81/:68 |

### 4.3 与 App 层自动换线的配合
- **普通 Error 可恢复**：起播快路径 `resolveFirstCandidate`（playback.mjs:26-45）对每条线调 `client.play(...)`，普通 Error 只记 `last` 继续换线（:42 只重抛 AbortError/ServiceError），最多按健康序试 5 条线（player-controller.mjs:40-51 `orderLinesByHealth` slice(0,5)），全败才抛「暂未找到可用的同集线路。+具体原因」（:44）。**所以 L232 的「请切换同集线路」绝大多数情况下被 App 层自动消化**，用户看到的是无感换线或最终聚合错误；App 详情页也明说这一行为（app.mjs:684 route-help）。
- **ServiceError 立即终止**：ServiceError 直接穿透该轮换线（playback.mjs:42/:189，媒体地址校验阶段同理 :180）。属于「权限/协议/限流」类，换线无意义（文档口径 docs/kanju-source.md:21）。
- **播放中断恢复** `recoverPlayback`（app.mjs:975-1013）：先同线备用地址（:991-996，从 playURLs 取，最多 4 条、两两并行验证）→ 再跨线（:1009-1011，健康序 + 匹配集 + 时间轴校验）→ 90 秒总时限（:984）、网页端恢复 ≤3 次且跨线 ≤2 次（:969-971）；后台验证每集最多主动换线 2 次（app.mjs:1094-1130）。
- **权限类判定是「文本匹配」而非错误类型**（app.mjs:954 正则：`unauthori[s]ed|forbidden|HTTP 401/403|(?:401|403)\b|权限|授权|会员|付费|登录|账号|账户`）。对 kanju 的具体后果：
  - 命中（终止全部自动恢复，:978/:1008）：「HTTP 403」类媒体错误文案、或含「权限/会员」的文案；
  - **不命中**：403 的「看剧AI暂未开放此资源」（:77）、429 的「看剧AI请求过于频繁，请稍后重试」（:76/:81）都不含关键词——前者会继续走换线尝试（最终还是换不出去），后者在 30s 冷却期内连试都是秒失败；
  - 「签名校验失败，请更新 App」（401）文案里没有 401/403 字样，同样不命中 authorizationFailure；但它作为 ServiceError 已在解析阶段直接终止本轮换线，不会进入 recoverPlayback，所以不命中也不影响结论。
  - 这是一个可量化的边界：**ServiceError 在适配器/媒体层是硬终止，而 app.mjs:954 的字符串宽限只能靠文案命中，kanju 的中文文案不命中时不拦截跨线尝试**。
- 起播阶段（playEpisode）解析失败只把 message 展示给用户，不触发 recoverPlayback（app.mjs:1157）。

---

## 5. 换源边界（kanju 自己换不了什么）

1. **3 节点只提升「可达性」不提升「覆盖面」**：同一 signingKey、不含主机名的签名串、同一套 client 头（:63-64），三个域名是同一后端的门牌。数据线路级换源≈「重试另一扇门」，内容/线路清单不变。
2. **线路清单逐集动态且只探测第 1 集**：线路卡以第 1 集的 line_options 为准（:208）。「这集恰好多了一条线」适配器感知不到；「第 1 集有、本集没有」落 L232（靠 App 层换线兜底）。
3. **只暴露 0 级（免登录）线路**：directLine/ticketLine 都要求 `minimum_user_level<=0`（:14/:15），`supportsAccount:false`（:116），login 直接抛 403「适配器使用公开目录接口」（:242）→ **会员线路永远换不出来，没有「登录解锁」的备选路径**。
4. **取票是额外的单点依赖**：命名取票线完全依赖 `/v1/playback/resolve-line` 的可用性；直连站没有这一跳，kanju 多一个失败点，但换来「官方解析」这类原站兜底源。auto 只有在**直连全空**时才用取票兜底（:226-229），优先级上直连 >> 取票。
5. **429 全局冷却会冻结一切**：30 秒内所有请求（含 App 层自动换线触发的播放解析）都被 :68 直接拒绝——换源在这一分钟内「集体失效」，用户看到的就是限流文案。
6. **5xx 隔离对诊断不可见 + 不持久化**：5xx 只进 badOrigins 不进 health（:78；探针 S19）→ 设置页对刚 503 的节点显示「○ 未检测」，误导排查；badOrigins/自动收敛的 preferredOrigin 都在内存（:83 无 setItem），重启后坏节点（若仍是首选）会被再试一次才隔离。
7. **每次播放固定 2 个签名请求**（episodes 页 + resolve），auto 无直连时再加最多 3 次 resolve-line；App 层 5 线快路径最坏可放大到 10+ 请求——换源频繁时对接口压力和 429 风险都高于单地址站。
8. **HTTPS-only**：所有最终地址强制 https（model.mjs:2 + :14/:229/:236 三处校验），http 源直接丢弃，不作降级。

---

## 6. 验证记录
- `node --test tests/kanju-api.test.mjs` → 6/6 pass（签名、分类、长 ID、卡面/票据不落盘、auto 2 条、403 不重试）。
- 自建只读探针 `probe-kanju.mjs`（workspace 内，未触碰仓库）21 个场景全部符合预期：顺序降级/隔离/回收（S1-S3,S20）、429 冷却（S4）、401/403 不换线（S5）、404 换线（S6）、手动选线与越权拦截（S7）、卡面与 siteId/routes（S8）、episodes 零请求（S15）、auto 前 3（S9）、命名直连 1 条（S10）、取票 POST+票据不进 URL（S11）、auto 取票兜底（S12）、会员媒体拦截（S13）、L232（S16）、L239（S17）、传输层健康记录（S18）、5xx 健康缺口（S19）、串集保护（S21）。
- `git status --porcelain` 为空，仓库未被修改。
