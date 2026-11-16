import * as SQLite from "expo-sqlite";
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as FS from "expo-file-system/legacy";
import { supabase } from "../lib/supabase";
const db = SQLite.openDatabaseSync("beacon.db");
db.execSync(
  `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, owner TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, error TEXT);`,
);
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
  const old = currentSession(owner);
  if (old) return old;
  const id = Crypto.randomUUID();
  db.withTransactionSync(() => {
    db.runSync("INSERT INTO sessions(id,owner) VALUES(?,?)", id, owner);
    enqueue(owner, "start", {
      id,
      owner_id: owner,
      created_at: new Date().toISOString(),
    });
  });
  return id;
}
export function endSession(owner: string, id: string) {
  db.withTransactionSync(() => {
    db.runSync("UPDATE sessions SET ended=1 WHERE id=? AND owner=?", id, owner);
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
) {
  if (!FS.documentDirectory) throw Error("Local storage unavailable");
  const id = Crypto.randomUUID();
  const extension = uri.toLowerCase().endsWith(".mov") ? "mov" : "mp4";
  const folder = FS.documentDirectory + "clips/";
  await FS.makeDirectoryAsync(folder, { intermediates: true });
  const local = folder + id + "." + extension;
  await FS.copyAsync({ from: uri, to: local });
  enqueue(owner, "clip", {
    id,
    session_id,
    path: `${owner}/${session_id}/${id}.${extension}`,
    uri: local,
    contentType: extension === "mov" ? "video/quicktime" : "video/mp4",
  });
}
export function queueStatus(owner: string) {
  return db.getAllSync<{ kind: string; error: string | null }>(
    "SELECT kind,error FROM outbox WHERE owner=?",
    owner,
  );
}
let flight: Promise<void> | null = null;
export function syncQueue(): Promise<void> {
  if (flight) return flight;
  flight = flush().finally(() => {
    flight = null;
  });
  return flight;
}
async function flush() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  const jobs = db.getAllSync<Job>(
    "SELECT * FROM outbox WHERE owner=? AND retry_at<=? ORDER BY rowid LIMIT 20",
    session.user.id,
    Date.now(),
  );
  for (const job of jobs) {
    const p = JSON.parse(job.payload);
    try {
      let error: any;
      if (job.kind === "start")
        ({ error } = await supabase
          .from("sessions")
          .upsert(p, { onConflict: "id", ignoreDuplicates: true }));
      if (job.kind === "end")
        ({ error } = await supabase
          .from("sessions")
          .update({ ended_at: p.ended_at })
          .eq("id", p.id));
      if (job.kind === "location")
        ({ error } = await supabase
          .from("locations")
          .upsert(p, { onConflict: "id", ignoreDuplicates: true }));
      if (job.kind === "clip") {
        const { uri, contentType, ...metadata } = p;
        const bytes = await new File(uri).arrayBuffer();
        const upload = await supabase.storage
          .from("clips")
          .upload(p.path, bytes, { contentType, upsert: false });
        if (
          upload.error &&
          upload.error.message !== "The resource already exists"
        )
          throw upload.error;
        ({ error } = await supabase
          .from("clips")
          .upsert(metadata, { onConflict: "id", ignoreDuplicates: true }));
      }
      if (error) throw error;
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
      if (job.kind === "start") break;
    }
  }
}
