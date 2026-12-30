import type { ComponentType } from "react";
import PracticeScreen from "./src/screens/PracticeScreen";
import { practiceMode } from "./src/lib/config";

export default function App() {
  if (practiceMode) return <PracticeScreen />;

  // Load the native session and auth services only in live mode.
  const LiveApp: ComponentType = require("./LiveApp").default;
  return <LiveApp />;
}
