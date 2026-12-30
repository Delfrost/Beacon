const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");
const recording = {};
runInNewContext(
  ts.transpileModule(readFileSync("src/services/recording.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { exports: recording },
);

test(
  "recording loops never overlap, including after a recorder failure",
  { timeout: 1000 },
  async () => {
    let announceStart;
    let release;
    const started = new Promise((resolve) => {
      announceStart = resolve;
    });
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let active = 0;
    const first = recording.serializeRecording(async () => {
      active++;
      announceStart();
      await gate;
      active--;
      throw Error("simulated interruption");
    });
    const second = recording.serializeRecording(async () => {
      assert.equal(active, 0);
      active++;
      active--;
    });
    await started;
    assert.equal(active, 1);
    release();
    await assert.rejects(first);
    await second;
    assert.equal(active, 0);
  },
);
