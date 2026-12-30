import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Button,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import { useAuth } from "../hooks/useAuth";
import {
  currentSession,
  recoverSession,
  sessionState,
  type SessionState,
  queueStatus,
  syncQueue,
} from "../services/session";
import { stopBackground } from "../services/background";
import * as FS from "expo-file-system/legacy";
import PermissionSetup from "../components/PermissionSetup";
import {
  serializeRecording,
  maxClipBytes,
  minimumRecordingFreeBytes,
} from "../services/recording";
import PanicButton from "../components/PanicButton";
import { getCurrentLocation } from "../services/locationService";
import {
  finishSos,
  saveLocation,
  saveRecording,
  startSos,
} from "../services/sosService";

export default function HomeScreen({
  widgetPending,
  onWidgetHandled,
}: {
  widgetPending?: boolean;
  onWidgetHandled?: () => void;
} = {}) {
  const { user } = useAuth();
  const camera = useRef<CameraView>(null);
  const active = useRef(false);
  const ending = useRef(false);
  const locating = useRef(false);
  const [alertId, setAlertId] = useState<string | null>(null);
  const [lifecycle, setLifecycle] = useState<SessionState>("ended");
  useEffect(() => {
    if (user) {
      const id = recoverSession(user.id);
      const state = id ? sessionState(user.id, id) : "ended";
      setAlertId(id);
      setLifecycle(state ?? "ended");
      active.current = state === "active" || state === "starting";
      if (state === "interrupted") {
        setRecordingStatus("Recording was interrupted. Resume or end the SOS.");
        void stopBackground().catch(() => {});
      }
    }
  }, [user?.id]);
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const [microphonePermission, requestMicrophone] = useMicrophonePermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );
  const [locationStatus, setLocationStatus] = useState("");
  const [recordingStatus, setRecordingStatus] = useState("");
  const [cloudStatus, setCloudStatus] = useState("");
  const [pending, setPending] = useState<ReturnType<typeof queueStatus>>([]);
  const [retrying, setRetrying] = useState(false);
  const [recordAttempt, setRecordAttempt] = useState(0);
  const [recordingCanRetry, setRecordingCanRetry] = useState(false);

  const refreshPending = useCallback(() => {
    try {
      setPending(user ? queueStatus(user.id) : []);
    } catch {
      setCloudStatus("Could not read pending sync items.");
    }
  }, [user?.id]);

  useEffect(() => {
    refreshPending();
    const timer = setInterval(refreshPending, 5000);
    return () => clearInterval(timer);
  }, [refreshPending]);

  const retryPending = async () => {
    if (!user || retrying) return;
    setRetrying(true);
    setCloudStatus("Retrying pending sync items…");
    try {
      await syncQueue(user.id);
      setCloudStatus("Sync attempted.");
    } catch {
      setCloudStatus("Sync unavailable; data remains queued.");
    } finally {
      refreshPending();
      setRetrying(false);
    }
  };

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      const isForeground = state === "active";
      if (!isForeground) {
        camera.current?.stopRecording();
        setCameraReady(false);
        if (active.current)
          setRecordingStatus(
            "Recording paused while the app is in the background.",
          );
      }
      setForeground(isForeground);
    });
    return () => listener.remove();
  }, []);

  const begin = () => {
    if (ending.current || active.current || !user) return;
    try {
      const session = startSos(user.id);
      active.current = true;
      setAlertId(session.id);
      setLifecycle("active");
      setRecordingStatus("");
      setRecordingCanRetry(false);
      refreshPending();
      setCloudStatus("Saving alert to database…");
      void session.background.catch((e) => setLocationStatus(String(e)));
      session.saved
        .then(() =>
          setCloudStatus("Sync attempted. View delivery status in Family."),
        )
        .catch(() =>
          setCloudStatus(
            "Alert could not be saved. Contacts and authorities have not been notified.",
          ),
        );
      if (!cameraPermission?.granted)
        setRecordingStatus(
          "Camera permission unavailable. Enable it to record.",
        );
    } catch (error) {
      Alert.alert("Could not start SOS", String(error));
    }
  };

  useEffect(() => {
    if (!widgetPending || !foreground || !user || ending.current) return;
    begin();
    onWidgetHandled?.();
  }, [widgetPending, foreground, user?.id, lifecycle]);

  useEffect(() => {
    if (!alertId || lifecycle !== "active" || !foreground) return;
    let cancelled = false;
    const update = async () => {
      if (locating.current) return;
      locating.current = true;
      try {
        const location = await getCurrentLocation();
        if (cancelled) return;
        setLocationStatus("Saving location…");
        await saveLocation(
          alertId,
          location.latitude,
          location.longitude,
          location.timestamp,
          location.accuracy,
        );
        if (!cancelled)
          setLocationStatus(
            `Location queued at ${new Date(location.timestamp).toLocaleTimeString()} · accuracy ${location.accuracy === null ? "unknown" : Math.round(location.accuracy) + " m"}`,
          );
      } catch {
        if (!cancelled)
          setLocationStatus(
            "Location unavailable or not saved. Check permission and connectivity.",
          );
      } finally {
        locating.current = false;
      }
    };
    void update();
    const timer = setInterval(update, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [alertId, lifecycle, foreground]);

  useEffect(() => {
    if (
      !alertId ||
      lifecycle !== "active" ||
      !user ||
      !foreground ||
      !cameraReady ||
      !cameraPermission?.granted
    )
      return;
    let cancelled = false;
    const record = async () => {
      try {
        while (
          !cancelled &&
          active.current &&
          AppState.currentState === "active"
        ) {
          if (
            (await FS.getFreeDiskStorageAsync()) < minimumRecordingFreeBytes
          ) {
            if (!cancelled) {
              setRecordingCanRetry(true);
              setRecordingStatus(
                "Storage is low. Recording paused; free space and retry.",
              );
            }
            return;
          }
          if (cancelled || !active.current || !camera.current) return;
          setRecordingCanRetry(false);
          setRecordingStatus(
            `Recording video${microphonePermission?.granted ? " and audio" : " (muted)"}…`,
          );
          const capturedAt = Date.now();
          const result = await camera.current.recordAsync({
            maxDuration: 30,
            maxFileSize: maxClipBytes,
          });
          if (!result?.uri) {
            if (!cancelled) {
              setRecordingCanRetry(true);
              setRecordingStatus(
                "Recording stopped unexpectedly. Retry recording.",
              );
            }
            return;
          }
          const status = await saveRecording(
            user.id,
            alertId,
            result.uri,
            capturedAt,
          );
          refreshPending();
          if (!cancelled) setRecordingStatus(status);
        }
      } catch {
        if (!cancelled) {
          setRecordingCanRetry(true);
          setRecordingStatus(
            "Recording or local save failed. Check device storage and retry.",
          );
        }
      }
    };
    void serializeRecording(record);
    return () => {
      cancelled = true;
      camera.current?.stopRecording();
    };
  }, [
    alertId,
    lifecycle,
    recordAttempt,
    cameraReady,
    foreground,
    cameraPermission?.granted,
    microphonePermission?.granted,
    user?.id,
  ]);

  const end = () => {
    if (!alertId) return;
    Alert.alert("End SOS?", "Location updates and recording will stop.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "End SOS",
        style: "destructive",
        onPress: () => {
          if (!user || ending.current) return;
          ending.current = true;
          active.current = false;
          setLifecycle("ending");
          camera.current?.stopRecording();
          void finishSos(user.id, alertId)
            .catch(() =>
              setLocationStatus(
                "Could not finish SOS cleanly. Check device status.",
              ),
            )
            .finally(() => {
              ending.current = false;
              const remaining = currentSession(user.id);
              setAlertId(remaining);
              const state = remaining
                ? sessionState(user.id, remaining)
                : "ended";
              active.current = state === "active" || state === "starting";
              setLifecycle(state ?? "ended");
              setCameraReady(false);
              refreshPending();
            });
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {alertId ? `SOS session ${lifecycle}` : "Start an SOS session"}
      </Text>
      {!alertId && <PanicButton onPress={begin} />}
      {!alertId && (
        <PermissionSetup
          cameraPermission={cameraPermission?.granted ?? false}
          microphonePermission={microphonePermission?.granted ?? false}
          requestCamera={requestCamera}
          requestMicrophone={requestMicrophone}
        />
      )}
      {lifecycle === "interrupted" && (
        <Button title="Resume SOS" onPress={begin} />
      )}
      {alertId && lifecycle === "active" && !cameraPermission?.granted && (
        <Button
          title="Enable SOS camera"
          onPress={() => {
            void requestCamera()
              .then(async (permission) => {
                if (
                  permission.granted &&
                  active.current &&
                  !microphonePermission?.granted
                )
                  await requestMicrophone();
              })
              .catch(() =>
                setRecordingStatus(
                  "Permission request unavailable. Check device settings.",
                ),
              );
          }}
        />
      )}
      {alertId &&
        lifecycle === "active" &&
        foreground &&
        cameraPermission?.granted && (
          <CameraView
            ref={camera}
            style={styles.camera}
            facing="back"
            mode="video"
            mute={!microphonePermission?.granted}
            onCameraReady={() => setCameraReady(true)}
          />
        )}
      {!!cloudStatus && <Text style={styles.note}>{cloudStatus}</Text>}
      <Text style={styles.note} accessibilityLiveRegion="polite">
        {pending.length} pending sync items ·{" "}
        {pending.filter((job) => job.kind === "clip").length} pending recordings
        {pending.some((job) => job.error) ? " · Retry needed" : ""}
      </Text>
      {pending.length > 0 && (
        <Button
          title={retrying ? "Retrying…" : "Retry pending uploads and sync"}
          disabled={retrying}
          onPress={() => void retryPending()}
        />
      )}
      {pending.some(
        (job) =>
          job.kind === "clip" &&
          /remote upload failed:.*(?:quota|storage limit|insufficient storage)/i.test(
            job.error ?? "",
          ),
      ) && (
        <Text style={styles.note}>
          Remote storage limit reached. Local recordings remain queued.
        </Text>
      )}
      {!!locationStatus && <Text style={styles.note}>{locationStatus}</Text>}
      {!!recordingStatus && <Text style={styles.note}>{recordingStatus}</Text>}
      {alertId &&
        lifecycle === "active" &&
        foreground &&
        recordingCanRetry &&
        cameraPermission?.granted && (
          <Button
            title="Retry recording"
            onPress={() => {
              setRecordingCanRetry(false);
              setRecordAttempt((n) => n + 1);
            }}
          />
        )}
      {alertId && (
        <>
          <Text style={styles.note}>
            Keep the app open: recording and location updates can stop in the
            background.
          </Text>
          <Button
            title="End SOS"
            disabled={lifecycle === "ending"}
            onPress={end}
          />
        </>
      )}
      <View style={styles.call}>
        <Button
          title="Call emergency services (112)"
          onPress={() => {
            void Linking.openURL("tel:112").catch(() =>
              Alert.alert(
                "Unable to open dialer",
                "Call 112 using your phone.",
              ),
            );
          }}
        />
      </View>
      <Text style={styles.note}>
        Authorities are not automatically notified. Push delivery requires the
        configured server worker.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: "600" },
  camera: { width: "100%", height: 260 },
  note: { textAlign: "center" },
  call: { marginTop: 16 },
});
