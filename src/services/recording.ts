export const maxClipBytes = 40 * 1024 * 1024;
export const minimumRecordingFreeBytes = 96 * 1024 * 1024;

let flight: Promise<void> | null = null;
export function serializeRecording(record: () => Promise<void>) {
  const previous = flight;
  const work = (previous ?? Promise.resolve())
    .catch(() => {})
    .then(record)
    .finally(() => {
      if (flight === work) flight = null;
    });
  flight = work;
  return work;
}
