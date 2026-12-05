const envPaused = import.meta.env?.VITE_STORE_PAUSED;

// Set to false (or VITE_STORE_PAUSED=false) when reopening the storefront.
export const STORE_PAUSED = envPaused === undefined ? true : envPaused !== "false";
export const STORE_REOPEN_DATE = "December 18th";
