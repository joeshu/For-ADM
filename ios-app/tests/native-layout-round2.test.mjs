import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Round-2 native refinements: grouped settings cards, long-option UIMenus,
// loading skeleton, and a two-column iPad detail header. Source contracts
// again — the iOS build compiles exactly these lines.
const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('Sources/main.m');
const count = (s, sub) => s.split(sub).length - 1;

test('group-card containers exist with iOS-style continuous corners', () => {
  assert.ok(main.includes('- (UIView*)beginGroupCardAtY:(CGFloat)y {'), 'group cards must open through a shared helper');
  assert.ok(main.includes('- (CGFloat)endGroupCard:(UIView*)card atY:(CGFloat)y {'), 'group cards must close through a shared helper that returns the next y');
  assert.ok(main.includes('card.layer.cornerRadius=18'), 'cards must use the 18pt continuous radius');
  assert.ok(main.includes('card.layer.cornerCurve=kCACornerCurveContinuous'), 'cards must opt into continuous corner curves');
  assert.ok(main.includes('card.layer.borderWidth=.5'), 'cards must draw a hairline border');
  assert.ok(main.includes('card.backgroundColor=[self surface]'), 'cards must sit on the themed surface colour');
  assert.ok(main.includes('card.frame=CGRectMake(f.origin.x,f.origin.y,f.size.width,MAX(10,y-f.origin.y+8))'), 'closing a card must stretch it to swallow its rows');
  assert.ok(main.includes('return y+18;'), 'closed cards must leave an 18pt gap before the next group');
});

test('settings surfaces wrap every block in group cards', () => {
  const begins = count(main, '[self beginGroupCardAtY:y]');
  assert.ok(begins === 9, `expected 9 card groups across the me+settings pages, found ${begins}`);
  assert.ok(count(main, 'y=[self endGroupCard:') === 9, 'every opened card must be closed exactly once');
  assert.ok(count(main, 'UIView*themeCard=[self beginGroupCardAtY:y]') === 2, 'both the me and settings pages must group the theme block');
  assert.ok(count(main, 'UIView*playbackCard=[self beginGroupCardAtY:y]') === 1, 'the me page must group playback settings');
  assert.ok(count(main, 'UIView*maintCard=[self beginGroupCardAtY:y]') === 1, 'the me page must group maintenance actions');
  assert.ok(count(main, 'y=[self endGroupCard:sysCard atY:y];}') === 1, 'the settings page must close its system card at the end of the branch');
});

test('long option rows collapse into UIMenus instead of overflowing chips', () => {
  assert.ok(main.includes('- (CGFloat)addChipMenuAtY:(CGFloat)y items:(NSArray*)items action:(NSString*)action selectedKey:(NSString*)selectedKey label:(NSString*)labelText {'), 'a menu builder must exist');
  assert.ok(main.includes('showsMenuAsPrimaryAction=YES'), 'tapping the summary row must open the menu directly');
  assert.ok(main.includes('ua.state=on?UIMenuElementStateOn:UIMenuElementStateOff'), 'the current choice must be checkmarked with UIMenuElement state');
  assert.ok(main.includes('[ss.owner sendPageAction:action payload:@{@"id":key}]'), 'menu picks must reuse the existing page action pipeline');
  assert.ok(main.includes('items:lines action:@"play-source"'), 'play sources must go through the menu builder');
  assert.ok(main.includes('items:addresses action:@"play-line"'), 'backup addresses must go through the menu builder');
  assert.ok(main.includes('if(lines.count>4)'), 'menus must only kick in past the four-chip overflow threshold');
  assert.ok(main.includes('if(addresses.count>4)'), 'backup addresses keep the plain chip row when they are few');
  assert.ok(main.includes('mb.accessibilityLabel='), 'the collapsed menu row must describe itself for VoiceOver');
});

test('loading states render a pulsing skeleton for content pages', () => {
  assert.ok(main.includes('- (CGFloat)addSkeletonAtY:(CGFloat)y {'), 'a skeleton builder must exist');
  assert.ok(main.includes('- (CGFloat)addTransientStatusAtY:(CGFloat)y {'), 'loading/error rows must route through the shared transient status helper');
  assert.ok(main.includes('y+=[self addTransientStatusAtY:y];'), 'page builders must consume the transient status instead of hand-rolling buttons');
  assert.ok(!main.includes('action:[self.state[@"error"] length]?@"refresh":@"" data:@{} y:y height:42'), 'the raw loading button row must be gone');
  assert.ok(main.includes('pulse.repeatCount=INFINITY'), 'the skeleton must pulse forever');
  assert.ok(main.includes('pulse.autoreverses=YES'), 'the pulse must fade back down');
  assert.ok(main.includes('forKey:@"skeletonPulse"'), 'the animation must be addressable by key');
  assert.ok(main.includes('holder.accessibilityLabel=@"正在加载内容"'), 'the skeleton must announce itself to VoiceOver');
  assert.ok(main.includes('return [self addSkeletonAtY:y];'), 'empty content pages must upgrade the spinner into a skeleton');
});

test('iPad detail headers split into a poster column and an actions column', () => {
  assert.ok(main.includes('if([self layoutWidth]>=620){CGFloat posterW=MIN(340,[self layoutWidth]*0.48)'), 'wide layouts must open the two-column branch');
  assert.ok(main.includes('[self addFeaturePoster:m y:y x:16 width:posterW]'), 'the poster must take the left column');
  assert.ok(main.includes('ry+=[self addDetailErrorCardAtY:ry x:rx width:rw]'), 'the error card must stack in the right column');
  assert.ok(main.includes('ry+=[self addDetailPrimaryActionsAtY:ry x:rx width:rw]'), 'the play/favourite buttons must stack in the right column');
  assert.ok(main.includes('y=MAX(y+256,ry)+10;'), 'the wider column must decide the page continuation');
  assert.ok(main.includes('[self addHeading:m[@"title"]?:@"影片详情" y:y x:rx width:rw]'), 'the title must render inside the right column');
});

test('detail widgets accept explicit x/width while keeping round-1 entry points', () => {
  assert.ok(main.includes('- (UIView*)addFeaturePoster:(NSDictionary*)movie y:(CGFloat)y {return [self addFeaturePoster:movie y:y x:16 width:[self layoutWidth]-32];}'), 'the round-1 poster call must keep working via a wrapper');
  assert.ok(main.includes('- (CGFloat)addDetailErrorCardAtY:(CGFloat)y {return [self addDetailErrorCardAtY:y x:16 width:[self layoutWidth]-32];}'), 'the round-1 error-card call must keep working via a wrapper');
  assert.ok(main.includes('- (CGFloat)addDetailPrimaryActionsAtY:(CGFloat)y {return [self addDetailPrimaryActionsAtY:y x:16 width:[self layoutWidth]-32];}'), 'the round-1 CTA call must keep working via a wrapper');
  assert.ok(main.includes('- (void)addHeading:(NSString*)title y:(CGFloat)y x:(CGFloat)x width:(CGFloat)width {'), 'headings must accept an explicit column');
  assert.ok(main.includes('errorLabel.frame=CGRectMake(14,12,MAX(80,w-28),40)'), 'the error label must fill the card instead of clipping against a phantom chevron');
  assert.ok(main.includes('CGFloat ebW=(w-44)/3.0;'), 'error-card buttons must divide the actual card width');
  assert.ok(main.includes('CGFloat half=(w-8)/2.0;'), 'primary actions must split the passed width');
  assert.ok(main.includes('favBtn.frame=CGRectMake(x+8+half,y,half,46);'), 'the favourite button must follow the passed x offset');
});
