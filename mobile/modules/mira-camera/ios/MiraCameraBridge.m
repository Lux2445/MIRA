#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(MiraCameraManager, RCTViewManager)
RCT_EXPORT_VIEW_PROPERTY(active, BOOL)
RCT_EXPORT_VIEW_PROPERTY(frontCamera, BOOL)
RCT_EXPORT_VIEW_PROPERTY(fps, NSInteger)
RCT_EXPORT_VIEW_PROPERTY(onLandmarks, RCTDirectEventBlock)
RCT_EXPORT_VIEW_PROPERTY(onCameraError, RCTDirectEventBlock)
@end
