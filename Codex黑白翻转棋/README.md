# 黑白翻转棋

适用于 Android 8.0 及以上系统的离线黑白翻转棋，使用已更新的 Android System WebView。打开应用即可开局，使用「新对局」切换人机对战或同屏双人。人机模式可选简单、困难或极难，也可选择棋色。

采用 [GNOME Reversi 经典规则](https://help.gnome.org/iagno/rules.html)。黑棋先行，落子时翻转所有被夹住的对方棋子。无合法落点自动跳过，双方都无法落子时棋子多的一方获胜。

- 黑方回合用黑点提示合法落点，白方回合用白点提示，金色圆环标出上一手。玩家和电脑的新棋子都有入场动画，落子及翻子动画播放完毕后进入下一手。
- 同屏双人每次悔棋撤销一步。人机模式回到玩家上一次落子前，包括电脑在此后下过的所有棋。
- 退出再打开会继续上次对局，包含原来的悔棋记录。
- 开局和终局有离线普通话播报。终局一方棋子为零时会加报「大胜全胜」。棋子落盘时播放 Ubuntu 原版音效，背景循环播放 Satie 的钢琴曲。点击右上角音符可关闭背景音乐或音效与播报。
- 无棋可下时会突出显示跳过的一方，并播报由谁继续。人机和双人对战都会等提示和播报结束后再开放落子。

音频来源和授权见《[音频授权说明](app/src/main/assets/licenses/audio-notices.txt)》。中文播报使用本机 Qwen3-TTS 生成。

## 构建

在项目目录运行 `./build.ps1`。构建复用仓库已有的 JDK 和 Android SDK 发现脚本，需要 Python 3、JDK 17 或以上、Android SDK Platform 35 和 Build Tools 35.0.0。运行 `./build.ps1 --deliver` 可将已校验的安装包放入 `交付文件`。后续升级需沿用本地 `signing/local-app.jks`。

## 验证

- `node tests/engine.test.cjs` 对照独立规则实现检查整局落子、跳过、终局、逐步悔棋及 AI 残局选择。
- 构建后运行 `python -B tests/ui_test.py`，通过 Playwright 和 Microsoft Edge 验证签名 APK 内的界面资源，并将横竖屏预览保存到 `build`。
