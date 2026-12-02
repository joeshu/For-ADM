import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('Sources/main.m');
const app = read('Web/app.mjs');
const css = read('Web/app.css');
const transport = read('Web/transport.mjs');

test('native toast bridge connects JS toast() to SYAppScreenController showToast:', () => {
  assert.ok(transport.includes('toast(text){if(native()&&text)'), 'transport must expose native.toast()');
  assert.ok(app.includes('if(native.native()&&msg)native.toast(msg);'), 'JS toast() must forward to native');
  assert.ok(main.includes('if([type isEqualToString:@"toast"])'), 'SYController receive: must handle toast');
  assert.ok(main.includes('- (void)showToast:(NSString*)text {'), 'SYAppScreenController must implement showToast:');
});

test('tactile press feedback and gradient scrims polish native UI', () => {
  assert.ok(main.includes('static void SYApplyBottomGradient(UIView *view, CGFloat bottomAlpha)'), 'gradient scrim helper must exist');
  assert.ok(main.includes('SYApplyBottomGradient(shade,0.88)'), 'Hero card must use gradient scrim');
  assert.ok(main.includes('SYApplyBottomGradient(shade,0.90)'), 'Detail poster must use gradient scrim');
  assert.ok(main.includes('- (void)setHighlighted:(BOOL)highlighted {'), 'SYLiveActionButton must animate highlight');
  assert.ok(main.includes('UIViewAnimationOptionTransitionCrossDissolve'), 'poster load must cross-dissolve fade in');
  assert.ok(main.includes('kCACornerCurveContinuous'), 'cards must use continuous squircle corners');
});

test('cross-site 8-source aggregated search is wired across Web and native UI', () => {
  assert.ok(app.includes('async function runCrossSiteSearch(keyword)'), 'runCrossSiteSearch must exist');
  assert.ok(app.includes('Promise.allSettled(sites.map('), 'cross-site search must fan out concurrently');
  assert.ok(app.includes("if(action==='cross-site-search')"), 'NativePageAction must handle cross-site-search');
  assert.ok(app.includes('crossSiteGroups:crossGroups'), 'nativePageSnapshot must carry crossSiteGroups');
  assert.ok(main.includes('action:@"cross-site-search"'), 'native UI must trigger cross-site-search');
  assert.ok(main.includes('self.searchField.returnKeyType=UIReturnKeySearch;'), 'native search field must support Return key submit');
});

test('watched episodes, 1-tap resume, detail 3-action error card, and library export work', () => {
  assert.ok(app.includes('function markEpisodeWatched('), 'watched episode persistence must exist');
  assert.ok(app.includes('watched:isEpisodeWatched(source,detailData.id,episode.id)'), 'snapshot episodes must carry watched flag');
  assert.ok(app.includes('resumeTitle'), 'detail snapshot must expose resumeTitle');
  assert.ok(main.includes('@"▶  继续 · %@"'), 'detail primary play button must show 1-tap resume title');
  assert.ok(main.includes('action:@"retry-play"') && main.includes('action:@"player-switch-line"') && main.includes('action:@"cross-site-search"'), 'detail error card must offer retry, switch line, and cross-site search');
  assert.ok(app.includes("if(action==='export-saved')"), 'NativePageAction must support export-saved');
  assert.ok(main.includes('action:@"export-saved"'), 'native library page must offer export backup');
  assert.ok(css.includes('.episode.is-watched'), 'Web CSS must style watched episodes');
});

test('seek timeout guard and memory warning poster request cleanup protect stability', () => {
  assert.ok(main.includes('if(owner&&owner.progressSeeking&&!owner.progressScrubbing)owner.progressSeeking=NO;'), 'progressSliderReleased must guard against stuck progressSeeking');
  assert.ok(main.includes('if(SYPosterRequests)[SYPosterRequests removeAllObjects];'), 'didReceiveMemoryWarning must clear stale SYPosterRequests');
});
