import { useEffect, useState } from "react";
import { AppState, Button, Text, View, Platform } from "react-native";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";

export default function PermissionSetup({
  cameraPermission,
  microphonePermission,
  requestCamera,
  requestMicrophone,
}: {
  cameraPermission: boolean;
  microphonePermission: boolean;
  requestCamera: () => Promise<unknown>;
  requestMicrophone: () => Promise<unknown>;
}) {
  const [foreground, setForeground] = useState(false);
  const [background, setBackground] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const refresh = async () => {
    const [location, backgroundLocation, push] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
      Notifications.getPermissionsAsync(),
    ]);
    setForeground(location.granted);
    setBackground(backgroundLocation.granted);
    setNotifications(push.granted);
  };
  useEffect(() => {
    void refresh().catch(() => setStatus("Could not read device permissions."));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active")
        void refresh().catch(() =>
          setStatus("Could not read device permissions."),
        );
    });
    return () => subscription.remove();
  }, []);
  const request = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setStatus("");
    try {
      await action();
      await refresh();
    } catch {
      setStatus("Permission request unavailable. Check device settings.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ width: "100%", gap: 8 }}>
      <Text style={{ fontSize: 18, fontWeight: "600" }}>SOS permissions</Text>
      <Text>
        Set permissions before an incident. SOS can start with the capabilities
        available.
      </Text>
      <Button
        title={foreground ? "Location enabled" : "Enable location"}
        disabled={busy || foreground}
        onPress={() => void request(Location.requestForegroundPermissionsAsync)}
      />
      <Button
        title={
          background
            ? "Background location enabled"
            : "Enable background location"
        }
        disabled={busy || !foreground || background}
        onPress={() => void request(Location.requestBackgroundPermissionsAsync)}
      />
      <Button
        title={cameraPermission ? "Camera enabled" : "Enable camera"}
        disabled={busy || cameraPermission}
        onPress={() => void request(requestCamera)}
      />
      <Button
        title={
          microphonePermission ? "Microphone enabled" : "Enable microphone"
        }
        disabled={busy || microphonePermission}
        onPress={() => void request(requestMicrophone)}
      />
      <Button
        title={notifications ? "Notifications allowed" : "Allow notifications"}
        disabled={busy || notifications}
        onPress={() =>
          void request(async () => {
            if (Platform.OS === "android") {
              await Notifications.setNotificationChannelAsync("sos", {
                name: "SOS alerts",
                importance: Notifications.AndroidImportance.MAX,
              });
            }
            await Notifications.requestPermissionsAsync();
          })
        }
      />
      <Text>
        {!foreground
          ? "Location unavailable. "
          : !background
            ? "Location available in foreground. "
            : "Background location allowed. "}
        {!cameraPermission
          ? "Video unavailable. "
          : !microphonePermission
            ? "Video will be muted. "
            : "Video with audio allowed. "}
        {!notifications
          ? "Notification permission unavailable."
          : "Register this device in Family for push delivery."}
      </Text>
      {!!status && <Text accessibilityLiveRegion="polite">{status}</Text>}
    </View>
  );
}
