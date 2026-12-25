// routes/admin.js
// Admin-only dashboard routes: sales analytics, products CRUD, stock updates,
// categories CRUD, and order status management.

const express = require("express");
const db = require("../database");
const { requireAdmin, roundMoney } = require("../middleware/auth");

const router = express.Router();

// Every route inside /api/admin requires a logged-in admin account
router.use(requireAdmin);

// GET /api/admin/stats — KPI metrics + revenue/category chart series
router.get("/stats", (req, res) => {
  const totals = db
    .prepare(
      `SELECT
         COUNT(*) AS total_orders,
         COALESCE(SUM(total_amount), 0) AS total_revenue,
         SUM(CASE WHEN is_demo = 1 THEN 1 ELSE 0 END) AS demo_orders
       FROM orders`
    )
    .get();

  const productStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total_products,
         SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) AS out_of_stock,
         SUM(CASE WHEN stock > 0 AND stock <= 12 THEN 1 ELSE 0 END) AS low_stock
       FROM products`
    )
    .get();

  const userCount = db
    .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'")
    .get().c;

  const categoryCount = db
    .prepare("SELECT COUNT(*) AS c FROM categories")
    .get().c;

  // Revenue by category for dashboard bar chart
  const revenueByCategory = db
    .prepare(
      `SELECT
         COALESCE(p.category, 'Other') AS category,
         ROUND(SUM(oi.unit_price * oi.quantity), 2) AS revenue,
         SUM(oi.quantity) AS units
       FROM order_items oi
       LEFT JOIN products p ON p.id = oi.product_id
       GROUP BY COALESCE(p.category, 'Other')
       ORDER BY revenue DESC
       LIMIT 8`
    )
    .all();

  // Order count by status
  const ordersByStatus = db
    .prepare(
      `SELECT status, COUNT(*) AS count FROM orders GROUP BY status`
    )
    .all();

  // Recent sales trend (chronological)
  const salesTrend = db
    .prepare(
      `SELECT
         substr(created_at, 1, 10) AS date,
         ROUND(SUM(total_amount), 2) AS revenue,
         COUNT(*) AS orders
       FROM orders
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date ASC
       LIMIT 14`
    )
    .all();

  res.json({
    totalRevenue: roundMoney(totals.total_revenue),
    totalOrders: totals.total_orders,
    demoOrders: totals.demo_orders || 0,
    totalProducts: productStats.total_products,
    outOfStock: productStats.out_of_stock || 0,
    lowStock: productStats.low_stock || 0,
    totalCustomers: userCount,
    totalCategories: categoryCount,
    revenueByCategory,
    ordersByStatus,
    salesTrend,
  });
});

// ---------- Product Management ----------

router.get("/products", (req, res) => {
  const rows = db.prepare("SELECT * FROM products ORDER BY id DESC").all();
  res.json(rows);
});

router.post("/products", (req, res) => {
  const name = String(req.body.name || "").trim();
  const category = String(req.body.category || "").trim();
  const price = Number(req.body.price);
  const originalPrice =
    req.body.original_price !== undefined && req.body.original_price !== ""
      ? Number(req.body.original_price)
      : null;
  const stock = Number(req.body.stock ?? 0);
  const image = String(req.body.image || "/images/placeholder.svg").trim();
  const description = String(req.body.description || "").trim();
  const badge = String(req.body.badge || "").trim();
  const sku = String(req.body.sku || `YM-${Date.now().toString().slice(-5)}`).trim();
  const highlights = String(req.body.highlights || "").trim();
  const collection = String(req.body.collection || "").trim();

  if (!name || !category || !Number.isFinite(price) || price < 0 || !description) {
    return res
      .status(400)
      .json({ error: "Name, category, valid price, and description are required." });
  }
  if (!Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({ error: "Stock must be a non-negative integer." });
  }

  const gallery = JSON.stringify([image]);
  const result = db
    .prepare(
      `INSERT INTO products
         (name, category, price, original_price, stock, badge, highlights, description, image, sku, gallery, collection, is_new)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      name,
      category,
      roundMoney(price),
      originalPrice !== null && Number.isFinite(originalPrice) ? roundMoney(originalPrice) : null,
      stock,
      badge,
      highlights,
      description,
      image,
      sku,
      gallery,
      collection
    );

  const created = db
    .prepare("SELECT * FROM products WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ message: "Product added.", product: created });
});

router.patch("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Product not found." });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  const category = req.body.category !== undefined ? String(req.body.category).trim() : existing.category;
  const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;
  const originalPrice =
    req.body.original_price !== undefined
      ? req.body.original_price === "" || req.body.original_price === null
        ? null
        : Number(req.body.original_price)
      : existing.original_price;
  const stock = req.body.stock !== undefined ? Number(req.body.stock) : existing.stock;
  const image = req.body.image !== undefined ? String(req.body.image).trim() : existing.image;
  const description = req.body.description !== undefined ? String(req.body.description).trim() : existing.description;
  const badge = req.body.badge !== undefined ? String(req.body.badge).trim() : existing.badge;

  if (!name || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({ error: "Please provide valid product fields." });
  }

  db.prepare(
    `UPDATE products
     SET name = ?, category = ?, price = ?, original_price = ?, stock = ?, image = ?, description = ?, badge = ?
     WHERE id = ?`
  ).run(name, category, roundMoney(price), originalPrice, stock, image, description, badge, id);

  const updated = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  res.json({ message: "Product updated.", product: updated });
});

router.delete("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  // Check if product is referenced by existing historical orders
  const usedInOrders = db
    .prepare("SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?")
    .get(id).c;
  if (usedInOrders > 0) {
    return res.status(409).json({
      error: "This product appears in past orders and cannot be deleted. Set its stock to 0 instead.",
    });
  }

  const result = db.prepare("DELETE FROM products WHERE id = ?").run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Product not found." });
  }
  res.json({ message: "Product deleted." });
});

// ---------- Category Management ----------

router.get("/categories", (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category = c.name
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();
  res.json(rows);
});

router.post("/categories", (req, res) => {
  const name = String(req.body.name || "").trim();
  const tagline = String(req.body.tagline || "").trim();
  const image = String(req.body.image || "/images/placeholder.svg").trim();
  if (!name) return res.status(400).json({ error: "Category name is required." });

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  try {
    const result = db
      .prepare(
        "INSERT INTO categories (name, slug, tagline, image, sort_order) VALUES (?, ?, ?, ?, 99)"
      )
      .run(name, slug, tagline, image);
    const created = db
      .prepare("SELECT * FROM categories WHERE id = ?")
      .get(Number(result.lastInsertRowid));
    res.status(201).json({ message: "Category added.", category: created });
  } catch {
    res.status(409).json({ error: "That category already exists." });
  }
});

router.delete("/categories/:id", (req, res) => {
  const id = Number(req.params.id);
  const cat = db.prepare("SELECT name FROM categories WHERE id = ?").get(id);
  if (!cat) return res.status(404).json({ error: "Category not found." });

  const used = db
    .prepare("SELECT COUNT(*) AS c FROM products WHERE category = ?")
    .get(cat.name).c;
  if (used > 0) {
    return res.status(409).json({
      error: `Cannot delete "${cat.name}" while ${used} product(s) belong to it.`,
    });
  }

  db.prepare("DELETE FROM categories WHERE id = ?").run(id);
  res.json({ message: "Category deleted." });
});

// ---------- Order Management ----------

router.get("/orders", (req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, u.email AS customer_email
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       ORDER BY o.id DESC`
    )
    .all();

  const getItems = db.prepare("SELECT * FROM order_items WHERE order_id = ?");
  res.json(orders.map((o) => ({ ...o, items: getItems.all(o.id) })));
});

router.patch("/orders/:id/status", (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || "").trim();
  const note = String(req.body.note || "").trim();
  const allowed = ["Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"];

  if (!allowed.includes(status)) {
    return res.status(400).json({ error: "Invalid order status." });
  }

  const existing = db.prepare("SELECT id FROM orders WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Order not found." });

  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, id);
  db.prepare(
    "INSERT INTO order_status_history (order_id, status, note) VALUES (?, ?, ?)"
  ).run(id, status, note || `Status updated to ${status} by admin.`);

  res.json({ message: `Order #${id} updated to ${status}.`, status });
});

module.exports = router;
