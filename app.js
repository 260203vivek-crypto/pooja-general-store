const grid = document.getElementById("productGrid");
const searchInput = document.getElementById("searchInput");
const filters = document.getElementById("filters");
const pageSize = 24;
let products = [];
let category = "All";
let currentPage = 0;
let cart = {};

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

function filteredProducts() {
  const search = searchInput.value.trim().toLocaleLowerCase();
  return products.filter(product =>
    (category === "All" || product.category === category) &&
    (!search || `${product.name} ${product.category} ${product.sku}`.toLocaleLowerCase().includes(search))
  );
}

function renderProducts() {
  const visible = filteredProducts();
  const pageCount = Math.ceil(visible.length / pageSize);
  currentPage = Math.min(currentPage, Math.max(pageCount - 1, 0));
  const pageProducts = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  if (!products.length) {
    grid.innerHTML = `<p class="catalog-status">Abhi products nahi hain. Dukan se jald hi products add honge.</p>`;
  } else if (!visible.length) {
    grid.innerHTML = `<p class="catalog-status">Is search mein koi product nahi mila.</p>`;
  } else {
    grid.innerHTML = pageProducts.map(product => `
      <article class="product-card">
        <div class="product-visual">
          <span class="product-category">${escapeHtml(product.category)}</span>
          ${product.image_url
            ? `<img class="product-image" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy">`
            : `<span>${escapeHtml(product.emoji || "📦")}</span>`}
        </div>
        <div class="product-info">
          <h3>${escapeHtml(product.name)}</h3>
          <small class="product-unit">${escapeHtml(product.unit || " ")}</small>
          <div class="product-meta">
            <span class="price">${formatPrice(product.price)}</span>
            <button class="add-button" type="button" data-id="${escapeHtml(product.id)}" aria-label="${escapeHtml(product.name)} cart mein dalein">+</button>
          </div>
        </div>
      </article>
    `).join("");
  }

  const pagination = document.getElementById("productPagination");
  pagination.hidden = pageCount <= 1;
  document.getElementById("previousPage").disabled = currentPage === 0;
  document.getElementById("nextPage").disabled = currentPage >= pageCount - 1;
  document.getElementById("pageStatus").textContent =
    pageCount ? `${currentPage + 1} / ${pageCount} · ${visible.length} products` : "";
}

function cartItems() {
  return Object.entries(cart).map(([id, qty]) => ({
    product: products.find(item => String(item.id) === id),
    qty
  })).filter(item => item.product);
}

function renderCart() {
  const items = cartItems();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const total = items.reduce((sum, item) => sum + Number(item.product.price) * item.qty, 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = formatPrice(total);
  document.getElementById("cartItems").innerHTML = items.length ? items.map(item => `
    <div class="cart-row">
      ${item.product.image_url
        ? `<img class="emoji" src="${escapeHtml(item.product.image_url)}" alt="">`
        : `<div class="emoji">${escapeHtml(item.product.emoji || "📦")}</div>`}
      <div>
        <strong>${escapeHtml(item.product.name)}</strong>
        <small>${escapeHtml(item.product.unit || "")} · ${formatPrice(item.product.price)}</small>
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

grid.addEventListener("click", event => {
  const button = event.target.closest(".add-button");
  if (!button) return;
  const id = String(button.dataset.id);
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
  renderProducts();
});

searchInput.addEventListener("input", () => {
  currentPage = 0;
  renderProducts();
});
document.getElementById("previousPage").addEventListener("click", () => {
  currentPage -= 1;
  renderProducts();
});
document.getElementById("nextPage").addEventListener("click", () => {
  currentPage += 1;
  renderProducts();
});
document.getElementById("cartButton").addEventListener("click", openCart);
document.getElementById("closeCart").addEventListener("click", closeCart);
document.getElementById("overlay").addEventListener("click", closeCart);

document.getElementById("cartItems").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const id = String(button.dataset.id);
  if (button.dataset.action === "plus") cart[id] += 1;
  if (button.dataset.action === "minus") {
    cart[id] -= 1;
    if (cart[id] <= 0) delete cart[id];
  }
  renderCart();
});

function createOrderMessage() {
  const items = cartItems();
  const lines = items.map(item =>
    `• ${item.product.name} x ${item.qty} = ${formatPrice(Number(item.product.price) * item.qty)}`
  );
  const total = items.reduce((sum, item) => sum + Number(item.product.price) * item.qty, 0);
  return `Namaste Pooja General Store, mujhe ye order karna hai:\n\n${lines.join("\n")}\n\nTotal: ${formatPrice(total)}`;
}

function openWhatsApp() {
  const message = encodeURIComponent(createOrderMessage());
  window.open(`https://wa.me/919893822480?text=${message}`, "_blank", "noopener");
}

document.getElementById("checkoutButton").addEventListener("click", openWhatsApp);
document.getElementById("whatsappLink").href =
  "https://wa.me/919893822480?text=" +
  encodeURIComponent("Namaste Pooja General Store, mujhe products ke baare mein jaankari chahiye.");

async function loadCatalog() {
  try {
    products = await fetchProducts();
    renderProducts();
  } catch (error) {
    grid.innerHTML = `<p class="catalog-status">Products load nahi ho paaye. Thodi der baad page dobara kholen.</p>`;
    console.error("Catalog load failed:", error);
  }
}

renderCart();
loadCatalog();
