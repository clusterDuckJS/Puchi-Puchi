import { supabase } from "./supabase";
import { withRequestTimeout } from "./request";
import {
  DEFAULT_CUSTOM_DISPATCH_DAYS,
  DEFAULT_CUSTOM_MONTHLY_LIMIT,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  getDefaultStoreSettings,
  normalizeAvailabilityPayload,
} from "./storeSettingsHelpers";

export {
  DEFAULT_CUSTOM_DISPATCH_DAYS,
  DEFAULT_CUSTOM_MONTHLY_LIMIT,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  getDefaultStoreSettings,
  normalizeAvailabilityPayload,
};

const STORE_SETTINGS_CACHE_KEY = "puchi-store-settings-v1";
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
          .select("custom_dispatch_working_days, custom_monthly_order_limit, custom_slots_override")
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

export const updateStoreSettings = async ({
  customDispatchWorkingDays,
  customMonthlyOrderLimit,
  customSlotsOverride,
}) => {
  const dispatchDays = Math.max(
    1,
    Math.min(60, Math.round(Number(customDispatchWorkingDays) || DEFAULT_CUSTOM_DISPATCH_DAYS)),
  );
  const monthlyLimit = Math.max(
    0,
    Math.min(1000, Math.round(Number(customMonthlyOrderLimit ?? DEFAULT_CUSTOM_MONTHLY_LIMIT))),
  );
  const overrideValue =
    customSlotsOverride === null || customSlotsOverride === undefined || customSlotsOverride === ""
      ? null
      : Math.max(0, Math.min(1000, Math.round(Number(customSlotsOverride))));

  const { error } = await withRequestTimeout(
    supabase
      .from("store_settings")
      .upsert(
        {
          id: "default",
          custom_dispatch_working_days: dispatchDays,
          custom_monthly_order_limit: monthlyLimit,
          custom_slots_override: overrideValue,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      ),
  );

  if (error) throw error;

  invalidateStoreSettingsCache();
  return fetchStoreSettings({ forceRefresh: true });
};
