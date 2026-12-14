# -*- coding: utf-8 -*-
from base.spider import Spider as Base
import re, time, requests
from urllib.parse import quote, unquote


class Spider(Base):
    feeds = {
        'YueChan': 'https://raw.githubusercontent.com/YueChan/Live/refs/heads/main/GNTV.m3u',
        '范明明': 'https://cdn.jsdelivr.net/gh/fanmingming/live@refs/heads/main/tv/m3u/ipv6.m3u',
        '哔哩': 'https://sub.ottiptv.cc/bililive.m3u',
        '虎牙': 'https://sub.ottiptv.cc/huyayqk.m3u',
        '斗鱼': 'https://sub.ottiptv.cc/douyuyqk.m3u',
        'YY': 'https://sub.ottiptv.cc/yylunbo.m3u'
    }

    def getName(self): return '直播聚合'
    def init(self, extend=''): self.cache = {}
    def homeContent(self, filter=False):
        return {'class': [{'type_id': k, 'type_name': k} for k in self.feeds], 'filters': {}}

    def groups(self, key):
        if key not in self.feeds: return {}
        if not hasattr(self, 'cache'): self.cache = {}
        ts, old = self.cache.get(key, (0, {}))
        if time.time() - ts < 600: return old
        for attempt in range(2):
            try:
                r = requests.get(self.feeds[key], timeout=(5, 8))
                r.raise_for_status()
                break
            except requests.RequestException:
                if old: return old
                if attempt:
                    if key != 'YueChan': return {}
                    # 仅在列表无法下载时使用实测过的原列表频道快照。
                    snapshot = {'港台频道': [('TVB星河', 'https://cdn3.indevs.in/stream/live/tvbxh/', '')]}
                    self.cache[key] = time.time() - 540, snapshot
                    return snapshot
        out, name = {}, ''
        for line in r.content.decode('utf-8-sig', 'replace').splitlines():
            line = line.strip()
            if line.startswith('#EXTINF:'):
                attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', line))
                group = attrs.get('group-title') or '其他'
                name = re.sub('[#$]', ' ', line.partition(',')[2]).strip()
            elif name and line.startswith(('http://', 'https://')):
                if 'testvideo/' not in line:
                    out.setdefault(group, []).append((name, line, attrs.get('tvg-logo', '')))
                name = ''
        if out: self.cache[key] = time.time(), out
        return out or old

    def categoryContent(self, tid, pg, filter=False, extend=None):
        rows = [dict(vod_id=tid+'|'+g, vod_name=g, vod_pic=v[0][2], vod_remarks='%d 频道'%len(v))
                for g, v in self.groups(tid).items()]
        return dict(list=rows if int(pg)==1 else [], page=int(pg), pagecount=1, limit=len(rows), total=len(rows))

    def homeVideoContent(self): return {'list': self.categoryContent('YueChan', 1)['list']}

    def detailContent(self, ids):
        vid = ids[0] if isinstance(ids, (tuple, list)) else ids
        key, _, group = vid.partition('|')
        channels = self.groups(key).get(group)
        if not channels: return {'list': []}
        playlist = '#'.join(n+'$'+quote(u, safe='') for n,u,_ in channels)
        return {'list': [dict(vod_id=vid, vod_name=group, vod_pic=channels[0][2],
                              vod_play_from=key, vod_play_url=playlist)]}

    def playerContent(self, flag, id, vipFlags=None):
        return {'parse': 0, 'url': unquote(id), 'header': {}}

    def searchContent(self, key, quick=False, pg=1):
        return {'list': [v for v in self.homeVideoContent()['list'] if key in v['vod_name']]}

    def isVideoFormat(self, url): return True
    def manualVideoCheck(self): return False
    def destroy(self): pass
