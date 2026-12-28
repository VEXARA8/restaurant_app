'use strict';
/* وصايه — منيو بسيط وطلب واتساب مسجل في الإدارة.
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
  phone: '01024941694',
  whatsapp: '01024941694',
  hours: 'يوميًا من 11 صباحًا حتى 12 منتصف الليل',
  currency: 'ج.م',
  deliveryFee: 25,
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
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id, sort);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
`;
async function initDb() {
  await db.exec(SCHEMA);
  try { await db.exec("ALTER TABLE users ADD COLUMN address TEXT DEFAULT ''"); } catch { /* موجود */ }
  if (!await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get())
    await db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,1,?)')
      .run(uid(), 'super_admin', 'المشرف العام', 'Super Admin', now());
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
async function productRow(p) {
  const options = await db.prepare(
    'SELECT id,kind,name_ar,price_delta,is_default,sort FROM product_options WHERE product_id=? ORDER BY kind,sort').all(p.id);
  return {
    id: p.id, category_id: p.category_id, name: p.name_ar, desc: p.desc_ar || '',
    price: round2(p.price), image: p.image || '', is_available: !!p.is_available,
    is_featured: !!p.is_featured, is_bestseller: !!p.is_bestseller, is_new: !!p.is_new,
    sort: p.sort || 0, options: options.map(o => ({ ...o, price_delta: round2(o.price_delta), is_default: !!o.is_default })),
  };
}
async function menuData(adminView = false) {
  const cats = await db.prepare(
    'SELECT * FROM categories' + (adminView ? '' : ' WHERE is_active=1') + ' ORDER BY sort,name_ar').all();
  const prods = await db.prepare(
    'SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id' +
    (adminView ? '' : ' WHERE p.is_available=1 AND c.is_active=1') + ' ORDER BY p.sort,p.name_ar').all();
  return {
    categories: cats.map(c => ({ id: c.id, name: c.name_ar, icon: c.icon || '🍽️', sort: c.sort || 0, is_active: !!c.is_active })),
    products: await Promise.all(prods.map(productRow)),
  };
}
async function seedStarterMenu() {
  if ((await db.prepare('SELECT COUNT(*) c FROM categories').get()).c) return;
  const cats = [['مشويات', '🔥'], ['أطباق رئيسية', '🍽️'], ['مشروبات', '🥤']];
  const items = [
    [0, 'مشويات مشكلة', 'كفتة وكباب وشيش طاووق مع أرز وسلطة وطحينة.', 320],
    [0, 'كفتة على الفحم', 'كفتة لحم متبلة مع خبز بلدي وطحينة وسلطة.', 240],
    [1, 'ملوخية بالفراخ', 'ملوخية خضراء مع فراخ وأرز أبيض.', 180],
    [1, 'كشري مصري', 'أرز وعدس ومكرونة وصلصة ودقة.', 70],
    [2, 'عصير برتقال', 'عصير برتقال طبيعي.', 45],
    [2, 'شاي', 'شاي أحمر.', 15],
  ];
  const ids = [];
  for (let i = 0; i < cats.length; i++) {
    const id = uid(); ids.push(id);
    await db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)')
      .run(id, 'cat-' + (i + 1), cats[i][0], '', cats[i][1], i, now());
  }
  for (let i = 0; i < items.length; i++) {
    const [cat, name, desc, price] = items[i];
    await db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,image,is_available,sort,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,1,?,?,?)`).run(uid(), ids[cat], name, '', desc, '', price, '', i, now(), now());
  }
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
  if (o.notes) L.push('ملاحظات: ' + o.notes);
  L.push('برجاء تأكيد استلام الطلب، شكرًا لكم.');
  return L.join('\n');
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
  send({
    needs_setup: await needsSetup(),
    restaurant: { ...RESTAURANT, open_now: openNow() },
    admin: publicAdmin(await sessionUser(req)),
    customer: publicCustomer(await currentUser(req)),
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
    products = products.filter(p => (p.name + ' ' + p.desc).toLowerCase().includes(t));
  }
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
  if (body.starter_menu !== false) await seedStarterMenu();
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
  await db.prepare('UPDATE users SET name=?,phone=?,address=? WHERE id=?')
    .run(name, phone || null, str(body.address ?? u.address, 500), u.id);
  send({ ok: true, customer: publicCustomer(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('GET', '/api/account/orders', async (req, res, { send }) => {
  const u = await currentUser(req);
  if (!u) throw new ApiError(401, 'سجّل دخول أولًا');
  const rows = await db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id);
  send({ orders: await Promise.all(rows.map(orderRow)) });
});

R('POST', '/api/orders', async (req, res, { body, send }) => {
  if (!rateLimit('order:' + req.socket.remoteAddress, 20, 3600e3))
    throw new ApiError(429, 'طلبات كتير في وقت قصير، استنى شوية');
  const me = await currentUser(req);
  const name = str(body.customer_name, 120) || (me ? me.name : '');
  const phone = cleanPhone(body.phone) || (me ? cleanPhone(me.phone) : '');
  const address = str(body.address, 500) || (me ? str(me.address, 500) : '');
  if (!name) bad('اكتب اسمك');
  if (phone.replace(/\D/g, '').length < 10) bad('اكتب رقم هاتف صحيح');
  if (!address) bad('اكتب عنوان التوصيل');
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
  };
  await withTx(async () => {
    await db.prepare(`INSERT INTO orders(id,code,invoice_no,user_id,customer_name,phone,fulfillment,address,channel,status,
      payment_method,payment_status,subtotal,discount,delivery_fee,tax,payment_fee,total,notes,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, code, 'INV-' + stamp + '-' + code.slice(-4), me ? me.id : null, name, phone, 'delivery', address, 'whatsapp', 'new',
        'whatsapp', 'unpaid', subtotal, 0, deliveryFee, 0, 0, total, order.notes, now(), now());
    const ins = db.prepare(`INSERT INTO order_items(id,order_id,product_id,name_ar,name_en,unit_price,qty,options,removed,notes,line_total)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
    for (const l of lines)
      await ins.run(uid(), id, l.product_id, l.name_ar, '', l.unit_price, l.qty, JSON.stringify(l.options), '', l.notes, l.line_total);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), id, 'new', 'طلب من الموقع، بانتظار تأكيد المحل على واتساب', '', now());
  });
  if (me && address && address !== me.address)
    await db.prepare('UPDATE users SET address=? WHERE id=?').run(address, me.id).catch(() => {});
  send({
    ok: true,
    order: { id, code, subtotal, delivery_fee: deliveryFee, total, status: 'new', status_ar: 'جديد' },
    whatsapp_url: 'https://wa.me/' + whatsappNumber() + '?text=' + encodeURIComponent(whatsappMessage(order, lines)),
    message: 'تم تسجيل طلبك. كمّل إرسال الرسالة على واتساب عشان المحل يؤكده.',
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
  if (!ORDER_STATUSES.includes(body.status)) bad('حالة غير صحيحة');
  await db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').run(body.status, now(), o.id);
  await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), o.id, body.status, '', admin.id, now());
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
