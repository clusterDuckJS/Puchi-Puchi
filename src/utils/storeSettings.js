import { useEffect, useState } from "react";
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
const STORE_SETTINGS_CACHE_KEY = "puchi-store-settings-v2";
const STORE_SETTINGS_TTL_MS = 60 * 1000;

let memoryEntry = null;
let inFlightPromise = null;

const readCachedSettings = () => {
  const now = Date.now();
  if (memoryEntry && memoryEntry.expiresAt > now) {
    return memoryEntry.data;
  }

  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(STORE_SETTINGS_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || parsed.expiresAt <= now) {
      window.sessionStorage.removeItem(STORE_SETTINGS_CACHE_KEY);
      return null;
    }

    memoryEntry = parsed;
    return parsed.data;
  } catch {
    return null;
  }
};

const writeCachedSettings = (data) => {
  const entry = {
    data,
    expiresAt: Date.now() + STORE_SETTINGS_TTL_MS,
  };

  memoryEntry = entry;

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORE_SETTINGS_CACHE_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors.
    }
  }
};

export const notifyStoreSettingsUpdated = (data) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORE_SETTINGS_UPDATED_EVENT, { detail: data }));
  }
};

export const invalidateStoreSettingsCache = () => {
  memoryEntry = null;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(STORE_SETTINGS_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
};

export const getInitialStoreSettingsSnapshot = () => readCachedSettings() || getDefaultStoreSettings();

export const fetchStoreSettings = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = readCachedSettings();
    if (cached) return cached;
  }

  if (inFlightPromise && !forceRefresh) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const { data: rpcData, error: rpcError } = await withRequestTimeout(
        supabase.rpc("get_custom_order_availability"),
      );

      if (!rpcError && rpcData) {
        const normalized = normalizeAvailabilityPayload(rpcData, false);
        writeCachedSettings(normalized);
        return normalized;
      }

      const { data: rowData, error: rowError } = await withRequestTimeout(
        supabase
          .from("store_settings")
          .select("custom_dispatch_working_days, custom_monthly_order_limit, custom_slots_override, store_paused, store_reopen_date")
          .eq("id", "default")
          .maybeSingle(),
      );

      if (!rowError && rowData) {
        const normalized = normalizeAvailabilityPayload(rowData, false);
        writeCachedSettings(normalized);
        return normalized;
      }

      return getDefaultStoreSettings();
    } catch {
      return getDefaultStoreSettings();
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
};

export const updateStoreSettings = async (patch = {}) => {
  const current = await fetchStoreSettings({ forceRefresh: false }).catch(() => getDefaultStoreSettings());

  const dispatchDays = Math.max(
    1,
    Math.min(
      60,
      Math.round(
        Number(patch.customDispatchWorkingDays ?? current.customDispatchWorkingDays) ||
        DEFAULT_CUSTOM_DISPATCH_DAYS,
      ),
    ),
  );
  const monthlyLimit = Math.max(
    0,
    Math.min(
      1000,
      Math.round(
        Number(patch.customMonthlyOrderLimit ?? current.customMonthlyOrderLimit ?? DEFAULT_CUSTOM_MONTHLY_LIMIT),
      ),
    ),
  );
  const rawOverride = patch.customSlotsOverride !== undefined
    ? patch.customSlotsOverride
    : current.customSlotsOverride;
  const overrideValue =
    rawOverride === null || rawOverride === undefined || rawOverride === ""
      ? null
      : Math.max(0, Math.min(1000, Math.round(Number(rawOverride))));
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

  invalidateStoreSettingsCache();
  const updated = await fetchStoreSettings({ forceRefresh: true });
  notifyStoreSettingsUpdated(updated);
  return updated;
};

export const useStoreSettings = () => {
  const [settings, setSettings] = useState(getInitialStoreSettingsSnapshot);

  useEffect(() => {
    let active = true;

    fetchStoreSettings()
      .then((next) => {
        if (active && next) setSettings(next);
      })
      .catch(() => {});

    const handleUpdated = (event) => {
      if (event?.detail) {
        setSettings(event.detail);
      } else {
        fetchStoreSettings({ forceRefresh: true })
          .then((next) => {
            if (active && next) setSettings(next);
          })
          .catch(() => {});
      }
    };

    window.addEventListener(STORE_SETTINGS_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(STORE_SETTINGS_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  return settings;
};
