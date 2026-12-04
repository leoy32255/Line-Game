const APP_ASSET_VERSION = "20261203-board-workspace-r2";

// main.js 只做两件事：
// 1. 确保浏览器拿到 Vue 运行时
// 2. 加载真正的应用入口 OnlineApp.js

function resolvePreferredLanguage() {
  const stored = globalThis.localStorage?.getItem("triaxis-language");
  if (stored === "en" || stored === "zh") {
    return stored;
  }

  return globalThis.navigator?.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function showBootError(message) {
  const mountPoint = document.querySelector("#app");
  if (!mountPoint) {
    return;
  }

  const language = resolvePreferredLanguage();
  const normalizedMessage = String(message ?? "");
  const mentionsVue = /vue/i.test(normalizedMessage);
  const copy = language === "zh"
    ? {
      eyebrow: "LIFELINE",
      title: "页面启动失败",
      body: mentionsVue
        ? "前端运行时没有成功加载，通常是浏览器没有拿到 Vue 运行库。"
        : "前端入口模块没有成功加载，通常是静态资源没有更新、路径失效，或服务器没有返回最新文件。",
    }
    : {
      eyebrow: "LIFELINE",
      title: "Page Failed To Start",
      body: mentionsVue
        ? "The frontend runtime did not load successfully. Usually the browser failed to fetch the Vue runtime."
        : "The frontend entry module did not load successfully. Usually the static asset path is stale, the file was not deployed, or the server did not return the latest file.",
    };

  mountPoint.replaceChildren();
  const section = document.createElement("section");
  section.className = "boot-error";
  for (const [tag, value] of [["p", copy.eyebrow], ["h1", copy.title], ["p", copy.body], ["p", normalizedMessage]]) {
    const element = document.createElement(tag);
    element.textContent = value;
    section.appendChild(element);
  }
  mountPoint.appendChild(section);
}

async function ensureVueRuntime() {
  if (!globalThis.Vue?.createApp) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("./assets/vendor/vue-3.5.44.global.prod.js", import.meta.url).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Failed to load the local Vue runtime."));
      document.head.appendChild(script);
    });
  }
  if (!globalThis.Vue?.createApp) throw new Error("Vue runtime unavailable.");
  return globalThis.Vue;
}

function importAppModule() {
  return import("./OnlineApp.js?v=20261203-board-workspace-r2");
}

async function installTopologyRuntime() {
  // Custom boards are constructed synchronously by GameController and
  // Renderer obtains atlas projection through the matching BoardView registry.
  // Keep both bootstrap-only imports outside legacy data-URL rule modules.
  await Promise.all([
    import(new URL(`./TopologyGameEngine.js?v=20261114-geometric-space-r1`, import.meta.url).href),
    import(new URL(`./BoardView.js?v=20261114-geometric-space-r1`, import.meta.url).href),
  ]);
}

async function bootstrap() {
  try {
    const Vue = await ensureVueRuntime();
    await installTopologyRuntime();
    const { default: App } = await importAppModule();
    Vue.createApp(App).mount("#app");
  } catch (error) {
    console.error("TriAxis bootstrap failed:", error);
    const fallbackMessage = resolvePreferredLanguage() === "zh"
      ? "未知启动错误。"
      : "Unknown bootstrap error.";
    showBootError(error?.message ?? fallbackMessage);
  }
}

void bootstrap();
