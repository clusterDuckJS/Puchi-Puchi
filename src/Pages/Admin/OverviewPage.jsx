import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LuActivity,
  LuArrowRight,
  LuBoxes,
  LuCircleCheck,
  LuClock3,
  LuIndianRupee,
  LuMapPin,
  LuRefreshCw,
  LuRepeat,
  LuShoppingBag,
  LuShoppingCart,
  LuSparkles,
  LuStar,
  LuTriangleAlert,
} from "react-icons/lu";
import { Link } from "react-router-dom";
import {
  formatOrderNumber,
  formatOrderStatus,
  formatShortDate,
  isMissingOrderNumberError,
} from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { fetchStoreSettings, formatWorkingDaysLabel, getDefaultStoreSettings } from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import {
  PageHeader,
  ProgressRing,
  RevenueBarChart,
  TimeframeSelector,
  TrendPill,
} from "./AdminShared";
import { currency, getProfileName } from "./adminUtils";
import { getOrderSourceInfo, isMissingOrderSourceColumnsError } from "./orderUtils";
import {
  computeDashboardIntelligence,
  formatCompactCurrency,
  formatDuration,
  formatPercent,
  TIMEFRAME_OPTIONS,
} from "./analyticsMetrics";
import { fetchGaReport, getGaInstrumentationStatus } from "./gaClient";

function OverviewPage() {
  const [rangeKey, setRangeKey] = useState("30d");
  const [rawData, setRawData] = useState({
    orders: [],
    profiles: [],
    products: [],
    reviews: [],
  });
  const [gaReport, setGaReport] = useState(null);
  const [gaLoading, setGaLoading] = useState(true);
  const [storeSettings, setStoreSettings] = useState(getDefaultStoreSettings);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const gaStatus = useMemo(() => getGaInstrumentationStatus(), []);

  const fetchOverviewData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const createOrdersRequest = (includeOrderNumber, includeOrderSource = true) => withRequestTimeout(supabase
        .from("orders")
        .select(`
          id,
          user_id,
          ${includeOrderNumber ? "order_number," : ""}
          ${includeOrderSource ? "order_source, social_handle, order_notes," : ""}
          total_amount,
          status,
          paid_at,
          tracking_id,
          dispatched_at,
          delivery_address,
          shipping_method,
          shipping_amount,
          has_insurance,
          insurance_amount,
          crafting_speed,
          crafting_speed_fee,
          checkout_started_at,
          customer_name,
          customer_email,
          created_at,
          order_items (
            id,
            quantity,
            price,
            products (
              id,
              name,
              category,
              categories
            ),
            custom_uploads (
              id,
              image_url,
              base_text,
              base_fee,
              custom_text_type,
              product_box,
              selected_add_ons
            )
          )
        `)
        .order("created_at", { ascending: false }));

      const [
        ordersResult,
        productsResult,
        profilesResult,
        reviewsResult,
        settingsResult,
      ] = await Promise.all([
        createOrdersRequest(true, true),
        withRequestTimeout(supabase
          .from("products")
          .select(`
            id,
            name,
            is_custom,
            category,
            categories,
            is_active,
            product_variants (
              id,
              name,
              stock,
              is_active
            )
          `)),
        withRequestTimeout(supabase
          .from("profiles")
          .select("id, first_name, last_name, email, created_at")),
        withRequestTimeout(supabase
          .from("reviews")
          .select("id, rating, is_approved")),
        fetchStoreSettings({ forceRefresh: true }).catch(() => getDefaultStoreSettings()),
      ]);

      let safeOrdersResult = ordersResult;
      if (safeOrdersResult.error && isMissingOrderNumberError(safeOrdersResult.error)) {
        safeOrdersResult = await createOrdersRequest(false, true);
      }
      if (safeOrdersResult.error && isMissingOrderSourceColumnsError(safeOrdersResult.error)) {
        safeOrdersResult = await createOrdersRequest(
          !isMissingOrderNumberError(ordersResult.error),
          false,
        );
      }

      if (safeOrdersResult.error) throw safeOrdersResult.error;
      if (productsResult.error) throw productsResult.error;
      if (profilesResult.error) throw profilesResult.error;
      if (reviewsResult.error) throw reviewsResult.error;

      setRawData({
        orders: safeOrdersResult.data || [],
        products: productsResult.data || [],
        profiles: profilesResult.data || [],
        reviews: reviewsResult.data || [],
      });
      if (settingsResult) setStoreSettings(settingsResult);
      setLastSyncedAt(new Date());
    } catch (fetchError) {
      console.error("Admin overview error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Dashboard data is taking too long to load. Please refresh in a moment."
          : "We could not load overview data right now.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadGaSnapshot = useCallback(async (selectedRange) => {
    setGaLoading(true);
    const report = await fetchGaReport(selectedRange);
    setGaReport(report);
    setGaLoading(false);
  }, []);

  useEffect(() => {
    fetchOverviewData();
  }, [fetchOverviewData]);

  useEffect(() => {
    loadGaSnapshot(rangeKey);
  }, [loadGaSnapshot, rangeKey]);

  const intelligence = useMemo(() => (
    computeDashboardIntelligence({
      ...rawData,
      rangeKey,
      dispatchWorkingDays: storeSettings.customDispatchWorkingDays,
    })
  ), [rawData, rangeKey, storeSettings.customDispatchWorkingDays]);

  const profilesById = useMemo(() => (
    rawData.profiles.reduce((map, profile) => ({
      ...map,
      [profile.id]: profile,
    }), {})
  ), [rawData.profiles]);

  const timeframeLabel = TIMEFRAME_OPTIONS.find((item) => item.key === rangeKey)?.description || "Last 30 days";
  const maxCategoryRevenue = Math.max(1, ...intelligence.categoryBreakdown.map((item) => item.revenuePaise));
  const maxCityOrders = Math.max(1, ...intelligence.topCities.map((item) => item.orders));

  const kpiCards = [
    {
      label: "Gross Revenue",
      value: currency.format(intelligence.kpis.revenuePaise / 100),
      delta: intelligence.kpis.revenueDelta,
      detail: `${intelligence.kpis.paidOrdersCount} paid order${intelligence.kpis.paidOrdersCount === 1 ? "" : "s"}`,
      icon: LuIndianRupee,
      tone: "rose",
    },
    {
      label: "Average Order Value",
      value: currency.format(intelligence.kpis.aovPaise / 100),
      delta: intelligence.kpis.aovDelta,
      detail: `${intelligence.kpis.itemsPerOrder.toFixed(1)} items / order`,
      icon: LuShoppingBag,
      tone: "amber",
    },
    {
      label: "In-Studio Orders",
      value: String(intelligence.sla.activeInStudioCount),
      detail: `${intelligence.kpis.ordersToday} placed today`,
      icon: LuBoxes,
      tone: "plum",
    },
    {
      label: "Checkout Completion",
      value: formatPercent(intelligence.checkoutFunnel.completionRate, 0),
      detail: `${intelligence.checkoutFunnel.startedCheckout} active checkouts`,
      icon: LuShoppingCart,
      tone: "teal",
    },
    {
      label: "Repeat Buyers",
      value: formatPercent(intelligence.kpis.repeatCustomerRate, 0),
      delta: intelligence.kpis.usersDelta,
      detail: `${intelligence.kpis.newUsersCount} new users (${intelligence.kpis.totalUsersCount} total)`,
      icon: LuRepeat,
      tone: "indigo",
    },
    {
      label: "Catalog & Reviews",
      value: intelligence.kpis.avgRating > 0 ? `${intelligence.kpis.avgRating.toFixed(1)} ★` : "No ratings",
      detail: `${intelligence.kpis.activeProductsCount} active · ${intelligence.kpis.lowStockCount} low stock`,
      icon: LuStar,
      tone: "emerald",
    },
  ];

  const handleRefreshAll = () => {
    fetchOverviewData();
    loadGaSnapshot(rangeKey);
  };

  return (
    <>
      <PageHeader
        eyebrow={lastSyncedAt ? `Synced ${lastSyncedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Studio Intelligence"}
        title="Command Center"
        description={`Store performance, production SLA, and Google Analytics pulse for ${timeframeLabel.toLowerCase()}.`}
        action={
          <div className="admin-header-controls">
            <TimeframeSelector value={rangeKey} onChange={setRangeKey} />
            <button
              type="button"
              className="admin-refresh-btn"
              onClick={handleRefreshAll}
              disabled={loading}
              aria-label="Refresh dashboard data"
            >
              <LuRefreshCw className={loading ? "is-spinning" : ""} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {loading && <p className="admin-status-message">Loading studio intelligence...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}

      {!loading && !error && (
        <div className="admin-overview-stack">
          {/* KPI Bento Grid */}
          <section className="admin-kpi-grid" aria-label="Key performance metrics">
            {kpiCards.map((kpi) => {
              const Icon = kpi.icon;

              return (
                <article className={`admin-kpi-card tone-${kpi.tone}`} key={kpi.label}>
                  <div className="admin-kpi-top">
                    <span className="admin-kpi-icon">
                      <Icon aria-hidden="true" />
                    </span>
                    <TrendPill delta={kpi.delta} />
                  </div>
                  <strong className="admin-kpi-value">{kpi.value}</strong>
                  <span className="admin-kpi-label">{kpi.label}</span>
                  <small className="admin-kpi-detail">{kpi.detail}</small>
                </article>
              );
            })}
          </section>

          {/* Primary Bento Row: Revenue Chart + Google Analytics Pulse */}
          <div className="admin-bento-main">
            <section className="admin-panel admin-panel-chart">
              <div className="admin-panel-head">
                <div>
                  <h2>Revenue &amp; Order Velocity</h2>
                  <p>{timeframeLabel} · {intelligence.kpis.totalItemsSold} total figurines &amp; add-ons sold</p>
                </div>
                <Link className="admin-panel-link" to="/admin/orders">
                  <span>View orders</span>
                  <LuArrowRight aria-hidden="true" />
                </Link>
              </div>

              <RevenueBarChart
                data={intelligence.dailySeries}
                valueKey="revenuePaise"
                secondaryKey="orders"
                formatValue={(paise) => currency.format((Number(paise) || 0) / 100)}
                formatSecondary={(count) => `${count} order${count === 1 ? "" : "s"}`}
                caption={`Daily revenue chart for ${timeframeLabel}`}
              />
            </section>

            <section className="admin-panel admin-panel-ga">
              <div className="admin-panel-head">
                <div>
                  <h2>Google Analytics Pulse</h2>
                  <p>
                    {gaStatus.isValid
                      ? `Connected via ${gaStatus.tagTypeLabel} (${gaStatus.measurementId})`
                      : "Google Tag ID not configured"}
                  </p>
                </div>
                <Link className="admin-panel-link" to="/admin/analytics">
                  <span>Full report</span>
                  <LuArrowRight aria-hidden="true" />
                </Link>
              </div>

              {gaLoading ? (
                <p className="admin-empty-panel">Checking Google Analytics Data API...</p>
              ) : gaReport?.configured && !gaReport?.error && gaReport?.summary ? (
                <div className="admin-ga-pulse-body">
                  <div className="admin-ga-realtime-badge">
                    <span className="admin-live-dot" aria-hidden="true" />
                    <strong>{gaReport.realtime?.activeUsers ?? 0}</strong>
                    <span>active visitors right now</span>
                  </div>

                  <div className="admin-ga-mini-grid">
                    <div>
                      <span>Active Users</span>
                      <strong>{gaReport.summary.activeUsers.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span>Sessions</span>
                      <strong>{gaReport.summary.sessions.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span>Page Views</span>
                      <strong>{gaReport.summary.pageViews.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span>Engagement</span>
                      <strong>{formatPercent(gaReport.summary.engagementRate, 1)}</strong>
                    </div>
                    <div>
                      <span>Avg. Session</span>
                      <strong>{formatDuration(gaReport.summary.avgSessionDuration)}</strong>
                    </div>
                    <div>
                      <span>GA Purchases</span>
                      <strong>{gaReport.summary.purchases.toLocaleString()}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="admin-ga-setup-card">
                  <div className="admin-ga-setup-status">
                    <LuActivity aria-hidden="true" />
                    <div>
                      <strong>
                        {gaReport?.error && !gaReport?.unreachable
                          ? "GA4 Data API Error"
                          : `Client Events Streaming to ${gaStatus.measurementId || "GA4"}`}
                      </strong>
                      <p>
                        {gaReport?.error && !gaReport?.unreachable
                          ? gaReport.error
                          : "10 ecommerce & journey events are live on the storefront. Connect the GA4 Data API service account to stream traffic & funnel numbers directly here."}
                      </p>
                    </div>
                  </div>

                  <div className="admin-ga-mini-funnel">
                    <div>
                      <span>Active Carts</span>
                      <strong>{intelligence.checkoutFunnel.activeCarts}</strong>
                    </div>
                    <div>
                      <span>Checkouts Started</span>
                      <strong>{intelligence.checkoutFunnel.startedCheckout}</strong>
                    </div>
                    <div>
                      <span>Orders Paid</span>
                      <strong>{intelligence.checkoutFunnel.completedOrders}</strong>
                    </div>
                  </div>

                  <Link className="admin-ga-cta" to="/admin/analytics?tab=setup">
                    <span>Connect GA4 Data API</span>
                    <LuArrowRight aria-hidden="true" />
                  </Link>
                </div>
              )}
            </section>
          </div>

          {/* Production Pipeline & Attention Alerts */}
          <div className="admin-bento-secondary">
            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Production Pipeline</h2>
                  <p>Click any stage to filter orders in the workshop queue.</p>
                </div>
                <div className="admin-sla-ring-wrap">
                  <ProgressRing
                    value={Math.round(intelligence.sla.onTimeRate * 100)}
                    max={100}
                    size={74}
                    label="Workshop on-time SLA rate"
                    sublabel="On time"
                    tone={intelligence.sla.overdueCount > 0 ? "warn" : "success"}
                  />
                </div>
              </div>

              <div className="admin-pipeline-grid">
                {intelligence.pipelineStages.map((stage) => (
                  <Link
                    key={stage.value}
                    to={`/admin/orders?stage=${encodeURIComponent(stage.value)}`}
                    className={`admin-pipeline-pill ${stage.count > 0 ? "has-items" : ""} ${stage.value === "cancelled" ? "is-cancelled" : ""}`}
                  >
                    <span>{stage.displayLabel}</span>
                    <strong>{stage.count}</strong>
                  </Link>
                ))}
              </div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Needs Attention</h2>
                  <p>Operational alerts across fulfillment, reviews, and inventory.</p>
                </div>
              </div>

              <div className="admin-alerts-list">
                <Link
                  to="/admin/orders"
                  className={`admin-alert-row ${intelligence.sla.overdueCount > 0 ? "is-danger" : "is-ok"}`}
                >
                  {intelligence.sla.overdueCount > 0 ? <LuTriangleAlert aria-hidden="true" /> : <LuCircleCheck aria-hidden="true" />}
                  <div>
                    <strong>
                      {intelligence.sla.overdueCount > 0
                        ? `${intelligence.sla.overdueCount} overdue production order${intelligence.sla.overdueCount === 1 ? "" : "s"}`
                        : `All active orders within ${formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)} SLA`}
                    </strong>
                    <span>
                      {intelligence.sla.dueSoonCount > 0
                        ? `${intelligence.sla.dueSoonCount} due within 1 working day`
                        : "No immediate deadline bottlenecks"}
                    </span>
                  </div>
                </Link>

                <Link
                  to="/admin/reviews"
                  className={`admin-alert-row ${intelligence.kpis.pendingReviewsCount > 0 ? "is-warn" : "is-ok"}`}
                >
                  <LuStar aria-hidden="true" />
                  <div>
                    <strong>
                      {intelligence.kpis.pendingReviewsCount > 0
                        ? `${intelligence.kpis.pendingReviewsCount} review${intelligence.kpis.pendingReviewsCount === 1 ? "" : "s"} awaiting approval`
                        : "All customer reviews moderated"}
                    </strong>
                    <span>{intelligence.kpis.approvedReviewsCount} published on storefront</span>
                  </div>
                </Link>

                <Link
                  to="/admin/products"
                  className={`admin-alert-row ${storeSettings.remainingSlots <= 0 ? "is-warn" : "is-ok"}`}
                >
                  <LuClock3 aria-hidden="true" />
                  <div>
                    <strong>
                      Custom dispatch: {formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)} ·{" "}
                      {storeSettings.remainingSlots} monthly slot{storeSettings.remainingSlots === 1 ? "" : "s"} open
                    </strong>
                    <span>Click to adjust custom order capacity or dispatch timeline</span>
                  </div>
                </Link>

                <Link
                  to="/admin/products"
                  className={`admin-alert-row ${intelligence.kpis.lowStockCount > 0 ? "is-warn" : "is-ok"}`}
                >
                  <LuBoxes aria-hidden="true" />
                  <div>
                    <strong>
                      {intelligence.kpis.lowStockCount > 0
                        ? `${intelligence.kpis.lowStockCount} ready-to-ship variant${intelligence.kpis.lowStockCount === 1 ? "" : "s"} running low`
                        : "Ready-to-ship inventory healthy"}
                    </strong>
                    <span>{intelligence.kpis.totalStockUnits} total units across ready-to-ship variants</span>
                  </div>
                </Link>

                {intelligence.lowStockVariants.length > 0 && (
                  <div className="admin-lowstock-chips">
                    {intelligence.lowStockVariants.slice(0, 4).map((variant) => (
                      <span key={variant.id} className="admin-stock-chip">
                        {variant.productName} ({variant.variantName}): <strong>{variant.stock}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Analytics Breakdowns: Categories, Add-Ons, Cities */}
          <div className="admin-bento-thirds">
            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Category Performance</h2>
                  <p>Revenue share by figurine collection</p>
                </div>
              </div>

              {intelligence.categoryBreakdown.length > 0 ? (
                <div className="admin-bar-list">
                  {intelligence.categoryBreakdown.map((category) => (
                    <div className="admin-bar-item" key={category.name}>
                      <div className="admin-bar-meta">
                        <span>{category.name}</span>
                        <strong>
                          {formatCompactCurrency(category.revenuePaise / 100)} · {category.quantity} sold
                        </strong>
                      </div>
                      <div className="admin-bar-track" aria-hidden="true">
                        <div
                          className="admin-bar-fill"
                          style={{ width: `${Math.max(6, Math.round((category.revenuePaise / maxCategoryRevenue) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-empty-panel">No category sales in this period.</p>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Personalization &amp; Add-Ons</h2>
                  <p>Attach rate across paid orders &amp; items</p>
                </div>
                <LuSparkles className="admin-panel-accent-icon" aria-hidden="true" />
              </div>

              <div className="admin-addon-list">
                {intelligence.addOnRates.map((addon) => (
                  <div className="admin-addon-row" key={addon.label}>
                    <div className="admin-addon-copy">
                      <span>{addon.label}</span>
                      <small>{addon.count} selected</small>
                    </div>
                    <div className="admin-addon-meter">
                      <div className="admin-bar-track" aria-hidden="true">
                        <div
                          className="admin-bar-fill is-secondary"
                          style={{ width: `${Math.min(100, Math.round(addon.rate * 100))}%` }}
                        />
                      </div>
                      <strong>{formatPercent(addon.rate, 0)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Top Delivery Cities</h2>
                  <p>Where Puchi Puchi fans order from</p>
                </div>
                <LuMapPin className="admin-panel-accent-icon" aria-hidden="true" />
              </div>

              {intelligence.topCities.length > 0 ? (
                <div className="admin-bar-list">
                  {intelligence.topCities.map((city) => (
                    <div className="admin-bar-item" key={city.label}>
                      <div className="admin-bar-meta">
                        <span>{city.label}</span>
                        <strong>
                          {city.orders} order{city.orders === 1 ? "" : "s"} · {formatCompactCurrency(city.revenuePaise / 100)}
                        </strong>
                      </div>
                      <div className="admin-bar-track" aria-hidden="true">
                        <div
                          className="admin-bar-fill is-plum"
                          style={{ width: `${Math.max(8, Math.round((city.orders / maxCityOrders) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-empty-panel">No city delivery data in this period.</p>
              )}
            </section>
          </div>

          {/* Bottom Grid: Top Products & Recent Orders */}
          <div className="admin-dashboard-grid">
            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Top Products</h2>
                  <p>Ranked by revenue in {timeframeLabel.toLowerCase()}</p>
                </div>
                <Link className="admin-panel-link" to="/admin/products">
                  <span>Catalog</span>
                  <LuArrowRight aria-hidden="true" />
                </Link>
              </div>

              {intelligence.topProducts.length > 0 ? (
                <div className="admin-product-list">
                  {intelligence.topProducts.map((product, index) => (
                    <div className="admin-product-row" key={product.id}>
                      <span className="admin-rank">{index + 1}</span>
                      <div className="admin-product-row-info">
                        <span className="admin-product-name">{product.name}</span>
                        <small>{product.categories.join(", ") || "Figurines"}</small>
                      </div>
                      <div className="admin-product-row-metrics">
                        <strong>{currency.format(product.revenuePaise / 100)}</strong>
                        <span className="admin-sold-count">{product.quantity} sold</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-empty-panel">No completed order items in this period.</p>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Recent Orders</h2>
                  <p>Latest paid &amp; active customer orders</p>
                </div>
                <Link className="admin-panel-link" to="/admin/orders">
                  <span>Manage all</span>
                  <LuArrowRight aria-hidden="true" />
                </Link>
              </div>

              {intelligence.recentOrders.length > 0 ? (
                <div className="admin-order-list">
                  {intelligence.recentOrders.map((order) => {
                    const customer = order.customer_name || getProfileName(profilesById[order.user_id]);
                    const itemCount = (order.order_items || []).reduce((sum, i) => sum + (i.quantity || 1), 0);
                    const sourceInfo = getOrderSourceInfo(order);

                    return (
                      <div className="admin-order-row" key={order.id}>
                        <div className="admin-order-row-main">
                          <div className="admin-order-row-title">
                            <p>#{formatOrderNumber(order)}</p>
                            <span className="admin-status">{formatOrderStatus(order.status)}</span>
                            {sourceInfo.value !== "website" && (
                              <span className={`admin-channel-badge channel-${sourceInfo.value}`}>
                                {sourceInfo.label}
                              </span>
                            )}
                          </div>
                          <span>
                            {customer} · {itemCount} item{itemCount === 1 ? "" : "s"} · {formatShortDate(order.paid_at || order.created_at)}
                          </span>
                        </div>
                        <strong>{currency.format((order.total_amount || 0) / 100)}</strong>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="admin-empty-panel">No orders yet.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}

export default OverviewPage;
