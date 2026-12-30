# Beacon private family pilot — implementation plan

## Target release

Four invited family members can start and end a private SOS, share recent location
and foreground video segments with accepted trusted contacts, and receive and
acknowledge alerts. Each person controls access to their incidents and can keep,
delete or export recordings. Android and iOS widgets open the same SOS action.

Practice incidents use fictional accounts, coordinates, video and delivery outcomes.
Complete the dummy-data milestones before configuring Supabase through Docker.
Retain the existing Firebase project and its data.

## Current baseline

| Area | Current status |
| --- | --- |
| App foundation | Expo/TypeScript source, development build profiles and CI workflow exist. |
| Practice mode | Browser and native entry points support a local single-incident drill, multiple location and clip samples, simulated permission and storage failures, interruption, role switching, push outcomes, invitation and revocation, offline replay, and expiry. |
| SOS and recording | Stable IDs, SQLite outbox, local lifecycle recovery, offline ending, retry backoff, permission setup, foreground/background location, and serialized recording are implemented. Physical-device validation is incomplete. |
| Family and alerts | Sign-in, contact invitations, incident viewer, acknowledgement, clip export, private storage policies and notification/retention worker exist in source. |
| Backend and builds | Supabase migrations and SQL tests exist. Database deployment, policy execution, push delivery and signed physical-device builds are pending. |
| Verification | TypeScript and 30 automated tests pass, covering queue recovery, capture, dummy access, delivery and retention. See AUDIT.md for bundle and browser results. |

See [AUDIT.md](AUDIT.md) for the detailed findings and previous verification.

## Execution order

### 1. Reliable SOS and dummy-data regression tests

- [x] Establish the baseline by running type checking and existing tests.
- [x] Keep the outbox retry loop at application level, including while viewing
  family incidents. Add pending recording counts and immediate owner-scoped retry.
- [x] Persist session lifecycle states (starting, active, ending, ended,
  interrupted) and recover interrupted sessions after restart. Keep session,
  capture, synchronization and delivery state independent.
- [x] Centralize activation for the SOS button and both widget deep links.
  Make duplicate taps idempotent, start before permission requests, and make
  end/restart safe if a permission request or recording is still in progress.
- [x] Exercise the actual session/outbox logic with fake authentication,
  a fake upload transport and deterministic location/clip fixtures. Extend
  practice mode with repeatable scenarios for failed uploads and interruption.

**Checkpoint:** duplicate starts, owner changes, network failures, ending before
initial sync, manual retry and restart preserve the right local session and files.

Local lifecycle, retry, capture-time ordering and restart tests exercise the
existing on-device queue through fake authentication and transport. Native
widget and permission behavior remains part of the physical-device checkpoint.

### 2. Permissions, recording and native widgets

- [x] Build first-run permission setup with individual location, camera,
  microphone and notification states and clear degraded behavior on denial.
- [x] Keep one foreground recorder at a time. Preserve completed segments and
  their capture timestamps through navigation, locking, calls and restarts.
- [x] Monitor free local storage and distinguish recording failure, paused
  capture, queued upload and remote quota errors. Keep unsynchronized evidence.
- [x] Add a dummy location trail, last update age/accuracy, and multiple
  sample clips to the practice incident viewer. Simulate stale location,
  interrupted capture, denied permissions and storage exhaustion.
- [ ] Verify Android/iOS widget activation, app foregrounding and device
  permission behavior with development builds as signing/tooling becomes available.

**Checkpoint:** practice scenarios and automated service tests pass with no
external services. Native hardware behavior has a separate device-test checklist.

### 3. Family access, alerts and evidence handling with fixtures

- [x] Exercise owner, accepted contact, pending contact, revoked contact and
  unrelated accounts against dummy incident data. Check that revoked access
  clears cached location and clip playback.
- [x] Exercise simulated notification queued, provider-accepted, failed
  and contact-acknowledged statuses and incident-link navigation.
- [x] Add worker tests for retry, contact revocation at send time and
  per-device push failures. Add a disabled-by-default SMS provider contract with
  mocked delivery tests while retaining the user-confirmed SMS composer.
- [x] Complete dummy viewer tests for location freshness, clip playback, summary export,
  owner-only keep/delete and 30-day retention.

**Checkpoint:** family drill runs end to end using dummy data. Review the
dummy-data results before moving to local backend integration.

The push worker accepts a fake transport for unit testing. Real storage
authorization, signed URL expiry, push receipts and retention enforcement
remain integration checks in phases 4 and 5.

### 4. Deferred — local Supabase on Docker

- [ ] Confirm available disk space and install/start the Supabase CLI/Docker
  environment when needed. Keep the existing migrations as the schema baseline.
- [ ] Start the local stack, apply migrations, create fictional accounts,
  seed incidents and configure the app with local public credentials.
- [ ] Run `supabase test db` and expand policy coverage for location, clip
  metadata, private storage, invitations, revocation, acknowledgements,
  owner-only retention/deletion and worker privileges. Test replay of queued
  events and expired signed playback access.
- [ ] Run the maintenance worker against local data with fake push and SMS
  providers. Confirm retry, deletion and retention behavior.
- [ ] Re-run the complete family drill using the app's live API code with
  local test accounts. Document a repeatable startup and shutdown procedure.

**Checkpoint:** two approved accounts can exchange dummy incidents through the
actual backend. Pending, revoked and unrelated accounts are denied.

### 5. Physical-device pilot and private release

The local verification work is tracked in AUDIT.md. The release requires the
deferred backend, signed builds, devices, configured push credentials and
authorized access to the private repository.

- [x] Pass type checking, the complete dummy-data browser drill, automated
  fixture tests, and Expo web, Android and iOS bundle export.
- [x] Refresh Graphify and record local results and known limits in AUDIT.md.
- [ ] Verify compatible dependencies and run the approved npm dependency audit.
  Record outstanding findings and their disposition.
- [ ] Configure private GitHub repository access and CI. Review changes and
  secrets before publishing and preserve local commit history.
- [ ] Build and sign Android and iOS development clients with available
  Android tooling and Apple build/signing access. Verify FCM/APNs and Expo push.
- [ ] Configure the pilot Supabase environment, private storage and scheduled
  worker. Verify the current service limits before enabling any paid service.
- [ ] Test two real family devices with clearly marked test incidents:
  widgets, offline activation/end, GPS denial, background location, app
  termination, recording interruption, quota failure, push acknowledgement,
  playback, export and revocation.
- [ ] Record physical-device results, delivery delays and known device/platform
  limits. Update AUDIT.md with reproducible results.
- [ ] Admit the four family accounts only after the security, device and
  failure-handling checkpoints pass.

**Checkpoint:** the private pilot works on real devices and all remaining
limitations are documented for the family.

## Scope and constraints

- Practice and automated tests precede Docker and real accounts. Existing SQLite
  outbox tests use an in-memory fixture and require no database server.
- Keep uploaded clips private, default to 30-day retention, and retain queued
  local evidence until both upload and metadata are confirmed.
- Keep the user-controlled 112 dialer available in the live app. Automated
  SMS, official authority dispatch and live streaming remain future work.
- Signed native builds, actual notification delivery and access-policy enforcement
  require the corresponding device and service tests. Bundle exports and practice
  role switching validate only the local behavior they exercise.
- The current dependency audit requires permission to submit dependency
  metadata to the public npm registry. GitHub publication and service accounts
  require their respective authorized access.

## Development checks

From the app directory, run `npm run typecheck`, `npm test`, and
`npm run web -- --localhost`. Run relevant device and integration checks
at their milestones. Update the checklist after each verified change.

For the optional browser end-to-end test, export the web build with
`npx expo export --platform web --output-dir .validation-pilot/export`
and run `node scripts/practice-smoke.cjs`. The script uses a temporary local
HTTP server and headless Microsoft Edge. Set `BEACON_BROWSER` to an alternate
Chromium browser executable if needed.

## Physical-device acceptance checklist

| Scenario | Expected result |
| --- | --- |
| Launcher widget while app is closed, locked or already open | Unlock when required, activate once after foregrounding, and preserve the same incident ID on repeated taps. |
| Denied location, camera or microphone | SOS starts, missing location or video is shown, and muted video remains available when permitted. |
| Call, background or lock during recording | Foreground recording pauses. Completed clips remain queued, and capture resumes without overlapping instances. |
| App process termination and relaunch | Open SOS is shown as interrupted with explicit resume and end actions. Queued clips retain IDs and capture times. |
| Offline start, end and reconnection | End stops local collection immediately. Queued changes replay in dependency order. |
| Local or remote storage limit | Recording pauses for low local space. Completed unsynced clips remain on-device through upload failures. |
| Two-device alert and revocation | Accepted contact opens the correct incident and acknowledges it. Revoked and unrelated users lose access. |
| Signed playback, export and retention | Authenticated clip links expire. Authorized users export clips, and only the owner keeps or deletes incidents. |

Record the device model, OS version, build identifier, scenario, result and
observed delivery or sync delay for each physical run. Use dummy incidents
until the access-policy and device checkpoints pass.
