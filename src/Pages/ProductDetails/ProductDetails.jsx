import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react'
import './product-details.css'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import {
  LuArrowLeft,
  LuCalendarCheck,
  LuClock3,
  LuHeart,
  LuImagePlus,
  LuMinus,
  LuPackageCheck,
  LuPlus,
  LuSend,
  LuShieldCheck,
  LuShoppingBag,
  LuSparkles,
  LuStar,
  LuX,
} from 'react-icons/lu'
import { supabase } from '../../utils/supabase'
import ProductCard from '../../Components/ProductCard/ProductCard'
import {
  addItemToCart,
  CUSTOM_BASE_FEE,
  deleteCustomOrderImage,
  formatCartPrice,
  getCurrentUserId,
  GIFT_BOX_FEE,
  uploadCustomOrderImage,
} from '../../utils/cart'
import { fetchActiveProducts, fetchProductDetailsByKey } from '../../utils/catalogCache'
import {
  getLowestPricedVariant,
  getVariantDiscountPercent,
  isCustomProduct,
  parseListField,
  PRODUCT_PLACEHOLDER_IMAGE,
} from '../../utils/products'
import { isTimeoutError, withRequestTimeout } from '../../utils/request'
import { sanitizeRichText } from '../../utils/richText'
import { deleteReviewImage, uploadReviewImage } from '../../utils/reviews'
import {
  fetchStoreSettings,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  getDefaultStoreSettings,
} from '../../utils/storeSettings'
import { isProductWishlisted, toggleWishlistProduct } from '../../utils/wishlist'
import { trackAddToCart, trackAddToWishlist, trackViewItem } from '../../utils/analytics'

const AuthForm = lazy(() => import('../../Components/Auth/AuthForm'))
const AuthModal = lazy(() => import('../../Components/Auth/AuthModal'))

const CUSTOM_IMAGE_MAX_BYTES = 15 * 1024 * 1024
const CUSTOM_BASE_TEXT_MAX_LENGTH = 40
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PRODUCT_DRAFT_PREFIX = "puchi-product-draft:"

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
    {[1, 2, 3, 4, 5].map((star) => <LuStar className={star <= rating ? "filled" : ""} key={star} />)}
  </div>
)

function ProductReviews({ productId, productName, onStatsChange }) {
  const reviewImageInputRef = useRef(null)
  const formHeadingId = useId()
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState("")
  const [form, setForm] = useState(createBlankReviewForm)
  const [formStatus, setFormStatus] = useState("")
  const [formError, setFormError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [reviewImageFile, setReviewImageFile] = useState(null)
  const [reviewImagePreview, setReviewImagePreview] = useState("")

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
  }, [productId, onStatsChange])

  const averageRating = reviews.length
    ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
    : 0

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

    if (!file.type.startsWith("image/")) {
      clearReviewImage()
      setFormError("Please choose an image file.")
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
      setFormStatus("Thank you. Your review has been submitted.")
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
        <div className="product-review-score">
          <strong>{reviews.length ? averageRating.toFixed(1) : "0.0"}</strong>
          <StarRating rating={Math.round(averageRating)} />
          <span>{reviews.length} review{reviews.length === 1 ? "" : "s"}</span>
        </div>
      </div>

      {loading && <p className="product-review-status">Loading reviews...</p>}
      {!loading && errorMessage && <p className="product-review-status">{errorMessage}</p>}
      {!loading && !errorMessage && reviews.length === 0 && (
        <p className="product-review-status">No reviews yet. Be the first to share your experience.</p>
      )}
      {!loading && !errorMessage && reviews.length > 0 && (
        <div className="product-review-list">
          {reviews.map((review) => (
            <article className="product-review-card" key={review.id}>
              <header>
                <div className="product-review-avatar" aria-hidden="true">{review.reviewer_first_name?.charAt(0) || "P"}</div>
                <div><strong>{review.reviewer_first_name}</strong><span>{review.place}</span></div>
                <time>{formatReviewDate(review.review_date)}</time>
              </header>
              <StarRating rating={review.rating} />
              <p>{review.review_text}</p>
              {review.review_image_url && (
                <img
                  className="product-review-image"
                  src={review.review_image_url}
                  alt={`Photo shared by ${review.reviewer_first_name}`}
                  loading="lazy"
                />
              )}
              {review.admin_reply_text && (
                <aside className="product-review-reply">
                  <strong>Puchi Puchi</strong>
                  <p>{review.admin_reply_text}</p>
                </aside>
              )}
            </article>
          ))}
        </div>
      )}

      <form className="product-review-form" aria-labelledby={formHeadingId} onSubmit={submitReview}>
        <h3 id={formHeadingId}>Leave a review</h3>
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
            Place
            <input
              type="text"
              name="place"
              value={form.place}
              onChange={(event) => handleFormChange("place", event.target.value.slice(0, 80))}
              maxLength={80}
              required
            />
          </label>
          <label>
            Rating
            <select
              name="rating"
              value={form.rating}
              onChange={(event) => handleFormChange("rating", event.target.value)}
            >
              {[5, 4, 3, 2, 1].map((rating) => (
                <option value={rating} key={rating}>{rating} star{rating === 1 ? "" : "s"}</option>
              ))}
            </select>
          </label>
          <label className="product-review-form-wide">
            Review
            <textarea
              name="review_text"
              value={form.review_text}
              onChange={(event) => handleFormChange("review_text", event.target.value.slice(0, 1000))}
              maxLength={1000}
              rows={5}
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
              <button type="button" onClick={clearReviewImage} aria-label="Remove review image"><LuX /></button>
            </div>
          )}
        </div>
        {formError && <p className="product-review-message error" role="alert">{formError}</p>}
        {formStatus && <p className="product-review-message" role="status">{formStatus}</p>}
        <button type="submit" className="primary product-review-submit" disabled={isSubmitting}>
          <LuSend /> {isSubmitting ? "Submitting..." : "Submit Review"}
        </button>
      </form>
    </section>
  )
}

function ProductDetails() {
  const { productKey } = useParams()
  const navigate = useNavigate()
  const customImageInputRef = useRef(null)
  const whatsAppInputRef = useRef(null)
  const customBaseTextInputRef = useRef(null)
  const whatsAppId = useId()
  const baseTextId = useId()
  const customImageId = useId()
  const [product, setProduct] = useState(null)
  const [relatedProducts, setRelatedProducts] = useState([])
  const [storeSettings, setStoreSettings] = useState(getDefaultStoreSettings)
  const [reviewStats, setReviewStats] = useState({ count: 0, average: 0 })
  const [quantity, setQuantity] = useState(1)
  const [selectedVariantId, setSelectedVariantId] = useState(null)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [productError, setProductError] = useState("")
  const [isAddingToCart, setIsAddingToCart] = useState(false)
  const [cartMessage, setCartMessage] = useState("")
  const [cartError, setCartError] = useState("")
  const [invalidField, setInvalidField] = useState("")
  const [customImageFile, setCustomImageFile] = useState(null)
  const [customImagePreview, setCustomImagePreview] = useState("")
  const [whatsAppNumber, setWhatsAppNumber] = useState("")
  const [customNameOption, setCustomNameOption] = useState("none")
  const [customBaseText, setCustomBaseText] = useState("")
  const [includeProductBox, setIncludeProductBox] = useState(false)
  const [isWishlisted, setIsWishlisted] = useState(false)
  const [isTogglingWishlist, setIsTogglingWishlist] = useState(false)
  const [openAuth, setOpenAuth] = useState(false)
  const trackedViewProductIdRef = useRef(null)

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

      try {
        const [data, settings] = await Promise.all([
          fetchProductDetailsByKey(productKey, {
            isUuid: UUID_PATTERN.test(productKey),
          }),
          fetchStoreSettings().catch(() => getDefaultStoreSettings()),
        ])

        if (!isCurrent) return
        setProduct(data)
        if (settings) setStoreSettings(settings)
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
    if (!product?.name) return undefined

    const previousTitle = document.title
    document.title = `${product.name} | Puchi Puchi`

    return () => {
      document.title = previousTitle
    }
  }, [product?.name])

  useEffect(() => {
    return () => {
      if (customImagePreview) {
        URL.revokeObjectURL(customImagePreview)
      }
    }
  }, [customImagePreview])

  useEffect(() => {
    const variants = product?.product_variants || []
    const activeVariants = variants.filter((variant) => variant.is_active !== false)
    const lowestPricedVariant = getLowestPricedVariant(activeVariants) || getLowestPricedVariant(variants)
    const savedDraft = readProductDraft(product?.id)
    const draftVariantValid = savedDraft?.selectedVariantId && variants.some((v) => v.id === savedDraft.selectedVariantId)

    setSelectedVariantId(draftVariantValid ? savedDraft.selectedVariantId : (lowestPricedVariant?.id || null))
    setSelectedImageIndex(0)
    setQuantity(Math.max(1, Number(savedDraft?.quantity) || 1))
    setCustomImageFile(null)
    setCustomImagePreview("")
    setWhatsAppNumber(savedDraft?.whatsAppNumber || "")
    setCustomNameOption(savedDraft?.customNameOption || "none")
    setCustomBaseText(savedDraft?.customBaseText || "")
    setIncludeProductBox(Boolean(savedDraft?.includeProductBox))
    setCartError("")
    setCartMessage("")
    setInvalidField("")

    if (product?.id && trackedViewProductIdRef.current !== product.id) {
      trackedViewProductIdRef.current = product.id
      const trackedVariant = variants.find((item) => item.id === (draftVariantValid ? savedDraft.selectedVariantId : lowestPricedVariant?.id)) || lowestPricedVariant
      trackViewItem({
        product,
        variant: trackedVariant,
        pricePaise: trackedVariant?.discount_price || trackedVariant?.price || 0,
      })
    }
  }, [product])

  useEffect(() => {
    let isCurrent = true

    const loadWishlistStatus = async () => {
      if (!product?.id) {
        if (isCurrent) setIsWishlisted(false)
        return
      }

      try {
        const userId = await getCurrentUserId()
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

    return () => {
      isCurrent = false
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
        const allProducts = await fetchActiveProducts()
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
    )
  }

  if (!product) {
    return (
      <section className="product-details-section">
        <NavLink to="/shop" className="product-back-link">
          <LuArrowLeft /> Back to Shop
        </NavLink>
        <p className="product-status">{productError || "Product not found"}</p>
      </section>
    )
  }

  const variants = (product.product_variants || []).filter((item) => item.is_active !== false)
  const defaultVariant = getLowestPricedVariant(variants) || getLowestPricedVariant(product.product_variants || [])
  const variant = variants.find((item) => item.id === selectedVariantId) || defaultVariant
  const regularPrice = Number(variant?.price || 0)
  const discountPrice = Number(variant?.discount_price || 0)
  const hasDiscount = discountPrice > 0 && regularPrice > 0 && discountPrice < regularPrice
  const discountPercent = getVariantDiscountPercent(variant)
  const price = hasDiscount ? discountPrice : regularPrice
  const canAddName = product.allow_custom_name === true
  const canAddNamePlate = product.allow_name_plate === true
  const canAddProductBox = product.allow_product_box === true
  const hasNameOptions = canAddName || canAddNamePlate || canAddProductBox
  const selectedNameOption = customNameOption === "name_plate" && canAddNamePlate
    ? "name_plate"
    : customNameOption === "name" && canAddName
      ? "name"
      : "none"
  const customNameFee = selectedNameOption === "name_plate" ? CUSTOM_BASE_FEE : 0
  const productBoxFee = includeProductBox ? GIFT_BOX_FEE : 0
  const unitDisplayPrice = price + customNameFee + productBoxFee
  const totalDisplayPrice = unitDisplayPrice * quantity
  const formattedPrice = formatCartPrice(unitDisplayPrice)
  const formattedRegularPrice = formatCartPrice(regularPrice + customNameFee + productBoxFee)
  const variantImages = parseListField(variant?.image_urls || variant?.image_url)
  const image = variantImages[selectedImageIndex] || variantImages[0] || PRODUCT_PLACEHOLDER_IMAGE
  const categories = parseListField(product.categories || product.category)
  const descriptionHtml = sanitizeRichText(product.description)
  const isMadeJustForYou = isCustomProduct(product)

  const stockCount = Math.max(0, Number(variant?.stock ?? 0))
  const remainingMonthlySlots = Math.max(0, Number(storeSettings?.remainingSlots ?? 0))
  const monthlyLimit = Math.max(0, Number(storeSettings?.customMonthlyOrderLimit ?? 20))
  const dispatchWorkingDays = Math.max(1, Number(storeSettings?.customDispatchWorkingDays ?? 5))
  const hasCustomOverride = storeSettings?.customSlotsOverride !== null && storeSettings?.customSlotsOverride !== undefined
  const currentMonthLabel = getCurrentMonthLabel()

  const maxOrderQuantity = isMadeJustForYou ? remainingMonthlySlots : stockCount
  const isAvailable = isMadeJustForYou ? remainingMonthlySlots > 0 : stockCount > 0
  const canAddToCart = Boolean(variant?.id) && isAvailable && !isAddingToCart
  const capacityRatio = monthlyLimit > 0
    ? Math.max(0, Math.min(100, Math.round((remainingMonthlySlots / monthlyLimit) * 100)))
    : (remainingMonthlySlots > 0 ? 100 : 0)

  const handleToggleWishlist = async () => {
    if (!product?.id || isTogglingWishlist) return

    setCartMessage("")
    setCartError("")
    setIsTogglingWishlist(true)

    try {
      const userId = await getCurrentUserId()

      if (!userId) {
        writeProductDraft(product.id, {
          selectedVariantId: variant?.id,
          quantity,
          whatsAppNumber,
          customNameOption,
          customBaseText,
          includeProductBox,
        })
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
      customImageInputRef.current?.focus()
      return
    }

    const whatsAppDigits = whatsAppNumber.replace(/\D/g, "")
    if (isMadeJustForYou && (whatsAppDigits.length < 10 || whatsAppDigits.length > 15)) {
      setInvalidField("whatsApp")
      setCartError("Please enter a valid WhatsApp number so we can send your preview.")
      whatsAppInputRef.current?.focus()
      return
    }

    if (selectedNameOption !== "none" && !customBaseText.trim()) {
      setInvalidField("customBaseText")
      setCartError("Please enter the name or text for this personalization.")
      customBaseTextInputRef.current?.focus()
      return
    }

    setIsAddingToCart(true)
    let uploadedCustomImagePath = ""

    try {
      const userId = await getCurrentUserId()

      if (!userId) {
        writeProductDraft(product.id, {
          selectedVariantId: variant.id,
          quantity,
          whatsAppNumber,
          customNameOption,
          customBaseText,
          includeProductBox,
        })
        setOpenAuth(true)
        return
      }

      const uploadedCustomImage = isMadeJustForYou
        ? await uploadCustomOrderImage({ file: customImageFile, userId })
        : null

      uploadedCustomImagePath = uploadedCustomImage?.path || ""

      await addItemToCart({
        userId,
        productId: product.id,
        variantId: variant.id,
        quantity,
        price,
        customImageUrl: uploadedCustomImage?.publicUrl || null,
        whatsappNumber: isMadeJustForYou ? whatsAppNumber : "",
        customBaseText: selectedNameOption !== "none" ? customBaseText : "",
        customBaseFee: customNameFee,
        customTextType: selectedNameOption === "name_plate" ? "name_plate" : "name",
        addProductBox: includeProductBox,
      })

      clearProductDraft(product.id)
      trackAddToCart({
        product,
        variant,
        pricePaise: unitDisplayPrice,
        quantity,
      })
      setCartMessage("Added to cart.")
      setCustomImageFile(null)
      setCustomImagePreview("")
      setWhatsAppNumber("")
      setInvalidField("")
    } catch (error) {
      if (uploadedCustomImagePath) {
        try {
          await deleteCustomOrderImage(uploadedCustomImagePath)
        } catch (cleanupError) {
          console.error("Custom upload cleanup error:", cleanupError)
        }
      }
      console.error("Add to cart error:", error)
      setCartError(error.message || "We could not add this item to your cart.")
    } finally {
      setIsAddingToCart(false)
    }
  }

  const handleCustomBaseTextChange = (event) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === "customBaseText") setInvalidField("")
    setCustomBaseText(event.target.value.slice(0, CUSTOM_BASE_TEXT_MAX_LENGTH))
  }

  const handleWhatsAppNumberChange = (event) => {
    setCartMessage("")
    setCartError("")
    if (invalidField === "whatsApp") setInvalidField("")
    setWhatsAppNumber(event.target.value.slice(0, 32))
  }

  const handleCustomImageChange = (event) => {
    const file = event.target.files?.[0]
    setCartMessage("")
    setCartError("")
    if (invalidField === "customImage") setInvalidField("")

    if (!file) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      return
    }

    if (!file.type.startsWith("image/")) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      setInvalidField("customImage")
      setCartError("Please upload an image file.")
      event.target.value = ""
      return
    }

    if (file.size > CUSTOM_IMAGE_MAX_BYTES) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      setInvalidField("customImage")
      setCartError("Image must be 15MB or smaller.")
      event.target.value = ""
      return
    }

    if (customImagePreview) {
      URL.revokeObjectURL(customImagePreview)
    }

    setCustomImageFile(file)
    setCustomImagePreview(URL.createObjectURL(file))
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

  const heroBadges = [
    isMadeJustForYou ? { label: "Made on Order", tone: "custom" } : null,
    product.is_best_seller ? { label: "Best Seller", tone: "accent" } : null,
    product.is_new_arrival ? { label: "New Arrival", tone: "soft" } : null,
    hasDiscount && discountPercent > 0 ? { label: `${discountPercent}% OFF`, tone: "discount" } : null,
  ].filter(Boolean)

  return (
    <main className="product-details-page">
      <section className="product-details-section">
        <nav className="product-breadcrumb-bar" aria-label="Breadcrumb">
          <NavLink to="/shop" className="product-back-link">
            <LuArrowLeft aria-hidden="true" />
            <span>Back to Shop</span>
          </NavLink>

          {categories.length > 0 && (
            <div className="product-breadcrumb-trail" aria-hidden="true">
              <span>/</span>
              <NavLink to={`/shop?category=${encodeURIComponent(categories[0].toLowerCase())}`}>
                {categories[0]}
              </NavLink>
              <span>/</span>
              <strong>{product.name}</strong>
            </div>
          )}
        </nav>

        <div className="product-detail-grid">
          <div className="product-visual-column">
            <div className="product-visual-card">
              <div className="product-visual-stage">
                <img src={image} alt={product.name} className="product-detail-image" />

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
                  <span className="product-image-counter">
                    {selectedImageIndex + 1} / {variantImages.length}
                  </span>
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
                      <strong>{formatWorkingDaysLabel(dispatchWorkingDays)} Dispatch</strong>
                      <span>Current made-on-order timeline</span>
                    </div>
                  </div>
                  <div className="product-highlight-item">
                    <LuShieldCheck aria-hidden="true" />
                    <div>
                      <strong>Transit Guarantee</strong>
                      <span>100% free damage replacement</span>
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
                      <strong>Transit Guarantee</strong>
                      <span>100% free damage replacement</span>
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
                      to={`/shop?category=${encodeURIComponent(cat.toLowerCase())}`}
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
                  <h3>{formattedPrice}</h3>
                  {hasDiscount && (
                    <>
                      <s className="product-price-original">{formattedRegularPrice}</s>
                      <span className="product-price-save">Save {discountPercent}%</span>
                    </>
                  )}
                </div>
                {(customNameFee > 0 || productBoxFee > 0) && (
                  <small className="product-price-breakdown">
                    Includes {formatCartPrice(price)} base
                    {customNameFee > 0 ? ` + ${formatCartPrice(customNameFee)} name plate` : ""}
                    {productBoxFee > 0 ? ` + ${formatCartPrice(productBoxFee)} gift box` : ""}
                  </small>
                )}
              </div>
            </div>

            {variant?.id && (
              isMadeJustForYou ? (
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
                        Handcrafted after you approve your WhatsApp preview. Priority 48-hour queue is available at checkout.
                      </p>
                    </div>
                  </div>
                </div>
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
              <div className="variant-picker">
                <div className="variant-picker-heading">
                  <span>Choose Size / Edition</span>
                  <small>{variants.length} options</small>
                </div>

                <div className="variant-options" role="listbox" aria-label="Product variants">
                  {variants.map((item) => {
                    const itemPrice = item.discount_price || item.price || 0
                    const isSelected = item.id === variant?.id
                    const itemOutOfStock = !isMadeJustForYou && Number(item.stock ?? 0) <= 0

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`variant-option${isSelected ? " selected" : ""}${itemOutOfStock ? " is-out" : ""}`}
                        onClick={() => {
                          setSelectedVariantId(item.id)
                          setSelectedImageIndex(0)
                          setQuantity(1)
                          setCartMessage("")
                          setCartError("")
                        }}
                        role="option"
                        aria-selected={isSelected}
                      >
                        <div className="variant-option-text">
                          <span>{item.name || "Standard"}</span>
                          {itemOutOfStock && <small>Out of stock</small>}
                        </div>
                        <strong>{`\u20b9${(itemPrice / 100).toLocaleString("en-IN")}`}</strong>
                      </button>
                    )
                  })}
                </div>
              </div>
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
                          <LuX />
                        </button>
                      </div>
                    ) : (
                      <label
                        className={`custom-upload-dropzone ${invalidField === "customImage" ? "is-invalid" : ""}`}
                        htmlFor={customImageId}
                      >
                        <LuImagePlus aria-hidden="true" />
                        <span>Upload Reference Photo</span>
                        <small>PNG, JPG, WEBP, or HEIC up to 15MB</small>
                      </label>
                    )}

                    <input
                      id={customImageId}
                      ref={customImageInputRef}
                      className="custom-upload-input"
                      type="file"
                      accept="image/*"
                      aria-invalid={invalidField === "customImage"}
                      onChange={handleCustomImageChange}
                    />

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
                        aria-describedby={`${whatsAppId}-help`}
                        required
                      />
                      <small id={`${whatsAppId}-help`}>We’ll send your digital preview here before printing.</small>
                    </label>
                  </fieldset>
                )}

                {hasNameOptions && (
                  <fieldset className="custom-fieldset custom-name-options">
                    <legend>{isMadeJustForYou ? "2. Personalization & Gift Box" : "Personalization & Gift Box"}</legend>

                    {canAddNamePlate && (
                      <label className={`custom-base-option ${selectedNameOption === "name_plate" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="customNameOption"
                          checked={selectedNameOption === "name_plate"}
                          onChange={() => {
                            setCustomNameOption("name_plate")
                            setCartMessage("")
                            setCartError("")
                          }}
                        />
                        <span>
                          <strong>Add name plate</strong>
                          <small>+{formatCartPrice(CUSTOM_BASE_FEE)}</small>
                        </span>
                      </label>
                    )}

                    {canAddName && (
                      <label className={`custom-base-option ${selectedNameOption === "name" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="customNameOption"
                          checked={selectedNameOption === "name"}
                          onChange={() => {
                            setCustomNameOption("name")
                            setCartMessage("")
                            setCartError("")
                          }}
                        />
                        <span>
                          <strong>Add name on base</strong>
                          <small>No extra cost</small>
                        </span>
                      </label>
                    )}

                    <label className={`custom-base-option ${selectedNameOption === "none" ? "selected" : ""}`}>
                      <input
                        type="radio"
                        name="customNameOption"
                        checked={selectedNameOption === "none"}
                        onChange={() => {
                          setCustomNameOption("none")
                          setCustomBaseText("")
                          setCartMessage("")
                          setCartError("")
                        }}
                      />
                      <span>
                        <strong>No name</strong>
                        <small>Keep it clean</small>
                      </span>
                    </label>

                    {selectedNameOption !== "none" && (
                      <label className="custom-base-text" htmlFor={baseTextId}>
                        <span>{selectedNameOption === "name_plate" ? "Name plate text" : "Name on base"}</span>
                        <input
                          id={baseTextId}
                          ref={customBaseTextInputRef}
                          type="text"
                          value={customBaseText}
                          onChange={handleCustomBaseTextChange}
                          maxLength={CUSTOM_BASE_TEXT_MAX_LENGTH}
                          placeholder="Name or short message"
                          aria-invalid={invalidField === "customBaseText"}
                          aria-describedby={`${baseTextId}-count`}
                        />
                        <small id={`${baseTextId}-count`}>{customBaseText.length}/{CUSTOM_BASE_TEXT_MAX_LENGTH} characters</small>
                      </label>
                    )}

                    {canAddProductBox && (
                      <label className={`custom-base-option ${includeProductBox ? "selected" : ""}`}>
                        <input
                          type="checkbox"
                          checked={includeProductBox}
                          onChange={(event) => {
                            setIncludeProductBox(event.target.checked)
                            setCartMessage("")
                            setCartError("")
                          }}
                        />
                        <span>
                          <strong>Add gift / product box</strong>
                          <small>+{formatCartPrice(GIFT_BOX_FEE)}</small>
                        </span>
                      </label>
                    )}
                  </fieldset>
                )}
              </div>
            )}

            <div className="product-purchase-bar">
              <div className="quantity-row">
                <span>Quantity</span>
                <div className="quantity-stepper" role="group" aria-label="Quantity selector">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                    disabled={!isAvailable || quantity <= 1}
                  >
                    <LuMinus />
                  </button>
                  <strong>{quantity}</strong>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((current) => Math.min(Math.max(1, maxOrderQuantity), current + 1))}
                    disabled={!isAvailable || quantity >= maxOrderQuantity}
                  >
                    <LuPlus />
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
                  aria-pressed={isWishlisted}
                  onClick={handleToggleWishlist}
                  disabled={isTogglingWishlist}
                >
                  <LuHeart aria-hidden="true" />
                </button>
              </div>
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
          </div>
        </div>

        <ProductReviews
          productId={product.id}
          productName={product.name}
          onStatsChange={setReviewStats}
        />

        {relatedProducts.length > 0 && (
          <div className="related-products">
            <h3>You Might Also Like</h3>
            <div className="related-products-grid">
              {relatedProducts.map((item) => (
                <ProductCard
                  key={item.id}
                  product={item}
                  onClick={(selectedProduct) => navigate(`/product/${selectedProduct.slug || selectedProduct.id}`)}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {openAuth && (
        <Suspense fallback={null}>
          <AuthModal isOpen={openAuth} onClose={() => setOpenAuth(false)}>
            <AuthForm
              initialMode="login"
              onAuthSuccess={async () => {
                setOpenAuth(false)
                if (product?.id) {
                  const userId = await getCurrentUserId()
                  if (userId) {
                    const wishlisted = await isProductWishlisted({ userId, productId: product.id }).catch(() => false)
                    setIsWishlisted(wishlisted)
                  }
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
