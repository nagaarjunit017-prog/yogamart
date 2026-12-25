// routes/orders.js
// Checkout transactions (with server-side coupon validation) & order tracking history.

const express = require("express");
const db = require("../database");
const { requireAuth, roundMoney } = require("../middleware/auth");
const { evaluateCoupon } = require("./cart");

const router = express.Router();

// POST /api/orders — convert cart into an order inside one SQLite transaction
router.post("/orders", requireAuth, (req, res) => {
  const fullName = String(req.body.fullName || "").trim();
  const address = String(req.body.address || "").trim();
  const city = String(req.body.city || "").trim();
  const postalCode = String(req.body.postalCode || "").trim();
  const paymentMethod = String(req.body.paymentMethod || "").trim();
  const couponCode = String(req.body.couponCode || "").trim().toUpperCase();

  if (!fullName || !address || !city || !postalCode) {
    return res
      .status(400)
      .json({ error: "Please fill in all shipping address fields." });
  }

  const allowedPayments = ["Cash on Delivery", "Demo Card Payment", "Demo UPI"];
  if (!allowedPayments.includes(paymentMethod)) {
    return res.status(400).json({ error: "Please choose a valid payment method." });
  }

  try {
    db.exec("BEGIN");

    const cartItems = db
      .prepare(
        `SELECT
           c.product_id,
           c.quantity,
           c.variant_label,
           p.name,
           p.price,
           p.stock
         FROM cart_items c
         JOIN products p ON p.id = c.product_id
         WHERE c.user_id = ?`
      )
      .all(req.user.id);

    if (cartItems.length === 0) {
      db.exec("ROLLBACK");
      return res.status(400).json({ error: "Your cart is empty." });
    }

    let subtotal = 0;
    for (const item of cartItems) {
      if (item.quantity > item.stock) {
        db.exec("ROLLBACK");
        return res.status(400).json({
          error: `Not enough stock for ${item.name} (only ${item.stock} left).`,
        });
      }
      subtotal += item.price * item.quantity;
    }
    subtotal = roundMoney(subtotal);

    let discountAmount = 0;
    let appliedCoupon = "";
    if (couponCode) {
      const check = evaluateCoupon(couponCode, subtotal);
      if (!check.valid) {
        db.exec("ROLLBACK");
        return res.status(400).json({ error: check.error });
      }
      discountAmount = check.discount;
      appliedCoupon = check.coupon.code;
    }

    const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));

    const orderResult = db
      .prepare(
        `INSERT INTO orders
           (user_id, full_name, address, city, postal_code, payment_method, subtotal, discount_amount, coupon_code, total_amount, status, tracking_number, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', 'YM-TMP', 0)`
      )
      .run(
        req.user.id,
        fullName,
        address,
        city,
        postalCode,
        paymentMethod,
        subtotal,
        discountAmount,
        appliedCoupon,
        totalAmount
      );

    const orderId = Number(orderResult.lastInsertRowid);
    const trackingNumber = `YM-${String(orderId).padStart(6, "0")}`;
    db.prepare("UPDATE orders SET tracking_number = ? WHERE id = ?").run(
      trackingNumber,
      orderId
    );

    const insertItem = db.prepare(
      `INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, variant_label)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const reduceStock = db.prepare(
      "UPDATE products SET stock = stock - ? WHERE id = ?"
    );

    for (const item of cartItems) {
      insertItem.run(
        orderId,
        item.product_id,
        item.name,
        item.price,
        item.quantity,
        item.variant_label || ""
      );
      reduceStock.run(item.quantity, item.product_id);
    }

    db.prepare(
      "INSERT INTO order_status_history (order_id, status, note) VALUES (?, 'Confirmed', 'Order placed and confirmed.')"
    ).run(orderId);

    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(req.user.id);

    db.exec("COMMIT");

    res.status(201).json({
      message: "Order placed successfully!",
      order: {
        id: orderId,
        tracking_number: trackingNumber,
        subtotal,
        discount_amount: discountAmount,
        coupon_code: appliedCoupon,
        total_amount: totalAmount,
        status: "Confirmed",
        payment_method: paymentMethod,
        item_count: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      },
    });
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore if already rolled back
    }
    console.error("Order processing error:", error);
    res.status(500).json({ error: "Could not process order. Please try again." });
  }
});

// GET /api/orders — logged-in user's orders with items & status timeline
router.get("/orders", requireAuth, (req, res) => {
  const orders = db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC")
    .all(req.user.id);

  const getItems = db.prepare(
    `SELECT oi.*, p.image
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?
     ORDER BY oi.id ASC`
  );
  const getHistory = db.prepare(
    `SELECT status, note, created_at
     FROM order_status_history
     WHERE order_id = ?
     ORDER BY id ASC`
  );

  const fullOrders = orders.map((order) => ({
    ...order,
    items: getItems.all(order.id),
    history: getHistory.all(order.id),
  }));

  res.json(fullOrders);
});

module.exports = router;
