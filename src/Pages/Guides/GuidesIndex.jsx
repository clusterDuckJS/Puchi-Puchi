import { Link } from "react-router-dom";
import { LuArrowRight, LuBookOpen } from "react-icons/lu";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { buildBreadcrumbSchema } from "../../utils/seo";
import { GUIDES, STORE_CATEGORIES } from "../../utils/seoData";
import "./guides.css";

function GuidesIndex() {
  const breadcrumbs = buildBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: "Guides", url: "/guides" },
  ]);

  return (
    <main className="guides-page">
      <SeoHead
        title="Gift Guides & Figurine Care | Puchi Puchi"
        description="Explore handmade gift guides for India, behind-the-scenes 3D resin crafting stories, material comparisons, and care tips for custom figurines."
        canonicalPath="/guides"
        jsonLd={breadcrumbs}
      />

      <section className="guides-hero">
        <small className="tag guides-eyebrow">
          <LuBookOpen aria-hidden="true" /> Gift &amp; Craft Guides
        </small>
        <h1 className="bold-800 center">Figurine Guides &amp; Gift Ideas</h1>
        <p className="center">
          Helpful tips on choosing custom couple gifts, comparing resin vs clay, caring for hand-painted minis, and how every Puchi Puchi figurine is made.
        </p>
      </section>

      <section className="guides-grid-section" aria-label="All guides">
        <div className="guides-grid">
          {GUIDES.map((guide) => (
            <article className="guide-card" key={guide.slug}>
              <small className="guide-meta">{guide.readTime}</small>
              <h2 className="bold-800">
                <Link to={`/guides/${guide.slug}`}>{guide.title}</Link>
              </h2>
              <p>{guide.description}</p>
              <Link to={`/guides/${guide.slug}`} className="guide-read-link">
                Read guide <LuArrowRight aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="guides-categories-section" aria-label="Browse by category">
        <h2 className="bold-800 center">Browse Figurines by Category</h2>
        <div className="guides-category-links">
          {STORE_CATEGORIES.map((category) => (
            <Link key={category.slug} to={`/shop/${category.slug}`} className="guide-category-pill">
              {category.label}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export default GuidesIndex;
