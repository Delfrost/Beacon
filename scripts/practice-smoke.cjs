// Optional browser smoke test against a local Expo web export; no real accounts.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { setTimeout: pause } = require("node:timers/promises");

async function until(check, description) {
  for (let attempt = 0; attempt < 150; attempt++) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (attempt === 149) throw error;
    }
    await pause(100);
  }
  throw Error("Timed out waiting for " + description);
}

async function main() {
  const root = path.resolve(process.argv[2] || ".validation-pilot/export");
  const work = path.resolve(".validation-pilot");
  await fs.mkdir(work, { recursive: true });
  await fs.access(path.join(root, "index.html"));
  const mediaTypes = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mp4": "video/mp4",
    ".css": "text/css",
    ".ico": "image/x-icon",
  };
  const server = http.createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://localhost");
      const file = path.resolve(
        root,
        "." + decodeURIComponent(pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(root + path.sep)) throw Error("Invalid path");
      response.setHeader(
        "Content-Type",
        mediaTypes[path.extname(file)] || "application/octet-stream",
      );
      response.end(await fs.readFile(file));
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const url = "http://127.0.0.1:" + server.address().port;
  const profile = await fs.mkdtemp(path.join(work, "browser-"));
  const browser = spawn(
    process.env.BEACON_BROWSER ||
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-crashpad-for-testing",
      "--disable-crash-reporter",
      "--no-first-run",
      "--remote-debugging-port=0",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  browser.on("error", (error) => console.error(error.message));
  let ws;
  try {
    const config = await until(
      () => fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8"),
      "browser startup",
    );
    const [port] = config.split("\n");
    const tab = await (
      await fetch("http://127.0.0.1:" + port + "/json/new?about%3Ablank", {
        method: "PUT",
      })
    ).json();
    ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const pending = new Map();
    const errors = [];
    let id = 0;
    ws.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) pending.get(message.id)?.(message);
      if (message.method === "Runtime.exceptionThrown")
        errors.push(message.params.exceptionDetails.text);
    });
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const messageId = ++id;
        pending.set(messageId, (message) => {
          pending.delete(messageId);
          if (message.error) reject(Error(JSON.stringify(message.error)));
          else resolve(message.result);
        });
        ws.send(JSON.stringify({ id: messageId, method, params }));
      });
    }
    async function evaluate(expression, userGesture = false) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression,
        userGesture,
        returnByValue: true,
        awaitPromise: true,
      });
      if (exceptionDetails)
        throw Error(
          exceptionDetails.exception?.description || exceptionDetails.text,
        );
      return result.value;
    }
    const see = (label) =>
      until(
        () =>
          evaluate(
            `document.body.innerText.includes(${JSON.stringify(label)})`,
          ),
        label,
      );
    const click = async (label) => {
      await until(
        () =>
          evaluate(`(() => {
      const b = Array.from(document.querySelectorAll('[role="button"]')).find(x =>
        x.textContent.trim() === ${JSON.stringify(label)} && x.getAttribute('aria-disabled') !== 'true' && !x.disabled && x.tabIndex >= 0);
      if (!b) return false; b.click(); return true;
    })()`),
        label,
      );
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
    };
    try {
      await send("Runtime.enable");
      await send("Page.enable");
      await send("Page.bringToFront");
      await send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await send("Page.navigate", { url });
      await see("Practice mode");
      await click("Start test SOS");
      await see("Active test SOS");
      await click("Show test scenarios");
      await click("Simulate upload failure");
      await see("Test upload service unavailable");
      await click("Capture test location and clip");
      await see("Test clip 2");
      await click("Simulate start push accepted");
      await click("Open simulated family alert");
      await see("provider accepted");
      await see("I've seen this");
      assert.equal(
        await evaluate("document.body.innerText.includes('Test clip 2')"),
        false,
      );
      await click("Show sample clip 1");
      await until(
        () =>
          evaluate("Boolean(document.querySelector('video')?.readyState >= 2)"),
        "sample playback",
      );
      await evaluate(
        "document.querySelector('video').play().then(() => true)",
        true,
      );
      await until(
        () => evaluate("document.querySelector('video').currentTime > 0"),
        "playing clip",
      );
      await click("I've seen this");
      await see("acknowledged this test");
      await click("Owner");
      await click("Restore test upload service");
      await see("Simulate upload failure");
      await click("Sync now");
      await see("Simulated sync complete");
      await click("Simulate storage full");
      await see("Test storage full");
      await click("Capture test location and clip");
      await see("3 location samples");
      assert.equal(
        await evaluate("document.body.innerText.includes('Test clip 3')"),
        false,
      );
      await click("Restore test storage");
      await see("Simulate storage full");
      await click("Advance test clock by 5 minutes");
      await until(
        () => evaluate("/Updated [3-9]\\d{2} seconds ago/.test(document.body.innerText)"),
        "location age to reflect the advanced clock",
      );
      await click("Simulate recording interruption");
      await see("Interrupted test SOS");
      await click("Resume test capture");
      await see("Active test SOS");
      await click("Revoke family access");
      await see("Family contact access is revoked.");
      await click("Family contact");
      await see("This account has no incident access.");
      await click("Unrelated account");
      await see("This account has no incident access.");
      await click("Owner");
      await click("Invite family contact");
      await see("Family invitation is pending.");
      await click("Family contact");
      await click("Accept invitation");
      await see("Test clip 2");
      await click("View incident export");
      await see('"practice": true');
      await click("Owner");
      await click("Simulate going offline");
      await see("Simulate reconnection");
      await click("End test SOS");
      await see("Test SOS ended · Changes queued");
      await send("Page.reload");
      await see("Test SOS ended · Changes queued");
      await click("Simulate reconnection");
      await see("Simulate going offline");
      await click("Sync now");
      await see("Test SOS ended · Simulated sync complete");
      await click("Keep test incident");
      await see("Remove keep");
      assert.equal(
        await evaluate(`(() => {
          const expiry = Array.from(document.querySelectorAll('[role="button"]')).find(x => x.textContent.trim() === 'Simulate 30-day expiry');
          return expiry.getAttribute('aria-disabled') === 'true' || Boolean(expiry.disabled) || expiry.tabIndex < 0;
        })()`),
        true,
      );
      await click("Remove keep");
      await see("Keep test incident");
      await click("Simulate 30-day expiry");
      await see("Start a test SOS to create a practice incident.");
      assert.equal(
        await evaluate(
          "document.documentElement.scrollWidth <= window.innerWidth",
        ),
        true,
      );
      assert.ok(
        (
          await evaluate(
            "performance.getEntriesByType('resource').map(x => x.name)",
          )
        ).every((entry) => entry.startsWith(url)),
      );
      assert.deepEqual(errors, []);
      console.log(
        "Browser practice flow passed: capture, playback, failed uploads, storage, interruption, access, alert acknowledgement, export, offline replay and expiry.",
      );
    } catch (error) {
      console.error(await evaluate("document.body.innerText"), errors);
      throw error;
    }
  } finally {
    ws?.close();
    browser.kill();
    server.closeAllConnections();
    server.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
