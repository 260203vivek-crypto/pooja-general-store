const SUPABASE_URL = "https://lkkrmrtsezlygngvcljy.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gTWfjxbBYkEnKOBxtwOFOQ_ou3XvxTr";
const PRODUCT_PAGE_SIZE = 1000;

async function supabaseRequest(path, options = {}) {
  const { token, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers || {});
  headers.set("apikey", SUPABASE_PUBLISHABLE_KEY);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }

  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...requestOptions,
    cache: "no-store",
    headers
  });
  const responseText = await response.text();
  let data = null;
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = responseText;
    }
  }

  if (!response.ok) {
    const message = typeof data === "object" && data
      ? data.message || data.msg || data.error_description || data.error
      : data;
    const error = new Error(message || `Supabase request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return { data, headers: response.headers };
}

async function fetchProducts({ token, includeInactive = false } = {}) {
  const products = [];
  for (let offset = 0; ; offset += PRODUCT_PAGE_SIZE) {
    const params = new URLSearchParams({
      select: "*",
      order: "name.asc",
      limit: String(PRODUCT_PAGE_SIZE)
    });
    if (!includeInactive) params.set("active", "eq.true");
    const { data } = await supabaseRequest(`/rest/v1/products?${params}`, {
      headers: { Range: `${offset}-${offset + PRODUCT_PAGE_SIZE - 1}` },
      token
    });
    if (!Array.isArray(data)) {
      throw new Error("Supabase ne product list ka sahi response nahi diya.");
    }
    products.push(...data);
    if (data.length < PRODUCT_PAGE_SIZE) return products;
  }
}

async function fetchCustomerProducts({ search = "", category = "All", minPrice = "", maxPrice = "", sort = "name", page = 0, pageSize = 24 } = {}) {
  const params = new URLSearchParams({
    select: "*",
    active: "eq.true",
    limit: String(pageSize),
    offset: String(page * pageSize),
    order: sort === "newest" ? "created_at.desc,id.desc"
      : sort === "price-low" ? "price.asc,name.asc,id.asc"
      : sort === "price-high" ? "price.desc,name.asc,id.asc"
        : "name.asc,id.asc"
  });
  if (category !== "All") params.set("category", `eq.${category}`);
  const normalizedSearch = search
    .replace(/[^\p{L}\p{N}._\-\s]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (normalizedSearch) {
    const pattern = `*${normalizedSearch}*`;
    params.set("or", `(name.ilike.${pattern},category.ilike.${pattern},sku.ilike.${pattern})`);
  }
  const priceFilters = [];
  if (minPrice !== "") priceFilters.push(`price.gte.${minPrice}`);
  if (maxPrice !== "") priceFilters.push(`price.lte.${maxPrice}`);
  if (priceFilters.length === 1) {
    params.set("price", priceFilters[0].slice("price.".length));
  } else if (priceFilters.length > 1) {
    params.set("and", `(${priceFilters.join(",")})`);
  }

  const { data, headers } = await supabaseRequest(`/rest/v1/products?${params}`, {
    headers: { Prefer: "count=exact" }
  });
  if (!Array.isArray(data)) {
    throw new Error("Supabase ne product list ka sahi response nahi diya.");
  }
  const contentRange = headers.get("content-range") || "";
  const total = Number(contentRange.split("/").pop());
  return { products: data, total: Number.isFinite(total) ? total : data.length };
}

async function fetchProductCategories() {
  try {
    const { data } = await supabaseRequest("/rest/v1/rpc/get_store_product_categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    if (!Array.isArray(data) || data.some(category => typeof category !== "string")) {
      throw new Error("Supabase ne product categories ka sahi response nahi diya.");
    }
    return data;
  } catch (error) {
    if (!error.message.includes("Could not find the function public.get_store_product_categories")) {
      throw error;
    }
    console.warn("Category lookup migration missing; loading categories from active products instead.");
    const params = new URLSearchParams({
      select: "category",
      active: "eq.true",
      order: "category.asc",
      limit: "1000"
    });
    const { data } = await supabaseRequest(`/rest/v1/products?${params}`);
    if (!Array.isArray(data) || data.some(product => typeof product.category !== "string")) {
      throw new Error("Supabase ne product categories ka sahi response nahi diya.");
    }
    return [...new Set(data.map(product => product.category).filter(category => category.trim()))];
  }
}

async function fetchAdminProducts({ search = "", page = 0, pageSize = 100, token } = {}) {
  const params = new URLSearchParams({
    select: "*",
    limit: String(pageSize),
    offset: String(page * pageSize),
    order: "name.asc,id.asc"
  });
  const normalizedSearch = search
    .replace(/[^\p{L}\p{N}._\-\s]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (normalizedSearch) {
    const pattern = `*${normalizedSearch}*`;
    params.set("or", `(name.ilike.${pattern},category.ilike.${pattern},sku.ilike.${pattern})`);
  }

  const { data, headers } = await supabaseRequest(`/rest/v1/products?${params}`, {
    headers: { Prefer: "count=exact" },
    token
  });
  if (!Array.isArray(data)) {
    throw new Error("Supabase ne product list ka sahi response nahi diya.");
  }
  const total = Number((headers.get("content-range") || "").split("/").pop());
  return { products: data, total: Number.isFinite(total) ? total : data.length };
}

async function checkProductGallerySchema(token) {
  const params = new URLSearchParams({
    select: "id,image_urls,description",
    limit: "0"
  });
  await supabaseRequest(`/rest/v1/products?${params}`, { token });
}

async function checkStoreCommerceSchema(token) {
  const orderParams = new URLSearchParams({
    select: "customer_phone,customer_pincode,payment_method,payment_status,coupon_code,discount,fulfillment_method,delivery_slot_date,delivery_slot",
    limit: "0"
  });
  await supabaseRequest(`/rest/v1/store_orders?${orderParams}`, { token });
  const couponParams = new URLSearchParams({ select: "id", limit: "0" });
  await supabaseRequest(`/rest/v1/store_coupons?${couponParams}`, { token });
  await fetchStoreAdminReviews("pending", token);
}

async function createStoreOrder({
  customerName,
  customerPhone,
  customerAddress,
  customerPincode,
  paymentMethod,
  couponCode,
  fulfillmentMethod,
  deliverySlotDate,
  deliverySlot,
  items
}) {
  const { data } = await supabaseRequest("/rest/v1/rpc/create_store_order_v3", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_customer_address: customerAddress,
      p_customer_pincode: customerPincode,
      p_payment_method: paymentMethod,
      p_items: items,
      p_coupon_code: couponCode || null,
      p_fulfillment_method: fulfillmentMethod || "delivery",
      p_delivery_slot_date: deliverySlotDate || null,
      p_delivery_slot: deliverySlot || null
    })
  });
  if (!data?.tracking_code || !Array.isArray(data.items)) {
    throw new Error("Order save response sahi nahi tha.");
  }
  return data;
}

async function quoteStoreCoupon(code, subtotal) {
  const { data } = await supabaseRequest("/rest/v1/rpc/get_store_coupon_quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_coupon_code: code, p_subtotal: subtotal })
  });
  if (!data || !Number.isFinite(Number(data.discount))) {
    throw new Error("Coupon ka sahi response nahi mila.");
  }
  return data;
}

async function fetchStoreOrderStatus(trackingCode) {
  const { data } = await supabaseRequest("/rest/v1/rpc/get_store_order_status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_tracking_code: trackingCode })
  });
  return data;
}

async function updateStoreOrderPaymentStatus(orderId, status, token) {
  const { data } = await supabaseRequest("/rest/v1/rpc/update_store_order_payment_status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_order_id: orderId, p_payment_status: status }),
    token
  });
  return data;
}

async function fetchAdminOrders({ page = 0, pageSize = 20, token } = {}) {
  const params = new URLSearchParams({
    select: "*,store_order_items(*)",
    order: "created_at.desc,id.desc",
    limit: String(pageSize),
    offset: String(page * pageSize)
  });
  const { data, headers } = await supabaseRequest(`/rest/v1/store_orders?${params}`, {
    headers: { Prefer: "count=exact" },
    token
  });
  if (!Array.isArray(data)) throw new Error("Orders ka sahi response nahi mila.");
  const total = Number((headers.get("content-range") || "").split("/").pop());
  return { orders: data, total: Number.isFinite(total) ? total : data.length };
}

async function fetchAllAdminOrders(token) {
  const allOrders = [];
  for (let page = 0; ; page += 1) {
    const result = await fetchAdminOrders({ token, page, pageSize: 1000 });
    allOrders.push(...result.orders);
    if (allOrders.length >= result.total || result.orders.length < 1000) return allOrders;
  }
}

async function exportStoreOrders(fromDate, toDate, token) {
  const start = `${fromDate}T00:00:00+05:30`;
  const end = new Date(`${toDate}T00:00:00+05:30`);
  end.setTime(end.getTime() + 24 * 60 * 60 * 1000);
  const endExclusive = end.toISOString();
  const allOrders = [];
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({
      select: "*,store_order_items(*)",
      order: "created_at.desc,id.desc",
      and: `(created_at.gte.${start},created_at.lt.${endExclusive})`,
      limit: "1000",
      offset: String(offset)
    });
    const { data } = await supabaseRequest(`/rest/v1/store_orders?${params}`, { token });
    if (!Array.isArray(data)) throw new Error("Orders export ka sahi response nahi mila.");
    allOrders.push(...data);
    if (data.length < 1000) return allOrders;
  }
}

async function fetchStoreCoupons(token) {
  const params = new URLSearchParams({ select: "*", order: "created_at.desc,id.desc" });
  const { data } = await supabaseRequest(`/rest/v1/store_coupons?${params}`, { token });
  if (!Array.isArray(data)) throw new Error("Coupons ka sahi response nahi mila.");
  return data;
}

async function saveStoreCoupon(coupon, token) {
  const isUpdate = Boolean(coupon.id);
  const query = isUpdate ? `?id=eq.${encodeURIComponent(coupon.id)}` : "";
  const { data } = await supabaseRequest(`/rest/v1/store_coupons${query}`, {
    method: isUpdate ? "PATCH" : "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(coupon),
    token
  });
  return data?.[0];
}

async function deleteStoreCoupon(id, token) {
  await supabaseRequest(`/rest/v1/store_coupons?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    token
  });
}

async function fetchStoreAdminDashboard(fromDate, toDate, token) {
  const { data } = await supabaseRequest("/rest/v1/rpc/get_store_admin_dashboard_v2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_from_date: fromDate, p_to_date: toDate }),
    token
  });
  if (!data || typeof data !== "object") {
    throw new Error("Dashboard report ka sahi response nahi mila.");
  }
  return data;
}

async function fetchStoreProductReviews(productId) {
  const { data } = await supabaseRequest("/rest/v1/rpc/get_store_product_reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_product_id: productId })
  });
  if (!data || !Array.isArray(data.reviews)) {
    throw new Error("Product reviews ka sahi response nahi mila.");
  }
  return data;
}

async function submitStoreProductReview(trackingCode, productId, rating, review) {
  const { data } = await supabaseRequest("/rest/v1/rpc/submit_store_product_review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      p_tracking_code: trackingCode,
      p_product_id: productId,
      p_rating: rating,
      p_review: review
    })
  });
  return data;
}

async function fetchStoreAdminReviews(status, token) {
  const { data } = await supabaseRequest("/rest/v1/rpc/get_store_admin_reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_status: status }),
    token
  });
  if (!Array.isArray(data)) throw new Error("Admin reviews ka sahi response nahi mila.");
  return data;
}

async function updateStoreProductReview(reviewId, status, token) {
  const { data } = await supabaseRequest("/rest/v1/rpc/update_store_product_review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_review_id: reviewId, p_status: status }),
    token
  });
  return data;
}

async function updateStoreOrderStatus(orderId, status, token) {
  const { data } = await supabaseRequest("/rest/v1/rpc/update_store_order_status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_order_id: orderId, p_status: status }),
    token
  });
  return data;
}

async function fetchStoreSettings({ token } = {}) {
  const params = new URLSearchParams({ select: "key,value" });
  const { data } = await supabaseRequest(`/rest/v1/store_settings?${params}`, { token });
  if (!Array.isArray(data)) throw new Error("Store details load nahi ho paaye.");
  return Object.fromEntries(data.map(item => [item.key, item.value]));
}

async function saveStoreSettings(settings, token) {
  const records = Object.entries(settings).map(([key, value]) => ({ key, value }));
  await supabaseRequest("/rest/v1/store_settings?on_conflict=key", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify(records),
    token
  });
}

async function signInAdmin(email, password) {
  const { data } = await supabaseRequest("/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  if (!data?.access_token) throw new Error("Login nahi ho saka. Email aur password check karein.");
  return data.access_token;
}

async function saveProduct(product, token) {
  const isUpdate = Boolean(product.id);
  const query = isUpdate ? `?id=eq.${encodeURIComponent(product.id)}` : "";
  const { data } = await supabaseRequest(`/rest/v1/products${query}`, {
    method: isUpdate ? "PATCH" : "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(product),
    token
  });
  return data?.[0];
}

async function deleteProduct(id, token) {
  await supabaseRequest(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    token
  });
}

async function uploadProductImage(file, sku, token) {
  const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "jpg";
  const safeExtension = /^[a-z0-9]{1,8}$/.test(extension) ? extension : "jpg";
  const uploadId = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const path = `${encodeURIComponent(sku)}/${uploadId}.${safeExtension}`;
  await supabaseRequest(`/storage/v1/object/product-images/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "x-upsert": "true"
    },
    body: file,
    token
  });
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}

async function uploadStorePaymentQr(file, token) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("UPI QR ke liye JPEG, PNG, ya WebP image chunein.");
  }
  const path = "store/upi-qr";
  await supabaseRequest(`/storage/v1/object/product-images/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "x-upsert": "true"
    },
    body: file,
    token
  });
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}

async function uploadStoreBannerImage(file, token) {
  if (file.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Banner image JPEG, PNG, ya WebP mein aur 5 MB se chhoti honi chahiye.");
  }
  const uploadId = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const path = `store/offer-banner-${uploadId}`;
  await supabaseRequest(`/storage/v1/object/product-images/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "x-upsert": "true"
    },
    body: file,
    token
  });
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}

async function importProducts(records, token, onProgress = () => {}) {
  for (let offset = 0; offset < records.length; offset += 100) {
    const batch = records.slice(offset, offset + 100);
    const params = new URLSearchParams({ on_conflict: "sku" });
    await supabaseRequest(`/rest/v1/products?${params}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(batch),
      token
    });
    const imported = offset + batch.length;
    if (imported % 1000 === 0 || imported === records.length) onProgress(imported, records.length);
  }
}
