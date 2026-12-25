// routes/products.js
// Categories, catalog search/filter/sort, live suggestions, product details,
// reviews, and recently viewed products.

const express = require("express");
const db = require("../database");
const { getSessionUser, requireAuth } = require("../middleware/auth");

const router = express.Router();

// Parse JSON fields safely so frontend always gets arrays/objects
function formatProduct(row) {
  if (!row) return null;
  let gallery = [row.image];
  let variants = {};
  try {
    const parsed = JSON.parse(row.gallery || "[]");
    if (Array.isArray(parsed) && parsed.length > 0) gallery = parsed;
  } catch {
    gallery = [row.image];
  }
  try {
    const parsedV = JSON.parse(row.variants || "{}");
    if (parsedV && typeof parsedV === "object") variants = parsedV;
  } catch {
    variants = {};
  }
  return { ...row, gallery, variants };
}

function getOrderByClause(sort) {
  switch (sort) {
    case "price_asc":
      return "ORDER BY price ASC, id ASC";
    case "price_desc":
      return "ORDER BY price DESC, id ASC";
    case "rating_desc":
      return "ORDER BY rating DESC, review_count DESC, id ASC";
    case "name_asc":
      return "ORDER BY name ASC";
    case "name_desc":
      return "ORDER BY name DESC";
    case "newest":
      return "ORDER BY is_new DESC, id DESC";
    default:
      return "ORDER BY is_bestseller DESC, is_trending DESC, id ASC";
  }
}

// GET /api/categories — 11 categories with live product counts & starting price
router.get("/categories", (req, res) => {
  const rows = db
    .prepare(
      `SELECT
         c.id, c.name, c.slug, c.tagline, c.image, c.sort_order,
         COUNT(p.id) AS count,
         COALESCE(MIN(p.price), 0) AS min_price
       FROM categories c
       LEFT JOIN products p ON p.category = c.name
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();

  res.json(rows);
});

// GET /api/products/suggestions?q=... — instant live search dropdown suggestions
router.get("/products/suggestions", (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  if (q.length < 1) {
    return res.json({ products: [], categories: [] });
  }
  const pattern = `%${q}%`;
  const products = db
    .prepare(
      `SELECT id, name, category, price, image
       FROM products
       WHERE LOWER(name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?
       ORDER BY is_bestseller DESC, rating DESC
       LIMIT 6`
    )
    .all(pattern, pattern, pattern);

  const categories = db
    .prepare(
      `SELECT name, slug FROM categories WHERE LOWER(name) LIKE ? ORDER BY sort_order ASC LIMIT 3`
    )
    .all(pattern);

  res.json({ products, categories });
});

// GET /api/products/recently-viewed — returns user's recently viewed products
router.get("/products/recently-viewed", (req, res) => {
  const user = getSessionUser(req);
  if (!user) return res.json([]);
  const rows = db
    .prepare(
      `SELECT p.*
       FROM recently_viewed rv
       JOIN products p ON p.id = rv.product_id
       WHERE rv.user_id = ?
       ORDER BY rv.viewed_at DESC
       LIMIT 8`
    )
    .all(user.id);
  res.json(rows.map(formatProduct));
});

// GET /api/products — full catalog search, filter, sort & optional section flags
router.get("/products", (req, res) => {
  const search = String(req.query.search || "").trim().toLowerCase();
  const category = String(req.query.category || "").trim();
  const collection = String(req.query.collection || "").trim();
  const flag = String(req.query.flag || "").trim();
  const minPrice =
    req.query.minPrice !== undefined && req.query.minPrice !== ""
      ? Number(req.query.minPrice)
      : null;
  const maxPrice =
    req.query.maxPrice !== undefined && req.query.maxPrice !== ""
      ? Number(req.query.maxPrice)
      : null;
  const inStockOnly = req.query.inStock === "true";
  const onSaleOnly = req.query.onSale === "true";
  const sort = String(req.query.sort || "featured");
  const limit = req.query.limit ? Math.min(100, Math.max(1, Number(req.query.limit))) : 100;

  let sql = "SELECT * FROM products WHERE 1 = 1";
  const params = [];

  if (category && category !== "All") {
    sql += " AND category = ?";
    params.push(category);
  }
  if (collection) {
    sql += " AND collection = ?";
    params.push(collection);
  }
  if (flag === "trending") {
    sql += " AND is_trending = 1";
  } else if (flag === "new") {
    sql += " AND is_new = 1";
  } else if (flag === "bestseller") {
    sql += " AND is_bestseller = 1";
  }
  if (search) {
    sql +=
      " AND (LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ? OR LOWER(sku) LIKE ?)";
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern, pattern);
  }
  if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
    sql += " AND price >= ?";
    params.push(minPrice);
  }
  if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0) {
    sql += " AND price <= ?";
    params.push(maxPrice);
  }
  if (inStockOnly) {
    sql += " AND stock > 0";
  }
  if (onSaleOnly) {
    sql += " AND original_price IS NOT NULL AND original_price > price";
  }

  sql += ` ${getOrderByClause(sort)} LIMIT ?`;
  params.push(limit);

  const products = db.prepare(sql).all(...params);
  res.json(products.map(formatProduct));
});

// GET /api/products/:id — details, gallery, variants, reviews, related
router.get("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid product ID." });
  }

  const raw = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!raw) {
    return res.status(404).json({ error: "Product not found." });
  }

  const user = getSessionUser(req);
  let wishlisted = false;
  if (user) {
    // Track recently viewed for logged-in customer
    db.prepare(
      `INSERT INTO recently_viewed (user_id, product_id, viewed_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(user_id, product_id) DO UPDATE SET viewed_at = datetime('now')`
    ).run(user.id, id);

    wishlisted = Boolean(
      db
        .prepare("SELECT 1 FROM wishlist_items WHERE user_id = ? AND product_id = ?")
        .get(user.id, id)
    );
  }

  const reviews = db
    .prepare(
      `SELECT id, author_name, rating, title, comment, is_demo, created_at
       FROM reviews
       WHERE product_id = ?
       ORDER BY id DESC`
    )
    .all(id);

  const related = db
    .prepare(
      `SELECT * FROM products
       WHERE id != ?
       ORDER BY (CASE WHEN category = ? THEN 0 ELSE 1 END), rating DESC, id ASC
       LIMIT 4`
    )
    .all(id, raw.category)
    .map(formatProduct);

  res.json({
    ...formatProduct(raw),
    wishlisted,
    reviews,
    related,
  });
});

// POST /api/products/:id/reviews — add a real customer review & update average rating
router.post("/products/:id/reviews", requireAuth, (req, res) => {
  const productId = Number(req.params.id);
  const rating = Number(req.body.rating);
  const title = String(req.body.title || "").trim();
  const comment = String(req.body.comment || "").trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "Please select a rating from 1 to 5 stars." });
  }
  if (title.length < 2 || comment.length < 5) {
    return res
      .status(400)
      .json({ error: "Please enter a review headline and short comment." });
  }

  const product = db.prepare("SELECT id, rating, review_count FROM products WHERE id = ?").get(productId);
  if (!product) {
    return res.status(404).json({ error: "Product not found." });
  }

  const result = db
    .prepare(
      `INSERT INTO reviews (product_id, user_id, author_name, rating, title, comment, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    )
    .run(productId, req.user.id, req.user.name, rating, title, comment);

  // Recalculate rating smoothly from stored reviews
  const stats = db
    .prepare("SELECT COUNT(*) AS cnt, AVG(rating) AS avg FROM reviews WHERE product_id = ?")
    .get(productId);
  if (stats && stats.cnt > 0) {
    const newCount = Math.max(product.review_count + 1, stats.cnt);
    const blended = Number(((product.rating * Math.max(0, product.review_count) + rating) / (Math.max(0, product.review_count) + 1)).toFixed(1));
    db.prepare("UPDATE products SET rating = ?, review_count = ? WHERE id = ?").run(
      blended,
      newCount,
      productId
    );
  }

  const review = db
    .prepare(
      "SELECT id, author_name, rating, title, comment, is_demo, created_at FROM reviews WHERE id = ?"
    )
    .get(Number(result.lastInsertRowid));

  res.status(201).json({ message: "Thank you for your review!", review });
});

module.exports = router;
