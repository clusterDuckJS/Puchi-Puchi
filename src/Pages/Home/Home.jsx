import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import './home.css'
import Hero from '../../Components/Hero/Hero'
import Section from '../../Components/Section/Section'
import { LuArrowRight, LuBox, LuCamera, LuCheck, LuHeart, LuStar, LuWandSparkles } from 'react-icons/lu'
import ProductCard from '../../Components/ProductCard/ProductCard'
import { formatCartPrice, FREE_STANDARD_SHIPPING_THRESHOLD } from '../../utils/cart.js'
import {
  fetchActiveProducts,
  fetchGalleryImages,
  fetchRecentApprovedReviews,
  fetchReviewSummaries,
} from '../../utils/catalogCache.js'
import { isCustomProduct, parseListField, PRODUCT_PLACEHOLDER_IMAGE } from '../../utils/products.js'
import {
  formatWorkingDaysLabel,
  useStoreSettings,
} from '../../utils/storeSettings.js'
import { useWishlistIds } from '../../utils/useWishlistIds.js'
import SeoHead from '../../Components/SeoHead/SeoHead'
import {
  buildOrganizationSchema,
  buildWebSiteSchema,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
} from '../../utils/seo'
import { GUIDES, STORE_CATEGORIES } from '../../utils/seoData'
import { Link, useNavigate } from 'react-router-dom'

const AuthForm = lazy(() => import('../../Components/Auth/AuthForm'))
const AuthModal = lazy(() => import('../../Components/Auth/AuthModal'))

const getHasRealImage = (product) => {
  const variants = product?.product_variants || []
  return variants.some((item) => {
    const img = parseListField(item?.image_urls)[0] || item?.image_url
    return Boolean(img && img !== PRODUCT_PLACEHOLDER_IMAGE)
  }) || Boolean(product?.image_url && product.image_url !== PRODUCT_PLACEHOLDER_IMAGE)
}

function HomeSkeletonRow() {
  return (
    <div className="card-container product-grid" aria-label="Loading figurines">
      {[1, 2, 3].map((item) => (
        <div className="home-skeleton-card" key={item}>
          <span />
          <small />
          <strong />
          <em />
        </div>
      ))}
    </div>
  )
}

function Home() {
  const navigate = useNavigate()
  const [allProducts, setAllProducts] = useState([])
  const [newArrivals, setNewArrivals] = useState([])
  const [bestSellers, setBestSellers] = useState([])
  const [reviewSummaries, setReviewSummaries] = useState({})
  const [recentReviews, setRecentReviews] = useState([])
  const [galleryPreview, setGalleryPreview] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const storeSettings = useStoreSettings()
  const dispatchDays = storeSettings.customDispatchWorkingDays
  const {
    wishlistIds,
    toggleProduct,
    authPromptOpen,
    setAuthPromptOpen,
    refreshWishlist,
  } = useWishlistIds()

  useEffect(() => {
    let isCurrent = true

    const loadHomeData = async () => {
      setLoading(true)
      setLoadError("")

      const [productsResult, summariesResult, reviewsResult, galleryResult] = await Promise.allSettled([
        fetchActiveProducts(),
        fetchReviewSummaries(),
        fetchRecentApprovedReviews({ limit: 3 }),
        fetchGalleryImages(),
      ])

      if (!isCurrent) return

      if (productsResult.status === "fulfilled") {
        const products = productsResult.value || []
        setAllProducts(products)
        setNewArrivals(products.filter((product) => product.is_new_arrival).slice(0, 3))
        setBestSellers(products.filter((product) => product.is_best_seller).slice(0, 3))
      } else {
        console.error("Error fetching products:", productsResult.reason)
        setLoadError("We could not load our figurines right now. Please try again in a moment.")
      }

      if (summariesResult.status === "fulfilled") {
        setReviewSummaries(summariesResult.value || {})
      }

      if (reviewsResult.status === "fulfilled") {
        setRecentReviews(reviewsResult.value || [])
      }

      if (galleryResult.status === "fulfilled") {
        setGalleryPreview((galleryResult.value || []).slice(0, 4))
      }

      setLoading(false)
    }

    loadHomeData()

    return () => {
      isCurrent = false
    }
  }, [])

  const showcaseProducts = useMemo(() => {
    const withImages = allProducts.filter(getHasRealImage)
    const prioritized = [
      ...withImages.filter((item) => item.is_featured),
      ...withImages.filter((item) => isCustomProduct(item) && !item.is_featured),
      ...withImages.filter((item) => item.is_best_seller && !item.is_featured && !isCustomProduct(item)),
      ...withImages,
    ]
    const seen = new Set()
    const unique = []
    for (const item of prioritized) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        unique.push(item)
      }
      if (unique.length === 3) break
    }
    return unique
  }, [allProducts])

  const customProductPath = useMemo(() => {
    const customItem = allProducts.find((item) => isCustomProduct(item))
    return customItem ? `/product/${customItem.slug || customItem.id}` : "/shop?filter=custom"
  }, [allProducts])

  const productById = useMemo(() => {
    const map = new Map()
    allProducts.forEach((item) => map.set(item.id, item))
    return map
  }, [allProducts])

  const homeJsonLd = useMemo(
    () => [buildOrganizationSchema(), buildWebSiteSchema()],
    [],
  )

  return (
    <main className='container home'>
      <SeoHead
        title={DEFAULT_TITLE}
        description={DEFAULT_DESCRIPTION}
        canonicalPath="/"
        jsonLd={homeJsonLd}
      />
      <Hero showcaseProducts={showcaseProducts} customProductPath={customProductPath} />

      <div className="damage-guarantee-banner" aria-label="Transit damage replacement guarantee and free delivery">
        <div className="damage-guarantee-track">
          {Array.from({ length: 4 }).map((_, index) => (
            <span key={index} aria-hidden={index > 0 || undefined}>
              We pack with love, but accidents happen. Enjoy our 100% replacement guarantee for transit damage. (
              <Link to="/return-policy" tabIndex={index > 0 ? -1 : undefined}>T&amp;Cs apply</Link>) · Free delivery on orders of ₹1,000 or more
            </span>
          ))}
        </div>
      </div>

      <Section
        id="custom-chibi"
        sectionClass="home-section how-section"
        tag="🎀 Simple & Fun"
        title="How It Works"
        description="Getting your own chibi is as easy as 1-2-3!">
        <div className="card-container steps-grid">
          <div className="card step-card">
            <div className="step-icon">
              <LuCamera aria-hidden="true" />
              <span>1</span>
            </div>
            <h3 className='bold-700 center'>Upload Your Photo</h3>
            <p className='center'>Easily upload your photo and place your order in just a few clicks.</p>
          </div>

          <div className="card step-card">
            <div className="step-icon">
              <LuWandSparkles aria-hidden="true" />
              <span>2</span>
            </div>
            <h3 className='bold-700 center'>Preview &amp; Approve</h3>
            <p className='center'>We create your custom design and send a preview on WhatsApp. Request changes until you love it.</p>
          </div>

          <div className="card step-card">
            <div className="step-icon">
              <LuBox aria-hidden="true" />
              <span>3</span>
            </div>
            <h3 className='bold-700 center'>We Craft &amp; Ship</h3>
            <p className='center'>Once approved, we handcraft your figurine and dispatch it within {formatWorkingDaysLabel(dispatchDays)}.</p>
          </div>
        </div>

        <div className="promise-strip">
          <span><LuCheck aria-hidden="true" /> 2 free revisions included</span>
          <span><LuCheck aria-hidden="true" /> Preview before production</span>
          <span><LuCheck aria-hidden="true" /> Free delivery on {formatCartPrice(FREE_STANDARD_SHIPPING_THRESHOLD)}+</span>
          <span><LuCheck aria-hidden="true" /> Handmade with care</span>
        </div>
      </Section>

      <Section
        sectionClass="home-section product-section"
        tag="🌸 Just Dropped"
        title="New Arrivals"
        description="Fresh off the crafting table, meet our newest cuties!">
        {loading && <HomeSkeletonRow />}
        {!loading && loadError && (
          <p className="home-grid-status text-error" role="alert">{loadError}</p>
        )}
        {!loading && !loadError && newArrivals.length === 0 && (
          <p className="home-grid-status">New arrivals are coming soon. Visit our shop to explore everything!</p>
        )}
        {!loading && !loadError && newArrivals.length > 0 && (
          <>
            <div className="card-container product-grid">
              {newArrivals.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  eager={index < 3}
                  ratingSummary={reviewSummaries[product.id] || null}
                  customAvailability={storeSettings}
                  isWishlisted={wishlistIds.has(product.id)}
                  onToggleWishlist={toggleProduct}
                  onClick={(p) => navigate(`/product/${p.slug || p.id}`)}
                />
              ))}
            </div>
            <Link className="view-all-link" to="/shop?filter=new-arrivals">
              View All New Arrivals <LuArrowRight aria-hidden="true" />
            </Link>
          </>
        )}
      </Section>

      <Section
        sectionClass="home-section product-section best-seller-section"
        tag="⭐ Best Sellers"
        title="Our Cutest Figurines"
        description="Discover our most loved chibi characters, ready to find a new home!">
        {loading && <HomeSkeletonRow />}
        {!loading && loadError && (
          <p className="home-grid-status text-error" role="alert">{loadError}</p>
        )}
        {!loading && !loadError && bestSellers.length === 0 && (
          <p className="home-grid-status">Browse the full collection to discover customer favorites.</p>
        )}
        {!loading && !loadError && bestSellers.length > 0 && (
          <div className="card-container product-grid">
            {bestSellers.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                ratingSummary={reviewSummaries[product.id] || null}
                customAvailability={storeSettings}
                isWishlisted={wishlistIds.has(product.id)}
                onToggleWishlist={toggleProduct}
                onClick={(p) => navigate(`/product/${p.slug || p.id}`)}
              />
            ))}
          </div>
        )}

        <Link className="view-all-link" to="/shop">
          View All Products <LuArrowRight aria-hidden="true" />
        </Link>
      </Section>

      {recentReviews.length > 0 && (
        <Section
          sectionClass="home-section social-proof-section"
          tag="💖 Customer Love"
          title="Stories from Happy Shelves"
          description="Real photos and notes from collectors who brought a Puchi Puchi home.">
          <div className="home-reviews-grid">
            {recentReviews.map((review) => {
              const linkedProduct = review.product_id ? productById.get(review.product_id) : null
              const targetPath = linkedProduct ? `/product/${linkedProduct.slug || linkedProduct.id}#product-reviews` : null

              return (
                <article className="home-review-card" key={review.id}>
                  <div className="home-review-stars" aria-label={`${review.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <LuStar
                        key={star}
                        className={star <= Number(review.rating || 0) ? "filled" : ""}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <p>&ldquo;{review.review_text}&rdquo;</p>
                  {String(review.review_image_url || "").trim() && (
                    <img
                      src={String(review.review_image_url).trim()}
                      alt={`Photo shared by ${review.reviewer_first_name}`}
                      width="480"
                      height="480"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  <footer>
                    <div>
                      <strong>{review.reviewer_first_name}</strong>
                      <span>{review.place}</span>
                    </div>
                    {targetPath && (
                      <Link to={targetPath} className="home-review-product-link">
                        {linkedProduct.name}
                      </Link>
                    )}
                  </footer>
                </article>
              )
            })}
          </div>
        </Section>
      )}

      {galleryPreview.length > 0 && (
        <Section
          sectionClass="home-section gallery-preview-section"
          tag="📸 Recent Creations"
          title="Fresh from the Workshop"
          description="A peek at handmade keepsakes and custom minis heading out to new homes.">
          <div className="gallery-preview-grid">
            {galleryPreview.map((item, index) => (
              <Link key={item.id} to="/gallery" className="gallery-preview-card" aria-label={`View finished figurine photo ${index + 1} in gallery`}>
                <img
                  src={item.url}
                  alt={`Handcrafted custom resin figurine finished in Kollam workshop #${index + 1}`}
                  width="500"
                  height="525"
                  loading="lazy"
                  decoding="async"
                />
              </Link>
            ))}
          </div>
          <Link className="view-all-link" to="/gallery">
            Explore Full Gallery <LuArrowRight aria-hidden="true" />
          </Link>
        </Section>
      )}

      <Section
        sectionClass="home-section explore-categories-section"
        tag="Explore"
        title="Shop by Category"
        description="Find custom photo gifts, 3D-printed chess sets, keychains, and collectibles.">
        <nav className="home-category-links" aria-label="Product categories">
          {STORE_CATEGORIES.map((category) => (
            <Link key={category.slug} to={`/shop/${category.slug}`} className="home-category-pill">
              {category.label}
            </Link>
          ))}
        </nav>
        <nav className="home-guides-strip" aria-label="Helpful guides">
          {GUIDES.slice(0, 3).map((guide) => (
            <Link key={guide.slug} to={`/guides/${guide.slug}`} className="home-guide-link">
              {guide.title}
            </Link>
          ))}
        </nav>
      </Section>

      <section className="home-section maker-section" aria-labelledby="maker-heading">
        <article className="maker-card">
          <div className="maker-icon" aria-hidden="true">
            <LuHeart />
          </div>
          <div className="maker-copy">
            <small className="tag bold-700">Meet the Maker</small>
            <h2 id="maker-heading" className="bold-800">Handcrafted on a dining table in Kollam</h2>
            <p>
              No giant factory here — just one maker, two humming resin printers (Mars and Saturn), and a whole lot of love poured into printing, curing, painting, and checking every tiny figurine by hand.
            </p>
            <div className="maker-actions">
              <Link to="/about" className="view-all-link compact">
                Read Our Story <LuArrowRight aria-hidden="true" />
              </Link>
              <Link to={customProductPath} className="maker-secondary-link">
                Start a Custom Mini
              </Link>
            </div>
          </div>
        </article>
      </section>

      {authPromptOpen && (
        <Suspense fallback={null}>
          <AuthModal isOpen={authPromptOpen} onClose={() => setAuthPromptOpen(false)}>
            <AuthForm
              initialMode="login"
              onAuthSuccess={() => {
                setAuthPromptOpen(false)
                refreshWishlist()
              }}
            />
          </AuthModal>
        </Suspense>
      )}
    </main>
  )
}

export default Home
