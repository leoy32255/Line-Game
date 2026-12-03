# Web 首页冷启动核验 · 2026-12-03

在全新 Edge 配置中访问 `https://lifelinegame.cn/`。分别挂起 jsDelivr 上的 MathJax、Vue 请求，两次在 5 秒后都观测到 `#app.childElementCount === 0`。同机一次正常访问在约 3.6 秒时观测到首个可用按钮。该采样只用于定位依赖。

本次修复使用项目移动端锁文件固定的 Vue 3.5.44。官方 npm 压缩包通过锁文件的 SHA-512 校验，随站点提供的生产浏览器脚本 SHA-256 为 `e0a2a0866a8de8887542e24f3c218aad3d907b88f30966068792ba992296dc9f`。

## 浏览器结果

- 本地 Web 入口，在 1280 和 390 像素宽度分别使用全新 Edge 配置。暂停同源 Vue 请求时可见加载提示。释放请求后可打开棋盘设置，两次首屏外域请求数均为 0。
- 阻断公式 CDN 可打开和关闭数学指南。恢复请求后重新打开指南，通过测试用排版器验证重试行为。
- 单独在测试浏览器内替换官网的六个候选文件，其余请求访问实际线上资源。通过界面打开指南并切换到数学视角，真实 MathJax 排版 30 个公式，页面脚本异常数为 0。该结果为发布前预览。

可在仓库根目录复测。PowerShell 下设置 `LIFELINE_TEST_BROWSER_EXECUTABLE` 为已安装的 Chromium 浏览器路径，也可使用 Playwright 配套浏览器。

```powershell
node web/web前端/tests/verify-homepage-startup-browser.mjs
node web/web前端/tests/verify-topology-entry-contract-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-guide-content.mjs
```

上述三项通过。另行检查的 `verify-topology-assets-round2.mjs` 在修复前的提交 `c865e91` 和修复后均首先报告 `AIWorker.js` 引用的 `AIStateProtocol.js` 仍使用旧版本号。

## 生产候选

线上 `OnlineApp.js` 含有与本地分支不同的代码。候选以线上四个文件为基线，仅应用此次首页、指南加载和样式差异，并附 Vue 及其许可证。包内 `overlay-manifest.json` 记录四项基线和六项候选文件的 SHA-256，以便切换前核对。

本地包 `working/tmp/homepage-startup/web-home-startup-20261203-r1.zip` 的 SHA-256 为 `6d4f4f4122e05d942ea6fdc6b9ccd6b5bbbd221dc99cd22f7bfb650a0301ab30`。生成后已从包内逐项校验文件摘要。
