import { CUSTOM_UPLOADS_BUCKET, extractCustomUploadPath } from "./mediaHelpers";
import { supabase } from "./supabase";

export { CUSTOM_UPLOADS_BUCKET, extractCustomUploadPath };

export const createCustomUploadSignedUrl = async (value, expiresInSeconds = 3600) => {
  const path = extractCustomUploadPath(value);
  if (!path) {
    if (/^https?:\/\//i.test(String(value || ""))) {
      return String(value);
    }
    throw new Error("Reference image path is missing.");
  }

  const { data, error } = await supabase.storage
    .from(CUSTOM_UPLOADS_BUCKET)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw error || new Error("Could not generate a secure link for this image.");
  }

  return data.signedUrl;
};
