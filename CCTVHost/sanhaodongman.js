// 三号动漫 15.0.0：公开筛选目录与专题。专题返回完整详情和选集。
const SANHAO_API = "https://sh12.fannaz.top";
const SANHAO_CATALOG_KEY = "AD42F8897B035B7580E4FEF999857481";
const SANHAO_CATALOG_IV = "8866668865741258";
const SANHAO_TYPES = [
  { id: "1", name: "日漫", tag: "2", section: "66", featured: "62" },
  { id: "2", name: "国漫", tag: "10", section: "67", featured: "63" },
  { id: "3", name: "剧场版", tag: "13", section: "69", featured: "65" },
  { id: "4", name: "经典番剧", tag: "14", section: "70", featured: "64" },
  { id: "21", name: "特摄", tag: "15", section: "71" },
  { id: "27", name: "动态漫画", tag: "16", section: "72" }
];
const SANHAO_FILTERS = [
  { key: "class", label: "题材" }, { key: "area", label: "地区" }, { key: "year", label: "年份" }
];
const SANHAO_HLS = "application/vnd.apple.mpegurl";
const sanhaoThemeCache = new Map();
let sanhaoRuleCache = null;

WeBox.define({
  api: "1.5",
  id: "app.sanhao.anime.webox",
  name: "三号动漫",
  version: "1.1.0",
  requires: ["crypto"],
  cache: { list: 120, detail: 120, filters: 1800 },
  settings: { fields: [{
    key: "parserRules", label: "片源解析规则（可选）", type: "text", sensitive: true, maxLength: 8192,
    placeholder: "粘贴规则内容或 HTTPS 地址",
    help: "支持三号动漫导出的数据型 JSON 规则。匹配 dxt、dhb、ndx、kouzi 等线路后，相应选集会出现在详情页。"
  }] },

  async filters(ctx) {
    const navigation = await sanhaoJson(ctx, "/filter/nav", undefined, "filters");
    if (Number(navigation.code) !== 1 || !Array.isArray(navigation.list)) {
      ctx.fail("INVALID_RESPONSE", "三号动漫没有返回分类筛选项", { stage: "filters" });
    }
    const options = [{ label: "首页推荐", value: "featured" }];
    const fields = [{ key: "category", label: "栏目", type: "select", default: "featured", options }];
    for (const type of SANHAO_TYPES) {
      options.push({ label: type.name + " · 最近更新", value: "recent:" + type.id });
    }
    for (const type of SANHAO_TYPES) {
      options.push({ label: type.name + " · 全量目录（部分仅卡片）", value: "catalog:" + type.id, home: false });
      const entry = navigation.list.find(row => String(row?.type_id) === type.id);
      const extend = entry?.type_extend;
      for (const { key, label } of SANHAO_FILTERS) {
        const values = [...new Set(String(extend?.[key] ?? "").split(/[,，]/).map(v => v.trim()))]
          .filter(v => v && v !== "全部" && v.length <= 80).slice(0, 499);
        if (values.length) {
          fields.push({
            key: key + type.id, label, type: "select", default: "",
            showWhen: { key: "category", equals: "catalog:" + type.id },
            options: [{ label: "全部", value: "" }, ...values.map(value => ({ label: value, value }))]
          });
        }
      }
    }
    return fields;
  },

  async list(ctx, req) {
    const category = req.filters?.category || "featured";
    const [mode, typeId] = category.split(":");
    const type = SANHAO_TYPES.find(item => item.id === typeId);
    if (mode === "catalog" && type) return sanhaoCatalogPage(ctx, req, type);

    let rows;
    if (category === "featured") {
      rows = await sanhaoTheme(ctx, "1", "", req.refresh);
    } else if (mode === "recent" && type) {
      if (req.surface === "home" && type.featured) {
        const featured = await sanhaoTheme(ctx, "1", "", req.refresh);
        rows = featured.filter(item => item.typeId === type.id);
      } else {
        rows = await sanhaoTheme(ctx, type.tag, req.surface === "home" ? "" : type.section, req.refresh);
      }
    } else {
      ctx.fail("INVALID_RESPONSE", "栏目已变化，请重新选择");
    }
    return sanhaoLocalPage(ctx, req, rows);
  },

  // 搜索公开专题的片名和别名；筛选目录的接口不支持关键词查询。
  async search(ctx, req) {
    const query = sanhaoSearchKey(req.query);
    if (!query) return { items: [], nextCursor: null };
    const matches = [];
    for (let start = 0; start < SANHAO_TYPES.length; start += 3) {
      ctx.signal.throwIfAborted();
      const batch = SANHAO_TYPES.slice(start, start + 3);
      const pages = await Promise.all(batch.map(type => sanhaoTheme(ctx, type.tag, type.section, req.refresh)));
      for (const rows of pages) {
        for (const item of rows) {
          const title = sanhaoSearchKey(item.title);
          const aliases = sanhaoSearchKey(item.aliases);
          if (title.includes(query) || aliases.includes(query)) {
            matches.push({ item, rank: title === query ? 0 : title.startsWith(query) ? 1 : 2 });
          }
        }
      }
    }
    matches.sort((a, b) => a.rank - b.rank);
    return sanhaoLocalPage(ctx, req, matches.map(match => match.item));
  },

  async detail(ctx, req) {
    const item = await sanhaoDetailRow(ctx, req.id, false);
    if (!item) {
      return { id: req.id, kind: "unknown", summary: "这部作品在全量目录中仅提供卡片，当前公开专题未返回详情和选集。", groups: [] };
    }
    const allGroups = sanhaoGroups(ctx, item);
    const needsRules = allGroups.some(group => group.episodes.some(episode => episode.links.some(link => !link.direct)));
    let rules = [];
    let ruleNote = "";
    if (needsRules) {
      try {
        rules = await sanhaoRules(ctx, false);
        if (!rules.length) ruleNote = "部分线路需要 JSON 解析规则，可在内容源设置中添加。";
      } catch (_) {
        ctx.signal.throwIfAborted();
        ruleNote = "解析规则无法读取，请检查内容源设置。";
      }
    }
    const groups = allGroups.map(group => ({ id: group.id, name: group.name,
      episodes: group.episodes.flatMap(episode => {
        const available = episode.links.filter(link => link.direct || rules.some(rule => sanhaoRuleMatches(rule, group.id, link.url)));
        if (!available.length) return [];
        const name = available.every(link => link.preview) && !sanhaoPreview(episode.name)
          ? (episode.name + " · 预览").slice(0, 240) : episode.name;
        return [{ id: episode.id, name }];
      })
    })).filter(group => group.episodes.length);
    const description = sanhaoText(item.description) || sanhaoText(item.blurb);
    const unavailable = groups.length ? "" : item.locked
      ? "该作品需要片源访问权限。" : "当前没有可播放的线路或匹配的解析规则。";
    const detail = {
      ...sanhaoCard(ctx, item),
      kind: item.typeId === "3" && groups.length && groups.every(group => group.episodes.length === 1)
        ? "movie" : "series",
      groups
    };
    const summary = [description, unavailable, ruleNote].filter(Boolean).join("\n\n");
    if (summary) detail.summary = summary.slice(0, 65536);
    if (ctx.capabilities.detailRating && item.rating > 0 && item.rating <= 10) {
      detail.rating = { value: item.rating, scale: 10, label: "三号动漫" };
    }
    return detail;
  },

  async play(ctx, req) {
    let item = await sanhaoDetailRow(ctx, req.contentId, req.refresh);
    let group = item && sanhaoGroups(ctx, item).find(value => value.id === req.groupId);
    let episode = group?.episodes.find(value => value.id === req.episodeId);
    if (!req.refresh && item && !item.locked && (!episode || episode.links.every(link => link.direct && sanhaoExpired(link.url)))) {
      item = await sanhaoDetailRow(ctx, req.contentId, true);
      group = item && sanhaoGroups(ctx, item).find(value => value.id === req.groupId);
      episode = group?.episodes.find(value => value.id === req.episodeId);
    }
    if (item?.locked) ctx.fail("AUTH_REQUIRED", "该作品需要片源访问权限", { stage: "play" });
    if (!episode) ctx.fail("NOT_FOUND", "当前专题未找到所选线路或剧集，请重新打开详情", { stage: "play" });
    if (req.purpose === "download" && item.noDownload) ctx.fail("UNSUPPORTED", "所选资源不支持离线下载", { stage: "play" });

    let failure;
    let rules;
    for (const link of episode.links) {
      ctx.signal.throwIfAborted();
      if (req.purpose === "download" && link.preview) {
        failure = ["UNSUPPORTED", "预览资源不支持离线下载", { stage: "play" }];
        continue;
      }
      let media = link;
      if (!link.direct) {
        rules ??= await sanhaoRules(ctx, req.refresh);
        media = await sanhaoParseMedia(ctx, rules, group.id, link, req.purpose);
        if (media.failure) {
          failure = media.failure;
          if (["AUTH_REQUIRED", "RATE_LIMITED"].includes(failure[0])) ctx.fail(...failure);
          continue;
        }
      }
      if (sanhaoExpired(media.url)) {
        failure = ["NETWORK", "片源返回的临时播放地址已过期", { stage: "play" }];
        continue;
      }
      const downloadable = !item.noDownload && media.downloadable !== false && !media.preview && media.mime !== "application/dash+xml";
      if (req.purpose === "download" && !downloadable) {
        failure = ["UNSUPPORTED", "所选资源不支持离线下载", { stage: "play" }];
        continue;
      }
      const url = sanhaoHttpUrl(ctx, media.url);
      if (!url) continue;
      let mime = media.mime;
      if (mime === SANHAO_HLS || !mime) {
        const probe = await sanhaoProbe(ctx, url, mime, media.headers);
        if (probe.failure) {
          failure = probe.failure;
          continue;
        }
        mime = probe.mime;
      }
      return { sources: [{
        id: group.id, name: [group.name, media.name, media.preview ? "预览" : ""].filter(Boolean).join(" · ").slice(0, 240),
        url, mime, downloadable, ...(media.headers && Object.keys(media.headers).length ? { headers: media.headers } : {})
      }] };
    }
    if (failure) ctx.fail(...failure);
    ctx.fail("UNSUPPORTED", "所选线路没有可用的 HTTP 媒体地址", { stage: "play" });
  }
});

async function sanhaoJson(ctx, path, query, stage) {
  ctx.signal.throwIfAborted();
  let response;
  try {
    response = await ctx.http.get(SANHAO_API + path, {
      query, responseType: "text", timeoutMs: 9000, maxResponseBytes: 4 * 1024 * 1024
    });
  } catch (error) {
    ctx.signal.throwIfAborted();
    if (String(error?.message).includes("WBX_ERROR:")) throw error;
    ctx.fail("NETWORK", "无法连接三号动漫接口，请稍后重试", { stage });
  }
  ctx.signal.throwIfAborted();
  const failure = sanhaoHttpFailure(response.status, stage, "三号动漫接口");
  if (failure) ctx.fail(...failure);
  try {
    const data = sanhaoDecode(ctx, response.data);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch (_) {
    ctx.signal.throwIfAborted();
  }
  ctx.fail("INVALID_RESPONSE", "三号动漫接口响应无法解析", { stage });
}

function sanhaoDecode(ctx, body) {
  const text = body.trim();
  if (text.startsWith("{") || text.startsWith("[")) return JSON.parse(text);
  const decrypted = ctx.crypto.aesDecrypt(text, SANHAO_CATALOG_KEY, SANHAO_CATALOG_IV, {
    mode: "CBC", padding: "Pkcs7", inputEncoding: "base64", outputEncoding: "utf8"
  });
  return JSON.parse(decrypted.trim());
}

function sanhaoHttpFailure(status, stage, label) {
  if (status >= 200 && status < 300) return null;
  const details = { stage, httpStatus: status };
  if (status === 429) return ["RATE_LIMITED", label + "请求过多，请稍后重试", details];
  if (status === 401 || status === 403) return ["AUTH_REQUIRED", label + "拒绝访问（HTTP " + status + "）", details];
  if (status === 404 || status === 410) return ["NOT_FOUND", label + "已不存在（HTTP " + status + "）", details];
  return ["NETWORK", label + "请求失败（HTTP " + status + "）", details];
}

async function sanhaoTheme(ctx, tag, section, refresh) {
  const key = tag + ":" + section;
  const ttl = ctx.cache.seconds(120) * 1000;
  const generation = ctx.cache.generation;
  const saved = sanhaoThemeCache.get(key);
  if (!refresh && ttl > 0 && saved?.generation === generation && Date.now() - saved.time < ttl) return saved.rows;

  const data = await sanhaoJson(ctx, "/category-theme", section ? { tag, id: section } : { tag }, "theme");
  if (!Array.isArray(data.categories) || data.categories.some(category => !Array.isArray(category?.items))) {
    ctx.fail("INVALID_RESPONSE", "三号动漫没有返回专题条目", { stage: "theme" });
  }
  const rows = [];
  const seen = new Set();
  for (const category of data.categories) {
    ctx.signal.throwIfAborted();
    for (const row of category.items) {
      const item = sanhaoRow(row, String(row?.type_id ?? ""));
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      rows.push(item);
    }
  }
  if (ttl > 0 && generation === ctx.cache.generation) {
    sanhaoThemeCache.set(key, { generation, time: Date.now(), rows });
  }
  return rows;
}

async function sanhaoCatalogPage(ctx, req, type) {
  const page = req.cursor === null ? 1 : sanhaoCursor(ctx, req.cursor);
  const filters = req.filters || {};
  const data = await sanhaoJson(ctx, "/filter/qjvideo", {
    pg: String(page), tid: type.id, class: filters["class" + type.id] || "",
    area: filters["area" + type.id] || "", lang: "", year: filters["year" + type.id] || "", order: "time"
  }, "list");
  const pages = Number(data.pagecount);
  if (Number(data.code) !== 1 || !Array.isArray(data.list) || !Number.isSafeInteger(pages) || pages < 0) {
    ctx.fail("INVALID_RESPONSE", "三号动漫分页结果格式已变化", { stage: "list" });
  }
  if (!data.list.length && page > pages) return { items: [], nextCursor: null };
  if (Number(data.page) !== page) ctx.fail("INVALID_RESPONSE", "三号动漫返回了错误的页码，请刷新", { stage: "list" });
  const seen = new Set();
  const items = [];
  for (const row of data.list) {
    const item = sanhaoRow(row, type.id);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(sanhaoCard(ctx, item));
  }
  return { items, nextCursor: page < pages ? String(page + 1) : null };
}

function sanhaoCursor(ctx, cursor) {
  if (typeof cursor !== "string" || !/^[1-9]\d{0,8}$/.test(cursor)) {
    ctx.fail("INVALID_RESPONSE", "分页游标无效，请刷新列表");
  }
  return Number(cursor);
}

function sanhaoLocalPage(ctx, req, rows) {
  const offset = req.cursor === null ? 0 : sanhaoCursor(ctx, req.cursor);
  const limit = Number.isInteger(req.limit) ? Math.min(1000, Math.max(1, req.limit)) : 30;
  const end = offset + limit;
  return { items: rows.slice(offset, end).map(row => sanhaoCard(ctx, row)), nextCursor: end < rows.length ? String(end) : null };
}

async function sanhaoDetailRow(ctx, id, refresh) {
  const match = typeof id === "string" ? /^(\d+):([1-9]\d*)$/.exec(id) : null;
  const type = match && SANHAO_TYPES.find(value => value.id === match[1]);
  if (!type) ctx.fail("NOT_FOUND", "三号动漫作品标识无效");
  if (!refresh && type.featured) {
    const saved = sanhaoThemeCache.get("1:");
    if (saved?.generation === ctx.cache.generation && Date.now() - saved.time < ctx.cache.seconds(120) * 1000) {
      const item = saved.rows.find(value => value.id === id);
      if (item) return item;
    }
  }
  const rows = await sanhaoTheme(ctx, type.tag, type.section, refresh);
  return rows.find(item => item.id === id);
}

function sanhaoRow(row, typeId) {
  const vodId = String(row?.vod_id ?? "");
  const title = sanhaoText(row?.vod_name).slice(0, 240);
  if (!title || !/^[1-9]\d*$/.test(vodId) || !SANHAO_TYPES.some(type => type.id === typeId)) return null;
  return {
    id: typeId + ":" + vodId, typeId, title,
    poster: row.vod_pic || row.vod_pic_thumb || "",
    subtitle: [row.vod_year, row.vod_area, row.vod_remarks].map(sanhaoText).filter(Boolean).join(" · ").slice(0, 1024),
    description: row.vod_content, blurb: row.vod_blurb,
    aliases: [row.vod_sub, row.vod_en].filter(Boolean).join(" "), rating: Number(row.vod_score),
    routeNames: row.vod_play_from, playlist: row.vod_play_url,
    locked: Boolean(String(row.vod_pwd_play ?? "").trim() || String(row.vod_pwd ?? "").trim()),
    noDownload: Number(row.vod_disable_download) === 1 || Boolean(String(row.vod_pwd_down ?? "").trim())
  };
}

function sanhaoCard(ctx, item) {
  const card = { id: item.id, title: item.title, kind: item.typeId === "3" ? "unknown" : "series" };
  const poster = sanhaoHttpUrl(ctx, item.poster);
  if (poster) card.poster = poster;
  if (item.subtitle) card.subtitle = item.subtitle;
  return card;
}

function sanhaoText(value) {
  return String(value ?? "").replace(/\[db:[^\]]*\]/gi, "").replace(/<[^>]*>/g, " ")
    .replace(/&(amp|quot|apos|lt|gt|nbsp);|&#(x[0-9a-f]+|\d+);/gi, (match, entity, number) => {
      if (entity) return { amp: "&", quot: "\"", apos: "'", lt: "<", gt: ">", nbsp: " " }[entity.toLowerCase()];
      const cp = /^x/i.test(number) ? parseInt(number.slice(1), 16) : Number(number);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    }).replace(/\s+/g, " ").trim();
}

function sanhaoSearchKey(value) {
  return sanhaoText(value).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function sanhaoHttpUrl(ctx, value) {
  const url = typeof value === "string" ? value.trim() : "";
  if (!/^https?:\/\/[^/@?#\s\\]+(?=[/?#]|$)/i.test(url) || /[\x00-\x1f\x7f]/.test(url) || url.length > 8192) return "";
  try {
    return ctx.url.resolve(url, SANHAO_API + "/");
  } catch (_) {
    return "";
  }
}

async function sanhaoRules(ctx, refresh) {
  const setting = String(ctx.settings.parserRules ?? "").trim();
  if (!setting) return [];
  const generation = ctx.cache.generation;
  const ttl = ctx.cache.seconds(300) * 1000;
  const saved = sanhaoRuleCache;
  if (!refresh && ttl > 0 && saved?.setting === setting && saved.generation === generation && Date.now() - saved.time < ttl) {
    return saved.rules;
  }
  const details = { stage: "parser_rules", fields: ["parserRules"] };
  let text = setting;
  if (/^https?:\/\//i.test(setting)) {
    const url = sanhaoHttpUrl(ctx, setting);
    if (!/^https:\/\//i.test(url)) ctx.fail("CONFIG_REQUIRED", "解析规则地址必须是有效的 HTTPS URL", details);
    const response = await sanhaoParserRequest(ctx, url, "GET", undefined, undefined, "parser_rules", 1024 * 1024);
    if (response.failure) ctx.fail(...response.failure);
    if (!/^https:\/\//i.test(response.url)) ctx.fail("INVALID_RESPONSE", "解析规则地址跳转到了非 HTTPS 地址", details);
    text = response.data;
  }
  let data;
  try {
    data = sanhaoDecode(ctx, text);
  } catch (_) {
    ctx.signal.throwIfAborted();
    ctx.fail("CONFIG_REQUIRED", "无法读取规则内容，请填写三号动漫规则导出文件或 JSON 解析规则", details);
  }
  const sections = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [data];
  const parsers = sections.flatMap(section => Array.isArray(section?.parsers) ? section.parsers : [section]);
  const rules = [];
  for (const parser of parsers) {
    if (parser?.check === false || String(parser?.method ?? parser?.type ?? "").toLowerCase() !== "json") continue;
    const template = typeof parser.url === "string" ? parser.url.trim() : "";
    // 片源标识只能填入 URL 路径、查询参数或请求体，不能改变解析器主机。
    if (!/^https:\/\/[^{}\s/?#@]+(?:[/?]|$)/i.test(template)) continue;
    const originUrl = sanhaoHttpUrl(ctx, template.replace(/\{url\}/g, "placeholder"));
    if (!originUrl) continue;
    const method = String(parser.requestMethod ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "POST") continue;
    const body = typeof parser.requestBody === "string" ? parser.requestBody : "";
    if (!template.includes("{url}") && !(method === "POST" && body.includes("{url}"))) continue;
    const path = String(parser.jsonPlayUrl ?? "").trim().replace(/^\$\./, "").replace(/\[(\d+)\]/g, ".$1").split(".");
    if (path.length > 16 || path.some(key => !key || /[\s\[\]]/.test(key) || ["__proto__", "prototype", "constructor"].includes(key))) continue;
    const lines = sanhaoRuleTerms(parser.lines);
    const domains = sanhaoRuleTerms(parser.domains);
    if (!lines.length && !domains.length) continue;
    rules.push({ lines, domains, template, origin: ctx.url.origin(originUrl), method, body, path,
      name: sanhaoText(parser.name).slice(0, 120), downloadable: parser.downloadable !== false,
      requestHeaders: sanhaoRuleHeaders(parser.header ?? parser.headers, true),
      playHeaders: sanhaoRuleHeaders(parser.playHeaders, false) });
    if (rules.length >= 128) break;
  }
  if (!rules.length) ctx.fail("CONFIG_REQUIRED", "规则中没有可用的数据型 JSON 解析器（需匹配线路或标识，并指定 jsonPlayUrl）", details);
  // 指定线路的规则优先于只匹配 ali_ 等公共前缀的规则。
  rules.sort((a, b) => Number(Boolean(b.lines.length)) - Number(Boolean(a.lines.length)));
  ctx.signal.throwIfAborted();
  if (ttl > 0 && generation === ctx.cache.generation) sanhaoRuleCache = { setting, generation, time: Date.now(), rules };
  return rules;
}

function sanhaoRuleTerms(value) {
  return Array.isArray(value) ? value.filter(term => typeof term === "string")
    .map(term => term.trim().toLowerCase()).filter(Boolean).slice(0, 32) : [];
}

function sanhaoRuleMatches(rule, line, input) {
  return (!rule.lines.length || rule.lines.includes(line)) &&
    (!rule.domains.length || rule.domains.some(domain => input.toLowerCase().includes(domain)));
}

function sanhaoRuleHeaders(value, forRequest) {
  if (typeof value === "string") {
    const text = value.trim();
    if (text.startsWith("{")) {
      try { value = JSON.parse(text); } catch (_) { return {}; }
    } else {
      value = Object.fromEntries(text.split(/\r?\n/).flatMap(line => {
        const sep = line.indexOf(":");
        return sep > 0 ? [[line.slice(0, sep), line.slice(sep + 1).trim()]] : [];
      }));
    }
  }
  const allowed = { "user-agent": "User-Agent", referer: "Referer", origin: "Origin", accept: "Accept" };
  if (forRequest) allowed["content-type"] = "Content-Type";
  const headers = {};
  for (const [name, field] of Object.entries(value ?? {})) {
    const lower = name.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(allowed, lower) && typeof field === "string" &&
        field.length <= 1024 && !/[\x00-\x1f\x7f]/.test(field)) headers[allowed[lower]] = field;
  }
  return headers;
}

async function sanhaoParserRequest(ctx, url, method, headers, body, stage, maxResponseBytes) {
  const options = { headers, responseType: "text", timeoutMs: 6000, maxResponseBytes };
  ctx.signal.throwIfAborted();
  let response;
  try {
    response = method === "POST" ? await ctx.http.post(url, { ...options, text: body }) : await ctx.http.get(url, options);
  } catch (_) {
    ctx.signal.throwIfAborted();
    return { failure: ["NETWORK", "无法连接片源解析服务", { stage }] };
  }
  ctx.signal.throwIfAborted();
  const failure = sanhaoHttpFailure(response.status, stage, "片源解析服务");
  return failure ? { failure } : response;
}

async function sanhaoParseMedia(ctx, rules, line, link, purpose) {
  const matching = rules.filter(rule => sanhaoRuleMatches(rule, line, link.url)).slice(0, 3);
  let failure = ["CONFIG_REQUIRED", "所选线路没有匹配的 JSON 解析规则", { stage: "parser", fields: ["parserRules"] }];
  for (const rule of matching) {
    if (purpose === "download" && !rule.downloadable) {
      failure = ["UNSUPPORTED", "所选解析规则不支持离线下载", { stage: "parser" }];
      continue;
    }
    const headers = { ...rule.requestHeaders };
    const encoded = encodeURIComponent(link.url);
    const target = sanhaoHttpUrl(ctx, rule.template.replace(/\{url\}/g, encoded));
    if (!target || ctx.url.origin(target) !== rule.origin) continue;
    let body = "";
    if (rule.method === "POST") {
      headers["Content-Type"] ||= "application/json; charset=utf-8";
      const value = /^application\/x-www-form-urlencoded\b/i.test(headers["Content-Type"])
        ? encoded : JSON.stringify(link.url).slice(1, -1);
      body = rule.body.replace(/\{url\}/g, () => value);
    }
    const response = await sanhaoParserRequest(ctx, target, rule.method, headers, body, "parser", 512 * 1024);
    if (response.failure) {
      failure = response.failure;
      if (["AUTH_REQUIRED", "RATE_LIMITED"].includes(failure[0])) break;
      continue;
    }
    failure = ["INVALID_RESPONSE", "解析响应没有返回有效的媒体地址", { stage: "parser" }];
    if (!/^https:\/\//i.test(response.url)) continue;
    let value;
    try { value = JSON.parse(response.data); } catch (_) { continue; }
    for (const key of rule.path) {
      value = value && typeof value === "object" && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
    }
    const url = sanhaoHttpUrl(ctx, value);
    if (!url) continue;
    return { url, mime: sanhaoMime(url), preview: link.preview || sanhaoPreview("", url),
      name: rule.name, downloadable: rule.downloadable, headers: rule.playHeaders };
  }
  return { failure };
}

function sanhaoGroups(ctx, item) {
  if (item.locked || typeof item.routeNames !== "string" || typeof item.playlist !== "string") return [];
  const names = item.routeNames.split("$$$");
  const media = item.playlist.split("$$$");
  const groups = new Map();
  for (let i = 0; i < Math.min(names.length, media.length); ++i) {
    ctx.signal.throwIfAborted();
    const name = sanhaoText(names[i]);
    if (!name) continue;
    const id = name.toLowerCase().slice(0, 160);
    const group = groups.get(id) || { id, name: name.slice(0, 240), episodes: new Map(), priority: 2 };
    for (const entry of media[i].split("#")) {
      const sep = entry.indexOf("$");
      if (sep < 1) continue;
      const url = entry.slice(sep + 1).trim();
      const direct = /^https?:\/\//i.test(url);
      if (!direct && !/^(?:ali_[A-Za-z0-9_-]{16}|tos-cn-i-mdko3gqilj\/[\da-f]{32})$/i.test(url)) continue;
      const rawName = sanhaoText(entry.slice(0, sep)).slice(0, 240);
      if (!rawName) continue;
      const numeric = /^(?:第\s*)?0*(\d{1,5})(?:\s*[集话話])?$/u.exec(rawName.normalize("NFKC"));
      const episodeId = numeric ? "ep:" + Number(numeric[1]) : "name:" + rawName.normalize("NFKC").toLowerCase();
      const preview = sanhaoPreview(rawName, url);
      const name = numeric ? `第${Number(numeric[1])}集` : rawName;
      const episode = group.episodes.get(episodeId) || { id: episodeId, name, links: [] };
      if (episode.links.some(link => link.url === url)) continue;
      const mime = sanhaoMime(url);
      episode.links.push({ url, mime, preview, direct });
      group.episodes.set(episodeId, episode);
      if (direct && !preview) group.priority = Math.min(group.priority, mime === SANHAO_HLS ? 1 : 0);
    }
    if (group.episodes.size) groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.priority - b.priority).map(group => ({
    id: group.id, name: group.name,
    episodes: [...group.episodes.values()].map(episode => {
      episode.links.sort((a, b) => Number(a.preview) - Number(b.preview) || Number(b.direct) - Number(a.direct));
      return episode;
    })
  }));
}

function sanhaoPreview(name, url = "") {
  return /预告|预览|试看|先导片|trailer/i.test(name) || /^https?:\/\/preview\./i.test(url);
}

function sanhaoMime(url) {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  if (path.endsWith(".m3u8")) return SANHAO_HLS;
  if (path.endsWith(".mpd")) return "application/dash+xml";
  if (path.endsWith(".mp4") || /^https:\/\/growth-img\.xhscdn\.com\/ditto\//.test(path)) return "video/mp4";
  if (path.endsWith(".mkv")) return "video/x-matroska";
  if (path.endsWith(".webm")) return "video/webm";
  return "";
}

function sanhaoExpired(url) {
  const match = /[?&](?:expires?|exp)=(\d{10}|\d{13})(?:[&#]|$)/i.exec(url);
  if (match) return Number(match[1]) * (match[1].length === 10 ? 1000 : 1) <= Date.now();
  const vod = /^https?:\/\/[^/]+\.toutiaovod\.com\/[0-9a-f]{32}\/([0-9a-f]{8})\/video\//i.exec(url);
  return Boolean(vod && parseInt(vod[1], 16) * 1000 <= Date.now());
}

async function sanhaoProbe(ctx, url, mime, headers) {
  const hls = mime === SANHAO_HLS;
  let response;
  try {
    response = await ctx.http.get(url, hls ? {
      headers, responseType: "text", timeoutMs: 6000, maxResponseBytes: 512 * 1024
    } : {
      responseType: "base64", timeoutMs: 6000, maxResponseBytes: 4096,
      headers: { ...headers, Range: "bytes=0-4095", "Accept-Encoding": "identity" }
    });
  } catch (_) {
    ctx.signal.throwIfAborted();
    return { failure: ["NETWORK", "媒体地址无法连接或未返回有效区间", { stage: "play" }] };
  }
  ctx.signal.throwIfAborted();
  const failure = sanhaoHttpFailure(response.status, "play", "媒体线路");
  if (failure) return { failure };
  if (hls && response.data.trimStart().startsWith("#EXTM3U")) return { mime };
  if (!hls) {
    const prefix = atob(response.data.slice(0, 24));
    if (prefix.slice(4, 8) === "ftyp") return { mime: "video/mp4" };
    if (prefix.startsWith("\x1a\x45\xdf\xa3")) return { mime: "video/x-matroska" };
    if (prefix.trimStart().startsWith("#EXTM3U")) return { mime: SANHAO_HLS };
  }
  return { failure: ["INVALID_RESPONSE", "线路没有返回可识别的媒体数据", { stage: "play" }] };
}
