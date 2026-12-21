import { Link, useParams } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { buildBreadcrumbSchema } from "../../utils/seo";
import { getPolicyBySlug } from "../../utils/seoData";
import "./policy.css";

function PolicyPage({ slugOverride }) {
  const { policySlug } = useParams();
  const slug = slugOverride || policySlug;
  const policy = getPolicyBySlug(slug);

  if (!policy) {
    return (
      <main className="policy-page">
        <SeoHead
          title="Policy Not Found | Puchi Puchi"
          description="This policy page could not be found."
          canonicalPath="/shipping-policy"
          noindex
        />
        <article className="policy-card">
          <h1>Page not found</h1>
          <p>We couldn&apos;t find that policy page.</p>
          <Link to="/" className="policy-back-link">
            <LuArrowLeft aria-hidden="true" /> Back to Home
          </Link>
        </article>
      </main>
    );
  }

  const canonicalPath = `/${policy.slug}`;
  const breadcrumbs = buildBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: policy.heading, url: canonicalPath },
  ]);

  return (
    <main className="policy-page">
      <SeoHead
        title={policy.title}
        description={policy.description}
        canonicalPath={canonicalPath}
        jsonLd={breadcrumbs}
      />

      <article className="policy-card">
        <nav className="policy-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span>{policy.heading}</span>
        </nav>

        <header className="policy-header">
          <h1 className="bold-800">{policy.heading}</h1>
          <p className="policy-updated">Last updated: {policy.updated}</p>
        </header>

        {policy.sections.map((section) => (
          <section className="policy-section" key={section.heading}>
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

        <footer className="policy-footer">
          <p>
            Need help with an order?{" "}
            <a href="https://wa.me/917907969115" target="_blank" rel="noopener noreferrer">
              Chat on WhatsApp
            </a>{" "}
            or email <a href="mailto:puchipuchi073@gmail.com">puchipuchi073@gmail.com</a>.
          </p>
          <div className="policy-links">
            <Link to="/shipping-policy">Shipping Policy</Link>
            <Link to="/return-policy">Return Policy</Link>
            <Link to="/privacy-policy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/faq">FAQ</Link>
          </div>
        </footer>
      </article>
    </main>
  );
}

export default PolicyPage;
