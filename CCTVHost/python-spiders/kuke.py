# -*- coding: utf-8 -*-
"""
酷客影院 (kuke6 系) — MacCMS stui 前台爬虫
由用户提供的 kuke_spider.py（CLI 采集工具）精简而来：去掉 CLI/下载/
浏览器猫抓层，只保留发布页域名发现 + HTML 前台 + 静态播放链解析。
- 域名：发布页（cdd.kuke6.com 等）const domains 列表 + 内置候选表，
  运行时首个返回真实 stui 前台的域名获胜，24 小时缓存（base 层持久化）。
  2026-12-01 实测：发布页当前只挂 www.kukedy.app（APP 下载壳，iOS 会
  跳 www.kuke5.com）；真实影视站是 www.665dy.com（MacCMS HTML 前台）。
- 采集接口 api.php/provide/vod/ 全部 404（已关闭），只走 HTML。
- 首页：/；分类：/list/{tid}.html（第 N 页 /list/{tid}_{N}.html）；
  详情：/{prefix}-{vid}.html；剧集：/{prefix}-{vid}-{line}-{ep}.html。
- 搜索：站内 search.php 已阉割（GET 回首页、POST 挂起），改为有限爬取
  首页 + 电影/电视剧第 1 页做片名子串匹配，15 秒预算。
- 播放：播放页内嵌 iframe（play.kukedy6.com/content.php?vid=…&type=…），
  跟随跳转到 rr.kukedy6.com 播放器页，正则抽直链 m3u8；type=art 的
  Artplayer 播放列表是诱饵（分片全是 pstatp/cargo 图片，播不了），
  识别后返回 parse=0；其余线路（jpys/ffm3u8/dyttm3u8/bfzym3u8 等）
  返回抽到的 m3u8 直链，永不走网页播放，失败返回 parse=0 空链接。
- 2026-12-01 本机验证：首页/分类/详情/搜索（有限爬取）全通；播放链
  抽取全通（art 诱饵识别、其余线路出直链 m3u8）；但本机出口到各视频
  CDN 全部被挡（ffzy/dytt/jpys 403“当前区域禁止访问”、fengbao 404），
  末端分片无法在本机验证——需手机实测（手机在国内，直连应通）。
- 2026-12-01 深夜真机反馈第二轮研究：播放结果的头已按浏览器行为补齐
  （UA + Referer + Origin，见 _play_headers）。研究结论：jpys 的 whip 绑定
  解析时出口 IP（本机每次解析 whip 都变：87.81.224.3 → 87.81.244.82 →
  87.81.232.81，出口池 87.81.224–244，手机单出口 IP 时应能对上）；
  ffm/dytt/feifei 的 403 在本机纯属地域挡（美国 Fastly 出口 IP），13 种头
  组合结果全同；宿主中继收到 403 时会自动去掉 Referer/Origin 再试一次，
  所以 Referer 本身不是手机 403 的主因——手机端仍须实测（VPN/代理/隐私
  中继关掉，WiFi 与蜂窝各测一次）。
"""
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from base.spider import Spider

NAME = "酷客影院"
UA = (
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
)
TIMEOUT = 10
PLAY_DEADLINE = 18.0
SEARCH_BUDGET = 15.0

SEED_PAGES = [
    "https://cdd.kuke6.com/",
    "https://www.kuke6.com/",
    "https://www.1tcdy.com/",
    "https://www.kuke5.com/",
    "https://www.kukedy.app/",
]
# 运行时域名发现的候选表：2026-12-01 实测 665dy 为真站，放首位。
FALLBACK_BASES = [
    "https://www.665dy.com",
    "https://www.kuke5.com",
    "https://www.kuke6.com",
    "https://cdd.kuke6.com",
    "https://www.1tcdy.com",
    "https://www.58tdy.com",
    "https://www.kukedy.app",
]
CLASS_MAP = [
    ("1", "电影"),
    ("2", "电视剧"),
    ("3", "动漫"),
    ("4", "综艺"),
]
# 67 伦理：站上有此分类，默认不列入首页分类（需要时 categoryContent 仍可按 tid 访问）。
DETAIL_RE = re.compile(r"^/[a-z]{2,8}-\d+\.html$")
EP_RE = re.compile(r"^/[a-z]{2,8}-\d+-\d+-\d+\.html$")
M3U8_RE = re.compile(r"https?://[^\s\"'<>\\]{8,400}?\.m3u8[^\s\"'<>\\]*", re.I)


def _strip_tags(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


def _clean_url(u):
    if not u:
        return ""
    return (u.replace("\\/", "/").replace("\\u0026", "&").replace("&amp;", "&")
             .strip().strip("\"'"))


class Spider(Spider):
    name = "酷客影院"
    headers = {
        "User-Agent": UA,
        "Accept": "text/html,application/json,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    timeout = TIMEOUT

    def getName(self):
        return "酷客影院"

    def init(self, extend=""):
        self._base_url = None
        self._detail_cache = {}

    # -- HTTP ---------------------------------------------------------

    def _http(self, url, referer=None, timeout=TIMEOUT, retries=1):
        """返回 (status, final_url, text)，失败返回 None；瞬时错误重试 retries 次。"""
        headers = dict(self.headers)
        if referer:
            headers["Referer"] = referer
        last = None
        for _ in range(retries + 1):
            try:
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    raw = resp.read()
                    enc = resp.headers.get_content_charset() or "utf-8"
                    return resp.status, resp.geturl(), raw.decode(enc, "ignore")
            except urllib.error.HTTPError as exc:
                return exc.code, "", ""
            except Exception as exc:  # 超时/断连：重试
                last = exc
                time.sleep(0.3)
        return None

    # -- 域名发现 ------------------------------------------------------

    def _looks_like_site(self, html):
        if not html or len(html) < 5000:
            return False
        return ("stui-vodlist__thumb" in html
                and re.search(r"/[a-z]{2,8}-\d+\.html", html) is not None
                and "/list/" in html)

    def _extract_publish_domains(self, html):
        out = []
        m = re.search(r"domains\s*=\s*(\[[\s\S]*?\}\s*\])", html or "")
        if not m:
            return out
        for dom in re.findall(r"domain\s*:\s*[\"']([^\"']+)[\"']", m.group(1)):
            dom = dom.strip()
            if not dom.startswith("http"):
                dom = "https://" + dom.lstrip("/")
            dom = dom.rstrip("/")
            if dom and dom not in out:
                out.append(dom)
        return out

    def _discover_base(self):
        cached = None
        try:
            cached = self.getCache("kuke_site_url")
        except Exception:
            cached = None
        if cached:
            r = self._http(cached + "/", timeout=8, retries=0)
            if r and r[0] == 200 and self._looks_like_site(r[2]):
                return cached
        # 先探内置候选（665dy 通常直接命中）；全失败才问发布页要新域名。
        for cand in FALLBACK_BASES:
            r = self._http(cand + "/", timeout=8, retries=0)
            if r and r[0] == 200 and self._looks_like_site(r[2]):
                try:
                    self.setCache("kuke_site_url", cand, 86400)
                except Exception:
                    pass
                return cand
        extra = []
        for seed in SEED_PAGES:
            r = self._http(seed, timeout=8, retries=0)
            if not r or r[0] != 200:
                continue
            for dom in self._extract_publish_domains(r[2]):
                if dom not in FALLBACK_BASES and dom not in extra:
                    extra.append(dom)
        for cand in extra:
            r = self._http(cand + "/", timeout=8, retries=0)
            if r and r[0] == 200 and self._looks_like_site(r[2]):
                try:
                    self.setCache("kuke_site_url", cand, 86400)
                except Exception:
                    pass
                return cand
        return FALLBACK_BASES[0]

    def _base(self):
        if getattr(self, "_base_url", None):
            return self._base_url
        self._base_url = self._discover_base()
        return self._base_url

    def _abs(self, path):
        return urllib.parse.urljoin(self._base() + "/", path.lstrip("/"))

    # -- 列表解析 ------------------------------------------------------

    def _parse_items(self, html):
        items, seen = [], set()
        if not html:
            return items
        for tag in re.findall(r"<a\b[^>]*stui-vodlist__thumb[^>]*>", html):
            href = re.search(r'href="([^"]+)"', tag)
            title = re.search(r'title="([^"]*)"', tag)
            if not href or not title:
                continue
            path = href.group(1).strip()
            if not DETAIL_RE.match(path) or path in seen:
                continue
            seen.add(path)
            name = _strip_tags(title.group(1))
            remarks = ""
            m = re.search(r"(更新至第\d+集|已完结|完结)$", name)
            if m:
                remarks = m.group(1)
                name = name[:m.start()].strip()
            pic = ""
            dm = re.search(r'data-original="([^"]+)"', tag)
            if dm:
                pic = _clean_url(dm.group(1))
            else:
                sm = re.search(r"background:\s*url\(([^)]+)\)", tag)
                if sm:
                    pic = _clean_url(sm.group(1))
            if name:
                items.append({"vod_id": path, "vod_name": name,
                              "vod_pic": pic, "vod_remarks": remarks})
        return items

    def _list_page(self, path, referer=None):
        r = self._http(self._abs(path), referer=referer or self._base() + "/")
        if not r or r[0] != 200:
            return [], 1
        items = self._parse_items(r[2])
        pages = re.findall(r"/list/\d+_(\d+)\.html", r[2])
        pagecount = max([int(p) for p in pages], default=1)
        return items, pagecount

    # -- Spider 接口 --------------------------------------------------

    def homeContent(self, filter=False):
        result = {"class": [], "list": [], "filters": {}}
        for tid, tname in CLASS_MAP:
            result["class"].append({"type_id": tid, "type_name": tname})
        r = self._http(self._base() + "/", referer=self._base() + "/")
        if r and r[0] == 200:
            result["list"] = self._parse_items(r[2])[:30]
        return result

    def homeVideoContent(self):
        return self.homeContent()

    def categoryContent(self, tid, pg, filter=False, extend=None):
        pg = int(pg) if str(pg).isdigit() else 1
        tid = str(tid or "1")
        result = {"list": [], "page": pg, "pagecount": 1, "limit": 30, "total": 0}
        path = "/list/%s.html" % tid if pg <= 1 else "/list/%s_%d.html" % (tid, pg)
        items, pagecount = self._list_page(path)
        result["list"] = items
        result["pagecount"] = max(1, pagecount)
        result["total"] = len(items)
        return result

    def searchContent(self, key, quick, pg="1"):
        pg = int(pg) if str(pg).isdigit() else 1
        result = {"list": [], "page": pg, "pagecount": 1, "limit": 30, "total": 0}
        key = (key or "").strip()
        if not key:
            return result
        # 站内 search.php 已阉割：有限爬取首页 + 电影/电视剧第 1 页做片名匹配。
        needle = re.sub(r"\s+", "", key).lower()
        start = time.monotonic()
        items, seen = [], set()
        for path in ("/", "/list/1.html", "/list/2.html"):
            if time.monotonic() - start > SEARCH_BUDGET:
                break
            r = self._http(self._abs(path), referer=self._base() + "/",
                           timeout=6, retries=0)
            if not r or r[0] != 200:
                continue
            for it in self._parse_items(r[2]):
                if it["vod_id"] in seen:
                    continue
                seen.add(it["vod_id"])
                if needle in re.sub(r"\s+", "", it["vod_name"]).lower():
                    items.append(it)
            if len(items) >= 30:
                break
        result["list"] = items[:30]
        result["total"] = len(result["list"])
        return result

    def detailContent(self, ids):
        cid = ids[0] if isinstance(ids, list) else ids
        cid = str(cid or "").strip()
        result = {"list": []}
        if not cid or not DETAIL_RE.match(cid):
            return result
        r = self._http(self._abs(cid), referer=self._base() + "/")
        if not r or r[0] != 200:
            return result
        html = r[2]
        name, content, pic, genre = "", "", "", ""
        for blk in re.findall(r'<script[^>]*application/ld\+json[^>]*>([\s\S]*?)</script>', html):
            try:
                js = json.loads(blk)
            except Exception:
                continue
            if isinstance(js, dict) and js.get("@type") == "VideoObject":
                name = _strip_tags(js.get("name") or "")
                content = _strip_tags(js.get("description") or "")[:600]
                thumbs = js.get("thumbnailUrl")
                pic = (thumbs[0] if isinstance(thumbs, list) and thumbs else thumbs) or ""
                genre = js.get("genre") or ""
                break
        if not name:
            m = re.search(r"<title[^>]*>([\s\S]*?)</title>", html, re.I)
            if m:
                name = _strip_tags(m.group(1)).split("》")[0].lstrip("《").strip()
        if not pic:
            m = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]*)"', html)
            if m:
                pic = _clean_url(m.group(1))
        area, year, director = "", "", ""
        m = re.search(r"地区：([^<\s]+)", html)
        if m:
            area = m.group(1).strip()
        m = re.search(r"年份：(?:<a[^>]*>)?(\d{4})", html)
        if m:
            year = m.group(1)
        m = re.search(r"导演：([^<]{1,30})", html)
        if m:
            director = _strip_tags(m.group(1)).strip(" ：")
        # 线路名：tab 链接 href="#downN"；N 从 1 起，对应线路 N-1。
        line_names = {}
        for num, label in re.findall(r'href="#down(\d+)"[^>]*>([^<]{1,20})</a>', html):
            line_names[int(num) - 1] = _strip_tags(label)
        # 剧集：/{prefix}-{vid}-{line}-{ep}.html，按 line 分组、按 ep 排序。
        lines = {}
        for path, line, ep, label in re.findall(
                r'href="(/[a-z]{2,8}-\d+-(\d+)-(\d+)\.html)"[^>]*title="([^"]*)"', html):
            try:
                li, ei = int(line), int(ep)
            except ValueError:
                continue
            nm = _strip_tags(label) or ("第%d集" % (ei + 1))
            lines.setdefault(li, {})[ei] = (nm, path)
        if not lines:
            return result
        play_from, play_url = [], []
        for li in sorted(lines):
            eps = lines[li]
            play_from.append(line_names.get(li, "线路%d" % (li + 1)))
            play_url.append("#".join(
                "%s$%s" % (eps[ei][0], eps[ei][1]) for ei in sorted(eps)))
        vod = {
            "vod_id": cid,
            "vod_name": name,
            "vod_pic": pic,
            "vod_actor": "",
            "vod_director": director,
            "vod_content": content,
            "vod_area": area,
            "vod_year": year,
            "type_name": genre,
            "vod_remarks": "",
            "vod_play_from": "$$$".join(play_from),
            "vod_play_url": "$$$".join(play_url),
        }
        result["list"].append(vod)
        return result

    # -- 播放 ----------------------------------------------------------

    def _is_decoy_playlist(self, text):
        """art 线路诱饵：分片全是图片地址。返回 True=诱饵，False=真列表，None=看不出。"""
        if not text or not text.lstrip().startswith("#EXTM3U"):
            return None
        segs = [ln.strip() for ln in text.splitlines()
                if ln.strip() and not ln.strip().startswith("#")]
        if not segs:
            return None
        if all(s.lower().endswith(".image") or "p3-cargo" in s.lower() for s in segs):
            return True
        return False

    def _play_headers(self, player_url, play_url=None):
        """播放结果附带的头：按真浏览器 hls.js 在播放器页里取 m3u8 的请求头。
        Referer 取播放器页 URL（iframe 跳转后的 rr.kukedy6.com/...php——
        浏览器在该页里取 m3u8 时 Referer 就是它，不是 665dy 播放页），
        Origin 取播放器页 origin；User-Agent 与蜘蛛探活请求同款。
        宿主中继会原样转发这些头（cross-origin 安全头集合含 UA/Referer/
        Origin），且收到 403 时会自动去掉 Referer/Origin 再试一次。"""
        ref = player_url or play_url or ""
        headers = {"User-Agent": UA}
        if ref:
            headers["Referer"] = ref
            parts = urllib.parse.urlsplit(ref)
            if parts.scheme and parts.netloc:
                headers["Origin"] = "%s://%s" % (parts.scheme, parts.netloc)
        return headers

    def playerContent(self, flag, video_id, vip_flags):
        result = {"parse": 0, "url": "", "header": {}}
        token = (video_id or "").strip().rsplit("$", 1)[-1].strip()
        if not token or not EP_RE.match(token):
            return result
        deadline = time.monotonic() + PLAY_DEADLINE
        base = self._base()
        play_url = self._abs(token)
        r = self._http(play_url, referer=base + "/", timeout=8, retries=0)
        if not r or r[0] != 200:
            return result
        m = re.search(r'<iframe[^>]*src="([^"]+)"', r[2])
        if not m:
            return result
        iframe = _clean_url(m.group(1))
        if iframe.startswith("//"):
            iframe = "https:" + iframe
        elif iframe.startswith("/"):
            iframe = self._abs(iframe)
        r2 = self._http(iframe, referer=play_url, timeout=8, retries=0)
        if not r2 or r2[0] != 200:
            return result
        cands = []
        for u in M3U8_RE.findall(r2[2]):
            u = _clean_url(u)
            if u and u not in cands:
                cands.append(u)
        if not cands:
            return result
        # art 诱饵在 rr.kukedy6.com/cache/ 上，排到最后；其它线路优先。
        cands.sort(key=lambda u: (1 if "kukedy6.com/cache/" in u else 0))
        for cand in cands:
            host = urllib.parse.urlsplit(cand).netloc
            if "kukedy6.com/cache/" in cand:
                continue  # 已证实的诱饵：分片是图片，不可播
            if time.monotonic() > deadline:
                result["url"] = cand
                result["header"] = self._play_headers(r2[1], play_url)
                return result
            try:
                req = urllib.request.Request(
                    urllib.parse.quote(cand, safe=":/%?=;&+@#,"),
                    headers=dict(self.headers, Referer=play_url))
                with urllib.request.urlopen(req, timeout=6) as resp:
                    raw = resp.read(512 * 1024)
                    text = raw.decode("utf-8", "ignore")
                decoy = self._is_decoy_playlist(text)
                if decoy is True:
                    continue
                result["url"] = cand
                result["header"] = self._play_headers(r2[1], play_url)
                return result
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    continue  # 文件已死，试下一个
                # 403 等：多半是本机出口地域被挡，手机上可能通，照样返回
                result["url"] = cand
                result["header"] = self._play_headers(r2[1], play_url)
                return result
            except Exception:
                # 超时/断连：无法判断，照样返回，手机端决定
                result["url"] = cand
                result["header"] = self._play_headers(r2[1], play_url)
                return result
        return result
