import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "../lib/supabase";
export async function registerPush() {
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("sos", {
      name: "SOS alerts",
      importance: Notifications.AndroidImportance.MAX,
    });
  const permission = await Notifications.requestPermissionsAsync();
  if (permission.status !== "granted")
    throw Error("Notifications permission denied");
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) throw Error("Set the EAS project ID before registering push");
  const { data: token } = await Notifications.getExpoPushTokenAsync({
    projectId,
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw Error("Sign in required");
  const { error } = await supabase
    .from("devices")
    .upsert({ owner_id: user.id, token });
  if (error) throw error;
}
