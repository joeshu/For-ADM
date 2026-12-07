// 小柚子 · WeBox 原生本地协议
(function () {
'use strict';
const CONFIG = {
  "id": "dev.webox.native.pomelo",
  "name": "小柚子",
  "version": "5.0.3",
  "version_number": "103",
  "pk_id": "com.handytools.csbrr.xyza",
  "build_time": "1774111935068",
  "sign_md5": "b2648f5d9ca7f140fdb8200ce8099576",
  "apk_length": 53432529,
  "platform": "android",
  "platform_version": "TP1A.220624.014",
  "user_agent": "Dart/3.11 (dart:io)",
  "endpoint": "http://91.110.236.125:38569/nxyz.php/v7/logs"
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
  requires: ['crypto'],
  icon: "data:image/png;base64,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",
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
