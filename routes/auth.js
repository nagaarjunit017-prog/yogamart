// routes/auth.js
// Authentication, profile update, and saved shipping addresses routes.

const express = require("express");
const db = require("../database");
const {
  hashPassword,
  verifyPassword,
  getSessionUser,
  createSession,
  clearSession,
  requireAuth,
} = require("../middleware/auth");

const router = express.Router();

// GET /api/auth/me — current user, cart count, and wishlist count
router.get("/me", (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    return res.json({ user: null, cartCount: 0, wishlistCount: 0 });
  }

  const cartRow = db
    .prepare(
      "SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items WHERE user_id = ?"
    )
    .get(user.id);
  const wishRow = db
    .prepare("SELECT COUNT(*) AS total FROM wishlist_items WHERE user_id = ?")
    .get(user.id);

  res.json({
    user,
    cartCount: cartRow.total,
    wishlistCount: wishRow.total,
  });
});

// POST /api/auth/register — create customer account
router.post("/register", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const phone = String(req.body.phone || "").trim();

  if (name.length < 2) {
    return res
      .status(400)
      .json({ error: "Please enter your name (at least 2 characters)." });
  }
  if (!email.includes("@") || !email.includes(".")) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (password.length < 6) {
    return res
      .status(400)
      .json({ error: "Password must be at least 6 characters long." });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res
      .status(409)
      .json({ error: "An account with this email already exists." });
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare(
      "INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, 'customer', ?)"
    )
    .run(name, email, passwordHash, phone);

  const userId = Number(result.lastInsertRowid);
  createSession(res, userId);

  res.status(201).json({
    user: { id: userId, name, email, role: "customer", phone },
    message: "Welcome to YogaMart! Your account is ready.",
  });
});

// POST /api/auth/login — sign in with email & password
router.post("/login", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!email || !password) {
    return res
      .status(400)
      .json({ error: "Please enter both email and password." });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }

  createSession(res, user.id);

  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || "",
    },
    message: "Signed in successfully!",
  });
});

// POST /api/auth/logout — delete session & clear cookie
router.post("/logout", (req, res) => {
  clearSession(req, res);
  res.json({ message: "Signed out." });
});

// PATCH /api/auth/profile — update name & phone for logged-in user
router.patch("/profile", requireAuth, (req, res) => {
  const name = String(req.body.name || "").trim();
  const phone = String(req.body.phone || "").trim();

  if (name.length < 2) {
    return res.status(400).json({ error: "Name must be at least 2 characters." });
  }

  db.prepare("UPDATE users SET name = ?, phone = ? WHERE id = ?").run(
    name,
    phone,
    req.user.id
  );

  const updated = db
    .prepare("SELECT id, name, email, role, phone, created_at FROM users WHERE id = ?")
    .get(req.user.id);

  res.json({ user: updated, message: "Profile updated." });
});

// ---------- Saved Addresses CRUD ----------

router.get("/addresses", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC"
    )
    .all(req.user.id);
  res.json(rows);
});

router.post("/addresses", requireAuth, (req, res) => {
  const label = String(req.body.label || "Home").trim();
  const fullName = String(req.body.fullName || "").trim();
  const phone = String(req.body.phone || "").trim();
  const addressLine = String(req.body.addressLine || "").trim();
  const city = String(req.body.city || "").trim();
  const state = String(req.body.state || "").trim();
  const postalCode = String(req.body.postalCode || "").trim();
  const country = String(req.body.country || "India").trim();
  const isDefault = req.body.isDefault ? 1 : 0;

  if (!fullName || !addressLine || !city || !postalCode) {
    return res
      .status(400)
      .json({ error: "Full name, street address, city, and postal code are required." });
  }

  const existingCount = db
    .prepare("SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?")
    .get(req.user.id).c;
  const makeDefault = existingCount === 0 || isDefault === 1 ? 1 : 0;

  if (makeDefault) {
    db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
  }

  const result = db
    .prepare(
      `INSERT INTO addresses
         (user_id, label, full_name, phone, address_line, city, state, postal_code, country, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.id,
      label,
      fullName,
      phone,
      addressLine,
      city,
      state,
      postalCode,
      country,
      makeDefault
    );

  const created = db
    .prepare("SELECT * FROM addresses WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ message: "Address saved.", address: created });
});

router.patch("/addresses/:id/default", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare("SELECT id FROM addresses WHERE id = ? AND user_id = ?")
    .get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: "Address not found." });
  }
  db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
  db.prepare("UPDATE addresses SET is_default = 1 WHERE id = ?").run(id);
  res.json({ message: "Default address updated." });
});

router.delete("/addresses/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db
    .prepare("DELETE FROM addresses WHERE id = ? AND user_id = ?")
    .run(id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Address not found." });
  }
  res.json({ message: "Address removed." });
});

module.exports = router;
