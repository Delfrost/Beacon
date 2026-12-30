import * as Location from "expo-location";

export async function requestLocationPermission() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") throw new Error("Location permission not granted");
  return true;
}

export async function getCurrentLocation() {
  if (!(await Location.getForegroundPermissionsAsync()).granted)
    throw Error("Location permission not granted");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loc = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error("Location timed out; retrying on the next update")),
        15000,
      );
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
  return {
    latitude: loc.coords.latitude,
    longitude: loc.coords.longitude,
    accuracy: loc.coords.accuracy,
    timestamp: loc.timestamp,
  };
}
