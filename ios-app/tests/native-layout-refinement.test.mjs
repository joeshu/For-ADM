import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Native UIKit layout/interaction refinements. These are source contracts:
// the native screen has no renderer in the Node test environment, so every
// behaviour is pinned to the exact code the iOS build compiles.
const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('Sources/main.m');

test('wide screens get a centred, width-capped reading column', () => {
  assert.ok(main.includes('- (CGFloat)layoutWidth {'), 'a shared layout width helper must exist');
  assert.ok(main.includes('return MIN(available>0?available:w,720.0);'), 'content must cap at 720pt so iPad grids do not stretch to the screen edge');
  assert.ok(main.includes('self.content.frame=CGRectMake(inset,cY,lw,MAX(0,contentBottom-cY));'), 'the page scroll view must be centred in the safe area');
  assert.ok(main.includes('self.playerHost.frame=CGRectMake(inset,pY,lw,pH);'), 'the detail player must share the content column');
  assert.ok(main.includes('CGFloat w=[self layoutWidth];'), 'page builders must use the capped width');
  assert.ok(!main.includes('self.titleLabel.frame=CGRectMake(20,5,w-40,35);'), 'the old full-width title frame that ran under the top-bar buttons must be gone');
});

test('top bar owns its chrome instead of being overwritten by layout passes', () => {
  assert.ok(main.includes('- (void)layoutTopBarChrome {'), 'top-bar chrome layout must be centralised');
  assert.ok(main.includes('BOOL hasBack=self.backButton.superview!=nil;'), 'the title must reserve space for the back button');
  assert.ok(main.includes('self.titleLabel.frame=CGRectMake(inset+62,5,MAX(60,lw-124),35);'), 'back pages must centre the title in the remaining space');
  assert.ok(main.includes('self.titleLabel.frame=CGRectMake(inset+18,5,MAX(60,lw-122),35);'), 'root pages must reserve space for theme/refresh buttons');
  assert.ok(main.includes('[self layoutTopBarChrome];'), 'viewDidLayoutSubviews must call the shared chrome layout');
  assert.ok(main.includes('self.titleLabel.adjustsFontSizeToFitWidth=YES;'), 'long movie titles must shrink instead of clipping');
  assert.ok(main.includes('self.titleLabel.numberOfLines=1;'), 'the title must stay single-line for shrink-to-fit to work');
});

test('rotation, iPad split view and safe-area changes rebuild the page for the new width', () => {
  assert.ok(main.includes('self.widthRebuildPending=YES;'), 'the rebuild must be guarded against re-entry');
  assert.ok(main.includes('self.state=nil;[self applyState:state];') && main.includes('CGFloat current=[self layoutWidth];'), 'a width change must force a full re-layout, not the fast-path label updates');
  assert.ok(main.includes('@property(nonatomic) CGFloat renderedLayoutWidth;'), 'the last rendered width must be tracked');
  assert.ok(main.includes('self.renderedLayoutWidth=[self layoutWidth];'), 'rendering must record the width that frames were built for');
  assert.ok(main.includes('self.renderedWidth=width;') && main.includes('[self applyState:self.state];'), 'the live screen must rebuild when its width changes');
  assert.ok(main.includes('self.view.safeAreaInsets.left'), 'landscape notch insets must narrow the content column');
  assert.ok(main.includes('CGFloat playerHeight=MIN(width*9.0/16.0,MAX(120,self.view.bounds.size.height*.55));'), 'the live player must not grow taller than the available viewport');
});

test('shelf and episode grids grow their column count on wide layouts only', () => {
  assert.ok(main.includes('NSUInteger requested=[self.state[@"columns"]'), 'the saved column preference must still be read');
  assert.ok(main.includes('NSUInteger fit=(NSUInteger)((MAX(0,w-32)+10)/(104+10));'), 'shelf columns must fit a 104pt minimum card');
  assert.ok(main.includes('return MIN(6,MAX(requested,fit));'), 'wide screens must add columns without dropping a larger user preference');
  assert.ok(main.includes('- (NSUInteger)episodeColumnCount {'), 'episode grids must have their own column count');
  assert.ok(main.includes('return MAX(4,MIN(8,fit));'), 'phones keep 4 episode columns; iPad grows up to 8');
  assert.ok(main.includes('CGFloat epGap=6,epW=(w-32-epGap*(epCols-1))/epCols;'), 'episode buttons must tile the capped width evenly');
  assert.ok(main.includes('y+=((end-start+epCols-1)/epCols)*46+8;'), 'episode section height must follow the actual row count');
});

test('pull to refresh is available on every native page and survives rebuilds', () => {
  assert.ok(main.includes('self.refreshControl=[UIRefreshControl new];'), 'the content view must own a refresh control');
  assert.ok(main.includes('self.content.refreshControl=self.refreshControl;'), 'the refresh control must be attached through UIScrollView');
  assert.ok(main.includes('- (void)pullToRefresh:(UIRefreshControl*)sender {'), 'pull to refresh must have a handler');
  assert.ok(main.includes('[self.owner sendPageAction:@"refresh" payload:@{}];'), 'pulling must reuse the existing refresh action');
  assert.ok(main.includes('if(v!=self.refreshControl)[v removeFromSuperview];'), 'page rebuilds must not detach the refresh control');
  assert.ok(main.includes('[self.refreshControl endRefreshing];'), 'a completed state update must stop the spinner');
  assert.ok(main.includes('if(owner.refreshControl.isRefreshing)[owner.refreshControl endRefreshing];'), 'the spinner must time out when the source does not answer');
  assert.ok(main.includes('self.refreshControl.enabled=[@[@"home",@"browse",@"search",@"collection",@"discover",@"detail"] containsObject:page];'), 'pull to refresh must only be enabled where refresh actually reloads the page');
});

test('interaction polish: haptics, edge-swipe back, tab re-tap and keyboard dismissal', () => {
  assert.ok(main.includes('UIImpactFeedbackGenerator'), 'buttons must provide tactile feedback');
  assert.ok(main.includes('[generator impactOccurred];'), 'the generator must fire on press');
  assert.ok(main.includes('CGRect hit=CGRectInset(self.bounds,-3,-3);'), 'small buttons must get a near-44pt hit target without changing their look');
  assert.ok(main.includes('UIScreenEdgePanGestureRecognizer'), 'detail pages must support the iOS edge-swipe back gesture');
  assert.ok(main.includes('if([sender translationInView:self.view].x<70)return;'), 'a short edge drag must not trigger navigation');
  assert.ok(main.includes('self.backSwipe.enabled=[page isEqualToString:@"detail"]'), 'edge-swipe back must only be active on pages with a back action');
  assert.ok(main.includes('UIScrollView*target=[current isEqualToString:@"live"]&&self.owner.liveScreen?self.owner.liveScreen.content:self.content;') && main.includes('[target setContentOffset:CGPointMake(0,0) animated:YES];'), 'tapping the current tab must scroll the page (or the live list) back to the top');
  assert.ok(main.includes('self.content.keyboardDismissMode=UIScrollViewKeyboardDismissModeOnDrag;'), 'dragging a page must dismiss the keyboard');
  assert.ok(main.includes('self.content.scrollsToTop=!live;'), 'only the visible page (or the live list) may own the status-bar tap');
  assert.ok(main.includes('row.contentSize=CGSizeMake(x,44);'), 'chip rows must not claim vertical scroll space and hijack page swipes');
  assert.ok(main.includes('self.searchField.autocorrectionType=UITextAutocorrectionTypeNo;'), 'search input must not autocorrect Chinese titles');
});

test('home carousel uses a native page control and SF Symbols top/bottom chrome', () => {
  assert.ok(main.includes('@property(nonatomic,strong) UIPageControl*heroPickerControl;'), 'the carousel indicator must be a UIPageControl');
  assert.ok(!main.includes('self.heroPickerButtons'), 'the hand-built dot buttons must be gone');
  assert.ok(main.includes('control.currentPageIndicatorTintColor=[self accent];'), 'the active page dot must use the accent colour');
  assert.ok(main.includes('[control addTarget:self action:@selector(heroPickerChanged:)'), 'tapping the page control must switch the recommendation');
  assert.ok(main.includes('systemImageNamed:n[0]'), 'tab icons must use SF Symbols');
  assert.ok(main.includes('@[@"house.fill"') || main.includes('@"house.fill",@"首页"'), 'the home tab must use house.fill');
  assert.ok(main.includes('systemImageNamed:@"chevron.left"'), 'the back button must use a chevron symbol');
  assert.ok(main.includes('systemImageNamed:@"arrow.clockwise"'), 'refresh must use the standard refresh symbol');
  assert.ok(main.includes('b.accessibilityLabel=n[1];'), 'tab buttons must expose their Chinese label to VoiceOver');
  assert.ok(main.includes('self.backButton.accessibilityLabel') || main.includes('b.accessibilityLabel=@"返回";'), 'icon-only back button must expose a VoiceOver label');
  assert.ok(main.includes('themeBtn.accessibilityLabel=@"切换深浅色主题";'), 'icon-only theme button must expose a VoiceOver label');
  assert.ok(main.includes('maxW=MIN(420,MAX(160,w-48));'), 'toasts must not stretch across the whole iPad width');
});

test('detail page puts the primary play action above the synopsis', () => {
  const poster = main.indexOf('[self addFeaturePoster:m y:y]');
  const cta = main.indexOf('[self addDetailPrimaryActionsAtY:y]');
  const actors = main.indexOf('NSArray*actorList=');
  const synopsis = main.indexOf('UILabel*l=[self label:[NSString stringWithFormat:@"%@%@",actorsText');
  assert.ok(poster >= 0 && cta > poster, 'the play/favourite row must follow the poster');
  assert.ok(actors > cta, 'the play action must be reachable before actor chips');
  assert.ok(synopsis > cta, 'the play action must be reachable before the synopsis');
  assert.ok(main.includes('- (CGFloat)addDetailPrimaryActionsAtY:(CGFloat)y {'), 'the primary action row must be a reusable builder');
  assert.ok(main.includes('@"▶  继续 · %@"'), 'the primary action must keep the one-tap resume title');
  assert.ok(main.includes('- (CGFloat)addDetailErrorCardAtY:(CGFloat)y {'), 'the playback error card must sit next to the play action');
  assert.ok(main.includes('y+=[self addDetailErrorCardAtY:y];y+=[self addDetailPrimaryActionsAtY:y];'), 'both must be inserted above the synopsis in that order');
});
