#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
蝴蝶影院 (ptt01) Spider —— 广告清洗版 v3

实测修复要点：
1) 广告的真实位置是 m3u8 里的插片块，不是网页弹窗。
   清单被 #EXT-X-DISCONTINUITY 切成 8 段：4 段正片(500~1010s)夹 4 段
   13~15s 贴片，贴片分片落在完全不同的域名+目录前缀，且同一组贴片分片
   在片内重复出现。→ localProxy 重写清单，按「短块 + 目录不相交 + 重复」
   剔除贴片；同时把相对路径绝对化（旧版走代理后 enc.key 这类相对 key 必坏）。
2) 站点要求 x-index-auth=authed，否则 500/503 维护页。旧版拿 HTTP 200
   当可用判据，会缓存「返回 200 但只有维护页」的坏域名。
3) 分页 data-page 从 0 开始计数，旧版写死 pagecount=99 会一直翻空页。
4) 演员/导演为空时旧版拿品牌名冒充；check_host 是死参数。均已修。

接口保持 TVBox Python Spider 契约，可直接替换原文件。

优化版 v1.1.0（相对上传版的改动，详见 REPORT.md）：
1) _clean_playlist：首块头部行强制保留；#EXT-X-DISCONTINUITY-SEQUENCE 不再
   被切块正则误删；原始块间 discontinuity 按 disc_before 恢复；EXTINF 缺失
   的分片不再按 0 秒计入短块/极小判定；并入仓库内置去广告版的行内贴片特征。
2) _rewrite_media：任意 # 行里的 URI="..."（KEY/MAP/MEDIA/SESSION-KEY/PART）
   一律绝对化并挂代理；丢弃 #DISC-NOISE、PPVOD-AD-INJECTED、METHOD=NONE。
3) _raw：4xx（除 408/429）不再重试；IncompleteRead/截断走宿主 requests 补救；
   Content-Length 短读按截断处理；重试间隔 0.5s。
4) _fetch：502/503 与网络错误时做一次有守卫的域名自愈（上传版丢掉了旧版
   的自愈能力）；失败 err 字段可读。
5) detailContent：/vid 与 /v/vid 并行取；ep 总数回退封顶 1000 集。
6) playerContent：http 直链视频不再当 HTML 抓回；取不到 m3u8 返回空 url。
7) searchContent：quick 只试前 2 个候选路径，超时收紧到 8s。
8) 高频正则预编译为模块级常量；_desc_after 长段落不再匹配失败。
9) _clean_playlist：#EXT-X-ENDLIST 是整条清单的结束符，若所在块被删则
   补回；main 判定上整块无 EXTINF 时按“可能是正片”处理，宁漏删勿误删。
10) 自愈只在详情/播放这类单次用户动作上触发，列表/搜索探活一律
    heal=False（否则每次失败候选都要多跑一轮发布页刷新，搜索会被拖到
    上百秒）；自愈加锁，详情并行两页同时失败也只刷新一次；_raw 全部
    失败后最后再走一次 requests 兜底。
不引入 parse=1，不新增外部依赖（requests 只在 urllib 失败时惰性引用）。
"""

import os
import re
import json
import base64
import gzip
import zlib
import ssl
import time
import threading
import http.client
import urllib.parse
import urllib.request
import urllib.error
import http.cookiejar
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

try:
    from base.spider import Spider as SpiderBase
except ImportError:
    class SpiderBase(object):
        def getCache(self, key):
            return None

        def setCache(self, key, value):
            return "fail"

        def delCache(self, key):
            return "fail"

        def getProxyUrl(self):
            return "http://127.0.0.1:9978/proxy?do=py"


VERSION = "1.1.0-v3"
AD_MAX_BLOCK_SECONDS = 30.0     # 整块短于此值 → 贴片候选
AD_TINY_SEGMENT = 0.5           # 单分片短于此值 → 强贴片信号
MAX_EPISODE_FALLBACK = 1000     # "total" 回退的最大集数，防误匹配撑爆
DEFAULT_TIMEOUT = 12
RETRY_BACKOFF = 0.5

# ---------------- 高频正则：模块级预编译 ----------------
_RE_VIDEOS_ID = re.compile(r'id=["\']videos["\']')
_RE_ITEM_DIV = re.compile(r'<div[^>]+class=["\'][^"\']*\bitem\b[^"\']*["\'][^>]*>', re.I)
_RE_CARD_DIV = re.compile(r'<div[^>]+class=["\'][^"\']*\bcard\b[^"\']*["\'][^>]*>', re.I)
_RE_HREF_ID = re.compile(r'href=["\']/(\d{3,})["\']')
_RE_IMG_ALT = re.compile(r'<img[^>]+alt=["\']([^"\']+)["\']', re.I)
_RE_IMG_SRC = re.compile(r'<img[^>]+(?:src|data-original|data-src)=["\']([^"\']+)["\']', re.I)
_RE_TITLE_ATTR = re.compile(r'title=["\']([^"\']{2,})["\']')
_RE_BADGE = re.compile(r'<span[^>]+class=["\'][^"\']*badge[^"\']*["\'][^>]*>([^<]+)</span>', re.I)
_RE_TAG = re.compile(r'<[^>]+>')
_RE_WS = re.compile(r'\s+')
_RE_VIDEO_WALL = re.compile(
    r'class=["\'][^"\']*\bitem\b[^"\']*["\'][\s\S]{0,400}?href=["\']/\d{3,}', re.I)
_RE_NEXT_DISABLED = re.compile(
    r'class=["\'][^"\']*page-item\s+next\s+disabled', re.I)
_RE_NEXT_LINK = re.compile(
    r'class=["\'][^"\']*page-item\s+next[^"\']*["\'][^>]*>\s*'
    r'<a[^>]+href=["\']([^"\']+)', re.I)
_RE_PAGINATION = re.compile(r'class=["\'][^"\']*pagination', re.I)
_RE_PAGE_QS = re.compile(r'[?&]page=(\d+)')
_RE_EXTINF = re.compile(r'#EXTINF:\s*([\d.]+)')
# 注意：不能写成 #EXT-X-DISCONTINUITY[^\n]*，会把
# #EXT-X-DISCONTINUITY-SEQUENCE 也当成切块标记删掉。
_RE_DISC_SPLIT = re.compile(r'#EXT-X-DISCONTINUITY[ \t]*(?:\r?\n|$)')
_RE_URI_ATTR = re.compile(r'URI=(["\'])([^"\']+)\1')
# 仓库内置去广告版（v2）的行内贴片特征：已知广告分片路径/域名。
_RE_AD_SEG = re.compile(
    r'(?:^\/\d{8}\/[a-f0-9]{16}\/seg_|\/mov\/AD\/|adjump|erlgnf\.com'
    r'|seg_\d+\.jpg|\/202\d{5}\/[a-z0-9]+\/seg_)', re.I)
_RE_PARA = re.compile(r'<p[^>]*>([\s\S]*?)</p>', re.I)
_RE_TITLE_TAG = re.compile(r'<title>\s*([^<]+?)\s*</title>', re.I)
_RE_H1 = re.compile(r'<h1[^>]*>([\s\S]{1,120}?)</h1>', re.I)
_RE_M3U8_URL = re.compile(r'https?://[^"\'\s<>\\]+\.m3u8[^"\'\s<>\\]*')
_RE_M3U8_REL = re.compile(r'["\'](/[^"\'\s<>]+\.m3u8[^"\'\s<>]*)["\']')
_RE_B64_BLOB = re.compile(r'["\']([A-Za-z0-9+/=]{100,})["\']')
_RE_IFRAME_SRC = re.compile(r'<iframe[^>]+src=["\']([^"\']+)["\']', re.I)
_RE_SOURCE_SRC = re.compile(r'<source[^>]+src=["\']([^"\']+)["\'][^>]*>', re.I)
_RE_TOTAL = re.compile(r'"total"\s*:\s*(\d+)')


def _b64e(text):
    return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")


def _b64d(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4)).decode("utf-8")


class Spider(SpiderBase):
    def __init__(self):
        super(Spider, self).__init__()
        self.navUrls = ["https://x99dh.cc", "https://x99dh.one"]
        self.defaultHost = "https://ptt01.com"
        self.siteUrl = self.defaultHost
        self.siteName = "三级片资源"
        self.tgGroup = "https://t.me/tvshare23"
        self.brand = "蝴蝶影视"
        self._ua = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
                    "AppleWebKit/605.1.15 (KHTML, like Gecko) "
                    "Version/17.5 Mobile/15E148 Safari/604.1")
        self.options = {}
        self.debug = []
        self.last_err = ""
        self._heal_lock = threading.Lock()

        self.ctx = ssl.create_default_context()
        self.ctx.check_hostname = False
        self.ctx.verify_mode = ssl.CERT_NONE

        self.cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cj),
            urllib.request.HTTPSHandler(context=self.ctx)
        )

    def init(self, extend=""):
        if isinstance(extend, dict):
            self.options = extend
        elif extend:
            try:
                self.options = json.loads(extend)
            except Exception:
                self.options = {}

        cached = self.getCache("ptt01_dynamic_site_url")
        if cached and str(cached).startswith("http"):
            self.siteUrl = str(cached).strip().rstrip("/")

        if not self._probe_site(self.siteUrl):
            if not self._refresh_site_url():
                self.siteUrl = self.defaultHost
                self._probe_site(self.siteUrl)
        return True

    def getName(self):
        return "蝴蝶影院·广告清洗版 v3"

    def isVideoFormat(self, url):
        low = (url or "").lower()
        return any(k in low for k in (".m3u8", ".mp4", ".flv", ".mkv", ".ts", ".mpd"))

    def manualVideoCheck(self):
        return False

    def _base_headers(self, referer=""):
        return {
            "User-Agent": self._ua,
            "Referer": referer or (self.siteUrl + "/"),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Accept-Encoding": "gzip, deflate",
            "Cookie": "x-index-auth=authed",
            "Connection": "keep-alive",
        }

    def _abs(self, url, base=None):
        if not url:
            return ""
        url = url.strip().replace("\\/", "/")
        if url.startswith("//"):
            return "https:" + url
        if url.startswith("http"):
            return url
        return urllib.parse.urljoin(base or (self.siteUrl + "/"), url)

    # ------------------------------------------------------------ 网络层
    def _raw_requests(self, target_url, referer="", timeout=DEFAULT_TIMEOUT):
        """urllib 读截断时的补救通道：宿主 requests。没有 requests 也不报错，
        返回 None 让调用方按原错误处理。"""
        try:
            import requests
        except Exception:
            return None
        try:
            r = requests.get(target_url, headers=self._base_headers(referer),
                             timeout=timeout)
            return (r.status_code, r.content, dict(r.headers), r.url)
        except Exception as e:
            self.last_err = "requests fallback failed: %s" % e
            return None

    def _decode_body(self, raw, hdrs):
        enc = (hdrs.get("Content-Encoding") or "").lower()
        if raw[:2] == b"\x1f\x8b" or "gzip" in enc:
            try:
                return gzip.decompress(raw)
            except Exception:
                return raw
        if "deflate" in enc:
            try:
                return zlib.decompress(raw)
            except Exception:
                try:
                    return zlib.decompress(raw, -zlib.MAX_WBITS)
                except Exception:
                    return raw
        return raw

    def _raw(self, target_url, referer="", timeout=DEFAULT_TIMEOUT, retries=2):
        if not target_url:
            return 0, b"", {}, ""
        if target_url.startswith("//"):
            target_url = "https:" + target_url
        elif target_url.startswith("/"):
            target_url = self.siteUrl + target_url

        headers = self._base_headers(referer)
        attempts = max(1, retries)
        last = (0, b"", {}, target_url)

        for attempt in range(attempts):
            try:
                req = urllib.request.Request(target_url, headers=headers)
                with self.opener.open(req, timeout=timeout) as resp:
                    try:
                        raw = resp.read()
                    except http.client.IncompleteRead as e:
                        # 大响应约 32KB 处截断是本机出口常见故障：走 requests 补救一次
                        fixed = self._raw_requests(target_url, referer, timeout)
                        if fixed and fixed[0] == 200:
                            return fixed
                        raw = e.partial or b""
                        self.last_err = "IncompleteRead, partial %d bytes" % len(raw)
                        last = (-1, str(e).encode("utf-8", "ignore"), {}, target_url)
                        break
                    hdrs = dict(getattr(resp, "headers", {}) or {})
                    # Content-Length 短读：连接提前断了但没抛异常，也按截断处理
                    try:
                        want = int(hdrs.get("Content-Length") or 0)
                    except Exception:
                        want = 0
                    if want > 0 and len(raw) < want:
                        fixed = self._raw_requests(target_url, referer, timeout)
                        if fixed and fixed[0] == 200:
                            return fixed
                        self.last_err = ("short read %d/%d bytes, "
                                         "requests fallback unavailable" % (len(raw), want))
                        last = (-1, self.last_err.encode("utf-8", "ignore"), {}, target_url)
                        break
                    return resp.getcode(), self._decode_body(raw, hdrs), hdrs, resp.geturl()
            except urllib.error.HTTPError as e:
                try:
                    body = e.read() or b""
                except Exception:
                    body = b""
                self.last_err = "HTTP %s %s" % (e.code, target_url)
                last = (e.code, body, {}, target_url)
                # 4xx（除 408/429）重试没有意义，直接返回；5xx/408/429 才重试
                if e.code < 500 and e.code not in (408, 429):
                    break
            except Exception as e:
                self.last_err = "%s: %s" % (type(e).__name__, e)
                last = (-1, str(e).encode("utf-8", "ignore"), {}, target_url)
            if attempt + 1 < attempts:
                time.sleep(RETRY_BACKOFF)
        # urllib 全部失败（本机出口 SSL 握手挂起是常见故障）：最后走一次
        # requests 兜底，成功就直接返回。
        if last[0] <= 0:
            fixed = self._raw_requests(target_url, referer, timeout)
            if fixed and fixed[0] == 200:
                return fixed
        return last

    def _fetch(self, target_url, referer="", timeout=DEFAULT_TIMEOUT, retries=2,
               heal=True):
        code, raw, hdrs, final = self._raw(target_url, referer, timeout, retries)
        try:
            text = raw.decode("utf-8")
        except Exception:
            text = raw.decode("latin1", errors="ignore")
        err = ""
        if code <= 0:
            err = text[:120]
        elif code != 200:
            err = "HTTP %d" % code
        out = {"code": code, "text": text, "raw": raw, "headers": hdrs,
               "final_url": final, "err": err}

        # 域名自愈：502/503 或网络错误时，旧域名可能已死，刷新一次发布页再试。
        # 锁保证同一时刻只有一个自愈在跑（详情是并行取两页，两页同时失败
        # 也只刷新一次）；_refresh 内部的 _fetch 一律 heal=False，不会递归。
        if heal and (code <= 0 or code in (502, 503)):
            if self._heal_lock.acquire(blocking=False):
                try:
                    old_host = urllib.parse.urlparse(self.siteUrl).netloc
                    if self._refresh_site_url():
                        new_host = urllib.parse.urlparse(self.siteUrl).netloc
                        retry_url = target_url
                        if old_host and new_host and old_host != new_host:
                            retry_url = target_url.replace(old_host, new_host, 1)
                        retry = self._fetch(retry_url, referer, timeout, 1, heal=False)
                        if retry["code"] == 200:
                            return retry
                finally:
                    self._heal_lock.release()
        return out

    def _is_video_wall(self, text):
        if not text:
            return False
        if _RE_VIDEOS_ID.search(text):
            return True
        return bool(_RE_VIDEO_WALL.search(text))

    def _probe_site(self, base):
        if not base:
            return False
        res = self._fetch(base.rstrip("/") + "/p/1", timeout=8, retries=1, heal=False)
        if res["code"] == 200 and self._is_video_wall(res["text"]):
            self.siteUrl = base.rstrip("/")
            return True
        return False

    def _refresh_site_url(self):
        for nav in self.navUrls:
            res = self._fetch(nav, timeout=8, retries=1, heal=False)
            text = res.get("text") or ""
            if not text:
                continue
            for blob in _RE_B64_BLOB.findall(text):
                try:
                    decoded = base64.b64decode(blob).decode("utf-8", "ignore")
                except Exception:
                    continue
                unquoted = urllib.parse.unquote(decoded)
                if "[" not in unquoted:
                    continue
                if self.siteName not in unquoted and "稀缺资源" not in unquoted:
                    continue
                try:
                    site_list = json.loads(unquoted)
                except Exception:
                    continue
                if not isinstance(site_list, list):
                    continue
                for item in site_list:
                    if not isinstance(item, dict):
                        continue
                    if item.get("name", "").strip() not in (self.siteName, "稀缺资源"):
                        continue
                    cands = []
                    if item.get("url"):
                        cands.append(item["url"])
                    for u_obj in item.get("urls", []) or []:
                        u = (u_obj or {}).get("url", "")
                        if u and u not in cands:
                            cands.append(u)
                    for c_url in cands:
                        parsed = urllib.parse.urlparse(self._abs(c_url))
                        if not parsed.netloc:
                            continue
                        base = "%s://%s" % (parsed.scheme or "https", parsed.netloc)
                        if self._probe_site(base):
                            self.setCache("ptt01_dynamic_site_url", base)
                            return True
        return False

    # ------------------------------------------------------------ 首页分类
    def homeContent(self, filter):
        classes = [
            {"type_name": "电影", "type_id": "1"},
            {"type_name": "电视剧", "type_id": "3"},
            {"type_name": "动漫", "type_id": "4"},
            {"type_name": "综艺", "type_id": "2"},
            {"type_name": "短剧", "type_id": "66"},
            {"type_name": "体育", "type_id": "53"},
        ]
        cur_year = datetime.now().year
        years = [{"n": "全部", "v": ""}] + [{"n": str(y), "v": str(y)}
                                            for y in range(cur_year, 2015, -1)]

        def opts(pairs):
            return [{"n": "全部", "v": ""}] + [{"n": n, "v": v} for n, v in pairs]

        filters = {
            "1": [
                {"key": "c", "name": "类型", "value": opts([
                    ("伦理", "33"), ("动作", "5"), ("喜剧", "6"), ("爱情", "7"),
                    ("科幻", "8"), ("恐怖", "9"), ("犯罪", "10"), ("战争", "11"),
                    ("动漫", "12"), ("剧情", "13"), ("纪录", "30"), ("悬疑", "34"),
                    ("动画", "35"), ("解说", "32"), ("其他", "48")])},
                {"key": "area_id", "name": "地区", "value": opts([
                    ("大陆", "2"), ("香港", "5"), ("台湾", "4"), ("韩国", "17"),
                    ("日本", "18"), ("欧美", "6"), ("泰国", "10"), ("印度", "14"),
                    ("其他", "3")])},
                {"key": "year", "name": "年代", "value": years},
            ],
            "3": [
                {"key": "c", "name": "地区", "value": opts([
                    ("大陆", "19"), ("香港", "20"), ("台湾", "81"), ("日本", "83"),
                    ("韩国", "82"), ("欧美", "22"), ("泰国", "92"), ("其他", "23")])},
                {"key": "year", "name": "年代", "value": years},
            ],
            "4": [
                {"key": "c", "name": "地区", "value": opts([
                    ("大陆", "26"), ("日本", "86"), ("韩国", "87"), ("欧美", "27"),
                    ("其他", "28")])},
                {"key": "year", "name": "年代", "value": years},
            ],
            "2": [
                {"key": "c", "name": "地区", "value": opts([
                    ("大陆", "15"), ("台湾", "89"), ("香港", "88"), ("日本", "90"),
                    ("韩国", "91"), ("欧美", "18"), ("其他", "16")])},
                {"key": "year", "name": "年代", "value": years},
            ],
            "66": [
                {"key": "c", "name": "类型", "value": opts([
                    ("爽剧", "67"), ("言情", "68"), ("穿越", "70"), ("悬疑", "71"),
                    ("古装", "73"), ("都市", "80"), ("甜宠", "84"), ("恋爱", "85"),
                    ("其他", "74")])},
                {"key": "year", "name": "年代", "value": years},
            ],
            "53": [
                {"key": "c", "name": "项目", "value": opts([
                    ("足球", "54"), ("篮球", "55"), ("游戏", "59"), ("撞球", "63"),
                    ("网球", "64"), ("其他", "93")])},
                {"key": "year", "name": "年代", "value": years},
            ],
        }
        return {"class": classes, "filters": filters}

    def homeVideoContent(self):
        # 列表页探活失败是常态（路径不存在/被拦），不触发域名自愈，
        # 否则每次失败都要多跑一轮发布页刷新。
        res = self._fetch("/enter", retries=1, heal=False)
        if res["code"] != 200 or not self._is_video_wall(res["text"]):
            res = self._fetch("/p/1", retries=1, heal=False)
        return {"list": self._parse_card_list(res.get("text", ""))}

    # ------------------------------------------------------------ 列表解析
    def _slice_items(self, html_text):
        """按 item 卡片边界切片，不依赖固定嵌套层数（旧版靠 </div> 三连，结构一变就全空）。"""
        if not html_text:
            return []
        start = 0
        m = _RE_VIDEOS_ID.search(html_text)
        if m:
            start = m.start()

        hits = list(_RE_ITEM_DIV.finditer(html_text, start))
        if not hits:
            hits = list(_RE_CARD_DIV.finditer(html_text, start))
        if not hits:
            return []

        blocks = []
        for i, h in enumerate(hits):
            end = hits[i + 1].start() if i + 1 < len(hits) else len(html_text)
            blocks.append(html_text[h.start():end])
        return blocks

    def _clean_text(self, frag):
        txt = _RE_TAG.sub(' ', frag or '')
        txt = txt.replace('&nbsp;', ' ')
        return _RE_WS.sub(' ', txt).strip()

    def _parse_card_list(self, html_text):
        cards, seen = [], set()
        for block in self._slice_items(html_text):
            m_href = _RE_HREF_ID.search(block)
            if not m_href:
                continue
            vid = m_href.group(1)
            if vid in seen:
                continue

            title = ""
            m_alt = _RE_IMG_ALT.search(block)
            if m_alt:
                title = m_alt.group(1).strip()
            if not title:
                m_body = re.search(
                    r'class=["\'][^"\']*card-body[^"\']*["\'][\s\S]{0,800}?'
                    r'<a[^>]+href=["\']/%s["\'][^>]*>([\s\S]*?)</a>' % re.escape(vid),
                    block, re.I)
                if m_body:
                    title = self._clean_text(m_body.group(1))
            if not title:
                m_t = _RE_TITLE_ATTR.search(block)
                if m_t:
                    title = m_t.group(1).strip()
            if not title:
                title = "视频 %s" % vid

            pic = ""
            for m_img in _RE_IMG_SRC.finditer(block):
                cand = m_img.group(1).strip()
                low = cand.lower()
                if any(bad in low for bad in ("logo", "avatar", "icon", ".svg",
                                              "data:image", "placeholder")):
                    continue
                pic = self._abs(cand)
                break

            badges = []
            for bg in _RE_BADGE.findall(block):
                t = bg.strip()
                if t and t not in badges and not t.startswith("fa-"):
                    badges.append(t)
            remark = " | ".join(badges) if badges else self.brand

            seen.add(vid)
            cards.append({
                "vod_id": vid,
                "vod_name": _RE_WS.sub(' ', title).strip(),
                "vod_pic": pic,
                "vod_remarks": remark,
                "style": {"type": "rect", "ratio": 0.75},
            })
        return cards

    def _parse_pagecount(self, html_text, current):
        """
        分页真相（实测）：
        data-page 不是绝对页号，只是当前窗口内的相对偏移
        （page=1 → 0..4，page=5 → 2..6），拿它当总量会时大时小，
        导致外部引擎一会儿翻空页、一会儿提前收尾。
        唯一可靠信号是 next 链接：next 未 disabled 就说明还有下一页。
        所以统一返回 current+1 单调推进，到头自然停。
        """
        t = html_text or ""

        if _RE_NEXT_DISABLED.search(t):
            return current

        m = _RE_NEXT_LINK.search(t)
        if m:
            pm = _RE_PAGE_QS.search(m.group(1))
            if pm:
                return max(int(pm.group(1)), current + 1)

        # 没有分页条 → 视为单页
        if not _RE_PAGINATION.search(t):
            return current

        return current + 1

    def categoryContent(self, tid, pg, filter, extend):
        clean_tid = str(tid).replace("/p/", "").strip("/") or "1"
        ext = extend if isinstance(extend, dict) else {}
        try:
            page = int(pg)
        except Exception:
            page = 1

        c_val = str(ext.get("c", "")).strip()
        area = str(ext.get("area_id", "")).strip()
        year = str(ext.get("year", "")).strip()

        base_path = "/p/%s/c/%s" % (clean_tid, c_val) if c_val else "/p/%s" % clean_tid
        qs = []
        if area:
            qs.append("area_id=%s" % urllib.parse.quote(area))
        if year:
            qs.append("year=%s" % urllib.parse.quote(year))
        if page > 1:
            qs.append("page=%d" % page)
        req_path = base_path + ("?" + "&".join(qs) if qs else "")

        # 首取失败不触发 _fetch 内部自愈：本函数已有显式刷新逻辑，
        # 重复刷新会把一次分类请求拖到几十秒。
        res = self._fetch(req_path, referer=self.siteUrl + "/", heal=False)
        if res["code"] != 200 or not self._is_video_wall(res["text"]):
            if self._refresh_site_url():
                # 已手动刷新过域名，_fetch 内部不再重复自愈
                res = self._fetch(req_path, referer=self.siteUrl + "/", heal=False)

        html_text = res.get("text", "")
        cards = self._parse_card_list(html_text)
        pagecount = self._parse_pagecount(html_text, page)

        return {"page": page, "pagecount": pagecount, "limit": len(cards),
                "total": 99999, "list": cards}

    # ------------------------------------------------------------ 详情
    def _desc_after(self, html_text, label, limit=900):
        """
        取某个小标题后面第一段正文。
        站点结构是 <h3>…<i/>剧情介绍</h3><p>正文</p>，
        所以要从 label 位置往后找第一个 <p>，不能要求 label 后面还有 </h3>。
        注意必须锚定 label，否则会抓到侧栏导航里的 <p>（实测踩过）。
        """
        if not html_text:
            return ""
        i = html_text.find(label)
        if i < 0:
            return ""
        # 先找本段的 </p>：长段落会超出 limit+400 的窗口，窗口截断会把 </p>
        # 切掉导致匹配失败；找到就按 </p> 取段，找不到再退回固定窗口。
        end = html_text.find("</p>", i)
        if 0 <= end - i <= 10000:
            seg = html_text[i:end + 4]
        else:
            seg = html_text[i:i + limit + 400]
        seg = seg.split(label, 1)[1] if seg.startswith(label) else seg[len(label):]
        # 注意：<p> 内容不能用 {0,1000}? 封顶——长段落会直接匹配失败返回空；
        # 先全量取，再按 limit 截断。
        m = _RE_PARA.search(seg)
        if not m:
            return ""
        txt = self._clean_text(m.group(1))
        if txt in ("", "暂无简介", "暂无", "暂无介绍", "剧情介绍"):
            return ""
        return txt[:limit]

    def _table_field(self, html_text, label):
        m = re.search(r'<th[^>]*>\s*%s\s*</th>\s*<td[^>]*>([\s\S]*?)</td>' % re.escape(label),
                      html_text or "", re.I)
        return self._clean_text(m.group(1)) if m else ""

    def _strip_promo(self, text):
        if not text:
            return ""
        text = re.sub(r'(?i)(https?://|www\.)\S+', '', text)
        text = re.sub(r'(?i)(t\.me/\S+|电报|telegram)\s*[:：]?\s*@?\w{3,}', '', text)
        text = re.sub(r'[【\[（(]\s*(广告|推广|赞助)[^】\]）)]*[】\]）)]', '', text)
        text = re.sub(r'\s{2,}', ' ', text)
        return text.strip(" .。·-|")

    def _fetch_pair(self, vid):
        """并行取 /vid 与 /v/vid；线程池不可用时退回串行。"""
        paths = ("/%s" % vid, "/v/%s" % vid)
        try:
            with ThreadPoolExecutor(max_workers=2) as ex:
                futs = [ex.submit(self._fetch, p, self.siteUrl + "/") for p in paths]
                results = [f.result() for f in futs]
            return results[0], results[1]
        except Exception:
            return (self._fetch(paths[0], referer=self.siteUrl + "/"),
                    self._fetch(paths[1], referer=self.siteUrl + "/"))

    def detailContent(self, ids):
        raw_id = ids[0] if isinstance(ids, (list, tuple)) and ids else str(ids)
        m = re.search(r'(\d{3,})', str(raw_id))
        if not m:
            return {"list": []}
        vid = m.group(1)

        res_play, res_detail = self._fetch_pair(vid)
        play_html = res_play.get("text", "") if res_play["code"] == 200 else ""
        detail_html = res_detail.get("text", "") if res_detail["code"] == 200 else ""

        if not play_html and not detail_html:
            # 两页都空：可能域名已死，刷新一次再并行重取；仍空才返回空列表
            if self._refresh_site_url():
                res_play, res_detail = self._fetch_pair(vid)
                play_html = res_play.get("text", "") if res_play["code"] == 200 else ""
                detail_html = res_detail.get("text", "") if res_detail["code"] == 200 else ""
            if not play_html and not detail_html:
                self.debug.append("detail empty vid=%s err=%s" % (vid, self.last_err))
                return {"list": []}
        src = detail_html or play_html

        vod_name = ""
        m_t = _RE_TITLE_TAG.search(src)
        if m_t:
            vod_name = re.split(r'\s*[-–|]\s*', m_t.group(1))[0].strip()
        if not vod_name:
            m_h1 = _RE_H1.search(src)
            if m_h1:
                vod_name = self._clean_text(m_h1.group(1))
        if not vod_name:
            vod_name = "视频 %s" % vid

        vod_pic = ""
        m_meta = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]*>', src, re.I)
        if m_meta:
            m_c = re.search(r'content=["\']([^"\']+)["\']', m_meta.group(0), re.I)
            if m_c:
                vod_pic = self._abs(m_c.group(1))
        if not vod_pic:
            m_img = re.search(r'<img[^>]+src=["\']([^"\']*/images/node/[^"\']+)["\']', src, re.I)
            if m_img:
                vod_pic = self._abs(m_img.group(1))

        status = self._table_field(detail_html, "状态")
        category = self._table_field(detail_html, "类别")
        country = self._table_field(detail_html, "国家")
        year = self._table_field(detail_html, "年代")

        bits = [b for b in (year, status) if b]
        vod_remarks = " | ".join(bits) if bits else self.brand

        actors = [self._clean_text(x) for x in
                  re.findall(r'href=["\']/q/actors/[^"\']*["\'][^>]*>([^<]+)</a>', detail_html, re.I)]
        actors = [a for a in actors if a]
        directors = [self._clean_text(x) for x in
                     re.findall(r'href=["\']/q/director/[^"\']*["\'][^>]*>([^<]+)</a>', detail_html, re.I)]
        directors = [d for d in directors if d]

        content = ""
        # 站点真实结构是 <h3><i/>剧情介绍</h3><p>正文</p>，label 后面直接就是 </h3>，
        # 所以必须从 label 往后找第一个 <p>；再不行才退回「影评介绍」长段落。
        content = self._desc_after(detail_html, "剧情介绍")
        if not content:
            content = self._desc_after(detail_html, "影评介绍", limit=3000)
        content = self._strip_promo(content)[:600]
        if category:
            content = (category + (" · " + content if content else ""))[:600]

        ep_numbers = []
        for ep_num in re.findall(r'class=["\'][^"\']*\bseq\b[^"\']*["\'][^>]*href=["\']/%s/(\d+)' % vid,
                                 play_html + detail_html, re.I):
            n = int(ep_num)
            if n not in ep_numbers:
                ep_numbers.append(n)
        if not ep_numbers:
            # "total" 可能命中页面里无关的 JSON 计数，封顶防 range 撑爆内存
            m_total = _RE_TOTAL.search(play_html + detail_html)
            if m_total:
                total = min(int(m_total.group(1)), MAX_EPISODE_FALLBACK)
                ep_numbers = list(range(1, total + 1))
            else:
                ep_numbers = [1]
        ep_numbers.sort()

        lines = []
        m_tabs = re.search(r'<ul[^>]+class=["\'][^"\']*nav-tabs[^"\']*["\'][^>]*>([\s\S]*?)</ul>',
                           play_html, re.I)
        if m_tabs:
            for href, code, name_raw in re.findall(
                    r'<a[^>]+href=["\'](/%s/\d+/(\d+))["\'][^>]*>([\s\S]*?)</a>' % vid,
                    m_tabs.group(1), re.I):
                line_name = self._clean_text(name_raw)
                if not line_name or any(b in line_name for b in ("排序", "选集", "快捷键")):
                    continue
                if not any(l["code"] == code for l in lines):
                    lines.append({"name": line_name, "code": code})
        if not lines:
            for code, name_raw in re.findall(
                    r'href=["\']/%s/1/(\d+)["\'][^>]*>([^<]+)</a>' % vid, play_html, re.I):
                line_name = name_raw.strip()
                if line_name and not any(l["code"] == code for l in lines):
                    lines.append({"name": line_name, "code": code})

        play_from, play_url = [], []
        multi = len(ep_numbers) > 1
        if lines:
            for line in lines:
                eps = []
                for ep in ep_numbers:
                    title = "第%d集" % ep if multi else "正片"
                    eps.append("%s$/%s/%d/%s" % (title, vid, ep, line["code"]))
                play_from.append(line["name"])
                play_url.append("#".join(eps))
        else:
            eps = []
            for ep in ep_numbers:
                title = "第%d集" % ep if multi else "正片"
                eps.append("%s$/%s/%d" % (title, vid, ep))
            play_from.append("蝴蝶专线")
            play_url.append("#".join(eps))

        return {"list": [{
            "vod_id": vid,
            "vod_name": vod_name,
            "vod_pic": vod_pic,
            "vod_bg": vod_pic,
            "vod_background": vod_pic,
            "vod_banner": vod_pic,
            "vod_actor": ", ".join(actors) if actors else "暂无",
            "vod_director": ", ".join(directors) if directors else "暂无",
            "vod_area": country,
            "vod_year": year,
            "vod_remarks": vod_remarks,
            "vod_content": content,
            "vod_play_from": "$$$".join(play_from),
            "vod_play_url": "$$$".join(play_url),
        }]}

    # ------------------------------------------------------------ 播放
    def _extract_m3u8(self, html_text, page_url):
        if not html_text:
            return ""
        m = _RE_SOURCE_SRC.search(html_text)
        if m and ".m3u8" in m.group(1).lower():
            return self._abs(m.group(1), page_url)

        for block in re.findall(
                r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>([\s\S]*?)</script>',
                html_text, re.I):
            m = re.search(r'"contentUrl"\s*:\s*"([^"]+\.m3u8[^"]*)"', block)
            if m:
                return self._abs(m.group(1), page_url)

        for pat in (r'"url"\s*:\s*["\']([^"\']+\.m3u8[^"\']*)["\']',
                    r"url\s*:\s*['\"]([^'\"]+\.m3u8[^'\"]*)['\"]"):
            m = re.search(pat, html_text, re.I)
            if m:
                return self._abs(m.group(1), page_url)

        m = _RE_M3U8_URL.search(html_text)
        if m:
            return m.group(0).replace("\\/", "/")

        m = _RE_M3U8_REL.search(html_text)
        if m:
            return self._abs(m.group(1), page_url)
        return ""

    def playerContent(self, flag, id, vipFlags):
        self.debug = []
        play_path = str(id or "").strip()
        if not play_path:
            return {"parse": 0, "jx": 0, "url": "", "header": {"User-Agent": self._ua}}

        # 直链视频地址直接返回：旧版会把它当 HTML 抓回来（抓二进制白白费流量
        # 还可能截断），且取不到 m3u8 时不能把网页地址当 mp4 交给播放器。
        if play_path.startswith("http"):
            low = play_path.lower()
            if ".m3u8" in low:
                target = play_path
                page_url = self.siteUrl + "/"
            elif self.isVideoFormat(play_path):
                return {"parse": 0, "jx": 0, "url": play_path,
                        "header": {"User-Agent": self._ua,
                                   "Referer": self.siteUrl + "/"},
                        "contentType": "video/mp4", "format": "mp4"}
            else:
                page_url = play_path
                res = self._fetch(page_url, referer=self.siteUrl + "/")
                html_text = res.get("text", "")
                target = self._extract_m3u8(html_text, page_url)
                if not target:
                    m_ifr = _RE_IFRAME_SRC.search(html_text)
                    if m_ifr:
                        sub = self._abs(m_ifr.group(1), page_url)
                        ifr = self._fetch(sub, referer=page_url, retries=1)
                        target = self._extract_m3u8(ifr.get("text", ""), sub)
        else:
            page_url = self._abs(play_path)
            res = self._fetch(page_url, referer=self.siteUrl + "/")
            html_text = res.get("text", "")
            target = self._extract_m3u8(html_text, page_url)
            if not target:
                m_ifr = _RE_IFRAME_SRC.search(html_text)
                if m_ifr:
                    sub = self._abs(m_ifr.group(1), page_url)
                    ifr = self._fetch(sub, referer=page_url, retries=1)
                    target = self._extract_m3u8(ifr.get("text", ""), sub)

        header = {"User-Agent": self._ua,
                  "Referer": page_url if page_url.startswith("http") else self.siteUrl + "/"}

        if not target:
            # 取不到可播地址：返回空 url 让引擎明确报失败，而不是把网页
            # 当成 mp4 交给播放器黑屏。
            self.debug.append("no-m3u8 id=%s err=%s" % (play_path[:80], self.last_err))
            return {"parse": 0, "jx": 0, "url": "", "header": header}

        proxy_url = self._proxy_link(target)
        if proxy_url:
            self.debug.append("proxy-rewrite")
            return {"parse": 0, "jx": 0, "url": proxy_url, "header": header,
                    "contentType": "application/vnd.apple.mpegurl", "format": "hls"}

        self.debug.append("direct")
        return {"parse": 0, "jx": 0, "url": target, "header": header,
                "contentType": "application/vnd.apple.mpegurl", "format": "hls"}

    # ------------------------------------------------------------ 代理链
    def _proxy_base(self):
        try:
            base = self.getProxyUrl() or ""
        except Exception:
            base = ""
        return base if base.startswith("http") else ""

    def _proxy_link(self, absolute_url):
        base = self._proxy_base()
        if not base:
            return ""
        sep = "&" if "?" in base else "?"
        return base + sep + "url=" + _b64e(absolute_url)

    # ------------------------------------------------------------ m3u8 清洗
    def _parse_blocks(self, text, base_url):
        """按 DISCONTINUITY 切块，返回每块的原始行、分片与时长信息。

        每块：{"lines", "segs": [(dur|None, url)], "dirs", "disc_before",
               "known_total", "known_count"}
        - dur 为 None 表示该分片没有可用的 EXTINF（不参与短块/极小判定，
          避免 0 秒误判把正片块当贴片删掉）。
        - 行内贴片特征（v2 的 ad_pattern）命中时直接丢该分片，并在块内
          后一个正片分片前补 discontinuity 标记。
        - disc_before 记录块前原本是否有 discontinuity，供清洗时恢复。
        """
        text = (text or "").replace("\r", "")
        chunks = _RE_DISC_SPLIT.split(text)
        blocks = []
        for idx, chunk in enumerate(chunks):
            lines = chunk.split("\n")
            segs, dirs = [], set()
            pending = None
            emitted_seg = False
            need_gap = False
            kept_lines = []
            for line in lines:
                s = line.strip()
                if not s:
                    continue
                if s.startswith("#EXTINF:"):
                    if need_gap and emitted_seg:
                        kept_lines.append("#EXT-X-DISCONTINUITY")
                        need_gap = False
                    m = _RE_EXTINF.match(s)
                    try:
                        pending = float(m.group(1)) if m else None
                    except Exception:
                        pending = None
                    kept_lines.append(line)
                    continue
                if s.startswith("#"):
                    kept_lines.append(line)
                    continue
                url = self._abs(s, base_url)
                if _RE_AD_SEG.search(s) or _RE_AD_SEG.search(url):
                    # 行内已知贴片分片：丢掉，不计入块统计
                    pending = None
                    need_gap = True
                    continue
                if need_gap and emitted_seg:
                    kept_lines.append("#EXT-X-DISCONTINUITY")
                    need_gap = False
                segs.append((pending, url))
                dirs.add(os.path.dirname(urllib.parse.urlparse(url).path))
                kept_lines.append(line)
                emitted_seg = True
                pending = None
            known = [d for d, _ in segs if d is not None]
            blocks.append({"lines": kept_lines, "segs": segs, "dirs": dirs,
                           "disc_before": idx > 0,
                           "known_total": sum(known),
                           "known_count": len(known)})
        return blocks

    def _header_preamble(self, lines):
        """块 0 开头、第一个分片之前的所有 # 行（#EXTM3U/VERSION/
        TARGETDURATION/MEDIA-SEQUENCE/KEY 等）。首块若被判贴片删掉，
        这些行必须保留，否则清单头丢失。"""
        out = []
        for line in lines or []:
            s = line.strip()
            if s.startswith("#EXTINF:") or (s and not s.startswith("#")):
                break
            if s:
                out.append(line)
        return out

    def _clean_playlist(self, text, base_url):
        """剔除插片块 + 全量绝对化改写。返回 (新清单, 日志)。"""
        if not text or "#EXTM3U" not in text:
            return text, ["not-m3u8"]

        # 主清单：把子清单也代理进来，保证清洗能下钻
        if "#EXT-X-STREAM-INF" in text and "#EXTINF" not in text:
            out, log = [], []
            for line in text.replace("\r", "").split("\n"):
                s = line.strip()
                if not s:
                    continue
                if s.startswith("#"):
                    if s.startswith("#EXT-X-CUE") or s.startswith("#EXT-X-AD"):
                        continue
                    out.append(self._rewrite_tag_line(s, base_url))
                    continue
                sub = self._abs(s, base_url)
                link = self._proxy_link(sub) or sub
                out.append(link)
                log.append("master->" + sub[:60])
            return "\n".join(out) + "\n", log

        blocks = self._parse_blocks(text, base_url)
        real = [b for b in blocks if b["segs"]]
        log = []
        # #EXT-X-ENDLIST 是整条清单的结束符，不属于任何一块；若它所在的块
        # 被当成贴片删掉，播放器会以为清单没播完而一直等，必须补回。
        has_endlist = "#EXT-X-ENDLIST" in text
        if len(real) <= 1:
            merged = "\n".join("\n".join(b["lines"]) for b in blocks)
            body, sub_log = self._rewrite_media(merged, base_url)
            body = self._restore_endlist(body, has_endlist)
            return body, sub_log + ["single-block"]

        # main 取已知总时长最长的块；整块都没有 EXTINF 时无法证明它短，
        # 按“可能是正片”处理（排在最前），宁可漏删贴片也不误删正片。
        main = max(real, key=lambda b: (b["known_total"] if b["known_count"] > 0
                                        else float("inf"), len(b["segs"])))
        main_dirs = main["dirs"]
        main_sig = frozenset(urllib.parse.urlparse(u).path for _, u in main["segs"])

        preamble = self._header_preamble(blocks[0]["lines"]) if blocks else []
        kept, seen_ad_sig = [], set()
        dropped_after_real = False
        dropped_first = False
        saw_real = False
        for b in blocks:
            if not b["segs"]:
                kept.extend(b["lines"])
                continue
            total = b["known_total"]
            disjoint = not (b["dirs"] & main_dirs)
            sig = frozenset(urllib.parse.urlparse(u).path for _, u in b["segs"])
            # 注意：main 自己不能参与「重复」判定，否则第一块会把自己删掉
            repeated = (b is not main) and (sig == main_sig or sig in seen_ad_sig)
            # 没有任何已知时长时无法判定长短，不按短块处理，避免误删
            short = b["known_count"] > 0 and total < AD_MAX_BLOCK_SECONDS
            tiny = any(d is not None and d < AD_TINY_SEGMENT for d, _ in b["segs"])

            if b is not main and short and (disjoint or repeated or tiny):
                seen_ad_sig.add(sig)
                log.append("drop-ad %.1fs/%dsegs dir=%s" % (
                    total, len(b["segs"]), (list(b["dirs"])[:1] or ["-"])[0][:40]))
                dropped_after_real = True
                if b is blocks[0]:
                    dropped_first = True
                continue
            if short:
                log.append("keep-short %.1fs (同源，可能是正片尾)" % total)

            # 上一个正片块被删过，或原清单这里本来就有 discontinuity，
            # 要补回标记，否则两段不同关键帧序列的 TS 会被当成连续时间轴
            # 解码，画面丝滑度崩掉。
            need_disc = (dropped_after_real and saw_real) or \
                (b.get("disc_before") and saw_real)
            if need_disc and kept and kept[-1].strip() != "#EXT-X-DISCONTINUITY":
                kept.append("#EXT-X-DISCONTINUITY")
                log.append("restore-discontinuity")
            dropped_after_real = False

            kept.extend(b["lines"])
            saw_real = True

        # 首块被删时，清单头（#EXTM3U/KEY 等）随它一起丢了，在这里补回。
        if dropped_first and preamble:
            kept = preamble + kept
            log.append("restore-preamble")

        body, sub_log = self._rewrite_media("\n".join(kept), base_url)
        body = self._restore_endlist(body, has_endlist)
        return body, log + sub_log

    def _restore_endlist(self, body, has_endlist):
        if has_endlist and "#EXT-X-ENDLIST" not in body:
            body = body.rstrip("\n") + "\n#EXT-X-ENDLIST\n"
        return body

    def _rewrite_tag_line(self, s, base_url):
        """# 行里的 URI="..." 一律绝对化并挂代理（KEY/MAP/MEDIA/
        SESSION-KEY/PART/PRELOAD-HINT 通用），顺手处理单引号写法。"""
        m = _RE_URI_ATTR.search(s)
        if m:
            absu = self._abs(m.group(2), base_url)
            new_u = self._proxy_link(absu) or absu
            s = s[:m.start(2)] + new_u + s[m.end(2):]
        return s

    def _rewrite_media(self, text, base_url):
        """分片、密钥、MAP、媒体轨全部绝对化并挂代理；顺手删 cue 类广告标签。"""
        out, log = [], []
        for line in (text or "").replace("\r", "").split("\n"):
            s = line.strip()
            if not s:
                continue
            if s.startswith("#EXT-X-CUE") or s.startswith("#EXT-X-AD"):
                log.append("drop-cue")
                continue
            if s.startswith("#DISC-NOISE") or "PPVOD-AD-INJECTED" in s.upper():
                log.append("drop-ad-marker")
                continue
            if s.startswith("#"):
                # METHOD=NONE 的 KEY 行是旧版插片残留，默认就是不加密，删掉
                if s.startswith("#EXT-X-KEY") and "METHOD=NONE" in s.upper():
                    log.append("drop-none-key")
                    continue
                out.append(self._rewrite_tag_line(s, base_url))
                continue
            absu = self._abs(s, base_url)
            out.append(self._proxy_link(absu) or absu)

        body = "\n".join(out)
        if "#EXTM3U" not in body.split("\n")[0]:
            body = "#EXTM3U\n" + body
        return body + "\n", log

    # ------------------------------------------------------------ localProxy
    def localProxy(self, params):
        """?url=<b64 绝对地址>：清单→清洗重写；分片/密钥→二进制透传。"""
        try:
            raw = ""
            if isinstance(params, dict):
                raw = params.get("url") or params.get("u") or ""
                if not raw:
                    # 有些引擎把 query 摊平后只留一个值
                    for k, v in params.items():
                        if k not in ("do",) and isinstance(v, str) and v:
                            raw = v
                            break
            elif isinstance(params, str):
                raw = params
            if not raw:
                return [400, "text/plain", "missing url"]

            try:
                target = _b64d(raw)
            except Exception:
                target = raw
            target = self._abs(target)
            if not target.startswith("http"):
                return [400, "text/plain", "bad url"]

            code, body, hdrs, _ = self._raw(target, referer=self.siteUrl + "/",
                                            timeout=15, retries=1)
            if code < 200 or code >= 300:
                return [code if code > 0 else 502, "text/plain",
                        ("upstream %s" % code).encode()]

            head = body[:400].decode("utf-8", "ignore")
            if "#EXTM3U" in head:
                cleaned, log = self._clean_playlist(body.decode("utf-8", "ignore"), target)
                self.debug.extend(log)
                return [200, "application/vnd.apple.mpegurl", cleaned.encode("utf-8")]

            low = target.lower().split("?")[0]
            ctype = "application/octet-stream"
            if low.endswith((".jpg", ".jpeg")):
                ctype = "image/jpeg"
            elif low.endswith(".png"):
                ctype = "image/png"
            elif low.endswith(".ts"):
                ctype = "video/mp2t"
            return [200, ctype, body]
        except Exception as e:
            return [500, "text/plain", ("proxy error: %s" % e).encode("utf-8", "ignore")]

    # ------------------------------------------------------------ 搜索
    def searchContent(self, key, quick, pg="1"):
        kw = urllib.parse.quote(str(key or "").strip())
        if not kw:
            return {"page": 1, "pagecount": 1, "limit": 0, "total": 0, "list": []}
        try:
            page = int(pg)
        except Exception:
            page = 1

        cands = ["/node/search?wd=%s", "/search?wd=%s", "/search?keyword=%s",
                 "/q/%s", "/s/%s"]
        if quick:
            # 快速搜索只试最可能的两条路径，省 3 次网络往返
            cands = cands[:2]
        for tpl in cands:
            path = tpl % kw
            if page > 1:
                path += ("&page=%d" % page) if "?" in path else ("?page=%d" % page)
            # 候选路径不存在是预期内的事，不触发域名自愈（否则每条
            # 失败候选都要多跑一轮发布页刷新，搜索会被拖到上百秒）。
            res = self._fetch(path, referer=self.siteUrl + "/", timeout=8,
                              retries=1, heal=False)
            if res["code"] != 200 or not self._is_video_wall(res["text"]):
                continue
            cards = self._parse_card_list(res["text"])
            if cards:
                return {"page": page,
                        "pagecount": self._parse_pagecount(res["text"], page),
                        "limit": len(cards), "total": 99999, "list": cards}
        return {"page": page, "pagecount": 1, "limit": 0, "total": 0, "list": []}

    def action(self, action):
        return {"msg": "ok"}

    def liveContent(self):
        return ""

    def destroy(self):
        pass
