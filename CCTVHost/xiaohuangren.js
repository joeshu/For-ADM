// 小黄人 · WeBox 原生本地协议
(function () {
'use strict';
const CONFIG = {
  "id": "dev.webox.native.minions",
  "name": "小黄人",
  "version": "2.0.1",
  "version_number": "2002",
  "pk_id": "com.CDAStudio.SurveyMasterProAndroid.xhra",
  "build_time": "1773848427973",
  "sign_md5": "a4b375ecf1ad9d7481965a1166562262",
  "apk_length": 55849288,
  "platform": "android",
  "platform_version": "TP1A.220624.014",
  "user_agent": "Dart/3.11 (dart:io)",
  "endpoint": "http://110.42.3.227:12356/nxiaohuangren.php/v7/logs"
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
