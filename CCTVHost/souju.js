// Public web protocol observed on ai.baipiaozhe.com, 2026-10-10; AI line engine re-verified 2026-12-01.
// Uses the site's normal anonymous visitor session. No account credentials.
// 0.7.0 · AI线路引擎：游客身份池 + 额度轮换 + 解析缓存
//   · 匿名访客注册即游客账号（每日 90 万词元），换 anonymous_id 即换新游客，同 id 重注册仅续期
//   · resolve-line 成功返回 quota_delta.used_tokens；缺失代表该次未计费（零费/同集复看）
//   · 402 playback_token_insufficient 带 remaining_tokens，引擎标记该身份耗尽并自动换新游客重试
//   · 支出前按 price_multiplier_bps 预估并预留额度，避免同一身份被并发请求超支
//   · 解析结果按"片|集|线路"缓存，20 分钟内重看不重复消耗词元
var CCTVHostMetadata={id:'joeshu.souju',title:'搜剧AI',author:'joeshu',site:'https://ai.baipiaozhe.com',version:'0.7.1',requiredVersion:'0.0.1',description:'最新片单、分集完整性核对、AI线路游客池轮换与直连回退。',detailCacheDuration:0,
 modules:[{id:'home',title:'首页推荐',functionName:'loadHome',cacheDuration:300,params:[]},
 {id:'catalog',title:'分类片库',functionName:'loadCatalog',cacheDuration:60,params:[{name:'kind',title:'分类',type:'enumeration',value:'movie',enumOptions:[{title:'电影',value:'movie'},{title:'电视剧',value:'series'},{title:'动漫',value:'anime'},{title:'综艺',value:'variety'},{title:'短剧',value:'short_drama'},{title:'纪录片',value:'documentary'}]},{name:'page',title:'页码',type:'page',value:'1'}]},
 {id:'searchList',title:'搜索影片',functionName:'search',cacheDuration:0,params:[{name:'keyword',title:'片名',type:'input',description:'例如：流浪地球、庆余年'},{name:'page',title:'页码',type:'page',value:'1'}]},
 {id:'resolveResource',title:'播放线路',type:'stream',functionName:'resolveResource',cacheDuration:0,params:[]}],
 search:{title:'搜剧AI搜索',functionName:'search',params:[{name:'keyword',title:'片名',type:'input'},{name:'page',title:'页码',type:'page',value:'1'}]}};
// Menus are per-content-kind; original module IDs remain stable.
var SjKinds=[['movie','电影'],['series','电视剧'],['anime','动漫'],['variety','综艺'],['short_drama','短剧'],['documentary','纪录片']];
var SjGenres={movie:['动作','喜剧','爱情','科幻','悬疑','犯罪','恐怖','惊悚','冒险','战争','剧情','动画'],series:['剧情','爱情','喜剧','悬疑','犯罪','古装','家庭','战争'],anime:['动作','奇幻','冒险','科幻','喜剧'],variety:['真人秀','音乐','脱口秀'],short_drama:['爱情','古装','悬疑','剧情'],documentary:['自然','历史','人文']};
var SjAreas=['中国大陆','中国香港','中国台湾','美国','英国','韩国','日本','泰国'];
function sjOptions(values){return [{title:'全部',value:''}].concat(values.map(function(v){return {title:v,value:v};}));}
function sjFilterParams(kind){return [{name:'kind',title:'分类',type:'constant',value:kind},
 {name:'genre',title:'类型',type:'enumeration',value:'',enumOptions:sjOptions(SjGenres[kind])},
 {name:'area',title:'地区',type:'enumeration',value:'',enumOptions:sjOptions(SjAreas)},
 {name:'year',title:'年份',type:'enumeration',value:'',enumOptions:[{title:'全部',value:''},{title:'今年',value:'current'},{title:'去年',value:'previous'},{title:'前年',value:'twoYearsAgo'}]},
 {name:'sort',title:'排序',type:'enumeration',value:'updated_desc',enumOptions:[{title:'资源更新',value:'updated_desc'},{title:'热度优先',value:'heat_desc'}]},
 {name:'page',title:'页码',type:'page',value:'1'}];}
var sjOldModules=CCTVHostMetadata.modules;
var sjKindOptions=[{title:'全部',value:''}].concat(SjKinds.map(function(k){return {title:k[1],value:k[0]};}));
var sjNewModules=[{id:'latest',title:'最新资源更新',description:'原站最新入库/更新片单，旧片补录也可能出现；本页按返回更新时间排序。',functionName:'loadLatest',cacheDuration:60,params:[{name:'kind',title:'分类',type:'enumeration',value:'',enumOptions:sjKindOptions},{name:'period',title:'范围',type:'constant',value:'updated'},{name:'page',title:'页码',type:'page',value:'1'}]},
 {id:'newReleases',title:'当年新片新剧',description:'年份随当前年份自动更新，不把未来年份条目当作已上映新片。',functionName:'loadLatest',cacheDuration:60,params:[{name:'kind',title:'分类',type:'enumeration',value:'movie',enumOptions:sjKindOptions},{name:'period',title:'范围',type:'enumeration',value:'current',enumOptions:[{title:'今年',value:'current'},{title:'去年',value:'previous'}]},{name:'page',title:'页码',type:'page',value:'1'}]},sjOldModules[0],
 {id:'trending',title:'今日热播',functionName:'loadTrending',cacheDuration:120,params:[{name:'kind',title:'分类',type:'enumeration',value:'',enumOptions:sjKindOptions},{name:'window',title:'榜单',type:'enumeration',value:'day',enumOptions:[{title:'今日',value:'day'},{title:'本周',value:'week'},{title:'本月',value:'month'}]},{name:'page',title:'页码',type:'page',value:'1'}]}];
CCTVHostMetadata.modules=sjNewModules.concat(SjKinds.map(function(k){return {id:'kind_'+k[0],title:k[1],functionName:'loadCatalog',cacheDuration:60,params:sjFilterParams(k[0])};}),[sjOldModules[1],sjOldModules[2],sjOldModules[3]]);
CCTVHostMetadata.modules.unshift({id:'aiQuotaStatus',title:'AI额度与游客池',description:'只读取本组件的身份池与缓存记录，不请求、不消耗词元；显示可用游客数、今日消耗估算、轮换次数与缓存条数。实际额度以原站为准。',functionName:'loadAiQuotaStatus',cacheDuration:0,params:[]});
sjOldModules[0].cacheDuration=60;
var SjHomeTopics=[['tv_domestic','国产新剧'],['tv_american','美剧续看'],['tv_korean','韩剧在追'],['tv_japanese','日剧上新'],['tv_animation','动画连载'],['movie_hot','电影热播'],['movie_high_score','高分电影'],['movie_hidden_gems','冷门好片']];
sjOldModules[0].params=[{name:'topic',title:'推荐片单',type:'enumeration',value:'all',enumOptions:[{title:'全部推荐',value:'all'}].concat(SjHomeTopics.map(function(t){return {title:t[1],value:t[0]};}))}];
sjOldModules[3].params=[{name:'lineMode',title:'线路选择',description:'AI 官方线路按次消耗原站词元（约6万/次，游客每日90万）。默认 auto：优先 AI，额度用尽秒级轮换新游客身份继续解析，轮换到上限仍无额度才自动改走同片同集直连；解析结果缓存20分钟，重看不烧额度。',type:'enumeration',value:'auto',enumOptions:[{title:'AI优先 · 额度尽自动换游客',value:'auto'},{title:'AI优先（旧值，等价 auto）',value:'aiQuotaFallback'},{title:'只要 AI（轮换到上限就报错）',value:'ai'},{title:'直连优先 · 失败再上 AI',value:'directFirst'},{title:'全部直连（不花词元）',value:'all'}]},
 {name:'aiSource',title:'AI官方源',description:'选择AI模式后生效；实际可用源随影片变化。',type:'enumeration',value:'recommended',enumOptions:[{title:'原站推荐',value:'recommended'},{title:'1080P 官方R',value:'official-r'},{title:'1080P 官方Z',value:'bytevod-lv2'},{title:'高清 官方B',value:'bytedance'},{title:'1080P 官方D',value:'dong'},{title:'海外 官方C',value:'bytevod-cloudflare'},{title:'4K海外 官方C',value:'bytevod-cloudflare-4k'}]}];
CCTVHostMetadata.description='最新更新、当年新片、六类筛选、热播、搜索、直连探活与AI官方线路：游客身份池自动轮换续额度，解析结果缓存不重复烧词元。';
var SOUJU={site:'https://ai.baipiaozhe.com',
 // Public request-signing configuration distributed in the site's web bundle;
 // not an account token. Site changes may require updating this configuration.
 signingKey:'f39d73aa7a6426203cdee1ef17b31d3b7ea8c23f4c59c62a3a8aa0f39ee5e79d'};
// Portable SHA-256/HMAC: Forward runtimes need neither Node nor Web Crypto.
function sjBytes(text){var s=unescape(encodeURIComponent(text));return Array.prototype.map.call(s,function(c){return c.charCodeAt(0);});}
function sjSha(bytes){
 var k=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];
 var h=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],b=bytes.slice(),bits=b.length*8;
 b.push(128);while(b.length%64!==56)b.push(0);for(var i=7;i>=0;i--)b.push(Math.floor(bits/Math.pow(256,i))&255);
 function r(x,n){return (x>>>n)|(x<<(32-n));}
 for(var off=0;off<b.length;off+=64){var w=[];for(i=0;i<16;i++)w[i]=(b[off+i*4]<<24)|(b[off+i*4+1]<<16)|(b[off+i*4+2]<<8)|b[off+i*4+3];
  for(i=16;i<64;i++){var x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(r(x,7)^r(x,18)^(x>>>3))+w[i-7]+(r(y,17)^r(y,19)^(y>>>10)))|0;}
  var a=h.slice();for(i=0;i<64;i++){var t1=(a[7]+(r(a[4],6)^r(a[4],11)^r(a[4],25))+((a[4]&a[5])^(~a[4]&a[6]))+k[i]+w[i])|0,t2=((r(a[0],2)^r(a[0],13)^r(a[0],22))+((a[0]&a[1])^(a[0]&a[2])^(a[1]&a[2])))|0;a=[(t1+t2)|0,a[0],a[1],a[2],(a[3]+t1)|0,a[4],a[5],a[6]];}
  for(i=0;i<8;i++)h[i]=(h[i]+a[i])|0;
 }var out=[];h.forEach(function(x){for(var n=3;n>=0;n--)out.push((x>>>(n*8))&255);});return out;
}
function sjHmac(key,text){var k=sjBytes(key);if(k.length>64)k=sjSha(k);while(k.length<64)k.push(0);return sjSha(k.map(function(x){return x^92;}).concat(sjSha(k.map(function(x){return x^54;}).concat(sjBytes(text))))).map(function(x){return ('0'+x.toString(16)).slice(-2);}).join('');}
var sjMemory={};
async function sjGet(k){if(Object.prototype.hasOwnProperty.call(sjMemory,k))return sjMemory[k];try{var v=await CCTVStorage.get('souju.'+k);if(v)return sjMemory[k]=JSON.parse(v);}catch(e){}return null;}
async function sjSet(k,v){sjMemory[k]=v;try{await CCTVStorage.set('souju.'+k,JSON.stringify(v));}catch(e){}}
function sjNonce(){return 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'.replace(/x/g,function(){return (Math.random()*16|0).toString(16);});}
function sjData(r){var s=r.statusCode||r.status;if(s===429){var limited=new Error('搜剧AI请求过于频繁，请稍后重试');limited.code='RATE_LIMIT';throw limited;}var d=r.data;if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){throw new Error('搜剧AI返回了无效数据，请稍后更新组件');}}if(s<200||s>=300||!d||d.error){var code=d&&(d.error&&d.error.code||d.code)||'',message=s===402||/token_insufficient|quota_exceeded/.test(code)?'AI线路词元额度不足，请在原站查看额度或选择直连线路':/level_required/.test(code)?'所选AI线路需要更高原站账号等级':s===401?'AI线路需要有效原站会话，请重新进入组件；账号专属线路暂不可用':'搜剧AI接口暂不可用（HTTP '+s+'）';var error=new Error(message);error.status=Number(s);error.apiCode=code;throw error;}return d;}
async function sjRaw(path,body,cookie){
 if(!/^\/v1\//.test(path)||/[\r\n]/.test(path))throw new Error('无效接口路径');
 var method=body?'POST':'GET',ts=String(Date.now()),nonce=sjNonce();var headers={Accept:'application/json','Content-Type':'application/json',Referer:SOUJU.site+'/',Origin:SOUJU.site,'x-ai-movie-timestamp':ts,'x-ai-movie-nonce':nonce,'x-ai-movie-signature':sjHmac(SOUJU.signingKey,method+'\n'+path+'\n'+ts+'\n'+nonce)};
 if(cookie)headers.Cookie=cookie;
 // POST body must be a string: strict net.http implementations (Node http
 // req.write / native bridges) reject a raw object with a TypeError
 // ("chunk"/"string" argument must be of type string). Stringify here;
 // sibling adapters (yingxiang, banri99) already post strings.
 return body?await CCTVHttp.post(SOUJU.site+path,JSON.stringify(body),{headers:headers}):await CCTVHttp.get(SOUJU.site+path,{headers:headers});
}
// 会话统一由游客身份池提供：浏览与 AI 解析共用同一批身份，额度也按身份累计。
async function sjSession(){
 var rec=await sjEnsureIdentity(0,'浏览会话');
 return {cookie:rec.c,expires:Number(rec.e)||Date.now()+3600000,vid:rec.v,used:Number(rec.used)||0};
}
async function sjApi(path,body){
 var rec=await sjEnsureIdentity(0,'浏览');
 var r=await sjApiAs(rec,path,body);
 return sjData(r);
}
function sjText(s){return String(s||'').replace(/<[^>]*>/g,'').trim();}
function sjId(s){if(typeof s!=='string'||!/^av_[A-Za-z0-9_-]+$/.test(s))throw new Error('无效影片或分集标识');return s;}
function sjLink(id,offset){return SOUJU.site+'/player/'+sjId(id)+(offset?'?offset='+offset:'');}
function sjParse(link){var m=String(link).match(/^https:\/\/ai\.baipiaozhe\.com\/player\/(av_[A-Za-z0-9_-]+)(?:\/episode\/(av_[A-Za-z0-9_-]+))?(?:\?offset=(\d+))?$/);if(!m)throw new Error('请选择搜剧AI组件内的影片');var offset=Number(m[3]||0);if(!Number.isSafeInteger(offset)||offset>10000)throw new Error('分集页码无效');return {id:m[1],offset:offset};}
function sjUpdateLabel(value){var t=Date.parse(value);return Number.isFinite(t)?'资源更新 '+new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ')+'（北京时间）':'';}
function sjItem(c){if(!c||!c.title)throw new Error('搜剧AI影片数据不完整');var link=sjLink(c.id),cover=/^https?:\/\//.test(c.poster_url||'')?c.poster_url:'';
 return {id:link,type:'url',link:link,title:sjText(c.title),coverUrl:cover,posterPath:cover,mediaType:c.content_kind==='movie'?'movie':'tv',releaseDate:c.year?String(c.year):'',genreTitle:(c.genres||[]).map(sjText).join(' / '),description:[sjText(c.description),c.year,sjText(c.area),sjText(c.remarks),sjUpdateLabel(c.updated_at)].filter(Boolean).join(' · ')};
}
function sjCards(cards){if(!Array.isArray(cards))throw new Error('搜剧AI片单格式异常');var seen={};return cards.filter(function(c){if(!c||!c.id||seen[c.id]||c.availability&&(c.availability.disabled||c.availability.playable===false))return false;seen[c.id]=true;return true;}).map(sjItem);}
function sjPage(p){var n=Number(p||1);if(!Number.isSafeInteger(n)||n<1||n>500)throw new Error('页码无效');return n;}
async function loadHome(params){params=params||{};var topic=params.topic||'all';if(topic!=='all'){if(!SjHomeTopics.some(function(t){return t[0]===topic;}))throw new Error('推荐片单无效');return sjBrowse({hot_list_key:topic,page:1,limit:20},false);}var d=await sjApi('/v1/feed/home?scope=public&mode=preview&sections=11&cards=8');if(!Array.isArray(d.sections))throw new Error('搜剧AI首页数据异常');var cards=[];d.sections.forEach(function(s){if(!Array.isArray(s.cards))throw new Error('推荐片单异常');cards=cards.concat(s.cards);});return sjCards(cards);}
function sjYear(){return new Date(Date.now()+8*3600000).getUTCFullYear();}
function sjSelectedYear(value){if(!value)return '';var year=sjYear();if(value==='current')return year;if(value==='previous')return year-1;if(value==='twoYearsAgo')return year-2;var n=Number(value);if(!/^\d{4}$/.test(String(value))||n<1900||n>year)throw new Error('年份无效');return n;}
function sjQuery(values){return Object.keys(values).filter(function(k){return values[k]!==''&&values[k]!=null;}).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(String(values[k]));}).join('&');}
function sjCheckKind(kind,allowAll){if((!kind&&allowAll)||SjKinds.some(function(k){return k[0]===kind;}))return;throw new Error('分类无效');}
async function sjBrowse(values,latest){var d=await sjApi('/v1/browse/catalog?'+sjQuery(values));if(!Array.isArray(d.cards))throw new Error('搜剧AI片单格式异常');var cards=d.cards.filter(function(c){if(!c)return false;if(values.kind&&c.content_kind!==values.kind)return false;if(values.genre&&!(c.genres||[]).some(function(g){return String(g).indexOf(values.genre)>=0;}))return false;if(values.area&&String(c.area||'').indexOf(values.area)<0)return false;if(values.year&&Number(c.year)!==Number(values.year))return false;return true;});
 if(latest){cards=cards.filter(function(c){return c&&(!c.year||Number(c.year)<=sjYear());});
  // Only sort the returned page; the site's snapshot defines global pagination.
  cards=cards.map(function(c,i){return {c:c,i:i};}).sort(function(a,b){var ta=Date.parse(a.c.updated_at)||0,tb=Date.parse(b.c.updated_at)||0;return tb-ta||a.i-b.i;}).map(function(x){return x.c;});}
 return sjCards(cards);
}
async function loadCatalog(params){params=params||{};var kind=params.kind||'movie';sjCheckKind(kind,false);var genre=String(params.genre||''),area=String(params.area||''),year=sjSelectedYear(params.year),sort=params.sort||'updated_desc';
 if(genre&&SjGenres[kind].indexOf(genre)<0)throw new Error('类型无效');if(area&&SjAreas.indexOf(area)<0)throw new Error('地区无效');if(['updated_desc','heat_desc'].indexOf(sort)<0)throw new Error('排序无效');
 return sjBrowse({kind:kind,genre:genre,area:area,year:year,sort:sort,page:sjPage(params.page),limit:20},sort==='updated_desc');
}
async function loadLatest(params){params=params||{};var kind=params.kind||'',period=params.period||'updated';sjCheckKind(kind,true);if(['updated','current','previous'].indexOf(period)<0)throw new Error('更新范围无效');return sjBrowse({kind:kind,intent:'latest_catalog',year:period==='updated'?'':sjSelectedYear(period),page:sjPage(params.page),limit:20},true);}
async function loadTrending(params){params=params||{};var kind=params.kind||'',window=params.window||'day';sjCheckKind(kind,true);if(['day','week','month'].indexOf(window)<0)throw new Error('榜单无效');return sjBrowse({kind:kind,sort:'trending',window:window,page:sjPage(params.page),limit:20},false);}
async function search(params){params=params||{};var keyword=String(params.keyword||'').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,' ').trim();if(!keyword)return [];if(keyword.length>200)throw new Error('片名过长');return sjCards((await sjApi('/v1/browse/catalog?q='+encodeURIComponent(keyword)+'&intent=catalog_search&page='+sjPage(params.page)+'&limit=20')).cards);}
async function sjEpisodes(id,offset){var d=await sjApi('/v1/catalog/'+sjId(id)+'/episodes?offset='+offset+'&limit=100&anchor=start');if(d.variant_id!==id||!Array.isArray(d.episodes)||!d.episode_pagination||typeof d.episode_pagination.has_more!=='boolean')throw new Error('搜剧AI分集数据异常');return d;}
function sjEpisodeLink(id,episode,offset){return SOUJU.site+'/player/'+sjId(id)+'/episode/'+sjId(episode)+'?offset='+offset;}
async function sjAllEpisodes(id){var offset=0,out=[],seen={},reportedTotal=null;
 // Assemble a single coherent season; each episode keeps the API page offset
 // for one-page token refresh during playback. Never use planned episode totals.
 for(var pages=0;pages<100;pages++){
  var page=await sjEpisodes(id,offset),pagination=page.episode_pagination,added=0;
  if(pagination.offset!=null&&Number(pagination.offset)!==offset)throw new Error('搜剧AI分集分页位置不匹配');
  if(pagination.total_count!=null){var total=Number(pagination.total_count);if(!Number.isSafeInteger(total)||total<0||total>10000)throw new Error('搜剧AI分集数量异常');reportedTotal=reportedTotal==null?total:Math.max(reportedTotal,total);}
  page.episodes.forEach(function(e){if(!e||!e.id||!e.token||seen[e.id])return;seen[e.id]=true;added++;out.push({episode:e,offset:offset});});
  if(!pagination.has_more){
   if(reportedTotal!=null&&reportedTotal!==out.length){var error=new Error('分集接口报告 '+reportedTotal+' 集，但实际只取得 '+out.length+' 集；未展示不完整列表，请重新进入详情');error.code='EPISODES_INCOMPLETE';throw error;}
   out.reportedTotal=reportedTotal;return out;
  }
  if(!page.episodes.length||!added)throw new Error('分集分页未推进，请重新进入详情');
  offset+=page.episodes.length;if(offset>=10000)throw new Error('分集分页超出安全上限，未返回不完整选集');
 }
 throw new Error('分集分页超出安全上限，未返回不完整选集');
}
async function loadDetail(link){if(link===SOUJU.site+'/widget/ai-quota')return (await loadAiQuotaStatus())[0];var p=sjParse(link),detail=await sjApi('/v1/catalog/'+p.id);if(detail.id!==p.id)throw new Error('影片详情不匹配');var episodes;
 try{episodes=await sjAllEpisodes(p.id);}catch(error){if(error.code!=='EPISODES_INCOMPLETE')throw error;episodes=await sjAllEpisodes(p.id);}
 var item=sjItem(detail);item.link=link;item.id=link;
 var marked=sjText(detail.remarks).match(/更新至\s*(\d+)\s*[集话期]/),summary='当前季实际取得 '+episodes.length+' 集'+(episodes.reportedTotal!=null?'（已核对分集接口数量）':'（分集接口分页已结束，未提供总数）');
 if(marked){summary='原站标注更新至 '+marked[1]+' 集；'+summary;if(Number(marked[1])!==episodes.length)summary+='；标注与当前季数量不同，请检查其他季或稍后刷新';}
 item.description=(item.description?item.description+' · ':'')+summary;
 item.episodeItems=episodes.map(function(row){var e=row.episode,l=sjEpisodeLink(p.id,e.id,row.offset);return {id:l,type:'url',link:l,title:sjText(e.display_name||e.title||'分集'),coverUrl:item.coverUrl,mediaType:item.mediaType};});
 item.childItems=[];
 (detail.variants||[]).forEach(function(v){if(v.id!==p.id&&v.has_playback){var l=sjLink(v.id);item.childItems.push({id:l,type:'url',link:l,title:sjText(v.season_label||v.title||'其他季'),coverUrl:item.coverUrl});}});
 return item;
}
/* ==================================================================
 * 游客身份池 + AI 线路引擎（实测口径, 2026-12-01 ai.baipiaozhe.com）
 *   POST /v1/users/anonymous {anonymous_id}
 *     · 新 anonymous_id -> 新游客账号（游客每日 900,000 词元）
 *     · 同 anonymous_id -> 同一账号，等价于会话续期，额度不重置
 *   GET  /v1/playback/resolve/{episode_token}
 *     · 返回 line_options：resolve_mode=direct 的是"访客直连"(0 词元)，
 *       resolve_mode=parse 的是 AI 官方线路(消耗词元，ticket 在 url 的 resolve:// 前缀里)
 *   POST /v1/playback/resolve-line?view=compact {ticket}
 *     · 成功 200/201，带 quota_delta.used_tokens（本次真实消耗，=60000×price_multiplier_bps/10000）
 *     · quota_delta 缺失或 used_tokens=0 → 零费场景（series_intro_zero 等），额度耗尽后依旧可解析
 *     · 402 playback_token_insufficient → 今日额度用尽，带 remaining_tokens 与 quota（每日 90 万）
 *     · 401 → 会话失效，可用同 anonymous_id 重新注册续期
 *   ticket 不绑定会话：池中任意身份都能解析别的身份铸出的 ticket
 * ================================================================== */
var SjGuestDailyLimit = 900000;   // 服务器口径：游客每日词元
var SjAiUnitCost = 60000;         // 单次 AI 解析基准消耗
var SjAiRotateMax = 6;            // 单次解析最多轮换身份次数
var SjPoolMax = 24;               // 身份池上限
var SjResolveTtl = 20 * 60 * 1000; // 解析结果缓存（重看不烧额度）
var SjProbeTtl = 5 * 60 * 1000;    // 直连探活缓存
var SjPoolKey = 'souju.pool.v3', SjCachKey = 'souju.cache.v3';
var sjPoolState = null, sjCachState = null, sjRegFlight = null, sjRegAt = 0;
var sjEngineStat = { hit: 0, miss: 0, rot: 0, free: 0, spend: 0, fail: 0 };

function sjBjDay() { return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); }
function sjFmt(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
async function sjStore(key, val) { try { if (CCTVStorage && CCTVStorage.set) await CCTVStorage.set(key, JSON.stringify(val)); } catch (e) {} }
async function sjLoad(key) {
  try {
    if (!CCTVStorage || !CCTVStorage.get) return null;
    var raw = await CCTVStorage.get(key); if (!raw) return null;
    var v = JSON.parse(raw); return v && typeof v === 'object' ? v : null;
  } catch (e) { return null; }
}

/* ---------------- Cookie 提取（兼容 string / array / 多 header 合并） ---------------- */
function sjHeaderText(headers) {
  if (!headers) return '';
  if (typeof headers === 'string') return headers;
  var out = [];
  Object.keys(headers).forEach(function (k) {
    if (String(k).toLowerCase() !== 'set-cookie') return;
    var v = headers[k];
    if (Array.isArray(v)) out = out.concat(v.map(String)); else if (v != null) out.push(String(v));
  });
  return out.join(', ');
}
function sjCookieFrom(headers) {
  var t = sjHeaderText(headers), re = /ai_movie_session=(ums_[^;,\s]+)/g, m, best = null;
  while ((m = re.exec(t))) best = m[1];
  if (best) return 'ai_movie_session=' + best;
  var m2 = t.match(/ai_movie_session=([^;,\s]+)/);
  return m2 ? 'ai_movie_session=' + m2[1] : null;
}

/* ---------------- 身份池 ---------------- */
async function sjPool() {
  if (sjPoolState) return sjPoolState;
  var p = await sjLoad(SjPoolKey), day = sjBjDay();
  if (!p || p.v !== 3 || !Array.isArray(p.list)) p = { v: 3, list: [], cur: '', rot: 0, at: Date.now() };
  p.list = p.list.filter(function (x) { return x && typeof x.v === 'string' && /^web_[A-Za-z0-9]{8,80}$/.test(x.v); });
  p.list.forEach(function (x) {
    x.used = Number(x.used) || 0; x.n = Number(x.n) || 0; x.dead = x.dead ? 1 : 0;
    if (x.d !== day) { x.d = day; x.used = 0; x.n = 0; x.dead = 0; x.rem = null; }  // 北京时间跨天：额度重置
  });
  p.list.sort(function (a, b) { return (Number(b.t) || 0) - (Number(a.t) || 0); });
  p.list = p.list.slice(0, SjPoolMax);
  sjPoolState = p;
  return p;
}
async function sjPoolSave() { if (sjPoolState) await sjStore(SjPoolKey, sjPoolState); }
function sjPoolAffordable(p, cost) {
  var day = sjBjDay();
  var alive = p.list.filter(function (x) {
    return x && x.c && !x.dead && x.d === day && (Number(x.used) || 0) + (cost || 0) <= SjGuestDailyLimit;
  });
  alive.sort(function (a, b) { return (Number(a.used) || 0) - (Number(b.used) || 0) || (Number(a.t) || 0) - (Number(b.t) || 0); });
  return alive[0] || null;
}
/* 免费试探专用：拿一个"今天额度已耗尽"的身份去试零费场景（402 也不损失词元） */
function sjPoolDead(p) {
  var day = sjBjDay();
  var dead = p.list.filter(function (x) { return x && x.c && x.dead && x.d === day; });
  dead.sort(function (a, b) { return (Number(b.t) || 0) - (Number(a.t) || 0); });
  return dead[0] || null;
}
async function sjRegisterIdentity(reason) {
  var gap = 700 - (Date.now() - sjRegAt);
  if (gap > 0) await new Promise(function (r) { setTimeout(r, gap); });
  sjRegAt = Date.now();
  var vid = 'web_' + sjNonce() + sjNonce().slice(0, 8);
  var r = await sjRaw('/v1/users/anonymous', { anonymous_id: vid }), d = sjData(r);
  var cookie = sjCookieFrom(r.headers);
  if (!cookie) throw new Error('运行时未回传 set-cookie，无法创建游客会话（请更新 Forward/Rex 客户端）');
  var exp = Date.parse(d.expires_at);
  var rec = {
    v: vid, c: cookie, u: String(d.user && d.user.id || ''), d: sjBjDay(),
    e: Number.isFinite(exp) ? exp : Date.now() + 86400000,
    used: 0, n: 0, t: Date.now(), dead: 0, rem: null, why: reason || ''
  };
  var p = await sjPool();
  p.list.unshift(rec);
  p.list = p.list.slice(0, SjPoolMax);
  p.cur = vid; p.rot = (Number(p.rot) || 0) + 1; p.at = Date.now();
  await sjPoolSave();
  return rec;
}
async function sjEnsureIdentity(cost, reason) {
  var p = await sjPool();
  var pick = sjPoolAffordable(p, cost || 0);   // 只挑"额度还付得起"的活身份，绝不复用已耗尽身份
  if (pick && pick.c) return pick;
  if (sjRegFlight) return sjRegFlight;
  sjRegFlight = (async function () {
    try { return await sjRegisterIdentity(reason || '补新游客'); }
    finally { sjRegFlight = null; }
  })();
  return sjRegFlight;
}
async function sjRefreshIdentity(rec) {  // 同 anonymous_id 重注册 = 原账号续期，额度不重置
  var r = await sjRaw('/v1/users/anonymous', { anonymous_id: rec.v }), d = sjData(r);
  var cookie = sjCookieFrom(r.headers);
  if (!cookie) throw new Error('游客会话续期失败，请稍后重试');
  rec.c = cookie;
  rec.e = Date.parse(d.expires_at) || Date.now() + 86400000;
  rec.t = Date.now();
  await sjPoolSave();
  return rec;
}
async function sjApiAs(rec, path, body) {
  if (!rec.c) await sjRefreshIdentity(rec);
  var r = await sjRaw(path, body, rec.c);
  var st = r.statusCode || r.status;
  if (st === 401) { await sjRefreshIdentity(rec); r = await sjRaw(path, body, rec.c); st = r.statusCode || r.status; }
  if (st === 429) { await new Promise(function (x) { setTimeout(x, 1200); }); r = await sjRaw(path, body, rec.c); }
  return r;
}

/* ---------------- 缓存（省额度的关键：同一集同一条线路 20 分钟内复用） ---------------- */
async function sjCache() {
  if (sjCachState) return sjCachState;
  var c = await sjLoad(SjCachKey);
  if (!c || c.v !== 3) c = { v: 3, ai: {}, tk: {}, dp: {}, pb: {}, zh: {} };
  ['ai', 'tk', 'dp', 'pb', 'zh'].forEach(function (k) { if (!c[k] || typeof c[k] !== 'object') c[k] = {}; });
  sjCachState = c;
  return c;
}
async function sjCachePut(kind, key, val) {
  var c = await sjCache();
  if (val == null) { delete c[kind][key]; } else { c[kind][key] = val; }
  var keys = Object.keys(c[kind]);
  if (keys.length > 200) {
    keys.sort(function (a, b) { return (Number(c[kind][a] && c[kind][a].at) || 0) - (Number(c[kind][b] && c[kind][b].at) || 0); });
    keys.slice(0, keys.length - 200).forEach(function (k) { delete c[kind][k]; });
  }
  await sjStore(SjCachKey, c);
}

/* ---------------- AI 线路 ---------------- */
function sjIsAiLine(l) { return !!l && (l.resolve_required === true || l.resolve_mode === 'parse' || l.url_kind === 'resolve_ticket'); }
function sjAiCostOf(line) {
  var bps = Number(line && line.price_multiplier_bps);
  if (!Number.isFinite(bps) || bps <= 0) bps = 10000;
  return Math.max(0, Math.round(SjAiUnitCost * bps / 10000));
}
function sjPickAiLine(lines, source) {
  if (!lines || !lines.length) return null;
  if (source && source !== 'recommended') {
    var byProvider = lines.filter(function (l) { return l.provider_id === source; });
    if (byProvider.length) return byProvider[0];
  }
  var selected = lines.filter(function (l) { return l.selected; });
  var pool = selected.concat(lines.filter(function (l) { return !l.selected; }));
  return pool.filter(function (l) { return !(Number(l.minimum_user_level) > 0); })[0] || pool[0] || null;
}
/* AI 线路的解析凭证：优先 resolve_ticket 字段，其次 url 的 resolve:// 前缀。
   ticket 不绑定会话，池内任意游客身份都能解析，便于额度用尽后无缝换身份。 */
function sjAiTicket(line) {
  var ticket = String(line && line.resolve_ticket || '').trim();
  var url = String(line && line.url || '');
  if (!ticket) {
    if (url.indexOf('resolve://') === 0) ticket = url.slice(10);
    else if (line && line.url_kind === 'resolve_ticket') ticket = url;
  }
  if (!ticket || ticket.length > 4096) throw new Error('AI线路解析凭证无效，请重新进入影片详情');
  return ticket;
}
function sjQuotaError(r, data) {
  var total = sjFmt(SjGuestDailyLimit - (Number(data && data.remaining_tokens) || 0));
  var e = new Error('游客今日词元已用尽（' + total + '/' + sjFmt(SjGuestDailyLimit) + '），已自动轮换新游客身份重试');
  e.status = 402;
  e.apiCode = String(data && (data.code || data.state) || 'playback_token_insufficient');
  e.required = Number(data && data.required_tokens) || 0;
  e.remaining = Number(data && data.remaining_tokens) || 0;
  e.quota = data && data.quota || null;
  return e;
}
function sjRespOf(r) {
  var data = r && r.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
  return { st: Number(r && (r.statusCode || r.status)) || 0, data: data, code: String(data && (data.code || data.state) || '') };
}
function sjIsQuotaResp(x) { return x.st === 402 || /insufficient|quota_exceeded/.test(x.code); }

async function sjAiFinish(data, rec, ctx, used) {
  var line = data && data.line || {};
  var url = String(line.url || ''), kind = String(line.url_kind || '');
  if (!/^https?:\/\//.test(url)) { sjEngineStat.fail++; throw new Error('AI线路未返回可播放地址，请换一条AI源或直连'); }
  var headers = {};
  Object.keys(line.headers || {}).forEach(function (k) { if (!/^(cookie|authorization)$/i.test(k)) headers[k] = String(line.headers[k]); });
  if (line.userAgent) headers['User-Agent'] = String(line.userAgent);
  var hls = kind === 'm3u8' || /\.m3u8(?:[?#]|$)/i.test(url);
  if (hls) { try { url = (await sjProbeHls({ url: url, customHeaders: headers })).url; } catch (e) { /* 探活失败也照常返回原地址 */ } }
  var label = sjText(line.display_label || line.label || ctx.provider || '官方线路');
  if (used === 0) await sjCachePut('zh', ctx.key, { at: Date.now(), sc: String(line.token_scenario || '') });
  var out = {
    u: url, h: headers, k: hls ? 'm3u8' : kind, at: Date.now(), lab: label,
    used: used, zero: used === 0, sc: String(line.token_scenario || ''),
    who: rec.u || rec.v, left: Math.max(0, SjGuestDailyLimit - (Number(rec.used) || 0))
  };
  await sjCachePut('ai', ctx.key, out);
  return Object.assign({ cached: false }, out);
}

async function sjAiResolve(ticket, meta) {
  var vodId = meta && meta.vod || '', epId = meta && meta.ep || '', provider = meta && meta.provider || '';
  var key = vodId + '|' + epId + '|' + provider;
  var ctx = { vod: vodId, ep: epId, provider: provider, key: key };
  var c = await sjCache();
  var hit = c.ai[key];
  if (hit && Date.now() - (Number(hit.at) || 0) < SjResolveTtl && /^https?:\/\//.test(String(hit.u || ''))) {
    sjEngineStat.hit++;
    return Object.assign({ cached: true, who: '' }, hit);
  }
  var zeroHint = !!c.zh[key];                       // 零费提示按"片+集+线路"记，避免把整部剧当成免费
  var cost = zeroHint ? 0 : sjAiCostOf(meta && meta.line);
  var lastError = null, rotations = 0, hintMissed = false;

  // 免费试探：池里若有今日已耗尽身份，先用它解析一次。零费场景（*_zero）即便额度耗尽也能出地址，
  // 命中即省下一个新鲜游客身份；若返回 402 也不损失任何词元。
  if (!zeroHint) {
    var p0 = await sjPool();
    var deadOne = sjPoolDead(p0);
    if (deadOne) {
      var pr = sjRespOf(await sjApiAs(deadOne, '/v1/playback/resolve-line?view=compact', { ticket: ticket }));
      if ((pr.st === 200 || pr.st === 201) && pr.data && pr.data.line && /^https?:\/\//.test(String(pr.data.line.url || ''))) {
        sjEngineStat.free++;
        return await sjAiFinish(pr.data, deadOne, ctx, 0);
      }
    }
  }

  for (var attempt = 0; attempt <= SjAiRotateMax; attempt++) {
    var rec = await sjEnsureIdentity(cost, 'AI线路');
    if (cost > 0) { rec.used = (Number(rec.used) || 0) + cost; await sjPoolSave(); } // 预留，防并发同一身份超支
    var x = sjRespOf(await sjApiAs(rec, '/v1/playback/resolve-line?view=compact', { ticket: ticket }));

    if (sjIsQuotaResp(x)) {
      // 情况一：本来以为是零费场景，其实要收费 → 清掉提示、按真实价格重挑身份，不计轮换
      if (cost === 0 && !hintMissed) {
        hintMissed = true;
        await sjCachePut('zh', key, null);
        cost = sjAiCostOf(meta && meta.line);
        rec.used = Math.max(Number(rec.used) || 0, SjGuestDailyLimit - (Number(x.data && x.data.remaining_tokens) || 0));
        rec.dead = 1; rec.why = '零费提示落空, 该身份付不起本次解析';
        await sjPoolSave();
        continue;
      }
      lastError = sjQuotaError(null, x.data);
      rec.dead = 1;
      rec.rem = Number(x.data && x.data.remaining_tokens) || 0;
      rec.used = Math.max(Number(rec.used) || 0, SjGuestDailyLimit - rec.rem);
      rec.why = '402 额度用尽';
      await sjPoolSave();
      sjEngineStat.rot++;
      rotations++;
      if (rotations > SjAiRotateMax) break;
      continue;
    }
    if (x.st === 429) {
      if (cost > 0) { rec.used = Math.max(0, (Number(rec.used) || 0) - cost); await sjPoolSave(); }
      lastError = new Error('原站请求过于频繁，已暂停本次解析'); lastError.code = 'RATE_LIMIT';
      await new Promise(function (rr) { setTimeout(rr, 900); });
      continue;
    }
    if (x.st !== 200 && x.st !== 201) {
      if (cost > 0) { rec.used = Math.max(0, (Number(rec.used) || 0) - cost); await sjPoolSave(); }
      sjEngineStat.fail++;
      throw sjData({ statusCode: x.st, status: x.st, data: x.data });
    }

    var used = Number(x.data && x.data.quota_delta && x.data.quota_delta.used_tokens);
    if (!Number.isFinite(used) || used < 0) used = 0;
    if (cost > 0) rec.used = Math.max(0, (Number(rec.used) || 0) - cost + used); // 预留换真实消耗
    else rec.used = (Number(rec.used) || 0) + used;
    if (used > 0) sjEngineStat.spend += used; else sjEngineStat.free++;
    rec.n = (Number(rec.n) || 0) + 1; rec.t = Date.now(); rec.dead = 0;
    await sjPoolSave();
    return await sjAiFinish(x.data, rec, ctx, used);
  }
  sjEngineStat.fail++;
  throw lastError || new Error('AI线路解析失败，请稍后重试或改用直连线路');
}

/* ---------------- 直连线路 ---------------- */
function sjDirectLines(bundle) {
  var seen = {}, out = [];
  (bundle && bundle.line_options || []).forEach(function (l) {
    if (!l || l.minimum_user_level > 0 || l.resolve_required || l.resolved === false || l.resolve_mode === 'parse') return;
    if (!/^https?:\/\//.test(String(l.url || '')) || seen[l.url]) return;
    seen[l.url] = true;
    var headers = {};
    Object.keys(l.headers || {}).forEach(function (k) { if (!/^(cookie|authorization)$/i.test(k)) headers[k] = String(l.headers[k]); });
    if (l.userAgent) headers['User-Agent'] = String(l.userAgent);
    out.push({
      name: sjText(l.display_label || l.label || l.provider_name || '直连线路'),
      url: l.url, customHeaders: headers,
      _key: String(l.playback_source_id || l.provider_id || l.label || ''),
      _hls: l.url_kind === 'm3u8' || /\.m3u8(?:[?#]|$)/i.test(l.url),
      _w: Number(l.preference_weight) || 0
    });
  });
  out.sort(function (a, b) { return b._w - a._w; });
  return out;
}
async function sjPlaybackBundle(epToken, key) {
  var c = await sjCache(), hit = c.dp[key];
  if (hit && Date.now() - (Number(hit.at) || 0) < 6 * 60 * 1000 && hit.d) return hit.d;
  var rec = await sjEnsureIdentity(0, '线路清单');
  var r = await sjApiAs(rec, '/v1/playback/resolve/' + sjId(epToken));
  var d = sjData(r);
  if (!d.current_episode || !Array.isArray(d.line_options)) throw new Error('播放线路数据异常，请重新进入详情');
  await sjCachePut('dp', key, { at: Date.now(), d: d });
  return d;
}
async function resolveResource(params) {
  params = params || {};
  var link = String(params.link || params.id || '');
  var m = link.match(/^https:\/\/ai\.baipiaozhe\.com\/player\/(av_[A-Za-z0-9_-]+)\/episode\/(av_[A-Za-z0-9_-]+)\?offset=(\d+)$/), id, ep, offset;
  if (m) { id = m[1]; ep = m[2]; offset = Number(m[3]); } else { var p = sjParse(link); id = p.id; offset = p.offset; }
  if (!Number.isSafeInteger(offset) || offset > 10000) throw new Error('分集页码无效');

  var page = await sjEpisodes(id, offset);
  var target = ep ? page.episodes.filter(function (e) { return e.id === ep; })[0] : page.episodes[0];
  if (!target || !target.token) throw new Error('该影片中未找到所选分集，请重新进入详情');

  var cacheKey = id + '|' + target.id;
  var bundle = await sjPlaybackBundle(target.token, cacheKey);
  var direct = sjDirectLines(bundle);
  var aiLines = (bundle.line_options || []).filter(sjIsAiLine);
  var mode = String(params.lineMode || 'auto');
  var day = sjBjDay();
  var poolSnap = await sjPool();
  var poolInfo = '游客池 ' + poolSnap.list.filter(function (x) { return x.c && !x.dead; }).length + ' 个可用 / 今日轮换 ' + (poolSnap.rot || 0) + ' 次';

  async function directOnly(prefix) {
    if (!direct.length) throw new Error('此分集没有访客直连线路，请稍后重试或改用AI线路');
    var picked = await sjSelectLines(direct, cacheKey, 'auto');
    return picked.map(function (line) {
      return Object.assign({}, line, {
        name: (prefix || '直连 · ') + line.name,
        description: (line.description || '') + (prefix ? '（本次未走AI，未消耗词元）' : '')
      });
    });
  }

  if (mode === 'all' || mode === 'direct') return directOnly('直连 · ');
  if (mode === 'directFirst') {
    try { return await directOnly('直连 · '); } catch (directError) {
      if (!aiLines.length) throw directError;
    }
  }

  var aiLine = sjPickAiLine(aiLines, params.aiSource || 'recommended');
  if (!aiLine) {
    if (direct.length) return directOnly('直连 · ');
    throw new Error('此分集暂无可用线路（AI与直连均无）');
  }
  try {
    var ticket = sjAiTicket(aiLine);
    var got = await sjAiResolve(ticket, { vod: id, ep: target.id, provider: aiLine.provider_id, line: aiLine });
    var quotaText = got.zero
      ? '零费场景' + (got.sc ? '(' + got.sc + ')' : '') + '，本次未消耗词元'
      : '本次消耗 ' + sjFmt(got.used) + ' 词元，该游客今日剩余约 ' + sjFmt(got.left);
    var head = {
      name: 'AI · ' + (got.lab || aiLine.label || '官方线路'),
      url: got.u, customHeaders: got.h || {}, playerType: 'app',
      description: (got.cached ? '复用20分钟内的解析结果，' : '') + quotaText + '；' + poolInfo + '；' + (got.sc ? '场景 ' + got.sc : '')
    };
    var tail = [];
    direct.slice(0, 3).forEach(function (l) {
      tail.push(Object.assign({}, sjPublicLine(l, false), {
        name: '直连 · ' + l.name,
        description: '同片同集直连备用线路，不消耗词元；AI线路卡顿时可手动切换'
      }));
    });
    return [head].concat(tail);
  } catch (error) {
    var msg = String(error && error.message || '');
    var quotaish = !!error && (error.status === 402 || /insufficient|quota_exceeded/.test(String(error.apiCode || ''))
      || /额度|轮换|已用尽/.test(msg));
    var poolBroken = /游客|注册|会话|set-cookie|凭证/.test(msg);
    if ((quotaish || poolBroken) && direct.length) {
      var fallback = await directOnly('直连 · ');
      return fallback.map(function (line) {
        return Object.assign({}, line, {
          description: (quotaish
            ? 'AI线路已按 ' + SjAiRotateMax + ' 次轮换仍无额度，自动切换同片同集直连（未再重试AI）。'
            : '游客身份池本轮不可用（' + msg.slice(0, 40) + '），已自动切换同片同集直连。') + (line.description || '')
        });
      });
    }
    if (direct.length && /暂不可用|未返回可播放地址|清单/.test(msg)) return directOnly('直连 · ');
    throw error;
  }
}

/* ---------------- 线路探活与排序 ---------------- */
function sjPublicLine(line, verified) {
  return {
    name: line.name, url: line.url, customHeaders: line.customHeaders,
    description: verified ? 'HLS 主/子清单已检查；不代表全部视频分片均可播放' : '访客直连线路（未读取媒体内容）'
  };
}
function sjRelative(base, ref) {
  if (/^https?:\/\//i.test(ref)) return ref;
  if (/^\/\//.test(ref)) return base.split(':')[0] + ':' + ref;
  var m = base.match(/^(https?:\/\/[^/]+)(\/[^?#]*)?/i);
  if (!m) throw new Error('播放清单地址无效');
  if (/^\?/.test(ref)) return m[1] + (m[2] || '/') + ref;
  var path = ref.charAt(0) === '/' ? ref : (m[2] || '/').replace(/[^/]*$/, '') + ref;
  var parts = path.split('/'), clean = [];
  parts.forEach(function (p) { if (p === '..') clean.pop(); else if (p !== '.') clean.push(p); });
  return m[1] + clean.join('/');
}
async function sjProbeHls(line) {
  var reads = 0;
  async function read(url, depth) {
    if (depth >= 3 || reads >= 5) throw new Error('播放清单检查达到上限');
    reads++;
    var r = await CCTVHttp.get(url, { headers: line.customHeaders }), status = r.statusCode || r.status;
    if (status === 429) { var limited = new Error('播放线路请求过于频繁，请稍后重试'); limited.code = 'RATE_LIMIT'; throw limited; }
    if (status !== 200 || typeof r.data !== 'string' || r.data.length > 1024 * 1024 || !/^\s*#EXTM3U/.test(r.data)) throw new Error('播放清单不可用');
    if (!/#EXT-X-STREAM-INF:/.test(r.data)) {
      if (!r.data.split(/\r?\n/).some(function (x) { return x.trim() && x.trim().charAt(0) !== '#'; })) throw new Error('播放清单为空');
      return { url: url };
    }
    var lines = r.data.split(/\r?\n/), variants = [];
    for (var i = 0; i < lines.length; i++) {
      if (!/^#EXT-X-STREAM-INF:/.test(lines[i])) continue;
      var resolution = lines[i].match(/RESOLUTION=(\d+)x(\d+)/), bw = lines[i].match(/(?:^|,)BANDWIDTH=(\d+)/), ref = '';
      for (var j = i + 1; j < lines.length; j++) {
        var next = lines[j].trim();
        if (next && next.charAt(0) !== '#') { ref = next; break; }
        if (/^#EXT-X-STREAM-INF:/.test(next)) break;
      }
      if (ref) variants.push({ url: sjRelative(url, ref), pixels: resolution ? Number(resolution[1]) * Number(resolution[2]) : 0, bandwidth: bw ? Number(bw[1]) : 0 });
    }
    if (!variants.length) throw new Error('主清单未返回子清单');
    variants.sort(function (a, b) { return b.pixels - a.pixels || b.bandwidth - a.bandwidth; });
    for (var v = 0; v < Math.min(variants.length, 2); v++) {
      try { return await read(variants[v].url, depth + 1); } catch (e) { if (e.code === 'RATE_LIMIT') throw e; }
    }
    throw new Error('子清单暂不可用');
  }
  return read(line.url, 0);
}
var sjLineFlights = {};
async function sjSelectLines(lines, key, mode) {
  if (['auto', 'all'].indexOf(mode) < 0) throw new Error('线路选择无效');
  if (mode === 'all') return lines.map(function (l) { return sjPublicLine(l, false); });
  if (sjLineFlights[key]) return sjLineFlights[key];
  var task = (async function () {
    var c = await sjCache();
    var hints = await sjGet('lineHints') || {}, hint = hints[key];
    var ranked = lines.map(function (l, i) { return { l: l, i: i }; }).sort(function (a, b) {
      var recent = hint && hint.time > Date.now() - 10 * 60000 && hint.time <= Date.now() + 60000;
      return (recent && b.l._key === hint.source ? 1 : 0) - (recent && a.l._key === hint.source ? 1 : 0) || a.i - b.i;
    }).map(function (x) { return x.l; });
    var candidates = ranked.filter(function (l) { return l._hls; }).slice(0, 8), good = [], limited = null;
    // 两两并行探活，最多 8 条候选，收满 3 条就停；不下载媒体与密钥
    for (var off = 0; off < candidates.length && good.length < 3; off += 2) {
      var batch = candidates.slice(off, off + 2);
      var results = await Promise.all(batch.map(async function (l) {
        var pk = 'pb|' + l.url, cached = c.pb[pk];
        if (cached && Date.now() - (Number(cached.at) || 0) < SjProbeTtl) {
          if (cached.ok) return { line: Object.assign({}, l, { url: cached.u || l.url }), ms: 0 };
          return null;
        }
        var start = Date.now();
        try {
          var checked = await sjProbeHls(l);
          await sjCachePut('pb', pk, { at: Date.now(), ok: 1, u: checked.url });
          return { line: Object.assign({}, l, { url: checked.url }), ms: Date.now() - start };
        } catch (e) {
          await sjCachePut('pb', pk, { at: Date.now(), ok: 0 });
          if (e.code === 'RATE_LIMIT') limited = e;
          return null;
        }
      }));
      if (limited) throw limited;
      results.forEach(function (x) { if (x) good.push(x); });
    }
    if (good.length) {
      good.sort(function (a, b) { return a.ms - b.ms; });
      good = good.slice(0, 3);
      hints[key] = { source: good[0].line._key, time: Date.now() };
      var keys = Object.keys(hints).sort(function (a, b) { return hints[b].time - hints[a].time; });
      keys.slice(30).forEach(function (k) { delete hints[k]; });
      await sjSet('lineHints', hints);
      return good.map(function (x) { return sjPublicLine(x.line, true); });
    }
    var other = ranked.filter(function (l) { return !l._hls; });
    if (other.length) return other.map(function (l) { return sjPublicLine(l, false); });
    throw new Error('已检查的 ' + candidates.length + ' 条 HLS 线路暂不可用，可选择“全部直连”手动切换或稍后重试');
  })();
  sjLineFlights[key] = task;
  try { return await task; } finally { delete sjLineFlights[key]; }
}

/* ---------------- 额度 / 身份池状态 ---------------- */
async function loadAiQuotaStatus() {
  var link = SOUJU.site + '/widget/ai-quota', day = sjBjDay();
  var item = { id: link, type: 'url', link: link, title: 'AI额度与游客池', description: '', episodeItems: [] };
  try {
    var p = await sjPool(), c = await sjCache();
    var alive = p.list.filter(function (x) { return x.c && !x.dead && x.d === day; });
    var dead = p.list.filter(function (x) { return x.d === day && x.dead; });
    var used = p.list.reduce(function (s, x) { return s + (x.d === day ? (Number(x.used) || 0) : 0); }, 0);
    var capacity = alive.length * SjGuestDailyLimit;
    var cachedAi = Object.keys(c.ai || {}).length;
    item.title += ' · 可用 ' + alive.length + ' 个游客';
    item.description = '北京时间 ' + day + '；池内可用游客身份 ' + alive.length + ' 个，今日已耗尽 ' + dead.length
      + ' 个，累计轮换 ' + (p.rot || 0) + ' 次；今日已消耗约 ' + sjFmt(used) + ' 词元，剩余可用约 ' + sjFmt(Math.max(0, capacity - used))
      + ' 词元（单次 AI 解析按 ' + sjFmt(SjAiUnitCost) + ' 词元估算，游客每日 ' + sjFmt(SjGuestDailyLimit) + ' 词元）。'
      + '本轮引擎统计：缓存命中 ' + sjEngineStat.hit + ' 次、实际解析 ' + sjEngineStat.spend + ' 词元、零费解析 ' + sjEngineStat.free + ' 次。'
      + '已缓存解析结果 ' + cachedAi + ' 条（20 分钟内重看不消耗词元）。'
      + (alive.length ? '' : '当前无可用游客身份，下一次解析会自动注册新游客。');
    if (p.list.length) {
      item.description += '\n身份明细：' + p.list.slice(0, 6).map(function (x, i) {
        return '#' + (i + 1) + ' ' + (x.dead ? '已耗尽' : (x.d === day ? '可用' : '跨天待重置')) + ' ' + sjFmt(Number(x.used) || 0) + '/' + sjFmt(SjGuestDailyLimit) + ' 词元';
      }).join('；');
    }
  } catch (error) {
    item.title += ' · 记录不可用';
    item.description = String(error && error.message || error) + '。可选择直连线路。';
  }
  return [item];
}
function sjAiQuotaFallbackAllowed(error) {
  return !!error && (error.status === 402
    || /token_insufficient|quota_exceeded|playback_token_insufficient/i.test(String(error.apiCode || ''))
    || /额度|词元|已用尽|轮换/.test(String(error.message || '')));
}

// BEGIN COLLECTION RUNTIME
var CollectionConfig={"description":"六类片库 · 完整分集 · 直连与AI（受原站额度限制）","poster":"https://joeshu.github.io/yqk-forward-widget/collection-poster.png","guide":"六类片库 · 完整分集 · 直连与AI（游客额度自动续）\nAI官方线路按次消耗原站词元，游客身份每日约90万；本组件维护游客身份池，额度用尽自动换新游客继续解析，并在同一集同一条线路上缓存20分钟结果，避免重复消耗。\n片单摘要为展示而缩短，详情保留全文；占位图仅表示暂无海报。新旧片以原站标注为准；旧片补录也可能出现在近期更新。"};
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
