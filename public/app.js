'use strict';
/* وصايه — منيو وطلب واتساب، وإدارة بسيطة: طلبات وأصناف وأقسام. */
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
function saveCart() { localStorage.setItem('wasaya_cart', JSON.stringify(cart)); renderCartBar(); }
function addToCart(product, qty = 1, optionIds = [], notes = '') {
  const it = { product_id: product.id, qty, option_ids: optionIds, notes };
  const found = cart.find(x => cartKey(x) === cartKey(it));
  if (found) found.qty = Math.min(99, found.qty + qty); else cart.push(it);
  saveCart();
  toast('اتضاف «' + product.name + '» للسلة');
  renderMenuCounts();
}
function linePrice(it) {
  const p = productById(it.product_id);
  if (!p) return 0;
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
function renderCartBar() {
  const bar = $('#floating-cart');
  if (!boot || location.hash.startsWith('#/admin')) { bar.hidden = true; return; }
  const t = cartTotals();
  bar.hidden = !t.count;
  if (t.count) bar.innerHTML = `<button class="cart-bar" data-action="open-cart">
    <span>السلة · ${t.count} صنف</span><strong>${money(t.total)}</strong></button>`;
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
  try {
    boot = await api('/api/bootstrap');
  } catch {
    splashError('مش عارفين نحمّل المنيو، اتأكد من النت وحاول تاني');
    return;
  }
  document.title = boot.restaurant.name + ' — المنيو';
  const sn = $('#splash-name'); if (sn) sn.textContent = boot.restaurant.name;
  cart = cart.filter(it => productById(it.product_id));
  route();
  hideSplash();
}
window.addEventListener('hashchange', route);
function route() {
  clearInterval(pollTimer);
  const hash = location.hash || '#/';
  if (boot.needs_setup) return renderSetup();
  if (hash.startsWith('#/admin')) return renderAdmin();
  renderMenuPage();
}

function headerHtml() {
  const r = boot.restaurant;
  return `<div class="wrap head-in">
    <a class="brand" href="#/"><img src="/icon.svg" alt="" width="34" height="34"><span>${esc(r.name)}</span></a>
    <div class="head-meta"><span>${esc(r.hours)}</span>
      <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>
      <a class="admin-link" href="#/admin">الإدارة</a></div>
  </div>`;
}
function renderMenuPage() {
  $('#header').innerHTML = headerHtml();
  $('#footer').innerHTML = `<div class="wrap foot">${esc(boot.restaurant.name)} · ${esc(boot.restaurant.hours)} ·
    <a href="https://wa.me/${waNumber(boot.restaurant.whatsapp)}" target="_blank" rel="noopener">واتساب المحل</a></div>`;
  $('#app').innerHTML = `<div class="wrap">
    <div class="hero"><h1>منيو ${esc(boot.restaurant.name)}</h1>
      <p>اختار أكلك واطلب، والطلب هيوصلك للمحل على واتساب.</p>
      <input id="search" class="search" type="search" placeholder="دوّر على صنف…" value="${esc(searchText)}" aria-label="بحث في المنيو">
    </div>
    <nav class="chips" id="chips"></nav>
    <div id="menu-sections"></div>
  </div>`;
  $('#search').addEventListener('input', e => { searchText = e.target.value.trim(); renderSections(); });
  renderChips();
  renderSections();
  renderCartBar();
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
    return `<section class="cat-sec" id="cat-${esc(c.id)}"><h2>${esc(c.icon || '')} ${esc(c.name)}</h2>
      <div class="grid">${items.map(cardHtml).join('')}</div></section>`;
  }).join('');
  $('#menu-sections').innerHTML = html || '<p class="empty">مفيش أصناف مطابقة لبحثك.</p>';
  bindCards();
}
function qtyInCart(productId) { return cart.filter(i => i.product_id === productId).reduce((s, i) => s + i.qty, 0); }
function cardHtml(p) {
  const q = qtyInCart(p.id);
  return `<article class="card">
    ${p.image ? `<img class="card-img" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : ''}
    <div class="card-body">
      <h3>${esc(p.name)}</h3>
      ${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
      <div class="card-foot"><strong>${money(p.price)}</strong>
        ${q ? `<span class="counter"><button data-dec="${esc(p.id)}" aria-label="تقليل">−</button><b>${q}</b><button data-add="${esc(p.id)}" aria-label="زيادة">+</button></span>`
            : `<button class="btn small" data-add="${esc(p.id)}">أضف</button>`}
      </div>
    </div></article>`;
}
function renderMenuCounts() { if ($('#menu-sections')) renderSections(); }
function bindCards() {
  $$('[data-add]').forEach(b => b.onclick = () => {
    const p = productById(b.dataset.add);
    if (p.options.length) openProduct(p); else addToCart(p);
  });
  $$('[data-dec]').forEach(b => b.onclick = () => {
    const idx = [...cart].reverse().findIndex(i => i.product_id === b.dataset.dec);
    if (idx < 0) return;
    const real = cart.length - 1 - idx;
    cart[real].qty--;
    if (cart[real].qty < 1) cart.splice(real, 1);
    saveCart(); renderMenuCounts();
  });
}
function closeModal() { $('#modal-root').innerHTML = ''; document.body.classList.remove('locked'); }
function openModal(html) {
  $('#modal-root').innerHTML = `<div class="overlay" data-close><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('locked');
  $('.overlay').addEventListener('click', e => { if (e.target.dataset.close !== undefined && e.target.classList.contains('overlay')) closeModal(); });
  $$('[data-close-btn]').forEach(b => b.onclick = closeModal);
}
function openProduct(p) {
  const sizes = p.options.filter(o => o.kind === 'size');
  const extras = p.options.filter(o => o.kind !== 'size');
  let qty = 1;
  openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button>
    ${p.image ? `<img class="sheet-img" src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.remove()">` : ''}
    <h3>${esc(p.name)}</h3>${p.desc ? `<p class="muted">${esc(p.desc)}</p>` : ''}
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
  $('#p-add').onclick = () => {
    const ids = [];
    const size = $('input[name=size]:checked'); if (size) ids.push(size.value);
    $$('input[name=extra]:checked').forEach(x => ids.push(x.value));
    addToCart(p, qty, ids, $('#p-note').value.trim());
    closeModal();
  };
}
function openCart() {
  if (!cart.length) return toast('السلة فاضية');
  const t = cartTotals();
  openModal(`<button class="x" data-close-btn aria-label="إغلاق">×</button>
    <h3>طلبك</h3>
    <div class="cart-lines">${cart.map((it, i) => {
      const { product: p, unit, total } = linePrice(it);
      const opts = it.option_ids.map(id => p.options.find(o => o.id === id)?.name_ar).filter(Boolean).join('، ');
      return `<div class="cart-line">
        <div class="grow"><b>${esc(p.name)}</b>${opts ? `<small>${esc(opts)}</small>` : ''}
        ${it.notes ? `<small>${esc(it.notes)}</small>` : ''}<small>${money(unit)}</small></div>
        <span class="counter"><button data-cart-dec="${i}">−</button><b>${it.qty}</b><button data-cart-inc="${i}">+</button></span>
        <strong>${money(total)}</strong></div>`;
    }).join('')}</div>
    <div class="totals">
      <div><span>إجمالي الأصناف</span><b>${money(t.subtotal)}</b></div>
      <div><span>التوصيل</span><b>${money(t.delivery)}</b></div>
      <div class="grand"><span>الإجمالي</span><b>${money(t.total)}</b></div>
    </div>
    <form id="order-form">
      <label class="field">الاسم<input name="customer_name" required value="${esc(customer.name || '')}" autocomplete="name"></label>
      <label class="field">رقم الهاتف<input name="phone" required inputmode="tel" value="${esc(customer.phone || '')}" autocomplete="tel" placeholder="01xxxxxxxxx"></label>
      <label class="field">العنوان<textarea name="address" required rows="2">${esc(customer.address || '')}</textarea></label>
      <label class="field">ملاحظات<textarea name="notes" rows="2" placeholder="أي حاجة تحب تقولها للمحل"></textarea></label>
      <p class="form-error" id="order-error" hidden></p>
      <button class="btn wa grow" id="order-submit" type="submit">اطلب على واتساب</button>
      <p class="muted center">الطلب هيتسجل عند المحل، وواتساب هيفتح برسالة جاهزة تبعتها.</p>
    </form>`);
  $$('[data-cart-inc]').forEach(b => b.onclick = () => { cart[+b.dataset.cartInc].qty++; saveCart(); openCart(); renderMenuCounts(); });
  $$('[data-cart-dec]').forEach(b => b.onclick = () => {
    const i = +b.dataset.cartDec; cart[i].qty--;
    if (cart[i].qty < 1) cart.splice(i, 1);
    saveCart(); renderMenuCounts();
    if (cart.length) openCart(); else closeModal();
  });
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
      cart = []; saveCart(); renderMenuCounts();
      openModal(`<h3>تم تسجيل طلبك ✅</h3>
        <p>رقم الطلب: <b>${esc(out.order.code)}</b></p>
        <p class="muted">كمّل إرسال الرسالة على واتساب عشان المحل يؤكد الطلب.</p>
        <a class="btn wa grow center" href="${esc(out.whatsapp_url)}" target="_blank" rel="noopener">افتح واتساب وابعت الطلب</a>
        <button class="btn ghost grow" data-close-btn>تمام</button>`);
      window.open(out.whatsapp_url, '_blank');
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
      btn.disabled = false; btn.textContent = 'اطلب على واتساب';
    }
  };
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-action="open-cart"]')) openCart();
});

/* ---------------- الإدارة ---------------- */
function renderSetup() {
  $('#header').innerHTML = ''; $('#footer').innerHTML = ''; $('#floating-cart').hidden = true;
  $('#app').innerHTML = `<div class="wrap narrow"><div class="panel">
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
    <div class="head-meta"><a href="#/">المنيو</a>${boot.admin ? '<button class="link-btn" id="logout">خروج</button>' : ''}</div></div>`;
  $('#footer').innerHTML = '';
  if (!boot.admin) {
    $('#app').innerHTML = `<div class="wrap narrow"><div class="panel">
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
      <article class="row-card">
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
      return `<article class="row-card ${p.is_available ? '' : 'dim'}">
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
      <article class="row-card ${c.is_active ? '' : 'dim'}">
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
