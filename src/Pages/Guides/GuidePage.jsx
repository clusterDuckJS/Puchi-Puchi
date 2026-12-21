import { Link, useParams } from "react-router-dom";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { buildArticleSchema, buildBreadcrumbSchema } from "../../utils/seo";
import { getCategoryBySlug, getGuideBySlug, GUIDES } from "../../utils/seoData";
import "./guides.css";

function GuidePage() {
  const { guideSlug } = useParams();
  const guide = getGuideBySlug(guideSlug);

  if (!guide) {
    return (
      <main className="guide-article-page">
        <SeoHead
          title="Guide Not Found | Puchi Puchi"
          description="We could not find that guide."
          canonicalPath="/guides"
          noindex
        />
        <article className="guide-article-card">
          <h1>Guide not found</h1>
          <p>This guide may have moved or the link might be outdated.</p>
          <Link to="/guides" className="guide-back-link">
            <LuArrowLeft aria-hidden="true" /> Back to Guides
          </Link>
        </article>
      </main>
    );
  }

  const canonicalPath = `/guides/${guide.slug}`;
  const relatedCategory = getCategoryBySlug(guide.relatedCategory);
  const moreGuides = GUIDES.filter((item) => item.slug !== guide.slug).slice(0, 3);
  const jsonLd = [
    buildArticleSchema({
      title: guide.title,
      description: guide.description,
      url: canonicalPath,
      datePublished: guide.datePublished,
      dateModified: guide.datePublished,
    }),
    buildBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Guides", url: "/guides" },
      { name: guide.title, url: canonicalPath },
    ]),
  ];

  return (
    <main className="guide-article-page">
      <SeoHead
        title={guide.metaTitle}
        description={guide.description}
        canonicalPath={canonicalPath}
        ogType="article"
        jsonLd={jsonLd}
      />

      <article className="guide-article-card">
        <nav className="guide-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/guides">Guides</Link>
          <span aria-hidden="true">/</span>
          <span>{guide.title}</span>
        </nav>

        <header className="guide-article-header">
          <small className="guide-meta">{guide.readTime}</small>
          <h1 className="bold-800">{guide.title}</h1>
          <p className="guide-lead">{guide.description}</p>
        </header>

        {guide.sections.map((section) => (
          <section className="guide-section" key={section.heading}>
            <h2 className="bold-800">{section.heading}</h2>
            {section.paragraphs?.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {section.list && (
              <ul>
                {section.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {relatedCategory && (
          <div className="guide-cta-box">
            <div>
              <h2 className="bold-800">{relatedCategory.label}</h2>
              <p>{relatedCategory.intro}</p>
            </div>
            <Link to={`/shop/${relatedCategory.slug}`} className="guide-cta-btn">
              {guide.ctaLabel} <LuArrowRight aria-hidden="true" />
            </Link>
          </div>
        )}

        <footer className="guide-more">
          <h2 className="bold-800">More Guides</h2>
          <div className="guide-more-links">
            {moreGuides.map((item) => (
              <Link key={item.slug} to={`/guides/${item.slug}`}>
                {item.title}
              </Link>
            ))}
          </div>
        </footer>
      </article>
    </main>
  );
}

export default GuidePage;
