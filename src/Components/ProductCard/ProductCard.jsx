import './product-card.css'
import { NavLink } from 'react-router-dom'
import {
  getLowestVariantPrice,
  isCustomProduct,
  parseListField,
  PRODUCT_PLACEHOLDER_IMAGE,
} from '../../utils/products'

function ProductCard({ product, onClick }) {
  const variants = product.product_variants || []
  const activeVariants = variants.filter((variant) => variant.is_active !== false)
  const minPrice = getLowestVariantPrice(variants)
  const formattedPrice = `\u20b9${(minPrice / 100).toLocaleString("en-IN")}`
  const categories = parseListField(product.categories || product.category)
  const isCustom = isCustomProduct(product)
  const primaryVariant = activeVariants[0] || variants[0]
  const image =
    parseListField(primaryVariant?.image_urls)[0] ||
    primaryVariant?.image_url ||
    activeVariants.map((item) => parseListField(item.image_urls)[0] || item.image_url).find(Boolean) ||
    product.image_url ||
    PRODUCT_PLACEHOLDER_IMAGE
  const productPath = product.id ? `/product/${product.slug || product.id}` : null

  return (
    <article className="product-card card">
      <div className="img-wrapper">
        <img
          src={image}
          alt={product.name}
          className="product-image"
          loading="lazy"
          decoding="async"
        />
        {isCustom && <span className="product-card-badge">Made on Order</span>}
      </div>

      {categories.length > 0 && (
        <small className="text-primary">
          {categories.join(", ")}
        </small>
      )}

      <h6 className="bold-700">
        {product.name}
      </h6>

      <h5 className="text-primary bold-700">
        {activeVariants.length > 1 ? `From ${formattedPrice}` : formattedPrice}
      </h5>

      {productPath ? (
        <NavLink
          to={productPath}
          className="secondary mt-1 product-card-link"
        >
          View Details
        </NavLink>
      ) : (
        <button
          type="button"
          onClick={() => onClick?.(product)}
          className="secondary mt-1"
        >
          View Details
        </button>
      )}
    </article>
  )
}

export default ProductCard
