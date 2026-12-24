const ADMIN_PASSWORD = "Vivek@2602";

const loginScreen = document.getElementById("loginScreen");
const adminApp = document.getElementById("adminApp");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");

function unlockAdmin() {
  loginScreen.style.display = "none";
  adminApp.hidden = false;
  sessionStorage.setItem("poojaStoreAdmin", "authenticated");
}

if (sessionStorage.getItem("poojaStoreAdmin") === "authenticated") {
  unlockAdmin();
}

loginForm.addEventListener("submit", event => {
  event.preventDefault();
  const password = document.getElementById("adminPassword").value;
  if (password === ADMIN_PASSWORD) {
    loginError.textContent = "";
    unlockAdmin();
  } else {
    loginError.textContent = "Galat password";
    document.getElementById("adminPassword").select();
  }
});

document.getElementById("logoutButton").addEventListener("click", () => {
  sessionStorage.removeItem("poojaStoreAdmin");
  window.location.reload();
});

const defaults = [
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

const form = document.getElementById("productForm");
const list = document.getElementById("adminProducts");
let products = loadProducts();

function loadProducts() {
  const saved = localStorage.getItem("poojaStoreProducts");
  return saved ? JSON.parse(saved) : defaults;
}

function saveProducts() {
  localStorage.setItem("poojaStoreProducts", JSON.stringify(products));
  render();
}

function resetForm() {
  form.reset();
  document.getElementById("productId").value = "";
  document.getElementById("image").value = "";
  document.getElementById("imagePreview").removeAttribute("src");
  document.getElementById("imagePreview").classList.remove("visible");
  document.getElementById("saveProduct").textContent = "Save product";
}

function editProduct(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  document.getElementById("productId").value = product.id;
  document.getElementById("name").value = product.name;
  document.getElementById("category").value = product.category;
  document.getElementById("price").value = product.price;
  document.getElementById("unit").value = product.unit || "";
  document.getElementById("emoji").value = product.emoji || "";
  document.getElementById("image").value = product.image || "";
  const preview = document.getElementById("imagePreview");
  if (product.image) {
    preview.src = product.image;
    preview.classList.add("visible");
  } else {
    preview.removeAttribute("src");
    preview.classList.remove("visible");
  }
  document.getElementById("saveProduct").textContent = "Update product";
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function render() {
  document.getElementById("productCount").textContent = products.length;
  list.innerHTML = products.map(product => `
    <article class="admin-product">
      ${product.image
        ? `<img class="admin-thumb" src="${product.image}" alt="${product.name}">`
        : `<div class="admin-thumb emoji">${product.emoji || "📦"}</div>`}
      <div>
        <strong>${product.name}</strong>
        <small>${product.category} · ${product.unit || "No unit"}</small>
      </div>
      <span class="admin-price">₹${product.price}</span>
      <div class="admin-actions">
        <button class="icon-button" type="button" data-action="edit" data-id="${product.id}" aria-label="Edit">Edit</button>
        <button class="icon-button delete" type="button" data-action="delete" data-id="${product.id}" aria-label="Delete">×</button>
      </div>
    </article>
  `).join("");
}

document.getElementById("imageFile").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById("image").value = reader.result;
    const preview = document.getElementById("imagePreview");
    preview.src = reader.result;
    preview.classList.add("visible");
  };
  reader.readAsDataURL(file);
});

form.addEventListener("submit", event => {
  event.preventDefault();
  const idValue = document.getElementById("productId").value;
  const product = {
    id: idValue ? Number(idValue) : Date.now(),
    name: document.getElementById("name").value.trim(),
    category: document.getElementById("category").value,
    price: Number(document.getElementById("price").value),
    unit: document.getElementById("unit").value.trim(),
    emoji: document.getElementById("emoji").value.trim() || "📦",
    image: document.getElementById("image").value
  };

  if (idValue) {
    products = products.map(item => item.id === Number(idValue) ? product : item);
  } else {
    products.unshift(product);
  }
  saveProducts();
  resetForm();
});

list.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const id = Number(button.dataset.id);
  if (button.dataset.action === "edit") {
    editProduct(id);
  }
  if (button.dataset.action === "delete") {
    const product = products.find(item => item.id === id);
    if (product && confirm(`"${product.name}" delete karna hai?`)) {
      products = products.filter(item => item.id !== id);
      saveProducts();
      resetForm();
    }
  }
});

document.getElementById("cancelEdit").addEventListener("click", resetForm);
document.getElementById("addProduct").addEventListener("click", () => {
  resetForm();
  document.getElementById("name").focus();
});

render();
