# -*- coding: utf-8 -*-
"""大师兄原生 CCTVHost 单文件站源，Python 3.8+。
只需此文件，无同目录模块、无 pip 依赖；base.spider 由宿主提供。
内嵌 AES-128-CBC / PKCS7、原生接口和配置响应解码。
保留原生播放源，内置 RSA 解析、备用解析和按需媒体头验证。
响应封装偏移已验证至49项，未知范围明确报错。

优化说明（对外接口、协议行为完全不变）：
- AES 改为查表（T-table）实现并缓存轮密钥；宿主若恰好装有 cryptography 自动走 C 加速，否则纯 Python。
- 原生接口复用 HTTP keep-alive 长连接；连接被重置/网关 5xx/CF 挑战页立即切备用域名并粘滞，避免反复撞死链。
- 分类、搜索、详情结果带 TTL 缓存，上游不可用时回退旧数据，避免整屏骨架。
- 播放缓存、目录缓存、解析去重与各类超时统一为常量；补齐若干边界处理。
"""
import base64
import hashlib
import html
import http.client
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from functools import lru_cache

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

try:  # 可选 C 加速；缺失时完整回退到下列纯 Python 实现。
    from cryptography.hazmat.primitives.ciphers import Cipher as _NativeCipher, algorithms as _NativeAlgorithms, modes as _NativeModes
except Exception:
    _NativeCipher = None

# Current public DSX iOS client request identity, refreshed from the Dec 12 2026 API client.
DEFAULT_BUILD = '1791855838435'
DEFAULT_PACKAGE = 'com.zyx.cheyong'
DEFAULT_VERSION = '2.0.0'
DEFAULT_VERSION_NUMBER = '220'
DEFAULT_PLATFORM_VERSION = 'Version 27.2 (Build 24B5110a)'
DEFAULT_BASE = 'http://appp.dsx.ac/ndsx.php'
# 同协议的入口；优先当前官方配置服务返回的 host，主入口失效时自动顺延并粘滞。
DEFAULT_BASES = (DEFAULT_BASE, 'http://app2.dsx.ac', 'https://dsxys.com', 'https://dsxys.app')
_PREFIX_MASK = (11,3,11,4,11,2,11,3,11,4,11,3,11,3,11,4,11,3,11,3,11,4,11,3,
                11,2,11,4,11,3,11,3,11,4,11,2,11,3,11,4,11,3,11,3,11,4,11,3,11)

_API_USER_AGENT = 'Dart/3.13 (dart:io)'
_API_TIMEOUT = 12
_API_MAX_RESPONSE = 32 * 1024 * 1024
_PARSE_DEADLINE = 25
_PROBE_TIMEOUT = 4
_PARSE_TIMEOUT = 8
_PLAY_CACHE_TTL = 60
_PLAY_CACHE_SIZE = 128
_NAV_TTL = 1800
_HOME_TTL = 180
_RANK_TTL = 1800
_RANK_LIST_TTL = 120


def _gmul(a, b):
    p = 0
    for _ in range(8):
        if b & 1: p ^= a
        a = ((a << 1) ^ (0x11b if a & 128 else 0)) & 255
        b >>= 1
    return p


def _make_tables():
    sb = []
    for n in range(256):
        # Multiplicative inverse in GF(2^8), with 0 mapped to 0.
        v, a, e = 1, n, 254
        if n:
            while e:
                if e & 1: v = _gmul(v, a)
                a = _gmul(a, a)
                e >>= 1
        else: v = 0
        x = v
        for r in (1, 2, 3, 4): x ^= ((v << r) | (v >> (8-r))) & 255
        sb.append(x ^ 0x63)
    inv = [0]*256
    for i, v in enumerate(sb): inv[v] = i
    mul = {n: [_gmul(v, n) for v in range(256)] for n in (2,3,9,11,13,14)}
    # 32 位 T 表：把 SubBytes + 行移位 + 列混合折叠为一次查表，纯 Python 下约提速一个数量级。
    te0, te1, te2, te3 = [0]*256, [0]*256, [0]*256, [0]*256
    td0, td1, td2, td3 = [0]*256, [0]*256, [0]*256, [0]*256
    m2, m3, m9, m11, m13, m14 = (mul[k] for k in (2,3,9,11,13,14))
    for x in range(256):
        s = sb[x]
        v = (m2[s] << 24) | (s << 16) | (s << 8) | m3[s]
        te0[x] = v
        te1[x] = ((v >> 8) | (v << 24)) & 0xFFFFFFFF
        te2[x] = ((v >> 16) | (v << 16)) & 0xFFFFFFFF
        te3[x] = ((v >> 24) | (v << 8)) & 0xFFFFFFFF
        i = inv[x]
        v = (m14[i] << 24) | (m9[i] << 16) | (m13[i] << 8) | m11[i]
        td0[x] = v
        td1[x] = ((v >> 8) | (v << 24)) & 0xFFFFFFFF
        td2[x] = ((v >> 16) | (v << 16)) & 0xFFFFFFFF
        td3[x] = ((v >> 24) | (v << 8)) & 0xFFFFFFFF
    return sb, inv, mul, (te0, te1, te2, te3), (td0, td1, td2, td3)


_SBOX, _INVBOX, _MUL, _TE, _TD = _make_tables()


def _expand(key):
    if len(key) != 16: raise ValueError('AES-128 key must be 16 bytes')
    out = list(key)
    rc = 1
    while len(out) < 176:
        t = out[-4:]
        if len(out) % 16 == 0:
            t = [_SBOX[t[1]] ^ rc, _SBOX[t[2]], _SBOX[t[3]], _SBOX[t[0]]]
            rc = _gmul(rc, 2)
        for v in t: out.append(out[-16] ^ v)
    return out


def _invmix_word(w):
    sb, (td0, td1, td2, td3) = _SBOX, _TD
    return td0[sb[w >> 24]] ^ td1[sb[(w >> 16) & 255]] ^ td2[sb[(w >> 8) & 255]] ^ td3[sb[w & 255]]


@lru_cache(maxsize=8)
def _schedule(key):
    """返回 (加密轮密钥, 解密轮密钥)，各为 44 个 32 位大字。"""
    if not isinstance(key, (bytes, bytearray)) or len(key) != 16:
        raise ValueError('AES-128 key must be 16 bytes')
    ks = bytes(_expand(key))
    w = [int.from_bytes(ks[i:i+4], 'big') for i in range(0, 176, 4)]
    dk = [0]*44
    dk[0:4] = w[40:44]
    dk[40:44] = w[0:4]
    for rnd in range(1, 10):
        src = 4*(10-rnd)
        for i in range(4):
            dk[4*rnd+i] = _invmix_word(w[src+i])
    return tuple(w), tuple(dk)


def _encrypt_block(block, ek):
    te0, te1, te2, te3 = _TE
    s0 = int.from_bytes(block[0:4], 'big') ^ ek[0]
    s1 = int.from_bytes(block[4:8], 'big') ^ ek[1]
    s2 = int.from_bytes(block[8:12], 'big') ^ ek[2]
    s3 = int.from_bytes(block[12:16], 'big') ^ ek[3]
    for rnd in range(1, 10):
        k = 4*rnd
        s0, s1, s2, s3 = (
            te0[s0 >> 24] ^ te1[(s1 >> 16) & 255] ^ te2[(s2 >> 8) & 255] ^ te3[s3 & 255] ^ ek[k],
            te0[s1 >> 24] ^ te1[(s2 >> 16) & 255] ^ te2[(s3 >> 8) & 255] ^ te3[s0 & 255] ^ ek[k+1],
            te0[s2 >> 24] ^ te1[(s3 >> 16) & 255] ^ te2[(s0 >> 8) & 255] ^ te3[s1 & 255] ^ ek[k+2],
            te0[s3 >> 24] ^ te1[(s0 >> 16) & 255] ^ te2[(s1 >> 8) & 255] ^ te3[s2 & 255] ^ ek[k+3])
    sb = _SBOX
    t0 = ((sb[s0 >> 24] << 24) | (sb[(s1 >> 16) & 255] << 16) | (sb[(s2 >> 8) & 255] << 8) | sb[s3 & 255]) ^ ek[40]
    t1 = ((sb[s1 >> 24] << 24) | (sb[(s2 >> 16) & 255] << 16) | (sb[(s3 >> 8) & 255] << 8) | sb[s0 & 255]) ^ ek[41]
    t2 = ((sb[s2 >> 24] << 24) | (sb[(s3 >> 16) & 255] << 16) | (sb[(s0 >> 8) & 255] << 8) | sb[s1 & 255]) ^ ek[42]
    t3 = ((sb[s3 >> 24] << 24) | (sb[(s0 >> 16) & 255] << 16) | (sb[(s1 >> 8) & 255] << 8) | sb[s2 & 255]) ^ ek[43]
    return t0.to_bytes(4,'big')+t1.to_bytes(4,'big')+t2.to_bytes(4,'big')+t3.to_bytes(4,'big')


def _decrypt_block(block, dk):
    td0, td1, td2, td3 = _TD
    s0 = int.from_bytes(block[0:4], 'big') ^ dk[0]
    s1 = int.from_bytes(block[4:8], 'big') ^ dk[1]
    s2 = int.from_bytes(block[8:12], 'big') ^ dk[2]
    s3 = int.from_bytes(block[12:16], 'big') ^ dk[3]
    for rnd in range(1, 10):
        k = 4*rnd
        s0, s1, s2, s3 = (
            td0[s0 >> 24] ^ td1[(s3 >> 16) & 255] ^ td2[(s2 >> 8) & 255] ^ td3[s1 & 255] ^ dk[k],
            td0[s1 >> 24] ^ td1[(s0 >> 16) & 255] ^ td2[(s3 >> 8) & 255] ^ td3[s2 & 255] ^ dk[k+1],
            td0[s2 >> 24] ^ td1[(s1 >> 16) & 255] ^ td2[(s0 >> 8) & 255] ^ td3[s3 & 255] ^ dk[k+2],
            td0[s3 >> 24] ^ td1[(s2 >> 16) & 255] ^ td2[(s1 >> 8) & 255] ^ td3[s0 & 255] ^ dk[k+3])
    ib = _INVBOX
    t0 = ((ib[s0 >> 24] << 24) | (ib[(s3 >> 16) & 255] << 16) | (ib[(s2 >> 8) & 255] << 8) | ib[s1 & 255]) ^ dk[40]
    t1 = ((ib[s1 >> 24] << 24) | (ib[(s0 >> 16) & 255] << 16) | (ib[(s3 >> 8) & 255] << 8) | ib[s2 & 255]) ^ dk[41]
    t2 = ((ib[s2 >> 24] << 24) | (ib[(s1 >> 16) & 255] << 16) | (ib[(s0 >> 8) & 255] << 8) | ib[s3 & 255]) ^ dk[42]
    t3 = ((ib[s3 >> 24] << 24) | (ib[(s2 >> 16) & 255] << 16) | (ib[(s1 >> 8) & 255] << 8) | ib[s0 & 255]) ^ dk[43]
    return t0.to_bytes(4,'big')+t1.to_bytes(4,'big')+t2.to_bytes(4,'big')+t3.to_bytes(4,'big')


def _cbc_encrypt(plain, key, iv):
    n = 16 - len(plain) % 16
    plain = bytes(plain) + bytes([n])*n
    if _NativeCipher is not None:
        enc = _NativeCipher(_NativeAlgorithms.AES(bytes(key)), _NativeModes.CBC(bytes(iv))).encryptor()
        return enc.update(plain) + enc.finalize()
    ek = _schedule(bytes(key))[0]
    prev, out = bytes(iv), bytearray()
    for i in range(0, len(plain), 16):
        prev = _encrypt_block(bytes(a ^ b for a, b in zip(plain[i:i+16], prev)), ek)
        out += prev
    return bytes(out)


def _cbc_decrypt(raw, key):
    if len(raw) < 32 or len(raw) % 16: raise ValueError('Invalid IV/ciphertext length')
    if _NativeCipher is not None:
        dec = _NativeCipher(_NativeAlgorithms.AES(bytes(key)), _NativeModes.CBC(bytes(raw[:16]))).decryptor()
        out = dec.update(bytes(raw[16:])) + dec.finalize()
    else:
        dk = _schedule(bytes(key))[1]
        prev, buf = raw[:16], bytearray()
        for i in range(16, len(raw), 16):
            current = raw[i:i+16]
            buf += bytes(a ^ b for a, b in zip(_decrypt_block(current, dk), prev))
            prev = current
        out = bytes(buf)
    n = out[-1]
    if not 1 <= n <= 16 or out[-n:] != bytes([n])*n: raise ValueError('Invalid PKCS7 padding')
    return out[:-n]


@lru_cache(maxsize=8)
def derive_key(build_time=DEFAULT_BUILD, package=DEFAULT_PACKAGE):
    return hashlib.md5((str(build_time)+'^~!@#[-'+str(package)).encode('utf-8')).digest()


def _no_constant(value): raise ValueError('Invalid JSON constant: '+value)


def _json(text): return json.loads(text, parse_constant=_no_constant)


_B64URL_RE = re.compile(r'[A-Za-z0-9_-]+={0,2}')
_RESPONSE_MARKER = base64.b64encode(b'xddappsecretkey').decode('ascii')
_MARKER_RE = re.compile(rb'xddappsecretkey[0-9]+')
_TABLE_RE = re.compile(r'(?:0x[0-9]+)+')


def encrypt_request(method, data=None, csrf=None, iv=None, build_time=DEFAULT_BUILD, package=DEFAULT_PACKAGE):
    if not isinstance(method,str) or not method: raise ValueError('Invalid method')
    if data is not None and not isinstance(data,dict): raise ValueError('data must be an object')
    if csrf is None: csrf = time.time_ns() // 1000000
    if type(csrf) is not int or csrf < 0: raise ValueError('Invalid csrf')
    iv = os.urandom(16) if iv is None else iv
    if not isinstance(iv,bytes) or len(iv) != 16: raise ValueError('Invalid IV')
    params = dict(data or {})
    params.setdefault('token','')
    plain = json.dumps({'method':method,'data':params,'csrf':csrf},ensure_ascii=False,separators=(',',':'),allow_nan=False).encode('utf-8')
    return base64.urlsafe_b64encode(iv+_cbc_encrypt(plain,derive_key(build_time,package),iv)).decode('ascii').rstrip('=')


def decrypt_request(body, build_time=DEFAULT_BUILD, package=DEFAULT_PACKAGE):
    if isinstance(body,bytes): body = body.decode('ascii')
    if not isinstance(body,str) or not _B64URL_RE.fullmatch(body): raise ValueError('Invalid Base64url')
    bare = body.rstrip('=')
    if len(bare)%4 == 1: raise ValueError('Invalid Base64url length')
    canonical = bare+'='*(-len(bare)%4)
    if '=' in body and body != canonical: raise ValueError('Invalid Base64 padding')
    raw = base64.b64decode(canonical,altchars=b'-_',validate=True)
    if base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=') != bare: raise ValueError('Noncanonical Base64')
    payload = _json(_cbc_decrypt(raw,derive_key(build_time,package)).decode('utf-8'))
    if not isinstance(payload,dict) or not isinstance(payload.get('method'),str) or not payload['method'] or not isinstance(payload.get('data'),dict) or type(payload.get('csrf')) is not int or payload['csrf']<0: raise ValueError('Invalid request JSON')
    return payload


def decode_response(text, key):
    if not isinstance(text,str): raise ValueError('Response must be text')
    text = text.lstrip('\ufeff').strip()
    try: obj = _json(text)
    except ValueError:
        pos = text.rfind(_RESPONSE_MARKER)
        if pos < 0: raise ValueError('Unknown response encoding')
        trailer = base64.b64decode(text[pos:],validate=True)
        if not _MARKER_RE.fullmatch(trailer): raise ValueError('Invalid response marker')
        split = int(trailer[15:])
        if split <= 0 or split % 4 or split >= pos: raise ValueError('Invalid response boundary')
        table = base64.b64decode(text[:split],validate=True).decode('ascii')
        if not _TABLE_RE.fullmatch(table): raise ValueError('Invalid response table')
        ns = [int(x,10) for x in table.split('0x')[1:]][::-1]
        if len(ns) > len(_PREFIX_MASK): raise ValueError('Unknown response prefix: >49 items')
        values = [n-_PREFIX_MASK[i] for i,n in enumerate(ns)]
        if any(n < 0 or n > 255 for n in values): raise ValueError('Invalid response prefix')
        raw = bytes(values)+base64.b64decode(text[split:pos],validate=True)
        obj = _json(_cbc_decrypt(raw,key).decode('utf-8'))
    if not isinstance(obj,dict): raise ValueError('Response JSON must be object')
    return obj


def request_headers():
    return {'User-Agent':_API_USER_AGENT,'Content-Type':'text/plain',
            'version':DEFAULT_VERSION,'version-number':DEFAULT_VERSION_NUMBER,'pk-id':DEFAULT_PACKAGE,
            'build-time':DEFAULT_BUILD,'platform':'ios',
            'platform-version':DEFAULT_PLATFORM_VERSION,'Accept-Encoding':'identity'}


_WIRE_HEADER_NAMES = {'user-agent':'User-Agent', 'content-type':'Content-Type',
                      'accept-encoding':'Accept-Encoding', 'version':'Version',
                      'version-number':'Version-Number', 'pk-id':'Pk-Id',
                      'build-time':'Build-Time', 'platform':'Platform',
                      'platform-version':'Platform-Version'}


def _wire_headers(keep_alive=True):
    """与 urllib 原版一致的请求头写法；keep_alive=False 时退化为 Connection: close。"""
    headers = {_WIRE_HEADER_NAMES.get(k.lower(), k.title()): v for k, v in request_headers().items()}
    headers['Connection'] = 'keep-alive' if keep_alive else 'close'
    return headers


class NativeAPIError(RuntimeError): pass


_TAG_RE = re.compile(r'<[^>]*>')
_WS_RE = re.compile(r'\s+')


class NativeClient:
    """原生接口客户端：加密 POST + keep-alive 复用；断链/网关 5xx 立即切备用域名。"""
    API_PATH = '/ndsx.php/v7/logs'
    _FAILOVER_STATUS = (401, 403, 429, 500, 502, 503, 504)

    def __init__(self, base_url=None, timeout=_API_TIMEOUT, bases=None, keep_alive=True):
        self.timeout = timeout
        self.keep_alive = bool(keep_alive)
        raw = bases if bases is not None else ([base_url] if base_url else DEFAULT_BASES)
        if isinstance(raw, str): raw = [raw]
        self._bases = []
        for item in raw:
            url = str(item or '').strip().rstrip('/')
            parts = urllib.parse.urlsplit(url)
            if parts.scheme not in ('http','https') or not parts.hostname:
                raise ValueError('原生接口地址无效')
            if not any(url == b[0] for b in self._bases):
                path = parts.path.rstrip('/')
                if path.endswith('/ndsx.php/v7/logs'):
                    api_path = path
                elif path.endswith('/ndsx.php'):
                    api_path = path + '/v7/logs'
                else:
                    api_path = path + self.API_PATH
                self._bases.append((url, parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80),
                                    parts.scheme == 'https', api_path))
        if not self._bases:
            raise ValueError('原生接口地址无效')
        self.base_url = self._bases[0][0]
        self._idx = 0
        self._conn = None
        self._conn_idx = -1
        self._lock = threading.Lock()

    def close(self):
        conn, self._conn, self._conn_idx = self._conn, None, -1
        if conn is not None:
            try: conn.close()
            except Exception: pass

    def _connect_for(self, idx):
        if self._conn is not None and self._conn_idx == idx:
            return self._conn
        self.close()
        _, host, port, https, _ = self._bases[idx]
        factory = http.client.HTTPSConnection if https else http.client.HTTPConnection
        self._conn = factory(host, port, timeout=self.timeout)
        self._conn_idx = idx
        return self._conn

    @staticmethod
    def _challenge(raw):
        head = raw[:64].lstrip().lower()
        return head.startswith((b'<!doctype', b'<html', b'<title'))

    def _try_host(self, idx, body, headers):
        conn = self._connect_for(idx)
        conn.request('POST', self._bases[idx][4], body=body, headers=headers)
        resp = conn.getresponse()
        raw = resp.read(_API_MAX_RESPONSE + 1)
        if resp.will_close or len(raw) > _API_MAX_RESPONSE or not self.keep_alive:
            self.close()
        return resp.status, resp.reason, raw

    def _post(self, body):
        """每个域名只试一次：被重置/网关错误立即切下一个，成功则粘滞该域名复用连接。"""
        headers = _wire_headers(self.keep_alive)
        order = [self._idx] + [i for i in range(len(self._bases)) if i != self._idx]
        last = None
        for idx in order:
            try:
                status, reason, raw = self._try_host(idx, body, headers)
            except (OSError, http.client.HTTPException) as exc:
                self.close()
                last = exc
                continue
            if status == 200 and not self._challenge(raw):
                self._idx = idx
                return status, reason, raw
            self.close()
            if status in self._FAILOVER_STATUS or self._challenge(raw):
                last = NativeAPIError('HTTP %s %s（%s）' % (status, reason, self._bases[idx][1]))
                continue
            return status, reason, raw  # 业务性 4xx 不切域名
        raise last if last is not None else OSError('无可用接口')

    def call(self, method, data=None):
        try:
            payload = encrypt_request(method, data).encode('ascii')
            with self._lock:
                status, reason, raw = self._post(payload)
        except NativeAPIError:
            raise
        except (OSError, ValueError, UnicodeError, http.client.HTTPException) as exc:
            raise NativeAPIError(str(exc)) from exc
        if status != 200:
            detail = ''
            try:
                body = raw[:512].decode('utf-8', 'replace')
                detail = _WS_RE.sub(' ', html.unescape(_TAG_RE.sub(' ', body))).strip()[:120]
            except Exception:
                pass
            suffix = ': '+detail if detail else ''
            raise NativeAPIError('HTTP %s %s%s' % (status, reason, suffix))
        if len(raw) > _API_MAX_RESPONSE: raise NativeAPIError('响应过大')
        try:
            obj = decode_response(raw.decode('utf-8-sig'), derive_key())
        except (ValueError, UnicodeError) as exc:
            raise NativeAPIError(str(exc)) from exc
        if str(obj.get('code')) != '1': raise NativeAPIError('API %s: %s' % (obj.get('code'), obj.get('msg', '')))
        return obj
    def nav(self): return self.call('nav')
    def home(self): return self.call('index_recommend')
    def search(self, text, page=1): return self.call('search', {'text': text, 'pg': int(page)})
    def video_list(self, tid, page=1, **filters):
        data = {'pg': int(page), 'tid': int(tid), 'class': '', 'area': '', 'lang': '', 'year': '', 'order': '最新'}
        data.update(filters)
        return self.call('video_list', data)
    def detail(self, vod_id): return self.call('video_detail', {'id': int(vod_id), 'sign_md5': '', 'apk_path': '', 'apk_length': 0})


_DIRECT_RE = re.compile(r'\.(?:m3u8|mp4)$', re.I)


def _direct_url(url):
    try:
        parsed = urllib.parse.urlsplit(url)
        return parsed.scheme in ('http','https') and bool(parsed.netloc) and bool(_DIRECT_RE.search(parsed.path))
    except (ValueError,TypeError): return False

# Public same-protocol parser CRT; verified against captured parser responses.
_RSA_CRT = {'p': 'fbc7ab9d75533e39971e41b554990a57149ea3d115298d9d17630138a40f315339b7a69c6254dde2ffed520f5ad8c48fd2ef18ffd6c97ea0ca8d7329cf0146d5',
 'q': 'f36bda059d298c1cf92fae597fcccc5ccb715e3935b485cb4185d20c6c19a3249ca195f4e604ebf1c26f08f75174e72764499d722ee2e10232f16e3aacd9f0fb',
 'dp': '7f28e1d0bd6f944eabb6d942c67e208dc85932ad273dfc4aa984141ad228e6257d51f670a6ecebbf78b81828af1e296fe5fd61a7dc87994f85dd189bb5f3941d',
 'dq': '6d86a9a2bd0464b6e4a83f9aa596509db02c6268fb712e8236093069c67a029e069bee0d333223b7b3f4a1e42612a3af65c079c756b15eecce5f3369d33c7ce1',
 'qi': '88911352f605c0254a3464d8333520eefdd06e5a985c1f88873714dfbb0764e9fa6b8e95e5e24369d6af22fb849a8c491d64f26e2fb566437b2de514838ca50b'}

# Playback metadata is self-contained, so selection still works after host reload.
_PLAY_PREFIX = 'dsxplay:'


def _http_url(value):
    try:
        p = urllib.parse.urlsplit(value)
        return isinstance(value,str) and p.scheme.lower() in ('http','https') and bool(p.netloc) and not any(c in value for c in '\r\n')
    except (ValueError,TypeError): return False


_TOKEN_RE = re.compile(r"[A-Za-z0-9!#$%&'*+.^_`|~-]+")
_FORBIDDEN_HEADERS = ('host', 'content-length', 'connection', 'transfer-encoding')


def _headers(value):
    result = {}
    if isinstance(value,str):
        try: value = _json(value)
        except ValueError:
            value = dict(line.split(':',1) for line in value.replace('\\n','\n').splitlines() if ':' in line)
    if isinstance(value,dict):
        for name,val in value.items():
            name = str(name).strip()
            if (_TOKEN_RE.fullmatch(name) and name.lower() not in _FORBIDDEN_HEADERS
                    and isinstance(val,(str,int,float)) and not any(c in str(val) for c in '\r\n')):
                result[name] = str(val).strip()
    return result


def _merge_headers(*values):
    out = {}
    for value in values:
        for key,val in _headers(value).items():
            for old in list(out):
                if old.lower() == key.lower(): del out[old]
            out[key] = val
    return out


def _source_apis(source):
    values = [source.get('parse_api') or '']
    extra = source.get('extra_parse_api') or ''
    values += extra if isinstance(extra,list) else str(extra).replace('\\n','\n').splitlines()
    return list(dict.fromkeys(x.strip() for x in values if isinstance(x,str) and _http_url(x.strip())))[:5]


def _is_true(value): return value is True or str(value).lower() in ('1','true','yes')


def _pack_play(value):
    return _PLAY_PREFIX+base64.urlsafe_b64encode(json.dumps(value,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()).decode().rstrip('=')


def _unpack_play(value):
    if not isinstance(value,str) or not value.startswith(_PLAY_PREFIX) or len(value)>60000: raise ValueError('播放描述符无效')
    encoded = value[len(_PLAY_PREFIX):]
    if not re.fullmatch(r'[A-Za-z0-9_-]+',encoded): raise ValueError('播放描述符编码无效')
    obj = _json(base64.b64decode(encoded+'='*(-len(encoded)%4),altchars=b'-_',validate=True).decode('utf-8'))
    if not isinstance(obj,dict) or obj.get('v') != 1 or not isinstance(obj.get('u'),str) or not obj['u'] or len(obj['u'])>16384: raise ValueError('播放描述符内容无效')
    if not isinstance(obj.get('p',[]),list): raise ValueError('解析地址列表无效')
    obj['p'] = list(dict.fromkeys(x for x in obj.get('p',[]) if isinstance(x,str) and _http_url(x)))[:5]
    obj['h'] = _headers(obj.get('h',{}))
    return obj


def _video_id(value):
    if isinstance(value,(list,tuple)):
        if not value: raise ValueError('影片ID为空')
        value = value[0]
    text = str(value)
    if text.isdigit() and int(text)>0: return int(text)
    match = re.search(r'[?&](?:id|vod_id)=(\d+)(?:[&#]|$)',text)
    if not match: match = re.search(r'(?:/|\$)(\d+)(?:[?#].*)?$',text)
    if not match or int(match.group(1))<=0: raise ValueError('影片ID无效')
    return int(match.group(1))


def _source_list(video):
    sources = video.get('vod_url_with_player') or []
    if isinstance(sources, str):
        try: sources = _json(sources)
        except ValueError: sources = []
    return list(sources) if isinstance(sources, (list, tuple)) else []


def _build_play_groups(video):
    video = dict(video)
    names,groups,used = [],[],set()
    for source in _source_list(video):
        if not isinstance(source,dict): continue
        code = str(source.get('code') or '')
        apis = _source_apis(source)
        secret = _is_true(source.get('parse_secret'))
        headers = _headers(source.get('headers') or source.get('header') or {})
        normal,backup,seen = [],[],set()
        for part in str(source.get('url') or '').split('#'):
            label,sep,origin = part.partition('$')
            if not sep or not origin or origin in seen: continue
            # Unknown opaque values without a resolver cannot be played.
            if not (_http_url(origin) or apis or secret): continue
            seen.add(origin)
            label = re.sub(r'[$#\r\n]','',label).strip() or str(len(normal)+1)
            meta = {'v':1,'u':origin,'c':code,'p':apis,'h':headers,'s':secret,'m':'auto'}
            normal.append(label+'$'+_pack_play(meta))
            if _direct_url(origin) and (apis or secret):
                backup.append(label+'$'+_pack_play(dict(meta,m='parse')))
        if not normal: continue
        name = re.sub(r'[$#\r\n]','',str(source.get('name') or code or '线路')).strip()
        if name in used: name += '·'+(code or str(len(names)+1))
        while name in used: name += '·备用'
        used.add(name);names.append(name);groups.append('#'.join(normal))
        if backup:
            name += '·解析备用'
            while name in used: name += '·备用'
            used.add(name);names.append(name);groups.append('#'.join(backup))
    video['vod_play_from'],video['vod_play_url'] = '$$$'.join(names),'$$$'.join(groups)
    return video


@lru_cache(maxsize=1)
def _rsa_keys():
    keys = {k:int(v,16) for k,v in _RSA_CRT.items()}
    keys['n'] = keys['p']*keys['q']
    return keys


def _rsa_decode(text):
    raw = str(text).strip().replace('-','+').replace('_','/')
    if not re.fullmatch(r'[A-Za-z0-9+/]+={0,2}',raw): raise ValueError('解析响应不是Base64')
    raw = base64.b64decode(raw+'='*(-len(raw)%4),validate=True)
    if not raw or len(raw)%128 or len(raw)>8192: raise ValueError('RSA响应块大小无效')
    keys = _rsa_keys()
    out = bytearray()
    for i in range(0,len(raw),128):
        c = int.from_bytes(raw[i:i+128],'big')
        if c >= keys['n']: raise ValueError('RSA值超出模数')
        a,b = pow(c,keys['dp'],keys['p']),pow(c,keys['dq'],keys['q'])
        m = b+keys['q']*((a-b)*keys['qi']%keys['p'])
        block = m.to_bytes(128,'big')
        if block[:2] not in (b'\0\1',b'\0\2'): raise ValueError('RSA填充类型无效')
        end = block.find(b'\0',2)
        if end < 10 or (block[1] == 1 and block[2:end] != b'\xff'*(end-2)): raise ValueError('RSA填充无效')
        out.extend(block[end+1:])
    return out.decode('utf-8')


def _parser_reply(text, target=''):
    text = text.lstrip('\ufeff').strip()
    try: return _json(text)
    except ValueError: pass
    if _http_url(text): return {'code':200,'url':text}
    if text.startswith('#EXTM3U') and _http_url(target): return {'code':200,'url':target,'type':'m3u8'}
    return _json(_rsa_decode(text))


def _play_data(obj, inherited=None, depth=0):
    if depth>5: return None
    if isinstance(obj,list):
        for entry in obj:
            found = _play_data(entry,inherited,depth+1)
            if found: return found
        return None
    if isinstance(obj,str): return {'url':obj,'header':_headers(inherited),'type':''} if _http_url(obj) else None
    if not isinstance(obj,dict): return None
    if obj.get('code') is not None and str(obj['code']) not in ('1','200'): return None
    headers = _merge_headers(inherited,obj.get('header'),obj.get('headers'))
    ua = obj.get('UA') or obj.get('ua') or obj.get('user_agent')
    if ua: headers = _merge_headers(headers,{'User-Agent':ua})
    referer = obj.get('referer') or obj.get('Referer')
    if referer: headers = _merge_headers(headers,{'Referer':referer})
    if _http_url(obj.get('url')): return {'url':obj['url'],'header':headers,'type':str(obj.get('type') or '')}
    return _play_data(obj.get('data'),headers,depth+1)


def _parser_target(api, origin):
    escaped = urllib.parse.quote(origin,safe='')
    return api.replace('{url}',escaped) if '{url}' in api else api+escaped


def _read_url(url, headers, timeout=8, limit=2*1024*1024):
    req = urllib.request.Request(url,headers=_merge_headers({'User-Agent':_API_USER_AGENT,'Accept-Encoding':'identity'},headers))
    with urllib.request.urlopen(req,timeout=max(0.1,timeout)) as response:
        body = response.read(limit+1)
        if len(body)>limit: raise ValueError('解析响应过大')
        return response.status,dict(response.headers),body,response.url


def _sniff_media(body):
    stripped = body.lstrip(b'\xef\xbb\xbf \t\r\n')
    if stripped.startswith(b'#EXTM3U'): return 'm3u8'
    if stripped.startswith((b'<',b'{',b'[')): return ''
    offset = 0
    while offset+8 <= min(len(body),128):
        size = int.from_bytes(body[offset:offset+4],'big')
        kind = body[offset+4:offset+8]
        header = 8
        if size == 1:
            if offset+16 > len(body): break
            size,header = int.from_bytes(body[offset+8:offset+16],'big'),16
        if size < header: break
        if kind in (b'ftyp',b'styp') and size >= header+8: return 'mp4'
        if kind in (b'moof',b'moov',b'mdat',b'sidx'): return 'mp4'
        if kind not in (b'free',b'skip',b'wide') or offset+size > len(body): break
        offset += size
    if body.startswith(b'\x1aE\xdf\xa3'): return 'webm'
    if body.startswith(b'FLV'): return 'flv'
    if body.startswith(b'ID3') or (len(body)>1 and body[0]==255 and body[1]&246==240): return 'audio'
    for offset in range(max(0,min(188,len(body)-376))):
        if body[offset] == body[offset+188] == body[offset+376] == 71: return 'ts'
    return ''


_PROBE_RANGE = 2048


def _probe_media(url, headers, timeout=_PROBE_TIMEOUT):
    # Limit the read even if the upstream ignores Range. Never fetch whole videos.
    req = urllib.request.Request(url,headers=_merge_headers(headers,{'Range':'bytes=0-%d'%(_PROBE_RANGE-1),'Accept-Encoding':'identity'}))
    with urllib.request.urlopen(req,timeout=max(0.1,timeout)) as response:
        body = response.read(_PROBE_RANGE)
        kind = _sniff_media(body)
        if not kind: raise ValueError('媒体探测未通过：未识别到播放列表或媒体头')
        return response.url,kind


class Spider(BaseSpider):
    def getName(self): return '大师兄原生（单文件）'
    def init(self, extend=''):
        old = getattr(self, 'client', None)
        if old is not None:
            try: old.close()
            except Exception: pass
        bases, keep_alive = None, True
        if isinstance(extend, str) and extend.strip():
            text = extend.strip()
            try:
                obj = _json(text)
                if isinstance(obj, dict):
                    bases = obj.get('bases') or obj.get('base')
                    keep_alive = obj.get('keep_alive', True)
                elif isinstance(obj, list): bases = obj
            except ValueError:
                if text.startswith(('http://', 'https://')): bases = text
        self.client = NativeClient(bases=bases, keep_alive=keep_alive)
    def _api(self):
        client = getattr(self, 'client', None)
        if client is None:
            client = self.client = NativeClient()
        return client
    def _catalog_cached(self, key, loader, ttl=300):
        cache = self.__dict__.setdefault('_catalog_cache', {})
        saved = cache.get(key)
        now = time.monotonic()
        if saved and now-saved[0] < ttl:
            return saved[1]
        try:
            value = loader()
        except Exception:
            # 上游不可用时返回旧数据，避免整屏骨架/空列表。
            if saved:
                return saved[1]
            raise
        if len(cache) >= 256:
            for old_key in [k for k, (ts, _) in cache.items() if now - ts > 1800]:
                del cache[old_key]
            if len(cache) >= 256:
                cache.clear()
        cache[key] = (now, value)
        return value
    @staticmethod
    def _object_list(value):
        if not isinstance(value, list):
            raise ValueError('分类数据格式无效')
        return [x for x in value if isinstance(x, dict)]
    def _navigation(self):
        def load():
            return self._object_list(self._api().nav().get('data'))
        try:
            return self._catalog_cached('nav', load, _NAV_TTL)
        except Exception:
            return [{'type_id':i, 'type_name':n, 'type_extend':{}}
                    for i,n in ((1,'电影'),(2,'剧集'),(3,'综艺'),(4,'动漫'),
                                (63,'短剧'),(64,'AI漫剧'),(62,'少儿'),(58,'直播'))]
    def _home_sections(self):
        def load():
            data = self._api().home().get('data')
            if not isinstance(data, dict):
                raise ValueError('首页板块格式无效')
            return self._object_list(data.get('videos'))
        return self._catalog_cached('home', load, _HOME_TTL)
    def _ranking_tabs(self):
        def load():
            return self._object_list(self._api().call('rank_list').get('data'))
        return self._catalog_cached('ranks', load, _RANK_TTL)
    @staticmethod
    def _clean_text(value):
        return html.unescape(_TAG_RE.sub('', str(value or ''))).strip()
    @classmethod
    def _cards(cls, rows):
        output, seen = [], set()
        for row in rows if isinstance(rows, list) else []:
            if not isinstance(row, dict) or row.get('vod_id') is None:
                continue
            key = str(row['vod_id'])
            if key in seen:
                continue
            seen.add(key)
            card = dict(row)
            for name in ('vod_name','vod_remarks','vod_blurb','type_name'):
                if name in card:
                    card[name] = cls._clean_text(card[name])
            output.append(card)
        return output
    @staticmethod
    def _filter_values(value):
        if isinstance(value, str):
            value = re.split(r'[,，\n|]', value)
        if not isinstance(value, (list,tuple)):
            return []
        output, seen = [], set()
        for item in value:
            if item is None:
                continue
            item = str(item).strip()
            if item and item not in seen and item != '全部':
                seen.add(item)
                output.append({'n':item, 'v':item})
        return output
    @classmethod
    def _category_filters(cls, category):
        extend = category.get('type_extend') or {}
        if not isinstance(extend, dict):
            extend = {}
        filters = []
        for field, label in (('class','类型'),('area','地区'),('lang','语言'),('year','年份')):
            values = cls._filter_values(extend.get(field))
            if values:
                filters.append({'key':field, 'name':label,
                                'value':[{'n':'全部','v':''}]+values})
        # Only publish order values established by the native request captures.
        filters.append({'key':'order','name':'排序','value':[{'n':'最新','v':'最新'}]})
        return filters
    def homeContent(self, filter=False):
        categories, filters, seen = [], {}, set()
        for item in self._navigation():
            tid = str(item.get('type_id',''))
            if not tid.isdigit() or tid in seen:
                continue
            seen.add(tid)
            categories.append({'type_id':tid, 'type_name':self._clean_text(item.get('type_name')) or tid})
            filters[tid] = self._category_filters(item)
        # These are explicitly named views of real server lists, not invented taxonomies.
        for prefix, label, loader in (('rank','榜单·',self._ranking_tabs),
                                      ('home','推荐·',self._home_sections)):
            try:
                entries = loader()
            except Exception:
                entries = []
            for item in entries:
                ident = str(item.get('id',''))
                tid = prefix+':'+ident
                if not ident.isdigit() or tid in seen:
                    continue
                seen.add(tid)
                categories.append({'type_id':tid, 'type_name':label+self._clean_text(item.get('name') or ident)})
        result = {'class':categories}
        if filter:
            result['filters'] = filters
        return result
    def homeVideoContent(self):
        rows = []
        for section in self._home_sections():
            vlist = section.get('vlist')
            if isinstance(vlist, list):
                rows.extend(vlist)
        return {'list':self._cards(rows)}
    @staticmethod
    def _positive_int(value, default=1):
        try:
            value = int(value)
            return value if value > 0 else default
        except (ValueError,TypeError):
            return default
    @classmethod
    def _page(cls, obj):
        rows = cls._cards(obj.get('data'))
        limit = cls._positive_int(obj.get('limit'), len(rows) or 20)
        total = max(len(rows), cls._positive_int(obj.get('total'), len(rows)))
        return {'list':rows,'page':cls._positive_int(obj.get('page')),
                'pagecount':cls._positive_int(obj.get('pagecount'), max(1,(total+limit-1)//limit)),
                'limit':limit,'total':total}
    @classmethod
    def _local_page(cls, rows, page, size=21):
        rows = cls._cards(rows)
        pages = max(1, (len(rows)+size-1)//size)
        page = min(max(1, page), pages)
        return {'list':rows[(page-1)*size:page*size], 'page':page,
                'pagecount':pages, 'limit':size, 'total':len(rows)}
    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = self._positive_int(pg)
        tid = str(tid)
        if tid.startswith('home:'):
            ident = tid.split(':',1)[1]
            sections = self._home_sections()
            rows = next((s.get('vlist') or [] for s in sections if str(s.get('id')) == ident), [])
            return self._local_page(rows, page)
        if tid.startswith('rank:'):
            ident = tid.split(':',1)[1]
            if not ident.isdigit():
                raise ValueError('榜单ID无效')
            def load():
                # rank_video_list pg is unverified; paginate the actual returned list locally.
                return self._object_list(self._api().call('rank_video_list',{'id':int(ident)}).get('data'))
            return self._local_page(self._catalog_cached('rank:'+ident, load, _RANK_LIST_TTL), page)
        if not tid.isdigit():
            raise ValueError('分类ID无效')
        source = extend if isinstance(extend, dict) else {}
        filters = {k: str(source[k]).strip() for k in ('class','area','lang','year','order')
                   if source.get(k) is not None}
        cache_key = 'cate:%s:%s:%s' % (tid, page, json.dumps(filters, ensure_ascii=False, sort_keys=True, separators=(',', ':')))
        return self._page(self._catalog_cached(cache_key, lambda: self._api().video_list(int(tid), page, **filters), 120))
    def searchContent(self, key, quick=False, pg=1):
        text = str(key or '').strip()
        page = self._positive_int(pg)
        if not text:
            return {'list':[], 'page':page, 'pagecount':1, 'limit':20, 'total':0}
        return self._page(self._catalog_cached('search:%s:%s' % (text, page), lambda: self._api().search(text, page), 120))
    def detailContent(self, ids):
        vod_id = _video_id(ids)
        data = self._catalog_cached('detail:%s' % vod_id, lambda: self._api().detail(vod_id), 600).get('data')
        info = data.get('vod_info') if isinstance(data, dict) else None
        if not isinstance(info, dict):
            raise ValueError('详情数据格式无效')
        return {'list':[_build_play_groups(info)]}
    def _resolve_play(self, meta):
        deadline = time.monotonic()+_PARSE_DEADLINE
        origin = meta['u']
        headers = _merge_headers({'User-Agent':_API_USER_AGENT},meta.get('h'))
        failures = []
        def fail(reason):
            text = str(reason)[:160]
            if text not in failures:
                failures.append(text)
        def verified(play):
            remaining = deadline-time.monotonic()
            if remaining<=0: raise ValueError('解析达到总时限')
            merged = _merge_headers(headers,play.get('header'))
            url,kind = _probe_media(play['url'],merged,min(_PROBE_TIMEOUT,remaining))
            return {'parse':0,'playUrl':'','url':url,'header':merged,'type':kind,'format':'hls' if kind=='m3u8' else kind}
        secret = _is_true(meta.get('s'))
        apis = meta.get('p') or []
        if meta.get('m')!='parse' and _http_url(origin) and (_direct_url(origin) or not apis and not secret):
            try: return verified({'url':origin})
            except Exception as exc: fail(exc)
        if secret:
            try:
                reply = self._api().call('secret_parse_api_url',{'url':origin,'player_code':meta.get('c','')})
                play = _play_data(reply)
                if not play: raise ValueError('原生解析未返回有效媒体地址')
                return verified(play)
            except Exception as exc: fail(exc)
        for api in apis[:5]:
            remaining = deadline-time.monotonic()
            if remaining<=0: break
            try:
                target = _parser_target(api,origin)
                _,_,body,_ = _read_url(target,headers,min(_PARSE_TIMEOUT,remaining))
                play = _play_data(_parser_reply(body.decode('utf-8-sig'),target))
                if not play: raise ValueError('解析未返回有效媒体地址')
                return verified(play)
            except Exception as exc: fail(exc)
        if meta.get('m')=='parse' and _direct_url(origin):
            try: return verified({'url':origin})
            except Exception as exc: fail(exc)
        if not apis and not secret and _http_url(origin) and not _direct_url(origin):
            return {'parse':1,'playUrl':'','url':origin,'header':headers}
        raise ValueError('该线路当前未取得可验证的媒体，可切换其他线路。'+(' 最后错误：'+failures[-1] if failures else ''))
    def playerContent(self, flag, pid, vipFlags=None):
        if not isinstance(pid,str) or not pid.startswith(_PLAY_PREFIX):
            if not _direct_url(pid): raise ValueError('播放地址无效')
            return {'parse':0,'playUrl':'','url':pid,'header':{'User-Agent':_API_USER_AGENT}}
        meta = _unpack_play(pid)
        cache = self.__dict__.setdefault('_play_cache',{})
        saved = cache.get(pid)
        if saved and time.monotonic()-saved[0]<_PLAY_CACHE_TTL:
            return dict(saved[1],header=dict(saved[1]['header']))
        result = self._resolve_play(meta)
        if len(cache)>=_PLAY_CACHE_SIZE: cache.clear()
        cache[pid] = (time.monotonic(),dict(result,header=dict(result['header'])))
        return result
    def isVideoFormat(self,url): return isinstance(url,str) and (url.startswith(_PLAY_PREFIX) or _direct_url(url))
    def manualVideoCheck(self): return False
    def localProxy(self,param): return None
    def destroy(self):
        client = getattr(self,'client',None)
        if client is not None:
            try: client.close()
            except Exception: pass
        self.__dict__.pop('_catalog_cache',None)
        self.__dict__.pop('_play_cache',None)
