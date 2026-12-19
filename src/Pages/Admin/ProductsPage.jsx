import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  LuCalendarCheck,
  LuCheck,
  LuClock3,
  LuCopy,
  LuExternalLink,
  LuEye,
  LuEyeOff,
  LuImagePlus,
  LuLayoutGrid,
  LuList,
  LuPackage,
  LuPause,
  LuPenLine,
  LuPlay,
  LuPlus,
  LuRotateCcw,
  LuSparkles,
  LuStar,
  LuTrash2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import {
  buildLegacyAddOnFlags,
  getLowestVariantPrice,
  getProductAddOns,
  getVariantDiscountPercent,
  getVariantDisplayPrice,
  isCustomProduct,
  normalizeAddOnId,
  parseListField,
  PRODUCT_PLACEHOLDER_IMAGE,
  STANDARD_ADD_ON_PRESETS,
} from "../../utils/products";
import { invalidateCatalogCache } from "../../utils/catalogCache";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { sanitizeRichText, stripRichText } from "../../utils/richText";
import {
  DEFAULT_CUSTOM_DISPATCH_DAYS,
  DEFAULT_CUSTOM_MONTHLY_LIMIT,
  DEFAULT_STORE_REOPEN_DATE,
  fetchStoreSettings,
  formatWorkingDaysLabel,
  getCurrentMonthLabel,
  updateStoreSettings,
  useStoreSettings,
} from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import { PageHeader, RichTextEditor, SearchField } from "./AdminShared";
import {
  ADDON_ASSETS_FOLDER,
  centsToRupees,
  currency,
  hasCategory,
  mergeCategoryOptions,
  normalizeListValue,
  PRODUCT_ASSETS_FOLDER,
  PRODUCT_CATEGORY_OPTIONS,
  removeCategoryFromList,
  rupeesToCents,
  SITE_ASSET_IMAGE_ACCEPT,
  uploadSiteAssetImage,
} from "./adminUtils";

const DISPATCH_PRESETS = [
  { days: 3, label: "3 days" },
  { days: 5, label: "5 days (Default)" },
  { days: 7, label: "7 days" },
  { days: 10, label: "10 days" },
  { days: 14, label: "14 days" },
];

const VARIANT_NAME_PRESETS = ["Standard", "Small", "Medium", "Large", "Solo", "Couple"];

const createBlankVariant = () => ({
  name: "",
  price: "",
  discount_price: "",
  stock: "5",
  image_urls: [""],
  is_active: true,
});

const createBlankAddOn = () => ({
  id: "",
  label: "",
  description: "",
  priceRupees: "0",
  requires_text: false,
  text_label: "",
  requires_image: false,
  image_label: "",
  image_placeholder: "",
  preview_image_url: "",
});

const toFormAddOn = (addon) => ({
  id: addon.id || "",
  label: addon.label || "",
  description: addon.description || "",
  priceRupees: Number(addon.price || 0) > 0 ? centsToRupees(addon.price) : "0",
  requires_text: Boolean(addon.requires_text),
  text_label: addon.text_label || "",
  requires_image: Boolean(addon.requires_image),
  image_label: addon.image_label || "",
  image_placeholder: addon.image_placeholder || "",
  preview_image_url: addon.preview_image_url || "",
});

const createBlankProductForm = () => ({
  name: "",
  categories: [],
  customCategory: "",
  description: "",
  is_custom: false,
  is_active: true,
  is_featured: false,
  is_best_seller: false,
  is_new_arrival: false,
  add_ons: [],
  variants: [createBlankVariant()],
});

const slugPreview = (name = "") => (
  String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "your-product-slug"
);

function StudioCapacityPanel({
  settings,
  onSave,
  saving,
  statusMessage,
  errorMessage,
}) {
  const dispatchInputId = useId();
  const capacityInputId = useId();
  const overrideInputId = useId();
  const reopenDateInputId = useId();

  const remoteDispatchDays = String(settings.customDispatchWorkingDays ?? DEFAULT_CUSTOM_DISPATCH_DAYS);
  const remoteMonthlyLimit = String(settings.customMonthlyOrderLimit ?? DEFAULT_CUSTOM_MONTHLY_LIMIT);
  const remoteUseOverride = settings.customSlotsOverride !== null && settings.customSlotsOverride !== undefined;
  const remoteSlotsOverride = remoteUseOverride
    ? String(settings.customSlotsOverride)
    : String(settings.remainingSlots ?? 0);
  const remoteReopenDate = settings.storeReopenDate || DEFAULT_STORE_REOPEN_DATE;

  const [draft, setDraft] = useState({
    dirty: false,
    dispatchDays: remoteDispatchDays,
    monthlyLimit: remoteMonthlyLimit,
    useOverride: remoteUseOverride,
    slotsOverride: remoteSlotsOverride,
    reopenDate: remoteReopenDate,
  });

  const dispatchDays = draft.dirty ? draft.dispatchDays : remoteDispatchDays;
  const monthlyLimit = draft.dirty ? draft.monthlyLimit : remoteMonthlyLimit;
  const useOverride = draft.dirty ? draft.useOverride : remoteUseOverride;
  const slotsOverride = draft.dirty ? draft.slotsOverride : remoteSlotsOverride;
  const reopenDate = draft.dirty ? draft.reopenDate : remoteReopenDate;
  const isStorePaused = Boolean(settings.storePaused);

  const updateDraft = (patch) => {
    setDraft((current) => ({
      dirty: true,
      dispatchDays: current.dirty ? current.dispatchDays : remoteDispatchDays,
      monthlyLimit: current.dirty ? current.monthlyLimit : remoteMonthlyLimit,
      useOverride: current.dirty ? current.useOverride : remoteUseOverride,
      slotsOverride: current.dirty ? current.slotsOverride : remoteSlotsOverride,
      reopenDate: current.dirty ? current.reopenDate : remoteReopenDate,
      ...patch,
    }));
  };

  const parsedDispatch = Math.max(1, Math.min(60, Math.round(Number(dispatchDays) || DEFAULT_CUSTOM_DISPATCH_DAYS)));
  const parsedLimit = Math.max(0, Math.min(1000, Math.round(Number(monthlyLimit) || 0)));
  const parsedOverride = useOverride
    ? Math.max(0, Math.min(1000, Math.round(Number(slotsOverride) || 0)))
    : null;
  const previewRemaining = useOverride
    ? parsedOverride
    : Math.max(0, parsedLimit - (settings.customOrdersThisMonth || 0));
  const monthLabel = getCurrentMonthLabel();

  const handleSubmit = async (event) => {
    event.preventDefault();
    const ok = await onSave({
      customDispatchWorkingDays: parsedDispatch,
      customMonthlyOrderLimit: parsedLimit,
      customSlotsOverride: parsedOverride,
      storePaused: isStorePaused,
      storeReopenDate: reopenDate,
    });

    if (ok) {
      setDraft({
        dirty: false,
        dispatchDays: String(parsedDispatch),
        monthlyLimit: String(parsedLimit),
        useOverride,
        slotsOverride: parsedOverride !== null ? String(parsedOverride) : String(previewRemaining),
        reopenDate,
      });
    }
  };

  const handleQuickPauseToggle = async () => {
    const nextPaused = !isStorePaused;
    if (nextPaused) {
      const confirmed = window.confirm(
        "Pause the storefront? Visitors will see the paused workshop notice and checkout will be blocked until you unpause.",
      );
      if (!confirmed) return;
    }

    await onSave({ storePaused: nextPaused });
  };

  return (
    <section className="admin-panel admin-studio-capacity-panel" aria-label="Custom order capacity and dispatch settings">
      <div className="admin-studio-capacity-head">
        <div className="admin-studio-capacity-title">
          <span className="admin-studio-capacity-icon" aria-hidden="true">
            <LuSparkles />
          </span>
          <div>
            <h2>Studio Status, Dispatch &amp; Monthly Capacity</h2>
            <p>
              Control whether the storefront is accepting orders, custom dispatch timing, and monthly custom order slots.
            </p>
          </div>
        </div>

        <div className="admin-studio-live-pills">
          <span className={`admin-studio-pill ${isStorePaused ? "is-paused" : "is-open"}`}>
            <i className="admin-studio-dot" aria-hidden="true" />
            <span>{isStorePaused ? "Store Paused" : "Store Live"}</span>
          </span>
          <span className="admin-studio-pill">
            <LuClock3 aria-hidden="true" />
            <span>Dispatch: {formatWorkingDaysLabel(parsedDispatch)}</span>
          </span>
          <span className={`admin-studio-pill ${previewRemaining > 0 ? "is-open" : "is-full"}`}>
            <LuCalendarCheck aria-hidden="true" />
            <span>
              {previewRemaining} slot{previewRemaining === 1 ? "" : "s"} open in {monthLabel}
            </span>
          </span>
        </div>
      </div>

      <form className="admin-studio-capacity-form" onSubmit={handleSubmit}>
        <div className={`admin-studio-field-group admin-studio-store-status-card ${isStorePaused ? "is-paused" : ""}`}>
          <div className="admin-studio-store-status-head">
            <div>
              <label>Storefront Availability</label>
              <small>
                {isStorePaused
                  ? "Shoppers currently see the paused workshop page. Existing customers can still view orders in Profile."
                  : "Storefront, product pages, cart, and checkout are live for shoppers."}
              </small>
            </div>
            <button
              type="button"
              className={`admin-store-pause-toggle-btn ${isStorePaused ? "is-resume" : "is-pause"}`}
              onClick={handleQuickPauseToggle}
              disabled={saving}
            >
              {isStorePaused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
              <span>{isStorePaused ? "Unpause Store (Go Live)" : "Pause Store"}</span>
            </button>
          </div>

          <div className="admin-studio-reopen-row">
            <label htmlFor={reopenDateInputId}>Reopen message / date (shown when paused)</label>
            <input
              id={reopenDateInputId}
              type="text"
              maxLength={120}
              value={reopenDate}
              onChange={(event) => updateDraft({ reopenDate: event.target.value })}
              placeholder="e.g. December 25th or soon"
            />
          </div>
        </div>
        <div className="admin-studio-field-group">
          <label htmlFor={dispatchInputId}>
            Custom Dispatch Time (Working Days)
          </label>
          <div className="admin-studio-dispatch-row">
            <input
              id={dispatchInputId}
              type="number"
              min="1"
              max="60"
              step="1"
              value={dispatchDays}
              onChange={(event) => updateDraft({ dispatchDays: event.target.value })}
            />
            <div className="admin-preset-chips" role="group" aria-label="Dispatch working day presets">
              {DISPATCH_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  className={`admin-preset-chip ${Number(dispatchDays) === preset.days ? "is-active" : ""}`}
                  onClick={() => updateDraft({ dispatchDays: String(preset.days) })}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <small>Adjust up or down anytime based on current workshop order volume.</small>
        </div>

        <div className="admin-studio-field-group">
          <label htmlFor={capacityInputId}>
            Monthly Custom Order Capacity ({monthLabel})
          </label>
          <div className="admin-studio-capacity-inputs">
            <input
              id={capacityInputId}
              type="number"
              min="0"
              max="1000"
              step="1"
              value={monthlyLimit}
              onChange={(event) => updateDraft({ monthlyLimit: event.target.value })}
            />
            <span className="admin-studio-booked-chip">
              {settings.customOrdersThisMonth || 0} booked this month
            </span>
          </div>
          <div className="admin-studio-override-row">
            <label className="admin-check">
              <input
                type="checkbox"
                checked={useOverride}
                onChange={(event) => {
                  const checked = event.target.checked;
                  updateDraft({
                    useOverride: checked,
                    slotsOverride: checked && !slotsOverride
                      ? String(Math.max(0, parsedLimit - (settings.customOrdersThisMonth || 0)))
                      : slotsOverride,
                  });
                }}
              />
              <span>Override remaining slots manually</span>
            </label>
            {useOverride && (
              <div className="admin-studio-override-input">
                <label htmlFor={overrideInputId} className="visually-hidden">
                  Remaining custom order slots this month
                </label>
                <input
                  id={overrideInputId}
                  type="number"
                  min="0"
                  max="1000"
                  step="1"
                  value={slotsOverride}
                  onChange={(event) => updateDraft({ slotsOverride: event.target.value })}
                />
                <span>slots left</span>
              </div>
            )}
          </div>
        </div>

        <div className="admin-studio-capacity-actions">
          <button type="submit" className="primary" disabled={saving}>
            <LuCheck aria-hidden="true" />
            <span>{saving ? "Saving..." : "Save Studio Settings"}</span>
          </button>
          {draft.dirty && !saving && (
            <span className="admin-studio-unsaved-badge">Unsaved changes</span>
          )}
          {statusMessage && <span className="admin-form-success" role="status">{statusMessage}</span>}
          {errorMessage && <span className="admin-form-error text-error" role="alert">{errorMessage}</span>}
          {settings.isFallback && !errorMessage && (
            <small className="admin-studio-fallback-note">
              Using default 5 working days / 20 monthly slots until the latest Supabase migration is applied.
            </small>
          )}
        </div>
      </form>
    </section>
  );
}

function ProductFormModal({
  open,
  form,
  mode,
  categoryOptions,
  addOnSuggestions,
  storeSettings,
  onClose,
  onProductChange,
  onCategoryToggle,
  onCustomCategoryChange,
  onAddCustomCategory,
  onRemoveCategory,
  onDescriptionImageUpload,
  onAddAddOn,
  onAddPresetAddOn,
  onChangeAddOn,
  onUploadAddOnPreview,
  onRemoveAddOn,
  onVariantChange,
  onVariantImageChange,
  onVariantImageUpload,
  onVariantImagePromote,
  onAddVariantImage,
  onRemoveVariantImage,
  onAddVariant,
  onRemoveVariant,
  onSubmit,
  uploadingImageKey,
  saving,
  error,
}) {
  const dialogRef = useRef(null);
  const pointerDownOutsideRef = useRef(false);
  const headingId = useId();
  const nameInputId = useId();
  const descInputId = useId();
  const customCategoryInputId = useId();
  const [showUrlInputs, setShowUrlInputs] = useState(false);

  const isBusy = saving || Boolean(uploadingImageKey);
  const visibleCategoryOptions = useMemo(
    () => mergeCategoryOptions(categoryOptions, form.categories),
    [categoryOptions, form.categories],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isPointerOutsideDialog = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const previewImage = useMemo(() => {
    for (const variant of form.variants) {
      const firstUrl = variant.image_urls.find((url) => Boolean(url?.trim()));
      if (firstUrl) return firstUrl;
    }
    return PRODUCT_PLACEHOLDER_IMAGE;
  }, [form.variants]);

  const previewPrice = useMemo(() => {
    const prices = form.variants
      .map((variant) => {
        const regular = Number(variant.price);
        const discount = Number(variant.discount_price);
        if (Number.isFinite(discount) && discount > 0 && Number.isFinite(regular) && discount < regular) {
          return discount;
        }
        if (Number.isFinite(regular) && regular > 0) return regular;
        return null;
      })
      .filter((val) => val !== null);
    return prices.length ? Math.min(...prices) : 0;
  }, [form.variants]);

  const previewIsCustom = Boolean(
    form.is_custom ||
    form.categories.some((cat) => cat.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou")),
  );

  const readinessChecks = [
    { label: "Product name added", ok: Boolean(form.name.trim()) },
    { label: "At least 1 category", ok: form.categories.length > 0 },
    { label: "Valid variant price", ok: form.variants.some((v) => Number(v.price) > 0) },
    { label: "At least 1 photo", ok: previewImage !== PRODUCT_PLACEHOLDER_IMAGE },
  ];

  return (
    <dialog
      ref={dialogRef}
      className="admin-order-dialog admin-product-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        if (isBusy) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
      onPointerDown={(event) => {
        if (!dialogRef.current) return;
        pointerDownOutsideRef.current = isPointerOutsideDialog(event, dialogRef.current);
      }}
      onPointerUp={(event) => {
        if (!dialogRef.current) return;
        const upOutside = isPointerOutsideDialog(event, dialogRef.current);
        if (pointerDownOutsideRef.current && upOutside && !isBusy) {
          onClose();
        }
        pointerDownOutsideRef.current = false;
      }}
    >
      <form className="admin-product-modal-shell" onSubmit={onSubmit} noValidate>
        <header className="admin-product-modal-header">
          <div>
            <h1 id={headingId}>{mode === "edit" ? "Edit Product" : "Add New Product"}</h1>
            <p>Configure product type, pricing, photos, and personalization in one place.</p>
          </div>
          <button
            type="button"
            className="admin-dialog-close-btn"
            aria-label="Close product form"
            onClick={onClose}
            disabled={isBusy}
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        <div className="admin-product-modal-layout">
          <div className="admin-product-form-col">
            {/* Step 1: Product Fulfillment Type */}
            <fieldset className="admin-dialog-section">
              <legend>1. Product Type</legend>
              <div className="admin-product-type-grid">
                <div className="admin-product-type-option">
                  <input
                    id="productTypeStandard"
                    type="radio"
                    name="productFulfillmentType"
                    checked={!form.is_custom}
                    onChange={() => onProductChange("is_custom", false)}
                  />
                  <label htmlFor="productTypeStandard">
                    <LuPackage aria-hidden="true" />
                    <div>
                      <strong>Ready-to-Ship (In Stock)</strong>
                      <span>Tracks per-variant inventory counts and marks items out of stock at 0.</span>
                    </div>
                  </label>
                </div>

                <div className="admin-product-type-option">
                  <input
                    id="productTypeCustom"
                    type="radio"
                    name="productFulfillmentType"
                    checked={form.is_custom}
                    onChange={() => onProductChange("is_custom", true)}
                  />
                  <label htmlFor="productTypeCustom">
                    <LuSparkles aria-hidden="true" />
                    <div>
                      <strong>Custom / Made on Order</strong>
                      <span>
                        Shows {storeSettings.remainingSlots} monthly slots &amp;{" "}
                        {formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)} dispatch, plus photo upload &amp; WhatsApp preview.
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </fieldset>

            {/* Step 2: Basic Details & Categories */}
            <fieldset className="admin-dialog-section">
              <legend>2. Details &amp; Categories</legend>

              <div className="admin-field">
                <label htmlFor={nameInputId}>Product name *</label>
                <input
                  id={nameInputId}
                  type="text"
                  value={form.name}
                  placeholder="e.g. Custom Chibi Couple Figurine"
                  onChange={(event) => onProductChange("name", event.target.value)}
                  required
                />
                <small className="admin-field-help">
                  Store link preview: <code>/product/{slugPreview(form.name)}</code>
                </small>
              </div>

              <div className="admin-field">
                <label>Categories (click to toggle)</label>
                <div className="admin-category-chip-grid" role="group" aria-label="Product categories">
                  {visibleCategoryOptions.map((category) => {
                    const selected = hasCategory(form.categories, category);
                    return (
                      <button
                        key={category}
                        type="button"
                        className={`admin-cat-chip ${selected ? "is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => onCategoryToggle(category)}
                      >
                        {selected && <LuCheck aria-hidden="true" />}
                        <span>{category}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="admin-custom-category-inline">
                  <label htmlFor={customCategoryInputId} className="visually-hidden">
                    New custom category
                  </label>
                  <input
                    id={customCategoryInputId}
                    type="text"
                    value={form.customCategory}
                    onChange={(event) => onCustomCategoryChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        onAddCustomCategory();
                      }
                    }}
                    placeholder="Add a new category..."
                  />
                  <button type="button" onClick={onAddCustomCategory}>
                    <LuPlus aria-hidden="true" />
                    <span>Add Category</span>
                  </button>
                </div>

                {form.categories.some((cat) => cat.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou")) && !form.is_custom && (
                  <small className="admin-field-help" style={{ color: "#b45309" }}>
                    Note: Products in &ldquo;Made Just for You&rdquo; are automatically treated as Made on Order when saved.
                  </small>
                )}

                {form.categories.length > 0 && (
                  <div className="admin-category-tags" aria-label="Selected categories">
                    {form.categories.map((category) => (
                      <button
                        type="button"
                        key={category}
                        onClick={() => onRemoveCategory(category)}
                        title={`Remove ${category}`}
                      >
                        <span>{category}</span>
                        <LuX aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="admin-field">
                <label>Visibility &amp; Storefront Badges</label>
                <div className="admin-checkbox-grid">
                  {[
                    ["is_active", "Visible in Shop"],
                    ["is_featured", "Featured"],
                    ["is_best_seller", "Best Seller"],
                    ["is_new_arrival", "New Arrival"],
                  ].map(([key, label]) => (
                    <label className={`admin-check ${form[key] ? "is-checked" : ""}`} key={key}>
                      <input
                        type="checkbox"
                        checked={form[key]}
                        onChange={(event) => onProductChange(key, event.target.checked)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>

            {/* Step 3: Description */}
            <fieldset className="admin-dialog-section">
              <legend>3. Product Description</legend>
              <div className="admin-field">
                <label htmlFor={descInputId}>Story, dimensions &amp; care details</label>
                <RichTextEditor
                  id={descInputId}
                  value={form.description}
                  onChange={(value) => onProductChange("description", value)}
                  onImageUpload={onDescriptionImageUpload}
                  isImageUploading={uploadingImageKey === "description"}
                />
              </div>
            </fieldset>

            {/* Step 4: Personalization & Add-ons */}
            <fieldset className="admin-dialog-section">
              <div className="admin-dialog-section-head">
                <legend>4. Personalization &amp; Add-ons</legend>
                <button type="button" className="admin-chip-add-btn" onClick={onAddAddOn} disabled={isBusy}>
                  <LuPlus aria-hidden="true" />
                  <span>Add Option</span>
                </button>
              </div>
              <p className="admin-section-sub">
                Add, edit, or delete optional extras shoppers can pick on the product page (e.g. name plates, gift boxes, bases, accessories).
              </p>

              {addOnSuggestions.length > 0 && (
                <div className="admin-addon-presets">
                  <span>Quick add:</span>
                  {addOnSuggestions.map((preset) => {
                    const alreadyAdded = form.add_ons.some(
                      (item) => (
                        (preset.id && item.id === preset.id) ||
                        item.label.trim().toLowerCase() === preset.label.trim().toLowerCase()
                      ),
                    );
                    const priceText = Number(preset.price || 0) > 0
                      ? `+₹${(Number(preset.price) / 100).toLocaleString("en-IN")}`
                      : "Free";

                    return (
                      <button
                        key={`${preset.id}-${preset.label}`}
                        type="button"
                        className={`admin-addon-preset-btn ${alreadyAdded ? "is-added" : ""}`}
                        disabled={alreadyAdded || isBusy}
                        onClick={() => onAddPresetAddOn(preset)}
                      >
                        {alreadyAdded ? <LuCheck aria-hidden="true" /> : <LuPlus aria-hidden="true" />}
                        <span>{preset.label} ({priceText})</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {form.add_ons.length === 0 ? (
                <p className="admin-addon-empty">
                  No add-ons added yet. Click <strong>Add Option</strong> or choose a quick-add preset above.
                </p>
              ) : (
                <div className="admin-addon-list">
                  {form.add_ons.map((addon, addonIndex) => (
                    <div className="admin-addon-card" key={addon.id ? `${addon.id}-${addonIndex}` : addonIndex}>
                      <div className="admin-addon-card-grid">
                        <div className="admin-field">
                          <label htmlFor={`addonLabel-${addonIndex}`}>Option label *</label>
                          <input
                            id={`addonLabel-${addonIndex}`}
                            type="text"
                            maxLength={80}
                            placeholder="e.g. Add name plate, LED display case"
                            value={addon.label}
                            onChange={(event) => onChangeAddOn(addonIndex, "label", event.target.value)}
                            required
                          />
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`addonPrice-${addonIndex}`}>Extra price (₹ · 0 = Free)</label>
                          <input
                            id={`addonPrice-${addonIndex}`}
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={addon.priceRupees}
                            onChange={(event) => onChangeAddOn(addonIndex, "priceRupees", event.target.value)}
                          />
                        </div>

                        <button
                          type="button"
                          className="admin-dialog-remove-btn admin-addon-remove"
                          aria-label={`Delete add-on ${addon.label || addonIndex + 1}`}
                          disabled={isBusy}
                          onClick={() => onRemoveAddOn(addonIndex)}
                          title="Delete add-on"
                        >
                          <LuTrash2 aria-hidden="true" />
                        </button>
                      </div>

                      <div className="admin-field">
                        <label htmlFor={`addonDescription-${addonIndex}`}>Short description (optional)</label>
                        <input
                          id={`addonDescription-${addonIndex}`}
                          type="text"
                          maxLength={160}
                          placeholder="e.g. A custom 5 cm mini figurine of your pet crafted alongside your main figure."
                          value={addon.description || ""}
                          onChange={(event) => onChangeAddOn(addonIndex, "description", event.target.value)}
                        />
                      </div>

                      <div className="admin-addon-card-options">
                        <label className={`admin-check admin-check-compact ${addon.requires_text ? "is-checked" : ""}`}>
                          <input
                            type="checkbox"
                            checked={addon.requires_text}
                            onChange={(event) => onChangeAddOn(addonIndex, "requires_text", event.target.checked)}
                          />
                          <span>Ask shopper for custom text</span>
                        </label>

                        {addon.requires_text && (
                          <div className="admin-addon-text-prompt">
                            <label htmlFor={`addonTextLabel-${addonIndex}`} className="visually-hidden">
                              Text field prompt
                            </label>
                            <input
                              id={`addonTextLabel-${addonIndex}`}
                              type="text"
                              maxLength={60}
                              value={addon.text_label}
                              placeholder="Text input prompt (e.g. Name plate text)"
                              onChange={(event) => onChangeAddOn(addonIndex, "text_label", event.target.value)}
                            />
                          </div>
                        )}
                      </div>

                      <div className="admin-addon-card-options">
                        <label className={`admin-check admin-check-compact ${addon.requires_image ? "is-checked" : ""}`}>
                          <input
                            type="checkbox"
                            checked={Boolean(addon.requires_image)}
                            onChange={(event) => onChangeAddOn(addonIndex, "requires_image", event.target.checked)}
                          />
                          <span>Ask shopper for a reference photo</span>
                        </label>

                        {addon.requires_image && (
                          <div className="admin-addon-text-prompt">
                            <label htmlFor={`addonImageLabel-${addonIndex}`} className="visually-hidden">
                              Photo upload prompt
                            </label>
                            <input
                              id={`addonImageLabel-${addonIndex}`}
                              type="text"
                              maxLength={60}
                              value={addon.image_label || ""}
                              placeholder="Photo upload prompt (e.g. Upload your pet's photo)"
                              onChange={(event) => onChangeAddOn(addonIndex, "image_label", event.target.value)}
                            />
                          </div>
                        )}
                      </div>

                      <div className="admin-field">
                        <label htmlFor={`addonPreviewUrl-${addonIndex}`}>Preview image (optional)</label>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                          {addon.preview_image_url && (
                            <img
                              src={addon.preview_image_url}
                              alt=""
                              style={{ width: "2.75rem", height: "2.75rem", borderRadius: "0.5rem", objectFit: "cover", border: "1px solid #ecc0cf" }}
                            />
                          )}
                          <input
                            id={`addonPreviewUrl-${addonIndex}`}
                            type="url"
                            style={{ flex: "1 1 12rem", minWidth: 0 }}
                            placeholder="https://... or upload a sample image"
                            value={addon.preview_image_url || ""}
                            onChange={(event) => onChangeAddOn(addonIndex, "preview_image_url", event.target.value)}
                          />
                          <label
                            className={`admin-file-upload-button is-compact ${uploadingImageKey === `addon-${addonIndex}` ? "is-disabled" : ""}`}
                            title="Upload add-on preview image"
                            aria-disabled={isBusy}
                          >
                            <input
                              type="file"
                              accept={SITE_ASSET_IMAGE_ACCEPT}
                              disabled={isBusy}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) onUploadAddOnPreview?.(addonIndex, file);
                              }}
                            />
                            <LuUpload aria-hidden="true" />
                            <span>{uploadingImageKey === `addon-${addonIndex}` ? "Uploading..." : addon.preview_image_url ? "Replace" : "Upload"}</span>
                          </label>
                          {addon.preview_image_url && (
                            <button
                              type="button"
                              className="admin-dialog-remove-btn"
                              aria-label="Remove add-on preview image"
                              onClick={() => onChangeAddOn(addonIndex, "preview_image_url", "")}
                              disabled={isBusy}
                            >
                              <LuX aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>

            {/* Step 5: Variants, Pricing & Photos */}
            <fieldset className="admin-dialog-section">
              <div className="admin-dialog-section-head">
                <legend>5. Variants, Pricing &amp; Photos</legend>
                <button type="button" className="admin-chip-add-btn" onClick={onAddVariant} disabled={isBusy}>
                  <LuPlus aria-hidden="true" />
                  <span>Add Variant</span>
                </button>
              </div>

              <div className="admin-variant-list">
                {form.variants.map((variant, index) => {
                  const regularCents = rupeesToCents(variant.price);
                  const discountCents = variant.discount_price === "" ? null : rupeesToCents(variant.discount_price);
                  const discountPct = Number.isFinite(regularCents) && Number.isFinite(discountCents)
                    ? getVariantDiscountPercent({ price: regularCents, discount_price: discountCents })
                    : 0;

                  return (
                    <div className="admin-variant-card-v2" key={index}>
                      <div className="admin-variant-card-header">
                        <div className="admin-variant-title-group">
                          <strong>Variant {index + 1}</strong>
                          <label className="admin-check admin-check-compact">
                            <input
                              type="checkbox"
                              checked={variant.is_active}
                              onChange={(event) => onVariantChange(index, "is_active", event.target.checked)}
                            />
                            <span>Active</span>
                          </label>
                        </div>

                        {form.variants.length > 1 && (
                          <button
                            type="button"
                            className="admin-dialog-remove-btn"
                            aria-label={`Remove variant ${index + 1}`}
                            disabled={isBusy}
                            onClick={() => onRemoveVariant(index)}
                          >
                            <LuTrash2 aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="admin-variant-presets">
                        {VARIANT_NAME_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={variant.name.toLowerCase() === preset.toLowerCase() ? "is-active" : ""}
                            onClick={() => onVariantChange(index, "name", preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div className={`admin-variant-fields-grid ${previewIsCustom ? "is-custom" : ""}`}>
                        <div className="admin-field">
                          <label htmlFor={`variantName-${index}`}>Size / Edition name</label>
                          <input
                            id={`variantName-${index}`}
                            type="text"
                            placeholder="Standard / Small / Couple"
                            value={variant.name}
                            onChange={(event) => onVariantChange(index, "name", event.target.value)}
                          />
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`variantPrice-${index}`}>Price (₹) *</label>
                          <input
                            id={`variantPrice-${index}`}
                            type="number"
                            min="1"
                            step="0.01"
                            placeholder="499"
                            value={variant.price}
                            onChange={(event) => onVariantChange(index, "price", event.target.value)}
                            required
                          />
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`variantDiscount-${index}`}>
                            Sale price (₹)
                            {discountPct > 0 && <em className="admin-discount-tag">{discountPct}% off</em>}
                          </label>
                          <input
                            id={`variantDiscount-${index}`}
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Optional"
                            value={variant.discount_price}
                            onChange={(event) => onVariantChange(index, "discount_price", event.target.value)}
                          />
                        </div>

                        {!previewIsCustom ? (
                          <div className="admin-field">
                            <label htmlFor={`variantStock-${index}`}>Stock count</label>
                            <input
                              id={`variantStock-${index}`}
                              type="number"
                              min="0"
                              step="1"
                              value={variant.stock}
                              onChange={(event) => onVariantChange(index, "stock", event.target.value)}
                            />
                          </div>
                        ) : (
                          <div className="admin-custom-variant-capacity-note">
                            <LuCalendarCheck aria-hidden="true" />
                            <span>Uses monthly capacity ({storeSettings.remainingSlots} open)</span>
                          </div>
                        )}
                      </div>

                      <div className="admin-variant-photos-block">
                        <div className="admin-variant-images-heading">
                          <label>Photos ({variant.image_urls.filter((u) => u.trim()).length}/5)</label>
                          <div className="admin-variant-photo-tools">
                            <button
                              type="button"
                              className="admin-link-toggle-btn"
                              onClick={() => setShowUrlInputs((prev) => !prev)}
                            >
                              {showUrlInputs ? "Hide URL fields" : "Paste image URLs"}
                            </button>
                            <button
                              type="button"
                              className="admin-chip-add-btn"
                              onClick={() => onAddVariantImage(index)}
                              disabled={isBusy || variant.image_urls.length >= 5}
                            >
                              <LuImagePlus aria-hidden="true" />
                              <span>Add Slot</span>
                            </button>
                          </div>
                        </div>

                        <div className="admin-photo-slot-grid">
                          {variant.image_urls.map((imageUrl, imageIndex) => {
                            const uploadKey = `${index}-${imageIndex}`;
                            const isUploadingImage = uploadingImageKey === uploadKey;

                            return (
                              <div className="admin-photo-slot-card" key={imageIndex}>
                                <div className="admin-photo-slot-thumb">
                                  {imageUrl ? (
                                    <img src={imageUrl} alt="" loading="lazy" />
                                  ) : (
                                    <div className="admin-photo-slot-empty">
                                      <LuImagePlus aria-hidden="true" />
                                      <span>Slot {imageIndex + 1}</span>
                                    </div>
                                  )}
                                  {imageIndex === 0 && (
                                    <span className="admin-photo-primary-badge">Main</span>
                                  )}
                                </div>

                                <div className="admin-photo-slot-controls">
                                  <label
                                    className={`admin-file-upload-button is-compact ${isUploadingImage ? "is-disabled" : ""}`}
                                    aria-disabled={isBusy}
                                  >
                                    <input
                                      type="file"
                                      accept={SITE_ASSET_IMAGE_ACCEPT}
                                      disabled={isBusy}
                                      onChange={async (event) => {
                                        await onVariantImageUpload(index, imageIndex, event.target.files?.[0]);
                                        event.target.value = "";
                                      }}
                                    />
                                    <LuUpload aria-hidden="true" />
                                    <span>{isUploadingImage ? "Uploading..." : imageUrl ? "Replace" : "Upload"}</span>
                                  </label>

                                  <div className="admin-photo-slot-mini-actions">
                                    {imageIndex > 0 && imageUrl && (
                                      <button
                                        type="button"
                                        title="Make primary photo"
                                        onClick={() => onVariantImagePromote(index, imageIndex)}
                                        disabled={isBusy}
                                      >
                                        <LuStar aria-hidden="true" />
                                      </button>
                                    )}
                                    {variant.image_urls.length > 1 && (
                                      <button
                                        type="button"
                                        aria-label={`Remove photo slot ${imageIndex + 1}`}
                                        onClick={() => onRemoveVariantImage(index, imageIndex)}
                                        disabled={isBusy}
                                      >
                                        <LuTrash2 aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {(showUrlInputs || (!imageUrl && imageIndex === 0)) && (
                                  <input
                                    id={`variantImage-${index}-${imageIndex}`}
                                    type="url"
                                    className="admin-photo-url-input"
                                    value={imageUrl}
                                    placeholder="Or paste image URL"
                                    onChange={(event) => onVariantImageChange(index, imageIndex, event.target.value)}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <small className="admin-field-help">
                          Uploaded photos auto-convert to crisp WebP. Slot 1 is shown as the main storefront thumbnail.
                        </small>
                      </div>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Right Sticky Preview Column */}
          <aside className="admin-product-preview-col" aria-label="Live storefront preview">
            <div className="admin-preview-card-box">
              <span className="admin-preview-kicker">Storefront Preview</span>
              <div className="admin-preview-product-card">
                <div className="admin-preview-img-wrap">
                  <img src={previewImage} alt={form.name || "Product preview"} />
                  {previewIsCustom && <span className="admin-preview-badge">Made on Order</span>}
                </div>
                <small>{form.categories.length ? form.categories.join(", ") : "Category"}</small>
                <strong>{form.name.trim() || "Untitled Figurine"}</strong>
                <em>{previewPrice > 0 ? `₹${previewPrice.toLocaleString("en-IN")}` : "₹0"}</em>
                <div className={`admin-preview-availability ${previewIsCustom ? "is-custom" : ""}`}>
                  {previewIsCustom ? (
                    <>
                      <span>{storeSettings.remainingSlots} orders open this month</span>
                      <span>Dispatches in {formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)}</span>
                    </>
                  ) : (
                    <span>
                      {Number(form.variants[0]?.stock || 0) > 0
                        ? `${form.variants[0]?.stock} left in stock`
                        : "Out of stock"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="admin-preview-card-box">
              <span className="admin-preview-kicker">Listing Checklist</span>
              <ul className="admin-checklist">
                {readinessChecks.map((item) => (
                  <li key={item.label} className={item.ok ? "is-done" : ""}>
                    <LuCheck aria-hidden="true" />
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>

        <footer className="admin-product-modal-footer">
          <div className="admin-product-footer-status">
            {error && <p className="admin-form-error text-error" role="alert">{error}</p>}
          </div>
          <div className="admin-dialog-actions">
            <button type="button" className="secondary" onClick={onClose} disabled={isBusy}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={isBusy}>
              {saving
                ? "Saving..."
                : uploadingImageKey
                  ? "Uploading photo..."
                  : mode === "edit"
                    ? "Save Changes"
                    : "Create Product"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}

function ProductsPage() {
  const [products, setProducts] = useState([]);
  const storeSettings = useStoreSettings();
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [viewMode, setViewMode] = useState("grid");
  const [modalMode, setModalMode] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(createBlankProductForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploadingImageKey, setUploadingImageKey] = useState("");
  const [togglingProductId, setTogglingProductId] = useState("");

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [productsResult] = await Promise.all([
        withRequestTimeout(supabase
          .from("products")
          .select(`
            *,
            product_variants (
              *
            )
          `)
          .order("created_at", { ascending: false })),
        fetchStoreSettings({ forceRefresh: true }).catch(() => null),
      ]);

      if (productsResult.error) {
        console.error("Admin products fetch error:", productsResult.error);
        setError(productsResult.error.message);
        setProducts([]);
      } else {
        setProducts(productsResult.data || []);
      }
    } catch (fetchError) {
      console.error("Admin products fetch error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Products are taking too long to load. Please refresh in a moment."
          : fetchError.message,
      );
      setProducts([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(fetchProducts, 0);
    return () => window.clearTimeout(timer);
  }, [fetchProducts]);

  const handleSaveStudioSettings = async (nextValues) => {
    setSavingSettings(true);
    setSettingsMessage("");
    setSettingsError("");

    try {
      await updateStoreSettings(nextValues);
      setSettingsMessage("Studio dispatch & capacity settings saved.");
      return true;
    } catch (saveError) {
      console.error("Store settings save error:", saveError);
      setSettingsError(
        saveError?.message?.includes("store_settings")
          ? "Apply the latest store_settings SQL migration in Supabase to persist changes."
          : saveError.message || "Could not save studio settings.",
      );
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  const categoryOptions = useMemo(() => (
    mergeCategoryOptions(
      PRODUCT_CATEGORY_OPTIONS,
      products.flatMap((product) => (
        mergeCategoryOptions(
          parseListField(product.categories),
          parseListField(product.category),
        )
      )),
    )
  ), [products]);

  const addOnSuggestions = useMemo(() => {
    const byKey = new Map();

    for (const preset of STANDARD_ADD_ON_PRESETS) {
      byKey.set(preset.label.toLowerCase(), preset);
    }

    for (const product of products) {
      for (const addon of getProductAddOns(product)) {
        const key = addon.label.toLowerCase();
        if (!byKey.has(key)) {
          byKey.set(key, addon);
        }
      }
    }

    return Array.from(byKey.values());
  }, [products]);

  const catalogStats = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let custom = 0;
    let standard = 0;
    let lowStock = 0;

    for (const product of products) {
      const isInactive = product.is_active === false;
      if (isInactive) inactive += 1;
      else active += 1;

      const customFlag = isCustomProduct(product);
      if (customFlag) custom += 1;
      else {
        standard += 1;
        const activeVariants = (product.product_variants || []).filter((v) => v.is_active !== false);
        if (!isInactive && activeVariants.some((v) => Number(v.stock ?? 0) <= 3)) {
          lowStock += 1;
        }
      }
    }

    return {
      total: products.length,
      active,
      inactive,
      custom,
      standard,
      lowStock,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const filtered = products.filter((product) => {
      const isInactive = product.is_active === false;
      const customFlag = isCustomProduct(product);
      const categories = parseListField(product.categories || product.category);

      if (statusFilter === "active" && isInactive) return false;
      if (statusFilter === "inactive" && !isInactive) return false;
      if (statusFilter === "custom" && !customFlag) return false;
      if (statusFilter === "standard" && customFlag) return false;
      if (statusFilter === "low_stock") {
        if (customFlag || isInactive) return false;
        const activeVariants = (product.product_variants || []).filter((v) => v.is_active !== false);
        if (!activeVariants.some((v) => Number(v.stock ?? 0) <= 3)) return false;
      }

      if (categoryFilter !== "all" && !hasCategory(categories, categoryFilter)) {
        return false;
      }

      if (!normalizedQuery) return true;

      const description = stripRichText(product.description);
      const variantNames = (product.product_variants || []).map((v) => v.name).join(" ");

      return [product.name, categories.join(" "), description, variantNames]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(normalizedQuery));
    });

    if (sortBy === "name_asc") {
      return [...filtered].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }
    if (sortBy === "price_asc") {
      return [...filtered].sort((a, b) => (
        getLowestVariantPrice(a.product_variants) - getLowestVariantPrice(b.product_variants)
      ));
    }
    if (sortBy === "price_desc") {
      return [...filtered].sort((a, b) => (
        getLowestVariantPrice(b.product_variants) - getLowestVariantPrice(a.product_variants)
      ));
    }

    return filtered;
  }, [products, query, statusFilter, categoryFilter, sortBy]);

  const buildFormFromProduct = (product, { asDuplicate = false } = {}) => {
    const allVariants = product.product_variants || [];
    const sourceVariants = asDuplicate
      ? (allVariants.filter((variant) => variant.is_active !== false).length
        ? allVariants.filter((variant) => variant.is_active !== false)
        : allVariants)
      : allVariants;
    const variants = sourceVariants.length
      ? sourceVariants.map((variant) => ({
        id: asDuplicate ? undefined : variant.id,
        name: variant.name || "",
        price: centsToRupees(variant.price),
        discount_price: centsToRupees(variant.discount_price),
        stock: String(variant.stock ?? 5),
        image_urls: parseListField(variant.image_urls || variant.image_url).length
          ? parseListField(variant.image_urls || variant.image_url).slice(0, 5)
          : [""],
        is_active: variant.is_active ?? true,
      }))
      : [createBlankVariant()];

    return {
      name: asDuplicate ? `${product.name || "Product"} (Copy)` : (product.name || ""),
      categories: parseListField(product.categories || product.category),
      customCategory: "",
      description: product.description || "",
      is_custom: isCustomProduct(product),
      is_active: product.is_active ?? true,
      is_featured: product.is_featured ?? false,
      is_best_seller: product.is_best_seller ?? false,
      is_new_arrival: product.is_new_arrival ?? false,
      add_ons: getProductAddOns(product).map(toFormAddOn),
      variants,
    };
  };

  const openAddModal = () => {
    setForm(createBlankProductForm());
    setEditingProduct(null);
    setFormError("");
    setModalMode("add");
  };

  const openEditModal = (product) => {
    setForm(buildFormFromProduct(product, { asDuplicate: false }));
    setEditingProduct(product);
    setFormError("");
    setModalMode("edit");
  };

  const openDuplicateModal = (product) => {
    setForm(buildFormFromProduct(product, { asDuplicate: true }));
    setEditingProduct(null);
    setFormError("");
    setModalMode("add");
  };

  const closeModal = () => {
    if (saving || uploadingImageKey) return;

    setModalMode(null);
    setEditingProduct(null);
    setFormError("");
  };

  const handleProductChange = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const toggleCategory = (category) => {
    setForm((current) => {
      const exists = hasCategory(current.categories, category);

      return {
        ...current,
        categories: exists
          ? removeCategoryFromList(current.categories, category)
          : [...current.categories, category],
      };
    });
  };

  const addCustomCategory = () => {
    const category = normalizeListValue(form.customCategory);
    if (!category) return;

    setForm((current) => ({
      ...current,
      categories: hasCategory(current.categories, category)
        ? current.categories
        : [...current.categories, category],
      customCategory: "",
    }));
  };

  const removeCategory = (category) => {
    setForm((current) => ({
      ...current,
      categories: removeCategoryFromList(current.categories, category),
    }));
  };

  const addAddOn = () => {
    setForm((current) => ({
      ...current,
      add_ons: [...current.add_ons, createBlankAddOn()],
    }));
  };

  const addPresetAddOn = (preset) => {
    setForm((current) => {
      const exists = current.add_ons.some((item) => (
        (preset.id && item.id === preset.id) ||
        item.label.trim().toLowerCase() === preset.label.trim().toLowerCase()
      ));
      if (exists) return current;

      return {
        ...current,
        add_ons: [...current.add_ons, toFormAddOn(preset)],
      };
    });
  };

  const changeAddOn = (index, field, value) => {
    setForm((current) => ({
      ...current,
      add_ons: current.add_ons.map((addon, addonIndex) => (
        addonIndex === index ? { ...addon, [field]: value } : addon
      )),
    }));
  };

  const removeAddOn = (index) => {
    setForm((current) => ({
      ...current,
      add_ons: current.add_ons.filter((_, addonIndex) => addonIndex !== index),
    }));
  };

  const handleVariantChange = (index, field, value) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) => (
        variantIndex === index ? { ...variant, [field]: value } : variant
      )),
    }));
  };

  const handleVariantImageChange = (variantIndex, imageIndex, value) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, currentVariantIndex) => {
        if (currentVariantIndex !== variantIndex) return variant;

        return {
          ...variant,
          image_urls: variant.image_urls.map((imageUrl, currentImageIndex) => (
            currentImageIndex === imageIndex ? value : imageUrl
          )),
        };
      }),
    }));
  };

  const promoteVariantImage = (variantIndex, imageIndex) => {
    if (imageIndex <= 0) return;
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, currentVariantIndex) => {
        if (currentVariantIndex !== variantIndex) return variant;
        const urls = [...variant.image_urls];
        const [picked] = urls.splice(imageIndex, 1);
        urls.unshift(picked);
        return { ...variant, image_urls: urls };
      }),
    }));
  };

  const uploadVariantImage = async (variantIndex, imageIndex, file) => {
    if (!file) return;

    const uploadKey = `${variantIndex}-${imageIndex}`;
    setFormError("");
    setUploadingImageKey(uploadKey);

    try {
      const { publicUrl } = await uploadSiteAssetImage(file, PRODUCT_ASSETS_FOLDER);
      handleVariantImageChange(variantIndex, imageIndex, publicUrl);
    } catch (uploadError) {
      console.error("Product image upload error:", uploadError);
      setFormError(uploadError.message || "We could not upload that product image.");
    } finally {
      setUploadingImageKey("");
    }
  };

  const uploadAddOnPreviewImage = async (addonIndex, file) => {
    if (!file) return;

    const uploadKey = `addon-${addonIndex}`;
    setFormError("");
    setUploadingImageKey(uploadKey);

    try {
      const { publicUrl } = await uploadSiteAssetImage(file, ADDON_ASSETS_FOLDER);
      changeAddOn(addonIndex, "preview_image_url", publicUrl);
    } catch (uploadError) {
      console.error("Add-on preview upload error:", uploadError);
      setFormError(uploadError.message || "We could not upload that add-on preview image.");
    } finally {
      setUploadingImageKey("");
    }
  };

  const uploadDescriptionImage = async (file) => {
    if (!file) return "";

    setFormError("");
    setUploadingImageKey("description");

    try {
      const { publicUrl } = await uploadSiteAssetImage(file, PRODUCT_ASSETS_FOLDER);
      return publicUrl;
    } catch (uploadError) {
      console.error("Product description image upload error:", uploadError);
      setFormError(uploadError.message || "We could not upload that description image.");
      throw uploadError;
    } finally {
      setUploadingImageKey("");
    }
  };

  const addVariantImage = (variantIndex) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, currentVariantIndex) => (
        currentVariantIndex === variantIndex && variant.image_urls.length < 5
          ? { ...variant, image_urls: [...variant.image_urls, ""] }
          : variant
      )),
    }));
  };

  const removeVariantImage = (variantIndex, imageIndex) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, currentVariantIndex) => {
        if (currentVariantIndex !== variantIndex) return variant;

        const nextImages = variant.image_urls.filter((_, currentImageIndex) => (
          currentImageIndex !== imageIndex
        ));

        return {
          ...variant,
          image_urls: nextImages.length ? nextImages : [""],
        };
      }),
    }));
  };

  const addVariant = () => {
    setForm((current) => ({
      ...current,
      variants: [...current.variants, createBlankVariant()],
    }));
  };

  const removeVariant = (index) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.filter((_, variantIndex) => variantIndex !== index),
    }));
  };

  const saveProduct = async (event) => {
    event.preventDefault();
    setFormError("");

    const categories = form.categories.map(normalizeListValue).filter(Boolean);
    const effectiveIsCustom = Boolean(
      form.is_custom ||
      categories.some((cat) => cat.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou")),
    );

    const variants = form.variants.map((variant) => {
      const imageUrls = variant.image_urls
        .map(normalizeListValue)
        .filter(Boolean)
        .slice(0, 5);

      // Keep custom variant stock positive in DB so legacy checkout functions never treat made-on-order as 0-stock.
      const parsedStock = Math.max(0, Math.round(Number(variant.stock || 0)));

      return {
        id: variant.id,
        name: variant.name.trim() || null,
        price: rupeesToCents(variant.price),
        discount_price: variant.discount_price === "" ? null : rupeesToCents(variant.discount_price),
        stock: effectiveIsCustom ? Math.max(1, parsedStock || 100) : parsedStock,
        image_url: imageUrls[0] || null,
        image_urls: imageUrls,
        is_active: variant.is_active,
      };
    });

    if (!form.name.trim()) {
      setFormError("Product name is required.");
      return;
    }

    if (
      !variants.length ||
      variants.some((variant) => !Number.isFinite(variant.price) || variant.price <= 0)
    ) {
      setFormError("Every variant needs a valid price greater than zero.");
      return;
    }

    if (
      variants.some((variant) => (
        variant.discount_price !== null &&
        (!Number.isFinite(variant.discount_price) || variant.discount_price < 0)
      ))
    ) {
      setFormError("Discount prices must be valid non-negative numbers.");
      return;
    }

    if (
      variants.some((variant) => (
        variant.discount_price !== null &&
        variant.discount_price > 0 &&
        variant.discount_price >= variant.price
      ))
    ) {
      setFormError("Sale price must be lower than the regular price (or leave blank).");
      return;
    }

    const isSafeImageUrl = (url) => (
      (url.startsWith("/") && !url.startsWith("//")) ||
      /^https?:\/\//i.test(url)
    );
    if (variants.some((variant) => variant.image_urls.some((url) => !isSafeImageUrl(url)))) {
      setFormError("Image URLs must start with https://, http://, or /.");
      return;
    }

    const usedAddOnIds = new Set();
    const normalizedAddOns = [];

    for (let index = 0; index < form.add_ons.length; index += 1) {
      const rawAddon = form.add_ons[index];
      const label = String(rawAddon.label || "").trim();
      const priceCents = rawAddon.priceRupees === "" ? 0 : rupeesToCents(rawAddon.priceRupees);

      if (!label) {
        setFormError(`Add-on ${index + 1} needs a label (or delete the empty row).`);
        return;
      }

      if (!Number.isFinite(priceCents) || priceCents < 0) {
        setFormError(`Add-on "${label}" needs a valid non-negative price.`);
        return;
      }

      const baseId = rawAddon.id?.trim() || normalizeAddOnId(label, index);
      let uniqueId = baseId;
      let suffix = 2;
      while (usedAddOnIds.has(uniqueId)) {
        uniqueId = `${baseId}_${suffix}`;
        suffix += 1;
      }
      usedAddOnIds.add(uniqueId);

      const requiresText = Boolean(rawAddon.requires_text);
      const requiresImage = Boolean(rawAddon.requires_image);
      const previewImageUrl = String(rawAddon.preview_image_url || "").trim();
      if (previewImageUrl && !isSafeImageUrl(previewImageUrl)) {
        setFormError(`Add-on "${label}" preview image URL must start with https://, http://, or /.`);
        return;
      }
      normalizedAddOns.push({
        id: uniqueId,
        label: label.slice(0, 80),
        description: String(rawAddon.description || "").trim().slice(0, 160),
        price: priceCents,
        requires_text: requiresText,
        text_label: requiresText ? (String(rawAddon.text_label || "").trim().slice(0, 60) || `${label} text`) : "",
        text_placeholder: requiresText ? "Name or short message" : "",
        requires_image: requiresImage,
        image_label: requiresImage
          ? (String(rawAddon.image_label || "").trim().slice(0, 60) || `Upload photo for ${label}`.slice(0, 60))
          : "",
        image_placeholder: requiresImage
          ? (String(rawAddon.image_placeholder || "").trim().slice(0, 100) || "PNG, JPG, WEBP, or HEIC up to 15MB")
          : "",
        ...(previewImageUrl ? { preview_image_url: previewImageUrl } : {}),
      });
    }

    const legacyAddOnFlags = buildLegacyAddOnFlags(normalizedAddOns);

    setSaving(true);

    const productPayload = {
      name: form.name.trim(),
      category: categories[0] || null,
      categories,
      description: sanitizeRichText(form.description) || null,
      is_custom: effectiveIsCustom,
      is_active: form.is_active,
      is_featured: form.is_featured,
      is_best_seller: form.is_best_seller,
      is_new_arrival: form.is_new_arrival,
      add_ons: normalizedAddOns,
      ...legacyAddOnFlags,
    };

    const productRequest = editingProduct
      ? supabase
        .from("products")
        .update(productPayload)
        .eq("id", editingProduct.id)
        .select("id")
        .single()
      : supabase
        .from("products")
        .insert(productPayload)
        .select("id")
        .single();

    const { data: savedProduct, error: productSaveError } = await productRequest;

    if (productSaveError) {
      setFormError(productSaveError.message);
      setSaving(false);
      return;
    }

    if (editingProduct) {
      const originalVariantIds = (editingProduct.product_variants || [])
        .map((variant) => variant.id)
        .filter(Boolean);
      const savedVariantIds = variants
        .map((variant) => variant.id)
        .filter(Boolean);
      const removedVariantIds = originalVariantIds.filter((id) => !savedVariantIds.includes(id));

      if (removedVariantIds.length > 0) {
        const { error: removeError } = await supabase
          .from("product_variants")
          .update({ is_active: false })
          .eq("product_id", savedProduct.id)
          .in("id", removedVariantIds);

        if (removeError) {
          setFormError(removeError.message);
          setSaving(false);
          return;
        }
      }
    }

    for (const variant of variants) {
      const { id, ...variantPayload } = variant;
      if (id) {
        const { data: updatedVariant, error: variantError } = await supabase
          .from("product_variants")
          .update(variantPayload)
          .eq("id", id)
          .eq("product_id", savedProduct.id)
          .select("id")
          .maybeSingle();

        if (variantError) {
          setFormError(variantError.message);
          setSaving(false);
          return;
        }

        if (!updatedVariant) {
          setFormError("One variant could not be updated. Please refresh and try again.");
          setSaving(false);
          return;
        }

        continue;
      }

      const { error: variantError } = await supabase
        .from("product_variants")
        .insert({
          ...variantPayload,
          product_id: savedProduct.id,
        });

      if (variantError) {
        if (!editingProduct && savedProduct?.id) {
          await supabase.from("products").delete().eq("id", savedProduct.id);
        }
        setFormError(variantError.message);
        setSaving(false);
        return;
      }
    }

    invalidateCatalogCache();
    await fetchProducts();
    setSaving(false);
    setModalMode(null);
    setEditingProduct(null);
  };

  const hideProduct = async (product) => {
    setError("");
    setTogglingProductId(product.id);

    const { error: productError } = await supabase
      .from("products")
      .update({ is_active: false })
      .eq("id", product.id);

    if (productError) {
      setError(productError.message);
      setTogglingProductId("");
      return;
    }

    const { error: variantsError } = await supabase
      .from("product_variants")
      .update({ is_active: false })
      .eq("product_id", product.id);

    if (variantsError) {
      setError(variantsError.message);
      setTogglingProductId("");
      return;
    }

    invalidateCatalogCache();
    await fetchProducts();
    setTogglingProductId("");
  };

  const restoreProduct = async (product) => {
    setError("");
    setTogglingProductId(product.id);

    const { error: productError } = await supabase
      .from("products")
      .update({ is_active: true })
      .eq("id", product.id);

    if (productError) {
      setError(productError.message);
      setTogglingProductId("");
      return;
    }

    const hasActiveVariant = (product.product_variants || []).some((v) => v.is_active !== false);

    if (!hasActiveVariant && (product.product_variants || []).length > 0) {
      const { error: variantsError } = await supabase
        .from("product_variants")
        .update({ is_active: true })
        .eq("product_id", product.id);

      if (variantsError) {
        setError(variantsError.message);
        setTogglingProductId("");
        return;
      }
    }

    invalidateCatalogCache();
    await fetchProducts();
    setTogglingProductId("");
  };

  const quickFilterTabs = [
    { key: "all", label: "All", count: catalogStats.total },
    { key: "active", label: "Active", count: catalogStats.active },
    { key: "custom", label: "Custom · Made on Order", count: catalogStats.custom },
    { key: "standard", label: "Ready-to-Ship", count: catalogStats.standard },
    { key: "low_stock", label: "Low / Out of Stock", count: catalogStats.lowStock },
    { key: "inactive", label: "Hidden", count: catalogStats.inactive },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Catalog Studio"
        title="Products & Custom Capacity"
        description="Manage your chibi figurines, custom monthly slots, and production dispatch timeline."
        action={
          <button className="admin-add-product" type="button" onClick={openAddModal}>
            <LuPlus aria-hidden="true" />
            <span>Add Product</span>
          </button>
        }
      />

      <StudioCapacityPanel
        settings={storeSettings}
        onSave={handleSaveStudioSettings}
        saving={savingSettings}
        statusMessage={settingsMessage}
        errorMessage={settingsError}
      />

      <div className="admin-catalog-controls">
        <div className="admin-catalog-filter-pills" role="group" aria-label="Filter products by type or status">
          {quickFilterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`admin-catalog-pill ${statusFilter === tab.key ? "is-active" : ""}`}
              aria-pressed={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <strong>{tab.count}</strong>
            </button>
          ))}
        </div>

        <div className="admin-catalog-toolbar">
          <SearchField
            placeholder="Search products, categories, or variants..."
            value={query}
            onChange={setQuery}
          />

          <select
            className="admin-product-status-filter"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            className="admin-product-status-filter"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
            aria-label="Sort products"
          >
            <option value="newest">Newest first</option>
            <option value="name_asc">Name (A–Z)</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>

          <div className="admin-view-toggle" role="group" aria-label="Layout view">
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
              className={viewMode === "grid" ? "is-active" : ""}
              onClick={() => setViewMode("grid")}
            >
              <LuLayoutGrid aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Table view"
              aria-pressed={viewMode === "table"}
              className={viewMode === "table" ? "is-active" : ""}
              onClick={() => setViewMode("table")}
            >
              <LuList aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {loading && <p className="admin-status-message">Loading products...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && filteredProducts.length === 0 && (
        <div className="admin-empty-catalog">
          <p className="admin-status-message">No products match your current filters.</p>
          {(statusFilter !== "all" || categoryFilter !== "all" || query) && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setStatusFilter("all");
                setCategoryFilter("all");
                setQuery("");
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      )}

      {!loading && !error && filteredProducts.length > 0 && viewMode === "grid" && (
        <div className="admin-products-grid-v2">
          {filteredProducts.map((product) => {
            const isInactive = product.is_active === false;
            const customFlag = isCustomProduct(product);
            const allVariants = product.product_variants || [];
            const activeVariants = allVariants.filter((variant) => variant.is_active !== false);
            const displayVariants = activeVariants.length ? activeVariants : allVariants;
            const prices = displayVariants
              .map((v) => Number(getVariantDisplayPrice(v) || 0))
              .filter((p) => p > 0);
            const minPrice = prices.length ? Math.min(...prices) : 0;
            const maxPrice = prices.length ? Math.max(...prices) : 0;
            const totalStock = activeVariants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
            const fallbackVariant = displayVariants[0];
            const image = parseListField(fallbackVariant?.image_urls || fallbackVariant?.image_url)[0] || PRODUCT_PLACEHOLDER_IMAGE;
            const categories = parseListField(product.categories || product.category);
            const storefrontPath = `/product/${product.slug || product.id}`;
            const isToggling = togglingProductId === product.id;

            return (
              <article className={`admin-product-card-v2 ${isInactive ? "is-inactive" : ""}`} key={product.id}>
                <div className="admin-product-card-media">
                  <img src={image} alt={product.name} loading="lazy" />
                  <div className="admin-product-card-badges">
                    {customFlag ? (
                      <span className="admin-pbadge is-custom">Made on Order</span>
                    ) : (
                      <span className={`admin-pbadge ${totalStock > 3 ? "is-stock" : totalStock > 0 ? "is-low" : "is-out"}`}>
                        {totalStock > 0 ? `${totalStock} in stock` : "Out of stock"}
                      </span>
                    )}
                    {isInactive && <span className="admin-pbadge is-hidden">Hidden</span>}
                  </div>
                </div>

                <div className="admin-product-card-body">
                  <div className="admin-product-card-top">
                    <span className="admin-product-cats">
                      {categories.length ? categories.join(" · ") : "Uncategorized"}
                    </span>
                    <div className="admin-product-merch-tags">
                      {product.is_best_seller && <span title="Best Seller">Best</span>}
                      {product.is_new_arrival && <span title="New Arrival">New</span>}
                      {product.is_featured && <span title="Featured">Featured</span>}
                    </div>
                  </div>

                  <h3>{product.name}</h3>

                  <div className="admin-product-price-line">
                    <strong>
                      {minPrice === maxPrice
                        ? currency.format(minPrice / 100)
                        : `${currency.format(minPrice / 100)} – ${currency.format(maxPrice / 100)}`}
                    </strong>
                    <span>{activeVariants.length} variant{activeVariants.length === 1 ? "" : "s"}</span>
                  </div>

                  <p className="admin-product-fulfillment-line">
                    {customFlag
                      ? `${storeSettings.remainingSlots} monthly slots · ${formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)} dispatch`
                      : displayVariants.map((v) => `${v.name || "Standard"}: ${v.stock ?? 0}`).join(" · ")}
                  </p>
                </div>

                <div className="admin-product-card-actions">
                  <button type="button" className="is-primary-edit" onClick={() => openEditModal(product)}>
                    <LuPenLine aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    title="Duplicate product"
                    aria-label={`Duplicate ${product.name}`}
                    onClick={() => openDuplicateModal(product)}
                  >
                    <LuCopy aria-hidden="true" />
                  </button>
                  <a
                    href={storefrontPath}
                    target="_blank"
                    rel="noreferrer"
                    className="admin-product-view-link"
                    aria-label={`View ${product.name} in store`}
                    title="Open product page"
                  >
                    <LuExternalLink aria-hidden="true" />
                  </a>
                  {isInactive ? (
                    <button
                      type="button"
                      className="restore"
                      aria-label={`Restore ${product.name}`}
                      title="Make visible in shop"
                      disabled={isToggling}
                      onClick={() => restoreProduct(product)}
                    >
                      <LuEye aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hide"
                      aria-label={`Hide ${product.name}`}
                      title="Hide from shop"
                      disabled={isToggling}
                      onClick={() => hideProduct(product)}
                    >
                      <LuEyeOff aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && !error && filteredProducts.length > 0 && viewMode === "table" && (
        <div className="admin-table-card admin-products-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Type</th>
                <th scope="col">Price</th>
                <th scope="col">Capacity / Stock</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => {
                const isInactive = product.is_active === false;
                const customFlag = isCustomProduct(product);
                const allVariants = product.product_variants || [];
                const activeVariants = allVariants.filter((v) => v.is_active !== false);
                const displayVariants = activeVariants.length ? activeVariants : allVariants;
                const minPrice = getLowestVariantPrice(displayVariants);
                const totalStock = activeVariants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
                const image = parseListField(displayVariants[0]?.image_urls || displayVariants[0]?.image_url)[0] || PRODUCT_PLACEHOLDER_IMAGE;
                const categories = parseListField(product.categories || product.category);
                const isToggling = togglingProductId === product.id;

                return (
                  <tr key={product.id} className={isInactive ? "is-inactive-row" : ""}>
                    <td>
                      <div className="admin-table-product-cell">
                        <img src={image} alt="" loading="lazy" />
                        <div>
                          <strong>{product.name}</strong>
                          <span>{categories.length ? categories.join(", ") : "Uncategorized"}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`admin-pbadge ${customFlag ? "is-custom" : "is-stock"}`}>
                        {customFlag ? "Made on Order" : "Ready-to-Ship"}
                      </span>
                    </td>
                    <td>
                      <strong>{currency.format(minPrice / 100)}</strong>
                      <span> · {activeVariants.length} var</span>
                    </td>
                    <td>
                      {customFlag
                        ? `${storeSettings.remainingSlots} monthly slots (${formatWorkingDaysLabel(storeSettings.customDispatchWorkingDays)})`
                        : `${totalStock} units`}
                    </td>
                    <td>
                      <span className={`admin-status ${isInactive ? "" : "accent"}`}>
                        {isInactive ? "Hidden" : "Active"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-table-actions">
                        <button type="button" onClick={() => openEditModal(product)}>
                          <LuPenLine aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button type="button" onClick={() => openDuplicateModal(product)} title="Duplicate" aria-label={`Duplicate ${product.name}`}>
                          <LuCopy aria-hidden="true" />
                        </button>
                        {isInactive ? (
                          <button type="button" className="restore" disabled={isToggling} onClick={() => restoreProduct(product)}>
                            <LuRotateCcw aria-hidden="true" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button type="button" className="hide" disabled={isToggling} onClick={() => hideProduct(product)}>
                            <LuEyeOff aria-hidden="true" />
                            <span>Hide</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalMode && (
        <ProductFormModal
          open={Boolean(modalMode)}
          form={form}
          mode={modalMode}
          categoryOptions={categoryOptions}
          addOnSuggestions={addOnSuggestions}
          storeSettings={storeSettings}
          onClose={closeModal}
          onProductChange={handleProductChange}
          onCategoryToggle={toggleCategory}
          onCustomCategoryChange={(value) => handleProductChange("customCategory", value)}
          onAddCustomCategory={addCustomCategory}
          onRemoveCategory={removeCategory}
          onDescriptionImageUpload={uploadDescriptionImage}
          onAddAddOn={addAddOn}
          onAddPresetAddOn={addPresetAddOn}
          onChangeAddOn={changeAddOn}
          onUploadAddOnPreview={uploadAddOnPreviewImage}
          onRemoveAddOn={removeAddOn}
          onVariantChange={handleVariantChange}
          onVariantImageChange={handleVariantImageChange}
          onVariantImageUpload={uploadVariantImage}
          onVariantImagePromote={promoteVariantImage}
          onAddVariantImage={addVariantImage}
          onRemoveVariantImage={removeVariantImage}
          onAddVariant={addVariant}
          onRemoveVariant={removeVariant}
          onSubmit={saveProduct}
          uploadingImageKey={uploadingImageKey}
          saving={saving}
          error={formError}
        />
      )}
    </>
  );
}

export default ProductsPage;
