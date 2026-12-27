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
  check('رمز تسليم 4 أرقام يظهر للعميل عند إنشاء طلب التوصيل',
    /^\d{4}$/.test(order.delivery_code || ''), JSON.stringify(order.delivery_code));
  r = await guest('GET', `/api/orders/track?code=${order.code}&phone=01000000002`);
  check('رمز التسليم يظهر في تتبع العميل', r.data.order.delivery_code === order.delivery_code);
  r = await delivery('GET', '/api/admin/orders');
  check('رمز التسليم لا يظهر لموظف التوصيل',
    r.data.orders.length === 1 && !r.data.orders[0].delivery_code);
  r = await kitchen('GET', '/api/admin/orders');
  check('رمز التسليم لا يظهر للمطبخ', r.data.orders.every(o => !o.delivery_code));
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'out_for_delivery' });
  check('التوصيل يخرج بالطلب المسند إليه', r.status === 200);
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'delivered' });
  check('التسليم بلا رمز مرفوض', r.status === 400);
  const wrongCode = order.delivery_code === '0000' ? '1111' : '0000';
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'delivered', delivery_code: wrongCode });
  check('التسليم برمز خاطئ مرفوض', r.status === 400);
  r = await delivery('PATCH', '/api/admin/orders/' + order.id, { status: 'delivered', delivery_code: order.delivery_code });
  check('التوصيل يسلّم بالرمز والدفع النقدي يُسجَّل مدفوعًا', r.status === 200 && r.data.order.payment_status === 'paid');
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


  /* جولة الحجوزات والمناسبات والإحالة والإدارة الأقوى */
  await customer('GET', '/api/bootstrap');
  r = await customer('POST', '/api/auth/login', { identifier: 'cust@test.local', password: 'new-cust-pass-1' });
  check('إعادة دخول العميل بعد تغيير كلمة المرور', r.status === 200);
  const reserveAt = new Date(Date.now() + 3 * 3600e3).toISOString();
  r = await customer('POST', '/api/reservations', { customer_name: 'عميل', phone: '01000000002',
    branch_id: branchId, reserved_at: reserveAt, guests: 4, notes: 'مكان هادي' });
  check('حجز طاولة برقم وحالة قيد المراجعة لا تأكيد كاذب',
    r.status === 200 && r.data.reservation.status === 'pending' && r.data.reservation.code.startsWith('T-')
    && r.data.message.includes('قيد المراجعة'), JSON.stringify(r.data).slice(0, 200));
  const reservation = r.data.reservation;
  r = await customer('POST', '/api/reservations', { customer_name: 'عميل', phone: '01000000002',
    branch_id: branchId, reserved_at: reserveAt, guests: 99 });
  check('رفض حجز فوق أقصى عدد أفراد', r.status === 400);
  r = await customer('POST', '/api/reservations', { customer_name: 'عميل', phone: '01000000002',
    branch_id: branchId, reserved_at: new Date(Date.now() - 3600e3).toISOString(), guests: 2 });
  check('رفض حجز في الماضي', r.status === 400);
  r = await guest('GET', `/api/reservations/track?code=${reservation.code}&phone=01000000002`);
  check('تتبع الحجز برقمه والهاتف', r.status === 200 && r.data.reservation.code === reservation.code);
  r = await kitchen('GET', '/api/admin/reservations');
  check('المطبخ ممنوع من إدارة الحجوزات', r.status === 403);
  r = await customer('GET', '/api/admin/reservations');
  check('العميل ممنوع من إدارة الحجوزات', r.status === 401 || r.status === 403);
  r = await admin('GET', '/api/admin/dashboard');
  check('عدّاد الحجوزات في محتاج انتباهك ونظرة أغنى',
    r.data.attention.pending_reservations >= 1 && Array.isArray(r.data.top_today) && Array.isArray(r.data.peak_hours)
    && Array.isArray(r.data.top_branches) && typeof r.data.today_avg === 'number');
  r = await admin('PATCH', '/api/admin/reservations/' + reservation.id, { status: 'confirmed', internal_notes: 'طاولة جنب الشباك' });
  check('تأكيد الحجز من الإدارة بملاحظة داخلية', r.status === 200 && r.data.reservation.status === 'confirmed');
  r = await customer('GET', '/api/account/notifications');
  check('إشعار العميل عند تأكيد الحجز', r.data.notifications.some(n => n.title_ar.includes(reservation.code)));
  r = await customer('GET', '/api/account/bookings');
  check('حجوزات العميل في حسابه', r.data.reservations.some(x => x.code === reservation.code));
  r = await admin('PUT', '/api/admin/settings', { settings: { reservations_enabled: 0 } });
  r = await guest('POST', '/api/reservations', { customer_name: 'زائر', phone: '01000000009',
    branch_id: branchId, reserved_at: reserveAt, guests: 2 });
  check('إيقاف الحجز من الإعدادات يمنع حجزًا جديدًا', r.status === 400);
  await admin('PUT', '/api/admin/settings', { settings: { reservations_enabled: 1, reservation_max_guests: 12 } });
  r = await admin('PUT', '/api/admin/settings', { settings: { reservation_max_guests: 0 } });
  check('رفض أقصى أفراد غير صالح', r.status === 400);

  const eventDate = new Date(Date.now() + 7 * 86400e3).toISOString();
  r = await customer('POST', '/api/catering', { customer_name: 'عميل', phone: '01000000002',
    event_date: eventDate, guests: 50, budget: 15000, details: 'عزومة عائلية في البيت، مشويات وسلطات وحلويات' });
  check('طلب مناسبة يصل بحالة جديد ورقم', r.status === 200 && r.data.catering.status === 'new'
    && r.data.catering.code.startsWith('C-'), JSON.stringify(r.data).slice(0, 200));
  const cateringReq = r.data.catering;
  r = await customer('POST', '/api/catering', { customer_name: 'عميل', phone: '01000000002',
    event_date: eventDate, guests: 50, details: '' });
  check('رفض مناسبة بلا تفاصيل', r.status === 400);
  r = await kitchen('GET', '/api/admin/catering');
  check('المطبخ ممنوع من إدارة المناسبات', r.status === 403);
  r = await admin('PATCH', '/api/admin/catering/' + cateringReq.id, { status: 'contacted', internal_notes: 'اتصلنا وهنبعت عرض سعر' });
  check('تغيير حالة المناسبة وملاحظة داخلية', r.status === 200 && r.data.catering.status === 'contacted');
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent(cateringReq.code));
  check('بحث الإدارة يشمل المناسبات والحجوزات', r.data.catering.some(c => c.code === cateringReq.code));
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent(reservation.code));
  check('بحث الإدارة يجد الحجز', r.data.reservations.some(x => x.code === reservation.code));
  r = await kitchen('GET', '/api/admin/search?q=' + encodeURIComponent(reservation.code));
  check('بحث المطبخ لا يكشف الحجوزات', r.status === 200 && (r.data.reservations || []).length === 0);
  r = await admin('GET', '/api/admin/live');
  check('عدّادات حية للحجوزات والمناسبات', typeof r.data.pending_reservations === 'number' && typeof r.data.new_catering === 'number');

  /* إحالة: كود، تسجيل صديق، أول طلب مسلّم، مرة واحدة فقط */
  r = await customer('GET', '/api/account/referral');
  check('كود إحالة للعميل وقيمة نقاط من الإعدادات', !!r.data.referral_code && r.data.referral_points === 50);
  const refCode = r.data.referral_code;
  const friend = client();
  await friend('GET', '/api/bootstrap');
  r = await friend('POST', '/api/auth/register', { name: 'صديق', email: 'friend@test.local',
    phone: '01000000012', password: 'friend-pass-1', referral_code: 'WXXXXX' });
  check('رفض كود إحالة غير صحيح', r.status === 400);
  r = await friend('POST', '/api/auth/register', { name: 'صديق', email: 'friend@test.local',
    phone: '01000000012', password: 'friend-pass-1', referral_code: refCode });
  check('تسجيل صديق بكود إحالة صحيح', r.status === 200 && !!r.data.user.referral_code && r.data.user.referral_code !== refCode);
  const menuNow = await guest('GET', '/api/products?limit=200');
  const simpleDish = menuNow.data.products.find(p => !p.track_stock);
  const friendOrderPayload = { customer_name: 'صديق', phone: '01000000012', branch_id: branchId,
    fulfillment: 'pickup', items: [{ product_id: simpleDish.id, qty: 1, option_ids: [] }],
    payment_method: 'cash_pickup', channel: 'web' };
  const custPointsBefore = (await customer('GET', '/api/auth/me')).data.user.points;
  r = await friend('POST', '/api/orders', friendOrderPayload);
  const friendOrder1 = r.data.order;
  check('أول طلب للصديق المدعو', r.status === 200 && !!friendOrder1);
  r = await admin('PATCH', '/api/admin/orders/' + friendOrder1.id, { status: 'delivered' });
  check('تسليم أول طلب للمدعو', r.status === 200);
  const friendPoints1 = (await friend('GET', '/api/auth/me')).data.user.points;
  const custPointsAfter = (await customer('GET', '/api/auth/me')).data.user.points;
  check('نقاط إحالة للطرفين مرة واحدة', friendPoints1 >= 50 && custPointsAfter === custPointsBefore + 50,
    `friend=${friendPoints1} cust ${custPointsBefore}->${custPointsAfter}`);
  r = await friend('GET', '/api/account/referral');
  check('سجل نقاط الإحالة ظاهر للمدعو', r.data.transactions.some(x => x.points === 50));
  r = await friend('POST', '/api/orders', friendOrderPayload);
  const friendOrder2 = r.data.order;
  await admin('PATCH', '/api/admin/orders/' + friendOrder2.id, { status: 'delivered' });
  const custPointsFinal = (await customer('GET', '/api/auth/me')).data.user.points;
  check('لا تكرار لمكافأة الإحالة في الطلب الثاني', custPointsFinal === custPointsAfter);
  r = await admin('PUT', '/api/admin/settings', { settings: { referral_points: -5 } });
  check('رفض نقاط إحالة سالبة', r.status === 400);

  /* منيو أذكى: وسوم وترتيب تقييم */
  r = await guest('GET', '/api/products?tag=spicy&limit=200');
  check('فلتر وسم حار من بيانات الصنف', r.data.products.length > 0 && r.data.products.every(p => p.tags.includes('spicy')));
  r = await guest('GET', '/api/products?tag=veggie&limit=200');
  check('فلتر وسم نباتي من بيانات الصنف', r.data.products.every(p => p.tags.includes('veggie')));
  r = await guest('GET', '/api/products?sort=rating&limit=200');
  const ratings = r.data.products.map(p => p.rating || 0);
  check('ترتيب الأعلى تقييمًا تنازلي', ratings.every((v, i) => i === 0 || ratings[i - 1] >= v) && ratings[0] >= 5);

  /* طلبات متأخرة وإجراءات جماعية */
  await admin('PUT', '/api/admin/settings', { settings: { late_new_minutes: 0.001 } });
  r = await guest('POST', '/api/orders', { ...friendOrderPayload, customer_name: 'زائر متأخر', phone: '01000000013' });
  const lateOrder = r.data.order;
  await sleep(150);
  r = await admin('GET', '/api/admin/orders?filter=late');
  check('فلتر الطلبات المتأخرة بعلامة تأخير', r.data.orders.some(o => o.id === lateOrder.id && o.is_late));
  r = await admin('GET', '/api/admin/dashboard');
  check('الطلبات المتأخرة في محتاج انتباهك', r.data.attention.late_orders >= 1);
  await admin('PUT', '/api/admin/settings', { settings: { late_new_minutes: 15, late_confirmed_minutes: 20, late_preparing_minutes: 40 } });
  r = await guest('POST', '/api/orders', { ...friendOrderPayload, customer_name: 'زائر جماعي', phone: '01000000014' });
  const bulkOrder2 = r.data.order;
  r = await customer('POST', '/api/admin/orders/bulk', { ids: [lateOrder.id], action: 'confirm' });
  check('الإجراء الجماعي ممنوع على العملاء', r.status === 401 || r.status === 403);
  r = await admin('POST', '/api/admin/orders/bulk', { ids: [lateOrder.id, bulkOrder2.id], action: 'confirm' });
  check('تأكيد جماعي للطلبات الجديدة', r.status === 200 && r.data.updated === 2);
  r = await admin('POST', '/api/admin/orders/bulk', { ids: [lateOrder.id], action: 'confirm' });
  check('التأكيد الجماعي يتخطى غير الجديد بأمان', r.data.updated === 0 && r.data.skipped.length === 1);

  /* منتجات جماعية وتكلفة ووسوم عميل وشرائح وتقارير */
  const uniqueDish = menuNow.data.products.find(p => p.name_ar === 'طبق اختبار فريد');
  r = await admin('POST', '/api/admin/products/bulk', { ids: [uniqueDish.id], is_available: 0 });
  check('إخفاء جماعي للمنتجات', r.status === 200 && r.data.updated === 1);
  r = await guest('GET', '/api/products?q=' + encodeURIComponent('فريد'));
  check('المنتج المخفي لا يظهر للعميل', !r.data.products.some(p => p.id === uniqueDish.id));
  await admin('POST', '/api/admin/products/bulk', { ids: [uniqueDish.id], is_available: 1 });
  r = await admin('PATCH', '/api/admin/products/' + burger.id + '/quick', { cost_price: 40 });
  check('تعديل سريع لتكلفة الصنف', r.status === 200 && r.data.product.cost_price === 40);
  r = await admin('GET', '/api/admin/customers?segment=repeat');
  check('شريحة العملاء المتكررين من بيانات حقيقية',
    r.data.customers.some(u => u.email === 'friend@test.local' && u.orders_count >= 2));
  r = await admin('GET', '/api/admin/customers');
  const custRow = r.data.customers.find(u => u.email === 'cust@test.local');
  r = await admin('PATCH', '/api/admin/customers/' + custRow.id, { tags: 'VIP، بيحب الحار', admin_notes: 'ملاحظة داخلية للاختبار' });
  check('وسوم وملاحظة داخلية على العميل', r.status === 200);
  r = await customer('GET', '/api/auth/me');
  check('العميل لا يرى الوسوم أو الملاحظات الداخلية', !('tags' in r.data.user) && !('admin_notes' in r.data.user));
  r = await admin('GET', '/api/admin/customers?q=' + encodeURIComponent('VIP'));
  check('بحث العملاء بالوسوم الداخلية للإدارة', r.data.customers.some(u => u.id === custRow.id && u.tags.includes('VIP')));
  r = await admin('GET', '/api/admin/reports');
  check('ربح تقريبي بالتكلفة مع عدد بلا تكلفة ومقارنة فترتين',
    typeof r.data.summary.approx_profit === 'number' && r.data.summary.costed_items >= 1
    && typeof r.data.summary.uncosted_items === 'number' && !!r.data.compare
    && typeof r.data.coupons.uses === 'number' && typeof r.data.points.earned === 'number'
    && r.data.referrals.completed >= 1 && Array.isArray(r.data.best_hours) && Array.isArray(r.data.best_days),
    JSON.stringify(r.data.summary));
  r = await admin('GET', '/api/admin/backup');
  check('النسخة الاحتياطية تشمل الحجوزات والمناسبات',
    Array.isArray(r.data.tables.reservations) && r.data.tables.reservations.length >= 1
    && Array.isArray(r.data.tables.catering_requests) && r.data.tables.catering_requests.length >= 1);
  const appJs8 = await (await fetch(base + '/app.js')).text();
  check('الواجهة فيها حجز ومناسبات وإحالة وشفته مؤخرًا وفلاتر وسوم',
    appJs8.includes('viewReserve') && appJs8.includes('viewCatering') && appJs8.includes('recentProducts')
    && appJs8.includes('data-menu-tag') && appJs8.includes('adminReservations') && appJs8.includes('adminCatering')
    && appJs8.includes('data-order-quick') && appJs8.includes('data-cu-segment'));

  /* جولة المحفظة وبطاقات الهدايا */
  r = await admin('POST', '/api/admin/products', {
    category_id: catId, name_ar: 'طبق عمليات', name_en: 'Ops Dish', price: 100, stock: 1000, is_available: true, options: [] });
  const opsDish = r.data.item || r.data.product || r.data;
  const opsItems = [{ product_id: opsDish.id, qty: 2, option_ids: [], removed: '', notes: '' }];
  const opsPayload = { ...orderPayload, items: opsItems };
  r = await admin('POST', '/api/admin/wallet/adjust', { user_id: custRow.id, amount: 500, reason: 'رصيد افتتاحي للاختبار' });
  check('شحن محفظة العميل من الإدارة بسبب', r.status === 200 && r.data.balance === 500, JSON.stringify(r.data));
  r = await admin('POST', '/api/admin/wallet/adjust', { user_id: custRow.id, amount: 50 });
  check('رفض تعديل المحفظة بلا سبب', r.status === 400);
  r = await kitchen('POST', '/api/admin/wallet/adjust', { user_id: custRow.id, amount: 50, reason: 'محاولة' });
  check('المطبخ ممنوع من تعديل المحافظ', r.status === 403);
  r = await admin('POST', '/api/admin/wallet/adjust', { user_id: custRow.id, amount: -600, reason: 'خصم أكبر من الرصيد' });
  check('لا رصيد محفظة سالب', r.status === 400);
  r = await admin('POST', '/api/admin/wallet/adjust', { user_id: custRow.id, amount: -100, reason: 'خصم اختبار' });
  check('خصم جزئي من المحفظة', r.status === 200 && r.data.balance === 400);
  r = await customer('GET', '/api/account/wallet');
  check('العميل يرى رصيده وسجل معاملاته', r.data.balance === 400 && r.data.transactions.length >= 2);
  r = await customer('GET', '/api/account/notifications');
  check('إشعار عميل عند حركة المحفظة', r.data.notifications.some(n => (n.link || '').includes('tab=wallet')));

  r = await admin('POST', '/api/admin/gift-cards', { amount: 200, code: 'TEST-GIFT-1', note: 'هدية اختبار' });
  check('إنشاء بطاقة هدية بكود وقيمة', r.status === 200 && r.data.gift_card.code === 'TEST-GIFT-1');
  const giftId = r.data.gift_card.id;
  r = await admin('POST', '/api/admin/gift-cards', { amount: 200, code: 'TEST-GIFT-1' });
  check('رفض كود بطاقة هدية مكرر', r.status === 400);
  r = await admin('POST', '/api/admin/gift-cards', { amount: 50, expires_at: '2020-01-01T00:00:00.000Z' });
  check('رفض بطاقة هدية منتهية من البداية', r.status === 400);
  r = await customer('POST', '/api/account/wallet/redeem', { code: 'test-gift-1' });
  check('شحن بطاقة الهدية في محفظة العميل مرة', r.status === 200 && r.data.balance === 600, JSON.stringify(r.data));
  r = await customer('POST', '/api/account/wallet/redeem', { code: 'TEST-GIFT-1' });
  check('رفض شحن بطاقة الهدية مرتين', r.status === 400);
  r = await admin('POST', '/api/admin/gift-cards', { amount: 75, code: 'TEST-GIFT-OFF' });
  const offGiftId = r.data.gift_card.id;
  r = await admin('PATCH', '/api/admin/gift-cards/' + offGiftId, { status: 'disabled' });
  check('إيقاف بطاقة هدية من الإدارة', r.status === 200);
  r = await customer('POST', '/api/account/wallet/redeem', { code: 'TEST-GIFT-OFF' });
  check('رفض شحن بطاقة موقوفة', r.status === 400);
  r = await kitchen('GET', '/api/admin/gift-cards');
  check('المطبخ ممنوع من بطاقات الهدايا', r.status === 403);
  r = await admin('GET', '/api/admin/gift-cards?status=redeemed');
  check('قائمة بطاقات الهدايا بحالتها', r.data.gift_cards.some(g => g.id === giftId && g.display_status === 'redeemed'));

  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: '', wallet_amount: 100 });
  check('Quote يستخدم جزءًا من المحفظة ويحسب المتبقي',
    r.data.wallet_used === 100 && Math.abs(r.data.due_amount - (r.data.total - 100)) < 0.01, JSON.stringify(r.data));
  r = await guest('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: '', wallet_amount: 100 });
  check('الزائر لا يستخدم محفظة', r.status === 400);
  r = await customer('POST', '/api/orders', { ...opsPayload, coupon_code: '', channel: 'web', wallet_amount: 10000 });
  const walletOrder = r.data.order;
  check('طلب مدفوع بالكامل من المحفظة بلا متبقي',
    r.status === 200 && walletOrder.wallet_used === walletOrder.total
    && walletOrder.due_amount === 0 && walletOrder.payment_status === 'paid', JSON.stringify(walletOrder));
  r = await customer('GET', '/api/account/wallet');
  check('خصم المحفظة عند الطلب مرة واحدة', Math.abs(r.data.balance - (600 - walletOrder.total)) < 0.01);
  r = await admin('PATCH', '/api/admin/orders/' + walletOrder.id, { status: 'cancelled', cancel_reason: 'إلغاء اختبار المحفظة' });
  check('إلغاء طلب المحفظة', r.status === 200);
  r = await customer('GET', '/api/account/wallet');
  check('إرجاع رصيد المحفظة عند الإلغاء', r.data.balance === 600
    && r.data.transactions.some(x => x.kind === 'order_cancel_refund'));

  /* ساعة سعيدة */
  r = await guest('GET', '/api/bootstrap');
  check('الساعة السعيدة معطلة افتراضيًا', !r.data.happy_hour?.active);
  r = await admin('PUT', '/api/admin/settings', { settings: { happy_from: '25:00' } });
  check('رفض وقت ساعة سعيدة غير صالح', r.status === 400);
  r = await admin('PUT', '/api/admin/settings', { settings: { happy_days: '9' } });
  check('رفض يوم ساعة سعيدة غير صالح', r.status === 400);
  await admin('PUT', '/api/admin/settings', { settings: {
    happy_enabled: 1, happy_days: '0,1,2,3,4,5,6', happy_from: '00:00', happy_to: '23:59',
    happy_type: 'percent', happy_value: 10, happy_min_order: 0, happy_max_discount: 0, happy_stack_coupon: 0 } });
  r = await guest('GET', '/api/bootstrap');
  check('الساعة السعيدة ظاهرة للعميل بعد التفعيل', r.data.happy_hour?.active === true && !!r.data.happy_hour.ends_at);
  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: '' });
  const happyQuote = r.data;
  check('خصم الساعة السعيدة 10% خادميًا',
    Math.abs(happyQuote.happy_discount - Math.round(happyQuote.subtotal * 0.1 * 100) / 100) < 0.01,
    JSON.stringify(happyQuote));
  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: 'SOON20' });
  check('بلا جمع: يطبق خصم الكوبون الأكبر فقط', r.data.discount > 0 && !r.data.happy_discount);
  await admin('PUT', '/api/admin/settings', { settings: { happy_stack_coupon: 1, happy_max_discount: 5 } });
  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: 'SOON20' });
  check('الجمع عند التفعيل مع سقف أقصى للخصم', r.data.discount > 0 && r.data.happy_discount === 5);
  await admin('PUT', '/api/admin/settings', { settings: { happy_stack_coupon: 0, happy_max_discount: 0, happy_min_order: 999999 } });
  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: '' });
  check('لا خصم ساعة سعيدة تحت الحد الأدنى', !r.data.happy_discount);
  await admin('PUT', '/api/admin/settings', { settings: { happy_min_order: 0 } });
  r = await customer('POST', '/api/orders', { ...opsPayload, coupon_code: '', channel: 'web' });
  const happyOrder = r.data.order;
  check('خصم الساعة السعيدة محفوظ على الطلب', happyOrder.happy_discount > 0);
  await admin('PUT', '/api/admin/settings', { settings: { happy_enabled: 0 } });
  r = await customer('POST', '/api/checkout/quote', { ...opsPayload, coupon_code: '' });
  check('إيقاف الساعة السعيدة يوقف الخصم', !r.data.happy_discount);

  /* سلال متروكة */
  await customer('PUT', '/api/cart', { items: opsItems });
  await admin('PUT', '/api/admin/settings', { settings: { abandoned_cart_hours: 0 } });
  r = await admin('GET', '/api/admin/abandoned-carts');
  const abandonedRow = r.data.carts.find(c => c.user_id === custRow.id);
  check('سلة متروكة بالأصناف والإجمالي وواتساب',
    !!abandonedRow && abandonedRow.items.length === 1 && abandonedRow.total > 0 && !!abandonedRow.whatsapp_url,
    JSON.stringify(r.data.carts));
  r = await kitchen('GET', '/api/admin/abandoned-carts');
  check('المطبخ ممنوع من السلال المتروكة', r.status === 403);
  r = await admin('GET', '/api/admin/live');
  check('عدّاد حي للسلال المتروكة', r.data.abandoned_carts >= 1);
  r = await admin('GET', '/api/admin/search?q=' + encodeURIComponent('TEST-GIFT'));
  check('بحث الإدارة يشمل بطاقات الهدايا', (r.data.gift_cards || []).some(g => g.code === 'TEST-GIFT-1'));
  r = await kitchen('GET', '/api/admin/search?q=' + encodeURIComponent('TEST-GIFT'));
  check('بحث المطبخ لا يكشف بطاقات الهدايا', !(r.data.gift_cards || []).length);
  r = await admin('POST', '/api/admin/abandoned-carts/' + custRow.id + '/contacted', {});
  check('وسم تم التواصل مع السلة المتروكة', r.status === 200);
  r = await admin('GET', '/api/admin/abandoned-carts');
  check('السلة لا تتكرر بعد التواصل', !r.data.carts.some(c => c.user_id === custRow.id));
  await customer('PUT', '/api/cart', { items: opsItems });
  r = await admin('GET', '/api/admin/abandoned-carts');
  check('تحديث العميل لسلته يعيدها للمتابعة', r.data.carts.some(c => c.user_id === custRow.id));
  await admin('POST', '/api/admin/abandoned-carts/' + custRow.id + '/contacted', {});
  await admin('PUT', '/api/admin/settings', { settings: { abandoned_cart_hours: 2 } });

  /* إسناد توصيل وتجاوز موثق */
  r = await admin('GET', '/api/admin/staff');
  const kitchenId = r.data.staff.find(u => u.email === 'kitchen@test.local').id;
  r = await guest('POST', '/api/orders', { ...opsPayload, customer_name: 'زائر تجاوز', phone: '01000000015', coupon_code: '', channel: 'web' });
  const overrideOrder = r.data.order;
  r = await admin('PATCH', '/api/admin/orders/' + overrideOrder.id, { assigned_to: kitchenId });
  check('رفض إسناد التوصيل لموظف بلا صلاحية توصيل', r.status === 400);
  r = await admin('PATCH', '/api/admin/orders/' + overrideOrder.id, { status: 'delivered', delivery_override: true });
  check('تجاوز رمز التسليم بلا سبب مرفوض', r.status === 400);
  r = await admin('PATCH', '/api/admin/orders/' + overrideOrder.id,
    { status: 'delivered', delivery_override: true, note: 'العميل استلم من الفرع مباشرة' });
  check('تجاوز رمز التسليم بسبب ينجح', r.status === 200 && r.data.order.status === 'delivered');
  r = await admin('GET', '/api/admin/audit');
  check('تجاوز رمز التسليم موثق في السجل', r.data.logs.some(l => l.action === 'order.delivery_override'));

  /* دفع جزئي واسترداد */
  r = await customer('POST', '/api/orders', { ...opsPayload, coupon_code: '', channel: 'web' });
  const partialOrder = r.data.order;
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/payments', { amount: 30, method: 'cash' });
  check('دفعة جزئية وحالة مدفوع جزئيًا',
    r.status === 200 && r.data.order.payment_status === 'partially_paid'
    && Math.abs(r.data.order.due_amount - (partialOrder.total - 30)) < 0.01, JSON.stringify(r.data));
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/payments', { amount: 999999, method: 'cash' });
  check('رفض دفعة أكبر من المتبقي', r.status === 400);
  r = await kitchen('POST', '/api/admin/orders/' + partialOrder.id + '/payments', { amount: 1, method: 'cash' });
  check('المطبخ ممنوع من تسجيل الدفعات', r.status === 403);
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/refund', { amount: 10 });
  check('رفض الاسترداد بلا سبب', r.status === 400);
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/refund', { amount: 999, reason: 'أكبر من المدفوع' });
  check('رفض استرداد أكبر من المدفوع', r.status === 400);
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/refund', { amount: 10, reason: 'صنف ناقص' });
  check('استرداد جزئي خارجي وحالته',
    r.status === 200 && r.data.order.payment_status === 'partially_refunded' && r.data.order.refunded_amount === 10);
  r = await customer('GET', '/api/account/wallet');
  const balanceBeforeWalletRefund = r.data.balance;
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/refund',
    { amount: 5, reason: 'تعويض في المحفظة', to_wallet: true });
  check('استرداد إلى محفظة العميل', r.status === 200 && r.data.order.refunded_amount === 15);
  r = await customer('GET', '/api/account/wallet');
  check('رصيد المحفظة زاد بقيمة الاسترداد', r.data.balance === balanceBeforeWalletRefund + 5
    && r.data.transactions.some(x => x.kind === 'refund'));
  r = await admin('GET', '/api/admin/live');
  check('عدّاد حي للمدفوع جزئيًا', r.data.partially_paid >= 1);
  r = await admin('PATCH', '/api/admin/orders/' + partialOrder.id, { payment_status: 'refunded' });
  check('الاسترداد اليدوي من حالة الدفع مرفوض ويُوجَّه لزر الاسترداد', r.status === 400);
  r = await admin('GET', '/api/admin/orders?filter=payment_pending');
  check('فلتر الدفع المعلق يشمل المدفوع جزئيًا', r.data.orders.some(o => o.id === partialOrder.id));
  const dueNow = partialOrder.total - 30 + 15;
  r = await admin('POST', '/api/admin/orders/' + partialOrder.id + '/payments', { amount: dueNow, method: 'cash' });
  check('إكمال المتبقي يصفّر المستحق', r.status === 200 && r.data.order.due_amount === 0
    && r.data.order.payment_status === 'paid');

  /* ورديات موظفين */
  r = await kitchen('POST', '/api/account/shift/clock-in', {});
  check('بدء وردية الموظف نفسه', r.status === 200 && !!r.data.open_shift.id);
  r = await kitchen('POST', '/api/account/shift/clock-in', {});
  check('منع ورديتين مفتوحتين', r.status === 400);
  r = await customer('POST', '/api/account/shift/clock-in', {});
  check('العميل لا يسجل وردية', r.status === 403);
  r = await admin('GET', '/api/admin/shifts');
  check('الإدارة ترى الحاضرين الآن', r.data.present.some(x => x.user_name === 'طباخ'));
  r = await admin('GET', '/api/admin/live');
  check('عدّاد حي للحاضرين', r.data.present_staff >= 1);
  r = await kitchen('POST', '/api/account/shift/clock-out', {});
  check('إنهاء الوردية', r.status === 200);
  r = await kitchen('POST', '/api/account/shift/clock-out', {});
  check('منع إنهاء بلا وردية مفتوحة', r.status === 400);
  r = await delivery('POST', '/api/account/shift/clock-in', {});
  const deliveryShiftId = r.data.open_shift.id;
  r = await admin('POST', '/api/admin/shifts/' + deliveryShiftId + '/close', { note: 'نسي الإغلاق' });
  check('إغلاق وردية قسري من الإدارة', r.status === 200);
  r = await admin('GET', '/api/admin/shifts/export');
  check('تصدير الورديات CSV', r.status === 200 && String(r.data).includes('طباخ'));
  r = await admin('GET', '/api/admin/staff');
  check('قائمة الموظفين بلا وردية مفتوحة بعد الإغلاق',
    r.data.staff.every(u => !u.open_shift));

  /* تقارير ونسخة احتياطية وواجهة الجولة */
  r = await admin('GET', '/api/admin/reports');
  check('تقارير المحفظة والهدايا والساعة السعيدة والاسترداد والورديات',
    r.data.summary.happy_discounts > 0 && r.data.summary.refunds >= 15
    && typeof r.data.summary.net_revenue === 'number'
    && r.data.wallet.liability >= 600 && typeof r.data.gift_cards.active_value === 'number'
    && typeof r.data.shifts.total_hours === 'number', JSON.stringify(r.data.summary));
  r = await admin('GET', '/api/admin/wallet');
  check('تقرير التزامات المحافظ للإدارة', r.data.liability >= 600 && r.data.customers_with_balance >= 1);
  r = await admin('GET', '/api/admin/backup');
  check('النسخة الاحتياطية تشمل جداول الجولة الجديدة',
    Array.isArray(r.data.tables.wallet_transactions) && Array.isArray(r.data.tables.gift_cards)
    && Array.isArray(r.data.tables.staff_shifts));
  const appJs9 = await (await fetch(base + '/app.js')).text();
  check('الواجهة فيها محفظة وهدايا وساعة سعيدة وسلال وتوصيل وورديات',
    appJs9.includes('adminWallet') && appJs9.includes('adminGiftCards') && appJs9.includes('adminAbandoned')
    && appJs9.includes('adminShifts') && appJs9.includes('adminDelivery') && appJs9.includes('happyBannerHtml')
    && appJs9.includes('deliveryCodeHtml') && appJs9.includes('gift-redeem-form')
    && appJs9.includes('od-refund-add') && appJs9.includes('shift-widget'));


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
