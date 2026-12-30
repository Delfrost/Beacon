import {
  beginSession,
  endSession,
  queueLocation,
  queueClip,
  syncQueue,
  activateSession,
  completeEnd,
  recoverSession,
} from "./session";
import { supabase } from "../lib/supabase";
import { startBackground, stopBackground } from "./background";
export function startSos(owner: string) {
  recoverSession(owner);
  const id = beginSession(owner);
  activateSession(owner, id);
  return { id, saved: syncQueue(), background: startBackground(owner, id) };
}
export async function saveLocation(
  id: string,
  lat: number,
  lng: number,
  ts: number,
  accuracy: number | null = null,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error("Sign in required");
  queueLocation(session.user.id, id, lat, lng, ts, accuracy);
  void syncQueue().catch(() => {});
}
export async function finishSos(owner: string, id: string) {
  endSession(owner, id);
  void syncQueue().catch(() => {});
  try {
    await stopBackground();
  } finally {
    completeEnd(owner, id);
  }
}
export async function saveRecording(
  owner: string,
  id: string,
  uri: string,
  capturedAt: number,
) {
  await queueClip(owner, id, uri, capturedAt);
  void syncQueue().catch(() => {});
  return "Clip saved locally; queued uploads retry automatically.";
}
