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
    throw new Error(message || `Supabase request failed (${response.status})`);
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
  const path = `${encodeURIComponent(sku)}/${Date.now()}.${safeExtension}`;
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

async function importProducts(records, token) {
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
  }
}
