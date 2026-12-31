import re, json, base64, urllib.parse
try:
    import requests as _requests
except Exception:
    _requests = None

# 酷客影院（8886m.com / kukedy6-8.com 同库镜像），CCTVHost PythonSpider 适配版
# - 域名热切换：静态候选 + 官方导航 www.7tv.ai / 发布页 www.13699.tv 动态抓取
# - vod_id / 播放页 id 一律存站内路径（/edu-*.html、/gov-*），域名切换后不失效
# - 播放页取不到直链时回退 parse=1，交应用内网页嗅探
# - 首页分类不列伦理(67)，直接请求 tid=67 仍可用
# - ccguard 跳转 cookie 自动补并重试


class Spider:
    def __init__(self):
        self.bases = ["https://www.8886m.com", "https://www.kukedy6.com",
                      "https://www.kukedy7.com", "https://www.kukedy8.com"]
        self.portals = ["https://www.7tv.ai", "https://www.13699.tv"]
        self.site = self.bases[0]
        self.name = "酷客影院"
        self.header = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 13; SM-S9080) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
            "Referer": self.site,
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }
        self.s = self.session = self.sess = _requests.Session() if _requests else None
        self._extend = {}
        self._home = None
        self._cookie = ""
        self._rotations = 0
        self.cats = [(1, "电影"), (2, "电视剧"), (3, "动漫"), (4, "综艺"), (67, "伦理")]
        self.areas = ["大陆", "中国大陆", "香港", "台湾", "日本", "韩国", "美国", "英国", "泰国", "德国", "法国", "印度", "俄罗斯", "西班牙", "意大利", "加拿大", "澳大利亚", "新加坡", "中国香港", "欧美"]
        self.years = [str(y) for y in range(2026, 1999, -1)]

    def getName(self):
        return self.name

    def getDependence(self):
        return []

    def manualVideoCheck(self):
        return False

    def isVideoFormat(self, url):
        if not url:
            return False
        u = str(url).lower()
        return u.endswith((".m3u8", ".mp4", ".flv", ".mkv", ".ts", ".avi")) or "m3u8" in u

    def destroy(self):
        pass

    def action(self, action):
        return {}

    # ---------------- 域名热切换 ----------------
    def _host_ok(self, base):
        try:
            if self.s is not None:
                r = self.s.get(base + "/", headers=self.header, timeout=8, allow_redirects=True)
                t = r.text if r.status_code < 400 else ""
            else:
                import urllib.request
                req = urllib.request.Request(base + "/", headers=self.header)
                with urllib.request.urlopen(req, timeout=8) as resp:
                    t = resp.read().decode("utf-8", "ignore")
            # 影片站首页 >30KB 且带 /edu- 详情链接；发布页（~10KB）没有
            return ("edu-" in t) and len(t) > 30000
        except Exception:
            return False

    def _rotate(self):
        """切到下一个可用镜像；静态候选全挂时从官方导航页抓新域名。"""
        if self._rotations > 4:
            return False
        self._rotations += 1
        for b in [x for x in self.bases if x != self.site]:
            if self._host_ok(b):
                self.site = b
                self.header["Referer"] = b
                self._home = None
                return True
        found = []
        for p in self.portals:
            try:
                r = self.s.get(p + "/", headers=self.header, timeout=8) if self.s is not None else None
                t = (r.text if r is not None and r.status_code < 400 else "")
            except Exception:
                t = ""
            for u in re.findall(r'https?://[a-zA-Z0-9.-]+', t or ""):
                if re.search(r'kukedy\d*|kuke\d*|8886', u):
                    found.append(u.rstrip("/"))
        seen, merged = set(), []
        for b in found + self.bases:
            if b not in seen:
                seen.add(b)
                merged.append(b)
        for b in merged:
            if b != self.site and self._host_ok(b):
                self.site = b
                self.header["Referer"] = b
                self._home = None
                return True
        return False

    def _rebased(self, url):
        m = re.match(r"https?://[^/]+", url)
        if not m:
            return url
        rest = url[m.end():]
        return self.site.rstrip("/") + rest if rest else self.site + "/"

    def _guard(self, text):
        if text and "ccguard" in text and "正在跳转" in text:
            m = re.search(r'document\.cookie="([^"]+)"', text)
            if m:
                kv = m.group(1).split(";")[0]
                if "=" in kv:
                    k, v = kv.split("=", 1)
                    self._cookie = k + "=" + v
                    if self.s is not None:
                        try:
                            host = re.sub(r"^https?://", "", self.site).split("/")[0]
                            self.s.cookies.set(k, v, domain=host)
                        except Exception:
                            pass
                    return True
        return False

    def _get(self, url, referer=None, _retry=0):
        h = dict(self.header)
        if referer:
            h["Referer"] = referer
        if self._cookie:
            h["Cookie"] = self._cookie
        text = ""
        if self.s is not None:
            try:
                r = self.s.get(url, headers=h, timeout=15, allow_redirects=True)
                if r.status_code < 400:
                    r.encoding = "utf-8"
                    text = r.text
            except Exception:
                pass
        if not text:
            try:
                import urllib.request
                req = urllib.request.Request(url, headers=h)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    text = resp.read().decode("utf-8", "ignore")
            except Exception:
                text = ""
        if _retry < 2 and self._guard(text):
            return self._get(url, referer, _retry + 1)
        if not text and _retry == 0 and url.startswith("http"):
            if self._rotate():
                return self._get(self._rebased(url), referer, _retry + 1)
        return text

    def _post(self, url, data, _retry=0):
        h = dict(self.header)
        h["Content-Type"] = "application/x-www-form-urlencoded"
        if self._cookie:
            h["Cookie"] = self._cookie
        text = ""
        if self.s is not None:
            try:
                r = self.s.post(url, headers=h, data=data, timeout=15, allow_redirects=True)
                if r.status_code < 400:
                    r.encoding = "utf-8"
                    text = r.text
            except Exception:
                pass
        if not text:
            try:
                import urllib.request
                body = urllib.parse.urlencode(data).encode("utf-8")
                req = urllib.request.Request(url, data=body, headers=h)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    text = resp.read().decode("utf-8", "ignore")
            except Exception:
                text = ""
        if _retry < 2 and self._guard(text):
            return self._post(url, data, _retry + 1)
        if not text and _retry == 0 and url.startswith("http"):
            if self._rotate():
                return self._post(self._rebased(url), data, _retry + 1)
        return text

    def _u(self, u):
        if not u:
            return u
        u = u.strip()
        if u.startswith("//"):
            return "https:" + u
        if u.startswith("http"):
            return u
        if u.startswith("/"):
            m = re.match(r"(https?://[^/]+)", self.site)
            return (m.group(1) if m else self.site) + u
        return self.site.rstrip("/") + "/" + u.lstrip("/")

    def _clean(self, s):
        if not s:
            return ""
        s = re.sub(r"<[^>]+>", "", s)
        import html as _h
        return _h.unescape(s).strip()

    def _items(self, html):
        out, seen = [], set()
        for bm in re.finditer(r"<li[^>]*>([\s\S]{0,3000}?)</li>", html):
            block = bm.group(1)
            hm = re.search(r'href="(/edu-\d+\.html)"', block)
            if not hm:
                continue
            vid = hm.group(1)  # 存站内路径，切域名不失效
            if vid in seen:
                continue
            im = re.search(r'data-original="([^"]+)"', block)
            if not im:
                im = re.search(r"background:\s*url\(([^)]+)\)", block)
            if not im:
                continue
            nm = re.search(r'<h[34][^>]*>\s*<a[^>]*>([^<]{1,60})</a>', block)
            if nm:
                title = self._clean(nm.group(1))
            else:
                tm = re.search(r'title="([^"]+)"', block)
                title = self._clean(tm.group(1)) if tm else ""
            if not title:
                continue
            seen.add(vid)
            rm = re.search(r'<span class="pic-text[^"]*">([^<]{1,30})</span>', block)
            item = {"vod_id": vid, "vod_name": title,
                    "vod_pic": self._u(im.group(1)) if im else "",
                    "vod_remarks": rm.group(1).strip() if rm else ""}
            tm = re.search(r"类型：</span>\s*<a[^>]+href=\"/list/(\d+)\.html\"", block)
            if tm:
                item["_tid"] = int(tm.group(1))
            ym = re.search(r"年份：</span>\s*<a[^>]+href=\"/year\.php\?searchword=(\d+)\"", block)
            if ym:
                item["_year"] = ym.group(1)
            am = re.search(r"地区：</span>\s*<a[^>]+href=\"/area\.php\?searchword=([^\"]+)\"", block)
            if am:
                item["_area"] = urllib.parse.unquote(am.group(1))
            out.append(item)
        for am in re.finditer(r'<a[^>]+href="(/edu-\d+\.html)"[^>]*>', html):
            tag = am.group(0)
            if "stui-vodlist__thumb" not in tag:
                continue
            vid = am.group(1)
            if vid in seen:
                continue
            im = re.search(r'data-original="([^"]+)"', tag)
            if not im:
                im = re.search(r"background:\s*url\(([^)]+)\)", tag)
            if not im:
                continue
            tm = re.search(r'title="([^"]+)"', tag)
            title = self._clean(tm.group(1)) if tm else ""
            if not title:
                continue
            seen.add(vid)
            seg = html[am.end():am.end() + 300]
            rm = re.search(r'<span class="pic-text[^"]*">([^<]{1,30})</span>', seg)
            remarks = rm.group(1).strip() if rm else ""
            if remarks == title:
                remarks = ""
            out.append({"vod_id": vid, "vod_name": title,
                        "vod_pic": self._u(im.group(1)),
                        "vod_remarks": remarks})
        return out

    def _pagecount(self, html, tid):
        m = re.search(r'href="/list/%d_(\d+)\.html"[^>]*>尾页' % tid, html)
        if m:
            try:
                return int(m.group(1))
            except Exception:
                pass
        nums = [int(n) for n in re.findall(r'href="/list/%d_(\d+)\.html"' % tid, html)]
        if nums:
            return max(nums)
        return 1

    def _home_html(self):
        if self._home is None:
            self._home = self._get(self.site + "/")
            if not self._home or "edu-" not in self._home:
                if self._rotate():
                    self._home = self._get(self.site + "/")
        return self._home or ""

    def init(self, extend=""):
        self._extend = {}
        if isinstance(extend, dict):
            self._extend = extend
        elif isinstance(extend, str) and extend.strip():
            try:
                e = json.loads(extend)
                if isinstance(e, dict):
                    self._extend = e
            except Exception:
                pass

    def _listed_cats(self):
        # 伦理(67) 不在首页/分类清单展示，但 categoryContent 直接请求 tid=67 仍可用
        return [(c, n) for c, n in self.cats if c != 67]

    def homeContent(self, filter=None):
        cats = [{"type_id": str(c), "type_name": n} for c, n in self._listed_cats()]
        filters = {}
        for c, n in self._listed_cats():
            filters[str(c)] = [
                {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}] + [{"n": a, "v": a} for a in self.areas]},
                {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}] + [{"n": y, "v": y} for y in self.years]},
            ]
        vod_list = self._items(self._home_html())
        return {"class": cats, "filters": filters, "list": vod_list}

    def homeVideoContent(self):
        return {"list": self._items(self._home_html())}

    def _media_list(self, tid, area, year):
        if area:
            url = self.site + "/area.php?searchword=" + urllib.parse.quote(area)
        else:
            url = self.site + "/year.php?searchword=" + urllib.parse.quote(year)
        html = self._get(url)
        if not html:
            return []
        out = []
        for it in self._items(html):
            if it.get("_tid") is not None and it["_tid"] != tid:
                continue
            if area and year and it.get("_year") is not None and it["_year"] != year:
                continue
            it.pop("_tid", None)
            it.pop("_year", None)
            it.pop("_area", None)
            out.append(it)
        return out

    def categoryContent(self, tid, pg=1, filter=None, extend=None):
        try:
            pg = int(pg)
        except Exception:
            pg = 1
        try:
            tid = int(tid)
        except Exception:
            tid = 1
        ext = extend if isinstance(extend, dict) else {}
        area = str(ext.get("area") or "")
        year = str(ext.get("year") or "")
        if area or year:
            if pg > 1:
                return {"list": [], "page": pg, "pagecount": 1, "limit": 26, "total": 0}
            items = self._media_list(tid, area, year)
            return {"list": items, "page": 1, "pagecount": 1, "limit": 26, "total": 0}
        if pg <= 1:
            url = self.site + "/list/%d.html" % tid
        else:
            url = self.site + "/list/%d_%d.html" % (tid, pg)
        html = self._get(url)
        if not html:
            return {"list": [], "page": pg, "pagecount": 1, "limit": 26, "total": 0}
        items = self._items(html)
        return {"list": items, "page": pg, "pagecount": self._pagecount(html, tid), "limit": 26, "total": 0}

    def detailContent(self, ids):
        vid = ids
        if isinstance(ids, (list, tuple)):
            vid = ids[0] if ids else ""
        vid = str(vid or "").strip()
        if not vid:
            return {"list": []}
        url = vid if vid.startswith("http") else self._u(vid)
        html = self._get(url)
        if not html:
            return {"list": []}
        title = ""
        tm = re.search(r'<h1[^>]*>([^<]{1,80})</h1>', html)
        if tm:
            title = self._clean(tm.group(1))
        if not title:
            tm = re.search(r"<title>([^<]{1,80})</title>", html)
            if tm:
                title = self._clean(tm.group(1)).split("_")[0].split("《")[-1].replace("》", "").strip()
        im = re.search(r'<img[^>]+data-original="([^"]+)"', html)
        if not im:
            im = re.search(r'property="og:image" content="([^"]+)"', html)
        pic = self._u(im.group(1)) if im else ""
        desc = ""
        dm = re.search(r'"description"\s*:\s*"((?:[^"\\]|\\.){10,2000})"', html)
        if dm:
            desc = self._clean(dm.group(1).replace("\\/", "/"))
        if not desc:
            dm = re.search(r'<p class="desc[^"]*"[^>]*>([\s\S]{10,2000}?)</p>', html)
            if dm:
                desc = self._clean(dm.group(1))
        director = ""
        dm = re.search(r"导演：</span>([\s\S]{0,200}?)</p>", html)
        if dm:
            director = self._clean(dm.group(1))
        actor = ""
        am = re.search(r"主演：</span>([\s\S]{0,3000}?)</p>", html)
        if am:
            actor = ", ".join([self._clean(a) for a in re.findall(r"<a[^>]*>([^<]{1,20})</a>", am.group(1)) if self._clean(a)])
        year = ""
        ym = re.search(r"年份：</span><a[^>]*>([^<]{1,10})</a>", html)
        if ym:
            year = ym.group(1).strip()
        area = ""
        rm = re.search(r"地区：</span><a[^>]*>([^<]{1,10})</a>", html)
        if rm:
            area = rm.group(1).strip()
        remarks = ""
        pm = re.search(r'<span class="pic-text[^"]*">([^<]{1,30})</span>', html)
        if pm:
            remarks = pm.group(1).strip()
        sources = []
        tm = re.search(r'<ul class="nav nav-tabs[^>]*>([\s\S]{0,1500}?)</ul>', html)
        if tm:
            for a in re.finditer(r'href="#down(\d+)"[^>]*>([^<]{1,30})</a>', tm.group(1)):
                sources.append((int(a.group(1)) - 1, self._clean(a.group(2))))
        eps = {}
        seen_ep = set()
        for em in re.finditer(r'href="(/gov-(\d+)-(\d+)-(\d+)\.html)"[^>]*>([^<]{1,20})</a>', html):
            href, _vid, frm, _ep, name = em.group(1), em.group(2), int(em.group(3)), int(em.group(4)), self._clean(em.group(5))
            if name in ("立即播放", ""):
                continue
            if href in seen_ep:
                continue
            seen_ep.add(href)
            eps.setdefault(frm, []).append("%s$%s" % (name, href))
        if not sources:
            sources = [(f, "线路%d" % (f + 1)) for f in sorted(eps)]
        play_from, play_url = [], []
        for frm, name in sources:
            if frm in eps and eps[frm]:
                play_from.append(name)
                play_url.append("#".join(eps[frm]))
        return {"list": [{"vod_id": vid, "vod_name": title, "vod_pic": pic,
                          "vod_actor": actor, "vod_director": director,
                          "vod_year": year, "vod_area": area,
                          "vod_remarks": remarks, "vod_content": desc,
                          "vod_play_from": "$$$".join(play_from),
                          "vod_play_url": "$$$".join(play_url)}]}

    def searchContent(self, key, quick=False, pg="1"):
        try:
            pg = int(pg)
        except Exception:
            pg = 1
        data = {"searchword": str(key)}
        if pg > 1:
            data["page"] = str(pg)
        html = self._post(self.site + "/search.php", data)
        if not html:
            return {"list": [], "page": pg, "pagecount": 1, "limit": 26, "total": 0}
        items = self._items(html)
        pc = 1
        m = re.search(r"共\s*(\d+)\s*页", html)
        if m:
            try:
                pc = int(m.group(1))
            except Exception:
                pass
        return {"list": items, "page": pg, "pagecount": pc, "limit": 26, "total": 0}

    def playerContent(self, flag, ids, vipFlags=None):
        url = ids
        if isinstance(ids, (list, tuple)):
            url = ids[0] if ids else ""
        url = str(url or "").strip()
        if not url:
            return {"parse": 0, "url": "", "header": dict(self.header)}
        if not url.startswith("http"):
            url = self._u(url)
        u = url.lower()
        if u.endswith((".m3u8", ".mp4", ".flv", ".mkv", ".ts", ".avi", ".mp3", ".m4a")) or "m3u8" in u:
            return {"parse": 0, "url": url, "header": dict(self.header)}
        html = self._get(url, referer=self.site)
        if not html:
            return {"parse": 1, "url": url, "format": "web", "header": ""}
        found = ""
        ref = url
        im = re.search(r'<iframe[^>]+src="([^"]+)"', html)
        if im:
            iframe = self._u(im.group(1))
            phtml = self._get(iframe, referer=url)
            if phtml:
                html = phtml
                ref = iframe
        m = re.search(r'id:\s*"([^"]+\.m3u8[^"]*)"', html)
        if m:
            found = m.group(1)
        if not found:
            m = re.search(r'(https?://[^\s"\'<>\\]+\.m3u8[^\s"\'<>\\]*)', html)
            if m:
                found = m.group(1)
        if not found:
            # MacCMS player_aaaa 兜底（url 可能是 % 编码或 集名$链接 形式）
            m = re.search(r"player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;?\s*</script>", html)
            if m:
                try:
                    pdata = json.loads(m.group(1))
                    pu = str(pdata.get("url") or "")
                    if "%2F" in pu or "%3A" in pu:
                        pu = urllib.parse.unquote(pu)
                    if "$" in pu:
                        pu = pu.split("$")[-1]
                    if pu.startswith("//"):
                        pu = "https:" + pu
                    if pu.startswith("http"):
                        if "m3u8" in pu.lower():
                            found = pu
                        else:
                            ref = pu
                            parse_html = self._get(pu, referer=url)
                            mm = re.search(r'(https?://[^\s"\'<>\\]+\.m3u8[^\s"\'<>\\]*)', parse_html or "")
                            if mm:
                                found = mm.group(1)
                except Exception:
                    pass
        if not found:
            return {"parse": 1, "url": ref, "format": "web", "header": ""}
        found = found.strip().rstrip('";,')
        if found.startswith("//"):
            found = "https:" + found
        elif not found.startswith("http"):
            found = self._u(found)
        h = dict(self.header)
        h["Referer"] = ref
        return {"parse": 0, "url": found, "header": h}

    def localProxy(self, param):
        u = param.get("url", "") if isinstance(param, dict) else ""
        if not u:
            return [403, "text/plain", b"", None]
        h = dict(self.header)
        if self.s is not None:
            try:
                r = self.s.get(u, headers=h, timeout=15)
                return [200, r.headers.get("Content-Type", "application/octet-stream"), r.content, None]
            except Exception:
                pass
        try:
            import urllib.request
            req = urllib.request.Request(u, headers=h)
            with urllib.request.urlopen(req, timeout=15) as resp:
                return [200, resp.headers.get("Content-Type", "application/octet-stream"), resp.read(), None]
        except Exception:
            return [403, "text/plain", b"", None]
