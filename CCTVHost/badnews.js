const BADNEWS_SITE = "https://bad.news";
const BADNEWS_CATEGORIES = [
  {label: "热门", value: "hot", path: "/sort-hot"},
  {label: "最新", value: "new", path: "/sort-new"},
  {label: "短视频", value: "short", path: "/tag/porn", home: false},
  {label: "长视频", value: "long", path: "/tag/long-porn", home: false},
  {label: "H 动漫", value: "dm", path: "/dm"},
  {label: "得分", value: "score", path: "/sort-score", home: false},
  {label: "精选", value: "better", path: "/sort-better", home: false}
];
const BADNEWS_ID = /^(t|dm):([1-9]\d{0,15})$/;
const BADNEWS_NUMBER = /^[1-9]\d{0,15}$/;
const BADNEWS_VIDEO_TAGS = 'a[href="/tag/porn"], a[href="/tag/long-porn"]';
const BADNEWS_POST_TITLE = "a.title, a.nm.jump";
const BADNEWS_HLS = "application/vnd.apple.mpegurl";

WeBox.define({
  api: "1.5",
  id: "news.bad.webox",
  name: "Bad.news",
  version: "1.0.1",
  icon: BADNEWS_SITE + "/favicon.ico",
  allowHttp: false,
  requires: ["html"],
  cache: {list: 120, detail: 60},
  settings: {fields: [{
    key: "ageConfirmed", label: "已满 18 岁并同意 Bad.news 使用 Cookie",
    type: "boolean", default: true
  }]},

  async filters() {
    return [{
      key: "category", label: "栏目", type: "select", default: "hot", searchable: true,
      options: BADNEWS_CATEGORIES.map(({path, ...option}) => option)
    }];
  },

  async list(ctx, req) {
    const category = req.filters.category || "hot";
    const entry = BADNEWS_CATEGORIES.find(option => option.value === category);
    if (!entry) ctx.fail("NOT_FOUND", "Bad.news 没有该栏目");
    return badNewsBrowse(ctx, req, entry.path, category === "dm");
  },

  async search(ctx, req) {
    const query = String(req.query || "").trim();
    if (!query) return {items: [], nextCursor: null};
    const isAnime = req.filters.category === "dm";
    const encoded = encodeURIComponent(query);
    const path = isAnime ? `/dm/search/q-${encoded}` : `/search/q-${encoded}/type-porn`;
    return badNewsBrowse(ctx, req, path, isAnime);
  },

  async detail(ctx, req) {
    const {$, url, entry, heading, videos, isAnime} = await badNewsOpenVideo(ctx, req.id, req.refresh);
    const titleNode = isAnime ? heading : heading.children(BADNEWS_POST_TITLE).first();
    const title = badNewsText(titleNode.text()) || badNewsText($("meta[property='og:title']").attr("content"));
    const summaryNode = isAnime ? entry.find(".detail-content") : entry.find(".usertext-body .md");
    const summary = badNewsText(summaryNode.first().text());
    const poster = badNewsUrl(ctx, videos.first().attr("poster") || $("meta[property='og:image']").attr("content"), url);
    const subtitle = badNewsSubtitle(entry);
    const media = badNewsMedia(ctx, $, videos, url);

    return {
      id: req.id, kind: "movie",
      ...(title ? {title: title.slice(0, 240)} : {}),
      ...(summary && summary !== title ? {summary: summary.slice(0, 65536)} : {}),
      ...(poster ? {poster} : {}),
      ...(subtitle ? {subtitle} : {}),
      ...(ctx.capabilities?.externalUrl ? {externalUrl: url} : {}),
      groups: media ? [{id: "main", name: "原站", episodes: [{id: "video", name: "正片"}]}] : []
    };
  },

  async play(ctx, req) {
    if (req.groupId !== "main" || req.episodeId !== "video") {
      ctx.fail("NOT_FOUND", "Bad.news 的播放条目不存在");
    }
    if (req.purpose === "download") ctx.fail("UNSUPPORTED", "Bad.news 脚本仅支持在线播放");
    // Some player URLs are signed with a short expiry. Always read the player page again.
    const {$, url, videos, isAnime} = await badNewsOpenVideo(ctx, req.contentId, true);
    const media = badNewsMedia(ctx, $, videos, url);
    if (!media) ctx.fail("UNSUPPORTED", "该页面没有可直连的 MP4 或 HLS 视频");
    const expires = isAnime && /[?&]expires=(\d{10})(?=&|#|$)/.exec(media.url);
    if (expires && Number(expires[1]) * 1000 <= Date.now()) {
      ctx.fail("NETWORK", "Bad.news 返回的播放地址已过期，请稍后重试", {recoverable: true});
    }
    // Bad.news sets no-referrer; its HLS player sends Origin without a Referer.
    return {sources: [{
      id: "site", name: "Bad.news 原站", url: media.url, mime: media.mime,
      ...(media.mime === BADNEWS_HLS ? {headers: {Origin: BADNEWS_SITE}} : {}),
      downloadable: false
    }]};
  }
});

async function badNewsRead(ctx, path, refresh) {
  if (ctx.settings.ageConfirmed === false) {
    ctx.fail("CONFIG_REQUIRED", "请在内容源设置中确认已满 18 岁并同意使用 Cookie", {fields: ["ageConfirmed"]});
  }
  ctx.signal.throwIfAborted();
  const response = await ctx.http.get(BADNEWS_SITE + path, {
    responseType: "text", timeoutMs: 12000, maxResponseBytes: 2 * 1024 * 1024,
    headers: {Cookie: "agree=true", ...(refresh ? {"Cache-Control": "no-cache"} : {})}
  });
  ctx.signal.throwIfAborted();

  const status = response.status;
  const details = {httpStatus: status};
  if (status === 429) ctx.fail("RATE_LIMITED", "Bad.news 请求过于频繁，请稍后重试", details);
  if (response.headers["cf-mitigated"] === "challenge") {
    ctx.fail("INTERACTION_REQUIRED", "Bad.news 要求在浏览器中完成验证", details);
  }
  if (status === 404 || status === 410) ctx.fail("NOT_FOUND", "Bad.news 页面不存在或已删除", details);
  if (status === 401 || status === 403) ctx.fail("AUTH_REQUIRED", "Bad.news 拒绝访问该页面", details);
  if (status < 200 || status >= 300) ctx.fail("NETWORK", "Bad.news 页面请求失败", details);

  const finalPath = badNewsSitePath(response.url);
  if (/^\/(?:login|member\/login)(?:\/|$)/i.test(finalPath)) {
    ctx.fail("AUTH_REQUIRED", "Bad.news 要求登录后访问该页面");
  }
  if (!finalPath || finalPath !== badNewsSitePath(BADNEWS_SITE + path) ||
      typeof response.data !== "string" || !response.data.trim()) {
    ctx.fail("INVALID_RESPONSE", "Bad.news 未返回预期页面");
  }
  const $ = ctx.html.load(response.data);
  if ($("#challenge-form, #cf-challenge-running").length || /^just a moment/i.test($("title").text().trim())) {
    ctx.fail("INTERACTION_REQUIRED", "Bad.news 要求在浏览器中完成验证");
  }
  return {$, url: response.url};
}

async function badNewsBrowse(ctx, req, prefix, isAnime) {
  const cursor = req.cursor;
  if (cursor !== null && (typeof cursor !== "string" || !/^[1-9]\d{0,5}$/.test(cursor) || Number(cursor) < 2)) {
    ctx.fail("INVALID_RESPONSE", "Bad.news 分页游标无效，请刷新目录");
  }
  const page = cursor === null ? 1 : Number(cursor);
  const path = page === 1 ? prefix : `${prefix}/page-${page}`;
  const {$, url} = await badNewsRead(ctx, path, req.refresh);
  const container = isAnime ? $(".wrap-content > .content > .spacer").first() : $(".content-left > .spacer, #hometimeline").first();
  const grid = isAnime ? container.find(".stui-vodlist").first() : container;
  if (!grid.length) ctx.fail("INVALID_RESPONSE", "未找到 Bad.news 视频目录");

  const rows = isAnime ? grid.find("article, li > .stui-vodlist__box") :
    grid.find(".link.show[data-tid], #item-container > .twi.link[data-tid]");
  const isSearch = typeof req.query === "string";
  const emptySearch = isSearch && (isAnime || /没搜索到|未找到相关内容/.test(grid.children(".link").text()));
  if (!rows.length && !emptySearch) ctx.fail("INVALID_RESPONSE", "Bad.news 未返回目录条目");
  const items = new Map();
  for (const node of rows.toArray()) {
    const row = $(node);
    const item = isAnime ? badNewsAnimeCard(ctx, row, url) : badNewsTopicCard(ctx, $, row, url);
    if (item && !items.has(item.id)) items.set(item.id, item);
  }

  const next = badNewsUrl(ctx, container.find(".pagination a.next-page[href]").first().attr("href"), url);
  const nextPath = badNewsSitePath(`${BADNEWS_SITE}${prefix}/page-${page + 1}`);
  return {items: [...items.values()], nextCursor: next && badNewsSitePath(next) === nextPath ? String(page + 1) : null};
}

function badNewsTopicCard(ctx, $, row, base) {
  const id = row.attr("data-tid");
  const heading = row.find("h3").first();
  const title = badNewsText(heading.children(BADNEWS_POST_TITLE).first().text());
  if (!BADNEWS_NUMBER.test(id || "") || !title || !heading.children(BADNEWS_VIDEO_TAGS).length) return null;
  const videos = row.find(".coverdiv video");
  if (!badNewsMedia(ctx, $, videos, base)) return null;

  const subtitle = badNewsSubtitle(row);
  const poster = badNewsUrl(ctx, videos.first().attr("poster"), base);
  return {
    id: `t:${id}`, title: title.slice(0, 240), kind: "movie",
    ...(poster ? {poster} : {}),
    ...(subtitle ? {subtitle} : {}),
    ...(ctx.capabilities?.externalUrl ? {externalUrl: `${BADNEWS_SITE}/t/${id}`} : {})
  };
}

function badNewsAnimeCard(ctx, row, base) {
  const heading = row.find(".infor h4 a.title, .stui-vodlist__detail h4.title > a").first();
  const link = badNewsUrl(ctx, heading.attr("href"), base);
  const match = /^\/dm\/play\/id-([1-9]\d{0,15})$/.exec(badNewsSitePath(link));
  const title = badNewsText(heading.text());
  if (!match || !title) return null;

  const image = row.find("a.post-thumb img, a.stui-vodlist__thumb").first();
  const rawPoster = image.attr("data-echo") || image.attr("data-echo-background") || image.attr("src");
  const poster = rawPoster && !rawPoster.includes("lightbox-blank.gif") ? badNewsUrl(ctx, rawPoster, base) : "";
  return {
    id: `dm:${match[1]}`, title: title.slice(0, 240), kind: "movie",
    ...(poster ? {poster} : {}),
    ...(ctx.capabilities?.externalUrl ? {externalUrl: link} : {})
  };
}

async function badNewsOpenVideo(ctx, id, refresh) {
  const match = typeof id === "string" && BADNEWS_ID.exec(id);
  if (!match) ctx.fail("NOT_FOUND", "Bad.news 内容编号无效");
  const isAnime = match[1] === "dm";
  const path = isAnime ? `/dm/play/id-${match[2]}` : `/t/${match[2]}`;
  const {$, url} = await badNewsRead(ctx, path, refresh);
  const entry = isAnime ? $(".wrap-content > .content .stui-player__detail").first() :
    $(".content-left > .link > .entry, #hometimeline > #item-container > .twi").first();
  if (!entry.length) ctx.fail("INVALID_RESPONSE", "未找到 Bad.news 内容详情");
  const heading = entry.find(isAnime ? "h1.title" : "h2.title, h3").first();
  if (!isAnime && !heading.children(BADNEWS_VIDEO_TAGS).length) ctx.fail("NOT_FOUND", "该帖子不属于视频栏目");
  const videos = isAnime ? $(".wrap-content > .content > .clearfix > video.my-videos") : entry.find(".usertext-body video");
  return {$, url, entry, heading, videos, isAnime};
}

function badNewsMedia(ctx, $, videos, base) {
  for (const node of videos.toArray()) {
    const video = $(node);
    const candidates = [video, ...video.children("source").toArray().map(source => $(source))];
    for (const candidate of candidates) {
      const url = badNewsUrl(ctx, candidate.attr("data-source") || candidate.attr("src"), base);
      if (!url) continue;
      const path = url.split(/[?#]/)[0];
      const type = /\.(mp4|m3u8)$/i.exec(path)?.[1] || badNewsText(candidate.attr("data-type") || candidate.attr("type"));
      if (/^(?:m3u8|application\/(?:vnd\.apple\.mpegurl|x-mpegurl))$/i.test(type)) {
        return {url, mime: BADNEWS_HLS};
      }
      if (/^(?:video\/)?mp4$/i.test(type)) return {url, mime: "video/mp4"};
    }
  }
  return null;
}

function badNewsUrl(ctx, raw, base) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value || value.startsWith("#") || /[\x00-\x20\x7f\\]/.test(value)) return "";
  try {
    const url = ctx.url.resolve(value, base);
    return url.length <= 8192 && /^https:\/\/[^/?#@]+(?=[/?#]|$)/i.test(url) ? url : "";
  } catch (_) {
    return "";
  }
}

function badNewsSitePath(url) {
  if (typeof url !== "string" || !url.startsWith(BADNEWS_SITE + "/")) return "";
  try {
    return decodeURIComponent(url.slice(BADNEWS_SITE.length).split(/[?#]/)[0]);
  } catch (_) {
    return "";
  }
}

function badNewsSubtitle(entry) {
  const duration = badNewsText(entry.find(".ct-time").first().text());
  const date = badNewsText(entry.find("time[datetime]").first().attr("datetime"));
  return [duration, date].filter(Boolean).join(" · ");
}

function badNewsText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
