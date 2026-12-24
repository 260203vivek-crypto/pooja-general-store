const loginScreen = document.getElementById("loginScreen");
const adminApp = document.getElementById("adminApp");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const form = document.getElementById("productForm");
const list = document.getElementById("adminProducts");
const adminMessage = document.getElementById("adminMessage");
let adminToken = sessionStorage.getItem("poojaStoreAccessToken") || "";
let products = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function setMessage(message, isError = false) {
  adminMessage.textContent = message;
  adminMessage.classList.toggle("error", isError);
}

function showAdmin() {
  loginScreen.style.display = "none";
  adminApp.hidden = false;
}

async function loadAdminProducts() {
  setMessage("Products load ho rahe hain...");
  try {
    products = await fetchProducts({ token: adminToken, includeInactive: true });
    render();
    setMessage(`${products.length.toLocaleString("en-IN")} products load hue.`);
  } catch (error) {
    setMessage(`Products load nahi hue: ${error.message}`, true);
  }
}

async function authenticate(email, password) {
  loginError.textContent = "";
  try {
    adminToken = await signInAdmin(email, password);
    sessionStorage.setItem("poojaStoreAccessToken", adminToken);
    showAdmin();
    await loadAdminProducts();
  } catch (error) {
    loginError.textContent = error.message;
  }
}

if (adminToken) {
  showAdmin();
  loadAdminProducts();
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
  document.getElementById("imageUrl").value = "";
  document.getElementById("imagePreview").removeAttribute("src");
  document.getElementById("imagePreview").classList.remove("visible");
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
  document.getElementById("emoji").value = product.emoji || "";
  document.getElementById("imageUrl").value = product.image_url || "";
  const preview = document.getElementById("imagePreview");
  if (product.image_url) {
    preview.src = product.image_url;
    preview.classList.add("visible");
  } else {
    preview.removeAttribute("src");
    preview.classList.remove("visible");
  }
  document.getElementById("saveProduct").textContent = "Update product";
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function render() {
  const search = document.getElementById("adminSearch").value.trim().toLocaleLowerCase();
  const matches = products.filter(product =>
    `${product.name} ${product.category} ${product.sku}`.toLocaleLowerCase().includes(search)
  );
  const visible = matches.slice(0, 100);
  document.getElementById("productCount").textContent = products.length.toLocaleString("en-IN");
  list.innerHTML = visible.map(product => `
    <article class="admin-product">
      ${product.image_url
        ? `<img class="admin-thumb" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy">`
        : `<div class="admin-thumb emoji">${escapeHtml(product.emoji || "📦")}</div>`}
      <div>
        <strong>${escapeHtml(product.name)}</strong>
        <small>${escapeHtml(product.category)} · ${escapeHtml(product.unit || "No unit")}</small>
      </div>
      <span class="admin-price">₹${Number(product.price).toLocaleString("en-IN")}</span>
      <div class="admin-actions">
        <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(product.id)}" aria-label="Edit">Edit</button>
        <button class="icon-button delete" type="button" data-action="delete" data-id="${escapeHtml(product.id)}" aria-label="Delete">×</button>
      </div>
    </article>
  `).join("");
  if (matches.length > 100) {
    list.insertAdjacentHTML("beforeend", `<p class="admin-list-note">100 results dikh rahe hain. Aur products dhoondhne ke liye search ko narrow karein.</p>`);
  }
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
  const availableColumn = column("available", "active");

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
    return {
      sku: suppliedSku || `SKU-${crypto.randomUUID()}`,
      name,
      category: categoryColumn === undefined ? "Grocery" : (row[categoryColumn] || "Grocery").trim(),
      price,
      unit: unitColumn === undefined ? "" : (row[unitColumn] || "").trim(),
      image_url: imageColumn === undefined ? null : (row[imageColumn] || "").trim() || null,
      active: availability
    };
  });
}

document.getElementById("imageFile").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    setMessage("Photo 10 MB se chhoti honi chahiye.", true);
    event.target.value = "";
    return;
  }
  const preview = document.getElementById("imagePreview");
  preview.src = URL.createObjectURL(file);
  preview.classList.add("visible");
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  const saveButton = document.getElementById("saveProduct");
  const imageFile = document.getElementById("imageFile").files[0];
  const productId = document.getElementById("productId").value;
  const sku = document.getElementById("productSku").value || `SKU-${crypto.randomUUID()}`;
  const product = {
    sku,
    name: document.getElementById("name").value.trim(),
    category: document.getElementById("category").value,
    price: Number(document.getElementById("price").value),
    unit: document.getElementById("unit").value.trim(),
    emoji: document.getElementById("emoji").value.trim() || "📦",
    image_url: document.getElementById("imageUrl").value || null,
    active: true
  };
  if (productId) product.id = Number(productId);

  saveButton.disabled = true;
  try {
    setMessage(imageFile ? "Photo upload aur product save ho raha hai..." : "Product save ho raha hai...");
    if (imageFile) product.image_url = await uploadProductImage(imageFile, sku, adminToken);
    const savedProduct = await saveProduct(product, adminToken);
    if (!savedProduct) throw new Error("Product save response nahi mila.");
    const existingIndex = products.findIndex(item => String(item.id) === String(savedProduct.id));
    if (existingIndex === -1) products.unshift(savedProduct);
    else products[existingIndex] = savedProduct;
    render();
    resetForm();
    setMessage("Product save ho gaya. Customers ko shop refresh karne par dikh jayega.");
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
    products = products.filter(item => String(item.id) !== String(id));
    render();
    setMessage("Product delete ho gaya.");
  } catch (error) {
    setMessage(`Delete nahi hua: ${error.message}`, true);
    button.disabled = false;
  }
});

document.getElementById("adminSearch").addEventListener("input", render);
document.getElementById("cancelEdit").addEventListener("click", resetForm);
document.getElementById("addProduct").addEventListener("click", () => {
  resetForm();
  document.getElementById("name").focus();
});

document.getElementById("csvFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const records = recordsFromCsv(await file.text());
    setMessage(`${records.length.toLocaleString("en-IN")} products import ho rahe hain...`);
    await importProducts(records, adminToken);
    await loadAdminProducts();
    setMessage(`${records.length.toLocaleString("en-IN")} products import ho gaye.`);
  } catch (error) {
    setMessage(`CSV import nahi hua: ${error.message}`, true);
  } finally {
    event.target.value = "";
  }
});
