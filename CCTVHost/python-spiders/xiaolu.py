from base.spider import Spider as Base
import time,secrets,hmac,json,re,base64,requests
from urllib.parse import quote,urljoin
from Crypto.Cipher import AES
from Crypto.Util.Padding import unpad

class Spider(Base):
    root='https://jar.td866181.com:5010'
    key=b'AD42F8897B035B7580E4FEF999857481'
    ua={'User-Agent':'okhttp/4.12.0'}
    def getName(self): return '小鹿'
    def init(self,extend=''):
        self.exp=0;self.cache={};self.probe={}
    def decode(self,s):
        if not isinstance(s,str):return s
        try:return json.loads(s)
        except ValueError:return json.loads(unpad(AES.new(self.key,AES.MODE_CBC,b'8866668865741258').decrypt(base64.b64decode(s)),16))
    def get(self,url,params=None,headers=None,timeout=12):
        r=requests.get(url,params=params,headers={**self.ua,'Accept':'application/json, text/plain, */*',**(headers or {})},timeout=timeout)
        r.raise_for_status();return self.decode(r.content.decode('utf-8-sig').strip())
    def ensure(self):
        if time.time()<self.exp:return
        p=dict(version='11000',channel='selfOperated',sign='a12f56de370c3882757939710bfc153a157353f27f5799f2d45f4e927f609823',ts=str(int(time.time())),nonce=secrets.token_hex(16))
        p['sig']=hmac.new(self.key,('v1|'+'|'.join(p.values())).encode(),'sha256').hexdigest()
        a=self.get(self.root+'/app-config/launch/json',p); d=a.get('data') or {}
        if a.get('code')!=0 or not d.get('access_granted'):raise PermissionError('未授权')
        self.api=(d.get('base_url') or self.root).rstrip('/');self.vod=self.api
        for k in ('rule_url','rule_url_backup'):
            if not d.get(k):continue
            try:
                rule=next(i for i in self.get(d[k])['data'] if str(i.get('ruleType'))=='1')
                self.vod=re.search(r'''\bHOST\s*=\s*['"]([^'"]+)''',rule.get('jsCode') or rule['code'])[1].rstrip('/')
                break
            except Exception:continue
        self.exp=time.time()+10800;self.cache.clear();self.probe.clear()
    def rows(self,a):
        for _ in range(3):
            a=self.decode(a)
            if isinstance(a,list):return a
            a=a.get('list') or a.get('data') or []
        return []
    def short(self,a):
        return [dict(vod_id=str(i.get('vod_id') or i.get('id')),vod_name=i.get('vod_name') or i.get('title',''),vod_pic=i.get('vod_pic') or i.get('pic',''),vod_remarks=i.get('vod_remarks') or i.get('overlay_2','')) for i in self.rows(a)]
    def homeContent(self,filter):
        self.ensure();return {'class':[dict(type_id=str(i['type_id']),type_name=i['type_name']) for i in self.rows(self.get(self.api+'/filter/nav'))]}
    def homeVideoContent(self):
        self.ensure();return {'list':self.short(self.get(self.api+'/film-recommend-model/select'))}
    def categoryContent(self,tid,pg,filter,extend):
        self.ensure();a=self.get(self.api+'/filter/qjvideo',dict(tid=tid,pg=pg,**(extend or {})))
        return dict(list=self.short(a),page=int(pg),pagecount=int(a.get('pagecount') or pg),limit=int(a.get('limit') or 24),total=int(a.get('total') or 0))
    def searchContent(self,key,quick=False,pg=1):
        self.ensure();return dict(list=self.short(self.get(self.vod+'/vod/search',dict(wd=key))) if int(pg)==1 else [],page=int(pg),pagecount=1)
    def info(self,vid):
        self.ensure()
        if vid not in self.cache:
            if len(self.cache)>=32:self.cache.clear();self.probe.clear()
            self.cache[vid]=self.rows(self.get(self.vod+'/vod/play',{'id':vid}))[0]
        return self.cache[vid]
    def _ok(self,u):
        if not isinstance(u,str) or not u.startswith(('http://','https://')):return False
        if 'videoUsableUrl' in u or re.search(r'\.(html?|php|aspx)(?:\?|$)',u,re.I):return False
        return True
    def _resolve(self,a,flag,raw,timeout=12):
        if self._ok(raw) and re.search(r'\.(mp4|m3u8)($|\?)|mime_type=video_mp4',raw,re.I):return ('direct',raw)
        parsers=self.decode(a.get('play_from_parsers') or [])
        fallback=''
        for name,ls in zip(a['vod_play_from'].split('$$$'),parsers):
            if name.strip()!=flag:continue
            for p in ls or []:
                try:
                    base=p['url'];s=quote(raw,safe='');u=base.replace('{url}',s) if '{url}' in base else base+s
                    if str(p.get('type') or 'json').lower()!='json':return ('parse1',u)
                    v=self.get(u,headers=p.get('header') or p.get('headers'),timeout=timeout)
                    for k in (p.get('jsonPlayUrl') or 'url').split('.'):v=v[k]
                    target=urljoin(u,v)
                    if isinstance(v,str) and v.strip() and target.startswith(('http://','https://')):
                        if self._ok(target):return ('direct',target)
                        if target.startswith(('http://','https://')):fallback=fallback or target
                except Exception:continue
        if raw.startswith(('http://','https://')):return ('parse1',fallback or raw)
        return ('dead','')
    def detailContent(self,ids):
        out=[]
        for vid in ids:
            vid=str(vid);a=self.info(vid);groups=[];rank={}
            for f,g in zip(a['vod_play_from'].split('$$$'),a['vod_play_url'].split('$$$')):
                eps=[];first_raw=''
                for ep in g.split('#'):
                    label,_,raw=ep.partition('$') if '$' in ep else ('播放','',ep)
                    if raw:
                        eps.append(label+'$'+vid+'@'+raw)
                        if not first_raw:first_raw=raw
                if eps:
                    flag=f.strip();groups.append((flag,'#'.join(eps)))
                    kind,url=self._resolve(a,flag,first_raw,5)
                    self.probe[(vid,flag,first_raw)]=(kind,url)
                    rank[flag]={'direct':0,'parse1':1,'dead':2}[kind]
            groups.sort(key=lambda x:rank[x[0]])
            item={k:v for k,v in a.items() if k.startswith('vod_') and isinstance(v,(str,int))}
            item.update(vod_id=vid,vod_play_from='$$$'.join(x for x,y in groups),vod_play_url='$$$'.join(y for x,y in groups));out.append(item)
        return {'list':out}
    def playerContent(self,flag,id,vipFlags):
        vid,_,raw=id.partition('@');a=self.info(vid)
        def result(u,p=0):return dict(url=u,header=self.ua,parse=p,playUrl='')
        hit=self.probe.get((vid,flag,raw))
        if hit:
            kind,url=hit
            if kind=='direct' and self._ok(url):return result(url)
            if kind=='parse1' and url.startswith(('http://','https://')):return result(url,1)
            if kind=='dead':return result('')
        kind,url=self._resolve(a,flag,raw,12)
        if kind=='direct':return result(url)
        if kind=='parse1':return result(url,1)
        return result('')
