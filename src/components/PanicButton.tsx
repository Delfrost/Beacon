// src/components/PanicButton.tsx
import React from "react";
import { TouchableOpacity, Text, StyleSheet } from "react-native";

export default function PanicButton({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={styles.text}>SOS</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: "red",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    elevation: 6,
  },
  text: { color: "white", fontSize: 48, fontWeight: "700" },
});
