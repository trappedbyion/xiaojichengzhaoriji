# 金币自律 · 鸿蒙版（HarmonyOS NEXT / 7.x）

把网页版包进 **ArkWeb** 的原生鸿蒙工程，并通过原生桥接补上「定时提醒 + 铃声 + 振动 + 通知权限」。

## 这是什么

- `entry/src/main/ets/pages/Index.ets` — 用 `Web` 组件加载 `rawfile/index.html`（网页版整体），并启用 localStorage（`domStorageAccess`）。
- `entry/src/main/ets/bridge/NativeBridge.ets` — 原生桥接对象，网页通过 `window.NativeBridge` 调用：
  - `requestNotificationPermission()` 申请通知权限
  - `scheduleDailyReminder(id, hour, minute, title, content)` 用**代理提醒（Reminder Agent）**设每天定时提醒（到点弹通知+铃声+振动，无需前台服务）
  - `cancelReminder(id)` 取消提醒
  - `vibrate(ms)` 振动（执行满 1 小时到点）
- `rawfile/` — 网页版全部静态文件（已从 `app/` 复制）。

## 前置条件（缺一不可）

1. **DevEco Studio**（华为 IDE，[下载](https://developer.huawei.com/consumer/cn/deveco-studio/)），选 **HarmonyOS NEXT** 版本。
2. **华为开发者账号**（免费，用于生成签名证书）。
3. 手机开启**开发者模式**（设置 → 关于本机 → 连点 7 次版本号）。

## 构建步骤

1. DevEco Studio → 新建工程 → **Empty Ability** → 语言 **ArkTS** → API 选你 SDK 默认（12+）。
2. 按下面的映射，把本目录的文件**覆盖/粘贴**到新工程对应位置（路径一模一样）：

   | 本目录文件 | 放到工程里 |
   |---|---|
   | `entry/src/main/ets/entryability/EntryAbility.ets` | 同名替换 |
   | `entry/src/main/ets/pages/Index.ets` | 同名替换 |
   | `entry/src/main/ets/bridge/NativeBridge.ets` | 新建 `bridge` 目录放入 |
   | `entry/src/main/module.json5` | 同名替换（或手动把 `requestPermissions` 三条权限加进去）|
   | `entry/src/main/resources/base/profile/main_pages.json` | 同名替换 |
   | `entry/src/main/resources/base/element/string.json` `color.json` | 同名替换 |
   | `entry/src/main/resources/base/media/app_icon.png` `startIcon.png` | 放入 media 目录 |
   | `entry/src/main/resources/rawfile/`（整个文件夹）| 放入 rawfile |
   | `AppScope/app.json5`、`AppScope/resources/...` | 同名替换（注意 bundleName 改成你自己的，如 `com.yourname.coinplanner`）|

3. **File → Project Structure → Signing Configs** → 勾选 **Automatically generate signature**，用华为账号登录生成调试证书。
4. 手机 USB 连电脑（开启开发者模式 + USB 调试），DevEco 顶部选中你的设备 → 点 **Run ▶**，自动安装到手机。

## 网页版改动会自动同步

- 网页版代码在 `app/` 目录；每次改完，把 `index.html / styles.css / app.js / manifest.json / sw.js / icons/` **重新复制到 `rawfile/`** 再重新 Run 即可。
- 也可以用一条命令（PowerShell，在项目根目录执行）：
  ```powershell
  Copy-Item ..\app\index.html, ..\app\styles.css, ..\app\app.js, ..\app\manifest.json, ..\app\sw.js .\entry\src\main\resources\rawfile\
  Copy-Item ..\app\icons\* .\entry\src\main\resources\rawfile\icons\
  ```

## 数据与云同步

- 网页版数据存在 ArkWeb 的 localStorage 里，**App 卸载会清空**（和浏览器版互不相通）。
- 云同步（Supabase）在原生版里**照常可用**：设置里填同样的 Supabase URL + anon key + 同步码，即可让「手机 App」和「电脑浏览器」互通。

## 需要注意 / 可能要微调

- **Reminder Agent 字段名**（`ReminderRequestCalendar`、`repeatDays` 等）随 SDK 版本略有差异；若编译报错，请对照 DevEco 里 `@kit.BackgroundTasksKit` 的类型定义微调 `NativeBridge.ets`。
- 「覆盖最上层权限 / 亮屏监测」属于更重的原生能力（悬浮窗 `@ohos.window`、屏幕状态监听），本版先用**代理提醒**覆盖「定时闹钟」核心需求，那两项如需要可后续再加。
- 首次运行会弹通知权限请求，点允许即可。
