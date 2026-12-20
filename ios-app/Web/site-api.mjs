// authorizationScope 标记权限类失败的层级：'account'=账号/凭据级（终止整轮
// 自动恢复），'line'=线路或票据级（只跳过该线，继续试其他线路），''=由
// 上层按错误文案回退判断。用于替代 recoverPlayback 里纯文本正则的误判。
export class ServiceError extends Error {constructor(message,code,scope){super(message);this.code=code;this.authorizationScope=scope||'';}}
export const canonicalQuery = params => Object.keys(params).sort().map(key=>key+'='+params[key]).join('&');
function validAPIOrigin(value){
  try{
    const url=new URL(value),host=url.hostname.replace(/^\[|\]$/g,'');
    return url.protocol==='https:'&&!url.username&&!url.password&&!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)&&!host.includes(':');
  }catch{return false;}
}
export function failureLabel(error){
  const code=error?.code;
  if(typeof code==='number'&&code>=100&&code<600)return 'HTTP '+code;
  if(error?.name==='AbortError')return '已取消';
  if(typeof code==='number'){
    switch(code){
      case -1001:return '超时';
      case -1003:return 'DNS 失败';
      case -1004:return '无法连接服务器';
      case -1005:return '连接中断';
      case -1009:return '无网络';
      case -1200:case -1202:return '证书错误';
      default:return '网络错误 '+code;
    }
  }
  if(typeof code==='string'&&code)return code;
  const message=String(error?.message||'').trim();
  if(/超时|timeout/i.test(message))return '超时';
  return message?message.slice(0,24):'连接失败';
}
const C=()=>{if(!globalThis.CryptoJS)throw Error('加密组件未加载');return globalThis.CryptoJS;};
const read=(storage,key,fallback)=>{try{return JSON.parse(storage.getItem(key))??fallback;}catch{return fallback;}};
export function decodeResponse(response,site){
  const crypto=C(),raw=crypto.enc.Base64.parse(response.bodyBase64),text=crypto.enc.Utf8;
  try{return JSON.parse(text.stringify(raw));}catch{}
  const entry=site.responseKeys.find(x=>x.index===1);if(!entry)throw new ServiceError('缺少数据解码配置');
  try {return JSON.parse(crypto.AES.decrypt({ciphertext:raw},crypto.enc.Utf8.parse(entry.key),{iv:crypto.enc.Utf8.parse(entry.iv),mode:crypto.mode.CBC,padding:crypto.pad.Pkcs7}).toString(text));}
  catch{throw new ServiceError('数据格式已变化，请更新站点适配配置');}
}
export function unwrap(data){
  if(data&&typeof data==='object'&&'code'in data){if(data.code&&data.code!==200&&data.code!=='200')throw new ServiceError(data.message||'服务拒绝了请求',data.code);return data.data;}
  return data;
}
export class SiteClient {
  constructor(site,transport,storage=globalThis.localStorage){
    this.site=site;this.transport=transport;this.storage=storage;this.key='sanyuan:'+site.id+':';this.bootstrapOriginKey=this.key+'bootstrapOrigin';
    this.device=read(storage,this.key+'device',null)||{id:globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.random()*16|0;return(c==='x'?n:(n&3|8)).toString(16);}),created:Date.now()};
    storage.setItem(this.key+'device',JSON.stringify(this.device));this.user=null;this.sessionLoaded=false;this.sessionKind="none";this.guestPending=null;this.vault=globalThis.NativeTransport?.vault;this.config=null;this.health=[];this.preferred={};this.badOrigins=new Map();this.cooldownUntil=0;
    for(const kind of ['cache','logic']){const saved=storage.getItem(this.key+'apiOrigin:'+kind);if(saved)this.preferred[kind]=saved;}
  }
  rateLimitRemainingMs(){return Math.max(0,(Number(this.cooldownUntil)||0)-Date.now());}
  buildRequest(base,path,params={},method='get'){
    const site=this.site,user=this.user,timestamp=Date.now(),get=method.toLowerCase()==='get';
    const data=get?{os:'webapp',appId:site.appId,userLevel:String(user?.level||0),...params}:params;
    const userId=user?.id,session='appId='+site.appId+'&deviceCreatedAt='+this.device.created+'&deviceId='+this.device.id+'&st=2'+(userId?'&userId='+userId:'');
    const sign=C().HmacSHA1(method+'|'+path+'|'+(get?canonicalQuery(data):'')+'|'+timestamp+'|'+session+'|',site.signKey).toString(C().enc.Hex);
    const headers={os:'webapp',appId:site.appId,appVersion:site.version,package:site.appId,channelId:'c1',deviceId:this.device.id,deviceCreatedAt:String(this.device.created),st:'2',ts:String(timestamp),sign,Referer:site.origin+'/'};
    if(userId&&user.token){headers.userId=String(userId);headers['x-token']=user.token;}
    const url=new URL(path,base);if(get)for(const [key,value]of Object.entries(data))url.searchParams.set(key,String(value));
    if(!get)headers['Content-Type']='application/json';
    if(path==='/user/anonymous'||path==='/user/loginAccount')headers.apiVer='v2';
    return {url:url.href,method:method.toUpperCase(),headers,...(!get?{body:JSON.stringify(data)}:{})};
  }
  async requestAt(base,path,params={},method='get',signal){
    const response=await this.transport({...this.buildRequest(base,path,params,method),signal});
    let data;try{data=decodeResponse(response,this.site);}catch(error){if(response.status<200||response.status>=300)throw new ServiceError('线路返回 HTTP '+response.status,response.status);throw error;}
    if(response.status<200||response.status>=300)throw new ServiceError(data.message||'请求失败：HTTP '+response.status,data.code||response.status);
    return unwrap(data);
  }
  bootstrapOrigins(){
    const list=[this.site.origin,...(this.site.bootstrapOrigins||[])];
    return [...new Set(list.filter(origin=>{
      try{
        const url=new URL(origin),allowed=url.protocol==='https:'||(this.site.allowInsecureOrigin===true&&url.protocol==='http:');
        return allowed&&url.origin===origin&&url.pathname==='/'&&!url.search&&!url.hash;
      }catch{return false;}
    }))];
  }
  apiOrigins(kind){return [...new Set((this.config?.urls?.[kind]||[]).filter(validAPIOrigin))];}
  setPreferredAPIOrigin(kind,origin){
    if(!['cache','logic'].includes(kind)||!this.apiOrigins(kind).includes(origin))throw new ServiceError('此数据线路不属于当前片源');
    this.preferred[kind]=origin;this.storage.setItem(this.key+'apiOrigin:'+kind,origin);return origin;
  }
  preferredAPIOrigin(kind){
    const configured=this.apiOrigins(kind),saved=this.storage.getItem(this.key+'apiOrigin:'+kind);
    return [this.preferred[kind],saved].find(origin=>configured.includes(origin))||'';
  }
  setBootstrapOrigin(origin){
    if(!this.bootstrapOrigins().includes(origin))throw new ServiceError('此启动入口不属于当前片源');
    this.storage.setItem(this.bootstrapOriginKey,origin);return origin;
  }
  async useBootstrapOrigin(origin,signal){
    this.setBootstrapOrigin(origin);const previous=this.config;this.config=null;
    try{return await this.bootstrap(signal);}catch(error){this.config=previous;throw error;}
  }
  async probeBootstrapOrigin(origin,signal){
    if(!this.bootstrapOrigins().includes(origin))throw new ServiceError('此启动入口不属于当前片源');
    const start=Date.now(),config=await this.requestAt(origin,'/config/prod/appInit.html',{},'GET',signal);
    if(!Array.isArray(config?.urls?.cache)||!Array.isArray(config?.urls?.logic))throw new ServiceError('站点初始化数据格式已变化');
    const ms=Date.now()-start;this.recordHealth(origin,'bootstrap',ms,true);return {ms,config};
  }
  async bootstrap(signal){
    await this.restoreSession();
    const origins=this.bootstrapOrigins(),preferred=this.storage.getItem(this.bootstrapOriginKey);
    const candidates=preferred&&origins.includes(preferred)?[preferred,...origins.filter(origin=>origin!==preferred)]:origins;
    let last;
    for(const origin of candidates){
      if(signal?.aborted)throw new DOMException('请求取消','AbortError');
      const start=Date.now(),controller=new AbortController();let timedOut=false,timer,removeAbort=()=>{};
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{timedOut=true;controller.abort();reject(new Error('站点启动配置请求超时'));},7000);});
      const aborted=signal?new Promise((_,reject)=>{
        const abort=()=>{controller.abort();reject(new DOMException('请求取消','AbortError'));};
        if(signal.aborted)abort();else{signal.addEventListener('abort',abort,{once:true});removeAbort=()=>signal.removeEventListener('abort',abort);}
      }):new Promise(()=>{});
      try{
        const config=await Promise.race([this.requestAt(origin,'/config/prod/appInit.html',{},'GET',controller.signal),timeout,aborted]);
        if(!Array.isArray(config?.urls?.cache)||!Array.isArray(config?.urls?.logic))throw new ServiceError('站点初始化数据格式已变化');
        this.config=config;this.storage.setItem(this.bootstrapOriginKey,origin);this.recordHealth(origin,'bootstrap',Date.now()-start,true);return config;
      }catch(error){
        if(signal?.aborted||(error.name==='AbortError'&&!timedOut))throw error;
        if(error instanceof ServiceError&&error.code&&!(typeof error.code==='number'&&error.code>=500&&error.code<=599))throw error;
        this.recordHealth(origin,'bootstrap',Date.now()-start,false,error);last=error;
      }finally{clearTimeout(timer);removeAbort();}
    }
    throw last||new ServiceError('没有可用启动入口');
  }
  async restoreSession(){
    if(!this.sessionLoad)this.sessionLoad=(async()=>{try{if(this.vault){const saved=await this.vault.get(this.site.id);this.user=saved?.schema===1?saved.user:saved;this.sessionKind=saved?.schema===1?saved.kind:this.user&&['bindLogin','bindPhone','bindEmail','bindAccount'].every(k=>this.user[k]===false||this.user[k]===0)?'guest':this.user?'account':'none';}}catch{this.sessionWarning='会话仅在本次使用期间有效';}this.sessionLoaded=true;})();
    await this.sessionLoad;
  }
  async saveSession(kind){
    this.sessionKind=kind;
    if(this.vault)try{await this.vault.put(this.site.id,{schema:1,kind,user:this.user});}catch{this.sessionWarning='会话未能保存，本次仍可正常使用';}
  }
  async ensureSession(signal){
    if(!this.config)await this.bootstrap(signal);else await this.restoreSession();
    if(!this.user?.id||!this.user?.token){
      if(!this.guestPending)this.guestPending=this.anonymous().finally(()=>{this.guestPending=null;});
      await this.guestPending;
    }
    if(signal?.aborted)throw new DOMException('请求取消','AbortError');
    return this.user;
  }
  async sessionRequest(path,params,signal){
    await this.ensureSession(signal);const user=this.user;
    try{return await this.request(path,params,'logic',signal);}
    catch(error){
      // Only renew a known guest session once; never replace an account or retry VIP denials.
      if(Number(error.code)!==40401||this.sessionKind!=='guest'||this.user!==user)throw error;
      this.user=null;await this.ensureSession(signal);
      return this.request(path,params,'logic',signal);
    }
  }
  async request(path,params={},kind='cache',signal,method='get'){
    if(!this.config)await this.bootstrap(signal);
    const configured=this.apiOrigins(kind),persisted=this.storage.getItem(this.key+'apiOrigin:'+kind);
    const ordered=[...new Set([this.preferred[kind],persisted,...configured].filter(base=>configured.includes(base)))];
    const now=Date.now(),healthy=ordered.filter(base=>(this.badOrigins.get(base)||0)<=now);
    const bases=healthy.length?healthy:ordered;
    let last;
    for(const base of bases){
      if(signal?.aborted)throw new DOMException('请求取消','AbortError');
      const start=Date.now(),multi=bases.length>1,controller=multi?new AbortController():null;
      let timedOut=false,timer,removeAbort=()=>{};
      if(multi&&signal){
        const abort=()=>controller.abort();
        if(signal.aborted)throw new DOMException('请求取消','AbortError');
        signal.addEventListener('abort',abort,{once:true});
        removeAbort=()=>signal.removeEventListener('abort',abort);
      }
      if(multi)timer=setTimeout(()=>{timedOut=true;controller.abort();},10000);
      try{
        const result=await this.requestAt(base,path,params,method,multi?controller.signal:signal);
        this.preferred[kind]=base;this.storage.setItem(this.key+'apiOrigin:'+kind,base);this.badOrigins.delete(base);this.recordHealth(base,kind,Date.now()-start,true);return result;
      }catch(error){
        if(signal?.aborted||(error.name==='AbortError'&&!timedOut))throw error;
        const failure=timedOut?Object.assign(new Error('数据线路请求超时'),{code:-1001}):error;
        this.recordHealth(base,kind,Date.now()-start,false,failure);last=failure;
        // Authentication, payment and other business denials are not line failures.
        if(failure instanceof ServiceError&&failure.code&&!(typeof failure.code==='number'&&failure.code>=500&&failure.code<=599))throw failure;
        this.badOrigins.set(base,Date.now()+60000);
      }finally{if(timer)clearTimeout(timer);removeAbort();}
    }
    throw last||new ServiceError('没有可用数据线路');
  }
  recordHealth(url,kind,ms,ok,error){this.health=this.health.filter(x=>!(x.url===url&&x.kind===kind));const entry={url,kind,ms,ok};if(!ok){entry.code=error?.code??null;entry.error=failureLabel(error);}this.health.push(entry);}
  home(signal){return this.request('/v5/vod/home.capi',{},'cache',signal);}
  channel(channelId,filters={},next='page=1',signal){return this.request('/vod/channel/list.capi',{channelId,category:'',sort:'3',area:'',year:'',language:'',...filters,next},'cache',signal);}
  collection(route,next='page=1',signal){
    const endpoints={topic:['/v2/vod/specialTopic/vods.capi','specialTopicId'],topics:['/vod/specialTopic/categoryTopics.capi','topicCategoryId'],timeline:['/vod/timeline.capi','timelineId']},entry=endpoints[route?.kind];
    if(!entry||!/^\d+$/.test(String(route.id)))throw new ServiceError('无效栏目');
    return this.request(entry[0],{[entry[1]]:route.id,next},'cache',signal);
  }
  search(k,next='page=1',signal){return this.sessionRequest('/vod/search/query',{k,type:'title',channelId:0,next},signal);}
  detail(id,signal){return this.request('/v2/vod/detail.capi',{vodId:id},'cache',signal);}
  episodes(id,source,signal){return this.request('/v2/vod/episodes.capi',{vodId:id,siteId:source.siteId,episodeVodId:source.episodeVodId||0},'cache',signal);}
  play(params,signal){return this.sessionRequest('/vod/episodePlayUrl',params,signal);}
  async login(account,password,signal){const user=await this.request('/user/loginAccount',{account,password},'logic',signal,'post');this.user=user;await this.saveSession('account');return user;}
  async logout(){this.user=null;this.sessionKind='none';if(this.vault)await this.vault.remove(this.site.id);}
  async anonymous(signal){this.user=await this.request('/user/anonymous',{},'logic',signal,'post');await this.saveSession('guest');return this.user;}
  discoveryProfile(){return {timeline:true,timelineTab:'0',sectionTab:null,tabs:[{id:'0',name:'上映表',mode:'timeline'},{id:'1',name:'Netflix',mode:'netflix'},{id:'2',name:'专题',mode:'topics'},{id:'3',name:'排行榜',mode:'ranking'}]};}
}
