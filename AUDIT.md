# Dummy-data implementation and release verification

- SOS uses the existing local outbox for starting, active, interrupted, ending,
  and ended states. A restarted app restores an interrupted incident under the
  same ID. Button and widget activation share the same start action. Late
  location samples from before the current incident are ignored.
- The SOS screen shows permission readiness, recording and sync status. The
  recorder runs one loop at a time, preserves capture timestamps and pauses
  below 96 MiB of free space to allow a segment and its durable copy. A failed
  local copy remains queued while the original camera file remains available.
- Practice data covers multiple samples, interrupted capture, offline replay,
  permission denial, storage and upload failures, push outcomes, access changes,
  acknowledgement, summary export and retention.
- The incident viewer clears cached data when access is lost and invalidates
  asynchronous playback/export work when the selection changes. Loading the
  external map requires a separate tap. The push worker can use a fixture
  transport, distinguishes failed lookup from revocation and checks all ticket
  responses. Automatic SMS has a disabled-by-default provider contract.

`npm run typecheck` and all 30 automated tests pass. The worker helper
type check and Expo web, Android and iOS bundle exports pass. The headless
Edge drill passed at a mobile viewport. It verified sample playback, storage
exhaustion, failed upload recovery, interruption, refresh after an offline end,
alert acknowledgement, revocation, authorized summary access, Keep and expiry.
Graphify's code graph was refreshed. Its optional SQL extractor was unavailable.
The browser script and physical-device test matrix are documented in
[SOS_STATUS.md](SOS_STATUS.md).
The deferred Supabase/Docker setup and its RLS, signed URL and delivery checks
remain release prerequisites. Signed builds, device runs, production push
credentials, private publication and the fresh external npm audit are pending.

Real push delivery still uses contact-level jobs. A partial device failure can
retry the contact's batch and redeliver to a previously accepted device.

## Earlier implementation roadmap follow-up

The current checklist is in [SOS_STATUS.md](SOS_STATUS.md). Automatic outbox
retry now runs at application level while signed in and foregrounded. The SOS
screen displays pending recordings and provides manual retry for the signed-in
owner. Two regression tests cover account isolation and manual retry during
an automatic attempt. Type checking and all 17 automated tests pass.
Physical-device confirmation of the retry controls remains pending.

# Practice and pilot audit — 21 November 2026

| Plan area | Present in the repository | Remaining |
| --- | --- | --- |
| Stabilization and accounts | Expo 58, CI and EAS profiles, Supabase sign-in, trusted-contact acceptance, migrations and SQL policy tests | Deploy and validate auth and policies, provision pilot accounts, verify CI and signed builds, publish privately when GitHub is available |
| Durable SOS | SQLite queue with stable IDs, duplicate-start handling, offline end and backoff, foreground and background location source. Foreground samples now include accuracy. | Explicit interruption recovery states and physical-device validation for permission loss, restart and background collection |
| Widgets and recording | Android/iOS widget source, visible segmented recording, muted fallback, local clip retry, retention worker logic | Permission onboarding, manual upload retry, free-space monitoring, and physical-device widget and recording checks |
| Family access and alerts | Viewer with latest location, clip playback/export and acknowledgement, push worker, confirmed SMS composer and live sign-in screen dialer | Two-device validation, push credentials and worker deployment, access-policy tests against a database. Automatic SMS and authority dispatch remain future integrations. |

Practice mode is available without credentials. It uses fictional account roles
and a bundled three-second test clip. Simulated sync, access revocation and
acknowledgements run in local storage. Only one practice incident is retained.
The web entry point is practice-only. Use the drill in README.md for a manual
check.

`npm run typecheck` and `npm test` pass (15 tests), including simulated offline
end/replay, duplicate activation, access checks and an outbox test that keeps
a local clip until its upload metadata is confirmed. The fresh dependency audit
could not reach the npm registry from the sandbox. Automatic review blocked the
external retry because it would send project dependency metadata to the public
npm registry. The 17 November result below is historical.
Expo exports passed for the web and for Android and iOS Hermes bundles. Native
installation, signing and physical-device tests are still open. Graphify's
code graph was refreshed. SQL extraction requires its optional parser.
An Edge browser smoke test passed at a mobile viewport. It covered sample video
playback, acknowledgement, unrelated and revoked access, invitation acceptance,
ending offline, reopening with queued changes, and replay after reconnecting.
Supabase setup, Docker, database tests and live services are deferred.

# Follow-up audit — 17 November 2026

Fixed locally:
- Backoff on SOS creation could allow its end event to be silently discarded before
  the server record existed. Dependent events now wait for creation; ending requires
  a returned server row. Local ending is idempotent and owner-scoped.
- Late location callbacks no longer append samples to ended sessions.
- Captured/queued coordinates are no longer described as remotely saved.
- Initial auth restoration cannot overwrite a newer authentication event.
- Failed/revoked incident refresh clears cached location, clips, playback and receipts;
  refreshes cannot overlap. Changing a clip recreates its player.
- Incident links and notification taps select their actual incident. Cold widget URLs
  are consumed once rather than replayed after another sign-in.
- Sign-out unregisters the current device token before ending authentication.
- Storage read/delete failures preserve the incident for a later purge attempt. Purge
  lists the incident folder to include objects with missing clip metadata.
- A new database migration claims expiry before deleting media, preventing Keep from
  succeeding after deletion has begun. New clip uploads are blocked during deletion.
- Push requests now have a bounded timeout; expired final-attempt leases become failed.
- Clip uploads allow a longer timeout than metadata requests, avoiding repeated
  failures on slower mobile connections; caller cancellation remains respected.

Verification: 10 automated tests pass (7 queue, 3 retention). TypeScript checks and Android/iOS bundle
exports pass. Dependency audit: 3 moderate findings
in the Expo/minimatch chain, no high/critical findings. A forced Expo downgrade remains
inappropriate. No commits or pushes were made for this follow-up audit.

Apply `supabase/migrations/202611170001_audit.sql` to existing pilot databases and
redeploy the maintenance function, including retention.ts. These changes are local;
no live database/service deployment or physical-device verification is claimed.

# Family pilot audit — 16 November 2026

## Verified locally

- TypeScript checks pass, including application entrypoint and iOS widget source.
- Four SQLite-backed queue tests pass: duplicate activation, local offline ending,
  retained failures/backoff, and isolation between accounts.
- Expo 58 Android and iOS JavaScript/Hermes bundle exports passed.
- Android prebuild succeeded; generated manifest registers the native SOS widget.
- Dependency audit after compatible fixes: 3 moderate findings in the Expo fingerprint /
  minimatch chain; no high or critical findings. Do not force-downgrade Expo to fix them.
- Graphify refreshed (SQL parsing unavailable because its optional SQL parser is absent).

## Fixes made during audit

- End SOS stops the local session before attempting network sync.
- Upload failures retain completed clips and no longer block all later queue events.
- Video upload is serialized; local copies survive retry and account switching.
- Location requests have a timeout so a stalled GPS request cannot block future polls.
- Camera can record muted when microphone access is denied.
- Original capture time is retained when an offline session is later synchronized.
- Private Storage and database row policies restrict reads to owners/accepted contacts.
- Privileged worker functions are restricted; worker endpoint requires its own secret.
- Environment files, recordings and generated native projects are excluded from Git.

## Required before family use

- Supply Supabase project settings and apply migration; disable public signup and create
  confirmed family accounts. These account operations were not available here.
- Run database access tests against local Supabase. Docker CLI exists but its daemon is
  stopped; database tests have not been executed. CI contains a database test job.
- Deploy/schedule the worker and configure FCM/APNs/EAS push credentials.
- Test recording, widget launches, permission loss, background location and recovery on
  physical Android and iPhone. iOS native generation was refused on this Windows host.
- Configure GitHub authentication to create and push the private repository.

## Known limits

Camera capture stops when its screen is hidden/backgrounded. Location cadence is
best effort and can stop after force-quit. Free cloud projects can pause. A local clip
copy interrupted before queue insertion may require manual recovery; ongoing capture
at process termination cannot be guaranteed. Storage quota failures remain queued;
there is no automatic disk-space cleanup of unsynced evidence. Signed playback URLs
can remain usable for up to 60 seconds after revocation. Push sends are retried and
may duplicate after a worker crash; provider acceptance is not device/human receipt.
Downloaded shared copies are outside Beacon access controls. Retention/deletion runs
only while the scheduled worker is configured. No automatic SMS or authority dispatch.

This is a private testing build; native device and live backend results remain open.
