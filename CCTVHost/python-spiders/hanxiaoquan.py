# -*- coding: utf-8 -*-
"""韩剧（韩小圈）· CCTVHost 单文件源（Python 3.8+，requests + pycryptodome）。

接口 hxqapi.hiyun.tv，整套请求头由 AES-128-CBC + md5 生成：
  uk   = AES(uid, Czt/Rzt)
  sign = AES(JSON(设备参数), md5(uid)[:16], md5(uid)[16:32])
响应若 data 为密文，用 md5(uid+ts) 派生 key 解密后 JSON。
播放：详情 playItems + scopeQualities 生成 token；/api/series/rslvV4 之前要先过
广告奖励 /api/carp/reward/v2 + rp/v2 拿 rewardToken，再签名取流。
"""
import base64
import hashlib
import json
import random
import re
import time

import requests
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

HOST = 'https://hxqapi.hiyun.tv'
UA = 'HanjuTV/6.8 (V2238A; Android 12; Scale/2.00)'
VER = '6.8'
VC = 'a_8260'
CH = 'vivo'
D60 = '34F9Q53w/HJW8E6Q'
Izt = '2E159Q/Z8979WckQ'
Czt = 'f349wghhe784tqwh'
Rzt = 'd3w8hf94fidk38lk'
Nzt = 'FishHxq@Transit!'
Ozt = ['HxqSpiderConfig!', 'Hxqfish20260000!']
Dzt = 'GIpxY0JPylRx'
INSTALL_OFFSET = 12096 * 1000 * 1000  # 12096e5 ms ≈ 14 天

SORTS = [('默认', ''), ('最新', 'new'), ('最热', 'hot')]
QUALITY_FALLBACK = [('蓝光HDR', '11', '1'), ('蓝光1080P', '10', '1'),
                    ('高清720P', '2', '0'), ('标清480P', '1', '0')]


def md5(text):
    return hashlib.md5(str(text or '').encode()).hexdigest()


def aes_encrypt(text, key, iv):
    return base64.b64encode(AES.new(key.encode()[:16], AES.MODE_CBC, iv.encode()[:16])
                            .encrypt(pad(str(text).encode(), 16))).decode()


def aes_decrypt(text, key, iv):
    try:
        raw = AES.new(key.encode()[:16], AES.MODE_CBC, iv.encode()[:16]).decrypt(
            base64.b64decode(str(text)))
        return unpad(raw, 16).decode('utf-8', 'replace')
    except Exception:
        return ''


def rand_text(alphabet, n):
    return ''.join(random.choice(alphabet) for _ in range(n))


def clean(text):
    text = re.sub(r'<br\s*/?>', ' ', str(text or ''))
    text = re.sub(r'</?(p|div|h[1-6]|ul|li|ol|section|article)[^>]*>', ' ', text)
    text = re.sub(r'<[^>]*>', '', text)
    for old, new in (('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>')):
        text = text.replace(old, new)
    return re.sub(r'\s+', ' ', text).strip()


def b64url(text):
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip('=')


def b64url_decode(text):
    raw = str(text).replace('-', '+').replace('_', '/')
    return base64.b64decode(raw + '=' * (-len(raw) % 4)).decode('utf-8', 'replace')


def _last_json(text):
    text = str(text or '').strip()
    end = max(text.rfind('}'), text.rfind(']'))
    return text[:end + 1] if end >= 0 else text


class HxqClient(object):
    def __init__(self):
        self.session = requests.Session()
        self.host = HOST
        self.uid = rand_text('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', 20)
        self.said = rand_text('0123456789abcdef', 16)
        self.oa = rand_text('0123456789abcdef', 16)
        self.install = int(time.time() * 1000) - INSTALL_OFFSET
        self.device = rand_text('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 32)
        self._rewards = {}

    # ---- 签名 ----
    def headers(self, extra=None):
        ts = int(time.time() * 1000)
        n = md5(self.uid)
        payload = {
            'emu': 0, 'ou': 0, 'it': self.install, 'iit': self.install, 'bs': 0,
            'uid': self.uid, 'pc': 0, 'tm': 81, 'd8m': '0,0,0,0,0,0,0,4',
            'md': 'V2238A', 'maker': 'vivo', 'osv': '12', 'br': 95, 'rpc': 0,
            'scc': 2, 'plc': 6, 'toc': 19, 'tsc': 10, 'ts': ts, 'pa': 1,
            'crec': 0, 'nw': 2, 'px': '0', 'isp': '', 'ai': self.said, 'oa': self.oa,
            'dpc': 0, 'dsc': 0, 'qpc': 0, 'apad': 0, 'pk': 'com.babycloud.hanju',
        }
        h = {'app': 'hj', 'ch': CH, 'said': self.said, 'vn': VER,
             'uk': aes_encrypt(self.uid, Czt, Rzt),
             'sign': aes_encrypt(json.dumps(payload, separators=(',', ':')), n[:16], n[16:32]),
             'User-Agent': UA, 'vc': VC, 'Accept-Encoding': 'gzip', 'Connection': 'Keep-Alive'}
        if extra:
            h.update(extra)
        return h

    def decode(self, resp):
        try:
            obj = resp.json()
        except Exception:
            try:
                obj = json.loads(resp.text)
            except Exception:
                return None
        data = obj.get('data') if isinstance(obj, dict) else None
        if isinstance(data, str) and len(data) > 20:
            ts = obj.get('ts') or ''
            seed = md5(self.uid + str(ts))
            key = md5(seed + D60)
            text = _last_json(aes_decrypt(data, key[:16], key[16:32]))
            try:
                return json.loads(text)
            except Exception:
                return None
        return obj

    def get(self, path, params=None):
        try:
            r = self.session.get(self.host + path, params=params or {},
                                 headers=self.headers(), timeout=15)
            return self.decode(r) or {}
        except Exception:
            return {}

    def post(self, path, body, extra=None):
        try:
            r = self.session.post(self.host + path, data=body,
                                  headers=self.headers(extra), timeout=15)
            return self.decode(r) or {}
        except Exception:
            return {}

    # ---- 业务辅助 ----
    def scid(self, pid):
        obj = self.get('/api/series2/episode/detail', {'pid': pid})
        sources = ((obj or {}).get('playItem') or {}).get('sources') or []
        return str(sources[0].get('scid') or '') if sources else ''

    def reward(self, pid):
        cached = self._rewards.get(pid)
        if cached and cached[0] > time.time():
            return cached[1]
        obj = self.get('/api/carp/reward/v2', {'scene': 'ad_series_play'})
        trace = str((obj or {}).get('traceId') or '')
        if not trace:
            return ''
        n = md5(self.uid)
        inner = json.dumps({'pid': pid, 'scene': 'ad_series_play', 'traceId': trace},
                           separators=(',', ':'))
        body = json.dumps({'data': aes_encrypt(inner, n[:16], n[16:32])}, separators=(',', ':'))
        extra = {'Content-Type': 'application/json', 'aps': md5(body + Dzt)}
        resp = self.post('/api/carp/reward/rp/v2', body, extra)
        token = ((resp or {}).get('rewardTokenInfo') or {}).get('token') or ''
        expire = int(((resp or {}).get('rewardTokenInfo') or {}).get('expireTime')
                     or ((resp or {}).get('rewardTokenInfo') or {}).get('expires') or 21600)
        if token:
            self._rewards[pid] = (time.time() + max(60, expire - 60), token)
        return token


def pic_of(item):
    image = item.get('image') if isinstance(item, dict) else None
    if isinstance(image, dict):
        return str(image.get('url') or image.get('thumb') or '')
    if isinstance(image, str):
        return image
    return str(item.get('poster') or item.get('thumb') or '') if isinstance(item, dict) else ''


def card_of(item):
    if not isinstance(item, dict):
        return None
    vid = str(item.get('sid') or '')
    name = str(item.get('name') or '')
    if not vid or not name:
        return None
    return {'vod_id': vid, 'vod_name': name, 'vod_pic': pic_of(item),
            'vod_remarks': str(item.get('conerMemo') or item.get('detailMemo')
                               or item.get('shorthand') or '')}


def cards(rows):
    out, seen = [], set()
    for row in rows if isinstance(rows, list) else []:
        c = card_of(row)
        if c and c['vod_id'] not in seen:
            seen.add(c['vod_id'])
            out.append(c)
    return out


class Spider(BaseSpider):
    def getName(self):
        return '韩剧韩小圈'

    def init(self, extend=''):
        self.client = HxqClient()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = HxqClient()
        return self.client

    def homeContent(self, filter=False):
        data = self._api().get('/api/series2/arrange/cate', {'stype': '1', 'page': '1'})
        classes, filters = [], {}
        for group in (data.get('groups') if isinstance(data, dict) else []) or []:
            tid = str(group.get('stype') or '')
            name = str(group.get('name') or '')
            if not tid or not name:
                continue
            classes.append({'type_id': tid, 'type_name': name})
            rows = []
            cates = [{'n': str(x.get('name')), 'v': str(x.get('value'))}
                     for x in (data.get('cates') or []) if x.get('name') and x.get('value') is not None]
            sorts = [{'n': str(x.get('name')), 'v': str(x.get('value'))}
                     for x in (data.get('sorts') or []) if x.get('name') and x.get('value') is not None]
            years = [{'n': str(x.get('name')), 'v': str(x.get('value'))}
                     for x in (data.get('years') or []) if x.get('name') and x.get('value') is not None]
            if cates:
                rows.append({'key': 'cid', 'name': '类型', 'value': [{'n': '全部', 'v': '-1'}] + cates})
            if sorts:
                rows.append({'key': 'sort', 'name': '排序', 'value': sorts})
            if years:
                rows.append({'key': 'year', 'name': '年份', 'value': [{'n': '全部', 'v': '-1'}] + years})
            filters[tid] = rows
        if not classes:
            classes = [{'type_id': '1', 'type_name': '韩剧'}, {'type_id': '2', 'type_name': '综艺'},
                       {'type_id': '3', 'type_name': '电影'}]
        rec = self._api().get('/api/index/recommend_v5', {'page': '1'})
        return {'class': classes, 'filters': filters, 'list': self._recommend(rec)}

    @staticmethod
    def _recommend(obj):
        out = []

        def walk(node):
            if isinstance(node, list):
                for x in node:
                    walk(x)
            elif isinstance(node, dict):
                if node.get('sid') and node.get('name'):
                    c = card_of(node)
                    if c:
                        out.append(c)
                else:
                    for v in node.values():
                        walk(v)
        walk(obj)
        return cards(out)

    def homeVideoContent(self):
        return {'list': self.homeContent().get('list') or []}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        ext = extend or {}
        params = {'stype': str(tid or '1'), 'page': str(page)}
        for key, field in (('cid', 'cid'), ('sort', 'sort'), ('year', 'year')):
            value = str(ext.get(key) or '').strip()
            if value:
                params[field] = value
        data = self._api().get('/api/series2/arrange/cate', params)
        rows = cards(data.get('seriesList') if isinstance(data, dict) else [])
        more = bool(data.get('more')) if isinstance(data, dict) else False
        pagecount = page + 1 if more or len(rows) >= 30 else page
        return {'page': page, 'pagecount': pagecount, 'limit': max(len(rows), 1),
                'total': 0, 'list': rows}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = str(key or '').strip()
        if not key:
            return {'page': page, 'pagecount': page, 'limit': 20, 'total': 0, 'list': []}
        data = self._api().get('/api/search/s4', {'srefer': 'search', 'type': '0',
                                                  'page': str(page), 'k': key})
        rows = cards(data.get('seriesList') if isinstance(data, dict) else [])
        more = bool(data.get('more')) if isinstance(data, dict) else False
        return {'page': page, 'pagecount': page + 1 if more else page,
                'limit': 20, 'total': 0, 'list': rows}

    def detailContent(self, ids):
        vid = str(ids[0] if isinstance(ids, (list, tuple)) else ids).strip()
        data = self._api().get('/api/series2/detail/normal', {'sid': vid})
        if not isinstance(data, dict):
            return {'list': []}
        series = data.get('series') or {}
        items = data.get('playItems') or []
        lines = []
        for q in (series.get('scopeQualities') or []):
            name = '%s%s' % (q.get('name') or '', q.get('resolution') or '')
            value = str(q.get('value') or '')
            vtype = str(q.get('vtype') if q.get('vtype') is not None else '0')
            if name and value:
                lines.append((name, value, vtype))
        if not lines:
            lines = QUALITY_FALLBACK
        first_pid = str(items[0].get('pid') or '') if items else ''
        first_scid = self._api().scid(first_pid) if first_pid else ''
        names, groups = [], []
        for line_name, quality, vtype in lines:
            eps = []
            for idx, item in enumerate(items):
                pid = str(item.get('pid') or '')
                serial = str(item.get('serialNo') or idx + 1)
                title = str(item.get('title') or '')
                label = ('【%s】%s' % (serial, title)) if title else ('第%s集' % serial)
                scid = first_scid if pid == first_pid else ''
                token = '|||'.join([vid, pid, scid, quality, vtype, b64url(label)])
                eps.append('%s$%s' % (label, token))
            if eps:
                names.append(line_name)
                groups.append('#'.join(eps))
        year = str(series.get('year')) if series.get('year') is not None else ''
        vod = {'vod_id': vid, 'vod_name': str(series.get('name') or ''),
               'vod_pic': pic_of(series), 'vod_remarks': _remark(series),
               'type_name': _category(series), 'year': year, 'vod_year': year,
               'vod_area': '韩国', 'vod_actor': str(series.get('crew') or ''),
               'vod_director': '', 'vod_content': clean(series.get('intro') or series.get('shorthand')),
               'vod_play_from': '$$$'.join(names), 'vod_play_url': '$$$'.join(groups)}
        return {'list': [vod]}

    def playerContent(self, flag, pid, vipFlags=None):
        parts = str(pid or '').split('|||')
        if len(parts) < 6 or not parts[0] or not parts[1]:
            raise ValueError('韩剧播放参数无效')
        vid, ep_pid, scid, quality, vtype = parts[0], parts[1], parts[2], parts[3], parts[4]
        if not scid:
            scid = self._api().scid(ep_pid)
        if not scid:
            raise ValueError('韩剧播放源获取失败')
        reward = self._api().reward(ep_pid)
        if not reward:
            raise ValueError('韩剧播放凭证获取失败')
        ts = int(time.time())
        sign = md5('&version=%s&uuid=%s&udid=%s&ttk=%s&t=%s&sq=%s&scid=%s&re=%s&pid=%s&dt=android&%s'
                   % (VER, self._api().device, md5(self._api().uid), reward, ts,
                      quality, scid, vtype, ep_pid, Izt))
        data = self._api().get('/api/series/rslvV4', {
            'version': VER, 'uuid': self._api().device, 't': str(ts), 'sq': quality,
            'scid': scid, 're': vtype, 'pid': ep_pid, 'dt': 'android',
            'ttk': reward, 'sign': sign})
        if not data or int(data.get('rescode', -1)) != 0:
            raise ValueError('韩剧播放地址获取失败')
        urls = []
        for item in data.get('datas') or []:
            url = _decrypt_url(self._api(), str(item.get('data') or ''))
            if url:
                urls.append(url)
        if not urls:
            raise ValueError('韩剧播放地址为空')
        return {'parse': 0, 'playUrl': '', 'url': _fix_host(urls[0]),
                'header': {'User-Agent': 'tdc.8260'}}

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass


def _remark(series):
    count = series.get('count')
    if not isinstance(count, (int, float)) or isinstance(count, bool) or count <= 0:
        return ''
    return '%d集全' % int(count) if series.get('isFinished') else '更新至%d集' % int(count)


def _category(series):
    try:
        value = int(series.get('category') or 0)
    except Exception:
        return ''
    return {1: '韩剧', 2: '综艺', 3: '电影'}.get(value, '')


def _decrypt_url(client, text):
    text = str(text or '').strip()
    if not text:
        return ''
    if text.startswith(('http://', 'https://', '{')):
        return text
    for iv in Ozt:
        out = aes_decrypt(text, Nzt, iv).strip()
        if out.startswith(('http://', 'https://', '{')):
            return _pick_url(out)
    seed = md5(md5(client.uid) + D60)
    out = aes_decrypt(text, seed[:16], seed[16:32]).strip()
    if out.startswith(('http://', 'https://', '{')):
        return _pick_url(out)
    try:
        raw = base64.b64decode(text).decode('utf-8', 'replace').strip()
        if raw.startswith(('http://', 'https://')):
            return raw
    except Exception:
        pass
    return ''


def _pick_url(text):
    text = str(text or '').strip()
    if not text.startswith('{'):
        return text
    try:
        obj = json.loads(_last_json(text))
    except Exception:
        return ''
    return str(obj.get('playUrl') or obj.get('url') or '')


def _fix_host(url):
    if '51touxiang.com' not in url:
        return url
    if 'voldn' in url or 'hwcpicc' in url or not url.startswith('http://'):
        parts = url.split('://', 1)
        if len(parts) == 2:
            slash = parts[1].find('/')
            if slash >= 0:
                return 'http://piccc.cdn.51touxiang.com' + parts[1][slash:]
    return url
