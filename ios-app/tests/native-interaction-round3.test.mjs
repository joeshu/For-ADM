import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Round-3 native interaction refinements: long-press quick actions on poster
// cards and hardware-keyboard shortcuts on iPad. Source contracts again.
const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('Sources/main.m');
const count = (s, sub) => s.split(sub).length - 1;

test('shelf posters expose a long-press quick menu', () => {
  assert.ok(main.includes('<UIScrollViewDelegate,UIContextMenuInteractionDelegate>'), 'the screen controller must adopt the context-menu delegate protocol');
  assert.ok(main.includes('- (UIContextMenuConfiguration*)contextMenuInteraction:(UIContextMenuInteraction*)interaction configurationForMenuAtLocation:(CGPoint)location {'), 'the delegate callback must build the configuration');
  assert.ok(count(main, '[b addInteraction:[[UIContextMenuInteraction alloc]initWithDelegate:self]];') === 1, 'every shelf card must attach exactly one context-menu interaction');
  assert.ok(main.includes('return [UIContextMenuConfiguration configurationWithIdentifier:nil'), 'a configuration with a plain highlight preview must be returned');
  assert.ok(main.includes('UIAction*primary=[UIAction actionWithTitle:isCollection?@"打开专题":@"查看详情"'), 'route cards and movie cards must offer the right primary action');
  assert.ok(main.includes('return [UIMenu menuWithTitle:title children:@[primary,search,copy]];'), 'the menu must bundle the three quick actions');
});

test('quick menu reuses existing bridge actions instead of inventing new ones', () => {
  assert.ok(main.includes('[ss.owner sendPageAction:card.action payload:p];'), 'the primary item must replay the card tap through its own action+payload');
  assert.ok(main.includes('sendPageAction:@"cross-site-search" payload:@{@"id":title}'), 'cross-site search must reuse the existing action');
  assert.ok(main.includes('[UIPasteboard generalPasteboard].string=title;'), 'copying the title is native and needs no bridge');
  assert.ok(!main.includes('sendPageAction:@"favorite"'), 'the menu must not send a favorite action that only resolves home-page sections');
});

test('hardware keyboard shortcuts are scoped to context', () => {
  assert.ok(main.includes('- (NSArray<UIKeyCommand*>*)keyCommands {'), 'the screen controller must publish key commands');
  assert.ok(main.includes('if(![self.state isKindOfClass:NSDictionary.class])return @[];'), 'key commands must wait for the first state payload');
  assert.ok(main.includes('if(self.searchField.isFirstResponder||self.accountField.isFirstResponder||self.passwordField.isFirstResponder)return @[];'), 'typing fields must swallow shortcuts so keys stay literal input');
  assert.ok(main.includes('if([page isEqualToString:@"detail"]&&[self.state[@"playURLs"] count]>0){'), 'seek keys must only exist where a player is running');
  assert.ok(main.includes('keyCommandWithInput:UIKeyInputLeftArrow'), 'left arrow seeks back');
  assert.ok(main.includes('keyCommandWithInput:UIKeyInputRightArrow'), 'right arrow seeks forward');
  assert.ok(main.includes('keyCommandWithInput:@"r" modifierFlags:UIKeyModifierCommand'), 'cmd-R refreshes');
  assert.ok(main.includes('keyCommandWithInput:UIKeyInputEscape'), 'escape goes back');
  assert.ok(main.includes('rewind.title=@"快退 15 秒"') && main.includes('forward.title=@"快进 15 秒"'), 'shortcuts must be discoverable in the iPad keyboard HUD');
});

test('keyboard actions mirror the existing touch controls', () => {
  assert.ok(main.includes('sendPageAction:@"player-seek" payload:@{@"id":@"-15"}'), 'left arrow must match the -15s button payload');
  assert.ok(main.includes('sendPageAction:@"player-seek" payload:@{@"id":@"15"}'), 'right arrow must match the +15s button payload');
  assert.ok(main.includes('if([current isEqualToString:@"detail"])[self.owner sendPageAction:@"back" payload:@{}];'), 'escape must reuse the back action');
  assert.ok(main.includes('else if([current isEqualToString:@"collection"])[self.owner sendPageAction:@"collection-back" payload:@{}];'), 'escape must pop collection pages');
  assert.ok(main.includes('else if([current isEqualToString:@"diagnostics"])[self.owner sendPageAction:@"page" payload:@{@"id":@"me"}];'), 'escape must leave diagnostics for me');
  assert.ok(main.includes('NSDictionary*map=@{@"1":@"home",@"2":@"discover",@"3":@"browse",@"4":@"live",@"5":@"me"};'), 'cmd-1..5 must map to the five tabs');
  assert.ok(main.includes('sendPageAction:@"page" payload:@{@"id":target}'), 'tab shortcuts must reuse the page action');
});
