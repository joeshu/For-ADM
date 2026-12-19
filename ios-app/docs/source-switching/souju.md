# 搜剧AI（souju）换源能力研究

> 只读研究，未修改仓库任何文件。代码根：`Web/`。`souju-api.mjs` 实际 157 行（18989 B）。下文 `file:line` 均指该目录下文件。

**结论先行**

1. **数据线路：单节点，无节点级换源。** sites.json 里 souju 只有 `origin` + `protocol.signingKey`，没有 `bootstrapOrigins`、没有 `protocol.apiOrigins`；`raw()` 永远打 `site.origin`（souju-api.mjs:46）。签名串不含主机名、密钥全站唯一（sites.json:302），**不存在"按节点变化"的签名**。source-contract 只要求 `protocol.signingKey`（source-contract.mjs:13）⇒ 该适配是「网页公开协议 + 匿名访客」，不是 App 客户端复刻，多节点切换在设计上就没留位置。
2. **播放线路：** detail 用**第 1 集**的 `line_options` 生成线路卡：`auto 智能直连` 固定第一，其后按 `lineKey` 去重、**保持原站返回顺序——souju 没有 lineOrder**（任务描述中的 lineOrder 实为 kanju 的机制，kanju-api.mjs:209；souju-api.mjs:142-143 无任何排序）。`auto` 不是选线算法：play() 把该集**全部直连线路地址**都返回、按 URL 去重（souju-api.mjs:151-152），挑选交给 App 层（m3u8 优先 + 健康分 + 先播后验）。
3. **地址深度：不是单地址（L4 深度 ≠ 1）。** auto = 该集全部直连线路地址；命名线路 = 同 lineKey 的全部条目；按 URL 去重后 1..N 条，App 最多保留 4 条作「当前集备用地址」。
4. **去重规则：** `lineKey = playback_source_id || id || provider_id || ''`（souju-api.mjs:14）。**同名不同源不会合并**（id 不同即不同卡）；唯一边界是两条线路这些 id 字段全缺（lineKey 都成 `''`）时会并成一张卡。被 lineKey 合并掉的同 key 地址在 play() 时按 URL 重新聚回，播放层不丢地址。
5. **换源边界：** 只暴露「免登录 + HTTPS + 可直接播」的直连线路；会员线、需二次解析线（ticket/parse）整体丢弃，**没有 kanju 式取票解析兜底**。失败时 App 层依次：同线备用地址 → 跨线（健康序 + 同集时间轴校验）→ 90 秒止损；用户可手动换线、换备用地址、换季/版本、重试或换站点。

---

## 1. 数据线路与鉴权（Q1）

### 1.1 只有一个 API 节点

- `sites.json:295-304`：souju 条目 `origin: https://ai.baipiaozhe.com`（:298）、`version: web-2026-11-02`（:299）、`protocol` 仅 `signingKey`（:301-303）。
- **无 `bootstrapOrigins`、无 `protocol.apiOrigins`**。对照：kkapp/ncat/happ 各有 3 个 bootstrapOrigins（sites.json:7-11/82-86/157-161）；kanju 有 3 个 apiOrigins（sites.json:313-317），yqk/qntv 各 11 个（sites.json:238-250、264-276）。
- 请求固定单源站：`raw()` 的 URL 恒为 `this.site.origin+path`（souju-api.mjs:46）；bootstrap 不探节点，`config.urls` 只有一条 origin（souju-api.mjs:91：`urls:{cache:[this.site.origin],logic:[this.site.origin]}`）。
- 健康记录只记这一个 origin 且仅供诊断（souju-api.mjs:46 成功/失败各记 cache+logic）。对照：yqk 按 base 逐个记（yqk-api.mjs:52-53）；kanju 成功写 `preferredOrigin`、失败进 `badOrigins` 60 秒冷却（kanju-api.mjs:83-85）——souju 没有这类节点池/轮换。
- **结论：L1 数据线路级换源不存在。** 能换的"源"只有 App 站点级（切整个片源站：app.mjs:1218 `act==='source'`，持久化 `sanyuan:site`）。

### 1.2 source-contract 必需字段表说明什么

- `source-contract.mjs:10-15` PROVIDER_FIELDS：souju 只要求 `['protocol.signingKey']`（:13）。
- 校验循环 `source-contract.mjs:81-88`：仅检查这些字段存在非空；`*Origins` 类字段才做数组/去重/格式校验（:84-86）。
- `apiOrigins` 是可选增强：`source-contract.mjs:90-98` 仅"若存在"才校验（≤32 条、https、无路径）。souju 没有该字段 ⇒ 契约层就没有多节点概念。
- 含义：souju 适配走**原站网页自身的公开请求协议 + 匿名访客身份**（souju-api.mjs:22-24 注释明述），只需一把 HMAC 钥；不需要 appId/appKey/客户端版本/多源清单。这也解释了 version 是 `web-2026-11-02` 这类快照串（sites.json:299）。
- 适配器装配：`source-clients.mjs:9` 注册 `souju:SoujuClient`；`:13-15` 按 `site.provider` 实例化并通过 `assertSourceClientContract`（source-contract.mjs:126-169；统一方法表在 :5-8，缺一即抛）。

### 1.3 签名（signingKey）如何派生鉴权头

- 前置：缺 `signingKey` 直接报「搜剧AI接口配置缺失，请更新 App」（souju-api.mjs:43）。
- 待签串（souju-api.mjs:44）：
  `HMAC-SHA256(method + "\n" + path + "\n" + timestamp + "\n" + nonce, signingKey)`
  - `method`：body 为 undefined 即 GET，否则 POST（:44）
  - `path`：**含查询串的完整路径**（如 `/v1/feed/home?scope=public&…`，:101），且须先过 `^/v1/`、无 CRLF/#、≤16000 校验（:41）
  - `timestamp`：`Date.now()` 毫秒字符串；`nonce`：CryptoJS 16 字节随机 hex（:44）
  - `signingKey`：sites.json:302 的 64 位 hex 全局唯一钥
- 派生头（souju-api.mjs:45）：`x-ai-movie-timestamp`、`x-ai-movie-nonce`、`x-ai-movie-signature`，并带 `Accept/Content-Type/Origin/Referer`（Referer=origin+"/"）。
- **签名是否按节点变化：不会，也无从变化。** 待签串只含 method/path/ts/nonce，不含 Host/Origin；密钥全站唯一、无 per-node 密钥表；且只有单节点。即使未来加 apiOrigins，同钥签名对各节点等效——但当前代码没有多节点路径。
- 第二层 = 匿名访客会话：`POST /v1/users/anonymous`（body `anonymous_id:'web_'+deviceId`，souju-api.mjs:61）→ `Set-Cookie: ai_movie_session=…`（提取 :12；会话 `{schema:2,cookie,expiresAt}` :62，有效期取 `expires_at`，缺失兜底 3600000ms=1 小时）→ 请求带 `Cookie`（:45、:70）；会话存原生 vault（:55 读、:63 写）；401 且 code 含 session 时静默续会话重放一次（:71-74）。**不支持登录**（:155 抛 403 ServiceError；`supportsAccount:false` 见 :91）。
- 协议漂移检测：401 且 code 含 `signature` → 「搜剧AI请求协议已更新，请更新 App」（:49）。

---

## 2. 播放线路：detail 的 playSources 构造（Q2）

### 2.1 线路卡从哪来（souju-api.mjs:140-147）

- detail 先拉 `/v1/catalog/<raw>`（:141），再 `allEpisodes` 拉全部选集（:141；分页实现 :124-135，100/页、总集数上限 10000）。
- **线路卡取自"第 1 集"的解析结果**：`const lines = episodes.length ? await this.resolve(raw, episodes[0], signal) : []`（:142）。
- `directLine` 六道过滤（:15）：`minimum_user_level<=0`、`!resolve_required`、`resolved!==false`、`resolve_mode!=='parse'`、`url_kind!=='resolve_ticket'`、HTTPS。
- `lineKey` 去重（:142）：`[...new Map(direct.map(l=>[lineKey(l),l])).values()]`——首见保留、保持原站数组顺序。
- 组装（:143）：
  - 第 0 张：`{siteId:'auto', name:'智能直连', total:episodes.length, list:episodes}`
  - 其后每条：`{siteId:lineKey(line), name:mediaLine(line).name, total:episodes.length, list:episodes}`
  - 名字 = `display_label || label || provider_name || '直连线路'`（mediaLine :19）；每张卡共用同一份全集列表。
- **修正任务描述**：souju 适配器**没有 lineOrder、没有排序**；顺序 = 原站 `line_options` 返回顺序。任务里"排序 lineOrder"是同族 kanju 适配器的机制（kanju-api.mjs:209 `...values()].sort(lineOrder)`），不能套到 souju。App 层另有一套健康分排序（§4.2），那不是 lineOrder。

### 2.2 play() 里「智能直连」的语义（souju-api.mjs:149-153）

- :150 按 `siteId` 找 source、按 `episodeId` 找集；
- :151 `lines = (await this.resolve(raw, episode)).filter(directLine)`；`chosen = siteId==='auto' ? lines : lines.filter(l=>lineKey(l)===siteId)`；
- :152 按 `line.url` 去重、全部转 `mediaLine` → `{playUrls:[...]}`。
- 所以 **auto = "该集所有直连线路的地址全返回"**，不做挑选。真正"智能"在 App 层：
  - 起播快路径 `resolveFirstCandidate`（playback.mjs:26-45）：按 `orderLinesByHealth` 顺序跨线路取第一条有地址的线路，`matchingEpisode`（playback.mjs:46-55）+ `samePlaybackTimeline`（playback.mjs:70-107）保证同集；
  - 地址级 m3u8 优先（playback.mjs:10-16）；
  - 先播后验（app.mjs:1150、1156），后台验证发现死线即换（app.mjs:1087-1127）。
- 边界：线路卡集合以第 1 集为准。只出现在后续集的线路 UI 看不到（但 auto 仍能播到）；第 1 集有而当前集没有的线路，play() 抛「此集暂未提供当前直连线路，请切换同集的其他线路」（:151）。

---

## 3. 播放地址：resolve()/play() 的完整结构（Q3）

### 3.1 resolve() 三步（souju-api.mjs:136-139）

1. **重拉分集页**：`episodePage(raw, episode.pageOffset||0)`（:137）。allEpisodes 只保留 `{id,title,open:false,pageOffset}`，**不缓存 token**（:130），所以每次播放都要现取 fresh token；
2. **`GET /v1/playback/resolve/<fresh.token>`**（:138；api→raw 且 body undefined ⇒ GET，见 :44）；
3. **校验** `data.current_episode.id === episode.id` 且 `line_options` 为数组（:138），返回 `data.line_options`。

### 3.2 每集每条线路返回几条地址

- **不是单地址（L4 深度 ≠ 1）。** 条数 = 该集 `line_options` 中匹配条目经 URL 去重后的数量：
  - auto：该集**全部**直连线路条目（souju-api.mjs:151-152）；
  - 命名线路：**同 lineKey 的全部条目**（:151-152）；
  - `playUrls` 可为 1..N 条——多条即同集同线路的备用地址，UI 出现「当前集备用地址」下拉（app.mjs:675，`playURLs.length>1` 时）。
- App 侧上限：最多保留 4 条（app.mjs:1082 `result.urls.slice(0,4)`；后台验证补地址也只补到 4 条，app.mjs:1099）。
- 新鲜度：分集 `open:false` 恒成立（:130）⇒ playback.mjs:18 永远走 `client.play()` 重新取址，不复用旧 URL。

### 3.3 headers 怎么带（mediaLine，souju-api.mjs:16-19）

- 每条地址独立携带 `line.headers` 的**清洗副本**：
  - key 限 `^[A-Za-z0-9-]+$`、值须字符串且无 CR/LF；
  - **丢弃** `cookie / authorization / host / content-length / connection`（:17）；
- `line.userAgent` 单独转成 `User-Agent`（:18）；
- `referrerPolicy:'no-referrer'`（:19）→ `mediaHeaders`（playback.mjs:6-8）对该标记**不加 Referer**，只透传清洗后的 headers。播放请求是"裸头"：原站明确给出的头 + UA，不带站点 cookie。
- 所有地址强制 HTTPS（safeHTTPS，:15/:19）。

---

## 4. 线路去重与排序（Q4）

### 4.1 lineKey 规则（souju-api.mjs:14）

`lineKey = String(line.playback_source_id || line.id || line.provider_id || '')`

- 三级回落，最后落到空串。
- 两处用途：detail 线路卡的 siteId（:143）；play() 选线过滤（:151）。

### 4.2 排序

- **适配层无排序**（无 lineOrder，§2.1）：顺序即原站返回顺序。
- **App 层自动换源顺序** = `orderLinesByHealth`（player-controller.mjs:40-51）：
  - 序 = [当前线, preferred（上次可用）, 其余]（:42），过滤 preview 与 excludedLines（:43）；
  - 其余按健康分降序（:45-49），只取前 5（:50）；
  - 健康分 = 成功率 + 低延迟加分 − 5 分钟内最近失败 0.5 罚分（:9-19）；记录为 EWMA 平均延迟（recordLineOutcome :21-38）。
- 使用点：起播快路径（playback.mjs:29）、恢复引擎（playback.mjs:163）、跨线恢复（app.mjs:1009）。

### 4.3 unique 去重对换源体验的影响

- detail 去重按 lineKey（:142，Map 首见保留）：
  - **同名不同源不会合并**——只要 `playback_source_id/id/provider_id` 有一个不同，lineKey 不同，两张卡各自存在；
  - 真正会合并的情况：这些 id 字段**全部缺失**（lineKey 都成 `''`）→ 多条并成一张卡（首见保留）。此时 name 仅取自 display_label/label/provider_name（:19），同名只是显示层巧合。
- **合并不等于丢地址**：play() 对命名线路按 lineKey 过滤，会把同 key 的全部 `line_options` 条目找回，再按 URL 去重（:151-152）；auto 更是直接扫全部直连地址。⇒ UI 少一张卡，播放层仍有全部地址。
- 条数上限在 App 侧（4 条），不在适配器。

---

## 5. 换源边界：智能直连失败与用户动作（Q5）

### 5.1 哪些线路根本不会出现

- `directLine`（:15）直接丢弃：
  - 会员/等级线（`minimum_user_level>0`）；
  - 需二次解析线（`resolve_required` / `resolve_mode==='parse'` / `url_kind==='resolve_ticket'`）；
  - 已标记失效（`resolved===false`）；
  - 非 HTTPS。
- **souju 没有 kanju 式取票解析兜底**（kanju-api.mjs:227-237 会 POST `/v1/playback/resolve-line` 把 `resolve://` ticket 解析成 media）⇒ 原站只给票/解析线时，souju 侧没有可播线路。
- 权限类错误（souju-api.mjs:47-50）：402「此线路的原站额度不足」、403「原站暂未开放此资源或账号权限不足」、401 会话失效；402/403/429/401 判定为 denial → `ServiceError`。App 层 `authorizationFailure` 命中后**终止自动换线**，直接提示按原站处理（app.mjs:978、1006-1008、1012）。

### 5.2 智能直连失败时的连锁行为

1. **play() 无直连线路** → 抛「此集暂未提供当前直连线路，请切换同集的其他线路」（:151）。若第 1 集就无 direct，`playSources` 仍会拼出 auto 一张卡（:143 无条件拼），UI 不空但点了报这句。
2. **起播阶段**：`resolveFirstCandidate` 跨线路逐个试（playback.mjs:31-43），全败 → `MediaError('暂未找到可用的同集线路。…')`（playback.mjs:44）→ app.mjs:1157 显示 playError。
3. **播放中断**：`recoverPlayback`（app.mjs:975-1013）三阶段：
   - 同线备用地址两两并行验证，先通过先播（:988-1004）；
   - 跨线路：`orderLinesByHealth`（:1009）→ 逐线补选集、`matchingEpisode` 对齐、`samePlaybackTimeline` 校验（:1011）→ 命中即 `playEpisode(at,{automatic:true})`；
   - 同一集首次失败起 **90 秒总时限**（:983-984），到点停手；全败文案「当前线路已中断，已尝试同线备用地址。…请手动切换线路并选集。」（:1012）。
4. **后台验证换线防抖**：每集最多 2 次（app.mjs:1112-1115）；被放弃线路记入 `failedLines` 防回切（:1116）；toast「当前线路验证失败，已切换到可用线路」（:1119）。
5. **频控边界**：429 触发全局 30 秒冷却（:42、:48），冷却期内换线请求同样直接 429——换源风暴会有明显感知。
6. **请求边界**：单请求 16 秒超时（:35，超时报 :37「搜剧AI请求超时，请重试」）；响应 base64 JSON 解码失败报「搜剧AI响应格式已变化」（:10）；>12MB 拒收（:10）。

### 5.3 用户可做的动作

- **换线路**：详情页线路卡（app.mjs:684 `data-act="play-source"`）或播放工具栏「切换播放源」下拉（app.mjs:675）。手动换线尽量保留当前集：`matchingEpisode` 对齐 + `samePlaybackTimeline` 校验（app.mjs:1345-1357）；无法确认时间轴时 toast「无法确认这条线路与当前集使用同一时间轴，请重新选择集数。」（:1355）。
- **换同线备用地址**：「当前集备用地址」下拉（app.mjs:675；`choosePlayLine` app.mjs:1014-1025，切地址重新 verifyMedia，失败再进 recoverPlayback）。
- **重试**：失败 notice 的「重试播放」（app.mjs:678 文案、app.mjs:1361 `act==='retry-play'`）。
- **换季/版本**：seasons 卡（app.mjs:683）；souju detail 把 `variants||seasons` 过滤 `has_playback!==false` 后映射（souju-api.mjs:144）——同影片 ID 族里的另一套目录，等价于换一条内容源。
- **参考「上次可用」标记**：线路卡上 preferredPlaybackSiteId 显示「· 上次可用」（app.mjs:684）；播放成功的线路自动记录（playback.mjs:188），下次进详情优先选中（app.mjs:750）。
- **换站点**：跨站换源只能靠 App 顶部站点切换（app.mjs:1218，持久化 `sanyuan:site`）；souju 内部没有第二个站点/节点可换。
- **不支持**：登录/账号（souju-api.mjs:155）——"换会员线"这条路在 souju 不存在。

---

## 6. 对 App 层换源引擎的含义（供 8 站汇总）

- souju 属「多地址、单节点、单协议」型：L1 无节点可选；L2 线路数 = 第 1 集直连线路数（可变）；L4 每集每线路 1..N 条 ⇒ **同线备用地址是主要韧性来源**，跨线是第二层。
- 与 dyls（每集恰好 1 条、无同线备用）相比，souju 的恢复引擎第一阶段就有牌可打；与 kanju（有取票解析、可多跳）相比，souju 少一跳失败点，但原站只给票/解析线时会整集真空。
- 上层坑位：① 线路卡集合取自第 1 集，只出现在后续集的线路卡看不到（auto 仍覆盖）；② id 字段全缺时 lineKey='' 会把多线路并卡（§4.3）；③ 429 冷却全局限流，自动恢复连续换线会撞上；④ 静默签协议更新（401+signature）意味着 signingKey 更新必须发版/更新配置。
