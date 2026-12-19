import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ProductCard from '../../Components/ProductCard/ProductCard'
import { fetchActiveProducts } from '../../utils/catalogCache'
import { getLowestVariantPrice, isProductAvailable, parseListField } from '../../utils/products'
import { isTimeoutError } from '../../utils/request'
import { stripRichText } from '../../utils/richText'
import { useStoreSettings } from '../../utils/storeSettings'
import { buildGaItem, trackSearch, trackViewItemList } from '../../utils/analytics'
import './shop.css'

const PAGE_SIZE = 12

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
  const [searchParams, setSearchParams] = useSearchParams()
  const searchTerm = searchParams.get('search')?.trim() || ''
  const selectedCategory = normalizeCategory(searchParams.get('category')) || 'all'
  const sortOrder = searchParams.get('sort') || 'newest'
  const filterParam = searchParams.get('filter') || ''
  const newArrivalsOnly = filterParam === 'new-arrivals'
  const inStockOnly = searchParams.get('inStock') === '1'
  const [products, setProducts] = useState([])
  const storeSettings = useStoreSettings()
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const trackedListKeyRef = useRef('')
  const trackedSearchRef = useRef('')

  useEffect(() => {
    let isCurrent = true

    const loadProducts = async () => {
      setLoading(true)
      setErrorMessage('')

      try {
        const data = await fetchActiveProducts()
        if (!isCurrent) return
        setProducts(data || [])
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
  }, [selectedCategory, searchTerm, sortOrder, inStockOnly, newArrivalsOnly])

  const updateFilterParam = (key, value) => {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all' || value === 'newest') {
      next.delete(key)
    } else {
      next.set(key, value)
    }
    setSearchParams(next, { replace: true })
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
      const matchesCategory = selectedCategory === 'all' || (
        getProductCategories(product).some((category) => normalizeCategory(category) === selectedCategory)
      )

      if (!matchesCategory) return false
      if (newArrivalsOnly && !product.is_new_arrival) return false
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
  }, [products, selectedCategory, searchTerm, inStockOnly, newArrivalsOnly, sortOrder, storeSettings])

  const visibleProducts = filteredProducts.slice(0, visibleCount)
  const hasMoreProducts = visibleProducts.length < filteredProducts.length

  useEffect(() => {
    if (loading || errorMessage) return

    if (searchTerm && trackedSearchRef.current !== searchTerm) {
      trackedSearchRef.current = searchTerm
      trackSearch({ searchTerm })
    }

    const listKey = `${selectedCategory}:${sortOrder}:${inStockOnly ? '1' : '0'}:${searchTerm}`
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
  }, [loading, errorMessage, filteredProducts, selectedCategory, sortOrder, inStockOnly, searchTerm])

  return (
    <main className="shop-page">
      <section className="shop-hero">
        <h1 className="bold-800 center">Our Collection</h1>
        <p className="center">
          Browse our adorable chibi figurines and find your perfect companion.
        </p>
      </section>

      <section className="shop-collection" aria-label="Product collection">
        {(searchTerm || newArrivalsOnly) && (
          <div className="shop-search-summary">
            <p>
              {searchTerm
                ? <>Search results for <strong>{searchTerm}</strong>{newArrivalsOnly ? ' in New Arrivals' : ''}</>
                : <>Showing <strong>New Arrivals</strong></>}
            </p>
            <button
              type="button"
              onClick={() => {
                if (searchTerm) {
                  updateFilterParam('search', '')
                  window.dispatchEvent(new Event('puchi-clear-search'))
                } else {
                  updateFilterParam('filter', '')
                }
              }}
            >
              Clear
            </button>
          </div>
        )}

        {categories.length > 1 && (
          <div className="shop-filter-row" aria-label="Filter products by category">
            {categories.map((category) => (
              <button
                key={category.key}
                type="button"
                className={`shop-filter-pill ${selectedCategory === category.key ? 'active' : ''}`}
                onClick={() => updateFilterParam('category', category.key)}
              >
                {category.label}
              </button>
            ))}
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
            {[1, 2, 3].map((item) => (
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
          <p className="shop-status">{errorMessage}</p>
        )}

        {!loading && !errorMessage && filteredProducts.length === 0 && (
          <p className="shop-status">
            {searchTerm
              ? `No figurines match "${searchTerm}" yet.`
              : 'No figurines found in this collection yet.'}
          </p>
        )}

        {!loading && !errorMessage && visibleProducts.length > 0 && (
          <>
            <div className="shop-product-grid">
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={{
                    ...product,
                    categories: getProductCategories(product).map(formatCategory),
                    category: formatCategory(getProductCategories(product)[0] || product.category),
                  }}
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
    </main>
  )
}

export default Shop
