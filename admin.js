const loginScreen = document.getElementById("loginScreen");
const adminApp = document.getElementById("adminApp");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const form = document.getElementById("productForm");
const list = document.getElementById("adminProducts");
const ordersList = document.getElementById("adminOrders");
const adminMessage = document.getElementById("adminMessage");
const ordersMessage = document.getElementById("ordersMessage");
let adminToken = sessionStorage.getItem("poojaStoreAccessToken") || "";
let products = [];
let totalProducts = 0;
let currentPage = 0;
const adminPageSize = 100;
let productRequest = 0;
let searchTimer;
let orders = [];
let totalOrders = 0;
let ordersPage = 0;
const ordersPageSize = 20;
let ordersRequest = 0;
let productImageUrls = [];
let selectedImageFiles = [];
let coupons = [];
let pendingReviews = [];
let reportRequest = 0;
let storeUpiQrUrl = "";
let storeBannerImageUrl = "";

function createSku() {
  if (globalThis.crypto?.randomUUID) return `SKU-${globalThis.crypto.randomUUID()}`;
  return `SKU-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createUploadId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const orderStatusLabels = {
  pending: "Naya · confirmation pending",
  confirmed: "Confirmed",
  preparing: "Taiyar ho raha hai",
  ready: "Taiyar",
  delivered: "Delivered",
  cancelled: "Cancelled"
};
const paymentMethodLabels = {
  cash_on_delivery: "Cash on delivery",
  upi: "UPI"
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function productImages(product) {
  let images = product.image_urls;
  if (typeof images === "string") {
    try {
      images = JSON.parse(images);
    } catch {
      images = [images];
    }
  }
  if (!Array.isArray(images)) images = [];
  const urls = images.filter(image => typeof image === "string" && image.trim());
  if (product.image_url && !urls.includes(product.image_url)) urls.unshift(product.image_url);
  return [...new Set(urls)].slice(0, 3);
}

function productImageCountLabel(product) {
  const count = productImages(product).length;
  return count ? ` · ${count} photo${count === 1 ? "" : "s"}` : "";
}

function renderImagePreviews() {
  const preview = document.getElementById("imagePreview");
  preview.querySelectorAll("img[data-object-url]").forEach(image => URL.revokeObjectURL(image.src));
  const saved = productImageUrls.map((url, index) => `
    <div class="image-preview-item">
      <img src="${escapeHtml(url)}" alt="Product photo ${index + 1}">
      <button type="button" data-image-source="saved" data-image-index="${index}" aria-label="Photo ${index + 1} hataein">×</button>
    </div>
  `);
  const pending = selectedImageFiles.map((file, index) => {
    const url = URL.createObjectURL(file);
    return `
      <div class="image-preview-item">
        <img src="${url}" data-object-url alt="Nayi product photo ${index + 1}">
        <button type="button" data-image-source="pending" data-image-index="${index}" aria-label="Nayi photo ${index + 1} hataein">×</button>
      </div>
    `;
  });
  preview.innerHTML = [...saved, ...pending].join("");
}

function updateOfferDiscountPreview() {
  const price = Number(document.getElementById("price").value);
  const offerText = document.getElementById("offerPrice").value.trim();
  const offer = Number(offerText);
  const preview = document.getElementById("offerDiscountPreview");
  preview.textContent = offerText && Number.isFinite(price) && price > 0 && Number.isFinite(offer) && offer >= 0 && offer < price
    ? `${Math.round((price - offer) / price * 1000) / 10}% chhoot customer ko dikhegi.`
    : "Discount dikhane ke liye offer price, normal price se kam rakhein.";
}

function setMessage(message, isError = false) {
  adminMessage.textContent = message;
  adminMessage.classList.toggle("error", isError);
}

function showAdmin() {
  loginScreen.style.display = "none";
  adminApp.hidden = false;
}

function handleAdminAuthError(error) {
  if (error?.status !== 401) return false;
  sessionStorage.removeItem("poojaStoreAccessToken");
  adminToken = "";
  adminApp.hidden = true;
  loginScreen.style.display = "";
  loginError.textContent = "Session expire ho gaya. Dobara login karein.";
  return true;
}

async function loadAdminProducts() {
  const requestId = ++productRequest;
  setMessage("Products load ho rahe hain...");
  try {
    const result = await fetchAdminProducts({
      token: adminToken,
      search: document.getElementById("adminSearch").value,
      page: currentPage,
      pageSize: adminPageSize
    });
    if (requestId !== productRequest) return false;
    totalProducts = result.total;
    if (currentPage > 0 && currentPage * adminPageSize >= totalProducts) {
      currentPage -= 1;
      return loadAdminProducts();
    }
    products = result.products;
    render();
    setMessage(`${totalProducts.toLocaleString("en-IN")} products mile.`);
    return true;
  } catch (error) {
    if (requestId !== productRequest) return false;
    if (handleAdminAuthError(error)) return false;
    setMessage(`Products load nahi hue: ${error.message}`, true);
    return false;
  }
}

async function loadAdminSettings() {
  const message = document.getElementById("settingsMessage");
  try {
    const settings = await fetchStoreSettings({ token: adminToken });
    document.getElementById("openingHours").value = settings.opening_hours || "";
    document.getElementById("storeAddressInput").value = settings.store_address || "Gurh, Main Market, Gandhi Chowk";
    document.getElementById("storeMapUrl").value = settings.store_map_url || "";
    document.getElementById("storePhone").value = settings.store_phone || "919893822480";
    document.getElementById("upiId").value = settings.upi_id || "";
    storeUpiQrUrl = settings.upi_qr_url || "";
    const qrPreview = document.getElementById("upiQrPreview");
    if (qrPreview.dataset.objectUrl) URL.revokeObjectURL(qrPreview.dataset.objectUrl);
    delete qrPreview.dataset.objectUrl;
    qrPreview.src = storeUpiQrUrl;
    qrPreview.hidden = !storeUpiQrUrl;
    document.getElementById("deliveryAreaInput").value = settings.delivery_area || "";
    document.getElementById("deliveryFee").value = settings.delivery_fee || "";
    document.getElementById("deliveryMinimum").value = settings.delivery_minimum || "";
    document.getElementById("lowStockThreshold").value = settings.low_stock_threshold || "5";
    document.getElementById("returnPolicyInput").value = settings.return_policy || "";
    document.getElementById("storeBannerTextInput").value = settings.store_banner_text || "";
    document.getElementById("storeBannerLinkInput").value = settings.store_banner_link_url || "";
    storeBannerImageUrl = settings.store_banner_image_url || "";
    const bannerPreview = document.getElementById("storeBannerPreview");
    if (bannerPreview.dataset.objectUrl) URL.revokeObjectURL(bannerPreview.dataset.objectUrl);
    delete bannerPreview.dataset.objectUrl;
    bannerPreview.src = storeBannerImageUrl;
    bannerPreview.hidden = !storeBannerImageUrl;
    const deliverySlots = JSON.parse(settings.delivery_slots || "[]");
    if (!Array.isArray(deliverySlots) || deliverySlots.some(slot => typeof slot !== "string")) {
      throw new Error("Delivery slots database mein sahi format mein nahi hain.");
    }
    document.getElementById("deliverySlots").value = deliverySlots.join("\n");
    const zones = settings.delivery_zone_fees ? JSON.parse(settings.delivery_zone_fees) : {};
    document.getElementById("deliveryZoneFees").value = Object.entries(zones)
      .map(([pincode, fee]) => `${pincode}:${fee}`).join("\n");
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Details load nahi hue: ${error.message}`;
    message.classList.add("error");
  }
}

async function loadAdminDashboard() {
  const requestId = ++reportRequest;
  const message = document.getElementById("dashboardMessage");
  const fromDate = document.getElementById("reportFrom").value;
  const toDate = document.getElementById("reportTo").value;
  if (!fromDate || !toDate || fromDate > toDate) {
    message.textContent = "Report ke liye sahi start aur end date chunein.";
    message.classList.add("error");
    return false;
  }
  message.textContent = "Report load ho rahi hai...";
  message.classList.remove("error");
  try {
    const report = await fetchStoreAdminDashboard(fromDate, toDate, adminToken);
    if (requestId !== reportRequest) return false;
    document.getElementById("salesTotal").textContent =
      `₹${Number(report.delivered_sales || 0).toLocaleString("en-IN")}`;
    document.getElementById("ordersTotal").textContent =
      Number(report.order_count || 0).toLocaleString("en-IN");
    document.getElementById("pendingOrderTotal").textContent =
      Number(report.pending_orders || 0).toLocaleString("en-IN");
    document.getElementById("lowStockTotal").textContent =
      Number(report.low_stock_count || 0).toLocaleString("en-IN");
    document.getElementById("lowStockProducts").textContent =
      (report.low_stock_products || []).map(item => `${item.name} (${item.stock_quantity})`).join(" · ") ||
      "Low-stock products nahi hain.";
    const topProducts = document.getElementById("topProductsReport");
    topProducts.replaceChildren(...(report.top_products || []).map(item => {
      const line = document.createElement("li");
      line.textContent = `${item.name} · ${Number(item.quantity)} units · ₹${Number(item.sales).toLocaleString("en-IN")}`;
      return line;
    }));
    if (!report.top_products?.length) {
      const line = document.createElement("li");
      line.textContent = "Is period mein delivered sales nahi hain.";
      topProducts.append(line);
    }
    const dailySales = document.getElementById("dailySalesReport");
    const days = report.daily_sales || [];
    const maxSales = Math.max(0, ...days.map(item => Number(item.sales) || 0));
    dailySales.replaceChildren(...days.map(item => {
      const row = document.createElement("div");
      row.className = "daily-sales-row";
      const date = document.createElement("span");
      date.textContent = item.date;
      const track = document.createElement("span");
      track.className = "daily-sales-track";
      const bar = document.createElement("span");
      bar.className = "daily-sales-bar";
      bar.style.width = `${maxSales > 0 ? Math.max(2, Number(item.sales) / maxSales * 100) : 0}%`;
      track.append(bar);
      const value = document.createElement("strong");
      value.textContent = `₹${Number(item.sales).toLocaleString("en-IN")} · ${Number(item.orders)} orders`;
      row.append(date, track, value);
      return row;
    }));
    message.textContent = `${fromDate} se ${toDate} tak ka report. Sales mein sirf delivered orders shamil hain.`;
    return true;
  } catch (error) {
    if (handleAdminAuthError(error)) return false;
    message.textContent = `Report load nahi hui: ${error.message}`;
    message.classList.add("error");
    return false;
  }
}

function renderAdminCoupons() {
  const list = document.getElementById("couponsList");
  list.innerHTML = coupons.map(coupon => `
    <article class="admin-coupon" data-coupon-id="${escapeHtml(coupon.id)}">
      <div>
        <strong>${escapeHtml(coupon.code)}</strong>
        <small>${Number(coupon.discount_value)}${coupon.discount_type === "percent" ? "%" : "₹"} chhoot · ${Number(coupon.usage_count)} uses${coupon.usage_limit ? ` / ${Number(coupon.usage_limit)}` : ""}</small>
        <small>${coupon.active ? "Active" : "Paused"} · Minimum cart ₹${Number(coupon.minimum_subtotal).toLocaleString("en-IN")}</small>
      </div>
      <div class="admin-actions">
        <button class="icon-button" type="button" data-coupon-action="edit" aria-label="Coupon edit karein">Edit</button>
        <button class="icon-button delete" type="button" data-coupon-action="delete" aria-label="Coupon delete karein">×</button>
      </div>
    </article>
  `).join("") || `<p class="admin-list-note">Abhi koi coupon nahi hai.</p>`;
}

async function loadAdminCoupons() {
  const message = document.getElementById("couponsMessage");
  try {
    coupons = await fetchStoreCoupons(adminToken);
    renderAdminCoupons();
    message.textContent = `${coupons.length} coupons`;
    return true;
  } catch (error) {
    if (handleAdminAuthError(error)) return false;
    message.textContent = `Coupons load nahi hue: ${error.message}`;
    message.classList.add("error");
    return false;
  }
}

function renderAdminReviews() {
  const list = document.getElementById("adminReviews");
  list.innerHTML = pendingReviews.map(review => `
    <article class="admin-review" data-review-id="${escapeHtml(review.id)}">
      <div>
        <strong>${escapeHtml(review.product_name)} · ${Number(review.rating)} / 5</strong>
        <small>${escapeHtml(review.customer_name)} · ${new Date(review.created_at).toLocaleString("en-IN")}</small>
        <p>${escapeHtml(review.review)}</p>
      </div>
      <div class="admin-actions">
        <button class="primary-button" type="button" data-review-status="approved">Approve</button>
        <button class="secondary-button" type="button" data-review-status="rejected">Reject</button>
      </div>
    </article>
  `).join("") || `<p class="admin-list-note">Koi pending review nahi hai.</p>`;
}

async function loadAdminReviews() {
  const message = document.getElementById("reviewsMessage");
  try {
    pendingReviews = await fetchStoreAdminReviews("pending", adminToken);
    renderAdminReviews();
    message.textContent = `${pendingReviews.length} review approval ka intezar kar rahe hain.`;
    message.classList.remove("error");
    return true;
  } catch (error) {
    if (handleAdminAuthError(error)) return false;
    message.textContent = `Reviews load nahi hue: ${error.message}`;
    message.classList.add("error");
    return false;
  }
}

async function loadAdminOrders() {
  const requestId = ++ordersRequest;
  ordersMessage.textContent = "Orders load ho rahe hain...";
  ordersMessage.classList.remove("error");
  try {
    const result = await fetchAdminOrders({ token: adminToken, page: ordersPage, pageSize: ordersPageSize });
    if (requestId !== ordersRequest) return false;
    totalOrders = result.total;
    if (ordersPage > 0 && ordersPage * ordersPageSize >= totalOrders) {
      ordersPage -= 1;
      return loadAdminOrders();
    }
    orders = result.orders;
    renderAdminOrders();
    ordersMessage.textContent = `${totalOrders.toLocaleString("en-IN")} orders`;
    return true;
  } catch (error) {
    if (requestId !== ordersRequest) return false;
    if (handleAdminAuthError(error)) return false;
    ordersMessage.textContent = `Orders load nahi hue: ${error.message}`;
    ordersMessage.classList.add("error");
    return false;
  }
}

async function checkGalleryMigration() {
  const warning = document.getElementById("galleryMigrationWarning");
  const message = warning.querySelector(".migration-warning-message");
  try {
    await checkProductGallerySchema(adminToken);
    await checkStoreCommerceSchema(adminToken);
    warning.hidden = true;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    const galleryMissing = /column products\.(image_urls|description) does not exist/i.test(error.message);
    const commerceMissing = /column store_orders\.(customer_phone|customer_pincode|payment_method|payment_status|coupon_code|discount|fulfillment_method|delivery_slot_date|delivery_slot) does not exist|store_coupons.*(does not exist|not found|schema cache)|store_product_reviews.*(does not exist|not found|schema cache)|function public\.(get_store_admin_reviews|create_store_order_v3|get_store_admin_dashboard_v2) does not exist|Could not find the function public\.(get_store_admin_reviews|create_store_order_v3|get_store_admin_dashboard_v2)/i.test(error.message);
    message.textContent = galleryMissing
      ? "Product photos migration SQL run karein. Naye checkout/report features ke liye commerce migration bhi run karein."
      : commerceMissing
        ? "Checkout, reviews, pickup, slots aur reports ke liye migration SQL run karein."
        : `Database setup check nahi ho saka: ${error.message}`;
    warning.hidden = false;
    console.error("Product gallery schema check failed:", error);
  }
}

async function authenticate(email, password) {
  loginError.textContent = "";
  try {
    adminToken = await signInAdmin(email, password);
    sessionStorage.setItem("poojaStoreAccessToken", adminToken);
    showAdmin();
    await Promise.all([loadAdminProducts(), loadAdminSettings(), loadAdminOrders(), loadAdminCoupons(), loadAdminDashboard(), loadAdminReviews(), checkGalleryMigration()]);
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    loginError.textContent = error.message;
  }
}

function localDateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
const reportEndDate = new Date();
const reportStartDate = new Date();
reportStartDate.setDate(reportStartDate.getDate() - 29);
document.getElementById("reportFrom").value = localDateValue(reportStartDate);
document.getElementById("reportTo").value = localDateValue(reportEndDate);

if (adminToken) {
  showAdmin();
  Promise.all([loadAdminProducts(), loadAdminSettings(), loadAdminOrders(), loadAdminCoupons(), loadAdminDashboard(), loadAdminReviews(), checkGalleryMigration()]);
}

loginForm.addEventListener("submit", event => {
  event.preventDefault();
  authenticate(
    document.getElementById("adminEmail").value.trim(),
    document.getElementById("adminPassword").value
  );
});

document.getElementById("logoutButton").addEventListener("click", () => {
  sessionStorage.removeItem("poojaStoreAccessToken");
  adminToken = "";
  window.location.reload();
});

function resetForm() {
  form.reset();
  document.getElementById("productId").value = "";
  document.getElementById("productSku").value = "";
  document.getElementById("imagePreview").querySelectorAll("img[data-object-url]").forEach(image => URL.revokeObjectURL(image.src));
  productImageUrls = [];
  selectedImageFiles = [];
  document.getElementById("imagePreview").replaceChildren();
  updateOfferDiscountPreview();
  document.getElementById("saveProduct").textContent = "Save product";
}

function editProduct(id) {
  const product = products.find(item => String(item.id) === String(id));
  if (!product) return;
  document.getElementById("productId").value = product.id;
  document.getElementById("productSku").value = product.sku;
  document.getElementById("name").value = product.name;
  document.getElementById("category").value = product.category;
  document.getElementById("price").value = product.price;
  document.getElementById("unit").value = product.unit || "";
  document.getElementById("description").value = product.description || "";
  document.getElementById("stockQuantity").value = product.stock_quantity ?? "";
  document.getElementById("offerPrice").value = product.offer_price ?? "";
  updateOfferDiscountPreview();
  document.getElementById("active").checked = product.active;
  document.getElementById("emoji").value = product.emoji || "";
  productImageUrls = productImages(product);
  selectedImageFiles = [];
  renderImagePreviews();
  document.getElementById("saveProduct").textContent = "Update product";
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function render() {
  const pageCount = Math.ceil(totalProducts / adminPageSize);
  document.getElementById("productCount").textContent = totalProducts.toLocaleString("en-IN");
  list.innerHTML = products.map(product => `
    <article class="admin-product">
      ${productImages(product).length
        ? `<img class="admin-thumb" src="${escapeHtml(productImages(product)[0])}" alt="${escapeHtml(product.name)}" loading="lazy">`
        : `<div class="admin-thumb emoji">${escapeHtml(product.emoji || "📦")}</div>`}
      <div>
        <strong>${escapeHtml(product.name)}</strong>
        <small>${escapeHtml(product.category)} · ${escapeHtml(product.unit || "No unit")} · ${
          product.stock_quantity === null || product.stock_quantity === undefined
            ? "Stock not tracked"
            : Number(product.stock_quantity) <= 0
              ? "Out of stock"
              : `${Number(product.stock_quantity)} in stock`
        }${productImageCountLabel(product)}${product.active ? "" : " · Hidden from shop"}</small>
      </div>
      <span class="admin-price">${product.offer_price !== null && product.offer_price !== undefined && Number(product.offer_price) < Number(product.price)
        ? `<del>₹${Number(product.price).toLocaleString("en-IN")}</del> ₹${Number(product.offer_price).toLocaleString("en-IN")}<small>${Math.round((Number(product.price) - Number(product.offer_price)) / Number(product.price) * 1000) / 10}% chhoot</small>`
        : `₹${Number(product.price).toLocaleString("en-IN")}`}</span>
      <div class="admin-actions">
        <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(product.id)}" aria-label="Edit">Edit</button>
        <button class="icon-button delete" type="button" data-action="delete" data-id="${escapeHtml(product.id)}" aria-label="Delete">×</button>
      </div>
    </article>
  `).join("");
  const pagination = document.getElementById("adminPagination");
  pagination.hidden = pageCount <= 1;
  document.getElementById("adminPreviousPage").disabled = currentPage === 0;
  document.getElementById("adminNextPage").disabled = currentPage >= pageCount - 1;
  document.getElementById("adminPageStatus").textContent =
    pageCount ? `${currentPage + 1} / ${pageCount} pages · ${totalProducts.toLocaleString("en-IN")} products` : "Koi product nahi mila.";
}

function renderAdminOrders() {
  const pageCount = Math.ceil(totalOrders / ordersPageSize);
  document.getElementById("orderCount").textContent = totalOrders.toLocaleString("en-IN");
  ordersList.innerHTML = orders.map(order => {
    const date = new Date(order.created_at).toLocaleString("en-IN");
    const items = (order.store_order_items || []).map(item =>
      `<li>${escapeHtml(item.product_name)} × ${Number(item.quantity)} — ₹${Number(item.line_total).toLocaleString("en-IN")}</li>`
    ).join("");
    const actions = {
      pending: [["confirmed", "Confirm karein"]],
      confirmed: [["preparing", "Taiyari shuru karein"]],
      preparing: [["ready", "Ready"]],
      ready: [["delivered", "Delivered"]]
    }[order.status] || [];
    if (order.status !== "delivered" && order.status !== "cancelled") {
      actions.push(["cancelled", "Cancel"]);
    }
    return `
      <article class="admin-order" data-order-id="${escapeHtml(order.id)}">
        <div class="admin-order-heading">
          <strong>${escapeHtml(orderStatusLabels[order.status] || order.status)}</strong>
          <time datetime="${escapeHtml(order.created_at)}">${escapeHtml(date)}</time>
        </div>
        <small>Reference: ${escapeHtml(order.tracking_code)}</small>
        <p><strong>${escapeHtml(order.customer_name)}</strong><br>
          ${order.customer_phone ? `<a href="tel:${escapeHtml(order.customer_phone)}">${escapeHtml(order.customer_phone)}</a><br>` : ""}
          ${escapeHtml(order.customer_address)}${order.customer_pincode ? `<br>Pincode: ${escapeHtml(order.customer_pincode)}` : ""}</p>
        <small>${order.fulfillment_method === "pickup"
          ? "Store pickup"
          : `Home delivery${order.delivery_slot_date ? ` · ${escapeHtml(order.delivery_slot_date)} · ${escapeHtml(order.delivery_slot)}` : ""}`}</small>
        <ul>${items}</ul>
        <small>Payment: ${escapeHtml(paymentMethodLabels[order.payment_method] || order.payment_method || "Cash on delivery")} · ${escapeHtml(order.payment_status || "pending")}${order.coupon_code ? ` · Coupon ${escapeHtml(order.coupon_code)}` : ""}</small>
        <div class="admin-order-total">Total: ₹${Number(order.total).toLocaleString("en-IN")}</div>
        <div class="admin-order-actions">
          ${order.discount > 0 ? `<span class="order-discount">Coupon discount: −₹${Number(order.discount).toLocaleString("en-IN")}</span>` : ""}
          ${actions.map(([status, label]) =>
            `<button class="${status === "cancelled" ? "secondary-button" : "primary-button"}" type="button" data-order-status="${status}">${label}</button>`
          ).join("")}
          ${order.payment_status !== "paid" ? `<button class="secondary-button" type="button" data-payment-status="paid">Payment verify / paid</button>` : ""}
        </div>
      </article>
    `;
  }).join("") || `<p class="admin-list-note">Abhi koi order nahi aaya.</p>`;
  const pagination = document.getElementById("ordersPagination");
  pagination.hidden = pageCount <= 1;
  document.getElementById("ordersPreviousPage").disabled = ordersPage === 0;
  document.getElementById("ordersNextPage").disabled = ordersPage >= pageCount - 1;
  document.getElementById("ordersPageStatus").textContent =
    pageCount ? `${ordersPage + 1} / ${pageCount} pages · ${totalOrders.toLocaleString("en-IN")} orders` : "";
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

function recordsFromCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("CSV mein heading aur kam se kam ek product hona chahiye.");
  const headers = rows[0].map(header => header.replace(/^\uFEFF/, "").trim().toLowerCase());
  const column = (...names) => names.map(name => headers.indexOf(name)).find(index => index !== -1);
  const nameColumn = column("name", "product name");
  const priceColumn = column("price");
  if (nameColumn === undefined || priceColumn === undefined) {
    throw new Error("CSV mein Name aur Price columns zaroori hain.");
  }
  const idColumn = column("product id", "sku", "id");
  const categoryColumn = column("category");
  const unitColumn = column("unit", "pack / quantity");
  const imageColumn = column("image url", "image");
  const imagesColumn = column("image urls", "images");
  const descriptionColumn = column("description", "product details");
  const availableColumn = column("available", "active");
  const stockColumn = column("stock", "stock quantity", "quantity");
  const offerColumn = column("offer price", "sale price");

  return rows.slice(1).map((row, index) => {
    const name = (row[nameColumn] || "").trim();
    const price = Number((row[priceColumn] || "").replace(/[₹,\s]/g, ""));
    if (!name || !Number.isFinite(price) || price < 0) {
      throw new Error(`CSV row ${index + 2}: product naam ya price galat hai.`);
    }
    const availability = availableColumn === undefined
      ? true
      : !["false", "no", "0", "out of stock", "unavailable"].includes((row[availableColumn] || "").trim().toLowerCase());
    const suppliedSku = idColumn === undefined ? "" : (row[idColumn] || "").trim();
    const stockText = stockColumn === undefined ? "" : (row[stockColumn] || "").trim();
    const stock = stockText === "" ? null : Number(stockText);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
      throw new Error(`CSV row ${index + 2}: stock 0 ya usse bada poora number hona chahiye.`);
    }
    const offerText = offerColumn === undefined ? "" : (row[offerColumn] || "").replace(/[₹,\s]/g, "").trim();
    const offer = offerText === "" ? null : Number(offerText);
    if (offer !== null && (!Number.isFinite(offer) || offer < 0 || offer >= price)) {
      throw new Error(`CSV row ${index + 2}: offer price normal price se kam hona chahiye.`);
    }
    const multipleImageText = imagesColumn === undefined ? "" : (row[imagesColumn] || "").trim();
    const singleImageText = imageColumn === undefined ? "" : (row[imageColumn] || "").trim();
    const imageUrls = (multipleImageText || singleImageText)
      .split("|").map(url => url.trim()).filter(Boolean);
    if (imageUrls.length > 3) {
      throw new Error(`CSV row ${index + 2}: ek product ke liye adhiktam 3 photo URLs dein.`);
    }
    return {
      sku: suppliedSku || createSku(),
      name,
      category: categoryColumn === undefined ? "Grocery" : (row[categoryColumn] || "Grocery").trim(),
      price,
      unit: unitColumn === undefined ? "" : (row[unitColumn] || "").trim(),
      image_url: imageUrls[0] || null,
      image_urls: imageUrls,
      description: descriptionColumn === undefined ? "" : (row[descriptionColumn] || "").trim(),
      active: availability,
      stock_quantity: stock,
      offer_price: offer
    };
  });
}

document.getElementById("imageFile").addEventListener("change", event => {
  const files = Array.from(event.target.files);
  if (!files.length) return;
  const validTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (productImageUrls.length + files.length > 3 ||
      files.some(file => file.size > 10 * 1024 * 1024 || !validTypes.includes(file.type))) {
    setMessage("Ek product ke liye adhiktam 3 JPEG, PNG, WebP ya GIF photos dein; har photo 10 MB tak ho.", true);
    event.target.value = "";
    return;
  }
  selectedImageFiles = files;
  renderImagePreviews();
  setMessage("");
});

document.getElementById("imagePreview").addEventListener("click", event => {
  const button = event.target.closest("button[data-image-source]");
  if (!button) return;
  const index = Number(button.dataset.imageIndex);
  if (button.dataset.imageSource === "saved") productImageUrls.splice(index, 1);
  if (button.dataset.imageSource === "pending") selectedImageFiles.splice(index, 1);
  renderImagePreviews();
});

document.getElementById("price").addEventListener("input", updateOfferDiscountPreview);
document.getElementById("offerPrice").addEventListener("input", updateOfferDiscountPreview);
updateOfferDiscountPreview();

form.addEventListener("submit", async event => {
  event.preventDefault();
  const saveButton = document.getElementById("saveProduct");
  const productId = document.getElementById("productId").value;
  const sku = document.getElementById("productSku").value || createSku();
  const product = {
    sku,
    name: document.getElementById("name").value.trim(),
    category: document.getElementById("category").value.trim(),
    price: Number(document.getElementById("price").value),
    unit: document.getElementById("unit").value.trim(),
    description: document.getElementById("description").value.trim(),
    stock_quantity: document.getElementById("stockQuantity").value === ""
      ? null
      : Number(document.getElementById("stockQuantity").value),
    offer_price: document.getElementById("offerPrice").value === ""
      ? null
      : Number(document.getElementById("offerPrice").value),
    active: document.getElementById("active").checked,
    emoji: document.getElementById("emoji").value.trim() || "📦",
    image_url: productImageUrls[0] || null,
    image_urls: [...productImageUrls]
  };
  if (productId) product.id = Number(productId);
  if (product.stock_quantity !== null && (!Number.isInteger(product.stock_quantity) || product.stock_quantity < 0)) {
    setMessage("Stock quantity 0 ya usse bada poora number hona chahiye.", true);
    return;
  }
  if (product.offer_price !== null &&
      (!Number.isFinite(product.offer_price) || product.offer_price < 0 || product.offer_price >= product.price)) {
    setMessage("Offer price normal price se kam hona chahiye.", true);
    return;
  }

  saveButton.disabled = true;
  try {
    setMessage(selectedImageFiles.length ? "Photos upload aur product save ho rahe hain..." : "Product save ho raha hai...");
    const uploadedImages = await Promise.all(selectedImageFiles.map(file => uploadProductImage(file, sku, adminToken)));
    product.image_urls = [...productImageUrls, ...uploadedImages];
    product.image_url = product.image_urls[0] || null;
    const savedProduct = await saveProduct(product, adminToken);
    if (!savedProduct) throw new Error("Product save response nahi mila.");
    resetForm();
    if (await loadAdminProducts()) {
      setMessage("Product save ho gaya. Customer app mein 30 seconds ke andar ya refresh par update ho jayega.");
    }
  } catch (error) {
    setMessage(`Product save nahi hua: ${error.message}`, true);
  } finally {
    saveButton.disabled = false;
  }
});

list.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === "edit") {
    editProduct(id);
    return;
  }
  const product = products.find(item => String(item.id) === String(id));
  if (!product || !confirm(`"${product.name}" delete karna hai?`)) return;
  button.disabled = true;
  try {
    await deleteProduct(id, adminToken);
    if (await loadAdminProducts()) setMessage("Product delete ho gaya.");
  } catch (error) {
    setMessage(`Delete nahi hua: ${error.message}`, true);
    button.disabled = false;
  }
});

ordersList.addEventListener("click", async event => {
  const button = event.target.closest("button[data-order-status], button[data-payment-status]");
  if (!button) return;
  const card = button.closest("[data-order-id]");
  const order = orders.find(item => String(item.id) === card.dataset.orderId);
  if (!order) return;
  if (button.dataset.paymentStatus === "paid" &&
      !confirm(`Order ${order.tracking_code} ka payment receive aur verify ho gaya hai?`)) return;
  if (button.dataset.orderStatus === "cancelled" &&
      !confirm(`Order ${order.tracking_code} cancel karna hai?`)) return;
  card.querySelectorAll("button").forEach(item => { item.disabled = true; });
  try {
    if (button.dataset.paymentStatus) {
      await updateStoreOrderPaymentStatus(order.id, button.dataset.paymentStatus, adminToken);
    } else {
      await updateStoreOrderStatus(order.id, button.dataset.orderStatus, adminToken);
    }
    const stockChanged = button.dataset.orderStatus === "confirmed" ||
      (button.dataset.orderStatus === "cancelled" && ["confirmed", "preparing", "ready"].includes(order.status));
    const [ordersLoaded] = await Promise.all([
      loadAdminOrders(),
      stockChanged ? loadAdminProducts() : Promise.resolve(true)
    ]);
    if (ordersLoaded) {
      ordersMessage.textContent = button.dataset.paymentStatus
        ? "Payment status paid mark hua."
        : `Order ${orderStatusLabels[button.dataset.orderStatus].toLowerCase()}.`;
    }
  } catch (error) {
    ordersMessage.textContent = `Order update nahi hua: ${error.message}`;
    ordersMessage.classList.add("error");
    card.querySelectorAll("button").forEach(item => { item.disabled = false; });
  }
});

document.getElementById("adminSearch").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentPage = 0;
    loadAdminProducts();
  }, 250);
});
document.getElementById("adminPreviousPage").addEventListener("click", () => {
  if (currentPage === 0) return;
  currentPage -= 1;
  loadAdminProducts();
});
document.getElementById("adminNextPage").addEventListener("click", () => {
  if ((currentPage + 1) * adminPageSize >= totalProducts) return;
  currentPage += 1;
  loadAdminProducts();
});
document.getElementById("ordersPreviousPage").addEventListener("click", () => {
  if (ordersPage === 0) return;
  ordersPage -= 1;
  loadAdminOrders();
});
document.getElementById("ordersNextPage").addEventListener("click", () => {
  if ((ordersPage + 1) * ordersPageSize >= totalOrders) return;
  ordersPage += 1;
  loadAdminOrders();
});
document.getElementById("refreshOrders").addEventListener("click", loadAdminOrders);
document.getElementById("refreshReviews").addEventListener("click", loadAdminReviews);
document.getElementById("adminReviews").addEventListener("click", async event => {
  const button = event.target.closest("button[data-review-status]");
  if (!button) return;
  const card = button.closest("[data-review-id]");
  const message = document.getElementById("reviewsMessage");
  const review = pendingReviews.find(item => String(item.id) === card.dataset.reviewId);
  if (!review) return;
  card.querySelectorAll("button").forEach(item => { item.disabled = true; });
  message.classList.remove("error");
  try {
    await updateStoreProductReview(review.id, button.dataset.reviewStatus, adminToken);
    await loadAdminReviews();
    message.textContent = `Review ${button.dataset.reviewStatus === "approved" ? "approve" : "reject"} ho gaya.`;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Review update nahi hua: ${error.message}`;
    message.classList.add("error");
    card.querySelectorAll("button").forEach(item => { item.disabled = false; });
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && adminToken) loadAdminOrders();
});
setInterval(() => {
  if (document.visibilityState === "visible" && adminToken) loadAdminOrders();
}, 30000);
document.getElementById("cancelEdit").addEventListener("click", resetForm);
document.getElementById("addProduct").addEventListener("click", () => {
  resetForm();
  document.getElementById("name").focus();
});

const quickAddDialog = document.getElementById("quickAddDialog");
document.getElementById("quickAddProduct").addEventListener("click", () => {
  document.getElementById("quickAddForm").reset();
  document.getElementById("quickAddMessage").textContent = "";
  quickAddDialog.showModal();
  document.getElementById("quickName").focus();
});

function closeQuickAdd() {
  quickAddDialog.close();
}

document.getElementById("closeQuickAdd").addEventListener("click", closeQuickAdd);
document.getElementById("cancelQuickAdd").addEventListener("click", closeQuickAdd);
document.getElementById("quickAddForm").addEventListener("submit", async event => {
  event.preventDefault();
  const name = document.getElementById("quickName").value.trim();
  const price = Number(document.getElementById("quickPrice").value);
  const stockText = document.getElementById("quickStock").value.trim();
  const stock = stockText === "" ? null : Number(stockText);
  const message = document.getElementById("quickAddMessage");
  const saveButton = document.getElementById("saveQuickProduct");
  message.classList.remove("error");

  if (!name || !Number.isFinite(price) || price < 0) {
    message.textContent = "Product naam aur sahi price bharein.";
    message.classList.add("error");
    return;
  }
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
    message.textContent = "Stock 0 ya usse bada poora number hona chahiye.";
    message.classList.add("error");
    return;
  }

  saveButton.disabled = true;
  message.textContent = "Naya saman save ho raha hai...";
  try {
    const savedProduct = await saveProduct({
      sku: createSku(),
      name,
      category: document.getElementById("quickCategory").value,
      price,
      unit: document.getElementById("quickUnit").value.trim(),
      stock_quantity: stock,
      offer_price: null,
      active: true,
      emoji: "📦",
      image_url: null
    }, adminToken);
    if (!savedProduct) throw new Error("Product save response nahi mila.");

    document.getElementById("adminSearch").value = "";
    currentPage = 0;
    closeQuickAdd();
    await loadAdminProducts();
    setMessage("Naya saman add ho gaya. Customer app mein Naye saman pehle filter par turant dikhega.");
    document.getElementById("adminProducts")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    message.textContent = `Naya saman add nahi hua: ${error.message}`;
    message.classList.add("error");
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("csvFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const records = recordsFromCsv(await file.text());
    setMessage(`${records.length.toLocaleString("en-IN")} products import ho rahe hain...`);
    await importProducts(records, adminToken, (imported, total) => {
      setMessage(`${imported.toLocaleString("en-IN")} / ${total.toLocaleString("en-IN")} products import ho rahe hain...`);
    });
    currentPage = 0;
    if (await loadAdminProducts()) {
      setMessage(`${records.length.toLocaleString("en-IN")} products import ho gaye.`);
    }
  } catch (error) {
    setMessage(`CSV import nahi hua: ${error.message}`, true);
  } finally {
    event.target.value = "";
  }
});

document.getElementById("refreshDashboard").addEventListener("click", loadAdminDashboard);

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

document.getElementById("exportOrders").addEventListener("click", async event => {
  const button = event.currentTarget;
  const message = document.getElementById("dashboardMessage");
  const fromDate = document.getElementById("reportFrom").value;
  const toDate = document.getElementById("reportTo").value;
  if (!fromDate || !toDate || fromDate > toDate) {
    message.textContent = "CSV ke liye sahi start aur end date chunein.";
    message.classList.add("error");
    return;
  }
  button.disabled = true;
  message.textContent = "Orders CSV taiyar ho rahi hai...";
  try {
    const rows = await exportStoreOrders(
      fromDate,
      toDate,
      adminToken
    );
    const header = ["Created at", "Order reference", "Status", "Fulfillment", "Delivery date", "Delivery time", "Name", "Phone", "Address", "Pincode",
      "Payment method", "Payment status", "Coupon", "Discount", "Subtotal", "Delivery", "Total", "Items"];
    const body = rows.map(order => [
      order.created_at,
      order.tracking_code,
      order.status,
      order.fulfillment_method || "delivery",
      order.delivery_slot_date,
      order.delivery_slot,
      order.customer_name,
      order.customer_phone,
      order.customer_address,
      order.customer_pincode,
      paymentMethodLabels[order.payment_method] || order.payment_method,
      order.payment_status,
      order.coupon_code,
      order.discount,
      order.subtotal,
      order.delivery_fee,
      order.total,
      (order.store_order_items || []).map(item => `${item.product_name} x${item.quantity}`).join("; ")
    ]);
    const csv = [header, ...body].map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `pooja-store-orders-${fromDate}-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    message.textContent = `${rows.length} orders ka CSV download ho gaya.`;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Orders export nahi hua: ${error.message}`;
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
});

document.getElementById("exportBackup").addEventListener("click", async event => {
  const button = event.currentTarget;
  const message = document.getElementById("dashboardMessage");
  if (!confirm("Backup mein customer ke phone, address aur orders honge. Is file ko private jagah par hi rakhein. Download karein?")) return;
  button.disabled = true;
  message.classList.remove("error");
  message.textContent = "Private backup taiyar ho raha hai...";
  try {
    const [allProducts, allOrders, settings, allCoupons, pending, approved, rejected] = await Promise.all([
      fetchProducts({ token: adminToken, includeInactive: true }),
      fetchAllAdminOrders(adminToken),
      fetchStoreSettings({ token: adminToken }),
      fetchStoreCoupons(adminToken),
      fetchStoreAdminReviews("pending", adminToken),
      fetchStoreAdminReviews("approved", adminToken),
      fetchStoreAdminReviews("rejected", adminToken)
    ]);
    const backup = {
      format_version: 1,
      created_at: new Date().toISOString(),
      products: allProducts,
      orders: allOrders,
      coupons: allCoupons,
      settings,
      reviews: { pending, approved, rejected }
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `pooja-store-backup-${localDateValue(new Date())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    message.textContent = `Private backup download ho gaya: ${allProducts.length} products, ${allOrders.length} orders.`;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Backup download nahi hua: ${error.message}`;
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
});

function resetCouponForm() {
  document.getElementById("couponForm").reset();
  document.getElementById("couponId").value = "";
  document.getElementById("couponMinimum").value = "0";
  document.getElementById("couponActive").checked = true;
  document.getElementById("couponsMessage").textContent = "";
}

function dateTimeInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

document.getElementById("couponForm").addEventListener("submit", async event => {
  event.preventDefault();
  const message = document.getElementById("couponsMessage");
  const value = Number(document.getElementById("couponValue").value);
  const type = document.getElementById("couponType").value;
  const minimum = Number(document.getElementById("couponMinimum").value || 0);
  const maximumText = document.getElementById("couponMaximum").value.trim();
  const limitText = document.getElementById("couponLimit").value.trim();
  const startsText = document.getElementById("couponStarts").value;
  const expiresText = document.getElementById("couponExpires").value;
  const starts = startsText ? new Date(startsText).toISOString() : null;
  const expires = expiresText ? new Date(expiresText).toISOString() : null;
  if (!Number.isFinite(value) || value <= 0 || (type === "percent" && value > 100) ||
      !Number.isFinite(minimum) || minimum < 0) {
    message.textContent = "Discount aur minimum cart amount sahi bharein.";
    message.classList.add("error");
    return;
  }
  if (maximumText && (!Number.isFinite(Number(maximumText)) || Number(maximumText) < 0)) {
    message.textContent = "Maximum discount 0 ya usse zyada hona chahiye.";
    message.classList.add("error");
    return;
  }
  if (limitText && (!Number.isInteger(Number(limitText)) || Number(limitText) < 1)) {
    message.textContent = "Use limit 1 ya usse zyada poora number hona chahiye.";
    message.classList.add("error");
    return;
  }
  if (starts && expires && starts >= expires) {
    message.textContent = "Expiry time, start time ke baad hona chahiye.";
    message.classList.add("error");
    return;
  }

  const saveButton = document.getElementById("saveCoupon");
  saveButton.disabled = true;
  message.classList.remove("error");
  message.textContent = "Coupon save ho raha hai...";
  try {
    const coupon = {
      id: document.getElementById("couponId").value || undefined,
      code: document.getElementById("couponCodeAdmin").value.trim().toUpperCase(),
      discount_type: type,
      discount_value: value,
      minimum_subtotal: minimum,
      max_discount: maximumText ? Number(maximumText) : null,
      usage_limit: limitText ? Number(limitText) : null,
      starts_at: starts,
      expires_at: expires,
      active: document.getElementById("couponActive").checked
    };
    const saved = await saveStoreCoupon(coupon, adminToken);
    if (!saved) throw new Error("Coupon save response nahi mila.");
    await loadAdminCoupons();
    resetCouponForm();
    message.textContent = `Coupon ${saved.code} save ho gaya.`;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Coupon save nahi hua: ${error.message}`;
    message.classList.add("error");
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("resetCoupon").addEventListener("click", resetCouponForm);
document.getElementById("couponsList").addEventListener("click", async event => {
  const button = event.target.closest("button[data-coupon-action]");
  if (!button) return;
  const article = button.closest("[data-coupon-id]");
  const coupon = coupons.find(item => String(item.id) === article.dataset.couponId);
  if (!coupon) return;
  const message = document.getElementById("couponsMessage");
  if (button.dataset.couponAction === "edit") {
    document.getElementById("couponId").value = coupon.id;
    document.getElementById("couponCodeAdmin").value = coupon.code;
    document.getElementById("couponType").value = coupon.discount_type;
    document.getElementById("couponValue").value = coupon.discount_value;
    document.getElementById("couponMinimum").value = coupon.minimum_subtotal;
    document.getElementById("couponMaximum").value = coupon.max_discount ?? "";
    document.getElementById("couponLimit").value = coupon.usage_limit ?? "";
    document.getElementById("couponStarts").value = dateTimeInputValue(coupon.starts_at);
    document.getElementById("couponExpires").value = dateTimeInputValue(coupon.expires_at);
    document.getElementById("couponActive").checked = coupon.active;
    document.getElementById("couponForm").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (!confirm(`${coupon.code} coupon delete karna hai?`)) return;
  button.disabled = true;
  try {
    await deleteStoreCoupon(coupon.id, adminToken);
    await loadAdminCoupons();
    message.textContent = `${coupon.code} coupon delete ho gaya.`;
  } catch (error) {
    if (handleAdminAuthError(error)) return;
    message.textContent = `Coupon delete nahi hua: ${error.message}`;
    message.classList.add("error");
  }
});

function parseDeliveryZoneFees(value) {
  const fees = {};
  for (const line of value.split(/\r?\n/).map(item => item.trim()).filter(Boolean)) {
    const match = line.match(/^([1-9]\d{5})\s*:\s*(\d+(?:\.\d{1,2})?)$/);
    if (!match || Object.prototype.hasOwnProperty.call(fees, match[1])) {
      throw new Error(`Pincode charge line sahi nahi hai ya repeat hai: ${line}`);
    }
    fees[match[1]] = Number(match[2]);
  }
  return fees;
}

function parseDeliverySlots(value) {
  const slots = value.split(/\r?\n/).map(item => item.trim()).filter(Boolean);
  if (slots.length > 10 || slots.some(slot => slot.length > 60) || new Set(slots).size !== slots.length) {
    throw new Error("Adhiktam 10 unique delivery time windows likhein; har line 60 characters tak ho.");
  }
  return slots;
}

function parseOptionalHttpUrl(value, label) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    return url.href;
  } catch {
    throw new Error(`${label} ka valid http/https link dalein.`);
  }
}

document.getElementById("storeSettingsForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("saveSettings");
  const message = document.getElementById("settingsMessage");
  const feeValue = document.getElementById("deliveryFee").value.trim();
  const fee = feeValue === "" ? "" : Number(feeValue);
  if (fee !== "" && (!Number.isFinite(fee) || fee < 0)) {
    message.textContent = "Delivery charge 0 ya usse zyada hona chahiye.";
    message.classList.add("error");
    return;
  }
  const minimumValue = document.getElementById("deliveryMinimum").value.trim();
  const minimum = minimumValue === "" ? 0 : Number(minimumValue);
  const thresholdValue = document.getElementById("lowStockThreshold").value.trim();
  const threshold = thresholdValue === "" ? 5 : Number(thresholdValue);
  const phone = document.getElementById("storePhone").value.trim().replace(/[^\d+]/g, "");
  const upiId = document.getElementById("upiId").value.trim();
  const qrFile = document.getElementById("upiQrFile").files[0];
  const bannerFile = document.getElementById("storeBannerFile").files[0];
  let zones;
  let deliverySlots;
  let mapUrl;
  let bannerLink;
  try {
    zones = parseDeliveryZoneFees(document.getElementById("deliveryZoneFees").value);
    deliverySlots = parseDeliverySlots(document.getElementById("deliverySlots").value);
    mapUrl = parseOptionalHttpUrl(document.getElementById("storeMapUrl").value, "Google Maps");
    bannerLink = parseOptionalHttpUrl(document.getElementById("storeBannerLinkInput").value, "Banner");
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
    return;
  }
  if (!Number.isFinite(minimum) || minimum < 0) {
    message.textContent = "Minimum order 0 ya usse zyada hona chahiye.";
    message.classList.add("error");
    return;
  }
  if (!Number.isInteger(threshold) || threshold < 0) {
    message.textContent = "Low-stock threshold 0 ya usse zyada poora number hona chahiye.";
    message.classList.add("error");
    return;
  }
  if (phone && !/^\+?\d{10,15}$/.test(phone)) {
    message.textContent = "Phone number 10 se 15 digits ka hona chahiye.";
    message.classList.add("error");
    return;
  }
  if (upiId && !/^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/.test(upiId)) {
    message.textContent = "UPI ID ka format sahi nahi hai (jaise name@bank).";
    message.classList.add("error");
    return;
  }
  if (qrFile && (qrFile.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(qrFile.type))) {
    message.textContent = "UPI QR image JPEG, PNG, ya WebP mein aur 5 MB se chhoti honi chahiye.";
    message.classList.add("error");
    return;
  }
  if (bannerFile && (bannerFile.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(bannerFile.type))) {
    message.textContent = "Banner image JPEG, PNG, ya WebP mein aur 5 MB se chhoti honi chahiye.";
    message.classList.add("error");
    return;
  }
  button.disabled = true;
  message.classList.remove("error");
  try {
    if (qrFile) storeUpiQrUrl = await uploadStorePaymentQr(qrFile, adminToken);
    if (bannerFile) storeBannerImageUrl = await uploadStoreBannerImage(bannerFile, adminToken);
    if (document.getElementById("clearStoreBannerImage").dataset.clear === "true") {
      storeBannerImageUrl = "";
    }
    await saveStoreSettings({
      opening_hours: document.getElementById("openingHours").value.trim(),
      store_address: document.getElementById("storeAddressInput").value.trim(),
      store_map_url: mapUrl,
      store_phone: phone,
      upi_id: upiId,
      upi_qr_url: storeUpiQrUrl,
      delivery_area: document.getElementById("deliveryAreaInput").value.trim(),
      delivery_fee: String(fee),
      delivery_minimum: String(minimum),
      low_stock_threshold: String(threshold),
      return_policy: document.getElementById("returnPolicyInput").value.trim(),
      delivery_zone_fees: JSON.stringify(zones),
      store_banner_text: document.getElementById("storeBannerTextInput").value.trim(),
      store_banner_image_url: storeBannerImageUrl,
      store_banner_link_url: bannerLink,
      delivery_slots: JSON.stringify(deliverySlots)
    }, adminToken);
    document.getElementById("upiQrFile").value = "";
    document.getElementById("storeBannerFile").value = "";
    document.getElementById("clearStoreBannerImage").dataset.clear = "false";
    message.textContent = "Dukaan, banner aur delivery details save ho gayi.";
    await Promise.all([loadAdminSettings(), loadAdminDashboard()]);
  } catch (error) {
    message.textContent = `Details save nahi hui: ${error.message}`;
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
});

document.getElementById("upiQrFile").addEventListener("change", event => {
  const file = event.target.files[0];
  const preview = document.getElementById("upiQrPreview");
  if (!file) return;
  if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
  preview.dataset.objectUrl = URL.createObjectURL(file);
  preview.src = preview.dataset.objectUrl;
  preview.hidden = false;
});

document.getElementById("storeBannerFile").addEventListener("change", event => {
  const file = event.target.files[0];
  const preview = document.getElementById("storeBannerPreview");
  if (!file) return;
  if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
  preview.dataset.objectUrl = URL.createObjectURL(file);
  preview.src = preview.dataset.objectUrl;
  preview.hidden = false;
  document.getElementById("clearStoreBannerImage").dataset.clear = "false";
});

document.getElementById("clearStoreBannerImage").addEventListener("click", event => {
  document.getElementById("storeBannerFile").value = "";
  const preview = document.getElementById("storeBannerPreview");
  if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
  delete preview.dataset.objectUrl;
  preview.src = "";
  preview.hidden = true;
  event.currentTarget.dataset.clear = "true";
});
