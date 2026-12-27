'use strict';
/* منصة مطعم متكاملة — Backend حقيقي
   الإنتاج الدائم: Cloudflare Workers + قاعدة D1. ويدعم أيضًا Turso/libSQL
   أو ملف SQLite محلي عند التشغيل على Node. جلسات آمنة وصلاحيات على الخادم. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { createClient: createWebClient } = require('@libsql/client/web'); /* بدون مكتبات أصلية: يعمل على Workers */
const { AsyncLocalStorage } = require('node:async_hooks');

const ROOT = typeof __dirname !== 'undefined' ? __dirname : '/';
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
try { fs.mkdirSync(DATA, { recursive: true }); } catch {} /* Workers: لا قرص محلي */
const DB_FILE = path.join(DATA, 'restaurant.db');
/* قاعدة البيانات: D1 على Cloudflare Workers، أو Turso، أو ملف SQLite محلي */
const d1 = () => globalThis.__RESTAURANT_D1__ || null;
let client = null;
function libsql() {
  if (!client) {
    if (process.env.TURSO_DATABASE_URL) {
      client = createWebClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
    } else {
      /* ملف محلي على Node فقط — require ديناميكي حتى لا يدخل حزمة Workers */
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
  if (d1()) return fn(); /* D1: كتابات متتابعة (لا معاملة تفاعلية) */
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
const IS_DEV = (process.env.APP_ENV || 'production') === 'development';
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- Schema ---------------- */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, is_system INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS permissions(key TEXT PRIMARY KEY, name_ar TEXT, name_en TEXT, grp TEXT);
CREATE TABLE IF NOT EXISTS role_permissions(role_id TEXT, permission_key TEXT, PRIMARY KEY(role_id, permission_key));
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT,
  is_active INTEGER DEFAULT 1, email_verified INTEGER DEFAULT 0, phone_verified INTEGER DEFAULT 0,
  points INTEGER DEFAULT 0, wallet_balance REAL DEFAULT 0, admin_notes TEXT DEFAULT '', tags TEXT DEFAULT '', referral_code TEXT, referred_by TEXT DEFAULT '', referral_rewarded INTEGER DEFAULT 0, last_login_at TEXT, created_at TEXT, deleted_at TEXT);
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
CREATE TABLE IF NOT EXISTS carts(id TEXT PRIMARY KEY, user_id TEXT UNIQUE, items TEXT DEFAULT '[]', updated_at TEXT, contacted_at TEXT, contacted_by TEXT DEFAULT '');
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
  points_discount REAL DEFAULT 0, happy_discount REAL DEFAULT 0, wallet_used REAL DEFAULT 0,
  delivery_fee REAL DEFAULT 0, tax REAL DEFAULT 0, payment_fee REAL DEFAULT 0, total REAL,
  paid_amount REAL DEFAULT 0, refunded_amount REAL DEFAULT 0,
  delivery_code TEXT DEFAULT '', delivery_code_used_at TEXT,
  notes TEXT DEFAULT '', internal_notes TEXT DEFAULT '', cancel_reason TEXT DEFAULT '', assigned_to TEXT DEFAULT '',
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS order_items(id TEXT PRIMARY KEY, order_id TEXT, product_id TEXT, name_ar TEXT, name_en TEXT,
  unit_price REAL, qty INTEGER, options TEXT DEFAULT '[]', removed TEXT DEFAULT '', notes TEXT DEFAULT '', line_total REAL);
CREATE TABLE IF NOT EXISTS order_history(id TEXT PRIMARY KEY, order_id TEXT, status TEXT, note TEXT DEFAULT '', actor_id TEXT DEFAULT '', created_at TEXT);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, order_id TEXT, method TEXT, amount REAL, status TEXT, reference TEXT DEFAULT '', proof TEXT DEFAULT '', kind TEXT DEFAULT 'payment', reason TEXT DEFAULT '', actor_id TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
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
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, kind TEXT, name TEXT UNIQUE, mime TEXT, data TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY, code TEXT UNIQUE, user_id TEXT, branch_id TEXT,
  customer_name TEXT, phone TEXT, guests INTEGER, reserved_at TEXT, notes TEXT DEFAULT '', status TEXT DEFAULT 'pending',
  internal_notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS catering_requests(id TEXT PRIMARY KEY, code TEXT UNIQUE, user_id TEXT,
  customer_name TEXT, phone TEXT, event_date TEXT, guests INTEGER, budget REAL, details TEXT DEFAULT '',
  status TEXT DEFAULT 'new', internal_notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status, reserved_at);
CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_catering_status ON catering_requests(status, event_date);
CREATE INDEX IF NOT EXISTS idx_catering_user ON catering_requests(user_id, created_at);
CREATE TABLE IF NOT EXISTS wallet_transactions(id TEXT PRIMARY KEY, user_id TEXT, amount REAL, balance_after REAL,
  kind TEXT, reason TEXT DEFAULT '', order_id TEXT DEFAULT '', gift_card_id TEXT DEFAULT '', actor_id TEXT DEFAULT '', created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_wallet_user ON wallet_transactions(user_id, created_at);
CREATE TABLE IF NOT EXISTS gift_cards(id TEXT PRIMARY KEY, code TEXT UNIQUE, amount REAL, status TEXT DEFAULT 'active',
  expires_at TEXT, redeemed_by TEXT DEFAULT '', redeemed_at TEXT, created_by TEXT DEFAULT '', note TEXT DEFAULT '',
  created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_gift_cards_status ON gift_cards(status, created_at);
CREATE TABLE IF NOT EXISTS staff_shifts(id TEXT PRIMARY KEY, user_id TEXT, started_at TEXT, ended_at TEXT,
  note TEXT DEFAULT '', closed_by TEXT DEFAULT '', created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_shifts_user ON staff_shifts(user_id, started_at);
CREATE INDEX IF NOT EXISTS idx_shifts_open ON staff_shifts(ended_at, started_at);
`;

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
  ['reservations.view', 'عرض حجوزات الطاولات', 'View table reservations', 'الحجوزات'],
  ['reservations.manage', 'إدارة حجوزات الطاولات', 'Manage table reservations', 'الحجوزات'],
  ['catering.view', 'عرض طلبات المناسبات', 'View catering requests', 'المناسبات'],
  ['catering.manage', 'إدارة طلبات المناسبات', 'Manage catering requests', 'المناسبات'],
  ['wallet.view', 'عرض محافظ العملاء والتزاماتها', 'View customer wallets', 'المحفظة'],
  ['wallet.manage', 'شحن وخصم محافظ العملاء', 'Adjust customer wallets', 'المحفظة'],
  ['giftcards.view', 'عرض بطاقات الهدايا', 'View gift cards', 'المحفظة'],
  ['giftcards.manage', 'إنشاء وإيقاف بطاقات الهدايا', 'Manage gift cards', 'المحفظة'],
  ['abandoned.view', 'عرض السلال المتروكة', 'View abandoned carts', 'المبيعات'],
  ['abandoned.manage', 'متابعة السلال المتروكة', 'Follow up abandoned carts', 'المبيعات'],
  ['payments.refund', 'استرداد مدفوعات الطلبات', 'Refund order payments', 'المدفوعات'],
  ['shifts.view', 'عرض حضور وورديات الموظفين', 'View staff shifts', 'الموظفون'],
  ['shifts.manage', 'إدارة وإغلاق ورديات الموظفين', 'Manage staff shifts', 'الموظفون'],
];
const ROLE_DEFS = [
  ['super_admin', 'المشرف العام', 'Super Admin', PERMS.map(p => p[0])],
  ['owner', 'المالك', 'Owner', PERMS.map(p => p[0]).filter(k => k !== 'backup.manage')],
  ['admin', 'مدير النظام', 'Admin', ['dashboard.view', 'orders.view', 'orders.manage', 'orders.assign', 'products.view', 'products.manage', 'categories.manage', 'coupons.manage', 'customers.view', 'customers.manage', 'branches.manage', 'payments.view', 'payments.manage', 'reports.view', 'reviews.moderate', 'notifications.view', 'reservations.view', 'reservations.manage', 'catering.view', 'catering.manage', 'wallet.view', 'wallet.manage', 'giftcards.view', 'giftcards.manage', 'abandoned.view', 'abandoned.manage', 'payments.refund', 'shifts.view', 'shifts.manage']],
  ['manager', 'مدير الفرع', 'Manager', ['dashboard.view', 'orders.view', 'orders.manage', 'orders.assign', 'products.view', 'coupons.manage', 'customers.view', 'staff.view', 'reports.view', 'notifications.view', 'reservations.view', 'reservations.manage', 'catering.view', 'catering.manage', 'wallet.view', 'giftcards.view', 'abandoned.view', 'abandoned.manage', 'shifts.view']],
  ['cashier', 'الكاشير', 'Cashier', ['dashboard.view', 'orders.view', 'orders.manage', 'payments.view', 'payments.manage', 'notifications.view', 'reservations.view', 'reservations.manage', 'catering.view', 'wallet.view', 'abandoned.view']],
  ['kitchen', 'المطبخ', 'Kitchen Staff', ['kitchen.view', 'kitchen.update', 'notifications.view']],
  ['delivery', 'التوصيل', 'Delivery Staff', ['delivery.view', 'delivery.update', 'notifications.view']],
  ['customer', 'عميل', 'Customer', []],
];
async function seedRoles() {
  const insP = db.prepare('INSERT OR IGNORE INTO permissions(key,name_ar,name_en,grp) VALUES(?,?,?,?)');
  for (const p of PERMS) await insP.run(...p);
  for (const [slug, ar, en, perms] of ROLE_DEFS) {
    let role = await db.prepare('SELECT * FROM roles WHERE slug=?').get(slug);
    if (!role) {
      const id = uid();
      await db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,1,?)').run(id, slug, ar, en, now());
      role = await db.prepare('SELECT * FROM roles WHERE id=?').get(id);
      const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
      for (const k of perms) await ins.run(id, k);
    }
  }
  /* منح صلاحيات الحجوزات/المناسبات مرة واحدة للأدوار النظامية الموجودة أصلًا،
     حتى لا تُعاد إذا أزالها صاحب المطعم لاحقًا من إدارة الرتب. */
  try {
    const flag = await db.prepare("SELECT value FROM settings WHERE key='reservations_perms_v1'").get();
    if (!flag) {
      const grants = { owner: ['reservations.view', 'reservations.manage', 'catering.view', 'catering.manage'],
        admin: ['reservations.view', 'reservations.manage', 'catering.view', 'catering.manage'],
        manager: ['reservations.view', 'reservations.manage', 'catering.view', 'catering.manage'],
        cashier: ['reservations.view', 'reservations.manage', 'catering.view'] };
      for (const [slug, keys] of Object.entries(grants)) {
        const role = await db.prepare('SELECT id FROM roles WHERE slug=?').get(slug);
        if (role) for (const k of keys)
          await db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)').run(role.id, k);
      }
      await db.prepare("INSERT INTO settings(key,value) VALUES('reservations_perms_v1','1') ON CONFLICT(key) DO UPDATE SET value='1'").run();
    }
    const flag2 = await db.prepare("SELECT value FROM settings WHERE key='ops_perms_v1'").get();
    if (!flag2) {
      const grants2 = { owner: ['wallet.view', 'wallet.manage', 'giftcards.view', 'giftcards.manage', 'abandoned.view', 'abandoned.manage', 'payments.refund', 'shifts.view', 'shifts.manage'],
        admin: ['wallet.view', 'wallet.manage', 'giftcards.view', 'giftcards.manage', 'abandoned.view', 'abandoned.manage', 'payments.refund', 'shifts.view', 'shifts.manage'],
        manager: ['wallet.view', 'giftcards.view', 'abandoned.view', 'abandoned.manage', 'shifts.view'],
        cashier: ['wallet.view', 'abandoned.view'] };
      for (const [slug, keys] of Object.entries(grants2)) {
        const role = await db.prepare('SELECT id FROM roles WHERE slug=?').get(slug);
        if (role) for (const k of keys)
          await db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)').run(role.id, k);
      }
      await db.prepare("INSERT INTO settings(key,value) VALUES('ops_perms_v1','1') ON CONFLICT(key) DO UPDATE SET value='1'").run();
    }
  } catch { /* الإعدادات قد لا تكون جاهزة في أول تهيئة جزئية */ }
}

const DEFAULT_SETTINGS = {
  restaurant_name_ar: 'مطعم الذوق', restaurant_name_en: 'AlZawq Restaurant',
  tagline_ar: 'أكل سخن يوصلك لباب البيت', tagline_en: 'Hot food, delivered to your door',
  about_ar: 'بنحضّر أكلنا كل يوم من مكونات طازجة، ونوصّله سخن زي ما يطلع من المطبخ بالظبط.',
  about_en: 'We cook fresh every day and deliver your food hot, just as it leaves our kitchen.',
  logo: '', hero_image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=1800&auto=format&fit=crop',
  phone: '', whatsapp: '', email: '', address_ar: '', address_en: '', map_lat: '', map_lng: '',
  hours_ar: 'يوميًا من 11 صباحًا حتى 12 منتصف الليل', hours_en: 'Daily 11 AM – 12 AM',
  currency_ar: 'ج.م', currency_en: 'EGP', tax_percent: 0, min_order: 0,
  color_primary: '#e4572e', color_accent: '#f2a03d', color_dark: '#171210',
  facebook: '', instagram: '', tiktok: '', x: '', youtube: '',
  features_ar: 'مكونات طازجة كل يوم|الأكل يوصلك سخن|أسعار واضحة من الأول|كلمنا واتساب في أي وقت',
  features_en: 'Fresh ingredients daily|Delivered hot|Clear prices upfront|Message us on WhatsApp anytime',
  privacy_ar: 'نحترم خصوصيتك ولا نشارك بياناتك مع أي طرف ثالث إلا لتنفيذ طلبك.', privacy_en: 'We respect your privacy and never share your data except to fulfil your order.',
  terms_ar: 'بإتمام الطلب أنت توافق على شروط الاستخدام وسياسة الإلغاء والاسترجاع.', terms_en: 'By ordering you agree to our terms and cancellation policy.',
  refund_ar: 'يمكن إلغاء الطلب قبل بدء التحضير. عند وجود مشكلة في الطلب تواصل معنا خلال ساعتين من الاستلام.',
  refund_en: 'Orders can be cancelled before preparation starts. Report any issue within 2 hours of delivery.',
  seo_title_ar: '', seo_desc_ar: '', points_per_egp: 0.1, point_value_egp: 1, allow_scheduling: 1,
  require_email_verification: 0, reviews_auto_approve: 0,
  open_time: '11:00', close_time: '00:00', timezone: 'Africa/Cairo',
  daily_sales_goal: 0, low_stock_threshold: 5,
  reservations_enabled: 1, reservation_max_guests: 12, catering_enabled: 1, referral_points: 50,
  late_new_minutes: 15, late_confirmed_minutes: 20, late_preparing_minutes: 40,
  wallet_enabled: 1, gift_cards_enabled: 1, abandoned_cart_hours: 2,
  happy_enabled: 0, happy_days: '0,1,2,3,4,5,6', happy_from: '15:00', happy_to: '17:00',
  happy_type: 'percent', happy_value: 10, happy_min_order: 0, happy_max_discount: 0, happy_stack_coupon: 0,
};
async function getSetting(k) {
  const r = await db.prepare('SELECT value FROM settings WHERE key=?').get(k);
  if (r) { try { return JSON.parse(r.value); } catch { return r.value; } }
  return DEFAULT_SETTINGS[k] ?? '';
}
async function setSetting(k, v) {
  await db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
}
async function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of await db.prepare('SELECT key,value FROM settings').all()) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}
async function seedPaymentMethods() {
  if ((await db.prepare("SELECT COUNT(*) c FROM payment_methods").get()).c) return;
  const pm = [
    ['cash_delivery', 'نقدًا عند الاستلام', 'Cash on delivery', 'cash', '', '', 0, 0, 1],
    ['cash_pickup', 'الدفع عند الاستلام من الفرع', 'Pay at branch', 'cash', '', '', 0, 0, 1],
    ['bank_transfer', 'تحويل بنكي', 'Bank transfer', 'transfer', 'حوّل المبلغ ثم ارفع صورة إثبات التحويل، وسيتم تأكيد الدفع بعد المراجعة.', 'Transfer then upload proof; payment is confirmed after review.', 0, 1, 0],
    ['wallet', 'محفظة إلكترونية (فودافون كاش / أورانج كاش / اتصالات كاش)', 'E-wallet', 'wallet', 'حوّل إلى رقم المحفظة الموضح من الإدارة ثم ارفع إثبات الدفع.', 'Transfer to the wallet number then upload proof.', 0, 1, 0],
    ['instapay', 'إنستاباي InstaPay', 'InstaPay', 'transfer', 'حوّل عبر InstaPay ثم ارفع إثبات الدفع.', 'Pay via InstaPay then upload proof.', 0, 1, 0],
    ['gateway', 'بطاقة بنكية (بوابة دفع إلكتروني)', 'Card (payment gateway)', 'gateway', 'يُفعَّل فقط بعد ربط بوابة دفع معتمدة بمفاتيحها الحقيقية.', 'Enabled only after connecting a real payment gateway.', 0, 0, 0],
  ];
  const ins = db.prepare('INSERT INTO payment_methods(id,code,name_ar,name_en,type,instructions_ar,instructions_en,fee,requires_proof,is_enabled,sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  for (let i = 0; i < pm.length; i++) { const m = pm[i]; await ins.run(uid(), ...m.slice(0, 8), m[8], i); }
}

/* أعمدة إضافية آمنة لقواعد موجودة أصلًا: تُضاف إن غابت، ولا تُحذف أو تُعدَّل بيانات. */
async function ensureColumns() {
  const cols = [
    ['users', 'admin_notes', "TEXT DEFAULT ''"], ['users', 'tags', "TEXT DEFAULT ''"],
    ['users', 'referral_code', 'TEXT'], ['users', 'referred_by', "TEXT DEFAULT ''"],
    ['users', 'referral_rewarded', 'INTEGER DEFAULT 0'], ['products', 'cost_price', 'REAL DEFAULT 0'],
    ['users', 'wallet_balance', 'REAL DEFAULT 0'],
    ['carts', 'contacted_at', 'TEXT'], ['carts', 'contacted_by', "TEXT DEFAULT ''"],
    ['orders', 'happy_discount', 'REAL DEFAULT 0'], ['orders', 'wallet_used', 'REAL DEFAULT 0'],
    ['orders', 'paid_amount', 'REAL DEFAULT 0'], ['orders', 'refunded_amount', 'REAL DEFAULT 0'],
    ['orders', 'delivery_code', "TEXT DEFAULT ''"], ['orders', 'delivery_code_used_at', 'TEXT'],
    ['payments', 'kind', "TEXT DEFAULT 'payment'"], ['payments', 'reason', "TEXT DEFAULT ''"],
    ['payments', 'actor_id', "TEXT DEFAULT ''"],
  ];
  for (const [table, col, def] of cols) {
    try { await db.prepare('ALTER TABLE ' + table + ' ADD COLUMN ' + col + ' ' + def).run(); } catch { /* موجود أصلًا */ }
  }
  try { await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)').run(); } catch {}
}
async function makeReferralCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 30; i++) {
    let code = 'W';
    for (let j = 0; j < 6; j++) code += chars[crypto.randomInt(chars.length)];
    if (!await db.prepare('SELECT 1 FROM users WHERE referral_code=?').get(code)) return code;
  }
  return 'W' + crypto.randomBytes(4).toString('hex').toUpperCase();
}
async function ensureReferralCodes() {
  try {
    const rows = await db.prepare("SELECT id FROM users WHERE referral_code IS NULL OR referral_code='' LIMIT 500").all();
    for (const r of rows)
      await db.prepare('UPDATE users SET referral_code=? WHERE id=?').run(await makeReferralCode(), r.id);
  } catch { /* لا نعطل الإقلاع بسبب الإحالة */ }
}
async function initDb() {
  await db.exec(SCHEMA);
  await ensureColumns();
  await seedRoles();
  await ensureReferralCodes();
  await seedPaymentMethods();
  await expandMenuOnce();
}

/* ---------------- Helpers ---------------- */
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
  if (!stored.includes(':')) return false; /* صيغة scrypt القديمة */
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(pw), salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
async function audit(userId, action, entity, entityId, details, ip) {
  try { await db.prepare('INSERT INTO audit_logs(id,user_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(uid(), userId || '', action, entity, entityId || '', typeof details === 'string' ? details : JSON.stringify(details || {}), ip || '', now()); } catch {}
}
async function notify(userId, roleSlug, title, body, link) {
  try { await db.prepare('INSERT INTO notifications(id,user_id,role_slug,title_ar,body_ar,link,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(uid(), userId || '', roleSlug || '', title, body || '', link || '', now()); } catch {}
}
async function notifyStaff(title, body, link) {
  for (const slug of ['super_admin', 'owner', 'admin', 'manager', 'cashier', 'kitchen']) await notify('', slug, title, body, link);
}
async function userRoles(userId) {
  return await db.prepare('SELECT r.* FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=?').all(userId);
}
async function userPermissions(userId) {
  const roles = await userRoles(userId);
  if (roles.some(r => r.slug === 'super_admin')) return new Set(PERMS.map(p => p[0]));
  const set = new Set();
  for (const r of roles)
    for (const p of await db.prepare('SELECT permission_key FROM role_permissions WHERE role_id=?').all(r.id)) set.add(p.permission_key);
  for (const p of await db.prepare('SELECT * FROM user_permissions WHERE user_id=?').all(userId)) {
    if (p.effect === 'grant') set.add(p.permission_key); else set.delete(p.permission_key);
  }
  return set;
}
async function publicUser(u) {
  if (!u) return null;
  const roles = await userRoles(u.id);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, points: u.points, wallet_balance: round2(u.wallet_balance || 0), referral_code: u.referral_code || '',
    email_verified: !!u.email_verified, phone_verified: !!u.phone_verified,
    is_active: !!u.is_active, created_at: u.created_at, last_login_at: u.last_login_at,
    roles: roles.map(r => ({ id: r.id, slug: r.slug, name_ar: r.name_ar, name_en: r.name_en })),
    permissions: [...await userPermissions(u.id)],
  };
}
async function isStaff(u) { return u && (await userRoles(u.id)).some(r => r.slug !== 'customer'); }
async function needsSetup() {
  return !(await db.prepare("SELECT COUNT(*) c FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.slug='super_admin'").get()).c;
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
async function makeToken(userId, kind, hours) {
  const raw = crypto.randomBytes(32).toString('hex');
  await db.prepare('INSERT INTO auth_tokens(id,user_id,kind,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), userId, kind, sha(raw), new Date(Date.now() + hours * 3600e3).toISOString(), now());
  return raw;
}
async function consumeToken(raw, kind) {
  const t = await db.prepare('SELECT * FROM auth_tokens WHERE token_hash=? AND kind=? AND used_at IS NULL').get(sha(raw || ''), kind);
  if (!t || t.expires_at < now()) return null;
  await db.prepare('UPDATE auth_tokens SET used_at=? WHERE id=?').run(now(), t.id);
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
async function sessionUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const s = await db.prepare('SELECT * FROM sessions WHERE token_hash=?').get(sha(token));
  if (!s || s.expires_at < now()) return null;
  const u = await db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(s.user_id);
  if (!u || !u.is_active) return null;
  return u;
}
async function createSession(res, userId, req) {
  const raw = crypto.randomBytes(32).toString('hex');
  await db.prepare('INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,ip,ua) VALUES(?,?,?,?,?,?,?)')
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
async function requireUser(req) { const u = await sessionUser(req); if (!u) throw new ApiError(401, 'سجّل الدخول أولًا'); return u; }
async function requirePerm(req, key) {
  const u = await requireUser(req);
  if (!(await userPermissions(u.id)).has(key)) throw new ApiError(403, 'ليس لديك صلاحية تنفيذ هذا الإجراء');
  return u;
}
async function requireAnyPerm(req, keys) {
  const u = await requireUser(req);
  const perms = await userPermissions(u.id);
  if (!keys.some(k => perms.has(k))) throw new ApiError(403, 'ليس لديك صلاحية تنفيذ هذا الإجراء');
  return u;
}
const cleanPhone = p => String(p || '').replace(/[^\d+]/g, '');
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''));
function str(v, max = 500) { return String(v ?? '').trim().slice(0, max); }
function num(v, def = 0) { const n = Number(v); return Number.isFinite(n) ? n : def; }
function bool(v) { return v === true || v === 1 || v === '1' ? 1 : 0; }

/* ---------------- Catalog serialization & pricing ---------------- */
/* وسوم حقيقية من بيانات الصنف نفسه (اسم/وصف/مكونات)، لا من جدول منفصل. */
function productTags(p) {
  const text = ((p.name_ar || '') + ' ' + (p.desc_ar || '') + ' ' + (p.ingredients_ar || '') + ' ' +
    (p.name_en || '') + ' ' + (p.desc_en || '') + ' ' + (p.ingredients_en || '')).toLowerCase();
  const tags = [];
  if (/حار|شطة|سبايسي|spicy|hot pepper|chili/.test(text)) tags.push('spicy');
  if (!/لحم|دجاج|فراخ|سمك|جمبري|بيض|بسطرمة|كفتة|كباب|شاورما|برجر|beef|chicken|fish|shrimp|egg|meat/.test(text) &&
      /خضار|سلطة|حمص|عدس|فول|طعمية|باذنجان|مشروم|vegetable|salad|hummus|lentil|falafel|mushroom/.test(text)) tags.push('veggie');
  if (/عائلي|كيلو|فرختان|بيتزتان|family|kilo/.test(text)) tags.push('family');
  return tags;
}
async function productRow(p, branchId) {
  const options = await db.prepare('SELECT * FROM product_options WHERE product_id=? ORDER BY kind, sort').all(p.id);
  const rating = await db.prepare("SELECT AVG(rating) avg, COUNT(*) c FROM reviews WHERE product_id=? AND status='approved'").get(p.id);
  const sold = await db.prepare("SELECT COALESCE(SUM(oi.qty),0) q FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=? AND o.status NOT IN ('cancelled')").get(p.id);
  const branches = (await db.prepare('SELECT branch_id FROM product_branches WHERE product_id=?').all(p.id)).map(r => r.branch_id);
  return {
    ...p, is_available: !!p.is_available, is_featured: !!p.is_featured, is_bestseller: !!p.is_bestseller, is_new: !!p.is_new,
    track_stock: !!p.track_stock, options, branch_ids: branches,
    rating: rating.c ? round2(rating.avg) : null, rating_count: rating.c, sold: sold.q,
    discount_percent: p.compare_price && p.compare_price > p.price ? Math.round((1 - p.price / p.compare_price) * 100) : 0,
    tags: productTags(p),
  };
}
async function priceCartItems(items, branchId) {
  if (!Array.isArray(items) || !items.length) bad('السلة فارغة');
  if (items.length > 60) bad('عدد المنتجات في السلة كبير جدًا');
  const lines = []; let subtotal = 0;
  for (const it of items) {
    const p = await db.prepare('SELECT * FROM products WHERE id=?').get(String(it.product_id || ''));
    if (!p || !p.is_available) bad('أحد المنتجات لم يعد متاحًا، حدّث السلة');
    if (branchId) {
      const restricted = (await db.prepare('SELECT COUNT(*) c FROM product_branches WHERE product_id=?').get(p.id)).c;
      if (restricted && !await db.prepare('SELECT 1 FROM product_branches WHERE product_id=? AND branch_id=?').get(p.id, branchId))
        bad('منتج «' + p.name_ar + '» غير متاح في هذا الفرع');
    }
    const qty = Math.min(99, Math.max(1, Math.floor(num(it.qty, 1))));
    if (p.track_stock && p.stock < qty) bad('الكمية المتاحة من «' + p.name_ar + '» هي ' + p.stock + ' فقط');
    const chosen = [];
    let unit = p.price;
    const optionIds = Array.isArray(it.option_ids) ? it.option_ids.map(String) : [];
    let sizeCount = 0;
    for (const oid of optionIds) {
      const o = await db.prepare('SELECT * FROM product_options WHERE id=? AND product_id=?').get(oid, p.id);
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
async function couponDiscount(code, subtotal, userId, phone, lines) {
  if (!code) return { discount: 0, coupon: null };
  const c = await db.prepare('SELECT * FROM coupons WHERE code=? COLLATE NOCASE').get(str(code, 60));
  if (!c || !c.is_active) bad('كود الخصم غير صالح');
  if (c.starts_at && new Date(c.starts_at).getTime() > Date.now()) bad('هذا العرض لم يبدأ بعد');
  if (c.ends_at && new Date(c.ends_at).getTime() < Date.now()) bad('انتهت صلاحية كود الخصم');
  if (subtotal < c.min_order) bad('الحد الأدنى لاستخدام الكوبون هو ' + c.min_order);
  if (c.user_id && c.user_id !== userId) bad('هذا الكوبون مخصص لعميل آخر');
  const used = (await db.prepare('SELECT COUNT(*) c FROM coupon_usages WHERE coupon_id=?').get(c.id)).c;
  if (c.usage_limit && used >= c.usage_limit) bad('تم استنفاد عدد مرات استخدام الكوبون');
  if (c.per_user_limit) {
    const mine = (await db.prepare('SELECT COUNT(*) c FROM coupon_usages WHERE coupon_id=? AND (user_id=? OR phone=?)').get(c.id, userId || '', phone || '')).c;
    if (mine >= c.per_user_limit) bad('استخدمت هذا الكوبون من قبل بالحد الأقصى');
  }
  let base = subtotal;
  if (c.scope === 'product' && lines) base = lines.filter(l => l.product_id === c.scope_id).reduce((s, l) => s + l.line_total, 0);
  if (c.scope === 'category' && lines) {
    base = 0;
    for (const l of lines) {
      const p = await db.prepare('SELECT category_id FROM products WHERE id=?').get(l.product_id);
      if (p && p.category_id === c.scope_id) base += l.line_total;
    }
  }
  if (base <= 0) bad('الكوبون لا ينطبق على منتجات سلتك');
  let discount = c.type === 'percent' ? base * c.value / 100 : Math.min(c.value, base);
  if (c.max_discount) discount = Math.min(discount, c.max_discount);
  return { discount: round2(Math.min(discount, subtotal)), coupon: c };
}
/* حالة المطعم الحية من مواعيد مضبوطة في الإعدادات (لا من نص حر) */
const parseClock = v => {
  const m = String(v || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
};
const clockLabel = mins => String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
function localMinutes(date, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const h = Number(parts.find(x => x.type === 'hour')?.value || 0) % 24;
    const min = Number(parts.find(x => x.type === 'minute')?.value || 0);
    return h * 60 + min;
  } catch { return date.getHours() * 60 + date.getMinutes(); }
}
function localDay(date, tz) {
  try {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Africa/Cairo', weekday: 'short' }).format(date);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
  } catch { return date.getDay(); }
}
function isOpenAt(settings, date = new Date()) {
  const open = parseClock(settings.open_time) ?? 11 * 60;
  const close = parseClock(settings.close_time) ?? 0;
  const cur = localMinutes(date, settings.timezone);
  if (open === close) return true; /* مفتوح طوال اليوم */
  return close > open ? (cur >= open && cur < close) : (cur >= open || cur < close);
}
async function restaurantStatus(settings) {
  const branches = await db.prepare('SELECT eta_minutes, accepting_orders FROM branches WHERE is_active=1').all().catch(() => []);
  const accepting = branches.filter(b => b.accepting_orders);
  const open = parseClock(settings.open_time) ?? 11 * 60;
  const close = parseClock(settings.close_time) ?? 0;
  return {
    open_now: isOpenAt(settings) && accepting.length > 0,
    accepting_orders: accepting.length > 0,
    open_time: clockLabel(open), close_time: clockLabel(close),
    eta_minutes: accepting.length ? Math.min(...accepting.map(b => Number(b.eta_minutes) || 45)) : null,
    timezone: settings.timezone || 'Africa/Cairo',
  };
}
async function validateScheduled(value) {
  if (!value) return null;
  if (!await getSetting('allow_scheduling')) bad('جدولة الطلب غير متاحة حاليًا');
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) bad('موعد الطلب غير صالح');
  if (when.getTime() < Date.now() + 15 * 60e3) bad('اختر موعدًا بعد ربع ساعة على الأقل من الآن');
  if (when.getTime() > Date.now() + 7 * 86400e3) bad('يمكن الجدولة حتى 7 أيام مقدمًا فقط');
  const settings = await allSettings();
  if (!isOpenAt(settings, when)) bad('الموعد المختار خارج مواعيد عمل المطعم (' + settings.open_time + ' – ' + settings.close_time + ')');
  return when.toISOString();
}

/* ---------------- ساعة سعيدة + محفظة + مدفوعات ---------------- */
function happyHourInfo(settings, date = new Date()) {
  const enabled = !!num(settings.happy_enabled, 0);
  const from = parseClock(settings.happy_from) ?? 15 * 60;
  const to = parseClock(settings.happy_to) ?? 17 * 60;
  const days = String(settings.happy_days ?? '0,1,2,3,4,5,6').split(',')
    .map(x => Math.floor(num(x.trim(), -1))).filter(x => x >= 0 && x <= 6);
  const cur = localMinutes(date, settings.timezone);
  const day = localDay(date, settings.timezone);
  let inWindow = false, remainMin = 0;
  if (from === to) { inWindow = true; remainMin = 24 * 60; }
  else if (to > from) { inWindow = cur >= from && cur < to; remainMin = to - cur; }
  else { inWindow = cur >= from || cur < to; remainMin = cur >= from ? (24 * 60 - cur + to) : (to - cur); }
  const active = enabled && days.includes(day) && inWindow;
  return {
    enabled, active, days, from: clockLabel(from), to: clockLabel(to),
    type: settings.happy_type === 'fixed' ? 'fixed' : 'percent',
    value: Math.max(0, num(settings.happy_value, 0)),
    min_order: Math.max(0, num(settings.happy_min_order, 0)),
    max_discount: Math.max(0, num(settings.happy_max_discount, 0)),
    stack_coupon: !!num(settings.happy_stack_coupon, 0),
    ends_at: active ? new Date(date.getTime() + Math.max(1, remainMin) * 60000).toISOString() : null,
  };
}
function happyDiscountFor(info, subtotal) {
  if (!info.active || subtotal < info.min_order || info.value <= 0) return 0;
  let d = info.type === 'percent' ? subtotal * Math.min(100, info.value) / 100 : info.value;
  if (info.max_discount > 0) d = Math.min(d, info.max_discount);
  return round2(Math.min(d, subtotal));
}
function runChanges(result) {
  if (!result) return 0;
  if (typeof result.rowsAffected === 'number') return result.rowsAffected;
  if (result.meta && typeof result.meta.changes === 'number') return result.meta.changes;
  if (typeof result.changes === 'number') return result.changes;
  return 1;
}
async function walletBalanceOf(userId) {
  const u = await db.prepare('SELECT wallet_balance FROM users WHERE id=?').get(userId);
  return round2(u?.wallet_balance || 0);
}
/* حركة محفظة واحدة بسجلها: لا رصيد سالب أبدًا، والتحديث مشروط بالرصيد نفسه. */
async function applyWallet(userId, amount, kind, reason, orderId = '', giftCardId = '', actorId = '') {
  amount = round2(amount);
  if (!amount) bad('قيمة حركة المحفظة غير صالحة');
  const res = await db.prepare('UPDATE users SET wallet_balance=ROUND(COALESCE(wallet_balance,0)+?,2) WHERE id=? AND COALESCE(wallet_balance,0)+? >= -0.001')
    .run(amount, userId, amount);
  if (!runChanges(res)) bad('رصيد المحفظة لا يكفي لهذه العملية');
  const balance = await walletBalanceOf(userId);
  const id = uid();
  await db.prepare(`INSERT INTO wallet_transactions(id,user_id,amount,balance_after,kind,reason,order_id,gift_card_id,actor_id,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id, userId, amount, balance, kind, str(reason, 300), orderId || '', giftCardId || '', actorId || '', now());
  return { id, balance };
}
const PAYMENT_STATUS_AR = { unpaid: 'غير مدفوع', proof_submitted: 'إثبات بانتظار المراجعة', paid: 'مدفوع بالكامل',
  partially_paid: 'مدفوع جزئيًا', partially_refunded: 'مسترد جزئيًا', refunded: 'مسترد بالكامل', failed: 'فشل الدفع' };
function paymentSummary(o) {
  const walletUsed = round2(o.wallet_used || 0);
  const paid = round2(o.paid_amount || 0);
  const refunded = round2(o.refunded_amount || 0);
  const totalPaid = round2(walletUsed + paid - refunded);
  const due = round2(Math.max(0, round2(o.total || 0) - totalPaid));
  return { wallet_used: walletUsed, paid_amount: paid, refunded_amount: refunded,
    total_paid: totalPaid, due_amount: due };
}
function derivePaymentStatus(o) {
  const sum = paymentSummary(o);
  const gross = round2(sum.wallet_used + sum.paid_amount);
  if (gross > 0 && sum.refunded_amount >= gross - 0.001) return 'refunded';
  if (sum.due_amount <= 0.001 && round2(o.total || 0) > 0) return 'paid';
  if (sum.refunded_amount > 0) return 'partially_refunded';
  if (sum.total_paid > 0) return 'partially_paid';
  return ['proof_submitted', 'failed'].includes(o.payment_status) ? o.payment_status : 'unpaid';
}
async function refreshOrderPayment(orderId) {
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (!o) return null;
  const status = derivePaymentStatus(o);
  await db.prepare('UPDATE orders SET payment_status=?, updated_at=? WHERE id=?').run(status, now(), orderId);
  return { ...o, payment_status: status };
}
/* تسجيل دفعة حقيقية على طلب: مبلغ لا يتجاوز المتبقي، بسجل وسبب. */
async function collectPayment(o, amount, method, reference = '', actorId = '', reason = '') {
  amount = round2(amount);
  const sum = paymentSummary(o);
  if (!(amount > 0)) bad('مبلغ الدفعة غير صالح');
  if (amount > sum.due_amount + 0.001) bad('المبلغ أكبر من المتبقي على الطلب (' + sum.due_amount + ')');
  const id = uid();
  await db.prepare(`INSERT INTO payments(id,order_id,method,amount,status,reference,proof,kind,reason,actor_id,created_at,updated_at)
    VALUES(?,?,?,?,?,'','','payment',?,?,?,?)`).run(id, o.id, str(method || o.payment_method, 60), amount, 'paid',
    str(reason, 300), actorId || '', now(), now());
  if (reference) await db.prepare('UPDATE payments SET reference=? WHERE id=?').run(str(reference, 120), id);
  await db.prepare('UPDATE orders SET paid_amount=ROUND(COALESCE(paid_amount,0)+?,2), updated_at=? WHERE id=?')
    .run(amount, now(), o.id);
  return await refreshOrderPayment(o.id);
}
async function refundPayment(o, amount, reason, toWallet, actorId = '') {
  amount = round2(amount);
  const sum = paymentSummary(o);
  if (!(amount > 0)) bad('مبلغ الاسترداد غير صالح');
  if (!str(reason, 300)) bad('اكتب سبب الاسترداد');
  if (amount > sum.total_paid + 0.001) bad('الاسترداد أكبر من المدفوع فعليًا (' + sum.total_paid + ')');
  if (toWallet && !o.user_id) bad('الاسترداد للمحفظة يحتاج عميلًا مسجلًا صاحب الطلب');
  const id = uid();
  await db.prepare(`INSERT INTO payments(id,order_id,method,amount,status,reference,proof,kind,reason,actor_id,created_at,updated_at)
    VALUES(?,?,?,?,?,'','','refund',?,?,?,?)`).run(id, o.id, toWallet ? 'wallet_balance' : o.payment_method, amount, 'paid',
    str(reason, 300), actorId || '', now(), now());
  await db.prepare('UPDATE orders SET refunded_amount=ROUND(COALESCE(refunded_amount,0)+?,2), updated_at=? WHERE id=?')
    .run(amount, now(), o.id);
  let wallet = null;
  if (toWallet) wallet = await applyWallet(o.user_id, amount, 'refund',
    'استرداد طلب ' + o.code + ' — ' + str(reason, 200), o.id, '', actorId);
  const order = await refreshOrderPayment(o.id);
  return { order, wallet };
}
const makeDeliveryCode = () => String(crypto.randomInt(1000, 10000));
/* سلال حسابات مسجلة غير فارغة ومتروكة منذ مدة مضبوطة، ولم يُتواصل بعد آخر تحديث لها */
async function abandonedCarts() {
  const settings = await allSettings();
  const hours = Math.max(0, num(settings.abandoned_cart_hours, 2));
  const cutoff = Date.now() - hours * 3600e3;
  const rows = await db.prepare(`SELECT c.*, u.name, u.email, u.phone FROM carts c JOIN users u ON u.id=c.user_id
    WHERE u.deleted_at IS NULL ORDER BY c.updated_at ASC LIMIT 500`).all();
  const out = [];
  for (const c of rows) {
    let items = [];
    try { items = JSON.parse(c.items || '[]'); } catch { items = []; }
    if (!Array.isArray(items) || !items.length) continue;
    const updatedMs = new Date(c.updated_at || 0).getTime();
    if (!(updatedMs <= cutoff)) continue;
    if (c.contacted_at && new Date(c.contacted_at).getTime() >= updatedMs) continue;
    const lines = [];
    let total = 0;
    for (const it of items.slice(0, 60)) {
      const qty = Math.min(99, Math.max(1, Math.floor(num(it.qty, 1))));
      const prod = await db.prepare('SELECT * FROM products WHERE id=?').get(String(it.product_id || ''));
      let unit = prod ? prod.price : num(it._unit, 0);
      if (prod && Array.isArray(it.option_ids)) {
        for (const oid of it.option_ids) {
          const opt = await db.prepare('SELECT price_delta FROM product_options WHERE id=? AND product_id=?').get(String(oid), prod.id);
          if (opt) unit += opt.price_delta;
        }
      }
      unit = round2(unit);
      total += unit * qty;
      lines.push({ product_id: String(it.product_id || ''), name_ar: prod?.name_ar || it._name || 'صنف',
        name_en: prod?.name_en || it._name || 'Item', qty, unit_price: unit, line_total: round2(unit * qty),
        available: !!(prod && prod.is_available) });
    }
    const waPhone = cleanPhone(c.phone).replace(/^\+/, '');
    const msg = 'أهلًا ' + (c.name || '') + '، لاحظنا إن سلتك في ' + settings.restaurant_name_ar +
      ' لسه فيها ' + lines.map(l => l.name_ar + ' × ' + l.qty).join('، ') +
      '. لو محتاج مساعدة في إتمام الطلب إحنا موجودين.';
    out.push({ user_id: c.user_id, name: c.name, email: c.email, phone: c.phone, items: lines,
      items_count: lines.reduce((a, l) => a + l.qty, 0), total: round2(total), updated_at: c.updated_at,
      age_hours: Math.max(0, Math.floor((Date.now() - updatedMs) / 36000) / 100),
      contacted_at: c.contacted_at || null,
      whatsapp_url: waPhone ? 'https://wa.me/' + waPhone + '?text=' + encodeURIComponent(msg) : null });
  }
  return out;
}

const ORDER_STATUSES = ['new', 'reviewing', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'];
const STATUS_AR = { new: 'جديد', reviewing: 'قيد المراجعة', confirmed: 'تم التأكيد', preparing: 'قيد التحضير', ready: 'جاهز للاستلام', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' };
async function orderRow(o, withItems = true, viewer = null, opts = {}) {
  const out = { ...o, status_ar: STATUS_AR[o.status] || o.status, ...lateInfo(o, await allSettings()),
    ...paymentSummary(o), payment_status_ar: PAYMENT_STATUS_AR[o.payment_status] || o.payment_status };
  if (withItems) out.items = (await db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id))
    .map(i => ({ ...i, options: JSON.parse(i.options || '[]') }));
  out.history = await db.prepare('SELECT * FROM order_history WHERE order_id=? ORDER BY created_at').all(o.id);
  const branch = o.branch_id ? await db.prepare('SELECT name_ar,name_en FROM branches WHERE id=?').get(o.branch_id) : null;
  out.branch_name_ar = branch?.name_ar || ''; out.branch_name_en = branch?.name_en || '';
  const pm = await db.prepare('SELECT name_ar,name_en FROM payment_methods WHERE code=?').get(o.payment_method);
  out.payment_name_ar = pm?.name_ar || o.payment_method; out.payment_name_en = pm?.name_en || o.payment_method;
  if (o.assigned_to) { const a = await db.prepare('SELECT name FROM users WHERE id=?').get(o.assigned_to); out.assigned_name = a?.name || ''; }
  out.payments = (await db.prepare('SELECT id,method,amount,status,reference,kind,reason,created_at FROM payments WHERE order_id=? ORDER BY created_at').all(o.id))
    .map(x => ({ ...x, kind: x.kind || 'payment' }));
  /* رمز التسليم للعميل صاحب الطلب (أو تتبع برقمه وهاتفه) وللإدارة صاحبة صلاحية الطلبات فقط،
     ولا يظهر أبدًا لموظف التوصيل أو المطبخ. الملاحظات الداخلية للإدارة فقط. */
  let canSeeCode = !!opts.showDeliveryCode || !!(viewer && o.user_id && viewer.id === o.user_id);
  let isAdminViewer = false;
  if (viewer && !canSeeCode) {
    const perms = await userPermissions(viewer.id);
    isAdminViewer = perms.has('orders.manage');
    if (isAdminViewer) canSeeCode = true;
  } else if (viewer) {
    isAdminViewer = (await userPermissions(viewer.id)).has('orders.manage');
  }
  if (!canSeeCode) delete out.delivery_code;
  if (!isAdminViewer) delete out.internal_notes;
  return out;
}
/* طلب متأخر: عمر الحالة الحالية (من آخر تحديث) تجاوز حدًا مضبوطًا من الإعدادات. */
function lateInfo(o, settings) {
  const limits = { new: num(settings.late_new_minutes, 15), confirmed: num(settings.late_confirmed_minutes, 20),
    preparing: num(settings.late_preparing_minutes, 40) };
  const limit = limits[o.status];
  const since = o.updated_at || o.created_at;
  const ageMs = since ? Date.now() - new Date(since).getTime() : 0;
  const age = Math.floor(ageMs / 60000);
  const isLate = !!limit && limit > 0 && ageMs > limit * 60000;
  return { age_minutes: Math.max(0, age), is_late: isLate,
    late_minutes: isLate ? Math.max(1, Math.ceil(ageMs / 60000 - limit)) : 0, late_limit: limit || 0 };
}
const RESERVATION_STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled', 'arrived'];
const RESERVATION_AR = { pending: 'قيد المراجعة', confirmed: 'مؤكد', rejected: 'مرفوض', cancelled: 'ملغي', arrived: 'حضر' };
const CATERING_STATUSES = ['new', 'contacted', 'confirmed', 'cancelled'];
const CATERING_AR = { new: 'جديد', contacted: 'تم التواصل', confirmed: 'مؤكد', cancelled: 'ملغي' };
async function reservationRow(r) {
  const branch = r.branch_id ? await db.prepare('SELECT name_ar,name_en FROM branches WHERE id=?').get(r.branch_id) : null;
  return { ...r, status_ar: RESERVATION_AR[r.status] || r.status,
    branch_name_ar: branch?.name_ar || '', branch_name_en: branch?.name_en || '' };
}
function cateringRow(c) { return { ...c, status_ar: CATERING_AR[c.status] || c.status }; }
async function uniqueCode(prefix, table) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let code;
  do { code = prefix + '-' + stamp + '-' + crypto.randomInt(1000, 10000); }
  while (await db.prepare('SELECT 1 FROM ' + table + ' WHERE code=?').get(code));
  return code;
}
async function whatsappMessage(o) {
  const s = await allSettings();
  const items = await db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id);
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
  if (o.happy_discount) L.push('خصم الساعة السعيدة: -' + o.happy_discount + ' ' + cur);
  if (o.points_discount) L.push('خصم النقاط: -' + o.points_discount + ' ' + cur);
  if (o.delivery_fee) L.push('رسوم التوصيل: ' + o.delivery_fee + ' ' + cur);
  if (o.tax) L.push('الضريبة: ' + o.tax + ' ' + cur);
  if (o.payment_fee) L.push('رسوم الدفع: ' + o.payment_fee + ' ' + cur);
  const pm = await db.prepare('SELECT name_ar FROM payment_methods WHERE code=?').get(o.payment_method);
  L.push('طريقة الدفع: ' + (pm?.name_ar || o.payment_method));
  L.push('الإجمالي النهائي: ' + o.total + ' ' + cur);
  if (o.wallet_used) L.push('مدفوع من محفظة العميل: ' + o.wallet_used + ' ' + cur);
  if (o.wallet_used) L.push('المتبقي عند الاستلام/الدفع: ' + Math.max(0, round2(o.total - o.wallet_used)) + ' ' + cur);
  if (o.notes) L.push('ملاحظات: ' + o.notes);
  L.push('برجاء تأكيد استلام الطلب، شكرًا لكم.');
  return L.join('\n');
}

/* ---------------- قائمة بداية موسعة (اختيارية، قابلة للتعديل والحذف بالكامل من الإدارة) ---------------- */
const MENU_CATS = [
  ["grill", "المشويات", "Grills", "🔥"],
  ["mains", "أطباق رئيسية", "Main Dishes", "🍽️"],
  ["pizza", "بيتزا وفطير", "Pizza & Pies", "🍕"],
  ["burgers", "برجر وساندويتشات", "Burgers & Sandwiches", "🍔"],
  ["pasta", "باستا", "Pasta", "🍝"],
  ["appetizers", "مقبلات وسلطات", "Starters & Salads", "🥗"],
  ["soups", "شوربات", "Soups", "🍲"],
  ["sides", "أطباق جانبية", "Sides", "🍟"],
  ["family", "وجبات عائلية", "Family Meals", "👨‍👩‍👧‍👦"],
  ["kids", "وجبات أطفال", "Kids Meals", "🧒"],
  ["breakfast", "فطار", "Breakfast", "🍳"],
  ["budget", "وجبات اقتصادية", "Budget Meals", "💰"],
  ["seasonal", "الموسمية", "Seasonal", "🌿"],
  ["desserts", "حلويات", "Desserts", "🍰"],
  ["juices", "عصائر ومشروبات باردة", "Juices & Cold Drinks", "🥤"],
  ["hot", "مشروبات ساخنة", "Hot Drinks", "☕"],
];
/* [قسم، عربي، إنجليزي، وصف عربي، وصف إنجليزي، سعر، قبل الخصم، صورة، مميز، الأكثر مبيعًا، جديد، مكونات، قابل للإزالة، دقائق] */
const MENU_ITEMS = [
  ["grill", "مشويات مشكلة", "Mixed Grill", "كفتة وكباب وشيش طاووق على الفحم مع أرز بسمتي وسلطة وطحينة.", "Charcoal kofta, kebab and shish tawook with basmati rice, salad and tahini.", 320, 380, "1555939594-58d7cb561ad1", 1, 1, 0, "لحم، دجاج، أرز، سلطة، طحينة", "بصل مشوي", 30],
  ["grill", "كفتة على الفحم", "Charcoal Kofta", "كفتة لحم متبلة على الفحم مع خبز بلدي وطحينة وسلطة.", "Seasoned beef kofta over charcoal with baladi bread, tahini and salad.", 240, 0, "1544025162-d76694265947", 0, 1, 0, "لحم بقري، بقدونس، بصل، بهارات", "بصل", 25],
  ["grill", "كباب لحم", "Beef Kebab", "قطع لحم متبلة ومشوية على الفحم تقدم مع أرز وسلطة.", "Marinated beef cubes grilled over charcoal, served with rice and salad.", 340, 390, "1558030006-450675393462", 1, 0, 0, "لحم بقري، أرز، سلطة", "بصل مشوي", 30],
  ["grill", "شيش طاووق", "Shish Tawook", "مكعبات دجاج متبلة بالزبادي والليمون مع ثومية وبطاطس.", "Chicken cubes marinated in yogurt and lemon with garlic sauce and fries.", 210, 0, "1603360946369-dc9bb6258143", 0, 1, 0, "دجاج، زبادي، ليمون، ثومية", "ثومية", 25],
  ["grill", "ريش ضأن مشوية", "Grilled Lamb Chops", "ريش ضأن على الفحم مع خضار مشوي وصلصة نعناع.", "Charcoal lamb chops with grilled vegetables and mint sauce.", 420, 0, "1546833999-b9f581a1996d", 1, 0, 1, "ضأن، خضار، نعناع", "", 35],
  ["grill", "فراخ مشوية على الفحم", "Charcoal Grilled Chicken", "نصف فرخة متبلة ومشوية على الفحم مع أرز وسلطة وطحينة.", "Half marinated chicken over charcoal with rice, salad and tahini.", 230, 260, "1504674900247-0877df9cc836", 0, 1, 0, "دجاج، أرز، سلطة، طحينة", "", 30],
  ["mains", "فتة موسمية خاصة", "Seasonal Fatta Special", "طبق الموسم: فتة باللحم الموزة وصوص الطماطم والثوم والخل.", "Season special: fatta with beef shank, tomato garlic vinegar sauce.", 210, 250, "1541518763669-27fef04b14ea", 1, 0, 1, "أرز، خبز محمص، لحم موزة، صلصة", "ثوم", 25],
  ["mains", "محشي مشكل", "Mixed Mahshi", "محشي كرنب وورق عنب وكوسة بخلطة أرز متبلة.", "Cabbage, vine leaves and zucchini stuffed with seasoned rice.", 160, 0, "1512058564366-18510be2db19", 0, 1, 0, "أرز، كرنب، ورق عنب، كوسة، خضرة", "", 30],
  ["mains", "ملوخية بالفراخ", "Molokhia with Chicken", "ملوخية خضراء بالثوم والكزبرة مع فراخ وأرز أبيض.", "Green molokhia with garlic and coriander, chicken and white rice.", 180, 0, "1606491956689-2ea866880c84", 0, 1, 0, "ملوخية، دجاج، أرز، ثوم", "ثوم", 25],
  ["mains", "سمك فيليه مقلي", "Fried Fish Fillet", "فيليه سمك مقرمش مع أرز صيادية وسلطة وطحينة.", "Crispy fish fillet with sayadia rice, salad and tahini.", 260, 0, "1467003909585-2f8a72700288", 1, 0, 0, "سمك، أرز، سلطة، طحينة", "", 25],
  ["mains", "طاجن لحم بالخضار", "Beef Vegetable Tagine", "قطع لحم مطهية على مهل مع خضار الموسم في طاجن فخار.", "Slow-cooked beef with seasonal vegetables in a clay tagine.", 280, 320, "1432139555190-58524dae6a55", 0, 0, 1, "لحم، بطاطس، جزر، بصل، طماطم", "", 35],
  ["mains", "كشري مصري", "Egyptian Koshary", "أرز وعدس ومكرونة وحمص وبصل محمر وصلصة طماطم ودقة.", "Rice, lentils, pasta, chickpeas, fried onions and tomato sauce.", 75, 90, "1512058564366-18510be2db19", 0, 1, 0, "أرز، عدس، مكرونة، حمص، بصل", "شطة، دقة", 15],
  ["pizza", "بيتزا مارجريتا", "Margherita Pizza", "عجينة مخمّرة، صلصة طماطم، موزاريلا طازجة وريحان.", "Slow dough, tomato sauce, fresh mozzarella and basil.", 165, 0, "1513104890138-7c749659a591", 1, 1, 0, "عجينة، طماطم، موزاريلا، ريحان", "ريحان", 20],
  ["pizza", "بيتزا بيبروني", "Pepperoni Pizza", "بيبروني بقري وموزاريلا وصلصة طماطم على عجينة رقيقة.", "Beef pepperoni, mozzarella and tomato sauce on thin dough.", 220, 250, "1565299624946-b28f40a0ae38", 0, 1, 0, "عجينة، بيبروني، موزاريلا، طماطم", "", 20],
  ["pizza", "بيتزا خضار", "Veggie Pizza", "فلفل ومشروم وبصل وزيتون وموزاريلا.", "Peppers, mushrooms, onions, olives and mozzarella.", 180, 0, "1574071318508-1cdbab80d002", 0, 0, 0, "عجينة، خضار، موزاريلا، زيتون", "بصل، زيتون", 20],
  ["pizza", "بيتزا فراخ باربكيو", "BBQ Chicken Pizza", "فراخ مشوية وصوص باربكيو وبصل أحمر وموزاريلا.", "Grilled chicken, barbecue sauce, red onion and mozzarella.", 235, 0, "1565299624946-b28f40a0ae38", 1, 0, 1, "عجينة، دجاج، باربكيو، موزاريلا", "بصل", 22],
  ["pizza", "فطيرة مشكل جبن", "Mixed Cheese Pie", "فطيرة شرقية بحشو جبن مشكل على الصاج.", "Eastern pie filled with mixed cheeses, baked on the saj.", 130, 150, "1574071318508-1cdbab80d002", 0, 1, 0, "عجينة، جبن مشكل", "", 18],
  ["burgers", "برجر لحم كلاسيك", "Classic Beef Burger", "لحم بقري مشوي 180غ، جبن شيدر، خس، طماطم، صوص خاص في خبز بريوش محمّص.", "Grilled 180g beef, cheddar, lettuce, tomato, house sauce in toasted brioche.", 145, 175, "1568901346375-23c9450c58cd", 1, 1, 0, "لحم بقري، جبن شيدر، خس، طماطم، بصل، مخلل", "بصل، مخلل، طماطم", 15],
  ["burgers", "برجر دبل سماش", "Double Smash Burger", "قطعتا لحم سماش وجبن أمريكي وصوص خاص ومخلل.", "Two smashed patties, American cheese, house sauce and pickles.", 195, 0, "1553979459-d2229ba7433b", 1, 1, 1, "لحم بقري، جبن، مخلل، صوص خاص", "مخلل، بصل", 15],
  ["burgers", "ساندويتش فراخ مقرمشة", "Crispy Chicken Sandwich", "صدر فراخ مقرمش مع خس وصوص عسل وخردل.", "Crispy chicken breast with lettuce and honey mustard.", 125, 145, "1571091718767-18b5b1457add", 0, 1, 0, "دجاج، خس، صوص عسل وخردل", "خس", 15],
  ["burgers", "ساندويتش شاورما دجاج", "Chicken Shawarma Sandwich", "شاورما دجاج متبلة مع ثومية ومخلل وبطاطس في خبز صاج.", "Marinated chicken shawarma with garlic sauce, pickles and fries in saj bread.", 65, 0, "1529006557810-274b9b2fc783", 0, 1, 0, "دجاج، ثومية، مخلل، بطاطس", "مخلل، ثومية", 12],
  ["burgers", "ساندويتش شاورما لحم", "Beef Shawarma Sandwich", "شاورما لحم مع طحينة وبصل وبقدونس وطماطم.", "Beef shawarma with tahini, onion, parsley and tomato.", 85, 95, "1529006557810-274b9b2fc783", 0, 0, 0, "لحم، طحينة، بصل، بقدونس", "بصل", 12],
  ["burgers", "برجر مشروم وسويس", "Mushroom Swiss Burger", "لحم مشوي ومشروم سوتيه وجبن سويسري وصوص ثوم.", "Grilled beef, sauteed mushrooms, Swiss cheese and garlic sauce.", 175, 0, "1550547660-d9450f859349", 0, 0, 1, "لحم بقري، مشروم، جبن سويسري", "مشروم", 16],
  ["pasta", "باستا ألفريدو بالدجاج", "Chicken Alfredo Pasta", "فيتوتشيني بصوص الكريمة والبارميزان وقطع دجاج مشوية ومشروم.", "Fettuccine in cream parmesan sauce with grilled chicken and mushrooms.", 175, 0, "1621996346565-e3dbc646d9a9", 0, 1, 0, "باستا، كريمة، دجاج، مشروم، بارميزان", "مشروم", 18],
  ["pasta", "باستا أرابياتا حارة", "Spicy Arrabbiata Pasta", "بيني بصوص طماطم حار وثوم وريحان.", "Penne in spicy tomato sauce with garlic and basil.", 130, 150, "1563379926898-05f4575a45d8", 0, 0, 0, "باستا، طماطم، شطة، ثوم، ريحان", "شطة", 15],
  ["pasta", "باستا سي فود", "Seafood Pasta", "جمبري وكاليماري بصوص طماطم خفيف أو كريمة.", "Shrimp and calamari in light tomato or cream sauce.", 265, 0, "1473093295043-cdd812d0e601", 1, 0, 0, "باستا، جمبري، كاليماري، كريمة", "", 20],
  ["pasta", "مكرونة بشاميل", "Macarona Bechamel", "مكرونة باللحم المفروم وصوص البشاميل وجبن على الوجه.", "Pasta with minced beef, bechamel sauce and cheese on top.", 150, 170, "1621996346565-e3dbc646d9a9", 0, 1, 0, "مكرونة، لحم مفروم، بشاميل، جبن", "", 22],
  ["appetizers", "سلطة سيزر", "Caesar Salad", "خس روماني، صوص سيزر، بارميزان وكروتون محمّص.", "Romaine, Caesar dressing, parmesan and toasted croutons.", 85, 0, "1512621776951-a57141f2eefd", 0, 1, 0, "خس، بارميزان، كروتون", "كروتون", 10],
  ["appetizers", "سلطة بلدي", "Baladi Salad", "طماطم وخيار وبصل وبقدونس بزيت الزيتون والليمون.", "Tomato, cucumber, onion and parsley with olive oil and lemon.", 45, 0, "1546069901-ba9599a7e63c", 0, 0, 0, "طماطم، خيار، بصل، بقدونس", "بصل", 8],
  ["appetizers", "حمص بالطحينة", "Hummus with Tahini", "حمص مهروس بالطحينة والليمون وزيت الزيتون مع خبز.", "Mashed chickpeas with tahini, lemon and olive oil, served with bread.", 60, 0, "1546069901-ba9599a7e63c", 0, 1, 0, "حمص، طحينة، ليمون", "", 8],
  ["appetizers", "بابا غنوج", "Baba Ghanoush", "باذنجان مشوي بالطحينة والثوم والرمان.", "Grilled eggplant with tahini, garlic and pomegranate.", 55, 65, "1546069901-ba9599a7e63c", 0, 0, 1, "باذنجان، طحينة، ثوم، رمان", "ثوم", 8],
  ["appetizers", "سمبوسك جبن", "Cheese Sambousek", "سمبوسك مقرمش محشو جبن، 6 قطع.", "Crispy cheese-filled sambousek, 6 pieces.", 70, 0, "1603360946369-dc9bb6258143", 0, 1, 0, "عجينة، جبن", "", 12],
  ["appetizers", "كبة مقلية", "Fried Kibbeh", "كبة لحم مقلية، 4 قطع، مع صوص زبادي بالنعناع.", "Fried beef kibbeh, 4 pieces, with mint yogurt sauce.", 95, 0, "1544025162-d76694265947", 0, 0, 0, "لحم، برغل، بصل، صنوبر", "", 15],
  ["soups", "شوربة عدس", "Lentil Soup", "شوربة عدس دافئة بالكمون والليمون مع خبز محمّص.", "Warm lentil soup with cumin and lemon, served with toasted bread.", 45, 0, "1547592166-23ac45744acd", 0, 1, 0, "عدس، بصل، جزر، كمون", "", 10],
  ["soups", "شوربة مشروم بالكريمة", "Cream Mushroom Soup", "مشروم طازج بالكريمة والزعتر.", "Fresh mushrooms with cream and thyme.", 70, 0, "1547592180-85f173990554", 0, 0, 0, "مشروم، كريمة، زعتر", "", 10],
  ["soups", "شوربة فراخ بالشعيرية", "Chicken Vermicelli Soup", "مرقة فراخ بالشعيرية والخضار.", "Chicken broth with vermicelli and vegetables.", 60, 70, "1547592180-85f173990554", 0, 1, 0, "دجاج، شعيرية، جزر، كرفس", "", 10],
  ["soups", "شوربة طماطم مشوية", "Roasted Tomato Soup", "طماطم مشوية بالريحان تقدم مع توست جبن.", "Roasted tomatoes with basil, served with cheese toast.", 55, 0, "1547592166-23ac45744acd", 0, 0, 1, "طماطم، ريحان، كريمة", "", 10],
  ["sides", "بطاطس مقرمشة بالبهارات", "Crispy Seasoned Fries", "بطاطس ذهبية مقرمشة بخلطة بهارات خاصة وصوص جبن.", "Golden crispy fries with house spices and cheese sauce.", 55, 70, "1573080496219-bb080dd4f877", 0, 1, 0, "بطاطس، بهارات، صوص جبن", "بهارات حارة", 10],
  ["sides", "بطاطس ويدجز", "Potato Wedges", "ويدجز بطاطس بقشرها مع صوص ثوم.", "Skin-on potato wedges with garlic sauce.", 60, 0, "1541592106381-b31e9677c0e5", 0, 0, 0, "بطاطس، بهارات، صوص ثوم", "", 12],
  ["sides", "أرز بسمتي", "Basmati Rice", "أرز بسمتي مبهر بالهيل والقرفة.", "Basmati rice seasoned with cardamom and cinnamon.", 40, 0, "1512058564366-18510be2db19", 0, 0, 0, "أرز بسمتي، هيل، قرفة", "", 10],
  ["sides", "خضار سوتيه", "Sauteed Vegetables", "خضار موسمي سوتيه بزيت الزيتون والثوم.", "Seasonal vegetables sauteed in olive oil and garlic.", 50, 0, "1546069901-ba9599a7e63c", 0, 0, 0, "خضار موسمي، ثوم، زيت زيتون", "ثوم", 10],
  ["sides", "عيش بلدي إضافي", "Extra Baladi Bread", "رغيفان عيش بلدي ساخن.", "Two warm baladi bread loaves.", 15, 0, "1504674900247-0877df9cc836", 0, 0, 0, "دقيق قمح", "", 5],
  ["family", "وجبة عائلية مشويات", "Family Grill Feast", "كيلو مشويات مشكلة + أرز عائلي + 4 سلطات + خبز ومشروبات.", "1kg mixed grill + family rice + 4 salads + bread and drinks.", 749, 899, "1555939594-58d7cb561ad1", 1, 1, 0, "مشويات، أرز، سلطات، مشروبات", "", 45],
  ["family", "صينية فراخ عائلية", "Family Chicken Tray", "فرختان مشويتان مع أرز وبطاطس وسلطات ومشروبات.", "Two grilled chickens with rice, fries, salads and drinks.", 620, 720, "1504674900247-0877df9cc836", 0, 1, 0, "دجاج، أرز، بطاطس، سلطات", "", 45],
  ["family", "عرض البيتزا العائلي", "Family Pizza Deal", "بيتزتان كبيرتان وبطاطس عائلية ومشروب لتر.", "Two large pizzas, family fries and a litre drink.", 520, 620, "1513104890138-7c749659a591", 1, 0, 1, "بيتزا، بطاطس، مشروب", "", 30],
  ["kids", "وجبة أطفال ناجتس", "Kids Nuggets Meal", "ناجتس فراخ وبطاطس وعصير صغير.", "Chicken nuggets, fries and a small juice.", 95, 110, "1571091718767-18b5b1457add", 0, 1, 0, "دجاج، بطاطس، عصير", "", 12],
  ["kids", "وجبة أطفال ميني برجر", "Kids Mini Burger Meal", "ميني برجر لحم وبطاطس وعصير صغير.", "Mini beef burger, fries and a small juice.", 110, 0, "1568901346375-23c9450c58cd", 0, 0, 0, "لحم بقري، جبن، بطاطس، عصير", "مخلل", 12],
  ["kids", "مكرونة أطفال بالصلصة", "Kids Pasta with Sauce", "مكرونة بصوص طماطم خفيف وجبن مبشور.", "Pasta in light tomato sauce with grated cheese.", 70, 0, "1563379926898-05f4575a45d8", 0, 0, 1, "مكرونة، طماطم، جبن", "", 12],
  ["breakfast", "فول بالزيت الحار", "Foul with Spicy Oil", "فول مدمس بالطحينة والزيت الحار وخبز بلدي.", "Fava beans with tahini and spicy oil, baladi bread.", 45, 0, "1533089860892-a7c6f0a88666", 0, 1, 0, "فول، طحينة، ليمون، زيت حار", "زيت حار", 10],
  ["breakfast", "طعمية سخنة", "Hot Falafel", "طعمية مقرمشة بالسمسم مع طحينة وسلطة وخبز.", "Crispy sesame falafel with tahini, salad and bread.", 40, 50, "1525351484163-7529414344d8", 0, 1, 0, "فول مدشوش، خضرة، سمسم", "", 10],
  ["breakfast", "بيض بالبسطرمة", "Eggs with Pastrami", "بيض مقلي بالبسطرمة يقدم مع خبز وجبن.", "Fried eggs with pastrami, served with bread and cheese.", 85, 0, "1525351484163-7529414344d8", 0, 0, 0, "بيض، بسطرمة، جبن", "", 10],
  ["breakfast", "فطير مشلتت بالعسل", "Feteer with Honey", "فطير مشلتت بالسمن البلدي مع عسل وجبن قريش.", "Flaky feteer with ghee, honey and cottage cheese.", 110, 130, "1484723091739-30a097e8f929", 1, 1, 0, "دقيق، سمن بلدي، عسل، جبن قريش", "", 20],
  ["breakfast", "أومليت خضار", "Veggie Omelette", "أومليت بالفلفل والطماطم والجبن مع توست.", "Omelette with peppers, tomato and cheese, with toast.", 65, 0, "1533089860892-a7c6f0a88666", 0, 0, 1, "بيض، فلفل، طماطم، جبن", "فلفل", 10],
  ["budget", "وجبة اليوم الاقتصادية", "Budget Meal of the Day", "طبق رئيسي مع أرز وسلطة ومشروب بسعر موفر.", "Main dish with rice, salad and a drink at a saving price.", 99, 130, "1504674900247-0877df9cc836", 0, 1, 0, "طبق رئيسي، أرز، سلطة، مشروب", "", 20],
  ["budget", "ساندويتش بطاطس سوري", "Syrian Potato Sandwich", "بطاطس مقلية وثومية ومخلل في خبز صاج.", "Fries, garlic sauce and pickles in saj bread.", 40, 0, "1529006557810-274b9b2fc783", 0, 0, 0, "بطاطس، ثومية، مخلل", "مخلل، ثومية", 8],
  ["seasonal", "طاجن بامية باللحم", "Okra Beef Tagine", "بامية باللحم وصلصة الطماطم تقدم مع أرز.", "Okra with beef in tomato sauce, served with rice.", 230, 0, "1606491956689-2ea866880c84", 0, 0, 1, "بامية، لحم، طماطم، أرز", "", 30],
  ["desserts", "تشيز كيك فراولة", "Strawberry Cheesecake", "تشيز كيك كريمي على قاعدة بسكويت مع صوص فراولة طبيعي.", "Creamy cheesecake on biscuit base with natural strawberry sauce.", 90, 0, "1551024506-0bccd828d307", 1, 1, 0, "جبن كريمي، بسكويت، فراولة", "", 8],
  ["desserts", "أم علي بالمكسرات", "Om Ali with Nuts", "أم علي باللبن والقشطة والمكسرات.", "Om Ali with milk, cream and nuts.", 75, 90, "1558961363-fa8fdf82db35", 0, 1, 0, "رقاق، لبن، قشطة، مكسرات", "مكسرات", 12],
  ["desserts", "كنافة نابلسية", "Nabulsi Kunafa", "كنافة بالجبن العكاوي والقطر والفستق.", "Kunafa with Akkawi cheese, syrup and pistachio.", 95, 0, "1558961363-fa8fdf82db35", 1, 1, 0, "كنافة، جبن عكاوي، قطر، فستق", "فستق", 15],
  ["desserts", "براونيز بالشوكولاتة", "Chocolate Brownies", "براونيز شوكولاتة دافئ مع آيس كريم فانيليا.", "Warm chocolate brownie with vanilla ice cream.", 80, 0, "1565958011703-44f9829ba187", 0, 0, 1, "شوكولاتة، زبدة، بيض، آيس كريم", "", 10],
  ["desserts", "آيس كريم مشكل", "Mixed Ice Cream", "ثلاث بولات آيس كريم من اختيارك.", "Three scoops of ice cream of your choice.", 65, 0, "1563805042-7684c019e1cb", 0, 0, 0, "لبن، كريمة، سكر", "", 5],
  ["desserts", "رز بلبن", "Rice Pudding", "رز بلبن كريمي بالمستكة والمكسرات.", "Creamy rice pudding with mastic and nuts.", 50, 60, "1488477181946-6428a0291777", 0, 1, 0, "أرز، لبن، مستكة، مكسرات", "مكسرات", 8],
  ["juices", "عصير برتقال طازج", "Fresh Orange Juice", "برتقال معصور لحظة الطلب بدون سكر مضاف.", "Freshly squeezed oranges, no added sugar.", 50, 0, "1600271886742-f049cd451bba", 0, 1, 0, "برتقال طبيعي", "", 5],
  ["juices", "موهيتو ليمون ونعناع", "Lemon Mint Mojito", "ليمون ونعناع طازج مع صودا وثلج مجروش.", "Fresh lemon and mint with soda and crushed ice.", 60, 75, "1551538827-9c037cb4f32a", 0, 1, 1, "ليمون، نعناع، صودا", "نعناع", 5],
  ["juices", "عصير مانجو", "Mango Juice", "مانجو طبيعية مركزة.", "Thick natural mango juice.", 65, 0, "1621506289937-a8e4df240d0b", 0, 1, 0, "مانجو طبيعية", "", 5],
  ["juices", "عصير فراولة باللبن", "Strawberry Milk Juice", "فراولة طازجة مع لبن وعسل.", "Fresh strawberries with milk and honey.", 60, 0, "1621506289937-a8e4df240d0b", 0, 0, 0, "فراولة، لبن، عسل", "عسل", 5],
  ["juices", "ليموناضة بالنعناع", "Mint Lemonade", "ليموناضة منعشة بالنعناع الطازج.", "Refreshing lemonade with fresh mint.", 45, 55, "1551538827-9c037cb4f32a", 0, 0, 0, "ليمون، نعناع، سكر", "نعناع", 5],
  ["juices", "مياه معدنية", "Mineral Water", "زجاجة مياه معدنية 600 مل.", "600ml bottle of mineral water.", 15, 0, "1548839140-29a749e1cf4d", 0, 0, 0, "مياه معدنية", "", 2],
  ["hot", "قهوة تركي", "Turkish Coffee", "قهوة تركي على الرمال، سادة أو مظبوط أو زيادة.", "Turkish coffee brewed on sand, your sweetness level.", 35, 0, "1541167760496-1628856ab772", 0, 1, 0, "بن تركي", "", 5],
  ["hot", "كابتشينو", "Cappuccino", "إسبريسو مع لبن مبخر ورغوة وكاكاو.", "Espresso with steamed milk, foam and cocoa.", 55, 65, "1572442388796-11668a67e53d", 0, 1, 0, "إسبريسو، لبن، كاكاو", "كاكاو", 5],
  ["hot", "لاتيه", "Cafe Latte", "إسبريسو ولبن مبخر بطبقة رغوة خفيفة.", "Espresso and steamed milk with a light foam layer.", 55, 0, "1541167760496-1628856ab772", 0, 0, 0, "إسبريسو، لبن", "", 5],
  ["hot", "شاي بالنعناع", "Mint Tea", "شاي أحمر بالنعناع الطازج.", "Black tea with fresh mint.", 25, 0, "1556679343-c7306c1976bc", 0, 1, 0, "شاي، نعناع", "نعناع", 5],
  ["hot", "هوت شوكليت", "Hot Chocolate", "شوكولاتة ساخنة باللبن والكريمة.", "Hot chocolate with milk and cream.", 60, 0, "1509042239860-f550ce710b93", 0, 0, 1, "شوكولاتة، لبن، كريمة", "كريمة", 6],
];

const menuImg = id => 'https://images.unsplash.com/photo-' + id + '?q=80&w=900&auto=format&fit=crop';
async function insertMenuItem(catId, p, sort) {
  const id = uid();
  await db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,compare_price,image,is_featured,is_bestseller,is_new,ingredients_ar,removable_ar,prep_minutes,sort,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, catId, p[1], p[2], p[3], p[4], p[5], p[6] || null, menuImg(p[7]), p[8], p[9], p[10], p[11], p[12], p[13], sort, now(), now());
  const insO = db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,?,?)');
  if (['pizza', 'burgers', 'pasta', 'family', 'grill', 'mains'].includes(p[0])) {
    await insO.run(uid(), id, 'size', 'وسط', 'Regular', 0, 1, 0);
    await insO.run(uid(), id, 'size', 'كبير', 'Large', Math.round(p[5] * 0.35), 0, 1);
  }
  if (!['juices', 'hot', 'desserts'].includes(p[0])) {
    await insO.run(uid(), id, 'extra', 'جبن إضافي', 'Extra cheese', 20, 0, 0);
    await insO.run(uid(), id, 'extra', 'صوص خاص إضافي', 'Extra house sauce', 10, 0, 1);
    await insO.run(uid(), id, 'extra', 'بطاطس مقلية', 'Side fries', 35, 0, 2);
  }
  return id;
}
async function seedStarterMenu() {
  if ((await db.prepare('SELECT COUNT(*) c FROM categories').get()).c) return;
  const catIds = {};
  for (let i = 0; i < MENU_CATS.length; i++) { const c = MENU_CATS[i]; const id = uid(); catIds[c[0]] = id;
    await db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)').run(id, c[0], c[1], c[2], c[3], i, now()); }
  for (let i = 0; i < MENU_ITEMS.length; i++) await insertMenuItem(catIds[MENU_ITEMS[i][0]], MENU_ITEMS[i], i);
}
/* إضافة الأقسام والأصناف الجديدة مرة واحدة فقط لمطعم معدّ فعلًا:
   لا تلمس ولا تعدّل ولا تحذف أي صنف موجود، ولا تعيد ما حذفه صاحب المطعم لاحقًا. */
async function expandMenuOnce() {
  try {
    if (await needsSetup()) return;
    if (await getSetting('menu_expansion_v2')) return;
    const catIds = {};
    const existingCats = await db.prepare('SELECT id,slug,name_ar,sort FROM categories').all();
    let nextSort = existingCats.reduce((m, c) => Math.max(m, Number(c.sort) || 0), -1) + 1;
    for (const c of MENU_CATS) {
      const found = existingCats.find(x => x.slug === c[0] || x.name_ar === c[1]);
      if (found) { catIds[c[0]] = found.id; continue; }
      const id = uid(); catIds[c[0]] = id;
      await db.prepare('INSERT INTO categories(id,slug,name_ar,name_en,icon,sort,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)')
        .run(id, c[0], c[1], c[2], c[3], nextSort++, now());
    }
    const existingNames = new Set((await db.prepare('SELECT name_ar FROM products').all()).map(r => String(r.name_ar || '').trim()));
    let sort = (await db.prepare('SELECT COUNT(*) c FROM products').get()).c;
    for (const p of MENU_ITEMS) {
      if (existingNames.has(p[1].trim())) continue;
      await insertMenuItem(catIds[p[0]], p, sort++);
      existingNames.add(p[1].trim());
    }
    await setSetting('menu_expansion_v2', 1);
  } catch { /* لا تعطّل التهيئة إن غاب جدول قبل الإعداد */ }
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
R('GET', '/api/bootstrap', async (req, res, { send }) => {
  ensureCsrfCookie(req, res);
  const s = await allSettings();
  const u = await sessionUser(req);
  send({
    needs_setup: await needsSetup(), capabilities: capabilities(), settings: s,
    categories: await db.prepare('SELECT * FROM categories WHERE is_active=1 ORDER BY sort').all(),
    branches: await Promise.all((await db.prepare('SELECT * FROM branches WHERE is_active=1 ORDER BY sort').all()).map(async b => ({
      ...b, zones: await db.prepare('SELECT * FROM delivery_zones WHERE branch_id=? AND is_active=1').all(b.id) }))),
    payment_methods: await db.prepare('SELECT id,code,name_ar,name_en,type,instructions_ar,instructions_en,fee,requires_proof FROM payment_methods WHERE is_enabled=1 ORDER BY sort').all(),
    user: await publicUser(u),
    status: await restaurantStatus(s),
    happy_hour: happyHourInfo(s),
  });
});
R('POST', '/api/setup', async (req, res, { body, send }) => {
  if (!await needsSetup()) throw new ApiError(409, 'تم إعداد النظام من قبل');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || String(body.password || '').length < 8) bad('أدخل الاسم وبريدًا صحيحًا وكلمة مرور 8 أحرف على الأقل');
  if (await db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) bad('هذا البريد مسجل من قبل');
  const id = uid();
  await db.prepare('INSERT INTO users(id,name,email,phone,password_hash,email_verified,referral_code,created_at) VALUES(?,?,?,?,?,1,?,?)')
    .run(id, name, email, phone || null, await hashPassword(body.password), await makeReferralCode(), now());
  const role = await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
  await db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
  if (body.restaurant_name_ar) await setSetting('restaurant_name_ar', str(body.restaurant_name_ar, 120));
  if (body.restaurant_name_en) await setSetting('restaurant_name_en', str(body.restaurant_name_en, 120));
  if (body.whatsapp) await setSetting('whatsapp', cleanPhone(body.whatsapp));
  if (body.phone_restaurant) await setSetting('phone', str(body.phone_restaurant, 40));
  if (!(await db.prepare('SELECT COUNT(*) c FROM branches').get()).c) {
    await db.prepare(`INSERT INTO branches(id,name_ar,name_en,address_ar,phone,hours_ar,hours_en,delivery_fee,min_order,eta_minutes,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(uid(), 'الفرع الرئيسي', 'Main Branch', str(body.address, 300), str(body.phone_restaurant, 40),
      await getSetting('hours_ar'), await getSetting('hours_en'), num(body.delivery_fee, 25), num(body.min_order, 0), 45, now());
  }
  if (body.starter_menu !== false) await seedStarterMenu();
  await setSetting('menu_expansion_v2', 1);
  await audit(id, 'setup', 'system', '', 'إنشاء المشرف العام وإعداد النظام', req.socket.remoteAddress);
  await createSession(res, id, req);
  send({ ok: true, user: await publicUser(await db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});
R('GET', '/api/products', async (req, res, { query, send }) => {
  const q = str(query.q, 100), cat = str(query.category, 80), sort = str(query.sort, 30), branch = str(query.branch, 80);
  let rows = await db.prepare('SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_available=1 AND c.is_active=1').all();
  if (cat) rows = rows.filter(p => p.category_id === cat);
  if (q) { const t = q.toLowerCase(); rows = rows.filter(p => (p.name_ar + ' ' + p.name_en + ' ' + p.desc_ar + ' ' + p.desc_en + ' ' + (p.ingredients_ar || '') + ' ' + (p.ingredients_en || '')).toLowerCase().includes(t)); }
  if (branch) {
    const kept = [];
    for (const p of rows) {
      const restricted = (await db.prepare('SELECT COUNT(*) c FROM product_branches WHERE product_id=?').get(p.id)).c;
      if (!restricted || await db.prepare('SELECT 1 FROM product_branches WHERE product_id=? AND branch_id=?').get(p.id, branch)) kept.push(p);
    }
    rows = kept;
  }
  let out = await Promise.all(rows.map(async p => await productRow(p, branch)));
  if (query.flag) out = out.filter(p => p['is_' + query.flag]);
  if (query.tag && ['spicy', 'veggie', 'family'].includes(query.tag)) out = out.filter(p => p.tags.includes(query.tag));
  if (query.on_sale) out = out.filter(p => p.discount_percent > 0);
  const sorts = { price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price,
    popular: (a, b) => b.sold - a.sold, rating: (a, b) => (b.rating || 0) - (a.rating || 0), newest: (a, b) => b.created_at.localeCompare(a.created_at) };
  out.sort(sorts[sort] || ((a, b) => a.sort - b.sort));
  const limit = Math.min(500, Math.max(1, num(query.limit, 200))), offset = Math.max(0, num(query.offset, 0));
  send({ products: out.slice(offset, offset + limit), total: out.length });
});
R('GET', '/api/products/:id', async (req, res, { params, send }) => {
  const p = await db.prepare('SELECT * FROM products WHERE id=? AND is_available=1').get(params.id);
  if (!p) throw new ApiError(404, 'المنتج غير موجود');
  const related = await Promise.all((await db.prepare('SELECT * FROM products WHERE category_id=? AND id<>? AND is_available=1 ORDER BY sort LIMIT 4').all(p.category_id, p.id)).map(async x => await productRow(x)));
  const reviews = await db.prepare(`SELECT r.*, u.name user_name FROM reviews r JOIN users u ON u.id=r.user_id
    WHERE r.product_id=? AND r.status='approved' ORDER BY r.created_at DESC LIMIT 20`).all(p.id);
  send({ product: await productRow(p), related, reviews });
});
R('GET', '/api/reviews', async (req, res, { send }) => {
  send({ reviews: await db.prepare(`SELECT r.*, u.name user_name, p.name_ar product_ar, p.name_en product_en FROM reviews r
    JOIN users u ON u.id=r.user_id JOIN products p ON p.id=r.product_id WHERE r.status='approved' ORDER BY r.created_at DESC LIMIT 12`).all() });
});
R('GET', '/api/coupons/public', async (req, res, { send }) => {
  const t = now();
  send({ coupons: await db.prepare(`SELECT code,name_ar,name_en,type,value,min_order,ends_at FROM coupons
    WHERE is_active=1 AND user_id='' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)`).all(t, t) });
});

R('GET', '/api/search/suggest', async (req, res, { query, send }) => {
  if (!rateLimit('suggest:' + req.socket.remoteAddress, 120, 60e3)) throw new ApiError(429, 'بحث سريع جدًا، انتظر لحظة');
  const q = str(query.q, 60).toLowerCase();
  if (q.length < 2) return send({ products: [], categories: [] });
  const cats = await db.prepare('SELECT id,slug,name_ar,name_en,icon FROM categories WHERE is_active=1 ORDER BY sort').all();
  const products = (await db.prepare('SELECT p.id,p.name_ar,p.name_en,p.price,p.image,p.category_id FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_available=1 AND c.is_active=1 ORDER BY p.sort LIMIT 300').all())
    .filter(p => (p.name_ar + ' ' + (p.name_en || '')).toLowerCase().includes(q)).slice(0, 6);
  send({ products, categories: cats.filter(c => (c.name_ar + ' ' + (c.name_en || '')).toLowerCase().includes(q)).slice(0, 4) });
});
/* اقتراحات إكمال السلة + أفضل كوبون عام ينطبق فعلًا (حساب خادمي) */
R('POST', '/api/cart/suggestions', async (req, res, { body, send }) => {
  if (!rateLimit('cart-suggest:' + req.socket.remoteAddress, 60, 60e3)) throw new ApiError(429, 'طلبات كثيرة، انتظر لحظة');
  const user = await sessionUser(req);
  let branch = body.branch_id ? await db.prepare('SELECT * FROM branches WHERE id=? AND is_active=1').get(str(body.branch_id, 80)) : null;
  if (!branch) branch = await db.prepare('SELECT * FROM branches WHERE is_active=1 AND accepting_orders=1 ORDER BY sort LIMIT 1').get()
    || await db.prepare('SELECT * FROM branches WHERE is_active=1 ORDER BY sort LIMIT 1').get();
  if (!branch) return send({ suggestions: [], best_coupon: null, subtotal: 0 });
  const { lines, subtotal } = await priceCartItems(body.items, branch.id);
  const inCart = new Set(lines.map(l => l.product_id));
  const addonSlugs = ['juices', 'hot', 'drinks', 'desserts', 'sides', 'appetizers'];
  const cats = await db.prepare('SELECT id,slug FROM categories WHERE is_active=1').all();
  const addonCatIds = cats.filter(c => addonSlugs.includes(c.slug)).map(c => c.id);
  let suggestions = [];
  if (addonCatIds.length) {
    const rows = await db.prepare('SELECT * FROM products WHERE is_available=1 ORDER BY is_bestseller DESC, sort LIMIT 200').all();
    const picked = [];
    for (const catId of addonCatIds) {
      const found = rows.find(p => p.category_id === catId && !inCart.has(p.id) && !(p.track_stock && p.stock <= 0));
      if (found) picked.push(found);
      if (picked.length >= 4) break;
    }
    suggestions = await Promise.all(picked.map(async p => {
      const row = await productRow(p, branch.id);
      return { ...row, needs_options: row.options.some(o => o.kind === 'size' || o.kind === 'extra') };
    }));
    suggestions = suggestions.filter(p => !p.needs_options).slice(0, 3);
  }
  let bestCoupon = null;
  const t = now();
  const publicCoupons = await db.prepare(`SELECT * FROM coupons WHERE is_active=1 AND user_id=''
    AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)`).all(t, t);
  for (const c of publicCoupons) {
    try {
      const { discount } = await couponDiscount(c.code, subtotal, user?.id, cleanPhone(body.phone), lines);
      if (discount > 0 && (!bestCoupon || discount > bestCoupon.discount))
        bestCoupon = { code: c.code, name_ar: c.name_ar, name_en: c.name_en, discount };
    } catch { /* لا ينطبق على هذه السلة */ }
  }
  send({ suggestions, best_coupon: bestCoupon, subtotal });
});

/* Auth */
R('POST', '/api/auth/register', async (req, res, { body, send }) => {
  if (!rateLimit('reg:' + req.socket.remoteAddress, 10, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، حاول بعد قليل');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || phone.length < 8 || String(body.password || '').length < 8)
    bad('أدخل الاسم والبريد ورقم هاتف صحيح وكلمة مرور 8 أحرف على الأقل');
  if (await db.prepare('SELECT 1 FROM users WHERE email=? AND deleted_at IS NULL').get(email)) bad('هذا البريد مسجل من قبل، سجّل الدخول');
  if (await db.prepare('SELECT 1 FROM users WHERE phone=? AND deleted_at IS NULL').get(phone)) bad('رقم الهاتف مسجل من قبل');
  let referrer = null;
  const refCode = str(body.referral_code, 30).toUpperCase();
  if (refCode) {
    referrer = await db.prepare('SELECT * FROM users WHERE referral_code=? AND deleted_at IS NULL AND is_active=1').get(refCode);
    if (!referrer) bad('كود الإحالة غير صحيح، راجعه أو اتركه فارغًا');
    if (referrer.email === email || referrer.phone === phone) bad('لا يمكن استخدام كود إحالتك لنفسك');
  }
  const id = uid();
  await db.prepare('INSERT INTO users(id,name,email,phone,password_hash,referral_code,referred_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, name, email, phone, await hashPassword(body.password), await makeReferralCode(), referrer?.id || '', now());
  const role = await db.prepare("SELECT id FROM roles WHERE slug='customer'").get();
  await db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
  const token = await makeToken(id, 'verify_email', 48);
  const link = (process.env.APP_URL || '') + '/#/verify?token=' + token;
  const sent = await sendMail(email, 'تأكيد بريدك — ' + await getSetting('restaurant_name_ar'), 'مرحبًا ' + name + '\nلتأكيد بريدك افتح الرابط:\n' + link);
  await createSession(res, id, req);
  send({ ok: true, user: await publicUser(await db.prepare('SELECT * FROM users WHERE id=?').get(id)),
    email_verification_sent: sent, ...(IS_DEV && !sent ? { dev_verify_token: token } : {}) });
});
R('POST', '/api/auth/login', async (req, res, { body, send }) => {
  if (!rateLimit('login:' + req.socket.remoteAddress, 20, 900e3)) throw new ApiError(429, 'محاولات دخول كثيرة، انتظر قليلًا');
  const ident = str(body.identifier, 160).toLowerCase();
  const u = await db.prepare('SELECT * FROM users WHERE (LOWER(email)=? OR phone=?) AND deleted_at IS NULL').get(ident, cleanPhone(body.identifier));
  if (!u || !await verifyPassword(body.password || '', u.password_hash)) throw new ApiError(401, 'بيانات الدخول غير صحيحة');
  if (!u.is_active) throw new ApiError(403, 'هذا الحساب موقوف، تواصل مع الإدارة');
  if (await getSetting('require_email_verification') && !u.email_verified && !await isStaff(u))
    throw new ApiError(403, 'أكّد بريدك الإلكتروني أولًا من رابط التأكيد المرسل إليك');
  await db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(now(), u.id);
  await createSession(res, u.id, req);
  send({ ok: true, user: await publicUser(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('POST', '/api/auth/logout', async (req, res, { send }) => {
  const token = parseCookies(req).sid;
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  send({ ok: true });
});
R('GET', '/api/auth/me', async (req, res, { send }) => send({ user: await publicUser(await sessionUser(req)) }));
R('POST', '/api/auth/forgot', async (req, res, { body, send }) => {
  if (!rateLimit('forgot:' + req.socket.remoteAddress, 5, 3600e3)) throw new ApiError(429, 'محاولات كثيرة');
  const email = str(body.email, 160).toLowerCase();
  const u = await db.prepare('SELECT * FROM users WHERE email=? AND deleted_at IS NULL').get(email);
  let dev = null, sent = false;
  if (u) {
    const token = await makeToken(u.id, 'reset_password', 2);
    sent = await sendMail(email, 'استعادة كلمة المرور — ' + await getSetting('restaurant_name_ar'),
      'لتعيين كلمة مرور جديدة افتح الرابط (صالح ساعتين):\n' + (process.env.APP_URL || '') + '/#/reset?token=' + token);
    if (IS_DEV && !sent) dev = token;
  }
  send({ ok: true, message: 'إذا كان البريد مسجلًا فسيصلك رابط الاستعادة', email_sent: sent, ...(dev ? { dev_reset_token: dev } : {}) });
});
R('POST', '/api/auth/reset', async (req, res, { body, send }) => {
  if (String(body.password || '').length < 8) bad('كلمة المرور 8 أحرف على الأقل');
  const userId = await consumeToken(body.token, 'reset_password');
  if (!userId) bad('رابط الاستعادة غير صالح أو منتهي');
  await db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(body.password), userId);
  await db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
  send({ ok: true });
});
R('POST', '/api/auth/verify-email', async (req, res, { body, send }) => {
  const userId = await consumeToken(body.token, 'verify_email');
  if (!userId) bad('رابط التأكيد غير صالح أو منتهي');
  await db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(userId);
  send({ ok: true });
});
R('POST', '/api/auth/resend-verification', async (req, res, { send }) => {
  const u = await requireUser(req);
  if (u.email_verified) return send({ ok: true, already: true });
  const token = await makeToken(u.id, 'verify_email', 48);
  const sent = await sendMail(u.email, 'تأكيد بريدك', 'رابط التأكيد:\n' + (process.env.APP_URL || '') + '/#/verify?token=' + token);
  send({ ok: true, email_sent: sent, ...(IS_DEV && !sent ? { dev_verify_token: token } : {}) });
});
R('POST', '/api/auth/phone/request', async (req, res, { body, send }) => {
  if (!capabilities().sms) throw new ApiError(501, 'تسجيل الدخول بالهاتف غير مفعّل بعد: يحتاج ربط مزود SMS من إعدادات الخادم');
  if (!rateLimit('otp:' + req.socket.remoteAddress, 5, 900e3)) throw new ApiError(429, 'محاولات كثيرة');
  const phone = cleanPhone(body.phone);
  if (phone.length < 8) bad('رقم هاتف غير صحيح');
  let u = await db.prepare('SELECT * FROM users WHERE phone=? AND deleted_at IS NULL').get(phone);
  if (!u) {
    const id = uid();
    await db.prepare('INSERT INTO users(id,name,email,phone,password_hash,referral_code,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(id, str(body.name, 120) || 'عميل', null, phone, await hashPassword(crypto.randomBytes(24).toString('hex')), await makeReferralCode(), now());
    const role = await db.prepare("SELECT id FROM roles WHERE slug='customer'").get();
    await db.prepare('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, role.id);
    u = await db.prepare('SELECT * FROM users WHERE id=?').get(id);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await db.prepare('INSERT INTO auth_tokens(id,user_id,kind,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), u.id, 'phone_otp', sha(phone + ':' + code), new Date(Date.now() + 10 * 60e3).toISOString(), now());
  const sent = await sendSms(phone, 'رمز دخولك إلى ' + await getSetting('restaurant_name_ar') + ': ' + code);
  if (!sent) throw new ApiError(502, 'تعذر إرسال رمز التحقق، حاول لاحقًا');
  send({ ok: true });
});
R('POST', '/api/auth/phone/verify', async (req, res, { body, send }) => {
  const phone = cleanPhone(body.phone);
  const t = await db.prepare("SELECT * FROM auth_tokens WHERE token_hash=? AND kind='phone_otp' AND used_at IS NULL").get(sha(phone + ':' + str(body.code, 10)));
  if (!t || t.expires_at < now()) bad('الرمز غير صحيح أو منتهي');
  await db.prepare('UPDATE auth_tokens SET used_at=? WHERE id=?').run(now(), t.id);
  await db.prepare('UPDATE users SET phone_verified=1, last_login_at=? WHERE id=?').run(now(), t.user_id);
  await createSession(res, t.user_id, req);
  send({ ok: true, user: await publicUser(await db.prepare('SELECT * FROM users WHERE id=?').get(t.user_id)) });
});

/* Account */
R('PUT', '/api/account/profile', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  const name = str(body.name, 120) || u.name, phone = cleanPhone(body.phone) || u.phone;
  const email = body.email ? str(body.email, 160).toLowerCase() : u.email;
  if (email && !validEmail(email)) bad('بريد غير صحيح');
  if (email && await db.prepare('SELECT 1 FROM users WHERE email=? AND id<>? AND deleted_at IS NULL').get(email, u.id)) bad('البريد مستخدم في حساب آخر');
  if (phone && await db.prepare('SELECT 1 FROM users WHERE phone=? AND id<>? AND deleted_at IS NULL').get(phone, u.id)) bad('الهاتف مستخدم في حساب آخر');
  const emailChanged = email !== u.email;
  await db.prepare('UPDATE users SET name=?, phone=?, email=?, email_verified=CASE WHEN ? THEN 0 ELSE email_verified END WHERE id=?')
    .run(name, phone, email, emailChanged ? 1 : 0, u.id);
  send({ ok: true, user: await publicUser(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});
R('POST', '/api/account/password', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  if (!await verifyPassword(body.current || '', u.password_hash)) bad('كلمة المرور الحالية غير صحيحة');
  if (String(body.next || '').length < 8) bad('كلمة المرور الجديدة 8 أحرف على الأقل');
  await db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(body.next), u.id);
  await db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(u.id, sha(parseCookies(req).sid || ''));
  send({ ok: true });
});
R('POST', '/api/account/delete', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  if (await isStaff(u)) bad('حسابات الموظفين تُدار من لوحة الإدارة');
  if (!await verifyPassword(body.password || '', u.password_hash)) bad('كلمة المرور غير صحيحة');
  const open = (await db.prepare("SELECT COUNT(*) c FROM orders WHERE user_id=? AND status NOT IN ('delivered','cancelled')").get(u.id)).c;
  if (open) bad('لديك طلبات جارية، انتظر اكتمالها قبل حذف الحساب');
  await db.prepare("UPDATE users SET deleted_at=?, name='حساب محذوف', email=NULL, phone=NULL, is_active=0 WHERE id=?").run(now(), u.id);
  await db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  await audit(u.id, 'account.delete', 'user', u.id, '', req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/account/addresses', async (req, res, { send }) => {
  const u = await requireUser(req);
  send({ addresses: await db.prepare('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC, created_at DESC').all(u.id) });
});
R('POST', '/api/account/addresses', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  const id = uid();
  if (body.is_default) await db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(u.id);
  await db.prepare(`INSERT INTO addresses(id,user_id,label,city,area,street,building,floor,apartment,landmark,lat,lng,is_default,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, u.id, str(body.label, 60) || 'المنزل', str(body.city, 80), str(body.area, 80),
    str(body.street, 160), str(body.building, 40), str(body.floor, 20), str(body.apartment, 20), str(body.landmark, 160),
    body.lat === '' || body.lat == null ? null : num(body.lat), body.lng === '' || body.lng == null ? null : num(body.lng),
    bool(body.is_default), now());
  send({ ok: true, id });
});
R('DELETE', '/api/account/addresses/:id', async (req, res, { params, send }) => {
  const u = await requireUser(req);
  await db.prepare('DELETE FROM addresses WHERE id=? AND user_id=?').run(params.id, u.id);
  send({ ok: true });
});
R('GET', '/api/account/favorites', async (req, res, { send }) => {
  const u = await requireUser(req);
  const rows = await db.prepare('SELECT p.* FROM favorites f JOIN products p ON p.id=f.product_id WHERE f.user_id=?').all(u.id);
  send({ products: await Promise.all(rows.map(async p => await productRow(p))) });
});
R('POST', '/api/account/favorites/:id', async (req, res, { params, send }) => {
  const u = await requireUser(req);
  const exists = await db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND product_id=?').get(u.id, params.id);
  if (exists) await db.prepare('DELETE FROM favorites WHERE user_id=? AND product_id=?').run(u.id, params.id);
  else await db.prepare('INSERT INTO favorites(user_id,product_id,created_at) VALUES(?,?,?)').run(u.id, params.id, now());
  send({ ok: true, favorite: !exists });
});
R('GET', '/api/cart', async (req, res, { send }) => {
  const u = await requireUser(req);
  const c = await db.prepare('SELECT * FROM carts WHERE user_id=?').get(u.id);
  send({ items: c ? JSON.parse(c.items || '[]') : [] });
});
R('PUT', '/api/cart', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  await db.prepare('INSERT INTO carts(id,user_id,items,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET items=excluded.items, updated_at=excluded.updated_at')
    .run(uid(), u.id, JSON.stringify(items), now());
  send({ ok: true });
});
R('GET', '/api/account/orders', async (req, res, { send }) => {
  const u = await requireUser(req);
  send({ orders: await Promise.all((await db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(u.id)).map(async o => await orderRow(o, true, u))) });
});
R('GET', '/api/account/notifications', async (req, res, { send }) => {
  const u = await requireUser(req);
  const slugs = (await userRoles(u.id)).map(r => r.slug);
  const rows = (await db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 200').all())
    .filter(n => n.user_id === u.id || (n.role_slug && slugs.includes(n.role_slug))).slice(0, 50);
  send({ notifications: rows, unread: rows.filter(n => !n.is_read).length });
});
R('POST', '/api/account/notifications/read', async (req, res, { send }) => {
  const u = await requireUser(req);
  const slugs = (await userRoles(u.id)).map(r => r.slug);
  for (const n of await db.prepare('SELECT * FROM notifications WHERE is_read=0').all())
    if (n.user_id === u.id || slugs.includes(n.role_slug)) await db.prepare('UPDATE notifications SET is_read=1 WHERE id=?').run(n.id);
  send({ ok: true });
});

/* حجز طاولة وطلبات مناسبات: حالة أولى صادقة بانتظار مراجعة المطعم، لا تأكيد كاذب */
R('POST', '/api/reservations', async (req, res, { body, send }) => {
  if (!rateLimit('reservation:' + req.socket.remoteAddress, 10, 3600e3)) throw new ApiError(429, 'طلبات حجز كثيرة، حاول بعد قليل');
  const settings = await allSettings();
  if (!num(settings.reservations_enabled, 1)) bad('حجز الطاولات غير متاح حاليًا، تواصل معنا بالهاتف أو واتساب');
  const user = await sessionUser(req);
  const name = str(body.customer_name || body.name, 120), phone = cleanPhone(body.phone);
  if (!name || phone.length < 8) bad('أدخل الاسم ورقم هاتف صحيح');
  const branch = await db.prepare('SELECT * FROM branches WHERE id=? AND is_active=1').get(str(body.branch_id, 80));
  if (!branch) bad('اختر فرعًا صحيحًا');
  const maxGuests = Math.max(1, Math.floor(num(settings.reservation_max_guests, 12)));
  const guests = Math.floor(num(body.guests, 0));
  if (!(guests >= 1 && guests <= maxGuests)) bad('عدد الأفراد من 1 إلى ' + maxGuests + ' للحجز من الموقع، وللأعداد الأكبر كلمنا واتساب');
  const when = new Date(body.reserved_at || '');
  if (Number.isNaN(when.getTime())) bad('اختر تاريخ ووقت الحجز');
  if (when.getTime() < Date.now() + 30 * 60e3) bad('اختر موعدًا بعد نصف ساعة على الأقل من الآن');
  if (when.getTime() > Date.now() + 60 * 86400e3) bad('يمكن الحجز حتى 60 يومًا مقدمًا فقط');
  if (!isOpenAt(settings, when)) bad('الموعد المختار خارج مواعيد عمل المطعم (' + settings.open_time + ' – ' + settings.close_time + ')');
  const id = uid(), code = await uniqueCode('T', 'reservations');
  await db.prepare(`INSERT INTO reservations(id,code,user_id,branch_id,customer_name,phone,guests,reserved_at,notes,status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)`).run(id, code, user?.id || null, branch.id, name, phone, guests,
    when.toISOString(), str(body.notes, 600), now(), now());
  await notifyStaff('حجز طاولة جديد ' + code, name + ' — ' + guests + ' أفراد — ' + when.toISOString().slice(0, 16).replace('T', ' '), '#/admin/reservations');
  if (user) await notify(user.id, '', 'استلمنا طلب حجزك ' + code, 'الحجز قيد المراجعة وسنعلمك عند التأكيد', '#/account?tab=bookings');
  await audit(user?.id || '', 'reservation.create', 'reservation', id, code, req.socket.remoteAddress);
  send({ ok: true, reservation: await reservationRow(await db.prepare('SELECT * FROM reservations WHERE id=?').get(id)),
    message: 'استلمنا طلب الحجز وهو قيد المراجعة الآن، وليس مؤكدًا بعد. هنأكد لك من المطعم.' });
});
R('GET', '/api/reservations/track', async (req, res, { query, send }) => {
  if (!rateLimit('reservation-track:' + req.socket.remoteAddress, 60, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، انتظر قليلًا');
  const r = await db.prepare('SELECT * FROM reservations WHERE code=?').get(str(query.code, 40));
  const user = await sessionUser(req);
  if (!r || !(r.phone === cleanPhone(query.phone) || (user && (r.user_id === user.id || await isStaff(user)))))
    throw new ApiError(404, 'لم نجد حجزًا بهذا الرقم ورقم الهاتف');
  send({ reservation: await reservationRow(r) });
});
R('POST', '/api/catering', async (req, res, { body, send }) => {
  if (!rateLimit('catering:' + req.socket.remoteAddress, 10, 3600e3)) throw new ApiError(429, 'طلبات كثيرة، حاول بعد قليل');
  const settings = await allSettings();
  if (!num(settings.catering_enabled, 1)) bad('طلبات المناسبات غير متاحة حاليًا، تواصل معنا بالهاتف أو واتساب');
  const user = await sessionUser(req);
  const name = str(body.customer_name || body.name, 120), phone = cleanPhone(body.phone);
  const details = str(body.details, 2000);
  if (!name || phone.length < 8) bad('أدخل الاسم ورقم هاتف صحيح');
  if (details.length < 5) bad('اكتب تفاصيل المناسبة باختصار عشان نقدر نرد عليك صح');
  const when = new Date(body.event_date || '');
  if (Number.isNaN(when.getTime())) bad('اختر تاريخ المناسبة');
  if (when.getTime() < Date.now() + 3600e3) bad('اختر تاريخًا قادمًا للمناسبة');
  if (when.getTime() > Date.now() + 180 * 86400e3) bad('يمكن طلب المناسبة حتى 180 يومًا مقدمًا فقط');
  const guests = Math.floor(num(body.guests, 0));
  if (!(guests >= 1 && guests <= 5000)) bad('عدد الأفراد من 1 إلى 5000');
  const budget = body.budget === '' || body.budget == null ? null : num(body.budget, -1);
  if (budget !== null && !(budget >= 0 && budget <= 10000000)) bad('الميزانية التقريبية غير صالحة');
  const id = uid(), code = await uniqueCode('C', 'catering_requests');
  await db.prepare(`INSERT INTO catering_requests(id,code,user_id,customer_name,phone,event_date,guests,budget,details,status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,'new',?,?)`).run(id, code, user?.id || null, name, phone, when.toISOString(),
    guests, budget, details, now(), now());
  await notifyStaff('طلب مناسبة جديد ' + code, name + ' — ' + guests + ' أفراد', '#/admin/catering');
  if (user) await notify(user.id, '', 'استلمنا طلب المناسبة ' + code, 'هنراجع التفاصيل ونتواصل معاك', '#/account?tab=bookings');
  await audit(user?.id || '', 'catering.create', 'catering', id, code, req.socket.remoteAddress);
  send({ ok: true, catering: cateringRow(await db.prepare('SELECT * FROM catering_requests WHERE id=?').get(id)),
    message: 'وصلنا طلبك، هنراجع التفاصيل ونتواصل معاك. السعر النهائي يتحدد بعد الاتفاق على التفاصيل.' });
});
R('GET', '/api/catering/track', async (req, res, { query, send }) => {
  if (!rateLimit('catering-track:' + req.socket.remoteAddress, 60, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، انتظر قليلًا');
  const c = await db.prepare('SELECT * FROM catering_requests WHERE code=?').get(str(query.code, 40));
  const user = await sessionUser(req);
  if (!c || !(c.phone === cleanPhone(query.phone) || (user && (c.user_id === user.id || await isStaff(user)))))
    throw new ApiError(404, 'لم نجد طلب مناسبة بهذا الرقم ورقم الهاتف');
  send({ catering: cateringRow(c) });
});
R('GET', '/api/account/bookings', async (req, res, { send }) => {
  const u = await requireUser(req);
  send({
    reservations: await Promise.all((await db.prepare('SELECT * FROM reservations WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id)).map(reservationRow)),
    catering: (await db.prepare('SELECT * FROM catering_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id)).map(cateringRow),
  });
});
R('GET', '/api/account/referral', async (req, res, { send }) => {
  let u = await requireUser(req);
  if (!u.referral_code) {
    await db.prepare('UPDATE users SET referral_code=? WHERE id=?').run(await makeReferralCode(), u.id);
    u = await db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
  }
  const invited = (await db.prepare('SELECT COUNT(*) c FROM users WHERE referred_by=? AND deleted_at IS NULL').get(u.id)).c;
  const completed = (await db.prepare('SELECT COUNT(*) c FROM users WHERE referred_by=? AND referral_rewarded=1 AND deleted_at IS NULL').get(u.id)).c;
  const transactions = await db.prepare(`SELECT points, reason, order_id, created_at FROM loyalty_transactions
    WHERE user_id=? AND reason LIKE '%إحالة%' ORDER BY created_at DESC LIMIT 50`).all(u.id);
  send({ referral_code: u.referral_code, referral_points: Math.max(0, Math.floor(num(await getSetting('referral_points'), 0))),
    invited, completed, transactions, points: u.points });
});


/* محفظة العميل وبطاقات الهدايا ووردية الموظف */
R('GET', '/api/account/wallet', async (req, res, { send }) => {
  const u = await requireUser(req);
  const settings = await allSettings();
  send({ balance: await walletBalanceOf(u.id),
    wallet_enabled: !!num(settings.wallet_enabled, 1), gift_cards_enabled: !!num(settings.gift_cards_enabled, 1),
    transactions: await db.prepare(`SELECT id,amount,balance_after,kind,reason,order_id,created_at
      FROM wallet_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 100`).all(u.id) });
});
R('POST', '/api/account/wallet/redeem', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  if (!rateLimit('gift-redeem:' + u.id, 20, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، انتظر قليلًا');
  const settings = await allSettings();
  if (!num(settings.wallet_enabled, 1) || !num(settings.gift_cards_enabled, 1))
    bad('شحن بطاقات الهدايا غير متاح حاليًا، تواصل مع المطعم');
  const code = str(body.code, 60).toUpperCase();
  if (!code) bad('أدخل كود بطاقة الهدية');
  const card = await db.prepare('SELECT * FROM gift_cards WHERE code=? COLLATE NOCASE').get(code);
  if (!card || card.status === 'disabled') bad('كود بطاقة الهدية غير صحيح أو موقوف');
  if (card.status === 'redeemed') bad('بطاقة الهدية دي اتشحنت قبل كده');
  if (card.expires_at && new Date(card.expires_at).getTime() < Date.now()) bad('انتهت صلاحية بطاقة الهدية');
  const upd = await db.prepare("UPDATE gift_cards SET status='redeemed', redeemed_by=?, redeemed_at=?, updated_at=? WHERE id=? AND status='active'")
    .run(u.id, now(), now(), card.id);
  if (!runChanges(upd)) bad('بطاقة الهدية دي اتشحنت قبل كده');
  const w = await applyWallet(u.id, card.amount, 'gift_card', 'شحن بطاقة هدية ' + card.code, '', card.id, '');
  await notify(u.id, '', 'اتشحنت محفظتك', 'أضفنا ' + card.amount + ' ' + settings.currency_ar + ' من بطاقة هدية', '#/account?tab=wallet');
  await audit(u.id, 'giftcard.redeem', 'gift_card', card.id, card.code, req.socket.remoteAddress);
  send({ ok: true, amount: card.amount, balance: w.balance,
    message: 'تم شحن ' + card.amount + ' ' + settings.currency_ar + ' في محفظتك' });
});
async function shiftSummary(userId) {
  const open = await db.prepare('SELECT * FROM staff_shifts WHERE user_id=? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1').get(userId);
  const rows = await db.prepare(`SELECT * FROM staff_shifts WHERE user_id=? AND started_at>=datetime('now','-30 days')
    ORDER BY started_at DESC LIMIT 60`).all(userId);
  const hours = rows.reduce((sum, r) => sum + Math.max(0,
    (new Date(r.ended_at || now()).getTime() - new Date(r.started_at).getTime()) / 3600e3), 0);
  return { open_shift: open || null, shifts: rows, hours_30d: round2(hours) };
}
R('GET', '/api/account/shift', async (req, res, { send }) => {
  const u = await requireUser(req);
  if (!await isStaff(u)) throw new ApiError(403, 'الورديات للموظفين فقط');
  send(await shiftSummary(u.id));
});
R('POST', '/api/account/shift/clock-in', async (req, res, { send }) => {
  const u = await requireUser(req);
  if (!await isStaff(u)) throw new ApiError(403, 'الورديات للموظفين فقط');
  if (!rateLimit('shift:' + u.id, 30, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، انتظر قليلًا');
  const open = await db.prepare('SELECT * FROM staff_shifts WHERE user_id=? AND ended_at IS NULL').get(u.id);
  if (open) bad('عندك وردية مفتوحة أصلًا من ' + open.started_at.slice(11, 16));
  const id = uid();
  await db.prepare('INSERT INTO staff_shifts(id,user_id,started_at,created_at) VALUES(?,?,?,?)').run(id, u.id, now(), now());
  await audit(u.id, 'shift.clock_in', 'shift', id, '', req.socket.remoteAddress);
  send({ ok: true, ...(await shiftSummary(u.id)) });
});
R('POST', '/api/account/shift/clock-out', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  if (!await isStaff(u)) throw new ApiError(403, 'الورديات للموظفين فقط');
  if (!rateLimit('shift:' + u.id, 30, 3600e3)) throw new ApiError(429, 'محاولات كثيرة، انتظر قليلًا');
  const open = await db.prepare('SELECT * FROM staff_shifts WHERE user_id=? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1').get(u.id);
  if (!open) bad('مفيش وردية مفتوحة عشان تقفلها');
  await db.prepare('UPDATE staff_shifts SET ended_at=?, note=?, closed_by=? WHERE id=? AND ended_at IS NULL')
    .run(now(), str(body.note, 300), u.id, open.id);
  await audit(u.id, 'shift.clock_out', 'shift', open.id, '', req.socket.remoteAddress);
  send({ ok: true, ...(await shiftSummary(u.id)) });
});

/* Checkout & orders */
async function quoteOrder(body, user) {
  const branch = await db.prepare('SELECT * FROM branches WHERE id=? AND is_active=1').get(str(body.branch_id, 80));
  if (!branch) bad('اختر فرعًا صحيحًا');
  if (!branch.accepting_orders) bad('هذا الفرع لا يستقبل طلبات حاليًا');
  const fulfillment = body.fulfillment === 'pickup' ? 'pickup' : 'delivery';
  const { lines, subtotal } = await priceCartItems(body.items, branch.id);
  let deliveryFee = 0, zone = null;
  if (fulfillment === 'delivery') {
    if (body.zone_id) {
      zone = await db.prepare('SELECT * FROM delivery_zones WHERE id=? AND branch_id=? AND is_active=1').get(str(body.zone_id, 80), branch.id);
      if (!zone) bad('منطقة التوصيل غير صالحة لهذا الفرع');
      deliveryFee = zone.fee;
    } else deliveryFee = branch.delivery_fee;
  }
  const minOrder = Math.max(num(await getSetting('min_order'), 0), branch.min_order || 0, zone?.min_order || 0);
  if (subtotal < minOrder) bad('الحد الأدنى للطلب هو ' + minOrder + ' ' + await getSetting('currency_ar'));
  const phone = cleanPhone(body.phone);
  const settings = await allSettings();
  let { discount, coupon } = await couponDiscount(body.coupon_code, subtotal, user?.id, phone, lines);
  /* ساعة سعيدة: لا تجمع مع الكوبون إلا إن فعّلت الإدارة الجمع،
     وبدون جمع يطبق الأكبر منهما فقط حتى لا يخسر العميل. */
  const when = body.scheduled_at && !Number.isNaN(new Date(body.scheduled_at).getTime())
    ? new Date(body.scheduled_at) : new Date();
  const happy = happyHourInfo(settings, when);
  let happyDiscount = happyDiscountFor(happy, subtotal);
  if (happyDiscount > 0 && discount > 0 && !happy.stack_coupon) {
    if (happyDiscount > discount) { discount = 0; coupon = null; }
    else happyDiscount = 0;
  }
  happyDiscount = round2(Math.min(happyDiscount, Math.max(0, subtotal - discount)));
  let pointsUsed = 0, pointsDiscount = 0;
  if (user && num(body.points_to_use) > 0) {
    pointsUsed = Math.min(Math.floor(num(body.points_to_use)), user.points);
    pointsDiscount = round2(Math.min(pointsUsed * num(settings.point_value_egp, 1),
      Math.max(0, subtotal - discount - happyDiscount)));
    pointsUsed = Math.ceil(pointsDiscount / Math.max(0.01, num(settings.point_value_egp, 1)));
  }
  const tax = round2(Math.max(0, subtotal - discount - happyDiscount - pointsDiscount) * num(settings.tax_percent, 0) / 100);
  const pm = await db.prepare('SELECT * FROM payment_methods WHERE code=? AND is_enabled=1').get(str(body.payment_method, 60));
  if (!pm) bad('طريقة الدفع غير متاحة');
  if (pm.type === 'gateway' && !capabilities().gateway)
    bad('الدفع بالبطاقة غير مفعّل بعد لعدم ربط بوابة دفع معتمدة، اختر طريقة أخرى');
  const paymentFee = round2(pm.fee || 0);
  const total = round2(Math.max(0, subtotal - discount - happyDiscount - pointsDiscount + deliveryFee + tax + paymentFee));
  /* محفظة العميل: جزء أو كل الإجمالي، محسوب من الرصيد الحقيقي على الخادم */
  const walletRequested = body.use_wallet ? Number.MAX_SAFE_INTEGER : num(body.wallet_amount, 0);
  let walletUsed = 0, walletBalance = 0;
  if (walletRequested > 0) {
    if (!user) bad('سجّل الدخول لاستخدام رصيد محفظتك');
    if (!num(settings.wallet_enabled, 1)) bad('استخدام المحفظة غير متاح حاليًا');
    walletBalance = await walletBalanceOf(user.id);
    walletUsed = round2(Math.min(walletRequested, walletBalance, total));
  } else if (user) walletBalance = await walletBalanceOf(user.id);
  return { branch, fulfillment, lines, subtotal, discount, coupon, happy, happyDiscount, pointsUsed, pointsDiscount,
    deliveryFee, tax, pm, paymentFee, total, zone, walletUsed, walletBalance, dueAmount: round2(total - walletUsed) };
}
R('POST', '/api/checkout/quote', async (req, res, { body, send }) => {
  const q = await quoteOrder(body, await sessionUser(req));
  send({ subtotal: q.subtotal, discount: q.discount, happy_discount: q.happyDiscount, happy_hour: q.happy,
    points_discount: q.pointsDiscount, points_used: q.pointsUsed,
    delivery_fee: q.deliveryFee, tax: q.tax, payment_fee: q.paymentFee, total: q.total,
    wallet_used: q.walletUsed, wallet_balance: q.walletBalance, due_amount: q.dueAmount, lines: q.lines });
});
R('POST', '/api/orders', async (req, res, { body, send }) => {
  if (!rateLimit('order:' + req.socket.remoteAddress, 30, 3600e3)) throw new ApiError(429, 'طلبات كثيرة في وقت قصير');
  const user = await sessionUser(req);
  const name = str(body.customer_name, 120), phone = cleanPhone(body.phone);
  if (!name || phone.length < 8) bad('أدخل الاسم ورقم هاتف صحيح');
  const q = await quoteOrder(body, user);
  if (q.fulfillment === 'delivery' && !str(body.address, 500)) bad('أدخل عنوان التوصيل');
  if (q.pm.requires_proof && q.dueAmount > 0 && !str(body.payment_proof, 200)) bad('ارفع إثبات الدفع لإتمام الطلب بهذه الطريقة');
  const channel = body.channel === 'whatsapp' ? 'whatsapp' : 'web';
  if (channel === 'whatsapp' && !cleanPhone(await getSetting('whatsapp')))
    bad('رقم واتساب المطعم غير مضبوط بعد من لوحة الإدارة');
  const id = uid();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let code; do { code = 'R-' + stamp + '-' + crypto.randomInt(1000, 10000); }
  while (await db.prepare('SELECT 1 FROM orders WHERE code=?').get(code));
  const invoiceNo = 'INV-' + stamp + '-' + code.slice(-4);
  const scheduled = body.scheduled_at ? await validateScheduled(body.scheduled_at) : null;
  await withTx(async () => {
    const deliveryCode = q.fulfillment === 'delivery' ? makeDeliveryCode() : '';
    const initialPayStatus = q.dueAmount <= 0 ? 'paid' : q.pm.requires_proof ? 'proof_submitted' : 'unpaid';
    await db.prepare(`INSERT INTO orders(id,code,invoice_no,user_id,branch_id,customer_name,phone,email,fulfillment,address,lat,lng,scheduled_at,channel,
      status,payment_method,payment_status,payment_proof,subtotal,discount,coupon_code,points_used,points_discount,happy_discount,wallet_used,delivery_fee,tax,payment_fee,total,delivery_code,notes,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, code, invoiceNo, user?.id || null, q.branch.id, name, phone,
      str(body.email, 160), q.fulfillment, str(body.address, 500),
      body.lat === '' || body.lat == null ? null : num(body.lat), body.lng === '' || body.lng == null ? null : num(body.lng),
      scheduled, channel, 'new', q.pm.code, initialPayStatus, str(body.payment_proof, 200),
      q.subtotal, q.discount, q.coupon?.code || '', q.pointsUsed, q.pointsDiscount, q.happyDiscount, q.walletUsed,
      q.deliveryFee, q.tax, q.paymentFee, q.total, deliveryCode,
      str(body.notes, 600), now(), now());
    const insI = db.prepare('INSERT INTO order_items(id,order_id,product_id,name_ar,name_en,unit_price,qty,options,removed,notes,line_total) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    for (const l of q.lines) {
      await insI.run(uid(), id, l.product_id, l.name_ar, l.name_en, l.unit_price, l.qty, JSON.stringify(l.options), l.removed, l.notes, l.line_total);
      if (l.track_stock) await db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(l.qty, l.product_id);
    }
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), id, 'new', channel === 'whatsapp' ? 'أُنشئ الطلب وبانتظار تأكيد المطعم بعد استلام رسالة واتساب' : 'تم استلام الطلب', user?.id || '', now());
    await db.prepare(`INSERT INTO payments(id,order_id,method,amount,status,proof,kind,created_at,updated_at)
      VALUES(?,?,?,?,?,?,'payment',?,?)`)
      .run(uid(), id, q.dueAmount <= 0 && q.walletUsed > 0 ? 'wallet_balance' : q.pm.code, q.dueAmount,
        q.dueAmount <= 0 ? 'paid' : q.pm.requires_proof ? 'proof_submitted' : 'unpaid',
        str(body.payment_proof, 200), now(), now());
    if (user && q.walletUsed > 0)
      await applyWallet(user.id, -q.walletUsed, 'order', 'دفع من المحفظة لطلب ' + code, id, '', '');
    if (q.coupon) await db.prepare('INSERT INTO coupon_usages(id,coupon_id,user_id,order_id,phone,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), q.coupon.id, user?.id || '', id, phone, now());
    if (user && q.pointsUsed) {
      await db.prepare('UPDATE users SET points=points-? WHERE id=?').run(q.pointsUsed, user.id);
      await db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
        .run(uid(), user.id, id, -q.pointsUsed, 'استبدال نقاط في طلب ' + code, now());
    }
    if (user) await db.prepare('UPDATE carts SET items=? WHERE user_id=?').run('[]', user.id);
  });
  const order = await db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  await notifyStaff('طلب جديد ' + code, name + ' — ' + q.total + ' ' + await getSetting('currency_ar'), '#/admin/orders');
  if (user) await notify(user.id, '', 'تم استلام طلبك ' + code, 'سنعلمك عند تأكيده وتغيّر حالته', '#/track?code=' + code);
  await audit(user?.id || '', 'order.create', 'order', id, code, req.socket.remoteAddress);
  const waNumber = cleanPhone(await getSetting('whatsapp')).replace(/^\+/, '');
  send({
    ok: true, order: await orderRow(order, true, user, { showDeliveryCode: true }),
    whatsapp_url: channel === 'whatsapp' && waNumber
      ? 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(await whatsappMessage(order)) : null,
    message: channel === 'whatsapp'
      ? 'تم تسجيل طلبك بحالة «جديد». فتح واتساب لا يعني التأكيد؛ سيؤكده المطعم بعد استلام رسالتك.'
      : 'تم استلام طلبك، وسيؤكده المطعم قريبًا.',
  });
});
R('GET', '/api/orders/track', async (req, res, { query, send }) => {
  const code = str(query.code, 40), phone = cleanPhone(query.phone);
  const o = await db.prepare('SELECT * FROM orders WHERE code=?').get(code);
  const user = await sessionUser(req);
  if (!o || !(o.phone === phone || (user && (o.user_id === user.id || await isStaff(user)))))
    throw new ApiError(404, 'لم نجد طلبًا بهذا الرقم ورقم الهاتف');
  send({ order: await orderRow(o, true, user, { showDeliveryCode: true }) });
});
R('POST', '/api/orders/:id/reorder', async (req, res, { params, send }) => {
  const u = await requireUser(req);
  const o = await db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(params.id, u.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  const items = [];
  for (const i of await db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)) {
    const p = await db.prepare('SELECT is_available FROM products WHERE id=?').get(i.product_id);
    if (p && p.is_available) items.push({ product_id: i.product_id, qty: i.qty, option_ids: JSON.parse(i.options || '[]').map(x => x.id), removed: i.removed, notes: i.notes });
  }
  send({ items });
});
R('POST', '/api/reviews', async (req, res, { body, send }) => {
  const u = await requireUser(req);
  const rating = Math.floor(num(body.rating));
  if (rating < 1 || rating > 5) bad('اختر تقييمًا من 1 إلى 5');
  const order = await db.prepare("SELECT * FROM orders WHERE id=? AND user_id=? AND status='delivered'").get(str(body.order_id, 80), u.id);
  if (!order) bad('يمكن التقييم فقط بعد تسليم طلبك');
  const item = await db.prepare('SELECT 1 FROM order_items WHERE order_id=? AND product_id=?').get(order.id, str(body.product_id, 80));
  if (!item) bad('هذا المنتج لم يكن في طلبك');
  const status = await getSetting('reviews_auto_approve') ? 'approved' : 'pending';
  try {
    await db.prepare('INSERT INTO reviews(id,user_id,order_id,product_id,rating,comment,image,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(uid(), u.id, order.id, str(body.product_id, 80), rating, str(body.comment, 1000), str(body.image, 300), status, now());
  } catch { bad('قيّمت هذا المنتج في هذا الطلب من قبل'); }
  send({ ok: true, status, message: status === 'approved' ? 'شكرًا، نُشر تقييمك' : 'شكرًا، تقييمك بانتظار مراجعة الإدارة' });
});
/* رفع الصور: عامة للمنتجات والشعار، وخاصة لإثباتات الدفع */
R('POST', '/api/upload', async (req, res, { body, send }) => {
  const data = String(body.data || '');
  const m = data.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) bad('ارفع صورة بصيغة PNG أو JPG أو WEBP أو GIF');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) bad('حجم الصورة أكبر من 5 ميجا');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '.' + ext;
  const mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  if (body.private) {
    await db.prepare('INSERT INTO files(id,kind,name,mime,data,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), 'private', name, mime, m[2], now());
    return send({ ok: true, file: name });
  }
  const user = await sessionUser(req);
  if (!user || !(await isStaff(user))) throw new ApiError(403, 'رفع الصور العامة للإدارة فقط');
  await db.prepare('INSERT INTO files(id,kind,name,mime,data,created_at) VALUES(?,?,?,?,?,?)')
    .run(uid(), 'public', name, mime, m[2], now());
  send({ ok: true, url: '/uploads/' + name });
});
R('POST', '/api/payments/webhook/:provider', async (req, res, { params, body, send }) => {
  const secret = process.env.GATEWAY_WEBHOOK_SECRET;
  if (!secret || !capabilities().gateway)
    throw new ApiError(501, 'بوابة الدفع غير مربوطة بعد بمفاتيحها الحقيقية');
  const sig = String(req.headers['x-webhook-signature'] || '');
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');
  if (!sig || !crypto.timingSafeEqual(Buffer.from(sig.padEnd(expected.length).slice(0, expected.length)), Buffer.from(expected)))
    throw new ApiError(401, 'توقيع غير صالح');
  const order = await db.prepare('SELECT * FROM orders WHERE code=?').get(str(body.order_code, 40));
  if (!order) throw new ApiError(404, 'الطلب غير موجود');
  const paid = body.status === 'paid' || body.status === 'success';
  if (paid) {
    const due = paymentSummary(order).due_amount;
    if (due > 0) await collectPayment(order, due, order.payment_method, str(body.reference, 120), '', 'تأكيد بوابة الدفع');
    else await refreshOrderPayment(order.id);
  } else if (!num(order.paid_amount)) {
    await db.prepare("UPDATE orders SET payment_status='failed', updated_at=? WHERE id=?").run(now(), order.id);
    await db.prepare("UPDATE payments SET status='failed', reference=?, updated_at=? WHERE order_id=? AND status IN ('unpaid','proof_submitted')")
      .run(str(body.reference, 120), now(), order.id);
  }
  await audit('', 'payment.webhook', 'order', order.id, params.provider + ':' + body.status, req.socket.remoteAddress);
  send({ ok: true });
});

/* ---------------- Admin ---------------- */
async function scopedOrderFilter(user) {
  const perms = await userPermissions(user.id);
  if (perms.has('orders.view')) return { where: '1=1', args: [] };
  if (perms.has('kitchen.view')) return { where: "status IN ('confirmed','preparing','ready')", args: [] };
  if (perms.has('delivery.view')) return { where: "assigned_to=? AND status IN ('ready','out_for_delivery','delivered')", args: [user.id] };
  return null;
}
R('GET', '/api/admin/dashboard', async (req, res, { send }) => {
  const dashUser = await requirePerm(req, 'dashboard.view');
  const dashPerms = await userPermissions(dashUser.id);
  const one = async sql => await db.prepare(sql).get();
  const sales = await one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE status NOT IN ('cancelled')");
  const today = await one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE date(created_at)=date('now') AND status<>'cancelled'");
  const yesterday = await one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE date(created_at)=date('now','-1 day') AND status<>'cancelled'");
  const statusCounts = {};
  for (const r of await db.prepare('SELECT status, COUNT(*) c FROM orders GROUP BY status').all()) statusCounts[r.status] = r.c;
  const series = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const r = await db.prepare("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE date(created_at)=? AND status<>'cancelled'").get(d);
    series.push({ date: d, sales: round2(r.s), orders: r.c });
  }
  const dailyGoalValue = num(await getSetting('daily_sales_goal'), 0);
  const dashSettings = await allSettings();
  send({
    total_sales: round2(sales.s), total_orders: sales.c,
    today_sales: round2(today.s), today_orders: today.c,
    yesterday_sales: round2(yesterday.s), yesterday_orders: yesterday.c,
    status_counts: statusCounts,
    new_orders: (await one("SELECT COUNT(*) c FROM orders WHERE status='new'")).c,
    completed_orders: (await one("SELECT COUNT(*) c FROM orders WHERE status='delivered'")).c,
    cancelled_orders: (await one("SELECT COUNT(*) c FROM orders WHERE status='cancelled'")).c,
    avg_order: sales.c ? round2(sales.s / sales.c) : 0,
    customers: (await one("SELECT COUNT(DISTINCT u.id) c FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.slug='customer' AND u.deleted_at IS NULL")).c,
    week_sales: round2((await one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE created_at>=datetime('now','-7 days') AND status<>'cancelled'")).s),
    month_sales: round2((await one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE created_at>=datetime('now','-30 days') AND status<>'cancelled'")).s),
    series,
    top_products: await db.prepare(`SELECT oi.name_ar, oi.name_en, SUM(oi.qty) qty, SUM(oi.line_total) revenue FROM order_items oi
      JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' GROUP BY oi.product_id ORDER BY qty DESC LIMIT 8`).all(),
    recent_orders: await Promise.all((await db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8').all()).map(async o => await orderRow(o, false, dashUser))),
    low_stock: await db.prepare('SELECT id,name_ar,name_en,stock FROM products WHERE track_stock=1 AND stock<=? AND is_available=1 ORDER BY stock LIMIT 20')
      .all(Math.max(0, Math.floor(num(await getSetting('low_stock_threshold'), 5)))),
    today_cancelled: (await one("SELECT COUNT(*) c FROM orders WHERE date(created_at)=date('now') AND status='cancelled'")).c,
    yesterday_cancelled: (await one("SELECT COUNT(*) c FROM orders WHERE date(created_at)=date('now','-1 day') AND status='cancelled'")).c,
    today_avg: today.c ? round2(today.s / today.c) : 0,
    yesterday_avg: yesterday.c ? round2(yesterday.s / yesterday.c) : 0,
    top_today: await db.prepare(`SELECT oi.name_ar, oi.name_en, SUM(oi.qty) qty, SUM(oi.line_total) revenue FROM order_items oi
      JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' AND date(o.created_at)=date('now')
      GROUP BY oi.product_id ORDER BY qty DESC LIMIT 5`).all(),
    top_week: await db.prepare(`SELECT oi.name_ar, oi.name_en, SUM(oi.qty) qty, SUM(oi.line_total) revenue FROM order_items oi
      JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' AND o.created_at>=datetime('now','-7 days')
      GROUP BY oi.product_id ORDER BY qty DESC LIMIT 5`).all(),
    peak_hours: await db.prepare(`SELECT CAST(strftime('%H', created_at) AS INTEGER) hour, COUNT(*) orders, COALESCE(SUM(total),0) sales
      FROM orders WHERE status<>'cancelled' AND created_at>=datetime('now','-30 days') GROUP BY hour ORDER BY orders DESC LIMIT 5`).all(),
    top_branches: await db.prepare(`SELECT b.name_ar, b.name_en, COUNT(o.id) orders, COALESCE(SUM(o.total),0) sales
      FROM branches b LEFT JOIN orders o ON o.branch_id=b.id AND o.status<>'cancelled' AND o.created_at>=datetime('now','-30 days')
      GROUP BY b.id ORDER BY orders DESC LIMIT 5`).all(),
    attention: {
      late_orders: dashPerms.has('orders.view') ? (await db.prepare("SELECT * FROM orders WHERE status IN ('new','confirmed','preparing')").all())
        .filter(o => lateInfo(o, dashSettings).is_late).length : 0,
      pending_reservations: dashPerms.has('reservations.view')
        ? (await one("SELECT COUNT(*) c FROM reservations WHERE status='pending'")).c : 0,
      new_catering: dashPerms.has('catering.view')
        ? (await one("SELECT COUNT(*) c FROM catering_requests WHERE status='new'")).c : 0,
      new_orders: (await one("SELECT COUNT(*) c FROM orders WHERE status='new'")).c,
      pending_payments: dashPerms.has('payments.view') ? (await one("SELECT COUNT(*) c FROM orders WHERE payment_status='proof_submitted'")).c : 0,
      pending_reviews: dashPerms.has('reviews.moderate') ? (await one("SELECT COUNT(*) c FROM reviews WHERE status='pending'")).c : 0,
      low_stock: (await db.prepare('SELECT COUNT(*) c FROM products WHERE track_stock=1 AND stock<=? AND stock>0 AND is_available=1')
        .get(Math.max(0, Math.floor(num(await getSetting('low_stock_threshold'), 5))))).c,
      out_of_stock: (await one('SELECT COUNT(*) c FROM products WHERE track_stock=1 AND stock<=0 AND is_available=1')).c,
      abandoned_carts: dashPerms.has('abandoned.view') ? (await abandonedCarts()).length : 0,
      partially_paid: dashPerms.has('payments.view')
        ? (await one("SELECT COUNT(*) c FROM orders WHERE payment_status IN ('partially_paid','partially_refunded') AND status<>'cancelled'")).c : 0,
    },
    wallet_liability: dashPerms.has('wallet.view')
      ? round2((await one('SELECT COALESCE(SUM(wallet_balance),0) s FROM users WHERE deleted_at IS NULL')).s) : null,
    gift_cards_active: dashPerms.has('giftcards.view')
      ? (await one("SELECT COUNT(*) c FROM gift_cards WHERE status='active'")).c : null,
    present_staff: dashPerms.has('shifts.view')
      ? (await one('SELECT COUNT(*) c FROM staff_shifts WHERE ended_at IS NULL')).c : null,
    daily_goal: dailyGoalValue > 0 ? { goal: dailyGoalValue, today: round2(today.s), percent: Math.min(100, Math.round(today.s / dailyGoalValue * 100)) } : null,
    recent_activity: dashPerms.has('audit.view')
      ? await db.prepare(`SELECT a.action,a.entity,a.details,a.created_at,u.name user_name FROM audit_logs a
          LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 8`).all() : [],
    pending_reviews: (await one("SELECT COUNT(*) c FROM reviews WHERE status='pending'")).c,
    pending_payments: (await one("SELECT COUNT(*) c FROM orders WHERE payment_status='proof_submitted'")).c,
  });
});
/* Lightweight live pulse for the admin panel (new-order alerts) */
R('GET', '/api/admin/live', async (req, res, { send }) => {
  const user = await requireUser(req);
  if (!rateLimit('admin-live:' + user.id, 180, 60e3)) throw new ApiError(429, 'طلبات كثيرة، انتظر قليلًا');
  const perms = await userPermissions(user.id);
  const scope = await scopedOrderFilter(user);
  let newOrders = 0, latest = null;
  if (scope) {
    newOrders = (await db.prepare("SELECT COUNT(*) c FROM orders WHERE status='new' AND " + scope.where).get(...scope.args)).c;
    latest = await db.prepare('SELECT id, code, customer_name, total, created_at FROM orders WHERE ' + scope.where +
      ' ORDER BY created_at DESC LIMIT 1').get(...scope.args) || null;
  }
  const liveSettings = await allSettings();
  send({
    new_orders: newOrders,
    latest_order: latest,
    pending_payments: perms.has('payments.view')
      ? (await db.prepare("SELECT COUNT(*) c FROM orders WHERE payment_status='proof_submitted'").get()).c : 0,
    pending_reviews: perms.has('reviews.moderate')
      ? (await db.prepare("SELECT COUNT(*) c FROM reviews WHERE status='pending'").get()).c : 0,
    pending_reservations: perms.has('reservations.view')
      ? (await db.prepare("SELECT COUNT(*) c FROM reservations WHERE status='pending'").get()).c : 0,
    new_catering: perms.has('catering.view')
      ? (await db.prepare("SELECT COUNT(*) c FROM catering_requests WHERE status='new'").get()).c : 0,
    late_orders: scope && perms.has('orders.view')
      ? (await db.prepare("SELECT * FROM orders WHERE status IN ('new','confirmed','preparing')").all())
          .filter(o => lateInfo(o, liveSettings).is_late).length : 0,
    abandoned_carts: perms.has('abandoned.view') ? (await abandonedCarts()).length : 0,
    partially_paid: perms.has('payments.view')
      ? (await db.prepare("SELECT COUNT(*) c FROM orders WHERE payment_status IN ('partially_paid','partially_refunded') AND status<>'cancelled'").get()).c : 0,
    present_staff: perms.has('shifts.view')
      ? (await db.prepare('SELECT COUNT(*) c FROM staff_shifts WHERE ended_at IS NULL').get()).c : 0,
    server_time: now(),
  });
});
/* Permission-aware global admin search: orders / products / customers */
R('GET', '/api/admin/search', async (req, res, { query, send }) => {
  const user = await requireUser(req);
  if (!rateLimit('admin-search:' + user.id, 120, 60e3)) throw new ApiError(429, 'عمليات بحث كثيرة، انتظر قليلًا');
  const q = str(query.q, 80).toLowerCase();
  if (q.length < 2) return send({ orders: [], products: [], customers: [], reservations: [], catering: [], gift_cards: [], abandoned_carts: [] });
  const perms = await userPermissions(user.id);
  const scope = await scopedOrderFilter(user);
  let orders = [], products = [], customers = [], reservations = [], catering = [], giftCards = [], abandoned = [];
  if (scope) {
    orders = (await db.prepare('SELECT id, code, customer_name, phone, status, total, created_at FROM orders WHERE ' + scope.where +
      ' ORDER BY created_at DESC LIMIT 300').all(...scope.args))
      .filter(o => (o.code + ' ' + o.customer_name + ' ' + o.phone).toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('products.view')) {
    products = (await db.prepare('SELECT id, name_ar, name_en, price, image, is_available FROM products ORDER BY sort LIMIT 500').all())
      .filter(p => (p.name_ar + ' ' + (p.name_en || '')).toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('customers.view')) {
    customers = (await db.prepare(`SELECT u.id, u.name, u.email, u.phone FROM users u
      JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
      WHERE r.slug='customer' AND u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT 500`).all())
      .filter(u => (u.name + ' ' + (u.email || '') + ' ' + (u.phone || '')).toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('reservations.view')) {
    reservations = (await db.prepare('SELECT id, code, customer_name, phone, status, guests, reserved_at FROM reservations ORDER BY created_at DESC LIMIT 300').all())
      .filter(r => (r.code + ' ' + r.customer_name + ' ' + r.phone).toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('catering.view')) {
    catering = (await db.prepare('SELECT id, code, customer_name, phone, status, guests, event_date FROM catering_requests ORDER BY created_at DESC LIMIT 300').all())
      .filter(c => (c.code + ' ' + c.customer_name + ' ' + c.phone).toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('giftcards.view')) {
    giftCards = (await db.prepare('SELECT id, code, amount, status, expires_at, created_at FROM gift_cards ORDER BY created_at DESC LIMIT 500').all())
      .filter(g => g.code.toLowerCase().includes(q)).slice(0, 8);
  }
  if (perms.has('abandoned.view')) {
    abandoned = (await abandonedCarts())
      .filter(c => (c.name + ' ' + (c.phone || '') + ' ' + (c.email || '')).toLowerCase().includes(q)).slice(0, 8);
  }
  if (!scope && !perms.has('products.view') && !perms.has('customers.view') && !perms.has('reservations.view')
      && !perms.has('catering.view') && !perms.has('giftcards.view') && !perms.has('abandoned.view'))
    throw new ApiError(403, 'ليس لديك صلاحية البحث في لوحة الإدارة');
  send({ orders, products, customers, reservations, catering, gift_cards: giftCards, abandoned_carts: abandoned });
});
R('GET', '/api/admin/orders', async (req, res, { query, send }) => {
  const user = await requireUser(req);
  const scope = await scopedOrderFilter(user);
  if (!scope) throw new ApiError(403, 'ليس لديك صلاحية عرض الطلبات');
  let rows = await db.prepare('SELECT * FROM orders WHERE ' + scope.where + ' ORDER BY created_at DESC LIMIT 500').all(...scope.args);
  if (query.status) rows = rows.filter(o => o.status === query.status);
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(o => (o.code + ' ' + o.customer_name + ' ' + o.phone).toLowerCase().includes(t)); }
  if (query.from) rows = rows.filter(o => o.created_at >= query.from);
  if (query.to) rows = rows.filter(o => o.created_at <= query.to + 'T23:59:59');
  if (query.branch) rows = rows.filter(o => o.branch_id === query.branch);
  if (query.filter === 'late') { const st = await allSettings(); rows = rows.filter(o => lateInfo(o, st).is_late); }
  if (query.filter === 'today') rows = rows.filter(o => o.created_at.slice(0, 10) === new Date().toISOString().slice(0, 10));
  if (query.filter === 'payment_pending') rows = rows.filter(o => ['proof_submitted', 'partially_paid', 'partially_refunded'].includes(o.payment_status));
  send({ orders: await Promise.all(rows.map(async o => await orderRow(o, true, user))) });
});
R('GET', '/api/admin/orders/:id', async (req, res, { params, send }) => {
  const user = await requireUser(req);
  const scope = await scopedOrderFilter(user);
  if (!scope) throw new ApiError(403, 'ليس لديك صلاحية عرض الطلبات');
  const o = await db.prepare('SELECT * FROM orders WHERE id=? AND ' + scope.where).get(params.id, ...scope.args);
  if (!o) throw new ApiError(404, 'الطلب غير موجود أو خارج نطاق صلاحيتك');
  send({ order: await orderRow(o, true, user) });
});
R('PATCH', '/api/admin/orders/:id', async (req, res, { params, body, send }) => {
  const user = await requireUser(req);
  const perms = await userPermissions(user.id);
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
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
    if (body.status === 'delivered' && o.fulfillment === 'delivery' && o.delivery_code && !o.delivery_code_used_at) {
      const codeOk = str(body.delivery_code, 10) === String(o.delivery_code);
      if (!codeOk) {
        if (deliveryOnly || !perms.has('orders.manage'))
          bad('رمز التسليم غير صحيح، اطلب الرمز المكوّن من 4 أرقام من العميل');
        if (!body.delivery_override || !str(body.note, 300))
          bad('أدخل رمز التسليم، أو فعّل تجاوز الإدارة واكتب سببه في الملاحظة');
        await audit(user.id, 'order.delivery_override', 'order', o.id, str(body.note, 300), req.socket.remoteAddress);
      }
      sets.push('delivery_code_used_at=?'); args.push(now());
    }
    if (body.status === 'cancelled') {
      if (!str(body.cancel_reason, 300)) bad('اكتب سبب الإلغاء');
      sets.push('cancel_reason=?'); args.push(str(body.cancel_reason, 300));
      for (const i of await db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)) {
        const p = await db.prepare('SELECT track_stock FROM products WHERE id=?').get(i.product_id);
        if (p?.track_stock) await db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(i.qty, i.product_id);
      }
      if (o.user_id && o.points_used) {
        await db.prepare('UPDATE users SET points=points+? WHERE id=?').run(o.points_used, o.user_id);
        await db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
          .run(uid(), o.user_id, o.id, o.points_used, 'إرجاع نقاط طلب ملغي ' + o.code, now());
      }
      if (o.user_id && num(o.wallet_used) > 0) {
        const already = await db.prepare("SELECT 1 FROM wallet_transactions WHERE order_id=? AND kind='order_cancel_refund'").get(o.id);
        if (!already) {
          await applyWallet(o.user_id, num(o.wallet_used), 'order_cancel_refund',
            'إرجاع محفظة طلب ملغي ' + o.code, o.id, '', user.id);
          await notify(o.user_id, '', 'رجع رصيد محفظتك', 'أرجعنا ' + o.wallet_used + ' لمحفظتك بعد إلغاء طلب ' + o.code, '#/account?tab=wallet');
        }
      }
      if (o.coupon_code) await db.prepare('DELETE FROM coupon_usages WHERE order_id=?').run(o.id);
    }
    if (body.status === 'delivered' && o.user_id) {
      const earn = Math.floor(o.total * num(await getSetting('points_per_egp'), 0));
      if (earn > 0 && !await db.prepare("SELECT 1 FROM loyalty_transactions WHERE order_id=? AND points>0").get(o.id)) {
        await db.prepare('UPDATE users SET points=points+? WHERE id=?').run(earn, o.user_id);
        await db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
          .run(uid(), o.user_id, o.id, earn, 'نقاط طلب ' + o.code, now());
      }
      /* مكافأة إحالة مرة واحدة عند أول طلب مسلّم للمدعو، للطرفين، حسب إعداد الإدارة */
      const buyer = await db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);
      if (buyer && buyer.referred_by && !buyer.referral_rewarded && buyer.referred_by !== buyer.id) {
        const priorDelivered = (await db.prepare("SELECT COUNT(*) c FROM orders WHERE user_id=? AND status='delivered' AND id<>?").get(buyer.id, o.id)).c;
        if (!priorDelivered) {
          await db.prepare('UPDATE users SET referral_rewarded=1 WHERE id=?').run(buyer.id);
          const reward = Math.max(0, Math.floor(num(await getSetting('referral_points'), 0)));
          const referrer = await db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(buyer.referred_by);
          if (reward > 0 && referrer) {
            for (const [uid2, reason] of [[buyer.id, 'نقاط إحالة — أول طلب مسلّم ' + o.code],
                                         [referrer.id, 'نقاط إحالة — صديقك أكمل أول طلب']]) {
              await db.prepare('UPDATE users SET points=points+? WHERE id=?').run(reward, uid2);
              await db.prepare('INSERT INTO loyalty_transactions(id,user_id,order_id,points,reason,created_at) VALUES(?,?,?,?,?,?)')
                .run(uid(), uid2, o.id, reward, reason, now());
              await notify(uid2, '', 'نقاط إحالة جديدة', 'أضفنا ' + reward + ' نقطة لحسابك', '#/account?tab=referral');
            }
          }
        }
      }
      if (o.payment_method.startsWith('cash')) {
        const due = paymentSummary(o).due_amount;
        if (due > 0) await collectPayment(o, due, o.payment_method, '', user.id, 'تحصيل نقدي عند التسليم');
      }
    }
    sets.push('status=?'); args.push(body.status);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), o.id, body.status, str(body.note, 300), user.id, now());
    if (o.user_id) await notify(o.user_id, '', 'تحديث طلبك ' + o.code,
      body.status === 'out_for_delivery' && o.delivery_code
        ? 'طلبك خرج للتوصيل. رمز التسليم: ' + o.delivery_code + ' — اديه لموظف التوصيل عند الاستلام'
        : 'الحالة الآن: ' + STATUS_AR[body.status], '#/track?code=' + o.code);
    if (body.status === 'cancelled') await notifyStaff('أُلغي طلب ' + o.code, str(body.cancel_reason, 300), '#/admin/orders');
  }
  if (body.assigned_to !== undefined) {
    if (!perms.has('orders.assign')) throw new ApiError(403, 'ليس لديك صلاحية إسناد الطلبات');
    const assigneeId = str(body.assigned_to, 80);
    if (assigneeId) {
      const assignee = await db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL AND is_active=1').get(assigneeId);
      if (!assignee || !await isStaff(assignee)) bad('اختر موظفًا صحيحًا للإسناد');
      if (o.fulfillment === 'delivery') {
        const aPerms = await userPermissions(assigneeId);
        if (!aPerms.has('delivery.view') && !aPerms.has('delivery.update') && !aPerms.has('orders.manage'))
          bad('موظف التوصيل لازم يكون عنده صلاحية التوصيل');
        if (!o.delivery_code) { sets.push('delivery_code=?'); args.push(makeDeliveryCode()); }
      }
      await notify(assigneeId, '', 'أُسند إليك طلب ' + o.code, o.customer_name + ' — ' + o.address, '#/admin/delivery');
      if (o.user_id) await notify(o.user_id, '', 'طلبك ' + o.code + ' مع موظف التوصيل',
        assignee.name + ' هيوصّل طلبك' + (o.delivery_code ? '، ورمز التسليم في صفحة تتبع الطلب' : ''), '#/track?code=' + o.code);
    }
    sets.push('assigned_to=?'); args.push(assigneeId);
  }
  if (body.internal_notes !== undefined) {
    if (!perms.has('orders.manage')) throw new ApiError(403, 'ليس لديك صلاحية الملاحظات الداخلية');
    sets.push('internal_notes=?'); args.push(str(body.internal_notes, 1000));
  }
  if (body.payment_status !== undefined && body.payment_status !== o.payment_status) {
    if (!perms.has('payments.manage')) throw new ApiError(403, 'ليس لديك صلاحية إدارة المدفوعات');
    if (!['unpaid', 'proof_submitted', 'paid', 'failed'].includes(body.payment_status))
      bad('الاسترداد يتم من زر الاسترداد في تفاصيل الطلب حتى يُسجل بمبلغ وسبب');
    if (body.payment_status === 'paid') {
      const due = paymentSummary(o).due_amount;
      if (due > 0) await collectPayment(o, due, o.payment_method, '', user.id, 'تأكيد دفع كامل من الإدارة');
      else await refreshOrderPayment(o.id);
    } else {
      if (num(o.paid_amount) > 0 || num(o.refunded_amount) > 0)
        bad('في دفعات مسجلة على الطلب، عالجها بالاسترداد لا بتغيير الحالة يدويًا');
      sets.push('payment_status=?'); args.push(body.payment_status);
      await db.prepare("UPDATE payments SET status=?, updated_at=? WHERE order_id=? AND status IN ('unpaid','proof_submitted','failed')")
        .run(body.payment_status, now(), o.id);
    }
  }
  if (sets.length) {
    await db.prepare('UPDATE orders SET ' + sets.join(',') + ', updated_at=? WHERE id=?').run(...args, now(), o.id);
    await audit(user.id, 'order.update', 'order', o.id, JSON.stringify(body).slice(0, 500), req.socket.remoteAddress);
  }
  send({ ok: true, order: await orderRow(await db.prepare('SELECT * FROM orders WHERE id=?').get(o.id), true, user) });
});
/* إجراءات جماعية آمنة: تأكيد الطلبات الجديدة فقط، وتخطي الباقي دون كسره */
R('POST', '/api/admin/orders/bulk', async (req, res, { body, send }) => {
  const user = await requirePerm(req, 'orders.manage');
  if (!rateLimit('orders-bulk:' + user.id, 60, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0, 100) : [];
  if (!ids.length) bad('اختر طلبًا واحدًا على الأقل');
  if (body.action !== 'confirm') bad('إجراء جماعي غير معروف');
  let updated = 0; const skipped = [];
  for (const id of ids) {
    const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    if (!o || o.status !== 'new') { skipped.push(o?.code || id); continue; }
    await db.prepare("UPDATE orders SET status='confirmed', updated_at=? WHERE id=?").run(now(), id);
    await db.prepare('INSERT INTO order_history(id,order_id,status,note,actor_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(uid(), id, 'confirmed', 'تأكيد جماعي من لوحة الإدارة', user.id, now());
    if (o.user_id) await notify(o.user_id, '', 'تحديث طلبك ' + o.code, 'الحالة الآن: تم التأكيد', '#/track?code=' + o.code);
    updated++;
  }
  await audit(user.id, 'orders.bulk_confirm', 'order', '', updated + ' طلب', req.socket.remoteAddress);
  send({ ok: true, updated, skipped });
});

/* دفعات جزئية واسترداد ومحفظة وبطاقات هدايا وسلال متروكة وورديات */
R('POST', '/api/admin/orders/:id/payments', async (req, res, { params, body, send }) => {
  const user = await requirePerm(req, 'payments.manage');
  if (!rateLimit('order-payment:' + user.id, 120, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  if (o.status === 'cancelled') bad('لا يمكن تسجيل دفعة على طلب ملغي، استخدم الاسترداد إن كان مدفوعًا');
  const method = str(body.method || o.payment_method, 60);
  const known = await db.prepare('SELECT code FROM payment_methods WHERE code=?').get(method);
  if (!known && !['cash', 'manual', 'wallet_balance'].includes(method)) bad('طريقة دفع غير معروفة');
  const updated = await collectPayment(o, num(body.amount), method, str(body.reference, 120), user.id, str(body.reason, 300));
  await audit(user.id, 'order.payment', 'order', o.id, method + ':' + round2(num(body.amount)), req.socket.remoteAddress);
  if (o.user_id) await notify(o.user_id, '', 'اتسجلت دفعة على طلبك ' + o.code,
    'المتبقي الآن: ' + paymentSummary(updated).due_amount, '#/track?code=' + o.code);
  send({ ok: true, order: await orderRow(updated, true, user) });
});
R('POST', '/api/admin/orders/:id/refund', async (req, res, { params, body, send }) => {
  const user = await requirePerm(req, 'payments.refund');
  if (!rateLimit('order-refund:' + user.id, 60, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const o = await db.prepare('SELECT * FROM orders WHERE id=?').get(params.id);
  if (!o) throw new ApiError(404, 'الطلب غير موجود');
  const { order, wallet } = await refundPayment(o, num(body.amount), str(body.reason, 300), !!body.to_wallet, user.id);
  await audit(user.id, 'order.refund', 'order', o.id,
    round2(num(body.amount)) + (body.to_wallet ? ' إلى المحفظة' : ' خارجيًا') + ' — ' + str(body.reason, 200),
    req.socket.remoteAddress);
  if (o.user_id) await notify(o.user_id, '', 'استرداد لطلبك ' + o.code,
    'استردينا ' + round2(num(body.amount)) + (body.to_wallet ? ' إلى محفظتك' : '') + ' — ' + str(body.reason, 200),
    body.to_wallet ? '#/account?tab=wallet' : '#/track?code=' + o.code);
  send({ ok: true, order: await orderRow(order, true, user), wallet_balance: wallet?.balance ?? null });
});
R('GET', '/api/admin/wallet', async (req, res, { query, send }) => {
  await requirePerm(req, 'wallet.view');
  const q = str(query.q, 80).toLowerCase();
  let customers = await db.prepare(`SELECT u.id,u.name,u.email,u.phone,u.wallet_balance,u.points FROM users u
    JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE r.slug='customer' AND u.deleted_at IS NULL ORDER BY u.wallet_balance DESC, u.created_at DESC LIMIT 500`).all();
  if (q) customers = customers.filter(u => (u.name + ' ' + (u.email || '') + ' ' + (u.phone || '')).toLowerCase().includes(q));
  const liability = round2((await db.prepare(
    'SELECT COALESCE(SUM(wallet_balance),0) s FROM users WHERE deleted_at IS NULL').get()).s);
  send({ liability, customers_with_balance: customers.filter(u => num(u.wallet_balance) > 0).length,
    customers: customers.slice(0, 200).map(u => ({ ...u, wallet_balance: round2(u.wallet_balance || 0) })),
    transactions: await db.prepare(`SELECT w.*, u.name user_name, u.phone user_phone FROM wallet_transactions w
      LEFT JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC LIMIT 100`).all() });
});
R('POST', '/api/admin/wallet/adjust', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'wallet.manage');
  if (!rateLimit('wallet-adjust:' + actor.id, 60, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const target = await db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(str(body.user_id, 80));
  if (!target) throw new ApiError(404, 'العميل غير موجود');
  const amount = round2(num(body.amount));
  if (!amount || Math.abs(amount) > 100000) bad('قيمة الشحن أو الخصم غير صالحة');
  if (!str(body.reason, 300)) bad('اكتب سبب الشحن أو الخصم');
  const w = await applyWallet(target.id, amount, amount > 0 ? 'admin_credit' : 'admin_debit',
    str(body.reason, 300), '', '', actor.id);
  await audit(actor.id, 'wallet.adjust', 'user', target.id, amount + ' — ' + str(body.reason, 200), req.socket.remoteAddress);
  await notify(target.id, '', amount > 0 ? 'اتشحنت محفظتك' : 'اتعدل رصيد محفظتك',
    (amount > 0 ? '+' : '') + amount + ' — ' + str(body.reason, 200) + '. رصيدك الآن ' + w.balance, '#/account?tab=wallet');
  send({ ok: true, balance: w.balance });
});
function giftCardRow(g) {
  const expired = g.expires_at && new Date(g.expires_at).getTime() < Date.now();
  return { ...g, display_status: g.status === 'active' && expired ? 'expired' : g.status };
}
R('GET', '/api/admin/gift-cards', async (req, res, { query, send }) => {
  await requirePerm(req, 'giftcards.view');
  let rows = await db.prepare(`SELECT g.*, u.name redeemed_name, c.name created_name FROM gift_cards g
    LEFT JOIN users u ON u.id=g.redeemed_by LEFT JOIN users c ON c.id=g.created_by
    ORDER BY g.created_at DESC LIMIT 500`).all();
  rows = rows.map(giftCardRow);
  if (query.status) rows = rows.filter(g => g.display_status === query.status);
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(g => g.code.toLowerCase().includes(t)); }
  const active = rows.filter(g => g.display_status === 'active');
  send({ gift_cards: rows, summary: { active_count: active.length,
    active_value: round2(active.reduce((sum, g) => sum + num(g.amount), 0)),
    redeemed_count: rows.filter(g => g.status === 'redeemed').length } });
});
R('POST', '/api/admin/gift-cards', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'giftcards.manage');
  if (!rateLimit('gift-create:' + actor.id, 60, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const amount = round2(num(body.amount));
  if (!(amount > 0 && amount <= 100000)) bad('قيمة بطاقة الهدية غير صالحة');
  let expires = null;
  if (body.expires_at) {
    const d = new Date(body.expires_at);
    if (Number.isNaN(d.getTime()) || d.getTime() < Date.now()) bad('تاريخ انتهاء البطاقة غير صالح');
    expires = d.toISOString();
  }
  let code = str(body.code, 40).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code) {
    if (code.length < 6) bad('كود البطاقة قصير جدًا');
    if (await db.prepare('SELECT 1 FROM gift_cards WHERE code=? COLLATE NOCASE').get(code)) bad('الكود مستخدم من قبل');
  } else {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
      const part = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
      code = 'GIFT-' + part() + '-' + part();
    } while (await db.prepare('SELECT 1 FROM gift_cards WHERE code=?').get(code));
  }
  const id = uid();
  await db.prepare(`INSERT INTO gift_cards(id,code,amount,status,expires_at,created_by,note,created_at,updated_at)
    VALUES(?,?,?,'active',?,?,?,?,?)`).run(id, code, amount, expires, actor.id, str(body.note, 300), now(), now());
  await audit(actor.id, 'giftcard.create', 'gift_card', id, code + ':' + amount, req.socket.remoteAddress);
  send({ ok: true, gift_card: giftCardRow(await db.prepare('SELECT * FROM gift_cards WHERE id=?').get(id)) });
});
R('PATCH', '/api/admin/gift-cards/:id', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'giftcards.manage');
  const g = await db.prepare('SELECT * FROM gift_cards WHERE id=?').get(params.id);
  if (!g) throw new ApiError(404, 'بطاقة الهدية غير موجودة');
  if (g.status === 'redeemed') bad('بطاقة اتشحنت خلاص ولا يمكن تغيير حالتها');
  if (!['active', 'disabled'].includes(body.status)) bad('حالة بطاقة غير صالحة');
  await db.prepare('UPDATE gift_cards SET status=?, updated_at=? WHERE id=?').run(body.status, now(), g.id);
  await audit(actor.id, 'giftcard.update', 'gift_card', g.id, body.status, req.socket.remoteAddress);
  send({ ok: true, gift_card: giftCardRow(await db.prepare('SELECT * FROM gift_cards WHERE id=?').get(g.id)) });
});
R('GET', '/api/admin/abandoned-carts', async (req, res, { send }) => {
  await requirePerm(req, 'abandoned.view');
  const carts = await abandonedCarts();
  send({ carts, count: carts.length, total_value: round2(carts.reduce((sum, c) => sum + c.total, 0)),
    threshold_hours: Math.max(0, num(await getSetting('abandoned_cart_hours'), 2)) });
});
R('POST', '/api/admin/abandoned-carts/:userId/contacted', async (req, res, { params, send }) => {
  const actor = await requirePerm(req, 'abandoned.manage');
  const cart = await db.prepare('SELECT * FROM carts WHERE user_id=?').get(params.userId);
  if (!cart) throw new ApiError(404, 'السلة غير موجودة');
  await db.prepare('UPDATE carts SET contacted_at=?, contacted_by=? WHERE user_id=?').run(now(), actor.id, params.userId);
  await audit(actor.id, 'abandoned.contacted', 'cart', params.userId, '', req.socket.remoteAddress);
  send({ ok: true });
});
function shiftRow(r) {
  const end = r.ended_at || now();
  return { ...r, hours: round2(Math.max(0, (new Date(end).getTime() - new Date(r.started_at).getTime()) / 3600e3)),
    is_open: !r.ended_at };
}
R('GET', '/api/admin/shifts', async (req, res, { query, send }) => {
  await requirePerm(req, 'shifts.view');
  const from = str(query.from, 20) || new Date(Date.now() - 29 * 86400e3).toISOString().slice(0, 10);
  const to = (str(query.to, 20) || new Date().toISOString().slice(0, 10)) + 'T23:59:59';
  const rows = (await db.prepare(`SELECT s.*, u.name user_name, u.email user_email FROM staff_shifts s
    LEFT JOIN users u ON u.id=s.user_id WHERE s.started_at>=? AND s.started_at<=?
    ORDER BY s.started_at DESC LIMIT 1000`).all(from, to)).map(shiftRow);
  const present = (await db.prepare(`SELECT s.*, u.name user_name FROM staff_shifts s
    LEFT JOIN users u ON u.id=s.user_id WHERE s.ended_at IS NULL ORDER BY s.started_at`).all()).map(shiftRow);
  const totalsMap = {};
  for (const r of rows) {
    totalsMap[r.user_id] = totalsMap[r.user_id] || { user_id: r.user_id, user_name: r.user_name, shifts: 0, hours: 0 };
    totalsMap[r.user_id].shifts++; totalsMap[r.user_id].hours = round2(totalsMap[r.user_id].hours + r.hours);
  }
  send({ from, to: to.slice(0, 10), present, shifts: rows, totals: Object.values(totalsMap).sort((a, b) => b.hours - a.hours) });
});
R('GET', '/api/admin/shifts/export', async (req, res, { query }) => {
  await requirePerm(req, 'shifts.view');
  const from = str(query.from, 20) || '2000-01-01';
  const to = (str(query.to, 20) || '2999-12-31') + 'T23:59:59';
  const rows = (await db.prepare(`SELECT s.*, u.name user_name FROM staff_shifts s LEFT JOIN users u ON u.id=s.user_id
    WHERE s.started_at>=? AND s.started_at<=? ORDER BY s.started_at DESC`).all(from, to)).map(shiftRow);
  const csv = '﻿' + [['الموظف', 'بداية الوردية', 'نهاية الوردية', 'الساعات', 'ملاحظة'],
    ...rows.map(r => [r.user_name || '', r.started_at, r.ended_at || 'مفتوحة', r.hours, r.note || ''])]
    .map(r => r.map(csvEscape).join(',')).join('\n');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="shifts.csv"' });
  res.end(csv);
});
R('POST', '/api/admin/shifts/:id/close', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'shifts.manage');
  const shift = await db.prepare('SELECT * FROM staff_shifts WHERE id=?').get(params.id);
  if (!shift) throw new ApiError(404, 'الوردية غير موجودة');
  if (shift.ended_at) bad('الوردية مقفولة أصلًا');
  await db.prepare('UPDATE staff_shifts SET ended_at=?, note=?, closed_by=? WHERE id=? AND ended_at IS NULL')
    .run(now(), str(body.note, 300) || 'أُغلقت من الإدارة', actor.id, shift.id);
  await audit(actor.id, 'shift.admin_close', 'shift', shift.id, shift.user_id, req.socket.remoteAddress);
  send({ ok: true });
});

R('GET', '/api/admin/reservations', async (req, res, { query, send }) => {
  await requirePerm(req, 'reservations.view');
  let rows = await db.prepare('SELECT * FROM reservations ORDER BY reserved_at ASC, created_at DESC LIMIT 500').all();
  if (query.status) rows = rows.filter(r => r.status === query.status);
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(r => (r.code + ' ' + r.customer_name + ' ' + r.phone).toLowerCase().includes(t)); }
  send({ reservations: await Promise.all(rows.map(reservationRow)) });
});
R('PATCH', '/api/admin/reservations/:id', async (req, res, { params, body, send }) => {
  const user = await requirePerm(req, 'reservations.manage');
  const r = await db.prepare('SELECT * FROM reservations WHERE id=?').get(params.id);
  if (!r) throw new ApiError(404, 'الحجز غير موجود');
  const sets = [], args = [];
  if (body.status && body.status !== r.status) {
    if (!RESERVATION_STATUSES.includes(body.status)) bad('حالة حجز غير صالحة');
    if (['arrived', 'cancelled', 'rejected'].includes(r.status)) bad('هذا الحجز منتهٍ ولا يمكن تغيير حالته');
    sets.push('status=?'); args.push(body.status);
  }
  if (body.internal_notes !== undefined) { sets.push('internal_notes=?'); args.push(str(body.internal_notes, 1000)); }
  if (!sets.length) bad('لا يوجد تعديل');
  await db.prepare('UPDATE reservations SET ' + sets.join(',') + ', updated_at=? WHERE id=?').run(...args, now(), r.id);
  await audit(user.id, 'reservation.update', 'reservation', r.id, JSON.stringify(body).slice(0, 300), req.socket.remoteAddress);
  if (body.status && body.status !== r.status && r.user_id)
    await notify(r.user_id, '', 'تحديث حجزك ' + r.code, 'الحالة الآن: ' + RESERVATION_AR[body.status], '#/account?tab=bookings');
  send({ ok: true, reservation: await reservationRow(await db.prepare('SELECT * FROM reservations WHERE id=?').get(r.id)) });
});
R('GET', '/api/admin/catering', async (req, res, { query, send }) => {
  await requirePerm(req, 'catering.view');
  let rows = await db.prepare('SELECT * FROM catering_requests ORDER BY event_date ASC, created_at DESC LIMIT 500').all();
  if (query.status) rows = rows.filter(c => c.status === query.status);
  if (query.q) { const t = String(query.q).toLowerCase(); rows = rows.filter(c => (c.code + ' ' + c.customer_name + ' ' + c.phone).toLowerCase().includes(t)); }
  send({ catering: rows.map(cateringRow) });
});
R('PATCH', '/api/admin/catering/:id', async (req, res, { params, body, send }) => {
  const user = await requirePerm(req, 'catering.manage');
  const c = await db.prepare('SELECT * FROM catering_requests WHERE id=?').get(params.id);
  if (!c) throw new ApiError(404, 'طلب المناسبة غير موجود');
  const sets = [], args = [];
  if (body.status && body.status !== c.status) {
    if (!CATERING_STATUSES.includes(body.status)) bad('حالة غير صالحة');
    if (['confirmed', 'cancelled'].includes(c.status) && body.status !== 'cancelled') bad('هذا الطلب منتهٍ ولا يمكن تغيير حالته');
    sets.push('status=?'); args.push(body.status);
  }
  if (body.internal_notes !== undefined) { sets.push('internal_notes=?'); args.push(str(body.internal_notes, 1000)); }
  if (!sets.length) bad('لا يوجد تعديل');
  await db.prepare('UPDATE catering_requests SET ' + sets.join(',') + ', updated_at=? WHERE id=?').run(...args, now(), c.id);
  await audit(user.id, 'catering.update', 'catering', c.id, JSON.stringify(body).slice(0, 300), req.socket.remoteAddress);
  if (body.status && body.status !== c.status && c.user_id)
    await notify(c.user_id, '', 'تحديث طلب المناسبة ' + c.code, 'الحالة الآن: ' + CATERING_AR[body.status], '#/account?tab=bookings');
  send({ ok: true, catering: cateringRow(await db.prepare('SELECT * FROM catering_requests WHERE id=?').get(c.id)) });
});
R('GET', '/api/admin/proof/:file', async (req, res, { params }) => {
  await requirePerm(req, 'payments.view');
  const f = await db.prepare("SELECT * FROM files WHERE name=? AND kind='private'").get(path.basename(params.file));
  if (!f) throw new ApiError(404, 'الإثبات غير موجود');
  res.writeHead(200, { 'Content-Type': f.mime, 'Cache-Control': 'private, no-store' });
  res.end(Buffer.from(f.data, 'base64'));
});

/* تعديل سريع لسعر/توفر/مخزون منتج من الجدول مباشرة */
R('PATCH', '/api/admin/products/:id/quick', async (req, res, { params, body, send }) => {
  const user = await requirePerm(req, 'products.manage');
  if (!rateLimit('product-quick:' + user.id, 120, 60e3)) throw new ApiError(429, 'تعديلات كثيرة، انتظر لحظة');
  const p = await db.prepare('SELECT * FROM products WHERE id=?').get(params.id);
  if (!p) throw new ApiError(404, 'المنتج غير موجود');
  const sets = [], args = [];
  if (body.price !== undefined) {
    const price = num(body.price, -1);
    if (!(price >= 0 && price <= 100000)) bad('السعر غير صالح');
    sets.push('price=?'); args.push(round2(price));
  }
  if (body.is_available !== undefined) { sets.push('is_available=?'); args.push(bool(body.is_available)); }
  if (body.cost_price !== undefined) {
    const cost = num(body.cost_price, -1);
    if (!(cost >= 0 && cost <= 100000)) bad('التكلفة غير صالحة');
    sets.push('cost_price=?'); args.push(round2(cost));
  }
  if (body.stock !== undefined) {
    const stock = Math.floor(num(body.stock, -1));
    if (!(stock >= 0 && stock <= 1000000)) bad('المخزون غير صالح');
    sets.push('stock=?'); args.push(stock);
    if (!p.track_stock) sets.push('track_stock=1');
  }
  if (!sets.length) bad('لا يوجد تعديل');
  sets.push('updated_at=?'); args.push(now());
  await db.prepare('UPDATE products SET ' + sets.join(',') + ' WHERE id=?').run(...args, params.id);
  await audit(user.id, 'products.quick_update', 'products', params.id, sets.join(','), req.socket.remoteAddress);
  send({ ok: true, product: await productRow(await db.prepare('SELECT * FROM products WHERE id=?').get(params.id)) });
});

R('POST', '/api/admin/products/bulk', async (req, res, { body, send }) => {
  const user = await requirePerm(req, 'products.manage');
  if (!rateLimit('products-bulk:' + user.id, 60, 60e3)) throw new ApiError(429, 'عمليات كثيرة، انتظر لحظة');
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0, 200) : [];
  if (!ids.length) bad('اختر منتجًا واحدًا على الأقل');
  if (body.is_available === undefined) bad('حدد الإظهار أو الإخفاء');
  let updated = 0;
  for (const id of ids) {
    const before = await db.prepare('SELECT id FROM products WHERE id=?').get(id);
    if (!before) continue;
    await db.prepare('UPDATE products SET is_available=?, updated_at=? WHERE id=?').run(bool(body.is_available), now(), id);
    updated++;
  }
  await audit(user.id, 'products.bulk_availability', 'products', '', updated + ' منتج', req.socket.remoteAddress);
  send({ ok: true, updated });
});
/* Generic admin CRUD with backend permission checks */
function crud(pathBase, table, perm, fields, opts = {}) {
  R('GET', pathBase, async (req, res, { send }) => {
    await requirePerm(req, opts.viewPerm || perm);
    let rows = await db.prepare('SELECT * FROM ' + table + (opts.order ? ' ORDER BY ' + opts.order : '')).all();
    if (opts.enrich) rows = await Promise.all(rows.map(opts.enrich));
    send({ items: rows });
  });
  R('POST', pathBase, async (req, res, { body, send }) => {
    const user = await requirePerm(req, perm);
    const data = opts.prepare ? await opts.prepare(body, null) : pickFields(body, fields);
    if (opts.validate) await opts.validate(data, body);
    const id = uid();
    const cols = Object.keys(data);
    await db.prepare('INSERT INTO ' + table + '(id' + (cols.length ? ',' + cols.join(',') : '') + ') VALUES(?' + cols.map(() => ',?').join('') + ')')
      .run(id, ...cols.map(c => data[c]));
    if (opts.after) await opts.after(id, body);
    await audit(user.id, table + '.create', table, id, '', req.socket.remoteAddress);
    send({ ok: true, id });
  });
  R('PUT', pathBase + '/:id', async (req, res, { params, body, send }) => {
    const user = await requirePerm(req, perm);
    const existing = await db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(params.id);
    if (!existing) throw new ApiError(404, 'العنصر غير موجود');
    if (opts.guard) await opts.guard(existing, body);
    const data = opts.prepare ? await opts.prepare(body, existing) : pickFields(body, fields);
    if (opts.validate) await opts.validate(data, body);
    const cols = Object.keys(data);
    if (cols.length) await db.prepare('UPDATE ' + table + ' SET ' + cols.map(c => c + '=?').join(',') + ' WHERE id=?').run(...cols.map(c => data[c]), params.id);
    if (opts.after) await opts.after(params.id, body);
    await audit(user.id, table + '.update', table, params.id, '', req.socket.remoteAddress);
    send({ ok: true });
  });
  R('DELETE', pathBase + '/:id', async (req, res, { params, send }) => {
    const user = await requirePerm(req, perm);
    const existing = await db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(params.id);
    if (!existing) throw new ApiError(404, 'العنصر غير موجود');
    if (opts.guardDelete) await opts.guardDelete(existing);
    if (opts.beforeDelete) await opts.beforeDelete(params.id);
    await db.prepare('DELETE FROM ' + table + ' WHERE id=?').run(params.id);
    await audit(user.id, table + '.delete', table, params.id, '', req.socket.remoteAddress);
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
    guardDelete: async c => { if ((await db.prepare('SELECT COUNT(*) n FROM products WHERE category_id=?').get(c.id)).n) bad('لا يمكن حذف تصنيف فيه منتجات، انقلها أو عطّل التصنيف'); } });
crud('/api/admin/products', 'products', 'products.manage',
  { category_id: 'str', name_ar: 'str', name_en: 'str', desc_ar: 'str', desc_en: 'str', price: 'num', compare_price: 'num',
    cost_price: 'num', image: 'str', ingredients_ar: 'str', ingredients_en: 'str', removable_ar: 'str', prep_minutes: 'num',
    is_available: 'bool', is_featured: 'bool', is_bestseller: 'bool', is_new: 'bool', track_stock: 'bool', stock: 'num', sort: 'num' },
  { order: 'sort', viewPerm: 'products.view', enrich: async p => await productRow(p),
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
    validate: async d => { if (!d.name_ar || !(d.price >= 0)) bad('اسم المنتج وسعره مطلوبان');
      if (!await db.prepare('SELECT 1 FROM categories WHERE id=?').get(d.category_id)) bad('اختر تصنيفًا صحيحًا'); },
    after: async (id, body) => {
      if (Array.isArray(body.options)) {
        await db.prepare('DELETE FROM product_options WHERE product_id=?').run(id);
        const ins = db.prepare('INSERT INTO product_options(id,product_id,kind,name_ar,name_en,price_delta,is_default,sort) VALUES(?,?,?,?,?,?,?,?)');
        const optsList = body.options.slice(0, 40);
        for (let i = 0; i < optsList.length; i++) { const o = optsList[i]; if (str(o.name_ar, 120))
          await ins.run(uid(), id, o.kind === 'size' ? 'size' : 'extra', str(o.name_ar, 120), str(o.name_en, 120), num(o.price_delta), bool(o.is_default), i); }
      }
      if (Array.isArray(body.branch_ids)) {
        await db.prepare('DELETE FROM product_branches WHERE product_id=?').run(id);
        const ins = db.prepare('INSERT OR IGNORE INTO product_branches(product_id,branch_id) VALUES(?,?)');
        for (const b of body.branch_ids) await ins.run(id, str(b, 80));
      }
    },
    beforeDelete: async id => { await db.prepare('DELETE FROM product_options WHERE product_id=?').run(id);
      await db.prepare('DELETE FROM product_branches WHERE product_id=?').run(id);
      await db.prepare('DELETE FROM favorites WHERE product_id=?').run(id); } });
crud('/api/admin/coupons', 'coupons', 'coupons.manage',
  { code: 'str', name_ar: 'str', name_en: 'str', type: 'str', value: 'num', min_order: 'num', max_discount: 'num',
    starts_at: 'str', ends_at: 'str', usage_limit: 'num', per_user_limit: 'num', scope: 'str', scope_id: 'str', user_id: 'str', is_active: 'bool' },
  { enrich: async c => ({ ...c, used: (await db.prepare('SELECT COUNT(*) n FROM coupon_usages WHERE coupon_id=?').get(c.id)).n }),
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
    enrich: async b => ({ ...b, zones: await db.prepare('SELECT * FROM delivery_zones WHERE branch_id=?').all(b.id) }),
    prepare: (body, existing) => { const d = pickFields(body, { name_ar: 'str', name_en: 'str', address_ar: 'str', address_en: 'str',
      phone: 'str', hours_ar: 'str', hours_en: 'str', delivery_fee: 'num', min_order: 'num', eta_minutes: 'num',
      accepting_orders: 'bool', is_active: 'bool', sort: 'num' });
      d.lat = body.lat === '' || body.lat == null ? null : num(body.lat);
      d.lng = body.lng === '' || body.lng == null ? null : num(body.lng);
      if (!existing) d.created_at = now(); return d; },
    validate: d => { if (!d.name_ar) bad('اسم الفرع مطلوب'); },
    guardDelete: async b => { if ((await db.prepare('SELECT COUNT(*) n FROM orders WHERE branch_id=?').get(b.id)).n) bad('لا يمكن حذف فرع له طلبات، عطّله بدلًا من ذلك'); },
    beforeDelete: async id => await db.prepare('DELETE FROM delivery_zones WHERE branch_id=?').run(id) });
crud('/api/admin/zones', 'delivery_zones', 'branches.manage',
  { branch_id: 'str', name_ar: 'str', name_en: 'str', fee: 'num', min_order: 'num', eta_minutes: 'num', is_active: 'bool' },
  { validate: async d => { if (!d.name_ar || !await db.prepare('SELECT 1 FROM branches WHERE id=?').get(d.branch_id)) bad('اختر الفرع واسم المنطقة'); } });
crud('/api/admin/payment-methods', 'payment_methods', 'settings.manage',
  { code: 'str', name_ar: 'str', name_en: 'str', type: 'str', instructions_ar: 'str', instructions_en: 'str',
    fee: 'num', requires_proof: 'bool', is_enabled: 'bool', sort: 'num' },
  { order: 'sort', viewPerm: 'payments.view',
    validate: d => { if (!d.code || !d.name_ar) bad('كود واسم طريقة الدفع مطلوبان');
      if (d.type === 'gateway' && d.is_enabled && !capabilities().gateway)
        bad('لا يمكن تفعيل بوابة الدفع قبل ربط مفاتيحها الحقيقية في متغيرات الخادم'); },
    guardDelete: async m => { if ((await db.prepare('SELECT COUNT(*) n FROM orders WHERE payment_method=?').get(m.code)).n) bad('طريقة دفع مستخدمة في طلبات، عطّلها بدلًا من حذفها'); } });

async function customerRows(segment) {
  const rows = await db.prepare(`SELECT u.* FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE r.slug='customer' AND u.deleted_at IS NULL ORDER BY u.created_at DESC`).all();
  const out = await Promise.all(rows.map(async u => {
    const agg = await db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(total),0) s, MAX(created_at) last_at
      FROM orders WHERE user_id=? AND status<>'cancelled'`).get(u.id);
    return { ...await publicUser(u), admin_notes: u.admin_notes, tags: u.tags || '', wallet_balance: round2(u.wallet_balance || 0),
      orders_count: agg.c, total_spent: round2(agg.s), last_order_at: agg.last_at || null,
      addresses: await db.prepare('SELECT * FROM addresses WHERE user_id=?').all(u.id) };
  }));
  const day = 86400e3, nowMs = Date.now();
  if (segment === 'new') return out.filter(u => new Date(u.created_at).getTime() >= nowMs - 30 * day);
  if (segment === 'repeat') return out.filter(u => u.orders_count >= 2);
  if (segment === 'dormant') return out.filter(u => u.orders_count > 0 && u.last_order_at && new Date(u.last_order_at).getTime() < nowMs - 30 * day);
  if (segment === 'top') return out.filter(u => u.total_spent > 0).sort((a, b) => b.total_spent - a.total_spent).slice(0, 50);
  return out;
}
R('GET', '/api/admin/customers', async (req, res, { query, send }) => {
  await requirePerm(req, 'customers.view');
  let customers = await customerRows(str(query.segment, 20));
  if (query.q) { const t = String(query.q).toLowerCase();
    customers = customers.filter(u => (u.name + ' ' + (u.email || '') + ' ' + (u.phone || '') + ' ' + (u.tags || '')).toLowerCase().includes(t)); }
  send({ customers });
});
R('GET', '/api/admin/customers/:id', async (req, res, { params, send }) => {
  await requirePerm(req, 'customers.view');
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'العميل غير موجود');
  const viewer = await sessionUser(req);
  const viewerPerms = viewer ? await userPermissions(viewer.id) : new Set();
  send({ customer: { ...await publicUser(u), admin_notes: u.admin_notes, tags: u.tags || '',
    wallet_balance: round2(u.wallet_balance || 0),
    wallet_transactions: viewerPerms.has('wallet.view')
      ? await db.prepare('SELECT * FROM wallet_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id) : [],
    addresses: await db.prepare('SELECT * FROM addresses WHERE user_id=?').all(u.id),
    orders: await Promise.all((await db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC').all(u.id)).map(async o => await orderRow(o, false, viewer))) } });
});
R('PATCH', '/api/admin/customers/:id', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'customers.manage');
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'العميل غير موجود');
  if (body.is_active !== undefined) await db.prepare('UPDATE users SET is_active=? WHERE id=?').run(bool(body.is_active), u.id);
  if (body.admin_notes !== undefined) await db.prepare('UPDATE users SET admin_notes=? WHERE id=?').run(str(body.admin_notes, 1000), u.id);
  if (body.tags !== undefined) await db.prepare('UPDATE users SET tags=? WHERE id=?').run(str(body.tags, 300), u.id);
  if (body.points_delta !== undefined && num(body.points_delta)) {
    await db.prepare('UPDATE users SET points=MAX(0, points+?) WHERE id=?').run(Math.floor(num(body.points_delta)), u.id);
    await db.prepare('INSERT INTO loyalty_transactions(id,user_id,points,reason,created_at) VALUES(?,?,?,?,?)')
      .run(uid(), u.id, Math.floor(num(body.points_delta)), 'تعديل إداري', now());
  }
  await audit(actor.id, 'customer.update', 'user', u.id, JSON.stringify(body).slice(0, 300), req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/staff', async (req, res, { send }) => {
  await requirePerm(req, 'staff.view');
  const rows = await db.prepare(`SELECT DISTINCT u.* FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE r.slug<>'customer' AND u.deleted_at IS NULL ORDER BY u.created_at`).all();
  send({ staff: await Promise.all(rows.map(async u => ({ ...await publicUser(u),
    activity_count: (await db.prepare('SELECT COUNT(*) c FROM audit_logs WHERE user_id=?').get(u.id)).c,
    handled_orders: (await db.prepare('SELECT COUNT(DISTINCT order_id) c FROM order_history WHERE actor_id=?').get(u.id)).c,
    open_shift: await db.prepare('SELECT * FROM staff_shifts WHERE user_id=? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1').get(u.id) || null }))) });
});
R('POST', '/api/admin/staff', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'staff.manage');
  const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = cleanPhone(body.phone);
  if (!name || !validEmail(email) || String(body.password || '').length < 8) bad('أدخل الاسم والبريد وكلمة مرور 8 أحرف على الأقل');
  if (await db.prepare('SELECT 1 FROM users WHERE email=? AND deleted_at IS NULL').get(email)) bad('البريد مسجل من قبل');
  if (phone && await db.prepare('SELECT 1 FROM users WHERE phone=? AND deleted_at IS NULL').get(phone)) bad('الهاتف مسجل من قبل');
  const roleIds = Array.isArray(body.role_ids) ? body.role_ids.map(String) : [];
  if (!roleIds.length) bad('اختر رتبة واحدة على الأقل');
  const actorPerms = await userPermissions(actor.id);
  for (const rid of roleIds) {
    const role = await db.prepare('SELECT * FROM roles WHERE id=?').get(rid);
    if (!role) bad('رتبة غير صالحة');
    if (role.slug === 'super_admin' && !actorPerms.has('roles.manage')) throw new ApiError(403, 'إنشاء مشرف عام يحتاج صلاحية إدارة الرتب');
  }
  const id = uid();
  await db.prepare('INSERT INTO users(id,name,email,phone,password_hash,email_verified,referral_code,created_at) VALUES(?,?,?,?,?,1,?,?)')
    .run(id, name, email, phone || null, await hashPassword(body.password), await makeReferralCode(), now());
  for (const rid of roleIds) await db.prepare('INSERT OR IGNORE INTO user_roles(user_id,role_id) VALUES(?,?)').run(id, rid);
  if (Array.isArray(body.permissions)) for (const p of body.permissions)
    if (PERMS.some(x => x[0] === p.key)) await db.prepare('INSERT OR REPLACE INTO user_permissions(user_id,permission_key,effect) VALUES(?,?,?)')
      .run(id, p.key, p.effect === 'deny' ? 'deny' : 'grant');
  await audit(actor.id, 'staff.create', 'user', id, name, req.socket.remoteAddress);
  send({ ok: true, id });
});
R('PUT', '/api/admin/staff/:id', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'staff.manage');
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'الموظف غير موجود');
  if (body.name) await db.prepare('UPDATE users SET name=? WHERE id=?').run(str(body.name, 120), u.id);
  if (body.phone !== undefined) await db.prepare('UPDATE users SET phone=? WHERE id=?').run(cleanPhone(body.phone) || null, u.id);
  if (body.is_active !== undefined) {
    if (u.id === actor.id && !body.is_active) bad('لا يمكنك تعطيل حسابك بنفسك');
    await db.prepare('UPDATE users SET is_active=? WHERE id=?').run(bool(body.is_active), u.id);
  }
  if (body.password) {
    if (String(body.password).length < 8) bad('كلمة المرور 8 أحرف على الأقل');
    await db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(body.password), u.id);
    await db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  }
  if (Array.isArray(body.role_ids)) {
    if (!body.role_ids.length) bad('اختر رتبة واحدة على الأقل');
    const wasSuper = (await userRoles(u.id)).some(r => r.slug === 'super_admin');
    const superRole = await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
    if (wasSuper && !body.role_ids.includes(superRole.id)) {
      const count = (await db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(superRole.id)).c;
      if (count <= 1) bad('لا يمكن إزالة آخر مشرف عام في النظام');
    }
    await db.prepare('DELETE FROM user_roles WHERE user_id=?').run(u.id);
    for (const rid of body.role_ids) await db.prepare('INSERT OR IGNORE INTO user_roles(user_id,role_id) VALUES(?,?)').run(u.id, String(rid));
  }
  if (Array.isArray(body.permissions)) {
    await db.prepare('DELETE FROM user_permissions WHERE user_id=?').run(u.id);
    for (const p of body.permissions)
      if (PERMS.some(x => x[0] === p.key)) await db.prepare('INSERT OR REPLACE INTO user_permissions(user_id,permission_key,effect) VALUES(?,?,?)')
        .run(u.id, p.key, p.effect === 'deny' ? 'deny' : 'grant');
  }
  await audit(actor.id, 'staff.update', 'user', u.id, '', req.socket.remoteAddress);
  send({ ok: true });
});
R('DELETE', '/api/admin/staff/:id', async (req, res, { params, send }) => {
  const actor = await requirePerm(req, 'staff.manage');
  if (params.id === actor.id) bad('لا يمكنك حذف حسابك بنفسك');
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
  if (!u) throw new ApiError(404, 'الموظف غير موجود');
  if ((await userRoles(u.id)).some(r => r.slug === 'super_admin')) {
    const superRole = await db.prepare("SELECT id FROM roles WHERE slug='super_admin'").get();
    if ((await db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(superRole.id)).c <= 1) bad('لا يمكن حذف آخر مشرف عام');
  }
  await db.prepare("UPDATE users SET deleted_at=?, is_active=0, email=NULL, phone=NULL WHERE id=?").run(now(), u.id);
  await db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  await audit(actor.id, 'staff.delete', 'user', u.id, u.name, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/roles', async (req, res, { send }) => {
  await requirePerm(req, 'roles.manage');
  send({
    permissions: PERMS.map(p => ({ key: p[0], name_ar: p[1], name_en: p[2], grp: p[3] })),
    roles: await Promise.all((await db.prepare('SELECT * FROM roles ORDER BY created_at').all()).map(async r => ({
      ...r, is_system: !!r.is_system,
      permissions: (await db.prepare('SELECT permission_key FROM role_permissions WHERE role_id=?').all(r.id)).map(x => x.permission_key),
      users_count: (await db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(r.id)).c }))),
  });
});
R('POST', '/api/admin/roles', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'roles.manage');
  const slug = str(body.slug, 60).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!slug || !str(body.name_ar, 80)) bad('أدخل اسم الرتبة ومعرّفها الإنجليزي');
  if (await db.prepare('SELECT 1 FROM roles WHERE slug=?').get(slug)) bad('هذا المعرّف مستخدم من قبل');
  const id = uid();
  await db.prepare('INSERT INTO roles(id,slug,name_ar,name_en,is_system,created_at) VALUES(?,?,?,?,0,?)')
    .run(id, slug, str(body.name_ar, 80), str(body.name_en, 80), now());
  const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
  for (const k of (body.permissions || [])) if (PERMS.some(p => p[0] === k)) await ins.run(id, k);
  await audit(actor.id, 'role.create', 'role', id, slug, req.socket.remoteAddress);
  send({ ok: true, id });
});
R('PUT', '/api/admin/roles/:id', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'roles.manage');
  const role = await db.prepare('SELECT * FROM roles WHERE id=?').get(params.id);
  if (!role) throw new ApiError(404, 'الرتبة غير موجودة');
  if (body.name_ar) await db.prepare('UPDATE roles SET name_ar=?, name_en=? WHERE id=?').run(str(body.name_ar, 80), str(body.name_en, 80), role.id);
  if (Array.isArray(body.permissions) && role.slug !== 'super_admin') {
    await db.prepare('DELETE FROM role_permissions WHERE role_id=?').run(role.id);
    const ins = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES(?,?)');
    for (const k of body.permissions) if (PERMS.some(p => p[0] === k)) await ins.run(role.id, k);
  }
  await audit(actor.id, 'role.update', 'role', role.id, role.slug, req.socket.remoteAddress);
  send({ ok: true });
});
R('DELETE', '/api/admin/roles/:id', async (req, res, { params, send }) => {
  const actor = await requirePerm(req, 'roles.manage');
  const role = await db.prepare('SELECT * FROM roles WHERE id=?').get(params.id);
  if (!role) throw new ApiError(404, 'الرتبة غير موجودة');
  if (role.is_system) bad('لا يمكن حذف الرتب الأساسية، عدّل صلاحياتها بدلًا من ذلك');
  if ((await db.prepare('SELECT COUNT(*) c FROM user_roles WHERE role_id=?').get(role.id)).c) bad('الرتبة مسندة لموظفين، انقلهم أولًا');
  await db.prepare('DELETE FROM role_permissions WHERE role_id=?').run(role.id);
  await db.prepare('DELETE FROM roles WHERE id=?').run(role.id);
  await audit(actor.id, 'role.delete', 'role', role.id, role.slug, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/reviews', async (req, res, { query, send }) => {
  await requirePerm(req, 'reviews.moderate');
  let rows = await db.prepare(`SELECT r.*, u.name user_name, p.name_ar product_ar, o.code order_code FROM reviews r
    JOIN users u ON u.id=r.user_id JOIN products p ON p.id=r.product_id JOIN orders o ON o.id=r.order_id
    ORDER BY r.created_at DESC LIMIT 300`).all();
  if (query.status) rows = rows.filter(r => r.status === query.status);
  send({ reviews: rows });
});
R('PATCH', '/api/admin/reviews/:id', async (req, res, { params, body, send }) => {
  const actor = await requirePerm(req, 'reviews.moderate');
  if (!['approved', 'hidden', 'pending'].includes(body.status)) bad('حالة غير صالحة');
  await db.prepare('UPDATE reviews SET status=? WHERE id=?').run(body.status, params.id);
  await audit(actor.id, 'review.moderate', 'review', params.id, body.status, req.socket.remoteAddress);
  send({ ok: true });
});
R('GET', '/api/admin/payments', async (req, res, { send }) => {
  await requirePerm(req, 'payments.view');
  send({ payments: await db.prepare(`SELECT p.*, o.code order_code, o.customer_name, o.phone FROM payments p
    JOIN orders o ON o.id=p.order_id ORDER BY p.created_at DESC LIMIT 300`).all() });
});
R('GET', '/api/admin/reports', async (req, res, { query, send }) => {
  await requirePerm(req, 'reports.view');
  const from = str(query.from, 20) || '2000-01-01', to = (str(query.to, 20) || '2999-12-31') + 'T23:59:59';
  const orders = await db.prepare('SELECT * FROM orders WHERE created_at>=? AND created_at<=?').all(from, to);
  const valid = orders.filter(o => o.status !== 'cancelled');
  const byDay = {};
  for (const o of valid) { const d = o.created_at.slice(0, 10); byDay[d] = byDay[d] || { date: d, sales: 0, orders: 0 }; byDay[d].sales += o.total; byDay[d].orders++; }
  const items = await db.prepare(`SELECT oi.*, p.cost_price FROM order_items oi JOIN orders o ON o.id=oi.order_id
    LEFT JOIN products p ON p.id=oi.product_id WHERE o.created_at>=? AND o.created_at<=? AND o.status<>'cancelled'`).all(from, to);
  const costed = items.filter(i => num(i.cost_price) > 0);
  const uncosted = items.filter(i => !(num(i.cost_price) > 0));
  const cost = costed.reduce((s, i) => s + i.cost_price * i.qty, 0);
  const costedRevenue = costed.reduce((s, i) => s + i.line_total, 0);
  const approxProfit = costedRevenue - cost;
  const revenue = valid.reduce((s, o) => s + o.total, 0);
  const spanMs = Math.max(86400e3, new Date(to).getTime() - new Date(from).getTime());
  const prevTo = new Date(new Date(from).getTime() - 1000).toISOString();
  const prevFrom = new Date(new Date(from).getTime() - spanMs).toISOString();
  const prevOrders = (await db.prepare('SELECT * FROM orders WHERE created_at>=? AND created_at<=?').all(prevFrom, prevTo))
    .filter(o => o.status !== 'cancelled');
  const prevRevenue = prevOrders.reduce((sum, o) => sum + o.total, 0);
  const hourMap = {}, dayMap = {};
  for (const o of valid) {
    const h = new Date(o.created_at).getUTCHours();
    hourMap[h] = hourMap[h] || { hour: h, orders: 0, sales: 0 }; hourMap[h].orders++; hourMap[h].sales += o.total;
    const d = new Date(o.created_at).getUTCDay();
    dayMap[d] = dayMap[d] || { day: d, orders: 0, sales: 0 }; dayMap[d].orders++; dayMap[d].sales += o.total;
  }
  const couponAgg = await db.prepare(`SELECT COUNT(*) uses FROM coupon_usages WHERE created_at>=? AND created_at<=?`).get(from, to);
  const pointsAgg = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN points>0 THEN points ELSE 0 END),0) earned,
    COALESCE(SUM(CASE WHEN points<0 THEN -points ELSE 0 END),0) redeemed FROM loyalty_transactions
    WHERE created_at>=? AND created_at<=?`).get(from, to);
  const referralAgg = await db.prepare(`SELECT COUNT(*) invited,
    COALESCE(SUM(referral_rewarded),0) completed FROM users
    WHERE referred_by<>'' AND created_at>=? AND created_at<=? AND deleted_at IS NULL`).get(from, to);
  const referralPointsAgg = await db.prepare(`SELECT COALESCE(SUM(points),0) points FROM loyalty_transactions
    WHERE reason LIKE '%إحالة%' AND created_at>=? AND created_at<=?`).get(from, to);
  const walletAgg = await db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN amount>0 THEN amount ELSE 0 END),0) credited,
    COALESCE(SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END),0) debited
    FROM wallet_transactions WHERE created_at>=? AND created_at<=?`).get(from, to);
  const walletLiability = round2((await db.prepare(
    'SELECT COALESCE(SUM(wallet_balance),0) s FROM users WHERE deleted_at IS NULL').get()).s);
  const giftAgg = await db.prepare(`SELECT COUNT(*) issued,
    COALESCE(SUM(CASE WHEN status='redeemed' THEN 1 ELSE 0 END),0) redeemed,
    COALESCE(SUM(CASE WHEN status='active' THEN 1 ELSE 0 END),0) active_count,
    COALESCE(SUM(CASE WHEN status='active' THEN amount ELSE 0 END),0) active_value
    FROM gift_cards`).get();
  const payAgg = await db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN kind='payment' AND status='paid' THEN amount ELSE 0 END),0) collected,
    COALESCE(SUM(CASE WHEN kind='refund' AND status='paid' THEN amount ELSE 0 END),0) refunded
    FROM payments WHERE created_at>=? AND created_at<=?`).get(from, to);
  const shiftRows = await db.prepare(
    'SELECT * FROM staff_shifts WHERE started_at>=? AND started_at<=?').all(from, to);
  const shiftHours = round2(shiftRows.reduce((sum, r) => sum + Math.max(0,
    (new Date(r.ended_at || now()).getTime() - new Date(r.started_at).getTime()) / 3600e3), 0));
  const group = (arr, key) => { const m = {}; for (const x of arr) { const k = x[key] || '—'; m[k] = m[k] || { key: k, orders: 0, total: 0 }; m[k].orders++; m[k].total += x.total; } return Object.values(m); };
  const prodMap = {};
  for (const i of items) { prodMap[i.product_id] = prodMap[i.product_id] || { name_ar: i.name_ar, name_en: i.name_en, qty: 0, revenue: 0 }; prodMap[i.product_id].qty += i.qty; prodMap[i.product_id].revenue += i.line_total; }
  const custMap = {};
  for (const o of valid) { const k = o.phone; custMap[k] = custMap[k] || { name: o.customer_name, phone: o.phone, orders: 0, total: 0 }; custMap[k].orders++; custMap[k].total += o.total; }
  send({
    from, to: to.slice(0, 10),
    summary: { revenue: round2(revenue), orders: valid.length, cancelled: orders.length - valid.length,
      avg_order: valid.length ? round2(revenue / valid.length) : 0,
      discounts: round2(valid.reduce((s, o) => s + o.discount + o.points_discount + num(o.happy_discount), 0)),
      happy_discounts: round2(valid.reduce((s, o) => s + num(o.happy_discount), 0)),
      wallet_used: round2(valid.reduce((s, o) => s + num(o.wallet_used), 0)),
      refunds: round2(payAgg.refunded), collected: round2(payAgg.collected),
      net_revenue: round2(revenue - payAgg.refunded),
      delivery_fees: round2(valid.reduce((s, o) => s + o.delivery_fee, 0)),
      tax: round2(valid.reduce((s, o) => s + o.tax, 0)),
      cost: round2(cost), profit: round2(approxProfit), approx_profit: round2(approxProfit),
      costed_revenue: round2(costedRevenue),
      margin_percent: costedRevenue > 0 ? round2(approxProfit / costedRevenue * 100) : 0,
      costed_items: new Set(costed.map(i => i.product_id)).size,
      uncosted_items: new Set(uncosted.map(i => i.product_id)).size,
      uncosted_qty: uncosted.reduce((sum, i) => sum + i.qty, 0) },
    compare: { from: prevFrom.slice(0, 10), to: prevTo.slice(0, 10),
      revenue: round2(prevRevenue), orders: prevOrders.length,
      revenue_change_percent: prevRevenue > 0 ? round2((revenue - prevRevenue) / prevRevenue * 100) : null,
      orders_change_percent: prevOrders.length > 0 ? round2((valid.length - prevOrders.length) / prevOrders.length * 100) : null },
    coupons: { uses: couponAgg.uses, discount_total: round2(valid.reduce((sum, o) => sum + o.discount, 0)) },
    points: { earned: pointsAgg.earned, redeemed: pointsAgg.redeemed },
    referrals: { invited: referralAgg.invited, completed: referralAgg.completed, points_granted: referralPointsAgg.points },
    wallet: { liability: walletLiability, credited: round2(walletAgg.credited), debited: round2(walletAgg.debited),
      used_in_period: round2(valid.reduce((sum, o) => sum + num(o.wallet_used), 0)) },
    gift_cards: { issued: giftAgg.issued, redeemed: giftAgg.redeemed, active_count: giftAgg.active_count, active_value: round2(giftAgg.active_value) },
    shifts: { count: shiftRows.length, hours: shiftHours, total_hours: shiftHours },
    best_hours: Object.values(hourMap).sort((a, b) => b.orders - a.orders).slice(0, 5)
      .map(x => ({ ...x, sales: round2(x.sales) })),
    best_days: Object.values(dayMap).sort((a, b) => b.orders - a.orders)
      .map(x => ({ ...x, sales: round2(x.sales) })),
    by_day: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    by_payment: group(valid, 'payment_method'), by_status: group(orders, 'status'), by_channel: group(valid, 'channel'),
    top_products: Object.values(prodMap).sort((a, b) => b.qty - a.qty).slice(0, 15),
    top_customers: Object.values(custMap).sort((a, b) => b.total - a.total).slice(0, 15),
    staff_activity: await db.prepare(`SELECT u.name, COUNT(DISTINCT h.order_id) orders_handled, COUNT(*) actions
      FROM order_history h JOIN users u ON u.id=h.actor_id WHERE h.created_at>=? AND h.created_at<=?
      GROUP BY h.actor_id ORDER BY actions DESC`).all(from, to),
  });
});
function csvEscape(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
R('GET', '/api/admin/export/:kind', async (req, res, { params, query }) => {
  await requirePerm(req, 'reports.export');
  let header, rows, filename;
  if (params.kind === 'orders') {
    header = ['رقم الطلب', 'الفاتورة', 'العميل', 'الهاتف', 'الحالة', 'الدفع', 'حالة الدفع', 'الفرعي', 'الخصم', 'التوصيل', 'الضريبة', 'الإجمالي', 'التاريخ'];
    rows = (await db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all())
      .map(o => [o.code, o.invoice_no, o.customer_name, o.phone, STATUS_AR[o.status], o.payment_method, o.payment_status, o.subtotal, o.discount + num(o.happy_discount), o.delivery_fee, o.tax, o.total, o.created_at]);
    filename = 'orders.csv';
  } else if (params.kind === 'products') {
    header = ['الاسم عربي', 'الاسم إنجليزي', 'التصنيف', 'السعر', 'قبل الخصم', 'التكلفة', 'متاح', 'المخزون'];
    rows = (await db.prepare('SELECT p.*, c.name_ar cat FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.sort').all())
      .map(p => [p.name_ar, p.name_en, p.cat, p.price, p.compare_price || '', p.cost_price, p.is_available ? 'نعم' : 'لا', p.track_stock ? p.stock : '']);
    filename = 'products.csv';
  } else if (params.kind === 'customers') {
    header = ['الاسم', 'البريد', 'الهاتف', 'النقاط', 'رصيد المحفظة', 'الطلبات', 'إجمالي الإنفاق', 'وسوم داخلية', 'تاريخ التسجيل'];
    rows = (await customerRows(str(query.segment, 20)))
      .map(u => [u.name, u.email, u.phone, u.points, u.wallet_balance || 0, u.orders_count, u.total_spent, u.tags || '', u.created_at]);
    filename = 'customers.csv';
  } else throw new ApiError(404, 'نوع تصدير غير معروف');
  const csv = '﻿' + [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + filename + '"' });
  res.end(csv);
});
R('GET', '/api/admin/products-export', async (req, res, { send }) => {
  await requirePerm(req, 'products.manage');
  send({ categories: await db.prepare('SELECT * FROM categories').all(),
    products: await Promise.all((await db.prepare('SELECT * FROM products').all()).map(async p => await productRow(p))) });
});
R('POST', '/api/admin/products-import', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'products.manage');
  if (!Array.isArray(body.products)) bad('أرسل قائمة منتجات بصيغة JSON');
  let imported = 0;
  for (const p of body.products.slice(0, 500)) {
    if (!str(p.name_ar, 160) || !(num(p.price) >= 0)) continue;
    let cat = await db.prepare('SELECT id FROM categories WHERE id=? OR slug=?').get(str(p.category_id, 80), str(p.category_slug, 80));
    if (!cat) cat = await db.prepare('SELECT id FROM categories ORDER BY sort LIMIT 1').get();
    if (!cat) bad('أنشئ تصنيفًا واحدًا على الأقل قبل الاستيراد');
    const id = uid();
    await db.prepare(`INSERT INTO products(id,category_id,name_ar,name_en,desc_ar,desc_en,price,compare_price,cost_price,image,ingredients_ar,removable_ar,prep_minutes,is_available,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(id, cat.id, str(p.name_ar, 160), str(p.name_en, 160), str(p.desc_ar, 1000),
      str(p.desc_en, 1000), num(p.price), p.compare_price ? num(p.compare_price) : null, num(p.cost_price), str(p.image, 500),
      str(p.ingredients_ar, 500), str(p.removable_ar, 300), num(p.prep_minutes, 20), now(), now());
    imported++;
  }
  await audit(actor.id, 'products.import', 'products', '', imported + ' منتج', req.socket.remoteAddress);
  send({ ok: true, imported });
});
R('GET', '/api/admin/settings', async (req, res, { send }) => {
  await requirePerm(req, 'settings.manage');
  send({ settings: await allSettings(), capabilities: capabilities() });
});
R('PUT', '/api/admin/settings', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'settings.manage');
  for (const [k, v] of Object.entries(body.settings || {})) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    if ((k === 'open_time' || k === 'close_time') && parseClock(v) === null) bad('مواعيد العمل بصيغة ساعة:دقيقة مثل 11:00');
    if (k === 'daily_sales_goal' && !(num(v) >= 0)) bad('هدف المبيعات غير صالح');
    if (k === 'low_stock_threshold' && !(num(v) >= 0 && num(v) <= 10000)) bad('حد تنبيه المخزون غير صالح');
    if (k === 'reservation_max_guests' && !(num(v) >= 1 && num(v) <= 200)) bad('أقصى عدد أفراد للحجز من 1 إلى 200');
    if (k === 'referral_points' && !(num(v) >= 0 && num(v) <= 100000)) bad('نقاط الإحالة غير صالحة');
    if (['late_new_minutes', 'late_confirmed_minutes', 'late_preparing_minutes'].includes(k) && !(num(v) >= 0 && num(v) <= 1440))
      bad('حد تأخير الطلبات بالدقائق من 0 إلى 1440');
    if (['reservations_enabled', 'catering_enabled', 'wallet_enabled', 'gift_cards_enabled',
         'happy_enabled', 'happy_stack_coupon'].includes(k) && ![0, 1, '0', '1', true, false].includes(v))
      bad('قيمة التفعيل غير صالحة');
    if ((k === 'happy_from' || k === 'happy_to') && parseClock(v) === null)
      bad('مواعيد الساعة السعيدة بصيغة ساعة:دقيقة مثل 15:00');
    if (k === 'happy_type' && !['percent', 'fixed'].includes(v)) bad('نوع خصم الساعة السعيدة غير صالح');
    if (k === 'happy_value' && !(num(v) >= 0 && num(v) <= 100000)) bad('قيمة خصم الساعة السعيدة غير صالحة');
    if (['happy_min_order', 'happy_max_discount'].includes(k) && !(num(v) >= 0 && num(v) <= 1000000))
      bad('حدود الساعة السعيدة غير صالحة');
    if (k === 'happy_days') {
      const days = String(v).split(',').map(x => x.trim()).filter(Boolean);
      if (!days.length || days.some(x => !/^[0-6]$/.test(x))) bad('أيام الساعة السعيدة أرقام من 0 للأحد إلى 6 للسبت مفصولة بفاصلة');
    }
    if (k === 'abandoned_cart_hours' && !(num(v) >= 0 && num(v) <= 720))
      bad('مدة اعتبار السلة متروكة بالساعات من 0 إلى 720');
    await setSetting(k, typeof DEFAULT_SETTINGS[k] === 'number' ? num(v) : str(v, 4000));
  }
  await audit(actor.id, 'settings.update', 'settings', '', Object.keys(body.settings || {}).join(','), req.socket.remoteAddress);
  send({ ok: true, settings: await allSettings() });
});
R('GET', '/api/admin/audit', async (req, res, { send }) => {
  await requirePerm(req, 'audit.view');
  send({ logs: await db.prepare(`SELECT a.*, u.name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id
    ORDER BY a.created_at DESC LIMIT 300`).all() });
});
R('GET', '/api/admin/notifications', async (req, res, { send }) => {
  const u = await requirePerm(req, 'notifications.view');
  const slugs = (await userRoles(u.id)).map(r => r.slug);
  const rows = (await db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 300').all())
    .filter(n => n.user_id === u.id || slugs.includes(n.role_slug)).slice(0, 80);
  send({ notifications: rows, unread: rows.filter(n => !n.is_read).length });
});
const BACKUP_TABLES = ['settings', 'roles', 'permissions', 'role_permissions', 'users', 'user_roles', 'user_permissions',
  'categories', 'products', 'product_options', 'branches', 'delivery_zones', 'product_branches', 'addresses', 'favorites',
  'carts', 'coupons', 'coupon_usages', 'payment_methods', 'orders', 'order_items', 'order_history', 'payments', 'reviews',
  'notifications', 'audit_logs', 'loyalty_transactions', 'files', 'reservations', 'catering_requests',
  'wallet_transactions', 'gift_cards', 'staff_shifts'];
R('GET', '/api/admin/backup', async (req, res) => {
  const actor = await requirePerm(req, 'backup.manage');
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = await db.prepare('SELECT * FROM ' + t).all();
  await audit(actor.id, 'backup.download', 'system', '', '', req.socket.remoteAddress);
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': 'attachment; filename="restaurant-backup-' + new Date().toISOString().slice(0, 10) + '.json"' });
  res.end(JSON.stringify({ app: 'restaurant-platform', version: 2, exported_at: now(), tables }));
});
R('POST', '/api/admin/restore', async (req, res, { body, send }) => {
  const actor = await requirePerm(req, 'backup.manage');
  let parsed;
  try { parsed = JSON.parse(Buffer.from(String(body.data || ''), 'base64').toString('utf8')); } catch { bad('الملف ليس نسخة احتياطية صالحة'); }
  if (!parsed || parsed.app !== 'restaurant-platform' || !parsed.tables) bad('الملف ليس نسخة احتياطية صالحة من هذه المنصة');
  await withTx(async () => {
    for (const t of [...BACKUP_TABLES].reverse()) await db.prepare('DELETE FROM ' + t).run();
    for (const t of BACKUP_TABLES) {
      for (const row of (parsed.tables[t] || [])) {
        const cols = Object.keys(row);
        if (!cols.length) continue;
        await db.prepare('INSERT INTO ' + t + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')')
          .run(...cols.map(c => row[c]));
      }
    }
  });
  await audit(actor.id, 'backup.restore', 'system', '', 'طُبقت فورًا', req.socket.remoteAddress);
  send({ ok: true, message: 'تمت استعادة النسخة الاحتياطية بنجاح' });
});

/* ---------------- Static + server ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8' };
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
    if (pathname.startsWith('/api/') || pathname.startsWith('/uploads/') || pathname === '/sitemap.xml') await ensureInit();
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
      const f = await db.prepare("SELECT * FROM files WHERE name=? AND kind='public'").get(path.basename(pathname));
      if (!f) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=86400' });
      return res.end(Buffer.from(f.data, 'base64'));
    }
    if (pathname === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: *\nAllow: /\nDisallow: /api/\n'); }
    if (pathname === '/sitemap.xml') {
      const base = process.env.APP_URL || '';
      const cats = await db.prepare('SELECT id FROM categories WHERE is_active=1').all();
      const prods = await db.prepare('SELECT id FROM products WHERE is_available=1').all();
      const urls = ['/', '/#/menu', ...cats.map(c => '/#/menu?category=' + c.id), ...prods.map(p => '/#/product/' + p.id)];
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        urls.map(u => '<url><loc>' + esc(base + u) + '</loc></url>').join('') + '</urlset>');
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
    res.end(JSON.stringify({ error: status === 500 ? 'حدث خطأ غير متوقع، حاول مرة أخرى' : e.message }));
  }
});
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  initDb().then(async () => {
    const setup = await needsSetup();
    server.listen(PORT, () => console.log('🍽️ منصة المطعم تعمل على http://localhost:' + PORT +
      (process.env.TURSO_DATABASE_URL ? ' — قاعدة البيانات: Turso' : ' — قاعدة البيانات: ملف محلي') +
      (setup ? ' — افتح الموقع لإنشاء حساب المشرف العام' : '')));
  }).catch(e => { console.error('فشل تهيئة قاعدة البيانات', e); process.exit(1); });
}
module.exports = { server, db, initDb };
