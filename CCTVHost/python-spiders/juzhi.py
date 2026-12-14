from base.spider import Spider as Base
import secrets,time,json,requests,re,string
from base64 import b64encode,b64decode
from Crypto.Cipher import AES,PKCS1_v1_5
from Crypto.PublicKey import RSA
from Crypto.Util.Padding import pad
from urllib.parse import quote

PUB='MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCr8SzZhjYy+rsya1K09t8d2K50pWFoBkgUqMpKOiW+3IEVKd4eTdvg9RSOjQ82kypL6R9BnsmrS1V8s4PVDwjQbUtYhTPPC9Hz16qY7rpD6m0d2vr09/UpWQ5uOy9PR0QTrsioveZ+DIe9jc3C+zBCu/kZSY/R8stwJoiitki3gwIDAQAB'
SAFE=b'OC1A06E197EF10CF3F6058CA7A803B5E'
PKG='com.exxammpea.a1'

def enc(k,msg):return b64encode(AES.new(k,AES.MODE_ECB).encrypt(pad(msg.encode(),16))).decode()
def rsa(pub,msg):return b64encode(PKCS1_v1_5.new(RSA.import_key(b64decode(pub))).encrypt(msg.encode())).decode()
def rand(n=16):return ''.join(secrets.SystemRandom().sample(string.ascii_letters+string.digits,n-1))+'='
def ms():return int(time.time()*1000)
def var(n):
    out=bytearray()
    while n>=128:out.append(128|n&127);n>>=7
    out.append(n);return bytes(out)
def field(i,v):
    if isinstance(v,int):return var(i*8)+var(v)
    b=v.encode();return var(i*8+2)+var(len(b))+b

def pb(b):
    i=0
    def get():
        nonlocal i
        n=0
        for shift in range(0,70,7):
            a=b[i];i+=1;n|=(a&127)<<shift
            if a<128:return n
        raise ValueError('invalid varint')
    while i<len(b):
        k,w=divmod(get(),8)
        if w==0:yield k,get()
        elif w==2:
            n=get();yield k,b[i:i+n];i+=n
        elif w in (1,5):i+=8 if w==1 else 4
        else:break

def text(v):return v.decode(errors='replace') if isinstance(v,bytes) else str(v)
def pic(b):
    return next((text(v) for _,v in pb(b) if isinstance(v,bytes) and v.startswith(b'http')),'')

class Spider(Base):
    ua={'User-Agent':'okhttp/3.12.1'}
    def getName(self):return '橘汁'
    def init(self,extend=''):
        self.uid=secrets.token_hex(8).upper();self.pub=None
        s='6457E81AF1F6D3BC229E33ED60F248A5######8350E6AAEC7A4D8A174377892B4364CFA2066B85~~~~~~'+PKG+'>>>+++3026'
        v=b64encode(enc(b'11GK2we32144LO&hilUITB)FMd1khdaF',s).encode());self.code=(v[:16]+v[-16:]).upper()
    def post(self,path,body,extra):
        h=dict(plat='tv',vOs='16',_vOsCode='36',vApp='3026',vName='3.0.2.6',pkg=PKG,appName=quote('橘汁'),udid=self.uid,uuid=self.uid,chid='10000',androidID=self.uid,net='1',young=0,tenantId='*',v=1,device=0,lang='zh',country='CN',cpu='arm64-v8a');h.update(extra)
        mime='application/x-protobuf';headers={**self.ua,'Content-Type':mime,'Accept':mime,'Cache-Control':'no-cache','publicParams':json.dumps(h,separators=(',',':'))}
        r=requests.post('https://gdsaj.hzhcbkj.cn/api/'+path,data=body,headers=headers,timeout=15);r.raise_for_status()
        return dict(pb(r.content))
    def api(self,path,q):
        if not self.pub:
            t=ms();r=rand();sign=rsa(PUB,str(t)+r)
            zone=self.post('v5/find/app/zone',field(1,t)+field(2,sign)+field(3,r)+field(4,r)+field(5,r),{})
            if 3 not in zone:return b''
            parts=dict(pb(zone[3]));self.pub=b''.join(parts[i] for i in (1,2,4,5))
        t=ms();r=rand();v=enc(self.code,q+str(t))
        data=field(1,r+v[:4])+field(2,v[4:])+field(3,rand(20))+field(4,t)+field(5,r)
        t=ms();r=rand();z=enc(SAFE,str(t)+r)
        h=dict(cpuId='',facturer='OnePlus',resolution='1080x2256',mac='02%3A00%3A00%3A00%3A00',sig=rsa(self.pub,str(t)+r+'3026'),abid='7470',model='PJX110',dpi='480',random_str=r,brand='OnePlus',timestamp=t,density='3.0',carrier=quote('联通'),sig2=z[:8],sig3=z[8:])
        a=self.post('proto/v5/'+path,data,h)
        return a.get(3,b'') if a.get(1)==200 else b''
    def homeContent(self,filter):return {'class':[dict(type_id=str(k),type_name=v) for k,v in enumerate(['电影','剧集','综艺','动漫','短剧'],20)]}
    def rows(self,path,q,pg):
        items=[]
        for k,v in pb(self.api('drama/'+path,q)):
            if not isinstance(v,bytes):continue
            try:
                d=dict(pb(v))
                if not isinstance(d.get(3),int) or not d.get(5):continue
                items.append(dict(vod_id=str(d[3]),vod_name=text(d[5]),vod_pic=pic(d.get(2,b'')),vod_remarks=text(d.get(13,''))))
            except (ValueError,IndexError,TypeError):continue
        return dict(list=items,page=int(pg),pagecount=int(pg)+int(len(items)>=24),limit=24,total=len(items))
    def homeVideoContent(self):return self.rows('category','page=1&pagesize=24',1)
    def categoryContent(self,tid,pg,filter,extend):
        return self.rows('category',f'pagesize=24&typeId1={tid}&page={pg}&vodOrderBy=&vodArea=&vodLang=&vodClass=&vodYear=',pg)
    def searchContent(self,key,quick=False,pg=1):return self.rows('search',f'page={pg}&pagesize=24&searchKeys={key}',pg)
    def detailContent(self,ids):
        vid=str(ids[0]);vod={'vod_id':vid};groups={}
        fields={9:'name',1:'area',6:'content',12:'director',25:'actor',18:'year',26:'remarks',28:'note'}
        for k,v in pb(self.api('drama/getDetail','id='+vid)):
            if k in fields:vod['vod_'+fields[k]]=re.sub('<[^>]+>','',text(v))
            if k==2:vod['vod_pic']=pic(v)
            if k!=29:continue
            d={a:text(b) for a,b in pb(v) if isinstance(b,bytes)}
            if not d.get(4):continue
            name=d.get(10) or d.get(9) or '正片';label=d.get(2) or d.get(3) or '正片'
            pid=b64encode(json.dumps([name,d.get(9,''),d[4]]).encode()).decode()
            groups.setdefault(name,[]).append(label+'$'+pid)
        names=sorted(groups,key=lambda f:(0 if f=='自建4K-4' else 1 if f.startswith('自建4K') else 2,f))
        vod.update(vod_play_from='$$$'.join(names),vod_play_url='$$$'.join('#'.join(groups[n]) for n in names))
        return {'list':[vod] if groups else []}
    def playerContent(self,flag,id,vipFlags):
        name,source,url=json.loads(b64decode(id))
        if name!=flag:return dict(parse=0,url='')
        if not re.search(r'\.(mp4|m3u8|flv|mkv|avi|ts|mov|mpd|m4a|wmv)(\?.*)?$',url,re.I):
            data=self.api('videoUsableUrl','vodPlayFrom='+quote(source,safe='')+'&playUrl='+quote(url,safe=''))
            url=next((text(v) for k,v in pb(data) if k==1 and text(v).startswith(('https://','http://'))),'')
        return dict(parse=0,url=url if url.startswith(('https://','http://')) else '',header=self.ua,playUrl='')
