import React, { useEffect, useRef, useState } from "react";
import {
  ScrollView,
  Text,
  TextInput,
  Button,
  Alert,
  Linking,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import { VideoView, useVideoPlayer } from "expo-video";
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as SMS from "expo-sms";
import { supabase } from "../lib/supabase";
import { registerPush } from "../services/notifications";
function Playback({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return (
    <VideoView
      player={player}
      style={{ height: 240, width: "100%" }}
      nativeControls
    />
  );
}
export default function FamilyScreen({
  incidentId,
  userId,
}: {
  incidentId?: string;
  userId: string;
}) {
  const [email, setEmail] = useState("");
  const [contacts, setContacts] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [locations, setLocations] = useState<any[]>([]);
  const [clips, setClips] = useState<any[]>([]);
  const [delivery, setDelivery] = useState<any[]>([]);
  const [seen, setSeen] = useState<any[]>([]);
  const [video, setVideo] = useState("");
  const [mapOpen, setMapOpen] = useState(false);
  const [status, setStatus] = useState("");
  const selection = useRef(0);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const choose = (session: any) => {
    selection.current++;
    setSelectionVersion(selection.current);
    setSelected(session);
    setLocations([]);
    setClips([]);
    setDelivery([]);
    setSeen([]);
    setVideo("");
    setMapOpen(false);
  };
  const checkSelection = (version: number) => {
    if (version !== selection.current) throw Error("Incident access changed");
  };
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      setStatus("Updated");
    } catch (e) {
      setStatus(String(e));
    }
  };
  const refresh = async () => {
    const c = await supabase.from("contacts").select("*");
    if (c.error) throw c.error;
    setContacts(c.data);
    const s = await supabase
      .from("sessions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);
    if (s.error) throw s.error;
    setSessions(s.data);
  };
  useEffect(() => {
    void run(refresh);
  }, []);
  useEffect(() => {
    if (!incidentId) return;
    let alive = true;
    choose(null);
    const version = selection.current;
    void supabase
      .from("sessions")
      .select("*")
      .eq("id", incidentId)
      .single()
      .then(({ data, error }) => {
        if (!alive || version !== selection.current) return;
        if (error) setStatus("Incident unavailable or access revoked");
        else choose(data);
      });
    return () => {
      alive = false;
    };
  }, [incidentId]);
  useEffect(() => {
    if (!selected) return;
    const version = selection.current;
    let cancelled = false,
      running = false;
    const update = async () => {
      if (running) return;
      running = true;
      try {
        const [session, l, c, d, a] = await Promise.all([
          supabase.from("sessions").select("*").eq("id", selected.id).single(),
          supabase
            .from("locations")
            .select("*")
            .eq("session_id", selected.id)
            .order("captured_at", { ascending: false })
            .limit(1),
          supabase
            .from("clips")
            .select("*")
            .eq("session_id", selected.id)
            .order("created_at"),
          supabase
            .from("notification_jobs")
            .select("recipient,event,status")
            .eq("session_id", selected.id),
          supabase
            .from("acknowledgements")
            .select("contact_id,seen_at")
            .eq("session_id", selected.id),
        ]);
        if (cancelled || version !== selection.current) return;
        if (session.error || l.error || c.error || d.error || a.error)
          throw Error("Incident unavailable, offline, or access revoked");
        setSelected(session.data);
        setLocations(l.data || []);
        setClips(c.data || []);
        setDelivery(d.data || []);
        setSeen(a.data || []);
      } catch (e) {
        if (!cancelled && version === selection.current) {
          choose(null);
          setStatus(String(e));
        }
      } finally {
        running = false;
      }
    };
    void update();
    const timer = setInterval(update, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selected?.id, selectionVersion]);
  useEffect(() => {
    if (!video) return;
    const timer = setTimeout(() => setVideo(""), 55000);
    return () => clearTimeout(timer);
  }, [video]);
  useEffect(
    () => () => {
      selection.current++;
    },
    [],
  );
  const signed = async (path: string) => {
    const version = selection.current;
    const { data, error } = await supabase.storage
      .from("clips")
      .createSignedUrl(path, 60);
    if (error) throw error;
    checkSelection(version);
    return data.signedUrl;
  };
  const loc = locations[0];
  const isOwner = selected?.owner_id === userId;
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: "600" }}>
        Family & incidents
      </Text>
      <Text accessibilityLiveRegion="polite">{status}</Text>
      <Button
        title="Enable push notifications"
        onPress={() => void run(registerPush)}
      />
      <Text>Invite an existing, confirmed family account by email.</Text>
      <TextInput
        accessibilityLabel="Contact email"
        placeholder="Contact email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        style={{ borderWidth: 1, padding: 14 }}
      />
      <Button
        title="Invite trusted contact"
        onPress={() =>
          void run(async () => {
            const { error } = await supabase.rpc("invite_contact", {
              email: email.trim(),
            });
            if (error) throw error;
            await refresh();
          })
        }
      />
      {contacts.map((c) => (
        <View key={c.owner_id + c.contact_id} style={{ gap: 8 }}>
          <Text>
            Owner {c.owner_email || c.owner_id.slice(0, 8)} / contact{" "}
            {c.contact_email || c.contact_id.slice(0, 8)}:{" "}
            {c.accepted ? "accepted" : "pending"}
          </Text>
          {!c.accepted && c.contact_id === userId && (
            <Button
              title="Accept invitation addressed to me"
              onPress={() =>
                void run(async () => {
                  const { error } = await supabase.rpc("accept_contact", {
                    owner: c.owner_id,
                  });
                  if (error) throw error;
                  await refresh();
                })
              }
            />
          )}
          <Button
            title="Revoke / decline connection"
            onPress={() =>
              void run(async () => {
                const { error } = await supabase
                  .from("contacts")
                  .delete()
                  .eq("owner_id", c.owner_id)
                  .eq("contact_id", c.contact_id);
                if (error) throw error;
                choose(null);
                await refresh();
              })
            }
          />
        </View>
      ))}
      <Button title="Refresh incidents" onPress={() => void run(refresh)} />
      {sessions.map((s) => (
        <Button
          key={s.id}
          title={`${s.ended_at ? "Ended" : "Active"} • ${new Date(s.created_at).toLocaleString()}`}
          onPress={() => {
            choose(s);
          }}
        />
      ))}
      {selected && (
        <>
          <Text selectable>Incident {selected.id}</Text>
          {delivery.map((d, i) => (
            <Text key={i}>
              {d.event}: {d.status} — {d.recipient.slice(0, 8)}
            </Text>
          ))}
          {seen.map((a) => (
            <Text key={a.contact_id}>
              Seen by {a.contact_id.slice(0, 8)} at{" "}
              {new Date(a.seen_at).toLocaleString()}
            </Text>
          ))}
          <Text>
            Location:{" "}
            {loc
              ? `${loc.latitude}, ${loc.longitude}; captured ${new Date(loc.captured_at).toLocaleString()} (${Math.max(0, Math.floor((Date.now() - Date.parse(loc.captured_at)) / 1000))} seconds ago); accuracy ${loc.accuracy ?? "unknown"} m`
              : "No location received"}
          </Text>
          {loc && !mapOpen && (
            <View>
              <Text>
                Opening the map sends these coordinates to OpenStreetMap.
              </Text>
              <Button
                title="Load map in OpenStreetMap"
                onPress={() => setMapOpen(true)}
              />
            </View>
          )}
          {loc && mapOpen && (
            <WebView
              style={{ height: 260 }}
              originWhitelist={["*"]}
              source={{
                html: `<meta name="viewport" content="width=device-width,initial-scale=1"><iframe style="border:0;width:100%;height:240px" src="https://www.openstreetmap.org/export/embed.html?bbox=${Number(loc.longitude) - 0.01},${Number(loc.latitude) - 0.01},${Number(loc.longitude) + 0.01},${Number(loc.latitude) + 0.01}&layer=mapnik&marker=${Number(loc.latitude)},${Number(loc.longitude)}"></iframe>`,
              }}
            />
          )}
          {!isOwner && (
            <Button
              title="I've seen this"
              onPress={() =>
                void run(async () => {
                  const {
                    data: { user },
                  } = await supabase.auth.getUser();
                  const { error } = await supabase
                    .from("acknowledgements")
                    .upsert({ session_id: selected.id, contact_id: user!.id });
                  if (error) throw error;
                })
              }
            />
          )}
          {isOwner && (
            <Button
              title={
                selected.keep
                  ? "Remove Keep (30-day expiry applies)"
                  : "Keep incident beyond 30 days"
              }
              onPress={() =>
                void run(async () => {
                  const version = selection.current;
                  const { error } = await supabase
                    .from("sessions")
                    .update({ keep: !selected.keep })
                    .eq("id", selected.id)
                    .select("id")
                    .single();
                  if (error) throw error;
                  checkSelection(version);
                  setSelected({ ...selected, keep: !selected.keep });
                })
              }
            />
          )}
          <Button
            title="Compose SMS invitation to this incident"
            onPress={() =>
              void run(async () => {
                if (!(await SMS.isAvailableAsync()))
                  throw Error("SMS unavailable");
                await SMS.sendSMSAsync(
                  [],
                  `Beacon incident: beacon://incident/${selected.id}. Sign in to your trusted account. For immediate emergency assistance call 112.`,
                );
              })
            }
          />
          {isOwner && (
            <Button
              title="Delete my incident and recordings"
              onPress={() =>
                Alert.alert(
                  "Delete incident?",
                  "Queued deletion runs on the server worker.",
                  [
                    { text: "Cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () =>
                        void run(async () => {
                          const { error } = await supabase.rpc(
                            "delete_incident",
                            { sid: selected.id },
                          );
                          if (error) throw error;
                          choose(null);
                          await refresh();
                        }),
                    },
                  ],
                )
              }
            />
          )}
          <Button
            title="Export incident summary"
            onPress={() =>
              void run(async () => {
                const version = selection.current;
                if (!FS.cacheDirectory) throw Error("Storage unavailable");
                const permitted = await supabase
                  .from("sessions")
                  .select("id")
                  .eq("id", selected.id)
                  .single();
                if (permitted.error) throw Error("Incident access unavailable");
                checkSelection(version);
                const uri = FS.cacheDirectory + "incident.txt";
                await FS.writeAsStringAsync(
                  uri,
                  JSON.stringify(
                    {
                      incident: selected,
                      latestLocation: loc,
                      clips: clips.map((c) => ({
                        id: c.id,
                        created_at: c.created_at,
                      })),
                    },
                    null,
                    2,
                  ),
                );
                checkSelection(version);
                await Sharing.shareAsync(uri);
              })
            }
          />
          {clips.map((c) => (
            <View key={c.id} style={{ gap: 8 }}>
              <Text>{new Date(c.created_at).toLocaleString()}</Text>
              <Button
                title="Play clip"
                onPress={() =>
                  void run(async () => setVideo(await signed(c.path)))
                }
              />
              <Button
                title="Download and share original"
                onPress={() =>
                  void run(async () => {
                    const version = selection.current;
                    const url = await signed(c.path);
                    const result = await FS.downloadAsync(
                      url,
                      FS.cacheDirectory +
                        c.id +
                        (c.path.endsWith(".mov") ? ".mov" : ".mp4"),
                    );
                    if (version !== selection.current) {
                      await FS.deleteAsync(result.uri, { idempotent: true });
                      throw Error("Incident access changed");
                    }
                    await Sharing.shareAsync(result.uri);
                  })
                }
              />
            </View>
          ))}
          {!!video && <Playback key={video} url={video} />}
        </>
      )}
      <Button
        title="Call 112"
        onPress={() =>
          void Linking.openURL("tel:112").catch(() =>
            Alert.alert("Dial 112 using your phone"),
          )
        }
      />
    </ScrollView>
  );
}
