const grid = document.getElementById("productGrid");
const searchInput = document.getElementById("searchInput");
const filters = document.getElementById("filters");
const pageSize = 24;
let products = [];
const productCache = new Map();
let totalProducts = 0;
let category = "All";
let currentPage = 0;
let cart = {};
let orderSubmitting = false;
let searchTimer;
let catalogRequest = 0;
let detailProduct = null;
let detailImageIndex = 0;
let appliedCoupon = null;
let reviewRequest = 0;
let currentTrackingCode = "";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatPrice(value) {
  return `₹${Number(value).toLocaleString("en-IN")}`;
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

function productPrice(product) {
  if (product.offer_price === null || product.offer_price === undefined || product.offer_price === "") {
    return Number(product.price);
  }
  const offer = Number(product.offer_price);
  return Number.isFinite(offer) && offer >= 0 && offer < Number(product.price)
    ? offer
    : Number(product.price);
}

function discountPercent(product) {
  const price = Number(product.price);
  return price > 0 && productPrice(product) < price
    ? Math.round((price - productPrice(product)) / price * 1000) / 10
    : 0;
}

function deliveryFee() {
  if (document.getElementById("fulfillmentMethod").value === "pickup") return 0;
  if (!storeSettingsLoaded) return null;
  const pincode = document.getElementById("customerPincode").value.trim();
  let zoneFees = {};
  try {
    zoneFees = JSON.parse(storeSettings.delivery_zone_fees || "{}");
  } catch (error) {
    console.error("Delivery zone settings are invalid:", error);
    return null;
  }
  if (Object.keys(zoneFees).length) {
    if (!/^[1-9]\d{5}$/.test(pincode)) return null;
    const zoneFee = Number(zoneFees[pincode]);
    return Number.isFinite(zoneFee) && zoneFee >= 0 ? zoneFee : null;
  }
  const value = storeSettings.delivery_fee;
  if (value === "" || value === null || value === undefined) return 0;
  const fee = Number(value);
  return Number.isFinite(fee) && fee >= 0 ? fee : null;
}

function minimumOrder() {
  const value = Number(storeSettings.delivery_minimum || 0);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function clearAppliedCoupon() {
  appliedCoupon = null;
  document.getElementById("couponStatus").textContent = "";
}

function renderProducts() {
  const pageCount = Math.ceil(totalProducts / pageSize);
  currentPage = Math.min(currentPage, Math.max(pageCount - 1, 0));
  const cards = products.map(product => {
    const outOfStock = product.stock_quantity !== null &&
      product.stock_quantity !== undefined &&
      Number(product.stock_quantity) <= 0;
    const hasOffer = discountPercent(product) > 0;
    const images = productImages(product);
    const stockLabel = outOfStock
      ? "Out of stock"
      : product.stock_quantity === null || product.stock_quantity === undefined
        ? "Available"
        : `${Number(product.stock_quantity)} available`;
    return `
      <article class="product-card${outOfStock ? " sold-out" : ""}">
        <div class="product-visual">
          <span class="product-category">${escapeHtml(product.category)}</span>
          ${hasOffer ? `<span class="offer-badge">${discountPercent(product)}% OFF</span>` : ""}
          <button class="product-image-trigger" type="button" data-details-id="${escapeHtml(product.id)}"
            aria-label="${escapeHtml(product.name)} ki tasveer aur jaankari dekhein">
            ${images.length
              ? `<img class="product-image" src="${escapeHtml(images[0])}" alt="${escapeHtml(product.name)}" loading="lazy">`
              : `<span>${escapeHtml(product.emoji || "📦")}</span>`}
            ${images.length > 1 ? `<span class="image-count">${images.length} photos</span>` : ""}
          </button>
        </div>
        <div class="product-info">
          <h3><button class="product-name-button" type="button" data-details-id="${escapeHtml(product.id)}">${escapeHtml(product.name)}</button></h3>
          <small class="product-unit">${escapeHtml(product.unit || " ")}</small>
          <span class="stock-status${outOfStock ? " out-of-stock" : ""}">${stockLabel}</span>
          <div class="product-meta">
            <span class="price-wrap">
              <span class="price">${formatPrice(productPrice(product))}</span>
              ${hasOffer ? `<del class="old-price">${formatPrice(product.price)}</del>` : ""}
            </span>
            <button class="add-button" type="button" data-id="${escapeHtml(product.id)}"
              aria-label="${escapeHtml(product.name)} cart mein dalein" ${outOfStock ? "disabled" : ""}>+</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  if (!products.length) {
    grid.innerHTML = `<p class="catalog-status">Is search/filter mein koi product nahi mila.</p>`;
  } else {
    grid.innerHTML = cards;
  }

  const pagination = document.getElementById("productPagination");
  pagination.hidden = pageCount <= 1;
  document.getElementById("previousPage").disabled = currentPage === 0;
  document.getElementById("nextPage").disabled = currentPage >= pageCount - 1;
  document.getElementById("pageStatus").textContent =
    pageCount ? `${currentPage + 1} / ${pageCount} · ${totalProducts} products` : "";
}

function renderCategories(categories = []) {
  const categoryNames = [...new Set(categories.filter(name => typeof name === "string" && name.trim()))];
  if (category !== "All" && !categoryNames.includes(category)) category = "All";
  const labels = { Grocery: "Kirana", All: "Sabhi" };
  filters.innerHTML = [
    `<button class="${category === "All" ? "active" : ""}" data-category="All" type="button">Sabhi</button>`,
    ...categoryNames.map(name => `<button class="${category === name ? "active" : ""}" data-category="${escapeHtml(name)}" type="button">${escapeHtml(labels[name] || name)}</button>`)
  ].join("");
}

function renderProductGallery() {
  const product = detailProduct;
  const images = productImages(product);
  const image = document.getElementById("detailProductImage");
  image.hidden = !images.length;
  document.getElementById("detailProductPlaceholder").hidden = images.length > 0;
  if (images.length) image.src = images[detailImageIndex];
  document.getElementById("productImageCount").textContent =
    images.length ? `${detailImageIndex + 1} / ${images.length}` : "Photo available nahi";
  document.getElementById("previousProductImage").hidden = images.length < 2;
  document.getElementById("nextProductImage").hidden = images.length < 2;
  document.getElementById("productThumbnails").innerHTML = images.map((url, index) => `
    <button class="product-thumbnail${index === detailImageIndex ? " active" : ""}" type="button" data-image-index="${index}"
      aria-label="Photo ${index + 1} dekhein">
      <img src="${escapeHtml(url)}" alt="">
    </button>
  `).join("");
}

function openProductDetails(product) {
  const dialog = document.getElementById("productDialog");
  detailProduct = product;
  detailImageIndex = 0;
  document.getElementById("detailProductName").textContent = product.name;
  document.getElementById("detailProductCategory").textContent = product.category;
  document.getElementById("detailProductUnit").textContent = product.unit || "";
  document.getElementById("detailProductDescription").textContent = product.description || "Is product ki aur jaankari ke liye dukaan se sampark karein.";
  const hasOffer = discountPercent(product) > 0;
  document.getElementById("detailProductPrice").innerHTML = `
    <strong>${formatPrice(productPrice(product))}</strong>
    ${hasOffer ? `<del>${formatPrice(product.price)}</del><span class="detail-discount">${discountPercent(product)}% chhoot</span>` : ""}
  `;
  const addButton = document.getElementById("detailAddButton");
  const outOfStock = product.stock_quantity !== null &&
    product.stock_quantity !== undefined && Number(product.stock_quantity) <= 0;
  addButton.disabled = outOfStock;
  addButton.textContent = outOfStock ? "Abhi stock mein nahi" : "Cart mein dalein";
  addButton.dataset.id = String(product.id);
  renderProductGallery();
  loadProductReviews(product.id);
  if (!dialog.open) dialog.showModal();
}

async function loadProductReviews(productId) {
  const requestId = ++reviewRequest;
  const summary = document.getElementById("productReviewSummary");
  const list = document.getElementById("productReviewList");
  summary.textContent = "Reviews load ho rahe hain...";
  list.replaceChildren();
  try {
    const result = await fetchStoreProductReviews(productId);
    if (requestId !== reviewRequest || String(detailProduct?.id) !== String(productId)) return;
    summary.textContent = result.review_count
      ? `${result.average_rating} / 5 · ${result.review_count} verified reviews`
      : "Abhi approved review nahi hai.";
    list.replaceChildren(...result.reviews.map(review => {
      const article = document.createElement("article");
      article.className = "product-review";
      const heading = document.createElement("strong");
      heading.textContent = `${review.rating} / 5 · ${review.customer}`;
      const text = document.createElement("p");
      text.textContent = review.review;
      article.append(heading, text);
      return article;
    }));
  } catch (error) {
    if (requestId !== reviewRequest) return;
    summary.textContent = `Reviews load nahi hue: ${error.message}`;
  }
}

function cartItems() {
  return Object.entries(cart).map(([id, qty]) => ({
    product: productCache.get(id),
    qty
  })).filter(item => item.product);
}

function renderCart() {
  const items = cartItems();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = items.reduce((sum, item) => sum + productPrice(item.product) * item.qty, 0);
  const pickup = document.getElementById("fulfillmentMethod").value === "pickup";
  const fee = deliveryFee();
  const discount = appliedCoupon ? Number(appliedCoupon.discount) : 0;
  const total = fee === null && items.length ? null : subtotal - discount + (fee || 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = total === null ? "Dukaan se confirm" : formatPrice(total);
  document.getElementById("checkoutTotal").textContent = total === null ? "Dukaan se confirm" : formatPrice(total);
  document.getElementById("cartTotalLabel").textContent = pickup ? "Total (store pickup)" : "Total (delivery charge sahit)";
  document.getElementById("checkoutTotalLabel").textContent = pickup ? "Total (store pickup)" : "Total (delivery charge sahit)";
  document.getElementById("cartItems").innerHTML = items.length ? items.map(item => `
    <div class="cart-row">
      ${productImages(item.product).length
        ? `<img class="emoji" src="${escapeHtml(productImages(item.product)[0])}" alt="">`
        : `<div class="emoji">${escapeHtml(item.product.emoji || "📦")}</div>`}
      <div>
        <strong>${escapeHtml(item.product.name)}</strong>
        <small>${escapeHtml(item.product.unit || "")} · ${formatPrice(productPrice(item.product))}</small>
      </div>
      <div class="qty">
        <button type="button" data-action="minus" data-id="${escapeHtml(item.product.id)}">−</button>
        <span>${item.qty}</span>
        <button type="button" data-action="plus" data-id="${escapeHtml(item.product.id)}">+</button>
      </div>
    </div>
  `).join("") : `<div class="empty-cart">Aapka cart abhi khaali hai</div>`;
  document.getElementById("checkoutSummary").innerHTML = items.length ? `${items.map(item => `
    <div class="checkout-summary-row">
      <span>${escapeHtml(item.product.name)} × ${item.qty}</span>
      <strong>${formatPrice(productPrice(item.product) * item.qty)}</strong>
    </div>
  `).join("")}${fee === null
    ? `<div class="checkout-summary-row"><span>Delivery charge</span><strong>Dukaan se confirm</strong></div>`
    : fee > 0
      ? `<div class="checkout-summary-row"><span>Delivery charge</span><strong>${formatPrice(fee)}</strong></div>`
      : ""}${discount > 0
        ? `<div class="checkout-summary-row coupon-discount"><span>Coupon ${escapeHtml(appliedCoupon.code)}</span><strong>−${formatPrice(discount)}</strong></div>`
        : ""}` : `<p>Aapka cart abhi khaali hai.</p>`;
  if (items.length && subtotal < minimumOrder()) {
    document.getElementById("checkoutSummary").insertAdjacentHTML("beforeend",
      `<p class="delivery-warning">Minimum order ${formatPrice(minimumOrder())} hai.</p>`);
  }
  document.getElementById("continueCheckout").disabled =
    !items.length || orderSubmitting || subtotal < minimumOrder();
}

function openCart() {
  document.getElementById("cartDrawer").classList.add("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "false");
  document.getElementById("overlay").classList.add("open");
}

function closeCart() {
  document.getElementById("cartDrawer").classList.remove("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "true");
  document.getElementById("overlay").classList.remove("open");
}

async function loadCategories() {
  try {
    const categories = await fetchProductCategories();
    renderCategories(categories);
  } catch (error) {
    console.error("Product categories load failed:", error);
    renderCategories(["Grocery", "Cosmetic", "Pooja", "Suhaag"]);
  }
}

async function loadCatalog() {
  const requestId = ++catalogRequest;
  const minPrice = document.getElementById("minPrice").value;
  const maxPrice = document.getElementById("maxPrice").value;
  if ([minPrice, maxPrice].some(value => value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
    grid.removeAttribute("aria-busy");
    grid.innerHTML = `<p class="catalog-status">Price 0 ya usse zyada number hona chahiye.</p>`;
    return;
  }
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
    grid.removeAttribute("aria-busy");
    grid.innerHTML = `<p class="catalog-status">Min price, max price se zyada nahi ho sakta.</p>`;
    return;
  }

  grid.setAttribute("aria-busy", "true");
  try {
    const result = await fetchCustomerProducts({
      search: searchInput.value,
      category,
      minPrice,
      maxPrice,
      sort: document.getElementById("sortProducts").value,
      page: currentPage,
      pageSize
    });
    if (requestId !== catalogRequest) return;
    products = result.products;
    for (const product of products) productCache.set(String(product.id), product);
    totalProducts = result.total;
    renderProducts();
    renderCart();
  } catch (error) {
    if (requestId !== catalogRequest) return;
    grid.innerHTML = `<p class="catalog-status">Products load nahi ho paaye. Internet check karke page dobara kholen.</p>`;
    console.error("Catalog load failed:", error);
  } finally {
    if (requestId === catalogRequest) grid.removeAttribute("aria-busy");
  }
}

function queueCatalogSearch() {
  currentPage = 0;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadCatalog, 250);
}

function showStoreSettings(settings) {
  const fee = settings.delivery_fee === "" || settings.delivery_fee === null || settings.delivery_fee === undefined
    ? ""
    : Number.isFinite(Number(settings.delivery_fee)) && Number(settings.delivery_fee) >= 0
      ? formatPrice(settings.delivery_fee)
      : "Dukaan se confirm karein";
  const entries = [
    ["storeHours", "Dukaan ka samay", settings.opening_hours],
    ["deliveryArea", "Delivery area", settings.delivery_area],
    ["deliveryCharge", "Delivery charge", fee],
    ["deliveryMinimum", "Minimum order", Number(settings.delivery_minimum) > 0 ? formatPrice(settings.delivery_minimum) : ""],
    ["returnPolicy", "Return / exchange policy", settings.return_policy]
  ];
  let hasDetails = false;
  for (const [id, label, value] of entries) {
    const element = document.getElementById(id);
    element.hidden = !value;
    element.textContent = value ? `${label}: ${value}` : "";
    hasDetails ||= Boolean(value);
  }
  document.getElementById("storeDetails").hidden = !hasDetails;
  if (settings.store_address) {
    document.getElementById("storeAddress").textContent = settings.store_address;
  }
  const directionsLink = document.getElementById("directionsLink");
  directionsLink.href = safeExternalUrl(settings.store_map_url) ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${settings.store_address || "Pooja General Store"}, Pooja General Store`)}`;
  const bannerText = document.getElementById("storeBannerText");
  const bannerImage = document.getElementById("storeBannerImage");
  const bannerLink = document.getElementById("storeBannerLink");
  bannerText.textContent = settings.store_banner_text || "";
  bannerImage.src = settings.store_banner_image_url || "";
  bannerImage.hidden = !settings.store_banner_image_url;
  bannerLink.href = safeExternalUrl(settings.store_banner_link_url) || "#products";
  bannerLink.textContent = settings.store_banner_link_url ? "Offer dekhein →" : "";
  bannerLink.hidden = !settings.store_banner_link_url;
  document.getElementById("storeBanner").hidden =
    !settings.store_banner_text && !settings.store_banner_image_url;
  updateDeliverySlotOptions(settings);
  updateFulfillmentFields();
  const phoneLink = document.getElementById("storePhoneLink");
  const phone = (settings.store_phone || "919893822480").replace(/[^\d+]/g, "");
  phoneLink.hidden = !phone;
  phoneLink.href = `tel:${phone}`;
  phoneLink.textContent = phone ? `Dukaan ko call karein: ${phone}` : "";
  let whatsappPhone = phone.replace(/\D/g, "");
  if (whatsappPhone.length === 10) whatsappPhone = `91${whatsappPhone}`;
  document.getElementById("whatsappLink").href =
    `https://wa.me/${whatsappPhone}?text=` +
    encodeURIComponent("Namaste Pooja General Store, mujhe products ke baare mein jaankari chahiye.");
  document.getElementById("upiPaymentOption").hidden = !settings.upi_id;
  if (!settings.upi_id && document.getElementById("paymentMethod").value === "upi") {
    document.getElementById("paymentMethod").value = "cash_on_delivery";
  }
  updatePaymentHelp();
}

function safeExternalUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function updateDeliverySlotOptions(settings) {
  const dateField = document.getElementById("deliverySlotFields");
  const windowField = document.getElementById("deliverySlotWindowField");
  const slotSelect = document.getElementById("deliverySlotWindow");
  let slots = [];
  try {
    slots = JSON.parse(settings.delivery_slots || "[]");
    if (!Array.isArray(slots) || slots.some(slot => typeof slot !== "string" || !slot.trim())) {
      throw new Error("Delivery slots ki setting sahi format mein nahi hai.");
    }
    document.getElementById("deliverySlotMessage").hidden = true;
  } catch (error) {
    console.error("Delivery slot settings are invalid:", error);
    document.getElementById("deliverySlotMessage").textContent = error.message;
    document.getElementById("deliverySlotMessage").hidden = false;
    slots = [];
  }
  slotSelect.replaceChildren(...slots.map(slot => {
    const option = document.createElement("option");
    option.value = slot;
    option.textContent = slot;
    return option;
  }));
  if (!slots.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Abhi koi slot set nahi";
    slotSelect.append(option);
  }
  dateField.hidden = !slots.length;
  windowField.hidden = !slots.length;
  const slotDate = document.getElementById("deliverySlotDate");
  const today = new Date();
  const localDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  slotDate.min = localDate(today);
  today.setDate(today.getDate() + 7);
  slotDate.max = localDate(today);
  slotDate.required = slots.length > 0;
  slotSelect.required = slots.length > 0;
}

function updateFulfillmentFields() {
  const pickup = document.getElementById("fulfillmentMethod").value === "pickup";
  const fields = document.getElementById("deliveryFields");
  fields.hidden = pickup;
  for (const id of ["customerAddress", "customerPincode"]) {
    const input = document.getElementById(id);
    input.disabled = pickup;
    input.required = !pickup;
  }
  const slotsRequired = !pickup && !document.getElementById("deliverySlotFields").hidden;
  document.getElementById("deliverySlotDate").required = slotsRequired;
  document.getElementById("deliverySlotWindow").required = slotsRequired;
  renderCart();
  updatePaymentHelp();
}

function updatePaymentHelp() {
  const hasUpi = Boolean(storeSettings.upi_id);
  const pickup = document.getElementById("fulfillmentMethod").value === "pickup";
  document.getElementById("paymentHelp").textContent =
    document.getElementById("paymentMethod").value === "upi" && hasUpi
      ? "UPI payment order ke baad khulega; payment dukaan dwara manually verify hoga."
      : pickup ? "Payment dukaan par pickup ke samay cash hoga." : "Payment delivery par cash hoga.";
}

async function loadStoreSettings() {
  try {
    storeSettings = await fetchStoreSettings();
    storeSettingsLoaded = true;
    showStoreSettings(storeSettings);
    renderCart();
  } catch (error) {
    console.error("Store details load failed:", error);
  }
}

grid.addEventListener("click", event => {
  if (orderSubmitting) return;
  const button = event.target.closest(".add-button");
  if (!button) return;
  const id = String(button.dataset.id);
  const product = products.find(item => String(item.id) === id);
  if (!product) return;
  const stock = product.stock_quantity;
  if (stock !== null && stock !== undefined && cart[id] >= Number(stock)) {
    alert("Maaf, itna stock available nahi hai.");
    return;
  }
  clearAppliedCoupon();
  cart[id] = (cart[id] || 0) + 1;
  renderCart();
  openCart();
});

filters.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  filters.querySelectorAll("button").forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  category = button.dataset.category;
  currentPage = 0;
  loadCatalog();
});

grid.addEventListener("click", event => {
  const trigger = event.target.closest("[data-details-id]");
  if (!trigger) return;
  const product = productCache.get(String(trigger.dataset.detailsId));
  if (product) openProductDetails(product);
});

document.getElementById("productThumbnails").addEventListener("click", event => {
  const button = event.target.closest("[data-image-index]");
  if (!button) return;
  detailImageIndex = Number(button.dataset.imageIndex);
  renderProductGallery();
});

function changeProductImage(offset) {
  if (!detailProduct) return;
  const images = productImages(detailProduct);
  detailImageIndex = (detailImageIndex + offset + images.length) % images.length;
  renderProductGallery();
}

document.getElementById("previousProductImage").addEventListener("click", () => changeProductImage(-1));
document.getElementById("nextProductImage").addEventListener("click", () => changeProductImage(1));
document.getElementById("closeProductDialog").addEventListener("click", () => document.getElementById("productDialog").close());
document.getElementById("detailAddButton").addEventListener("click", event => {
  const id = event.currentTarget.dataset.id;
  const product = productCache.get(String(id));
  if (!product) return;
  const stock = product.stock_quantity;
  if (stock !== null && stock !== undefined && (cart[id] || 0) >= Number(stock)) {
    alert("Maaf, itna stock available nahi hai.");
    return;
  }
  clearAppliedCoupon();
  cart[id] = (cart[id] || 0) + 1;
  renderCart();
  document.getElementById("productDialog").close();
  openCart();
});

searchInput.addEventListener("input", queueCatalogSearch);
document.getElementById("minPrice").addEventListener("input", queueCatalogSearch);
document.getElementById("maxPrice").addEventListener("input", queueCatalogSearch);
document.getElementById("sortProducts").addEventListener("change", queueCatalogSearch);
document.getElementById("previousPage").addEventListener("click", () => {
  currentPage -= 1;
  loadCatalog();
});
document.getElementById("nextPage").addEventListener("click", () => {
  currentPage += 1;
  loadCatalog();
});
document.getElementById("cartButton").addEventListener("click", openCart);
document.getElementById("closeCart").addEventListener("click", closeCart);
document.getElementById("overlay").addEventListener("click", closeCart);

document.getElementById("cartItems").addEventListener("click", event => {
  if (orderSubmitting) return;
  const button = event.target.closest("button");
  if (!button) return;
  const id = String(button.dataset.id);
  const item = cartItems().find(entry => String(entry.product.id) === id);
  if (!item) return;
  if (button.dataset.action === "plus") {
    const stock = item.product.stock_quantity;
    if (stock !== null && stock !== undefined && item.qty >= Number(stock)) {
      alert("Maaf, itna stock available nahi hai.");
      return;
    }
    clearAppliedCoupon();
    cart[id] += 1;
  }
  if (button.dataset.action === "minus") {
    clearAppliedCoupon();
    cart[id] -= 1;
    if (cart[id] <= 0) delete cart[id];
  }
  renderCart();
});

function createOrderMessage(order) {
  const lines = order.items.map(item =>
    `• ${item.name}${item.unit ? ` (${item.unit})` : ""} x ${item.quantity} = ${formatPrice(item.line_total)}`
  );
  const name = document.getElementById("customerName").value.trim();
  const phone = document.getElementById("customerPhone").value.trim();
  const address = document.getElementById("customerAddress").value.trim();
  const pincode = document.getElementById("customerPincode").value.trim();
  const fulfillment = order.fulfillment_method === "pickup"
    ? "Store pickup"
    : "Home delivery";
  const slotLine = order.delivery_slot_date
    ? `\nDelivery slot: ${order.delivery_slot_date} · ${order.delivery_slot}`
    : "";
  const deliveryLine = order.fulfillment_method === "pickup"
    ? "\nDelivery charge: nahi"
    : order.delivery_fee ? `\nDelivery charge: ${formatPrice(order.delivery_fee)}` : "";
  const discountLine = order.discount > 0 ? `\nCoupon ${order.coupon_code}: −${formatPrice(order.discount)}` : "";
  const payment = document.getElementById("paymentMethod").value === "upi"
    ? "UPI (payment pending)"
    : order.fulfillment_method === "pickup" ? "Cash at pickup" : "Cash on delivery";
  const addressLine = order.fulfillment_method === "pickup"
    ? "Order lena: Dukaan se pickup"
    : `Delivery address: ${address}\nPincode: ${pincode}`;
  return `Namaste Pooja General Store, mujhe ye order karna hai:\n\nOrder reference: ${order.tracking_code}\nCustomer: ${name}\nMobile: ${phone}\n${addressLine}\nFulfillment: ${fulfillment}${slotLine}\nPayment: ${payment}\n\n${lines.join("\n")}${discountLine}${deliveryLine}\n\nTotal: ${formatPrice(order.total)}`;
}

const orderStatusLabels = {
  pending: "Dukaan ki confirmation ka intezar",
  confirmed: "Order confirm ho gaya",
  preparing: "Order taiyar ho raha hai",
  ready: "Order taiyar hai",
  delivered: "Order deliver ho gaya",
  cancelled: "Order cancel ho gaya"
};

function showOrderStatus(order) {
  const output = document.getElementById("orderStatusOutput");
  currentTrackingCode = order.tracking_code;
  const fulfillment = order.fulfillment_method === "pickup"
    ? " · Dukaan se pickup"
    : order.delivery_slot_date
      ? ` · Delivery ${order.delivery_slot_date}, ${order.delivery_slot}`
      : "";
  output.textContent =
    `Order ${order.tracking_code} · ${orderStatusLabels[order.status] || order.status} · Total ${formatPrice(order.total)}${fulfillment}`;
  const items = document.getElementById("orderStatusItems");
  items.replaceChildren(...(order.items || []).map(item => {
    const line = document.createElement("li");
    line.textContent = `${item.name} × ${item.quantity}${item.unit ? ` ${item.unit}` : ""} — ${formatPrice(item.line_total)}`;
    return line;
  }));
  const reviewForm = document.getElementById("productReviewForm");
  const reviewableItems = (order.items || []).filter(item => item.product_id);
  reviewForm.hidden = order.status !== "delivered" || !reviewableItems.length;
  document.getElementById("reviewProduct").replaceChildren(...reviewableItems.map(item => {
    const option = document.createElement("option");
    option.value = item.product_id;
    option.textContent = item.name;
    return option;
  }));
  document.getElementById("reviewSubmitStatus").textContent = "";
}

async function checkStoreOrderStatus(trackingCode) {
  const output = document.getElementById("orderStatusOutput");
  const items = document.getElementById("orderStatusItems");
  const reviewForm = document.getElementById("productReviewForm");
  currentTrackingCode = "";
  reviewForm.hidden = true;
  output.textContent = "Order status dekha ja raha hai...";
  items.replaceChildren();
  try {
    const order = await fetchStoreOrderStatus(trackingCode);
    if (!order) {
      output.textContent = "Is code se koi order nahi mila. WhatsApp message ka code dobara check karein.";
      return;
    }
    showOrderStatus(order);
  } catch (error) {
    output.textContent = `Status load nahi hua: ${error.message}`;
  }
}

async function openWhatsApp() {
  if (orderSubmitting) return;
  if (!cartItems().length) {
    alert("Pehle cart mein product add karein.");
    return;
  }
  const fulfillmentMethod = document.getElementById("fulfillmentMethod").value;
  if (!document.getElementById("customerName").value.trim() ||
      !document.getElementById("customerPhone").value.trim() ||
      (fulfillmentMethod === "delivery" &&
        (!document.getElementById("customerAddress").value.trim() ||
         !document.getElementById("customerPincode").value.trim()))) {
    alert(fulfillmentMethod === "pickup"
      ? "Pickup order ke liye naam aur mobile number bharein."
      : "Order bhejne ke liye naam, mobile number, address aur pincode bharein.");
    return;
  }
  const subtotal = cartItems().reduce((sum, item) => sum + productPrice(item.product) * item.qty, 0);
  if (subtotal < minimumOrder()) {
    alert(`Minimum order ${formatPrice(minimumOrder())} hai.`);
    return;
  }
  const shippingFee = deliveryFee();
  if (fulfillmentMethod === "delivery" && shippingFee === null) {
    alert("Is pincode par delivery charge/availability confirm nahi ho paayi. Pincode check karein ya dukaan se sampark karein.");
    return;
  }
  const deliverySlotDate = document.getElementById("deliverySlotDate").value;
  const deliverySlot = document.getElementById("deliverySlotWindow").value;
  if (fulfillmentMethod === "delivery" && !document.getElementById("deliverySlotFields").hidden &&
      (!deliverySlotDate || !deliverySlot)) {
    document.getElementById("deliverySlotMessage").textContent = "Delivery date aur time slot chunein.";
    document.getElementById("deliverySlotMessage").hidden = false;
    return;
  }
  const enteredCoupon = document.getElementById("couponCode").value.trim().toUpperCase();
  if (enteredCoupon && (!appliedCoupon || appliedCoupon.code !== enteredCoupon)) {
    await applyCouponCode();
    return;
  }
  const button = document.getElementById("checkoutButton");
  if (button.disabled) return;
  orderSubmitting = true;
  renderCart();
  button.disabled = true;
  button.textContent = "Order save ho raha hai...";
  document.getElementById("checkoutStatus").textContent = "";
  document.getElementById("checkoutWhatsAppFallback").hidden = true;
  const whatsappWindow = window.open("about:blank", "_blank");
  try {
    const order = await createStoreOrder({
      customerName: document.getElementById("customerName").value.trim(),
      customerPhone: document.getElementById("customerPhone").value.trim(),
      customerAddress: fulfillmentMethod === "pickup"
        ? "Store pickup"
        : document.getElementById("customerAddress").value.trim(),
      customerPincode: fulfillmentMethod === "pickup"
        ? ""
        : document.getElementById("customerPincode").value.trim(),
      paymentMethod: document.getElementById("paymentMethod").value,
      couponCode: appliedCoupon?.code || "",
      fulfillmentMethod,
      deliverySlotDate: fulfillmentMethod === "delivery" ? deliverySlotDate : "",
      deliverySlot: fulfillmentMethod === "delivery" ? deliverySlot : "",
      items: cartItems().map(item => ({ id: item.product.id, quantity: item.qty }))
    });
    const code = order.tracking_code;
    document.getElementById("trackingCode").value = code;
    showOrderStatus({ ...order, status: "pending" });
    document.getElementById("checkoutStatus").textContent =
      `Order save ho gaya. Status dekhne ke liye reference code: ${code}`;
    const upiLink = document.getElementById("upiPaymentLink");
    const upiQr = document.getElementById("upiPaymentQr");
    if (order.payment_method === "upi" && storeSettings.upi_id) {
      const params = new URLSearchParams({
        pa: storeSettings.upi_id,
        pn: "Pooja General Store",
        am: Number(order.total).toFixed(2),
        cu: "INR",
        tn: `Order ${code}`
      });
      upiLink.href = `upi://pay?${params}`;
      upiLink.hidden = false;
      if (storeSettings.upi_qr_url) {
        upiQr.src = storeSettings.upi_qr_url;
        upiQr.hidden = false;
      } else {
        upiQr.hidden = true;
      }
      document.getElementById("paymentHelp").textContent =
        `Payment pending hai. UPI app se ${formatPrice(order.total)} pay karein; dukaan receipt verify karke status update karegi.`;
    } else {
      upiLink.hidden = true;
      upiQr.hidden = true;
      document.getElementById("paymentHelp").textContent =
        order.fulfillment_method === "pickup"
          ? "Payment: pickup ke samay cash."
          : "Payment: delivery par cash.";
    }
    cart = {};
    clearAppliedCoupon();
    renderCart();

    let whatsappPhone = (storeSettings.store_phone || "919893822480").replace(/\D/g, "");
    if (whatsappPhone.length === 10) whatsappPhone = `91${whatsappPhone}`;
    const whatsappUrl = `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(createOrderMessage(order))}`;
    const fallback = document.getElementById("checkoutWhatsAppFallback");
    fallback.href = whatsappUrl;
    if (whatsappWindow) {
      whatsappWindow.opener = null;
      whatsappWindow.location.href = whatsappUrl;
    } else {
      fallback.hidden = false;
    }
  } catch (error) {
    if (whatsappWindow) whatsappWindow.close();
    document.getElementById("checkoutStatus").textContent =
      `Order save nahi hua: ${error.message}. Aapka cart abhi safe hai.`;
  } finally {
    orderSubmitting = false;
    button.disabled = false;
    button.textContent = "Order confirm karein";
    renderCart();
  }
}

document.getElementById("continueCheckout").addEventListener("click", () => {
  if (!cartItems().length) return;
  document.getElementById("checkoutStatus").textContent = "";
  document.getElementById("checkoutWhatsAppFallback").hidden = true;
  document.getElementById("upiPaymentLink").hidden = true;
  document.getElementById("upiPaymentQr").hidden = true;
  closeCart();
  document.getElementById("checkoutDialog").showModal();
});
document.getElementById("closeCheckout").addEventListener("click", () => document.getElementById("checkoutDialog").close());
document.getElementById("checkoutForm").addEventListener("submit", event => {
  event.preventDefault();
  openWhatsApp();
});
async function applyCouponCode() {
  const codeInput = document.getElementById("couponCode");
  const message = document.getElementById("couponStatus");
  const code = codeInput.value.trim().toUpperCase();
  const subtotal = cartItems().reduce((sum, item) => sum + productPrice(item.product) * item.qty, 0);
  if (!code || !subtotal) {
    message.textContent = "Pehle coupon code aur cart products daalein.";
    return;
  }
  message.textContent = "Coupon check ho raha hai...";
  try {
    appliedCoupon = await quoteStoreCoupon(code, subtotal);
    appliedCoupon.code = code;
    message.textContent = `${code} apply hua. ${formatPrice(appliedCoupon.discount)} ki chhoot.`;
    renderCart();
  } catch (error) {
    appliedCoupon = null;
    message.textContent = `Coupon apply nahi hua: ${error.message}`;
    renderCart();
  }
}
document.getElementById("applyCoupon").addEventListener("click", applyCouponCode);
document.getElementById("couponCode").addEventListener("input", () => {
  if (appliedCoupon && document.getElementById("couponCode").value.trim().toUpperCase() !== appliedCoupon.code) {
    clearAppliedCoupon();
    renderCart();
  }
});
document.getElementById("customerPincode").addEventListener("input", renderCart);
document.getElementById("paymentMethod").addEventListener("change", updatePaymentHelp);
document.getElementById("fulfillmentMethod").addEventListener("change", updateFulfillmentFields);
document.getElementById("productReviewForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById("reviewSubmitStatus");
  const button = form.querySelector("button[type='submit']");
  if (!currentTrackingCode || !form.reportValidity()) return;
  button.disabled = true;
  status.textContent = "Review bheja ja raha hai...";
  try {
    await submitStoreProductReview(
      currentTrackingCode,
      document.getElementById("reviewProduct").value,
      Number(document.getElementById("reviewRating").value),
      document.getElementById("reviewText").value.trim()
    );
    status.textContent = "Review submit ho gaya; Admin approval ke baad shop par dikhega.";
    document.getElementById("reviewText").value = "";
  } catch (error) {
    status.textContent = `Review submit nahi hua: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});
document.getElementById("orderTrackingForm").addEventListener("submit", event => {
  event.preventDefault();
  const code = document.getElementById("trackingCode").value.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
    document.getElementById("orderStatusOutput").textContent = "WhatsApp message mein diya gaya 36-character order reference daalein.";
    document.getElementById("orderStatusItems").replaceChildren();
    document.getElementById("productReviewForm").hidden = true;
    currentTrackingCode = "";
    return;
  }
  checkStoreOrderStatus(code);
});
document.getElementById("whatsappLink").href =
  "https://wa.me/919893822480?text=" +
  encodeURIComponent("Namaste Pooja General Store, mujhe products ke baare mein jaankari chahiye.");

let storeSettings = {};
let storeSettingsLoaded = false;
async function initializeShop() {
  await Promise.all([loadCatalog(), loadStoreSettings(), loadCategories()]);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") initializeShop();
});
window.addEventListener("pageshow", event => {
  if (event.persisted) initializeShop();
});
setInterval(() => {
  if (document.visibilityState === "visible") initializeShop();
}, 30000);
renderCart();
initializeShop();
