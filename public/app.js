'use strict';
/* وصايه — رئيسية ومنيو وسلة وحساب وطلب واتساب، وإدارة بسيطة. */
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
let adminTab = 'orders';
let adminData = { orders: [], categories: [], products: [] };
let orderFilter = { q: '', status: '' };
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
  setTimeout(() => { dot.remove(); target.classList.remove('pop'); void target.offsetWidth; target.classList.add('pop'); }, 650);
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
function pageIn() {
  const app = $('#app');
  app.classList.remove('page-in'); void app.offsetWidth; app.classList.add('page-in');
  observeReveals(app);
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
    <p><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a> ·
    <a href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب المحل</a> ·
    <a href="#/menu">المنيو</a> · <a href="#/account">حسابي</a></p>
  </div>`;
}
function shell(active) {
  $('#header').innerHTML = headerHtml(active);
  $('#footer').innerHTML = footerHtml();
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

function renderHome() {
  shell('home');
  const r = boot.restaurant;
  const hero = heroProduct();
  const featured = featuredProducts();
  $('#app').innerHTML = `
  <section class="hero-home">
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <span class="open-badge ${r.open_now ? 'open' : 'closed'} reveal">${r.open_now ? '● مفتوح دلوقتي' : '● مقفول دلوقتي'} · ${esc(r.hours)}</span>
        <h1 class="hero-title">${words('أكل سخن يوصلك لباب البيت')}</h1>
        <p class="hero-sub reveal" style="--d:.35s">اختار من المنيو، أكّد طلبك، وهيوصلك للمحل على واتساب على طول.</p>
        <div class="hero-cta reveal" style="--d:.5s">
          <a class="btn big" href="#/menu">اطلب دلوقتي</a>
          <a class="btn big wa" href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب المحل</a>
        </div>
        <div class="hero-stats reveal" style="--d:.65s">
          <span><b>${boot.products.length}</b> صنف</span>
          <span><b>${boot.categories.length}</b> قسم</span>
          <span>توصيل <b>${money(r.deliveryFee)}</b></span>
        </div>
      </div>
      <div class="hero-media reveal" style="--d:.2s">
        ${hero && hero.image ? `<img src="${esc(hero.image)}" alt="${esc(hero.name)}" onerror="this.remove()">` : '<div class="hero-emoji">🍽️</div>'}
        ${hero ? `<a class="hero-card" href="#/menu"><b>${esc(hero.name)}</b><span>${money(hero.price)}</span></a>` : ''}
      </div>
    </div>
  </section>
  <section class="wrap section">
    <div class="sec-head reveal"><h2>أقسام المنيو</h2><a href="#/menu">المنيو كله ←</a></div>
    <div class="cat-grid">${boot.categories.map((c, i) => {
      const img = boot.products.find(p => p.category_id === c.id && p.image)?.image;
      const count = boot.products.filter(p => p.category_id === c.id).length;
      return `<button class="cat-card reveal" style="--d:${(i % 6) * 0.07}s" data-home-cat="${esc(c.id)}">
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
      <div class="step reveal"><span>1</span><b>اختار أكلك</b><p>تصفح المنيو وحط اللي يعجبك في السلة.</p></div>
      <div class="step reveal" style="--d:.12s"><span>2</span><b>أكّد بياناتك</b><p>الاسم والهاتف والعنوان، أو سجّل دخولك وبياناتك جاهزة.</p></div>
      <div class="step reveal" style="--d:.24s"><span>3</span><b>ابعت على واتساب</b><p>طلبك بيتسجل عند المحل وبيوصله على واتساب.</p></div>
    </div>
  </section>
  <section class="wrap section">
    <div class="contact-card reveal">
      <div><h2>كلمنا في أي وقت</h2><p>${esc(r.hours)}</p></div>
      <div class="hero-cta">
        <a class="btn" href="tel:${esc(r.phone)}">اتصال ${esc(r.phone)}</a>
        <a class="btn wa" href="https://wa.me/${waNumber(r.whatsapp)}" target="_blank" rel="noopener">واتساب</a>
      </div>
    </div>
  </section>`;
  $$('[data-home-cat]').forEach(b => b.onclick = () => {
    activeCat = b.dataset.homeCat;
    location.hash = '#/menu';
    if (location.hash === '#/menu') route();
  });
  bindCards();
  pageIn();
}

function renderMenuPage() {
  shell('menu');
  $('#app').innerHTML = `<div class="wrap">
    <div class="menu-hero">
      <h1 class="reveal">منيو ${esc(boot.restaurant.name)}</h1>
      <p class="reveal" style="--d:.1s">اختار أكلك واطلب، والطلب هيوصلك للمحل على واتساب.</p>
      <input id="search" class="search reveal" style="--d:.18s" type="search" placeholder="دوّر على صنف…" value="${esc(searchText)}" aria-label="بحث في المنيو">
    </div>
    <nav class="chips" id="chips"></nav>
    <div id="menu-sections"></div>
  </div>`;
  $('#search').addEventListener('input', e => { searchText = e.target.value.trim(); renderSections(); });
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
function visibleProducts() {
  let list = boot.products;
  if (searchText) {
    const t = searchText.toLowerCase();
    list = list.filter(p => (p.name + ' ' + p.desc).toLowerCase().includes(t));
  }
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
  $('#menu-sections').innerHTML = html || '<p class="empty">مفيش أصناف مطابقة لبحثك.</p>';
  bindCards();
  observeReveals($('#menu-sections'));
}
function qtyInCart(productId) { return cart.filter(i => i.product_id === productId).reduce((s, i) => s + i.qty, 0); }
function cardHtml(p, i = 0) {
  const q = qtyInCart(p.id);
  return `<article class="card reveal" style="--d:${(i % 8) * 0.06}s">
    <div class="card-media" data-open-product="${esc(p.id)}">
      ${p.image ? `<img class="card-img" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : '<div class="card-noimg">🍽️</div>'}
      ${badgeHtml(p)}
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
  else if (location.hash === '#/' || location.hash === '') renderHome();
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
  $$('[data-open-product]').forEach(el => el.onclick = () => {
    const p = productById(el.dataset.openProduct);
    if (p) openProduct(p);
  });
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
    <h3>${esc(p.name)}</h3>${p.desc ? `<p class="muted">${esc(p.desc)}</p>` : ''}
    <strong class="sheet-price">${money(p.price)}</strong>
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
  $('#p-dec').onclick = () => { qty = Math.max(1, qty - 1); $('#p-qty').textContent = qty; };
  $('#p-inc').onclick = () => { qty = Math.min(99, qty + 1); $('#p-qty').textContent = qty; };
  $('#p-add').onclick = e => {
    const ids = [];
    const size = $('input[name=size]:checked'); if (size) ids.push(size.value);
    $$('input[name=extra]:checked').forEach(x => ids.push(x.value));
    addToCart(p, qty, ids, $('#p-note').value.trim(), e.currentTarget);
    closeModal();
  };
}

/* السلة وطلب واتساب */
function renderCartPage() {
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
  const t = cartTotals();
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
    </section>
    <aside class="cart-side reveal in" style="--d:.12s">
      <h2>إتمام الطلب</h2>
      ${me ? `<p class="muted">أهلًا ${esc(me.name)}، بياناتك جاهزة من حسابك.</p>`
           : `<p class="muted">عندك حساب؟ <a href="#/login">سجّل دخول</a> وبياناتك هتتعبى لوحدها، أو اطلب كزائر عادي.</p>`}
      <div class="totals">
        <div><span>إجمالي الأصناف</span><b>${money(t.subtotal)}</b></div>
        <div><span>التوصيل</span><b>${money(t.delivery)}</b></div>
        <div class="grand"><span>الإجمالي</span><b>${money(t.total)}</b></div>
      </div>
      <form id="order-form">
        <label class="field">الاسم<input name="customer_name" required value="${esc(saved.name || '')}" autocomplete="name"></label>
        <label class="field">رقم الهاتف<input name="phone" required inputmode="tel" value="${esc(saved.phone || '')}" autocomplete="tel" placeholder="01xxxxxxxxx"></label>
        <label class="field">العنوان<textarea name="address" required rows="2">${esc(saved.address || '')}</textarea></label>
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
  $('#order-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      customer_name: fd.get('customer_name'), phone: fd.get('phone'),
      address: fd.get('address'), notes: fd.get('notes'),
      items: cart.map(it => ({ product_id: it.product_id, qty: it.qty, option_ids: it.option_ids, notes: it.notes })),
    };
    const btn = $('#order-submit'), err = $('#order-error');
    btn.disabled = true; btn.textContent = 'جارٍ تسجيل الطلب…'; err.hidden = true;
    try {
      const out = await api('/api/orders', { method: 'POST', body: payload });
      customer = { name: payload.customer_name, phone: payload.phone, address: payload.address };
      localStorage.setItem('wasaya_customer', JSON.stringify(customer));
      if (boot.customer) boot.customer = { ...boot.customer, ...customer };
      cart = []; saveCart();
      $('#app').innerHTML = `<div class="wrap narrow"><div class="panel center reveal in">
        <div class="big-emoji">✅</div><h1>تم تسجيل طلبك</h1>
        <p>رقم الطلب: <b>${esc(out.order.code)}</b></p>
        <p class="muted">كمّل إرسال الرسالة على واتساب عشان المحل يؤكد الطلب.</p>
        <a class="btn wa grow" href="${esc(out.whatsapp_url)}" target="_blank" rel="noopener">افتح واتساب وابعت الطلب</a>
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
      toast(isLogin ? 'أهلًا بيك يا ' + out.customer.name : 'حسابك اتعمل، أهلًا بيك');
      location.hash = cart.length ? '#/cart' : '#/account';
      route();
    } catch (ex) {
      const err = $('#auth-error'); err.textContent = ex.message; err.hidden = false;
    }
  };
  pageIn();
}
async function renderAccount() {
  if (!boot.customer) { location.hash = '#/login'; return renderAuth('login'); }
  shell('account');
  const me = boot.customer;
  $('#app').innerHTML = `<div class="wrap account-layout">
    <section class="panel reveal in">
      <div class="big-emoji">👤</div>
      <h1>${esc(me.name)}</h1>
      <p class="muted">${esc(me.phone || me.email || '')}</p>
      <form id="profile-form">
        <label class="field">الاسم<input name="name" required value="${esc(me.name || '')}"></label>
        <label class="field">رقم الهاتف<input name="phone" inputmode="tel" value="${esc(me.phone || '')}"></label>
        <label class="field">العنوان المحفوظ<textarea name="address" rows="2" placeholder="عنوان التوصيل">${esc(me.address || '')}</textarea></label>
        <p class="form-error" id="profile-error" hidden></p>
        <button class="btn grow">حفظ بياناتي</button>
      </form>
      <button class="btn ghost grow" id="customer-logout">تسجيل الخروج</button>
    </section>
    <section class="account-orders reveal in" style="--d:.12s">
      <h2>طلباتي</h2>
      <div id="my-orders"><p class="empty">جارٍ التحميل…</p></div>
    </section>
  </div>`;
  $('#profile-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const out = await api('/api/account/address', { method: 'PATCH', body: Object.fromEntries(fd) });
      boot.customer = out.customer;
      toast('بياناتك اتحفظت');
      renderAccount();
    } catch (ex) {
      const err = $('#profile-error'); err.textContent = ex.message; err.hidden = false;
    }
  };
  $('#customer-logout').onclick = async () => {
    await api('/api/account/logout', { method: 'POST', body: {} }).catch(() => {});
    boot.customer = null; boot.admin = null;
    location.hash = '#/'; route();
  };
  pageIn();
  try {
    const out = await api('/api/account/orders');
    const box = $('#my-orders');
    if (!box) return;
    box.innerHTML = out.orders.length ? `<div class="list">${out.orders.map((o, i) => `
      <article class="row-card reveal in" style="--d:${i * 0.06}s">
        <div class="row-top"><b>${esc(o.code)}</b><span class="status st-${esc(o.status)}">${esc(o.status_ar)}</span>
          <span class="muted">${new Date(o.created_at).toLocaleString('ar-EG')}</span></div>
        <ul class="order-items">${o.items.map(it => {
          const opts = (it.options || []).map(x => x.name_ar).join('، ');
          return `<li>${esc(it.name_ar)} × ${it.qty}${opts ? ' (' + esc(opts) + ')' : ''} — ${money(it.line_total)}</li>`;
        }).join('')}</ul>
        <div class="row-foot"><strong>${money(o.total)}</strong>
          <button class="btn ghost small" data-reorder="${esc(o.id)}">اطلب تاني</button></div>
      </article>`).join('')}</div>`
      : `<div class="panel center"><p class="muted">لسه معملتش طلبات من حسابك.</p><a class="btn" href="#/menu">شوف المنيو</a></div>`;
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
  } catch (ex) {
    const box = $('#my-orders');
    if (box) box.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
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
async function renderAdmin() {
  $('#floating-cart').hidden = true;
  $('#header').innerHTML = `<div class="wrap head-in">
    <a class="brand" href="#/"><img src="/icon.svg" alt="" width="34" height="34"><span>${esc(boot.restaurant.name)}</span></a>
    <div class="head-meta"><a href="#/">الرئيسية</a><a href="#/menu">المنيو</a>
      <button class="icon-btn" data-theme-toggle aria-label="الوضع الليلي">${theme() === 'dark' ? '☀️' : '🌙'}</button>
      ${boot.admin ? '<button class="link-btn" id="logout">خروج</button>' : ''}</div></div>`;
  $('#footer').innerHTML = '';
  if (!boot.admin) {
    $('#app').innerHTML = `<div class="wrap narrow"><div class="panel reveal in">
      <h1>دخول الإدارة</h1>
      <form id="login-form">
        <label class="field">البريد أو رقم الهاتف<input name="identifier" required autocomplete="username"></label>
        <label class="field">كلمة المرور<input name="password" type="password" required autocomplete="current-password"></label>
        <p class="form-error" id="login-error" hidden></p>
        <button class="btn grow">دخول</button>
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
  const tab = (location.hash.split('/')[2] || 'orders');
  adminTab = ['orders', 'products', 'categories'].includes(tab) ? tab : 'orders';
  $('#app').innerHTML = `<div class="wrap">
    <div class="admin-head"><h1>الإدارة</h1><span class="muted">${esc(boot.admin.name || '')}</span></div>
    <nav class="tabs">
      <a class="${adminTab === 'orders' ? 'on' : ''}" href="#/admin/orders">الطلبات <b id="new-badge"></b></a>
      <a class="${adminTab === 'products' ? 'on' : ''}" href="#/admin/products">الأصناف</a>
      <a class="${adminTab === 'categories' ? 'on' : ''}" href="#/admin/categories">الأقسام</a>
    </nav>
    <div id="admin-body"><p class="empty">جارٍ التحميل…</p></div>
  </div>`;
  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    boot.admin = null; location.hash = '#/'; route();
  };
  try {
    if (adminTab === 'orders') await loadOrders(true);
    else {
      adminData = { ...adminData, ...(await api('/api/admin/products')) };
      if (adminTab === 'products') renderAdminProducts(); else renderAdminCategories();
    }
  } catch (ex) {
    if (/سجّل/.test(ex.message)) { boot.admin = null; return renderAdmin(); }
    $('#admin-body').innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
  }
  pollTimer = setInterval(pollNewOrders, 20000);
}
async function pollNewOrders() {
  if (!boot.admin) return;
  try {
    const out = await api('/api/admin/orders?status=new');
    const count = out.orders.length;
    const badge = $('#new-badge');
    if (badge) badge.textContent = count ? '(' + count + ')' : '';
    if (knownNewOrders !== null && count > knownNewOrders) toast('في طلب جديد وصل 🔔');
    knownNewOrders = count;
    if (adminTab === 'orders' && location.hash.startsWith('#/admin')) loadOrders(false);
  } catch {}
}
async function loadOrders(first) {
  const qs = new URLSearchParams(orderFilter).toString();
  const out = await api('/api/admin/orders' + (qs ? '?' + qs : ''));
  adminData.orders = out.orders;
  const newCount = out.orders.filter(o => ['new', 'reviewing'].includes(o.status)).length;
  if (first) knownNewOrders = newCount;
  const badge = $('#new-badge'); if (badge) badge.textContent = newCount ? '(' + newCount + ')' : '';
  renderAdminOrders();
}
const STATUS_LABELS = { new: 'جديد', confirmed: 'مؤكد', preparing: 'بيتحضر', delivered: 'تم', cancelled: 'ملغي' };
function renderAdminOrders() {
  const body = $('#admin-body'); if (!body) return;
  body.innerHTML = `
    <div class="toolbar">
      <input id="oq" class="search" type="search" placeholder="ابحث برقم الطلب أو الاسم أو الهاتف" value="${esc(orderFilter.q)}">
      <select id="ostatus" class="select">
        <option value="">كل الحالات</option>
        ${Object.entries(STATUS_LABELS).map(([k, v]) =>
          `<option value="${k}" ${orderFilter.status === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
    </div>
    <div class="list">${adminData.orders.map(o => `
      <article class="row-card reveal in">
        <div class="row-top"><b>${esc(o.code)}</b><span class="status st-${esc(o.status)}">${esc(o.status_ar)}</span>
          <span class="muted">${new Date(o.created_at).toLocaleString('ar-EG')}</span></div>
        <div>${esc(o.customer_name)} · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> ·
          <a href="https://wa.me/${waNumber(o.phone)}" target="_blank" rel="noopener">واتساب العميل</a></div>
        <div class="muted">${esc(o.address)}</div>
        <ul class="order-items">${o.items.map(i => {
          const opts = (i.options || []).map(x => x.name_ar).join('، ');
          return `<li>${esc(i.name_ar)} × ${i.qty}${opts ? ' (' + esc(opts) + ')' : ''} — ${money(i.line_total)}${i.notes ? ' · ' + esc(i.notes) : ''}</li>`;
        }).join('')}</ul>
        ${o.notes ? `<div class="muted">ملاحظات: ${esc(o.notes)}</div>` : ''}
        <div class="row-foot"><span>الأصناف ${money(o.subtotal)} + توصيل ${money(o.delivery_fee)}</span>
          <strong>${money(o.total)}</strong>
          <select class="select" data-order-status="${esc(o.id)}" aria-label="حالة الطلب">
            ${Object.entries(STATUS_LABELS).map(([k, v]) =>
              `<option value="${k}" ${o.status === k || (k === 'new' && o.status === 'reviewing') ||
                (k === 'preparing' && ['ready', 'out_for_delivery'].includes(o.status)) ? 'selected' : ''}>${v}</option>`).join('')}
          </select></div>
      </article>`).join('') || '<p class="empty">مفيش طلبات.</p>'}
    </div>`;
  let timer;
  $('#oq').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { orderFilter.q = e.target.value.trim(); loadOrders(false); }, 350);
  });
  $('#ostatus').onchange = e => { orderFilter.status = e.target.value; loadOrders(false); };
  $$('[data-order-status]').forEach(sel => sel.onchange = async () => {
    try {
      await api('/api/admin/orders/' + sel.dataset.orderStatus, { method: 'PATCH', body: { status: sel.value } });
      toast('اتحدثت حالة الطلب'); loadOrders(false);
    } catch (ex) { toast(ex.message); }
  });
}
function renderAdminProducts() {
  const body = $('#admin-body');
  body.innerHTML = `
    <div class="toolbar"><input id="pq" class="search" type="search" placeholder="ابحث عن صنف">
      <button class="btn" id="add-product">+ صنف جديد</button></div>
    <div class="list" id="product-list"></div>`;
  const draw = () => {
    const t = $('#pq').value.trim().toLowerCase();
    const list = adminData.products.filter(p => !t || p.name.toLowerCase().includes(t));
    $('#product-list').innerHTML = list.map(p => {
      const cat = adminData.categories.find(c => c.id === p.category_id);
      return `<article class="row-card reveal in ${p.is_available ? '' : 'dim'}">
        <div class="row-top">${p.image ? `<img class="thumb" src="${esc(p.image)}" alt="" onerror="this.remove()">` : ''}
          <b>${esc(p.name)}</b><span class="muted">${esc(cat?.name || '')}</span><strong>${money(p.price)}</strong>
          ${p.is_available ? '' : '<span class="status st-cancelled">مخفي</span>'}</div>
        ${p.desc ? `<div class="muted">${esc(p.desc)}</div>` : ''}
        <div class="row-actions">
          <button class="btn ghost small" data-edit-product="${esc(p.id)}">تعديل</button>
          <button class="btn ghost small" data-toggle-product="${esc(p.id)}">${p.is_available ? 'إخفاء' : 'إظهار'}</button>
          <button class="btn ghost small danger" data-del-product="${esc(p.id)}">حذف</button>
        </div></article>`;
    }).join('') || '<p class="empty">مفيش أصناف.</p>';
    $$('[data-edit-product]').forEach(b => b.onclick = () => productForm(adminData.products.find(p => p.id === b.dataset.editProduct)));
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
  $('#pq').addEventListener('input', draw);
  $('#add-product').onclick = () => productForm(null);
  draw();
}
async function refreshAdminMenu() {
  adminData = { ...adminData, ...(await api('/api/admin/products')) };
  const fresh = await api('/api/bootstrap');
  boot.categories = fresh.categories; boot.products = fresh.products;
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
function renderAdminCategories() {
  const body = $('#admin-body');
  body.innerHTML = `
    <form class="toolbar" id="cat-add">
      <input name="icon" class="icon-input" placeholder="🍽️" maxlength="4" aria-label="أيقونة">
      <input name="name" class="search" placeholder="اسم قسم جديد" required>
      <button class="btn">+ إضافة قسم</button>
    </form>
    <div class="list">${adminData.categories.map((c, i) => `
      <article class="row-card reveal in ${c.is_active ? '' : 'dim'}">
        <div class="row-top"><b>${esc(c.icon || '')} ${esc(c.name)}</b>
          <span class="muted">${adminData.products.filter(p => p.category_id === c.id).length} صنف</span>
          ${c.is_active ? '' : '<span class="status st-cancelled">مخفي</span>'}</div>
        <div class="row-actions">
          <button class="btn ghost small" data-cat-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="btn ghost small" data-cat-down="${i}" ${i === adminData.categories.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="btn ghost small" data-cat-edit="${esc(c.id)}">تعديل</button>
          <button class="btn ghost small" data-cat-toggle="${esc(c.id)}">${c.is_active ? 'إخفاء' : 'إظهار'}</button>
          <button class="btn ghost small danger" data-cat-del="${esc(c.id)}">حذف</button>
        </div></article>`).join('') || '<p class="empty">مفيش أقسام.</p>'}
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

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start();
