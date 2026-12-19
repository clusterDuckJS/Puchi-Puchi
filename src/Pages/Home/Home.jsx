import { useEffect, useState } from 'react'
import './home.css'
import Hero from '../../Components/Hero/Hero'
import Section from '../../Components/Section/Section'
import { LuArrowRight, LuBox, LuCamera, LuCheck, LuWandSparkles } from 'react-icons/lu'
import ProductCard from '../../Components/ProductCard/ProductCard'
import { fetchActiveProducts } from '../../utils/catalogCache.js'
import {
  formatWorkingDaysLabel,
  useStoreSettings,
} from '../../utils/storeSettings.js'
import { Link, useNavigate } from 'react-router-dom'

function Home() {
  const navigate = useNavigate()
  const [newArrivals, setNewArrivals] = useState([])
  const [bestSellers, setBestSellers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const { customDispatchWorkingDays: dispatchDays } = useStoreSettings()

  useEffect(() => {
    let isCurrent = true

    const fetchProducts = async () => {
      setLoading(true)
      setLoadError("")
      const products = await fetchActiveProducts()

      if (!isCurrent) return

      setNewArrivals(products.filter((product) => product.is_new_arrival).slice(0, 3))
      setBestSellers(products.filter((product) => product.is_best_seller).slice(0, 3))
    }

    fetchProducts().catch((error) => {
      if (isCurrent) {
        console.error("Error fetching:", error)
        setLoadError("We could not load our figurines right now. Please try again in a moment.")
      }
    }).finally(() => {
      if (isCurrent) {
        setLoading(false)
      }
    })

    return () => {
      isCurrent = false
    }
  }, [])

  return (
    <main className='container home'>
      <Hero />

      <div className="damage-guarantee-banner" aria-label="Transit damage replacement guarantee">
        <div className="damage-guarantee-track">
          {Array.from({ length: 4 }).map((_, index) => (
            <span key={index}>
              We pack with love, but accidents happen. Enjoy our 100% replacement guarantee for transit damage. (
              <Link to="/faq#returns">T&Cs apply</Link>)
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
              <LuCamera />
              <span>1</span>
            </div>
            <h5 className='bold-700 center'>Upload Your Photo</h5>
            <p className='center'>Easily upload your photo and place your order in just a few clicks.</p>
          </div>

          <div className="card step-card">
            <div className="step-icon">
              <LuWandSparkles />
              <span>2</span>
            </div>
            <h5 className='bold-700 center'>Preview & Approve</h5>
            <p className='center'>We create your custom design and send a preview on WhatsApp. Request changes until you love it.</p>
          </div>

          <div className="card step-card">
            <div className="step-icon">
              <LuBox />
              <span>3</span>
            </div>
            <h5 className='bold-700 center'>We Craft & Ship</h5>
            <p className='center'>Once approved, we handcraft your figurine and dispatch it within {formatWorkingDaysLabel(dispatchDays)}.</p>
          </div>
        </div>

        <div className="promise-strip">
          <span><LuCheck /> Free revisions included</span>
          <span><LuCheck /> Preview before production</span>
          <span><LuCheck /> Handmade with care</span>
        </div>
      </Section>

      <Section
        sectionClass="home-section product-section"
        tag="🌸 Just Dropped"
        title="New Arrivals"
        description="Fresh off the crafting table, meet our newest cuties!">
        {loading && (
          <p className="home-grid-status" role="status">Loading new arrivals...</p>
        )}
        {!loading && loadError && (
          <p className="home-grid-status text-error" role="alert">{loadError}</p>
        )}
        {!loading && !loadError && newArrivals.length === 0 && (
          <p className="home-grid-status">New arrivals are coming soon. Visit our shop to explore everything!</p>
        )}
        {!loading && !loadError && newArrivals.length > 0 && (
          <div className="card-container product-grid">
            {newArrivals.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                onClick={(p) => navigate(`/product/${p.slug || p.id}`)}
              />
            ))}
          </div>
        )}
      </Section>

      <Section
        sectionClass="home-section product-section best-seller-section"
        tag="⭐ Best Sellers"
        title="Our Cutest Figurines"
        description="Discover our most loved chibi characters, ready to find a new home!">
        {loading && (
          <p className="home-grid-status" role="status">Loading best sellers...</p>
        )}
        {!loading && loadError && (
          <p className="home-grid-status text-error" role="alert">{loadError}</p>
        )}
        {!loading && !loadError && bestSellers.length === 0 && (
          <p className="home-grid-status">Browse the full collection to discover customer favorites.</p>
        )}
        {!loading && !loadError && bestSellers.length > 0 && (
          <div className="card-container product-grid">
            {bestSellers.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                onClick={(p) => navigate(`/product/${p.slug || p.id}`)}
              />
            ))}
          </div>
        )}

        <button className="view-all-btn" type="button" onClick={() => navigate("/shop")}>
          View All Products <LuArrowRight />
        </button>
      </Section>
    </main>
  )
}

export default Home
