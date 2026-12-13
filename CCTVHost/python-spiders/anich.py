# -*- coding: utf-8 -*-
"""AniCh 动漫 · CCTVHost 单文件源（Python 3.8+，requests）。

接口（实测 2026-12-13）：
  GET {base}/bangumi/recommend?nsfw=false&res=true          JSON
  GET {base}/bangumi/latest?nsfw=false&res=true             protobuf
  GET {base}/bangumi/list?skip=0&res=true                   protobuf
  GET {base}/bangumi/search?keyword=&skip=0&nsfw=false&res=true  protobuf
  GET {base}/bangumi/detail/{id}                            JSON
  GET {base}/bangumi/episodes/{id}                          protobuf（field1 列表：2=集号,8=标题）
  GET {base}/vod/{id}/{sort}                                protobuf（field1 列表：1=URL(去第4字符base64url),4=说明,5=线路slug）
"""
import base64
import json
import time

import requests

try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

BASES = ['https://anich.sends.eu.org',
         'https://eo.api.anich.sends.eu.org.cdn.cloudflare.net']
UA = 'app.anich Android 1.5.23'
UA_PLAY = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
PAGE_SIZE = 30
CACHE = {}


def _varint(buf, pos):
    shift = 0
    value = 0
    while pos < len(buf) and shift <= 63:
        b = buf[pos]
        pos += 1
        value |= (b & 0x7f) << shift
        if not b & 0x80:
            return value, pos
        shift += 7
    raise ValueError('protobuf 截断')


def pb_fields(buf):
    """返回 {字段号: [值...]}；varint 存 int，其它存 bytes。"""
    out = {}
    pos = 0
    n = len(buf)
    while pos < n:
        key, pos = _varint(buf, pos)
        field, wire = key >> 3, key & 7
        if not field:
            raise ValueError('protobuf 字段无效')
        if wire == 0:
            value, pos = _varint(buf, pos)
        elif wire == 2:
            size, pos = _varint(buf, pos)
            if pos + size > n:
                raise ValueError('protobuf 截断')
            value = buf[pos:pos + size]
            pos += size
        elif wire == 1:
            value = buf[pos:pos + 8]
            pos += 8
        elif wire == 5:
            value = buf[pos:pos + 4]
            pos += 4
        else:
            raise ValueError('protobuf 类型不支持')
        out.setdefault(field, []).append(value)
    return out


def pb_text(msg, field):
    values = msg.get(field)
    if values and isinstance(values[0], (bytes, bytearray)):
        return bytes(values[0]).decode('utf-8', 'replace')
    return ''


def pb_int(msg, field):
    values = msg.get(field)
    return values[0] if values and isinstance(values[0], int) else 0


def _payload(data):
    """兼容 protobuf 二进制与 [10,161,...] 数字数组。"""
    if isinstance(data, (bytes, bytearray)):
        raw = bytes(data)
        head = raw.lstrip()[:1]
        if head == b'[':
            import json as _json
            return bytes(_json.loads(raw.decode('utf-8')))
        return raw
    if isinstance(data, list):
        return bytes(data)
    raise ValueError('无法识别的数据格式')


def pb_list(buf):
    return [pb_fields(x) for x in pb_fields(buf).get(1, []) if isinstance(x, (bytes, bytearray))]


def _b64url(text):
    raw = str(text or '')
    if len(raw) > 3:
        raw = raw[:3] + raw[4:]
    raw = raw.replace('-', '+').replace('_', '/')
    return base64.b64decode(raw + '=' * (-len(raw) % 4))


def _url(text):
    text = str(text or '').strip()
    return text if text.startswith(('http://', 'https://')) else ''


class Client(object):
    def __init__(self):
        self.index = 0
        self.session = requests.Session()

    def get(self, path, params=None, raw=False):
        errors = []
        for i in range(len(BASES)):
            idx = (self.index + i) % len(BASES)
            url = BASES[idx].rstrip('/') + path
            try:
                r = self.session.get(url, params=params or {},
                                     headers={'User-Agent': UA,
                                              'Accept': 'application/json, text/plain, */*'},
                                     timeout=12)
                if r.status_code != 200:
                    errors.append('%s HTTP %s' % (BASES[idx], r.status_code))
                    continue
                if raw:
                    data = r.content
                else:
                    data = r.json()
                if isinstance(data, dict) and data.get('error'):
                    errors.append('%s error' % BASES[idx])
                    continue
                self.index = idx
                return data
            except Exception as exc:
                errors.append('%s %s' % (BASES[idx], exc))
        raise RuntimeError('AniCh 上游不可用：' + '；'.join(errors[:2]))

    def feed(self, kind):
        cached = CACHE.get(kind)
        if cached and cached[0] > time.time():
            return cached[1]
        if kind == 'recommend':
            data = self.get('/bangumi/recommend', {'nsfw': 'false', 'res': 'true'})
            rows = []
            for section in (data.get('data') if isinstance(data, dict) else []) or []:
                for item in section.get('list') or []:
                    rows.append({'vod_id': str(item.get('id') or '').strip(),
                                 'vod_name': str(item.get('title') or '').strip(),
                                 'vod_pic': _url(item.get('image')),
                                 'vod_remarks': str(item.get('tagline') or '').strip()})
            rows = self._dedupe(rows)
        elif kind == 'latest':
            rows = self._cards(self.get('/bangumi/latest', {'nsfw': 'false', 'res': 'true'}, raw=True), True)
        else:
            rows = self._cards(self.get('/bangumi/list', {'skip': 0, 'res': 'true'}, raw=True), False)
        CACHE[kind] = (time.time() + 60, rows)
        return rows

    @staticmethod
    def _dedupe(rows):
        seen, out = set(), []
        for row in rows:
            if row['vod_id'] and row['vod_name'] and row['vod_id'] not in seen:
                seen.add(row['vod_id'])
                out.append(row)
        return out

    def _cards(self, buf, latest):
        rows = []
        for msg in pb_list(buf):
            vid = str(pb_int(msg, 2 if latest else 1) or '')
            name = pb_text(msg, 7 if latest else 2) or (pb_text(msg, 8) if latest else '')
            pic = _url(pb_text(msg, 6 if latest else 7))
            if latest:
                total = pb_int(msg, 3)
                remark = ('更新至%d话' % total) if total else ''
            else:
                remark = pb_text(msg, 8) or pb_text(msg, 5)
                if not remark and pb_int(msg, 4):
                    remark = '全%d话' % pb_int(msg, 4)
            rows.append({'vod_id': vid, 'vod_name': name.strip(), 'vod_pic': pic, 'vod_remarks': remark.strip()})
        return self._dedupe(rows)

    def episodes(self, vid):
        buf = _payload(self.get('/bangumi/episodes/%s' % vid, raw=True))
        eps, seen = [], set()
        for msg in pb_list(buf):
            sort = pb_int(msg, 2)
            if not sort or sort in seen:
                continue
            seen.add(sort)
            eps.append({'sort': sort, 'name': ('第%d集 %s' % (sort, pb_text(msg, 8))).strip()})
        eps.sort(key=lambda x: x['sort'])
        return eps

    def sources(self, vid, sort):
        buf = _payload(self.get('/vod/%s/%s' % (vid, sort)))
        out, seen = [], set()
        for msg in pb_list(buf):
            try:
                url = _url(_b64url(pb_text(msg, 1)).decode('utf-8', 'replace'))
            except Exception:
                url = ''
            slug = pb_text(msg, 5)
            if url and slug and url not in seen:
                seen.add(url)
                out.append({'url': url, 'slug': slug, 'caption': pb_text(msg, 4)})
        return out


def _token(obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return 'anich:' + base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')


def _untoken(text):
    if not isinstance(text, str) or not text.startswith('anich:') or len(text) > 2048:
        raise ValueError('播放 ID 无效')
    raw = text[6:]
    obj = json.loads(base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4)).decode('utf-8'))
    if not str(obj.get('id', '')).isdigit() or not isinstance(obj.get('sort'), int):
        raise ValueError('播放 ID 无效')
    return obj


class Spider(BaseSpider):
    def getName(self):
        return 'AniCh动漫'

    def init(self, extend=''):
        self.client = Client()

    def _api(self):
        if not hasattr(self, 'client'):
            self.client = Client()
        return self.client

    def homeContent(self, filter=False):
        return {'class': [{'type_id': 'recommend', 'type_name': '推荐'},
                          {'type_id': 'latest', 'type_name': '最近更新'},
                          {'type_id': 'catalog', 'type_name': '最新收录'}],
                'filters': {}, 'list': self._api().feed('recommend')[:PAGE_SIZE]}

    def homeVideoContent(self):
        return {'list': self._api().feed('recommend')[:PAGE_SIZE]}

    def categoryContent(self, tid, pg, filter=False, extend=None):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        rows = self._api().feed(str(tid or 'recommend'))
        return {'page': page, 'pagecount': max(1, (len(rows) + PAGE_SIZE - 1) // PAGE_SIZE),
                'limit': PAGE_SIZE, 'total': len(rows),
                'list': rows[(page - 1) * PAGE_SIZE:page * PAGE_SIZE]}

    def searchContent(self, key, quick=False, pg=1):
        page = max(1, int(pg) if str(pg).isdigit() else 1)
        key = str(key or '').strip()
        if not key:
            return {'page': page, 'pagecount': 1, 'limit': PAGE_SIZE, 'total': 0, 'list': []}
        buf = self._api().get('/bangumi/search', {'keyword': key, 'skip': 0,
                                                  'nsfw': 'false', 'res': 'true'}, raw=True)
        rows = self._api()._cards(buf, False)
        return {'page': page, 'pagecount': max(1, (len(rows) + PAGE_SIZE - 1) // PAGE_SIZE),
                'limit': PAGE_SIZE, 'total': len(rows),
                'list': rows[(page - 1) * PAGE_SIZE:page * PAGE_SIZE]}

    def detailContent(self, ids):
        vid = str(ids[0] if isinstance(ids, (list, tuple)) else ids).strip()
        if not vid.isdigit():
            raise ValueError('影片 ID 无效')
        info = self._api().get('/bangumi/detail/' + vid)
        if not isinstance(info, dict) or not info.get('title'):
            raise ValueError('AniCh 详情为空')
        eps = self._api().episodes(vid)
        slugs = []
        if eps:
            slugs = list(dict.fromkeys(x['slug'] for x in self._api().sources(vid, eps[0]['sort'])))
        names, groups = [], []
        for slug in slugs:
            names.append(slug.replace('$', ' ').replace('#', ' ').strip() or '线路')
            groups.append('#'.join('%s$%s' % (ep['name'], _token({'id': vid, 'sort': ep['sort'], 'slug': slug}))
                                   for ep in eps))
        year = ''
        airdate = info.get('airdate')
        if isinstance(airdate, (int, float)) and airdate > 0:
            year = str(time.gmtime(airdate / 1000).tm_year)
        vod = {'vod_id': vid,
               'vod_name': str(info.get('title') or '').strip(),
               'vod_pic': _url(info.get('image')),
               'vod_content': str(info.get('overview') or '').strip(),
               'vod_year': year,
               'vod_area': ' / '.join(info.get('region') or []) if isinstance(info.get('region'), list) else str(info.get('region') or ''),
               'type_name': ' / '.join(info.get('genres') or []) if isinstance(info.get('genres'), list) else '',
               'vod_remarks': ('全%s话' % info['episodes_total']) if info.get('episodes_total') else '',
               'vod_play_from': '$$$'.join(names), 'vod_play_url': '$$$'.join(groups)}
        return {'list': [vod]}

    def playerContent(self, flag, pid, vipFlags=None):
        obj = _untoken(pid)
        items = [x for x in self._api().sources(obj['id'], obj['sort']) if x['slug'] == obj['slug']]
        seen, urls = set(), []
        for item in items:
            if item['url'] not in seen:
                seen.add(item['url'])
                urls.append(item)
        if not urls:
            raise ValueError('当前集没有所选线路，请切换线路')
        return {'parse': 0, 'playUrl': '', 'url': urls[0]['url'],
                'header': {'User-Agent': UA_PLAY}}

    def isVideoFormat(self, url):
        return isinstance(url, str) and url.startswith(('http://', 'https://'))

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        pass
