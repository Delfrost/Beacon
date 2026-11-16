const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const ts = require("typescript");
function fixture() {
  const raw = new DatabaseSync(":memory:");
  const sqlite = {
    execSync: (s) => raw.exec(s),
    runSync: (s, ...v) => raw.prepare(s).run(...v),
    getFirstSync: (s, ...v) => raw.prepare(s).get(...v),
    getAllSync: (s, ...v) => raw.prepare(s).all(...v),
    withTransactionSync: (fn) => {
      raw.exec("BEGIN");
      try {
        fn();
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  let owner = "owner";
  let fail = false;
  const calls = [];
  const api = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: owner } } } }),
    },
    from: (table) => ({
      upsert: async (p) => {
        calls.push({ table, p });
        return { error: fail ? Error("offline") : null };
      },
      update: (p) => ({
        eq: async () => ({ error: fail ? Error("offline") : null }),
      }),
    }),
  };
  const modules = {
    "expo-sqlite": { openDatabaseSync: () => sqlite },
    "expo-crypto": { randomUUID: crypto.randomUUID },
    "expo-file-system": { File: class {} },
    "expo-file-system/legacy": {},
    "../lib/supabase": { supabase: api },
  };
  const output = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync("src/services/session.ts", "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    { exports: output, require: (n) => modules[n], Date, Promise, Math, JSON },
  );
  return {
    api: output,
    raw,
    calls,
    setOwner: (v) => (owner = v),
    setFail: (v) => (fail = v),
  };
}
test("duplicate activation returns one persistent session", () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  assert.equal(f.api.beginSession("owner"), id);
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 1);
});
test("ending offline stops local collection and preserves ordered events", () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  f.api.endSession("owner", id);
  assert.equal(f.api.currentSession("owner"), null);
  assert.deepEqual(
    f.raw
      .prepare("select kind from outbox order by rowid")
      .all()
      .map((j) => j.kind),
    ["start", "end"],
  );
});
test("failed sync retains work and schedules retry", async () => {
  const f = fixture();
  f.api.beginSession("owner");
  f.setFail(true);
  await f.api.syncQueue();
  const job = f.raw.prepare("select * from outbox").get();
  assert.equal(job.attempts, 1);
  assert.ok(job.retry_at > Date.now());
  f.setFail(false);
  f.raw.exec("update outbox set retry_at=0");
  await f.api.syncQueue();
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 0);
});
test("another account cannot flush owner queue", async () => {
  const f = fixture();
  f.api.beginSession("owner");
  f.setOwner("other");
  await f.api.syncQueue();
  assert.equal(f.calls.length, 0);
});
