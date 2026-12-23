# -*- coding: utf-8 -*-
# 大马猴影视 - x-client播放线路修复版
# 适配绿豆 TVBox / OK影视
# 2026-12-13: 官网 api.php 全接口改为签名校验(未签名 401), 已按官网 JS 实现
#   x-aid/x-ave/x-time/x-nonc/x-sign(SHA256 大写); 解码走 POST protobuf
#   /api.php/web/decode/url(响应 protobuf field3 为直链); 只返直链, 永不 parse=1
# 分类接口: /api.php/web/filter/vod?type_id=23/22/24/25&page=1&sort=hits
# 详情接口: /api.php/web/vod/get_detail?vod_id=xxx
# 聚合线路: /api.php/web/internal/search_aggregate?vod_id=xxx  优先提取 m3u8 直链

import sys
sys.path.append('..')

import hashlib
import json
import os
import re
import time
from urllib.parse import urlencode, quote
from html.parser import HTMLParser
from base.spider import Spider


# ---- 大马猴 web 签名(2026-12-13 自官网 JS 逆向) ----
# 官网 axios 拦截器给所有 api.php 请求加 5 个头:
#   x-aid/x-ave/x-time/x-nonc/x-sign; sign = SHA256 大写(
#   finger=&id=&nonce=&sk=&time=&v= ), nonce=16 字节随机 hex,
#   time=毫秒时间戳; 常量取自官网 index-*.js 内嵌 ae 对象, ve=1。
# 未签名请求一律 401 {"msg":"登录验证失败: 绕过请求验证失败"}。
_DMH_APP_ID = "cde75dbd61ce274e07e8ce29"
_DMH_FINGER = "505a0e62069a061e07698eb4b6327d88"
_DMH_SECRET = "9b1fccddb6f8e1b385de7e6e736e050144a7f3a208130fff"
_DMH_APP_VERSION = 1


def _dmh_sign():
    t = str(int(time.time() * 1000))
    nonce = os.urandom(16).hex()
    raw = ("finger=%s&id=%s&nonce=%s&sk=%s&time=%s&v=%d"
           % (_DMH_FINGER, _DMH_APP_ID, nonce, _DMH_SECRET, t, _DMH_APP_VERSION))
    sign = hashlib.sha256(raw.encode("utf-8")).hexdigest().upper()
    return {"x-aid": _DMH_APP_ID, "x-ave": str(_DMH_APP_VERSION),
            "x-time": t, "x-nonc": nonce, "x-sign": sign}


def _pb_varint(n):
    out = b""
    while True:
        b = n & 0x7F
        n >>= 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


def _pb_bytes(fnum, b):
    return _pb_varint((fnum << 3) | 2) + _pb_varint(len(b)) + b


def _pb_str(fnum, s):
    return _pb_bytes(fnum, s.encode("utf-8") if isinstance(s, str) else s)


def _pb_var(fnum, v):
    return _pb_varint((fnum << 3) | 0) + _pb_varint(v)


def _pb_read_varint(data, i):
    r, s = 0, 0
    while True:
        b = data[i]
        i += 1
        r |= (b & 0x7F) << s
        if not (b & 0x80):
            return r, i
        s += 7


def _pb_decode(data):
    out, i, n = [], 0, len(data)
    while i < n:
        try:
            tag, i = _pb_read_varint(data, i)
            fnum, wire = tag >> 3, tag & 7
            if wire == 0:
                val, i = _pb_read_varint(data, i)
                out.append((fnum, 0, val))
            elif wire == 2:
                ln, i = _pb_read_varint(data, i)
                out.append((fnum, 2, data[i:i + ln]))
                i += ln
            elif wire == 1:
                out.append((fnum, 1, data[i:i + 8]))
                i += 8
            elif wire == 5:
                out.append((fnum, 5, data[i:i + 4]))
                i += 4
            else:
                break
        except (IndexError, ValueError):
            break
    return out


class _HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self._text = []

    def handle_data(self, data):
        self._text.append(data)

    def get_text(self):
        return ''.join(self._text)


class Spider(Spider):
    def __init__(self):
        self.host = 'https://dmhyy.com'
        # 大马猴真实分类 ID 来自网页 /type/xx 和 XHR 返回：
        # /type/23 电影，/type/22 剧集，/type/24 动漫，/type/25 综艺
        self.classes = [
            {'type_id': '23', 'type_name': '电影'},
            {'type_id': '22', 'type_name': '剧集'},
            {'type_id': '24', 'type_name': '动漫'},
            {'type_id': '25', 'type_name': '综艺'},
        ]
        self.web_sign = ''
        # 播放线路显示名 -> 解码用 vodFrom 代码(如 极速->jsm3u8), 解码接口需要
        self._line_code = {}

    def init(self, extend=''):
        try:
            if extend:
                if isinstance(extend, dict):
                    ext = extend
                else:
                    text = str(extend).strip()
                    ext = json.loads(text) if text.startswith('{') else {'site': text}
                site = ext.get('site') or ext.get('host') or ''
                if site:
                    self.host = str(site).split(',')[0].strip().rstrip('/')
                self.web_sign = ext.get('web-sign') or ext.get('web_sign') or self.web_sign
        except Exception:
            pass
        return None

    def _ensure_ready(self):
        if not getattr(self, 'host', ''):
            self.host = 'https://dmhyy.com'
        self.host = self.host.rstrip('/')

    def getName(self):
        return '大马猴影视'

    def destroy(self):
        pass

    def isVideoFormat(self, url):
        # 选集字符串中经常是 .m3u8#下一集，不能只判断 ? 或结尾。
        return bool(re.search(r'\.(m3u8|mp4|flv|mkv|avi)(\?|#|$|\s)', str(url or ''), re.I))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def _headers(self, referer=''):
        self._ensure_ready()
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9',
            'Accept-Encoding': 'gzip, deflate',
            'Referer': referer or (self.host + '/'),
            'x-platform': 'web',
            'X-Client': 'YOUR_PUBLIC_CLIENT_ID',
        }
        # api.php 请求必须带签名头(见文件头注释), 每次请求重新算(时间戳+随机 nonce)
        headers.update(_dmh_sign())
        return headers

    def _api_get(self, path, params=None, referer=''):
        self._ensure_ready()
        params = params or {}
        qs = urlencode(params, doseq=True)
        url = self.host + path + (('?' + qs) if qs else '')
        # 本机出口抖动大(偶发连接重置/截断), 每调最多重试 3 次, 每次重算签名
        for _attempt in range(3):
            try:
                r = self.fetch(url, headers=self._headers(referer), timeout=12)
                text = getattr(r, 'text', '') or getattr(r, 'content', b'')
                if isinstance(text, bytes):
                    text = text.decode('utf-8', errors='ignore')
                if not text:
                    continue
                data = json.loads(text)
                if isinstance(data, dict) and data.get('code') not in (None, 200, 1):
                    continue
                return data
            except Exception:
                continue
        return {}

    def _decode_url(self, url, vod_from):
        """官网 /api.php/web/decode/url: POST protobuf, 返回 protobuf, field3 为直链。
        请求体字段: 1=url 2=vodFrom 3=timestamp(ms) 4=nonce 5=signature 6=appId 7=appVersion;
        响应字段: 1=code(1 成功) 2=msg 3=直链 url。"""
        self._ensure_ready()
        for _attempt in range(2):
            try:
                sig = _dmh_sign()
                ts = int(sig['x-time'])
                body = (_pb_str(1, url) + _pb_str(2, vod_from or '')
                        + _pb_var(3, ts) + _pb_str(4, sig['x-nonc'])
                        + _pb_str(5, sig['x-sign']) + _pb_str(6, _DMH_APP_ID)
                        + _pb_var(7, _DMH_APP_VERSION))
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
                    'Accept': 'application/x-protobuf',
                    'Content-Type': 'application/x-protobuf',
                    'Referer': self.host + '/play',
                    'x-platform': 'web',
                    'X-Client': 'YOUR_PUBLIC_CLIENT_ID',
                }
                headers.update(sig)
                r = self.post(self.host + '/api.php/web/decode/url',
                              data=body, headers=headers, timeout=12)
                raw = getattr(r, 'content', b'') or b''
                if isinstance(raw, str):
                    raw = raw.encode('utf-8', errors='ignore')
                if not raw:
                    continue
                if raw[:1] == b'{':
                    try:
                        j = json.loads(raw.decode('utf-8', errors='ignore'))
                        u = (j.get('data') or {}).get('url') if isinstance(j.get('data'), dict) else j.get('url')
                        if u:
                            return str(u)
                    except Exception:
                        pass
                    continue
                fields = _pb_decode(raw)
                code = next((v for f, w, v in fields if f == 1 and w == 0), None)
                final = next((v for f, w, v in fields if f == 3 and w == 2), b'')
                if code == 1 and final:
                    return final.decode('utf-8', errors='ignore')
            except Exception:
                continue
        return ''

    def _clean_text(self, s):
        s = str(s or '')
        s = re.sub(r'<[^>]+>', ' ', s)
        s = s.replace('&nbsp;', ' ')
        return re.sub(r'\s+', ' ', s).strip()

    def _html2text(self, html):
        try:
            p = _HTMLTextExtractor()
            p.feed(str(html or ''))
            return self._clean_text(p.get_text())
        except Exception:
            return self._clean_text(html)

    def _as_list(self, data):
        if isinstance(data, list):
            return data
        if isinstance(data, dict):
            for k in ('data', 'list', 'items', 'records', 'rows', 'vod_list'):
                v = data.get(k)
                if isinstance(v, list):
                    return v
                if isinstance(v, dict):
                    vv = self._as_list(v)
                    if vv:
                        return vv
        return []

    def _vod_item(self, item):
        if not isinstance(item, dict):
            return None
        vid = item.get('vod_id') or item.get('id') or item.get('vodId')
        name = item.get('vod_name') or item.get('name') or item.get('title')
        if not vid or not name:
            return None
        area = item.get('vod_area', '')
        cls = item.get('vod_class', '')
        if isinstance(area, list):
            area = ','.join([str(x) for x in area if x])
        if isinstance(cls, list):
            cls = ','.join([str(x) for x in cls if x])
        return {
            'vod_id': str(vid),
            'vod_name': self._clean_text(name),
            'vod_pic': str(item.get('vod_pic') or item.get('pic') or item.get('cover') or ''),
            'vod_remarks': str(item.get('vod_remarks') or item.get('remarks') or item.get('vod_douban_score') or item.get('vod_year') or ''),
            'vod_year': str(item.get('vod_year') or ''),
            'type_name': self._clean_text(item.get('type_name') or cls or ''),
            'vod_area': self._clean_text(area),
        }

    def _vod_list(self, data):
        arr = self._as_list(data)
        out = []
        seen = set()
        for item in arr:
            v = self._vod_item(item)
            if not v:
                continue
            if v['vod_id'] in seen:
                continue
            seen.add(v['vod_id'])
            out.append(v)
        return out


    def _category_match(self, item, real_tid):
        """大马猴的接口即使传 type_id=22，也会混入电影/动漫/综艺。
        所以必须在脚本内按真实 type_id/type_name 再过滤一次，避免所有分类显示相同内容。
        """
        if not isinstance(item, dict):
            return False
        real_tid = str(real_tid)
        item_tid = str(item.get('type_id') or item.get('typeId') or item.get('tid') or '')
        if item_tid == real_tid:
            return True
        name = str(item.get('type_name') or '')
        class_value = item.get('vod_class') or []
        if isinstance(class_value, list):
            cls = ','.join([str(x) for x in class_value if x])
        else:
            cls = str(class_value or '')
        text = name + ',' + cls
        if real_tid == '23':
            return ('电影' in text or '动作片' in text or '剧情片' in text or '喜剧片' in text) and '电视剧' not in text
        if real_tid == '22':
            return any(k in text for k in ('剧集', '电视剧', '国产剧', '连续剧', '韩剧', '陆剧', '欧美剧', '日剧'))
        if real_tid == '24':
            return '动漫' in text or '动画' in text or '国产动漫' in text or '日韩动漫' in text
        if real_tid == '25':
            return '综艺' in text or '真人秀' in text
        return True

    def _filter_items_by_category(self, data, real_tid):
        arr = self._as_list(data)
        return [x for x in arr if self._category_match(x, real_tid)]

    def homeContent(self, filter):
        return {'class': self.classes, 'filters': {}}

    def homeVideoContent(self):
        # 用电影热门做首页推荐。
        j = self._api_get('/api.php/web/filter/vod', {
            'type_id': '23',
            'page': '1',
            'sort': 'hits'
        }, self.host + '/type/23')
        return {'list': self._vod_list(j)}

    def categoryContent(self, tid, pg, filter, extend):
        self._ensure_ready()
        page = str(pg or '1')
        sort = 'hits'
        if isinstance(extend, dict):
            sort = extend.get('sort') or extend.get('by') or sort

        # 真实 XHR 分类接口。注意大马猴不是 1/2/3/4，而是 23/22/24/25。
        # 这里保留一个兼容映射，防止旧配置或壳缓存还传入 1/2/3/4。
        tid_map = {'1': '23', '2': '22', '3': '24', '4': '25'}
        real_tid = tid_map.get(str(tid), str(tid))
        # 大马猴接口会混入其它分类，必须本地二次过滤。
        j = self._api_get('/api.php/web/filter/vod', {
            'type_id': real_tid,
            'page': page,
            'sort': sort
        }, self.host + '/type/' + real_tid)

        filtered_items = self._filter_items_by_category(j, real_tid)

        # 当前页过滤后为空才补抓 1 页(原逻辑 <8 补 2 页, 在慢出口下易拖垮总耗时)
        try:
            cur_page = int(page)
        except Exception:
            cur_page = 1
        if len(filtered_items) == 0:
            seen_ids = set(str(x.get('vod_id') or x.get('id') or '') for x in filtered_items if isinstance(x, dict))
            for extra_page in range(cur_page + 1, cur_page + 2):
                jj = self._api_get('/api.php/web/filter/vod', {
                    'type_id': real_tid,
                    'page': str(extra_page),
                    'sort': sort
                }, self.host + '/type/' + real_tid)
                for item in self._filter_items_by_category(jj, real_tid):
                    vid = str(item.get('vod_id') or item.get('id') or '')
                    if vid and vid not in seen_ids:
                        seen_ids.add(vid)
                        filtered_items.append(item)
                if len(filtered_items) >= 24:
                    break

        videos = self._vod_list(filtered_items)
        pagecount = 1
        total = len(videos)
        limit = 24
        if isinstance(j, dict):
            pagecount = int(j.get('pageCount') or j.get('pagecount') or (cur_page + 1 if videos else cur_page))
            total = int(j.get('total') or total)
            limit = int(j.get('limit') or limit)

        return {
            'list': videos,
            'page': cur_page,
            'pagecount': pagecount,
            'limit': limit,
            'total': total
        }

    def searchContent(self, key, quick, pg='1'):
        self._ensure_ready()
        wd = str(key or '').strip()
        page = str(pg or '1')
        if not wd:
            return {'list': [], 'page': int(page)}

        # 真实网页搜索接口（其余候选接口均 404/无效）
        paths = [
            ('/api.php/web/search/index', {'wd': wd, 'page': page}),
        ]
        for path, params in paths:
            j = self._api_get(path, params, self.host + '/search?keyword=' + quote(wd))
            videos = self._vod_list(j)
            if videos:
                return {'list': videos, 'page': int(page)}
        return {'list': [], 'page': int(page)}

    def _first_detail(self, ids):
        vid = str(ids[0] if isinstance(ids, list) else ids)
        j = self._api_get('/api.php/web/vod/get_detail', {'vod_id': vid}, self.host + '/play/' + vid)
        arr = self._as_list(j)
        return (arr[0] if arr else {}), j

    def _aggregate_sources(self, vid):
        # 真实播放页会请求这个聚合接口，里面有很多站外直链 m3u8。必须使用 /play/vid referer 和 x-client。
        paths = [
            '/api.php/web/internal/search_aggregate',
            '/api.php/web/search_aggregate',
        ]
        for path in paths:
            j = self._api_get(path, {'vod_id': str(vid)}, self.host + '/play/' + str(vid))
            arr = self._as_list(j)
            if arr:
                return arr
        return []

    def _line_rank(self, src):
        name = str(src.get('site_name') or src.get('external_display_name') or src.get('vod_play_from') or '').lower()
        from_code = str(src.get('vod_play_from') or src.get('external_play_from') or '').lower()
        url = str(src.get('vod_play_url') or '')
        # 只要线路里已经是 m3u8/mp4，就按直链线路优先；decode_status 不再作为过滤条件。
        if re.search(r'\.(m3u8|mp4|flv)(\?|#|$|\s)', url, re.I):
            if '暴风' in name or 'bfzy' in from_code:
                return 1
            if '爱坤' in name or 'ikm3u8' in from_code:
                return 2
            if '极速' in name or 'jsm3u8' in from_code:
                return 3
            if '如意' in name or 'rym3u8' in from_code:
                return 4
            if '量子' in name or 'lzm3u8' in from_code:
                return 5
            return 10
        if int(src.get('decode_status') or 0) == 0:
            return 50
        return 99

    def _build_sources(self, vid, detail):
        sources = []
        seen = set()

        def add_source(name, play_url, code=None):
            name = self._clean_text(name or '')
            play_url = str(play_url or '').strip()
            if not name or not play_url:
                return
            key = name + '|' + play_url[:80]
            if key in seen:
                return
            seen.add(key)
            if code:
                self._line_code[name] = str(code)
            sources.append((name, play_url))

        # 1. 优先用真实聚合接口，它返回的是可直接播放的 m3u8 线路。
        #    这类线路比 get_detail 里的 JD/腾讯编码线路更适合 TVBox。
        agg = self._aggregate_sources(vid)
        if agg:
            agg = sorted(agg, key=self._line_rank)
            for src in agg:
                play_url = str(src.get('vod_play_url') or '').strip()
                if not play_url:
                    continue
                # 只优先加入直链线路，避免详情页无播放器或线路过多卡死。
                if not re.search(r'\.(m3u8|mp4|flv)(\?|#|$|\s)', play_url, re.I):
                    continue
                line_name = (
                    src.get('site_name')
                    or src.get('external_display_name')
                    or src.get('external_play_from')
                    or src.get('vod_play_from')
                    or '线路'
                )
                line_code = (src.get('external_play_from')
                             or src.get('vod_play_from') or '')
                add_source(line_name, play_url, line_code)
                if len(sources) >= 4:
                    break

        # 2. 兜底：从 get_detail 里只提取含 m3u8/mp4 的线路，过滤 JD/QQ 这类需二次解析的超长线路。
        pf = str(detail.get('vod_play_from') or '')
        pu = str(detail.get('vod_play_url') or '')
        if pf and pu and len(sources) < 2:
            froms = pf.split('$$$')
            urls = pu.split('$$$')
            for idx, f in enumerate(froms):
                u = urls[idx] if idx < len(urls) else ''
                if not f or not u:
                    continue
                if not re.search(r'\.(m3u8|mp4|flv)(\?|#|$|\s)', u, re.I):
                    continue
                add_source(f, u, f)
                if len(sources) >= 4:
                    break

        # 3. 最后兜底：如果完全没有直链，再少量加入解析线路。
        if not sources and pf and pu:
            froms = pf.split('$$$')
            urls = pu.split('$$$')
            for idx, f in enumerate(froms[:3]):
                u = urls[idx] if idx < len(urls) else ''
                add_source(f, u, f)

        return sources

    def detailContent(self, ids):
        self._ensure_ready()
        if not ids:
            return {'list': []}
        vid = str(ids[0])
        detail, raw = self._first_detail([vid])

        if not detail:
            agg = self._aggregate_sources(vid)
            if agg:
                detail = agg[0]
            else:
                return {'list': []}

        area = detail.get('vod_area', '')
        cls = detail.get('vod_class', '')
        if isinstance(area, list):
            area = ','.join([str(x) for x in area if x])
        if isinstance(cls, list):
            cls = ','.join([str(x) for x in cls if x])

        sources = self._build_sources(vid, detail)
        # 上游聚合接口偶发短暂返回 code=200/data=[]；空线路时重取一次再判定。
        if not sources:
            import time
            time.sleep(0.5)
            detail2, _ = self._first_detail([vid])
            if detail2 and (detail2.get('vod_play_from') or detail2.get('vod_play_url')):
                detail = detail2
            sources = self._build_sources(vid, detail)
        vod = {
            'vod_id': vid,
            'vod_name': self._clean_text(detail.get('vod_name') or ''),
            'vod_pic': str(detail.get('vod_pic') or ''),
            'vod_remarks': str(detail.get('vod_remarks') or ''),
            'type_name': self._clean_text(detail.get('type_name') or cls or ''),
            'vod_year': str(detail.get('vod_year') or ''),
            'vod_area': self._clean_text(area),
            'vod_actor': self._clean_text(detail.get('vod_actor') or ''),
            'vod_director': self._clean_text(detail.get('vod_director') or ''),
            'vod_content': self._html2text(detail.get('vod_content') or ''),
            'vod_play_from': '$$$'.join([x[0] for x in sources]),
            'vod_play_url': '$$$'.join([x[1] for x in sources]),
        }
        return {'list': [vod]}

    def playerContent(self, flag, id, vipFlags):
        self._ensure_ready()
        url = str(id or '').strip()
        if not url:
            return {'parse': 0, 'url': ''}

        # 直链直接播放
        if url.startswith('http') and self.isVideoFormat(url):
            return {
                'parse': 0,
                'jx': 0,
                'url': url,
                'header': {
                    'User-Agent': 'Mozilla/5.0',
                    'Referer': self.host + '/'
                }
            }

        # 官方站外编码线路(如 dmh1.xxx)用 protobuf 解码接口解析为直链, 永不 parse=1
        vod_from = self._line_code.get(flag, flag)
        final_url = self._decode_url(url, vod_from)
        if final_url and self.isVideoFormat(final_url):
            return {
                'parse': 0,
                'jx': 0,
                'url': final_url,
                'header': {'User-Agent': 'Mozilla/5.0', 'Referer': self.host + '/'}
            }
        return {'parse': 0, 'jx': 0, 'url': ''}
