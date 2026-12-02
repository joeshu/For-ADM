# -*- coding: utf-8 -*-
"""
毒舌电影 (www.duse0.com:51111) — 可可影视系站点
由用户提供的 duse0_movie_cat.py（CLI 采集器）精简而来：只保留过墙、
列表/详情/搜索/播放解析 + 线路探活，去掉 CLI/下载/导出/并发层。
- 过墙：首页返回 HTTP 850 的 cdndefend JS 校验页，sha1 爆破取 cookie
  （期望约 1/65536 命中，爆破上限 200 万次），cookie 存于模块级变量，
  同进程内重复调用不再重复求解；cookie 失效（再次遇到挑战页）自动重解。
  关键：墙把 cookie 绑在客户端出口 IP 上，求解与重试必须在同一条 TCP
  连接上完成——本站请求（与 m3u8 探活）全部走按 host 复用的持久连接
  （等价于 CLI 的 requests.Session keep-alive；urllib 每次新建连接，
  出口 IP 一换就永远过不了墙）。连接断了重建后重解即可。
- 详情：/detail/{id}.html，线路 + 分集；播放：/play/{vid}-{sid}-{nid}.html，
  playSource.src 即直链 m3u8（含 sign/timestamp，会过期，用时现取）。
- 假线：部分线路是广告占位，分片只返回 "OK"，播放前先探活（取播放列表
  + 首个分片，要求分片 >1KB），假线跳过并换同集其它线路；全部失败返回
  parse=0 空链接，永不走网页播放。注意：m3u8 直链 21302 只负责跳转到
  11302，相对分片必须按跳转后的最终地址解析，按原地址解析分片只会
  拿到 "OK"（真线也会被误判成假线）；播放页分集链接的 class 带
  episode-item-active，解析时不能要求 class 恰好等于 episode-item。
- 搜索：/search?k=&t=token，token 从页面 /search?k=..&t=.. 链接里取并缓存。
本机验证状态见 ~/workspace/duse0-fix-2026-12-01/REPORT.md：
2026-12-02 同连接求解+重试已过墙，全链路本机实测通过（首页 200，79 条；
分类/搜索/详情/播放页均 200；播放探活取到签名直链 m3u8 并确认首分片为
真实媒体 2.1MB）；iPhone 首帧仍须手机实测后才能去掉 [需手机测]。
"""
import hashlib
import http.client
import html as ihtml
import json
import re
import ssl
import time
import urllib.parse
from base.spider import Spider

HOST = "www.duse0.com"
PORT = 51111
BASE = "https://%s:%d" % (HOST, PORT)
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
TIMEOUT = 25  # 与 CLI 默认超时一致；首连建连慢时 12 秒不够（本机实测 6.5–11.5 秒）
# sha1 爆破上限：挑战要求 2 字节匹配，命中率约 1/65536，期望约 6.5 万次；
# 200 万次上限在纯 Python 下约 2 秒，足够覆盖方差，失败即放弃不再硬算。
SOLVE_MAX = 2_000_000

# 模块级持久状态：同进程内多次调用复用，不过墙、不重取 token。
_COOKIE = {}
_SEARCH_TOKEN = None

CHANNELS = [
    ("1", "电影"),
    ("2", "连续剧"),
    ("3", "动漫"),
    ("4", "综艺纪录"),
    ("6", "短剧"),
]


def _strip_tags(s):
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", s or "")
    s = re.sub(r"(?s)<br\s*/?>", "\n", s)
    s = re.sub(r"(?s)<[^>]+>", "", s)
    s = ihtml.unescape(s)
    s = s.replace("\u3000", " ")
    s = re.sub(r"[ \t\r\f\v]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n", s)
    return s.strip()


def _unesc_url(u):
    u = u or ""
    for a, b in (("&amp;", "&"), ("&#38;", "&"), ("&#x26;", "&"),
                 ("&quot;", '"'), ("&#39;", "'"), ("&lt;", "<"), ("&gt;", ">")):
        u = u.replace(a, b)
    return u


def _url_of(path):
    if not path:
        return path
    if path.startswith("http://") or path.startswith("https://"):
        return path
    if path.startswith("//"):
        return "https:" + path
    if not path.startswith("/"):
        path = "/" + path
    return BASE + path


def _is_challenge(body):
    head = body[:800]
    return b"cdndefend" in head or b"verifying your browser" in head


def _solve_challenge(body):
    """解 cdndefend 校验：c 为 40 位大写十六进制串，找最小 i 使
    sha1(c + str(i)) 在 n1 位置等于期望的两字节。返回 cookie 值或 None。"""
    txt = body.decode("utf-8", "replace")
    hexes = re.findall(r"[0-9A-F]{40}", txt)
    if not hexes:
        return None
    c = hexes[0]
    n1 = int(c[0], 16)
    m = re.search(r"===0x([0-9a-fA-F]+)&&[^;]{0,400}?\+0x1\]===0x([0-9a-fA-F]+)", txt)
    b0, b1 = (int(m.group(1), 16), int(m.group(2), 16)) if m else (0xB0, 0x0B)
    for i in range(SOLVE_MAX):
        d = hashlib.sha1((c + str(i)).encode()).digest()
        if d[n1] == b0 and d[n1 + 1] == b1:
            return c + str(i)
    return None


class Spider(Spider):
    name = "毒舌电影"
    base_url = BASE
    headers = {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    timeout = TIMEOUT

    def getName(self):
        return "毒舌电影"

    def init(self, extend=""):
        pass

    # -- 网络层（过墙 + cookie 复用）-----------------------------------

    def _ctx(self):
        return ssl._create_unverified_context()

    # -- 持久连接：墙把 cookie 绑在客户端出口 IP 上，求解与重试必须在
    # 同一条 TCP 连接上完成（等价于 CLI 的 requests.Session keep-alive；
    # urllib 每次新建连接，出口 IP 一换就永远过不了墙）。连接断了重建
    # 后重解即可；直连，不走环境代理（与 CLI 默认一致）。
    def _conn_for(self, scheme, netloc):
        """按 (scheme, host) 复用的持久连接；不存在时新建。"""
        conns = getattr(self, "_conns", None)
        if conns is None:
            conns = self._conns = {}
        key = (scheme, netloc)
        conn = conns.get(key)
        if conn is None:
            if scheme == "https":
                conn = http.client.HTTPSConnection(netloc, context=self._ctx(),
                                                   timeout=self.timeout)
            else:
                conn = http.client.HTTPConnection(netloc, timeout=self.timeout)
            conns[key] = conn
        return conn

    def _drop_conn(self, scheme, netloc):
        conns = getattr(self, "_conns", None)
        if not conns:
            return
        conn = conns.pop((scheme, netloc), None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def _http_get(self, url, headers=None, max_redirects=3):
        """直连 GET：返回 (status, body, hdrs, final_url)。同一 host 的请求
        复用同一条 TCP 连接；连接断了重建并重发一次；3xx 跟随 Location，
        final_url 是跟随后的最终地址——播放列表里的相对分片必须按最终
        地址解析（本站 21302 只负责跳转，分片在 11302 上；按原地址解析
        分片只会拿到 "OK"）。永不抛错。"""
        parts = urllib.parse.urlsplit(url)
        scheme = (parts.scheme or "https").lower()
        netloc = parts.netloc
        path = parts.path or "/"
        if parts.query:
            path += "?" + parts.query
        h = dict(headers or {})
        cur_url = url
        for _hop in range(max_redirects + 1):
            status, body, hdrs, loc = 0, b"", [], None
            for _attempt in range(2):
                try:
                    conn = self._conn_for(scheme, netloc)
                    conn.request("GET", path, headers=h)
                    resp = conn.getresponse()
                    body = resp.read()
                    status = resp.status
                    hdrs = resp.getheaders()
                    loc = resp.getheader("Location")
                    break
                except Exception:
                    self._drop_conn(scheme, netloc)
                    status, body, hdrs, loc = 0, b"", [], None
                    if _attempt == 0:
                        continue
                    return 0, b"", [], cur_url
            if status in (301, 302, 303, 307, 308) and loc:
                nxt = urllib.parse.urljoin(cur_url, loc)
                parts = urllib.parse.urlsplit(nxt)
                scheme = (parts.scheme or scheme).lower()
                netloc = parts.netloc
                path = parts.path or "/"
                if parts.query:
                    path += "?" + parts.query
                cur_url = nxt
                continue
            return status, body, hdrs, cur_url
        return 0, b"", [], cur_url

    def _raw_get(self, url, referer=None, timeout=None):
        h = dict(self.headers)
        if referer:
            h["Referer"] = referer
        if _COOKIE:
            h["Cookie"] = "; ".join("%s=%s" % kv for kv in _COOKIE.items())
        status, body, hdrs, _final = self._http_get(url, headers=h)
        for name, val in hdrs:
            if name.lower() == "set-cookie":
                m = re.match(r"([^=;]+)=([^;]*)", val)
                if m:
                    _COOKIE[m.group(1)] = m.group(2)
        return status, body

    def _get(self, path, referer=None):
        """带过墙的 GET：遇到挑战页就地求解并重试，最多 3 轮。"""
        url = _url_of(path) if path.startswith("/") else path
        for _ in range(3):
            code, body = self._raw_get(url, referer=referer)
            if body and _is_challenge(body):
                val = _solve_challenge(body)
                if not val:
                    time.sleep(1)
                    continue
                _COOKIE["cdndefend_js_cookie"] = val
                continue
            if code in (200, 206):
                return body.decode("utf-8", "replace")
            if code in (404, 403, 410):
                return ""
            time.sleep(0.5)
        return ""

    def _search_token(self):
        global _SEARCH_TOKEN
        if _SEARCH_TOKEN:
            return _SEARCH_TOKEN
        for seed in ("/show/1------.html", "/", "/channel/1.html"):
            html = self._get(seed)
            if not html:
                continue
            m = re.search(r'/search\?k=[^"&\s]*&(?:amp;)?t=([A-Za-z0-9%+/=_\-]+)', html)
            if m:
                _SEARCH_TOKEN = urllib.parse.unquote(ihtml.unescape(m.group(1)))
                return _SEARCH_TOKEN
        return None

    # -- 解析层（与 CLI 同构）------------------------------------------

    def _pick_cover(self, block):
        skip = ("logo_placeholder", "images/p/", "/vod1/app/icons/", "favicon")
        for m in re.finditer(r'data-original="([^"]+)"', block):
            u = ihtml.unescape(m.group(1))
            if any(s in u for s in skip):
                continue
            if u.endswith((".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")) or "/vod1/" in u:
                return _url_of(u) if u.startswith("/") else u
        return ""

    def _parse_items(self, html):
        items, seen = [], set()
        pat = re.compile(r'<div class="module-item">\s*<a href="(/detail/(\d+)\.html)"[^>]*>(.*?)</a>',
                         re.S)
        for m in pat.finditer(html or ""):
            href, vid, block = m.group(1), m.group(2), m.group(3)
            if vid in seen:
                continue
            seen.add(vid)
            title = ""
            for t in re.finditer(r'<div class="v-item-title"([^>]*)>(.*?)</div>', block, re.S):
                if "display: none" in (t.group(1) or "").replace(" ", ""):
                    continue
                title = _strip_tags(t.group(2))
                if title and "kekys" not in title.lower():
                    break
            remark = ""
            rm = re.search(r'<div class="v-item-bottom">(.*?)</div>', block, re.S)
            if rm:
                remark = _strip_tags(rm.group(1))
            items.append({
                "vod_id": vid,
                "vod_name": title,
                "vod_pic": self._pick_cover(block),
                "vod_remarks": remark,
            })
        return items

    def _parse_search(self, html):
        res = []
        pat = re.compile(r'<a href="(/detail/(\d+)\.html)" class="search-result-item">(.*?)</a>', re.S)
        for m in pat.finditer(html or ""):
            block = m.group(3)
            ti = re.search(r'<div class="title">(.*?)</div>', block, re.S)
            res.append({
                "vod_id": m.group(2),
                "vod_name": _strip_tags(ti.group(1)) if ti else "",
                "vod_pic": self._pick_cover(block),
                "vod_remarks": "",
            })
        return res

    def _parse_sources(self, html):
        out = []
        for m in re.finditer(r'<a[^>]*class="source-item[^"]*"[^>]*>(.*?)</a>', html or "", re.S):
            block = m.group(1)
            lab = re.search(r'class="source-item-label"[^>]*>(.*?)</span>', block, re.S)
            out.append(_strip_tags(lab.group(1)) if lab else "")
        return out

    def _parse_episodes(self, html):
        """分集：返回与线路一一对应的 episode 列表，每集为 (name, play_path)。"""
        chunks = (html or "").split('<div class="episode-list"')
        lists = []
        for chunk in chunks[1:]:
            cut = chunk.find('<div class="episode-list-box"')
            seg = chunk[:cut] if cut > 0 else chunk
            eps = []
            for m in re.finditer(r'<a\b([^>]*class="[^"]*\bepisode-item\b[^"]*"[^>]*)>\s*<span>(.*?)</span>',
                                 seg, re.S):
                attrs, name = m.group(1), _strip_tags(m.group(2))
                h = re.search(r'href="([^"]+)"', attrs)
                if not h:
                    continue
                eps.append((name, _unesc_url(h.group(1))))
            lists.append(eps)
        return lists

    def _parse_detail(self, html, vod_id):
        d = {"vod_id": vod_id, "url": "%s/detail/%s.html" % (BASE, vod_id)}
        tm = re.search(r'<div class="detail-title">(.*?)</div>', html or "", re.S)
        title = ""
        if tm:
            cands = [_strip_tags(x) for x in
                     re.findall(r"<strong[^>]*>(.*?)</strong>", tm.group(1), re.S)]
            cands = [c for c in cands if c and "kekys" not in c.lower()
                     and not re.search(r"[𝕜𝕔𝕠𝕞]", c)]
            title = cands[0] if cands else ""
        if not title:
            pm = re.search(r"<title>(.*?)</title>", html or "", re.S)
            if pm:
                title = _strip_tags(pm.group(1)).split("-")[0].strip()
        d["title"] = title
        pic = re.search(r'<div class="detail-pic">(.*?)</div>', html or "", re.S)
        d["cover"] = self._pick_cover(pic.group(1)) if pic else ""
        de = re.search(r'<div class="detail-desc">(.*?)</div>', html or "", re.S)
        d["desc"] = _strip_tags(de.group(1)) if de else ""
        # 信息行：导演/演员/备注等
        info = {}
        for m in re.finditer(r'<div class="detail-info-row-side">(.*?)</div>\s*'
                             r'<div class="detail-info-row-main">(.*?)</div>',
                             html or "", re.S):
            key = _strip_tags(m.group(1)).rstrip(":：").strip()
            body = m.group(2)
            if key in ("演员", "主演", "导演"):
                parts = [_strip_tags(x) for x in
                         re.findall(r"<a[^>]*>(.*?)</a>", body, re.S)]
                parts = [p for p in parts if p and p != "/"]
                val = " / ".join(dict.fromkeys(parts)) if parts else _strip_tags(body)
            else:
                val = _strip_tags(body)
            if key and key not in info:
                info[key] = val
        d["director"] = info.get("导演", "")
        d["actors"] = info.get("演员", info.get("主演", ""))
        d["remark"] = info.get("备注", info.get("状态", info.get("更新", "")))
        d["sources"] = self._parse_sources(html)
        d["episodes"] = self._parse_episodes(html)
        return d

    def _parse_play_src(self, html):
        """播放页直取 m3u8/mp4，取不到返回 ''。"""
        for m in re.finditer(r"playSource\s*=\s*\{(.*?)\}\s*;", html or "", re.S):
            s = re.search(r'src\s*:\s*["\']([^"\']+)["\']', m.group(1))
            if s:
                return _unesc_url(s.group(1))
        m = re.search(r'https?://[^\s"\'<>\\]+\.m3u8[^\s"\'<>\\]*', html or "")
        if m:
            return _unesc_url(m.group(0))
        m = re.search(r'https?://[^\s"\'<>\\]+\.mp4[^\s"\'<>\\]*', html or "")
        if m:
            return _unesc_url(m.group(0))
        return ""

    # -- m3u8 探活 -------------------------------------------------------

    def _probe_m3u8(self, url, referer=None):
        """探活：取播放列表（主列表跟最高码率子流），取首个分片。
        分片 >1KB 才算可用；分片只返回 'OK' 的假线会被筛掉。"""
        if not url:
            return ""
        if ".m3u8" not in url:
            return url if url.startswith(("http://", "https://")) else ""
        h = {"User-Agent": UA}
        if referer:
            h["Referer"] = referer
        code, raw, _hdrs, base = self._http_get(url, headers=h)
        if code not in (200, 206):
            return ""
        txt = raw.decode("utf-8", "replace")
        lines = [l.strip() for l in txt.splitlines() if l.strip()]
        if any(l.startswith("#EXT-X-STREAM-INF") for l in lines):
            best, best_bw = "", -1
            for i, l in enumerate(lines):
                if l.startswith("#EXT-X-STREAM-INF"):
                    m = re.search(r"BANDWIDTH=(\d+)", l)
                    bw = int(m.group(1)) if m else 0
                    nxt = lines[i + 1] if i + 1 < len(lines) else ""
                    if nxt and not nxt.startswith("#") and bw >= best_bw:
                        best, best_bw = urllib.parse.urljoin(base, nxt), bw
            if not best:
                return ""
            url = best
            code, raw, _hdrs, base = self._http_get(url, headers=h)
            if code not in (200, 206):
                return ""
            txt = raw.decode("utf-8", "replace")
            lines = [l.strip() for l in txt.splitlines() if l.strip()]
        segs = [l for l in lines if l and not l.startswith("#")]
        if not segs:
            return ""
        seg = urllib.parse.urljoin(base, segs[0])
        code, data, _hdrs, _fin = self._http_get(seg, headers=h)
        if code not in (200, 206):
            return ""
        if len(data) > 1024 and data.strip() != b"OK":
            return url
        return ""

    # -- Spider 接口 ----------------------------------------------------

    def homeContent(self, filter=False):
        result = {"class": [], "list": [], "filters": {}}
        for tid, tname in CHANNELS:
            result["class"].append({"type_id": tid, "type_name": tname})
        html = self._get("/")
        result["list"] = self._parse_items(html)[:30]
        return result

    def homeVideoContent(self):
        return self.homeContent()

    def categoryContent(self, tid, pg, filter=False, extend=None):
        pg = int(pg) if str(pg).isdigit() else 1
        tid = str(tid or "1")
        # /show/{type}-{class}-{area}-{lang}-{year}-{sort}-{page}.html
        ext = extend if isinstance(extend, dict) else {}
        q = lambda v: urllib.parse.quote(str(v or ""), safe="")
        path = "/show/%s-%s-%s-%s-%s-%s-%d.html" % (
            tid, q(ext.get("class")), q(ext.get("area")), q(ext.get("lang")),
            q(ext.get("year")), q(ext.get("sort")), pg)
        html = self._get(path)
        items = self._parse_items(html)
        result = {"list": items, "page": pg, "pagecount": pg + 1 if items else pg,
                  "limit": 30, "total": 0}
        return result

    def searchContent(self, key, quick, pg="1"):
        pg = int(pg) if str(pg).isdigit() else 1
        result = {"list": [], "page": pg, "pagecount": 1, "limit": 20, "total": 0}
        key = (key or "").strip()
        if not key:
            return result
        tok = self._search_token()
        q = urllib.parse.quote(key)
        if tok:
            path = "/search?k=%s&t=%s" % (q, urllib.parse.quote(tok))
            if pg > 1:
                path = "/search?k=%s&page=%d&t=%s" % (q, pg, urllib.parse.quote(tok))
        else:
            path = "/search?k=%s" % q
        html = self._get(path)
        items = self._parse_search(html)
        if not items and tok:
            # token 可能过期，重取一次再试
            global _SEARCH_TOKEN
            _SEARCH_TOKEN = None
            tok = self._search_token()
            if tok:
                path = "/search?k=%s&t=%s" % (q, urllib.parse.quote(tok))
                html = self._get(path)
                items = self._parse_search(html)
        result["list"] = items
        result["total"] = len(items)
        if items:
            result["pagecount"] = pg + 1
        return result

    def detailContent(self, ids):
        cid = ids[0] if isinstance(ids, list) else ids
        cid = str(cid or "").strip()
        result = {"list": []}
        if not cid:
            return result
        m = re.search(r"(\d+)", cid)
        cid = m.group(1) if m else cid
        html = self._get("/detail/%s.html" % cid)
        if not html:
            return result
        d = self._parse_detail(html, cid)
        if not d.get("title"):
            return result
        play_from, play_url = [], []
        for i, lst in enumerate(d.get("episodes") or []):
            if not lst:
                continue
            label = d["sources"][i] if i < len(d.get("sources") or []) else "线路%d" % (i + 1)
            play_from.append(label or "线路%d" % (i + 1))
            play_url.append("#".join("%s$%s" % (name, _url_of(path))
                                     for name, path in lst))
        vod = {
            "vod_id": cid,
            "vod_name": d["title"],
            "vod_pic": d.get("cover", ""),
            "vod_actor": d.get("actors", "")[:200],
            "vod_director": d.get("director", "")[:100],
            "vod_content": d.get("desc", ""),
            "vod_remarks": d.get("remark", ""),
            "vod_play_from": "$$$".join(play_from),
            "vod_play_url": "$$$".join(play_url),
        }
        result["list"].append(vod)
        return result

    def playerContent(self, flag, video_id, vip_flags):
        result = {"parse": 0, "url": "", "header": {}}
        vid = (video_id or "").strip()
        if "$" in vid:
            vid = vid.rsplit("$", 1)[-1].strip()
        if not vid:
            return result
        play_url = _url_of(vid) if vid.startswith("/") else vid
        if not play_url.startswith(("http://", "https://")):
            return result
        html = self._get(play_url, referer=BASE + "/")
        if not html:
            return result
        src = self._parse_play_src(html)
        good = self._probe_m3u8(src, referer=play_url) if src else ""
        if good:
            result["url"] = good
            result["header"] = {"Referer": play_url, "User-Agent": UA}
            return result
        # 本集该线路是假线：换同集其它线路（最多再试 3 条）。先在本页分集
        # 表里定位当前集（行，序号），再取其它行相同序号的分集。
        eps_lists = self._parse_episodes(html)
        cur_line = cur_idx = None
        for li, lst in enumerate(eps_lists):
            for ei, (name, path) in enumerate(lst):
                if _url_of(path) == play_url:
                    cur_line, cur_idx = li, ei
                    break
            if cur_line is not None:
                break
        if cur_line is None:
            return result
        tried = 0
        for li, lst in enumerate(eps_lists):
            if li == cur_line or tried >= 3:
                continue
            if cur_idx >= len(lst):
                continue
            alt = _url_of(lst[cur_idx][1])
            tried += 1
            alt_html = self._get(alt, referer=BASE + "/")
            if not alt_html:
                continue
            alt_src = self._parse_play_src(alt_html)
            good = self._probe_m3u8(alt_src, referer=alt) if alt_src else ""
            if good:
                result["url"] = good
                result["header"] = {"Referer": alt, "User-Agent": UA}
                return result
        return result
