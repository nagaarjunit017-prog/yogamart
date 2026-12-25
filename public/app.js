// app.js
// Shared helpers for YogaMart: navbar with mega-menu & live search suggestions,
// footer, reusable product cards, wishlist toggle, image fallback & API fetch wrapper.

const FALLBACK_IMAGE = "/images/placeholder.svg";

// Global state for wishlist IDs so heart buttons stay synced across cards
window.YM = { user: null, wishlistIds: new Set(), categories: [] };

function formatPrice(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getDiscountPercent(price, originalPrice) {
  if (!originalPrice || originalPrice <= price) return 0;
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

function getBadgeClass(badge) {
  const lower = String(badge || "").toLowerCase();
  if (lower.includes("save") || lower.includes("sale")) return "sale";
  if (lower.includes("new")) return "new";
  return "";
}

function imgTag(src, alt, extraAttrs = "") {
  const safeSrc = escapeHtml(src || FALLBACK_IMAGE);
  return `<img src="${safeSrc}" alt="${escapeHtml(alt)}" onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';" ${extraAttrs} />`;
}

// Reusable modern product card with hover zoom, wishlist heart & quick-add
function renderProductCard(product, index = 0) {
  const discount = getDiscountPercent(product.price, product.original_price);
  const badgeHtml = product.badge
    ? `<span class="product-badge ${getBadgeClass(product.badge)}">${escapeHtml(product.badge)}</span>`
    : "";
  const isSaved = window.YM.wishlistIds.has(product.id);

  return `
    <article class="card product-card" style="animation-delay: ${Math.min(index * 35, 240)}ms">
      <div class="product-media">
        <a href="/product.html?id=${product.id}">
          ${imgTag(product.image, product.name, 'loading="lazy"')}
        </a>
        ${badgeHtml}
        <button
          type="button"
          class="wish-btn ${isSaved ? "active" : ""}"
          data-wish-id="${product.id}"
          onclick="toggleWishlist(${product.id}, this)"
          aria-label="${isSaved ? "Remove from wishlist" : "Save to wishlist"}"
          title="${isSaved ? "Saved" : "Save to wishlist"}"
        >
          <svg viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
        </button>
        ${
          product.stock > 0
            ? `
          <div class="quick-add-overlay">
            <button type="button" class="btn btn-dark btn-sm btn-block" onclick="addToCart(${product.id}, 1)">
              + Quick Add
            </button>
          </div>`
            : ""
        }
      </div>
      <div class="product-body">
        <div class="product-topline">
          <span class="category-label">${escapeHtml(product.category)}</span>
          <span class="rating-pill" title="Average rating">
            <span class="rating-star">&#9733;</span>
            ${Number(product.rating || 4.8).toFixed(1)}
            <span class="rating-count">(${product.review_count || 0})</span>
          </span>
        </div>
        <a href="/product.html?id=${product.id}" class="product-title">${escapeHtml(product.name)}</a>
        <p class="product-desc-short">${escapeHtml(product.description)}</p>
        <div class="price-row">
          <span class="price">${formatPrice(product.price)}</span>
          ${product.original_price && product.original_price > product.price ? `<span class="price-old">${formatPrice(product.original_price)}</span>` : ""}
          ${discount > 0 ? `<span class="discount-chip">-${discount}%</span>` : ""}
        </div>
        <div class="card-actions">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            onclick="addToCart(${product.id}, 1)"
            ${product.stock <= 0 ? "disabled" : ""}
          >
            ${product.stock > 0 ? "Add to Cart" : "Sold Out"}
          </button>
          <a href="/product.html?id=${product.id}" class="btn btn-outline btn-sm">View</a>
        </div>
      </div>
    </article>
  `;
}

// Toast popup notifications
let toastTimer = null;
function showToast(message, type = "info") {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.className = "toast";
  }, 3000);
}

// Shared JSON API helper
async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function updateBadge(id, count) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = count;
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
  setTimeout(() => el.classList.remove("bump"), 250);
}
function updateCartBadge(count) { updateBadge("cart-badge", count); }
function updateWishBadge(count) { updateBadge("wish-badge", count); }

// Toggle a product in the user's SQLite wishlist
async function toggleWishlist(productId, btnEl = null) {
  try {
    const data = await apiFetch(`/api/wishlist/${productId}`, { method: "POST" });
    if (data.saved) window.YM.wishlistIds.add(productId);
    else window.YM.wishlistIds.delete(productId);

    updateWishBadge(data.wishlistCount);
    document.querySelectorAll(`[data-wish-id="${productId}"]`).forEach((btn) => {
      btn.classList.toggle("active", data.saved);
      const svg = btn.querySelector("svg");
      if (svg) svg.setAttribute("fill", data.saved ? "currentColor" : "none");
      btn.setAttribute("aria-label", data.saved ? "Remove from wishlist" : "Save to wishlist");
    });
    if (btnEl && btnEl.dataset.wishText !== undefined) {
      btnEl.innerHTML = data.saved ? "&#9829; Saved in Wishlist" : "&#9825; Save to Wishlist";
    }
    showToast(data.message, data.saved ? "success" : "info");
    return data;
  } catch (err) {
    if (err.status === 401) {
      showToast("Please sign in to save items to your wishlist.", "error");
      setTimeout(() => {
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `/auth.html?next=${nextUrl}`;
      }, 850);
      return null;
    }
    showToast(err.message, "error");
    return null;
  }
}

// Add to cart (supports optional variant label like "Sage / M")
async function addToCart(productId, quantity = 1, variantLabel = "") {
  try {
    const data = await apiFetch("/api/cart", {
      method: "POST",
      body: JSON.stringify({ productId, quantity, variantLabel }),
    });
    updateCartBadge(data.cart.totalItems);
    showToast(data.message, "success");
    return data.cart;
  } catch (err) {
    if (err.status === 401) {
      showToast("Please sign in to add items to your cart.", "error");
      setTimeout(() => {
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `/auth.html?next=${nextUrl}`;
      }, 850);
      return null;
    }
    showToast(err.message, "error");
    return null;
  }
}

// Render sticky navbar with Mega-Menu, Live Search Suggestions & Mobile Drawer
async function loadNavbar(activePage = "") {
  const nav = document.getElementById("site-navbar");
  if (!nav) return { user: null, cartCount: 0, wishlistCount: 0 };

  let authState = { user: null, cartCount: 0, wishlistCount: 0 };
  try {
    const [me, cats] = await Promise.all([
      apiFetch("/api/auth/me"),
      apiFetch("/api/categories").catch(() => []),
    ]);
    authState = me;
    window.YM.user = me.user;
    window.YM.categories = Array.isArray(cats) ? cats : [];

    if (me.user) {
      const ids = await apiFetch("/api/wishlist/ids").catch(() => []);
      window.YM.wishlistIds = new Set(ids);
    } else {
      window.YM.wishlistIds = new Set();
    }
  } catch {
    // Graceful fallback if API temporarily unavailable
  }

  const { user, cartCount = 0, wishlistCount = 0 } = authState;
  const userInitial = user ? user.name.trim().charAt(0).toUpperCase() : "";

  const group1 = ["Yoga Mats", "Yoga Accessories", "Fitness Equipment", "Meditation Products"];
  const group2 = ["Men's Clothing", "Women's Clothing", "Footwear", "Lifestyle Accessories"];
  const group3 = ["Home Appliances", "Home & Living", "Electronics"];
  const catMap = Object.fromEntries(window.YM.categories.map((c) => [c.name, c]));

  const renderGroupLinks = (names) =>
    names
      .map((name) => {
        const count = catMap[name]?.count ?? 0;
        return `<li><a href="/index.html?category=${encodeURIComponent(name)}#catalog">${escapeHtml(name)} <span>${count}</span></a></li>`;
      })
      .join("");

  nav.innerHTML = `
    <div class="announcement-bar">
      Use code <strong>YOGA10</strong> for 10% off $30+ &middot; <strong>WELLNESS20</strong> for 20% off $100+ &middot; Free shipping included
    </div>
    <header class="navbar" id="sticky-header">
      <div class="container navbar-inner">
        <a href="/index.html" class="brand" aria-label="YogaMart home">
          <img src="/images/yogamart-logo.svg" alt="YogaMart logo" class="brand-logo" />
          <span class="brand-wordmark">Yoga<span>Mart</span></span>
        </a>

        <nav class="nav-center" aria-label="Primary navigation">
          <button type="button" class="nav-link ${activePage === "shop" ? "active" : ""}" id="mega-toggle" aria-expanded="false">
            Categories
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <a href="/index.html?flag=bestseller#catalog" class="nav-link">Best Sellers</a>
          <a href="/index.html?onSale=true#catalog" class="nav-link">Sale</a>
          <a href="/orders.html" class="nav-link ${activePage === "orders" ? "active" : ""}">Orders</a>
          ${user && user.role === "admin" ? `<a href="/admin.html" class="nav-link ${activePage === "admin" ? "active" : ""}" style="color: var(--primary);">Admin</a>` : ""}
        </nav>

        <div class="nav-search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input type="search" id="nav-search-input" class="nav-search-input" placeholder="Search 66+ products..." autocomplete="off" aria-label="Search YogaMart" />
          <div class="search-suggestions" id="nav-search-suggestions"></div>
        </div>

        <div class="nav-actions">
          <a href="/wishlist.html" class="icon-btn" aria-label="Wishlist" title="Wishlist">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
            </svg>
            <span class="count-badge warm" id="wish-badge">${wishlistCount}</span>
          </a>

          <a href="/cart.html" class="icon-btn" aria-label="Shopping cart" title="Shopping cart">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
            </svg>
            <span class="count-badge" id="cart-badge">${cartCount}</span>
          </a>

          ${
            user
              ? `
                <a href="/account.html" class="icon-btn desktop-only" title="My Account">
                  <span class="user-avatar">${escapeHtml(userInitial)}</span>
                  <span>${escapeHtml(user.name.split(" ")[0])}</span>
                </a>
                <button type="button" class="icon-btn desktop-only" id="logout-btn">Logout</button>
              `
              : `<a href="/auth.html" class="btn btn-dark btn-sm desktop-only">Sign In</a>`
          }

          <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="Toggle menu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      <!-- Desktop Mega Menu -->
      <div class="mega-menu" id="mega-menu">
        <div class="container">
          <div class="mega-grid">
            <div class="mega-col">
              <h4>Yoga &amp; Wellness</h4>
              <ul class="mega-links">${renderGroupLinks(group1)}</ul>
            </div>
            <div class="mega-col">
              <h4>Apparel &amp; Carry</h4>
              <ul class="mega-links">${renderGroupLinks(group2)}</ul>
            </div>
            <div class="mega-col">
              <h4>Home &amp; Tech</h4>
              <ul class="mega-links">${renderGroupLinks(group3)}</ul>
              <div style="margin-top: 14px;">
                <a href="/index.html#catalog" class="btn btn-outline btn-sm btn-block">Browse All 66+ Products</a>
              </div>
            </div>
            <div class="mega-promo">
              ${imgTag("/images/catalog/yoga-mat-1.jpg", "Seasonal Wellness Sale")}
              <div class="mega-promo-inner">
                <h5>Seasonal Wellness Sale</h5>
                <p>Save up to 25% on curated mats, apparel, and calm home essentials.</p>
                <a href="/index.html?onSale=true#catalog" class="btn btn-light btn-xs">Shop Sale &rarr;</a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Mobile Drawer -->
      <div class="mobile-drawer" id="mobile-drawer">
        <form id="mobile-search-form" style="margin-bottom: 10px;">
          <input type="search" id="mobile-search-input" class="search-input" placeholder="Search products..." />
        </form>
        <a href="/index.html" class="nav-link">Home</a>
        <a href="/index.html#catalog" class="nav-link">All Products</a>
        <a href="/wishlist.html" class="nav-link">Wishlist (${wishlistCount})</a>
        <a href="/orders.html" class="nav-link">Orders &amp; Tracking</a>
        ${user ? `<a href="/account.html" class="nav-link">My Profile &amp; Addresses</a>` : `<a href="/auth.html" class="nav-link">Sign In / Register</a>`}
        ${user && user.role === "admin" ? `<a href="/admin.html" class="nav-link" style="color: var(--primary);">Admin Dashboard</a>` : ""}
        <hr style="border:none;border-top:1px solid var(--border);margin:6px 0;" />
        ${window.YM.categories.map((c) => `<a href="/index.html?category=${encodeURIComponent(c.name)}#catalog" class="nav-link" style="font-size:0.84rem;">${escapeHtml(c.name)}</a>`).join("")}
        ${user ? `<button type="button" class="nav-link" id="mobile-logout-btn" style="color:var(--danger);margin-top:6px;">Logout</button>` : ""}
      </div>
    </header>
  `;

  // Sticky scroll shadow
  const header = document.getElementById("sticky-header");
  window.addEventListener("scroll", () => header.classList.toggle("scrolled", window.scrollY > 10));

  // Mega-menu toggle & click-outside close
  const megaToggle = document.getElementById("mega-toggle");
  const megaMenu = document.getElementById("mega-menu");
  if (megaToggle && megaMenu) {
    megaToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = megaMenu.classList.toggle("open");
      megaToggle.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => {
      if (!megaMenu.contains(e.target) && e.target !== megaToggle) {
        megaMenu.classList.remove("open");
        megaToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Mobile drawer & search
  const menuBtn = document.getElementById("mobile-menu-btn");
  const drawer = document.getElementById("mobile-drawer");
  if (menuBtn && drawer) menuBtn.addEventListener("click", () => drawer.classList.toggle("open"));

  const mobileSearchForm = document.getElementById("mobile-search-form");
  if (mobileSearchForm) {
    mobileSearchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = document.getElementById("mobile-search-input").value.trim();
      window.location.href = `/index.html?search=${encodeURIComponent(q)}#catalog`;
    });
  }

  // Live search suggestions inside desktop navbar
  const navSearch = document.getElementById("nav-search-input");
  const suggBox = document.getElementById("nav-search-suggestions");
  let suggTimer = null;
  if (navSearch && suggBox) {
    navSearch.addEventListener("input", () => {
      const q = navSearch.value.trim();
      clearTimeout(suggTimer);
      if (q.length < 1) {
        suggBox.classList.remove("open");
        return;
      }
      suggTimer = setTimeout(async () => {
        try {
          const data = await apiFetch(`/api/products/suggestions?q=${encodeURIComponent(q)}`);
          if (data.products.length === 0 && data.categories.length === 0) {
            suggBox.innerHTML = `<div style="padding:12px;font-size:0.84rem;color:var(--muted);">No matches for "${escapeHtml(q)}"</div>`;
          } else {
            let html = "";
            if (data.categories.length > 0) {
              html += `<div class="sugg-label">Categories</div>`;
              html += data.categories
                .map((c) => `<a href="/index.html?category=${encodeURIComponent(c.name)}#catalog" class="sugg-item"><strong style="color:var(--primary);">${escapeHtml(c.name)}</strong></a>`)
                .join("");
            }
            if (data.products.length > 0) {
              html += `<div class="sugg-label">Products</div>`;
              html += data.products
                .map(
                  (p) => `
                  <a href="/product.html?id=${p.id}" class="sugg-item">
                    ${imgTag(p.image, p.name)}
                    <div class="sugg-item-info">
                      <div class="sugg-item-name">${escapeHtml(p.name)}</div>
                      <div class="sugg-item-cat">${escapeHtml(p.category)}</div>
                    </div>
                    <strong>${formatPrice(p.price)}</strong>
                  </a>
                `
                )
                .join("");
            }
            html += `<a href="/index.html?search=${encodeURIComponent(q)}#catalog" class="sugg-item" style="justify-content:center;color:var(--primary);font-weight:700;">View all results &rarr;</a>`;
            suggBox.innerHTML = html;
          }
          suggBox.classList.add("open");
        } catch {
          suggBox.classList.remove("open");
        }
      }, 180);
    });

    navSearch.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        window.location.href = `/index.html?search=${encodeURIComponent(navSearch.value.trim())}#catalog`;
      }
    });

    document.addEventListener("click", (e) => {
      if (!suggBox.contains(e.target) && e.target !== navSearch) suggBox.classList.remove("open");
    });
  }

  // Logout buttons
  const doLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/index.html";
  };
  document.getElementById("logout-btn")?.addEventListener("click", doLogout);
  document.getElementById("mobile-logout-btn")?.addEventListener("click", doLogout);

  renderFooter();
  return authState;
}

function renderFooter() {
  const footerMount = document.getElementById("site-footer");
  if (!footerMount) return;

  footerMount.innerHTML = `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <div class="footer-brand">
              <img src="/images/yogamart-logo-light.svg" alt="YogaMart logo" class="brand-logo" />
              <span class="brand-wordmark">Yoga<span>Mart</span></span>
            </div>
            <p class="footer-desc">
              A mindful modern marketplace for yoga gear, fitness, home
              appliances, apparel, footwear, electronics, and serene living.
            </p>
          </div>
          <div class="footer-col">
            <h3>Wellness</h3>
            <ul class="footer-links">
              <li><a href="/index.html?category=Yoga+Mats#catalog">Yoga Mats</a></li>
              <li><a href="/index.html?category=Yoga+Accessories#catalog">Yoga Accessories</a></li>
              <li><a href="/index.html?category=Fitness+Equipment#catalog">Fitness Equipment</a></li>
              <li><a href="/index.html?category=Meditation+Products#catalog">Meditation Products</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h3>Lifestyle</h3>
            <ul class="footer-links">
              <li><a href="/index.html?category=Men%27s+Clothing#catalog">Men's Clothing</a></li>
              <li><a href="/index.html?category=Women%27s+Clothing#catalog">Women's Clothing</a></li>
              <li><a href="/index.html?category=Footwear#catalog">Footwear</a></li>
              <li><a href="/index.html?category=Home+Appliances#catalog">Home Appliances</a></li>
              <li><a href="/index.html?category=Electronics#catalog">Electronics</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h3>Account</h3>
            <ul class="footer-links">
              <li><a href="/account.html">Profile &amp; Addresses</a></li>
              <li><a href="/wishlist.html">Wishlist</a></li>
              <li><a href="/cart.html">Shopping Cart</a></li>
              <li><a href="/orders.html">Order Tracking</a></li>
              <li><a href="/admin.html">Admin Dashboard</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h3>Mindful Notes</h3>
            <p class="footer-desc">New arrivals &amp; seasonal coupons (demo newsletter).</p>
            <form class="newsletter-form" id="newsletter-form">
              <input type="email" placeholder="you@example.com" required aria-label="Email address" />
              <button type="submit" class="btn btn-light btn-sm">Join</button>
            </form>
          </div>
        </div>
        <div class="footer-bottom">
          <span>&copy; 2026 YogaMart Marketplace. Demo storefront — no real payments processed.</span>
          <span>
            Properly licensed local photography &amp; custom SVG brand art &middot;
            <a href="/index.html#credits">Image credits &amp; licenses</a>
          </span>
        </div>
      </div>
    </footer>
  `;

  document.getElementById("newsletter-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    e.target.reset();
    showToast("Subscribed to YogaMart updates! (Demo)", "success");
  });
}
