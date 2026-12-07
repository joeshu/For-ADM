"use strict";

const DEFAULT_SITE = "https://51cg1.com";
const DEFAULT_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

// 51吃瓜 Mirages 主题默认 AES-128-CBC 封面密钥与 IV（UTF-8 16 字节）
const DEFAULT_POSTER_KEY = "f5d965df75336270";
const DEFAULT_POSTER_IV = "97b60394abc2fbe1";

// 在首页生成横向货架的主力分类，其余动态发现的分类自动标为 home: false（仍可在分类栏点击浏览）
const HOME_CATEGORY_SLUGS = new Set(["all", "wpcz", "rdsj", "cbdj", "whmx", "thjx"]);

const FALLBACK_CATEGORIES = [
  { label: "最新首页", value: "all" },
  { label: "今日吃瓜", value: "wpcz" },
  { label: "热门大瓜", value: "rdsj" },
  { label: "AI成人短剧", value: "cbdj" },
  { label: "明星爆料", value: "whmx" },
  { label: "探花精选", value: "thjx" },
  { label: "吃瓜新闻", value: "cgxw", home: false }
];

WeBox.define({
  api: "1.5",
  id: "com.cg51.webox",
  name: "51吃瓜",
  version: "1.0.1",
  allowHttp: true,
  cache: { list: 180, detail: 120, filters: 3600 },
  requires: ["html", "imageDecoder"],

  settings: {
    fields: [
      {
        key: "site",
        label: "站点地址",
        type: "url",
        default: DEFAULT_SITE,
        required: true,
        placeholder: DEFAULT_SITE,
        help: "51吃瓜可用域名，主域名无法访问时可在此替换为最新备用地址"
      },
      {
        key: "decodePoster",
        label: "解密加密封面",
        type: "boolean",
        default: true,
        help: "51吃瓜封面通常经过 AES-CBC 加密，开启后由宿主原生解密显示"
      },
      {
        key: "posterKey",
        label: "自定义封面密钥",
        type: "text",
        default: "",
        maxLength: 64,
        placeholder: "留空使用默认密钥",
        help: "支持 16/24/32 字节 UTF-8 文本，或 32/48/64 位十六进制字符串",
        showWhen: { key: "decodePoster", equals: true }
      },
      {
        key: "posterIv",
        label: "自定义封面 IV",
        type: "text",
        default: "",
        maxLength: 64,
        placeholder: "留空使用默认 IV",
        help: "支持 16 字节 UTF-8 文本，或 32 位十六进制字符串",
        showWhen: { key: "decodePoster", equals: true }
      }
    ]
  },

  async filters(ctx) {
    const baseUrl = getBaseUrl(ctx);
    const res = await fetchHtml(ctx, baseUrl + "/", baseUrl + "/");
    const $ = ctx.html.load(res.html);
    const options = parseCategories($);

    return [
      {
        key: "category",
        label: "分类",
        type: "select",
        default: "all",
        options
      }
    ];
  },

  async list(ctx, req) {
    const baseUrl = getBaseUrl(ctx);
    const page = parseCursor(ctx, req.cursor);
    const category = normalizeSlug((req.filters && req.filters.category) || "all");

    let targetUrl;
    if (category === "all") {
      targetUrl = page === 1 ? baseUrl + "/" : baseUrl + "/page/" + page + "/";
    } else {
      const encodedSlug = encodeURIComponent(category);
      targetUrl =
        page === 1
          ? baseUrl + "/category/" + encodedSlug + "/"
          : baseUrl + "/category/" + encodedSlug + "/" + page + "/";
    }

    const res = await fetchHtml(ctx, targetUrl, baseUrl + "/");
    const $ = ctx.html.load(res.html);
    const items = parseArticles(ctx, $, res.url, baseUrl);
    const nextCursor = parseNextPage($, page);

    return { items, nextCursor };
  },

  async search(ctx, req) {
    const query = String(req.query || "").trim();
    if (!query) {
      return { items: [], nextCursor: null };
    }

    const baseUrl = getBaseUrl(ctx);
    const page = parseCursor(ctx, req.cursor);
    const encodedQuery = encodeURIComponent(query);
    const targetUrl =
      page === 1
        ? baseUrl + "/search/" + encodedQuery + "/"
        : baseUrl + "/search/" + encodedQuery + "/" + page + "/";

    const res = await fetchHtml(ctx, targetUrl, baseUrl + "/");
    const $ = ctx.html.load(res.html);
    const items = parseArticles(ctx, $, res.url, baseUrl);
    const nextCursor = parseNextPage($, page);

    return { items, nextCursor };
  },

  async detail(ctx, req) {
    const contentId = parseContentId(ctx, req.id);
    const baseUrl = getBaseUrl(ctx);
    const articleUrl = baseUrl + "/archives/" + contentId + "/";

    const res = await fetchHtml(ctx, articleUrl, baseUrl + "/");
    const parsed = parseArticleDetail(ctx, res.html, res.url, baseUrl);

    const episodes = parsed.videos.map((video, index) => {
      const ep = {
        id: "ep-" + (index + 1),
        name:
          parsed.videos.length === 1
            ? video.name || "正片"
            : video.name || "视频 " + (index + 1)
      };
      if (video.poster) {
        ep.poster = video.poster;
      }
      return ep;
    });

    const kind =
      episodes.length > 1 ? "series" : episodes.length === 1 ? "movie" : "unknown";

    const result = {
      id: String(req.id),
      kind,
      groups:
        episodes.length > 0
          ? [{ id: "main", name: "默认线路", episodes }]
          : []
    };

    if (parsed.title) result.title = parsed.title;
    if (parsed.subtitle) result.subtitle = parsed.subtitle;
    if (parsed.summary) result.summary = parsed.summary;
    if (parsed.poster) result.poster = parsed.poster;
    if (supportsExternalUrl(ctx)) result.externalUrl = res.url || articleUrl;

    return result;
  },

  async play(ctx, req) {
    const contentId = parseContentId(ctx, req.contentId);
    if (req.groupId !== "main") {
      ctx.fail("NOT_FOUND", "线路分组不存在，请重新打开详情");
    }

    const epMatch = /^ep-([1-9][0-9]*)$/.exec(String(req.episodeId || ""));
    if (!epMatch) {
      ctx.fail("NOT_FOUND", "选集标识无效，请重新打开详情");
    }
    const episodeIndex = Number(epMatch[1]) - 1;

    const baseUrl = getBaseUrl(ctx);
    const articleUrl = baseUrl + "/archives/" + contentId + "/";

    // play 阶段始终实时抓取文章页，确保 auth_key 等临时签名有效并响应 req.refresh
    const res = await fetchHtml(ctx, articleUrl, baseUrl + "/");
    const parsed = parseArticleDetail(ctx, res.html, res.url, baseUrl);

    if (episodeIndex < 0 || episodeIndex >= parsed.videos.length) {
      ctx.fail("NOT_FOUND", "对应视频不存在或已变动，请刷新详情");
    }

    const targetVideo = parsed.videos[episodeIndex];
    const finalPageUrl = res.url || articleUrl;
    const playHeaders = {
      "User-Agent": DEFAULT_UA,
      Referer: finalPageUrl,
      Origin: ctx.url.origin(finalPageUrl)
    };

    const sources = [];
    for (let i = 0; i < targetVideo.sources.length; i++) {
      ctx.signal.throwIfAborted();
      const candidate = targetVideo.sources[i];
      const mime = inferMime(candidate.url, candidate.type);
      const isDash = mime === "application/dash+xml";

      if (req.purpose === "download" && isDash) {
        continue;
      }

      const sourceItem = {
        id: candidate.id || "line-" + (i + 1),
        name: clampText(candidate.name || (targetVideo.sources.length === 1 ? "默认线路" : "线路 " + (i + 1)), 240),
        url: candidate.url,
        headers: playHeaders,
        downloadable: !isDash
      };
      if (mime) {
        sourceItem.mime = mime;
      }
      sources.push(sourceItem);
    }

    if (sources.length === 0) {
      if (req.purpose === "download" && targetVideo.sources.length > 0) {
        ctx.fail("UNSUPPORTED", "该视频格式暂不支持离线下载");
      }
      return { sources: [] };
    }

    return { sources };
  }
});

// ======================== 配置与校验辅助 ========================

function getBaseUrl(ctx) {
  const raw = String((ctx.settings && ctx.settings.site) || DEFAULT_SITE).trim();
  if (!/^https?:\/\/(?![^/?#]*@)[^/?#\s]+\/?$/i.test(raw)) {
    ctx.fail("CONFIG_REQUIRED", "站点地址只填写域名，不要包含路径、参数或账号信息", { fields: ["site"] });
  }
  try { return ctx.url.origin(raw); }
  catch (_) { ctx.fail("CONFIG_REQUIRED", "站点地址格式无效，请检查域名与端口", { fields: ["site"] }); }
}

function parseCursor(ctx, cursor) {
  if (cursor === null || cursor === undefined) {
    return 1;
  }
  if (typeof cursor !== "string" || !/^[1-9][0-9]*$/.test(cursor)) {
    ctx.fail("INVALID_RESPONSE", "分页游标格式无效");
  }
  const page = Number(cursor);
  if (!Number.isSafeInteger(page) || page < 2) {
    ctx.fail("INVALID_RESPONSE", "分页游标超出有效范围");
  }
  return page;
}

function parseContentId(ctx, rawId) {
  const idStr = String(rawId || "").trim();
  if (/^\d+$/.test(idStr)) {
    return idStr;
  }
  const match = /\/archives\/(\d+)\/?/.exec(idStr);
  if (match) {
    return match[1];
  }
  ctx.fail("NOT_FOUND", "无效的内容标识");
}

function normalizeSlug(raw) {
  const slug = String(raw || "").trim();
  if (!slug || slug === "all") return "all";
  return slug.replace(/^\/+|\/+$/g, "");
}

function supportsExternalUrl(ctx) {
  return Boolean(ctx.capabilities && ctx.capabilities.externalUrl);
}

// ======================== 网络请求与门禁检测 ========================

async function fetchHtml(ctx, url, referer) {
  ctx.signal.throwIfAborted();
  const headers = {
    "User-Agent": DEFAULT_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
  if (referer) {
    headers.Referer = referer;
  }

  const response = await ctx.http.get(url, {
    headers,
    responseType: "text",
    timeoutMs: 16000,
    maxResponseBytes: 3145728
  });

  ctx.signal.throwIfAborted();

  if (response.status === 404) {
    ctx.fail("NOT_FOUND", "目标页面不存在或已删除", { httpStatus: 404 });
  }
  if (response.status === 429) {
    ctx.fail("RATE_LIMITED", "请求过于频繁，请稍后重试", {
      httpStatus: 429,
      recoverable: true
    });
  }

  const html = typeof response.data === "string" ? response.data : "";

  if (isSecurityChallenge(response.status, html, response.headers)) {
    ctx.fail("INTERACTION_REQUIRED", "站点触发安全验证，请稍后重试或更换可用域名", {
      httpStatus: response.status,
      fields: ["site"],
      recoverable: true
    });
  }

  if (response.status === 401 || response.status === 403) {
    ctx.fail("AUTH_REQUIRED", "站点拒绝了当前访问，请检查域名和访问状态", { httpStatus: response.status });
  }

  if (response.status < 200 || response.status >= 300) {
    ctx.fail("NETWORK", "站点请求失败（HTTP " + response.status + "）", {
      httpStatus: response.status,
      recoverable: true
    });
  }

  if (!html.trim()) {
    ctx.fail("INVALID_RESPONSE", "站点返回空页面，请检查域名是否有效", {
      fields: ["site"],
      recoverable: true
    });
  }

  return { html, url: response.url || url };
}

function isSecurityChallenge(status, html, headers) {
  if (headers && Object.keys(headers).some(key => key.toLowerCase() === "cf-mitigated" && String(headers[key]).toLowerCase() === "challenge")) return true;
  if (!html) return status === 403 || status === 503;
  const sample = html.slice(0, 65536);
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(sample);
  if (title && /just a moment|checking your browser|attention required.*cloudflare|access restricted|access denied/i.test(title[1])) return true;
  if (/\bid\s*=\s*["'](?:challenge-form|cf-browser-verification)["']/i.test(sample)) return true;
  return (status === 403 || status === 503) && /challenge-platform|cf-turnstile|verify you are human/i.test(sample);
}

// ======================== 分类与列表解析 ========================

function parseCategories($) {
  const discovered = new Map();
  const ordered = [{ label: "最新首页", value: "all" }];
  discovered.set("all", true);

  $("a[href*='/category/']").each((_, el) => {
    const href = String($(el).attr("href") || "").trim();
    const match = /\/category\/([^/?#]+)\/?(?:$|[?#])/.exec(href);
    if (!match) return;

    let slug;
    try {
      slug = decodeURIComponent(match[1]).trim();
    } catch (_) {
      slug = match[1].trim();
    }
    if (!slug || discovered.has(slug)) return;

    const label = clampText(cleanText($(el).text()), 80);
    if (!label) return;

    discovered.set(slug, true);
    const opt = { label, value: slug };
    if (!HOME_CATEGORY_SLUGS.has(slug)) {
      opt.home = false;
    }
    ordered.push(opt);
  });

  if (ordered.length <= 1) {
    return FALLBACK_CATEGORIES.slice();
  }

  // 将主力分类置前，保持首页货架与常用入口紧凑
  const pinned = [ordered[0]];
  const rest = [];
  for (let i = 1; i < ordered.length; i++) {
    if (HOME_CATEGORY_SLUGS.has(ordered[i].value)) {
      pinned.push(ordered[i]);
    } else {
      rest.push(ordered[i]);
    }
  }

  return pinned.concat(rest).slice(0, 500);
}

function parseArticles(ctx, $, pageUrl, baseUrl) {
  let $nodes = $("#index article, #archive article, .post-list article, main article");
  if ($nodes.length === 0) {
    $nodes = $("article, .post-card");
  }

  const items = [];
  const seenIds = new Set();

  $nodes.each((_, el) => {
    ctx.signal.throwIfAborted();
    const $card = $(el);
    if (isAdElement($card)) return;

    const linkInfo = findArchiveLink(ctx, $, $card, pageUrl);
    if (!linkInfo || seenIds.has(linkInfo.id)) {
      return;
    }

    const title = extractCardTitle($, $card, linkInfo.$a);
    if (!title) {
      return;
    }

    seenIds.add(linkInfo.id);

    const subtitle = extractCardSubtitle($, $card);
    const coverInfo = extractCardCover($, $card);
    const poster = coverInfo
      ? buildPoster(ctx, coverInfo.url, pageUrl, baseUrl, coverInfo.encrypted)
      : null;

    const card = {
      id: linkInfo.id,
      title,
      kind: "unknown"
    };
    if (poster) card.poster = poster;
    if (subtitle) card.subtitle = subtitle;
    if (supportsExternalUrl(ctx)) card.externalUrl = linkInfo.url;

    items.push(card);
  });

  return items.slice(0, 1000);
}

function findArchiveLink(ctx, $, $card, pageUrl) {
  let found = null;
  $card.find("a[href]").each((_, aEl) => {
    if (found) return;
    const href = String($(aEl).attr("href") || "").trim();
    if (!href) return;
    const match = /\/archives\/(\d+)\/?(?:$|[?#])/.exec(href);
    if (!match) return;

    const absUrl = resolveHttpUrl(ctx, href, pageUrl);
    if (!absUrl) return;
    found = { id: match[1], url: absUrl, $a: $(aEl) };
  });
  return found;
}

function extractCardTitle($, $card, $anchor) {
  const candidates = [
    $card.find(".post-card-title").first().text(),
    $card.find("h2, h3, .title").first().text(),
    $anchor.attr("title"),
    $anchor.text()
  ];
  for (let i = 0; i < candidates.length; i++) {
    const text = clampText(cleanText(candidates[i]), 240);
    if (text) return text;
  }
  return "";
}

function extractCardSubtitle($, $card) {
  const parts = [];
  const metaBlocks = $card.find(".post-card-info, .post-card-meta, .post-meta");
  if (metaBlocks.length > 0) {
    metaBlocks.each((_, el) => {
      const text = cleanText($(el).text());
      if (text && parts.indexOf(text) === -1) {
        parts.push(text);
      }
    });
  } else {
    const timeText = cleanText($card.find("time").first().text());
    if (timeText) parts.push(timeText);
  }
  return clampText(parts.join(" · "), 1024);
}

const ENCRYPTED_IMAGE_ATTRIBUTES = ["z-bg-loader-url", "x-bg-loader-url", "z-image-loader-url", "x-image-loader-url", "data-xkrkllgl"];
const AD_SELECTOR = ".ad-item, .ads, .ad-box, .advertisement, [data-ad]";

function isAdElement($el) { return $el.is(AD_SELECTOR) || $el.closest(AD_SELECTOR).length > 0; }
function encryptedImagePath(url) {
  // Match the site's is_cdnimg contract; a .jpg suffix alone proves nothing.
  return /\/(?:xiao|upload\/upload|upload_01|uploads)\//i.test(String(url || ""));
}
function usableImage(raw) {
  const value = String(raw || "").trim();
  if (!value || /^(?:data|javascript|blob):/i.test(value)) return "";
  if (/\/(?:post-card-comment(?:@\dx)?|loading|placeholder|avatar-default)\.[a-z]+(?:[?#]|$)/i.test(value)) return "";
  return value;
}
function imageInfo($el) {
  if (isAdElement($el)) return null;
  for (const attr of ENCRYPTED_IMAGE_ATTRIBUTES) {
    const url = usableImage($el.attr(attr));
    if (url) return { url, encrypted: true };
  }
  const background = /background-image\s*:\s*url\(\s*(['"]?)(.*?)\1\s*\)/i.exec(String($el.attr("style") || ""));
  const url = usableImage(background && background[2]) || usableImage($el.attr("data-original")) || usableImage($el.attr("data-src")) || usableImage($el.attr("src"));
  return url ? { url, encrypted: encryptedImagePath(url) } : null;
}
function firstImage($, $scope) {
  const selector = ENCRYPTED_IMAGE_ATTRIBUTES.map(attr => "[" + attr + "]").join(",") + ",.blog-background,[style*='background-image'],img";
  let found = null;
  $scope.filter(selector).add($scope.find(selector)).each((_, node) => { if (!found) found = imageInfo($(node)); });
  if (found) return found;
  // Legacy calls are considered inside this content/card, never across the page.
  $scope.find("script").each((_, node) => {
    if (found || isAdElement($(node))) return;
    const call = /\bloadBannerDirect\s*\(\s*((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'))/.exec($(node).html() || "");
    const url = call ? usableImage(decodeJsString(call[1])) : "";
    if (url) found = { url, encrypted: encryptedImagePath(url) };
  });
  return found;
}
function extractCardCover($, $card) { return firstImage($, $card); }

function parseNextPage($, currentPage) {
  const nextSelectors = [
    ".page-navigator .next a",
    ".page-navigator a.next",
    ".pagination .next a",
    ".pagination a.next",
    "li.next a",
    "a[rel='next']"
  ];

  for (let i = 0; i < nextSelectors.length; i++) {
    const $next = $(nextSelectors[i]).first();
    if ($next.length > 0) {
      const href = String($next.attr("href") || "").trim();
      const extracted = extractPageNumberFromHref(href);
      if (extracted !== null && extracted > currentPage) {
        return String(extracted);
      }
      if (href && href !== "#" && !href.toLowerCase().startsWith("javascript:")) {
        return String(currentPage + 1);
      }
    }
  }

  let hasHigherPage = false;
  $(".page-navigator a, .pagination a").each((_, el) => {
    if (hasHigherPage) return;
    const text = cleanText($(el).text());
    const href = String($(el).attr("href") || "").trim();
    if (!href || href === "#") return;

    if (text === "下一页" || text === "»" || text === ">") {
      hasHigherPage = true;
      return;
    }

    if (/^\d+$/.test(text) && Number(text) > currentPage) {
      hasHigherPage = true;
      return;
    }

    const fromHref = extractPageNumberFromHref(href);
    if (fromHref !== null && fromHref > currentPage) {
      hasHigherPage = true;
    }
  });

  return hasHigherPage ? String(currentPage + 1) : null;
}

function extractPageNumberFromHref(href) {
  if (!href) return null;
  const pathMatch = /\/(?:page|category\/[^/?#]+|search\/[^/?#]+)\/(\d+)\/?(?:$|[?#])/.exec(href);
  if (pathMatch) {
    return Number(pathMatch[1]);
  }
  const queryMatch = /[?&]page=(\d+)(?:&|$)/.exec(href);
  if (queryMatch) {
    return Number(queryMatch[1]);
  }
  return null;
}

// ======================== 详情与视频解析 ========================

function parseArticleDetail(ctx, html, pageUrl, baseUrl) {
  const $ = ctx.html.load(html);

  const title = extractDetailTitle($);
  const subtitle = extractDetailSubtitle($);
  const summary = extractDetailSummary($);
  const coverInfo = extractDetailCover($, html);
  const poster = coverInfo
    ? buildPoster(ctx, coverInfo.url, pageUrl, baseUrl, coverInfo.encrypted)
    : null;

  const videos = extractDetailVideos(ctx, $, html, pageUrl, baseUrl);

  return { title, subtitle, summary, poster, videos };
}

function extractDetailTitle($) {
  const candidates = [
    $("h1.post-title").first().text(),
    $(".post-title").first().text(),
    $("article h1, main h1, h1").first().text(),
    $("meta[property='og:title']").attr("content"),
    $("title").first().text()
  ];

  for (let i = 0; i < candidates.length; i++) {
    let text = cleanText(candidates[i]);
    if (!text) continue;
    text = text.replace(/\s*[-|_]\s*51吃瓜.*$/i, "").trim();
    text = clampText(text, 240);
    if (text) return text;
  }
  return "";
}

function extractDetailSubtitle($) {
  const parts = [];
  const metaText = cleanText($(".post-meta, .post-info, article header .meta").first().text());
  if (metaText) parts.push(metaText);

  const tags = [];
  $(".post-tags a, .tags a, a[rel='tag']").each((_, el) => {
    const t = cleanText($(el).text());
    if (t && tags.indexOf(t) === -1) tags.push(t);
  });
  if (tags.length > 0) {
    parts.push(tags.slice(0, 6).join(" / "));
  }
  return clampText(parts.join(" · "), 1024);
}

function extractDetailSummary($) {
  const $content = $(".post-content, #post .content, article .content").first();
  if ($content.length === 0) return "";

  const $clone = $content.clone();
  $clone.find("script, style, .dplayer, .ads, .ad-box, iframe").remove();

  const paragraphs = [];
  $clone.find("p, blockquote, h2, h3, h4").each((_, el) => {
    const line = cleanText($(el).text());
    if (line) paragraphs.push(line);
  });

  const text =
    paragraphs.length > 0 ? paragraphs.join("\n\n") : cleanText($clone.text());
  return clampText(text, 65536);
}

function extractDetailCover($) {
  const content = firstImage($, $(".post-content, #post .content, article .content").first());
  if (content) return content;
  const header = firstImage($, $(".post-cover, .post-banner, .post-header, article header").first());
  if (header) return header;
  const url = usableImage($("meta[property='og:image']").attr("content"));
  return url ? { url, encrypted: encryptedImagePath(url) } : null;
}

// A bounded reader for static JS data. Unsupported expressions are skipped,
// including DPlayer's DOM container calls. No page JavaScript is executed.
function staticJsLiteral(source, from = 0) {
  let at = from, steps = 0;
  if (source.length > 131072) return null;
  function space() {
    while (at < source.length) {
      if (/\s/.test(source[at])) { at++; continue; }
      if (source.slice(at, at + 2) === "//") { const end = source.indexOf("\n", at + 2); at = end < 0 ? source.length : end + 1; continue; }
      if (source.slice(at, at + 2) === "/*") { const end = source.indexOf("*/", at + 2); at = end < 0 ? source.length : end + 2; continue; }
      break;
    }
  }
  function string() {
    const start = at, quote = source[at++];
    while (at < source.length) {
      const char = source[at++];
      if (char === "\\") { at++; continue; }
      if (char === quote) return decodeJsString(source.slice(start, at));
    }
    throw Error("Unterminated static string");
  }
  function skipExpression() {
    let depth = 0;
    while (at < source.length) {
      const char = source[at];
      if (char === '"' || char === "'") { string(); continue; }
      if (char === String.fromCharCode(96)) { at++; while (at < source.length) { const next = source[at++]; if (next === "\\") at++; else if (next === String.fromCharCode(96)) break; } continue; }
      if (source.slice(at, at + 2) === "//" || source.slice(at, at + 2) === "/*") { space(); continue; }
      if (char === "," && depth === 0 || (char === "}" || char === "]" || char === ")") && depth === 0) return;
      if (char === "(" || char === "[" || char === "{") depth++;
      if (char === ")" || char === "]" || char === "}") depth--;
      at++;
    }
  }
  function value(depth) {
    if (++steps > 4096 || depth > 16) throw Error("Static config exceeds limits");
    space();
    const char = source[at];
    if (char === '"' || char === "'") return string();
    if (char === "{" || char === "[") {
      const array = char === "[", close = array ? "]" : "}", out = array ? [] : Object.create(null);
      at++; space();
      while (at < source.length && source[at] !== close) {
        if (source[at] === ",") { at++; space(); continue; }
        const begin = at;
        let key;
        if (!array) {
          if (source[at] === '"' || source[at] === "'") key = string();
          else { const match = /^[A-Za-z_$][\w$]*/.exec(source.slice(at)); if (match) { key = match[0]; at += key.length; } }
          space();
          if (key === undefined || source[at] !== ":") { at = begin; skipExpression(); if (source[at] === ",") { at++; space(); continue; } break; }
          at++;
        }
        let parsed = value(depth + 1);
        space();
        if (source[at] !== "," && source[at] !== close) { skipExpression(); parsed = undefined; }
        if (array) out.push(parsed);
        else if (!["__proto__", "prototype", "constructor"].includes(key)) out[key] = parsed;
        if (source[at] === ",") at++;
        else if (source[at] !== close) break;
        space();
      }
      if (source[at] !== close) throw Error("Unclosed static config");
      at++; return out;
    }
    const literal = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w$.])/.exec(source.slice(at));
    if (literal) { at += literal[0].length; return JSON.parse(literal[0]); }
    skipExpression(); return undefined;
  }
  try { return value(0); } catch (_) { return null; }
}

function decodeJsString(literal) {
  if (typeof literal !== "string" || literal.length < 2 || literal.length > 32768 || !['"', "'"].includes(literal[0]) || literal.at(-1) !== literal[0]) return "";
  let out = "";
  for (let i = 1; i < literal.length - 1; i++) {
    let char = literal[i];
    if (char !== "\\") { out += char; continue; }
    char = literal[++i];
    const escapes = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0" };
    if (char === "\n") continue;
    if (char === "\r") { if (literal[i + 1] === "\n") i++; continue; }
    if (char === "u" || char === "x") {
      const length = char === "u" ? 4 : 2, hex = literal.slice(i + 1, i + 1 + length);
      if (hex.length !== length || !/^[\da-f]+$/i.test(hex)) return "";
      out += String.fromCharCode(parseInt(hex, 16)); i += length;
    } else out += Object.prototype.hasOwnProperty.call(escapes, char) ? escapes[char] : char;
  }
  return out;
}

function extractDetailVideos(ctx, $, html, pageUrl, baseUrl) {
  const videos = [], byUrl = new Map();
  let $content = $(".post-content, #post .content, article .content").first();
  if (!$content.length) $content = $("article, main").first();
  if (!$content.length) $content = $("body");
  function add(rawSources, name, pic) {
    const sources = [], seen = new Set();
    for (const raw of rawSources.slice(0, 32)) {
      const url = resolveHttpUrl(ctx, raw.url, pageUrl);
      if (!url || seen.has(url)) continue;
      seen.add(url); sources.push({ name: cleanText(raw.name), url, type: String(raw.type || "") });
    }
    if (!sources.length) return;
    const matches = [...new Set(sources.map(source => byUrl.get(source.url)).filter(Boolean))];
    let video = matches[0];
    if (!video) {
      video = { name: clampText(name, 240), poster: pic ? buildPoster(ctx, pic, pageUrl, baseUrl, encryptedImagePath(pic)) : null, sources: [] };
      videos.push(video);
    }
    for (const previous of matches.slice(1)) {
      for (const source of previous.sources) if (!video.sources.some(item => item.url === source.url)) video.sources.push(source);
      videos.splice(videos.indexOf(previous), 1);
    }
    for (const source of sources) if (!video.sources.some(item => item.url === source.url)) video.sources.push(source);
    if (!video.name && name) video.name = clampText(name, 240);
    if (!video.poster && pic) video.poster = buildPoster(ctx, pic, pageUrl, baseUrl, encryptedImagePath(pic));
    for (const source of video.sources) byUrl.set(source.url, video);
  }
  function configVideo(config, $element) {
    const video = config && config.video;
    if (!video || typeof video !== "object") return;
    const sources = [];
    if (Array.isArray(video.quality)) for (const quality of video.quality) {
      if (quality && typeof quality === "object" && typeof quality.url === "string") sources.push({ url: quality.url, type: quality.type || video.type, name: quality.name });
    }
    if (typeof video.url === "string") sources.push({ url: video.url, type: video.type, name: "默认线路" });
    add(sources, findNearbyVideoCaption($, $element), typeof video.pic === "string" ? video.pic : "");
  }
  const selectors = "[data-config], script, video, a[href]";
  $content.filter(selectors).add($content.find(selectors)).each((_, node) => {
    ctx.signal.throwIfAborted();
    const $element = $(node);
    if (isAdElement($element)) return;
    if ($element.attr("data-config")) {
      const raw = $element.attr("data-config");
      if (raw.length <= 131072) {
        let config;
        try { config = JSON.parse(raw); } catch (_) {}
        if (config) configVideo(config, $element);
      }
    }
    if (node.name === "script") {
      const script = $element.html() || "";
      if (script.length > 131072) return;
      const constructor = /\bnew\s+DPlayer\s*\(\s*(?=\{)/g;
      let match;
      while ((match = constructor.exec(script)) !== null) configVideo(staticJsLiteral(script, constructor.lastIndex), $element);
    }
    if (node.name === "video") {
      const sources = [];
      if ($element.attr("src")) sources.push({ url: $element.attr("src"), type: $element.attr("type") });
      $element.find("source[src]").each((index, child) => sources.push({ url: $(child).attr("src"), type: $(child).attr("type"), name: $(child).attr("label") || $(child).attr("res") || "线路 " + (index + 1) }));
      add(sources, findNearbyVideoCaption($, $element), $element.attr("poster"));
    }
    if (node.name === "a" && inferMime($element.attr("href"), "")) add([{ url: $element.attr("href") }], cleanText($element.text()), "");
  });
  const $text = $content.clone();
  $text.find("script, style, video, [data-config], " + AD_SELECTOR).remove();
  const links = /https?:\/\/[^\s"'<>\\]+\.m3u8(?:\?[^\s"'<>\\]*)?/gi;
  let match;
  while ((match = links.exec($text.text())) !== null) add([{ url: match[0], type: "hls" }], "", "");
  for (const video of videos) video.sources.forEach((source, index) => {
    source.id = video.sources.length === 1 ? "main" : "q-" + (index + 1);
    if (!source.name) source.name = video.sources.length === 1 ? "默认线路" : "线路 " + (index + 1);
  });
  return videos;
}

function findNearbyVideoCaption($, $el) {
  const $prev = $el.prev("p, h2, h3, h4, strong");
  if ($prev.length === 0) return "";
  const text = cleanText($prev.text());
  if (!text || text.length > 36) return "";
  if (/下载\s*app|评论区|点击观看|广告/i.test(text)) return "";
  return text;
}

// ======================== 加密封面与工具函数 ========================

function buildPoster(ctx, rawUrl, pageUrl, baseUrl, encrypted) {
  const url = resolveHttpUrl(ctx, rawUrl, pageUrl);
  if (!url) return null;

  const useDecode =
    encrypted &&
    ctx.settings &&
    ctx.settings.decodePoster !== false &&
    Boolean(ctx.capabilities && ctx.capabilities.imageDecoder);

  const useHeaders = Boolean(ctx.capabilities && ctx.capabilities.imageHeaders);

  if (!useDecode && !useHeaders) {
    return url;
  }

  const posterObj = { url };

  if (useHeaders) {
    posterObj.headers = {
      "User-Agent": DEFAULT_UA,
      Referer: baseUrl + "/"
    };
  }

  if (useDecode) {
    const keyHex = normalizeAesHex(
      ctx,
      ctx.settings.posterKey,
      DEFAULT_POSTER_KEY,
      "posterKey",
      [32, 48, 64]
    );
    const ivHex = normalizeAesHex(
      ctx,
      ctx.settings.posterIv,
      DEFAULT_POSTER_IV,
      "posterIv",
      [32]
    );
    posterObj.decode = {
      algorithm: "aes-cbc",
      key: keyHex,
      iv: ivHex,
      padding: "pkcs7"
    };
  }

  return posterObj;
}

function normalizeAesHex(ctx, rawInput, fallbackUtf8, fieldKey, allowedHexLengths) {
  const value = String(rawInput || "").trim();
  if (!value) {
    return utf8ToHex(fallbackUtf8);
  }

  if (/^[0-9a-fA-F]+$/.test(value) && allowedHexLengths.indexOf(value.length) !== -1) {
    return value.toLowerCase();
  }

  const encoded = utf8ToHex(value);
  if (allowedHexLengths.indexOf(encoded.length) !== -1) {
    return encoded;
  }

  ctx.fail("CONFIG_REQUIRED", "封面解密参数长度无效，请检查密钥或 IV 配置", {
    fields: [fieldKey]
  });
}

function utf8ToHex(str) {
  const bytes = new TextEncoder().encode(str);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function resolveHttpUrl(ctx, rawUrl, baseUrl) {
  const raw = String(rawUrl || "").trim();
  if (!raw || raw.length > 8192 || /[\x00-\x1f\x7f\\]/.test(raw) || /^(?:data|javascript|blob):/i.test(raw)) return "";
  try {
    const resolved = ctx.url.resolve(raw, baseUrl);
    return /^https?:\/\/(?![^/?#]*@)/i.test(resolved) ? resolved : "";
  } catch (_) { return ""; }
}

function inferMime(url, hintType) {
  const path = String(url || "").split(/[?#]/, 1)[0].toLowerCase();
  const hint = String(hintType || "").toLowerCase().split(";", 1)[0].trim();
  if (/\.m3u8$/.test(path) || ["hls", "application/vnd.apple.mpegurl", "application/x-mpegurl"].includes(hint)) return "application/vnd.apple.mpegurl";
  if (/\.mp4$/.test(path) || hint === "mp4" || hint === "video/mp4") return "video/mp4";
  if (/\.mpd$/.test(path) || hint === "dash" || hint === "application/dash+xml") return "application/dash+xml";
  if (/\.flv$/.test(path) || hint === "flv" || hint === "video/x-flv") return "video/x-flv";
  return "";
}

function cleanText(raw) {
  return String(raw || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clampText(text, maxLen) {
  const str = String(text || "");
  return str.length <= maxLen ? str : str.slice(0, maxLen).trim();
}