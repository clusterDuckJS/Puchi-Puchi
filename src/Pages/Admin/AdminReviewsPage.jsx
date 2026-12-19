import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  LuCamera,
  LuCheck,
  LuChevronDown,
  LuEye,
  LuEyeOff,
  LuMessageSquare,
  LuPlus,
  LuStar,
  LuTrash2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import { formatShortDate } from "../../utils/orders";
import { parseListField } from "../../utils/products";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { deleteReviewImage, uploadReviewImage } from "../../utils/reviews";
import { supabase } from "../../utils/supabase";
import { PageHeader, SearchField } from "./AdminShared";
import {
  ADMIN_REVIEW_REPLY_NAME,
  ADMIN_REVIEW_REPLY_SCHEMA_ERROR,
  isMissingReviewReplyColumnError,
} from "./adminUtils";
import { formatPercent } from "./analyticsMetrics";
import { computeReviewAnalytics } from "./crmMetrics";

const createBlankAdminReviewForm = () => ({
  reviewer_first_name: "",
  place: "",
  product_name: "",
  rating: "5",
  review_text: "",
  review_date: new Date().toISOString().slice(0, 10),
  is_approved: true,
});

function AddReviewModal({
  open,
  onClose,
  form,
  onFormChange,
  onProductInputChange,
  onSelectProduct,
  reviewProducts,
  filteredReviewProducts,
  selectedReviewProduct,
  isProductMenuOpen,
  setIsProductMenuOpen,
  reviewImageInputRef,
  reviewImageFile,
  reviewImagePreview,
  onReviewImageChange,
  onClearReviewImage,
  onSubmit,
  saving,
  error,
}) {
  const dialogRef = useRef(null);
  const pointerDownOutsideRef = useRef(false);
  const headingId = useId();
  const formId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isPointerOutside = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="admin-order-dialog admin-review-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        if (dialog) pointerDownOutsideRef.current = isPointerOutside(event, dialog);
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (dialog && pointerDownOutsideRef.current && isPointerOutside(event, dialog) && !saving) {
          onClose();
        }
        pointerDownOutsideRef.current = false;
      }}
    >
      <div className="admin-order-dialog-shell">
        <header className="admin-order-dialog-header">
          <div>
            <span className="admin-page-eyebrow">Customer Proof</span>
            <h1 id={headingId}>Add Review</h1>
            <p>Add a verified review from WhatsApp, Instagram, or legacy records.</p>
          </div>
          <button
            type="button"
            className="admin-dialog-close-btn"
            onClick={onClose}
            aria-label="Close add review dialog"
            disabled={saving}
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        <form className="admin-add-order-form" onSubmit={onSubmit}>
          <fieldset className="admin-dialog-section">
            <legend>Reviewer &amp; Product</legend>

            <div className="admin-form-grid">
              <div className="admin-field">
                <label htmlFor={`${formId}-name`}>First name</label>
                <input
                  id={`${formId}-name`}
                  type="text"
                  value={form.reviewer_first_name}
                  onChange={(event) => onFormChange("reviewer_first_name", event.target.value.slice(0, 40))}
                  maxLength={40}
                  required
                  autoFocus
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-place`}>City / Place</label>
                <input
                  id={`${formId}-place`}
                  type="text"
                  value={form.place}
                  onChange={(event) => onFormChange("place", event.target.value.slice(0, 80))}
                  maxLength={80}
                  required
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-product`}>Product name</label>
                <div className="admin-product-combobox">
                  <input
                    id={`${formId}-product`}
                    type="text"
                    value={form.product_name}
                    onChange={(event) => onProductInputChange(event.target.value)}
                    onFocus={() => setIsProductMenuOpen(true)}
                    onBlur={() => window.setTimeout(() => setIsProductMenuOpen(false), 120)}
                    maxLength={120}
                    role="combobox"
                    aria-expanded={isProductMenuOpen}
                    aria-controls="admin-review-product-options"
                    aria-autocomplete="list"
                    autoComplete="off"
                    placeholder="Start typing a product"
                    required
                  />
                  <LuChevronDown aria-hidden="true" />
                  {isProductMenuOpen && (
                    <div className="admin-product-options" id="admin-review-product-options" role="listbox">
                      {filteredReviewProducts.length > 0 ? (
                        filteredReviewProducts.map((product) => {
                          const categories = parseListField(product.categories || product.category);

                          return (
                            <button
                              type="button"
                              role="option"
                              aria-selected={selectedReviewProduct?.id === product.id}
                              key={product.id}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => onSelectProduct(product)}
                            >
                              <span>{product.name}</span>
                              <small>
                                {categories.length ? categories.join(", ") : "Uncategorized"}
                                {product.is_active === false ? " - hidden" : ""}
                              </small>
                            </button>
                          );
                        })
                      ) : (
                        <p>{reviewProducts.length ? "No matching products." : "Loading products..."}</p>
                      )}
                    </div>
                  )}
                </div>
                <small className="admin-field-help">Choose one of the products in your catalog.</small>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-rating`}>Rating</label>
                <select
                  id={`${formId}-rating`}
                  value={form.rating}
                  onChange={(event) => onFormChange("rating", event.target.value)}
                >
                  <option value="5">5 stars</option>
                  <option value="4">4 stars</option>
                  <option value="3">3 stars</option>
                  <option value="2">2 stars</option>
                  <option value="1">1 star</option>
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-date`}>Review date</label>
                <input
                  id={`${formId}-date`}
                  type="date"
                  value={form.review_date}
                  onChange={(event) => onFormChange("review_date", event.target.value)}
                  required
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-text`}>Review quote</label>
                <textarea
                  id={`${formId}-text`}
                  value={form.review_text}
                  onChange={(event) => onFormChange("review_text", event.target.value.slice(0, 1000))}
                  rows={4}
                  maxLength={1000}
                  required
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label className="admin-file-upload-button admin-review-image-upload">
                  <input
                    ref={reviewImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={onReviewImageChange}
                  />
                  <LuUpload aria-hidden="true" />
                  <span>Add review photo (optional)</span>
                </label>
                <small className="admin-field-help">
                  Converted to WebP automatically (10MB max).
                </small>
              </div>

              {reviewImagePreview && (
                <div className="admin-review-image-preview admin-form-wide">
                  <img src={reviewImagePreview} alt="Review upload preview" />
                  <div>
                    <strong>{reviewImageFile?.name}</strong>
                    <span>Will be saved as WebP</span>
                  </div>
                  <button type="button" onClick={onClearReviewImage} aria-label="Remove review image">
                    <LuX aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="admin-form-wide">
                <label className="admin-check">
                  <input
                    type="checkbox"
                    checked={form.is_approved}
                    onChange={(event) => onFormChange("is_approved", event.target.checked)}
                  />
                  <span>Publish on the storefront immediately</span>
                </label>
              </div>
            </div>
          </fieldset>

          {error && <p className="admin-form-error text-error" role="alert">{error}</p>}

          <div className="admin-dialog-actions">
            <button type="button" className="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button className="admin-add-product" type="submit" disabled={saving}>
              <LuCheck aria-hidden="true" />
              <span>{saving ? "Saving..." : "Save Review"}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function AdminReviewsPage() {
  const reviewImageInputRef = useRef(null);
  const [reviews, setReviews] = useState([]);
  const [form, setForm] = useState(createBlankAdminReviewForm);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [reviewProducts, setReviewProducts] = useState([]);
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ratingFilter, setRatingFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingReplyId, setSavingReplyId] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewImageFile, setReviewImageFile] = useState(null);
  const [reviewImagePreview, setReviewImagePreview] = useState("");

  useEffect(() => () => {
    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview);
  }, [reviewImagePreview]);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data, error: fetchError } = await withRequestTimeout(supabase
        .from("reviews")
        .select("*")
        .order("review_date", { ascending: false })
        .order("created_at", { ascending: false }));

      if (fetchError) throw fetchError;

      setReviews(data || []);
      setReplyDrafts(Object.fromEntries((data || []).map((review) => [
        review.id,
        review.admin_reply_text || "",
      ])));
    } catch (fetchError) {
      console.error("Admin reviews error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Reviews are taking too long to load. Please refresh in a moment."
          : "We could not load reviews right now.",
      );
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReviewProducts = useCallback(async () => {
    try {
      const { data, error: fetchError } = await withRequestTimeout(supabase
        .from("products")
        .select("id, name, categories, category, is_active")
        .order("name", { ascending: true }));

      if (fetchError) throw fetchError;

      setReviewProducts(data || []);
    } catch (fetchError) {
      console.error("Admin review products error:", fetchError);
      setReviewProducts([]);
    }
  }, []);

  useEffect(() => {
    fetchReviews();
    fetchReviewProducts();
  }, [fetchReviews, fetchReviewProducts]);

  const analytics = useMemo(() => computeReviewAnalytics(reviews), [reviews]);

  const filteredReviews = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    const matching = reviews.filter((review) => {
      if (statusFilter === "pending" && review.is_approved) return false;
      if (statusFilter === "approved" && !review.is_approved) return false;
      if (statusFilter === "photos" && !review.review_image_url) return false;
      if (statusFilter === "unreplied" && String(review.admin_reply_text || "").trim()) return false;

      if (ratingFilter !== "all" && Math.round(Number(review.rating) || 0) !== Number(ratingFilter)) {
        return false;
      }

      if (!searchTerm) return true;

      return [
        review.reviewer_first_name,
        review.place,
        review.product_name,
        review.review_text,
        review.admin_reply_text,
      ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm);
    });

    if (sortBy === "rating_desc") {
      return [...matching].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
    }

    if (sortBy === "rating_asc") {
      return [...matching].sort((a, b) => (Number(a.rating) || 0) - (Number(b.rating) || 0));
    }

    return matching;
  }, [query, ratingFilter, reviews, sortBy, statusFilter]);

  const filteredReviewProducts = useMemo(() => {
    const searchTerm = form.product_name.trim().toLowerCase();
    const products = reviewProducts.filter((product) => product.name);

    if (!searchTerm) return products.slice(0, 8);

    return products
      .filter((product) => {
        const categories = parseListField(product.categories || product.category).join(" ");

        return [product.name, categories]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(searchTerm);
      })
      .slice(0, 8);
  }, [form.product_name, reviewProducts]);

  const selectedReviewProduct = useMemo(() => {
    const productName = form.product_name.trim().toLowerCase();

    if (!productName) return null;

    return reviewProducts.find((product) => (
      product.name?.trim().toLowerCase() === productName
    )) || null;
  }, [form.product_name, reviewProducts]);

  const handleFormChange = (field, value) => {
    setFormError("");
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleProductInputChange = (value) => {
    handleFormChange("product_name", value.slice(0, 120));
    setIsProductMenuOpen(true);
  };

  const selectReviewProduct = (product) => {
    handleFormChange("product_name", product.name || "");
    setIsProductMenuOpen(false);
  };

  const clearReviewImage = () => {
    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview);
    setReviewImageFile(null);
    setReviewImagePreview("");

    if (reviewImageInputRef.current) {
      reviewImageInputRef.current.value = "";
    }
  };

  const handleReviewImageChange = (event) => {
    const file = event.target.files?.[0];
    setFormError("");

    if (!file) {
      clearReviewImage();
      return;
    }

    const fileType = String(file.type || "").toLowerCase();
    if (!fileType.startsWith("image/") || fileType === "image/svg+xml") {
      clearReviewImage();
      setFormError("Please choose a JPG, PNG, WEBP, GIF, or AVIF image file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      clearReviewImage();
      setFormError("Review images must be 10MB or smaller.");
      return;
    }

    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview);
    setReviewImageFile(file);
    setReviewImagePreview(URL.createObjectURL(file));
  };

  const saveReview = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    setMessage("");

    const payload = {
      reviewer_first_name: form.reviewer_first_name.trim(),
      place: form.place.trim(),
      product_id: selectedReviewProduct?.id || null,
      product_name: form.product_name.trim(),
      rating: Number(form.rating),
      review_text: form.review_text.trim(),
      review_date: form.review_date,
      is_approved: form.is_approved,
      source: "legacy",
    };

    if (!payload.reviewer_first_name || !payload.place || !payload.product_name || !payload.review_text) {
      setFormError("Please fill every review field.");
      setSaving(false);
      return;
    }

    if (!selectedReviewProduct) {
      setFormError("Please choose a product from the list.");
      setSaving(false);
      setIsProductMenuOpen(true);
      return;
    }

    let uploadedImagePath = "";

    try {
      if (reviewImageFile) {
        const { data: authData, error: authError } = await supabase.auth.getUser();

        if (authError || !authData.user) {
          throw new Error("Please log in again before uploading a review image.");
        }

        const uploadedImage = await uploadReviewImage({
          file: reviewImageFile,
          userId: authData.user.id,
        });
        uploadedImagePath = uploadedImage.path;
        payload.review_image_url = uploadedImage.publicUrl;
      }

      const { error: insertError } = await supabase
        .from("reviews")
        .insert(payload);

      if (insertError) throw insertError;
    } catch (saveError) {
      if (uploadedImagePath) {
        try {
          await deleteReviewImage(uploadedImagePath);
        } catch (cleanupError) {
          console.error("Admin review image cleanup error:", cleanupError);
        }
      }

      setFormError(saveError.message || "We could not save that review.");
      setSaving(false);
      return;
    }

    setForm(createBlankAdminReviewForm());
    clearReviewImage();
    setMessage("Review saved.");
    setSaving(false);
    setIsAddModalOpen(false);
    await fetchReviews();
  };

  const updateReviewApproval = async (review, isApproved) => {
    setError("");
    setMessage("");

    const { error: updateError } = await supabase
      .from("reviews")
      .update({ is_approved: isApproved })
      .eq("id", review.id);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setReviews((current) => current.map((item) => (
      item.id === review.id ? { ...item, is_approved: isApproved } : item
    )));
    setMessage(isApproved ? "Review approved and live on storefront." : "Review hidden from storefront.");
  };

  const handleReplyChange = (reviewId, value) => {
    setError("");
    setMessage("");
    setReplyDrafts((current) => ({
      ...current,
      [reviewId]: value.slice(0, 1000),
    }));
  };

  const saveReviewReply = async (review) => {
    const replyText = (replyDrafts[review.id] ?? review.admin_reply_text ?? "").trim();
    const replyDate = replyText ? new Date().toISOString() : null;

    setSavingReplyId(review.id);
    setError("");
    setMessage("");

    let savedReplyDate = replyDate;
    let { error: updateError } = await supabase
      .from("reviews")
      .update({
        admin_reply_text: replyText || null,
        admin_reply_date: replyDate,
      })
      .eq("id", review.id);

    if (isMissingReviewReplyColumnError(updateError, "admin_reply_date")) {
      savedReplyDate = review.admin_reply_date || null;
      ({ error: updateError } = await supabase
        .from("reviews")
        .update({
          admin_reply_text: replyText || null,
        })
        .eq("id", review.id));
    }

    if (updateError) {
      setError(
        isMissingReviewReplyColumnError(updateError, "admin_reply_text")
          ? ADMIN_REVIEW_REPLY_SCHEMA_ERROR
          : updateError.message,
      );
      setSavingReplyId("");
      return;
    }

    setReviews((current) => current.map((item) => (
      item.id === review.id
        ? {
          ...item,
          admin_reply_text: replyText || null,
          admin_reply_date: savedReplyDate,
        }
        : item
    )));
    setReplyDrafts((current) => ({
      ...current,
      [review.id]: replyText,
    }));
    const replySaveMessage = replyText && !review.is_approved
      ? "Reply saved. It will show once this review is approved."
      : `Reply saved as ${ADMIN_REVIEW_REPLY_NAME}.`;

    setMessage(replyText ? replySaveMessage : "Reply removed.");
    setSavingReplyId("");
  };

  const getReviewReplyDraft = (review) => (
    replyDrafts[review.id] ?? review.admin_reply_text ?? ""
  );

  const getReviewReplyButtonLabel = (review) => {
    const replyText = getReviewReplyDraft(review).trim();

    if (savingReplyId === review.id) return "Saving...";
    if (!replyText && review.admin_reply_text) return "Remove Reply";
    return "Save Reply";
  };

  const isReviewReplySaveDisabled = (review) => (
    savingReplyId === review.id ||
    (!review.admin_reply_text && !getReviewReplyDraft(review).trim())
  );

  const deleteReview = async (review) => {
    const shouldDelete = window.confirm(`Delete review from ${review.reviewer_first_name}?`);

    if (!shouldDelete) return;

    setError("");
    setMessage("");

    const { error: deleteError } = await supabase
      .from("reviews")
      .delete()
      .eq("id", review.id);

    if (deleteError) {
      setError(deleteError.message);
      return;
    }

    if (review.review_image_url) {
      const marker = "/storage/v1/object/public/review-images/";
      const rawUrl = String(review.review_image_url);
      const markerIndex = rawUrl.indexOf(marker);
      if (markerIndex !== -1) {
        const storagePath = decodeURIComponent(rawUrl.slice(markerIndex + marker.length).split("?")[0]);
        if (storagePath) {
          await deleteReviewImage(storagePath).catch((cleanupError) => {
            console.error("Review image cleanup error:", cleanupError);
          });
        }
      }
    }

    setReviews((current) => current.filter((item) => item.id !== review.id));
    setMessage("Review deleted.");
  };

  return (
    <>
      <PageHeader
        eyebrow={`${analytics.total} review${analytics.total === 1 ? "" : "s"} · ${analytics.pendingCount} pending`}
        title="Reviews"
        description="Moderate customer submissions, track rating distribution, and reply publicly as Puchi Puchi."
        action={
          <div className="admin-header-controls">
            <SearchField placeholder="Search reviewer, product, quote..." value={query} onChange={setQuery} />
            <button
              type="button"
              className="admin-add-product"
              onClick={() => {
                setFormError("");
                setIsAddModalOpen(true);
              }}
            >
              <LuPlus aria-hidden="true" />
              <span>Add Review</span>
            </button>
          </div>
        }
      />

      {!loading && (
        <div className="admin-reviews-summary-grid">
          <div className="admin-mini-summary-row admin-reviews-kpis">
            <div className="admin-mini-stat">
              <span>Approved Average</span>
              <strong>{analytics.avgRating > 0 ? `${analytics.avgRating.toFixed(1)} ★` : "—"}</strong>
              <small>{analytics.approvedCount} published</small>
            </div>
            <button
              type="button"
              className={`admin-mini-stat admin-stat-btn ${statusFilter === "pending" ? "is-selected" : ""}`}
              onClick={() => setStatusFilter((prev) => (prev === "pending" ? "all" : "pending"))}
            >
              <span>Awaiting Approval</span>
              <strong>{analytics.pendingCount}</strong>
              <small>{analytics.pendingCount > 0 ? "Click to review" : "All moderated"}</small>
            </button>
            <button
              type="button"
              className={`admin-mini-stat admin-stat-btn ${statusFilter === "photos" ? "is-selected" : ""}`}
              onClick={() => setStatusFilter((prev) => (prev === "photos" ? "all" : "photos"))}
            >
              <span>With Photos</span>
              <strong>{analytics.withPhotosCount}</strong>
              <small>{formatPercent(analytics.total > 0 ? analytics.withPhotosCount / analytics.total : 0, 0)} photo rate</small>
            </button>
            <button
              type="button"
              className={`admin-mini-stat admin-stat-btn ${statusFilter === "unreplied" ? "is-selected" : ""}`}
              onClick={() => setStatusFilter((prev) => (prev === "unreplied" ? "all" : "unreplied"))}
            >
              <span>Reply Coverage</span>
              <strong>{formatPercent(analytics.approvedReplyRate, 0)}</strong>
              <small>{analytics.unrepliedApprovedCount} approved unreplied</small>
            </button>
          </div>

          <section className="admin-panel admin-rating-dist-panel">
            <div className="admin-panel-head">
              <div>
                <h2>Rating Distribution</h2>
                <p>Click a star tier to filter reviews</p>
              </div>
              {analytics.topProducts.length > 0 && (
                <div className="admin-review-top-chips">
                  {analytics.topProducts.slice(0, 3).map((item) => (
                    <button
                      type="button"
                      key={item.name}
                      className="admin-stock-chip admin-chip-btn"
                      onClick={() => setQuery((current) => (current === item.name ? "" : item.name))}
                    >
                      {item.name}: <strong>{item.count}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-rating-bars">
              {analytics.distribution.map((bucket) => {
                const isActive = ratingFilter === String(bucket.stars);
                return (
                  <button
                    key={bucket.stars}
                    type="button"
                    className={`admin-rating-bar-row ${isActive ? "is-active" : ""}`}
                    aria-pressed={isActive}
                    onClick={() => setRatingFilter((prev) => (prev === String(bucket.stars) ? "all" : String(bucket.stars)))}
                  >
                    <span className="admin-rating-star-label">{bucket.stars} ★</span>
                    <div className="admin-bar-track" aria-hidden="true">
                      <div
                        className="admin-bar-fill is-secondary"
                        style={{ width: `${bucket.count > 0 ? Math.max(4, Math.round(bucket.share * 100)) : 0}%` }}
                      />
                    </div>
                    <strong className="admin-rating-count">{bucket.count}</strong>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {!loading && reviews.length > 0 && (
        <div className="admin-orders-toolbar">
          <div className="admin-filter-strip" role="group" aria-label="Filter reviews by status">
            {[
              ["all", "All Reviews", reviews.length],
              ["pending", "Pending", analytics.pendingCount],
              ["approved", "Approved", analytics.approvedCount],
              ["photos", "With Photo", analytics.withPhotosCount],
              ["unreplied", "Needs Reply", reviews.length - analytics.repliedCount],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={`admin-filter-pill ${statusFilter === key ? "is-active" : ""}`}
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
              >
                <span>{label}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>

          <div className="admin-order-controls">
            <span className="admin-order-count-note">
              Showing {filteredReviews.length} of {reviews.length} reviews
              {ratingFilter !== "all" ? ` · ${ratingFilter}★ only` : ""}
            </span>
            <div className="admin-header-controls">
              {ratingFilter !== "all" && (
                <button
                  type="button"
                  className="admin-btn-ghost-sm"
                  onClick={() => setRatingFilter("all")}
                >
                  Clear {ratingFilter}★ filter
                </button>
              )}
              <select
                className="admin-product-status-filter"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                aria-label="Sort reviews"
              >
                <option value="newest">Newest first</option>
                <option value="rating_desc">Highest rating</option>
                <option value="rating_asc">Lowest rating</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {message && <p className="admin-status-message admin-form-success" role="status">{message}</p>}
      {loading && <p className="admin-status-message">Loading reviews...</p>}
      {!loading && error && <p className="admin-status-message text-error" role="alert">{error}</p>}

      {!loading && !error && filteredReviews.length === 0 && (
        <div className="admin-empty-analytics">
          <LuMessageSquare aria-hidden="true" />
          <h2>No reviews match your filter</h2>
          <p>Try clearing filters or add a review manually from customer feedback.</p>
          <button
            type="button"
            className="admin-add-product"
            onClick={() => setIsAddModalOpen(true)}
          >
            <LuPlus aria-hidden="true" />
            <span>Add Review</span>
          </button>
        </div>
      )}

      {!loading && filteredReviews.length > 0 && (
        <div className="admin-reviews-grid">
          {filteredReviews.map((review) => {
            const initial = (review.reviewer_first_name || "P").trim().charAt(0).toUpperCase();
            const stars = Math.max(1, Math.min(5, Math.round(Number(review.rating) || 5)));

            return (
              <article
                className={`admin-review-card-v2 ${review.is_approved ? "is-approved" : "is-pending"}`}
                key={review.id}
              >
                <header className="admin-review-card-v2-head">
                  <div className="admin-review-author">
                    <span className="admin-avatar-circle" aria-hidden="true">{initial}</span>
                    <div>
                      <div className="admin-review-author-row">
                        <strong>{review.reviewer_first_name}</strong>
                        <span className={`admin-status ${review.is_approved ? "is-live-badge" : "accent"}`}>
                          {review.is_approved ? "Approved" : "Pending"}
                        </span>
                      </div>
                      <span>
                        {review.place} · {formatShortDate(review.review_date)}
                        {review.source === "legacy" ? " · Added by admin" : ""}
                      </span>
                    </div>
                  </div>

                  <div className="admin-review-stars-badge" aria-label={`${stars} out of 5 stars`}>
                    <LuStar aria-hidden="true" />
                    <strong>{stars}/5</strong>
                  </div>
                </header>

                <div className="admin-review-product-pill">
                  <span>Product:</span>
                  <strong>{review.product_name}</strong>
                </div>

                <p className="admin-review-quote">{review.review_text}</p>

                {String(review.review_image_url || "").trim() && (
                  <a
                    className="admin-review-image"
                    href={String(review.review_image_url).trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src={String(review.review_image_url).trim()}
                      alt={`Photo shared by ${review.reviewer_first_name}`}
                      loading="lazy"
                    />
                    <span className="admin-review-photo-tag">
                      <LuCamera aria-hidden="true" />
                      <span>View full photo</span>
                    </span>
                  </a>
                )}

                <section
                  className="admin-review-reply"
                  aria-label={`Reply to ${review.reviewer_first_name}'s review`}
                >
                  <div className="admin-review-reply-heading">
                    <strong>Reply as {ADMIN_REVIEW_REPLY_NAME}</strong>
                    {review.admin_reply_date && (
                      <span>{formatShortDate(review.admin_reply_date)}</span>
                    )}
                  </div>
                  <textarea
                    value={getReviewReplyDraft(review)}
                    onChange={(event) => handleReplyChange(review.id, event.target.value)}
                    placeholder="Add a warm public reply..."
                    rows={2}
                    maxLength={1000}
                  />
                  <div className="admin-review-reply-actions">
                    <small>{getReviewReplyDraft(review).length}/1000</small>
                    <button
                      type="button"
                      onClick={() => saveReviewReply(review)}
                      disabled={isReviewReplySaveDisabled(review)}
                    >
                      {getReviewReplyButtonLabel(review)}
                    </button>
                  </div>
                </section>

                <footer className="admin-review-card-v2-foot">
                  <button
                    type="button"
                    className={review.is_approved ? "admin-review-toggle-btn" : "admin-review-approve-btn"}
                    onClick={() => updateReviewApproval(review, !review.is_approved)}
                  >
                    {review.is_approved ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
                    <span>{review.is_approved ? "Hide" : "Approve"}</span>
                  </button>
                  <button
                    className="admin-review-delete"
                    type="button"
                    onClick={() => deleteReview(review)}
                  >
                    <LuTrash2 aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <AddReviewModal
        open={isAddModalOpen}
        onClose={() => {
          if (!saving) setIsAddModalOpen(false);
        }}
        form={form}
        onFormChange={handleFormChange}
        onProductInputChange={handleProductInputChange}
        onSelectProduct={selectReviewProduct}
        reviewProducts={reviewProducts}
        filteredReviewProducts={filteredReviewProducts}
        selectedReviewProduct={selectedReviewProduct}
        isProductMenuOpen={isProductMenuOpen}
        setIsProductMenuOpen={setIsProductMenuOpen}
        reviewImageInputRef={reviewImageInputRef}
        reviewImageFile={reviewImageFile}
        reviewImagePreview={reviewImagePreview}
        onReviewImageChange={handleReviewImageChange}
        onClearReviewImage={clearReviewImage}
        onSubmit={saveReview}
        saving={saving}
        error={formError}
      />
    </>
  );
}

export default AdminReviewsPage;
