import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react'
import './product-details.css'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import {
  LuArrowLeft,
  LuCalendarCheck,
  LuCheck,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuClock3,
  LuHeart,
  LuImagePlus,
  LuMinus,
  LuPackageCheck,
  LuPlus,
  LuSend,
  LuShare2,
  LuShieldCheck,
  LuShoppingBag,
  LuSparkles,
  LuStar,
  LuTruck,
  LuX,
  LuZoomIn,
} from 'react-icons/lu'
import { supabase } from '../../utils/supabase'
import ImageLightbox from '../../Components/ImageLightbox/ImageLightbox'
import ProductCard from '../../Components/ProductCard/ProductCard'
import SeoHead from '../../Components/SeoHead/SeoHead'
import {
  buildBreadcrumbSchema,
  buildProductDescription,
  buildProductSchema,
  buildProductTitle,
  getPrimaryProductImage,
} from '../../utils/seo'
import { getCategoryPath } from '../../utils/seoData'
import {
  addItemToCart,
  CUSTOM_NOTES_MAX_LENGTH,
  deleteCustomOrderImage,
  formatCartPrice,
  FREE_STANDARD_SHIPPING_THRESHOLD,
  getCurrentUserId,
  INSURANCE_AMOUNT,
  SHIPPING_OPTIONS,
  uploadCustomOrderImage,
} from '../../utils/cart'
import { addGuestCartItem } from '../../utils/guestCart'
import {
  fetchActiveProducts,
  fetchProductDetailsByKey,
  fetchReviewSummaries,
} from '../../utils/catalogCache'
import {
  getLowestPricedVariant,
  getProductAddOns,
  getVariantDiscountPercent,
  getVariantDisplayPrice,
  isCustomProduct,
  parseListField,
  PRODUCT_PLACEHOLDER_IMAGE,
} from '../../utils/products'
import { isTimeoutError, withRequestTimeout } from '../../utils/request'
import { sanitizeRichText } from '../../utils/richText'
import { deleteReviewImage, uploadReviewImage } from '../../utils/reviews'
import {
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  useStoreSettings,
} from '../../utils/storeSettings'
import { useWishlistIds } from '../../utils/useWishlistIds'
import { isProductWishlisted, toggleWishlistProduct } from '../../utils/wishlist'
import { trackAddToCart, trackAddToWishlist, trackViewItem } from '../../utils/analytics'

const AuthForm = lazy(() => import('../../Components/Auth/AuthForm'))
const AuthModal = lazy(() => import('../../Components/Auth/AuthModal'))

const CUSTOM_IMAGE_MAX_BYTES = 15 * 1024 * 1024
const CUSTOM_BASE_TEXT_MAX_LENGTH = 40
const CUSTOM_IMAGE_ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]
const CUSTOM_IMAGE_ALLOWED_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"]
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PRODUCT_DRAFT_PREFIX = "puchi-product-draft:"
const RATING_LABELS = {
  1: "Poor",
  2: "Okay",
  3: "Good",
  4: "Great",
  5: "Love it!",
}

const validateCustomImageFile = (file) => {
  const fileType = String(file.type || "").toLowerCase()
  const ext = String(file.name || "").split(".").pop()?.toLowerCase() || ""
  if (!CUSTOM_IMAGE_ALLOWED_TYPES.includes(fileType) && !CUSTOM_IMAGE_ALLOWED_EXTS.includes(ext)) {
    return "Please upload a JPG, PNG, WEBP, GIF, or HEIC image file."
  }
  if (file.size > CUSTOM_IMAGE_MAX_BYTES) {
    return "Image must be 15MB or smaller."
  }
  return ""
}

const revokePreviewUrls = (previewMap) => {
  Object.values(previewMap || {}).forEach((url) => {
    if (url) URL.revokeObjectURL(url)
  })
}

const readProductDraft = (productId) => {
  if (typeof window === "undefined" || !productId) return null

  try {
    const raw = window.sessionStorage.getItem(`${PRODUCT_DRAFT_PREFIX}${productId}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const writeProductDraft = (productId, draft) => {
  if (typeof window === "undefined" || !productId) return

  try {
    window.sessionStorage.setItem(`${PRODUCT_DRAFT_PREFIX}${productId}`, JSON.stringify(draft))
  } catch {
    // Ignore storage quota errors.
  }
}

const clearProductDraft = (productId) => {
  if (typeof window === "undefined" || !productId) return

  try {
    window.sessionStorage.removeItem(`${PRODUCT_DRAFT_PREFIX}${productId}`)
  } catch {
    // Ignore storage errors.
  }
}

const createBlankReviewForm = () => ({
  reviewer_first_name: "",
  place: "",
  rating: "5",
  review_text: "",
})

const formatReviewDate = (value) => value && new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
}).format(new Date(value))

const StarRating = ({ rating }) => (
  <div className="product-review-stars" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <LuStar className={star <= rating ? "filled" : ""} key={star} aria-hidden="true" />
    ))}
  </div>
)

function ProductReviews({ productId, productName, onStatsChange, onReviewsLoaded, onOpenAuth }) {
  const reviewImageInputRef = useRef(null)
  const formHeadingId = useId()
  const ratingGroupName = useId()
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState("")
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [hoveredRating, setHoveredRating] = useState(0)
  const [form, setForm] = useState(createBlankReviewForm)
  const [formStatus, setFormStatus] = useState("")
  const [formError, setFormError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [reviewImageFile, setReviewImageFile] = useState(null)
  const [reviewImagePreview, setReviewImagePreview] = useState("")
  const [lightboxImage, setLightboxImage] = useState(null)

  useEffect(() => {
    let active = true
    getCurrentUserId()
      .then((uid) => { if (active) setIsLoggedIn(Boolean(uid)) })
      .catch(() => { if (active) setIsLoggedIn(false) })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setIsLoggedIn(Boolean(session?.user?.id))
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => () => {
    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview)
  }, [reviewImagePreview])

  useEffect(() => {
    let isCurrent = true

    const fetchReviews = async () => {
      setLoading(true)
      setErrorMessage("")

      try {
        const { data, error } = await withRequestTimeout(supabase
          .from("reviews")
          .select("*")
          .eq("product_id", productId)
          .eq("is_approved", true)
          .order("review_date", { ascending: false })
          .order("created_at", { ascending: false }))

        if (error) throw error
        if (isCurrent) {
          const list = data || []
          setReviews(list)
          const avg = list.length
            ? list.reduce((total, review) => total + Number(review.rating || 0), 0) / list.length
            : 0
          onStatsChange?.({ count: list.length, average: avg })
          onReviewsLoaded?.(list)
        }
      } catch (error) {
        if (isCurrent) {
          console.error("Product reviews load error:", error)
          setErrorMessage(isTimeoutError(error)
            ? "Reviews are taking too long to load. Please refresh in a moment."
            : "We could not load reviews right now.")
        }
      } finally {
        if (isCurrent) setLoading(false)
      }
    }

    fetchReviews()
    return () => { isCurrent = false }
  }, [productId, onStatsChange, onReviewsLoaded])

  const averageRating = reviews.length
    ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
    : 0
  const displayRatingValue = hoveredRating || Number(form.rating || 5)

  const handleFormChange = (field, value) => {
    setFormStatus("")
    setFormError("")
    setForm((current) => ({ ...current, [field]: value }))
  }

  const clearReviewImage = () => {
    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview)
    setReviewImageFile(null)
    setReviewImagePreview("")
    if (reviewImageInputRef.current) reviewImageInputRef.current.value = ""
  }

  const handleReviewImageChange = (event) => {
    const file = event.target.files?.[0]
    setFormStatus("")
    setFormError("")

    if (!file) {
      clearReviewImage()
      return
    }

    const fileType = String(file.type || "").toLowerCase()
    if (!fileType.startsWith("image/") || fileType === "image/svg+xml") {
      clearReviewImage()
      setFormError("Please choose a JPG, PNG, WEBP, GIF, or AVIF image file.")
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      clearReviewImage()
      setFormError("Review images must be 10MB or smaller.")
      return
    }

    if (reviewImagePreview) URL.revokeObjectURL(reviewImagePreview)
    setReviewImageFile(file)
    setReviewImagePreview(URL.createObjectURL(file))
  }

  const submitReview = async (event) => {
    event.preventDefault()
    setFormStatus("")
    setFormError("")

    const userId = await getCurrentUserId()

    if (!userId) {
      setFormError("Please log in to submit a review.")
      return
    }

    const payload = {
      product_id: productId,
      product_name: productName,
      reviewer_first_name: form.reviewer_first_name.trim(),
      place: form.place.trim(),
      rating: Number(form.rating),
      review_text: form.review_text.trim(),
      is_approved: false,
      source: "customer",
    }

    if (!payload.reviewer_first_name || !payload.place || !payload.review_text) {
      setFormError("Please fill every field before submitting your review.")
      return
    }

    setIsSubmitting(true)
    let uploadedImagePath = ""
    try {
      const uploadedImage = reviewImageFile
        ? await uploadReviewImage({ file: reviewImageFile, userId })
        : null

      uploadedImagePath = uploadedImage?.path || ""
      payload.review_image_url = uploadedImage?.publicUrl || null

      const { error } = await withRequestTimeout(supabase.from("reviews").insert(payload))
      if (error) throw error

      setForm(createBlankReviewForm())
      clearReviewImage()
      setFormStatus("Thank you! Your review has been submitted for approval.")
    } catch (error) {
      if (uploadedImagePath) {
        try {
          await deleteReviewImage(uploadedImagePath)
        } catch (cleanupError) {
          console.error("Review image cleanup error:", cleanupError)
        }
      }
      console.error("Product review submit error:", error)
      setFormError("We could not submit your review right now. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section id="product-reviews" className="product-reviews" aria-label={`${productName} reviews`}>
      <div className="product-reviews-heading">
        <div>
          <small>Customer reviews</small>
          <h2>What people say about {productName}</h2>
        </div>

        <div className="product-reviews-actions">
          {reviews.length > 0 ? (
            <div className="product-review-score">
              <strong>{averageRating.toFixed(1)}</strong>
              <StarRating rating={Math.round(averageRating)} />
              <span>{reviews.length} review{reviews.length === 1 ? "" : "s"}</span>
            </div>
          ) : !loading ? (
            <span className="product-review-new-pill">New · No reviews yet</span>
          ) : null}

          <button
            type="button"
            className="secondary sm product-review-toggle"
            aria-expanded={showReviewForm}
            aria-controls={`${formHeadingId}-form`}
            onClick={() => setShowReviewForm((open) => !open)}
          >
            {showReviewForm ? "Close review form" : "Write a Review"}
          </button>
        </div>
      </div>

      {loading && <p className="product-review-status" role="status">Loading reviews...</p>}
      {!loading && errorMessage && <p className="product-review-status" role="alert">{errorMessage}</p>}
      {!loading && !errorMessage && reviews.length === 0 && (
        <p className="product-review-status">No reviews yet. Be the first to share your figurine!</p>
      )}
      {!loading && !errorMessage && reviews.length > 0 && (
        <div className="product-review-list">
          {reviews.map((review) => {
            const imageUrl = String(review.review_image_url || "").trim()
            return (
              <article className="product-review-card" key={review.id}>
                <header>
                  <div className="product-review-avatar" aria-hidden="true">{review.reviewer_first_name?.charAt(0) || "P"}</div>
                  <div><strong>{review.reviewer_first_name}</strong><span>{review.place}</span></div>
                  <time>{formatReviewDate(review.review_date)}</time>
                </header>
                <StarRating rating={review.rating} />
                <p>{review.review_text}</p>
                {imageUrl && (
                  <button
                    type="button"
                    className="product-review-image-btn"
                    aria-label={`Zoom photo shared by ${review.reviewer_first_name}`}
                    onClick={() => setLightboxImage({
                      src: imageUrl,
                      alt: `Photo shared by ${review.reviewer_first_name}`,
                    })}
                  >
                    <img
                      className="product-review-image"
                      src={imageUrl}
                      alt={`Photo shared by ${review.reviewer_first_name}`}
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                )}
                {review.admin_reply_text && (
                  <aside className="product-review-reply">
                    <strong>Puchi Puchi</strong>
                    <p>{review.admin_reply_text}</p>
                  </aside>
                )}
              </article>
            )
          })}
        </div>
      )}

      {showReviewForm && (
        <form
          id={`${formHeadingId}-form`}
          className="product-review-form"
          aria-labelledby={formHeadingId}
          onSubmit={submitReview}
        >
          <h3 id={formHeadingId}>Leave a review</h3>
          {!isLoggedIn && (
            <div className="product-review-auth-note" role="status">
              <span>Please log in to submit a review.</span>
              <button type="button" className="secondary sm" onClick={() => onOpenAuth?.()}>
                Log In
              </button>
            </div>
          )}
          <div className="product-review-form-grid">
            <label>
              First name
              <input
                type="text"
                name="reviewer_first_name"
                autoComplete="given-name"
                value={form.reviewer_first_name}
                onChange={(event) => handleFormChange("reviewer_first_name", event.target.value.slice(0, 40))}
                maxLength={40}
                required
              />
            </label>
            <label>
              City / Place
              <input
                type="text"
                name="place"
                value={form.place}
                onChange={(event) => handleFormChange("place", event.target.value.slice(0, 80))}
                maxLength={80}
                required
              />
            </label>

            <fieldset
              className="product-review-rating-fieldset product-review-form-wide"
              onMouseLeave={() => setHoveredRating(0)}
            >
              <legend>Rating</legend>
              <div className="product-review-star-picker">
                {[1, 2, 3, 4, 5].map((star) => {
                  const isFilled = star <= displayRatingValue
                  return (
                    <label
                      key={star}
                      className={`star-picker-option${isFilled ? " filled" : ""}`}
                      onMouseEnter={() => setHoveredRating(star)}
                    >
                      <input
                        type="radio"
                        name={ratingGroupName}
                        value={star}
                        checked={Number(form.rating) === star}
                        onChange={() => handleFormChange("rating", String(star))}
                      />
                      <LuStar aria-hidden="true" />
                      <span className="visually-hidden">{star} star{star === 1 ? "" : "s"}</span>
                    </label>
                  )
                })}
                <span className="star-picker-label">
                  {displayRatingValue}/5 · {RATING_LABELS[displayRatingValue]}
                </span>
              </div>
            </fieldset>

            <label className="product-review-form-wide">
              Review
              <textarea
                name="review_text"
                value={form.review_text}
                onChange={(event) => handleFormChange("review_text", event.target.value.slice(0, 1000))}
                maxLength={1000}
                rows={4}
                required
              />
            </label>
            <label className="product-review-form-wide product-review-image-upload">
              Add a photo (optional)
              <input ref={reviewImageInputRef} type="file" accept="image/*" onChange={handleReviewImageChange} />
              <small>Any uploaded photo is converted to WebP. Maximum 10MB.</small>
            </label>
            {reviewImagePreview && (
              <div className="product-review-image-preview">
                <img src={reviewImagePreview} alt="Review upload preview" />
                <div><strong>{reviewImageFile?.name}</strong><span>Will be saved as WebP</span></div>
                <button type="button" onClick={clearReviewImage} aria-label="Remove review image"><LuX aria-hidden="true" /></button>
              </div>
            )}
          </div>
          {formError && <p className="product-review-message error" role="alert">{formError}</p>}
          {formStatus && <p className="product-review-message" role="status">{formStatus}</p>}
          <button type="submit" className="primary product-review-submit" disabled={isSubmitting}>
            <LuSend aria-hidden="true" /> {isSubmitting ? "Submitting..." : "Submit Review"}
          </button>
        </form>
      )}

      <ImageLightbox
        images={lightboxImage ? [lightboxImage] : []}
        activeIndex={lightboxImage ? 0 : null}
        title={lightboxImage?.alt || "Customer review photo"}
        onClose={() => setLightboxImage(null)}
      />
    </section>
  )
}

function ProductDetails() {
  const { productKey } = useParams()
  const navigate = useNavigate()
  const customImageInputRef = useRef(null)
  const whatsAppInputRef = useRef(null)
  const purchaseBarRef = useRef(null)
  const addOnInputRefs = useRef({})
  const addOnImageInputRefs = useRef({})
  const addOnImagePreviewsRef = useRef({})
  const touchStartXRef = useRef(null)
  const pendingAuthActionRef = useRef(null)
  const whatsAppId = useId()
  const customerNotesId = useId()
  const addOnFieldPrefix = useId()
  const customImageId = useId()
  const variantRadioGroupName = useId()
  const [product, setProduct] = useState(null)
  const [relatedProducts, setRelatedProducts] = useState([])
  const [reviewSummaries, setReviewSummaries] = useState({})
  const storeSettings = useStoreSettings()
  const [reviewStats, setReviewStats] = useState({ count: 0, average: 0 })
  const [approvedReviews, setApprovedReviews] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [selectedVariantId, setSelectedVariantId] = useState(null)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState(null)
  const [loading, setLoading] = useState(true)
  const [productError, setProductError] = useState("")
  const [isAddingToCart, setIsAddingToCart] = useState(false)
  const [cartMessage, setCartMessage] = useState("")
  const [cartError, setCartError] = useState("")
  const [addedToast, setAddedToast] = useState(null)
  const [invalidField, setInvalidField] = useState("")
  const [customImageFile, setCustomImageFile] = useState(null)
  const [customImagePreview, setCustomImagePreview] = useState("")
  const [isDraggingMain, setIsDraggingMain] = useState(false)
  const [draggingAddOnId, setDraggingAddOnId] = useState("")
  const [whatsAppNumber, setWhatsAppNumber] = useState("")
  const [customerNotes, setCustomerNotes] = useState("")
  const [selectedAddOnIds, setSelectedAddOnIds] = useState([])
  const [addOnTexts, setAddOnTexts] = useState({})
  const [addOnImageFiles, setAddOnImageFiles] = useState({})
  const [addOnImagePreviews, setAddOnImagePreviews] = useState({})
  const [isWishlisted, setIsWishlisted] = useState(false)
  const [isTogglingWishlist, setIsTogglingWishlist] = useState(false)
  const [shareFeedback, setShareFeedback] = useState("")
  const [showStickyCta, setShowStickyCta] = useState(false)
  const [openAuth, setOpenAuth] = useState(false)
  const trackedViewProductIdRef = useRef(null)
  const { wishlistIds, toggleProduct: toggleRelatedWishlist } = useWishlistIds()

  useEffect(() => {
    let isCurrent = true

    const fetchProductAndSettings = async () => {
      if (!productKey) {
        setProduct(false)
        setLoading(false)
        return
      }

      setLoading(true)
      setProduct(null)
      setProductError("")
      setReviewStats({ count: 0, average: 0 })
      setApprovedReviews([])

      try {
        const data = await fetchProductDetailsByKey(productKey, {
          isUuid: UUID_PATTERN.test(productKey),
        })

        if (!isCurrent) return
        setProduct(data)
      } catch (error) {
        if (isCurrent) {
          console.error(error)
          setProduct(false)
          if (isTimeoutError(error)) {
            setProductError("This product is taking too long to load. Please refresh in a moment.")
          }
        }
      } finally {
        if (isCurrent) {
          setLoading(false)
        }
      }
    }

    fetchProductAndSettings()

    return () => {
      isCurrent = false
    }
  }, [productKey])

  useEffect(() => {
    return () => {
      if (customImagePreview) {
        URL.revokeObjectURL(customImagePreview)
      }
    }
  }, [customImagePreview])

  useEffect(() => {
    addOnImagePreviewsRef.current = addOnImagePreviews
  }, [addOnImagePreviews])

  useEffect(() => () => {
    revokePreviewUrls(addOnImagePreviewsRef.current)
  }, [])

  useEffect(() => {
    if (!addedToast) return undefined
    const timer = window.setTimeout(() => setAddedToast(null), 7000)
    return () => window.clearTimeout(timer)
  }, [addedToast])

  useEffect(() => {
    if (!shareFeedback) return undefined
    const timer = window.setTimeout(() => setShareFeedback(""), 2500)
    return () => window.clearTimeout(timer)
  }, [shareFeedback])

  useEffect(() => {
    const target = purchaseBarRef.current
    if (!target || typeof IntersectionObserver === "undefined") return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        setShowStickyCta(!entry.isIntersecting && entry.boundingClientRect.top < 0)
      },
      { threshold: 0.1 },
    )

    observer.observe(target)
    return () => observer.disconnect()
  }, [product?.id, loading])

  useEffect(() => {
    const variants = product?.product_variants || []
    const activeVariants = variants.filter((variant) => variant.is_active !== false)
    const lowestPricedVariant = getLowestPricedVariant(activeVariants)
    const savedDraft = readProductDraft(product?.id)
    const draftVariantValid = savedDraft?.selectedVariantId && activeVariants.some((v) => v.id === savedDraft.selectedVariantId)

    setSelectedVariantId(draftVariantValid ? savedDraft.selectedVariantId : (lowestPricedVariant?.id || null))
    setSelectedImageIndex(0)
    setLightboxIndex(null)
    setQuantity(Math.max(1, Number(savedDraft?.quantity) || 1))
    setCustomImageFile(null)
    setCustomImagePreview("")
    setWhatsAppNumber(savedDraft?.whatsAppNumber || "")
    setCustomerNotes(savedDraft?.customerNotes || "")
    setSelectedAddOnIds(Array.isArray(savedDraft?.selectedAddOnIds) ? savedDraft.selectedAddOnIds : [])
    setAddOnTexts(savedDraft?.addOnTexts && typeof savedDraft.addOnTexts === "object" ? savedDraft.addOnTexts : {})
    revokePreviewUrls(addOnImagePreviewsRef.current)
    setAddOnImageFiles({})
    setAddOnImagePreviews({})
    setCartError("")
    setCartMessage("")
    setAddedToast(null)
    setInvalidField("")

    if (product?.id && trackedViewProductIdRef.current !== product.id) {
      trackedViewProductIdRef.current = product.id
      const trackedVariant = activeVariants.find((item) => item.id === (draftVariantValid ? savedDraft.selectedVariantId : lowestPricedVariant?.id)) || lowestPricedVariant
      trackViewItem({
        product,
        variant: trackedVariant,
        pricePaise: getVariantDisplayPrice(trackedVariant) ?? 0,
      })
    }
  }, [product])

  useEffect(() => {
    let isCurrent = true

    const loadWishlistStatus = async (userIdOverride) => {
      if (!product?.id) {
        if (isCurrent) setIsWishlisted(false)
        return
      }

      try {
        const userId = userIdOverride !== undefined ? userIdOverride : await getCurrentUserId()
        if (!userId || !isCurrent) {
          if (isCurrent) setIsWishlisted(false)
          return
        }

        const wishlisted = await isProductWishlisted({ userId, productId: product.id })
        if (isCurrent) setIsWishlisted(wishlisted)
      } catch (error) {
        console.error("Wishlist lookup error:", error)
      }
    }

    loadWishlistStatus()

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      loadWishlistStatus(session?.user?.id || null)
    })

    return () => {
      isCurrent = false
      listener.subscription.unsubscribe()
    }
  }, [product?.id])

  useEffect(() => {
    let isCurrent = true

    if (!product?.id) {
      setRelatedProducts([])
      return undefined
    }

    const fetchRelatedProducts = async () => {
      try {
        const [allProducts, summaries] = await Promise.all([
          fetchActiveProducts(),
          fetchReviewSummaries().catch(() => ({})),
        ])
        if (!isCurrent) return

        const currentCategories = new Set(
          parseListField(product.categories || product.category).map((c) => c.toLowerCase()),
        )
        const candidates = allProducts.filter((item) => item.id !== product.id)
        const sameCategory = candidates.filter((item) =>
          parseListField(item.categories || item.category).some((c) => currentCategories.has(c.toLowerCase())),
        )
        const fallback = candidates.filter((item) => !sameCategory.includes(item))

        setRelatedProducts([...sameCategory, ...fallback].slice(0, 3))
        setReviewSummaries(summaries || {})
      } catch (error) {
        if (isCurrent) {
          console.error("Related products error:", error)
        }
      }
    }

    fetchRelatedProducts()

    return () => {
      isCurrent = false
    }
  }, [product?.id, product?.category, product?.categories])

  if (loading) {
    return (
      <main className="product-details-page">
        <section className="product-details-section">
          <div className="product-detail-skeleton">
            <div className="product-skeleton-visual" />
            <div className="product-skeleton-info">
              <span className="sk-pill" />
              <span className="sk-title" />
              <span className="sk-price" />
              <span className="sk-box" />
              <span className="sk-btn" />
            </div>
          </div>
        </section>
      </main>
    )
  }

  if (!product) {
    return (
      <main className="product-details-page">
        <section className="product-details-section">
          <NavLink to="/shop" className="product-back-link">
            <LuArrowLeft aria-hidden="true" /> Back to Shop
          </NavLink>
          <p className="product-status">{productError || "Product not found"}</p>
        </section>
      </main>
    )
  }

  const variants = (product.product_variants || []).filter((item) => item.is_active !== false)
  const defaultVariant = getLowestPricedVariant(variants)
  const variant = variants.find((item) => item.id === selectedVariantId) || defaultVariant
  const regularPrice = Number(variant?.price || 0)
  const discountPrice = Number(variant?.discount_price || 0)
  const hasDiscount = discountPrice > 0 && regularPrice > 0 && discountPrice < regularPrice
  const discountPercent = getVariantDiscountPercent(variant)
  const price = hasDiscount ? discountPrice : regularPrice
  const availableAddOns = getProductAddOns(product)
  const hasNameOptions = availableAddOns.length > 0
  const selectedAddOns = availableAddOns.filter((addon) => selectedAddOnIds.includes(addon.id))
  const addOnFeeTotal = selectedAddOns.reduce((sum, addon) => sum + addon.price, 0)
  const unitDisplayPrice = price + addOnFeeTotal
  const totalDisplayPrice = unitDisplayPrice * quantity
  const remainingForFreeShipping = Math.max(0, FREE_STANDARD_SHIPPING_THRESHOLD - totalDisplayPrice)
  const formattedPrice = formatCartPrice(unitDisplayPrice)
  const formattedRegularPrice = formatCartPrice(regularPrice + addOnFeeTotal)
  const variantImages = parseListField(variant?.image_urls || variant?.image_url)
  const image = variantImages[selectedImageIndex] || variantImages[0] || PRODUCT_PLACEHOLDER_IMAGE
  const lightboxImages = (variantImages.length > 0 ? variantImages : [image]).map((url, idx) => ({
    src: url,
    alt: `${product.name} photo ${idx + 1}`,
  }))
  const categories = parseListField(product.categories || product.category)
  const descriptionHtml = sanitizeRichText(product.description)
  const isMadeJustForYou = isCustomProduct(product)

  const isWaitingForStudioSettings = isMadeJustForYou && !storeSettings?.hasLoadedOnce
  const stockCount = Math.max(0, Number(variant?.stock ?? 0))
  const remainingMonthlySlots = Math.max(0, Number(storeSettings?.remainingSlots ?? 0))
  const monthlyLimit = Math.max(0, Number(storeSettings?.customMonthlyOrderLimit ?? 20))
  const dispatchWorkingDays = Math.max(1, Number(storeSettings?.customDispatchWorkingDays ?? 5))
  const hasCustomOverride = storeSettings?.customSlotsOverride !== null && storeSettings?.customSlotsOverride !== undefined
  const currentMonthLabel = getCurrentMonthLabel()

  const maxOrderQuantity = isMadeJustForYou ? remainingMonthlySlots : stockCount
  const isAvailable = isMadeJustForYou ? (isWaitingForStudioSettings || remainingMonthlySlots > 0) : stockCount > 0
  const canAddToCart = Boolean(variant?.id) && isAvailable && !isAddingToCart
  const capacityRatio = monthlyLimit > 0
    ? Math.max(0, Math.min(100, Math.round((remainingMonthlySlots / monthlyLimit) * 100)))
    : (remainingMonthlySlots > 0 ? 100 : 0)

  const saveDraft = () => {
    writeProductDraft(product.id, {
      selectedVariantId: variant?.id,
      quantity,
      whatsAppNumber,
      customerNotes,
      selectedAddOnIds,
      addOnTexts,
    })
  }

  const handleToggleWishlist = async () => {
    if (!product?.id || isTogglingWishlist) return

    setCartMessage("")
    setCartError("")
    setIsTogglingWishlist(true)

    try {
      const userId = await getCurrentUserId()

      if (!userId) {
        saveDraft()
        pendingAuthActionRef.current = "wishlist"
        setOpenAuth(true)
        return
      }

      const nextState = await toggleWishlistProduct({ userId, productId: product.id })
      setIsWishlisted(nextState)
      setCartMessage(nextState ? "Saved to your wishlist." : "Removed from your wishlist.")
      if (nextState) {
        trackAddToWishlist({
          product,
          variant,
          pricePaise: unitDisplayPrice,
        })
      }
    } catch (error) {
      console.error("Wishlist toggle error:", error)
      setCartError(error.message || "We could not update your wishlist right now.")
    } finally {
      setIsTogglingWishlist(false)
    }
  }

  const handleShare = async () => {
    const shareUrl = window.location.href
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({
          title: `${product.name} | Puchi Puchi`,
          text: `Check out ${product.name} at Puchi Puchi`,
          url: shareUrl,
        })
        return
      }
    } catch (error) {
      if (error?.name === "AbortError") return
    }

    try {
      await navigator.clipboard.writeText(shareUrl)
      setShareFeedback("Link copied!")
    } catch {
      setShareFeedback("Copy URL from address bar")
    }
  }

  const handleAddToCart = async () => {
    setCartMessage("")
    setCartError("")
    setInvalidField("")

    if (!variant?.id) {
      setCartError("Please choose an available variant.")
      return
    }

    if (!isAvailable) {
      setCartError(
        isMadeJustForYou
          ? `All custom order slots for ${currentMonthLabel} are currently full.`
          : "This variant is out of stock.",
      )
      return
    }

    if (quantity > maxOrderQuantity) {
      setCartError(
        isMadeJustForYou
          ? `We can accommodate ${remainingMonthlySlots} more custom ${remainingMonthlySlots === 1 ? "order" : "orders"} this month.`
          : `Only ${stockCount} ${stockCount === 1 ? "item is" : "items are"} available.`,
      )
      return
    }

    if (isMadeJustForYou && !customImageFile) {
      setInvalidField("customImage")
      setCartError("Please upload one reference image before adding this custom product to your cart.")
      customImageInputRef.current?.parentElement?.scrollIntoView({ behavior: "smooth", block: "center" })
      customImageInputRef.current?.focus()
      return
    }

    const whatsAppDigits = whatsAppNumber.replace(/\D/g, "")
    if (isMadeJustForYou && (whatsAppDigits.length < 10 || whatsAppDigits.length > 15)) {
      setInvalidField("whatsApp")
      setCartError("Please enter a valid WhatsApp number so we can send your preview.")
      whatsAppInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
      whatsAppInputRef.current?.focus()
      return
    }

    for (const addon of selectedAddOns) {
      if (addon.requires_text && !(addOnTexts[addon.id] || "").trim()) {
        setInvalidField(`addon:${addon.id}`)
        setCartError(`Please enter text for "${addon.label}".`)
        addOnInputRefs.current[addon.id]?.scrollIntoView({ behavior: "smooth", block: "center" })
        addOnInputRefs.current[addon.id]?.focus()
        return
      }
      if (addon.requires_image && !addOnImageFiles[addon.id]) {
        setInvalidField(`addon-image:${addon.id}`)
        setCartError(`Please upload a photo for "${addon.label}".`)
        const imageInput = addOnImageInputRefs.current[addon.id]
        imageInput?.parentElement?.scrollIntoView({ behavior: "smooth", block: "center" })
        imageInput?.focus()
        return
      }
    }

    setIsAddingToCart(true)
    const uploadedImagePaths = []

    try {
      const userId = await getCurrentUserId()
      const addedQty = quantity
      const addedTotal = totalDisplayPrice
      const addedVariantName = variant.name || "Standard"
      const normalizedNotes = customerNotes.trim().slice(0, CUSTOM_NOTES_MAX_LENGTH)

      if (!userId) {
        const guestAddOns = selectedAddOns.map((addon) => ({
          id: addon.id,
          label: addon.label,
          price: addon.price,
          requires_image: addon.requires_image,
          text: addon.requires_text
            ? (addOnTexts[addon.id] || "").trim().slice(0, CUSTOM_BASE_TEXT_MAX_LENGTH)
            : null,
        }))

        await addGuestCartItem({
          product,
          variant,
          quantity: addedQty,
          price,
          customImageFile: isMadeJustForYou ? customImageFile : null,
          whatsappNumber: isMadeJustForYou ? whatsAppNumber : "",
          customerNotes: isMadeJustForYou ? normalizedNotes : "",
          selectedAddOns: guestAddOns,
          addOnImageFiles,
          maxOrderQuantity,
        })

        clearProductDraft(product.id)
        trackAddToCart({
          product,
          variant,
          pricePaise: unitDisplayPrice,
          quantity: addedQty,
        })
        setCartMessage("Added to cart.")
        setAddedToast({
          name: product.name,
          variantName: addedVariantName,
          quantity: addedQty,
          totalPaise: addedTotal,
        })
        setQuantity(1)
        setCustomImageFile(null)
        setCustomImagePreview("")
        setWhatsAppNumber("")
        setCustomerNotes("")
        setSelectedAddOnIds([])
        setAddOnTexts({})
        revokePreviewUrls(addOnImagePreviewsRef.current)
        setAddOnImageFiles({})
        setAddOnImagePreviews({})
        setInvalidField("")
        return
      }

      const uploadedCustomImage = isMadeJustForYou
        ? await uploadCustomOrderImage({ file: customImageFile, userId })
        : null

      if (uploadedCustomImage?.path) {
        uploadedImagePaths.push(uploadedCustomImage.path)
      }

      const addOnImagePathsById = {}
      for (const addon of selectedAddOns) {
        if (addon.requires_image && addOnImageFiles[addon.id]) {
          const uploadedAddOnImage = await uploadCustomOrderImage({
            file: addOnImageFiles[addon.id],
            userId,
          })
          if (uploadedAddOnImage?.path) {
            uploadedImagePaths.push(uploadedAddOnImage.path)
            addOnImagePathsById[addon.id] = uploadedAddOnImage.publicUrl
          }
        }
      }

      const preparedAddOns = selectedAddOns.map((addon) => ({
        id: addon.id,
        label: addon.label,
        price: addon.price,
        text: addon.requires_text
          ? (addOnTexts[addon.id] || "").trim().slice(0, CUSTOM_BASE_TEXT_MAX_LENGTH)
          : null,
        ...(addOnImagePathsById[addon.id] ? { image_url: addOnImagePathsById[addon.id] } : {}),
      }))

      await addItemToCart({
        userId,
        productId: product.id,
        variantId: variant.id,
        quantity: addedQty,
        price,
        customImageUrl: uploadedCustomImage?.publicUrl || null,
        whatsappNumber: isMadeJustForYou ? whatsAppNumber : "",
        customerNotes: isMadeJustForYou ? normalizedNotes : "",
        selectedAddOns: preparedAddOns,
      })

      clearProductDraft(product.id)
      trackAddToCart({
        product,
        variant,
        pricePaise: unitDisplayPrice,
        quantity: addedQty,
      })
      setCartMessage("Added to cart.")
      setAddedToast({
        name: product.name,
        variantName: addedVariantName,
        quantity: addedQty,
        totalPaise: addedTotal,
      })
      setQuantity(1)
      setCustomImageFile(null)
      setCustomImagePreview("")
      setWhatsAppNumber("")
      setCustomerNotes("")
      setSelectedAddOnIds([])
      setAddOnTexts({})
      revokePreviewUrls(addOnImagePreviewsRef.current)
      setAddOnImageFiles({})
      setAddOnImagePreviews({})
      setInvalidField("")
    } catch (error) {
      if (uploadedImagePaths.length > 0) {
        await Promise.allSettled(
          uploadedImagePaths.map((path) => deleteCustomOrderImage(path)),
        ).catch((cleanupError) => {
          console.error("Custom upload cleanup error:", cleanupError)
        })
      }
      console.error("Add to cart error:", error)
      setCartError(error.message || "We could not add this item to your cart.")
    } finally {
      setIsAddingToCart(false)
    }
  }

  const toggleAddOn = (addonId) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === `addon:${addonId}` || invalidField === `addon-image:${addonId}`) {
      setInvalidField("")
    }
    setSelectedAddOnIds((current) => (
      current.includes(addonId)
        ? current.filter((id) => id !== addonId)
        : [...current, addonId]
    ))
  }

  const handleAddOnTextChange = (addonId, value) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === `addon:${addonId}`) setInvalidField("")
    setAddOnTexts((current) => ({
      ...current,
      [addonId]: value.slice(0, CUSTOM_BASE_TEXT_MAX_LENGTH),
    }))
  }

  const applyAddOnImageFile = (addonId, file, inputEl = null) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === `addon-image:${addonId}`) setInvalidField("")

    if (!file) {
      clearAddOnImage(addonId)
      return
    }

    const validationError = validateCustomImageFile(file)
    if (validationError) {
      clearAddOnImage(addonId)
      setInvalidField(`addon-image:${addonId}`)
      setCartError(validationError)
      if (inputEl) inputEl.value = ""
      return
    }

    const previousUrl = addOnImagePreviewsRef.current[addonId]
    if (previousUrl) URL.revokeObjectURL(previousUrl)

    const nextUrl = URL.createObjectURL(file)
    setAddOnImageFiles((current) => ({ ...current, [addonId]: file }))
    setAddOnImagePreviews((current) => ({ ...current, [addonId]: nextUrl }))
  }

  const handleAddOnImageChange = (addonId, event) => {
    applyAddOnImageFile(addonId, event.target.files?.[0], event.target)
  }

  const clearAddOnImage = (addonId) => {
    const previousUrl = addOnImagePreviewsRef.current[addonId]
    if (previousUrl) URL.revokeObjectURL(previousUrl)

    setAddOnImageFiles((current) => {
      if (!(addonId in current)) return current
      const next = { ...current }
      delete next[addonId]
      return next
    })
    setAddOnImagePreviews((current) => {
      if (!(addonId in current)) return current
      const next = { ...current }
      delete next[addonId]
      return next
    })

    if (addOnImageInputRefs.current[addonId]) {
      addOnImageInputRefs.current[addonId].value = ""
    }
  }

  const handleWhatsAppNumberChange = (event) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === "whatsApp") setInvalidField("")
    setWhatsAppNumber(event.target.value.slice(0, 32))
  }

  const applyCustomImageFile = (file, inputEl = null) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === "customImage") setInvalidField("")

    if (!file) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      return
    }

    const validationError = validateCustomImageFile(file)
    if (validationError) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      setInvalidField("customImage")
      setCartError(validationError)
      if (inputEl) inputEl.value = ""
      return
    }

    if (customImagePreview) {
      URL.revokeObjectURL(customImagePreview)
    }

    setCustomImageFile(file)
    setCustomImagePreview(URL.createObjectURL(file))
  }

  const handleCustomImageChange = (event) => {
    applyCustomImageFile(event.target.files?.[0], event.target)
  }

  const clearCustomImage = () => {
    if (customImagePreview) {
      URL.revokeObjectURL(customImagePreview)
    }

    setCustomImageFile(null)
    setCustomImagePreview("")

    if (customImageInputRef.current) {
      customImageInputRef.current.value = ""
    }
  }

  const showPrevImage = () => {
    if (variantImages.length <= 1) return
    setSelectedImageIndex((current) => (current - 1 + variantImages.length) % variantImages.length)
  }

  const showNextImage = () => {
    if (variantImages.length <= 1) return
    setSelectedImageIndex((current) => (current + 1) % variantImages.length)
  }

  const handleStageTouchStart = (event) => {
    touchStartXRef.current = event.changedTouches?.[0]?.clientX ?? null
  }

  const handleStageTouchEnd = (event) => {
    const startX = touchStartXRef.current
    touchStartXRef.current = null
    if (startX === null || variantImages.length <= 1) return
    const endX = event.changedTouches?.[0]?.clientX ?? startX
    const delta = endX - startX
    if (Math.abs(delta) > 45) {
      if (delta < 0) showNextImage()
      else showPrevImage()
    }
  }

  const heroBadges = [
    isMadeJustForYou ? { label: "Made on Order", tone: "custom" } : null,
    product.is_best_seller ? { label: "Best Seller", tone: "accent" } : null,
    product.is_new_arrival ? { label: "New Arrival", tone: "soft" } : null,
    hasDiscount && discountPercent > 0 ? { label: `${discountPercent}% OFF`, tone: "discount" } : null,
  ].filter(Boolean)

  const canonicalPath = `/product/${product.slug || product.id}`
  const customAvailable = storeSettings?.remainingSlots === undefined || storeSettings?.remainingSlots === null
    ? true
    : Number(storeSettings.remainingSlots) > 0
  const productSeoJsonLd = [
    buildProductSchema({
      product,
      canonicalUrl: canonicalPath,
      reviews: approvedReviews,
      customAvailable,
    }),
    buildBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Shop", url: "/shop" },
      ...(categories.length > 0 ? [{ name: categories[0], url: getCategoryPath(categories[0]) }] : []),
      { name: product.name, url: canonicalPath },
    ]),
  ]

  return (
    <main className={`product-details-page${showStickyCta ? " has-sticky-cta" : ""}`}>
      <SeoHead
        title={buildProductTitle(product)}
        description={buildProductDescription(product)}
        canonicalPath={canonicalPath}
        image={getPrimaryProductImage(product)}
        ogType="product"
        jsonLd={productSeoJsonLd}
      />
      <section className="product-details-section">
        <nav className="product-breadcrumb-bar" aria-label="Breadcrumb">
          <NavLink to="/shop" className="product-back-link">
            <LuArrowLeft aria-hidden="true" />
            <span>Back to Shop</span>
          </NavLink>

          {categories.length > 0 && (
            <div className="product-breadcrumb-trail">
              <span aria-hidden="true">/</span>
              <NavLink to={getCategoryPath(categories[0])}>
                {categories[0]}
              </NavLink>
              <span aria-hidden="true">/</span>
              <strong>{product.name}</strong>
            </div>
          )}
        </nav>

        <div className="product-detail-grid">
          <div className="product-visual-column">
            <div className="product-visual-card">
              <div
                className="product-visual-stage"
                onTouchStart={handleStageTouchStart}
                onTouchEnd={handleStageTouchEnd}
              >
                <button
                  type="button"
                  className="product-image-zoom-trigger"
                  onClick={() => setLightboxIndex(selectedImageIndex)}
                  aria-label={`Open larger photo of ${product.name}`}
                >
                  <img
                    src={image}
                    alt={product.name}
                    width="900"
                    height="900"
                    className="product-detail-image"
                    fetchPriority="high"
                    decoding="async"
                  />
                  <span className="product-zoom-chip" aria-hidden="true">
                    <LuZoomIn />
                  </span>
                </button>

                {heroBadges.length > 0 && (
                  <div className="product-visual-badges">
                    {heroBadges.map((badge) => (
                      <span key={badge.label} className={`product-visual-badge tone-${badge.tone}`}>
                        {badge.label}
                      </span>
                    ))}
                  </div>
                )}

                {variantImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="product-stage-nav prev"
                      aria-label="Previous product image"
                      onClick={showPrevImage}
                    >
                      <LuChevronLeft aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="product-stage-nav next"
                      aria-label="Next product image"
                      onClick={showNextImage}
                    >
                      <LuChevronRight aria-hidden="true" />
                    </button>
                    <span className="product-image-counter">
                      {selectedImageIndex + 1} / {variantImages.length}
                    </span>
                  </>
                )}
              </div>

              {variantImages.length > 1 && (
                <div className="product-image-strip" role="group" aria-label="Product gallery thumbnails">
                  {variantImages.map((imageUrl, index) => (
                    <button
                      type="button"
                      className={index === selectedImageIndex ? "selected" : ""}
                      key={`${imageUrl}-${index}`}
                      onClick={() => setSelectedImageIndex(index)}
                      aria-label={`Show product image ${index + 1}`}
                      aria-pressed={index === selectedImageIndex}
                    >
                      <img src={imageUrl} alt="" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="product-craft-highlights" aria-label="Product guarantees">
              {isMadeJustForYou ? (
                <>
                  <div className="product-highlight-item">
                    <LuSparkles aria-hidden="true" />
                    <div>
                      <strong>WhatsApp Preview</strong>
                      <span>2 free revisions before crafting</span>
                    </div>
                  </div>
                  <div className="product-highlight-item">
                    <LuClock3 aria-hidden="true" />
                    <div>
                      <strong>
                        {isWaitingForStudioSettings
                          ? "Made on Order"
                          : `${formatWorkingDaysLabel(dispatchWorkingDays)} Dispatch`}
                      </strong>
                      <span>Current made-on-order timeline</span>
                    </div>
                  </div>
                  <div className="product-highlight-item">
                    <LuShieldCheck aria-hidden="true" />
                    <div>
                      <strong>Safe Packaging</strong>
                      <span>
                        Armor Guarantee (+{formatCartPrice(INSURANCE_AMOUNT)}) at checkout ·{" "}
                        <NavLink to="/faq#returns" className="product-highlight-link">
                          T&amp;Cs
                        </NavLink>
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="product-highlight-item">
                    <LuPackageCheck aria-hidden="true" />
                    <div>
                      <strong>Ready to Ship</strong>
                      <span>Hand-finished resin collectible</span>
                    </div>
                  </div>
                  <div className="product-highlight-item">
                    <LuClock3 aria-hidden="true" />
                    <div>
                      <strong>Fast Dispatch</strong>
                      <span>Packed &amp; dispatched quickly</span>
                    </div>
                  </div>
                  <div className="product-highlight-item">
                    <LuShieldCheck aria-hidden="true" />
                    <div>
                      <strong>Safe Packaging</strong>
                      <span>
                        Armor Guarantee (+{formatCartPrice(INSURANCE_AMOUNT)}) at checkout ·{" "}
                        <NavLink to="/faq#returns" className="product-highlight-link">
                          T&amp;Cs
                        </NavLink>
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="product-info-panel">
            <div className="product-header-block">
              {categories.length > 0 && (
                <div className="product-category-pills">
                  {categories.map((cat) => (
                    <NavLink
                      key={cat}
                      to={getCategoryPath(cat)}
                      className="product-category-pill"
                    >
                      {cat}
                    </NavLink>
                  ))}
                </div>
              )}

              <div className="product-title-rating-row">
                <h1>{product.name}</h1>
                {reviewStats.count > 0 && (
                  <a href="#product-reviews" className="product-rating-anchor">
                    <LuStar aria-hidden="true" />
                    <strong>{reviewStats.average.toFixed(1)}</strong>
                    <span>({reviewStats.count})</span>
                  </a>
                )}
              </div>

              <div className="product-price-block">
                <div className="product-price-main">
                  <p className="product-price-value">{formattedPrice}</p>
                  {hasDiscount && (
                    <>
                      <s className="product-price-original">{formattedRegularPrice}</s>
                      <span className="product-price-save">Save {discountPercent}%</span>
                    </>
                  )}
                </div>
                {selectedAddOns.length > 0 && (
                  <small className="product-price-breakdown">
                    Includes {formatCartPrice(price)} base
                    {selectedAddOns.map((addon) => (
                      ` + ${addon.price > 0 ? formatCartPrice(addon.price) : "Free"} ${addon.label}`
                    )).join("")}
                  </small>
                )}
                <p className={`product-shipping-cue${remainingForFreeShipping === 0 ? " is-free" : ""}`}>
                  <LuTruck aria-hidden="true" />
                  <span>
                    {remainingForFreeShipping === 0
                      ? `Qualifies for free Standard Delivery (${SHIPPING_OPTIONS.standard.subtitle})`
                      : `Add ${formatCartPrice(remainingForFreeShipping)} more for free Standard Delivery (${formatCartPrice(SHIPPING_OPTIONS.standard.price)} under ${formatCartPrice(FREE_STANDARD_SHIPPING_THRESHOLD)})`}
                  </span>
                </p>
              </div>
            </div>

            {variant?.id && (
              isMadeJustForYou ? (
                isWaitingForStudioSettings ? (
                  <div
                    className="product-custom-capacity-card is-loading"
                    aria-label="Loading custom order availability and dispatch time"
                  >
                    <div className="product-capacity-row">
                      <div className="product-capacity-icon" aria-hidden="true">
                        <LuCalendarCheck />
                      </div>
                      <div className="product-capacity-copy">
                        <strong>Made on Order · {currentMonthLabel} Capacity</strong>
                        <p>Checking live monthly slots and current dispatch timeline...</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`product-custom-capacity-card ${remainingMonthlySlots > 0 ? "" : "is-full"}`}
                    aria-label="Custom order availability and dispatch time"
                  >
                    <div className="product-capacity-row">
                      <div className="product-capacity-icon" aria-hidden="true">
                        <LuCalendarCheck />
                      </div>
                      <div className="product-capacity-copy">
                        <div className="product-capacity-title-line">
                          <strong>Made on Order · {currentMonthLabel} Capacity</strong>
                          <span className={`product-capacity-pill ${remainingMonthlySlots > 0 ? "" : "is-full"}`}>
                            {remainingMonthlySlots > 0
                              ? `${remainingMonthlySlots} slot${remainingMonthlySlots === 1 ? "" : "s"} open`
                              : "Full for this month"}
                          </span>
                        </div>
                        <p>
                          {remainingMonthlySlots > 0
                            ? `We can accommodate ${remainingMonthlySlots} more custom ${remainingMonthlySlots === 1 ? "order" : "orders"} this month.`
                            : `We have reached our custom order limit for ${currentMonthLabel}. Check back soon for new slots.`}
                        </p>
                        {!hasCustomOverride && monthlyLimit > 0 && (
                          <div className="product-capacity-meter" aria-hidden="true">
                            <span style={{ width: `${capacityRatio}%` }} />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="product-dispatch-row">
                      <div className="product-dispatch-icon" aria-hidden="true">
                        <LuClock3 />
                      </div>
                      <div>
                        <strong>Current dispatch time: {formatWorkingDaysLabel(dispatchWorkingDays)}</strong>
                        <p>
                          Handcrafted after you approve your WhatsApp preview. Priority 48-hour queue (+50% surcharge) is available at checkout.
                        </p>
                      </div>
                    </div>
                  </div>
                )
              ) : (
                <div className={`product-stock-banner ${isAvailable ? (stockCount <= 3 ? "low" : "") : "out"}`}>
                  <LuPackageCheck aria-hidden="true" />
                  <span>
                    {isAvailable
                      ? stockCount <= 3
                        ? `Only ${stockCount} left in stock — ready to ship`
                        : `In stock (${stockCount} available) — ready to ship`
                      : "Currently out of stock"}
                  </span>
                </div>
              )
            )}

            {variants.length > 1 && (
              <fieldset className="variant-picker">
                <legend className="variant-picker-heading">
                  <span>Choose Size / Edition</span>
                  <small>{variants.length} options</small>
                </legend>

                <div className="variant-options">
                  {variants.map((item) => {
                    const itemPrice = getVariantDisplayPrice(item) ?? 0
                    const itemRegular = Number(item.price || 0)
                    const itemDiscountPct = getVariantDiscountPercent(item)
                    const itemThumb = parseListField(item.image_urls || item.image_url)[0]
                    const isSelected = item.id === variant?.id
                    const itemStock = Number(item.stock ?? 0)
                    const itemOutOfStock = !isMadeJustForYou && itemStock <= 0
                    const itemLowStock = !isMadeJustForYou && itemStock > 0 && itemStock <= 3

                    return (
                      <label
                        key={item.id}
                        className={`variant-option${isSelected ? " selected" : ""}${itemOutOfStock ? " is-out" : ""}`}
                      >
                        <input
                          type="radio"
                          name={variantRadioGroupName}
                          value={item.id}
                          checked={isSelected}
                          onChange={() => {
                            setSelectedVariantId(item.id)
                            setSelectedImageIndex(0)
                            setQuantity(1)
                            setCartMessage("")
                            setCartError("")
                          }}
                          className="visually-hidden"
                        />
                        {itemThumb && (
                          <img src={itemThumb} alt="" className="variant-option-thumb" loading="lazy" decoding="async" />
                        )}
                        <div className="variant-option-text">
                          <span>{item.name || "Standard"}</span>
                          {itemOutOfStock && <small className="tone-out">Out of stock</small>}
                          {itemLowStock && <small className="tone-low">Only {itemStock} left</small>}
                          {itemDiscountPct > 0 && itemRegular > itemPrice && (
                            <small className="tone-save">Save {itemDiscountPct}%</small>
                          )}
                        </div>
                        <div className="variant-option-price">
                          <strong>{`\u20b9${(itemPrice / 100).toLocaleString("en-IN")}`}</strong>
                          {itemDiscountPct > 0 && itemRegular > itemPrice && (
                            <s>{`\u20b9${(itemRegular / 100).toLocaleString("en-IN")}`}</s>
                          )}
                        </div>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}

            {(isMadeJustForYou || hasNameOptions) && (
              <div className="custom-upload-card">
                {isMadeJustForYou && (
                  <fieldset className="custom-fieldset">
                    <legend>1. Your Custom Reference</legend>
                    <p>Upload a clear photo (under 15MB) and share your WhatsApp number for preview approval.</p>

                    {customImagePreview ? (
                      <div className="custom-upload-preview">
                        <img src={customImagePreview} alt="Uploaded reference preview" />
                        <div>
                          <strong>{customImageFile?.name}</strong>
                          <span>{((customImageFile?.size || 0) / (1024 * 1024)).toFixed(2)} MB</span>
                        </div>
                        <button type="button" onClick={clearCustomImage} aria-label="Remove uploaded image">
                          <LuX aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <label
                        className={`custom-upload-dropzone${invalidField === "customImage" ? " is-invalid" : ""}${isDraggingMain ? " is-dragging" : ""}`}
                        htmlFor={customImageId}
                        onDragOver={(event) => {
                          event.preventDefault()
                          if (!isDraggingMain) setIsDraggingMain(true)
                        }}
                        onDragLeave={() => setIsDraggingMain(false)}
                        onDrop={(event) => {
                          event.preventDefault()
                          setIsDraggingMain(false)
                          applyCustomImageFile(event.dataTransfer?.files?.[0], customImageInputRef.current)
                        }}
                      >
                        <LuImagePlus aria-hidden="true" />
                        <span>{isDraggingMain ? "Drop photo here" : "Click or drag & drop reference photo"}</span>
                        <small>PNG, JPG, WEBP, GIF, or HEIC up to 15MB</small>
                      </label>
                    )}

                    <input
                      id={customImageId}
                      ref={customImageInputRef}
                      className="custom-upload-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                      aria-invalid={invalidField === "customImage"}
                      aria-describedby={invalidField === "customImage" ? `${customImageId}-error` : `${customImageId}-tips`}
                      onChange={handleCustomImageChange}
                    />

                    {invalidField === "customImage" && cartError && (
                      <p id={`${customImageId}-error`} className="field-inline-error" role="alert">
                        {cartError}
                      </p>
                    )}

                    <ul id={`${customImageId}-tips`} className="custom-photo-tips">
                      <li><strong>Best results:</strong> Bright lighting, front-facing pose, full outfit visible</li>
                      <li><strong>Avoid:</strong> Heavy filters, blur, or cropped heads/accessories</li>
                    </ul>

                    <label className="custom-base-text custom-whatsapp-number" htmlFor={whatsAppId}>
                      <span>WhatsApp number for preview <em aria-hidden="true">*</em></span>
                      <input
                        id={whatsAppId}
                        ref={whatsAppInputRef}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={whatsAppNumber}
                        onChange={handleWhatsAppNumberChange}
                        placeholder="e.g. +91 98765 43210"
                        maxLength={32}
                        aria-invalid={invalidField === "whatsApp"}
                        aria-required="true"
                        aria-describedby={invalidField === "whatsApp" ? `${whatsAppId}-error` : `${whatsAppId}-help`}
                        required
                      />
                      {invalidField === "whatsApp" && cartError ? (
                        <span id={`${whatsAppId}-error`} className="field-inline-error" role="alert">
                          {cartError}
                        </span>
                      ) : (
                        <small id={`${whatsAppId}-help`}>We’ll send your digital preview here before printing.</small>
                      )}
                    </label>

                    <label className="custom-base-text custom-notes-field" htmlFor={customerNotesId}>
                      <span>Special notes / pose &amp; outfit details <small className="custom-optional-label">(optional)</small></span>
                      <textarea
                        id={customerNotesId}
                        value={customerNotes}
                        onChange={(event) => setCustomerNotes(event.target.value.slice(0, CUSTOM_NOTES_MAX_LENGTH))}
                        placeholder="e.g. Wearing glasses, waving pose, red kurta, or extra details..."
                        maxLength={CUSTOM_NOTES_MAX_LENGTH}
                        rows={3}
                        aria-describedby={`${customerNotesId}-count`}
                      />
                      <small id={`${customerNotesId}-count`}>
                        {customerNotes.length}/{CUSTOM_NOTES_MAX_LENGTH} characters
                      </small>
                    </label>
                  </fieldset>
                )}

                {hasNameOptions && (
                  <fieldset className="custom-fieldset custom-name-options">
                    <legend>{isMadeJustForYou ? "2. Personalization & Add-ons" : "Personalization & Add-ons"}</legend>

                    {availableAddOns.map((addon) => {
                      const isSelected = selectedAddOnIds.includes(addon.id)
                      const textValue = addOnTexts[addon.id] || ""
                      const imageFile = addOnImageFiles[addon.id] || null
                      const imagePreview = addOnImagePreviews[addon.id] || ""
                      const inputId = `${addOnFieldPrefix}-${addon.id}`
                      const imageInputId = `${addOnFieldPrefix}-${addon.id}-image`
                      const detailsId = `${addOnFieldPrefix}-${addon.id}-details`
                      const hasDetails = addon.requires_text || addon.requires_image
                      const isInvalid = invalidField === `addon:${addon.id}`
                      const isImageInvalid = invalidField === `addon-image:${addon.id}`
                      const isDraggingThis = draggingAddOnId === addon.id

                      return (
                        <div className={`custom-addon-group ${isSelected ? "selected" : ""}`} key={addon.id}>
                          <label className={`custom-base-option ${isSelected ? "selected" : ""}`}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleAddOn(addon.id)}
                              aria-expanded={hasDetails ? isSelected : undefined}
                              aria-controls={hasDetails && isSelected ? detailsId : undefined}
                            />
                            <span className="custom-base-option-content">
                              {addon.preview_image_url && (
                                <img
                                  src={addon.preview_image_url}
                                  alt=""
                                  className="custom-addon-preview-thumb"
                                  loading="lazy"
                                  decoding="async"
                                />
                              )}
                              <span className="custom-base-option-copy">
                                <strong>{addon.label}</strong>
                                {addon.description && (
                                  <span className="custom-base-option-desc">{addon.description}</span>
                                )}
                              </span>
                              <small>{addon.price > 0 ? `+${formatCartPrice(addon.price)}` : "Free"}</small>
                            </span>
                          </label>

                          {isSelected && hasDetails && (
                            <div id={detailsId} className="custom-addon-details">
                              {addon.requires_text && (
                                <label className="custom-base-text custom-addon-text-input" htmlFor={inputId}>
                                  <span>{addon.text_label || addon.label}</span>
                                  <input
                                    id={inputId}
                                    ref={(el) => {
                                      addOnInputRefs.current[addon.id] = el
                                    }}
                                    type="text"
                                    value={textValue}
                                    onChange={(event) => handleAddOnTextChange(addon.id, event.target.value)}
                                    maxLength={CUSTOM_BASE_TEXT_MAX_LENGTH}
                                    placeholder={addon.text_placeholder || "Name or short message"}
                                    aria-invalid={isInvalid}
                                    aria-describedby={isInvalid ? `${inputId}-error` : `${inputId}-count`}
                                    aria-required="true"
                                  />
                                  {isInvalid && cartError ? (
                                    <span id={`${inputId}-error`} className="field-inline-error" role="alert">
                                      {cartError}
                                    </span>
                                  ) : (
                                    <small id={`${inputId}-count`}>
                                      {textValue.length}/{CUSTOM_BASE_TEXT_MAX_LENGTH} characters
                                    </small>
                                  )}
                                </label>
                              )}

                              {addon.requires_image && (
                                <div className="custom-addon-image-field">
                                  <span className="custom-addon-image-heading">
                                    {addon.image_label || `Upload photo for ${addon.label}`} <em aria-hidden="true">*</em>
                                  </span>

                                  {imagePreview ? (
                                    <div className="custom-upload-preview">
                                      <img src={imagePreview} alt={`Uploaded preview for ${addon.label}`} />
                                      <div>
                                        <strong>{imageFile?.name}</strong>
                                        <span>{((imageFile?.size || 0) / (1024 * 1024)).toFixed(2)} MB</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => clearAddOnImage(addon.id)}
                                        aria-label={`Remove photo for ${addon.label}`}
                                      >
                                        <LuX aria-hidden="true" />
                                      </button>
                                    </div>
                                  ) : (
                                    <label
                                      className={`custom-upload-dropzone custom-addon-dropzone${isImageInvalid ? " is-invalid" : ""}${isDraggingThis ? " is-dragging" : ""}`}
                                      htmlFor={imageInputId}
                                      onDragOver={(event) => {
                                        event.preventDefault()
                                        if (draggingAddOnId !== addon.id) setDraggingAddOnId(addon.id)
                                      }}
                                      onDragLeave={() => setDraggingAddOnId("")}
                                      onDrop={(event) => {
                                        event.preventDefault()
                                        setDraggingAddOnId("")
                                        applyAddOnImageFile(
                                          addon.id,
                                          event.dataTransfer?.files?.[0],
                                          addOnImageInputRefs.current[addon.id],
                                        )
                                      }}
                                    >
                                      <LuImagePlus aria-hidden="true" />
                                      <span>{isDraggingThis ? "Drop photo here" : (addon.image_label || "Click or drag & drop photo")}</span>
                                      <small id={`${imageInputId}-help`}>
                                        {addon.image_placeholder || "PNG, JPG, WEBP, or HEIC up to 15MB"}
                                      </small>
                                    </label>
                                  )}

                                  <input
                                    id={imageInputId}
                                    ref={(el) => {
                                      addOnImageInputRefs.current[addon.id] = el
                                    }}
                                    className="custom-upload-input"
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                                    aria-invalid={isImageInvalid}
                                    aria-required="true"
                                    aria-describedby={isImageInvalid ? `${imageInputId}-error` : (imagePreview ? undefined : `${imageInputId}-help`)}
                                    onChange={(event) => handleAddOnImageChange(addon.id, event)}
                                  />

                                  {isImageInvalid && cartError && (
                                    <p id={`${imageInputId}-error`} className="field-inline-error" role="alert">
                                      {cartError}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </fieldset>
                )}
              </div>
            )}

            <div className="product-purchase-bar" ref={purchaseBarRef}>
              <div className="quantity-row">
                <span>Quantity</span>
                <div className="quantity-stepper" role="group" aria-label="Quantity selector">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                    disabled={!isAvailable || quantity <= 1}
                  >
                    <LuMinus aria-hidden="true" />
                  </button>
                  <strong>{quantity}</strong>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((current) => Math.min(Math.max(1, maxOrderQuantity), current + 1))}
                    disabled={!isAvailable || quantity >= maxOrderQuantity}
                  >
                    <LuPlus aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="product-action-row">
                <button
                  className="primary add-cart-button"
                  type="button"
                  onClick={handleAddToCart}
                  disabled={!canAddToCart}
                >
                  <LuShoppingBag aria-hidden="true" />
                  <span>
                    {isAddingToCart
                      ? "Adding..."
                      : !isAvailable
                        ? isMadeJustForYou
                          ? "Slots Full This Month"
                          : "Out of Stock"
                        : `Add to Cart · ${formatCartPrice(totalDisplayPrice)}`}
                  </span>
                </button>
                <button
                  className={`wishlist-button${isWishlisted ? " active" : ""}`}
                  type="button"
                  aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                  title={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
                  aria-pressed={isWishlisted}
                  onClick={handleToggleWishlist}
                  disabled={isTogglingWishlist}
                >
                  <LuHeart aria-hidden="true" />
                </button>
                <button
                  className="share-button"
                  type="button"
                  aria-label="Share product link"
                  title="Share product"
                  onClick={handleShare}
                >
                  <LuShare2 aria-hidden="true" />
                </button>
              </div>
              {shareFeedback && (
                <small className="product-share-feedback" role="status">{shareFeedback}</small>
              )}
            </div>

            {(cartMessage || cartError) && (
              <div
                className={`cart-feedback ${cartError ? "error" : ""}`}
                role={cartError ? "alert" : "status"}
                aria-live="polite"
              >
                <span>{cartError || cartMessage}</span>
                {cartMessage === "Added to cart." && !cartError && (
                  <NavLink to="/cart" className="cart-feedback-link">
                    View Cart
                  </NavLink>
                )}
                {cartMessage === "Saved to your wishlist." && !cartError && (
                  <NavLink to="/profile?tab=wishlist" className="cart-feedback-link">
                    View Wishlist
                  </NavLink>
                )}
              </div>
            )}

            <div className="product-description-panel">
              <h2>About this figurine</h2>
              {descriptionHtml ? (
                <div
                  className="product-description"
                  dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                />
              ) : (
                <p className="product-description">Handcrafted with love in our tiny resin studio.</p>
              )}
            </div>

            <div className="product-info-accordions" aria-label="Specifications, shipping, and policy details">
              <details className="product-accordion">
                <summary>
                  <span>Size, Material &amp; Care</span>
                  <LuChevronDown aria-hidden="true" />
                </summary>
                <div className="product-accordion-body">
                  <p>
                    Crafted from premium resin with a UV-resistant clear coat to keep hand-painted colors vibrant. Most standard figurines measure 8–12 cm tall — check the description above for exact dimensions on keychains, minis, and special editions. Clean gently with a soft, damp cloth and avoid harsh soaps or detergents.
                  </p>
                </div>
              </details>

              <details className="product-accordion">
                <summary>
                  <span>Shipping &amp; Delivery</span>
                  <LuChevronDown aria-hidden="true" />
                </summary>
                <div className="product-accordion-body">
                  <p>
                    {isMadeJustForYou
                      ? `Standard crafting & dispatch takes ${formatWorkingDaysLabel(dispatchWorkingDays)} after you approve your WhatsApp preview. Need it faster? Priority 48-hour crafting queue (+50% surcharge) is available at checkout.`
                      : "Ready-to-ship figurines are packed and dispatched quickly from our Kollam studio."}
                  </p>
                  <p>
                    Standard Delivery ({SHIPPING_OPTIONS.standard.subtitle}): {formatCartPrice(SHIPPING_OPTIONS.standard.price)}, or <strong>free on orders of {formatCartPrice(FREE_STANDARD_SHIPPING_THRESHOLD)}+</strong>. Priority Delivery ({SHIPPING_OPTIONS.priority.subtitle}): {formatCartPrice(SHIPPING_OPTIONS.priority.price)}. Worldwide shipping takes 7–14 business days.
                  </p>
                </div>
              </details>

              <details className="product-accordion">
                <summary>
                  <span>Cancellations, Returns &amp; Armor Guarantee</span>
                  <LuChevronDown aria-hidden="true" />
                </summary>
                <div className="product-accordion-body">
                  <p>
                    <strong>Cancellations (custom orders):</strong> Free within 2 hours, 20% fee in modelling phase, 70% in printing phase, and non-refundable once painting begins.
                  </p>
                  <p>
                    <strong>Returns:</strong> Non-custom items can be returned unused within 3 days of delivery. Custom minis are made uniquely for you and are non-returnable.
                  </p>
                  <p>
                    <strong>Optional Puchi Armor Guarantee (+{formatCartPrice(INSURANCE_AMOUNT)}):</strong> Double-box + expanding foam packing and free no-return replacement for transit damage (unboxing video required within 24 hours). <NavLink to="/faq#returns" className="product-highlight-link">Full policy</NavLink>.
                  </p>
                </div>
              </details>
            </div>
          </div>
        </div>

        <ProductReviews
          key={product.id}
          productId={product.id}
          productName={product.name}
          onStatsChange={setReviewStats}
          onReviewsLoaded={setApprovedReviews}
          onOpenAuth={() => {
            pendingAuthActionRef.current = null
            setOpenAuth(true)
          }}
        />

        {relatedProducts.length > 0 && (
          <div className="related-products">
            <h2>You Might Also Like</h2>
            <div className="related-products-grid">
              {relatedProducts.map((item) => (
                <ProductCard
                  key={item.id}
                  product={item}
                  ratingSummary={reviewSummaries[item.id] || null}
                  customAvailability={storeSettings}
                  isWishlisted={wishlistIds.has(item.id)}
                  onToggleWishlist={toggleRelatedWishlist}
                  onClick={(selectedProduct) => navigate(`/product/${selectedProduct.slug || selectedProduct.id}`)}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {showStickyCta && (
        <div className="product-sticky-cta" role="region" aria-label="Quick add to cart">
          <div className="product-sticky-cta-info">
            <small>{variant?.name || product.name}</small>
            <strong>{formatCartPrice(totalDisplayPrice)}</strong>
          </div>
          <button
            type="button"
            className="primary"
            onClick={handleAddToCart}
            disabled={!canAddToCart}
          >
            <LuShoppingBag aria-hidden="true" />
            <span>
              {isAddingToCart
                ? "Adding..."
                : !isAvailable
                  ? isMadeJustForYou
                    ? "Slots Full"
                    : "Out of Stock"
                  : "Add to Cart"}
            </span>
          </button>
        </div>
      )}

      {addedToast && (
        <div className="product-added-toast" role="status" aria-live="polite">
          <div className="product-added-toast-icon" aria-hidden="true">
            <LuCheck />
          </div>
          <div className="product-added-toast-copy">
            <strong>Added to cart</strong>
            <span>
              {addedToast.quantity}× {addedToast.name} ({addedToast.variantName}) · {formatCartPrice(addedToast.totalPaise)}
            </span>
          </div>
          <div className="product-added-toast-actions">
            <NavLink to="/cart" className="product-toast-primary-link">
              View Cart
            </NavLink>
            <button
              type="button"
              className="product-toast-close"
              aria-label="Continue shopping"
              onClick={() => setAddedToast(null)}
            >
              <LuX aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <ImageLightbox
        images={lightboxImages}
        activeIndex={lightboxIndex}
        title={product.name}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />

      {openAuth && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={openAuth}
            onClose={() => {
              pendingAuthActionRef.current = null
              setOpenAuth(false)
            }}
          >
            <AuthForm
              initialMode="login"
              onAuthSuccess={async () => {
                const pendingAction = pendingAuthActionRef.current
                pendingAuthActionRef.current = null
                setOpenAuth(false)
                if (product?.id) {
                  const userId = await getCurrentUserId()
                  if (userId) {
                    const wishlisted = await isProductWishlisted({ userId, productId: product.id }).catch(() => false)
                    setIsWishlisted(wishlisted)
                  }
                }
                if (pendingAction === "wishlist") {
                  handleToggleWishlist()
                }
              }}
            />
          </AuthModal>
        </Suspense>
      )}
    </main>
  )
}

export default ProductDetails
