// Keep the row when any storage operation fails, so the next worker run can retry.
export async function purgeClaimed(
  db: any,
  session: { id: string; owner_id: string },
) {
  const folder = `${session.owner_id}/${session.id}`;
  for (;;) {
    const listed = await db.storage.from("clips").list(folder, { limit: 100 });
    if (listed.error) throw listed.error;
    if (!listed.data.length) break;
    const removed = await db.storage
      .from("clips")
      .remove(
        listed.data.map((file: { name: string }) => `${folder}/${file.name}`),
      );
    if (removed.error) throw removed.error;
  }
  const result = await db
    .from("sessions")
    .delete()
    .eq("id", session.id)
    .eq("deleting", true);
  if (result.error) throw result.error;
}
