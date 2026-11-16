import { VStack, Text } from "@expo/ui/swift-ui";
import {
  containerBackground,
  widgetURL,
  font,
  foregroundStyle,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget } from "expo-widgets";
const Sos = () => {
  "widget";
  return (
    <VStack
      modifiers={[
        containerBackground("#a81725", "widget"),
        widgetURL("beacon://sos"),
        foregroundStyle("#ffffff"),
      ]}
    >
      <Text modifiers={[font({ size: 32, weight: "bold" })]}>SOS</Text>
      <Text>Open Beacon and start SOS</Text>
    </VStack>
  );
};
export default createWidget("BeaconSOS", Sos, {});
