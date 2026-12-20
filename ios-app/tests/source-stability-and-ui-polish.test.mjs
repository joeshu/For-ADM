import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import crypto from 'node:crypto';
import {SiteClient, ServiceError} from '../Web/site-api.mjs';
import {YqkClient} from '../Web/yqk-api.mjs';
import {DylsClient} from '../Web/dyls-api.mjs';
import {SoujuClient} from '../Web/souju-api.mjs';
import {KanjuClient} from '../Web/kanju-api.mjs';
import {MediaError, resolveFirstCandidate, resolvePlayableEpisode} from '../Web/playback.mjs';

const require = createRequire(import.meta.url);
globalThis.CryptoJS = require('../Web/vendor/crypto-js.js');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const b64json = obj => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
const memStorage = () => {
  const map = new Map();
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)
  };
};

test('SiteClient quarantines failing origins via badOrigins and reports rateLimitRemainingMs', async () => {
  const site = {id: 'kkapp', name: 'KK', origin: 'https://kk.example', appId: 'kk', signKey: 'k', version: '1.0'};
  const calls = [];
  const client = new SiteClient(site, async req => {
    const u = new URL(req.url);
    calls.push(u.origin);
    if (u.origin === 'https://bad.example') return {status: 502, headers: {}, bodyBase64: ''};
    return {status: 200, headers: {}, bodyBase64: b64json({code: 200, data: {blocks: []}})};
  }, memStorage());
  client.config = {urls: {cache: ['https://bad.example', 'https://good.example'], logic: []}};

  assert.equal(client.rateLimitRemainingMs(), 0);
  client.cooldownUntil = Date.now() + 5000;
  assert.ok(client.rateLimitRemainingMs() > 0 && client.rateLimitRemainingMs() <= 5000);
  client.cooldownUntil = 0;

  await client.request('/v5/vod/home.capi', {}, 'cache');
  assert.deepEqual(calls, ['https://bad.example', 'https://good.example']);
  assert.ok((client.badOrigins.get('https://bad.example') || 0) > Date.now());

  calls.length = 0;
  await client.request('/v5/vod/home.capi', {}, 'cache');
  assert.deepEqual(calls, ['https://good.example'], 'quarantined origin must be skipped on subsequent requests');
});

test('YqkClient inherits badOrigins, falls back to baseUrlList.js when static origins fail, and tries second resolution in play()', async () => {
  const site = {
    id: 'yqk',
    name: '一起看',
    origin: 'https://yqk.example',
    version: '1.0.0',
    protocol: {appId: 'yqk', appKey: 'secret', version: '1.0.0', apiOrigins: ['https://dead.yqk.example']}
  };
  const requested = [];
  const client = new YqkClient(site, async req => {
    const u = new URL(req.url);
    requested.push(u.origin + u.pathname);
    if (u.origin === 'https://dead.yqk.example') return {status: 502, bodyBase64: ''};
    if (u.pathname === '/js/baseUrlList.js') {
      const js = 'window.baseApiList = ["https://live.yqk.example"];';
      return {status: 200, bodyBase64: Buffer.from(js, 'utf8').toString('base64')};
    }
    if (u.pathname === '/v2/api/home/header') {
      return {status: 200, bodyBase64: b64json({result: true, data: {channeList: [{channelId: 1, channelName: '电影'}]}})};
    }
    if (u.pathname === '/v2/api/vodInfo/index') {
      return {
        status: 200,
        bodyBase64: b64json({
          result: true,
          data: {vodId: 12, vodName: '测试片', playerList: [{vodPlayerKind: 1, playerName: '蓝光', epList: [{epId: 101, epName: '第1集'}]}]}
        })
      };
    }
    if (u.pathname === '/v2/api/vodInfo/epDetail') {
      return {
        status: 200,
        bodyBase64: b64json({
          result: true,
          data: [
            {vodResolution: 1, showName: '720P', canPlay: true, defaultSelect: false},
            {vodResolution: 2, showName: '1080P', canPlay: true, defaultSelect: true}
          ]
        })
      };
    }
    if (u.pathname === '/v2/api/vodInfo/playUrl') {
      const body = JSON.parse(req.body);
      if (body.vodResolution === 2) {
        return {status: 200, bodyBase64: b64json({result: true, data: {playUrl: '', popMsg: '1080P暂不可用'}})};
      }
      return {status: 200, bodyBase64: b64json({result: true, data: {playUrl: 'https://cdn.yqk.example/720.m3u8'}})};
    }
    throw Error('unexpected ' + u.href);
  }, memStorage());

  assert.ok(client.badOrigins instanceof Map);
  const cfg = await client.bootstrap();
  assert.ok(cfg.vodTabs.length === 1);
  assert.ok(requested.includes('https://yqk.example/js/baseUrlList.js'));
  assert.ok(client.apiOrigins.includes('https://live.yqk.example'));

  await client.detail(12);
  const playRes = await client.play({vodId: 12, siteId: '1:0', episodeId: 101});
  assert.equal(playRes.playUrls[0].url, 'https://cdn.yqk.example/720.m3u8');
  assert.equal(playRes.playUrls[0].name, '720P');
});

test('DylsClient retries once on transient HTTP 502 and reuses fresh episodes cache in play()', async () => {
  const {publicKey} = crypto.generateKeyPairSync('rsa', {
    modulusLength: 1024,
    publicKeyEncoding: {type: 'spki', format: 'pem'},
    privateKeyEncoding: {type: 'pkcs8', format: 'pem'}
  });
  const site = {
    id: 'dyls',
    name: '电影猎手',
    origin: 'https://dyls.example',
    protocol: {publicKey, signKey: 'sign', aesKey: '1234567890123456', aesIV: '6543210987654321', clientVersion: 3102}
  };
  let listCalls = 0;
  let detailAttempts = 0;
  const client = new DylsClient(site, async req => {
    const pathname = new URL(req.url).pathname;
    if (pathname.endsWith('/app/config')) {
      return {status: 200, bodyBase64: b64json({data: {index_top_nav: [{id: 1, name: '电影'}], movie_screen: {filter: [{id: 1, class: ['全部']}], sort: []}}})};
    }
    if (pathname.endsWith('/movie/detail')) {
      detailAttempts++;
      if (detailAttempts === 1) return {status: 502, bodyBase64: ''};
      return {
        status: 200,
        bodyBase64: b64json({
          data: {id: 'm1', name: '测试', type_id: 1, type_name: '电影', play_from: [{code: 'line1', name: '主线', total: 1, list: []}]}
        })
      };
    }
    if (pathname.endsWith('/movie_addr/list')) {
      listCalls++;
      return {
        status: 200,
        bodyBase64: b64json({
          data: [{episode_id: 'ep1', episode_name: 'HD', ready_to_play: true, need_to_parse: 0, play_url: 'https://cdn.dyls.example/v.m3u8'}]
        })
      };
    }
    throw Error('unexpected ' + pathname);
  }, memStorage());

  const d = await client.detail('m1');
  assert.equal(detailAttempts, 2, 'must retry once on transient 502');
  const eps = await client.episodes('m1', d.playSources[0]);
  assert.equal(eps.length, 1);
  assert.equal(listCalls, 1);

  const playUrls = await client.play({vodId: 'm1', siteId: 'line1', episodeId: 'ep1'});
  assert.equal(listCalls, 1, 'must reuse fresh line.list cache within 120s instead of refetching');
  assert.equal(playUrls[0].url, 'https://cdn.dyls.example/v.m3u8');
});

test('SoujuClient retries transient GET 502, assigns exact authorizationScope on 401/402, and prefers m3u8 lines', async () => {
  const site = {id: 'souju', name: '搜剧AI', origin: 'https://souju.example', protocol: {signingKey: 'sjkey'}};
  let getAttempts = 0;
  let statusOverride = null;
  const client = new SoujuClient(site, async req => {
    const pathname = new URL(req.url).pathname;
    if (statusOverride) return statusOverride(pathname);
    if (pathname === '/v1/users/anonymous') {
      return {
        status: 200,
        headers: {'Set-Cookie': 'ai_movie_session=tok123; Path=/'},
        bodyBase64: b64json({expires_at: new Date(Date.now() + 3600000).toISOString()})
      };
    }
    if (pathname === '/v1/runtime/bootstrap') {
      getAttempts++;
      if (getAttempts === 1) return {status: 502, headers: {}, bodyBase64: ''};
      return {status: 200, headers: {}, bodyBase64: b64json({catalog_ui: {catalogs: [{kind: 'movie', rows: []}]}})};
    }
    if (pathname === '/v1/catalog/av_123') {
      return {status: 200, headers: {}, bodyBase64: b64json({id: 'av_123', title: '搜剧测试', content_kind: 'movie'})};
    }
    if (pathname.includes('/episodes')) {
      return {
        status: 200,
        headers: {},
        bodyBase64: b64json({variant_id: 'av_123', episodes: [{id: 'av_ep1', token: 'av_tok1', display_name: '正片'}], episode_pagination: {offset: 0, has_more: false, total_count: 1}})
      };
    }
    if (pathname === '/v1/playback/resolve/av_tok1') {
      return {
        status: 200,
        headers: {},
        bodyBase64: b64json({
          current_episode: {id: 'av_ep1'},
          line_options: [
            {playback_source_id: 'mp4_1', display_label: 'MP4线', url_kind: 'mp4', url: 'https://cdn.example/a.mp4'},
            {playback_source_id: 'hls_1', display_label: 'HLS线', url_kind: 'm3u8', url: 'https://cdn.example/a.m3u8'}
          ]
        })
      };
    }
    throw Error('unexpected ' + pathname);
  }, memStorage());

  await client.bootstrap();
  assert.equal(getAttempts, 2, 'GET 502 must be retried once');
  const detail = await client.detail('av_123');
  assert.equal(detail.playSources[1].siteId, 'hls_1', 'HLS m3u8 line must sort ahead of MP4 with equal priority');

  statusOverride = () => ({status: 402, headers: {}, bodyBase64: b64json({error: {code: 'quota'}})});
  await assert.rejects(() => client.raw('/v1/playback/resolve/av_tok1', undefined, '', undefined), err => err instanceof ServiceError && err.authorizationScope === 'line');

  statusOverride = () => ({status: 401, headers: {}, bodyBase64: b64json({error: {code: 'invalid_signature'}})});
  await assert.rejects(() => client.raw('/v1/runtime/bootstrap', undefined, '', undefined), err => err instanceof ServiceError && err.authorizationScope === 'account');
});

test('KanjuClient records health on 5xx, persists converged preferredOrigin, and skips failing ticket in auto mode', async () => {
  const storage = memStorage();
  const site = {
    id: 'kanju',
    name: '看剧AI',
    origin: 'https://bad.kanju.example',
    protocol: {signingKey: 'kjkey', apiOrigins: ['https://good.kanju.example']}
  };
  let ticketCalls = 0;
  const client = new KanjuClient(site, async req => {
    const u = new URL(req.url);
    if (u.origin === 'https://bad.kanju.example') return {status: 503, bodyBase64: ''};
    if (u.pathname === '/v1/runtime/bootstrap') {
      return {status: 200, bodyBase64: b64json({catalog_ui: {catalogs: [{kind: 'movie', rows: []}], channels: []}})};
    }
    if (u.pathname === '/v1/catalog/av_k1/detail') {
      return {status: 200, bodyBase64: b64json({id: 'av_k1', title: '看剧测试', content_kind: 'movie'})};
    }
    if (u.pathname.includes('/episodes')) {
      return {
        status: 200,
        bodyBase64: b64json({variant_id: 'av_k1', episodes: [{id: 'av_ep1', token: 'av_tk1', display_name: '正片'}], episode_pagination: {offset: 0, has_more: false, total_count: 1}})
      };
    }
    if (u.pathname.startsWith('/v1/playback/resolve/')) {
      return {
        status: 200,
        bodyBase64: b64json({
          current_episode: {id: 'av_ep1'},
          line_options: [
            {id: 't1', provider_id: 'p1', label: '线路1', url_kind: 'resolve_ticket', url: 'resolve://bad-ticket', preference_weight: 10},
            {id: 't2', provider_id: 'p2', label: '线路2', url_kind: 'resolve_ticket', url: 'resolve://good-ticket', preference_weight: 5}
          ]
        })
      };
    }
    if (u.pathname === '/v1/playback/resolve-line') {
      ticketCalls++;
      const body = JSON.parse(req.body);
      if (body.ticket === 'bad-ticket') return {status: 403, bodyBase64: b64json({error: {message: '此线路不可用'}})};
      return {status: 200, bodyBase64: b64json({line: {url: 'https://cdn.kanju.example/ok.m3u8'}})};
    }
    throw Error('unexpected ' + u.href);
  }, storage);

  await client.bootstrap();
  assert.ok(client.health.some(h => h.url === 'https://bad.kanju.example' && !h.ok), '5xx failover must record negative health');
  assert.equal(storage.getItem(client.key + 'preferredOrigin'), 'https://good.kanju.example', 'healthy failover origin must persist');

  await client.detail('av_k1');
  const res = await client.play({vodId: 'av_k1', siteId: 'auto', episodeId: 'av_ep1'});
  assert.equal(ticketCalls, 2);
  assert.equal(res.playUrls[0].url, 'https://cdn.kanju.example/ok.m3u8');
});

test('playback.mjs marks MediaError as line-scoped, skips line ServiceError, and stops on 429 cooldown', async () => {
  const err = new MediaError('bad media');
  assert.equal(err.authorizationScope, 'line');

  const client = {
    site: {origin: 'https://vod.example'},
    cooldownUntil: 0,
    rateLimitRemainingMs() { return Math.max(0, this.cooldownUntil - Date.now()); },
    async play({siteId}) {
      if (siteId === 's1') throw new ServiceError('此线路无权限', 403, 'line');
      return {playUrls: [{url: 'https://cdn.example/ok.m3u8', name: '好线'}]};
    },
    async transport() {
      return {status: 200, url: 'https://cdn.example/ok.m3u8', headers: {'Content-Type': 'application/vnd.apple.mpegurl'}, bodyBase64: b64json({})};
    }
  };
  client.transport = async req => ({
    status: 200,
    url: req.url,
    headers: {'Content-Type': 'application/vnd.apple.mpegurl'},
    bodyBase64: Buffer.from('#EXTM3U\n#EXTINF:5,\nseg.ts\n#EXT-X-ENDLIST\n').toString('base64')
  });

  const detail = {
    id: 'v1',
    channelId: 2,
    playSources: [
      {siteId: 's1', name: '坏线', list: [{id: 'e1', title: '第1集'}]},
      {siteId: 's2', name: '好线', list: [{id: 'e1', title: '第1集'}]}
    ]
  };
  const resolved = await resolvePlayableEpisode(client, detail, 0, 0);
  assert.equal(resolved.lineIndex, 1);
  assert.equal(resolved.switched, true);

  // Verify rateLimitRemainingMs stops resolveFirstCandidate from cascading to second line
  let calls = 0;
  const limitedClient = {
    site: {origin: 'https://vod.example'},
    cooldownUntil: 0,
    rateLimitRemainingMs() { return Math.max(0, this.cooldownUntil - Date.now()); },
    async play() {
      calls++;
      this.cooldownUntil = Date.now() + 10000;
      throw new ServiceError('此线路暂不可用', 403, 'line');
    }
  };
  await assert.rejects(() => resolveFirstCandidate(limitedClient, detail, 0, 0), e => e instanceof ServiceError && Number(e.code) === 403);
  assert.equal(calls, 1, 'must stop immediately once rateLimitRemainingMs() > 0 instead of trying line 2');
});

test('app.mjs, app.css, and Sources/main.m enforce unified switching, latency tiers, and UI polish contracts', () => {
  const app = read('Web/app.mjs');
  const css = read('Web/app.css');
  const main = read('Sources/main.m');

  assert.ok(app.includes('BACKEND_FALLBACK_ORDER') && app.includes('function recommendedFallbackSite('));
  assert.ok(app.includes('function switchSite(id)'), 'source switching must go through unified switchSite');
  assert.ok(app.includes("typeof client().rateLimitRemainingMs==='function'") && app.includes('nativePageSnapshot'), 'app must honor rate limits and expose recommendedSite snapshot');
  assert.ok(app.includes("act==='source'") && app.includes('switchSite(id)'));

  assert.ok(css.includes('--border:var(--line)'), 'Web CSS must alias --border to --line');
  assert.ok(css.includes('.sources button{flex:0 0 auto;min-width:68px;'), 'Web source pills must be compact and horizontally scrollable');

  assert.ok(main.includes('topHairline'), 'SYAppScreenController must keep a crisp top hairline');
  assert.ok(main.includes('makeCardPanel:'), 'Native screens must share makeCardPanel helper');
  assert.ok(main.includes('sizeWithAttributes:') && main.includes('siteHealth'), 'Native addChips must size dynamically and show site health dots');
  assert.ok(main.includes('selected:selectedCat'), 'Native browse page must highlight active category chip');
  assert.ok(main.includes('极速') && main.includes('良好') && main.includes('较慢'), 'Native settings must use real latency tier labels');
  assert.equal((main.match(/\[self beginGroupCardAtY:y\]/g) || []).length, 9);
  assert.equal((main.match(/y=\[self endGroupCard:/g) || []).length, 9);
});
