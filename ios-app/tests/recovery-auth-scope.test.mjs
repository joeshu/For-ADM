import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';

// Structured authorization scopes (round 5). Permission failures used to be
// classified purely by a text regex on error messages, so a per-line notice
// such as "该线路需要会员" from 电影猎手's parse endpoint terminated the whole
// automatic recovery instead of just skipping that line — while 看剧AI's
// plain "暂未开放此资源" 403 was not recognized at all and quietly burned the
// cross-line budget. Adapters now stamp `authorizationScope` on ServiceError
// ('account' = terminate recovery, 'line' = skip this line and continue) and
// recoverPlayback trusts that scope before falling back to the old regex.
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const app=read('Web/app.mjs');
const siteApi=read('Web/site-api.mjs');
const dyls=read('Web/dyls-api.mjs');
const kanju=read('Web/kanju-api.mjs');
const recovery=app.slice(app.indexOf('const authorizationFailure='),app.indexOf('native.onPlaybackEvent='));

test('authorizationFailure prefers the structured scope over the text regex',()=>{
 assert.ok(recovery.includes("const scope=input&&typeof input==='object'&&input.authorizationScope?String(input.authorizationScope):'';"),'the classifier must read authorizationScope from error objects');
 assert.ok(recovery.includes("if(scope==='line')return false;"),'a line-level scope must never terminate recovery');
 assert.ok(recovery.includes("if(scope==='account')return true;"),'an account-level scope must terminate recovery');
 assert.ok(recovery.includes("const message=input&&typeof input==='object'?(input.message??''):input;"),'plain strings must still fall back to the text regex');
 assert.ok(/unauthori\[sz\]ed\|forbidden\|HTTP/.test(recovery),'the legacy text fallback regex must survive for unscoped errors');
});

test('recoverPlayback classifies the original error object, not its message',()=>{
 assert.ok(app.includes('async function recoverPlayback(session,reason=\'\'){'),'recovery must accept a reason that may be an error object');
 assert.ok(recovery.includes('reasonAuthorization=authorizationFailure(reason);'),'the incoming reason must be classified once, structurally');
 assert.ok(recovery.includes('let lastError=message,lastAuthorization=reasonAuthorization;'),'the inherited authorization verdict must seed the loop');
 assert.ok(recovery.includes('lastError=error.message;lastAuthorization=authorizationFailure(error);'),'caught errors must be classified as objects, keeping their scope');
 assert.ok(!recovery.includes('authorizationFailure(lastError)'),'the loop must never re-classify the plain message string');
 assert.ok(recovery.includes("+(lastError&&!lastAuthorization?' '+lastError:'')"),'permission messages must not be appended to the failure copy');
});

test('playEpisode hands the structured error to recovery',()=>{
 assert.ok(app.includes('await recoverPlayback(session,error);'),'the play catch must pass the error object so adapter scopes survive');
 assert.ok(!app.includes('await recoverPlayback(session,error.message);'),'the catch must not flatten the error back to a string');
});

test('single-address lines report the truth instead of claiming backups',()=>{
 assert.ok(recovery.includes("(state.playURLs.length>1?'已尝试同线备用地址。':'该线路没有备用地址。')"),'a one-address line must not claim that backups were tried');
});

test('ServiceError carries authorizationScope',()=>{
 assert.ok(siteApi.includes('constructor(message,code,scope){super(message);this.code=code;this.authorizationScope=scope||\'\';}'),'ServiceError must record the scope passed by adapters');
});

test('电影猎手 stamps line-level scopes on per-line endpoints',()=>{
 assert.ok(dyls.includes("async api(path,params={},signal,scope=''){"),'the dyls api helper must accept a scope');
 assert.ok(dyls.includes("this.api('/movie_addr/list',{from_code:String(line.siteId),movie_id:String(id)},signal,'line')"),'per-line episode lists are line-level');
 assert.ok(dyls.includes("this.api('/movie_addr/parse_url',{type:'play',episode_id:raw.episode_id,from_code:raw.from_code||String(siteId),play_url:raw.play_url,refresh:1},signal,'line')"),'per-line address parsing is line-level');
 assert.ok(dyls.includes("throw new ServiceError(message,errorCode||response.status,scope)"),'权限文案 must carry the line scope instead of posing as an account failure');
});

test('看剧AI maps 401 to account and 403 to line scope',()=>{
 assert.ok(kanju.includes("status===401?'account':'line'"),'HTTP 401 (signature) is account-level; 403 (resource not open) is line-level');
 assert.ok(kanju.includes("statusCode===401?'account':statusCode===403?'line':''"),'payload-level status codes must follow the same mapping');
});
