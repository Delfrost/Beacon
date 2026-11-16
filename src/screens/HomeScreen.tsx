import React, { useEffect, useRef, useState } from "react";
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
  queueStatus,
  syncQueue,
  endSession,
} from "../services/session";
import { startBackground, stopBackground } from "../services/background";
import PanicButton from "../components/PanicButton";
import { getCurrentLocation } from "../services/locationService";
import {
  finishSos,
  saveLocation,
  saveRecording,
  startSos,
} from "../services/sosService";

export default function HomeScreen() {
  const { user } = useAuth();
  const camera = useRef<CameraView>(null);
  const active = useRef(false);
  const locating = useRef(false);
  const [alertId, setAlertId] = useState<string | null>(null);
  useEffect(() => {
    if (user) {
      const id = currentSession(user.id);
      setAlertId(id);
      active.current = !!id;
    }
  }, [user?.id]);
  useEffect(() => {
    const timer = setInterval(() => {
      void syncQueue()
        .then(() => {
          if (user) {
            const jobs = queueStatus(user.id);
            setCloudStatus(
              `${jobs.length} pending sync items${jobs.some((j) => j.error) ? "; retrying failed items" : ""}. Authorities are not notified.`,
            );
          }
        })
        .catch(() => setCloudStatus("Sync unavailable; data remains queued."));
    }, 5000);
    return () => clearInterval(timer);
  }, [user?.id]);
  const [starting, setStarting] = useState(false);
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const [microphonePermission, requestMicrophone] = useMicrophonePermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );
  const [locationStatus, setLocationStatus] = useState("");
  const [recordingStatus, setRecordingStatus] = useState("");
  const [cloudStatus, setCloudStatus] = useState("");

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

  const begin = async () => {
    if (starting || active.current || !user) return;
    setStarting(true);
    try {
      const session = startSos(user.id);
      active.current = true;
      setAlertId(session.id);
      setCloudStatus("Saving alert to database…");
      void startBackground().catch((e) => setLocationStatus(String(e)));
      session.saved
        .then(() =>
          setCloudStatus(
            "Sync attempted. Check pending items for delivery status.",
          ),
        )
        .catch(() =>
          setCloudStatus(
            "Alert could not be saved. Contacts and authorities have not been notified.",
          ),
        );
      const cam = cameraPermission?.granted
        ? cameraPermission
        : await requestCamera();
      const mic = microphonePermission?.granted
        ? microphonePermission
        : await requestMicrophone();
      if (!cam.granted)
        setRecordingStatus(
          "Camera or microphone permission denied; recording is unavailable.",
        );
    } catch (error) {
      Alert.alert("Could not start SOS", String(error));
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (!alertId) return;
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
        );
        if (!cancelled)
          setLocationStatus(
            `Location saved: ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`,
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
  }, [alertId]);

  useEffect(() => {
    if (
      !alertId ||
      !user ||
      !foreground ||
      !cameraReady ||
      !cameraPermission?.granted
    )
      return;
    let cancelled = false;
    const record = async () => {
      try {
        setRecordingStatus("Recording video and audio…");
        const result = await camera.current?.recordAsync({
          maxDuration: 30,
          maxFileSize: 40 * 1024 * 1024,
        });
        if (result?.uri) {
          void saveRecording(user.id, alertId, result.uri)
            .then((status) => setRecordingStatus(status))
            .catch(() =>
              setRecordingStatus(
                "Could not save the recording on this device.",
              ),
            );
        } else if (!cancelled) {
          setRecordingStatus("Recording stopped unexpectedly.");
          return;
        }
        if (!cancelled && active.current && AppState.currentState === "active")
          void record();
        else if (!cancelled && active.current)
          setRecordingStatus(
            "Recording stopped when the app left the foreground.",
          );
      } catch {
        setRecordingStatus(
          "Recording failed. Check camera, microphone, and storage permissions.",
        );
      }
    };
    void record();
    return () => {
      cancelled = true;
      camera.current?.stopRecording();
    };
  }, [
    alertId,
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
          active.current = false;
          if (user) endSession(user.id, alertId);
          camera.current?.stopRecording();
          void stopBackground().catch(() =>
            setLocationStatus(
              "Background service could not stop; session collection has ended.",
            ),
          );
          void syncQueue().catch(() =>
            setCloudStatus(
              "Could not mark the alert as ended in the database.",
            ),
          );
          setAlertId(null);
          setCameraReady(false);
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {alertId ? "SOS session active" : "Start an SOS session"}
      </Text>
      {!alertId && <PanicButton onPress={begin} />}
      {starting && <Text>Requesting permissions…</Text>}
      {alertId && !cameraPermission?.granted && (
        <Button
          title="Enable SOS camera"
          onPress={() => {
            void requestCamera().then(() => requestMicrophone());
          }}
        />
      )}
      {alertId && foreground && cameraPermission?.granted && (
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
      {!!locationStatus && <Text style={styles.note}>{locationStatus}</Text>}
      {!!recordingStatus && <Text style={styles.note}>{recordingStatus}</Text>}
      {alertId && (
        <>
          <Text style={styles.note}>
            Keep the app open: recording and location updates can stop in the
            background.
          </Text>
          <Button title="End SOS" onPress={end} />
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
