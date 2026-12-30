const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

const practice = {};
runInNewContext(
  ts.transpileModule(readFileSync("src/services/practice.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { exports: practice },
);

const { initialPracticeState, practiceTransition, visiblePracticeIncident } =
  practice;
const start = { type: "start", id: "practice-1", at: 100 };
const end = { type: "end", at: 200 };

test("only the owner starts and repeated activation keeps the same incident", () => {
  assert.equal(
    practiceTransition(initialPracticeState, "contact", start),
    initialPracticeState,
  );
  const active = practiceTransition(initialPracticeState, "owner", start);
  assert.equal(
    practiceTransition(active, "owner", { ...start, id: "duplicate" }),
    active,
  );
  assert.equal(visiblePracticeIncident(active, "contact").id, start.id);
  assert.equal(visiblePracticeIncident(active, "unrelated"), null);
});

test("offline start and end wait for simulated reconnection and survive a state restore", () => {
  const offline = practiceTransition(initialPracticeState, "owner", {
    type: "setConnection",
    online: false,
  });
  const active = practiceTransition(offline, "owner", start);
  const ended = practiceTransition(active, "owner", end);
  const restored = JSON.parse(JSON.stringify(ended));
  assert.equal(visiblePracticeIncident(restored, "owner").endedAt, end.at);
  assert.equal(visiblePracticeIncident(restored, "contact"), null);
  assert.equal(
    practiceTransition(restored, "owner", { type: "sync" }),
    restored,
  );
  assert.equal(
    practiceTransition(restored, "owner", { ...start, id: "too-early" }),
    restored,
  );
  const online = practiceTransition(restored, "owner", {
    type: "setConnection",
    online: true,
  });
  const synced = practiceTransition(online, "owner", { type: "sync" });
  assert.equal(visiblePracticeIncident(synced, "contact").id, start.id);
  assert.equal(visiblePracticeIncident(synced, "contact").endedAt, end.at);
});

test("an offline end hides the end timestamp from the contact until it is synced", () => {
  const active = practiceTransition(initialPracticeState, "owner", start);
  const offline = practiceTransition(active, "owner", {
    type: "setConnection",
    online: false,
  });
  const ended = practiceTransition(offline, "owner", end);
  assert.equal(visiblePracticeIncident(ended, "contact").endedAt, null);
  const online = practiceTransition(ended, "owner", {
    type: "setConnection",
    online: true,
  });
  const synced = practiceTransition(online, "owner", { type: "sync" });
  assert.equal(visiblePracticeIncident(synced, "contact").endedAt, end.at);
});

test("revocation hides an incident until the family role accepts a new invitation", () => {
  const active = practiceTransition(initialPracticeState, "owner", start);
  const acknowledgement = { type: "acknowledge", at: 150 };
  assert.equal(
    practiceTransition(active, "unrelated", acknowledgement),
    active,
  );
  const seen = practiceTransition(active, "contact", acknowledgement);
  assert.equal(
    visiblePracticeIncident(seen, "owner").seenAt,
    acknowledgement.at,
  );
  const revoked = practiceTransition(seen, "owner", { type: "revoke" });
  assert.equal(visiblePracticeIncident(revoked, "contact"), null);
  assert.equal(
    practiceTransition(revoked, "contact", acknowledgement),
    revoked,
  );
  const invited = practiceTransition(revoked, "owner", { type: "invite" });
  assert.equal(visiblePracticeIncident(invited, "contact"), null);
  const accepted = practiceTransition(invited, "contact", { type: "accept" });
  assert.equal(visiblePracticeIncident(accepted, "contact").id, start.id);
});

test("dummy capture respects permissions, interruption, and local storage", () => {
  let state = practiceTransition(initialPracticeState, "owner", start);
  state = practiceTransition(state, "owner", {
    type: "permission",
    permission: "microphone",
  });
  state = practiceTransition(state, "owner", { type: "capture", at: 200 });
  assert.equal(state.incident.clips.length, 2);
  assert.equal(state.incident.clips[1].muted, true);
  state = practiceTransition(state, "owner", { type: "storage" });
  state = practiceTransition(state, "owner", { type: "capture", at: 300 });
  assert.equal(state.incident.locations.length, 3);
  assert.equal(state.incident.clips.length, 2);
  state = practice.restorePracticeState(JSON.parse(JSON.stringify(state)));
  assert.equal(state.incident.interrupted, true);
  assert.equal(
    practiceTransition(state, "owner", { type: "capture", at: 400 }),
    state,
  );
  state = practiceTransition(state, "owner", { type: "resume" });
  state = practiceTransition(state, "owner", {
    type: "permission",
    permission: "location",
  });
  state = practiceTransition(state, "owner", { type: "storage" });
  state = practiceTransition(state, "owner", { type: "capture", at: 500 });
  assert.equal(state.incident.locations.length, 3);
  assert.equal(state.incident.clips.length, 3);
});

test("failed dummy clip upload is local until retry and export respects access", () => {
  let state = practiceTransition(initialPracticeState, "owner", start);
  state = practiceTransition(state, "owner", { type: "uploadFailure" });
  state = practiceTransition(state, "owner", { type: "capture", at: 200 });
  assert.equal(state.incident.clips.length, 2);
  assert.equal(visiblePracticeIncident(state, "contact").clips.length, 1);
  assert.equal(practice.practiceNeedsSync(state.incident), true);
  state = practiceTransition(state, "owner", { type: "sync" });
  assert.equal(visiblePracticeIncident(state, "contact").clips.length, 1);
  state = practiceTransition(state, "owner", { type: "uploadFailure" });
  state = practiceTransition(state, "owner", { type: "sync" });
  assert.equal(visiblePracticeIncident(state, "contact").clips.length, 2);
  assert.ok(practice.practiceSummary(state, "contact"));
  assert.equal(practice.practiceSummary(state, "unrelated"), null);
  assert.equal(
    practice.practiceIncidentLink(
      state,
      "contact",
      "beacon://incident/practice-1",
    ).id,
    "practice-1",
  );
  assert.equal(
    practice.practiceIncidentLink(state, "contact", "beacon://incident/other"),
    null,
  );
  state = practiceTransition(state, "owner", { type: "revoke" });
  assert.equal(practice.practiceSummary(state, "contact"), null);
  assert.equal(
    practice.practiceIncidentLink(
      state,
      "contact",
      "beacon://incident/practice-1",
    ),
    null,
  );
});

test("delivery acceptance is independent of acknowledgement and retention is owner-controlled", () => {
  let state = practiceTransition(initialPracticeState, "owner", start);
  state = practiceTransition(state, "owner", {
    type: "delivery",
    event: "start",
    status: "failed",
  });
  assert.equal(state.incident.delivery, "failed");
  state = practiceTransition(state, "owner", {
    type: "delivery",
    event: "start",
    status: "provider_accepted",
  });
  assert.equal(state.incident.seenAt, null);
  state = practiceTransition(state, "contact", {
    type: "acknowledge",
    at: 150,
  });
  state = practiceTransition(state, "owner", end);
  const expire = { type: "expire", at: 100 + 30 * 86400000 };
  assert.equal(practiceTransition(state, "contact", expire), state);
  assert.equal(practiceTransition(state, "contact", { type: "delete" }), state);
  state = practiceTransition(state, "owner", { type: "keep" });
  assert.equal(practiceTransition(state, "owner", expire), state);
  state = practiceTransition(state, "owner", { type: "keep" });
  assert.equal(practiceTransition(state, "owner", expire).incident, null);
});
