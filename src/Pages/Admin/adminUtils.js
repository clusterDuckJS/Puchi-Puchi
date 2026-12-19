import { convertImageToWebp } from "../../utils/images";
import { supabase } from "../../utils/supabase";

export const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export const USER_DISPLAY_ID_START = 1;
export const SITE_ASSETS_BUCKET = "site-assets";
export const PRODUCT_ASSETS_FOLDER = "products";
export const ADDON_ASSETS_FOLDER = "addons";
export const GALLERY_ASSETS_FOLDER = "gallery";
export const SITE_ASSET_MAX_BYTES = 10 * 1024 * 1024;
export const SITE_ASSET_MIME_TYPES = new Map([
  ["avif", "image/avif"],
  ["gif", "image/gif"],
  ["jpeg", "image/jpeg"],
  ["jpg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
]);
export const SITE_ASSET_CONTENT_TYPES = new Set(SITE_ASSET_MIME_TYPES.values());
export const SITE_ASSET_IMAGE_ACCEPT = [...SITE_ASSET_CONTENT_TYPES].join(",");
export const SITE_ASSET_ALLOWED_LABEL = "JPG, PNG, WEBP, GIF, or AVIF";
export const ADMIN_REVIEW_REPLY_NAME = "Puchi Puchi";
export const ADMIN_REVIEW_REPLY_SCHEMA_ERROR =
  "Review replies need the latest Supabase migration. Refresh the admin page, then try again.";

export const PRODUCT_CATEGORY_OPTIONS = [
  "Controversial",
  "Gods",
  "Funko",
  "Gaming",
  "TV Show",
  "Movie",
  "Pets",
  "Made Just for You",
  "Keychains",
];

export const isMissingReviewReplyColumnError = (error, columnName) => (
  error?.message?.includes(columnName) &&
  error?.message?.includes("schema cache")
);

export const isCancelledOrder = (status) => {
  const normalized = String(status || "").trim().toLowerCase();
  return normalized === "cancelled" || normalized === "canceled";
};

export const normalizeListValue = (value = "") => String(value).trim().replace(/\s+/g, " ");
export const getCategoryKey = (category) => normalizeListValue(category).toLowerCase();

export const mergeCategoryOptions = (...categoryGroups) => {
  const seen = new Set();

  return categoryGroups
    .flat()
    .map(normalizeListValue)
    .filter(Boolean)
    .filter((category) => {
      const key = getCategoryKey(category);

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });
};

export const hasCategory = (categories, category) => {
  const key = getCategoryKey(category);
  return Boolean(key) && categories.some((item) => getCategoryKey(item) === key);
};

export const removeCategoryFromList = (categories, category) => {
  const key = getCategoryKey(category);
  return categories.filter((item) => getCategoryKey(item) !== key);
};

export const getFileExtension = (fileName = "") => (
  fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || ""
);

export const getSiteAssetFileInfo = (file) => {
  if (!file) {
    throw new Error("Choose an image to upload.");
  }

  const fileExtension = getFileExtension(file.name);
  const inferredType = SITE_ASSET_MIME_TYPES.get(fileExtension);
  const contentType = SITE_ASSET_CONTENT_TYPES.has(file.type)
    ? file.type
    : inferredType;

  if (!contentType) {
    throw new Error(`Upload ${SITE_ASSET_ALLOWED_LABEL} images only.`);
  }

  if (file.size > SITE_ASSET_MAX_BYTES) {
    throw new Error("Image must be 10MB or smaller.");
  }

  const contentExtension = [...SITE_ASSET_MIME_TYPES.entries()]
    .find(([, mimeType]) => mimeType === contentType)?.[0] || "jpg";

  return {
    contentType,
    extension: fileExtension && SITE_ASSET_MIME_TYPES.has(fileExtension)
      ? fileExtension.replace("jpeg", "jpg")
      : contentExtension.replace("jpeg", "jpg"),
  };
};

export const isSiteAssetImageName = (fileName = "") => (
  SITE_ASSET_MIME_TYPES.has(getFileExtension(fileName))
);

export const createStorageAssetName = (extension) => {
  const randomId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${Date.now()}-${randomId}.${extension}`;
};

export const getSiteAssetUploadErrorMessage = (error) => {
  const message = error?.message || "";

  if (message.toLowerCase().includes("row-level security")) {
    return "Supabase blocked the upload. Apply the latest site-assets storage policy migration, then confirm this account still has the admin role.";
  }

  return message || "We could not upload that image.";
};

export const uploadSiteAssetImage = async (file, folder) => {
  getSiteAssetFileInfo(file);
  const webpFile = await convertImageToWebp(file, { maxDimension: 1200, quality: 0.8 });
  const filePath = `${folder}/${createStorageAssetName("webp")}`;
  const { error } = await supabase.storage
    .from(SITE_ASSETS_BUCKET)
    .upload(filePath, webpFile, {
      cacheControl: "31536000",
      contentType: "image/webp",
      upsert: false,
    });

  if (error) throw new Error(getSiteAssetUploadErrorMessage(error));

  const { data } = supabase.storage
    .from(SITE_ASSETS_BUCKET)
    .getPublicUrl(filePath);

  return {
    path: filePath,
    publicUrl: data.publicUrl,
  };
};

export const centsToRupees = (value) => {
  if (value === null || value === undefined) return "";
  return String(value / 100);
};

export const rupeesToCents = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : NaN;
};

export const getProfileName = (profile) => (
  [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
  profile?.email ||
  "Customer"
);

export const formatDisplayId = (value) => String(value).padStart(4, "0");

export const withSequentialDisplayIds = (items, startAt) => {
  const displayIdsById = [...items]
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))
    .reduce((map, item, index) => ({
      ...map,
      [item.id]: formatDisplayId(startAt + index),
    }), {});

  return items.map((item) => ({
    ...item,
    display_id: displayIdsById[item.id],
  }));
};
