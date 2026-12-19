# 电影猎手（dyls）换源能力研究

> **结论先行**：电影猎手**没有数据线路级换源**（sites.json 只给了一个 origin，适配器把 origin 硬编码进请求构造），它能换的只有三层——**播放线路（play_from 的 code）**、**同一线路下的集数**、**稍后重试（地址是现签的）**；再往外一层是**站点级换源**（换整个片源站点，不是换 dyls 内部节点）。而「解析接口报权限」会被当成账号级失败，**直接终止自动换线**。

代码基线：`Web/dyls-api.mjs`（164 行）、`Web/sites.json`（dyls 条目 279-293）、`Web/app.mjs`、`Web/site-api.mjs`、`Web/playback.mjs`。文中 `file:line` 均指仓库内文件。

---

## 1. 数据线路

### 1.1 sites.json 里 dyls 有什么

`dyls` 条目从 `sites.json:279` 开始，到 `sites.json:293` 结束，字段是：`id / name / provider / origin / version / sourceSha256 / protocol`。

- `origin` 只有一个：`https://dyls1.mbxqnb.cn`（`sites.json:283`）。
- `protocol` 里只有加密材料：`publicKey`（RSA）、`signKey`、`aesKey`、`aesIV`、`clientVersion`（`sites.json:286-292`）。
- **没有 `bootstrapOrigins`，也没有 `protocol.apiOrigins`**。对照：其他站点在 `sites.json:7 / 82 / 157` 有 `bootstrapOrigins`，在 `sites.json:238 / 264 / 313` 有 `protocol.apiOrigins`（kanju 甚至是三个 `apiOrigins`，`sites.json:313-317`）。

配置契约本身允许这两个字段存在（`Web/source-contract.mjs:66-107`），只是 dyls 没写。

### 1.2 明确结论：数据线路级换源不存在，只有站点级

三处硬编码把「换数据线路」这条路彻底堵死：

1. **请求永远打到 `this.site.origin`**：`buildRequest(_base, path, params)` 的第一个形参 `_base` 根本没被使用，URL 直接用 `new URL('/api/v1'+path, this.site.origin)`（`dyls-api.mjs:57-59`）。基类的 `requestAt(base,…)` 是按传入 base 拼请求的（`site-api.mjs:61-62`），但对 dyls 而言改 base 无效。
2. **bootstrap 覆写成了单入口**：dyls 自己实现 `bootstrap()`，只请求一次 `/app/config`（`dyls-api.mjs:90-92`），并把 `config.urls.cache` 和 `config.urls.logic` 都设成同一个 origin（`dyls-api.mjs:99`）。基类那套「按 `bootstrapOrigins()` 逐个探测、7 秒超时、失败换下一个」的逻辑（`site-api.mjs:99-123`）对 dyls 完全不生效。
3. **api() 覆写后没有节点循环**：基类 `request()` 会遍历 `apiOrigins(kind)` 做多节点回退（`site-api.mjs:151-166`），而 dyls 的 `api()`（`dyls-api.mjs:69-89`）是单次请求 + 单点健康记录，没有 for 循环、没有备用 base。

于是 `site-api.mjs:76` 的 `apiOrigins('cache'|'logic')` 对 dyls 永远只返回 1 条，`app.mjs:382` 的 `canChooseAPIOrigin`（要求 `length>1`）永远为 false。

### 1.3 UI 层也是关死的

- 设置页「片库数据节点 / 搜索与鉴权节点」（`app.mjs:413`）对 dyls 只列 1 个 host，「切到最快」按钮因为 `selectable=false` 直接 disabled（`app.mjs:576`）。
- 启动入口「测速/切换」区块只在站点**没有 provider** 时才出现：`app.mjs:399`（测速）和 `app.mjs:821`（快照下发）；dyls 有 `provider:'dyls'`（`sites.json:282`），所以整块不显示。
- 即便绕到代码层手动设首选节点，`setPreferredAPIOrigin` 也会因为目标 origin 不在列表里抛 `此数据线路不属于当前片源`（`site-api.mjs:77-79`）；`app.mjs:385` 还有一层兜底抛错「当前片源不支持手动选择数据线路」。

**剩下的唯一「换源」维度是站点级**：顶部片源按钮（`app.mjs:62`）→ `act==='source'` 处理并持久化 `sanyuan:site`（`app.mjs:1218`）；站点清单/描述在 `app.mjs:325-334`（dyls 的文案是 `4K 原画 · 院线大片首发`，`app.mjs:332`）。

### 1.4 请求失败的行为（`dyls-api.mjs:62-89`）

**`request()`（L62-68）**：默认 12 秒超时（L62），外部 signal 会转发 abort（L63-64），超时被归成可读文案 `电影猎手请求超时，请重试`（L65-66），取消则抛 `AbortError`（L66）。**没有任何重试/重发。**

**`api()`（L69-89）** 按失败位置分四种走向：

| 失败点 | 处理 | 行 |
| --- | --- | --- |
| 传输层报错（DNS/连不上/超时） | 对 `cache` 与 `logic` 各记一次失败健康（同一 origin），原样抛出 | L71 |
| 响应体解码失败，但 HTTP 2xx | 直接抛解码错误（`电影猎手返回了未知数据格式，请更新站点配置`，L42）——2xx 不当作网络失败 | L73-74 |
| 响应体解码失败且 HTTP 非 2xx | 记健康失败，消息 `电影猎手请求失败（HTTP n）`；`401/403` → `ServiceError`，其他状态码 → 普通 `Error`（带 `status`） | L74-78 |
| 业务码 `errorCode != 0` 或 HTTP 非 2xx（body 可解码） | 记健康（ok=false），消息取 `data.msg/message`；`401/403` 或文案含 `登录/登陆/授权/会员/付费/权限` → `ServiceError`，否则普通 `Error`（带 `status`/`code`） | L80-86 |
| 响应缺少 `data` 字段 | 普通 `Error('电影猎手响应缺少数据字段')` | L87 |

两条 401/403 入口都落成 `ServiceError`，实测：

```
403 + 不可解码 body => ServiceError code=403 msg=电影猎手请求失败（HTTP 403）
403 + 可解码 body   => ServiceError code=403 msg=需要登录
500 + 可解码 body   => Error          code=500 msg=服务异常
200 但缺 data       => Error          code=undefined msg=电影猎手响应缺少数据字段
```

要点：**失败只影响这一次调用**；健康记录只写唯一那个 origin（L71/L75/L81），所以诊断页「节点列表」对 dyls 永远只有一条、无法据此换节点。没有备用 origin、没有 5xx 重试、没有「换一条数据线路再来一次」。

---

## 2. 播放线路（playSources）

### 2.1 detail 如何构造 playSources（`dyls-api.mjs:138-144`）

`detail()` 先校验 id（L139），必要时 bootstrap（L139），请求 `/movie/detail?id=…`（L140），整体结果缓存在 `this.details`（最多 12 条 LRU，L143）。

关键的 L142 里，播放线路来自 `raw.play_from[]`：

```js
playSources: array(raw.play_from).map(line=>({
  siteId: String(line.code),            // ← 线路身份 = play_from[].code
  name: String(line.name||line.code),   // ← 只用于显示
  total: Number(line.total)||array(line.list).length,
  list: array(line.list).map(ep=>this.normalizeEpisode(ep)),
  sourceLine: line                       // ← 原始线路对象：player_headers / player_user_agent / need_to_parse
}))
```

回答提问：**`siteId` 取的是 `play_from[].code`，不是 `from_code`，更不是 `name`**；`from_code` 是后面请求 `/movie_addr/list` 与 `/movie_addr/parse_url` 时**复用同一个 code 值**的参数名（`dyls-api.mjs:146`、`dyls-api.mjs:155`）。真实数据里两者同值（`cloudflare`、`bytedance`，见 `docs/dyls-lines-probe.json:11-12`），适配器之所以在解析时写 `raw.from_code||String(siteId)`，是优先信分集行自带的 `from_code`、没有再退回线路 code（L155）。

`sourceLine` 是给下游取请求头/解析开关用的原件（第 3 节）。注意 `playSources` **没有 `selected` 字段**：`app.mjs:750` 选默认线路的顺序是「上次偏好的 `preferredPlaybackSiteId` → `selected` → 第 0 条」，dyls 恒落到第 0 条。

### 2.2 episodes：按线路取选集（`dyls-api.mjs:145-149`）

```js
const rows = await this.api('/movie_addr/list',{from_code:String(line.siteId),movie_id:String(id)},signal);
const list = rows.map(ep=>this.normalizeEpisode(ep));
line.list = list;   // 覆盖写回线路对象
```

- 参数是 `from_code` = 该线路的 `siteId`（即 `code`）与 `movie_id`（L146）；非数组直接判结构变化（L147）。
- 结果原地写回 `line.list`（L148），所以详情页刷新线路后集数缓存随之更新。
- App 层只在「`line.list` 为空或数量少于 `total`」时才补拉（`app.mjs:751`）；但 dyls 的 `play()` 内部**每次播放都会再拉一次**（见 3.1），两层策略不一致（见 5.3）。
- 真实样本里 `play_from[].list` 常是空数组，集数只能靠这个接口拿到（`docs/dyls-lines-probe.json:11-21` 的 `episodes` 字段；测试夹具 `tests/dyls-api.test.mjs:78-79` 也是 `list:[]` + `/movie_addr/list` 返回）。

### 2.3 `normalizeEpisode` 的 `open:false`（`dyls-api.mjs:137`）

```js
normalizeEpisode(row){return {id:row.episode_id,title:String(row.episode_name||''),open:false,sourceEpisode:row};}
```

`open` 是「这一集是否**自带**可直接播放的地址、无需再向片源要一次」的开关。语义在 `playback.mjs:17-18`：

```js
const raw = episode.open && !refresh ? playbackURLs(episode) : urlsFrom(await client.play({…}));
```

即 `open:true` 的分集可直接用详情里的 `playUrls`，`open:false` 必须走 `client.play()`。回归测试锁死了这条语义（`tests/core.test.mjs:144-145`：`open:true` 时如果还发请求就报错）。

dyls 的分集（`/movie/detail` 的 `play_from[].list` 与 `/movie_addr/list`）只有 `episode_id / episode_name / play_url / from_code`（`docs/website-source-protocols.md:97`），**没有任何可播清单**，所以恒为 `false`——`sourceEpisode` 就是「物质来源」：原始分集行，后面取 `play_url`、`from_code`、`parseUrl`、`ready_to_play` 都从这里读。

---

## 3. 播放地址（`play`，`dyls-api.mjs:150-160`）

### 3.1 完整链路（五步）

| 步 | 动作 | 行 |
| --- | --- | --- |
| 1 | 取影片详情：命中 `this.details` 缓存就用缓存，否则重新 `detail(vodId)`；按 `siteId` 找线路，找不到抛 `播放线路不存在` | L151 |
| 2 | **无条件**再调一次 `episodes(vodId,line)`（即 `/movie_addr/list`）拿该线路选集，按 `episodeId` 找集，找不到抛 `该线路没有对应选集` | L152 |
| 3 | 初始地址 `url = raw.parseUrl || raw.play_url` | L153 |
| 4 | 若 `needsDylsParsing(raw, source)` 为真 → 调 `/movie_addr/parse_url` 换取地址（详见 3.3） | L154-156 |
| 5 | 强制 HTTPS 校验 → 组装请求头 → 返回**单元素**地址列表 | L157-159 |

`source` 就是 `line.sourceLine`（L153），也就是 `play_from` 的原始线路对象——请求头、解析开关都从它读。

### 3.2 `needsDylsParsing` 何时触发（`dyls-api.mjs:15-19`）

```js
if(String(episode?.parseUrl||'').trim()) return false;                       // 已有现成解析地址 → 不解析
const declared = bool(line?.need_to_parse ?? line?.player_need_to_parse
                   ?? episode?.need_to_parse ?? episode?.player_need_to_parse);
return declared===undefined ? !episode?.ready_to_play : declared;            // 字段缺失 → 看 ready_to_play
```

优先级：**分集自带 `parseUrl` > 线路的 `need_to_parse/player_need_to_parse` > 分集的同名字段 > `!ready_to_play`**；`bool()` 兼容 `1/"1"/"true"/true`（`dyls-api.mjs:14`）。「字段缺失不能当作不需要解析」这条是刻意设计（`docs/website-playback-investigation.md:52-54`），测试覆盖字符串/布尔/缺失/`parseUrl` 四种组合（`tests/dyls-api.test.mjs:68-74`）。

### 3.3 `/movie_addr/parse_url`（`dyls-api.mjs:155`）

```js
const parsed = await this.api('/movie_addr/parse_url',
  {type:'play', episode_id:raw.episode_id, from_code:raw.from_code||String(siteId), play_url:raw.play_url, refresh:1}, signal);
url = parsed?.play_url || parsed?.data?.play_url;
```

- `type:'play'`：解析用途标记（相对于下载用途），与真实站点一致（`docs/website-source-protocols.md:88`）。
- `refresh:1`：要求服务端**重新解析**、不复用缓存地址。证据是固定传 1 的断言（`tests/dyls-api.test.mjs:80`）和同用途的探测脚本（`tools/website-playback-probe.mjs:85`）；服务端语义本身是从参数名与「每次起播都现签一次地址」的行为推出的，站点没有文档。它的直接后果：**地址带时效签名，不能长期缓存，重试就是换一次签名。**
- 返回值兼容两种外形：`{play_url}` 直接取，或 `{data:{play_url}}`；两者都没有则 `url` 变 `undefined`，下一步抛错。

### 3.4 每集返回几条地址

**恰好 1 条**。`play()` 返回的是单元素数组字面量（`dyls-api.mjs:159`），解析接口也只有一个 `play_url` 字段（L155）。直链线路（`need_to_parse=false`）同样只有 `raw.play_url` 一条（L153）。实测：

```
play() 地址条数: 1 | url: https://cdn.example/v.m3u8?sig=1 | UA: UA-1 | referrerPolicy: no-referrer
```

后果：详情页「当前集备用地址」下拉（`app.mjs:675`）对 dyls 只有 1 项；恢复流程里「同集备用地址两两并行验证」那段（`app.mjs:991-1006`）对 dyls 实际是空转，**自动回退只能走跨线路**。

### 3.5 强制 HTTPS（`dyls-api.mjs:8`、`157`）

```js
const https = value => { try{ const u=new URL(value); return u.protocol==='https:'?u.href:''; } catch { return ''; } };
…
const safe = https(url); if(!safe) throw Error('这条线路未返回可用的 HTTPS 播放地址');
```

非 https（含 `http:`、相对地址、空值、解析失败）**一律拒绝**，抛的是**普通 `Error`**，不是 `ServiceError`——所以这条失败会被自动换线逻辑当成线路级失败（见 5.1）。

### 3.6 请求头从 `line.player_user_agent` 怎么取（`dyls-api.mjs:45-52`、`158`）

```js
function mediaHeaders(line){
  const result={}; const put=(k,v)=>{ if(typeof k==='string'&&typeof v==='string'
      && /^[A-Za-z][A-Za-z0-9-]*$/.test(k) && !/[\r\n]/.test(v)
      && !['host','content-length'].includes(k.toLowerCase())) result[k]=v; };
  const raw=line?.player_headers;                      // 支持 [{name|key,value}] 或 {k:v}
  …
  if(typeof line?.player_user_agent==='string'&&line.player_user_agent) put('User-Agent',line.player_user_agent);
  return result;
}
…
const headers=mediaHeaders(source);
if(!Object.keys(headers).some(k=>k.toLowerCase()==='user-agent'))
  headers['User-Agent']='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) … Safari/604.1';
```

- 入参是 `source = line.sourceLine`（`play_from` 原对象），所以取头部的字段名就是站点原文里的 `player_user_agent` / `player_headers`。
- 头部键名做白名单式校验、值禁止 CR/LF、显式禁 `Host`/`Content-Length`（L46）——防头注入。
- `player_user_agent` 非空时覆盖成 `User-Agent`（L50）；最终没有任何 UA 才兜底 iPhone Safari UA（L158）。
- `referrerPolicy` 的判据是「最终 headers 里有没有 Referer」：有 → `source`，没有 → `no-referrer`（L159）。下游 `mediaHeaders()`（`playback.mjs:6-9`）只在 `source` 时才注入站点 Referer。这与实测吻合：`bytedance` 线路带本站 Referer 会 403，原站本身是 `referrer=no-referrer`（`docs/website-playback-investigation.md:70-78`）。
- 测试锁定了行为：`Origin` 透传、`Bad: "x\r\ny"` 被丢弃、`User-Agent` 来自 `player_user_agent`、`referrerPolicy='no-referrer'`（`tests/dyls-api.test.mjs:84`）；显式给 `Referer` 的直连线路则得到 `referrerPolicy='source'` 且**不调用解析接口**（`tests/dyls-api.test.mjs:88-94`）。

---

## 4. 鉴权

### 4.1 公开访客模式

- 请求里**没有 `Authorization` 头**：`buildRequest` 只发 `Accept / X-Client-Version / X-Client-Setting / Accept-Language / Referer`（`dyls-api.mjs:60`），测试断言 `headers.Authorization === undefined`（`tests/dyls-api.test.mjs:40`）。
- 客户端声明不支持账号：`supportsAccount:false`（`dyls-api.mjs:99`）→ 设置页显示「公开直连片库 / 无需登录即可浏览与播放全部公开资源」（`app.mjs:411-412`）。
- 账号钩子直接拒绝：`anonymous()` 抛 `ServiceError('电影猎手当前以公开访客接口访问，需要账号的资源请使用原站服务',403)`（`dyls-api.mjs:161`）；`login()` 抛 `ServiceError('电影猎手当前未接入账号登录，请使用原站服务',403)`（L162）；`logout()` 只清本地状态（L163）。
- 这两个钩子对 dyls **不会被自动触发**：基类是在 `ensureSession()` 里调 `anonymous()`（`site-api.mjs:132-140`），而 dyls 覆写了 `api()`、从不走 `ensureSession/sessionRequest`（`dyls-api.mjs:69-89`）。所以 dyls 全程匿名直连，没有会话、没有 token 续期。

### 4.2 401/403 与「登录/会员/付费/权限」怎么变成 ServiceError

两条路径（`dyls-api.mjs:74-78` 与 `dyls-api.mjs:80-86`）：

1. **HTTP 状态 401/403**：无论 body 能否解码，最终都是 `ServiceError`。body 不可解码走 L77，消息 `电影猎手请求失败（HTTP 403）`；body 可解码走 L84，消息取服务端 `msg`，`code` 取 `errorCode||status`。
2. **HTTP 200 但业务码 `errorCode != 0`**：消息命中 `/登录|登陆|授权|会员|付费|权限/` 也升级成 `ServiceError`（L84）；不命中的业务码是普通 `Error`（带 `status`、`code`），仍算线路级失败。

实测三种：

```
解析返回 403/403『需要登录』     => ServiceError code=403   msg=需要登录
解析返回 200/10086『该线路为会员专享』 => ServiceError code=10086 msg=该线路为会员专享
解析返回 200/500『解析失败』      => Error        code=500   msg=解析失败
```

### 4.3 与 App 层「不换线、直接报权限」的关系

App 层有一个统一的判定函数（`app.mjs:954`）：

```js
const authorizationFailure = message => /unauthori[sz]ed|forbidden|HTTP\s*(?:401|403)|(?:401|403)\b|权限|授权|会员|付费|登录|账号|账户/i.test(String(message||''));
```

`ServiceError` 正是为此准备的：它的 `message` 要么是 `…（HTTP 403）` 要么是服务端权限文案，**两种都能被这个正则命中**。命中之后：

1. **取地址阶段就停**：`resolveFirstCandidate`（`playback.mjs:42`）与 `resolvePlayableEpisode`（`playback.mjs:189`）都写着 `catch(error){ if(error.name==='AbortError'||error instanceof ServiceError) throw error; … }` —— `ServiceError` **直接上抛，不再试下一条线路**。`playEpisode` 的 catch 把原文塞进 `playError` 展示（`app.mjs:1157`）。
2. **恢复阶段也停**：`recoverPlayback` 一进来就判断，命中则写「原站返回了权限或账号限制，请按原站提示处理。」并 `return`（`app.mjs:978`）；后面的候选地址循环、跨线循环里也各有一处 `if(authorizationFailure(lastError)) break;`（`app.mjs:1002`、`1006`、`1008`）。

**设计意图**：权限/会员是「账号或站点级」的事实，换线路不该绕过它，也不该把用户丢进无意义的重试。**副作用**：如果**某一条**线路的解析接口返回「会员专享」，整次起播会被当成账号级失败，即使别的线路能白嫖——自动流程不会替你换线（手动点另一条线路是另一条代码路径，可以播，见 5.2）。

---

## 5. 边界

### 5.1 「解析接口失败」不等于「该线路不可播」——但要分三类

| 失败类型 | 具体例子 | 抛出物 | 会不会自动换线 |
| --- | --- | --- | --- |
| 权限/账号 | 解析 401/403；业务码文案含 登录/会员/付费/权限/授权 | `ServiceError`（`dyls-api.mjs:77/84`） | **不会**，见 4.3 |
| 线路级可重试 | 超时（L65）、5xx、解码失败、缺 `data`、`该线路没有对应选集`（L152）、`这条线路未返回可用的 HTTPS 播放地址`（L157）、业务码普通错误（L85） | 普通 `Error` / `MediaError` | **会**：`playback.mjs:42` 不拦普通错误，`resolveFirstCandidate` 按线路健康顺序继续下一条（`playback.mjs:29-42`），成功就 `lineIndex` 变化并 toast「已切换至可用线路」（`app.mjs:1084`） |
| 地址失效 | 解析成功但媒体返回 403/404/410 | `MediaError`（`playback.mjs:114`、`180`） | **会**换线；但**不会**在同一次播放里重新解析这条线路——`playback.mjs:187` 的 `refresh` 重取分支要求 `episode.open||reuseInitial`，而 dyls 恒 `open:false`（`dyls-api.mjs:137`），只有 `initialUrls` 复用时才可能触发 |

所以：**解析失败只是「这一次、这条线路、这个地址」失败**，不是永久不可播。`refresh:1` 意味着下一次调用会重新向服务端要一份签名地址，同一线路稍后重试完全可能成功。真实数据也证明线路存活率是波动的：一部片 16 条线路只有 10 条本次传输通过（`docs/website-playback-investigation.md:88-90`），个别线路固定 403（`docs/dyls-lines-probe.json:24-37`）。

### 5.2 用户能做的「换源」动作（由小到大）

1. **换集**：选集列表 / 上一集下一集（`app.mjs:1128`、`1343`）。同一线路不同集是另一个 `play_url` 与签名，一集坏不代表整条线路坏。
2. **手动换播放线路**：详情页线路卡或下拉（`app.mjs:684`、`app.mjs:675`，处理逻辑 `app.mjs:1345-1358`）。流程是「`loadEpisodes` 补集 → 用 `matchingEpisode` 找同集 → `samePlaybackTimeline` 校验时间轴 → `playEpisode`」。校验不通过会提示「无法确认这条线路与当前集使用同一时间轴，请重新选择集数。」（`app.mjs:1352-1355`）。
   - 对 dyls 的具体影响：分集没有 `timelineId/mediaId` 等标识，只能退化成「标题数字相同 / 标题字符串相同」（`playback.mjs:91-104`）。所以 `第01集 ↔ 第1集` 可以对应，**`正片 ↔ 抢先版` 不行**（`docs/website-playback-investigation.md:63` 就有这种样本）。文档也明确「所有原站来源仍可手动选择」，自动回退只花 5 条预算不影响手动选第六条（`docs/website-playback-investigation.md:90`）。
3. **稍后重试**：重试按钮（`app.mjs:1361` `retry-play`）或重新进详情。因为地址是现签的，重试等于换一次签名地址，也是线路瞬时抖动的正解。
4. **等自动回退（无需操作，但要知道预算）**：同集备用地址先试（最多 4 条，`app.mjs:991-1006`；dyls 只有 1 条 → 空转）→ 跨线路（`app.mjs:1009-1011`，要求同时间轴）→ 总预算 90 秒（`app.mjs:983-984`）→ 跨线最多 2 次（`app.mjs:970`）→ 后台验证主动换线最多 2 次（`app.mjs:1115`）。超时文案：「当前播放线路中断，已尝试可用备用地址和同集线路。可稍后重试或手动换线。」（`app.mjs:984`）
5. **换站点**（真正的「源」级）：顶部片源栏（`app.mjs:62`）切换 `sanyuan:site`（`app.mjs:1218`），即换一个 provider；dyls 内部没有可换的数据节点（第 1 节）。

### 5.3 已知缺口（值得后续处理，本次未改代码）

1. **重复拉选集**：`play()` 每次都调 `/movie_addr/list`（`dyls-api.mjs:152`），而 App 层刚判断过 `line.list` 已够用（`app.mjs:751`）；同一次起播至少多一个请求（测试也确认每次 play 只多打一次，`tests/dyls-api.test.mjs:85`）。
2. **单地址 = 无同线回退**：每集只 1 条地址（L159），App 的「备用地址」机制对 dyls 形同虚设，可用性完全押在「跨线路换」上。
3. **线路级会员限制被升格成账号级**：见 4.3 副作用；若要改善，应在 `play()` 里把「本线路权限失败」与「站点整体权限失败」区分，或让 App 对 `ServiceError` 在**换线**时重试一次别的线路。
4. **媒体 403 会被误判为权限**：`MediaError('视频线路返回 HTTP 403')`（`playback.mjs:114`）同样命中 `app.mjs:954` 的 `/HTTP\s*403/`，在 `choosePlayLine` 的 catch → `recoverPlayback` 路径上会显示「原站返回了权限或账号限制」（`app.mjs:1024` → `978`），而实际可能只是该 CDN 地址失效。
5. **`refresh:1` 的语义只靠约定**：站点无公开文档，仓库里只有断言（`tests/dyls-api.test.mjs:80`）与同用途探针（`tools/website-playback-probe.mjs:85`）能作证；若站点改语义，只能靠「地址是否可播」兜底。

---

## 6. 取证方式

- 通读 `dyls-api.mjs` 全文、`sites.json` dyls 条目、`site-api.mjs`（基类契约）、`playback.mjs`（线路顺序/时间轴/地址解析）、`app.mjs`（换线/恢复/权限判定/设置页）。
- 交叉核对仓库文档：`docs/website-source-protocols.md:84-97`（端点与字段）、`docs/website-playback-investigation.md:48-90`（解析判定、Referer 实测、全线路复核）、`docs/dyls-lines-probe.json:1-37`（真实线路样本）。
- 运行现有适配器测试（只读，未改仓库）：`node --test tests/dyls-api.test.mjs` → **11 tests / 11 pass**（覆盖解析开关语义、解析接口参数、单地址返回、请求头与 `referrerPolicy`、401/403 与「需要登录」升级为 `ServiceError`、取消不发请求）。
- 另写两个一次性探针（放在任务 workspace，不在仓库）实测：`play()` 返回 1 条地址、`siteId` 来自 `code`、`UA` 取自 `player_user_agent`、`open:false`；以及 403 两条分支 → `ServiceError`、5xx/缺 `data` → 普通 `Error`。
