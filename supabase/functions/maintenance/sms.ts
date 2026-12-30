export type SmsProvider = (message: {
  to: string;
  body: string;
}) => Promise<void>;

// A provider must be supplied explicitly by a future configured server integration.
export async function sendAutomaticSms(
  message: { to: string; body: string },
  provider?: SmsProvider,
): Promise<"disabled" | "provider_accepted"> {
  if (!provider) return "disabled";
  await provider(message);
  return "provider_accepted";
}
