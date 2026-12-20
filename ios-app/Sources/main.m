#import "RuntimeSDK.h"
#import "HLSProxy.h"
#import "SYCicadaLivePlayer.h"
#import "SYMediaEngine.h"
#import "SYOfflineCache.h"
#import "SanyuanPlayback-Swift.h"
#import <zlib.h>
#import <CommonCrypto/CommonCryptor.h>
#import <objc/runtime.h>
#if defined(SY_SIMULATOR_SMOKE)
// Feed a bundled, real H.264 video through the same HLS proxy used by VOD.
// This protocol exists only in the separately compiled simulator executable.
@interface SYSmokeMediaProtocol:NSURLProtocol @end
@implementation SYSmokeMediaProtocol
+ (BOOL)canInitWithRequest:(NSURLRequest*)request{return [request.URL.host isEqualToString:@"smoke.invalid"];}
+ (NSURLRequest*)canonicalRequestForRequest:(NSURLRequest*)request{return request;}
- (void)startLoading {
  NSString*name=self.request.URL.lastPathComponent;
  NSSet*allowed=[NSSet setWithArray:@[@"video.m3u8",@"segment-00.ts",@"segment-01.ts",@"segment-02.ts"]];
  NSURL*url=[[NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"SmokeMedia"] URLByAppendingPathComponent:name];
  NSData*data=[allowed containsObject:name]?[NSData dataWithContentsOfURL:url]:nil;
  if(!data){[self.client URLProtocol:self didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:@{NSLocalizedDescriptionKey:@"Bundled simulator video fixture is missing"}]];return;}
  NSString*type=[name hasSuffix:@".m3u8"]?@"application/vnd.apple.mpegurl":@"video/mp2t";
  NSHTTPURLResponse*response=[[NSHTTPURLResponse alloc]initWithURL:self.request.URL statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:@{@"Content-Type":type,@"Content-Length":@(data.length).stringValue}];
  [self.client URLProtocol:self didReceiveResponse:response cacheStoragePolicy:NSURLCacheStorageNotAllowed];
  if(![self.request.HTTPMethod isEqualToString:@"HEAD"])[self.client URLProtocol:self didLoadData:data];
  [self.client URLProtocolDidFinishLoading:self];
}
- (void)stopLoading {}
@end
#endif
@class SYController;
static char SYPlaybackStatus;
static char SYPlaybackIntent;
static char SYVideoPresentationSize;
static char SYLiveRendererDisplayReady;
static char SYVODRendererDisplayReady;
static char SYPosterAssetKeys;
static NSMutableDictionary *SYPosterImageCache;
static NSMutableDictionary *SYPosterRequests;
static NSMutableArray *SYPosterImageOrder;
static NSOperationQueue *SYPosterLoadQueue;
// Keep ordinary JPEG/PNG decoding fast; encrypted poster mirrors use their configured AES-CBC asset key.
static UIImage *SYPosterImage(NSData*data,NSArray*assetKeys,NSUInteger preferredIndex){
 if(!data.length||data.length>12582912)return nil;
 UIImage*image=[UIImage imageWithData:data];if(image)return image;
 if(data.length<16||data.length%kCCBlockSizeAES128)return nil;
 NSArray*entries=[assetKeys isKindOfClass:NSArray.class]?assetKeys:@[];
 NSArray*ordered=[entries sortedArrayUsingComparator:^NSComparisonResult(NSDictionary*a,NSDictionary*b){BOOL aPreferred=[a[@"index"] unsignedIntegerValue]==preferredIndex,bPreferred=[b[@"index"] unsignedIntegerValue]==preferredIndex;if(aPreferred!=bPreferred)return aPreferred?NSOrderedAscending:NSOrderedDescending;return [a[@"index"] compare:b[@"index"]];}];
 for(NSDictionary*entry in ordered){
  NSString*keyText=[entry[@"key"] isKindOfClass:NSString.class]?entry[@"key"]:@"",*ivText=[entry[@"iv"] isKindOfClass:NSString.class]?entry[@"iv"]:@"";
  NSData*key=[keyText dataUsingEncoding:NSUTF8StringEncoding],*iv=[ivText dataUsingEncoding:NSUTF8StringEncoding];
  if(key.length!=kCCKeySizeAES256||iv.length!=kCCBlockSizeAES128)continue;
  NSMutableData*plain=[NSMutableData dataWithLength:data.length+kCCBlockSizeAES128];size_t moved=0;
  CCCryptorStatus status=CCCrypt(kCCDecrypt,kCCAlgorithmAES,kCCOptionPKCS7Padding,key.bytes,key.length,iv.bytes,data.bytes,data.length,plain.mutableBytes,plain.length,&moved);
  if(status!=kCCSuccess||!moved)continue;plain.length=moved;
  image=[UIImage imageWithData:plain];if(image)return image;
 }
 return nil;
}
static NSData *SYGunzipEPG(NSData*input){
 if(input.length<2)return input;
 const uint8_t*bytes=input.bytes;if(bytes[0]!=0x1f||bytes[1]!=0x8b)return input;
 z_stream stream={0};stream.next_in=(Bytef*)input.bytes;stream.avail_in=(uInt)input.length;
 if(inflateInit2(&stream,15+32)!=Z_OK)return nil;
 NSMutableData*output=[NSMutableData data];uint8_t buffer[65536];int result=Z_OK;NSUInteger maximum=48*1024*1024;
 while(result==Z_OK){stream.next_out=buffer;stream.avail_out=(uInt)sizeof(buffer);result=inflate(&stream,Z_NO_FLUSH);NSUInteger produced=sizeof(buffer)-stream.avail_out;if(produced){if(output.length+produced>maximum){inflateEnd(&stream);return nil;}[output appendBytes:buffer length:produced];}}
 inflateEnd(&stream);return result==Z_STREAM_END?output:nil;
}
static AVPlayerLayer *SYFindPlayerLayer(CALayer*root,AVPlayer*player){if([root isKindOfClass:AVPlayerLayer.class]&&((AVPlayerLayer*)root).player==player)return (AVPlayerLayer*)root;for(CALayer*child in root.sublayers){AVPlayerLayer*found=SYFindPlayerLayer(child,player);if(found)return found;}return nil;}
@interface SYPlayerViewController:AVPlayerViewController<AVPlayerViewControllerDelegate>
@property(nonatomic,copy) void(^onClose)(void);
@property(nonatomic,copy) void(^onRestore)(void(^)(BOOL));
@property(nonatomic) BOOL pictureInPicture;
@property(nonatomic) BOOL playerVisible;
@property(nonatomic) BOOL fullScreen;
@end
@implementation SYPlayerViewController
- (void)viewDidAppear:(BOOL)animated {[super viewDidAppear:animated];self.playerVisible=YES;}
- (void)viewDidDisappear:(BOOL)animated {[super viewDidDisappear:animated];self.playerVisible=NO;if(!self.parentViewController&&!self.pictureInPicture){[self.player pause];if(self.onClose)self.onClose();}}
- (void)playerViewController:(AVPlayerViewController*)controller willBeginFullScreenPresentationWithAnimationCoordinator:(id)coordinator {self.fullScreen=YES;}
- (void)playerViewController:(AVPlayerViewController*)controller willEndFullScreenPresentationWithAnimationCoordinator:(id)coordinator {self.fullScreen=NO;}
- (void)playerViewControllerWillStartPictureInPicture:(AVPlayerViewController*)controller {self.pictureInPicture=YES;}
- (void)playerViewController:(AVPlayerViewController*)controller failedToStartPictureInPictureWithError:(NSError*)error {self.pictureInPicture=NO;if(!self.playerVisible&&self.onRestore)self.onRestore(^(BOOL restored){if(!restored){[self.player pause];if(self.onClose)self.onClose();}});}
- (void)playerViewControllerDidStopPictureInPicture:(AVPlayerViewController*)controller {self.pictureInPicture=NO;if(!self.playerVisible&&!self.parentViewController){[self.player pause];if(self.onClose)self.onClose();}}
- (BOOL)playerViewControllerShouldAutomaticallyDismissAtPictureInPictureStart:(AVPlayerViewController*)controller {return NO;}
- (void)playerViewController:(AVPlayerViewController*)controller restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void(^)(BOOL))handler {if(self.onRestore)self.onRestore(handler);else handler(NO);}
@end
@interface SYBridge:NSObject<WKScriptMessageHandler>
@property(nonatomic,weak) SYController*owner;
@end
@interface SYLiveActionButton:UIButton
@property(nonatomic,copy) NSString*action;
@property(nonatomic,copy) NSString*value;
@property(nonatomic,copy) NSString*baseTitle;
@property(nonatomic,strong) NSDictionary*payload;
@end
static void SYApplyBottomGradient(UIView *view, CGFloat bottomAlpha) {
 if (!view) return;
 CAGradientLayer *g = [CAGradientLayer layer];
 g.frame = view.bounds;
 g.colors = @[
  (id)[UIColor colorWithRed:.03 green:.06 blue:.10 alpha:0.0].CGColor,
  (id)[UIColor colorWithRed:.03 green:.06 blue:.10 alpha:bottomAlpha * 0.55].CGColor,
  (id)[UIColor colorWithRed:.03 green:.06 blue:.10 alpha:bottomAlpha].CGColor
 ];
 g.locations = @[@0.0, @0.42, @1.0];
 g.startPoint = CGPointMake(0.5, 0.0);
 g.endPoint = CGPointMake(0.5, 1.0);
 view.backgroundColor = UIColor.clearColor;
 [view.layer insertSublayer:g atIndex:0];
}
// 动态字体：跟随系统“文字大小”缩放，同时给固定行高的原生控件留上限，避免撑破 44pt 行。
static UIFont* SYMetricsFont(CGFloat size, UIFontWeight weight, CGFloat maxScale) {
 UIFont*base=[UIFont systemFontOfSize:size weight:weight];
 CGFloat cap=size*MAX(1.0,maxScale);
 return [[UIFontMetrics defaultMetrics] scaledFontForFont:base maximumPointSize:cap]?:base;
}
@implementation SYLiveActionButton
- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent*)event {
 // 保持视觉尺寸不变，把 38pt 左右的控件补到接近 44pt 的触控高度。
 CGRect hit=CGRectInset(self.bounds,-3,-3);
 return CGRectContainsPoint(hit,point);
}
- (void)sendAction:(SEL)action to:(id)target forEvent:(UIEvent*)event {
 // 轻触反馈：所有原生按钮共享，减少页面里重复埋点。
 UIImpactFeedbackGenerator*generator=[[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight];
 [generator impactOccurred];
 [super sendAction:action to:target forEvent:event];
}
- (void)setHighlighted:(BOOL)highlighted {
 [super setHighlighted:highlighted];
 if (UIAccessibilityIsReduceMotionEnabled()) { self.alpha = highlighted ? 0.78 : 1.0; return; }
 [UIView animateWithDuration:0.12 delay:0 options:UIViewAnimationOptionBeginFromCurrentState|UIViewAnimationOptionAllowUserInteraction animations:^{
  self.transform = highlighted ? CGAffineTransformMakeScale(0.97, 0.97) : CGAffineTransformIdentity;
  self.alpha = highlighted ? 0.78 : 1.0;
 } completion:nil];
}
@end
@interface SYLiveScreenController:UIViewController
@property(nonatomic,weak) SYController*owner;
@property(nonatomic,strong) UIView*playerHost;
@property(nonatomic,strong) AVRoutePickerView*routePicker;
@property(nonatomic,strong) AVPlayerLayer*liveRendererLayer;
@property(nonatomic,strong) UIScrollView*content;
@property(nonatomic,strong) UITextField*urlField;
@property(nonatomic,strong) UITextField*searchField;
@property(nonatomic,strong) UITextField*accountField;
@property(nonatomic,strong) UITextField*passwordField;
@property(nonatomic,strong) UILabel*liveTitleLabel;
@property(nonatomic,strong) UILabel*liveStatusLabel;
@property(nonatomic,strong) UILabel*liveInfoLabel;
@property(nonatomic,strong) NSDictionary*state;
@property(nonatomic) BOOL integratedMode;
@property(nonatomic,copy) NSString*renderedContentKey;
@property(nonatomic) CGFloat renderedWidth;
@property(nonatomic) BOOL widthRebuildPending;
- (void)applyState:(NSDictionary*)state;
- (void)applyFastState:(NSDictionary*)state;
- (void)layoutEmbeddedPlayer;
@end
@interface SYAppScreenController:UIViewController<UIScrollViewDelegate,UIContextMenuInteractionDelegate>
@property(nonatomic,weak) SYController*owner;
@property(nonatomic,strong) NSDictionary*state;
@property(nonatomic,strong) UIScrollView*content;
@property(nonatomic,strong) UIView*playerHost;
@property(nonatomic,strong) SYDetailPlayerContainerView*detailPlayerContainer;
@property(nonatomic,strong) UIActivityIndicatorView*loadingSpinner;
@property(nonatomic,strong) UILabel*loadingLabel;
@property(nonatomic,strong) AVRoutePickerView*routePicker;
@property(nonatomic,strong) UILabel*detailDiagLabel;
@property(nonatomic,strong) NSMutableArray*detailEpisodeButtons;
@property(nonatomic,strong) NSMutableArray*detailRateButtons;
@property(nonatomic,strong) SYLiveActionButton*detailMuteButton;
@property(nonatomic,strong) SYLiveActionButton*detailSleepButton;
@property(nonatomic,strong) UISlider*progressSlider;
@property(nonatomic,strong) UILabel*progressCurrentLabel;
@property(nonatomic,strong) UILabel*progressDurationLabel;
@property(nonatomic) BOOL progressScrubbing;
@property(nonatomic) BOOL progressSeeking;
@property(nonatomic,strong) UIView*topBar;
@property(nonatomic,strong) UIView*topHairline;
@property(nonatomic,strong) UIView*bottomBar;
@property(nonatomic,strong) UILabel*titleLabel;
@property(nonatomic,strong) SYLiveActionButton*heroCard;
@property(nonatomic,strong) UIImageView*heroPoster;
@property(nonatomic,strong) UILabel*heroTitleLabel;
@property(nonatomic,strong) UILabel*heroSubtitleLabel;
@property(nonatomic,strong) UILabel*heroBadgeLabel;
@property(nonatomic,strong) UIPageControl*heroPickerControl;
@property(nonatomic,strong) UITextField*searchField;
@property(nonatomic,strong) UITextField*accountField;
@property(nonatomic,strong) UITextField*passwordField;
@property(nonatomic,copy) NSString*renderedPageKey;
@property(nonatomic,copy) NSString*detailPosterMovieID;
@property(nonatomic,strong) UILabel*toastLabel;
@property(nonatomic) NSUInteger toastGeneration;
@property(nonatomic,strong) SYLiveActionButton*backButton;
@property(nonatomic,strong) SYLiveActionButton*themeButton;
@property(nonatomic,strong) SYLiveActionButton*refreshButton;
@property(nonatomic,strong) UIRefreshControl*refreshControl;
@property(nonatomic,strong) UIScreenEdgePanGestureRecognizer*backSwipe;
@property(nonatomic) CGFloat renderedLayoutWidth;
@property(nonatomic) BOOL widthRebuildPending;
- (void)showToast:(NSString*)text;
- (void)searchFieldDidSubmit:(UITextField*)sender;
- (NSString*)renderKeyForState:(NSDictionary*)state;
- (void)applyState:(NSDictionary*)state;
- (void)layoutPlayerLoadingIndicator;
- (void)applyProgressTime:(NSTimeInterval)time duration:(NSTimeInterval)duration;
- (NSString*)formatDuration:(NSTimeInterval)seconds;
- (void)progressSliderChanged:(UISlider*)sender;
- (void)progressSliderReleased:(UISlider*)sender;
- (BOOL)applyHeroCarouselState:(NSDictionary*)state;
- (BOOL)applyDetailFastState:(NSDictionary*)state;
- (void)loadPosters:(NSArray*)addresses into:(UIImageView*)imageView;
- (void)applyDetailPoster:(NSDictionary*)movie;
- (void)setPosterAssetKeys:(UIImageView*)imageView forMovie:(NSDictionary*)movie;
- (void)loadVisiblePostersInShelf:(UIScrollView*)shelf;
- (CGFloat)addShelf:(NSArray*)items title:(NSString*)title y:(CGFloat)y;
- (SYLiveActionButton*)shelfCardForMovie:(NSDictionary*)movie frame:(CGRect)frame cardWidth:(CGFloat)cardWidth posterHeight:(CGFloat)posterHeight;
- (NSUInteger)shelfColumnCount;
- (NSUInteger)episodeColumnCount;
- (CGFloat)layoutWidth;
- (CGFloat)layoutInset;
- (CGFloat)tabBarWidth;
- (void)layoutTopBarChrome;
- (void)pullToRefresh:(UIRefreshControl*)sender;
- (void)handleBackSwipe:(UIScreenEdgePanGestureRecognizer*)sender;
- (void)heroPickerChanged:(UIPageControl*)sender;
- (CGFloat)addDetailErrorCardAtY:(CGFloat)y;
- (CGFloat)addDetailPrimaryActionsAtY:(CGFloat)y;
@end
@interface SYController:UIViewController<WKNavigationDelegate,SYCicadaLivePlayerDelegate,SYPlaybackRuntimeBridgeDelegate>
@property(nonatomic,strong) WKWebView*web;
@property(nonatomic,strong) SYHLSProxy*hlsProxy;
@property(nonatomic,strong) SYBridge*bridge;
@property(nonatomic,strong) NSURLSession*session;
@property(nonatomic,strong) NSMutableDictionary*tasks;
@property(nonatomic,strong) SYPlayerViewController*nativePlayer;
@property(nonatomic,strong) SYLiveScreenController*liveScreen;
@property(nonatomic,strong) SYAppScreenController*appScreen;
@property(nonatomic,strong) NSDictionary*pageSnapshot;
@property(nonatomic,strong) NSDictionary*liveSnapshot;
@property(nonatomic,strong) AVRoutePickerView*airplayPicker;
@property(nonatomic,strong) AVPlayerItem*nativeItem;
@property(nonatomic,strong) AVPlayerItem*liveTrackInspectionItem;
@property(nonatomic,strong) AVPlayerItem*vodTrackInspectionItem;
@property(nonatomic,strong) AVPlayerLayer*vodRendererLayer;
@property(nonatomic) NSUInteger vodRendererAttachAttempts;
@property(nonatomic,strong) id timeObserver;
@property(nonatomic,strong) id endObserver;
@property(nonatomic,strong) id stalledObserver;
@property(nonatomic,strong) id failedObserver;
@property(nonatomic) BOOL vodStallWatchdogActive;
@property(nonatomic) double vodStallTime;
@property(nonatomic) NSInteger vodStallChecks;
@property(nonatomic) double lastVODProgressTime;
@property(nonatomic,copy) NSString*playContext;
@property(nonatomic,strong) SYPlaybackCommandGate*playbackGate;
@property(nonatomic,strong) SYPlaybackRuntimeBridge*playbackRuntime;
@property(nonatomic) uint64_t playbackAttemptID;
@property(nonatomic) uint64_t playbackEventSequence;
@property(nonatomic) uint64_t pendingSeekID;
@property(nonatomic) uint64_t pendingSliderSeekID;
@property(nonatomic,copy) NSString*preferredVideoGravity;
@property(nonatomic) BOOL detailStatusStyle;
@property(nonatomic) BOOL nativeVideoReady;
@property(nonatomic) BOOL liveRendererAttached;
@property(nonatomic) NSUInteger liveRendererAttachAttempts;
@property(nonatomic,strong,nullable) SYCicadaLivePlayer*cicadaLivePlayer;
@property(nonatomic) BOOL cicadaFallbackActive;
@property(nonatomic) BOOL cicadaFallbackAttempted;
@property(nonatomic,strong,nullable) NSDictionary*livePlaybackHeaders;
// 点播 Cicada 回退沿用 AVPlayer 正在读取的 asset URL，保住 HLS 清洗后的
// 时间轴；代理 URL 和对应资源表在回退期间保持不变。
@property(nonatomic,strong,nullable) NSDictionary*vodCicadaHeaders;
@property(nonatomic) BOOL cicadaVODFallbackAttempted;
// I1/I2/I3：后台暂停、音频打断、原生睡眠定时共用的状态。
@property(nonatomic,strong,nullable) NSTimer*sleepTimer;
@property(nonatomic) NSTimeInterval sleepTimerEndAt;
@property(nonatomic) BOOL cicadaPausedForBackground;
@property(nonatomic) BOOL cicadaPausedForInterruption;
@property(nonatomic) BOOL nativePausedForInterruption;
@property(nonatomic) BOOL suppressPlaybackIntentUpdates;
@property(nonatomic) double pendingStartAt;
@property(nonatomic) double lastSeekTargetTime;
@property(nonatomic) double lastSeekTimestamp;
@property(nonatomic) float currentVODRate;
#if defined(SY_SIMULATOR_SMOKE)
@property(nonatomic) NSInteger smokeAttempts;
@property(nonatomic) BOOL smokePlayerReady;
@property(nonatomic) BOOL smokePlaybackStarted;
@property(nonatomic) BOOL smokeProxyActive;
@property(nonatomic,strong) NSMutableDictionary*smokePlaybackDebug;
@property(nonatomic,strong) NSMutableDictionary*smokeNavigationDebug;
@property(nonatomic) NSInteger smokeLiveAttempts;
@property(nonatomic) BOOL smokeLiveStarted;
@property(nonatomic) NSUInteger smokeLiveSubviewsBeforeFast;
@property(nonatomic) BOOL smokeLiveFastStateApplied;
@property(nonatomic) BOOL smokeLiveCategoryLinked;
@property(nonatomic) BOOL smokeLiveScrollReset;
@property(nonatomic) BOOL smokeLiveVideoStarted;
#endif
- (void)receive:(WKScriptMessage*)message;
- (void)inspectLiveVideoTracksForItem:(AVPlayerItem*)item;
- (void)inspectVODVideoTracksForItem:(AVPlayerItem*)item context:(NSString*)context;
- (void)attachVODRendererForItem:(AVPlayerItem*)item;
- (void)attachLiveLayerRendererForItem:(AVPlayerItem*)item;
- (BOOL)tryCicadaFallbackForItem:(AVPlayerItem*)item;
- (BOOL)tryCicadaVODFallbackForItem:(AVPlayerItem*)item;
- (void)destroyCicadaPlayer;
- (void)seekNativePlayerToTime:(NSTimeInterval)seconds;
- (void)updateSleepTimerWithMode:(NSString*)mode endAt:(NSTimeInterval)endAt;
- (void)fireSleepTimer;
- (void)sendLiveActionScript:(NSString*)script;
- (void)sendPageAction:(NSString*)action payload:(NSDictionary*)payload;
@end
@implementation SYBridge
- (void)userContentController:(id)controller didReceiveScriptMessage:(WKScriptMessage*)message { [self.owner receive:message]; }
@end
@implementation SYLiveScreenController
- (BOOL)isDarkTheme {return [self.state[@"theme"] isEqualToString:@"black"]; }
- (UIColor*)liveInk {return [self isDarkTheme]?[UIColor colorWithRed:.93 green:.96 blue:.95 alpha:1]:[UIColor colorWithRed:.12 green:.14 blue:.19 alpha:1];}
- (UIColor*)liveMuted {return [self isDarkTheme]?[UIColor colorWithRed:.65 green:.72 blue:.70 alpha:1]:[UIColor colorWithRed:.45 green:.48 blue:.55 alpha:1];}
- (UIColor*)liveSurface {return [self isDarkTheme]?[UIColor colorWithRed:.075 green:.12 blue:.115 alpha:1]:UIColor.whiteColor;}
- (UIStatusBarStyle)preferredStatusBarStyle {return [self isDarkTheme]?1:0;}
- (UILabel*)label:(NSString*)text size:(CGFloat)size bold:(BOOL)bold {
  UILabel*label=[[UILabel alloc]initWithFrame:CGRectMake(16,0,340,30)];label.text=text;label.textColor=[self liveInk];label.font=SYMetricsFont(size,bold?UIFontWeightBold:UIFontWeightRegular,1.35);label.adjustsFontForContentSizeCategory=YES;return label;
}
- (SYLiveActionButton*)button:(NSString*)title action:(NSString*)action value:(NSString*)value frame:(CGRect)frame {
  SYLiveActionButton*button=[[SYLiveActionButton alloc]initWithFrame:frame];button.action=action;button.value=value?:@"";button.baseTitle=title;button.backgroundColor=[self liveSurface];button.layer.cornerRadius=12;button.layer.cornerCurve=kCACornerCurveContinuous;button.layer.borderWidth=.5;button.layer.borderColor=[UIColor colorWithRed:.55 green:.68 blue:.63 alpha:[self isDarkTheme]?.22:.09].CGColor;[button setTitle:title forState:UIControlStateNormal];[button setTitleColor:[self liveInk] forState:UIControlStateNormal];button.titleLabel.font=SYMetricsFont(13,UIFontWeightMedium,1.15);button.titleLabel.adjustsFontForContentSizeCategory=YES;button.titleLabel.lineBreakMode=NSLineBreakByTruncatingTail;button.contentEdgeInsets=UIEdgeInsetsMake(0,10,0,10);[button addTarget:self action:@selector(actionPressed:) forControlEvents:UIControlEventTouchUpInside];return button;
}
- (void)styleLiveField:(UITextField*)field font:(UIFont*)font {
  field.font=font;field.textColor=[self liveInk];field.backgroundColor=[self liveSurface];field.borderStyle=UITextBorderStyleNone;
  field.layer.cornerRadius=12;field.layer.cornerCurve=kCACornerCurveContinuous;field.layer.borderWidth=0.6;
  field.layer.borderColor=[[self liveInk] colorWithAlphaComponent:[self isDarkTheme]?.18:.12].CGColor;
  field.autocorrectionType=UITextAutocorrectionTypeNo;field.autocapitalizationType=UITextAutocapitalizationTypeNone;field.spellCheckingType=UITextSpellCheckingTypeNo;
  field.leftView=[[UIView alloc]initWithFrame:CGRectMake(0,0,12,1)];field.leftViewMode=UITextFieldViewModeAlways;
  field.clearButtonMode=UITextFieldViewModeWhileEditing;
}
- (void)viewDidLoad {
 [super viewDidLoad];[[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(contentSizeCategoryChanged:) name:UIContentSizeCategoryDidChangeNotification object:nil];self.view.backgroundColor=[UIColor colorWithRed:.953 green:.957 blue:.973 alpha:1];
 UIButton*back=[UIButton buttonWithType:0];back.frame=CGRectMake(14,43,42,38);[back setTitle:@"‹" forState:UIControlStateNormal];[back setTitleColor:[UIColor colorWithRed:.15 green:.18 blue:.24 alpha:1] forState:UIControlStateNormal];back.titleLabel.font=[UIFont systemFontOfSize:32 weight:UIFontWeightRegular];[self.view addSubview:back];back.backgroundColor=UIColor.whiteColor;back.layer.cornerRadius=13;back.layer.cornerCurve=kCACornerCurveContinuous;back.layer.borderWidth=.5;back.layer.borderColor=[UIColor colorWithRed:.07 green:.09 blue:.13 alpha:.08].CGColor;[back addTarget:self action:@selector(goBack) forControlEvents:UIControlEventTouchUpInside];
 self.liveTitleLabel=[self label:@"直播" size:17 bold:YES];self.liveTitleLabel.frame=CGRectMake(66,45,250,32);self.liveTitleLabel.textAlignment=1;[self.view addSubview:self.liveTitleLabel];
 self.playerHost=[[UIView alloc]initWithFrame:CGRectMake(0,0,0,0)];self.playerHost.backgroundColor=UIColor.blackColor;self.playerHost.clipsToBounds=YES;self.playerHost.layer.cornerRadius=15;self.playerHost.layer.cornerCurve=kCACornerCurveContinuous;[self.view addSubview:self.playerHost];
 self.routePicker=[[AVRoutePickerView alloc]initWithFrame:CGRectMake(0,0,48,44)];self.routePicker.tintColor=UIColor.whiteColor;self.routePicker.activeTintColor=[UIColor systemBlueColor];[self.playerHost addSubview:self.routePicker];
 self.content=[[UIScrollView alloc]initWithFrame:CGRectMake(0,0,0,0)];self.content.backgroundColor=self.view.backgroundColor;self.content.alwaysBounceVertical=YES;self.content.showsVerticalScrollIndicator=YES;self.content.keyboardDismissMode=UIScrollViewKeyboardDismissModeOnDrag;[self.view addSubview:self.content];
 [self applyState:self.state?:@{}];
}
- (void)viewDidLayoutSubviews {
 [super viewDidLayoutSubviews];CGFloat width=self.view.bounds.size.width;CGFloat top=self.integratedMode?0:MAX(76,self.view.safeAreaInsets.top+29);CGFloat headerTop=top-45;self.liveTitleLabel.hidden=self.integratedMode;self.liveTitleLabel.frame=CGRectMake(66,headerTop+2,width-132,34);for(UIView*view in self.view.subviews)if([view isKindOfClass:UIButton.class])view.hidden=self.integratedMode;CGFloat playerHeight=MIN(width*9.0/16.0,MAX(120,self.view.bounds.size.height*.55));
 self.playerHost.frame=CGRectMake(0,top,width,playerHeight);self.content.frame=CGRectMake(0,top+playerHeight,width,self.view.bounds.size.height-top-playerHeight);
 [self layoutEmbeddedPlayer];
 self.routePicker.frame=CGRectMake(width-58,8,48,44);[self.playerHost bringSubviewToFront:self.routePicker];
 if(self.state&&!self.widthRebuildPending&&(width>self.renderedWidth+0.5||width<self.renderedWidth-0.5)){self.widthRebuildPending=YES;dispatch_async(SYMainQueue(),^{self.widthRebuildPending=NO;CGFloat current=self.view.bounds.size.width;if(self.state&&(current>self.renderedWidth+0.5||current<self.renderedWidth-0.5))[self applyState:self.state];});}
}
- (void)layoutEmbeddedPlayer {
 SYController*owner=self.owner;SYPlayerViewController*player=owner.nativePlayer;
 if(!player||player.fullScreen||player.pictureInPicture||![owner.playContext hasPrefix:@"live:"])return;
 NSString*gravity=owner.preferredVideoGravity.length?owner.preferredVideoGravity:AVLayerVideoGravityResizeAspect;
 if(owner.cicadaFallbackActive&&owner.cicadaLivePlayer){UIView*cicadaView=owner.cicadaLivePlayer.playerView;if(cicadaView.superview!=self.playerHost){[cicadaView removeFromSuperview];[self.playerHost addSubview:cicadaView];}[owner.cicadaLivePlayer applyVideoGravity:gravity];cicadaView.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;cicadaView.hidden=NO;cicadaView.frame=self.playerHost.bounds;[self.playerHost bringSubviewToFront:cicadaView];[self.playerHost bringSubviewToFront:self.routePicker];return;}
 if(player.view.superview!=self.playerHost){[player.view removeFromSuperview];[self.playerHost addSubview:player.view];}
 player.showsPlaybackControls=NO;player.videoGravity=gravity;if(self.liveRendererLayer)self.liveRendererLayer.videoGravity=gravity;player.view.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;player.view.hidden=NO;player.view.alpha=1;player.view.frame=self.playerHost.bounds;
 [self.playerHost bringSubviewToFront:self.routePicker];
}
- (void)actionPressed:(SYLiveActionButton*)sender {
 if([sender.action isEqualToString:@"live-import"]){[self.urlField resignFirstResponder];[self sendAction:sender.action value:self.urlField.text?:@""];return;}
 if([sender.action isEqualToString:@"live-search"]){[self.searchField resignFirstResponder];[self sendAction:sender.action value:self.searchField.text?:@""];return;}
 [self sendAction:sender.action value:sender.value];
}
- (void)goBack {[self sendAction:@"live-back" value:@""];}
- (void)styleButton:(SYLiveActionButton*)button selected:(BOOL)selected {
 UIColor*blue=[self isDarkTheme]?[UIColor colorWithRed:.53 green:.88 blue:.80 alpha:1]:[UIColor colorWithRed:.157 green:.471 blue:.941 alpha:1];
 button.backgroundColor=selected?[blue colorWithAlphaComponent:[self isDarkTheme]?.16:.09]:[self liveSurface];
 button.layer.borderColor=(selected?[blue colorWithAlphaComponent:.42]:[UIColor colorWithRed:.55 green:.68 blue:.63 alpha:[self isDarkTheme]?.22:.09]).CGColor;
 button.layer.borderWidth=selected?1.0:0.5;
 [button setTitleColor:selected?blue:[self liveInk] forState:UIControlStateNormal];
}
- (void)sendAction:(NSString*)action value:(NSString*)value {
 SYController*owner=self.owner;if(!owner||!action)return;NSArray*args=@[action,value?:@""];NSData*data=[NSJSONSerialization dataWithJSONObject:args options:0 error:NULL];NSString*json=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];
 [owner sendLiveActionScript:[NSString stringWithFormat:@"window.NativeLiveAction&&window.NativeLiveAction.apply(null,%@)",json]];
}
- (SYLiveActionButton*)addAction:(NSString*)title action:(NSString*)action value:(NSString*)value y:(CGFloat)y width:(CGFloat)width {
 CGFloat available=[action isEqualToString:@"live-channel"]?width-58:width;SYLiveActionButton*button=[self button:title action:action value:value frame:CGRectMake(12,y,available,42)];
 if([@[@"live-channel",@"live-category",@"live-route",@"live-program"] containsObject:action]){button.contentHorizontalAlignment=UIControlContentHorizontalAlignmentLeft;button.contentEdgeInsets=UIEdgeInsetsMake(0,12,0,10);}
 [self.content addSubview:button];return button;
}

// 系统字号变化：直播页整体重建，行高按新字号重新测量；滚动位置由 applyState 保留。
- (void)contentSizeCategoryChanged:(NSNotification*)note {
 if(![self.state isKindOfClass:NSDictionary.class])return;
 [self applyState:self.state];
}
- (void)applyState:(NSDictionary*)state {
 CGPoint previousOffset=self.content.contentOffset;self.state=[state isKindOfClass:NSDictionary.class]?state:@{};NSString*panel=self.state[@"panel"]?:@"channels";NSString*channelKey=@"";if([panel isEqualToString:@"programs"]||[panel isEqualToString:@"routes"])channelKey=[self.state[@"channelIndex"] description]?:@"";NSString*contentKey=[NSString stringWithFormat:@"%@|%@|%@|%@|%@",panel,self.state[@"category"]?:@"",self.state[@"search"]?:@"",self.state[@"selectedDate"]?:@"",channelKey];BOOL resetOffset=self.renderedContentKey&&! [self.renderedContentKey isEqualToString:contentKey];self.renderedContentKey=contentKey;UIColor*background=[self isDarkTheme]?[UIColor colorWithRed:.035 green:.065 blue:.06 alpha:1]:[UIColor colorWithRed:.953 green:.957 blue:.973 alpha:1];self.view.backgroundColor=background;self.content.backgroundColor=background;self.liveTitleLabel.textColor=[self liveInk];self.routePicker.tintColor=[self liveInk];[self setNeedsStatusBarAppearanceUpdate];for(UIView*headerItem in self.view.subviews)if([headerItem isKindOfClass:UIButton.class]){UIButton*back=(UIButton*)headerItem;[back setTitleColor:[self liveInk] forState:UIControlStateNormal];back.backgroundColor=[self liveSurface];}
 for(UIView*view in self.content.subviews)[view removeFromSuperview];CGFloat width=self.view.bounds.size.width,inner=width-24,y=12;self.content.contentSize=CGSizeMake(width,0);
 UIColor*rose=[UIColor colorWithRed:.91 green:.30 blue:.41 alpha:1];
 UILabel*status=[self label:self.state[@"title"]?:@"直播" size:17 bold:YES];status.frame=CGRectMake(16,y,inner,27);self.liveStatusLabel=status;[self.content addSubview:status];y+=31;
 NSString*subtitle=[NSString stringWithFormat:@"%@ · %@",self.state[@"group"]?:@"请选择频道",self.state[@"status"]?:@""];
 UILabel*info=[self label:subtitle size:12 bold:NO];info.textColor=[self liveMuted];info.frame=CGRectMake(16,y,inner,23);self.liveInfoLabel=info;[self.content addSubview:info];y+=28;
 CGFloat third=(inner-12)/3.0;
 [self.content addSubview:[self button:@"⏮ 上一台" action:@"live-step" value:@"-1" frame:CGRectMake(12,y,third,38)]];
 [self.content addSubview:[self button:@"⏭ 下一台" action:@"live-step" value:@"1" frame:CGRectMake(18+third,y,third,38)]];
 [self.content addSubview:[self button:@"⛶ 画面比例" action:@"player-aspect" value:@"" frame:CGRectMake(24+third*2,y,third,38)]];y+=44;
 CGFloat half=(inner-8)/2.0;
 BOOL favCur=[self.state[@"favoriteCurrent"] boolValue];
 SYLiveActionButton*favorite=[self button:favCur?@"♥ 已收藏":@"♡ 收藏当前频道" action:@"live-favorite-current" value:@"" frame:CGRectMake(12,y,half,38)];
 if(favCur){[favorite setTitleColor:rose forState:UIControlStateNormal];favorite.layer.borderColor=[rose colorWithAlphaComponent:.42].CGColor;favorite.backgroundColor=[rose colorWithAlphaComponent:[self isDarkTheme]?.14:.08];}
 [self.content addSubview:favorite];
 [self.content addSubview:[self button:@"频道信息" action:@"live-channel-info" value:@"" frame:CGRectMake(20+half,y,half,38)]];y+=46;
 // Render active sheet right below the control bar inside a styled card so it stands out from the channel list.
 NSString*sheet=self.state[@"sheet"]?:@"";
 NSDictionary*selectedProgram=self.state[@"selectedProgram"];
 BOOL hasSheet=[sheet isEqualToString:@"channel"]||[sheet isEqualToString:@"guide"]||([sheet isEqualToString:@"program"]&&[selectedProgram isKindOfClass:NSDictionary.class])||([sheet isEqualToString:@"route"]&&[self.state[@"selectedRoute"] isKindOfClass:NSDictionary.class]);
 UIView*sheetCard=nil;CGFloat sheetStartY=y;
 if(hasSheet){sheetCard=[[UIView alloc]initWithFrame:CGRectMake(8,y,width-16,10)];sheetCard.backgroundColor=[self liveSurface];sheetCard.layer.cornerRadius=16;sheetCard.layer.cornerCurve=kCACornerCurveContinuous;sheetCard.layer.borderWidth=0.8;sheetCard.layer.borderColor=[[self liveInk] colorWithAlphaComponent:[self isDarkTheme]?.18:.10].CGColor;[self.content addSubview:sheetCard];y+=10;}
 if([sheet isEqualToString:@"channel"]){NSDictionary*detail=self.state[@"channelInfo"]?:@{};NSString*text=[NSString stringWithFormat:@"频道信息 · %@\nID %@ · 分组 %@\nEPG %@\n%@",detail[@"name"]?:@"",detail[@"tvgId"]?:@"",detail[@"group"]?:@"",detail[@"epgUrl"]?:@"",detail[@"url"]?:@""];UILabel*label=[self label:text size:12 bold:NO];label.frame=CGRectMake(16,y,inner-8,92);label.numberOfLines=5;[self.content addSubview:label];y+=96;[self addAction:@"关闭频道信息" action:@"live-sheet-dismiss" value:@"" y:y width:inner];y+=48;}
 else if([sheet isEqualToString:@"guide"]){[self addAction:[NSString stringWithFormat:@"节目单 %@ · 当前频道 %@",self.state[@"epgUrl"]?:@"未提供",self.state[@"title"]?:@"" ] action:@"live-sheet-dismiss" value:@"" y:y width:inner];y+=48;}
 else if([sheet isEqualToString:@"program"]&&[selectedProgram isKindOfClass:NSDictionary.class]){[self addAction:[NSString stringWithFormat:@"%@ · %@–%@",selectedProgram[@"title"]?:@"节目",selectedProgram[@"start"]?:@"",selectedProgram[@"stop"]?:@""] action:@"live-program-dismiss" value:@"" y:y width:inner];y+=48;}
 else if([sheet isEqualToString:@"route"]&&[self.state[@"selectedRoute"] isKindOfClass:NSDictionary.class]){NSDictionary*route=self.state[@"selectedRoute"];NSString*routeKind=[route[@"secure"] boolValue]?@"HTTPS":@"HTTP 未加密";[self addAction:[NSString stringWithFormat:@"切换到 %@ · %@ · %@",route[@"name"]?:@"线路",route[@"group"]?:@"",routeKind] action:@"live-route-system" value:@"" y:y width:inner];y+=48;[self addAction:@"在 VLC 播放" action:@"live-route-vlc" value:@"" y:y width:inner];y+=48;[self addAction:@"复制线路地址" action:@"live-route-copy" value:@"" y:y width:inner];y+=48;[self addAction:@"关闭线路菜单" action:@"live-sheet-dismiss" value:@"" y:y width:inner];y+=48;}
 if(sheetCard){sheetCard.frame=CGRectMake(8,sheetStartY,width-16,MAX(10,y-sheetStartY+6));y+=12;}
 self.urlField=[[UITextField alloc]initWithFrame:CGRectMake(12,y,inner-98,42)];self.urlField.text=self.state[@"url"]?:@"";self.urlField.placeholder=@"HTTP / HTTPS M3U 地址";self.urlField.font=SYMetricsFont(13,UIFontWeightRegular,1.25);[self styleLiveField:self.urlField font:SYMetricsFont(13,UIFontWeightRegular,1.25)];[self.content addSubview:self.urlField];
 NSString*importTitle=[self.state[@"loading"] boolValue]?@"导入中…":([self.state[@"channelCount"] integerValue]>0?@"手动更新":@"导入 M3U");SYLiveActionButton*import=[self button:importTitle action:@"live-import" value:@"" frame:CGRectMake(width-102,y,90,42)];[self styleButton:import selected:NO];[self.content addSubview:import];y+=46;
 UILabel*hint=[self label:@"导入后保存到本机；手动更新才重新下载。HTTP 未加密，建议优先使用 HTTPS。" size:11 bold:NO];hint.textColor=[self liveMuted];hint.frame=CGRectMake(16,y,inner,32);hint.numberOfLines=2;[self.content addSubview:hint];y+=36;
 NSArray*tabs=@[@[@"频道",@"channels"],@[@"分类",@"categories"],@[@"节目",@"programs"],@[@"线路",@"routes"]];CGFloat tabW=inner/4;for(NSUInteger i=0;i<tabs.count;i++){NSArray*tab=tabs[i];SYLiveActionButton*b=[self button:tab[0] action:@"live-panel" value:tab[1] frame:CGRectMake(12+i*tabW,y,tabW-4,38)];[self styleButton:b selected:[self.state[@"panel"] isEqualToString:tab[1]]];[self.content addSubview:b];}y+=48;
 panel=self.state[@"panel"]?:@"channels";NSArray*items=@[];NSString*action=@"";
 if([panel isEqualToString:@"categories"]){items=self.state[@"groups"]?:@[];action=@"live-category";}
 else if([panel isEqualToString:@"routes"]){items=self.state[@"routes"]?:@[];}
 else if([panel isEqualToString:@"programs"]){
  if(![self.state[@"hasEPG"] boolValue]){UILabel*empty=[self label:@"此播放列表没有提供节目单地址。" size:14 bold:NO];empty.textColor=[self liveMuted];empty.frame=CGRectMake(16,y,inner,34);[self.content addSubview:empty];y+=40;}
  else {
  NSArray*days=self.state[@"days"]?:@[];NSUInteger shown=days.count<6?days.count:6;CGFloat dayWidth=inner/(shown?shown:1);
  for(NSUInteger i=0;i<shown;i++){NSString*day=days[i];NSString*titleText=day.length>=10?[day substringFromIndex:5]:day;SYLiveActionButton*date=[self button:titleText action:@"live-date" value:day frame:CGRectMake(12+i*dayWidth,y,dayWidth-4,36)];if([day isEqualToString:self.state[@"selectedDate"]]){UIColor*selectedColor=[self isDarkTheme]?[UIColor colorWithRed:.53 green:.88 blue:.80 alpha:1]:[UIColor systemBlueColor];date.backgroundColor=selectedColor;[date setTitleColor:[UIColor whiteColor] forState:UIControlStateNormal];}[self.content addSubview:date];}y+=42;
  [self addAction:[self.state[@"epgLoading"] boolValue]?@"正在刷新节目单…":@"刷新节目单" action:@"live-epg-refresh" value:@"" y:y width:inner];y+=48;
  if([self.state[@"hasEPG"] boolValue]){[self addAction:@"节目单来源与匹配详情" action:@"live-epg-info" value:@"" y:y width:inner];y+=48;}
  items=self.state[@"programs"]?:@[];
  }
 } else {
  if([panel isEqualToString:@"channels"]&&[self.state[@"channelCount"] integerValue]>0){NSString*category=self.state[@"categoryName"]?:@"全部频道";NSString*count=[NSString stringWithFormat:@"%ld 个频道",(long)[self.state[@"filteredChannelCount"] integerValue]];UILabel*heading=[self label:[NSString stringWithFormat:@"%@ · %@",category,count] size:14 bold:YES];heading.frame=CGRectMake(16,y,inner,24);[self.content addSubview:heading];y+=30;}
  self.searchField=[[UITextField alloc]initWithFrame:CGRectMake(12,y,inner-88,40)];self.searchField.placeholder=@"搜索频道名称、分组";self.searchField.text=self.state[@"search"]?:@"";self.searchField.font=SYMetricsFont(14,UIFontWeightRegular,1.25);[self styleLiveField:self.searchField font:SYMetricsFont(14,UIFontWeightRegular,1.25)];[self.content addSubview:self.searchField];
  [self.content addSubview:[self button:@"搜索" action:@"live-search" value:@"" frame:CGRectMake(width-94,y,82,40)]];y+=48;items=self.state[@"channels"]?:@[];
 }
 if(items.count==0&&![panel isEqualToString:@"programs"]){NSString*emptyText=[panel isEqualToString:@"categories"]?@"暂无频道分类。导入 M3U 播放列表后即可浏览。":([panel isEqualToString:@"routes"]?@"当前频道没有其他可用备用线路。":([self.state[@"loading"] boolValue]?@"正在加载频道…":@"尚无频道，请先导入 M3U 播放列表。"));UILabel*empty=[self label:emptyText size:14 bold:NO];empty.textColor=[self liveMuted];empty.frame=CGRectMake(16,y,inner,48);empty.numberOfLines=2;[self.content addSubview:empty];y+=54;}
 for(id object in items){NSString*titleText=@"";NSString*itemAction=action;NSString*value=@"";
  if([object isKindOfClass:NSDictionary.class]){
   if([panel isEqualToString:@"channels"]){
    NSString*channelTitle=[NSString stringWithFormat:@"%@%@ · %@%@",[object[@"active"] boolValue]?@"▶  ":@"",object[@"name"]?:@"频道",object[@"group"]?:@"",[object[@"secure"] boolValue]?@"":@" · HTTP 未加密"];
    NSString*channelIndex=[object[@"index"] stringValue];SYLiveActionButton*channelButton=[self addAction:channelTitle action:@"live-channel" value:channelIndex y:y width:inner];[self styleButton:channelButton selected:[object[@"active"] boolValue]];
    BOOL isFav=[object[@"favorite"] boolValue];
    SYLiveActionButton*favRow=[self button:isFav?@"♥":@"♡" action:@"live-favorite" value:channelIndex frame:CGRectMake(width-62,y,50,42)];
    if(isFav)[favRow setTitleColor:rose forState:UIControlStateNormal];
    [self.content addSubview:favRow];y+=48;continue;
   }
   if([panel isEqualToString:@"categories"]){titleText=[NSString stringWithFormat:@"%@  ·  %@ 个频道",object[@"name"]?:@"分类",object[@"count"]?:@0];itemAction=@"live-category";value=object[@"value"]?:object[@"name"]?:@"";}
   else if([panel isEqualToString:@"routes"]){titleText=[NSString stringWithFormat:@"%@%@ · %@ · %@",[object[@"active"] boolValue]?@"✓ ":@"",object[@"name"]?:@"线路",object[@"group"]?:@"",[object[@"secure"] boolValue]?@"HTTPS":@"HTTP 未加密"];itemAction=@"live-route";value=[object[@"index"] stringValue];}
   else if([panel isEqualToString:@"programs"]){titleText=[NSString stringWithFormat:@"%@  %@",object[@"start"]?:@"",object[@"title"]?:@"节目"];itemAction=@"live-program";value=[object[@"index"] stringValue];}
   else {titleText=[NSString stringWithFormat:@"%@%@ · %@%@",[object[@"active"] boolValue]?@"▶  ":@"",object[@"name"]?:@"频道",object[@"group"]?:@"",[object[@"secure"] boolValue]?@"":@" · HTTP 未加密"];itemAction=@"live-channel";value=[object[@"index"] stringValue];}
  }else {titleText=[NSString stringWithFormat:@"%@  ·  %@ 个频道",object[@"name"]?:@"分类",object[@"count"]?:@0];value=object[@"value"]?:object[@"name"]?:@"";}
   if(itemAction.length){SYLiveActionButton*itemButton=[self addAction:titleText action:itemAction value:value y:y width:inner];if([itemAction isEqualToString:@"live-route"]||[itemAction isEqualToString:@"live-category"])[self styleButton:itemButton selected:[object[@"active"] boolValue]];}else {UILabel*label=[self label:titleText size:14 bold:NO];label.frame=CGRectMake(16,y+8,inner,26);[self.content addSubview:label];}
  y+=48;
 }
 if([panel isEqualToString:@"programs"]&&[selectedProgram isKindOfClass:NSDictionary.class]){UILabel*detail=[self label:[NSString stringWithFormat:@"%@ · %@–%@\n%@",selectedProgram[@"title"]?:@"",selectedProgram[@"start"]?:@"",selectedProgram[@"stop"]?:@"",selectedProgram[@"description"]?:selectedProgram[@"subtitle"]?:@""] size:14 bold:YES];detail.frame=CGRectMake(16,y+4,inner,80);detail.numberOfLines=3;[self.content addSubview:detail];y+=88;}
 if([self.state[@"hasMore"] boolValue]){[self addAction:@"加载更多频道" action:@"live-more" value:@"" y:y width:inner];y+=48;}
 CGFloat contentHeight=MAX(y+28,self.content.bounds.size.height+1);self.content.contentSize=CGSizeMake(width,contentHeight);self.renderedWidth=width;CGFloat maxOffset=MAX(0,contentHeight-self.content.bounds.size.height);CGFloat offsetY=resetOffset?0:MIN(previousOffset.y,maxOffset);[self.content setContentOffset:CGPointMake(0,offsetY) animated:NO];
}
- (void)applyFastState:(NSDictionary*)state {
 self.state=[state isKindOfClass:NSDictionary.class]?state:@{};
 NSString*title=self.state[@"title"]?:@"直播";NSString*group=self.state[@"group"]?:@"请选择频道";NSString*status=self.state[@"status"]?:@"";
 self.liveTitleLabel.text=title;self.liveStatusLabel.text=title;self.liveInfoLabel.text=[NSString stringWithFormat:@"%@ · %@",group,status];
 NSString*channelIndex=[self.state[@"channelIndex"] stringValue];
 for(UIView*view in self.content.subviews){if(![view isKindOfClass:SYLiveActionButton.class])continue;SYLiveActionButton*button=(SYLiveActionButton*)view;
  if([button.action isEqualToString:@"live-panel"]){[self styleButton:button selected:[button.value isEqualToString:self.state[@"panel"]]];continue;}
  if([button.action isEqualToString:@"live-favorite-current"]){[button setTitle:[self.state[@"favoriteCurrent"] boolValue]?@"♥ 已收藏":@"♡ 收藏当前频道" forState:UIControlStateNormal];continue;}
  if([button.action isEqualToString:@"live-channel"]){NSDictionary*channel=nil;for(NSDictionary*item in self.state[@"channels"])if([[item[@"index"] stringValue] isEqualToString:button.value]){channel=item;break;}if(!channel)continue;BOOL selected=[button.value isEqualToString:channelIndex];NSString*name=channel[@"name"]?:@"频道",*groupName=channel[@"group"]?:@"",*security=[channel[@"secure"] boolValue]?@"":@" · HTTP 未加密";NSString*rowTitle=[NSString stringWithFormat:@"%@%@ · %@%@",selected?@"▶  ":@"  ",name,groupName,security];button.baseTitle=rowTitle;[button setTitle:rowTitle forState:UIControlStateNormal];[self styleButton:button selected:selected];continue;}
  if([button.action isEqualToString:@"live-route"]){NSDictionary*route=nil;for(NSDictionary*item in self.state[@"routes"])if([[item[@"index"] stringValue] isEqualToString:button.value]){route=item;break;}if(!route)continue;BOOL selected=[route[@"active"] boolValue];NSString*rowTitle=[NSString stringWithFormat:@"%@%@ · %@ · %@",selected?@"✓  ":@"",route[@"name"]?:@"线路",route[@"group"]?:@"",[route[@"secure"] boolValue]?@"HTTPS":@"HTTP 未加密"];button.baseTitle=rowTitle;[button setTitle:rowTitle forState:UIControlStateNormal];[self styleButton:button selected:selected];continue;}
  if([button.action isEqualToString:@"live-date"])[self styleButton:button selected:[button.value isEqualToString:self.state[@"selectedDate"]]];
 }
}
@end
@implementation SYAppScreenController
- (BOOL)applyDetailFastState:(NSDictionary*)next {
 if(![self.state[@"page"] isEqualToString:@"detail"]||![next[@"page"] isEqualToString:@"detail"])return NO;
 NSDictionary*oldMovie=[self.state[@"movie"] isKindOfClass:NSDictionary.class]?self.state[@"movie"]:nil;
 NSDictionary*newMovie=[next[@"movie"] isKindOfClass:NSDictionary.class]?next[@"movie"]:nil;
 if(!oldMovie||!newMovie||![[oldMovie[@"id"] description] isEqualToString:[newMovie[@"id"] description]])return NO;
 if(([self.state[@"playURLs"] count]>0)!=([next[@"playURLs"] count]>0))return NO;
 if(([self.state[@"playError"] length]>0)!=([next[@"playError"] length]>0))return NO;
 if([self.state[@"loading"] boolValue]!=[next[@"loading"] boolValue])return NO;
 if(![self.state[@"line"] isEqual:next[@"line"]]||![self.state[@"episodePage"] isEqual:next[@"episodePage"]]||![self.state[@"episodeDesc"] isEqual:next[@"episodeDesc"]])return NO;
 if([self.state[@"summaryExpanded"] boolValue]!=[next[@"summaryExpanded"] boolValue]||[self.state[@"saved"] boolValue]!=[next[@"saved"] boolValue])return NO;
 if([self.state[@"playSources"] count]!=[next[@"playSources"] count]||[self.state[@"playURLs"] count]!=[next[@"playURLs"] count])return NO;
 self.state=next;
 [self.view setNeedsLayout];
 [self layoutPlayerLoadingIndicator];
 if(self.detailDiagLabel){
  NSString*diagLineText=[next[@"diagLine"] isKindOfClass:NSString.class]?next[@"diagLine"]:@"";
  self.detailDiagLabel.text=diagLineText;
 }
 double dur=[next[@"playDuration"] respondsToSelector:@selector(doubleValue)]?[next[@"playDuration"] doubleValue]:0;
 double cur=[next[@"playTime"] respondsToSelector:@selector(doubleValue)]?[next[@"playTime"] doubleValue]:0;
 [self applyProgressTime:cur duration:dur];
 if(self.detailMuteButton)[self.detailMuteButton setTitle:[next[@"playerMuted"] boolValue]?@"🔇 已静音":@"🔊 声音" forState:UIControlStateNormal];
 if(self.detailSleepButton){
  NSString*sleepMode=[next[@"sleepTimerMode"] isKindOfClass:NSString.class]?next[@"sleepTimerMode"]:@"off";
  NSString*sleepTitle=[sleepMode isEqualToString:@"episode"]?@"🌙 播完本集":[sleepMode isEqualToString:@"15"]?@"🌙 15分钟":[sleepMode isEqualToString:@"30"]?@"🌙 30分钟":[sleepMode isEqualToString:@"60"]?@"🌙 60分钟":@"🌙 定时";
  [self.detailSleepButton setTitle:sleepTitle forState:UIControlStateNormal];
  BOOL active=![sleepMode isEqualToString:@"off"];
  self.detailSleepButton.backgroundColor=active?[[self accent] colorWithAlphaComponent:.15]:[self surface];
  [self.detailSleepButton setTitleColor:active?[self accent]:[self ink] forState:UIControlStateNormal];
 }
 NSString*selectedRate=[next[@"playbackRate"] stringValue]?:@"1";
 for(SYLiveActionButton*rateBtn in self.detailRateButtons){
  BOOL active=[[rateBtn.payload[@"id"] description] isEqualToString:selectedRate];
  rateBtn.backgroundColor=active?[[self accent] colorWithAlphaComponent:.15]:[self surface];
  [rateBtn setTitleColor:active?[self accent]:[self ink] forState:UIControlStateNormal];
 }
 NSDictionary*selectedEp=[next[@"episode"] isKindOfClass:NSDictionary.class]?next[@"episode"]:nil;
 NSString*selIdx=[selectedEp[@"index"] description];
 for(SYLiveActionButton*epBtn in self.detailEpisodeButtons){
  BOOL active=selIdx.length&&[[epBtn.payload[@"id"] description] isEqualToString:selIdx];
  epBtn.backgroundColor=active?[[self accent] colorWithAlphaComponent:.16]:[self surface];
  [epBtn setTitleColor:active?[self accent]:[self ink] forState:UIControlStateNormal];
 }
 return YES;
}
- (NSString*)renderKeyForState:(NSDictionary*)state {
 NSString*page=state[@"page"]?:@"home",*key=[NSString stringWithFormat:@"%@:%@",page,state[@"site"]?:@""];
 if([page isEqualToString:@"me"])key=[key stringByAppendingFormat:@":%@",state[@"meTab"]?:@"favorites"];
 else if([page isEqualToString:@"saved"])key=[key stringByAppendingFormat:@":%@",state[@"savedTab"]?:@"favorites"];
 else if([page isEqualToString:@"browse"])key=[key stringByAppendingFormat:@":%@:%@",state[@"title"]?:@"",state[@"selectedFilters"]?:@{}];
 else if([page isEqualToString:@"search"])key=[key stringByAppendingFormat:@":%@",state[@"query"]?:@""];
 else if([page isEqualToString:@"discover"])key=[key stringByAppendingFormat:@":%@:%@:%@",state[@"discoverTab"]?:@0,state[@"discoverYear"]?:@0,state[@"discoverMonth"]?:@0];
 else if([page isEqualToString:@"collection"])key=[key stringByAppendingFormat:@":%@:%@",state[@"title"]?:@"",state[@"stackDepth"]?:@0];
 else if([page isEqualToString:@"detail"])key=[key stringByAppendingFormat:@":%@",state[@"movie"][@"id"]?:@""];
 return key;
}
- (BOOL)isAppDarkTheme {return [self.state[@"theme"] isEqualToString:@"black"]; }
- (UIColor*)ink {return [self isAppDarkTheme]?[UIColor colorWithRed:.95 green:.97 blue:.96 alpha:1]:[UIColor colorWithRed:.09 green:.12 blue:.18 alpha:1];}
- (UIColor*)muted {return [self isAppDarkTheme]?[UIColor colorWithRed:.65 green:.73 blue:.71 alpha:1]:[UIColor colorWithRed:.42 green:.46 blue:.54 alpha:1];}
- (UIColor*)accent {return [self isAppDarkTheme]?[UIColor colorWithRed:.45 green:.90 blue:.79 alpha:1]:[UIColor colorWithRed:.15 green:.45 blue:.94 alpha:1];}
- (UIColor*)surface {return [self isAppDarkTheme]?[UIColor colorWithRed:.07 green:.11 blue:.14 alpha:1]:UIColor.whiteColor;}
- (UILabel*)label:(NSString*)text size:(CGFloat)size bold:(BOOL)bold color:(UIColor*)color {UILabel*l=[UILabel new];l.text=text?:@"";l.textColor=color?:[self ink];l.font=SYMetricsFont(size,bold?UIFontWeightBold:UIFontWeightRegular,1.4);l.adjustsFontForContentSizeCategory=YES;l.numberOfLines=0;return l;}
- (SYLiveActionButton*)button:(NSString*)title action:(NSString*)action payload:(NSDictionary*)payload {SYLiveActionButton*b=[SYLiveActionButton buttonWithType:UIButtonTypeSystem];b.action=action;b.payload=payload?:@{};b.backgroundColor=[self surface];b.layer.cornerRadius=16;b.layer.cornerCurve=kCACornerCurveContinuous;b.layer.borderWidth=.5;b.layer.borderColor=[UIColor colorWithRed:.55 green:.68 blue:.63 alpha:[self isAppDarkTheme]?.22:.09].CGColor;b.contentEdgeInsets=UIEdgeInsetsMake(8,12,8,12);b.titleLabel.font=SYMetricsFont(14,UIFontWeightMedium,1.15);b.titleLabel.adjustsFontForContentSizeCategory=YES;b.titleLabel.lineBreakMode=NSLineBreakByTruncatingTail;[b setTitle:title forState:UIControlStateNormal];[b setTitleColor:[self ink] forState:UIControlStateNormal];[b addTarget:self action:@selector(actionPressed:) forControlEvents:UIControlEventTouchUpInside];return b;}
- (UIView*)makeCardPanel:(CGRect)frame {
 UIView*card=[[UIView alloc]initWithFrame:frame];
 card.backgroundColor=[self surface];
 card.layer.cornerRadius=16;card.layer.cornerCurve=kCACornerCurveContinuous;
 card.layer.borderWidth=0.6;card.layer.borderColor=[[self ink] colorWithAlphaComponent:[self isAppDarkTheme]?.12:.07].CGColor;
 return card;
}
- (void)styleInputField:(UITextField*)field placeholder:(NSString*)placeholder secure:(BOOL)secure {
 field.placeholder=placeholder;field.secureTextEntry=secure;
 field.autocorrectionType=UITextAutocorrectionTypeNo;field.autocapitalizationType=UITextAutocapitalizationTypeNone;field.spellCheckingType=UITextSpellCheckingTypeNo;
 field.backgroundColor=[self surface];field.textColor=[self ink];
 field.borderStyle=UITextBorderStyleNone;field.layer.cornerRadius=14;field.layer.cornerCurve=kCACornerCurveContinuous;
 field.layer.borderWidth=0.6;field.layer.borderColor=[[self ink] colorWithAlphaComponent:[self isAppDarkTheme]?.18:.12].CGColor;
 field.font=SYMetricsFont(14,UIFontWeightRegular,1.25);field.clearButtonMode=UITextFieldViewModeWhileEditing;
 field.leftView=[[UIView alloc]initWithFrame:CGRectMake(0,0,12,1)];field.leftViewMode=UITextFieldViewModeAlways;
}
- (void)actionPressed:(SYLiveActionButton*)sender {if([sender.action isEqualToString:@"page"]){NSString*target=[sender.payload[@"id"] description]?:@"";NSString*current=self.state[@"page"]?:@"";BOOL same=[target isEqualToString:current]||([target isEqualToString:@"me"]&&([current isEqualToString:@"saved"]||[current isEqualToString:@"settings"]||[current isEqualToString:@"diagnostics"]));if(same){UIScrollView*target=[current isEqualToString:@"live"]&&self.owner.liveScreen?self.owner.liveScreen.content:self.content;[target setContentOffset:CGPointMake(0,0) animated:YES];}}if([sender.action isEqualToString:@"search-submit"]){[self.searchField resignFirstResponder];[self.owner sendPageAction:sender.action payload:@{@"query":self.searchField.text?:@""}];return;}if([sender.action isEqualToString:@"cross-site-search"]){[self.searchField resignFirstResponder];NSString*q=[sender.payload[@"id"] isKindOfClass:NSString.class]&&[sender.payload[@"id"] length]?sender.payload[@"id"]:(self.searchField.text?:@"");[self.owner sendPageAction:sender.action payload:@{@"query":q}];return;}if([sender.action isEqualToString:@"login-submit"]){[self.accountField resignFirstResponder];[self.passwordField resignFirstResponder];[self.owner sendPageAction:sender.action payload:@{@"account":self.accountField.text?:@"",@"password":self.passwordField.text?:@""}];return;}[self.owner sendPageAction:sender.action payload:sender.payload?:@{}];}
- (void)searchFieldDidSubmit:(UITextField*)sender {[sender resignFirstResponder];[self.owner sendPageAction:@"search-submit" payload:@{@"query":sender.text?:@""}];}
- (void)showToast:(NSString*)text {
 if(![text isKindOfClass:NSString.class]||!text.length)return;
 if(!self.toastLabel){
  UILabel*t=[UILabel new];t.font=SYMetricsFont(13,UIFontWeightSemibold,1.3);t.adjustsFontForContentSizeCategory=YES;t.textColor=UIColor.whiteColor;t.textAlignment=NSTextAlignmentCenter;t.numberOfLines=2;t.backgroundColor=[UIColor colorWithRed:.08 green:.11 blue:.16 alpha:.92];t.layer.cornerRadius=18;t.layer.cornerCurve=kCACornerCurveContinuous;t.clipsToBounds=YES;t.alpha=0;t.userInteractionEnabled=NO;[self.view addSubview:t];self.toastLabel=t;
 }
 self.toastLabel.text=[NSString stringWithFormat:@"  %@  ",text];
 CGFloat w=self.view.bounds.size.width,h=self.view.bounds.size.height,maxW=MIN(420,MAX(160,w-48));
 CGSize fit=[self.toastLabel sizeThatFits:CGSizeMake(maxW-24,60)];
 CGFloat tw=MIN(maxW,MAX(120,ceil(fit.width)+24)),th=MAX(36,ceil(fit.height)+14);
 CGFloat bottomAnchor=self.bottomBar.hidden?(h-self.view.safeAreaInsets.bottom-24):(self.bottomBar.frame.origin.y-14);
 self.toastLabel.frame=CGRectMake((w-tw)/2,MAX(self.view.safeAreaInsets.top+64,bottomAnchor-th),tw,th);
 [self.view bringSubviewToFront:self.toastLabel];
 NSUInteger gen=++self.toastGeneration;
 [UIView animateWithDuration:0.18 animations:^{self.toastLabel.alpha=1.0;}];
 __weak typeof(self) weakSelf=self;
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(2.2*NSEC_PER_SEC)),SYMainQueue(),^{
  SYAppScreenController*owner=weakSelf;if(!owner||owner.toastGeneration!=gen)return;
  [UIView animateWithDuration:0.22 animations:^{owner.toastLabel.alpha=0.0;}];
 });
}
- (CGFloat)layoutWidth {
 CGFloat w=self.view.bounds.size.width,l=self.view.safeAreaInsets.left,r=self.view.safeAreaInsets.right;
 if(!(w>0))return 320;
 CGFloat available=w-l-r;
 return MIN(available>0?available:w,720.0);
}
- (CGFloat)layoutInset {
 CGFloat w=self.view.bounds.size.width,l=self.view.safeAreaInsets.left,r=self.view.safeAreaInsets.right,lw=[self layoutWidth];
 return l+MAX(0,(w-l-r-lw)/2);
}
- (CGFloat)tabBarWidth {
 CGFloat w=self.view.bounds.size.width,l=self.view.safeAreaInsets.left,r=self.view.safeAreaInsets.right;
 return MIN(MAX(0,w-l-r-28),560.0);
}
- (NSUInteger)episodeColumnCount {
 // 手机保持 4 栏；iPad / 横屏按 92pt 的最小可点宽度增加栏数，最多 8 栏。
 CGFloat w=[self layoutWidth];
 NSUInteger fit=(NSUInteger)((w-32+6)/(92+6));
 return MAX(4,MIN(8,fit));
}
- (void)layoutTopBarChrome {
 CGFloat w=self.view.bounds.size.width,top=self.view.safeAreaInsets.top,inset=[self layoutInset],lw=[self layoutWidth];
 self.topBar.frame=CGRectMake(0,top,w,54);
 if(self.topHairline){self.topHairline.frame=CGRectMake(0,53.5,w,0.5);self.topHairline.backgroundColor=[[self ink] colorWithAlphaComponent:[self isAppDarkTheme]?.10:.07];}
 BOOL hasBack=self.backButton.superview!=nil;
 if(hasBack){self.backButton.frame=CGRectMake(inset+12,4,44,42);self.titleLabel.frame=CGRectMake(inset+62,5,MAX(60,lw-124),35);}
 else{self.titleLabel.frame=CGRectMake(inset+18,5,MAX(60,lw-122),35);if(self.themeButton)self.themeButton.frame=CGRectMake(inset+lw-98,6,38,38);if(self.refreshButton)self.refreshButton.frame=CGRectMake(inset+lw-54,6,38,38);}
}
- (void)pullToRefresh:(UIRefreshControl*)sender {
 [self.owner sendPageAction:@"refresh" payload:@{}];
 __weak typeof(self) weakSelf=self;
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(6.0*NSEC_PER_SEC)),SYMainQueue(),^{
  SYAppScreenController*owner=weakSelf;
  if(owner.refreshControl.isRefreshing)[owner.refreshControl endRefreshing];
 });
}
- (void)handleBackSwipe:(UIScreenEdgePanGestureRecognizer*)sender {
 if(sender.state!=UIGestureRecognizerStateEnded)return;
 if([sender translationInView:self.view].x<70)return;
 NSString*page=self.state[@"page"]?:@"";
 if([page isEqualToString:@"detail"])[self.owner sendPageAction:@"back" payload:@{}];
 else if([page isEqualToString:@"collection"])[self.owner sendPageAction:@"collection-back" payload:@{}];
 else if([page isEqualToString:@"diagnostics"])[self.owner sendPageAction:@"page" payload:@{@"id":@"me"}];
}
- (void)heroPickerChanged:(UIPageControl*)sender {
 [self.owner sendPageAction:@"hero-pick" payload:@{@"id":@(sender.currentPage)}];
}
- (void)viewDidLoad {[super viewDidLoad];self.view.backgroundColor=[UIColor colorWithRed:.953 green:.961 blue:.980 alpha:1];[[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(contentSizeCategoryChanged:) name:UIContentSizeCategoryDidChangeNotification object:nil];self.topBar=[UIView new];self.topBar.backgroundColor=self.view.backgroundColor;[self.view addSubview:self.topBar];self.topHairline=[UIView new];self.topHairline.backgroundColor=[[self ink] colorWithAlphaComponent:.07];[self.topBar addSubview:self.topHairline];self.titleLabel=[self label:@"三源影视" size:20 bold:YES color:[self ink]];self.titleLabel.numberOfLines=1;self.titleLabel.accessibilityTraits|=UIAccessibilityTraitHeader;self.titleLabel.adjustsFontSizeToFitWidth=YES;self.titleLabel.minimumScaleFactor=.72;self.titleLabel.lineBreakMode=NSLineBreakByTruncatingTail;[self.topBar addSubview:self.titleLabel];self.content=[UIScrollView new];self.content.delegate=self;self.content.alwaysBounceVertical=YES;self.content.showsVerticalScrollIndicator=NO;self.content.keyboardDismissMode=UIScrollViewKeyboardDismissModeOnDrag;self.content.scrollsToTop=YES;self.content.backgroundColor=self.view.backgroundColor;[self.view addSubview:self.content];self.refreshControl=[UIRefreshControl new];self.refreshControl.tintColor=[self accent];[self.refreshControl addTarget:self action:@selector(pullToRefresh:) forControlEvents:UIControlEventValueChanged];self.content.refreshControl=self.refreshControl;self.detailPlayerContainer=[SYDetailPlayerContainerView new];self.detailPlayerContainer.backgroundColor=UIColor.blackColor;self.detailPlayerContainer.clipsToBounds=YES;self.detailPlayerContainer.layer.cornerRadius=14;self.detailPlayerContainer.layer.cornerCurve=kCACornerCurveContinuous;self.detailPlayerContainer.hidden=YES;self.detailPlayerContainer.progressSlider.hidden=YES;self.playerHost=self.detailPlayerContainer;self.owner.playbackRuntime.containerView=self.detailPlayerContainer;[self.view addSubview:self.playerHost];self.loadingSpinner=[[UIActivityIndicatorView alloc]initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleLarge];self.loadingSpinner.color=UIColor.whiteColor;self.loadingSpinner.hidden=YES;[self.playerHost addSubview:self.loadingSpinner];self.loadingLabel=[self label:@"正在加载播放器…" size:13 bold:NO color:UIColor.whiteColor];self.loadingLabel.textAlignment=NSTextAlignmentCenter;self.loadingLabel.hidden=YES;[self.playerHost addSubview:self.loadingLabel];self.routePicker=[[AVRoutePickerView alloc]initWithFrame:CGRectMake(0,0,44,40)];self.routePicker.tintColor=UIColor.whiteColor;self.routePicker.activeTintColor=[UIColor systemBlueColor];[self.playerHost addSubview:self.routePicker];self.bottomBar=[UIView new];self.bottomBar.backgroundColor=UIColor.whiteColor;self.bottomBar.layer.cornerRadius=32;self.bottomBar.layer.cornerCurve=kCACornerCurveContinuous;self.bottomBar.layer.borderWidth=.5;self.bottomBar.layer.shadowColor=[UIColor colorWithRed:.08 green:.14 blue:.24 alpha:1].CGColor;self.bottomBar.layer.shadowOpacity=.14;self.bottomBar.layer.shadowRadius=20;self.bottomBar.layer.shadowOffset=CGSizeMake(0,6);[self.view addSubview:self.bottomBar];self.backSwipe=[[UIScreenEdgePanGestureRecognizer alloc]initWithTarget:self action:@selector(handleBackSwipe:)];self.backSwipe.edges=UIRectEdgeLeft;self.backSwipe.enabled=NO;[self.view addGestureRecognizer:self.backSwipe];self.routePicker.accessibilityLabel=@"AirPlay 与投屏";}
- (void)viewDidLayoutSubviews {
 [super viewDidLayoutSubviews];
 CGFloat w=self.view.bounds.size.width,h=self.view.bounds.size.height,top=self.view.safeAreaInsets.top;
 CGFloat lw=[self layoutWidth],inset=[self layoutInset];
 [self layoutTopBarChrome];
 BOOL detail=[self.state[@"page"] isEqualToString:@"detail"],live=[self.state[@"page"] isEqualToString:@"live"];
 BOOL playing=[self.state[@"playURLs"] count]>0||[self.state[@"playLoading"] boolValue]||self.owner.nativePlayer!=nil||self.owner.cicadaLivePlayer!=nil;
 self.playerHost.hidden=!(detail&&playing);
 CGFloat pH=MIN(lw*9.0/16.0,h*.5),pY=top+54;
 if(!self.playerHost.hidden){
  self.playerHost.frame=CGRectMake(inset,pY,lw,pH);[self.detailPlayerContainer setNeedsLayout];[self.detailPlayerContainer layoutIfNeeded];
  if(self.owner.cicadaFallbackActive&&self.owner.cicadaLivePlayer){[self.detailPlayerContainer mountRenderView:self.owner.cicadaLivePlayer.playerView];}
  else if(self.owner.nativePlayer&&!self.owner.nativePlayer.fullScreen){[self.detailPlayerContainer mountRenderView:self.owner.nativePlayer.view];}
  self.routePicker.frame=CGRectMake(lw-52,8,44,40);[self.playerHost bringSubviewToFront:self.routePicker];
 }
 [self layoutPlayerLoadingIndicator];
 CGFloat navH=68,navY=h-self.view.safeAreaInsets.bottom-navH-8;
 self.bottomBar.hidden=detail||[self.state[@"page"] isEqualToString:@"collection"]||[self.state[@"page"] isEqualToString:@"diagnostics"];
 CGFloat tabW=[self tabBarWidth];self.bottomBar.frame=CGRectMake((w-tabW)/2,navY,tabW,navH);
 CGFloat cY=self.playerHost.hidden?top+54:pY+pH,contentBottom=h-self.view.safeAreaInsets.bottom;
 self.content.frame=CGRectMake(inset,cY,lw,MAX(0,contentBottom-cY));
 self.content.contentInset=UIEdgeInsetsMake(0,0,self.bottomBar.hidden?20:(navH+18),0);self.content.hidden=live;self.content.scrollsToTop=!live;if(self.owner.liveScreen)self.owner.liveScreen.content.scrollsToTop=live;
 if(live&&self.owner.liveScreen){UIView*liveView=self.owner.liveScreen.view;liveView.frame=CGRectMake(inset,top+54,lw,MAX(0,navY-top-54));[liveView setNeedsLayout];[liveView layoutIfNeeded];[self.view bringSubviewToFront:liveView];}
 [self.view bringSubviewToFront:self.topBar];[self.view bringSubviewToFront:self.playerHost];[self.view bringSubviewToFront:self.bottomBar];
 NSDictionary*movie=[self.state[@"movie"] isKindOfClass:NSDictionary.class]?self.state[@"movie"]:@{};
 if(detail)[self applyDetailPoster:movie];else self.detailPosterMovieID=nil;
 if(!self.content.hidden)for(UIView*view in self.content.subviews)if([view isKindOfClass:UIScrollView.class]&&view.tag==9301)[self loadVisiblePostersInShelf:(UIScrollView*)view];
 // 旋转、iPad 分屏与横竖屏切换：页面子视图是按当次宽度一次性算好的，宽度变化必须重排。
 if(self.state&&!self.widthRebuildPending&&(lw>self.renderedLayoutWidth+0.5||lw<self.renderedLayoutWidth-0.5)){self.widthRebuildPending=YES;dispatch_async(SYMainQueue(),^{self.widthRebuildPending=NO;CGFloat current=[self layoutWidth];if(self.state&&(current>self.renderedLayoutWidth+0.5||current<self.renderedLayoutWidth-0.5)){NSDictionary*state=self.state;self.state=nil;[self applyState:state];}});}
}
- (void)layoutPlayerLoadingIndicator {
 // A2/H5：原生播放器里的加载/缓冲指示。播放器画面是纯黑的 playerHost，
 // 首帧未出、软解重建时没有其它地方能看到状态；用快照里的 playLoading
 // 驱动一个转圈 + 一行状态文字，盖在播放器画面之上。
 if(!self.loadingSpinner||!self.loadingLabel)return;
 BOOL loading=([self.state[@"playLoading"] boolValue]||self.owner.playbackRuntime.isShowingLoading)&&!self.playerHost.hidden;
 self.loadingSpinner.hidden=!loading;self.loadingLabel.hidden=!loading;
 if(!loading){[self.loadingSpinner stopAnimating];return;}
 CGFloat pw=self.playerHost.bounds.size.width,ph=self.playerHost.bounds.size.height;
 self.loadingSpinner.frame=CGRectMake((pw-36)/2,(ph-64)/2,36,36);
 [self.loadingSpinner startAnimating];
 NSString*text=[self.state[@"playLoadingText"] isKindOfClass:NSString.class]?self.state[@"playLoadingText"]:@"";
 self.loadingLabel.text=text.length?text:@"正在加载播放器…";
 self.loadingLabel.frame=CGRectMake(16,(ph-64)/2+44,pw-32,20);
 [self.playerHost bringSubviewToFront:self.loadingSpinner];
 [self.playerHost bringSubviewToFront:self.loadingLabel];
}
- (NSString*)formatDuration:(NSTimeInterval)seconds {
 // E1：进度条两端的时间文字，m:ss；超过一小时用 h:mm:ss。
 if(!__builtin_isfinite(seconds)||seconds<0)seconds=0;
 NSInteger total=(NSInteger)llround(seconds);
 if(total>=3600)return [NSString stringWithFormat:@"%ld:%02ld:%02ld",(long)(total/3600),(long)((total/60)%60),(long)(total%60)];
 return [NSString stringWithFormat:@"%ld:%02ld",(long)(total/60),(long)(total%60)];
}
- (void)applyProgressTime:(NSTimeInterval)time duration:(NSTimeInterval)duration {
 // 轻量进度更新，只动滑块和两端时间，
 // 不走整页重建。拖动中不改滑块位置，避免和手指打架。
 if(!self.progressSlider||!self.progressCurrentLabel||!self.progressDurationLabel)return;
 if(duration>0)self.progressSlider.maximumValue=duration;
  if(!self.progressScrubbing&&!self.progressSeeking)self.progressSlider.value=MIN(MAX(0,time),self.progressSlider.maximumValue);
 self.progressCurrentLabel.text=[self formatDuration:time];
 self.progressDurationLabel.text=[self formatDuration:duration>0?duration:self.progressSlider.maximumValue];
}
- (void)progressSliderChanged:(UISlider*)sender {
 self.progressScrubbing=YES;
 self.progressCurrentLabel.text=[self formatDuration:sender.value];
}
- (void)progressSliderReleased:(UISlider*)sender {
  self.progressScrubbing=NO;self.progressSeeking=YES;
 [self.owner seekNativePlayerToTime:sender.value];
 __weak typeof(self) weakSelf=self;
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(3.0*NSEC_PER_SEC)),SYMainQueue(),^{
  SYAppScreenController*owner=weakSelf;if(owner&&owner.progressSeeking&&!owner.progressScrubbing)owner.progressSeeking=NO;
 });
}
- (UIButton*)addButton:(NSString*)title action:(NSString*)action data:(NSDictionary*)data y:(CGFloat)y height:(CGFloat)height {CGFloat w=[self layoutWidth];SYLiveActionButton*b=[self button:title action:action payload:data];b.frame=CGRectMake(16,y,w-32,height);[self.content addSubview:b];return b;}
- (void)addHeading:(NSString*)title y:(CGFloat)y {[self addHeading:title y:y x:18 width:[self layoutWidth]-36];}
- (void)addHeading:(NSString*)title y:(CGFloat)y x:(CGFloat)x width:(CGFloat)width {UILabel*l=[self label:title size:19 bold:YES color:[self ink]];l.numberOfLines=1;l.adjustsFontSizeToFitWidth=YES;l.minimumScaleFactor=.6;l.lineBreakMode=NSLineBreakByTruncatingTail;l.frame=CGRectMake(x,y,width,28);[self.content addSubview:l];}
- (UIView*)beginGroupCardAtY:(CGFloat)y {
 CGFloat w=[self layoutWidth];UIView*card=[[UIView alloc]initWithFrame:CGRectMake(8,y,w-16,10)];
 card.backgroundColor=[self surface];card.layer.cornerRadius=18;card.layer.cornerCurve=kCACornerCurveContinuous;card.layer.borderWidth=.5;card.layer.borderColor=[[self ink] colorWithAlphaComponent:[self isAppDarkTheme]?.10:.05].CGColor;
 [self.content addSubview:card];return card;
}
- (CGFloat)endGroupCard:(UIView*)card atY:(CGFloat)y {
 if(!card)return y;CGRect f=card.frame;card.frame=CGRectMake(f.origin.x,f.origin.y,f.size.width,MAX(10,y-f.origin.y+8));return y+18;
}
- (CGFloat)addChipMenuAtY:(CGFloat)y items:(NSArray*)items action:(NSString*)action selectedKey:(NSString*)selectedKey label:(NSString*)labelText {
 CGFloat w=[self layoutWidth];NSMutableArray*children=[NSMutableArray array];NSString*current=@"";
 for(NSDictionary*item in items){
  if(![item isKindOfClass:NSDictionary.class])continue;
  NSString*key=[item[@"id"] respondsToSelector:@selector(stringValue)]?[item[@"id"] stringValue]:(item[@"id"]?:@"");
  NSString*name=[item[@"name"] isKindOfClass:NSString.class]?item[@"name"]:key;
  BOOL on=[key isEqualToString:selectedKey];if(on)current=name;
  __weak SYAppScreenController*ws=self;
  UIAction*ua=[UIAction actionWithTitle:name.length?name:key image:nil identifier:nil handler:^(UIAction*act){
   __strong SYAppScreenController*ss=ws;if(!ss)return;[ss.owner sendPageAction:action payload:@{@"id":key}];
  }];
  ua.state=on?UIMenuElementStateOn:UIMenuElementStateOff;[children addObject:ua];
 }
 SYLiveActionButton*mb=[self button:[NSString stringWithFormat:@"%@ · %@ ▾",labelText,current.length?current:@"未选择"] action:action payload:@{@"id":selectedKey?:@""}];
 mb.frame=CGRectMake(16,y,w-32,44);mb.titleLabel.adjustsFontSizeToFitWidth=YES;mb.titleLabel.minimumScaleFactor=.7;
 mb.layer.borderColor=[[self accent] colorWithAlphaComponent:.35].CGColor;mb.layer.borderWidth=0.9;
 mb.menu=[UIMenu menuWithTitle:@"" children:children];mb.showsMenuAsPrimaryAction=YES;
 mb.accessibilityLabel=[NSString stringWithFormat:@"选择%@，当前%@",labelText,current.length?current:@"未选择"];
 [self.content addSubview:mb];return 48;
}
- (BOOL)stateHasVisibleContent {
 NSDictionary*s=self.state;if(!s)return NO;
 if([s[@"hero"] isKindOfClass:NSDictionary.class]&&[s[@"hero"] count])return YES;
 for(NSString*k in @[@"recent",@"sections",@"groups",@"items"]){NSArray*a=[s[k] isKindOfClass:NSArray.class]?s[k]:nil;if(a.count)return YES;}
 return NO;
}
- (CGFloat)addTransientStatusAtY:(CGFloat)y {
 NSString*errorText=[self.state[@"error"] isKindOfClass:NSString.class]?self.state[@"error"]:@"";if(!errorText.length&&!([self.state[@"loading"] boolValue]))return 0;
 if(errorText.length){
  CGFloat w=[self layoutWidth];BOOL dark=[self isAppDarkTheme];
  UIView*card=[self makeCardPanel:CGRectMake(16,y,w-32,118)];
  card.backgroundColor=[UIColor colorWithRed:.90 green:.24 blue:.28 alpha:dark?.15:.08];
  card.layer.borderColor=[UIColor colorWithRed:.92 green:.30 blue:.34 alpha:.32].CGColor;
  [self.content addSubview:card];
  UILabel*msg=[self label:errorText size:13 bold:YES color:[self ink]];
  msg.frame=CGRectMake(14,12,MAX(80,w-60),46);msg.numberOfLines=3;[msg sizeToFit];
  CGFloat msgH=MIN(64,MAX(24,msg.frame.size.height));msg.frame=CGRectMake(14,12,MAX(80,w-60),msgH);
  [card addSubview:msg];
  CGFloat btnY=12+msgH+12,cardH=btnY+38+14;
  card.frame=CGRectMake(16,y,w-32,cardH);
  NSDictionary*rec=[self.state[@"recommendedSite"] isKindOfClass:NSDictionary.class]?self.state[@"recommendedSite"]:nil;
  NSString*recId=[rec[@"id"] isKindOfClass:NSString.class]?rec[@"id"]:@"";
  NSString*recName=[rec[@"name"] isKindOfClass:NSString.class]?rec[@"name"]:@"";
  if(recId.length&&recName.length){
   CGFloat half=(w-68)/2.0;
   SYLiveActionButton*retry=[self button:@"↻ 重新加载" action:@"refresh" payload:@{}];
   retry.frame=CGRectMake(14,btnY,half,38);retry.backgroundColor=[self accent];[retry setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];[card addSubview:retry];
   SYLiveActionButton*sw=[self button:[NSString stringWithFormat:@"⇄ 切换至 %@",recName] action:@"source" payload:@{@"id":recId}];
   sw.frame=CGRectMake(22+half,btnY,half,38);sw.titleLabel.adjustsFontSizeToFitWidth=YES;sw.titleLabel.minimumScaleFactor=.76;[card addSubview:sw];
  }else{
   SYLiveActionButton*retry=[self button:@"↻ 重新加载" action:@"refresh" payload:@{}];
   retry.frame=CGRectMake(14,btnY,w-60,38);retry.backgroundColor=[self accent];[retry setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];[card addSubview:retry];
  }
  return cardH+12;
 }
 NSString*page=self.state[@"page"]?:@"home";
 if([@[@"home",@"browse",@"search",@"discover",@"collection"] containsObject:page]&&![self stateHasVisibleContent])return [self addSkeletonAtY:y];
 [self addButton:@"正在加载…" action:@"" data:@{} y:y height:42];return 50;
}
- (CGFloat)addSkeletonAtY:(CGFloat)y {
 CGFloat w=[self layoutWidth];NSMutableArray*blocks=[NSMutableArray array];
 UIColor*base=[[self ink] colorWithAlphaComponent:[self isAppDarkTheme]?.10:.07];
 UIView*hero=[[UIView alloc]initWithFrame:CGRectMake(0,0,w-32,150)];[blocks addObject:hero];
 CGFloat gy=168;NSUInteger cols=[self shelfColumnCount];CGFloat gap=10,cw=(w-32-(cols-1)*gap)/cols,ph=cw*1.43,ch=ph+40;
 for(NSUInteger r=0;r<2;r++)for(NSUInteger c=0;c<cols;c++){UIView*bcard=[[UIView alloc]initWithFrame:CGRectMake(c*(cw+gap),gy+r*(ch+14),cw,ch)];[blocks addObject:bcard];}
 CGFloat total=gy+2*(ch+14)-6;
 UIView*holder=[[UIView alloc]initWithFrame:CGRectMake(16,y,w-32,total)];holder.backgroundColor=UIColor.clearColor;holder.isAccessibilityElement=YES;holder.accessibilityLabel=@"正在加载内容";[self.content addSubview:holder];
 CABasicAnimation*pulse=[CABasicAnimation animationWithKeyPath:@"opacity"];pulse.fromValue=@.45;pulse.toValue=@1;pulse.duration=.9;pulse.autoreverses=YES;pulse.repeatCount=INFINITY;pulse.timingFunction=[CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
 for(UIView*b in blocks){b.backgroundColor=base;b.layer.cornerRadius=10;b.layer.cornerCurve=kCACornerCurveContinuous;[holder addSubview:b];[b.layer addAnimation:pulse forKey:@"skeletonPulse"];}
 return total+10;
}
- (void)addMoreRoute:(NSDictionary*)route title:(NSString*)title y:(CGFloat)y {if(![route isKindOfClass:NSDictionary.class]||![route[@"url"] isKindOfClass:NSString.class])return;CGFloat w=[self layoutWidth];SYLiveActionButton*b=[self button:@"更多 ›" action:@"collection-link" payload:@{@"route":route[@"url"],@"title":title?:@"专题"}];b.frame=CGRectMake(w-86,y,72,30);b.backgroundColor=UIColor.clearColor;b.layer.borderWidth=0;b.titleLabel.font=SYMetricsFont(13,UIFontWeightSemibold,1.2);[b setTitleColor:[self accent] forState:UIControlStateNormal];[self.content addSubview:b];}
- (CGFloat)addDataLinesAtY:(CGFloat)y {
 id config=self.state[@"config"];NSDictionary*urls=[config isKindOfClass:NSDictionary.class]?config[@"urls"]:nil;
 NSDictionary*preferred=[self.state[@"preferred"] isKindOfClass:NSDictionary.class]?self.state[@"preferred"]:@{};
 NSArray*healthList=[self.state[@"health"] isKindOfClass:NSArray.class]?self.state[@"health"]:@[];
 BOOL dark=[self isAppDarkTheme];
 NSArray*(^healthFor)(NSString*)=^NSArray*(NSString*kind){NSMutableArray*out=[NSMutableArray array];for(NSDictionary*h in healthList)if([h isKindOfClass:NSDictionary.class]&&[h[@"kind"] isEqualToString:kind]&&[h[@"ok"] boolValue])[out addObject:h];return out;};
 [self addButton:@"⚡ 一键检测节点延迟 · 可手动切换" action:@"probe-lines" data:@{} y:y height:40];y+=48;
 for(NSString*kind in @[@"cache",@"logic"]){
  NSArray*list=[urls[kind] isKindOfClass:NSArray.class]?urls[kind]:@[];if(!list.count)continue;
  [self addHeading:[kind isEqualToString:@"cache"]?@"片库数据线路":@"搜索与账户线路" y:y];y+=32;
  NSDictionary*fastest=nil;for(NSDictionary*h in healthFor(kind)){NSString*address=h[@"url"];if(![list containsObject:address])continue;if(!fastest||[h[@"ms"] doubleValue]<[fastest[@"ms"] doubleValue])fastest=h;}
  if(fastest){NSURL*fastURL=[NSURL URLWithString:fastest[@"url"]];[self addButton:[NSString stringWithFormat:@"切到最快 · %@ · %@ ms",fastURL.host?:@"节点",fastest[@"ms"]?:@0] action:@"fastest-line" data:@{@"kind":kind} y:y height:38];y+=44;}
  NSUInteger count=0;
  for(NSString*address in list){
   NSURL*u=[NSURL URLWithString:address];if(![u.scheme.lowercaseString isEqualToString:@"https"]||!u.host.length||count>=8)continue;
   BOOL isPref=[preferred[kind] isKindOfClass:NSString.class]&&[preferred[kind] isEqualToString:address];NSDictionary*healthEntry=nil;
   for(NSDictionary*h in healthList)if([h isKindOfClass:NSDictionary.class]&&[h[@"url"] isEqualToString:address]&&[h[@"kind"] isEqualToString:kind]){healthEntry=h;break;}
   NSString*statusText=isPref?@"★ 当前优先 · ":(healthEntry?([healthEntry[@"ok"] boolValue]?[NSString stringWithFormat:@"● %@ms · ",healthEntry[@"ms"]?:@0]:@"✕ 不可达 · "): @"○ 未测 · ");
   SYLiveActionButton*b=[self button:[NSString stringWithFormat:@"%@%@",statusText,u.host] action:@"prefer-line" payload:@{@"kind":kind,@"url":address}];
   b.frame=CGRectMake(16,y,[self layoutWidth]-32,38);b.contentHorizontalAlignment=UIControlContentHorizontalAlignmentLeft;b.contentEdgeInsets=UIEdgeInsetsMake(0,12,0,12);
   if(isPref){b.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.10];b.layer.borderColor=[[self accent] colorWithAlphaComponent:.45].CGColor;b.layer.borderWidth=1.0;[b setTitleColor:[self accent] forState:UIControlStateNormal];}
   [self.content addSubview:b];y+=44;count++;
  }
 }
 NSArray*bootstrap=[self.state[@"bootstrapOrigins"] isKindOfClass:NSArray.class]?self.state[@"bootstrapOrigins"]:@[];NSString*bootstrapPreferred=[self.state[@"bootstrapPreferred"] isKindOfClass:NSString.class]?self.state[@"bootstrapPreferred"]:@"";
 if(bootstrap.count){
  [self addHeading:@"启动入口" y:y];y+=32;NSDictionary*fastest=nil;
  for(NSDictionary*h in healthFor(@"bootstrap"))if([bootstrap containsObject:h[@"url"]]&&(!fastest||[h[@"ms"] doubleValue]<[fastest[@"ms"] doubleValue]))fastest=h;
  if(fastest){NSURL*u=[NSURL URLWithString:fastest[@"url"]];[self addButton:[NSString stringWithFormat:@"切到最快入口 · %@ · %@ ms",u.host?:@"入口",fastest[@"ms"]?:@0] action:@"fastest-bootstrap" data:@{} y:y height:38];y+=44;}
  for(NSString*address in bootstrap){NSURL*u=[NSURL URLWithString:address];if(!u.host.length)continue;NSDictionary*entry=nil;for(NSDictionary*h in healthList)if([h isKindOfClass:NSDictionary.class]&&[h[@"kind"] isEqualToString:@"bootstrap"]&&[h[@"url"] isEqualToString:address]){entry=h;break;}BOOL active=[bootstrapPreferred isEqualToString:address];NSString*status=active?@"★ 当前入口 · ":(entry?([entry[@"ok"] boolValue]?[NSString stringWithFormat:@"● %@ms · ",entry[@"ms"]?:@0]:@"✕ 不可达 · "): @"○ 未测 · ");SYLiveActionButton*b=[self button:[NSString stringWithFormat:@"%@%@",status,u.host] action:@"prefer-bootstrap" payload:@{@"origin":address}];b.frame=CGRectMake(16,y,[self layoutWidth]-32,38);b.contentHorizontalAlignment=UIControlContentHorizontalAlignmentLeft;b.contentEdgeInsets=UIEdgeInsetsMake(0,12,0,12);if(active){b.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.10];b.layer.borderColor=[[self accent] colorWithAlphaComponent:.45].CGColor;b.layer.borderWidth=1.0;[b setTitleColor:[self accent] forState:UIControlStateNormal];}[self.content addSubview:b];y+=44;}
 }
 return y;
}
- (void)loadPosters:(NSArray*)addresses into:(UIImageView*)imageView {
 if(!imageView)return;
 NSMutableArray*valid=[NSMutableArray array];for(id value in [addresses isKindOfClass:NSArray.class]?addresses:@[]){if(![value isKindOfClass:NSString.class])continue;NSURL*url=[NSURL URLWithString:value];if([url.scheme.lowercaseString isEqualToString:@"https"]&&url.host.length&&![valid containsObject:value])[valid addObject:value];if(valid.count>=12)break;}
 NSString*urlKey=[valid componentsJoinedByString:@"\n"];NSString*referer=[imageView.accessibilityHint isKindOfClass:NSString.class]&&imageView.accessibilityHint.length?imageView.accessibilityHint:([self.state[@"posterReferer"] isKindOfClass:NSString.class]?self.state[@"posterReferer"]:@"");NSString*key=[NSString stringWithFormat:@"%@\n%@",referer,urlKey];imageView.accessibilityIdentifier=urlKey;
 if(!urlKey.length){imageView.image=nil;return;}
 if(!SYPosterImageCache)SYPosterImageCache=[NSMutableDictionary dictionary];
 if(!SYPosterRequests)SYPosterRequests=[NSMutableDictionary dictionary];
 if(!SYPosterImageOrder)SYPosterImageOrder=[NSMutableArray array];
 UIImage*cached=SYPosterImageCache[key];if(cached){[SYPosterImageOrder removeObject:key];[SYPosterImageOrder addObject:key];imageView.image=cached;return;}
 NSMutableArray*subscribers=SYPosterRequests[key];if(subscribers){if(![subscribers containsObject:imageView])[subscribers addObject:imageView];return;}subscribers=[NSMutableArray array];[subscribers addObject:imageView];SYPosterRequests[key]=subscribers;
 NSArray*assetKeys=objc_getAssociatedObject(imageView,&SYPosterAssetKeys);if(![assetKeys isKindOfClass:NSArray.class])assetKeys=@[];
 if(!SYPosterLoadQueue){SYPosterLoadQueue=[NSOperationQueue new];SYPosterLoadQueue.name=@"com.joeshu.sanyuan.poster-load";SYPosterLoadQueue.maxConcurrentOperationCount=4;SYPosterLoadQueue.qualityOfService=NSQualityOfServiceUserInitiated;}
 NSArray*urls=[valid copy],*keys=[assetKeys copy];
 [SYPosterLoadQueue addOperationWithBlock:^{
  __block UIImage*poster=nil;
  for(NSUInteger start=0;start<urls.count&&!poster;start+=3){NSUInteger end=MIN(start+3,urls.count);dispatch_group_t group=dispatch_group_create();dispatch_semaphore_t done=dispatch_semaphore_create(0);NSLock*lock=[NSLock new];__block UIImage*roundPoster=nil;NSMutableArray<NSURLSessionDataTask*>*tasks=[NSMutableArray array];
   for(NSUInteger index=start;index<end;index++){NSURL*url=[NSURL URLWithString:urls[index]];NSMutableURLRequest*request=[NSMutableURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:8];[request setValue:@"image/webp,image/apng,image/png,image/jpeg,image/*,*/*;q=0.8" forHTTPHeaderField:@"Accept"];[request setValue:@"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" forHTTPHeaderField:@"User-Agent"];if(referer.length)[request setValue:referer forHTTPHeaderField:@"Referer"];NSUInteger preferredIndex=index+1;dispatch_group_enter(group);NSURLSessionDataTask*task=[self.owner.session dataTaskWithRequest:request completionHandler:^(NSData*data,NSURLResponse*response,NSError*error){NSInteger status=[response isKindOfClass:NSHTTPURLResponse.class]?((NSHTTPURLResponse*)response).statusCode:0;UIImage*candidate=nil;if(!error&&status>=200&&status<300)candidate=SYPosterImage(data,keys,preferredIndex);[lock lock];if(candidate&&!roundPoster){roundPoster=candidate;dispatch_semaphore_signal(done);}[lock unlock];dispatch_group_leave(group);}];[tasks addObject:task];[task resume];}
   dispatch_group_notify(group,dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{dispatch_semaphore_signal(done);});dispatch_semaphore_wait(done,dispatch_time(DISPATCH_TIME_NOW,(int64_t)(9*NSEC_PER_SEC)));[lock lock];poster=roundPoster;[lock unlock];for(NSURLSessionDataTask*task in tasks)if(task.state==NSURLSessionTaskStateRunning)[task cancel];
  }
  if(poster&&(poster.size.width>540||poster.size.height>720)){CGFloat scale=MIN(540.0/poster.size.width,720.0/poster.size.height);CGSize size=CGSizeMake(poster.size.width*scale,poster.size.height*scale);UIGraphicsBeginImageContextWithOptions(size,NO,1);[poster drawInRect:CGRectMake(0,0,size.width,size.height)];UIImage*thumbnail=UIGraphicsGetImageFromCurrentImageContext();UIGraphicsEndImageContext();if(thumbnail)poster=thumbnail;}
  dispatch_async(SYMainQueue(),^{NSArray*waiting=SYPosterRequests[key];[SYPosterRequests removeObjectForKey:key];if(poster){while(SYPosterImageCache.count>=64&&SYPosterImageOrder.count){NSString*oldest=SYPosterImageOrder.firstObject;[SYPosterImageOrder removeObjectAtIndex:0];[SYPosterImageCache removeObjectForKey:oldest];}SYPosterImageCache[key]=poster;[SYPosterImageOrder removeObject:key];[SYPosterImageOrder addObject:key];for(UIImageView*target in waiting)if([[target.accessibilityHint stringByAppendingFormat:@"\n%@",target.accessibilityIdentifier] isEqualToString:key]||(!target.accessibilityHint.length&&[[self.state[@"posterReferer"] stringByAppendingFormat:@"\n%@",target.accessibilityIdentifier] isEqualToString:key])){if(!target.image&&!UIAccessibilityIsReduceMotionEnabled()){[UIView transitionWithView:target duration:0.18 options:UIViewAnimationOptionTransitionCrossDissolve animations:^{target.image=poster;} completion:nil];}else{target.image=poster;}}}});
 }];
}
- (void)setPosterAssetKeys:(UIImageView*)imageView forMovie:(NSDictionary*)movie {
 if(!imageView)return;NSString*source=[movie[@"source"] isKindOfClass:NSString.class]?movie[@"source"]:self.state[@"site"];
 NSDictionary*keyMap=[self.state[@"posterKeysBySite"] isKindOfClass:NSDictionary.class]?self.state[@"posterKeysBySite"]:@{};NSArray*keys=[keyMap[source] isKindOfClass:NSArray.class]?keyMap[source]:@[];
 objc_setAssociatedObject(imageView,&SYPosterAssetKeys,keys,OBJC_ASSOCIATION_COPY_NONATOMIC);
}
- (void)loadVisiblePostersInShelf:(UIScrollView*)shelf {
 if(!shelf||shelf.tag!=9301)return;
 CGRect shelfRect=[shelf convertRect:shelf.bounds toView:self.content];CGFloat top=self.content.contentOffset.y,bottom=top+self.content.bounds.size.height;
 if(shelfRect.origin.y+shelfRect.size.height<top||shelfRect.origin.y>bottom)return;
 CGFloat left=MAX(0,shelf.contentOffset.x-124),right=shelf.contentOffset.x+shelf.bounds.size.width+124;
 for(UIView*card in shelf.subviews){CGRect cardRect=[card convertRect:card.bounds toView:self.content];if(CGRectGetMaxY(cardRect)<top-180||CGRectGetMinY(cardRect)>bottom+180||CGRectGetMaxX(card.frame)<left||CGRectGetMinX(card.frame)>right)continue;for(UIView*child in card.subviews)if([child isKindOfClass:UIImageView.class]){UIImageView*poster=(UIImageView*)child;if(!poster.image&&poster.accessibilityIdentifier.length)[self loadPosters:[poster.accessibilityIdentifier componentsSeparatedByString:@"\n"] into:poster];}}
}
- (void)scrollViewDidScroll:(UIScrollView*)scrollView {if(scrollView.tag==9301)[self loadVisiblePostersInShelf:scrollView];else if(scrollView==self.content)for(UIView*view in self.content.subviews)if([view isKindOfClass:UIScrollView.class]&&view.tag==9301)[self loadVisiblePostersInShelf:(UIScrollView*)view];}
- (CGFloat)addHeroPickerAtY:(CGFloat)y {
 NSArray*picks=[self.state[@"picks"] isKindOfClass:NSArray.class]?self.state[@"picks"]:@[];if(picks.count<2)return 0;
 CGFloat w=[self layoutWidth],controlWidth=MIN(240,MAX(120,(CGFloat)picks.count*24));
 NSUInteger selected=[self.state[@"heroIndex"] respondsToSelector:@selector(unsignedIntegerValue)]?[self.state[@"heroIndex"] unsignedIntegerValue]%picks.count:0;
 UIPageControl*control=[[UIPageControl alloc]initWithFrame:CGRectMake((w-controlWidth)/2,y,controlWidth,32)];control.numberOfPages=picks.count;control.currentPage=selected;control.pageIndicatorTintColor=[[self muted] colorWithAlphaComponent:.35];control.currentPageIndicatorTintColor=[self accent];control.backgroundColor=UIColor.clearColor;control.allowsContinuousInteraction=NO;control.accessibilityLabel=@"推荐位翻页";[control addTarget:self action:@selector(heroPickerChanged:) forControlEvents:UIControlEventValueChanged];[self.content addSubview:control];self.heroPickerControl=control;
 return 36;
}
- (void)addHeroCard:(NSDictionary*)movie y:(CGFloat)y {
 CGFloat width=[self layoutWidth]-32;NSDictionary*payload=@{@"id":movie[@"id"]?:@"",@"source":movie[@"source"]?:self.state[@"site"]?:@""};SYLiveActionButton*card=[self button:@"" action:@"detail" payload:payload];card.frame=CGRectMake(16,y,width,208);card.layer.cornerRadius=22;card.layer.borderWidth=0.6;card.layer.borderColor=[[UIColor whiteColor] colorWithAlphaComponent:[self isAppDarkTheme]?.14:.22].CGColor;card.clipsToBounds=YES;card.backgroundColor=[UIColor colorWithRed:.12 green:.18 blue:.26 alpha:1];[self.content addSubview:card];card.accessibilityLabel=[NSString stringWithFormat:@"%@，%@",movie[@"title"]?:@"今日精选",movie[@"subtitle"]?:movie[@"metadata"]?:@"精选影片"];
 self.heroCard=card;
 UIImageView*poster=[[UIImageView alloc]initWithFrame:card.bounds];poster.contentMode=UIViewContentModeScaleAspectFill;poster.clipsToBounds=YES;poster.userInteractionEnabled=NO;poster.accessibilityHint=movie[@"imageReferer"]?:@"";[self setPosterAssetKeys:poster forMovie:movie];[card addSubview:poster];[card sendSubviewToBack:poster];self.heroPoster=poster;NSArray*urls=movie[@"imageURLs"];[self loadPosters:urls into:poster];
 card.layer.cornerCurve=kCACornerCurveContinuous;UIView*shade=[[UIView alloc]initWithFrame:CGRectMake(0,84,width,124)];SYApplyBottomGradient(shade,0.88);shade.userInteractionEnabled=NO;[card addSubview:shade];
 UILabel*kicker=[self label:[NSString stringWithFormat:@"✦ 今日精选 · %@",self.state[@"siteName"]?:@"三源"] size:10 bold:YES color:[UIColor colorWithRed:.55 green:.92 blue:.82 alpha:1]];kicker.frame=CGRectMake(16,122,width-108,16);kicker.userInteractionEnabled=NO;[card addSubview:kicker];
 UILabel*title=[self label:[NSString stringWithFormat:@"▶  %@",movie[@"title"]?:@"今日精选"] size:20 bold:YES color:UIColor.whiteColor];title.frame=CGRectMake(16,140,width-108,28);title.numberOfLines=1;title.adjustsFontSizeToFitWidth=YES;title.minimumScaleFactor=.76;title.lineBreakMode=NSLineBreakByTruncatingTail;title.userInteractionEnabled=NO;[card addSubview:title];self.heroTitleLabel=title;
 UILabel*subtitle=[self label:movie[@"subtitle"]?:movie[@"metadata"]?:@"立即查看选集与高清线路" size:12 bold:NO color:[UIColor colorWithRed:.88 green:.92 blue:.96 alpha:1]];subtitle.frame=CGRectMake(16,170,width-108,20);subtitle.numberOfLines=1;subtitle.adjustsFontSizeToFitWidth=YES;subtitle.minimumScaleFactor=.72;subtitle.lineBreakMode=NSLineBreakByTruncatingTail;subtitle.userInteractionEnabled=NO;[card addSubview:subtitle];self.heroSubtitleLabel=subtitle;
 UILabel*cta=[self label:@"查看选集 ›" size:11 bold:YES color:UIColor.whiteColor];cta.frame=CGRectMake(width-86,162,70,26);cta.textAlignment=NSTextAlignmentCenter;cta.backgroundColor=[[UIColor whiteColor] colorWithAlphaComponent:.20];cta.layer.cornerRadius=13;cta.layer.cornerCurve=kCACornerCurveContinuous;cta.layer.borderWidth=0.5;cta.layer.borderColor=[[UIColor whiteColor] colorWithAlphaComponent:.28].CGColor;cta.clipsToBounds=YES;cta.userInteractionEnabled=NO;[card addSubview:cta];
 NSString*badgeText=[movie[@"badge"] isKindOfClass:NSString.class]?movie[@"badge"]:@"";UILabel*badge=[self label:badgeText size:11 bold:YES color:[UIColor colorWithRed:.97 green:.82 blue:.54 alpha:1]];badge.frame=CGRectMake(width-82,14,68,24);badge.textAlignment=NSTextAlignmentCenter;badge.backgroundColor=[UIColor colorWithRed:.05 green:.09 blue:.14 alpha:.78];badge.layer.cornerRadius=8;badge.layer.cornerCurve=kCACornerCurveContinuous;badge.clipsToBounds=YES;badge.hidden=!badgeText.length;badge.userInteractionEnabled=NO;[card addSubview:badge];self.heroBadgeLabel=badge;
}
- (UIView*)addFeaturePoster:(NSDictionary*)movie y:(CGFloat)y {return [self addFeaturePoster:movie y:y x:16 width:[self layoutWidth]-32];}
- (UIView*)addFeaturePoster:(NSDictionary*)movie y:(CGFloat)y x:(CGFloat)x width:(CGFloat)w {UIView*box=[[UIView alloc]initWithFrame:CGRectMake(x,y,w,256)];box.backgroundColor=[UIColor colorWithRed:.11 green:.18 blue:.22 alpha:1];box.layer.cornerRadius=22;box.clipsToBounds=YES;[self.content addSubview:box];UIImageView*image=[[UIImageView alloc]initWithFrame:box.bounds];image.contentMode=UIViewContentModeScaleAspectFill;image.clipsToBounds=YES;image.accessibilityHint=movie[@"imageReferer"]?:@"";[self setPosterAssetKeys:image forMovie:movie];[box addSubview:image];NSArray*urls=[movie[@"imageURLs"] isKindOfClass:NSArray.class]?movie[@"imageURLs"]:@[];[self loadPosters:urls into:image];box.layer.cornerCurve=kCACornerCurveContinuous;UIView*shade=[[UIView alloc]initWithFrame:CGRectMake(0,108,w,148)];SYApplyBottomGradient(shade,0.90);shade.userInteractionEnabled=NO;[box addSubview:shade];UILabel*name=[self label:movie[@"title"]?:@"影片" size:24 bold:YES color:UIColor.whiteColor];name.frame=CGRectMake(16,162,w-32,34);name.numberOfLines=1;name.adjustsFontSizeToFitWidth=YES;name.minimumScaleFactor=.8;name.shadowColor=[UIColor blackColor];name.shadowOffset=CGSizeMake(0,1);[box addSubview:name];UILabel*meta=[self label:movie[@"metadata"]?:@"" size:12 bold:NO color:[UIColor colorWithRed:.85 green:.91 blue:.90 alpha:1]];meta.frame=CGRectMake(16,198,w-32,20);meta.numberOfLines=1;[box addSubview:meta];if([movie[@"badge"] length]){UILabel*badge=[self label:movie[@"badge"] size:11 bold:YES color:[UIColor colorWithRed:.55 green:.92 blue:.82 alpha:1]];badge.frame=CGRectMake(16,222,w-32,18);[box addSubview:badge];}return box;}
- (CGFloat)addDetailErrorCardAtY:(CGFloat)y {return [self addDetailErrorCardAtY:y x:16 width:[self layoutWidth]-32];}
- (CGFloat)addDetailErrorCardAtY:(CGFloat)y x:(CGFloat)x width:(CGFloat)w {
 NSString*playError=[self.state[@"playError"] isKindOfClass:NSString.class]?self.state[@"playError"]:@"";
 if(!playError.length)return 0;
 NSDictionary*movie=[self.state[@"movie"] isKindOfClass:NSDictionary.class]?self.state[@"movie"]:@{};
 BOOL dark=[self isAppDarkTheme];
 UIView*errCard=[[UIView alloc]initWithFrame:CGRectMake(x,y,w,110)];errCard.backgroundColor=[UIColor colorWithRed:.90 green:.24 blue:.28 alpha:dark?.16:.09];errCard.layer.cornerRadius=16;errCard.layer.cornerCurve=kCACornerCurveContinuous;errCard.layer.borderWidth=0.6;errCard.layer.borderColor=[UIColor colorWithRed:.92 green:.30 blue:.34 alpha:.35].CGColor;[self.content addSubview:errCard];
 UILabel*errorLabel=[self label:playError size:13 bold:YES color:[self ink]];errorLabel.frame=CGRectMake(14,12,MAX(80,w-28),40);errorLabel.numberOfLines=2;[errCard addSubview:errorLabel];
 CGFloat ebW=(w-44)/3.0;
 SYLiveActionButton*retryB=[self button:@"重新播放" action:@"retry-play" payload:@{}];retryB.frame=CGRectMake(14,58,ebW,38);retryB.backgroundColor=[self accent];[retryB setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];retryB.titleLabel.adjustsFontSizeToFitWidth=YES;retryB.titleLabel.minimumScaleFactor=0.8;[errCard addSubview:retryB];
 SYLiveActionButton*lineB=[self button:@"⇄ 换线" action:@"player-switch-line" payload:@{}];lineB.frame=CGRectMake(22+ebW,58,ebW,38);lineB.titleLabel.adjustsFontSizeToFitWidth=YES;lineB.titleLabel.minimumScaleFactor=0.8;[errCard addSubview:lineB];
 SYLiveActionButton*sameB=[self button:@"🔍 搜同名" action:@"cross-site-search" payload:@{@"id":movie[@"title"]?:@""}];sameB.frame=CGRectMake(30+ebW*2,58,ebW,38);sameB.titleLabel.adjustsFontSizeToFitWidth=YES;sameB.titleLabel.minimumScaleFactor=0.8;[errCard addSubview:sameB];
 return 120;
}
- (CGFloat)addDetailPrimaryActionsAtY:(CGFloat)y {return [self addDetailPrimaryActionsAtY:y x:16 width:[self layoutWidth]-32];}
- (CGFloat)addDetailPrimaryActionsAtY:(CGFloat)y x:(CGFloat)x width:(CGFloat)w {
 CGFloat half=(w-8)/2.0;
 NSString*resumeTitle=[self.state[@"resumeTitle"] isKindOfClass:NSString.class]?self.state[@"resumeTitle"]:@"";
 NSString*primaryPlayTitle=[self.state[@"previewPlayback"] boolValue]?@"▶  播放试看":(resumeTitle.length?[NSString stringWithFormat:@"▶  继续 · %@",resumeTitle]:@"▶  立即播放");
 SYLiveActionButton*playBtn=[self button:primaryPlayTitle action:@"play-first" payload:@{}];playBtn.frame=CGRectMake(x,y,half,46);playBtn.backgroundColor=[self accent];[playBtn setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];playBtn.titleLabel.adjustsFontSizeToFitWidth=YES;playBtn.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:playBtn];
 SYLiveActionButton*favBtn=[self button:[self.state[@"saved"] boolValue]?@"★ 已收藏":@"☆ 加入片单" action:@"favorite-detail" payload:@{}];favBtn.frame=CGRectMake(x+8+half,y,half,46);[self.content addSubview:favBtn];
 return 54;
}
- (NSUInteger)shelfColumnCount {NSUInteger requested=[self.state[@"columns"] respondsToSelector:@selector(integerValue)]?[self.state[@"columns"] integerValue]:3;requested=MIN(6,MAX(3,requested));CGFloat w=[self layoutWidth];NSUInteger fit=(NSUInteger)((MAX(0,w-32)+10)/(104+10));fit=MIN(6,MAX(1,fit));return MIN(6,MAX(requested,fit));}
- (SYLiveActionButton*)shelfCardForMovie:(NSDictionary*)movie frame:(CGRect)frame cardWidth:(CGFloat)cardWidth posterHeight:(CGFloat)posterHeight {
 id routeValue=movie[@"route"];NSDictionary*route=[routeValue isKindOfClass:NSDictionary.class]?routeValue:nil;NSString*routeURL=route?[route[@"url"] isKindOfClass:NSString.class]?route[@"url"]:@"":@"";
 NSString*rawTitle=[movie[@"title"] isKindOfClass:NSString.class]?movie[@"title"]:@"影片";
 NSDictionary*p=@{@"id":movie[@"id"]?:@"",@"source":movie[@"source"]?:self.state[@"site"]?:@"",@"title":rawTitle,@"route":routeURL};
 SYLiveActionButton*b=[self button:@"" action:route?@"collection-link":@"detail" payload:p];b.frame=frame;b.clipsToBounds=YES;b.layer.cornerRadius=12;b.layer.cornerCurve=kCACornerCurveContinuous;b.layer.borderWidth=0.5;b.layer.borderColor=[UIColor colorWithRed:.55 green:.62 blue:.72 alpha:[self isAppDarkTheme]?.14:.08].CGColor;b.backgroundColor=[self surface];
 UIView*posterBox=[[UIView alloc]initWithFrame:CGRectMake(0,0,cardWidth,posterHeight)];posterBox.backgroundColor=[self isAppDarkTheme]?[UIColor colorWithRed:.12 green:.18 blue:.22 alpha:1]:[UIColor colorWithRed:.88 green:.91 blue:.95 alpha:1];posterBox.clipsToBounds=YES;posterBox.userInteractionEnabled=NO;[b addSubview:posterBox];
 NSString*initial=rawTitle.length?[rawTitle substringToIndex:1]:@"影";
 UILabel*watermark=[self label:initial size:24 bold:YES color:[[self accent] colorWithAlphaComponent:.30]];watermark.frame=posterBox.bounds;watermark.textAlignment=NSTextAlignmentCenter;watermark.userInteractionEnabled=NO;[posterBox addSubview:watermark];
 UIImageView*poster=[[UIImageView alloc]initWithFrame:CGRectMake(0,0,cardWidth,posterHeight)];poster.backgroundColor=UIColor.clearColor;poster.contentMode=UIViewContentModeScaleAspectFill;poster.clipsToBounds=YES;poster.accessibilityHint=movie[@"imageReferer"]?:@"";[self setPosterAssetKeys:poster forMovie:movie];NSArray*urls=[movie[@"imageURLs"] isKindOfClass:NSArray.class]?movie[@"imageURLs"]:@[];poster.accessibilityIdentifier=[urls componentsJoinedByString:@"\n"];[b addSubview:poster];
 NSString*badgeText=[movie[@"badge"] isKindOfClass:NSString.class]?movie[@"badge"]:@"";if(badgeText.length){UILabel*badge=[self label:badgeText size:9 bold:YES color:[UIColor colorWithRed:.97 green:.82 blue:.54 alpha:1]];CGFloat bw=MIN(cardWidth-10,MAX(32,badgeText.length*9+12));badge.frame=CGRectMake(cardWidth-bw-5,5,bw,18);badge.textAlignment=NSTextAlignmentCenter;badge.backgroundColor=[UIColor colorWithRed:.05 green:.09 blue:.14 alpha:.78];badge.layer.cornerRadius=6;badge.layer.cornerCurve=kCACornerCurveContinuous;badge.clipsToBounds=YES;[b addSubview:badge];}
 CGFloat titleFont=MIN(12,MAX(8,cardWidth*.105)),subtitleFont=MIN(10,MAX(7,cardWidth*.085));UILabel*n=[self label:rawTitle size:titleFont bold:YES color:[self ink]];n.frame=CGRectMake(6,posterHeight+4,cardWidth-12,17);n.numberOfLines=1;n.lineBreakMode=NSLineBreakByTruncatingTail;[b addSubview:n];
 UILabel*s=[self label:movie[@"subtitle"]?:@"" size:subtitleFont bold:NO color:[self muted]];s.frame=CGRectMake(6,posterHeight+22,cardWidth-12,14);s.numberOfLines=1;s.lineBreakMode=NSLineBreakByTruncatingTail;[b addSubview:s];NSString*axSub=movie[@"subtitle"]?:@"";b.accessibilityLabel=axSub.length?[NSString stringWithFormat:@"%@，%@",rawTitle,axSub]:rawTitle;
 [b addInteraction:[[UIContextMenuInteraction alloc]initWithDelegate:self]];
 return b;
}
// 海报长按：详情/全站搜同名/复制片名。复用卡片自己携带的 action+payload，不新增桥接动作。
- (UIContextMenuConfiguration*)contextMenuInteraction:(UIContextMenuInteraction*)interaction configurationForMenuAtLocation:(CGPoint)location {
 SYLiveActionButton*card=(SYLiveActionButton*)interaction.view;
 if(!card||![card isKindOfClass:SYLiveActionButton.class])return nil;
 NSDictionary*p=[card.payload isKindOfClass:NSDictionary.class]?card.payload:@{};
 NSString*mid=p[@"id"]?[p[@"id"] description]:@"";
 if(!mid.length)return nil;
 NSString*title=[p[@"title"] isKindOfClass:NSString.class]?p[@"title"]:@"影片";
 BOOL isCollection=[card.action isEqualToString:@"collection-link"];
 __weak SYAppScreenController*ws=self;
 return [UIContextMenuConfiguration configurationWithIdentifier:nil previewProvider:^UIViewController*(void){return nil;} actionProvider:^UIMenu*(NSArray<UIMenuElement*>*suggested){
  UIAction*primary=[UIAction actionWithTitle:isCollection?@"打开专题":@"查看详情" image:[UIImage systemImageNamed:isCollection?@"square.grid.2x2":@"play.rectangle"] identifier:nil handler:^(UIAction*act){__strong SYAppScreenController*ss=ws;if(ss)[ss.owner sendPageAction:card.action payload:p];}];
  UIAction*search=[UIAction actionWithTitle:@"全网 8 站搜同名" image:[UIImage systemImageNamed:@"magnifyingglass"] identifier:nil handler:^(UIAction*act){__strong SYAppScreenController*ss=ws;if(ss&&title.length)[ss.owner sendPageAction:@"cross-site-search" payload:@{@"id":title}];}];
  UIAction*copy=[UIAction actionWithTitle:@"复制片名" image:[UIImage systemImageNamed:@"doc.on.doc"] identifier:nil handler:^(UIAction*act){[UIPasteboard generalPasteboard].string=title;}];
  return [UIMenu menuWithTitle:title children:@[primary,search,copy]];
 }];
}
// iPad 硬件键盘：详情页 ←/→ 快退快进 15s，⌘R 刷新，Esc 返回，⌘1-5 切换底部页签。
- (NSArray<UIKeyCommand*>*)keyCommands {
 if(![self.state isKindOfClass:NSDictionary.class])return @[];
 if(self.searchField.isFirstResponder||self.accountField.isFirstResponder||self.passwordField.isFirstResponder)return @[];
 NSString*page=self.state[@"page"]?:@"";
 NSMutableArray*cmds=[NSMutableArray array];
 if([page isEqualToString:@"detail"]&&[self.state[@"playURLs"] count]>0){
  UIKeyCommand*rewind=[UIKeyCommand keyCommandWithInput:UIKeyInputLeftArrow modifierFlags:0 action:@selector(keySeekBack:)];rewind.title=@"快退 15 秒";[cmds addObject:rewind];
  UIKeyCommand*forward=[UIKeyCommand keyCommandWithInput:UIKeyInputRightArrow modifierFlags:0 action:@selector(keySeekForward:)];forward.title=@"快进 15 秒";[cmds addObject:forward];
 }
 UIKeyCommand*refresh=[UIKeyCommand keyCommandWithInput:@"r" modifierFlags:UIKeyModifierCommand action:@selector(keyRefresh:)];refresh.title=@"刷新";[cmds addObject:refresh];
 UIKeyCommand*escape=[UIKeyCommand keyCommandWithInput:UIKeyInputEscape modifierFlags:0 action:@selector(keyBack:)];escape.title=@"返回";[cmds addObject:escape];
 NSArray*tabPages=@[@"home",@"discover",@"browse",@"live",@"me"];
 for(NSUInteger i=0;i<tabPages.count;i++){
  UIKeyCommand*tab=[UIKeyCommand keyCommandWithInput:[NSString stringWithFormat:@"%lu",(unsigned long)(i+1)] modifierFlags:UIKeyModifierCommand action:@selector(keyGoTab:)];tab.title=[NSString stringWithFormat:@"切换到%@",tabPages[i]];[cmds addObject:tab];
 }
 return cmds;
}
- (void)keySeekBack:(UIKeyCommand*)cmd {[self.owner sendPageAction:@"player-seek" payload:@{@"id":@"-15"}];}
- (void)keySeekForward:(UIKeyCommand*)cmd {[self.owner sendPageAction:@"player-seek" payload:@{@"id":@"15"}];}
- (void)keyRefresh:(UIKeyCommand*)cmd {[self.refreshControl endRefreshing];[self.owner sendPageAction:@"refresh" payload:@{}];}
- (void)keyBack:(UIKeyCommand*)cmd {
 NSString*current=self.state[@"page"]?:@"";
 if([current isEqualToString:@"detail"])[self.owner sendPageAction:@"back" payload:@{}];
 else if([current isEqualToString:@"collection"])[self.owner sendPageAction:@"collection-back" payload:@{}];
 else if([current isEqualToString:@"diagnostics"])[self.owner sendPageAction:@"page" payload:@{@"id":@"me"}];
}
- (void)keyGoTab:(UIKeyCommand*)cmd {
 NSDictionary*map=@{@"1":@"home",@"2":@"discover",@"3":@"browse",@"4":@"live",@"5":@"me"};
 NSString*target=map[cmd.input];
 if(target.length)[self.owner sendPageAction:@"page" payload:@{@"id":target}];
}
- (CGFloat)addShelf:(NSArray*)items title:(NSString*)title y:(CGFloat)y {
 if(![items isKindOfClass:NSArray.class]||!items.count)return 0;
 CGFloat w=[self layoutWidth];NSUInteger columns=[self shelfColumnCount];CGFloat gap=10,cardWidth=(w-32-gap*(columns-1))/columns,posterHeight=cardWidth*1.43,cardHeight=posterHeight+40,rowGap=14;NSUInteger rows=(items.count+columns-1)/columns;CGFloat gridHeight=rows*cardHeight+(rows-1)*rowGap;
 NSString*heading=[NSString stringWithFormat:@"%@ · %lu部",title,(unsigned long)items.count];[self addHeading:heading y:y];CGFloat gridY=y+36;
 UIScrollView*grid=[[UIScrollView alloc]initWithFrame:CGRectMake(0,gridY,w,gridHeight)];grid.tag=9301;grid.delegate=self;grid.scrollEnabled=NO;grid.bounces=NO;grid.scrollsToTop=NO;grid.clipsToBounds=YES;grid.showsHorizontalScrollIndicator=NO;[self.content addSubview:grid];
 for(NSUInteger index=0;index<items.count;index++){
  NSDictionary*m=items[index];NSUInteger column=index%columns,rowIndex=index/columns;CGFloat x=16+column*(cardWidth+gap),cardY=rowIndex*(cardHeight+rowGap);
  SYLiveActionButton*b=[self shelfCardForMovie:m frame:CGRectMake(x,cardY,cardWidth,cardHeight) cardWidth:cardWidth posterHeight:posterHeight];[grid addSubview:b];
 }
 grid.contentSize=CGSizeMake(w,gridHeight);self.content.contentSize=CGSizeMake(w,MAX(self.content.contentSize.height,gridY+gridHeight));[self loadVisiblePostersInShelf:grid];return 36+gridHeight;
}
- (void)addChips:(NSArray*)items action:(NSString*)action key:(NSString*)key selected:(NSString*)selected y:(CGFloat)y {
 if(![items isKindOfClass:NSArray.class]||!items.count)return;
 CGFloat w=[self layoutWidth];BOOL dark=[self isAppDarkTheme];
 UIScrollView*row=[[UIScrollView alloc]initWithFrame:CGRectMake(0,y,w,44)];
 row.showsHorizontalScrollIndicator=NO;row.showsVerticalScrollIndicator=NO;row.bounces=NO;row.scrollsToTop=NO;row.clipsToBounds=YES;row.directionalLockEnabled=YES;
 [self.content addSubview:row];
 NSDictionary*siteHealth=[action isEqualToString:@"source"]&&[self.state[@"siteHealth"] isKindOfClass:NSDictionary.class]?self.state[@"siteHealth"]:nil;
 CGFloat x=15;CGRect activeFrame=CGRectZero;BOOL hasActive=NO;
 for(id item in items){
  NSDictionary*o=[item isKindOfClass:NSDictionary.class]?item:@{@"id":item?:@"",@"name":[item isKindOfClass:NSString.class]?item:([item description]?:@"")};
  NSString*t=[o[@"name"] isKindOfClass:NSString.class]?o[@"name"]:@"";
  id raw=o[@"id"]?:o[@"index"]?:@"";NSString*v=[raw respondsToSelector:@selector(stringValue)]?[raw stringValue]:[raw description];
  BOOL isSelected=[v isEqualToString:selected];
  NSString*display=t;
  NSDictionary*sh=siteHealth&&v.length&&[siteHealth[v] isKindOfClass:NSDictionary.class]?siteHealth[v]:nil;
  if(sh)display=[NSString stringWithFormat:@"%@ %@",[sh[@"ok"] boolValue]?@"●":@"○",t];
  NSMutableDictionary*d=[NSMutableDictionary dictionaryWithObject:v?:@"" forKey:@"id"];
  if([action isEqualToString:@"filter-option"])d[@"key"]=[o[@"key"] isKindOfClass:NSString.class]?o[@"key"]:@"";
  SYLiveActionButton*b=[self button:display action:action payload:d];
  b.contentEdgeInsets=UIEdgeInsetsMake(0,13,0,13);
  UIFont*measureFont=SYMetricsFont(14,isSelected?UIFontWeightSemibold:UIFontWeightMedium,1.15);
  b.titleLabel.font=measureFont;
  CGSize textSize=[display sizeWithAttributes:@{NSFontAttributeName:measureFont}];
  CGFloat minW=[action isEqualToString:@"source"]?72.0:48.0;
  CGFloat bw=MAX(minW,ceil(textSize.width)+28.0);
  b.frame=CGRectMake(x,4,bw,36);b.layer.cornerRadius=18;b.layer.cornerCurve=kCACornerCurveContinuous;
  if(isSelected){
   b.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.20:.13];
   b.layer.borderColor=[[self accent] colorWithAlphaComponent:.48].CGColor;b.layer.borderWidth=1.0;
   [b setTitleColor:[self accent] forState:UIControlStateNormal];
   activeFrame=b.frame;hasActive=YES;
  }
  [row addSubview:b];x+=bw+6;
 }
 x+=9;
 row.contentSize=CGSizeMake(x,44);
 if(hasActive&&x>w){
  CGFloat targetX=MAX(0,MIN(x-w,CGRectGetMidX(activeFrame)-w/2.0));
  [row setContentOffset:CGPointMake(targetX,0) animated:NO];
 }
}
- (BOOL)appendMoviePageFromState:(NSDictionary*)oldState toState:(NSDictionary*)nextState {
 NSString*page=nextState[@"page"];BOOL listPage=[@[@"browse",@"search"] containsObject:page],singleCollection=[page isEqualToString:@"collection"]&&[oldState[@"stackDepth"] isEqual:nextState[@"stackDepth"]]&&[oldState[@"groups"] count]==1&&[nextState[@"groups"] count]==1;if((!listPage&&!singleCollection)||![oldState[@"page"] isEqualToString:page]||![oldState[@"site"] isEqual:nextState[@"site"]]||![oldState[@"title"] isEqual:nextState[@"title"]]||![oldState[@"query"] isEqual:nextState[@"query"]]||![oldState[@"selectedFilters"] isEqual:nextState[@"selectedFilters"]]||![oldState[@"columns"] isEqual:nextState[@"columns"]]||![oldState[@"next"] length]||[nextState[@"loading"] boolValue]||[nextState[@"error"] length])return NO;
 NSArray*oldItems=oldState[@"items"],*newItems=nextState[@"items"];if(![oldItems isKindOfClass:NSArray.class]||![newItems isKindOfClass:NSArray.class]||newItems.count<=oldItems.count)return NO;
 for(NSUInteger i=0;i<oldItems.count;i++)if(![oldItems[i][@"id"] isEqual:newItems[i][@"id"]])return NO;
 UIScrollView*grid=nil;for(UIView*view in self.content.subviews)if([view isKindOfClass:UIScrollView.class]&&view.tag==9301){grid=(UIScrollView*)view;break;}if(!grid)return NO;
 self.state=nextState;CGFloat w=[self layoutWidth];NSUInteger columns=[self shelfColumnCount];CGFloat gap=10,cardWidth=(w-32-gap*(columns-1))/columns,posterHeight=cardWidth*1.43,cardHeight=posterHeight+40,rowGap=14;NSUInteger newRows=(newItems.count+columns-1)/columns;CGFloat oldHeight=grid.frame.size.height,newHeight=newRows*cardHeight+(newRows?((newRows-1)*rowGap):0),delta=MAX(0,newHeight-oldHeight);
 for(NSUInteger index=oldItems.count;index<newItems.count;index++){
  NSDictionary*m=newItems[index];NSUInteger column=index%columns,rowIndex=index/columns;CGFloat x=16+column*(cardWidth+gap),cardY=rowIndex*(cardHeight+rowGap);SYLiveActionButton*b=[self shelfCardForMovie:m frame:CGRectMake(x,cardY,cardWidth,cardHeight) cardWidth:cardWidth posterHeight:posterHeight];[grid addSubview:b];
 }
 grid.frame=CGRectMake(grid.frame.origin.x,grid.frame.origin.y,w,newHeight);grid.contentSize=CGSizeMake(w,newHeight);if(delta>0)for(UIView*view in self.content.subviews)if(view!=grid&&CGRectGetMinY(view.frame)>=CGRectGetMaxY(grid.frame)-delta-1)view.frame=CGRectOffset(view.frame,0,delta);
 for(UIView*view in self.content.subviews)if([view isKindOfClass:UILabel.class]){UILabel*label=(UILabel*)view;if(CGRectGetMaxY(label.frame)<=CGRectGetMinY(grid.frame)&&[label.text containsString:@"部"]){NSString*title=label.text;NSRange range=[title rangeOfString:@" · "];if(range.location!=NSNotFound)label.text=[NSString stringWithFormat:@"%@ · %lu部",[title substringToIndex:range.location],(unsigned long)newItems.count];}}
 SYLiveActionButton*more=nil;for(UIView*view in self.content.subviews)if([view isKindOfClass:SYLiveActionButton.class]&&[((SYLiveActionButton*)view).action isEqualToString:@"more"]){more=(SYLiveActionButton*)view;break;}
 if(![nextState[@"next"] isKindOfClass:NSString.class]||![nextState[@"next"] length])[more removeFromSuperview];self.content.contentSize=CGSizeMake(w,MAX(self.content.contentSize.height,CGRectGetMaxY(grid.frame)+(more.superview?more.frame.size.height+20:20)));[self loadVisiblePostersInShelf:grid];return YES;
}
- (BOOL)applyHeroCarouselState:(NSDictionary*)next {
 if(![self.state[@"page"] isEqualToString:@"home"]||![next[@"page"] isEqualToString:@"home"]||!self.heroCard||!self.heroPoster||!self.heroTitleLabel||!self.heroSubtitleLabel)return NO;
 NSMutableDictionary*previous=[self.state mutableCopy],*updated=[next mutableCopy];[previous removeObjectForKey:@"heroIndex"];[updated removeObjectForKey:@"heroIndex"];[previous removeObjectForKey:@"hero"];[updated removeObjectForKey:@"hero"];if(![previous isEqual:updated])return NO;
 NSArray*picks=[next[@"picks"] isKindOfClass:NSArray.class]?next[@"picks"]:@[];NSDictionary*movie=[next[@"hero"] isKindOfClass:NSDictionary.class]?next[@"hero"]:nil;if(picks.count<2||!self.heroPickerControl||!movie)return NO;
 NSUInteger selected=[next[@"heroIndex"] respondsToSelector:@selector(unsignedIntegerValue)]?[next[@"heroIndex"] unsignedIntegerValue]%picks.count:0;self.state=next;self.heroCard.payload=@{@"id":movie[@"id"]?:@"",@"source":movie[@"source"]?:next[@"site"]?:@""};self.heroTitleLabel.text=[NSString stringWithFormat:@"▶  %@",movie[@"title"]?:@"今日精选"];self.heroSubtitleLabel.text=movie[@"subtitle"]?:movie[@"metadata"]?:@"查看选集";if(self.heroBadgeLabel){NSString*bt=[movie[@"badge"] isKindOfClass:NSString.class]?movie[@"badge"]:@"";self.heroBadgeLabel.text=bt;self.heroBadgeLabel.hidden=!bt.length;}
 self.heroPoster.image=nil;self.heroPoster.accessibilityHint=movie[@"imageReferer"]?:@"";[self setPosterAssetKeys:self.heroPoster forMovie:movie];NSArray*urls=[movie[@"imageURLs"] isKindOfClass:NSArray.class]?movie[@"imageURLs"]:@[];[self loadPosters:urls into:self.heroPoster];self.heroPickerControl.numberOfPages=picks.count;self.heroPickerControl.currentPage=selected;
 return YES;
}
- (void)applyDetailPoster:(NSDictionary*)movie {
 id rawID=movie[@"id"];NSString*movieID=(rawID==nil||rawID==NSNull.null)?@"" : [rawID description];
 if(!movieID.length||[self.detailPosterMovieID isEqualToString:movieID])return;
 self.detailPosterMovieID=movieID;self.detailPlayerContainer.posterImageView.image=nil;[self.detailPlayerContainer setPosterVisible:YES animated:NO];
 self.detailPlayerContainer.posterImageView.accessibilityHint=movie[@"imageReferer"]?:@"";
 [self setPosterAssetKeys:self.detailPlayerContainer.posterImageView forMovie:movie];
 [self loadPosters:[movie[@"imageURLs"] isKindOfClass:NSArray.class]?movie[@"imageURLs"]:@[] into:self.detailPlayerContainer.posterImageView];
}
// 系统字号变化：清空缓存状态后整页重建，固定行高与 sizeToFit 测量一起更新；滚动位置由 applyState 保留并夹取。
- (void)contentSizeCategoryChanged:(NSNotification*)note {
 if(![self.state isKindOfClass:NSDictionary.class])return;
 NSDictionary*state=self.state;self.state=nil;[self applyState:state];
}
- (void)applyState:(NSDictionary*)state {NSDictionary*next=[state isKindOfClass:NSDictionary.class]?state:@{};if(self.state&&[self.state isEqual:next])return;if(self.state&&[self applyHeroCarouselState:next])return;if(self.state&&[self appendMoviePageFromState:self.state toState:next])return;if(self.state&&[self applyDetailFastState:next])return;CGPoint previousOffset=self.content.contentOffset;self.state=next;BOOL dark=[self isAppDarkTheme];UIColor*background=dark?[UIColor colorWithRed:.035 green:.055 blue:.08 alpha:1]:[UIColor colorWithRed:.953 green:.961 blue:.980 alpha:1];self.view.backgroundColor=background;self.content.backgroundColor=background;self.topBar.backgroundColor=[background colorWithAlphaComponent:.96];self.bottomBar.backgroundColor=dark?[UIColor colorWithRed:.07 green:.11 blue:.15 alpha:.96]:[UIColor colorWithRed:1 green:1 blue:1 alpha:.96];self.bottomBar.layer.borderColor=(dark?[UIColor colorWithWhite:1 alpha:.12]:[[self ink] colorWithAlphaComponent:.07]).CGColor;self.bottomBar.layer.shadowOpacity=dark?.34:.12;self.refreshControl.tintColor=[self accent];NSString*page=self.state[@"page"]?:@"home";if([page isEqualToString:@"detail"])[self applyDetailPoster:[self.state[@"movie"] isKindOfClass:NSDictionary.class]?self.state[@"movie"]:@{}];else self.detailPosterMovieID=nil;NSString*pageKey=[self renderKeyForState:self.state];BOOL resetOffset=!self.renderedPageKey||![self.renderedPageKey isEqualToString:pageKey];self.renderedPageKey=pageKey;NSString*title=self.state[@"title"]?:self.state[@"siteName"]?:@"三源影视";NSDictionary*m=self.state[@"movie"];if([page isEqualToString:@"live"])title=@"直播";if([page isEqualToString:@"detail"])title=m[@"title"]?:@"影片详情";self.titleLabel.text=title;self.titleLabel.textColor=[self ink];self.heroCard=nil;self.heroPoster=nil;self.heroTitleLabel=nil;self.heroSubtitleLabel=nil;self.heroBadgeLabel=nil;self.heroPickerControl=nil;self.backButton=nil;self.themeButton=nil;self.refreshButton=nil;self.progressScrubbing=NO;self.progressSlider=nil;self.progressCurrentLabel=nil;self.progressDurationLabel=nil;self.detailDiagLabel=nil;self.detailMuteButton=nil;self.detailSleepButton=nil;self.detailEpisodeButtons=[NSMutableArray array];self.detailRateButtons=[NSMutableArray array];for(UIView*v in self.content.subviews)if(v!=self.refreshControl)[v removeFromSuperview];for(UIView*v in self.bottomBar.subviews)[v removeFromSuperview];for(UIView*v in self.topBar.subviews)if(v!=self.titleLabel&&v!=self.topHairline)[v removeFromSuperview];if([page isEqualToString:@"detail"]||[page isEqualToString:@"collection"]||[page isEqualToString:@"diagnostics"]){NSString*backAction=[page isEqualToString:@"detail"]?@"back":([page isEqualToString:@"collection"]?@"collection-back":@"page");NSDictionary*backPayload=[page isEqualToString:@"diagnostics"]?@{@"id":@"me"}:@{};SYLiveActionButton*b=[self button:@"" action:backAction payload:backPayload];b.contentEdgeInsets=UIEdgeInsetsZero;[b setImage:[UIImage systemImageNamed:@"chevron.left" withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:20 weight:UIFontWeightSemibold]] forState:UIControlStateNormal];b.tintColor=[self ink];b.backgroundColor=UIColor.clearColor;b.layer.borderWidth=0;b.accessibilityLabel=@"返回";[self.topBar addSubview:b];self.backButton=b;self.titleLabel.textAlignment=NSTextAlignmentCenter;}else{self.titleLabel.textAlignment=NSTextAlignmentLeft;SYLiveActionButton*themeBtn=[self button:@"" action:@"theme" payload:@{@"id":dark?@"white":@"black"}];[themeBtn setImage:[UIImage systemImageNamed:dark?@"sun.max.fill":@"moon.fill" withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:18 weight:UIFontWeightMedium]] forState:UIControlStateNormal];themeBtn.contentEdgeInsets=UIEdgeInsetsZero;themeBtn.tintColor=[self ink];themeBtn.accessibilityLabel=@"切换深浅色主题";themeBtn.layer.cornerRadius=19;[self.topBar addSubview:themeBtn];self.themeButton=themeBtn;SYLiveActionButton*refreshBtn=[self button:@"" action:@"refresh" payload:@{}];[refreshBtn setImage:[UIImage systemImageNamed:@"arrow.clockwise" withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:18 weight:UIFontWeightMedium]] forState:UIControlStateNormal];refreshBtn.contentEdgeInsets=UIEdgeInsetsZero;refreshBtn.tintColor=[self ink];refreshBtn.accessibilityLabel=@"刷新当前页面";refreshBtn.layer.cornerRadius=19;[self.topBar addSubview:refreshBtn];self.refreshButton=refreshBtn;}[self layoutTopBarChrome];CGFloat w=[self layoutWidth],y=12;self.content.contentSize=CGSizeMake(w,0);if([self.state[@"loading"] boolValue]||[self.state[@"error"] length])y+=[self addTransientStatusAtY:y];
 if([page isEqualToString:@"home"]){[self addChips:self.state[@"sites"] action:@"source" key:@"id" selected:self.state[@"site"] y:y];y+=48;NSDictionary*h=self.state[@"hero"];if([h isKindOfClass:NSDictionary.class]){[self addHeroCard:h y:y];y+=216;y+=[self addHeroPickerAtY:y];}[self addChips:self.state[@"categories"] action:@"category" key:@"id" selected:@"" y:y];y+=50;NSArray*recent=[self.state[@"recent"] isKindOfClass:NSArray.class]?self.state[@"recent"]:@[];if(recent.count)y+=MAX(242,[self addShelf:recent title:@"继续观看" y:y]+18);NSArray*sections=[self.state[@"sections"] isKindOfClass:NSArray.class]?self.state[@"sections"]:@[];NSUInteger visibleSections=0;for(NSDictionary*s in sections){NSArray*items=[s[@"items"] isKindOfClass:NSArray.class]?s[@"items"]:@[];if(!items.count)continue;visibleSections++;CGFloat shelfHeight=[self addShelf:items title:s[@"title"]?:@"精选" y:y];[self addMoreRoute:s[@"route"] title:s[@"title"] y:y];y+=MAX(242,shelfHeight+18);}if(!h&&!recent.count&&!visibleSections&&!([self.state[@"loading"] boolValue])&&!([self.state[@"error"] length])){[self addButton:@"首页暂时没有影片，点击重新加载" action:@"refresh" data:@{} y:y height:52];y+=60;}}
 else if([page isEqualToString:@"browse"]||[page isEqualToString:@"search"]){[self addChips:self.state[@"sites"] action:@"source" key:@"id" selected:self.state[@"site"] y:y];y+=48;self.searchField=[[UITextField alloc]initWithFrame:CGRectMake(16,y,w-102,42)];self.searchField.text=self.state[@"query"]?:@"";self.searchField.placeholder=@"搜索影片、演员、导演";self.searchField.autocorrectionType=UITextAutocorrectionTypeNo;self.searchField.autocapitalizationType=UITextAutocapitalizationTypeNone;self.searchField.spellCheckingType=UITextSpellCheckingTypeNo;self.searchField.backgroundColor=[self surface];self.searchField.textColor=[self ink];self.searchField.borderStyle=UITextBorderStyleNone;self.searchField.layer.cornerRadius=14;self.searchField.layer.cornerCurve=kCACornerCurveContinuous;self.searchField.layer.borderWidth=0.6;self.searchField.layer.borderColor=[[self ink] colorWithAlphaComponent:dark?.18:.12].CGColor;self.searchField.font=SYMetricsFont(14,UIFontWeightRegular,1.25);UIView*iconWrap=[[UIView alloc]initWithFrame:CGRectMake(0,0,34,42)];UIImageView*mg=[[UIImageView alloc]initWithImage:[[UIImage systemImageNamed:@"magnifyingglass" withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:15 weight:UIFontWeightMedium]] imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate]];mg.tintColor=[self muted];mg.frame=CGRectMake(11,13,16,16);[iconWrap addSubview:mg];self.searchField.leftView=iconWrap;self.searchField.leftViewMode=UITextFieldViewModeAlways;self.searchField.clearButtonMode=1;self.searchField.returnKeyType=UIReturnKeySearch;[self.searchField addTarget:self action:@selector(searchFieldDidSubmit:) forControlEvents:UIControlEventEditingDidEndOnExit];[self.content addSubview:self.searchField];SYLiveActionButton*searchBtn=[self button:@"搜索" action:@"search-submit" payload:@{}];searchBtn.frame=CGRectMake(w-80,y,64,42);searchBtn.layer.cornerRadius=14;searchBtn.backgroundColor=[self accent];[searchBtn setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];[self.content addSubview:searchBtn];y+=52;
  NSArray*searchHist=[self.state[@"searchHistory"] isKindOfClass:NSArray.class]?self.state[@"searchHistory"]:@[];
  if(searchHist.count){UILabel*hl=[self label:@"最近搜索" size:12 bold:YES color:[self muted]];hl.frame=CGRectMake(18,y,120,24);[self.content addSubview:hl];SYLiveActionButton*clr=[self button:@"清空" action:@"search-history-clear" payload:@{}];clr.frame=CGRectMake(w-74,y-2,58,28);clr.backgroundColor=UIColor.clearColor;clr.layer.borderWidth=0;clr.titleLabel.font=SYMetricsFont(12,UIFontWeightMedium,1.15);[clr setTitleColor:[self muted] forState:UIControlStateNormal];[self.content addSubview:clr];y+=26;[self addChips:searchHist action:@"actor-search" key:@"id" selected:self.state[@"query"]?:@"" y:y];y+=46;}
  if([page isEqualToString:@"search"]&&[self.state[@"query"] length]){
   SYLiveActionButton*crossBtn=[self button:[self.state[@"crossSiteSearching"] boolValue]?@"正在检索全部 8 大片源…":@"🔍 全网 8 站聚合搜索同名" action:@"cross-site-search" payload:@{@"id":self.state[@"query"]?:@""}];crossBtn.frame=CGRectMake(16,y,w-32,40);crossBtn.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.12];crossBtn.layer.borderColor=[[self accent] colorWithAlphaComponent:.38].CGColor;[crossBtn setTitleColor:[self accent] forState:UIControlStateNormal];[self.content addSubview:crossBtn];y+=48;
   NSArray*crossGroups=[self.state[@"crossSiteGroups"] isKindOfClass:NSArray.class]?self.state[@"crossSiteGroups"]:@[];
   for(NSDictionary*cg in crossGroups){NSArray*cgItems=[cg[@"items"] isKindOfClass:NSArray.class]?cg[@"items"]:@[];if(cgItems.count)y+=[self addShelf:cgItems title:cg[@"title"]?:@"聚合结果" y:y]+14;}
  }
  id rawChan=self.state[@"channel"];NSString*selectedCat=([page isEqualToString:@"browse"]&&rawChan&&rawChan!=[NSNull null])?([rawChan respondsToSelector:@selector(stringValue)]?[rawChan stringValue]:[rawChan description]):@"";
  [self addChips:self.state[@"categories"] action:@"category" key:@"id" selected:selectedCat y:y];y+=48;
  NSArray*allFilters=[self.state[@"filters"] isKindOfClass:NSArray.class]?self.state[@"filters"]:@[];BOOL filtersExpanded=[self.state[@"filtersExpanded"] boolValue];NSArray*shownFilters=(filtersExpanded||allFilters.count<=2)?allFilters:[allFilters subarrayWithRange:NSMakeRange(0,2)];
  NSDictionary*selFilters=[self.state[@"selectedFilters"] isKindOfClass:NSDictionary.class]?self.state[@"selectedFilters"]:@{};
  BOOL hasSelectedFilter=selFilters.count>0;
  for(NSUInteger fi=0;fi<shownFilters.count;fi++){NSDictionary*f=shownFilters[fi];[self addHeading:f[@"name"]?:@"筛选" y:y];if(fi==0&&hasSelectedFilter){SYLiveActionButton*rst=[self button:@"重置筛选" action:@"filters-reset" payload:@{}];rst.frame=CGRectMake(w-98,y-2,82,30);rst.backgroundColor=UIColor.clearColor;rst.layer.borderWidth=0;rst.titleLabel.font=SYMetricsFont(12,UIFontWeightSemibold,1.15);[rst setTitleColor:[self accent] forState:UIControlStateNormal];[self.content addSubview:rst];}y+=30;NSMutableArray*opts=[NSMutableArray array];for(NSDictionary*o in f[@"options"])[opts addObject:@{@"id":o[@"id"]?:@"",@"name":o[@"name"]?:@"",@"key":f[@"query"]?:@""}];[self addChips:opts action:@"filter-option" key:@"key" selected:f[@"selected"] y:y];y+=46;}
  if(allFilters.count>2){[self addButton:filtersExpanded?@"收起更多筛选 ⌃":@"展开更多筛选条件 ＋" action:@"filters-expanded" data:@{} y:y height:38];y+=44;}
  NSArray*browseItems=[self.state[@"items"] isKindOfClass:NSArray.class]?self.state[@"items"]:@[];
  CGFloat shelfHeight=[self addShelf:browseItems title:self.state[@"title"]?:@"影片" y:y];
  if(browseItems.count)y+=MAX(240,shelfHeight+16);
  else if(![self.state[@"loading"] boolValue]&&![self.state[@"error"] length]){
   UIView*empty=[self makeCardPanel:CGRectMake(16,y+6,w-32,102)];[self.content addSubview:empty];
   NSString*et=[page isEqualToString:@"search"]?[NSString stringWithFormat:@"未在 %@ 找到“%@”",self.state[@"siteName"]?:@"当前片源",self.state[@"query"]?:@""]:@"当前筛选条件下暂无影片";
   UILabel*el=[self label:et size:14 bold:YES color:[self ink]];el.frame=CGRectMake(14,14,w-60,26);el.textAlignment=NSTextAlignmentCenter;[empty addSubview:el];
   SYLiveActionButton*ea=[self button:[page isEqualToString:@"search"]?@"🔍 全网 8 站聚合搜索":@"重置筛选条件" action:[page isEqualToString:@"search"]?@"cross-site-search":@"filters-reset" payload:[page isEqualToString:@"search"]?@{@"id":self.state[@"query"]?:@""}:@{}];
   ea.frame=CGRectMake(14,50,w-60,38);ea.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.12];[ea setTitleColor:[self accent] forState:UIControlStateNormal];[empty addSubview:ea];y+=120;
  }
  if([self.state[@"next"] isKindOfClass:NSString.class]&&[(NSString*)self.state[@"next"] length]){[self addButton:@"加载更多" action:@"more" data:@{} y:y height:44];y+=52;}
 }
 else if([page isEqualToString:@"discover"]){[self addChips:self.state[@"sites"] action:@"source" key:@"id" selected:self.state[@"site"] y:y];y+=48;NSArray*tabs=[self.state[@"discoverTabs"] isKindOfClass:NSArray.class]?self.state[@"discoverTabs"]:@[@{@"id":@"0",@"name":@"上映表"},@{@"id":@"1",@"name":@"Netflix"},@{@"id":@"2",@"name":@"专题"},@{@"id":@"3",@"name":@"排行榜"}];[self addChips:tabs action:@"discover-tab" key:@"id" selected:[self.state[@"discoverTab"] stringValue] y:y];y+=48;BOOL isTimeline=(!self.state[@"discoverTimeline"]||[self.state[@"discoverTimeline"] boolValue])&&[self.state[@"discoverTab"] integerValue]==0;if(isTimeline){[self addChips:self.state[@"years"] action:@"discover-year" key:@"id" selected:[self.state[@"discoverYear"] stringValue] y:y];y+=48;NSMutableArray*months=[NSMutableArray array];for(NSUInteger month=1;month<=12;month++)[months addObject:@{@"id":[NSString stringWithFormat:@"%lu",(unsigned long)month],@"name":[NSString stringWithFormat:@"%lu月",(unsigned long)month]}];[self addChips:months action:@"discover-month" key:@"id" selected:[self.state[@"discoverMonth"] stringValue] y:y];y+=48;}NSArray*items=[self.state[@"items"] isKindOfClass:NSArray.class]?self.state[@"items"]:@[];NSArray*groups=[self.state[@"groups"] isKindOfClass:NSArray.class]?self.state[@"groups"]:@[];NSArray*sections=[self.state[@"sections"] isKindOfClass:NSArray.class]?self.state[@"sections"]:@[];if(items.count)y+=[self addShelf:items title:@"发现" y:y]+16;for(NSDictionary*g in groups){NSArray*groupItems=[g[@"items"] isKindOfClass:NSArray.class]?g[@"items"]:@[];if(groupItems.count)y+=[self addShelf:groupItems title:g[@"title"]?:@"近期更新" y:y]+16;}for(NSDictionary*s in sections){NSArray*sectionItems=[s[@"items"] isKindOfClass:NSArray.class]?s[@"items"]:@[];if(!sectionItems.count)continue;CGFloat shelfHeight=[self addShelf:sectionItems title:s[@"title"]?:@"精选" y:y];[self addMoreRoute:s[@"route"] title:s[@"title"] y:y];y+=shelfHeight+16;}if(!items.count&&!groups.count&&!sections.count&&![self.state[@"loading"] boolValue]&&![self.state[@"error"] length]){UIView*empty=[self makeCardPanel:CGRectMake(16,y+6,w-32,102)];[self.content addSubview:empty];UILabel*el=[self label:isTimeline?@"所选年月暂无排期":@"此栏目暂时没有内容" size:14 bold:YES color:[self ink]];el.frame=CGRectMake(14,14,w-60,26);el.textAlignment=NSTextAlignmentCenter;[empty addSubview:el];SYLiveActionButton*ea=[self button:isTimeline?@"回到当月":@"↻ 重新加载" action:isTimeline?@"discover-reset-date":@"refresh" payload:@{}];ea.frame=CGRectMake(14,50,w-60,38);ea.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.12];[ea setTitleColor:[self accent] forState:UIControlStateNormal];[empty addSubview:ea];y+=120;}if([self.state[@"next"] isKindOfClass:NSString.class]&&[(NSString*)self.state[@"next"] length]){[self addButton:@"加载更多" action:@"discover-more" data:@{} y:y height:44];y+=52;}}
 else if([page isEqualToString:@"collection"]){NSArray*groups=[self.state[@"groups"] isKindOfClass:NSArray.class]?self.state[@"groups"]:@[];BOOL any=NO;for(NSDictionary*g in groups){NSArray*gi=[g[@"items"] isKindOfClass:NSArray.class]?g[@"items"]:@[];if(!gi.count)continue;any=YES;y+=MAX(240,[self addShelf:gi title:g[@"title"]?:@"专题" y:y]+16);}if(!any&&![self.state[@"loading"] boolValue]&&![self.state[@"error"] length]){[self addButton:@"暂无影片，点击返回" action:@"collection-back" data:@{} y:y+6 height:52];y+=66;}if([self.state[@"next"] isKindOfClass:NSString.class]&&[(NSString*)self.state[@"next"] length]){[self addButton:@"加载更多" action:@"more" data:@{} y:y height:44];y+=52;}}
 else if([page isEqualToString:@"detail"]){
  if([self.state[@"playURLs"] count]>0){
   CGFloat fourth=(w-50)/4.0;
   SYLiveActionButton*rw=[self button:@"↺ -15s" action:@"player-seek" payload:@{@"id":@"-15"}];rw.frame=CGRectMake(16,y,fourth,38);rw.titleLabel.adjustsFontSizeToFitWidth=YES;rw.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:rw];
   SYLiveActionButton*skip=[self button:@"跳过片头" action:@"player-skip-intro" payload:@{}];skip.frame=CGRectMake(22+fourth,y,fourth,38);skip.titleLabel.adjustsFontSizeToFitWidth=YES;skip.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:skip];
   SYLiveActionButton*ff=[self button:@"↻ +15s" action:@"player-seek" payload:@{@"id":@"15"}];ff.frame=CGRectMake(28+fourth*2,y,fourth,38);ff.titleLabel.adjustsFontSizeToFitWidth=YES;ff.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:ff];
   SYLiveActionButton*asp=[self button:@"画面比例" action:@"player-aspect" payload:@{}];asp.frame=CGRectMake(34+fourth*3,y,fourth,38);asp.titleLabel.adjustsFontSizeToFitWidth=YES;asp.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:asp];
   y+=44;
   CGFloat third=(w-56)/3.0;
   SYLiveActionButton*muteBtn=[self button:[self.state[@"playerMuted"] boolValue]?@"🔇 已静音":@"🔊 声音" action:@"player-mute" payload:@{}];muteBtn.frame=CGRectMake(16,y,third,38);muteBtn.titleLabel.adjustsFontSizeToFitWidth=YES;muteBtn.titleLabel.minimumScaleFactor=0.8;self.detailMuteButton=muteBtn;[self.content addSubview:muteBtn];
   NSString*sleepMode=[self.state[@"sleepTimerMode"] isKindOfClass:NSString.class]?self.state[@"sleepTimerMode"]:@"off";
   NSString*sleepTitle=[sleepMode isEqualToString:@"episode"]?@"🌙 播完本集":[sleepMode isEqualToString:@"15"]?@"🌙 15分钟":[sleepMode isEqualToString:@"30"]?@"🌙 30分钟":[sleepMode isEqualToString:@"60"]?@"🌙 60分钟":@"🌙 定时";
   SYLiveActionButton*sleepBtn=[self button:sleepTitle action:@"player-sleep-timer" payload:@{}];sleepBtn.frame=CGRectMake(22+third,y,third,38);self.detailSleepButton=sleepBtn;sleepBtn.titleLabel.adjustsFontSizeToFitWidth=YES;sleepBtn.titleLabel.minimumScaleFactor=0.8;if(![sleepMode isEqualToString:@"off"]){sleepBtn.backgroundColor=[[self accent] colorWithAlphaComponent:.15];[sleepBtn setTitleColor:[self accent] forState:UIControlStateNormal];}[self.content addSubview:sleepBtn];
   SYLiveActionButton*switchBtn=[self button:@"⇄ 换线" action:@"player-switch-line" payload:@{}];switchBtn.frame=CGRectMake(28+third*2,y,third,38);switchBtn.titleLabel.adjustsFontSizeToFitWidth=YES;switchBtn.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:switchBtn];
   y+=44;
   CGFloat fifth=(w-56)/5.0;NSString*selectedRate=[self.state[@"playbackRate"] stringValue]?:@"1";
   NSArray*rateItems=@[@{@"name":@"0.75×",@"id":@"0.75"},@{@"name":@"1×",@"id":@"1"},@{@"name":@"1.25×",@"id":@"1.25"},@{@"name":@"1.5×",@"id":@"1.5"},@{@"name":@"2×",@"id":@"2"}];
   for(NSUInteger ri=0;ri<rateItems.count;ri++){NSDictionary*rateItem=rateItems[ri];SYLiveActionButton*rateBtn=[self button:rateItem[@"name"] action:@"playback-rate" payload:@{@"id":rateItem[@"id"]}];rateBtn.frame=CGRectMake(16+ri*(fifth+6),y,fifth,38);rateBtn.layer.cornerRadius=19;rateBtn.titleLabel.adjustsFontSizeToFitWidth=YES;rateBtn.titleLabel.minimumScaleFactor=0.8;if([rateItem[@"id"] isEqualToString:selectedRate]){rateBtn.backgroundColor=[[self accent] colorWithAlphaComponent:.15];rateBtn.layer.borderColor=[[self accent] colorWithAlphaComponent:.42].CGColor;rateBtn.layer.borderWidth=1.0;[rateBtn setTitleColor:[self accent] forState:UIControlStateNormal];}[self.detailRateButtons addObject:rateBtn];[self.content addSubview:rateBtn];}
   y+=48;
   // 进度由当前原生内核确认后直接更新；拖动松手提交一次绝对 seek。
   double snapshotDuration=[self.state[@"playDuration"] respondsToSelector:@selector(doubleValue)]?[self.state[@"playDuration"] doubleValue]:0;
   double snapshotTime=[self.state[@"playTime"] respondsToSelector:@selector(doubleValue)]?[self.state[@"playTime"] doubleValue]:0;
   self.progressCurrentLabel=[self label:[self formatDuration:snapshotTime] size:12 bold:NO color:[self muted]];self.progressCurrentLabel.textAlignment=NSTextAlignmentCenter;self.progressCurrentLabel.frame=CGRectMake(16,y,44,30);[self.content addSubview:self.progressCurrentLabel];
   self.progressSlider=[[UISlider alloc]initWithFrame:CGRectMake(64,y,w-128,30)];self.progressSlider.minimumValue=0;self.progressSlider.maximumValue=MAX(1,snapshotDuration);self.progressSlider.value=MIN(MAX(0,snapshotTime),self.progressSlider.maximumValue);self.progressSlider.minimumTrackTintColor=[self accent];[self.progressSlider addTarget:self action:@selector(progressSliderChanged:) forControlEvents:UIControlEventValueChanged];[self.progressSlider addTarget:self action:@selector(progressSliderReleased:) forControlEvents:UIControlEventTouchUpInside|UIControlEventTouchUpOutside|UIControlEventTouchCancel];[self.content addSubview:self.progressSlider];
   self.progressDurationLabel=[self label:[self formatDuration:snapshotDuration] size:12 bold:NO color:[self muted]];self.progressDurationLabel.textAlignment=NSTextAlignmentCenter;self.progressDurationLabel.frame=CGRectMake(w-60,y,44,30);[self.content addSubview:self.progressDurationLabel];
   y+=36;
   // K1 诊断行：画质 · 引擎 · 当前线路 · 最近事件，跟随播放事件更新。
   NSString*diagLineText=[self.state[@"diagLine"] isKindOfClass:NSString.class]?self.state[@"diagLine"]:@"";
   if(diagLineText.length){UILabel*diagLabel=[self label:diagLineText size:12 bold:NO color:[self muted]];diagLabel.frame=CGRectMake(18,y,w-36,16);[diagLabel sizeToFit];CGFloat diagH=MIN(34,MAX(16,diagLabel.frame.size.height));diagLabel.frame=CGRectMake(18,y,w-36,diagH);self.detailDiagLabel=diagLabel;[self.content addSubview:diagLabel];y+=diagH+8;}
  }
  if([self layoutWidth]>=620){CGFloat posterW=MIN(340,[self layoutWidth]*0.48);[self addFeaturePoster:m y:y x:16 width:posterW];CGFloat rx=16+posterW+16,rw=[self layoutWidth]-rx-16;[self addHeading:m[@"title"]?:@"影片详情" y:y x:rx width:rw];CGFloat ry=y+34;ry+=[self addDetailErrorCardAtY:ry x:rx width:rw];ry+=[self addDetailPrimaryActionsAtY:ry x:rx width:rw];y=MAX(y+256,ry)+10;}else{[self addFeaturePoster:m y:y];y+=266;[self addHeading:m[@"title"]?:@"影片详情" y:y];y+=34;y+=[self addDetailErrorCardAtY:y];y+=[self addDetailPrimaryActionsAtY:y];}
  NSArray*labelList=[m[@"labels"] isKindOfClass:NSArray.class]?m[@"labels"]:@[];
  if(labelList.count){CGFloat lx=16;NSUInteger shown=MIN(6,labelList.count);for(NSUInteger li=0;li<shown;li++){NSString*lt=[labelList[li] isKindOfClass:NSString.class]?labelList[li]:@"";if(!lt.length)continue;UIFont*lf=SYMetricsFont(11,UIFontWeightMedium,1.15);CGFloat lw=ceil([lt sizeWithAttributes:@{NSFontAttributeName:lf}].width)+18;if(lx+lw>w-16)break;UILabel*pill=[self label:lt size:11 bold:NO color:[self accent]];pill.font=lf;pill.textAlignment=NSTextAlignmentCenter;pill.frame=CGRectMake(lx,y,lw,24);pill.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.16:.10];pill.layer.cornerRadius=12;pill.layer.cornerCurve=kCACornerCurveContinuous;pill.clipsToBounds=YES;[self.content addSubview:pill];lx+=lw+6;}y+=32;}
  NSArray*actorList=[m[@"actors"] isKindOfClass:NSArray.class]?m[@"actors"]:@[];if(actorList.count){[self addChips:actorList action:@"actor-search" key:@"id" selected:@"" y:y];y+=46;}NSString*actorsText=@"";
  BOOL summaryExpanded=[self.state[@"summaryExpanded"] boolValue];
  UILabel*l=[self label:[NSString stringWithFormat:@"%@%@",actorsText,m[@"summary"]?:@"暂无简介"] size:14 bold:NO color:[self muted]];l.frame=CGRectMake(18,y,w-36,120);[l sizeToFit];CGFloat fullSummaryH=l.frame.size.height;CGFloat summaryH=summaryExpanded?MAX(54,fullSummaryH):MAX(54,MIN(260,fullSummaryH));l.frame=CGRectMake(18,y,w-36,summaryH);[self.content addSubview:l];y+=summaryH+8;
  // H3 简介展开：只有被 260pt 截断的简介才给展开/收起按钮。
  if(fullSummaryH>260){SYLiveActionButton*summaryBtn=[self button:summaryExpanded?@"收起简介 ⌃":@"展开简介 ⌄" action:@"summary-toggle" payload:@{}];summaryBtn.frame=CGRectMake(16,y,w-32,36);[self.content addSubview:summaryBtn];y+=42;}else{y+=4;}
  if([m[@"title"] isKindOfClass:NSString.class]&&[m[@"title"] length]){SYLiveActionButton*crossDetailBtn=[self button:@"🔍 全网 8 站搜同名换源" action:@"cross-site-search" payload:@{@"id":m[@"title"]}];crossDetailBtn.frame=CGRectMake(16,y,w-32,40);[self.content addSubview:crossDetailBtn];y+=48;}
  // H4 下一集：按显示顺序取选中集的下一集（倒序时同样按显示顺序），
  // 复用已有的 episode 动作，不用新通道。
  NSString*nextEpisodeId=nil;NSString*nextEpisodeTitle=nil;
  for(NSDictionary*line in self.state[@"playSources"]){if(![line[@"selected"] boolValue])continue;NSArray*eps=[line[@"episodes"] isKindOfClass:NSArray.class]?line[@"episodes"]:@[];for(NSUInteger ei=0;ei<eps.count;ei++){if([eps[ei][@"selected"] boolValue]&&ei+1<eps.count){nextEpisodeId=[eps[ei+1][@"index"] description];nextEpisodeTitle=eps[ei+1][@"title"];break;}}break;}
  if(nextEpisodeId.length){SYLiveActionButton*nextBtn=[self button:nextEpisodeTitle.length?[NSString stringWithFormat:@"⏭ 下一集 · %@",nextEpisodeTitle]:@"⏭ 下一集" action:@"episode" payload:@{@"id":nextEpisodeId}];nextBtn.frame=CGRectMake(16,y,w-32,44);nextBtn.titleLabel.adjustsFontSizeToFitWidth=YES;nextBtn.titleLabel.minimumScaleFactor=0.8;[self.content addSubview:nextBtn];y+=52;}
  NSArray*seasons=[self.state[@"seasons"] isKindOfClass:NSArray.class]?self.state[@"seasons"]:@[];if(seasons.count>1){[self addHeading:@"季度与版本" y:y];y+=34;NSString*selectedSeason=[m[@"id"] description]?:@"";for(NSDictionary*season in seasons)if([season[@"selected"] boolValue]){selectedSeason=[season[@"id"] description]?:selectedSeason;break;}[self addChips:seasons action:@"season" key:@"id" selected:selectedSeason y:y];y+=48;}[self addHeading:@"播放线路" y:y];y+=34;NSArray*lines=[self.state[@"playSources"] isKindOfClass:NSArray.class]?self.state[@"playSources"]:@[];if(lines.count>4)y+=[self addChipMenuAtY:y items:lines action:@"play-source" selectedKey:[self.state[@"line"] stringValue] label:@"播放线路"];else{[self addChips:lines action:@"play-source" key:@"id" selected:[self.state[@"line"] stringValue] y:y];y+=48;}if([self.state[@"playURLs"] count]>1){[self addHeading:@"备用播放地址" y:y];y+=30;NSMutableArray*addresses=[NSMutableArray array];NSUInteger addressIndex=0;for(NSDictionary*address in self.state[@"playURLs"]){[addresses addObject:@{@"id":[NSString stringWithFormat:@"%lu",(unsigned long)addressIndex],@"name":[address[@"name"] length]?address[@"name"]:[NSString stringWithFormat:@"地址 %lu",(unsigned long)addressIndex+1]}];addressIndex++;}if(addresses.count>4)y+=[self addChipMenuAtY:y items:addresses action:@"play-line" selectedKey:[self.state[@"playIndex"] stringValue] label:@"备用播放地址"];else{[self addChips:addresses action:@"play-line" key:@"id" selected:[self.state[@"playIndex"] stringValue] y:y];y+=48;}}for(NSDictionary*line in lines)if([line[@"selected"] boolValue]){NSArray*all=line[@"episodes"]?:@[];NSUInteger pageSize=20,pageCount=MAX(1,(all.count+pageSize-1)/pageSize),page=MIN([self.state[@"episodePage"] unsignedIntegerValue],pageCount-1),start=page*pageSize,end=MIN(start+pageSize,all.count);[self addHeading:[NSString stringWithFormat:@"选集 · %@ 集",line[@"total"]?:@(all.count)] y:y];SYLiveActionButton*orderBtn=[self button:[self.state[@"episodeDesc"] boolValue]?@"↓ 倒序":@"↑ 正序" action:@"episode-order" payload:@{}];orderBtn.frame=CGRectMake(w-92,y-2,76,32);[self.content addSubview:orderBtn];y+=36;if(pageCount>1){NSMutableArray*pageOptions=[NSMutableArray arrayWithCapacity:pageCount];for(NSUInteger pageIndex=0;pageIndex<pageCount;pageIndex++)[pageOptions addObject:@{@"id":[NSString stringWithFormat:@"%lu",(unsigned long)pageIndex],@"name":[NSString stringWithFormat:@"%lu",(unsigned long)pageIndex+1]}];[self addChips:pageOptions action:@"episode-page" key:@"id" selected:[NSString stringWithFormat:@"%lu",(unsigned long)page] y:y];y+=46;}UILabel*pageLabel=[self label:[NSString stringWithFormat:@"第 %lu / %lu 页  ·  第 %lu–%lu 集",(unsigned long)page+1,(unsigned long)pageCount,(unsigned long)start+1,(unsigned long)end] size:12 bold:YES color:[self muted]];pageLabel.frame=CGRectMake(18,y,w-36,24);[self.content addSubview:pageLabel];y+=28;NSUInteger epCols=[self episodeColumnCount];CGFloat epGap=6,epW=(w-32-epGap*(epCols-1))/epCols;NSUInteger i=start;for(;i<end;i++){NSDictionary*ep=all[i];CGFloat col=(i-start)%epCols,row=(i-start)/epCols;NSString*t=ep[@"title"]?:[NSString stringWithFormat:@"第%lu集",(unsigned long)i+1];NSString*epIndex=ep[@"index"]?[ep[@"index"] stringValue]:[NSString stringWithFormat:@"%lu",(unsigned long)i];BOOL epSelected=[ep[@"selected"] boolValue],epWatched=[ep[@"watched"] boolValue];NSString*epLabel=(epWatched&&!epSelected)?[t stringByAppendingString:@" ✓"]:t;SYLiveActionButton*b=[self button:epLabel action:@"episode" payload:@{@"id":epIndex}];b.titleLabel.adjustsFontSizeToFitWidth=YES;b.titleLabel.minimumScaleFactor=0.78;b.frame=CGRectMake(16+col*(epW+epGap),y+row*46,epW,40);if(epSelected){b.backgroundColor=[[self accent] colorWithAlphaComponent:.16];b.layer.borderColor=[[self accent] colorWithAlphaComponent:.50].CGColor;b.layer.borderWidth=1.2;[b setTitleColor:[self accent] forState:UIControlStateNormal];}else if(epWatched){[b setTitleColor:[self muted] forState:UIControlStateNormal];}[self.detailEpisodeButtons addObject:b];[self.content addSubview:b];}y+=((end-start+epCols-1)/epCols)*46+8;break;}}
 else if([page isEqualToString:@"saved"]||[page isEqualToString:@"me"]){if([page isEqualToString:@"me"]){[self addChips:@[@{@"name":@"收藏",@"id":@"favorites"},@{@"name":@"观看记录",@"id":@"history"},@{@"name":@"设置",@"id":@"settings"}] action:@"me-tab" key:@"id" selected:self.state[@"meTab"]?:@"favorites" y:y];y+=50;}if([page isEqualToString:@"me"]&&[self.state[@"meTab"] isEqualToString:@"settings"]){UIView*themeCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"全局主题" y:y];y+=34;[self addChips:@[@{@"name":@"白色主题",@"id":@"white"},@{@"name":@"黑色主题",@"id":@"black"}] action:@"theme" key:@"id" selected:self.state[@"theme"]?:@"white" y:y];y+=48;y=[self endGroupCard:themeCard atY:y];UIView*displayCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"片库显示" y:y];y+=36;UILabel*colHint=[self label:@"宽屏会自动增加栏数，保持海报可读。" size:12 bold:NO color:[self muted]];colHint.frame=CGRectMake(18,y,w-36,20);colHint.numberOfLines=1;[self.content addSubview:colHint];y+=26;[self addButton:[self.state[@"adultEnabled"] boolValue]?@"关闭 18+ 分类":@"我已满 18 岁，启用 18+ 分类" action:@"adult-toggle" data:@{} y:y height:46];y+=54;if([self.state[@"showAgeGate"] boolValue]){[self addButton:@"我已年满 18 周岁，继续" action:@"age-confirm" data:@{} y:y height:44];y+=50;[self addButton:@"返回" action:@"age-cancel" data:@{} y:y height:42];y+=48;}[self addChips:@[@{@"name":@"3 列",@"id":@"3"},@{@"name":@"4 列",@"id":@"4"},@{@"name":@"5 列",@"id":@"5"},@{@"name":@"6 列",@"id":@"6"}] action:@"columns" key:@"id" selected:self.state[@"columns"] y:y];y+=52;y=[self endGroupCard:displayCard atY:y];UIView*playbackCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"播放设置" y:y];y+=34;[self addButton:[self.state[@"cleanHLS"] boolValue]?@"✓ 过滤播放清单广告（开）":@"过滤播放清单广告（关）" action:@"toggle-clean-hls" data:@{} y:y height:44];y+=50;[self addButton:[self.state[@"autoNext"] boolValue]?@"✓ 自动连播下一集（开）":@"自动连播下一集（关）" action:@"toggle-auto-next" data:@{} y:y height:44];y+=50;[self addChips:@[@{@"name":@"片头 60s",@"id":@"60"},@{@"name":@"片头 90s",@"id":@"90"},@{@"name":@"片头 120s",@"id":@"120"}] action:@"skip-intro-setting" key:@"id" selected:[self.state[@"skipIntroSeconds"] stringValue]?:@"90" y:y];y+=48;[self addChips:@[@{@"name":@"片尾关",@"id":@"0"},@{@"name":@"片尾 60s",@"id":@"60"},@{@"name":@"片尾 90s",@"id":@"90"},@{@"name":@"片尾 120s",@"id":@"120"}] action:@"skip-outro-setting" key:@"id" selected:[self.state[@"skipOutroSeconds"] stringValue]?:@"0" y:y];y+=48;[self addChips:@[@{@"name":@"画面适应",@"id":@"fit"},@{@"name":@"画面铺满",@"id":@"fill"},@{@"name":@"画面拉伸",@"id":@"stretch"}] action:@"aspect-setting" key:@"id" selected:self.state[@"aspectMode"]?:@"fit" y:y];y+=48;[self addChips:@[@{@"name":@"0.5×",@"id":@"0.5"},@{@"name":@"0.75×",@"id":@"0.75"},@{@"name":@"1×",@"id":@"1"},@{@"name":@"1.25×",@"id":@"1.25"},@{@"name":@"1.5×",@"id":@"1.5"},@{@"name":@"2×",@"id":@"2"}] action:@"playback-rate" key:@"id" selected:[self.state[@"playbackRate"] stringValue] y:y];y+=48;[self addChips:@[@{@"name":@"定时关",@"id":@"off"},@{@"name":@"播完本集",@"id":@"episode"},@{@"name":@"15分钟",@"id":@"15"},@{@"name":@"30分钟",@"id":@"30"},@{@"name":@"60分钟",@"id":@"60"}] action:@"sleep-timer-setting" key:@"id" selected:self.state[@"sleepTimerMode"]?:@"off" y:y];y+=52;y=[self endGroupCard:playbackCard atY:y];UIView*sitesCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"全网片源连通性监测" y:y];y+=34;[self addButton:@"⚡ 一键检测全部 8 大片源延迟" action:@"probe-all-sites" data:@{} y:y height:42];y+=48;NSDictionary*siteHealth=[self.state[@"siteHealth"] isKindOfClass:NSDictionary.class]?self.state[@"siteHealth"]:@{};NSArray*sitesList=[self.state[@"sites"] isKindOfClass:NSArray.class]?self.state[@"sites"]:@[];NSDictionary*fastestSite=nil;for(NSDictionary*s in sitesList){NSDictionary*h=siteHealth[s[@"id"]];if([h[@"ok"] boolValue]&&(!fastestSite||[h[@"ms"] doubleValue]<[siteHealth[fastestSite[@"id"]][@"ms"] doubleValue]))fastestSite=s;}if(fastestSite&&![fastestSite[@"id"] isEqual:self.state[@"site"]]){NSDictionary*h=siteHealth[fastestSite[@"id"]];[self addButton:[NSString stringWithFormat:@"切到最近片源 · %@ · %@ ms",fastestSite[@"name"]?:fastestSite[@"id"],h[@"ms"]?:@0] action:@"source" data:@{@"id":fastestSite[@"id"]} y:y height:42];y+=48;}for(NSDictionary*s in sitesList){NSString*sid=s[@"id"]?:@"",*sname=s[@"name"]?:sid;BOOL isCurrent=[sid isEqualToString:self.state[@"site"]];NSDictionary*h=siteHealth[sid];NSString*statusText=@"○ 未测试";if(h&&[h isKindOfClass:NSDictionary.class]){if([h[@"ok"] boolValue]){double ms=[h[@"ms"] doubleValue];NSString*tier=ms<300?@"极速":(ms<800?@"良好":@"较慢");statusText=[NSString stringWithFormat:@"● %@ms · %@",h[@"ms"]?:@0,tier];}else{NSString*reason=[h[@"status"] isKindOfClass:NSString.class]&&[h[@"status"] length]?h[@"status"]:@"连接失败";statusText=[NSString stringWithFormat:@"✕ %@",reason];}}NSString*cardTitle=[NSString stringWithFormat:@"%@%@  ·  %@",isCurrent?@"★ 当前主源 · ":@"",sname,statusText];SYLiveActionButton*sb=[self button:cardTitle action:isCurrent?@"probe-site":@"source" payload:@{@"id":sid}];sb.frame=CGRectMake(16,y,w-32,38);sb.contentHorizontalAlignment=UIControlContentHorizontalAlignmentLeft;sb.contentEdgeInsets=UIEdgeInsetsMake(0,12,0,12);if(isCurrent){sb.backgroundColor=[[self accent] colorWithAlphaComponent:dark?.18:.12];sb.layer.borderColor=[[self accent] colorWithAlphaComponent:.45].CGColor;sb.layer.borderWidth=1.0;[sb setTitleColor:[self accent] forState:UIControlStateNormal];}[self.content addSubview:sb];y+=44;}y=[self endGroupCard:sitesCard atY:y];UIView*nodeCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"当前片源节点监测" y:y];y+=34;y=[self addDataLinesAtY:y];y=[self endGroupCard:nodeCard atY:y];UIView*maintCard=[self beginGroupCardAtY:y];y+=14;[self addButton:@"恢复默认播放设置" action:@"reset-playback-prefs" data:@{} y:y height:42];y+=48;[self addButton:@"清理内存与页面缓存" action:@"clear-runtime-cache" data:@{} y:y height:42];y+=48;[self addButton:@"同步站点配置" action:@"refresh-config" data:@{} y:y height:44];y+=50;[self addButton:@"📋 播放诊断" action:@"page" data:@{@"id":@"diagnostics"} y:y height:44];y+=50;y=[self endGroupCard:maintCard atY:y];if([((NSDictionary*)([self.state[@"config"] isKindOfClass:NSDictionary.class]?self.state[@"config"]:@{}))[@"supportsAccount"] isEqual:@NO]){[self addHeading:@"此来源使用公开片库" y:y];y+=34;}else if(![self.state[@"user"] isKindOfClass:NSDictionary.class]){self.accountField=[[UITextField alloc]initWithFrame:CGRectMake(16,y,w-32,42)];[self styleInputField:self.accountField placeholder:@"原站账号" secure:NO];[self.content addSubview:self.accountField];y+=48;self.passwordField=[[UITextField alloc]initWithFrame:CGRectMake(16,y,w-32,42)];[self styleInputField:self.passwordField placeholder:@"原站密码" secure:YES];[self.content addSubview:self.passwordField];y+=48;NSString*authErr=[self.state[@"authError"] isKindOfClass:NSString.class]?self.state[@"authError"]:@"";if(authErr.length){UILabel*ae=[self label:authErr size:12 bold:YES color:[UIColor colorWithRed:.90 green:.28 blue:.32 alpha:1]];ae.frame=CGRectMake(18,y,w-36,24);[self.content addSubview:ae];y+=28;}[self addButton:@"登录本站" action:@"login-submit" data:@{} y:y height:44];y+=52;}else{[self addButton:@"退出本站会话" action:@"logout" data:@{} y:y height:44];y+=52;}NSString*ver=[self.state[@"version"] isKindOfClass:NSString.class]?self.state[@"version"]:@"";if(ver.length){UILabel*vl=[self label:[NSString stringWithFormat:@"三源影视 v%@ · 八大独立片源",ver] size:11 bold:NO color:[self muted]];vl.frame=CGRectMake(18,y,w-36,22);vl.textAlignment=NSTextAlignmentCenter;[self.content addSubview:vl];y+=28;}}else{if([page isEqualToString:@"saved"]){[self addChips:@[@{@"name":@"收藏",@"id":@"favorites"},@{@"name":@"观看记录",@"id":@"history"}] action:@"saved-tab" key:@"id" selected:self.state[@"savedTab"]?:@"favorites" y:y];y+=48;}BOOL history=[page isEqualToString:@"saved"]?[self.state[@"savedTab"] isEqualToString:@"history"]:[self.state[@"meTab"] isEqualToString:@"history"];[self addHeading:history?@"观看记录":@"我的收藏" y:y];y+=34;NSArray*sourceFilters=[self.state[@"sourceFilters"] isKindOfClass:NSArray.class]?self.state[@"sourceFilters"]:@[];if(sourceFilters.count>1){[self addChips:sourceFilters action:@"saved-source-filter" key:@"id" selected:self.state[@"savedSourceFilter"]?:@"all" y:y];y+=48;}NSArray*savedItems=[self.state[@"items"] isKindOfClass:NSArray.class]?self.state[@"items"]:@[];if(savedItems.count){CGFloat halfW=(w-40)/2.0;BOOL byTitle=[self.state[@"savedSort"] isEqualToString:@"title"];SYLiveActionButton*sortBtn=[self button:byTitle?@"⇅ 按片名":@"⇅ 按最近" action:@"saved-sort-toggle" payload:@{}];sortBtn.frame=CGRectMake(16,y,halfW,38);[self.content addSubview:sortBtn];SYLiveActionButton*expBtn=[self button:@"📤 导出片单备份" action:@"export-saved" payload:@{}];expBtn.frame=CGRectMake(24+halfW,y,halfW,38);[self.content addSubview:expBtn];y+=46;y+=MAX(240,[self addShelf:savedItems title:history?@"观看记录":@"我的收藏" y:y]);[self addButton:[self.state[@"clearConfirm"] boolValue]?@"再次点击确认清空":(history?@"清空观看记录":@"清空收藏") action:@"clear-saved" data:@{} y:y height:42];}else{[self addButton:history?@"还没有观看记录，播放过的影片会显示在这里":@"还没有收藏影片，去首页挑选喜欢的内容吧" action:@"page" data:@{@"id":@"home"} y:y height:54];}}}
 else if([page isEqualToString:@"settings"]){UIView*themeCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"全局主题" y:y];y+=34;[self addChips:@[@{@"name":@"白色主题",@"id":@"white"},@{@"name":@"黑色主题",@"id":@"black"}] action:@"theme" key:@"id" selected:self.state[@"theme"]?:@"white" y:y];y+=48;y=[self endGroupCard:themeCard atY:y];UIView*displayCard=[self beginGroupCardAtY:y];y+=14;[self addHeading:@"我的放映室" y:y];y+=36;[self addButton:[self.state[@"adultEnabled"] boolValue]?@"关闭 18+ 分类":@"我已满 18 岁，启用 18+ 分类" action:@"adult-toggle" data:@{} y:y height:46];y+=56;[self addChips:@[@{@"name":@"3 列",@"id":@"3"},@{@"name":@"4 列",@"id":@"4"},@{@"name":@"5 列",@"id":@"5"},@{@"name":@"6 列",@"id":@"6"}] action:@"columns" key:@"id" selected:self.state[@"columns"] y:y];y+=54;y=[self endGroupCard:displayCard atY:y];UIView*sysCard=[self beginGroupCardAtY:y];y+=14;[self addButton:[self.state[@"cleanHLS"] boolValue]?@"✓ 过滤播放清单广告":@"过滤播放清单广告（关闭）" action:@"toggle-clean-hls" data:@{} y:y height:44];y+=54;[self addButton:@"检测数据线路" action:@"probe-lines" data:@{} y:y height:44];y+=50;[self addButton:@"📋 播放诊断" action:@"page" data:@{@"id":@"diagnostics"} y:y height:44];y+=50;y=[self addDataLinesAtY:y];y=[self endGroupCard:sysCard atY:y];}
 else if([page isEqualToString:@"diagnostics"]){
  [self addHeading:@"播放诊断" y:y];y+=34;
  UILabel*diagCap=[self label:@"最近 20 条播放事件，仅保存在本机；复制后可发给开发者定位问题。" size:12 bold:NO color:[self muted]];diagCap.frame=CGRectMake(18,y,w-36,32);diagCap.numberOfLines=0;[self.content addSubview:diagCap];y+=38;
  CGFloat diagHalf=(w-40)/2.0;
  SYLiveActionButton*diagCopyBtn=[self button:@"📋 复制诊断日志" action:@"diagnostics-copy" payload:@{}];diagCopyBtn.frame=CGRectMake(16,y,diagHalf,42);[self.content addSubview:diagCopyBtn];
  SYLiveActionButton*diagClearBtn=[self button:@"清空记录" action:@"diagnostics-clear" payload:@{}];diagClearBtn.frame=CGRectMake(24+diagHalf,y,diagHalf,42);[self.content addSubview:diagClearBtn];y+=52;
  NSArray*diagEntries=[self.state[@"diagnostics"] isKindOfClass:NSArray.class]?self.state[@"diagnostics"]:@[];
  if(!diagEntries.count){[self addButton:@"暂无播放记录，播放一次视频后这里会显示事件时间线" action:@"page" data:@{@"id":@"me"} y:y height:52];y+=60;}
  for(NSDictionary*entry in diagEntries){NSString*entryTitle=[entry[@"title"] length]?entry[@"title"]:@"直播";NSString*entryEp=[entry[@"episode"] length]?[NSString stringWithFormat:@" · %@",entry[@"episode"]]:@"";NSString*entryLine=[entry[@"line"] length]?[NSString stringWithFormat:@" · %@",entry[@"line"]]:@"";NSString*entryQuality=[entry[@"quality"] length]?[NSString stringWithFormat:@" · %@",entry[@"quality"]]:@"";NSString*entryEngine=[entry[@"engine"] length]?entry[@"engine"]:@"AVPlayer";NSString*entryDetail=[entry[@"detail"] length]?[NSString stringWithFormat:@"\n%@",entry[@"detail"]]:@"";NSString*entryKind=[entry[@"kindLabel"] length]?entry[@"kindLabel"]:(entry[@"kind"]?:@"事件");NSString*kindKey=[entry[@"kind"] isKindOfClass:NSString.class]?entry[@"kind"]:@"";UIColor*barColor=[kindKey isEqualToString:@"failed"]?[UIColor colorWithRed:.91 green:.30 blue:.34 alpha:1]:([kindKey isEqualToString:@"cicada"]||[kindKey isEqualToString:@"stall"]?[UIColor colorWithRed:.95 green:.60 blue:.18 alpha:1]:([kindKey isEqualToString:@"ready"]||[kindKey isEqualToString:@"cicadaReady"]?[UIColor colorWithRed:.20 green:.76 blue:.52 alpha:1]:[self accent]));NSString*headText=[NSString stringWithFormat:@"%@ · %@",entry[@"t"]?:@"",entryKind];NSString*metaText=[NSString stringWithFormat:@"%@%@%@%@ · %@%@",entryTitle,entryEp,entryLine,entryQuality,entryEngine,entryDetail];UILabel*headL=[self label:headText size:13 bold:YES color:[self ink]];UILabel*metaL=[self label:metaText size:12 bold:NO color:[self muted]];metaL.frame=CGRectMake(24,30,w-68,36);[metaL sizeToFit];CGFloat metaH=MIN(64,MAX(20,metaL.frame.size.height));CGFloat cardH=32+metaH+10;UIView*ec=[self makeCardPanel:CGRectMake(16,y,w-32,cardH)];ec.clipsToBounds=YES;[self.content addSubview:ec];UIView*stripe=[[UIView alloc]initWithFrame:CGRectMake(0,0,4,cardH)];stripe.backgroundColor=barColor;[ec addSubview:stripe];headL.frame=CGRectMake(14,9,w-60,18);headL.textColor=barColor;[ec addSubview:headL];metaL.frame=CGRectMake(14,29,w-60,metaH);[ec addSubview:metaL];y+=cardH+8;}
 }
 else if(![page isEqualToString:@"live"]){[self addHeading:@"游戏频道暂未接入" y:y];}
 NSArray*nav=@[@[@"house.fill",@"首页",@"home"],@[@"sparkles",@"发现",@"discover"],@[@"square.grid.2x2.fill",@"看啥片",@"browse"],@[@"tv.fill",@"直播",@"live"],@[@"person.crop.circle.fill",@"我的",@"me"]];CGFloat barWidth=[self tabBarWidth],nw=barWidth/nav.count;for(NSUInteger i=0;i<nav.count;i++){NSArray*n=nav[i];BOOL selected=[n[2] isEqualToString:page]||([n[2] isEqualToString:@"me"]&&([page isEqualToString:@"saved"]||[page isEqualToString:@"settings"]||[page isEqualToString:@"diagnostics"]));UIColor*color=selected?[self accent]:[self muted];SYLiveActionButton*b=[self button:@"" action:@"page" payload:@{@"id":n[2]}];b.frame=CGRectMake(i*nw+3,4,nw-6,60);b.backgroundColor=selected?[[self accent] colorWithAlphaComponent:dark?.15:.11]:UIColor.clearColor;b.layer.cornerRadius=24;b.layer.borderWidth=0;b.accessibilityLabel=n[1];if(selected)b.accessibilityTraits|=UIAccessibilityTraitSelected;UIImageView*glyph=[[UIImageView alloc]initWithImage:[[UIImage systemImageNamed:n[0] withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:21 weight:UIFontWeightSemibold]] imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate]];glyph.tintColor=color;glyph.contentMode=UIViewContentModeScaleAspectFit;glyph.frame=CGRectMake((nw-6-24)/2,8,24,24);glyph.userInteractionEnabled=NO;UILabel*caption=[self label:n[1] size:10 bold:selected color:color];caption.frame=CGRectMake(0,33,nw-6,17);caption.textAlignment=NSTextAlignmentCenter;caption.userInteractionEnabled=NO;caption.isAccessibilityElement=NO;[b addSubview:glyph];[b addSubview:caption];[self.bottomBar addSubview:b];}CGFloat contentHeight=MAX(y+48,self.content.contentSize.height);self.content.contentSize=CGSizeMake(w,contentHeight);CGFloat maxOffset=MAX(0,contentHeight-self.content.bounds.size.height);[self.content setContentOffset:CGPointMake(0,resetOffset?0:MIN(previousOffset.y,maxOffset)) animated:NO];[self.refreshControl endRefreshing];self.refreshControl.enabled=[@[@"home",@"browse",@"search",@"collection",@"discover",@"detail"] containsObject:page];self.renderedLayoutWidth=[self layoutWidth];self.backSwipe.enabled=[page isEqualToString:@"detail"]||[page isEqualToString:@"collection"]||[page isEqualToString:@"diagnostics"];[self.view setNeedsLayout];}
@end
@implementation SYController
- (void)viewDidLoad {
  [super viewDidLoad];
  self.view.backgroundColor=[UIColor colorWithRed:.953 green:.961 blue:.980 alpha:1];
  self.preferredVideoGravity=AVLayerVideoGravityResizeAspect;
  self.playbackGate=[SYPlaybackCommandGate new];
  self.playbackRuntime=[SYPlaybackRuntimeBridge new];self.playbackRuntime.delegate=self;
  self.tasks=[NSMutableDictionary dictionary];self.hlsProxy=[SYHLSProxy new];
#if defined(SY_SIMULATOR_SMOKE)
  NSURLSessionConfiguration*smokeConfig=[NSURLSessionConfiguration ephemeralSessionConfiguration];
  smokeConfig.protocolClasses=@[SYSmokeMediaProtocol.class];
  [self.hlsProxy.session invalidateAndCancel];self.hlsProxy.session=[NSURLSession sessionWithConfiguration:smokeConfig];
#endif
  NSURLSessionConfiguration*sessionConfig=[NSURLSessionConfiguration ephemeralSessionConfiguration];
  sessionConfig.timeoutIntervalForRequest=18;sessionConfig.HTTPMaximumConnectionsPerHost=6;
  self.session=[NSURLSession sessionWithConfiguration:sessionConfig];
  self.bridge=[SYBridge new];self.bridge.owner=self;
  WKWebViewConfiguration*config=[WKWebViewConfiguration new];
  config.allowsInlineMediaPlayback=YES;config.mediaTypesRequiringUserActionForPlayback=0;
  [config.userContentController addScriptMessageHandler:self.bridge name:@"native"];
  self.web=[[WKWebView alloc]initWithFrame:self.view.bounds configuration:config];
  self.web.autoresizingMask=18;self.web.navigationDelegate=self;
  self.web.backgroundColor=self.view.backgroundColor;[self.view addSubview:self.web];
  self.appScreen=[SYAppScreenController new];self.appScreen.owner=self;[self addChildViewController:self.appScreen];self.appScreen.view.frame=self.view.bounds;self.appScreen.view.autoresizingMask=18;[self.view addSubview:self.appScreen.view];[self.view sendSubviewToBack:self.web];[self.appScreen didMoveToParentViewController:self];[self.appScreen applyState:@{@"page":@"home"}];
#if defined(SY_SIMULATOR_SMOKE)
  NSString*liveFixturePath=[NSHomeDirectory() stringByAppendingPathComponent:@"Documents/sanyuan-live-cache.json"];
  NSString*liveFixture=@"#EXTM3U\n#EXTINF:-1 tvg-id=\"SMOKE1\" group-title=\"模拟器频道\",检查频道一\nhttps://smoke.invalid/live/one.m3u8\n#EXTINF:-1 tvg-id=\"SMOKE2\" group-title=\"备用频道\",检查频道二\nhttps://smoke.invalid/live/two.m3u8\n";
  NSData*liveFixtureData=[NSJSONSerialization dataWithJSONObject:@{@"url":@"https://smoke.invalid/interface.m3u",@"text":liveFixture} options:0 error:NULL];
  if(liveFixtureData)[liveFixtureData writeToFile:liveFixturePath atomically:YES];
#endif
  NSString*root=[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"Web"];
  [self.web loadFileURL:[NSURL fileURLWithPath:[root stringByAppendingPathComponent:@"index.html"] isDirectory:NO]
    allowingReadAccessToURL:[NSURL fileURLWithPath:root isDirectory:YES]];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(handleAppLifecycle:) name:@"UIApplicationDidReceiveMemoryWarningNotification" object:nil];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(handleAppLifecycle:) name:@"UIApplicationDidEnterBackgroundNotification" object:nil];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(handleAppLifecycle:) name:@"UIApplicationWillEnterForegroundNotification" object:nil];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(handleAppLifecycle:) name:@"UIApplicationDidBecomeActiveNotification" object:nil];
#if defined(SY_SIMULATOR_SMOKE)
  [self performSelector:@selector(runSmokeCheck) withObject:nil afterDelay:2];
#endif
}
#if defined(SY_SIMULATOR_SMOKE)
// Compiled only into the simulator test executable, never into the delivered IPA.
- (void)runSmokeCheck {
  self.smokeAttempts++;
  // Native mode intentionally avoids loading a second set of poster images in
  // the hidden WKWebView. Validate the native screen and bridge instead of
  // requiring DOM images that should not be fetched in this mode.
  [self.web evaluateJavaScript:@"({interfaceLoaded:!!window.NativePageAction,transportReady:!!window.NativeTransport&&window.NativeTransport.native(),rootReady:!!document.querySelector('#app'),nativeFastRender:document.querySelector('#app-page')?.children.length===0})" completionHandler:^(id result,NSError*error){
    BOOL nativeHome=[self.appScreen.state[@"page"] isEqualToString:@"home"]&&self.appScreen.content.subviews.count>0;
    NSData*encryptedPoster=[[NSData alloc]initWithBase64EncodedString:@"UirodFy8rJdy9weMp3zV14Brkzd6m4YHITwrBjbPlEnQsqs6HMV6se8qQrDJ0JwbjezFVF4kyuXLEx9X1k5smLh5ODdMK+FdiKr7l0Edsus=" options:0];NSArray*posterKeys=self.appScreen.state[@"posterKeysBySite"][@"kkapp"];UIImage*decodedPoster=SYPosterImage(encryptedPoster,posterKeys,1);BOOL posterDecoder=decodedPoster&&decodedPoster.size.width==2&&decodedPoster.size.height==2;
    if([result isKindOfClass:NSDictionary.class]&&[result[@"interfaceLoaded"] boolValue]&&[result[@"transportReady"] boolValue]&&[result[@"rootReady"] boolValue]&&[result[@"nativeFastRender"] boolValue]&&nativeHome&&self.appScreen.bottomBar.subviews.count>=5&&posterDecoder){
      NSMutableDictionary*smoke=[result mutableCopy];smoke[@"encryptedPosterDecoder"]=@YES;NSData*data=[NSJSONSerialization dataWithJSONObject:smoke options:NSJSONWritingPrettyPrinted error:NULL];
      NSString*path=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-smoke.json"];
      [data writeToFile:path atomically:YES];
      self.smokeNavigationDebug=[@{@"phase":@"home-smoke-passed"} mutableCopy];[self writeSmokeNavigationDebug];
      [self sendPageAction:@"page" payload:@{@"id":@"discover"}];
      self.smokeNavigationDebug[@"phase"]=@"discover-action-sent";[self writeSmokeNavigationDebug];
      [self performSelector:@selector(runDiscoverSmoke) withObject:nil afterDelay:3];return;
    }
    if(self.smokeAttempts<30)[self performSelector:@selector(runSmokeCheck) withObject:nil afterDelay:2];
  }];
 }
- (void)runDiscoverSmoke {
  NSDictionary*pageState=self.appScreen.state?:@{};
  BOOL nativeDiscover=[pageState[@"page"] isEqualToString:@"discover"]&&self.appScreen.bottomBar.subviews.count>=5&&self.appScreen.content.subviews.count>=4;
  id cursor=pageState[@"next"];
  BOOL cursorIsString=!cursor||cursor==NSNull.null||[cursor isKindOfClass:NSString.class];
  NSDictionary*result=@{@"nativeDiscoverPage":@(nativeDiscover),@"bottomNavigationItems":@(self.appScreen.bottomBar.subviews.count),@"nativeControls":@(self.appScreen.content.subviews.count),@"paginationCursorIsString":@(cursorIsString)};
  NSData*data=[NSJSONSerialization dataWithJSONObject:result options:NSJSONWritingPrettyPrinted error:NULL];
  [data writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-discover-smoke.json"] atomically:YES];
  [self sendPageAction:@"page" payload:@{@"id":@"home"}];
  [self performSelector:@selector(runPlaybackSmoke) withObject:nil afterDelay:2];
}
- (void)runPlaybackSmoke {
  if(!self.hlsProxy.port){if(self.smokeAttempts++<70)[self performSelector:@selector(runPlaybackSmoke) withObject:nil afterDelay:1];return;}
  if(!self.smokePlaybackStarted){self.smokePlaybackStarted=YES;self.smokePlaybackDebug=[@{@"phase":@"evaluate-started",@"proxyPort":@(self.hlsProxy.port)} mutableCopy];[self writeSmokePlaybackDebug];[self.web evaluateJavaScript:@"(()=>{if(!window.NativeTransport)return {error:'NativeTransport missing'};window.NativeTransport.syncPage({page:'detail',theme:'white',site:'smoke',siteName:'模拟器检查',movie:{id:'1',title:'原生播放器检查',metadata:'本地测试媒体',actors:[],summary:'',imageURLs:[]},playSources:[],line:0,episode:{title:'本地视频测试',index:0},playURLs:[{url:'https://smoke.invalid/video.m3u8'}],playIndex:0,loading:false});return window.NativeTransport.play('https://smoke.invalid/video.m3u8',{}, {context:'smoke:playback',cleanHLS:true,frame:{visible:true,x:0,y:360,width:390,height:220,viewportWidth:390},title:'原生播放器检查'});})()" completionHandler:^(id result,NSError*error){self.smokePlaybackDebug[@"phase"]=@"evaluate-completed";if(result)self.smokePlaybackDebug[@"javascriptResult"]=[result description]?:@"";if(error)self.smokePlaybackDebug[@"javascriptError"]=error.localizedDescription?:@"unknown";[self writeSmokePlaybackDebug];}];}
  if(!self.smokePlayerReady&&self.smokeAttempts++<70)[self performSelector:@selector(runPlaybackSmoke) withObject:nil afterDelay:2];
}
- (void)writeSmokePlaybackDebug {if(!self.smokePlaybackDebug)return;NSData*data=[NSJSONSerialization dataWithJSONObject:self.smokePlaybackDebug options:NSJSONWritingPrettyPrinted error:NULL];if(data)[data writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-playback-smoke-debug.json"] atomically:YES];}
- (void)writeSmokeNavigationDebug {if(!self.smokeNavigationDebug)return;NSData*data=[NSJSONSerialization dataWithJSONObject:self.smokeNavigationDebug options:NSJSONWritingPrettyPrinted error:NULL];if(data)[data writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-navigation-smoke-debug.json"] atomically:YES];}

#endif
- (void)viewDidLayoutSubviews {[super viewDidLayoutSubviews];self.web.frame=self.view.bounds;self.appScreen.view.frame=self.view.bounds;if(self.liveScreen)self.liveScreen.view.frame=self.view.bounds;}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
}
- (void)didReceiveMemoryWarning {
  [super didReceiveMemoryWarning];
  if(SYPosterImageCache)[SYPosterImageCache removeAllObjects];
  if(SYPosterImageOrder)[SYPosterImageOrder removeAllObjects];
  if(SYPosterLoadQueue)[SYPosterLoadQueue cancelAllOperations];
  if(SYPosterRequests)[SYPosterRequests removeAllObjects];
  if(self.hlsProxy&&self.hlsProxy.playlistCache)[self.hlsProxy.playlistCache removeAllObjects];
  [self.web evaluateJavaScript:@"window.NativePageAction?.('clear-runtime-cache')" completionHandler:nil];
}
- (void)playbackRuntimeRequestPlay:(SYPlaybackRuntimeBridge*)runtime {
  if(runtime!=self.playbackRuntime||![self.playbackGate desiredPlaybackWithContext:self.playContext?:@""])return;
  self.nativePausedForInterruption=NO;self.cicadaPausedForInterruption=NO;
  if(self.cicadaFallbackActive&&self.cicadaLivePlayer&&(self.cicadaPausedForBackground||UIApplication.sharedApplication.applicationState==UIApplicationStateBackground)){
    self.cicadaPausedForBackground=YES;
    return;
  }
  if(self.cicadaFallbackActive&&self.cicadaLivePlayer){[self.cicadaLivePlayer resume];if(!self.cicadaLivePlayer.paused)[runtime receivePlaybackEventForContext:self.playContext status:@"playing" currentTime:[self.cicadaLivePlayer currentPosition] duration:[self.cicadaLivePlayer duration] playing:YES wantsToPlay:YES errorMessage:@""];return;}
  if(self.nativePlayer.player){[self.nativePlayer.player play];self.nativePlayer.player.rate=self.currentVODRate>=0.5?self.currentVODRate:1;}
}
- (void)playbackRuntime:(SYPlaybackRuntimeBridge*)runtime requestPauseManually:(BOOL)manual {
  if(runtime!=self.playbackRuntime)return;
  if(manual){[self.playbackGate setWantsToPlayWithContext:self.playContext?:@"" wantsToPlay:NO];self.nativePausedForInterruption=NO;self.cicadaPausedForInterruption=NO;}
  else{self.nativePausedForInterruption=!self.cicadaFallbackActive&&self.nativePlayer.player!=nil;self.cicadaPausedForInterruption=self.cicadaFallbackActive&&self.cicadaLivePlayer!=nil;}
  if(self.cicadaFallbackActive&&self.cicadaLivePlayer){
    // Also cancel a start requested while Cicada is still preparing.
    [self.cicadaLivePlayer pause];
  }else if(self.nativePlayer.player){
    // Waiting players have a pending play intent even before their first frame.
    [self.nativePlayer.player pause];
  }
  double position=self.cicadaFallbackActive?[self.cicadaLivePlayer currentPosition]:CMTimeGetSeconds(self.nativePlayer.player.currentTime);
  double duration=self.cicadaFallbackActive?[self.cicadaLivePlayer duration]:CMTimeGetSeconds(self.nativeItem.duration);
  [runtime receivePlaybackEventForContext:self.playContext?:@"" status:@"paused" currentTime:position duration:duration playing:NO wantsToPlay:[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""] errorMessage:@""];
}
- (void)playbackRuntime:(SYPlaybackRuntimeBridge*)runtime requestSeekTo:(double)seconds sessionIdentifier:(uint64_t)sessionIdentifier {
  if(runtime!=self.playbackRuntime)return;
  [self performNativeSeekToTime:seconds sessionIdentifier:sessionIdentifier];
}
- (void)playbackRuntimeRequestPrefetchEpisode:(SYPlaybackRuntimeBridge*)runtime episodeIdentifier:(NSString*)episodeIdentifier {
  if(runtime!=self.playbackRuntime)return;
  [self sendPageAction:@"prefetch-next-episode" payload:@{ @"id":episodeIdentifier?:@"" }];
}
- (void)playbackRuntime:(SYPlaybackRuntimeBridge*)runtime loadingChanged:(BOOL)visible {
  if(runtime!=self.playbackRuntime)return;
  [self.appScreen layoutPlayerLoadingIndicator];
}
- (void)handleAppLifecycle:(NSNotification*)note {
  if([note.name isEqualToString:@"UIApplicationDidReceiveMemoryWarningNotification"]){
    [self didReceiveMemoryWarning];
  }else if([note.name isEqualToString:@"UIApplicationDidEnterBackgroundNotification"]){
    if(![self.playContext hasPrefix:@"live:"]){
      double cur=self.cicadaFallbackActive&&self.cicadaLivePlayer?[self.cicadaLivePlayer currentPosition]:CMTimeGetSeconds(self.nativePlayer.player.currentTime);
      double dur=self.cicadaFallbackActive&&self.cicadaLivePlayer?[self.cicadaLivePlayer duration]:(self.nativeItem?CMTimeGetSeconds(self.nativeItem.duration):0);
      if(__builtin_isfinite(cur)&&cur>0)[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"progress",@"time":@(cur),@"duration":@(__builtin_isfinite(dur)&&dur>0?dur:0)}];
    }
    // I1：Cicada 回退时没有画中画、锁屏也停不掉，后台会一直出声。
    // 画中画未激活时先暂停 Cicada，回前台再恢复（用户自己暂停过的不动）。
    BOOL wants=![self.playContext hasPrefix:@"live:"]?[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""]:YES;
    if(wants&&self.cicadaFallbackActive&&self.cicadaLivePlayer&&!self.cicadaLivePlayer.paused){
      BOOL pipActive=self.nativePlayer.pictureInPicture;
      if(!pipActive){[self.cicadaLivePlayer pause];self.cicadaPausedForBackground=YES;}
    }
  }else if([note.name isEqualToString:@"UIApplicationWillEnterForegroundNotification"]){
    if(self.liveScreen&&self.liveScreen.liveRendererLayer&&self.nativePlayer.player){
      self.liveScreen.liveRendererLayer.player=self.nativePlayer.player;
    }
  }else if([note.name isEqualToString:@"UIApplicationDidBecomeActiveNotification"]){
    if(self.cicadaPausedForBackground&&self.cicadaLivePlayer){
      self.cicadaPausedForBackground=NO;
      if(!self.cicadaPausedForInterruption&&[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""])[self playbackRuntimeRequestPlay:self.playbackRuntime];
    }
  }
}

- (void)layoutPlayer:(NSDictionary*)frame {
  if(!self.nativePlayer||self.nativePlayer.fullScreen)return;
  if([self.playContext hasPrefix:@"live:"]&&self.liveScreen){[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];return;}
  if(self.appScreen&&[self.appScreen.state[@"page"] isEqualToString:@"detail"]){[self.appScreen.view setNeedsLayout];[self.appScreen.view layoutIfNeeded];[self.appScreen.detailPlayerContainer setNeedsLayout];[self.appScreen.detailPlayerContainer layoutIfNeeded];if(self.cicadaFallbackActive&&self.cicadaLivePlayer)[self.appScreen.detailPlayerContainer mountRenderView:self.cicadaLivePlayer.playerView];else [self.appScreen.detailPlayerContainer mountRenderView:self.nativePlayer.view];if(self.appScreen.routePicker)[self.appScreen.playerHost bringSubviewToFront:self.appScreen.routePicker];[self.appScreen layoutPlayerLoadingIndicator];return;}
  if(![frame[@"visible"] boolValue]){
    if(!self.nativePlayer.pictureInPicture)[self stopNativePlayback];
    return;
  }
  double width=[frame[@"width"] doubleValue],height=[frame[@"height"] doubleValue];
  double x=[frame[@"x"] doubleValue],y=[frame[@"y"] doubleValue];
  double viewport=[frame[@"viewportWidth"] doubleValue];
  if(!__builtin_isfinite(width)||!__builtin_isfinite(height)||!__builtin_isfinite(x)||!__builtin_isfinite(y)||!__builtin_isfinite(viewport)||width<=0||height<=0||viewport<=0)return;
  double scale=self.web.bounds.size.width/viewport;
  CGRect rect={{x*scale,y*scale},{width*scale,height*scale}};
  if([self.playContext hasPrefix:@"live:"]&&self.liveScreen){self.nativePlayer.view.frame=self.liveScreen.playerHost.bounds;[self.liveScreen.playerHost bringSubviewToFront:self.liveScreen.routePicker];}
  else if([self.playContext hasPrefix:@"live:"])self.nativePlayer.view.frame=[self.web convertRect:rect toView:self.view];
  else self.nativePlayer.view.frame=[self.web convertRect:rect toView:self.web.scrollView];
  if(self.cicadaFallbackActive&&self.cicadaLivePlayer&&![self.playContext hasPrefix:@"live:"]&&self.nativePlayer.view.superview){UIView*cicadaView=self.cicadaLivePlayer.playerView;cicadaView.frame=self.nativePlayer.view.frame;cicadaView.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;[self.nativePlayer.view.superview addSubview:cicadaView];[self.nativePlayer.view.superview bringSubviewToFront:cicadaView];}
}
- (void)sendLiveActionScript:(NSString*)script {dispatch_async(SYMainQueue(),^{[self.web evaluateJavaScript:script completionHandler:nil];});}
- (void)sendPageAction:(NSString*)action payload:(NSDictionary*)payload {if(!action.length)return;NSArray*args=@[action,payload?:@{}];NSData*data=[NSJSONSerialization dataWithJSONObject:args options:0 error:NULL];NSString*json=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];[self sendLiveActionScript:[NSString stringWithFormat:@"window.NativePageAction&&window.NativePageAction.apply(null,%@)",json]];}
- (void)openLiveScreen {
 if(self.liveScreen){self.liveScreen.integratedMode=YES;[self.liveScreen applyState:self.liveSnapshot?:@{}];[self.appScreen.view setNeedsLayout];[self.appScreen.view layoutIfNeeded];return;}
 SYLiveScreenController*screen=[SYLiveScreenController new];screen.owner=self;screen.integratedMode=YES;self.liveScreen=screen;self.appScreen.view.hidden=NO;
 [self.appScreen addChildViewController:screen];screen.view.frame=CGRectZero;screen.view.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;[self.appScreen.view addSubview:screen.view];[screen didMoveToParentViewController:self.appScreen];[screen applyState:self.liveSnapshot?:@{}];[self.appScreen.view setNeedsLayout];[self.appScreen.view layoutIfNeeded];screen.view.alpha=0;[UIView animateWithDuration:.18 animations:^{screen.view.alpha=1;}];[self setNeedsStatusBarAppearanceUpdate];
}
- (void)closeLiveScreen {
 if([self.playContext hasPrefix:@"live:"])[self stopNativePlayback];SYLiveScreenController*screen=self.liveScreen;self.liveScreen=nil;
 if(screen){[screen willMoveToParentViewController:nil];[screen.view removeFromSuperview];[screen removeFromParentViewController];}self.appScreen.content.hidden=NO;self.appScreen.view.hidden=NO;[self.appScreen.view setNeedsLayout];[self setNeedsStatusBarAppearanceUpdate];
}
- (UIStatusBarStyle)preferredStatusBarStyle {if(self.liveScreen)return [self.liveSnapshot[@"theme"] isEqualToString:@"black"]?1:0;return self.detailStatusStyle||[self.pageSnapshot[@"theme"] isEqualToString:@"black"]?1:0;}
- (void)deliver:(NSDictionary*)result {
  NSData*data=[NSJSONSerialization dataWithJSONObject:result options:0 error:NULL];
  if(!data)return;
  NSString*json=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];
  dispatch_async(SYMainQueue(),^{[self.web evaluateJavaScript:[NSString stringWithFormat:@"window.NativeTransport&&window.NativeTransport.deliver(%@)",json] completionHandler:nil];});
}
- (void)sendPlayback:(NSDictionary*)event {
  NSDictionary*taggedEvent=event;
  NSString*eventContext=[event[@"context"] isKindOfClass:NSString.class]?event[@"context"]:@"";
  if(eventContext.length&&![eventContext hasPrefix:@"live:"]){
    if(!self.playbackAttemptID)return;
    if(![self.playbackGate acceptsIdentityWithContext:eventContext attempt:self.playbackAttemptID])return;
    uint64_t sequence=++self.playbackEventSequence;
    BOOL accepted=[event[@"status"] isEqualToString:@"progress"]?
      [self.playbackGate acceptsProgressWithContext:eventContext attempt:self.playbackAttemptID sequence:sequence position:[event[@"time"] doubleValue] duration:[event[@"duration"] doubleValue]]:
      [self.playbackGate acceptsEventWithContext:eventContext attempt:self.playbackAttemptID sequence:sequence];
    if(!accepted)return;
    NSMutableDictionary*mutableEvent=[event mutableCopy];mutableEvent[@"attemptID"]=@(self.playbackAttemptID);mutableEvent[@"eventSequence"]=@(sequence);taggedEvent=mutableEvent;
    if([event[@"status"] isEqualToString:@"progress"]){
      [self.appScreen applyProgressTime:[event[@"time"] doubleValue] duration:[event[@"duration"] doubleValue]];
    }else if([event[@"status"] isEqualToString:@"ended"]){
      if(self.pendingSeekID)[self.playbackGate cancelSeekWithContext:eventContext attempt:self.playbackAttemptID seekID:self.pendingSeekID];
      self.pendingSeekID=0;self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;self.appScreen.progressScrubbing=NO;
      [self.appScreen applyProgressTime:0 duration:[event[@"duration"] doubleValue]];
      [self.playbackGate setWantsToPlayWithContext:eventContext wantsToPlay:NO];
    }
  }
  if(eventContext.length&&![eventContext hasPrefix:@"live:"]&&self.playbackRuntime.hasActiveSession){
    NSString*status=[event[@"status"] isKindOfClass:NSString.class]?event[@"status"]:@"";
    double position=[event[@"time"] doubleValue],duration=[event[@"duration"] doubleValue];
    BOOL actuallyPlaying=self.cicadaFallbackActive?(self.cicadaLivePlayer&&!self.cicadaLivePlayer.paused):(self.nativePlayer.player.rate>0&&self.nativePlayer.player.timeControlStatus==AVPlayerTimeControlStatusPlaying);
    if([status isEqualToString:@"seekCompleted"])[self.playbackRuntime nativeSeekCompletedAtPosition:position sessionIdentifier:self.playbackRuntime.activeSessionIdentifier];
    [self.playbackRuntime receivePlaybackEventForContext:eventContext
                                                    status:status
                                               currentTime:position
                                                 duration:duration
                                                   playing:actuallyPlaying
                                              wantsToPlay:[self.playbackGate desiredPlaybackWithContext:eventContext]
                                              errorMessage:[event[@"error"] isKindOfClass:NSString.class]?event[@"error"]:@""];
    [self.appScreen layoutPlayerLoadingIndicator];
  }
#if defined(SY_SIMULATOR_SMOKE)
  if([event[@"context"] isEqualToString:@"smoke:playback"]){self.smokePlaybackDebug[@"phase"]=[event[@"status"] isKindOfClass:NSString.class]?event[@"status"]:@"playback-event";if(event[@"error"])self.smokePlaybackDebug[@"playbackError"]=event[@"error"];if(event[@"time"])self.smokePlaybackDebug[@"playbackTime"]=event[@"time"];[self writeSmokePlaybackDebug];}
  if([event[@"context"] isEqualToString:@"live:smoke-cctv2"]){NSString*livePath=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-live-video-smoke.json"];NSDictionary*old=[NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfFile:livePath]?:[NSData data] options:0 error:NULL];if(![old[@"status"] isEqualToString:@"videoReady"]){NSString*status=(self.nativeVideoReady||[event[@"status"] isEqualToString:@"videoReady"])?@"videoReady":([event[@"status"] isKindOfClass:NSString.class]?event[@"status"]:@"unknown");NSMutableDictionary*liveResult=[@{@"context":event[@"context"],@"status":status,@"proxyEnabled":@(self.liveScreen!=nil),@"rendererAttached":@(self.liveRendererAttached),@"rendererReady":@(self.liveScreen.liveRendererLayer.readyForDisplay),@"presentationWidth":@(self.nativeItem.presentationSize.width),@"presentationHeight":@(self.nativeItem.presentationSize.height),@"playURLIsLoopback":@([self.nativeItem.asset isKindOfClass:AVURLAsset.class]&&[((AVURLAsset*)self.nativeItem.asset).URL.host isEqualToString:@"127.0.0.1"]),@"proxyHTTPStatus":@(self.hlsProxy.lastHTTPStatus),@"proxyError":self.hlsProxy.lastTransportError?:@""} mutableCopy];if(event[@"error"])liveResult[@"error"]=event[@"error"];NSData*liveData=[NSJSONSerialization dataWithJSONObject:liveResult options:NSJSONWritingPrettyPrinted error:NULL];if(liveData)[liveData writeToFile:livePath atomically:YES];}}
  if([eventContext isEqualToString:@"smoke:playback"]&&[event[@"status"] isEqualToString:@"firstFrame"]&&self.nativeVideoReady)self.smokePlayerReady=YES;
  if([eventContext isEqualToString:@"smoke:playback"]&&[event[@"status"] isEqualToString:@"progress"]&&self.smokePlayerReady&&self.vodRendererLayer.readyForDisplay&&self.nativeItem.presentationSize.width>0&&self.nativeItem.presentationSize.height>0&&[event[@"time"] doubleValue]>1&&!self.smokeLiveStarted){
    self.smokeLiveStarted=YES;
    NSDictionary*result=@{@"nativePlayerReady":@YES,@"firstFrameReady":@(self.nativeVideoReady),@"rendererReady":@(self.vodRendererLayer.readyForDisplay),@"presentationWidth":@(self.nativeItem.presentationSize.width),@"presentationHeight":@(self.nativeItem.presentationSize.height),@"hlsProxyActive":@(self.smokeProxyActive),@"removedAdSegments":@(self.hlsProxy.removed),@"inlinePlayback":@(self.nativePlayer.parentViewController==self.appScreen&&self.presentedViewController==nil&&self.nativePlayer.view.superview==self.appScreen.detailPlayerContainer.stageView&&self.nativePlayer.view.frame.size.height>0&&self.nativePlayer.view.frame.size.height<self.view.bounds.size.height*0.8),@"nativePageController":@(self.appScreen.view.superview==self.view),@"playbackTime":event[@"time"],@"devicePlaybackTested":@NO};
    NSData*report=[NSJSONSerialization dataWithJSONObject:result options:NSJSONWritingPrettyPrinted error:NULL];
    [report writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-playback-smoke.json"] atomically:YES];
    [self.nativePlayer.player pause];
    [self.web evaluateJavaScript:@"window.NativeLiveAction&&window.NativeLiveAction('page','live')" completionHandler:nil];
    [self performSelector:@selector(runLiveScreenSmoke) withObject:nil afterDelay:2];
  }
  if([event[@"status"] isEqualToString:@"failed"]){
    NSData*report=[NSJSONSerialization dataWithJSONObject:event options:NSJSONWritingPrettyPrinted error:NULL];
    [report writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-playback-error.json"] atomically:YES];
  }

#endif
  NSData*data=[NSJSONSerialization dataWithJSONObject:taggedEvent options:0 error:NULL];if(!data)return;
  NSString*json=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];
  dispatch_async(SYMainQueue(),^{[self.web evaluateJavaScript:[NSString stringWithFormat:@"window.NativeTransport&&window.NativeTransport.onPlaybackEvent&&window.NativeTransport.onPlaybackEvent(%@)",json] completionHandler:nil];});
}
#if defined(SY_SIMULATOR_SMOKE)
- (void)runLiveScreenSmoke {
  self.smokeLiveAttempts++;
  if(!self.liveScreen&&self.smokeLiveAttempts<20){[self performSelector:@selector(runLiveScreenSmoke) withObject:nil afterDelay:1];return;}
  if(!self.liveScreen)return;
  if([self.liveSnapshot[@"panel"] isEqualToString:@"categories"])self.smokeLiveScrollReset=self.liveScreen.content.contentOffset.y<=1;
  if(![self.liveSnapshot[@"panel"] isEqualToString:@"categories"]){
    CGFloat bottom=MAX(0,self.liveScreen.content.contentSize.height-self.liveScreen.content.bounds.size.height);[self.liveScreen.content setContentOffset:CGPointMake(0,bottom) animated:NO];
    BOOL sentCategoryAction=NO;
    for(UIView*view in self.liveScreen.content.subviews)if([view isKindOfClass:SYLiveActionButton.class]){SYLiveActionButton*button=(SYLiveActionButton*)view;if([button.action isEqualToString:@"live-panel"]&&[button.value isEqualToString:@"categories"]){[button sendActionsForControlEvents:UIControlEventTouchUpInside];sentCategoryAction=YES;break;}}
    if(!sentCategoryAction)[self.web evaluateJavaScript:@"window.NativeLiveAction&&window.NativeLiveAction('live-panel','categories')" completionHandler:nil];
    if(self.smokeLiveAttempts<30){[self performSelector:@selector(runLiveScreenSmoke) withObject:nil afterDelay:.5];return;}
  }
  if(!self.smokeLiveCategoryLinked){
    BOOL sentAllChannels=NO;
    for(UIView*view in self.liveScreen.content.subviews)if([view isKindOfClass:SYLiveActionButton.class]){SYLiveActionButton*button=(SYLiveActionButton*)view;if([button.action isEqualToString:@"live-category"]&&[button.value isEqualToString:@"__all__"]){[button sendActionsForControlEvents:UIControlEventTouchUpInside];sentAllChannels=YES;break;}}
    if(sentAllChannels){
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(0.5*NSEC_PER_SEC)),dispatch_get_main_queue(),^{
        self.smokeLiveCategoryLinked=[self.liveSnapshot[@"panel"] isEqualToString:@"channels"]&&[self.liveSnapshot[@"category"] isEqualToString:@"__all__"];
        [self.web evaluateJavaScript:@"window.NativeLiveAction&&window.NativeLiveAction('live-panel','categories')" completionHandler:nil];
        [self performSelector:@selector(runFastLiveScreenSmoke) withObject:nil afterDelay:.75];
      });
      return;
    }
  }
  [self performSelector:@selector(runFastLiveScreenSmoke) withObject:nil afterDelay:1];
}
- (void)runFastLiveScreenSmoke {
  if(!self.liveScreen)return;
  self.smokeLiveSubviewsBeforeFast=self.liveScreen.content.subviews.count;
  [self.web evaluateJavaScript:@"(()=>{const s=window.NativeLiveSnapshot();s.title='切台响应测试';s.status='正在连接…';window.NativeTransport.syncLive(s,{fast:true});})()" completionHandler:^(id result,NSError*error){
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(0.35*NSEC_PER_SEC)),dispatch_get_main_queue(),^{[self finishLiveScreenSmoke];});
  }];
}
- (void)finishLiveScreenSmoke {
  BOOL ready=self.liveScreen&&self.liveScreen.playerHost&&self.liveScreen.content.subviews.count>=8&&[self.liveSnapshot[@"panel"] isEqualToString:@"categories"];
  self.smokeLiveFastStateApplied=self.liveScreen.content.subviews.count==self.smokeLiveSubviewsBeforeFast&&[self.liveScreen.liveTitleLabel.text isEqualToString:@"切台响应测试"];
  BOOL embedded=self.liveScreen.parentViewController==self.appScreen&&self.liveScreen.view.superview==self.appScreen.view&&self.appScreen.content.hidden&&!self.appScreen.bottomBar.hidden&&!self.presentedViewController;
  [self stopNativePlayback];self.playContext=@"live:layout-smoke";SYPlayerViewController*layoutProbe=[SYPlayerViewController new];self.nativePlayer=layoutProbe;[self.liveScreen addChildViewController:layoutProbe];layoutProbe.view.frame=CGRectZero;[self.liveScreen.playerHost addSubview:layoutProbe.view];[layoutProbe didMoveToParentViewController:self.liveScreen];[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];
  CGRect initialFrame=layoutProbe.view.frame,initialBounds=self.liveScreen.playerHost.bounds;BOOL playerAttached=layoutProbe.view.superview==self.liveScreen.playerHost;BOOL playerFillsHost=initialFrame.size.width>0&&initialFrame.size.height>0&&initialFrame.size.width==initialBounds.size.width&&initialFrame.size.height==initialBounds.size.height;
  CGRect originalScreenFrame=self.liveScreen.view.frame;self.liveScreen.view.frame=CGRectMake(0,0,MAX(240,originalScreenFrame.size.width-24),originalScreenFrame.size.height);[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];CGRect resizedFrame=layoutProbe.view.frame,resizedBounds=self.liveScreen.playerHost.bounds;BOOL resizesWithHost=resizedFrame.size.width==resizedBounds.size.width&&resizedFrame.size.height==resizedBounds.size.height&&resizedFrame.size.width>0&&resizedFrame.size.height>0;self.liveScreen.view.frame=originalScreenFrame;[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];BOOL routePickerAbovePlayer=[[self.liveScreen.playerHost.subviews lastObject] isEqual:self.liveScreen.routePicker];
  layoutProbe.player=[AVPlayer playerWithURL:[NSURL fileURLWithPath:@"/dev/null"]];[self.liveScreen layoutEmbeddedPlayer];BOOL avPlayerControllerEmbedded=[layoutProbe isKindOfClass:AVPlayerViewController.class]&&layoutProbe.view.superview==self.liveScreen.playerHost;
  self.liveScreen.view.frame=CGRectMake(0,0,MAX(240,originalScreenFrame.size.width-24),originalScreenFrame.size.height);[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];CGRect rendererFrame=layoutProbe.view.frame,rendererBounds=self.liveScreen.playerHost.bounds;BOOL rendererResizesWithHost=rendererFrame.size.width==rendererBounds.size.width&&rendererFrame.size.height==rendererBounds.size.height&&rendererFrame.size.width>0&&rendererFrame.size.height>0;self.liveScreen.view.frame=originalScreenFrame;[self.liveScreen.view setNeedsLayout];[self.liveScreen.view layoutIfNeeded];[self.liveScreen layoutEmbeddedPlayer];
  NSData*gzipFixture=[[NSData alloc]initWithBase64EncodedString:@"H4sIAAAAAAACA7MpKbOzKSjKTy9KzM1NVUjOSMzLS82xVXJ2DgkzUlIoLkksKrFVMjIwMjMEYSMDIFDQNrAwMABJ5hcgyRkjydnZlGSW5KTaPe3rfr5n5Yuupuez1z3tnfpsa/eL9VNt9CGSNvpwi4FsoEMAHdULJo0AAAA=" options:0];NSString*gzipText=[[NSString alloc]initWithData:SYGunzipEPG(gzipFixture) encoding:NSUTF8StringEncoding];BOOL gzipEPGDecoded=[gzipText containsString:@"压缩节目单测试"];
  NSDictionary*report=@{@"nativeLiveScreen":@(ready),@"embeddedLiveScreen":@(embedded),@"pinnedPlayerHost":@(self.liveScreen.playerHost!=nil),@"airplayRoutePicker":@(self.liveScreen.routePicker!=nil),@"livePlayerAttachedToHost":@(playerAttached),@"livePlayerFillsHost":@(playerFillsHost),@"livePlayerResizesWithHost":@(resizesWithHost),@"routePickerAbovePlayer":@(routePickerAbovePlayer),@"avPlayerControllerEmbedded":@(avPlayerControllerEmbedded),@"avPlayerControllerResizesWithHost":@(rendererResizesWithHost),@"visibleNativeControls":@(self.liveScreen.content.subviews.count),@"categoryActionReachedBridge":@(self.smokeLiveCategoryLinked),@"categorySwitchReturnsToTop":@(self.smokeLiveScrollReset),@"fastSwitchUpdatesWithoutRebuild":@(self.smokeLiveFastStateApplied),@"gzipEPGDecoded":@(gzipEPGDecoded)};
  NSData*data=[NSJSONSerialization dataWithJSONObject:report options:NSJSONWritingPrettyPrinted error:NULL];
  [data writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-live-smoke.json"] atomically:YES];
  [self stopNativePlayback];self.smokeLiveVideoStarted=YES;
  // The layout fixture can finish failing after this direct bridge test starts.
  // Production channel switching updates nativeSession; this injected context
  // bypasses it, so ignore only the earlier fixture's stale live callbacks.
  // Use the bundled HLS media above so this native renderer check does not
  // depend on a third-party CCTV stream staying available or decodable in CI.
  [self.web evaluateJavaScript:@"(()=>{const forward=window.NativeTransport.onPlaybackEvent;window.NativeTransport.onPlaybackEvent=event=>{if(event.context?.startsWith('live:')&&event.context!=='live:smoke-cctv2')return;forward?.(event);};return window.NativeTransport.play('https://smoke.invalid/video.m3u8',{}, {context:'live:smoke-cctv2',frame:{visible:true,x:0,y:0,width:390,height:220,viewportWidth:390},title:'直播播放器画面模拟验证'});})()" completionHandler:^(id result,NSError*error){if(error){NSDictionary*failure=@{@"context":@"live:smoke-cctv2",@"status":@"failed",@"error":error.localizedDescription?:@"播放器桥接失败"};NSData*failureData=[NSJSONSerialization dataWithJSONObject:failure options:NSJSONWritingPrettyPrinted error:NULL];[failureData writeToFile:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches/sanyuan-live-video-smoke.json"] atomically:YES];}}];
}
#endif
// VOD stall grace: one AVPlayerItemPlaybackStalledNotification usually means a
// slow CDN segment behind the local HLS proxy, not a dead line. AVPlayer
// rebuffers on its own, so only act after 15s with no playback progress:
// three 5s checks. A re-stall refreshes the deadline, user pause cancels
// the watch, and recovery clears it. On expiry, first try the same line
// with CicadaPlayer (same quality, same position, direct fetch) — only if
// Cicada is unavailable or already tried does the line fail to JS.
- (void)checkVODStallForItem:(AVPlayerItem*)item context:(NSString*)context {
 __weak SYController*weakSelf=self;__weak AVPlayerItem*weakItem=item;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(5*NSEC_PER_SEC)),dispatch_get_main_queue(),^{SYController*owner=weakSelf;if(!owner||owner.nativeItem!=weakItem||owner.cicadaFallbackActive||![context isEqualToString:owner.playContext?:@""]||!owner.vodStallWatchdogActive)return;
  AVPlayer*player=owner.nativePlayer.player;if(!player||player.rate<=0){owner.vodStallWatchdogActive=NO;return;}
  double now=CMTimeGetSeconds(player.currentTime);
  if(__builtin_isfinite(now)&&__builtin_isfinite(owner.vodStallTime)&&(now>owner.vodStallTime+0.5||now<owner.vodStallTime-0.5)){owner.vodStallWatchdogActive=NO;return;}
  if(++owner.vodStallChecks>=3){owner.vodStallWatchdogActive=NO;if([owner tryCicadaVODFallbackForItem:weakItem])return;[owner sendPlayback:@{@"context":context,@"status":@"failed",@"error":@"视频数据读取中断，请切换备用线路"}];[owner stopNativePlayback];return;}
  [owner checkVODStallForItem:weakItem context:context];});
}
- (void)updateSleepTimerWithMode:(NSString*)mode endAt:(NSTimeInterval)endAt {
 // I3：睡眠定时（15/30/60 分钟）改由原生 NSTimer 驱动。JS 的 5 秒
 // 定时器跑在隐藏 WKWebView 里，后台会被系统挂起导致到点不停；
 // 原生定时器在音频后台模式下仍能按时触发。'episode'（播完本集）
 // 不用定时器，走 ended 事件；'off' 或已过期的直接取消。
 [self.sleepTimer invalidate];self.sleepTimer=nil;self.sleepTimerEndAt=0;
 if(![mode isKindOfClass:NSString.class]||[mode isEqualToString:@"off"]||[mode isEqualToString:@"episode"])return;
 NSTimeInterval now=[[NSDate date] timeIntervalSince1970]*1000;
 if(endAt<=now)return;
 self.sleepTimerEndAt=endAt;
 __weak SYController*weakSelf=self;
 self.sleepTimer=[NSTimer scheduledTimerWithTimeInterval:(endAt-now)/1000 repeats:NO block:^(NSTimer* _Nonnull timer){[weakSelf fireSleepTimer];}];
}
- (void)fireSleepTimer {
 [self.sleepTimer invalidate];self.sleepTimer=nil;self.sleepTimerEndAt=0;
 // 到点后不再按后台暂停恢复：这次暂停就是定时器要的效果。
 self.cicadaPausedForBackground=NO;
 // 与 JS 的 controlPlayer('pause') 等价：点播 Cicada 只暂停不断流，
 // 直播 Cicada 沿用 stop；其余走 AVPlayer pause。
 if(![self.playContext hasPrefix:@"live:"]&&self.playbackRuntime.hasActiveSession)[self.playbackRuntime pauseManually];
 else{if(![self.playContext hasPrefix:@"live:"])[self.playbackGate setWantsToPlayWithContext:self.playContext?:@"" wantsToPlay:NO];if(self.cicadaFallbackActive&&self.cicadaLivePlayer&&![self.playContext hasPrefix:@"live:"])[self.cicadaLivePlayer pause];else{if(self.nativePlayer.player)[self.nativePlayer.player pause];if(self.cicadaLivePlayer)[self.cicadaLivePlayer stop];}}
 // 通知 JS 清掉定时器状态（WebView 后台挂起时这条会排队，回前台才执行，
 // 暂停本身已在原生侧完成，不依赖它）。
 [self sendPageAction:@"sleep-timer-fired" payload:@{}];
}
- (void)seekNativePlayerToTime:(NSTimeInterval)seconds {
 if(!__builtin_isfinite(seconds)||seconds<0)return;
 if(![self.playContext hasPrefix:@"live:"]&&self.playbackRuntime.hasActiveSession){[self.playbackRuntime seekToTime:seconds];return;}
 [self performNativeSeekToTime:seconds sessionIdentifier:0];
}
- (void)performNativeSeekToTime:(NSTimeInterval)seconds sessionIdentifier:(uint64_t)sessionIdentifier {
 // Every detail seek enters this method once. The Swift gate keeps the latest
 // target visible until the active engine confirms its actual landing position.
 if(!__builtin_isfinite(seconds)||seconds<0)return;
 if(sessionIdentifier&&sessionIdentifier!=self.playbackRuntime.activeSessionIdentifier)return;
 BOOL vod=![self.playContext hasPrefix:@"live:"];
 double dur=self.cicadaFallbackActive&&self.cicadaLivePlayer?[self.cicadaLivePlayer duration]:(self.nativeItem?CMTimeGetSeconds(self.nativeItem.duration):0);
 if(__builtin_isfinite(dur)&&dur>2&&seconds>dur-1)seconds=dur-1;
 uint64_t attempt=self.playbackAttemptID;
 uint64_t seekID=vod?[self.playbackGate beginSeekWithContext:self.playContext?:@"" target:seconds duration:__builtin_isfinite(dur)&&dur>0?dur:0]:0;
 if(vod&&!seekID){
  self.appScreen.progressSeeking=NO;self.appScreen.progressScrubbing=NO;
  [self.appScreen applyProgressTime:[self.playbackGate confirmedPositionWithContext:self.playContext?:@""] duration:__builtin_isfinite(dur)&&dur>0?dur:0];
  return;
 }
 if(vod)seconds=[self.playbackGate confirmedPositionWithContext:self.playContext?:@""];
 self.pendingSeekID=seekID;
 if(self.appScreen&&vod){self.appScreen.progressSeeking=YES;self.pendingSliderSeekID=seekID;}
 self.vodStallWatchdogActive=NO;self.vodStallTime=0;self.vodStallChecks=0;self.lastVODProgressTime=-1;
 self.lastSeekTargetTime=seconds;self.lastSeekTimestamp=[[NSDate date] timeIntervalSince1970];self.pendingStartAt=0;
 if(!self.cicadaFallbackActive&&self.nativeItem&&![self.playContext hasPrefix:@"live:"])self.nativeItem.preferredForwardBufferDuration=2;
 if(self.cicadaFallbackActive&&self.cicadaLivePlayer){
  [self.cicadaLivePlayer seekToTime:seconds seekID:seekID];
 }else if(self.nativePlayer.player){
  AVPlayer*player=self.nativePlayer.player;AVPlayerItem*item=self.nativeItem;[item cancelPendingSeeks];
  [player seekToTime:CMTimeMakeWithSeconds(seconds,600) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL finished){
   if(!finished)return;dispatch_async(SYMainQueue(),^{
    if(self.nativePlayer.player!=player||self.nativeItem!=item)return;
    double actual=CMTimeGetSeconds(player.currentTime);
    if(vod&&![self.playbackGate finishSeekWithContext:self.playContext?:@"" attempt:attempt seekID:seekID actualPosition:actual])return;
    if(self.pendingSeekID==seekID)self.pendingSeekID=0;
    if(self.pendingSliderSeekID==seekID){self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;}
    [self.appScreen applyProgressTime:actual duration:__builtin_isfinite(dur)&&dur>0?dur:0];
    if(vod)[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"seekCompleted",@"seekID":@(seekID),@"time":@(actual),@"duration":@(dur)}];
   });
  }];
 }else if(!vod){return;}
 if(vod){
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(8*NSEC_PER_SEC)),SYMainQueue(),^{
   if(![self.playbackGate cancelSeekWithContext:self.playContext?:@"" attempt:attempt seekID:seekID])return;
   if(self.cicadaFallbackActive&&self.cicadaLivePlayer)[self.cicadaLivePlayer cancelSeekID:seekID];
   if(self.pendingSeekID==seekID)self.pendingSeekID=0;
   if(self.pendingSliderSeekID==seekID){self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;}
   [self.appScreen applyProgressTime:[self.playbackGate confirmedPositionWithContext:self.playContext?:@""] duration:dur];
   [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"seekFailed",@"seekID":@(seekID),@"error":@"定位未完成，请重试"}];
  });
 }
}
- (void)stopNativePlayback {
 [self.playbackRuntime stopSession];
 if(self.pendingSeekID&&self.playbackAttemptID)[self.playbackGate cancelSeekWithContext:self.playContext?:@"" attempt:self.playbackAttemptID seekID:self.pendingSeekID];
 self.pendingSeekID=0;self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;self.appScreen.progressScrubbing=NO;
 self.vodStallWatchdogActive=NO;self.vodStallTime=0;self.vodStallChecks=0;self.lastVODProgressTime=-1;self.pendingStartAt=0;self.lastSeekTargetTime=-1;self.lastSeekTimestamp=0;self.cicadaPausedForBackground=NO;self.cicadaPausedForInterruption=NO;self.nativePausedForInterruption=NO;
  [self destroyCicadaPlayer];
  if(self.nativeItem){@try{[self.nativeItem removeObserver:self forKeyPath:@"status" context:&SYPlaybackStatus];}@catch(NSException*exception){}@try{[self.nativeItem removeObserver:self forKeyPath:@"presentationSize" context:&SYVideoPresentationSize];}@catch(NSException*exception){}self.nativeItem=nil;}
  if(self.vodRendererLayer){@try{[self.vodRendererLayer removeObserver:self forKeyPath:@"readyForDisplay" context:&SYVODRendererDisplayReady];}@catch(NSException*exception){}self.vodRendererLayer=nil;}
  if(self.liveScreen.liveRendererLayer){@try{[self.liveScreen.liveRendererLayer removeObserver:self forKeyPath:@"readyForDisplay" context:&SYLiveRendererDisplayReady];}@catch(NSException*exception){}self.liveScreen.liveRendererLayer=nil;}
  if(self.stalledObserver){[NSNotificationCenter.defaultCenter removeObserver:self.stalledObserver];self.stalledObserver=nil;}
  if(self.failedObserver){[NSNotificationCenter.defaultCenter removeObserver:self.failedObserver];self.failedObserver=nil;}
  if(self.timeObserver){[self.nativePlayer.player removeTimeObserver:self.timeObserver];self.timeObserver=nil;}
  if(self.endObserver){[NSNotificationCenter.defaultCenter removeObserver:self.endObserver];self.endObserver=nil;}
  if(self.nativePlayer.player){@try{[self.nativePlayer.player removeObserver:self forKeyPath:@"timeControlStatus" context:&SYPlaybackIntent];}@catch(NSException*exception){}}
  self.nativeVideoReady=NO;self.liveRendererAttached=NO;self.liveRendererAttachAttempts=0;self.vodRendererAttachAttempts=0;self.liveTrackInspectionItem=nil;self.vodTrackInspectionItem=nil;[self.nativePlayer.player pause];self.nativePlayer.player=nil;[self.nativePlayer willMoveToParentViewController:nil];[self.nativePlayer.view removeFromSuperview];[self.nativePlayer removeFromParentViewController];self.nativePlayer=nil;
  [AVAudioSession.sharedInstance setActive:NO withOptions:1 error:NULL];
}
- (void)inspectLiveVideoTracksForItem:(AVPlayerItem*)item {
  if(!item||item!=self.nativeItem||![self.playContext hasPrefix:@"live:"]||self.liveTrackInspectionItem==item)return;
  self.liveTrackInspectionItem=item;AVAsset*asset=item.asset;__weak SYController*weakSelf=self;__weak AVPlayerItem*weakItem=item;
  [asset loadTracksWithMediaType:AVMediaTypeVideo completionHandler:^(NSArray<AVAssetTrack*>*tracks,NSError*error){
    dispatch_async(SYMainQueue(),^{SYController*owner=weakSelf;AVPlayerItem*current=weakItem;if(!owner||owner.nativeItem!=current||![owner.playContext hasPrefix:@"live:"])return;
      if(tracks.count==0){if(!error&&[owner tryCicadaFallbackForItem:current])return;[owner sendPlayback:@{@"context":owner.playContext?:@"",@"status":error?@"videoTrackUnknown":@"audioOnly",@"error":error.localizedDescription?:@"这条直播流没有可识别的视频轨道"}];return;}
      AVAssetTrack*track=tracks.firstObject;CGSize size=track.naturalSize;FourCharCode subtype=0;id description=track.formatDescriptions.firstObject;if(description)subtype=CMFormatDescriptionGetMediaSubType((__bridge CMFormatDescriptionRef)description);
      NSString*codec=(description&&subtype)?[NSString stringWithFormat:@"%c%c%c%c",(int)((subtype>>24)&0xff),(int)((subtype>>16)&0xff),(int)((subtype>>8)&0xff),(int)(subtype&0xff)]:@"未知";NSUInteger width=(NSUInteger)(size.width<0?-size.width:size.width),height=(NSUInteger)(size.height<0?-size.height:size.height);
      [owner sendPlayback:@{@"context":owner.playContext?:@"",@"status":@"videoTrack",@"width":@(width),@"height":@(height),@"codec":codec?:@""}];
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(15*NSEC_PER_SEC)),dispatch_get_main_queue(),^{SYController*strongOwner=weakSelf;if(!strongOwner||strongOwner.nativeItem!=current||![strongOwner.playContext hasPrefix:@"live:"]||strongOwner.nativeVideoReady)return;
        if(!strongOwner.cicadaFallbackAttempted&&[strongOwner tryCicadaFallbackForItem:current])return;
        [strongOwner sendPlayback:@{@"context":strongOwner.playContext?:@"",@"status":@"rendererFailed"}];
      });
    });
  }];
}
- (void)inspectVODVideoTracksForItem:(AVPlayerItem*)item context:(NSString*)context {
 // J1：点播一直没有零视频轨道检测——只有音频轨道的流（比如咪咕
 // H.265 的 TS 流）会在黑屏上有声地播下去，currentTime 推进，
 // stall 看门狗也永远不触发。ReadyToPlay 后查一次视频轨道，
 // 没有就先走同线同清晰度的 Cicada 回退（和直播的 audioOnly
 // 路径一致）；Cicada 也起不来才报 audioOnly，不自动换线。
 if(!item||item!=self.nativeItem||[self.playContext hasPrefix:@"live:"]||self.vodTrackInspectionItem==item)return;
 if(self.pendingStartAt>0&&self.nativePlayer.player){double target=self.pendingStartAt;self.pendingStartAt=0;[self seekNativePlayerToTime:target];}
 self.vodTrackInspectionItem=item;AVAsset*asset=item.asset;__weak SYController*weakSelf=self;__weak AVPlayerItem*weakItem=item;
 [asset loadTracksWithMediaType:AVMediaTypeVideo completionHandler:^(NSArray<AVAssetTrack*>*tracks,NSError*error){
  dispatch_async(SYMainQueue(),^{SYController*owner=weakSelf;AVPlayerItem*current=weakItem;if(!owner||owner.nativeItem!=current||![context isEqualToString:owner.playContext?:@""]||[owner.playContext hasPrefix:@"live:"])return;
   if(error||tracks.count>0)return;
   if([owner tryCicadaVODFallbackForItem:current])return;
   [owner sendPlayback:@{@"context":context,@"status":@"audioOnly",@"error":@"这条点播流没有可识别的视频轨道"}];
  });
 }];
}
// ---------- Cicada 软解回退（AVPlayer 报 audioOnly 时，同一条流换 Cicada 解） ----------

- (BOOL)tryCicadaFallbackForItem:(AVPlayerItem*)item {
    if(!item||item!=self.nativeItem||![self.playContext hasPrefix:@"live:"])return NO;
    if(self.cicadaFallbackAttempted)return NO;
    if(![SYCicadaLivePlayer isAvailable])return NO;
    if(!self.liveScreen)return NO;
    NSURL*playURL=nil;
    if([item.asset isKindOfClass:AVURLAsset.class])playURL=((AVURLAsset*)item.asset).URL;
    if(!playURL)return NO;
    self.cicadaFallbackAttempted=YES;
    // 先停 AVPlayer 的声音，避免与 Cicada 的声音重叠；画面由 Cicada 接管。
    [self.nativePlayer.player pause];
    SYCicadaLivePlayer*cicada=[[SYCicadaLivePlayer alloc]initWithURL:playURL headers:self.livePlaybackHeaders networkTimeout:20];
    cicada.delegate=self;
    self.cicadaLivePlayer=cicada;
    self.cicadaFallbackActive=YES;
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"cicadaFallback"}];
    UIView*view=cicada.playerView;
    view.frame=self.liveScreen.playerHost.bounds;
    view.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
    [self.liveScreen.playerHost addSubview:view];
    [self.liveScreen.playerHost bringSubviewToFront:view];
    [self.liveScreen.playerHost bringSubviewToFront:self.liveScreen.routePicker];
    // 盖住 AVPlayer 的黑画面层，避免布局回调把它重新顶到前面。
    self.nativePlayer.view.hidden=YES;
    [cicada applyVideoGravity:self.preferredVideoGravity.length?self.preferredVideoGravity:AVLayerVideoGravityResizeAspect];
    [cicada prepare];
    [cicada start];
    return YES;
}

// ---------- Cicada 点播回退（AVPlayer 卡死/断流时，同线同清晰度换 Cicada 解） ----------
// 继续使用 AVPlayer 当前实际读取的 URL（包括本地清理后的 HLS 清单），保留
// 时间轴与当前缓冲策略；从已确认的播放位置接手，并沿用倍速、静音和播放意图。
- (BOOL)tryCicadaVODFallbackForItem:(AVPlayerItem*)item {
    if(!item||item!=self.nativeItem||[self.playContext hasPrefix:@"live:"])return NO;
    if(self.cicadaVODFallbackAttempted)return NO;
    if(![SYCicadaLivePlayer isAvailable])return NO;
    // AVPlayer may be reading a sanitized local manifest while a direct Cicada
    // URL uses the original timeline. Reuse the exact active media URL so a
    // kernel switch cannot reinterpret seconds after removed HLS segments.
    NSURL*url=[item.asset isKindOfClass:AVURLAsset.class]?((AVURLAsset*)item.asset).URL:nil;
    if(!url)return NO;
    uint64_t oldAttempt=self.playbackAttemptID;
    uint64_t handoffSeekID=self.pendingSeekID;
    double handoffPosition=[self.playbackGate confirmedPositionWithContext:self.playContext?:@""];
    if(handoffSeekID){
      [self.playbackGate cancelSeekWithContext:self.playContext?:@"" attempt:oldAttempt seekID:handoffSeekID];
      self.pendingSeekID=0;
      if(self.pendingSliderSeekID==handoffSeekID){self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;}
    }
    if(![self.playbackGate authorizeRecoveryWithContext:self.playContext?:@"" crossLine:NO])return NO;
    self.playbackAttemptID=[self.playbackGate beginAttemptWithContext:self.playContext?:@"" kernel:@"CicadaPlayer"];
    self.playbackEventSequence=0;
    double startAt=handoffSeekID?handoffPosition:CMTimeGetSeconds(self.nativePlayer.player.currentTime);
    if(!__builtin_isfinite(startAt)||startAt<0)startAt=MAX(0,self.vodStallTime);
    if(startAt<1.0&&(self.pendingStartAt>0||self.lastSeekTargetTime>0))startAt=MAX(startAt,MAX(self.pendingStartAt,self.lastSeekTargetTime));
    self.cicadaVODFallbackAttempted=YES;
    self.cicadaFallbackActive=YES;
    [self.playbackRuntime switchKernelTo:@"CicadaPlayer" position:startAt wantsToPlay:[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""]];
    // 先停 AVPlayer，避免与 Cicada 的声音重叠；画面由 Cicada 接管。
    [self.nativePlayer.player pause];
    SYCicadaLivePlayer*cicada=[[SYCicadaLivePlayer alloc]initWithURL:url headers:self.vodCicadaHeaders networkTimeout:20];
    cicada.delegate=self;cicada.vodMode=YES;cicada.externalRecoveryManaged=YES;cicada.startPosition=startAt;
    // A3：点播回退的首帧看门狗只等 10 秒（默认 20 秒）。进到这里时 AVPlayer
    // 已经卡了 15 秒，再等 20 秒首帧 + 一次软解重试要 60 秒以上才报错；
    // 直播保持默认 20 秒不动。
    cicada.firstFrameTimeout=10.0;
    self.cicadaLivePlayer=cicada;
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"cicadaFallback",@"previousAttemptID":@(oldAttempt)}];
    UIView*view=cicada.playerView;
    if(self.appScreen&&[self.appScreen.state[@"page"] isEqualToString:@"detail"]){[self.appScreen.detailPlayerContainer mountRenderView:view];}
    else{UIView*host=self.nativePlayer.view.superview?:self.web.scrollView;view.frame=host.bounds;view.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;[host addSubview:view];[host bringSubviewToFront:view];}
    // 盖住 AVPlayer 的黑画面层，避免布局回调把它重新顶到前面。
    self.nativePlayer.view.hidden=YES;
    [cicada applyVideoGravity:self.preferredVideoGravity.length?self.preferredVideoGravity:AVLayerVideoGravityResizeAspect];
    float rate=self.nativePlayer.player.rate;if((!__builtin_isfinite(rate)||rate<0.5)&&self.currentVODRate>=0.5&&self.currentVODRate<=2.0)rate=self.currentVODRate;
    if(rate>=0.5&&rate<=2.0)[cicada setRate:rate];
    if(self.nativePlayer.player.muted)[cicada setMuted:YES];
    [cicada prepare];
    BOOL wanted=[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""];
    if(wanted&&UIApplication.sharedApplication.applicationState!=UIApplicationStateBackground)[cicada start];
    else if(wanted){[cicada pause];self.cicadaPausedForBackground=YES;}
    return YES;
}

- (void)destroyCicadaPlayer {
    SYCicadaLivePlayer*cicada=self.cicadaLivePlayer;
    self.cicadaLivePlayer=nil;
    self.cicadaFallbackActive=NO;
    if(!cicada)return;
    [cicada destroy];
    [cicada.playerView removeFromSuperview];
    // 恢复 AVPlayer 画面的可见性（若之后 AVPlayer 重新接管）。
    if(self.nativePlayer)self.nativePlayer.view.hidden=NO;
}

// SYCicadaLivePlayerDelegate
- (void)cicadaLivePlayerDidShowFirstFrame:(id)player size:(CGSize)size {
    if(player!=self.cicadaLivePlayer)return;
    if([self.playContext hasPrefix:@"live:"]){
        self.nativeVideoReady=YES;
        NSMutableDictionary*event=[@{@"context":self.playContext?:@"",@"status":@"cicadaVideoReady"} mutableCopy];
        if(size.width>0&&size.height>0){event[@"width"]=@(size.width);event[@"height"]=@(size.height);}
        [self sendPlayback:event];
        return;
    }
    // 点播：首帧已出，通知 JS 清掉报错、恢复播放状态（不断线、不降质）。
    self.nativeVideoReady=YES;
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"ready"}];
}

- (void)cicadaLivePlayer:(id)player didFailWithError:(NSError *)error {
    if(player!=self.cicadaLivePlayer)return;
    if(![self.playContext hasPrefix:@"live:"]){
        // 点播：Cicada 也失败，走原有 failed 通道切线，不恢复 AVPlayer（它已卡死）。
        [self destroyCicadaPlayer];
        [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"failed",@"error":error.localizedDescription?:@"软解播放失败，请切换线路"}];
        [self stopNativePlayback];
        return;
    }
    // Cicada 也失败：拆掉它，恢复 AVPlayer 的声音，回落到原 audioOnly 文案，不换线路。
    [self destroyCicadaPlayer];
    if(self.nativePlayer&&self.nativePlayer.player)[self.nativePlayer.player play];
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"audioOnly",@"error":error.localizedDescription?:@"这条直播流没有可识别的视频轨道"}];
}

- (void)cicadaLivePlayer:(id)player didUpdatePosition:(NSTimeInterval)position duration:(NSTimeInterval)duration {
    if(player!=self.cicadaLivePlayer||[self.playContext hasPrefix:@"live:"])return;
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"progress",@"time":@(position),@"duration":@(duration),@"removedAdSegments":@0,@"removedAdSeconds":@0}];
}

- (void)cicadaLivePlayer:(id)player bufferingChanged:(BOOL)buffering {
    if(player!=self.cicadaLivePlayer||!self.cicadaFallbackActive||[self.playContext hasPrefix:@"live:"])return;
    BOOL wants=[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""];
    BOOL paused=self.cicadaLivePlayer.paused||self.cicadaPausedForBackground||!wants;
    NSString*status=paused?@"paused":(buffering?@"buffering":@"playing");
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":status}];
}

- (void)cicadaLivePlayer:(id)player didCompleteSeek:(uint64_t)seekID position:(NSTimeInterval)position {
    if(player!=self.cicadaLivePlayer||![self.playbackGate finishSeekWithContext:self.playContext?:@"" attempt:self.playbackAttemptID seekID:seekID actualPosition:position])return;
    if(self.pendingSeekID==seekID)self.pendingSeekID=0;
    if(self.pendingSliderSeekID==seekID){self.pendingSliderSeekID=0;self.appScreen.progressSeeking=NO;}
    double duration=[self.cicadaLivePlayer duration];
    [self.appScreen applyProgressTime:position duration:duration];
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"seekCompleted",@"seekID":@(seekID),@"time":@(position),@"duration":@(duration)}];
}

- (void)cicadaLivePlayerDidComplete:(id)player {
    if(player!=self.cicadaLivePlayer||[self.playContext hasPrefix:@"live:"])return;
    [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"ended"}];
}

- (void)attachLiveLayerRendererForItem:(AVPlayerItem*)item {
  if(!item||item!=self.nativeItem||!self.nativePlayer||!self.liveScreen||![self.playContext hasPrefix:@"live:"]||self.liveRendererAttached)return;
  [self.liveScreen layoutEmbeddedPlayer];AVPlayerLayer*layer=SYFindPlayerLayer(self.nativePlayer.view.layer,self.nativePlayer.player);
  if(!layer){if(++self.liveRendererAttachAttempts>40){[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"rendererFailed",@"error":@"AVPlayer 没有创建可显示视频的画面层"}];return;}__weak SYController*weakSelf=self;__weak AVPlayerItem*weakItem=item;dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(0.2*NSEC_PER_SEC)),SYMainQueue(),^{SYController*owner=weakSelf;if(owner&&owner.nativeItem==weakItem&&!owner.liveRendererAttached)[owner attachLiveLayerRendererForItem:weakItem];});return;}
  self.liveRendererAttached=YES;self.liveScreen.liveRendererLayer=layer;[layer addObserver:self forKeyPath:@"readyForDisplay" options:NSKeyValueObservingOptionInitial|NSKeyValueObservingOptionNew context:&SYLiveRendererDisplayReady];
  [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"rendererAttached"}];
}
- (void)attachVODRendererForItem:(AVPlayerItem*)item {
  if(!item||item!=self.nativeItem||[self.playContext hasPrefix:@"live:"]||self.cicadaFallbackActive||!self.nativePlayer.player)return;
  AVPlayerLayer*layer=SYFindPlayerLayer(self.nativePlayer.view.layer,self.nativePlayer.player);
  if(!layer){
    if(++self.vodRendererAttachAttempts>40){[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"failed",@"error":@"AVPlayer 未能建立画面层，请重试或切换线路"}];return;}
    __weak SYController*weakSelf=self;__weak AVPlayerItem*weakItem=item;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(0.2*NSEC_PER_SEC)),SYMainQueue(),^{SYController*owner=weakSelf;if(owner&&owner.nativeItem==weakItem&&!owner.cicadaFallbackActive)[owner attachVODRendererForItem:weakItem];});return;
  }
  if(self.vodRendererLayer==layer)return;
  if(self.vodRendererLayer){@try{[self.vodRendererLayer removeObserver:self forKeyPath:@"readyForDisplay" context:&SYVODRendererDisplayReady];}@catch(NSException*exception){}}
  self.vodRendererLayer=layer;
  [layer addObserver:self forKeyPath:@"readyForDisplay" options:NSKeyValueObservingOptionInitial|NSKeyValueObservingOptionNew context:&SYVODRendererDisplayReady];
}
- (void)observeValueForKeyPath:(NSString*)path ofObject:(id)object change:(NSDictionary*)change context:(void*)context {
  if(context==&SYPlaybackIntent){
    dispatch_async(SYMainQueue(),^{
      if(object!=self.nativePlayer.player||[self.playContext hasPrefix:@"live:"]||!self.playContext.length||self.cicadaFallbackActive||self.suppressPlaybackIntentUpdates||self.nativePausedForInterruption)return;
      AVPlayer*player=(AVPlayer*)object;
      if(player.timeControlStatus==AVPlayerTimeControlStatusPlaying){
        [self.playbackGate setWantsToPlayWithContext:self.playContext wantsToPlay:YES];
        [self.playbackRuntime receivePlaybackEventForContext:self.playContext status:@"playing" currentTime:CMTimeGetSeconds(player.currentTime) duration:self.nativeItem?CMTimeGetSeconds(self.nativeItem.duration):0 playing:YES wantsToPlay:YES errorMessage:@""];
      }else if(player.timeControlStatus==AVPlayerTimeControlStatusPaused){
        [self.playbackGate setWantsToPlayWithContext:self.playContext wantsToPlay:NO];
        [self.playbackRuntime receivePlaybackEventForContext:self.playContext status:@"paused" currentTime:CMTimeGetSeconds(player.currentTime) duration:self.nativeItem?CMTimeGetSeconds(self.nativeItem.duration):0 playing:NO wantsToPlay:NO errorMessage:@""];
      }else if(player.timeControlStatus==AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate){
        [self sendPlayback:@{@"context":self.playContext,@"status":@"buffering"}];
      }
    });return;
  }
  if(context==&SYVODRendererDisplayReady){dispatch_async(SYMainQueue(),^{if(object!=self.vodRendererLayer||!self.vodRendererLayer.readyForDisplay||object==self.liveScreen.liveRendererLayer||self.nativeItem==nil||self.cicadaFallbackActive||self.nativeVideoReady||[self.playContext hasPrefix:@"live:"])return;self.nativeVideoReady=YES;[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"firstFrame"}];});return;}
  if(context==&SYLiveRendererDisplayReady){dispatch_async(SYMainQueue(),^{if(object!=self.liveScreen.liveRendererLayer||!self.liveScreen.liveRendererLayer.readyForDisplay||self.nativeVideoReady||![self.playContext hasPrefix:@"live:"])return;self.nativeVideoReady=YES;[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"videoReady"}];});return;}
  if(context==&SYVideoPresentationSize){dispatch_async(SYMainQueue(),^{if(object!=self.nativeItem)return;CGSize size=self.nativeItem.presentationSize;if(size.width<=0||size.height<=0||!self.liveScreen.liveRendererLayer.readyForDisplay||self.nativeVideoReady||![self.playContext hasPrefix:@"live:"])return;self.nativeVideoReady=YES;[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"videoReady"}];});return;}
  if(context!=&SYPlaybackStatus){[super observeValueForKeyPath:path ofObject:object change:change context:context];return;}
  dispatch_async(SYMainQueue(),^{
    if(object!=self.nativeItem|| (self.cicadaFallbackActive&&![self.playContext hasPrefix:@"live:"]))return;
    if(self.nativeItem.status==1){[self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"prepared"}];if([self.playContext hasPrefix:@"live:"])[self inspectLiveVideoTracksForItem:self.nativeItem];else [self inspectVODVideoTracksForItem:self.nativeItem context:self.playContext?:@""];}
    else if(self.nativeItem.status==2){
      BOOL live=[self.playContext hasPrefix:@"live:"];
      if(!live&&[self tryCicadaVODFallbackForItem:self.nativeItem])return;
      [self sendPlayback:@{@"context":self.playContext?:@"",@"status":@"failed",@"error":self.nativeItem.error.localizedDescription?:@"视频解码失败，请切换线路"}];
      if(!live)[self stopNativePlayback];
    }
  });
}
- (void)receive:(WKScriptMessage*)message {
  // Only the bundled local main frame can call the network/player bridge.
  NSString*trustedRoot=[[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"Web"] stringByAppendingPathComponent:@""];
  NSString*trustedPrefix=[NSString stringWithFormat:@"%@/",[trustedRoot stringByStandardizingPath]];
  if(!message.frameInfo.isMainFrame||!message.frameInfo.request.URL.isFileURL||![[message.frameInfo.request.URL.path stringByStandardizingPath] hasPrefix:trustedPrefix]||![message.body isKindOfClass:NSDictionary.class])return;
  NSDictionary*body=message.body;NSString*identifier=body[@"id"],*type=body[@"type"];
  if(![identifier isKindOfClass:NSString.class]||identifier.length>100)return;
  if([type isEqualToString:@"statusStyle"]){self.detailStatusStyle=[body[@"dark"] boolValue];[self setNeedsStatusBarAppearanceUpdate];return;}
  if([type isEqualToString:@"toast"]){NSString*msg=[body[@"text"] isKindOfClass:NSString.class]?body[@"text"]:@"";if(msg.length){if(NSThread.isMainThread)[self.appScreen showToast:msg];else dispatch_async(SYMainQueue(),^{[self.appScreen showToast:msg];});}return;}
  if([type isEqualToString:@"playerControl"]){
    NSString*commandContext=[body[@"context"] isKindOfClass:NSString.class]?body[@"context"]:@"";
    uint64_t commandAttempt=[body[@"attemptID"] unsignedLongLongValue];
    if(self.playContext.length&&![commandContext isEqualToString:self.playContext])return;
    if(commandContext.length&&![commandContext isEqualToString:self.playContext])return;
    if(self.playContext.length&&![self.playContext hasPrefix:@"live:"]&&(!commandAttempt||commandAttempt!=self.playbackAttemptID||![self.playbackGate acceptsIdentityWithContext:commandContext attempt:commandAttempt]))return;
    NSString*action=[body[@"action"] isKindOfClass:NSString.class]?body[@"action"]:@"";
    if([action isEqualToString:@"rate"]){
      double r=[body[@"rate"] doubleValue];
      if(r>=0.5&&r<=2.0){self.currentVODRate=(float)r;if(self.cicadaFallbackActive&&self.cicadaLivePlayer)[self.cicadaLivePlayer setRate:(float)r];else if(self.nativePlayer.player&&([self.playContext hasPrefix:@"live:"]||[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""]))self.nativePlayer.player.rate=(float)r;}
    }else if([action isEqualToString:@"seekDelta"]){
      double delta=[body[@"delta"] doubleValue];
      if(__builtin_isfinite(delta)){
        double nowTs=[[NSDate date] timeIntervalSince1970];
        BOOL rapidSeek=(nowTs-self.lastSeekTimestamp)<1.5&&self.lastSeekTargetTime>=0;
        if(self.cicadaFallbackActive&&self.cicadaLivePlayer){double current=rapidSeek?self.lastSeekTargetTime:[self.cicadaLivePlayer currentPosition];if(__builtin_isfinite(current))[self seekNativePlayerToTime:MAX(0,current+delta)];}
        else if(self.nativePlayer.player){double current=rapidSeek?self.lastSeekTargetTime:CMTimeGetSeconds(self.nativePlayer.player.currentTime);if(__builtin_isfinite(current))[self seekNativePlayerToTime:MAX(0,current+delta)];}
      }
    }else if([action isEqualToString:@"seekTo"]){
      double target=[body[@"time"] doubleValue];
      if(__builtin_isfinite(target)&&target>=0)[self seekNativePlayerToTime:target];
    }else if([action isEqualToString:@"gravity"]){
      NSString*mode=[body[@"mode"] isKindOfClass:NSString.class]?body[@"mode"]:@"fit";
      NSString*gravity=[mode isEqualToString:@"fill"]?AVLayerVideoGravityResizeAspectFill:([mode isEqualToString:@"stretch"]?AVLayerVideoGravityResize:AVLayerVideoGravityResizeAspect);
      self.preferredVideoGravity=gravity;
      if(self.nativePlayer)self.nativePlayer.videoGravity=gravity;
      if(self.liveScreen.liveRendererLayer)self.liveScreen.liveRendererLayer.videoGravity=gravity;
      if(self.cicadaLivePlayer)[self.cicadaLivePlayer applyVideoGravity:gravity];
    }else if([action isEqualToString:@"mute"]){
      BOOL nextMuted=body[@"muted"]!=nil?[body[@"muted"] boolValue]:(self.nativePlayer.player?!self.nativePlayer.player.muted:YES);
      if(self.nativePlayer.player)self.nativePlayer.player.muted=nextMuted;
      if(self.cicadaLivePlayer)[self.cicadaLivePlayer setMuted:nextMuted];
    }else if([action isEqualToString:@"pause"]){
      // 点播 Cicada：pause 只暂停不断流（睡眠定时用）；直播 Cicada 沿用 stop。
      if(![self.playContext hasPrefix:@"live:"]&&self.playbackRuntime.hasActiveSession)[self.playbackRuntime pauseManually];
      else{if(![self.playContext hasPrefix:@"live:"])[self.playbackGate setWantsToPlayWithContext:self.playContext?:@"" wantsToPlay:NO];if(self.cicadaFallbackActive&&self.cicadaLivePlayer&&![self.playContext hasPrefix:@"live:"])[self.cicadaLivePlayer pause];else{if(self.nativePlayer.player)[self.nativePlayer.player pause];if(self.cicadaLivePlayer)[self.cicadaLivePlayer stop];}}
    }else if([action isEqualToString:@"updateMeta"]){
      if([body[@"warmPlaylists"] isKindOfClass:NSArray.class])[self.hlsProxy seedPlaylists:body[@"warmPlaylists"]];
    }else if([action isEqualToString:@"stop"]){
      if(![self.playContext hasPrefix:@"live:"]){[self.playbackGate stopWithContext:self.playContext?:@""];self.playbackAttemptID=0;self.playContext=@"";[self stopNativePlayback];}
    }
    return;
  }
  if([type isEqualToString:@"preloadEpisode"]){
    NSString*episodeIdentifier=[body[@"episodeIdentifier"] isKindOfClass:NSString.class]?body[@"episodeIdentifier"]:@"";
    NSURL*mediaURL=[NSURL URLWithString:[body[@"url"] isKindOfClass:NSString.class]?body[@"url"]:@""];
    NSDictionary*headers=[body[@"headers"] isKindOfClass:NSDictionary.class]?body[@"headers"]:@{};
    if(episodeIdentifier.length&&[mediaURL.scheme.lowercaseString isEqualToString:@"https"]&&mediaURL.host.length)[self.playbackRuntime preloadEpisodeWithIdentifier:episodeIdentifier mediaURL:mediaURL headers:headers];
    return;
  }
  if([type isEqualToString:@"playbackRecovery"]){
    NSString*context=[body[@"context"] isKindOfClass:NSString.class]?body[@"context"]:@"";
    uint64_t requestedAttempt=[body[@"attemptID"] unsignedLongLongValue];
    BOOL current=requestedAttempt&&requestedAttempt==self.playbackAttemptID&&[self.playbackGate acceptsIdentityWithContext:context attempt:requestedAttempt];
    BOOL allowed=current&&[self.playbackGate authorizeRecoveryWithContext:context crossLine:[body[@"crossLine"] boolValue]];
    [self deliver:@{@"id":identifier,@"allowed":@(allowed),@"attemptID":@(self.playbackAttemptID)}];return;
  }
  if([type isEqualToString:@"playbackPosition"]){
    NSString*context=[body[@"context"] isKindOfClass:NSString.class]?body[@"context"]:@"";
    uint64_t requestedAttempt=[body[@"attemptID"] unsignedLongLongValue];
    BOOL current=requestedAttempt&&requestedAttempt==self.playbackAttemptID&&[self.playbackGate acceptsIdentityWithContext:context attempt:requestedAttempt];
    [self deliver:@{@"id":identifier,@"ok":@(current),@"position":@(current?[self.playbackGate confirmedPositionWithContext:context]:0),@"attemptID":@(current?self.playbackAttemptID:0),@"wantsToPlay":@(current&&[self.playbackGate desiredPlaybackWithContext:context])}];return;
  }
  if([type isEqualToString:@"pageState"]){if([body[@"state"] isKindOfClass:NSDictionary.class]){self.pageSnapshot=body[@"state"];
#if defined(SY_SIMULATOR_SMOKE)
    NSString*page=[self.pageSnapshot[@"page"] isKindOfClass:NSString.class]?self.pageSnapshot[@"page"]:@"unknown";self.smokeNavigationDebug=self.smokeNavigationDebug?:[NSMutableDictionary dictionary];self.smokeNavigationDebug[@"phase"]=[NSString stringWithFormat:@"%@-state-received",page];self.smokeNavigationDebug[@"page"]=page;self.smokeNavigationDebug[@"items"]=@([self.pageSnapshot[@"items"] isKindOfClass:NSArray.class]?[self.pageSnapshot[@"items"] count]:0);self.smokeNavigationDebug[@"groups"]=@([self.pageSnapshot[@"groups"] isKindOfClass:NSArray.class]?[self.pageSnapshot[@"groups"] count]:0);self.smokeNavigationDebug[@"sections"]=@([self.pageSnapshot[@"sections"] isKindOfClass:NSArray.class]?[self.pageSnapshot[@"sections"] count]:0);[self writeSmokeNavigationDebug];
#endif
    if(NSThread.isMainThread)[self.appScreen applyState:self.pageSnapshot];else dispatch_async(SYMainQueue(),^{[self.appScreen applyState:self.pageSnapshot];});
    // I3：快照带了睡眠定时的截止时间，原生定时器跟随它重排。
    if(NSThread.isMainThread)[self updateSleepTimerWithMode:self.pageSnapshot[@"sleepTimerMode"] endAt:[self.pageSnapshot[@"sleepTimerEndAt"] doubleValue]];else dispatch_async(SYMainQueue(),^{[self updateSleepTimerWithMode:self.pageSnapshot[@"sleepTimerMode"] endAt:[self.pageSnapshot[@"sleepTimerEndAt"] doubleValue]];});
#if defined(SY_SIMULATOR_SMOKE)
    self.smokeNavigationDebug[@"phase"]=[NSString stringWithFormat:@"%@-state-%@",page,NSThread.isMainThread?@"applied":@"scheduled"];[self writeSmokeNavigationDebug];
#endif
  }return;}
  if([type isEqualToString:@"liveOpen"]){[self openLiveScreen];return;}
  if([type isEqualToString:@"liveClose"]){[self closeLiveScreen];return;}
  if([type isEqualToString:@"liveState"]||[type isEqualToString:@"liveStateFast"]){if([body[@"state"] isKindOfClass:NSDictionary.class]){self.liveSnapshot=body[@"state"];if([type isEqualToString:@"liveStateFast"])[self.liveScreen applyFastState:self.liveSnapshot];else [self.liveScreen applyState:self.liveSnapshot];}return;}
  if([type isEqualToString:@"stopLive"]){if([self.playContext hasPrefix:@"live:"])[self stopNativePlayback];return;}
  if([type isEqualToString:@"cancel"]){[self.tasks[identifier] cancel];[self.tasks removeObjectForKey:identifier];return;}
  if([type isEqualToString:@"liveCacheGet"]){NSString*path=[NSHomeDirectory() stringByAppendingPathComponent:@"Documents/sanyuan-live-cache.json"];NSData*data=[NSData dataWithContentsOfFile:path];id cached=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]:nil;[self deliver:@{@"id":identifier,@"cache":[cached isKindOfClass:NSDictionary.class]?cached:@{}}];return;}
  if([type isEqualToString:@"liveCachePut"]){NSString*urlText=[body[@"url"] isKindOfClass:NSString.class]?body[@"url"]:@"",*baseText=[body[@"baseURL"] isKindOfClass:NSString.class]?body[@"baseURL"]:urlText,*playlist=[body[@"text"] isKindOfClass:NSString.class]?body[@"text"]:@"";NSURL*playlistURL=[NSURL URLWithString:urlText],*baseURL=[NSURL URLWithString:baseText];BOOL validScheme=([playlistURL.scheme.lowercaseString isEqualToString:@"https"]||[playlistURL.scheme.lowercaseString isEqualToString:@"http"]),validBase=([baseURL.scheme.lowercaseString isEqualToString:@"https"]||[baseURL.scheme.lowercaseString isEqualToString:@"http"]);NSData*data=playlist.length?[NSJSONSerialization dataWithJSONObject:@{@"url":urlText,@"baseURL":baseText,@"text":playlist} options:0 error:NULL]:nil;if(!validScheme||!playlistURL.host.length||!validBase||!baseURL.host.length||!data||data.length>14*1024*1024){[self deliver:@{@"id":identifier,@"error":@"播放列表过大或地址无效，无法保存在本机"}];return;}NSString*path=[NSHomeDirectory() stringByAppendingPathComponent:@"Documents/sanyuan-live-cache.json"];BOOL saved=[data writeToFile:path atomically:YES];[self deliver:saved?@{@"id":identifier,@"ok":@YES}:@{@"id":identifier,@"error":@"无法将播放列表写入本机存储"}];return;}
  if([type hasPrefix:@"vault"]){
    NSString*key=body[@"key"];
    if(![key isEqualToString:@"kkapp"]&&![key isEqualToString:@"ncat"]&&![key isEqualToString:@"happ"]&&![key isEqualToString:@"souju"])return;
    NSMutableDictionary*query=[NSMutableDictionary dictionary];
    query[(__bridge id)kSecClass]=(__bridge id)kSecClassGenericPassword;
    query[(__bridge id)kSecAttrService]=@"com.joeshu.sanyuan.session";query[(__bridge id)kSecAttrAccount]=key;
    if([type isEqualToString:@"vaultGet"]){
      query[(__bridge id)kSecReturnData]=@YES;CFTypeRef result=NULL;
      int status=SecItemCopyMatching((__bridge CFDictionaryRef)query,&result);
      NSData*data=(__bridge_transfer NSData*)result;
      NSString*value=status==0?[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding]:@"";
      [self deliver:@{@"id":identifier,@"value":value?:@""}];return;
    }
    if(![type isEqualToString:@"vaultPut"]&&![type isEqualToString:@"vaultDelete"])return;
    SecItemDelete((__bridge CFDictionaryRef)query);
    int status=0;
    if([type isEqualToString:@"vaultPut"]){
      NSString*value=body[@"value"];if(![value isKindOfClass:NSString.class]||value.length>65536)return;
      query[(__bridge id)kSecValueData]=[value dataUsingEncoding:NSUTF8StringEncoding];
      query[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly;
      status=SecItemAdd((__bridge CFDictionaryRef)query,NULL);
    }
    [self deliver:status==0?@{@"id":identifier,@"ok":@YES}:@{@"id":identifier,@"error":@"无法保存登录会话"}];return;
  }
  if([type isEqualToString:@"playerLayout"]){
    if([body[@"context"] isEqualToString:self.playContext]&&[body[@"frame"] isKindOfClass:NSDictionary.class])[self layoutPlayer:body[@"frame"]];
    return;
  }
  if([type isEqualToString:@"airplay"]){
    NSDictionary*frame=[body[@"frame"] isKindOfClass:NSDictionary.class]?body[@"frame"]:@{};
    double width=[frame[@"width"] doubleValue],height=[frame[@"height"] doubleValue],viewport=[frame[@"viewportWidth"] doubleValue];
    if(width<=0||height<=0||viewport<=0)return;
    double scale=self.web.bounds.size.width/viewport;
    CGRect rect=CGRectMake([frame[@"x"] doubleValue]*scale,[frame[@"y"] doubleValue]*scale,width*scale,height*scale);
    rect=[self.web convertRect:rect toView:self.view];
    [self.airplayPicker removeFromSuperview];AVRoutePickerView*picker=[[AVRoutePickerView alloc]initWithFrame:rect];picker.alpha=0.02;picker.backgroundColor=UIColor.clearColor;self.airplayPicker=picker;[self.view addSubview:picker];
    for(UIView*child in picker.subviews)if([child isKindOfClass:UIControl.class])[(UIControl*)child sendActionsForControlEvents:UIControlEventTouchUpInside];
    __weak SYController*weakSelf=self;dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(2*NSEC_PER_SEC)),dispatch_get_main_queue(),^{if(weakSelf.airplayPicker==picker){[picker removeFromSuperview];weakSelf.airplayPicker=nil;}});return;
  }
  if([type isEqualToString:@"offlineCacheList"]){
    [self deliver:@{@"id":identifier,@"items":[[SYOfflineCacheManager sharedManager] listCachedEpisodes]}];return;
  }
  if([type isEqualToString:@"offlineCacheDelete"]){
    NSString*key=[body[@"key"] isKindOfClass:NSString.class]?body[@"key"]:@"";
    [[SYOfflineCacheManager sharedManager] deleteEpisodeWithKey:key];
    [self deliver:@{@"id":identifier,@"ok":@YES}];return;
  }
  if([type isEqualToString:@"offlineCacheSave"]){
    NSString*key=[body[@"key"] isKindOfClass:NSString.class]?body[@"key"]:@"";
    NSString*title=[body[@"title"] isKindOfClass:NSString.class]?body[@"title"]:key;
    NSURL*cacheURL=[NSURL URLWithString:[body[@"url"] isKindOfClass:NSString.class]?body[@"url"]:@""];
    NSDictionary*hdrs=[body[@"headers"] isKindOfClass:NSDictionary.class]?body[@"headers"]:@{};
    [[SYOfflineCacheManager sharedManager] cacheEpisodeWithKey:key title:title url:cacheURL headers:hdrs completion:^(BOOL ok,NSString*err){
      if(ok)[self deliver:@{@"id":identifier,@"ok":@YES}];
      else [self deliver:@{@"id":identifier,@"error":err?:@"离线缓存失败"}];
    }];
    return;
  }
  if([type isEqualToString:@"copyText"]){NSString*text=[body[@"text"] isKindOfClass:NSString.class]?body[@"text"]:@"";if(!text.length||text.length>4096){[self deliver:@{@"id":identifier,@"error":@"无法复制此内容"}];return;}UIPasteboard.generalPasteboard.string=text;[self deliver:@{@"id":identifier,@"ok":@YES}];return;}
  if([type isEqualToString:@"openExternal"]){NSURL*stream=[NSURL URLWithString:[body[@"url"] isKindOfClass:NSString.class]?body[@"url"]:@""];BOOL secure=[stream.scheme.lowercaseString isEqualToString:@"https"],liveHTTP=[body[@"live"] boolValue]&&[stream.scheme.lowercaseString isEqualToString:@"http"];if((!secure&&!liveHTTP)||!stream.host.length){[self deliver:@{@"id":identifier,@"error":@"普通外部播放需使用 HTTPS；直播线路允许 HTTP"}];return;}NSURLComponents*target=[NSURLComponents new];target.scheme=@"vlc-x-callback";target.host=@"x-callback-url";target.path=@"/stream";target.queryItems=@[[NSURLQueryItem queryItemWithName:@"url" value:stream.absoluteString]];NSURL*external=target.URL;if(!external||![UIApplication.sharedApplication canOpenURL:external]){[self deliver:@{@"id":identifier,@"error":@"未检测到 VLC，请先安装 VLC"}];return;}[UIApplication.sharedApplication openURL:external options:@{} completionHandler:^(BOOL success){[self deliver:success?@{@"id":identifier,@"ok":@YES}:@{@"id":identifier,@"error":@"无法打开 VLC"}];}];return;}
  if(![body[@"url"] isKindOfClass:NSString.class])return;
  NSURL*url=[NSURL URLWithString:body[@"url"]];
  BOOL https=[url.scheme.lowercaseString isEqualToString:@"https"];
  BOOL liveHTTPRequest=[type isEqualToString:@"request"]&&[body[@"method"] isEqualToString:@"GET"]&&([body[@"livePlaylist"] boolValue]||[body[@"liveGuide"] boolValue])&&[url.scheme.lowercaseString isEqualToString:@"http"];
  BOOL liveHTTPPlayback=[type isEqualToString:@"play"]&&[body[@"context"] isKindOfClass:NSString.class]&&[body[@"context"] hasPrefix:@"live:"]&&[url.scheme.lowercaseString isEqualToString:@"http"];
  if((!https&&!liveHTTPRequest&&!liveHTTPPlayback)||!url.host.length){[self deliver:@{@"id":identifier,@"error":@"普通数据请求需使用 HTTPS；HTTP 仅用于直播列表、节目单和直播流"}];return;}
  if([type isEqualToString:@"play"]){
#if defined(SY_SIMULATOR_SMOKE)
    if([[body[@"context"] description] isEqualToString:@"smoke:playback"]){self.smokePlaybackDebug[@"phase"]=@"bridge-received";self.smokePlaybackDebug[@"bridgeURL"]=[body[@"url"] description]?:@"";[self writeSmokePlaybackDebug];}
#endif
    NSDictionary*headers=[body[@"headers"] isKindOfClass:NSDictionary.class]?body[@"headers"]:@{};
    NSString*requestedContext=[body[@"context"] isKindOfClass:NSString.class]?body[@"context"]:identifier;
    BOOL livePlayback=[requestedContext hasPrefix:@"live:"];
    NSURL*playURL=livePlayback?[self.hlsProxy prepareLive:url headers:headers]:[self.hlsProxy prepare:url headers:headers enabled:body[@"cleanHLS"]==nil||[body[@"cleanHLS"] boolValue]];
    if(!livePlayback&&[body[@"warmPlaylists"] isKindOfClass:NSArray.class])[self.hlsProxy seedPlaylists:body[@"warmPlaylists"]];
    #if defined(SY_SIMULATOR_SMOKE)
    if([requestedContext isEqualToString:@"smoke:playback"])self.smokeProxyActive=[playURL.scheme isEqualToString:@"http"]&&[playURL.host isEqualToString:@"127.0.0.1"];
#endif
    [self destroyCicadaPlayer];self.cicadaFallbackAttempted=NO;self.cicadaVODFallbackAttempted=NO;if(livePlayback)self.livePlaybackHeaders=headers;
    if(!livePlayback)self.vodCicadaHeaders=headers;
    AVURLAsset*asset=[AVURLAsset URLAssetWithURL:playURL options:@{@"AVURLAssetHTTPHeaderFieldsKey":headers}];
    AVPlayerItem*item=[AVPlayerItem playerItemWithAsset:asset];
    // Live playlists must keep enough media queued to survive segment jitter.
    // Starting with a one-second buffer and disabling automatic waiting made
    // AVPlayer freeze on the first decoded frame on slower relay servers.
    // VOD keeps 30s ahead: a 4s buffer drained in seconds on slow CDNs
    // (Keke through the local HLS proxy), so playback stalled a few seconds
    // after starting and the 15s stall-grace expiry reloaded the player.
    item.preferredForwardBufferDuration=livePlayback?0:30;if(!livePlayback)item.audioTimePitchAlgorithm=AVAudioTimePitchAlgorithmTimeDomain;
    // Keep one live AVPlayer across channel and mirror changes.
    // Direct AVPlayerLayer rendering avoids controller-owned video output paths.
    if([requestedContext hasPrefix:@"live:"]&&[self.playContext hasPrefix:@"live:"]&&self.nativePlayer&&self.nativePlayer.player){
      self.nativePlayer.player.automaticallyWaitsToMinimizeStalling=YES;
      AVPlayerItem*old=self.nativeItem;if(old){@try{[old removeObserver:self forKeyPath:@"status" context:&SYPlaybackStatus];}@catch(NSException*exception){}}
      if(old){@try{[old removeObserver:self forKeyPath:@"presentationSize" context:&SYVideoPresentationSize];}@catch(NSException*exception){}}
      self.nativeVideoReady=NO;self.liveTrackInspectionItem=nil;self.vodTrackInspectionItem=nil;
      if(self.stalledObserver){[NSNotificationCenter.defaultCenter removeObserver:self.stalledObserver];self.stalledObserver=nil;}
      if(self.failedObserver){[NSNotificationCenter.defaultCenter removeObserver:self.failedObserver];self.failedObserver=nil;}
      if(self.endObserver){[NSNotificationCenter.defaultCenter removeObserver:self.endObserver];self.endObserver=nil;}
      self.nativeItem=item;self.playContext=requestedContext;
      if([body[@"title"] isKindOfClass:NSString.class]){AVMutableMetadataItem*metadata=[AVMutableMetadataItem metadataItem];metadata.identifier=AVMetadataCommonIdentifierTitle;metadata.value=body[@"title"];item.externalMetadata=@[metadata];}
      [item addObserver:self forKeyPath:@"status" options:5 context:&SYPlaybackStatus];[item addObserver:self forKeyPath:@"presentationSize" options:1 context:&SYVideoPresentationSize];
      __weak SYController*weakOwner=self;__weak AVPlayerItem*weakItem=item;NSString*liveContext=requestedContext;
      self.stalledObserver=[NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemPlaybackStalledNotification object:item queue:nil usingBlock:^(NSNotification*note){dispatch_async(SYMainQueue(),^{SYController*owner=weakOwner;if(!owner||owner.nativeItem!=weakItem)return;[owner sendPlayback:@{@"context":liveContext,@"status":@"failed",@"error":@"视频数据读取中断，请切换备用线路"}];});}];
      self.failedObserver=[NSNotificationCenter.defaultCenter addObserverForName:@"AVPlayerItemFailedToPlayToEndTimeNotification" object:item queue:nil usingBlock:^(NSNotification*note){NSError*error=note.userInfo[@"AVPlayerItemFailedToPlayToEndTimeErrorKey"];dispatch_async(SYMainQueue(),^{SYController*owner=weakOwner;if(!owner||owner.nativeItem!=weakItem)return;[owner sendPlayback:@{@"context":liveContext,@"status":@"failed",@"error":error.localizedDescription?:@"视频播放中断，请切换备用线路"}];});}];
      self.endObserver=[NSNotificationCenter.defaultCenter addObserverForName:@"AVPlayerItemDidPlayToEndTimeNotification" object:item queue:nil usingBlock:^(NSNotification*note){dispatch_async(SYMainQueue(),^{SYController*owner=weakOwner;if(owner.nativeItem==weakItem)[owner sendPlayback:@{@"context":liveContext,@"status":@"ended"}];});}];
      [self.nativePlayer.player replaceCurrentItemWithPlayerItem:item];if(self.liveScreen.liveRendererLayer)self.liveScreen.liveRendererLayer.player=self.nativePlayer.player;[self layoutPlayer:body[@"frame"]?:@{}];[self.nativePlayer.player play];
      [self deliver:@{@"id":identifier,@"ok":@YES}];return;
    }
    BOOL reuseSession=!livePlayback&&requestedContext.length&&[requestedContext isEqualToString:self.playContext]&&self.playbackAttemptID>0;
    [self stopNativePlayback];
    self.playContext=requestedContext;
    double start=[body[@"startAt"] doubleValue];
    if(!livePlayback){
      NSString*episodeKey=[body[@"episodeKey"] isKindOfClass:NSString.class]?body[@"episodeKey"]:requestedContext;
      if(!reuseSession){
        [self.playbackGate beginSessionWithContext:requestedContext episodeKey:episodeKey initialPosition:__builtin_isfinite(start)&&start>0?start:0];
        if([body[@"wantsToPlay"] isKindOfClass:NSNumber.class])[self.playbackGate setWantsToPlayWithContext:requestedContext wantsToPlay:[body[@"wantsToPlay"] boolValue]];
      }
      self.playbackAttemptID=[self.playbackGate beginAttemptWithContext:requestedContext kernel:@"AVPlayer"];
      self.playbackEventSequence=0;self.pendingSeekID=0;self.pendingSliderSeekID=0;
      [self.playbackRuntime startSessionWithContext:requestedContext episodeIdentifier:episodeKey title:[body[@"title"] isKindOfClass:NSString.class]?body[@"title"]:@"" mediaURL:playURL startPosition:__builtin_isfinite(start)&&start>0?start:0 kernelName:@"AVPlayer" wantsToPlay:[self.playbackGate desiredPlaybackWithContext:requestedContext]];
    }else{self.playbackAttemptID=0;self.playbackEventSequence=0;}
    [self deliver:@{@"id":identifier,@"ok":@YES,@"attemptID":@(self.playbackAttemptID)}];
    [AVAudioSession.sharedInstance setCategory:AVAudioSessionCategoryPlayback error:NULL];
    [AVAudioSession.sharedInstance setActive:YES error:NULL];
    SYPlayerViewController*player=[SYPlayerViewController new];self.nativePlayer=player;
    player.entersFullScreenWhenPlaybackBegins=NO;player.exitsFullScreenWhenPlaybackEnds=NO;player.delegate=player;player.updatesNowPlayingInfoCenter=YES;player.allowsPictureInPicturePlayback=YES;player.canStartPictureInPictureAutomaticallyFromInline=YES;player.videoGravity=self.preferredVideoGravity.length?self.preferredVideoGravity:AVLayerVideoGravityResizeAspect;
    self.nativeItem=item;self.nativeVideoReady=NO;
    __weak SYController*weakOwner=self;__weak AVPlayerItem*weakItem=item;
    self.stalledObserver=[NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemPlaybackStalledNotification object:item queue:nil usingBlock:^(NSNotification*note){dispatch_async(SYMainQueue(),^{SYController*owner=weakOwner;if(!owner||owner.nativeItem!=weakItem||(owner.cicadaFallbackActive&&![owner.playContext hasPrefix:@"live:"]))return;BOOL live=[owner.playContext hasPrefix:@"live:"];if(live){[owner sendPlayback:@{@"context":owner.playContext?:@"",@"status":@"failed",@"error":@"视频数据读取中断，请切换备用线路"}];return;}AVPlayer*player=owner.nativePlayer.player;owner.vodStallTime=player?CMTimeGetSeconds(player.currentTime):0;owner.vodStallChecks=0;if(owner.vodStallWatchdogActive)return;owner.vodStallWatchdogActive=YES;[owner checkVODStallForItem:weakItem context:owner.playContext?:@""];});}];
    self.failedObserver=[NSNotificationCenter.defaultCenter addObserverForName:@"AVPlayerItemFailedToPlayToEndTimeNotification" object:item queue:nil usingBlock:^(NSNotification*note){NSError*error=note.userInfo[@"AVPlayerItemFailedToPlayToEndTimeErrorKey"];dispatch_async(SYMainQueue(),^{SYController*owner=weakOwner;if(!owner||owner.nativeItem!=weakItem||(owner.cicadaFallbackActive&&![owner.playContext hasPrefix:@"live:"]))return;BOOL live=[owner.playContext hasPrefix:@"live:"];if(!live&&[owner tryCicadaVODFallbackForItem:weakItem])return;[owner sendPlayback:@{@"context":owner.playContext?:@"",@"status":@"failed",@"error":error.localizedDescription?:@"视频播放中断，请切换备用线路"}];if(!live)[owner stopNativePlayback];});}];
    if([body[@"title"] isKindOfClass:NSString.class]){AVMutableMetadataItem*metadata=[AVMutableMetadataItem metadataItem];metadata.identifier=AVMetadataCommonIdentifierTitle;metadata.value=body[@"title"];item.externalMetadata=@[metadata];}
    player.player=[AVPlayer playerWithPlayerItem:item];player.player.automaticallyWaitsToMinimizeStalling=YES;if(livePlayback){[item addObserver:self forKeyPath:@"presentationSize" options:1 context:&SYVideoPresentationSize];}[item addObserver:self forKeyPath:@"status" options:5 context:&SYPlaybackStatus];
    __weak SYController*owner=self;__weak SYPlayerViewController*weakPlayer=player;
    player.onClose=^{SYController*strongOwner=owner;if(strongOwner.nativePlayer==weakPlayer){if(![strongOwner.playContext hasPrefix:@"live:"]){[strongOwner.playbackGate stopWithContext:strongOwner.playContext?:@""];strongOwner.playbackAttemptID=0;strongOwner.playContext=@"";}[strongOwner stopNativePlayback];}};
    player.onRestore=^(void(^handler)(BOOL)){SYController*strongOwner=owner;if(!strongOwner||!weakPlayer){handler(NO);return;}handler(weakPlayer.parentViewController==strongOwner||weakPlayer.parentViewController==strongOwner.appScreen||weakPlayer.parentViewController==strongOwner.liveScreen);};
    self.lastVODProgressTime=-1;
    self.timeObserver=[player.player addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(livePlayback?3:5,600) queue:SYMainQueue() usingBlock:^(CMTime time){
      SYController*strongOwner=owner;if(!strongOwner||strongOwner.nativePlayer!=weakPlayer)return;
      if(strongOwner.cicadaFallbackActive)return;
      if(!livePlayback&&(strongOwner.nativeItem.status!=AVPlayerItemStatusReadyToPlay||strongOwner.pendingStartAt>0||strongOwner.pendingSeekID))return;
      double seconds=CMTimeGetSeconds(time);if(!__builtin_isfinite(seconds)||seconds<0)return;
      // B2：通知不到的卡顿。AVPlayerItemPlaybackStalledNotification 不是
      // 每次卡住都会发（代理取分片挂起时画面直接定住）；用 5 秒轮询补一
      // 张网：点播、正在播、时间连续两拍没推进，就按卡顿处理，走同一
      // 套 15 秒宽限（先记进度基线，下一拍仍不动才起宽限）。暂停、快
      // 到片尾不算；seek 会让时间跳变，不会误判为不动。
      if(!livePlayback){
        AVPlayer*observerPlayer=strongOwner.nativePlayer.player;
        double observerTotal=strongOwner.nativeItem?CMTimeGetSeconds(strongOwner.nativeItem.duration):0;
        BOOL nearEnd=__builtin_isfinite(observerTotal)&&observerTotal>0&&(observerTotal-seconds)<2;
        if(observerPlayer&&observerPlayer.rate>0&&strongOwner.nativeItem.status==1&&!nearEnd){
          if(__builtin_isfinite(strongOwner.lastVODProgressTime)&&seconds>=strongOwner.lastVODProgressTime-0.05&&seconds<=strongOwner.lastVODProgressTime+0.5){
            if(!strongOwner.vodStallWatchdogActive){strongOwner.vodStallTime=strongOwner.lastVODProgressTime;strongOwner.vodStallChecks=0;strongOwner.vodStallWatchdogActive=YES;[strongOwner checkVODStallForItem:strongOwner.nativeItem context:strongOwner.playContext?:@""];}
          }else{strongOwner.lastVODProgressTime=seconds;if(strongOwner.nativeItem.preferredForwardBufferDuration>0&&strongOwner.nativeItem.preferredForwardBufferDuration<30)strongOwner.nativeItem.preferredForwardBufferDuration=30;}
        }else{strongOwner.lastVODProgressTime=seconds;}
      }
      double totalDuration=strongOwner.nativeItem?CMTimeGetSeconds(strongOwner.nativeItem.duration):0;
      [strongOwner sendPlayback:@{@"context":strongOwner.playContext?:@"",@"status":@"progress",@"time":@(seconds),@"duration":@(__builtin_isfinite(totalDuration)&&totalDuration>0?totalDuration:0),@"removedAdSegments":@(strongOwner.hlsProxy.removed),@"removedAdSeconds":@(strongOwner.hlsProxy.removedSeconds)}];
    }];
    self.endObserver=[NSNotificationCenter.defaultCenter addObserverForName:@"AVPlayerItemDidPlayToEndTimeNotification" object:item queue:nil usingBlock:^(id notification){
      dispatch_async(SYMainQueue(),^{SYController*strongOwner=owner;if(strongOwner.nativePlayer!=weakPlayer||(strongOwner.cicadaFallbackActive&&![strongOwner.playContext hasPrefix:@"live:"]))return;[strongOwner sendPlayback:@{@"context":strongOwner.playContext?:@"",@"status":@"ended"}];});
    }];
    self.pendingStartAt=(!livePlayback&&__builtin_isfinite(start)&&start>0)?start:0;self.lastSeekTargetTime=self.pendingStartAt>0?self.pendingStartAt:-1;self.lastSeekTimestamp=0;
    double requestedRate=[body[@"rate"] doubleValue];float rate=(requestedRate>=0.5&&requestedRate<=2)?(float)requestedRate:1;self.currentVODRate=rate;
    UIViewController*playerOwner=[self.playContext hasPrefix:@"live:"]&&self.liveScreen?self.liveScreen:([self.appScreen.state[@"page"] isEqualToString:@"detail"]?self.appScreen:self);
    [playerOwner addChildViewController:player];
    player.view.frame=(CGRect){{0,0},{0,0}};
    if([self.playContext hasPrefix:@"live:"]&&self.liveScreen) [self.liveScreen.playerHost addSubview:player.view];
    else if(playerOwner==self.appScreen)[self.appScreen.detailPlayerContainer mountRenderView:player.view];
    else if([self.playContext hasPrefix:@"live:"]) [self.view addSubview:player.view];
    else [self.web.scrollView addSubview:player.view];
    [player didMoveToParentViewController:playerOwner];
    if([body[@"frame"] isKindOfClass:NSDictionary.class])[self layoutPlayer:body[@"frame"]];if(livePlayback)[self attachLiveLayerRendererForItem:item];else [self attachVODRendererForItem:item];
    if(body[@"muted"]!=nil)player.player.muted=[body[@"muted"] boolValue];
    if(livePlayback||[self.playbackGate desiredPlaybackWithContext:self.playContext?:@""]){[player.player play];player.player.rate=rate;}else [player.player pause];
    if(!livePlayback)[player.player addObserver:self forKeyPath:@"timeControlStatus" options:NSKeyValueObservingOptionNew context:&SYPlaybackIntent];
#if defined(SY_SIMULATOR_SMOKE)
    if([requestedContext isEqualToString:@"smoke:playback"]){self.smokePlaybackDebug[@"phase"]=@"player-created";self.smokePlaybackDebug[@"playURL"]=playURL.absoluteString?:@"";self.smokePlaybackDebug[@"playerOwner"]=playerOwner==self.appScreen?@"appScreen":@"controller";self.smokePlaybackDebug[@"playItemStatus"]=@(item.status);[self writeSmokePlaybackDebug];}
#endif
    return;
  }
  if(![type isEqualToString:@"request"])return;
  NSString*method=body[@"method"]?:@"GET";
  if(![method isEqualToString:@"GET"]&&![method isEqualToString:@"POST"]&&![method isEqualToString:@"HEAD"]){[self deliver:@{@"id":identifier,@"error":@"不支持的请求方法"}];return;}
  NSMutableURLRequest*request=[NSMutableURLRequest requestWithURL:url];request.HTTPMethod=method;request.timeoutInterval=18;if([body[@"livePlaylist"] boolValue])request.cachePolicy=NSURLRequestReloadIgnoringLocalCacheData;
  if([body[@"headers"] isKindOfClass:NSDictionary.class])request.allHTTPHeaderFields=body[@"headers"];
  if([body[@"body"] isKindOfClass:NSString.class])request.HTTPBody=[body[@"body"] dataUsingEncoding:NSUTF8StringEncoding];
  __weak SYController*weakSelf=self;
  NSURLSessionDataTask*task=[self.session dataTaskWithRequest:request completionHandler:^(NSData*data,NSURLResponse*response,NSError*error){
    SYController*owner=weakSelf;if(!owner)return;
    dispatch_async(SYMainQueue(),^{[owner.tasks removeObjectForKey:identifier];});
    if(error){[owner deliver:@{@"id":identifier,@"error":error.localizedDescription?:@"网络错误",@"errorCode":@(error.code)}];return;}
    if(data.length>12*1024*1024){[owner deliver:@{@"id":identifier,@"error":@"响应过大"}];return;}
    NSData*payload=data;if([body[@"liveGuide"] boolValue]){NSData*decoded=SYGunzipEPG(data);if(!decoded){[owner deliver:@{@"id":identifier,@"error":@"节目单压缩文件损坏或解压后超过 48 MB"}];return;}payload=decoded;}
    NSHTTPURLResponse*http=(NSHTTPURLResponse*)response;
    [owner deliver:@{@"id":identifier,@"status":@(http.statusCode),@"url":http.URL.absoluteString?:@"",@"headers":http.allHeaderFields?:@{},@"bodyBase64":[payload base64EncodedStringWithOptions:0]?:@""}];
  }];
  self.tasks[identifier]=task;[task resume];
}
- (void)webView:(WKWebView*)webView decidePolicyForNavigationAction:(WKNavigationAction*)action decisionHandler:(void(^)(WKNavigationActionPolicy))handler {
  handler(action.request.URL.isFileURL?1:0);
}
@end
@interface SYSceneDelegate:NSObject<UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow*window;
@end
@implementation SYSceneDelegate
- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options {
  if(![scene isKindOfClass:UIWindowScene.class])return;
  self.window=[[UIWindow alloc]initWithWindowScene:(UIWindowScene*)scene];
  self.window.rootViewController=[SYController new];
  [self.window makeKeyAndVisible];
}
@end
@interface SYAppDelegate:NSObject<UIApplicationDelegate>
@end
@implementation SYAppDelegate
- (BOOL)application:(UIApplication*)application didFinishLaunchingWithOptions:(NSDictionary*)options {return YES;}
@end
int main(int argc,char**argv){@autoreleasepool{return UIApplicationMain(argc,argv,nil,NSStringFromClass(SYAppDelegate.class));}}
