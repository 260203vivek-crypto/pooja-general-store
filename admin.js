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

const orderStatusLabels = {
  pending: "Naya · confirmation pending",
  confirmed: "Confirmed",
  preparing: "Taiyar ho raha hai",
  ready: "Taiyar",
  delivered: "Delivered",
  cancelled: "Cancelled"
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
    setMessage(`Products load nahi hue: ${error.message}`, true);
    return false;
  }
}

async function loadAdminSettings() {
  const message = document.getElementById("settingsMessage");
  try {
    const settings = await fetchStoreSettings({ token: adminToken });
    document.getElementById("openingHours").value = settings.opening_hours || "";
    document.getElementById("deliveryAreaInput").value = settings.delivery_area || "";
    document.getElementById("deliveryFee").value = settings.delivery_fee || "";
  } catch (error) {
    message.textContent = `Details load nahi hue: ${error.message}`;
    message.classList.add("error");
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
    warning.hidden = true;
  } catch (error) {
    const migrationMissing = /column products\.(image_urls|description) does not exist/i.test(error.message);
    message.textContent = migrationMissing
      ? "Product photos aur descriptions save karne se pehle neeche di migration SQL run karein."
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
    await Promise.all([loadAdminProducts(), loadAdminSettings(), loadAdminOrders(), checkGalleryMigration()]);
  } catch (error) {
    loginError.textContent = error.message;
  }
}

if (adminToken) {
  showAdmin();
  Promise.all([loadAdminProducts(), loadAdminSettings(), loadAdminOrders(), checkGalleryMigration()]);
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
        <p><strong>${escapeHtml(order.customer_name)}</strong><br>${escapeHtml(order.customer_address)}</p>
        <ul>${items}</ul>
        <div class="admin-order-total">Total: ₹${Number(order.total).toLocaleString("en-IN")}</div>
        <div class="admin-order-actions">
          ${actions.map(([status, label]) =>
            `<button class="${status === "cancelled" ? "secondary-button" : "primary-button"}" type="button" data-order-status="${status}">${label}</button>`
          ).join("")}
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
      sku: suppliedSku || `SKU-${crypto.randomUUID()}`,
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
  const sku = document.getElementById("productSku").value || `SKU-${crypto.randomUUID()}`;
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
  const button = event.target.closest("button[data-order-status]");
  if (!button) return;
  const card = button.closest("[data-order-id]");
  const order = orders.find(item => String(item.id) === card.dataset.orderId);
  if (!order) return;
  if (button.dataset.orderStatus === "cancelled" &&
      !confirm(`Order ${order.tracking_code} cancel karna hai?`)) return;
  card.querySelectorAll("button").forEach(item => { item.disabled = true; });
  try {
    await updateStoreOrderStatus(order.id, button.dataset.orderStatus, adminToken);
    const stockChanged = button.dataset.orderStatus === "confirmed" ||
      (button.dataset.orderStatus === "cancelled" && ["confirmed", "preparing", "ready"].includes(order.status));
    const [ordersLoaded] = await Promise.all([
      loadAdminOrders(),
      stockChanged ? loadAdminProducts() : Promise.resolve(true)
    ]);
    if (ordersLoaded) {
      ordersMessage.textContent = `Order ${orderStatusLabels[button.dataset.orderStatus].toLowerCase()}.`;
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
      sku: `SKU-${crypto.randomUUID()}`,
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
  button.disabled = true;
  message.classList.remove("error");
  try {
    await saveStoreSettings({
      opening_hours: document.getElementById("openingHours").value.trim(),
      delivery_area: document.getElementById("deliveryAreaInput").value.trim(),
      delivery_fee: String(fee)
    }, adminToken);
    message.textContent = "Dukaan aur delivery details save ho gayi.";
  } catch (error) {
    message.textContent = `Details save nahi hui: ${error.message}`;
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
});
