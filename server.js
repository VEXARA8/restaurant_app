'use strict';
/* منصة مطعم متكاملة — Backend حقيقي بدون أي مكتبات خارجية (Node >= 22.5)
   قاعدة بيانات SQLite مدمجة، جلسات آمنة، صلاحيات على مستوى الخادم. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'private'), { recursive: true });
const DB_FILE = path.join(DATA, 'restaurant.db');
/* استعادة نسخة احتياطية معلّقة تُطبق قبل فتح القاعدة */
const PENDING_RESTORE = path.join(DATA, 'restore-pending.db');
if (fs.existsSync(PENDING_RESTORE)) {
  try {
    if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, path.join(DATA, 'before-restore-' + Date.now() + '.db'));
    fs.renameSync(PENDING_RESTORE, DB_FILE);
    console.log('[restore] تم تطبيق النسخة الاحتياطية المستعادة');
  } catch (e) { console.error('[restore] فشل تطبيق الاستعادة', e.message); }
}
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA cache_size=-16000;');

const PORT = Number(process.env.PORT || 3000);
const IS_DEV = (process.env.APP_ENV || 'production') === 'development';
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- Schema ---------------- */
db.exec(`
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, is_system INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS permissions(key TEXT PRIMARY KEY, name_ar TEXT, name_en TEXT, grp TEXT);
CREATE TABLE IF NOT EXISTS role_permissions(role_id TEXT, permission_key TEXT, PRIMARY KEY(role_id, permission_key));
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT,
  is_active INTEGER DEFAULT 1, email_verified INTEGER DEFAULT 0, phone_verified INTEGER DEFAULT 0,
  points INTEGER DEFAULT 0, admin_notes TEXT DEFAULT '', last_login_at TEXT, created_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS user_roles(user_id TEXT, role_id TEXT, PRIMARY KEY(user_id, role_id));
CREATE TABLE IF NOT EXISTS user_permissions(user_id TEXT, permission_key TEXT, effect TEXT, PRIMARY KEY(user_id, permission_key));
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id TEXT, token_hash TEXT UNIQUE, expires_at TEXT, created_at TEXT, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS auth_tokens(id TEXT PRIMARY KEY, user_id TEXT, kind TEXT, token_hash TEXT, expires_at TEXT, used_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, icon TEXT DEFAULT '🍽️', sort INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, category_id TEXT, name_ar TEXT, name_en TEXT, desc_ar TEXT, desc_en TEXT,
  price REAL, compare_price REAL, cost_price REAL DEFAULT 0, image TEXT DEFAULT '', ingredients_ar TEXT DEFAULT '', ingredients_en TEXT DEFAULT '',
  removable_ar TEXT DEFAULT '', prep_minutes INTEGER DEFAULT 20, is_available INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0,
  is_bestseller INTEGER DEFAULT 0, is_new INTEGER DEFAULT 0, track_stock INTEGER DEFAULT 0, stock INTEGER DEFAULT 0,
  sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS product_options(id TEXT PRIMARY KEY, product_id TEXT, kind TEXT, name_ar TEXT, name_en TEXT, price_delta REAL DEFAULT 0, is_default INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS branches(id TEXT PRIMARY KEY, name_ar TEXT, name_en TEXT, address_ar TEXT, address_en TEXT, phone TEXT,
  lat REAL, lng REAL, hours_ar TEXT, hours_en TEXT, delivery_fee REAL DEFAULT 0, min_order REAL DEFAULT 0, eta_minutes INTEGER DEFAULT 45,
  accepting_orders INTEGER DEFAULT 1, is_active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS delivery_zones(id TEXT PRIMARY KEY, branch_id TEXT, name_ar TEXT, name_en TEXT, fee REAL, min_order REAL DEFAULT 0, eta_minutes INTEGER DEFAULT 45, is_active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS product_branches(product_id TEXT, branch_id TEXT, PRIMARY KEY(product_id, branch_id));
CREATE TABLE IF NOT EXISTS addresses(id TEXT PRIMARY KEY, user_id TEXT, label TEXT, city TEXT, area TEXT, street TEXT, building TEXT, floor TEXT, apartment TEXT, landmark TEXT, lat REAL, lng REAL, is_default INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS favorites(user_id TEXT, product_id TEXT, created_at TEXT, PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS carts(id TEXT PRIMARY KEY, user_id TEXT UNIQUE, items TEXT DEFAULT '[]', updated_at TEXT);
CREATE TABLE IF NOT EXISTS coupons(id TEXT PRIMARY KEY, code TEXT UNIQUE, name_ar TEXT, name_en TEXT, type TEXT, value REAL,
  min_order REAL DEFAULT 0, max_discount REAL DEFAULT 0, starts_at TEXT, ends_at TEXT, usage_limit INTEGER DEFAULT 0,
  per_user_limit INTEGER DEFAULT 0, scope TEXT DEFAULT 'all', scope_id TEXT DEFAULT '', user_id TEXT DEFAULT '',
  is_active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS coupon_usages(id TEXT PRIMARY KEY, coupon_id TEXT, user_id TEXT, order_id TEXT, phone TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS payment_methods(id TEXT PRIMARY KEY, code TEXT UNIQUE, name_ar TEXT, name_en TEXT, type TEXT,
  instructions_ar TEXT DEFAULT '', instructions_en TEXT DEFAULT '', fee REAL DEFAULT 0, requires_proof INTEGER DEFAULT 0,
  is_enabled INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, code TEXT UNIQUE, invoice_no TEXT UNIQUE, user_id TEXT, branch_id TEXT,
  customer_name TEXT, phone TEXT, email TEXT DEFAULT '', fulfillment TEXT, address TEXT DEFAULT '', lat REAL, lng REAL,
  scheduled_at TEXT, channel TEXT DEFAULT 'web', status TEXT DEFAULT 'new', payment_method TEXT, payment_status TEXT DEFAULT 'unpaid',
  payment_proof TEXT DEFAULT '', subtotal REAL, discount REAL DEFAULT 0, coupon_code TEXT DEFAULT '', points_used INTEGER DEFAULT 0,
  points_discount REAL DEFAULT 0, delivery_fee REAL DEFAULT 0, tax REAL DEFAULT 0, payment_fee REAL DEFAULT 0, total REAL,
  notes TEXT DEFAULT '', internal_notes TEXT DEFAULT '', cancel_reason TEXT DEFAULT '', assigned_to TEXT DEFAULT '',
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS order_items(id TEXT PRIMARY KEY, order_id TEXT, product_id TEXT, name_ar TEXT, name_en TEXT,
  unit_price REAL, qty INTEGER, options TEXT DEFAULT '[]', removed TEXT DEFAULT '', notes TEXT DEFAULT '', line_total REAL);
CREATE TABLE IF NOT EXISTS order_history(id TEXT PRIMARY KEY, order_id TEXT, status TEXT, note TEXT DEFAULT '', actor_id TEXT DEFAULT '', created_at TEXT);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, order_id TEXT, method TEXT, amount REAL, status TEXT, reference TEXT DEFAULT '', proof TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, user_id TEXT, order_id TEXT, product_id TEXT, rating INTEGER, comment TEXT DEFAULT '',
  image TEXT DEFAULT '', status TEXT DEFAULT 'pending', created_at TEXT, UNIQUE(order_id, product_id));
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT, role_slug TEXT DEFAULT '', title_ar TEXT, body_ar TEXT DEFAULT '',
  link TEXT DEFAULT '', is_read INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS audit_logs(id TEXT PRIMARY KEY, user_id TEXT, action TEXT, entity TEXT, entity_id TEXT DEFAULT '', details TEXT DEFAULT '', ip TEXT DEFAULT '', created_at TEXT);
CREATE TABLE IF NOT EXISTS loyalty_transactions(id TEXT PRIMARY KEY, user_id TEXT, order_id TEXT DEFAULT '', points INTEGER, reason TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id, sort);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, created_at);
`);

/* ---------------- Permissions & roles seed ---------------- */
const PERMS = [
  ['dashboard.view', 'عرض لوحة المعلومات', 'View dashboard', 'عام'],
  ['orders.view', 'عرض الطلبات', 'View orders', 'الطلبات'],
  ['orders.manage', 'إدارة الطلبات وتغيير حالتها', 'Manage orders', 'الطلبات'],
  ['orders.assign', 'إسناد الطلبات للموظفين', 'Assign orders', 'الطلبات'],
  ['kitchen.view', 'عرض طلبات المطبخ', 'Kitchen view', 'المطبخ'],
  ['kitchen.update', 'تحديث حالة التحضير', 'Update preparation', 'المطبخ'],
  ['delivery.view', 'عرض طلبات التوصيل المسندة', 'Delivery view', 'التوصيل'],
  ['delivery.update', 'تحديث حالة التوصيل', 'Update delivery', 'التوصيل'],
  ['products.view', 'عرض المنتجات إداريًا', 'View products (admin)', 'المنيو'],
  ['products.manage', 'إضافة وتعديل وحذف المنتجات', 'Manage products', 'المنيو'],
  ['categories.manage', 'إدارة التصنيفات', 'Manage categories', 'المنيو'],
  ['coupons.manage', 'إدارة العروض والكوبونات', 'Manage coupons', 'التسويق'],
  ['customers.view', 'عرض العملاء', 'View customers', 'العملاء'],
  ['customers.manage', 'إدارة العملاء', 'Manage customers', 'العملاء'],
  ['staff.view', 'عرض الموظفين', 'View staff', 'الموظفون'],
  ['staff.manage', 'إدارة الموظفين', 'Manage staff', 'الموظفون'],
  ['roles.manage', 'إدارة الرتب والصلاحيات', 'Manage roles & permissions', 'الصلاحيات'],
  ['branches.manage', 'إدارة الفروع ومناطق التوصيل', 'Manage branches', 'الفروع'],
  ['payments.view', 'عرض المدفوعات وإثباتاتها', 'View payments', 'المدفوعات'],
  ['payments.manage', 'مراجعة وتأكيد المدفوعات', 'Manage payments', 'المدفوعات'],
  ['reports.view', 'عرض التقارير', 'View reports', 'التقارير'],
  ['reports.export', 'تصدير التقارير والبيانات', 'Export reports', 'التقارير'],
  ['reviews.moderate', 'مراجعة التقييمات', 'Moderate reviews', 'التقييمات'],
  ['settings.manage', 'إدارة إعدادات النظام', 'Manage settings', 'الإعدادات'],
  ['notifications.view', 'عرض إشعارات الإدارة', 'View admin notifications', 'الإشعارات'],
  ['audit.view', 'عرض سجل العمليات', 'View audit log', 'الأمان'],
  ['backup.manage', 'النسخ الاحتياطي والاستعادة', 'Backup & restore', 'الأمان'],
];
const ROLE_DEFS = [
  ['super_admin', 'المشرف العام', 'Super Admin', PERMS.map(p => p[0])],
  ['owner', 'المالك', 'Owner', PERMS.map(p => p[0]).filter(k => k !== 'backup.manage')],
  ['admin', 'مدير النظام', 'Admin', ['dashboard.view', 'orders.view', 'orders.manage', 'orders.assign', 'products.view', 'products.manage', 'categories.manage', 'coupons.manage', 'customers.view', 'customers.manage', 'branches.manage', 'payments.view', 'payments.manage', 'reports.view', 'reviews.moderate', 'notifications.view']],
  ['manager', 'مدير الفرع', 'Manager', ['dashboard.view', 'orders.view', 'orders.manage', 'orders.assign', 'products.view', 'coupons.manage', 'customers.view', 'staff.view', 'reports.view', 'notifications.view']],
  ['cashier', 'الكاشير', 'Cashier', ['dashboard.view', 'orders.view', 'orders.manage', 'payments.view', 'payments.manage', 'notifications.view']],
  ['kitchen', 'المطبخ', 'Kitchen Staff', ['kitchen.view', 'kitchen.update', 'notifications.view']],
  ['delivery', 'التوصيل', 'Delivery Staff', ['delivery.view', 'delivery.update', 'notifications.view']],
  ['customer', 'عميل', 'Customer', []],
];
function seedRoles() {
  const insP = db.prepare('INSERT OR IGNORE INTO permissions(key,name_ar,name_en,grp) VALUES(?,?,?,?)');
  for (const p of PERMS) insP.run(...p);
  for (const [slug, ar, en, perms] of ROLE_DEFS) {
    let role = db.prepare('SELECT * FROM roles WHERE slug=?').get(slug);
    if (!role) {
      const id = uid();
      db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,1,?)').run(id, slug, ar, en, now());
      role = db.prepare('SELECT * FROM roles WHERE id=?').get(id);
      const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
      for (const k of perms) ins.run(id, k);
    }
  }
}
seedRoles();

const DEFAULT_SETTINGS = {
  restaurant_name_ar: 'مطعم الذوق', restaurant_name_en: 'AlZawq Restaurant',
  tagline_ar: 'طعم يليق بذوقك… يصلك ساخنًا أينما كنت', tagline_en: 'Taste that matches your taste, delivered hot',
  about_ar: 'نقدّم أطباقًا محضّرة يوميًا بمكونات طازجة ووصفات مدروسة، مع اهتمام بأدق التفاصيل من المطبخ حتى باب بيتك.',
  about_en: 'Daily-prepared dishes with fresh ingredients and carefully crafted recipes, from our kitchen to your door.',
  logo: '', hero_image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=1800&auto=format&fit=crop',
  phone: '', whatsapp: '', email: '', address_ar: '', address_en: '', map_lat: '', map_lng: '',
  hours_ar: 'يوميًا من 11 صباحًا حتى 12 منتصف الليل', hours_en: 'Daily 11 AM – 12 AM',
  currency_ar: 'ج.م', currency_en: 'EGP', tax_percent: 0, min_order: 0,
  color_primary: '#e4572e', color_accent: '#f2a03d', color_dark: '#171210',
  facebook: '', instagram: '', tiktok: '', x: '', youtube: '',
  features_ar: 'مكونات طازجة يوميًا|توصيل سريع وساخن|أسعار واضحة بلا مفاجآت|دعم واتساب مباشر',
  features_en: 'Fresh ingredients daily|Fast, hot delivery|Clear prices, no surprises|Direct WhatsApp support',
  privacy_ar: 'نحترم خصوصيتك ولا نشارك بياناتك مع أي طرف ثالث إلا لتنفيذ طلبك.', privacy_en: 'We respect your privacy and never share your data except to fulfil your order.',
  terms_ar: 'بإتمام الطلب أنت توافق على شروط الاستخدام وسياسة الإلغاء والاسترجاع.', terms_en: 'By ordering you agree to our terms and cancellation policy.',
  refund_ar: 'يمكن إلغاء الطلب قبل بدء التحضير. عند وجود مشكلة في الطلب تواصل معنا خلال ساعتين من الاستلام.',
  refund_en: 'Orders can be cancelled before preparation starts. Report any issue within 2 hours of delivery.',
  seo_title_ar: '', seo_desc_ar: '', points_per_egp: 0.1, point_value_egp: 1, allow_scheduling: 1,
  require_email_verification: 0, reviews_auto_approve: 0,
};
function getSetting(k) {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k);
  if (r) { try { return JSON.parse(r.value); } catch { return r.value; } }
  return DEFAULT_SETTINGS[k] ?? '';
}
function setSetting(k, v) {
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
}
function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key,value FROM settings').all()) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}
if (!db.prepare("SELECT COUNT(*) c FROM payment_methods").get().c) {
  const pm = [
    ['cash_delivery', 'نقدًا عند الاستلام', 'Cash on delivery', 'cash', '', '', 0, 0, 1],
    ['cash_pickup', 'الدفع عند الاستلام من الفرع', 'Pay at branch', 'cash', '', '', 0, 0, 1],
    ['bank_transfer', 'تحويل بنكي', 'Bank transfer', 'transfer', 'حوّل المبلغ ثم ارفع صورة إثبات التحويل، وسيتم تأكيد الدفع بعد المراجعة.', 'Transfer then upload proof; payment is confirmed after review.', 0, 1, 0],
    ['wallet', 'محفظة إلكترونية (فودافون كاش / أورانج كاش / اتصالات كاش)', 'E-wallet', 'wallet', 'حوّل إلى رقم المحفظة الموضح من الإدارة ثم ارفع إثبات الدفع.', 'Transfer to the wallet number then upload proof.', 0, 1, 0],
    ['instapay', 'إنستاباي InstaPay', 'InstaPay', 'transfer', 'حوّل عبر InstaPay ثم ارفع إثبات الدفع.', 'Pay via InstaPay then upload proof.', 0, 1, 0],
    ['gateway', 'بطاقة بنكية (بوابة دفع إلكتروني)', 'Card (payment gateway)', 'gateway', 'يُفعَّل فقط بعد ربط بوابة دفع معتمدة بمفاتيحها الحقيقية.', 'Enabled only after connecting a real payment gateway.', 0, 0, 0],
  ];
  const ins = db.prepare('INSERT INTO payment_methods(id,code,name_ar,name_en,type,instructions_ar,instructions_en,fee,requires_proof,is_enabled,sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  pm.forEach((m, i) => ins.run(uid(), ...m.slice(0, 8), m[8], i));
}

/* ---------------- Helpers ---------------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(pw), salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
function audit(userId, action, entity, entityId, details, ip) {
  try { db.prepare('INSERT INTO audit_logs(id,user_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(uid(), userId || '', action, entity, entityId || '', typeof details === 'string' ? details : JSON.stringify(details || {}), ip || '', now()); } catch {}
}
function notify(userId, roleSlug, title, body, link) {
  try { db.prepare('INSERT INTO notifications(id,user_id,role_slug,title_ar,body_ar,link,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(uid(), userId || '', roleSlug || '', title, body || '', link || '', now()); } catch {}
}
function notifyStaff(title, body, link) {
  for (const slug of ['super_admin', 'owner', 'admin', 'manager', 'cashier', 'kitchen']) notify('', slug, title, body, link);
}
function userRoles(userId) {
  return db.prepare('SELECT r.* FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=?').all(userId);
}
function userPermissions(userId) {
  const roles = userRoles(userId);
  if (roles.some(r => r.slug === 'super_admin')) return new Set(PERMS.map(p => p[0]));
  const set = new Set();
  for (const r of roles)
    for (const p of db.prepare('SELECT permission_key FROM role_permissions WHERE role_id=?').all(r.id)) set.add(p.permission_key);
  for (const p of db.prepare('SELECT * FROM user_permissions WHERE user_id=?').all(userId)) {
    if (p.effect === 'grant') set.add(p.permission_key); else set.delete(p.permission_key);
  }
  return set;
}
function publicUser(u) {
  if (!u) return null;
  const roles = userRoles(u.id);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, points: u.points,
    email_verified: !!u.email_verified, phone_verified: !!u.phone_verified,
    is_active: !!u.is_active, created_at: u.created_at, last_login_at: u.last_login_at,
    roles: roles.map(r => ({ id: r.id, slug: r.slug, name_ar: r.name_ar, name_en: r.name_en })),
    permissions: [...userPermissions(u.id)],
  };
}
function isStaff(u) { return u && userRoles(u.id).some(r => r.slug !== 'customer'); }
function needsSetup() {
  return !db.prepare("SELECT COUNT(*) c FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.slug='super_admin'").get().c;
}
function capabilities() {
  return {
    smtp: !!process.env.SMTP_HOST,
    sms: !!process.env.SMS_WEBHOOK_URL,
    gateway: !!(process.env.GATEWAY_PROVIDER && process.env.GATEWAY_SECRET_KEY),
    gateway_provider: process.env.GATEWAY_PROVIDER || '',
  };
}
/* بريد حقيقي عبر SMTP عند ضبط متغيرات البيئة — بدونها لا ندّعي الإرسال */
function sendMail(to, subject, text) {
  return new Promise(resolve => {
    const host = process.env.SMTP_HOST;
    if (!host) return resolve(false);
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER || '', pass = process.env.SMTP_PASS || '';
    const from = process.env.SMTP_FROM || user;
    let sock, buf = '', step = 0, upgraded = false;
    const cmds = [];
    const send = s => sock.write(s + '\r\n');
    const finish = ok => { try { sock.end(); } catch {} resolve(ok); };
    const onData = d => {
      buf += d.toString();
      if (!/\r\n$/.test(buf) && !buf.includes('\n')) return;
      const lines = buf.trim().split(/\r?\n/); const last = lines[lines.length - 1]; buf = '';
      const code = Number(last.slice(0, 3));
      if (code >= 400) return finish(false);
      if (step === 0) { step = 1; send('EHLO ' + (process.env.APP_DOMAIN || 'localhost')); }
      else if (step === 1 && port !== 465 && !upgraded) { step = 2; send('STARTTLS'); }
      else if (step === 2 && !upgraded) {
        upgraded = true; sock.removeAllListeners('data');
        sock = tls.connect({ socket: sock, servername: host }, () => { step = 1; send('EHLO ' + (process.env.APP_DOMAIN || 'localhost')); });
        sock.on('data', onData); sock.on('error', () => finish(false));
      }
      else if (step === 1 && user) { step = 3; send('AUTH LOGIN'); }
      else if (step === 3) { step = 4; send(Buffer.from(user).toString('base64')); }
      else if (step === 4) { step = 5; send(Buffer.from(pass).toString('base64')); }
      else if (step === 5 || (step === 1 && !user)) { step = 6; send('MAIL FROM:<' + from + '>'); }
      else if (step === 6) { step = 7; send('RCPT TO:<' + to + '>'); }
      else if (step === 7) { step = 8; send('DATA'); }
      else if (step === 8) {
        step = 9;
        const msg = 'From: ' + from + '\r\nTo: ' + to + '\r\nSubject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') +
          '?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n' + text.replace(/\n/g, '\r\n') + '\r\n.';
        send(msg);
      }
      else if (step === 9) { send('QUIT'); finish(true); }
    };
    sock = port === 465 ? tls.connect(port, host, () => {}) : net.connect(port, host);
    sock.setTimeout(15000, () => finish(false));
    sock.on('data', onData);
    sock.on('error', () => finish(false));
  });
}
async function sendSms(phone, message) {
  if (!process.env.SMS_WEBHOOK_URL) return false;
  try {
    const r = await fetch(process.env.SMS_WEBHOOK_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.SMS_WEBHOOK_TOKEN ? { Authorization: 'Bearer ' + process.env.SMS_WEBHOOK_TOKEN } : {}) },
      body: JSON.stringify({ phone, message }),
    });
    return r.ok;
  } catch { return false; }
}
function makeToken(userId, kind, hours) {
  const raw = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO auth_tokens(id,user_id,kind,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), userId, kind, sha(raw), new Date(Date.now() + hours * 3600e3).toISOString(), now());
  return raw;
}
function consumeToken(raw, kind) {
  const t = db.prepare('SELECT * FROM auth_tokens WHERE token_hash=? AND kind=? AND used_at IS NULL').get(sha(raw || ''), kind);
  if (!t || t.expires_at < now()) return null;
  db.prepare('UPDATE auth_tokens SET used_at=? WHERE id=?').run(now(), t.id);
  return t.user_id;
}

/* ---------------- HTTP plumbing ---------------- */
const rateBuckets = new Map();
function rateLimit(key, limit, windowMs) {
  const t = Date.now(); const arr = (rateBuckets.get(key) || []).filter(x => t - x < windowMs);
  arr.push(t); rateBuckets.set(key, arr);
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
    req.on('data', c => { size += c.length; if (size > 10 * 1024 * 1024) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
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
function sessionUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token_hash=?').get(sha(token));
  if (!s || s.expires_at < now()) return null;
  const u = db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(s.user_id);
  if (!u || !u.is_active) return null;
  return u;
}
function createSession(res, userId, req) {
  const raw = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,ip,ua) VALUES(?,?,?,?,?,?,?)')
    .run(uid(), userId, sha(raw), new Date(Date.now() + 30 * 86400e3).toISOString(), now(), req.socket.remoteAddress || '', String(req.headers['user-agent'] || '').slice(0, 200));
  const secure = process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', [
    `sid=${raw}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secure ? '; Secure' : ''}`,
    `csrf=${crypto.randomBytes(24).toString('hex')}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secure ? '; Secure' : ''}`,
  ]);
}
function ensureCsrfCookie(req, res) {
  const c = parseCookies(req);
  if (!c.csrf) {
    const secure = process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `csrf=${crypto.randomBytes(24).toString('hex')}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secure ? '; Secure' : ''}`);
  }
}
function checkCsrf(req) {
  const c = parseCookies(req);
  if (!c.csrf || req.headers['x-csrf-token'] !== c.csrf) throw new ApiError(403, 'انتهت الجلسة أو رمز الحماية غير صالح، حدّث الصفحة وحاول مجددًا');
}
function requireUser(req) { const u = sessionUser(req); if (!u) throw new ApiError(401, 'سجّل الدخول أولًا'); return u; }
function requirePerm(req, key) {
  const u = requireUser(req);
  if (!userPermissions(u.id).has(key)) throw new ApiError(403, 'ليس لديك صلاحية تنفيذ هذا الإجراء');
  return u;
}
const cleanPhone = p => String(p || '').replace(/[^\d+]/g, '');
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''));
function str(v, max = 500) { return String(v ?? '').trim().slice(0, max); }
function num(v, def = 0) { const n = Number(v); return Number.isFinite(n) ? n : def; }
function bool(v) { return v === true || v === 1 || v === '1' ? 1 : 0; }

/* ---------------- Catalog serialization & pricing ---------------- */
function productRow(p, branchId) {
  const options = db.prepare('SELECT * FROM product_options WHERE product_id=? ORDER BY kind, sort').all(p.id);
  const rating = db.prepare("SELECT AVG(rating) avg, COUNT(*) c FROM reviews WHERE product_id=? AND status='approved'").get(p.id);
  const sold = db.prepare("SELECT COALESCE(SUM(oi.qty),0) q FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=? AND o.status NOT IN ('cancelled')").get(p.id);
  const branches = db.prepare('SELECT branch_id FROM product_branches WHERE product_id=?').all(p.id).map(r => r.branch_id);
  return {
    ...p, is_available: !!p.is_available, is_featured: !!p.is_featured, is_bestseller: !!p.is_bestseller, is_new: !!p.is_new,
    track_stock: !!p.track_stock, options, branch_ids: branches,
    rating: rating.c ? round2(rating.avg) : null, rating_count: rating.c, sold: sold.q,
    discount_percent: p.compare_price && p.compare_price > p.price ? Math.round((1 - p.price / p.compare_price) * 100) : 0,
  };
}
function priceCartItems(items, branchId) {
  if (!Array.isArray(items) || !items.length) bad('السلة فارغة');
  if (items.length > 60) bad('عدد المنتجات في السلة كبير جدًا');
  const lines = []; let subtotal = 0;
  for (const it of items) {
    const p = db.prepare('SELECT * FROM products WHERE id=?').get(String(it.product_id || ''));
    if (!p || !p.is_available) bad('أحد المنتجات لم يعد متاحًا، حدّث السلة');
    if (branchId) {
      const restricted = db.prepare('SELECT COUNT(*) c FROM product_branches WHERE product_id=?').get(p.id).c;
      if (restricted && !db.prepare('SELECT 1 FROM product_branches WHERE product_id=? AND branch_id=?').get(p.id, branchId))
        bad('منتج «' + p.name_ar + '» غير متاح في هذا الفرع');
    }
    const qty = Math.min(99, Math.max(1, Math.floor(num(it.qty, 1))));
    if (p.track_stock && p.stock < qty) bad('الكمية المتاحة من «' + p.name_ar + '» هي ' + p.stock + ' فقط');
    const chosen = [];
    let unit = p.price;
    const optionIds = Array.isArray(it.option_ids) ? it.option_ids.map(String) : [];
    let sizeCount = 0;
    for (const oid of optionIds) {
      const o = db.prepare('SELECT * FROM product_options WHERE id=? AND product_id=?').get(oid, p.id);
      if (!o) bad('اختيار غير صالح لمنتج «' + p.name_ar + '»');
      if (o.kind === 'size') sizeCount++;
      unit += o.price_delta;
      chosen.push({ id: o.id, kind: o.kind, name_ar: o.name_ar, name_en: o.name_en, price_delta: o.price_delta });
    }
    if (sizeCount > 1) bad('اختر حجمًا واحدًا فقط لمنتج «' + p.name_ar + '»');
    unit = round2(unit);
    const lineTotal = round2(unit * qty);
    subtotal += lineTotal;
    lines.push({
      product_id: p.id, name_ar: p.name_ar, name_en: p.name_en, image: p.image, unit_price: unit, qty,
      options: chosen, removed: str(it.removed, 300), notes: str(it.notes, 500), line_total: lineTotal,
      cost_price: p.cost_price || 0, track_stock: p.track_stock,
    });
  }
  return { lines, subtotal: round2(subtotal) };
}
function couponDiscount(code, subtotal, userId, phone, lines) {
  if (!code) return { discount: 0, coupon: null };
  const c = db.prepare('SELECT * FROM coupons WHERE code=? COLLATE NOCASE').get(str(code, 60));
  if (!c || !c.is_active) bad('كود الخصم غير صالح');
  if (c.starts_at && new Date(c.starts_at).getTime() > Date.now()) bad('هذا العرض لم يبدأ بعد');
  if (c.ends_at && new Date(c.ends_at).getTime() < Date.now()) bad('انتهت صلاحية كود الخصم');
  if (subtotal < c.min_order) bad('الحد الأدنى لاستخدام الكوبون هو ' + c.min_order);
  if (c.user_id && c.user_id !== userId) bad('هذا الكوبون مخصص لعميل آخر');
  const used = db.prepare('SELECT COUNT(*) c FROM coupon_usages WHERE coupon_id=?').get(c.id).c;
  if (c.usage_limit && used >= c.usage_limit) bad('تم استنفاد عدد مرات استخدام الكوبون');
  if (c.per_user_limit) {
    const mine = db.prepare('SELECT COUNT(*) c FROM coupon_usages WHERE coupon_id=? AND (user_id=? OR phone=?)').get(c.id, userId || '', phone || '').c;
    if (mine >= c.per_user_limit) bad('استخدمت هذا الكوبون من قبل بالحد الأقصى');
  }
  let base = subtotal;
  if (c.scope === 'product' && lines) base = lines.filter(l => l.product_id === c.scope_id).reduce((s, l) => s + l.line_total, 0);
  if (c.scope === 'category' && lines) {
    base = 0;
    for (const l of lines) {
      const p = db.prepare('SELECT category_id FROM products WHERE id=?').get(l.product_id);
      if (p && p.category_id === c.scope_id) base += l.line_total;
    }
  }
  if (base <= 0) bad('الكوبون لا ينطبق على منتجات سلتك');
  let discount = c.type === 'percent' ? base * c.value / 100 : Math.min(c.value, base);
  if (c.max_discount) discount = Math.min(discount, c.max_discount);
  return { discount: round2(Math.min(discount, subtotal)), coupon: c };
}
const ORDER_STATUSES = ['new', 'reviewing', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'];
const STATUS_AR = { new: 'جديد', reviewing: 'قيد المراجعة', confirmed: 'تم التأكيد', preparing: 'قيد التحضير', ready: 'جاهز للاستلام', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' };
function orderRow(o, withItems = true) {
  const out = { ...o, status_ar: STATUS_AR[o.status] || o.status };
  if (withItems) out.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)
    .map(i => ({ ...i, options: JSON.parse(i.options || '[]') }));
  out.history = db.prepare('SELECT * FROM order_history WHERE order_id=? ORDER BY created_at').all(o.id);
  const branch = o.branch_id ? db.prepare('SELECT name_ar,name_en FROM branches WHERE id=?').get(o.branch_id) : null;
  out.branch_name_ar = branch?.name_ar || ''; out.branch_name_en = branch?.name_en || '';
  const pm = db.prepare('SELECT name_ar,name_en FROM payment_methods WHERE code=?').get(o.payment_method);
  out.payment_name_ar = pm?.name_ar || o.payment_method; out.payment_name_en = pm?.name_en || o.payment_method;
  if (o.assigned_to) { const a = db.prepare('SELECT name FROM users WHERE id=?').get(o.assigned_to); out.assigned_name = a?.name || ''; }
  return out;
}
function whatsappMessage(o) {
  const s = allSettings();
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id);
  const cur = s.currency_ar;
  const L = [];
  L.push('طلب جديد من موقع ' + s.restaurant_name_ar);
  L.push('رقم الطلب: ' + o.code);
  L.push('الاسم: ' + o.customer_name);
  L.push('الهاتف: ' + o.phone);
  L.push(o.fulfillment === 'delivery' ? 'العنوان: ' + o.address : 'الاستلام من الفرع');
  if (o.lat && o.lng) L.push('الموقع: https://maps.google.com/?q=' + o.lat + ',' + o.lng);
  if (o.scheduled_at) L.push('الموعد المطلوب: ' + o.scheduled_at.replace('T', ' '));
  L.push('——— المنتجات ———');
  for (const i of items) {
    const opts = JSON.parse(i.options || '[]').map(x => x.name_ar).join('، ');
    L.push('• ' + i.name_ar + ' × ' + i.qty + (opts ? ' (' + opts + ')' : '') + ' = ' + i.line_total + ' ' + cur);
    if (i.removed) L.push('  بدون: ' + i.removed);
    if (i.notes) L.push('  ملاحظة: ' + i.notes);
  }
  L.push('المجموع الفرعي: ' + o.subtotal + ' ' + cur);
  if (o.discount) L.push('خصم الكوبون (' + o.coupon_code + '): -' + o.discount + ' ' + cur);
  if (o.points_discount) L.push('خصم النقاط: -' + o.points_discount + ' ' + cur);
  if (o.delivery_fee) L.push('رسوم التوصيل: ' + o.delivery_fee + ' ' + cur);
  if (o.tax) L.push('الضريبة: ' + o.tax + ' ' + cur);
  if (o.payment_fee) L.push('رسوم الدفع: ' + o.payment_fee + ' ' + cur);
  const pm = db.prepare('SELECT name_ar FROM payment_methods WHERE code=?').get(o.payment_method);
  L.push('طريقة الدفع: ' + (pm?.name_ar || o.payment_method));
  L.push('الإجمالي النهائي: ' + o.total + ' ' + cur);
  if (o.notes) L.push('ملاحظات: ' + o.notes);
  L.push('برجاء تأكيد استلام الطلب، شكرًا لكم.');
  return L.join('\n');
}

/* ---------------- Starter menu (قائمة بداية اختيارية قابلة للتعديل والحذف بالكامل) ---------------- */
function seedStarterMenu() {
  if (db.prepare('SELECT COUNT(*) c FROM categories').get().c) return;
  const cats = [
    ['mains', 'الوجبات الرئيسية', 'Main Dishes', '🍔'], ['appetizers', 'المقبلات', 'Appetizers', '🥗'],
    ['drinks', 'المشروبات', 'Drinks', '🥤'], ['desserts', 'الحلويات', 'Desserts', '🍰'],
    ['family', 'الوجبات العائلية', 'Family Meals', '👨‍👩‍👧‍👦'], ['budget', 'الوجبات الاقتصادية', 'Budget Meals', '💰'],
    ['seasonal', 'الموسمية', 'Seasonal', '🌿'],
  ];
  const catIds = {};
  cats.forEach((c, i) => { const id = uid(); catIds[c[0]] = id;
    db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)').run(id, c[0], c[1], c[2], c[3], i, now()); });
  const img = id => 'https://images.unsplash.com/' + id + '?q=80&w=900&auto=format&fit=crop';
  const prods = [
    ['mains', 'برجر لحم كلاسيك', 'Classic Beef Burger', 'لحم بقري مشوي 180غ، جبن شيدر، خس، طماطم، صوص خاص في خبز بريوش محمّص.', 'Grilled 180g beef, cheddar, lettuce, tomato, house sauce in toasted brioche.', 145, 175, img('photo-1568901346375-23c9450c58cd'), 1, 1, 0, 'لحم بقري، جبن شيدر، خس، طماطم، بصل، مخلل', 'بصل، مخلل، طماطم'],
    ['mains', 'بيتزا مارجريتا', 'Margherita Pizza', 'عجينة مخمّرة 48 ساعة، صلصة طماطم سان مارزانو، موزاريلا طازجة وريحان.', '48-hour dough, San Marzano tomato, fresh mozzarella and basil.', 165, 0, img('photo-1513104890138-7c749659a591'), 1, 1, 0, 'عجينة، طماطم، موزاريلا، ريحان', 'ريحان'],
    ['mains', 'مشويات مشكلة', 'Mixed Grill', 'كفتة وكباب وشيش طاووق على الفحم مع أرز بسمتي وسلطة وطحينة.', 'Charcoal kofta, kebab and shish tawook with basmati rice, salad and tahini.', 320, 380, img('photo-1555939594-58d7cb561ad1'), 1, 0, 0, 'لحم، دجاج، أرز، سلطة، طحينة', 'بصل مشوي'],
    ['mains', 'باستا ألفريدو بالدجاج', 'Chicken Alfredo Pasta', 'فيتوتشيني بصوص الكريمة والبارميزان وقطع دجاج مشوية ومشروم.', 'Fettuccine in cream parmesan sauce with grilled chicken and mushrooms.', 175, 0, img('photo-1621996346565-e3dbc646d9a9'), 0, 0, 1, 'باستا، كريمة، دجاج، مشروم، بارميزان', 'مشروم'],
    ['appetizers', 'سلطة سيزر', 'Caesar Salad', 'خس روماني، صوص سيزر، بارميزان وكروتون محمّص.', 'Romaine, Caesar dressing, parmesan and toasted croutons.', 85, 0, img('photo-1512621776951-a57141f2eefd'), 0, 1, 0, 'خس، بارميزان، كروتون', 'كروتون'],
    ['appetizers', 'بطاطس مقرمشة بالبهارات', 'Crispy Seasoned Fries', 'بطاطس ذهبية مقرمشة بخلطة بهارات خاصة وصوص جبن.', 'Golden crispy fries with house spices and cheese sauce.', 55, 70, img('photo-1573080496219-bb080dd4f877'), 0, 1, 0, 'بطاطس، بهارات، صوص جبن', 'بهارات حارة'],
    ['appetizers', 'شوربة عدس', 'Lentil Soup', 'شوربة عدس دافئة بالكمون والليمون مع خبز محمّص.', 'Warm lentil soup with cumin and lemon, served with toasted bread.', 45, 0, img('photo-1547592166-23ac45744acd'), 0, 0, 0, 'عدس، بصل، جزر، كمون', ''],
    ['drinks', 'عصير برتقال طازج', 'Fresh Orange Juice', 'برتقال معصور لحظة الطلب بدون سكر مضاف.', 'Freshly squeezed oranges, no added sugar.', 50, 0, img('photo-1600271886742-f049cd451bba'), 0, 1, 0, 'برتقال طبيعي', ''],
    ['drinks', 'موهيتو ليمون ونعناع', 'Lemon Mint Mojito', 'ليمون ونعناع طازج مع صودا وثلج مجروش.', 'Fresh lemon and mint with soda and crushed ice.', 60, 75, img('photo-1551538827-9c037cb4f32a'), 0, 0, 1, 'ليمون، نعناع، صودا', 'نعناع'],
    ['desserts', 'تشيز كيك فراولة', 'Strawberry Cheesecake', 'تشيز كيك كريمي على قاعدة بسكويت مع صوص فراولة طبيعي.', 'Creamy cheesecake on biscuit base with natural strawberry sauce.', 90, 0, img('photo-1551024506-0bccd828d307'), 1, 1, 0, 'جبن كريمي، بسكويت، فراولة', ''],
    ['family', 'وجبة عائلية مشويات', 'Family Grill Feast', 'كيلو مشويات مشكلة + أرز عائلي + 4 سلطات + خبز ومشروبات.', '1kg mixed grill + family rice + 4 salads + bread and drinks.', 749, 899, img('photo-1555939594-58d7cb561ad1'), 1, 1, 0, 'مشويات، أرز، سلطات، مشروبات', ''],
    ['budget', 'ساندويتش شاورما دجاج', 'Chicken Shawarma Sandwich', 'شاورما دجاج متبلة مع ثومية ومخلل وبطاطس في خبز صاج.', 'Marinated chicken shawarma with garlic sauce, pickles and fries in saj bread.', 65, 0, img('photo-1529006557810-274b9b2fc783'), 0, 1, 0, 'دجاج، ثومية، مخلل، بطاطس', 'مخلل، ثومية'],
    ['seasonal', 'فتة موسمية خاصة', 'Seasonal Fatta Special', 'طبق الموسم: فتة باللحم الموزة وصوص الطماطم والثوم والخل.', 'Season special: fatta with beef shank, tomato garlic vinegar sauce.', 210, 250, img('photo-1541518763669-27fef04b14ea'), 1, 0, 1, 'أرز، خبز محمص، لحم موزة، صلصة', 'ثوم'],
  ];
  prods.forEach((p, i) => {
    const id = uid();
    db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,compare_price,image,is_featured,is_bestseller,is_new,ingredients_ar,removable_ar,prep_minutes,sort,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, ?,?,?)`).run(id, catIds[p[0]], p[1], p[2], p[3], p[4], p[5], p[6] || null, p[7], p[8], p[9], p[10], p[11], p[12], 15 + (i % 4) * 5, i, now(), now());
    const insO = db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,?,?)');
    if (['mains', 'family'].includes(p[0])) {
      insO.run(uid(), id, 'size', 'وسط', 'Regular', 0, 1, 0);
      insO.run(uid(), id, 'size', 'كبير', 'Large', Math.round(p[5] * 0.35), 0, 1);
    }
    insO.run(uid(), id, 'extra', 'جبن إضافي', 'Extra cheese', 20, 0, 0);
    insO.run(uid(), id, 'extra', 'صوص خاص إضافي', 'Extra house sauce', 10, 0, 1);
    insO.run(uid(), id, 'extra', 'بطاطس مقلية', 'Side fries', 35, 0, 2);
  });
}

/* ---------------- Routes ---------------- */
const routes = [];
function route(method, pattern, handler) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:[^/]+/g, m => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, rx, keys, handler });
}
const R = route;

/* Bootstrap & public */
R('GET', '/api/bootstrap', (req, res, { send }) => {
  ensureCsrfCookie(req, res);
  const s = allSettings();
  const u = sessionUser(req);
  send({
    needs_setup: needsSetup(), capabilities: capabilities(), settings: s,
    categories: db.prepare('SELECT * FROM categories WHERE is_active=1 ORDER BY sort').all(),
    branches: db.prepare('SELECT * FROM branches WHERE is_active=1 ORDER BY sort').all().map(b => ({
      ...b, zones: db.prepare('SELECT * FROM delivery_zones WHERE branch_id=? AND is_active=1').all(b.id) })),
    payment_methods: db.prepare('SELECT id,code,name_ar,name_en,type,instructions_ar,instructions_en,fee,requires_proof FROM payment_methods WHERE is_enabled=1 ORDER BY sort').all(),
    user: publicUser(u),
  });
});
R('POST', '/api/setup', (req, res, { body, send }) => {
  if (!needsSetup()) throw new ApiError(409, 'تم إعداد النظام من قبل');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || String(body.password || '').length < 8) bad('أدخل الاسم وبريدًا صحيحًا وكلمة مرور 8 أحرف على الأقل');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) bad('هذا البريد مسجل من قبل');
  const id = uid();
  db.prepare('INSERT INTO users(id,name,email,phone,password_hash,email_verified,created_at) VALUES(?,?,?,?,?,1,?)')
    .run(id, name, email, phone || null, hashPassword(body.password), now());
  const role = db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
  db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
  if (body.restaurant_name_ar) setSetting('restaurant_name_ar', str(body.restaurant_name_ar, 120));
  if (body.restaurant_name_en) setSetting('restaurant_name_en', str(body.restaurant_name_en, 120));
  if (body.whatsapp) setSetting('whatsapp', cleanPhone(body.whatsapp));
  if (body.phone_restaurant) setSetting('phone', str(body.phone_restaurant, 40));
  if (!db.prepare('SELECT COUNT(*) c FROM branches').get().c) {
    db.prepare(`INSERT INTO branches(id,name_ar,name_en,address_ar,phone,hours_ar,hours_en,delivery_fee,min_order,eta_minutes,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(uid(), 'الفرع الرئيسي', 'Main Branch', str(body.address, 300), str(body.phone_restaurant, 40),
      getSetting('hours_ar'), getSetting('hours_en'), num(body.delivery_fee, 25), num(body.min_order, 0), 45, now());
  }
  if (body.starter_menu !== false) seedStarterMenu();
  audit(id, 'setup', 'system', '', 'إنشاء المشرف العام وإعداد النظام', req.socket.remoteAddress);
  createSession(res, id, req);
  send({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});
R('GET', '/api/products', (req, res, { query, send }) => {
  const q = str(query.q, 100), cat = str(query.category, 80), sort = str(query.sort, 30), branch = str(query.branch, 80);
  let rows = db.prepare('SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_available=1 AND c.is_active=1').all();
  if (cat) rows = rows.filter(p => p.category_id === cat);
  if (q) { const t = q.toLowerCase(); rows = rows.filter(p => (p.name_ar + ' ' + p.name_en + ' ' + p.desc_ar + ' ' + p.desc_en).toLowerCase().includes(t)); }
  if (branch) rows = rows.filter(p => {
    const restricted = db.prepare('SELECT COUNT(*) c FROM product_branches WHERE product_id=?').get(p.id).c;
    return !restricted || db.prepare('SELECT 1 FROM product_branches WHERE product_id=? AND branch_id=?').get(p.id, branch);
  });
  let out = rows.map(p => productRow(p, branch));
  if (query.flag) out = out.filter(p => p['is_' + query.flag]);
  if (query.on_sale) out = out.filter(p => p.discount_percent > 0);
  const sorts = { price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price,
    popular: (a, b) => b.sold - a.sold, rating: (a, b) => (b.rating || 0) - (a.rating || 0), newest: (a, b) => b.created_at.localeCompare(a.created_at) };
  out.sort(sorts[sort] || ((a, b) => a.sort - b.sort));
  const limit = Math.min(200, Math.max(1, num(query.limit, 200))), offset = Math.max(0, num(query.offset, 0));
  send({ products: out.slice(offset, offset + limit), total: out.length });
});
R('GET', '/api/products/:id', (req, res, { params, send }) => {
  const p = db.prepare('SELECT * FROM products WHERE id=? AND is_available=1').get(params.id);
  if (!p) throw new ApiError(404, 'المنتج غير موجود');
  const related = db.prepare('SELECT * FROM products WHERE category_id=? AND id<>? AND is_available=1 ORDER BY sort LIMIT 4').all(p.category_id, p.id).map(x => productRow(x));
  const reviews = db.prepare(`SELECT r.*, u.name user_name FROM reviews r JOIN users u ON u.id=r.user_id
    WHERE r.product_id=? AND r.status='approved' ORDER BY r.created_at DESC LIMIT 20`).all(p.id);
  send({ product: productRow(p), related, reviews });
});
R('GET', '/api/reviews', (req, res, { send }) => {
  send({ reviews: db.prepare(`SELECT r.*, u.name user_name, p.name_ar product_ar, p.name_en product_en FROM reviews r
    JOIN users u ON u.id=r.user_id JOIN products p ON p.id=r.product_id WHERE r.status='approved' ORDER BY r.created_at DESC LIMIT 12`).all() });
});
R('GET', '/api/coupons/public', (req, res, { send }) => {
  const t = now();
  send({ coupons: db.prepare(`SELECT code,name_ar,name_en,type,value,min_order,ends_at FROM coupons
    WHERE is_active=1 AND user_id='' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)`).all(t, t) });
});

/* Auth */
R('POST', '/api/auth/register', async (req, res, { body, send }) => {
  if (!rateLimit('reg:' + req.socket.remoteAddress, 10, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، حاول بعد قليل');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || phone.length < 8 || String(body.password || '').length < 8)
    bad('أدخل الاسم والبريد ورقم هاتف صحيح وكلمة مرور 8 أحرف على الأقل');
  if (db.prepare('SELECT 1 FROM users WHERE email=? AND deleted_at IS NULL').get(email)) bad('هذا البريد مسجل من قبل، سجّل الدخول');
  if (db.prepare('SELECT 1 FROM users WHERE phone=? AND deleted_at IS NULL').get(phone)) bad('رقم الهاتف مسجل من قبل');
  const id = uid();
  db.prepare('INSERT INTO users(id,name,email,phone,password_hash,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, name, email, phone, hashPassword(body.password), now());
  const role = db.prepare("SELECT id FROM roles WHERE slug='customer'").get();
  db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
  const token = makeToken(id, 'verify_email', 48);
  const link = (process.env.APP_URL || '') + '/#/verify?token=' + token;
  const sent = await sendMail(email, 'تأكيد بريدك — ' + getSetting('restaurant_name_ar'), 'مرحبًا ' + name + '\nلتأكيد بريدك افتح الرابط:\n' + link);
  createSession(res, id, req);
  send({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)),
    email_verification_sent: sent, ...(IS_DEV && !sent ? { dev_verify_token: token } : {}) });
});
R('POST', '/api/auth/login', (req, res, { body, send }) => {
  if (!rateLimit('login:' + req.socket.remoteAddress, 20, 900e3)) throw new ApiError(429, 'محاولات دخول كثيرة، انتظر قليلًا');
  const ident = str(body.identifier, 160).toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE (LOWER(email)=? OR phone=?) AND deleted_at IS NULL').get(ident, cleanPhone(body.identifier));
  if (!u || !verifyPassword(body.password || '', u.password_hash)) throw new ApiError(401, 'بيانات الدخول غير صحيحة');
  if (!u.is_active) throw new ApiError(403, 'هذا الحساب موقوف، تواصل مع الإدارة');
  if (getSetting('require_email_verification') && !u.email_verified && !isStaff(u))
    throw new ApiError(403, 'أكّد بريدك الإلكتروني أولًا من رابط التأكيد المرسل إليك');
  db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(now(), u.id);
  createSession(res, u.id, req);
  send({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('POST', '/api/auth/logout', (req, res, { send }) => {
  const token = parseCookies(req).sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  send({ ok: true });
});
R('GET', '/api/auth/me', (req, res, { send }) => send({ user: publicUser(sessionUser(req)) }));
R('POST', '/api/auth/forgot', async (req, res, { body, send }) => {
  if (!rateLimit('forgot:' + req.socket.remoteAddress, 5, 3600e3)) throw new ApiError(429, 'محاولات كثيرة');
  const email = str(body.email, 160).toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email=? AND deleted_at IS NULL').get(email);
  let dev = null, sent = false;
  if (u) {
    const token = makeToken(u.id, 'reset_password', 2);
    sent = await sendMail(email, 'استعادة كلمة المرور — ' + getSetting('restaurant_name_ar'),
      'لتعيين كلمة مرور جديدة افتح الرابط (صالح ساعتين):\n' + (process.env.APP_URL || '') + '/#/reset?token=' + token);
    if (IS_DEV && !sent) dev = token;
  }
  send({ ok: true, message: 'إذا كان البريد مسجلًا فسيصلك رابط الاستعادة', email_sent: sent, ...(dev ? { dev_reset_token: dev } : {}) });
});
R('POST', '/api/auth/reset', (req, res, { body, send }) => {
  if (String(body.password || '').length < 8) bad('كلمة المرور 8 أحرف على الأقل');
  const userId = consumeToken(body.token, 'reset_password');
  if (!userId) bad('رابط الاستعادة غير صالح أو منتهي');
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(body.password), userId);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
  send({ ok: true });
});
R('POST', '/api/auth/verify-email', (req, res, { body, send }) => {
  const userId = consumeToken(body.token, 'verify_email');
  if (!userId) bad('رابط التأكيد غير صالح أو منتهي');
  db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(userId);
  send({ ok: true });
});
R('POST', '/api/auth/resend-verification', async (req, res, { send }) => {
  const u = requireUser(req);
  if (u.email_verified) return send({ ok: true, already: true });
  const token = makeToken(u.id, 'verify_email', 48);
  const sent = await sendMail(u.email, 'تأكيد بريدك', 'رابط التأكيد:\n' + (process.env.APP_URL || '') + '/#/verify?token=' + token);
  send({ ok: true, email_sent: sent, ...(IS_DEV && !sent ? { dev_verify_token: token } : {}) });
});
R('POST', '/api/auth/phone/request', async (req, res, { body, send }) => {
  if (!capabilities().sms) throw new ApiError(501, 'تسجيل الدخول بالهاتف غير مفعّل بعد: يحتاج ربط مزود SMS من إعدادات الخادم');
  if (!rateLimit('otp:' + req.socket.remoteAddress, 5, 900e3)) throw new ApiError(429, 'محاولات كثيرة');
  const phone = cleanPhone(body.phone);
  if (phone.length < 8) bad('رقم هاتف غير صحيح');
  let u = db.prepare('SELECT * FROM users WHERE phone=? AND deleted_at IS NULL').get(phone);
  if (!u) {
    const id = uid();
    db.prepare('INSERT INTO users(id,name,email,phone,password_hash,created_at) VALUES(?,?,?,?,?,?)')
      .run(id, str(body.name, 120) || 'عميل', null, phone, hashPassword(crypto.randomBytes(24).toString('hex')), now());
    const role = db.prepare("SELECT id FROM roles WHERE slug='customer'").get();
    db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
    u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare('INSERT INTO auth_tokens(id,user_id,kind,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), u.id, 'phone_otp', sha(phone + ':' + code), new Date(Date.now() + 10 * 60e3).toISOString(), now());
  const sent = await sendSms(phone, 'رمز دخولك إلى ' + getSetting('restaurant_name_ar') + ': ' + code);
  if (!sent) throw new ApiError(502, 'تعذر إرسال رمز التحقق، حاول لاحقًا');
  send({ ok: true });
});
R('POST', '/api/auth/phone/verify', (req, res, { body, send }) => {
  const phone = cleanPhone(body.phone);
  const t = db.prepare("SELECT * FROM auth_tokens WHERE token_hash=? AND kind='phone_otp' AND used_at IS NULL").get(sha(phone + ':' + str(body.code, 10)));
  if (!t || t.expires_at < now()) bad('الرمز غير صحيح أو منتهي');
  db.prepare('UPDATE auth_tokens SET used_at=? WHERE id=?').run(now(), t.id);
  db.prepare('UPDATE users SET phone_verified=1, last_login_at=? WHERE id=?').run(now(), t.user_id);
  createSession(res, t.user_id, req);
  send({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(t.user_id)) });
});

/* Account */
R('PUT', '/api/account/profile', (req, res, { body, send }) => {
  const u = requireUser(req);
  const name = str(body.name, 120) || u.name, phone = cleanPhone(body.phone) || u.phone;
  const email = body.email ? str(body.email, 160).toLowerCase() : u.email;
  if (email && !validEmail(email)) bad('بريد غير صحيح');
  if (email && db.prepare('SELECT 1 FROM users WHERE email=? AND id<>? AND deleted_at IS NULL').get(email, u.id)) bad('البريد مستخدم في حساب آخر');
  if (phone && db.prepare('SELECT 1 FROM users WHERE phone=? AND id<>? AND deleted_at IS NULL').get(phone, u.id)) bad('الهاتف مستخدم في حساب آخر');
  const emailChanged = email !== u.email;
  db.prepare('UPDATE users SET name=?, phone=?, email=?, email_verified=CASE WHEN ? THEN 0 ELSE email_verified END WHERE id=?')
    .run(name, phone, email, emailChanged ? 1 : 0, u.id);
  send({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('POST', '/api/account/password', (req, res, { body, send }) => {
  const u = requireUser(req);
  if (!verifyPassword(body.current || '', u.password_hash)) bad('كلمة المرور الحالية غير صحيحة');
  if (String(body.next || '').length < 8) bad('كلمة المرور الجديدة 8 أحرف على الأقل');
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(body.next), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(u.id, sha(parseCookies(req).sid || ''));
  send({ ok: true });
});
R('POST', '/api/account/delete', (req, res, { body, send }) => {
  const u = requireUser(req);
  if (isStaff(u)) bad('حسابات الموظفين تُدار من لوحة الإدارة');
  if (!verifyPassword(body.password || '', u.password_hash)) bad('كلمة المرور غير صحيحة');
  const open = db.prepare("SELECT COUNT(*) c FROM orders WHERE user_id=? AND status NOT IN ('delivered','cancelled')").get(u.id).c;
  if (open) bad('لديك طلبات جارية، انتظر اكتمالها قبل حذف الحساب');
  db.prepare("UPDATE users SET deleted_at=?, name='حساب محذوف', email=NULL, phone=NULL, is_active=0 WHERE id=?").run(now(), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(u.id, 'account.delete', 'user', u.id, '', req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/account/addresses', (req, res, { send }) => {
  const u = requireUser(req);
  send({ addresses: db.prepare('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC, created_at DESC').all(u.id) });
});
R('POST', '/api/account/addresses', (req, res, { body, send }) => {
  const u = requireUser(req);
  const id = uid();
  if (body.is_default) db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(u.id);
  db.prepare(`INSERT INTO addresses(id,user_id,label,city,area,street,building,floor,apartment,landmark,lat,lng,is_default,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, u.id, str(body.label, 60) || 'المنزل', str(body.city, 80), str(body.area, 80),
    str(body.street, 160), str(body.building, 40), str(body.floor, 20), str(body.apartment, 20), str(body.landmark, 160),
    body.lat === '' || body.lat == null ? null : num(body.lat), body.lng === '' || body.lng == null ? null : num(body.lng),
    bool(body.is_default), now());
  send({ ok: true, id });
});
R('DELETE', '/api/account/addresses/:id', (req, res, { params, send }) => {
  const u = requireUser(req);
  db.prepare('DELETE FROM addresses WHERE id=? AND user_id=?').run(params.id, u.id);
  send({ ok: true });
});
R('GET', '/api/account/favorites', (req, res, { send }) => {
  const u = requireUser(req);
  const rows = db.prepare('SELECT p.* FROM favorites f JOIN products p ON p.id=f.product_id WHERE f.user_id=?').all(u.id);
  send({ products: rows.map(p => productRow(p)) });
});
R('POST', '/api/account/favorites/:id', (req, res, { params, send }) => {
  const u = requireUser(req);
  const exists = db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND product_id=?').get(u.id, params.id);
  if (exists) db.prepare('DELETE FROM favorites WHERE user_id=? AND product_id=?').run(u.id, params.id);
  else db.prepare('INSERT INTO favorites(user_id,product_id,created_at) VALUES(?,?,?)').run(u.id, params.id, now());
  send({ ok: true, favorite: !exists });
});
R('GET', '/api/cart', (req, res, { send }) => {
  const u = requireUser(req);
  const c = db.prepare('SELECT * FROM carts WHERE user_id=?').get(u.id);
  send({ items: c ? JSON.parse(c.items || '[]') : [] });
});
R('PUT', '/api/cart', (req, res, { body, send }) => {
  const u = requireUser(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  db.prepare('INSERT INTO carts(id,user_id,items,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET items=excluded.items, updated_at=excluded.updated_at')
    .run(uid(), u.id, JSON.stringify(items), now());
  send({ ok: true });
});
R('GET', '/api/account/orders', (req, res, { send }) => {
  const u = requireUser(req);
  send({ orders: db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(u.id).map(o => orderRow(o)) });
});
R('GET', '/api/account/notifications', (req, res, { send }) => {
  const u = requireUser(req);
  const slugs = userRoles(u.id).map(r => r.slug);
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 200').all()
    .filter(n => n.user_id === u.id || (n.role_slug && slugs.includes(n.role_slug))).slice(0, 50);
  send({ notifications: rows, unread: rows.filter(n => !n.is_read).length });
});
R('POST', '/api/account/notifications/read', (req, res, { send }) => {
  const u = requireUser(req);
  const slugs = userRoles(u.id).map(r => r.slug);
  for (const n of db.prepare('SELECT * FROM notifications WHERE is_read=0').all())
    if (n.user_id === u.id || slugs.includes(n.role_slug)) db.prepare('UPDATE notifications SET is_read=1 WHERE id=?').run(n.id);
  send({ ok: true });
});

/* Checkout & orders */
function quoteOrder(body, user) {
  const branch = db.prepare('SELECT * FROM branches WHERE id=? AND is_active=1').get(str(body.branch_id, 80));
  if (!branch) bad('اختر فرعًا صحيحًا');
  if (!branch.accepting_orders) bad('هذا الفرع لا يستقبل طلبات حاليًا');
  const fulfillment = body.fulfillment === 'pickup' ? 'pickup' : 'delivery';
  const { lines, subtotal } = priceCartItems(body.items, branch.id);
  let deliveryFee = 0, zone = null;
  if (fulfillment === 'delivery') {
    if (body.zone_id) {
      zone = db.prepare('SELECT * FROM delivery_zones WHERE id=? AND branch_id=? AND is_active=1').get(str(body.zone_id, 80), branch.id);
      if (!zone) bad('منطقة التوصيل غير صالحة لهذا الفرع');
      deliveryFee = zone.fee;
    } else deliveryFee = branch.delivery_fee;
  }
  const minOrder = Math.max(num(getSetting('min_order'), 0), branch.min_order || 0, zone?.min_order || 0);
  if (subtotal < minOrder) bad('الحد الأدنى للطلب هو ' + minOrder + ' ' + getSetting('currency_ar'));
  const phone = cleanPhone(body.phone);
  const { discount, coupon } = couponDiscount(body.coupon_code, subtotal, user?.id, phone, lines);
  let pointsUsed = 0, pointsDiscount = 0;
  if (user && num(body.points_to_use) > 0) {
    pointsUsed = Math.min(Math.floor(num(body.points_to_use)), user.points);
    pointsDiscount = round2(Math.min(pointsUsed * num(getSetting('point_value_egp'), 1), Math.max(0, subtotal - discount)));
    pointsUsed = Math.ceil(pointsDiscount / Math.max(0.01, num(getSetting('point_value_egp'), 1)));
  }
  const tax = round2((subtotal - discount - pointsDiscount) * num(getSetting('tax_percent'), 0) / 100);
  const pm = db.prepare('SELECT * FROM payment_methods WHERE code=? AND is_enabled=1').get(str(body.payment_method, 60));
  if (!pm) bad('طريقة الدفع غير متاحة');
  if (pm.type === 'gateway' && !capabilities().gateway)
    bad('الدفع بالبطاقة غير مفعّل بعد لعدم ربط بوابة دفع معتمدة، اختر طريقة أخرى');
  const paymentFee = round2(pm.fee || 0);
  const total = round2(subtotal - discount - pointsDiscount + deliveryFee + tax + paymentFee);
  return { branch, fulfillment, lines, subtotal, discount, coupon, pointsUsed, pointsDiscount, deliveryFee, tax, pm, paymentFee, total, zone };
}
R('POST', '/api/checkout/quote', (req, res, { body, send }) => {
  const q = quoteOrder(body, sessionUser(req));
  send({ subtotal: q.subtotal, discount: q.discount, points_discount: q.pointsDiscount, points_used: q.pointsUsed,
    delivery_fee: q.deliveryFee, tax: q.tax, payment_fee: q.paymentFee, total: q.total, lines: q.lines });
});
R('POST', '/api/orders', (req, res, { body, send }) => {
  if (!rateLimit('order:' + req.socket.remoteAddress, 30, 3600e3)) throw new ApiError(429, 'طلبات كثيرة في وقت قصير');
  const user = sessionUser(req);
  const name = str(body.customer_name, 120), phone = cleanPhone(body.phone);
  if (!name || phone.length < 8) bad('أدخل الاسم ورقم هاتف صحيح');
  const q = quoteOrder(body, user);
  if (q.fulfillment === 'delivery' && !str(body.address, 500)) bad('أدخل عنوان التوصيل');
  if (q.pm.requires_proof && !str(body.payment_proof, 200)) bad('ارفع إثبات الدفع لإتمام الطلب بهذه الطريقة');
  const channel = body.channel === 'whatsapp' ? 'whatsapp' : 'web';
  if (channel === 'whatsapp' && !cleanPhone(getSetting('whatsapp')))
    bad('رقم واتساب المطعم غير مضبوط بعد من لوحة الإدارة');
  const id = uid();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let code; do { code = 'R-' + stamp + '-' + crypto.randomInt(1000, 10000); }
  while (db.prepare('SELECT 1 FROM orders WHERE code=?').get(code));
  const invoiceNo = 'INV-' + stamp + '-' + code.slice(-4);
  const scheduled = getSetting('allow_scheduling') && body.scheduled_at ? str(body.scheduled_at, 40) : null;
  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO orders(id,code,invoice_no,user_id,branch_id,customer_name,phone,email,fulfillment,address,lat,lng,scheduled_at,channel,
      status,payment_method,payment_status,payment_proof,subtotal,discount,coupon_code,points_used,points_discount,delivery_fee,tax,payment_fee,total,notes,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, code, invoiceNo, user?.id || null, q.branch.id, name, phone,
      str(body.email, 160), q.fulfillment, str(body.address, 500),
      body.lat === '' || body.lat == null ? null : num(body.lat), body.lng === '' || body.lng == null ? null : num(body.lng),
      scheduled, channel, 'new', q.pm.code, q.pm.requires_proof ? 'proof_submitted' : 'unpaid', str(body.payment_proof, 200),
      q.subtotal, q.discount, q.coupon?.code || '', q.pointsUsed, q.pointsDiscount, q.deliveryFee, q.tax, q.paymentFee, q.total,
      str(body.notes, 600), now(), now());
    const insI = db.prepare('INSERT INTO order_items(id,order_id,product_id,name_ar,name_en,unit_price,qty,options,removed,notes,line_total) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    for (const l of q.lines) {
      insI.run(uid(), id, l.product_id, l.name_ar, l.name_en, l.unit_price, l.qty, JSON.stringify(l.options), l.removed, l.notes, l.line_total);
      if (l.track_stock) db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(l.qty, l.product_id);
    }
    db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), id, 'new', channel === 'whatsapp' ? 'أُنشئ الطلب وبانتظار تأكيد المطعم بعد استلام رسالة واتساب' : 'تم استلام الطلب', user?.id || '', now());
    db.prepare('INSERT INTO payments(id,order_id,method,amount,status,proof,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(uid(), id, q.pm.code, q.total, q.pm.requires_proof ? 'proof_submitted' : 'unpaid', str(body.payment_proof, 200), now(), now());
    if (q.coupon) db.prepare('INSERT INTO coupon_usages(id,coupon_id,user_id,order_id,phone,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), q.coupon.id, user?.id || '', id, phone, now());
    if (user && q.pointsUsed) {
      db.prepare('UPDATE users SET points=points-? WHERE id=?').run(q.pointsUsed, user.id);
      db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
        .run(uid(), user.id, id, -q.pointsUsed, 'استبدال نقاط في طلب ' + code, now());
    }
    if (user) db.prepare('UPDATE carts SET items=? WHERE user_id=?').run('[]', user.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  notifyStaff('طلب جديد ' + code, name + ' — ' + q.total + ' ' + getSetting('currency_ar'), '#/admin/orders');
  if (user) notify(user.id, '', 'تم استلام طلبك ' + code, 'سنعلمك عند تأكيده وتغيّر حالته', '#/track?code=' + code);
  audit(user?.id || '', 'order.create', 'order', id, code, req.socket.remoteAddress);
  const waNumber = cleanPhone(getSetting('whatsapp')).replace(/^\+/, '');
  send({
    ok: true, order: orderRow(order),
    whatsapp_url: channel === 'whatsapp' && waNumber
      ? 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(whatsappMessage(order)) : null,
    message: channel === 'whatsapp'
      ? 'تم تسجيل طلبك بحالة «جديد». فتح واتساب لا يعني التأكيد؛ سيؤكده المطعم بعد استلام رسالتك.'
      : 'تم استلام طلبك، وسيؤكده المطعم قريبًا.',
  });
});
R('GET', '/api/orders/track', (req, res, { query, send }) => {
  const code = str(query.code, 40), phone = cleanPhone(query.phone);
  const o = db.prepare('SELECT * FROM orders WHERE code=?').get(code);
  const user = sessionUser(req);
  if (!o || !(o.phone === phone || (user && (o.user_id === user.id || isStaff(user)))))
    throw new ApiError(404, 'لم نجد طلبًا بهذا الرقم ورقم الهاتف');
  send({ order: orderRow(o) });
});
R('POST', '/api/orders/:id/reorder', (req, res, { params, send }) => {
  const u = requireUser(req);
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(params.id, u.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)
    .filter(i => { const p = db.prepare('SELECT is_available FROM products WHERE id=?').get(i.product_id); return p && p.is_available; })
    .map(i => ({ product_id: i.product_id, qty: i.qty, option_ids: JSON.parse(i.options || '[]').map(x => x.id), removed: i.removed, notes: i.notes }));
  send({ items });
});
R('POST', '/api/reviews', (req, res, { body, send }) => {
  const u = requireUser(req);
  const rating = Math.floor(num(body.rating));
  if (rating < 1 || rating > 5) bad('اختر تقييمًا من 1 إلى 5');
  const order = db.prepare("SELECT * FROM orders WHERE id=? AND user_id=? AND status='delivered'").get(str(body.order_id, 80), u.id);
  if (!order) bad('يمكن التقييم فقط بعد تسليم طلبك');
  const item = db.prepare('SELECT 1 FROM order_items WHERE order_id=? AND product_id=?').get(order.id, str(body.product_id, 80));
  if (!item) bad('هذا المنتج لم يكن في طلبك');
  const status = getSetting('reviews_auto_approve') ? 'approved' : 'pending';
  try {
    db.prepare('INSERT INTO reviews(id,user_id,order_id,product_id,rating,comment,image,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(uid(), u.id, order.id, str(body.product_id, 80), rating, str(body.comment, 1000), str(body.image, 300), status, now());
  } catch { bad('قيّمت هذا المنتج في هذا الطلب من قبل'); }
  send({ ok: true, status, message: status === 'approved' ? 'شكرًا، نُشر تقييمك' : 'شكرًا، تقييمك بانتظار مراجعة الإدارة' });
});
/* رفع الصور: عامة للمنتجات والشعار، وخاصة لإثباتات الدفع */
R('POST', '/api/upload', (req, res, { body, send }) => {
  const data = String(body.data || '');
  const m = data.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) bad('ارفع صورة بصيغة PNG أو JPG أو WEBP أو GIF');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) bad('حجم الصورة أكبر من 5 ميجا');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '.' + ext;
  if (body.private) {
    fs.writeFileSync(path.join(DATA, 'private', name), buf);
    return send({ ok: true, file: name });
  }
  const user = sessionUser(req);
  if (!user || !isStaff(user)) throw new ApiError(403, 'رفع الصور العامة للإدارة فقط');
  fs.writeFileSync(path.join(DATA, 'uploads', name), buf);
  send({ ok: true, url: '/uploads/' + name });
});
R('POST', '/api/payments/webhook/:provider', (req, res, { params, body, send }) => {
  const secret = process.env.GATEWAY_WEBHOOK_SECRET;
  if (!secret || !capabilities().gateway)
    throw new ApiError(501, 'بوابة الدفع غير مربوطة بعد بمفاتيحها الحقيقية');
  const sig = String(req.headers['x-webhook-signature'] || '');
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');
  if (!sig || !crypto.timingSafeEqual(Buffer.from(sig.padEnd(expected.length).slice(0, expected.length)), Buffer.from(expected)))
    throw new ApiError(401, 'توقيع غير صالح');
  const order = db.prepare('SELECT * FROM orders WHERE code=?').get(str(body.order_code, 40));
  if (!order) throw new ApiError(404, 'الطلب غير موجود');
  const paid = body.status === 'paid' || body.status === 'success';
  db.prepare('UPDATE orders SET payment_status=?, updated_at=? WHERE id=?').run(paid ? 'paid' : 'failed', now(), order.id);
  db.prepare('UPDATE payments SET status=?, reference=?, updated_at=? WHERE order_id=?')
    .run(paid ? 'paid' : 'failed', str(body.reference, 120), now(), order.id);
  audit('', 'payment.webhook', 'order', order.id, params.provider + ':' + body.status, req.socket.remoteAddress);
  send({ ok: true });
});

/* ---------------- Admin ---------------- */
function scopedOrderFilter(user) {
  const perms = userPermissions(user.id);
  if (perms.has('orders.view')) return { where: '1=1', args: [] };
  if (perms.has('kitchen.view')) return { where: "status IN ('confirmed','preparing','ready')", args: [] };
  if (perms.has('delivery.view')) return { where: "assigned_to=? AND status IN ('ready','out_for_delivery','delivered')", args: [user.id] };
  return null;
}
R('GET', '/api/admin/dashboard', (req, res, { send }) => {
  requirePerm(req, 'dashboard.view');
  const one = sql => db.prepare(sql).get();
  const sales = one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE status NOT IN ('cancelled')");
  const today = one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE date(created_at)=date('now') AND status<>'cancelled'");
  const series = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const r = db.prepare("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE date(created_at)=? AND status<>'cancelled'").get(d);
    series.push({ date: d, sales: round2(r.s), orders: r.c });
  }
  send({
    total_sales: round2(sales.s), total_orders: sales.c,
    today_sales: round2(today.s), today_orders: today.c,
    new_orders: one("SELECT COUNT(*) c FROM orders WHERE status='new'").c,
    completed_orders: one("SELECT COUNT(*) c FROM orders WHERE status='delivered'").c,
    cancelled_orders: one("SELECT COUNT(*) c FROM orders WHERE status='cancelled'").c,
    avg_order: sales.c ? round2(sales.s / sales.c) : 0,
    customers: one("SELECT COUNT(DISTINCT u.id) c FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.slug='customer' AND u.deleted_at IS NULL").c,
    week_sales: round2(one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE created_at>=datetime('now','-7 days') AND status<>'cancelled'").s),
    month_sales: round2(one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE created_at>=datetime('now','-30 days') AND status<>'cancelled'").s),
    series,
    top_products: db.prepare(`SELECT oi.name_ar, oi.name_en, SUM(oi.qty) qty, SUM(oi.line_total) revenue FROM order_items oi
      JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' GROUP BY oi.product_id ORDER BY qty DESC LIMIT 8`).all(),
    recent_orders: db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8').all().map(o => orderRow(o, false)),
    low_stock: db.prepare('SELECT id,name_ar,name_en,stock FROM products WHERE track_stock=1 AND stock<=5 AND is_available=1').all(),
    pending_reviews: one("SELECT COUNT(*) c FROM reviews WHERE status='pending'").c,
    pending_payments: one("SELECT COUNT(*) c FROM orders WHERE payment_status='proof_submitted'").c,
  });
});
R('GET', '/api/admin/orders', (req, res, { query, send }) => {
  const user = requireUser(req);
  const scope = scopedOrderFilter(user);
  if (!scope) throw new ApiError(403, 'ليس لديك صلاحية عرض الطلبات');
  let rows = db.prepare('SELECT * FROM orders WHERE ' + scope.where + ' ORDER BY created_at DESC LIMIT 500').all(...scope.args);
  if (query.status) rows = rows.filter(o => o.status === query.status);
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(o => (o.code + ' ' + o.customer_name + ' ' + o.phone).toLowerCase().includes(t)); }
  if (query.from) rows = rows.filter(o => o.created_at >= query.from);
  if (query.to) rows = rows.filter(o => o.created_at <= query.to + 'T23:59:59');
  if (query.branch) rows = rows.filter(o => o.branch_id === query.branch);
  send({ orders: rows.map(o => orderRow(o)) });
});
R('GET', '/api/admin/orders/:id', (req, res, { params, send }) => {
  const user = requireUser(req);
  const scope = scopedOrderFilter(user);
  if (!scope) throw new ApiError(403, 'ليس لديك صلاحية عرض الطلبات');
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND ' + scope.where).get(params.id, ...scope.args);
  if (!o) throw new ApiError(404, 'الطلب غير موجود أو خارج نطاق صلاحيتك');
  send({ order: orderRow(o) });
});
R('PATCH', '/api/admin/orders/:id', (req, res, { params, body, send }) => {
  const user = requireUser(req);
  const perms = userPermissions(user.id);
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  const sets = [], args = [];
  if (body.status && body.status !== o.status) {
    if (!ORDER_STATUSES.includes(body.status)) bad('حالة غير صالحة');
    const kitchenOnly = !perms.has('orders.manage') && perms.has('kitchen.update');
    const deliveryOnly = !perms.has('orders.manage') && perms.has('delivery.update');
    if (kitchenOnly && !['preparing', 'ready'].includes(body.status)) throw new ApiError(403, 'المطبخ يحدّث حالتي التحضير والجاهزية فقط');
    if (deliveryOnly && (o.assigned_to !== user.id || !['out_for_delivery', 'delivered'].includes(body.status)))
      throw new ApiError(403, 'يمكنك تحديث طلبات التوصيل المسندة إليك فقط');
    if (!perms.has('orders.manage') && !kitchenOnly && !deliveryOnly) throw new ApiError(403, 'ليس لديك صلاحية تغيير حالة الطلب');
    if (o.status === 'delivered' || o.status === 'cancelled') bad('هذا الطلب منتهٍ ولا يمكن تغيير حالته');
    if (body.status === 'cancelled') {
      if (!str(body.cancel_reason, 300)) bad('اكتب سبب الإلغاء');
      sets.push('cancel_reason=?'); args.push(str(body.cancel_reason, 300));
      for (const i of db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)) {
        const p = db.prepare('SELECT track_stock FROM products WHERE id=?').get(i.product_id);
        if (p?.track_stock) db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(i.qty, i.product_id);
      }
      if (o.user_id && o.points_used) {
        db.prepare('UPDATE users SET points=points+? WHERE id=?').run(o.points_used, o.user_id);
        db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
          .run(uid(), o.user_id, o.id, o.points_used, 'إرجاع نقاط طلب ملغي ' + o.code, now());
      }
      if (o.coupon_code) db.prepare('DELETE FROM coupon_usages WHERE order_id=?').run(o.id);
    }
    if (body.status === 'delivered' && o.user_id) {
      const earn = Math.floor(o.total * num(getSetting('points_per_egp'), 0));
      if (earn > 0 && !db.prepare("SELECT 1 FROM loyalty_transactions WHERE order_id=? AND points>0").get(o.id)) {
        db.prepare('UPDATE users SET points=points+? WHERE id=?').run(earn, o.user_id);
        db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
          .run(uid(), o.user_id, o.id, earn, 'نقاط طلب ' + o.code, now());
      }
      if (o.payment_method.startsWith('cash')) { sets.push("payment_status='paid'"); }
    }
    sets.push('status=?'); args.push(body.status);
    db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), o.id, body.status, str(body.note, 300), user.id, now());
    if (o.user_id) notify(o.user_id, '', 'تحديث طلبك ' + o.code, 'الحالة الآن: ' + STATUS_AR[body.status], '#/track?code=' + o.code);
    if (body.status === 'cancelled') notifyStaff('أُلغي طلب ' + o.code, str(body.cancel_reason, 300), '#/admin/orders');
  }
  if (body.assigned_to !== undefined) {
    if (!perms.has('orders.assign')) throw new ApiError(403, 'ليس لديك صلاحية إسناد الطلبات');
    sets.push('assigned_to=?'); args.push(str(body.assigned_to, 80));
    if (body.assigned_to) notify(str(body.assigned_to, 80), '', 'أُسند إليك طلب ' + o.code, o.customer_name + ' — ' + o.address, '#/admin/orders');
  }
  if (body.internal_notes !== undefined) {
    if (!perms.has('orders.manage')) throw new ApiError(403, 'ليس لديك صلاحية الملاحظات الداخلية');
    sets.push('internal_notes=?'); args.push(str(body.internal_notes, 1000));
  }
  if (body.payment_status !== undefined) {
    if (!perms.has('payments.manage')) throw new ApiError(403, 'ليس لديك صلاحية إدارة المدفوعات');
    if (!['unpaid', 'proof_submitted', 'paid', 'failed', 'refunded'].includes(body.payment_status)) bad('حالة دفع غير صالحة');
    sets.push('payment_status=?'); args.push(body.payment_status);
    db.prepare('UPDATE payments SET status=?, updated_at=? WHERE order_id=?').run(body.payment_status, now(), o.id);
  }
  if (sets.length) {
    db.prepare('UPDATE orders SET ' + sets.join(',') + ', updated_at=? WHERE id=?').run(...args, now(), o.id);
    audit(user.id, 'order.update', 'order', o.id, JSON.stringify(body).slice(0, 500), req.socket.remoteAddress);
  }
  send({ ok: true, order: orderRow(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id)) });
});
R('GET', '/api/admin/proof/:file', (req, res, { params }) => {
  requirePerm(req, 'payments.view');
  const name = path.basename(params.file);
  const file = path.join(DATA, 'private', name);
  if (!fs.existsSync(file)) throw new ApiError(404, 'الإثبات غير موجود');
  const ext = path.extname(name).slice(1).replace('jpg', 'jpeg');
  res.writeHead(200, { 'Content-Type': 'image/' + ext, 'Cache-Control': 'private, no-store' });
  fs.createReadStream(file).pipe(res);
});

/* Generic admin CRUD with backend permission checks */
function crud(pathBase, table, perm, fields, opts = {}) {
  R('GET', pathBase, (req, res, { send }) => {
    requirePerm(req, opts.viewPerm || perm);
    let rows = db.prepare('SELECT * FROM ' + table + (opts.order ? ' ORDER BY ' + opts.order : '')).all();
    if (opts.enrich) rows = rows.map(opts.enrich);
    send({ items: rows });
  });
  R('POST', pathBase, (req, res, { body, send }) => {
    const user = requirePerm(req, perm);
    const data = opts.prepare ? opts.prepare(body, null) : pickFields(body, fields);
    if (opts.validate) opts.validate(data, body);
    const id = uid();
    const cols = Object.keys(data);
    db.prepare('INSERT INTO ' + table + '(id' + (cols.length ? ',' + cols.join(',') : '') + ') VALUES(?' + cols.map(() => ',?').join('') + ')')
      .run(id, ...cols.map(c => data[c]));
    if (opts.after) opts.after(id, body);
    audit(user.id, table + '.create', table, id, '', req.socket.remoteAddress);
    send({ ok: true, id });
  });
  R('PUT', pathBase + '/:id', (req, res, { params, body, send }) => {
    const user = requirePerm(req, perm);
    const existing = db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(params.id);
    if (!existing) throw new ApiError(404, 'العنصر غير موجود');
    if (opts.guard) opts.guard(existing, body);
    const data = opts.prepare ? opts.prepare(body, existing) : pickFields(body, fields);
    if (opts.validate) opts.validate(data, body);
    const cols = Object.keys(data);
    if (cols.length) db.prepare('UPDATE ' + table + ' SET ' + cols.map(c => c + '=?').join(',') + ' WHERE id=?').run(...cols.map(c => data[c]), params.id);
    if (opts.after) opts.after(params.id, body);
    audit(user.id, table + '.update', table, params.id, '', req.socket.remoteAddress);
    send({ ok: true });
  });
  R('DELETE', pathBase + '/:id', (req, res, { params, send }) => {
    const user = requirePerm(req, perm);
    const existing = db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(params.id);
    if (!existing) throw new ApiError(404, 'العنصر غير موجود');
    if (opts.guardDelete) opts.guardDelete(existing);
    if (opts.beforeDelete) opts.beforeDelete(params.id);
    db.prepare('DELETE FROM ' + table + ' WHERE id=?').run(params.id);
    audit(user.id, table + '.delete', table, params.id, '', req.socket.remoteAddress);
    send({ ok: true });
  });
}
function pickFields(body, fields) {
  const out = {};
  for (const [name, type] of Object.entries(fields)) {
    if (body[name] === undefined) continue;
    out[name] = type === 'num' ? num(body[name]) : type === 'bool' ? bool(body[name]) : str(body[name], 2000);
  }
  return out;
}
crud('/api/admin/categories', 'categories', 'categories.manage',
  { slug: 'str', name_ar: 'str', name_en: 'str', icon: 'str', sort: 'num', is_active: 'bool' },
  { order: 'sort', viewPerm: 'products.view',
    validate: d => { if (!d.name_ar) bad('اسم التصنيف بالعربية مطلوب'); if (!d.slug) d.slug = 'cat-' + Date.now(); },
    guardDelete: c => { if (db.prepare('SELECT COUNT(*) n FROM products WHERE category_id=?').get(c.id).n) bad('لا يمكن حذف تصنيف فيه منتجات، انقلها أو عطّل التصنيف'); } });
crud('/api/admin/products', 'products', 'products.manage',
  { category_id: 'str', name_ar: 'str', name_en: 'str', desc_ar: 'str', desc_en: 'str', price: 'num', compare_price: 'num',
    cost_price: 'num', image: 'str', ingredients_ar: 'str', ingredients_en: 'str', removable_ar: 'str', prep_minutes: 'num',
    is_available: 'bool', is_featured: 'bool', is_bestseller: 'bool', is_new: 'bool', track_stock: 'bool', stock: 'num', sort: 'num' },
  { order: 'sort', viewPerm: 'products.view', enrich: p => productRow(p),
    prepare: (body, existing) => {
      const d = pickFields(body, { category_id: 'str', name_ar: 'str', name_en: 'str', desc_ar: 'str', desc_en: 'str', price: 'num',
        compare_price: 'num', cost_price: 'num', image: 'str', ingredients_ar: 'str', ingredients_en: 'str', removable_ar: 'str',
        prep_minutes: 'num', is_available: 'bool', is_featured: 'bool', is_bestseller: 'bool', is_new: 'bool',
        track_stock: 'bool', stock: 'num', sort: 'num' });
      if (!d.compare_price) d.compare_price = null;
      for (const k of ['name_en', 'desc_ar', 'desc_en', 'image', 'ingredients_ar', 'ingredients_en', 'removable_ar'])
        if (d[k] === undefined) d[k] = existing?.[k] || '';
      d.updated_at = now(); if (!existing) d.created_at = now();
      return d;
    },
    validate: d => { if (!d.name_ar || !(d.price >= 0)) bad('اسم المنتج وسعره مطلوبان');
      if (!db.prepare('SELECT 1 FROM categories WHERE id=?').get(d.category_id)) bad('اختر تصنيفًا صحيحًا'); },
    after: (id, body) => {
      if (Array.isArray(body.options)) {
        db.prepare('DELETE FROM product_options WHERE product_id=?').run(id);
        const ins = db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,?,?)');
        body.options.slice(0, 40).forEach((o, i) => { if (str(o.name_ar, 120))
          ins.run(uid(), id, o.kind === 'size' ? 'size' : 'extra', str(o.name_ar, 120), str(o.name_en, 120), num(o.price_delta), bool(o.is_default), i); });
      }
      if (Array.isArray(body.branch_ids)) {
        db.prepare('DELETE FROM product_branches WHERE product_id=?').run(id);
        const ins = db.prepare('INSERT OR IGNORE INTO product_branches(product_id,branch_id) VALUES(?,?)');
        for (const b of body.branch_ids) ins.run(id, str(b, 80));
      }
    },
    beforeDelete: id => { db.prepare('DELETE FROM product_options WHERE product_id=?').run(id);
      db.prepare('DELETE FROM product_branches WHERE product_id=?').run(id);
      db.prepare('DELETE FROM favorites WHERE product_id=?').run(id); } });
crud('/api/admin/coupons', 'coupons', 'coupons.manage',
  { code: 'str', name_ar: 'str', name_en: 'str', type: 'str', value: 'num', min_order: 'num', max_discount: 'num',
    starts_at: 'str', ends_at: 'str', usage_limit: 'num', per_user_limit: 'num', scope: 'str', scope_id: 'str', user_id: 'str', is_active: 'bool' },
  { enrich: c => ({ ...c, used: db.prepare('SELECT COUNT(*) n FROM coupon_usages WHERE coupon_id=?').get(c.id).n }),
    prepare: (body, existing) => { const d = pickFields(body, { code: 'str', name_ar: 'str', name_en: 'str', type: 'str', value: 'num',
      min_order: 'num', max_discount: 'num', starts_at: 'str', ends_at: 'str', usage_limit: 'num', per_user_limit: 'num',
      scope: 'str', scope_id: 'str', user_id: 'str', is_active: 'bool' });
      d.code = str(d.code, 60).toUpperCase(); if (!existing) d.created_at = now();
      if (!d.starts_at) d.starts_at = null; if (!d.ends_at) d.ends_at = null; return d; },
    validate: (d, body) => { if (!d.code || !(d.value > 0)) bad('كود الكوبون وقيمته مطلوبان');
      if (d.type === 'percent' && d.value > 100) bad('نسبة الخصم لا تتجاوز 100%'); } });
crud('/api/admin/branches', 'branches', 'branches.manage',
  { name_ar: 'str', name_en: 'str', address_ar: 'str', address_en: 'str', phone: 'str', lat: 'num', lng: 'num',
    hours_ar: 'str', hours_en: 'str', delivery_fee: 'num', min_order: 'num', eta_minutes: 'num',
    accepting_orders: 'bool', is_active: 'bool', sort: 'num' },
  { order: 'sort', viewPerm: 'orders.view',
    enrich: b => ({ ...b, zones: db.prepare('SELECT * FROM delivery_zones WHERE branch_id=?').all(b.id) }),
    prepare: (body, existing) => { const d = pickFields(body, { name_ar: 'str', name_en: 'str', address_ar: 'str', address_en: 'str',
      phone: 'str', hours_ar: 'str', hours_en: 'str', delivery_fee: 'num', min_order: 'num', eta_minutes: 'num',
      accepting_orders: 'bool', is_active: 'bool', sort: 'num' });
      d.lat = body.lat === '' || body.lat == null ? null : num(body.lat);
      d.lng = body.lng === '' || body.lng == null ? null : num(body.lng);
      if (!existing) d.created_at = now(); return d; },
    validate: d => { if (!d.name_ar) bad('اسم الفرع مطلوب'); },
    guardDelete: b => { if (db.prepare('SELECT COUNT(*) n FROM orders WHERE branch_id=?').get(b.id).n) bad('لا يمكن حذف فرع له طلبات، عطّله بدلًا من ذلك'); },
    beforeDelete: id => db.prepare('DELETE FROM delivery_zones WHERE branch_id=?').run(id) });
crud('/api/admin/zones', 'delivery_zones', 'branches.manage',
  { branch_id: 'str', name_ar: 'str', name_en: 'str', fee: 'num', min_order: 'num', eta_minutes: 'num', is_active: 'bool' },
  { validate: d => { if (!d.name_ar || !db.prepare('SELECT 1 FROM branches WHERE id=?').get(d.branch_id)) bad('اختر الفرع واسم المنطقة'); } });
crud('/api/admin/payment-methods', 'payment_methods', 'settings.manage',
  { code: 'str', name_ar: 'str', name_en: 'str', type: 'str', instructions_ar: 'str', instructions_en: 'str',
    fee: 'num', requires_proof: 'bool', is_enabled: 'bool', sort: 'num' },
  { order: 'sort', viewPerm: 'payments.view',
    validate: d => { if (!d.code || !d.name_ar) bad('كود واسم طريقة الدفع مطلوبان');
      if (d.type === 'gateway' && d.is_enabled && !capabilities().gateway)
        bad('لا يمكن تفعيل بوابة الدفع قبل ربط مفاتيحها الحقيقية في متغيرات الخادم'); },
    guardDelete: m => { if (db.prepare('SELECT COUNT(*) n FROM orders WHERE payment_method=?').get(m.code).n) bad('طريقة دفع مستخدمة في طلبات، عطّلها بدلًا من حذفها'); } });

R('GET', '/api/admin/customers', (req, res, { query, send }) => {
  requirePerm(req, 'customers.view');
  let rows = db.prepare(`SELECT u.* FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE r.slug='customer' AND u.deleted_at IS NULL ORDER BY u.created_at DESC`).all();
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(u => (u.name + ' ' + u.email + ' ' + u.phone).toLowerCase().includes(t)); }
  send({ customers: rows.map(u => {
    const agg = db.prepare("SELECT COUNT(*) c, COALESCE(SUM(total),0) s FROM orders WHERE user_id=? AND status<>'cancelled'").get(u.id);
    return { ...publicUser(u), admin_notes: u.admin_notes, orders_count: agg.c, total_spent: round2(agg.s),
      addresses: db.prepare('SELECT * FROM addresses WHERE user_id=?').all(u.id) };
  }) });
});
R('GET', '/api/admin/customers/:id', (req, res, { params, send }) => {
  requirePerm(req, 'customers.view');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'العميل غير موجود');
  send({ customer: { ...publicUser(u), admin_notes: u.admin_notes,
    addresses: db.prepare('SELECT * FROM addresses WHERE user_id=?').all(u.id),
    orders: db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC').all(u.id).map(o => orderRow(o, false)) } });
});
R('PATCH', '/api/admin/customers/:id', (req, res, { params, body, send }) => {
  const actor = requirePerm(req, 'customers.manage');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'العميل غير موجود');
  if (body.is_active !== undefined) db.prepare('UPDATE users SET is_active=? WHERE id=?').run(bool(body.is_active), u.id);
  if (body.admin_notes !== undefined) db.prepare('UPDATE users SET admin_notes=? WHERE id=?').run(str(body.admin_notes, 1000), u.id);
  if (body.points_delta !== undefined && num(body.points_delta)) {
    db.prepare('UPDATE users SET points=MAX(0, points+?) WHERE id=?').run(Math.floor(num(body.points_delta)), u.id);
    db.prepare('INSERT INTO loyalty_transactions(id,user_id,points,reason,created_at) VALUES(?,?,?,?,?)')
      .run(uid(), u.id, Math.floor(num(body.points_delta)), 'تعديل إداري', now());
  }
  audit(actor.id, 'customer.update', 'user', u.id, JSON.stringify(body).slice(0, 300), req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/staff', (req, res, { send }) => {
  requirePerm(req, 'staff.view');
  const rows = db.prepare(`SELECT DISTINCT u.* FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE r.slug<>'customer' AND u.deleted_at IS NULL ORDER BY u.created_at`).all();
  send({ staff: rows.map(u => ({ ...publicUser(u),
    activity_count: db.prepare('SELECT COUNT(*) c FROM audit_logs WHERE user_id=?').get(u.id).c,
    handled_orders: db.prepare('SELECT COUNT(DISTINCT order_id) c FROM order_history WHERE actor_id=?').get(u.id).c })) });
});
R('POST', '/api/admin/staff', (req, res, { body, send }) => {
  const actor = requirePerm(req, 'staff.manage');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || String(body.password || '').length < 8) bad('أدخل الاسم والبريد وكلمة مرور 8 أحرف على الأقل');
  if (db.prepare('SELECT 1 FROM users WHERE email=? AND deleted_at IS NULL').get(email)) bad('البريد مسجل من قبل');
  if (phone && db.prepare('SELECT 1 FROM users WHERE phone=? AND deleted_at IS NULL').get(phone)) bad('الهاتف مسجل من قبل');
  const roleIds = Array.isArray(body.role_ids) ? body.role_ids.map(String) : [];
  if (!roleIds.length) bad('اختر رتبة واحدة على الأقل');
  const actorPerms = userPermissions(actor.id);
  for (const rid of roleIds) {
    const role = db.prepare('SELECT * FROM roles WHERE id=?').get(rid);
    if (!role) bad('رتبة غير صالحة');
    if (role.slug === 'super_admin' && !actorPerms.has('roles.manage')) throw new ApiError(403, 'إنشاء مشرف عام يحتاج صلاحية إدارة الرتب');
  }
  const id = uid();
  db.prepare('INSERT INTO users(id,name,email,phone,password_hash,email_verified,created_at) VALUES(?,?,?,?,?,1,?)')
    .run(id, name, email, phone || null, hashPassword(body.password), now());
  for (const rid of roleIds) db.prepare('INSERT OR IGNORE INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, rid);
  if (Array.isArray(body.permissions)) for (const p of body.permissions)
    if (PERMS.some(x => x[0] === p.key)) db.prepare('INSERT OR REPLACE INTO user_permissions(user_id,permission_key,effect) VALUES(?,?,?)')
      .run(id, p.key, p.effect === 'deny' ? 'deny' : 'grant');
  audit(actor.id, 'staff.create', 'user', id, name, req.socket.remoteAddress);
  send({ ok: true, id });
});
R('PUT', '/api/admin/staff/:id', (req, res, { params, body, send }) => {
  const actor = requirePerm(req, 'staff.manage');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'الموظف غير موجود');
  if (body.name) db.prepare('UPDATE users SET name=? WHERE id=?').run(str(body.name, 120), u.id);
  if (body.phone !== undefined) db.prepare('UPDATE users SET phone=? WHERE id=?').run(cleanPhone(body.phone) || null, u.id);
  if (body.is_active !== undefined) {
    if (u.id === actor.id && !body.is_active) bad('لا يمكنك تعطيل حسابك بنفسك');
    db.prepare('UPDATE users SET is_active=? WHERE id=?').run(bool(body.is_active), u.id);
  }
  if (body.password) {
    if (String(body.password).length < 8) bad('كلمة المرور 8 أحرف على الأقل');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(body.password), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  }
  if (Array.isArray(body.role_ids)) {
    if (!body.role_ids.length) bad('اختر رتبة واحدة على الأقل');
    const wasSuper = userRoles(u.id).some(r => r.slug === 'super_admin');
    const superRole = db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
    if (wasSuper && !body.role_ids.includes(superRole.id)) {
      const count = db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(superRole.id).c;
      if (count <= 1) bad('لا يمكن إزالة آخر مشرف عام في النظام');
    }
    db.prepare('DELETE FROM user_roles WHERE user_id=?').run(u.id);
    for (const rid of body.role_ids) db.prepare('INSERT OR IGNORE INTO user_roles(user_id,role_id) VALUES(?,?)').run(u.id, String(rid));
  }
  if (Array.isArray(body.permissions)) {
    db.prepare('DELETE FROM user_permissions WHERE user_id=?').run(u.id);
    for (const p of body.permissions)
      if (PERMS.some(x => x[0] === p.key)) db.prepare('INSERT OR REPLACE INTO user_permissions(user_id,permission_key,effect) VALUES(?,?,?)')
        .run(u.id, p.key, p.effect === 'deny' ? 'deny' : 'grant');
  }
  audit(actor.id, 'staff.update', 'user', u.id, '', req.socket.remoteAddress);
  send({ ok: true });
});
R('DELETE', '/api/admin/staff/:id', (req, res, { params, send }) => {
  const actor = requirePerm(req, 'staff.manage');
  if (params.id === actor.id) bad('لا يمكنك حذف حسابك بنفسك');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'الموظف غير موجود');
  if (userRoles(u.id).some(r => r.slug === 'super_admin')) {
    const superRole = db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
    if (db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(superRole.id).c <= 1) bad('لا يمكن حذف آخر مشرف عام');
  }
  db.prepare("UPDATE users SET deleted_at=?, is_active=0, email=NULL, phone=NULL WHERE id=?").run(now(), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(actor.id, 'staff.delete', 'user', u.id, u.name, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/roles', (req, res, { send }) => {
  requirePerm(req, 'roles.manage');
  send({
    permissions: PERMS.map(p => ({ key: p[0], name_ar: p[1], name_en: p[2], grp: p[3] })),
    roles: db.prepare('SELECT * FROM roles ORDER BY created_at').all().map(r => ({
      ...r, is_system: !!r.is_system,
      permissions: db.prepare('SELECT permission_key FROM role_permissions WHERE role_id=?').all(r.id).map(x => x.permission_key),
      users_count: db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(r.id).c })),
  });
});
R('POST', '/api/admin/roles', (req, res, { body, send }) => {
  const actor = requirePerm(req, 'roles.manage');
  const slug = str(body.slug, 60).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!slug || !str(body.name_ar, 80)) bad('أدخل اسم الرتبة ومعرّفها الإنجليزي');
  if (db.prepare('SELECT 1 FROM roles WHERE slug=?').get(slug)) bad('هذا المعرّف مستخدم من قبل');
  const id = uid();
  db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,0,?)')
    .run(id, slug, str(body.name_ar, 80), str(body.name_en, 80), now());
  const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
  for (const k of (body.permissions || [])) if (PERMS.some(p => p[0] === k)) ins.run(id, k);
  audit(actor.id, 'role.create', 'role', id, slug, req.socket.remoteAddress);
  send({ ok: true, id });
});
R('PUT', '/api/admin/roles/:id', (req, res, { params, body, send }) => {
  const actor = requirePerm(req, 'roles.manage');
  const role = db.prepare('SELECT * FROM roles WHERE id=?').get(params.id);
  if (!role) throw new ApiError(404, 'الرتبة غير موجودة');
  if (body.name_ar) db.prepare('UPDATE roles SET name_ar=?, name_en=? WHERE id=?').run(str(body.name_ar, 80), str(body.name_en, 80), role.id);
  if (Array.isArray(body.permissions) && role.slug !== 'super_admin') {
    db.prepare('DELETE FROM role_permissions WHERE role_id=?').run(role.id);
    const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
    for (const k of body.permissions) if (PERMS.some(p => p[0] === k)) ins.run(role.id, k);
  }
  audit(actor.id, 'role.update', 'role', role.id, role.slug, req.socket.remoteAddress);
  send({ ok: true });
});
R('DELETE', '/api/admin/roles/:id', (req, res, { params, send }) => {
  const actor = requirePerm(req, 'roles.manage');
  const role = db.prepare('SELECT * FROM roles WHERE id=?').get(params.id);
  if (!role) throw new ApiError(404, 'الرتبة غير موجودة');
  if (role.is_system) bad('لا يمكن حذف الرتب الأساسية، عدّل صلاحياتها بدلًا من ذلك');
  if (db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(role.id).c) bad('الرتبة مسندة لموظفين، انقلهم أولًا');
  db.prepare('DELETE FROM role_permissions WHERE role_id=?').run(role.id);
  db.prepare('DELETE FROM roles WHERE id=?').run(role.id);
  audit(actor.id, 'role.delete', 'role', role.id, role.slug, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/reviews', (req, res, { query, send }) => {
  requirePerm(req, 'reviews.moderate');
  let rows = db.prepare(`SELECT r.*, u.name user_name, p.name_ar product_ar, o.code order_code FROM reviews r
    JOIN users u ON u.id=r.user_id JOIN products p ON p.id=r.product_id JOIN orders o ON o.id=r.order_id
    ORDER BY r.created_at DESC LIMIT 300`).all();
  if (query.status) rows = rows.filter(r => r.status === query.status);
  send({ reviews: rows });
});
R('PATCH', '/api/admin/reviews/:id', (req, res, { params, body, send }) => {
  const actor = requirePerm(req, 'reviews.moderate');
  if (!['approved', 'hidden', 'pending'].includes(body.status)) bad('حالة غير صالحة');
  db.prepare('UPDATE reviews SET status=? WHERE id=?').run(body.status, params.id);
  audit(actor.id, 'review.moderate', 'review', params.id, body.status, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/payments', (req, res, { send }) => {
  requirePerm(req, 'payments.view');
  send({ payments: db.prepare(`SELECT p.*, o.code order_code, o.customer_name, o.phone FROM payments p
    JOIN orders o ON o.id=p.order_id ORDER BY p.created_at DESC LIMIT 300`).all() });
});
R('GET', '/api/admin/reports', (req, res, { query, send }) => {
  requirePerm(req, 'reports.view');
  const from = str(query.from, 20) || '2000-01-01', to = (str(query.to, 20) || '2999-12-31') + 'T23:59:59';
  const orders = db.prepare('SELECT * FROM orders WHERE created_at>=? AND created_at<=?').all(from, to);
  const valid = orders.filter(o => o.status !== 'cancelled');
  const byDay = {};
  for (const o of valid) { const d = o.created_at.slice(0, 10); byDay[d] = byDay[d] || { date: d, sales: 0, orders: 0 }; byDay[d].sales += o.total; byDay[d].orders++; }
  const items = db.prepare(`SELECT oi.*, p.cost_price FROM order_items oi JOIN orders o ON o.id=oi.order_id
    LEFT JOIN products p ON p.id=oi.product_id WHERE o.created_at>=? AND o.created_at<=? AND o.status<>'cancelled'`).all(from, to);
  const cost = items.reduce((s, i) => s + (i.cost_price || 0) * i.qty, 0);
  const revenue = valid.reduce((s, o) => s + o.total, 0);
  const group = (arr, key) => { const m = {}; for (const x of arr) { const k = x[key] || '—'; m[k] = m[k] || { key: k, orders: 0, total: 0 }; m[k].orders++; m[k].total += x.total; } return Object.values(m); };
  const prodMap = {};
  for (const i of items) { prodMap[i.product_id] = prodMap[i.product_id] || { name_ar: i.name_ar, name_en: i.name_en, qty: 0, revenue: 0 }; prodMap[i.product_id].qty += i.qty; prodMap[i.product_id].revenue += i.line_total; }
  const custMap = {};
  for (const o of valid) { const k = o.phone; custMap[k] = custMap[k] || { name: o.customer_name, phone: o.phone, orders: 0, total: 0 }; custMap[k].orders++; custMap[k].total += o.total; }
  send({
    from, to: to.slice(0, 10),
    summary: { revenue: round2(revenue), orders: valid.length, cancelled: orders.length - valid.length,
      avg_order: valid.length ? round2(revenue / valid.length) : 0,
      discounts: round2(valid.reduce((s, o) => s + o.discount + o.points_discount, 0)),
      delivery_fees: round2(valid.reduce((s, o) => s + o.delivery_fee, 0)),
      tax: round2(valid.reduce((s, o) => s + o.tax, 0)),
      cost: round2(cost), profit: round2(revenue - cost) },
    by_day: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    by_payment: group(valid, 'payment_method'), by_status: group(orders, 'status'), by_channel: group(valid, 'channel'),
    top_products: Object.values(prodMap).sort((a, b) => b.qty - a.qty).slice(0, 15),
    top_customers: Object.values(custMap).sort((a, b) => b.total - a.total).slice(0, 15),
    staff_activity: db.prepare(`SELECT u.name, COUNT(DISTINCT h.order_id) orders_handled, COUNT(*) actions
      FROM order_history h JOIN users u ON u.id=h.actor_id WHERE h.created_at>=? AND h.created_at<=?
      GROUP BY h.actor_id ORDER BY actions DESC`).all(from, to),
  });
});
function csvEscape(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
R('GET', '/api/admin/export/:kind', (req, res, { params, query }) => {
  requirePerm(req, 'reports.export');
  let header, rows, filename;
  if (params.kind === 'orders') {
    header = ['رقم الطلب', 'الفاتورة', 'العميل', 'الهاتف', 'الحالة', 'الدفع', 'حالة الدفع', 'الفرعي', 'الخصم', 'التوصيل', 'الضريبة', 'الإجمالي', 'التاريخ'];
    rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all()
      .map(o => [o.code, o.invoice_no, o.customer_name, o.phone, STATUS_AR[o.status], o.payment_method, o.payment_status, o.subtotal, o.discount, o.delivery_fee, o.tax, o.total, o.created_at]);
    filename = 'orders.csv';
  } else if (params.kind === 'products') {
    header = ['الاسم عربي', 'الاسم إنجليزي', 'التصنيف', 'السعر', 'قبل الخصم', 'التكلفة', 'متاح', 'المخزون'];
    rows = db.prepare('SELECT p.*, c.name_ar cat FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.sort').all()
      .map(p => [p.name_ar, p.name_en, p.cat, p.price, p.compare_price || '', p.cost_price, p.is_available ? 'نعم' : 'لا', p.track_stock ? p.stock : '']);
    filename = 'products.csv';
  } else if (params.kind === 'customers') {
    header = ['الاسم', 'البريد', 'الهاتف', 'النقاط', 'تاريخ التسجيل'];
    rows = db.prepare(`SELECT u.* FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
      WHERE r.slug='customer' AND u.deleted_at IS NULL`).all().map(u => [u.name, u.email, u.phone, u.points, u.created_at]);
    filename = 'customers.csv';
  } else throw new ApiError(404, 'نوع تصدير غير معروف');
  const csv = '﻿' + [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + filename + '"' });
  res.end(csv);
});
R('GET', '/api/admin/products-export', (req, res, { send }) => {
  requirePerm(req, 'products.manage');
  send({ categories: db.prepare('SELECT * FROM categories').all(),
    products: db.prepare('SELECT * FROM products').all().map(p => productRow(p)) });
});
R('POST', '/api/admin/products-import', (req, res, { body, send }) => {
  const actor = requirePerm(req, 'products.manage');
  if (!Array.isArray(body.products)) bad('أرسل قائمة منتجات بصيغة JSON');
  let imported = 0;
  for (const p of body.products.slice(0, 500)) {
    if (!str(p.name_ar, 160) || !(num(p.price) >= 0)) continue;
    let cat = db.prepare('SELECT id FROM categories WHERE id=? OR slug=?').get(str(p.category_id, 80), str(p.category_slug, 80));
    if (!cat) cat = db.prepare('SELECT id FROM categories ORDER BY sort LIMIT 1').get();
    if (!cat) bad('أنشئ تصنيفًا واحدًا على الأقل قبل الاستيراد');
    const id = uid();
    db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,compare_price,cost_price,image,ingredients_ar,removable_ar,prep_minutes,is_available,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(id, cat.id, str(p.name_ar, 160), str(p.name_en, 160), str(p.desc_ar, 1000),
      str(p.desc_en, 1000), num(p.price), p.compare_price ? num(p.compare_price) : null, num(p.cost_price), str(p.image, 500),
      str(p.ingredients_ar, 500), str(p.removable_ar, 300), num(p.prep_minutes, 20), now(), now());
    imported++;
  }
  audit(actor.id, 'products.import', 'products', '', imported + ' منتج', req.socket.remoteAddress);
  send({ ok: true, imported });
});
R('GET', '/api/admin/settings', (req, res, { send }) => {
  requirePerm(req, 'settings.manage');
  send({ settings: allSettings(), capabilities: capabilities() });
});
R('PUT', '/api/admin/settings', (req, res, { body, send }) => {
  const actor = requirePerm(req, 'settings.manage');
  for (const [k, v] of Object.entries(body.settings || {})) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    setSetting(k, typeof DEFAULT_SETTINGS[k] === 'number' ? num(v) : str(v, 4000));
  }
  audit(actor.id, 'settings.update', 'settings', '', Object.keys(body.settings || {}).join(','), req.socket.remoteAddress);
  send({ ok: true, settings: allSettings() });
});
R('GET', '/api/admin/audit', (req, res, { send }) => {
  requirePerm(req, 'audit.view');
  send({ logs: db.prepare(`SELECT a.*, u.name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id
    ORDER BY a.created_at DESC LIMIT 300`).all() });
});
R('GET', '/api/admin/notifications', (req, res, { send }) => {
  const u = requirePerm(req, 'notifications.view');
  const slugs = userRoles(u.id).map(r => r.slug);
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 300').all()
    .filter(n => n.user_id === u.id || slugs.includes(n.role_slug)).slice(0, 80);
  send({ notifications: rows, unread: rows.filter(n => !n.is_read).length });
});
R('GET', '/api/admin/backup', (req, res) => {
  const actor = requirePerm(req, 'backup.manage');
  const tmp = path.join(DATA, 'backup-' + Date.now() + '.db');
  db.exec("VACUUM INTO '" + tmp.replace(/'/g, "''") + "'");
  audit(actor.id, 'backup.download', 'system', '', '', req.socket.remoteAddress);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="restaurant-backup-' + new Date().toISOString().slice(0, 10) + '.db"' });
  const stream = fs.createReadStream(tmp);
  stream.pipe(res);
  stream.on('end', () => fs.unlink(tmp, () => {}));
});
R('POST', '/api/admin/restore', (req, res, { body, send }) => {
  const actor = requirePerm(req, 'backup.manage');
  const buf = Buffer.from(String(body.data || ''), 'base64');
  if (buf.length < 100 || buf.subarray(0, 15).toString() !== 'SQLite format 3') bad('الملف ليس نسخة احتياطية صالحة لقاعدة البيانات');
  fs.writeFileSync(PENDING_RESTORE, buf);
  audit(actor.id, 'backup.restore', 'system', '', 'ستُطبق عند إعادة التشغيل', req.socket.remoteAddress);
  send({ ok: true, message: 'حُفظت النسخة وستُطبق تلقائيًا عند إعادة تشغيل الخادم، مع الاحتفاظ بنسخة من القاعدة الحالية' });
});

/* ---------------- Static + server ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
function serveFile(res, file, cache) {
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cache || 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const send = obj => { if (!res.headersSent) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); } res.end(JSON.stringify(obj)); };
  try {
    if (pathname.startsWith('/api/')) {
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) body = await readBody(req);
      const query = Object.fromEntries(url.searchParams);
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = pathname.match(r.rx);
        if (!m) continue;
        const params = {}; r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
        if (req.method !== 'GET' && !pathname.startsWith('/api/auth/') && pathname !== '/api/setup' && !pathname.startsWith('/api/payments/webhook'))
          checkCsrf(req);
        await r.handler(req, res, { body, query, params, send });
        return;
      }
      throw new ApiError(404, 'المسار غير موجود');
    }
    if (pathname.startsWith('/uploads/')) {
      const file = path.join(DATA, 'uploads', path.basename(pathname));
      if (fs.existsSync(file)) return serveFile(res, file, 'public, max-age=86400');
      res.writeHead(404); return res.end('Not found');
    }
    if (pathname === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: *\nAllow: /\nDisallow: /api/\n'); }
    if (pathname === '/sitemap.xml') {
      const base = process.env.APP_URL || '';
      const cats = db.prepare('SELECT id FROM categories WHERE is_active=1').all();
      const prods = db.prepare('SELECT id FROM products WHERE is_available=1').all();
      const urls = ['/', '/#/menu', ...cats.map(c => '/#/menu?category=' + c.id), ...prods.map(p => '/#/product/' + p.id)];
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        urls.map(u => '<url><loc>' + esc(base + u) + '</loc></url>').join('') + '</urlset>');
    }
    const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
    if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile())
      return serveFile(res, file, pathname === '/' ? 'no-cache' : 'public, max-age=3600');
    return serveFile(res, path.join(PUBLIC, 'index.html'), 'no-cache');
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    const status = e instanceof ApiError ? e.status : e.message === 'too_large' ? 413 : e.message === 'bad_json' ? 400 : 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: status === 500 ? 'حدث خطأ غير متوقع، حاول مرة أخرى' : e.message }));
  }
});
if (require.main === module) {
  server.listen(PORT, () => console.log('🍽️ منصة المطعم تعمل على http://localhost:' + PORT + (needsSetup() ? ' — افتح الموقع لإنشاء حساب المشرف العام' : '')));
}
module.exports = { server, db };
