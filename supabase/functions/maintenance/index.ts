import { purgeClaimed } from "./retention.ts";
import { processNotificationJob } from "./notifications.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
Deno.serve(async (request) => {
  if (
    request.headers.get("Authorization") !==
      `Bearer ${Deno.env.get("WORKER_SECRET")}` ||
    !Deno.env.get("WORKER_SECRET")
  )
    return new Response("Unauthorized", { status: 401 });
  try {
    const { data: jobs, error } = await db.rpc("claim_notifications");
    if (error) throw error;
    for (const job of jobs || []) await processNotificationJob(db, job);
    const { data: expired, error: expiryError } = await db.rpc("claim_expired");
    if (expiryError) throw expiryError;
    for (const session of expired || []) await purgeClaimed(db, session);
    return Response.json({ ok: true });
  } catch {
    return new Response("Worker failed", { status: 500 });
  }
});
