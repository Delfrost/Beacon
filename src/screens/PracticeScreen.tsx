import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { VideoView, useVideoPlayer } from "expo-video";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  initialPracticeState,
  practiceTransition,
  visiblePracticeIncident,
  restorePracticeState,
  practiceNeedsSync,
  practiceSummary,
  practiceIncidentLink,
  type PracticeRole,
  type PracticeState,
} from "../services/practice";
import SosWidget from "../widgets/SosWidget";

const storageKey = "beacon-practice-v1";
const roles = {
  owner: "Owner",
  contact: "Family contact",
  unrelated: "Unrelated account",
} as const;
const practiceRoles = Object.keys(roles) as PracticeRole[];

function Action({
  label,
  onPress,
  selected,
  primary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        selected && styles.selected,
        primary && styles.primary,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.actionLabel, primary && styles.primaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SampleVideo() {
  const player = useVideoPlayer(require("../../assets/practice-clip.mp4"));
  return <VideoView player={player} nativeControls style={styles.video} />;
}

export default function PracticeScreen() {
  const current = useRef<PracticeState | null>(null);
  const saving = useRef(false);
  const [state, setState] = useState<PracticeState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<PracticeRole>("owner");
  const [playing, setPlaying] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showScenarios, setShowScenarios] = useState(false);
  const [widgetPending, setWidgetPending] = useState(false);
  const [pendingIncidentLink, setPendingIncidentLink] = useState<string | null>(
    null,
  );
  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(storageKey)
      .then(async (saved) => {
        if (!mounted) return;
        const restored = saved
          ? restorePracticeState(JSON.parse(saved) as PracticeState)
          : initialPracticeState;
        if (saved)
          await AsyncStorage.setItem(storageKey, JSON.stringify(restored));
        if (!mounted) return;
        current.current = restored;
        setState(current.current);
      })
      .catch(() => {
        if (mounted)
          setError("Could not open practice data. Reopen Beacon to retry.");
      });
    SosWidget.updateSnapshot({});
    const activate = (url: string | null | undefined) => {
      if (mounted && url === "beacon://sos") setWidgetPending(true);
      if (mounted && url?.startsWith("beacon://incident/"))
        setPendingIncidentLink(url);
    };
    void Linking.getInitialURL()
      .then(activate)
      .catch(() => {});
    const link = Linking.addEventListener("url", ({ url }) => activate(url));
    const app = AppState.addEventListener("change", (status) =>
      setForeground(status === "active"),
    );
    return () => {
      mounted = false;
      link.remove();
      app.remove();
    };
  }, []);

  const apply = useCallback(
    async (
      actor: PracticeRole,
      action: Parameters<typeof practiceTransition>[2],
    ) => {
      if (!current.current || saving.current) return;
      const next = practiceTransition(current.current, actor, action);
      if (next === current.current) return;
      saving.current = true;
      setBusy(true);
      setError("");
      try {
        await AsyncStorage.setItem(storageKey, JSON.stringify(next));
        current.current = next;
        setState(next);
      } catch {
        setError("Could not save the practice change. Try again.");
      } finally {
        saving.current = false;
        setBusy(false);
      }
    },
    [],
  );

  const start = useCallback(() => {
    if (current.current?.incident?.interrupted)
      return apply("owner", { type: "resume" });
    return apply("owner", {
      type: "start",
      id: randomUUID(),
      at: Date.now() + (current.current?.clockOffset ?? 0),
    });
  }, [apply]);

  useEffect(() => {
    if (!state || busy || !foreground || !widgetPending) return;
    setPlaying(null);
    setShowExport(false);
    setRole("owner");
    setWidgetPending(false);
    void start();
  }, [state, busy, foreground, widgetPending, start]);

  useEffect(() => {
    if (!state || !pendingIncidentLink || !foreground) return;
    setPlaying(null);
    setShowExport(false);
    if (practiceIncidentLink(state, "contact", pendingIncidentLink)) {
      setRole("contact");
      setError("");
    } else {
      setError("Test incident link unavailable to this account.");
    }
    setPendingIncidentLink(null);
  }, [state, pendingIncidentLink, foreground]);

  const incident = state && visiblePracticeIncident(state, role);
  const needsSync = incident && practiceNeedsSync(incident);
  const latest = incident?.locations.at(-1);
  const clock = Date.now() + (state?.clockOffset ?? 0);
  const owner = role === "owner";
  const grant = state?.invitation;
  const switchRole = (next: PracticeRole) => {
    setPlaying(null);
    setShowExport(false);
    setRole(next);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.product}>Beacon</Text>
            <Text style={styles.badge}>Practice mode</Text>
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Family SOS drill
          </Text>
          <Text style={styles.body}>
            Fictional location and sample video. All actions stay on this
            device. No alerts are sent.
          </Text>
          {!!error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
          {!state && !error && (
            <Text style={styles.body}>Opening practice data…</Text>
          )}
          {state && (
            <>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.heading}>
                  Test account
                </Text>
                <View style={styles.actions}>
                  {practiceRoles.map((item) => (
                    <Action
                      key={item}
                      label={roles[item]}
                      selected={role === item}
                      disabled={busy}
                      onPress={() => switchRole(item)}
                    />
                  ))}
                </View>
                {role !== "unrelated" && (
                  <Text accessibilityLiveRegion="polite" style={styles.body}>
                    {grant === "accepted"
                      ? "Family contact has access."
                      : grant === "pending"
                        ? "Family invitation is pending."
                        : "Family contact access is revoked."}
                  </Text>
                )}
                {owner && (
                  <Action
                    label={
                      grant === "revoked"
                        ? "Invite family contact"
                        : "Revoke family access"
                    }
                    disabled={busy}
                    onPress={() =>
                      void apply(role, {
                        type: grant === "revoked" ? "invite" : "revoke",
                      })
                    }
                  />
                )}
                {role === "contact" && grant === "pending" && (
                  <Action
                    label="Accept invitation"
                    disabled={busy}
                    onPress={() => void apply(role, { type: "accept" })}
                  />
                )}
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.heading}>
                  Test incident
                </Text>
                {owner && (
                  <View style={{ gap: 8 }}>
                    <Action
                      label={
                        state.online
                          ? "Simulate going offline"
                          : "Simulate reconnection"
                      }
                      disabled={busy}
                      onPress={() =>
                        void apply(role, {
                          type: "setConnection",
                          online: !state.online,
                        })
                      }
                    />
                    {needsSync && (
                      <Action
                        label="Sync now"
                        disabled={busy || !state.online}
                        onPress={() => void apply(role, { type: "sync" })}
                      />
                    )}
                    <Action
                      label={
                        showScenarios
                          ? "Hide test scenarios"
                          : "Show test scenarios"
                      }
                      onPress={() => setShowScenarios(!showScenarios)}
                    />
                    {showScenarios && (
                      <View style={{ gap: 8 }}>
                        {(["location", "camera", "microphone"] as const).map(
                          (permission) => (
                            <Action
                              key={permission}
                              label={`${permission}: ${state.permissions[permission] ? "allowed" : "denied"} (toggle)`}
                              disabled={busy}
                              onPress={() =>
                                void apply(role, {
                                  type: "permission",
                                  permission,
                                })
                              }
                            />
                          ),
                        )}
                        <Action
                          label={
                            state.storageFull
                              ? "Restore test storage"
                              : "Simulate storage full"
                          }
                          disabled={busy}
                          onPress={() => void apply(role, { type: "storage" })}
                        />
                        <Action
                          label={
                            state.uploadFailure
                              ? "Restore test upload service"
                              : "Simulate upload failure"
                          }
                          disabled={busy}
                          onPress={() =>
                            void apply(role, { type: "uploadFailure" })
                          }
                        />
                        <Action
                          label="Advance test clock by 5 minutes"
                          disabled={busy}
                          onPress={() =>
                            void apply(role, { type: "advanceClock" })
                          }
                        />
                      </View>
                    )}
                  </View>
                )}
                {incident ? (
                  <>
                    <Text accessibilityLiveRegion="polite" style={styles.body}>
                      {incident.endedAt === null
                        ? incident.interrupted
                          ? "Interrupted test SOS"
                          : "Active test SOS"
                        : "Test SOS ended"}
                      {owner &&
                        (needsSync
                          ? " · Changes queued"
                          : " · Simulated sync complete")}
                    </Text>
                    <Text selectable style={styles.body}>
                      Test ID {incident.id}
                    </Text>
                    {latest ? (
                      <>
                        <Text style={styles.body}>
                          Fictional location {latest.latitude.toFixed(5)},{" "}
                          {latest.longitude.toFixed(5)} · {latest.accuracy} m
                          accuracy
                        </Text>
                        <Text style={styles.body}>
                          Updated{" "}
                          {Math.max(0, Math.floor((clock - latest.at) / 1000))}{" "}
                          seconds ago · {incident.locations.length} location
                          samples
                        </Text>
                        {incident.locations.slice(-5).map((sample) => (
                          <Text key={sample.id} style={styles.body}>
                            {new Date(sample.at).toLocaleTimeString()} ·{" "}
                            {sample.latitude.toFixed(5)},{" "}
                            {sample.longitude.toFixed(5)}
                            {owner && !sample.synced ? " · queued" : ""}
                          </Text>
                        ))}
                      </>
                    ) : (
                      <Text style={styles.body}>
                        No location sample available.
                      </Text>
                    )}
                    <Text style={styles.body}>
                      Start alert {incident.delivery.replace("_", " ")}
                      {incident.endDelivery
                        ? ` · End alert ${incident.endDelivery.replace("_", " ")}`
                        : ""}
                    </Text>
                    {owner && (
                      <>
                        {incident.delivery === "provider_accepted" && (
                          <Action
                            label="Open simulated family alert"
                            onPress={() =>
                              setPendingIncidentLink(
                                "beacon://incident/" + incident.id,
                              )
                            }
                          />
                        )}
                        {state.storageFull && (
                          <Text style={styles.error}>
                            Test storage full. Capture paused.
                          </Text>
                        )}
                        {state.uploadFailure && (
                          <Text style={styles.error}>
                            Test upload service unavailable. Local clips
                            retained.
                          </Text>
                        )}
                        {incident.endedAt === null && (
                          <>
                            <Action
                              label={
                                incident.interrupted
                                  ? "Resume test capture"
                                  : "Simulate recording interruption"
                              }
                              disabled={busy}
                              onPress={() =>
                                void apply(role, {
                                  type: incident.interrupted
                                    ? "resume"
                                    : "interrupt",
                                })
                              }
                            />
                            <Action
                              label="Capture test location and clip"
                              disabled={busy || incident.interrupted}
                              onPress={() =>
                                void apply(role, { type: "capture", at: clock })
                              }
                            />
                          </>
                        )}
                        <Action
                          label="Simulate start push accepted"
                          disabled={
                            busy ||
                            !state.online ||
                            !incident.synced ||
                            grant !== "accepted"
                          }
                          onPress={() =>
                            void apply(role, {
                              type: "delivery",
                              event: "start",
                              status: "provider_accepted",
                            })
                          }
                        />
                        <Action
                          label="Simulate start push failed"
                          disabled={
                            busy ||
                            !state.online ||
                            !incident.synced ||
                            grant !== "accepted"
                          }
                          onPress={() =>
                            void apply(role, {
                              type: "delivery",
                              event: "start",
                              status: "failed",
                            })
                          }
                        />
                        {incident.syncedEnd && (
                          <>
                            <Action
                              label="Simulate end push accepted"
                              disabled={
                                busy || !state.online || grant !== "accepted"
                              }
                              onPress={() =>
                                void apply(role, {
                                  type: "delivery",
                                  event: "end",
                                  status: "provider_accepted",
                                })
                              }
                            />
                            <Action
                              label="Simulate end push failed"
                              disabled={
                                busy || !state.online || grant !== "accepted"
                              }
                              onPress={() =>
                                void apply(role, {
                                  type: "delivery",
                                  event: "end",
                                  status: "failed",
                                })
                              }
                            />
                          </>
                        )}
                      </>
                    )}
                    {incident.clips.map((clip, index) => (
                      <View key={clip.id} style={{ gap: 6 }}>
                        <Text style={styles.body}>
                          Test clip {index + 1} ·{" "}
                          {new Date(clip.at).toLocaleTimeString()} ·{" "}
                          {clip.muted ? "muted" : "audio simulated"} ·{" "}
                          {clip.synced ? "synced" : "local, queued"}
                        </Text>
                        <Action
                          label={
                            playing === clip.id
                              ? "Hide sample clip"
                              : `Show sample clip ${index + 1}`
                          }
                          onPress={() =>
                            setPlaying(playing === clip.id ? null : clip.id)
                          }
                        />
                        {playing === clip.id && <SampleVideo />}
                      </View>
                    ))}
                    <Action
                      label={
                        showExport
                          ? "Hide incident summary"
                          : "View incident export"
                      }
                      onPress={() => setShowExport(!showExport)}
                    />
                    {showExport && (
                      <Text selectable style={styles.body}>
                        {practiceSummary(state, role)}
                      </Text>
                    )}
                    {owner && (
                      <>
                        <Action
                          label={
                            incident.keep ? "Remove keep" : "Keep test incident"
                          }
                          disabled={busy}
                          onPress={() => void apply(role, { type: "keep" })}
                        />
                        {incident.endedAt !== null && (
                          <>
                            <Action
                              label="Simulate 30-day expiry"
                              disabled={busy || !!needsSync || incident.keep}
                              onPress={() => {
                                setPlaying(null);
                                setShowExport(false);
                                void apply(role, {
                                  type: "expire",
                                  at: incident.startedAt + 30 * 86400000,
                                });
                              }}
                            />
                            <Action
                              label="Delete ended test incident"
                              disabled={busy || !!needsSync}
                              onPress={() => {
                                setPlaying(null);
                                setShowExport(false);
                                void apply(role, { type: "delete" });
                              }}
                            />
                          </>
                        )}
                      </>
                    )}
                    {incident.seenAt !== null && (
                      <Text
                        accessibilityLiveRegion="polite"
                        style={styles.body}
                      >
                        Family contact acknowledged this test at{" "}
                        {new Date(incident.seenAt).toLocaleTimeString()}.
                      </Text>
                    )}
                    {role === "contact" && incident.seenAt === null && (
                      <Action
                        label="I've seen this"
                        disabled={busy || !state.online}
                        onPress={() =>
                          void apply(role, {
                            type: "acknowledge",
                            at: clock,
                          })
                        }
                      />
                    )}
                  </>
                ) : (
                  <Text accessibilityLiveRegion="polite" style={styles.body}>
                    {owner
                      ? "Start a test SOS to create a practice incident."
                      : role === "contact" && grant === "accepted"
                        ? "No synced test incident yet."
                        : "This account has no incident access."}
                  </Text>
                )}
                {owner &&
                  (incident && incident.endedAt === null ? (
                    <Action
                      primary
                      label="End test SOS"
                      disabled={busy}
                      onPress={() =>
                        void apply(role, { type: "end", at: clock })
                      }
                    />
                  ) : (
                    <Action
                      primary
                      label="Start test SOS"
                      disabled={busy || !!needsSync}
                      onPress={() => {
                        setPlaying(null);
                        setShowExport(false);
                        void start();
                      }}
                    />
                  ))}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff6f6" },
  content: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  product: { color: "#5b1a24", fontSize: 21, fontWeight: "700" },
  badge: {
    color: "#831926",
    backgroundColor: "#fce3e5",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 5,
    fontSize: 14,
    fontWeight: "600",
  },
  title: { color: "#0f172a", fontSize: 34, fontWeight: "700" },
  heading: { color: "#0f172a", fontSize: 20, fontWeight: "700" },
  body: { color: "#334155", fontSize: 16, lineHeight: 24 },
  error: { color: "#a81725", fontSize: 16 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ead4d6",
    padding: 16,
    gap: 12,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#939dab",
  },
  selected: { backgroundColor: "#eef4ff", borderColor: "#2455a0" },
  primary: { backgroundColor: "#a81725", borderColor: "#a81725" },
  primaryLabel: { color: "#fff" },
  actionLabel: {
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  dimmed: { opacity: 0.55 },
  video: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#0f172a" },
});
