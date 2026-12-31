#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
猫猫影视（com.ee4bc.maomao）· CCTVHost PythonSpider 播放适配
==========================================================
协议（已由 libapp.so 逆向 + 抓包已知明文对验证）：
  主 API : AES-128-CBC, key = MD5("1789023478216^~!@#[-com.ee4bc.maomao")
           POST /maomao.php/v7/logs, body = base64url(IV16 ‖ AES-CBC(json+PKCS7))
  解析源 : BBA/bt2、NBY、gf2、ace、mmt 返回 base64(RSA-1024 PKCS#1 v1.5, 128B/块)
           私钥由 Qfb.jbg 915 数字串按索引减常数还原为 PEM；
           covip 源直接返回明文 JSON m3u8。
  无第三方加密依赖（AES/RSA 均为纯 Python）；HTTP 优先 requests，回退 urllib。
"""
import base64
import hashlib
import json
import os
import re
import time

try:
    import requests
except ImportError:
    requests = None
import urllib.request
import urllib.parse

try:
    from base.spider import Spider as SpiderBase
except ImportError:
    class SpiderBase(object):
        def getCache(self, key): return None
        def setCache(self, key, value): return "fail"
        def delCache(self, key): return "fail"

HOST = "http://23.225.47.20:3211"
API = HOST + "/maomao.php/v7/logs"
HEADERS = {
    "version": "5.0.0",
    "version-number": "5000",
    "pk-id": "com.ee4bc.maomao",
    "build-time": "1789023478216",
    "user-agent": "Dart/3.13 (dart:io)",
    "platform": "ios",
    "platform-version": "Version 27.0.1 (Build 24A446)",
    "content-type": "text/plain",
}
S2 = "1789023478216" + "^~!@#[-" + "com.ee4bc.maomao"
AES_KEY = hashlib.md5(S2.encode()).digest()

# ===== 纯 Python AES-128-CBC（主协议） =====
_SBOX = bytes.fromhex(
 "637c777bf26b6fc53001672bfed7ab76ca82c97dfa5947f0add4a2af9ca472c0"
 "b7fd9326363ff7cc34a5e5f171d8311504c723c31896059a071280e2eb27b27"
 "509832c1a1b6e5aa0523bd6b329e32f8453d100ed20fcb15b6acbbe394a4c58c"
 "fd0efaafb434d338545f9027f503c9fa851a3408f929d38f5bcb6da2110fff3d"
 "2cd0c13ec5f974417c4a77e3d645d197360814fdc222a908846eeb814de5e0bd"
 "be0323a0a4906245cc2d3ac629195e479e7c8376d8dd54ea96c56f4ea657aae0"
 "8ba78252e1ca6b4c6e8dd741f4bbd8b8a703eb5664803f60e613557b986c11d"
 "9ee1f8981169d98e949b1e87e9ce5528df8ca1890dbfe6426841992d0fb054b"
 "b16")
_INV = [0]*256
for _i, _b in enumerate(_SBOX): _INV[_b] = _i
_RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36]

def _xt(a): return ((a << 1) ^ 0x1b) & 0xff if a & 0x80 else (a << 1)

def _mul(a, b):
    r = 0
    while b:
        if b & 1: r ^= a
        a = _xt(a); b >>= 1
    return r

def _expand(key):
    nk = len(key)//4
    w = [list(key[i:i+4]) for i in range(0, len(key), 4)]
    rc = 1
    for i in range(nk, 4*(nk+7)):
        t = w[i-1][:]
        if i % nk == 0:
            t = t[1:]+t[:1]; t = [_SBOX[b] for b in t]; t[0] ^= rc; rc = _xt(rc)
        elif nk > 6 and i % nk == 4:
            t = [_SBOX[b] for b in t]
        w.append([w[i-nk][j] ^ t[j] for j in range(4)])
    return w, nk+6

def _dec_block(blk, w, nr):
    s = [blk[i] ^ w[4*nr + i//4][i % 4] for i in range(16)]
    for rnd in range(nr-1, -1, -1):
        s = [s[0],s[13],s[10],s[7],s[4],s[1],s[14],s[11],s[8],s[5],s[2],s[15],s[12],s[9],s[6],s[3]]
        s = [_INV[b] for b in s]
        s = [s[i] ^ w[4*rnd + i//4][i % 4] for i in range(16)]
        if rnd > 0:
            ns = []
            for c in range(4):
                a = s[4*c:4*c+4]
                ns += [_mul(a[0],14)^_mul(a[1],11)^_mul(a[2],13)^_mul(a[3],9),
                       _mul(a[0],9)^_mul(a[1],14)^_mul(a[2],11)^_mul(a[3],13),
                       _mul(a[0],13)^_mul(a[1],9)^_mul(a[2],14)^_mul(a[3],11),
                       _mul(a[0],11)^_mul(a[1],13)^_mul(a[2],9)^_mul(a[3],14)]
            s = ns
    return bytes(s)

def _enc_block(blk, w, nr):
    # AddRoundKey(0)
    s = [blk[i] ^ w[i//4][i % 4] for i in range(16)]
    for rnd in range(1, nr+1):
        # SubBytes
        s = [_SBOX[b] for b in s]
        # ShiftRows (column-major)
        s = [s[0], s[5], s[10], s[15],
             s[4], s[9], s[14], s[3],
             s[8], s[13], s[2], s[7],
             s[12], s[1], s[6], s[11]]
        # MixColumns (skip final round)
        if rnd < nr:
            s2 = []
            for c in range(4):
                a = s[4*c:4*c+4]
                s2 += [_mul(a[0],2)^_mul(a[1],3)^a[2]^a[3],
                       a[0]^_mul(a[1],2)^_mul(a[2],3)^a[3],
                       a[0]^a[1]^_mul(a[2],2)^_mul(a[3],3),
                       _mul(a[0],3)^a[1]^a[2]^_mul(a[3],2)]
            s = s2
        # AddRoundKey(rnd)
        s = [s[i] ^ w[4*rnd + i//4][i % 4] for i in range(16)]
    return bytes(s)

_W, _NR = _expand(AES_KEY)

def cbc_encrypt(pt, iv):
    pt = bytearray(pt)
    pad = 16 - (len(pt) % 16)
    pt += bytes([pad]) * pad
    out, prev = bytearray(), iv
    for off in range(0, len(pt), 16):
        blk = bytes(x ^ y for x, y in zip(pt[off:off+16], prev))
        c = _enc_block(blk, _W, _NR)
        out += c; prev = c
    return bytes(out)

def cbc_decrypt(ct, iv):
    out, prev = bytearray(), iv
    for off in range(0, len(ct), 16):
        d = _dec_block(ct[off:off+16], _W, _NR)
        out += bytes(x ^ y for x, y in zip(d, prev)); prev = ct[off:off+16]
    return bytes(out)

# ---------- 协议层 ----------

def build_body(method, data):
    req = {"method": method, "data": dict(data, token=""), "csrf": int(time.time()*1000)}
    pt = json.dumps(req, ensure_ascii=False, separators=(",", ":")).encode()
    iv = os.urandom(16)
    return base64.urlsafe_b64encode(iv + cbc_encrypt(pt, iv)).decode().rstrip("=")

def salt_bytes(nums):
    out = bytearray()
    for i, v in enumerate(nums):
        k = 11 if i % 2 == 0 else (4 if i % 3 == 0 else (2 if i % 5 == 0 else 3))
        out.append((v - k) & 0xff)
    return bytes(out)

def decode_packet(resp):
    """三段密钥包 → (salt, json_text_or_bytes)"""
    m = "eGRkYXBwc2VjcmV0a2V5"
    i = resp.find(m)
    if i < 0:
        return None
    tail = resp[i+len(m):]
    pad = "=" * (-len(tail) % 4)
    L = int(base64.b64decode(tail + pad))
    seg0 = base64.b64decode(resp[:L] + "=" * (-L % 4)).decode()
    nums = [int(x) for x in re.findall(r"0x(\d+?)(?=0x|$)", seg0)]
    seg1 = base64.b64decode(resp[L:i] + "=" * (-(i-L) % 4))
    salt = salt_bytes(nums)
    big = salt + seg1
    plain = cbc_decrypt(big[16:], big[:16]) if len(big) % 16 == 0 else b""
    body = plain[len(salt):] if len(salt) < len(plain) else plain
    # PKCS7
    if body and 1 <= body[-1] <= 16 and body[-body[-1]:] == bytes([body[-1]]) * body[-1]:
        body = body[:-body[-1]]
    return salt, body

# ===== 纯 Python RSA-1024 / PKCS1v15（解析响应） =====
PEM_B64 = (
    "MIICdgIBADANBgkqhkiG9w0BAQEFAASCAmAwggJcAgEAAoGBAO9omsi+ys7fmBH3"
    "w1d0DfvRAQlj0wLB1BI3Xsb9WSiu4lEc1Me+XubnzTxaQPCBbnuZURerRrO981n9"
    "GhsQkDcWmtW+X1mpCllOWt8bbnWwKPsHqemRFxncDWE/d0nA9yrZn6nLVy/J7DJ3"
    "cVJlIs9bNLArqEiR8KVrAf1PNSLXAgMBAAECgYBGPn3z2q8s5cP7uaOSHFYiBZ/1"
    "PlniXDa6JY7ked9YJX/35qqz9LJps6evRpf5OTDOiRyXAkUbZedqBu5K9KArSGVy"
    "xp/Vym4b0siEVeM8qq9Gbf74lHPH+L+X/NmXemydwZHR1lU9PiLJVMsh8o6aAazk"
    "B8ijZcsNMyYZUSH36QJBAPvHq511Uz45lx5BtVSZClcUnqPRFSmNnRdjATikDzFT"
    "ObemnGJU3eL/7VIPWtjEj9LvGP/WyX6gyo1zKc8BRtUCQQDza9oFnSmMHPkvrll/"
    "zMxcy3FeOTW0hctBhdIMbBmjJJyhlfTmBOvxwm8I91F05ydkSZ1yLuLhAjLxbjqs"
    "2fD7AkB/KOHQvW+UTqu22ULGfiCNyFkyrSc9/EqphBQa0ijmJX1R9nCm7Ou/eLgY"
    "KK8eKW/l/WGn3IeZT4XdGJu185QdAkBthqmivQRktuSoP5qlllCdsCxiaPtxLoI2"
    "CTBpxnoCngab7g0zMiO3s/Sh5CYSo69lwHnHVrFe7M5fM2nTPHzhAkEAiJETUvYF"
    "wCVKNGTYMzUg7v3QblqYXB+IhzcU37sHZOn6a46V5eJDadavIvuEmoxJHWTybi+1"
    "ZkN7LeUUg4ylCw=="
)


def _tlv(buf, pos):
    tag = buf[pos]; pos += 1
    l = buf[pos]; pos += 1
    if l & 0x80:
        n = l & 0x7f
        l = int.from_bytes(buf[pos:pos+n], 'big')
        pos += n
    return tag, buf[pos:pos+l], pos + l


def _int(buf, pos):
    tag, val, pos = _tlv(buf, pos)
    assert tag == 0x02
    return int.from_bytes(val, 'big'), pos


def load_rsa():
    der = base64.b64decode(PEM_B64)
    tag, seq, _ = _tlv(der, 0)
    assert tag == 0x30
    p = 0
    _, p = _int(seq, p)                       # version
    tag, _alg, p = _tlv(seq, p)               # AlgorithmIdentifier
    assert tag == 0x30
    tag, inner, p = _tlv(seq, p)              # privateKey OCTET STRING
    assert tag == 0x04
    t, pkcs1, _ = _tlv(inner, 0)
    assert t == 0x30
    q = 0
    _, q = _int(pkcs1, q)                     # version
    n, q = _int(pkcs1, q)
    e, q = _int(pkcs1, q)
    d, q = _int(pkcs1, q)
    return n, e, d, len(n.to_bytes((n.bit_length()+7)//8, 'big'))


def decrypt_parse_b64(body):
    """输入 parse_api 的 base64 响应文本，输出解密后的 bytes（JSON）。"""
    import re
    s = re.sub(r'\s+', '', body)
    blob = base64.b64decode(s + '=' * (-len(s) % 4))
    n, e, d, ksize = load_rsa()
    out = bytearray()
    for i in range(0, len(blob), ksize):
        blk = blob[i:i+ksize]
        if len(blk) != ksize:
            continue
        c = int.from_bytes(blk, 'big')
        em = pow(c, d, n).to_bytes(ksize, 'big')
        if em[0] != 0 or em[1] != 2:
            raise ValueError('bad PKCS1v15 block')
        j = em.find(b'\x00', 2)
        if j < 0:
            raise ValueError('bad padding')
        out += em[j+1:]
    return bytes(out)

_PLAYER_ORDER = ("BBA", "bytedance", "Ksvideo", "Dong", "Ace", "mgtv", "youku", "mmt", "gf2", "covip", "NBY", "qsvip")
_FILTER_KEYS = ("class", "area", "lang", "year", "star", "director", "state", "version", "sort", "order")


class Spider(SpiderBase):
    def __init__(self):
        super(Spider, self).__init__()
        self.api = API
        self.timeout = 20
        self._details = {}
        self._nav_data = None
        self._session = requests.Session() if requests is not None else None

    def init(self, extend=""):
        opts = {}
        if isinstance(extend, dict):
            opts = extend
        elif extend:
            try:
                opts = json.loads(extend)
            except Exception:
                opts = {}
        host = opts.get("apiHost") or opts.get("host")
        if host:
            self.api = str(host).rstrip("/") + "/maomao.php/v7/logs"
        if opts.get("timeout"):
            try:
                self.timeout = max(5, min(60, int(opts["timeout"])))
            except Exception:
                pass
        return True

    def getName(self):
        return "猫猫影视"

    def isVideoFormat(self, url):
        low = (url or "").lower()
        return any(tok in low for tok in (".m3u8", ".mp4", ".flv", ".mkv", ".avi", ".ts", ".mpd"))

    def manualVideoCheck(self):
        return False

    # ---------- HTTP ----------

    def _http_post(self, url, body, headers):
        if self._session is not None:
            r = self._session.post(url, data=body.encode("utf-8"), headers=headers,
                                   timeout=self.timeout, verify=True)
            return r.status_code, r.text
        req = urllib.request.Request(url, data=body.encode("utf-8"), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")

    def _http_get(self, url, headers=None):
        hdrs = dict(headers or {})
        if self._session is not None:
            r = self._session.get(url, headers=hdrs, timeout=self.timeout, verify=True)
            return r.status_code, r.content
        req = urllib.request.Request(url, headers=hdrs)
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            return resp.status, resp.read()

    # ---------- 主协议 ----------

    def _call(self, method, data, retry=1):
        body = build_body(method, data)
        try:
            code, text = self._http_post(self.api, body, HEADERS)
        except Exception:
            if retry:
                time.sleep(0.4)
                return self._call(method, data, retry - 1)
            return {}
        t = (text or "").strip()
        if t[:1] in ("{", "["):
            try:
                return json.loads(t)
            except Exception:
                return {}
        if t.startswith("MHg") or "eGRkYXBwc2VjcmV0a2V5" in t:
            pkt = decode_packet(t)
            if pkt and pkt[1]:
                txt = pkt[1].decode("utf-8", "replace")
                i = txt.find('{"')
                if i >= 0:
                    try:
                        return json.loads(txt[i:])
                    except Exception:
                        pass
        return {}

    def _nav(self, refresh=False):
        if self._nav_data is None or refresh:
            j = self._call("nav", {})
            d = j.get("data")
            self._nav_data = d if isinstance(d, list) else []
        return self._nav_data

    def _vod_row(self, v):
        vid = v.get("vod_id") or v.get("id")
        return {
            "vod_id": vid,
            "vod_name": v.get("vod_name") or v.get("name") or "",
            "vod_pic": v.get("vod_pic") or v.get("pic") or "",
            "type_id": v.get("type_id"),
            "vod_remarks": v.get("vod_remarks") or v.get("remark") or "",
        }

    def _recommend_rows(self):
        j = self._call("index_recommend", {})
        d = j.get("data") or {}
        out, seen = [], set()
        for sec in (d.get("videos") or []):
            for v in (sec.get("vlist") or []):
                row = self._vod_row(v)
                if row["vod_id"] and row["vod_id"] not in seen:
                    seen.add(row["vod_id"])
                    out.append(row)
        return out

    def homeContent(self, filter=False):
        classes = [{"type_id": x.get("type_id"), "type_name": x.get("type_name")}
                   for x in self._nav() if isinstance(x, dict)]
        return {"class": classes, "list": self._recommend_rows()}

    def homeVideoContent(self):
        return {"list": self._recommend_rows()}

    def categoryContent(self, tid, pg=1, filter=False, extend=None):
        d = {"tid": str(tid), "pg": str(pg)}
        if isinstance(extend, dict):
            for k in _FILTER_KEYS:
                val = extend.get(k)
                if val:
                    d[k] = val
        j = self._call("video_list", d)
        rows = [self._vod_row(v) for v in (j.get("data") or []) if isinstance(v, dict)]
        try:
            limit = int(j.get("limit") or len(rows) or 20)
        except Exception:
            limit = len(rows) or 20
        try:
            total = int(j.get("total") or 0)
        except Exception:
            total = 0
        if not total:
            try:
                total = int(j.get("pagecount") or 1) * limit
            except Exception:
                total = 0
        return {
            "list": rows,
            "page": j.get("page") or int(pg),
            "pagecount": j.get("pagecount") or 1,
            "limit": limit,
            "total": total,
        }

    def searchContent(self, key, quick=False, pg=1):
        j = self._call("search", {"text": key, "pg": str(pg)})
        d = j.get("data")
        lst = d if isinstance(d, list) else []
        try:
            page = int(j.get("page") or int(pg))
        except Exception:
            page = int(pg) if str(pg).isdigit() else 1
        try:
            pagecount = int(j.get("pagecount") or 1)
        except Exception:
            pagecount = 1
        try:
            total = int(j.get("total") or 0)
        except Exception:
            total = 0
        try:
            limit = int(j.get("limit") or len(lst) or 20)
        except Exception:
            limit = 20
        return {"list": [self._vod_row(v) for v in lst if isinstance(v, dict)],
                "page": page, "pagecount": pagecount, "limit": limit, "total": total}

    def _detail(self, vid):
        key = str(vid)
        cached = self._details.get(key)
        if cached:
            return cached
        j = self._call("video_detail", {"id": int(vid), "sign_md5": "",
                                        "apk_path": "", "apk_length": 0})
        vi = ((j.get("data") or {}).get("vod_info")) or {}
        if vi:
            self._details[key] = vi
        return vi

    def _usable_players(self, vi):
        """有解析接口的线路全收；无解析接口但剧集 token 是官方网页直链的线路也保留（走 parse=1 嗅探）。"""
        out = []
        for p in (vi.get("vod_url_with_player") or []):
            if not (isinstance(p, dict) and p.get("url")):
                continue
            eps = [e for e in str(p.get("url") or "").split("#") if e]
            if not eps:
                continue
            if not p.get("parse_api"):
                if not any(e.partition("$")[2].strip().startswith(("http://", "https://")) for e in eps):
                    continue
            out.append(p)
        return out

    def detailContent(self, ids):
        vid = str(ids[0]) if ids else ""
        vi = self._detail(vid)
        players = self._usable_players(vi)
        from_names, from_urls = [], []
        for p in players:
            eps = [e for e in str(p.get("url") or "").split("#") if e]
            if not eps:
                continue
            code = str(p.get("code") or "")
            items = []
            for idx, ep in enumerate(eps, 1):
                label = ep.partition("$")[0].strip() or ("第%d集" % idx)
                label = label.replace("$", " ").replace("#", " ")
                items.append("%s$%s.%d" % (label, vid, idx))
            from_names.append(code)
            from_urls.append("#".join(items))
        if not from_names:
            from_names, from_urls = ["无"], ["no$%s.1" % vid]
        return {"list": [{
            "vod_id": vid,
            "vod_name": vi.get("vod_name") or "",
            "vod_pic": vi.get("vod_pic") or "",
            "vod_content": re.sub(r"\s+", " ", str(vi.get("vod_content") or "")).strip(),
            "vod_play_from": "$$$".join(from_names),
            "vod_play_url": "$$$".join(from_urls),
            "vod_remarks": vi.get("vod_remarks") or "",
            "vod_year": vi.get("vod_year") or "",
            "vod_area": vi.get("vod_area") or "",
            "vod_actor": vi.get("vod_actor") or "",
            "vod_director": vi.get("vod_director") or "",
        }]}

    # ---------- 播放解析 ----------

    @staticmethod
    def _parse_headers(raw):
        hdrs = {}
        for line in str(raw or "").splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                k, v = k.strip(), v.strip()
                if k and v and all(32 <= ord(c) < 127 for c in k):
                    hdrs[k] = v
        return hdrs

    def _resolve_player(self, p, ep_idx):
        eps = [e for e in str(p.get("url") or "").split("#") if e]
        if ep_idx < 1 or ep_idx > len(eps):
            return None
        token = eps[ep_idx - 1].partition("$")[2].strip()
        if not token or token.startswith(("http://", "https://")):
            # 直接是官方网页（qq/qiyi 等），非可播直链
            return None
        api = str(p.get("parse_api") or "").strip()
        if not api:
            return None
        hdrs = self._parse_headers(p.get("headers"))
        hdrs.setdefault("User-Agent", "dart")
        try:
            status, raw = self._http_get(api + token, hdrs)
        except Exception:
            return None
        if status >= 400 or not raw:
            return None
        text = raw.decode("utf-8", "replace").strip() if isinstance(raw, bytes) else str(raw).strip()
        if not text:
            return None
        obj = None
        if text.startswith("{"):
            try:
                obj = json.loads(text)
            except Exception:
                pass
        if obj is None:
            try:
                plain = decrypt_parse_b64(text)
                s = plain.decode("utf-8", "replace").strip()
                dec = json.JSONDecoder()
                pos = 0
                while pos < len(s):
                    while pos < len(s) and s[pos] not in "{[":
                        pos += 1
                    if pos >= len(s):
                        break
                    try:
                        obj, end = dec.raw_decode(s, pos)
                        if isinstance(obj, dict) and obj.get("url"):
                            break
                        pos = end
                    except Exception:
                        pos += 1
                if obj is None and s.startswith("{"):
                    obj = json.loads(s)
            except Exception:
                return None
        if not isinstance(obj, dict):
            return None
        url = str(obj.get("url") or "").strip()
        if not url.startswith(("http://", "https://")):
            return None
        low = url.lower()
        if ".m3u8" in low or str(obj.get("type") or "").lower() == "hls":
            fmt = "m3u8"
        elif ".mp4" in low or "video/" in str(obj.get("type") or "").lower():
            fmt = "mp4"
        else:
            fmt = "m3u8" if low.endswith("/") else "mp4"
        return {"parse": 0, "url": url, "format": fmt, "header": hdrs}

    def _relay_safe(self, url, header=None):
        """跳过 302 到私网/回环地址、以及分片是图片的假 HLS（NBY）。"""
        try:
            p = urllib.parse.urlsplit(url)
            hdrs = {"User-Agent": "Dart/3.13 (dart:io)"}
            if isinstance(header, dict):
                hdrs.update(header)
            if p.scheme != 'http':
                return True
            r = self._session.get(url, headers=hdrs, allow_redirects=False, timeout=6) if self._session else None
            if r is None:
                return True
            loc = r.headers.get('Location') or ''
            if r.status_code in (301, 302, 303, 307, 308) and loc:
                host = urllib.parse.urlsplit(urllib.parse.urljoin(url, loc)).hostname or ''
                try:
                    import ipaddress
                    ip = ipaddress.ip_address(host)
                    if ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_unspecified:
                        return False
                except ValueError:
                    if host.lower() in ('localhost',):
                        return False
            # 真 HLS 首分片应是 TS/fMP4，不能是 PNG/JPEG 伪装
            txt = r.text[:4096] if r.status_code < 400 else ''
            if txt.lstrip().startswith('#EXTM3U'):
                seg = next((l.strip() for l in txt.splitlines()
                            if l.strip() and not l.startswith('#') and l.strip().startswith('http')), None)
                if seg:
                    s = self._session.get(seg, headers=hdrs, timeout=6, stream=True) if self._session else None
                    if s is not None:
                        ct = (s.headers.get('Content-Type') or '').lower()
                        head = next(s.iter_content(16), b'')
                        s.close()
                        if 'image/' in ct or head.startswith((b'\x89PNG', b'\xff\xd8\xff', b'GIF8')):
                            return False
        except Exception:
            pass
        return True

    def playerContent(self, flag, id, vipFlags=None):
        vid, idx = "", 0
        try:
            vid, idx_str = str(id).split(".", 1)
            idx = int(idx_str)
        except Exception:
            return {"parse": 1, "url": ""}
        vi = self._detail(vid)
        players = self._usable_players(vi)
        wanted = str(flag or "")
        players.sort(key=lambda p: (0 if str(p.get("code")) == wanted else 1,
                                    _PLAYER_ORDER.index(str(p.get("code")))
                                    if str(p.get("code")) in _PLAYER_ORDER else 99))
        for p in players:
            got = self._resolve_player(p, idx)
            if not got or not self._relay_safe(got["url"], got.get("header")):
                continue
            # 快速存活检查：4xx/5xx 视为死链，自动换下一条线路
            if self._url_alive(got["url"], got.get("header")):
                return got
        # 解析线路全失败时，尝试 parse=1 网页嗅探（qiyi/qq/iqiyi 等官方页）
        for p in players:
            eps = [e for e in str(p.get("url") or "").split("#") if e]
            if idx < 1 or idx > len(eps):
                continue
            token = eps[idx - 1].partition("$")[2].strip()
            if token.startswith(("http://", "https://")):
                return {"parse": 1, "url": token, "format": "web", "header": ""}
        # 所有线路都失败时返回最后一个结果（保持兼容）
        for p in players:
            got = self._resolve_player(p, idx)
            if got and got.get("url"):
                return got
        return {"parse": 1, "url": ""}

    def _url_alive(self, url, header=None):
        """快速 Range 探测 URL 是否可访问（3 秒超时）。"""
        if not url or not url.startswith("http"):
            return False
        hdrs = {"User-Agent": "Dart/3.13 (dart:io)", "Range": "bytes=0-1023"}
        if isinstance(header, dict):
            hdrs.update(header)
        try:
            if self._session is not None:
                r = self._session.get(url, headers=hdrs, timeout=3, stream=True, allow_redirects=True)
            else:
                req = urllib.request.Request(url, headers=hdrs)
                r = urllib.request.urlopen(req, timeout=3)
            code = getattr(r, "status_code", getattr(r, "status", 200))
            if hasattr(r, "close"):
                try: r.close()
                except Exception: pass
            return code < 400
        except Exception:
            return False

    def localProxy(self, param):
        return None

    def destroy(self):
        if self._session is not None:
            try:
                self._session.close()
            except Exception:
                pass
