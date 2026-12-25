// database.js
// Sets up and safely migrates our SQLite database using Node's built-in "node:sqlite".
// Preserves all existing users, carts, and orders while adding marketplace tables
// and seeding 66 realistic products across 11 YogaMart categories.

const crypto = require("node:crypto");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const dbPath = path.join(__dirname, "store.db");
const db = new DatabaseSync(dbPath);

// Enforce foreign keys and improve concurrent read/write smoothness
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA journal_mode = WAL;");

// ---------- Helper: Safe non-destructive column migration ----------
function addColumnIfMissing(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Local password hashing helper for seeding the demo admin account cleanly
function hashSeedPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

// ---------- Core Tables ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    tagline TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '/images/placeholder.svg',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    original_price REAL,
    stock INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 4.8,
    review_count INTEGER NOT NULL DEFAULT 0,
    badge TEXT NOT NULL DEFAULT '',
    highlights TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    image TEXT NOT NULL,
    sku TEXT NOT NULL DEFAULT '',
    gallery TEXT NOT NULL DEFAULT '[]',
    variants TEXT NOT NULL DEFAULT '{}',
    collection TEXT NOT NULL DEFAULT '',
    is_trending INTEGER NOT NULL DEFAULT 0,
    is_new INTEGER NOT NULL DEFAULT 0,
    is_bestseller INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    phone TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    variant_label TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS wishlist_items (
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER,
    author_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    title TEXT NOT NULL,
    comment TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
    discount_value REAL NOT NULL,
    min_order REAL NOT NULL DEFAULT 0,
    max_discount REAL,
    active INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT 'Home',
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    address_line TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'India',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS recently_viewed (
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    subtotal REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    coupon_code TEXT NOT NULL DEFAULT '',
    total_amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Confirmed',
    tracking_number TEXT NOT NULL DEFAULT '',
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    variant_label TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );
`);

// Safe migrations for existing older store.db files
addColumnIfMissing("products", "original_price", "REAL");
addColumnIfMissing("products", "rating", "REAL NOT NULL DEFAULT 4.8");
addColumnIfMissing("products", "review_count", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "badge", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("products", "highlights", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("products", "sku", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("products", "gallery", "TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing("products", "variants", "TEXT NOT NULL DEFAULT '{}'");
addColumnIfMissing("products", "collection", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("products", "is_trending", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "is_new", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "is_bestseller", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "created_at", "TEXT NOT NULL DEFAULT ''");

addColumnIfMissing("users", "role", "TEXT NOT NULL DEFAULT 'customer'");
addColumnIfMissing("users", "phone", "TEXT NOT NULL DEFAULT ''");

addColumnIfMissing("cart_items", "variant_label", "TEXT NOT NULL DEFAULT ''");

addColumnIfMissing("orders", "subtotal", "REAL NOT NULL DEFAULT 0");
addColumnIfMissing("orders", "discount_amount", "REAL NOT NULL DEFAULT 0");
addColumnIfMissing("orders", "coupon_code", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("orders", "tracking_number", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("orders", "is_demo", "INTEGER NOT NULL DEFAULT 0");

addColumnIfMissing("order_items", "variant_label", "TEXT NOT NULL DEFAULT ''");

// Backfill order subtotals/tracking numbers on any older rows
db.exec(`
  UPDATE orders SET subtotal = total_amount WHERE subtotal = 0;
  UPDATE orders SET tracking_number = 'YM-' || printf('%06d', id) WHERE tracking_number = '';
`);

// ---------- Seed 11 Categories ----------
const seedCategories = [
  { name: "Yoga Mats", slug: "yoga-mats", tagline: "Grip, cushion & mindful alignment", image: "/images/catalog/yoga-mat-1.jpg", sort_order: 1 },
  { name: "Yoga Accessories", slug: "yoga-accessories", tagline: "Blocks, straps, bolsters & care", image: "/images/catalog/yoga-mat-2.jpg", sort_order: 2 },
  { name: "Fitness Equipment", slug: "fitness-equipment", tagline: "Strength, mobility & home training", image: "/images/catalog/fitness-1.jpg", sort_order: 3 },
  { name: "Meditation Products", slug: "meditation-products", tagline: "Cushions, bowls, incense & calm", image: "/images/catalog/meditation-1.jpg", sort_order: 4 },
  { name: "Home Appliances", slug: "home-appliances", tagline: "Air, kitchen & daily wellness tech", image: "/images/catalog/appliance-1.jpg", sort_order: 5 },
  { name: "Men's Clothing", slug: "mens-clothing", tagline: "Organic layers & movement wear", image: "/images/hoodie.jpg", sort_order: 6 },
  { name: "Women's Clothing", slug: "womens-clothing", tagline: "Sculpting comfort & breathable flow", image: "/images/catalog/womens-1.jpg", sort_order: 7 },
  { name: "Footwear", slug: "footwear", tagline: "Balanced sneakers, slides & grip socks", image: "/images/sneakers.jpg", sort_order: 8 },
  { name: "Lifestyle Accessories", slug: "lifestyle-accessories", tagline: "Bags, bottles, eyewear & carry", image: "/images/backpack.jpg", sort_order: 9 },
  { name: "Home & Living", slug: "home-living", tagline: "Ceramics, lighting & serene decor", image: "/images/lamp.jpg", sort_order: 10 },
  { name: "Electronics", slug: "electronics", tagline: "Audio, wearables & focused workspaces", image: "/images/smartwatch.jpg", sort_order: 11 },
];

const upsertCategory = db.prepare(`
  INSERT INTO categories (name, slug, tagline, image, sort_order)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(name) DO UPDATE SET
    tagline = excluded.tagline,
    image = excluded.image,
    sort_order = excluded.sort_order
`);
for (const c of seedCategories) {
  upsertCategory.run(c.name, c.slug, c.tagline, c.image, c.sort_order);
}

// ---------- Re-map old 4 generic category names on legacy 8 products ----------
const legacyRemap = [
  ["Wireless Headphones", "Electronics"],
  ["Mechanical Keyboard", "Electronics"],
  ["Smart Watch", "Electronics"],
  ["Classic Cotton Hoodie", "Men's Clothing"],
  ["Running Sneakers", "Footwear"],
  ["Canvas Backpack", "Lifestyle Accessories"],
  ["Ceramic Coffee Mug", "Home & Living"],
  ["Minimal Desk Lamp", "Home & Living"],
];
const remapStmt = db.prepare("UPDATE products SET category = ? WHERE name = ? AND category IN ('Clothing', 'Accessories', 'Home')");
for (const [name, newCat] of legacyRemap) {
  remapStmt.run(newCat, name);
}

// ---------- Seed 66 Realistic Products (6 per category across 11 categories) ----------
const catalog = [
  // 1. Yoga Mats (6)
  {
    name: "TerraGrip Natural Cork Yoga Mat",
    category: "Yoga Mats",
    price: 78.0,
    original_price: 98.0,
    stock: 24,
    rating: 4.9,
    review_count: 342,
    badge: "Best Seller",
    sku: "YM-MAT-001",
    collection: "Mindful Morning",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/catalog/yoga-mat-1.jpg",
    gallery: ["/images/catalog/yoga-mat-1.jpg", "/images/catalog/yoga-mat-2.jpg", "/images/catalog/meditation-1.jpg"],
    variants: { color: ["Natural Cork", "Sage Earth", "Charcoal Slate"], size: ["Standard (183cm)", "Long (200cm)"] },
    highlights: "Sustainably harvested Portuguese cork surface|Grip improves naturally with light moisture|5mm high-density natural tree rubber base|Laser-etched minimalist alignment center line",
    description: "Designed for hot vinyasa and daily grounding flows, TerraGrip pairs antimicrobial cork with cushioned natural rubber for rock-solid traction and joint comfort.",
  },
  {
    name: "CloudAlign 6mm Eco TPE Mat",
    category: "Yoga Mats",
    price: 49.0,
    original_price: 62.0,
    stock: 38,
    rating: 4.7,
    review_count: 198,
    badge: "Popular",
    sku: "YM-MAT-002",
    collection: "Studio Essentials",
    is_trending: 1,
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Eucalyptus", "Sandstone", "Mist Gray"], size: ["6mm Standard", "6mm Wide"] },
    highlights: "PVC-free closed-cell eco TPE foam|Dual-texture non-slip grip|Ultra-lightweight 0.9kg for commuting|Includes woven cotton carrying strap",
    description: "Soft on knees and effortless to carry to class, CloudAlign brings crisp double-sided traction and gentle rebound cushioning to every stretch.",
  },
  {
    name: "AeroFold Travel Yoga Mat (2mm)",
    category: "Yoga Mats",
    price: 44.0,
    original_price: null,
    stock: 19,
    rating: 4.6,
    review_count: 87,
    badge: "New Arrival",
    sku: "YM-MAT-003",
    collection: "Mindful Morning",
    is_new: 1,
    image: "/images/catalog/yoga-mat-1.jpg",
    gallery: ["/images/catalog/yoga-mat-1.jpg", "/images/backpack.jpg"],
    variants: { color: ["Forest Sage", "Terracotta", "Stone"], size: ["2mm Travel"] },
    highlights: "Folds flat to fit any carry-on bag|Microfiber suede top absorbs sweat quickly|Only 1.1kg featherweight profile|Machine-washable cold gentle cycle",
    description: "Never miss your practice on the road. AeroFold tucks cleanly into backpacks or luggage and doubles as a hygienic studio mat topper.",
  },
  {
    name: "ZenDense Pro Alignment Mat (8mm)",
    category: "Yoga Mats",
    price: 92.0,
    original_price: 118.0,
    stock: 14,
    rating: 4.9,
    review_count: 164,
    badge: "Save 22%",
    sku: "YM-MAT-004",
    collection: "Studio Essentials",
    is_bestseller: 1,
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Deep Pine", "Charcoal", "Oat Ivory"], size: ["8mm Extra Thick"] },
    highlights: "Extra-plush 8mm orthopedic cushioning|Subtle etched shoulder & foot alignment guides|Reinforced anti-tear inner mesh|Ideal for restorative yoga & pilates",
    description: "Built for practitioners who crave extra knee, wrist, and spine support during long floor sequences without sacrificing firm balance.",
  },
  {
    name: "LinenTouch Hot Yoga Mat Towel",
    category: "Yoga Mats",
    price: 34.0,
    original_price: 42.0,
    stock: 46,
    rating: 4.8,
    review_count: 112,
    badge: "",
    sku: "YM-MAT-005",
    collection: "Studio Essentials",
    image: "/images/catalog/yoga-mat-1.jpg",
    gallery: ["/images/catalog/yoga-mat-1.jpg", "/images/catalog/yoga-mat-2.jpg"],
    variants: { color: ["Sage", "Ivory", "Warm Clay"], size: ["183 x 61cm"] },
    highlights: "Silicone micro-grip backing prevents bunching|Ultra-absorbent recycled microfiber|Dries 3x faster than cotton|Full mat coverage",
    description: "Stay steady through intense heated classes with our silky quick-dry towel engineered to anchor smoothly over any yoga mat.",
  },
  {
    name: "StudioCore Natural Jute Mat",
    category: "Yoga Mats",
    price: 68.0,
    original_price: null,
    stock: 22,
    rating: 4.7,
    review_count: 74,
    badge: "Eco Pick",
    sku: "YM-MAT-006",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/meditation-1.jpg"],
    variants: { color: ["Raw Jute / Sage", "Raw Jute / Espresso"], size: ["Standard"] },
    highlights: "Organic woven jute fiber surface|Natural earthy texture for barefoot traction|Biodegradable polymer base|Plastic-free kraft packaging",
    description: "Earthy, tactile, and naturally durable—StudioCore weaves organic jute into a grounded practice surface built to last for years.",
  },

  // 2. Yoga Accessories (6)
  {
    name: "High-Density Cork Yoga Block Set (2-Pack)",
    category: "Yoga Accessories",
    price: 32.0,
    original_price: 40.0,
    stock: 44,
    rating: 4.9,
    review_count: 256,
    badge: "Best Seller",
    sku: "YM-ACC-001",
    collection: "Studio Essentials",
    is_bestseller: 1,
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Natural Cork"], size: ["Standard (9x6x4 in)", "Slim (9x6x3 in)"] },
    highlights: "Solid sustainably harvested cork (0.9kg each)|Beveled edges for comfortable wrist support|Zero wobble in standing balances|Odor-resistant & easy to wipe clean",
    description: "Substantial weight and warm tactile grip help bring the floor closer in lunges, triangles, and deep seated stretches.",
  },
  {
    name: "Organic Cotton D-Ring Yoga Strap",
    category: "Yoga Accessories",
    price: 16.5,
    original_price: null,
    stock: 60,
    rating: 4.8,
    review_count: 141,
    badge: "",
    sku: "YM-ACC-002",
    collection: "Studio Essentials",
    image: "/images/catalog/yoga-mat-1.jpg",
    gallery: ["/images/catalog/yoga-mat-1.jpg", "/images/catalog/yoga-mat-2.jpg"],
    variants: { color: ["Sage", "Charcoal", "Sand"], size: ["8 ft", "10 ft"] },
    highlights: "Heavy-weave unbleached organic cotton|Solid brushed metal double D-ring buckle|Soft non-chafing grip|Helps deepen hamstring & shoulder flexibility",
    description: "Extend your reach safely and comfortably with a durable woven strap that holds tension securely without slipping.",
  },
  {
    name: "Buckwheat Restorative Yoga Bolster",
    category: "Yoga Accessories",
    price: 58.0,
    original_price: 72.0,
    stock: 17,
    rating: 4.9,
    review_count: 129,
    badge: "Top Rated",
    sku: "YM-ACC-003",
    collection: "Calm Home",
    is_trending: 1,
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Sage Linen", "Oat Ivory", "Slate"], size: ["Cylindrical", "Rectangular"] },
    highlights: "Filled with organic hulling buckwheat|Removable washable linen-cotton cover|Reinforced stitched side handle|Supports yin, prenatal & restorative poses",
    description: "Plush yet firmly supportive, our restorative bolster cradles the spine, chest, or knees during deeply calming evening sessions.",
  },
  {
    name: "Harmony Cork Yoga Wheel",
    category: "Yoga Accessories",
    price: 46.0,
    original_price: 56.0,
    stock: 21,
    rating: 4.7,
    review_count: 93,
    badge: "New Arrival",
    sku: "YM-ACC-004",
    collection: "Studio Essentials",
    is_new: 1,
    image: "/images/catalog/fitness-3.jpg",
    gallery: ["/images/catalog/fitness-3.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Cork / Forest", "Cork / Obsidian"], size: ["13 in Diameter"] },
    highlights: "Supports up to 225kg static load|6mm padded cork outer ring|Releases upper-back & chest tension|Great for backbend & balance drills",
    description: "Open tight shoulders and soothe tired backs with a sturdy, sweat-resistant cork wheel shaped for natural spinal contours.",
  },
  {
    name: "Botanical Yoga Mat Cleaner Spray",
    category: "Yoga Accessories",
    price: 15.0,
    original_price: null,
    stock: 55,
    rating: 4.8,
    review_count: 184,
    badge: "",
    sku: "YM-ACC-005",
    collection: "Mindful Morning",
    image: "/images/catalog/home-1.jpg",
    gallery: ["/images/catalog/home-1.jpg", "/images/catalog/meditation-1.jpg"],
    variants: { color: ["Eucalyptus & Mint", "Lavender & Cedar"], size: ["200ml Glass", "500ml Refill"] },
    highlights: "Plant-based non-toxic formula|Essential oils neutralize odors gently|Leaves zero slippery residue|Safe for cork, rubber & TPE mats",
    description: "Refresh your practice space in seconds with a calming botanical mist packaged in a reusable amber glass bottle.",
  },
  {
    name: "Minimalist Yoga Knee Pad Cushion (Pair)",
    category: "Yoga Accessories",
    price: 22.0,
    original_price: 28.0,
    stock: 33,
    rating: 4.7,
    review_count: 68,
    badge: "",
    sku: "YM-ACC-006",
    collection: "Studio Essentials",
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Forest Sage", "Charcoal"], size: ["15mm Pair"] },
    highlights: "Ergonomic concave center hugs joints|15mm high-density gel-free foam|Water-resistant & wipeable|Fits effortlessly inside any gym tote",
    description: "Protect knees, elbows, and wrists during tabletop, low lunges, and plank transitions with featherlight contoured cushions.",
  },

  // 3. Fitness Equipment (6)
  {
    name: "Matte Cast-Iron Dumbbell Pair",
    category: "Fitness Equipment",
    price: 54.0,
    original_price: 68.0,
    stock: 28,
    rating: 4.8,
    review_count: 221,
    badge: "Best Seller",
    sku: "YM-FIT-001",
    collection: "Home Studio",
    is_bestseller: 1,
    image: "/images/catalog/fitness-1.jpg",
    gallery: ["/images/catalog/fitness-1.jpg", "/images/catalog/fitness-2.jpg"],
    variants: { color: ["Charcoal", "Sage Green"], size: ["2 x 3kg", "2 x 5kg", "2 x 8kg"] },
    highlights: "Soft-touch matte silicone coating|Anti-roll hex head design|Ergonomic contoured grip handle|Quiet & gentle on hardwood floors",
    description: "Sculpted for both strength circuits and living-room storage, these matte dumbbells deliver balanced resistance with refined styling.",
  },
  {
    name: "Studio Kettlebell — Powder Coated",
    category: "Fitness Equipment",
    price: 48.0,
    original_price: 59.0,
    stock: 19,
    rating: 4.9,
    review_count: 147,
    badge: "Top Rated",
    sku: "YM-FIT-002",
    collection: "Home Studio",
    is_trending: 1,
    image: "/images/catalog/fitness-2.jpg",
    gallery: ["/images/catalog/fitness-2.jpg", "/images/catalog/fitness-1.jpg"],
    variants: { color: ["Obsidian", "Forest"], size: ["8kg", "12kg", "16kg"] },
    highlights: "Single-piece gravity-cast iron body|Chip-resistant textured powder coat|Wide smooth handle for two-hand swings|Flat calibrated base for renegade rows",
    description: "A studio-grade kettlebell built for swings, goblet squats, and core conditioning with a balanced feel that inspires consistent training.",
  },
  {
    name: "Fabric Resistance Band Kit (5-Level)",
    category: "Fitness Equipment",
    price: 29.0,
    original_price: 38.0,
    stock: 52,
    rating: 4.8,
    review_count: 304,
    badge: "Save 24%",
    sku: "YM-FIT-003",
    collection: "Home Studio",
    is_bestseller: 1,
    image: "/images/catalog/fitness-1.jpg",
    gallery: ["/images/catalog/fitness-1.jpg", "/images/catalog/fitness-3.jpg"],
    variants: { color: ["Sage Gradient", "Neutral Stone"], size: ["5-Band Set"] },
    highlights: "Non-roll woven elastic blend|Five progressive strengths (Extra Light–Heavy)|Gentle on skin & won't snap|Includes breathable travel pouch",
    description: "Target glutes, hips, and upper body anywhere with durable fabric resistance bands that stay flat through every rep.",
  },
  {
    name: "Weighted Speed Jump Rope",
    category: "Fitness Equipment",
    price: 24.0,
    original_price: null,
    stock: 36,
    rating: 4.7,
    review_count: 95,
    badge: "New Arrival",
    sku: "YM-FIT-004",
    collection: "Home Studio",
    is_new: 1,
    image: "/images/catalog/fitness-3.jpg",
    gallery: ["/images/catalog/fitness-3.jpg", "/images/catalog/fitness-2.jpg"],
    variants: { color: ["Matte Black", "Sage / Silver"], size: ["Adjustable (3m)"] },
    highlights: "Precision ball-bearing aluminum handles|Tangle-free coated steel cable|Quick-adjust sizing screws|Optional removable handle weights",
    description: "Crisp feedback and smooth rotation make warm-ups, cardio intervals, and footwork drills effortless at home or outdoors.",
  },
  {
    name: "Textured Mobility Foam Roller",
    category: "Fitness Equipment",
    price: 34.0,
    original_price: 42.0,
    stock: 31,
    rating: 4.8,
    review_count: 176,
    badge: "",
    sku: "YM-FIT-005",
    collection: "Home Studio",
    image: "/images/catalog/fitness-2.jpg",
    gallery: ["/images/catalog/fitness-2.jpg", "/images/catalog/yoga-mat-2.jpg"],
    variants: { color: ["Slate Gray", "Forest Sage"], size: ["33cm Standard", "45cm Long"] },
    highlights: "Dual-zone massage ridge pattern|Rigid hollow core maintains shape|Sweat-proof high-density EVA foam|Relieves post-workout muscle tightness",
    description: "Recover faster after runs, lifts, or studio flows with targeted myofascial release for calves, quads, glutes, and upper back.",
  },
  {
    name: "Pilates Toning Ring & Mini Ball Set",
    category: "Fitness Equipment",
    price: 36.0,
    original_price: 45.0,
    stock: 25,
    rating: 4.8,
    review_count: 89,
    badge: "Popular",
    sku: "YM-FIT-006",
    collection: "Studio Essentials",
    image: "/images/catalog/fitness-3.jpg",
    gallery: ["/images/catalog/fitness-3.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Sage", "Warm Taupe"], size: ["14 in Ring + 9 in Ball"] },
    highlights: "Fiberglass ring with plush dual foam pads|Anti-burst matte mini stability ball|Ideal for core, posture & inner thigh work|Compact enough for travel",
    description: "Bring boutique pilates studio sculpting home with a gentle-resistance magic circle paired with a soft matte barre ball.",
  },

  // 4. Meditation Products (6)
  {
    name: "Zafu & Zabuton Meditation Cushion Set",
    category: "Meditation Products",
    price: 84.0,
    original_price: 105.0,
    stock: 16,
    rating: 4.9,
    review_count: 214,
    badge: "Best Seller",
    sku: "YM-MED-001",
    collection: "Calm Home",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Moss Sage", "Ivory Linen", "Charcoal"], size: ["Standard Set"] },
    highlights: "Organic buckwheat-filled round Zafu cushion|Wide padded cotton Zabuton floor mat|Promotes upright, relaxed spinal alignment|Washable removable outer linen covers",
    description: "Transform any quiet corner into a dedicated sanctuary. Our matched Zafu and Zabuton cushion set eases hip and ankle pressure during long sits.",
  },
  {
    name: "Hand-Hammered Himalayan Singing Bowl",
    category: "Meditation Products",
    price: 62.0,
    original_price: 78.0,
    stock: 15,
    rating: 4.9,
    review_count: 158,
    badge: "Top Rated",
    sku: "YM-MED-002",
    collection: "Calm Home",
    is_bestseller: 1,
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/lamp.jpg"],
    variants: { color: ["Antique Brass", "Matte Bronze"], size: ["5 in", "6.5 in"] },
    highlights: "Individually hand-tuned bronze alloy|Warm sustained harmonic resonance|Includes suede-wrapped wooden mallet|Hand-stitched silk ring cushion included",
    description: "Anchor breathwork sessions and mark the start or end of meditation with rich, lingering acoustic tones crafted by traditional artisans.",
  },
  {
    name: "Sandalwood & Vetiver Incense Gift Box",
    category: "Meditation Products",
    price: 24.0,
    original_price: null,
    stock: 48,
    rating: 4.8,
    review_count: 132,
    badge: "",
    sku: "YM-MED-003",
    collection: "Mindful Morning",
    image: "/images/catalog/home-1.jpg",
    gallery: ["/images/catalog/home-1.jpg", "/images/catalog/meditation-1.jpg"],
    variants: { color: ["Sandalwood & Vetiver", "Cedar & Sage"], size: ["60 Sticks + Holder"] },
    highlights: "100% natural wood resins & essential oils|Charcoal-free low-smoke clean burn|45-minute calming burn per stick|Includes minimalist brass ash holder",
    description: "Grounding earthy aromatics gently scent your meditation or reading room without synthetic fragrances or harsh smoke.",
  },
  {
    name: "Weighted Silk Aromatherapy Eye Pillow",
    category: "Meditation Products",
    price: 28.0,
    original_price: 35.0,
    stock: 37,
    rating: 4.9,
    review_count: 191,
    badge: "Popular",
    sku: "YM-MED-004",
    collection: "Mindful Morning",
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Sage Silk", "Ivory", "Charcoal"], size: ["Lavender Scented", "Unscented"] },
    highlights: "Organic flaxseed & dried lavender fill|Gentle pressure soothes eye strain|Cool-touch removable mulberry silk sleeve|Perfect for savasana & deep sleep",
    description: "Softly block out ambient light and melt tension across the brow during final relaxation, breathwork, or restorative naps.",
  },
  {
    name: "Minimalist Ceramic Backflow Diffuser",
    category: "Meditation Products",
    price: 42.0,
    original_price: 52.0,
    stock: 22,
    rating: 4.7,
    review_count: 84,
    badge: "New Arrival",
    sku: "YM-MED-005",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/home-1.jpg",
    gallery: ["/images/catalog/home-1.jpg", "/images/mug.jpg"],
    variants: { color: ["Matte Stone", "Forest Glaze"], size: ["One Size"] },
    highlights: "Kiln-fired matte stoneware construction|Whisper-quiet ultrasonic mist mode|Soft warm optional night glow|Auto shut-off when water runs low",
    description: "Sculptural home fragrance piece that diffuses fine cool mist and gentle essential oil aroma for up to 8 uninterrupted hours.",
  },
  {
    name: "Mindful Daily Reflection Journal",
    category: "Meditation Products",
    price: 21.0,
    original_price: null,
    stock: 64,
    rating: 4.8,
    review_count: 117,
    badge: "",
    sku: "YM-MED-006",
    collection: "Mindful Morning",
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/lamp.jpg"],
    variants: { color: ["Sage Linen", "Sand", "Charcoal"], size: ["A5 Hardcover (240p)"] },
    highlights: "Lay-flat thread-bound linen cover|120gsm fountain-pen-friendly cream paper|Guided morning gratitude & evening wind-down|Built-in ribbon bookmark",
    description: "Build a gentle five-minute journaling habit with calm, uncluttered prompts printed on thick FSC-certified ivory paper.",
  },

  // 5. Home Appliances (6)
  {
    name: "PureBreeze HEPA-13 Air Purifier",
    category: "Home Appliances",
    price: 129.0,
    original_price: 159.0,
    stock: 14,
    rating: 4.9,
    review_count: 238,
    badge: "Best Seller",
    sku: "YM-APP-001",
    collection: "Calm Home",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/catalog/appliance-1.jpg",
    gallery: ["/images/catalog/appliance-1.jpg", "/images/catalog/appliance-2.jpg"],
    variants: { color: ["Matte Ivory", "Charcoal"], size: ["Up to 350 sq ft", "Up to 600 sq ft"] },
    highlights: "True HEPA-13 captures 99.97% of fine particles|Ultra-quiet 22dB sleep mode|Real-time air quality light ring|Low-energy brushless motor",
    description: "Breathe noticeably fresher air during yoga, sleep, or work. Designed in a calm matte silhouette that blends naturally into modern rooms.",
  },
  {
    name: "Nordic Pour Gooseneck Electric Kettle",
    category: "Home Appliances",
    price: 79.0,
    original_price: 96.0,
    stock: 20,
    rating: 4.8,
    review_count: 175,
    badge: "Top Rated",
    sku: "YM-APP-002",
    collection: "Mindful Morning",
    is_trending: 1,
    image: "/images/catalog/appliance-2.jpg",
    gallery: ["/images/catalog/appliance-2.jpg", "/images/mug.jpg"],
    variants: { color: ["Matte Black", "Warm Cream"], size: ["0.9L"] },
    highlights: "Precision temperature hold (40°C–100°C)|Balanced gooseneck spout for slow pours|304 food-grade stainless steel interior|Built-in brew stopwatch display",
    description: "Turn morning herbal tea, matcha, or pour-over coffee into a serene ritual with exact degree control and effortless drip-free pouring.",
  },
  {
    name: "NutriBlend Personal Smoothie Blender",
    category: "Home Appliances",
    price: 64.0,
    original_price: 82.0,
    stock: 26,
    rating: 4.7,
    review_count: 149,
    badge: "Save 22%",
    sku: "YM-APP-003",
    collection: "Mindful Morning",
    image: "/images/catalog/appliance-3.jpg",
    gallery: ["/images/catalog/appliance-3.jpg", "/images/catalog/appliance-1.jpg"],
    variants: { color: ["Sage", "Stone White", "Matte Black"], size: ["600ml Cup x2"] },
    highlights: "900W high-torque ice-crushing motor|BPA-free Tritan blend-and-go bottles|One-touch pulse & smoothie modes|Dishwasher-safe detachable blades",
    description: "Blend silky post-workout smoothies, green juices, and almond butter bowls in under 30 seconds with minimal countertop footprint.",
  },
  {
    name: "MistCalm Cool-Mist Humidifier (4L)",
    category: "Home Appliances",
    price: 58.0,
    original_price: null,
    stock: 18,
    rating: 4.8,
    review_count: 112,
    badge: "New Arrival",
    sku: "YM-APP-004",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/appliance-1.jpg",
    gallery: ["/images/catalog/appliance-1.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Ivory", "Soft Sage"], size: ["4L Top-Fill"] },
    highlights: "Easy wide top-fill tank (no flipping)|Up to 32 hours continuous runtime|Built-in essential oil aroma tray|Auto-shutoff & silent ultrasonic output",
    description: "Restore gentle balanced humidity for better sleep, glowing skin, and happier houseplants throughout dry seasons.",
  },
  {
    name: "BaristaLite Compact Espresso Maker",
    category: "Home Appliances",
    price: 169.0,
    original_price: 210.0,
    stock: 9,
    rating: 4.8,
    review_count: 96,
    badge: "Seasonal Sale",
    sku: "YM-APP-005",
    collection: "Mindful Morning",
    image: "/images/catalog/appliance-2.jpg",
    gallery: ["/images/catalog/appliance-2.jpg", "/images/catalog/appliance-3.jpg"],
    variants: { color: ["Brushed Steel", "Matte Charcoal"], size: ["15-Bar Compact"] },
    highlights: "15-bar Italian pump extraction|Fast 35-second thermoblock preheat|Swivel steam wand for silky oat milk microfoam|Slim 15cm countertop width",
    description: "Café-caliber espresso shots and velvety lattes in a remarkably compact body tailored for serene modern kitchens.",
  },
  {
    name: "WarmToast 2-Slice Ceramic Toaster",
    category: "Home Appliances",
    price: 49.0,
    original_price: null,
    stock: 23,
    rating: 4.6,
    review_count: 64,
    badge: "",
    sku: "YM-APP-006",
    collection: "Calm Home",
    image: "/images/catalog/appliance-3.jpg",
    gallery: ["/images/catalog/appliance-3.jpg", "/images/catalog/appliance-2.jpg"],
    variants: { color: ["Cream / Oak", "Sage / Walnut"], size: ["2-Slice Wide"] },
    highlights: "Extra-wide slots fit sourdough & bagels|6 precision browning settings|Defrost, reheat & cancel functions|Removable slide-out crumb tray",
    description: "Soft rounded lines and warm natural wood accents elevate an everyday kitchen staple into a piece worth leaving on the counter.",
  },

  // 6. Men's Clothing (6)
  {
    name: "Classic Cotton Hoodie",
    category: "Men's Clothing",
    price: 39.99,
    original_price: 54.99,
    stock: 25,
    rating: 4.8,
    review_count: 196,
    badge: "Best Seller",
    sku: "YM-MEN-001",
    collection: "Mindful Morning",
    is_bestseller: 1,
    image: "/images/hoodie.jpg",
    gallery: ["/images/hoodie.jpg", "/images/catalog/mens-1.jpg", "/images/catalog/mens-3.jpg"],
    variants: { color: ["Slate Navy", "Forest Sage", "Charcoal"], size: ["S", "M", "L", "XL"] },
    highlights: "100% heavyweight organic brushed cotton (380 GSM)|Relaxed unisex everyday silhouette|Double-lined hood with matching cotton cords|Pre-shrunk fabric with reinforced cuffs",
    description: "Warm, breathable organic cotton hoodie in deep slate navy. Soft-brushed inside with structured cuffs and a roomy kangaroo pocket built to hold its shape wash after wash.",
  },
  {
    name: "Organic Bamboo Movement Tee",
    category: "Men's Clothing",
    price: 28.0,
    original_price: 35.0,
    stock: 42,
    rating: 4.8,
    review_count: 162,
    badge: "Popular",
    sku: "YM-MEN-002",
    collection: "Studio Essentials",
    is_trending: 1,
    image: "/images/catalog/mens-3.jpg",
    gallery: ["/images/catalog/mens-3.jpg", "/images/hoodie.jpg"],
    variants: { color: ["Obsidian", "Sage Mist", "Bone White"], size: ["S", "M", "L", "XL"] },
    highlights: "Silky bamboo-organic cotton jersey blend|Naturally breathable & odor-resistant|Raglan sleeves allow overhead mobility|Clean athletic-relaxed drape",
    description: "A remarkably soft everyday tee that breathes through studio practice and layers effortlessly under jackets for travel or weekends.",
  },
  {
    name: "FlexWeave Performance Joggers",
    category: "Men's Clothing",
    price: 58.0,
    original_price: 72.0,
    stock: 29,
    rating: 4.9,
    review_count: 215,
    badge: "Top Rated",
    sku: "YM-MEN-003",
    collection: "Studio Essentials",
    is_bestseller: 1,
    image: "/images/catalog/mens-2.jpg",
    gallery: ["/images/catalog/mens-2.jpg", "/images/catalog/mens-1.jpg"],
    variants: { color: ["Charcoal", "Deep Olive", "Sand"], size: ["S", "M", "L", "XL"] },
    highlights: "4-way stretch recycled nylon-spandex|Concealed zip pocket fits phones securely|Tapered ankle with soft rib cuff|Quick-dry water-repellent finish",
    description: "From morning lunges to evening coffee runs, FlexWeave joggers combine tailored structure with unrestricted stretch.",
  },
  {
    name: "LinenBlend Relaxed Studio Shirt",
    category: "Men's Clothing",
    price: 52.0,
    original_price: null,
    stock: 21,
    rating: 4.7,
    review_count: 78,
    badge: "New Arrival",
    sku: "YM-MEN-004",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/mens-1.jpg",
    gallery: ["/images/catalog/mens-1.jpg", "/images/catalog/mens-2.jpg"],
    variants: { color: ["Ivory", "Eucalyptus", "Slate"], size: ["S", "M", "L", "XL"] },
    highlights: "55% European flax linen, 45% organic cotton|Breathable open-weave texture|Natural corozo nut buttons|Pre-washed for effortless softness",
    description: "Airy, timeless button-down tailored for warm-weather comfort, casual Fridays, and easy post-practice layering.",
  },
  {
    name: "AllWeather Studio Utility Jacket",
    category: "Men's Clothing",
    price: 94.0,
    original_price: 124.0,
    stock: 13,
    rating: 4.8,
    review_count: 109,
    badge: "Save 24%",
    sku: "YM-MEN-005",
    collection: "Mindful Morning",
    image: "/images/catalog/mens-2.jpg",
    gallery: ["/images/catalog/mens-2.jpg", "/images/hoodie.jpg"],
    variants: { color: ["Deep Pine", "Graphite"], size: ["M", "L", "XL"] },
    highlights: "Wind-resistant matte recycled shell|Soft breathable mesh interior lining|Two-way zipper with storm flap|Hidden interior passport pocket",
    description: "Minimal outer layer crafted for crisp morning walks and commutes, shedding light drizzle while maintaining clean tailored lines.",
  },
  {
    name: "BreathEasy 7\" Training Shorts",
    category: "Men's Clothing",
    price: 38.0,
    original_price: 46.0,
    stock: 34,
    rating: 4.7,
    review_count: 121,
    badge: "",
    sku: "YM-MEN-006",
    collection: "Studio Essentials",
    image: "/images/catalog/mens-3.jpg",
    gallery: ["/images/catalog/mens-3.jpg", "/images/catalog/mens-2.jpg"],
    variants: { color: ["Slate", "Olive", "Black"], size: ["S", "M", "L", "XL"] },
    highlights: "7-inch inseam with split mobility hem|Lightweight laser-perforated fabric|Soft knit drawcord waistband|Available with breathable liner",
    description: "Featherlight training shorts engineered to stay dry and out of your way during hot yoga, squats, or sunny jogs.",
  },

  // 7. Women's Clothing (6)
  {
    name: "AlignFlow High-Waist Yoga Leggings",
    category: "Women's Clothing",
    price: 62.0,
    original_price: 78.0,
    stock: 36,
    rating: 4.9,
    review_count: 388,
    badge: "Best Seller",
    sku: "YM-WMN-001",
    collection: "Studio Essentials",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/catalog/womens-1.jpg",
    gallery: ["/images/catalog/womens-1.jpg", "/images/catalog/yoga-mat-2.jpg"],
    variants: { color: ["Forest Sage", "Obsidian", "Warm Clay"], size: ["XS", "S", "M", "L"] },
    highlights: "Buttery-soft brushed matte interlock fabric|No-dig wide high-rise waistband|Four-way squat-proof stretch|Hidden back waistband key pocket",
    description: "Weightless coverage designed to move like a second skin through deep stretches, inversions, and all-day errands.",
  },
  {
    name: "CalmMove Seamless Ribbed Sports Bra",
    category: "Women's Clothing",
    price: 34.0,
    original_price: 42.0,
    stock: 41,
    rating: 4.8,
    review_count: 207,
    badge: "Popular",
    sku: "YM-WMN-002",
    collection: "Studio Essentials",
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/catalog/womens-1.jpg"],
    variants: { color: ["Sage", "Ivory", "Charcoal"], size: ["XS", "S", "M", "L"] },
    highlights: "Light-to-medium sculpting support|Fine ribbed seamless knit prevents chafing|Removable breathable modesty pads|Flattering longline silhouette",
    description: "Effortlessly bridges studio and street—wear it solo for vinyasa or layered under an open linen overshirt.",
  },
  {
    name: "CloudKnit Oversized Lounge Crewneck",
    category: "Women's Clothing",
    price: 54.0,
    original_price: 68.0,
    stock: 23,
    rating: 4.9,
    review_count: 174,
    badge: "New Arrival",
    sku: "YM-WMN-003",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/hoodie.jpg",
    gallery: ["/images/hoodie.jpg", "/images/catalog/womens-1.jpg"],
    variants: { color: ["Oat Ivory", "Sage", "Slate Navy"], size: ["XS", "S", "M", "L"] },
    highlights: "Plush organic French terry fleece|Dropped shoulder relaxed drape|Wide ribbed cuffs & hip-skimming hem|Garment-dyed for lived-in softness",
    description: "Wrap up after evening yoga in breathable organic warmth with refined minimalist tailoring.",
  },
  {
    name: "BambooDrape Long-Sleeve Wrap Top",
    category: "Women's Clothing",
    price: 44.0,
    original_price: null,
    stock: 27,
    rating: 4.8,
    review_count: 96,
    badge: "",
    sku: "YM-WMN-004",
    collection: "Mindful Morning",
    image: "/images/catalog/womens-1.jpg",
    gallery: ["/images/catalog/womens-1.jpg", "/images/catalog/yoga-mat-1.jpg"],
    variants: { color: ["Soft Sage", "Warm Sand", "Black"], size: ["XS", "S", "M", "L"] },
    highlights: "Fluid bamboo-modal sustainable blend|Adjustable wrap tie flatters every waist|Thumbhole cuffs keep warmth in|Ideal studio warm-up layer",
    description: "Graceful ballet-inspired studio layer that drapes softly and slips off effortlessly as your flow warms up.",
  },
  {
    name: "BreatheHigh Flared Lounge Pants",
    category: "Women's Clothing",
    price: 58.0,
    original_price: 74.0,
    stock: 19,
    rating: 4.7,
    review_count: 118,
    badge: "Save 22%",
    sku: "YM-WMN-005",
    collection: "Calm Home",
    image: "/images/catalog/yoga-mat-1.jpg",
    gallery: ["/images/catalog/yoga-mat-1.jpg", "/images/catalog/womens-1.jpg"],
    variants: { color: ["Charcoal", "Espresso", "Sage"], size: ["XS", "S", "M", "L"] },
    highlights: "Soft breathable modal-spandex knit|Flattering subtle flare silhouette|Deep side seam pockets|Zero-cling fluid drape",
    description: "Designed for restorative mornings, travel days, and remote work—polished enough to step out, cozy enough to meditate in.",
  },
  {
    name: "ModalAir Cropped Flow Tank",
    category: "Women's Clothing",
    price: 29.0,
    original_price: null,
    stock: 49,
    rating: 4.7,
    review_count: 143,
    badge: "",
    sku: "YM-WMN-006",
    collection: "Studio Essentials",
    image: "/images/catalog/womens-1.jpg",
    gallery: ["/images/catalog/womens-1.jpg", "/images/catalog/yoga-mat-2.jpg"],
    variants: { color: ["Chalk", "Sage", "Terracotta"], size: ["XS", "S", "M", "L"] },
    highlights: "Featherlight Lenzing modal jersey|High neckline stays put in inversions|Pairs perfectly with high-rise leggings|Tag-free comfort finish",
    description: "Cool, airy movement tank designed with thoughtful coverage so you stay completely focused on your breath.",
  },

  // 8. Footwear (6)
  {
    name: "Running Sneakers",
    category: "Footwear",
    price: 64.99,
    original_price: 84.99,
    stock: 18,
    rating: 4.7,
    review_count: 142,
    badge: "Best Seller",
    sku: "YM-FTW-001",
    collection: "Studio Essentials",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/sneakers.jpg",
    gallery: ["/images/sneakers.jpg", "/images/catalog/footwear-1.jpg", "/images/catalog/footwear-2.jpg"],
    variants: { color: ["Chalk / Slate", "Sage / Cream", "Charcoal"], size: ["US 7", "US 8", "US 9", "US 10", "US 11"] },
    highlights: "Breathable engineered chalk-white mesh upper|Soft suede overlays for structured support|Responsive dual-density foam cushioning|High-traction sculpted outsole",
    description: "Clean, architectural sneakers designed to move seamlessly from morning runs to city errands, combining airy mesh ventilation with cloud-soft heel support.",
  },
  {
    name: "CloudStep Recovery Slides",
    category: "Footwear",
    price: 34.0,
    original_price: 42.0,
    stock: 40,
    rating: 4.9,
    review_count: 263,
    badge: "Top Rated",
    sku: "YM-FTW-002",
    collection: "Calm Home",
    is_bestseller: 1,
    image: "/images/catalog/footwear-1.jpg",
    gallery: ["/images/catalog/footwear-1.jpg", "/images/sneakers.jpg"],
    variants: { color: ["Oatmeal", "Forest Sage", "Matte Black"], size: ["US 7", "US 8", "US 9", "US 10", "US 11"] },
    highlights: "Contoured arch support recovery footbed|Impact-absorbing dual-density EVA|Water-friendly & easy to rinse clean|Whisper-quiet textured outsole",
    description: "Slip into soothing relief right after studio sessions, long runs, or full days on your feet.",
  },
  {
    name: "Strider Everyday Knit Trainers",
    category: "Footwear",
    price: 78.0,
    original_price: 96.0,
    stock: 22,
    rating: 4.8,
    review_count: 118,
    badge: "New Arrival",
    sku: "YM-FTW-003",
    collection: "Mindful Morning",
    is_new: 1,
    image: "/images/catalog/footwear-2.jpg",
    gallery: ["/images/catalog/footwear-2.jpg", "/images/sneakers.jpg"],
    variants: { color: ["Warm Gray", "Charcoal", "Sand"], size: ["US 7", "US 8", "US 9", "US 10", "US 11"] },
    highlights: "Sock-like recycled knit upper|Flexible natural-motion sole|Padded Achilles heel collar|Machine-washable removable insole",
    description: "Lightweight knit trainers designed for effortless daily walking, gym sessions, and minimalist travel packing.",
  },
  {
    name: "TerraWalk Minimal Leather Loafers",
    category: "Footwear",
    price: 89.0,
    original_price: 112.0,
    stock: 15,
    rating: 4.8,
    review_count: 74,
    badge: "Popular",
    sku: "YM-FTW-004",
    collection: "Calm Home",
    image: "/images/catalog/footwear-1.jpg",
    gallery: ["/images/catalog/footwear-1.jpg", "/images/catalog/footwear-2.jpg"],
    variants: { color: ["Espresso", "Sand Suede"], size: ["US 7", "US 8", "US 9", "US 10"] },
    highlights: "Supple responsibly sourced suede leather|Cushioned cork & memory foam insole|Slip-on collapsible heel design|Flexible natural crepe sole",
    description: "Refined casual loafers balancing understated tailoring with sneaker-like comfort for studio-to-office days.",
  },
  {
    name: "BareBalance Studio Grip Socks (2-Pack)",
    category: "Footwear",
    price: 19.0,
    original_price: null,
    stock: 65,
    rating: 4.9,
    review_count: 204,
    badge: "",
    sku: "YM-FTW-005",
    collection: "Studio Essentials",
    image: "/images/catalog/yoga-mat-2.jpg",
    gallery: ["/images/catalog/yoga-mat-2.jpg", "/images/sneakers.jpg"],
    variants: { color: ["Sage / Ivory", "Charcoal / Slate"], size: ["S/M", "M/L"] },
    highlights: "Full-sole botanical silicone grip dots|Combed organic cotton breathability|Gentle arch compression band|Ideal for pilates, barre & yoga",
    description: "Stay warm and firmly anchored on hardwood or reformer carriages with soft, low-profile organic grip socks.",
  },
  {
    name: "TrailEase Water-Resistant Chelsea Boots",
    category: "Footwear",
    price: 114.0,
    original_price: 142.0,
    stock: 11,
    rating: 4.7,
    review_count: 61,
    badge: "Seasonal Sale",
    sku: "YM-FTW-006",
    collection: "Mindful Morning",
    image: "/images/catalog/footwear-2.jpg",
    gallery: ["/images/catalog/footwear-2.jpg", "/images/catalog/footwear-1.jpg"],
    variants: { color: ["Charcoal", "Walnut Brown"], size: ["US 8", "US 9", "US 10", "US 11"] },
    highlights: "Weather-sealed matte vegan leather|Elasticated pull-on ankle gussets|High-grip lugged rubber sole|Warm breathable lining",
    description: "Rain-ready minimalist boots built to look sharp while keeping you steady and dry across city streets.",
  },

  // 9. Lifestyle Accessories (6)
  {
    name: "Canvas Backpack",
    category: "Lifestyle Accessories",
    price: 44.0,
    original_price: 58.0,
    stock: 20,
    rating: 4.9,
    review_count: 271,
    badge: "Best Seller",
    sku: "YM-LFS-001",
    collection: "Mindful Morning",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/backpack.jpg",
    gallery: ["/images/backpack.jpg", "/images/catalog/accessory-tote.jpg", "/images/catalog/accessory-wallet.jpg"],
    variants: { color: ["Cognac Sand", "Forest Sage", "Charcoal"], size: ["22L Daily"] },
    highlights: "Water-resistant waxed cotton canvas exterior|Padded sleeve fits laptops up to 15.6 inches|Vegetable-tanned strap accents & metal hardware|Quick-access front organizer & side pocket",
    description: "A timeless commuter backpack crafted from durable sand-cognac waxed canvas. Thoughtfully organized inside so your laptop, charger, notebook, and bottle stay secure.",
  },
  {
    name: "Insulated Steel Water Bottle (750ml)",
    category: "Lifestyle Accessories",
    price: 28.0,
    original_price: 34.0,
    stock: 54,
    rating: 4.9,
    review_count: 318,
    badge: "Top Rated",
    sku: "YM-LFS-002",
    collection: "Studio Essentials",
    is_bestseller: 1,
    image: "/images/catalog/accessory-bottle.jpg",
    gallery: ["/images/catalog/accessory-bottle.jpg", "/images/backpack.jpg"],
    variants: { color: ["Sage", "Matte Black", "Stone White"], size: ["500ml", "750ml"] },
    highlights: "Double-wall vacuum stainless steel|Keeps drinks cold 24h or hot 12h|Sweat-free powder-coat finish|Leakproof bamboo-capped carry lid",
    description: "Stay hydrated from morning practice through evening commute with a sleek, toxin-free insulated bottle.",
  },
  {
    name: "Polarized Heritage Sunglasses",
    category: "Lifestyle Accessories",
    price: 48.0,
    original_price: 62.0,
    stock: 27,
    rating: 4.8,
    review_count: 134,
    badge: "Popular",
    sku: "YM-LFS-003",
    collection: "Mindful Morning",
    image: "/images/catalog/accessory-glasses.jpg",
    gallery: ["/images/catalog/accessory-glasses.jpg", "/images/catalog/accessory-wallet.jpg"],
    variants: { color: ["Tortoise", "Matte Obsidian", "Olive Translucent"], size: ["Standard Fit"] },
    highlights: "UV400 polarized scratch-resistant lenses|Lightweight plant-based bio-acetate frame|Reinforced five-barrel hinges|Includes felt fold-flat case",
    description: "Timeless architectural frames offering crisp glare-free clarity on outdoor runs, beach walks, and sunny commutes.",
  },
  {
    name: "Slim Vegetable-Tanned Card Wallet",
    category: "Lifestyle Accessories",
    price: 36.0,
    original_price: null,
    stock: 32,
    rating: 4.8,
    review_count: 109,
    badge: "New Arrival",
    sku: "YM-LFS-004",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/accessory-wallet.jpg",
    gallery: ["/images/catalog/accessory-wallet.jpg", "/images/backpack.jpg"],
    variants: { color: ["Cognac", "Espresso", "Black"], size: ["6-Card Slim"] },
    highlights: "Full-grain vegetable-tanned leather|RFID-blocking discreet lining|Quick-pull tab for daily cards|Ages into a rich unique patina",
    description: "Trim bulk from your pocket with a meticulously stitched minimalist bifold crafted to hold cards and folded notes neatly.",
  },
  {
    name: "Organic Heavy Canvas Market Tote",
    category: "Lifestyle Accessories",
    price: 22.0,
    original_price: 28.0,
    stock: 48,
    rating: 4.8,
    review_count: 166,
    badge: "",
    sku: "YM-LFS-005",
    collection: "Calm Home",
    image: "/images/catalog/accessory-tote.jpg",
    gallery: ["/images/catalog/accessory-tote.jpg", "/images/backpack.jpg"],
    variants: { color: ["Natural Ecru", "Sage", "Charcoal"], size: ["18L Tote"] },
    highlights: "Thick 16oz organic cotton duck canvas|Reinforced bottom holds groceries & books|Interior zippered valuables pouch|Dedicated side loop for rolled mat",
    description: "Versatile everyday tote that carries farmer's market finds, laptops, or your studio kit with effortless style.",
  },
  {
    name: "Compact Merino Travel Blanket Scarf",
    category: "Lifestyle Accessories",
    price: 52.0,
    original_price: 65.0,
    stock: 18,
    rating: 4.9,
    review_count: 82,
    badge: "",
    sku: "YM-LFS-006",
    collection: "Calm Home",
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/catalog/accessory-tote.jpg"],
    variants: { color: ["Warm Oat", "Sage Heather", "Charcoal"], size: ["200 x 70cm"] },
    highlights: "Ethically sourced fine merino wool blend|Breathable warmth without itchiness|Doubles as savasana shawl or plane wrap|Natural temperature regulation",
    description: "Wrap up during cool meditation mornings or chilly flights in cloud-soft merino woven for timeless versatility.",
  },

  // 10. Home & Living (6)
  {
    name: "Ceramic Coffee Mug",
    category: "Home & Living",
    price: 14.99,
    original_price: null,
    stock: 40,
    rating: 4.8,
    review_count: 98,
    badge: "Popular",
    sku: "YM-HOM-001",
    collection: "Calm Home",
    is_bestseller: 1,
    image: "/images/mug.jpg",
    gallery: ["/images/mug.jpg", "/images/lamp.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Slate Glaze", "Sage", "Chalk"], size: ["350ml"] },
    highlights: "350 ml capacity in matte slate stoneware|Thick thermal walls keep drinks warm longer|Raw unglazed clay foot rim for tactile grip|Dishwasher and microwave safe",
    description: "Hand-finished matte stoneware mug featuring a calm slate glaze and raw clay base. Sized generously for morning coffee, matcha, or evening herbal tea.",
  },
  {
    name: "Minimal Desk Lamp",
    category: "Home & Living",
    price: 29.5,
    original_price: 39.0,
    stock: 14,
    rating: 4.8,
    review_count: 163,
    badge: "Save 24%",
    sku: "YM-HOM-002",
    collection: "Calm Home",
    is_trending: 1,
    image: "/images/lamp.jpg",
    gallery: ["/images/lamp.jpg", "/images/catalog/home-1.jpg", "/images/mug.jpg"],
    variants: { color: ["Matte Charcoal", "Warm Sand"], size: ["Standard LED"] },
    highlights: "Matte charcoal aluminum with brass pivot joints|3 touch-dimming warmth levels (2700K–5000K)|Flicker-free eye-care LED diffuser|Weighted compact base saves desk space",
    description: "Sculptural modern desk lamp designed to elevate any workspace. Smoothly pivot the head to direct warm ambient light right where you read, sketch, or work.",
  },
  {
    name: "Hand-Poured Soy Cedarwood Candle",
    category: "Home & Living",
    price: 26.0,
    original_price: 32.0,
    stock: 42,
    rating: 4.9,
    review_count: 148,
    badge: "Best Seller",
    sku: "YM-HOM-003",
    collection: "Calm Home",
    image: "/images/catalog/home-1.jpg",
    gallery: ["/images/catalog/home-1.jpg", "/images/mug.jpg"],
    variants: { color: ["Cedar & Sage", "Fig & Santal", "Amber & Tea"], size: ["220g (50h burn)"] },
    highlights: "100% clean-burning botanical soy wax|Lead-free braided cotton wick|Reusable matte ceramic vessel|Up to 50 hours of subtle aroma",
    description: "Create instant evening calm with warm cedarwood, crushed sage leaf, and soft bergamot notes poured in small batches.",
  },
  {
    name: "Woven Waffle Organic Throw Blanket",
    category: "Home & Living",
    price: 68.0,
    original_price: 85.0,
    stock: 17,
    rating: 4.9,
    review_count: 112,
    badge: "New Arrival",
    sku: "YM-HOM-004",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/meditation-1.jpg",
    gallery: ["/images/catalog/meditation-1.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Sage", "Warm Ivory", "Slate"], size: ["130 x 180cm"] },
    highlights: "GOTS-certified organic long-staple cotton|Airy dimensional waffle weave|Pre-washed for immediate cloud softness|Year-round breathable layering weight",
    description: "Drape tactile comfort over a sofa, bed, or meditation corner with our generously sized breathable organic waffle throw.",
  },
  {
    name: "Stoneware Minimalist Tea Set (4-Piece)",
    category: "Home & Living",
    price: 56.0,
    original_price: null,
    stock: 16,
    rating: 4.8,
    review_count: 79,
    badge: "",
    sku: "YM-HOM-005",
    collection: "Mindful Morning",
    image: "/images/mug.jpg",
    gallery: ["/images/mug.jpg", "/images/catalog/appliance-2.jpg"],
    variants: { color: ["Matte Ivory", "Slate Sage"], size: ["Teapot + 2 Cups + Tray"] },
    highlights: "Includes 600ml teapot & stainless infuser|Two handleless thermal tasting cups|Natural bamboo serving tray|Dishwasher safe stoneware pieces",
    description: "Invite friends over for slow afternoon oolong, chamomile, or green tea served in quiet Scandinavian ceramics.",
  },
  {
    name: "Acoustic Linen Cushion Cover Pair",
    category: "Home & Living",
    price: 38.0,
    original_price: 48.0,
    stock: 29,
    rating: 4.7,
    review_count: 66,
    badge: "",
    sku: "YM-HOM-006",
    collection: "Calm Home",
    image: "/images/catalog/home-1.jpg",
    gallery: ["/images/catalog/home-1.jpg", "/images/lamp.jpg"],
    variants: { color: ["Sage / Ivory", "Sand / Charcoal"], size: ["45 x 45cm Pair"] },
    highlights: "Heavyweight Belgian-style flax linen|Hidden tone-matched zipper closure|Softens room texture & warmth|Machine washable cold",
    description: "Effortlessly refresh sofas or reading chairs with relaxed, earthy woven linen cushion covers.",
  },

  // 11. Electronics (6)
  {
    name: "Wireless Headphones",
    category: "Electronics",
    price: 59.99,
    original_price: 79.99,
    stock: 15,
    rating: 4.8,
    review_count: 248,
    badge: "Best Seller",
    sku: "YM-ELC-001",
    collection: "Mindful Morning",
    is_bestseller: 1,
    is_trending: 1,
    image: "/images/headphones.jpg",
    gallery: ["/images/headphones.jpg", "/images/catalog/electronics-hp2.jpg", "/images/hero-banner.jpg"],
    variants: { color: ["Matte Obsidian", "Warm Silver", "Deep Sage"], size: ["Standard"] },
    highlights: "30-hour battery life with USB-C fast charge|Active noise isolation & plush memory foam cushions|Bluetooth 5.3 multipoint pairing|Foldable matte obsidian travel design",
    description: "Lightweight over-ear Bluetooth headphones engineered for crisp stereo sound, deep balanced bass, and all-day comfort whether you are commuting, studying, or taking calls.",
  },
  {
    name: "Mechanical Keyboard",
    category: "Electronics",
    price: 74.5,
    original_price: 94.0,
    stock: 10,
    rating: 4.9,
    review_count: 184,
    badge: "Top Rated",
    sku: "YM-ELC-002",
    collection: "Studio Essentials",
    is_bestseller: 1,
    image: "/images/keyboard.jpg",
    gallery: ["/images/keyboard.jpg", "/images/catalog/electronics-kb2.jpg"],
    variants: { color: ["Slate / Ivory", "Obsidian"], size: ["Tactile Brown", "Linear Red"] },
    highlights: "Compact 75% anodized aluminum frame|Hot-swappable tactile mechanical switches|Double-shot PBT keycaps|Detachable braided USB-C cable",
    description: "A refined compact mechanical keyboard built for satisfying, quiet tactile typing. Its space-saving layout frees up desk room without sacrificing dedicated arrow keys.",
  },
  {
    name: "Smart Watch",
    category: "Electronics",
    price: 89.0,
    original_price: 119.0,
    stock: 12,
    rating: 4.7,
    review_count: 312,
    badge: "Save 25%",
    sku: "YM-ELC-003",
    collection: "Studio Essentials",
    is_trending: 1,
    image: "/images/smartwatch.jpg",
    gallery: ["/images/smartwatch.jpg", "/images/hero-banner.jpg"],
    variants: { color: ["Titanium / Charcoal", "Sage Strap", "Sand Strap"], size: ["41mm", "45mm"] },
    highlights: "Brushed titanium-tone case & breathable strap|24/7 heart rate, step & sleep tracking|5-day battery life with magnetic charger|5 ATM water resistance for daily workouts",
    description: "An everyday minimalist smartwatch that blends timeless dial styling with practical fitness tracking, subtle call alerts, and effortless multi-day battery life.",
  },
  {
    name: "StudioSound Ambient Bluetooth Speaker",
    category: "Electronics",
    price: 68.0,
    original_price: 85.0,
    stock: 21,
    rating: 4.8,
    review_count: 139,
    badge: "New Arrival",
    sku: "YM-ELC-004",
    collection: "Calm Home",
    is_new: 1,
    image: "/images/catalog/electronics-hp2.jpg",
    gallery: ["/images/catalog/electronics-hp2.jpg", "/images/headphones.jpg"],
    variants: { color: ["Charcoal Fabric", "Sage Stone"], size: ["Portable"] },
    highlights: "360° warm room-filling acoustic tuning|18-hour battery with USB-C charging|IPX5 splash resistance for patios|Stereo pair two speakers wirelessly",
    description: "Fill your yoga room or living space with soothing playlists, guided meditations, and crisp acoustic vocals.",
  },
  {
    name: "CalmLight Smart Sunrise Alarm Clock",
    category: "Electronics",
    price: 54.0,
    original_price: 69.0,
    stock: 24,
    rating: 4.9,
    review_count: 162,
    badge: "Popular",
    sku: "YM-ELC-005",
    collection: "Mindful Morning",
    image: "/images/lamp.jpg",
    gallery: ["/images/lamp.jpg", "/images/catalog/home-1.jpg"],
    variants: { color: ["Warm Ivory", "Slate"], size: ["Standard"] },
    highlights: "Gradual 30-minute golden sunrise simulation|12 soothing nature & white-noise tracks|Auto-dimming minimalist clock display|Sunset fade-out sleep timer",
    description: "Wake up rested instead of startled by replacing harsh phone alarms with gentle simulated morning light.",
  },
  {
    name: "MagCharge Bamboo Desk Wireless Pad",
    category: "Electronics",
    price: 34.0,
    original_price: null,
    stock: 35,
    rating: 4.7,
    review_count: 91,
    badge: "",
    sku: "YM-ELC-006",
    collection: "Calm Home",
    image: "/images/catalog/electronics-kb2.jpg",
    gallery: ["/images/catalog/electronics-kb2.jpg", "/images/keyboard.jpg"],
    variants: { color: ["Natural Bamboo", "Walnut"], size: ["15W Fast Qi"] },
    highlights: "15W fast wireless charging for phones & earbuds|Sustainably finished matte bamboo body|Soft anti-slip cork base pad|Subtle glare-free night LED indicator",
    description: "Keep cables out of sight and maintain a serene desk or nightstand with natural bamboo fast wireless charging.",
  },
];

// Upsert or insert each product while preserving existing IDs (1..8)
const findByName = db.prepare("SELECT id FROM products WHERE name = ?");
const insertProduct = db.prepare(`
  INSERT INTO products
    (name, category, price, original_price, stock, rating, review_count, badge, highlights, description, image, sku, gallery, variants, collection, is_trending, is_new, is_bestseller)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const enrichProduct = db.prepare(`
  UPDATE products
  SET
    category = ?,
    original_price = COALESCE(original_price, ?),
    badge = CASE WHEN badge = '' THEN ? ELSE badge END,
    highlights = CASE WHEN highlights = '' THEN ? ELSE highlights END,
    sku = CASE WHEN sku = '' THEN ? ELSE sku END,
    gallery = CASE WHEN gallery = '[]' OR gallery = '' THEN ? ELSE gallery END,
    variants = CASE WHEN variants = '{}' OR variants = '' THEN ? ELSE variants END,
    collection = CASE WHEN collection = '' THEN ? ELSE collection END,
    is_trending = CASE WHEN is_trending = 0 THEN ? ELSE is_trending END,
    is_new = CASE WHEN is_new = 0 THEN ? ELSE is_new END,
    is_bestseller = CASE WHEN is_bestseller = 0 THEN ? ELSE is_bestseller END
  WHERE id = ?
`);

for (const p of catalog) {
  const existing = findByName.get(p.name);
  const galleryJson = JSON.stringify(p.gallery || [p.image]);
  const variantsJson = JSON.stringify(p.variants || {});

  if (!existing) {
    insertProduct.run(
      p.name,
      p.category,
      p.price,
      p.original_price ?? null,
      p.stock,
      p.rating,
      p.review_count,
      p.badge || "",
      p.highlights || "",
      p.description,
      p.image,
      p.sku || "",
      galleryJson,
      variantsJson,
      p.collection || "",
      p.is_trending ? 1 : 0,
      p.is_new ? 1 : 0,
      p.is_bestseller ? 1 : 0
    );
  } else {
    enrichProduct.run(
      p.category,
      p.original_price ?? null,
      p.badge || "",
      p.highlights || "",
      p.sku || "",
      galleryJson,
      variantsJson,
      p.collection || "",
      p.is_trending ? 1 : 0,
      p.is_new ? 1 : 0,
      p.is_bestseller ? 1 : 0,
      existing.id
    );
  }
}

// ---------- Seed Coupons ----------
const seedCoupons = [
  { code: "YOGA10", description: "10% off orders over $30", discount_type: "percent", discount_value: 10, min_order: 30, max_discount: 35 },
  { code: "SAVE15", description: "$15 off orders over $75", discount_type: "fixed", discount_value: 15, min_order: 75, max_discount: 15 },
  { code: "WELLNESS20", description: "20% off orders over $100 (max $40)", discount_type: "percent", discount_value: 20, min_order: 100, max_discount: 40 },
];
const upsertCoupon = db.prepare(`
  INSERT INTO coupons (code, description, discount_type, discount_value, min_order, max_discount, active)
  VALUES (?, ?, ?, ?, ?, ?, 1)
  ON CONFLICT(code) DO NOTHING
`);
for (const cp of seedCoupons) {
  upsertCoupon.run(cp.code, cp.description, cp.discount_type, cp.discount_value, cp.min_order, cp.max_discount);
}

// ---------- Seed Demo Admin & Demo Buyer (Never modifies existing user accounts) ----------
const adminEmail = "admin@yogamart.local";
if (!db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail)) {
  db.prepare(
    "INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, 'admin', '+91 90000 00001')"
  ).run("YogaMart Admin", adminEmail, hashSeedPassword("Admin@1234"));
}

const demoBuyerEmail = "maya.demo@yogamart.local";
let demoBuyer = db.prepare("SELECT id FROM users WHERE email = ?").get(demoBuyerEmail);
if (!demoBuyer) {
  const res = db.prepare(
    "INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, 'customer', '+91 98765 43210')"
  ).run("Maya Sharma (Demo)", demoBuyerEmail, hashSeedPassword("Demo@1234"));
  demoBuyer = { id: Number(res.lastInsertRowid) };
}

// ---------- Seed Clearly Labeled Demo Reviews (only if reviews table is empty) ----------
const revCount = db.prepare("SELECT COUNT(*) AS c FROM reviews").get().c;
if (revCount === 0) {
  const demoReviews = [
    ["TerraGrip Natural Cork Yoga Mat", "Ananya R.", 5, "Incredible grip for hot flow", "Used it daily for a month — the cork actually gets grippier with light moisture and feels grounding under my hands."],
    ["TerraGrip Natural Cork Yoga Mat", "Rohan K.", 5, "Worth every rupee", "Zero rubber smell, lays flat right out of the box, and the subtle alignment line keeps my poses balanced."],
    ["Wireless Headphones", "Priya M.", 5, "Great sound and super comfortable", "Wore these through a 6-hour flight and still had plenty of battery left. Clean minimal matte finish."],
    ["Wireless Headphones", "David S.", 4, "Calm everyday audio", "Audio is crisp and warm. Ear cushions are plush even when wearing glasses."],
    ["Mechanical Keyboard", "Arjun V.", 5, "Best compact desk upgrade", "Tactile switches feel smooth and quiet enough for late-night study sessions."],
    ["Smart Watch", "Kavya N.", 5, "Minimalist & reliable", "Finally a smartwatch that looks calm on my wrist and easily lasts 5 days per charge."],
    ["Zafu & Zabuton Meditation Cushion Set", "Meera D.", 5, "Deeply comfortable sits", "Transformed my morning 20-minute breathwork. No more ankle numbness."],
    ["AlignFlow High-Waist Yoga Leggings", "Sanya P.", 5, "Like a second skin", "Soft matte finish, stays completely put during vinyasa, and zero sheerness."],
    ["PureBreeze HEPA-13 Air Purifier", "Vikram T.", 5, "Whisper quiet sleep mode", "Noticeably fresher studio air and the matte ivory blends straight into the room."],
    ["Canvas Backpack", "Neha B.", 5, "My everyday carry favorite", "Holds my 15-inch laptop, bottle, and journal effortlessly while still looking tailored."],
    ["Classic Cotton Hoodie", "Karan J.", 5, "Heavyweight perfection", "Soft brushed interior and holds its shape wash after wash. Sage color looks amazing."],
    ["Running Sneakers", "Elena G.", 5, "Airy and cushioned", "Light on my feet from morning walks straight through busy afternoons."],
  ];
  const insertRev = db.prepare(`
    INSERT INTO reviews (product_id, author_name, rating, title, comment, is_demo)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  for (const [pName, author, rating, title, comment] of demoReviews) {
    const p = findByName.get(pName);
    if (p) insertRev.run(p.id, author, rating, title, comment);
  }
}

// ---------- Seed Clearly Labeled Demo Orders for Admin Charts (only if no demo orders exist) ----------
const demoOrdersCount = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE is_demo = 1").get().c;
if (demoOrdersCount === 0) {
  const sampleOrders = [
    { daysAgo: 26, status: "Delivered", payment: "Demo Card Payment", items: [["TerraGrip Natural Cork Yoga Mat", 1], ["High-Density Cork Yoga Block Set (2-Pack)", 1]] },
    { daysAgo: 21, status: "Delivered", payment: "Cash on Delivery", items: [["Wireless Headphones", 1], ["Ceramic Coffee Mug", 2]] },
    { daysAgo: 15, status: "Delivered", payment: "Demo Card Payment", items: [["PureBreeze HEPA-13 Air Purifier", 1], ["Hand-Poured Soy Cedarwood Candle", 1]] },
    { daysAgo: 10, status: "Shipped", payment: "Demo Card Payment", items: [["AlignFlow High-Waist Yoga Leggings", 1], ["CalmMove Seamless Ribbed Sports Bra", 1]] },
    { daysAgo: 5, status: "Processing", payment: "Cash on Delivery", items: [["Smart Watch", 1], ["Insulated Steel Water Bottle (750ml)", 1]] },
    { daysAgo: 2, status: "Confirmed", payment: "Demo Card Payment", items: [["Zafu & Zabuton Meditation Cushion Set", 1], ["Hand-Hammered Himalayan Singing Bowl", 1]] },
  ];

  const getProd = db.prepare("SELECT id, name, price FROM products WHERE name = ?");
  const insOrder = db.prepare(`
    INSERT INTO orders (user_id, full_name, address, city, postal_code, payment_method, subtotal, discount_amount, coupon_code, total_amount, status, tracking_number, is_demo, created_at)
    VALUES (?, 'Maya Sharma (Demo)', '14 Indiranagar 100ft Rd', 'Bengaluru', '560038', ?, ?, 0, '', ?, ?, ?, 1, datetime('now', ?))
  `);
  const insItem = db.prepare(`
    INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, variant_label)
    VALUES (?, ?, ?, ?, ?, 'Standard')
  `);
  const insHist = db.prepare(`
    INSERT INTO order_status_history (order_id, status, note, created_at)
    VALUES (?, ?, ?, datetime('now', ?))
  `);

  for (const so of sampleOrders) {
    let subtotal = 0;
    const resolved = [];
    for (const [pName, qty] of so.items) {
      const pr = getProd.get(pName);
      if (pr) {
        subtotal += pr.price * qty;
        resolved.push({ ...pr, qty });
      }
    }
    if (resolved.length === 0) continue;
    subtotal = Number(subtotal.toFixed(2));
    const dateOffset = `-${so.daysAgo} days`;
    const tempTrack = "YM-TMP";
    const oRes = insOrder.run(demoBuyer.id, so.payment, subtotal, subtotal, so.status, tempTrack, dateOffset);
    const oid = Number(oRes.lastInsertRowid);
    db.prepare("UPDATE orders SET tracking_number = ? WHERE id = ?").run(`YM-${String(oid).padStart(6, "0")}`, oid);
    for (const r of resolved) {
      insItem.run(oid, r.id, r.name, r.price, r.qty);
    }
    insHist.run(oid, "Confirmed", "Demo order placed and confirmed.", dateOffset);
    if (so.status === "Processing" || so.status === "Shipped" || so.status === "Delivered") {
      insHist.run(oid, "Processing", "Packed neatly at YogaMart fulfillment studio.", `-${Math.max(0, so.daysAgo - 1)} days`);
    }
    if (so.status === "Shipped" || so.status === "Delivered") {
      insHist.run(oid, "Shipped", "Handed over to express courier.", `-${Math.max(0, so.daysAgo - 2)} days`);
    }
    if (so.status === "Delivered") {
      insHist.run(oid, "Delivered", "Delivered safely to customer address.", `-${Math.max(0, so.daysAgo - 4)} days`);
    }
  }
}

module.exports = db;
