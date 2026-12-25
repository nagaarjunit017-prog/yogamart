// middleware/auth.js
// Shared authentication, password hashing, and role-check helpers.

const crypto = require("node:crypto");
const db = require("../database");

const SESSION_COOKIE = "yogamart_session";

// Turn a plain password into a salted hash using Node's built-in crypto module
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

// Safely check if a typed password matches a saved "salt:hash" string
function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || "").split(":");
  if (!salt || !key) return false;
  const keyBuffer = Buffer.from(key, "hex");
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

// Parse a single cookie value from the HTTP request header
function getCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rawValue.join("="));
    }
  }
  return null;
}

// Find the logged-in user from the session cookie (returns null if signed out)
function getSessionUser(req) {
  const token = getCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  return row || null;
}

// Create a session token in SQLite and set an HttpOnly cookie
function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(
    token,
    userId
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

// Remove a session from SQLite and clear the browser cookie
function clearSession(req, res) {
  const token = getCookie(req, SESSION_COOKIE);
  if (token) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

// Protect routes that require any signed-in user
function requireAuth(req, res, next) {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }
  req.user = user;
  next();
}

// Protect admin-only dashboard routes
function requireAdmin(req, res, next) {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: "Please sign in as an admin." });
  }
  if (user.role !== "admin") {
    return res.status(403).json({ error: "Admin access is required." });
  }
  req.user = user;
  next();
}

// Simple money rounding helper
function roundMoney(amount) {
  return Number(Number(amount || 0).toFixed(2));
}

module.exports = {
  SESSION_COOKIE,
  hashPassword,
  verifyPassword,
  getCookie,
  getSessionUser,
  createSession,
  clearSession,
  requireAuth,
  requireAdmin,
  roundMoney,
};
