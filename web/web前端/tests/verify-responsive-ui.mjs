import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Run against a local static server. Playwright and its browser are supplied by
// the caller so the game does not gain a production dependency on either.
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};
const require = createRequire(import.meta.url);
const { chromium } = require(option("--playwright-module", "playwright"));
const executablePath = option("--browser-executable", undefined);
const baseUrl = option("--base-url", "http://127.0.0.1:8767");
const vueRuntime = option("--vue-runtime", undefined);
const screenshotDirectory = option("--screenshots", undefined);
if (screenshotDirectory) await mkdir(screenshotDirectory, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
const results = [];

try {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 844, height: 390 },
  ]) {
    console.error(`Checking touch UI at ${viewport.width}x${viewport.height}`);
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: "zh-CN" });
    if (vueRuntime) await context.route("**/vue@3/dist/vue.global.prod.js", route => route.fulfill({ path: vueRuntime, contentType: "application/javascript" }));
    await context.addInitScript(() => localStorage.setItem("triaxis-language", "zh"));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 60_000 });
    await page.locator(".dock-launcher-board").waitFor({ state: "visible" });
    const skipTutorial = page.getByRole("button", { name: "跳过教学", exact: true });
    if (await skipTutorial.isVisible()) await skipTutorial.tap();
    await page.locator(".dock-launcher-board").tap();
    await page.locator(".utility-modal").waitFor({ state: "visible" });

    await page.locator(".board-section-scroll").evaluate(e => { e.scrollTop = 0; });
    const geometry = await page.evaluate(() => {
      const measure = selector => {
        const element = document.querySelector(selector);
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      };
      return {
        viewport: { width: innerWidth, height: innerHeight },
        overflow: document.documentElement.scrollWidth - innerWidth,
        modal: measure(".utility-modal"),
        header: measure(".utility-header"),
        close: measure(".utility-close"),
        scroll: measure(".board-section-scroll"),
      };
    });
    assert.ok(geometry.overflow <= 1, `No page overflow at ${viewport.width}`);
    assert.ok(geometry.modal.x >= 0 && geometry.modal.y >= 0);
    assert.ok(geometry.modal.x + geometry.modal.width <= geometry.viewport.width + 1);
    assert.ok(geometry.modal.y + geometry.modal.height <= geometry.viewport.height + 1);
    assert.ok(geometry.close.y < geometry.header.y + 2, "Close remains beside the title");
    assert.ok(geometry.close.width >= 44 && geometry.close.height >= 44);
    assert.ok(geometry.scroll.height >= Math.min(150, viewport.height * 0.35));

    // Browser-generated touch events exercise native scroll ownership, rather
    // than assigning scrollTop or dispatching a synthetic DOM touch event.
    const cdp = await context.newCDPSession(page);
    const x = geometry.scroll.x + geometry.scroll.width * 0.7;
    const fromY = geometry.scroll.y + geometry.scroll.height * 0.8;
    const toY = geometry.scroll.y + geometry.scroll.height * 0.2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: fromY }] });
    for (let step = 1; step <= 12; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: fromY + (toY - fromY) * step / 12 }],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(250);
    const scrollAfterSwipe = await page.locator(".board-section-scroll").evaluate(element => element.scrollTop);
    assert.ok(scrollAfterSwipe > 30, "Vertical touch swipe scrolls settings");

    const count = page.locator("#player-count");
    await count.selectOption("6");
    assert.equal(await count.inputValue(), "6");
    const countTarget = await count.boundingBox();
    assert.ok(countTarget.width >= 44 && countTarget.height >= 44);
    assert.equal(await page.locator(".local-player-card").count(), 6);
    assert.ok(await page.locator(".board-section-scroll").evaluate(element => element.scrollWidth <= element.clientWidth + 1), "Settings fit the available width");
    if (screenshotDirectory) {
      await count.evaluate(button => {
        const group = button.closest("#player-count");
        const scroller = button.closest(".board-section-scroll");
        scroller.scrollTop += group.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
      });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(screenshotDirectory, `settings-${viewport.width}x${viewport.height}.png`) });
    }

    const size = page.locator("#grid-size");
    await size.selectOption("15");
    assert.equal(await size.inputValue(), "15");
    const start = page.locator(".starting-point-start");
    await start.tap();
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".utility-overlay").count(), 0, "Start closes settings");
    const board = await page.locator("canvas").first().boundingBox();
    assert.ok(board && board.width > 100 && board.height > 100, "Playable board remains visible");
    if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, `board-${viewport.width}x${viewport.height}.png`) });
    assert.deepEqual(errors, [], "No browser runtime errors");
    results.push({ viewport, geometry, scrollAfterSwipe, countTarget,
      board, status: "PASS" });
    await context.close();
  }
} finally {
  await browser.close();
}

const output = { status: "PASS", results };
const outputPath = option("--output", undefined);
if (outputPath) await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify(output, null, 2));
