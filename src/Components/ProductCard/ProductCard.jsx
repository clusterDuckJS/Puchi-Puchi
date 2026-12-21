import './product-card.css'
import { LuHeart, LuStar } from 'react-icons/lu'
import { NavLink } from 'react-router-dom'
import {
  getLowestPricedVariant,
  getLowestVariantPrice,
  getVariantDiscountPercent,
  isCustomProduct,
  isProductAvailable,
  parseListField,
  PRODUCT_PLACEHOLDER_IMAGE,
} from '../../utils/products'

function ProductCard({
  product,
  onClick,
  eager = false,
  ratingSummary = null,
  customAvailability = null,
  isWishlisted = false,
  onToggleWishlist = null,
}) {
  const variants = product.product_variants || []
  const activeVariants = variants.filter((variant) => variant.is_active !== false)
  const lowestVariant = getLowestPricedVariant(activeVariants.length ? activeVariants : variants)
  const regularPrice = Number(lowestVariant?.price || 0)
  const discountPrice = Number(lowestVariant?.discount_price || 0)
  const hasDiscount = discountPrice > 0 && regularPrice > 0 && discountPrice < regularPrice
  const discountPercent = getVariantDiscountPercent(lowestVariant)
  const displayPrice = hasDiscount
    ? discountPrice
    : (regularPrice > 0 ? regularPrice : getLowestVariantPrice(variants))
  const formattedPrice = `\u20b9${(displayPrice / 100).toLocaleString("en-IN")}`
  const formattedRegularPrice = `\u20b9${(regularPrice / 100).toLocaleString("en-IN")}`

  const categories = parseListField(product.categories || product.category)
  const isCustom = isCustomProduct(product)
  const isAvailable = isProductAvailable(product, customAvailability)
  const totalStock = isCustom
    ? null
    : activeVariants.reduce((sum, item) => sum + Math.max(0, Number(item.stock || 0)), 0)
  const isLowStock = !isCustom && isAvailable && totalStock > 0 && totalStock <= 3

  const primaryVariant = activeVariants[0] || variants[0]
  const variantImageList = [
    ...parseListField(primaryVariant?.image_urls),
    ...(primaryVariant?.image_url ? [primaryVariant.image_url] : []),
    ...activeVariants.flatMap((item) => [
      ...parseListField(item.image_urls),
      ...(item.image_url ? [item.image_url] : []),
    ]),
    ...(product.image_url ? [product.image_url] : []),
  ].filter(Boolean)
  const uniqueImages = Array.from(new Set(variantImageList))
  const image = uniqueImages[0] || PRODUCT_PLACEHOLDER_IMAGE
  const secondaryImage = uniqueImages[1] || null
  const productPath = product.id ? `/product/${product.slug || product.id}` : null

  const badges = []
  if (!isAvailable) {
    badges.push({ label: isCustom ? "Slots Full" : "Sold Out", tone: "muted" })
  } else if (hasDiscount && discountPercent > 0) {
    badges.push({ label: `${discountPercent}% OFF`, tone: "discount" })
  }

  if (isAvailable) {
    if (isCustom) {
      badges.push({ label: "Made on Order", tone: "custom" })
    } else if (product.is_best_seller) {
      badges.push({ label: "Best Seller", tone: "accent" })
    } else if (product.is_new_arrival) {
      badges.push({ label: "New", tone: "soft" })
    } else if (isLowStock) {
      badges.push({ label: `Only ${totalStock} left`, tone: "warn" })
    }
  }

  const visibleBadges = badges.slice(0, 2)
  const reviewCount = Number(ratingSummary?.count || 0)
  const reviewAverage = Number(ratingSummary?.average || 0)

  const handleCardFallback = () => {
    if (!productPath) {
      onClick?.(product)
    }
  }

  const mediaContent = (
    <>
      <img
        src={image}
        alt={product.name}
        width="600"
        height="600"
        className={`product-image${secondaryImage ? " has-hover-image" : ""}`}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
      {secondaryImage && (
        <img
          src={secondaryImage}
          alt=""
          aria-hidden="true"
          width="600"
          height="600"
          className="product-image product-image-secondary"
          loading="lazy"
          decoding="async"
        />
      )}
    </>
  )

  return (
    <article className={`product-card card${isAvailable ? "" : " is-unavailable"}`}>
      <div className="product-card-media">
        {productPath ? (
          <NavLink
            to={productPath}
            className="img-wrapper product-image-link"
            aria-label={`View ${product.name}`}
          >
            {mediaContent}
          </NavLink>
        ) : (
          <button
            type="button"
            className="img-wrapper product-image-link"
            onClick={handleCardFallback}
            aria-label={`View ${product.name}`}
          >
            {mediaContent}
          </button>
        )}

        {visibleBadges.length > 0 && (
          <div className="product-card-badges">
            {visibleBadges.map((badge) => (
              <span key={badge.label} className={`product-card-badge tone-${badge.tone}`}>
                {badge.label}
              </span>
            ))}
          </div>
        )}

        {onToggleWishlist && product.id && (
          <button
            type="button"
            className={`product-card-wishlist${isWishlisted ? " active" : ""}`}
            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            aria-pressed={isWishlisted}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onToggleWishlist(product)
            }}
          >
            <LuHeart aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="product-card-body">
        <div className="product-card-meta-row">
          {categories.length > 0 ? (
            <small className="product-card-category" title={categories.join(", ")}>
              {categories.join(", ")}
            </small>
          ) : (
            <span />
          )}

          {reviewCount > 0 && (
            <span className="product-card-rating" aria-label={`Rated ${reviewAverage.toFixed(1)} out of 5 from ${reviewCount} reviews`}>
              <LuStar aria-hidden="true" />
              <strong>{reviewAverage.toFixed(1)}</strong>
              <span>({reviewCount})</span>
            </span>
          )}
        </div>

        <h3 className="bold-700 product-card-title">
          {productPath ? (
            <NavLink to={productPath} className="product-card-title-link">
              {product.name}
            </NavLink>
          ) : (
            product.name
          )}
        </h3>

        <div className="product-card-price-row">
          <p className="product-card-price text-primary bold-700">
            {activeVariants.length > 1 ? `From ${formattedPrice}` : formattedPrice}
          </p>
          {hasDiscount && (
            <s className="product-card-original-price">{formattedRegularPrice}</s>
          )}
        </div>

        {activeVariants.length > 1 && (
          <small className="product-card-variants">{activeVariants.length} options</small>
        )}

        {productPath ? (
          <NavLink
            to={productPath}
            className="secondary product-card-link"
          >
            {isAvailable ? "View Details" : "Check Details"}
          </NavLink>
        ) : (
          <button
            type="button"
            onClick={() => onClick?.(product)}
            className="secondary product-card-link"
          >
            {isAvailable ? "View Details" : "Check Details"}
          </button>
        )}
      </div>
    </article>
  )
}

export default ProductCard
