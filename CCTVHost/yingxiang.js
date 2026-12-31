/* 映像星球 CCTVHost 适配器：新版 mxpro 前端（v2 JSON API + 服务端渲染列表）。
 * 站点：https://www.yxxq38.cc（2026-12-13 起 yxxq50.cc 全站 302 到
 * /route-transfer 访问线路页，最优镜像为 yxxq38.cc；旧 /html/、/list/、
 * /search/、/play/ 路由与 player_aaaa 均已下线）。
 * 新协议（均实测于 2026-12-13，本机 GET 可达；POST 本机出口被拦未验）：
 *  - 每次请求须带 ?_rt=1（否则 302 回 route-transfer 页）；无 Cookie 也可通。
 *  - 首页/分类为服务端渲染 HTML：卡片 <a href="/v/{id}-v.html">，
 *    分类页 /t/{1:电影,2:电视剧,3:综艺,4:动漫,36:短剧,20:纪录片}/?page=N。
 *  - 搜索 GET /api/v2/page/search?wd={词} → data.payload.items[]。
 *  - 详情 GET /api/v2/page/detail?id={id}&ads=0 → data.vod + data.playlist[]，
 *    每条线路 {line_id, line_name/play_from, episodes[{url_id, episode_no,
 *    episode_name}]}，无直链字段（只有 host 域名）。
 *  - 播放 POST /api/v2/vods/{vod}/play/ticket {vod_id,line_id,url_id,
 *    source_vod_id} 取 token，再 POST /api/v2/play/resolve {token} 取
 *    data.play_url（m3u8 直链）；只返直链，永不 parse=1。
 *    （2026-12-14：POST 必须带 Origin 头，否则 code 20003 origin_denied。）
 *  - 旧站直链多为 403/404（CDN 地域封锁或过期路径），最终播放需 iPhone 实测。
 * 广告卡（/go/ad/）只出现在边栏/热搜，不进入任何列表。 */
var Source={"id":"yingxiang","name":"映像星球","origin":"https://www.yxxq38.cc","version":"0.2.1"};
var CCTVHostMetadata={id:'joeshu.'+Source.id,title:Source.name,author:'joeshu',site:Source.origin,version:'0.2.1',requiredVersion:'0.0.1',description:'映像星球 v2 API：公开目录与详情，ticket+resolve 取直链 m3u8。',detailCacheDuration:0,
 modules:[
  {id:'home',title:'首页推荐',functionName:'loadHome',cacheDuration:60,params:[]},
  {id:'category',title:'分类片库',functionName:'loadCatalog',cacheDuration:0,params:[{name:'channelId',title:'分类',type:'enumeration',value:'1',enumOptions:[{title:'电影',value:'1'},{title:'电视剧',value:'2'},{title:'综艺',value:'3'},{title:'动漫',value:'4'},{title:'短剧',value:'36'},{title:'纪录片',value:'20'}]},{name:'page',title:'页码',type:'page',value:'1'}]},
  {id:'searchList',title:'搜索影片',functionName:'search',cacheDuration:0,params:[{name:'keyword',title:'片名',type:'input'},{name:'page',title:'页码',type:'page',value:'1'}]},
  {id:'resolveResource',title:'播放线路',type:'stream',functionName:'resolveResource',cacheDuration:0,params:[]}
 ],search:{title:Source.name+'搜索',functionName:'search',params:[{name:'keyword',title:'片名',type:'input'},{name:'page',title:'页码',type:'page',value:'1'}]}};

var siteText=function(v){return String(v==null?'':v).replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\\u([\dA-Fa-f]{4})/g,function(_,h){return String.fromCharCode(parseInt(h,16));}).replace(/\s+/g,' ').trim();};
var sitePage=function(v){var n=Math.floor(Number(v)||1);return n>0&&n<=500?n:1;};
var siteSafeURL=function(v){var s=String(v==null?'':v);return s.length<=8192&&/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(s)&&!/[\s\\\x00-\x1f]/.test(s)?s:'';};
var siteQueryValue=function(link,key){var re=new RegExp('[?&]'+key+'=([^&#]*)');var m=String(link||'').match(re);if(!m)return '';try{return decodeURIComponent(m[1].replace(/\+/g,' '));}catch(_){return '';}};
var siteLink=function(kind,values){var q=Object.keys(values).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(String(values[k]));}).join('&');return Source.origin+'/__cctvhost__/'+Source.id+'/'+kind+'?'+q;};
var UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

/* 每次请求都带 ?_rt=1：不带会被 302 到 /route-transfer 访问线路页。
 * 若仍拿到线路页，从其 cfg 里读 optimalHost 换镜像重试一次。 */
function siteWithRt(url){
  if(url.indexOf('_rt=')>=0)return url;
  return url+(url.indexOf('?')>=0?'&_rt=1':'?_rt=1');
}
async function siteGetHtml(url){
  var tried={};
  for(var attempt=0;attempt<2;attempt++){
    var r=await CCTVHttp.get(siteWithRt(url),{headers:{'User-Agent':UA,'Referer':Source.origin+'/'},timeout:15000});
    var html=typeof r.data==='string'?r.data:'';
    if(!html)throw Error(Source.name+'返回空页面');
    if(html.indexOf('<title>映像星球 · 访问线路</title>')>=0||html.indexOf('"optimalHost"')>=0){
      var om=html.match(/"optimalHost":"(www\.yxxq\d+\.cc)"/);
      var host=om?om[1]:'';
      var next=host&&('https://'+host);
      if(next&&next!==Source.origin&&!tried[next]){
        tried[next]=1;Source.origin=next;
        url=url.replace(/^https:\/\/[^/]+/,next);
        continue;
      }
      throw Error(Source.name+'返回访问线路页，请稍后重试');
    }
    return html;
  }
  throw Error(Source.name+'返回访问线路页，请稍后重试');
}
async function siteGetJson(url){
  var r=await CCTVHttp.get(siteWithRt(url),{headers:{'User-Agent':UA,'Referer':Source.origin+'/'},timeout:15000});
  var d=r.data;
  if(typeof d==='string'){try{d=JSON.parse(d);}catch(_){throw Error(Source.name+'接口返回非 JSON');}}
  if(!d||typeof d!=='object'||d.code!==0)throw Error(Source.name+'接口返回异常');
  return d.data||{};
}
async function sitePostJson(url,body){
  // 2026-12-14 实测：POST 必须带 Origin，否则 {"code":20003,"msg":"origin_denied"}；
  // 只带 Referer 不够。GET 不受此限。
  var r=await CCTVHttp.post(siteWithRt(url),JSON.stringify(body),{headers:{'User-Agent':UA,'Referer':Source.origin+'/','Origin':Source.origin,'Content-Type':'application/json'},timeout:15000});
  var d=r.data;
  if(typeof d==='string'){try{d=JSON.parse(d);}catch(_){throw Error(Source.name+'接口返回非 JSON');}}
  if(!d||typeof d!=='object'||d.code!==0)throw Error(Source.name+'接口返回异常');
  return d.data||{};
}
/* 首页/分类卡片（新版）：
 *  <a href="/v/{id}-v.html" title="片名" class="module-poster-item …">
 *  封面在 <img src="https://…">（无 data-original），片名亦见
 *  .module-poster-item-title；纯文字链接（相关推荐）会被跳过。 */
function siteParseCards(html){
  var out=[],seen=Object.create(null);
  var re=/<a href="(\/v\/(\d+)-v\.html)"([^>]*)>/g,m;
  while((m=re.exec(html))){
    var href=m[1],vid=m[2];if(seen[href])continue;
    var attrs=m[3],win=html.slice(m.index,m.index+2600);
    var title='';
    var ta=attrs.match(/title="([^"]+)"/);if(ta)title=siteText(ta[1]);
    var cover='';
    var im=win.match(/<img[^>]+src="(https?:\/\/[^"]+)"/);
    if(im)cover=im[1];
    if(!title){var al=win.match(/alt="([^"]+)"/);if(al)title=siteText(al[1]);}
    if(!title){var ti=win.match(/module-poster-item-title">([^<]+)</);if(ti)title=siteText(ti[1]);}
    if(!title||!cover)continue;
    seen[href]=1;
    var note=win.match(/<div class="module-item-note">([^<]*)<\/div>/);
    var link=siteLink('vod',{id:vid});
    out.push({id:link,type:'url',link:link,title:title,coverUrl:cover,posterPath:cover,
      description:note?siteText(note[1]):'',mediaType:'tv'});
  }
  return out;
}
async function loadHome(){
  return siteParseCards(await siteGetHtml(Source.origin+'/?_rt=1')).slice(0,60);
}
async function loadCatalog(p){
  p=p||{};var cid=String(p.channelId||'1'),page=sitePage(p.page);
  if(['1','2','3','4','36','20'].indexOf(cid)<0)throw Error('分类无效');
  var items=siteParseCards(await siteGetHtml(Source.origin+'/t/'+cid+'/?page='+page));
  var mediaType=cid==='1'?'movie':'tv';
  items.forEach(function(x){x.mediaType=mediaType;});
  return items.slice(0,60);
}
async function search(p){
  p=p||{};var kw=siteText(p.keyword);if(!kw)return [];
  var page=sitePage(p.page);
  var data=await siteGetJson(Source.origin+'/api/v2/page/search?wd='+encodeURIComponent(kw)+'&page='+page);
  var items=(data.payload&&data.payload.items)||[];
  return items.filter(function(v){return v&&v.vod_id&&v.vod_name;}).map(function(v){
    var pic=v.vod_pic||((v.vod_pic_fallbacks||[])[0]||'');
    var link=siteLink('vod',{id:String(v.vod_id)});
    return {id:link,type:'url',link:link,title:String(v.vod_name),
      coverUrl:pic,posterPath:pic,
      description:[v.vod_year,v.vod_area].filter(Boolean).join(' · '),
      mediaType:'tv',releaseDate:String(v.vod_year||'')};
  }).slice(0,60);
}
async function loadDetail(link){
  link=typeof link==='string'?link:String(link&&link.link||'');
  var vid=siteQueryValue(link,'id');if(!/^\d+$/.test(vid))throw Error('影片链接不属于'+Source.name);
  var data=await siteGetJson(Source.origin+'/api/v2/page/detail?id='+vid+'&ads=0');
  var v=data.vod||{};
  var title=siteText(v.vod_name||'');
  if(!title)throw Error('影片详情缺少标题');
  var cover=v.vod_pic||((v.vod_pic_fallbacks||[])[0]||'');
  var desc=siteText(v.vod_content||'');
  var typeName=siteText(data.type_name||v.vod_class||'');
  var playlist=Array.isArray(data.playlist)?data.playlist:[];
  var lines=[];
  playlist.forEach(function(line){
    if(!line||!Array.isArray(line.episodes)||!line.episodes.length)return;
    var eps=[];
    line.episodes.forEach(function(ep){
      if(!ep||!(Number(ep.url_id)>0))return;
      var num=Number(ep.episode_no)||eps.length+1;
      eps.push({num:num,urlId:Number(ep.url_id),
        title:siteText(ep.episode_name)||('第'+num+'集')});
    });
    if(!eps.length)return;
    eps.sort(function(a,b){return a.num-b.num;});
    lines.push({name:siteText(line.line_name||line.play_from)||('线路'+(lines.length+1)),
      lineId:Number(line.line_id)||0,
      sourceVodId:Number(line.source_vod_id)||Number(vid),
      episodes:eps});
  });
  if(!lines.length)throw Error('影片详情没有可选分集');
  var nums={},all=[];
  lines.forEach(function(l){l.episodes.forEach(function(e){if(!nums[e.num]){nums[e.num]=1;all.push(e.num);}});});
  all.sort(function(a,b){return a-b;});
  var card={id:siteLink('vod',{id:vid}),type:'url',link:siteLink('vod',{id:vid}),title:title,
    coverUrl:cover,posterPath:cover,
    description:[typeName,v.vod_area,desc].filter(Boolean).join(' · '),
    mediaType:typeName==='电影'?'movie':'tv',releaseDate:String(v.vod_year||'')};
  card.episodeItems=all.map(function(num){
    var epTitle='';
    lines.forEach(function(l){if(!epTitle){var e=l.episodes.filter(function(x){return x.num===num;})[0];if(e)epTitle=e.title;}});
    epTitle=epTitle||('第'+num+'集');
    var children=[];
    lines.forEach(function(l){
      var e=l.episodes.filter(function(x){return x.num===num;})[0];
      if(!e||!(l.lineId>0))return;
      var link=siteLink('episode',{vod:vid,line:l.lineId,url:e.urlId,src:l.sourceVodId,num:num,name:l.name});
      children.push({id:link,type:'url',link:link,title:l.name+' · '+epTitle});
    });
    var first=children[0];
    if(!first)return null;
    return {id:first.id,type:'url',link:first.link,title:epTitle,coverUrl:cover,childItems:children};
  }).filter(Boolean);
  if(!card.episodeItems.length)throw Error('影片详情没有可选分集');
  return card;
}
async function siteDirectKind(u){
  try{
    var r=await CCTVHttp.get(u,{headers:{'User-Agent':UA,'Referer':Source.origin+'/','Range':'bytes=0-1023'},timeout:12000});
    var st=Number(r.statusCode||r.status||0);
    if(st!==200&&st!==206)return '';
    var ct=String((r.headers&&(r.headers['content-type']||r.headers['Content-Type']))||'').toLowerCase();
    if(/mpegurl|\.m3u8/.test(ct))return 'hls';
    if(/^video\//.test(ct)||/octet-stream/.test(ct))return 'mp4';
    var d=typeof r.data==='string'?r.data:'';
    if(/^\s*#EXTM3U/.test(d))return 'hls';
    if(d.indexOf('ftyp')>=0&&d.indexOf('ftyp')<64)return 'mp4';
    if(typeof Buffer!=='undefined'){
      var b=d.replace(/\s+/g,'');
      if(/^[A-Za-z0-9+/]{24}/.test(b)){
        try{
          var bin=Buffer.from(b.slice(0,120),'base64').toString('latin1');
          if(bin.indexOf('ftyp')>=0&&bin.indexOf('ftyp')<64)return 'mp4';
          if(/^\s*#EXTM3U/.test(bin))return 'hls';
        }catch(_e){}
      }
    }
  }catch(_){}
  return '';
}
async function resolveResource(p){
  p=p||{};var link=String(p.link||p.id||'');
  var vod=siteQueryValue(link,'vod'),
      lineId=Number(siteQueryValue(link,'line')||0),
      urlId=Number(siteQueryValue(link,'url')||0),
      src=Number(siteQueryValue(link,'src')||0),
      num=Number(siteQueryValue(link,'num')||0);
  var line=siteQueryValue(link,'name');
  if(!/^\d+$/.test(vod)||!(lineId>0)||!(urlId>0)||!(num>=1&&num<=9999))throw Error('请选择'+Source.name+'组件内的分集');
  var ticket=await sitePostJson(Source.origin+'/api/v2/vods/'+vod+'/play/ticket',
    {vod_id:Number(vod),line_id:lineId,url_id:urlId,source_vod_id:src||Number(vod)});
  var token=ticket&&ticket.token?String(ticket.token):'';
  if(!token)throw Error('该分集暂无播放地址');
  var resolved=await sitePostJson(Source.origin+'/api/v2/play/resolve',{token:token});
  var url=resolved&&resolved.play_url?String(resolved.play_url):'';
  if(!url)throw Error('该分集暂无播放地址');
  if(!/\.(m3u8|mp4)([?#]|$)/i.test(url)){
    var kind=await siteDirectKind(url);
    if(!kind){
      var page=siteSafeURL(url);
      if(!page)throw Error('该线路为第三方视频页面，无直连播放地址，请切换其他线路');
      return [{name:line||'播放线路',url:page,playerType:'web',customHeaders:{Referer:Source.origin+'/','User-Agent':UA}}];
    }
  }
  var safe=siteSafeURL(url);
  if(!safe)throw Error('播放地址无效');
  return [{name:line||'播放线路',url:safe,playerType:'app',customHeaders:{Referer:Source.origin+'/','User-Agent':UA}}];
}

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
  var classes=cctvCatVodClasses(),items;
  items=await loadHome({});
  return {class:classes,list:cctvCatVodCards(items)};
}
async function cctvCatVodCategory(tid,page,filter,extend){
  var id=String(tid||''),current=Math.max(1,Math.floor(Number(page)||1)),items,maxPage=0;
  items=await loadCatalog({channelId:id,page:current});
  return cctvCatVodPage(items,current,maxPage);
}
async function cctvCatVodSearch(keyword,quick,page){
  return cctvCatVodPage(await search({keyword:String(keyword||''),page:Math.max(1,Math.floor(Number(page)||1))}),page);
}
async function cctvCatVodDetail(ids){
  var id=Array.isArray(ids)?ids[0]:ids,detail=await loadDetail(String(id||''));
  var groups=cctvCatVodGroups(detail);
  return {list:[cctvCatVodDetailRow(detail,groups)]};
}
async function cctvCatVodPlay(flag,id,vipFlags){
  var result=await resolveResource({link:String(id||'')}),media=Array.isArray(result)?result[0]:result;
  var url=String(media&&media.url||media&&media.playUrl||'');
  if(!/^https?:\/\//i.test(url))throw new Error('站点没有返回可播放的视频地址');
  var web=String(media&&media.playerType||'')==='web';
  return {parse:web?1:0,jx:web?1:0,url:url,header:media.customHeaders||media.headers||media.header||{}};
}
module.exports={
  home:async function(filter){return cctvCatVodHome();},
  category:async function(tid,page,filter,extend){return cctvCatVodCategory(tid,page,filter,extend||{});},
  search:async function(keyword,quick,page){return cctvCatVodSearch(keyword,quick,page);},
  detail:async function(ids){return cctvCatVodDetail(ids);},
  play:async function(flag,id,vipFlags){return cctvCatVodPlay(flag,id,vipFlags);}
};
