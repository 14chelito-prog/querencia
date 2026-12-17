// =====================================================================
//  QUERENCIA · Acceso: inicio de sesión con usuario y PIN, "Tengo un código",
//  compra por QR o tarjeta, seguimiento del pedido, "Mi cuenta" y avisos.
//  El contenido de los juegos lo entrega la base de datos solo a cuentas con acceso vigente.
// =====================================================================
import * as Cloud from './cloud.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vib = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { } };
const TOKEN_KEY = 'querencia2_token', CACHE_KEY = 'querencia2_content', ORDERS_KEY = 'querencia2_orders';
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } }, del: (k) => { try { localStorage.removeItem(k); } catch { } } };
const readJSON = (k, d) => { try { return JSON.parse(ls.get(k)) ?? d; } catch { return d; } };

// Datos de versiones anteriores (cuentas guardadas solo en el navegador): ya no se usan.
ls.del('querencia2_users'); ls.del('querencia2_session');

let token = ls.get(TOKEN_KEY);
let ME = null, resolveStart = null;

export const fmtDate = (iso) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
const daysLeft = (iso) => Math.ceil((new Date(iso) - Date.now()) / 864e5);
const money = (n, cur) => `${esc(cur || '')} ${Number(n || 0).toLocaleString('es', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`.trim();
export const planLabel = (p) => p === 'total' ? 'Acceso total' : p === 'basico' ? 'Acceso básico (sin nivel +18)' : 'Sin plan';
export const accessText = (m) => !m?.plan ? 'Sin acceso' : !m.access_until ? 'Sin vencimiento' : daysLeft(m.access_until) < 1 ? 'Vencido' : `Hasta el ${fmtDate(m.access_until)} (${daysLeft(m.access_until) === 1 ? 'queda 1 día' : `quedan ${daysLeft(m.access_until)} días`})`;
const isAdmin = (m) => m && (m.role === 'admin' || m.role === 'superadmin');

// Une el contenido base con el del nivel +18 (listas se suman, objetos se combinan).
function merge(a, b) {
  if (b === undefined || b === null) return a;
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (a && b && typeof a === 'object' && typeof b === 'object') { const o = { ...a }; for (const k of Object.keys(b)) o[k] = k in a ? merge(a[k], b[k]) : b[k]; return o; }
  return b;
}

// Formato de código: QRN-XXXX-XXXX-XXXX
function fmtCode(v) {
  let s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.startsWith('QRN')) s = s.slice(3);
  s = s.slice(0, 12);
  return s ? 'QRN-' + s.match(/.{1,4}/g).join('-') : '';
}
const onlyDigits = (el) => el.addEventListener('input', () => { const v = el.value.replace(/\D/g, '').slice(0, 8); if (v !== el.value) el.value = v; });
const codeInput = (el) => el.addEventListener('input', () => { const v = fmtCode(el.value); if (v !== el.value) el.value = v; });

const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const pinField = (id, label, ac, ph = '4 a 8 números') => `<div class="field"><label for="${id}">${label}</label><div class="pass-wrap">
  <input class="input pin" id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="${ac}" placeholder="${ph}" required>
  <button type="button" class="pass-eye" data-eye="${id}" aria-label="Mostrar PIN">${EYE}</button></div></div>`;
const userField = (ac) => `<div class="field"><label for="aUser">Usuario</label><input class="input" id="aUser" autocomplete="${ac}" autocapitalize="none" spellcheck="false" maxlength="24" placeholder="Ej.: anayluis" required></div>`;
const backBtn = (to, label = 'Volver') => `<button type="button" class="auth-back" data-go="${to}">${BACK}<span>${label}</span></button>`;

// =====================================================================
//  "Host": un lugar donde se muestran las vistas (la pantalla de acceso o una hoja dentro de la app)
// =====================================================================
function makeHost(root, { home, logged, onDone, close }) {
  const h = {
    root, home, logged, close,
    go(view, opts = {}) {
      if (view === 'home') view = h.home;
      if (view === 'close') return h.close && h.close();
      root.innerHTML = ''; root.scrollTop = 0; (root.closest('.auth-panel') || root).scrollTop = 0;
      VIEWS[view](h, opts);
      $$('[data-go]', root).forEach(b => b.addEventListener('click', () => h.go(b.dataset.go)));
      $$('[data-eye]', root).forEach(b => b.addEventListener('click', () => {
        const ins = $$('.pin', root), show = ins[0]?.type === 'password';
        ins.forEach(i => i.type = show ? 'text' : 'password'); $$('[data-eye]', root).forEach(x => { x.classList.toggle('on', show); x.setAttribute('aria-label', show ? 'Ocultar PIN' : 'Mostrar PIN'); });
      }));
      $$('.pin', root).forEach(onlyDigits);
      const first = $('input:not([type=file])', root);
      if (first && matchMedia('(min-width: 761px)').matches) setTimeout(() => first.focus(), 60);
    },
    done: onDone,
  };
  return h;
}
function fail(root, msg) {
  const err = $('.auth-err', root); if (err) err.textContent = msg;
  const f = $('form', root) || root; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); vib([40, 40, 40]);
}
async function busy(btn, text, fn) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = text;
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = t; }
}

const VIEWS = {
  // ------------------------------------------------------------- Iniciar sesión
  login(h, { msg = '' } = {}) {
    h.root.innerHTML = `<h1 id="authTitle">Bienvenidos</h1>
      <p class="muted auth-sub">Entren con su usuario y su PIN para seguir con su nivel, su racha y sus citas.</p>
      <form id="fLogin" novalidate>${userField('username')}${pinField('aPin', 'PIN', 'current-password', 'Su PIN de 4 a 8 números')}
        <p class="auth-err" role="alert">${esc(msg)}</p>
        <button class="btn btn-coral btn-lg btn-block" type="submit">Entrar</button></form>
      <div class="auth-or"><span>¿Aún no tienen cuenta?</span></div>
      <div class="auth-alt"><button type="button" class="btn btn-plum btn-block" data-go="code">Tengo un código</button>
        <button type="button" class="btn btn-plum-outline btn-block" data-go="buy">Comprar acceso</button></div>
      <p class="auth-note"><button type="button" class="mini-link" data-go="track">Ya compré: consultar mi pedido</button></p>`;
    const f = $('#fLogin', h.root);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const u = $('#aUser', f).value.trim().toLowerCase(), p = $('#aPin', f).value;
      if (!/^[a-z0-9._-]{3,24}$/.test(u)) return fail(h.root, 'Escriban su usuario (de 3 a 24 letras o números).');
      if (!/^\d{4,8}$/.test(p)) return fail(h.root, 'El PIN tiene de 4 a 8 números.');
      const r = await busy($('button[type=submit]', f), 'Entrando…', () => Cloud.login(u, p));
      if (!r.ok || !r.token) { $('#aPin', f).value = ''; return fail(h.root, Cloud.errorText(r)); }
      setToken(r.token); h.done(r);
    };
  },

  // ------------------------------------------------------------- Tengo un código (crear cuenta)
  code(h, { code = '' } = {}) {
    h.root.innerHTML = `${backBtn('home')}<h1 id="authTitle">Tengo un código</h1>
      <p class="muted auth-sub">Escriban el código que recibieron y creen su cuenta. Una sola cuenta para los dos.</p>
      <form id="fCode" novalidate>
        <div class="field"><label for="aCode">Código</label><input class="input code-in" id="aCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="18" placeholder="QRN-XXXX-XXXX-XXXX" value="${esc(code)}" required></div>
        ${userField('username')}${pinField('aPin', 'Creen un PIN', 'new-password')}${pinField('aPin2', 'Repitan el PIN', 'new-password', 'Escríbanlo otra vez')}
        <p class="auth-err" role="alert"></p>
        <button class="btn btn-coral btn-lg btn-block" type="submit">Crear cuenta y entrar</button></form>
      <p class="auth-note">¿Ya tienen cuenta? Inicien sesión y canjeen el código en <b>Mi cuenta</b>.</p>`;
    const f = $('#fCode', h.root); codeInput($('#aCode', f));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const c = fmtCode($('#aCode', f).value), u = $('#aUser', f).value.trim().toLowerCase(), p = $('#aPin', f).value;
      if (c.length !== 18) return fail(h.root, 'El código tiene 12 letras y números (QRN-XXXX-XXXX-XXXX).');
      if (!/^[a-z0-9._-]{3,24}$/.test(u)) return fail(h.root, 'El usuario debe tener de 3 a 24 letras o números, sin espacios.');
      if (!/^\d{4,8}$/.test(p)) return fail(h.root, 'El PIN debe tener de 4 a 8 números.');
      if (/^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p)) return fail(h.root, 'Ese PIN es muy fácil de adivinar. Elijan otro.');
      if (p !== $('#aPin2', f).value) return fail(h.root, 'Los PIN no coinciden.');
      const r = await busy($('button[type=submit]', f), 'Creando cuenta…', () => Cloud.registerCode(c, u, p));
      if (!r.ok || !r.token) return fail(h.root, Cloud.errorText(r));
      setToken(r.token); h.done(r);
    };
  },

  // ------------------------------------------------------------- Canjear un código con la cuenta abierta
  redeem(h, { code = '', title } = {}) {
    h.root.innerHTML = `${backBtn('home')}<h1 id="authTitle">${esc(title || 'Canjear un código')}</h1>
      <p class="muted auth-sub">El código se suma a su cuenta: si ya tienen acceso, se extiende; si es de acceso total, desbloquea el nivel +18.</p>
      <form id="fRedeem" novalidate>
        <div class="field"><label for="aCode">Código</label><input class="input code-in" id="aCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="18" placeholder="QRN-XXXX-XXXX-XXXX" value="${esc(code)}" required></div>
        <p class="auth-err" role="alert"></p>
        <button class="btn btn-coral btn-lg btn-block" type="submit">Canjear</button></form>`;
    const f = $('#fRedeem', h.root); codeInput($('#aCode', f));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const c = fmtCode($('#aCode', f).value);
      if (c.length !== 18) return fail(h.root, 'El código tiene 12 letras y números (QRN-XXXX-XXXX-XXXX).');
      const r = await busy($('button[type=submit]', f), 'Canjeando…', () => Cloud.redeem(token, c));
      if (r.error === 'sesion') return sessionEnded();
      if (!r.ok) return fail(h.root, Cloud.errorText(r));
      h.root.innerHTML = `<h1>Código canjeado</h1><div class="panel ok-panel"><b>${esc(planLabel(r.me.plan))}</b><p class="muted">${esc(accessText(r.me))}</p></div>
        <div class="sp"></div><button class="btn btn-coral btn-lg btn-block" id="goOn">Continuar</button>`;
      $('#goOn', h.root).onclick = () => { clearCache(); location.reload(); };
    };
  },

  // ------------------------------------------------------------- Comprar
  async buy(h, opts = {}) {
    h.root.innerHTML = `${backBtn('home')}<h1 id="authTitle">Comprar acceso</h1><p class="muted auth-sub">Cargando planes…</p>`;
    const info = await Cloud.publicInfo();
    if (!info.ok) { h.root.innerHTML = `${backBtn('home')}<h1>Comprar acceso</h1><p class="auth-err">${esc(Cloud.errorText(info))}</p><button class="btn btn-coral btn-block" data-go="buy">Reintentar</button>`; return; }
    if (info.sales_open === false) { h.root.innerHTML = `${backBtn('home')}<h1>Comprar acceso</h1><p class="muted auth-sub">Por ahora no hay ventas. Vuelvan más tarde.</p>`; return; }
    const plans = Array.isArray(info.plans) ? info.plans : [], cur = info.currency || '';
    const st = { plan: opts.plan || null, method: null };
    const hasQR = typeof info.qr_image === 'string' && info.qr_image.startsWith('data:image/');
    const hasCard = typeof info.card_link === 'string' && /^https:\/\//.test(info.card_link);
    const steps = (n) => `<ol class="buy-steps">${['Plan', 'Pago', 'Comprobante'].map((s, i) => `<li class="${i < n ? 'done' : i === n ? 'on' : ''}"><i>${i + 1}</i>${s}</li>`).join('')}</ol>`;
    const P = () => plans.find(p => p.id === st.plan);
    const dur = (p) => p.days ? (p.days === 1 ? '1 día' : `${p.days} días`) : 'De por vida';

    const step1 = () => {
      h.root.innerHTML = `${backBtn('home')}<h1 id="authTitle">Comprar acceso</h1>
        <p class="muted auth-sub">Elijan un plan, paguen por QR o con tarjeta y reciban su código para crear la cuenta.</p>${steps(0)}
        <div class="plans">${plans.map(p => `<button type="button" class="plan-card ${p.id === st.plan ? 'on' : ''}" data-p="${esc(p.id)}">
          <span class="plan-top"><b>${esc(p.name)}</b><span class="price">${money(p.price, cur)}</span></span>
          <small>${esc(p.desc || '')}</small><em>${esc(planLabel(p.plan))} · ${esc(dur(p))}</em></button>`).join('') || '<p class="muted">Aún no hay planes configurados.</p>'}</div>
        <p class="auth-err" role="alert"></p><button class="btn btn-coral btn-lg btn-block" id="next1">Continuar</button>`;
      $$('.plan-card', h.root).forEach(b => b.onclick = () => { st.plan = b.dataset.p; $$('.plan-card', h.root).forEach(x => x.classList.toggle('on', x === b)); });
      $$('[data-go]', h.root).forEach(b => b.onclick = () => h.go(b.dataset.go));
      $('#next1', h.root).onclick = () => P() ? step2() : fail(h.root, 'Elijan un plan.');
    };
    const step2 = () => {
      const p = P();
      if (!st.method) st.method = hasQR ? 'qr' : hasCard ? 'tarjeta' : null;
      h.root.innerHTML = `<button type="button" class="auth-back" id="b2">${BACK}<span>Cambiar plan</span></button><h1 id="authTitle">${esc(p.name)} · ${money(p.price, cur)}</h1>${steps(1)}
        <div class="seg pay-seg" role="tablist"><button type="button" data-m="qr" ${hasQR ? '' : 'disabled'}>Pago con QR</button><button type="button" data-m="tarjeta" ${hasCard ? '' : 'disabled'}>Tarjeta de banco</button></div>
        <div class="pay-box" id="payBox"></div>
        <p class="auth-err" role="alert"></p><button class="btn btn-coral btn-lg btn-block" id="next2">Ya pagué: enviar comprobante</button>`;
      const paint = () => {
        $$('.pay-seg button', h.root).forEach(b => b.classList.toggle('on', b.dataset.m === st.method));
        const box = $('#payBox', h.root);
        if (st.method === 'qr') box.innerHTML = `<div class="qr-wrap"><img class="qr-img" src="${esc(info.qr_image)}" alt="Código QR para pagar"></div>
          <p class="pay-amount">Monto a pagar: <b>${money(p.price, cur)}</b></p>
          <p class="muted pay-note">${esc(info.qr_text || 'Escaneen el QR desde la app de su banco, paguen el monto exacto y guarden el comprobante.')}</p>`;
        else if (st.method === 'tarjeta') box.innerHTML = `<p class="pay-amount">Monto a pagar: <b>${money(p.price, cur)}</b></p>
          <p class="muted pay-note">${esc(info.card_text || 'Paguen con una tarjeta de débito o crédito habilitada para compras por internet. Al terminar, guarden el número de la operación.')}</p>
          <a class="btn btn-plum btn-block" href="${esc(info.card_link)}" target="_blank" rel="noopener noreferrer">Pagar con tarjeta</a>
          <p class="muted pay-note small">Se abre la página segura de pago en otra pestaña. Querencia nunca ve ni guarda los datos de su tarjeta.</p>`;
        else box.innerHTML = '<p class="muted">Aún no hay formas de pago configuradas. Escriban a quien administra la página.</p>';
      };
      $$('.pay-seg button', h.root).forEach(b => b.onclick = () => { if (!b.disabled) { st.method = b.dataset.m; paint(); } });
      $('#b2', h.root).onclick = step1;
      $('#next2', h.root).onclick = () => st.method ? step3() : fail(h.root, 'Elijan cómo van a pagar.');
      paint();
    };
    const step3 = () => {
      const p = P(); let receipt = '';
      h.root.innerHTML = `<button type="button" class="auth-back" id="b3">${BACK}<span>Volver al pago</span></button><h1 id="authTitle">Enviar comprobante</h1>${steps(2)}
        <form id="fOrder" novalidate>
          <div class="field"><label for="oName">Su nombre</label><input class="input" id="oName" maxlength="60" autocomplete="name" required></div>
          <div class="field"><label for="oContact">WhatsApp o correo (para avisarles)</label><input class="input" id="oContact" maxlength="60" autocomplete="tel" required></div>
          <div class="field"><label for="oRef">Número de operación o transacción</label><input class="input" id="oRef" maxlength="80" autocomplete="off" placeholder="Aparece en el comprobante"></div>
          <div class="field"><label for="oFile">Foto del comprobante</label>
            <label class="file-drop" id="oDrop"><input type="file" id="oFile" accept="image/jpeg,image/png,image/webp,image/heic,image/*"><span id="oFileTxt">Elegir foto o captura</span></label>
            <img class="receipt-prev" id="oPrev" alt="Vista previa del comprobante" hidden></div>
          <p class="muted pay-note small">Pagaron <b>${money(p.price, cur)}</b> por <b>${esc(p.name)}</b> con ${st.method === 'qr' ? 'QR' : 'tarjeta'}. Revisaremos el pago y les daremos su código.</p>
          <p class="auth-err" role="alert"></p>
          <button class="btn btn-coral btn-lg btn-block" type="submit">Enviar pedido</button></form>`;
      $('#b3', h.root).onclick = step2;
      $('#oFile', h.root).onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        $('#oFileTxt', h.root).textContent = 'Procesando…';
        try { receipt = await compress(file); $('#oPrev', h.root).src = receipt; $('#oPrev', h.root).hidden = false; $('#oFileTxt', h.root).textContent = 'Cambiar foto'; }
        catch { receipt = ''; $('#oFileTxt', h.root).textContent = 'Elegir foto o captura'; fail(h.root, 'No se pudo leer esa imagen. Prueben con una captura de pantalla.'); }
      };
      const f = $('#fOrder', h.root);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const o = { plan: p.id, method: st.method, name: $('#oName', f).value.trim(), contact: $('#oContact', f).value.trim(), reference: $('#oRef', f).value.trim(), receipt };
        if (o.name.length < 2) return fail(h.root, 'Escriban su nombre.');
        if (o.contact.length < 5) return fail(h.root, 'Escriban un WhatsApp o correo para avisarles.');
        if (!o.reference && !o.receipt) return fail(h.root, 'Escriban el número de operación o suban la foto del comprobante.');
        const r = await busy($('button[type=submit]', f), 'Enviando…', () => Cloud.orderCreate(o));
        if (!r.ok) return fail(h.root, Cloud.errorText(r));
        const list = readJSON(ORDERS_KEY, []).filter(x => x.order !== r.order);
        list.unshift({ order: r.order, key: r.key, plan: p.name, at: Date.now() }); ls.set(ORDERS_KEY, JSON.stringify(list.slice(0, 10)));
        done(r, p);
      };
    };
    const done = (r, p) => {
      const wa = String(info.whatsapp || '').replace(/\D/g, '');
      h.root.innerHTML = `<h1 id="authTitle">Pedido enviado</h1>
        <p class="muted auth-sub">Revisaremos su pago y les daremos su código. Puede tardar unos minutos u horas.</p>
        <div class="order-box"><div><span>Número de pedido</span><b id="oNum">${esc(r.order)}</b></div><div><span>Clave de seguimiento</span><b id="oKey">${esc(r.key)}</b></div></div>
        <p class="muted pay-note small">Guarden estos dos datos (por ejemplo, con una captura de pantalla). También quedan guardados en este dispositivo.</p>
        ${wa ? `<a class="btn btn-plum btn-block" target="_blank" rel="noopener noreferrer" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hola, hice el pedido ${r.order} (${p.name}) en Querencia.`)}">Avisar por WhatsApp</a><div class="sp-s"></div>` : ''}
        <button class="btn btn-coral btn-lg btn-block" id="goTrack">Ver el estado del pedido</button>`;
      $('#goTrack', h.root).onclick = () => h.go('track', { order: r.order, key: r.key, auto: true });
    };
    if (st.plan && P()) step2(); else step1();
  },

  // ------------------------------------------------------------- Consultar un pedido
  track(h, { order = '', key = '', auto = false } = {}) {
    const saved = readJSON(ORDERS_KEY, []);
    h.root.innerHTML = `${backBtn('home')}<h1 id="authTitle">Consultar mi pedido</h1>
      <p class="muted auth-sub">Cuando aprobemos su pago, aquí aparecerá su código.</p>
      ${saved.length ? `<div class="saved-orders">${saved.map(s => `<button type="button" class="chip-btn" data-o="${esc(s.order)}" data-k="${esc(s.key)}">Pedido ${esc(s.order)}<small>${esc(s.plan || '')}</small></button>`).join('')}</div>` : ''}
      <form id="fTrack" novalidate>
        <div class="field"><label for="tOrder">Número de pedido</label><input class="input mono" id="tOrder" maxlength="12" autocapitalize="characters" autocomplete="off" value="${esc(order)}" required></div>
        <div class="field"><label for="tKey">Clave de seguimiento</label><input class="input mono" id="tKey" maxlength="40" autocapitalize="none" autocomplete="off" spellcheck="false" value="${esc(key)}" required></div>
        <p class="auth-err" role="alert"></p>
        <button class="btn btn-coral btn-lg btn-block" type="submit">Consultar</button></form>
      <div id="tRes"></div>`;
    const f = $('#fTrack', h.root);
    $$('[data-o]', h.root).forEach(b => b.onclick = () => { $('#tOrder', f).value = b.dataset.o; $('#tKey', f).value = b.dataset.k; f.requestSubmit(); });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const o = $('#tOrder', f).value.trim(), k = $('#tKey', f).value.trim();
      if (!o || !k) return fail(h.root, 'Escriban el número de pedido y la clave.');
      $('.auth-err', h.root).textContent = '';
      const r = await busy($('button[type=submit]', f), 'Consultando…', () => Cloud.orderStatus(o, k));
      const res = $('#tRes', h.root);
      if (!r.ok) { res.innerHTML = ''; return fail(h.root, Cloud.errorText(r)); }
      const head = `<p class="muted small">Pedido ${esc(r.order)} · ${esc(r.plan_name)} · ${money(r.amount, r.currency)} · ${esc(fmtDate(r.created_at))}</p>`;
      if (r.status === 'aprobado' && r.code) {
        res.innerHTML = `<div class="status-card ok">${head}<span class="status-tag">Pago aprobado</span><p>Su código:</p><b class="big-code" id="tCode">${esc(r.code)}</b>
          <button type="button" class="mini-link" id="tCopy">Copiar código</button>${r.note ? `<p class="small">${esc(r.note)}</p>` : ''}</div>
          <button class="btn btn-coral btn-lg btn-block" id="tUse">${h.logged ? 'Canjear este código' : 'Crear mi cuenta con este código'}</button>
          ${h.logged ? '' : '<p class="auth-note">¿Ya tienen cuenta? Inicien sesión y canjéenlo en <b>Mi cuenta</b>.</p>'}`;
        $('#tCopy', res).onclick = () => navigator.clipboard?.writeText(r.code).then(() => { $('#tCopy', res).textContent = 'Copiado'; }).catch(() => { });
        $('#tUse', res).onclick = () => h.go(h.logged ? 'redeem' : 'code', { code: r.code });
      } else if (r.status === 'rechazado') {
        res.innerHTML = `<div class="status-card bad">${head}<span class="status-tag">Pedido rechazado</span><p>${esc(r.note || 'No pudimos confirmar el pago. Escriban a quien administra la página.')}</p></div>`;
      } else {
        res.innerHTML = `<div class="status-card">${head}<span class="status-tag">En revisión</span><p>Estamos revisando su pago. Vuelvan a consultar en un rato.</p></div>`;
      }
      res.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    if (auto && order && key) f.requestSubmit();
  },

  // ------------------------------------------------------------- Cuenta sin acceso vigente
  expired(h) {
    const never = !ME?.plan;
    h.root.innerHTML = `<h1 id="authTitle">${never ? 'Aún no tienen acceso' : 'Su acceso terminó'}</h1>
      <p class="muted auth-sub">Hola, <b>${esc(ME?.username)}</b>. ${never ? 'Para empezar a jugar' : 'Su progreso sigue guardado. Para seguir jugando'}, canjeen un código o compren un plan.</p>
      <form id="fRedeem" novalidate>
        <div class="field"><label for="aCode">Código</label><input class="input code-in" id="aCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="18" placeholder="QRN-XXXX-XXXX-XXXX" required></div>
        <p class="auth-err" role="alert"></p><button class="btn btn-coral btn-lg btn-block" type="submit">Canjear código</button></form>
      <div class="auth-or"><span>o</span></div>
      <div class="auth-alt"><button type="button" class="btn btn-plum btn-block" data-go="buy">Comprar acceso</button>
        <button type="button" class="btn btn-plum-outline btn-block" data-go="track">Consultar mi pedido</button></div>
      <p class="auth-note"><button type="button" class="mini-link" id="xOut">Cerrar sesión</button></p>`;
    const f = $('#fRedeem', h.root); codeInput($('#aCode', f));
    $('#xOut', h.root).onclick = () => logout();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const c = fmtCode($('#aCode', f).value);
      if (c.length !== 18) return fail(h.root, 'El código tiene 12 letras y números (QRN-XXXX-XXXX-XXXX).');
      const r = await busy($('button[type=submit]', f), 'Canjeando…', () => Cloud.redeem(token, c));
      if (r.error === 'sesion') return sessionEnded();
      if (!r.ok) return fail(h.root, Cloud.errorText(r));
      h.done(null);
    };
  },

  // ------------------------------------------------------------- Sin conexión y sin copia guardada
  offline(h, { msg } = {}) {
    h.root.innerHTML = `<h1 id="authTitle">Sin conexión</h1><p class="muted auth-sub">${esc(msg || 'No pudimos comprobar su cuenta. Revisen su internet.')}</p>
      <button class="btn btn-coral btn-lg btn-block" id="retry">Reintentar</button>
      <p class="auth-note"><button type="button" class="mini-link" id="xOut">Cerrar sesión</button></p>`;
    $('#retry', h.root).onclick = () => h.done(null);
    $('#xOut', h.root).onclick = () => logout();
  },

  // ------------------------------------------------------------- Cambiar PIN (dentro de la app)
  pin(h) {
    const adm = isAdmin(ME);
    h.root.innerHTML = `<h1 id="authTitle">Cambiar PIN</h1>
      <p class="muted auth-sub">${adm ? 'Las cuentas de administración necesitan un PIN de al menos 6 números.' : 'Elijan un PIN de 4 a 8 números que no sea fácil de adivinar.'} Se cerrarán las sesiones abiertas en otros dispositivos.</p>
      <form id="fPin" novalidate>${pinField('pOld', 'PIN actual', 'current-password', 'Su PIN de ahora')}${pinField('pNew', 'PIN nuevo', 'new-password', adm ? '6 a 8 números' : '4 a 8 números')}${pinField('pNew2', 'Repetir PIN nuevo', 'new-password', 'Escríbanlo otra vez')}
        <p class="auth-err" role="alert"></p><button class="btn btn-coral btn-lg btn-block" type="submit">Guardar PIN</button></form>`;
    const f = $('#fPin', h.root);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const a = $('#pOld', f).value, b = $('#pNew', f).value;
      if (!/^\d{4,8}$/.test(b) || (adm && b.length < 6)) return fail(h.root, adm ? 'El PIN nuevo debe tener de 6 a 8 números.' : 'El PIN nuevo debe tener de 4 a 8 números.');
      if (/^(\d)\1+$/.test(b) || '0123456789'.includes(b) || '9876543210'.includes(b)) return fail(h.root, 'Ese PIN es muy fácil de adivinar. Elijan otro.');
      if (b !== $('#pNew2', f).value) return fail(h.root, 'Los PIN nuevos no coinciden.');
      if (a === b) return fail(h.root, 'El PIN nuevo debe ser distinto del actual.');
      const r = await busy($('button[type=submit]', f), 'Guardando…', () => Cloud.changePin(token, a, b));
      if (r.error === 'sesion') return sessionEnded();
      if (!r.ok) return fail(h.root, Cloud.errorText(r));
      ME.default_pin = false; updateCacheMe();
      h.root.innerHTML = `<h1>PIN cambiado</h1><p class="muted auth-sub">Úsenlo la próxima vez que inicien sesión.</p><button class="btn btn-coral btn-lg btn-block" data-go="close">Listo</button>`;
    };
  },

  // ------------------------------------------------------------- Falta configurar la base de datos
  setup(h) {
    h.root.innerHTML = `<h1 id="authTitle">Falta conectar la base de datos</h1>
      <p class="muted auth-sub">Esta página necesita su base de datos para iniciar sesión, canjear códigos y recibir compras.</p>
      <div class="panel"><b>Para quien administra la página</b><p class="muted small" style="margin-top:6px">Sigan la guía <b>GUIA_BASE_DE_DATOS.md</b>: creen el proyecto en Supabase, ejecuten <b>supabase/instalar.sql</b> y pongan la dirección y la clave pública en <b>js/config.js</b>.</p></div>`;
  },
};

// Achica la foto del comprobante antes de enviarla (máximo ~500 KB).
async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.decoding = 'async';
    await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
    let max = 1500, out = '';
    for (let i = 0; i < 5; i++) {
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', .72);
      if (out.length < 650000) return out;
      max = Math.round(max * .75);
    }
    throw new Error('grande');
  } finally { URL.revokeObjectURL(url); }
}

// =====================================================================
//  Sesión y contenido
// =====================================================================
function setToken(t) { token = t; ls.set(TOKEN_KEY, t); }
function clearCache() { ls.del(CACHE_KEY); }
function updateCacheMe() { const c = readJSON(CACHE_KEY, null); if (c) { c.me = ME; ls.set(CACHE_KEY, JSON.stringify(c)); } }
export function sessionEnded() {
  ls.del(TOKEN_KEY); clearCache(); sessionStorage.removeItem('q2_x');
  sessionStorage.setItem('q2_expired', '1'); location.reload();
}
export async function logout(beforeLeave) {
  try { beforeLeave && await beforeLeave(); } catch { }
  if (token) await Cloud.logout(token);
  ls.del(TOKEN_KEY); clearCache(); sessionStorage.removeItem('q2_x'); location.reload();
}

function finish(data, offline, instant) {
  ME = data.me;
  const auth = $('#auth');
  if (instant) auth.hidden = true;
  else if (!auth.hidden) { auth.classList.add('out'); setTimeout(() => { auth.hidden = true; }, 450); }
  document.body.classList.remove('lock');
  resolveStart({ user: ME.username, me: ME, token, offline, B: merge(data.base?.B || {}, data.x?.B), X: merge(data.base?.X || {}, data.x?.X) });
}

function validCache() {
  const c = readJSON(CACHE_KEY, null);
  return c && c.base && c.me && c.me.has_access && (!c.me.access_until || new Date(c.me.access_until) > new Date()) ? c : null;
}
// Actualiza la copia guardada por detrás (la app ya abrió con la copia anterior).
async function refreshCache() {
  const r = await Cloud.content(token);
  if (r.ok) {
    const old = readJSON(CACHE_KEY, null);
    ls.set(CACHE_KEY, JSON.stringify({ user: r.me.username, me: r.me, base: r.base, x: r.x || null, at: Date.now() }));
    if (old && (old.me.plan !== r.me.plan || old.me.role !== r.me.role)) location.reload();
    else ME = { ...ME, ...r.me };
  } else if (r.error === 'sesion') sessionEnded();
  else if (r.error === 'sin_acceso') { clearCache(); location.reload(); }
}
// Pide el contenido con la sesión actual y decide qué mostrar.
async function enter(h) {
  const r = await Cloud.content(token);
  if (r.ok) {
    ls.set(CACHE_KEY, JSON.stringify({ user: r.me.username, me: r.me, base: r.base, x: r.x || null, at: Date.now() }));
    return finish(r, false);
  }
  if (r.error === 'sesion') { ls.del(TOKEN_KEY); clearCache(); token = null; h.home = 'login'; return h.go('login', { msg: 'Su sesión terminó. Inicien sesión otra vez.' }); }
  if (r.error === 'sin_acceso') { ME = r.me; clearCache(); h.home = 'expired'; h.logged = true; return h.go('expired'); }
  // Sin conexión: si ya habían entrado antes en este dispositivo, juegan con la copia guardada.
  const c = validCache();
  if (c) return finish(c, true);
  h.home = 'offline'; h.logged = true; h.go('offline', { msg: Cloud.errorText(r) });
}

export function start() {
  return new Promise(res => {
    resolveStart = res;
    const auth = $('#auth'), box = $('#authBox');
    const h = makeHost(box, { home: 'login', logged: !!token, onDone: () => { box.innerHTML = '<p class="muted auth-sub">Entrando…</p>'; enter(h); } });
    if (!Cloud.enabled()) { auth.hidden = false; return h.go('setup'); }
    if (token) {
      // Si hay copia guardada, la app abre al instante y la cuenta se comprueba por detrás.
      const c = validCache();
      if (c) { finish(c, false, true); refreshCache(); return; }
      auth.hidden = false; box.innerHTML = '<p class="muted auth-sub">Entrando…</p>';
      return enter(h);
    }
    auth.hidden = false;
    const msg = sessionStorage.getItem('q2_expired') ? 'Su sesión terminó. Inicien sesión otra vez.' : '';
    sessionStorage.removeItem('q2_expired');
    h.go('login', { msg });
  });
}

// =====================================================================
//  Dentro de la app: hoja flotante, "Mi cuenta", avisos y comprobación periódica
// =====================================================================
export function openSheet(view, opts = {}) {
  closeSheet();
  const ov = document.createElement('div'); ov.className = 'sheet-ov'; ov.id = 'sheet';
  ov.innerHTML = `<div class="acc-sheet" role="dialog" aria-modal="true" aria-labelledby="authTitle"><button class="sheet-x" aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><div class="sheet-body auth-form"></div></div>`;
  document.body.appendChild(ov); document.body.classList.add('lock');
  const h = makeHost($('.sheet-body', ov), { home: view === 'account' ? 'account' : 'close', logged: true, close: closeSheet, onDone: () => location.reload() });
  $('.sheet-x', ov).onclick = closeSheet;
  ov.addEventListener('click', e => { if (e.target === ov) closeSheet(); });
  h.go(view, opts);
  return h;
}
export function closeSheet() {
  const ov = $('#sheet'); if (!ov) return;
  ov.remove(); if ($('#modal')?.hidden !== false && $('#adminOv') === null) document.body.classList.remove('lock');
}
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#sheet')) closeSheet(); });

VIEWS.account = (h) => {
  h.root.innerHTML = `<h1 id="authTitle">Mi cuenta</h1>${accountHTML()}`;
};
// Panel de cuenta (también se muestra dentro de "Jugadores" y "Su progreso")
export function accountHTML(extra = '') {
  const m = ME || {};
  return `<div class="panel acc-panel"><div class="acc-head"><span class="acc-av">${esc((m.username || '?').slice(0, 1).toUpperCase())}</span><div><b>${esc(m.username)}</b>
      <small>${m.role === 'superadmin' ? 'Superadministrador' : m.role === 'admin' ? 'Administrador' : esc(planLabel(m.plan))}</small></div></div>
    <dl class="acc-dl"><dt>Plan</dt><dd>${esc(planLabel(m.plan))}</dd><dt>Acceso</dt><dd>${esc(accessText(m))}</dd></dl>
    ${m.default_pin ? '<p class="acc-warn">Están usando el PIN inicial. Cámbienlo para proteger su cuenta.</p>' : ''}
    ${extra ? `<p class="muted small">${extra}</p>` : ''}
    <div class="acc-acts"><button class="btn btn-coral btn-sm" data-acc="redeem">Canjear código</button><button class="btn btn-plum-outline btn-sm" data-acc="buy">Comprar o renovar</button>
      <button class="btn btn-plum-outline btn-sm" data-acc="pin">Cambiar PIN</button>${isAdmin(m) ? '<button class="btn btn-plum btn-sm" data-acc="admin">Panel de administración</button>' : ''}
      <button class="btn btn-ghost btn-sm" data-logout>Cerrar sesión</button></div></div>`;
}
let adminLoader = null;
export function openAdmin() {
  closeSheet();
  adminLoader = adminLoader || import('./admin.js');
  adminLoader.then(m => m.open({ token, me: ME, sessionEnded, openSheet })).catch(() => { adminLoader = null; });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]'); if (!b || !ME) return;
  const v = b.dataset.acc;
  if (v === 'admin') return openAdmin();
  if ($('#modal') && !$('#modal').hidden) $('#modal [data-close]')?.click();
  openSheet(v);
});

// Avisos: anuncio de la página, PIN inicial y acceso por vencer
export function notices(toast) {
  const m = ME; if (!m) return;
  const ann = typeof m.announcement === 'string' ? m.announcement.trim() : '';
  if (ann && sessionStorage.getItem('q2_ann') !== ann) {
    const bar = document.createElement('div'); bar.className = 'announce'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<p>${esc(ann)}</p><button aria-label="Cerrar aviso">Cerrar</button>`;
    $('button', bar).onclick = () => { sessionStorage.setItem('q2_ann', ann); bar.remove(); };
    document.body.appendChild(bar);
  }
  if (m.default_pin && !sessionStorage.getItem('q2_pinw')) {
    sessionStorage.setItem('q2_pinw', '1');
    setTimeout(() => {
      const h = openSheet('pin');
      $('.auth-sub', h.root).insertAdjacentHTML('beforebegin', '<p class="acc-warn">Están usando el PIN inicial (1234). Cualquiera que lo sepa podría entrar a su cuenta: cámbienlo ahora.</p>');
    }, 900);
  } else if (m.access_until && m.plan) {
    const d = daysLeft(m.access_until);
    if (d <= 5 && d >= 1 && !sessionStorage.getItem('q2_expw')) { sessionStorage.setItem('q2_expw', '1'); toast(`Su acceso vence en ${d === 1 ? '1 día' : d + ' días'}. Renuévenlo en Mi cuenta.`, 5000); }
  }
}

// Comprueba la cuenta de vez en cuando: si se cerró la sesión o terminó el acceso, vuelve a la pantalla de acceso.
export function watch(offline) {
  let last = offline ? 0 : Date.now();
  const check = async () => {
    if (!token || Date.now() - last < 10 * 60e3) return;
    const r = await Cloud.me(token);
    if (r.error === 'red' || r.error === 'servidor') return;
    last = Date.now();
    if (r.error === 'sesion') return sessionEnded();
    if (r.ok && (!r.me.has_access || r.me.plan !== ME.plan || r.me.role !== ME.role)) { clearCache(); location.reload(); return; }
    if (r.ok) { ME = { ...ME, ...r.me }; updateCacheMe(); }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  addEventListener('online', () => { last = 0; check(); });
  setInterval(check, 5 * 60e3);
  if (offline) check();
}
export const getMe = () => ME;
