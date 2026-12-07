export const CUSTOM_UPLOADS_BUCKET = "custom-uploads";
const CUSTOM_UPLOADS_URL_MARKER = "/storage/v1/object/";

/**
 * Extracts the storage object path for a custom upload whether stored as a
 * relative path (`userId/file.webp`) or a legacy Supabase public/signed URL.
 */
export const extractCustomUploadPath = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";

  if (!/^https?:\/\//i.test(raw)) {
    return raw.replace(/^\/+/, "");
  }

  try {
    const parsed = new URL(raw);
    const markerIndex = parsed.pathname.indexOf(CUSTOM_UPLOADS_URL_MARKER);
    if (markerIndex === -1) return "";

    const remainder = parsed.pathname.slice(markerIndex + CUSTOM_UPLOADS_URL_MARKER.length);
    const segments = remainder.split("/").filter(Boolean);

    if (segments.length >= 3 && segments[1] === CUSTOM_UPLOADS_BUCKET) {
      return decodeURIComponent(segments.slice(2).join("/"));
    }

    if (segments.length >= 2 && segments[0] === CUSTOM_UPLOADS_BUCKET) {
      return decodeURIComponent(segments.slice(1).join("/"));
    }
  } catch {
    return "";
  }

  return "";
};

export const getGalleryItemTimestamp = (item) => {
  const dateString = item?.createdAt || item?.created_at || item?.updatedAt || item?.updated_at;
  if (dateString) {
    const parsed = Date.parse(dateString);
    if (Number.isFinite(parsed)) return parsed;
  }

  const prefixMatch = String(item?.name || "").match(/^(\d{10,16})-/);
  if (prefixMatch) {
    const numeric = Number(prefixMatch[1]);
    if (Number.isFinite(numeric)) return numeric;
  }

  return 0;
};

export const sortGalleryItemsNewestFirst = (items = []) => (
  [...items].sort((first, second) => {
    const timeDiff = getGalleryItemTimestamp(second) - getGalleryItemTimestamp(first);
    if (timeDiff !== 0) return timeDiff;

    return String(second?.name || "").localeCompare(String(first?.name || ""));
  })
);
