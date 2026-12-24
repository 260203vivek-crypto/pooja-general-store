const defaultProducts = [
  { id: 1, name: "Aata / Atta", category: "Grocery", price: 48, emoji: "🌾", unit: "1 kg" },
  { id: 2, name: "Sunflower Oil", category: "Grocery", price: 165, emoji: "🧴", unit: "1 litre" },
  { id: 3, name: "Shahi Rice", category: "Grocery", price: 92, emoji: "🍚", unit: "1 kg" },
  { id: 4, name: "Tur Dal", category: "Grocery", price: 148, emoji: "🫘", unit: "1 kg" },
  { id: 5, name: "Face Cream", category: "Cosmetic", price: 120, emoji: "🧴", unit: "50 g" },
  { id: 6, name: "Hair Oil", category: "Cosmetic", price: 95, emoji: "✨", unit: "200 ml" },
  { id: 7, name: "Soap Combo", category: "Cosmetic", price: 140, emoji: "🧼", unit: "4 pcs" },
  { id: 8, name: "Shampoo", category: "Cosmetic", price: 180, emoji: "🧴", unit: "340 ml" },
  { id: 9, name: "Pooja Oil", category: "Pooja", price: 85, emoji: "🪔", unit: "500 ml" },
  { id: 10, name: "Agarbatti", category: "Pooja", price: 60, emoji: "🪶", unit: "1 pack" },
  { id: 11, name: "Pooja Thali", category: "Pooja", price: 350, emoji: "🥘", unit: "1 pc" },
  { id: 12, name: "Sindoor", category: "Pooja", price: 35, emoji: "🔴", unit: "1 pack" },
  { id: 13, name: "Chooda Set", category: "Suhaag", price: 750, emoji: "💛", unit: "1 set" },
  { id: 14, name: "Bindi Set", category: "Suhaag", price: 45, emoji: "🔴", unit: "12 pcs" },
  { id: 15, name: "Chunni", category: "Suhaag", price: 299, emoji: "🧣", unit: "1 pc" },
  { id: 16, name: "Shringar Box", category: "Suhaag", price: 499, emoji: "🎁", unit: "1 box" }
];
const savedProducts = localStorage.getItem("poojaStoreProducts");
const products = savedProducts ? JSON.parse(savedProducts) : defaultProducts;

const grid = document.getElementById("productGrid");
const searchInput = document.getElementById("searchInput");
const filters = document.getElementById("filters");
let category = "All";
let cart = {};

function formatPrice(value) {
  return `₹${value}`;
}

function renderProducts() {
  const search = searchInput.value.trim().toLowerCase();
  const visible = products.filter(product =>
    (category === "All" || product.category === category) &&
    (!search || product.name.toLowerCase().includes(search))
  );

  grid.innerHTML = visible.map(product => `
    <article class="product-card">
      <div class="product-visual">
        <span class="product-category">${product.category}</span>
        ${product.image
          ? `<img class="product-image" src="${product.image}" alt="${product.name}">`
          : `<span>${product.emoji}</span>`}
      </div>
      <div class="product-info">
        <h3>${product.name}</h3>
        <div class="product-meta">
          <span class="price">${formatPrice(product.price)}</span>
          <button class="add-button" type="button" data-id="${product.id}" aria-label="${product.name} cart mein dalein">+</button>
        </div>
      </div>
    </article>
  `).join("");
}

function cartItems() {
  return Object.keys(cart).map(id => ({
    product: products.find(item => item.id === Number(id)),
    qty: cart[id]
  }));
}

function renderCart() {
  const items = cartItems();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const total = items.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = formatPrice(total);

  document.getElementById("cartItems").innerHTML = items.length ? items.map(item => `
    <div class="cart-row">
      <div class="emoji">${item.product.emoji}</div>
      <div>
        <strong>${item.product.name}</strong>
        <small>${item.product.unit} · ${formatPrice(item.product.price)}</small>
      </div>
      <div class="qty">
        <button type="button" data-action="minus" data-id="${item.product.id}">−</button>
        <span>${item.qty}</span>
        <button type="button" data-action="plus" data-id="${item.product.id}">+</button>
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
  const id = button.dataset.id;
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
  renderProducts();
});

searchInput.addEventListener("input", renderProducts);
document.getElementById("cartButton").addEventListener("click", openCart);
document.getElementById("closeCart").addEventListener("click", closeCart);
document.getElementById("overlay").addEventListener("click", closeCart);

document.getElementById("cartItems").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === "plus") cart[id] += 1;
  if (button.dataset.action === "minus") {
    cart[id] -= 1;
    if (cart[id] <= 0) delete cart[id];
  }
  renderCart();
});

function createOrderLink() {
  const items = cartItems();
  if (!items.length) return "N/A";
  const lines = items.map(item =>
    `• ${item.product.name} x ${item.qty} = ${formatPrice(item.product.price * item.qty)}`
  );
  const total = items.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  return `Namaste Pooja General Store, mujhe ye order karna hai:\n\n${lines.join("\n")}\n\nTotal: ${formatPrice(total)}`;
}

function openWhatsApp() {
  const phone = "919893822480";
  const message = encodeURIComponent(createOrderLink());
  window.open(`https://wa.me/${phone}?text=${message}`, "_blank", "noopener");
}

document.getElementById("checkoutButton").addEventListener("click", openWhatsApp);
document.getElementById("whatsappLink").href =
  "https://wa.me/919893822480?text=" +
  encodeURIComponent("Namaste Pooja General Store, mujhe products ke baare mein jaankari chahiye.");

renderProducts();
renderCart();
