// src/screens/LoginScreen.tsx
import React, { useState } from "react";
import {
  View,
  TextInput,
  Button,
  StyleSheet,
  Text,
  Alert,
  Linking,
} from "react-native";
import { supabase } from "../lib/supabase";

import { NativeStackScreenProps } from "@react-navigation/native-stack";

type Props = NativeStackScreenProps<any, any>;

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");

  const onLogin = async () => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: pass,
      });
      if (error) throw error;
    } catch (e: any) {
      Alert.alert("Login error", e.message || String(e));
    }
  };

  const onSignup = async () => {
    try {
      Alert.alert(
        "Private pilot",
        "Ask the project owner to invite your email through Supabase Auth.",
      );
    } catch (e: any) {
      Alert.alert("Signup error", e.message || String(e));
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Beacon — Login</Text>
      <TextInput
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        style={styles.input}
        keyboardType="email-address"
      />
      <TextInput
        placeholder="Password"
        value={pass}
        onChangeText={setPass}
        style={styles.input}
        secureTextEntry
      />
      <Button title="Login" onPress={onLogin} />
      <View style={{ height: 8 }} />
      <Button title="Sign up" onPress={onSignup} />
      <View style={{ height: 16 }} />
      <Button
        title="Call emergency services (112)"
        onPress={() => {
          void Linking.openURL("tel:112").catch(() =>
            Alert.alert("Unable to open dialer", "Call 112 using your phone."),
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 16 },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    padding: 12,
    marginBottom: 12,
    borderRadius: 6,
  },
  title: {
    fontSize: 22,
    textAlign: "center",
    marginBottom: 24,
    fontWeight: 600,
  },
});
