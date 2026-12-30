import assert from "node:assert/strict";
import test from "node:test";
import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildRoot,
  delay,
  launchChrome,
  startServer,
  writeArtifact,
} from "./helpers.mjs";

function clipboardLines(text) {
  return text.split(/\r?\n/);
}

test("Copy for AI preserves whitespace and escaped JSON across LF and CRLF", () => {
  const lines = ["Scenario  ", "", '{"message":"a\\r\\nb"}', ""];
  for (const separator of ["\n", "\r\n"]) {
    assert.deepEqual(clipboardLines(lines.join(separator)), lines);
  }
});

test(
  "Copy for AI writes the real clipboard in an unpacked extension context",
  { timeout: 120_000 },
  async (t) => {
    const browser = await launchChrome({ extensions: true });
    t.after(() => browser.close());
    const root = path.join(browser.directory, "extension");
    await cp(buildRoot, root, { recursive: true });
    const index = path.join(root, "index.html");
    await writeFile(
      index,
      (await readFile(index, "utf8")).replace(
        "<head>",
        '<head><script src="ai-test-preload.js"></script>',
      ),
    );
    await writeFile(path.join(root, "ai-test-preload.js"), "");
    const { id: extensionId } = await browser.rpc("Extensions.loadUnpacked", {
      path: root,
    });
    let workerTarget;
    for (let attempt = 0; attempt < 100; attempt++) {
      workerTarget = (await browser.rpc("Target.getTargets")).targetInfos.find(
        (target) =>
          target.type === "service_worker" &&
          target.url.startsWith("chrome-extension://" + extensionId),
      );
      if (workerTarget) break;
      await delay(100);
    }
    assert.ok(workerTarget);
    const worker = await browser.attach(workerTarget.targetId);
    await browser.evaluate(
      worker,
      `(() => {
    globalThis.aiSourceReady = false;
    chrome.runtime.onMessage.addListener((message, sender) => { if (message.type === 'NGRX_CONTENT_READY') globalThis.aiTabId = sender.tab.id; });
    const connect = chrome.tabs.connect.bind(chrome.tabs);
    chrome.tabs.connect = (...args) => { const port = connect(...args);
      port.onMessage.addListener(message => { if (message.type === 'SOURCE_STATUS') globalThis.aiSourceReady = true; }); return port; };
  })()`,
    );
    const server = await startServer({
      html: `<!doctype html><title>AI export fixture</title><script>
    window.emit = () => postMessage({ source: 'ngrx-inspector', payload: {
      id: 1, type: '[Demo Page] Refresh', timestamp: 10, payload: { projectId: 7 }, state: { isLoading: true }
    } }, '*');</script>`,
    });
    t.after(() => server.close());
    const fixture = await browser.newPage();
    await browser.rpc("Page.navigate", { url: server.url }, fixture.sessionId);
    await browser.waitFor(worker, "Number.isInteger(globalThis.aiTabId)");
    const tabId = await browser.evaluate(worker, "aiTabId");
    // Only the inspected-tab facade is supplied; runtime and clipboard remain native.
    await writeFile(
      path.join(root, "ai-test-preload.js"),
      `Object.defineProperty(chrome, 'devtools', { value: {
    inspectedWindow: { tabId: ${tabId} }, network: { onNavigated: { addListener() {}, removeListener() {} } }
  } });`,
    );
    const panel = await browser.newPage();
    const rpc = (method, params = {}) =>
      browser.rpc(method, params, panel.sessionId);
    const evaluate = (expression) =>
      browser.evaluate(panel.sessionId, expression);
    const waitFor = (expression) =>
      browser.waitFor(panel.sessionId, expression);
    await rpc("Page.navigate", {
      url: `chrome-extension://${extensionId}/index.html`,
    });
    await browser.waitFor(worker, "aiSourceReady");
    await browser.evaluate(fixture.sessionId, "emit()");
    await waitFor(
      'document.querySelector("[data-qa=ai-export-open-button]")?.disabled === false',
    );
    await evaluate(
      'document.querySelector("[data-qa=ai-export-open-button]").click()',
    );
    await waitFor('document.querySelector("dialog.ai-export").open');
    const preview = await evaluate(
      'document.querySelector("#ai-export-preview").value',
    );
    await evaluate(
      'document.querySelector("[data-qa=ai-export-copy-button]").scrollIntoView({ block: "center" })',
    );
    await waitFor(`(() => { const rect = document.querySelector('[data-qa=ai-export-copy-button]').getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight; })()`);
    const point =
      await evaluate(`(() => { const rect = document.querySelector('[data-qa=ai-export-copy-button]').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; })()`);
    await rpc("Page.bringToFront");
    await rpc("Input.dispatchMouseEvent", {
      type: "mousePressed",
      ...point,
      button: "left",
      clickCount: 1,
    });
    await rpc("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      ...point,
      button: "left",
      clickCount: 1,
    });
    await waitFor(
      'document.querySelector("[data-qa=ai-export-status]").textContent.includes("Copied.")',
    );
    // Read permission is granted only after the production write has succeeded.
    await browser.rpc("Browser.grantPermissions", {
      origin: `chrome-extension://${extensionId}`,
      permissions: ["clipboardReadWrite"],
    });
    const clipboard = await evaluate("navigator.clipboard.readText()");
    assert.deepEqual(clipboardLines(clipboard), clipboardLines(preview));
    const manifest = JSON.parse(
      await readFile(path.join(root, "manifest.json"), "utf8"),
    );
    assert.deepEqual(manifest.permissions, ["storage"]);
    await writeArtifact("ai-export-example.txt", preview);
    await writeArtifact(
      "ai-export-verification.json",
      JSON.stringify(
        {
          browser: browser.version,
          nativeClipboardVerified: true,
          manifestPermissions: manifest.permissions,
          inspectedTabFacade: "test-provided",
        },
        null,
        2,
      ) + "\n",
    );
    await browser.screenshot(
      panel.sessionId,
      "ai-export-extension-clipboard.png",
    );
    assert.equal(browser.errors.length, 0);
  },
);
