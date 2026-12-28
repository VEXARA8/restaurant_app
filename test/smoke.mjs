/* اختبار الموقع: منيو وحساب وطلب واتساب مسجل ولوحة إدارة كبيرة
   (نظرة عامة وطلبات وأصناف وأقسام وعملاء وبحث)، وبقاء بيانات قاعدة قديمة. */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wasaya-test-'));
const PORT = 3199;
const base = 'http://127.0.0.1:' + PORT;
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() {
  const jar = {};
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json', 'X-CSRF-Token': jar.csrf || '',
        Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; '),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';'); const i = pair.indexOf('=');
      jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}

/* قاعدة قديمة: أدمن وصنف وطلب وجداول مميزات محذوفة، يجب أن تبقى كلها. */
const salt = crypto.randomBytes(16).toString('hex');
const hash = 'pbkdf2$100000$' + salt + '$' +
  crypto.pbkdf2Sync('admin-pass-123', Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex');
const old = createClient({ url: 'file:' + path.join(dataDir, 'restaurant.db') });
await old.executeMultiple(`
CREATE TABLE roles(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, is_system INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT,
  is_active INTEGER DEFAULT 1, email_verified INTEGER DEFAULT 0, phone_verified INTEGER DEFAULT 0,
  points INTEGER DEFAULT 0, admin_notes TEXT DEFAULT '', tags TEXT DEFAULT '', referral_code TEXT,
  referred_by TEXT DEFAULT '', referral_rewarded INTEGER DEFAULT 0, last_login_at TEXT, created_at TEXT, deleted_at TEXT);
CREATE TABLE user_roles(user_id TEXT, role_id TEXT, PRIMARY KEY(user_id, role_id));
CREATE TABLE categories(id TEXT PRIMARY KEY, slug TEXT UNIQUE, name_ar TEXT, name_en TEXT, icon TEXT DEFAULT '🍽️',
  sort INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE products(id TEXT PRIMARY KEY, category_id TEXT, name_ar TEXT, name_en TEXT, desc_ar TEXT, desc_en TEXT,
  price REAL, compare_price REAL, cost_price REAL DEFAULT 0, image TEXT DEFAULT '', ingredients_ar TEXT DEFAULT '',
  ingredients_en TEXT DEFAULT '', removable_ar TEXT DEFAULT '', prep_minutes INTEGER DEFAULT 20,
  is_available INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0, is_bestseller INTEGER DEFAULT 0, is_new INTEGER DEFAULT 0,
  track_stock INTEGER DEFAULT 0, stock INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE product_options(id TEXT PRIMARY KEY, product_id TEXT, kind TEXT, name_ar TEXT, name_en TEXT,
  price_delta REAL DEFAULT 0, is_default INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE TABLE orders(id TEXT PRIMARY KEY, code TEXT UNIQUE, invoice_no TEXT UNIQUE, user_id TEXT, branch_id TEXT,
  customer_name TEXT, phone TEXT, email TEXT DEFAULT '', fulfillment TEXT, address TEXT DEFAULT '', lat REAL, lng REAL,
  scheduled_at TEXT, channel TEXT DEFAULT 'web', status TEXT DEFAULT 'new', payment_method TEXT,
  payment_status TEXT DEFAULT 'unpaid', payment_proof TEXT DEFAULT '', subtotal REAL, discount REAL DEFAULT 0,
  coupon_code TEXT DEFAULT '', points_used INTEGER DEFAULT 0, points_discount REAL DEFAULT 0,
  delivery_fee REAL DEFAULT 0, tax REAL DEFAULT 0, payment_fee REAL DEFAULT 0, total REAL,
  notes TEXT DEFAULT '', internal_notes TEXT DEFAULT '', cancel_reason TEXT DEFAULT '', assigned_to TEXT DEFAULT '',
  created_at TEXT, updated_at TEXT);
CREATE TABLE order_items(id TEXT PRIMARY KEY, order_id TEXT, product_id TEXT, name_ar TEXT, name_en TEXT,
  unit_price REAL, qty INTEGER, options TEXT DEFAULT '[]', removed TEXT DEFAULT '', notes TEXT DEFAULT '', line_total REAL);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE coupons(id TEXT PRIMARY KEY, code TEXT);
CREATE TABLE reservations(id TEXT PRIMARY KEY, code TEXT);
INSERT INTO roles VALUES('role-admin','super_admin','المشرف العام','Super Admin',1,'2026-01-01');
INSERT INTO users(id,name,email,phone,password_hash,is_active,created_at)
  VALUES('admin-old','صاحب المحل','admin@test.local','01000000001','${hash}',1,'2026-01-01');
INSERT INTO user_roles VALUES('admin-old','role-admin');
INSERT INTO categories VALUES('cat-old','grill','المشويات','Grills','🔥',0,1,'2026-01-01');
INSERT INTO products(id,category_id,name_ar,desc_ar,price,image,is_available,sort,created_at,updated_at)
  VALUES('prod-old','cat-old','كفتة قديمة','صنف موجود من قبل',200,'',1,0,'2026-01-01','2026-01-01');
INSERT INTO product_options VALUES('opt-old','prod-old','extra','جبنة','',15,0,0);
INSERT INTO orders(id,code,customer_name,phone,address,status,subtotal,delivery_fee,total,created_at,updated_at)
  VALUES('order-old','R-OLD-1','عميل قديم','01000000009','عنوان قديم','delivered',200,25,225,'2026-01-01','2026-01-01');
INSERT INTO order_items VALUES('item-old','order-old','prod-old','كفتة قديمة','',200,1,'[]','','',200);
INSERT INTO settings VALUES('whatsapp','"01024941694"');
INSERT INTO coupons VALUES('coupon-old','OLD10');
INSERT INTO reservations VALUES('res-old','T-OLD-1');
`);
old.close();

const server = spawn('node', ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, APP_ENV: 'development' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stderr.on('data', d => { serverLog += d; });
try {
  for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/bootstrap'); break; } catch { await sleep(200); } }
  const admin = client(), guest = client();

  let r = await guest('GET', '/api/bootstrap');
  check('لا حاجة لإعداد أول مع أدمن موجود', r.data.needs_setup === false, JSON.stringify(r.data).slice(0, 200));
  check('ثوابت المحل من الكود', r.data.restaurant.name === 'وصايه' &&
    r.data.restaurant.whatsapp === '01024941694' && r.data.restaurant.deliveryFee === 25);
  check('لا إعدادات ولا فروع ولا دفع في bootstrap',
    !('settings' in r.data) && !('branches' in r.data) && !('payment_methods' in r.data));
  check('منيو Slice استبدل التجريبي: 8 أقسام و42 صنفًا', r.data.categories.length === 8 && r.data.products.length === 42,
    r.data.categories.length + '/' + r.data.products.length);
  check('الصنف والقسم التجريبيان اختفيا', !r.data.products.some(p => p.id === 'prod-old') && !r.data.categories.some(c => c.id === 'cat-old'));
  check('كل صنف له صورة فريدة', r.data.products.every(p => p.image.startsWith('https://')) &&
    new Set(r.data.products.map(p => p.image)).size === 42);
  const marg = r.data.products.find(p => p.id === 'slice-margherita');
  check('مارجريتا بسعر وأحجام M/L/XL ومميزة', marg.price === 120 && marg.is_featured &&
    marg.options.filter(o => o.kind === 'size').map(o => marg.price + o.price_delta).join('/') === '120/155/200');
  check('إضافات Slice على البيتزا بأسعار الوسط', marg.options.filter(o => o.kind === 'extra').length === 14 &&
    marg.options.some(o => o.name_ar === 'أطراف موتزاريلا ستيكس' && o.price_delta === 75));
  check('أقسام Slice بالترتيب', r.data.categories.map(c => c.name).join('،') ===
    'بيتزا جبن وخضار،بيتزا دجاج،بيتزا لحم،بيتزا سي فود،سلايس،كالزوني،حلويات،إضافات وبطاطس');

  r = await guest('GET', '/api/menu');
  check('مسار المنيو يعمل', r.status === 200 && r.data.products.length === 42);
  r = await guest('GET', '/api/products?q=' + encodeURIComponent('مارجريتا'));
  check('بحث الأصناف يعمل', r.data.products.some(p => p.id === 'slice-margherita'));
  r = await guest('GET', '/api/categories');
  check('مسار الأقسام يعمل', r.data.categories.length === 8);

  r = await guest('POST', '/api/orders', { customer_name: 'أحمد', phone: '01012345678', items: [{ product_id: 'slice-margherita', qty: 1, option_ids: ['slice-margherita-s0'] }] });
  check('رفض طلب من غير عنوان', r.status === 400);
  r = await guest('POST', '/api/orders', { customer_name: 'أحمد', phone: '123', address: 'المنصورة', items: [{ product_id: 'slice-margherita', qty: 1, option_ids: ['slice-margherita-s0'] }] });
  check('رفض رقم هاتف ناقص', r.status === 400);
  r = await guest('POST', '/api/orders', { customer_name: 'أحمد', phone: '01012345678', address: 'المنصورة', items: [] });
  check('رفض سلة فاضية', r.status === 400);
  r = await guest('POST', '/api/orders', { customer_name: 'أحمد', phone: '01012345678', address: 'المنصورة', items: [{ product_id: 'nope', qty: 1 }] });
  check('رفض صنف غير موجود', r.status === 400);

  r = await guest('POST', '/api/orders', {
    customer_name: 'أحمد محمد', phone: '01012345678', address: 'المنصورة، شارع الجمهورية',
    notes: 'اتصل قبل الوصول', total: 1,
    items: [{ product_id: 'slice-margherita', qty: 2, option_ids: ['slice-margherita-s0', 'slice-margherita-x0'], notes: 'من غير بصل' }],
  });
  check('تسجيل طلب واتساب ناجح', r.status === 200 && r.data.order.status === 'new', JSON.stringify(r.data));
  check('السعر محسوب خادميًا لا من العميل', r.data.order.subtotal === 320 && r.data.order.delivery_fee === 25 && r.data.order.total === 345);
  const wa = new URL(r.data.whatsapp_url);
  const waText = wa.searchParams.get('text') || '';
  check('رابط واتساب على رقم المحل بصيغة دولية', wa.hostname === 'wa.me' && wa.pathname === '/201024941694');
  check('رسالة واتساب فيها الرقم والأصناف والإجمالي والبيانات',
    waText.includes(r.data.order.code) && waText.includes('مارجريتا × 2') && waText.includes('موتزاريلا') &&
    waText.includes('345') && waText.includes('أحمد محمد') && waText.includes('شارع الجمهورية') && waText.includes('اتصل قبل الوصول'));
  const newOrderId = r.data.order.id;

  r = await guest('GET', '/api/admin/orders');
  check('الزائر ممنوع من طلبات الإدارة', r.status === 401);
  for (const url of ['/api/admin/overview', '/api/admin/customers', '/api/admin/search?q=x']) {
    r = await guest('GET', url);
    check('الزائر ممنوع من ' + url, r.status === 401);
  }
  r = await admin('POST', '/api/auth/login', { identifier: 'admin@test.local', password: 'wrong-pass' });
  check('رفض كلمة مرور غلط', r.status === 401);
  r = await admin('POST', '/api/auth/login', { identifier: '01000000001', password: 'admin-pass-123' });
  check('دخول الأدمن القديم برقم الهاتف', r.status === 200 && r.data.admin.name === 'صاحب المحل', JSON.stringify(r.data));

  r = await admin('GET', '/api/admin/orders');
  check('الطلب الجديد والقديم مسجلان في الإدارة',
    r.data.orders.some(o => o.id === newOrderId && o.status_ar === 'جديد') &&
    r.data.orders.some(o => o.id === 'order-old'));
  r = await admin('GET', '/api/admin/orders?q=' + encodeURIComponent('أحمد'));
  check('بحث الطلبات يعمل', r.data.orders.length === 1 && r.data.orders[0].id === newOrderId);
  const cairoToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  r = await admin('GET', '/api/admin/orders?from=' + cairoToday + '&to=' + cairoToday);
  check('فلترة الطلبات بتاريخ النهاردة', r.data.orders.some(o => o.id === newOrderId) &&
    !r.data.orders.some(o => o.id === 'order-old'));
  r = await admin('GET', '/api/admin/orders?from=2999-01-01');
  check('فلترة تاريخ مستقبلي بلا نتائج', r.data.orders.length === 0);
  r = await admin('PATCH', '/api/admin/orders/' + newOrderId, { status: 'confirmed' });
  check('تأكيد الطلب', r.data.order.status_ar === 'مؤكد');
  r = await admin('PATCH', '/api/admin/orders/' + newOrderId, { status: 'preparing' });
  check('حالة بيتحضر', r.data.order.status_ar === 'بيتحضر');
  r = await admin('PATCH', '/api/admin/orders/' + newOrderId, { status: 'bogus' });
  check('رفض حالة غير صحيحة', r.status === 400);
  r = await admin('PATCH', '/api/admin/orders/' + newOrderId, { status: 'delivered' });
  check('حالة تم', r.data.order.status_ar === 'تم');

  r = await admin('POST', '/api/admin/categories', { name: 'حلويات', icon: '🍰' });
  check('إضافة قسم', r.status === 200 && r.data.category.name === 'حلويات', JSON.stringify(r.data));
  const dessertCat = r.data.category.id;
  r = await admin('PUT', '/api/admin/categories/' + dessertCat, { name: 'حلويات شرقية', icon: '🍮' });
  check('تعديل قسم', r.data.category.name === 'حلويات شرقية');
  r = await admin('PATCH', '/api/admin/categories/' + dessertCat, { sort: -1 });
  check('ترتيب قسم', r.data.category.sort === -1);
  r = await admin('DELETE', '/api/admin/categories/slice-cat-pizza-cheese');
  check('رفض حذف قسم فيه أصناف', r.status === 400);

  r = await admin('POST', '/api/admin/products', {
    name: 'كنافة', category_id: dessertCat, desc: 'كنافة نابلسية', price: 90,
    options: [{ kind: 'size', name: 'كبيرة', price_delta: 30 }, { kind: 'extra', name: 'مكسرات', price_delta: 20 }],
  });
  check('إضافة صنف بخيارات', r.status === 200 && r.data.product.options.length === 2, JSON.stringify(r.data));
  const kunafa = r.data.product.id;
  r = await admin('PUT', '/api/admin/products/' + kunafa, {
    name: 'كنافة نابلسية', category_id: dessertCat, desc: 'بالجبنة', price: 95, options: r.data.product.options,
  });
  check('تعديل صنف وسعره', r.data.product.name === 'كنافة نابلسية' && r.data.product.price === 95);
  r = await admin('PATCH', '/api/admin/products/' + kunafa, { is_available: false });
  check('إخفاء صنف', r.data.product.is_available === false);
  r = await guest('GET', '/api/products');
  check('الصنف المخفي لا يظهر للعميل', !r.data.products.some(p => p.id === kunafa));
  r = await admin('GET', '/api/admin/products');
  check('الصنف المخفي يظهر في الإدارة', r.data.products.some(p => p.id === kunafa));
  r = await guest('POST', '/api/orders', {
    customer_name: 'أحمد', phone: '01012345678', address: 'المنصورة', items: [{ product_id: kunafa, qty: 1 }],
  });
  check('رفض طلب صنف مخفي', r.status === 400);

  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
  r = await admin('POST', '/api/admin/upload', { mime: 'image/png', data_base64: png });
  check('رفع صورة صنف', r.status === 200 && r.data.url.startsWith('/uploads/'), JSON.stringify(r.data));
  const imgRes = await fetch(base + r.data.url);
  check('الصورة المرفوعة تُعرض', imgRes.status === 200);

  r = await admin('DELETE', '/api/admin/products/' + kunafa);
  check('حذف صنف', r.status === 200);
  r = await admin('DELETE', '/api/admin/categories/' + dessertCat);
  check('حذف قسم فارغ', r.status === 200);

  for (const [method, url] of [
    ['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings'],
    ['POST', '/api/auth/register'], ['GET', '/api/coupons/public'],
    ['POST', '/api/reservations'], ['POST', '/api/catering'],
    ['GET', '/api/orders/track'], ['GET', '/api/reviews'],
    ['GET', '/api/admin/dashboard'], ['GET', '/api/admin/reports'],
    ['GET', '/api/admin/staff'],
    ['GET', '/api/admin/roles'], ['GET', '/api/admin/branches'],
    ['GET', '/api/admin/payments'], ['GET', '/api/admin/backup'],
    ['GET', '/api/admin/audit'],
  ]) {
    r = await admin(method, url, method === 'GET' ? undefined : {});
    check('مسار محذوف ' + method + ' ' + url, r.status === 404, 'status=' + r.status);
  }

  /* حساب العميل: إنشاء ودخول وطلب مرتبط وطلباتي والعنوان وإعادة الطلب */
  const cust = client();
  r = await cust('GET', '/api/account/me');
  check('زائر بلا حساب', r.data.customer === null);
  r = await cust('GET', '/api/account/orders');
  check('طلباتي تتطلب دخول', r.status === 401);
  r = await cust('POST', '/api/account/register', { name: 'سارة', identifier: '01098765432', password: '123' });
  check('رفض كلمة مرور قصيرة', r.status === 400);
  r = await cust('POST', '/api/account/register', { name: 'سارة محمد', identifier: '01098765432', password: 'sara-pass-1', address: 'المنصورة، حي الجامعة' });
  check('إنشاء حساب عميل بالهاتف', r.status === 200 && r.data.customer.name === 'سارة محمد' && r.data.customer.address.includes('حي الجامعة'), JSON.stringify(r.data));
  const dup = client();
  r = await dup('POST', '/api/account/register', { name: 'سارة تانية', identifier: '01098765432', password: 'sara-pass-2' });
  check('رفض هاتف مسجل من قبل', r.status === 400);
  r = await cust('GET', '/api/account/me');
  check('جلسة العميل باقية', r.data.customer.phone === '01098765432');
  r = await cust('POST', '/api/orders', { items: [{ product_id: 'slice-margherita', qty: 1, option_ids: ['slice-margherita-s0'] }] });
  check('طلب المسجل ببيانات حسابه دون إعادة كتابة', r.status === 200 && r.data.order.total === 145, JSON.stringify(r.data));
  const custOrderId = r.data.order.id;
  r = await cust('GET', '/api/account/orders');
  check('طلباتي فيها الطلب المرتبط بالحساب', r.data.orders.some(o => o.id === custOrderId));
  check('طلباتي لا تعرض طلبات غيري', !r.data.orders.some(o => o.id === 'order-old'));
  r = await cust('PATCH', '/api/account/address', { address: 'المنصورة، شارع الجيش' });
  check('حفظ العنوان في الحساب', r.data.customer.address.includes('شارع الجيش'));
  r = await cust('POST', '/api/account/logout', {});
  check('خروج العميل', r.status === 200);
  r = await cust('GET', '/api/account/me');
  check('بعد الخروج لا جلسة', r.data.customer === null);
  r = await cust('POST', '/api/account/login', { identifier: '01098765432', password: 'wrong' });
  check('رفض دخول عميل بكلمة غلط', r.status === 401);
  r = await cust('POST', '/api/account/login', { identifier: '01098765432', password: 'sara-pass-1' });
  check('دخول العميل من جديد', r.status === 200 && r.data.customer.name === 'سارة محمد');
  r = await cust('GET', '/api/bootstrap');
  check('bootstrap فيه العميل المسجل وحالة الفتح', r.data.customer.name === 'سارة محمد' && typeof r.data.restaurant.open_now === 'boolean');
  check('وسوم الأصناف في bootstrap', 'is_featured' in r.data.products[0] && 'is_bestseller' in r.data.products[0]);
  r = await admin('POST', '/api/auth/login', { identifier: 'admin@test.local', password: 'admin-pass-123' });
  check('الأدمن يرجع بعد حساب العميل', r.status === 200);
  r = await admin('GET', '/api/admin/orders');
  check('طلب العميل المسجل ظاهر في الإدارة', r.data.orders.some(o => o.id === custOrderId && o.customer_name === 'سارة محمد'));

  /* نظرة عامة وعملاء وبحث عام من البيانات الحقيقية */
  r = await admin('GET', '/api/admin/overview');
  check('نظرة عامة: طلبات ومبيعات النهاردة', r.status === 200 &&
    r.data.stats.orders_today === 2 && r.data.stats.sales_today === 490 &&
    r.data.stats.sales_month === 490 && r.data.stats.new_orders === 1, JSON.stringify(r.data.stats));
  check('نظرة عامة: أصناف وأقسام وعملاء وإجمالي طلبات',
    r.data.stats.products === 42 && r.data.stats.categories === 8 &&
    r.data.stats.customers === 3 && r.data.stats.orders_total === 3);
  check('رسم آخر 7 أيام كامل', r.data.last7.length === 7 &&
    r.data.last7[6].orders === 2 && r.data.last7[6].sales === 490);
  check('أحدث الطلبات في النظرة العامة', r.data.recent_orders.length === 3 &&
    r.data.recent_orders[0].id === custOrderId);
  check('أكثر الأصناف طلبًا من الطلبات الحقيقية',
    r.data.top_products[0].name === 'مارجريتا' && r.data.top_products[0].qty === 3 &&
    r.data.top_products[0].total === 440, JSON.stringify(r.data.top_products));
  r = await admin('GET', '/api/admin/customers');
  const sara = r.data.customers.find(c => c.name === 'سارة محمد');
  const ahmed = r.data.customers.find(c => c.name === 'أحمد محمد');
  check('العملاء من الحسابات والطلبات', r.data.customers.length === 3 &&
    sara.registered === true && sara.orders_count === 1 && sara.total_spent === 145 &&
    ahmed.registered === false && ahmed.orders_count === 1 && ahmed.total_spent === 345 &&
    !!sara.last_order_at, JSON.stringify(r.data.customers));
  check('الأدمن لا يظهر ضمن العملاء', !r.data.customers.some(c => c.name === 'صاحب المحل'));
  r = await admin('GET', '/api/admin/customers?q=' + encodeURIComponent('سارة'));
  check('بحث العملاء يعمل', r.data.customers.length === 1 && r.data.customers[0].name === 'سارة محمد');
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent('مارجريتا'));
  check('بحث عام يجد الأصناف', r.data.products.some(x => x.id === 'slice-margherita'));
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent('أحمد'));
  check('بحث عام يجد الطلبات والعملاء',
    r.data.orders.some(o => o.id === newOrderId) && r.data.customers.some(c => c.name === 'أحمد محمد'));
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent('بيتزا جبن'));
  check('بحث عام يجد الأقسام', r.data.categories.some(c => c.id === 'slice-cat-pizza-cheese'));
  r = await admin('GET', '/api/admin/search');
  check('بحث عام فارغ بلا نتائج', r.data.orders.length === 0 && r.data.products.length === 0);

  const appJs = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  check('واجهة العميل فيها طلب واتساب', appJs.includes('اطلب على واتساب'));
  check('لوحة إدارة كبيرة بخمس صفحات وشريط جانبي وبحث عام',
    appJs.includes("'overview', '📊', 'نظرة عامة'") && appJs.includes("'orders', '🧾', 'الطلبات'") &&
    appJs.includes("'products', '🍽️', 'الأصناف'") && appJs.includes("'categories', '🗂️', 'الأقسام'") &&
    appJs.includes("'customers', '👥', 'العملاء'") && appJs.includes('admin-side') &&
    appJs.includes('admin-search') && appJs.includes('نظرة عامة'));
  check('إدارة: إحصائيات ورسم وأحدث طلبات وأكثر أصناف وعملاء',
    appJs.includes('مبيعات آخر 7 أيام') && appJs.includes('أحدث الطلبات') &&
    appJs.includes('أكتر أصناف بتتطلب') && appJs.includes('طلب كزائر'));
  check('إدارة: حالة سريعة ونسخ وطباعة وسعر سريع ونسخ صنف وفلترة تاريخ',
    appJs.includes('data-quick-status') && appJs.includes('data-copy-order') &&
    appJs.includes('data-print-order') && appJs.includes('data-quick-price') &&
    appJs.includes('data-copy-product') && appJs.includes('ofrom'));
  for (const word of ['كوبون', 'نقاط', 'حجز طاولة', 'مناسبات', 'إحالة', 'تقييمات', 'مفضلة', 'تقارير', 'إعدادات الموقع'])
    check('غياب «' + word + '» من الواجهة', !appJs.includes(word) && !indexHtml.includes(word));
  check('شاشة التحميل باقية', indexHtml.includes('boot-splash') && indexHtml.includes('جارٍ التحميل'));
  const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
  check('صفحة رئيسية بهيرو وأقسام ومميز وخطوات',
    appJs.includes('hero-home') && appJs.includes('أقسام المنيو') && appJs.includes('أصناف مميزة') && appJs.includes('إزاي تطلب؟'));
  check('هيدر فيه رئيسية ومنيو وسلة وحساب',
    appJs.includes('الرئيسية') && appJs.includes('#/menu') && appJs.includes('#/cart') && appJs.includes('تسجيل الدخول'));
  check('صفحة سلة وحساب ودخول وإعادة طلب',
    appJs.includes('سلة الطلب') && appJs.includes('طلباتي') && appJs.includes('اطلب تاني') && appJs.includes('#/register'));
  check('وضع ليلي كامل بلا وميض',
    css.includes('html[data-theme="dark"]') && indexHtml.includes('wasaya_theme') && appJs.includes('data-theme-toggle'));
  check('أنيميشن ظهور وصور وطيران للسلة واحترام تقليل الحركة',
    css.includes('.reveal') && css.includes('kenburns') && appJs.includes('flyToCart') && css.includes('prefers-reduced-motion'));
  check('غياب صانع البيتزا والمكونات الكرتونية وطبقات الإضافات',
    !appJs.includes('اصنع بيتزتك') && !appJs.includes('pizza-builder') &&
    !appJs.includes('float-ing') && !appJs.includes('pizzaLayerHtml') &&
    !appJs.includes('data-builder') && !css.includes('.float-ing') &&
    !css.includes('.pizza-layer') && !css.includes('.piece-') &&
    !css.includes('.pizza-builder') && !css.includes('.extra-chip'));
  check('هيرو واقعي: صورة حقيقية وبخار خفيف وبطاقة طلب',
    appJs.includes('hero-photo') && appJs.includes('hero-photo-img') &&
    appJs.includes('steam-path') && appJs.includes('بيتزا سخنة وطعم يجنن') &&
    css.includes('.hero-photo') && css.includes('heroKenBurns'));
  check('طلب عادي من الهيرو: بطاقات مميزة تفتح تفاصيل الصنف',
    appJs.includes('heroQuickHtml') && appJs.includes('اطلب على طول') &&
    appJs.includes('quick-card') && appJs.includes('data-open-product') &&
    appJs.includes('data-add') && appJs.includes('openProduct') &&
    css.includes('.hero-order') && css.includes('.quick-card'));
  check('حركة هيرو سلسة: عمق خفيف وتمرير وأزرار مغناطيسية',
    appJs.includes('bindHeroMotion') && appJs.includes('--hero-scroll') &&
    appJs.includes('magnetic') && css.includes('.hero-aurora') &&
    css.includes('cubic-bezier(.22,1,.36,1)'));
  check('تأثيرات خفيفة: ضوء بطاقات ونص لامع وشريط متحرك وبنتو وعدّاد وشريط سفلي',
    css.includes('.spotlight') && css.includes('.shiny-text') && css.includes('.marquee') &&
    css.includes('.bento') && css.includes('.dock') && css.includes('.glow-border') &&
    css.includes('.grid-bg') && appJs.includes('runTickers') && appJs.includes('dockHtml'));

  r = await guest('POST', '/api/orders', {
    customer_name: 'أحمد', phone: '01012345678', address: 'المنصورة',
    items: [{ product_id: 'slice-pepperoni', qty: 1 }],
  });
  check('رفض بيتزا من غير حجم', r.status === 400);
  r = await guest('POST', '/api/orders', {
    customer_name: 'أحمد محمد', phone: '01012345678', address: 'المنصورة',
    items: [{ product_id: 'slice-pepperoni', qty: 1, option_ids: ['slice-pepperoni-s2', 'slice-pepperoni-x6'] }],
  });
  check('سعر XL مع إضافة بيبروني صحيح', r.status === 200 && r.data.order.subtotal === 350 && r.data.order.total === 375,
    JSON.stringify(r.data));
  r = await admin('GET', '/api/admin/products');
  const margAdmin = r.data.products.find(p => p.id === 'slice-margherita');
  r = await admin('PUT', '/api/admin/products/slice-margherita', {
    name: margAdmin.name, category_id: margAdmin.category_id, desc: margAdmin.desc,
    price: 121, image: margAdmin.image, options: margAdmin.options,
  });
  check('الأدمن يعدّل سعر صنف Slice', r.status === 200 && r.data.product.price === 121, JSON.stringify(r.data));

  r = await admin('POST', '/api/auth/logout', {});
  check('خروج الإدارة', r.status === 200);
  r = await admin('GET', '/api/admin/orders');
  check('بعد الخروج لا وصول للإدارة', r.status === 401);
} catch (e) {
  failed++;
  console.log('  ✗ استثناء', e.message, serverLog.slice(-500));
} finally {
  server.kill();
  await sleep(300);
  const verify = createClient({ url: 'file:' + path.join(dataDir, 'restaurant.db') });
  const tables = (await verify.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('settings','coupons','reservations')")).rows;
  check('جداول القاعدة القديمة لم تُحذف', tables.length === 3);
  const kept = await verify.execute("SELECT COUNT(*) c FROM orders WHERE id='order-old'");
  check('طلب القاعدة القديمة باقٍ', Number(kept.rows[0].c) === 1);
  const keptItem = await verify.execute("SELECT name_ar, unit_price FROM order_items WHERE id='item-old'");
  check('بند الطلب القديم باقٍ باسمه وسعره', keptItem.rows[0].name_ar === 'كفتة قديمة' && Number(keptItem.rows[0].unit_price) === 200);
  const marker = await verify.execute("SELECT value FROM app_meta WHERE key='menu_seed_slice_v1'");
  check('علامة زرع منيو Slice موجودة', marker.rows.length === 1);
  verify.close();
  const server2 = spawn('node', ['server.js'], {
    cwd: root, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, APP_ENV: 'development' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let boot2 = null;
    for (let i = 0; i < 60; i++) {
      try { boot2 = await (await fetch(base + '/api/bootstrap')).json(); break; } catch { await sleep(200); }
    }
    const marg2 = boot2?.products.find(p => p.id === 'slice-margherita');
    check('إعادة التشغيل لا تعيد الزرع وتعديل الأدمن باقٍ',
      boot2?.products.length === 42 && boot2?.categories.length === 8 && marg2?.price === 121,
      JSON.stringify({ n: boot2?.products.length, price: marg2?.price }));
  } finally { server2.kill(); await sleep(300); }
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
