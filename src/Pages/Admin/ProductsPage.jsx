import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LuChevronDown,
  LuImagePlus,
  LuPenLine,
  LuPlus,
  LuRotateCcw,
  LuTrash2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import { parseListField, PRODUCT_PLACEHOLDER_IMAGE } from "../../utils/products";
import { invalidateCatalogCache } from "../../utils/catalogCache";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { sanitizeRichText, stripRichText } from "../../utils/richText";
import { supabase } from "../../utils/supabase";
import { PageHeader, RichTextEditor, SearchField } from "./AdminShared";
import {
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

const createBlankVariant = () => ({
  name: "",
  price: "",
  discount_price: "",
  stock: "0",
  image_urls: [""],
  is_active: true,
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
  allow_custom_name: false,
  allow_name_plate: false,
  allow_product_box: false,
  variants: [createBlankVariant()],
});

function ProductFormModal({
  form,
  mode,
  categoryOptions,
  onClose,
  onProductChange,
  onCategoryToggle,
  onCustomCategoryChange,
  onAddCustomCategory,
  onRemoveCategory,
  onDescriptionImageUpload,
  onVariantChange,
  onVariantImageChange,
  onVariantImageUpload,
  onAddVariantImage,
  onRemoveVariantImage,
  onAddVariant,
  onRemoveVariant,
  onSubmit,
  uploadingImageKey,
  saving,
  error,
}) {
  const isBusy = saving || Boolean(uploadingImageKey);
  const visibleCategoryOptions = useMemo(
    () => mergeCategoryOptions(categoryOptions, form.categories),
    [categoryOptions, form.categories],
  );

  return (
    <div className="admin-modal-overlay" role="presentation">
      <form className="admin-product-modal" onSubmit={onSubmit}>
        <div className="admin-modal-header">
          <div>
            <h2>{mode === "edit" ? "Edit Product" : "Add Product"}</h2>
            <p>Manage product details, categories, and size variants.</p>
          </div>
          <button type="button" aria-label="Close product form" onClick={onClose}>
            <LuX />
          </button>
        </div>

        <div className="admin-form-grid">
          <fieldset>
            <label htmlFor="productName">Product name</label>
            <input
              id="productName"
              type="text"
              value={form.name}
              onChange={(event) => onProductChange("name", event.target.value)}
              required
            />
          </fieldset>

          <fieldset>
            <label htmlFor="productCategories">Categories</label>
            <details className="admin-category-select">
              <summary id="productCategories">
                <span>
                  {form.categories.length
                    ? `${form.categories.length} selected`
                    : "Choose categories"}
                </span>
                <LuChevronDown />
              </summary>

              <div className="admin-category-menu">
                {visibleCategoryOptions.map((category) => (
                  <label className="admin-category-option" key={category}>
                    <input
                      type="checkbox"
                      checked={hasCategory(form.categories, category)}
                      onChange={() => onCategoryToggle(category)}
                    />
                    <span>{category}</span>
                  </label>
                ))}

                <div className="admin-custom-category">
                  <input
                    type="text"
                    value={form.customCategory}
                    onChange={(event) => onCustomCategoryChange(event.target.value)}
                    placeholder="Add custom category"
                  />
                  <button type="button" onClick={onAddCustomCategory}>
                    <LuPlus />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </details>

            {form.categories.length > 0 && (
              <div className="admin-category-tags" aria-label="Selected categories">
                {form.categories.map((category) => (
                  <button
                    type="button"
                    key={category}
                    onClick={() => onRemoveCategory(category)}
                  >
                    <span>{category}</span>
                    <LuX />
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="admin-form-wide">
            <label htmlFor="productDescription">Description</label>
            <RichTextEditor
              id="productDescription"
              value={form.description}
              onChange={(value) => onProductChange("description", value)}
              onImageUpload={onDescriptionImageUpload}
              isImageUploading={uploadingImageKey === "description"}
            />
          </fieldset>
        </div>

        <div className="admin-checkbox-grid">
          {[
            ["is_active", "Active"],
            ["is_custom", "Custom product"],
            ["is_featured", "Featured"],
            ["is_best_seller", "Best seller"],
            ["is_new_arrival", "New arrival"],
          ].map(([key, label]) => (
            <label className="admin-check" key={key}>
              <input
                type="checkbox"
                checked={form[key]}
                onChange={(event) => onProductChange(key, event.target.checked)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="admin-option-panel">
          <div>
            <h3>Name options</h3>
            <p>Choose which personalization choices customers can add on the product page.</p>
          </div>
          <div className="admin-checkbox-grid">
            {[
              ["allow_name_plate", "Add name plate (+100)"],
              ["allow_custom_name", "Add name (no extra cost)"],
              ["allow_product_box", "Add product box (+150)"],
            ].map(([key, label]) => (
              <label className="admin-check" key={key}>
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

        <div className="admin-variant-header">
          <h3>Variants</h3>
          <button type="button" onClick={onAddVariant} disabled={isBusy}>
            <LuPlus />
            <span>Add Variant</span>
          </button>
        </div>

        <div className="admin-variant-list">
          {form.variants.map((variant, index) => (
            <div className="admin-variant-card" key={index}>
              <div className="admin-variant-card-header">
                <strong>Variant {index + 1}</strong>
                {form.variants.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove variant ${index + 1}`}
                    disabled={isBusy}
                    onClick={() => onRemoveVariant(index)}
                  >
                    <LuTrash2 />
                  </button>
                )}
              </div>

              <div className="admin-form-grid">
                <fieldset>
                  <label htmlFor={`variantName-${index}`}>Variant name</label>
                  <input
                    id={`variantName-${index}`}
                    type="text"
                    placeholder="Small / Medium / Large"
                    value={variant.name}
                    onChange={(event) => onVariantChange(index, "name", event.target.value)}
                  />
                </fieldset>

                <fieldset>
                  <label htmlFor={`variantPrice-${index}`}>Price</label>
                  <input
                    id={`variantPrice-${index}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.price}
                    onChange={(event) => onVariantChange(index, "price", event.target.value)}
                    required
                  />
                </fieldset>

                <fieldset>
                  <label htmlFor={`variantDiscount-${index}`}>Discount price</label>
                  <input
                    id={`variantDiscount-${index}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.discount_price}
                    onChange={(event) => onVariantChange(index, "discount_price", event.target.value)}
                  />
                </fieldset>

                <fieldset>
                  <label htmlFor={`variantStock-${index}`}>Stock</label>
                  <input
                    id={`variantStock-${index}`}
                    type="number"
                    min="0"
                    step="1"
                    value={variant.stock}
                    onChange={(event) => onVariantChange(index, "stock", event.target.value)}
                  />
                </fieldset>

                <fieldset className="admin-form-wide">
                  <div className="admin-variant-images-heading">
                    <label>Variant Images</label>
                    <button
                      type="button"
                      onClick={() => onAddVariantImage(index)}
                      disabled={isBusy || variant.image_urls.length >= 5}
                    >
                      <LuImagePlus />
                      <span>Add Image</span>
                    </button>
                  </div>

                  <div className="admin-variant-images">
                    {variant.image_urls.map((imageUrl, imageIndex) => {
                      const uploadKey = `${index}-${imageIndex}`;
                      const isUploadingImage = uploadingImageKey === uploadKey;

                      return (
                        <div className="admin-variant-image-row" key={imageIndex}>
                          {imageUrl ? (
                            <img
                              className="admin-variant-image-preview"
                              src={imageUrl}
                              alt=""
                              loading="lazy"
                            />
                          ) : (
                            <span className="admin-variant-image-empty" aria-hidden="true">
                              <LuImagePlus />
                            </span>
                          )}
                          <input
                            id={`variantImage-${index}-${imageIndex}`}
                            type="url"
                            value={imageUrl}
                            placeholder={`Image URL ${imageIndex + 1}, or choose a file`}
                            onChange={(event) => onVariantImageChange(index, imageIndex, event.target.value)}
                          />
                          <label
                            className={`admin-file-upload-button ${isUploadingImage ? "is-disabled" : ""}`}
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
                            <LuUpload />
                            <span>{isUploadingImage ? "Uploading" : "Choose"}</span>
                          </label>
                          {variant.image_urls.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove image ${imageIndex + 1}`}
                              disabled={isBusy}
                              onClick={() => onRemoveVariantImage(index, imageIndex)}
                            >
                              <LuTrash2 />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <small className="admin-field-help">
                    Uploaded images are converted to WebP. You can also paste a URL. The first image is used as the main storefront image.
                  </small>
                </fieldset>

                <label className="admin-check admin-variant-active">
                  <input
                    type="checkbox"
                    checked={variant.is_active}
                    onChange={(event) => onVariantChange(index, "is_active", event.target.checked)}
                  />
                  <span>Active variant</span>
                </label>
              </div>
            </div>
          ))}
        </div>

        {error && <p className="admin-form-error text-error">{error}</p>}

        <div className="admin-modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={isBusy}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={isBusy}>
            {saving ? "Saving..." : uploadingImageKey ? "Uploading image..." : mode === "edit" ? "Save Changes" : "Create Product"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalMode, setModalMode] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(createBlankProductForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploadingImageKey, setUploadingImageKey] = useState("");

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data, error: fetchError } = await withRequestTimeout(supabase
        .from("products")
        .select(`
          *,
          product_variants (
            *
          )
        `)
        .order("created_at", { ascending: false }));

      if (fetchError) {
        console.error("Admin products fetch error:", fetchError);
        setError(fetchError.message);
        setProducts([]);
      } else {
        setProducts(data || []);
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

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return products.filter((product) => {
      if (statusFilter === "active" && product.is_active === false) return false;
      if (statusFilter === "inactive" && product.is_active !== false) return false;
      if (!normalizedQuery) return true;

      const categories = parseListField(product.categories || product.category).join(" ");
      const description = stripRichText(product.description);

      return [product.name, categories, description]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [products, query, statusFilter]);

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

  const openAddModal = () => {
    setForm(createBlankProductForm());
    setEditingProduct(null);
    setFormError("");
    setModalMode("add");
  };

  const openEditModal = (product) => {
    const allVariants = product.product_variants || [];
    const activeVariants = allVariants.filter((variant) => variant.is_active !== false);
    const sourceVariants = activeVariants.length ? activeVariants : allVariants;
    const variants = sourceVariants.length
      ? sourceVariants.map((variant) => ({
        id: variant.id,
        name: variant.name || "",
        price: centsToRupees(variant.price),
        discount_price: centsToRupees(variant.discount_price),
        stock: String(variant.stock ?? 0),
        image_urls: parseListField(variant.image_urls || variant.image_url).length
          ? parseListField(variant.image_urls || variant.image_url).slice(0, 5)
          : [""],
        is_active: variant.is_active ?? true,
      }))
      : [createBlankVariant()];

    setForm({
      name: product.name || "",
      categories: parseListField(product.categories || product.category),
      customCategory: "",
      description: product.description || "",
      is_custom: product.is_custom ?? false,
      is_active: product.is_active ?? true,
      is_featured: product.is_featured ?? false,
      is_best_seller: product.is_best_seller ?? false,
      is_new_arrival: product.is_new_arrival ?? false,
      allow_custom_name: product.allow_custom_name ?? false,
      allow_name_plate: product.allow_name_plate ?? false,
      allow_product_box: product.allow_product_box ?? false,
      variants,
    });
    setEditingProduct(product);
    setFormError("");
    setModalMode("edit");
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
    const variants = form.variants.map((variant) => {
      const imageUrls = variant.image_urls
        .map(normalizeListValue)
        .filter(Boolean)
        .slice(0, 5);

      return {
        id: variant.id,
        name: variant.name.trim() || null,
        price: rupeesToCents(variant.price),
        discount_price: variant.discount_price === "" ? null : rupeesToCents(variant.discount_price),
        stock: Number(variant.stock || 0),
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

    setSaving(true);

    const productPayload = {
      name: form.name.trim(),
      category: categories[0] || null,
      categories,
      description: sanitizeRichText(form.description) || null,
      is_custom: form.is_custom,
      is_active: form.is_active,
      is_featured: form.is_featured,
      is_best_seller: form.is_best_seller,
      is_new_arrival: form.is_new_arrival,
      allow_custom_name: form.allow_custom_name,
      allow_name_plate: form.allow_name_plate,
      allow_product_box: form.allow_product_box,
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

    const { data: savedProduct, error: productError } = await productRequest;

    if (productError) {
      setFormError(productError.message);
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

  const deleteProduct = async (product) => {
    const shouldDelete = window.confirm(
      `Hide ${product.name}? It will be removed from the shop without deleting order history.`,
    );

    if (!shouldDelete) return;

    setError("");

    const { error: productError } = await supabase
      .from("products")
      .update({ is_active: false })
      .eq("id", product.id);

    if (productError) {
      setError(productError.message);
      return;
    }

    const { error: variantsError } = await supabase
      .from("product_variants")
      .update({ is_active: false })
      .eq("product_id", product.id);

    if (variantsError) {
      setError(variantsError.message);
      return;
    }

    invalidateCatalogCache();
    await fetchProducts();
  };

  const restoreProduct = async (product) => {
    setError("");

    const { error: productError } = await supabase
      .from("products")
      .update({ is_active: true })
      .eq("id", product.id);

    if (productError) {
      setError(productError.message);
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
        return;
      }
    }

    invalidateCatalogCache();
    await fetchProducts();
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="Manage your chibi catalog."
        action={
          <div className="admin-product-toolbar">
            <select
              className="admin-product-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter products by status"
            >
              <option value="all">All products</option>
              <option value="active">Active only</option>
              <option value="inactive">Hidden / Inactive</option>
            </select>
            <SearchField placeholder="Search products..." value={query} onChange={setQuery} />
            <button className="admin-add-product" type="button" onClick={openAddModal}>
              <LuPlus />
              <span>Add Product</span>
            </button>
          </div>
        }
      />

      {loading && <p className="admin-status-message">Loading products...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && filteredProducts.length === 0 && (
        <p className="admin-status-message">No products found.</p>
      )}

      {!loading && !error && filteredProducts.length > 0 && (
        <div className="admin-products-grid">
          {filteredProducts.map((product) => {
            const isInactive = product.is_active === false;
            const variants = (product.product_variants || []).filter((variant) => variant.is_active !== false);
            const fallbackVariant = variants[0] || product.product_variants?.[0];
            const price = fallbackVariant?.discount_price || fallbackVariant?.price || 0;
            const image = parseListField(fallbackVariant?.image_urls || fallbackVariant?.image_url)[0] || PRODUCT_PLACEHOLDER_IMAGE;
            const categories = parseListField(product.categories || product.category);

            return (
              <article className={`admin-product-card ${isInactive ? "is-inactive" : ""}`} key={product.id}>
                <img src={image} alt={product.name} />
                <div className="admin-product-meta-row">
                  <p>{categories.length ? categories.join(", ") : "Uncategorized"}</p>
                  {isInactive && <span className="admin-product-badge-inactive">Hidden</span>}
                </div>
                <h3>{product.name}</h3>
                <strong>{currency.format(price / 100)}</strong>
                <small>{variants.length} active variant{variants.length === 1 ? "" : "s"}</small>
                <div className="admin-product-actions">
                  <button type="button" onClick={() => openEditModal(product)}>
                    <LuPenLine />
                    <span>Edit</span>
                  </button>
                  {isInactive ? (
                    <button type="button" className="restore" onClick={() => restoreProduct(product)}>
                      <LuRotateCcw />
                      <span>Restore</span>
                    </button>
                  ) : (
                    <button type="button" onClick={() => deleteProduct(product)}>
                      <LuTrash2 />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalMode && (
        <ProductFormModal
          form={form}
          mode={modalMode}
          categoryOptions={categoryOptions}
          onClose={closeModal}
          onProductChange={handleProductChange}
          onCategoryToggle={toggleCategory}
          onCustomCategoryChange={(value) => handleProductChange("customCategory", value)}
          onAddCustomCategory={addCustomCategory}
          onRemoveCategory={removeCategory}
          onDescriptionImageUpload={uploadDescriptionImage}
          onVariantChange={handleVariantChange}
          onVariantImageChange={handleVariantImageChange}
          onVariantImageUpload={uploadVariantImage}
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
