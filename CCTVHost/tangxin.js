// 糖心Vlog · CCTVHost 适配器 v1.1.0
// 由 WeBox 解密版 tangxin.decrypted.js（WeBox.define api 1.5）转换而来；
// v1.1.0 把用户上传的 WeBox 优化版 v1.1.0 的 7 项优化按语义移植进 TVBox 格式
// （WeBox 版直接放进 CCTVHost 无法运行：运行时没有 WeBox/ctx 全局）。
// 移植：1. 索引并发去重 2. 索引 Map 化（byArtist/byTag 倒排） 3. 搜索文档延迟构建
//   4. 筛选选项动态生成（索引频次统计，失败回退硬编码；TVBox 无 filters() 入口，
//      故只算出 artistTop/tagTop 备用，可见分类仍为元数据里的 8 个固定分类）
//   5. 详情页 HTML 小 LRU 缓存 6. 播放地址补 og:video / og:video:url 候选
//   7. txText 合并空白正则、索引/页面请求上限分开（4MB/2MB）。
//   WeBox 的取消检查（ctx.signal）在 TVBox 运行时无对应物，未移植：
//   本机循环均有界（~1781 条），HTTP 层有 18s 超时兜底。
// 对外契约不变：入口函数名、返回结构、parse:0、播放头 UA + Referer + Origin。
// 关键点：
//  - 列表/搜索走 /search-index.json（JSON 索引，本地过滤+分页，不依赖 HTML）；
//  - 详情/播放解析 /videos/{id}/ 的 video#player（data-src/src），直连返回，parse=0，绝不走网页兜底；
//  - 播放带 UA + Referer + Origin 头；m3u8/mp4 按后缀判 mime；
//  - 取流多路兜底：video#player data-src -> src -> <source> -> og:video -> 全页 m3u8/mp4 链接。
// 实测（2026-12-24）：索引 1781 条；详情 video#player data-src 为 t.5gcdn.xyz 的 AES-128 加密 m3u8，
//   key（enc.key）与分片均可取；CDN 强制要求 Referer=https://tangxinvlog.pro/（无 Referer 时 m3u8/key/分片
//   全部 403），故播放必须带 customHeaders.Referer，AVPlayer 会将其用于整个 HLS 会话（含 key/分片）。
// 注意：本站为成人内容。2026-12-08 用户下令全站 18+ 已删；本站是用户 2026-12-22 明确下令
//   “放订阅里”加回的单站例外（data 20d7beb，key joeshu.tangxin）。
var Source={id:'tangxin',name:'糖心Vlog',origin:'https://tangxinvlog.pro',version:'1.1.0'};
var CCTVHostMetadata={id:'joeshu.tangxin',title:'糖心Vlog',author:'joeshu',site:Source.origin,version:'1.1.0',requiredVersion:'0.0.1',description:'糖心Vlog：JSON 索引片库、搜索、详情与直连播放。',detailCacheDuration:0,
 modules:[
  {id:'home',title:'首页推荐',functionName:'loadHome',cacheDuration:60,params:[]},
  {id:'catalog',title:'分类片库',functionName:'loadCatalog',cacheDuration:60,params:[{name:'kind',title:'分类',type:'enumeration',value:'all',enumOptions:[{title:'全部作品',value:'all'},{title:'原创精选',value:'tag:原创'},{title:'高清无码',value:'tag:高清无码'},{title:'丝袜',value:'tag:丝袜'},{title:'反差',value:'tag:反差'},{title:'调教',value:'tag:调教'},{title:'御姐',value:'tag:御姐'},{title:'剧情',value:'tag:剧情'}]},{name:'page',title:'页码',type:'page',value:'1'}]},
  {id:'searchList',title:'搜索影片',functionName:'search',cacheDuration:0,params:[{name:'keyword',title:'片名',type:'input',description:'输入片名、博主或题材'},{name:'page',title:'页码',type:'page',value:'1'}]},
  {id:'resolveResource',title:'播放线路',type:'stream',functionName:'resolveResource',cacheDuration:0,params:[]}],
 search:{title:'糖心Vlog搜索',functionName:'search',params:[{name:'keyword',title:'片名',type:'input'},{name:'page',title:'页码',type:'page',value:'1'}]}};

var TX_UA='Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
var TX_MEDIA_BASE='https://t.5gcdn.xyz/videos';
var TX_ID_RE=/^[a-z0-9_-]{4,64}$/i;
var TX_PAGE_SIZE=30;
var TX_TIMEOUT_MS=18000;
var TX_INDEX_MAX_BYTES=4*1024*1024; // 索引上限（v1.1.0 优化 7：索引/页面请求上限分开）
var TX_PAGE_MAX_BYTES=2*1024*1024;  // 详情页上限
var TX_PAGE_TTL_MS=120000;           // 详情页 HTML 缓存时间
var TX_PAGE_CACHE_MAX=12;            // 详情页 HTML 缓存条数
var TX_FILTER_ARTIST_MAX=300;        // 动态博主榜上限
var TX_FILTER_TAG_MAX=150;           // 动态题材榜上限
var TX_TOP_ARTISTS=["Nana","桥本香菜","饼干姐姐","小晚酱","玩偶姐姐","狮子座","情深叉喔","小欣奈","冉冉学姐","苏畅","西野加奈","苏小涵","萌崽儿","Yuzukitty柚子猫","Make性专家","喵叽小糯","粉色情人","兮兮baby","兔美酱","小水水","白菜妹妹","嫩小兔","林婉婉","柚奈","诺诺"];
var TX_TOP_TAGS=["丝袜","高潮","反差","足交","原创","巨乳","内射","调教","高清无码","勾引","御姐","淫语","自慰","白虎","深喉","cospaly","后入","萝莉","少女","道具","制服","黑丝","剧情","潮喷"];

var txIndexCache=null;
var txIndexPending=null; // 进行中的索引请求（并发去重，优化 1）
var txPageCache=new Map(); // id -> {at, html}，详情页 HTML 小 LRU 缓存（优化 5）

// ---- 基础工具 ----
function txText(v,maxLen){
  // \s 已包含 \u00a0；(?:&nbsp;|\s)+ 一次完成实体与连续空白折叠（与原版三段 replace 等价，优化 7）
  var s=String(v==null?'':v).replace(/<[^>]*>/g,'').replace(/(?:&nbsp;|\s)+/g,' ').trim();
  if(!s)return '';
  return maxLen&&s.length>maxLen?s.slice(0,maxLen):s;
}
function txIdOK(v){return TX_ID_RE.test(String(v==null?'':v).trim());}
function txPage(v){var n=Math.floor(Number(v)||1);if(!Number.isSafeInteger(n)||n<1||n>500)throw new Error('页码无效');return n;}
function txSafeUrl(raw,base){
  var s=String(raw||'').trim();
  if(!s||/^(?:data:|javascript:|about:|#)/i.test(s))return '';
  if(/^\/\//.test(s))s='https:'+s;
  else if(s.charAt(0)==='/'&&base)s=String(base).replace(/\/$/,'')+s;
  else if(!/^https?:\/\//i.test(s)&&base)s=String(base).replace(/\/$/,'')+'/'+s.replace(/^\//,'');
  if(!/^https:\/\//i.test(s)||s.length>8192||/[\s\\\x00-\x1f]/.test(s))return '';
  return s;
}
function txDetectMime(url){
  var clean=String(url||'').split(/[?#]/)[0].toLowerCase();
  if(/\.m3u8$/.test(clean))return 'application/vnd.apple.mpegurl';
  if(/\.mp4$/.test(clean))return 'video/mp4';
  if(/\.mpd$/.test(clean))return 'application/dash+xml';
  return 'application/vnd.apple.mpegurl';
}
function txNormalize(text){
  var s=String(text||'');
  return (typeof s.normalize==='function'?s.normalize('NFKC'):s).toLowerCase();
}

// ---- 网络 ----
async function txFetchText(url,referer,opts){
  opts=opts||{};
  var maxBytes=opts.maxBytes||TX_PAGE_MAX_BYTES;
  var timeoutMs=opts.timeoutMs||TX_TIMEOUT_MS;
  var r;
  try{
    r=await CCTVHttp.get(url,{headers:{'User-Agent':TX_UA,'Accept':'text/html,application/json,text/plain,*/*','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8',...(referer?{'Referer':referer}:{})},timeout:timeoutMs});
  }catch(e){
    if(/timed?out|超时/i.test(e&&e.message||''))throw new Error('本站请求超时，请稍后重试或检查网络');
    throw new Error('本站网络请求失败，请检查网络后重试');
  }
  var status=Number(r.statusCode||r.status||0);
  if(status===429)throw new Error('请求过于频繁，请稍后重试');
  if(status===404||status===410)throw new Error('请求的作品或页面不存在');
  if(status<200||status>=300)throw new Error('本站接口暂不可用（HTTP '+status+'）');
  // 注意：CCTVHttp 会把 JSON 响应自动 parse 成对象；这里要还原成文本，
  // 否则 JSON 索引会被判成“空白内容”。HTML 不是合法 JSON，会保持字符串。
  var body=typeof r.data==='string'?r.data:(r.data!=null?JSON.stringify(r.data):'');
  if(!body.trim())throw new Error('站点返回空白内容');
  if(body.length>maxBytes)throw new Error('站点返回内容过大');
  return body;
}

// ---- 索引（JSON） ----
// 并发去重（优化 1）：首页多路同时调用时只下载一次 search-index.json，进行中的请求直接复用。
// Map 化（优化 2）：一次构建 byArtist/byTag 倒排，筛选从 O(全量) 降为 O(命中数)。
// 搜索文档延迟构建（优化 3）：载入时不再为全量条目做归一化，首次搜索才建并缓存。
async function txFetchIndex(refresh){
  var now=Date.now();
  if(!refresh&&txIndexCache&&now-txIndexCache.savedAt<300000)return txIndexCache.index;
  if(txIndexPending)return txIndexPending;
  var promise=txBuildIndex().then(function(idx){
    if(txIndexPending===promise)txIndexPending=null;
    txIndexCache={savedAt:Date.now(),index:idx};
    return idx;
  },function(err){
    if(txIndexPending===promise)txIndexPending=null;
    throw err;
  });
  txIndexPending=promise;
  return promise;
}
async function txBuildIndex(){
  var rawText=await txFetchText(Source.origin+'/search-index.json',Source.origin+'/',{maxBytes:TX_INDEX_MAX_BYTES});
  var raw;
  try{raw=JSON.parse(rawText);}catch(e){throw new Error('作品索引 JSON 解析失败');}
  if(!Array.isArray(raw))throw new Error('作品索引数据结构无效');
  var entries=[],seen={},byArtist=new Map(),byTag=new Map(),artistCount=new Map(),tagCount=new Map();
  for(var i=0;i<raw.length;i++){
    var item=raw[i];
    if(!Array.isArray(item)||item.length<6)continue;
    var id=String(item[0]==null?'':item[0]).trim();
    var title=txText(item[1],240);
    if(!txIdOK(id)||!title||seen[id])continue;
    seen[id]=true;
    var artist=txText(item[2],120);
    var tags=Array.isArray(item[3])?item[3].map(function(t){return txText(t,60);}).filter(Boolean):[];
    var entry={id:id,title:title,artist:artist,tags:tags,duration:txText(item[4],32),mediaId:txText(item[5],128),desc:txText(item[6],2000),doc:null};
    entries.push(entry);
    if(artist){
      var al=byArtist.get(artist);
      if(!al){al=[];byArtist.set(artist,al);}
      al.push(entry);
      artistCount.set(artist,(artistCount.get(artist)||0)+1);
    }
    for(var j=0;j<tags.length;j++){
      var tag=tags[j];
      var tl=byTag.get(tag);
      if(!tl){tl=[];byTag.set(tag,tl);}
      // 同一作品里重复标签只记一次，避免筛选结果重复
      if(tl[tl.length-1]!==entry)tl.push(entry);
      tagCount.set(tag,(tagCount.get(tag)||0)+1);
    }
  }
  if(!entries.length)throw new Error('作品索引中未找到有效条目');
  return {entries:entries,byArtist:byArtist,byTag:byTag,
    artistTop:txTopNames(artistCount,TX_FILTER_ARTIST_MAX),
    tagTop:txTopNames(tagCount,TX_FILTER_TAG_MAX),
    docsReady:false};
}
function txTopNames(countMap,max){
  var pairs=[];
  countMap.forEach(function(count,name){pairs.push([name,count]);});
  pairs.sort(function(a,b){if(b[1]!==a[1])return b[1]-a[1];return a[0]<b[0]?-1:(a[0]>b[0]?1:0);});
  var out=[];
  for(var i=0;i<pairs.length&&out.length<max;i++)out.push(pairs[i][0]);
  return out;
}
// 筛选选项动态生成（优化 4）：博主/题材 Top 榜由索引频次统计得出；
// 索引不可用时调用方回退硬编码 TX_TOP_ARTISTS/TX_TOP_TAGS。
// TVBox 无 filters() 入口，可见分类仍为元数据里的 8 个固定分类。
function txFilterEntries(idx,artistFilter,tagFilter){
  if(!artistFilter&&!tagFilter)return idx.entries;
  if(artistFilter&&tagFilter){
    var byA=idx.byArtist.get(artistFilter)||[];
    var byB=idx.byTag.get(tagFilter)||[];
    if(byA.length<=byB.length)return byA.filter(function(e){return e.tags.indexOf(tagFilter)>=0;});
    return byB.filter(function(e){return e.artist===artistFilter;});
  }
  if(artistFilter)return idx.byArtist.get(artistFilter)||[];
  return idx.byTag.get(tagFilter)||[];
}
// 搜索文档（归一化文本）延迟到第一次搜索才构建，挂在 entry.doc 上复用。
// doc.hay 是各字段归一化文本拼成的单个串，用于一次 indexOf 快速排除不相关条目。
function txEnsureSearchDocs(idx){
  if(idx.docsReady)return;
  for(var i=0;i<idx.entries.length;i++){
    var e=idx.entries[i];
    var nTitle=txNormalize(e.title);
    var nArtist=txNormalize(e.artist);
    var nTags=e.tags.map(txNormalize);
    var nDesc=e.desc?txNormalize(e.desc):'';
    e.doc={title:nTitle,artist:nArtist,tags:nTags,desc:nDesc,hay:nTitle+'\n'+nArtist+'\n'+nTags.join('\n')+'\n'+nDesc};
  }
  idx.docsReady=true;
}

function txScoreTerm(row,term){
  var doc=row.doc;
  if(!doc||doc.hay.indexOf(term)<0)return 0; // 快速排除：所有字段都不含该词
  var score=0;
  if(doc.artist===term)score+=8;
  else if(doc.artist.indexOf(term)>=0)score+=3;
  if(doc.tags.indexOf(term)>=0)score+=6;
  else if(doc.tags.some(function(t){return t.indexOf(term)>=0;}))score+=2;
  if(doc.title.indexOf(term)>=0)score+=4;
  if(score===0&&doc.desc.indexOf(term)>=0)score+=1;
  return score;
}

function txCard(row){
  var card={id:txVodLink(row.id),type:'url',link:txVodLink(row.id),title:row.title,mediaType:'movie'};
  if(row.mediaId){
    var poster=TX_MEDIA_BASE+'/'+encodeURIComponent(row.mediaId)+'/cover.jpg';
    card.coverUrl=poster;card.posterPath=poster;
  }
  var sub=[];
  if(row.artist)sub.push(row.artist);
  if(row.duration)sub.push(row.duration);
  if(row.tags.length)sub.push(row.tags.slice(0,3).join('/'));
  if(sub.length)card.description=sub.join(' · ');
  if(row.desc)card.description=(card.description?card.description+' · ':'')+row.desc;
  return card;
}
function txPaginate(rows,page){
  var offset=(page-1)*TX_PAGE_SIZE;
  if(offset>=rows.length)return [];
  return rows.slice(offset,offset+TX_PAGE_SIZE).map(txCard);
}
function txVodLink(id){return Source.origin+'/__cctvhost__/'+Source.id+'/vod?id='+encodeURIComponent(String(id));}
function txEpisodeLink(id){return Source.origin+'/__cctvhost__/'+Source.id+'/episode?id='+encodeURIComponent(String(id));}
function txParseId(link,param){
  var m=String(link||'').match(new RegExp('[?&]'+param+'=([^&#]+)'));
  if(!m)throw new Error('请选择本站组件内的影片');
  var id='';
  try{id=decodeURIComponent(m[1]);}catch(_){id=m[1];}
  if(!txIdOK(id))throw new Error('作品 ID 无效');
  return id;
}

// ---- 详情页 HTML 解析（正则，无 DOM 依赖） ----
function txAttr(tag,name){
  var re=new RegExp(name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')','i');
  var m=String(tag||'').match(re);
  return m?(m[1]!=null?m[1]:m[2]):'';
}
function txExtractVideo(html){
  var out={stream:'',poster:''};
  var tagMatch=String(html||'').match(/<video\b[^>]*\bid\s*=\s*["']player["'][^>]*>/i);
  var tag=tagMatch?tagMatch[0]:'';
  if(tag){
    out.stream=txAttr(tag,'data-src')||txAttr(tag,'src');
    out.poster=txAttr(tag,'poster')||txAttr(tag,'data-poster');
    if(!out.stream){
      var srcMatch=String(html||'').match(/<video\b[^>]*\bid\s*=\s*["']player["'][^>]*>[\s\S]{0,2000}?<source\b[^>]*src\s*=\s*["']([^"']+)["']/i);
      if(srcMatch)out.stream=srcMatch[1];
    }
  }
  if(!out.stream){
    var ogv=String(html||'').match(/<meta\b[^>]*property\s*=\s*["']og:video(?::url)?["'][^>]*content\s*=\s*["']([^"']+)["']/i)
      ||String(html||'').match(/<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:video(?::url)?["']/i);
    if(ogv)out.stream=ogv[1];
  }
  if(!out.stream){
    // 兜底：全页找第一个 m3u8/mp4 直链（排除封面/缩略图域名常见的图片后缀干扰）
    var m=String(html||'').match(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:[?#][^\s"'<>]*)?/i);
    if(m)out.stream=m[0];
  }
  if(!out.poster){
    var og=String(html||'').match(/<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)["']/i)
      ||String(html||'').match(/<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:image["']/i);
    if(og)out.poster=og[1];
  }
  return out;
}
function txExtractMeta(html){
  var title='';
  var h1=String(html||'').match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if(h1)title=txText(h1[1],240);
  if(!title){
    var ogt=String(html||'').match(/<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*content\s*=\s*["']([^"']+)["']/i);
    if(ogt)title=txText(ogt[1],240);
  }
  var artist='',dateText='',duration='',quality='';
  var metaBlock=String(html||'').match(/<div\b[^>]*class\s*=\s*["'][^"']*video-meta[^"']*["'][\s\S]{0,8000}?(?=<div\b[^>]*class\s*=\s*["'][^"']*video-about|<\/section|<footer)/i);
  var scope=metaBlock?metaBlock[0]:String(html||'');
  var aMatch=scope.match(/<a\b[^>]*>([^<]{1,60})<\/a>/i);
  if(aMatch)artist=txText(aMatch[1],120).replace(/\s*全部作品$/,'');
  var timeMatch=scope.match(/<time\b[^>]*>([^<]{1,40})<\/time>/i);
  if(timeMatch)dateText=txText(timeMatch[1],40);
  var spanRe=/<span\b[^>]*>([^<]{1,40})<\/span>/gi,sm;
  while((sm=spanRe.exec(scope))!==null){
    var t=txText(sm[1],40);
    if(!t)continue;
    if(!duration&&/^\d{1,2}:\d{2}(?::\d{2})?$/.test(t))duration=t;
    else if(!quality&&/^(?:4K|2K|\d{3,4}P)$/i.test(t))quality=t.toUpperCase();
  }
  var tags=[],tagRe=/class\s*=\s*["'][^"']*tag-link[^"']*["'][^>]*>([^<]+)</gi,tm;
  while((tm=tagRe.exec(String(html||'')))!==null){
    var tag=txText(tm[1],60);
    if(tag&&tags.indexOf(tag)<0)tags.push(tag);
  }
  var about='';
  var aboutMatch=String(html||'').match(/<div\b[^>]*class\s*=\s*["'][^"']*video-about[^"']*["'][\s\S]{0,8000}?<p\b[^>]*>([\s\S]*?)<\/p>/i);
  if(aboutMatch)about=txText(aboutMatch[1],2000);
  var summaryLines=[];
  if(artist)summaryLines.push('博主：'+artist);
  if(dateText)summaryLines.push('发布：'+dateText);
  if(tags.length)summaryLines.push('标签：'+tags.join(' / '));
  if(about){if(summaryLines.length)summaryLines.push('');summaryLines.push(about);}
  return {
    title:title,artist:artist,dateText:dateText,duration:duration,quality:quality,tags:tags,
    subtitle:[artist,duration,quality,dateText].filter(Boolean).join(' · '),
    summary:summaryLines.join('\n')
  };
}
// 详情页 HTML 小 LRU 缓存（优化 5）：loadDetail 与 resolveResource 共享，点播不再重复拉同一张页面。
async function txLoadDetailPage(id){
  var cached=txPageCache.get(id);
  if(cached&&Date.now()-cached.at<TX_PAGE_TTL_MS){
    txPageCache.delete(id);
    txPageCache.set(id,cached); // LRU 触达
    return txParseDetailPage(id,cached.html);
  }
  var detailUrl=Source.origin+'/videos/'+encodeURIComponent(id)+'/';
  var html=await txFetchText(detailUrl,Source.origin+'/',{maxBytes:TX_PAGE_MAX_BYTES});
  txPageCache.delete(id);
  txPageCache.set(id,{at:Date.now(),html:html});
  if(txPageCache.size>TX_PAGE_CACHE_MAX){
    var oldest=txPageCache.keys().next().value;
    txPageCache.delete(oldest);
  }
  return txParseDetailPage(id,html);
}
function txParseDetailPage(id,html){
  var detailUrl=Source.origin+'/videos/'+encodeURIComponent(id)+'/';
  var video=txExtractVideo(html);
  var meta=txExtractMeta(html);
  var stream=txSafeUrl(video.stream,Source.origin+'/');
  var poster=txSafeUrl(video.poster,Source.origin+'/');
  return {id:id,detailUrl:detailUrl,stream:stream,poster:poster,meta:meta};
}

// ---- 适配器入口 ----
async function loadHome(params){
  var idx=await txFetchIndex(false);
  return txPaginate(idx.entries,1);
}
async function loadCatalog(params){
  params=params||{};
  // CatVod 合约默认分支传的是 channelId（不是 kind），两者都认。
  var kind=String(params.channelId||params.kind||'all');
  var page=txPage(params.page);
  var idx=await txFetchIndex(false);
  var tag='';
  if(kind.indexOf('tag:')===0)tag=kind.slice(4);
  else if(kind!=='all')tag=kind;
  var filtered=txFilterEntries(idx,'',tag);
  return txPaginate(filtered,page);
}
async function search(params){
  params=params||{};
  var keyword=String(params.keyword||'').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,' ').trim();
  if(!keyword)return [];
  var page=txPage(params.page);
  var idx=await txFetchIndex(false);
  var terms=txNormalize(keyword).split(/\s+/).filter(Boolean);
  if(!terms.length)return [];
  var artistFilter=String(params.artist||'').trim();
  var tagFilter=String(params.tag||'').trim();
  var candidates=txFilterEntries(idx,artistFilter,tagFilter);
  txEnsureSearchDocs(idx);
  var scored=[];
  for(var i=0;i<candidates.length;i++){
    var row=candidates[i],total=0,ok=true;
    for(var t=0;t<terms.length;t++){
      var s=txScoreTerm(row,terms[t]);
      if(s===0){ok=false;break;}
      total+=s;
    }
    if(ok)scored.push({row:row,score:total,order:i});
  }
  scored.sort(function(a,b){return b.score-a.score||a.order-b.order;});
  return txPaginate(scored.map(function(x){return x.row;}),page);
}
async function loadDetail(link){
  var id=txParseId(link,'id');
  var d=await txLoadDetailPage(id);
  var card={id:txVodLink(id),type:'url',link:txVodLink(id),title:d.meta.title||'糖心Vlog',mediaType:'movie'};
  if(d.poster){card.coverUrl=d.poster;card.posterPath=d.poster;}
  if(d.meta.subtitle)card.description=d.meta.subtitle;
  if(d.meta.summary)card.description=(card.description?card.description+'\n':'')+d.meta.summary;
  var quality=d.meta.quality||'正片';
  card.episodeItems=d.stream?[{id:txEpisodeLink(id),type:'url',link:txEpisodeLink(id),title:quality,coverUrl:d.poster||'',mediaType:'movie'}]:[];
  return card;
}
async function resolveResource(params){
  params=params||{};
  var link=String(params.link||params.id||'');
  var id=txParseId(link,'id');
  var d=await txLoadDetailPage(id);
  if(!d.stream)throw new Error('未能从详情页找到有效的视频播放地址');
  var label='糖心Vlog'+(d.meta.quality?' · '+d.meta.quality:'');
  return [{
    name:label.slice(0,240),
    url:d.stream,
    playerType:'app',
    mime:txDetectMime(d.stream),
    customHeaders:{'User-Agent':TX_UA,'Referer':Source.origin+'/','Origin':Source.origin},
    description:'直连线路'
  }];
}

// BEGIN COLLECTION RUNTIME
var CollectionConfig={"description":"糖心Vlog · JSON 索引片库 · 直连播放","poster":"https://tangxinvlog.pro/icon-192.png","guide":"糖心Vlog · JSON 索引片库 · 直连播放\n详情页直取 video#player 的播放地址（m3u8/mp4），不走网页解析。\n片单来自 /search-index.json，本地过滤与分页。"};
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
