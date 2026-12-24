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
let searchTimer;
let catalogRequest = 0;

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

function productPrice(product) {
  const offer = Number(product.offer_price);
  return Number.isFinite(offer) && offer >= 0 && offer < Number(product.price)
    ? offer
    : Number(product.price);
}

function renderProducts() {
  const pageCount = Math.ceil(totalProducts / pageSize);
  currentPage = Math.min(currentPage, Math.max(pageCount - 1, 0));
  const cards = products.map(product => {
    const outOfStock = product.stock_quantity !== null &&
      product.stock_quantity !== undefined &&
      Number(product.stock_quantity) <= 0;
    const hasOffer = productPrice(product) < Number(product.price);
    const stockLabel = outOfStock
      ? "Out of stock"
      : product.stock_quantity === null || product.stock_quantity === undefined
        ? "Available"
        : `${Number(product.stock_quantity)} available`;
    return `
      <article class="product-card${outOfStock ? " sold-out" : ""}">
        <div class="product-visual">
          <span class="product-category">${escapeHtml(product.category)}</span>
          ${hasOffer ? `<span class="offer-badge">Offer</span>` : ""}
          ${product.image_url
            ? `<img class="product-image" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy">`
            : `<span>${escapeHtml(product.emoji || "📦")}</span>`}
        </div>
        <div class="product-info">
          <h3>${escapeHtml(product.name)}</h3>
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

function cartItems() {
  return Object.entries(cart).map(([id, qty]) => ({
    product: productCache.get(id),
    qty
  })).filter(item => item.product);
}

function renderCart() {
  const items = cartItems();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const total = items.reduce((sum, item) => sum + productPrice(item.product) * item.qty, 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = formatPrice(total);
  document.getElementById("cartItems").innerHTML = items.length ? items.map(item => `
    <div class="cart-row">
      ${item.product.image_url
        ? `<img class="emoji" src="${escapeHtml(item.product.image_url)}" alt="">`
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
  const entries = [
    ["storeHours", "Dukaan ka samay", settings.opening_hours],
    ["deliveryArea", "Delivery area", settings.delivery_area],
    ["deliveryCharge", "Delivery charge", settings.delivery_fee === "" ? "" : formatPrice(settings.delivery_fee)]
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
    showStoreSettings(storeSettings);
  } catch (error) {
    console.error("Store details load failed:", error);
  }
}

grid.addEventListener("click", event => {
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

function createOrderMessage() {
  const items = cartItems();
  const lines = items.map(item =>
    `• ${item.product.name} x ${item.qty} = ${formatPrice(productPrice(item.product) * item.qty)}`
  );
  const total = items.reduce((sum, item) => sum + productPrice(item.product) * item.qty, 0);
  const name = document.getElementById("customerName").value.trim();
  const address = document.getElementById("customerAddress").value.trim();
  const deliveryFee = Number(storeSettings.delivery_fee || 0);
  const deliveryLine = deliveryFee ? `\nDelivery charge: ${formatPrice(deliveryFee)}` : "";
  return `Namaste Pooja General Store, mujhe ye order karna hai:\n\nCustomer: ${name}\nDelivery address: ${address}\n\n${lines.join("\n")}${deliveryLine}\n\nTotal: ${formatPrice(total + deliveryFee)}`;
}

function openWhatsApp() {
  if (!cartItems().length) {
    alert("Pehle cart mein product add karein.");
    return;
  }
  if (!document.getElementById("customerName").value.trim() ||
      !document.getElementById("customerAddress").value.trim()) {
    alert("Order bhejne ke liye apna naam aur delivery address bharein.");
    return;
  }
  const message = encodeURIComponent(createOrderMessage());
  window.open(`https://wa.me/919893822480?text=${message}`, "_blank", "noopener");
}

document.getElementById("checkoutButton").addEventListener("click", openWhatsApp);
document.getElementById("whatsappLink").href =
  "https://wa.me/919893822480?text=" +
  encodeURIComponent("Namaste Pooja General Store, mujhe products ke baare mein jaankari chahiye.");

let storeSettings = {};
async function initializeShop() {
  await Promise.all([loadCatalog(), loadStoreSettings()]);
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
