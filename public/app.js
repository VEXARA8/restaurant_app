'use strict';
/* ===== منصة المطعم — واجهة العميل ولوحة الإدارة ===== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = {
  boot: null, settings: {}, user: null, lang: localStorage.getItem('lang') || 'ar',
  theme: localStorage.getItem('theme') || 'light',
  cart: JSON.parse(localStorage.getItem('cart') || '[]'),
  favorites: new Set(), categories: [], branches: [], paymentMethods: [],
  status: null, happyHour: null, installPrompt: null, adminLive: { timer: null, latestId: null, newCount: 0, started: false },
  adminReload: null,
};
const I18N = {
  ar: { home: 'الرئيسية', menu: 'المنيو', offers: 'العروض', track: 'تتبع الطلب', account: 'حسابي', admin: 'لوحة الإدارة',
    login: 'تسجيل الدخول', register: 'إنشاء حساب', logout: 'تسجيل الخروج', cart: 'السلة', order_now: 'اطلب الآن',
    browse_menu: 'تصفح المنيو', add_cart: 'أضف للسلة', buy_now: 'اطلبها الآن', checkout: 'إتمام الطلب', total: 'الإجمالي',
    subtotal: 'المجموع الفرعي', delivery_fee: 'رسوم التوصيل', discount: 'الخصم', tax: 'الضريبة', free: 'مجاني',
    search: 'ابحث عن وجبة…', all: 'الكل', categories: 'أقسام الطعام', bestsellers: 'الأكثر طلبًا', featured: 'وجبات مميزة',
    new_items: 'وصل حديثًا', offers_title: 'عروض وخصومات', reviews: 'آراء عملائنا', about: 'عن المطعم', features: 'لماذا نحن؟',
    contact: 'تواصل معنا', hours: 'مواعيد العمل', branches: 'فروعنا', empty_cart: 'سلتك فارغة', empty_cart_sub: 'تصفح المنيو وأضف وجباتك المفضلة',
    continue: 'متابعة التسوق', clear_cart: 'إفراغ السلة', notes: 'ملاحظات', qty: 'الكمية', size: 'الحجم', extras: 'إضافات',
    remove_ing: 'إزالة مكونات', prep: 'دقيقة تحضير', unavailable: 'غير متاح حاليًا', sold_out: 'نفدت الكمية',
    view_all: 'عرض الكل', sort: 'الترتيب', price_low: 'السعر: من الأقل', price_high: 'السعر: من الأعلى',
    popular: 'الأكثر شهرة', rating: 'الأعلى تقييمًا', newest: 'الأحدث', default_sort: 'الافتراضي', branch: 'الفرع',
    delivery: 'توصيل', pickup: 'استلام من الفرع', name: 'الاسم', phone: 'رقم الهاتف', email: 'البريد الإلكتروني',
    password: 'كلمة المرور', address: 'العنوان', place_order: 'تأكيد الطلب', coupon: 'كود الخصم', apply: 'تطبيق',
    payment: 'طريقة الدفع', order_code: 'رقم الطلب', track_btn: 'تتبع', my_orders: 'طلباتي', favorites: 'المفضلة',
    addresses: 'عناويني', profile: 'بياناتي', notifications: 'الإشعارات', points: 'نقاطي', save: 'حفظ', cancel: 'إلغاء',
    delete: 'حذف', edit: 'تعديل', add: 'إضافة', search_admin: 'بحث…', loading: 'جارٍ التحميل…', no_results: 'لا توجد نتائج',
    guest_note: 'يمكنك الطلب كزائر دون إنشاء حساب', or: 'أو', forgot: 'نسيت كلمة المرور؟', have_account: 'لديك حساب؟',
    no_account: 'ليس لديك حساب؟', reorder: 'اطلب مجددًا', invoice: 'الفاتورة', print: 'طباعة', review: 'قيّم',
    scheduled: 'موعد الطلب (اختياري)', zone: 'منطقة التوصيل', map_pick: 'حدّد موقعك على الخريطة', use_location: 'استخدم موقعي الحالي',
    whatsapp_order: 'إرسال الطلب عبر واتساب', website_order: 'تأكيد الطلب من الموقع', proof: 'إثبات الدفع',
    upload_proof: 'ارفع صورة إثبات الدفع', use_points: 'استبدال نقاطي', points_discount: 'خصم النقاط',
    payment_fee: 'رسوم الدفع', grand_total: 'الإجمالي النهائي', order_details: 'تفاصيل الطلب', status: 'الحالة',
    dashboard: 'لوحة المعلومات', orders: 'الطلبات', kitchen: 'شاشة المطبخ', products: 'المنتجات', coupons: 'العروض والكوبونات',
    customers: 'العملاء', staff: 'الموظفون', roles: 'الرتب والصلاحيات', payments: 'المدفوعات', reports: 'التقارير',
    settings: 'الإعدادات', audit: 'سجل العمليات', reviews_admin: 'التقييمات', backup: 'النسخ الاحتياطي',
    sales: 'المبيعات', today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يوم', avg_order: 'متوسط الطلب',
    new_orders: 'طلبات جديدة', completed: 'مكتملة', cancelled: 'ملغاة', top_products: 'الأكثر مبيعًا',
    recent_orders: 'أحدث الطلبات', low_stock: 'تنبيه مخزون منخفض', export: 'تصدير', from: 'من', to: 'إلى',
    confirm: 'تأكيد', yes_delete: 'نعم، احذف', are_you_sure: 'هل أنت متأكد؟', saved: 'تم الحفظ بنجاح',
    added: 'أُضيف إلى السلة', removed: 'تم الحذف', welcome_back: 'مرحبًا بعودتك', setup_title: 'إعداد المنصة لأول مرة',
    eta: 'وقت التوصيل المتوقع', minutes: 'دقيقة', min_order: 'الحد الأدنى للطلب', related: 'قد يعجبك أيضًا',
    ingredients: 'المكونات', special_notes: 'ملاحظات خاصة بهذه الوجبة', final_price: 'السعر النهائي',
    change_password: 'تغيير كلمة المرور', current_password: 'كلمة المرور الحالية', new_password: 'كلمة المرور الجديدة',
    delete_account: 'حذف الحساب', verify_email: 'تأكيد البريد', resend_verify: 'إعادة إرسال رابط التأكيد',
    phone_login: 'الدخول برقم الهاتف', send_code: 'إرسال الرمز', code: 'رمز التحقق', verify: 'تحقق ودخول',
    reset_password: 'تعيين كلمة مرور جديدة', send_reset: 'إرسال رابط الاستعادة', back_home: 'العودة للرئيسية',
    order_success: 'تم استلام طلبك بنجاح', track_order: 'تتبع طلبك', all_rights: 'جميع الحقوق محفوظة',
    privacy: 'سياسة الخصوصية', terms: 'الشروط والأحكام', refund: 'سياسة الإلغاء والاسترجاع', follow: 'تابعنا',
    quick_links: 'روابط سريعة', choose_branch: 'اختر الفرع', choose_zone: 'اختر المنطقة', saved_address: 'عنوان محفوظ',
    new_address: 'عنوان جديد', label: 'اسم العنوان', city: 'المدينة', area: 'الحي / المنطقة', street: 'الشارع',
    building: 'المبنى', floor: 'الدور', apartment: 'الشقة', landmark: 'علامة مميزة', set_default: 'اجعله الافتراضي',
    add_address: 'إضافة عنوان', no_orders: 'لا توجد طلبات بعد', no_favorites: 'لا توجد منتجات مفضلة بعد',
    no_notifications: 'لا توجد إشعارات', mark_read: 'تعليم الكل كمقروء', rating_word: 'تقييم', write_review: 'اكتب رأيك',
    send_review: 'إرسال التقييم', choose_rating: 'اختر عدد النجوم', offer_code: 'استخدم الكود', until: 'حتى',
    on_sale_only: 'العروض فقط', bestseller_only: 'الأكثر مبيعًا فقط', filters: 'فلترة', results: 'نتيجة',
    reservations: 'حجز طاولة', catering: 'مناسبات وعزومات', referral: 'ادعُ صديقك', bookings: 'حجوزاتي',
    wallet: 'محفظتي', giftcards: 'بطاقات الهدايا', abandoned: 'سلال متروكة', shifts: 'الحضور والورديات',
    delivery_staff: 'طلباتي للتوصيل', happy_hour: 'ساعة سعيدة',
  },
  en: { home: 'Home', menu: 'Menu', offers: 'Offers', track: 'Track order', account: 'My account', admin: 'Admin panel',
    login: 'Sign in', register: 'Create account', logout: 'Sign out', cart: 'Cart', order_now: 'Order now',
    browse_menu: 'Browse menu', add_cart: 'Add to cart', buy_now: 'Order it now', checkout: 'Checkout', total: 'Total',
    subtotal: 'Subtotal', delivery_fee: 'Delivery fee', discount: 'Discount', tax: 'Tax', free: 'Free',
    search: 'Search for a dish…', all: 'All', categories: 'Food categories', bestsellers: 'Most ordered', featured: 'Featured dishes',
    new_items: 'New arrivals', offers_title: 'Offers & discounts', reviews: 'Customer reviews', about: 'About us', features: 'Why us?',
    contact: 'Contact us', hours: 'Opening hours', branches: 'Our branches', empty_cart: 'Your cart is empty', empty_cart_sub: 'Browse the menu and add your favorites',
    continue: 'Continue shopping', clear_cart: 'Clear cart', notes: 'Notes', qty: 'Quantity', size: 'Size', extras: 'Extras',
    remove_ing: 'Remove ingredients', prep: 'min preparation', unavailable: 'Currently unavailable', sold_out: 'Sold out',
    view_all: 'View all', sort: 'Sort', price_low: 'Price: low to high', price_high: 'Price: high to low',
    popular: 'Most popular', rating: 'Highest rated', newest: 'Newest', default_sort: 'Default', branch: 'Branch',
    delivery: 'Delivery', pickup: 'Pickup from branch', name: 'Name', phone: 'Phone number', email: 'Email',
    password: 'Password', address: 'Address', place_order: 'Confirm order', coupon: 'Coupon code', apply: 'Apply',
    payment: 'Payment method', order_code: 'Order number', track_btn: 'Track', my_orders: 'My orders', favorites: 'Favorites',
    addresses: 'My addresses', profile: 'My details', notifications: 'Notifications', points: 'My points', save: 'Save', cancel: 'Cancel',
    delete: 'Delete', edit: 'Edit', add: 'Add', search_admin: 'Search…', loading: 'Loading…', no_results: 'No results',
    guest_note: 'You can order as a guest without an account', or: 'or', forgot: 'Forgot password?', have_account: 'Have an account?',
    no_account: 'No account yet?', reorder: 'Reorder', invoice: 'Invoice', print: 'Print', review: 'Review',
    scheduled: 'Order time (optional)', zone: 'Delivery zone', map_pick: 'Pin your location on the map', use_location: 'Use my current location',
    whatsapp_order: 'Send order via WhatsApp', website_order: 'Confirm order on website', proof: 'Payment proof',
    upload_proof: 'Upload payment proof image', use_points: 'Redeem my points', points_discount: 'Points discount',
    payment_fee: 'Payment fee', grand_total: 'Grand total', order_details: 'Order details', status: 'Status',
    dashboard: 'Dashboard', orders: 'Orders', kitchen: 'Kitchen screen', products: 'Products', coupons: 'Offers & coupons',
    customers: 'Customers', staff: 'Staff', roles: 'Roles & permissions', payments: 'Payments', reports: 'Reports',
    settings: 'Settings', audit: 'Audit log', reviews_admin: 'Reviews', backup: 'Backup',
    sales: 'Sales', today: 'Today', week: 'Last 7 days', month: 'Last 30 days', avg_order: 'Average order',
    new_orders: 'New orders', completed: 'Completed', cancelled: 'Cancelled', top_products: 'Top sellers',
    recent_orders: 'Recent orders', low_stock: 'Low stock alert', export: 'Export', from: 'From', to: 'To',
    confirm: 'Confirm', yes_delete: 'Yes, delete', are_you_sure: 'Are you sure?', saved: 'Saved successfully',
    added: 'Added to cart', removed: 'Deleted', welcome_back: 'Welcome back', setup_title: 'First-time platform setup',
    eta: 'Estimated delivery', minutes: 'min', min_order: 'Minimum order', related: 'You may also like',
    ingredients: 'Ingredients', special_notes: 'Special notes for this dish', final_price: 'Final price',
    change_password: 'Change password', current_password: 'Current password', new_password: 'New password',
    delete_account: 'Delete account', verify_email: 'Verify email', resend_verify: 'Resend verification link',
    phone_login: 'Sign in with phone', send_code: 'Send code', code: 'Verification code', verify: 'Verify & sign in',
    reset_password: 'Set a new password', send_reset: 'Send reset link', back_home: 'Back to home',
    order_success: 'Your order was received', track_order: 'Track your order', all_rights: 'All rights reserved',
    privacy: 'Privacy policy', terms: 'Terms & conditions', refund: 'Cancellation & refund policy', follow: 'Follow us',
    quick_links: 'Quick links', choose_branch: 'Choose branch', choose_zone: 'Choose zone', saved_address: 'Saved address',
    new_address: 'New address', label: 'Address label', city: 'City', area: 'Area', street: 'Street',
    building: 'Building', floor: 'Floor', apartment: 'Apartment', landmark: 'Landmark', set_default: 'Set as default',
    add_address: 'Add address', no_orders: 'No orders yet', no_favorites: 'No favorites yet',
    no_notifications: 'No notifications', mark_read: 'Mark all read', rating_word: 'rating', write_review: 'Write your review',
    send_review: 'Send review', choose_rating: 'Choose stars', offer_code: 'Use code', until: 'until',
    on_sale_only: 'On sale only', bestseller_only: 'Bestsellers only', filters: 'Filter', results: 'results',
    reservations: 'Book a table', catering: 'Catering & events', referral: 'Invite a friend', bookings: 'My bookings',
    wallet: 'My wallet', giftcards: 'Gift cards', abandoned: 'Abandoned carts', shifts: 'Attendance & shifts',
    delivery_staff: 'My deliveries', happy_hour: 'Happy hour',
  },
};
const t = k => (I18N[state.lang] && I18N[state.lang][k]) || I18N.ar[k] || k;
const L = (obj, base) => obj[base + '_' + state.lang] || obj[base + '_ar'] || obj[base + '_en'] || '';
const S = k => state.settings[k + '_' + state.lang] ?? state.settings[k + '_ar'] ?? state.settings[k] ?? '';
const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString(state.lang === 'ar' ? 'ar-EG' : 'en-US') + ' ' + (S('currency') || '');
const fmtDate = iso => iso ? new Date(iso).toLocaleString(state.lang === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const stars = r => r ? '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r)) : '';
const IMG_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2a03d"/><stop offset="1" stop-color="#e4572e"/></linearGradient></defs><rect fill="url(#g)" width="800" height="600"/><text x="50%" y="54%" font-size="150" text-anchor="middle">🍽️</text></svg>');
const imgTag = (src, alt, cls = '') => {
  const url = src || IMG_FALLBACK;
  const srcset = /images\.unsplash\.com/.test(url)
    ? ` srcset="${esc(url.replace(/([?&])w=\d+/, '$1w=400'))} 400w, ${esc(url.replace(/([?&])w=\d+/, '$1w=800'))} 800w" sizes="(max-width:640px) 50vw, 400px"` : '';
  return `<img class="${cls}" src="${esc(url)}"${srcset} alt="${esc(alt || '')}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">`;
};


/* ===== Shared helpers: countdowns, charts, elapsed time ===== */
const ar = () => state.lang === 'ar';
function fmtRemaining(ms) {
  if (ms <= 0) return ar() ? 'انتهى العرض' : 'Offer ended';
  const sec = Math.floor(ms / 1000), d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600),
    m = Math.floor(sec % 3600 / 60), ss = sec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (d > 0) return ar() ? `باقي ${d} يوم و${h} ساعة` : `${d}d ${h}h left`;
  return (ar() ? 'ينتهي خلال ' : 'Ends in ') + `${pad(h)}:${pad(m)}:${pad(ss)}`;
}
let countdownTimer = null;
function startCountdowns(root = document) {
  const els = $$('[data-countdown]', root);
  if (!els.length) return;
  const tick = () => {
    let alive = false;
    els.forEach(el => {
      if (!document.contains(el)) return;
      alive = true;
      el.textContent = '⏳ ' + fmtRemaining(new Date(el.dataset.countdown).getTime() - Date.now());
    });
    if (!alive && countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  };
  tick();
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(tick, 1000);
}
const elapsedLabel = iso => {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return ar() ? 'الآن' : 'just now';
  if (mins < 60) return ar() ? `منذ ${mins} دقيقة` : `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return ar() ? `منذ ${h} ساعة و${mins % 60} دقيقة` : `${h}h ${mins % 60}m ago`;
};
/* Real SVG charts from live data (no chart library needed) */
function lineChartSvg(points, valueKey = 'sales') {
  if (!points.length) return `<p class="muted">${t('no_results')}</p>`;
  const W = 720, H = 220, padL = 8, padR = 8, padT = 18, padB = 30;
  const max = Math.max(1, ...points.map(x => x[valueKey] || 0));
  const x = i => padL + i * (W - padL - padR) / Math.max(1, points.length - 1);
  const y = v => H - padB - (v / max) * (H - padT - padB);
  const line = points.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt[valueKey] || 0).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`;
  const grid = [0, .25, .5, .75, 1].map(f => {
    const gy = y(max * f);
    return `<line x1="${padL}" x2="${W - padR}" y1="${gy}" y2="${gy}" class="chart-grid"/>
      <text x="${W - padR}" y="${gy - 4}" class="chart-axis" text-anchor="end">${money(Math.round(max * f))}</text>`;
  }).join('');
  const dots = points.map((pt, i) => `<circle cx="${x(i)}" cy="${y(pt[valueKey] || 0)}" r="4" class="chart-dot">
    <title>${esc(pt.date)}: ${money(pt[valueKey] || 0)}${pt.orders != null ? ' · ' + pt.orders + ' ' + t('orders') : ''}</title></circle>`).join('');
  const labels = points.map((pt, i) => (i % Math.ceil(points.length / 7) === 0 || i === points.length - 1)
    ? `<text x="${x(i)}" y="${H - 8}" class="chart-axis" text-anchor="middle">${esc(String(pt.date).slice(5))}</text>` : '').join('');
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('sales')}">
    <defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--primary)" stop-opacity=".38"/>
      <stop offset="1" stop-color="var(--primary)" stop-opacity=".03"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#chartFill)"/><path d="${line}" class="chart-line"/>${dots}${labels}</svg>`;
}
function hBarSvg(rows) {
  if (!rows.length) return `<p class="muted">${t('no_results')}</p>`;
  const max = Math.max(1, ...rows.map(r => r.value));
  return `<div class="hbars">${rows.map(r => `<div class="hbar-row">
    <span class="hbar-label" title="${esc(r.label)}">${esc(r.label)}</span>
    <span class="hbar-track"><span class="hbar-fill" style="width:${Math.max(2, r.value / max * 100)}%"></span></span>
    <b class="hbar-value">${esc(r.display)}</b></div>`).join('')}</div>`;
}
function donutSvg(parts) {
  const total = parts.reduce((a, x) => a + x.value, 0);
  if (!total) return `<p class="muted">${t('no_results')}</p>`;
  const colors = ['var(--primary)', 'var(--info)', 'var(--success)', 'var(--violet)', 'var(--warning)', '#0ea5a4'];
  const R = 70, C = 2 * Math.PI * R;
  let offset = 0;
  const segs = parts.map((x, i) => {
    const frac = x.value / total;
    const seg = `<circle cx="90" cy="90" r="${R}" class="donut-seg" stroke="${colors[i % colors.length]}"
      stroke-dasharray="${(frac * C).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-offset * C).toFixed(1)}">
      <title>${esc(x.label)}: ${esc(x.display)} (${Math.round(frac * 100)}%)</title></circle>`;
    offset += frac;
    return seg;
  }).join('');
  const legend = parts.map((x, i) => `<div class="donut-legend-row">
    <span class="donut-dot" style="background:${colors[i % colors.length]}"></span>
    <span>${esc(x.label)}</span><b>${esc(x.display)}</b><span class="muted">${Math.round(x.value / total * 100)}%</span></div>`).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 180 180" class="donut" role="img">
    <circle cx="90" cy="90" r="${R}" class="donut-bg"/>${segs}
    <text x="90" y="86" text-anchor="middle" class="donut-total">${esc(money(total))}</text>
    <text x="90" y="108" text-anchor="middle" class="chart-axis">${t('total')}</text></svg>
    <div class="donut-legend">${legend}</div></div>`;
}

function csrf() { const m = document.cookie.match(/(?:^|;\s*)csrf=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; }
const genericError = () => state.lang === 'ar' ? 'حدث خطأ غير متوقع، حاول مرة أخرى' : 'Something went wrong, please try again';
/* Never show raw technical/foreign-language errors to the user */
function friendlyError(e) {
  const msg = String((e && e.message) || '').trim();
  const hasArabic = /[\u0600-\u06FF]/.test(msg);
  if (msg && ((state.lang === 'ar' && hasArabic) || (state.lang === 'en' && !hasArabic))) return msg;
  return genericError();
}
async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf(), ...(opts.headers || {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error(state.lang === 'ar' ? 'تعذر الاتصال بالخادم، تحقق من الإنترنت وحاول مرة أخرى' : 'Could not reach the server, check your connection and try again');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || genericError());
  return data;
}
function toast(msg, type = '', action = null) {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  const span = document.createElement('span'); span.textContent = msg; el.appendChild(span);
  if (action) {
    const btn = document.createElement('button');
    btn.className = 'toast-action'; btn.textContent = action.label;
    btn.onclick = () => { el.remove(); action.onClick(); };
    el.appendChild(btn);
  }
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), action ? 9000 : 3800);
}
async function copyText(text, label) {
  try { await navigator.clipboard.writeText(String(text)); toast('📋 ' + (label || text), 'success'); }
  catch { toast(String(text)); }
}
/* حالة المطعم الحية + مشاركة + نقاط + آخر طلب للزائر */
function statusHtml() {
  const st = state.status;
  if (!st) return '';
  const eta = st.eta_minutes ? ` · ${t('eta')} ${st.eta_minutes} ${t('minutes')}` : '';
  return st.open_now
    ? `<span class="status-live open"><span class="dot"></span>${ar() ? 'مفتوح الآن' : 'Open now'}${eta}</span>`
    : `<span class="status-live closed"><span class="dot"></span>${ar() ? 'مغلق الآن · يفتح ' + st.open_time : 'Closed · opens ' + st.open_time}</span>`;
}
function happyBannerHtml() {
  const h = state.happyHour;
  if (!h || !h.active) return '';
  const off = h.type === 'percent' ? h.value + '%' : money(h.value);
  return `<section class="happy-banner reveal"><span class="hb-ic">🕐</span>
    <span class="hb-text"><b>${t('happy_hour')}: ${ar() ? 'خصم' : ''} ${off}</b>
    <small>${ar() ? 'حتى ' + h.to : 'until ' + h.to}${h.min_order ? ' · ' + (ar() ? 'لطلبات من ' : 'orders from ') + money(h.min_order) : ''}
    ${h.stack_coupon ? '' : ' · ' + (ar() ? 'لا يجمع مع كوبون، يطبق الأكبر' : 'best of coupon or happy hour applies')}</small></span>
    ${h.ends_at ? `<span class="hb-count" data-countdown="${esc(h.ends_at)}"></span>` : ''}
    <a class="btn sm" href="#/menu">${t('order_now')}</a></section>`;
}
const PAY_STATUS_LABEL = {
  ar: { unpaid: 'غير مدفوع', proof_submitted: 'إثبات بانتظار المراجعة', paid: 'مدفوع بالكامل',
    partially_paid: 'مدفوع جزئيًا', partially_refunded: 'مسترد جزئيًا', refunded: 'مسترد بالكامل', failed: 'فشل الدفع' },
  en: { unpaid: 'Unpaid', proof_submitted: 'Proof under review', paid: 'Paid in full',
    partially_paid: 'Partially paid', partially_refunded: 'Partially refunded', refunded: 'Fully refunded', failed: 'Payment failed' },
};
const payStatusLabel = st => PAY_STATUS_LABEL[state.lang][st] || st || '';
function deliveryCodeHtml(o) {
  if (!o.delivery_code || o.fulfillment !== 'delivery' || ['delivered', 'cancelled'].includes(o.status)) return '';
  return `<div class="delivery-code-box"><span>🔑 ${ar() ? 'رمز التسليم' : 'Delivery code'}</span>
    <b>${esc(o.delivery_code)}</b>
    <small>${ar() ? 'اديه لموظف التوصيل عند استلام طلبك بس' : 'Give it to the delivery driver when you receive your order'}</small></div>`;
}
async function shareProduct(prod) {
  const url = location.origin + location.pathname + '#/product/' + prod.id;
  const title = L(prod, 'name') + ' — ' + S('restaurant_name');
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { return; } }
  await copyText(url, url);
  toast(ar() ? 'اتنسخ رابط الصنف' : 'Dish link copied', 'success');
}
function pointsHtml() {
  if (!state.user || isStaffUser()) return '';
  const pts = state.user.points || 0;
  const value = pts * Number(state.settings.point_value_egp || 1);
  const earn = Number(state.settings.points_per_egp || 0);
  return `<div class="points-line"><span>⭐ ${pts} ${t('points')}</span>
    <span class="muted">${ar() ? 'قيمتها' : 'worth'} ${money(value)}${earn ? ' · ' + (ar() ? 'تكسب ' + earn + ' نقطة عن كل جنيه' : 'earn ' + earn + ' pts per EGP') : ''}</span></div>`;
}
const lastOrder = () => { try { return JSON.parse(localStorage.getItem('lastOrder') || 'null'); } catch { return null; } };
function bindSearchSuggest(input, onCategory) {
  if (!input || input.dataset.suggestBound) return;
  input.dataset.suggestBound = '1';
  const wrap = document.createElement('div');
  wrap.className = 'suggest-wrap';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const box = document.createElement('div');
  box.className = 'suggest-box'; box.hidden = true; box.setAttribute('role', 'listbox');
  wrap.appendChild(box);
  let timer;
  const hide = () => { box.hidden = true; };
  input.addEventListener('blur', () => setTimeout(hide, 180));
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { hide(); return; }
    timer = setTimeout(async () => {
      try {
        const d = await api('/api/search/suggest?q=' + encodeURIComponent(q));
        if (!d.products.length && !d.categories.length) { hide(); return; }
        box.innerHTML =
          d.categories.map(c => `<button type="button" class="suggest-item" data-suggest-cat="${c.id}">${esc(c.icon || '')} ${esc(L(c, 'name'))}<small>${t('categories')}</small></button>`).join('') +
          d.products.map(pr => `<button type="button" class="suggest-item" data-suggest-product="${pr.id}">${imgTag(pr.image, '')}<span>${esc(L(pr, 'name'))}</span><small>${money(pr.price)}</small></button>`).join('');
        box.hidden = false;
        $$('[data-suggest-product]', box).forEach(b => b.onclick = () => { hide(); location.hash = '#/product/' + b.dataset.suggestProduct; });
        $$('[data-suggest-cat]', box).forEach(b => b.onclick = () => { hide(); if (onCategory) onCategory(b.dataset.suggestCat); else location.hash = '#/menu?category=' + b.dataset.suggestCat; });
      } catch { hide(); }
    }, 220);
  });
}
/* اقتراحات إكمال السلة + أفضل كوبون (من الخادم) */
async function loadCartExtras(root, rerender) {
  const box = $('#cart-extras', root);
  if (!box || !state.cart.length) return;
  try {
    const d = await api('/api/cart/suggestions', { method: 'POST', body: { items: state.cart, phone: state.user?.phone || '' } });
    if (!document.contains(box)) return;
    const applied = localStorage.getItem('appliedCoupon') || '';
    const showSuggest = d.suggestions.length && !sessionStorage.getItem('cartSuggestDismissed');
    box.innerHTML =
      (showSuggest ? `<div class="cart-extras-card">
        <div class="spread"><b class="small">${ar() ? 'تكمل طلبك؟' : 'Complete your order?'}</b>
        <button class="icon-btn mini" id="ce-dismiss" aria-label="${t('cancel')}">✕</button></div>
        <div class="ce-row">${d.suggestions.map(pr => `<div class="ce-item">${imgTag(pr.image, L(pr, 'name'))}
          <span>${esc(L(pr, 'name'))}</span><small>${money(pr.price)}</small>
          <button class="btn sm" data-ce-add="${pr.id}">+ ${t('add_cart')}</button></div>`).join('')}</div></div>` : '') +
      (d.best_coupon && applied !== d.best_coupon.code ? `<div class="cart-extras-card coupon-suggest">
        <span>🎟️ <b>${esc(d.best_coupon.code)}</b> ${ar() ? 'يوفّر لك' : 'saves you'} ${money(d.best_coupon.discount)}</span>
        <button class="btn sm" id="ce-coupon">${ar() ? 'طبّقه' : 'Apply'}</button></div>` : '') +
      (applied ? `<div class="cart-extras-card coupon-suggest"><span>🎟️ ${ar() ? 'الكوبون المطبق' : 'Applied coupon'}: <b>${esc(applied)}</b></span>
        <button class="btn ghost sm" id="ce-coupon-remove">${t('delete')}</button></div>` : '') +
      pointsHtml();
    const byId = Object.fromEntries(d.suggestions.map(pr => [pr.id, pr]));
    $$('[data-ce-add]', box).forEach(b => b.onclick = () => {
      const pr = byId[b.dataset.ceAdd]; if (!pr) return;
      addToCart({ product_id: pr.id, qty: 1, option_ids: [], removed: '', notes: '', _name: L(pr, 'name'), _image: pr.image, _unit: pr.price, _options: [] }, false, true);
      toast(t('added'), 'success'); rerender();
    });
    const dis = $('#ce-dismiss', box);
    if (dis) dis.onclick = () => { sessionStorage.setItem('cartSuggestDismissed', '1'); box.querySelector('.cart-extras-card')?.remove(); };
    const cp = $('#ce-coupon', box);
    if (cp) cp.onclick = () => { localStorage.setItem('appliedCoupon', d.best_coupon.code); toast('🎟️ ✓', 'success'); rerender(); };
    const cpr = $('#ce-coupon-remove', box);
    if (cpr) cpr.onclick = () => { localStorage.removeItem('appliedCoupon'); rerender(); };
  } catch { /* الاقتراحات اختيارية، لا تعطّل السلة */ }
}
function openModal(html, wide = false) {
  $('#modal-root').innerHTML = `<div class="modal"><div class="overlay" data-close></div><div class="modal-box ${wide ? 'wide' : ''}">${html}</div></div>`;
  $$('#modal-root [data-close]').forEach(el => el.onclick = closeModal);
  return $('.modal-box');
}
function closeModal() { $('#modal-root').innerHTML = ''; }
function confirmDialog(msg) {
  return new Promise(resolve => {
    const box = openModal(`<h3>${t('are_you_sure')}</h3><p>${esc(msg)}</p>
      <div class="flex" style="justify-content:flex-end"><button class="btn ghost" id="cf-no">${t('cancel')}</button>
      <button class="btn danger" id="cf-yes">${t('yes_delete')}</button></div>`);
    $('#cf-no', box).onclick = () => { closeModal(); resolve(false); };
    $('#cf-yes', box).onclick = () => { closeModal(); resolve(true); };
  });
}
const formData = form => Object.fromEntries(new FormData(form).entries());
function busy(btn, on = true) { if (!btn) return; btn.disabled = on; if (on) { btn.dataset.txt = btn.innerHTML; btn.innerHTML = '⏳ ' + t('loading'); } else if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt; }

/* ===== Cart ===== */
const cartKey = i => i.product_id + '|' + [...(i.option_ids || [])].sort().join(',') + '|' + (i.removed || '') + '|' + (i.notes || '');
const cartCount = () => state.cart.reduce((s, i) => s + i.qty, 0);
const cartEstimate = () => state.cart.reduce((s, i) => s + (i._unit || 0) * i.qty, 0);
function saveCart(sync = true) {
  localStorage.setItem('cart', JSON.stringify(state.cart));
  updateCartBadge();
  if (sync && state.user) api('/api/cart', { method: 'PUT', body: { items: state.cart } }).catch(() => {});
}
function updateCartBadge() {
  $$('.cart-badge').forEach(b => { b.textContent = cartCount(); b.style.display = cartCount() ? 'grid' : 'none'; });
  updateFloatingCart();
}
function updateFloatingCart() {
  const bar = $('#floating-cart'); if (!bar) return;
  const route = location.hash.split('?')[0];
  const show = cartCount() > 0 && !['#/checkout', '#/cart'].includes(route) && !route.startsWith('#/admin');
  bar.hidden = !show;
  document.body.classList.toggle('has-floating-cart', show);
  if (!show) return;
  bar.innerHTML = `<button class="fc-main" id="fc-open" aria-label="${t('cart')}">
      <span class="fc-count">${cartCount()}</span>
      <span class="fc-text"><b>${t('cart')} · ${money(cartEstimate())}</b></span></button>
    <a class="fc-checkout" href="#/checkout">${t('checkout')} ←</a>`;
  $('#fc-open').onclick = openCartDrawer;
}
function addToCart(item, openDrawer = true, silent = false) {
  const key = cartKey(item);
  const found = state.cart.find(i => cartKey(i) === key);
  if (found) found.qty = Math.min(99, found.qty + item.qty); else state.cart.push(item);
  saveCart();
  if (!silent) toast(t('added'), 'success');
  if (openDrawer) openCartDrawer();
}
const cartQtyOf = productId => state.cart.filter(i => i.product_id === productId).reduce((sum, i) => sum + i.qty, 0);
async function mergeServerCart() {
  if (!state.user) return;
  try {
    const { items } = await api('/api/cart');
    for (const it of items || []) {
      const found = state.cart.find(i => cartKey(i) === cartKey(it));
      if (found) found.qty = Math.max(found.qty, it.qty); else state.cart.push(it);
    }
    saveCart();
  } catch {}
}
function cartLinesHtml() {
  if (!state.cart.length) return `<div class="empty"><div class="ic">🛒</div><h3>${t('empty_cart')}</h3><p>${t('empty_cart_sub')}</p>
    <a class="btn" href="#/menu" data-close-drawer>${t('browse_menu')}</a></div>`;
  return state.cart.map((i, idx) => `
    <div class="cart-line">
      ${imgTag(i._image, i._name)}
      <div style="flex:1">
        <div class="spread"><b>${esc(i._name || '')}</b>
        <button class="icon-btn" style="width:32px;height:32px" data-cart-del="${idx}" aria-label="${t('delete')}">🗑️</button></div>
        ${i._options?.length ? `<div class="small muted">${esc(i._options.join('، '))}</div>` : ''}
        ${i.removed ? `<div class="small muted">${state.lang === 'ar' ? 'بدون' : 'Without'}: ${esc(i.removed)}</div>` : ''}
        ${i.notes ? `<div class="small muted">📝 ${esc(i.notes)}</div>` : ''}
        <div class="spread mt" style="margin-top:.4rem">
          <span class="qty"><button data-cart-dec="${idx}">−</button><b>${i.qty}</b><button data-cart-inc="${idx}">+</button></span>
          <b class="price" style="font-size:1.02rem">${money((i._unit || 0) * i.qty)}</b>
        </div>
      </div>
    </div>`).join('');
}
function bindCartLines(root, rerender) {
  $$('[data-cart-inc]', root).forEach(b => b.onclick = () => { state.cart[+b.dataset.cartInc].qty = Math.min(99, state.cart[+b.dataset.cartInc].qty + 1); saveCart(); rerender(); });
  $$('[data-cart-dec]', root).forEach(b => b.onclick = () => { const i = +b.dataset.cartDec; state.cart[i].qty--; if (state.cart[i].qty < 1) state.cart.splice(i, 1); saveCart(); rerender(); });
  $$('[data-cart-del]', root).forEach(b => b.onclick = () => { state.cart.splice(+b.dataset.cartDel, 1); saveCart(); rerender(); });
}

function minOrderProgressHtml() {
  const min = Number(state.settings.min_order || 0);
  if (!min || !state.cart.length) return '';
  const subtotal = cartEstimate();
  const pct = Math.min(100, Math.round(subtotal / min * 100));
  const left = Math.max(0, min - subtotal);
  return `<div class="min-progress ${left ? '' : 'done'}">
    <div class="spread small"><b>${left
      ? (ar() ? `باقي ${money(left)} وتكمل الحد الأدنى للطلب` : `${money(left)} away from the minimum order`)
      : (ar() ? 'تمام، وصلت للحد الأدنى للطلب' : 'Minimum order reached')}</b><span>${pct}%</span></div>
    <div class="min-progress-track"><span style="width:${pct}%"></span></div>
    <div class="small muted">${t('min_order')}: ${money(min)}</div></div>`;
}
function openCartDrawer() {
  const render = () => {
    $('#drawer-root').innerHTML = `<div class="overlay" data-close-drawer></div>
    <aside class="drawer">
      <div class="drawer-head"><h3 style="margin:0">🛒 ${t('cart')} (${cartCount()})</h3>
      <button class="icon-btn" data-close-drawer>✕</button></div>
      <div class="drawer-body">${cartLinesHtml()}<div id="cart-extras"></div></div>
      ${state.cart.length ? `<div class="drawer-foot">
        ${minOrderProgressHtml()}
        <div class="totals"><div><span>${t('subtotal')}</span><b>${money(cartEstimate())}</b></div>
        <div class="small muted"><span>${state.lang === 'ar' ? 'رسوم التوصيل والخصومات تُحسب عند إتمام الطلب' : 'Delivery & discounts calculated at checkout'}</span></div></div>
        <a class="btn block mt" href="#/checkout" data-close-drawer>${t('checkout')} ←</a>
        <div class="spread mt"><a href="#/menu" data-close-drawer>${t('continue')}</a>
        <button class="btn ghost sm" id="clear-cart">${t('clear_cart')}</button></div>
      </div>` : ''}
    </aside>`;
    $$('#drawer-root [data-close-drawer]').forEach(el => el.onclick = closeDrawer);
    bindCartLines($('#drawer-root'), render);
    loadCartExtras($('#drawer-root'), render);
    const cc = $('#clear-cart'); if (cc) cc.onclick = async () => { if (await confirmDialog(t('clear_cart') + '؟')) { state.cart = []; saveCart(); render(); } };
  };
  render();
}
function closeDrawer() { $('#drawer-root').innerHTML = ''; }

/* ===== Shell ===== */
const isStaffUser = () => state.user && state.user.roles.some(r => r.slug !== 'customer');
const can = perm => state.user && state.user.permissions.includes(perm);
function applySettings() {
  const s = state.settings;
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('dark', state.theme === 'dark');
  document.documentElement.style.setProperty('--primary', s.color_primary || '#e4572e');
  document.documentElement.style.setProperty('--accent', s.color_accent || '#f2a03d');
  document.documentElement.style.setProperty('--dark', s.color_dark || '#171210');
  document.title = (state.lang === 'ar' && s.seo_title_ar) || S('restaurant_name') || 'منصة المطعم';
  const meta = $('meta[name="description"]'); if (meta && s.seo_desc_ar) meta.content = s.seo_desc_ar;
  const wa = String(s.whatsapp || '').replace(/[^\d]/g, '');
  const float = $('#wa-float');
  if (wa) { float.hidden = false; float.href = 'https://wa.me/' + wa; } else float.hidden = true;
}
function renderShell() {
  applySettings();
  const s = state.settings;
  $('#topbar').innerHTML = `<div class="container">
    <span>${statusHtml() || '🕐 ' + esc(S('hours'))}</span>
    <span class="hide-m">${s.phone ? '📞 <a href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a>' : ''} ${S('address') ? ' · 📍 ' + esc(S('address')) : ''}</span>
  </div>`;
  const route = location.hash.split('?')[0];
  const navLink = (href, label) => `<a href="${href}" class="${route === href ? 'active' : ''}">${label}</a>`;
  $('#header').innerHTML = `<div class="container header-in">
    <a class="logo" href="#/">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : '<span class="mark">🍽️</span>'}
      <span class="logo-text">${esc(S('restaurant_name'))}<small>${esc(S('tagline'))}</small></span></a>
    <nav class="main">
      ${navLink('#/', t('home'))}${navLink('#/menu', t('menu'))}${navLink('#/menu?sale=1', t('offers'))}
      ${Number(state.settings.reservations_enabled ?? 1) ? navLink('#/reserve', t('reservations')) : ''}
      ${Number(state.settings.catering_enabled ?? 1) ? navLink('#/catering', t('catering')) : ''}
      ${navLink('#/track', t('track'))}
      ${isStaffUser() ? navLink('#/admin', '⚙️ ' + t('admin')) : ''}
    </nav>
    <div class="header-actions">
      <button class="icon-btn" id="lang-btn" title="Language" aria-label="Language / اللغة">${state.lang === 'ar' ? 'EN' : 'ع'}</button>
      <button class="icon-btn" id="theme-btn" title="Theme" aria-label="${state.lang === 'ar' ? 'الوضع الليلي والنهاري' : 'Toggle theme'}">${state.theme === 'dark' ? '☀️' : '🌙'}</button>
      <a class="icon-btn" href="${state.user ? '#/account' : '#/login'}" title="${t('account')}" aria-label="${t('account')}">👤</a>
      <button class="icon-btn" id="cart-btn" title="${t('cart')}" aria-label="${t('cart')}">🛒<span class="badge-dot cart-badge" style="display:none">0</span></button>
    </div>
  </div>`;
  $('#lang-btn').onclick = () => { state.lang = state.lang === 'ar' ? 'en' : 'ar'; localStorage.setItem('lang', state.lang); renderShell(); router(); };
  $('#theme-btn').onclick = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('theme', state.theme); applySettings(); renderShell(); };
  $('#cart-btn').onclick = openCartDrawer;
  updateCartBadge();
  const socials = [['facebook', '📘'], ['instagram', '📸'], ['tiktok', '🎵'], ['x', '𝕏'], ['youtube', '▶️']]
    .filter(([k]) => s[k]).map(([k, ic]) => `<a href="${esc(s[k])}" target="_blank" rel="noopener">${ic} ${k}</a>`).join('');
  $('#footer').innerHTML = `<div class="container"><div class="cols">
    <div><h4>${esc(S('restaurant_name'))}</h4><p>${esc(S('about'))}</p>${socials ? `<h4 class="mt">${t('follow')}</h4>${socials}` : ''}</div>
    <div><h4>${t('quick_links')}</h4>
      <a href="#/menu">${t('menu')}</a><a href="#/menu?sale=1">${t('offers')}</a>
      ${Number(s.reservations_enabled ?? 1) ? `<a href="#/reserve">${t('reservations')}</a>` : ''}
      ${Number(s.catering_enabled ?? 1) ? `<a href="#/catering">${t('catering')}</a>` : ''}
      <a href="#/track">${t('track')}</a>
      <a href="#/account">${t('account')}</a><a href="#/page/privacy">${t('privacy')}</a>
      <a href="#/page/terms">${t('terms')}</a><a href="#/page/refund">${t('refund')}</a></div>
    <div><h4>${t('contact')}</h4>
      ${s.phone ? `<a href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a>` : ''}
      ${s.whatsapp ? `<a href="https://wa.me/${String(s.whatsapp).replace(/[^\d]/g, '')}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}
      ${s.email ? `<a href="mailto:${esc(s.email)}">✉️ ${esc(s.email)}</a>` : ''}
      ${S('address') ? `<p>📍 ${esc(S('address'))}</p>` : ''}</div>
    <div><h4>${t('hours')}</h4><p>🕐 ${esc(S('hours'))}</p>
      ${state.branches.map(b => `<p>🏪 ${esc(L(b, 'name'))} — ${esc(L(b, 'hours') || S('hours'))}</p>`).join('')}</div>
  </div><div class="bottom">© ${new Date().getFullYear()} ${esc(S('restaurant_name'))} — ${t('all_rights')}</div></div>`;
  $('#mobile-nav').innerHTML = `
    <a href="#/" class="${route === '#/' ? 'active' : ''}"><span class="ic">🏠</span>${t('home')}</a>
    <a href="#/menu" class="${route === '#/menu' ? 'active' : ''}"><span class="ic">🍽️</span>${t('menu')}</a>
    <a href="#/track" class="${route === '#/track' ? 'active' : ''}"><span class="ic">📦</span>${t('track')}</a>
    <a href="#/cart" class="${route === '#/cart' ? 'active' : ''}"><span class="ic">🛒</span>${t('cart')}<span class="badge-dot cart-badge" style="display:none">0</span></a>
    <a href="${state.user ? '#/account' : '#/login'}" class="${route === '#/account' ? 'active' : ''}"><span class="ic">👤</span>${t('account')}</a>`;
  updateCartBadge();
}

/* ===== Product card ===== */
function productCard(p) {
  const tags = p.discount_percent ? `<span class="tag sale">-${p.discount_percent}%</span>`
    : p.is_bestseller ? `<span class="tag best">⭐ ${state.lang === 'ar' ? 'الأكثر مبيعًا' : 'Bestseller'}</span>`
    : p.is_new ? `<span class="tag new">${state.lang === 'ar' ? 'جديد' : 'New'}</span>`
    : p.is_featured ? `<span class="tag feat">${state.lang === 'ar' ? 'مميز' : 'Featured'}</span>` : '';
  const out = p.track_stock && p.stock <= 0;
  const inCart = cartQtyOf(p.id);
  return `<article class="product">
    <a class="ph" href="#/product/${p.id}">${imgTag(p.image, L(p, 'name'))}<span class="tags">${tags}</span></a>
    <button class="fav ${state.favorites.has(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="${t('favorites')}">${state.favorites.has(p.id) ? '❤️' : '🤍'}</button>
    <div class="bd">
      <a href="#/product/${p.id}"><h3>${esc(L(p, 'name'))}</h3></a>
      ${p.rating ? `<div class="small"><span class="stars">${stars(p.rating)}</span> ${p.rating} (${p.rating_count})</div>` : ''}
      <p class="desc">${esc(L(p, 'desc'))}</p>
      ${dishTags(p).length ? `<div class="dish-tags">${dishTags(p).slice(0, 1).map(x => `<span class="dish-tag">${esc(x)}</span>`).join('')}</div>` : ''}
      <div class="small muted meta-row">${p.prep_minutes} ${t('prep')}${p.sold ? ` · ${p.sold} ${state.lang === 'ar' ? 'طلب' : 'orders'}` : ''}
        <button class="link-btn quick-view-btn" data-quick-view="${p.id}">${state.lang === 'ar' ? 'عرض سريع' : 'Quick view'}</button></div>
      <div class="spread price-row">
        <span class="price">${money(p.price)}${p.compare_price > p.price ? `<del>${money(p.compare_price)}</del>` : ''}</span>
        ${inCart ? `<span class="qty card-qty" aria-label="${t('qty')}">
            <button data-card-dec="${p.id}" aria-label="−">−</button><b data-card-qty="${p.id}">${inCart}</b>
            <button data-card-inc="${p.id}" aria-label="+" ${out ? 'disabled' : ''}>+</button></span>`
          : `<button class="btn sm" data-quick-add="${p.id}" ${out ? 'disabled' : ''}>${out ? t('sold_out') : '🛒 ' + t('add_cart')}</button>`}
      </div>
    </div>
  </article>`;
}

function openQuickView(p) {
  const hasOptions = p.options && p.options.length;
  let qty = 1;
  const box = openModal(`<div class="quick-view">
    <div class="qv-media">${imgTag(p.image, L(p, 'name'))}</div>
    <div class="qv-body">
      <h3>${esc(L(p, 'name'))}</h3>
      ${p.rating ? `<div><span class="stars">${stars(p.rating)}</span> <b>${p.rating}</b> <span class="muted">(${p.rating_count} ${t('rating_word')})</span></div>` : ''}
      <p class="muted">${esc(L(p, 'desc'))}</p>
      ${L(p, 'ingredients') ? `<p class="small"><b>${t('ingredients')}:</b> ${esc(L(p, 'ingredients'))}</p>` : ''}
      <div class="flex"><span class="price" style="font-size:1.5rem">${money(p.price)}</span>
      ${p.compare_price > p.price ? `<del class="muted">${money(p.compare_price)}</del><span class="tag sale">-${p.discount_percent}%</span>` : ''}
      <span class="chip">${p.prep_minutes} ${t('prep')}</span></div>
      ${hasOptions ? `<p class="small muted">${ar() ? 'الوجبة دي ليها أحجام وإضافات، اخترها من صفحة المنتج.' : 'This dish has sizes and extras — choose them on the product page.'}</p>` : ''}
      <div class="spread mt">
        <span class="qty"><button id="qv-dec" aria-label="−">−</button><b id="qv-qty">1</b><button id="qv-inc" aria-label="+">+</button></span>
        <b class="price" id="qv-total">${money(p.price)}</b>
      </div>
      <div class="flex mt">
        ${hasOptions
          ? `<a class="btn" href="#/product/${p.id}" id="qv-details" style="flex:1">${ar() ? 'اختر الحجم والإضافات' : 'Choose size & extras'}</a>`
          : `<button class="btn" id="qv-add" style="flex:1" ${p.track_stock && p.stock <= 0 ? 'disabled' : ''}>${p.track_stock && p.stock <= 0 ? t('sold_out') : t('add_cart')}</button>`}
        <a class="btn ghost" href="#/product/${p.id}" id="qv-page">${ar() ? 'كل التفاصيل' : 'Full details'}</a>
        <button class="btn ghost" id="qv-share" aria-label="${ar() ? 'مشاركة' : 'Share'}">↗ ${ar() ? 'مشاركة' : 'Share'}</button>
      </div>
    </div></div>`, true);
  const paint = () => { $('#qv-qty', box).textContent = qty; $('#qv-total', box).textContent = money(p.price * qty); };
  $('#qv-inc', box).onclick = () => { qty = Math.min(99, qty + 1); paint(); };
  $('#qv-dec', box).onclick = () => { qty = Math.max(1, qty - 1); paint(); };
  const add = $('#qv-add', box);
  if (add) add.onclick = () => {
    addToCart({ product_id: p.id, qty, option_ids: [], removed: '', notes: '', _name: L(p, 'name'), _image: p.image, _unit: p.price, _options: [] }, false);
    closeModal(); openCartDrawer();
  };
  $$('#qv-details, #qv-page', box).forEach(a => a.onclick = closeModal);
  const qvShare = $('#qv-share', box); if (qvShare) qvShare.onclick = () => shareProduct(p);
}
function bindProductCards(root, products, onCartChange) {
  const byId = Object.fromEntries(products.map(p => [p.id, p]));
  const quickAdd = (p, openDrawer) => {
    const sizes = p.options.filter(o => o.kind === 'size');
    if (sizes.length || p.options.some(o => o.kind === 'extra')) { location.hash = '#/product/' + p.id; return false; }
    addToCart({ product_id: p.id, qty: 1, option_ids: [], removed: '', notes: '', _name: L(p, 'name'), _image: p.image, _unit: p.price, _options: [] }, openDrawer, !openDrawer);
    return true;
  };
  $$('[data-quick-view]', root).forEach(b => b.onclick = () => { const p = byId[b.dataset.quickView]; if (p) openQuickView(p); });
  $$('[data-quick-add]', root).forEach(b => b.onclick = () => {
    const p = byId[b.dataset.quickAdd]; if (!p) return;
    if (quickAdd(p, true) && onCartChange) onCartChange();
  });
  $$('[data-card-inc]', root).forEach(b => b.onclick = () => {
    const p = byId[b.dataset.cardInc]; if (!p) return;
    if (quickAdd(p, false) && onCartChange) onCartChange();
  });
  $$('[data-card-dec]', root).forEach(b => b.onclick = () => {
    const id = b.dataset.cardDec;
    const idx = state.cart.map((i, ix) => [i, ix]).filter(([i]) => i.product_id === id).pop()?.[1];
    if (idx === undefined) return;
    state.cart[idx].qty--;
    if (state.cart[idx].qty < 1) state.cart.splice(idx, 1);
    saveCart();
    if (onCartChange) onCartChange();
  });
  $$('[data-fav]', root).forEach(b => b.onclick = async () => {
    if (!state.user) { location.hash = '#/login'; return; }
    try {
      const r = await api('/api/account/favorites/' + b.dataset.fav, { method: 'POST', body: {} });
      if (r.favorite) state.favorites.add(b.dataset.fav); else state.favorites.delete(b.dataset.fav);
      b.textContent = r.favorite ? '❤️' : '🤍'; b.classList.toggle('on', r.favorite);
    } catch (e) { toast(friendlyError(e), 'error'); }
  });
}
const skeletonGrid = n => `<div class="grid grid-3">${'<div class="skeleton"></div>'.repeat(n)}</div>`;
function sectionHead(kicker, title, link) {
  return `<div class="section-head"><div><div class="kicker">${kicker}</div><h2>${title}</h2></div>
  ${link ? `<a class="btn ghost sm" href="${link}">${t('view_all')} ←</a>` : ''}</div>`;
}

/* ===== Reveal on scroll + PWA install ===== */
let revealObserver = null;
function observeReveals(root = document) {
  const els = $$('.section, .card, .product, .cat-card', root).filter(el => !el.dataset.revealBound);
  if (!('IntersectionObserver' in window)) { els.forEach(el => el.classList.add('in')); return; }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
    }, { threshold: 0.06, rootMargin: '0px 0px -4% 0px' });
  }
  els.forEach(el => { el.dataset.revealBound = '1'; el.classList.add('reveal'); revealObserver.observe(el); });
}
function installBannerHtml() {
  if (!state.installPrompt) return '';
  return `<section class="install-banner reveal">
    <span class="ib-ic">📲</span>
    <div class="ib-text"><b>${state.lang === 'ar' ? 'ثبّت التطبيق على موبايلك' : 'Install the app on your phone'}</b>
    <small>${state.lang === 'ar' ? 'فتح أسرع من الشاشة الرئيسية، بدون متجر تطبيقات' : 'Faster access from your home screen, no app store needed'}</small></div>
    <button class="btn sm" id="install-btn">${state.lang === 'ar' ? 'تثبيت' : 'Install'}</button>
    <button class="icon-btn" id="install-dismiss" aria-label="${t('cancel')}">✕</button></section>`;
}
function bindInstallBanner(root) {
  const btn = $('#install-btn', root);
  if (btn) btn.onclick = async () => {
    if (!state.installPrompt) return;
    state.installPrompt.prompt();
    const choice = await state.installPrompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') toast('📲 ✓', 'success');
    state.installPrompt = null;
    btn.closest('.install-banner')?.remove();
  };
  const dis = $('#install-dismiss', root);
  if (dis) dis.onclick = () => { localStorage.setItem('installDismissed', '1'); dis.closest('.install-banner')?.remove(); };
}

/* ===== Home ===== */
async function viewHome(app) {
  const s = state.settings;
  app.innerHTML = `<div class="container">
    <section class="hero">${imgTag(s.hero_image, '', 'bg')}
      <div class="hero-in">
        <h1>${esc(S('tagline'))}</h1>
        <p>${esc(S('about'))}</p>
        <div class="hero-status">${statusHtml()}</div>
        <div class="cta"><a class="btn" href="#/menu">${t('browse_menu')}</a>
        <a class="btn ghost" href="#/menu?sale=1">${t('offers')}</a></div>
        <form class="hero-search" id="hero-search" role="search">
          <input class="input" id="hero-q" type="search" placeholder="${t('search')}" aria-label="${t('search')}">
          <button class="btn" type="submit">${state.lang === 'ar' ? 'ابحث' : 'Search'}</button>
        </form>
      </div>
    </section>
    <div id="offers-ticker"></div>
    ${happyBannerHtml()}
    ${localStorage.getItem('installDismissed') ? '' : installBannerHtml()}
    <section class="section" style="padding-top:.6rem">${sectionHead('', t('categories'), '#/menu')}
      <div class="cat-rail">${state.categories.map(c => `
        <a class="card cat-card" href="#/menu?category=${c.id}"><div class="ic">${esc(c.icon || '🍽️')}</div><h3>${esc(L(c, 'name'))}</h3></a>`).join('')}
      </div></section>
    ${(Number(s.reservations_enabled ?? 1) || Number(s.catering_enabled ?? 1)) ? `<section class="section" style="padding-top:.2rem">
      <div class="grid grid-2 service-cards">
        ${Number(s.reservations_enabled ?? 1) ? `<a class="card service-card" href="#/reserve"><span class="ic">🪑</span>
          <span><b>${t('reservations')}</b><small>${ar() ? 'احجز مكانك وهنأكد لك من المطعم' : 'Book your table, we confirm from the restaurant'}</small></span></a>` : ''}
        ${Number(s.catering_enabled ?? 1) ? `<a class="card service-card" href="#/catering"><span class="ic">🎉</span>
          <span><b>${t('catering')}</b><small>${ar() ? 'عزومة أو مناسبة؟ ابعت التفاصيل ونتواصل معاك' : 'Send the details and we will contact you'}</small></span></a>` : ''}
      </div></section>` : ''}
    <div id="home-recent"></div>
    <div id="home-personal"></div>
    <div id="home-sections">${skeletonGrid(3)}</div>
    <section class="section"><div class="grid grid-2">
      <div class="card"><div class="kicker" style="color:var(--primary);font-weight:800">${t('about')}</div>
        <h2>${esc(S('restaurant_name'))}</h2><p>${esc(S('about'))}</p>
        <div class="features-grid">
          ${String(S('features') || '').split('|').filter(Boolean).map((f, i) => `
            <div class="feature"><div class="ic">${['🌿', '🛵', '💰', '💬', '⭐', '👨‍🍳'][i % 6]}</div><div><b>${esc(f)}</b></div></div>`).join('')}
        </div></div>
      <div class="card"><h2>${t('branches')} & ${t('contact')}</h2>
        ${state.branches.map(b => `<div class="mb"><b>🏪 ${esc(L(b, 'name'))}</b>
          <div class="muted small">${esc(L(b, 'address') || '')}</div>
          <div class="small">🕐 ${esc(L(b, 'hours') || S('hours'))} · 🛵 ${t('eta')}: ${b.eta_minutes} ${t('minutes')} · ${t('delivery_fee')}: ${b.delivery_fee ? money(b.delivery_fee) : t('free')}</div>
          ${b.lat && b.lng ? `<a class="small" style="color:var(--primary);font-weight:700" target="_blank" rel="noopener" href="https://maps.google.com/?q=${b.lat},${b.lng}">🗺️ ${state.lang === 'ar' ? 'افتح في الخرائط' : 'Open in Maps'}</a>` : ''}
        </div>`).join('') || `<p class="muted">${esc(S('address'))}</p>`}
        ${s.map_lat && s.map_lng ? `<iframe title="map" style="width:100%;height:240px;border:0;border-radius:14px" loading="lazy"
          src="https://maps.google.com/maps?q=${encodeURIComponent(s.map_lat + ',' + s.map_lng)}&output=embed"></iframe>` : ''}
        <div class="flex mt">${s.phone ? `<a class="btn ghost sm" href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a>` : ''}
        ${s.whatsapp ? `<a class="btn success sm" target="_blank" rel="noopener" href="https://wa.me/${String(s.whatsapp).replace(/[^\d]/g, '')}">💬 WhatsApp</a>` : ''}</div>
      </div>
    </div></section>
    <section class="section" id="home-reviews"></section>
  </div>`;
  const [sale, best, feat, fresh, reviews, coupons] = await Promise.all([
    api('/api/products?on_sale=1&limit=8').catch(() => ({ products: [] })),
    api('/api/products?flag=bestseller&limit=8').catch(() => ({ products: [] })),
    api('/api/products?flag=featured&limit=8').catch(() => ({ products: [] })),
    api('/api/products?flag=new&limit=8').catch(() => ({ products: [] })),
    api('/api/reviews').catch(() => ({ reviews: [] })),
    api('/api/coupons/public').catch(() => ({ coupons: [] })),
  ]);
  const all = [...sale.products, ...best.products, ...feat.products, ...fresh.products];
  const block = (kicker, title, link, products) => products.length ? `
    <section class="section" style="padding-top:.4rem">${sectionHead(kicker, title, link)}
    <div class="grid grid-3">${products.slice(0, 6).map(productCard).join('')}</div></section>` : '';
  $('#home-sections').innerHTML =
    (coupons.coupons.length ? `<section class="section" style="padding-top:.4rem">${sectionHead('', t('offers_title'))}
      <div class="grid grid-3">${coupons.coupons.map(c => `<div class="card center">
        <div style="font-size:1.4rem">🎟️</div><h3>${esc(L(c, 'name') || c.code)}</h3>
        <p class="muted">${c.type === 'percent' ? c.value + '%' : money(c.value)} ${t('discount')}${c.min_order ? ' · ' + t('min_order') + ' ' + money(c.min_order) : ''}${c.ends_at ? ' · ' + t('until') + ' ' + fmtDate(c.ends_at) : ''}</p>
        ${c.ends_at ? `<div class="coupon-countdown" data-countdown="${esc(c.ends_at)}"></div>` : ''}
        <button class="chip" data-copy="${esc(c.code)}">${t('offer_code')}: <b>${esc(c.code)}</b></button></div>`).join('')}</div></section>` : '') +
    block('🎁', t('offers_title'), '#/menu?sale=1', sale.products) +
    block('⭐', t('bestsellers'), '#/menu?flag=bestseller', best.products) +
    block('👨‍🍳', t('featured'), '#/menu', feat.products) +
    block('✨', t('new_items'), '#/menu?flag=new', fresh.products);
  const heroForm = $('#hero-search', app);
  if (heroForm) heroForm.onsubmit = e => {
    e.preventDefault();
    const q = $('#hero-q', app).value.trim();
    location.hash = '#/menu' + (q ? '?q=' + encodeURIComponent(q) : '');
  };

  bindSearchSuggest($('#hero-q', app));
  if (!state.user && lastOrder()) {
    const lo = lastOrder();
    const box = $('#home-personal', app);
    if (box) box.innerHTML = `<section class="section" style="padding-top:.4rem"><div class="card reorder-card">
      <div><b>${ar() ? 'آخر طلب ليك' : 'Your last order'} — ${esc(lo.code)}</b>
      <div class="small muted">${fmtDate(lo.at)} · ${money(lo.total)}</div></div>
      <div class="flex"><a class="btn sm" href="#/track?code=${esc(lo.code)}&phone=${encodeURIComponent(lo.phone)}">${t('track')}</a>
      <button class="btn ghost sm" id="lo-clear">${t('delete')}</button></div></div></section>`;
    const clr = $('#lo-clear', app);
    if (clr) clr.onclick = () => { localStorage.removeItem('lastOrder'); box.innerHTML = ''; };
  }
  if (state.user && !isStaffUser()) {
    Promise.all([
      api('/api/account/orders').catch(() => ({ orders: [] })),
      api('/api/account/favorites').catch(() => ({ products: [] })),
    ]).then(([{ orders }, { products: favs }]) => {
      const box = $('#home-personal', app);
      if (!box || !document.contains(box)) return;
      const last = orders[0];
      box.innerHTML =
        (last ? `<section class="section" style="padding-top:.4rem"><div class="card reorder-card">
          <div><b>${ar() ? 'طلبك اللي فات' : 'Your last order'} — ${esc(last.code)}</b>
          <div class="small muted">${fmtDate(last.created_at)} · ${money(last.total)} · ${last.items.map(i => esc(ar() ? i.name_ar : (i.name_en || i.name_ar)) + ' × ' + i.qty).join('، ')}</div></div>
          <div class="flex"><button class="btn sm" id="home-reorder">${t('reorder')}</button>
          <a class="btn ghost sm" href="#/track?code=${esc(last.code)}&phone=${encodeURIComponent(last.phone)}">${t('track')}</a></div>
        </div></section>` : '') +
        (favs.length ? `<section class="section" style="padding-top:.4rem">${sectionHead('', t('favorites'), '#/account?tab=favorites')}
          <div class="grid grid-3">${favs.slice(0, 3).map(productCard).join('')}</div></section>` : '');
      bindProductCards(box, favs, () => viewHome(app));
      const ro = $('#home-reorder', box);
      if (ro) ro.onclick = async () => {
        busy(ro);
        try {
          const { items } = await api('/api/orders/' + last.id + '/reorder', { method: 'POST', body: {} });
          await hydrateCartItems(items);
          toast(t('added'), 'success'); openCartDrawer();
        } catch (e) { toast(friendlyError(e), 'error'); }
        busy(ro, false);
      };
      observeReveals(box);
    });
  }
  (() => {
    let ids = [];
    try { ids = JSON.parse(localStorage.getItem('recentProducts') || '[]'); } catch {}
    if (!Array.isArray(ids) || !ids.length) return;
    api('/api/products?limit=500').then(({ products }) => {
      const box = $('#home-recent', app);
      if (!box || !document.contains(box)) return;
      const byId = Object.fromEntries(products.map(x => [x.id, x]));
      const recent = ids.map(id => byId[id]).filter(Boolean).slice(0, 4);
      if (!recent.length) return;
      box.innerHTML = `<section class="section" style="padding-top:.4rem">${sectionHead('', ar() ? 'شفته مؤخرًا' : 'Recently viewed', '#/menu')}
        <div class="grid grid-3">${recent.map(productCard).join('')}</div></section>`;
      bindProductCards(box, recent, () => viewHome(app));
      observeReveals(box);
    }).catch(() => {});
  })();
  bindInstallBanner(app);
  if (coupons.coupons.length) {
    const items = coupons.coupons.map(c =>
      `<span class="ticker-item">🎟️ ${esc(L(c, 'name') || c.code)} — <b>${esc(c.code)}</b> · ${c.type === 'percent' ? c.value + '%' : money(c.value)} ${t('discount')}</span>`).join('');
    $('#offers-ticker').innerHTML = `<div class="ticker" aria-label="${t('offers_title')}">
      <div class="ticker-track">${items}${items.replaceAll('ticker-item', 'ticker-item" aria-hidden="true')}</div></div>`;
  }
  bindProductCards(app, all, () => viewHome(app));
  startCountdowns(app);
  observeReveals(app);
  $$('[data-copy]', app).forEach(b => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy); toast('📋 ' + b.dataset.copy, 'success'); });
  if (reviews.reviews.length) {
    $('#home-reviews').innerHTML = sectionHead('', t('reviews')) + `<div class="grid grid-3">
      ${reviews.reviews.slice(0, 6).map(r => `<div class="card review-card">
        <div class="who"><span class="avatar">${esc((r.user_name || '؟')[0])}</span>
        <div><b>${esc(r.user_name)}</b><div class="stars">${stars(r.rating)}</div></div></div>
        <p>${esc(r.comment)}</p><div class="small muted">${esc(state.lang === 'ar' ? r.product_ar : (r.product_en || r.product_ar))} · ${fmtDate(r.created_at)}</div>
      </div>`).join('')}</div>`;
  }
}

/* ===== Menu ===== */
function dishTags(p) {
  if (Array.isArray(p.tags) && p.tags.length) {
    const labels = { spicy: ar() ? 'حار' : 'Spicy', veggie: ar() ? 'نباتي' : 'Veggie', family: ar() ? 'يكفي العيلة' : 'Family size' };
    return p.tags.map(x => labels[x]).filter(Boolean).slice(0, 2);
  }
  const text = ((p.name_ar || '') + ' ' + (p.desc_ar || '') + ' ' + (p.ingredients_ar || '')).toLowerCase();
  const tags = [];
  if (/حار|شطة|سبايسي/.test(text)) tags.push(ar() ? 'حار' : 'Spicy');
  if (!/لحم|دجاج|فراخ|سمك|جمبري|بيض|بسطرمة|كفتة|كباب|شاورما|برجر/.test(text) &&
      /خضار|سلطة|حمص|عدس|فول|طعمية|باذنجان|مشروم/.test(text)) tags.push(ar() ? 'نباتي' : 'Veggie');
  if (/عائلي|كيلو|فرختان|بيتزتان/.test(text)) tags.push(ar() ? 'يكفي العيلة' : 'Family size');
  return tags.slice(0, 2);
}
async function viewMenu(app, params) {
  let q = params.q || '', sort = 'default', branch = '', sale = !!params.sale, flag = params.flag || '';
  let tag = ['spicy', 'veggie', 'family'].includes(params.tag) ? params.tag : '';
  let priceMax = 0, activeCat = params.category || '';
  app.innerHTML = `<div class="container section">
    ${sectionHead('', t('menu'))}
    <div class="menu-tools">
    <div class="toolbar">
      <input class="input grow" id="m-search" type="search" value="${esc(q)}" placeholder="${ar() ? 'دور على أكلة أو مكون…' : 'Search a dish or ingredient…'}" aria-label="${t('search')}">
      <select class="input" id="m-sort" style="width:auto">
        <option value="default">${t('sort')}: ${t('default_sort')}</option>
        <option value="popular">${t('popular')}</option><option value="rating">${t('rating')}</option>
        <option value="price_asc">${t('price_low')}</option><option value="price_desc">${t('price_high')}</option>
        <option value="newest">${t('newest')}</option></select>
      <select class="input" id="m-price" style="width:auto" aria-label="${ar() ? 'نطاق السعر' : 'Price range'}">
        <option value="0">${ar() ? 'كل الأسعار' : 'All prices'}</option>
        <option value="60">${ar() ? 'لحد 60 ج.م' : 'Up to 60 EGP'}</option>
        <option value="120">${ar() ? 'لحد 120 ج.م' : 'Up to 120 EGP'}</option>
        <option value="200">${ar() ? 'لحد 200 ج.م' : 'Up to 200 EGP'}</option>
        <option value="350">${ar() ? 'لحد 350 ج.م' : 'Up to 350 EGP'}</option></select>
      ${state.branches.length > 1 ? `<select class="input" id="m-branch" style="width:auto">
        <option value="">${t('branch')}: ${t('all')}</option>
        ${state.branches.map(b => `<option value="${b.id}">${esc(L(b, 'name'))}</option>`).join('')}</select>` : ''}
      <button class="chip ${sale ? 'active' : ''}" id="m-sale">${t('on_sale_only')}</button>
      <button class="chip ${flag === 'bestseller' ? 'active' : ''}" id="m-best">${t('bestseller_only')}</button>
      <button class="chip ${flag === 'new' ? 'active' : ''}" id="m-new">${ar() ? 'الجديد' : 'New'}</button>
      <button class="chip ${tag === 'spicy' ? 'active' : ''}" data-menu-tag="spicy">🌶️ ${ar() ? 'حار' : 'Spicy'}</button>
      <button class="chip ${tag === 'veggie' ? 'active' : ''}" data-menu-tag="veggie">🥗 ${ar() ? 'نباتي' : 'Veggie'}</button>
      <button class="chip ${tag === 'family' ? 'active' : ''}" data-menu-tag="family">👨‍👩‍👧 ${ar() ? 'يكفي العيلة' : 'Family'}</button>
    </div>
    <div class="flex cat-chips" id="m-cats">
      <button class="chip ${!activeCat ? 'active' : ''}" data-cat="">${t('all')}</button>
      ${state.categories.map(c => `<button class="chip ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}">${esc(c.icon || '')} ${esc(L(c, 'name'))} <span class="cat-count" data-count-for="${c.id}"></span></button>`).join('')}
    </div>
    </div>
    <div id="m-results">${skeletonGrid(6)}</div>
  </div>`;
  let timer, spy = null;
  const paintChips = () => $$('#m-cats .chip').forEach(c => c.classList.toggle('active', c.dataset.cat === activeCat));
  const load = async (scrollToCat) => {
    const qs = new URLSearchParams({ limit: '500' });
    if (q) qs.set('q', q);
    if (sort !== 'default') qs.set('sort', sort);
    if (branch) qs.set('branch', branch);
    if (sale) qs.set('on_sale', '1');
    if (flag) qs.set('flag', flag);
    if (tag) qs.set('tag', tag);
    try {
      const data = await api('/api/products?' + qs);
      let products = data.products;
      if (priceMax) products = products.filter(p => p.price <= priceMax);
      const activeFilters = [q, sale, flag, branch, priceMax, tag].filter(Boolean).length;
      const counts = {};
      products.forEach(p => { counts[p.category_id] = (counts[p.category_id] || 0) + 1; });
      $$('[data-count-for]', app).forEach(el => { const n = counts[el.dataset.countFor] || 0; el.textContent = n ? n : ''; });
      const grouped = sort === 'default' && !q && !tag;
      let html = `<div class="results-bar"><b>${products.length} ${ar() ? 'صنف' : 'items'}${state.categories.length ? ' · ' + state.categories.filter(c => counts[c.id]).length + ' ' + (ar() ? 'قسم' : 'sections') : ''}</b>
        ${activeFilters ? `<button class="chip" id="m-clear">✕ ${ar() ? 'مسح الفلاتر' : 'Clear filters'} (${activeFilters})</button>` : ''}</div>`;
      if (!products.length) {
        html += `<div class="empty"><div class="ic">🍽️</div><h3>${t('no_results')}</h3>
          ${activeFilters ? `<button class="btn ghost sm" id="m-clear2">✕ ${ar() ? 'مسح الفلاتر' : 'Clear filters'}</button>` : ''}</div>`;
      } else if (grouped) {
        html += state.categories.filter(c => counts[c.id]).map(c => `
          <section class="menu-section" id="menu-cat-${c.id}" data-menu-section="${c.id}">
            <div class="menu-section-head"><h2>${esc(c.icon || '')} ${esc(L(c, 'name'))}</h2>
            <span class="chip static">${counts[c.id]} ${ar() ? 'صنف' : 'items'}</span></div>
            <div class="grid grid-3">${products.filter(p => p.category_id === c.id).map(productCard).join('')}</div>
          </section>`).join('');
        const orphans = products.filter(p => !state.categories.some(c => c.id === p.category_id));
        if (orphans.length) html += `<section class="menu-section"><div class="grid grid-3">${orphans.map(productCard).join('')}</div></section>`;
      } else {
        html += `<div class="grid grid-3">${products.map(productCard).join('')}</div>`;
      }
      $('#m-results').innerHTML = html;
      bindProductCards($('#m-results'), products, () => load(false));
      observeReveals($('#m-results'));
      const clear = () => { location.hash = '#/menu'; router(); };
      const cb = $('#m-clear'); if (cb) cb.onclick = clear;
      const cb2 = $('#m-clear2'); if (cb2) cb2.onclick = clear;
      if (spy) spy.disconnect();
      const sections = $$('[data-menu-section]', app);
      if (sections.length && 'IntersectionObserver' in window) {
        spy = new IntersectionObserver(entries => {
          for (const e of entries) if (e.isIntersecting) { activeCat = e.target.dataset.menuSection; paintChips(); }
        }, { rootMargin: '-30% 0px -55% 0px' });
        sections.forEach(s => spy.observe(s));
      }
      if (scrollToCat && activeCat) {
        const el = document.getElementById('menu-cat-' + activeCat);
        if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    } catch (e) { $('#m-results').innerHTML = `<div class="empty error-box"><div class="ic">⚠️</div><h3>${esc(friendlyError(e))}</h3></div>`; }
  };
  bindSearchSuggest($('#m-search'), catId => { activeCat = catId; paintChips(); load(true); });
  $('#m-search').oninput = e => { q = e.target.value.trim(); clearTimeout(timer); timer = setTimeout(() => load(false), 350); };
  $('#m-sort').onchange = e => { sort = e.target.value; load(false); };
  $('#m-price').onchange = e => { priceMax = Number(e.target.value || 0); load(false); };
  const br = $('#m-branch'); if (br) br.onchange = e => { branch = e.target.value; load(false); };
  $('#m-sale').onclick = e => { sale = !sale; e.target.classList.toggle('active', sale); load(false); };
  const setFlag = (val, el) => {
    flag = flag === val ? '' : val;
    $('#m-best').classList.toggle('active', flag === 'bestseller');
    $('#m-new').classList.toggle('active', flag === 'new');
    load(false);
  };
  $$('[data-menu-tag]', app).forEach(b => b.onclick = () => {
    tag = tag === b.dataset.menuTag ? '' : b.dataset.menuTag;
    $$('[data-menu-tag]', app).forEach(x => x.classList.toggle('active', x.dataset.menuTag === tag));
    load(false);
  });
  $('#m-best').onclick = e => setFlag('bestseller', e.target);
  $('#m-new').onclick = e => setFlag('new', e.target);
  $$('#m-cats [data-cat]').forEach(b => b.onclick = () => {
    activeCat = b.dataset.cat; paintChips();
    if (!activeCat) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const el = document.getElementById('menu-cat-' + activeCat);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else load(true);
  });
  load(!!activeCat);
}

/* ===== Product details ===== */
async function viewProduct(app, id) {
  app.innerHTML = `<div class="container section">${skeletonGrid(2)}</div>`;
  let data;
  try { data = await api('/api/products/' + id); }
  catch (e) { app.innerHTML = `<div class="container section"><div class="empty"><div class="ic">😕</div><h3>${esc(friendlyError(e))}</h3><a class="btn" href="#/menu">${t('menu')}</a></div></div>`; return; }
  const p = data.product;
  try {
    const ids = JSON.parse(localStorage.getItem('recentProducts') || '[]').filter(x => x !== p.id);
    ids.unshift(p.id);
    localStorage.setItem('recentProducts', JSON.stringify(ids.slice(0, 8)));
  } catch {}
  const sizes = p.options.filter(o => o.kind === 'size');
  const extras = p.options.filter(o => o.kind === 'extra');
  const removable = String(p.removable_ar || '').split(/[،,]/).map(x => x.trim()).filter(Boolean);
  let qty = 1;
  const selectedSize = () => { const el = $('input[name=size]:checked', app); return el ? p.options.find(o => o.id === el.value) : null; };
  const selectedExtras = () => $$('input[name=extra]:checked', app).map(el => p.options.find(o => o.id === el.value)).filter(Boolean);
  const unitPrice = () => p.price + (selectedSize()?.price_delta || 0) + selectedExtras().reduce((s, o) => s + o.price_delta, 0);
  const refreshPrice = () => { const el = $('#p-final'); if (el) el.textContent = money(unitPrice() * qty); };
  app.innerHTML = `<div class="container section">
    <a href="#/menu" class="muted">← ${t('menu')}</a>
    <div class="grid grid-2 mt">
      <div class="product" style="align-self:start"><div class="ph" style="aspect-ratio:4/3">${imgTag(p.image, L(p, 'name'))}</div></div>
      <div>
        <h1 style="font-size:2rem">${esc(L(p, 'name'))}</h1>
        ${p.rating ? `<div><span class="stars">${stars(p.rating)}</span> <b>${p.rating}</b> <span class="muted">(${p.rating_count} ${t('rating_word')})</span></div>` : ''}
        <p class="muted">${esc(L(p, 'desc'))}</p>
        ${L(p, 'ingredients') ? `<p><b>${t('ingredients')}:</b> ${esc(L(p, 'ingredients'))}</p>` : ''}
        <div class="flex"><span class="price" style="font-size:1.6rem">${money(p.price)}</span>
        ${p.compare_price > p.price ? `<del class="muted">${money(p.compare_price)}</del><span class="tag sale">-${p.discount_percent}%</span>` : ''}
        <span class="chip">⏱️ ${p.prep_minutes} ${t('prep')}</span>
        ${p.track_stock ? `<span class="chip">${state.lang === 'ar' ? 'المتبقي' : 'Left'}: ${p.stock}</span>` : ''}</div>
        ${sizes.length ? `<h3 class="mt">${t('size')}</h3>${sizes.map((o, i) => `
          <label class="option-row ${i === 0 ? 'sel' : ''}"><span class="check"><input type="radio" name="size" value="${o.id}" ${o.is_default || i === 0 ? 'checked' : ''}> ${esc(L(o, 'name'))}</span>
          <b>${o.price_delta ? '+' + money(o.price_delta) : t('free')}</b></label>`).join('')}` : ''}
        ${extras.length ? `<h3 class="mt">${t('extras')}</h3>${extras.map(o => `
          <label class="option-row"><span class="check"><input type="checkbox" name="extra" value="${o.id}"> ${esc(L(o, 'name'))}</span>
          <b>+${money(o.price_delta)}</b></label>`).join('')}` : ''}
        ${removable.length ? `<h3 class="mt">${t('remove_ing')}</h3><div class="flex" id="p-removable">
          ${removable.map(r => `<button type="button" class="chip" data-remove="${esc(r)}">🚫 ${esc(r)}</button>`).join('')}</div>` : ''}
        <div class="field mt"><label>${t('special_notes')}</label><textarea class="input" id="p-notes" maxlength="500" placeholder="…"></textarea></div>
        <div class="spread">
          <span class="qty"><button id="p-dec">−</button><b id="p-qty">1</b><button id="p-inc">+</button></span>
          <div><span class="muted small">${t('final_price')}</span><div class="price" id="p-final" style="font-size:1.5rem"></div></div>
        </div>
        <div class="flex mt">
          <button class="btn" id="p-add" style="flex:1" ${p.track_stock && p.stock <= 0 ? 'disabled' : ''}>🛒 ${t('add_cart')}</button>
          <button class="btn dark" id="p-buy" style="flex:1" ${p.track_stock && p.stock <= 0 ? 'disabled' : ''}>⚡ ${t('buy_now')}</button>
          <button class="icon-btn" id="p-fav" style="width:52px;height:52px" aria-label="${t('favorites')}">${state.favorites.has(p.id) ? '❤️' : '🤍'}</button>
          <button class="btn ghost" id="p-share">↗ ${ar() ? 'مشاركة' : 'Share'}</button>
        </div>
      </div>
    </div>
    ${data.reviews.length ? `<section class="section">${sectionHead('', t('reviews'))}
      <div class="grid grid-3">${data.reviews.map(r => `<div class="card review-card">
        <div class="who"><span class="avatar">${esc((r.user_name || '؟')[0])}</span><div><b>${esc(r.user_name)}</b>
        <div class="stars">${stars(r.rating)}</div></div></div><p>${esc(r.comment)}</p>
        <div class="small muted">${fmtDate(r.created_at)}</div></div>`).join('')}</div></section>` : ''}
    ${data.related.length ? `<section class="section">${sectionHead('', t('related'))}
      <div class="grid grid-3">${data.related.map(productCard).join('')}</div></section>` : ''}
  </div>`;
  bindProductCards(app, data.related, () => viewProduct(app, id));
  $$('input[name=size],input[name=extra]', app).forEach(el => el.onchange = () => {
    $$('.option-row', app).forEach(row => row.classList.toggle('sel', !!$('input:checked', row)));
    refreshPrice();
  });
  const removedSet = new Set();
  $$('#p-removable [data-remove]', app).forEach(b => b.onclick = () => {
    const v = b.dataset.remove;
    if (removedSet.has(v)) { removedSet.delete(v); b.classList.remove('active'); }
    else { removedSet.add(v); b.classList.add('active'); }
  });
  $('#p-inc').onclick = () => { qty = Math.min(99, qty + 1); $('#p-qty').textContent = qty; refreshPrice(); };
  $('#p-dec').onclick = () => { qty = Math.max(1, qty - 1); $('#p-qty').textContent = qty; refreshPrice(); };
  const buildItem = () => {
    const chosen = [selectedSize(), ...selectedExtras()].filter(Boolean);
    return { product_id: p.id, qty, option_ids: chosen.map(o => o.id), removed: [...removedSet].join('، '),
      notes: $('#p-notes').value.trim(), _name: L(p, 'name'), _image: p.image, _unit: unitPrice(),
      _options: chosen.map(o => L(o, 'name')) };
  };
  $('#p-add').onclick = () => addToCart(buildItem());
  $('#p-share').onclick = () => shareProduct(p);
  $('#p-buy').onclick = () => { addToCart(buildItem(), false); location.hash = '#/checkout'; };
  $('#p-fav').onclick = async e => {
    if (!state.user) { location.hash = '#/login'; return; }
    const r = await api('/api/account/favorites/' + p.id, { method: 'POST', body: {} });
    if (r.favorite) state.favorites.add(p.id); else state.favorites.delete(p.id);
    e.currentTarget.textContent = r.favorite ? '❤️' : '🤍';
  };
  refreshPrice();
}

/* ===== Cart page & checkout ===== */
function viewCart(app) {
  const render = () => {
    app.innerHTML = `<div class="container section" style="max-width:820px">
      ${sectionHead('', t('cart'))}
      <div class="card">${cartLinesHtml()}<div id="cart-extras"></div>
      ${state.cart.length ? `${minOrderProgressHtml()}<div class="totals mt"><div><span>${t('subtotal')}</span><b>${money(cartEstimate())}</b></div></div>
      <a class="btn block mt" href="#/checkout">${t('checkout')} ←</a>` : ''}</div></div>`;
    bindCartLines(app, render);
    loadCartExtras(app, render);
  };
  render();
}
async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file);
  });
}
async function viewCheckout(app) {
  if (!state.cart.length) { location.hash = '#/menu'; return; }
  const s = state.settings;
  let addresses = [];
  if (state.user) { try { addresses = (await api('/api/account/addresses')).addresses; } catch {} }
  const branch0 = state.branches.find(b => b.accepting_orders) || state.branches[0];
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem('checkoutDraft') || '{}'); } catch {}
  app.innerHTML = `<div class="container section">
    ${sectionHead('', t('checkout'))}
    ${!state.user ? `<div class="card mb">👋 ${t('guest_note')} — <a href="#/login" style="color:var(--primary);font-weight:800">${t('login')}</a> ${t('or')} <a href="#/register" style="color:var(--primary);font-weight:800">${t('register')}</a></div>` : ''}
    <div class="steps">
      <div class="step active">1️⃣ ${state.lang === 'ar' ? 'بياناتك والعنوان' : 'Your details'}</div>
      <div class="step active">2️⃣ ${t('payment')}</div>
      <div class="step active">3️⃣ ${state.lang === 'ar' ? 'المراجعة والتأكيد' : 'Review & confirm'}</div>
    </div>
    <form id="co-form"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));align-items:start">
      <div class="card">
        <h3>${state.lang === 'ar' ? 'بيانات العميل' : 'Customer details'}</h3>
        <div class="form-grid">
          <div class="field"><label>${t('name')} *</label><input class="input" name="customer_name" required value="${esc(state.user?.name || draft.customer_name || '')}"></div>
          <div class="field"><label>${t('phone')} *</label><input class="input" name="phone" required inputmode="tel" value="${esc(state.user?.phone || draft.phone || '')}" placeholder="01xxxxxxxxx"></div>
          <div class="field"><label>${t('email')}</label><input class="input" name="email" type="email" value="${esc(state.user?.email || draft.email || '')}"></div>
        </div>
        <h3 class="mt">${t('branch')}</h3>
        <div class="field"><select class="input" name="branch_id" id="co-branch">
          ${state.branches.map(b => `<option value="${b.id}" ${branch0 && b.id === branch0.id ? 'selected' : ''} ${!b.accepting_orders ? 'disabled' : ''}>
            ${esc(L(b, 'name'))}${!b.accepting_orders ? ' — ' + (state.lang === 'ar' ? 'لا يستقبل طلبات' : 'not accepting') : ''}</option>`).join('')}
        </select></div>
        <div class="flex mb" id="co-fulfillment">
          <button type="button" class="chip active" data-f="delivery">🛵 ${t('delivery')}</button>
          <button type="button" class="chip" data-f="pickup">🏪 ${t('pickup')}</button>
        </div>
        <div id="co-delivery-box">
          <div class="field" id="co-zone-wrap"><label>${t('zone')}</label><select class="input" name="zone_id" id="co-zone"></select></div>
          ${addresses.length ? `<div class="field"><label>${t('saved_address')}</label>
            <select class="input" id="co-saved"><option value="">— ${t('new_address')} —</option>
            ${addresses.map(a => `<option value="${a.id}">${esc(a.label)}: ${esc([a.city, a.area, a.street].filter(Boolean).join('، '))}</option>`).join('')}</select></div>` : ''}
          <div class="field"><label>${t('address')} *</label>
            <textarea class="input" name="address" id="co-address" placeholder="${state.lang === 'ar' ? 'المدينة، الحي، الشارع، المبنى، الدور، الشقة، علامة مميزة' : 'City, area, street, building, floor, apartment, landmark'}">${esc(draft.address || '')}</textarea></div>
          <div class="field"><label>🗺️ ${t('map_pick')}</label>
            <div id="co-map" style="height:240px;border-radius:14px;overflow:hidden;background:var(--surface2)"></div>
            <div class="flex mt"><button type="button" class="btn ghost sm" id="co-geo">📍 ${t('use_location')}</button>
            <span class="small muted" id="co-coords"></span></div>
          </div>
        </div>
        ${s.allow_scheduling ? `<div class="field"><label>🕐 ${t('scheduled')}</label>
          <select class="input" name="scheduled_at" id="co-slot"><option value="">${ar() ? 'في أقرب وقت' : 'As soon as possible'}</option></select>
          <div class="small muted">${ar() ? 'فترات كل نص ساعة في مواعيد العمل' : 'Half-hour slots within opening hours'}</div></div>` : ''}
        <div class="field"><label>${t('notes')}</label><textarea class="input" name="notes" maxlength="600">${esc(draft.notes || '')}</textarea></div>
        <p class="small muted">${state.lang === 'ar' ? 'بياناتك بتتحفظ على جهازك بس عشان متكتبهاش كل مرة.' : 'Your details are saved on this device only, so you do not retype them.'}</p>
      </div>
      <div class="checkout-summary">
        <div class="card mb"><h3>${t('payment')}</h3><div id="co-payments">
          ${state.paymentMethods.map((m, i) => `<label class="option-row ${i === 0 ? 'sel' : ''}">
            <span class="check"><input type="radio" name="payment_method" value="${esc(m.code)}" ${i === 0 ? 'checked' : ''}>
            ${m.type === 'cash' ? '💵' : m.type === 'wallet' ? '📱' : m.type === 'gateway' ? '💳' : '🏦'} ${esc(L(m, 'name'))}</span>
            ${m.fee ? `<b>+${money(m.fee)}</b>` : ''}</label>
            <div class="small muted mb" data-pay-inst="${esc(m.code)}" style="display:${i === 0 ? 'block' : 'none'}">${esc(L(m, 'instructions'))}</div>`).join('')}
          </div>
          <div class="field hidden" id="co-proof-wrap"><label>${t('upload_proof')} *</label>
            <input class="input" type="file" id="co-proof" accept="image/*"></div>
        </div>
        <div class="card">
          <h3>${t('order_details')}</h3>
          <div id="co-lines">${cartLinesHtml()}</div>
          <div class="flex mt"><input class="input" id="co-coupon" placeholder="🎟️ ${t('coupon')}" style="flex:1">
            <button type="button" class="btn ghost" id="co-coupon-btn">${t('apply')}</button></div>
          ${state.user && state.user.points > 0 ? `<label class="check mt"><input type="checkbox" id="co-points">
            ⭐ ${t('use_points')} (${state.user.points} ${t('points')} = ${money(state.user.points * Number(s.point_value_egp || 1))})</label>` : ''}
          ${state.user && Number(s.wallet_enabled ?? 1) && Number(state.user.wallet_balance || 0) > 0 ? `
          <div class="wallet-check mt"><label class="check"><input type="checkbox" id="co-wallet">
            👛 ${ar() ? 'استخدم رصيد محفظتي' : 'Use my wallet balance'} (${money(state.user.wallet_balance)})</label>
            <div class="flex mt" id="co-wallet-amount-wrap" style="display:none">
              <input class="input" type="number" id="co-wallet-amount" min="0" step="0.01"
                value="${Number(state.user.wallet_balance || 0)}" style="max-width:160px"
                aria-label="${ar() ? 'المبلغ من المحفظة' : 'Wallet amount'}">
              <span class="small muted">${ar() ? 'تقدر تستخدم جزء أو الكل' : 'Use part or all of it'}</span></div></div>` : ''}
          ${state.happyHour?.active ? `<div class="happy-note mt">🕐 ${t('happy_hour')} ${ar() ? 'شغالة دلوقتي' : 'is on now'}${state.happyHour.ends_at ? ` · <span data-countdown="${esc(state.happyHour.ends_at)}"></span>` : ''}</div>` : ''}
          <div class="totals mt" id="co-totals"><div class="spinner" style="margin:1rem auto"></div></div>
          <div class="grid mt" style="gap:.6rem">
            <button type="submit" class="btn block" id="co-submit-web">✅ ${t('website_order')}</button>
            ${s.whatsapp ? `<button type="button" class="btn success block" id="co-submit-wa">💬 ${t('whatsapp_order')}</button>` : ''}
          </div>
          <p class="small muted center mt">${state.lang === 'ar'
            ? 'طلب واتساب يُسجَّل في النظام بحالة «جديد» ولا يُعد مؤكدًا إلا بعد رد المطعم عليك.'
            : 'WhatsApp orders are recorded as “new” and confirmed only after the restaurant replies.'}</p>
        </div>
      </div>
    </div></form>
  </div>`;
  let fulfillment = 'delivery', lat = '', lng = '', proofFile = '', couponApplied = '';
  const saveDraft = () => {
    const f = $('#co-form'); if (!f) return;
    localStorage.setItem('checkoutDraft', JSON.stringify({
      customer_name: f.customer_name.value, phone: f.phone.value, email: f.email.value,
      address: $('#co-address')?.value || '', notes: f.notes.value,
    }));
  };
  const form = $('#co-form');
  const branchSelect = $('#co-branch'), zoneSelect = $('#co-zone');
  const fillZones = () => {
    const b = state.branches.find(x => x.id === branchSelect.value);
    const zones = b?.zones || [];
    $('#co-zone-wrap').style.display = zones.length && fulfillment === 'delivery' ? '' : 'none';
    zoneSelect.innerHTML = `<option value="">— ${t('choose_zone')} —</option>` +
      zones.map(z => `<option value="${z.id}">${esc(L(z, 'name'))} (${money(z.fee)})</option>`).join('');
  };
  const payload = channel => ({
    customer_name: form.customer_name.value.trim(), phone: form.phone.value.trim(), email: form.email.value.trim(),
    branch_id: branchSelect.value, zone_id: zoneSelect.value || '', fulfillment,
    address: $('#co-address')?.value.trim() || '', lat, lng,
    scheduled_at: form.scheduled_at?.value || '', notes: form.notes.value.trim(),
    items: state.cart, coupon_code: couponApplied,
    payment_method: form.querySelector('input[name=payment_method]:checked')?.value,
    payment_proof: proofFile, channel,
    points_to_use: $('#co-points')?.checked ? state.user.points : 0,
    wallet_amount: $('#co-wallet')?.checked ? Number($('#co-wallet-amount')?.value || 0) : 0,
  });
  let quoteTimer;
  const refreshQuote = async () => {
    try {
      const q = await api('/api/checkout/quote', { method: 'POST', body: payload('web') });
      $('#co-totals').innerHTML = `
        <div><span>${t('subtotal')}</span><b>${money(q.subtotal)}</b></div>
        ${q.discount ? `<div><span>🎟️ ${t('discount')}</span><b style="color:var(--success)">-${money(q.discount)}</b></div>` : ''}
        ${q.happy_discount ? `<div><span>🕐 ${t('happy_hour')}</span><b style="color:var(--success)">-${money(q.happy_discount)}</b></div>` : ''}
        ${q.points_discount ? `<div><span>⭐ ${t('points_discount')}</span><b style="color:var(--success)">-${money(q.points_discount)}</b></div>` : ''}
        <div><span>🛵 ${t('delivery_fee')}</span><b>${q.delivery_fee ? money(q.delivery_fee) : t('free')}</b></div>
        ${q.tax ? `<div><span>${t('tax')}</span><b>${money(q.tax)}</b></div>` : ''}
        ${q.payment_fee ? `<div><span>${t('payment_fee')}</span><b>${money(q.payment_fee)}</b></div>` : ''}
        <div class="grand"><span>${t('grand_total')}</span><span>${money(q.total)}</span></div>
        ${q.wallet_used ? `<div><span>👛 ${ar() ? 'من المحفظة' : 'From wallet'}</span><b>-${money(q.wallet_used)}</b></div>
        <div class="grand due"><span>${ar() ? 'المتبقي للدفع' : 'Still due'}</span><span>${money(q.due_amount)}</span></div>` : ''}`;
    } catch (e) {
      $('#co-totals').innerHTML = `<p style="color:var(--danger);font-weight:700">${esc(friendlyError(e))}</p>`;
    }
  };
  const scheduleQuote = () => { clearTimeout(quoteTimer); quoteTimer = setTimeout(refreshQuote, 250); };
  const renderCoLines = () => { $('#co-lines').innerHTML = cartLinesHtml(); bindCartLines($('#co-lines'), renderCoLines); scheduleQuote(); if (!state.cart.length) location.hash = '#/menu'; };
  bindCartLines($('#co-lines'), renderCoLines);
  $$('#co-fulfillment [data-f]').forEach(b => b.onclick = () => {
    fulfillment = b.dataset.f;
    $$('#co-fulfillment .chip').forEach(c => c.classList.toggle('active', c === b));
    $('#co-delivery-box').style.display = fulfillment === 'delivery' ? '' : 'none';
    fillZones(); scheduleQuote();
  });
  branchSelect.onchange = () => { fillZones(); scheduleQuote(); };
  zoneSelect.onchange = scheduleQuote;
  const saved = $('#co-saved');
  if (saved) saved.onchange = () => {
    const a = addresses.find(x => x.id === saved.value);
    if (a) { $('#co-address').value = [a.city, a.area, a.street, a.building, a.floor, a.apartment, a.landmark].filter(Boolean).join('، ');
      lat = a.lat || ''; lng = a.lng || ''; }
  };
  $$('input[name=payment_method]', form).forEach(r => r.onchange = () => {
    $$('#co-payments .option-row').forEach(row => row.classList.toggle('sel', !!$('input:checked', row)));
    $$('[data-pay-inst]').forEach(el => el.style.display = el.dataset.payInst === r.value ? 'block' : 'none');
    const m = state.paymentMethods.find(x => x.code === r.value);
    $('#co-proof-wrap').classList.toggle('hidden', !(m && m.requires_proof));
    scheduleQuote();
  });
  $('#co-proof').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = await fileToDataUrl(file);
      const r = await api('/api/upload', { method: 'POST', body: { data, private: true } });
      proofFile = r.file; toast('✅ ' + t('proof'), 'success');
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
  $('#co-coupon-btn').onclick = async () => {
    couponApplied = $('#co-coupon').value.trim().toUpperCase();
    if (couponApplied) localStorage.setItem('appliedCoupon', couponApplied); else localStorage.removeItem('appliedCoupon');
    await refreshQuote();
    if (!$('#co-totals').textContent.includes('🎟️') && couponApplied) { /* error shown in totals */ }
    else if (couponApplied) toast('🎟️ ✓', 'success');
  };
  const pts = $('#co-points'); if (pts) pts.onchange = scheduleQuote;
  const walletCheck = $('#co-wallet');
  if (walletCheck) walletCheck.onchange = () => {
    $('#co-wallet-amount-wrap').style.display = walletCheck.checked ? '' : 'none';
    scheduleQuote();
  };
  const walletAmount = $('#co-wallet-amount');
  if (walletAmount) walletAmount.oninput = scheduleQuote;
  startCountdowns(app);
  /* Map picker (Leaflet + OpenStreetMap) */
  const setCoords = (la, ln) => { lat = la; lng = ln; $('#co-coords').textContent = Number(la).toFixed(5) + ', ' + Number(ln).toFixed(5); };
  /* NOTE: the translation helper above is also called `L`, so Leaflet must be
     reached through window.L — bare `L.map` is the helper, not the map. */
  const Leaflet = window.L;
  const mapUnavailable = () => {
    const el = $('#co-map');
    if (el) el.innerHTML = `<div class="empty map-empty">🗺️ ${state.lang === 'ar' ? 'الخريطة غير متاحة حاليًا، اكتب العنوان بالتفصيل' : 'Map unavailable, please write your address in detail'}</div>`;
    const geo = $('#co-geo');
    if (geo) geo.onclick = () => navigator.geolocation?.getCurrentPosition(pos => {
      setCoords(pos.coords.latitude, pos.coords.longitude);
      toast(state.lang === 'ar' ? 'تم تحديد موقعك' : 'Location set', 'success');
    }, () => toast(state.lang === 'ar' ? 'تعذر تحديد موقعك' : 'Could not get your location', 'error'));
  };
  if (Leaflet && typeof Leaflet.map === 'function') {
    try {
      const startLat = Number(s.map_lat) || 30.0444, startLng = Number(s.map_lng) || 31.2357;
      const map = Leaflet.map('co-map').setView([startLat, startLng], 12);
      Leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
      let marker = null;
      map.on('click', e => {
        if (marker) marker.setLatLng(e.latlng); else marker = Leaflet.marker(e.latlng).addTo(map);
        setCoords(e.latlng.lat, e.latlng.lng);
      });
      $('#co-geo').onclick = () => navigator.geolocation?.getCurrentPosition(pos => {
        const { latitude, longitude } = pos.coords;
        map.setView([latitude, longitude], 16);
        if (marker) marker.setLatLng([latitude, longitude]); else marker = Leaflet.marker([latitude, longitude]).addTo(map);
        setCoords(latitude, longitude);
      }, () => toast(state.lang === 'ar' ? 'تعذر تحديد موقعك' : 'Could not get your location', 'error'));
      setTimeout(() => map.invalidateSize(), 60);
    } catch { mapUnavailable(); }
  } else {
    mapUnavailable();
  }
  const submit = async (channel, btn) => {
    if (!form.reportValidity()) return;
    busy(btn);
    try {
      const r = await api('/api/orders', { method: 'POST', body: payload(channel) });
      state.cart = []; saveCart(false);
      if (state.user) { try { state.user = (await api('/api/auth/me')).user; } catch {} }
      localStorage.removeItem('checkoutDraft');
      localStorage.removeItem('appliedCoupon');
      localStorage.setItem('lastOrder', JSON.stringify({ code: r.order.code, phone: r.order.phone, total: r.order.total, at: r.order.created_at }));
      if (r.whatsapp_url) window.open(r.whatsapp_url, '_blank');
      app.innerHTML = `<div class="container section" style="max-width:640px"><div class="card center">
        <div style="font-size:4rem">🎉</div><h2>${t('order_success')}</h2>
        <p>${esc(r.message)}</p>
        <p>${t('order_code')}: <b style="font-size:1.3rem">${esc(r.order.code)}</b></p>
        <p>${t('grand_total')}: <b class="price">${money(r.order.total)}</b>
        ${r.order.wallet_used ? `<br>👛 ${ar() ? 'من المحفظة' : 'From wallet'}: ${money(r.order.wallet_used)} · ${ar() ? 'المتبقي' : 'Due'}: <b>${money(r.order.due_amount ?? Math.max(0, r.order.total - r.order.wallet_used))}</b>` : ''}</p>
        ${deliveryCodeHtml(r.order)}
        <div class="flex" style="justify-content:center">
          <a class="btn" href="#/track?code=${esc(r.order.code)}&phone=${encodeURIComponent(r.order.phone)}">📦 ${t('track_order')}</a>
          ${r.whatsapp_url ? `<a class="btn success" target="_blank" rel="noopener" href="${esc(r.whatsapp_url)}">💬 WhatsApp</a>` : ''}
          <a class="btn ghost" href="#/menu">${t('continue')}</a>
        </div></div></div>`;
      window.scrollTo(0, 0);
    } catch (e) { toast(friendlyError(e), 'error'); busy(btn, false); }
  };
  form.onsubmit = e => { e.preventDefault(); submit('web', $('#co-submit-web')); };
  const waBtn = $('#co-submit-wa');
  if (waBtn) waBtn.onclick = () => submit('whatsapp', waBtn);
  form.addEventListener('input', saveDraft);
  const slotSel = $('#co-slot');
  if (slotSel) {
    const openM = (() => { const m = String(s.open_time || '11:00').match(/^(\d+):(\d+)$/); return m ? +m[1] * 60 + +m[2] : 660; })();
    const closeM = (() => { const m = String(s.close_time || '00:00').match(/^(\d+):(\d+)$/); return m ? +m[1] * 60 + +m[2] : 0; })();
    const inHours = d => { const cur = d.getHours() * 60 + d.getMinutes();
      return openM === closeM || (closeM > openM ? (cur >= openM && cur < closeM) : (cur >= openM || cur < closeM)); };
    let cursor = new Date(Date.now() + 45 * 60e3);
    cursor.setMinutes(Math.ceil(cursor.getMinutes() / 30) * 30, 0, 0);
    let added = 0;
    for (let i = 0; i < 160 && added < 28; i++) {
      if (inHours(cursor)) {
        const sameDay = cursor.toDateString() === new Date().toDateString();
        const tomorrow = cursor.toDateString() === new Date(Date.now() + 86400e3).toDateString();
        const day = sameDay ? (ar() ? 'النهاردة' : 'Today') : tomorrow ? (ar() ? 'بكرة' : 'Tomorrow')
          : cursor.toLocaleDateString(ar() ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
        const time = cursor.toLocaleTimeString(ar() ? 'ar-EG' : 'en-GB', { hour: 'numeric', minute: '2-digit' });
        slotSel.insertAdjacentHTML('beforeend', `<option value="${cursor.toISOString()}">${day} · ${time}</option>`);
        added++;
      }
      cursor = new Date(cursor.getTime() + 30 * 60e3);
    }
  }
  const savedCoupon = localStorage.getItem('appliedCoupon') || '';
  if (savedCoupon) { couponApplied = savedCoupon; const ci = $('#co-coupon'); if (ci) ci.value = savedCoupon; }
  fillZones();
  refreshQuote();
}

/* ===== Tracking & invoice ===== */
const STATUS_FLOW = ['new', 'reviewing', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
const STATUS_LABEL = {
  ar: { new: 'جديد', reviewing: 'قيد المراجعة', confirmed: 'تم التأكيد', preparing: 'قيد التحضير', ready: 'جاهز للاستلام', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' },
  en: { new: 'New', reviewing: 'Reviewing', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready for pickup', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' },
};
const statusPill = st => `<span class="status-pill st-${st}">${STATUS_LABEL[state.lang][st] || st}</span>`;
function orderItemsHtml(o) {
  return o.items.map(i => `<div class="spread" style="padding:.45rem 0;border-bottom:1px dashed var(--border)">
    <div><b>${esc(state.lang === 'ar' ? i.name_ar : (i.name_en || i.name_ar))}</b> × ${i.qty}
    ${i.options?.length ? `<div class="small muted">${esc(i.options.map(x => state.lang === 'ar' ? x.name_ar : (x.name_en || x.name_ar)).join('، '))}</div>` : ''}
    ${i.removed ? `<div class="small muted">${state.lang === 'ar' ? 'بدون' : 'Without'}: ${esc(i.removed)}</div>` : ''}
    ${i.notes ? `<div class="small muted">📝 ${esc(i.notes)}</div>` : ''}</div>
    <b>${money(i.line_total)}</b></div>`).join('');
}
function orderTotalsHtml(o) {
  return `<div class="totals mt">
    <div><span>${t('subtotal')}</span><b>${money(o.subtotal)}</b></div>
    ${o.discount ? `<div><span>🎟️ ${t('discount')} (${esc(o.coupon_code)})</span><b>-${money(o.discount)}</b></div>` : ''}
    ${o.happy_discount ? `<div><span>🕐 ${t('happy_hour')}</span><b>-${money(o.happy_discount)}</b></div>` : ''}
    ${o.points_discount ? `<div><span>⭐ ${t('points_discount')}</span><b>-${money(o.points_discount)}</b></div>` : ''}
    <div><span>🛵 ${t('delivery_fee')}</span><b>${o.delivery_fee ? money(o.delivery_fee) : t('free')}</b></div>
    ${o.tax ? `<div><span>${t('tax')}</span><b>${money(o.tax)}</b></div>` : ''}
    ${o.payment_fee ? `<div><span>${t('payment_fee')}</span><b>${money(o.payment_fee)}</b></div>` : ''}
    <div class="grand"><span>${t('grand_total')}</span><span>${money(o.total)}</span></div>
    ${o.wallet_used ? `<div><span>👛 ${ar() ? 'من المحفظة' : 'From wallet'}</span><b>-${money(o.wallet_used)}</b></div>` : ''}
    ${o.refunded_amount ? `<div><span>↩️ ${ar() ? 'مسترد' : 'Refunded'}</span><b>${money(o.refunded_amount)}</b></div>` : ''}
    ${o.due_amount != null && o.due_amount > 0 && o.status !== 'cancelled' ? `<div><span>${ar() ? 'المتبقي للدفع' : 'Still due'}</span><b>${money(o.due_amount)}</b></div>` : ''}
    <div><span>${t('payment')} — ${t('status')}</span><b>${esc(payStatusLabel(o.payment_status))}</b></div></div>`;
}
function invoiceHtml(o) {
  const s = state.settings;
  return `<div class="invoice print-area">
    <div class="spread"><div><h2 style="margin:0">${esc(S('restaurant_name'))}</h2>
    <div class="small">${esc(S('address'))} ${s.phone ? '· ' + esc(s.phone) : ''}</div></div>
    <div style="text-align:end"><b>${t('invoice')}: ${esc(o.invoice_no)}</b>
    <div class="small">${t('order_code')}: ${esc(o.code)}</div><div class="small">${fmtDate(o.created_at)}</div></div></div>
    <hr><p><b>${t('name')}:</b> ${esc(o.customer_name)} · <b>${t('phone')}:</b> ${esc(o.phone)}<br>
    <b>${o.fulfillment === 'delivery' ? t('address') : t('pickup')}:</b> ${esc(o.address || (state.lang === 'ar' ? o.branch_name_ar : o.branch_name_en))}
    <br><b>${t('payment')}:</b> ${esc(state.lang === 'ar' ? o.payment_name_ar : o.payment_name_en)} — ${esc(payStatusLabel(o.payment_status))}</p>
    ${orderItemsHtml(o)}${orderTotalsHtml(o)}
    <p class="center small" style="margin-top:1rem">${state.lang === 'ar' ? 'شكرًا لطلبك منا، بالهناء والشفاء 🍽️' : 'Thank you for ordering, enjoy your meal 🍽️'}</p>
  </div>`;
}
function showInvoice(o) {
  const box = openModal(invoiceHtml(o) + `<div class="flex mt" style="justify-content:flex-end">
    <button class="btn ghost" data-close>${t('cancel')}</button>
    <button class="btn" onclick="window.print()">🖨️ ${t('print')} / PDF</button></div>`, true);
  $$('[data-close]', box).forEach(el => el.onclick = closeModal);
}
async function viewTrack(app, params) {
  app.innerHTML = `<div class="container section" style="max-width:760px">
    ${sectionHead('', t('track'))}
    <form class="card" id="track-form"><div class="form-grid">
      <div class="field"><label>${t('order_code')}</label><input class="input" name="code" required value="${esc(params.code || lastOrder()?.code || '')}" placeholder="R-20261227-1234"></div>
      <div class="field"><label>${t('phone')}</label><input class="input" name="phone" required value="${esc(params.phone || state.user?.phone || lastOrder()?.phone || '')}"></div>
    </div><button class="btn block">${t('track_btn')}</button></form>
    <div id="track-result" class="mt"></div></div>`;
  const load = async (code, phone) => {
    const box = $('#track-result');
    box.innerHTML = '<div class="spinner"></div>';
    try {
      const { order: o } = await api('/api/orders/track?code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent(phone));
      const idx = STATUS_FLOW.indexOf(o.status);
      const flow = STATUS_FLOW.filter(st => o.fulfillment === 'delivery' || st !== 'out_for_delivery');
      const progressPct = o.status === 'cancelled' ? 0 : Math.round(idx / Math.max(1, STATUS_FLOW.length - 1) * 100);
      box.innerHTML = `<div class="card">
        <div class="spread"><h3 style="margin:0">${esc(o.code)}</h3>${statusPill(o.status)}</div>
        <p class="muted small">${fmtDate(o.created_at)} · ${esc(state.lang === 'ar' ? o.branch_name_ar : o.branch_name_en)} ·
        ${o.fulfillment === 'delivery' ? '🛵 ' + t('delivery') : '🏪 ' + t('pickup')}</p>
        ${o.status === 'cancelled' ? `<p style="color:var(--danger);font-weight:700">${t('cancelled')}${o.cancel_reason ? ': ' + esc(o.cancel_reason) : ''}</p>` : `
        <div class="track-progress" aria-hidden="true"><span style="width:${progressPct}%"></span></div>
        <div class="track-steps">${flow.map(st => `<span class="${STATUS_FLOW.indexOf(st) <= idx ? 'done' : ''} ${st === o.status ? 'current' : ''}">${STATUS_LABEL[state.lang][st]}</span>`).join('')}</div>
        <div class="timeline">${flow.map(st => {
          const done = STATUS_FLOW.indexOf(st) <= idx;
          const hist = o.history.find(h => h.status === st);
          return `<div class="ev ${done ? 'done' : ''}"><b>${STATUS_LABEL[state.lang][st]}</b>
            ${hist ? `<span class="small muted">— ${fmtDate(hist.created_at)}${hist.note ? ' · ' + esc(hist.note) : ''}</span>` : ''}</div>`;
        }).join('')}</div>`}
        ${deliveryCodeHtml(o)}<h4 class="mt">${t('order_details')}</h4>${orderItemsHtml(o)}${orderTotalsHtml(o)}
        <div class="flex mt"><button class="btn ghost sm" id="trk-refresh">↻ ${state.lang === 'ar' ? 'تحديث الحالة' : 'Refresh status'}</button>
        <span class="small muted" id="trk-updated">${state.lang === 'ar' ? 'آخر تحديث' : 'Updated'}: ${new Date().toLocaleTimeString(state.lang === 'ar' ? 'ar-EG' : 'en-GB')}</span>
        <button class="btn ghost sm" id="trk-invoice">🧾 ${t('invoice')}</button>
        ${state.user && o.user_id === state.user.id ? `<button class="btn sm" id="trk-reorder">🔁 ${t('reorder')}</button>` : ''}</div>
      </div>`;
      $('#trk-invoice').onclick = () => showInvoice(o);
      $('#trk-refresh').onclick = () => load(code, phone);
      clearInterval(viewTrack.timer);
      if (!['delivered', 'cancelled'].includes(o.status)) {
        viewTrack.timer = setInterval(() => {
          if (!location.hash.startsWith('#/track') || document.hidden) { clearInterval(viewTrack.timer); return; }
          load(code, phone);
        }, 20000);
      }
      const ro = $('#trk-reorder');
      if (ro) ro.onclick = async () => {
        const { items } = await api('/api/orders/' + o.id + '/reorder', { method: 'POST', body: {} });
        await hydrateCartItems(items);
        toast(t('added'), 'success'); openCartDrawer();
      };
    } catch (e) { box.innerHTML = `<div class="card center" style="color:var(--danger);font-weight:700">${esc(friendlyError(e))}</div>`; }
  };
  $('#track-form').onsubmit = e => { e.preventDefault(); const f = formData(e.target); load(f.code.trim(), f.phone.trim()); };
  const autoCode = params.code || lastOrder()?.code;
  const autoPhone = params.phone || state.user?.phone || lastOrder()?.phone;
  if (autoCode && autoPhone) load(autoCode, autoPhone);
}
async function hydrateCartItems(items) {
  for (const it of items) {
    try {
      const { product: p } = await api('/api/products/' + it.product_id);
      const chosen = p.options.filter(o => it.option_ids.includes(o.id));
      it._name = L(p, 'name'); it._image = p.image;
      it._unit = p.price + chosen.reduce((s, o) => s + o.price_delta, 0);
      it._options = chosen.map(o => L(o, 'name'));
    } catch { continue; }
    const found = state.cart.find(i => cartKey(i) === cartKey(it));
    if (found) found.qty += it.qty; else state.cart.push(it);
  }
  saveCart();
}

/* ===== Auth ===== */
function authCard(title, inner) {
  return `<div class="auth-wrap"><div class="card">
    <div class="center"><div style="font-size:2.6rem">🍽️</div><h2>${title}</h2>
    <p class="muted">${esc(S('restaurant_name'))}</p></div>${inner}</div></div>`;
}
async function afterAuth(user) {
  state.user = user;
  await loadFavorites();
  await mergeServerCart();
  renderShell();
  toast(t('welcome_back') + '، ' + user.name + ' 👋', 'success');
  location.hash = isStaffUser() ? '#/admin' : '#/account';
}
async function loadFavorites() {
  state.favorites = new Set();
  if (!state.user) return;
  try { const { products } = await api('/api/account/favorites'); products.forEach(p => state.favorites.add(p.id)); } catch {}
}
function viewLogin(app) {
  const caps = state.boot.capabilities;
  app.innerHTML = authCard(t('login'), `
    <form id="login-form">
      <div class="field"><label>${t('email')} / ${t('phone')}</label><input class="input" name="identifier" required autocomplete="username"></div>
      <div class="field"><label>${t('password')}</label><input class="input" name="password" type="password" required autocomplete="current-password"></div>
      <button class="btn block">${t('login')}</button>
      <div class="spread mt"><a href="#/forgot" style="color:var(--primary);font-weight:700">${t('forgot')}</a>
      <span>${t('no_account')} <a href="#/register" style="color:var(--primary);font-weight:800">${t('register')}</a></span></div>
    </form>
    ${caps.sms ? `<hr class="mt mb"><h4>📱 ${t('phone_login')}</h4>
    <form id="otp-form"><div class="field"><label>${t('phone')}</label><input class="input" name="phone" required></div>
    <div class="field hidden" id="otp-code-wrap"><label>${t('code')}</label><input class="input" name="code" inputmode="numeric"></div>
    <button class="btn ghost block" id="otp-btn">${t('send_code')}</button></form>` : ''}`);
  $('#login-form').onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    try { const r = await api('/api/auth/login', { method: 'POST', body: formData(e.target) }); afterAuth(r.user); }
    catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
  const otp = $('#otp-form');
  if (otp) {
    let sent = false;
    otp.onsubmit = async e => {
      e.preventDefault(); const f = formData(otp); const btn = $('#otp-btn'); busy(btn);
      try {
        if (!sent) {
          await api('/api/auth/phone/request', { method: 'POST', body: { phone: f.phone } });
          sent = true; $('#otp-code-wrap').classList.remove('hidden'); btn.textContent = t('verify'); busy(btn, false);
          toast('📱 ✓', 'success');
        } else {
          const r = await api('/api/auth/phone/verify', { method: 'POST', body: { phone: f.phone, code: f.code } });
          afterAuth(r.user);
        }
      } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
    };
  }
}
function viewRegister(app, params = {}) {
  app.innerHTML = authCard(t('register'), `
    <form id="reg-form">
      <div class="field"><label>${t('name')} *</label><input class="input" name="name" required autocomplete="name"></div>
      <div class="field"><label>${t('email')} *</label><input class="input" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label>${t('phone')} *</label><input class="input" name="phone" required autocomplete="tel"></div>
      <div class="field"><label>${t('password')} *</label><input class="input" name="password" type="password" required minlength="8" autocomplete="new-password"></div>
      <div class="field"><label>${ar() ? 'كود إحالة صديق (اختياري)' : 'Friend referral code (optional)'}</label>
        <input class="input" name="referral_code" value="${esc(params.ref || '')}" autocomplete="off" placeholder="WXXXXXX">
        <small class="muted">${ar() ? 'لو صاحبك بعتلك كوده، اكتبه هنا وتكسبوا نقاط بعد أول طلب يوصلك.' : 'If a friend sent you their code, add it and you both earn points after your first delivered order.'}</small></div>
      <button class="btn block">${t('register')}</button>
      <p class="center mt">${t('have_account')} <a href="#/login" style="color:var(--primary);font-weight:800">${t('login')}</a></p>
    </form>`);
  $('#reg-form').onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    try {
      const r = await api('/api/auth/register', { method: 'POST', body: formData(e.target) });
      if (r.dev_verify_token) toast('DEV verify token: ' + r.dev_verify_token);
      afterAuth(r.user);
    } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
}
function viewForgot(app) {
  app.innerHTML = authCard(t('forgot'), `
    <form id="forgot-form"><div class="field"><label>${t('email')}</label>
    <input class="input" name="email" type="email" required></div>
    <button class="btn block">${t('send_reset')}</button></form>`);
  $('#forgot-form').onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    try {
      const r = await api('/api/auth/forgot', { method: 'POST', body: formData(e.target) });
      toast(r.message, 'success');
      if (r.dev_reset_token) location.hash = '#/reset?token=' + r.dev_reset_token;
    } catch (err) { toast(friendlyError(err), 'error'); }
    busy(btn, false);
  };
}
function viewReset(app, params) {
  app.innerHTML = authCard(t('reset_password'), `
    <form id="reset-form"><div class="field"><label>${t('new_password')}</label>
    <input class="input" name="password" type="password" required minlength="8"></div>
    <button class="btn block">${t('save')}</button></form>`);
  $('#reset-form').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/auth/reset', { method: 'POST', body: { token: params.token, password: formData(e.target).password } });
      toast(t('saved') + ' ✓', 'success'); location.hash = '#/login';
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
}
async function viewVerify(app, params) {
  app.innerHTML = `<div class="container section"><div class="spinner"></div></div>`;
  try {
    await api('/api/auth/verify-email', { method: 'POST', body: { token: params.token } });
    app.innerHTML = `<div class="container section center"><div style="font-size:4rem">✅</div>
      <h2>${t('verify_email')} ✓</h2><a class="btn" href="#/account">${t('account')}</a></div>`;
    if (state.user) state.user.email_verified = true;
  } catch (e) {
    app.innerHTML = `<div class="container section center"><div style="font-size:4rem">⚠️</div><h2>${esc(friendlyError(e))}</h2>
      <a class="btn" href="#/login">${t('login')}</a></div>`;
  }
}

/* ===== Account ===== */
async function viewAccount(app, params) {
  if (!state.user) { location.hash = '#/login'; return; }
  const tab = params.tab || 'profile';
  const tabs = [['profile', '👤 ' + t('profile')], ['orders', '📦 ' + t('my_orders')], ['bookings', '🪑 ' + t('bookings')],
    ['wallet', '👛 ' + t('wallet')], ['referral', '🎁 ' + t('referral')], ['favorites', '❤️ ' + t('favorites')],
    ['addresses', '📍 ' + t('addresses')], ['notifications', '🔔 ' + t('notifications')]];
  app.innerHTML = `<div class="container section">
    <div class="spread mb"><div class="flex"><span class="avatar" style="width:58px;height:58px;font-size:1.4rem">${esc(state.user.name[0] || '؟')}</span>
      <div><h2 style="margin:0">${esc(state.user.name)}</h2>
      <div class="muted small">${esc(state.user.email || '')} · ${esc(state.user.phone || '')} · ⭐ ${state.user.points} ${t('points')} · 👛 ${money(state.user.wallet_balance || 0)}</div></div></div>
      <div class="flex">${isStaffUser() ? `<a class="btn sm" href="#/admin">⚙️ ${t('admin')}</a>` : ''}
      <button class="btn ghost sm" id="logout-btn">🚪 ${t('logout')}</button></div></div>
    ${state.user.email && !state.user.email_verified ? `<div class="card mb spread">
      <span>✉️ ${state.lang === 'ar' ? 'بريدك غير مؤكد بعد' : 'Your email is not verified yet'}</span>
      <button class="btn ghost sm" id="resend-verify">${t('resend_verify')}</button></div>` : ''}
    <div class="tabs">${tabs.map(([k, label]) => `<a class="chip ${tab === k ? 'active' : ''}" href="#/account?tab=${k}">${label}</a>`).join('')}</div>
    <div id="account-body"><div class="spinner"></div></div>
  </div>`;
  $('#logout-btn').onclick = async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    state.user = null; state.favorites = new Set(); renderShell(); location.hash = '#/';
  };
  const rv = $('#resend-verify');
  if (rv) rv.onclick = async () => {
    try { const r = await api('/api/auth/resend-verification', { method: 'POST', body: {} });
      toast(r.email_sent ? '✉️ ✓' : (state.lang === 'ar' ? 'خدمة البريد غير مفعّلة على الخادم بعد' : 'Email service is not configured on the server yet'), r.email_sent ? 'success' : 'error');
      if (r.dev_verify_token) location.hash = '#/verify?token=' + r.dev_verify_token;
    } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const body = $('#account-body');
  if (tab === 'profile') {
    body.innerHTML = (pointsHtml() ? `<div class="card mb">${pointsHtml()}
      <div class="small muted">${ar() ? 'استبدل نقاطك من صفحة إتمام الطلب.' : 'Redeem points at checkout.'}</div></div>` : '') + `<div class="grid grid-2">
      <form class="card" id="profile-form"><h3>👤 ${t('profile')}</h3>
        <div class="field"><label>${t('name')}</label><input class="input" name="name" value="${esc(state.user.name)}" required></div>
        <div class="field"><label>${t('email')}</label><input class="input" name="email" type="email" value="${esc(state.user.email || '')}"></div>
        <div class="field"><label>${t('phone')}</label><input class="input" name="phone" value="${esc(state.user.phone || '')}"></div>
        <button class="btn">${t('save')}</button></form>
      <div>
        <form class="card mb" id="password-form"><h3>🔐 ${t('change_password')}</h3>
          <div class="field"><label>${t('current_password')}</label><input class="input" name="current" type="password" required></div>
          <div class="field"><label>${t('new_password')}</label><input class="input" name="next" type="password" required minlength="8"></div>
          <button class="btn ghost">${t('save')}</button></form>
        ${!isStaffUser() ? `<div class="card"><h3 style="color:var(--danger)">⚠️ ${t('delete_account')}</h3>
          <p class="muted small">${state.lang === 'ar' ? 'سيُحذف حسابك وبياناتك الشخصية نهائيًا بعد إدخال كلمة المرور.' : 'Your account and personal data will be permanently deleted after entering your password.'}</p>
          <button class="btn danger sm" id="delete-account">${t('delete_account')}</button></div>` : ''}
      </div></div>`;
    $('#profile-form').onsubmit = async e => {
      e.preventDefault();
      try { const r = await api('/api/account/profile', { method: 'PUT', body: formData(e.target) });
        state.user = r.user; renderShell(); toast(t('saved') + ' ✓', 'success'); }
      catch (err) { toast(friendlyError(err), 'error'); }
    };
    $('#password-form').onsubmit = async e => {
      e.preventDefault();
      try { await api('/api/account/password', { method: 'POST', body: formData(e.target) });
        toast(t('saved') + ' ✓', 'success'); e.target.reset(); }
      catch (err) { toast(friendlyError(err), 'error'); }
    };
    const del = $('#delete-account');
    if (del) del.onclick = () => {
      const box = openModal(`<h3>${t('delete_account')}</h3>
        <div class="field"><label>${t('password')}</label><input class="input" type="password" id="del-pass"></div>
        <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
        <button class="btn danger" id="del-confirm">${t('yes_delete')}</button></div>`);
      $('[data-close]', box).onclick = closeModal;
      $('#del-confirm', box).onclick = async () => {
        try { await api('/api/account/delete', { method: 'POST', body: { password: $('#del-pass', box).value } });
          closeModal(); state.user = null; renderShell(); location.hash = '#/'; toast(t('removed'), 'success'); }
        catch (err) { toast(friendlyError(err), 'error'); }
      };
    };
  } else if (tab === 'orders') {
    const { orders } = await api('/api/account/orders');
    body.innerHTML = orders.length ? `<div class="grid grid-2">${orders.map(o => `
      <div class="card"><div class="spread"><b>${esc(o.code)}</b>${statusPill(o.status)}</div>
        <div class="muted small">${fmtDate(o.created_at)} · ${o.items.length} ${state.lang === 'ar' ? 'منتج' : 'items'}</div>
        ${deliveryCodeHtml(o)}${orderItemsHtml(o)}${orderTotalsHtml(o)}
        <div class="flex mt">
          <a class="btn ghost sm" href="#/track?code=${esc(o.code)}&phone=${encodeURIComponent(o.phone)}">📦 ${t('track')}</a>
          <button class="btn ghost sm" data-invoice="${o.id}">🧾 ${t('invoice')}</button>
          <button class="btn sm" data-reorder="${o.id}">🔁 ${t('reorder')}</button>
          ${o.status === 'delivered' ? o.items.map(i => `<button class="btn ghost sm" data-review="${o.id}|${i.product_id}|${esc(state.lang === 'ar' ? i.name_ar : i.name_en)}">⭐ ${t('review')}: ${esc(state.lang === 'ar' ? i.name_ar : i.name_en)}</button>`).join('') : ''}
        </div></div>`).join('')}</div>`
      : `<div class="empty"><div class="ic">📦</div><h3>${t('no_orders')}</h3><a class="btn" href="#/menu">${t('browse_menu')}</a></div>`;
    $$('[data-invoice]', body).forEach(b => b.onclick = () => showInvoice(orders.find(o => o.id === b.dataset.invoice)));
    $$('[data-reorder]', body).forEach(b => b.onclick = async () => {
      const { items } = await api('/api/orders/' + b.dataset.reorder + '/reorder', { method: 'POST', body: {} });
      await hydrateCartItems(items); toast(t('added'), 'success'); openCartDrawer();
    });
    $$('[data-review]', body).forEach(b => b.onclick = () => {
      const [orderId, productId, productName] = b.dataset.review.split('|');
      let rating = 5;
      const box = openModal(`<h3>⭐ ${t('review')}: ${esc(productName)}</h3>
        <div class="field"><label>${t('choose_rating')}</label>
        <div style="font-size:2rem;cursor:pointer" id="rv-stars">${[1, 2, 3, 4, 5].map(n => `<span data-star="${n}">★</span>`).join('')}</div></div>
        <div class="field"><label>${t('write_review')}</label><textarea class="input" id="rv-comment" maxlength="1000"></textarea></div>
        <div class="field"><label>📷 ${state.lang === 'ar' ? 'صورة (اختياري)' : 'Photo (optional)'}</label>
        <input class="input" type="file" id="rv-image" accept="image/*"></div>
        <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
        <button class="btn" id="rv-send">${t('send_review')}</button></div>`);
      const paint = () => $$('#rv-stars [data-star]', box).forEach(s => s.style.color = +s.dataset.star <= rating ? '#f5a623' : '#ccc');
      paint();
      $$('#rv-stars [data-star]', box).forEach(s => s.onclick = () => { rating = +s.dataset.star; paint(); });
      $('[data-close]', box).onclick = closeModal;
      $('#rv-send', box).onclick = async e => {
        busy(e.currentTarget);
        try {
          let image = '';
          const file = $('#rv-image', box).files[0];
          if (file) { const data = await fileToDataUrl(file);
            image = (await api('/api/upload', { method: 'POST', body: { data, private: true } })).file; }
          const r = await api('/api/reviews', { method: 'POST', body: { order_id: orderId, product_id: productId, rating, comment: $('#rv-comment', box).value, image } });
          closeModal(); toast(r.message, 'success');
        } catch (err) { toast(friendlyError(err), 'error'); busy(e.currentTarget, false); }
      };
    });
  } else if (tab === 'bookings') {
    const d = await api('/api/account/bookings');
    const resLabel = { pending: ar() ? 'قيد المراجعة' : 'Under review', confirmed: ar() ? 'مؤكد' : 'Confirmed',
      rejected: ar() ? 'مرفوض' : 'Rejected', cancelled: ar() ? 'ملغي' : 'Cancelled', arrived: ar() ? 'حضر' : 'Arrived' };
    const catLabel = { new: ar() ? 'جديد' : 'New', contacted: ar() ? 'تم التواصل' : 'Contacted',
      confirmed: ar() ? 'مؤكد' : 'Confirmed', cancelled: ar() ? 'ملغي' : 'Cancelled' };
    body.innerHTML = `
      <div class="spread mb"><h3 style="margin:0">🪑 ${t('reservations')}</h3>
        ${Number(state.settings.reservations_enabled ?? 1) ? `<a class="btn sm" href="#/reserve">${ar() ? 'حجز جديد' : 'New booking'}</a>` : ''}</div>
      ${d.reservations.length ? `<div class="grid grid-2">${d.reservations.map(r => `<div class="card">
        <div class="spread"><b>${esc(r.code)}</b><span class="status-pill st-${r.status === 'confirmed' || r.status === 'arrived' ? 'delivered' : r.status === 'pending' ? 'preparing' : 'cancelled'}">${resLabel[r.status] || esc(r.status)}</span></div>
        <div class="small muted">${fmtDate(r.reserved_at)} · ${esc(ar() ? r.branch_name_ar : (r.branch_name_en || r.branch_name_ar))} · ${r.guests} ${ar() ? 'أفراد' : 'guests'}</div>
        ${r.notes ? `<div class="small">${esc(r.notes)}</div>` : ''}
        <button class="btn ghost sm mt" data-copy-code="${esc(r.code)}">📋 ${ar() ? 'نسخ رقم الحجز' : 'Copy code'}</button></div>`).join('')}</div>`
        : `<div class="empty"><div class="ic">🪑</div><h3>${ar() ? 'لا حجوزات بعد' : 'No bookings yet'}</h3></div>`}
      <div class="spread mb mt"><h3 style="margin:0">🎉 ${t('catering')}</h3>
        ${Number(state.settings.catering_enabled ?? 1) ? `<a class="btn sm" href="#/catering">${ar() ? 'طلب جديد' : 'New request'}</a>` : ''}</div>
      ${d.catering.length ? `<div class="grid grid-2">${d.catering.map(c => `<div class="card">
        <div class="spread"><b>${esc(c.code)}</b><span class="status-pill st-${c.status === 'confirmed' ? 'delivered' : c.status === 'cancelled' ? 'cancelled' : 'preparing'}">${catLabel[c.status] || esc(c.status)}</span></div>
        <div class="small muted">${fmtDate(c.event_date)} · ${c.guests} ${ar() ? 'أفراد' : 'guests'}${c.budget ? ' · ' + money(c.budget) : ''}</div>
        <div class="small">${esc(c.details)}</div>
        <button class="btn ghost sm mt" data-copy-code="${esc(c.code)}">📋 ${ar() ? 'نسخ الرقم' : 'Copy code'}</button></div>`).join('')}</div>`
        : `<div class="empty"><div class="ic">🎉</div><h3>${ar() ? 'لا طلبات مناسبات بعد' : 'No catering requests yet'}</h3></div>`}`;
    $$('[data-copy-code]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyCode, b.dataset.copyCode));
  } else if (tab === 'wallet') {
    const d = await api('/api/account/wallet');
    const kindLabel = { gift_card: ar() ? 'بطاقة هدية' : 'Gift card', order: ar() ? 'دفع طلب' : 'Order payment',
      order_cancel_refund: ar() ? 'إرجاع طلب ملغي' : 'Cancelled order return', refund: ar() ? 'استرداد' : 'Refund',
      admin_credit: ar() ? 'شحن من المطعم' : 'Restaurant credit', admin_debit: ar() ? 'خصم من المطعم' : 'Restaurant debit' };
    body.innerHTML = `<div class="grid grid-2" style="align-items:start">
      <div class="card wallet-card">
        <div class="muted small">👛 ${t('wallet')}</div>
        <div class="wallet-balance">${money(d.balance)}</div>
        <p class="small muted">${d.wallet_enabled
          ? (ar() ? 'استخدم رصيدك كله أو جزء منه وانت بتأكد الطلب.' : 'Use all or part of your balance at checkout.')
          : (ar() ? 'استخدام المحفظة موقوف حاليًا من المطعم، ورصيدك محفوظ.' : 'Wallet use is currently paused; your balance is safe.')}</p>
        ${d.gift_cards_enabled ? `<form id="gift-redeem-form" class="mt">
          <div class="field"><label>🎁 ${ar() ? 'عندك بطاقة هدية؟ اشحنها هنا' : 'Have a gift card? Redeem it here'}</label>
          <div class="flex"><input class="input" name="code" required placeholder="GIFT-XXXX-XXXX" style="flex:1;text-transform:uppercase">
          <button class="btn">${ar() ? 'شحن' : 'Redeem'}</button></div></div></form>` : ''}
      </div>
      <div class="card"><h3>${ar() ? 'حركات المحفظة' : 'Wallet history'}</h3>
        ${d.transactions.length ? d.transactions.map(x => `<div class="spread small wallet-tx">
          <span><b>${esc(kindLabel[x.kind] || x.kind)}</b><div class="muted">${esc(x.reason || '')} · ${fmtDate(x.created_at)}</div></span>
          <span style="text-align:end"><b style="color:${x.amount >= 0 ? 'var(--success)' : 'var(--danger)'}">${x.amount >= 0 ? '+' : ''}${money(x.amount)}</b>
          <div class="muted">${ar() ? 'الرصيد' : 'Balance'}: ${money(x.balance_after)}</div></span></div>`).join('')
          : `<p class="muted small">${ar() ? 'لسه مفيش حركات في محفظتك.' : 'No wallet activity yet.'}</p>`}
      </div></div>`;
    const gf = $('#gift-redeem-form', body);
    if (gf) gf.onsubmit = async e => {
      e.preventDefault(); const btn = $('button.btn', e.target); busy(btn);
      try {
        const r = await api('/api/account/wallet/redeem', { method: 'POST', body: formData(e.target) });
        toast('🎁 ' + r.message, 'success');
        try { state.user = (await api('/api/auth/me')).user; } catch {}
        router();
      } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
    };
  } else if (tab === 'referral') {
    const d = await api('/api/account/referral');
    const link = location.origin + location.pathname + '#/register?ref=' + encodeURIComponent(d.referral_code);
    body.innerHTML = `<div class="card" style="max-width:640px">
      <h3>🎁 ${t('referral')}</h3>
      <p class="muted small">${d.referral_points > 0
        ? (ar() ? `ابعت كودك لصاحبك، ولما يسجل بيه ويوصله أول طلب، كل واحد فيكم يكسب ${d.referral_points} نقطة.`
                : `Share your code. When a friend registers with it and their first order is delivered, you both earn ${d.referral_points} points.`)
        : (ar() ? 'مكافأة الإحالة موقوفة حاليًا من الإدارة، وكودك جاهز لو اتفعّلت.' : 'Referral rewards are currently off; your code is ready if they return.')}</p>
      <div class="spread referral-code"><b>${esc(d.referral_code)}</b>
        <span class="flex"><button class="btn ghost sm" id="ref-copy-code">📋 ${ar() ? 'نسخ الكود' : 'Copy code'}</button>
        <button class="btn sm" id="ref-share">↗ ${ar() ? 'مشاركة الرابط' : 'Share link'}</button></span></div>
      <div class="grid grid-3 mt">
        <div class="card stat"><div class="stat-text"><span class="muted">${ar() ? 'دعوتهم' : 'Invited'}</span><b>${d.invited}</b></div></div>
        <div class="card stat"><div class="stat-text"><span class="muted">${ar() ? 'أكملوا أول طلب' : 'Completed'}</span><b>${d.completed}</b></div></div>
        <div class="card stat"><div class="stat-text"><span class="muted">${t('points')}</span><b>${d.points}</b></div></div>
      </div>
      ${d.transactions.length ? `<h4 class="mt">${ar() ? 'سجل نقاط الإحالة' : 'Referral points history'}</h4>
        ${d.transactions.map(x => `<div class="spread small" style="padding:.35rem 0;border-bottom:1px dashed var(--border)">
          <span>${esc(x.reason)}</span><b>+${x.points}</b></div>`).join('')}` : ''}
    </div>`;
    $('#ref-copy-code', body).onclick = () => copyText(d.referral_code, d.referral_code);
    $('#ref-share', body).onclick = async () => {
      if (navigator.share) { try { await navigator.share({ title: S('restaurant_name'), text: ar() ? 'سجل بكودي ' + d.referral_code : 'Use my code ' + d.referral_code, url: link }); return; } catch {} }
      copyText(link, link);
    };
  } else if (tab === 'favorites') {
    const { products } = await api('/api/account/favorites');
    body.innerHTML = products.length ? `<div class="grid grid-3">${products.map(productCard).join('')}</div>`
      : `<div class="empty"><div class="ic">❤️</div><h3>${t('no_favorites')}</h3><a class="btn" href="#/menu">${t('browse_menu')}</a></div>`;
    bindProductCards(body, products);
  } else if (tab === 'addresses') {
    const { addresses } = await api('/api/account/addresses');
    body.innerHTML = `<div class="grid grid-2">
      <form class="card" id="addr-form"><h3>📍 ${t('add_address')}</h3>
        <div class="form-grid">
          <div class="field"><label>${t('label')}</label><input class="input" name="label" placeholder="${state.lang === 'ar' ? 'المنزل / العمل' : 'Home / Work'}"></div>
          <div class="field"><label>${t('city')}</label><input class="input" name="city"></div>
          <div class="field"><label>${t('area')}</label><input class="input" name="area"></div>
          <div class="field"><label>${t('street')}</label><input class="input" name="street"></div>
          <div class="field"><label>${t('building')}</label><input class="input" name="building"></div>
          <div class="field"><label>${t('floor')}</label><input class="input" name="floor"></div>
          <div class="field"><label>${t('apartment')}</label><input class="input" name="apartment"></div>
          <div class="field"><label>${t('landmark')}</label><input class="input" name="landmark"></div>
        </div>
        <label class="check mb"><input type="checkbox" name="is_default"> ${t('set_default')}</label>
        <button class="btn">${t('add_address')}</button></form>
      <div class="grid" style="align-content:start">${addresses.map(a => `
        <div class="card spread"><div><b>${esc(a.label)}</b> ${a.is_default ? '<span class="tag new">⭐</span>' : ''}
          <div class="muted small">${esc([a.city, a.area, a.street, a.building, a.floor, a.apartment, a.landmark].filter(Boolean).join('، '))}</div></div>
          <button class="icon-btn" data-del-addr="${a.id}">🗑️</button></div>`).join('') ||
        `<div class="empty"><div class="ic">📍</div><h3>${t('no_results')}</h3></div>`}</div>
    </div>`;
    $('#addr-form').onsubmit = async e => {
      e.preventDefault(); const f = formData(e.target); f.is_default = !!e.target.is_default.checked;
      try { await api('/api/account/addresses', { method: 'POST', body: f }); toast(t('saved') + ' ✓', 'success'); router(); }
      catch (err) { toast(friendlyError(err), 'error'); }
    };
    $$('[data-del-addr]', body).forEach(b => b.onclick = async () => {
      if (await confirmDialog(t('delete') + '؟')) { await api('/api/account/addresses/' + b.dataset.delAddr, { method: 'DELETE', body: {} }); router(); }
    });
  } else if (tab === 'notifications') {
    const { notifications } = await api('/api/account/notifications');
    body.innerHTML = `<div class="spread mb"><h3>🔔 ${t('notifications')}</h3>
      <button class="btn ghost sm" id="mark-read">${t('mark_read')}</button></div>
      ${notifications.length ? notifications.map(n => `<div class="card mb" style="${n.is_read ? 'opacity:.65' : ''}">
        <b>${esc(n.title_ar)}</b><div class="muted">${esc(n.body_ar)}</div>
        <div class="small muted">${fmtDate(n.created_at)} ${n.link ? `· <a href="${esc(n.link)}" style="color:var(--primary);font-weight:700">${t('track')}</a>` : ''}</div></div>`).join('')
      : `<div class="empty"><div class="ic">🔔</div><h3>${t('no_notifications')}</h3></div>`}`;
    $('#mark-read').onclick = async () => { await api('/api/account/notifications/read', { method: 'POST', body: {} }); router(); };
  }
}

/* ===== حجز طاولة ومناسبات ===== */
function bookingSuccess(kind, code, message) {
  return `<div class="container section" style="max-width:620px"><div class="card center">
    <div style="font-size:2.6rem">${kind === 'reservation' ? '🪑' : '🎉'}</div>
    <h2>${kind === 'reservation' ? t('reservations') : t('catering')}</h2>
    <p>${esc(message)}</p>
    <div class="referral-code spread"><b>${esc(code)}</b>
      <button class="btn ghost sm" id="bk-copy">📋 ${ar() ? 'نسخ الرقم' : 'Copy'}</button></div>
    <p class="small muted">${ar() ? 'احتفظ بالرقم ورقم هاتفك لمتابعة الحالة.' : 'Keep this code and your phone number to follow up.'}</p>
    <div class="flex" style="justify-content:center">
      ${state.user ? `<a class="btn sm" href="#/account?tab=bookings">${t('bookings')}</a>` : ''}
      <a class="btn ghost sm" href="#/menu">${t('menu')}</a></div></div></div>`;
}
function viewReserve(app) {
  if (!Number(state.settings.reservations_enabled ?? 1)) {
    app.innerHTML = `<div class="container section center"><div class="empty"><div class="ic">🪑</div>
      <h3>${ar() ? 'حجز الطاولات غير متاح حاليًا' : 'Table booking is currently unavailable'}</h3>
      <a class="btn" href="#/menu">${t('menu')}</a></div></div>`; return;
  }
  const maxGuests = Math.max(1, Number(state.settings.reservation_max_guests || 12));
  const minLocal = new Date(Date.now() + 30 * 60000);
  const pad = n => String(n).padStart(2, '0');
  const minVal = minLocal.getFullYear() + '-' + pad(minLocal.getMonth() + 1) + '-' + pad(minLocal.getDate()) +
    'T' + pad(minLocal.getHours()) + ':' + pad(minLocal.getMinutes());
  app.innerHTML = `<div class="container section" style="max-width:620px">
    ${sectionHead('', t('reservations'))}
    <p class="muted small">${ar()
      ? `مواعيد العمل ${esc(state.settings.open_time || '11:00')} – ${esc(state.settings.close_time || '00:00')}. الحجز يبدأ «قيد المراجعة» وهنأكد لك من المطعم.`
      : `Opening hours ${esc(state.settings.open_time || '11:00')} – ${esc(state.settings.close_time || '00:00')}. Bookings start under review and we confirm from the restaurant.`}</p>
    <form class="card" id="reserve-form"><div class="form-grid">
      <div class="field"><label>${t('name')} *</label><input class="input" name="customer_name" required value="${esc(state.user?.name || '')}"></div>
      <div class="field"><label>${t('phone')} *</label><input class="input" name="phone" required value="${esc(state.user?.phone || '')}"></div>
      <div class="field"><label>${t('branch')} *</label><select class="input" name="branch_id" required>
        ${state.branches.map(b => `<option value="${b.id}">${esc(L(b, 'name'))}</option>`).join('')}</select></div>
      <div class="field"><label>${ar() ? 'التاريخ والوقت' : 'Date & time'} *</label>
        <input class="input" name="reserved_at" type="datetime-local" required min="${minVal}"></div>
      <div class="field"><label>${ar() ? 'عدد الأفراد' : 'Guests'} *</label>
        <input class="input" name="guests" type="number" min="1" max="${maxGuests}" value="2" required>
        <small class="muted">${ar() ? 'لحد ' + maxGuests + ' أفراد من الموقع' : 'Up to ' + maxGuests + ' guests online'}</small></div>
      <div class="field"><label>${t('notes')}</label><input class="input" name="notes" maxlength="600" placeholder="${ar() ? 'مكان هادي، كرسي أطفال…' : 'Quiet corner, high chair…'}"></div>
    </div><button class="btn block mt">${ar() ? 'ابعت طلب الحجز' : 'Send booking request'}</button></form>
    <form class="card mt" id="reserve-track"><h3>${ar() ? 'تابع حجزك' : 'Track your booking'}</h3><div class="form-grid">
      <div class="field"><label>${ar() ? 'رقم الحجز' : 'Booking code'}</label><input class="input" name="code" required placeholder="T-…"></div>
      <div class="field"><label>${t('phone')}</label><input class="input" name="phone" required></div>
    </div><button class="btn ghost">${t('track_btn')}</button><div id="reserve-track-out" class="mt"></div></form>
  </div>`;
  $('#reserve-form', app).onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    const f = formData(e.target);
    f.reserved_at = new Date(f.reserved_at).toISOString();
    f.guests = Number(f.guests);
    try {
      const r = await api('/api/reservations', { method: 'POST', body: f });
      app.innerHTML = bookingSuccess('reservation', r.reservation.code, r.message);
      $('#bk-copy', app).onclick = () => copyText(r.reservation.code, r.reservation.code);
    } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
  $('#reserve-track', app).onsubmit = async e => {
    e.preventDefault(); const f = formData(e.target);
    try {
      const r = await api('/api/reservations/track?code=' + encodeURIComponent(f.code.trim()) + '&phone=' + encodeURIComponent(f.phone.trim()));
      $('#reserve-track-out', app).innerHTML = `<div class="spread"><b>${esc(r.reservation.code)}</b>
        <span class="chip static">${esc(ar() ? r.reservation.status_ar : r.reservation.status)}</span></div>
        <div class="small muted">${fmtDate(r.reservation.reserved_at)} · ${r.reservation.guests} ${ar() ? 'أفراد' : 'guests'}</div>`;
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
}
function viewCatering(app) {
  if (!Number(state.settings.catering_enabled ?? 1)) {
    app.innerHTML = `<div class="container section center"><div class="empty"><div class="ic">🎉</div>
      <h3>${ar() ? 'طلبات المناسبات غير متاحة حاليًا' : 'Catering requests are currently unavailable'}</h3>
      <a class="btn" href="#/menu">${t('menu')}</a></div></div>`; return;
  }
  const tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
  app.innerHTML = `<div class="container section" style="max-width:620px">
    ${sectionHead('', t('catering'))}
    <p class="muted small">${ar() ? 'ابعت تفاصيل العزومة وهنراجعها ونتواصل معاك. السعر النهائي بعد الاتفاق على التفاصيل.'
      : 'Send your event details and we will contact you. Final price is agreed after reviewing details.'}</p>
    <form class="card" id="catering-form"><div class="form-grid">
      <div class="field"><label>${t('name')} *</label><input class="input" name="customer_name" required value="${esc(state.user?.name || '')}"></div>
      <div class="field"><label>${t('phone')} *</label><input class="input" name="phone" required value="${esc(state.user?.phone || '')}"></div>
      <div class="field"><label>${ar() ? 'تاريخ المناسبة' : 'Event date'} *</label>
        <input class="input" name="event_date" type="date" required min="${tomorrow}"></div>
      <div class="field"><label>${ar() ? 'عدد الأفراد' : 'Guests'} *</label>
        <input class="input" name="guests" type="number" min="1" max="5000" required></div>
      <div class="field"><label>${ar() ? 'ميزانية تقريبية (اختياري)' : 'Approx. budget (optional)'}</label>
        <input class="input" name="budget" type="number" min="0" step="any"></div>
    </div>
    <div class="field"><label>${ar() ? 'تفاصيل المناسبة' : 'Event details'} *</label>
      <textarea class="input" name="details" required maxlength="2000" placeholder="${ar() ? 'نوع المناسبة، المكان، الأصناف اللي في بالك…' : 'Occasion, place, dishes you have in mind…'}"></textarea></div>
    <button class="btn block">${ar() ? 'ابعت الطلب' : 'Send request'}</button></form>
    <form class="card mt" id="catering-track"><h3>${ar() ? 'تابع طلبك' : 'Track your request'}</h3><div class="form-grid">
      <div class="field"><label>${ar() ? 'رقم الطلب' : 'Request code'}</label><input class="input" name="code" required placeholder="C-…"></div>
      <div class="field"><label>${t('phone')}</label><input class="input" name="phone" required></div>
    </div><button class="btn ghost">${t('track_btn')}</button><div id="catering-track-out" class="mt"></div></form>
  </div>`;
  $('#catering-form', app).onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    const f = formData(e.target);
    f.event_date = new Date(f.event_date + 'T12:00:00').toISOString();
    f.guests = Number(f.guests);
    if (f.budget === '') delete f.budget; else f.budget = Number(f.budget);
    try {
      const r = await api('/api/catering', { method: 'POST', body: f });
      app.innerHTML = bookingSuccess('catering', r.catering.code, r.message);
      $('#bk-copy', app).onclick = () => copyText(r.catering.code, r.catering.code);
    } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
  $('#catering-track', app).onsubmit = async e => {
    e.preventDefault(); const f = formData(e.target);
    try {
      const r = await api('/api/catering/track?code=' + encodeURIComponent(f.code.trim()) + '&phone=' + encodeURIComponent(f.phone.trim()));
      $('#catering-track-out', app).innerHTML = `<div class="spread"><b>${esc(r.catering.code)}</b>
        <span class="chip static">${esc(ar() ? r.catering.status_ar : r.catering.status)}</span></div>
        <div class="small muted">${fmtDate(r.catering.event_date)} · ${r.catering.guests} ${ar() ? 'أفراد' : 'guests'}</div>`;
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
}

/* ===== Setup & static pages ===== */
function viewSetup(app) {
  app.innerHTML = `<div class="auth-wrap" style="width:min(640px,94%)"><div class="card">
    <div class="center"><div style="font-size:3rem">🍽️</div><h2>${t('setup_title')}</h2>
    <p class="muted">${state.lang === 'ar'
      ? 'أنشئ حساب المشرف العام وبيانات مطعمك الأساسية. لن يُنشأ أي حساب افتراضي بكلمة مرور معروفة.'
      : 'Create the Super Admin account and your restaurant basics. No default account with a known password is created.'}</p></div>
    <form id="setup-form">
      <h3>🏪 ${state.lang === 'ar' ? 'بيانات المطعم' : 'Restaurant'}</h3>
      <div class="form-grid">
        <div class="field"><label>${state.lang === 'ar' ? 'اسم المطعم بالعربية' : 'Restaurant name (Arabic)'} *</label><input class="input" name="restaurant_name_ar" required></div>
        <div class="field"><label>${state.lang === 'ar' ? 'اسم المطعم بالإنجليزية' : 'Restaurant name (English)'}</label><input class="input" name="restaurant_name_en"></div>
        <div class="field"><label>💬 WhatsApp *</label><input class="input" name="whatsapp" required placeholder="2010xxxxxxxx"></div>
        <div class="field"><label>${t('phone')}</label><input class="input" name="phone_restaurant"></div>
        <div class="field"><label>${t('address')}</label><input class="input" name="address"></div>
        <div class="field"><label>${t('delivery_fee')}</label><input class="input" name="delivery_fee" type="number" min="0" value="25"></div>
      </div>
      <label class="check mb"><input type="checkbox" name="starter_menu" checked>
        ${state.lang === 'ar' ? 'ابدأ بقائمة أطباق جاهزة قابلة للتعديل والحذف بالكامل من لوحة الإدارة' : 'Start with a starter menu, fully editable/deletable from the admin panel'}</label>
      <h3>👑 Super Admin</h3>
      <div class="form-grid">
        <div class="field"><label>${t('name')} *</label><input class="input" name="name" required></div>
        <div class="field"><label>${t('email')} *</label><input class="input" name="email" type="email" required></div>
        <div class="field"><label>${t('phone')}</label><input class="input" name="phone"></div>
        <div class="field"><label>${t('password')} *</label><input class="input" name="password" type="password" required minlength="8"></div>
      </div>
      <button class="btn block">🚀 ${state.lang === 'ar' ? 'إنشاء المنصة' : 'Create platform'}</button>
    </form></div></div>`;
  $('#setup-form').onsubmit = async e => {
    e.preventDefault(); const btn = $('button', e.target); busy(btn);
    const f = formData(e.target); f.starter_menu = !!e.target.starter_menu.checked;
    try {
      const r = await api('/api/setup', { method: 'POST', body: f });
      await boot(); state.user = r.user; renderShell();
      toast('🎉 ' + t('saved'), 'success'); location.hash = '#/admin';
    } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
}
function viewPage(app, slug) {
  const map = { privacy: ['privacy', t('privacy')], terms: ['terms', t('terms')], refund: ['refund', t('refund')] };
  const [key, title] = map[slug] || map.privacy;
  app.innerHTML = `<div class="container section" style="max-width:820px"><div class="card">
    <h2>${title}</h2><p style="white-space:pre-line">${esc(S(key))}</p></div></div>`;
}

/* ===== Router & boot ===== */
async function router() {
  const app = $('#app');
  closeDrawer(); closeModal();
  const [pathPart, queryPart] = location.hash.replace(/^#/, '').split('?');
  const params = Object.fromEntries(new URLSearchParams(queryPart || ''));
  const seg = pathPart.split('/').filter(Boolean);
  state.adminReload = null;
  document.body.classList.toggle('in-admin', seg[0] === 'admin' && !state.boot.needs_setup);
  renderShell();
  updateFloatingCart();
  window.scrollTo(0, 0);
  try {
    if (state.boot.needs_setup) return viewSetup(app);
    if (!seg.length) return await viewHome(app);
    if (seg[0] === 'menu') return await viewMenu(app, params);
    if (seg[0] === 'product') return await viewProduct(app, seg[1]);
    if (seg[0] === 'cart') return viewCart(app);
    if (seg[0] === 'checkout') return await viewCheckout(app);
    if (seg[0] === 'track') return await viewTrack(app, params);
    if (seg[0] === 'reserve') return viewReserve(app);
    if (seg[0] === 'catering') return viewCatering(app);
    if (seg[0] === 'login') return viewLogin(app);
    if (seg[0] === 'register') return viewRegister(app, params);
    if (seg[0] === 'forgot') return viewForgot(app);
    if (seg[0] === 'reset') return viewReset(app, params);
    if (seg[0] === 'verify') return await viewVerify(app, params);
    if (seg[0] === 'account') return await viewAccount(app, params);
    if (seg[0] === 'page') return viewPage(app, seg[1]);
    if (seg[0] === 'admin') return await viewAdmin(app, seg[1] || 'dashboard', params);
    app.innerHTML = `<div class="container section center"><div style="font-size:4rem">🧭</div>
      <h2>404</h2><a class="btn" href="#/">${t('back_home')}</a></div>`;
  } catch (e) {
    app.innerHTML = `<div class="container section"><div class="empty error-box"><div class="ic">⚠️</div>
      <h3>${esc(friendlyError(e))}</h3><button class="btn" onclick="location.reload()">↻ ${state.lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</button></div></div>`;
  }
}
async function boot() {
  setupPwaAndConnectivity();
  state.boot = await api('/api/bootstrap');
  state.settings = state.boot.settings;
  state.user = state.boot.user;
  state.categories = state.boot.categories;
  state.branches = state.boot.branches;
  state.paymentMethods = state.boot.payment_methods;
  state.status = state.boot.status || null;
  state.happyHour = state.boot.happy_hour || null;
  await loadFavorites();
  await mergeServerCart();
}
window.addEventListener('hashchange', router);
boot().then(() => { renderShell(); router(); }).catch(e => {
  $('#app').innerHTML = `<div class="container section"><div class="empty error-box"><div class="ic">⚠️</div><h3>${esc(friendlyError(e))}</h3><button class="btn" onclick="location.reload()">↻ ${state.lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</button></div></div>`;
});

/* ===== PWA, connectivity & admin live alerts ===== */
function setupPwaAndConnectivity() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    state.installPrompt = e;
    if (!localStorage.getItem('installDismissed') && (location.hash === '#/' || location.hash === '')) router();
  });
  window.addEventListener('appinstalled', () => { state.installPrompt = null; toast('📲 ✓', 'success'); });
  let enhanceTimer;
  new MutationObserver(() => {
    clearTimeout(enhanceTimer);
    enhanceTimer = setTimeout(() => { observeReveals($('#app')); enhanceTables($('#app')); }, 60);
  }).observe($('#app'), { childList: true, subtree: true });
  const bar = $('#offline-bar');
  const syncOnline = () => { if (bar) bar.hidden = navigator.onLine; };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();
}
function enhanceTables(root) {
  if (!root) return;
  $$('table.tbl', root).forEach(table => {
    const headRow = [...table.rows].find(r => r.querySelector('th'));
    if (!headRow) return;
    const labels = [...headRow.cells].map(c => c.textContent.trim());
    [...table.rows].forEach(row => {
      if (row === headRow) return;
      [...row.cells].forEach((cell, i) => { if (labels[i]) cell.dataset.label = labels[i]; });
    });
    table.classList.add('cards-mobile');
  });
}
const adminSoundOn = () => localStorage.getItem('adminSound') !== '0';
function playOrderBeep() {
  if (!adminSoundOn()) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = playOrderBeep.ctx || (playOrderBeep.ctx = new Ctx());
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    [880, 1174].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = freq; osc.type = 'sine';
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.16 + 0.34);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16); osc.stop(ctx.currentTime + i * 0.16 + 0.36);
    });
  } catch {}
}
function setAdminBadge(count, counts = null) {
  state.adminLive.newCount = count;
  if (counts) state.adminLive.counts = counts;
  const all = state.adminLive.counts || { orders: count };
  $$('[data-admin-badge]').forEach(b => {
    const n = all[b.dataset.adminBadge] || 0;
    b.textContent = n; b.style.display = n ? 'grid' : 'none';
  });
  $$('.admin-new-badge:not([data-admin-badge])').forEach(b => { b.textContent = count; b.style.display = count ? 'grid' : 'none'; });
  const base = S('restaurant_name') || document.title.replace(/^\(\d+\)\s*/, '');
  document.title = count ? `(${count}) ${base}` : base;
}
async function pollAdminLive() {
  if (!state.user || !isStaffUser() || document.hidden) return;
  if (!location.hash.startsWith('#/admin')) return;
  try {
    const d = await api('/api/admin/live');
    const latestId = d.latest_order?.id || null;
    const isNewArrival = state.adminLive.started && latestId && latestId !== state.adminLive.latestId;
    state.adminLive.latestId = latestId;
    setAdminBadge(d.new_orders || 0, { orders: d.new_orders || 0, reservations: d.pending_reservations || 0,
      catering: d.new_catering || 0, payments: (d.pending_payments || 0) + (d.partially_paid || 0),
      reviews: d.pending_reviews || 0, abandoned: d.abandoned_carts || 0, shifts: d.present_staff || 0 });
    if (isNewArrival) {
      playOrderBeep();
      toast(`🆕 ${state.lang === 'ar' ? 'طلب جديد' : 'New order'} ${d.latest_order.code} — ${money(d.latest_order.total)}`,
        'success', { label: t('orders'), onClick: () => { location.hash = '#/admin/orders'; } });
      if (state.adminReload) state.adminReload();
    }
    state.adminLive.started = true;
  } catch {}
}
function startAdminLive() {
  if (state.adminLive.timer) return;
  pollAdminLive();
  state.adminLive.timer = setInterval(pollAdminLive, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollAdminLive(); });
}

/* ===== Admin panel ===== */
const ADMIN_SECTIONS = [
  ['dashboard', '📊', 'dashboard', 'dashboard.view'],
  ['orders', '📦', 'orders', null],
  ['delivery', '🛵', 'delivery_staff', 'delivery.view'],
  ['reservations', '🪑', 'reservations', 'reservations.view'],
  ['catering', '🎉', 'catering', 'catering.view'],
  ['kitchen', '👨‍🍳', 'kitchen', null],
  ['products', '🍽️', 'products', 'products.view'],
  ['categories', '🗂️', 'categories', 'products.view'],
  ['coupons', '🎟️', 'coupons', 'coupons.manage'],
  ['customers', '👥', 'customers', 'customers.view'],
  ['staff', '🧑‍💼', 'staff', 'staff.view'],
  ['shifts', '🕐', 'shifts', 'shifts.view'],
  ['roles', '🔐', 'roles', 'roles.manage'],
  ['branches', '🏪', 'branches', 'branches.manage'],
  ['payments', '💳', 'payments', 'payments.view'],
  ['wallet', '👛', 'wallet', 'wallet.view'],
  ['giftcards', '🎁', 'giftcards', 'giftcards.view'],
  ['abandoned', '🛒', 'abandoned', 'abandoned.view'],
  ['reviews', '⭐', 'reviews_admin', 'reviews.moderate'],
  ['reports', '📈', 'reports', 'reports.view'],
  ['notifications', '🔔', 'notifications', 'notifications.view'],
  ['settings', '⚙️', 'settings', 'settings.manage'],
  ['audit', '🧾', 'audit', 'audit.view'],
];
async function viewAdmin(app, section, params) {
  if (!state.user) { location.hash = '#/login'; return; }
  if (!isStaffUser()) {
    app.innerHTML = `<div class="container section center"><div style="font-size:4rem">🔒</div>
      <h2>${state.lang === 'ar' ? 'لوحة الإدارة للموظفين فقط' : 'Admin panel is for staff only'}</h2>
      <a class="btn" href="#/">${t('back_home')}</a></div>`;
    return;
  }
  const visible = ADMIN_SECTIONS.filter(([key, , , perm]) =>
    key === 'orders' ? (can('orders.view') || can('kitchen.view') || can('delivery.view'))
    : key === 'kitchen' ? (can('kitchen.view') || can('orders.view')) : can(perm));
  if (!visible.some(([k]) => k === section)) section = visible[0]?.[0] || 'orders';
  const GROUPS = [
    [state.lang === 'ar' ? 'نظرة عامة' : 'Overview', ['dashboard', 'orders', 'delivery', 'reservations', 'catering', 'kitchen']],
    [state.lang === 'ar' ? 'المنيو والعروض' : 'Menu & offers', ['products', 'categories', 'coupons']],
    [state.lang === 'ar' ? 'الناس' : 'People', ['customers', 'staff', 'shifts', 'roles']],
    [state.lang === 'ar' ? 'التشغيل' : 'Operations', ['branches', 'payments', 'wallet', 'giftcards', 'abandoned', 'reviews']],
    [state.lang === 'ar' ? 'النظام' : 'System', ['reports', 'notifications', 'settings', 'audit']],
  ];
  const byKey = Object.fromEntries(visible.map(v => [v[0], v]));
  const SHORT = {
    dashboard: ['نظرة عامة', 'Overview'], kitchen: ['المطبخ', 'Kitchen'],
    reservations: ['الحجوزات', 'Bookings'], catering: ['المناسبات', 'Catering'],
    coupons: ['الكوبونات', 'Coupons'], roles: ['الصلاحيات', 'Roles'], audit: ['السجل', 'Audit'],
    delivery: ['التوصيل', 'Deliveries'], wallet: ['المحافظ', 'Wallets'], giftcards: ['بطاقات هدايا', 'Gift cards'],
    abandoned: ['سلال متروكة', 'Abandoned'], shifts: ['الحضور', 'Shifts'],
  };
  const navLabel = ([key, , label]) => SHORT[key] ? SHORT[key][state.lang === 'ar' ? 0 : 1] : t(label);
  const navItem = item => `<a href="#/admin/${item[0]}" class="${section === item[0] ? 'active' : ''}"><span class="nav-ic">${item[1]}</span><span>${navLabel(item)}</span>${['orders', 'reservations', 'catering', 'payments', 'reviews', 'abandoned', 'shifts'].includes(item[0]) ? `<span class="badge-dot admin-new-badge" data-admin-badge="${item[0]}" style="display:none">0</span>` : ''}</a>`;
  const current = byKey[section];
  app.innerHTML = `<div class="admin-shell">
    <header class="admin-topbar"><div class="admin-topbar-in">
      <a class="admin-icon-btn" href="#/" title="${state.lang === 'ar' ? 'رجوع للموقع' : 'Back to storefront'}"
        aria-label="${state.lang === 'ar' ? 'رجوع للموقع' : 'Back to storefront'}">${state.lang === 'ar' ? '›' : '‹'}</a>
      <div class="admin-title"><b>${current ? navLabel(current) : t('admin')}</b>
        <small>${esc(S('restaurant_name'))} · ${esc(state.user.name)}</small></div>
      <div class="admin-search">
        <input class="input" id="admin-global-q" type="search" autocomplete="off"
          placeholder="${state.lang === 'ar' ? 'بحث: طلب، حجز، بطاقة هدية، سلة، منتج، عميل…' : 'Search orders, bookings, gift cards, carts…'}"
          aria-label="${state.lang === 'ar' ? 'بحث عام في الإدارة' : 'Global admin search'}">
        <div class="admin-search-results" id="admin-global-results" hidden></div>
      </div>
      <div class="admin-top-actions">
        <button class="admin-icon-btn admin-search-toggle" id="admin-search-toggle" type="button"
          aria-label="${state.lang === 'ar' ? 'بحث' : 'Search'}">🔎</button>
        <button class="admin-icon-btn" id="admin-theme" type="button"
          aria-label="${state.lang === 'ar' ? 'الوضع الليلي والنهاري' : 'Toggle theme'}">${state.theme === 'dark' ? '☀️' : '🌙'}</button>
        <button class="admin-icon-btn" id="admin-lang" type="button" aria-label="Language / اللغة">${state.lang === 'ar' ? 'EN' : 'ع'}</button>
        <button class="admin-icon-btn admin-sound" id="admin-sound" type="button" aria-pressed="${adminSoundOn()}"
          title="${state.lang === 'ar' ? 'تنبيه صوتي للطلبات الجديدة' : 'New-order sound alerts'}"
          aria-label="${state.lang === 'ar' ? 'تنبيه صوتي للطلبات الجديدة' : 'New-order sound alerts'}">
          <span id="admin-sound-ic">${adminSoundOn() ? '🔔' : '🔕'}</span>
          <span class="badge-dot admin-new-badge" style="display:none">0</span></button>
        <a class="admin-icon-btn admin-avatar" href="#/account" title="${t('account')}" aria-label="${t('account')}">${esc(state.user.name[0] || '؟')}</a>
      </div>
    </div></header>
    <div class="admin-wrap">
    <aside class="sidebar">
      <div class="sidebar-user"><span class="avatar">${esc(state.user.name[0] || '؟')}</span>
        <div class="sidebar-user-text"><b>${esc(state.user.name)}</b><div class="sidebar-roles">${esc(state.user.roles.map(r => state.lang === 'ar' ? r.name_ar : r.name_en).join('، '))}</div></div></div>
      <nav class="sidebar-nav">
      ${GROUPS.map(([title, keys]) => {
        const items = keys.filter(k => byKey[k]);
        return items.length ? `<div class="sidebar-group">${title}</div>` + items.map(k => navItem(byKey[k])).join('') : '';
      }).join('')}
      <div class="sidebar-group">${state.lang === 'ar' ? 'الموقع' : 'Storefront'}</div>
      <a href="#/"><span class="nav-ic">🏠</span><span>${t('home')}</span></a>
      </nav>
      <div class="admin-tools">
        <div id="shift-widget" class="shift-widget"></div>
        <div class="small admin-shortcut-hint">${state.lang === 'ar' ? 'اختصارات: / بحث · O طلبات · K مطبخ · ? مساعدة' : 'Shortcuts: / search · O orders · K kitchen · ? help'}</div>
      </div>
    </aside>
    <section id="admin-body"><div class="spinner"></div></section>
    </div>
  </div>`;
  const activeNav = $('.sidebar a.active', app);
  if (activeNav) activeNav.scrollIntoView({ block: 'nearest', inline: 'center' });
  const body = $('#admin-body');
  const views = { dashboard: adminDashboard, orders: adminOrders, delivery: adminDelivery,
    reservations: adminReservations, catering: adminCatering,
    kitchen: adminKitchen, products: adminProducts, categories: adminCategories,
    coupons: adminCoupons, customers: adminCustomers, staff: adminStaff, shifts: adminShifts,
    roles: adminRoles, branches: adminBranches,
    payments: adminPayments, wallet: adminWallet, giftcards: adminGiftCards, abandoned: adminAbandoned,
    reviews: adminReviews, reports: adminReports, notifications: adminNotifications,
    settings: adminSettings, audit: adminAudit };
  bindAdminTools(app);
  bindShiftWidget(app);
  bindAdminShortcuts();
  startAdminLive();
  setAdminBadge(state.adminLive.newCount || 0);
  await views[section](body, params);
  enhanceTables(body);
  observeReveals(body);
}


/* وردية الموظف نفسه من الشريط الجانبي */
async function bindShiftWidget(app) {
  const box = $('#shift-widget', app);
  if (!box) return;
  const paint = async () => {
    try {
      const d = await api('/api/account/shift');
      box.innerHTML = d.open_shift
        ? `<div class="small">🟢 ${ar() ? 'ورديتك شغالة من' : 'On shift since'} ${fmtDate(d.open_shift.started_at)}</div>
           <button class="btn ghost sm block mt" id="shift-out">${ar() ? 'إنهاء الوردية' : 'Clock out'}</button>`
        : `<button class="btn ghost sm block" id="shift-in">🕐 ${ar() ? 'بدء الوردية' : 'Clock in'}</button>`;
      const inBtn = $('#shift-in', box), outBtn = $('#shift-out', box);
      if (inBtn) inBtn.onclick = async () => {
        try { await api('/api/account/shift/clock-in', { method: 'POST', body: {} });
          toast(ar() ? 'بدأت ورديتك ✓' : 'Clocked in ✓', 'success'); paint(); pollAdminLive(); }
        catch (e) { toast(friendlyError(e), 'error'); }
      };
      if (outBtn) outBtn.onclick = async () => {
        try { await api('/api/account/shift/clock-out', { method: 'POST', body: {} });
          toast(ar() ? 'خلصت ورديتك ✓' : 'Clocked out ✓', 'success'); paint(); pollAdminLive(); }
        catch (e) { toast(friendlyError(e), 'error'); }
      };
    } catch { box.innerHTML = ''; }
  };
  paint();
}
/* طلبات التوصيل المسندة لموظف التوصيل فقط */
async function adminDelivery(body) {
  body.innerHTML = adminHead('🛵 ' + t('delivery_staff'),
    `<button class="btn ghost sm" id="dl-refresh">↻ ${ar() ? 'تحديث' : 'Refresh'}</button>`) +
    `<p class="muted small">${ar()
      ? 'طلباتك المسندة بس. عند التسليم اطلب رمز الـ4 أرقام من العميل واكتبه هنا.'
      : 'Only your assigned orders. Ask the customer for the 4-digit code on delivery.'}</p>
     <div id="dl-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const { orders } = await api('/api/admin/orders');
    const mine = orders.filter(o => o.fulfillment === 'delivery');
    $('#dl-list', body).innerHTML = mine.length ? `<div class="grid grid-2">${mine.map(o => `
      <div class="card"><div class="spread"><b>${esc(o.code)}</b>${statusPill(o.status)}</div>
        <div class="small"><b>${esc(o.customer_name)}</b> · ${esc(o.phone)}</div>
        <div class="small muted">📍 ${esc(o.address || '')}</div>
        <div class="small">${o.items.map(i => esc(ar() ? i.name_ar : (i.name_en || i.name_ar)) + ' × ' + i.qty).join('، ')}</div>
        ${o.notes ? `<div class="small">📝 ${esc(o.notes)}</div>` : ''}
        <div class="spread mt"><span>${t('grand_total')}: <b>${money(o.total)}</b></span>
          <span>${ar() ? 'المتبقي للتحصيل' : 'To collect'}: <b>${money(o.due_amount ?? o.total)}</b></span></div>
        <div class="small muted">${esc(payStatusLabel(o.payment_status))}${o.wallet_used ? ' · 👛 ' + money(o.wallet_used) : ''}</div>
        <div class="flex mt">
          <a class="btn ghost sm" href="tel:${esc(o.phone)}">📞 ${ar() ? 'اتصال' : 'Call'}</a>
          <a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${String(o.phone).replace(/[^\d]/g, '')}">💬 WhatsApp</a>
          <a class="btn ghost sm" target="_blank" rel="noopener"
            href="https://maps.google.com/?q=${o.lat && o.lng ? o.lat + ',' + o.lng : encodeURIComponent(o.address || '')}">🗺️ ${ar() ? 'خرائط' : 'Maps'}</a>
        </div>
        ${o.status === 'ready' ? `<button class="btn block mt" data-dl-out="${o.id}">🛵 ${STATUS_LABEL[state.lang].out_for_delivery}</button>` : ''}
        ${o.status === 'out_for_delivery' ? `<div class="flex mt">
          <input class="input" data-dl-code="${o.id}" inputmode="numeric" maxlength="4" placeholder="🔑 ${ar() ? 'رمز التسليم' : 'Delivery code'}" style="flex:1">
          <button class="btn" data-dl-done="${o.id}">✓ ${STATUS_LABEL[state.lang].delivered}</button></div>` : ''}
      </div>`).join('')}</div>`
      : `<div class="empty"><div class="ic">🛵</div><h3>${ar() ? 'مفيش طلبات مسندة ليك دلوقتي' : 'No orders assigned to you right now'}</h3></div>`;
    const patch = async (id, payload) => {
      try { await api('/api/admin/orders/' + id, { method: 'PATCH', body: payload });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    };
    $$('[data-dl-out]', body).forEach(b => b.onclick = () => patch(b.dataset.dlOut, { status: 'out_for_delivery' }));
    $$('[data-dl-done]', body).forEach(b => b.onclick = () => {
      const code = $(`[data-dl-code="${b.dataset.dlDone}"]`, body)?.value.trim();
      if (!code) { toast(ar() ? 'اكتب رمز التسليم من العميل' : 'Enter the customer delivery code', 'error'); return; }
      patch(b.dataset.dlDone, { status: 'delivered', delivery_code: code });
    });
    enhanceTables(body);
  };
  $('#dl-refresh', body).onclick = load;
  state.adminReload = load;
  load();
}
async function adminWallet(body, params = {}) {
  body.innerHTML = adminHead('👛 ' + (ar() ? 'محافظ العملاء' : 'Customer wallets')) + `
    <div id="wallet-summary"></div>
    <div class="toolbar"><input class="input grow" id="wallet-q" value="${esc(params.q || '')}"
      placeholder="🔎 ${ar() ? 'اسم أو هاتف أو بريد العميل' : 'Customer name, phone or email'}"></div>
    <div id="wallet-list"><div class="spinner"></div></div>
    <div id="wallet-tx" class="mt"></div>`;
  const load = async () => {
    const d = await api('/api/admin/wallet?q=' + encodeURIComponent($('#wallet-q', body).value));
    $('#wallet-summary', body).innerHTML = `<div class="grid grid-3 mb">
      <div class="card stat"><div class="ic">👛</div><div class="stat-text">
        <span class="muted">${ar() ? 'إجمالي التزامات المحافظ' : 'Total wallet liability'}</span><b>${money(d.liability)}</b></div></div>
      <div class="card stat"><div class="ic">👥</div><div class="stat-text">
        <span class="muted">${ar() ? 'عملاء معاهم رصيد' : 'Customers with balance'}</span><b>${d.customers_with_balance}</b></div></div>
      <div class="card stat"><div class="ic">🧾</div><div class="stat-text">
        <span class="muted">${ar() ? 'آخر حركات' : 'Recent activity'}</span><b>${d.transactions.length}</b></div></div></div>`;
    $('#wallet-list', body).innerHTML = d.customers.length ? `<div class="card tbl-wrap"><table class="tbl">
      <tr><th>${t('name')}</th><th>${t('phone')}</th><th>👛 ${ar() ? 'الرصيد' : 'Balance'}</th><th>⭐</th><th></th></tr>
      ${d.customers.map(u => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.email || '')}</div></td>
        <td>${esc(u.phone || '')}</td><td><b>${money(u.wallet_balance)}</b></td><td>${u.points}</td>
        <td>${can('wallet.manage') ? `<button class="btn ghost sm" data-wallet-adjust="${u.id}|${esc(u.name)}">${ar() ? 'شحن / خصم' : 'Adjust'}</button>` : ''}</td></tr>`).join('')}
      </table></div>` : `<div class="empty"><div class="ic">👛</div><h3>${t('no_results')}</h3></div>`;
    $('#wallet-tx', body).innerHTML = `<div class="card"><h3>${ar() ? 'آخر حركات المحافظ' : 'Recent wallet activity'}</h3>
      ${d.transactions.length ? d.transactions.slice(0, 30).map(x => `<div class="spread small wallet-tx">
        <span><b>${esc(x.user_name || '—')}</b> <span class="muted">${esc(x.reason || x.kind)} · ${fmtDate(x.created_at)}</span></span>
        <b style="color:${x.amount >= 0 ? 'var(--success)' : 'var(--danger)'}">${x.amount >= 0 ? '+' : ''}${money(x.amount)}</b></div>`).join('')
        : `<p class="muted small">${t('no_results')}</p>`}</div>`;
    $$('[data-wallet-adjust]', body).forEach(b => b.onclick = () => {
      const [id, name] = b.dataset.walletAdjust.split('|');
      const box = openModal(`<h3>👛 ${esc(name)}</h3>
        <div class="field"><label>${ar() ? 'المبلغ (+ شحن، − خصم)' : 'Amount (+ credit, − debit)'}</label>
          <input class="input" type="number" step="0.01" id="wa-amount" placeholder="100 أو -50"></div>
        <div class="field"><label>${ar() ? 'السبب (لازم)' : 'Reason (required)'}</label>
          <input class="input" id="wa-reason" maxlength="300"></div>
        <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
        <button class="btn" id="wa-save">${t('save')}</button></div>`);
      $('[data-close]', box).onclick = closeModal;
      $('#wa-save', box).onclick = async e => {
        busy(e.currentTarget);
        try {
          const r = await api('/api/admin/wallet/adjust', { method: 'POST', body: {
            user_id: id, amount: Number($('#wa-amount', box).value), reason: $('#wa-reason', box).value } });
          closeModal(); toast('👛 ' + money(r.balance), 'success'); load();
        } catch (err) { toast(friendlyError(err), 'error'); busy(e.currentTarget, false); }
      };
    });
    enhanceTables(body);
  };
  let timer;
  $('#wallet-q', body).oninput = () => { clearTimeout(timer); timer = setTimeout(load, 300); };
  state.adminReload = load;
  load();
}
async function adminGiftCards(body, params = {}) {
  let status = params.status || '', q = params.q || '';
  const labels = { active: ar() ? 'نشطة' : 'Active', redeemed: ar() ? 'اتشحنت' : 'Redeemed',
    disabled: ar() ? 'موقوفة' : 'Disabled', expired: ar() ? 'منتهية' : 'Expired' };
  body.innerHTML = adminHead('🎁 ' + t('giftcards'),
    can('giftcards.manage') ? `<button class="btn sm" id="gc-add">➕ ${ar() ? 'بطاقة جديدة' : 'New card'}</button>` : '') + `
    <div id="gc-summary"></div>
    <div class="tabs">${[['', t('all')], ['active', labels.active], ['redeemed', labels.redeemed],
      ['disabled', labels.disabled], ['expired', labels.expired]]
      .map(([k, label]) => `<button class="chip ${k === status ? 'active' : ''}" data-gc-status="${k}">${label}</button>`).join('')}</div>
    <div class="toolbar"><input class="input grow" id="gc-q" value="${esc(q)}" placeholder="🔎 GIFT-XXXX-XXXX"></div>
    <div id="gc-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const d = await api('/api/admin/gift-cards?status=' + encodeURIComponent(status) + '&q=' + encodeURIComponent(q));
    $('#gc-summary', body).innerHTML = `<div class="flex mb">
      <span class="chip static">🎁 ${labels.active}: <b>${d.summary.active_count}</b> · ${money(d.summary.active_value)}</span>
      <span class="chip static">✓ ${labels.redeemed}: <b>${d.summary.redeemed_count}</b></span></div>`;
    $('#gc-list', body).innerHTML = d.gift_cards.length ? `<div class="card tbl-wrap"><table class="tbl">
      <tr><th>${ar() ? 'الكود' : 'Code'}</th><th>${ar() ? 'القيمة' : 'Value'}</th><th>${t('status')}</th>
      <th>${ar() ? 'الانتهاء' : 'Expires'}</th><th>${ar() ? 'اتشحنت بواسطة' : 'Redeemed by'}</th><th></th></tr>
      ${d.gift_cards.map(g => `<tr><td><b>${esc(g.code)}</b>
        <button class="link-btn" data-copy-code="${esc(g.code)}">📋</button>
        ${g.note ? `<div class="small muted">${esc(g.note)}</div>` : ''}</td>
        <td><b>${money(g.amount)}</b></td>
        <td><span class="status-pill ${g.display_status === 'active' ? 'st-delivered' : g.display_status === 'redeemed' ? 'st-preparing' : 'st-cancelled'}">${labels[g.display_status] || esc(g.display_status)}</span></td>
        <td class="small">${g.expires_at ? fmtDate(g.expires_at) : '—'}</td>
        <td class="small">${esc(g.redeemed_name || '—')}${g.redeemed_at ? `<div class="muted">${fmtDate(g.redeemed_at)}</div>` : ''}</td>
        <td>${can('giftcards.manage') && g.status !== 'redeemed' ? `<button class="btn ghost sm" data-gc-toggle="${g.id}|${g.status === 'active' ? 'disabled' : 'active'}">
          ${g.status === 'active' ? (ar() ? 'إيقاف' : 'Disable') : (ar() ? 'تفعيل' : 'Enable')}</button>` : ''}</td></tr>`).join('')}
      </table></div>` : `<div class="empty"><div class="ic">🎁</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-copy-code]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyCode, b.dataset.copyCode));
    $$('[data-gc-toggle]', body).forEach(b => b.onclick = async () => {
      const [id, st] = b.dataset.gcToggle.split('|');
      try { await api('/api/admin/gift-cards/' + id, { method: 'PATCH', body: { status: st } });
        toast(t('saved') + ' ✓', 'success'); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
    enhanceTables(body);
  };
  $$('[data-gc-status]', body).forEach(b => b.onclick = () => {
    status = b.dataset.gcStatus;
    $$('[data-gc-status]', body).forEach(x => x.classList.toggle('active', x === b));
    load();
  });
  let timer;
  $('#gc-q', body).oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 300); };
  const addBtn = $('#gc-add', body);
  if (addBtn) addBtn.onclick = () => {
    const box = openModal(`<h3>🎁 ${ar() ? 'بطاقة هدية جديدة' : 'New gift card'}</h3>
      <div class="field"><label>${ar() ? 'القيمة' : 'Value'} *</label>
        <input class="input" type="number" step="0.01" min="1" id="gc-amount" placeholder="200"></div>
      <div class="field"><label>${ar() ? 'كود مخصص (اختياري، فاضي = يتولد)' : 'Custom code (optional)'}</label>
        <input class="input" id="gc-code" maxlength="40" style="text-transform:uppercase"></div>
      <div class="field"><label>${ar() ? 'تنتهي في (اختياري)' : 'Expires (optional)'}</label>
        <input class="input" type="datetime-local" id="gc-expires"></div>
      <div class="field"><label>${t('notes')}</label><input class="input" id="gc-note" maxlength="300"></div>
      <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
      <button class="btn" id="gc-save">${t('save')}</button></div>`);
    $('[data-close]', box).onclick = closeModal;
    $('#gc-save', box).onclick = async e => {
      busy(e.currentTarget);
      try {
        const exp = $('#gc-expires', box).value;
        const r = await api('/api/admin/gift-cards', { method: 'POST', body: {
          amount: Number($('#gc-amount', box).value), code: $('#gc-code', box).value.trim(),
          expires_at: exp ? new Date(exp).toISOString() : '', note: $('#gc-note', box).value } });
        closeModal(); toast('🎁 ' + r.gift_card.code, 'success'); load();
      } catch (err) { toast(friendlyError(err), 'error'); busy(e.currentTarget, false); }
    };
  };
  state.adminReload = load;
  load();
}
async function adminAbandoned(body) {
  body.innerHTML = adminHead('🛒 ' + t('abandoned'),
    `<button class="btn ghost sm" id="ab-refresh">↻ ${ar() ? 'تحديث' : 'Refresh'}</button>`) +
    `<div id="ab-summary"></div><div id="ab-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const d = await api('/api/admin/abandoned-carts');
    $('#ab-summary', body).innerHTML = `<p class="muted small">${ar()
      ? `سلال حسابات مسجلة غير فارغة من أكتر من ${d.threshold_hours} ساعة، ولسه ما اتواصلناش بعد آخر تحديث لها.`
      : `Signed-in carts untouched for over ${d.threshold_hours}h with no follow-up since.`}
      ${d.count ? ' · <b>' + d.count + '</b> · ' + money(d.total_value) : ''}</p>`;
    $('#ab-list', body).innerHTML = d.carts.length ? `<div class="grid grid-2">${d.carts.map(c => `
      <div class="card"><div class="spread"><b>${esc(c.name)}</b><b>${money(c.total)}</b></div>
        <div class="small muted">${esc(c.phone || '')} · ${ar() ? 'منذ' : ''} ${c.age_hours} ${ar() ? 'ساعة' : 'h ago'} · ${fmtDate(c.updated_at)}</div>
        <div class="small mt">${c.items.map(i => `${esc(ar() ? i.name_ar : (i.name_en || i.name_ar))} × ${i.qty}${i.available ? '' : ' ⚠️'}`).join('، ')}</div>
        <div class="flex mt">
          ${c.whatsapp_url ? `<a class="btn success sm" target="_blank" rel="noopener" href="${esc(c.whatsapp_url)}">💬 WhatsApp</a>` : ''}
          ${c.phone ? `<a class="btn ghost sm" href="tel:${esc(c.phone)}">📞 ${ar() ? 'اتصال' : 'Call'}</a>` : ''}
          ${can('abandoned.manage') ? `<button class="btn ghost sm" data-ab-contacted="${c.user_id}">✓ ${ar() ? 'تم التواصل' : 'Contacted'}</button>` : ''}
        </div></div>`).join('')}</div>`
      : `<div class="empty"><div class="ic">🛒</div><h3>${ar() ? 'مفيش سلال متروكة دلوقتي' : 'No abandoned carts right now'}</h3></div>`;
    $$('[data-ab-contacted]', body).forEach(b => b.onclick = async () => {
      try { await api('/api/admin/abandoned-carts/' + b.dataset.abContacted + '/contacted', { method: 'POST', body: {} });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
  };
  $('#ab-refresh', body).onclick = load;
  state.adminReload = load;
  load();
}
async function adminShifts(body) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 29 * 86400e3).toISOString().slice(0, 10);
  body.innerHTML = adminHead('🕐 ' + t('shifts')) + `
    <div class="toolbar"><label>${t('from')} <input class="input" type="date" id="sh-from" value="${monthAgo}" style="width:auto"></label>
    <label>${t('to')} <input class="input" type="date" id="sh-to" value="${today}" style="width:auto"></label>
    <button class="btn sm" id="sh-load">${t('apply')}</button>
    <a class="btn ghost sm" id="sh-export" href="/api/admin/shifts/export">⬇️ CSV</a></div>
    <div id="sh-body"><div class="spinner"></div></div>`;
  const load = async () => {
    const from = $('#sh-from', body).value, to = $('#sh-to', body).value;
    $('#sh-export', body).href = '/api/admin/shifts/export?from=' + from + '&to=' + to;
    const d = await api('/api/admin/shifts?from=' + from + '&to=' + to);
    $('#sh-body', body).innerHTML = `
      <div class="card mb"><h3>🟢 ${ar() ? 'حاضرين دلوقتي' : 'Present now'} (${d.present.length})</h3>
        ${d.present.length ? d.present.map(r => `<div class="spread small wallet-tx">
          <span><b>${esc(r.user_name || '—')}</b> <span class="muted">${ar() ? 'من' : 'since'} ${fmtDate(r.started_at)} · ${r.hours} ${ar() ? 'ساعة' : 'h'}</span></span>
          ${can('shifts.manage') ? `<button class="btn ghost sm" data-sh-close="${r.id}">${ar() ? 'إغلاق الوردية' : 'Close shift'}</button>` : ''}
          </div>`).join('') : `<p class="muted small">${ar() ? 'محدش حاضر دلوقتي.' : 'Nobody is clocked in.'}</p>`}</div>
      <div class="grid grid-2" style="align-items:start">
        <div class="card"><h3>${ar() ? 'ساعات كل موظف في الفترة' : 'Hours per staff member'}</h3>
          ${d.totals.length ? d.totals.map(x => `<div class="spread small wallet-tx">
            <span><b>${esc(x.user_name || '—')}</b> <span class="muted">${x.shifts} ${ar() ? 'وردية' : 'shifts'}</span></span>
            <b>${x.hours} ${ar() ? 'ساعة' : 'h'}</b></div>`).join('') : `<p class="muted small">${t('no_results')}</p>`}</div>
        <div class="card tbl-wrap"><table class="tbl">
          <tr><th>${t('name')}</th><th>${ar() ? 'البداية' : 'Start'}</th><th>${ar() ? 'النهاية' : 'End'}</th><th>${ar() ? 'ساعات' : 'Hours'}</th></tr>
          ${d.shifts.slice(0, 100).map(r => `<tr><td><b>${esc(r.user_name || '—')}</b>
            ${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ''}</td>
            <td class="small">${fmtDate(r.started_at)}</td>
            <td class="small">${r.ended_at ? fmtDate(r.ended_at) : '🟢 ' + (ar() ? 'شغالة' : 'open')}</td>
            <td>${r.hours}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${t('no_results')}</td></tr>`}
        </table></div>
      </div>`;
    $$('[data-sh-close]', body).forEach(b => b.onclick = async () => {
      if (!await confirmDialog(ar() ? 'إغلاق وردية الموظف دلوقتي؟' : 'Close this shift now?')) return;
      try { await api('/api/admin/shifts/' + b.dataset.shClose + '/close', { method: 'POST', body: {} });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
    enhanceTables(body);
  };
  $('#sh-load', body).onclick = load;
  state.adminReload = load;
  load();
}

async function adminReservations(body, params = {}) {
  let status = params.status || '', q = params.q || '';
  const labels = { pending: ar() ? 'قيد المراجعة' : 'Under review', confirmed: ar() ? 'مؤكد' : 'Confirmed',
    rejected: ar() ? 'مرفوض' : 'Rejected', cancelled: ar() ? 'ملغي' : 'Cancelled', arrived: ar() ? 'حضر' : 'Arrived' };
  body.innerHTML = adminHead('' + t('reservations')) + `
    <div class="tabs">${[['', t('all')], ['pending', labels.pending], ['confirmed', labels.confirmed],
      ['arrived', labels.arrived], ['rejected', labels.rejected], ['cancelled', labels.cancelled]]
      .map(([k, label]) => `<button class="chip ${k === status ? 'active' : ''}" data-res-status="${k}">${label}</button>`).join('')}</div>
    <div class="toolbar"><input class="input grow" id="res-q" value="${esc(q)}"
      placeholder="🔎 ${ar() ? 'رقم الحجز أو الاسم أو الهاتف' : 'Code, name or phone'}"></div>
    <div id="res-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const { reservations } = await api('/api/admin/reservations?status=' + encodeURIComponent(status) + '&q=' + encodeURIComponent(q));
    $('#res-list', body).innerHTML = reservations.length ? `<div class="grid grid-2">${reservations.map(r => `
      <div class="card"><div class="spread"><b>${esc(r.code)}</b>
        <span class="status-pill st-${r.status === 'confirmed' || r.status === 'arrived' ? 'delivered' : r.status === 'pending' ? 'preparing' : 'cancelled'}">${labels[r.status] || esc(r.status)}</span></div>
        <div class="small"><b>${esc(r.customer_name)}</b> · ${esc(r.phone)}</div>
        <div class="small muted">🕐 ${fmtDate(r.reserved_at)} · 🏪 ${esc(ar() ? r.branch_name_ar : (r.branch_name_en || r.branch_name_ar))} · 👥 ${r.guests}</div>
        ${r.notes ? `<div class="small">📝 ${esc(r.notes)}</div>` : ''}
        ${can('reservations.manage') && !['arrived', 'cancelled', 'rejected'].includes(r.status) ? `
        <div class="field mt"><label>${ar() ? 'ملاحظة داخلية' : 'Internal note'}</label>
          <input class="input" data-res-note="${r.id}" value="${esc(r.internal_notes || '')}"></div>` : r.internal_notes ? `<div class="small muted">${esc(r.internal_notes)}</div>` : ''}
        <div class="flex mt">
          <button class="btn ghost sm" data-copy-code="${esc(r.code)}">📋 ${ar() ? 'نسخ' : 'Copy'}</button>
          <a class="btn ghost sm" href="tel:${esc(r.phone)}">📞</a>
          <a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${String(r.phone).replace(/[^\d]/g, '')}">💬 WhatsApp</a>
          ${can('reservations.manage') && r.status === 'pending' ? `<button class="btn sm" data-res-act="${r.id}|confirmed">✓ ${labels.confirmed}</button>
            <button class="btn ghost sm" data-res-act="${r.id}|rejected">${labels.rejected}</button>` : ''}
          ${can('reservations.manage') && r.status === 'confirmed' ? `<button class="btn sm" data-res-act="${r.id}|arrived">✓ ${labels.arrived}</button>
            <button class="btn ghost sm" data-res-act="${r.id}|cancelled">${labels.cancelled}</button>` : ''}
          ${can('reservations.manage') && !['arrived', 'cancelled', 'rejected'].includes(r.status) ? `<button class="btn ghost sm" data-res-save="${r.id}">${t('save')}</button>` : ''}
        </div></div>`).join('')}</div>`
      : `<div class="empty"><div class="ic">🪑</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-copy-code]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyCode, b.dataset.copyCode));
    const patch = async (id, payload) => {
      try { await api('/api/admin/reservations/' + id, { method: 'PATCH', body: payload });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    };
    $$('[data-res-act]', body).forEach(b => b.onclick = () => {
      const [id, st] = b.dataset.resAct.split('|');
      patch(id, { status: st, internal_notes: $(`[data-res-note="${id}"]`, body)?.value || '' });
    });
    $$('[data-res-save]', body).forEach(b => b.onclick = () =>
      patch(b.dataset.resSave, { internal_notes: $(`[data-res-note="${b.dataset.resSave}"]`, body)?.value || '' }));
  };
  $$('[data-res-status]', body).forEach(b => b.onclick = () => {
    status = b.dataset.resStatus;
    $$('[data-res-status]', body).forEach(x => x.classList.toggle('active', x === b));
    load();
  });
  let timer;
  $('#res-q', body).oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 300); };
  state.adminReload = load;
  load();
}
async function adminCatering(body, params = {}) {
  let status = params.status || '', q = params.q || '';
  const labels = { new: ar() ? 'جديد' : 'New', contacted: ar() ? 'تم التواصل' : 'Contacted',
    confirmed: ar() ? 'مؤكد' : 'Confirmed', cancelled: ar() ? 'ملغي' : 'Cancelled' };
  body.innerHTML = adminHead('' + t('catering')) + `
    <div class="tabs">${[['', t('all')], ['new', labels.new], ['contacted', labels.contacted],
      ['confirmed', labels.confirmed], ['cancelled', labels.cancelled]]
      .map(([k, label]) => `<button class="chip ${k === status ? 'active' : ''}" data-cat-status="${k}">${label}</button>`).join('')}</div>
    <div class="toolbar"><input class="input grow" id="cat-q" value="${esc(q)}"
      placeholder="🔎 ${ar() ? 'رقم الطلب أو الاسم أو الهاتف' : 'Code, name or phone'}"></div>
    <div id="cat-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const { catering } = await api('/api/admin/catering?status=' + encodeURIComponent(status) + '&q=' + encodeURIComponent(q));
    $('#cat-list', body).innerHTML = catering.length ? `<div class="grid grid-2">${catering.map(c => `
      <div class="card"><div class="spread"><b>${esc(c.code)}</b>
        <span class="status-pill st-${c.status === 'confirmed' ? 'delivered' : c.status === 'cancelled' ? 'cancelled' : 'preparing'}">${labels[c.status] || esc(c.status)}</span></div>
        <div class="small"><b>${esc(c.customer_name)}</b> · ${esc(c.phone)}</div>
        <div class="small muted">🗓️ ${fmtDate(c.event_date)} · 👥 ${c.guests}${c.budget ? ' · ' + (ar() ? 'ميزانية تقريبية ' : 'budget ') + money(c.budget) : ''}</div>
        <div class="small">${esc(c.details)}</div>
        ${can('catering.manage') ? `<div class="field mt"><label>${ar() ? 'ملاحظة داخلية' : 'Internal note'}</label>
          <input class="input" data-cat-note="${c.id}" value="${esc(c.internal_notes || '')}"></div>`
          : c.internal_notes ? `<div class="small muted">${esc(c.internal_notes)}</div>` : ''}
        <div class="flex mt">
          <button class="btn ghost sm" data-copy-code="${esc(c.code)}">📋 ${ar() ? 'نسخ' : 'Copy'}</button>
          <a class="btn ghost sm" href="tel:${esc(c.phone)}">📞 ${ar() ? 'اتصال' : 'Call'}</a>
          <a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${String(c.phone).replace(/[^\d]/g, '')}">💬 WhatsApp</a>
          ${can('catering.manage') && c.status === 'new' ? `<button class="btn sm" data-cat-act="${c.id}|contacted">${labels.contacted}</button>` : ''}
          ${can('catering.manage') && ['new', 'contacted'].includes(c.status) ? `<button class="btn sm" data-cat-act="${c.id}|confirmed">✓ ${labels.confirmed}</button>
            <button class="btn ghost sm" data-cat-act="${c.id}|cancelled">${labels.cancelled}</button>` : ''}
          ${can('catering.manage') ? `<button class="btn ghost sm" data-cat-save="${c.id}">${t('save')}</button>` : ''}
        </div></div>`).join('')}</div>`
      : `<div class="empty"><div class="ic">🎉</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-copy-code]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyCode, b.dataset.copyCode));
    const patch = async (id, payload) => {
      try { await api('/api/admin/catering/' + id, { method: 'PATCH', body: payload });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    };
    $$('[data-cat-act]', body).forEach(b => b.onclick = () => {
      const [id, st] = b.dataset.catAct.split('|');
      patch(id, { status: st, internal_notes: $(`[data-cat-note="${id}"]`, body)?.value || '' });
    });
    $$('[data-cat-save]', body).forEach(b => b.onclick = () =>
      patch(b.dataset.catSave, { internal_notes: $(`[data-cat-note="${b.dataset.catSave}"]`, body)?.value || '' }));
  };
  $$('[data-cat-status]', body).forEach(b => b.onclick = () => {
    status = b.dataset.catStatus;
    $$('[data-cat-status]', body).forEach(x => x.classList.toggle('active', x === b));
    load();
  });
  let timer;
  $('#cat-q', body).oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 300); };
  state.adminReload = load;
  load();
}
async function adminKitchen(body) {
  body.innerHTML = adminHead('' + t('kitchen'),
    `<button class="btn ghost sm" id="kitchen-refresh">↻ ${ar() ? 'تحديث' : 'Refresh'}</button>
     <button class="btn ghost sm" id="kitchen-full">⛶ ${ar() ? 'ملء الشاشة' : 'Fullscreen'}</button>`) +
    `<p class="muted small">${ar() ? 'الطلبات المؤكدة وقيد التحضير والجاهزة، الأقدم أولًا. الصفحة تتحدث لوحدها كل 15 ثانية.' : 'Confirmed, preparing and ready orders, oldest first. Refreshes every 15 seconds.'}</p>
     <div id="kitchen-board"><div class="spinner"></div></div>`;
  const canUpdate = can('kitchen.update') || can('orders.manage');
  const load = async () => {
    const board = $('#kitchen-board', body);
    if (!board) return;
    try {
      const { orders } = await api('/api/admin/orders');
      const active = orders.filter(o => ['confirmed', 'preparing', 'ready'].includes(o.status))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      board.innerHTML = active.length ? `<div class="kitchen-grid">${active.map(o => `
        <article class="kitchen-card st-border-${o.status}">
          <div class="spread"><b class="kitchen-code">${esc(o.code)}</b>${statusPill(o.status)}</div>
          <div class="kitchen-meta">${esc(o.customer_name)} · ${o.fulfillment === 'delivery' ? t('delivery') : t('pickup')} · <b>${elapsedLabel(o.created_at)}</b></div>
          <ul class="kitchen-items">${o.items.map(i => `<li><b>${i.qty} ×</b> ${esc(ar() ? i.name_ar : (i.name_en || i.name_ar))}
            ${i.options?.length ? `<small>${esc(i.options.map(x => ar() ? x.name_ar : (x.name_en || x.name_ar)).join('، '))}</small>` : ''}
            ${i.removed ? `<small class="kitchen-warn">${ar() ? 'بدون' : 'Without'}: ${esc(i.removed)}</small>` : ''}
            ${i.notes ? `<small class="kitchen-warn">📝 ${esc(i.notes)}</small>` : ''}</li>`).join('')}</ul>
          ${o.notes ? `<div class="kitchen-note">📝 ${esc(o.notes)}</div>` : ''}
          <div class="flex">
            ${canUpdate && o.status === 'confirmed' ? `<button class="btn kitchen-action" data-kitchen-status="preparing" data-order-id="${o.id}">${ar() ? 'ابدأ التحضير' : 'Start preparing'}</button>` : ''}
            ${canUpdate && o.status === 'preparing' ? `<button class="btn success kitchen-action" data-kitchen-status="ready" data-order-id="${o.id}">${ar() ? 'جاهز ✓' : 'Ready ✓'}</button>` : ''}
            ${o.status === 'ready' ? `<span class="tag new" style="font-size:.95rem">${ar() ? 'جاهز للاستلام / التوصيل' : 'Ready for pickup / delivery'}</span>` : ''}
            <button class="btn ghost" data-kitchen-label="${o.id}">🖨️ ${ar() ? 'ملصق' : 'Label'}</button>
          </div>
        </article>`).join('')}</div>`
        : `<div class="empty"><div class="ic">👨‍🍳</div><h3>${ar() ? 'مفيش طلبات في المطبخ دلوقتي' : 'No orders in the kitchen right now'}</h3></div>`;
      $$('[data-kitchen-status]', board).forEach(b => b.onclick = async () => {
        busy(b);
        try {
          await api('/api/admin/orders/' + b.dataset.orderId, { method: 'PATCH', body: { status: b.dataset.kitchenStatus } });
          toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load();
        } catch (e) { toast(friendlyError(e), 'error'); busy(b, false); }
      });
      $$('[data-kitchen-label]', board).forEach(b => b.onclick = () => {
        const o = active.find(x => x.id === b.dataset.kitchenLabel);
        if (o) showKitchenLabel(o);
      });
    } catch (e) {
      board.innerHTML = `<div class="empty error-box"><div class="ic">⚠️</div><h3>${esc(friendlyError(e))}</h3></div>`;
    }
  };
  state.adminReload = load;
  $('#kitchen-refresh', body).onclick = load;
  $('#kitchen-full', body).onclick = () => {
    const el = $('#admin-body');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el?.requestFullscreen?.().catch(() => toast(ar() ? 'ملء الشاشة غير متاح هنا' : 'Fullscreen unavailable here', 'error'));
  };
  clearInterval(adminKitchen.timer);
  adminKitchen.timer = setInterval(() => {
    if (!location.hash.startsWith('#/admin/kitchen')) { clearInterval(adminKitchen.timer); return; }
    if (!document.hidden) load();
  }, 15000);
  load();
}
function showKitchenLabel(o) {
  const box = openModal(`<div class="kitchen-label print-area">
      <div class="spread"><b style="font-size:1.5rem">${esc(o.code)}</b><span>${fmtDate(o.created_at)}</span></div>
      <div>${esc(o.customer_name)} · ${esc(o.phone)} · ${o.fulfillment === 'delivery' ? t('delivery') : t('pickup')}</div>
      ${o.address ? `<div class="small">${esc(o.address)}</div>` : ''}
      <hr>
      ${o.items.map(i => `<div class="label-item"><b>${i.qty} × ${esc(ar() ? i.name_ar : (i.name_en || i.name_ar))}</b>
        ${i.options?.length ? `<div class="small">${esc(i.options.map(x => ar() ? x.name_ar : (x.name_en || x.name_ar)).join('، '))}</div>` : ''}
        ${i.removed ? `<div class="small"><b>${ar() ? 'بدون' : 'Without'}: ${esc(i.removed)}</b></div>` : ''}
        ${i.notes ? `<div class="small">📝 ${esc(i.notes)}</div>` : ''}</div>`).join('')}
      ${o.notes ? `<hr><div><b>📝 ${esc(o.notes)}</b></div>` : ''}
      <hr><div class="spread"><span>${t('grand_total')}</span><b>${money(o.total)}</b></div>
    </div>
    <div class="flex mt" style="justify-content:flex-end">
      <button class="btn ghost" data-close>${t('cancel')}</button>
      <button class="btn" onclick="window.print()">🖨️ ${t('print')}</button></div>`, true);
  $$('[data-close]', box).forEach(el => el.onclick = closeModal);
}
function bindAdminShortcuts() {
  if (state.shortcutsBound) return;
  state.shortcutsBound = true;
  document.addEventListener('keydown', e => {
    if (!location.hash.startsWith('#/admin') || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable) return;
    const key = e.key.toLowerCase();
    const go = section => { location.hash = '#/admin/' + section; };
    if (key === '/') { e.preventDefault(); $('.admin-search')?.classList.add('open'); $('#admin-global-q')?.focus(); }
    else if (key === 'd') go('dashboard');
    else if (key === 'o') go('orders');
    else if (key === 'k') go('kitchen');
    else if (key === 'p') go('products');
    else if (key === 'c') go('customers');
    else if (key === 'r') go('reports');
    else if (key === 's') go('settings');
    else if (key === '?') {
      const rows = [['/', ar() ? 'بحث عام' : 'Global search'], ['D', t('dashboard')], ['O', t('orders')],
        ['K', t('kitchen')], ['P', t('products')], ['C', t('customers')], ['R', t('reports')], ['S', t('settings')]];
      const box = openModal(`<h3>⌨️ ${ar() ? 'اختصارات لوحة الإدارة' : 'Admin shortcuts'}</h3>
        <div class="shortcut-list">${rows.map(([k, label]) => `<div><kbd>${k}</kbd><span>${esc(label)}</span></div>`).join('')}</div>
        <div class="flex mt" style="justify-content:flex-end"><button class="btn" data-close>${t('cancel')}</button></div>`);
      $$('[data-close]', box).forEach(el => el.onclick = closeModal);
    }
  });
}
function bindAdminTools(app) {
  const soundBtn = $('#admin-sound', app);
  if (soundBtn) soundBtn.onclick = () => {
    const next = !adminSoundOn();
    localStorage.setItem('adminSound', next ? '1' : '0');
    soundBtn.setAttribute('aria-pressed', String(next));
    const ic = $('#admin-sound-ic', soundBtn);
    if (ic) ic.textContent = next ? '🔔' : '🔕';
    if (next) playOrderBeep();
    toast(next ? (state.lang === 'ar' ? 'تنبيه صوتي للطلبات الجديدة مفعّل' : 'New-order sound on')
               : (state.lang === 'ar' ? 'تنبيه الطلبات صامت' : 'Order alerts muted'));
  };
  const searchToggle = $('#admin-search-toggle', app);
  if (searchToggle) searchToggle.onclick = () => {
    const box = $('.admin-search', app);
    const open = box.classList.toggle('open');
    if (open) $('#admin-global-q', app)?.focus();
  };
  const themeBtn = $('#admin-theme', app);
  if (themeBtn) themeBtn.onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', state.theme);
    applySettings(); renderShell(); router();
  };
  const langBtn = $('#admin-lang', app);
  if (langBtn) langBtn.onclick = () => {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    localStorage.setItem('lang', state.lang);
    renderShell(); router();
  };
  const input = $('#admin-global-q', app), results = $('#admin-global-results', app);
  if (!input || !results) return;
  let timer;
  input.oninput = () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      try {
        const d = await api('/api/admin/search?q=' + encodeURIComponent(q));
        const group = (title, items) => items.length
          ? `<div class="asr-group">${title}</div>` + items.join('') : '';
        results.innerHTML =
          group('📦 ' + t('orders'), d.orders.map(o =>
            `<a href="#/admin/orders?q=${encodeURIComponent(o.code)}"><b>${esc(o.code)}</b><small>${esc(o.customer_name)} · ${money(o.total)}</small>${statusPill(o.status)}</a>`)) +
          group('🍽️ ' + t('products'), d.products.map(pr =>
            `<a href="#/admin/products?q=${encodeURIComponent(state.lang === 'ar' ? pr.name_ar : (pr.name_en || pr.name_ar))}"><b>${esc(state.lang === 'ar' ? pr.name_ar : (pr.name_en || pr.name_ar))}</b><small>${money(pr.price)}</small></a>`)) +
          group('🪑 ' + t('reservations'), (d.reservations || []).map(r =>
            `<a href="#/admin/reservations?q=${encodeURIComponent(r.code)}"><b>${esc(r.code)}</b><small>${esc(r.customer_name)} · ${r.guests} ${ar() ? 'أفراد' : 'guests'} · ${fmtDate(r.reserved_at)}</small></a>`)) +
          group('🎉 ' + t('catering'), (d.catering || []).map(c =>
            `<a href="#/admin/catering?q=${encodeURIComponent(c.code)}"><b>${esc(c.code)}</b><small>${esc(c.customer_name)} · ${c.guests} ${ar() ? 'أفراد' : 'guests'} · ${fmtDate(c.event_date)}</small></a>`)) +
          group('🎁 ' + t('giftcards'), (d.gift_cards || []).map(g =>
            `<a href="#/admin/giftcards?q=${encodeURIComponent(g.code)}"><b>${esc(g.code)}</b><small>${money(g.amount)} · ${esc(g.status)}</small></a>`)) +
          group('🛒 ' + t('abandoned'), (d.abandoned_carts || []).map(c =>
            `<a href="#/admin/abandoned"><b>${esc(c.name)}</b><small>${esc(c.phone || '')} · ${money(c.total)}</small></a>`)) +
          group('👥 ' + t('customers'), d.customers.map(c =>
            `<a href="#/admin/customers?q=${encodeURIComponent(c.phone || c.name)}"><b>${esc(c.name)}</b><small>${esc(c.phone || c.email || '')}</small></a>`)) ||
          `<div class="asr-empty">${t('no_results')}</div>`;
        results.hidden = false;
        $$('a', results).forEach(a => a.onclick = () => { results.hidden = true; });
      } catch (e) {
        results.innerHTML = `<div class="asr-empty">${esc(friendlyError(e))}</div>`;
        results.hidden = false;
      }
    }, 300);
  };
  input.onfocus = () => { if (results.innerHTML) results.hidden = false; };
  document.addEventListener('click', e => {
    if (!e.target.closest('.admin-search')) results.hidden = true;
  }, { once: true });
}
function adminHead(title, actions = '') {
  return `<div class="spread admin-head"><h2>${title}</h2><div class="flex">${actions}</div></div>`;
}
async function adminDashboard(body) {
  const d = await api('/api/admin/dashboard');
  const max = Math.max(1, ...d.series.map(x => x.sales));
  let statIdx = 0;
  const delta = (nowV, prevV) => {
    if (!prevV) return nowV ? `<span class="delta up">▲ ${state.lang === 'ar' ? 'جديد اليوم' : 'new today'}</span>` : '';
    const pct = Math.round((nowV - prevV) / prevV * 100);
    return `<span class="delta ${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% ${state.lang === 'ar' ? 'عن أمس' : 'vs yesterday'}</span>`;
  };
  const stat = (ic, label, value, sub = '') => `<div class="card stat tone-${(statIdx++ % 4) + 1}"><div class="ic">${ic}</div><div class="stat-text"><span class="muted">${label}</span><b>${value}</b>${sub}</div></div>`;
  const arL = state.lang === 'ar';
  body.innerHTML = adminHead('' + t('dashboard')) + `
    <div class="grid grid-4 admin-stats">
      ${stat('💰', arL ? 'مبيعات اليوم' : 'Sales today', money(d.today_sales), delta(d.today_sales, d.yesterday_sales || 0))}
      ${stat('📦', arL ? 'طلبات اليوم' : 'Orders today', d.today_orders, delta(d.today_orders, d.yesterday_orders || 0))}
      ${stat('🆕', t('new_orders'), d.new_orders)}
      ${stat('🧾', t('avg_order'), money(d.avg_order))}
      ${stat('📈', arL ? 'مبيعات 7 أيام' : 'Sales · 7 days', money(d.week_sales))}
      ${stat('🗓️', arL ? 'مبيعات 30 يوم' : 'Sales · 30 days', money(d.month_sales))}
      ${stat('👥', t('customers'), d.customers)}
      ${stat('✅', t('completed') + ' / ' + t('cancelled'), d.completed_orders + ' / ' + d.cancelled_orders)}
    </div>
    ${(d.wallet_liability != null || d.present_staff != null) ? `<div class="flex mt">
      ${d.wallet_liability != null ? `<a class="chip static" href="#/admin/wallet">👛 ${arL ? 'التزامات المحافظ' : 'Wallet liability'}: <b>${money(d.wallet_liability)}</b></a>` : ''}
      ${d.gift_cards_active != null ? `<a class="chip static" href="#/admin/giftcards">🎁 ${arL ? 'بطاقات هدايا نشطة' : 'Active gift cards'}: <b>${d.gift_cards_active}</b></a>` : ''}
      ${d.present_staff != null ? `<a class="chip static" href="#/admin/shifts">🕐 ${arL ? 'حاضرين دلوقتي' : 'Present now'}: <b>${d.present_staff}</b></a>` : ''}
    </div>` : ''}
    ${(() => { const a = d.attention || {};
      const items = [
        a.late_orders ? ['#/admin/orders?filter=late', a.late_orders, arL ? 'طلب متأخر عن وقته' : 'late orders'] : null,
        a.new_orders ? ['#/admin/orders?status=new', a.new_orders, arL ? 'طلب جديد مستني التأكيد' : 'new orders awaiting confirmation'] : null,
        a.pending_reservations ? ['#/admin/reservations?status=pending', a.pending_reservations, arL ? 'حجز طاولة قيد المراجعة' : 'table bookings to review'] : null,
        a.new_catering ? ['#/admin/catering?status=new', a.new_catering, arL ? 'طلب مناسبة جديد' : 'new catering requests'] : null,
        a.pending_payments ? ['#/admin/payments', a.pending_payments, arL ? 'إثبات دفع بانتظار المراجعة' : 'payment proofs to review'] : null,
        a.pending_reviews ? ['#/admin/reviews', a.pending_reviews, arL ? 'تقييم بانتظار المراجعة' : 'reviews to moderate'] : null,
        a.abandoned_carts ? ['#/admin/abandoned', a.abandoned_carts, arL ? 'سلة متروكة تستاهل متابعة' : 'abandoned carts to follow up'] : null,
        a.partially_paid ? ['#/admin/orders?filter=payment_pending', a.partially_paid, arL ? 'طلب مدفوع جزئيًا' : 'partially paid orders'] : null,
        a.low_stock ? ['#/admin/products?stock=low', a.low_stock, arL ? 'صنف مخزونه منخفض' : 'items low on stock'] : null,
        a.out_of_stock ? ['#/admin/products?stock=out', a.out_of_stock, arL ? 'صنف نافد' : 'items out of stock'] : null,
      ].filter(Boolean);
      return items.length ? `<div class="card mt attention-card"><h3>${arL ? 'محتاج انتباهك' : 'Needs your attention'}</h3>
        <div class="attention-grid">${items.map(([href, n, label]) =>
          `<a class="attention-item" href="${href}"><b>${n}</b><span>${label}</span></a>`).join('')}</div>
        ${d.low_stock.length ? `<div class="small muted mt">${d.low_stock.slice(0, 5).map(p => esc(arL ? p.name_ar : (p.name_en || p.name_ar)) + ' (' + p.stock + ')').join(' · ')}</div>` : ''}
      </div>` : `<div class="card mt attention-card ok"><span>✓ ${arL ? 'كله تمام، مفيش حاجة مستنية' : 'All clear, nothing waiting'}</span></div>`;
    })()}
    <div class="grid grid-2 mt">
      <div class="card"><div class="spread"><h3>🔥 ${arL ? 'الأكثر مبيعًا اليوم' : 'Top today'}</h3>
        <a class="btn ghost sm" href="#/admin/reports">${t('reports')}</a></div>
        ${(d.top_today || []).length ? d.top_today.map(x => `<div class="spread small" style="padding:.3rem 0;border-bottom:1px dashed var(--border)">
          <span>${esc(arL ? x.name_ar : (x.name_en || x.name_ar))}</span><b>${x.qty} · ${money(x.revenue)}</b></div>`).join('')
          : `<p class="muted small">${arL ? 'لسه مفيش مبيعات النهاردة' : 'No sales yet today'}</p>`}
        ${(d.top_week || []).length ? `<h4 class="mt">${arL ? 'الأسبوع ده' : 'This week'}</h4>` +
          d.top_week.map(x => `<div class="spread small" style="padding:.3rem 0;border-bottom:1px dashed var(--border)">
          <span>${esc(arL ? x.name_ar : (x.name_en || x.name_ar))}</span><b>${x.qty} · ${money(x.revenue)}</b></div>`).join('') : ''}
      </div>
      <div class="card"><h3>🕐 ${arL ? 'أوقات الذروة (آخر 30 يوم)' : 'Peak hours (30 days)'}</h3>
        ${(d.peak_hours || []).length ? d.peak_hours.map(x => `<div class="spread small" style="padding:.3rem 0;border-bottom:1px dashed var(--border)">
          <span>${String(x.hour).padStart(2, '0')}:00</span><b>${x.orders} ${arL ? 'طلب' : 'orders'} · ${money(x.sales)}</b></div>`).join('')
          : `<p class="muted small">${t('no_orders')}</p>`}
        ${(d.top_branches || []).some(b => b.orders > 0) ? `<h4 class="mt">🏪 ${arL ? 'الفروع الأعلى طلبًا' : 'Busiest branches'}</h4>` +
          d.top_branches.filter(b => b.orders > 0).map(b => `<div class="spread small" style="padding:.3rem 0;border-bottom:1px dashed var(--border)">
          <span>${esc(arL ? b.name_ar : (b.name_en || b.name_ar))}</span><b>${b.orders} ${arL ? 'طلب' : 'orders'} · ${money(b.sales)}</b></div>`).join('') : ''}
        <div class="small muted mt">${arL ? 'متوسط اليوم' : 'Avg today'}: ${money(d.today_avg || 0)} · ${arL ? 'أمس' : 'yesterday'}: ${money(d.yesterday_avg || 0)}
          · ${arL ? 'إلغاءات اليوم' : 'cancelled today'}: ${d.today_cancelled || 0}</div>
      </div>
    </div>
    ${d.daily_goal ? `<div class="card mt goal-card">
      <div class="spread"><h3 style="margin:0">${arL ? 'هدف مبيعات النهاردة' : "Today's sales goal"}</h3>
      <b>${money(d.daily_goal.today)} / ${money(d.daily_goal.goal)} · ${d.daily_goal.percent}%</b></div>
      <div class="goal-track" role="progressbar" aria-valuenow="${d.daily_goal.percent}" aria-valuemin="0" aria-valuemax="100">
        <span style="width:${d.daily_goal.percent}%"></span></div>
      <div class="small muted">${d.daily_goal.percent >= 100 ? (arL ? 'وصلت للهدف، عاش' : 'Goal reached') :
        (arL ? 'باقي ' + money(Math.max(0, d.daily_goal.goal - d.daily_goal.today)) : money(Math.max(0, d.daily_goal.goal - d.daily_goal.today)) + ' to go')}</div>
    </div>` : ''}
    <div class="grid grid-2 mt">
      <div class="card"><h3>${t('sales')} — ${state.lang === 'ar' ? 'آخر 14 يوم' : 'last 14 days'}</h3>
        ${lineChartSvg(d.series)}</div>
      <div class="card"><h3>🔥 ${t('top_products')}</h3>
        ${d.top_products.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>${t('products')}</th><th>${t('qty')}</th><th>${t('sales')}</th></tr>
        ${d.top_products.map(p => `<tr><td>${esc(state.lang === 'ar' ? p.name_ar : p.name_en)}</td><td>${p.qty}</td><td>${money(p.revenue)}</td></tr>`).join('')}</table></div>`
        : `<p class="muted">${t('no_results')}</p>`}</div>
    </div>
    <div class="card mt"><h3>🧭 ${state.lang === 'ar' ? 'توزيع حالات الطلبات' : 'Order status distribution'}</h3>
      ${(() => {
        const counts = d.status_counts || {};
        const totalCount = Math.max(1, Object.values(counts).reduce((a, b) => a + b, 0));
        return Object.keys(STATUS_LABEL.ar).filter(st => counts[st]).map(st => `
          <div class="status-bar-row"><span class="sbr-label">${statusPill(st)}</span>
            <span class="sbr-track"><span class="sbr-fill st-fill-${st}" style="width:${Math.round(counts[st] / totalCount * 100)}%"></span></span>
            <b>${counts[st]}</b></div>`).join('') || `<p class="muted">${t('no_orders')}</p>`;
      })()}
    </div>
    <div class="card mt"><div class="spread"><h3>📦 ${t('recent_orders')}</h3><a class="btn ghost sm" href="#/admin/orders">${t('view_all')}</a></div>
      ${d.recent_orders.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>${t('order_code')}</th><th>${t('name')}</th><th>${t('status')}</th><th>${t('total')}</th><th>${state.lang === 'ar' ? 'الوقت' : 'Time'}</th><th>${state.lang === 'ar' ? 'إجراءات' : 'Actions'}</th></tr>
      ${d.recent_orders.map(o => `<tr><td><b>${esc(o.code)}</b></td><td>${esc(o.customer_name)}<div class="small muted">${esc(o.phone || '')}</div></td><td>${statusPill(o.status)}</td><td>${money(o.total)}</td><td>${fmtDate(o.created_at)}</td>
        <td><div class="flex" style="flex-wrap:nowrap">
          ${can('orders.manage') && o.status === 'new' ? `<button class="btn sm" data-quick-status="confirmed" data-order-id="${o.id}">✓ ${STATUS_LABEL[state.lang].confirmed}</button>` : ''}
          ${can('orders.manage') && o.status === 'confirmed' ? `<button class="btn sm" data-quick-status="preparing" data-order-id="${o.id}">👨‍🍳 ${STATUS_LABEL[state.lang].preparing}</button>` : ''}
          ${o.phone ? `<button class="icon-btn" style="width:38px;height:38px" data-copy-phone="${esc(o.phone)}" title="${state.lang === 'ar' ? 'نسخ الهاتف' : 'Copy phone'}" aria-label="${state.lang === 'ar' ? 'نسخ الهاتف' : 'Copy phone'}">📋</button>
          <a class="icon-btn" style="width:38px;height:38px" target="_blank" rel="noopener" href="https://wa.me/${String(o.phone).replace(/[^\d]/g, '')}" title="WhatsApp" aria-label="WhatsApp">💬</a>` : ''}
          <button class="icon-btn" style="width:38px;height:38px" data-invoice-id="${o.id}" title="${t('invoice')}" aria-label="${t('invoice')}">🧾</button>
        </div></td></tr>`).join('')}</table></div>`
      : `<p class="muted">${t('no_orders')}</p>`}</div>`;
  state.adminReload = () => adminDashboard(body);
  $$('[data-quick-status]', body).forEach(b => b.onclick = async () => {
    busy(b);
    try {
      await api('/api/admin/orders/' + b.dataset.orderId, { method: 'PATCH', body: { status: b.dataset.quickStatus } });
      toast(t('saved') + ' ✓', 'success');
      pollAdminLive();
      adminDashboard(body);
    } catch (e) { toast(friendlyError(e), 'error'); busy(b, false); }
  });
  $$('[data-copy-phone]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyPhone, b.dataset.copyPhone));
  $$('[data-invoice-id]', body).forEach(b => b.onclick = async () => {
    try { const { order } = await api('/api/admin/orders/' + b.dataset.invoiceId); showInvoice(order); }
    catch (e) { toast(friendlyError(e), 'error'); }
  });
  if (d.recent_activity?.length) {
    body.insertAdjacentHTML('beforeend', `<div class="card mt"><div class="spread">
      <h3>${arL ? 'آخر النشاطات' : 'Recent activity'}</h3><a class="btn ghost sm" href="#/admin/audit">${t('view_all')}</a></div>
      ${d.recent_activity.map(a => `<div class="activity-row"><span><b>${esc(a.user_name || '—')}</b>
        <span class="muted">${esc(a.action)}${a.details ? ' · ' + esc(String(a.details).slice(0, 60)) : ''}</span></span>
        <small class="muted">${elapsedLabel(a.created_at)}</small></div>`).join('')}</div>`);
  }
  enhanceTables(body);
}
async function adminOrders(body, params = {}) {
  let status = params.status || '', q = params.q || '', from = '', to = '';
  let quick = params.filter || localStorage.getItem('adminOrdersQuick') || '';
  let viewMode = localStorage.getItem('adminOrdersView') === 'kanban' ? 'kanban' : 'list';
  body.innerHTML = adminHead('' + t('orders'),
    can('reports.export') ? `<a class="btn ghost sm" href="/api/admin/export/orders">⬇️ CSV</a>` : '') + `
    <div class="toolbar">
      <input class="input grow" id="o-q" value="${esc(q)}" placeholder="🔎 ${state.lang === 'ar' ? 'رقم الطلب أو اسم العميل أو الهاتف' : 'Order code, customer or phone'}">
      <select class="input" id="o-status" style="width:auto"><option value="">${t('status')}: ${t('all')}</option>
        ${Object.keys(STATUS_LABEL.ar).map(st => `<option value="${st}" ${st === status ? 'selected' : ''}>${STATUS_LABEL[state.lang][st]}</option>`).join('')}</select>
      <input class="input" type="date" id="o-from" style="width:auto"><input class="input" type="date" id="o-to" style="width:auto">
      <span class="view-toggle" role="group" aria-label="${state.lang === 'ar' ? 'طريقة العرض' : 'View mode'}">
        <button type="button" class="chip ${viewMode === 'list' ? 'active' : ''}" id="o-view-list">☰ ${state.lang === 'ar' ? 'قائمة' : 'List'}</button>
        <button type="button" class="chip ${viewMode === 'kanban' ? 'active' : ''}" id="o-view-kanban">▦ Kanban</button>
      </span>
    </div>
    <div class="tabs" role="group" aria-label="${ar() ? 'فلاتر سريعة' : 'Quick filters'}">
      ${[['', t('all')], ['new', ar() ? 'جديد' : 'New'], ['late', ar() ? 'متأخر' : 'Late'],
         ['today', ar() ? 'اليوم' : 'Today'], ['payment_pending', ar() ? 'دفع معلق' : 'Payment pending']]
        .map(([k, label]) => `<button class="chip ${(k === 'new' ? status === 'new' && !quick : quick === k) ? 'active' : ''}" data-order-quick="${k}">${label}</button>`).join('')}
      ${can('orders.manage') ? `<span class="flex" style="margin-inline-start:auto">
        <button class="btn ghost sm" id="o-bulk-confirm" disabled>${ar() ? 'تأكيد المحدد' : 'Confirm selected'}</button>
        <button class="btn ghost sm" id="o-bulk-labels" disabled>🖨️ ${ar() ? 'ملصقات المحدد' : 'Labels'}</button></span>` : ''}
    </div><div id="o-list"><div class="spinner"></div></div>`;
  let staffList = [];
  if (can('staff.view')) { try { staffList = (await api('/api/admin/staff')).staff; } catch {} }
  const load = async () => {
    const qs = new URLSearchParams({ status, q, from, to });
    if (quick) qs.set('filter', quick);
    const { orders } = await api('/api/admin/orders?' + qs);
    if (viewMode === 'kanban') { renderKanban(orders); return; }
    $('#o-list').innerHTML = orders.length ? `<div class="card tbl-wrap"><table class="tbl">
      <tr><th>${t('order_code')}</th><th>${t('name')}</th><th>${t('branch')}</th><th>${t('status')}</th><th>${t('payment')}</th><th>${t('total')}</th><th>${state.lang === 'ar' ? 'الوقت' : 'Time'}</th><th></th></tr>
      ${orders.map(o => `<tr><td>${can('orders.manage') ? `<label class="check"><input type="checkbox" data-order-check="${o.id}" aria-label="${esc(o.code)}"></label> ` : ''}<b>${esc(o.code)}</b>
        <button class="link-btn" data-copy-code="${esc(o.code)}" aria-label="${ar() ? 'نسخ رقم الطلب' : 'Copy order code'}">📋</button>
        <div class="small muted">${o.channel === 'whatsapp' ? '💬 WhatsApp' : '🌐 Web'}${o.is_late ? ` · <span class="late-tag">⏰ ${ar() ? 'متأخر ' + o.late_minutes + ' د' : 'late ' + o.late_minutes + 'm'}</span>` : ''}</div></td>
        <td>${esc(o.customer_name)}<div class="small muted">${esc(o.phone)}</div></td>
        <td>${esc(state.lang === 'ar' ? o.branch_name_ar : o.branch_name_en)}<div class="small muted">${o.fulfillment === 'delivery' ? '🛵' : '🏪'}</div></td>
        <td>${statusPill(o.status)}</td>
        <td>${esc(state.lang === 'ar' ? o.payment_name_ar : o.payment_name_en)}<div class="small muted">${esc(payStatusLabel(o.payment_status))}${o.due_amount > 0 ? ' · ' + (ar() ? 'متبقي' : 'due') + ' ' + money(o.due_amount) : ''}</div></td>
        <td><b>${money(o.total)}</b></td><td class="small">${fmtDate(o.created_at)}</td>
        <td><div class="flex" style="flex-wrap:nowrap">
          ${can('orders.manage') && o.status === 'new' ? `<button class="btn sm" data-quick-status="confirmed" data-order-id="${o.id}">✓</button>` : ''}
          ${o.phone ? `<button class="icon-btn" style="width:38px;height:38px" data-copy-phone="${esc(o.phone)}" aria-label="${state.lang === 'ar' ? 'نسخ الهاتف' : 'Copy phone'}">📋</button>
          <a class="icon-btn" style="width:38px;height:38px" target="_blank" rel="noopener" href="https://wa.me/${String(o.phone).replace(/[^\d]/g, '')}" aria-label="WhatsApp">💬</a>` : ''}
          <button class="btn ghost sm" data-order="${o.id}">${state.lang === 'ar' ? 'التفاصيل' : 'Details'}</button></div></td></tr>`).join('')}
      </table></div>` : `<div class="empty"><div class="ic">📦</div><h3>${t('no_orders')}</h3></div>`;
    $$('[data-order]', body).forEach(b => b.onclick = () => orderDetailModal(orders.find(o => o.id === b.dataset.order), staffList, load));
    $$('[data-copy-phone]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyPhone, b.dataset.copyPhone));
    $$('[data-copy-code]', body).forEach(b => b.onclick = () => copyText(b.dataset.copyCode, b.dataset.copyCode));
    const syncBulk = () => {
      const n = $$('[data-order-check]:checked', body).length;
      const cBtn = $('#o-bulk-confirm', body), lBtn = $('#o-bulk-labels', body);
      if (cBtn) { cBtn.disabled = !n; cBtn.textContent = (ar() ? 'تأكيد المحدد' : 'Confirm selected') + (n ? ' (' + n + ')' : ''); }
      if (lBtn) lBtn.disabled = !n;
    };
    $$('[data-order-check]', body).forEach(c => c.onchange = syncBulk);
    syncBulk();
    const bulkConfirm = $('#o-bulk-confirm', body);
    if (bulkConfirm) bulkConfirm.onclick = async () => {
      const ids = $$('[data-order-check]:checked', body).map(c => c.dataset.orderCheck);
      busy(bulkConfirm);
      try {
        const r = await api('/api/admin/orders/bulk', { method: 'POST', body: { ids, action: 'confirm' } });
        toast((ar() ? 'اتأكد ' + r.updated + ' طلب' : r.updated + ' confirmed') +
          (r.skipped.length ? (ar() ? '، واتخطى ' + r.skipped.length : ', skipped ' + r.skipped.length) : ''), 'success');
        pollAdminLive(); load();
      } catch (e) { toast(friendlyError(e), 'error'); busy(bulkConfirm, false); }
    };
    const bulkLabels = $('#o-bulk-labels', body);
    if (bulkLabels) bulkLabels.onclick = () => {
      const ids = $$('[data-order-check]:checked', body).map(c => c.dataset.orderCheck);
      const picked = orders.filter(o => ids.includes(o.id));
      if (!picked.length) return;
      const box = openModal(`<div class="print-area">${picked.map(o => `<div class="kitchen-label" style="border-bottom:2px dashed var(--border);padding-bottom:1rem;margin-bottom:1rem">
        <div class="spread"><b>${esc(o.code)}</b><span>${fmtDate(o.created_at)}</span></div>
        <div>${esc(o.customer_name)} · ${esc(o.phone)}</div>
        ${o.items.map(i => `<div><b>${i.qty} × ${esc(ar() ? i.name_ar : (i.name_en || i.name_ar))}</b>
          ${i.removed ? `<div class="small"><b>${ar() ? 'بدون' : 'Without'}: ${esc(i.removed)}</b></div>` : ''}</div>`).join('')}
        ${o.notes ? `<div class="small">📝 ${esc(o.notes)}</div>` : ''}</div>`).join('')}</div>
        <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
        <button class="btn" onclick="window.print()">🖨️ ${t('print')}</button></div>`, true);
      $$('[data-close]', box).forEach(el => el.onclick = closeModal);
    };
    $$('[data-quick-status]', body).forEach(b => b.onclick = async () => {
      busy(b);
      try {
        await api('/api/admin/orders/' + b.dataset.orderId, { method: 'PATCH', body: { status: b.dataset.quickStatus } });
        toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load();
      } catch (e) { toast(friendlyError(e), 'error'); busy(b, false); }
    });
    enhanceTables(body);
  };

  const moveOrder = async (order, nextStatus) => {
    if (!nextStatus || nextStatus === order.status) return;
    const payload = { status: nextStatus };
    if (nextStatus === 'delivered' && order.fulfillment === 'delivery' && !order.delivery_code_used_at) {
      const code = prompt(ar() ? 'اكتب رمز التسليم (4 أرقام) من العميل:' : 'Enter the 4-digit delivery code:');
      if (!code) { load(); return; }
      payload.delivery_code = code.trim();
    }
    try {
      await api('/api/admin/orders/' + order.id, { method: 'PATCH', body: payload });
      toast(t('saved') + ' ✓', 'success'); pollAdminLive(); load();
    } catch (e) { toast(friendlyError(e), 'error'); load(); }
  };
  const renderKanban = orders => {
    const cols = ['new', 'reviewing', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
    const canMove = can('orders.manage') || can('kitchen.update') || can('delivery.update');
    $('#o-list').innerHTML = `<div class="kanban" aria-label="Kanban">
      ${cols.map(st => {
        const colOrders = orders.filter(o => o.status === st);
        return `<section class="kanban-col" data-kanban-col="${st}">
          <header>${statusPill(st)}<span class="kanban-count">${colOrders.length}</span></header>
          <div class="kanban-cards">
          ${colOrders.map(o => {
            const idx = STATUS_FLOW.indexOf(o.status);
            const prev = idx > 0 ? STATUS_FLOW[idx - 1] : '';
            const next = idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : '';
            return `<article class="kanban-card" draggable="${canMove && o.status !== 'delivered'}" data-kanban-card="${o.id}">
              <div class="spread"><b>${esc(o.code)}</b><b class="price" style="font-size:1rem">${money(o.total)}</b></div>
              <div class="small">${esc(o.customer_name)} · ${esc(o.phone || '')}</div>
              <div class="small muted">${o.items.reduce((a, i) => a + i.qty, 0)} ${state.lang === 'ar' ? 'منتج' : 'items'} · ${o.fulfillment === 'delivery' ? t('delivery') : t('pickup')} · ${elapsedLabel(o.created_at)}${o.is_late ? ` · <span class="late-tag">⏰ ${ar() ? 'متأخر' : 'late'}</span>` : ''}</div>
              <div class="small muted">${esc(o.items.slice(0, 3).map(i => (state.lang === 'ar' ? i.name_ar : (i.name_en || i.name_ar)) + ' × ' + i.qty).join('، '))}${o.items.length > 3 ? '…' : ''}</div>
              <div class="kanban-actions">
                ${canMove && prev ? `<button class="btn ghost sm" data-kanban-move="${o.id}|${prev}" aria-label="←">←</button>` : ''}
                <button class="btn ghost sm" data-order="${o.id}">${state.lang === 'ar' ? 'التفاصيل' : 'Details'}</button>
                ${canMove && next ? `<button class="btn sm" data-kanban-move="${o.id}|${next}">${STATUS_LABEL[state.lang][next]} →</button>` : ''}
              </div></article>`;
          }).join('') || `<div class="kanban-empty">${state.lang === 'ar' ? 'لا طلبات هنا' : 'No orders here'}</div>`}
          </div></section>`;
      }).join('')}
    </div>
    <p class="small muted">${state.lang === 'ar' ? 'اسحب البطاقة لعمود تاني على الكمبيوتر، أو استخدم أزرار النقل على الموبايل. الإلغاء من التفاصيل عشان لازم سبب.' : 'Drag cards between columns on desktop, or use the move buttons on mobile. Cancel from details so a reason is recorded.'}</p>`;
    $$('[data-order]', body).forEach(b => b.onclick = () => orderDetailModal(orders.find(o => o.id === b.dataset.order), staffList, load));
    $$('[data-kanban-move]', body).forEach(b => b.onclick = () => {
      const [id, next] = b.dataset.kanbanMove.split('|');
      moveOrder(orders.find(o => o.id === id), next);
    });
    $$('[data-kanban-card]', body).forEach(card => {
      card.ondragstart = e => {
        e.dataTransfer.setData('text/plain', card.dataset.kanbanCard);
        e.dataTransfer.effectAllowed = 'move';
        card.classList.add('dragging');
      };
      card.ondragend = () => card.classList.remove('dragging');
    });
    $$('[data-kanban-col]', body).forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add('drop-target'); };
      col.ondragleave = () => col.classList.remove('drop-target');
      col.ondrop = e => {
        e.preventDefault(); col.classList.remove('drop-target');
        const id = e.dataTransfer.getData('text/plain');
        const order = orders.find(o => o.id === id);
        if (order) moveOrder(order, col.dataset.kanbanCol);
      };
    });
  };
  state.adminReload = load;
  let timer;
  $('#o-q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 350); };
  $('#o-status').onchange = e => { status = e.target.value; load(); };
  $('#o-from').onchange = e => { from = e.target.value; load(); };
  $('#o-to').onchange = e => { to = e.target.value; load(); };
  const setView = mode => {
    viewMode = mode;
    localStorage.setItem('adminOrdersView', mode);
    $('#o-view-list').classList.toggle('active', mode === 'list');
    $('#o-view-kanban').classList.toggle('active', mode === 'kanban');
    load();
  };
  $('#o-view-list').onclick = () => setView('list');
  $('#o-view-kanban').onclick = () => setView('kanban');
  $$('[data-order-quick]', body).forEach(b => b.onclick = () => {
    const k = b.dataset.orderQuick;
    if (k === 'new') { status = 'new'; quick = ''; $('#o-status', body).value = 'new'; }
    else { quick = k; if (k) { status = ''; $('#o-status', body).value = ''; } }
    localStorage.setItem('adminOrdersQuick', quick);
    $$('[data-order-quick]', body).forEach(x => x.classList.toggle('active',
      x.dataset.orderQuick === 'new' ? status === 'new' && !quick : quick === x.dataset.orderQuick));
    load();
  });
  load();
}
function orderDetailModal(o, staffList, reload) {
  const canManage = can('orders.manage'), canKitchen = can('kitchen.update'), canDelivery = can('delivery.update');
  const statusOptions = canManage ? Object.keys(STATUS_LABEL.ar)
    : canKitchen ? ['preparing', 'ready'] : canDelivery ? ['out_for_delivery', 'delivered'] : [];
  const box = openModal(`
    <div class="spread"><h3 style="margin:0">📦 ${esc(o.code)}
      <button class="link-btn" id="od-copy-code">📋 ${ar() ? 'نسخ' : 'Copy'}</button>
      ${o.is_late ? `<span class="late-tag">⏰ ${ar() ? 'متأخر ' + o.late_minutes + ' دقيقة' : 'late ' + o.late_minutes + ' min'}</span>` : ''}</h3>${statusPill(o.status)}</div>
    <p class="muted small">${fmtDate(o.created_at)} · ${esc(o.invoice_no)} · ${o.channel === 'whatsapp' ? '💬 WhatsApp' : '🌐 Web'}
    ${o.scheduled_at ? ' · 🕐 ' + esc(o.scheduled_at.replace('T', ' ')) : ''}</p>
    <div class="grid grid-2">
      <div><b>👤 ${esc(o.customer_name)}</b><div class="small">📞 <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>
        ${o.phone ? `· <button class="link-btn" id="od-copy-phone">📋 ${state.lang === 'ar' ? 'نسخ' : 'Copy'}</button>
        · <a target="_blank" rel="noopener" href="https://wa.me/${String(o.phone).replace(/[^\d]/g, '')}">💬 WhatsApp</a>` : ''}</div>
        <div class="small">${o.fulfillment === 'delivery' ? '🛵 ' + esc(o.address) : '🏪 ' + t('pickup') + ' — ' + esc(state.lang === 'ar' ? o.branch_name_ar : o.branch_name_en)}</div>
        ${o.lat && o.lng ? `<a class="small" target="_blank" rel="noopener" href="https://maps.google.com/?q=${o.lat},${o.lng}">🗺️ ${state.lang === 'ar' ? 'موقع العميل' : 'Customer location'}</a>` : ''}
        ${o.notes ? `<div class="small">📝 ${esc(o.notes)}</div>` : ''}</div>
      <div><b>💳 ${esc(state.lang === 'ar' ? o.payment_name_ar : o.payment_name_en)}</b>
        <div class="small">${t('status')}: ${esc(payStatusLabel(o.payment_status))}${o.due_amount > 0 ? ' · ' + (ar() ? 'متبقي' : 'due') + ' ' + money(o.due_amount) : ''}</div>
        ${o.payment_proof ? `<a class="small" target="_blank" rel="noopener" href="/api/admin/proof/${esc(o.payment_proof)}">🧾 ${t('proof')}</a>` : ''}
        ${o.assigned_name ? `<div class="small">🧑‍💼 ${esc(o.assigned_name)}</div>` : ''}</div>
    </div>
    ${canManage && o.delivery_code && o.fulfillment === 'delivery'
      ? `<div class="delivery-code-box mt"><span>🔑 ${ar() ? 'رمز التسليم (للإدارة بس)' : 'Delivery code (admin only)'}</span>
         <b>${esc(o.delivery_code)}</b>
         <small>${o.delivery_code_used_at ? (ar() ? 'اتستخدم عند التسليم' : 'Used on delivery') : (ar() ? 'العميل هيديه لموظف التوصيل عند الاستلام' : 'The customer gives it to the driver on receipt')}</small></div>` : ''}
    <h4 class="mt">${t('order_details')}</h4>${orderItemsHtml(o)}${orderTotalsHtml(o)}
    ${(can('payments.view') || can('payments.manage') || can('payments.refund')) ? `<div class="card mt" style="box-shadow:none">
      <h4>💳 ${ar() ? 'المدفوع والمتبقي' : 'Payments'}</h4>
      <div class="totals">
        <div><span>${ar() ? 'مدفوع خارجي' : 'Paid'}</span><b>${money(o.paid_amount || 0)}</b></div>
        ${o.wallet_used ? `<div><span>👛 ${ar() ? 'من المحفظة' : 'From wallet'}</span><b>${money(o.wallet_used)}</b></div>` : ''}
        ${o.refunded_amount ? `<div><span>↩️ ${ar() ? 'مسترد' : 'Refunded'}</span><b>${money(o.refunded_amount)}</b></div>` : ''}
        <div><span>${ar() ? 'المتبقي' : 'Still due'}</span><b>${money(o.due_amount ?? o.total)}</b></div>
      </div>
      ${(o.payments || []).map(pm => `<div class="spread small wallet-tx">
        <span>${pm.kind === 'refund' ? '↩️' : '💳'} ${esc(ar() ? pm.method_name_ar : (pm.method_name_en || pm.method_name_ar))}
          <span class="muted">${esc(payStatusLabel(pm.status) || pm.status)} · ${fmtDate(pm.created_at)}${pm.reason ? ' · ' + esc(pm.reason) : ''}</span></span>
        <b>${money(pm.amount)}</b></div>`).join('')}
      ${can('payments.manage') && o.status !== 'cancelled' && (o.due_amount ?? 0) > 0 ? `
      <div class="flex mt"><input class="input" type="number" step="0.01" min="0" id="od-pay-amount"
        placeholder="${ar() ? 'مبلغ دفعة' : 'Payment amount'}" style="max-width:150px">
        <select class="input" id="od-pay-method" style="width:auto">
          ${state.paymentMethods.map(m => `<option value="${esc(m.code)}">${esc(ar() ? m.name_ar : m.name_en)}</option>`).join('')}
          <option value="cash">${ar() ? 'كاش' : 'Cash'}</option></select>
        <button class="btn sm" id="od-pay-add">➕ ${ar() ? 'تسجيل دفعة' : 'Record payment'}</button></div>` : ''}
      ${can('payments.refund') && ((o.paid_amount || 0) + (o.wallet_used || 0) - (o.refunded_amount || 0)) > 0 ? `
      <div class="flex mt"><input class="input" type="number" step="0.01" min="0" id="od-refund-amount"
        placeholder="${ar() ? 'مبلغ الاسترداد' : 'Refund amount'}" style="max-width:150px">
        <input class="input" id="od-refund-reason" placeholder="${ar() ? 'سبب الاسترداد (لازم)' : 'Refund reason (required)'}" style="flex:1">
        ${o.user_id ? `<label class="check"><input type="checkbox" id="od-refund-wallet"> 👛 ${ar() ? 'للمحفظة' : 'To wallet'}</label>` : ''}
        <button class="btn danger sm" id="od-refund-add">↩️ ${ar() ? 'استرداد' : 'Refund'}</button></div>` : ''}
    </div>` : ''}
    ${statusOptions.length && !['delivered', 'cancelled'].includes(o.status) ? `
    <div class="grid grid-2 mt">
      <div class="field"><label>${t('status')}</label><select class="input" id="od-status">
        ${statusOptions.map(st => `<option value="${st}" ${st === o.status ? 'selected' : ''}>${STATUS_LABEL[state.lang][st]}</option>`).join('')}</select></div>
      ${can('orders.assign') && staffList.length ? `<div class="field"><label>${state.lang === 'ar' ? 'إسناد إلى موظف' : 'Assign to staff'}</label>
        <select class="input" id="od-assign"><option value="">—</option>
        ${staffList.map(u => `<option value="${u.id}" ${o.assigned_to === u.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.roles.map(r => state.lang === 'ar' ? r.name_ar : r.name_en).join('، '))})</option>`).join('')}</select></div>` : ''}
      ${can('payments.manage') ? `<div class="field"><label>${t('payment')} — ${t('status')}</label>
        <select class="input" id="od-payment">${['unpaid', 'proof_submitted', 'paid', 'failed'].map(st =>
          `<option value="${st}" ${st === o.payment_status ? 'selected' : ''}>${payStatusLabel(st)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>${state.lang === 'ar' ? 'سبب الإلغاء (عند الإلغاء)' : 'Cancellation reason (if cancelling)'}</label>
        <input class="input" id="od-cancel" value="${esc(o.cancel_reason || '')}"></div>
    </div>
    ${canManage ? `<div class="field"><label>${state.lang === 'ar' ? 'ملاحظات داخلية' : 'Internal notes'}</label>
      <textarea class="input" id="od-internal">${esc(o.internal_notes || '')}</textarea></div>` : ''}
    <div class="flex" style="justify-content:flex-end">
      <button class="btn ghost" id="od-label">🖨️ ${state.lang === 'ar' ? 'ملصق مطبخ' : 'Kitchen label'}</button>
      <button class="btn ghost" id="od-invoice">🧾 ${t('invoice')}</button>
      <button class="btn ghost" data-close>${t('cancel')}</button>
      <button class="btn" id="od-save">${t('save')}</button></div>`
    : `<div class="flex mt" style="justify-content:flex-end"><button class="btn ghost" id="od-label">🖨️ ${state.lang === 'ar' ? 'ملصق مطبخ' : 'Kitchen label'}</button>
       <button class="btn ghost" id="od-invoice">🧾 ${t('invoice')}</button>
       <button class="btn ghost" data-close>${t('cancel')}</button></div>`}
    <h4 class="mt">🕐 ${state.lang === 'ar' ? 'سجل الحالات' : 'Status history'}</h4>
    <div class="timeline">${o.history.map(h => `<div class="ev done"><b>${STATUS_LABEL[state.lang][h.status] || h.status}</b>
      <span class="small muted">— ${fmtDate(h.created_at)}${h.note ? ' · ' + esc(h.note) : ''}</span></div>`).join('')}</div>
  `, true);
  $$('[data-close]', box).forEach(el => el.onclick = closeModal);
  const copyCodeBtn = $('#od-copy-code', box);
  if (copyCodeBtn) copyCodeBtn.onclick = () => copyText(o.code, o.code);
  const copyBtn = $('#od-copy-phone', box);
  if (copyBtn) copyBtn.onclick = () => copyText(o.phone, o.phone);
  const payBtn = $('#od-pay-add', box);
  if (payBtn) payBtn.onclick = async () => {
    try {
      const r = await api('/api/admin/orders/' + o.id + '/payments', { method: 'POST', body: {
        amount: Number($('#od-pay-amount', box).value), method: $('#od-pay-method', box).value } });
      closeModal(); toast('💳 ' + payStatusLabel(r.order.payment_status), 'success'); pollAdminLive(); reload();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const refundBtn = $('#od-refund-add', box);
  if (refundBtn) refundBtn.onclick = async () => {
    try {
      const r = await api('/api/admin/orders/' + o.id + '/refund', { method: 'POST', body: {
        amount: Number($('#od-refund-amount', box).value), reason: $('#od-refund-reason', box).value,
        to_wallet: $('#od-refund-wallet', box)?.checked || false } });
      closeModal(); toast('↩️ ' + payStatusLabel(r.order.payment_status), 'success'); pollAdminLive(); reload();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };
  $('#od-invoice', box).onclick = () => showInvoice(o);
  const labelBtn = $('#od-label', box);
  if (labelBtn) labelBtn.onclick = () => showKitchenLabel(o);
  const saveBtn = $('#od-save', box);
  if (saveBtn) saveBtn.onclick = async () => {
    busy(saveBtn);
    try {
      const payload = { status: $('#od-status', box).value, cancel_reason: $('#od-cancel', box)?.value || '' };
      const assign = $('#od-assign', box); if (assign) payload.assigned_to = assign.value;
      const pay = $('#od-payment', box); if (pay) payload.payment_status = pay.value;
      const internal = $('#od-internal', box); if (internal) payload.internal_notes = internal.value;
      if (payload.status === 'delivered' && o.fulfillment === 'delivery' && !o.delivery_code_used_at) {
        const code = prompt(ar() ? 'اكتب رمز التسليم من العميل، أو سيبه فاضي للتجاوز الموثق:' : 'Enter delivery code, or leave empty for a documented override:');
        if (code && code.trim()) payload.delivery_code = code.trim();
        else if (canManage) {
          const reason = prompt(ar() ? 'سبب تجاوز رمز التسليم (هيتسجل):' : 'Override reason (will be logged):');
          if (!reason || !reason.trim()) { busy(saveBtn, false); return; }
          payload.delivery_override = true; payload.note = reason.trim();
        } else { busy(saveBtn, false); return; }
      }
      await api('/api/admin/orders/' + o.id, { method: 'PATCH', body: payload });
      closeModal(); toast(t('saved') + ' ✓', 'success'); reload();
    } catch (e) { toast(friendlyError(e), 'error'); busy(saveBtn, false); }
  };
}
/* Generic CRUD table + form */
function fieldInput(f, value) {
  const v = value ?? f.default ?? '';
  if (f.type === 'select') return `<select class="input" name="${f.name}">${f.options.map(([val, label]) =>
    `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  if (f.type === 'textarea') return `<textarea class="input" name="${f.name}">${esc(v)}</textarea>`;
  if (f.type === 'checkbox') return `<label class="switch"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}><i></i></label>`;
  if (f.type === 'color') return `<input class="input" type="color" name="${f.name}" value="${esc(v || '#e4572e')}" style="height:48px">`;
  return `<input class="input" type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" ${f.step ? `step="${f.step}"` : ''} ${f.required ? 'required' : ''}>`;
}
function crudModal({ title, fields, item, onSave, wide }) {
  const box = openModal(`<h3>${title}</h3><form id="crud-form">
    <div class="form-grid">${fields.map(f => `<div class="field" ${f.full ? 'style="grid-column:1/-1"' : ''}>
      <label>${f.label}${f.required ? ' *' : ''}</label>${fieldInput(f, item?.[f.name])}</div>`).join('')}</div>
    <div id="crud-extra"></div>
    <div class="flex mt" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>${t('cancel')}</button>
    <button class="btn">${t('save')}</button></div></form>`, wide);
  $$('[data-close]', box).forEach(el => el.onclick = closeModal);
  $('#crud-form', box).onsubmit = async e => {
    e.preventDefault(); const btn = $('button.btn:not(.ghost)', e.target); busy(btn);
    const data = {};
    for (const f of fields) {
      const el = e.target.elements[f.name];
      data[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? Number(el.value || 0) : el.value;
    }
    try { await onSave(data, box); closeModal(); toast(t('saved') + ' ✓', 'success'); }
    catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
  return box;
}
async function crudSection(body, cfg) {
  body.innerHTML = adminHead(cfg.icon + ' ' + cfg.title,
    (cfg.extraActions || '') + (cfg.canEdit ? `<button class="btn sm" id="crud-add">➕ ${t('add')}</button>` : '')) +
    `<div class="toolbar"><input class="input grow" id="crud-q" value="${esc(cfg.initialQ || '')}" placeholder="🔎 ${t('search_admin')}" aria-label="${t('search_admin')}">${cfg.toolbarExtra || ''}</div>
     <div id="crud-list"><div class="spinner"></div></div>`;
  let items = [];
  const load = async () => {
    const data = await api(cfg.endpoint);
    items = data.items;
    render();
  };
  const render = () => {
    const q = ($('#crud-q', body)?.value || '').toLowerCase();
    const rows = items.filter(i => (!q || JSON.stringify(i).toLowerCase().includes(q)) && (!cfg.filterFn || cfg.filterFn(i)));
    $('#crud-list', body).innerHTML = rows.length ? `<div class="card tbl-wrap"><table class="tbl">
      <tr>${cfg.columns.map(c => `<th>${c.label}</th>`).join('')}${cfg.canEdit ? '<th></th>' : ''}</tr>
      ${rows.map(i => `<tr>${cfg.columns.map(c => `<td>${c.render ? c.render(i) : esc(i[c.key] ?? '')}</td>`).join('')}
        ${cfg.canEdit ? `<td><div class="flex" style="flex-wrap:nowrap">
          ${(cfg.rowActions || []).map((a, ai) => `<button class="btn ghost sm" data-row-action="${ai}" data-id="${i.id}" title="${esc(a.title || a.label)}">${a.label}</button>`).join('')}
          <button class="btn ghost sm" data-edit="${i.id}">✏️ ${t('edit')}</button>
          <button class="btn ghost sm" data-del="${i.id}">🗑️</button></div></td>` : ''}</tr>`).join('')}
      </table></div>` : `<div class="empty"><div class="ic">${cfg.icon}</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-edit]', body).forEach(b => b.onclick = () => openForm(items.find(i => i.id === b.dataset.edit)));
    $$('[data-row-action]', body).forEach(b => b.onclick = async () => {
      const item = items.find(i => i.id === b.dataset.id);
      try { await cfg.rowActions[Number(b.dataset.rowAction)].fn(item); await load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    });
    $$('[data-del]', body).forEach(b => b.onclick = async () => {
      if (await confirmDialog(t('delete') + '؟')) {
        try { await api(cfg.endpoint + '/' + b.dataset.del, { method: 'DELETE', body: {} }); toast(t('removed'), 'success'); load(); }
        catch (e) { toast(friendlyError(e), 'error'); }
      }
    });
    if (cfg.afterRender) cfg.afterRender(body, items, load);
  };
  const openForm = item => {
    const box = crudModal({
      title: (item ? '✏️ ' + t('edit') : '➕ ' + t('add')) + ' — ' + cfg.title,
      fields: cfg.fields, item, wide: cfg.wide,
      onSave: async (data, modalBox) => {
        if (cfg.beforeSave) data = await cfg.beforeSave(data, modalBox, item);
        if (item) await api(cfg.endpoint + '/' + item.id, { method: 'PUT', body: data });
        else await api(cfg.endpoint, { method: 'POST', body: data });
        await load();
        if (cfg.afterSave) cfg.afterSave();
      },
    });
    if (cfg.formExtra) cfg.formExtra(box, item);
  };
  if (cfg.bindToolbar) cfg.bindToolbar(body, render);
  const addBtn = $('#crud-add', body);
  if (addBtn) addBtn.onclick = () => openForm(null);
  $('#crud-q', body).oninput = render;
  await load();
  return { load };
}
const boolTag = v => v ? '<span class="tag new">✓</span>' : '<span class="tag sale">✕</span>';
async function adminCategories(body) {
  await crudSection(body, {
    icon: '🗂️', title: t('categories'), endpoint: '/api/admin/categories', canEdit: can('categories.manage'),
    columns: [
      { label: '', render: i => `<span style="font-size:1.5rem">${esc(i.icon || '🍽️')}</span>` },
      { label: state.lang === 'ar' ? 'الاسم' : 'Name', render: i => `<b>${esc(L(i, 'name'))}</b><div class="small muted">${esc(i.slug)}</div>` },
      { label: state.lang === 'ar' ? 'الترتيب' : 'Sort', key: 'sort' },
      { label: state.lang === 'ar' ? 'مفعّل' : 'Active', render: i => boolTag(i.is_active) },
    ],
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true }, { name: 'name_en', label: 'Name (English)' },
      { name: 'slug', label: 'Slug (English ID)' }, { name: 'icon', label: 'Emoji', default: '🍽️' },
      { name: 'sort', label: state.lang === 'ar' ? 'الترتيب' : 'Sort', type: 'number' },
      { name: 'is_active', label: state.lang === 'ar' ? 'مفعّل' : 'Active', type: 'checkbox', default: true },
    ],
    afterSave: () => boot().then(renderShell),
  });
}
async function adminProducts(body, params = {}) {
  const cats = state.categories;
  const threshold = Number(state.settings.low_stock_threshold ?? 5);
  let stockFilter = params.stock || '';
  let qualityFilter = params.quality || '';
  await crudSection(body, {
    icon: '🍽️', title: t('products'), endpoint: '/api/admin/products', canEdit: can('products.manage'), wide: true, initialQ: params.q || '',
    toolbarExtra: `<span class="view-toggle" role="group" aria-label="${ar() ? 'فلتر المخزون' : 'Stock filter'}">
      <button type="button" class="chip ${!stockFilter ? 'active' : ''}" data-stock-filter="">${t('all')}</button>
      <button type="button" class="chip ${stockFilter === 'low' ? 'active' : ''}" data-stock-filter="low">${ar() ? 'منخفض' : 'Low'}</button>
      <button type="button" class="chip ${stockFilter === 'out' ? 'active' : ''}" data-stock-filter="out">${ar() ? 'نافد' : 'Out'}</button></span>
      <span class="view-toggle" role="group" aria-label="${ar() ? 'تنبيهات جودة المنيو' : 'Menu quality alerts'}">
      <button type="button" class="chip ${qualityFilter === 'no_image' ? 'active' : ''}" data-quality-filter="no_image">${ar() ? 'بلا صورة' : 'No image'}</button>
      <button type="button" class="chip ${qualityFilter === 'no_desc' ? 'active' : ''}" data-quality-filter="no_desc">${ar() ? 'بلا وصف' : 'No description'}</button>
      <button type="button" class="chip ${qualityFilter === 'no_cost' ? 'active' : ''}" data-quality-filter="no_cost">${ar() ? 'بلا تكلفة' : 'No cost'}</button></span>
      ${can('products.manage') ? `<span class="flex">
        <button type="button" class="btn ghost sm" id="prod-bulk-show" disabled>${ar() ? 'إظهار المحدد' : 'Show selected'}</button>
        <button type="button" class="btn ghost sm" id="prod-bulk-hide" disabled>${ar() ? 'إخفاء المحدد' : 'Hide selected'}</button></span>` : ''}`,
    filterFn: i => (!stockFilter || (stockFilter === 'low' ? (i.track_stock && i.stock > 0 && i.stock <= threshold)
      : (i.track_stock && i.stock <= 0))) &&
      (!qualityFilter || (qualityFilter === 'no_image' ? !i.image
        : qualityFilter === 'no_desc' ? !(i.desc_ar || i.desc_en) : !(Number(i.cost_price) > 0))),
    bindToolbar: (root, rerender) => {
      $$('[data-stock-filter]', root).forEach(b => b.onclick = () => {
        stockFilter = b.dataset.stockFilter;
        $$('[data-stock-filter]', root).forEach(x => x.classList.toggle('active', x === b));
        rerender();
      });
      $$('[data-quality-filter]', root).forEach(b => b.onclick = () => {
        qualityFilter = qualityFilter === b.dataset.qualityFilter ? '' : b.dataset.qualityFilter;
        $$('[data-quality-filter]', root).forEach(x => x.classList.toggle('active', x.dataset.qualityFilter === qualityFilter));
        rerender();
      });
    },
    afterRender: (root, items, load) => {
      const quick = async (id, patch) => {
        try { await api('/api/admin/products/' + id + '/quick', { method: 'PATCH', body: patch });
          toast(t('saved') + ' ✓', 'success'); load(); }
        catch (e) { toast(friendlyError(e), 'error'); load(); }
      };
      $$('[data-quick-price]', root).forEach(inp => inp.onchange = () => quick(inp.dataset.quickPrice, { price: Number(inp.value) }));
      $$('[data-quick-cost]', root).forEach(inp => inp.onchange = () => quick(inp.dataset.quickCost, { cost_price: Number(inp.value) }));
      const syncBulk = () => {
        const n = $$('[data-prod-check]:checked', root).length;
        ['#prod-bulk-show', '#prod-bulk-hide'].forEach(sel => { const b = $(sel, root); if (b) b.disabled = !n; });
      };
      $$('[data-prod-check]', root).forEach(c => c.onchange = syncBulk);
      syncBulk();
      const bulk = async show => {
        const ids = $$('[data-prod-check]:checked', root).map(c => c.dataset.prodCheck);
        if (!ids.length) return;
        try {
          const r = await api('/api/admin/products/bulk', { method: 'POST', body: { ids, is_available: show ? 1 : 0 } });
          toast((ar() ? 'اتحدث ' + r.updated + ' صنف' : r.updated + ' updated'), 'success'); load();
        } catch (e) { toast(friendlyError(e), 'error'); }
      };
      const showBtn = $('#prod-bulk-show', root), hideBtn = $('#prod-bulk-hide', root);
      if (showBtn) showBtn.onclick = () => bulk(true);
      if (hideBtn) hideBtn.onclick = () => bulk(false);
      $$('[data-quick-stock]', root).forEach(inp => inp.onchange = () => quick(inp.dataset.quickStock, { stock: Number(inp.value) }));
      $$('[data-quick-avail]', root).forEach(b => b.onclick = () => {
        const item = items.find(i => i.id === b.dataset.quickAvail);
        if (item) quick(item.id, { is_available: item.is_available ? 0 : 1 });
      });
    },
    rowActions: [
      { label: '⧉', title: state.lang === 'ar' ? 'نسخ الصنف' : 'Duplicate', fn: async i => {
          const copy = { ...i, name_ar: i.name_ar + ' (نسخة)', name_en: (i.name_en || '') + ' (copy)',
            options: (i.options || []).map(o => ({ kind: o.kind, name_ar: o.name_ar, name_en: o.name_en, price_delta: o.price_delta, is_default: o.is_default })),
            branch_ids: i.branch_ids || [] };
          delete copy.id; delete copy.rating; delete copy.rating_count; delete copy.sold; delete copy.discount_percent;
          await api('/api/admin/products', { method: 'POST', body: copy });
          toast(state.lang === 'ar' ? 'اتنسخ الصنف، عدّل اسمه وسعره براحتك' : 'Duplicated', 'success');
        } },
      { label: '👁️', title: state.lang === 'ar' ? 'إخفاء / إظهار' : 'Show / hide', fn: async i => {
          await api('/api/admin/products/' + i.id, { method: 'PUT', body: { ...i, is_available: i.is_available ? 0 : 1,
            options: (i.options || []).map(o => ({ kind: o.kind, name_ar: o.name_ar, name_en: o.name_en, price_delta: o.price_delta, is_default: o.is_default })),
            branch_ids: i.branch_ids || [] } });
          toast(i.is_available ? (state.lang === 'ar' ? 'اتخفى من المنيو' : 'Hidden') : (state.lang === 'ar' ? 'ظهر في المنيو' : 'Shown'), 'success');
        } },
    ],
    extraActions: can('products.manage') ? `
      <a class="btn ghost sm" href="/api/admin/export/products">⬇️ CSV</a>
      <button class="btn ghost sm" id="prod-export-json">⬇️ JSON</button>
      <label class="btn ghost sm" style="cursor:pointer">⬆️ ${state.lang === 'ar' ? 'استيراد JSON' : 'Import JSON'}
        <input type="file" id="prod-import" accept=".json" hidden></label>` : '',
    columns: [
      ...(can('products.manage') ? [{ label: '', render: i => `<label class="check"><input type="checkbox" data-prod-check="${i.id}" aria-label="${esc(L(i, 'name'))}"></label>` }] : []),
      { label: '', render: i => imgTag(i.image, '', '') .replace('<img', '<img style="width:56px;height:44px;object-fit:cover;border-radius:10px"') },
      { label: state.lang === 'ar' ? 'المنتج' : 'Product', render: i => `<b>${esc(L(i, 'name'))}</b>
        <div class="small muted">${esc(cats.find(c => c.id === i.category_id) ? L(cats.find(c => c.id === i.category_id), 'name') : '')}
        ${!i.image ? ' · ⚠️ ' + (ar() ? 'بلا صورة' : 'no image') : ''}${!(i.desc_ar || i.desc_en) ? ' · ⚠️ ' + (ar() ? 'بلا وصف' : 'no description') : ''}</div>` },
      { label: state.lang === 'ar' ? 'السعر' : 'Price', render: i => can('products.manage')
          ? `<input class="input quick-input" type="number" min="0" step="0.01" value="${i.price}" data-quick-price="${i.id}" aria-label="${ar() ? 'تعديل السعر بسرعة' : 'Quick price edit'}">`
            + (i.compare_price > i.price ? `<del class="muted small"> ${money(i.compare_price)}</del>` : '')
          : money(i.price) },
      { label: state.lang === 'ar' ? 'متاح' : 'Available', render: i => can('products.manage')
          ? `<button type="button" class="chip ${i.is_available ? 'active' : ''}" data-quick-avail="${i.id}">${i.is_available ? '✓' : '✕'}</button>`
          : boolTag(i.is_available) },
      { label: state.lang === 'ar' ? 'المخزون' : 'Stock', render: i => !i.track_stock ? '—'
          : can('products.manage')
            ? `<input class="input quick-input ${i.stock <= 0 ? 'stock-out' : i.stock <= threshold ? 'stock-low' : ''}" type="number" min="0" step="1" value="${i.stock}" data-quick-stock="${i.id}" aria-label="${ar() ? 'تعديل المخزون بسرعة' : 'Quick stock edit'}">`
            : i.stock },
      { label: ar() ? 'التكلفة' : 'Cost', render: i => can('products.manage')
          ? `<input class="input quick-input" type="number" min="0" step="0.01" value="${i.cost_price || 0}" data-quick-cost="${i.id}" aria-label="${ar() ? 'تعديل التكلفة بسرعة' : 'Quick cost edit'}">`
          : (i.cost_price ? money(i.cost_price) : '—') },
      { label: '⭐', render: i => i.rating ? i.rating + ' (' + i.rating_count + ')' : '—' },
    ],
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true }, { name: 'name_en', label: 'Name (English)' },
      { name: 'category_id', label: t('categories'), type: 'select', options: cats.map(c => [c.id, L(c, 'name')]) },
      { name: 'price', label: state.lang === 'ar' ? 'السعر' : 'Price', type: 'number', step: '0.01', required: true },
      { name: 'compare_price', label: state.lang === 'ar' ? 'السعر قبل الخصم' : 'Compare price', type: 'number', step: '0.01' },
      { name: 'cost_price', label: state.lang === 'ar' ? 'التكلفة (للتقارير)' : 'Cost (for reports)', type: 'number', step: '0.01' },
      { name: 'desc_ar', label: 'الوصف بالعربية', type: 'textarea', full: true },
      { name: 'desc_en', label: 'Description (English)', type: 'textarea', full: true },
      { name: 'ingredients_ar', label: 'المكونات بالعربية', full: true },
      { name: 'ingredients_en', label: 'Ingredients (English)', full: true },
      { name: 'removable_ar', label: state.lang === 'ar' ? 'مكونات قابلة للإزالة (افصل بفاصلة)' : 'Removable ingredients (comma separated)', full: true },
      { name: 'prep_minutes', label: state.lang === 'ar' ? 'دقائق التحضير' : 'Prep minutes', type: 'number', default: 20 },
      { name: 'sort', label: state.lang === 'ar' ? 'الترتيب' : 'Sort', type: 'number' },
      { name: 'is_available', label: state.lang === 'ar' ? 'متاح' : 'Available', type: 'checkbox', default: true },
      { name: 'is_featured', label: state.lang === 'ar' ? 'مميز' : 'Featured', type: 'checkbox' },
      { name: 'is_bestseller', label: state.lang === 'ar' ? 'الأكثر مبيعًا' : 'Bestseller', type: 'checkbox' },
      { name: 'is_new', label: state.lang === 'ar' ? 'جديد' : 'New', type: 'checkbox' },
      { name: 'track_stock', label: state.lang === 'ar' ? 'تتبع المخزون' : 'Track stock', type: 'checkbox' },
      { name: 'stock', label: state.lang === 'ar' ? 'الكمية المتاحة' : 'Stock qty', type: 'number' },
    ],
    formExtra: (box, item) => {
      const extra = $('#crud-extra', box);
      extra.innerHTML = `
        <div class="field"><label>🖼️ ${state.lang === 'ar' ? 'صورة المنتج (رابط أو رفع)' : 'Product image (URL or upload)'}</label>
          <div class="flex"><input class="input" id="pf-image" style="flex:1" value="${esc(item?.image || '')}" placeholder="https://…">
          <label class="btn ghost sm" style="cursor:pointer">⬆️ ${state.lang === 'ar' ? 'رفع' : 'Upload'}
          <input type="file" id="pf-image-file" accept="image/*" hidden></label></div>
          ${item?.image ? imgTag(item.image, '', '') .replace('<img', '<img style="width:140px;height:100px;object-fit:cover;border-radius:12px;margin-top:.5rem"') : ''}</div>
        <h4 class="mt">${t('size')} & ${t('extras')}</h4>
        <div id="pf-options"></div>
        <button type="button" class="btn ghost sm" id="pf-add-option">➕ ${state.lang === 'ar' ? 'إضافة حجم / إضافة' : 'Add size / extra'}</button>
        ${state.branches.length > 1 ? `<h4 class="mt">🏪 ${state.lang === 'ar' ? 'متاح في فروع محددة (اترك الكل فارغًا = كل الفروع)' : 'Available in specific branches (empty = all)'}</h4>
        <div class="flex">${state.branches.map(b => `<label class="check"><input type="checkbox" class="pf-branch" value="${b.id}"
          ${item?.branch_ids?.includes(b.id) ? 'checked' : ''}> ${esc(L(b, 'name'))}</label>`).join('')}</div>` : ''}`;
      const optRow = o => `<div class="flex mb pf-opt" style="flex-wrap:nowrap">
        <select class="input" style="width:130px" data-k="kind">
          <option value="size" ${o?.kind === 'size' ? 'selected' : ''}>${t('size')}</option>
          <option value="extra" ${o?.kind !== 'size' ? 'selected' : ''}>${state.lang === 'ar' ? 'إضافة' : 'Extra'}</option></select>
        <input class="input" data-k="name_ar" placeholder="الاسم بالعربية" value="${esc(o?.name_ar || '')}">
        <input class="input" data-k="name_en" placeholder="Name EN" value="${esc(o?.name_en || '')}">
        <input class="input" data-k="price_delta" type="number" step="0.01" style="width:110px" placeholder="+0" value="${o?.price_delta ?? 0}">
        <button type="button" class="icon-btn pf-opt-del">🗑️</button></div>`;
      const optsBox = $('#pf-options', box);
      optsBox.innerHTML = (item?.options || []).map(optRow).join('');
      const bindDel = () => $$('.pf-opt-del', box).forEach(b => b.onclick = () => b.closest('.pf-opt').remove());
      bindDel();
      $('#pf-add-option', box).onclick = () => { optsBox.insertAdjacentHTML('beforeend', optRow(null)); bindDel(); };
      $('#pf-image-file', box).onchange = async e => {
        const file = e.target.files[0]; if (!file) return;
        try { const data = await fileToDataUrl(file);
          const r = await api('/api/upload', { method: 'POST', body: { data } });
          $('#pf-image', box).value = r.url; toast('🖼️ ✓', 'success');
        } catch (err) { toast(friendlyError(err), 'error'); }
      };
    },
    beforeSave: (data, box) => {
      data.image = $('#pf-image', box).value.trim();
      data.options = $$('.pf-opt', box).map(row => ({
        kind: $('[data-k=kind]', row).value, name_ar: $('[data-k=name_ar]', row).value.trim(),
        name_en: $('[data-k=name_en]', row).value.trim(), price_delta: Number($('[data-k=price_delta]', row).value || 0),
      })).filter(o => o.name_ar);
      data.branch_ids = $$('.pf-branch:checked', box).map(el => el.value);
      return data;
    },
  });
  const expBtn = $('#prod-export-json');
  if (expBtn) expBtn.onclick = async () => {
    const data = await api('/api/admin/products-export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'products.json'; a.click();
  };
  const imp = $('#prod-import');
  if (imp) imp.onchange = async e => {
    try {
      const parsed = JSON.parse(await e.target.files[0].text());
      const r = await api('/api/admin/products-import', { method: 'POST', body: { products: parsed.products || parsed } });
      toast('✅ ' + r.imported, 'success'); router();
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
}
async function adminCoupons(body) {
  await crudSection(body, {
    icon: '🎟️', title: t('coupons'), endpoint: '/api/admin/coupons', canEdit: can('coupons.manage'), wide: true,
    columns: [
      { label: state.lang === 'ar' ? 'الكود' : 'Code', render: i => `<b>${esc(i.code)}</b><div class="small muted">${esc(L(i, 'name'))}</div>` },
      { label: t('discount'), render: i => i.type === 'percent' ? i.value + '%' : money(i.value) },
      { label: t('min_order'), render: i => i.min_order ? money(i.min_order) : '—' },
      { label: state.lang === 'ar' ? 'الاستخدام' : 'Usage', render: i => i.used + (i.usage_limit ? ' / ' + i.usage_limit : '') },
      { label: state.lang === 'ar' ? 'ينتهي' : 'Ends', render: i => i.ends_at ? fmtDate(i.ends_at) : '—' },
      { label: state.lang === 'ar' ? 'مفعّل' : 'Active', render: i => boolTag(i.is_active) },
    ],
    fields: [
      { name: 'code', label: state.lang === 'ar' ? 'الكود' : 'Code', required: true },
      { name: 'name_ar', label: 'اسم العرض بالعربية' }, { name: 'name_en', label: 'Offer name (EN)' },
      { name: 'type', label: state.lang === 'ar' ? 'النوع' : 'Type', type: 'select',
        options: [['percent', state.lang === 'ar' ? 'نسبة مئوية %' : 'Percent %'], ['fixed', state.lang === 'ar' ? 'قيمة ثابتة' : 'Fixed amount']] },
      { name: 'value', label: state.lang === 'ar' ? 'القيمة' : 'Value', type: 'number', step: '0.01', required: true },
      { name: 'min_order', label: t('min_order'), type: 'number', step: '0.01' },
      { name: 'max_discount', label: state.lang === 'ar' ? 'الحد الأقصى للخصم (0 = بلا حد)' : 'Max discount (0 = none)', type: 'number', step: '0.01' },
      { name: 'starts_at', label: state.lang === 'ar' ? 'يبدأ في' : 'Starts at', type: 'datetime-local' },
      { name: 'ends_at', label: state.lang === 'ar' ? 'ينتهي في' : 'Ends at', type: 'datetime-local' },
      { name: 'usage_limit', label: state.lang === 'ar' ? 'إجمالي مرات الاستخدام (0 = بلا حد)' : 'Total usage limit (0 = none)', type: 'number' },
      { name: 'per_user_limit', label: state.lang === 'ar' ? 'مرات لكل عميل (0 = بلا حد)' : 'Per customer limit (0 = none)', type: 'number' },
      { name: 'scope', label: state.lang === 'ar' ? 'ينطبق على' : 'Applies to', type: 'select',
        options: [['all', state.lang === 'ar' ? 'كل الطلب' : 'Whole order'], ['category', t('categories')], ['product', t('products')]] },
      { name: 'scope_id', label: state.lang === 'ar' ? 'معرّف التصنيف/المنتج (عند التحديد)' : 'Category/Product ID (if scoped)' },
      { name: 'user_id', label: state.lang === 'ar' ? 'معرّف عميل محدد (اختياري)' : 'Specific customer ID (optional)' },
      { name: 'is_active', label: state.lang === 'ar' ? 'مفعّل' : 'Active', type: 'checkbox', default: true },
    ],
  });
}
async function adminBranches(body) {
  const branchesWrap = document.createElement('div');
  body.appendChild(branchesWrap);
  await crudSection(branchesWrap, {
    icon: '🏪', title: t('branches'), endpoint: '/api/admin/branches', canEdit: can('branches.manage'), wide: true,
    columns: [
      { label: t('branch'), render: i => `<b>${esc(L(i, 'name'))}</b><div class="small muted">${esc(L(i, 'address'))}</div>` },
      { label: t('delivery_fee'), render: i => money(i.delivery_fee) },
      { label: t('min_order'), render: i => money(i.min_order) },
      { label: t('eta'), render: i => i.eta_minutes + ' ' + t('minutes') },
      { label: state.lang === 'ar' ? 'يستقبل طلبات' : 'Accepting', render: i => boolTag(i.accepting_orders) },
      { label: state.lang === 'ar' ? 'مناطق التوصيل' : 'Zones', render: i => (i.zones || []).map(z => esc(L(z, 'name'))).join('، ') || '—' },
    ],
    fields: [
      { name: 'name_ar', label: 'اسم الفرع بالعربية', required: true }, { name: 'name_en', label: 'Branch name (EN)' },
      { name: 'address_ar', label: 'العنوان بالعربية', full: true }, { name: 'address_en', label: 'Address (EN)', full: true },
      { name: 'phone', label: t('phone') }, { name: 'hours_ar', label: 'مواعيد العمل بالعربية' }, { name: 'hours_en', label: 'Hours (EN)' },
      { name: 'lat', label: 'Latitude', type: 'number', step: 'any' }, { name: 'lng', label: 'Longitude', type: 'number', step: 'any' },
      { name: 'delivery_fee', label: t('delivery_fee'), type: 'number', step: '0.01' },
      { name: 'min_order', label: t('min_order'), type: 'number', step: '0.01' },
      { name: 'eta_minutes', label: t('eta') + ' (' + t('minutes') + ')', type: 'number', default: 45 },
      { name: 'sort', label: state.lang === 'ar' ? 'الترتيب' : 'Sort', type: 'number' },
      { name: 'accepting_orders', label: state.lang === 'ar' ? 'يستقبل طلبات' : 'Accepting orders', type: 'checkbox', default: true },
      { name: 'is_active', label: state.lang === 'ar' ? 'مفعّل' : 'Active', type: 'checkbox', default: true },
    ],
    afterSave: () => boot().then(renderShell),
  });
  const zonesWrap = document.createElement('div');
  zonesWrap.className = 'mt';
  body.appendChild(zonesWrap);
  await crudSection(zonesWrap, {
    icon: '🛵', title: state.lang === 'ar' ? 'مناطق التوصيل' : 'Delivery zones', endpoint: '/api/admin/zones', canEdit: can('branches.manage'),
    columns: [
      { label: t('zone'), render: i => `<b>${esc(L(i, 'name'))}</b>` },
      { label: t('branch'), render: i => esc(L(state.branches.find(b => b.id === i.branch_id) || {}, 'name')) },
      { label: t('delivery_fee'), render: i => money(i.fee) },
      { label: t('min_order'), render: i => money(i.min_order) },
      { label: t('eta'), render: i => i.eta_minutes + ' ' + t('minutes') },
      { label: state.lang === 'ar' ? 'مفعّلة' : 'Active', render: i => boolTag(i.is_active) },
    ],
    fields: [
      { name: 'branch_id', label: t('branch'), type: 'select', options: state.branches.map(b => [b.id, L(b, 'name')]) },
      { name: 'name_ar', label: 'اسم المنطقة بالعربية', required: true }, { name: 'name_en', label: 'Zone name (EN)' },
      { name: 'fee', label: t('delivery_fee'), type: 'number', step: '0.01' },
      { name: 'min_order', label: t('min_order'), type: 'number', step: '0.01' },
      { name: 'eta_minutes', label: t('eta'), type: 'number', default: 45 },
      { name: 'is_active', label: state.lang === 'ar' ? 'مفعّلة' : 'Active', type: 'checkbox', default: true },
    ],
    afterSave: () => boot().then(renderShell),
  });
}

async function adminCustomers(body, params = {}) {
  let segment = params.segment || '';
  const segments = [['', t('all')], ['new', ar() ? 'جدد (30 يوم)' : 'New (30d)'],
    ['repeat', ar() ? 'متكررون' : 'Repeat'], ['dormant', ar() ? 'لم يطلبوا من فترة' : 'Dormant'],
    ['top', ar() ? 'الأعلى إنفاقًا' : 'Top spenders']];
  body.innerHTML = adminHead('' + t('customers'),
    can('reports.export') ? `<a class="btn ghost sm" id="cu-export" href="/api/admin/export/customers">⬇️ CSV</a>` : '') + `
    <div class="tabs">${segments.map(([k, label]) =>
      `<button class="chip ${k === segment ? 'active' : ''}" data-cu-segment="${k}">${label}</button>`).join('')}</div>
    <div class="toolbar"><input class="input grow" id="cu-q" value="${esc(params.q || '')}" placeholder="🔎 ${t('search_admin')}" aria-label="${t('search_admin')}"></div>
    <div id="cu-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const exp = $('#cu-export', body);
    if (exp) exp.href = '/api/admin/export/customers' + (segment ? '?segment=' + segment : '');
    const { customers } = await api('/api/admin/customers?q=' + encodeURIComponent($('#cu-q').value) +
      (segment ? '&segment=' + segment : ''));
    $('#cu-list').innerHTML = customers.length ? `<div class="card tbl-wrap"><table class="tbl">
      <tr><th>${t('name')}</th><th>${t('phone')}</th><th>${t('orders')}</th><th>${state.lang === 'ar' ? 'إجمالي المشتريات' : 'Total spent'}</th><th>⭐</th><th>👛</th><th>${t('status')}</th><th></th></tr>
      ${customers.map(u => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.email || '')}</div></td>
        <td>${esc(u.phone || '')}${u.tags ? `<div class="small muted">🏷️ ${esc(u.tags)}</div>` : ''}</td><td>${u.orders_count}
          ${u.last_order_at ? `<div class="small muted">${fmtDate(u.last_order_at)}</div>` : ''}</td><td>${money(u.total_spent)}</td><td>${u.points}</td><td>${money(u.wallet_balance || 0)}</td>
        <td>${u.is_active ? '<span class="tag new">✓</span>' : '<span class="tag sale">⛔</span>'}</td>
        <td><button class="btn ghost sm" data-customer="${u.id}">${state.lang === 'ar' ? 'التفاصيل' : 'Details'}</button></td></tr>`).join('')}
      </table></div>` : `<div class="empty"><div class="ic">👥</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-customer]', body).forEach(b => b.onclick = async () => {
      const { customer: u } = await api('/api/admin/customers/' + b.dataset.customer);
      const box = openModal(`<h3>👤 ${esc(u.name)}</h3>
        <p class="muted">${esc(u.email || '')} · ${esc(u.phone || '')} · ⭐ ${u.points} ${t('points')} · 👛 ${money(u.wallet_balance || 0)}<br>
        ${state.lang === 'ar' ? 'مسجل منذ' : 'Registered'}: ${fmtDate(u.created_at)}</p>
        <h4>📍 ${t('addresses')}</h4>
        ${u.addresses.map(a => `<p class="small">• ${esc(a.label)}: ${esc([a.city, a.area, a.street, a.building].filter(Boolean).join('، '))}</p>`).join('') || '<p class="muted small">—</p>'}
        <h4>📦 ${t('my_orders')}</h4>
        ${u.orders.slice(0, 10).map(o => `<div class="spread small" style="padding:.3rem 0;border-bottom:1px dashed var(--border)">
          <span><b>${esc(o.code)}</b> ${statusPill(o.status)}</span><b>${money(o.total)}</b></div>`).join('') || '<p class="muted small">—</p>'}
        ${u.tags ? `<p class="small">🏷️ ${esc(u.tags)}</p>` : ''}
        ${(u.wallet_transactions || []).length ? `<h4 class="mt">👛 ${ar() ? 'آخر حركات المحفظة' : 'Recent wallet activity'}</h4>
          ${u.wallet_transactions.slice(0, 10).map(x => `<div class="spread small wallet-tx">
            <span>${esc(x.reason || x.kind)} <span class="muted">${fmtDate(x.created_at)}</span></span>
            <b>${x.amount >= 0 ? '+' : ''}${money(x.amount)}</b></div>`).join('')}` : ''}
        ${can('customers.manage') ? `<div class="field mt"><label>${state.lang === 'ar' ? 'ملاحظات داخلية (لا يراها العميل)' : 'Internal notes (hidden from customer)'}</label>
          <textarea class="input" id="cu-notes">${esc(u.admin_notes || '')}</textarea></div>
        <div class="field"><label>${ar() ? 'وسوم داخلية (افصل بفاصلة)' : 'Internal tags (comma separated)'}</label>
          <input class="input" id="cu-tags" value="${esc(u.tags || '')}" placeholder="${ar() ? 'VIP، بيحب الحار…' : 'VIP, likes spicy…'}"></div>
        <div class="form-grid">
          <div class="field"><label>${state.lang === 'ar' ? 'تعديل النقاط (+/-)' : 'Adjust points (+/-)'}</label>
          <input class="input" type="number" id="cu-points" value="0"></div>
          <div class="field"><label>${t('status')}</label>
          <label class="check"><input type="checkbox" id="cu-active" ${u.is_active ? 'checked' : ''}> ${state.lang === 'ar' ? 'الحساب مفعّل' : 'Account active'}</label></div>
        </div>
        <div class="flex" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button>
        <button class="btn" id="cu-save">${t('save')}</button></div>`
        : `<div class="flex mt" style="justify-content:flex-end"><button class="btn ghost" data-close>${t('cancel')}</button></div>`}`, true);
      $$('[data-close]', box).forEach(el => el.onclick = closeModal);
      const saveBtn = $('#cu-save', box);
      if (saveBtn) saveBtn.onclick = async () => {
        try {
          await api('/api/admin/customers/' + u.id, { method: 'PATCH', body: {
            admin_notes: $('#cu-notes', box).value, tags: $('#cu-tags', box)?.value || '',
            points_delta: Number($('#cu-points', box).value || 0),
            is_active: $('#cu-active', box).checked } });
          closeModal(); toast(t('saved') + ' ✓', 'success'); load();
        } catch (e) { toast(friendlyError(e), 'error'); }
      };
    });
  };
  $$('[data-cu-segment]', body).forEach(b => b.onclick = () => {
    segment = b.dataset.cuSegment;
    $$('[data-cu-segment]', body).forEach(x => x.classList.toggle('active', x === b));
    load();
  });
  let timer;
  $('#cu-q').oninput = () => { clearTimeout(timer); timer = setTimeout(load, 350); };
  load();
}
async function adminStaff(body) {
  const [staffData, rolesData] = await Promise.all([
    api('/api/admin/staff'),
    can('roles.manage') || can('staff.manage') ? api('/api/admin/roles').catch(() => null) : Promise.resolve(null),
  ]);
  const staff = staffData.staff;
  body.innerHTML = adminHead('' + t('staff'),
    can('staff.manage') ? `<button class="btn sm" id="staff-add">➕ ${t('add')}</button>` : '') + `
    <div class="card tbl-wrap"><table class="tbl">
    <tr><th>${t('name')}</th><th>${t('roles')}</th><th>${state.lang === 'ar' ? 'آخر دخول' : 'Last login'}</th>
    <th>${state.lang === 'ar' ? 'طلبات عالجها' : 'Orders handled'}</th><th>${state.lang === 'ar' ? 'عمليات' : 'Actions'}</th><th>${t('status')}</th><th></th></tr>
    ${staff.map(u => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.email || '')} · ${esc(u.phone || '')}</div></td>
      <td>${u.roles.map(r => `<span class="tag feat">${esc(state.lang === 'ar' ? r.name_ar : r.name_en)}</span>`).join(' ')}${u.open_shift ? ` <span class="tag new">🟢 ${ar() ? 'حاضر' : 'Present'}</span>` : ''}</td>
      <td class="small">${u.last_login_at ? fmtDate(u.last_login_at) : '—'}</td>
      <td>${u.handled_orders}</td><td>${u.activity_count}</td>
      <td>${u.is_active ? '<span class="tag new">✓</span>' : '<span class="tag sale">⛔</span>'}</td>
      <td>${can('staff.manage') ? `<div class="flex" style="flex-wrap:nowrap">
        <button class="btn ghost sm" data-staff-edit="${u.id}">✏️</button>
        <button class="btn ghost sm" data-staff-del="${u.id}">🗑️</button></div>` : ''}</td></tr>`).join('')}
    </table></div>`;
  const openForm = item => {
    if (!rolesData) { toast(state.lang === 'ar' ? 'تحتاج صلاحية إدارة الرتب لعرض الرتب' : 'Roles permission needed', 'error'); return; }
    const box = openModal(`<h3>${item ? '✏️ ' + t('edit') : '➕ ' + t('add')} — ${t('staff')}</h3>
      <form id="staff-form"><div class="form-grid">
        <div class="field"><label>${t('name')} *</label><input class="input" name="name" required value="${esc(item?.name || '')}"></div>
        <div class="field"><label>${t('email')} *</label><input class="input" name="email" type="email" required value="${esc(item?.email || '')}" ${item ? 'disabled' : ''}></div>
        <div class="field"><label>${t('phone')}</label><input class="input" name="phone" value="${esc(item?.phone || '')}"></div>
        <div class="field"><label>${t('password')}${item ? ' (' + (state.lang === 'ar' ? 'اتركها فارغة للإبقاء' : 'blank = keep') + ')' : ' *'}</label>
          <input class="input" name="password" type="password" ${item ? '' : 'required'} minlength="8"></div>
      </div>
      <h4>${t('roles')}</h4><div class="flex mb">
        ${rolesData.roles.filter(r => r.slug !== 'customer').map(r => `<label class="check">
          <input type="checkbox" class="staff-role" value="${r.id}" ${item?.roles.some(x => x.id === r.id) ? 'checked' : ''}>
          ${esc(state.lang === 'ar' ? r.name_ar : r.name_en)}</label>`).join('')}</div>
      ${item ? `<label class="check mb"><input type="checkbox" name="is_active" ${item.is_active ? 'checked' : ''}>
        ${state.lang === 'ar' ? 'الحساب مفعّل' : 'Account active'}</label>` : ''}
      <details><summary style="cursor:pointer;font-weight:800">🔐 ${state.lang === 'ar' ? 'صلاحيات فردية إضافية / ممنوعة' : 'Individual grant / deny permissions'}</summary>
        <div class="perm-grid mt">${rolesData.permissions.map(p => `<div class="flex" style="justify-content:space-between">
          <span class="small">${esc(state.lang === 'ar' ? p.name_ar : p.name_en)}</span>
          <select class="input staff-perm" data-key="${p.key}" style="width:120px;padding:.3rem">
            <option value="">—</option><option value="grant">✅ ${state.lang === 'ar' ? 'منح' : 'Grant'}</option>
            <option value="deny">⛔ ${state.lang === 'ar' ? 'منع' : 'Deny'}</option></select></div>`).join('')}</div>
      </details>
      <div class="flex mt" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>${t('cancel')}</button>
      <button class="btn">${t('save')}</button></div></form>`, true);
    $$('[data-close]', box).forEach(el => el.onclick = closeModal);
    $('#staff-form', box).onsubmit = async e => {
      e.preventDefault();
      const f = formData(e.target);
      const payload = { name: f.name, email: f.email, phone: f.phone,
        role_ids: $$('.staff-role:checked', box).map(el => el.value),
        permissions: $$('.staff-perm', box).filter(el => el.value).map(el => ({ key: el.dataset.key, effect: el.value })) };
      if (f.password) payload.password = f.password;
      if (item) payload.is_active = !!e.target.is_active?.checked;
      try {
        if (item) await api('/api/admin/staff/' + item.id, { method: 'PUT', body: payload });
        else await api('/api/admin/staff', { method: 'POST', body: payload });
        closeModal(); toast(t('saved') + ' ✓', 'success'); router();
      } catch (err) { toast(friendlyError(err), 'error'); }
    };
  };
  const addBtn = $('#staff-add');
  if (addBtn) addBtn.onclick = () => openForm(null);
  $$('[data-staff-edit]', body).forEach(b => b.onclick = () => openForm(staff.find(u => u.id === b.dataset.staffEdit)));
  $$('[data-staff-del]', body).forEach(b => b.onclick = async () => {
    if (await confirmDialog(t('delete') + '؟')) {
      try { await api('/api/admin/staff/' + b.dataset.staffDel, { method: 'DELETE', body: {} }); toast(t('removed'), 'success'); router(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    }
  });
}
async function adminRoles(body) {
  const { roles, permissions } = await api('/api/admin/roles');
  body.innerHTML = adminHead('' + t('roles'), `<button class="btn sm" id="role-add">➕ ${t('add')}</button>`) + `
    <div class="grid grid-3">${roles.map(r => `<div class="card">
      <div class="spread"><h3 style="margin:0">${esc(state.lang === 'ar' ? r.name_ar : r.name_en)}</h3>
      ${r.is_system ? '<span class="tag best">System</span>' : ''}</div>
      <div class="small muted">${esc(r.slug)} · ${r.users_count} ${state.lang === 'ar' ? 'مستخدم' : 'users'} ·
      ${r.slug === 'super_admin' ? (state.lang === 'ar' ? 'كل الصلاحيات' : 'All permissions') : r.permissions.length + ' ' + (state.lang === 'ar' ? 'صلاحية' : 'permissions')}</div>
      <div class="flex mt"><button class="btn ghost sm" data-role-edit="${r.id}">✏️ ${t('edit')}</button>
      ${!r.is_system ? `<button class="btn ghost sm" data-role-del="${r.id}">🗑️</button>` : ''}</div>
    </div>`).join('')}</div>`;
  const openForm = role => {
    const groups = {};
    permissions.forEach(p => { groups[p.grp] = groups[p.grp] || []; groups[p.grp].push(p); });
    const box = openModal(`<h3>${role ? '✏️ ' + t('edit') : '➕ ' + t('add')} — ${t('roles')}</h3>
      <form id="role-form"><div class="form-grid">
        <div class="field"><label>اسم الرتبة بالعربية *</label><input class="input" name="name_ar" required value="${esc(role?.name_ar || '')}"></div>
        <div class="field"><label>Role name (EN)</label><input class="input" name="name_en" value="${esc(role?.name_en || '')}"></div>
        ${!role ? `<div class="field"><label>Slug (English ID) *</label><input class="input" name="slug" required placeholder="shift_supervisor"></div>` : ''}
      </div>
      ${role?.slug === 'super_admin' ? `<p class="muted">👑 ${state.lang === 'ar' ? 'المشرف العام يملك كل الصلاحيات دائمًا ولا يمكن تقليصها.' : 'Super Admin always has all permissions.'}</p>`
      : Object.entries(groups).map(([grp, perms]) => `<h4 class="mt">${esc(grp)}</h4><div class="perm-grid">
        ${perms.map(p => `<label class="check"><input type="checkbox" class="role-perm" value="${p.key}"
          ${role?.permissions.includes(p.key) ? 'checked' : ''}> ${esc(state.lang === 'ar' ? p.name_ar : p.name_en)}</label>`).join('')}</div>`).join('')}
      <div class="flex mt" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>${t('cancel')}</button>
      <button class="btn">${t('save')}</button></div></form>`, true);
    $$('[data-close]', box).forEach(el => el.onclick = closeModal);
    $('#role-form', box).onsubmit = async e => {
      e.preventDefault(); const f = formData(e.target);
      const payload = { name_ar: f.name_ar, name_en: f.name_en, slug: f.slug,
        permissions: $$('.role-perm:checked', box).map(el => el.value) };
      try {
        if (role) await api('/api/admin/roles/' + role.id, { method: 'PUT', body: payload });
        else await api('/api/admin/roles', { method: 'POST', body: payload });
        closeModal(); toast(t('saved') + ' ✓', 'success'); router();
      } catch (err) { toast(friendlyError(err), 'error'); }
    };
  };
  $('#role-add').onclick = () => openForm(null);
  $$('[data-role-edit]', body).forEach(b => b.onclick = () => openForm(roles.find(r => r.id === b.dataset.roleEdit)));
  $$('[data-role-del]', body).forEach(b => b.onclick = async () => {
    if (await confirmDialog(t('delete') + '؟')) {
      try { await api('/api/admin/roles/' + b.dataset.roleDel, { method: 'DELETE', body: {} }); toast(t('removed'), 'success'); router(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    }
  });
}
async function adminPayments(body) {
  const { payments } = await api('/api/admin/payments');
  body.innerHTML = adminHead('' + t('payments')) + `
    <div id="pay-methods" class="mb"></div>
    <div class="card tbl-wrap"><table class="tbl">
    <tr><th>${t('order_code')}</th><th>${t('name')}</th><th>${t('payment')}</th><th>${t('total')}</th><th>${t('status')}</th><th>${t('proof')}</th><th>${state.lang === 'ar' ? 'الوقت' : 'Time'}</th></tr>
    ${payments.map(p => `<tr><td><b>${esc(p.order_code)}</b></td><td>${esc(p.customer_name)}<div class="small muted">${esc(p.phone)}</div></td>
      <td>${p.kind === 'refund' ? '↩️ ' : ''}${esc(p.method)}${p.reason ? `<div class="small muted">${esc(p.reason)}</div>` : ''}</td><td>${money(p.amount)}</td>
      <td><span class="status-pill ${p.status === 'paid' ? 'st-delivered' : p.status === 'proof_submitted' ? 'st-preparing' : 'st-new'}">${esc(payStatusLabel(p.status) || p.status)}</span></td>
      <td>${p.proof ? `<a target="_blank" rel="noopener" href="/api/admin/proof/${esc(p.proof)}">🧾</a>` : '—'}</td>
      <td class="small">${fmtDate(p.created_at)}</td></tr>`).join('') || `<tr><td colspan="7" class="center muted">${t('no_results')}</td></tr>`}
    </table></div>
    <p class="small muted mt">${state.lang === 'ar'
      ? 'تأكيد أو رفض الدفع يتم من تفاصيل الطلب في صفحة الطلبات. الدفع بالبطاقة لا يُفعَّل إلا بعد ربط بوابة دفع معتمدة بمفاتيحها الحقيقية على الخادم، ولا يُعرض أي دفع على أنه ناجح دون تأكيد من المزود.'
      : 'Confirm/reject payments from order details. Card payments activate only after connecting a real gateway with its keys on the server; no payment is shown successful without provider confirmation.'}</p>`;
  if (can('settings.manage')) {
    await crudSection($('#pay-methods'), {
      icon: '💳', title: state.lang === 'ar' ? 'طرق الدفع' : 'Payment methods', endpoint: '/api/admin/payment-methods',
      canEdit: true, wide: true,
      columns: [
        { label: state.lang === 'ar' ? 'الطريقة' : 'Method', render: i => `<b>${esc(L(i, 'name'))}</b><div class="small muted">${esc(i.code)} · ${esc(i.type)}</div>` },
        { label: t('payment_fee'), render: i => i.fee ? money(i.fee) : '—' },
        { label: t('proof'), render: i => boolTag(i.requires_proof) },
        { label: state.lang === 'ar' ? 'مفعّلة' : 'Enabled', render: i => boolTag(i.is_enabled) },
      ],
      fields: [
        { name: 'code', label: 'Code (English ID)', required: true },
        { name: 'name_ar', label: 'الاسم بالعربية', required: true }, { name: 'name_en', label: 'Name (EN)' },
        { name: 'type', label: state.lang === 'ar' ? 'النوع' : 'Type', type: 'select',
          options: [['cash', 'Cash'], ['transfer', 'Bank transfer'], ['wallet', 'E-wallet'], ['gateway', 'Gateway']] },
        { name: 'instructions_ar', label: 'تعليمات الدفع بالعربية', type: 'textarea', full: true },
        { name: 'instructions_en', label: 'Payment instructions (EN)', type: 'textarea', full: true },
        { name: 'fee', label: t('payment_fee'), type: 'number', step: '0.01' },
        { name: 'sort', label: state.lang === 'ar' ? 'الترتيب' : 'Sort', type: 'number' },
        { name: 'requires_proof', label: state.lang === 'ar' ? 'يتطلب إثبات دفع' : 'Requires proof', type: 'checkbox' },
        { name: 'is_enabled', label: state.lang === 'ar' ? 'مفعّلة' : 'Enabled', type: 'checkbox', default: true },
      ],
      afterSave: () => boot().then(renderShell),
    });
  }
}
async function adminReviews(body) {
  let status = '';
  body.innerHTML = adminHead('' + t('reviews_admin')) + `
    <div class="tabs">${[['', t('all')], ['pending', state.lang === 'ar' ? 'بانتظار المراجعة' : 'Pending'],
      ['approved', state.lang === 'ar' ? 'منشورة' : 'Approved'], ['hidden', state.lang === 'ar' ? 'مخفية' : 'Hidden']]
      .map(([k, label]) => `<button class="chip ${k === status ? 'active' : ''}" data-rv-status="${k}">${label}</button>`).join('')}</div>
    <div id="rv-list"><div class="spinner"></div></div>`;
  const load = async () => {
    const { reviews } = await api('/api/admin/reviews?status=' + status);
    $('#rv-list').innerHTML = reviews.length ? `<div class="grid grid-3">${reviews.map(r => `
      <div class="card"><div class="spread"><b>${esc(r.user_name)}</b><span class="stars">${stars(r.rating)}</span></div>
        <div class="small muted">${esc(r.product_ar)} · ${esc(r.order_code)} · ${fmtDate(r.created_at)}</div>
        <p>${esc(r.comment)}</p>
        ${r.image ? `<a target="_blank" rel="noopener" href="/api/admin/proof/${esc(r.image)}">📷</a>` : ''}
        <div class="flex mt">
          <span class="status-pill ${r.status === 'approved' ? 'st-delivered' : r.status === 'pending' ? 'st-preparing' : 'st-cancelled'}">${esc(r.status)}</span>
          ${r.status !== 'approved' ? `<button class="btn sm" data-rv="${r.id}|approved">✅ ${state.lang === 'ar' ? 'نشر' : 'Approve'}</button>` : ''}
          ${r.status !== 'hidden' ? `<button class="btn ghost sm" data-rv="${r.id}|hidden">🙈 ${state.lang === 'ar' ? 'إخفاء' : 'Hide'}</button>` : ''}
        </div></div>`).join('')}</div>` : `<div class="empty"><div class="ic">⭐</div><h3>${t('no_results')}</h3></div>`;
    $$('[data-rv]', body).forEach(b => b.onclick = async () => {
      const [id, st] = b.dataset.rv.split('|');
      await api('/api/admin/reviews/' + id, { method: 'PATCH', body: { status: st } });
      toast(t('saved') + ' ✓', 'success'); load();
    });
  };
  $$('[data-rv-status]', body).forEach(b => b.onclick = () => {
    status = b.dataset.rvStatus;
    $$('[data-rv-status]', body).forEach(c => c.classList.toggle('active', c === b));
    load();
  });
  load();
}
async function adminReports(body) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 29 * 86400e3).toISOString().slice(0, 10);
  body.innerHTML = adminHead('' + t('reports'),
    can('reports.export') ? `<a class="btn ghost sm" href="/api/admin/export/orders">⬇️ ${t('orders')} CSV</a>
      <a class="btn ghost sm" href="/api/admin/export/products">⬇️ ${t('products')} CSV</a>
      <a class="btn ghost sm" href="/api/admin/export/customers">⬇️ ${t('customers')} CSV</a>
      <button class="btn ghost sm" onclick="window.print()">🖨️ PDF</button>` : '') + `
    <div class="toolbar"><label>${t('from')} <input class="input" type="date" id="rp-from" value="${monthAgo}" style="width:auto"></label>
    <label>${t('to')} <input class="input" type="date" id="rp-to" value="${today}" style="width:auto"></label>
    <button class="btn sm" id="rp-load">${t('apply')}</button></div>
    <div id="rp-body" class="print-area"><div class="spinner"></div></div>`;
  const load = async () => {
    const d = await api(`/api/admin/reports?from=${$('#rp-from').value}&to=${$('#rp-to').value}`);
    const max = Math.max(1, ...d.by_day.map(x => x.sales));
    const stat = (ic, label, value) => `<div class="card stat"><div class="ic">${ic}</div><div class="stat-text"><span class="muted">${label}</span><b>${value}</b></div></div>`;
    const table = (title, head, rows) => `<div class="card"><h3>${title}</h3><div class="tbl-wrap"><table class="tbl">
      <tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td class="muted">${t('no_results')}</td></tr>`}</table></div></div>`;
    $('#rp-body').innerHTML = `
      <div class="grid grid-4">
        ${stat('💰', t('sales'), money(d.summary.revenue))}
        ${stat('📦', t('orders'), d.summary.orders)}
        ${stat('🧾', t('avg_order'), money(d.summary.avg_order))}
        ${stat('❌', t('cancelled'), d.summary.cancelled)}
        ${stat('🎟️', t('discount'), money(d.summary.discounts))}
        ${stat('🛵', t('delivery_fee'), money(d.summary.delivery_fees))}
        ${stat('🏭', state.lang === 'ar' ? 'تكلفة الأصناف المعلومة' : 'Known item cost', money(d.summary.cost))}
        ${stat('📈', state.lang === 'ar' ? 'ربح تقريبي' : 'Approx. profit',
          money(d.summary.approx_profit ?? d.summary.profit) + (d.summary.margin_percent ? ' · ' + d.summary.margin_percent + '%' : ''))}
      </div>
      <div class="card mt"><h3>${ar() ? 'مقارنة بالفترة اللي قبلها' : 'Compared with previous period'}</h3>
        <div class="small muted">${esc(d.compare?.from || '')} – ${esc(d.compare?.to || '')}</div>
        <div class="grid grid-3 mt">
          <div><span class="muted small">${t('sales')}</span><div><b>${money(d.summary.revenue)}</b>
            ${d.compare?.revenue_change_percent != null ? `<span class="delta ${d.compare.revenue_change_percent >= 0 ? 'up' : 'down'}">${d.compare.revenue_change_percent >= 0 ? '▲' : '▼'} ${Math.abs(d.compare.revenue_change_percent)}%</span>` : ''}</div>
            <div class="small muted">${ar() ? 'قبلها' : 'before'}: ${money(d.compare?.revenue || 0)}</div></div>
          <div><span class="muted small">${t('orders')}</span><div><b>${d.summary.orders}</b>
            ${d.compare?.orders_change_percent != null ? `<span class="delta ${d.compare.orders_change_percent >= 0 ? 'up' : 'down'}">${d.compare.orders_change_percent >= 0 ? '▲' : '▼'} ${Math.abs(d.compare.orders_change_percent)}%</span>` : ''}</div>
            <div class="small muted">${ar() ? 'قبلها' : 'before'}: ${d.compare?.orders || 0}</div></div>
          <div><span class="muted small">${ar() ? 'هامش تقريبي' : 'Approx. margin'}</span>
            <div><b>${d.summary.margin_percent || 0}%</b></div>
            <div class="small muted">${ar()
              ? `من ${d.summary.costed_items || 0} صنف له تكلفة، و${d.summary.uncosted_items || 0} صنف بلا تكلفة مستبعد من حساب الربح. الربح تقريبي ولا يشمل الإيجار والمرتبات وباقي المصروفات.`
              : `From ${d.summary.costed_items || 0} costed items; ${d.summary.uncosted_items || 0} uncosted items are excluded. Approx. only, excludes rent, salaries and other expenses.`}</div></div>
        </div>
        <div class="flex mt">
          <span class="chip static">🎟️ ${ar() ? 'استخدام كوبونات' : 'Coupon uses'}: ${d.coupons?.uses || 0} · ${money(d.coupons?.discount_total || 0)}</span>
          <span class="chip static">⭐ ${ar() ? 'نقاط اكتُسبت' : 'Points earned'}: ${d.points?.earned || 0} · ${ar() ? 'استُبدلت' : 'redeemed'}: ${d.points?.redeemed || 0}</span>
          <span class="chip static">🎁 ${ar() ? 'إحالات' : 'Referrals'}: ${d.referrals?.invited || 0} · ${ar() ? 'أكملوا' : 'completed'}: ${d.referrals?.completed || 0} · ${ar() ? 'نقاطها' : 'points'}: ${d.referrals?.points_granted || 0}</span>
          <span class="chip static">🕐 ${t('happy_hour')}: ${money(d.summary.happy_discounts || 0)}</span>
          <span class="chip static">👛 ${ar() ? 'من المحافظ' : 'Wallet used'}: ${money(d.summary.wallet_used || d.wallet?.used_in_period || 0)} · ${ar() ? 'التزامات حالية' : 'liability now'}: ${money(d.wallet?.liability || 0)}</span>
          <span class="chip static">↩️ ${ar() ? 'استردادات' : 'Refunds'}: ${money(d.summary.refunds || 0)} · ${ar() ? 'صافي الإيراد' : 'net revenue'}: ${money(d.summary.net_revenue ?? d.summary.revenue)}</span>
          <span class="chip static">🎁 ${t('giftcards')}: ${d.gift_cards?.active_count || 0} ${ar() ? 'نشطة' : 'active'} · ${money(d.gift_cards?.active_value || 0)}</span>
          <span class="chip static">🕐 ${t('shifts')}: ${d.shifts?.total_hours || 0} ${ar() ? 'ساعة في الفترة' : 'hours in period'}</span>
        </div>
        <div class="grid grid-2 mt">
          <div><h4>🕐 ${ar() ? 'أفضل أوقات' : 'Best hours'}</h4>
            ${(d.best_hours || []).map(x => `<div class="spread small"><span>${String(x.hour).padStart(2, '0')}:00</span><b>${x.orders} · ${money(x.sales)}</b></div>`).join('') || '<p class="muted small">—</p>'}</div>
          <div><h4>🗓️ ${ar() ? 'أفضل أيام' : 'Best days'}</h4>
            ${(d.best_days || []).map(x => `<div class="spread small"><span>${(ar() ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])[x.day]}</span><b>${x.orders} · ${money(x.sales)}</b></div>`).join('') || '<p class="muted small">—</p>'}</div>
        </div>
      </div>
      <div class="card mt"><h3>${t('sales')} — ${state.lang === 'ar' ? 'يوم بيوم' : 'by day'}</h3>
        ${lineChartSvg(d.by_day)}</div>
      <div class="grid grid-2 mt">
        <div class="card"><h3>${t('top_products')}</h3>
          ${hBarSvg(d.top_products.slice(0, 8).map(p => ({ label: state.lang === 'ar' ? p.name_ar : (p.name_en || p.name_ar), value: p.revenue, display: money(p.revenue) + ' · ' + p.qty })))}</div>
        <div class="card"><h3>${t('payment')}</h3>
          ${donutSvg(d.by_payment.map(p => ({ label: p.key, value: p.total, display: money(p.total) })))}</div>
      </div>
      <div class="grid grid-2 mt">
        ${table('🔥 ' + t('top_products'), [t('products'), t('qty'), t('sales')],
          d.top_products.map(p => `<tr><td>${esc(state.lang === 'ar' ? p.name_ar : p.name_en)}</td><td>${p.qty}</td><td>${money(p.revenue)}</td></tr>`))}
        ${table('👥 ' + t('customers'), [t('name'), t('orders'), t('total')],
          d.top_customers.map(c => `<tr><td>${esc(c.name)}<div class="small muted">${esc(c.phone)}</div></td><td>${c.orders}</td><td>${money(c.total)}</td></tr>`))}
        ${table('💳 ' + t('payment'), [t('payment'), t('orders'), t('total')],
          d.by_payment.map(p => `<tr><td>${esc(p.key)}</td><td>${p.orders}</td><td>${money(p.total)}</td></tr>`))}
        ${table('📦 ' + t('status'), [t('status'), t('orders'), t('total')],
          d.by_status.map(p => `<tr><td>${statusPill(p.key)}</td><td>${p.orders}</td><td>${money(p.total)}</td></tr>`))}
        ${table('🧑‍💼 ' + t('staff'), [t('name'), state.lang === 'ar' ? 'طلبات عالجها' : 'Orders handled', state.lang === 'ar' ? 'إجراءات' : 'Actions'],
          d.staff_activity.map(s2 => `<tr><td>${esc(s2.name)}</td><td>${s2.orders_handled}</td><td>${s2.actions}</td></tr>`))}
        ${table('🌐 ' + (state.lang === 'ar' ? 'قناة الطلب' : 'Order channel'), ['Channel', t('orders'), t('total')],
          d.by_channel.map(p => `<tr><td>${p.key === 'whatsapp' ? '💬 WhatsApp' : '🌐 Web'}</td><td>${p.orders}</td><td>${money(p.total)}</td></tr>`))}
      </div>`;
  };
  $('#rp-load').onclick = load;
  load();
}
async function adminNotifications(body) {
  const { notifications } = await api('/api/admin/notifications');
  body.innerHTML = adminHead('' + t('notifications'),
    `<button class="btn ghost sm" id="an-read">${t('mark_read')}</button>`) +
    (notifications.length ? notifications.map(n => `<div class="card mb" style="${n.is_read ? 'opacity:.65' : ''}">
      <b>${esc(n.title_ar)}</b><div class="muted">${esc(n.body_ar)}</div>
      <div class="small muted">${fmtDate(n.created_at)} ${n.link ? `· <a href="${esc(n.link)}" style="color:var(--primary);font-weight:700">${t('orders')}</a>` : ''}</div></div>`).join('')
    : `<div class="empty"><div class="ic">🔔</div><h3>${t('no_notifications')}</h3></div>`);
  $('#an-read').onclick = async () => { await api('/api/account/notifications/read', { method: 'POST', body: {} }); router(); };
}
async function adminAudit(body) {
  const { logs } = await api('/api/admin/audit');
  body.innerHTML = adminHead('' + t('audit')) + `<div class="card tbl-wrap"><table class="tbl">
    <tr><th>${state.lang === 'ar' ? 'الوقت' : 'Time'}</th><th>${state.lang === 'ar' ? 'المستخدم' : 'User'}</th>
    <th>${state.lang === 'ar' ? 'الإجراء' : 'Action'}</th><th>${state.lang === 'ar' ? 'التفاصيل' : 'Details'}</th><th>IP</th></tr>
    ${logs.map(l => `<tr><td class="small">${fmtDate(l.created_at)}</td><td>${esc(l.user_name || '—')}</td>
      <td><code>${esc(l.action)}</code><div class="small muted">${esc(l.entity)} ${esc(l.entity_id)}</div></td>
      <td class="small">${esc(String(l.details || '').slice(0, 160))}</td><td class="small">${esc(l.ip)}</td></tr>`).join('')}
    </table></div>`;
}
async function adminSettings(body) {
  const { settings: s, capabilities: caps } = await api('/api/admin/settings');
  const F = (name, label, type = 'text', full = false) => `<div class="field" ${full ? 'style="grid-column:1/-1"' : ''}>
    <label>${label}</label>${type === 'textarea'
      ? `<textarea class="input" name="${name}">${esc(s[name] ?? '')}</textarea>`
      : `<input class="input" type="${type}" name="${name}" value="${esc(s[name] ?? '')}" ${type === 'number' ? 'step="any"' : ''}>`}</div>`;
  const C = (name, label) => `<div class="field"><label>${label}</label>
    <label class="check"><input type="checkbox" name="${name}" ${s[name] ? 'checked' : ''}> ${state.lang === 'ar' ? 'مفعّل' : 'Enabled'}</label></div>`;
  body.innerHTML = adminHead('' + t('settings')) + `
    <div class="card mb"><h3>🔌 ${state.lang === 'ar' ? 'حالة الربط الخارجي' : 'External integrations'}</h3>
      <div class="flex">
        <span class="chip">${caps.smtp ? '✅' : '⛔'} SMTP ${state.lang === 'ar' ? 'البريد' : 'Email'}</span>
        <span class="chip">${caps.sms ? '✅' : '⛔'} SMS</span>
        <span class="chip">${caps.gateway ? '✅ ' + esc(caps.gateway_provider) : '⛔'} ${state.lang === 'ar' ? 'بوابة الدفع' : 'Payment gateway'}</span>
      </div>
      <p class="small muted">${state.lang === 'ar'
        ? 'تُفعَّل هذه الخدمات فقط عند ضبط مفاتيحها الحقيقية في متغيرات بيئة الخادم (راجع ملف README). النظام لا يدّعي إرسال بريد أو نجاح دفع دون مزود حقيقي.'
        : 'These activate only when their real keys are set in server environment variables (see README). The system never claims an email was sent or a payment succeeded without a real provider.'}</p>
    </div>
    <div class="toolbar"><input class="input grow" id="settings-search" type="search"
      placeholder="🔎 ${ar() ? 'دور في الإعدادات…' : 'Search settings…'}" aria-label="${ar() ? 'بحث في الإعدادات' : 'Search settings'}"></div>
    <form id="settings-form">
      <div class="card mb settings-preview-card"><h3>${state.lang === 'ar' ? 'معاينة مباشرة' : 'Live preview'}</h3>
        <div class="settings-preview" id="settings-preview">
          <div class="sp-logo" id="sp-logo">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : '<span>🍽️</span>'}</div>
          <div class="sp-text"><b id="sp-name">${esc(s.restaurant_name_ar || '')}</b>
          <small id="sp-tagline">${esc(s.tagline_ar || '')}</small></div>
          <span class="btn sm" id="sp-btn" style="pointer-events:none">${t('order_now')}</span>
        </div>
        <p class="small muted">${state.lang === 'ar' ? 'الاسم والشعار والألوان بتتحدث هنا وانت بتعدل، قبل ما تحفظ.' : 'Name, tagline and colors update here as you edit, before saving.'}</p>
      </div>
      <div class="card mb"><h3>${state.lang === 'ar' ? 'هوية المطعم' : 'Restaurant identity'}</h3><div class="form-grid">
        ${F('restaurant_name_ar', 'اسم المطعم بالعربية')}${F('restaurant_name_en', 'Restaurant name (EN)')}
        ${F('tagline_ar', 'الشعار التسويقي بالعربية')}${F('tagline_en', 'Tagline (EN)')}
        ${F('about_ar', 'نبذة بالعربية', 'textarea', true)}${F('about_en', 'About (EN)', 'textarea', true)}
        ${F('features_ar', 'المميزات بالعربية (افصل بـ |)', 'text', true)}${F('features_en', 'Features (EN, split with |)', 'text', true)}
        <div class="field"><label>🖼️ Logo</label><div class="flex">
          <input class="input" name="logo" value="${esc(s.logo || '')}" style="flex:1" placeholder="https://…">
          <label class="btn ghost sm" style="cursor:pointer">⬆️<input type="file" class="set-upload" data-target="logo" accept="image/*" hidden></label></div></div>
        <div class="field"><label>🖼️ Hero</label><div class="flex">
          <input class="input" name="hero_image" value="${esc(s.hero_image || '')}" style="flex:1" placeholder="https://…">
          <label class="btn ghost sm" style="cursor:pointer">⬆️<input type="file" class="set-upload" data-target="hero_image" accept="image/*" hidden></label></div></div>
        ${F('color_primary', state.lang === 'ar' ? 'اللون الأساسي' : 'Primary color', 'color')}
        ${F('color_accent', state.lang === 'ar' ? 'اللون المساعد' : 'Accent color', 'color')}
        ${F('color_dark', state.lang === 'ar' ? 'اللون الداكن' : 'Dark color', 'color')}
      </div></div>
      <div class="card mb"><h3>📞 ${t('contact')}</h3><div class="form-grid">
        ${F('phone', t('phone'))}${F('whatsapp', 'WhatsApp (2010xxxxxxxx)')}${F('email', t('email'))}
        ${F('address_ar', 'العنوان بالعربية')}${F('address_en', 'Address (EN)')}
        ${F('hours_ar', 'مواعيد العمل بالعربية')}${F('hours_en', 'Hours (EN)')}
        ${F('open_time', state.lang === 'ar' ? 'يفتح الساعة (11:00)' : 'Opens at (11:00)', 'time')}
        ${F('close_time', state.lang === 'ar' ? 'يقفل الساعة (00:00 = منتصف الليل)' : 'Closes at (00:00 = midnight)', 'time')}
        ${F('map_lat', 'Map Latitude', 'number')}${F('map_lng', 'Map Longitude', 'number')}
        ${F('facebook', 'Facebook URL')}${F('instagram', 'Instagram URL')}${F('tiktok', 'TikTok URL')}
        ${F('x', 'X URL')}${F('youtube', 'YouTube URL')}
      </div></div>
      <div class="card mb"><h3>🧾 ${state.lang === 'ar' ? 'الطلبات والعملة والنقاط' : 'Orders, currency & points'}</h3><div class="form-grid">
        ${F('currency_ar', 'العملة بالعربية')}${F('currency_en', 'Currency (EN)')}
        ${F('tax_percent', state.lang === 'ar' ? 'نسبة الضريبة %' : 'Tax %', 'number')}
        ${F('min_order', t('min_order'), 'number')}
        ${F('points_per_egp', state.lang === 'ar' ? 'نقاط مكتسبة لكل جنيه' : 'Points earned per EGP', 'number')}
        ${F('point_value_egp', state.lang === 'ar' ? 'قيمة النقطة بالجنيه' : 'Point value in EGP', 'number')}
        ${F('daily_sales_goal', state.lang === 'ar' ? 'هدف مبيعات اليوم (0 = بدون هدف)' : 'Daily sales goal (0 = none)', 'number')}
        ${F('low_stock_threshold', state.lang === 'ar' ? 'تنبيه المخزون عند أو أقل من' : 'Low stock alert at or below', 'number')}
        ${C('reservations_enabled', ar() ? 'حجز الطاولات' : 'Table booking')}
        ${F('reservation_max_guests', ar() ? 'أقصى أفراد في الحجز من الموقع' : 'Max guests per online booking', 'number')}
        ${C('catering_enabled', ar() ? 'طلبات المناسبات والعزومات' : 'Catering requests')}
        ${F('referral_points', ar() ? 'نقاط الإحالة للطرفين (0 = إيقاف)' : 'Referral points for both (0 = off)', 'number')}
        ${F('late_new_minutes', ar() ? 'تنبيه تأخير: طلب جديد بعد (دقيقة)' : 'Late alert: new order after (min)', 'number')}
        ${F('late_confirmed_minutes', ar() ? 'تنبيه تأخير: مؤكد بعد (دقيقة)' : 'Late alert: confirmed after (min)', 'number')}
        ${F('late_preparing_minutes', ar() ? 'تنبيه تأخير: تحضير بعد (دقيقة)' : 'Late alert: preparing after (min)', 'number')}
        ${C('allow_scheduling', state.lang === 'ar' ? 'السماح بجدولة الطلب' : 'Allow scheduled orders')}
        ${C('require_email_verification', state.lang === 'ar' ? 'اشتراط تأكيد البريد للدخول' : 'Require email verification')}
        ${C('reviews_auto_approve', state.lang === 'ar' ? 'نشر التقييمات تلقائيًا' : 'Auto-approve reviews')}
      </div></div>
      <div class="card mb"><h3>👛 ${ar() ? 'المحفظة وبطاقات الهدايا والساعة السعيدة' : 'Wallet, gift cards & happy hour'}</h3><div class="form-grid">
        ${C('wallet_enabled', ar() ? 'محفظة العميل' : 'Customer wallet')}
        ${C('gift_cards_enabled', ar() ? 'شحن بطاقات الهدايا' : 'Gift card redemption')}
        ${F('abandoned_cart_hours', ar() ? 'السلة متروكة بعد (ساعة، 0 = فورًا)' : 'Abandoned cart after (hours, 0 = immediately)', 'number')}
        ${C('happy_enabled', ar() ? 'الساعة السعيدة (خصم تلقائي)' : 'Happy hour (automatic discount)')}
        ${F('happy_days', ar() ? 'أيام الساعة السعيدة (0 الأحد … 6 السبت، افصل بفاصلة)' : 'Happy days (0 Sun … 6 Sat, comma separated)')}
        ${F('happy_from', ar() ? 'تبدأ الساعة' : 'Starts at', 'time')}
        ${F('happy_to', ar() ? 'تنتهي الساعة' : 'Ends at', 'time')}
        <div class="field"><label>${ar() ? 'نوع الخصم' : 'Discount type'}</label>
          <select class="input" name="happy_type">
            <option value="percent" ${s.happy_type !== 'fixed' ? 'selected' : ''}>${ar() ? 'نسبة %' : 'Percent %'}</option>
            <option value="fixed" ${s.happy_type === 'fixed' ? 'selected' : ''}>${ar() ? 'قيمة ثابتة' : 'Fixed amount'}</option>
          </select></div>
        ${F('happy_value', ar() ? 'قيمة الخصم (نسبة أو جنيه)' : 'Discount value', 'number')}
        ${F('happy_min_order', ar() ? 'أقل طلب للخصم (0 = بلا حد)' : 'Minimum order (0 = none)', 'number')}
        ${F('happy_max_discount', ar() ? 'أقصى خصم (0 = بلا سقف)' : 'Max discount (0 = no cap)', 'number')}
        ${C('happy_stack_coupon', ar() ? 'الجمع بين الساعة السعيدة والكوبون' : 'Stack happy hour with coupon')}
      </div>
      <p class="small muted">${ar()
        ? 'الساعة السعيدة معطلة افتراضيًا حتى تفعّلها. من غير جمع مع الكوبون، النظام يطبق الخصم الأكبر بس عشان العميل ما يخسرش. التوقيت بتوقيت المطعم.'
        : 'Happy hour is off by default until you enable it. Without stacking, the bigger of coupon or happy hour applies. Times use the restaurant timezone.'}</p></div>
      <div class="card mb"><h3>🔎 SEO & ${state.lang === 'ar' ? 'السياسات' : 'Policies'}</h3><div class="form-grid">
        ${F('seo_title_ar', 'SEO Title', 'text', true)}${F('seo_desc_ar', 'SEO Description', 'textarea', true)}
        ${F('privacy_ar', t('privacy') + ' (عربي)', 'textarea', true)}${F('privacy_en', t('privacy') + ' (EN)', 'textarea', true)}
        ${F('terms_ar', t('terms') + ' (عربي)', 'textarea', true)}${F('terms_en', t('terms') + ' (EN)', 'textarea', true)}
        ${F('refund_ar', t('refund') + ' (عربي)', 'textarea', true)}${F('refund_en', t('refund') + ' (EN)', 'textarea', true)}
      </div></div>
      <button class="btn">💾 ${ar() ? 'حفظ كل الإعدادات' : 'Save all settings'}</button>
      <span class="small muted">${ar() ? 'التعديلات لا تُحفظ إلا بالضغط على حفظ.' : 'Changes save only when you press save.'}</span>
    </form>
    ${can('backup.manage') ? `<div class="card mt"><h3>🗄️ ${t('backup')}</h3>
      <div class="flex"><a class="btn ghost" href="/api/admin/backup">⬇️ ${state.lang === 'ar' ? 'تنزيل نسخة احتياطية' : 'Download backup'}</a>
      <label class="btn ghost" style="cursor:pointer">⬆️ ${state.lang === 'ar' ? 'استعادة نسخة' : 'Restore backup'}
        <input type="file" id="restore-file" accept=".json" hidden></label></div>
      <p class="small muted">${state.lang === 'ar'
        ? 'النسخة ملف JSON يشمل كل البيانات والصور، والاستعادة تُطبق فورًا. نزّل نسخة حديثة قبل أي استعادة.'
        : 'Backup is a JSON file with all data and images; restore applies immediately. Download a fresh backup first.'}</p></div>` : ''}`;
  const paintPreview = () => {
    const form = $('#settings-form', body); if (!form) return;
    const get = n => form.elements[n]?.value || '';
    $('#sp-name', body).textContent = get(state.lang === 'ar' ? 'restaurant_name_ar' : 'restaurant_name_en') || get('restaurant_name_ar');
    $('#sp-tagline', body).textContent = get(state.lang === 'ar' ? 'tagline_ar' : 'tagline_en') || get('tagline_ar');
    const preview = $('#settings-preview', body);
    preview.style.setProperty('--sp-primary', get('color_primary') || '#e4572e');
    preview.style.setProperty('--sp-accent', get('color_accent') || '#f2a03d');
    preview.style.setProperty('--sp-dark', get('color_dark') || '#171210');
    const logo = get('logo');
    $('#sp-logo', body).innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : '<span>🍽️</span>';
  };
  $('#settings-form', body).addEventListener('input', paintPreview);
  const settingsSearch = $('#settings-search', body);
  if (settingsSearch) settingsSearch.oninput = () => {
    const q = settingsSearch.value.trim().toLowerCase();
    $$('#settings-form .card', body).forEach(card => {
      card.style.display = !q || card.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  };
  paintPreview();
  $$('.set-upload', body).forEach(input => input.onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const data = await fileToDataUrl(file);
      const r = await api('/api/upload', { method: 'POST', body: { data } });
      const target = $(`input[name="${input.dataset.target}"]`, body);
      target.value = r.url; target.dispatchEvent(new Event('input', { bubbles: true })); toast('✓', 'success');
    } catch (err) { toast(friendlyError(err), 'error'); }
  });
  $('#settings-form').onsubmit = async e => {
    e.preventDefault(); const btn = $('button.btn', e.target); busy(btn);
    const settings = {};
    $$('#settings-form [name]').forEach(el => {
      settings[el.name] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value;
    });
    try {
      await api('/api/admin/settings', { method: 'PUT', body: { settings } });
      await boot(); renderShell(); toast(t('saved') + ' ✓', 'success'); busy(btn, false);
    } catch (err) { toast(friendlyError(err), 'error'); busy(btn, false); }
  };
  const restore = $('#restore-file');
  if (restore) restore.onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!await confirmDialog(state.lang === 'ar' ? 'استعادة هذه النسخة ستستبدل البيانات الحالية عند إعادة التشغيل. متابعة؟' : 'Restoring will replace current data on restart. Continue?')) return;
    try {
      const buf = await file.arrayBuffer();
      let binary = ''; const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const r = await api('/api/admin/restore', { method: 'POST', body: { data: btoa(binary) } });
      toast(r.message, 'success');
    } catch (err) { toast(friendlyError(err), 'error'); }
  };
}
