import { LuArrowRight, LuSparkles } from 'react-icons/lu'
import { Link, NavLink } from 'react-router-dom'
import { getLowestVariantPrice, parseListField, PRODUCT_PLACEHOLDER_IMAGE } from '../../utils/products'
import './hero.css'

const getCardImage = (product) => {
  const variants = product?.product_variants || []
  const activeVariants = variants.filter((variant) => variant.is_active !== false)
  const primary = activeVariants[0] || variants[0]

  return (
    parseListField(primary?.image_urls)[0] ||
    primary?.image_url ||
    activeVariants.map((item) => parseListField(item.image_urls)[0] || item.image_url).find(Boolean) ||
    product?.image_url ||
    PRODUCT_PLACEHOLDER_IMAGE
  )
}

function Hero({ showcaseProducts = [], customProductPath = '/shop/custom-figurines' }) {
  const featuredList = showcaseProducts.slice(0, 3)
  const primaryShowcase = featuredList[0]
  const secondaryShowcases = featuredList.slice(1)

  return (
    <section className="hero">
      <div className="hero-copy">
        <small className="tag bold-700">✨ Custom Chibi &amp; Resin Figurines · India</small>
        <h1 className="bold-800">
          Tiny figurines,
          <span className="gradient-text">big feelings</span>
        </h1>
        <p>
          Personalized custom chibi figurines from your photo, 3D-printed chess sets,
          and collectible resin gifts—handcrafted with care in Kollam, Kerala.
        </p>
        <div className="btn-container hero-actions">
          <Link className="primary hero-cta-link" to="/shop">
            Shop Figurines <LuArrowRight aria-hidden="true" />
          </Link>
          <Link className="secondary hero-cta-link" to={customProductPath}>
            <LuSparkles aria-hidden="true" /> Create Your Mini
          </Link>
        </div>
      </div>

      {primaryShowcase ? (
        <div className="hero-showcase" aria-label="Featured handcrafted figurines">
          <span className="hero-katakana-accent" aria-hidden="true">プチプチ</span>

          <NavLink
            to={`/product/${primaryShowcase.slug || primaryShowcase.id}`}
            className="hero-showcase-card hero-showcase-primary"
          >
            <img
              src={getCardImage(primaryShowcase)}
              alt={primaryShowcase.name}
              width="640"
              height="800"
              fetchPriority="high"
              decoding="async"
            />
            <div className="hero-showcase-caption">
              <strong>{primaryShowcase.name}</strong>
              <span>
                From {`\u20b9${(getLowestVariantPrice(primaryShowcase.product_variants) / 100).toLocaleString('en-IN')}`}
              </span>
            </div>
          </NavLink>

          {secondaryShowcases.length > 0 && (
            <div className="hero-showcase-side">
              {secondaryShowcases.map((item) => (
                <NavLink
                  key={item.id}
                  to={`/product/${item.slug || item.id}`}
                  className="hero-showcase-card hero-showcase-mini"
                >
                  <img
                    src={getCardImage(item)}
                    alt={item.name}
                    width="400"
                    height="400"
                    loading="eager"
                    decoding="async"
                  />
                  <div className="hero-showcase-caption compact">
                    <strong>{item.name}</strong>
                  </div>
                </NavLink>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="hero-mark" aria-label="Puchi Puchi in Japanese">
          <span>プチ</span>
          <span>プチ</span>
        </div>
      )}
    </section>
  )
}

export default Hero
