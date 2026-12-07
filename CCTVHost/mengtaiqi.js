// 蒙太奇 · WeBox 原生本地协议
(function () {
'use strict';
const CONFIG = {
  "id": "dev.webox.native.montage",
  "name": "蒙太奇",
  "version": "2.0.3",
  "version_number": "103",
  "pk_id": "com.aimiaozai.app.mtqa",
  "build_time": "1774102701179",
  "sign_md5": "e19d86d532651e31faddf2af4af2d539",
  "apk_length": 52642606,
  "platform": "android",
  "platform_version": "TP1A.220624.014",
  "user_agent": "Dart/3.11 (dart:io)",
  "endpoint": "http://23.225.14.70:520/nmtq.php/v7/logs"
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
  icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAMAAABrrFhUAAABgFBMVEX9+P7y6/3s1fzfyPzhuPzNtfvYqvvfmft26fw05vwg5v0Zyvycm/Mzp/kQsPwPl/vrffzjZ/ylf/GfaO3OU/u+PfuVRe6ZL/Ukfvc5Xu0JdfgJWfBiRd1bL8oURd4WLraTHfl3GPBiGtRhDOJHH7ZIFbJKDL1BDKMxHJ4uE440DposDoE2CZ0qCJkvCYMoCXoNHZIdEX8WEm8cD24cDm0hDHgcC2gUC20SC1wjB5IiBo4fB4wZB4YfCHQaCGMQCGINB1BVA8oyApYrApYqAo0nA5MnA5AnA48mAosmAoIjBI0hBIkgBIYiAYUhA4EiAYEhAn0gAnUdBIMcAn0bA3kcAXgcAnIZAnEcAXEZAXAbAHAaAmoYAmkZAWoYAWkXAWkaAGoYAmcYAWcZAGcYAWUZAl4UA3IUAmoVAWcRAmcWAWQSAmQUAmEVAWIUAWETAWEVAGERAmERAWARAGINAl8TAlgOAlgQAkwMAUkIAk8HAUMFAToCABQBAQABAAAAAADkeMXWAABPnklEQVR42sWdh0NTWfDvI6KoIC0QEAglBgKC9GZBpCmolAChhbIgvS5I6IR//U059d6b4L7fK7MaAqLL93Nm5syp1/eg7P4hnSXpW+7ubq8S8YXYhLZfj9u0evcT7cePny77gV82/gDej4LBh+/w6/uP0R+j3799G/lm2Xcyejs8MjQ6NrW5dXl7Rz9pEsxbg/Xm4cGnv5ZUfyT/dtKicnd7uTwLWsYnbNNCx9NA+KkAWEJNxfQHIPznz1GWP0oC+VUItRgYX/42MjJENjIa27q9YxGm1mTynt4nvQAk8U8lAu0NSeNb7272Z37+/DUxMzMF5kAw7g0AZNEriCeNwgF+WgBG6TdqHyUAo9jYo0Tgu7Jv+J/LhPoRyWT42zB8CUF8j14yA/z5k6YwEodfvLcAPEh/SWrtRvPf3R7O/BpH4U7p7jD4KTkYmn+52lq/l00vbFS9I+U/zEYmzd/SmwA2MjQSvbp7YF1Jp+8ntUQCwJRkgye10/AX7i5nf01MQdNPpNI/4Wx1qd/R9Jazu7RbAKR2qX/EbPSRFNIlgOHh4dFh8IOtO+UFKiaSUmSS/iTp026e1IDIQdgv7hIz0zPs+KnkawDj5PEKgHID5fwWgDQ2auj/rhrfdAfLF75/Gx4W3zws342Ofhsa+X33IJXKVk0+iHBPyhBgvUnpKjr8Sf60lD+RWr9nT2C0+S9Hrk9v3/mFY19oVo3rEQPD6o+GMXFS8+Ov7+gGI5t3VlI3fzGAe5kWME8iC4p9JnR3KVp/IlXr/9LqXRw8e7pHAXz/rjOASvRSt+EPdlyYAEYtG/qeuCMC9yr/C7UP99juPpEsk6Llk0ZA3M7+nEGbmvkL7/8FMCz1vzw7ur8KAO77vVr7u5kNR0a4AxDyR7+bwocViKHJWxH3CoPRvfn0p8mkVSrcJcYnWP/UxMx/cn6nA3hJ/PgxjQs4ol+Z6vDsTlF9u6nfhIFxkBQN/2AmxaQEYHSM4tsebmPTszMzgsDM3+v/6dTvqZ7M+ILxh0a8eyX7kRGPTz0IWDYydgvCuIXvuXu7F8J9urvT3QF8vJye0fqnJv4TAKH8o9RvymMgisBHV/D/MDK+Umkq9sTxCIHx0ZGEbH1o6Xuj3PM96NSvO8O7f8eFeigAsP+fcTOYnnjE84GA4e4fLQ/44HKC7x/wM3B/V5nvUDxifcIOIL59OKULgBPE76hl7++TqjsUAMAn7u+tIcPd4nRsRhl0AXYM/Eod+z/tEu8niJJtjW9l638ggw9M4CN5/Tf4A8+UNzIileLbIfHpyIj++qP6x8fHv0fvdMF7z10dhsC9rpDkmOhudmIWcz/3AFT/zVCTawCuMY6r16OML/WLj8L3Pyj7SAS+0Xt8/fYNf5u+PaJNfCLGPEMMYUgFAfT7wynkj42jjY7fiii4l04vKsGHpEoJ+PtWjHhm+PfMzCOlv0eX//Pnp0+fdKxT239U9sGyj/oNk5BKv/Fvk4GUL0z6AulPKX90nAGMj47ePohMqItinyoQk/yC+mNc+RIFjIFpjnn4xe/SBT6XPKD/o2mGfId+EwG6wQi9mA2fSj75AWPAenA4JQIJYHKcCSRFBsS6j3sBPRdwT/qnpmwArF5gmJ6eduv/5XaAj14Gaj0ASCrfKAaAwYjTuLWHUpkk4BX8EAFjgsAYE7iXXs+jQR4qsAeA/mlu/xmtnzLgNJpIgNPpkz8TcOmmj/TWiwB9oGBmAB9SOz7Z4OAgv9JHMCcACHnKfSCbAEyOTU6CD/y8UwMB9gTdDXL/p7r+GYcDyDj45aXf8IBPn7AD/GG7gGhmt3SnKQBpIn/Qw+DLdgxgziPXH6NXlE82PnVnd3o+0p6kkRDoj0H7zxgBIAlI5yf3n07b+J9QuzMCPqRMAE4CTMFSr/S/f2+KbrI+AASnDzAAaH4hH1+nxmVvmJQAkkmZGZPJzYlYjL1eFwGMYFpZWu//xABcGeCDCoLH9H/78M0JQNn7waYUpgkwAxnznPzQ+aVNjW6poZ/oBeRsYRLq39isDWBCfJjw1v/zlyP9EQDQmQpAOvHwh98+fhv5MCLqAFO8aPumNKYIqMYXGWDSAjA59fPywZgv9amqGDrA6VgsBiVQTJeBGPhW+2sCP43Zrk/iN2YABOD0AVH0/E0KsEqe9/AfyzeURjxMINBRIJxf6J+cnJCvENhUEMmRoTElBgkwNksjIA1AFf6pAIiqn9ye5UuzE4Bn/+c2y/Xfv3+Pv8Hc4mvJ6urq8INkYPmA6QCy8Un/1GSMR8dcCtN0GJWF+xAAs7MzLhNVgDsG7MSnwt9B4IPqANMTsHq+IaHcVK+117kNKZg+wDEwNmnpFxYbT6jOX02IUADMUgS4CUxPO2Jg2uEC0gE89JtZ4G/a/r1pbr9n8QPS3taUBMBCoQFgAAggEZguMGkZtL0gMHErJwXklNgD9oCzMW8AM9MuAs7e3yHe7gdFqZdG/8h7W7gtXsrnph8YCIXegtVUFxdlPX3iI3uSWRiqixAB4QPc/TsACP2xqTlRDyWTPjk0SEDui2EMsJnyJ5wA3JmAIuCnod9ZBKR2gPde5iFeqpfaM3wOex5iAgxAd4GTRv4D9VGQGZ1QPYFPlIC3KfU7I8AzF3765HADlo4fP6QpgR7Rbjd9nfB53e5OK6prEgQkAN0FTEkPIAIxyoMEQEyLrxIAIhBzZEJv+dNWHDj1ow8whw9pAKST3uRKeSi+uCDTVPzEMJ8vKzO/rkkCGOURkMr/2v+jQCA6lXig2ld2g7cTc6SfEczMpgXgnAOk9OfMAsoTeKzjASCtyzvFh0IgPj8/06k9gw0BPK8uyswKMQE5DaKSnwQQlTZ1pwoh5LARkyb0z6YDYHeGv36mEC+TgVcNoLW/S9HHG+IDgaJ8tIIsL/ESQQAcJEv6APcD7P/G6F4DiCXMxdHbmTmpP+bKAdMzHgRA+WfVGX5Kbcr5P3q3vdPf7T5+IFQR8OdngeUXFZdUV2cop89w2pPCUKimpCS/yMwCZvazAcwtCBfgSdH92Jypf2Z25rEsgMXANOv/9OnXXwDwaPp3WrvV5EJ7TcBfgNqzivyBkpqamtBbv89bPFkIrSaQH4Dx4RB1hONYBU1YAKIGgIReGbqLzdseMPMoABkEn1j+L+UFjq7A7vxcji+0a9kD2M3XBAL+QkN7SFiGrf2pNHj7xF9H31JSVFQ3aACAMt6r/dG4IyAACQ0gprpBA0NK/ST/1y9T9E87AaZxfKvhoZYbwB4ew52kZxVa2vF7Cn1e6hnBs9q6OnaBosAgJwEcDdn6FQECMHUpAdxBAMzFHARmZ//CAz79Un6QTr27szPEh+HHBu1Q0xY+z6AOHrUHpPY6MeCprQ2mlA8AKuDfCxMBf3FEAEAPmJryADDHHjB3J0LgZmYRP7cA2IHgpd/sDaX+n6bzp1FPgsJgLBIc/rku7J7XCPFaOw35Cp94amcHEP8k/mNFoSECAA4wabQ/TPViASD1L8wtzNyKWeEjiABmQpWAG4GnB3yGfgA7xM+ff/1yD4JSiRfqw9Dy2Lmj9md2UfukhsUr4ZwlI8FU6hFAUPSdYXSBGgBAlZBR/0/FWHxMtv/CwgL2hAjgbn5eAGAEs24f8NT/GX8RhsflmylPxDz0cE7tmOR9/gGt3pzzyEqlHvQXNtUaLhBoGuIRsTUAiloZEAnMYQwAgJvYogIwNzc76ybgFQGonlLAZxOAdn2P4bzO9yg+84nPq6p96iUeBjlBh/5MafhJuEn2pWEEUMtlAHYCegAYi6kIQO3oAlO3WAonj+ZAv3QCWQ07ssC0rIY+8yvZp0/kBqIW1vLTakfx0MdleGinegazmRLf9I4NxjjPM7R0Qz58kplROBgxANQEQqPDIgJEGcjZLWpmAPwV28IccDe/COoXPELAqxL4/FnqR8Xyo4f8JpfXg/ZgBfbvz7OUfldd90xqfyfFkw1XZDga3iDwNDwYMQkEQrBbaIwBqACQBNj5F9ABKAZ8sBNofnFRBAHlQIVgxgPBZ2Weic8ociJO7QHU/hw7+BJ/qoo+owK1vHPbcy/pbBn+YfgGSQAB1AwxgAlzBGwmABC/tLS0sBS7BQCXkAIWMQ/OYzVkEvCqBTz067SnClxr4i7ETs/aA4EKyFOZPpd40Z0NGuobhJEDZKa2+kH6dkUAsiBGwIRo/5iKftYPrb8kLHYJk6JH8+ABBAA9wCsHqhHR52mnfEd3/074vCxrQbqpHTu4YDBY5/dluMVzdzbsEC8QpHWAyYZ3koAAEBnHFGBNgKB45QBzrH9xbuvBd7dINo+G9aCTgNETfFYAhHwz3auWryXtUNSC8sxMUdRSuweDWPuEa8NPn3jXdBk5w1p7s7SGhtG0DtDQTF4iXQBjoA5WBpX/iwDQHd3cArtAfGlh5c53S9Ilgvm52ZjtAcIP3OGv1VvZbgCHcbKwey7aPSi1U//mf5KqoAUHcKgnAO+eZ6ZxgCkRJ9IFMAuCB0xS9ceZz9ZPAOJLK/GVxQUAgClAqEdzeIDk4NSv295sd0O7KGp1u6vOPfw0RU2XkTOmtTeCCQBjlgM8f55p8nhODsAA3gkXCNRwBIjeT2c/yvxg4P0rYPGVuVvf5SyoTwlApwJLv5TPXi993tSOlhEMBW3t1LcXpijpMp+GpxpYubJmhNDw3JTPhm/JASpiBgEBoKRmaHxsYorVx4zsD5l/gXIgeDwCiC9c+RIxCWAxJQETAMuXbc8t/7am2DlTS0VtbdiQLnO7o6TLfCrrmac5U422fDLTAZ6bxl9p5CixAVQ3TU6K8n+OtAsHWCICBIAcYGUu4duf5yS4mMYHDABKPjY+qg/hPLVnVZvpFg82mJNhlbPP0BhBOObQ3sJx8Dy1fnIAhwfAj1TdNEUAVNbnQo9SH+iPxxeXVsiWtnzL80Y3QPrdeUDp/2Tqb6rD6QeYqn3i85qrfVLRVGuJp59yWDsAaWcA+PFpTp+QbRh8OhX0ki8doEU6QAPpp5I7VFIyDB4gyr75uSUq/rHlF7n7i8fj2P7wIb7uW1SWMg/Y+jn1kXiaqi3KcFf0qD+nSas3uvRnEsAzywBAcMnSLglMFVK0P/fSnxnErMHdoKyGQzXFBTUzY7L90eEXlhZU34fdf5xshQgoAPOawTaYFwAlP1zhR/EFRUWBkmq/Xp6witqwKOqsimZM1PSZz5wGDtDiYY0tYa/mFwCyGkUNQP+rCPSANdUlxcXFkZnJKU588/OsG2sf0f5LSjx+ZAArlhO4AWj9H1A9zFIXFMkZuwyPih6H6MOueo4cwN34AkBwRWjuIpMAFvzoAJ7NDw4wxozR+UM1NdXV1fi7ODQ9NiUy//wiZjzygCWtP47+j78IAGUDMwgcAAz9H94H/ThXy1Ut9vED1kylkeDrm5Vomc6hpPNnPPOUjw4AoruE+i56T9aA3b63/ows6DSbueHR3tYwg8jMGLe/9O6lxYX5JekBQjzXAStxC4DhAduzioFMAKAf5WPTq9qutuKJV01LBbqlngnUp5CPDrBryldOsFTh1G8UQcHBWhLPM4s0lVgXaY7h7B/lPxYVFxAWmYFKAKB6eXnFt+ICsM3m0v8pDPL90PZBqR56uedO8aJTRwdw9egT/pT6c7r7SHQfmREFWZlGL6ikoxsWBUKm1UUGm6NL/yzISR8udyDhSS8QOET+X4aPy8vLq741xOBBwKn/04cKlF9hqAf9gYynGRmuWarMp1Cgu0uaxvpnz1I7QJcLABBYCGY+dwwEIAH5YYRRUqLXDGojzS3xzaPN33Euc1Sok5PHlRcQD+7+QDwAWF1f9y2vrS2voX5iYALYNgB8+vzen1VoyadOJ9NDPVY3XvIbp/7CARiCAtBXaGsvRO2Ugdjxw5GGlvhWIpHY2traRFv/vS5SvApz+hQ9Ic7lL/0hNn58fWN9w7cGAHbWIBDwxZUDRA/46XN9oWh+Uu8s66Vuqce/5KhpOARSO0B4V8mXAPBvRcNaO/Q7uFxSw+EeCta+a+zeSlxeXiakbZEhhY1VEIhevrJKOIRsfsM5cHl5Y2MDvhcBrIF2sJ2dHVcOkO0fzsqy5NfX18uy3iGejIvYFiOnwxeiFakd4IvV8kJ+Y2NfYQZqL0LtotfFBFz7ruVL4vLq6lJZwqBwtL+/CU27DgyWV5ZXlw3t+uMyND/o39/07UoAoH9xcXsbABj9oGx/rT9ci+pRfn0DOoCH/KcVi41Gjy4UNTamcYB92/PFSGCuPr+Iw72Gmx20N7R8uby6McU7KGwdHh3tQ9NurK+CoYMvr65K9b9BOfoEvK6SA2z6dsgFMBHuLO4wAKcDfH5f6NQPBOobgp6tjw7Q19ji6NK6GvuCqRzgWc66cn8WDz0idPC1tbQsXsMdHGjv27q8ubkh7VfgANosBsfH6ANAYGN5A7Qvr65pAOgAy9wPAICNdQoBRIDNv7K4s7OtDQGIDsCv9SsADfXvoID3UA8OsO/q0hFAYcoIqN8VPoLS4VsbYJwZUp07xHuksTNxhdqvbOEGgivtBIeHQABsY30dW391GQlwJljG7If5YQXAEALfDrsAEthBDzD1z3IAVBj6gUC9IJAypBv7utzWl7IPpFGAEI/a5aowvUCW75baDeMv3NyYf6AIHB5iFOzvrgMA9AGQDxSw7FnGrh/SwvLqb/gqANrY4BCAGNghBh4AIAH4Df3hsPSAFHoyK0489HetpO4Dw1ONKP2daHexdDgAqW754tqlHYWz9JsUAI4Pj9EHdokA+QAGAtY71P/jV9YJDHgAdYNKvwHASAH+rIoK0h9kYwYNKQU1dgrNHaYDeKdAGBg9zZltqK8P17Fyml6rq20anTu/RruSDU1ab65M6V4EOAYwDezuMgGKgNU1IsAA0B9APZZBAGB3TYYAmkcKCD/n+kf5ALwDAOFUDuA/6JI1TYdGEHcFDI0Kc3L8/mC9rCxRfuT9xPb5xbUwD71a9Y3tHWYSwDQgAaytrVJHsIoAlmkcAETgj9a1B2gCiwYA4QCFFRVaPno/IAjXF2amcoBuaPoO0t7RoRHk2O0O2gv9FWhBoT7S9P7n7B61+8XFRXr5N15p0OgKD48xCexvgkaodNcoBjj5LdMQCIsgLAOhYAAAu7teLiAB1BsFsAh/QpDSAc5INwtXAObDhvacnEJSLqHW1r//tL2nWv06XfNfpTKrFjjmNIg1IchHD1iWv1eWOf1vbIg6AAHsegKY4S6gUOpv+LLV3X152YUJMFxRmMoBvnSYDS9TQM5Trf3NG+1PDZ+2+ynT3bj0U8j/lV26AIAHkAtsbKjGB/mcFMnzsf1p8AA5YNdwAVcK+FDopwwYDHd1BEFFTkVjAgf24aA3Af+fDgcA7OD6whTuoD0YrpLS23qEdNOuPexxAM5qkJMAhgAIxlqQbGOdDLo/qJEoA+xjKbxjAFicNwlQCiwMcPt3B2ny8wksd9x0E4HnXgAaug35bVTStrU1tIH0ShVEDW1tJP321sPHr1PbpaddeZTDohLYZMWUBKnzW5epD1nAb/IAqIR2sBpy9YNGBITDXypIfgZE8ZOKK/KBiufPXAygC2D5rBy0i6xRVcXVQ1tP7zUoR7tJK//C075+JZlfL1OY7QCb67sgE5oXugLyAVK/TkFAACAMEAAi2HV3AhpAONhYz1PfEAOFORnBywYkUJiT43KATtbeZWhvaCPr6e/9KqRb5hIPOs9dJgCQvgs19PNST+Mh4QFYEIODo/a1VVa/gYMk0s4vPqwXaDSw5gHg8wfopjEAvjzj1b5nhYWF/sLCre6Gxvr6CiBgIcgs7KOGbzS0d7W39/R6S7f0S/Ekd8+wA7TT09Ozs7PTs8Rf2RaOCCWAzV3KA2sb0jgNikjAUjhVL8CdIKXAxsYnFACZz2BKxu9/Xn8D0xvgAk4fCBvN3tXR0/1FtDrcwpcWAIuX2rdt4x8MfkpQc6hsKz0A0Q0iAagFuAfg8KdQ2FjFYQJ+zkkQugJ3KSgBcAbEub9nqL8CNvsEb2iSF3xBAcgB16iAwADpHZ1feqHRr25QOdltWv1SvZD+2bCZGTE1yXNVPfHubvjV3f1FGE8CmXNC9MLjwU1yAR4RcNLjMMA6YJ0+yBDYpb5w1+EC3AlUYO7urnhWSLUbTIuB+SuuOgBAY0VhoZSOnOobGru/9H69vOJGN+yRxhftrpcfpPFGFNiZAgiUN2BY/PnzRyaG64sEvFISAI6JLYBytLW1vymMCmKOfREC61gZqIB4BEDQH2QAoF3KBwDB286uloaOoJAOzQ6T4F0dX75e3jikp2t9AQEACPWf9B5DucUQ39fXv38nKlA1GmHjH0ZZGOaLNs/+ja8L8ez269QXMADw/Q3ygdUNkQf+BkB9fXcYJ2MrhAX89TcdkOx7O7DRuzrQJaHhXdK9IGAx+/XrRW9/f09PO/UVDaQLtEBAYVbN0YMlGi/BLhvYS/3ce3EQrBCniQPFxUVgBQUF/mDj/gas+mInz/LXQZxscSKxan4iACj9DgAVDKCjk4t3Ug/WddnV0djy9eZrb6+3w1/29nZ3NJI2/Et+UiaHPwokGf57/mcpDsKRPX2OuyieP8/0wlBI/wCJzxcnDfz1awsLxIAJbEADL8sAgPTHqdAOgV3ZFTiSYEWAADTchCuEy2HiC171dnQ0dn69VY0LE3W9X7qxBuiqJ7nchHycyxITMLRLK3zi86U6DQd/nzWiIS77rwYqAjXqPbhBAUDIzPS3/BNlApTysRTifn9dcXDkgB1VDNoEKgKkv+FLr4i5AOR9f89td2dX45cbauruLqwLVXz6PY7z8KkWfH1aEfawZ0+8N4HT380oDAW9TQwpwXj2sIQMIGRlZjUsRuO/ofrH+ZC1XaKwu7G8vq6T4TL3BQoAVEM7a64YkAAaeruDnP9Af9st+nfHV2z4r73dnVD8d/L4HwIDHF3EsjCrUAi+r6cl03rD3nvPLcmd4IVhqsXFADKYysQMqmCQnxXeidL8D86MUyYAlaojwPniDawHNw0Au85aSAAg/Q2Nl5fg26A/J9gD+rsbu7DCAc//moA+H3pk7J27O7sxk2nLMUkAi4pp14aBd++Dz1Jb5tNn4dpwKgsab4NqFrm6ugQPWdbuRP+ByW+cDdtYNwpBUQ1CX8grQ44caBJAABUEAKv7xE2irb6+7fz2BsR2Kf0SADLo/BIu9DClv9CxWszmGlA80zkO5tib7JMDtd6mz98wAiAQWVzA6S/w/rV1GAut7XIO3BBV0Oq6GA3+HQBw8G7o6G5ub76CUpEAbi4FACbQ/aWxMJURgfouHCE2tpkIfvlTqkcrfFdv7Rr3uj8joikIBLBNoqSgoGVpgef/aDQMTrCGBfAa1gD4pfX1lB6wo0YDBoCOTujuu8nZO7q+XGHuJwcwAVQUprGc4Cz8MzA8AgZYARCBX3py9blTPFp9A++0edfgsYfeA0KdQlBSENiJwm44mhZfIwA0PS5tZZUmhVx1gOEEs5+3TQAd3UI+lECknx1AAeg+DKfTX+h3rJcwgcJnKk+61Gc9D441eJk3CnEQTxIoLohszy2xC5AHyPUBxQGnBX37u/sHNGhmBntmEMwSAE4BNNWJea6rsYv031AG4AhgD2ikvjolgAbnghHOlVU8M7Mky84qFEcnn/sn1EYD2kPb3Owi0eBEQEfNiUBRSQwBxGl9EJfHlnmCkGJCJgMfraIdCAJ7u3uWC2wHK1QK4Lk+aP4OHtwL/coDunsr/Nrc+sM9Xc6pUqiaSD92F97MPLZZ6E3kDo8wEDCBkuLIzgKtBonFIWjzVZwXRq/gWhi6wQMeaAsX2NuzM6EBgFZ64F0/1b64QP1VBgDrr/e7TWup6KGFEgeDVMrJssLRRrVdUG2zMCEYLMxDI5JAcc0iusAKOgCsB8HcIBZG8VWcGxf94jqEwMGBDgIngDCGQKMAgCPgHtX82v85AjqwTEhlhf7GDmVK/nwwnf7CwFxLC22X62qxt5rQNnK5l1wxMBAwAagHhpcWFpnAMklfFcvDgILHQuABHAMHMhXumYlwr14A4C6rq/vr1a23/u7esDHMcQOo7+nocCLoa0ibNAutVWYXAqcnWMdGMA+gC0R2yAV4NZC2Ra1SVlxdlkNCzgEqBAwXIB+YrQhyJdgAEz39X29E89v6e6kEqHCZASBo6RcUOtP1mv7CcFzsGeNtYy2eCEwSjECc2EICsGd0bQ43xkEihFUxIsAJgZeJuBegHHjgAQAR7HygmR5cxPh6fXVze+sKf9kHisGJp/krOIV2dpr6e8KFrmxp+EzFnNYPZu+gbuYPBhDhBmrPfB0Nj2oWFxZpVxAlP7FCxPlwbZkqIVcI7OzY9cDn+g+ft3vOlXpX84sMaA7RXCYDoLPTYNDlT2sNhnrV/Hb6s3ahKQJNMgjgSH7NDG0IJgDLa7Q4yIURVEGrqH/fdyT7wX3bA8Sb7b1wfU8/LePcij0qX83m/8LjoC73OM3QDz1guwUAP/QE0+oPr/V1dgrxXX1ROtQKd7+A4RWZEkGLE4ERBBgD1eNri7gdBoeFuE8AfsOuSCyMaF4ES2ERAioK9rgYoil5/NgD7QcrWSBaaLe8n8eBnR08GxDUwW+2fxDq3nYwKZ2su4HnRWzZep4j3kn6IVUuLjS/A7zyT4BtbeRdM0NwBIZwAT7INIAAhndpU9gKLQ1xKhSBgL3A5qbsBXQxtGfZzkGbHzqCtp4vrDeRMMSjfqwNOzraYKnQT2P/F7bl5GAACACEQBEIOufGrKBp7KbW71uL1ge5MMwXVoBWVBwIRoadDAiBIgAxUF09uCsKoTVeI6UqkApi3iS27lPy920ABwcE4Lw+B6d927o6YSDQ6zBsfpCy0xUE7TCB+cJlMKP1LKf+cxsjkNEPCDrrK9JZeJnk77QECzMzMg35AgBBCNQ2j9lOQAdoBjkIIAbeVpc0gQdQHbi2ywTWeCi0TKUQTJtKAEwBa2G9HkUAwgQAF3o6eT3CqX+7LQjqXzx75qGfGTzVCEQq6OjsSp0xK4IVQUp9IP85qTf1WxiKgsMOH+CDlu+aGEBNdWQXCiEaCwgPYAK0V3h9d1MUQgciDqAvOND6CQECoBGhmwCNDDu2gzl47QHai1T25OmbVklAIKgPprOG7s6+7p1wFsiHSU4x2euBAU4s1Y65CQgXGJAAZAdIW0WW5Y4ZyAKwl9D2ACDA+v+c/oH1yIODnfMgAsBy0EUAZoA6dhpy5FVmSCE1ghdVn6UPAILOxnC6Gb76eGfXTos/I1OozPIwjAz6w+CYEwAQoDN9mAUje4tYCZNwIrAqtwytil7gYJ82k+yzJxxADMArrDwhAQEgaADgVTn2/86O7fCLF6/BSl+DRpzNfpHaFAH0gfpwOoMOcC+Slala3K0e5OcXV1fT3FcghQvgmUYAEMcN49IFaI6UkwDlwH0DABPYZf8/pfYnAIWeACj+tytevC4lKy8vK30MwRtFoF3PCnvpb+zr2wtmZmGQewDA2eInGQUlNW/FGaHi4kFULopF0RNwDACAPyhfEqBEsEY5gPdKMwBq/oMDQ/8Bt78LQKdYlmX9e6D/dekbBFBWDlaKSd9N4CUb+MpnAaCtPp01dPXN+jNFmrMBiMNST7JK3tKtmjWEoDgwRgBEwYxBwGmQAazx3jCeFeI9gzwdRFvKffsHXAvuHx1o/ZgEvD1ArkuD/sMwun9rf097a2VpOdlrJ4CXpr143coE2qxZHYf8hq6exsLMgiIPAFJ/QQ3rH2hqibYggVDUANBIXSHGwMBbAIBzAfgfAdjlYnhtg3dKr9NgCDdTwC92AWl/Dk6xEwAAfl7+tUIAE8CXetK/19Pff/4GAFSigROkUG8QkBOi3ta404DHQ8RapwmA1MOFasV8oezbmqbE7/g/LbAYUlwb1QDYBRSAZVgYxLUh4ECbZXgowHslcbv8wcGRIiA6/wPdCzoAyBDAArAN819rf3t/z3mp1F9ZWaYI2Nqz0V5SFCiz1gjUu+16PCJS5CZg60cA1c2/o9F/miELFDf3OVyA+gEEgEvfy/Df2i4sDmECWKOpMfCCddwq6sNxwBExOHAS2PMA0C0DYOcN6H9zfQ7637wuVwAqy936s7W9lAS6PDGA7US0fgnA0l9SpwGURFui0UQEFkVDSy19ZhZooCTwtgYB4JoYSF9ex1XiFQKA5fAaOMC+HA6jCzgA8FhgzxECwgPa+ykAXle1tvdUvcYcSOqrwMpt/a9eZWe7CFBf6LWpvmsvbOh3AmD94oIWzIHFgWi0pbkWPKAoErVdQAHY2N3gZWICwfUA1gHrtDK0jwDACdAFDkxTo0EGgBtAjBzQ3d7OBQBZngRQVSUJeMjPJct+WfpZj4xcu2q3g88N/SYA6f91BoDqEjjGioelAUAgarhAI8YAJIEQAKC9H7ukf3eZNwut0nZpEwDFwMHJ4cGJhUAA4DmhLu0B3e17b6T+vDzSbwBAAlL+K1s+E9h2ENAgtqH7F/sdvAEUqzMF6ADVQj0CUC4gggD7AQKwzicHaAcEtj5toacqiDaRUR0g9LNZTuAC0M3t36YdIK/UCaCq7OULu/1zDct+WSkIdDgQKP1+wwVMAE8K6mwA1QqAwwUoDRKAs1094QkbBHDzOO4WoIXRfQIAdcAR7is8Ojk8wV8WgO29YEACoBxIZjgABYATQFVpav1A4JUgALuE2ttpkqiTHGCn4mmWmBX08oCMJ/kDkToscWUKqDZdoCAy15ICgCRA8+C8ZXZTbKMkD2A7RvkGAAoBBGAWggIAOUBla1VZngVAE8j11g/xkocEqrYZABi8EoAuKKyf5hSmAfAkawCn+6QDUCHMAErg1ggYExgdgQAwUBM53z0SADALbG7wvvENNQD0HRzBCRvYXn9yxBHw548bAO95pQjoxgg4AAd4WXr+9fq8PQWAqmwNwJJPCIBAjwTQgwDI//0ZOYVpAGRkhuiCNukACkBty++t33CbbFGznkBuNACY0/6wV2CVtsruKw+ApicAh8ek/9TuBVwAdBfQ2g/WTvppJGABaK0CACn0gzkIYD7YLnzKu2tMAhaAANwq2CQAiJEAxUDzVrx7KwLfHFxULsAeUGsCWMdftDuEdgrJjaS+YzhkdnwCDMD9TxUA2QsCAC4DKAdyCLT3V0GOKz0H/ddvsoUDWABaW6taK2UB5KEfCGS39igAGA7bOU94mVQQcALIzCjiG7tMB2AAwS3YDRSFJFAUNWNAAjBWfgDA2vKGGATIJIja0U7cdYA3APi5X0MEVF2TA+TmlRkAKiUAsDIOAU/9kkC71N/G+nP08ojQL0vhDLw03OkAIgtCNRjdCsK3Rxa8ABwpAHKL+LoYB2wygEN0gCMB4NTSj8sCXAcpAPDTtoIDvAb1UARm53kBYAJ5qQCUEYHcVtkRgOU8eZFjECi0AYD+rIH3tgMoACVFtSA43gzfLtOgCeCCynxY9tinAFjfIAxUBm6wB5wc06+jYyJwkhJAhwTQ8wYBtLazA9gATBeoyn7lob+MDAnktbJ4GB0q/Tl6udj0gMzM0IiHAzCA4sBU9J8tigGrG3iHAJoujsRJYkwDG2KnJO0fFUmQUh92gaz/9ESPBA0AjRIAttgLDm+YCGMHYABuF6jUDuDQTwiy89q5/VtzntASgk3A9ICM4qYmDwcQAIqCkWAA9woX1MZbdDeAR3HRA06ORBCs06honWdCNjQAzIEnh8cg+vBQ9QIHshewAFDYVr1QA7xcocjlAjINpAaABMqw9YV+RcBwAQkgs6BO6RcOICKAABSrulHEgAAA3w8A6BztvlUN0U7y3X3lAXgAA1IBlEGnByfObtD2gHZKgQyAhaUAwAjyslPqZwKf29tajWUkBwEBgJ6cAX1gxNMBxGCIc0azG8CROEMoEMAomFxgfZ2+tOk7xAhA8YdE4sAbQJsG0PZCd3B5JgB3Fmitys029Zc5LC+37HOrMYfkDAIGkJUV+jG2MBXRw0DLAUqUftgpHV5o0cMhEwC1NywAb+CKEMgXnSDWAaz8hMcBlgM4AVDAGhHAypwuwAQowWEaSAcACJTaK4luAuAAgfElOAoz6NRvAJAxkB8wADg9YJeGRTQc3JQZAAGIQuCEY+HkAGvhPRNAWHlAj4wAUeZqABaByqpKCaC1LFsDKHNbnpw78HQB1l8Qicc3N7emBvg5O6Z+C0ABx0CLnBhUAA7NJLCBvSFGgagPqBfAUuAQEsAhvqj2RwI2gHYRAS9Ly6GgFwC8CFRWcXqvoiBw6eeIMfUzgtc5LgL5Wfmh91P/4u04Dv2OCIAhUTF8O8yOttgAQJTwAQaAv2UfAF/2nSjDjvCQZsP18vj2HwOAioA8mAnub7ViwEoDlZWtQj+mAekBDv3lZbCQ8MKaM3792gUgK6vmfWTo382tzUTTW5bvdoDiomK4S2orAgAgBkwAb7EX4CnPIz0vgH4gx8O+Ewr/MxwLHMpS0NgfcK4AcNFCEVB1DlVQvwTgRQC9HwBALuipdAIol1bqmDrWACQBcIAAXl26EP+9uTVmyif9GkBgKxrt/gdcoKDFCcDRC6iJAcqC4AFnohA6lrNBh1YM7DkAYBn8sr0XPeClCm9LGHtAazvpBwCtZbl/px8BOFygIKugeQh6v6H9rc2FJlO/cgARAi0wINgKgQtEog4AMNo7ciDAwaAeDPE0CAeBPSeKAFQItOk+4DUOhM9LX+ou3pbmKIiq8oxISaPfA0BWVu3NMHb/w4ORAZd+owooAN3R32YMCABNF8ciBCSBDUwD63TTkC6FZT3sDaDeACAjoL399atsBwAtTveHVBLn/pV+AvDaBhC4uIwa5Z+U79AP00FBaPhoC1QCRcoDBgUALHWlfnSBNSgCd/elCxCAQ+wIyBVcAM5tABQBsBwE716KQj8dgUouiMpznU5S/vqFLCds/RaALP9K4vJfu/xV8nUAoAcU4XpYPAAu8C5qAoAQOMFbdQwP2NigggDnxKEb4BCAepnrIcfCgMsDMAJetcIgfq/0ZbYHAUccVHJB2FpmVYysP/u1t2kCWYXN13BnWhM/ZDCN/mKcC2hpbvknkF+QH3QCQPnHshbinnBjV3SEBADvHTqm8cChroX3Djw9gKogaKvS0pd6tO8ucxSC/h6RBmwA8M+8fv04gPAN3BBwMyaeMJlaPwII1Abh0VzgAX4JoFkCUElA6t+lSQHSf4QzQtT+0hxrQzaAVmPNx5jw8qr0mMH1NfUFVZV5tv7Xrx8BAASeQwLA61FWQ3IC0DCH/qIiuXcsP7/ZBEA54NAEAAfoeGZoUwLAAOBi+PTQnhV2AajSSz7WlKdV7OeVt1ZVlqPasqrr6x7uD8p1pVD+Ip1+5QLP/PFrujntso5bHp6oWWPKTwWAi0GdBOlOnSNjYozPTm5KAFgqUhI4IQJ/UntAW/ubFy/TE0AEeTTfWYUsWuFoeBX3B8opSh/Rr1yg4SrBN4c1ofymqYWFf+pKtHpjUcgEAB1htNkEgA5AF0oc0HAQrxNY48HAPq4I+TjyeTCEywKOeVENAKz1tQnAmwAwwDq4vxVZXN9c3/SLDkEAgPRXqi0NgCAmQAIwhw3fjP1cU0mJS35xkQNAQbMGEAIA5OMHem58XS6NKQ/AbzgR3WF6AOaqt3PhRwEobwcC/RD1eZV4O8BN65s3vHOAe//XpQ7zBlBxfiGvDryA+/JLIgu4Sbqk2Cm/uMgJID9irI01XeBcj+gE4GKlfTEhuEGrAjIEThAApUCxOcwJoJUBcAp45XABB4LcKhoI4LxnFd+PUPWGEZTDbrrXb9jSIOAA6Ln+qi5KqgPJIdgl3jwVKnbIt/XjDlLYORjlreQwLYweAMU+DogP6EKV3XV5ixbvizjCscChaH5aGDyxCRgAWikCciGc814xAO/VT+76kUW7uCKk6g1sJnsD0qR8FwUXgIarC3194DtUTc8Tri12mLGQXlAEmEoAgF8AeEcAzs5wxuPo4ED1Ahubu3I+CAHQaOiMJ8YgB57SDikngFYCgJ0gloH9VRKAe/0/N09MhsEI4FzckHNT/ya1uRBwAvhq3J0Zw1aPDMODFCOp9ecX0bZhuPa+QBwmGBQAjsW8KOnfX6elYSGfPUC0P9QASOLgwOgJKQSqEACKwuqV6qFKBcC5AwSMSh9cBC5XdwTdtFW8efMIBBNAxfWFof/yrAZmO0KjAKDOUz5PHhYNIoEAzKLWOjyAXEANBZV+BPCv8AAMEwQA9xX9sWpBAFCFANCwE8zrp4JQAzD3AOHiv5gqg/fZVfqWpJv+YHoECEHp9/dff8UaQNwde3kVQrnwMI/U8in5AYGWEAAIjBkeQBPeqJ+OBe3jVMiRdgAOAUyD+N/p6ckZNv+pnhg7D79RAGgkyAOhlyYBexuUtlbrjjA8IPAIgzcCQNvVxfWVvDgZATQVp4p9nf8h+aELROBNkRkCPNd5JDYD00h4n+siDYDS4BnqPzkVACSC8yoNgEaCIL+96qWDgCeC3H7rlrSbdj4N8AgBPGV/fYF36Bm3xU0FijyUO/u/wCA8bXQQn30RMT3gDIe6fCJgV/m+1I8Azg4pB56gfriv64/cLH2qAIhJfkoB+K705V8QeFV2bd0WCEWRcbYyJQJKgIZ+sn9Liopx3jONfOwCcf/EYIlKAoOqGzw+lstDhmkA1FMShD9np2JxkAoCG0ApAmhFAmY56ICgSbyqurl2XJV301EReIQBJEC6W9NxdXaoyMsKTAPdAwCgGYfEAasXoMU/N4B9DQDlH+JHhPHnVJoDwGuetiitfJ0CgAZBH1pvnPdFohP4rcNRbgB+qoAc9+RdRkzZLu1yEbmIn1IO1fCgCeCQK4GjIw8HUABOWD94AGQBln+AB6c0gCrX3ueXadTDm35xRZ7TCWwENoYcPybAa3lrYkICaCbZWOy4pBsA5HEikQQkAJB26AZghgBVwygfr+w7Uw5wYAGofPE3AKAKqCzLxXd5xp2glhPU+90I5IHDwoabCxX/dDsB3pqYSGwGcP98cSgUqSvKTyuevxJkABEAcJw4O+QBkSZwZBVCvDJ8wgAIgkiCp6fnBoDXf+UBPAlG7+xrUQ0n6KxIgQAOmV+zfnE+U1sItBVBksckl0q9ASAgPSBycZaAWpDnxj1zwAmvjZ6d8KWN6ANSPV7xpwEo1fQ7VfxXKQCtmMzBvjruhsUvNHgSgPOyN1+5/R3yty5rcZwbwQeShvK9jYdCckg8qAFgLXzoBLBuJEFq/dPDQ9n+pxrAqQZQpRo9dfZ7Bb0ERQu+a2f5wjQC+uwijMdkbf0BfxjgXLHzOwEMYlPXIoC6FPJti3AIDDRdJDjHefaDEBYMAD3gUEUAMjg3ASCBSqFfzwS41INj5IntUa9evoZ9lEq+2647KgptBFr/10tbPlq0CCd86ZqQgkfVYxIYowkBBJDAToDv2DxyBMAxAcAsqDKgDoFzHQJVIgXklpfBHker6LEJvOQUkA0oytIAwAPIFxdwI6dxS6HfX38tL81169/6Bwc5ftopWpyVTn8xDolhknhMegDkgMNjMTXs7APhy1wJ4uagQ50Ez86FfgMAtj+teZa9dJZ8msArHS1V170e0s2Dxxfn9YyAbhWsaLsB/ddu9xd3hWLoF+C1AAMlWanlF9VGBltw12hRs+kB0P6EQFXDCgCXwlQJH56aSeCMAfRLACgqG5c8YS4gOyWBV5X4vRQtrRe9nurFtWu46bb3+kvYL7bGBk9v8Fvc6V8CiMBOgXzaI2F5gJbOu6QGMfsVgwtEJIAzvGpdADjyAEDJDyuB0xMZA5wATi0AlS+zX9HGvv5S3iHljeAlbJ4j/a/7bf0X6rwxbLSAk7FdfP7q4ks9XAxQEe64xrpHRwid0lc3xuLHQQRQhJWe11FyVSRSCRjCjcNjEgC0MPbzx7xAtsv6j1k+hAC4/iluD8GegOWfneoLnRWA1wCgkucCjMkPNwLZWead93p4Ph437uqCa/Aa4BIlOoPWi3fKwkXy2PoU/EI/fre8Mxdfv7QUZfKuaXfzm2UylYC1RZQEFADO8xwDu7vKA2jvCIUAd4GnJJ5qQTeAbGh3XhSFHZLW8QePVIDpwgDQa+mvx0uqnwXxcqIOPoud6E2Y+RE+FdczbWmLRwOZWZ7Bbw+PuATEUWOzAYBn/IyeELfHHx1zDjg9swzLIbcHYODT5l5IAaAa5i3cCCwCrR4ASH8DX9INCD7CrVx4ColvpjADn79964tBIP5PKCsrjfMXyYMzlARg+qAI5hABQER6AOo/NjtBsUncd+Y0TwCVBABWfPZKs3PppFSewcBNILu9t9fb/yvU1ak59b+kF/R6mHFzNAL4bR4nVxcoWOppsxACGEYAwTENgPc/HNllADrAiQag6yAIAIWg/4IBvMbMl4fL/dnWxvcUTmCmAOO+hU64izfHuDzWj7dUdfE1fYZweUOleXv2Vrw5P9Oh3yUfCdS+g2Vi8oXhJgKQYABnJ+Z48Ihc4NDTA6xb7QWAKj3hme3Y+G8S0B5QedHvTgDdeBtzjnXJbkVDo7iauftLChMAuikLPqZfzBnRu0HtAcIF9D4J3DWmQ+BQNz+5gA2gklMAL/24Dj5YCOg4EOUAWQVcmPo7XQAwFfCt3B3yQFZ3KgD/BCgC4AKZkiIt35Cu1oz4DYwdbQDHBgBk8K8B4MxC4PIAGN2Yq39iKcMmkI11Ap8SwDGRSAG91oUjcCFdS47z3uicsLyxslMeS/MCEKdaML9oAA7ODUj9lniHFQdhe5UIgbNDa5Fc18MagJkE3QDyjA2vxpqehSBbDIVhNuRlrkwBDgfwAuB7UhhukJc2SgZuAl+gFgQL0XiIp8WK0sjHcxQCQIJ6eo8JAT0cTp0FRA7IznY2vwMBuQBPHaIHlF14OEAqAPDgCn99g7i4s8sDgfCBZhwGBmjmN1DwmHywACfBswR7gHtOjFeHkY5dC1hJkLtBuSe01G2KQDatirbTZEiVA8AXvnEqFQDMhu+kF6jTaU4A0WIYERfjlMBgqEDpNxQbe0fIBSI2AO+JcZwSc7qAAwBsbkAHgGtSiABtg3ERAABlOFbsqXwFLiBy4IXtAJgDAYD3RfLPgoygpcs4omoB2AzQtBjIGqwrKHLIt7YPVdeE8DgZHLQMSQD82BWBQB0WgK/4TsSqQOoQqKyC4z255T09MCTKK7V2QpkEsmlfQA+cFXuV20M58KLXDaArxyfuHfJ5ZUPhBXY2lMVQELu/2sEmmBkUDuAhv7qkJjI4PIZ7KmqaakO115gDaPHr6EBmQb46gPeLi6Wxw1QhQAAwAGBRsP+8vdS1418TqOrhHAjdwbnTAQSALgXAC4LMhi2KgF0Nwk7YooIQrX8VFznlq010JZHJseaxWvQE2CFSy0nQWhigJVKxWZyT4KEJ4NQBoJwjAE7K9vDGH7nZ34Egtwzkb1dhPVTpFQGYAmwAbhAZ/nfsA32dHh6AiwMFAdgmEAka+i35SKB2DHZSNOGBorq6t3VcClPVp5Mgb5cXu8XPzBlxpw9QL1COp+Ngg3zPeVVpud7taSAQQZCbW0oFYet1r9sBUgMwEUBtSAQ6O90A/qHkD1MCRQ79NaZVhyZxLwkCCEkAhzT0P7TSIO+Wp+3yxxaCcyeAStztXYnn3M8rtXwLgc6EqD+3/cIE8MUEMOUJwGSQU6+u63DGQMiof1LpBwP5g8OharhQUwI4JgDGjNCmeAYRnBqjhZETG4EDAKUA3PvXXmYDcBGgekCkgAtPAF2pAGgEOXBXqBUDUn+iVvV+RvjXuKwJN9PUVYMPIIDjM9oLfWLXAXSZIp4aoaOzh7If4LURRw6g3e4EoLW03Gn6EKAGUHnde2E7wF8BUAyC8BDWDo8kkBj0SP6mcrGluG4IAWA0DBCA48MT5+oo9QGbCsCJuSzg7AXKy+mEeBX28WXlqQiUmhUhpoALOwVwJ9DVOJsWAF3L5ysEAF5ZMDFVXJSm+d/KIzWhoSa4OgEBvK2pu8DjQKIO0gD4zBRdpsan5nQ1dO4cDpeX5orOr9xDvyRQWqYrwnaQbxUB/wEAOoE/1thlV4OCAO6TSKX/rbYadawEvAGPzdFW2GMj+0E/yCcm4FJVAnBo5kEngDxV/ZSXpyRglMSQAi60A/T/RwBAAHb8e5VCia1EqCiF/reW1dSo3fV15/uHYlJY1gD0/DXcKbrBAMRmcQXg1DEWKHWd9vAgUFqGy+IMAFIA6GcAcLhI6BcA5nJ8GY/o5wjwqgVhnwTprwnVRmpKqlPIN4+WIYBjWhvlLnBjl2pAvlGWNoz6SP2h7ApPHU4AHlCa+xcA8uBoRA+dDMmlFHDRe6H1mx5AAPBKqIyMFCnAj3WQA4B8qtwYOUBkdCq6UFeSRr4+WwcAeO6LJ0PwGlW+V36dt8xv+MRZAUwDalL0vwMopUtR+iFf5mIVQO2PZ8uUfuECBECYp/6ccIzkqwkiqydcpc3SuGt6arDkcf0AoPZsnRaB6cK8IxoG4KEh40lTnAAOTQCnFgAsg8rKyx8h0EqXYeDFEGXnvar5+9Xle2YI2GbKfxYcwzLYkG8HQYI2SzdNAoHJmur0+vmando/G/tHh/rknH7qngYgTWaBUwtAK16TUY6nXsrTAMAIgDoBAcB8qKWfn8CUGkCGkv+0onkW0l+30zSAy1oEUDs1NjUWC1Wn0c+vUA1HEACvhB2JUYADAP3pMW+Yp82C1spI/3kr1oGVtDaQxgWqEEB/FWbBVpX+ZAJE+Z2iEPIAwAQg+BvmoPm1buEHcUbAHtCMOTCEHhCNVKfSD/0g3bODV429213GiY9/+Rmkm7viIUv0tC0BgABhDqBEKDfKKAR4RpoBlJel9gC+EwdzYF6PBqCbX3nArDcA35Oc8IxDPt2Hwp/E1wWBFUj+1TWYBMaGUuunP+C71obXVjfNQ3PrdJkYPWVIPWHi6EiskuD66OmpVQ7DEBDPv1unfjwB7AEBjIDc8vN+7QDdPUo/35fmDQCDf6qP5Qtm+tkCIB9MukAIC4CmqbHxyeH0APiircBUfFXsjMV7dHbX8TJNvGeXHjeFn/iMtfITFQIGgL28VwgACOSlqYXKoVJur6Rpket+Ib+fLwoz9XsCeALB3zgr5MuYMR8uQQTWNwlABKqA6tDYYG3obRr91eKGkeJAbAGvSlAesEbPYucH7fBjl3y8SkLX6bE5k0AprAmU4YGXvLTVYB7+AgKtF/2GfAGArgvsYwBPnjrkc/B3mvr7nBbHSyQ2cThQUiKr3LepewAsEnFKqCi4uLCqAGzQJSr05LEV8bitlRXKAfu0f4hd4MzYH8KlIB6SziurdB8Q9hoUlp1b+oX8PnlvpgsABH99jOWrHqPPw8gHgMB+6O8KIL5gp6B2J768qWIAQh6fMgEX7vNzZ8AToBvcP5KE9g9kGjRqYbgp4pU8H+o6IOwEABFwYTa/uCqyTz0vp3HeAvAEgn+mr0vP/mj94kk8feK63DmOgs1EbcmjBbC8Xweu2Bteiq8rD4A+cANiAJ85skIGKGBGiADIiXKcH6RS0EoC2XJhqCwVAjUr0Hpu6zfVMADfUzP4J+Yp+PFBPUb7d3WZD1dq0QQ2tyb1GCiFen3BUkEgNrci74uhQ6P8zLE4A8DUsum73LCXCsAJ/lgucF75ShPIK3MxsG7FKTf197lvzW2MFSoAMAXasChXhmXn536qECOIRufg8Ynx33EjBqxJAEu+uGAqv25t4feGvEdLPHAYnzYUZx+IxxcSvss1e7GELtc3s2A/znRnawTu23CcDiDke+iHHFBBIfAUOv+c+m3h/VbfJ8SLB8xJAnBjXhQJxLea1DDQku28WgEmDvKLR+D5OqKB+XGT0P+vsvuvMoBL382aGCPzKx2WwDGxjoH+ct4bmpsCQTmuCVeS/rIeKb+9q81h/IzBroanSACDf3a+r9OR+mTLOx+nJhCQEyxxJ/d2YKCuzls+3zQKt0m8jS2s0CFhGPzzQ8cx+1HrCw4LN77bNXGekE/VIYIT2iuoXaAqVxPwYFAl70iAFHgu5Ld5GiWB8FMY80LPP9+hU796opD5zCR8dNawRAClXws5wcIGnaCu4Yu1qt3qpf6irJKm+BIWfKB+l71/Vba/sPjCre9ueZ/uWGQAu+QCeHTGiIH2crk/2H1WHg/Lt/IVCbA0su3Wj09PF9eGM4MdeHptsHGHnt6oA1+EvRAPE9ugfhCtgU6MMoMpDIToFCnle6Vqqh3itf78grdjS3F6kAZ6/xo/XUQoXxRZcOHOd4f6l/GB1OKOHU4Cf6ytcmUvLQTWNhHaREZTIbmt/XRDplYO9vGjuDb/EyOAPh/uKezudKk3Hpk26HigJoIACmOEYGohQjr5Xqlqp8l7dfLza+oWl1bVqG9V3KwPAbAIBrG0uBJfWrnzJRNr/Cza5bVl5QRwo9iZDoLz9vI8fVragYDvR8Cp8+zKPdn6n0H5B7SGD8aTAz4iAuja9eqvVC8el2Y+T7TJNo1gamrhLT5eRDxkwUs+6s+qHkAH0E+d50csYQ2wuLS0SL8X5xIPvoerxQ0eFyyv7eowMAGAC5TnvjSOxxkMoEqW+vNaWT48rRflv5f27v27d+/fM4JPet2v02x781mqQrJ8nKzBgBHAbFC1JOC4V0Ptk8rPLHkbAa3iBlWsAJfjKvRR/hISiF0CgNtF8TjaNXwaEQwXKApOjTQIaaCyPPeFG4EAUVbGZ4a321k/y7cenIHCCMJH8gGR9Ljt7XaPpDDTCybrSopdvm9sEytA/QPw4Gl6nNgmMoDeX9Z/Uj9Y7BYA3PFzR7A4xoeQyDxgbhmGeaFyTcCDAS6HVG234vPqP6Pvv/d8egowwFzQph4imUK867HSTgbD4wNCrdXy6jqRLNAfGlyNr/PNiZgBV1UBrOUvLc3fAYBkQgyN+IFUEsCB4QIX57hAlPcyNYLs7MrP4s6g1vdpniCDDCAO2tp+cdML6Q7ldd6mGAwOjoSKvYzvo8/Mqn4bqv0Hx494UwABiK9Q7kMASv7i3L9JAPBws0jJYQWfzLi8aqQBURHDHD8gwIthDAKqLuAdktlVUn+KBwiRMIFAJATnI5NTK/dgMPS2uMjjPDVsIcnKLKoJhSAAfm+KaRBMACsMgGxpYUFEwNVDEgDcLYreEStNlQnJBySAi3O4DgenBPDBARYC3iCaVyXl8xVqKZ8hhf5cL58m3qQfmO20AS/TEJDDQHFBkfsiFbiCGdw/NDD2+7dY/qMSaI2dH3P/EugHQwrRuwf0gOTRoiyM4vhA3jV+BDMSUAAuLq7b6SEyuSYCSaKcT8pIC6c350PjTd2hlObEgGVgEW2Y1Nfo5GdmZBW/hX9koHk/vsmDYAlAND7agrC5zSQBeLiaZ/1LixgHggA9c4x84EIQaOW7YPLw9ktxapJulCqrMs39FDUtAj6xUJAOD7Fv05nhEm9h06w6K5kPjyDIL+Y/bv7396bYFLbJI4A4yZcA5gjA1OUD5oAkxADwgeQAxRH5AncGey4C7TQ3Sm4gLTev0lQPgDx0/7V5jG1d5pgDqMZBDx0lgW201YJO89nmv0faASj/c/Nj/IN8BDA3NwURQB7wkFjE4hgIYJ6Eb16jTIAETg0CX6/bldDyMhoMGNeokr15k/ohkjXwC+7Dsq3m7606xdC3WtypKtUP1EXP/kUDAJs4Cb4KDRsX7i+dHxjMxTACGMDtHABYWopTeQi2trKGF4vv7slEyB5wcd3vaG5xaZw6/O04CprSeCureA2UpDM705d49n7VNW9VfhiIxOGQ0TEDwAII/Rpbnpofhc/NRedwbD1x+yABJPdl98gAMAro0bsHJgE6CttqXhxtpb6/y4CudEi5IOzV5bGmR6KGVUf03xoU5+z+xRSwgc0f555vYWER1aN0HFPOxRbuFICH2/kV6h6WVF+5syZcQKcBvgygv9XSj/Y5lc0Im01r/D1TbBOTExOTaONQ8o6Pw+so2jDb0NDQoGHGiEEwiCxcEoDjrX8pAUAFKPRz2BMAMk6BEsAdFYgcHAuCAAUBRcGZjAEicI3XxToJ0AD4M46DcDCAb8E8xPbhf5bN9k1Jg2HOmKcNa7P1W6MFkN+SYP2JY3CAzX1aBVpcZOUsPiYBRGN3CsA9VIMxyAFzc3PsKYKAdAILACLoaTUJkG42ejfblkL97Pzc/LwUPicBROElys+UnjJY/A0Dc9gI9VEUbpxR+jEDrpD+JdH2qvF5WoUdQHjAw90/S0vsJVgjqThAAs4goDsxettNANzq0lCqt34yUk+GH/qEfhcCFwUvBMawuXmTLtwRR23/xSGAqH9ZfSxq66c+UAFIggvoHhJsXhHYlX2BRQAeRP61p/3RNNA2My3IiEzQJ0Ohj96ZcicmJlztPjpsmbf/Nw3Ctdry2iWh/2hzHZa/VkT444PLyfslhVh0khzg/l4BSP6eW+BOIkrAFuaAwTznQioITAJ0HwY9ix4OvvZLszfYyfLJeGtaIsGv2g4Pt+A/sK0t+i0OCRj2+3dc2sKCSGVx2DWBP44hP4Gr4Rs4+0+JjXw/RsYA8GUqyhkgiYMheIX3t7GFKPeQ+AuMHXZRPIr+wAoDeSPI7f93Q+1845oEQPkPBoAw47coWp9sCuYT4WUKX2JjNw/JpBEC9/BfYsrMErGYgMCBgATcTvD/FMLN7Y3b1IVzhv8fgf/T3Cd6v2z8mJVdJuNJyv06CcJnd3OmfDBAR27AqWDPkQvNu3HgZ/u/39A3j+gX7o/7ATdofI/Zz1M+AMAAUADuMRrAIW6nLP1s5AQYCJwLz8wO0WIgQDh9gj79T25i/kvp7Mqj9dn/19cp+pcWYlFD/OSk0j96KQNAlsL8OzGFCYLCJBY1CXAu2DPiQHUI11c3f2mOZvRs2dvbv1Vtq1f64dq8dfD/FUp+lPdVo08qAuNRkI+/ULbv4R7f0cvdwpTVGc9ICCoZ7uIDmf+3Efxnu7JV36QQL4P/GNsfe/9Fzv3Q+KR/ktQLAFhl36HeB4KgkiDhuJu0Q0URgBpmW5QF9hzBheOWpKv/IQ3r7195mrpk0G588H5K/6txUfoo55+0bWr0hrXfk24fkbhPinJo3FmNwT8zMxObjXF/IDqEP7yLyHYEQcJgcWWC+T9jjlvmtLH8dap9uehn/ZOTTgCjW6CXax9EIHsBUQ8lDAIqZmZmOAwQwrYoDnEPwZmeLHrMDCjyw+N0sJ2dmkG1XT/R2PfwXxr7y9IX5QsNE1r5GO2wHV3g4BeO/2ABAARbYxYxSWBG5gKRDujpzH/+nDrKvOtrAwbMoKSB89Xx+eXltbhGj43f07/jKCFNO8a4P8K9/zjxFeeu3+n7MKpWo+tROQYQveCDL8llkOwK7hbGp8YcTjM5gQgwEJiBHCwjBLml8OJ/YG6VXqVzwiWdTwLi0tcqi9ehPynljyvDocX46OidaH9K/JQDOBmqL99F0QfQWVwE0A1mRWkg5wt2eUeNdfHIuRwD/E/RJLRuAJ0444+4+R8jXkz6w6QP5n3MfKrmcWgfHx+Vdqf8nzUnuRC6JyAYHEhgnAei4/AfRo6EMCMgzFJK3NaTJrvyceVwIy3lhjR2bn3m1pzir53wxajmtnex34WifmlB5z0Ke0O4KX/4VldAPAZK+rgT4JHRPRNYGB0TEWMwRAQTE2KGizrGee0JHBG4nLKrH14v7Q/dVA1PbvjzB15wU/6fNJjwXj/52J8TfCA67eHWjwnawI1uqyt6oYOmO6h0k20vtGvdUv7o7YPKgFz9QghwSQAQgAINC4HAP8NiOE78PBjMqnwwP29Mnpi2K9yDPGTXNhMPP96JHm0A73jbsrr/l5Yp6anha/ikwLU1tcanpnl4qB8zkp7t81L88OjImOH/CoQqhHhIIPuCYTEZaRpTmJhWjsA1kgJBYbHtwcJthGHHgmI+CguUwoQc2gq/4Ey1mq8V83t6vEL1nhn24gf+/h1+Q7sPU+sPQf6/V+qTwgOwDhCxL/sBen9Ff8sDwU/x/9DhII1dQtCY3ybX2EYe/LoNFQR92AZIBguafwfBpHeHpC+6jfxsfn7OGKbFZox6xavhv8Mc0nf89R3fDcVF+/NLUla/Pg4GIzVQNny4HftGfuMBQjL4NTE9PWMaBgaRkEAkDadtb3PsUCadd2oVcTWvIgx0W8qVdF2yONQPf4fmH/727dswvOCvoaGEo+B5eLDnBCkNKDrw625zSMzEqWl56VYIAYwxTINNTJgkZrlomBEYZmUNJd/OpuLCFnOY1j5jriBM2v28ana2b8KG+cPQ2O2D2f8ZmdCnvUKkxXtCcY9hMGTPSX5nqoIB2g/E8EuBUDbjNIYhPwr/oB7VaYRsRnycZd1Qi4ppUzS7kzd9XiqHn3JEGTb/1p0hWb7e2/MB96JfNBjd/RYE0JOG8T3+w9+IwXf+H4qgII+QoTE+/Wt6mpDMgHM4/eO/GUmfMFt70lXdDBvS8ecbGTLt21DT6K30caE6KWaEGUCSvV/0A0krT95ODYkVKW2MVRr8n398/yEMGPzU9mt8WiQL2z1MJ5EfOaOKJqZ3M6q1J4ye+Kcr05F0+oHw5xrysMSdy/sNP8Be4D4pZobFH0AAAJ4kfj15OTY0NOz1zzKHEf7/ChK2aRT4k/8SsQJgkAwyoLgZl5iUwfIg/Ddu6kaujlSsQj2FbLbBod93ZvQnZaeXlF/1ufNiUvsHxsHlGGxJGvb+9xk6/BZuAT+Syj/ffqQE8nPc9BTz/U8jlvC7xkd/jNKvHzrD8f/m+yPS0Zqk/KQFIenwAO30RpFkDJnvrqZgTZbWZVP/v0YkBZ18RPOMfPvhBcN4L9+gTvyA77DFf3CiHbXyuv4fDD2ivml4686obpw6xSyQmhaXnUDywQQkaN1tDQ/SBr30/0/+qUa87JtpKPO77SUsUbzIFMsubopO6+7654OFs8Ho7d2D1fdJeUnV62Hi991bIZC08gXPE1CGvLvdHBY79MQS/dDjpn5cFw6bzA+l8ZvDex5TLVcKjX0D+FMORS/vTGe3OkCz7H2QS2OyAuL0nzRzgqqU724vF0aH5F5Nhw39JxtJ7StDI+Lrf/HPOH4GXi0fiiao7R+SSTvuk/eKgCHPZ7sJx4IjK/KX+a/f3SbiY86dGkP/mcDQiLd6+hNvL3qMQNPg8Gh064rFy/bmfJ5MOmrApIyIh4f/BS5G1lO7v34pAAAAAElFTkSuQmCC",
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
