# Rally Rush

一款在浏览器里玩的 3D 海滨网球游戏。可以单人挑战电脑，也可以发链接邀请好友双人对战。支持键鼠、纯键盘和触屏，无需注册。

![Rally Rush 硬地日场，近端红衣球员准备发球](docs/gameplay.png)

## 本地运行

推荐 Node.js 22.12 或更高版本，浏览器需支持 WebGL 2，建议开启硬件加速。

```sh
git clone https://github.com/niumadev/rally-rush.git
cd rally-rush
npm ci
npm run dev
```

打开 <http://127.0.0.1:5174/>。默认进行一场 7 分快赛，6 比 6 时下一分决胜。

## 先打一分

- **桌面**　按空格发球，按住可辅助接球。用 WASD 移动，E 冲刺。鼠标指向对场，按住左键蓄力，脚下圆环变绿后松开。右键切削，Shift 加左键挑高。
- **触屏**　左手拖摇杆移动，右手点击发球或按住挥拍。按住蓄力键时左右拖动瞄准，上滑挑高，下滑切削。
- **比赛设置**　点比分牌上的赛制按钮，切换球场、昼夜、难度和赛制。暂停时可以单独调整本机画质。
- **好友对战**　在双方都能访问的网址上建房，复制邀请链接并保持页面打开。联机需要支持 WebSocket 的服务端。

## 开发与部署

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行比赛逻辑、渲染策略和网络统计单元测试 |
| `npm run build` | 构建前端到 `dist/` |
| `npm start` | 提供构建后的游戏和好友房服务，默认监听 `127.0.0.1:4174` |
| `npm run test:browser` | 用 Playwright Chromium 验证完整比赛和触屏操作 |

[玩法与赛制](docs/gameplay.md) · [好友房、Cloudflare Tunnel 和只读监控](docs/network.md) · [测试与字体维护](docs/development.md)

## 项目结构

| 路径 | 内容 |
| --- | --- |
| [src/](src/) | Three.js 球场与角色、输入、音效、比赛模拟、AI 和联机客户端 |
| [server/](server/) | Node.js 静态服务、WebSocket 好友房、WebRTC 信令及匿名统计 |
| [monitor/](monitor/) | 可选的独立只读监控服务及面板 |
| [public/](public/) | 构建时原样复制的静态资源 |
| [tests/](tests/) | Node.js 单元测试、房间集成测试和浏览器测试 |
| [tools/](tools/) | 维护中文备用字体的脚本 |
