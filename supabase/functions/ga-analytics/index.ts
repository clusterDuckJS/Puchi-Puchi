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

const buildJsonResponse = (body: Record<string, unknown>, status = 200, origin?: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
    },
  })

const RANGE_DAYS: Record<string, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
}

const base64UrlEncode = (input: Uint8Array | string) => {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input
  let binary = ""
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

const pemToArrayBuffer = (pem: string) => {
  const cleaned = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "")
  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

const getGoogleAccessToken = async (clientEmail: string, privateKeyPem: string) => {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claims = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: "https://oauth2.googleapis.com/token",
      exp: nowSeconds + 3600,
      iat: nowSeconds,
    }),
  )
  const unsignedToken = `${header}.${claims}`

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  )

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsignedToken),
  )

  const assertion = `${unsignedToken}.${base64UrlEncode(new Uint8Array(signature))}`
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  })

  const tokenData = await tokenResponse.json().catch(() => ({}))
  if (!tokenResponse.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || "Google OAuth token exchange failed.")
  }

  return String(tokenData.access_token)
}

interface GaRow {
  dimensionValues?: Array<{ value?: string }>
  metricValues?: Array<{ value?: string }>
}

interface GaReportResponse {
  rows?: GaRow[]
  error?: { message?: string }
}

const runGaReport = async (
  propertyId: string,
  accessToken: string,
  body: Record<string, unknown>,
  realtime = false,
): Promise<GaReportResponse> => {
  const endpoint = realtime ? "runRealtimeReport" : "runReport"
  const response = await fetch(
    `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:${endpoint}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  )

  const data = (await response.json().catch(() => ({}))) as GaReportResponse
  if (!response.ok) {
    throw new Error(data.error?.message || `GA4 Data API ${endpoint} error (${response.status})`)
  }
  return data
}

const toNumber = (value?: string) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const formatGaDate = (yyyymmdd: string) => {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
}

const parseServiceAccountCredentials = () => {
  const rawJson = Deno.env.get("GA4_SERVICE_ACCOUNT_JSON")
  const envEmail = Deno.env.get("GA4_CLIENT_EMAIL")
  const envKey = Deno.env.get("GA4_PRIVATE_KEY")

  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson)
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: String(parsed.client_email),
          privateKey: String(parsed.private_key),
        }
      }
    } catch {
      throw new Error("GA4_SERVICE_ACCOUNT_JSON is not valid JSON.")
    }
  }

  if (envEmail && envKey) {
    return {
      clientEmail: envEmail.trim(),
      privateKey: envKey,
    }
  }

  return null
}

serve(async (request) => {
  const origin = request.headers.get("origin")
  const jsonResponse = (body: Record<string, unknown>, status = 200) =>
    buildJsonResponse(body, status, origin)

  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(origin) })
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405)
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse({ error: "Supabase environment variables are missing." }, 500)
  }

  const authorization = request.headers.get("Authorization")
  if (!authorization) {
    return jsonResponse({ error: "Missing authorization header." }, 401)
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
  })
  const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey)

  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) {
    return jsonResponse({ error: "Unauthorized" }, 401)
  }

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle()

  if (profileError || profile?.role !== "admin") {
    return jsonResponse({ error: "Admin access required." }, 403)
  }

  const propertyId = (Deno.env.get("GA4_PROPERTY_ID") || "").trim().replace(/^properties\//, "")
  let credentials: { clientEmail: string; privateKey: string } | null = null

  try {
    credentials = parseServiceAccountCredentials()
  } catch (credError) {
    return jsonResponse({
      configured: false,
      error: credError instanceof Error ? credError.message : "Invalid GA4 credentials.",
    }, 200)
  }

  if (!propertyId || !credentials) {
    return jsonResponse({
      configured: false,
      missing: [
        ...(!propertyId ? ["GA4_PROPERTY_ID"] : []),
        ...(!credentials ? ["GA4_SERVICE_ACCOUNT_JSON"] : []),
      ],
    }, 200)
  }

  const body = await request.json().catch(() => ({}))
  const rangeKey = typeof body.range === "string" && RANGE_DAYS[body.range] ? body.range : "30d"
  const days = RANGE_DAYS[rangeKey]

  const currentRange = { startDate: `${days - 1}daysAgo`, endDate: "today" }
  const previousRange = { startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo` }

  try {
    const accessToken = await getGoogleAccessToken(credentials.clientEmail, credentials.privateKey)

    const [
      summaryReport,
      dailyReport,
      funnelReport,
      pagesReport,
      channelsReport,
      devicesReport,
      citiesReport,
      itemsReport,
      realtimeUsersReport,
      realtimePagesReport,
    ] = await Promise.all([
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange, previousRange],
        metrics: [
          { name: "activeUsers" },
          { name: "newUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
          { name: "engagementRate" },
          { name: "averageSessionDuration" },
          { name: "bounceRate" },
          { name: "ecommercePurchases" },
          { name: "purchaseRevenue" },
        ],
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "date" }],
        metrics: [
          { name: "activeUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
          { name: "ecommercePurchases" },
        ],
        orderBys: [{ dimension: { dimensionName: "date" } }],
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
        dimensionFilter: {
          filter: {
            fieldName: "eventName",
            inListFilter: {
              values: [
                "page_view",
                "view_item_list",
                "search",
                "view_item",
                "add_to_wishlist",
                "add_to_cart",
                "view_cart",
                "remove_from_cart",
                "begin_checkout",
                "purchase",
              ],
            },
          },
        },
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
        metrics: [
          { name: "screenPageViews" },
          { name: "activeUsers" },
          { name: "averageSessionDuration" },
        ],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 10,
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "sessionDefaultChannelGroup" }, { name: "sessionSourceMedium" }],
        metrics: [
          { name: "sessions" },
          { name: "activeUsers" },
          { name: "engagementRate" },
          { name: "ecommercePurchases" },
        ],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 10,
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "deviceCategory" }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "city" }, { name: "country" }],
        metrics: [{ name: "activeUsers" }, { name: "sessions" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 8,
      }),
      runGaReport(propertyId, accessToken, {
        dateRanges: [currentRange],
        dimensions: [{ name: "itemName" }],
        metrics: [
          { name: "itemsViewed" },
          { name: "itemsAddedToCart" },
          { name: "itemsPurchased" },
          { name: "itemRevenue" },
        ],
        orderBys: [{ metric: { metricName: "itemsViewed" }, desc: true }],
        limit: 10,
      }).catch(() => ({ rows: [] }) as GaReportResponse),
      runGaReport(
        propertyId,
        accessToken,
        {
          metrics: [{ name: "activeUsers" }],
        },
        true,
      ).catch(() => ({ rows: [] }) as GaReportResponse),
      runGaReport(
        propertyId,
        accessToken,
        {
          dimensions: [{ name: "unifiedScreenName" }],
          metrics: [{ name: "activeUsers" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 5,
        },
        true,
      ).catch(() => ({ rows: [] }) as GaReportResponse),
    ])

    const parseSummaryRow = (row?: GaRow) => {
      const m = row?.metricValues || []
      return {
        activeUsers: toNumber(m[0]?.value),
        newUsers: toNumber(m[1]?.value),
        sessions: toNumber(m[2]?.value),
        pageViews: toNumber(m[3]?.value),
        engagementRate: toNumber(m[4]?.value),
        avgSessionDuration: toNumber(m[5]?.value),
        bounceRate: toNumber(m[6]?.value),
        purchases: toNumber(m[7]?.value),
        purchaseRevenue: toNumber(m[8]?.value),
      }
    }

    const summaryRows = summaryReport.rows || []
    const currentRow = summaryRows.find((row) => row.dimensionValues?.[0]?.value === "date_range_0")
    const previousRow = summaryRows.find((row) => row.dimensionValues?.[0]?.value === "date_range_1")
    const hasDateRangeDimension = summaryRows.some((row) => Boolean(row.dimensionValues?.[0]?.value))
    const current = parseSummaryRow(hasDateRangeDimension ? currentRow : summaryRows[0])
    const previous = parseSummaryRow(hasDateRangeDimension ? previousRow : summaryRows[1])

    const dailySeries = (dailyReport.rows || []).map((row) => ({
      date: formatGaDate(row.dimensionValues?.[0]?.value || ""),
      activeUsers: toNumber(row.metricValues?.[0]?.value),
      sessions: toNumber(row.metricValues?.[1]?.value),
      pageViews: toNumber(row.metricValues?.[2]?.value),
      purchases: toNumber(row.metricValues?.[3]?.value),
    }))

    const eventsMap: Record<string, { count: number; users: number }> = {}
    for (const row of funnelReport.rows || []) {
      const name = row.dimensionValues?.[0]?.value || ""
      if (!name) continue
      eventsMap[name] = {
        count: toNumber(row.metricValues?.[0]?.value),
        users: toNumber(row.metricValues?.[1]?.value),
      }
    }

    const topPages = (pagesReport.rows || []).map((row) => ({
      path: row.dimensionValues?.[0]?.value || "/",
      title: row.dimensionValues?.[1]?.value || "(not set)",
      views: toNumber(row.metricValues?.[0]?.value),
      users: toNumber(row.metricValues?.[1]?.value),
      avgDuration: toNumber(row.metricValues?.[2]?.value),
    }))

    const channels = (channelsReport.rows || []).map((row) => ({
      channel: row.dimensionValues?.[0]?.value || "Direct",
      sourceMedium: row.dimensionValues?.[1]?.value || "(direct) / (none)",
      sessions: toNumber(row.metricValues?.[0]?.value),
      users: toNumber(row.metricValues?.[1]?.value),
      engagementRate: toNumber(row.metricValues?.[2]?.value),
      purchases: toNumber(row.metricValues?.[3]?.value),
    }))

    const devices = (devicesReport.rows || []).map((row) => ({
      category: row.dimensionValues?.[0]?.value || "unknown",
      sessions: toNumber(row.metricValues?.[0]?.value),
      users: toNumber(row.metricValues?.[1]?.value),
    }))

    const cities = (citiesReport.rows || []).map((row) => ({
      city: row.dimensionValues?.[0]?.value || "(not set)",
      country: row.dimensionValues?.[1]?.value || "",
      users: toNumber(row.metricValues?.[0]?.value),
      sessions: toNumber(row.metricValues?.[1]?.value),
    }))

    const topItems = (itemsReport.rows || []).map((row) => ({
      name: row.dimensionValues?.[0]?.value || "Unknown",
      viewed: toNumber(row.metricValues?.[0]?.value),
      addedToCart: toNumber(row.metricValues?.[1]?.value),
      purchased: toNumber(row.metricValues?.[2]?.value),
      revenue: toNumber(row.metricValues?.[3]?.value),
    }))

    const realtimeActiveUsers = toNumber(realtimeUsersReport.rows?.[0]?.metricValues?.[0]?.value)
    const realtimePages = (realtimePagesReport.rows || []).map((row) => ({
      screen: row.dimensionValues?.[0]?.value || "/",
      users: toNumber(row.metricValues?.[0]?.value),
    }))

    return jsonResponse({
      configured: true,
      propertyId,
      range: rangeKey,
      fetchedAt: new Date().toISOString(),
      summary: current,
      previousSummary: previous,
      dailySeries,
      events: eventsMap,
      topPages,
      channels,
      devices,
      cities,
      topItems,
      realtime: {
        activeUsers: realtimeActiveUsers,
        pages: realtimePages,
      },
    })
  } catch (gaError) {
    console.error("GA4 Data API error:", gaError)
    return jsonResponse({
      configured: true,
      propertyId,
      error: gaError instanceof Error ? gaError.message : "Failed to fetch Google Analytics data.",
    }, 200)
  }
})
