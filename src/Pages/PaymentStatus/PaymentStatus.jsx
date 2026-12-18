import { useCallback, useEffect, useRef, useState } from "react"
import { NavLink, useSearchParams } from "react-router-dom"
import { LuCircleAlert, LuCircleCheck, LuLoaderCircle, LuRefreshCw } from "react-icons/lu"
import { notifyCartUpdated } from "../../utils/cart"
import { isTimeoutError, withRequestTimeout } from "../../utils/request"
import { useStoreSettings } from "../../utils/storeSettings"
import { supabase } from "../../utils/supabase"
import { trackPurchase } from "../../utils/analytics"
import "./payment-status.css"

const MAX_AUTO_POLLS = 3
const AUTO_POLL_DELAY_MS = 4000

const statusCopy = {
  PAID: {
    title: "Payment received",
    message: "Your Puchi Puchi order is confirmed. We will start preparing it soon.",
    tone: "success",
  },
  ACTIVE: {
    title: "Payment is still pending",
    message: "Cashfree has not confirmed this payment yet. We will check automatically or you can refresh below.",
    tone: "pending",
  },
  EXPIRED: {
    title: "Payment expired",
    message: "This payment session expired before completion.",
    tone: "error",
  },
}

function PaymentStatus() {
  const [searchParams] = useSearchParams()
  const { storePaused } = useStoreSettings()
  const [loading, setLoading] = useState(true)
  const [result, setResult] = useState(null)
  const [errorMessage, setErrorMessage] = useState("")
  const [requiresAuth, setRequiresAuth] = useState(false)
  const pollCountRef = useRef(0)
  const pollTimerRef = useRef(null)
  const orderId = searchParams.get("order_id")

  const verifyPayment = useCallback(async ({ isAutoPoll = false } = {}) => {
    if (!orderId) {
      setErrorMessage("We could not find a Cashfree order id in this return link.")
      setLoading(false)
      return
    }

    if (!isAutoPoll) {
      pollCountRef.current = 0
    }

    setLoading(true)
    setErrorMessage("")
    setRequiresAuth(false)

    try {
      const { data, error } = await withRequestTimeout(supabase.functions.invoke("verify-cashfree-order", {
        body: { orderId },
      }))

      if (error) throw error

      setResult(data)

      if (data?.order_status === "PAID") {
        trackPurchase({
          transactionId: data.order_id || orderId,
          supabaseOrderId: data.supabase_order_id,
          amountRupees: data.order_amount,
        })
        notifyCartUpdated()
        return
      }

      if (data?.order_status === "ACTIVE" && pollCountRef.current < MAX_AUTO_POLLS) {
        pollCountRef.current += 1
        pollTimerRef.current = window.setTimeout(() => {
          verifyPayment({ isAutoPoll: true })
        }, AUTO_POLL_DELAY_MS)
      }
    } catch (error) {
      console.error("Payment verification error:", error)
      const status = error?.context?.status
      if (status === 401) {
        setRequiresAuth(true)
        setErrorMessage("Please log in to your Puchi Puchi account to view and verify this payment status.")
      } else {
        setErrorMessage(
          isTimeoutError(error)
            ? "Payment verification is taking too long. Please refresh in a moment."
            : error.message || "We could not verify this payment."
        )
      }
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    verifyPayment()

    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current)
      }
    }
  }, [verifyPayment])

  const copy = result
    ? statusCopy[result.order_status] || {
      title: "Payment status received",
      message: `Cashfree returned status: ${result.order_status || "unknown"}.`,
      tone: "pending",
    }
    : null

  const formattedOrderNumber = result?.order_number
    ? `#${String(result.order_number).padStart(4, "0")}`
    : null

  return (
    <main className="payment-status-page">
      <section className="payment-status-card">
        {loading && (
          <>
            <LuLoaderCircle className="payment-status-icon spin" />
            <h1>Checking payment</h1>
            <p>We are confirming your payment with Cashfree.</p>
          </>
        )}

        {!loading && errorMessage && (
          <>
            <LuCircleAlert className="payment-status-icon error" />
            <h1>Could not verify payment</h1>
            <p>{errorMessage}</p>
          </>
        )}

        {!loading && copy && (
          <>
            {copy.tone === "success" ? (
              <LuCircleCheck className="payment-status-icon success" />
            ) : (
              <LuCircleAlert className={`payment-status-icon ${copy.tone}`} />
            )}
            <h1>{copy.title}</h1>
            <p>{copy.message}</p>
            {(formattedOrderNumber || result?.order_amount) && (
              <div className="payment-status-meta">
                {formattedOrderNumber && <span>Order {formattedOrderNumber}</span>}
                {result?.order_amount && <span>Amount: ₹{Number(result.order_amount).toLocaleString("en-IN")}</span>}
              </div>
            )}
          </>
        )}

        <div className="payment-status-actions">
          {!loading && result?.order_status === "PAID" ? (
            <>
              <NavLink to="/profile">View My Orders</NavLink>
              <NavLink to={storePaused ? "/" : "/shop"}>
                {storePaused ? "Back to Home" : "Continue Shopping"}
              </NavLink>
            </>
          ) : (
            <>
              {requiresAuth && (
                <NavLink to="/profile">Log In to Account</NavLink>
              )}
              {!loading && orderId && (
                <button type="button" onClick={() => verifyPayment()}>
                  <LuRefreshCw /> Check Again
                </button>
              )}
              <NavLink to={storePaused ? "/" : "/shop"}>
                {storePaused ? "Back to Home" : "Continue Shopping"}
              </NavLink>
              <NavLink to={storePaused ? "/profile" : "/cart"}>
                {storePaused ? "My Profile" : "Back to Cart"}
              </NavLink>
            </>
          )}
        </div>
      </section>
    </main>
  )
}

export default PaymentStatus
