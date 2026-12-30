const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const ts = require("typescript");
const fs = require("node:fs");
const exportsObject = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("supabase/functions/maintenance/retention.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText,
  { exports: exportsObject },
);
function fixture(failure) {
  let lists = 0;
  const removed = [];
  let deleted = false;
  return {
    removed,
    get deleted() {
      return deleted;
    },
    db: {
      storage: {
        from: () => ({
          list: async () => ({
            data: lists++ ? [] : [{ name: "orphan.mp4" }],
            error: failure === "list" ? Error("list failed") : null,
          }),
          remove: async (paths) => {
            removed.push(...paths);
            return {
              error: failure === "remove" ? Error("remove failed") : null,
            };
          },
        }),
      },
      from: () => ({
        delete: () => ({
          eq: () => ({
            eq: async () => {
              deleted = true;
              return { error: null };
            },
          }),
        }),
      }),
    },
  };
}
test("storage list failure preserves incident", async () => {
  const f = fixture("list");
  await assert.rejects(
    exportsObject.purgeClaimed(f.db, { id: "s", owner_id: "u" }),
  );
  assert.equal(f.deleted, false);
});
test("storage deletion failure preserves incident", async () => {
  const f = fixture("remove");
  await assert.rejects(
    exportsObject.purgeClaimed(f.db, { id: "s", owner_id: "u" }),
  );
  assert.equal(f.deleted, false);
});
test("purge removes orphan objects before deleting incident", async () => {
  const f = fixture();
  await exportsObject.purgeClaimed(f.db, { id: "s", owner_id: "u" });
  assert.deepEqual(f.removed, ["u/s/orphan.mp4"]);
  assert.equal(f.deleted, true);
});
