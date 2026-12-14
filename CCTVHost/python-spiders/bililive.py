"""哔哩直播：公开推荐及房间号查询，选播时刷新临时地址。"""
import requests, re
from base.spider import Spider as Base

BASE = 'https://api.live.bilibili.com'
HEAD = {'User-Agent':'Mozilla/5.0', 'Referer':'https://live.bilibili.com/'}

def get(path, **params):
    r=requests.get(BASE+path,params=params,headers=HEAD,timeout=8)
    r.raise_for_status()
    j=r.json()
    if j.get('code')!=0: raise ValueError(j.get('message','直播接口异常'))
    return j['data']

def card(x):
    return dict(vod_id=str(x.get('roomid') or x['room_id']),vod_name=x['title'],
                vod_pic=x.get('cover') or x.get('user_cover') or x.get('keyframe',''),
                vod_remarks=' · '.join(filter(None,[x.get('area_v2_name') or x.get('area_name'),x.get('uname')])))

class Spider(Base):
    def init(self,extend=''): pass
    def getName(self): return '哔哩直播'
    def homeContent(self,filter=False):
        return {'class':[{'type_id':'live','type_name':'推荐直播'}],'filters':{}}
    def homeVideoContent(self): return {'list':self.categoryContent('live',1)['list']}
    def categoryContent(self,tid,pg,filter=False,extend=None):
        page=max(1,int(pg))
        d=get('/xlive/web-interface/v1/webMain/getMoreRecList',platform='web',page=page)
        rows=[card(x) for x in d.get('recommend_room_list') or d.get('list') or [] if x.get('roomid') and x.get('title')]
        more=int(bool(rows and d.get('has_more',True)))
        return dict(page=page,pagecount=page+more,limit=len(rows) or 12,total=0,list=rows)
    def detailContent(self,ids):
        rid=str(ids[0] if isinstance(ids,(list,tuple)) else ids)
        if not re.fullmatch(r'\d{1,15}',rid):return {'list':[]}
        x=get('/room/v1/Room/get_info',room_id=rid)
        v=card(x)
        if x.get('live_status')==1:
            v.update(vod_play_from='哔哩直播',vod_play_url='高清$'+v['vod_id'])
        else:v.update(vod_remarks='未开播',vod_play_from='',vod_play_url='')
        return {'list':[v]}
    def searchContent(self,key,quick=False,pg=1):
        if int(pg)!=1 or not str(key).strip().isdigit():return {'list':[]}
        try:return self.detailContent([str(key).strip()])
        except (ValueError,requests.RequestException):return {'list':[]}
    def playerContent(self,flag,pid,vipFlags=None):
        if not str(pid).isdigit():raise ValueError('房间号无效')
        d=get('/xlive/web-room/v2/index/getRoomPlayInfo',room_id=pid,protocol='0,1',format='0,1,2',codec='0',qn=400,platform='web',ptype=8)
        for s in ((d.get('playurl_info') or {}).get('playurl') or {}).get('stream',[]):
            for f in s.get('format',[]):
                if f['format_name']!='flv':continue
                for c in f['codec']:
                    if c['codec_name']!='avc':continue
                    for u in c['url_info']:
                        url=u['host']+c['base_url']+u['extra']
                        if url.startswith('https://'):return {'parse':0,'playUrl':'','url':url,'header':HEAD.copy(),'format':'flv'}
        raise ValueError('未开播或没有可用的 AVC 直播流')
    def isVideoFormat(self,url):return '.flv' in str(url)
    def manualVideoCheck(self):return False
    def localProxy(self,param):return None
    def destroy(self):pass
