// 洛雪TV adapter for CCTVHost (joeshu.luoxue).
// TMDB recommendation frontend observed on tv.lxyy.club, 2026-11-13.
// - Lists/search/detail go through the site's own TMDB proxy:
//   GET /api/tmdb.php?path=<endpoint>&api_key=server-configured&language=zh-CN&page=<n>
//   (the api_key is server-configured; the site sends the literal value
//   "server-configured". `path` must be a separate query param, not URL-encoded
//   into one value. Verified endpoints: trending/all/day, discover/movie,
//   discover/tv, search/multi, movie/<id>, tv/<id>. search/movie is rejected
//   with 400 "TMDB 请求路径无效", use search/multi instead.)
// - Posters: https://image.tmdb.org/t/p/w500 + poster_path.
// Playback: the site's own player resolves a title through its configured
// collection sources (/api/proxy.php?action=search&wd=<title> lists every
// source's match; action=detail&source=<src>&id=<id> returns the episode
// list). Sources mj/jl/fy/360zy/dytt/ik/md return direct m3u8 URLs, so
// resolveResource replays that flow and returns the direct link (parse=0).
// Only the qilin source returns official platform page URLs (v.qq.com etc.),
// which need the site's json-player grant flow; those are skipped here —
// if no direct-link source has the title, resolveResource throws a clear
// error instead of fabricating a play URL. Verified 2026-12-13: mj 仙逆
// episode 1 m3u8 returns a real #EXTM3U playlist (HTTP 200).
var Source={id:'luoxue',name:'洛雪TV',origin:'https://tv.lxyy.club'};
var CCTVHostMetadata={id:'joeshu.'+Source.id,title:'洛雪TV',author:'joeshu',site:Source.origin,version:'0.2.0',requiredVersion:'0.0.1',description:'洛雪TV：TMDB 推荐片单与详情；播放经站内采集源（mj/jl 等）取直链 m3u8，官采源仅有平台页地址时无法播放。',detailCacheDuration:0,
 modules:[{id:'home',title:'首页推荐',functionName:'loadHome',cacheDuration:300,params:[]},
 {id:'catalog',title:'分类片库',functionName:'loadCatalog',cacheDuration:60,params:[{name:'channelId',title:'分类',type:'enumeration',value:'movie',enumOptions:[{title:'电影',value:'movie'},{title:'剧集',value:'tv'}]},{name:'page',title:'页码',type:'page',value:'1'}]},
 {id:'searchList',title:'搜索影片',functionName:'search',cacheDuration:0,params:[{name:'keyword',title:'片名',type:'input',description:'例如：仙逆、凡人修仙传'},{name:'page',title:'页码',type:'page',value:'1'}]},
 {id:'resolveResource',title:'播放线路',type:'stream',functionName:'resolveResource',cacheDuration:0,params:[]}],
 search:{title:'洛雪TV搜索',functionName:'search',params:[{name:'keyword',title:'片名',type:'input'},{name:'page',title:'页码',type:'page',value:'1'}]}};
var LxSite=Source.origin;
var LxImg='https://image.tmdb.org/t/p/w500';
var LxUA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
function lxText(s){return String(s==null?'':s).replace(/<[^>]*>/g,'').trim();}
function lxCover(path){if(!path)return '';path=String(path);if(/^https?:\/\//.test(path))return path;if(path.charAt(0)!=='/')path='/'+path;return LxImg+path;}
function lxVodLink(media,id){return LxSite+'/__cctvhost__/luoxue/vod?media='+encodeURIComponent(media)+'&id='+encodeURIComponent(String(id));}
function lxEpLink(media,id,ep,off){var u=LxSite+'/__cctvhost__/luoxue/episode?media='+encodeURIComponent(media)+'&id='+encodeURIComponent(String(id))+'&ep='+encodeURIComponent(String(ep));if(off)u+='&off='+encodeURIComponent(String(off));return u;}
function lxPage(p){var n=Number(p||1);if(!Number.isSafeInteger(n)||n<1||n>500)throw new Error('页码无效');return n;}
async function lxGet(path,page){
 var url=LxSite+'/api/tmdb.php?path='+encodeURIComponent(path)+'&api_key=server-configured&language=zh-CN';
 if(page)url+='&page='+page;
 var r=await CCTVHttp.get(url,{headers:{Accept:'application/json, text/plain, */*','User-Agent':LxUA}});
 var status=r.statusCode||r.status;
 if(status!==200)throw new Error('洛雪TV 接口暂不可用（HTTP '+status+'）');
 var d=r.data;
 if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){throw new Error('洛雪TV 返回了无效数据');}}
 if(!d||d.success===false)throw new Error('洛雪TV 请求被拒绝：'+lxText(d&&d.message||''));
 return d;
}
function lxMediaType(item){return item&&item.media_type==='tv'?'tv':'movie';}
function lxCard(item){
 if(!item||!item.id||!(item.title||item.name))throw new Error('洛雪TV 影片数据不完整');
 var media=lxMediaType(item);
 var labels=[];
 labels.push({name:media==='tv'?'剧集':'电影'});
 var date=item.release_date||item.first_air_date||'';
 if(date)labels.push({name:String(date)});
 if(item.vote_average!=null&&item.vote_average!=='')labels.push({name:'评分 '+item.vote_average});
 return {id:lxVodLink(media,item.id),type:'url',link:lxVodLink(media,item.id),title:lxText(item.title||item.name),
  coverUrl:lxCover(item.poster_path),posterPath:lxCover(item.poster_path),
  description:lxText(item.overview||''),mediaType:media,labels:labels};
}
async function loadHome(params){
 var d=await lxGet('trending/all/day',1);
 if(!Array.isArray(d.results))throw new Error('洛雪TV 首页数据异常');
 return d.results.filter(function(x){return x&&x.media_type!=='person';}).map(lxCard);
}
async function loadCatalog(params){
 params=params||{};
 var channelId=String(params.channelId||'movie');
 if(['movie','tv'].indexOf(channelId)<0)throw new Error('分类无效');
 var page=lxPage(params.page);
 var d=await lxGet('discover/'+channelId,page);
 if(!Array.isArray(d.results))throw new Error('洛雪TV 分类数据异常');
 return d.results.map(function(x){x.media_type=channelId;return lxCard(x);});
}
async function search(params){
 params=params||{};
 var keyword=String(params.keyword||'').trim();
 if(!keyword)return [];
 if(keyword.length>200)throw new Error('片名过长');
 var page=lxPage(params.page);
 var url=LxSite+'/api/tmdb.php?path='+encodeURIComponent('search/multi')+'&api_key=server-configured&language=zh-CN&page='+page+'&query='+encodeURIComponent(keyword);
 var r=await CCTVHttp.get(url,{headers:{Accept:'application/json, text/plain, */*','User-Agent':LxUA}});
 var status=r.statusCode||r.status;
 if(status!==200)throw new Error('洛雪TV 接口暂不可用（HTTP '+status+'）');
 var d=r.data;
 if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){throw new Error('洛雪TV 返回了无效数据');}}
 if(!d||d.success===false)throw new Error('洛雪TV 请求被拒绝：'+lxText(d&&d.message||''));
 if(!Array.isArray(d.results))throw new Error('洛雪TV 搜索数据异常');
 return d.results.filter(function(x){return x&&x.media_type!=='person';}).map(lxCard);
}
async function loadDetail(link){
 var m=String(link||'').match(/[?&]media=(movie|tv)&id=(\d+)/);
 if(!m)throw new Error('请选择洛雪TV 组件内的影片');
 var media=m[1],id=m[2];
 var d=await lxGet(media+'/'+id,0);
 if(!d||String(d.id)!==id)throw new Error('影片详情不匹配');
 var title=lxText(d.title||d.name||'');
 if(!title)throw new Error('洛雪TV 详情缺少标题');
 var labels=[];
 (d.genres||[]).forEach(function(g){if(g&&g.name)labels.push({name:lxText(g.name)});});
 var date=d.release_date||d.first_air_date||'';
 if(date)labels.push({name:String(date)});
 if(d.vote_average!=null&&d.vote_average!=='')labels.push({name:'评分 '+d.vote_average});
 if(d.runtime)labels.push({name:d.runtime+' 分钟'});
 if(d.number_of_seasons)labels.push({name:d.number_of_seasons+' 季'});
 var item={id:lxVodLink(media,id),type:'url',link:lxVodLink(media,id),title:title,
  coverUrl:lxCover(d.poster_path),posterPath:lxCover(d.poster_path),
  description:lxText(d.overview||''),mediaType:media,labels:labels};
 if(media==='movie'){
  item.episodeItems=[{id:lxEpLink(media,id,0),type:'url',link:lxEpLink(media,id,0),title:'正片',coverUrl:item.coverUrl,mediaType:'movie'}];
 }else{
  var seasons=Array.isArray(d.seasons)?d.seasons:[];
  if(!seasons.length)throw new Error('该剧集暂无季信息');
  // off = 该季之前各季的总集数：采集源分集是全季平铺列表，播某季从 off 处取。
  var offBySeason={},acc=0;
  seasons.forEach(function(s){
   var num=Number(s.season_number);
   if(num>=1){offBySeason[num]=acc;acc+=Number(s.episode_count)||0;}
   else offBySeason[num]=0;
  });
  item.episodeItems=seasons.map(function(s){
   var num=Number(s.season_number);
   var name=num===0?'特别篇':'第'+num+'季';
   if(s.episode_count)name+='（共'+s.episode_count+'集）';
   return {id:lxEpLink(media,id,num,offBySeason[num]||0),type:'url',link:lxEpLink(media,id,num,offBySeason[num]||0),title:name,coverUrl:item.coverUrl,mediaType:'tv'};
  });
 }
 return item;
}
var LxDirectSources=['mj','jl','fy','360zy','dytt','ik','md'];
var LxMediaRe=/\.(m3u8|mp4|mkv|flv|mov|webm)(\?[^#]*)?$/i;
var LxSearchCache={};
/* 2026-12-14 实测：直连源返回的地址未必能播（jl 的 jimaoys92 全 403、
 * 360zy 的 vod2.maowushi.com 502），而排在后面的 mj 地址是 200。
 * 旧逻辑只认 URL 形状、取到第一个就返回，导致常年拿到死地址。
 * 现对 m3u8 候选先 GET 探活：200 且以 #EXTM3U 开头才算可用，
 * 否则记下原因继续试下一源；非 m3u8 直链无法廉价探活，保持原样返回。 */
async function lxProbeM3u8(url){
 try{
  var r=await CCTVHttp.get(url,{headers:{Accept:'application/vnd.apple.mpegurl, */*','User-Agent':LxUA,Referer:LxSite+'/'},timeout:15000});
  var st=r.statusCode||r.status;
  if(st!==200||typeof r.data!=='string'||!/^\s*#EXTM3U/.test(r.data))return false;
  return true;
 }catch(e){ return false; }
}
function lxNormTitle(s){return String(s||'').replace(/[\s　·•・:：\-—_()（）\[\]【】"'“”‘’!！?？.,，。/\\]+/g,'').toLowerCase();}
async function lxProxySearch(title){
 var key=lxNormTitle(title);
 if(LxSearchCache[key])return LxSearchCache[key];
 var url=LxSite+'/api/proxy.php?action=search&wd='+encodeURIComponent(title)+'&page=1';
 var r=await CCTVHttp.get(url,{headers:{Accept:'application/json, text/plain, */*','User-Agent':LxUA}});
 var status=r.statusCode||r.status;
 if(status!==200)throw new Error('洛雪TV 搜索接口暂不可用（HTTP '+status+'）');
 var d=r.data;
 if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){throw new Error('洛雪TV 返回了无效数据');}}
 if(!d||d.success===false)throw new Error('洛雪TV 请求被拒绝：'+lxText(d&&d.message||''));
 if(!Array.isArray(d.results))throw new Error('洛雪TV 搜索数据异常');
 LxSearchCache[key]=d.results;
 return d.results;
}
async function lxProxyDetail(source,id){
 var url=LxSite+'/api/proxy.php?action=detail&source='+encodeURIComponent(source)+'&id='+encodeURIComponent(String(id));
 var r=await CCTVHttp.get(url,{headers:{Accept:'application/json, text/plain, */*','User-Agent':LxUA}});
 var status=r.statusCode||r.status;
 if(status!==200)throw new Error('洛雪TV 详情接口暂不可用（HTTP '+status+'）');
 var d=r.data;
 if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){throw new Error('洛雪TV 返回了无效数据');}}
 if(!d||d.success===false||!Array.isArray(d.details)||!d.details.length)throw new Error('洛雪TV 采集源无此片');
 return d.details[0];
}
async function resolveResource(params){
 var link=String((params&&params.link)||'');
 var m=link.match(/[?&]media=(movie|tv)&id=(\d+)/);
 if(!m)throw new Error('请选择洛雪TV 组件内的影片');
 var media=m[1],id=m[2];
 var offM=link.match(/[?&]off=(\d+)/);
 var off=offM?Number(offM[1])||0:0;
 var d=await lxGet(media+'/'+id,0);
 var title=lxText(d.title||d.name||'');
 if(!title)throw new Error('洛雪TV 详情缺少标题');
 var results=await lxProxySearch(title);
 var want=lxNormTitle(title);
 var exact=results.filter(function(x){return x&&lxNormTitle(x.name)===want;});
 var loose=exact.length?exact:results.filter(function(x){return x&&x.name&&(lxNormTitle(x.name).indexOf(want)>=0||want.indexOf(lxNormTitle(x.name))>=0);});
 var pool=loose.length?loose:results;
 pool.sort(function(a,b){
  var pa=LxDirectSources.indexOf(a.source),pb=LxDirectSources.indexOf(b.source);
  if(pa<0)pa=99;if(pb<0)pb=99;
  return pa-pb;
 });
 var tried=[];
 for(var i=0;i<Math.min(pool.length,6);i++){
  var cand=pool[i];
  if(!cand||!cand.id||LxDirectSources.indexOf(cand.source)<0)continue;
  try{
   var det=await lxProxyDetail(cand.source,cand.id);
   var eps=[];
   (det.episodes||[]).forEach(function(g){(g.episodes||[]).forEach(function(e){if(e&&e.url)eps.push(e.url);});});
   if(!eps.length)continue;
   var idx=media==='movie'?0:off;
   if(idx<0||idx>=eps.length)idx=0;
   var url=eps[idx];
   if(url&&LxMediaRe.test(url)){
    if(/\.m3u8(\?[^#]*)?$/i.test(url)&&!(await lxProbeM3u8(url))){
     tried.push(cand.source+':地址探活失败（非 200 或非 m3u8 清单）');
     continue;
    }
    return {url:url};
   }
  }catch(e){tried.push(cand.source+':'+(e&&e.message||e));}
 }
 throw new Error('洛雪TV：该片在直链采集源无可播地址'+(tried.length?'（'+tried.join('；')+'）':'')+'，请换片或在原站播放。');
}

// BEGIN COLLECTION RUNTIME
var CollectionConfig={"description":"洛雪TV · TMDB 推荐 · 采集源直链播放","poster":"https://joeshu.github.io/yqk-forward-widget/collection-poster.png","guide":"洛雪TV：首页/分类/搜索/详情走站内 TMDB 代理；播放经站内采集源取直链（mj/jl 等），个别影片仅官采平台页地址、暂无法直连。"};
// Common presentation and request lifecycle. Site parsers and permissions remain in their adapters.
var CollectionCooldownUntil=0;
(function collectionInstall(root) {
  var meta=CCTVHostMetadata, config=CollectionConfig, pending=Object.create(null), last=null;
  var storeKey='collection.status.v1.'+meta.id, guideLink=meta.site.replace(/\/$/,'')+'/#joeshu-widget-guide';
  function text(value){return String(value==null?'':value).trim();}
  function scrub(value){return text(value).replace(/https?:\/\/\S+/g,'[地址]').replace(/(?:cookie|token|sessionSign|captcha_login_sign)\s*[:=]\s*\S+/gi,'[会话信息]').replace(/\b[a-f\d]{32,}\b/gi,'[标识]').slice(0,240);}
  function artwork(value){var s=text(value);if(/^\/\//.test(s))return 'https:'+s;if(/^https?:\/\/[^\s/@]+(?:[/?#]|$)/i.test(s)||/^data:image\//i.test(s))return s;return '';}
  function listItem(item){if(!item||typeof item!=='object')return item;var out=Object.assign({},item), cover=artwork(item.coverUrl)||artwork(item.posterPath);
    out.title=text(item.title);if(!cover&&/^\//.test(text(item.coverUrl)))cover=meta.site.replace(/\/$/,'')+text(item.coverUrl);
    if(!cover&&!text(item.posterPath)){cover=config.poster;out.description='暂无原站海报'+(item.description?' · '+text(item.description):'');}
    if(cover){out.coverUrl=cover;if(!item.posterPath)out.posterPath=cover;}
    var info=[],year=text(item.releaseDate).match(/^(?:19|20)\d{2}/), desc=text(out.description||item.description);
    if(year&&desc.indexOf(year[0])<0)info.push(year[0]);
    var genre=text(item.genreTitle);if(genre&&genre.length<=30&&desc.indexOf(genre)<0)info.push(genre);
    var summary=desc.replace(/\s+/g,' ');if(summary.length>150)summary=summary.slice(0,150)+'…';out.description=info.concat(summary?[summary]:[]).join(' · ');return out;
  }
  function resultList(items){if(!Array.isArray(items))throw new Error('片单格式异常，请更新模块后重试');var seen=Object.create(null),out=[];items.forEach(function(item){var key=item&&text(item.id||item.link);if(key&&seen[key])return;if(key)seen[key]=true;out.push(listItem(item));});return out;}
  function canonical(value,depth){if(depth>8)throw Error('deep');if(value===null||typeof value!=='object')return value;if(Array.isArray(value))return value.map(function(v){return canonical(v,depth+1);});var out={};Object.keys(value).sort().forEach(function(k){out[k]=canonical(value[k],depth+1);});return out;}
  function requestKey(name,args){try{var s=JSON.stringify(canonical(args,0));return s.length<=8192?name+'|'+s:null;}catch(e){return null;}}
  function errorHint(error){var e=new Error(),s=scrub(error&&error.message||error),status=Number(error&&error.status);
    if(/TLS|SSL|secure connection|安全连接|证书|-120[0-6]/i.test(s))s='HTTPS连接失败，请检查网络或代理后重试';
    else if(/timed out|timeout|超时|-1001/i.test(s))s='请求超时，请稍后重试或检查网络';
    if((error&&error.code==='RATE_LIMIT')||status===429){CollectionCooldownUntil=Date.now()+30000;s='原站请求过于频繁，30秒后重试；本次不再继续换线';}
    e.message=(s.indexOf(meta.title)===0?'':meta.title+'：')+s;
    ['code','status','apiCode','name'].forEach(function(k){if(error&&error[k]!=null)e[k]=error[k];});return e;
  }
  async function record(row){last={version:1,id:meta.id,at:Date.now(),stage:({loadDetail:'完整分集',resolveResource:'线路检查',search:'搜索',loadHome:'首页推荐',loadLatest:'近期更新',loadCatalog:'分类片库',loadCategory:'分类片库',loadFiltered:'条件筛选'})[row.stage]||'片单加载',ok:row.ok,count:row.count==null?null:row.count,elapsedMs:row.elapsedMs,error:row.error||''};try{if(CCTVStorage&&typeof CCTVStorage.set==='function')await CCTVStorage.set(storeKey,JSON.stringify(last));}catch(e){}}
  async function status(){var row=last;try{if(!row&&CCTVStorage){var raw=await CCTVStorage.get(storeKey);if(typeof raw==='string'&&raw.length<4096){var data=JSON.parse(raw);if(data.version===1&&data.id===meta.id&&typeof data.ok==='boolean'&&Number.isFinite(data.at)&&data.at>0&&data.at<=Date.now()+60000)row=data;}}}catch(e){}
    var title=meta.title+' · '+(row?(row.ok?'最近加载成功':'最近加载受阻'):'使用说明'),description=config.guide;
    if(row){var date=new Date(row.at+8*3600000).toISOString().slice(0,16).replace('T',' ');description='最近记录：北京时间 '+date+' · '+(row.stage||'加载')+' · '+Math.round(Number(row.elapsedMs)||0)+'毫秒'+(row.count!=null?' · '+row.count+'项':'')+'\n'+(!row.ok?scrub(row.error)+'\n':'')+description+'\n这是一条历史记录，不代表原站当前在线状态。';}
    return [{id:guideLink,type:'url',link:guideLink,title:title,description:description,coverUrl:config.poster}];
  }
  root.collectionStatus=status;
  var functions=Object.create(null);meta.modules.forEach(function(m){if(m.functionName&&!/^(?:configureSession|loadAiQuotaStatus|collectionStatus)$/.test(m.functionName))functions[m.functionName]=true;});if(meta.search)functions[meta.search.functionName]=true;functions.loadDetail=true;functions.resolveResource=true;
  Object.keys(functions).forEach(function(name){var original=root[name];if(typeof original!=='function')return;root[name]=function(){var args=Array.prototype.slice.call(arguments),self=this;if(name==='search'&&!text(args[0]&&args[0].keyword).replace(/[\u200b-\u200d\ufeff]/g,''))return Promise.resolve([]);
    if(name==='loadDetail'&&args[0]===guideLink)return status().then(function(items){return items[0];});
    if(Date.now()<CollectionCooldownUntil){var e=new Error(meta.title+'：原站请求过于频繁，请在30秒后重试');e.code='RATE_LIMIT';return Promise.reject(e);}
    var key=requestKey(name,args);if(Object.keys(pending).length>=64)key=null;if(key&&pending[key])return pending[key];var start=Date.now();var promise=Promise.resolve().then(function(){return original.apply(self,args);}).then(function(value){return name==='loadDetail'||name==='resolveResource'?value:resultList(value);}).then(async function(out){await record({stage:name,ok:true,count:Array.isArray(out)?out.length:null,elapsedMs:Date.now()-start});return out;},async function(error){var e=errorHint(error);await record({stage:name,ok:false,elapsedMs:Date.now()-start,error:e.message});throw e;});
    if(key){pending[key]=promise;function clean(){if(pending[key]===promise)delete pending[key];}promise.then(clean,clean);}return promise;
  };});
  meta.description=config.description;meta.detailCacheDuration=0;
  meta.modules.forEach(function(m){if(m.id==='latest')m.title=config.latestTitle||'近期更新';if(m.id==='home')m.title=config.homeTitle||'首页推荐';if(m.id==='catalog'||m.id==='category')m.title=config.catalogTitle||'分类片库';if(m.id==='searchList')m.title=meta.id==='joeshu.anime1'?'搜索动画':'搜索影片';if(m.type==='stream'){m.cacheDuration=0;m.title='播放线路';}else if(m.functionName==='search')m.cacheDuration=0;else if(!/^(?:configureSession|loadAiQuotaStatus)$/.test(m.functionName))m.cacheDuration=m.id==='latest'?30:60;});
  if(meta.search&&!meta.modules.some(function(m){return m.functionName===meta.search.functionName;}))meta.modules.push({id:'searchList',title:'搜索影片',functionName:meta.search.functionName,cacheDuration:0,params:meta.search.params});
  function order(m){if(m.id==='latest')return 0;if(m.id==='home')return 1;if(m.id==='newReleases')return 2;if(m.functionName==='configureSession')return meta.id==='joeshu.juyeye'?-1:8;if(m.functionName==='loadAiQuotaStatus')return 8;if(m.type==='stream')return 10;if(m.id==='searchList')return 7;return 3;}
  meta.modules=meta.modules.map(function(m,i){return {m:m,i:i};}).sort(function(a,b){return order(a.m)-order(b.m)||a.i-b.i;}).map(function(x){return x.m;});
  meta.modules.splice(meta.modules.findIndex(function(m){return m.type==='stream';})<0?meta.modules.length:meta.modules.findIndex(function(m){return m.type==='stream';}),0,{id:'collectionGuide',title:'使用说明与状态',functionName:'collectionStatus',cacheDuration:0,params:[]});
})(globalThis);

/* CCTVHost CatVod contract. This adapter is intentionally self-contained. */
var CCTVHttp=(function(){
  async function request(url,options){
    options=options||{};
    if(typeof net==='undefined'||!net||typeof net.http!=='function')throw new Error('CCTVHost 网络接口不可用');
    var result=await net.http(String(url),options);
    if(result&&result.error)throw new Error(String(result.error));
    var content=result&&result.content,data=content;
    if(options.buffer===1)data='';
    else if(typeof content==='string'){
      try{data=JSON.parse(content);}catch(_){data=content;}
    }
    return {statusCode:Number(result&&result.code)||0,status:Number(result&&result.code)||0,
      headers:result&&result.headers||{},data:data,bodyBase64:options.buffer===1&&typeof content==='string'?content:''};
  }
  return {request:request,get:function(url,options){return request(url,options);},
    post:function(url,body,options){options=Object.assign({},options||{},{method:'POST',body:body});return request(url,options);}};
})();
var CCTVStorage={
  get:async function(key){if(typeof local==='undefined'||!local||typeof local.get!=='function')return null;return local.get('cctvhost.'+String(CCTVHostMetadata.id)+'.'+String(key));},
  set:async function(key,value){if(typeof local==='undefined'||!local||typeof local.set!=='function')return;local.set('cctvhost.'+String(CCTVHostMetadata.id)+'.'+String(key),value==null?'':String(value));},
  remove:async function(key){if(typeof local==='undefined'||!local||typeof local.delete!=='function')return;local.delete('cctvhost.'+String(CCTVHostMetadata.id)+'.'+String(key));}
};

function cctvCatVodText(value){return String(value==null?'':value).replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();}
function cctvCatVodValue(item,keys){for(var i=0;i<keys.length;i++)if(item&&item[keys[i]]!=null&&item[keys[i]]!=='')return item[keys[i]];return '';}
function cctvCatVodCards(items){
  return (Array.isArray(items)?items:[]).map(function(item){
    if(!item||typeof item!=='object')return null;
    var id=cctvCatVodValue(item,['id','link']),name=cctvCatVodValue(item,['title','name']);
    if(!id||!name)return null;
    var cover=cctvCatVodValue(item,['coverUrl','posterPath','vod_pic']);
    return {vod_id:String(id),vod_name:cctvCatVodText(name),vod_pic:String(cover||''),
      vod_remarks:cctvCatVodText(cctvCatVodValue(item,['description','remark','vod_remarks'])),
      vod_content:cctvCatVodText(cctvCatVodValue(item,['description','summary','vod_content'])),
      vod_year:cctvCatVodText(cctvCatVodValue(item,['releaseDate','year','vod_year'])),
      vod_area:cctvCatVodText(cctvCatVodValue(item,['area','vod_area'])),
      vod_class:cctvCatVodText(cctvCatVodValue(item,['genreTitle','type','vod_class'])),
      vod_actor:cctvCatVodText(cctvCatVodValue(item,['actor','vod_actor'])),
      vod_director:cctvCatVodText(cctvCatVodValue(item,['director','vod_director']))};
  }).filter(Boolean);
}
function cctvCatVodPage(items,page,maxPage){
  var list=cctvCatVodCards(items),current=Math.max(1,Math.floor(Number(page)||1));
  var count=Number(maxPage)||0;
  if(!count)count=list.length?current+1:current;
  return {page:String(current),pagecount:String(Math.max(current,count)),limit:String(list.length||20),total:String(list.length),list:list};
}
function cctvCatVodClasses(){
  if(typeof Source!=='undefined'&&CCTVHostMetadata.modules){
    var module=CCTVHostMetadata.modules.find(function(row){return row&&row.functionName==='loadCatalog';});
    var param=module&&module.params&&module.params.find(function(row){return row.name==='channelId';});
    if(param&&Array.isArray(param.enumOptions))return param.enumOptions.map(function(row){return {type_id:String(row.value),type_name:String(row.title)};});
  }
  if(typeof DYL!=='undefined')return (dylConfig&&dylConfig.index_top_nav||[]).filter(function(row){return row&&/^\d+$/.test(String(row.id));}).map(function(row){return {type_id:String(row.id),type_name:cctvCatVodText(row.name||row.title)};});
  if(typeof YqkCategories!=='undefined'){
    var out=[];
    YqkCategories.forEach(function(row){out.push({type_id:String(row.id),type_name:String(row.title)});(row.children||[]).forEach(function(child){out.push({type_id:String(row.id)+':'+String(child[0]),type_name:String(row.title)+' · '+String(child[1])});});});
    out.push({type_id:'65',type_name:'奈飞 Netflix'},{type_id:'56',type_name:'高清韩剧'});
    return out;
  }
  if(typeof SjKinds!=='undefined')return SjKinds.map(function(row){return {type_id:String(row[0]),type_name:String(row[1])};});
  return [];
}
function cctvCatVodEpisode(item){
  var route=cctvCatVodValue(item,['link','id']);
  if(!route)return null;
  var title=cctvCatVodText(cctvCatVodValue(item,['title','name']))||'正片';
  return {title:title.replace(/[$#]/g,' '),url:String(route)};
}
function cctvCatVodGroups(item){
  var episodes=Array.isArray(item&&item.episodeItems)?item.episodeItems:[],groups=Object.create(null),order=[];
  function add(name,episode){if(!episode)return;name=cctvCatVodText(name)||'原站线路';if(!groups[name]){groups[name]=[];order.push(name);}groups[name].push(episode);}
  episodes.forEach(function(ep){
    var children=Array.isArray(ep&&ep.childItems)?ep.childItems:[];
    if(children.length){children.forEach(function(child){var title=cctvCatVodText(child&&child.title),split=title.indexOf(' · '),line=split>0?title.slice(0,split):'原站线路',episodeTitle=split>0?title.slice(split+3):cctvCatVodText(ep.title);add(line,{title:(episodeTitle||ep.title||'正片').replace(/[$#]/g,' '),url:String(child.link||child.id||'')});});}
    else add('原站线路',cctvCatVodEpisode(ep));
  });
  return order.map(function(name){return {name:name,episodes:groups[name]};});
}
function cctvCatVodDetailRow(item,groups){
  var row=cctvCatVodCards([item])[0];if(!row)throw new Error('站点详情缺少有效影片信息');
  groups=(groups||cctvCatVodGroups(item)).filter(function(group){return group&&group.episodes&&group.episodes.length;});
  if(!groups.length)throw new Error('站点没有返回可选分集');
  row.vod_play_from=groups.map(function(group){return cctvCatVodText(group.name).replace(/[$#]/g,' ');}).join('$$$');
  row.vod_play_url=groups.map(function(group){return group.episodes.map(function(ep){return ep.title+'$'+ep.url;}).join('#');}).join('$$$');
  return row;
}
async function cctvCatVodMap(items,mapper,limit){
  var out=new Array(items.length),next=0,workers=[];limit=Math.max(1,Math.min(Number(limit)||4,items.length||1));
  for(var i=0;i<limit;i++)workers.push((async function(){while(next<items.length){var index=next++;out[index]=await mapper(items[index],index);}})());
  await Promise.all(workers);return out;
}
async function cctvCatVodHome(){
  if(typeof DYL!=='undefined')await dylEnsure();
  var classes=cctvCatVodClasses(),items;
  if(typeof YQK!=='undefined')items=await loadHome({topicId:'all'});else items=await loadHome({});
  return {class:classes,list:cctvCatVodCards(items)};
}
async function cctvCatVodCategory(tid,page,filter,extend){
  var id=String(tid||''),current=Math.max(1,Math.floor(Number(page)||1)),items,maxPage=0;
  if(typeof YQK!=='undefined'){
    if(id==='65'||id==='56')items=await loadCollection({channelId:id,collection:'latest',page:current});
    else{var match=id.match(/^(\d+)(?::(\d+))?$/);if(!match)throw new Error('分类编号无效');
      items=await loadCategory({parentChannelId:match[1],childChannelId:match[2]||extend&&extend.childChannelId||'',page:current});}
    maxPage=Number(YQK.maxPage)||0;
  }else if(typeof SjKinds!=='undefined'){
    items=await loadCatalog({kind:id,genre:extend&&extend.genre||'',area:extend&&extend.area||'',year:extend&&extend.year||'',sort:extend&&extend.sort||'updated_desc',page:current});
  }else items=await loadCatalog({channelId:id,page:current});
  return cctvCatVodPage(items,current,maxPage);
}
async function cctvCatVodSearch(keyword,quick,page){
  return cctvCatVodPage(await search({keyword:String(keyword||''),page:Math.max(1,Math.floor(Number(page)||1))}),page);
}
async function cctvCatVodDetail(ids){
  var id=Array.isArray(ids)?ids[0]:ids,detail=await loadDetail(String(id||''));
  var groups=cctvCatVodGroups(detail);
  if(typeof YQK!=='undefined'&&Array.isArray(detail.childItems)&&detail.childItems.length){
    var sources=detail.childItems.slice(0,24);
    var resolved=await cctvCatVodMap(sources,async function(source){
      try{var lineDetail=await loadDetail(String(source.link||source.id||'')),episodes=Array.isArray(lineDetail.episodeItems)?lineDetail.episodeItems:[];
        var name=cctvCatVodText(source.title).replace(/\s*[（(].*[）)]\s*$/,'')||'原站线路';
        return {name:name,episodes:episodes.map(cctvCatVodEpisode).filter(Boolean)};
      }catch(_){return null;}
    },4);
    groups=resolved.filter(function(group){return group&&group.episodes.length;});
  }
  return {list:[cctvCatVodDetailRow(detail,groups)]};
}
async function cctvCatVodPlay(flag,id,vipFlags){
  var result=await resolveResource({link:String(id||'')}),media=Array.isArray(result)?result[0]:result;
  var url=String(media&&media.url||media&&media.playUrl||'');
  if(!/^https?:\/\//i.test(url))throw new Error('站点没有返回可播放的视频地址');
  return {parse:0,url:url,header:media.customHeaders||media.headers||media.header||{}};
}
module.exports={
  home:async function(filter){return cctvCatVodHome();},
  category:async function(tid,page,filter,extend){return cctvCatVodCategory(tid,page,filter,extend||{});},
  search:async function(keyword,quick,page){return cctvCatVodSearch(keyword,quick,page);},
  detail:async function(ids){return cctvCatVodDetail(ids);},
  play:async function(flag,id,vipFlags){return cctvCatVodPlay(flag,id,vipFlags);}
};
