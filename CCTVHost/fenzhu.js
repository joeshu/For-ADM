// 粉猪追剧 · WeBox 原生本地协议
(function () {
'use strict';
const CONFIG = {
  "id": "dev.webox.native.pinkpig",
  "name": "粉猪追剧",
  "version": "1.0.4",
  "version_number": "14",
  "pk_id": "com.zitibaohe.jianzhuzigejianli.szxja",
  "build_time": "1773893703246",
  "sign_md5": "d16074f47cceb00256ce9d9519d5a5c1",
  "apk_length": 56877789,
  "platform": "android",
  "platform_version": "TP1A.220624.014",
  "user_agent": "Dart/3.11 (dart:io)",
  "endpoint": "http://198.16.60.3:6688/nfenzhu.php/v7/logs"
};

function string(value, max = 1024) {
  return String(value ?? '').trim().slice(0, max);
}

function url(ctx, value, base) {
  const input = string(value, 8192);
  if (!input || (!base && !/^https?:\/\//i.test(input))) return '';
  try {
    const out = ctx.url.resolve(input, base || input);
    return /^https?:\/\/(?![^/?#]*@)/i.test(out) ? out : '';
  } catch (_) {
    return '';
  }
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function readJson(input) {
  try { return JSON.parse(String(input).replace(/^\uFEFF/, '')); } catch (_) { return null; }
}

async function request(ctx, target, { method = 'GET', query, headers, json, text, timeoutMs = 10000 } = {}) {
  ctx.signal.throwIfAborted();
  const options = { responseType: 'text', timeoutMs };
  if (query) options.query = query;
  if (headers) options.headers = headers;
  if (json !== undefined) options.json = json;
  if (text !== undefined) options.text = text;
  const response = await (method === 'POST' ? ctx.http.post(target, options) : ctx.http.get(target, options));
  const status = Number(response.status);
  if (status === 429) ctx.fail('RATE_LIMITED', '上游限流，请稍后再试', { httpStatus: status });
  if (status === 401 || status === 403) ctx.fail('AUTH_REQUIRED', '上游拒绝访问，请检查源站权限', { httpStatus: status });
  if (status === 404) ctx.fail('NOT_FOUND', '上游资源不存在', { httpStatus: status });
  if (status < 200 || status >= 300) ctx.fail('NETWORK', '上游请求失败', { httpStatus: status });
  return response;
}

async function jsonRequest(ctx, target, options) {
  const response = await request(ctx, target, options);
  const data = readJson(response.data);
  if (!data || typeof data !== 'object') ctx.fail('INVALID_RESPONSE', '上游没有返回可解析的 JSON');
  return data;
}

function pageNumber(ctx, cursor) {
  if (cursor == null) return 1;
  if (!/^[1-9]\d{0,7}$/.test(cursor)) ctx.fail('INVALID_RESPONSE', '分页游标无效');
  return Number(cursor);
}

function page(items, number, more) {
  const unique = new Map();
  for (const item of items) if (item?.id && item.title && !unique.has(item.id)) unique.set(item.id, item);
  return { items: [...unique.values()].slice(0, 1000), nextCursor: more && items.length ? String(number + 1) : null };
}

function item(ctx, id, title, { kind = 'unknown', poster, base, subtitle, summary, externalUrl } = {}) {
  const output = { id: string(id), title: string(title, 240), kind };
  const cover = url(ctx, poster, base);
  if (cover) output.poster = cover;
  if (string(subtitle)) output.subtitle = string(subtitle);
  if (string(summary)) output.summary = string(summary, 65536);
  if (externalUrl && ctx.capabilities.externalUrl) {
    const external = url(ctx, externalUrl, base);
    if (external) output.externalUrl = external;
  }
  return output;
}

function field(key, label, options, extra = {}) {
  const choices = new Map();
  for (const option of options) {
    if (!choices.has(option.value)) choices.set(option.value, { ...option, label: string(option.label, 80) });
  }
  const values = [...choices.values()].slice(0, 500);
  return { key, label, type: 'select', options: values, default: values[0]?.value ?? '', ...extra };
}

function encodeId(parts) { return JSON.stringify(parts); }


function media(ctx, address, { name = '播放', id = 'main', headers, downloadable = true, mime } = {}) {
  const target = url(ctx, address);
  if (!target) ctx.fail('INVALID_RESPONSE', '未取得有效的媒体地址');
  if (!mime) {
    if (/\.m3u8(?:$|[?#])/i.test(target)) mime = 'application/vnd.apple.mpegurl';
    else if (/\.mp4(?:$|[?#])/i.test(target)) mime = 'video/mp4';
    else if (/\.mp3(?:$|[?#])/i.test(target)) mime = 'audio/mpeg';
    else if (/\.flv(?:$|[?#])/i.test(target)) mime = 'video/x-flv';
    else if (/\.mpd(?:$|[?#])/i.test(target)) { mime = 'application/dash+xml'; downloadable = false; }
  }
  return { id, name: string(name, 240), url: target, downloadable, ...(headers ? { headers } : {}), ...(mime ? { mime } : {}) };
}

function meta(options = {}) {
  return { api: '1.5', id: CONFIG.id, name: CONFIG.name, version: '1.0.0', ...options };
}

// Request and response framing; AES and MD5 are provided by the WeBox host.
function byteHex(bytes){return Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');}
function fromHex(text){if(!/^(?:[a-f0-9]{2})*$/i.test(text))throw Error('Invalid hex');return Uint8Array.from(text.match(/../g)||[],v=>parseInt(v,16));}
function b64Bytes(bytes){let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw);}
function bytesB64(text){text=String(text).replace(/-/g,'+').replace(/_/g,'/');if(!/^[A-Za-z0-9+/]*={0,2}$/.test(text)||text.length%4===1)throw Error('Invalid Base64');const raw=atob(text+'='.repeat((4-text.length%4)%4));return Uint8Array.from(raw,v=>v.charCodeAt(0));}
function protocolKey(ctx){return ctx.crypto.md5(CONFIG.build_time+'^~!@#[-'+CONFIG.pk_id);}
function encodeRequest(ctx,raw){
 const iv=crypto.getRandomValues(new Uint8Array(16)),ivHex=byteHex(iv);
 const cipher=ctx.crypto.aesEncrypt(raw,protocolKey(ctx),ivHex,{mode:'CBC',padding:'Pkcs7',keyEncoding:'hex',ivEncoding:'hex',inputEncoding:'utf8',outputEncoding:'hex'});
 return b64Bytes(fromHex(ivHex+cipher)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decodeResponse(ctx,input){
 const text=String(input).trim();if(!text||text.length>8*1024*1024)ctx.fail('INVALID_RESPONSE','响应长度无效');
 if(text[0]==='{'||text[0]==='[')return JSON.parse(text);
 const marker='eGRkYXBwc2VjcmV0a2V5',position=text.indexOf(marker);let bytes;
 if(position>=0){
  if(text.indexOf(marker,position+marker.length)>=0)throw Error('Repeated envelope marker');
  const prefix=text.slice(0,position),tail=new TextDecoder().decode(bytesB64(text.slice(position+marker.length)));
  if(!/^\d{1,8}$/.test(tail))throw Error('Invalid envelope boundary');const boundary=Number(tail);
  if(boundary<1||boundary>prefix.length)throw Error('Invalid envelope boundary');
  const left=new TextDecoder().decode(bytesB64(prefix.slice(0,boundary)));if(!/^(?:0x\d{1,3})+$/.test(left))throw Error('Invalid envelope format');
  const values=Array.from(left.matchAll(/0x(\d+?)(?=0x|$)/g),m=>Number(m[1])).reverse();
  if(values.length>2*1024*1024||values.some(v=>v>266))throw Error('Invalid envelope bytes');
  const right=bytesB64(prefix.slice(boundary));bytes=new Uint8Array(values.length+right.length);
  for(let i=0;i<values.length;i++){if((i&4095)===0)ctx.signal.throwIfAborted();bytes[i]=(values[i]-(i%2===0?11:i%3===0?4:i%5===0?2:3))&255;}bytes.set(right,values.length);
 }else bytes=bytesB64(text);
 if(bytes.length<32||bytes.length%16)throw Error('Invalid encrypted response');
 return JSON.parse(ctx.crypto.aesDecrypt(byteHex(bytes.subarray(16)),protocolKey(ctx),byteHex(bytes.subarray(0,16)),{mode:'CBC',padding:'Pkcs7',keyEncoding:'hex',ivEncoding:'hex',inputEncoding:'hex',outputEncoding:'utf8'}));
}

async function codec(ctx,action,raw){
 ctx.signal.throwIfAborted();
 if(action==='parse_decrypt')ctx.fail('UNSUPPORTED','该站未提供额外解析密钥，请选择其他线路');
 try{
  if(action==='encrypt')return {body:encodeRequest(ctx,raw)};
  if(action==='decrypt'){const data=decodeResponse(ctx,raw);return {data,text:JSON.stringify(data)};}
 }catch(e){ctx.signal.throwIfAborted();if(e.code)throw e;ctx.fail('INVALID_RESPONSE',action==='parse_decrypt'?'播放解析响应解码失败':'站点响应解码失败');}
 ctx.fail('UNSUPPORTED','不支持的编解码操作');
}


async function business(ctx, method, data = {}) {
  const raw = JSON.stringify({ method, data: { token: '', ...data }, csrf: Date.now() });
  const encoded = await codec(ctx, 'encrypt', raw);
  if (typeof encoded.body !== 'string' || !encoded.body) ctx.fail('INVALID_RESPONSE', 'AppV7 编码服务返回空正文');
  const response = await request(ctx, CONFIG.endpoint, {
    method: 'POST', text: encoded.body,
    headers: {
      'Content-Type': 'text/plain', 'User-Agent': CONFIG.user_agent,
      Version: CONFIG.version, 'Version-Number': CONFIG.version_number, 'Pk-Id': CONFIG.pk_id,
      'Build-Time': CONFIG.build_time, Platform: CONFIG.platform,
      'Platform-Version': CONFIG.platform_version
    }, timeoutMs: 10000
  });
  let decoded = object(readJson(response.data));
  if (!decoded || !Object.keys(decoded).length) {
    const output = await codec(ctx, 'decrypt', response.data);
    decoded = object(output.data) || object(readJson(output.text));
  }
  if (!decoded) ctx.fail('INVALID_RESPONSE', 'AppV7 业务响应解码失败');
  if (decoded.data == null && /登录|权限|会员|token/i.test(String(decoded.msg ?? ''))) {
    ctx.fail('AUTH_REQUIRED', '该内容需要站点会话，匿名接口没有播放权限');
  }
  return decoded;
}

function vod(ctx, entry) {
  return item(ctx, entry.vod_id, entry.vod_name, { poster: entry.vod_pic, subtitle: entry.vod_remarks || entry.vod_year });
}

function responsePage(ctx, response, number) {
  if (!Array.isArray(response.data)) ctx.fail('INVALID_RESPONSE', 'AppV7 没有返回列表');
  const count = Number(response.pagecount);
  const more = Number.isFinite(count) && count > 0 && count < 100000 ? number < count : response.data.length >= 21;
  return page(response.data.filter(object).map(row => vod(ctx, row)), number, more);
}

async function show(ctx, contentId) {
  const id = Number(contentId);
  if (!/^[1-9]\d*$/.test(contentId) || !Number.isSafeInteger(id)) ctx.fail('NOT_FOUND', '影片 ID 无效');
  const result = await business(ctx, 'video_detail', {
    id, sign_md5: CONFIG.sign_md5, apk_length: CONFIG.apk_length,
    apk_path: `/data/app/~~mLGfF_Nezy4R4TqUevJVlg==/${CONFIG.pk_id}-NlNuzFF6p4657CBJv-ue4Q==/base.apk`
  });
  const info = object(result.data?.vod_info);
  if (!info) ctx.fail('NOT_FOUND', 'AppV7 没有返回该影片的详情');
  const groups = [];
  const seen = new Set();
  for (const track of info.vod_url_with_player ?? []) {
    const name = string(track.name || track.code, 240);
    const groupId = encodeId([string(track.code, 128), name]);
    if (!name || seen.has(groupId)) continue;
    seen.add(groupId);
    const episodes = [];
    const episodeIds = new Set();
    for (const value of String(track.url || '').split('#')) {
      const split = value.indexOf('$');
      const address = (split < 0 ? value : value.slice(split + 1)).trim();
      const title = string(split < 0 ? '播放' : value.slice(0, split), 240);
      if (!address || !title || episodeIds.has(title)) continue;
      episodeIds.add(title);
      episodes.push({ id: title, name: title, address });
    }
    if (episodes.length) groups.push({ id: groupId, name, episodes, track });
  }
  return { info, groups };
}

function bodyUrl(ctx, text) {
  const response = object(readJson(text));
  return url(ctx, response?.url || (typeof response?.data === 'object' ? response.data?.url : '') || string(text, 8192));
}

WeBox.define(meta({
  version: '1.0.3',
  icon: "data:image/png;base64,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",
  requires: ['crypto'],
  cache: { filters: 600, list: 120, detail: 60 },
  async filters(ctx) {
    const response = await business(ctx, 'nav');
    if (!Array.isArray(response.data)) ctx.fail('INVALID_RESPONSE', 'AppV7 没有返回分类');
    const categories = response.data.filter(row => /^\d+$/.test(row?.type_id) && row.type_name);
    if (!categories.length) ctx.fail('INVALID_RESPONSE', 'AppV7 分类为空');
    const fields = [field('category', '分类', categories.map(row => ({ label: row.type_name, value: String(row.type_id) })))];
    for (const category of categories) {
      const value = String(category.type_id);
      for (const [key, label] of [['class', '类型'], ['area', '地区'], ['lang', '语言'], ['year', '年份']]) {
        const options = String(category.type_extend?.[key] || '').split(',').map(v => string(v, 80)).filter(Boolean);
        if (options.length) fields.push(field(key + value, label, [{ label: '全部', value: '' }, ...options.map(v => ({ label: v, value: v }))], { showWhen: { key: 'category', equals: value } }));
      }
    }
    fields.push(field('order', '排序', ['最新', '最热', '评分'].map(value => ({ label: value, value }))));
    return fields.slice(0, 64);
  },
  async list(ctx, req) {
    const number = pageNumber(ctx, req.cursor);
    const filters = req.filters || {};
    const category = filters.category || '1';
    const data = { tid: Number(category) || 1, pg: number, order: filters.order || '最新' };
    for (const key of ['class', 'area', 'lang', 'year']) data[key] = filters[key + category] || '';
    return responsePage(ctx, await business(ctx, 'video_list', data), number);
  },
  async search(ctx, req) {
    const query = string(req.query, 200);
    if (!query) return { items: [], nextCursor: null };
    const number = pageNumber(ctx, req.cursor);
    return responsePage(ctx, await business(ctx, 'search', { pg: number, text: query }), number);
  },
  async detail(ctx, req) {
    const { info, groups } = await show(ctx, req.id);
    const card = vod(ctx, { ...info, vod_id: req.id });
    if (!card.title) delete card.title;
    return { ...card, summary: string(info.vod_content, 65536), groups: groups.map(group => ({ id: group.id, name: group.name, episodes: group.episodes.map(({ id, name }) => ({ id, name })) })) };
  },
  async play(ctx, req) {
    const { groups } = await show(ctx, req.contentId);
    const group = groups.find(value => value.id === req.groupId);
    const episode = group?.episodes.find(value => value.id === req.episodeId);
    if (!episode) ctx.fail('NOT_FOUND', '选集已变化，请重新打开详情');
    const parsers = [...new Set([group.track.parse_api, group.track.extra_parse_api].map(value => string(value, 8192)))].filter(prefix => url(ctx, prefix));
    if (!parsers.length) {
      if (!/^https?:\/\//i.test(episode.address)) ctx.fail('UNSUPPORTED', '该线路没有提供可直接播放的地址');
      return { sources: [media(ctx, episode.address, { name: group.name })] };
    }
    let address = episode.address;
    try {
      const rewrite = await business(ctx, 'secret_parse_api_url', { url: address, player_code: string(group.track.code, 128) });
      if (typeof rewrite.data === 'string' && rewrite.data.trim()) address = rewrite.data.trim();
    } catch (_) { ctx.signal.throwIfAborted(); }
    let failure;
    for (const parser of parsers) {
      try {
        const response = await request(ctx, parser + address, { headers: { 'User-Agent': CONFIG.user_agent }, timeoutMs: 5000 });
        let final = bodyUrl(ctx, response.data);
        if (!final && !object(readJson(response.data))) {
          const decoded = await codec(ctx, 'parse_decrypt', response.data);
          final = bodyUrl(ctx, decoded.text);
        }
        if (final) return { sources: [media(ctx, final, { name: group.name })] };
      } catch (error) { ctx.signal.throwIfAborted(); failure = error; }
    }
    if (failure) throw failure;
    ctx.fail('INVALID_RESPONSE', '该线路解析器没有返回媒体地址');
  }
}));

})();
