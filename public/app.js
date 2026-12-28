'use strict';
/* وصايه — رئيسية ومنيو وسلة وحساب وطلب واتساب، ولوحة إدارة كبيرة. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('ar-EG') + ' ج.م';
const csrf = () => (document.cookie.match(/(?:^|;\s*)csrf=([^;]+)/) || [])[1] || '';
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حصل خطأ، حاول مرة تانية');
  return data;
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  $('#toast-root').appendChild(t);
  setTimeout(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
}
const waNumber = phone => {
  let n = String(phone || '').replace(/\D/g, '');
  if (n.startsWith('0')) n = '20' + n.slice(1);
  return n;
};
const shopPhones = () => (boot.restaurant.phones && boot.restaurant.phones.length
  ? boot.restaurant.phones : [boot.restaurant.phone]);
const phoneLinks = () => shopPhones().map(n => `<a href="tel:${esc(n)}" dir="ltr">${esc(n)}</a>`).join(' · ');
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { toast('انسخ الرقم يدويًا: ' + text); }
}
function favBtn(p) {
  const on = favorites.has(p.id);
  return `<button type="button" class="fav-btn ${on ? 'on' : ''}" data-fav="${esc(p.id)}"
    aria-label="${on ? 'شيل من المفضلة' : 'ضيف للمفضلة'}" title="المفضلة">${on ? '❤️' : '🤍'}</button>`;
}
async function toggleFavorite(id, btn) {
  if (!boot.customer) { toast('سجّل دخول عشان تحفظ مفضلتك'); location.hash = '#/login'; route(); return; }
  try {
    const out = await api('/api/account/favorites', { method: 'POST', body: { product_id: id } });
    favorites = new Set(out.favorites || []);
    toast(out.favorite ? 'اتضاف للمفضلة ❤️' : 'اتشال من المفضلة');
    $$(`[data-fav="${CSS.escape(id)}"]`).forEach(b => {
      b.classList.toggle('on', out.favorite);
      b.textContent = out.favorite ? '❤️' : '🤍';
    });
    if (menuFlag === 'favorites' && $('#menu-sections')) renderSections();
    if (accountTab === 'favorites' && location.hash === '#/account') renderAccount();
  } catch (ex) { toast(ex.message); }
}
async function shareProduct(p) {
  const text = p.name + ' من ' + boot.restaurant.name + ' — ' + money(p.price);
  const url = location.origin + location.pathname + '#/menu';
  try {
    if (navigator.share) await navigator.share({ title: boot.restaurant.name, text, url });
    else await copyText(text + '\n' + url, 'اتنسخ رابط الصنف، شاركه مع اللي تحب');
  } catch {}
}
function bindFavShare(root = document) {
  $$('[data-fav]', root).forEach(b => b.onclick = e => { e.stopPropagation(); toggleFavorite(b.dataset.fav, b); });
  $$('[data-share]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const p = productById(b.dataset.share);
    if (p) shareProduct(p);
  });
}

/* الوضع النهاري والليلي */
function theme() { return document.documentElement.dataset.theme || 'light'; }
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('wasaya_theme', t); } catch {}
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = t === 'dark' ? '#17110e' : '#e4572e';
  $$('[data-theme-toggle]').forEach(b => {
    b.textContent = t === 'dark' ? '☀️' : '🌙';
    b.setAttribute('aria-label', t === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي');
  });
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-theme-toggle]')) applyTheme(theme() === 'dark' ? 'light' : 'dark');
  if (e.target.closest('[data-action="open-cart"]')) location.hash = '#/cart';
});

let boot = null;
let cart = [];
try { cart = JSON.parse(localStorage.getItem('wasaya_cart') || '[]'); } catch { cart = []; }
let customer = {};
try { customer = JSON.parse(localStorage.getItem('wasaya_customer') || '{}'); } catch { customer = {}; }
let activeCat = 'all';
let searchText = '';
let menuFlag = '';
let menuSort = 'default';
let favorites = new Set();
let accountTab = 'orders';
let adminTab = 'overview';
let adminData = { orders: [], categories: [], products: [], customers: [], overview: null };
let orderFilter = { q: '', status: '', from: '', to: '', payment_method: '', payment_status: '' };
let productFilter = { q: '', category: '', status: '' };
let customerSearch = '';
let knownNewOrders = null;
let pollTimer = null;

const productById = id => boot.products.find(p => p.id === id) ||
  adminData.products.find(p => p.id === id);
function cartKey(it) { return it.product_id + '|' + [...it.option_ids].sort().join(',') + '|' + (it.notes || ''); }
function saveCart() { localStorage.setItem('wasaya_cart', JSON.stringify(cart)); renderCartBar(); updateCartBadges(); }
function flyToCart(fromEl) {
  if (!fromEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = $('[data-cart-link]') || $('#floating-cart');
  if (!target) return;
  const a = fromEl.getBoundingClientRect(), b = target.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'fly-dot';
  dot.style.left = (a.left + a.width / 2) + 'px';
  dot.style.top = (a.top + a.height / 2) + 'px';
  document.body.appendChild(dot);
  requestAnimationFrame(() => {
    dot.style.transform = `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.35)`;
    dot.style.opacity = '0.25';
  });
  setTimeout(() => { dot.remove(); target.classList.remove('pop'); void target.offsetWidth; target.classList.add('pop'); }, 840);
}
function addToCart(product, qty = 1, optionIds = [], notes = '', fromEl = null) {
  const it = { product_id: product.id, qty, option_ids: optionIds, notes };
  const found = cart.find(x => cartKey(x) === cartKey(it));
  if (found) found.qty = Math.min(99, found.qty + qty); else cart.push(it);
  saveCart();
  flyToCart(fromEl);
  toast('اتضاف «' + product.name + '» للسلة');
  renderMenuCounts();
}
function linePrice(it) {
  const p = productById(it.product_id);
  if (!p) return { product: null, unit: 0, total: 0 };
  let unit = p.price;
  for (const oid of it.option_ids) {
    const o = p.options.find(x => x.id === oid);
    if (o) unit += o.price_delta;
  }
  return { product: p, unit, total: unit * it.qty };
}
function cartTotals() {
  const subtotal = cart.reduce((s, it) => s + linePrice(it).total, 0);
  const delivery = cart.length ? boot.restaurant.deliveryFee : 0;
  return { subtotal, delivery, total: subtotal + delivery, count: cart.reduce((s, it) => s + it.qty, 0) };
}
function updateCartBadges() {
  if (!boot) return;
  const t = cartTotals();
  $$('[data-cart-count]').forEach(el => { el.textContent = t.count; el.hidden = !t.count; });
}
function renderCartBar() {
  const bar = $('#floating-cart');
  if (!boot || /^#\/(admin|cart|login|register)/.test(location.hash)) { bar.hidden = true; return; }
  const t = cartTotals();
  bar.hidden = !t.count;
  if (t.count) bar.innerHTML = `<button class="cart-bar" data-action="open-cart">
    <span>🛒 السلة · ${t.count} صنف</span><strong>${money(t.total)}</strong></button>`;
}
const revealObs = ('IntersectionObserver' in window) ? new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); }
}, { threshold: 0.08 }) : null;
function observeReveals(root = document) {
  $$('.reveal:not(.in)', root).forEach(el => {
    if (revealObs) revealObs.observe(el); else el.classList.add('in');
  });
}
/* بطاقات يتبعها ضوء خفيف مع المؤشر */
document.addEventListener('pointermove', e => {
  const card = e.target.closest?.('.spotlight');
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
  card.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
});
/* عدّاد أرقام متحرك للإحصائيات */
function runTickers(root = document) {
  $$('[data-ticker]', root).forEach(el => {
    const target = Number(el.dataset.ticker || 0);
    const suffix = el.dataset.suffix || '';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !target) {
      el.textContent = target.toLocaleString('ar-EG') + suffix; return;
    }
    const start = performance.now(), dur = 1100;
    const step = t => {
      const k = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(target * eased).toLocaleString('ar-EG') + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
function pageIn() {
  const app = $('#app');
  app.classList.remove('page-in'); void app.offsetWidth; app.classList.add('page-in');
  observeReveals(app);
  runTickers(app);
  window.scrollTo({ top: 0 });
}

function hideSplash() {
  const s = $('#boot-splash');
  if (s) { s.classList.add('done'); setTimeout(() => s.remove(), 450); }
}
function splashError(msg) {
  const s = $('#boot-splash');
  if (!s) return;
  $('#splash-text').textContent = msg;
  $('#splash-action').innerHTML = '<button class="btn" onclick="location.reload()">إعادة المحاولة</button>';
}
async function start() {
  applyTheme(theme());
  try {
    boot = await api('/api/bootstrap');
  } catch {
    splashError('مش عارفين نحمّل الموقع، اتأكد من النت وحاول تاني');
    return;
  }
  document.title = boot.restaurant.name + ' — أكل سخن يوصلك لباب البيت';
  const sn = $('#splash-name'); if (sn) sn.textContent = boot.restaurant.name;
  cart = cart.filter(it => productById(it.product_id));
  favorites = new Set(boot.favorites || []);
  route();
  hideSplash();
}
window.addEventListener('hashchange', route);
function route() {
  clearInterval(pollTimer);
  closeModal();
  const hash = location.hash || '#/';
  if (boot.needs_setup) return renderSetup();
  if (hash.startsWith('#/admin')) return renderAdmin();
  if (hash === '#/menu') return renderMenuPage();
  if (hash === '#/cart') return renderCartPage();
  if (hash === '#/account') return renderAccount();
  if (hash === '#/track') return renderTrack();
  if (hash === '#/login') return renderAuth('login');
  if (hash === '#/register') return renderAuth('register');
  renderHome();
}
function headerHtml(active) {
  const r = boot.restaurant;
  const link = (hash, label, key) => `<a class="nav-link ${active === key ? 'on' : ''}" href="${hash}">${label}</a>`;
  return `<div class="wrap head-in">
    <a class="brand" href="#/"><img src="/icon.svg" alt="" width="36" height="36"><span>${esc(r.name)}</span></a>
    <nav class="main-nav">
      ${link('#/', 'الرئيسية', 'home')}
      ${link('#/menu', 'المنيو', 'menu')}
      ${link('#/track', 'تتبع طلبك', 'track')}
      <a class="nav-link ${active === 'cart' ? 'on' : ''}" href="#/cart" data-cart-link>السلة <b class="cart-badge" data-cart-count hidden>0</b></a>
      ${boot.customer
        ? link('#/account', 'حسابي', 'account')
        : link('#/login', 'تسجيل الدخول', 'login')}
    </nav>
    <div class="head-tools">
      <button class="icon-btn" data-theme-toggle aria-label="الوضع الليلي">${theme() === 'dark' ? '☀️' : '🌙'}</button>
      <a class="admin-link" href="#/admin">الإدارة</a>
    </div>
  </div>`;
}
function footerHtml() {
  const r = boot.restaurant;
  return `<div class="wrap foot">
    <div class="foot-brand"><img src="/icon.svg" alt="" width="30" height="30"><b>${esc(r.name)}</b></div>
    <p>${esc(r.hours)}</p>
    <p>📞 ${phoneLinks()} ·
    <a href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب المحل</a></p>
    <p><a href="#/menu">المنيو</a> · <a href="#/track">تتبع طلبك</a> · <a href="#/account">حسابي</a></p>
  </div>`;
}
function dockHtml(active) {
  const item = (hash, icon, label, key, extra = '') =>
    `<a class="dock-item ${active === key ? 'on' : ''}" href="${hash}"><span>${icon}</span><small>${label}</small>${extra}</a>`;
  return `<nav class="dock" aria-label="تنقل سريع">
    ${item('#/', '🏠', 'الرئيسية', 'home')}
    ${item('#/menu', '🍽️', 'المنيو', 'menu')}
    ${item('#/cart', '🛒', 'السلة', 'cart', '<b class="cart-badge dock-badge" data-cart-count hidden>0</b>')}
    ${boot.customer ? item('#/account', '👤', 'حسابي', 'account') : item('#/login', '👋', 'دخول', 'login')}
  </nav>`;
}
function shell(active) {
  $('#header').innerHTML = headerHtml(active);
  $('#footer').innerHTML = footerHtml() + dockHtml(active);
  updateCartBadges();
  renderCartBar();
}
function badgeHtml(p) {
  if (p.is_bestseller) return '<span class="tag">الأكثر طلبًا</span>';
  if (p.is_featured) return '<span class="tag">مميز</span>';
  if (p.is_new) return '<span class="tag tag-new">جديد</span>';
  return '';
}
function featuredProducts() {
  const flagged = boot.products.filter(p => p.is_bestseller || p.is_featured || p.is_new);
  return (flagged.length ? flagged : boot.products).slice(0, 8);
}
function heroProduct() {
  const list = featuredProducts();
  return list.find(p => p.image) || boot.products.find(p => p.image) || list[0];
}
const words = t => t.split(' ').map((w, i) => `<span class="w" style="--d:${i * 0.09}s">${esc(w)}</span>`).join(' ');

/* هيرو بخلفية كاملة: الصورة خلفية والكلام كبير فوقها، وطلب عادي من بطاقات الأصناف */
function heroQuickHtml(items) {
  if (!items.length) return '';
  return `<div class="hero-order reveal" id="hero-order" style="--d:.3s">
    <div class="hero-order-head">
      <div><span class="hero-kicker">طلب سريع</span>
      <h2>اطلب على طول</h2>
      <p>اختار الصنف، وحدّد الحجم والإضافات والكمية من تفاصيله زي أي طلب عادي.</p></div>
      <a href="#/menu">المنيو كله ←</a>
    </div>
    <div class="hero-order-grid">${items.map(p => `<article class="quick-card spotlight">
      <div class="quick-media" data-open-product="${esc(p.id)}">
        ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : ''}
        ${badgeHtml(p)}${favBtn(p)}
      </div>
      <div class="quick-body"><h3>${esc(p.name)}</h3>
        ${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
        <div class="quick-foot"><strong>${money(p.price)}</strong>
        <button type="button" class="btn small" data-add="${esc(p.id)}">اطلب</button></div>
      </div>
    </article>`).join('')}</div>
  </div>`;
}
/* حركة الهيرو: عمق خفيف مع المؤشر واللمس، وانتقال هادي مع التمرير، وأزرار مغناطيسية */
function bindHeroMotion() {
  const hero = $('#hero-home');
  if (!hero) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;
  hero.addEventListener('pointermove', e => {
    const r = hero.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    hero.style.setProperty('--px', x.toFixed(3));
    hero.style.setProperty('--py', y.toFixed(3));
  });
  hero.addEventListener('pointerleave', () => {
    hero.style.setProperty('--px', 0); hero.style.setProperty('--py', 0);
  });
  const onScroll = () => {
    if (!hero.isConnected) { removeEventListener('scroll', onScroll); return; }
    const r = hero.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, -r.top / Math.max(r.height, 1)));
    hero.style.setProperty('--hero-scroll', k.toFixed(3));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (matchMedia('(pointer: fine)').matches) {
    $$('.magnetic', hero).forEach(btn => {
      btn.addEventListener('pointermove', e => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.12;
        const y = (e.clientY - r.top - r.height / 2) * 0.2;
        btn.style.transform = `translate(${x}px, ${y}px)`;
      });
      btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
    });
  }
}

function renderHome() {
  shell('home');
  const r = boot.restaurant;
  const hero = heroProduct();
  const featured = featuredProducts();
  const marqueeItems = ['موتزاريلا بتتمطط', 'عجينة طازة', 'صوص بيتزا', 'بيبروني', 'ريحان',
    ...boot.categories.map(c => c.name), 'سلايس 50 سم', 'كالزوني سخن'];
  $('#app').innerHTML = `
  <section class="hero-home" id="hero-home">
    <div class="hero-bg" aria-hidden="true">
      ${hero && hero.image ? `<img class="hero-bg-img" src="${esc(hero.image)}" alt="" onerror="this.remove()">` : ''}
      <div class="hero-bg-shade"></div>
      <svg class="steam" viewBox="0 0 200 90" aria-hidden="true">
        <path class="steam-path" d="M55 88 C40 62, 70 48, 55 22 C46 7, 58 2, 55 -8"/>
        <path class="steam-path sp2" d="M100 88 C85 60, 115 46, 100 20 C91 5, 103 0, 100 -10"/>
        <path class="steam-path sp3" d="M145 88 C130 62, 160 48, 145 22 C136 7, 148 2, 145 -8"/>
      </svg>
    </div>
    <div class="wrap hero-inner">
      <div class="hero-copy">
        <span class="open-badge glass-badge ${r.open_now ? 'open' : 'closed'} reveal">${r.open_now ? '● مفتوح دلوقتي' : '● مقفول دلوقتي'} · ${esc(r.hours)}</span>
        <h1 class="hero-title">${words('بيتزا سخنة وطعم يجنن')}</h1>
        <p class="hero-sub reveal" style="--d:.35s">اختار أكلك من المنيو على مهلك، وحدّد الحجم والإضافات من تفاصيل الصنف، وطلبك هيتسجل ويوصل للمحل على واتساب.</p>
        <div class="hero-cta reveal" style="--d:.5s">
          <a class="btn big magnetic shine-btn" href="#/menu">اطلب دلوقتي</a>
          <a class="btn big hero-ghost magnetic" href="#hero-order" data-scroll-order>أصناف مميزة</a>
          <a class="btn big wa magnetic" href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب المحل</a>
        </div>
        <div class="hero-stats reveal" style="--d:.65s">
          <span><b data-ticker="${boot.products.length}">0</b> صنف</span>
          <span><b data-ticker="${boot.categories.length}">0</b> قسم</span>
          <span>توصيل <b>${money(r.deliveryFee)}</b></span>
          <span>بيوصل في <b>${esc(r.etaMinutes || '30–45 دقيقة')}</b></span>
        </div>
        ${hero ? `<button type="button" class="hero-card glass-chip reveal" style="--d:.8s" data-open-product="${esc(hero.id)}"><span><b>${esc(hero.name)}</b><small>تبدأ من ${money(hero.price)}</small></span><strong>اطلبها</strong></button>` : ''}
      </div>
      ${heroQuickHtml(featured.slice(0, 3))}
    </div>
    <span class="scroll-cue" aria-hidden="true"></span>
  </section>
  <div class="marquee" aria-hidden="true"><div class="marquee-track">
    ${[...marqueeItems, ...marqueeItems].map(t => `<span>${esc(t)}</span><span class="mq-dot"></span>`).join('')}
  </div></div>
  <section class="wrap section">
    <div class="bento">
      <a class="bento-card spotlight reveal bento-wide" href="#/menu">
        <span class="bento-icon">🔥</span><b>منيو كامل بصور وأسعار واضحة</b>
        <p>${boot.products.length} صنف في ${boot.categories.length} قسم، اختار على مهلك.</p></a>
      <div class="bento-card spotlight reveal" style="--d:.08s">
        <span class="bento-icon">${r.open_now ? '🟢' : '🔴'}</span><b>${r.open_now ? 'مفتوح دلوقتي' : 'مقفول دلوقتي'}</b>
        <p>${esc(r.hours)}</p></div>
      <div class="bento-card spotlight reveal" style="--d:.16s">
        <span class="bento-icon">🛵</span><b>توصيل ${money(r.deliveryFee)} في ${esc(r.etaMinutes || '30–45 دقيقة')}</b>
        <p>رسوم ثابتة ووقت توصيل واضح قبل ما تطلب.</p></div>
      <div class="bento-card spotlight reveal" style="--d:.2s">
        <span class="bento-icon">💳</span><b>ادفع بالطريقة اللي تريحك</b>
        <p>كاش عند الاستلام، فودافون كاش، إنستاباي، أو محفظة إلكترونية.</p></div>
      <a class="bento-card spotlight reveal" style="--d:.24s" href="${boot.customer ? '#/account' : '#/register'}">
        <span class="bento-icon">👤</span><b>${boot.customer ? 'حسابك وطلباتك' : 'اعمل حسابك'}</b>
        <p>بياناتك جاهزة وطلباتك محفوظة وإعادة الطلب بضغطة.</p></a>
      <a class="bento-card spotlight reveal glow-border" style="--d:.32s" href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">
        <span class="bento-icon">💬</span><b>طلبك يوصل واتساب</b>
        <p>بيتسجل عند المحل وبيوصله برسالة جاهزة برقم الطلب.</p></a>
    </div>
  </section>
  <section class="wrap section">
    <div class="sec-head reveal"><h2>أقسام المنيو</h2><a href="#/menu">المنيو كله ←</a></div>
    <div class="cat-grid">${boot.categories.map((c, i) => {
      const img = boot.products.find(p => p.category_id === c.id && p.image)?.image;
      const count = boot.products.filter(p => p.category_id === c.id).length;
      return `<button class="cat-card spotlight reveal" style="--d:${(i % 6) * 0.07}s" data-home-cat="${esc(c.id)}">
        ${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : `<span class="cat-emoji">${esc(c.icon || '🍽️')}</span>`}
        <b>${esc(c.name)}</b><small>${count} صنف</small></button>`;
    }).join('')}</div>
  </section>
  <section class="wrap section">
    <div class="sec-head reveal"><h2>أصناف مميزة</h2><a href="#/menu">شوف الكل ←</a></div>
    <div class="grid">${featured.map((p, i) => cardHtml(p, i)).join('')}</div>
  </section>
  <section class="wrap section">
    <div class="sec-head reveal"><h2>إزاي تطلب؟</h2></div>
    <div class="steps">
      <div class="step spotlight reveal"><span>1</span><b>اختار أكلك</b><p>تصفح المنيو أو الأصناف المميزة، وحدّد الحجم والإضافات من تفاصيل الصنف.</p></div>
      <div class="step spotlight reveal" style="--d:.12s"><span>2</span><b>أكّد بياناتك وادفع</b><p>اختار من عناوينك المحفوظة وطريقة الدفع: كاش أو فودافون كاش أو إنستاباي.</p></div>
      <div class="step spotlight reveal" style="--d:.24s"><span>3</span><b>ابعت وتتبّع طلبك</b><p>طلبك بيتسجل عند المحل وبيوصله على واتساب، وتقدر تتبع حالته برقم الطلب.</p></div>
    </div>
  </section>
  <section class="wrap section">
    <div class="contact-card spotlight reveal">
      <div><h2>كلمنا في أي وقت</h2><p>${esc(r.hours)}</p></div>
      <div class="hero-cta">
        ${shopPhones().map(n => `<a class="btn" href="tel:${esc(n)}">اتصال <span dir="ltr">${esc(n)}</span></a>`).join('')}
        <a class="btn wa" href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب</a>
      </div>
    </div>
  </section>`;
  $$('[data-home-cat]').forEach(b => b.onclick = () => {
    activeCat = b.dataset.homeCat;
    location.hash = '#/menu';
    if (location.hash === '#/menu') route();
  });
  const scrollBtn = $('[data-scroll-order]');
  if (scrollBtn) scrollBtn.onclick = e => {
    e.preventDefault();
    $('#hero-order')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  bindCards();
  bindHeroMotion();
  pageIn();
}

function renderMenuPage() {
  shell('menu');
  $('#app').innerHTML = `<div class="wrap">
    <div class="menu-hero">
      <h1 class="reveal">منيو ${esc(boot.restaurant.name)}</h1>
      <p class="reveal" style="--d:.1s">اختار أكلك واطلب، والطلب هيوصلك للمحل على واتساب.</p>
      <div class="search-wrap reveal" style="--d:.18s">
        <input id="search" class="search" type="search" placeholder="دوّر على صنف…" value="${esc(searchText)}" aria-label="بحث في المنيو" autocomplete="off">
        <div id="search-suggest" class="search-results suggest-box" hidden></div>
      </div>
      <div class="menu-tools reveal" style="--d:.24s">
        <div class="filter-chips" id="flag-chips"></div>
        <label class="sort-field">الترتيب
          <select id="menu-sort" class="select">
            <option value="default">الافتراضي</option>
            <option value="popular">الأكثر طلبًا</option>
            <option value="price_asc">السعر: من الأقل</option>
            <option value="price_desc">السعر: من الأعلى</option>
            <option value="new">الجديد أولًا</option>
          </select></label>
      </div>
    </div>
    <nav class="chips" id="chips"></nav>
    <div id="menu-sections"></div>
  </div>`;
  $('#menu-sort').value = menuSort;
  $('#menu-sort').onchange = e => { menuSort = e.target.value; renderSections(); };
  renderFlagChips();
  const suggestBox = $('#search-suggest');
  let suggestTimer;
  $('#search').addEventListener('input', e => {
    searchText = e.target.value.trim();
    renderSections();
    clearTimeout(suggestTimer);
    if (!searchText) { suggestBox.hidden = true; return; }
    suggestTimer = setTimeout(async () => {
      try {
        const out = await api('/api/search/suggest?q=' + encodeURIComponent(searchText));
        if (!out.products.length) { suggestBox.hidden = true; return; }
        suggestBox.innerHTML = out.products.map(x => `
          <button type="button" class="suggest-row" data-suggest="${esc(x.id)}">
            ${x.image ? `<img src="${esc(x.image)}" alt="" onerror="this.remove()">` : ''}
            <span><b>${esc(x.name)}</b><small>${esc(x.category)}</small></span>
            <strong>${money(x.price)}</strong></button>`).join('');
        suggestBox.hidden = false;
        $$('[data-suggest]', suggestBox).forEach(b => b.onclick = () => {
          suggestBox.hidden = true;
          const prod = productById(b.dataset.suggest);
          if (prod) openProduct(prod);
        });
      } catch { suggestBox.hidden = true; }
    }, 220);
  });
  $('#search').addEventListener('blur', () => setTimeout(() => { suggestBox.hidden = true; }, 250));
  renderChips();
  renderSections();
  pageIn();
}
function renderChips() {
  const cats = [{ id: 'all', name: 'الكل', icon: '🍽️' }, ...boot.categories];
  $('#chips').innerHTML = cats.map(c =>
    `<button class="chip ${activeCat === c.id ? 'on' : ''}" data-cat="${esc(c.id)}">${esc(c.icon || '')} ${esc(c.name)}</button>`).join('');
  $$('#chips .chip').forEach(b => b.onclick = () => {
    activeCat = b.dataset.cat; renderChips(); renderSections();
    if (activeCat !== 'all') document.getElementById('cat-' + activeCat)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
function renderFlagChips() {
  const box = $('#flag-chips'); if (!box) return;
  const flags = [['', 'الكل'], ['bestseller', '🔥 الأكثر طلبًا'], ['new', '✨ جديد'],
    ['featured', '⭐ مميز'], ['favorites', '❤️ مفضلتي']];
  box.innerHTML = flags.map(([k, label]) =>
    `<button type="button" class="chip ${menuFlag === k ? 'on' : ''}" data-flag="${k}">${label}</button>`).join('');
  $$('[data-flag]', box).forEach(b => b.onclick = () => {
    if (b.dataset.flag === 'favorites' && !boot.customer) {
      toast('سجّل دخول عشان تشوف مفضلتك'); location.hash = '#/login'; route(); return;
    }
    menuFlag = b.dataset.flag; renderFlagChips(); renderSections();
  });
}
function visibleProducts() {
  let list = [...boot.products];
  if (searchText) {
    const t = searchText.toLowerCase();
    list = list.filter(p => (p.name + ' ' + (p.name_en || '') + ' ' + p.desc).toLowerCase().includes(t));
  }
  if (menuFlag === 'bestseller') list = list.filter(p => p.is_bestseller || p.orders_count > 0);
  if (menuFlag === 'new') list = list.filter(p => p.is_new);
  if (menuFlag === 'featured') list = list.filter(p => p.is_featured);
  if (menuFlag === 'favorites') list = list.filter(p => favorites.has(p.id));
  if (menuSort === 'price_asc') list.sort((a, b) => a.price - b.price);
  else if (menuSort === 'price_desc') list.sort((a, b) => b.price - a.price);
  else if (menuSort === 'popular') list.sort((a, b) => b.orders_count - a.orders_count || a.sort - b.sort);
  else if (menuSort === 'new') list.sort((a, b) => (b.is_new - a.is_new) || a.sort - b.sort);
  return list;
}
function renderSections() {
  const list = visibleProducts();
  const cats = boot.categories.filter(c => activeCat === 'all' || c.id === activeCat);
  const html = cats.map(c => {
    const items = list.filter(p => p.category_id === c.id);
    if (!items.length) return '';
    return `<section class="cat-sec" id="cat-${esc(c.id)}"><h2 class="reveal">${esc(c.icon || '')} ${esc(c.name)}</h2>
      <div class="grid">${items.map((p, i) => cardHtml(p, i)).join('')}</div></section>`;
  }).join('');
  $('#menu-sections').innerHTML = html ||
    `<p class="empty">${menuFlag === 'favorites'
      ? 'لسه ما ضفتش حاجة لمفضلتك، دوس القلب على أي صنف يعجبك.'
      : 'مفيش أصناف مطابقة لبحثك.'}</p>`;
  bindCards();
  observeReveals($('#menu-sections'));
}
function qtyInCart(productId) { return cart.filter(i => i.product_id === productId).reduce((s, i) => s + i.qty, 0); }
function cardHtml(p, i = 0) {
  const q = qtyInCart(p.id);
  return `<article class="card spotlight reveal" style="--d:${(i % 8) * 0.06}s">
    <div class="card-media" data-open-product="${esc(p.id)}">
      ${p.image ? `<img class="card-img" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : '<div class="card-noimg">🍽️</div>'}
      ${badgeHtml(p)}${favBtn(p)}
      <button type="button" class="share-btn" data-share="${esc(p.id)}" aria-label="شارك الصنف" title="مشاركة">↗</button>
    </div>
    <div class="card-body">
      <h3>${esc(p.name)}</h3>
      ${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
      <div class="card-foot"><strong>${money(p.price)}</strong>
        ${q ? `<span class="counter"><button data-dec="${esc(p.id)}" aria-label="تقليل">−</button><b>${q}</b><button data-add="${esc(p.id)}" aria-label="زيادة">+</button></span>`
            : `<button class="btn small" data-add="${esc(p.id)}">أضف</button>`}
      </div>
    </div></article>`;
}
function renderMenuCounts() {
  if ($('#menu-sections')) renderSections();
  else { updateCartBadges(); renderCartBar(); }
}
function bindCards() {
  $$('[data-add]').forEach(b => b.onclick = () => {
    const p = productById(b.dataset.add);
    if (p.options.length) openProduct(p); else addToCart(p, 1, [], '', b);
  });
  $$('[data-dec]').forEach(b => b.onclick = () => {
    const idx = [...cart].reverse().findIndex(i => i.product_id === b.dataset.dec);
    if (idx < 0) return;
    const real = cart.length - 1 - idx;
    cart[real].qty--;
    if (cart[real].qty < 1) cart.splice(real, 1);
    saveCart(); renderMenuCounts();
  });
  $$('[data-open-product]').forEach(el => el.onclick = e => {
    if (e.target.closest('[data-fav],[data-share]')) return;
    const p = productById(el.dataset.openProduct);
    if (p) openProduct(p);
  });
  bindFavShare();
}
function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
  document.body.classList.remove('locked');
}
function openModal(html) {
  $('#modal-root').innerHTML = `<div class="overlay" data-close><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('locked');
  $('.overlay').addEventListener('click', e => { if (e.target.classList.contains('overlay')) closeModal(); });
  $$('[data-close-btn]').forEach(b => b.onclick = closeModal);
}
function openProduct(p) {
  const sizes = p.options.filter(o => o.kind === 'size');
  const extras = p.options.filter(o => o.kind !== 'size');
  let qty = 1;
  openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button>
    ${p.image ? `<img class="sheet-img" src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.remove()">` : ''}
    <div class="sheet-title"><h3>${esc(p.name)}</h3>
      <span class="sheet-tools">${favBtn(p)}
      <button type="button" class="share-btn static" data-share="${esc(p.id)}" aria-label="شارك الصنف">↗ مشاركة</button></span></div>
    ${p.desc ? `<p class="muted">${esc(p.desc)}</p>` : ''}
    <strong class="sheet-price" id="p-price">${money(p.price)}</strong>
    ${sizes.length ? `<div class="opt-group"><b>الحجم</b>${sizes.map((o, i) =>
      `<label class="opt"><input type="radio" name="size" value="${esc(o.id)}" ${i === 0 ? 'checked' : ''}>
       <span>${esc(o.name_ar)}</span><span>${o.price_delta ? '+' + money(o.price_delta) : ''}</span></label>`).join('')}</div>` : ''}
    ${extras.length ? `<div class="opt-group"><b>إضافات</b>${extras.map(o =>
      `<label class="opt"><input type="checkbox" name="extra" value="${esc(o.id)}">
       <span>${esc(o.name_ar)}</span><span>${o.price_delta ? '+' + money(o.price_delta) : ''}</span></label>`).join('')}</div>` : ''}
    <label class="field">ملاحظة<textarea id="p-note" rows="2" placeholder="من غير بصل مثلًا"></textarea></label>
    <div class="sheet-foot">
      <span class="counter"><button id="p-dec">−</button><b id="p-qty">1</b><button id="p-inc">+</button></span>
      <button class="btn grow" id="p-add">أضف للسلة</button>
    </div>`);
  bindFavShare($('#modal-root'));
  const refreshPrice = () => {
    let unit = p.price;
    $$('input[name=size]:checked, input[name=extra]:checked').forEach(x => {
      const o = p.options.find(y => y.id === x.value);
      if (o) unit += o.price_delta;
    });
    $('#p-price').textContent = money(unit * qty);
    $('#p-add').textContent = 'أضف للسلة · ' + money(unit * qty);
  };
  $$('input[name=size], input[name=extra]').forEach(x => x.onchange = refreshPrice);
  $('#p-dec').onclick = () => { qty = Math.max(1, qty - 1); $('#p-qty').textContent = qty; refreshPrice(); };
  $('#p-inc').onclick = () => { qty = Math.min(99, qty + 1); $('#p-qty').textContent = qty; refreshPrice(); };
  refreshPrice();
  $('#p-add').onclick = e => {
    const ids = [];
    const size = $('input[name=size]:checked'); if (size) ids.push(size.value);
    $$('input[name=extra]:checked').forEach(x => ids.push(x.value));
    addToCart(p, qty, ids, $('#p-note').value.trim(), e.currentTarget);
    closeModal();
  };
}

/* السلة وطلب واتساب */
const PAYMENT_UI = [
  ['cash', '💵', 'كاش عند الاستلام', 'ادفع لما الطلب يوصلك'],
  ['vodafone_cash', '📱', 'فودافون كاش', 'حوّل على رقم المحل'],
  ['instapay', '⚡', 'إنستاباي', 'حوّل على رقم المحل'],
  ['wallet', '👛', 'محفظة إلكترونية', 'تحويل على الرقم'],
];
async function renderCartPage() {
  shell('cart');
  const me = boot.customer;
  const saved = me || customer;
  if (!cart.length) {
    $('#app').innerHTML = `<div class="wrap narrow"><div class="panel center reveal in">
      <div class="big-emoji">🛒</div><h1>سلتك فاضية</h1>
      <p class="muted">لسه ما اخترتش حاجة، شوف المنيو واختار أكلك.</p>
      <a class="btn" href="#/menu">روح للمنيو</a></div></div>`;
    return pageIn();
  }
  let addresses = [];
  if (me) {
    try { addresses = (await api('/api/account/addresses')).addresses || []; } catch {}
  }
  const defaultAddress = addresses.find(a => a.is_default) || addresses[0];
  const t = cartTotals();
  const payNumber = boot.restaurant.paymentNumber || boot.restaurant.whatsapp;
  $('#app').innerHTML = `<div class="wrap cart-layout">
    <section class="cart-main reveal in">
      <h1>سلة الطلب</h1>
      <div class="cart-lines">${cart.map((it, i) => {
        const { product: p, unit, total } = linePrice(it);
        const opts = it.option_ids.map(id => p.options.find(o => o.id === id)?.name_ar).filter(Boolean).join('، ');
        return `<div class="cart-line reveal in" style="--d:${i * 0.06}s">
          ${p.image ? `<img class="cart-thumb" src="${esc(p.image)}" alt="" onerror="this.remove()">` : '<div class="cart-thumb noimg">🍽️</div>'}
          <div class="grow"><b>${esc(p.name)}</b>${opts ? `<small>${esc(opts)}</small>` : ''}
          ${it.notes ? `<small>${esc(it.notes)}</small>` : ''}<small>${money(unit)}</small></div>
          <span class="counter"><button data-cart-dec="${i}">−</button><b>${it.qty}</b><button data-cart-inc="${i}">+</button></span>
          <strong>${money(total)}</strong>
          <button class="del-btn" data-cart-del="${i}" aria-label="حذف">🗑</button></div>`;
      }).join('')}</div>
      <a class="muted" href="#/menu">← كمّل اختيار من المنيو</a>
      <div id="cart-suggestions" class="suggestions"></div>
    </section>
    <aside class="cart-side reveal in" style="--d:.12s">
      <h2>إتمام الطلب</h2>
      ${me ? `<p class="muted">أهلًا ${esc(me.name)}، بياناتك جاهزة من حسابك.</p>`
           : `<p class="muted">عندك حساب؟ <a href="#/login">سجّل دخول</a> وبياناتك وعناوينك هتبقى جاهزة، أو اطلب كزائر عادي.</p>`}
      <p class="eta-line">🛵 التوصيل المتوقع: <b>${esc(boot.restaurant.etaMinutes || '30–45 دقيقة')}</b></p>
      <div class="totals">
        <div><span>إجمالي الأصناف</span><b>${money(t.subtotal)}</b></div>
        <div><span>التوصيل</span><b>${money(t.delivery)}</b></div>
        <div class="grand"><span>الإجمالي</span><b>${money(t.total)}</b></div>
      </div>
      <form id="order-form">
        <label class="field">الاسم<input name="customer_name" required value="${esc(saved.name || '')}" autocomplete="name"></label>
        <label class="field">رقم الهاتف<input name="phone" required inputmode="tel" value="${esc(saved.phone || '')}" autocomplete="tel" placeholder="01xxxxxxxxx"></label>
        ${addresses.length ? `<div class="opt-group"><b>عنوان التوصيل</b>
          ${addresses.map(a => `<label class="opt address-opt">
            <input type="radio" name="address_choice" value="${esc(a.id)}" ${defaultAddress && a.id === defaultAddress.id ? 'checked' : ''}>
            <span><b>${esc(a.label)}</b>${a.is_default ? ' · الافتراضي' : ''}<small>${esc(a.text)}${a.alt_phone ? ' · ' + esc(a.alt_phone) : ''}</small></span>
          </label>`).join('')}
          <label class="opt address-opt"><input type="radio" name="address_choice" value="new">
            <span><b>عنوان جديد</b><small>اكتبه واحفظه في حسابك لو حبيت</small></span></label>
        </div>` : ''}
        <div id="new-address-box" ${addresses.length ? 'hidden' : ''}>
          ${me ? `<div class="form-grid">
            <label class="field">اسم العنوان<input name="addr_label" placeholder="البيت / الشغل" value="البيت"></label>
            <label class="field">المحافظة / المدينة<input name="addr_city" placeholder="المنصورة"></label>
            <label class="field">المنطقة<input name="addr_area" placeholder="حي الجامعة"></label>
            <label class="field">هاتف بديل<input name="addr_alt_phone" inputmode="tel" placeholder="اختياري"></label>
          </div>` : ''}
          <label class="field">العنوان بالتفصيل<textarea name="address" rows="2" placeholder="الشارع والمبنى والدور والشقة">${esc(addresses.length ? '' : (saved.address || ''))}</textarea></label>
          ${me ? `<label class="field">علامة مميزة<input name="addr_landmark" placeholder="جنب صيدلية كذا مثلًا"></label>
          <label class="check"><input type="checkbox" name="save_address" checked> احفظ العنوان ده في حسابي</label>` : ''}
        </div>
        <div class="opt-group"><b>طريقة الدفع</b>
          ${PAYMENT_UI.map(([id, icon, label, hint], i) => `<label class="opt pay-opt">
            <input type="radio" name="payment_method" value="${id}" ${i === 0 ? 'checked' : ''}>
            <span>${icon} <b>${label}</b><small>${hint}</small></span>
            ${id === 'cash' ? `<strong>${money(t.total)}</strong>` : ''}
          </label>`).join('')}
        </div>
        <div class="pay-transfer" id="pay-transfer" hidden>
          <p>حوّل الإجمالي <b>${money(t.total)}</b> على الرقم ده:</p>
          <div class="pay-number"><strong dir="ltr">${esc(payNumber)}</strong>
            <button type="button" class="btn ghost small" id="copy-pay-number">نسخ الرقم</button></div>
          <p class="muted">بعد التحويل ابعت صورة التحويل على واتساب مع رسالة الطلب عشان المحل يؤكد الدفع.</p>
          <label class="field">رقم المحفظة / مرجع التحويل (اختياري)
            <input name="payment_reference" placeholder="آخر 4 أرقام أو رقم العملية"></label>
        </div>
        <label class="field">ملاحظات<textarea name="notes" rows="2" placeholder="أي حاجة تحب تقولها للمحل"></textarea></label>
        <p class="form-error" id="order-error" hidden></p>
        <button class="btn wa grow big" id="order-submit" type="submit">اطلب على واتساب</button>
        <p class="muted center">الطلب هيتسجل عند المحل، وواتساب هيفتح برسالة جاهزة تبعتها.</p>
      </form>
    </aside>
  </div>`;
  $$('[data-cart-inc]').forEach(b => b.onclick = () => { cart[+b.dataset.cartInc].qty++; saveCart(); renderCartPage(); });
  $$('[data-cart-dec]').forEach(b => b.onclick = () => {
    const i = +b.dataset.cartDec; cart[i].qty--;
    if (cart[i].qty < 1) cart.splice(i, 1);
    saveCart(); renderCartPage();
  });
  $$('[data-cart-del]').forEach(b => b.onclick = () => { cart.splice(+b.dataset.cartDel, 1); saveCart(); renderCartPage(); });
  const syncAddressBox = () => {
    const choice = $('input[name=address_choice]:checked');
    const box = $('#new-address-box');
    if (box) box.hidden = !!(choice && choice.value !== 'new');
  };
  $$('input[name=address_choice]').forEach(r => r.onchange = syncAddressBox);
  syncAddressBox();
  const syncPayment = () => {
    const method = $('input[name=payment_method]:checked')?.value || 'cash';
    $('#pay-transfer').hidden = method === 'cash';
  };
  $$('input[name=payment_method]').forEach(r => r.onchange = syncPayment);
  syncPayment();
  const copyBtn = $('#copy-pay-number');
  if (copyBtn) copyBtn.onclick = () => copyText(payNumber, 'اتنسخ رقم التحويل');
  loadCartSuggestions();
  $('#order-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const choice = fd.get('address_choice');
    const payload = {
      customer_name: fd.get('customer_name'), phone: fd.get('phone'),
      notes: fd.get('notes'),
      payment_method: fd.get('payment_method') || 'cash',
      payment_reference: fd.get('payment_reference') || '',
      items: cart.map(it => ({ product_id: it.product_id, qty: it.qty, option_ids: it.option_ids, notes: it.notes })),
    };
    if (choice && choice !== 'new') payload.address_id = choice;
    else {
      payload.address = fd.get('address');
      if (me && fd.get('save_address')) {
        payload.save_address = true;
        payload.new_address = {
          label: fd.get('addr_label') || 'البيت', city: fd.get('addr_city') || '',
          area: fd.get('addr_area') || '', street: fd.get('address') || '',
          landmark: fd.get('addr_landmark') || '', alt_phone: fd.get('addr_alt_phone') || '',
        };
      }
    }
    const btn = $('#order-submit'), err = $('#order-error');
    btn.disabled = true; btn.textContent = 'جارٍ تسجيل الطلب…'; err.hidden = true;
    try {
      const out = await api('/api/orders', { method: 'POST', body: payload });
      customer = { name: payload.customer_name, phone: payload.phone, address: payload.address || customer.address || '' };
      localStorage.setItem('wasaya_customer', JSON.stringify(customer));
      if (boot.customer) boot.customer = { ...boot.customer, name: customer.name, phone: customer.phone };
      cart = []; saveCart();
      const electronic = out.order.payment_method !== 'cash';
      $('#app').innerHTML = `<div class="wrap narrow"><div class="panel center reveal in">
        <div class="big-emoji">✅</div><h1>تم تسجيل طلبك</h1>
        <p>رقم الطلب: <b>${esc(out.order.code)}</b></p>
        <p class="muted">الدفع: ${esc(out.order.payment_method_ar)} · ${esc(out.order.payment_status_ar)}</p>
        <p class="muted">التوصيل المتوقع: ${esc(out.order.eta || boot.restaurant.etaMinutes || '')}</p>
        ${electronic ? `<p class="muted">حوّل <b>${money(out.order.total)}</b> على <b dir="ltr">${esc(payNumber)}</b> وابعت صورة التحويل على واتساب.</p>` : ''}
        <p class="muted">كمّل إرسال الرسالة على واتساب عشان المحل يؤكد الطلب.</p>
        <a class="btn wa grow" href="${esc(out.whatsapp_url)}" target="_blank" rel="noopener">افتح واتساب وابعت الطلب</a>
        <a class="btn ghost grow" href="#/track">تتبع طلبك</a>
        <a class="btn ghost grow" href="#/menu">ارجع للمنيو</a></div></div>`;
      shell('cart');
      window.open(out.whatsapp_url, '_blank');
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
      btn.disabled = false; btn.textContent = 'اطلب على واتساب';
    }
  };
  pageIn();
}
async function loadCartSuggestions() {
  const box = $('#cart-suggestions');
  if (!box) return;
  try {
    const out = await api('/api/cart/suggestions', {
      method: 'POST', body: { product_ids: [...new Set(cart.map(i => i.product_id))] },
    });
    if (!box.isConnected || !out.products.length) return;
    box.innerHTML = `<h2>كمّل طلبك</h2><div class="suggest-grid">${out.products.map(p => `
      <article class="suggest-card spotlight">
        ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <div class="grow"><b>${esc(p.name)}</b><small>${money(p.price)}</small></div>
        ${favBtn(p)}
        <button type="button" class="btn small" data-suggest-add="${esc(p.id)}">أضف</button>
      </article>`).join('')}</div>`;
    bindFavShare(box);
    $$('[data-suggest-add]', box).forEach(b => b.onclick = () => {
      const p = productById(b.dataset.suggestAdd);
      if (!p) return;
      if (p.options.length) openProduct(p);
      else { addToCart(p, 1, [], '', b); renderCartPage(); }
    });
  } catch {}
}


/* الحساب */
function renderAuth(mode) {
  shell(mode === 'login' ? 'login' : 'account');
  const isLogin = mode === 'login';
  $('#app').innerHTML = `<div class="wrap narrow"><div class="panel reveal in">
    <div class="big-emoji center">${isLogin ? '👋' : '🍽️'}</div>
    <h1 class="center">${isLogin ? 'أهلًا بيك تاني' : 'اعمل حسابك'}</h1>
    <p class="muted center">${isLogin ? 'سجّل دخولك عشان طلبك يبقى أسرع وبياناتك جاهزة.' : 'حسابك هيخلي طلبك أسرع وطلباتك محفوظة عندك.'}</p>
    <form id="auth-form">
      ${isLogin ? '' : '<label class="field">الاسم<input name="name" required autocomplete="name"></label>'}
      <label class="field">رقم الهاتف أو البريد<input name="identifier" required autocomplete="username" placeholder="01xxxxxxxxx"></label>
      <label class="field">كلمة المرور<input name="password" type="password" required minlength="6" autocomplete="${isLogin ? 'current-password' : 'new-password'}"></label>
      ${isLogin ? '' : '<label class="field">العنوان (اختياري)<textarea name="address" rows="2"></textarea></label>'}
      <p class="form-error" id="auth-error" hidden></p>
      <button class="btn grow big">${isLogin ? 'تسجيل الدخول' : 'إنشاء الحساب'}</button>
    </form>
    <p class="muted center">${isLogin
      ? 'لسه معندكش حساب؟ <a href="#/register">اعمل حساب</a>'
      : 'عندك حساب؟ <a href="#/login">سجّل دخول</a>'}</p>
    <p class="muted center"><a href="#/menu">كمّل كزائر من غير حساب</a></p>
  </div></div>`;
  $('#auth-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const out = await api(isLogin ? '/api/account/login' : '/api/account/register',
        { method: 'POST', body: Object.fromEntries(fd) });
      boot.customer = out.customer;
      if (out.admin) boot.admin = out.admin;
      try { favorites = new Set((await api('/api/account/favorites')).favorites || []); } catch {}
      toast(isLogin ? 'أهلًا بيك يا ' + out.customer.name : 'حسابك اتعمل، أهلًا بيك');
      location.hash = cart.length ? '#/cart' : '#/account';
      route();
    } catch (ex) {
      const err = $('#auth-error'); err.textContent = ex.message; err.hidden = false;
    }
  };
  pageIn();
}
function addressFormHtml(a) {
  return `<form id="address-form">
    <div class="form-grid">
      <label class="field">اسم العنوان<input name="label" required value="${esc(a?.label || 'البيت')}" placeholder="البيت / الشغل"></label>
      <label class="field">المحافظة / المدينة<input name="city" value="${esc(a?.city || '')}" placeholder="المنصورة"></label>
      <label class="field">المنطقة<input name="area" value="${esc(a?.area || '')}" placeholder="حي الجامعة"></label>
      <label class="field">هاتف بديل<input name="alt_phone" inputmode="tel" value="${esc(a?.alt_phone || '')}" placeholder="اختياري"></label>
    </div>
    <label class="field">الشارع والمبنى<textarea name="street" required rows="2" placeholder="الشارع والمبنى والدور والشقة">${esc(a?.street || '')}</textarea></label>
    <label class="field">علامة مميزة<input name="landmark" value="${esc(a?.landmark || '')}" placeholder="جنب صيدلية كذا مثلًا"></label>
    <label class="check"><input type="checkbox" name="is_default" ${a?.is_default ? 'checked' : ''}> ده العنوان الافتراضي</label>
    <p class="form-error" id="address-error" hidden></p>
    <button class="btn grow">${a ? 'حفظ العنوان' : 'إضافة العنوان'}</button>
  </form>`;
}
function openAddressForm(a, done) {
  openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button>
    <h3>${a ? 'تعديل عنوان' : 'عنوان جديد'}</h3>${addressFormHtml(a)}`);
  $('#address-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { ...Object.fromEntries(fd), is_default: !!fd.get('is_default') };
    try {
      if (a) await api('/api/account/addresses/' + a.id, { method: 'PATCH', body: payload });
      else await api('/api/account/addresses', { method: 'POST', body: payload });
      closeModal();
      toast('اتحفظ العنوان');
      done();
    } catch (ex) {
      const err = $('#address-error'); err.textContent = ex.message; err.hidden = false;
    }
  };
}
const TRACK_STEPS = [['new', 'اتسجل الطلب'], ['confirmed', 'المحل أكّده'],
  ['preparing', 'بيتحضر'], ['delivered', 'اتسلّم']];
function trackStepsHtml(status) {
  if (status === 'cancelled') return '<p class="status st-cancelled">الطلب ملغي</p>';
  const key = status === 'reviewing' ? 'new'
    : ['ready', 'out_for_delivery'].includes(status) ? 'preparing' : status;
  const idx = Math.max(0, TRACK_STEPS.findIndex(([k]) => k === key));
  return `<ol class="track-steps">${TRACK_STEPS.map(([k, label], i) =>
    `<li class="${i <= idx ? 'done' : ''} ${i === idx ? 'now' : ''}"><span>${i < idx ? '✓' : i + 1}</span><small>${label}</small></li>`).join('')}</ol>`;
}
function renderTrack() {
  shell('track');
  $('#app').innerHTML = `<div class="wrap narrow"><div class="panel reveal in">
    <div class="big-emoji center">🛵</div>
    <h1 class="center">تتبع طلبك</h1>
    <p class="muted center">اكتب رقم الطلب ورقم الهاتف اللي طلبت بيه، وهنوريك وصل لفين.</p>
    <form id="track-form">
      <label class="field">رقم الطلب<input name="code" required placeholder="R-20261228-1234" autocomplete="off"></label>
      <label class="field">رقم الهاتف<input name="phone" required inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel"></label>
      <p class="form-error" id="track-error" hidden></p>
      <button class="btn grow big">شوف حالة الطلب</button>
    </form>
    <div id="track-result"></div>
    <p class="muted center">محتاج مساعدة؟ كلمنا على ${phoneLinks()} أو
      <a href="https://wa.me/${waNumber(boot.restaurant.whatsapp)}" target="_blank" rel="noopener">واتساب</a></p>
  </div></div>`;
  $('#track-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = $('#track-error'), box = $('#track-result');
    err.hidden = true;
    try {
      const out = await api('/api/orders/track', { method: 'POST', body: Object.fromEntries(fd) });
      const o = out.order;
      box.innerHTML = `<div class="track-box reveal in">
        <div class="row-top"><b>${esc(o.code)}</b>
          <span class="status st-${esc(o.status)}">${esc(o.status_ar)}</span>
          <span class="muted">التوصيل المتوقع ${esc(o.eta)}</span></div>
        ${trackStepsHtml(o.status)}
        <ul class="order-items">${o.items.map(it => {
          const opts = (it.options || []).map(x => x.name_ar).join('، ');
          return `<li>${esc(it.name_ar)} × ${it.qty}${opts ? ' (' + esc(opts) + ')' : ''} — ${money(it.line_total)}</li>`;
        }).join('')}</ul>
        <div class="row-foot"><span>الدفع: ${esc(o.payment_method_ar)} · ${esc(o.payment_status_ar)}</span>
          <strong>${money(o.total)}</strong></div>
      </div>`;
      observeReveals(box);
    } catch (ex) {
      box.innerHTML = '';
      err.textContent = ex.message; err.hidden = false;
    }
  };
  pageIn();
}
async function renderAccount() {
  if (!boot.customer) { location.hash = '#/login'; return renderAuth('login'); }
  shell('account');
  const me = boot.customer;
  const tabs = [['orders', '🧾 طلباتي'], ['addresses', '📍 عناويني'],
    ['favorites', '❤️ مفضلتي'], ['profile', '👤 بياناتي']];
  $('#app').innerHTML = `<div class="wrap account-page">
    <section class="panel account-head reveal in">
      <div class="customer-head"><span class="avatar big-avatar">${esc((me.name || '؟').trim().charAt(0))}</span>
        <div><h1>${esc(me.name)}</h1>
        <p class="muted">${esc(me.phone || '')}${me.email ? ' · ' + esc(me.email) : ''}</p></div>
        <button class="btn ghost small" id="customer-logout">تسجيل الخروج</button></div>
      <nav class="account-tabs">${tabs.map(([k, label]) =>
        `<button type="button" class="chip ${accountTab === k ? 'on' : ''}" data-account-tab="${k}">${label}</button>`).join('')}</nav>
    </section>
    <section id="account-body" class="reveal in" style="--d:.1s"><p class="empty">جارٍ التحميل…</p></section>
  </div>`;
  $$('[data-account-tab]').forEach(b => b.onclick = () => { accountTab = b.dataset.accountTab; renderAccount(); });
  $('#customer-logout').onclick = async () => {
    await api('/api/account/logout', { method: 'POST', body: {} }).catch(() => {});
    boot.customer = null; boot.admin = null; favorites = new Set();
    location.hash = '#/'; route();
  };
  pageIn();
  const body = $('#account-body');
  try {
    if (accountTab === 'profile') {
      body.innerHTML = `<div class="panel"><h2>بياناتي</h2>
        <form id="profile-form">
          <label class="field">الاسم<input name="name" required value="${esc(me.name || '')}" autocomplete="name"></label>
          <label class="field">رقم الهاتف<input name="phone" inputmode="tel" value="${esc(me.phone || '')}" autocomplete="tel"></label>
          <label class="field">البريد الإلكتروني<input name="email" type="email" value="${esc(me.email || '')}" autocomplete="email" placeholder="اختياري"></label>
          <p class="form-error" id="profile-error" hidden></p>
          <button class="btn grow">حفظ بياناتي</button>
        </form></div>`;
      $('#profile-form').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const out = await api('/api/account/profile', { method: 'PATCH', body: Object.fromEntries(fd) });
          boot.customer = out.customer;
          toast('بياناتك اتحفظت');
          renderAccount();
        } catch (ex) {
          const err = $('#profile-error'); err.textContent = ex.message; err.hidden = false;
        }
      };
    } else if (accountTab === 'addresses') {
      const out = await api('/api/account/addresses');
      const list = out.addresses || [];
      body.innerHTML = `<div class="sec-head"><h2>عناويني</h2>
          <button type="button" class="btn small" id="add-address">+ عنوان جديد</button></div>
        ${list.length ? `<div class="admin-grid">${list.map(a => `
          <article class="admin-card spotlight reveal in"><div class="admin-card-body">
            <div class="row-top"><b>📍 ${esc(a.label)}</b>
              ${a.is_default ? '<span class="status st-delivered">الافتراضي</span>' : ''}</div>
            <p>${esc(a.text)}</p>
            ${a.alt_phone ? `<small class="muted">هاتف بديل: ${esc(a.alt_phone)}</small>` : ''}
            <div class="row-actions">
              ${a.is_default ? '' : `<button type="button" class="btn ghost small" data-addr-default="${esc(a.id)}">خلّيه الافتراضي</button>`}
              <button type="button" class="btn ghost small" data-addr-edit="${esc(a.id)}">تعديل</button>
              <button type="button" class="btn ghost small danger" data-addr-del="${esc(a.id)}">حذف</button>
            </div>
          </div></article>`).join('')}</div>`
        : `<div class="panel center"><p class="muted">لسه معندكش عناوين محفوظة. ضيف عنوانك وهتلاقيه جاهز وقت الطلب.</p></div>`}`;
      $('#add-address').onclick = () => openAddressForm(null, renderAccount);
      $$('[data-addr-edit]').forEach(b => b.onclick = () =>
        openAddressForm(list.find(a => a.id === b.dataset.addrEdit), renderAccount));
      $$('[data-addr-default]').forEach(b => b.onclick = async () => {
        await api('/api/account/addresses/' + b.dataset.addrDefault + '/default', { method: 'POST', body: {} });
        toast('بقى هو العنوان الافتراضي'); renderAccount();
      });
      $$('[data-addr-del]').forEach(b => b.onclick = async () => {
        if (!confirm('حذف العنوان ده؟')) return;
        await api('/api/account/addresses/' + b.dataset.addrDel, { method: 'DELETE', body: {} });
        toast('اتحذف العنوان'); renderAccount();
      });
      observeReveals(body);
    } else if (accountTab === 'favorites') {
      const out = await api('/api/account/favorites');
      favorites = new Set(out.favorites || []);
      body.innerHTML = `<h2 class="account-h2">مفضلتي</h2>` + (out.products.length
        ? `<div class="grid">${out.products.map((p, i) => cardHtml(p, i)).join('')}</div>`
        : `<div class="panel center"><div class="big-emoji">🤍</div>
           <p class="muted">لسه ما ضفتش حاجة لمفضلتك، دوس القلب على أي صنف يعجبك.</p>
           <a class="btn" href="#/menu">شوف المنيو</a></div>`);
      bindCards();
      observeReveals(body);
    } else {
      const out = await api('/api/account/orders');
      body.innerHTML = `<h2 class="account-h2">طلباتي</h2>` + (out.orders.length
        ? `<div class="list">${out.orders.map((o, i) => `
          <article class="row-card reveal in" style="--d:${i * 0.06}s">
            <div class="row-top"><b>${esc(o.code)}</b><span class="status st-${esc(o.status)}">${esc(o.status_ar)}</span>
              <span class="muted">${new Date(o.created_at).toLocaleString('ar-EG')}</span></div>
            ${trackStepsHtml(o.status)}
            <ul class="order-items">${o.items.map(it => {
              const opts = (it.options || []).map(x => x.name_ar).join('، ');
              return `<li>${esc(it.name_ar)} × ${it.qty}${opts ? ' (' + esc(opts) + ')' : ''} — ${money(it.line_total)}</li>`;
            }).join('')}</ul>
            <div class="muted">📍 ${esc(o.address)}</div>
            <div class="row-foot"><span>الدفع: ${esc(o.payment_method_ar)} · ${esc(o.payment_status_ar)}</span>
              <strong>${money(o.total)}</strong>
              <button class="btn ghost small" data-reorder="${esc(o.id)}">اطلب تاني</button></div>
          </article>`).join('')}</div>`
        : `<div class="panel center"><p class="muted">لسه معملتش طلبات من حسابك.</p><a class="btn" href="#/menu">شوف المنيو</a></div>`);
      $$('[data-reorder]').forEach(b => b.onclick = () => {
        const order = out.orders.find(o => o.id === b.dataset.reorder);
        let added = 0;
        for (const it of order.items) {
          const p = productById(it.product_id);
          if (!p) continue;
          const ids = (it.options || []).map(x => x.id).filter(id => p.options.some(o => o.id === id));
          const found = cart.find(x => cartKey(x) === cartKey({ product_id: p.id, option_ids: ids, notes: it.notes || '' }));
          if (found) found.qty = Math.min(99, found.qty + it.qty);
          else cart.push({ product_id: p.id, qty: it.qty, option_ids: ids, notes: it.notes || '' });
          added++;
        }
        if (!added) return toast('الأصناف دي لم تعد متاحة');
        saveCart();
        toast('طلبك القديم اتضاف للسلة');
        location.hash = '#/cart'; route();
      });
      observeReveals(body);
    }
  } catch (ex) {
    if (body.isConnected) body.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
  }
}


/* ---------------- الإدارة ---------------- */
function renderSetup() {
  $('#header').innerHTML = ''; $('#footer').innerHTML = ''; $('#floating-cart').hidden = true;
  $('#app').innerHTML = `<div class="wrap narrow"><div class="panel reveal in">
    <h1>إعداد ${esc(boot.restaurant.name)}</h1><p class="muted">أنشئ حساب الإدارة مرة واحدة.</p>
    <form id="setup-form">
      <label class="field">الاسم<input name="name" required></label>
      <label class="field">البريد الإلكتروني<input name="email" type="email" required></label>
      <label class="field">رقم الهاتف<input name="phone" inputmode="tel"></label>
      <label class="field">كلمة المرور<input name="password" type="password" required minlength="8"></label>
      <p class="form-error" id="setup-error" hidden></p>
      <button class="btn grow">إنشاء حساب الإدارة</button>
    </form></div></div>`;
  $('#setup-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const out = await api('/api/setup', { method: 'POST', body: Object.fromEntries(fd) });
      boot.needs_setup = false; boot.admin = out.admin;
      boot = await api('/api/bootstrap');
      location.hash = '#/admin'; route();
    } catch (ex) {
      const err = $('#setup-error'); err.textContent = ex.message; err.hidden = false;
    }
  };
}
const ADMIN_TABS = [
  ['overview', '📊', 'نظرة عامة'],
  ['orders', '🧾', 'الطلبات'],
  ['products', '🍽️', 'الأصناف'],
  ['categories', '🗂️', 'الأقسام'],
  ['customers', '👥', 'العملاء'],
];
async function renderAdmin() {
  $('#floating-cart').hidden = true;
  $('#header').innerHTML = `<div class="wrap head-in">
    <a class="brand" href="#/"><img src="/icon.svg" alt="" width="34" height="34"><span>${esc(boot.restaurant.name)}</span></a>
    <span class="admin-chip">لوحة الإدارة</span>
    <div class="head-meta"><a href="#/">الرئيسية</a><a href="#/menu">المنيو</a>
      <button class="icon-btn" data-theme-toggle aria-label="الوضع الليلي">${theme() === 'dark' ? '☀️' : '🌙'}</button>
      ${boot.admin ? '<button class="link-btn" id="logout">خروج</button>' : ''}</div></div>`;
  $('#footer').innerHTML = '';
  if (!boot.admin) {
    $('#app').innerHTML = `<div class="wrap narrow"><div class="panel spotlight reveal in">
      <div class="big-emoji center">🔐</div>
      <h1 class="center">دخول الإدارة</h1>
      <form id="login-form">
        <label class="field">البريد أو رقم الهاتف<input name="identifier" required autocomplete="username"></label>
        <label class="field">كلمة المرور<input name="password" type="password" required autocomplete="current-password"></label>
        <p class="form-error" id="login-error" hidden></p>
        <button class="btn grow big">دخول</button>
      </form></div></div>`;
    $('#login-form').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const out = await api('/api/auth/login', { method: 'POST', body: Object.fromEntries(fd) });
        boot.admin = out.admin; renderAdmin();
      } catch (ex) {
        const err = $('#login-error'); err.textContent = ex.message; err.hidden = false;
      }
    };
    return;
  }
  const tab = (location.hash.split('/')[2] || 'overview');
  adminTab = ADMIN_TABS.some(([k]) => k === tab) ? tab : 'overview';
  const nav = ADMIN_TABS.map(([k, icon, label]) =>
    `<a class="side-link ${adminTab === k ? 'on' : ''}" href="#/admin/${k}">
       <span>${icon}</span>${label}${k === 'orders' ? ' <b class="new-badge" data-new-badge></b>' : ''}</a>`).join('');
  $('#app').innerHTML = `<div class="admin-layout">
    <aside class="admin-side">
      <div class="side-brand"><img src="/icon.svg" alt="" width="42" height="42">
        <div><b>${esc(boot.restaurant.name)}</b><small>${esc(boot.admin.name || 'الإدارة')}</small></div></div>
      <nav class="side-nav">${nav}</nav>
      <div class="side-foot">
        <a href="#/menu">🍽️ شوف المنيو</a>
        <a href="https://wa.me/${waNumber(boot.restaurant.whatsapp)}" target="_blank" rel="noopener">💬 واتساب المحل</a>
        ${shopPhones().map(n => `<a href="tel:${esc(n)}">📞 <span dir="ltr">${esc(n)}</span></a>`).join('')}
      </div>
    </aside>
    <section class="admin-main">
      <div class="admin-top">
        <h1 class="shiny-text">${ADMIN_TABS.find(([k]) => k === adminTab)[2]}</h1>
        <div class="global-search">
          <input id="admin-search" class="search" type="search" placeholder="🔎 ابحث في الطلبات والأصناف والعملاء…" aria-label="بحث عام في الإدارة">
          <div id="admin-search-results" class="search-results" hidden></div>
        </div>
      </div>
      <div id="admin-body"><p class="empty">جارٍ التحميل…</p></div>
    </section>
    <nav class="dock admin-dock" aria-label="تنقل الإدارة">
      ${ADMIN_TABS.map(([k, icon, label]) =>
        `<a class="dock-item ${adminTab === k ? 'on' : ''}" href="#/admin/${k}"><span>${icon}</span><small>${label}</small>${
          k === 'orders' ? '<b class="cart-badge dock-badge" data-new-badge hidden></b>' : ''}</a>`).join('')}
    </nav>
  </div>`;
  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    boot.admin = null; location.hash = '#/'; route();
  };
  bindAdminSearch();
  try {
    if (adminTab === 'overview') await loadOverview();
    else if (adminTab === 'orders') await loadOrders(true);
    else if (adminTab === 'customers') await loadCustomers();
    else {
      adminData = { ...adminData, ...(await api('/api/admin/products')) };
      if (adminTab === 'products') renderAdminProducts(); else renderAdminCategories();
    }
  } catch (ex) {
    if (/سجّل/.test(ex.message)) { boot.admin = null; return renderAdmin(); }
    const body = $('#admin-body');
    if (body) body.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
  }
  pollTimer = setInterval(pollNewOrders, 20000);
}
function setNewBadges(count) {
  $$('[data-new-badge]').forEach(b => {
    b.textContent = count ? count : '';
    b.hidden = !count;
  });
}
async function pollNewOrders() {
  if (!boot.admin) return;
  try {
    const out = await api('/api/admin/orders?status=new');
    const count = out.orders.length;
    setNewBadges(count);
    if (knownNewOrders !== null && count > knownNewOrders) toast('في طلب جديد وصل 🔔');
    knownNewOrders = count;
    if (adminTab === 'orders' && location.hash.startsWith('#/admin') &&
        !document.activeElement?.closest?.('.toolbar')) loadOrders(false);
  } catch {}
}
function bindAdminSearch() {
  const input = $('#admin-search'), box = $('#admin-search-results');
  if (!input) return;
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      try {
        const out = await api('/api/admin/search?q=' + encodeURIComponent(q));
        const group = (title, rows) => rows.length
          ? `<div class="search-group"><b>${title}</b>${rows.join('')}</div>` : '';
        box.innerHTML =
          group('الطلبات', out.orders.map(o =>
            `<button data-search-order="${esc(o.code)}">🧾 ${esc(o.code)} · ${esc(o.customer_name)} · ${money(o.total)}</button>`)) +
          group('الأصناف', out.products.map(p =>
            `<button data-search-product="${esc(p.name)}">🍽️ ${esc(p.name)} · ${money(p.price)}</button>`)) +
          group('الأقسام', out.categories.map(c =>
            `<button data-search-category="1">${esc(c.icon || '')} ${esc(c.name)}</button>`)) +
          group('العملاء', out.customers.map(c =>
            `<button data-search-customer="${esc(c.phone || c.name)}">👥 ${esc(c.name)} · ${esc(c.phone || '')}</button>`)) ||
          '<p class="empty">مفيش نتائج مطابقة.</p>';
        box.hidden = false;
        $$('[data-search-order]', box).forEach(b => b.onclick = () => {
          orderFilter = { q: b.dataset.searchOrder, status: '', from: '', to: '', payment_method: '', payment_status: '' };
          location.hash = '#/admin/orders'; route();
        });
        $$('[data-search-product]', box).forEach(b => b.onclick = () => {
          productFilter = { q: b.dataset.searchProduct, category: '', status: '' };
          location.hash = '#/admin/products'; route();
        });
        $$('[data-search-category]', box).forEach(b => b.onclick = () => {
          location.hash = '#/admin/categories'; route();
        });
        $$('[data-search-customer]', box).forEach(b => b.onclick = () => {
          customerSearch = b.dataset.searchCustomer;
          location.hash = '#/admin/customers'; route();
        });
      } catch (ex) {
        box.innerHTML = `<p class="empty">${esc(ex.message)}</p>`; box.hidden = false;
      }
    }, 300);
  });
  input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 250));
  input.addEventListener('focus', () => { if (box.innerHTML) box.hidden = false; });
}

/* نظرة عامة */
async function loadOverview() {
  adminData.overview = await api('/api/admin/overview');
  renderOverview();
}
function statCard(icon, label, value, suffix = '', extra = '') {
  return `<div class="stat-card spotlight reveal in ${extra}">
    <span class="stat-icon">${icon}</span>
    <b data-ticker="${Number(value) || 0}" data-suffix="${esc(suffix)}">0</b>
    <small>${label}</small></div>`;
}
function renderOverview() {
  const body = $('#admin-body'); if (!body) return;
  const o = adminData.overview, st = o.stats;
  setNewBadges(st.new_orders);
  knownNewOrders = st.new_orders;
  const maxSales = Math.max(1, ...o.last7.map(d => d.sales));
  body.innerHTML = `
    ${st.new_orders ? `<a class="alert-card glow-border reveal in" href="#/admin/orders">
      🔔 في <b>${st.new_orders}</b> طلب جديد مستني التأكيد — دوس هنا تشوفهم</a>` : ''}
    ${o.awaiting_payment ? `<a class="alert-card reveal in" href="#/admin/orders" data-awaiting-link>
      💳 في <b>${o.awaiting_payment}</b> تحويل مستني تأكيد الدفع — دوس هنا تراجعهم</a>` : ''}
    <div class="stat-grid">
      ${statCard('🧾', 'طلبات النهاردة', st.orders_today)}
      ${statCard('🔔', 'طلبات جديدة', st.new_orders, '', st.new_orders ? 'alert' : '')}
      ${statCard('💰', 'مبيعات النهاردة', st.sales_today, ' ج.م')}
      ${statCard('📅', 'مبيعات الشهر', st.sales_month, ' ج.م')}
      ${statCard('🍽️', 'صنف في المنيو', st.products)}
      ${statCard('🗂️', 'قسم', st.categories)}
      ${statCard('👥', 'عميل', st.customers)}
      ${statCard('📦', 'إجمالي الطلبات', st.orders_total)}
    </div>
    <div class="overview-grid">
      <section class="admin-panel spotlight reveal in">
        <h2>مبيعات آخر 7 أيام</h2>
        <div class="bars">${o.last7.map(d => `
          <div class="bar-col" title="${esc(d.date)} · ${d.orders} طلب · ${money(d.sales)}">
            <b>${d.sales ? money(d.sales) : ''}</b>
            <div class="bar-track"><div class="bar" style="height:${Math.max(3, d.sales / maxSales * 100)}%"></div></div>
            <small>${esc(d.label)}</small><small>${d.orders} طلب</small>
          </div>`).join('')}</div>
      </section>
      <section class="admin-panel spotlight reveal in">
        <h2>أكتر أصناف بتتطلب</h2>
        ${o.top_products.length ? `<ol class="top-list">${o.top_products.map(p =>
          `<li><span>${esc(p.name)}</span><b>× ${p.qty}</b><small>${money(p.total)}</small></li>`).join('')}</ol>`
          : '<p class="empty">لسه مفيش طلبات كفاية.</p>'}
      </section>
    </div>
    <section class="admin-panel reveal in payment-report">
      <h2>طرق الدفع</h2>
      <div class="pay-report-grid">${(o.payment_report || []).map(m => `
        <div class="pay-report-card">
          <b>${esc(m.label)}</b>
          <span>${m.orders} طلب · ${money(m.sales)}</span>
          ${m.awaiting ? `<small class="pay-wait">⏳ ${m.awaiting} بانتظار تأكيد التحويل</small>` : ''}
          ${m.confirmed ? `<small class="pay-ok">✓ ${m.confirmed} دفع مؤكد</small>` : ''}
        </div>`).join('')}</div>
    </section>
    <section class="admin-panel reveal in">
      <div class="sec-head"><h2>أحدث الطلبات</h2><a href="#/admin/orders">كل الطلبات ←</a></div>
      <div class="list">${o.recent_orders.map(orderCardHtml).join('') || '<p class="empty">مفيش طلبات لسه.</p>'}</div>
    </section>`;
  bindOrderCards();
  const awaiting = $('[data-awaiting-link]', body);
  if (awaiting) awaiting.onclick = () => {
    orderFilter = { q: '', status: '', from: '', to: '', payment_method: '', payment_status: 'awaiting_transfer' };
  };
  runTickers(body);
  observeReveals(body);
}

/* الطلبات */
const STATUS_LABELS = { new: 'جديد', confirmed: 'مؤكد', preparing: 'بيتحضر', delivered: 'تم', cancelled: 'ملغي' };
const statusKey = o => o.status === 'reviewing' ? 'new'
  : ['ready', 'out_for_delivery'].includes(o.status) ? 'preparing' : o.status;
async function loadOrders(first) {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(orderFilter).filter(([, v]) => v))).toString();
  const out = await api('/api/admin/orders' + (qs ? '?' + qs : ''));
  adminData.orders = out.orders;
  const newCount = out.orders.filter(o => ['new', 'reviewing'].includes(o.status)).length;
  if (first && !orderFilter.status && !orderFilter.q) knownNewOrders = newCount;
  setNewBadges(knownNewOrders ?? newCount);
  renderAdminOrders();
}
function orderText(o) {
  const lines = [
    'طلب ' + o.code + ' — ' + boot.restaurant.name,
    'الاسم: ' + o.customer_name,
    'الهاتف: ' + o.phone,
    'العنوان: ' + o.address,
    'الحالة: ' + o.status_ar,
    '——— الأصناف ———',
    ...o.items.map(i => {
      const opts = (i.options || []).map(x => x.name_ar).join('، ');
      return '• ' + i.name_ar + ' × ' + i.qty + (opts ? ' (' + opts + ')' : '') + ' = ' + money(i.line_total) +
        (i.notes ? ' · ' + i.notes : '');
    }),
    'طريقة الدفع: ' + (o.payment_method_ar || 'كاش عند الاستلام') + ' · ' + (o.payment_status_ar || ''),
    ...(o.payment_reference ? ['مرجع التحويل: ' + o.payment_reference] : []),
    'الأصناف: ' + money(o.subtotal),
    'التوصيل: ' + money(o.delivery_fee),
    'الإجمالي: ' + money(o.total),
  ];
  if (o.notes) lines.push('ملاحظات: ' + o.notes);
  return lines.join('\n');
}
function orderCardHtml(o) {
  const key = statusKey(o);
  return `<article class="row-card spotlight reveal in">
    <div class="row-top"><b>${esc(o.code)}</b><span class="status st-${esc(o.status)}">${esc(o.status_ar)}</span>
      <span class="muted">${new Date(o.created_at).toLocaleString('ar-EG')}</span></div>
    <div class="order-customer"><b>${esc(o.customer_name)}</b> ·
      <a href="tel:${esc(o.phone)}">📞 ${esc(o.phone)}</a> ·
      <a href="https://wa.me/${waNumber(o.phone)}" target="_blank" rel="noopener">💬 واتساب العميل</a></div>
    <div class="muted">📍 ${esc(o.address)}</div>
    <ul class="order-items">${o.items.map(i => {
      const opts = (i.options || []).map(x => x.name_ar).join('، ');
      return `<li>${esc(i.name_ar)} × ${i.qty}${opts ? ' (' + esc(opts) + ')' : ''} — ${money(i.line_total)}${i.notes ? ' · ' + esc(i.notes) : ''}</li>`;
    }).join('')}</ul>
    <div class="pay-line">💳 ${esc(o.payment_method_ar || 'كاش عند الاستلام')}
      <span class="status ${o.payment_status === 'awaiting_transfer' ? 'st-preparing' : o.payment_status === 'confirmed' ? 'st-delivered' : 'st-confirmed'}">${esc(o.payment_status_ar || '')}</span>
      ${o.payment_reference ? `<small class="muted">مرجع: ${esc(o.payment_reference)}</small>` : ''}</div>
    ${o.notes ? `<div class="muted">ملاحظات: ${esc(o.notes)}</div>` : ''}
    <div class="row-foot"><span>الأصناف ${money(o.subtotal)} + توصيل ${money(o.delivery_fee)}</span>
      <strong>${money(o.total)}</strong></div>
    <div class="row-actions">
      ${Object.entries(STATUS_LABELS).map(([k, v]) =>
        `<button class="btn ghost small ${key === k ? 'on-status' : ''}" data-quick-status="${esc(o.id)}:${k}">${v}</button>`).join('')}
      ${o.payment_status === 'awaiting_transfer'
        ? `<button class="btn small" data-confirm-payment="${esc(o.id)}">✓ تأكيد الدفع</button>` : ''}
      <button class="btn ghost small" data-copy-order="${esc(o.id)}">📋 نسخ</button>
      <button class="btn ghost small" data-print-order="${esc(o.id)}">🖨️ طباعة</button>
    </div>
  </article>`;
}
function findOrder(id) {
  return adminData.orders.find(o => o.id === id) ||
    (adminData.overview?.recent_orders || []).find(o => o.id === id);
}
function bindOrderCards() {
  $$('[data-quick-status]').forEach(b => b.onclick = async () => {
    const [id, status] = b.dataset.quickStatus.split(':');
    try {
      const out = await api('/api/admin/orders/' + id, { method: 'PATCH', body: { status } });
      toast('طلب ' + out.order.code + ' بقى «' + out.order.status_ar + '»');
      if (adminTab === 'orders') loadOrders(false); else loadOverview();
    } catch (ex) { toast(ex.message); }
  });
  $$('[data-confirm-payment]').forEach(b => b.onclick = async () => {
    try {
      const out = await api('/api/admin/orders/' + b.dataset.confirmPayment,
        { method: 'PATCH', body: { payment_confirmed: true } });
      toast('اتأكد دفع طلب ' + out.order.code);
      if (adminTab === 'orders') loadOrders(false); else loadOverview();
    } catch (ex) { toast(ex.message); }
  });
  $$('[data-copy-order]').forEach(b => b.onclick = async () => {
    const o = findOrder(b.dataset.copyOrder);
    if (!o) return;
    try { await navigator.clipboard.writeText(orderText(o)); toast('اتنسخت تفاصيل الطلب'); }
    catch { toast('المتصفح منع النسخ، جرّب الطباعة'); }
  });
  $$('[data-print-order]').forEach(b => b.onclick = () => {
    const o = findOrder(b.dataset.printOrder);
    if (!o) return;
    const w = window.open('', '_blank');
    if (!w) return toast('اسمح بالنوافذ المنبثقة عشان تطبع');
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">
      <title>طلب ${esc(o.code)}</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;line-height:1.9}pre{white-space:pre-wrap;font:inherit}</style>
      </head><body><pre>${esc(orderText(o))}</pre>
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  });
}
function renderAdminOrders() {
  const body = $('#admin-body'); if (!body) return;
  body.innerHTML = `
    <div class="toolbar">
      <input id="oq" class="search" type="search" placeholder="ابحث برقم الطلب أو الاسم أو الهاتف" value="${esc(orderFilter.q)}">
      <select id="ostatus" class="select" aria-label="حالة الطلب">
        <option value="">كل الحالات</option>
        ${Object.entries(STATUS_LABELS).map(([k, v]) =>
          `<option value="${k}" ${orderFilter.status === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
      <select id="opaymethod" class="select" aria-label="طريقة الدفع">
        <option value="">كل طرق الدفع</option>
        ${PAYMENT_UI.map(([id, , label]) =>
          `<option value="${id}" ${orderFilter.payment_method === id ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <select id="opaystatus" class="select" aria-label="حالة الدفع">
        <option value="">كل حالات الدفع</option>
        <option value="on_delivery" ${orderFilter.payment_status === 'on_delivery' ? 'selected' : ''}>عند الاستلام</option>
        <option value="awaiting_transfer" ${orderFilter.payment_status === 'awaiting_transfer' ? 'selected' : ''}>بانتظار تأكيد التحويل</option>
        <option value="confirmed" ${orderFilter.payment_status === 'confirmed' ? 'selected' : ''}>تم تأكيد الدفع</option>
      </select>
      <label class="date-field">من<input id="ofrom" type="date" value="${esc(orderFilter.from)}"></label>
      <label class="date-field">لحد<input id="oto" type="date" value="${esc(orderFilter.to)}"></label>
      ${(orderFilter.q || orderFilter.status || orderFilter.from || orderFilter.to || orderFilter.payment_method || orderFilter.payment_status)
        ? '<button class="btn ghost" id="oclear">مسح الفلاتر</button>' : ''}
    </div>
    <p class="muted">${adminData.orders.length} طلب</p>
    <div class="list">${adminData.orders.map(orderCardHtml).join('') || '<p class="empty">مفيش طلبات مطابقة.</p>'}</div>`;
  let timer;
  $('#oq').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { orderFilter.q = e.target.value.trim(); loadOrders(false); }, 350);
  });
  $('#ostatus').onchange = e => { orderFilter.status = e.target.value; loadOrders(false); };
  $('#opaymethod').onchange = e => { orderFilter.payment_method = e.target.value; loadOrders(false); };
  $('#opaystatus').onchange = e => { orderFilter.payment_status = e.target.value; loadOrders(false); };
  $('#ofrom').onchange = e => { orderFilter.from = e.target.value; loadOrders(false); };
  $('#oto').onchange = e => { orderFilter.to = e.target.value; loadOrders(false); };
  const clear = $('#oclear');
  if (clear) clear.onclick = () => { orderFilter = { q: '', status: '', from: '', to: '', payment_method: '', payment_status: '' }; loadOrders(false); };
  bindOrderCards();
}

/* الأصناف */
async function refreshAdminMenu() {
  adminData = { ...adminData, ...(await api('/api/admin/products')) };
  const fresh = await api('/api/bootstrap');
  boot.categories = fresh.categories; boot.products = fresh.products;
}
function renderAdminProducts() {
  const body = $('#admin-body');
  body.innerHTML = `
    <div class="toolbar">
      <input id="pq" class="search" type="search" placeholder="ابحث عن صنف" value="${esc(productFilter.q)}">
      <select id="pcat" class="select" aria-label="القسم">
        <option value="">كل الأقسام</option>
        ${adminData.categories.map(c =>
          `<option value="${esc(c.id)}" ${productFilter.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      <select id="pstatus" class="select" aria-label="الحالة">
        <option value="">الكل</option>
        <option value="visible" ${productFilter.status === 'visible' ? 'selected' : ''}>ظاهر</option>
        <option value="hidden" ${productFilter.status === 'hidden' ? 'selected' : ''}>مخفي</option>
      </select>
      <button class="btn" id="add-product">+ صنف جديد</button>
    </div>
    <div class="admin-grid" id="product-list"></div>`;
  const draw = () => {
    const t = productFilter.q.toLowerCase();
    const list = adminData.products.filter(p =>
      (!t || (p.name + ' ' + p.desc).toLowerCase().includes(t)) &&
      (!productFilter.category || p.category_id === productFilter.category) &&
      (!productFilter.status || (productFilter.status === 'visible') === p.is_available));
    $('#product-list').innerHTML = list.map(p => {
      const cat = adminData.categories.find(c => c.id === p.category_id);
      return `<article class="admin-card spotlight reveal in ${p.is_available ? '' : 'dim'}">
        <div class="admin-card-media">
          ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" onerror="this.remove()">` : '<div class="card-noimg">🍽️</div>'}
          ${badgeHtml(p)}
          ${p.is_available ? '' : '<span class="status st-cancelled media-tag">مخفي</span>'}
        </div>
        <div class="admin-card-body">
          <b>${esc(p.name)}</b>
          <small class="muted">${esc(cat?.name || '')}${p.options.length ? ' · ' + p.options.length + ' خيار' : ''}</small>
          ${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
          <label class="quick-price">السعر
            <input type="number" min="0" step="0.5" value="${p.price}" data-quick-price="${esc(p.id)}" aria-label="سعر ${esc(p.name)}">
            <span>ج.م</span></label>
          <div class="row-actions">
            <button class="btn ghost small" data-edit-product="${esc(p.id)}">تعديل</button>
            <button class="btn ghost small" data-copy-product="${esc(p.id)}">نسخ</button>
            <button class="btn ghost small" data-toggle-product="${esc(p.id)}">${p.is_available ? 'إخفاء' : 'إظهار'}</button>
            <button class="btn ghost small danger" data-del-product="${esc(p.id)}">حذف</button>
          </div>
        </div></article>`;
    }).join('') || '<p class="empty">مفيش أصناف مطابقة.</p>';
    $$('[data-quick-price]').forEach(input => input.onchange = async () => {
      const p = adminData.products.find(x => x.id === input.dataset.quickPrice);
      const price = Number(input.value);
      if (!Number.isFinite(price) || price < 0) { input.value = p.price; return toast('اكتب سعرًا صحيحًا'); }
      try {
        await api('/api/admin/products/' + p.id, { method: 'PATCH', body: { price } });
        p.price = price;
        const pub = boot.products.find(x => x.id === p.id); if (pub) pub.price = price;
        toast('اتحدث سعر «' + p.name + '»');
      } catch (ex) { input.value = p.price; toast(ex.message); }
    });
    $$('[data-edit-product]').forEach(b => b.onclick = () =>
      productForm(adminData.products.find(p => p.id === b.dataset.editProduct)));
    $$('[data-copy-product]').forEach(b => b.onclick = async () => {
      const p = adminData.products.find(x => x.id === b.dataset.copyProduct);
      try {
        await api('/api/admin/products', { method: 'POST', body: {
          name: p.name + ' (نسخة)', category_id: p.category_id, desc: p.desc, price: p.price,
          image: p.image, is_available: p.is_available,
          options: p.options.map(o => ({ kind: o.kind, name: o.name_ar, price_delta: o.price_delta })),
        } });
        await refreshAdminMenu(); renderAdminProducts(); toast('اتعملت نسخة من «' + p.name + '»');
      } catch (ex) { toast(ex.message); }
    });
    $$('[data-toggle-product]').forEach(b => b.onclick = async () => {
      const p = adminData.products.find(x => x.id === b.dataset.toggleProduct);
      await api('/api/admin/products/' + p.id, { method: 'PATCH', body: { is_available: !p.is_available } });
      await refreshAdminMenu(); renderAdminProducts();
    });
    $$('[data-del-product]').forEach(b => b.onclick = async () => {
      const p = adminData.products.find(x => x.id === b.dataset.delProduct);
      if (!confirm('حذف «' + p.name + '» نهائيًا؟')) return;
      await api('/api/admin/products/' + p.id, { method: 'DELETE', body: {} });
      await refreshAdminMenu(); renderAdminProducts(); toast('اتحذف الصنف');
    });
  };
  let timer;
  $('#pq').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { productFilter.q = e.target.value.trim(); draw(); }, 250);
  });
  $('#pcat').onchange = e => { productFilter.category = e.target.value; draw(); };
  $('#pstatus').onchange = e => { productFilter.status = e.target.value; draw(); };
  $('#add-product').onclick = () => productForm(null);
  draw();
}
function optionsToText(options) {
  return (options || []).map(o => (o.kind === 'size' ? 'حجم' : 'إضافة') + ': ' + o.name_ar + ' | ' + o.price_delta).join('\n');
}
function textToOptions(text) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [left, price] = line.split('|').map(x => (x || '').trim());
    const m = left.match(/^(حجم|إضافة|اضافة)\s*:\s*(.+)$/);
    return { kind: m && m[1] === 'حجم' ? 'size' : 'extra', name: m ? m[2] : left, price_delta: Number(price) || 0 };
  }).filter(o => o.name);
}
function productForm(p) {
  openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button>
    <h3>${p ? 'تعديل صنف' : 'صنف جديد'}</h3>
    <form id="product-form">
      <label class="field">اسم الصنف<input name="name" required value="${esc(p?.name || '')}"></label>
      <label class="field">القسم<select name="category_id" class="select" required>
        ${adminData.categories.map(c => `<option value="${esc(c.id)}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select></label>
      <label class="field">الوصف<textarea name="desc" rows="2">${esc(p?.desc || '')}</textarea></label>
      <label class="field">السعر<input name="price" type="number" min="0" step="0.5" required value="${p?.price ?? ''}"></label>
      <label class="field">رابط الصورة<input name="image" value="${esc(p?.image || '')}" placeholder="https://…"></label>
      <label class="field">أو ارفع صورة<input name="image_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
      <label class="field">الخيارات (سطر لكل خيار)
        <textarea name="options" rows="4" placeholder="حجم: كبير | 20&#10;إضافة: جبنة | 15">${esc(optionsToText(p?.options))}</textarea></label>
      <label class="check"><input type="checkbox" name="is_available" ${!p || p.is_available ? 'checked' : ''}> ظاهر في المنيو</label>
      <p class="form-error" id="product-error" hidden></p>
      <button class="btn grow">${p ? 'حفظ التعديل' : 'إضافة الصنف'}</button>
    </form>`);
  $('#product-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = $('#product-error');
    try {
      let image = fd.get('image');
      const file = fd.get('image_file');
      if (file && file.size) {
        if (file.size > 3 * 1024 * 1024) throw new Error('الصورة كبيرة، اختر صورة أصغر من 3 ميجا');
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file);
        });
        const up = await api('/api/admin/upload', {
          method: 'POST', body: { mime: file.type, data_base64: String(dataUrl).split(',')[1] },
        });
        image = up.url;
      }
      const payload = {
        name: fd.get('name'), category_id: fd.get('category_id'), desc: fd.get('desc'),
        price: Number(fd.get('price')), image, is_available: !!fd.get('is_available'),
        options: textToOptions(fd.get('options')),
      };
      if (p) await api('/api/admin/products/' + p.id, { method: 'PUT', body: payload });
      else await api('/api/admin/products', { method: 'POST', body: payload });
      closeModal(); await refreshAdminMenu(); renderAdminProducts(); toast('اتحفظ الصنف');
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

/* الأقسام */
function renderAdminCategories() {
  const body = $('#admin-body');
  body.innerHTML = `
    <form class="toolbar" id="cat-add">
      <input name="icon" class="icon-input" placeholder="🍽️" maxlength="4" aria-label="أيقونة">
      <input name="name" class="search" placeholder="اسم قسم جديد" required>
      <button class="btn">+ إضافة قسم</button>
    </form>
    <div class="admin-grid">${adminData.categories.map((c, i) => {
      const items = adminData.products.filter(p => p.category_id === c.id);
      const img = items.find(p => p.image)?.image;
      return `<article class="admin-card spotlight reveal in ${c.is_active ? '' : 'dim'}">
        <div class="admin-card-media">
          ${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">`
                : `<div class="card-noimg">${esc(c.icon || '🍽️')}</div>`}
          ${c.is_active ? '' : '<span class="status st-cancelled media-tag">مخفي</span>'}
        </div>
        <div class="admin-card-body">
          <b>${esc(c.icon || '')} ${esc(c.name)}</b>
          <small class="muted">${items.length} صنف · ${items.filter(p => p.is_available).length} ظاهر</small>
          <div class="row-actions">
            <button class="btn ghost small" data-cat-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="تقديم">↑</button>
            <button class="btn ghost small" data-cat-down="${i}" ${i === adminData.categories.length - 1 ? 'disabled' : ''} aria-label="تأخير">↓</button>
            <button class="btn ghost small" data-cat-edit="${esc(c.id)}">تعديل</button>
            <button class="btn ghost small" data-cat-toggle="${esc(c.id)}">${c.is_active ? 'إخفاء' : 'إظهار'}</button>
            <button class="btn ghost small danger" data-cat-del="${esc(c.id)}">حذف</button>
          </div>
        </div></article>`;
    }).join('') || '<p class="empty">مفيش أقسام.</p>'}
    </div>`;
  $('#cat-add').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/admin/categories', { method: 'POST', body: { name: fd.get('name'), icon: fd.get('icon') } });
    await refreshAdminMenu(); renderAdminCategories(); toast('اتضاف القسم');
  };
  const swap = async (i, j) => {
    const a = adminData.categories[i], b = adminData.categories[j];
    await api('/api/admin/categories/' + a.id, { method: 'PATCH', body: { sort: b.sort } });
    await api('/api/admin/categories/' + b.id, { method: 'PATCH', body: { sort: a.sort } });
    await refreshAdminMenu(); renderAdminCategories();
  };
  $$('[data-cat-up]').forEach(b => b.onclick = () => swap(+b.dataset.catUp, +b.dataset.catUp - 1));
  $$('[data-cat-down]').forEach(b => b.onclick = () => swap(+b.dataset.catDown, +b.dataset.catDown + 1));
  $$('[data-cat-toggle]').forEach(b => b.onclick = async () => {
    const c = adminData.categories.find(x => x.id === b.dataset.catToggle);
    await api('/api/admin/categories/' + c.id, { method: 'PATCH', body: { is_active: !c.is_active } });
    await refreshAdminMenu(); renderAdminCategories();
  });
  $$('[data-cat-del]').forEach(b => b.onclick = async () => {
    const c = adminData.categories.find(x => x.id === b.dataset.catDel);
    if (!confirm('حذف قسم «' + c.name + '»؟')) return;
    try {
      await api('/api/admin/categories/' + c.id, { method: 'DELETE', body: {} });
      await refreshAdminMenu(); renderAdminCategories(); toast('اتحذف القسم');
    } catch (ex) { toast(ex.message); }
  });
  $$('[data-cat-edit]').forEach(b => b.onclick = () => {
    const c = adminData.categories.find(x => x.id === b.dataset.catEdit);
    openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button><h3>تعديل قسم</h3>
      <form id="cat-form">
        <label class="field">الأيقونة<input name="icon" value="${esc(c.icon || '')}" maxlength="4"></label>
        <label class="field">اسم القسم<input name="name" required value="${esc(c.name)}"></label>
        <button class="btn grow">حفظ</button>
      </form>`);
    $('#cat-form').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api('/api/admin/categories/' + c.id, { method: 'PUT', body: { name: fd.get('name'), icon: fd.get('icon') } });
      closeModal(); await refreshAdminMenu(); renderAdminCategories(); toast('اتحفظ القسم');
    };
  });
}

/* العملاء — قراءة فقط من الحسابات والطلبات */
async function loadCustomers() {
  const out = await api('/api/admin/customers' +
    (customerSearch ? '?q=' + encodeURIComponent(customerSearch) : ''));
  adminData.customers = out.customers;
  renderAdminCustomers();
}
function renderAdminCustomers() {
  const body = $('#admin-body'); if (!body) return;
  body.innerHTML = `
    <div class="toolbar">
      <input id="cq" class="search" type="search" placeholder="ابحث بالاسم أو الهاتف أو البريد" value="${esc(customerSearch)}">
    </div>
    <p class="muted">${adminData.customers.length} عميل</p>
    <div class="admin-grid">${adminData.customers.map(c => `
      <article class="admin-card spotlight reveal in">
        <div class="admin-card-body">
          <div class="customer-head"><span class="avatar">${esc((c.name || '؟').trim().charAt(0))}</span>
            <div><b>${esc(c.name || 'عميل')}</b>
            <small class="muted">${c.registered ? 'حساب مسجل' : 'طلب كزائر'}</small></div></div>
          ${c.phone ? `<div>📞 <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>` : ''}
          ${c.email ? `<div class="muted">${esc(c.email)}</div>` : ''}
          ${c.address ? `<div class="muted">📍 ${esc(c.address)}</div>` : ''}
          <div class="customer-stats">
            <span><b>${c.orders_count}</b> طلب</span>
            <span>إجمالي <b>${money(c.total_spent)}</b></span>
          </div>
          ${c.last_order_at ? `<small class="muted">آخر طلب: ${new Date(c.last_order_at).toLocaleString('ar-EG')}</small>` : ''}
          <div class="row-actions">
            ${c.phone ? `<a class="btn ghost small" href="https://wa.me/${waNumber(c.phone)}" target="_blank" rel="noopener">💬 واتساب</a>
            <a class="btn ghost small" href="tel:${esc(c.phone)}">اتصال</a>` : ''}
            ${c.phone ? `<button class="btn ghost small" data-customer-orders="${esc(c.phone)}">طلباته</button>` : ''}
          </div>
        </div></article>`).join('') || '<p class="empty">مفيش عملاء مطابقين.</p>'}
    </div>`;
  let timer;
  $('#cq').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { customerSearch = e.target.value.trim(); loadCustomers(); }, 350);
  });
  $$('[data-customer-orders]').forEach(b => b.onclick = () => {
    orderFilter = { q: b.dataset.customerOrders, status: '', from: '', to: '', payment_method: '', payment_status: '' };
    location.hash = '#/admin/orders'; route();
  });
}


if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start();
