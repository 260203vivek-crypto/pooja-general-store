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
  if (!storeSettingsLoaded) return null;
  const value = storeSettings.delivery_fee;
  if (value === "" || value === null || value === undefined) return 0;
  const fee = Number(value);
  return Number.isFinite(fee) && fee >= 0 ? fee : null;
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
  if (!dialog.open) dialog.showModal();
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
  const fee = deliveryFee();
  const total = fee === null && items.length ? null : subtotal + (fee || 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = total === null ? "Dukaan se confirm" : formatPrice(total);
  document.getElementById("checkoutTotal").textContent = total === null ? "Dukaan se confirm" : formatPrice(total);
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
      : ""}` : `<p>Aapka cart abhi khaali hai.</p>`;
  document.getElementById("continueCheckout").disabled = !items.length || orderSubmitting;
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
    ["deliveryCharge", "Delivery charge", fee]
  ];
  let hasDetails = false;
  for (const [id, label, value] of entries) {
    const element = document.getElementById(id);
    element.hidden = !value;
    element.textContent = value ? `${label}: ${value}` : "";
    hasDetails ||= Boolean(value);
  }
  document.getElementById("storeDetails").hidden = !hasDetails;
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
    cart[id] += 1;
  }
  if (button.dataset.action === "minus") {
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
  const address = document.getElementById("customerAddress").value.trim();
  const deliveryLine = order.delivery_fee ? `\nDelivery charge: ${formatPrice(order.delivery_fee)}` : "";
  return `Namaste Pooja General Store, mujhe ye order karna hai:\n\nOrder reference: ${order.tracking_code}\nCustomer: ${name}\nDelivery address: ${address}\n\n${lines.join("\n")}${deliveryLine}\n\nTotal: ${formatPrice(order.total)}`;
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
  output.textContent =
    `Order ${order.tracking_code} · ${orderStatusLabels[order.status] || order.status} · Total ${formatPrice(order.total)}`;
  const items = document.getElementById("orderStatusItems");
  items.replaceChildren(...(order.items || []).map(item => {
    const line = document.createElement("li");
    line.textContent = `${item.name} × ${item.quantity}${item.unit ? ` ${item.unit}` : ""} — ${formatPrice(item.line_total)}`;
    return line;
  }));
}

async function checkStoreOrderStatus(trackingCode) {
  const output = document.getElementById("orderStatusOutput");
  const items = document.getElementById("orderStatusItems");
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
  if (!document.getElementById("customerName").value.trim() ||
      !document.getElementById("customerAddress").value.trim()) {
    alert("Order bhejne ke liye apna naam aur delivery address bharein.");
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
      customerAddress: document.getElementById("customerAddress").value.trim(),
      items: cartItems().map(item => ({ id: item.product.id, quantity: item.qty }))
    });
    const code = order.tracking_code;
    document.getElementById("trackingCode").value = code;
    showOrderStatus({ ...order, status: "pending" });
    document.getElementById("checkoutStatus").textContent =
      `Order save ho gaya. Status dekhne ke liye reference code: ${code}`;
    cart = {};
    renderCart();

    const whatsappUrl = `https://wa.me/919893822480?text=${encodeURIComponent(createOrderMessage(order))}`;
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
  closeCart();
  document.getElementById("checkoutDialog").showModal();
});
document.getElementById("closeCheckout").addEventListener("click", () => document.getElementById("checkoutDialog").close());
document.getElementById("checkoutForm").addEventListener("submit", event => {
  event.preventDefault();
  openWhatsApp();
});
document.getElementById("orderTrackingForm").addEventListener("submit", event => {
  event.preventDefault();
  const code = document.getElementById("trackingCode").value.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
    document.getElementById("orderStatusOutput").textContent = "WhatsApp message mein diya gaya 36-character order reference daalein.";
    document.getElementById("orderStatusItems").replaceChildren();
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
