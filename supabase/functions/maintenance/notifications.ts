type Job = {
  id: number;
  session_id: string;
  recipient: string;
  event: string;
  attempts: number;
};
type PushMessage = {
  to: string;
  title: string;
  body: string;
  channelId: string;
  data: { sessionId: string };
  sound: string;
};
type PushTransport = (messages: PushMessage[]) => Promise<{ status: string }[]>;

export async function sendExpoPush(messages: PushMessage[]) {
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(messages),
  });
  const result = await response.json();
  if (!response.ok || !Array.isArray(result.data))
    throw Error("Push not accepted");
  return result.data;
}

export async function processNotificationJob(
  db: any,
  job: Job,
  send: PushTransport = sendExpoPush,
) {
  let status = "provider_accepted";
  try {
    const session = await db
      .from("sessions")
      .select("owner_id")
      .eq("id", job.session_id)
      .single();
    if (session.error || !session.data)
      throw Error("Incident lookup unavailable");
    const contact = await db
      .from("contacts")
      .select("accepted")
      .eq("owner_id", session.data.owner_id)
      .eq("contact_id", job.recipient)
      .maybeSingle();
    if (contact.error) throw Error("Contact lookup unavailable");
    if (!contact.data?.accepted) {
      status = "revoked";
    } else {
      const devices = await db
        .from("devices")
        .select("token")
        .eq("owner_id", job.recipient);
      if (devices.error || !devices.data?.length)
        throw Error("Device lookup unavailable");
      const messages = devices.data.map((device: { token: string }) => ({
        to: device.token,
        title: "Beacon SOS " + job.event,
        body: "Open Beacon to view the incident.",
        channelId: "sos",
        data: { sessionId: job.session_id },
        sound: "default",
      }));
      const tickets = await send(messages);
      if (
        tickets.length !== messages.length ||
        tickets.some((ticket) => ticket.status !== "ok")
      )
        throw Error("Push not accepted by all devices");
    }
  } catch {
    status = job.attempts >= 5 ? "failed" : "queued";
  }
  const update =
    status === "queued"
      ? { status, available_at: new Date(Date.now() + 60000).toISOString() }
      : { status };
  const result = await db
    .from("notification_jobs")
    .update(update)
    .eq("id", job.id);
  if (result.error) throw Error("Notification status update failed");
  return status;
}
