# 桔子好声音歌词播放器

当前网站版本：2026.12.12.3。主入口：https://juzi-lyrics.pages.dev/ 。旧客户端兼容入口：https://juzi-lyrics-studio.pages.dev/ 。两个入口均属于桔子好声音。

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
