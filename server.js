'use strict';
/* وصايه — منيو وطلب واتساب مسجل ولوحة إدارة كبيرة.
   الإنتاج: Cloudflare Workers + D1. ويدعم Turso أو SQLite محلي على Node. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createClient: createWebClient } = require('@libsql/client/web');
const { AsyncLocalStorage } = require('node:async_hooks');

/* ثوابت المطعم — يعدلها المبرمج في الكود، ولا توجد صفحة إعدادات. */
const RESTAURANT = {
  name: 'وصايه',
  phones: ['01277778945', '01065115615'],
  phone: '01277778945',
  whatsapp: '01277778945',
  paymentNumber: '01277778945',
  hours: 'يوميًا من 11 صباحًا حتى 12 منتصف الليل',
  currency: 'ج.م',
  deliveryFee: 25,
  etaMinutes: '30–45 دقيقة',
};
const PAYMENT_METHODS = {
  cash: { label: 'كاش عند الاستلام', electronic: false },
  vodafone_cash: { label: 'فودافون كاش', electronic: true },
  instapay: { label: 'إنستاباي', electronic: true },
  wallet: { label: 'محفظة إلكترونية / تحويل على الرقم', electronic: true },
};
const PAYMENT_STATUS_AR = {
  on_delivery: 'الدفع عند الاستلام',
  awaiting_transfer: 'بانتظار تأكيد التحويل',
  confirmed: 'تم تأكيد الدفع',
  unpaid: 'لسه ما اتدفعش',
  paid: 'تم تأكيد الدفع',
};

const ROOT = typeof __dirname !== 'undefined' ? __dirname : '/';
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
try { fs.mkdirSync(DATA, { recursive: true }); } catch { /* Workers: لا قرص محلي */ }
const DB_FILE = path.join(DATA, 'restaurant.db');
const d1 = () => globalThis.__RESTAURANT_D1__ || null;
let client = null;
function libsql() {
  if (!client) {
    if (process.env.TURSO_DATABASE_URL) {
      client = createWebClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
    } else {
      const nodeRequire = eval('require');
      client = nodeRequire('@libsql/client').createClient({ url: 'file:' + DB_FILE });
    }
  }
  return client;
}
const txStore = new AsyncLocalStorage();
const executor = () => txStore.getStore() || libsql();
const normArgs = args => args.map(a => a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a);
const db = {
  prepare(sql) {
    return {
      async get(...args) {
        if (d1()) return (await d1().prepare(sql).bind(...normArgs(args)).first()) || undefined;
        const r = await executor().execute({ sql, args: normArgs(args) }); return r.rows[0];
      },
      async all(...args) {
        if (d1()) return (await d1().prepare(sql).bind(...normArgs(args)).all()).results;
        const r = await executor().execute({ sql, args: normArgs(args) }); return r.rows;
      },
      async run(...args) {
        if (d1()) return d1().prepare(sql).bind(...normArgs(args)).run();
        return executor().execute({ sql, args: normArgs(args) });
      },
    };
  },
  async exec(sql) {
    if (d1()) { await d1().exec(sql.replace(/\n/g, ' ')); return; }
    await executor().executeMultiple(sql);
  },
};
async function withTx(fn) {
  if (d1()) return fn();
  const tx = await libsql().transaction('write');
  try { const out = await txStore.run(tx, fn); await tx.commit(); return out; }
  catch (e) { try { await tx.rollback(); } catch {} throw e; }
}
let initPromise = null;
function ensureInit() {
  if (!initPromise) initPromise = initDb().catch(e => { initPromise = null; throw e; });
  return initPromise;
}

const PORT = Number(process.env.PORT || 3000);
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def; };
const bool = v => (v === true || v === 1 || v === '1' ? 1 : 0);
const cleanPhone = p => String(p || '').replace(/[^\d+]/g, '');
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''));

/* جداول لازمة فقط. الجداول القديمة في قاعدة موجودة تبقى كما هي دون حذف. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, is_system INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT,
  is_active INTEGER DEFAULT 1, email_verified INTEGER DEFAULT 0, phone_verified INTEGER DEFAULT 0,
  points INTEGER DEFAULT 0, last_login_at TEXT, created_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS user_roles(user_id TEXT, role_id TEXT, PRIMARY KEY(user_id, role_id));
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id TEXT, token_hash TEXT UNIQUE, expires_at TEXT, created_at TEXT, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, icon TEXT DEFAULT '🍽️', sort INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, category_id TEXT, name_ar TEXT, name_en TEXT, desc_ar TEXT, desc_en TEXT,
  price REAL, compare_price REAL, image TEXT DEFAULT '', ingredients_ar TEXT DEFAULT '', ingredients_en TEXT DEFAULT '',
  removable_ar TEXT DEFAULT '', prep_minutes INTEGER DEFAULT 20, is_available INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0,
  is_bestseller INTEGER DEFAULT 0, is_new INTEGER DEFAULT 0, track_stock INTEGER DEFAULT 0, stock INTEGER DEFAULT 0,
  sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS product_options(id TEXT PRIMARY KEY, product_id TEXT, kind TEXT, name_ar TEXT, name_en TEXT, price_delta REAL DEFAULT 0, is_default INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, code TEXT UNIQUE, invoice_no TEXT UNIQUE, user_id TEXT, branch_id TEXT,
  customer_name TEXT, phone TEXT, email TEXT DEFAULT '', fulfillment TEXT, address TEXT DEFAULT '', lat REAL, lng REAL,
  scheduled_at TEXT, channel TEXT DEFAULT 'whatsapp', status TEXT DEFAULT 'new', payment_method TEXT, payment_status TEXT DEFAULT 'unpaid',
  payment_proof TEXT DEFAULT '', subtotal REAL, discount REAL DEFAULT 0, coupon_code TEXT DEFAULT '', points_used INTEGER DEFAULT 0,
  points_discount REAL DEFAULT 0, delivery_fee REAL DEFAULT 0, tax REAL DEFAULT 0, payment_fee REAL DEFAULT 0, total REAL,
  notes TEXT DEFAULT '', internal_notes TEXT DEFAULT '', cancel_reason TEXT DEFAULT '', assigned_to TEXT DEFAULT '',
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS order_items(id TEXT PRIMARY KEY, order_id TEXT, product_id TEXT, name_ar TEXT, name_en TEXT,
  unit_price REAL, qty INTEGER, options TEXT DEFAULT '[]', removed TEXT DEFAULT '', notes TEXT DEFAULT '', line_total REAL);
CREATE TABLE IF NOT EXISTS order_history(id TEXT PRIMARY KEY, order_id TEXT, status TEXT, note TEXT DEFAULT '', actor_id TEXT DEFAULT '', created_at TEXT);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, kind TEXT, name TEXT UNIQUE, mime TEXT, data TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS addresses(id TEXT PRIMARY KEY, user_id TEXT, label TEXT DEFAULT 'البيت', city TEXT DEFAULT '',
  area TEXT DEFAULT '', street TEXT DEFAULT '', landmark TEXT DEFAULT '', alt_phone TEXT DEFAULT '',
  is_default INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS favorites(user_id TEXT, product_id TEXT, created_at TEXT, PRIMARY KEY(user_id, product_id));
CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses(user_id, is_default);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id, sort);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY, value TEXT);
`;
async function initDb() {
  await db.exec(SCHEMA);
  try { await db.exec("ALTER TABLE users ADD COLUMN address TEXT DEFAULT ''"); } catch { /* موجود */ }
  try { await db.exec("ALTER TABLE orders ADD COLUMN payment_reference TEXT DEFAULT ''"); } catch { /* موجود */ }
  try { await db.exec("ALTER TABLE orders ADD COLUMN address_id TEXT"); } catch { /* موجود */ }
  if (!await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get())
    await db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,1,?)')
      .run(uid(), 'super_admin', 'المشرف العام', 'Super Admin', now());
  await seedSliceMenu();
}

/* ---------------- كلمات المرور والجلسات ---------------- */
const PBKDF2_ITER = 100000;
async function pbkdf2(pw, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(saltHex, 'hex'), iterations: iter }, key, 256);
  return Buffer.from(bits).toString('hex');
}
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return 'pbkdf2$' + PBKDF2_ITER + '$' + salt + '$' + await pbkdf2(pw, salt, PBKDF2_ITER);
}
async function verifyPassword(pw, stored) {
  if (!stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const [, iter, salt, hash] = stored.split('$');
    const test = await pbkdf2(pw, salt, Number(iter));
    return test.length === hash.length && crypto.timingSafeEqual(Buffer.from(test), Buffer.from(hash));
  }
  if (!stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(pw), salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
const ADMIN_ROLES = ['super_admin', 'owner', 'admin'];
async function isAdmin(userId) {
  const rows = await db.prepare(
    'SELECT r.slug FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=?').all(userId);
  return rows.some(r => ADMIN_ROLES.includes(r.slug));
}
async function needsSetup() {
  return !(await db.prepare(
    "SELECT COUNT(*) c FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.slug='super_admin'").get()).c;
}

const rateBuckets = new Map();
function rateLimit(key, limit, windowMs) {
  const t = Date.now();
  const arr = (rateBuckets.get(key) || []).filter(x => t - x < windowMs);
  arr.push(t); rateBuckets.set(key, arr);
  if (rateBuckets.size > 5000) rateBuckets.clear();
  return arr.length <= limit;
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 8 * 1024 * 1024) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('bad_json')); }
    });
    req.on('error', reject);
  });
}
class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = m => { throw new ApiError(400, m); };
async function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const s = await db.prepare('SELECT * FROM sessions WHERE token_hash=?').get(sha(token));
  if (!s || s.expires_at < now()) return null;
  const u = await db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(s.user_id);
  if (!u || !u.is_active) return null;
  return u;
}
async function sessionUser(req) {
  const u = await currentUser(req);
  if (!u || !await isAdmin(u.id)) return null;
  return u;
}
const cookieSecure = req => process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
async function createSession(res, userId, req) {
  const raw = crypto.randomBytes(32).toString('hex');
  await db.prepare('INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,ip,ua) VALUES(?,?,?,?,?,?,?)')
    .run(uid(), userId, sha(raw), new Date(Date.now() + 30 * 86400e3).toISOString(), now(),
      req.socket.remoteAddress || '', String(req.headers['user-agent'] || '').slice(0, 200));
  const secure = cookieSecure(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `sid=${raw}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secure}`,
    `csrf=${crypto.randomBytes(24).toString('hex')}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secure}`,
  ]);
}
function ensureCsrfCookie(req, res) {
  if (!parseCookies(req).csrf)
    res.setHeader('Set-Cookie',
      `csrf=${crypto.randomBytes(24).toString('hex')}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${cookieSecure(req) ? '; Secure' : ''}`);
}
function checkCsrf(req) {
  const c = parseCookies(req);
  if (!c.csrf || req.headers['x-csrf-token'] !== c.csrf)
    throw new ApiError(403, 'حدّث الصفحة وحاول مرة تانية');
}
async function requireAdmin(req) {
  const u = await sessionUser(req);
  if (!u) throw new ApiError(401, 'سجّل دخول الإدارة أولًا');
  return u;
}
const publicAdmin = u => u ? { id: u.id, name: u.name, email: u.email, phone: u.phone } : null;
const publicCustomer = u => u ? { id: u.id, name: u.name, email: u.email || '', phone: u.phone || '', address: u.address || '' } : null;
function openNow() {
  try {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Cairo' }).format(new Date()));
    return h >= 11 && h < 24;
  } catch { return true; }
}

/* ---------------- المنيو ---------------- */
async function productRow(p, orderCounts) {
  const options = await db.prepare(
    'SELECT id,kind,name_ar,price_delta,is_default,sort FROM product_options WHERE product_id=? ORDER BY kind,sort').all(p.id);
  return {
    id: p.id, category_id: p.category_id, name: p.name_ar, name_en: p.name_en || '', desc: p.desc_ar || '',
    price: round2(p.price), image: p.image || '', is_available: !!p.is_available,
    is_featured: !!p.is_featured, is_bestseller: !!p.is_bestseller, is_new: !!p.is_new,
    sort: p.sort || 0, orders_count: orderCounts ? (orderCounts.get(p.id) || 0) : 0, options: options.map(o => ({ ...o, price_delta: round2(o.price_delta), is_default: !!o.is_default })),
  };
}
async function menuData(adminView = false) {
  const cats = await db.prepare(
    'SELECT * FROM categories' + (adminView ? '' : ' WHERE is_active=1') + ' ORDER BY sort,name_ar').all();
  const prods = await db.prepare(
    'SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id' +
    (adminView ? '' : ' WHERE p.is_available=1 AND c.is_active=1') + ' ORDER BY p.sort,p.name_ar').all();
  const countRows = await db.prepare(
    `SELECT i.product_id, SUM(i.qty) c FROM order_items i JOIN orders o ON o.id=i.order_id
     WHERE o.status<>'cancelled' GROUP BY i.product_id`).all().catch(() => []);
  const orderCounts = new Map(countRows.map(r => [r.product_id, Number(r.c) || 0]));
  return {
    categories: cats.map(c => ({ id: c.id, name: c.name_ar, icon: c.icon || '🍽️', sort: c.sort || 0, is_active: !!c.is_active })),
    products: await Promise.all(prods.map(p => productRow(p, orderCounts))),
  };
}
/* منيو Slice الحقيقي — يُزرع مرة واحدة بمفتاح إصدار، وبعده التعديل من لوحة الإدارة فقط.
   بنود الطلبات القديمة محفوظة باسمها وسعرها داخل البند، فاستبدال الأصناف لا يكسرها. */
const SLICE_EXTRAS = [
  ['موتزاريلا', 40], ['رومي', 40], ['شيدر أحمر', 45], ['كيري', 20], ['دجاج', 50],
  ['تشيكن هوت دوج', 40], ['بيبروني', 50], ['هوت دوج', 40], ['سموكد', 40],
  ['سجق شرقي', 40], ['لحم مفروم', 60], ['برجر', 60], ['مشروم', 35],
  ['أطراف موتزاريلا ستيكس', 75],
];
/* [المعرف, الاسم, English, المكونات, السعر أو [M,L,XL], الصورة, مميز] */
const SLICE_MENU = [
  ['pizza-cheese', 'بيتزا جبن وخضار', '🧀', 'pizza', [
    ['margherita', 'مارجريتا', 'Margherita', 'صوص بيتزا، موتزاريلا، ريحان', [120, 155, 200], 'https://allorapido77.fr/images/site/pizza-margherita-les-bases.webp', 1],
    ['four-cheese', 'فور تشيز', 'Four Cheese', 'صوص بيتزا، موتزاريلا، شيدر أحمر، رومي، كيري', [150, 200, 280], 'https://www.fanzypizza.co.uk/images/food/four-cheese.jpg', 0],
    ['vegetables', 'خضروات', 'Vegetables', 'صوص بيتزا، موتزاريلا، طماطم، فلفل، زيتون كالاماتا، بصل', [120, 155, 200], 'https://www.simplyquinoa.com/wp-content/uploads/2021/04/best-gluten-free-pizza-crust-3.webp', 0],
    ['mushroom', 'مشروم', 'Mushroom', 'صوص بيتزا، موتزاريلا، مشروم، فلفل، زيتون', [125, 165, 220], 'https://www.wellplated.com/wp-content/uploads/2024/05/Easy-Mushroom-Pizza-Recipe.jpg', 0],
  ]],
  ['pizza-chicken', 'بيتزا دجاج', '🍗', 'pizza', [
    ['chicken-ranch', 'تشيكن رانش', 'Chicken Ranch', 'صوص بيتزا، موتزاريلا، دجاج، فلفل، رانش', [165, 240, 340], 'https://bakingamoment.com/wp-content/uploads/2024/04/IMG_3068-bacon-chicken-ranch-pizza-720x1080.jpg', 1],
    ['chicken-smoky-ranch', 'تشيكن سموكي رانش', 'Chicken Smoky Ranch', 'صوص بيتزا، موتزاريلا، دجاج، فلفل، رانش مدخن', [165, 240, 340], 'https://cookcraftandcreate.com/wp-content/smush-webp/2025/06/ranch-chicken-cheese-pizza-683x1024.jpg.webp', 0],
    ['chicken-bbq', 'تشيكن باربكيو', 'Chicken BBQ', 'صوص بيتزا، موتزاريلا، دجاج، فلفل، زيتون، باربكيو', [165, 240, 340], 'https://bakingamoment.com/wp-content/uploads/2024/06/IMG_3443-barbecue-chicken-pizza-720x720.jpg', 0],
    ['chicken-mayo', 'تشيكن مايو', 'Chicken Mayo', 'صوص بيتزا، موتزاريلا، دجاج، فلفل، مايو حار', [165, 240, 340], 'https://epicchickenrecipes.com/wp-content/uploads/2025/06/ranch_chicken_bacon_pizza_34en8.jpg', 0],
    ['chicken-supreme', 'تشيكن سوبريم', 'Chicken Supreme', 'صوص بيتزا، موتزاريلا، دجاج، هوت دوج دجاج، رومي مدخن، فلفل، زيتون، مايو حار وماسترد', [180, 290, 380], 'https://cookswithjoy.com/wp-content/uploads/2026/11/Chicken-Bacon-Ranch-Pizza-Recipe3.webp', 0],
    ['chicken-hotdog', 'تشيكن هوت دوج', 'Chicken Hot Dog', 'صوص بيتزا، موتزاريلا، هوت دوج دجاج، فلفل، زيتون', [130, 180, 240], 'https://www.thedailymeal.com/img/gallery/not-pepperoni-not-ham-add-hot-dogs-to-pizza-for-10x-the-flavor/what-people-on-social-media-say-about-hot-dogs-on-a-pizza-1790279885.jpg', 0],
  ]],
  ['pizza-meat', 'بيتزا لحم', '🥩', 'pizza', [
    ['pepperoni', 'بيبروني', 'Pepperoni', 'صوص بيتزا، موتزاريلا، بيبروني', [150, 200, 300], 'https://a0.pickpik.com/images/296/780/top-view-of-freshly-baked-pepperoni-pizza-with-basil-thumbnail.jpg', 1],
    ['double-pepperoni', 'دابل بيبروني', 'Double Pepperoni', 'صوص بيتزا، إكسترا موتزاريلا، طبقتين بيبروني', [200, 250, 380], 'https://aisleprompt.com/img/r/78710', 0],
    ['smoked', 'سموكد', 'Smoked', 'صوص بيتزا، موتزاريلا، بيف ورومي مدخن، فلفل، زيتون', [150, 200, 280], 'https://downtownhouseofpizza.com/wp-content/uploads/2023/10/dhop_meat_lovers-0038.webp', 0],
    ['hotdog', 'هوت دوج', 'Hot Dog', 'صوص بيتزا، موتزاريلا، هوت دوج، فلفل، زيتون', [130, 180, 240], 'https://www.oetker-professional.de/fileadmin/_processed_/3/a/csm_846657_pizza_hot_dog_1-25-018000_1-39-275046_1-25-017000_rez_e014a448ce.jpg', 0],
    ['little-italy', 'ليتل إيطالي', 'Little Italy', 'صوص بيتزا، موتزاريلا، سجق شرقي، بيبروني، فلفل', [165, 240, 340], 'https://tastywithlara.com/wp-content/uploads/2025/08/easy-sausage-pizza-recipe-weeknight-dinner-3.webp', 0],
    ['oriental-sausage', 'سجق شرقي', 'Oriental Sausage', 'صوص بيتزا، موتزاريلا، سجق شرقي، فلفل، زيتون', [155, 225, 310], 'https://tastywithlara.com/wp-content/uploads/2025/08/easy-sausage-pizza-recipe-weeknight-dinner-1.webp', 0],
    ['bastrami', 'بسطرمة', 'Pastrami', 'صوص بيتزا، موتزاريلا، بسطرمة، فلفل، زيتون', [155, 225, 310], 'https://pepperypizzapoutine.com/wp-content/uploads/2025/12/pizza-meat-lovers-600x600.png', 0],
    ['supreme', 'سوبريم', 'Supreme', 'صوص بيتزا، موتزاريلا، لحم مفروم، بيبروني، هوت دوج', [190, 295, 390], 'https://pizza0.com/wp-content/uploads/2026/08/meat-lovers.png', 1],
    ['texas-burger', 'تكساس برجر', 'Texas Burger', 'صوص بيتزا، موتزاريلا، برجر، فلفل، صوص تكساس مدخن', [190, 295, 390], 'https://gordon.pospeed.com/web/image/product.product/13779/image_1024/Meat%20lovers%20pizza?unique=bbf0354', 0],
  ]],
  ['pizza-seafood', 'بيتزا سي فود', '🐟', 'pizza', [
    ['tuna', 'تونة', 'Tuna', 'صوص بيتزا، موتزاريلا، قطع تونة، فلفل، زيتون. ملحوظة: اللارج والإكس لارج ممكن نص ونص ما عدا السي فود', [180, 265, 370], 'https://toptastepizza.co.uk/wp-content/uploads/2024/07/Tuna-pizza.webp', 0],
  ]],
  ['slice', 'سلايس', '🍕', 'slice', [
    ['slice-vegetables', 'سلايس خضروات', 'Vegetables Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، طماطم، فلفل، زيتون كالاماتا، بصل', 50, 'https://marketstatics.com/wp-content/uploads/2026/05/131-make-featured-image-clean-simple-on-Summer-Veggie-jpeg.jpg', 0],
    ['slice-margherita', 'سلايس مارجريتا', 'Margherita Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، ريحان', 50, 'https://images.menufans.com/foods/019b4bde846b75418e5810deef50d702/featured/large/pizza-margherita-featured.jpg', 0],
    ['slice-pepperoni', 'سلايس بيبروني', 'Pepperoni Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، بيبروني', 60, 'https://cultivatedcomfort.com/wp-content/uploads/2026/10/featured-148605-768x432.jpg', 0],
    ['slice-smoked', 'سلايس سموكد', 'Smoked Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، بيف ورومي مدخن، فلفل، زيتون', 60, 'https://images.squarespace-cdn.com/content/v1/6745e2de4b100e5b9b9bb8dd/56f8296f-91d0-4fa3-a3db-22e844b8c58c/karolina-grabowska-oW-AyK_q43c-unsplash.jpg', 0],
    ['slice-hotdog', 'سلايس هوت دوج', 'Hot Dog Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، هوت دوج، فلفل، زيتون', 60, 'https://images.deliveryhero.io/image/talabat/MenuItems/1a03ff0f658d46b48f3996a0a5327d4c637775478905205397.jpg', 0],
    ['slice-chicken-hotdog', 'سلايس تشيكن هوت دوج', 'Chicken Hot Dog Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، هوت دوج دجاج، فلفل، زيتون', 60, 'https://geekspin.co/wp-content/uploads/2024/08/ivan-torres-MQUqbmszGGM-unsplash-e1723044842573.jpg', 0],
    ['slice-bastrami', 'سلايس بسطرمة', 'Pastrami Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، بسطرمة، فلفل، زيتون', 60, 'https://toughmudder.ph/wp-content/uploads/2020/05/louis-hansel-shotsoflouis-RERm30c8jbY-unsplash-scaled.jpg', 0],
    ['slice-chicken-ranch', 'سلايس تشيكن رانش', 'Chicken Ranch Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، دجاج، فلفل، رانش', 65, 'https://www.theoutdoors.nl/wp-content/uploads/2021/09/hello-i-m-nik-J_-p8jmKf-A-unsplash-scaled.jpg', 0],
    ['slice-chicken-smoky-ranch', 'سلايس تشيكن سموكي رانش', 'Chicken Smoky Ranch Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، دجاج، فلفل، رانش مدخن', 65, 'https://i0.wp.com/therepurposinglife.com/wp-content/uploads/2021/04/blake-wisz-0.jpg?fit=1200%2C675&ssl=1', 0],
    ['slice-chicken-bbq', 'سلايس تشيكن باربكيو', 'Chicken BBQ Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، دجاج، فلفل، زيتون، باربكيو', 65, 'https://louiserecipes.com/wp-content/uploads/2026/06/bbq-chicken-pizza-768x960.webp', 0],
    ['slice-chicken-mayo', 'سلايس تشيكن مايو', 'Chicken Mayo Slice', 'سلايس كبيرة من بيتزا 50 سم: صوص بيتزا، موتزاريلا، دجاج، فلفل، مايو حار', 65, 'https://etownian.com/wp-content/uploads/2025/04/Recipe-Review-Photo-Courtesy-of-Aurelien-Lemasson-Theobald-on-Unsplash-scaled.jpg', 0],
  ]],
  ['calzone', 'كالزوني', '🥟', 'calzone', [
    ['calzone-hotdog', 'كالزوني هوت دوج', 'Hot Dog Calzone', 'صوص بيتزا، موتزاريلا، هوت دوج، فلفل، زيتون', 95, 'https://www.tastequick.com/wp-content/uploads/2026/12/easy-air-fryer-calzones-zoom-2-QUNRi.webp', 0],
    ['calzone-chicken-hotdog', 'كالزوني تشيكن هوت دوج', 'Chicken Hot Dog Calzone', 'صوص بيتزا، موتزاريلا، هوت دوج دجاج، فلفل، زيتون', 95, 'https://eatkaro.com/images/cat_calzones_1791252571834.jpg', 0],
    ['calzone-four-cheese', 'كالزوني فور تشيز', 'Four Cheese Calzone', 'صوص بيتزا، موتزاريلا، شيدر أحمر، رومي، كيري', 100, 'https://cookingwithblog.com/wp-content/uploads/2025/10/Italian-Calzone.png', 0],
    ['calzone-sausage', 'كالزوني سجق شرقي', 'Oriental Sausage Calzone', 'صوص بيتزا، موتزاريلا، سجق شرقي، فلفل، زيتون', 110, 'https://www.happyfoodstube.com/wp-content/uploads/2016/03/homemade-calzone-pizza.jpg', 0],
    ['calzone-pepperoni', 'كالزوني بيبروني', 'Pepperoni Calzone', 'صوص بيتزا، موتزاريلا، بيبروني', 115, 'https://townsquare.media/site/657/files/2022/11/attachment-freddy-g-6eAfaHjqThk-unsplash.jpg?w=980&q=75', 0],
    ['calzone-chicken', 'كالزوني تشيكن', 'Chicken Calzone', 'موتزاريلا، دجاج، فلفل، وصوص من اختيارك', 130, 'https://images.squarespace-cdn.com/content/v1/63d5a993508f3046c416bd60/1675304814192-O3G3C9CM74OWYEDNZK2G/roberto-valdivia-rcUw6b4iYe0-unsplash.jpg?format=2500w', 0],
    ['calzone-minced-meat', 'كالزوني لحم مفروم', 'Minced Meat Calzone', 'صوص بيتزا، موتزاريلا، لحم مفروم، فلفل، زيتون', 140, 'https://www.bellaserapizza.com/wp-content/uploads/sites/2408/2026/06/bahareh-moradian-6jOG00umfag-unsplash-1024x683.jpg', 0],
  ]],
  ['desserts', 'حلويات', '🍫', 'dessert', [
    ['chocolate-pizza', 'شوكليت بيتزا', 'Chocolate Pizza', 'بيتزا حلوة بصوص الشوكولاتة', [130, 180, 240], 'https://www.dishbydish.net/wp-content/uploads/Chocolate-Dessert-Pizza-Gluten-Free-Vegan_Final1-scaled.jpg', 0],
    ['chocolate-calzone', 'شوكليت كالزوني', 'Chocolate Calzone', 'كالزوني حلو بصوص الشوكولاتة', 75, 'https://www.recipesbyeloise.com/wp-content/uploads/2026/06/fxfj4g9uvghl7n32cyao.webp', 0],
    ['chocolate-slice', 'شوكليت سلايس', 'Chocolate Slice', 'سلايس حلوة بصوص الشوكولاتة', 50, 'https://www.bauck.de/shop/media/webcrossing/recipes/recipe/cache/74417aba71764e0398011a536400b1c6/Schokoladen_Pizza_mit_Beeren_PizzateigGF_4_.jpg', 0],
  ]],
  ['extras-fries', 'إضافات وبطاطس', '🍟', 'side', [
    ['fries', 'بطاطس', 'Fries', 'بطاطس مقلية ذهبية', 35, 'https://images.deliveryhero.io/image/global-menu-service/HS_SA/vendor/167163/product/88815323/cda94ab2-44ae-4e16-b4cc-e702f017edea.jpg?width=1440&quality=75&webp=true', 0],
  ]],
];
async function seedSliceMenu() {
  const marker = await db.prepare("SELECT value FROM app_meta WHERE key='menu_seed_slice_v1'").get();
  if (marker) return;
  await withTx(async () => {
    await db.prepare('DELETE FROM product_options').run();
    await db.prepare('DELETE FROM products').run();
    await db.prepare('DELETE FROM categories').run();
    for (let ci = 0; ci < SLICE_MENU.length; ci++) {
      const [slug, catName, icon, kind, items] = SLICE_MENU[ci];
      const catId = 'slice-cat-' + slug;
      await db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)')
        .run(catId, 'slice-' + slug, catName, '', icon, ci, now());
      for (let ii = 0; ii < items.length; ii++) {
        const [id, name, nameEn, desc, price, image, featured] = items[ii];
        const pid = 'slice-' + id;
        const base = Array.isArray(price) ? price[0] : price;
        await db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,image,is_available,is_featured,sort,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,1,?,?,?,?)`)
          .run(pid, catId, name, nameEn, desc, '', base, image, featured, ii, now(), now());
        let sort = 0;
        if (Array.isArray(price)) {
          const sizes = [['وسط M', 0], ['لارج L', price[1] - price[0]], ['إكس لارج XL', price[2] - price[0]]];
          for (let si = 0; si < sizes.length; si++)
            await db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,?,?)')
              .run(pid + '-s' + si, pid, 'size', sizes[si][0], '', sizes[si][1], si === 0 ? 1 : 0, sort++);
        }
        if (kind === 'pizza' || kind === 'slice' || kind === 'calzone')
          for (let xi = 0; xi < SLICE_EXTRAS.length; xi++)
            await db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,0,?)')
              .run(pid + '-x' + xi, pid, 'extra', SLICE_EXTRAS[xi][0], '', SLICE_EXTRAS[xi][1], sort++);
      }
    }
    await db.prepare("INSERT INTO app_meta(key,value) VALUES('menu_seed_slice_v1',?)").run(now());
  });
}

/* ---------------- الطلبات ---------------- */
const ORDER_STATUSES = ['new', 'confirmed', 'preparing', 'delivered', 'cancelled'];
const STATUS_AR = {
  new: 'جديد', reviewing: 'جديد', confirmed: 'مؤكد', preparing: 'بيتحضر', ready: 'بيتحضر',
  out_for_delivery: 'بيتحضر', delivered: 'تم', cancelled: 'ملغي',
};
function safeJson(v, fallback) { try { return JSON.parse(v || ''); } catch { return fallback; } }
async function orderRow(o) {
  const items = (await db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id))
    .map(i => ({ ...i, options: safeJson(i.options, []) }));
  return {
    id: o.id, code: o.code, customer_name: o.customer_name, phone: o.phone, address: o.address || '',
    notes: o.notes || '', status: o.status, status_ar: STATUS_AR[o.status] || o.status,
    payment_method: o.payment_method || 'cash',
    payment_method_ar: (PAYMENT_METHODS[o.payment_method] || {}).label || o.payment_method || 'كاش عند الاستلام',
    payment_status: o.payment_status || 'unpaid',
    payment_status_ar: PAYMENT_STATUS_AR[o.payment_status] || o.payment_status || '',
    payment_reference: o.payment_reference || '', eta: RESTAURANT.etaMinutes,
    subtotal: round2(o.subtotal), delivery_fee: round2(o.delivery_fee), total: round2(o.total),
    created_at: o.created_at, updated_at: o.updated_at, items,
  };
}
async function priceItems(items) {
  if (!Array.isArray(items) || !items.length) bad('اختر صنفًا واحدًا على الأقل');
  if (items.length > 60) bad('الطلب كبير جدًا');
  const lines = []; let subtotal = 0;
  for (const it of items) {
    const p = await db.prepare(
      'SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.is_available=1 AND c.is_active=1')
      .get(String(it.product_id || ''));
    if (!p) bad('في صنف لم يعد متاحًا، حدّث المنيو');
    const qty = Math.floor(num(it.qty, 0));
    if (qty < 1 || qty > 99) bad('كمية غير صحيحة لصنف «' + p.name_ar + '»');
    let unit = round2(p.price);
    const chosen = [];
    const optionIds = Array.isArray(it.option_ids) ? [...new Set(it.option_ids.map(String))] : [];
    let sizeCount = 0;
    for (const oid of optionIds) {
      const o = await db.prepare('SELECT * FROM product_options WHERE id=? AND product_id=?').get(oid, p.id);
      if (!o) bad('اختيار غير صحيح لصنف «' + p.name_ar + '»');
      if (o.kind === 'size') sizeCount++;
      unit = round2(unit + num(o.price_delta));
      chosen.push({ id: o.id, kind: o.kind, name_ar: o.name_ar, price_delta: round2(o.price_delta) });
    }
    if (sizeCount > 1) bad('اختر حجمًا واحدًا لصنف «' + p.name_ar + '»');
    const hasSizes = await db.prepare("SELECT COUNT(*) c FROM product_options WHERE product_id=? AND kind='size'").get(p.id);
    if (hasSizes.c && sizeCount !== 1) bad('اختر حجم «' + p.name_ar + '» أولًا');
    if (unit < 0) bad('سعر غير صحيح لصنف «' + p.name_ar + '»');
    const lineTotal = round2(unit * qty);
    subtotal = round2(subtotal + lineTotal);
    lines.push({
      product_id: p.id, name_ar: p.name_ar, unit_price: unit, qty,
      options: chosen, notes: str(it.notes, 300), line_total: lineTotal,
    });
  }
  return { lines, subtotal };
}
function whatsappNumber() {
  let n = cleanPhone(RESTAURANT.whatsapp).replace(/^\+/, '');
  if (n.startsWith('0')) n = '20' + n.slice(1);
  return n;
}
function whatsappMessage(o, lines) {
  const cur = RESTAURANT.currency;
  const L = [
    'طلب جديد من موقع ' + RESTAURANT.name,
    'رقم الطلب: ' + o.code,
    'الاسم: ' + o.customer_name,
    'الهاتف: ' + o.phone,
    'العنوان: ' + o.address,
    '——— الأصناف ———',
  ];
  for (const i of lines) {
    const opts = i.options.map(x => x.name_ar).join('، ');
    L.push('• ' + i.name_ar + ' × ' + i.qty + (opts ? ' (' + opts + ')' : '') + ' = ' + i.line_total + ' ' + cur);
    if (i.notes) L.push('  ملاحظة: ' + i.notes);
  }
  L.push('إجمالي الأصناف: ' + o.subtotal + ' ' + cur);
  L.push('التوصيل: ' + o.delivery_fee + ' ' + cur);
  L.push('الإجمالي: ' + o.total + ' ' + cur);
  const pay = PAYMENT_METHODS[o.payment_method] || PAYMENT_METHODS.cash;
  L.push('طريقة الدفع: ' + pay.label);
  if (pay.electronic) {
    L.push('حوّلت / هحوّل على رقم: ' + RESTAURANT.paymentNumber);
    if (o.payment_reference) L.push('رقم المحفظة / مرجع التحويل: ' + o.payment_reference);
    L.push('هبعت صورة التحويل هنا للتأكيد.');
  }
  if (o.notes) L.push('ملاحظات: ' + o.notes);
  L.push('برجاء تأكيد استلام الطلب، شكرًا لكم.');
  return L.join('\n');
}

/* ---------------- عناوين العميل والمفضلة ---------------- */
function addressText(a) {
  if (!a) return '';
  return [a.city, a.area, a.street, a.landmark ? 'علامة: ' + a.landmark : '']
    .map(x => str(x, 300)).filter(Boolean).join('، ');
}
function addressRow(a) {
  return {
    id: a.id, label: a.label || 'البيت', city: a.city || '', area: a.area || '',
    street: a.street || '', landmark: a.landmark || '', alt_phone: a.alt_phone || '',
    is_default: !!a.is_default, text: addressText(a),
  };
}
function addressInput(body) {
  const a = {
    label: str(body.label, 60) || 'البيت',
    city: str(body.city, 100), area: str(body.area, 140),
    street: str(body.street ?? body.address, 400),
    landmark: str(body.landmark, 200), alt_phone: cleanPhone(body.alt_phone),
  };
  if (!a.street && !a.area) bad('اكتب المنطقة والشارع على الأقل');
  if (a.alt_phone && a.alt_phone.replace(/\D/g, '').length < 10) bad('اكتب هاتفًا بديلًا صحيحًا أو سيبه فاضي');
  return a;
}
async function userAddresses(user) {
  let rows = await db.prepare(
    'SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC, created_at').all(user.id);
  if (!rows.length && str(user.address, 500)) {
    const id = uid();
    await db.prepare(`INSERT INTO addresses(id,user_id,label,street,is_default,created_at,updated_at)
      VALUES(?,?,?,?,1,?,?)`).run(id, user.id, 'البيت', str(user.address, 500), now(), now());
    rows = await db.prepare('SELECT * FROM addresses WHERE user_id=?').all(user.id);
  }
  return rows.map(addressRow);
}
async function saveAddress(user, body, makeDefault) {
  const a = addressInput(body);
  const existing = await db.prepare('SELECT COUNT(*) c FROM addresses WHERE user_id=?').get(user.id);
  const isDefault = makeDefault || !existing.c ? 1 : 0;
  if (isDefault) await db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(user.id);
  const id = uid();
  await db.prepare(`INSERT INTO addresses(id,user_id,label,city,area,street,landmark,alt_phone,is_default,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, user.id, a.label, a.city, a.area, a.street, a.landmark, a.alt_phone, isDefault, now(), now());
  if (isDefault) await db.prepare('UPDATE users SET address=? WHERE id=?').run(addressText(a), user.id).catch(() => {});
  return addressRow(await db.prepare('SELECT * FROM addresses WHERE id=?').get(id));
}
async function favoriteIds(userId) {
  if (!userId) return [];
  const rows = await db.prepare('SELECT product_id FROM favorites WHERE user_id=?').all(userId);
  return rows.map(r => r.product_id);
}
async function requireCustomer(req) {
  const u = await currentUser(req);
  if (!u) throw new ApiError(401, 'سجّل دخول أولًا');
  return u;
}

/* ---------------- المسارات ---------------- */
const routes = [];
function R(method, pattern, handler) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:[^/]+/g, m => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, rx, keys, handler });
}

R('GET', '/api/bootstrap', async (req, res, { send }) => {
  ensureCsrfCookie(req, res);
  const me = await currentUser(req);
  send({
    needs_setup: await needsSetup(),
    restaurant: { ...RESTAURANT, open_now: openNow() },
    payment_methods: Object.entries(PAYMENT_METHODS).map(([id, m]) => ({ id, ...m })),
    admin: publicAdmin(await sessionUser(req)),
    customer: publicCustomer(me),
    favorites: await favoriteIds(me && me.id),
    ...(await menuData(false)),
  });
});
R('GET', '/api/menu', async (req, res, { send }) => send(await menuData(false)));
R('GET', '/api/categories', async (req, res, { send }) => send({ categories: (await menuData(false)).categories }));
R('GET', '/api/products', async (req, res, { query, send }) => {
  let products = (await menuData(false)).products;
  if (query.category) products = products.filter(p => p.category_id === query.category);
  if (query.q) {
    const t = str(query.q, 100).toLowerCase();
    products = products.filter(p => (p.name + ' ' + p.name_en + ' ' + p.desc).toLowerCase().includes(t));
  }
  if (query.flag === 'bestseller') products = products.filter(p => p.is_bestseller || p.orders_count > 0);
  if (query.flag === 'new') products = products.filter(p => p.is_new);
  if (query.flag === 'featured') products = products.filter(p => p.is_featured);
  if (query.sort === 'price_asc') products.sort((a, b) => a.price - b.price);
  else if (query.sort === 'price_desc') products.sort((a, b) => b.price - a.price);
  else if (query.sort === 'popular') products.sort((a, b) => b.orders_count - a.orders_count || a.sort - b.sort);
  else if (query.sort === 'new') products.sort((a, b) => (b.is_new - a.is_new) || a.sort - b.sort);
  send({ products });
});
R('GET', '/api/search/suggest', async (req, res, { query, send }) => {
  const t = str(query.q, 100).toLowerCase();
  if (!t) return send({ products: [] });
  const menu = await menuData(false);
  const catName = id => (menu.categories.find(c => c.id === id) || {}).name || '';
  const scored = menu.products
    .map(p => {
      const hay = (p.name + ' ' + p.name_en + ' ' + p.desc + ' ' + catName(p.category_id)).toLowerCase();
      const score = p.name.toLowerCase().startsWith(t) ? 3 : hay.includes(t) ? 1 : 0;
      return { p, score };
    })
    .filter(x => x.score)
    .sort((a, b) => b.score - a.score || b.p.orders_count - a.p.orders_count)
    .slice(0, 8)
    .map(({ p }) => ({ id: p.id, name: p.name, price: p.price, image: p.image, category: catName(p.category_id) }));
  send({ products: scored });
});
R('POST', '/api/cart/suggestions', async (req, res, { body, send }) => {
  const inCart = new Set((Array.isArray(body.product_ids) ? body.product_ids : []).map(String));
  const menu = await menuData(false);
  const catName = id => (menu.categories.find(c => c.id === id) || {}).name || '';
  const rank = p => {
    const c = catName(p.category_id);
    let score = p.orders_count * 2 + (p.is_featured ? 6 : 0) + (p.is_bestseller ? 6 : 0);
    if (/بطاطس|إضافات/.test(c)) score += 30;
    if (/حلويات/.test(c)) score += 22;
    if (/سلايس/.test(c)) score += 12;
    return score;
  };
  const products = menu.products.filter(p => !inCart.has(p.id))
    .sort((a, b) => rank(b) - rank(a)).slice(0, 4);
  send({ products });
});
R('POST', '/api/setup', async (req, res, { body, send }) => {
  if (!await needsSetup()) throw new ApiError(409, 'تم إعداد الموقع من قبل');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || String(body.password || '').length < 8)
    bad('أدخل الاسم وبريدًا صحيحًا وكلمة مرور 8 أحرف على الأقل');
  if (await db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) bad('هذا البريد مسجل من قبل');
  const id = uid();
  await db.prepare('INSERT INTO users(id,name,email,phone,password_hash,email_verified,created_at) VALUES(?,?,?,?,?,1,?)')
    .run(id, name, email, phone || null, await hashPassword(body.password), now());
  const role = await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
  await db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
  await createSession(res, id, req);
  send({ ok: true, admin: publicAdmin(await db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});
R('POST', '/api/auth/login', async (req, res, { body, send }) => {
  if (!rateLimit('login:' + req.socket.remoteAddress, 10, 15 * 60e3))
    throw new ApiError(429, 'محاولات كتير، استنى شوية وحاول تاني');
  const ident = str(body.identifier || body.email || body.phone, 160).toLowerCase();
  const u = await db.prepare('SELECT * FROM users WHERE (LOWER(email)=? OR phone=?) AND deleted_at IS NULL')
    .get(ident, cleanPhone(ident));
  if (!u || !u.is_active || !await isAdmin(u.id) || !await verifyPassword(body.password || '', u.password_hash))
    throw new ApiError(401, 'بيانات الدخول غير صحيحة');
  await db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(now(), u.id);
  await createSession(res, u.id, req);
  send({ ok: true, admin: publicAdmin(u) });
});
R('POST', '/api/auth/logout', async (req, res, { send }) => {
  const token = parseCookies(req).sid;
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  send({ ok: true });
});
R('GET', '/api/auth/me', async (req, res, { send }) => send({ admin: publicAdmin(await sessionUser(req)) }));

/* حساب العميل: تسجيل ودخول وطلباتي والعنوان المحفوظ فقط. */
R('POST', '/api/account/register', async (req, res, { body, send }) => {
  if (!rateLimit('register:' + req.socket.remoteAddress, 10, 3600e3))
    throw new ApiError(429, 'محاولات كتير، استنى شوية وحاول تاني');
  const name = str(body.name, 120);
  const ident = str(body.identifier || body.email || body.phone, 160);
  const email = validEmail(ident) ? ident.toLowerCase() : '';
  const phone = email ? cleanPhone(body.phone) : cleanPhone(ident);
  if (!name) bad('اكتب اسمك');
  if (!email && phone.replace(/\D/g, '').length < 10) bad('اكتب رقم هاتف أو بريدًا صحيحًا');
  if (String(body.password || '').length < 6) bad('كلمة المرور 6 أحرف على الأقل');
  if (email && await db.prepare('SELECT 1 FROM users WHERE LOWER(email)=?').get(email)) bad('هذا البريد مسجل من قبل، سجّل دخول');
  if (phone && await db.prepare('SELECT 1 FROM users WHERE phone=?').get(phone)) bad('رقم الهاتف مسجل من قبل، سجّل دخول');
  const id = uid();
  await db.prepare('INSERT INTO users(id,name,email,phone,address,password_hash,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(id, name, email || null, phone || null, str(body.address, 500), await hashPassword(body.password), now());
  if (str(body.address, 500)) {
    const u = await db.prepare('SELECT * FROM users WHERE id=?').get(id);
    await saveAddress(u, { label: 'البيت', street: str(body.address, 500) }, true).catch(() => {});
  }
  await createSession(res, id, req);
  send({ ok: true, customer: publicCustomer(await db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});
R('POST', '/api/account/login', async (req, res, { body, send }) => {
  if (!rateLimit('customer-login:' + req.socket.remoteAddress, 15, 15 * 60e3))
    throw new ApiError(429, 'محاولات كتير، استنى شوية وحاول تاني');
  const ident = str(body.identifier || body.email || body.phone, 160).toLowerCase();
  const u = await db.prepare('SELECT * FROM users WHERE (LOWER(email)=? OR phone=?) AND deleted_at IS NULL')
    .get(ident, cleanPhone(ident));
  if (!u || !u.is_active || !await verifyPassword(body.password || '', u.password_hash))
    throw new ApiError(401, 'بيانات الدخول غير صحيحة');
  await db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(now(), u.id);
  await createSession(res, u.id, req);
  send({ ok: true, customer: publicCustomer(u), admin: await isAdmin(u.id) ? publicAdmin(u) : null });
});
R('POST', '/api/account/logout', async (req, res, { send }) => {
  const token = parseCookies(req).sid;
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  send({ ok: true });
});
R('GET', '/api/account/me', async (req, res, { send }) => {
  const u = await currentUser(req);
  send({ customer: publicCustomer(u), admin: u && await isAdmin(u.id) ? publicAdmin(u) : null });
});
R('PATCH', '/api/account/address', async (req, res, { body, send }) => {
  const u = await currentUser(req);
  if (!u) throw new ApiError(401, 'سجّل دخول أولًا');
  const name = str(body.name ?? u.name, 120) || u.name;
  const phone = body.phone === undefined ? u.phone : cleanPhone(body.phone);
  if (phone && phone.replace(/\D/g, '').length < 10) bad('اكتب رقم هاتف صحيح');
  if (phone && phone !== u.phone && await db.prepare('SELECT 1 FROM users WHERE phone=? AND id<>?').get(phone, u.id))
    bad('رقم الهاتف مستخدم في حساب تاني');
  const address = str(body.address ?? u.address, 500);
  await db.prepare('UPDATE users SET name=?,phone=?,address=? WHERE id=?')
    .run(name, phone || null, address, u.id);
  const existing = await userAddresses(u);
  const def = existing.find(x => x.is_default) || existing[0];
  if (def && address) await db.prepare('UPDATE addresses SET street=?,updated_at=? WHERE id=?')
    .run(address, now(), def.id);
  else if (address) await saveAddress(u, { label: 'البيت', street: address }, true);
  send({ ok: true, customer: publicCustomer(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('GET', '/api/account/orders', async (req, res, { send }) => {
  const u = await currentUser(req);
  if (!u) throw new ApiError(401, 'سجّل دخول أولًا');
  const rows = await db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id);
  send({ orders: await Promise.all(rows.map(orderRow)) });
});

R('PATCH', '/api/account/profile', async (req, res, { body, send }) => {
  const u = await requireCustomer(req);
  const name = str(body.name ?? u.name, 120) || u.name;
  const phone = body.phone === undefined ? u.phone : cleanPhone(body.phone);
  const email = body.email === undefined ? u.email : str(body.email, 160).toLowerCase();
  if (phone && phone.replace(/\D/g, '').length < 10) bad('اكتب رقم هاتف صحيح');
  if (email && !validEmail(email)) bad('اكتب بريدًا صحيحًا');
  if (phone && phone !== u.phone && await db.prepare('SELECT 1 FROM users WHERE phone=? AND id<>?').get(phone, u.id))
    bad('رقم الهاتف مستخدم في حساب تاني');
  if (email && email !== (u.email || '') &&
      await db.prepare('SELECT 1 FROM users WHERE LOWER(email)=? AND id<>?').get(email, u.id))
    bad('البريد مستخدم في حساب تاني');
  await db.prepare('UPDATE users SET name=?,phone=?,email=? WHERE id=?')
    .run(name, phone || null, email || null, u.id);
  send({ ok: true, customer: publicCustomer(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('GET', '/api/account/addresses', async (req, res, { send }) => {
  const u = await requireCustomer(req);
  send({ addresses: await userAddresses(u) });
});
R('POST', '/api/account/addresses', async (req, res, { body, send }) => {
  const u = await requireCustomer(req);
  if (!rateLimit('address:' + u.id, 60, 3600e3)) throw new ApiError(429, 'محاولات كتير، استنى شوية');
  const count = (await db.prepare('SELECT COUNT(*) c FROM addresses WHERE user_id=?').get(u.id)).c;
  if (count >= 12) bad('عندك عناوين كتير، احذف عنوان قديم الأول');
  const address = await saveAddress(u, body, !!body.is_default);
  send({ ok: true, address, addresses: await userAddresses(u) });
});
R('PATCH', '/api/account/addresses/:id', async (req, res, { params, body, send }) => {
  const u = await requireCustomer(req);
  const old = await db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').get(params.id, u.id);
  if (!old) throw new ApiError(404, 'العنوان غير موجود');
  const a = addressInput({ ...old, ...body, street: body.street ?? body.address ?? old.street });
  const isDefault = body.is_default === undefined ? old.is_default : (body.is_default ? 1 : 0);
  if (isDefault) await db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(u.id);
  await db.prepare(`UPDATE addresses SET label=?,city=?,area=?,street=?,landmark=?,alt_phone=?,is_default=?,updated_at=?
    WHERE id=? AND user_id=?`)
    .run(a.label, a.city, a.area, a.street, a.landmark, a.alt_phone, isDefault, now(), old.id, u.id);
  if (isDefault) await db.prepare('UPDATE users SET address=? WHERE id=?').run(addressText(a), u.id).catch(() => {});
  send({ ok: true, addresses: await userAddresses(u) });
});
R('POST', '/api/account/addresses/:id/default', async (req, res, { params, send }) => {
  const u = await requireCustomer(req);
  const old = await db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').get(params.id, u.id);
  if (!old) throw new ApiError(404, 'العنوان غير موجود');
  await db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(u.id);
  await db.prepare('UPDATE addresses SET is_default=1,updated_at=? WHERE id=?').run(now(), old.id);
  await db.prepare('UPDATE users SET address=? WHERE id=?').run(addressText(old), u.id).catch(() => {});
  send({ ok: true, addresses: await userAddresses(u) });
});
R('DELETE', '/api/account/addresses/:id', async (req, res, { params, send }) => {
  const u = await requireCustomer(req);
  const old = await db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').get(params.id, u.id);
  if (!old) throw new ApiError(404, 'العنوان غير موجود');
  await db.prepare('DELETE FROM addresses WHERE id=? AND user_id=?').run(old.id, u.id);
  if (old.is_default) {
    const next = await db.prepare(
      'SELECT * FROM addresses WHERE user_id=? ORDER BY created_at LIMIT 1').get(u.id);
    if (next) {
      await db.prepare('UPDATE addresses SET is_default=1 WHERE id=?').run(next.id);
      await db.prepare('UPDATE users SET address=? WHERE id=?').run(addressText(next), u.id).catch(() => {});
    } else {
      await db.prepare("UPDATE users SET address='' WHERE id=?").run(u.id).catch(() => {});
    }
  }
  send({ ok: true, addresses: await userAddresses(u) });
});
R('GET', '/api/account/favorites', async (req, res, { send }) => {
  const u = await requireCustomer(req);
  const ids = await favoriteIds(u.id);
  const menu = await menuData(false);
  send({ favorites: ids, products: menu.products.filter(p => ids.includes(p.id)) });
});
R('POST', '/api/account/favorites', async (req, res, { body, send }) => {
  const u = await requireCustomer(req);
  if (!rateLimit('favorite:' + u.id, 240, 3600e3)) throw new ApiError(429, 'محاولات كتير، استنى شوية');
  const pid = str(body.product_id, 80);
  if (!await db.prepare('SELECT 1 FROM products WHERE id=?').get(pid)) bad('الصنف غير موجود');
  const existing = await db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND product_id=?').get(u.id, pid);
  if (existing) await db.prepare('DELETE FROM favorites WHERE user_id=? AND product_id=?').run(u.id, pid);
  else await db.prepare('INSERT INTO favorites(user_id,product_id,created_at) VALUES(?,?,?)').run(u.id, pid, now());
  send({ ok: true, favorite: !existing, favorites: await favoriteIds(u.id) });
});
R('DELETE', '/api/account/favorites/:id', async (req, res, { params, send }) => {
  const u = await requireCustomer(req);
  await db.prepare('DELETE FROM favorites WHERE user_id=? AND product_id=?').run(u.id, params.id);
  send({ ok: true, favorite: false, favorites: await favoriteIds(u.id) });
});

R('POST', '/api/orders', async (req, res, { body, send }) => {
  if (!rateLimit('order:' + req.socket.remoteAddress, 20, 3600e3))
    throw new ApiError(429, 'طلبات كتير في وقت قصير، استنى شوية');
  const me = await currentUser(req);
  const name = str(body.customer_name, 120) || (me ? me.name : '');
  const phone = cleanPhone(body.phone) || (me ? cleanPhone(me.phone) : '');
  let address = str(body.address, 500);
  let addressId = null;
  if (body.address_id) {
    if (!me) bad('سجّل دخول عشان تختار من عناوينك');
    const saved = await db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?')
      .get(str(body.address_id, 80), me.id);
    if (!saved) bad('العنوان المختار غير موجود في حسابك');
    address = addressText(saved);
    addressId = saved.id;
  }
  if (!address && me) {
    const def = (await userAddresses(me)).find(a => a.is_default);
    if (def) { address = def.text; addressId = def.id; }
    else address = str(me.address, 500);
  }
  if (!name) bad('اكتب اسمك');
  if (phone.replace(/\D/g, '').length < 10) bad('اكتب رقم هاتف صحيح');
  if (!address) bad('اكتب عنوان التوصيل');
  const paymentMethod = str(body.payment_method, 40) || 'cash';
  if (!PAYMENT_METHODS[paymentMethod]) bad('اختر طريقة دفع صحيحة');
  const paymentReference = str(body.payment_reference, 120);
  const paymentStatus = PAYMENT_METHODS[paymentMethod].electronic ? 'awaiting_transfer' : 'on_delivery';
  const { lines, subtotal } = await priceItems(body.items);
  const deliveryFee = RESTAURANT.deliveryFee;
  const total = round2(subtotal + deliveryFee);
  const id = uid();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let code;
  do { code = 'R-' + stamp + '-' + crypto.randomInt(1000, 10000); }
  while (await db.prepare('SELECT 1 FROM orders WHERE code=?').get(code));
  const order = {
    id, code, customer_name: name, phone, address, notes: str(body.notes, 600),
    subtotal, delivery_fee: deliveryFee, total,
    payment_method: paymentMethod, payment_status: paymentStatus, payment_reference: paymentReference,
  };
  await withTx(async () => {
    await db.prepare(`INSERT INTO orders(id,code,invoice_no,user_id,customer_name,phone,fulfillment,address,channel,status,
      payment_method,payment_status,payment_reference,address_id,subtotal,discount,delivery_fee,tax,payment_fee,total,notes,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, code, 'INV-' + stamp + '-' + code.slice(-4), me ? me.id : null, name, phone, 'delivery', address, 'whatsapp', 'new',
        paymentMethod, paymentStatus, paymentReference, addressId, subtotal, 0, deliveryFee, 0, 0, total, order.notes, now(), now());
    const ins = db.prepare(`INSERT INTO order_items(id,order_id,product_id,name_ar,name_en,unit_price,qty,options,removed,notes,line_total)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
    for (const l of lines)
      await ins.run(uid(), id, l.product_id, l.name_ar, '', l.unit_price, l.qty, JSON.stringify(l.options), '', l.notes, l.line_total);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), id, 'new', 'طلب من الموقع، بانتظار تأكيد المحل على واتساب', '', now());
  });
  if (me && body.save_address && !addressId) {
    const parts = (body.new_address && typeof body.new_address === 'object') ? body.new_address : { street: address };
    await saveAddress(me, { label: 'البيت', ...parts }, !!body.save_address_default).catch(() => {});
  } else if (me && address && address !== me.address && !addressId) {
    await db.prepare('UPDATE users SET address=? WHERE id=?').run(address, me.id).catch(() => {});
  }
  send({
    ok: true,
    order: {
      id, code, subtotal, delivery_fee: deliveryFee, total, status: 'new', status_ar: 'جديد',
      payment_method: paymentMethod, payment_method_ar: PAYMENT_METHODS[paymentMethod].label,
      payment_status: paymentStatus, payment_status_ar: PAYMENT_STATUS_AR[paymentStatus],
      payment_reference: paymentReference, eta: RESTAURANT.etaMinutes,
    },
    whatsapp_url: 'https://wa.me/' + whatsappNumber() + '?text=' + encodeURIComponent(whatsappMessage(order, lines)),
    message: 'تم تسجيل طلبك. كمّل إرسال الرسالة على واتساب عشان المحل يؤكده.',
  });
});


R('POST', '/api/orders/track', async (req, res, { body, send }) => {
  if (!rateLimit('track:' + req.socket.remoteAddress, 30, 3600e3))
    throw new ApiError(429, 'محاولات كتير، استنى شوية');
  const code = str(body.code, 40).toUpperCase();
  const phone = cleanPhone(body.phone).replace(/\D/g, '');
  if (!code || phone.length < 10) bad('اكتب رقم الطلب ورقم الهاتف اللي طلبت بيه');
  const o = await db.prepare('SELECT * FROM orders WHERE UPPER(code)=?').get(code);
  if (!o || cleanPhone(o.phone).replace(/\D/g, '') !== phone)
    throw new ApiError(404, 'مش لاقيين طلب بالبيانات دي، راجع رقم الطلب والهاتف');
  const history = await db.prepare(
    'SELECT status,note,created_at FROM order_history WHERE order_id=? ORDER BY created_at').all(o.id);
  const order = await orderRow(o);
  send({
    order: {
      code: order.code, status: order.status, status_ar: order.status_ar,
      customer_name: order.customer_name, address: order.address,
      payment_method_ar: order.payment_method_ar, payment_status_ar: order.payment_status_ar,
      subtotal: order.subtotal, delivery_fee: order.delivery_fee, total: order.total,
      eta: RESTAURANT.etaMinutes, created_at: order.created_at, updated_at: order.updated_at,
      items: order.items,
    },
    history: history.map(h => ({ status: h.status, status_ar: STATUS_AR[h.status] || h.status, created_at: h.created_at })),
  });
});

/* إدارة: نظرة عامة وعملاء وبحث عام — قراءة من البيانات الحقيقية فقط. */
function cairoDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
  } catch { return d.toISOString().slice(0, 10); }
}
function shiftDate(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const isCancelled = o => o.status === 'cancelled';
const isNewOrder = o => ['new', 'reviewing'].includes(o.status);
async function adminOverview() {
  const orders = await db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const items = await db.prepare(
    'SELECT i.name_ar, i.qty, i.line_total, o.status FROM order_items i JOIN orders o ON o.id=i.order_id').all();
  const today = cairoDate();
  const month = today.slice(0, 7);
  const live = orders.filter(o => !isCancelled(o));
  const todayOrders = orders.filter(o => cairoDate(o.created_at) === today);
  const sum = list => round2(list.reduce((a, o) => a + num(o.total), 0));
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const date = shiftDate(today, -i);
    const dayOrders = live.filter(o => cairoDate(o.created_at) === date);
    days.push({
      date,
      label: new Intl.DateTimeFormat('ar-EG', { weekday: 'short', timeZone: 'UTC' })
        .format(new Date(date + 'T12:00:00Z')),
      orders: dayOrders.length,
      sales: sum(dayOrders),
    });
  }
  const topMap = new Map();
  for (const i of items) {
    if (i.status === 'cancelled') continue;
    const cur = topMap.get(i.name_ar) || { name: i.name_ar, qty: 0, total: 0 };
    cur.qty += num(i.qty); cur.total = round2(cur.total + num(i.line_total));
    topMap.set(i.name_ar, cur);
  }
  const menu = await menuData(true);
  const customers = await adminCustomers('');
  const paymentReport = Object.entries(PAYMENT_METHODS).map(([id, m]) => {
    const list = live.filter(o => (o.payment_method || 'cash') === id);
    return {
      id, label: m.label, orders: list.length, sales: sum(list),
      awaiting: orders.filter(o => (o.payment_method || 'cash') === id &&
        o.payment_status === 'awaiting_transfer').length,
      confirmed: orders.filter(o => (o.payment_method || 'cash') === id &&
        ['confirmed', 'paid'].includes(o.payment_status)).length,
    };
  });
  return {
    payment_report: paymentReport,
    awaiting_payment: orders.filter(o => o.payment_status === 'awaiting_transfer').length,
    stats: {
      orders_today: todayOrders.length,
      new_orders: orders.filter(isNewOrder).length,
      sales_today: sum(todayOrders.filter(o => !isCancelled(o))),
      sales_month: sum(live.filter(o => cairoDate(o.created_at).startsWith(month))),
      orders_total: orders.length,
      products: menu.products.length,
      products_visible: menu.products.filter(p => p.is_available).length,
      categories: menu.categories.length,
      customers: customers.length,
    },
    last7: days,
    recent_orders: await Promise.all(orders.slice(0, 8).map(orderRow)),
    top_products: [...topMap.values()].sort((a, b) => b.qty - a.qty || b.total - a.total).slice(0, 8),
  };
}
async function adminCustomers(q) {
  const users = await db.prepare(`SELECT u.* FROM users u WHERE u.deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
    WHERE ur.user_id=u.id AND r.slug IN ('super_admin','owner','admin'))`).all();
  const orders = await db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const byKey = new Map();
  const keyFor = (userId, phone, name) =>
    userId ? 'u:' + userId : 'p:' + (cleanPhone(phone).replace(/\D/g, '') || str(name, 80).toLowerCase());
  for (const u of users) {
    byKey.set(keyFor(u.id), {
      id: u.id, name: u.name || '', phone: u.phone || '', email: u.email || '',
      address: u.address || '', registered: true, orders_count: 0, total_spent: 0, last_order_at: null,
    });
  }
  for (const o of orders) {
    let key = o.user_id && byKey.has('u:' + o.user_id) ? 'u:' + o.user_id : null;
    if (!key) {
      const phoneKey = 'p:' + cleanPhone(o.phone).replace(/\D/g, '');
      const account = [...byKey.values()].find(c => c.registered &&
        cleanPhone(c.phone).replace(/\D/g, '') &&
        cleanPhone(c.phone).replace(/\D/g, '') === cleanPhone(o.phone).replace(/\D/g, ''));
      key = account ? 'u:' + account.id : phoneKey;
    }
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: key, name: o.customer_name || '', phone: o.phone || '', email: o.email || '',
        address: o.address || '', registered: false, orders_count: 0, total_spent: 0, last_order_at: null,
      });
    }
    const c = byKey.get(key);
    if (!c.name) c.name = o.customer_name || '';
    if (!c.phone) c.phone = o.phone || '';
    if (!c.address) c.address = o.address || '';
    c.orders_count++;
    if (!isCancelled(o)) c.total_spent = round2(c.total_spent + num(o.total));
    if (!c.last_order_at || o.created_at > c.last_order_at) c.last_order_at = o.created_at;
  }
  let list = [...byKey.values()].sort((a, b) =>
    String(b.last_order_at || '').localeCompare(String(a.last_order_at || '')) || b.orders_count - a.orders_count);
  const t = str(q, 100).toLowerCase();
  if (t) list = list.filter(c => (c.name + ' ' + c.phone + ' ' + c.email).toLowerCase().includes(t));
  return list;
}
R('GET', '/api/admin/overview', async (req, res, { send }) => {
  const admin = await requireAdmin(req);
  if (!rateLimit('admin-overview:' + admin.id, 180, 60e3))
    throw new ApiError(429, 'طلبات كتير، استنى لحظة');
  send(await adminOverview());
});
R('GET', '/api/admin/customers', async (req, res, { query, send }) => {
  const admin = await requireAdmin(req);
  if (!rateLimit('admin-customers:' + admin.id, 180, 60e3))
    throw new ApiError(429, 'طلبات كتير، استنى لحظة');
  send({ customers: await adminCustomers(query.q || '') });
});
R('GET', '/api/admin/search', async (req, res, { query, send }) => {
  const admin = await requireAdmin(req);
  if (!rateLimit('admin-search:' + admin.id, 240, 60e3))
    throw new ApiError(429, 'طلبات كتير، استنى لحظة');
  const t = str(query.q, 100).toLowerCase();
  if (!t) return send({ orders: [], products: [], categories: [], customers: [] });
  const menu = await menuData(true);
  const orderRows = (await db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 300').all())
    .filter(o => (o.code + ' ' + o.customer_name + ' ' + o.phone).toLowerCase().includes(t)).slice(0, 8);
  send({
    orders: await Promise.all(orderRows.map(orderRow)),
    products: menu.products.filter(p => (p.name + ' ' + p.desc).toLowerCase().includes(t)).slice(0, 8),
    categories: menu.categories.filter(c => c.name.toLowerCase().includes(t)).slice(0, 8),
    customers: (await adminCustomers(t)).slice(0, 8),
  });
});

/* إدارة: طلبات */
R('GET', '/api/admin/orders', async (req, res, { query, send }) => {
  await requireAdmin(req);
  let rows = await db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 300').all();
  if (query.status) rows = rows.filter(o => o.status === query.status ||
    (query.status === 'new' && o.status === 'reviewing') ||
    (query.status === 'preparing' && ['ready', 'out_for_delivery'].includes(o.status)));
  if (query.q) {
    const t = str(query.q, 100).toLowerCase();
    rows = rows.filter(o => (o.code + ' ' + o.customer_name + ' ' + o.phone).toLowerCase().includes(t));
  }
  if (query.payment_method) rows = rows.filter(o => (o.payment_method || 'cash') === query.payment_method);
  if (query.payment_status) rows = rows.filter(o => o.payment_status === query.payment_status);
  if (query.from) rows = rows.filter(o => cairoDate(o.created_at) >= str(query.from, 10));
  if (query.to) rows = rows.filter(o => cairoDate(o.created_at) <= str(query.to, 10));
  send({ orders: await Promise.all(rows.map(orderRow)) });
});
R('GET', '/api/admin/orders/:id', async (req, res, { params, send }) => {
  await requireAdmin(req);
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  send({ order: await orderRow(o) });
});
R('PATCH', '/api/admin/orders/:id', async (req, res, { params, body, send }) => {
  const admin = await requireAdmin(req);
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  const wantsStatus = body.status !== undefined;
  const wantsPayment = body.payment_status !== undefined || body.payment_confirmed !== undefined;
  if (!wantsStatus && !wantsPayment) bad('مفيش تعديل مطلوب');
  if (wantsStatus) {
    if (!ORDER_STATUSES.includes(body.status)) bad('حالة غير صحيحة');
    await db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').run(body.status, now(), o.id);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), o.id, body.status, '', admin.id, now());
  }
  if (wantsPayment) {
    const next = body.payment_confirmed ? 'confirmed' : str(body.payment_status, 40);
    if (!['on_delivery', 'awaiting_transfer', 'confirmed'].includes(next)) bad('حالة دفع غير صحيحة');
    await db.prepare('UPDATE orders SET payment_status=?,updated_at=? WHERE id=?').run(next, now(), o.id);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), o.id, o.status, 'الدفع: ' + PAYMENT_STATUS_AR[next], admin.id, now());
  }
  send({ ok: true, order: await orderRow(await db.prepare('SELECT * FROM orders WHERE id=?').get(o.id)) });
});

/* إدارة: أقسام */
function categoryInput(body) {
  const name = str(body.name ?? body.name_ar, 120);
  if (!name) bad('اكتب اسم القسم');
  return { name, icon: str(body.icon, 20) || '🍽️', sort: Math.floor(num(body.sort, 0)), is_active: body.is_active === undefined ? 1 : bool(body.is_active) };
}
R('GET', '/api/admin/categories', async (req, res, { send }) => {
  await requireAdmin(req);
  send({ categories: (await menuData(true)).categories });
});
R('POST', '/api/admin/categories', async (req, res, { body, send }) => {
  await requireAdmin(req);
  const c = categoryInput(body);
  const id = uid();
  const max = await db.prepare('SELECT COALESCE(MAX(sort),-1) m FROM categories').get();
  await db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, 'cat-' + id.slice(0, 8), c.name, '', c.icon, body.sort === undefined ? max.m + 1 : c.sort, c.is_active, now());
  send({ ok: true, category: (await menuData(true)).categories.find(x => x.id === id) });
});
async function updateCategory(req, params, body, send) {
  await requireAdmin(req);
  const old = await db.prepare('SELECT * FROM categories WHERE id=?').get(params.id);
  if (!old) throw new ApiError(404, 'القسم غير موجود');
  const c = categoryInput({
    name: body.name ?? body.name_ar ?? old.name_ar,
    icon: body.icon ?? old.icon,
    sort: body.sort ?? old.sort,
    is_active: body.is_active ?? old.is_active,
  });
  await db.prepare('UPDATE categories SET name_ar=?,icon=?,sort=?,is_active=? WHERE id=?')
    .run(c.name, c.icon, c.sort, c.is_active, old.id);
  send({ ok: true, category: (await menuData(true)).categories.find(x => x.id === old.id) });
}
R('PUT', '/api/admin/categories/:id', (req, res, ctx) => updateCategory(req, ctx.params, ctx.body, ctx.send));
R('PATCH', '/api/admin/categories/:id', (req, res, ctx) => updateCategory(req, ctx.params, ctx.body, ctx.send));
R('DELETE', '/api/admin/categories/:id', async (req, res, { params, send }) => {
  await requireAdmin(req);
  const used = (await db.prepare('SELECT COUNT(*) c FROM products WHERE category_id=?').get(params.id)).c;
  if (used) bad('القسم فيه أصناف، انقلها أو احذفها الأول');
  await db.prepare('DELETE FROM categories WHERE id=?').run(params.id);
  send({ ok: true });
});

/* إدارة: أصناف */
function productInput(body) {
  const name = str(body.name ?? body.name_ar, 160);
  const categoryId = str(body.category_id, 80);
  const price = round2(num(body.price, -1));
  if (!name) bad('اكتب اسم الصنف');
  if (!categoryId) bad('اختر القسم');
  if (price < 0) bad('اكتب سعرًا صحيحًا');
  const options = Array.isArray(body.options) ? body.options.slice(0, 30).map((o, i) => ({
    kind: o.kind === 'size' ? 'size' : 'extra',
    name: str(o.name ?? o.name_ar, 120),
    price_delta: round2(num(o.price_delta, 0)),
    sort: i,
  })).filter(o => o.name) : [];
  return {
    name, category_id: categoryId, desc: str(body.desc ?? body.desc_ar, 600), price,
    image: str(body.image, 1000), is_available: body.is_available === undefined ? 1 : bool(body.is_available),
    sort: Math.floor(num(body.sort, 0)), options,
  };
}
async function saveOptions(productId, options) {
  await db.prepare('DELETE FROM product_options WHERE product_id=?').run(productId);
  const ins = db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,0,?)');
  for (const o of options) await ins.run(uid(), productId, o.kind, o.name, '', o.price_delta, o.sort);
}
R('GET', '/api/admin/products', async (req, res, { send }) => {
  await requireAdmin(req);
  send(await menuData(true));
});
R('POST', '/api/admin/products', async (req, res, { body, send }) => {
  await requireAdmin(req);
  const p = productInput(body);
  if (!await db.prepare('SELECT 1 FROM categories WHERE id=?').get(p.category_id)) bad('القسم غير موجود');
  const id = uid();
  const max = await db.prepare('SELECT COALESCE(MAX(sort),-1) m FROM products WHERE category_id=?').get(p.category_id);
  await withTx(async () => {
    await db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,image,is_available,sort,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, p.category_id, p.name, '', p.desc, '', p.price, p.image, p.is_available,
        body.sort === undefined ? max.m + 1 : p.sort, now(), now());
    await saveOptions(id, p.options);
  });
  send({ ok: true, product: (await menuData(true)).products.find(x => x.id === id) });
});
async function updateProduct(req, params, body, send) {
  await requireAdmin(req);
  const old = await db.prepare('SELECT * FROM products WHERE id=?').get(params.id);
  if (!old) throw new ApiError(404, 'الصنف غير موجود');
  const oldOptions = (await productRow(old)).options;
  const p = productInput({
    name: body.name ?? body.name_ar ?? old.name_ar,
    category_id: body.category_id ?? old.category_id,
    desc: body.desc ?? body.desc_ar ?? old.desc_ar,
    price: body.price ?? old.price,
    image: body.image ?? old.image,
    is_available: body.is_available ?? old.is_available,
    sort: body.sort ?? old.sort,
    options: body.options ?? oldOptions,
  });
  if (!await db.prepare('SELECT 1 FROM categories WHERE id=?').get(p.category_id)) bad('القسم غير موجود');
  await withTx(async () => {
    await db.prepare(`UPDATE products SET category_id=?,name_ar=?,desc_ar=?,price=?,image=?,is_available=?,sort=?,updated_at=? WHERE id=?`)
      .run(p.category_id, p.name, p.desc, p.price, p.image, p.is_available, p.sort, now(), old.id);
    await saveOptions(old.id, p.options);
  });
  send({ ok: true, product: (await menuData(true)).products.find(x => x.id === old.id) });
}
R('PUT', '/api/admin/products/:id', (req, res, ctx) => updateProduct(req, ctx.params, ctx.body, ctx.send));
R('PATCH', '/api/admin/products/:id', (req, res, ctx) => updateProduct(req, ctx.params, ctx.body, ctx.send));
R('DELETE', '/api/admin/products/:id', async (req, res, { params, send }) => {
  await requireAdmin(req);
  await withTx(async () => {
    await db.prepare('DELETE FROM product_options WHERE product_id=?').run(params.id);
    await db.prepare('DELETE FROM products WHERE id=?').run(params.id);
  });
  send({ ok: true });
});
R('POST', '/api/admin/upload', async (req, res, { body, send }) => {
  await requireAdmin(req);
  const mime = str(body.mime, 80);
  const data = str(body.data_base64, 4500000);
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mime) || !data) bad('اختر صورة صحيحة');
  if (data.length > 4200000) bad('الصورة كبيرة، اختر صورة أصغر');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mime];
  const name = uid() + '.' + ext;
  await db.prepare('INSERT INTO files(id,kind,name,mime,data,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), 'public', name, mime, data, now());
  send({ ok: true, url: '/uploads/' + name });
});

/* ---------------- الملفات والتشغيل ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8',
};
function serveFile(res, file, cache) {
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cache || 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(file).pipe(res);
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const send = obj => {
    if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (pathname.startsWith('/api/') || pathname.startsWith('/uploads/')) await ensureInit();
    if (pathname.startsWith('/api/')) {
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) body = await readBody(req);
      const query = Object.fromEntries(url.searchParams);
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = pathname.match(r.rx);
        if (!m) continue;
        const params = {}; r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
        if (req.method !== 'GET' && !pathname.startsWith('/api/auth/') && pathname !== '/api/setup' && pathname !== '/api/account/login' && pathname !== '/api/account/register') checkCsrf(req);
        await r.handler(req, res, { body, query, params, send });
        return;
      }
      throw new ApiError(404, 'المسار غير موجود');
    }
    if (pathname.startsWith('/uploads/')) {
      const f = await db.prepare("SELECT * FROM files WHERE name=? AND kind='public'").get(path.basename(pathname));
      if (!f) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=86400' });
      return res.end(Buffer.from(f.data, 'base64'));
    }
    if (pathname === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('User-agent: *\nAllow: /\nDisallow: /api/\n');
    }
    try {
      const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
      if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile())
        return serveFile(res, file, ['/', '/sw.js', '/manifest.webmanifest'].includes(pathname) ? 'no-cache' : 'public, max-age=3600');
      return serveFile(res, path.join(PUBLIC, 'index.html'), 'no-cache');
    } catch { res.writeHead(404); return res.end('Not found'); }
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    const status = e instanceof ApiError ? e.status : e.message === 'too_large' ? 413 : e.message === 'bad_json' ? 400 : 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: status === 500 ? 'حصل خطأ، حاول مرة تانية' : e.message }));
  }
});
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  initDb().then(async () => {
    const setup = await needsSetup();
    server.listen(PORT, () => console.log('وصايه تعمل على http://localhost:' + PORT +
      (setup ? ' — افتح الموقع لإنشاء حساب الإدارة' : '')));
  }).catch(e => { console.error('فشل تهيئة قاعدة البيانات', e); process.exit(1); });
}
module.exports = { server, db, initDb, RESTAURANT };
