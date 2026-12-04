import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "../../../wechat/minigame/node_modules/playwright-core/index.mjs";

// Run against the current checkout's local server. Only screenshots are optional.
const base = new URL(process.env.LIFELINE_TEST_URL || "http://127.0.0.1:8767");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Use a local test server");
const shots = process.env.LIFELINE_REVIEW_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE });
try {
  for (const viewport of [{ width: 1366, height: 850 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    const context = await browser.newContext({ locale: "zh-CN", viewport });
    try {
      const page = await context.newPage(); page.setDefaultTimeout(6500);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
      await page.goto(base.href);
      const launcher = page.getByRole("button", { name: "棋盘设置与棋谱" });
      await launcher.waitFor();
      const skip = page.getByRole("button", { name: "跳过教学", exact: true });
      if (await skip.isVisible()) await skip.click();
      await launcher.click();
      const modal = page.getByRole("dialog", { name: "棋盘设置与棋谱" });
      const preview = modal.locator("#draft-board-preview");
      const start = modal.locator(".setup-start");
      const scroll = modal.locator(".board-section-scroll");
      const pinned = async () => {
        for (const element of [preview, start]) {
          const box = await element.boundingBox();
          assert.ok(box && box.height > 32 && box.width > 75 && box.y >= 0 && box.y + box.height <= viewport.height + 1 && box.x >= 0 && box.x + box.width <= viewport.width + 1, JSON.stringify(box));
        }
        assert.ok(await modal.locator(".board-section-scroll").evaluate(e => e.scrollWidth <= e.clientWidth + 2));
      };
      await preview.locator("svg").waitFor(); await pinned();
      await modal.locator('[data-board-shape="hexagon"]').click();
      await modal.locator("#grid-size").selectOption("7");
      await modal.locator("#player-count").selectOption("3");
      assert.equal(await preview.locator("[data-start-point]").count(), 127, "Side-7 hexagon has 127 playable points");
      const photograph = async suffix => {
        if (shots && [1366, 390].includes(viewport.width)) {
          await page.screenshot({ path: join(shots, `Line-Game-Web-R2-${viewport.width}-${suffix}.png`), animations: "disabled" });
        }
      };
      await scroll.evaluate(e => { e.scrollTop = 0; });
      await photograph("setup");
      const previewBox = await preview.boundingBox(), startBox = await start.boundingBox();
      await scroll.locator(".replay-panel").scrollIntoViewIfNeeded();
      assert.ok(await scroll.evaluate(e => e.scrollTop > e.clientHeight / 2));
      assert.deepEqual(await start.boundingBox(), startBox);
      assert.deepEqual(await preview.boundingBox(), previewBox);
      await pinned();
      await photograph("replays");
      await page.evaluate(() => { window.savedWorkspaceRandom = Math.random; Math.random = () => 0; });
      await modal.locator('[data-start-mode="random"]').click();
      await page.evaluate(() => { Math.random = window.savedWorkspaceRandom; });
      const rootPositions = () => preview.locator("[data-start-point]:has(text)").evaluateAll(nodes => nodes.map(node => node.dataset.startPoint).sort());
      const expectedStarts = await rootPositions();
      assert.equal(expectedStarts.length, 3);
      await scroll.locator(".turn-order-setup").scrollIntoViewIfNeeded(); await pinned();
      await scroll.locator("#undo-enabled").check(); await pinned();
      await scroll.locator(".replay-panel").scrollIntoViewIfNeeded(); await pinned();
      assert.equal(await modal.locator('[data-board-shape="hexagon"]').getAttribute("aria-checked"), "true");
      await start.click(); await modal.waitFor({ state: "hidden" });
      const actual = await page.evaluate(() => {
        const vm = document.querySelector("#app")._vnode.component.proxy;
        return [vm.gameState.boardShape, vm.controller.engine.gridSize, vm.gameState.playerCount, vm.undoEnabled, vm.localMatchStarted];
      });
      assert.deepEqual(actual, ["hexagon", 7, 3, true, true], "Start must install the displayed draft, not the background match");
      const actualRoots = () => page.evaluate(() => Object.values(document.querySelector("#app")._vnode.component.proxy.controller.engine.getSnapshot().initialPositions).map(point => point.join(",")).sort());
      assert.deepEqual(await actualRoots(), expectedStarts);
      await launcher.click(); await start.click(); await modal.waitFor({ state: "hidden" });
      assert.deepEqual(await actualRoots(), expectedStarts, "Starting the same random draft from the preview must not reroll its roots");
      await page.evaluate(() => { Math.random = () => .999; });
      await page.getByRole("button", { name: "重置棋盘", exact: true }).click();
      await page.evaluate(() => { Math.random = window.savedWorkspaceRandom; });
      assert.notDeepEqual(await actualRoots(), expectedStarts, "Direct reset must still draw a fresh random opening");
      await launcher.click();
      await modal.locator('[data-board-shape="custom"]').click();
      await modal.getByRole("button", { name: "圆柱", exact: true }).click();
      await preview.locator(".topology-start-map line").first().waitFor();
      await pinned(); await start.click(); await modal.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.querySelector("#app")._vnode.component.proxy.gameState.isTopologyBoard), true);
      // Exercise the room setup entry without creating an account or contacting any live room.
      await page.evaluate(() => document.querySelector("#app")._vnode.component.proxy.openRoomSetup());
      await modal.getByRole("button", { name: "创建房间", exact: true }).waitFor();
      assert.equal(await start.count(), 0, "Room editing must not invoke the solo start");
      await modal.locator(".utility-close").click();
      await launcher.click(); await start.waitFor();
      assert.equal(await modal.getByRole("button", { name: "创建房间", exact: true }).count(), 0);
      assert.deepEqual(errors, []);
      console.log(viewport.width + "×" + viewport.height + ": pinned preview, continuous scroll, replay, standard and topology launch OK");
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
