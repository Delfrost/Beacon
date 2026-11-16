# Beacon family pilot

Private React Native / Expo 58 app: SOS activation, background location when allowed,
foreground recording, durable SQLite retry queue, Supabase private clips, trusted
contacts, map, clip playback/export, push worker, and Android/iOS home-screen widgets.

## Configure

1. Use Node 22.13+ (project-local Node is installed for npm scripts). Run `npm ci`.
2. Create a free Supabase project. Run `supabase/migrations/202611160001_family.sql`
   in its SQL editor. Do not run against an unrelated database. Firebase is no longer
   used; existing Firebase data is left intact and is not migrated.
3. Disable public sign-ups in Supabase Auth. Create each pilot account through the
   dashboard with a password and confirmed email (or complete the invitation flow). Users must
   have confirmed emails before trusted-contact invitations work.
4. Copy `.env.example` to `.env` and supply the project URL and publishable anon key.
   Never place the service-role key in the mobile app. Restart Metro after changes.
5. Deploy `supabase/functions/maintenance` with Supabase CLI. Set `WORKER_SECRET` to a
   random server-only secret. Schedule a server-side POST once a minute with
   `Authorization: Bearer <WORKER_SECRET>`. When using this secret authentication,
   deploy with `supabase functions deploy maintenance --no-verify-jwt`; the function
   rejects missing/wrong worker secrets itself. Enable Supabase Cron/pg_net or use a
   private scheduler. Without this schedule, push delivery and deletion do not run.
6. Configure an Expo/EAS project, set `EXPO_PUBLIC_EAS_PROJECT_ID`, configure Android
   FCM and iOS APNs credentials, and build with `eas build --profile development`.
   On each family device, use Family > Enable push notifications.
7. Invite and accept trusted contacts from Family. The connection is directional:
   inviting someone authorizes them to view YOUR incidents. Invite each other if
   both people need to see each other's incidents.

## Run and verify

`npm run start`, `npm run typecheck`, `npm test`.
Use development builds, not Expo Go, for native widgets/background tasks.
Android: add Beacon SOS through the launcher widget picker. iOS: add Beacon SOS from
its widget gallery. Both open `beacon://sos`; unlocking may be required. Opening the
app launches the SOS; camera/microphone permissions may still require interaction.
The map polls every ten seconds; device location requests target thirty seconds.
OS scheduling, battery restrictions, force-stop and network conditions can delay them.

Install Supabase CLI and start Docker to run `supabase start` and `supabase test db`.
The SQL access tests require the migration above in the local database.

## Data and free-tier limits

Completed video segments are copied to app documents before entering the upload
queue. Uploads are serialized, retry with backoff, and remain local on failure.
Maximum segment size is 40 MiB; bucket maximum is 50 MiB. Storage exhaustion leaves
clips queued on device. No end-to-end encryption or unlimited storage is claimed.
Signed playback URLs expire after 60 seconds; an already issued URL may remain valid
until expiry after a contact is revoked. Exporting a recording creates a shareable
copy outside Beacon's access controls.

Ended incidents expire after 30 days from creation unless kept. Owner deletion is
queued for the server worker. Active/interrupted incidents must be ended by their
owner before normal expiration. Push provider acceptance is not human receipt.
The recipient uses “I've seen this” for acknowledgement.

SMS uses a user-confirmed composer; automatic SMS is not enabled. No police API is
configured and authorities are never automatically notified. Call 112 through the
dialer for emergency services. Video records only while the app's camera is visible.
Free Supabase projects may pause and cannot provide emergency-service availability.
Apple signing/distribution may require a paid Apple Developer account.

## Paid upgrade path

Supabase Pro provides a larger storage allowance and avoids free-project pausing;
review current quotas before enabling billing. Automatic SMS requires an Indian SMS
provider with the applicable sender/template setup. Add it on the server alongside
push, with rate limits and delivery callbacks. Official authority dispatch requires
an authorized integration; do not send test requests to emergency telephone numbers.

## GitHub

Publish as a new private repository once GitHub authentication is available:
`gh repo create Beacon --private --source=. --remote=origin --push`.
Review staged files before publishing; `.env`, recordings and native build outputs
are ignored. No GitHub remote or authenticated CLI was present during implementation.
