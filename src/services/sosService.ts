import {
  beginSession,
  endSession,
  queueLocation,
  queueClip,
  syncQueue,
} from "./session";
import { supabase } from "../lib/supabase";
export function startSos(owner: string) {
  const id = beginSession(owner);
  return { id, saved: syncQueue() };
}
export async function saveLocation(
  id: string,
  lat: number,
  lng: number,
  ts: number,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error("Sign in required");
  queueLocation(session.user.id, id, lat, lng, ts);
  await syncQueue();
}
export async function finishSos(id: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error("Sign in required");
  endSession(session.user.id, id);
  await syncQueue();
}
export async function saveRecording(owner: string, id: string, uri: string) {
  await queueClip(owner, id, uri);
  void syncQueue();
  return "Clip saved locally; queued uploads retry automatically.";
}
