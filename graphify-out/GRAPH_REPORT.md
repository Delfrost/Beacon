# Graph Report - beacon  (2026-12-24)

## Corpus Check
- 48 files · ~18,698 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 360 nodes · 614 edges · 38 communities (21 shown, 17 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 3 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `132e2c0a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- scripts
- supabase.ts
- expo
- HomeScreen.tsx
- session.test.cjs
- package.json
- withAndroidSosWidget.js
- with
- tsconfig.json
- PracticeScreen.tsx
- practice-smoke.cjs
- Beacon family pilot
- dependencies
- notifications.test.cjs
- practice.test.cjs
- retention.test.cjs
- recording.test.cjs
- background.test.cjs
- @expo/ui
- sms.ts
- expo
- expo-crypto
- PermissionSetup.tsx
- maintenance/index.ts
- expo-sqlite
- expo-status-bar@~58.0.5
- expo-task-manager
- expo-video
- expo-file-system
- react-native-url-polyfill
- react-native-gesture-handler
- react-native-safe-area-context
- react-native-screens@~4.30.1
- react-native-web@^0.21.4
- @react-navigation/native
- typescript

## God Nodes (most connected - your core abstractions)
1. `HomeScreen()` - 19 edges
2. `syncQueue()` - 14 edges
3. `expo` - 13 edges
4. `react` - 12 edges
5. `LiveApp()` - 11 edges
6. `PracticeScreen()` - 11 edges
7. `react-native` - 10 edges
8. `supabase` - 9 edges
9. `typescript` - 8 edges
10. `stopBackground()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `LiveApp()` --calls--> `FamilyScreen()`  [EXTRACTED]
  LiveApp.tsx → src/screens/FamilyScreen.tsx
- `App()` --calls--> `PracticeScreen()`  [EXTRACTED]
  App.tsx → src/screens/PracticeScreen.tsx
- `LiveApp()` --calls--> `useAuth()`  [EXTRACTED]
  LiveApp.tsx → src/hooks/useAuth.ts
- `LiveApp()` --calls--> `HomeScreen()`  [EXTRACTED]
  LiveApp.tsx → src/screens/HomeScreen.tsx
- `LiveApp()` --calls--> `LoginScreen()`  [EXTRACTED]
  LiveApp.tsx → src/screens/LoginScreen.tsx

## Import Cycles
- None detected.

## Communities (38 total, 17 thin omitted)

### Community 0 - "scripts"
Cohesion: 0.13
Nodes (14): devDependencies, node@^22.23.5, prettier@^3.10.1, @types/react@~19.3.0, scripts, android, ios, start (+6 more)

### Community 1 - "supabase.ts"
Cohesion: 0.13
Nodes (18): @react-native-async-storage/async-storage@^2.2.0, @react-navigation/native-stack@^7.6.2, @supabase/supabase-js@^2.119.0, react, react-native, @react-native-async-storage/async-storage, @react-navigation/native-stack, @supabase/supabase-js (+10 more)

### Community 2 - "expo"
Cohesion: 0.07
Nodes (29): backgroundColor, foregroundImage, adaptiveIcon, edgeToEdgeEnabled, package, predictiveBackGestureEnabled, expo, android (+21 more)

### Community 3 - "HomeScreen.tsx"
Cohesion: 0.12
Nodes (42): LiveApp(), PanicButton(), PermissionSetup(), useAuth(), HomeScreen(), styles, LoginScreen(), LOCATION_TASK (+34 more)

### Community 4 - "session.test.cjs"
Cohesion: 0.18
Nodes (7): assert, crypto, { DatabaseSync }, fs, { test }, ts, vm

### Community 5 - "package.json"
Cohesion: 0.18
Nodes (10): expo-sms@~58.0.3, react-native-webview@14.0.1, engines, node, main, name, private, version (+2 more)

### Community 6 - "withAndroidSosWidget.js"
Cohesion: 0.33
Nodes (3): fs, path, {
  withAndroidManifest,
  withDangerousMod,
}

### Community 7 - "with"
Cohesion: 0.14
Nodes (16): runs-on, steps, runs-on, steps, timeout-minutes, jobs, checks, database (+8 more)

### Community 8 - "tsconfig.json"
Cohesion: 0.33
Nodes (5): expo/tsconfig.base, compilerOptions, strict, extends, include

### Community 10 - "PracticeScreen.tsx"
Cohesion: 0.12
Nodes (23): App(), practiceMode, Action(), practiceRoles, PracticeScreen(), roles, SampleVideo(), styles (+15 more)

### Community 11 - "practice-smoke.cjs"
Cohesion: 0.15
Nodes (10): assert, fs, http, main(), evaluate(), send(), path, { setTimeout: pause } (+2 more)

### Community 12 - "Beacon family pilot"
Cohesion: 0.06
Nodes (28): Dummy-data implementation and release verification, Earlier implementation roadmap follow-up, Family pilot audit — 16 November 2026, Fixes made during audit, Follow-up audit — 17 November 2026, Known limits, Practice and pilot audit — 21 November 2026, Required before family use (+20 more)

### Community 13 - "dependencies"
Cohesion: 0.18
Nodes (11): dependencies, expo-camera@~58.0.14, expo-dev-client@~58.0.20, expo-sharing@~58.0.23, react@19.3.0, react-dom@19.3.0, react-native@0.88.1, expo-camera (+3 more)

### Community 14 - "notifications.test.cjs"
Cohesion: 0.18
Nodes (8): assert, job, { processNotificationJob }, { readFileSync }, { runInNewContext }, { sendAutomaticSms }, { test }, ts

### Community 15 - "practice.test.cjs"
Cohesion: 0.20
Nodes (8): assert, end, practice, { readFileSync }, { runInNewContext }, start, { test }, ts

### Community 16 - "retention.test.cjs"
Cohesion: 0.22
Nodes (6): assert, exportsObject, fs, { test }, ts, vm

### Community 17 - "recording.test.cjs"
Cohesion: 0.25
Nodes (6): assert, { readFileSync }, recording, { runInNewContext }, { test }, ts

### Community 18 - "background.test.cjs"
Cohesion: 0.25
Nodes (5): assert, { readFileSync }, { runInNewContext }, { test }, ts

### Community 19 - "@expo/ui"
Cohesion: 0.33
Nodes (4): @expo/ui@~58.0.28, expo-widgets@~58.0.28, @expo/ui, expo-widgets

### Community 23 - "PermissionSetup.tsx"
Cohesion: 0.40
Nodes (4): expo-location@~58.0.22, expo-notifications@~58.1.9, expo-location, expo-notifications

### Community 24 - "maintenance/index.ts"
Cohesion: 0.22
Nodes (6): db, Job, processNotificationJob(), PushMessage, PushTransport, purgeClaimed()

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 166 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `typescript` to `session.test.cjs`, `package.json`, `notifications.test.cjs`, `practice.test.cjs`, `retention.test.cjs`, `recording.test.cjs`, `background.test.cjs`?**
  _High betweenness centrality (0.215) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.13186813186813187 - nodes in this community are weakly interconnected._
- **Why does `dependencies` connect `dependencies` to `react-native-gesture-handler`, `supabase.ts`, `react-native-safe-area-context`, `react-native-screens@~4.30.1`, `react-native-web@^0.21.4`, `package.json`, `@react-navigation/native`, `@expo/ui`, `expo`, `expo-crypto`, `PermissionSetup.tsx`, `expo-sqlite`, `expo-status-bar@~58.0.5`, `expo-task-manager`, `expo-video`, `expo-file-system`, `react-native-url-polyfill`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Should `supabase.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1282051282051282 - nodes in this community are weakly interconnected._
- **Why does `react` connect `supabase.ts` to `HomeScreen.tsx`, `package.json`, `PracticeScreen.tsx`, `dependencies`, `PermissionSetup.tsx`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `expo` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._