// routes/cart.js
// Variant-aware shopping cart, wishlist, and server-side coupon validation.

const express = require("express");
const db = require("../database");
const { requireAuth, roundMoney } = require("../middleware/auth");

const router = express.Router();

// Reusable helper: load cart items, subtotal, and savings
function getCartForUser(userId) {
  const items = db
    .prepare(
      `SELECT
         c.product_id,
         c.quantity,
         c.variant_label,
         p.name,
         p.category,
         p.price,
         p.original_price,
         p.stock,
         p.image
       FROM cart_items c
       JOIN products p ON p.id = c.product_id
       WHERE c.user_id = ?
       ORDER BY p.name ASC`
    )
    .all(userId);

  let subtotal = 0;
  let savings = 0;
  let totalItems = 0;

  for (const item of items) {
    item.line_total = roundMoney(item.price * item.quantity);
    subtotal += item.line_total;
    if (item.original_price && item.original_price > item.price) {
      savings += (item.original_price - item.price) * item.quantity;
    }
    totalItems += item.quantity;
  }

  return {
    items,
    totalItems,
    subtotal: roundMoney(subtotal),
    savings: roundMoney(savings),
  };
}

// Reusable server-side coupon validator (used by both /coupons/validate and POST /orders)
function evaluateCoupon(rawCode, subtotal) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return { valid: false, error: "Please enter a coupon code." };

  const coupon = db
    .prepare("SELECT * FROM coupons WHERE UPPER(code) = ? AND active = 1")
    .get(code);

  if (!coupon) {
    return { valid: false, error: `Coupon "${code}" is invalid or inactive.` };
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
    return { valid: false, error: `Coupon "${code}" has expired.` };
  }
  if (subtotal < coupon.min_order) {
    return {
      valid: false,
      error: `Minimum order of $${coupon.min_order.toFixed(2)} required for ${coupon.code}.`,
    };
  }

  let discount = 0;
  if (coupon.discount_type === "percent") {
    discount = subtotal * (coupon.discount_value / 100);
    if (coupon.max_discount && discount > coupon.max_discount) {
      discount = coupon.max_discount;
    }
  } else {
    discount = coupon.discount_value;
  }
  discount = roundMoney(Math.min(discount, subtotal));

  return {
    valid: true,
    coupon: {
      code: coupon.code,
      description: coupon.description,
      discount_type: coupon.discount_type,
      discount_value: coupon.discount_value,
    },
    discount,
    total: roundMoney(Math.max(0, subtotal - discount)),
  };
}

// ---------- Cart Endpoints ----------

router.get("/cart", requireAuth, (req, res) => {
  res.json(getCartForUser(req.user.id));
});

router.post("/cart", requireAuth, (req, res) => {
  const productId = Number(req.body.productId);
  const quantity = Number(req.body.quantity ?? 1);
  const variantLabel = String(req.body.variantLabel || "").trim().slice(0, 80);

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: "Invalid product ID." });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ error: "Quantity must be at least 1." });
  }

  const product = db
    .prepare("SELECT id, name, stock FROM products WHERE id = ?")
    .get(productId);
  if (!product) return res.status(404).json({ error: "Product not found." });
  if (product.stock <= 0) {
    return res.status(400).json({ error: `${product.name} is out of stock.` });
  }

  const existing = db
    .prepare(
      "SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?"
    )
    .get(req.user.id, productId);

  const newQty = (existing ? existing.quantity : 0) + quantity;
  if (newQty > product.stock) {
    return res.status(400).json({
      error: `Only ${product.stock} of ${product.name} available in stock.`,
    });
  }

  if (existing) {
    db.prepare(
      "UPDATE cart_items SET quantity = ?, variant_label = COALESCE(NULLIF(?, ''), variant_label) WHERE user_id = ? AND product_id = ?"
    ).run(newQty, variantLabel, req.user.id, productId);
  } else {
    db.prepare(
      "INSERT INTO cart_items (user_id, product_id, quantity, variant_label) VALUES (?, ?, ?, ?)"
    ).run(req.user.id, productId, newQty, variantLabel);
  }

  res.status(201).json({
    message: `Added ${product.name} to your cart.`,
    cart: getCartForUser(req.user.id),
  });
});

router.patch("/cart/:productId", requireAuth, (req, res) => {
  const productId = Number(req.params.productId);
  const quantity = Number(req.body.quantity);

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: "Invalid product ID." });
  }
  if (!Number.isInteger(quantity) || quantity < 0) {
    return res.status(400).json({ error: "Invalid quantity." });
  }

  if (quantity === 0) {
    db.prepare(
      "DELETE FROM cart_items WHERE user_id = ? AND product_id = ?"
    ).run(req.user.id, productId);
    return res.json({
      message: "Item removed from cart.",
      cart: getCartForUser(req.user.id),
    });
  }

  const product = db
    .prepare("SELECT name, stock FROM products WHERE id = ?")
    .get(productId);
  if (!product) return res.status(404).json({ error: "Product not found." });
  if (quantity > product.stock) {
    return res.status(400).json({
      error: `Only ${product.stock} of ${product.name} available in stock.`,
    });
  }

  db.prepare(
    "UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?"
  ).run(quantity, req.user.id, productId);

  res.json({
    message: "Cart updated.",
    cart: getCartForUser(req.user.id),
  });
});

router.delete("/cart/:productId", requireAuth, (req, res) => {
  const productId = Number(req.params.productId);
  db.prepare(
    "DELETE FROM cart_items WHERE user_id = ? AND product_id = ?"
  ).run(req.user.id, productId);
  res.json({
    message: "Item removed from cart.",
    cart: getCartForUser(req.user.id),
  });
});

// ---------- Coupon Endpoints ----------

router.get("/coupons", (req, res) => {
  const rows = db
    .prepare(
      "SELECT code, description, min_order FROM coupons WHERE active = 1 ORDER BY min_order ASC"
    )
    .all();
  res.json(rows);
});

router.post("/coupons/validate", requireAuth, (req, res) => {
  const cart = getCartForUser(req.user.id);
  const result = evaluateCoupon(req.body.code, cart.subtotal);
  if (!result.valid) {
    return res.status(400).json({ error: result.error });
  }
  res.json({
    ...result,
    subtotal: cart.subtotal,
    message: `Coupon ${result.coupon.code} applied! You save $${result.discount.toFixed(2)}.`,
  });
});

// ---------- Wishlist Endpoints ----------

router.get("/wishlist", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, w.created_at AS saved_at
       FROM wishlist_items w
       JOIN products p ON p.id = w.product_id
       WHERE w.user_id = ?
       ORDER BY w.created_at DESC`
    )
    .all(req.user.id);
  res.json(rows);
});

router.get("/wishlist/ids", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT product_id FROM wishlist_items WHERE user_id = ?")
    .all(req.user.id);
  res.json(rows.map((r) => r.product_id));
});

router.post("/wishlist/:productId", requireAuth, (req, res) => {
  const productId = Number(req.params.productId);
  const product = db.prepare("SELECT id, name FROM products WHERE id = ?").get(productId);
  if (!product) return res.status(404).json({ error: "Product not found." });

  const existing = db
    .prepare("SELECT 1 FROM wishlist_items WHERE user_id = ? AND product_id = ?")
    .get(req.user.id, productId);

  let saved;
  if (existing) {
    db.prepare("DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?").run(
      req.user.id,
      productId
    );
    saved = false;
  } else {
    db.prepare("INSERT INTO wishlist_items (user_id, product_id) VALUES (?, ?)").run(
      req.user.id,
      productId
    );
    saved = true;
  }

  const count = db
    .prepare("SELECT COUNT(*) AS c FROM wishlist_items WHERE user_id = ?")
    .get(req.user.id).c;

  res.json({
    saved,
    wishlistCount: count,
    message: saved
      ? `Saved ${product.name} to your wishlist.`
      : `Removed ${product.name} from your wishlist.`,
  });
});

module.exports = router;
module.exports.getCartForUser = getCartForUser;
module.exports.evaluateCoupon = evaluateCoupon;
