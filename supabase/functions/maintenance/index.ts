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
    for (const job of jobs || []) {
      try {
        const { data: s } = await db
          .from("sessions")
          .select("owner_id")
          .eq("id", job.session_id)
          .single();
        const { data: contact } = await db
          .from("contacts")
          .select("accepted")
          .eq("owner_id", s?.owner_id)
          .eq("contact_id", job.recipient)
          .maybeSingle();
        if (!contact?.accepted) {
          await db
            .from("notification_jobs")
            .update({ status: "revoked" })
            .eq("id", job.id);
          continue;
        }
        const { data: devices, error: deviceError } = await db
          .from("devices")
          .select("token")
          .eq("owner_id", job.recipient);
        if (deviceError) throw deviceError;
        if (!devices?.length) throw Error("No registered device");
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            devices.map((d) => ({
              to: d.token,
              title: "Beacon SOS " + job.event,
              body: "Open Beacon to view the incident.",
              channelId: "sos",
              data: { sessionId: job.session_id },
              sound: "default",
            })),
          ),
        });
        const result = await response.json();
        if (
          !response.ok ||
          !Array.isArray(result.data) ||
          result.data.some((r: any) => r.status !== "ok")
        )
          throw Error("Push not accepted");
        await db
          .from("notification_jobs")
          .update({ status: "provider_accepted" })
          .eq("id", job.id);
      } catch {
        await db
          .from("notification_jobs")
          .update({
            status: job.attempts >= 5 ? "failed" : "queued",
            available_at: new Date(Date.now() + 60000).toISOString(),
          })
          .eq("id", job.id);
      }
    }
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
    const { data: expired } = await db
      .from("sessions")
      .select("id")
      .not("ended_at", "is", null)
      .or(`delete_requested.eq.true,and(keep.eq.false,created_at.lt.${cutoff})`)
      .limit(20);
    for (const session of expired || []) {
      const { data: clips } = await db
        .from("clips")
        .select("path")
        .eq("session_id", session.id);
      if (clips?.length) {
        const { error } = await db.storage
          .from("clips")
          .remove(clips.map((c) => c.path));
        if (error) continue;
      }
      await db.from("sessions").delete().eq("id", session.id);
    }
    return Response.json({ ok: true });
  } catch {
    return new Response("Worker failed", { status: 500 });
  }
});
