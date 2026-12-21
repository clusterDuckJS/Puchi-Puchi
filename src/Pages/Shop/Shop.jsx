import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { LuSearch, LuX } from 'react-icons/lu'
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ProductCard from '../../Components/ProductCard/ProductCard'
import SeoHead from '../../Components/SeoHead/SeoHead'
import { buildBreadcrumbSchema, buildItemListSchema } from '../../utils/seo'
import { getCategoryBySlug, matchesCategorySlug, STORE_CATEGORIES } from '../../utils/seoData'
import { fetchActiveProducts, fetchReviewSummaries } from '../../utils/catalogCache'
import { getLowestVariantPrice, isCustomProduct, isProductAvailable, parseListField } from '../../utils/products'
import { isTimeoutError } from '../../utils/request'
import { stripRichText } from '../../utils/richText'
import { useStoreSettings } from '../../utils/storeSettings'
import { useWishlistIds } from '../../utils/useWishlistIds'
import { buildGaItem, trackSearch, trackViewItemList } from '../../utils/analytics'
import './shop.css'

const AuthForm = lazy(() => import('../../Components/Auth/AuthForm'))
const AuthModal = lazy(() => import('../../Components/Auth/AuthModal'))

const PAGE_SIZE = 12

const COLLECTION_FILTERS = [
  { key: 'new-arrivals', label: 'New Arrivals' },
  { key: 'best-sellers', label: 'Best Sellers' },
  { key: 'custom', label: 'Made on Order' },
]

const normalizeCategory = (category) => category?.trim().toLowerCase() || ''

const getProductCategories = (product) => parseListField(product.categories || product.category)

const formatCategory = (category) => {
  const normalized = normalizeCategory(category)

  if (!normalized) return ''

  return normalized
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function Shop() {
  const navigate = useNavigate()
  const { categorySlug } = useParams()
  const activeCategoryPage = categorySlug ? getCategoryBySlug(categorySlug) : null
  const isUnknownCategorySlug = Boolean(categorySlug && !activeCategoryPage)
  const [searchParams, setSearchParams] = useSearchParams()
  const searchTerm = searchParams.get('search')?.trim() || ''
  const selectedCategory = normalizeCategory(searchParams.get('category')) || 'all'
  const sortOrder = searchParams.get('sort') || 'newest'
  const filterParam = searchParams.get('filter') || ''
  const activeCollectionFilter = COLLECTION_FILTERS.some((item) => item.key === filterParam) ? filterParam : ''
  const inStockOnly = searchParams.get('inStock') === '1'
  const [searchDraft, setSearchDraft] = useState(searchTerm)
  const [products, setProducts] = useState([])
  const [reviewSummaries, setReviewSummaries] = useState({})
  const storeSettings = useStoreSettings()
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const trackedListKeyRef = useRef('')
  const trackedSearchRef = useRef('')
  const searchDebounceRef = useRef(null)
  const {
    wishlistIds,
    toggleProduct,
    authPromptOpen,
    setAuthPromptOpen,
    refreshWishlist,
  } = useWishlistIds()

  useEffect(() => {
    setSearchDraft(searchTerm)
  }, [searchTerm])

  useEffect(() => () => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current)
    }
  }, [])

  useEffect(() => {
    let isCurrent = true

    const loadProducts = async () => {
      setLoading(true)
      setErrorMessage('')

      try {
        const [data, summaries] = await Promise.all([
          fetchActiveProducts(),
          fetchReviewSummaries().catch(() => ({})),
        ])
        if (!isCurrent) return
        setProducts(data || [])
        setReviewSummaries(summaries || {})
      } catch (error) {
        if (isCurrent) {
          console.error('Shop products error:', error)
          setErrorMessage(
            isTimeoutError(error)
              ? 'The collection is taking too long to load. Please refresh in a moment.'
              : 'We could not load the collection right now.'
          )
          setProducts([])
        }
      } finally {
        if (isCurrent) {
          setLoading(false)
        }
      }
    }

    loadProducts()

    return () => {
      isCurrent = false
    }
  }, [])

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [selectedCategory, searchTerm, sortOrder, inStockOnly, activeCollectionFilter])

  const updateFilterParam = (key, value) => {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all' || value === 'newest') {
      next.delete(key)
    } else {
      next.set(key, value)
    }
    setSearchParams(next, { replace: true })
  }

  const clearAllFilters = () => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    setSearchDraft('')
    setSearchParams(new URLSearchParams(), { replace: true })
    window.dispatchEvent(new Event('puchi-clear-search'))
  }

  const handleSearchInputChange = (event) => {
    const nextValue = event.target.value
    setSearchDraft(nextValue)

    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current)
    }

    searchDebounceRef.current = window.setTimeout(() => {
      updateFilterParam('search', nextValue.trim())
      searchDebounceRef.current = null
    }, 250)
  }

  const handleSearchSubmit = (event) => {
    event.preventDefault()
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    updateFilterParam('search', searchDraft.trim())
  }

  const categories = useMemo(() => {
    const categoryMap = new Map()

    products.forEach((product) => {
      getProductCategories(product).forEach((category) => {
        const key = normalizeCategory(category)

        if (key && !categoryMap.has(key)) {
          categoryMap.set(key, formatCategory(category))
        }
      })
    })

    return [
      { key: 'all', label: 'All' },
      ...Array.from(categoryMap, ([key, label]) => ({ key, label })),
    ]
  }, [products])

  const filteredProducts = useMemo(() => {
    const normalizedSearchTerm = searchTerm.toLowerCase()

    const filtered = products.filter((product) => {
      if (activeCategoryPage && !matchesCategorySlug(product, activeCategoryPage.slug)) {
        return false
      }

      const matchesCategory = activeCategoryPage || selectedCategory === 'all' || (
        getProductCategories(product).some((category) => normalizeCategory(category) === selectedCategory)
      )

      if (!matchesCategory) return false
      if (activeCollectionFilter === 'new-arrivals' && !product.is_new_arrival) return false
      if (activeCollectionFilter === 'best-sellers' && !product.is_best_seller) return false
      if (activeCollectionFilter === 'custom' && !isCustomProduct(product)) return false
      if (inStockOnly && !isProductAvailable(product, storeSettings)) return false
      if (!normalizedSearchTerm) return true

      const searchableText = [
        product.name,
        stripRichText(product.description),
        ...getProductCategories(product),
        ...(product.product_variants || []).map((variant) => variant.name),
      ].filter(Boolean).join(' ').toLowerCase()

      return searchableText.includes(normalizedSearchTerm)
    })

    if (sortOrder === 'price-asc') {
      return [...filtered].sort((a, b) => (
        getLowestVariantPrice(a.product_variants) - getLowestVariantPrice(b.product_variants)
      ))
    }

    if (sortOrder === 'price-desc') {
      return [...filtered].sort((a, b) => (
        getLowestVariantPrice(b.product_variants) - getLowestVariantPrice(a.product_variants)
      ))
    }

    return filtered
  }, [products, activeCategoryPage, selectedCategory, searchTerm, inStockOnly, activeCollectionFilter, sortOrder, storeSettings])

  const visibleProducts = filteredProducts.slice(0, visibleCount)
  const hasMoreProducts = visibleProducts.length < filteredProducts.length

  const activeChips = useMemo(() => {
    const chips = []
    if (searchTerm) {
      chips.push({
        key: 'search',
        label: `Search: "${searchTerm}"`,
        onRemove: () => {
          setSearchDraft('')
          updateFilterParam('search', '')
          window.dispatchEvent(new Event('puchi-clear-search'))
        },
      })
    }
    if (selectedCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Category: ${formatCategory(selectedCategory)}`,
        onRemove: () => updateFilterParam('category', 'all'),
      })
    }
    if (activeCollectionFilter) {
      const collectionLabel = COLLECTION_FILTERS.find((item) => item.key === activeCollectionFilter)?.label || activeCollectionFilter
      chips.push({
        key: 'filter',
        label: collectionLabel,
        onRemove: () => updateFilterParam('filter', ''),
      })
    }
    if (inStockOnly) {
      chips.push({
        key: 'inStock',
        label: 'In stock only',
        onRemove: () => updateFilterParam('inStock', ''),
      })
    }
    return chips
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, selectedCategory, activeCollectionFilter, inStockOnly, searchParams])

  useEffect(() => {
    if (loading || errorMessage) return

    if (searchTerm && trackedSearchRef.current !== searchTerm) {
      trackedSearchRef.current = searchTerm
      trackSearch({ searchTerm })
    }

    const listKey = `${selectedCategory}:${activeCollectionFilter}:${sortOrder}:${inStockOnly ? '1' : '0'}:${searchTerm}`
    if (filteredProducts.length > 0 && trackedListKeyRef.current !== listKey) {
      trackedListKeyRef.current = listKey
      trackViewItemList({
        listName: selectedCategory === 'all' ? 'Shop - All' : `Shop - ${formatCategory(selectedCategory)}`,
        items: filteredProducts.slice(0, PAGE_SIZE).map((product, index) => buildGaItem({
          product,
          pricePaise: getLowestVariantPrice(product.product_variants),
          quantity: 1,
          index,
        })),
      })
    }
  }, [loading, errorMessage, filteredProducts, selectedCategory, activeCollectionFilter, sortOrder, inStockOnly, searchTerm])

  const canonicalPath = activeCategoryPage ? `/shop/${activeCategoryPage.slug}` : '/shop'
  const pageTitle = activeCategoryPage
    ? activeCategoryPage.title
    : 'Shop Handmade Chibi & Custom Resin Figurines | Puchi Puchi'
  const pageDescription = activeCategoryPage
    ? activeCategoryPage.description
    : 'Browse handcrafted chibi figurines, custom couple minis from photos, 3D-printed chess sets, keychains, and collectibles made in Kollam, Kerala. Free delivery ₹1,000+.'
  const pageHeading = activeCategoryPage
    ? activeCategoryPage.h1
    : 'Handmade Chibi & Custom Resin Figurines'
  const pageIntro = activeCategoryPage
    ? activeCategoryPage.intro
    : 'Browse our adorable chibi figurines, custom photo gifts, and 3D-printed resin collectibles.'
  const hasNoindexParams = Boolean(searchTerm || sortOrder !== 'newest' || inStockOnly)

  const shopJsonLd = useMemo(() => {
    if (isUnknownCategorySlug) return null
    const list = [
      buildItemListSchema({
        name: activeCategoryPage ? activeCategoryPage.h1 : 'All Figurines',
        url: canonicalPath,
        products: filteredProducts,
      }),
      buildBreadcrumbSchema([
        { name: 'Home', url: '/' },
        { name: 'Shop', url: '/shop' },
        ...(activeCategoryPage ? [{ name: activeCategoryPage.label, url: canonicalPath }] : []),
      ]),
    ]
    return list
  }, [activeCategoryPage, canonicalPath, filteredProducts, isUnknownCategorySlug])

  if (isUnknownCategorySlug) {
    return (
      <main className="shop-page">
        <SeoHead
          title="Category Not Found | Puchi Puchi"
          description="We could not find that figurine category."
          canonicalPath="/shop"
          noindex
        />
        <section className="shop-hero">
          <h1 className="bold-800 center">Category not found</h1>
          <p className="center">Explore all our handcrafted figurines or pick a category below.</p>
          <div className="shop-filter-row">
            <Link to="/shop" className="shop-filter-pill active">All Figurines</Link>
            {STORE_CATEGORIES.map((category) => (
              <Link key={category.slug} to={`/shop/${category.slug}`} className="shop-filter-pill">
                {category.label}
              </Link>
            ))}
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="shop-page">
      <SeoHead
        title={pageTitle}
        description={pageDescription}
        canonicalPath={canonicalPath}
        robots={hasNoindexParams ? 'noindex,follow' : null}
        jsonLd={shopJsonLd}
      />
      <section className="shop-hero">
        {activeCategoryPage && (
          <nav className="shop-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/shop">Shop</Link>
            <span aria-hidden="true">/</span>
            <span>{activeCategoryPage.label}</span>
          </nav>
        )}
        <h1 className="bold-800 center">{pageHeading}</h1>
        <p className="center">{pageIntro}</p>

        <search className="shop-search-wrap" aria-label="Search collection">
          <form className="shop-search-form" onSubmit={handleSearchSubmit}>
            <LuSearch className="shop-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={searchDraft}
              onChange={handleSearchInputChange}
              placeholder="Search figurines, characters, or categories..."
              aria-label="Search figurines"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            {searchDraft && (
              <button
                type="button"
                className="shop-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  if (searchDebounceRef.current) {
                    window.clearTimeout(searchDebounceRef.current)
                    searchDebounceRef.current = null
                  }
                  setSearchDraft('')
                  updateFilterParam('search', '')
                  window.dispatchEvent(new Event('puchi-clear-search'))
                }}
              >
                <LuX aria-hidden="true" />
              </button>
            )}
          </form>
        </search>
      </section>

      <section className="shop-collection" aria-label="Product collection">
        <div className="shop-filter-scroll-wrap">
          <nav className="shop-filter-row" aria-label="Browse product categories">
            <NavLink
              to="/shop"
              end
              className={`shop-filter-pill ${!activeCategoryPage && selectedCategory === 'all' ? 'active' : ''}`}
            >
              All
            </NavLink>
            {STORE_CATEGORIES.map((category) => (
              <NavLink
                key={category.slug}
                to={`/shop/${category.slug}`}
                className={`shop-filter-pill ${activeCategoryPage?.slug === category.slug ? 'active' : ''}`}
              >
                {category.label}
              </NavLink>
            ))}

            <span className="shop-filter-divider" aria-hidden="true" />

            {COLLECTION_FILTERS.map((collection) => {
              const isActive = activeCollectionFilter === collection.key
              return (
                <button
                  key={collection.key}
                  type="button"
                  aria-pressed={isActive}
                  className={`shop-filter-pill is-collection ${isActive ? 'active' : ''}`}
                  onClick={() => updateFilterParam('filter', isActive ? '' : collection.key)}
                >
                  {collection.label}
                </button>
              )
            })}
          </nav>
          {categories.length > 2 && !activeCategoryPage && (
            <div className="shop-filter-row shop-subfilter-row" role="group" aria-label="Filter products by tag">
              {categories.filter((c) => c.key !== 'all').map((category) => (
                <button
                  key={category.key}
                  type="button"
                  aria-pressed={selectedCategory === category.key}
                  className={`shop-filter-pill is-tag ${selectedCategory === category.key ? 'active' : ''}`}
                  onClick={() => updateFilterParam('category', category.key)}
                >
                  {category.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {activeChips.length > 0 && (
          <div className="shop-active-filters" aria-label="Active filters">
            <div className="shop-active-chips">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className="shop-active-chip"
                  onClick={chip.onRemove}
                  aria-label={`Remove filter ${chip.label}`}
                >
                  <span>{chip.label}</span>
                  <LuX aria-hidden="true" />
                </button>
              ))}
            </div>
            <button type="button" className="shop-clear-all-btn" onClick={clearAllFilters}>
              Clear all
            </button>
          </div>
        )}

        {!loading && !errorMessage && products.length > 0 && (
          <div className="shop-toolbar">
            <span className="shop-result-count">
              {`Showing ${visibleProducts.length} of ${filteredProducts.length} ${filteredProducts.length === 1 ? 'figurine' : 'figurines'}`}
            </span>

            <div className="shop-toolbar-controls">
              <button
                type="button"
                className={`shop-stock-toggle ${inStockOnly ? 'active' : ''}`}
                onClick={() => updateFilterParam('inStock', inStockOnly ? '' : '1')}
                aria-pressed={inStockOnly}
              >
                In stock only
              </button>

              <label className="shop-sort-label">
                <span>Sort</span>
                <select
                  value={sortOrder}
                  onChange={(event) => updateFilterParam('sort', event.target.value)}
                  aria-label="Sort products"
                >
                  <option value="newest">Newest</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {loading && (
          <div className="shop-status-grid" aria-label="Loading products">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div className="shop-skeleton-card" key={item}>
                <span />
                <small />
                <strong />
                <em />
              </div>
            ))}
          </div>
        )}

        {!loading && errorMessage && (
          <p className="shop-status" role="alert">{errorMessage}</p>
        )}

        {!loading && !errorMessage && filteredProducts.length === 0 && (
          <div className="shop-status">
            <p>
              {searchTerm
                ? `No figurines match "${searchTerm}" with the current filters.`
                : 'No figurines match these filters yet.'}
            </p>
            {activeChips.length > 0 && (
              <button type="button" className="secondary sm shop-empty-reset" onClick={clearAllFilters}>
                Clear all filters
              </button>
            )}
          </div>
        )}

        {!loading && !errorMessage && visibleProducts.length > 0 && (
          <>
            <div className="shop-product-grid">
              {visibleProducts.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={{
                    ...product,
                    categories: getProductCategories(product).map(formatCategory),
                    category: formatCategory(getProductCategories(product)[0] || product.category),
                  }}
                  eager={index < 3}
                  ratingSummary={reviewSummaries[product.id] || null}
                  customAvailability={storeSettings}
                  isWishlisted={wishlistIds.has(product.id)}
                  onToggleWishlist={toggleProduct}
                  onClick={(selectedProduct) => navigate(`/product/${selectedProduct.slug || selectedProduct.id}`)}
                />
              ))}
            </div>

            {hasMoreProducts && (
              <div className="shop-load-more">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  {`Show More Figurines (${filteredProducts.length - visibleProducts.length} more)`}
                </button>
              </div>
            )}
          </>
        )}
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

export default Shop
