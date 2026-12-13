# -*- coding: utf-8 -*-
"""动漫共和国 · CCTVHost 单文件源（Python 3.8+，requests + pycryptodome）。

接口（实测 2026-12-13）：
  GET http://bkbfdm.cenmo.fun/pc/channel?top-level=true
  GET /pc/video/list?channel=&page=&limit=24&type=&area=&year=&sort=
  GET /pc/video/search?key=&page=&limit=
  GET /pc/video/detail?id=
  GET /pc/video/play?id=&play=&part=
请求头 authentication = AES-256-CBC(key/iv 固定) 加密 base64("0.1.0-<ts>-3-1.0.0-win32")；
响应体 "RSA密文.AES密文"：RSA 私钥解出 16 字节 AES key，再 AES-CBC 解密（IV = key 倒序）。
播放：/pc/video/play 返回带 Lua 规则的 new-xxx，按规则生成签名头取 API_ENDPOINT 得 playAddr。
"""
import base64
import hashlib
import json
import random
import re
import string
import time
import urllib.parse

import requests
from Crypto.Cipher import AES
from Crypto.PublicKey import RSA

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

BASE = 'http://bkbfdm.cenmo.fun'
AUTH_KEY = b'ziISjqkXPsGUMRNGyWigxDGtJbfTdcGv'
AUTH_IV = b'WonrnVkxeIxDcFbv'
RESPONSE_RSA = (
    'LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQpNSUlFb1FJQkFBS0NBUUVBdmJIZ1RDN0M1RGNwc2M3R1BEWnRENVo5cVFYb2hPYjVkRHZ5dDJBeGtGbk1ORlNzClRGcnZzdy81amtCUUVOb3hGbEhKTnVEL204c2l0TldUOGVDR0V0dE9xd0lqcWhUZkxMMDhhU2VRZUh3T3RqMWgKNHp0NE9hR3Breko1VlMyTVI0d0JiQWJzZDkraW1XR0J2aGQ0dG54a0VwU3ZNZEZtOEZ1MG9rV0xVc3MyODZHcwpwc1hQUTVUMHUrd3lFekw3Y2ZlOXFmRTJUbHNBalppQVZheVZpQ2o0bnVWRDBpVEVRWXVIT2lxK09mUDFiNElzCjUzcnZ5UkZBeU43Z3ZmdHhNOU9NYWlveHFkV0l5MWNHUU9iQnJGNnNKV2JZVytOUmt6enBlNHo1RkppeW5QK0wKck9RejM2dTVtRFN4NkxTcll3VXVvSlBSOWo4V2J3RXJ5cko1SFFJREFRQUJBb0lCQUJHeVlIeDYrRStXSGR1cQpzSys1WEI5U0tOTDE3Q1ZKN3dlNjkvL0hoNWd4NkcwUllTbVdhanBJU1QzT0hpb1VVUFFHR1VGM2FDRStxRFE2Cm9KeTJGNHYyemJZQ2N4VlE4U2taVm1Ody8zZGVDM2xRN0tyb1IyVUpBZXJya0lvenY1eUZJVFRVeUlhK1pFcnUKMzgyK0h0TFhjL2FQekhCWFdzVWRxUkppYm9jQXFPYUlSUDg5VHFQand0amhvbDBibGFBWnVCbG5KQVhUNHRWOAppditaeURabkJKRnpkUU5BNXk4NnBVakFVc3FoVnM5NUpVSENseXZTaGFBNHl5OUpJV3RWS3NzK1dMK1dBLzdSCm5ndTR3MmF5NW4wcXlUbHpoVjJoMlYxNGVjbjVDNjJvVVpNK1lseEQ5RDZvRmFidUN4clZVVUxaMzJ4WkM1RFQKTXNZd3dua0NnWUVBd3FRSGV3b1EwK0syM3BxY2gvV2xKaXFSZE5tUFdpMXk0WEkxSGNuTTZpQ2xBUlQ3YmlxTwpzR2pIcG1HS3NFNkI0N29lWEpleEVmVHVPWTA1OWFRRC95VGRoZktTZkRWd2pRUjVBQjlXeUlKeWNtOXl5TVUzCjcyOWRTbVhvVzZTbkVMZnNEVVB0c0xSVzZFOHJKOWx2OTVZQ1BPQ0QvcDVweHBoVzdxbXVSQk1DZ1lFQStYNnoKUUo5ZnZNWFlCckhVZ3VTY2lvS2grL215OGtlWmRia0VacVRMMUprS0ZOUXhGRzU2UWJ0ZzlRMm1oWXdrTmxxSQpDeVVBcmI1Sy94UXZIaTVOZ01jVjdQNEk3YnQxcW0yZFFVZmg2UEMyMVBkTmV5LzRaRnBXdnE4UXdkaXJvM1RjCmwweStWb0hvV1plUzNSYm0wMnN1MGtHUVJrL2JyZzNSc3JxSkZBOENnWUFTRjhWS1BxbEp5TzFPeS9oNCt2Q2IKRjZIbHhzTjRrbmozVS9KMERtb3A2VmJ0UHRJUWI0eE1BYkZ0V2V2V2I3WExRV1hKSGFDc0ZxUitYUTVpTXhqYwpBc1ZFeWtPcm9Cd1NQN1F2dXJvS2NYWEtCV29hRjVzWGVyYWxUOHZGbVF5ZWxUb3dFWHhxekppM2g0UnZjOXJnCm5PVWdXNDVwZ0xnOGFiVExBcUxjV1FLQmdRQzRpWWhZTWdtRC9Pb04rWlp2d2x3dTd2U1ZCVm5nYmlrSnMvR1gKWWlrSmRMREtPekNhSmlUelhYOFhnaU03QUM4QXJQR1hIS1ZsM1N4bmd5eGVyR3pTNVc1SVBwV29FVkcwM3lMRApXRUcySStWM20vdUpOREFMT2U2VFY3V1RTNG1ZZXlWMkcyTmxaT3pRNTVYUFJkTXhhVVBXYkh3a0pZa2RNa2Q2ClpSSmk3UUovUnRZZUZVYW5nU053Z09lUjZPMG0vQXNjRFRkVVZJZGlZeVhmSjg3OVR3QVpzK3Y4bXRxQU0wbjcKb1phVTVkSFhMRWVlSElZL2pDSWZNVlJ6WXJhUkdVVy9NS0xLQTNXUk9YNS9kczFKT2VBdktoS3ZPK0gzNTZ1YQorbFQzMDZhL0QxVGpjUXhlRXl1MkpVRkJpS0NKWWJvazkvK2FnaW8wSHZoa3BDQWtudz09Ci0tLS0tRU5EIFJTQSBQUklWQVRFIEtFWS0tLS0tCg=='
)
UA = 'axios/1.19.0'
LIMIT = 24
SORT_OPTIONS = [('default', '综合排序'), ('addtime', '最新上线'), ('hits', '热度最高'),
                ('gold', '最好评'), ('weight', '最多播放')]


def _aes(data, key, iv, encrypt=False):
    cipher = AES.new(key, AES.MODE_CBC, iv)
    if encrypt:
        pad = 16 - len(data) % 16
        return cipher.encrypt(data + bytes([pad]) * pad)
    raw = cipher.decrypt(data)
    if raw and 1 <= raw[-1] <= 16:
        raw = raw[:-raw[-1]]
    return raw


def _rand(n):
    return ''.join(random.choice(string.hexdigits.lower()) for _ in range(n))


def _md5(text):
    return hashlib.md5(str(text).encode('utf-8')).hexdigest()


class Client(object):
    def __init__(self):
        self.session = requests.Session()
        self._rsa = None

    def _rsa_key(self):
        if self._rsa is None:
            self._rsa = RSA.import_key(base64.b64decode(RESPONSE_RSA))
        return self._rsa

    def _decrypt_body(self, text):
        try:
            return json.loads(text)
        except ValueError:
            pass
        part1, part2 = text.strip().split('.')
        key = self._rsa_key()
        block = pow(int.from_bytes(base64.b64decode(part1), 'big'), key.d, key.n)
        raw = block.to_bytes((key.n.bit_length() + 7) // 8, 'big')
        if raw[0] != 0 or raw[1] != 2:
            raise ValueError('响应填充无效')
        end = raw.index(0, 2)
        aes_key = raw[end + 1:]
        plain = _aes(base64.b64decode(part2), aes_key, aes_key[::-1])
        return json.loads(plain.decode('utf-8'))

    def get(self, path, params=None):
        ts = str(int(time.time() * 1000))
        inner = base64.b64encode(('0.1.0-%s-3-1.0.0-win32' % ts).encode()).decode()
        auth = base64.b64encode(_aes(inner.encode(), AUTH_KEY, AUTH_IV, True)).decode()
        headers = {'Accept': 'application/json', 'Content-Type': 'application/json',
                   'x-version': '2024-09-24', 'appid': '4150439554430627', 'system': '3',
                   'requrl': BASE, 'ts': ts, 'authentication': auth, 'User-Agent': UA}
        r = self.session.get(BASE + path, params=params or {}, headers=headers, timeout=15)
        if r.status_code != 200:
            raise RuntimeError('动漫共和国接口 HTTP %s' % r.status_code)
        obj = self._decrypt_body(r.text.strip())
        if obj.get('code') != 20000:
            raise RuntimeError('动漫共和国接口 code %s：%s' % (obj.get('code'), obj.get('message')))
        return obj.get('data')

    def channels(self):
        data = self.get('/pc/channel', {'top-level': 'true'})
        return [x for x in (data or []) if isinstance(x, dict) and x.get('id') and x.get('name')]

    def play(self, vid, play, part):
        data = self.get('/pc/video/play', {'id': vid, 'play': play, 'part': part})
        return [x for x in (data if isinstance(data, list) else []) if isinstance(x, dict)]


def _cfg(parse, name):
    m = re.search(r'\b' + name + r'\s*=\s*\{([\s\S]*?)\}', parse)
    return m.group(1) if m else ''


def _str(block, name):
    m = re.search(r'\b' + name + r'\s*=\s*"([^"\r\n]*)"', block)
    return m.group(1) if m else ''


def _int(block, name, default=0):
    m = re.search(r'\b' + name + r'\s*=\s*(\d+)', block)
    return int(m.group(1)) if m else default


def _rewrite_rules(parse):
    block = _cfg(parse, 'URL_REWRITE_RULES')
    return [(m.group(1).replace('%', ''), m.group(2))
            for m in re.finditer(r'\{\s*"([^"\r\n]+)"\s*,\s*"([^"\r\n]+)"\s*\}', block)]


def _resolve(rule, source, session):
    consts = _cfg(rule, 'CONSTANTS')
    aes_key = _str(consts, 'MD5_AES_KEY').encode()
    aes_iv = _str(consts, 'MD5_AES_IV').encode()
    endpoint = _str(consts, 'API_ENDPOINT')
    auth_cfg = _cfg(rule, 'API_AUTH_CONFIG')
    header_cfg = _cfg(rule, 'API_HEADER_AUTH')
    if len(aes_key) != 16 or len(aes_iv) != 16 or not endpoint:
        raise ValueError('播放规则参数不完整')
    path = '/' + _str(auth_cfg, 'PATH').strip('/')
    auth_key = _str(auth_cfg, 'KEY')
    auth_expire = _int(auth_cfg, 'EXPIRE', 600)

    code = '%04d' % random.randint(0, 9999)
    scrambled = str(source).replace('new-', '', 1).lower()[::-1]
    guard = _md5('%s:%s:%s:%s' % (code, scrambled, aes_key.decode(), aes_iv.decode()))[:2]
    payload = '%s-%s%s%s' % (code, scrambled[:16], guard, scrambled[16:])
    md5_param = base64.b64encode(_aes(payload.encode(), aes_key, aes_iv, True)).decode()

    now = int(time.time())
    expire_at = now + auth_expire
    nonce = _rand(16)
    sign = 'sign=%d-%s-0-%s' % (expire_at, nonce, _md5('%s-%d-%s-0-%s' % (path, expire_at, nonce, auth_key)))

    def build(header_key, bind, expire):
        n = _rand(20)
        parts = [path, md5_param, sign]
        if expire:
            q = now + expire
            parts.append(str(q))
        parts += list(bind) + [n, header_key]
        digest = _md5('|'.join(parts))
        if expire:
            return 'v1:%d:%s:%s' % (q, n, digest)
        return 'v1:%s:%s' % (n, digest)

    headers = {}
    h1 = build(_str(header_cfg, 'KEY'), [], _int(header_cfg, 'EXPIRE', 600))
    h2 = build(_str(header_cfg, 'EXTRA_KEY'), [h1], 0)
    h3 = build(_str(header_cfg, 'CHECK_KEY'), [h1, h2], 0)
    headers['Accept'] = '*/*'
    headers[_str(header_cfg, 'HEADER')] = h1
    headers[_str(header_cfg, 'EXTRA_HEADER')] = h2
    headers[_str(header_cfg, 'PROBE_HEADER')] = _str(header_cfg, 'PROBE_KEY')
    headers[_str(header_cfg, 'CHECK_HEADER')] = h3

    url = endpoint + urllib.parse.quote(md5_param, safe='') + '&' + sign
    r = session.get(url, headers=headers, timeout=15)
    data = r.json() if r.text.strip().startswith('{') else {}
    if r.status_code != 200 or data.get('code') != 0:
        raise RuntimeError('解析接口未返回有效数据')

    def decrypt(value):
        try:
            raw = base64.b64decode(value)
            return _aes(raw, aes_iv, aes_key).decode('utf-8')
        except Exception:
            return value

    rules = _rewrite_rules(rule)
    out = []
    for item in (data.get('data') or {}).get('playAddr') or []:
        domain = decrypt(str(item.get('m3u8FileDomain') or ''))
        addr = decrypt(str(item.get('addr') or ''))
        play_url = domain + addr
        if not play_url.startswith(('http://', 'https://')):
            continue
        parsed = urllib.parse.urlsplit(play_url)
        for old, new in rules:
            if parsed.hostname == old:
                play_url = urllib.parse.urlunsplit((parsed.scheme, new + (':' + str(parsed.port) if parsed.port else ''),
                                                    parsed.path, parsed.query, parsed.fragment))
                break
        out.append({'url': play_url, 'name': ' '.join(x for x in (item.get('desc'), item.get('title')) if x)})
    if not out:
        raise ValueError('上游未返回可播放的媒体地址')
    return out


def parse_block(text):
    return text


def _token(obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()
    return 'dmghg:' + base64.urlsafe_b64encode(raw).decode().rstrip('=')


def _untoken(text):
    if not isinstance(text, str) or not text.startswith('dmghg:') or len(text) > 4096:
        raise ValueError('播放 ID 无效')
    raw = text[6:]
    obj = json.loads(base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4)).decode())
    if not str(obj.get('id', '')).isdigit() or not obj.get('play') or not obj.get('part'):
        raise ValueError('播放 ID 无效')
    return obj


def _card(item):
    if not isinstance(item, dict) or not item.get('id') or not item.get('name'):
        return None
    return {'vod_id': str(item['id']), 'vod_name': str(item['name']),
            'vod_pic': str(item.get('pic') or ''), 'vod_remarks': str(item.get('continu') or '')}


class Spider(BaseSpider):
    def getName(self):
        return '动漫共和国'

    def init(self, extend=''):
        self.client = Client()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = Client()
        return self.client

    def homeContent(self, filter=False):
        classes, filters = [], {}
        for ch in self._api().channels():
            cid = str(ch['id'])
            classes.append({'type_id': cid, 'type_name': str(ch.get('name') or cid)})
            rows = []
            for field, label, values in (('type', '类型', ch.get('types')),
                                         ('area', '地区', ch.get('areas')),
                                         ('year', '年份', ch.get('years'))):
                options = [{'n': '全部', 'v': ''}] + [{'n': str(v), 'v': str(v)} for v in (values or [])]
                if len(options) > 1:
                    rows.append({'key': field, 'name': label, 'value': options})
            rows.append({'key': 'sort', 'name': '排序',
                         'value': [{'n': n, 'v': v} for v, n in SORT_OPTIONS]})
            filters[cid] = rows
        return {'class': classes, 'filters': filters}

    def homeVideoContent(self):
        ch = self._api().channels()
        if not ch:
            return {'list': []}
        data = self._api().get('/pc/video/list', {'channel': ch[0]['id'], 'page': 1,
                                                  'limit': LIMIT, 'sort': 'default'})
        return {'list': [x for x in (_card(i) for i in (data.get('items') or [])) if x]}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        ext = extend or {}
        params = {'channel': tid, 'page': page, 'limit': LIMIT,
                  'type': ext.get('type', ''), 'area': ext.get('area', ''),
                  'year': ext.get('year', ''), 'sort': ext.get('sort') or 'default'}
        data = self._api().get('/pc/video/list', params)
        rows = [x for x in (_card(i) for i in (data.get('items') or [])) if x]
        total = int(data.get('total') or 0)
        return {'page': page, 'pagecount': max(1, (total + LIMIT - 1) // LIMIT),
                'limit': LIMIT, 'total': total, 'list': rows}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = str(key or '').strip()
        if not key:
            return {'page': page, 'pagecount': 1, 'limit': LIMIT, 'total': 0, 'list': []}
        data = self._api().get('/pc/video/search', {'key': key, 'page': page, 'limit': LIMIT})
        rows = [x for x in (_card(i) for i in (data.get('items') or [])) if x]
        total = int(data.get('total') or 0)
        return {'page': page, 'pagecount': max(1, (total + LIMIT - 1) // LIMIT),
                'limit': LIMIT, 'total': total, 'list': rows}

    def detailContent(self, ids):
        vid = str(ids[0] if isinstance(ids, (list, tuple)) else ids)
        if not vid.isdigit():
            raise ValueError('影片 ID 无效')
        info = self._api().get('/pc/video/detail', {'id': vid})
        card = _card(info)
        if not card:
            return {'list': []}
        names, groups = [], []
        for part in info.get('parts') or []:
            play_id = part.get('play')
            parts = [x for x in (part.get('part') or []) if isinstance(x, str) and x.strip()]
            if not play_id or not parts:
                continue
            names.append(str(part.get('play_zh') or play_id))
            groups.append('#'.join('%s$%s' % (p.strip(), _token({'id': vid, 'play': play_id, 'part': p.strip()}))
                                   for p in parts))
        card.update({'vod_year': str(info.get('year') or ''), 'vod_area': str(info.get('area') or ''),
                     'type_name': str(info.get('type') or ''), 'vod_actor': str(info.get('actor') or ''),
                     'vod_director': str(info.get('director') or ''),
                     'vod_content': str(info.get('content') or ''),
                     'vod_play_from': '$$$'.join(names), 'vod_play_url': '$$$'.join(groups)})
        return {'list': [card]}

    def playerContent(self, flag, pid, vipFlags=None):
        obj = _untoken(pid)
        items = self._api().play(obj['id'], obj['play'], obj['part'])
        urls = []
        last = None
        for item in items:
            try:
                if int(item.get('ps') or 0) == 0 and str(item.get('url') or '').startswith('http'):
                    urls.append({'url': item['url'], 'name': str(item.get('resolution') or '')})
                    continue
                for one in _resolve(str(item.get('parse') or ''), str(item.get('url') or ''), self._api().session):
                    urls.append(one)
            except Exception as exc:
                last = exc
        seen, unique = set(), []
        for item in urls:
            if item['url'] not in seen:
                seen.add(item['url'])
                unique.append(item)
        if not unique:
            raise last or ValueError('此剧集暂无可用线路')
        return {'parse': 0, 'playUrl': '', 'url': unique[0]['url'],
                'header': {'User-Agent': ''}}

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass
