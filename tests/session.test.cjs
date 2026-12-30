const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const ts = require("typescript");
function fixture(legacy = false) {
  const raw = new DatabaseSync(":memory:");
  if (legacy) {
    raw.exec(
      "create table sessions(id TEXT PRIMARY KEY, owner TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0); insert into sessions values ('old','owner',0), ('finished','owner',1);",
    );
  }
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
  let failClipMetadata = false;
  let failCopy = false;
  const calls = [];
  const files = new Set(["camera.mp4"]);
  const uploads = new Set();
  const api = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: owner } } } }),
    },
    storage: {
      from: () => ({
        upload: async (path) => {
          if (uploads.has(path))
            return { error: Error("The resource already exists") };
          uploads.add(path);
          return { error: null };
        },
      }),
    },
    from: (table) => ({
      upsert: async (p) => {
        calls.push({ table, p });
        return {
          error:
            fail || (table === "clips" && failClipMetadata)
              ? Error("offline")
              : null,
        };
      },
      update: (p) => ({
        eq: () => ({
          select: () => ({
            single: async () => ({ error: fail ? Error("offline") : null }),
          }),
        }),
      }),
    }),
  };
  const modules = {
    "expo-sqlite": { openDatabaseSync: () => sqlite },
    "expo-crypto": { randomUUID: crypto.randomUUID },
    "expo-file-system": {
      File: class {
        constructor(uri) {
          this.uri = uri;
        }
        async arrayBuffer() {
          assert.ok(files.has(this.uri));
          return new ArrayBuffer(1);
        }
      },
    },
    "expo-file-system/legacy": {
      documentDirectory: "local/",
      makeDirectoryAsync: async () => {},
      getInfoAsync: async (uri) => ({ exists: files.has(uri) }),
      copyAsync: async ({ from, to }) => {
        assert.ok(files.has(from));
        if (failCopy) throw Error("storage full");
        files.add(to);
      },
      moveAsync: async ({ from, to }) => {
        assert.ok(files.has(from));
        files.delete(from);
        files.add(to);
      },
      deleteAsync: async (path) => files.delete(path),
    },
    "../lib/supabase": { supabase: api },
  };
  const loadSession = () => {
    const output = {};
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync("src/services/session.ts", "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        exports: output,
        require: (n) => modules[n],
        Date,
        Promise,
        Math,
        JSON,
      },
    );
    return output;
  };
  const output = loadSession();
  return {
    api: output,
    reload: loadSession,
    raw,
    calls,
    files,
    uploads,
    setOwner: (v) => (owner = v),
    setFail: (v) => (fail = v),
    setFailClipMetadata: (v) => (failClipMetadata = v),
    setFailCopy: (v) => (failCopy = v),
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

test("manual retry bypasses backoff and preserves another account's queued work", async () => {
  const f = fixture();
  f.api.beginSession("owner");
  f.api.beginSession("other");
  f.setFail(true);
  await f.api.syncQueue();
  f.raw
    .prepare("update outbox set retry_at=? where owner='other'")
    .run(Date.now() + 60000);
  const otherRetry = f.raw
    .prepare("select retry_at from outbox where owner='other'")
    .get().retry_at;
  f.setFail(false);
  await f.api.syncQueue("other");
  assert.equal(
    f.raw.prepare("select retry_at from outbox where owner='other'").get()
      .retry_at,
    otherRetry,
  );
  await f.api.syncQueue("owner");
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where owner='owner'").get().n,
    0,
  );
  assert.equal(
    f.raw.prepare("select retry_at from outbox where owner='other'").get()
      .retry_at,
    otherRetry,
  );
});

test("manual retry waits for a running automatic attempt before resetting backoff", async () => {
  const f = fixture();
  f.api.beginSession("owner");
  f.setFail(true);
  const automatic = f.api.syncQueue();
  const manual = f.api.syncQueue("owner");
  await automatic;
  f.setFail(false);
  await manual;
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 0);
});

test("dependent end is retained while creation is in backoff", async () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  f.setFail(true);
  await f.api.syncQueue();
  f.api.endSession("owner", id);
  f.setFail(false);
  await f.api.syncQueue();
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='end'").get().n,
    1,
  );
  f.raw.exec("update outbox set retry_at=0");
  await f.api.syncQueue();
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 0);
});
test("end is idempotent and cannot end another account's incident", () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  f.api.endSession("other", id);
  assert.equal(f.api.currentSession("owner"), id);
  f.api.endSession("owner", id);
  f.api.endSession("owner", id);
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='end'").get().n,
    1,
  );
});
test("late location is discarded after ending", () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  f.api.endSession("owner", id);
  f.api.queueLocation("owner", id, 1, 2, Date.now());
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='location'").get()
      .n,
    0,
  );
});

test("restart marks an open session interrupted and resumes the same ID", () => {
  const f = fixture();
  f.api.recoverSession("owner");
  const id = f.api.beginSession("owner");
  assert.equal(f.api.sessionState("owner", id), "starting");
  f.api.activateSession("owner", id);
  assert.equal(f.api.sessionState("owner", id), "active");
  const restored = f.reload();
  assert.equal(restored.recoverSession("owner"), id);
  assert.equal(restored.sessionState("owner", id), "interrupted");
  restored.queueLocation("owner", id, 1, 2, 100, 20);
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='location'").get()
      .n,
    0,
  );
  assert.equal(restored.beginSession("owner"), id);
  restored.activateSession("owner", id);
  restored.queueLocation("owner", id, 1, 2, Date.now(), 20);
  assert.equal(restored.sessionState("owner", id), "active");
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='location'").get()
      .n,
    1,
  );
  restored.endSession("owner", id);
  assert.equal(restored.sessionState("owner", id), "ending");
  const ended = f.reload();
  assert.equal(ended.recoverSession("owner"), null);
  assert.equal(ended.sessionState("owner", id), "ended");
});

test("a queued location captured before the current incident starts is discarded", () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  const created = f.raw
    .prepare("select started_at from sessions where id=?")
    .get(id).started_at;
  f.api.queueLocation("owner", id, 1, 2, created - 1);
  f.api.queueLocation("owner", id, 1, 2, created);
  assert.equal(
    f.raw.prepare("select count(*) n from outbox where kind='location'").get()
      .n,
    1,
  );
});

test("existing local sessions migrate without losing open or ended incidents", () => {
  const f = fixture(true);
  assert.equal(f.api.recoverSession("owner"), "old");
  assert.equal(f.api.sessionState("owner", "old"), "interrupted");
  assert.equal(f.api.sessionState("owner", "finished"), "ended");
});

test("failed local clip copy is retried after restart using the original capture timestamp", async () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  f.setFailCopy(true);
  const capturedAt = 1700000000000;
  await assert.rejects(f.api.queueClip("owner", id, "camera.mp4", capturedAt));
  const queued = JSON.parse(
    f.raw.prepare("select payload from outbox where kind='clip'").get().payload,
  );
  assert.equal(queued.created_at, new Date(capturedAt).toISOString());
  assert.ok(f.files.has("camera.mp4"));
  f.setFailCopy(false);
  const restored = f.reload();
  await restored.syncQueue("owner");
  assert.ok(f.uploads.has(queued.path));
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 0);
  assert.equal(
    f.calls.find((call) => call.table === "clips").p.created_at,
    queued.created_at,
  );
});

test("a completed clip stays local until its uploaded metadata is confirmed", async () => {
  const f = fixture();
  const id = f.api.beginSession("owner");
  await f.api.queueClip("owner", id, "camera.mp4");
  const clip = JSON.parse(
    f.raw.prepare("select payload from outbox where kind='clip'").get().payload,
  );
  f.setFailClipMetadata(true);
  await f.api.syncQueue();
  assert.ok(f.files.has(clip.uri));
  assert.ok(f.uploads.has(clip.path));
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 1);

  f.setFailClipMetadata(false);
  f.raw.exec("update outbox set retry_at=0");
  await f.api.syncQueue();
  assert.equal(f.uploads.size, 1);
  assert.equal(f.raw.prepare("select count(*) n from outbox").get().n, 0);
  assert.equal(f.files.has(clip.uri), false);
  assert.deepEqual(
    f.calls.filter((call) => call.table === "clips").map((call) => call.p.id),
    [clip.id, clip.id],
  );
});
