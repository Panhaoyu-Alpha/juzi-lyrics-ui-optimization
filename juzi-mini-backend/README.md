# 桔子观众房间后台

独立 Cloudflare Worker + Durable Object，连接微信观众与现有主持人页面。播放器和 Remote 协议不变。

## 运行和部署

`npm test` 运行 26 项测试；`npx wrangler deploy` 部署 Worker。
`juzi-mini-edge` 为 Pages 入口，通过 Service Binding 调用 Worker。
Worker 的 `GATEWAY_SECRET` 与云函数的 `JUZI_GATEWAY_SECRET` 必须相同。
密钥只存于服务器环境变量及本机私有配置，不得放进仓库或客户端。

## 接口

- `GET /health`：健康状态，不含用户身份或密钥。
- `POST /mini/sync`：微信云函数服务签名请求。
- `POST /host/:room/initialize`：使用随机房间 ID 和 Bearer capability 建立主持人会话。
- `GET /host/:room/poll?after=N`：拉取观众事件。
- `POST /host/:room/publish`：发送公开状态或定向报名结果。

小程序使用 wx.cloud.callFunction，不直接调用这里的 HTTP 接口。
云函数使用可信 APPID/OPENID 派生参与 ID，发送精确 JSON `{appid,subject,ts,room,packet:{requestId,actions,after}}`。
`X-Juzi-Signature` 是该原文的 HMAC-SHA256 十六进制签名。时间误差最多 60 秒。
观众仅能 join、ready、song-vote、vote-state-request、shake-batch，不能发主持人控制命令。
主持人对旧 MQTT 通道冒用微信参与 ID 的消息进行拦截。

## 限制

主持人页面须持续打开；离线 12 秒后拒绝新增操作。
房间码目前用于小程序内扫描，正式扫码启动需要平台版本及小程序码配置。
真实微信身份和手机传感器尚未验收，模拟测试不代替真机验证。
2026-12-10 已完成本机150/220名虚拟参与者整场40秒测试，以及隔离Cloudflare后端220名虚拟参与者测试，均全部计分、零请求错误。云端测试直接使用受信任网关签名，不代表220个微信账号、云函数、真实手机传感器及现场网络的全链路验收；长期数据清理及无限轮次负载仍未验证。详见 ../output/capacity220-20261210/部署与220人容量验收报告.txt。
只涉及免费参与的现场活动，不包含支付、付费下注或资金结算。

## 220人容量改进

小程序 RoomClient 最短750ms发起一次同步，未发出的同轮摇动合并为最新累计序号；失败请求仍按原请求包重试。
服务端将累计计数及最近一次转发事件保存到每参与者的counter日志，持久化成功后才返回ACK；1秒定期完整快照，阶段/轮次/结果变化立即完整存档。
冷恢复合并同轮日志，旧轮日志不会进入新轮；完整快照保持旧版格式，便于结束活动后回滚。
测试脚本、原始延迟分位数、故障注入及录屏联动结果在 ../qa/capacity220/。不要把本机压力脚本的测试密钥配置到正式环境。
