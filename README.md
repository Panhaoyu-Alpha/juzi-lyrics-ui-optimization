<img src="assets/logo.png" alt="桔子好声音" width="220">

# 桔子好声音 · 音乐节提词器

用手机遥控切歌，让观众看舞台歌词，让歌手看滚动提词。个人排练时，双击歌词就能从指定的那句开始练，还可以开启间奏倒计时，提前 5 秒准备开唱。

**内置 1,933 首同步歌词，涵盖 161 位歌手。** 歌词可离线滚动，曲库不含歌曲录音，练唱时请另备伴奏。

[下载双端通用版](https://github.com/Panhaoyu-Alpha/juzi-lyrics-ui-optimization/releases/latest) · [演出操作](#演出操作) · [快速开始](#快速开始) · [Android 播放器](#android-播放器) · [Windows 舞台](#windows-舞台) · [排练助手](#排练助手) · [手机遥控与多屏同步](#手机遥控与多屏同步) · [从源码运行与构建](#从源码运行与构建)

Android 默认采用 **Material 3** 风格，可随时切换到液态玻璃。Windows 版采用 **WinUI 3** 风格，在浏览器中运行。

| 默认封面 | 液态玻璃 | 同步歌词 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/material3.png" alt="Android 默认封面页，品牌橙色播放键和底部导航" width="250"> | <img src="docs/screenshots/liquid-glass.png" alt="开启液态玻璃后，背景纹理透过播放键与底栏" width="250"> | <img src="docs/screenshots/lyrics.png" alt="歌词随进度滚动，当前句放大高亮，底部可前后跳 5 秒" width="250"> |

## 快速开始

| 你想做什么 | 从这里开始 |
| --- | --- |
| 在音乐节投屏 | 双击 `Start-Festival.cmd`，按 F8 进入音乐节提词。在「弹幕」开启扫码互动。 |
| 播放音乐或伴奏 | 选歌后打开「伴奏与音量」，连接酷狗选原曲或伴奏，也可以导入本地音频。 |
| 在电脑上排练 | 解压 Windows Universal 发行包，双击 `Juzi/Start.cmd`。首次打开停在 Beyond 的《海阔天空》，按空格开始滚动。 |
| 在手机上看歌词 | 安装 Android 预览 APK，选择「本机显示歌词」。点封面进入歌词页，点底栏的唱片图标返回。 |
| 用手机控制电脑 | 电脑运行 `Start-With-Android.cmd`，打开「手机遥控」，用 Android 客户端扫码。[查看配对步骤](#手机遥控与多屏同步) |
| 从 GitHub 下载了源码 | 安装 Node.js，在仓库根目录[启动本地服务](#从源码运行与构建)。启动脚本仅随打包后的 Windows 版提供。 |

**试着点一首歌。** 搜索歌名、歌手或拼音首字母，例如输入 `zhdxps` 找到《最后的嬉皮士》。双击某句歌词就能跳到那一句，点爱心收进「我喜欢的歌」。

## 演出操作

**上台前试音**　Windows 从左侧导航打开「伴奏与音量」，Android 选择「本机显示歌词 → 更多 → 伴奏与音量」。先点「测试音」，然后选择音源。应用音量与静音状态保存在这台设备，不会改变系统音量。外部播放器和其他主机的音量由各自设备控制。

- **酷狗音乐**　扫码连接后选「原曲」或「伴奏」，确认录音版本。重新打开时会记住已连接账号的输出模式。仅选择平台不会自动开启声音。曲目可用性、完整播放和独立伴奏取决于平台、网络和账号权限。
- **本地文件**　先选歌，再导入对应的 MP3、M4A 或 WAV。音频只在本机播放，歌词跟随音频时间。切歌或刷新后需重新导入。

**自定义控制栏**　进入「设置 → 自定义控制栏」，分别调整播放器和音乐节提词的操作。打开开关放到一级，关闭收进「更多」。隐藏和锁定默认都在一级，布局仅在本机保存，随时可以恢复默认。

**提词与投屏**　打开「音乐节提词」或按 F8。拖动字号滑块调节文字大小与位置，按 1 或 2 可直接切到最大或最小，B 切黑场，空格暂停或继续，左右键跳转 5 秒。点击背景图标切换预设、上传图片或调整亮度。点画面隐藏工具，退出不打断播放。

**观众弹幕**　电脑与手机连接到同一个可信局域网。Windows 使用 `Start-Festival.cmd`，主机控制页保留在本机 3000 端口，观众页通过 3001 端口提供。若电脑有多个网络，可在「观众互动 → 主持工具 → 观众网络」选择现场网卡。观众扫码后填写昵称，每 5 秒可发一条，最多 36 个字。弹幕分三条轨道显示在歌词上方，支持逐条审核、直接上屏、暂停和清空。审核面板在投影画面上可见，退出提词会清空弹幕并关闭接收。可在「设置 → 显示与歌词 → 禁用弹幕」隐藏入口、清空队列并停用发送，重新允许后仍需手动开启接收。Android 独立主持时可用同版本 App 的「观众入场」输入房间码，需在线互动服务可用。

**摇一摇挑战赛**　打开「观众互动」，选择 15、25 或 40 秒，设置获奖人数。观众报名后由主持人发令。大屏展示倒数、动态赛道、全场累计次数、反超提示、最后 5 秒冲刺和领奖台。主持人可暂停、提前结束、揭晓或开始下一轮。主机音效在「主持工具」单独开启。普通局域网 HTTP 网页默认用轻点计分。HTTPS 页面支持授权后摇动，信号不足时可改用轻点。

## Android 播放器

### 跟随封面换色的 Material 3

默认使用 Material 3 风格和 Material Symbols Rounded 图标。读取到封面时，播放器会从中提取颜色，分别用于背景、播放键和切歌键。没有封面或图片加载失败时，自动回到品牌橙和内置插画。

竖屏可以在封面和歌词之间切换。歌词页提供前后跳 5 秒的按钮，封面页可从「更多」找到这两个操作。播放时歌词页会自动收起控制栏，轻点舞台即可恢复。短横屏直接显示歌词，空间不足时播放键和歌单工具分行排列。

### 液态玻璃

在 **设置 → 显示与歌词 → 液态玻璃** 开启，默认关闭。按钮、滑块、开关、面板和底栏都会透出背景。按住底栏左右拖动，松手即可切换到最近的页面。开关既可以轻点，也可以横向拖动。

展开「玻璃效果」可以边调边看。透明度默认 **97%**，模糊半径默认 **2 px**。想让背景纹理更清楚，可以先降低模糊半径。想改变边缘的弯曲感，可以调节折射强度和折射高度。还可调整对比度、饱和度，或点「恢复默认」重置全部六项。

<details>
<summary>查看玻璃效果设置与实时预览</summary>

<img src="docs/screenshots/glass-settings.png" alt="液态玻璃设置，显示实时折射预览与六个参数滑块" width="320">

</details>

玻璃偏好保存在本机，手机遥控器和电脑主机可以使用不同外观。部分旧版 WebView 对背景滤镜支持有限，遇到卡顿可关闭液态玻璃，回到 Material 3。

## Windows 舞台

![Windows H5 舞台，左侧是歌手点歌、歌单与现场工具，中间高亮当前歌词，底栏可调整字号](docs/screenshots/windows.png)

浏览器里的 H5 界面采用 WinUI 3 设计语言和 Fluent System Icons。左侧导航可折叠，自动记住上次状态。窄窗口下，常用操作移回上下工具栏。演出中可从右下角直接调节字号，左侧「现场工具」可打开观众互动和歌单抽奖。

| 操作 | 快捷键 |
| --- | --- |
| 搜索并点歌 | `Ctrl+K` 或 `S` 打开搜索，`↑` `↓` 选择，`Enter` 确认 |
| 按歌手点歌 / 我的歌单 | `P` / `M` |
| 播放或暂停 / 切换全屏 | `空格` / `F` |
| 关闭当前面板 | `Esc` |

## 排练助手

打开 **设置 → 排练助手**。三个开关可独立使用，默认全部关闭，选择只保存在当前设备。

| 开关 | 适用场景 | 开启后 |
| --- | --- | --- |
| 记住播放进度 | 分几次练同一首歌 | 下次打开时回到上次的本地歌曲和时间点，保持暂停。关闭开关会清除记录。 |
| 只显示三行歌词 | 想专注当前一句 | 舞台只保留上一句、当前句和下一句。 |
| 间奏倒计时 | 长间奏后容易错过入唱 | 相邻两句相隔至少 8 秒时，在下一句开始前倒数 5 秒。 |

## 手机遥控与多屏同步

**电脑搭配 Android 客户端**

1. 关闭普通启动窗口，运行 `Start-With-Android.cmd`。两个启动脚本使用同一端口。
2. 在电脑右上角点「手机遥控」。手机选择「扫码连接主机」，也可以手动输入设备码。
3. 连接后可在手机上切歌、播放、暂停或调整进度。连接多块屏幕时，在各自的「屏幕显示」中分别选「舞台展示」或「滚动提词」，各块屏幕可以使用不同字号。

此配对方式通过原站 `juzi-lyrics.pages.dev` 的在线中继发送房间消息，需要联网。应用和本地曲库仍从电脑加载。详见 [Windows 使用说明](deploy/Windows.md)。

**自建站点搭配网页遥控器**

自建服务使用站内中继。用手机浏览器扫描该站点的配对码，确保手机能访问同一站点。这里的房间与 Android 客户端默认连接的原站房间相互独立。房间保存在内存中，重启服务会断开连接。多人活动请使用所有设备均可访问的 HTTPS 站点。

独立部署默认使用网页观众房间，关闭微信小程序桥接。在线音乐、听歌识曲和微信身份服务需另行配置。

## 从源码运行与构建

建议安装 Node.js 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci --prefix deploy
npm start --prefix deploy
```

默认地址为 `http://127.0.0.1:3000/`。可通过环境变量 `HOST` 和 `PORT` 指定监听地址。需要在下载页提供本机生成的独立测试包时，将 `JUZI_PREVIEW_APK` 设为 `1` 后再启动。

- 运行现场模式可执行 `node deploy/server.mjs --festival`。启动后执行 `node qa/festival.cjs`，可验证真实本地房间、二维码、模拟音乐平台、音频解码和挑战赛。
- Windows 通用包使用同一版本的 x86、x64、ARM64 三份官方 Node.js 解压目录，及已验证的官方校验清单。例如 `python3 deploy/package-windows.py runtimes Juzi-Windows-universal.zip --universal 22.24.0 --checksums SHASUMS256.txt`。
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

## 版本与设计参考

当前分支 **2.1.0-festival** 基于 [上游项目](https://github.com/lianjunying0758/juzi-lyrics) 的 `2343701`。界面截图来自浏览器预览。原站、小程序和正式签名独立管理。

<details>
<summary>查看本分支的修复记录</summary>

- **播放与歌单** 修正内嵌歌词读取、LRC 时间偏移、拼音首字母搜索和歌手缺少头像时的显示问题。允许零秒间隔，编辑歌单时保留当前播放队列，切歌时清除旧计时器。
- **导航与触控** 修复快速切换歌单与设置时的面板重叠、返回键被收起动画拦截、横屏控件遮挡和调整窗口时选歌点击丢失。
- **外观与配对** 修复 Material 3 开关颜色、玻璃开关拖动后连点、预览封面延迟同步、冷启动扫码导入和关闭扫码后相机延迟启动。

</details>

- 竖屏布局与播放键的交互参照 [XiangsuPlayerHQ 的经典播放器](https://github.com/r3n011/XiangsuPlayerHQ/blob/7a16418147709b2f0f1cec42bbc692d691653ac0/app/src/main/java/com/theveloper/pixelplay/presentation/components/player/FullPlayerContent.kt#L2910) 和 [AnimatedPlaybackControls](https://github.com/r3n011/XiangsuPlayerHQ/blob/7a16418147709b2f0f1cec42bbc692d691653ac0/app/src/main/java/com/theveloper/pixelplay/presentation/components/player/AnimatedPlaybackControls.kt)。Juzi 保留原有的选歌、播放和同步逻辑。
- 玻璃效果移植自 [AndroidLiquidGlass 的示例控件](https://github.com/Kyant0/AndroidLiquidGlass/tree/28df770f7a7b4e5aec58b3a27e4e242c72739625/app/src/commonMain/kotlin/com/kyant/backdrop/catalog/components)。现有 Java WebView 使用 CSS 背景滤镜、SVG 位移图和弹簧动画实现，色散采用三通道采样。与原生 Compose 着色器的渲染存在差异。许可和改动说明见 [AndroidLiquidGlass.txt](licenses/AndroidLiquidGlass.txt)。
- 图标与取色组件的许可见 [Fluent System Icons](licenses/line-icons.txt)、[Material Symbols](licenses/material-icons.txt) 和 [Material Color Utilities](licenses/material-color-utilities.txt)。

## 原项目说明与历史发布记录

<details>
<summary>展开上游部署、现场校准、互动功能与历史修复说明</summary>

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

</details>
