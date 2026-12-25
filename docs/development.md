# 开发与验证

## 自动化测试

在项目根目录执行 `npm ci` 安装依赖。浏览器测试需要先执行 `npx playwright install chromium`。

- `npm test` 运行比赛逻辑、画质调节、网络采样和监控统计测试。
- `npm run test:connection` 用 Chromium 模拟慢连接，验证 3、8、15 秒提示、主动重试、取消、等待好友、邀请保留和配对后的同步超时。
- `npm run test:quality` 在 Chromium 中验证桌面和手机画质、暂停续局、设置保存、错误提示与重试。默认使用临时本地服务，可用 `GAME_URL` 指定隔离测试环境。
- `npm run test:browser` 会启动临时本地服务，在 Chromium 里通过键盘打一场，并模拟触屏发球与重开。
- `npm run test:controls` 在 Chromium 中检查操作模式切换、悬停瞄准、完美发球、切削放短、取消蓄力、提前蓄力后按提示打出完美挑高、发球过载和触屏滑动。
- `npm run test:formats` 验证桌面和触屏的赛制、难度、冲刺与保存设置，并在桌面验证真实双误计分。
- `npm run test:courts` 检查桌面端全部六种场景、触屏切换、取消、刷新后保留设置与发球。
- `npm run test:network` 在 Chromium 中实测 WebRTC 直连、双向各注入 80 毫秒延迟的挥拍回溯、直连再战、回合中关闭通道转发、转发后再战和禁用 WebRTC 的服务器模式。另测抢七加分阶段的客场冲刺、二发前切换转发、双误判分、标准局赛点和再战。
- 启动开发服务后，`npm run test:online` 用两个 Chromium 会话测试好友房。用 `TEST_COURT=1 npm run test:online` 验证草地夜场邀请、双端直连、对打计分及退房后恢复单机场地。`npm run test:rooms` 验证房间上限、换发、打满 13 分与再战。可通过 `GAME_URL` 指定隔离测试服务。
- 构建后执行 `npm run test:monitor`，用独立临时端口和房间验证监控鉴权、数据展示及监控离线时的游戏连接。

联机支持两人好友邀请。软件渲染模式会缓存静态场景并随球员平移视野，低性能设备切换球场时可能需要等几秒，帧率和比赛速度也可能下降。

## 字体维护

中文优先使用系统字体。仓库已包含 [Rally Han 备用字体](../src/rally-han.woff2) 和 [SIL OFL 1.1 许可](../src/rally-han.LICENSE)。该字体来自 Noto Sans SC 的界面用字子集。数字使用 npm 依赖 Barlow Condensed。日常运行和构建只需要 Node.js。

修改中文文案后，可使用 Python 3 在仓库根目录检查备用字体的字形覆盖。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install 'fonttools[woff]==4.69.1'
.venv/bin/python tools/build_font.py --check
```

若报告缺字，单独安装源字体并重新生成子集。源字体只放在本地临时目录，提交更新后的 `src/rally-han.woff2` 即可。

```sh
npm install --prefix .artifacts/fonts --no-save @fontsource-variable/noto-sans-sc@5.3.2
.venv/bin/python tools/build_font.py
```
