# -*- coding: utf-8 -*-
"""米诺 4K · CCTVHost 单文件源（Python 3.8+，requests + pycryptodome）。

协议（参考包 MnSite 复刻，2026-12-14）：
  ECDH P-256 握手 /api/v1/security/init -> session_id + server_pub
  HKDF-SHA256 派生 sk（签名）与 bk（响应体 AES-256-GCM）
  请求头 X-Sign = HMAC-SHA256(sk, "METHOD\\npath\\nquery\\nbodySha256\\nts\\nnonce\\ndev\\nsid\\nver")
  响应 data.enc=1 时 payload = base64url(nonce12 + 密文 + tag16)，用 bk 解 GCM
播放：detail 里 token -> /api/v1/vod/ticket -> base64url JSON {url, parse_api} -> 解析接口直链
"""
import base64
import hashlib
import hmac
import json
import random
import re
import time

import requests
from Crypto.Cipher import AES

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

HOST = 'http://43.248.128.122:578'
UA = 'okhttp/4.12.0'
APP_VERSION = '1.0.13'
VERSION_CODE = '13'
DEVICE_RISK = '5'
VERIFY_SIGN = '9D3F7BAD0E160DD63437A1D3267AE87C426700E376D505809E1055BBA42C15E9'
INFO_SIGN = b'bwv/apisec/ecdh-signkey/v1'
INFO_BODY = b'bwv/apisec/ecdh-bodykey/v1'
CLASSES = [(1, '电影'), (2, '连续剧'), (3, '综艺'), (4, '动漫'),
           (20, '短剧'), (21, '少儿'), (22, '漫剧'), (23, '纪录片')]
SORTS = [('', '默认'), ('hits', '最热'), ('score', '评分')]
AREAS = ['', '内地', '中国香港', '中国台湾', '美国', '韩国', '日本', '英国', '法国', '泰国', '印度']
LANGS = ['', '国语', '英语', '日语', '韩语', '粤语']
PAGE_SIZE = 20

# ---- P-256 ----
P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
A = (P - 3) % P
B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296
GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5
N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551


def _inv(v):
    return pow(v, P - 2, P)


def _add(p1, p2):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    x1, y1 = p1
    x2, y2 = p2
    if x1 == x2 and (y1 + y2) % P == 0:
        return None
    if p1 == p2:
        lam = (3 * x1 * x1 + A) * _inv(2 * y1) % P
    else:
        lam = (y2 - y1) * _inv(x2 - x1) % P
    x3 = (lam * lam - x1 - x2) % P
    return x3, (lam * (x1 - x3) - y1) % P


def _mul(k, point):
    out = None
    addend = point
    while k:
        if k & 1:
            out = _add(out, addend)
        addend = _add(addend, addend)
        k >>= 1
    return out


def p256_pub(d):
    x, y = _mul(d, (GX, GY))
    return b'\x04' + x.to_bytes(32, 'big') + y.to_bytes(32, 'big')


def p256_shared(d, pub):
    if len(pub) != 65 or pub[0] != 4:
        raise ValueError('公钥格式无效')
    x = int.from_bytes(pub[1:33], 'big')
    y = int.from_bytes(pub[33:], 'big')
    sx, _ = _mul(d, (x, y))
    return sx.to_bytes(32, 'big')


def hkdf(ikm, salt, info, length=32):
    prk = hmac.new(salt, ikm, hashlib.sha256).digest()
    out, block, index = b'', b'', 1
    while len(out) < length:
        block = hmac.new(prk, block + info + bytes([index]), hashlib.sha256).digest()
        out += block
        index += 1
    return out[:length]


def rand_hex(n):
    return ''.join(random.choice('0123456789abcdef') for _ in range(n))


def pct(text):
    out = ''
    for b in str(text).encode('utf-8'):
        c = chr(b)
        if c.isalnum() or c in '-_.~':
            out += c
        else:
            out += '%%%02X' % b
    return out


def md5(text):
    return hashlib.md5(str(text).encode()).hexdigest()


def b64u(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip('=')


def b64u_dec(text):
    raw = str(text).replace('-', '+').replace('_', '/')
    return base64.b64decode(raw + '=' * (-len(raw) % 4))


class MinoClient(object):
    def __init__(self):
        self.session = requests.Session()
        self.host = HOST
        self.dev = rand_hex(32)
        self.sid = ''
        self.sk = None
        self.bk = None
        self.exp = 0
        self._priv = None
        self._details = {}

    # ---- 握手 ----
    def handshake(self):
        d = int.from_bytes(bytes(random.getrandbits(8) for _ in range(32)), 'big') % N
        if d == 0:
            d = 1
        self._priv = d
        payload = {
            'platform': 'android', 'version': APP_VERSION, 'device_id': self.dev,
            'client_pub': base64.b64encode(p256_pub(d)).decode(),
            'device_brand': 'Xiaomi', 'device_manufacturer': 'Xiaomi',
            'device_model': 'MI 8', 'sig_src': 'java', 'so_version': 13,
        }
        try:
            r = self.session.post(self.host + '/api/v1/security/init',
                                  data=json.dumps(payload, separators=(',', ':')),
                                  headers={'Content-Type': 'application/json', 'User-Agent': UA},
                                  timeout=12)
            data = (r.json() or {}).get('data') or {}
            sid = str(data.get('session_id') or '').strip()
            pub = base64.b64decode(str(data.get('server_pub') or ''))
            if not sid or len(pub) != 65:
                return False
            shared = p256_shared(d, pub)
            self.sid = sid
            self.sk = hkdf(shared, sid.encode(), INFO_SIGN, 32)
            self.bk = hkdf(shared, sid.encode(), INFO_BODY, 32)
            ttl = int(data.get('expires_in') or 600)
            self.exp = time.time() + max(60, ttl - 60)
            return True
        except Exception:
            return False

    def ensure(self):
        if self.sid and self.sk and self.bk and time.time() < self.exp:
            return True
        return self.handshake()

    # ---- 请求 ----
    def api(self, path, query='', method='GET', body=None):
        for attempt in range(2):
            if not self.ensure():
                return {}
            raw = body.encode() if isinstance(body, str) and body else b''
            ts = str(int(time.time()))
            nonce = rand_hex(32)
            body_sha = hashlib.sha256(raw).hexdigest()
            pairs = [x for x in str(query).split('&') if x]
            pairs.sort(key=lambda x: x.split('=')[0])
            canonical = '&'.join(pairs)
            signing = '\n'.join([method.upper(), path, canonical, body_sha, ts, nonce,
                                 self.dev, self.sid, APP_VERSION])
            sign = hmac.new(self.sk, signing.encode(), hashlib.sha256).hexdigest()
            headers = {'User-Agent': UA, 'X-Session-Id': self.sid, 'X-Device-Id': self.dev,
                       'X-Version-Code': VERSION_CODE, 'X-Device-Risk': DEVICE_RISK,
                       'app-os': 'android', 'app-api-verify-sign': VERIFY_SIGN,
                       'X-App-Version': APP_VERSION, 'X-Timestamp': ts, 'X-Nonce': nonce,
                       'X-Sign': sign, 'X-Body-Sha256': body_sha}
            if raw:
                headers['Content-Type'] = 'application/json; charset=utf-8'
            url = self.host + path + (('?' + canonical) if canonical else '')
            try:
                if method.upper() == 'POST':
                    r = self.session.post(url, data=raw, headers=headers, timeout=15)
                else:
                    r = self.session.get(url, headers=headers, timeout=15)
                obj = r.json() or {}
            except Exception:
                return {}
            code = int(obj.get('code', -1))
            if code in (4600, 4601, 401) and attempt == 0:
                self.exp = 0
                continue
            if code == 4805 and attempt == 0:
                self.dev = rand_hex(32)
                self.exp = 0
                continue
            data = obj.get('data')
            if isinstance(data, dict) and int(data.get('enc') or 0) == 1 and data.get('payload') and self.bk:
                obj['data'] = self._decrypt(data['payload'])
            return obj
        return {}

    def _decrypt(self, payload):
        try:
            raw = b64u_dec(payload)
            if len(raw) <= 28:
                return None
            nonce, ct, tag = raw[:12], raw[12:-16], raw[-16:]
            cipher = AES.new(self.bk, AES.MODE_GCM, nonce=nonce)
            plain = cipher.decrypt_and_verify(ct, tag)
            return json.loads(plain.decode('utf-8'))
        except Exception:
            return None

    # ---- 业务 ----
    def videos(self, query):
        obj = self.api('/api/v1/category/videos', query)
        data = obj.get('data') or {}
        return data.get('videos') or [], data.get('pagination') or {}

    def search(self, key, page):
        obj = self.api('/api/v1/search', 'page=%d&wd=%s' % (page, pct(key)))
        return obj.get('data') or {}

    def detail(self, vid):
        vid = str(vid)
        if vid not in self._details:
            obj = self.api('/api/v1/video/detail', 'id=' + pct(vid))
            self._details[vid] = (obj.get('data') or {}).get('vod_info') or {}
        return self._details[vid]

    def ticket(self, token):
        obj = self.api('/api/v1/vod/ticket', '', 'POST',
                       json.dumps({'token': token}, separators=(',', ':')))
        if str(obj.get('code')) != '1':
            return ''
        return str((obj.get('data') or {}).get('ticket') or '')

    def resolve(self, ticket):
        try:
            part = str(ticket).split('.')[0]
            inner = json.loads(b64u_dec(part).decode('utf-8'))
            node = inner.get('data') or {}
            url = str(node.get('url') or '')
            api = str(node.get('parse_api') or '').replace('\u00026', '&').replace('\u0002', '')
        except Exception:
            return ''
        if not url:
            return ''
        if not api:
            return url
        if api.startswith('/'):
            api = self.host + api
        targets = []
        if '{md5}' in api:
            targets.append(api.replace('{md5}', md5(url)))
            targets.append(api.replace('{md5}', pct(url)))
        else:
            targets.append(api + pct(url))
        for target in targets[:2]:
            try:
                r = self.session.get(target, headers={'User-Agent': UA}, timeout=20)
                text = (r.text or '').strip()
                if not text:
                    continue
                if text.startswith('{'):
                    try:
                        obj = json.loads(text)
                        found = obj.get('url')
                        if not found and isinstance(obj.get('data'), dict):
                            found = obj['data'].get('url')
                        if isinstance(found, dict):
                            found = found.get('url')
                        found = str(found or '').strip()
                        if found.startswith('http'):
                            return found
                    except ValueError:
                        pass
                elif text.startswith('http'):
                    return text.split('\n')[0].strip()
            except Exception:
                continue
        return url


def card(item):
    if not isinstance(item, dict):
        return None
    vid = str(item.get('vod_id') or '')
    name = str(item.get('vod_name') or '')
    if not vid or not name:
        return None
    remark = str(item.get('vod_remarks') or '')
    if not remark:
        remark = '·'.join(x for x in (str(item.get('vod_year') or ''), str(item.get('vod_area') or '')) if x)
    if not remark and item.get('vod_score'):
        remark = '评分' + str(item.get('vod_score'))
    return {'vod_id': vid, 'vod_name': name, 'vod_pic': str(item.get('vod_pic') or ''),
            'vod_remarks': remark}


def cards(rows):
    out, seen = [], set()
    for item in rows if isinstance(rows, list) else []:
        c = card(item)
        if c and c['vod_id'] not in seen:
            seen.add(c['vod_id'])
            out.append(c)
    return out


class Spider(BaseSpider):
    def getName(self):
        return '米诺4K'

    def init(self, extend=''):
        self.client = MinoClient()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = MinoClient()
        return self.client

    @staticmethod
    def _alive_sources(info):
        out = []
        for s in (info or {}).get('vod_url_with_player') or []:
            if isinstance(s, dict) and s.get('url') and str(s.get('code') or '') != 'bfzym3u8':
                out.append(s)
        return out

    def _prioritize(self, rows, limit=10):
        playable = []
        for item in rows[:limit]:
            try:
                if self._alive_sources(self._api().detail(item['vod_id'])):
                    playable.append(item)
            except Exception:
                continue
        if not playable:
            return rows
        ids = {x['vod_id'] for x in playable}
        return playable + [x for x in rows if x['vod_id'] not in ids]

    def homeContent(self, filter=False):
        classes = [{'type_id': str(i), 'type_name': n} for i, n in CLASSES]
        filters = {}
        years = [{'n': '全部', 'v': ''}] + [{'n': str(y), 'v': str(y)} for y in range(2026, 2009, -1)]
        for tid, _ in CLASSES:
            filters[str(tid)] = [
                {'key': 'sort', 'name': '排序', 'value': [{'n': n, 'v': v} for v, n in SORTS]},
                {'key': 'area', 'name': '地区', 'value': [{'n': x or '全部', 'v': x} for x in AREAS]},
                {'key': 'year', 'name': '年份', 'value': years},
                {'key': 'lang', 'name': '语言', 'value': [{'n': x or '全部', 'v': x} for x in LANGS]},
            ]
        rows = []
        for tid in ('2', '1', '3'):
            try:
                videos, _ = self._api().videos('page=1&page_size=%d&type_id=%s' % (PAGE_SIZE, tid))
                rows = self._prioritize(cards(videos), 8)
                if rows:
                    break
            except Exception:
                continue
        return {'class': classes, 'filters': filters, 'list': rows}

    def homeVideoContent(self):
        return {'list': self.homeContent().get('list') or []}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        ext = extend or {}
        query = 'type_id=%s&page=%d&page_size=%d' % (pct(tid), page, PAGE_SIZE)
        for key in ('sort', 'area', 'year', 'lang', 'class'):
            value = str(ext.get(key) or '').strip()
            if value and value != '全部':
                query += '&%s=%s' % (key, pct(value))
        videos, pagination = self._api().videos(query)
        total = int(pagination.get('total') or 0)
        pages = int(pagination.get('total_pages') or 0)
        if pages <= 0:
            pages = page + 1 if videos else page
        return {'page': page, 'pagecount': pages, 'limit': PAGE_SIZE,
                'total': total, 'list': self._prioritize(cards(videos), 8)}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = str(key or '').strip()
        if not key:
            return {'page': page, 'pagecount': page, 'limit': PAGE_SIZE, 'total': 0, 'list': []}
        data = self._api().search(key, page)
        rows = cards(data.get('hits'))
        pages = int(data.get('total_pages') or 0)
        return {'page': page, 'pagecount': pages or page, 'limit': PAGE_SIZE,
                'total': int(data.get('total') or 0), 'list': rows}

    def detailContent(self, ids):
        vid = str(ids[0] if isinstance(ids, (list, tuple)) else ids).strip()
        info = self._api().detail(vid)
        if not info:
            return {'list': [{'vod_id': vid}]}
        sources = self._alive_sources(info) or (info.get('vod_url_with_player') or [])
        names, groups = [], []
        for source in sources:
            if not isinstance(source, dict):
                continue
            code = str(source.get('code') or '')
            name = str(source.get('name') or code)
            url = str(source.get('url') or '')
            if not url:
                continue
            eps, seen = [], set()
            for part in url.split('#'):
                part = part.strip()
                if '$' not in part:
                    continue
                label, token = part.split('$', 1)
                label, token = label.strip(), token.strip()
                if not label or not token or token in seen:
                    continue
                seen.add(token)
                eps.append('%s$%s|%s' % (label.replace('$', ' '), code, token))
            if eps:
                names.append(name.replace('$', ' ').replace('#', ' '))
                groups.append('#'.join(eps))
        year = str(info.get('vod_year') or '')
        year = year[:4] if len(year) > 4 else year
        remark = str(info.get('vod_remarks') or '')
        if not remark and info.get('vod_score'):
            remark = '评分' + str(info.get('vod_score'))
        vod = {'vod_id': str(info.get('vod_id') or vid), 'vod_name': str(info.get('vod_name') or ''),
               'vod_pic': str(info.get('vod_pic') or ''),
               'type_name': str(info.get('vod_class') or info.get('type_name') or ''),
               'vod_year': year, 'vod_area': str(info.get('vod_area') or ''),
               'vod_director': str(info.get('vod_director') or ''),
               'vod_actor': str(info.get('vod_actor') or ''), 'vod_remarks': remark,
               'vod_content': str(info.get('vod_content') or info.get('vod_blurb') or ''),
               'vod_play_from': '$$$'.join(names), 'vod_play_url': '$$$'.join(groups)}
        return {'list': [vod]}

    def playerContent(self, flag, pid, vipFlags=None):
        text = str(pid or '').strip()
        if not text:
            raise ValueError('播放地址为空')
        token = text.split('|', 1)[1] if '|' in text else text
        ticket = self._api().ticket(token)
        if ticket:
            url = self._api().resolve(ticket)
            if url.startswith('http'):
                return {'parse': 0, 'playUrl': '', 'url': url, 'header': {'User-Agent': UA}}
        if text.startswith('http'):
            return {'parse': 0, 'playUrl': '', 'url': text, 'header': {'User-Agent': UA}}
        return {'parse': 1, 'playUrl': '', 'url': token, 'header': {'User-Agent': UA}}

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass
