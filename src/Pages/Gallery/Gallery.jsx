import { useCallback, useEffect, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuImage, LuX } from "react-icons/lu";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { fetchGalleryImages } from "../../utils/catalogCache";
import { isTimeoutError } from "../../utils/request";
import { buildBreadcrumbSchema } from "../../utils/seo";
import "./gallery.css";

const GALLERY_BREADCRUMBS = buildBreadcrumbSchema([
  { name: "Home", url: "/" },
  { name: "Gallery", url: "/gallery" },
]);

const getGalleryAlt = (name = "", index = 0) => {
  const base = String(name)
    .replace(/\.[^.]+$/, "")
    .replace(/^\d{10,}-/, "")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "")
    .replace(/[-_]+/g, " ")
    .trim();

  if (base.length >= 3) {
    return `${base} — handmade Puchi Puchi resin figurine`;
  }
  return `Finished handmade Puchi Puchi custom resin figurine from Kollam studio #${index + 1}`;
};

function Gallery() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(null);

  useEffect(() => {
    let isCurrent = true;

    const loadGallery = async () => {
      setLoading(true);
      setErrorMessage("");

      try {
        const galleryImages = await fetchGalleryImages();
        if (!isCurrent) return;
        setImages(galleryImages);
      } catch (error) {
        if (!isCurrent) return;

        console.error("Gallery load error:", error);
        setErrorMessage(
          isTimeoutError(error)
            ? "The gallery is taking too long to load. Please refresh in a moment."
            : "We could not load the gallery right now."
        );
        setImages([]);
      } finally {
        if (isCurrent) {
          setLoading(false);
        }
      }
    };

    loadGallery();

    return () => {
      isCurrent = false;
    };
  }, []);

  const closeLightbox = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  const showPrevious = useCallback(() => {
    setSelectedIndex((current) => (
      current === null || images.length === 0
        ? null
        : (current - 1 + images.length) % images.length
    ));
  }, [images.length]);

  const showNext = useCallback(() => {
    setSelectedIndex((current) => (
      current === null || images.length === 0
        ? null
        : (current + 1) % images.length
    ));
  }, [images.length]);

  useEffect(() => {
    if (selectedIndex === null) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeLightbox();
      if (event.key === "ArrowLeft") showPrevious();
      if (event.key === "ArrowRight") showNext();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeLightbox, selectedIndex, showNext, showPrevious]);

  const activeImage = selectedIndex !== null ? images[selectedIndex] : null;

  return (
    <main className="gallery-page">
      <SeoHead
        title="Gallery | Finished Custom Figurines & Creations | Puchi Puchi"
        description="See finished custom chibi figurines, personalized gifts, pet busts, and resin collectibles crafted at the Puchi Puchi studio in Kollam, Kerala."
        canonicalPath="/gallery"
        jsonLd={GALLERY_BREADCRUMBS}
      />

      <section className="gallery-hero">
        <small className="tag color-primary bold-700">Puchi Moments</small>
        <h1 className="bold-800 center">Gallery</h1>
        <p className="center">
          A little wall of handmade favorites, custom gifts, and finished chibi keepsakes.
        </p>
      </section>

      <section className="gallery-section" aria-label="Gallery images">
        {loading && (
          <div className="gallery-grid" aria-label="Loading gallery">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div className="gallery-skeleton" key={item} />
            ))}
          </div>
        )}

        {!loading && errorMessage && (
          <p className="gallery-status">{errorMessage}</p>
        )}

        {!loading && !errorMessage && images.length === 0 && (
          <div className="gallery-empty">
            <LuImage />
            <h2>No gallery images yet</h2>
            <p>Finished pieces will appear here once images are added.</p>
          </div>
        )}

        {!loading && !errorMessage && images.length > 0 && (
          <div className="gallery-grid">
            {images.map((image, index) => (
              <article className="gallery-card" key={image.id}>
                <button
                  type="button"
                  className="gallery-card-button"
                  onClick={() => setSelectedIndex(index)}
                  aria-label={`Open finished figurine photo ${index + 1} of ${images.length}`}
                >
                  <img
                    src={image.url}
                    alt={getGalleryAlt(image.name, index)}
                    width="600"
                    height="600"
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {activeImage && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Gallery photo ${selectedIndex + 1} of ${images.length}`}
          onClick={closeLightbox}
        >
          <div className="gallery-lightbox-content" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="gallery-lightbox-close"
              onClick={closeLightbox}
              aria-label="Close photo preview"
            >
              <LuX />
            </button>

            {images.length > 1 && (
              <button
                type="button"
                className="gallery-lightbox-nav prev"
                onClick={showPrevious}
                aria-label="Previous photo"
              >
                <LuChevronLeft />
              </button>
            )}

            <img
              src={activeImage.url}
              alt={getGalleryAlt(activeImage.name, selectedIndex)}
            />

            {images.length > 1 && (
              <button
                type="button"
                className="gallery-lightbox-nav next"
                onClick={showNext}
                aria-label="Next photo"
              >
                <LuChevronRight />
              </button>
            )}

            <span className="gallery-lightbox-counter">
              {selectedIndex + 1} / {images.length}
            </span>
          </div>
        </div>
      )}
    </main>
  );
}

export default Gallery;
