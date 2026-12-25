# YogaMart — Full-Stack E-commerce Marketplace

A modern, full-featured e-commerce marketplace built with **HTML, CSS, JavaScript, Node.js, Express, and SQLite**. Designed with an elegant **sage green, ivory, and charcoal** brand identity while staying modular, readable, and beginner-friendly.

---

## Highlights & Features

### 1. 66 Curated Products Across 11 Categories
6 realistic products per category (with descriptions, pricing, strikethrough savings, stock counts, SKUs, multiple gallery images, and size/color variants):
- **Yoga Mats** · **Yoga Accessories** · **Fitness Equipment** · **Meditation Products**
- **Home Appliances** · **Men's Clothing** · **Women's Clothing** · **Footwear**
- **Lifestyle Accessories** · **Home & Living** · **Electronics**

### 2. Editorial Design & Navigation
- Custom **YogaMart SVG logo** (light & dark variants) and favicon
- Full-width lifestyle hero banner, value strip, **11 live category banners**, **Curated Collections** (`Mindful Morning`, `Studio Essentials`, `Calm Home`), tabbed **Trending / Best Sellers / New Arrivals** showcase, and **Seasonal Sale Banner** with one-click coupon copy
- Sticky navbar with **desktop Mega-Menu**, **live search dropdown suggestions**, wishlist & cart counters, account link, and a responsive **mobile drawer**

### 3. Advanced Shopping Features
- **Live search, filters & sorting** — Category, collection, min/max price, in-stock, on-sale, and sorting (`Featured`, `Price: Low/High`, `Top Rated`, `Name: A–Z / Z–A`, `Newest`)
- **Product details page (`product.html`)** — Multi-image gallery with interactive click-to-zoom, color/size variant pills, highlights, stock status, wishlist button, **customer reviews & write-review form**, and related recommendations
- **Wishlist (`wishlist.html`)** — Save products, move to cart, or remove
- **Recently viewed products** — Tracked per logged-in customer in SQLite
- **Shopping cart & coupons (`cart.html`)** — Variant labels, quantity steppers, express-shipping progress bar, and **server-side coupon validation**
- **Checkout & Order Tracking (`checkout.html`, `orders.html`)** — Saved address picker, demo payment options (`Cash on Delivery`, `Demo Card`, `Demo UPI`), atomic SQLite transactions, confirmation receipts, and a **visual Order Status Tracking timeline** (`Confirmed → Processing → Shipped → Delivered`)
- **Customer Account (`account.html`)** — Update profile/phone and manage multiple saved shipping addresses with default selection

### 4. Role-Protected Admin Dashboard (`admin.html`)
- Restricted to accounts with `role = 'admin'` (protected server-side with `requireAdmin`)
- **Overview & Charts** — KPI cards, revenue trend SVG line chart, and revenue-by-category bar chart (includes clearly labeled demo orders)
- **Products & Inventory** — Add, edit, delete products (with safety check protecting historical orders) and inline stock updates
- **Categories** — Add or remove departments
- **Orders** — View all orders and update fulfillment status (automatically logged to order tracking history)

---

## Demo Accounts & Coupon Codes

| Purpose | Credentials / Code | Details |
| --- | --- | --- |
| **Demo Admin** | `admin@yogamart.local` / `Admin@1234` | Unlocks `/admin.html` |
| **Demo Buyer** | `maya.demo@yogamart.local` / `Demo@1234` | Seeded with 6 labeled demo orders for dashboard charts |
| **Coupon `YOGA10`** | `YOGA10` | 10% off orders over $30 (max $35) |
| **Coupon `SAVE15`** | `SAVE15` | $15 off orders over $75 |
| **Coupon `WELLNESS20`** | `WELLNESS20` | 20% off orders over $100 (max $40) |

> Existing customer accounts and orders in `store.db` are **preserved automatically** during schema migrations.

---

## Requirements & How to Run

- **Node.js 22.5+** (uses Node's built-in `node:sqlite` — no separate DB server required)

1. Open a terminal inside this folder:
   ```bash
   cd /Users/nagaarjun/Downloads/codealpha1
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the server (if an older server is running on port 3000, stop it with `Ctrl + C` first):
   ```bash
   npm start
   ```
4. Visit **http://localhost:3000** in your browser.

---

## Project Structure

```text
codealpha1/
├── package.json              # Express dependency & "npm start"
├── database.js               # Safe SQLite migrations & 66-product seeding
├── server.js                 # Express server bootstrapping modular routes
├── middleware/
│   └── auth.js               # scrypt password hashing, sessions, requireAuth, requireAdmin
├── routes/
│   ├── auth.js               # Auth, profile & saved addresses CRUD
│   ├── products.js           # Categories, catalog filters, suggestions, reviews, recently viewed
│   ├── cart.js               # Variant-aware cart, wishlist & coupon validation
│   ├── orders.js             # Checkout transaction & order tracking history
│   └── admin.js              # Admin-only stats, product/category/order management
├── public/
│   ├── index.html            # Homepage, mega-menu, collections, sale banner & catalog
│   ├── product.html          # Gallery zoom, variants, wishlist, reviews & related items
│   ├── cart.html             # Cart with variants & coupon codes
│   ├── checkout.html         # Saved addresses, coupons & demo checkout
│   ├── auth.html             # Sign In / Create Account (split layout)
│   ├── orders.html           # Order history & visual status tracking timeline
│   ├── wishlist.html         # Saved products
│   ├── account.html          # Customer profile & address book
│   ├── admin.html            # Role-protected Admin Dashboard
│   ├── style.css             # Sage green, ivory & charcoal responsive design system
│   ├── app.js                # Shared navbar, mega-menu, search suggestions & helpers
│   └── images/               # Custom SVG logos, fallback SVG & local JPG photos
├── IMAGE_CREDITS.md          # Complete photo IDs & license attributions
└── README.md                 # This documentation
```

---

## Image Credits & Demo Data Notice

- All images are saved locally inside `public/images/` with graceful fallback to `placeholder.svg`. See [IMAGE_CREDITS.md](IMAGE_CREDITS.md) for every Unsplash photo ID and license.
- Sample reviews and seeded sales orders used for dashboard analytics are clearly tagged as **Demo** in the UI.
- Checkout and newsletter forms are simulated for learning — no real payment details are collected or charged.
