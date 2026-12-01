import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { NativeBridge } from '../bridge/NativeBridge';

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();
  bridge: NativeBridge = new NativeBridge();

  aboutToAppear(): void {
    const ctx = getContext(this) as common.UIAbilityContext;
    this.bridge.setContext(ctx);
  }

  build() {
    Column() {
      // 加载打包在 rawfile 里的网页版（离线可用，数据存于 ArkWeb localStorage）
      Web({ src: $rawfile('index.html'), controller: this.controller })
        .javaScriptAccess(true)   // 允许网页执行 JS
        .domStorageAccess(true)   // 启用 localStorage（数据持久化的关键）
        .fileAccess(true)         // 允许访问本地资源（css/js/图片相对路径）
        .onControllerAttached(() => {
          // 注入原生桥接对象 window.NativeBridge
          this.controller.registerJavaScriptProxy(
            this.bridge,
            'NativeBridge',
            ['requestNotificationPermission', 'scheduleDailyReminder', 'cancelReminder', 'vibrate']
          );
        })
        .width('100%')
        .height('100%')
    }
    .width('100%')
    .height('100%')
  }
}
