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
