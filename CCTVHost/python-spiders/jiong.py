# -*- coding: utf-8 -*-
"""囧次元 · CCTVHost 单文件源（Python 3.8+，requests + pycryptodome）。

配置 https://js.z1i.cn/js/jiong.js（ENC1 = AES-256-CBC(sha256(key))）下发：
  host / appid / 版本 / 自定义 base64 字母表 / AUTH_KEY+IV / RSA 公钥私钥 / 解析接口参数
请求头 Authentication = customB64(Nut(customB64(str)))；POST 体 = customB64(RSA(A)) + "." + customB64(Nut(json, A, A[::-1]))
响应 = customB64(RSA密文) + "." + customB64(Nut(密文, key, key[::-1]))。
Nut = 自定义 RC4 变体 + 4x4 转置 + AES-128-CBC（细节见下）。
"""
import base64
import hashlib
import json
import random
import re
import time

import requests
from Crypto.Cipher import AES, PKCS1_v1_5
from Crypto.PublicKey import RSA

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

CONFIG_URL = 'https://js.z1i.cn/js/jiong.js'
CONFIG_SECRET = 'anime_79bcadc9f3304f99bb8c3896bf826062e14644ff'
STD_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
FALLBACK = {
 "HOST": "http://43.145.33.254:27990",
 "APPID": "4150439554430529",
 "APP_VERSION": "2020-09-17",
 "CLIENT_VERSION": "1.5.8.0",
 "CUSTOM_B64": "5iW7S0GX6uf1cv3ny4q8es2Q+bdkYgKOIT/tzhAxUrFlVPmow9BHCZNMDpEaJRLj",
 "AUTH_KEY": "ziISjqkXPsGUMRNGyWigxDGtJbfTdcGv",
 "AUTH_IV": "WonrnVkxeIxDcFbv",
 "REQUEST_PUBLIC_KEY": "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1eiQTbqff456g/MlFTOi\ncxAsw5kMac3ZGmjm+xCCggkuITKHx0Ae3B9EdoKDrYfZXSrC2Llty89RRGasZ36S\nzlZem+s8c4A/OIcXzbbGteCIk/ItlPMZZzZlVnIWC1OtLFuisadzbZjOLpxmAl+C\ncgUP2gcsaY8gQvXnkzJch8LoIcR+9orCW8zamPJOwoFq/sTDq0xP+TvUtGt2pijp\ned0uv6fAE6rOqZoRjheFAEJMLQyNeZxeQfN7OqFnJGNq1MhwIwZ2BP78TEf+zqsh\nYdZPkXIlzISzoEi8P+HCtTc1veC9pJrDh0s7HoWmAFE8tFTj65gLWNS+0PvcLCOW\nDQIDAQAB\n-----END PUBLIC KEY-----",
 "RESPONSE_PRIVATE_KEY": "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAxm2Kzu9L/FNX42em9Xo73JXtJCtrhleKN9jqclpK6/Iyah/T\nUjH5RCNItWiTKHg6LcsGxZs9+4fP6uU8oO5Qp1akaOrJTg3QTQQFyRxDrv+LN/nL\n6/MpSf3SnihyVPQWwlkj3yHZWrVC9HI3q2JmzGV/kzwnpVIj2as8zl4cO7OZr0F9\nbR+G4jblqLPmB/x/BBOGrWWCxn+YI2RVHw23dev9jql284eN/KV4tlDlbtoJGy4+\nCb7nEV/THvRVZYbHAp+fMY0+NyqyslLX/btJqT8eSH6Hb8c+BSC77Dry4G8/m/wU\nYPdvXiL3cVhZmEaqjs8rUafGyQmW3mrflAbIJwIDAQABAoIBAQCbRhUdIbzAUyev\nV+kapvA5CUlsyF133wDV+vRbT7TZNcmlqgnfhCOe4k1/R7oALTS5qOo/r9+s+PYG\nxiPPey26BN7bCv9ECSM7YS511ZxRUL9MqjidBscEk49BHD17pRY6Ny8O6JoBlV4z\nkz1k67etsq9GNAiCIejT6F/IzXQicmO5MaJWCjBNSP+IPTvd5NW3DUNlt2NcCBvO\n2sCgSq2Z4B0IdNWeSvd4ZmA2qSkqk60A8glNR4HdRTG9VWR0fUOd/qzpN1vjBUKM\naIHeUX50NCRdK8EGqrVOCq4uUgBRj7bjt0DOb9ck4vYxgBdkyK4HMYsAGdirYKxd\nDkseicqhAoGBAOZ750Vky38kq3MucAE/uaFpaDUSeOKDy03fumM6TLlkeAxnTQZW\nNBDzlrqNgQPMLu+tmm+ZsEN5buF8C2oKc97+Rz21rvrOufr4sX2PqHfj/kerYGq/\nNzX1jpRbqsmcs+3JxveeozHuXBbOFpd8teCGZPFPHREFDe4sZFtFmwX1AoGBANxl\nJNlKIz0TVmPgGCUZ4j8BRBiLPHMeFkUoam6Djou2iJLYey3ZNHhyMiRER7Smia0f\nY/QjqJIeSRWQlZExu6s9ijl4VSmoh4hLanOxxAE+gFnuhgK4XwMV0hvHbqSaupQd\nfkULZ+t3rGKzt+t+0ob7xx+LjYWEwpLsKCQKRKgrAoGADLPvfyea/5rpyCNbEPaO\nKJNCpwopl3JkFhqqjyV7bQxYgXaADEVcAUMrn4SFA8yRGaybwmLaEB31OoA3sNR6\npmOlUYVd63zRSz/BqIXuZw0tyo1rdvaq+FJcVVjoBMyaLhTc3nDj1bCpaqhZHmhF\nLea6UYJmu7VnmyTfMxiW/rECgYAh4MJLTGQiTUioTZgoi9QFT1KCW1TNdUCDHPVP\nS5Wr0EEqIXC92XeBVDx06rIDCN586ChbLOgKnfEqCXGUQgrRBcKrlt2wa6F5x+3z\nHs48Srk8Gbgrzt97/+yuLHfLgaVQg0AXqOsufNTYzztkTbha23T+WltEvOWT5A0/\njPyExQKBgCGbq62piyIEeMNoP/SoLvh4hTq/eeNw5yCcLEsLrgt45Xb/2YgeyXWv\nxTXl4c8bPdZTFYQ9A7IUYvhizpH032tDouqCsvgu3KtDO/pW6IteL17YBco7fRMQ\nJhBuQjGDCMEGEJW76GwlXj/xUW32TN/5KeQXtHHZ4z2lZlJLU81B\n-----END RSA PRIVATE KEY-----",
 "PARSER_BASE": "http://yh.jx.xajtl.com/vo1v03.php?url=",
 "PARSER_SALT": "ktbzycpyap",
 "PARSER_KEY": "vqrzbkuzashmnqpr",
 "PARSER_IV": "dflprvkvvixnvsjx",
 "VKI": "637c777bf26b6fc53001672bfed7ab76ca82c97dfa5947f0add4a2af9ca472c0b7fd9326363ff7cc34a5e5f171d8311504c723c31896059a071280e2eb27b27509832c1a1b6e5aa0523bd6b329e32f8453d100ed20fcb15b6acbbe394a4c58cfd0efaafb434d338545f9027f503c9fa851a3408f929d38f5bcb6da2110fff3d2cd0c13ec5f974417c4a77e3d645d197360814fdc222a908846eeb814de5e0bdbe0323a0a4906245cc2d3ac629195e479e7c8376d8dd54ea96c56f4ea657aae08ba78252e1ca6b4c6e8dd741f4bbd8b8a703eb5664803f60e613557b986c11d9ee1f8981169d98e949b1e87e9ce5528df8ca1890dbfe6426841992d0fb054bb16"
}
VKI = bytes.fromhex(FALLBACK['VKI'])
UA = 'Dart/3.6 (dart:io)'
PAGE_SIZE = 25


def _custom_encode(raw):
    text = base64.b64encode(raw).decode('ascii')
    return ''.join(FALLBACK['CUSTOM_B64'][STD_B64.index(c)] if c != '=' else '=' for c in text)


def _custom_decode(text):
    raw = ''.join(STD_B64[FALLBACK['CUSTOM_B64'].index(c)] if c != '=' else '=' for c in str(text))
    return base64.b64decode(raw + '=' * (-len(raw) % 4))


def _nor(data, key):
    r = bytearray(VKI)
    i = 0
    for a in range(256):
        i = (i + r[a] + key[a % len(key)]) & 255
        r[a], r[i] = r[i], r[a]
        r[i] ^= 102
    s = 0
    i = 0
    out = bytearray(len(data))
    for a, b in enumerate(data):
        s = (s + 1) & 255
        i = (i + r[s]) & 255
        r[s], r[i] = r[i], r[s]
        out[a] = b ^ r[(r[s] + r[i]) & 255] ^ ((a + 52) & 255)
    return bytes(out)


def _wae(data):
    out = bytearray(len(data))
    for base in range(0, len(data), 16):
        for n in range(4):
            for i in range(4):
                out[base + n * 4 + i] = data[base + n + i * 4]
    return bytes(out)


def _nut(data, key, iv, decrypt=False):
    full_key = bytes(key)
    key = full_key[:16]
    iv = bytes(iv)
    if len(iv) != 16:
        raise ValueError('IV 长度无效')
    if decrypt:
        if not data or len(data) % 16:
            raise ValueError('密文长度无效')
        data = _wae(_nor(data, full_key))
        raw = AES.new(key, AES.MODE_CBC, _wae(iv)).decrypt(data)
        raw = _wae(raw)
        pad = raw[-1] if raw else 0
        if not 1 <= pad <= 16 or raw[-pad:] != bytes([pad]) * pad:
            raise ValueError('填充无效')
        return raw[:-pad]
    pad = 16 - len(data) % 16
    data = _wae(bytes(data) + bytes([pad]) * pad)
    raw = AES.new(key, AES.MODE_CBC, _wae(iv)).encrypt(data)
    return _nor(_wae(raw), full_key)


def _rsa_private(pem):
    return RSA.import_key(pem)


def _rsa_decrypt_nopad(key, data):
    block = pow(int.from_bytes(data, 'big'), key.d, key.n)
    raw = block.to_bytes((key.n.bit_length() + 7) // 8, 'big')
    if raw[0] != 0 or raw[1] != 2:
        raise ValueError('RSA 填充无效')
    end = raw.index(0, 2)
    return raw[end + 1:]


class Config(object):
    def __init__(self):
        self.values = dict(FALLBACK)

    def load(self):
        try:
            r = requests.get(CONFIG_URL, headers={'User-Agent': UA}, timeout=10)
            text = r.text.strip()
            if text.startswith('ENC1:'):
                body = base64.b64decode(text[5:])
                key = hashlib.sha256(CONFIG_SECRET.encode()).digest()
                raw = AES.new(key, AES.MODE_CBC, body[:16]).decrypt(body[16:])
                raw = raw[:-raw[-1]]
                text = raw.decode('utf-8')
            for name, var in (('HOST', 'JIONG_DEFAULT_HOST'), ('APPID', 'JIONG_APPID'),
                              ('APP_VERSION', 'JIONG_APP_VERSION'), ('CLIENT_VERSION', 'JIONG_CLIENT_VERSION'),
                              ('CUSTOM_B64', 'JIONG_CUSTOM_B64'), ('AUTH_KEY', 'JIONG_AUTH_KEY'),
                              ('AUTH_IV', 'JIONG_AUTH_IV'), ('PARSER_BASE', 'JIONG_PARSER_BASE'),
                              ('PARSER_SALT', 'JIONG_PARSER_SALT'), ('PARSER_KEY', 'JIONG_PARSER_AES_KEY'),
                              ('PARSER_IV', 'JIONG_PARSER_AES_IV')):
                m = re.search(r"\b" + var + r"\s*=\s*'([^']*)'", text)
                if m:
                    self.values[name] = m.group(1)
            pub = self._pem(text, 'JIONG_REQUEST_PUBLIC_KEY')
            priv = self._pem(text, 'JIONG_RESPONSE_PRIVATE_KEY')
            if pub and priv:
                self.values['REQUEST_PUBLIC_KEY'] = pub
                self.values['RESPONSE_PRIVATE_KEY'] = priv
        except Exception:
            pass
        return self.values

    @staticmethod
    def _pem(text, var):
        m = re.search(r'\b' + var + r"\s*=\s*((?:'[^']*'\s*\+?\s*)+);", text)
        if not m:
            return ''
        value = ''.join(re.findall(r"'([^']*)'", m.group(1)))
        return value.replace('\\r', '\r').replace('\\n', '\n')


class Client(object):
    def __init__(self):
        self.cfg = Config().load()
        self.session = requests.Session()
        self.bound = ''.join(random.choice('0123456789abcdef') for _ in range(32))
        self._priv = None
        self._pub = None

    def _private(self):
        if self._priv is None:
            self._priv = RSA.import_key(self.cfg['RESPONSE_PRIVATE_KEY'])
        return self._priv

    def _public(self):
        if self._pub is None:
            self._pub = RSA.import_key(self.cfg['REQUEST_PUBLIC_KEY'])
        return self._pub

    def _headers(self):
        ts = str(int(time.time() * 1000))
        nonce = '%08d' % random.randint(0, 99999999)
        seed = '3.0.0.8-%s-Android-%s-%s-%s' % (ts, self.cfg['CLIENT_VERSION'], self.bound, nonce)
        inner = _custom_encode(seed.encode('utf-8')).encode('utf-8')
        auth = _custom_encode(_nut(inner, self.cfg['AUTH_KEY'].encode(),
                                   self.cfg['AUTH_IV'].encode()))
        return {'Accept': 'application/json, text/plain, */*',
                'Content-Type': 'application/json; charset=utf-8',
                'User-Agent': UA,
                'x-version': self.cfg['APP_VERSION'],
                'APPID': self.cfg['APPID'],
                'ts': ts,
                'Authentication': auth,
                'tcs': '2',
                'nonce': nonce}

    def _body(self, obj):
        key = bytes(random.getrandbits(8) for _ in range(16))
        encrypted = PKCS1_v1_5.new(self._public()).encrypt(key)
        payload = _nut(json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode(), key, key[::-1])
        return _custom_encode(encrypted) + '.' + _custom_encode(payload)

    def _decode(self, text):
        if isinstance(text, dict):
            return text
        text = str(text or '').strip()
        try:
            return json.loads(text)
        except ValueError:
            pass
        parts = text.split('.')
        if len(parts) != 2:
            raise ValueError('响应格式无效')
        key = _rsa_decrypt_nopad(self._private(), _custom_decode(parts[0]))
        if len(key) != 16:
            raise ValueError('响应密钥无效')
        raw = _nut(_custom_decode(parts[1]), key, key[::-1], decrypt=True)
        return json.loads(raw.decode('utf-8'))

    def call(self, path, params=None, body=None):
        url = self.cfg['HOST'].rstrip('/') + path
        last = None
        for attempt in range(2):
            headers = self._headers()
            try:
                if body is None:
                    r = self.session.get(url, params=params or {}, headers=headers, timeout=12)
                else:
                    r = self.session.post(url, params=params or {}, data=self._body(body),
                                          headers=headers, timeout=12)
                if r.status_code != 200:
                    raise RuntimeError('囧次元接口 HTTP %s' % r.status_code)
                obj = self._decode(r.text)
                code = obj.get('code') if isinstance(obj, dict) else None
                if code is not None and int(code) not in (0, 200, 20000):
                    if obj.get('success') is True:
                        return obj.get('data', obj)
                    last = RuntimeError('囧次元接口 code %s' % code)
                    if int(code) == 510423 and attempt == 0:
                        time.sleep(2.5)
                        self.bound = ''.join(random.choice('0123456789abcdef') for _ in range(32))
                        continue
                    raise last
                return obj.get('data', obj) if isinstance(obj, dict) else obj
            except Exception as exc:
                last = exc
                if attempt == 0:
                    time.sleep(1.5)
                    continue
                raise
        raise last

    # ---- 业务 ----
    def channels(self):
        data = self.call('/app/channel', {'top-level': 'true'})
        return data if isinstance(data, list) else (data.get('list') or data.get('channels') or [])

    def video_list(self, channel, page=1, sort='addtime', **extra):
        params = {'channel': channel, 'sort': sort or 'addtime', 'limit': PAGE_SIZE, 'page': page}
        for k, v in extra.items():
            if v:
                params[k] = v
        return self.call('/app/video/list', params)

    def search(self, key, page=1):
        return self.call('/app/video/search', {'key': key, 'limit': PAGE_SIZE, 'page': page})

    def detail(self, vid):
        return self.call('/app/video/detail', {'id': vid})

    def play(self, vid, play, part):
        return self.call('/app/video/play', {'id': vid, 'play': play, 'part': part}, {'code': 100666})


def _text(value):
    return str(value if value is not None else '').strip()


def _unwrap(data):
    if isinstance(data, str):
        try:
            return json.loads(data)
        except ValueError:
            return data
    return data


def _items(data):
    data = _unwrap(data)
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ('list', 'items', 'data', 'videos'):
            if isinstance(data.get(key), list):
                return data[key]
    return []


def _card(item):
    if not isinstance(item, dict):
        return None
    vid = _text(item.get('id') or item.get('vod_id') or item.get('key'))
    name = _text(item.get('name') or item.get('title') or item.get('vod_name'))
    if not vid or not name:
        return None
    return {'vod_id': vid, 'vod_name': name,
            'vod_pic': _text(item.get('pic') or item.get('cover') or item.get('image')),
            'vod_remarks': _text(item.get('continu') or item.get('remark') or item.get('remarks'))}


def _token(obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()
    return 'jcy:' + base64.urlsafe_b64encode(raw).decode().rstrip('=')


def _untoken(text):
    if not isinstance(text, str) or not text.startswith('jcy:') or len(text) > 65536:
        raise ValueError('播放 ID 无效')
    raw = text[4:]
    return json.loads(base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4)).decode())


def _is_http(text):
    return isinstance(text, str) and text.startswith(('http://', 'https://'))


class Spider(BaseSpider):
    def getName(self):
        return '囧次元'

    def init(self, extend=''):
        self.client = Client()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = Client()
        return self.client

    def homeContent(self, filter=False):
        classes, filters = [], {}
        for ch in self._api().channels():
            if not isinstance(ch, dict):
                continue
            cid = _text(ch.get('id') or ch.get('key'))
            name = _text(ch.get('name') or ch.get('title')).replace('國', '国').replace('動漫', '动漫').replace('電影', '电影')
            if not cid or not name:
                continue
            classes.append({'type_id': cid, 'type_name': name})
            rows = []
            for field, label, source in (('class', '类型', ch.get('types') or ch.get('type')),
                                         ('year', '年份', ch.get('years') or ch.get('year')),
                                         ('area', '地区', ch.get('areas') or ch.get('area'))):
                values = source if isinstance(source, list) else re.split(r'[|,，、]+', _text(source))
                options = []
                for v in values or []:
                    if isinstance(v, dict):
                        v = _text(v.get('name') or v.get('n') or v.get('value'))
                        val = _text(v)
                    else:
                        v = _text(v)
                        val = v
                    if v and v != '全部' and val:
                        options.append({'n': v, 'v': val})
                if options:
                    rows.append({'key': field, 'name': label, 'value': [{'n': '全部', 'v': ''}] + options})
            rows.append({'key': 'sort', 'name': '排序', 'value': [
                {'n': '最新', 'v': 'addtime'}, {'n': '最热', 'v': 'hits'}, {'n': '推荐', 'v': 'weight'}]})
            filters[cid] = rows
        return {'class': classes, 'filters': filters}

    def homeVideoContent(self):
        ch = self._api().channels()
        if not ch:
            return {'list': []}
        cid = _text((ch[0] or {}).get('id') or (ch[0] or {}).get('key'))
        rows = [x for x in (_card(i) for i in _items(self._api().video_list(cid, 1))) if x]
        return {'list': rows}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        ext = extend or {}
        data = self._api().video_list(tid, page, ext.get('sort') or 'addtime',
                                      type=ext.get('class'), year=ext.get('year'), area=ext.get('area'))
        rows = [x for x in (_card(i) for i in _items(data)) if x]
        total = 0
        if isinstance(data, dict):
            total = int(data.get('total') or 0)
        return {'page': page, 'pagecount': max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE) if total else page + (1 if len(rows) >= PAGE_SIZE else 0),
                'limit': PAGE_SIZE, 'total': total or len(rows), 'list': rows}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = _text(key)
        if not key:
            return {'page': page, 'pagecount': 1, 'limit': PAGE_SIZE, 'total': 0, 'list': []}
        rows = [x for x in (_card(i) for i in _items(self._api().search(key, page))) if x]
        return {'page': page, 'pagecount': page + (1 if len(rows) >= PAGE_SIZE else 0),
                'limit': PAGE_SIZE, 'total': len(rows), 'list': rows}

    def detailContent(self, ids):
        vid = _text(ids[0] if isinstance(ids, (list, tuple)) else ids)
        if not re.match(r'^[\w-]{1,128}$', vid):
            return {'list': []}
        data = _unwrap(self._api().detail(vid))
        info = data.get('video') or data.get('detail') or data.get('item') or data
        if not isinstance(info, dict):
            return {'list': []}
        parts = info.get('parts') or info.get('episodes') or info.get('playlist') or info.get('list') or []
        if (not isinstance(parts, list) or not parts) and str(info.get('total') or '').isdigit():
            parts = [str(i + 1) for i in range(int(info['total']))]
        lines, order = {}, []
        for idx, part in enumerate(parts if isinstance(parts, list) else []):
            grouped = isinstance(part, dict) and isinstance(part.get('part'), list)
            entries = part.get('part') if grouped else [part]
            for j, entry in enumerate(entries):
                holder = part if grouped else (entry if isinstance(entry, dict) else {})
                label = _text(entry.get('part') if isinstance(entry, dict) else entry)
                if not label:
                    label = str(j + 1 if grouped else idx + 1)
                play_id = _text(holder.get('play') or info.get('play'))
                line = _text(holder.get('play_zh') or play_id or info.get('play_zh') or '在线播放')
                if line not in lines:
                    lines[line] = []
                    order.append(line)
                lines[line].append('%s$%s' % (label.replace('$', ' ').replace('#', ' '),
                                               _token({'id': _text(info.get('id') or vid), 'play': play_id, 'part': label})))
        name = _text(info.get('name') or info.get('title'))
        if not name or not order:
            return {'list': []}
        vod = {'vod_id': _text(info.get('id') or vid), 'vod_name': name,
               'vod_pic': _text(info.get('pic') or info.get('cover') or info.get('image')),
               'vod_content': _text(info.get('desc') or info.get('description') or info.get('content') or info.get('intro')),
               'vod_year': _text(info.get('year')), 'vod_area': _text(info.get('area')),
               'vod_actor': _text(info.get('actor') or info.get('actors')),
               'vod_director': _text(info.get('director') or info.get('directors')),
               'type_name': _text(info.get('type') or info.get('type_name')),
               'vod_play_from': '$$$'.join(order),
               'vod_play_url': '$$$'.join('#'.join(lines[k]) for k in order)}
        return {'list': [vod]}

    def playerContent(self, flag, pid, vipFlags=None):
        obj = _untoken(pid)
        vid, play, part = _text(obj.get('id')), _text(obj.get('play')), _text(obj.get('part'))
        if not re.match(r'^[\w-]{1,128}$', vid) or not part:
            raise ValueError('播放 ID 无效')
        data = _unwrap(self._api().play(vid, play, part))
        candidates = data if isinstance(data, list) else [data]
        picked = None
        for item in candidates:
            if not isinstance(item, dict):
                continue
            if play and _text(item.get('play')) and _text(item.get('play')) != play:
                continue
            if _text(item.get('part')) and _text(item.get('part')) != part:
                continue
            picked = item
            if _text(item.get('part')) == part:
                break
        if not picked:
            raise ValueError('未找到该集播放信息')
        headers = self._headers_dict(picked)
        url = _text(picked.get('url') or ((picked.get('extension') or {}).get('url')))
        if not url:
            raise ValueError('该线路未提供播放地址')
        if _is_http(url):
            return {'parse': 0, 'playUrl': '', 'url': url, 'header': headers}
        play_url, extra = self._resolve_rule(picked, url)
        headers.update(extra)
        return {'parse': 0, 'playUrl': '', 'url': play_url, 'header': headers}

    @staticmethod
    def _headers_dict(item):
        out = {}
        for key in ('lua_header', 'headers'):
            raw = item.get(key)
            if isinstance(raw, dict):
                for k, v in raw.items():
                    if isinstance(v, str) and re.match(r'^[\w-]+$', str(k)) and '\n' not in v:
                        out[str(k)] = v
        return out

    def _resolve_rule(self, item, token):
        cfg = self._api().cfg
        rule = _text(item.get('parse') or item.get('lua') or item.get('parser'))
        ts = str(int(time.time() * 1000))
        base = re.search(r'["\'](https?://[^"\']+\?url=)["\']', rule)
        base = base.group(1) if base else cfg['PARSER_BASE']
        salt = re.search(r'data\s*\.\.\s*["\']([^"\']+)["\']\s*\.\.\s*ts', rule)
        salt = salt.group(1) if salt else cfg['PARSER_SALT']
        aes_key = re.search(r'aes_key\s*=\s*["\']([^"\']+)["\']', rule, re.I)
        aes_key = aes_key.group(1) if aes_key else cfg['PARSER_KEY']
        aes_iv = re.search(r'aes_iv\s*=\s*["\']([^"\']+)["\']', rule, re.I)
        aes_iv = aes_iv.group(1) if aes_iv else cfg['PARSER_IV']
        url = base + token + '&t=' + ts
        headers = {'x-time': ts, 'x-form': 'Android',
                   'x-sign1': hashlib.md5((cfg['CLIENT_VERSION'] + salt + ts).encode()).hexdigest(),
                   'x-sign2': hashlib.md5((token + salt + ts).encode()).hexdigest()}
        r = self._api().session.get(url, headers=headers, timeout=10)
        raw = r.content or b''
        text = raw.decode('utf-8', 'replace').strip()
        try:
            return self._pick_parser(json.loads(text))
        except ValueError:
            pass
        keys = re.findall(r'aes_key\s*=\s*["\']([^"\']+)["\']', rule, re.I) or [aes_key]
        ivs = re.findall(r'aes_iv\s*=\s*["\']([^"\']+)["\']', rule, re.I) or [aes_iv]
        last = None
        for k in keys:
            for v in ivs:
                try:
                    blob = base64.b64decode(re.sub(r'\s+', '', text))
                    for size in (16, 24, 32):
                        if len(k.encode()) < size:
                            continue
                        dec = AES.new(k.encode()[:size], AES.MODE_CBC, v.encode()[:16]).decrypt(blob)
                        dec = dec[:-dec[-1]] if dec and 1 <= dec[-1] <= 16 else dec
                        return self._pick_parser(json.loads(dec.decode('utf-8')))
                except Exception as exc:
                    last = exc
        raise last or ValueError('解析接口响应无法解码')

    @staticmethod
    def _pick_parser(data):
        if not isinstance(data, dict) or int(data.get('code') or 0) != 200:
            raise ValueError('解析接口未返回有效数据')
        payload = (data.get('data') or {})
        addresses = payload.get('playAddr')
        if isinstance(addresses, list) and addresses:
            best = None
            best_score = -1
            for item in addresses:
                if not isinstance(item, dict) or not (item.get('addr') or item.get('url')):
                    continue
                label = ' '.join(_text(item.get(k)) for k in ('desc', 'title', 'name'))
                score = max(int(item.get('height') or 0), int(item.get('width') or 0) * 9 // 16)
                m = re.search(r'(\d{3,4})\s*p', label, re.I)
                if m:
                    score = max(score, int(m.group(1)))
                if score > best_score:
                    best, best_score = item, score
            if best:
                addr = _text(best.get('addr') or best.get('url'))
                domain = _text(best.get('m3u8FileDomain') or best.get('domain'))
                if _is_http(addr):
                    return addr, {}
                if domain and _is_http(domain):
                    return domain.rstrip('/') + '/' + addr.lstrip('/'), {}
        url = _text(payload.get('url') or data.get('url'))
        if _is_http(url):
            return url, {}
        raise ValueError('解析接口未返回播放地址')

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass
