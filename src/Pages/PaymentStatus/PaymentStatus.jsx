import { useCallback, useEffect, useRef, useState } from "react"
import { NavLink, useSearchParams } from "react-router-dom"
import { LuCircleAlert, LuCircleCheck, LuLoaderCircle, LuRefreshCw } from "react-icons/lu"
import { notifyCartUpdated } from "../../utils/cart"
import { getFunctionErrorMessage } from "../../utils/cashfree"
import { isTimeoutError, withRequestTimeout } from "../../utils/request"
import { useStoreSettings } from "../../utils/storeSettings"
import { supabase } from "../../utils/supabase"
import { trackPurchase } from "../../utils/analytics"
import SeoHead from "../../Components/SeoHead/SeoHead"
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
  FAILED: {
    title: "Payment failed",
    message: "This payment did not go through. You can return to your cart to try again.",
    tone: "error",
  },
  TERMINATED: {
    title: "Payment terminated",
    message: "This payment session was terminated before completion.",
    tone: "error",
  },
  CANCELLED: {
    title: "Payment cancelled",
    message: "This payment was cancelled before completion.",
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
  const isMountedRef = useRef(true)
  const orderId = searchParams.get("order_id")

  const verifyPayment = useCallback(async ({ isAutoPoll = false } = {}) => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }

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
      if (!isMountedRef.current) return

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
          if (isMountedRef.current) {
            verifyPayment({ isAutoPoll: true })
          }
        }, AUTO_POLL_DELAY_MS)
      }
    } catch (error) {
      if (!isMountedRef.current) return
      console.error("Payment verification error:", error)
      const status = error?.context?.status
      if (status === 401) {
        setRequiresAuth(true)
        setErrorMessage("Please log in to your Puchi Puchi account to view and verify this payment status.")
      } else {
        const functionMessage = await getFunctionErrorMessage(error)
        if (!isMountedRef.current) return
        setErrorMessage(
          isTimeoutError(error)
            ? "Payment verification is taking too long. Please refresh in a moment."
            : functionMessage || "We could not verify this payment."
        )
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false)
      }
    }
  }, [orderId])

  useEffect(() => {
    isMountedRef.current = true
    verifyPayment()

    return () => {
      isMountedRef.current = false
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current)
        pollTimerRef.current = null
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
      <SeoHead
        title="Payment Status | Puchi Puchi"
        description="Check your order payment status."
        canonicalPath="/payment-status"
        noindex
      />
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
            {(formattedOrderNumber || (result?.order_amount !== undefined && result?.order_amount !== null && Number(result.order_amount) > 0)) && (
              <div className="payment-status-meta">
                {formattedOrderNumber && <span>Order {formattedOrderNumber}</span>}
                {result?.order_amount !== undefined && result?.order_amount !== null && Number(result.order_amount) > 0 && (
                  <span>Amount: ₹{Number(result.order_amount).toLocaleString("en-IN")}</span>
                )}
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
                <NavLink to={`/profile?redirect=${encodeURIComponent(`/payment-status?order_id=${orderId || ""}`)}`}>
                  Log In to Account
                </NavLink>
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
