import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuUpload, LuX } from "react-icons/lu";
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

const createBlankAdminReviewForm = () => ({
  reviewer_first_name: "",
  place: "",
  product_name: "",
  rating: "5",
  review_text: "",
  review_date: new Date().toISOString().slice(0, 10),
  is_approved: true,
});

function AdminReviewsPage() {
  const reviewImageInputRef = useRef(null);
  const [reviews, setReviews] = useState([]);
  const [form, setForm] = useState(createBlankAdminReviewForm);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [reviewProducts, setReviewProducts] = useState([]);
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingReplyId, setSavingReplyId] = useState("");
  const [error, setError] = useState("");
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
      setError(
        isTimeoutError(fetchError)
          ? "Products are taking too long to load. Please refresh in a moment."
          : "We could not load products for review selection.",
      );
    }
  }, []);

  useEffect(() => {
    fetchReviews();
    fetchReviewProducts();
  }, [fetchReviews, fetchReviewProducts]);

  const filteredReviews = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    if (!searchTerm) return reviews;

    return reviews.filter((review) => (
      [
        review.reviewer_first_name,
        review.place,
        review.product_name,
        review.review_text,
        review.admin_reply_text,
      ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm)
    ));
  }, [query, reviews]);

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
    setError("");
    setMessage("");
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
    setError("");
    setMessage("");

    if (!file) {
      clearReviewImage();
      return;
    }

    if (!file.type.startsWith("image/")) {
      clearReviewImage();
      setError("Please choose an image file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      clearReviewImage();
      setError("Review images must be 10MB or smaller.");
      return;
    }

    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview);
    setReviewImageFile(file);
    setReviewImagePreview(URL.createObjectURL(file));
  };

  const saveReview = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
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
      setError("Please fill every review field.");
      setSaving(false);
      return;
    }

    if (!selectedReviewProduct) {
      setError("Please choose a product from the list.");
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

      setError(saveError.message || "We could not save that review.");
      setSaving(false);
      return;
    }

    setForm(createBlankAdminReviewForm());
    clearReviewImage();
    setMessage("Review saved.");
    setSaving(false);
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
      ? "Reply saved. It will show on the reviews page after this review is approved."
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

    setReviews((current) => current.filter((item) => item.id !== review.id));
  };

  return (
    <>
      <PageHeader
        title="Reviews"
        description="Approve customer submissions and add your own reviews with any name and date."
        action={<SearchField placeholder="Search reviews..." value={query} onChange={setQuery} />}
      />

      <div className="admin-reviews-layout">
        <form className="admin-review-form admin-panel" onSubmit={saveReview}>
          <h2>Add a Review</h2>
          <div className="admin-form-grid">
            <label>
              First name
              <input
                type="text"
                value={form.reviewer_first_name}
                onChange={(event) => handleFormChange("reviewer_first_name", event.target.value.slice(0, 40))}
                maxLength={40}
                required
              />
            </label>
            <label>
              Place
              <input
                type="text"
                value={form.place}
                onChange={(event) => handleFormChange("place", event.target.value.slice(0, 80))}
                maxLength={80}
                required
              />
            </label>
            <label className="admin-form-wide">
              Product name
              <div className="admin-product-combobox">
                <input
                  type="text"
                  value={form.product_name}
                  onChange={(event) => handleProductInputChange(event.target.value)}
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
                            onClick={() => selectReviewProduct(product)}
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
                      <p>No matching products.</p>
                    )}
                  </div>
                )}
              </div>
              <small className="admin-field-help">Choose one of the products already in the catalog.</small>
            </label>
            <label>
              Rating
              <select
                value={form.rating}
                onChange={(event) => handleFormChange("rating", event.target.value)}
              >
                <option value="5">5 stars</option>
                <option value="4">4 stars</option>
                <option value="3">3 stars</option>
                <option value="2">2 stars</option>
                <option value="1">1 star</option>
              </select>
            </label>
            <label>
              Review date
              <input
                type="date"
                value={form.review_date}
                onChange={(event) => handleFormChange("review_date", event.target.value)}
                required
              />
            </label>
            <label className="admin-form-wide">
              Review
              <textarea
                value={form.review_text}
                onChange={(event) => handleFormChange("review_text", event.target.value.slice(0, 1000))}
                rows={5}
                maxLength={1000}
                required
              />
            </label>
            <label className="admin-file-upload-button admin-review-image-upload">
              <input
                ref={reviewImageInputRef}
                type="file"
                accept="image/*"
                onChange={handleReviewImageChange}
              />
              <LuUpload />
              <span>Add review photo</span>
            </label>
            <small className="admin-field-help admin-form-wide">
              Optional. Uploaded photos are converted to WebP and must be 10MB or smaller.
            </small>
            {reviewImagePreview && (
              <div className="admin-review-image-preview admin-form-wide">
                <img src={reviewImagePreview} alt="Review upload preview" />
                <div>
                  <strong>{reviewImageFile?.name}</strong>
                  <span>Will be saved as WebP</span>
                </div>
                <button type="button" onClick={clearReviewImage} aria-label="Remove review image">
                  <LuX />
                </button>
              </div>
            )}
            <label className="admin-check admin-form-wide">
              <input
                type="checkbox"
                checked={form.is_approved}
                onChange={(event) => handleFormChange("is_approved", event.target.checked)}
              />
              <span>Show on the product page immediately</span>
            </label>
          </div>
          {message && <p className="admin-form-success">{message}</p>}
          {error && <p className="admin-form-error text-error">{error}</p>}
          <button className="admin-add-product" type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Review"}
          </button>
        </form>

        <section className="admin-panel admin-review-list-panel">
          <h2>All Reviews</h2>
          {loading && <p className="admin-status-message">Loading reviews...</p>}
          {!loading && filteredReviews.length === 0 && (
            <p className="admin-empty-panel">No reviews found.</p>
          )}
          {!loading && filteredReviews.length > 0 && (
            <div className="admin-review-list">
              {filteredReviews.map((review) => (
                <article className="admin-review-card" key={review.id}>
                  <header>
                    <div>
                      <strong>{review.reviewer_first_name}</strong>
                      <span>{review.place} - {review.product_name}</span>
                    </div>
                    <em>{review.rating}/5</em>
                  </header>
                  <p>{review.review_text}</p>
                  {review.review_image_url && (
                    <a className="admin-review-image" href={review.review_image_url} target="_blank" rel="noreferrer">
                      <img src={review.review_image_url} alt={`Photo shared by ${review.reviewer_first_name}`} loading="lazy" />
                    </a>
                  )}
                  <section className="admin-review-reply" aria-label={`Reply to ${review.reviewer_first_name}'s review`}>
                    <div className="admin-review-reply-heading">
                      <strong>Reply as {ADMIN_REVIEW_REPLY_NAME}</strong>
                      {review.admin_reply_date && (
                        <span>{formatShortDate(review.admin_reply_date)}</span>
                      )}
                    </div>
                    <textarea
                      value={getReviewReplyDraft(review)}
                      onChange={(event) => handleReplyChange(review.id, event.target.value)}
                      placeholder="Add a public reply..."
                      rows={3}
                      maxLength={1000}
                    />
                    <div className="admin-review-reply-actions">
                      <small>{getReviewReplyDraft(review).length}/1000 characters</small>
                      <button
                        type="button"
                        onClick={() => saveReviewReply(review)}
                        disabled={isReviewReplySaveDisabled(review)}
                      >
                        {getReviewReplyButtonLabel(review)}
                      </button>
                    </div>
                  </section>
                  <footer>
                    <span>{formatShortDate(review.review_date)} - {review.is_approved ? "Approved" : "Pending"}</span>
                    <div>
                      <button
                        type="button"
                        onClick={() => updateReviewApproval(review, !review.is_approved)}
                      >
                        {review.is_approved ? "Hide" : "Approve"}
                      </button>
                      <button className="admin-review-delete" type="button" onClick={() => deleteReview(review)}>
                        Delete
                      </button>
                    </div>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export default AdminReviewsPage;
