import { LuArrowRight, LuCalendarHeart, LuUser } from "react-icons/lu";
import { Link } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import { useStoreSettings } from "../../utils/storeSettings";
import "./paused.css";

function Paused() {
  const { storeReopenDate } = useStoreSettings();
  const hasSpecificDate = Boolean(storeReopenDate && storeReopenDate.toLowerCase() !== "soon");

  return (
    <main className="paused-page">
      <div className="paused-bg-mark" aria-hidden="true">
        <span>プチ</span>
        <span>プチ</span>
      </div>

      <article className="paused-card">
        <img className="paused-logo" src={LOGO} alt="Puchi Puchi" />

        <div className="paused-date-badge">
          <LuCalendarHeart aria-hidden="true" />
          <span>
            {hasSpecificDate
              ? `We’ll be back and taking orders on ${storeReopenDate}!`
              : "We’ll be back and taking orders soon!"}
          </span>
        </div>

        <h1 className="bold-800">Our tiny workshop is bursting with love! 🧸✨</h1>

        <p className="paused-body">
          Thank you so much for flooding Puchi Puchi with orders! Because everything is handmade
          with care, we’ve hit full capacity and are pausing new orders to give every single piece
          the attention it deserves.
        </p>

        <div className="paused-cta-box">
          <p>
            Already ordered? Don’t worry—you can still check your order status anytime in{" "}
            <Link to="/profile" className="paused-inline-link">My Profile</Link>. 💖
          </p>

          <Link to="/profile" className="paused-profile-btn">
            <LuUser aria-hidden="true" />
            <span>Check Order Status in My Profile</span>
            <LuArrowRight aria-hidden="true" />
          </Link>
        </div>

        <footer className="paused-card-footer">
          <small>
            Questions about an existing order?{" "}
            <a href="https://wa.me/917907969115" target="_blank" rel="noopener noreferrer">
              Message us on WhatsApp
            </a>
          </small>
        </footer>
      </article>
    </main>
  );
}

export default Paused;
