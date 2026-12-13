<img src="assets/logo.png" alt="桔子好声音" width="260">

# 桔子好声音歌词播放器

本次交付为 **2026.12.13.11-preview**，基于 `2343701`。本地部署、播放器源码和构建方法在本仓库中。原站、小程序和发布签名独立管理。

## 开始使用

- **Windows x64** 解压 Juzi 文件夹，双击 `Start.cmd` 打开本机 H5。按空格播放或暂停，S 搜索，P 按歌手点歌，M 打开我的歌单，F 切换全屏。更多说明见 [Windows 使用说明](deploy/Windows.md)。
- **Android 2.0** 安装测试 APK 后选择「本机显示歌词」或「扫码连接主机」。沿用 Java WebView，播放器与遥控器使用 Material 3 风格的控件、配色和 Material Symbols Rounded 图标。H5 桌面遵循 WinUI 3 设计语言，使用微软 Fluent System Icons 图标，两套资源与许可随包提供。
- **电脑与 APK 配对** 请先关掉普通启动窗口，运行 `Start-With-Android.cmd`。打开右上角「手机遥控」，在客户端扫码或手动输入设备码。该模式会把同步消息发给原站 `juzi-lyrics.pages.dev` 的在线中继，依赖原站可用性。
- **云环境预览** 主机与同站网页遥控器使用自带中继，打开「手机遥控」扫码即可。手机也必须能访问该预览。此房间与 Android 客户端默认连接的原站房间相互独立。独立服务只保留内存房间，重启会断开连接。多人跨设备活动需要各设备都能访问的 HTTPS 站点。

曲库含 1,933 条同步歌词，不含歌曲录音。首次打开会停在 Beyond 的《海阔天空》。在线音乐、听歌识曲与微信身份服务需另行配置。独立部署默认使用网页观众房间，关闭微信小程序桥接。

## Android 播放器

手机竖屏默认显示 Material 3 风格的封面页。点击封面或底栏的歌词图标查看同步歌词，点唱片图标返回封面。歌词页保留前后跳 5 秒按钮，封面页可从「更多」使用这两个操作。播放中只有歌词页会自动收起控制栏，点舞台可恢复。短横屏直接显示歌词和工具栏。

- 遇到可读取的歌曲封面，应用会用 Material Color Utilities 计算背景、播放键和切歌键的色阶。曲库中的本地歌词没有专辑图时显示内置插画，沿用品牌橙。左上角始终使用独立的吉他图标，可在显示设置中隐藏。
- 「设置 → 显示与歌词 → 液态玻璃」默认关闭。打开后，按钮、进度条、设置开关、面板和底栏都使用透光材质。底栏支持按住横拖，松开时切换到最近的一项。玻璃开关可点击或横拖。
- 展开「玻璃效果」，在封面预览下方左右拖动各个参数条，调节透明度、模糊半径、折射强度、折射高度、对比度和饱和度。点「恢复默认」重置。开关和参数保存在当前设备，遥控端单独设置。老版本 WebView 的滤镜支持有限，卡顿时可关闭此选项。
- 竖屏布局与播放键的交互参照 [XiangsuPlayerHQ 的经典播放器](https://github.com/r3n011/XiangsuPlayerHQ/blob/7a16418147709b2f0f1cec42bbc692d691653ac0/app/src/main/java/com/theveloper/pixelplay/presentation/components/player/FullPlayerContent.kt#L2910) 和 [AnimatedPlaybackControls](https://github.com/r3n011/XiangsuPlayerHQ/blob/7a16418147709b2f0f1cec42bbc692d691653ac0/app/src/main/java/com/theveloper/pixelplay/presentation/components/player/AnimatedPlaybackControls.kt)。Juzi 保留原有的选歌、播放和同步逻辑。
- 玻璃效果移植自 [AndroidLiquidGlass 的示例控件](https://github.com/Kyant0/AndroidLiquidGlass/tree/28df770f7a7b4e5aec58b3a27e4e242c72739625/app/src/commonMain/kotlin/com/kyant/backdrop/catalog/components)。现有 Java WebView 使用 CSS 背景滤镜、SVG 位移图和弹簧动画实现，色散采用三通道采样。与原生 Compose 着色器的渲染存在差异。许可和改动说明见 [AndroidLiquidGlass.txt](licenses/AndroidLiquidGlass.txt)。

## WinUI 3 风格的 H5 界面

Windows 使用浏览器呈现深色页面。桌面宽窗口的左侧导航可切换正在播放、歌手点歌、我的歌单和设置。点击左上角菜单按钮可收起或展开导航，偏好保存在本机。缩小到不足 800 像素宽或不足 480 像素高时，常用命令回到顶部及底部工具栏。

- 按 Ctrl+K 或 S 搜索，用方向键选择，按回车点歌。Esc 关闭当前面板。
- 在底部点击字号按钮，用滑块或加减按钮调整字号。设置页和播放器共用同一字号。
- 左侧导航支持方向键切换焦点。按空格播放后会自动收起播放工具，点击歌词区恢复。
- 图标来自 Microsoft Fluent UI System Icons 1.1.348，许可见 `licenses/line-icons.txt`。网页以 CSS 实现 WinUI 3 风格的材质与控件。

## 新功能和修复

「设置 → 排练助手」提供三个独立的本机开关，默认全部关闭。

| 开关 | 开启后的效果 |
| --- | --- |
| 记住播放进度 | 下次回到上次的本地歌曲与时间点，保持暂停。关闭时清除进度。 |
| 只显示三行歌词 | 仅显示当前句、上一句和下一句。 |
| 间奏倒计时 | 两句相隔至少 8 秒时，在下一句开始前显示 5 秒倒数。 |

底栏爱心可收藏到「我喜欢的歌」。修正了内嵌歌词按地址请求、LRC 时间偏移、拼音首字母搜索、无头像歌手缺失、零秒间隔被覆盖、编辑歌单改变播放队列、切歌后的旧计时器、冷启动扫码导入和关闭扫码后相机延迟启动等问题。

## 从源码运行与构建

建议安装 Node.js 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci --prefix deploy
npm start --prefix deploy
```

默认地址为 `http://127.0.0.1:3000/`。可通过环境变量 `HOST` 和 `PORT` 指定监听地址。需要在下载页提供本机生成的独立测试包时，将 `JUZI_PREVIEW_APK` 设为 `1` 后再启动。

- Windows 打包前解压官方 Node.js 24 Windows x64 版并核对 SHA-256，运行 `python3 deploy/package-windows.py /path/to/node-v24.14.0-win-x64 Juzi-Windows-x64.zip`。运行时及其许可证会随包复制。
- Android 构建需要 Linux 或 WSL、JDK 17、Python 3、zip、Android SDK Platform 35 和 Build Tools 35.0.0。将 `ANDROID_HOME` 设为 SDK 目录后执行 `bash android-juzi/build.sh`。可通过 `BUILD_TOOLS`、`ANDROID_JAR` 和 `ECJ_JAR` 覆盖默认位置或选择 ECJ 编译器。
- 默认产物 `android-juzi/build/juzi-preview.apk` 使用独立包名 `cn.juzi.remote.preview`、本地测试签名并停用自动更新，可与原版共存。请保留本地密钥以便更新同一测试安装。正式构建使用 `bash android-juzi/build.sh release`，产物 `juzi-unsigned.apk` 需要原发布者签名才能覆盖安装。源码包不含签名密钥。

## 回归检查

保持本机服务运行。在第二个终端从仓库根目录执行以下命令。Linux 默认使用 `/usr/bin/chromium`，Windows 默认使用 Edge。若路径不同，将 `JUZI_BROWSER` 设为浏览器可执行文件的绝对路径。

```sh
npm ci --prefix qa
node --test qa/*.test.cjs juzi-mini-backend/test/*.test.mjs
for suite in material3 stage-player winui remote-interaction-fixes ui-live-sync logic-audit-regressions logic-audit-guardrails wechat-shake led-all-scenes-calibration led-all-scenes
do
    node "qa/$suite.cjs" || exit 1
done
```

`stage-player` 与 `winui` 使用本机真实 WebSocket，其他浏览器测试隔离外部通信。仿真屏幕、模拟传感器与模拟账号结果无法验证实机安装、后台收音、微信授权、在线音乐播放和现场 LED 硬件。

---

## 原项目说明与历史发布记录

以下记录对应上游版本 2026.12.12.5。原站为 https://juzi-lyrics.pages.dev/ ，兼容入口为 https://juzi-lyrics-studio.pages.dev/ 。本次预览未更改这两个站点。

## 功能

H5 舞台歌词与独立歌手提词、Remote 遥控和多屏同步、歌单抽奖、观众互动与摇一摇比赛、背景和图片文字编辑、可选听歌识曲，以及可选音乐平台输出。小程序仅用于观众扫码参加互动。

## 目录

- 仓库根目录：Cloudflare Pages 网站（HTML、CSS、JS、LRC、公开资源和 Functions）。
- relay/：播放器实时通信服务。
- juzi-mini-backend/：观众互动 Cloudflare Worker / Durable Objects。
- juzi-wechat-miniapp/：观众小程序及微信身份云函数。
- music-output-src/：音乐平台适配与构建源码；已构建的服务端函数位于 functions/。
- android-juzi/：安卓客户端源文件，签名文件独立保管。
- qa/：本次回归用例和结果，浏览器测试通过隔离的通信服务运行，不创建正式活动。

## 本次修复

1. Remote 中奖人数输入不再被每次实时快照覆盖；验证 1–99 整数，回车或离开输入框提交。倒计时与门槛输入同样保护正在编辑的内容。
2. 新版完整歌词同步时更新播放/暂停按钮；用统一矢量图标表示状态，多设备遥控时短时间内丢弃过期播放状态。
3. 主持工具中的中奖记录和观众投票卡片按自然高度滚动，避免被挤成无法操作的细条。
4. 主持页重新打开时从当前消息游标接收小程序报名，避免重放历史报名。重新开放报名时清除参与设备的旧报名状态，保留主持端的投票和中奖历史。短暂断线重连继续原消息游标。

## 配置与部署

需要 Node.js 和 Cloudflare Wrangler。先在自己的 Cloudflare 账户完成登录；使用根目录 wrangler.toml 部署 Pages。实时通信 Worker 及其 Durable Object 绑定须先按实际账户配置；不要直接使用别人的绑定。

小程序 AppID、CloudBase 环境和后端地址见各模块配置。微信云函数通过环境变量 JUZI_BACKEND_URL、JUZI_GATEWAY_SECRET 配置中转；后端对应配置见 juzi-mini-backend/README.md。音乐平台、识曲等密钥按 functions/ 中的环境变量要求在 Cloudflare 后台设置。仓库不保存登录会话、API 密钥或签名密钥。

## 检查

在 qa/ 运行 npm install 安装测试依赖，然后回到仓库根目录运行 node qa/remote-interaction-fixes.cjs、node qa/relay-startup.test.cjs、node qa/remote-controls-transport.test.cjs、node qa/ui-live-sync.cjs。浏览器测试默认使用 Windows Edge，可在 qa/harness.cjs 修改本机浏览器路径。

本次用真实浏览器界面与隔离通信验证；中转游标用实际 RoomCore 加模拟网络验证。测试歌词、身份和网络失败均明确为测试输入，不代表实体手机或微信登录实测。

## 回滚

Cloudflare Pages 可在部署历史中将之前的正式部署回滚到生产。升级前主站部署为 426676fd-900b-4c59-8509-9aac12246a2c，兼容入口为 196374f2-9312-48dc-9f40-fb0ec3a54ff6。此次提交保留原有 Git 历史，没有强制推送。

## 第三方组件

各开源组件及字体的许可证位于 licenses/、assets/ 及对应模块，使用与再分发须遵循其各自许可证。音乐平台可用性取决于账号、地区和平台接口；网站不会替代平台的播放许可。

## 临时 LED 反向拉伸补偿

适用于电脑仍横向输出 1920×1080，而 LED 实际为竖屏 1144×1612 的安装。设置 → 显示与歌词 → 临时 LED 比例补偿，开启后按物理竖屏排版，反向映射到电脑横向信号。Remote 可控制当前预览主机的开关；每台主机独立记忆。

歌词、图片背景、画面元素、歌名、结束画面、歌单抽奖、观众互动的所有玩法、摇一摇倒计时/排名/二维码/领奖台，以及 Folia 整页共用补偿比例。抽奖 iframe 保持原 DOM 位置，开关只改变外层显示几何，不重载比赛。校准图可覆盖互动页，右下角退出。

操作菜单与 Remote 界面保留正常操作比例。电脑上的大屏信号显得扁宽属于预期；物理 LED 的圆形和正方形需由现场验收。已通过隔离浏览器场景与比例计算检查，未声称真实 LED 硬件已经由自动测试测量。

## 微信网页摇动与昵称校验

2026.12.12.4 将网页传感器采样窗口改为有上限的自适应窗口，兼容低频回调。授权之后必须实际收到有效传感器样本，才标记为摇动就绪；缺少数据时明确提示，可切换等效轻点方式。比赛期间允许已报名观众切换输入方式，保留同一计分间隔、房间和序号；重进页面根据主持端确认的序号续传。

观众昵称为必填项；网页和主持端共同拒绝空白及不可见昵称。已填昵称会记住，头像仍选填。

## 2026.12.12.5 互动逻辑复查

修复 Remote 修改人数误清报名、错误设置部分生效、取消比赛和清空历史残留报名、授权等待时跨轮次报名，以及小程序结算遗漏已接收计分的问题。先冻结服务端再补齐最终成绩，确认失败可重试，确认后成绩保持不变。

修复前后证据、测试边界与回退方式见 [检查报告](qa/logic-audit/检查报告.md)。新增可重复测试：node qa/logic-audit-regressions.cjs、node qa/logic-audit-guardrails.cjs、node qa/logic-audit-freeze.test.cjs。后端 26 项检查通过；本次使用隔离浏览器及合成输入，并非再次进行了实体手机或 220 人现场测试。
