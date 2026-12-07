const MRDS_HOST = "www.mrds66.com";
const MRDS_SITE = `https://${MRDS_HOST}`;
const MRDS_HTTPS = /^https:\/\/([a-z0-9.-]+(?::[0-9]{1,5})?)(\/[^?#]*)?(?:[?#].*)?$/i;
const MRDS_CONTENT_ID = /^[1-9]\d{0,15}$/;
const MRDS_ARTICLE_PATH = /^\/archives\/([1-9]\d{0,15})(?:\/|\.html)?$/;
const MRDS_EPISODE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MRDS_GROUP = "main";
const MRDS_CATEGORIES = [
  {label: "每日大赛", value: "mrds"},
  {label: "主题大赛", value: "ztds"},
  {label: "热搜吃瓜", value: "rstt"},
  {label: "校园学生", value: "xazd"},
  {label: "必撸大赛", value: "blyp"},
  {label: "反差泄密", value: "fctg"},
  {label: "网红黑料", value: "mhds"},
  {label: "猎奇重口", value: "lqdp"},
  {label: "AV看片", value: "jdsj"},
  {label: "明星大赛", value: "mxwh"},
  {label: "动漫之家", value: "smdh"},
  {label: "影视国漫", value: "dypd"},
  {label: "COS写真", value: "mtds"},
  {label: "声控ASMR", value: "ysds"},
  {label: "寸止挑战", value: "czds"},
  {label: "混剪PMV", value: "hjds"},
  {label: "原创投稿", value: "tgds"},
  {label: "欧美精品", value: "omjp"},
  {label: "全网参赛", value: "qwcs"},
  {label: "AI剧场", value: "aijc"}
];
const MRDS_LINES = [
  {field: "video", id: "hls", name: "普通线路"},
  {field: "video_h265", id: "h265", name: "H.265 线路"}
];
// 网页渲染公开封面所用的 AES-CBC 参数，按宿主要求写成十六进制。
const MRDS_COVER_DECODE = {
  algorithm: "aes-cbc",
  key: "66356439363564663735333336323730",
  iv: "39376236303339346162633266626531",
  padding: "pkcs7"
};

WeBox.define({
  api: "1.5",
  id: "cc.dfizhauii.mrds.webox",
  name: "每日大赛",
  version: "1.0.2",
  allowHttp: false,
  requires: ["html", "imageDecoder"],
  cache: {list: 120, detail: 60, filters: 3600},

  async filters() {
    return [{
      key: "category", label: "分类", type: "select", default: "home",
      options: [{label: "首页", value: "home"},
        ...MRDS_CATEGORIES.map(option => ({...option, home: false}))]
    }];
  },

  async list(ctx, req) {
    const category = req.filters?.category || "home";
    if (category === "home") return mrdsCatalog(ctx, req, "/");
    if (!MRDS_CATEGORIES.some(option => option.value === category)) {
      ctx.fail("NOT_FOUND", "该分类不存在");
    }
    return mrdsCatalog(ctx, req, `/category/${category}/`);
  },

  async search(ctx, req) {
    const query = String(req.query || "").trim();
    if (!query || query === "." || query === "..") return {items: [], nextCursor: null};
    return mrdsCatalog(ctx, req, `/search/${encodeURIComponent(query)}/`);
  },

  async detail(ctx, req) {
    const {id, article, title, players, url} = await mrdsArticle(ctx, req.id, req.refresh);
    const episodes = Array.from(players.keys(), (id, index) => ({
      id, name: players.size === 1 ? "视频" : `视频 ${index + 1}`
    }));
    const detail = {
      id, title: title.slice(0, 240),
      kind: episodes.length > 1 ? "series" : episodes.length ? "movie" : "unknown",
      groups: episodes.length ? [{id: MRDS_GROUP, name: "原站视频", episodes}] : []
    };
    const poster = mrdsHttpsUrl(ctx, article.find("meta[itemprop='image']").first().attr("content"), url);
    if (poster) detail.poster = mrdsImage(poster);
    const summary = mrdsText(article.find("[itemprop='articleBody'] > p").first().text());
    if (summary) detail.summary = summary.slice(0, 65536);
    if (ctx.capabilities?.externalUrl) detail.externalUrl = `${MRDS_SITE}/archives/${id}/`;
    return detail;
  },

  async play(ctx, req) {
    if (req.purpose === "download") ctx.fail("UNSUPPORTED", "此内容源仅支持在线播放");
    if (req.groupId !== MRDS_GROUP || typeof req.episodeId !== "string" || !MRDS_EPISODE_ID.test(req.episodeId)) {
      ctx.fail("NOT_FOUND", "选集已变化，请重新打开详情");
    }

    // 签名地址不参与身份，也不从目录或详情的缓存中读取。
    const {players, url} = await mrdsArticle(ctx, req.contentId, req.refresh);
    const payload = players.get(req.episodeId);
    if (!payload) ctx.fail("NOT_FOUND", "选集已变化，请重新打开详情", {stage: "episode"});

    let config;
    try {
      config = JSON.parse(payload);
    } catch (_) {
      ctx.fail("INVALID_RESPONSE", "站点播放器配置无法解析", {stage: "player"});
    }
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      ctx.fail("INVALID_RESPONSE", "站点播放器配置无效", {stage: "player"});
    }

    const sources = [];
    const seen = new Set();
    for (const {field, id, name} of MRDS_LINES) {
      const media = config[field];
      const mediaUrl = mrdsHttpsUrl(ctx, media?.url, url);
      if (!mediaUrl || seen.has(mediaUrl)) continue;
      const path = mediaUrl.split(/[?#]/)[0];
      const mime = /\.m3u8$/i.test(path) || media.type === "hls" ? "application/vnd.apple.mpegurl" :
        /\.mp4$/i.test(path) ? "video/mp4" : "";
      if (!mime) continue;
      seen.add(mediaUrl);
      sources.push({id, name, url: mediaUrl, mime, downloadable: false});
    }
    if (!sources.length) ctx.fail("UNSUPPORTED", "站点未提供支持的直连视频", {stage: "player"});
    return {sources};
  }
});

async function mrdsCatalog(ctx, req, firstPath) {
  const cursor = req.cursor;
  if (cursor != null && (typeof cursor !== "string" || !/^[1-9]\d{0,7}$/.test(cursor) || Number(cursor) < 2)) {
    ctx.fail("INVALID_RESPONSE", "分页游标无效，请刷新列表");
  }
  const page = cursor == null ? 1 : Number(cursor);
  const pagePath = firstPath === "/" ? "/page/" : firstPath;
  const path = page === 1 ? firstPath : `${pagePath}${page}/`;
  const {$, url, status} = await mrdsRead(ctx, path, req.refresh);
  const actualPath = mrdsPagePath(url);
  const onOriginalSite = Boolean(mrdsPagePath(url, MRDS_HOST));
  const emptySearch = firstPath.startsWith("/search/") && actualPath === "/search-empty/" &&
    mrdsIsEmpty($) && (onOriginalSite || mrdsText($("title").first().text()) === "搜索结果 - 每日大赛");
  if (emptySearch) return {items: [], nextCursor: null};
  const canonical = $("link[rel='canonical']").first().attr("href");
  if (!mrdsMatchesCatalogPath(actualPath, path) ||
      (!onOriginalSite && !mrdsMatchesCatalogPath(mrdsPagePath(canonical, MRDS_HOST), path))) {
    ctx.fail("INVALID_RESPONSE", "站点目录跳转到了其他页面", {stage: "catalog", httpStatus: status});
  }

  const items = [];
  const seen = new Set();
  $("article:not(.ad-item)").each((_, node) => {
    const article = $(node);
    const heading = article.find("h2.post-card-title").first();
    const link = mrdsHttpsUrl(ctx, heading.closest("a[href]").attr("href"), url);
    const id = mrdsArticleId(link);
    const title = mrdsText(heading.text());
    if (!id || !title || seen.has(id)) return;

    seen.add(id);
    const item = {id, title: title.slice(0, 240), kind: "unknown"};
    const cover = mrdsCardCover($, heading.closest(".post-card"));
    const poster = mrdsHttpsUrl(ctx, cover, url);
    if (poster) item.poster = mrdsImage(poster);
    const modified = article.find("meta[itemprop='dateModified']").attr("content") || "";
    if (/^\d{4}-\d{2}-\d{2}T/.test(modified)) item.subtitle = modified.slice(0, 10);
    if (ctx.capabilities?.externalUrl) item.externalUrl = `${MRDS_SITE}/archives/${id}/`;
    items.push(item);
  });
  if (!items.length && !mrdsIsEmpty($)) {
    ctx.fail("INVALID_RESPONSE", "站点未返回可识别的内容列表", {stage: "catalog", httpStatus: status});
  }

  const next = $(".page-navigator li.next a[href]").first();
  const nextPage = String(page + 1);
  const nextUrl = mrdsHttpsUrl(ctx, next.attr("href"), url);
  if (next.length && !mrdsMatchesCatalogPath(mrdsPagePath(nextUrl), `${pagePath}${nextPage}/`)) {
    ctx.fail("INVALID_RESPONSE", "站点返回的下一页与当前分页不一致", {stage: "catalog"});
  }
  return {items, nextCursor: next.length ? nextPage : null};
}

async function mrdsArticle(ctx, id, refresh) {
  if (typeof id !== "string" || !MRDS_CONTENT_ID.test(id)) ctx.fail("NOT_FOUND", "内容标识无效");
  const {$, url, status} = await mrdsRead(ctx, `/archives/${id}/`, refresh);
  const article = $("article.post").first();
  const title = mrdsText(article.find("h1.post-title").first().text());
  const details = {stage: "article", httpStatus: status};
  if (!title) ctx.fail("INVALID_RESPONSE", "站点返回的页面没有文章详情", details);

  // 用文章标识校验正文，允许最终地址是镜像、别名或缺少尾斜杠。
  const actualId = mrdsArticleId(url);
  const declared = article.find("meta[itemprop~='mainEntityOfPage']").first().attr("content");
  const declaredId = mrdsArticleId(mrdsHttpsUrl(ctx, declared, url));
  if ((actualId && actualId !== id) || (declaredId && declaredId !== id)) {
    ctx.fail("NOT_FOUND", "站点返回了另一篇文章，请刷新列表", details);
  }
  if (!declaredId && (!actualId || !mrdsPagePath(url, MRDS_HOST))) {
    ctx.fail("INVALID_RESPONSE", "无法确认站点返回的文章标识", details);
  }

  const players = new Map();
  const elements = article.find(".dplayer[data-config]");
  elements.each((_, node) => {
    const player = $(node);
    const episodeId = player.attr("data-video_id") || "";
    const payload = player.attr("data-config");
    if (MRDS_EPISODE_ID.test(episodeId) && payload && !players.has(episodeId)) {
      players.set(episodeId, payload);
    }
  });
  if (elements.length && !players.size) ctx.fail("INVALID_RESPONSE", "站点未返回有效的选集标识", details);
  return {id, article, title, players, url};
}

async function mrdsRead(ctx, path, refresh) {
  ctx.signal.throwIfAborted();
  const requestedUrl = MRDS_SITE + path;
  const headers = {Accept: "text/html,application/xhtml+xml"};
  if (refresh) headers["Cache-Control"] = "no-cache";
  const response = await ctx.http.get(requestedUrl, {
    headers, responseType: "text", timeoutMs: 12000, maxResponseBytes: 4 * 1024 * 1024
  });
  ctx.signal.throwIfAborted();
  const {status, data} = response;
  if (status === 404 || status === 410) ctx.fail("NOT_FOUND", "站点页面不存在", {httpStatus: status});
  if (status === 401) ctx.fail("AUTH_REQUIRED", "站点要求登录", {httpStatus: status});
  if (status === 403) {
    const article = path.startsWith("/archives/");
    ctx.fail("NETWORK", `站点拒绝了${article ? "文章详情" : "目录"}请求（HTTP 403）`, {
      stage: article ? "article" : "catalog", httpStatus: status
    });
  }
  if (status === 429) ctx.fail("RATE_LIMITED", "站点请求过多，请稍后再试", {httpStatus: status});
  if (status < 200 || status >= 300) ctx.fail("NETWORK", "站点页面请求失败", {httpStatus: status});
  const details = {stage: "page", httpStatus: status};
  if (typeof data !== "string" || !data.trim()) ctx.fail("INVALID_RESPONSE", "站点返回空网页", details);
  const url = response.url ? mrdsHttpsUrl(ctx, response.url, requestedUrl) : requestedUrl;
  if (!url) ctx.fail("INVALID_RESPONSE", "站点返回了无效的页面地址", details);
  return {$: ctx.html.load(data), url, status};
}

function mrdsCardCover($, card) {
  for (const node of card.find("script").toArray()) {
    const literal = /^\s*loadBannerDirect\(\s*(['"])([^'"\r\n]+)\1/.exec($(node).html() || "");
    if (literal) return literal[2];
  }
  return "";
}

function mrdsImage(url) {
  return {url, decode: MRDS_COVER_DECODE};
}

function mrdsIsEmpty($) {
  return mrdsText($("h2.no-content").first().text()) === "没有找到内容";
}

function mrdsText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function mrdsHttpsUrl(ctx, raw, base) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value || /[\x00-\x20\x7f\\]/.test(value)) return "";
  try {
    const url = MRDS_HTTPS.test(value) ? value : ctx.url.resolve(value, base);
    return MRDS_HTTPS.test(url) ? url : "";
  } catch (_) {
    return "";
  }
}

function mrdsPagePath(url, host) {
  const parsed = MRDS_HTTPS.exec(url);
  if (!parsed || (host && parsed[1].toLowerCase().replace(/:443$/, "") !== host)) return "";
  return (parsed[2] || "/").replace(/\/?$/, "/");
}

function mrdsMatchesCatalogPath(actual, expected) {
  if (actual === expected) return true;
  // 站点可能把搜索词重定向到小写形式，但分页和关键词仍须对应。
  const searchPath = /^\/search\/([^/]+)\/(\d+\/)?$/;
  const from = searchPath.exec(actual);
  const to = searchPath.exec(expected);
  if (!from || !to || from[2] !== to[2]) return false;
  try {
    return decodeURIComponent(from[1]).toLowerCase() === decodeURIComponent(to[1]).toLowerCase();
  } catch (_) {
    return false;
  }
}

function mrdsArticleId(url) {
  return MRDS_ARTICLE_PATH.exec(MRDS_HTTPS.exec(url)?.[2] || "")?.[1];
}
