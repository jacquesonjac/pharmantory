import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let client = null;
let configurationError = "";

if (supabaseUrl && supabaseAnonKey) {
  try {
    const parsedUrl = new URL(supabaseUrl);
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname);
    if (parsedUrl.protocol !== "https:" && !(isLocal && parsedUrl.protocol === "http:")) {
      throw new Error("Supabase must use HTTPS outside local development.");
    }
    client = createClient(supabaseUrl.replace(/\/$/, ""), supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  } catch (error) {
    configurationError = `Invalid Supabase configuration: ${error.message}`;
  }
}

export const supabaseConfigured = Boolean(client);
export const supabaseConfigurationError = configurationError;
export const supabase = client;
