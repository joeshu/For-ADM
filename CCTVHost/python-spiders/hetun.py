# -*- coding: utf-8 -*-
"""河豚影视 · CCTVHost 单文件源（Python 3.8+，requests + pycryptodome）。

协议（2026-12-14 复刻自参考包）：
  引导 https://az1-1456692500.cos.ap-guangzhou.myqcloud.com/az1.txt -> domain
  POST {host}/api/v5/find/app/zone  protobuf -> 动态公钥 dyn
  请求头 publicParams = {"paramsData": hex(AES-CBC(JSON(设备参数)))}
    sig  = RSA_PKCS1(ts+rand+ver, HT_PUB 或 dyn) base64
    sig2/3 = base64(AES-ECB(HT_IV, ts+rand))
  业务体 htSecure(params) = protobuf{1: s[:20], 2: s[20:], 3: rand20, 4: ts, 5: rand8}
    s = rand8 + base64(AES-ECB(HT_SAFE, "k=v&..."+ts))
  响应 protobuf: 2=msg, 3=业务子消息
"""
import base64
import json
import random
import re
import time
import uuid

import requests
from Crypto.Cipher import AES, PKCS1_v1_5
from Crypto.Util.Padding import pad
from Crypto.PublicKey import RSA

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

HT_APP = '河豚'
HT_UA = 'okhttp/3.12.1'
HT_PKG = 'com.djlxxl.xcydzkj'
HT_VER = '7.0.0.2'
HT_DKEY = b'ed5fdsgucxumegqa'
HT_BOOT = 'https://az1-1456692500.cos.ap-guangzhou.myqcloud.com/az1.txt'
HT_PUB = ('MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCr8SzZhjYy+rsya1K09t8d2K50pWFoBkgUqMpKOiW+3IEV'
          'Kd4eTdvg9RSOjQ82kypL6R9BnsmrS1V8s4PVDwjQbUtYhTPPC9Hz16qY7rpD6m0d2vr09/UpWQ5uOy9PR0Q'
          'TrsioveZ+DIe9jc3C+zBCu/kZSY/R8stwJoiitki3gwIDAQAB')
HT_SAFE = b'V04XQZNYRWN6T0JODZFIAG5CTZB3PT0='
HT_IV = b'OC1A06E197EF10CF3F6058CA7A803B5E'
PAGE_SIZE = 21
MEDIA_RE = re.compile(r'\.(?:mp4|m3u8|flv|mkv|avi|ts|mov|mpd|m4a|wmv)(?:\?.*)?$', re.I)

SORTS = ['最新', '最热', '评分']
TYPES = ['动作', '喜剧', '爱情', '科幻', '恐怖', '剧情', '战争', '犯罪', '悬疑', '动画',
         '纪录片', '伦理', '冒险', '奇幻']
AREAS = ['内地', '香港', '台湾', '美国', '韩国', '日本', '泰国', '印度', '法国', '英国', '德国', '其他']
YEARS = [str(y) for y in range(2026, 2009, -1)]


# ---------- protobuf ----------
def varint(value):
    value = max(0, int(value))
    out = bytearray()
    while True:
        part = value % 128
        value //= 128
        if value:
            out.append(part | 128)
        else:
            out.append(part)
            return bytes(out)


def p_int(field, value):
    return varint(field << 3) + varint(value)


def p_bytes(field, value):
    raw = value if isinstance(value, (bytes, bytearray)) else str(value).encode('utf-8')
    return varint(field << 3 | 2) + varint(len(raw)) + raw


def pb_parse(raw):
    out = {}
    pos = 0
    n = len(raw)
    while pos < n:
        key, pos = _read_varint(raw, pos)
        field, wire = key >> 3, key & 7
        if not field:
            break
        if wire == 0:
            value, pos = _read_varint(raw, pos)
        elif wire == 2:
            size, pos = _read_varint(raw, pos)
            if pos + size > n:
                break
            value = raw[pos:pos + size]
            pos += size
        elif wire == 1:
            value = raw[pos:pos + 8]
            pos += 8
        elif wire == 5:
            value = raw[pos:pos + 4]
            pos += 4
        else:
            break
        out.setdefault(field, []).append(value)
    return out


def _read_varint(raw, pos):
    value = 0
    shift = 0
    while pos < len(raw):
        b = raw[pos]
        pos += 1
        value |= (b & 127) << shift
        if not b & 128:
            return value, pos
        shift += 7
    raise ValueError('protobuf 截断')


def one(msg, field, default=None):
    values = msg.get(field) if isinstance(msg, dict) else None
    return values[0] if values else default


def pstr(msg, field, default=''):
    value = one(msg, field)
    if value is None:
        return default
    if isinstance(value, (bytes, bytearray)):
        return bytes(value).decode('utf-8', 'replace')
    return str(value)


def pint(msg, field, default=0):
    value = one(msg, field)
    return int(value) if isinstance(value, int) else default


# ---------- crypto ----------
def aes_ecb(key, data):
    return AES.new(key, AES.MODE_ECB).encrypt(pad(data, 16))


def aes_cbc(key, data):
    return AES.new(key, AES.MODE_CBC, key[:16]).encrypt(pad(data, 16))


def rand_text(n):
    raw = base64.b64encode(bytes(random.getrandbits(8) for _ in range(n))).decode()
    raw = re.sub(r'[^A-Za-z0-9]', '', raw)
    return (raw + 'A' * 32)[:n - 1] + '='


def rsa_encrypt(text, key_b64):
    pem = '-----BEGIN PUBLIC KEY-----\n' + '\n'.join(
        re.findall(r'.{1,64}', key_b64)) + '\n-----END PUBLIC KEY-----\n'
    return base64.b64encode(PKCS1_v1_5.new(RSA.import_key(pem)).encrypt(text.encode())).decode()


def clean_html(text):
    text = str(text or '')
    text = re.sub(r'<(script|style)[^>]*>[\s\S]*?</\1>', '', text, flags=re.I)
    text = re.sub(r'<br\s*/?>|</p>|</div>', '\n', text, flags=re.I)
    text = re.sub(r'<[^>]+>', '', text)
    for old, new in (('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>'),
                     ('&quot;', '"'), ('&#39;', "'")):
        text = text.replace(old, new)
    return re.sub(r'[ \t]+', ' ', text).strip()


def b64url(text):
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip('=')


def b64url_decode(text):
    raw = str(text).replace('-', '+').replace('_', '/')
    return base64.b64decode(raw + '=' * (-len(raw) % 4)).decode('utf-8', 'replace')


class HetunClient(object):
    def __init__(self):
        self.session = requests.Session()
        self.host = ''
        self.dyn = ''
        self._zone_at = 0

    # ---- 引导 ----
    def ensure(self):
        if self.host:
            return True
        try:
            r = self.session.get(HT_BOOT, headers={'User-Agent': HT_UA}, timeout=10)
            data = r.json()
            host = str(data.get('domain') or '').strip().rstrip('/')
            if not host:
                return False
            self.host = host
        except Exception:
            return False
        try:
            ts = int(time.time() * 1000)
            rnd = rand_text(16)
            body = (p_int(1, ts) + p_bytes(2, rsa_encrypt(str(ts) + rnd, HT_PUB)) +
                    p_bytes(3, rand_text(16)) + p_bytes(4, rnd) + p_bytes(5, rand_text(16)))
            r = self.session.post(self.host + '/api/v5/find/app/zone', data=body,
                                  headers=self.headers(True, True), timeout=18)
            zone = pb_parse(r.content)
            sub = pb_parse(one(zone, 3, b'') or b'')
            self.dyn = ''.join(pstr(sub, f) for f in (2, 3, 4, 5))
        except Exception:
            self.dyn = ''
        return True

    # ---- 请求头 ----
    def headers(self, proto=False, bootstrap=False):
        ts = int(time.time() * 1000)
        rnd = rand_text(16)
        uid = uuid.uuid4().hex.upper()
        fields = [
            ('country', 'CN'), ('vName', HT_VER), ('cpuId', 'MT6893Z%2FCZA'), ('young', 0),
            ('facturer', 'Xiaomi'), ('pkg', HT_PKG), ('uuid', uid), ('resolution', '1080x2272'),
            ('mac', '02%3A00%3A00%3A00%3A00%3A00'), ('abid', '397'), ('model', 'M2012K11AC'),
            ('plat', 'android'), ('udid', uid), ('dpi', '440'), ('net', '1'), ('lang', 'zh'),
            ('brand', 'Xiaomi'), ('density', '2.75'), ('appName', HT_APP), ('cpu', 'arm64-v8a'),
            ('chid', '10000'), ('carrier', '%E8%81%94%E9%80%9A'), ('_vOsCode', 30), ('vOs', '11'),
            ('v', 1), ('tenantId', ''), ('vApp', HT_VER.replace('.', '')), ('device', 0),
            ('androidID', uid.lower()[:16]),
        ]
        params = dict(fields)
        key = HT_PUB if bootstrap or not self.dyn else self.dyn
        params['sig'] = rsa_encrypt(str(ts) + rnd + HT_VER.replace('.', ''), key)
        params['random_str'] = rnd
        params['timestamp'] = ts
        ecb = base64.b64encode(aes_ecb(HT_IV, (str(ts) + rnd).encode())).decode()
        params['sig2'] = ecb[:8]
        params['sig3'] = ecb[8:]
        payload = json.dumps(params, ensure_ascii=False, separators=(',', ':'))
        cbc = aes_cbc(HT_DKEY, payload.encode()).hex()
        return {'User-Agent': HT_UA,
                'Accept': 'application/x-protobuf' if proto else 'application/json',
                'Content-Type': 'application/x-protobuf' if proto else 'application/json; charset=utf-8',
                'publicParams': '{"paramsData":"' + cbc + '"}'}

    def _headers(self, proto=False, bootstrap=False):
        return self.headers(proto, bootstrap)

    # ---- 业务 ----
    def secure(self, params):
        ts = int(time.time() * 1000)
        n8 = rand_text(8)
        r20 = rand_text(20)
        merged = '&'.join('%s=%s' % (k, v) for k, v in params.items() if v is not None and str(v) != '')
        inner = base64.b64encode(aes_ecb(HT_SAFE, (merged + str(ts)).encode())).decode()
        s = n8 + inner
        return (p_bytes(1, s[:20].encode()) + p_bytes(2, s[20:].encode()) + p_bytes(3, r20.encode()) +
                p_int(4, ts) + p_bytes(5, n8.encode()))

    def api(self, path, params, retry=True):
        if not self.ensure():
            return {}
        try:
            body = self._secure_safe(params)
            r = self.session.post(self.host + path, data=body, headers=self._headers(True), timeout=18)
            obj = pb_parse(r.content)
            msg = pstr(obj, 2)
            sub = pb_parse(one(obj, 3, b'') or b'')
            if sub:
                return sub
            if retry and any(x in msg for x in ('RSA', '签名', '过期')):
                self.host = ''
                self.dyn = ''
                return self.api(path, params, False)
            return {}
        except Exception:
            return {}

    def _secure_safe(self, params):
        try:
            return self.secure(params)
        except Exception:
            return b''

    def json_api(self, path):
        if not self.ensure():
            return {}
        try:
            r = self.session.get(self.host + path, headers=self._headers(False), timeout=18)
            return r.json() or {}
        except Exception:
            return {}

    # ---- 解析 ----
    @staticmethod
    def cards(sub):
        out, seen = [], set()
        for raw in (sub.get(1) or []) if isinstance(sub, dict) else []:
            try:
                msg = pb_parse(raw)
            except Exception:
                continue
            vid = pstr(msg, 3)
            name = pstr(msg, 5)
            if not vid or not name or vid in seen:
                continue
            seen.add(vid)
            types = pstr(msg, 15).split(',')
            out.append({'vod_id': vid, 'vod_name': name, 'vod_pic': cover(msg),
                        'vod_remarks': pstr(msg, 13), 'vod_year': pstr(msg, 14) or pstr(msg, 11),
                        'vod_area': pstr(msg, 1), 'type_name': types[-1] if types else ''})
        return out


def cover(msg):
    raw = one(msg, 2)
    values = []
    if isinstance(raw, (bytes, bytearray)):
        inner = pb_parse(raw)
        values = [pstr(inner, f) for f in (2, 1)]
    values.append(pstr(msg, 2))
    for value in values:
        if value.startswith('http') and '$' not in value and len(value) < 300:
            return value
    return ''


def _filter(key, name, values):
    return {'key': key, 'name': name,
            'value': [{'n': '全部', 'v': ''}] + [{'n': v, 'v': v} for v in values]}


class Spider(BaseSpider):
    def getName(self):
        return '河豚影视'

    def init(self, extend=''):
        self.client = HetunClient()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = HetunClient()
        return self.client

    def homeContent(self, filter=False):
        classes = []
        data = self._api().json_api('/api/v3/drama/getCategory?orderBy=type_id')
        for item in (data.get('data') if isinstance(data, dict) else []) or []:
            if not isinstance(item, dict) or not item.get('id') or item.get('name') == '公告':
                continue
            classes.append({'type_id': str(item['id']), 'type_name': str(item['name'])})
        if not classes:
            classes = [{'type_id': str(i), 'type_name': n} for i, n in
                       ((21, '电影'), (22, '剧集'), (25, '动漫'), (26, '综艺'),
                        (27, '短剧'), (28, '漫剧'), (29, '直播'), (30, '纪录片'))]
        filters = {c['type_id']: [_filter('排序', '排序', SORTS), _filter('类型', '类型', TYPES),
                                  _filter('地区', '地区', AREAS), _filter('年份', '年份', YEARS)]
                   for c in classes}
        return {'class': classes, 'filters': filters}

    def homeVideoContent(self):
        sub = self._api().api('/api/proto/v5/drama/category', {
            'pagesize': str(PAGE_SIZE), 'typeId1': '21', 'page': '1', 'vodOrderBy': '最热',
            'vodArea': '', 'vodLang': '', 'vodClass': '', 'vodYear': ''})
        return {'list': HetunClient.cards(sub)}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        ext = extend or {}
        sub = self._api().api('/api/proto/v5/drama/category', {
            'pagesize': str(PAGE_SIZE), 'typeId1': str(tid), 'page': str(page),
            'vodOrderBy': str(ext.get('排序') or '最新'), 'vodArea': str(ext.get('地区') or ''),
            'vodLang': str(ext.get('语言') or ''), 'vodClass': str(ext.get('类型') or ''),
            'vodYear': str(ext.get('年份') or '')})
        rows = HetunClient.cards(sub)
        pagecount = page + 1 if len(rows) >= PAGE_SIZE else page
        return {'page': page, 'pagecount': pagecount, 'limit': PAGE_SIZE,
                'total': len(rows) * pagecount if rows else 0, 'list': rows}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = str(key or '').strip()
        if not key:
            return {'page': page, 'pagecount': page, 'limit': PAGE_SIZE, 'total': 0, 'list': []}
        sub = self._api().api('/api/proto/v5/drama/search', {
            'searchKeys': key, 'page': str(page), 'pagesize': str(PAGE_SIZE)})
        rows = HetunClient.cards(sub)
        return {'page': page, 'pagecount': page + 1 if len(rows) >= PAGE_SIZE else page,
                'limit': PAGE_SIZE, 'total': len(rows), 'list': rows}

    def detailContent(self, ids):
        vid = str(ids[0] if isinstance(ids, (list, tuple)) else ids).strip()
        if not vid:
            return {'list': []}
        sub = self._api().api('/api/proto/v5/drama/getDetail', {'id': vid})
        if not sub:
            return {'list': []}
        lines, order = {}, []
        for raw in (sub.get(29) or []):
            try:
                ep = pb_parse(raw)
            except Exception:
                continue
            url = pstr(ep, 4)
            if not url:
                continue
            label = re.sub(r'[$#]', ' ', pstr(ep, 3) or pstr(ep, 2) or '第1集').strip()
            play_from = re.sub(r'[$#]', ' ', pstr(ep, 9)).strip()
            quality = re.sub(r'[$#]', ' ', pstr(ep, 10) or play_from or '未知').strip()
            line = quality if quality == play_from else ('%s (%s)' % (quality, play_from) if play_from else quality)
            token = url if MEDIA_RE.search(url) else b64url('%s\n%s' % (play_from, url))
            if line not in lines:
                lines[line] = []
                order.append(line)
            lines[line].append('%s$%s' % (label, token))
        if not order:
            return {'list': [{'vod_id': vid, 'vod_name': pstr(sub, 9), 'vod_pic': cover(sub),
                              'vod_actor': pstr(sub, 25), 'vod_director': pstr(sub, 12),
                              'vod_area': pstr(sub, 1), 'vod_year': pstr(sub, 18),
                              'vod_remarks': pstr(sub, 26), 'vod_content': clean_html(one(sub, 6, b'')),
                              'vod_play_from': '', 'vod_play_url': ''}]}
        return {'list': [{'vod_id': vid, 'vod_name': pstr(sub, 9), 'vod_pic': cover(sub),
                          'vod_actor': pstr(sub, 25), 'vod_director': pstr(sub, 12),
                          'vod_area': pstr(sub, 1), 'vod_year': pstr(sub, 18),
                          'vod_remarks': pstr(sub, 26), 'vod_content': clean_html(one(sub, 6, b'')),
                          'vod_play_from': '$$$'.join(order),
                          'vod_play_url': '$$$'.join('#'.join(lines[k]) for k in order)}]}

    def playerContent(self, flag, pid, vipFlags=None):
        token = str(pid or '').strip()
        if not token:
            raise ValueError('播放地址为空')
        if MEDIA_RE.search(token):
            return {'parse': 0, 'playUrl': '', 'url': token, 'header': {'User-Agent': HT_UA}}
        try:
            text = b64url_decode(token)
        except Exception:
            raise ValueError('播放令牌无效')
        if '\n' not in text:
            raise ValueError('播放令牌无效')
        play_from, play_url = text.split('\n', 1)
        sub = self._api().api('/api/proto/v5/videoUsableUrl',
                              {'vodPlayFrom': play_from, 'playUrl': play_url})
        url = pstr(sub, 1)
        if not url:
            raise ValueError('未获取到播放地址')
        headers = {'User-Agent': HT_UA}
        for raw in (sub.get(6) or []):
            try:
                msg = pb_parse(raw)
            except Exception:
                continue
            name = pstr(msg, 1)
            value = pstr(msg, 2)
            if name and name.lower() not in ('user-agent', 'host', 'content-length', 'accept-encoding'):
                headers[name] = value
        return {'parse': 0, 'playUrl': '', 'url': url, 'header': headers}

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass
