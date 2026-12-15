import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import './product-details.css'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { LuArrowLeft, LuHeart, LuImagePlus, LuMinus, LuPlus, LuSend, LuShoppingBag, LuStar, LuX } from 'react-icons/lu'
import { supabase } from '../../utils/supabase'
import ProductCard from '../../Components/ProductCard/ProductCard'
import { addItemToCart, CUSTOM_BASE_FEE, deleteCustomOrderImage, formatCartPrice, getCurrentUserId, GIFT_BOX_FEE, uploadCustomOrderImage } from '../../utils/cart'
import { fetchActiveProducts, fetchProductDetailsByKey } from '../../utils/catalogCache'
import { getLowestPricedVariant, parseListField, PRODUCT_PLACEHOLDER_IMAGE } from '../../utils/products'
import { isTimeoutError, withRequestTimeout } from '../../utils/request'
import { sanitizeRichText } from '../../utils/richText'
import { deleteReviewImage, uploadReviewImage } from '../../utils/reviews'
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

function ProductReviews({ productId, productName }) {
  const reviewImageInputRef = useRef(null)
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
        if (isCurrent) setReviews(data || [])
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
  }, [productId])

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
    <section className="product-reviews" aria-label={`${productName} reviews`}>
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
              {review.review_image_url && <img className="product-review-image" src={review.review_image_url} alt={`Photo shared by ${review.reviewer_first_name}`} loading="lazy" />}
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

      <form className="product-review-form" onSubmit={submitReview}>
        <h3>Leave a review</h3>
        <div className="product-review-form-grid">
          <label>First name<input type="text" value={form.reviewer_first_name} onChange={(event) => handleFormChange("reviewer_first_name", event.target.value.slice(0, 40))} maxLength={40} required /></label>
          <label>Place<input type="text" value={form.place} onChange={(event) => handleFormChange("place", event.target.value.slice(0, 80))} maxLength={80} required /></label>
          <label>Rating<select value={form.rating} onChange={(event) => handleFormChange("rating", event.target.value)}>{[5, 4, 3, 2, 1].map((rating) => <option value={rating} key={rating}>{rating} star{rating === 1 ? "" : "s"}</option>)}</select></label>
          <label className="product-review-form-wide">Review<textarea value={form.review_text} onChange={(event) => handleFormChange("review_text", event.target.value.slice(0, 1000))} maxLength={1000} rows={5} required /></label>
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
        {formError && <p className="product-review-message error">{formError}</p>}
        {formStatus && <p className="product-review-message">{formStatus}</p>}
        <button type="submit" className="primary product-review-submit" disabled={isSubmitting}><LuSend /> {isSubmitting ? "Submitting..." : "Submit Review"}</button>
      </form>
    </section>
  )
}

function ProductDetails() {
  const { productKey } = useParams()
  const navigate = useNavigate()
  const customImageInputRef = useRef(null)
  const [product, setProduct] = useState(null)
  const [relatedProducts, setRelatedProducts] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [selectedVariantId, setSelectedVariantId] = useState(null)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [productError, setProductError] = useState("")
  const [isAddingToCart, setIsAddingToCart] = useState(false)
  const [cartMessage, setCartMessage] = useState("")
  const [cartError, setCartError] = useState("")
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

    const fetchProduct = async () => {
      if (!productKey) {
        setProduct(false)
        setLoading(false)
        return
      }

      setLoading(true)
      setProduct(null)
      setProductError("")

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

    fetchProduct()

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
        <p className="product-status">Loading...</p>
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
  const price = variant?.discount_price || variant?.price || 0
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
  const displayPrice = price + customNameFee + (includeProductBox ? GIFT_BOX_FEE : 0)
  const formattedPrice = formatCartPrice(displayPrice)
  const variantImages = parseListField(variant?.image_urls || variant?.image_url)
  const image = variantImages[selectedImageIndex] || variantImages[0] || PRODUCT_PLACEHOLDER_IMAGE
  const categories = parseListField(product.categories || product.category)
  const categoryLabel = categories.join(", ")
  const descriptionHtml = sanitizeRichText(product.description)
  const stockCount = Number(variant?.stock ?? 0)
  const hasStock = stockCount > 0
  const canAddToCart = Boolean(variant?.id) && hasStock && !isAddingToCart
  const isMadeJustForYou = product.is_custom === true || categories.some((category) => (
    category.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou")
  ))

  const handleToggleWishlist = async () => {
    if (!product?.id || isTogglingWishlist) return

    setCartMessage("")
    setCartError("")
    setIsTogglingWishlist(true)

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

      const nextState = await toggleWishlistProduct({ userId, productId: product.id })
      setIsWishlisted(nextState)
      setCartMessage(nextState ? "Saved to your wishlist." : "Removed from your wishlist.")
      if (nextState) {
        trackAddToWishlist({
          product,
          variant,
          pricePaise: displayPrice,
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

    if (!variant?.id) {
      setCartError("Please choose an available variant.")
      return
    }

    if (!hasStock) {
      setCartError("This variant is out of stock.")
      return
    }

    if (quantity > stockCount) {
      setCartError(`Only ${stockCount} ${stockCount === 1 ? "item is" : "items are"} available.`)
      return
    }

    if (isMadeJustForYou && !customImageFile) {
      setCartError("Please upload one reference image before adding this custom product to your cart.")
      return
    }

    const whatsAppDigits = whatsAppNumber.replace(/\D/g, "")
    if (isMadeJustForYou && (whatsAppDigits.length < 10 || whatsAppDigits.length > 15)) {
      setCartError("Please enter a valid WhatsApp number so we can send your preview.")
      return
    }

    if (selectedNameOption !== "none" && !customBaseText.trim()) {
      setCartError("Please enter the name or text for this personalization.")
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
        pricePaise: displayPrice,
        quantity,
      })
      setCartMessage("Added to cart.")
      setCustomImageFile(null)
      setCustomImagePreview("")
      setWhatsAppNumber("")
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
    setCustomBaseText(event.target.value.slice(0, CUSTOM_BASE_TEXT_MAX_LENGTH))
  }

  const handleWhatsAppNumberChange = (event) => {
    setCartMessage("")
    setCartError("")
    setWhatsAppNumber(event.target.value.slice(0, 32))
  }

  const handleCustomImageChange = (event) => {
    const file = event.target.files?.[0]
    setCartMessage("")
    setCartError("")

    if (!file) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      return
    }

    if (!file.type.startsWith("image/")) {
      setCustomImageFile(null)
      setCustomImagePreview("")
      setCartError("Please upload an image file.")
      event.target.value = ""
      return
    }

    if (file.size > CUSTOM_IMAGE_MAX_BYTES) {
      setCustomImageFile(null)
      setCustomImagePreview("")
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

  return (
    <div className="product-details-page">
      <section className="product-details-section">
        <NavLink to="/shop" className="product-back-link">
          <LuArrowLeft /> Back to Shop
        </NavLink>

        <div className="product-detail-grid">
          <div className="product-visual-card">
            <img src={image} alt={product.name} className="product-detail-image" />
            {variantImages.length > 1 && (
              <div className="product-image-strip" aria-label="Product images">
                {variantImages.map((imageUrl, index) => (
                  <button
                    type="button"
                    className={index === selectedImageIndex ? "selected" : ""}
                    key={`${imageUrl}-${index}`}
                    onClick={() => setSelectedImageIndex(index)}
                    aria-label={`Show product image ${index + 1}`}
                  >
                    <img src={imageUrl} alt="" loading="lazy" decoding="async" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="product-info-panel">
            {categoryLabel && (
              <small className="product-category">{categoryLabel}</small>
            )}

            <h1>{product.name}</h1>
            <h3>{formattedPrice}</h3>

            {variant?.id && (
              <p className={`product-stock ${hasStock ? "" : "out"}`}>
                {hasStock ? `${stockCount} ${stockCount === 1 ? "item" : "items"} left in stock` : "Out of stock"}
              </p>
            )}

            {descriptionHtml ? (
              <div
                className="product-description"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            ) : (
              <p className="product-description">No description available</p>
            )}

            {variants.length > 1 && (
              <div className="variant-picker">
                <div className="variant-picker-heading">
                  <span>Choose Variant</span>
                  <small>{variants.length} available</small>
                </div>

                <div className="variant-options" role="listbox" aria-label="Product variants">
                  {variants.map((item) => {
                    const itemPrice = item.discount_price || item.price || 0
                    const isSelected = item.id === variant?.id

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`variant-option${isSelected ? " selected" : ""}`}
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
                        <span>{item.name || "Standard"}</span>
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
                  <>
                    <div>
                      <h6>Reference Image</h6>
                      <p>Upload one image under 15MB before adding this custom product to cart.</p>
                    </div>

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
                      <label className="custom-upload-dropzone" htmlFor="customReferenceImage">
                        <LuImagePlus />
                        <span>Choose Image</span>
                        <small>PNG, JPG, WEBP, or HEIC up to 15MB</small>
                      </label>
                    )}

                    <input
                      id="customReferenceImage"
                      ref={customImageInputRef}
                      className="custom-upload-input"
                      type="file"
                      accept="image/*"
                      onChange={handleCustomImageChange}
                    />

                    <label className="custom-base-text custom-whatsapp-number" htmlFor="customWhatsAppNumber">
                      <span>WhatsApp number for your preview</span>
                      <input
                        id="customWhatsAppNumber"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={whatsAppNumber}
                        onChange={handleWhatsAppNumberChange}
                        placeholder="e.g. +91 98765 43210"
                        maxLength={32}
                        required
                      />
                      <small>We’ll send your product preview here for approval before printing.</small>
                    </label>
                  </>
                )}

                {hasNameOptions && (
                  <div className="custom-name-options">
                    <h6>Personalization & product box</h6>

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
                          <strong>Add name</strong>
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
                        <small>Keep it simple</small>
                      </span>
                    </label>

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
                          <strong>Add product box</strong>
                          <small>+{formatCartPrice(GIFT_BOX_FEE)}</small>
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {selectedNameOption !== "none" && (
                  <label className="custom-base-text" htmlFor="customBaseText">
                    <span>{selectedNameOption === "name_plate" ? "Name plate text" : "Name"}</span>
                    <input
                      id="customBaseText"
                      type="text"
                      value={customBaseText}
                      onChange={handleCustomBaseTextChange}
                      maxLength={CUSTOM_BASE_TEXT_MAX_LENGTH}
                      placeholder="Name or short text"
                    />
                    <small>{customBaseText.length}/{CUSTOM_BASE_TEXT_MAX_LENGTH} characters</small>
                  </label>
                )}
              </div>
            )}

            <div className="quantity-row">
              <span>Quantity:</span>
              <div className="quantity-stepper" aria-label="Quantity selector">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                  disabled={!hasStock}
                >
                  <LuMinus />
                </button>
                <strong>{quantity}</strong>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((current) => Math.min(stockCount, current + 1))}
                  disabled={!hasStock || quantity >= stockCount}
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
                <LuShoppingBag /> {isAddingToCart ? "Adding..." : "Add to Cart"}
              </button>
              <button
                className={`wishlist-button${isWishlisted ? " active" : ""}`}
                type="button"
                aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                aria-pressed={isWishlisted}
                onClick={handleToggleWishlist}
                disabled={isTogglingWishlist}
              >
                <LuHeart />
              </button>
            </div>

            {(cartMessage || cartError) && (
              <div className={`cart-feedback ${cartError ? "error" : ""}`}>
                <span>{cartError || cartMessage}</span>
                {cartMessage === "Added to cart." && !cartError && (
                  <NavLink to="/cart" className="cart-feedback-link">
                    View Cart
                  </NavLink>
                )}
              </div>
            )}
          </div>
        </div>

        <ProductReviews productId={product.id} productName={product.name} />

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
    </div>
  )
}

export default ProductDetails
