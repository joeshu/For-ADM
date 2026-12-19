import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Round-4 Dynamic Type support: fonts scale with the system text-size setting,
// capped where rows have fixed heights, and both screens rebuild on change.
const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('Sources/main.m');
const count = (s, sub) => s.split(sub).length - 1;

test('a single UIFontMetrics factory caps scaling for fixed-height rows', () => {
  assert.ok(main.includes('static UIFont* SYMetricsFont(CGFloat size, UIFontWeight weight, CGFloat maxScale) {'), 'one shared scaling helper must exist');
  assert.ok(main.includes('CGFloat cap=size*MAX(1.0,maxScale);'), 'the cap must never shrink below the designed point size');
  assert.ok(main.includes('return [[UIFontMetrics defaultMetrics] scaledFontForFont:base maximumPointSize:cap]?:base;'), 'scaling must go through UIFontMetrics with a maximum point size');
});

test('label and button factories use the dynamic font', () => {
  assert.ok(main.includes('l.font=SYMetricsFont(size,bold?UIFontWeightBold:UIFontWeightRegular,1.4);l.adjustsFontForContentSizeCategory=YES;'), 'app labels must scale up to 1.4x and opt into content-size updates');
  assert.ok(main.includes('l.font=SYMetricsFont(size,bold?UIFontWeightBold:UIFontWeightRegular,1.35);label.adjustsFontForContentSizeCategory=YES;'), 'live labels must scale with the same mechanism');
  assert.ok(main.includes('b.titleLabel.font=SYMetricsFont(14,UIFontWeightMedium,1.15);b.titleLabel.adjustsFontForContentSizeCategory=YES;'), 'app buttons must scale but stay inside their 44pt rows');
  assert.ok(main.includes('button.titleLabel.font=SYMetricsFont(13,UIFontWeightMedium,1.15);button.titleLabel.adjustsFontForContentSizeCategory=YES;'), 'live buttons must scale with the same cap');
  assert.ok(main.includes('t.font=SYMetricsFont(13,UIFontWeightSemibold,1.3);'), 'toasts must scale');
  assert.ok(main.includes('b.titleLabel.font=SYMetricsFont(13,UIFontWeightSemibold,1.2);'), 'the inline “更多 ›” link must scale');
  assert.ok(main.includes('self.urlField.font=SYMetricsFont(13,UIFontWeightRegular,1.25);'), 'the live URL field must scale');
  assert.ok(main.includes('self.searchField.font=SYMetricsFont(14,UIFontWeightRegular,1.25);'), 'the live search field must scale');
  assert.ok(!main.includes('l.font=bold?[UIFont boldSystemFontOfSize'), 'no app label may keep the fixed font path');
  assert.ok(!main.includes('label.font=bold?[UIFont boldSystemFontOfSize'), 'no live label may keep the fixed font path');
  assert.ok(!main.includes('b.titleLabel.font=[UIFont systemFontOfSize:14'), 'no app button may keep the fixed font path');
});

test('both screens rebuild when the system text size changes', () => {
  assert.ok(count(main, 'name:UIContentSizeCategoryDidChangeNotification') === 2, 'app and live screens must both observe the category notification');
  assert.ok(count(main, '- (void)contentSizeCategoryChanged:(NSNotification*)note {') === 2, 'each screen needs its own handler');
  assert.ok(main.includes('NSDictionary*state=self.state;self.state=nil;[self applyState:state];'), 'the app must drop cached state so the full page rebuilds instead of taking a fast path');
  assert.ok(main.includes('[self applyState:self.state];'), 'the live screen rebuilds its measured rows in place');
  assert.ok(!main.includes('self.renderedPageKey=nil;[self applyState'), 'a font change must keep the scroll position, not jump to the top');
});
