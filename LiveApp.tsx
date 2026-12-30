import "react-native-gesture-handler";
import "./src/services/background";
import SosWidget from "./src/widgets/SosWidget";
import React, { useEffect, useState, useRef } from "react";
import { AppState, Button, Linking, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { supabase } from "./src/lib/supabase";
import { useAuth } from "./src/hooks/useAuth";
import HomeScreen from "./src/screens/HomeScreen";
import LoginScreen from "./src/screens/LoginScreen";
import FamilyScreen from "./src/screens/FamilyScreen";
import {
  syncQueue,
  currentSession,
  recoverSession,
  sessionState,
} from "./src/services/session";
import { unregisterPush } from "./src/services/notifications";
import { stopBackground } from "./src/services/background";
export default function LiveApp() {
  const { user, loading } = useAuth();
  const initialHandled = useRef(false);
  const [incidentId, setIncidentId] = useState<string>();
  const [page, setPage] = useState("sos");
  const [widgetPending, setWidgetPending] = useState(false);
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
    if (!user) return;
    const recovered = recoverSession(user.id);
    if (recovered && sessionState(user.id, recovered) === "interrupted")
      void stopBackground().catch(() => {});
    const retry = () => {
      if (AppState.currentState === "active") void syncQueue().catch(() => {});
    };
    retry();
    const timer = setInterval(retry, 5000);
    return () => clearInterval(timer);
  }, [user?.id]);
  useEffect(() => {
    SosWidget.updateSnapshot({});
  }, []);
  useEffect(() => {
    let pending = true;
    const open = (url: string | null) => {
      if (!url) return;
      if (url === "beacon://sos") {
        setPage("sos");
        setWidgetPending(true);
      } else if (url.startsWith("beacon://incident/")) {
        setIncidentId(url.slice("beacon://incident/".length));
        setPage("family");
      }
    };
    void Linking.getInitialURL().then((url) => {
      if (pending && user && !initialHandled.current) {
        initialHandled.current = true;
        open(url ?? null);
      }
    });
    const listener = Linking.addEventListener("url", (e) =>
      open(e.url ?? null),
    );
    const notification = (r: Notifications.NotificationResponse | null) => {
      const id = r?.notification.request.content.data?.sessionId;
      if (typeof id === "string") {
        setIncidentId(id);
        setPage("family");
      }
    };
    const response =
      Notifications.addNotificationResponseReceivedListener(notification);
    if (user)
      void Notifications.getLastNotificationResponseAsync().then((r) => {
        if (pending) notification(r);
      });
    return () => {
      pending = false;
      listener.remove();
      response.remove();
    };
  }, [user?.id]);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#faf8f5" }}>
        {loading ? (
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
                onPress={async () => {
                  if (user && currentSession(user.id)) {
                    alert("End the active SOS before signing out.");
                    return;
                  }
                  try {
                    await unregisterPush();
                    await supabase.auth.signOut();
                    setIncidentId(undefined);
                  } catch {
                    alert(
                      "Could not sign out safely. Check connectivity and retry.",
                    );
                  }
                }}
              />
            </View>
            {page === "sos" ? (
              <HomeScreen
                widgetPending={widgetPending}
                onWidgetHandled={() => setWidgetPending(false)}
              />
            ) : (
              <FamilyScreen
                key={user.id}
                incidentId={incidentId}
                userId={user.id}
              />
            )}
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
