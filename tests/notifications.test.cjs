const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

function load(name) {
  const exports = {};
  runInNewContext(
    ts.transpileModule(
      readFileSync(`supabase/functions/maintenance/${name}.ts`, "utf8"),
      {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
      },
    ).outputText,
    { exports },
  );
  return exports;
}
const { processNotificationJob } = load("notifications");
const { sendAutomaticSms } = load("sms");
const job = {
  id: 1,
  session_id: "incident",
  recipient: "contact",
  event: "started",
  attempts: 1,
};

function fixture(accepted = true, lookupError = null) {
  const updates = [];
  return {
    updates,
    db: {
      from(table) {
        const query = {
          select: () => query,
          eq: () => query,
          single: async () => ({ data: { owner_id: "owner" }, error: null }),
          maybeSingle: async () => ({ data: { accepted }, error: lookupError }),
          then: (resolve) =>
            resolve({
              data: [{ token: "dummy-1" }, { token: "dummy-2" }],
              error: null,
            }),
          update: (value) => ({
            eq: async () => {
              updates.push(value);
              return { error: null };
            },
          }),
        };
        assert.ok(
          ["sessions", "contacts", "devices", "notification_jobs"].includes(
            table,
          ),
        );
        return query;
      },
    },
  };
}
test("worker skips a revoked contact and distinguishes a failed contact lookup", async () => {
  const send = async () => assert.fail("Unexpected push");
  const revoked = fixture(false);
  assert.equal(await processNotificationJob(revoked.db, job, send), "revoked");
  const unavailable = fixture(true, Error("offline"));
  assert.equal(
    await processNotificationJob(unavailable.db, job, send),
    "queued",
  );
});
test("worker accepts only complete successful device tickets and retries partial failure", async () => {
  const f = fixture();
  const send = async (messages) => {
    assert.equal(messages.length, 2);
    assert.equal(messages[0].data.sessionId, "incident");
    return [{ status: "ok" }, { status: "error" }];
  };
  assert.equal(await processNotificationJob(f.db, job, send), "queued");
  assert.ok(f.updates[0].available_at);
  assert.equal(
    await processNotificationJob(f.db, { ...job, attempts: 5 }, send),
    "failed",
  );
  assert.equal(
    await processNotificationJob(f.db, job, async () => []),
    "queued",
  );
  assert.equal(
    await processNotificationJob(f.db, job, async () => [
      { status: "ok" },
      { status: "ok" },
    ]),
    "provider_accepted",
  );
});
test("automatic SMS is disabled without an explicit provider", async () => {
  const message = { to: "dummy-contact", body: "Dummy incident" };
  assert.equal(await sendAutomaticSms(message), "disabled");
  const calls = [];
  assert.equal(
    await sendAutomaticSms(message, async (value) => calls.push(value)),
    "provider_accepted",
  );
  assert.deepEqual(calls, [message]);
});
