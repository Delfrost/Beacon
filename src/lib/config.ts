export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
export const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const practiceMode =
  process.env.EXPO_PUBLIC_BEACON_MODE === "practice" ||
  !supabaseUrl ||
  supabaseUrl === "https://your-project.supabase.co" ||
  !supabaseKey ||
  supabaseKey === "your-publishable-anon-key";
