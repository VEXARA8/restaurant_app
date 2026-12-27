/* اختبار شامل للنظام: إعداد، حسابات، صلاحيات، منيو، سلة، كوبون، طلب، واتساب،
   تتبع، مطبخ، توصيل، تقييم، تقارير، نسخ احتياطي */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'restaurant-test-'));
const PORT = 3199;
const base = 'http://127.0.0.1:' + PORT;
const server = spawn('node', ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, APP_ENV: 'development' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra); }
}
function client() {
  const jar = {};
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': jar.csrf || '',
        Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') },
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/bootstrap'); break; } catch { await sleep(200); } }
  const admin = client(), customer = client(), guest = client(), kitchen = client(), delivery = client();

  let r = await admin('GET', '/api/bootstrap');
  check('النظام يطلب الإعداد الأول', r.data.needs_setup === true);
  check('لا توجد طرق دفع وهمية مفعّلة', r.data.payment_methods.every(m => m.type !== 'gateway'));
  check('قدرات SMTP/SMS/Gateway صادقة (غير مفعّلة)', !r.data.capabilities.smtp && !r.data.capabilities.sms && !r.data.capabilities.gateway);

  r = await admin('POST', '/api/setup', {
    name: 'المشرف', email: 'admin@test.local', phone: '01000000001', password: 'admin-pass-123',
    restaurant_name_ar: 'مطعم الاختبار', restaurant_name_en: 'Test Restaurant',
    whatsapp: '201012345678', phone_restaurant: '01012345678', address: 'القاهرة', delivery_fee: 20, starter_menu: true,
  });
  check('إنشاء Super Admin من الإعداد الأول', r.status === 200 && r.data.user.roles[0].slug === 'super_admin', JSON.stringify(r.data));
  r = await admin('POST', '/api/setup', { name: 'x', email: 'x@x.co', password: 'password123' });
  check('رفض إعادة الإعداد', r.status === 409);

  r = await guest('GET', '/api/bootstrap');
  check('المنيو الابتدائي والفروع ظاهرة', r.data.categories.length >= 14 && r.data.branches.length === 1);
  const branchId = r.data.branches[0].id;
  r = await guest('GET', '/api/products?limit=200');
  check('المنتجات بأسعار وخيارات حقيقية', r.data.total >= 60 && r.data.products[0].options.length > 0);
  const burger = r.data.products.find(p => p.name_en.includes('Burger'));
  const large = burger.options.find(o => o.kind === 'size' && o.price_delta > 0);
  const cheese = burger.options.find(o => o.kind === 'extra');

  r = await customer('POST', '/api/auth/register', { name: 'عميل', email: 'cust@test.local', phone: '01000000002', password: 'cust-pass-123' });
  check('تسجيل عميل جديد', r.status === 200 && r.data.user.roles[0].slug === 'customer');
  const devToken = r.data.dev_verify_token;
  check('رمز تأكيد البريد في وضع التطوير فقط', !!devToken);
  r = await customer('POST', '/api/auth/verify-email', { token: devToken });
  check('تأكيد البريد بالرمز', r.status === 200);
  r = await customer('POST', '/api/auth/register', { name: 'مكرر', email: 'cust@test.local', phone: '01000000003', password: 'cust-pass-123' });
  check('منع الحساب المكرر', r.status === 400);

  r = await customer('GET', '/api/admin/dashboard');
  check('العميل ممنوع من لوحة الإدارة (Backend)', r.status === 403);
  r = await guest('GET', '/api/admin/orders');
  check('الزائر ممنوع من طلبات الإدارة', r.status === 401);

  /* كوبون + موظفون */
  r = await admin('POST', '/api/admin/coupons', { code: 'WELCOME10', name_ar: 'خصم ترحيبي', type: 'percent', value: 10, is_active: true });
  check('إنشاء كوبون', r.status === 200);
  r = await admin('GET', '/api/admin/roles');
  const kitchenRole = r.data.roles.find(x => x.slug === 'kitchen');
  const deliveryRole = r.data.roles.find(x => x.slug === 'delivery');
  check('الرتب الافتراضية الثمانية موجودة', r.data.roles.length >= 8);
  r = await admin('POST', '/api/admin/staff', { name: 'طباخ', email: 'kitchen@test.local', phone: '01000000004', password: 'kitchen-pass-1', role_ids: [kitchenRole.id] });
  check('إنشاء موظف مطبخ', r.status === 200);
  r = await admin('POST', '/api/admin/staff', { name: 'سائق', email: 'delivery@test.local', phone: '01000000005', password: 'delivery-pass-1', role_ids: [deliveryRole.id] });
  const deliveryId = r.data.id;
  check('إنشاء موظف توصيل', r.status === 200);
  await kitchen('GET', '/api/bootstrap');
  r = await kitchen('POST', '/api/auth/login', { identifier: 'kitchen@test.local', password: 'kitchen-pass-1' });
  check('دخول المطبخ', r.status === 200);
  r = await kitchen('GET', '/api/admin/customers');
  check('المطبخ لا يرى العملاء', r.status === 403);
  await delivery('GET', '/api/bootstrap');
  await delivery('POST', '/api/auth/login', { identifier: 'delivery@test.local', password: 'delivery-pass-1' });

  /* سلة ومزامنة */
  const cartItems = [{ product_id: burger.id, qty: 2, option_ids: [large.id, cheese.id], removed: 'بصل', notes: 'حار قليلًا', _name: burger.name_ar, _unit: 0, _options: [] }];
  r = await customer('PUT', '/api/cart', { items: cartItems });
  check('حفظ سلة العميل على الخادم', r.status === 200);
  r = await customer('GET', '/api/cart');
  check('استرجاع السلة المحفوظة', r.data.items.length === 1);

  const orderPayload = {
    customer_name: 'عميل', phone: '01000000002', branch_id: branchId, fulfillment: 'delivery',
    address: 'مدينة نصر، شارع مصطفى النحاس، مبنى 5', items: cartItems,
    coupon_code: 'WELCOME10', payment_method: 'cash_delivery', channel: 'whatsapp',
  };
  r = await customer('POST', '/api/checkout/quote', orderPayload);
  const expectedUnit = burger.price + large.price_delta + cheese.price_delta;
  const expectedSubtotal = expectedUnit * 2;
  check('حساب السعر من الخادم (حجم+إضافة)', r.data.subtotal === expectedSubtotal, JSON.stringify(r.data));
  check('خصم الكوبون 10%', r.data.discount === Math.round(expectedSubtotal * 0.1 * 100) / 100);
  check('رسوم التوصيل من الفرع', r.data.delivery_fee === 20);
  check('الإجمالي النهائي صحيح', r.data.total === Math.round((expectedSubtotal - r.data.discount + 20) * 100) / 100);

  r = await customer('POST', '/api/orders', { ...orderPayload, payment_method: 'gateway' });
  check('رفض دفع بطاقة دون بوابة حقيقية', r.status === 400);
  r = await customer('POST', '/api/orders', orderPayload);
  check('إنشاء الطلب عبر واتساب', r.status === 200 && r.data.order.status === 'new', JSON.stringify(r.data));
  check('رابط واتساب برسالة منظمة فيها رقم الطلب والإجمالي',
    r.data.whatsapp_url?.includes('wa.me/201012345678') && decodeURIComponent(r.data.whatsapp_url).includes(r.data.order.code));
  check('الرسالة توضح أن فتح واتساب ليس تأكيدًا', r.data.message.includes('لا يعني التأكيد'));
  const order = r.data.order;

  r = await guest('GET', `/api/orders/track?code=${order.code}&phone=01000000002`);
  check('تتبع الزائر برقم الطلب والهاتف', r.status === 200 && r.data.order.history.length >= 1);
  r = await guest('GET', `/api/orders/track?code=${order.code}&phone=01999999999`);
  check('منع التتبع بهاتف خاطئ', r.status === 404);

  /* دورة حالة الطلب والصلاحيات */
  r = await kitchen('GET', '/api/admin/orders');
  check('المطبخ لا يرى الطلبات الجديدة قبل التأكيد', r.data.orders.length === 0);
  r = await admin('PATCH', '/api/admin/orders/' + order.id, { status: 'confirmed', assigned_to: deliveryId });
  check('تأكيد الطلب وإسناده للتوصيل', r.status === 200 && r.data.order.status === 'confirmed');
  r = await kitchen('GET', '/api/admin/orders');
  check('المطبخ يرى الطلب المؤكد', r.data.orders.length === 1);
  r = await kitchen('PATCH', '/api/admin/orders/' + order.id, { status: 'delivered' });
  check('المطبخ لا يستطيع التسليم', r.status === 403);
  r = await kitchen('PATCH', '/api/admin/orders/' + order.id, { status: 'preparing' });
  check('المطبخ يبدأ التحضير', r.status === 200);
  r = await kitchen('PATCH', '/api/admin/orders/' + order.id, { status: 'ready' });
  check('المطبخ يعلن الجاهزية', r.status === 200);
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'out_for_delivery' });
  check('التوصيل يخرج بالطلب المسند إليه', r.status === 200);
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'delivered' });
  check('التوصيل يسلّم والدفع النقدي يُسجَّل مدفوعًا', r.status === 200 && r.data.order.payment_status === 'paid');
  r = await customer('GET', '/api/auth/me');
  check('العميل كسب نقاط ولاء بعد التسليم', r.data.user.points > 0, 'points=' + r.data.user.points);

  r = await customer('POST', '/api/reviews', { order_id: order.id, product_id: burger.id, rating: 5, comment: 'رائع جدًا' });
  check('تقييم مرتبط بطلب حقيقي مسلّم', r.status === 200);
  r = await customer('POST', '/api/reviews', { order_id: order.id, product_id: burger.id, rating: 1, comment: 'مكرر' });
  check('منع التقييم المكرر', r.status === 400);
  r = await admin('GET', '/api/admin/reviews?status=pending');
  const reviewId = r.data.reviews[0]?.id;
  r = await admin('PATCH', '/api/admin/reviews/' + reviewId, { status: 'approved' });
  check('اعتماد التقييم من الإدارة', r.status === 200);
  r = await guest('GET', '/api/reviews');
  check('التقييم المعتمد ظاهر للعملاء', r.data.reviews.length === 1);

  /* طلب زائر + إلغاء بسبب */
  r = await guest('GET', '/api/bootstrap');
  r = await guest('POST', '/api/orders', { ...orderPayload, customer_name: 'زائر', phone: '01000000009', coupon_code: '', channel: 'web' });
  check('طلب كزائر دون حساب', r.status === 200);
  const guestOrder = r.data.order;
  r = await admin('PATCH', '/api/admin/orders/' + guestOrder.id, { status: 'cancelled' });
  check('الإلغاء يتطلب سببًا', r.status === 400);
  r = await admin('PATCH', '/api/admin/orders/' + guestOrder.id, { status: 'cancelled', cancel_reason: 'العميل طلب الإلغاء' });
  check('إلغاء بسبب مسجل', r.status === 200 && r.data.order.cancel_reason.includes('الإلغاء'));

  /* تقارير ولوحة وتصدير ونسخ احتياطي */
  r = await admin('GET', '/api/admin/dashboard');
  check('لوحة المعلومات بأرقام حقيقية', r.data.total_orders === 1 && r.data.completed_orders === 1 && r.data.cancelled_orders === 1 && r.data.series.length === 14);
  check('لوحة المعلومات تقارن اليوم بأمس وتوزع الحالات',
    typeof r.data.yesterday_sales === 'number' && r.data.status_counts.delivered === 1 && r.data.status_counts.cancelled === 1);
  r = await admin('GET', '/api/admin/live');
  check('نبض الإدارة الحي للطلبات الجديدة', r.status === 200 && r.data.new_orders === 0 && !!r.data.latest_order?.code);
  r = await guest('GET', '/api/admin/live');
  check('نبض الإدارة محمي من الزوار', r.status === 401);
  r = await kitchen('GET', '/api/admin/search?q=' + encodeURIComponent('عميل'));
  check('البحث العام يحترم صلاحيات المطبخ (لا عملاء)', r.status === 200 && r.data.customers.length === 0);
  r = await admin('GET', '/api/admin/reports');
  check('التقارير تجمع المبيعات والمنتجات والعملاء', r.data.summary.revenue > 0 && r.data.top_products.length > 0);
  const csvRes = await fetch(base + '/api/admin/export/orders', { headers: { Cookie: '' } });
  check('التصدير محمي من الزوار', csvRes.status === 401);
  r = await admin('GET', '/api/admin/audit');
  check('سجل العمليات يسجل الإجراءات', r.data.logs.length > 3);
  r = await admin('GET', '/api/admin/notifications');
  check('إشعارات الإدارة تصل عند طلب جديد', r.data.notifications.length > 0);

  /* منتج جديد + بحث + إعدادات */
  r = await admin('GET', '/api/admin/categories');
  const catId = r.data.items[0].id;
  r = await admin('POST', '/api/admin/products', {
    category_id: catId, name_ar: 'طبق اختبار فريد', name_en: 'Unique Test Dish', price: 99,
    is_available: true, options: [{ kind: 'extra', name_ar: 'صوص', name_en: 'Sauce', price_delta: 5 }],
  });
  check('إضافة منتج من الإدارة', r.status === 200);
  r = await guest('GET', '/api/products?q=' + encodeURIComponent('فريد'));
  check('البحث يجد المنتج الجديد', r.data.products.some(p => p.name_ar === 'طبق اختبار فريد'));
  r = await admin('PUT', '/api/admin/settings', { settings: { color_primary: '#123456', whatsapp: '201099999999' } });
  check('تعديل الإعدادات والألوان والواتساب', r.data.settings.color_primary === '#123456');

  /* استعادة كلمة المرور */
  r = await guest('POST', '/api/auth/forgot', { email: 'cust@test.local' });
  check('طلب استعادة كلمة المرور', r.status === 200 && !!r.data.dev_reset_token);
  r = await guest('POST', '/api/auth/reset', { token: r.data.dev_reset_token, password: 'new-cust-pass-1' });
  check('تعيين كلمة مرور جديدة', r.status === 200);

  /* رفع إثبات خاص + نسخ احتياطي واستعادة (الصور داخل قاعدة البيانات) */
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  r = await guest('POST', '/api/upload', { data: png, private: true });
  check('رفع إثبات دفع خاص داخل قاعدة البيانات', r.status === 200 && !!r.data.file);
  const proofFile = r.data.file;
  r = await admin('GET', '/api/admin/proof/' + proofFile);
  check('الإدارة ترى إثبات الدفع الخاص', r.status === 200);
  r = await guest('GET', '/api/admin/proof/' + proofFile);
  check('الزائر لا يرى إثبات الدفع الخاص', r.status === 401 || r.status === 403);
  r = await admin('GET', '/api/admin/backup');
  check('تنزيل نسخة احتياطية JSON كاملة', r.status === 200 && r.data.app === 'restaurant-platform' && r.data.tables.orders.length >= 2);
  const backupB64 = Buffer.from(JSON.stringify(r.data)).toString('base64');
  r = await admin('POST', '/api/admin/restore', { data: backupB64 });
  check('استعادة النسخة الاحتياطية فورًا', r.status === 200);
  r = await admin('GET', '/api/bootstrap');
  check('النظام سليم بعد الاستعادة', r.data.needs_setup === false && r.data.categories.length > 0);


  /* جولة ثالثة: عروض بعدّاد، كانبان/مطبخ، رسوم، ونصوص طبيعية */
  const endsAt = new Date(Date.now() + 2 * 86400e3).toISOString();
  r = await admin('POST', '/api/admin/coupons', { code: 'SOON20', name_ar: 'عرض بينتهي قريب', type: 'percent', value: 20, ends_at: endsAt, is_active: true });
  check('إنشاء كوبون بتاريخ انتهاء', r.status === 200);
  r = await guest('GET', '/api/coupons/public');
  check('الكوبون العام يرجع تاريخ الانتهاء للعدّاد', r.data.coupons.some(c => c.code === 'SOON20' && c.ends_at));
  r = await kitchen('GET', '/api/admin/orders');
  check('شاشة المطبخ تعتمد على طلبات بنطاق المطبخ فقط', r.status === 200 && r.data.orders.every(o => ['confirmed', 'preparing', 'ready'].includes(o.status)));
  r = await admin('GET', '/api/admin/reports');
  check('التقارير ترجع بيانات رسوم SVG (يوم/منتجات/دفع)',
    Array.isArray(r.data.by_day) && Array.isArray(r.data.top_products) && Array.isArray(r.data.by_payment) && r.data.by_payment.length > 0);
  const appJs = await (await fetch(base + '/app.js')).text();
  check('الواجهة فيها كانبان ومطبخ وعرض سريع وعدّاد عروض',
    appJs.includes('renderKanban') && appJs.includes('adminKitchen') && appJs.includes('openQuickView') && appJs.includes('data-countdown'));
  check('الواجهة فيها حفظ بيانات الزائر وتتبع حي ومعاينة إعدادات',
    appJs.includes('checkoutDraft') && appJs.includes('trk-refresh') && appJs.includes('settings-preview'));
  const bannedWords = [['ذكاء', 'اصطناعي'].join(' '), ['artificial', 'intelligence'].join(' '),
    ['chat', 'gpt'].join(''), ['open', 'ai'].join(''), ['powered', 'by'].join(' '),
    ['generated', 'by'].join(' '), ['cla', 'ude'].join(''), ['copi', 'lot'].join('')];
  const homeHtml = await (await fetch(base + '/')).text();
  const serverSrc = fs.readFileSync(root + '/server.js', 'utf8');
  check('النصوص طبيعية بلا عبارات دخيلة في الواجهة والكود',
    bannedWords.every(w => !appJs.toLowerCase().includes(w) && !homeHtml.toLowerCase().includes(w) && !serverSrc.toLowerCase().includes(w)));

  /* توسيع المنيو مرة واحدة: لا تكرار ولا لمس للموجود */
  const menuBefore = await guest('GET', '/api/products?limit=200');
  const namesBefore = menuBefore.data.products.map(p => p.name_ar);
  check('أسماء الأصناف بلا تكرار', new Set(namesBefore).size === namesBefore.length);
  const kofta = menuBefore.data.products.find(p => p.name_ar === 'كفتة على الفحم');
  check('أصناف جديدة من أقسام جديدة ظاهرة', !!kofta && menuBefore.data.products.some(p => p.name_ar === 'كنافة نابلسية'));
  r = await guest('GET', '/api/products?q=' + encodeURIComponent('طحينة'));
  check('البحث يشمل المكونات', r.data.products.length > 0 && r.data.products.every(p => (p.name_ar + p.desc_ar + (p.ingredients_ar || '')).includes('طحينة')));
  const bootAgain = await guest('GET', '/api/bootstrap');
  const menuAfter = await guest('GET', '/api/products?limit=200');
  check('إعادة التهيئة لا تكرر الأصناف', menuAfter.data.total === menuBefore.data.total && bootAgain.data.categories.length >= 14);

  /* جولة سابعة: حالة حية، اقتراحات، كوبون أفضل، تعديل سريع، انتباه وهدف */
  r = await admin('PUT', '/api/admin/settings', { settings: { open_time: '00:00', close_time: '00:00', daily_sales_goal: 1000, low_stock_threshold: 5 } });
  check('ضبط مواعيد وهدف مبيعات وحد مخزون من الإعدادات', r.status === 200 && r.data.settings.daily_sales_goal === 1000);
  r = await admin('PUT', '/api/admin/settings', { settings: { open_time: '25:99' } });
  check('رفض مواعيد عمل غير صالحة', r.status === 400);
  r = await guest('GET', '/api/bootstrap');
  check('حالة المطعم الحية في الإقلاع (مفتوح + وقت توصيل)', r.data.status.open_now === true && r.data.status.eta_minutes > 0);
  r = await guest('GET', '/api/search/suggest?q=' + encodeURIComponent('برجر'));
  check('اقتراحات بحث فورية بأصناف حقيقية', r.status === 200 && r.data.products.length > 0);
  r = await guest('GET', '/api/search/suggest?q=x');
  check('اقتراحات البحث تتطلب حرفين', r.data.products.length === 0);
  r = await customer('POST', '/api/cart/suggestions', { items: cartItems, phone: '01000000002' });
  check('اقتراحات إكمال السلة من أصناف متاحة', r.status === 200 && r.data.suggestions.length > 0
    && r.data.suggestions.every(p => p.id !== burger.id));
  check('أفضل كوبون عام ينطبق يُحسب خادميًا', r.data.best_coupon?.code === 'SOON20' && r.data.best_coupon.discount > 0,
    JSON.stringify(r.data.best_coupon));
  r = await customer('PATCH', '/api/admin/products/' + burger.id + '/quick', { price: 1 });
  check('التعديل السريع ممنوع على العملاء', r.status === 401 || r.status === 403);
  const priceBefore = burger.price;
  r = await admin('PATCH', '/api/admin/products/' + burger.id + '/quick', { price: priceBefore + 5, stock: 2 });
  check('تعديل سريع للسعر والمخزون من الإدارة', r.status === 200 && r.data.product.price === priceBefore + 5 && r.data.product.stock === 2);
  r = await admin('PATCH', '/api/admin/products/' + burger.id + '/quick', { price: -3 });
  check('رفض سعر سريع غير صالح', r.status === 400);
  r = await admin('GET', '/api/admin/dashboard');
  check('ملخص محتاج انتباهك بأعداد حقيقية', !!r.data.attention && r.data.attention.low_stock >= 1);
  check('هدف المبيعات اليومي بشريط تقدم حقيقي', r.data.daily_goal?.goal === 1000 && typeof r.data.daily_goal.percent === 'number');
  check('آخر نشاطات من سجل العمليات حسب الصلاحية', Array.isArray(r.data.recent_activity) && r.data.recent_activity.length > 0);
  r = await guest('POST', '/api/orders', { ...orderPayload, coupon_code: '', channel: 'web',
    scheduled_at: new Date(Date.now() - 3600e3).toISOString() });
  check('رفض موعد مجدول في الماضي', r.status === 400);
  const slot = new Date(Date.now() + 26 * 3600e3); slot.setMinutes(0, 0, 0);
  r = await guest('POST', '/api/orders', { ...orderPayload, coupon_code: '', channel: 'web', scheduled_at: slot.toISOString() });
  check('طلب مجدول بموعد صالح داخل مواعيد العمل', r.status === 200 && !!r.data.order.scheduled_at, JSON.stringify(r.data).slice(0, 200));
  const appJs7 = await (await fetch(base + '/app.js')).text();
  check('الواجهة فيها حالة حية واقتراحات ومشاركة وآخر طلب وفترات',
    appJs7.includes('statusHtml') && appJs7.includes('loadCartExtras') && appJs7.includes('shareProduct')
    && appJs7.includes('lastOrder') && appJs7.includes('co-slot') && appJs7.includes('attention-grid'));

  /* صفحات ثابتة وSEO */
  const home = await (await fetch(base + '/')).text();
  check('الواجهة تُخدَّم من الخادم', home.includes('id="app"'));
  const sitemap = await (await fetch(base + '/sitemap.xml')).text();
  check('خريطة موقع للمنتجات', sitemap.includes('/#/product/'));
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent('فريد'));
  check('البحث العام يجد المنتجات للإدارة', r.status === 200 && r.data.products.some(p => p.name_ar === 'طبق اختبار فريد'));
  r = await customer('GET', '/api/admin/search?q=test');
  check('البحث العام ممنوع على العملاء', r.status === 401 || r.status === 403);
  const manifestRes = await fetch(base + '/manifest.webmanifest');
  const manifest = await manifestRes.json();
  check('PWA manifest بأيقونات حقيقية', manifestRes.status === 200 && manifest.icons.length >= 1 && manifest.display === 'standalone');
  const swRes = await fetch(base + '/sw.js');
  const swText = await swRes.text();
  check('Service Worker لا يخزن API', swRes.status === 200 && swText.includes("startsWith('/api/')"));
  const iconRes = await fetch(base + '/icon.svg');
  check('أيقونة PWA تُخدَّم', iconRes.status === 200 && (iconRes.headers.get('content-type') || '').includes('image/svg+xml'));
} catch (e) {
  failed++; console.error('خطأ غير متوقع:', e);
} finally {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
  process.exit(failed ? 1 : 0);
}
