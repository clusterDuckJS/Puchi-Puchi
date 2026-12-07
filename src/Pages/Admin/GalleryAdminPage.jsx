import { useCallback, useEffect, useState } from "react";
import { LuTrash2, LuUpload } from "react-icons/lu";
import { fetchGalleryImages, invalidateGalleryCache } from "../../utils/catalogCache";
import { isTimeoutError } from "../../utils/request";
import { supabase } from "../../utils/supabase";
import { PageHeader } from "./AdminShared";
import {
  GALLERY_ASSETS_FOLDER,
  SITE_ASSET_IMAGE_ACCEPT,
  SITE_ASSETS_BUCKET,
  uploadSiteAssetImage,
} from "./adminUtils";

function GalleryAdminPage() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingPath, setDeletingPath] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadGalleryImages = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const galleryImages = await fetchGalleryImages({ forceRefresh: true });
      setImages(galleryImages);
    } catch (fetchError) {
      console.error("Admin gallery fetch error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Gallery images are taking too long to load. Please refresh in a moment."
          : fetchError.message || "We could not load gallery images.",
      );
      setImages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGalleryImages();
  }, [loadGalleryImages]);

  const uploadGalleryImages = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";

    if (files.length === 0) return;

    setUploading(true);
    setError("");
    setSuccessMessage("");

    try {
      for (const file of files) {
        await uploadSiteAssetImage(file, GALLERY_ASSETS_FOLDER);
      }

      invalidateGalleryCache();
      await loadGalleryImages();
      setSuccessMessage(
        files.length === 1
          ? "Gallery image uploaded as WebP."
          : `${files.length} gallery images uploaded as WebP.`,
      );
    } catch (uploadError) {
      console.error("Gallery image upload error:", uploadError);
      setError(uploadError.message || "We could not upload that gallery image.");
    } finally {
      setUploading(false);
    }
  };

  const deleteGalleryImage = async (image) => {
    const shouldDelete = window.confirm("Delete this image from the public gallery?");

    if (!shouldDelete) return;

    setDeletingPath(image.path);
    setError("");
    setSuccessMessage("");

    const { error: deleteError } = await supabase.storage
      .from(SITE_ASSETS_BUCKET)
      .remove([image.path]);

    if (deleteError) {
      console.error("Gallery image delete error:", deleteError);
      setError(deleteError.message);
      setDeletingPath("");
      return;
    }

    invalidateGalleryCache();
    setImages((current) => current.filter((item) => item.path !== image.path));
    setSuccessMessage("Gallery image deleted.");
    setDeletingPath("");
  };

  return (
    <>
      <PageHeader
        title="Gallery"
        description="Upload and manage the images shown on the public gallery page. Newly uploaded images appear first."
        action={
          <label className={`admin-gallery-upload ${uploading ? "is-disabled" : ""}`}>
            <input
              type="file"
              accept={SITE_ASSET_IMAGE_ACCEPT}
              multiple
              disabled={uploading}
              onChange={uploadGalleryImages}
            />
            <LuUpload />
            <span>{uploading ? "Uploading..." : "Upload Images"}</span>
          </label>
        }
      />

      {successMessage && <p className="admin-status-message admin-form-success">{successMessage}</p>}
      {loading && <p className="admin-status-message">Loading gallery...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && images.length === 0 && (
        <p className="admin-status-message">No gallery images found.</p>
      )}

      {!loading && images.length > 0 && (
        <div className="admin-gallery-grid">
          {images.map((image) => (
            <article className="admin-gallery-card" key={image.path}>
              <img src={image.url} alt="" loading="lazy" />
              <div>
                <p>{image.name}</p>
                <button
                  type="button"
                  className="admin-gallery-delete"
                  disabled={deletingPath === image.path || uploading}
                  onClick={() => deleteGalleryImage(image)}
                >
                  <LuTrash2 />
                  <span>{deletingPath === image.path ? "Deleting..." : "Delete"}</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export default GalleryAdminPage;
