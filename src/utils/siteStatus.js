const envPaused = import.meta.env?.VITE_STORE_PAUSED;

// Fallback value before live store_settings loads from Supabase.
export const STORE_PAUSED = envPaused === "true";
export const STORE_REOPEN_DATE = "soon";
