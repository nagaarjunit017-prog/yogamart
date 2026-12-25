// server.js
// Main Node.js + Express entry point for the YogaMart marketplace.
// Organizes API endpoints into clean, beginner-friendly route files inside /routes.

const path = require("node:path");
const express = require("express");
require("./database"); // Ensures tables, migrations & seed catalog exist on boot

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products");
const cartRoutes = require("./routes/cart");
const orderRoutes = require("./routes/orders");
const adminRoutes = require("./routes/admin");

const app = express();
const PORT = process.env.PORT || 3000;

// Parse incoming JSON request bodies
app.use(express.json());

// Serve frontend static assets (HTML, CSS, JS, images)
app.use(express.static(path.join(__dirname, "public")));

// Mount modular API routes
app.use("/api/auth", authRoutes);
app.use("/api", productRoutes);
app.use("/api", cartRoutes);
app.use("/api", orderRoutes);
app.use("/api/admin", adminRoutes);

// Friendly JSON 404 for unknown API endpoints
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// Start listening
app.listen(PORT, () => {
  console.log(`YogaMart marketplace is running at http://localhost:${PORT}`);
});
