import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { withRequestTimeout } from "./request";
import {
  DEFAULT_CUSTOM_DISPATCH_DAYS,
  DEFAULT_CUSTOM_MONTHLY_LIMIT,
  DEFAULT_STORE_PAUSED,
  DEFAULT_STORE_REOPEN_DATE,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  getDefaultStoreSettings,
  normalizeAvailabilityPayload,
} from "./storeSettingsHelpers";

export {
  DEFAULT_CUSTOM_DISPATCH_DAYS,
  DEFAULT_CUSTOM_MONTHLY_LIMIT,
  DEFAULT_STORE_PAUSED,
  DEFAULT_STORE_REOPEN_DATE,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  getDefaultStoreSettings,
  normalizeAvailabilityPayload,
};

export const STORE_SETTINGS_UPDATED_EVENT = "puchi-store-settings-updated";
const STORE_SETTINGS_CACHE_KEY = "puchi-store-settings-v4";
const STORE_SETTINGS_TTL_MS = 60 * 1000;
const FOCUS_REFRESH_THROTTLE_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 10000;

const getStorage = () => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const readCachedSettings = ({ ignoreExpiry = false } = {}) => {
  const now = Date.now();
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(STORE_SETTINGS_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || parsed.data.isFallback) return null;
    if (!ignoreExpiry && parsed.expiresAt <= now) return null;

    return parsed.data;
  } catch {
    return null;
  }
};

const writeCachedSettings = (data) => {
  if (!data || data.isFallback) return;

  const entry = {
    data,
    expiresAt: Date.now() + STORE_SETTINGS_TTL_MS,
  };

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORE_SETTINGS_CACHE_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors.
    }
  }
};

export const invalidateStoreSettingsCache = () => {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(STORE_SETTINGS_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
};

const initialCached = readCachedSettings({ ignoreExpiry: false });
let currentSnapshot = initialCached
  ? { ...initialCached, hasLoadedOnce: true }
  : { ...getDefaultStoreSettings(), hasLoadedOnce: false };

let settingsVersion = 0;
let lastFetchedAt = 0;
let inFlightPromise = null;
const listeners = new Set();

const emitSnapshot = (nextData, { markLoaded = true } = {}) => {
  currentSnapshot = {
    ...nextData,
    hasLoadedOnce: markLoaded ? true : currentSnapshot.hasLoadedOnce,
  };

  for (const listener of listeners) {
    listener();
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORE_SETTINGS_UPDATED_EVENT, { detail: currentSnapshot }));
  }
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getSnapshot = () => currentSnapshot;

const fetchRpcDirect = async () => {
  const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL;
  const supabaseKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey || typeof fetch !== "function") {
    return null;
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller && typeof window !== "undefined"
    ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    : null;

  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/get_custom_order_availability`,
      {
        method: "POST",
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        cache: "no-store",
        signal: controller?.signal,
      },
    );

    if (!response.ok) return null;
    const data = await response.json();
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof window !== "undefined") {
      window.clearTimeout(timer);
    }
  }
};

export const notifyStoreSettingsUpdated = (data) => {
  if (data && !data.isFallback) {
    writeCachedSettings(data);
    emitSnapshot(data, { markLoaded: true });
  }
};

export const getInitialStoreSettingsSnapshot = () => currentSnapshot;

export const fetchStoreSettings = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = readCachedSettings();
    if (cached) {
      if (currentSnapshot.isFallback) {
        emitSnapshot(cached, { markLoaded: true });
      }
      return cached;
    }
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  const requestVersion = settingsVersion;

  inFlightPromise = (async () => {
    try {
      let normalized = null;

      const directData = await fetchRpcDirect();
      if (directData) {
        normalized = normalizeAvailabilityPayload(directData, false);
      } else {
        const { data: rpcData, error: rpcError } = await withRequestTimeout(
          supabase.rpc("get_custom_order_availability"),
          REQUEST_TIMEOUT_MS,
        );

        if (!rpcError && rpcData) {
          normalized = normalizeAvailabilityPayload(rpcData, false);
        } else {
          const { data: rowData, error: rowError } = await withRequestTimeout(
            supabase
              .from("store_settings")
              .select("custom_dispatch_working_days, custom_monthly_order_limit, custom_slots_override, store_paused, store_reopen_date")
              .eq("id", "default")
              .maybeSingle(),
            REQUEST_TIMEOUT_MS,
          );

          if (!rowError && rowData) {
            normalized = normalizeAvailabilityPayload(rowData, false);
          }
        }
      }

      if (requestVersion !== settingsVersion) {
        return currentSnapshot;
      }

      if (normalized) {
        lastFetchedAt = Date.now();
        writeCachedSettings(normalized);
        emitSnapshot(normalized, { markLoaded: true });
        return normalized;
      }

      // Never overwrite real live data with fallback defaults on transient network failure.
      if (!currentSnapshot.isFallback) {
        return currentSnapshot;
      }

      emitSnapshot(getDefaultStoreSettings(), { markLoaded: true });
      return currentSnapshot;
    } catch {
      if (!currentSnapshot.isFallback) {
        return currentSnapshot;
      }

      emitSnapshot(getDefaultStoreSettings(), { markLoaded: true });
      return currentSnapshot;
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
};

export const updateStoreSettings = async (patch = {}) => {
  const current = !currentSnapshot.isFallback
    ? currentSnapshot
    : await fetchStoreSettings({ forceRefresh: false }).catch(() => getDefaultStoreSettings());

  const rawDispatch = patch.customDispatchWorkingDays !== undefined && patch.customDispatchWorkingDays !== ""
    ? Number(patch.customDispatchWorkingDays)
    : Number(current.customDispatchWorkingDays);
  const dispatchDays = Math.max(
    1,
    Math.min(
      60,
      Math.round(Number.isFinite(rawDispatch) && rawDispatch > 0 ? rawDispatch : DEFAULT_CUSTOM_DISPATCH_DAYS),
    ),
  );
  const rawLimit = patch.customMonthlyOrderLimit !== undefined && patch.customMonthlyOrderLimit !== ""
    ? Number(patch.customMonthlyOrderLimit)
    : Number(current.customMonthlyOrderLimit ?? DEFAULT_CUSTOM_MONTHLY_LIMIT);
  const monthlyLimit = Math.max(
    0,
    Math.min(
      1000,
      Math.round(Number.isFinite(rawLimit) ? rawLimit : DEFAULT_CUSTOM_MONTHLY_LIMIT),
    ),
  );
  const rawOverride = patch.customSlotsOverride !== undefined
    ? patch.customSlotsOverride
    : current.customSlotsOverride;
  const parsedOverrideNum = Number(rawOverride);
  const overrideValue =
    rawOverride === null || rawOverride === undefined || rawOverride === "" || !Number.isFinite(parsedOverrideNum)
      ? null
      : Math.max(0, Math.min(1000, Math.round(parsedOverrideNum)));
  const storePaused = patch.storePaused !== undefined
    ? Boolean(patch.storePaused)
    : Boolean(current.storePaused);
  const rawReopenDate = patch.storeReopenDate !== undefined
    ? patch.storeReopenDate
    : current.storeReopenDate;
  const storeReopenDate = String(rawReopenDate || DEFAULT_STORE_REOPEN_DATE).trim().slice(0, 120) ||
    DEFAULT_STORE_REOPEN_DATE;

  const { error } = await withRequestTimeout(
    supabase
      .from("store_settings")
      .upsert(
        {
          id: "default",
          custom_dispatch_working_days: dispatchDays,
          custom_monthly_order_limit: monthlyLimit,
          custom_slots_override: overrideValue,
          store_paused: storePaused,
          store_reopen_date: storeReopenDate,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      ),
  );

  if (error) throw error;

  settingsVersion += 1;
  inFlightPromise = null;
  invalidateStoreSettingsCache();

  const updated = await fetchStoreSettings({ forceRefresh: true });
  return updated;
};

let globalListenersAttached = false;

const triggerThrottledRefresh = () => {
  if (Date.now() - lastFetchedAt < FOCUS_REFRESH_THROTTLE_MS) return;
  fetchStoreSettings({ forceRefresh: true }).catch(() => {});
};

const ensureGlobalListeners = () => {
  if (globalListenersAttached || typeof window === "undefined") return;
  globalListenersAttached = true;

  window.addEventListener("storage", (event) => {
    if (event.key === STORE_SETTINGS_CACHE_KEY) {
      const nextCached = readCachedSettings({ ignoreExpiry: true });
      if (nextCached && !nextCached.isFallback) {
        emitSnapshot(nextCached, { markLoaded: true });
      }
      fetchStoreSettings({ forceRefresh: true }).catch(() => {});
    }
  });

  window.addEventListener("focus", triggerThrottledRefresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      triggerThrottledRefresh();
    }
  });
};

export const useStoreSettings = () => {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    ensureGlobalListeners();
    if (!snapshot.hasLoadedOnce || Date.now() - lastFetchedAt > STORE_SETTINGS_TTL_MS) {
      fetchStoreSettings({ forceRefresh: true }).catch(() => {});
    }
  }, [snapshot.hasLoadedOnce]);

  return snapshot;
};
