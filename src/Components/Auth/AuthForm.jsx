import { useId, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { useNavigate } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import { supabase } from "../../utils/supabase";
import "./auth.css";

function AuthForm({ initialMode = "login", onAuthSuccess, redirectTo = null }) {
  const navigate = useNavigate();
  const idPrefix = useId();
  const [mode, setMode] = useState(initialMode === "signup" ? "signup" : "login");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const isLogin = mode === "login";
  const isSignup = mode === "signup";
  const isForgot = mode === "forgot";

  const switchAuthMode = (nextMode) => {
    setAuthError("");
    setAuthSuccess("");
    setMode(nextMode);
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    setAuthError("");
    setAuthSuccess("");
    setIsSubmitting(true);

    try {
      if (isForgot) {
        const trimmedEmail = email.trim();
        if (!trimmedEmail) {
          setAuthError("Please enter your account email.");
          return;
        }

        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: `${window.location.origin}/profile?tab=settings&recovery=1`,
        });

        if (error) {
          setAuthError(error.message);
        } else {
          setAuthSuccess("If an account exists for that email, we sent a password reset link.");
        }
        return;
      }

      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          setAuthError(error.message);
        } else {
          onAuthSuccess?.();
          if (redirectTo) {
            navigate(redirectTo);
          }
        }
        return;
      }

      if (!firstName.trim() || !lastName.trim()) {
        setAuthError("Please enter your first and last name.");
        return;
      }

      const phoneDigits = phone.replace(/\D/g, "");
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setAuthError("Please enter a valid phone number (10-15 digits).");
        return;
      }

      if (password.length < 8) {
        setAuthError("Password must be at least 8 characters long.");
        return;
      }

      if (password !== confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
            phone: phone.trim(),
          },
        },
      });

      if (error) {
        setAuthError(error.message);
      } else if (data.session) {
        onAuthSuccess?.();
        if (redirectTo) {
          navigate(redirectTo);
        }
      } else {
        setAuthSuccess("Account created. Please check your email to confirm your signup.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError("");
    setAuthSuccess("");
    setIsGoogleSubmitting(true);

    const oauthRedirect = redirectTo
      ? `${window.location.origin}${redirectTo.startsWith("/") ? redirectTo : `/${redirectTo}`}`
      : window.location.href;

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: oauthRedirect,
        },
      });

      if (error) {
        setAuthError(error.message);
        setIsGoogleSubmitting(false);
      }
    } catch (error) {
      setAuthError(error?.message || "Could not open Google sign-in. Please try again.");
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <div className="auth-form-container">
      <div className="svg-wrapper mb-05">
        <img src={LOGO} alt="Puchi Puchi Logo" />
      </div>
      <h4 className="center bold-700 mb-1">
        {isForgot ? "Reset Password" : isLogin ? "Welcome Back!" : "Join Puchi Puchi"}
      </h4>

      {!isForgot && (
        <div className="flex align-center w-100 switch-btn-container br-15 mb-2">
          <button type="button" className={`flex-1 sm ${isLogin ? "active" : ""}`} onClick={() => switchAuthMode("login")}>Log In</button>
          <button type="button" className={`flex-1 sm ${isSignup ? "active" : ""}`} onClick={() => switchAuthMode("signup")}>Sign Up</button>
        </div>
      )}

      <form className="w-100 auth-fields" onSubmit={handleAuth}>
        {isSignup && (
          <>
            <div className="auth-field-row">
              <fieldset className="w-100">
                <label htmlFor={`${idPrefix}-firstName`}>First Name</label>
                <input
                  id={`${idPrefix}-firstName`}
                  name="firstName"
                  className="w-100 mt-05"
                  type="text"
                  placeholder="First name"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </fieldset>

              <fieldset className="w-100">
                <label htmlFor={`${idPrefix}-lastName`}>Last Name</label>
                <input
                  id={`${idPrefix}-lastName`}
                  name="lastName"
                  className="w-100 mt-05"
                  type="text"
                  placeholder="Last name"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </fieldset>
            </div>

            <fieldset className="w-100">
              <label htmlFor={`${idPrefix}-phone`}>Phone</label>
              <input
                id={`${idPrefix}-phone`}
                name="phone"
                className="w-100 mt-05"
                type="tel"
                inputMode="tel"
                placeholder="98765 43210"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </fieldset>
          </>
        )}

        <fieldset className="w-100">
          <label htmlFor={`${idPrefix}-email`}>Email</label>
          <input
            id={`${idPrefix}-email`}
            name="email"
            className="w-100 mt-05"
            type="email"
            placeholder="hello@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </fieldset>

        {!isForgot && (
          <fieldset className="w-100">
            <label htmlFor={`${idPrefix}-password`}>Password</label>
            <input
              id={`${idPrefix}-password`}
              name="password"
              className="w-100 mt-05"
              type="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              placeholder={isSignup ? "At least 8 characters" : "Password"}
              minLength={isSignup ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </fieldset>
        )}

        {isSignup && (
          <fieldset className="w-100">
            <label htmlFor={`${idPrefix}-confirmPassword`}>Confirm Password</label>
            <input
              id={`${idPrefix}-confirmPassword`}
              name="confirmPassword"
              className="w-100 mt-05"
              type="password"
              autoComplete="new-password"
              placeholder="Confirm password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </fieldset>
        )}

        {isLogin && (
          <button
            type="button"
            className="auth-forgot-link"
            onClick={() => switchAuthMode("forgot")}
          >
            Forgot password?
          </button>
        )}

        {isForgot && (
          <button
            type="button"
            className="auth-forgot-link"
            onClick={() => switchAuthMode("login")}
          >
            Back to Log In
          </button>
        )}

        {authError && <p className="auth-error text-error">{authError}</p>}
        {authSuccess && <p className="auth-error text-success">{authSuccess}</p>}

        <button className="primary w-100 mt-1" type="submit" disabled={isSubmitting || isGoogleSubmitting}>
          {isSubmitting
            ? "Please wait..."
            : isForgot
              ? "Send Reset Link"
              : isLogin
                ? "Log In"
                : "Create Account"}
        </button>
      </form>

      {!isForgot && (
        <>
          <div className="auth-divider w-100">
            <span>or</span>
          </div>

          <button
            className="auth-google-btn w-100"
            type="button"
            onClick={handleGoogleLogin}
            disabled={isSubmitting || isGoogleSubmitting}
          >
            <FcGoogle />
            <span>{isGoogleSubmitting ? "Opening Google..." : "Continue with Google"}</span>
          </button>
        </>
      )}
    </div>
  );
}

export default AuthForm;
