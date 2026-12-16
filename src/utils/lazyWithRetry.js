import { lazy } from "react";

const CHUNK_RELOAD_KEY = "puchi-chunk-reload-at";

export const isChunkLoadError = (error) => {
  const message = String(error?.message || error || "").toLowerCase();
  return (
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("importing a module script failed") ||
    message.includes("error loading dynamically imported module") ||
    message.includes("chunkloaderror")
  );
};

export const lazyWithRetry = (importer) => lazy(async () => {
  try {
    return await importer();
  } catch (error) {
    if (typeof window !== "undefined" && isChunkLoadError(error)) {
      const lastReloadAt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
      if (Date.now() - lastReloadAt > 10000) {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        window.location.reload();
        return new Promise(() => {});
      }
    }
    throw error;
  }
});
