const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

function fixture() {
  let sessionId = "incident";
  let running = false;
  let starts = 0;
  let resolvePermission;
  const permission = new Promise((resolve) => {
    resolvePermission = resolve;
  });
  const modules = {
    "expo-task-manager": { defineTask() {} },
    "expo-location": {
      getForegroundPermissionsAsync: () => permission,
      getBackgroundPermissionsAsync: async () => ({ granted: true }),
      hasStartedLocationUpdatesAsync: async () => running,
      startLocationUpdatesAsync: async () => {
        starts++;
        running = true;
      },
      stopLocationUpdatesAsync: async () => {
        running = false;
      },
      Accuracy: { High: 1 },
    },
    "../lib/supabase": { supabase: {} },
    "./session": { collectingSession: () => sessionId },
  };
  const api = {};
  runInNewContext(
    ts.transpileModule(readFileSync("src/services/background.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: api, require: (name) => modules[name] },
  );
  return {
    api,
    get starts() {
      return starts;
    },
    get running() {
      return running;
    },
    end: () => {
      sessionId = null;
    },
    grant: () => resolvePermission({ granted: true }),
  };
}

test("ending during permission lookup prevents a late background service start", async () => {
  const f = fixture();
  const start = f.api.startBackground("owner", "incident");
  f.end();
  await f.api.stopBackground();
  f.grant();
  await start;
  assert.equal(f.starts, 0);
  assert.equal(f.running, false);
});

test("repeated activation starts one native location task and ending stops it", async () => {
  const f = fixture();
  f.grant();
  await Promise.all([
    f.api.startBackground("owner", "incident"),
    f.api.startBackground("owner", "incident"),
  ]);
  assert.equal(f.starts, 1);
  f.end();
  await f.api.stopBackground();
  assert.equal(f.running, false);
});
