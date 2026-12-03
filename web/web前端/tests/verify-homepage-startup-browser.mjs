import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../../../wechat/minigame/node_modules/playwright-core/index.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const contentTypes = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname.slice(1)) || "index.html";
    const file = path.resolve(root, name);
    assert.ok(file.startsWith(root));
    res.setHeader("Content-Type", contentTypes[path.extname(file)] || "application/octet-stream");
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
const browser = await chromium.launch({ executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE });
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = new URL(`http://127.0.0.1:${server.address().port}/`);
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ locale: "zh-CN", viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      const external = [], errors = [];
      let releaseVue;
      const vueGate = new Promise(resolve => { releaseVue = resolve; });
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", async route => {
        const request = new URL(route.request().url());
        if (request.origin !== url.origin) {
          external.push(request.href);
          return route.abort();
        }
        if (request.pathname.endsWith("/vue-3.5.44.global.prod.js")) await vueGate;
        return route.continue();
      });

      await page.goto(url.href, { waitUntil: "commit" });
      await page.locator(".boot-status").waitFor({ state: "visible" });
      releaseVue();
      await page.locator(".dock-launcher-board").waitFor({ state: "visible" });
      const readyMs = Math.round(await page.evaluate(() => performance.now()));
      assert.equal(await page.locator(".boot-status").count(), 0);
      const skip = page.getByRole("button", { name: "跳过教学", exact: true });
      if (await skip.isVisible()) await skip.click();
      await page.locator(".dock-launcher-board").click();
      await page.locator(".utility-modal").waitFor({ state: "visible" });
      assert.deepEqual(external, [], "The homepage and board controls must work using only the game origin");

      // Open the reader with the CDN unavailable, then retry with a renderer.
      const openMath = () => page.evaluate(() => {
        document.querySelector("#app")._vnode.component.proxy.handleOpenGuideEntry("rules-math");
      });
      const failure = page.waitForEvent("requestfailed", r => r.url().includes("/mathjax@"));
      await openMath();
      await failure;
      const reader = page.locator(".guide-reader");
      await reader.locator(".guide-block-math").first().waitFor();
      await reader.locator(".guide-close-button").click();
      await reader.waitFor({ state: "detached" });
      await page.route("**/mathjax@3/es5/tex-chtml.js", route => route.fulfill({
        contentType: "application/javascript",
        body: `MathJax.startup.promise = Promise.resolve();
          MathJax.typesetPromise = async ([reader]) => { reader.dataset.typeset = "yes"; };`,
      }));
      await openMath();
      await page.locator('.guide-reader[data-typeset="yes"]').waitFor();
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ width, readyMs, homepageExternalRequests: 0, guideRetry: "pass" }));
    } finally {
      await context.close();
    }
  }
} finally {
  server.close();
  server.closeAllConnections();
  await browser.close();
}
