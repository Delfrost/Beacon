import * as SQLite from "expo-sqlite";
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as FS from "expo-file-system/legacy";
import { supabase } from "../lib/supabase";
const db = SQLite.openDatabaseSync("beacon.db");
db.execSync(
  `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, owner TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, error TEXT);`,
);
export type SessionState =
  "starting" | "active" | "ending" | "ended" | "interrupted";
if (
  !db
    .getAllSync<{ name: string }>("PRAGMA table_info(sessions)")
    .some((column) => column.name === "state")
) {
  db.withTransactionSync(() => {
    db.execSync(
      "ALTER TABLE sessions ADD COLUMN state TEXT NOT NULL DEFAULT 'starting'",
    );
    db.runSync(
      "UPDATE sessions SET state=CASE WHEN ended=1 THEN 'ended' ELSE 'interrupted' END",
    );
  });
}
if (
  !db
    .getAllSync<{ name: string }>("PRAGMA table_info(sessions)")
    .some((column) => column.name === "started_at")
) {
  db.execSync("ALTER TABLE sessions ADD COLUMN started_at INTEGER");
}
const recoveredOwners = new Set<string>();
export function recoverSession(owner: string) {
  if (!recoveredOwners.has(owner)) {
    db.withTransactionSync(() => {
      db.runSync(
        "UPDATE sessions SET state='interrupted' WHERE owner=? AND ended=0 AND state IN ('starting','active')",
        owner,
      );
      db.runSync(
        "UPDATE sessions SET state='ended' WHERE owner=? AND state='ending'",
        owner,
      );
    });
    recoveredOwners.add(owner);
  }
  return currentSession(owner);
}
export function sessionState(owner: string, id: string) {
  return db.getFirstSync<{ state: SessionState }>(
    "SELECT state FROM sessions WHERE owner=? AND id=?",
    owner,
    id,
  )?.state;
}
export function collectingSession(owner: string) {
  return (
    db.getFirstSync<{ id: string }>(
      "SELECT id FROM sessions WHERE owner=? AND ended=0 AND state IN ('starting','active') LIMIT 1",
      owner,
    )?.id || null
  );
}
export function activateSession(owner: string, id: string) {
  db.runSync(
    "UPDATE sessions SET state='active' WHERE owner=? AND id=? AND ended=0",
    owner,
    id,
  );
}
export function completeEnd(owner: string, id: string) {
  db.runSync(
    "UPDATE sessions SET state='ended' WHERE owner=? AND id=? AND state='ending'",
    owner,
    id,
  );
}
type Job = {
  id: string;
  owner: string;
  kind: string;
  payload: string;
  attempts: number;
};
function enqueue(owner: string, kind: string, payload: object) {
  db.runSync(
    "INSERT INTO outbox(id,owner,kind,payload) VALUES(?,?,?,?)",
    Crypto.randomUUID(),
    owner,
    kind,
    JSON.stringify(payload),
  );
}
export function currentSession(owner: string) {
  return (
    db.getFirstSync<{ id: string }>(
      "SELECT id FROM sessions WHERE owner=? AND ended=0 LIMIT 1",
      owner,
    )?.id || null
  );
}
export function beginSession(owner: string) {
  let id = "";
  db.withTransactionSync(() => {
    const old = currentSession(owner);
    if (old) {
      id = old;
      return;
    }
    id = Crypto.randomUUID();
    const startedAt = Date.now();
    db.runSync(
      "INSERT INTO sessions(id,owner,started_at) VALUES(?,?,?)",
      id,
      owner,
      startedAt,
    );
    enqueue(owner, "start", {
      id,
      owner_id: owner,
      created_at: new Date(startedAt).toISOString(),
    });
  });
  return id;
}
export function endSession(owner: string, id: string) {
  db.withTransactionSync(() => {
    const changed = db.runSync(
      "UPDATE sessions SET ended=1,state='ending' WHERE id=? AND owner=? AND ended=0",
      id,
      owner,
    );
    if (!changed.changes) return;
    enqueue(owner, "end", { id, ended_at: new Date().toISOString() });
  });
}
export function queueLocation(
  owner: string,
  session_id: string,
  latitude: number,
  longitude: number,
  captured_at: number,
  accuracy: number | null = null,
) {
  if (collectingSession(owner) !== session_id) return;
  const startedAt = db.getFirstSync<{ started_at: number | null }>(
    "SELECT started_at FROM sessions WHERE owner=? AND id=?",
    owner,
    session_id,
  )?.started_at;
  if (startedAt != null && captured_at < startedAt) return;
  enqueue(owner, "location", {
    id: Crypto.randomUUID(),
    session_id,
    latitude,
    longitude,
    accuracy,
    captured_at: new Date(captured_at).toISOString(),
  });
}
export async function queueClip(
  owner: string,
  session_id: string,
  uri: string,
  capturedAt = Date.now(),
) {
  if (!sessionState(owner, session_id))
    throw Error("Recording session unavailable");
  if (!FS.documentDirectory) throw Error("Local storage unavailable");
  const id = Crypto.randomUUID();
  const extension = uri.toLowerCase().endsWith(".mov") ? "mov" : "mp4";
  const folder = FS.documentDirectory + "clips/";
  const local = folder + id + "." + extension;
  const payload = {
    id,
    session_id,
    path: `${owner}/${session_id}/${id}.${extension}`,
    uri: local,
    source: uri,
    created_at: new Date(capturedAt).toISOString(),
    contentType: extension === "mov" ? "video/quicktime" : "video/mp4",
  };
  enqueue(owner, "clip", payload);
  await prepareClip(payload);
}
type LocalClip = { uri: string; source?: string };
const copying = new Map<string, Promise<void>>();
function prepareClip(clip: LocalClip) {
  const pending = copying.get(clip.uri);
  if (pending) return pending;
  const work = (async () => {
    if ((await FS.getInfoAsync(clip.uri)).exists) return;
    if (!clip.source) throw Error("Local recording unavailable");
    await FS.makeDirectoryAsync(
      clip.uri.slice(0, clip.uri.lastIndexOf("/") + 1),
      { intermediates: true },
    );
    const partial = clip.uri + ".partial";
    await FS.deleteAsync(partial, { idempotent: true });
    await FS.copyAsync({ from: clip.source, to: partial });
    await FS.moveAsync({ from: partial, to: clip.uri });
  })().finally(() => copying.delete(clip.uri));
  copying.set(clip.uri, work);
  return work;
}
export function queueStatus(owner: string) {
  return db.getAllSync<{ kind: string; error: string | null }>(
    "SELECT kind,error FROM outbox WHERE owner=?",
    owner,
  );
}
let flight: Promise<void> | null = null;
export function syncQueue(retryOwner?: string): Promise<void> {
  if (flight) {
    return retryOwner
      ? flight.catch(() => {}).then(() => syncQueue(retryOwner))
      : flight;
  }
  flight = flush(retryOwner).finally(() => {
    flight = null;
  });
  return flight;
}
async function flush(retryOwner?: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  if (retryOwner) {
    if (session.user.id !== retryOwner) return;
    db.runSync("UPDATE outbox SET retry_at=0 WHERE owner=?", retryOwner);
  }
  const jobs = db.getAllSync<Job>(
    "SELECT * FROM outbox WHERE owner=? AND retry_at<=? ORDER BY rowid LIMIT 20",
    session.user.id,
    Date.now(),
  );
  const pendingStarts = new Set(
    db
      .getAllSync<{ payload: string }>(
        "SELECT payload FROM outbox WHERE owner=? AND kind='start'",
        session.user.id,
      )
      .map((j) => {
        try {
          return JSON.parse(j.payload).id;
        } catch {
          return null;
        }
      }),
  );
  for (const job of jobs) {
    const current = await supabase.auth.getSession();
    if (current.data.session?.user.id !== session.user.id) return;
    let p: any;
    try {
      p = JSON.parse(job.payload);
      if (job.kind !== "start" && pendingStarts.has(p.session_id || p.id))
        continue;
      let error: any;
      if (job.kind === "start")
        ({ error } = await supabase
          .from("sessions")
          .upsert(p, { onConflict: "id", ignoreDuplicates: true }));
      if (job.kind === "end")
        ({ error } = await supabase
          .from("sessions")
          .update({ ended_at: p.ended_at })
          .eq("id", p.id)
          .select("id")
          .single());
      if (job.kind === "location")
        ({ error } = await supabase
          .from("locations")
          .upsert(p, { onConflict: "id", ignoreDuplicates: true }));
      if (job.kind === "clip") {
        const { uri, source, contentType, ...metadata } = p;
        await prepareClip(p);
        const bytes = await new File(uri).arrayBuffer();
        if (
          (await supabase.auth.getSession()).data.session?.user.id !== job.owner
        )
          return;
        const upload = await supabase.storage
          .from("clips")
          .upload(p.path, bytes, { contentType, upsert: false });
        if (
          upload.error &&
          upload.error.message !== "The resource already exists"
        )
          throw Error("Remote upload failed: " + upload.error.message);
        if (
          (await supabase.auth.getSession()).data.session?.user.id !== job.owner
        )
          return;
        ({ error } = await supabase
          .from("clips")
          .upsert(metadata, { onConflict: "id", ignoreDuplicates: true }));
      }
      if (error) throw error;
      if (job.kind === "start") pendingStarts.delete(p.id);
      db.runSync("DELETE FROM outbox WHERE id=?", job.id);
      if (job.kind === "clip")
        await FS.deleteAsync(p.uri, { idempotent: true });
    } catch (e) {
      db.runSync(
        "UPDATE outbox SET attempts=attempts+1,retry_at=?,error=? WHERE id=?",
        Date.now() + Math.min(300000, 1000 * 2 ** Math.min(job.attempts, 8)),
        String(e),
        job.id,
      );
      // Other sessions can still sync; pendingStarts protects this session.
    }
  }
}
