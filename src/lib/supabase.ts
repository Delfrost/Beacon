import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, processLock } from "@supabase/supabase-js";
import { supabaseKey, supabaseUrl } from "./config";
export const supabase = createClient(
  supabaseUrl || "https://unconfigured.supabase.co",
  supabaseKey || "unconfigured",
  {
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal:
            init?.signal ??
            AbortSignal.timeout(
              String(input).includes("/storage/v1/object/clips/")
                ? 180000
                : 15000,
            ),
        }),
    },
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
  },
);
