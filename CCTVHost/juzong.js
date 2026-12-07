/* 剧踪影院原生源。页面和匿名播放解析采用网站公开播放器流程，不保存或输出临时解析令牌。 */
(function () {
  'use strict';
  const DEFAULT_SITE = 'https://www.juzong01.me';
  const PLAYER = 'https://jzpic.ok1333.cn';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const CATEGORIES = [['home','首页推荐'],['1','电影'],['2','剧集'],['3','综艺'],['4','动漫'],['6','动作片'],['7','喜剧片'],['8','爱情片'],['9','科幻片'],['10','恐怖片'],['11','剧情片'],['12','战争片'],['22','犯罪片'],['23','动画片'],['13','国产剧'],['14','港台剧'],['15','日韩剧'],['16','欧美剧'],['20','海外剧']];
  const browsing = CATEGORIES.filter(x => x[0] !== 'home').map(x => x[0]);
  const details = new Map(), documents = new Map(), pending = new Map();
  function fail(ctx,code,message,extra) { return ctx.fail(code,message,extra); }
  function stop(ctx) { ctx.signal.throwIfAborted(); }
  function clean(value,max=1024) { return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max); }
  function site(ctx) {
    const value=String(ctx.settings?.site || DEFAULT_SITE).trim().replace(/\/+$/,'');
    let origin;try { origin=ctx.url.origin(value); } catch (_) {}
    if(!/^https:\/\/[^/@?#\s]+$/i.test(value)||origin!==value)fail(ctx,'CONFIG_REQUIRED','请填写有效的 HTTPS 网站域名',{fields:['site']});
    return value;
  }
  function absolute(ctx,value,base) {
    if(typeof value!=='string'||!value.trim()||/[\r\n]/.test(value))return '';
    try { const url=ctx.url.resolve(value.trim(),base);return /^https?:\/\/[^/@\s]+(?:[/?#]|$)/i.test(url)?url:''; } catch (_) { return ''; }
  }
  function id(ctx,value,label) {
    if(typeof value!=='string'||!/^\d{1,12}$/.test(value)||!/[1-9]/.test(value))fail(ctx,'NOT_FOUND',label+'无效，请重新打开列表');
    return value;
  }
  function pageNumber(ctx,value,key) {
    if(value==null)return 1;
    let state;try { state=JSON.parse(value); } catch (_) {}
    if(!state||state.k!==key||!Number.isSafeInteger(state.p)||state.p<2||state.p>10000)fail(ctx,'INVALID_RESPONSE','分页条件已变化，请刷新');
    return state.p;
  }
  function cachePut(map,key,value,expires,max) { map.delete(key);if(map.size>=max)map.delete(map.keys().next().value);map.set(key,{value,expires}); }
  async function request(ctx,url,stage,options={}) {
    for(let attempt=0;attempt<2;attempt++) {
      stop(ctx);
      const r=await ctx.http.get(url,{headers:{'User-Agent':UA,Referer:site(ctx)+'/',...options.headers},responseType:'text',timeoutMs:12000,maxResponseBytes:2*1024*1024,...options});
      stop(ctx);
      // This exact anonymous gate sets cookies and redirects to the same page.
      // The host cookie jar keeps the Set-Cookie response for the one permitted retry.
      if(attempt===0&&r.status===403&&typeof r.data==='string'&&r.data.length<1024&&/window\.location\.href\s*=/.test(r.data))continue;
      if(r.status===429)fail(ctx,'NETWORK','剧踪请求过于频繁，请稍后重试',{stage,httpStatus:429,recoverable:false});
      if(r.status<200||r.status>=300)fail(ctx,'NETWORK','剧踪接口 HTTP '+r.status,{stage,httpStatus:r.status});
      if(typeof r.data!=='string'||!r.data.trim())fail(ctx,'INVALID_RESPONSE','剧踪返回空数据，请重试',{stage});
      if(stage==='search'&&/class=["']mac_msg_jump["']/.test(r.data)) {
        const $=ctx.html.load(r.data),message=clean($('.mac_msg_jump .text').text());
        const wait=message.match(/搜索时间间隔为\s*(\d+)\s*秒/);
        if(/频繁|间隔/.test(message))fail(ctx,'NETWORK','网站限制搜索频率，请等待 '+(wait?wait[1]:'6')+' 秒后重试',{stage,recoverable:false,retryAfterSeconds:Math.min(60,Math.max(1,Number(wait?.[1])||6))});
        if(/验证/.test(message))fail(ctx,'INTERACTION_REQUIRED','网站搜索要求人工验证，请稍后重试',{stage,recoverable:false});
        fail(ctx,'INVALID_RESPONSE','网站暂未返回搜索结果，请稍后重试',{stage});
      }
      return r;
    }
  }
  async function document(ctx,url,stage,refresh=false) {
    const key=ctx.cache?.generation+'|'+url,cached=documents.get(key);
    if(!refresh&&cached?.expires>Date.now())return cached.value;
    if(!refresh&&pending.has(key))return pending.get(key);
    const task=(async()=>{const r=await request(ctx,url,stage);cachePut(documents,key,r.data,Date.now()+60000,6);return r.data;})();
    pending.set(key,task);try{return await task;}finally{if(pending.get(key)===task)pending.delete(key);}
  }
  function cards(ctx,$,selector,base,kind='series') {
    const items=[],seen=new Set();
    $(selector).each((_,node)=>{
      const box=$(node),a=box.find('a[href*="/voddetail/"]').first();
      const match=(a.attr('href')||'').match(/^\/voddetail\/(\d+)\/$/);
      if(!match||seen.has(match[1]))return;
      const title=clean(a.attr('title')||box.find('.title').text(),240);if(!title)return;
      const image=box.find('[data-original]').first(),poster=absolute(ctx,image.attr('data-original')||image.attr('src')||'',base);
      const subtitle=clean(box.find('.pic-text').first().text());
      const text=clean(box.find('p').map((i,p)=>$(p).text()).get().join(' · '),2000);
      seen.add(match[1]);items.push({id:match[1],title,kind,...(poster?{poster}:{}),...(subtitle?{subtitle}:{}),...(text&&ctx.capabilities?.cardSummary?{summary:text}:{}),externalUrl:base+'/voddetail/'+match[1]+'/'});
    });
    return items;
  }
  function nextPage(ctx,$,key,current) {
    let more=false;
    $('.stui-page a').each((_,a)=>{if(/下一页/.test($(a).text())){const href=$(a).attr('href')||'';const m=href.match(/^\/vodshow\/[^/]*-(\d+)---(?:\d{4})?\/$/)||href.match(/^\/vodsearch\/[^/]*-(\d+)---\//);if(m&&Number(m[1])>current)more=true;}});
    return more?JSON.stringify({k:key,p:current+1}):null;
  }
  function showPath(category,area,sort,page,year) { return '/vodshow/'+[category,encodeURIComponent(area),sort,'','','','','',page,'','',year].join('-')+'/'; }
  async function filters(ctx,req) {
    const base=site(ctx),category=req?.filters?.category;
    const selected=browsing.includes(category)?category:'1';
    const html=await document(ctx,base+showPath(selected,'','',1,''),'filters');
    const $=ctx.html.load(html),regions=[{value:'',label:'全部'}],years=[{value:'',label:'全部'}];
    $('.stui-screen__list').each((_,node)=>{
      const group=$(node),text=clean(group.text());
      if(text.startsWith('按地区'))group.find('a').each((_,a)=>{const m=($(a).attr('href')||'').match(/^\/vodshow\/\d+-([^-]+)-/);if(m){try{const value=decodeURIComponent(m[1]);if(value.length<=30)regions.push({value,label:clean($(a).text(),80)});}catch(_){}}});
      if(text.startsWith('按年份'))group.find('a').each((_,a)=>{const m=($(a).attr('href')||'').match(/-(\d{4})\/$/);if(m)years.push({value:m[1],label:m[1]});});
    });
    const condition={key:'category',oneOf:browsing};
    return [{key:'category',label:'分类',type:'select',default:'home',options:CATEGORIES.map(([value,label])=>({value,label,...(browsing.indexOf(value)>=4?{home:false}:{})}))},
      {key:'sort',label:'排序',type:'select',default:'time',showWhen:condition,options:[{value:'time',label:'最新更新'},{value:'hits',label:'最近热播'}]},
      {key:'area',label:'地区',type:'select',default:'',showWhen:condition,options:regions},
      {key:'year',label:'年份',type:'select',default:'',showWhen:condition,options:years}];
  }
  async function list(ctx,req) {
    const base=site(ctx),f=req.filters||{},category=f.category||'home';
    if(!CATEGORIES.some(x=>x[0]===category))fail(ctx,'INVALID_RESPONSE','未知分类，请刷新');
    const area=clean(f.area,30),year=String(f.year||''),sort=f.sort||'time';
    if(!['time','hits'].includes(sort)||year&&!/^\d{4}$/.test(year))fail(ctx,'INVALID_RESPONSE','筛选条件无效');
    const key=JSON.stringify([category,area,sort,year]),page=pageNumber(ctx,req.cursor,key);
    if(category==='home'&&page>1)return {items:[],nextCursor:null};
    const html=await document(ctx,base+(category==='home'?'/':showPath(category,area,sort,page,year)),'list',!!req.refresh),$=ctx.html.load(html);
    const kind=category==='1'||['6','7','8','9','10','11','12','22','23'].includes(category)?'movie':'series';
    const items=cards(ctx,$,'.stui-vodlist .stui-vodlist__box',base,kind);
    if(!items.length&&!/没有找到|暂无数据|暂无影片/.test($.root().text()))fail(ctx,'INVALID_RESPONSE','剧踪列表页面结构已变化',{stage:'list'});
    return {items,nextCursor:category==='home'?null:nextPage(ctx,$,key,page)};
  }
  async function search(ctx,req) {
    const query=clean(req.query,200);if(!query)return {items:[],nextCursor:null};
    const base=site(ctx),key='search:'+query,page=pageNumber(ctx,req.cursor,key);
    const path='/vodsearch/----------'+page+'---/?wd='+encodeURIComponent(query);
    const html=await document(ctx,base+path,'search',!!req.refresh),$=ctx.html.load(html);
    const items=cards(ctx,$,'.stui-vodlist__media:not(.active)>li',base);
    if(!items.length&&!/查询结果|没有找到|暂无数据|没有找到匹配/.test($.root().text()))fail(ctx,'INVALID_RESPONSE','剧踪搜索页面结构已变化',{stage:'search'});
    return {items,nextCursor:nextPage(ctx,$,key,page)};
  }
  async function detail(ctx,req) {
    const contentId=id(ctx,req.id,'影片标识'),base=site(ctx),key=base+'/'+contentId+'#'+ctx.cache?.generation;
    const cached=details.get(key);if(!req.refresh&&cached?.expires>Date.now())return cached.value;
    const html=await document(ctx,base+'/voddetail/'+contentId+'/','detail',!!req.refresh),$=ctx.html.load(html);
    const title=clean($('.stui-content__detail h1').first().text(),240);if(!title)fail(ctx,'NOT_FOUND','影片不存在或详情结构已变化');
    const groups=[],seen=new Set();
    $('.stui-content__playlist').each((_,node)=>{
      const ul=$(node),episodes=[],episodeSeen=new Set();let groupId='';
      ul.find('a').each((_,a)=>{const m=($(a).attr('href')||'').match(/^\/vodplay\/(\d+)-(\d+)-(\d+)\/$/);if(!m||m[1]!==contentId||groupId&&groupId!==m[2]||episodeSeen.has(m[3]))return;groupId=m[2];episodeSeen.add(m[3]);episodes.push({id:m[3],name:clean($(a).text(),240)||'第'+m[3]+'集'});});
      if(!groupId||!episodes.length||seen.has(groupId))return;
      const panel=ul.closest('.stui-pannel'),name=clean(panel.find('.stui-pannel__head h3').first().text(),240)||'线路'+groupId;
      seen.add(groupId);groups.push({id:groupId,name,episodes});
    });
    if(!groups.length)fail(ctx,'NOT_FOUND','本片暂无可用选集');
    const typeHref=$('.stui-content__detail a[href*="/vodtype/"]').first().attr('href')||'',movie=/\/vodtype\/(?:1|6|7|8|9|10|11|12|22|23)\//.test(typeHref)&&groups.every(g=>g.episodes.length<=1);
    const image=$('.stui-content__thumb img').first(),poster=absolute(ctx,image.attr('data-original')||image.attr('src')||'',base);
    const text=clean($('.detail-content').first().text()||$('.detail-sketch').first().text(),65536),summary=text.replace(/^.*?剧情简介[:：]\s*/,'');
    const value={id:contentId,title,kind:movie?'movie':'series',groups,...(poster?{poster}:{}),...(summary?{summary}:{}),externalUrl:base+'/voddetail/'+contentId+'/'};
    cachePut(details,key,value,Date.now()+60000,12);return value;
  }
  function assignment(ctx,html,name) {
    const match=new RegExp('(?:var\\s+|window\\.)?'+name+'\\s*=\\s*(\\{)').exec(html);if(!match)fail(ctx,'INVALID_RESPONSE','播放页面缺少有效数据',{stage:'player_data'});
    const start=match.index+match[0].length-1;let depth=0,quote=false,escape=false;
    for(let i=start;i<html.length;i++){const c=html[i];if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quote=false;}else if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){try{return JSON.parse(html.slice(start,i+1));}catch(_){break;}}}
    fail(ctx,'INVALID_RESPONSE','播放数据格式已变化',{stage:'player_data'});
  }
  async function mediaMime(ctx,url,type) {
    const hint=String(type||'').toLowerCase();if(/\.m3u8(?:[?#]|$)/i.test(url)||hint==='m3u8'||hint==='hls')return 'application/vnd.apple.mpegurl';
    if(/\.mp4(?:[?#]|$)/i.test(url)||hint==='mp4')return 'video/mp4';
    const r=await ctx.http.get(url,{headers:{'User-Agent':UA,Range:'bytes=0-511'},responseType:'base64',timeoutMs:12000,maxResponseBytes:1024*1024});stop(ctx);
    if(r.status!==200&&r.status!==206)fail(ctx,'NETWORK','媒体地址暂时不可用，请切换线路',{stage:'media_probe',httpStatus:r.status});
    let bytes;try{bytes=atob(r.data);}catch(_){fail(ctx,'INVALID_RESPONSE','媒体文件头无效');}
    if(bytes.slice(4,8)==='ftyp')return 'video/mp4';
    if(bytes.replace(/^\s+/,'').startsWith('#EXTM3U'))return 'application/vnd.apple.mpegurl';
    fail(ctx,'UNSUPPORTED','该线路未返回可直接播放的视频，请切换线路',{stage:'media_probe'});
  }
  async function play(ctx,req) {
    const contentId=id(ctx,req.contentId,'影片标识'),groupId=id(ctx,req.groupId,'线路标识'),episodeId=id(ctx,req.episodeId,'分集标识'),base=site(ctx);
    const pageUrl=base+'/vodplay/'+contentId+'-'+groupId+'-'+episodeId+'/';
    const html=(await request(ctx,pageUrl,'play')).data,data=assignment(ctx,html,'player_data');
    // player_data.link is the line's first-episode link, not the current episode.
    let value=String(data.url||'');
    try{if(Number(data.encrypt)===1)value=decodeURIComponent(value);else if(Number(data.encrypt)===2)value=decodeURIComponent(atob(value));}catch(_){fail(ctx,'INVALID_RESPONSE','播放地址编码无效');}
    if(!value||value.length>8192||/[\r\n]/.test(value))fail(ctx,'INVALID_RESPONSE','本集播放地址无效');
    let media=absolute(ctx,value,base),type='';
    if(!/^https?:\/\//i.test(value)||!(/\.(?:mp4|m3u8)(?:[?#]|$)/i.test(value))){
      const playerUrl=PLAYER+'/?url='+encodeURIComponent(value);
      const page=(await request(ctx,playerUrl,'player_page')).data;
      const tokenMatch=page.match(/(?:window\.)?WGART_PARSE_TOKEN\s*=\s*("(?:[^"\\]|\\.)*")/);
      let token;try{token=tokenMatch?JSON.parse(tokenMatch[1]):'';}catch(_){}
      if(!token||token.length>1024)fail(ctx,'INVALID_RESPONSE','播放器未提供有效解析凭据，请重试',{stage:'player_token'});
      const api=PLAYER+'/wgart/api.php?action=try_json_api&video_url='+encodeURIComponent(value)+'&parse_token='+encodeURIComponent(token);
      const raw=await request(ctx,api,'resolve',{headers:{'User-Agent':UA,Referer:playerUrl},timeoutMs:18000});
      let result;try{result=JSON.parse(raw.data);}catch(_){fail(ctx,'INVALID_RESPONSE','播放解析未返回有效数据',{stage:'resolve'});}
      if(result?.success!==true||typeof result?.data?.url!=='string')fail(ctx,'NETWORK','这条线路暂时解析失败，请切换其他线路',{stage:'resolve'});
      media=absolute(ctx,result.data.url,PLAYER);type=result.data.type||result.type||'';
    }
    if(!media)fail(ctx,'INVALID_RESPONSE','解析结果不是有效媒体地址');
    const mime=await mediaMime(ctx,media,type);
    return {sources:[{id:'main',name:'剧踪影院 · 线路'+groupId,url:media,mime,headers:{'User-Agent':UA},downloadable:false}]};
  }
  WeBox.define({api:'1.5',id:'dev.webox.juzong',name:'剧踪影院',version:'1.0.0',requires:['html'],allowHttp:true,
    settings:{fields:[{key:'site',label:'网站地址',type:'url',default:DEFAULT_SITE,help:'填写网站当前的 HTTPS 域名。'}]},
    cache:{list:60,detail:60,filters:3600},filters,list,search,detail,play});
})();
