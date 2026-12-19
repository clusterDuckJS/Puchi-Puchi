import { FaInstagram } from "react-icons/fa";
import { FaReddit, FaWhatsapp } from "react-icons/fa6";
import { Link } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import "./footer.css";

function Footer({ storePaused = false }) {
  return (
    <footer className="site-footer">
      <div className="footer-content">
        <div className="footer-brand">
          <img className="footer-logo" src={LOGO} alt="Puchi Puchi" />
          <p>Tiny figurines, big feelings. Handcrafted mini figurines made with love and care, just for you.</p>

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

        {!storePaused && (
          <nav className="footer-nav" aria-label="Shop">
            <h6>Shop</h6>
            <Link to="/shop">All Figurines</Link>
            <Link to="/shop?filter=new-arrivals">New Arrivals</Link>
            <Link to="/shop?filter=best-sellers">Best Sellers</Link>
            <Link to="/gallery">Gallery</Link>
          </nav>
        )}

        <nav className="footer-nav" aria-label="Help">
          <h6>Help</h6>
          {!storePaused && (
            <>
              <Link to="/about">About Us</Link>
              <Link to="/faq#shipping">Shipping Info</Link>
              <Link to="/faq#returns">Returns &amp; Armor</Link>
            </>
          )}
          <a href="mailto:puchipuchi073@gmail.com">Contact</a>
        </nav>
      </div>

      <div className="footer-bottom">
        <small>&copy; {new Date().getFullYear()} Puchi Puchi. All rights reserved.</small>
        <small>Made with <span aria-hidden="true">&hearts;</span> in India</small>
      </div>
    </footer>
  );
}

export default Footer;
