import "react-native-gesture-handler";
import "./src/services/background";
import SosWidget from "./src/widgets/SosWidget";
import React, { useEffect, useState } from "react";
import { AppState, Button, Linking, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { configured, supabase } from "./src/lib/supabase";
import { useAuth } from "./src/hooks/useAuth";
import HomeScreen from "./src/screens/HomeScreen";
import LoginScreen from "./src/screens/LoginScreen";
import FamilyScreen from "./src/screens/FamilyScreen";
import {
  beginSession,
  syncQueue,
  currentSession,
} from "./src/services/session";
import { startBackground } from "./src/services/background";
export default function App() {
  const { user, loading } = useAuth();
  const [page, setPage] = useState("sos");
  const [activation, setActivation] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        supabase.auth.startAutoRefresh();
        void syncQueue().catch(() => {});
      } else supabase.auth.stopAutoRefresh();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    SosWidget.updateSnapshot({});
  }, []);
  useEffect(() => {
    let pending = true;
    const open = (url: string | null) => {
      if (!url) return;
      if (url === "beacon://sos" && user) {
        beginSession(user.id);
        setPage("sos");
        setActivation((n) => n + 1);
        void startBackground().catch(() => {});
      } else if (url.startsWith("beacon://incident/")) setPage("family");
    };
    void Linking.getInitialURL().then((url) => {
      if (pending) open(url ?? null);
    });
    const listener = Linking.addEventListener("url", (e) =>
      open(e.url ?? null),
    );
    const response = Notifications.addNotificationResponseReceivedListener(() =>
      setPage("family"),
    );
    return () => {
      pending = false;
      listener.remove();
      response.remove();
    };
  }, [user?.id]);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#faf8f5" }}>
        {!configured ? (
          <View style={{ padding: 24, gap: 16 }}>
            <Text>
              Configure Supabase using .env.example, then restart the app.
            </Text>
            <Button
              title="Call 112"
              onPress={() => void Linking.openURL("tel:112")}
            />
          </View>
        ) : loading ? (
          <Text>Restoring your account…</Text>
        ) : !user ? (
          <LoginScreen />
        ) : (
          <>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                padding: 8,
              }}
            >
              <Button title="SOS" onPress={() => setPage("sos")} />
              <Button title="Family" onPress={() => setPage("family")} />
              <Button
                title="Sign out"
                onPress={() => {
                  if (user && currentSession(user.id)) {
                    alert("End the active SOS before signing out.");
                    return;
                  }
                  void supabase.auth.signOut();
                }}
              />
            </View>
            {page === "sos" ? (
              <HomeScreen key={activation} />
            ) : (
              <FamilyScreen />
            )}
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
