import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.99.3"

const ALLOWED_ORIGINS = new Set([
  "https://puchipuchi.in",
  "https://www.puchipuchi.in",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
])

const getCorsHeaders = (origin?: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://puchipuchi.in",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
})

const jsonResponse = (body: Record<string, unknown>, status = 200, origin?: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
    },
  })

serve(async (request) => {
  const origin = request.headers.get("origin")

  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(origin) })
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, origin)
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  const cashfreeAppId = Deno.env.get("CASHFREE_APP_ID")
  const cashfreeSecretKey = Deno.env.get("CASHFREE_SECRET_KEY")
  const cashfreeApiVersion = Deno.env.get("CASHFREE_API_VERSION") || "2025-01-01"
  const cashfreeBaseUrl = Deno.env.get("CASHFREE_BASE_URL") || "https://api.cashfree.com/pg"

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey || !cashfreeAppId || !cashfreeSecretKey) {
    return jsonResponse({ error: "Payment verification secrets are missing." }, 500, origin)
  }

  const authorization = request.headers.get("Authorization")
  if (!authorization) {
    return jsonResponse({ error: "Please log in to verify this payment." }, 401, origin)
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authorization },
    },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()

  if (userError || !userData.user) {
    return jsonResponse({ error: "Please log in to verify this payment." }, 401, origin)
  }

  const body = await request.json().catch(() => ({}))
  const cashfreeOrderId = typeof body.orderId === "string" ? body.orderId : ""

  if (!cashfreeOrderId) {
    return jsonResponse({ error: "Cashfree order id is missing." }, 400, origin)
  }

  const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey)
  let orderResult = await serviceClient
    .from("orders")
    .select("id, user_id, status, total_amount, cashfree_order_id, order_number, inventory_deducted_at")
    .eq("cashfree_order_id", cashfreeOrderId)
    .maybeSingle()

  if (orderResult.error) {
    console.error("Paid order lookup error:", orderResult.error)
    return jsonResponse({ error: "We could not look up the matching local order." }, 500, origin)
  }

  const preloadedOrder = orderResult.data
  if (preloadedOrder && preloadedOrder.user_id !== userData.user.id) {
    const { data: callerProfile } = await serviceClient
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle()

    if (callerProfile?.role !== "admin") {
      return jsonResponse({ error: "You do not have permission to verify this order." }, 403, origin)
    }
  }

  const cashfreeResponse = await fetch(`${cashfreeBaseUrl}/orders/${cashfreeOrderId}`, {
    headers: {
      "x-api-version": cashfreeApiVersion,
      "x-client-id": cashfreeAppId,
      "x-client-secret": cashfreeSecretKey,
    },
  })
  const cashfreeData = await cashfreeResponse.json().catch(() => ({}))

  if (!cashfreeResponse.ok) {
    return jsonResponse(
      {
        error: cashfreeData.message || cashfreeData.error || "Cashfree verification failed.",
      },
      cashfreeResponse.status,
      origin,
    )
  }

  const supabaseOrderId = cashfreeData.order_tags?.supabase_order_id
  const orderStatus = String(cashfreeData.order_status || "").toUpperCase()
  const syncWarnings: string[] = []
  let localOrderNumber: number | null = null
  let localStatus: string | null = null

  if (!orderResult.data && supabaseOrderId) {
    orderResult = await serviceClient
      .from("orders")
      .select("id, user_id, status, total_amount, cashfree_order_id, order_number, inventory_deducted_at")
      .eq("id", supabaseOrderId)
      .maybeSingle()
  }

  if (orderResult.error) {
    console.error("Paid order lookup error:", orderResult.error)
    return jsonResponse({ error: "We could not look up the matching local order." }, 500, origin)
  }

  const localOrder = orderResult.data

  if (localOrder && localOrder.user_id !== userData.user.id) {
    const { data: callerProfile } = await serviceClient
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle()

    if (callerProfile?.role !== "admin") {
      return jsonResponse({ error: "You do not have permission to verify this order." }, 403, origin)
    }
  }

  if (localOrder && localOrder.cashfree_order_id && localOrder.cashfree_order_id !== cashfreeOrderId) {
    return jsonResponse({ error: "Cashfree order does not match this checkout." }, 400, origin)
  }

  if (localOrder) {
    localOrderNumber = localOrder.order_number ?? null
    localStatus = localOrder.status ?? null
  }

  if (orderStatus === "PAID") {
    if (!localOrder) {
      console.error("Paid order verification missed local order:", { cashfreeOrderId, supabaseOrderId })

      return jsonResponse({
        error: "Payment was received, but we could not find the matching local order. Please contact Puchi Puchi support.",
      }, 500, origin)
    }

    const cashfreeAmount = Number(cashfreeData.order_amount)
    const expectedAmount = Number(localOrder.total_amount || 0) / 100

    if (!Number.isFinite(cashfreeAmount) || Math.round(cashfreeAmount * 100) !== Math.round(expectedAmount * 100)) {
      console.error("Verify order amount mismatch:", { cashfreeOrderId, cashfreeAmount, expectedAmount })
      return jsonResponse({
        error: "Payment amount did not match the order total. Please contact Puchi Puchi support.",
      }, 400, origin)
    }

    const orderUpdate: Record<string, unknown> = {
      cashfree_order_id: cashfreeOrderId,
      cashfree_payment_status: orderStatus,
    }

    if (localOrder.status === "pending") {
      orderUpdate.status = "paid"
      orderUpdate.paid_at = new Date().toISOString()
    }

    const { error: updateError } = await serviceClient
      .from("orders")
      .update(orderUpdate)
      .eq("id", localOrder.id)

    if (updateError) {
      console.error("Paid order update error:", updateError)

      return jsonResponse({
        error: "Payment was received, but we could not confirm the local order. Please contact Puchi Puchi support.",
      }, 500, origin)
    }

    if (localOrder.status === "pending") {
      localStatus = "paid"
    }

    if (localOrder.status !== "cancelled" && localOrder.status !== "canceled") {
      const { data: assignedNumber, error: orderNumberError } = await serviceClient.rpc("assign_order_number", {
        target_order_id: localOrder.id,
      })

      if (orderNumberError) {
        console.error("Order number assignment error:", orderNumberError)
        syncWarnings.push("order_number")
      } else if (typeof assignedNumber === "number") {
        localOrderNumber = assignedNumber
      }

      if (!localOrder.inventory_deducted_at) {
        const { error: stockError } = await serviceClient.rpc("deduct_order_stock", {
          target_order_id: localOrder.id,
        })

        if (stockError) {
          console.error("Order stock deduction error:", stockError)
          syncWarnings.push("stock")
        }
      }
    }
  } else if (localOrder && orderStatus && localOrder.status === "pending") {
    await serviceClient
      .from("orders")
      .update({ cashfree_payment_status: orderStatus })
      .eq("id", localOrder.id)
  }

  return jsonResponse({
    order_id: cashfreeData.order_id,
    order_status: orderStatus,
    order_amount: cashfreeData.order_amount,
    supabase_order_id: localOrder?.id || supabaseOrderId || null,
    order_number: localOrderNumber,
    local_status: localStatus,
    sync_warnings: syncWarnings,
  }, 200, origin)
})
