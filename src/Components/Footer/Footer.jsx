import { FaInstagram } from "react-icons/fa";
import { FaReddit, FaWhatsapp } from "react-icons/fa6";
import { Link } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import { STORE_CATEGORIES } from "../../utils/seoData";
import "./footer.css";

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-content">
        <div className="footer-brand">
          <img className="footer-logo" src={LOGO} alt="Puchi Puchi" width="58" height="58" />
          <p>Tiny figurines, big feelings. Handcrafted custom chibi and resin figurines made with love in Kollam, Kerala.</p>

          <div className="footer-socials" aria-label="Social links">
            <a
              href="https://www.instagram.com/puchi.puchi.0_0/"
              aria-label="Instagram"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaInstagram aria-hidden="true" />
            </a>
            <a
              href="https://www.reddit.com/user/Landlord04001/"
              aria-label="Reddit"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaReddit aria-hidden="true" />
            </a>
            <a
              href="https://wa.me/917907969115"
              aria-label="Whatsapp"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaWhatsapp aria-hidden="true" />
            </a>
          </div>
        </div>

        <nav className="footer-nav" aria-label="Shop">
          <p className="footer-nav-heading">Shop</p>
          <Link to="/shop">All Figurines</Link>
          {STORE_CATEGORIES.slice(0, 4).map((category) => (
            <Link key={category.slug} to={`/shop/${category.slug}`}>
              {category.label}
            </Link>
          ))}
          <Link to="/gallery">Gallery</Link>
        </nav>

        <nav className="footer-nav" aria-label="Resources">
          <p className="footer-nav-heading">Learn</p>
          <Link to="/about">About Us</Link>
          <Link to="/guides">Gift &amp; Care Guides</Link>
          <Link to="/faq">FAQ</Link>
          <a href="mailto:puchipuchi073@gmail.com">Contact</a>
        </nav>

        <nav className="footer-nav" aria-label="Policies">
          <p className="footer-nav-heading">Policies</p>
          <Link to="/shipping-policy">Shipping Policy</Link>
          <Link to="/return-policy">Returns &amp; Refunds</Link>
          <Link to="/privacy-policy">Privacy Policy</Link>
          <Link to="/terms">Terms of Service</Link>
        </nav>
      </div>

      <div className="footer-bottom">
        <small>&copy; {new Date().getFullYear()} Puchi Puchi. All rights reserved.</small>
        <small>Made with <span aria-hidden="true">&hearts;</span> in Kollam, India</small>
      </div>
    </footer>
  );
}

export default Footer;
