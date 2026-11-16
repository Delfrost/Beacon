import * as TaskManager from "expo-task-manager";
import * as Location from "expo-location";
import { supabase } from "../lib/supabase";
import { currentSession, queueLocation, syncQueue } from "./session";
export const LOCATION_TASK = "beacon-sos-location";
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  const id = currentSession(session.user.id);
  if (!id) return;
  for (const loc of (data as { locations: Location.LocationObject[] })
    .locations)
    queueLocation(
      session.user.id,
      id,
      loc.coords.latitude,
      loc.coords.longitude,
      loc.timestamp,
      loc.coords.accuracy,
    );
  await syncQueue();
});
export async function startBackground() {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) throw Error("Location permission denied");
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted)
    throw Error(
      "Background permission denied; location works only with the app open",
    );
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 30000,
    distanceInterval: 0,
    deferredUpdatesInterval: 30000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Beacon SOS active",
      notificationBody: "Sharing your location with trusted contacts",
    },
  });
}
export async function stopBackground() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}
