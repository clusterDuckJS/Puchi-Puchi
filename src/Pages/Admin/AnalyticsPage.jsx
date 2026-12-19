import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LuActivity,
  LuCheck,
  LuCircleCheck,
  LuCopy,
  LuExternalLink,
  LuFilter,
  LuGlobe,
  LuLaptop,
  LuMonitorSmartphone,
  LuRefreshCw,
  LuSettings2,
  LuShieldCheck,
  LuSmartphone,
  LuTablet,
  LuTrendingUp,
} from "react-icons/lu";
import { useSearchParams } from "react-router-dom";
import { isMissingOrderNumberError } from "../../utils/orders";
import { withRequestTimeout } from "../../utils/request";
import { supabase } from "../../utils/supabase";
import {
  AccessibleTabs,
  PageHeader,
  ProgressRing,
  RevenueBarChart,
  TimeframeSelector,
  TrendPill,
} from "./AdminShared";
import { currency } from "./adminUtils";
import {
  calculateDeltaPercent,
  computeDashboardIntelligence,
  formatDuration,
  formatPercent,
  formatShortDay,
} from "./analyticsMetrics";
import {
  fetchGaReport,
  GA_INSTRUMENTED_EVENTS,
  getGaInstrumentationStatus,
} from "./gaClient";

const ANALYTICS_TABS = [
  { id: "traffic", label: "Traffic & Acquisition", icon: LuTrendingUp },
  { id: "funnel", label: "E-Commerce Funnel", icon: LuFilter },
  { id: "pages", label: "Pages & Devices", icon: LuMonitorSmartphone },
  { id: "setup", label: "Setup & Tag Health", icon: LuSettings2 },
];

const FUNNEL_STAGE_DEFS = [
  { key: "page_view", label: "Page Views", hint: "Storefront visits" },
  { key: "view_item_list", label: "Shop Browse", hint: "Catalog & filters" },
  { key: "view_item", label: "Product Views", hint: "Figurine detail opened" },
  { key: "add_to_cart", label: "Add to Cart", hint: "Variant added" },
  { key: "begin_checkout", label: "Begin Checkout", hint: "Cashfree session started" },
  { key: "purchase", label: "Purchase", hint: "Verified payment" },
];

const DEVICE_ICONS = {
  mobile: LuSmartphone,
  desktop: LuLaptop,
  tablet: LuTablet,
};

const formatCount = (value) => (Number(value) || 0).toLocaleString();

function CopyCommandButton({ text, label = "Copy" }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-secure contexts.
    }
  };

  return (
    <button
      type="button"
      className="admin-copy-btn"
      onClick={handleCopy}
      aria-label={`${label}: ${text}`}
    >
      {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}

function AnalyticsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get("tab");
  const activeTab = ANALYTICS_TABS.some((t) => t.id === paramTab) ? paramTab : "traffic";

  const [rangeKey, setRangeKey] = useState("30d");
  const [chartMetric, setChartMetric] = useState("sessions");
  const [gaReport, setGaReport] = useState(null);
  const [gaLoading, setGaLoading] = useState(true);
  const [storeOrders, setStoreOrders] = useState([]);
  const [storeError, setStoreError] = useState("");
  const [storeLoading, setStoreLoading] = useState(true);

  const gaStatus = useMemo(() => getGaInstrumentationStatus(), []);

  const handleTabChange = (nextTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", nextTab);
      return next;
    }, { replace: true });
  };

  const fetchAnalyticsData = useCallback(async (selectedRange) => {
    const createOrdersRequest = (includeOrderNumber) => withRequestTimeout(supabase
      .from("orders")
      .select(`
        id,
        user_id,
        ${includeOrderNumber ? "order_number," : ""}
        total_amount,
        status,
        paid_at,
        checkout_started_at,
        delivery_address,
        created_at,
        order_items (
          id,
          quantity,
          price,
          products ( id, name, category, categories )
        )
      `)
      .order("created_at", { ascending: false }));

    const [report, ordersRes] = await Promise.all([
      fetchGaReport(selectedRange),
      createOrdersRequest(true).then(async (res) => (
        res.error && isMissingOrderNumberError(res.error)
          ? createOrdersRequest(false)
          : res
      )).catch(() => ({ data: [], error: true })),
    ]);

    return { report, ordersRes };
  }, []);

  useEffect(() => {
    let active = true;

    fetchAnalyticsData(rangeKey).then(({ report, ordersRes }) => {
      if (!active) return;
      setGaReport(report);
      setGaLoading(false);

      if (ordersRes?.error) {
        setStoreError("We could not load Supabase checkout funnel orders right now.");
      } else {
        setStoreError("");
        setStoreOrders(ordersRes.data || []);
      }
      setStoreLoading(false);
    });

    return () => {
      active = false;
    };
  }, [fetchAnalyticsData, rangeKey]);

  const handleRangeChange = (nextRange) => {
    setGaLoading(true);
    setRangeKey(nextRange);
  };

  const handleSync = async () => {
    setGaLoading(true);
    setStoreLoading(true);
    const { report, ordersRes } = await fetchAnalyticsData(rangeKey);
    setGaReport(report);
    setGaLoading(false);
    if (ordersRes?.error) {
      setStoreError("We could not load Supabase checkout funnel orders right now.");
    } else {
      setStoreError("");
      setStoreOrders(ordersRes.data || []);
    }
    setStoreLoading(false);
  };

  const storeIntelligence = useMemo(() => (
    computeDashboardIntelligence({
      orders: storeOrders,
      rangeKey,
    })
  ), [storeOrders, rangeKey]);

  const isGaConnected = Boolean(gaReport?.configured && !gaReport?.error && gaReport?.summary);

  const gaChartData = useMemo(() => {
    if (!gaReport?.dailySeries?.length) return [];
    return gaReport.dailySeries.map((day) => ({
      ...day,
      label: formatShortDay(day.date),
    }));
  }, [gaReport]);

  const funnelSteps = useMemo(() => {
    const events = gaReport?.events || {};
    const topCount = Math.max(
      1,
      ...FUNNEL_STAGE_DEFS.map((stage) => events[stage.key]?.count || 0),
    );

    return FUNNEL_STAGE_DEFS.map((stage, index) => {
      const entry = events[stage.key] || { count: 0, users: 0 };
      const prevEntry = index > 0 ? (events[FUNNEL_STAGE_DEFS[index - 1].key] || { count: 0 }) : null;
      const stepRate = prevEntry && prevEntry.count > 0
        ? Math.min(100, Math.round((entry.count / prevEntry.count) * 100))
        : null;

      return {
        ...stage,
        count: entry.count,
        users: entry.users,
        widthPercent: entry.count > 0 ? Math.max(4, Math.round((entry.count / topCount) * 100)) : 0,
        stepRate,
      };
    });
  }, [gaReport]);

  const totalDeviceSessions = useMemo(() => (
    Math.max(1, (gaReport?.devices || []).reduce((sum, item) => sum + (Number(item?.sessions) || 0), 0))
  ), [gaReport?.devices]);

  const gaKpis = useMemo(() => {
    if (!isGaConnected) return [];
    const s = gaReport.summary || {};
    const p = gaReport.previousSummary || {};

    return [
      {
        label: "Active Users",
        value: formatCount(s.activeUsers),
        delta: calculateDeltaPercent(s.activeUsers, p.activeUsers),
        detail: `${formatCount(s.newUsers)} new visitors`,
      },
      {
        label: "Sessions",
        value: formatCount(s.sessions),
        delta: calculateDeltaPercent(s.sessions, p.sessions),
        detail: `${((Number(s.pageViews) || 0) / Math.max(1, Number(s.sessions) || 0)).toFixed(1)} pages / session`,
      },
      {
        label: "Page Views",
        value: formatCount(s.pageViews),
        delta: calculateDeltaPercent(s.pageViews, p.pageViews),
        detail: "Public storefront views",
      },
      {
        label: "Engagement Rate",
        value: formatPercent(s.engagementRate, 1),
        delta: calculateDeltaPercent(s.engagementRate, p.engagementRate),
        detail: `${formatPercent(s.bounceRate, 1)} bounce rate`,
      },
      {
        label: "Avg. Session Duration",
        value: formatDuration(s.avgSessionDuration),
        delta: calculateDeltaPercent(s.avgSessionDuration, p.avgSessionDuration),
        detail: "Time spent exploring",
      },
      {
        label: "GA4 Purchases",
        value: formatCount(s.purchases),
        delta: calculateDeltaPercent(s.purchases, p.purchases),
        detail: Number(s.purchaseRevenue) > 0 ? `${currency.format(Number(s.purchaseRevenue))} tracked` : "Tracked via PaymentStatus",
      },
    ];
  }, [gaReport, isGaConnected]);

  return (
    <>
      <PageHeader
        eyebrow={gaStatus.isValid ? `${gaStatus.tagTypeLabel} · ${gaStatus.measurementId}` : "Google Analytics 4"}
        title="Google Analytics & Funnel"
        description="Traffic, acquisition channels, storefront e-commerce events, and live conversion telemetry."
        action={
          <div className="admin-header-controls">
            <TimeframeSelector value={rangeKey} onChange={handleRangeChange} includeAll={false} />
            <button
              type="button"
              className="admin-refresh-btn"
              onClick={handleSync}
              disabled={gaLoading}
            >
              <LuRefreshCw className={gaLoading ? "is-spinning" : ""} aria-hidden="true" />
              <span>Sync</span>
            </button>
          </div>
        }
      />

      {/* Realtime / Connection Banner */}
      {!gaLoading && isGaConnected ? (
        <div className="admin-realtime-banner">
          <div className="admin-realtime-banner-left">
            <span className="admin-live-dot" aria-hidden="true" />
            <div>
              <strong>{gaReport.realtime?.activeUsers ?? 0} active visitors on site right now</strong>
              <p>
                Property ID: <code>{gaReport.propertyId}</code> · Last 30 minutes realtime stream
              </p>
            </div>
          </div>

          {gaReport.realtime?.pages?.length > 0 && (
            <div className="admin-realtime-pages">
              {gaReport.realtime.pages.slice(0, 3).map((page) => (
                <span key={page.screen} className="admin-realtime-chip">
                  {page.screen} <strong>{page.users}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : !gaLoading && (
        <div className="admin-ga-notice-banner">
          <div className="admin-ga-notice-copy">
            <LuActivity aria-hidden="true" />
            <div>
              <strong>
                {gaReport?.error && !gaReport?.unreachable
                  ? "GA4 Data API returned an error"
                  : `Storefront tag ${gaStatus.measurementId || "(missing)"} is active — connect GA4 Data API for live traffic reports`}
              </strong>
              <p>
                {gaReport?.error && !gaReport?.unreachable
                  ? gaReport.error
                  : "Browser apps cannot read GA4 reports with only a GTM/Measurement ID. Deploy the included ga-analytics Edge Function with your GA4 Property ID and Service Account JSON to unlock live traffic, channels, and device charts."}
              </p>
            </div>
          </div>
          <div className="admin-ga-notice-actions">
            {activeTab !== "setup" && (
              <button
                type="button"
                className="admin-btn-primary-sm"
                onClick={() => handleTabChange("setup")}
              >
                View 3-step setup
              </button>
            )}
            <a
              className="admin-btn-ghost-sm"
              href="https://analytics.google.com/"
              target="_blank"
              rel="noreferrer"
            >
              <span>Open GA4</span>
              <LuExternalLink aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      <div className="admin-tabs-shell">
        <AccessibleTabs
          tabs={ANALYTICS_TABS}
          activeTab={activeTab}
          onChange={handleTabChange}
          ariaLabel="Analytics report sections"
        />

        {/* TAB 1: TRAFFIC & ACQUISITION */}
        <div
          role="tabpanel"
          aria-labelledby="admin-tab-traffic"
          hidden={activeTab !== "traffic"}
        >
          <div className="admin-tabpanel-inner">
            {gaLoading ? (
              <p className="admin-status-message">Fetching Google Analytics reports...</p>
            ) : isGaConnected ? (
              <div className="admin-overview-stack">
                <section className="admin-kpi-grid" aria-label="Google Analytics traffic KPIs">
                  {gaKpis.map((kpi) => (
                    <article className="admin-kpi-card" key={kpi.label}>
                      <div className="admin-kpi-top">
                        <span className="admin-kpi-label">{kpi.label}</span>
                        <TrendPill delta={kpi.delta} />
                      </div>
                      <strong className="admin-kpi-value">{kpi.value}</strong>
                      <small className="admin-kpi-detail">{kpi.detail}</small>
                    </article>
                  ))}
                </section>

                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2>Traffic Over Time</h2>
                      <p>Daily GA4 storefront activity (admin &amp; localhost excluded automatically)</p>
                    </div>
                    <div className="admin-timeframe" role="group" aria-label="Chart metric">
                      {[
                        ["sessions", "Sessions"],
                        ["activeUsers", "Users"],
                        ["pageViews", "Views"],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`admin-timeframe-btn ${chartMetric === key ? "is-active" : ""}`}
                          aria-pressed={chartMetric === key}
                          onClick={() => setChartMetric(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <RevenueBarChart
                    data={gaChartData}
                    valueKey={chartMetric}
                    secondaryKey="purchases"
                    formatValue={(val) => Number(val || 0).toLocaleString()}
                    formatSecondary={(count) => `${count} purchase${count === 1 ? "" : "s"}`}
                    caption={`Daily GA4 ${chartMetric} for the last ${rangeKey}`}
                  />
                </section>

                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2 id="ga-channels-caption">Acquisition Channels</h2>
                      <p>Where visitors discover Puchi Puchi</p>
                    </div>
                  </div>

                  <div
                    className="admin-table-wrapper"
                    tabIndex={0}
                    role="region"
                    aria-labelledby="ga-channels-caption"
                  >
                    <table className="admin-data-table">
                      <caption className="visually-hidden">GA4 Acquisition channels and source/medium</caption>
                      <thead>
                        <tr>
                          <th scope="col">Channel</th>
                          <th scope="col">Source / Medium</th>
                          <th scope="col">Sessions</th>
                          <th scope="col">Users</th>
                          <th scope="col">Engagement</th>
                          <th scope="col">Purchases</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(gaReport.channels || []).map((row, idx) => (
                          <tr key={`${row.channel}-${row.sourceMedium}-${idx}`}>
                            <td><strong>{row.channel}</strong></td>
                            <td>{row.sourceMedium}</td>
                            <td>{formatCount(row.sessions)}</td>
                            <td>{formatCount(row.users)}</td>
                            <td>{formatPercent(row.engagementRate, 1)}</td>
                            <td>{formatCount(row.purchases)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            ) : (
              <div className="admin-empty-analytics">
                <LuGlobe aria-hidden="true" />
                <h2>Waiting for GA4 Data API Credentials</h2>
                <p>
                  Your storefront tag (<code>{gaStatus.measurementId || "not set"}</code>) is collecting sessions and traffic sources in Google Analytics. Add <code>GA4_PROPERTY_ID</code> and <code>GA4_SERVICE_ACCOUNT_JSON</code> to Supabase Edge Function secrets to display live charts here.
                </p>
                <div className="admin-empty-analytics-actions">
                  <button type="button" className="admin-btn-primary-sm" onClick={() => handleTabChange("setup")}>
                    Open Setup Guide
                  </button>
                  <button type="button" className="admin-btn-ghost-sm" onClick={() => handleTabChange("funnel")}>
                    View Live Storefront Checkout Funnel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* TAB 2: E-COMMERCE FUNNEL */}
        <div
          role="tabpanel"
          aria-labelledby="admin-tab-funnel"
          hidden={activeTab !== "funnel"}
        >
          <div className="admin-tabpanel-inner">
            <div className="admin-dashboard-grid">
              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Supabase Authoritative Checkout Funnel</h2>
                    <p>Live directly from Postgres orders, active carts, and Cashfree starts</p>
                  </div>
                  <ProgressRing
                    value={Math.round(storeIntelligence.checkoutFunnel.completionRate * 100)}
                    max={100}
                    size={72}
                    label="Checkout completion rate"
                    sublabel="Paid"
                    tone="success"
                  />
                </div>

                {storeLoading ? (
                  <p className="admin-empty-panel">Loading storefront funnel...</p>
                ) : storeError ? (
                  <p className="admin-empty-panel text-error" role="alert">{storeError}</p>
                ) : (
                  <div className="admin-funnel-list">
                    {[
                      {
                        label: "Active Pending Carts (with items)",
                        count: storeIntelligence.checkoutFunnel.activeCarts,
                        note: "Shoppers currently holding items",
                      },
                      {
                        label: "Checkouts Initiated (Cashfree)",
                        count: storeIntelligence.checkoutFunnel.startedCheckout + storeIntelligence.checkoutFunnel.completedOrders,
                        note: `${storeIntelligence.checkoutFunnel.startedCheckout} currently unfinished`,
                      },
                      {
                        label: "Verified Paid Orders",
                        count: storeIntelligence.checkoutFunnel.completedOrders,
                        note: `${formatPercent(storeIntelligence.checkoutFunnel.completionRate, 1)} checkout-to-paid conversion`,
                      },
                    ].map((step, index, arr) => {
                      const top = Math.max(1, ...arr.map((i) => i.count));
                      const width = step.count > 0 ? Math.max(8, Math.round((step.count / top) * 100)) : 4;

                      return (
                        <div className="admin-funnel-step" key={step.label}>
                          <div className="admin-funnel-step-head">
                            <div>
                              <strong>{index + 1}. {step.label}</strong>
                              <small>{step.note}</small>
                            </div>
                            <span className="admin-funnel-count">{step.count.toLocaleString()}</span>
                          </div>
                          <div className="admin-bar-track" aria-hidden="true">
                            <div className="admin-bar-fill" style={{ width: `${width}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>GA4 Storefront Journey Funnel</h2>
                    <p>Events tracked by <code>src/utils/analytics.js</code></p>
                  </div>
                </div>

                {isGaConnected ? (
                  <div className="admin-funnel-list">
                    {funnelSteps.map((step, index) => (
                      <div className="admin-funnel-step" key={step.key}>
                        <div className="admin-funnel-step-head">
                          <div>
                            <strong>{index + 1}. {step.label}</strong>
                            <small>
                              {formatCount(step.users)} users
                              {step.stepRate !== null ? ` · ${step.stepRate}% from previous` : ""}
                            </small>
                          </div>
                          <span className="admin-funnel-count">{formatCount(step.count)}</span>
                        </div>
                        <div className="admin-bar-track" aria-hidden="true">
                          <div className="admin-bar-fill is-plum" style={{ width: `${step.widthPercent}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="admin-funnel-placeholder">
                    <p>Connect GA4 Data API to populate live counts for each storefront event:</p>
                    <ul>
                      {FUNNEL_STAGE_DEFS.map((stage) => (
                        <li key={stage.key}>
                          <code>{stage.key}</code>
                          <span>{stage.hint}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            </div>

            {isGaConnected && (
              <div className="admin-dashboard-grid">
                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2>Engagement Micro-Events</h2>
                      <p>Search, wishlist, and cart interactions</p>
                    </div>
                  </div>
                  <div className="admin-micro-events">
                    {[
                      ["search", "Storefront Searches"],
                      ["add_to_wishlist", "Wishlist Saves"],
                      ["view_cart", "Cart Views"],
                      ["remove_from_cart", "Cart Removals"],
                    ].map(([eventKey, label]) => {
                      const entry = gaReport.events?.[eventKey] || { count: 0, users: 0 };
                      return (
                        <div className="admin-micro-event-card" key={eventKey}>
                          <span>{label}</span>
                          <strong>{formatCount(entry.count)}</strong>
                          <small>{formatCount(entry.users)} users</small>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2 id="ga-items-caption">Product Interest vs Purchases (GA4)</h2>
                      <p>Views to add-to-cart and purchases per item</p>
                    </div>
                  </div>
                  {gaReport.topItems?.length > 0 ? (
                    <div
                      className="admin-table-wrapper"
                      tabIndex={0}
                      role="region"
                      aria-labelledby="ga-items-caption"
                    >
                      <table className="admin-data-table">
                        <caption className="visually-hidden">GA4 Product interest versus purchases</caption>
                        <thead>
                          <tr>
                            <th scope="col">Product</th>
                            <th scope="col">Viewed</th>
                            <th scope="col">Added to Cart</th>
                            <th scope="col">Purchased</th>
                          </tr>
                        </thead>
                        <tbody>
                          {gaReport.topItems.map((item) => (
                            <tr key={item.name}>
                              <td><strong>{item.name}</strong></td>
                              <td>{formatCount(item.viewed)}</td>
                              <td>{formatCount(item.addedToCart)}</td>
                              <td>{formatCount(item.purchased)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="admin-empty-panel">No GA4 item-scoped events recorded yet in this window.</p>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>

        {/* TAB 3: PAGES & DEVICES */}
        <div
          role="tabpanel"
          aria-labelledby="admin-tab-pages"
          hidden={activeTab !== "pages"}
        >
          <div className="admin-tabpanel-inner">
            {isGaConnected ? (
              <div className="admin-overview-stack">
                <div className="admin-dashboard-grid">
                  <section className="admin-panel">
                    <div className="admin-panel-head">
                      <div>
                        <h2>Device Breakdown</h2>
                        <p>Sessions across mobile, desktop, and tablet</p>
                      </div>
                    </div>
                    <div className="admin-device-grid">
                      {(gaReport.devices || []).map((device) => {
                        const category = String(device?.category || "unknown");
                        const sessions = Number(device?.sessions) || 0;
                        const pct = Math.round((sessions / totalDeviceSessions) * 100);
                        const Icon = DEVICE_ICONS[category.toLowerCase()] || LuMonitorSmartphone;
                        return (
                          <div className="admin-device-card" key={category}>
                            <ProgressRing
                              value={pct}
                              max={100}
                              size={84}
                              label={`${category} share`}
                              sublabel={category}
                            />
                            <div className="admin-device-meta">
                              <Icon aria-hidden="true" />
                              <strong>{formatCount(sessions)} sessions</strong>
                              <span>{formatCount(device?.users)} users</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="admin-panel">
                    <div className="admin-panel-head">
                      <div>
                        <h2>Top Visitor Cities (GA4)</h2>
                        <p>Geographic reach across India &amp; worldwide</p>
                      </div>
                    </div>
                    <div className="admin-bar-list">
                      {(gaReport.cities || []).map((row) => {
                        const topUsers = Math.max(1, Number(gaReport.cities?.[0]?.users) || 1);
                        const users = Number(row?.users) || 0;
                        return (
                          <div className="admin-bar-item" key={`${row.city}-${row.country}`}>
                            <div className="admin-bar-meta">
                              <span>{row.city}{row.country ? `, ${row.country}` : ""}</span>
                              <strong>{formatCount(users)} users · {formatCount(row?.sessions)} sessions</strong>
                            </div>
                            <div className="admin-bar-track" aria-hidden="true">
                              <div
                                className="admin-bar-fill is-secondary"
                                style={{ width: `${Math.max(8, Math.round((users / topUsers) * 100))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2 id="ga-pages-caption">Top Storefront Pages</h2>
                      <p>Most visited routes and average engagement time</p>
                    </div>
                  </div>
                  <div
                    className="admin-table-wrapper"
                    tabIndex={0}
                    role="region"
                    aria-labelledby="ga-pages-caption"
                  >
                    <table className="admin-data-table">
                      <caption className="visually-hidden">Top storefront pages from Google Analytics</caption>
                      <thead>
                        <tr>
                          <th scope="col">Path</th>
                          <th scope="col">Page Title</th>
                          <th scope="col">Views</th>
                          <th scope="col">Active Users</th>
                          <th scope="col">Avg. Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(gaReport.topPages || []).map((page) => (
                          <tr key={`${page.path}-${page.title}`}>
                            <td><code>{page.path}</code></td>
                            <td>{page.title}</td>
                            <td>{formatCount(page.views)}</td>
                            <td>{formatCount(page.users)}</td>
                            <td>{formatDuration(page.avgDuration)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            ) : (
              <div className="admin-empty-analytics">
                <LuMonitorSmartphone aria-hidden="true" />
                <h2>Connect GA4 Data API for Pages &amp; Devices</h2>
                <p>
                  Once <code>ga-analytics</code> has your GA4 Property ID and Service Account credentials, this tab shows mobile vs desktop split, top visited figurine pages, and visitor cities.
                </p>
                <button type="button" className="admin-btn-primary-sm" onClick={() => handleTabChange("setup")}>
                  Go to Setup &amp; Tag Health
                </button>
              </div>
            )}
          </div>
        </div>

        {/* TAB 4: SETUP & TAG HEALTH */}
        <div
          role="tabpanel"
          aria-labelledby="admin-tab-setup"
          hidden={activeTab !== "setup"}
        >
          <div className="admin-tabpanel-inner">
            <div className="admin-dashboard-grid">
              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Tag &amp; Privacy Guardrails</h2>
                    <p>Verified configuration from <code>src/utils/analytics.js</code></p>
                  </div>
                  <LuShieldCheck className="admin-panel-accent-icon" aria-hidden="true" />
                </div>

                <div className="admin-audit-list">
                  <div className="admin-audit-row">
                    <LuCircleCheck className={gaStatus.isValid ? "is-ok" : "is-warn"} aria-hidden="true" />
                    <div>
                      <strong>Measurement / Container ID</strong>
                      <span>
                        {gaStatus.isValid
                          ? `${gaStatus.measurementId} (${gaStatus.tagTypeLabel})`
                          : "Missing VITE_GA_MEASUREMENT_ID in .env"}
                      </span>
                    </div>
                  </div>
                  <div className="admin-audit-row">
                    <LuCircleCheck className="is-ok" aria-hidden="true" />
                    <div>
                      <strong>Admin &amp; Localhost Protection</strong>
                      <span>
                        <code>/admin/*</code> and <code>localhost</code> / <code>127.0.0.1</code> traffic are excluded so internal testing never pollutes reports.
                      </span>
                    </div>
                  </div>
                  <div className="admin-audit-row">
                    <LuCircleCheck className={isGaConnected ? "is-ok" : "is-warn"} aria-hidden="true" />
                    <div>
                      <strong>GA4 Data API Bridge (<code>ga-analytics</code>)</strong>
                      <span>
                        {isGaConnected
                          ? `Connected to Property ${gaReport.propertyId}`
                          : "Awaiting GA4_PROPERTY_ID & GA4_SERVICE_ACCOUNT_JSON secrets in Supabase"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="admin-external-links">
                  <a href="https://analytics.google.com/" target="_blank" rel="noreferrer">
                    <span>Open Google Analytics 4</span>
                    <LuExternalLink aria-hidden="true" />
                  </a>
                  <a href="https://tagmanager.google.com/" target="_blank" rel="noreferrer">
                    <span>Open Google Tag Manager</span>
                    <LuExternalLink aria-hidden="true" />
                  </a>
                </div>
              </section>

              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Connect Live GA4 Reporting in 3 Steps</h2>
                    <p>Stream GA4 Data API v1beta securely through Supabase Edge Functions</p>
                  </div>
                </div>

                <ol className="admin-setup-steps">
                  <li>
                    <strong>1. Create a Google Cloud Service Account</strong>
                    <p>
                      Enable the <em>Google Analytics Data API</em> in Google Cloud Console, create a JSON key, and grant that service account email <strong>Viewer</strong> access in GA4 Admin → Property Access Management.
                    </p>
                  </li>
                  <li>
                    <strong>2. Add your GA4 Property ID &amp; JSON secret to Supabase</strong>
                    <div className="admin-code-row">
                      <code>supabase secrets set GA4_PROPERTY_ID=123456789</code>
                      <CopyCommandButton text="supabase secrets set GA4_PROPERTY_ID=123456789" label="Copy property ID command" />
                    </div>
                    <div className="admin-code-row">
                      <code>supabase secrets set GA4_SERVICE_ACCOUNT_JSON=&apos;&#123;...&#125;&apos;</code>
                      <CopyCommandButton text="supabase secrets set GA4_SERVICE_ACCOUNT_JSON=''" label="Copy secret command" />
                    </div>
                  </li>
                  <li>
                    <strong>3. Deploy the Edge Function included in this repo</strong>
                    <div className="admin-code-row">
                      <code>supabase functions deploy ga-analytics</code>
                      <CopyCommandButton text="supabase functions deploy ga-analytics" label="Copy deploy command" />
                    </div>
                  </li>
                </ol>
              </section>
            </div>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2 id="ga-events-caption">Instrumented Storefront Events ({GA_INSTRUMENTED_EVENTS.length})</h2>
                  <p>Every event currently dispatched to <code>window.gtag</code> / <code>window.dataLayer</code></p>
                </div>
              </div>

              <div
                className="admin-table-wrapper"
                tabIndex={0}
                role="region"
                aria-labelledby="ga-events-caption"
              >
                <table className="admin-data-table">
                  <caption className="visually-hidden">Instrumented Google Analytics events</caption>
                  <thead>
                    <tr>
                      <th scope="col">Event Name</th>
                      <th scope="col">Trigger</th>
                      <th scope="col">Page Scope</th>
                    </tr>
                  </thead>
                  <tbody>
                    {GA_INSTRUMENTED_EVENTS.map((item) => (
                      <tr key={item.event}>
                        <td><code>{item.event}</code></td>
                        <td>{item.trigger}</td>
                        <td>{item.scope}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

export default AnalyticsPage;
