// =====================================================================
//  QUERENCIA · Panel de administración
//  Solo se carga para cuentas de administración. La base de datos vuelve a comprobar el rol
//  en cada acción: aunque alguien abra este archivo, sin una sesión de administrador no puede hacer nada.
// =====================================================================
import * as Cloud from './cloud.js';
import { fmtDate, planLabel, accessText } from './acceso.js';
import { odo } from './efectos.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDT = (iso) => iso ? new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const money = (n, cur) => `${cur || ''} ${Number(n || 0).toLocaleString('es', { maximumFractionDigits: 2 })}`.trim();
const ROLE = { superadmin: 'Superadmin', admin: 'Admin', user: 'Usuario' };
// Íconos de línea de la barra lateral (en el celular, pestañas abajo)
const IC = {
  resumen: '<rect x="3" y="3" width="7" height="9" rx="1.6"/><rect x="14" y="3" width="7" height="5" rx="1.6"/><rect x="14" y="12" width="7" height="9" rx="1.6"/><rect x="3" y="16" width="7" height="5" rx="1.6"/>',
  usuarios: '<circle cx="9" cy="8" r="3.4"/><path d="M2.6 20c.8-3.6 3.3-5.5 6.4-5.5s5.6 1.9 6.4 5.5"/><path d="M16 4.7a3.4 3.4 0 0 1 0 6.6M18.6 14.9c1.5.8 2.5 2.4 2.9 5.1"/>',
  codigos: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M15 7.5v9" stroke-dasharray="1.6 2.2"/>',
  compras: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
  ajustes: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  registro: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
};
const TABS = [['resumen', 'Resumen'], ['usuarios', 'Usuarios'], ['codigos', 'Códigos'], ['compras', 'Compras'], ['ajustes', 'Ajustes'], ['registro', 'Actividad']];
const ACTION = {
  ingreso: 'Inició sesión', cuenta_bloqueada: 'Cuenta bloqueada por intentos fallidos', registro: 'Creó su cuenta con un código', canje: 'Canjeó un código', canje_fallido: 'Intento de canje fallido',
  cambio_pin: 'Cambió su PIN', pedido_nuevo: 'Nuevo pedido de compra', admin_usuario_crear: 'Creó un usuario', admin_usuario_editar: 'Editó un usuario', admin_usuario_pin: 'Restableció un PIN',
  admin_cerrar_sesiones: 'Cerró sesiones', admin_usuario_eliminar: 'Eliminó un usuario', admin_codigos_generar: 'Generó códigos', admin_codigo_revocar: 'Anuló un código',
  admin_pedido_aprobar: 'Aprobó un pedido', admin_pedido_rechazar: 'Rechazó un pedido', admin_ajustes: 'Cambió los ajustes',
};
const DAY = 864e5;
const daysLeft = (iso) => Math.ceil((new Date(iso) - Date.now()) / DAY);
// Vence pronto: usuario con plan y vencimiento dentro de los próximos 7 días
const soon = (u) => u.role === 'user' && !!u.plan && !!u.access_until && u.has_access && daysLeft(u.access_until) <= 7;
const ALERT = /bloqueada|fallido/;

let C = null, ov = null, tab = 'resumen', isSuper = false, uFilter = 'todos', aFilter = 'todo';

export function open(ctx) {
  C = ctx; isSuper = ctx.me.role === 'superadmin';
  $('#adminOv')?.remove();
  ov = document.createElement('div'); ov.id = 'adminOv'; ov.className = 'adm';
  ov.innerHTML = `<header class="adm-top"><div><p class="eyebrow">Panel de administración</p><h2>${isSuper ? 'Superadministrador' : 'Administrador'} · ${esc(ctx.me.username)}</h2>
      <p class="adm-who">La sesión de administración dura 12 horas.</p></div>
      <button class="btn btn-plum-outline btn-sm" id="admClose">Volver a la página</button></header>
    <nav class="adm-tabs" role="tablist" aria-label="Secciones">${TABS.map(([k, l]) => `<button role="tab" data-t="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg><span>${l}</span><i data-badge="${k}"></i></button>`).join('')}</nav>
    <main class="adm-main" id="admMain"></main><div class="adm-toast" id="admToast" role="status"></div>`;
  document.body.appendChild(ov); document.body.classList.add('lock');
  $('#admClose', ov).onclick = close;
  $$('.adm-tabs button', ov).forEach(b => b.onclick = () => { if (b.dataset.t === 'usuarios') uFilter = 'todos'; go(b.dataset.t); });
  addEventListener('keydown', onKey);
  go(tab);
}
function close() { ov?.remove(); ov = null; removeEventListener('keydown', onKey); if ($('#modal')?.hidden !== false) document.body.classList.remove('lock'); }
function onKey(e) { if (e.key === 'Escape') { if ($('.adm-dlg', ov)) $('.adm-dlg', ov).remove(); else if (!$('#sheet')) close(); } }
function toast(msg, ms = 2600) { const t = $('#admToast', ov); if (!t) return; t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms); }

async function api(action, args = {}) {
  const r = await Cloud.admin(C.token, action, args);
  if (r.error === 'sin_permiso') { const s = await Cloud.me(C.token); if (s.error === 'sesion') C.sessionEnded(); else { close(); location.reload(); } return r; }
  if (!r.ok) toast(Cloud.errorText(r), 4000);
  return r;
}
function go(t) {
  tab = t;
  $$('.adm-tabs button', ov).forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-selected', String(b.dataset.t === t)); });
  const main = $('#admMain', ov); main.innerHTML = '<p class="muted">Cargando…</p>'; main.scrollTop = 0;
  VIEW[t](main);
}
function badge(k, n) { const i = $(`[data-badge="${k}"]`, ov); if (i) { i.textContent = n ? n : ''; i.classList.toggle('on', !!n); } }
async function copy(text, msg = 'Copiado') { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('No se pudo copiar. Mantengan presionado para copiar.'); } }
// Exportar una lista a CSV (se abre en Excel o Google Sheets). Las celdas que empiezan con = + - @ se protegen.
function csv(name, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('Archivo descargado.');
}
const isoDay = (iso) => iso ? new Date(iso).toISOString().slice(0, 10) : '';
// Extiende el acceso desde la fecha de vencimiento (o desde hoy si ya venció)
async function extend(u, days, after) {
  const base = Math.max(Date.now(), u.access_until ? +new Date(u.access_until) : 0);
  const x = await api('usuario_editar', { username: u.username, access_until: new Date(base + days * DAY).toISOString() });
  if (x.ok) { toast(`${u.username}: +${days} días de acceso.`); after?.(); }
}
const leftTag = (u) => { const n = daysLeft(u.access_until); return n <= 0 ? '<span class="tag bad">Vence hoy</span>' : `<span class="tag warn">${n === 1 ? 'Vence mañana' : `Vence en ${n} días`}</span>`; };
const chips = (id, list, cur, count) => `<div class="adm-chips" id="${id}" role="group">${list.map(([k, l]) => `<button data-f="${k}" class="${k === cur ? 'on' : ''}" aria-pressed="${k === cur}">${l}${count ? `<b>${count(k)}</b>` : ''}</button>`).join('')}</div>`;

// Diálogo pequeño dentro del panel
function dialog({ title, html, okText = 'Guardar', danger = false, onOk }) {
  const d = document.createElement('div'); d.className = 'adm-dlg';
  d.innerHTML = `<div class="adm-dlg-box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="adm-dlg-body">${html}</div><p class="auth-err" role="alert"></p>
    <div class="acts"><button class="btn btn-plum-outline btn-sm" data-x>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-coral'} btn-sm" data-ok>${esc(okText)}</button></div></div>`;
  ov.appendChild(d);
  const err = $('.auth-err', d);
  $('[data-x]', d).onclick = () => d.remove();
  d.addEventListener('click', e => { if (e.target === d) d.remove(); });
  $('[data-ok]', d).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; err.textContent = '';
    try { const m = await onOk(d); if (typeof m === 'string') err.textContent = m; else d.remove(); } finally { b.disabled = false; }
  };
  $$('.pin', d).forEach(el => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 8); }));
  setTimeout(() => $('input,select,textarea', d)?.focus(), 30);
  return d;
}
const sel = (id, opts, v) => `<select class="input" id="${id}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const fld = (label, inner, hint = '') => `<div class="field"><label>${label}</label>${inner}${hint ? `<small class="muted">${hint}</small>` : ''}</div>`;
const PLAN_OPTS = [['total', 'Acceso total (con +18)'], ['basico', 'Básico (sin +18)']];
const waLink = (contact, text) => { const d = String(contact || '').replace(/\D/g, ''); return d.length >= 7 && !/@/.test(contact) ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : ''; };

const VIEW = {
  // ------------------------------------------------------------- Resumen
  async resumen(main) {
    const [r, us, lg] = await Promise.all([api('resumen'), api('usuarios'), api('registro')]);
    if (!r.ok) return main.innerHTML = '';
    badge('compras', r.pedidos_pendientes);
    const cur = r.moneda || '';
    const users = us.ok ? us.items : [], log = lg.ok ? lg.items : [];
    const pct = r.usuarios ? Math.round(r.con_acceso / r.usuarios * 100) : 0;
    const exp = users.filter(soon).sort((a, b) => new Date(a.access_until) - new Date(b.access_until));
    const plain = users.filter(u => u.role === 'user');
    const dist = [['Acceso total', plain.filter(u => u.plan === 'total' && u.has_access).length], ['Básico', plain.filter(u => u.plan === 'basico' && u.has_access).length],
      ['Sin acceso', plain.filter(u => !u.has_access).length], ['Administración', users.length - plain.length]];
    const dmax = Math.max(1, ...dist.map(d => d[1]));
    main.innerHTML = `${r.yo.default_pin ? `<div class="adm-alert"><b>Su cuenta usa el PIN inicial (1234).</b> Cualquiera que lo sepa puede administrar la página. Cámbienlo ahora por uno de 6 a 8 números.<button class="btn btn-coral btn-sm" id="chPin">Cambiar PIN</button></div>` : ''}
      <div class="adm-stats">${[['Pedidos por revisar', r.pedidos_pendientes, 'compras', r.pedidos_pendientes ? 'Tóquenlo para revisar' : 'Todo al día', r.pedidos_pendientes > 0],
        ['Usuarios', r.usuarios, 'usuarios', `${r.nuevos_7d} nuevos esta semana`, false, 'todos'], ['Con acceso vigente', r.con_acceso, 'usuarios', `${pct} % del total`, false, 'acceso'], ['Vencen esta semana', exp.length, 'usuarios', 'Pueden extenderlos aquí abajo', false, 'pronto'],
        ['Códigos libres', r.codigos_libres, 'codigos', 'Listos para vender o regalar'], ['Ventas del mes', money(r.ventas_mes, cur), 'compras', 'Pedidos aprobados'], ['Ventas totales', money(r.ventas_total, cur), 'compras', 'Desde el inicio']]
        .map(([k, v, t, s, hot, f]) => `<button class="adm-stat${hot ? ' hot' : ''}" data-go="${t}"${f ? ` data-uf="${f}"` : ''}><span>${k}</span><b data-v="${esc(v)}">${esc(v)}</b><small>${esc(s)}</small></button>`).join('')}</div>
      <div class="adm-quick"><button class="btn btn-coral" data-go="codigos">Generar códigos</button><button class="btn btn-plum" data-go="compras">Revisar compras</button><button class="btn btn-plum-outline" data-go="usuarios" data-new>Crear usuario</button>
        <button class="btn btn-plum-outline" id="myPin">Cambiar mi PIN</button></div>
      <div class="adm-cols">
        <section class="adm-card"><h3>Accesos por vencer</h3><p class="muted small">Usuarios cuyo acceso termina en los próximos 7 días.</p>
          <div class="adm-list">${exp.slice(0, 8).map(u => `<div class="adm-li"><div><b>${esc(u.username)}</b><small>${esc(planLabel(u.plan))} · hasta ${fmtDate(u.access_until)}</small></div>
            <div class="adm-chips">${leftTag(u)}<button class="btn btn-soft btn-sm" data-ext="${esc(u.username)}">+30 días</button></div></div>`).join('') || '<p class="muted small">Nadie vence esta semana.</p>'}</div></section>
        <section class="adm-card"><h3>Planes</h3><p class="muted small">Cómo están repartidas las ${users.length} cuentas.</p>
          <div class="dist">${dist.map(([l, n]) => `<div class="dist-row"><span>${l}</span><div class="bar"><i style="width:${Math.round(n / dmax * 100)}%"></i></div><b>${n}</b></div>`).join('')}</div></section>
        <section class="adm-card"><h3>Actividad reciente</h3>
          <div class="adm-list">${log.slice(0, 6).map(a => `<div class="adm-li"><div><b>${esc(ACTION[a.action] || a.action)}</b><small>${esc(a.actor || '—')} · ${fmtDT(a.at)}</small></div>${ALERT.test(a.action) ? '<span class="tag warn">Alerta</span>' : ''}</div>`).join('') || '<p class="muted small">Sin actividad.</p>'}</div>
          <button class="mini-link" data-go="registro">Ver toda la actividad</button></section>
      </div>
      <div class="panel adm-tips"><b>Seguridad</b><ul>
        <li>Cambien los PIN iniciales de <b>zeus</b> y <b>eris</b> (1234).</li>
        <li>Las sesiones de administración duran 12 horas. Si alguien ve su PIN, cámbienlo: se cierran las demás sesiones.</li>
        <li>Revisen la pestaña <b>Actividad</b> para ver ingresos, bloqueos y canjes.</li>
        <li>Aprueben una compra solo cuando vean el dinero en su cuenta del banco.</li></ul></div>`;
    // 03 · ODÓMETRO en las cifras del resumen
    $$('.adm-stat b[data-v]', main).forEach(b => odo(b, b.dataset.v));
    $$('[data-go]', main).forEach(b => b.onclick = () => { if (b.dataset.go === 'usuarios') uFilter = b.dataset.uf || 'todos'; go(b.dataset.go); if (b.hasAttribute('data-new')) newUser($('#admMain', ov)); });
    $$('[data-ext]', main).forEach(b => b.onclick = () => { b.disabled = true; extend(users.find(u => u.username === b.dataset.ext), 30, () => VIEW.resumen(main)).finally(() => { b.disabled = false; }); });
    const pin = () => C.openSheet('pin'); $('#chPin', main) && ($('#chPin', main).onclick = pin); $('#myPin', main).onclick = pin;
  },

  // ------------------------------------------------------------- Usuarios
  async usuarios(main, q = '') {
    const r = await api('usuarios', q ? { q } : {}); if (!r.ok) return main.innerHTML = '';
    const UF = [['todos', 'Todos', () => true], ['acceso', 'Con acceso', u => u.has_access], ['sin', 'Sin acceso', u => !u.has_access], ['pronto', 'Vencen pronto', soon],
      ['bloq', 'Bloqueados', u => u.locked || !u.active], ['admins', 'Administración', u => u.role !== 'user']];
    const fn = (k) => (UF.find(f => f[0] === k) || UF[0])[2];
    if (!UF.some(f => f[0] === uFilter)) uFilter = 'todos';
    const list = r.items.filter(fn(uFilter));
    main.innerHTML = `<div class="adm-bar"><input class="input" id="uQ" placeholder="Buscar usuario" value="${esc(q)}" autocapitalize="none" aria-label="Buscar usuario">
        <div class="adm-chips"><button class="btn btn-plum-outline btn-sm" id="uCsv">Exportar CSV</button><button class="btn btn-coral btn-sm" id="uNew">Nuevo usuario</button></div></div>
      ${chips('uF', UF, uFilter, k => r.items.filter(fn(k)).length)}
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Usuario</th><th>Rol</th><th>Plan</th><th>Acceso</th><th>Estado</th><th>Último ingreso</th><th></th></tr></thead><tbody>
      ${list.map(u => `<tr class="${!u.active ? 'off' : ''}"><td><b>${esc(u.username)}</b>${u.note ? `<small>${esc(u.note)}</small>` : ''}</td><td>${ROLE[u.role] || esc(u.role)}</td>
        <td>${u.role === 'user' ? esc(u.plan ? (u.plan === 'total' ? 'Total' : 'Básico') : 'Sin plan') : 'Total'}</td>
        <td>${u.role === 'user' ? esc(!u.plan ? '—' : u.access_until ? fmtDate(u.access_until) : 'Sin vencimiento') : 'Siempre'}${soon(u) ? `<small>${daysLeft(u.access_until) <= 0 ? 'vence hoy' : 'en ' + daysLeft(u.access_until) + ' días'}</small>` : ''}</td>
        <td>${!u.active ? '<span class="tag bad">Desactivado</span>' : u.locked ? '<span class="tag warn">Bloqueado</span>' : u.has_access ? '<span class="tag ok">Con acceso</span>' : '<span class="tag">Sin acceso</span>'}</td>
        <td>${fmtDT(u.last_login)}</td><td><div class="adm-chips">${soon(u) || (u.role === 'user' && u.plan && !u.has_access && u.active) ? `<button class="btn btn-soft btn-sm" data-ext="${esc(u.username)}" title="Extender 30 días">+30 días</button>` : ''}<button class="btn btn-plum-outline btn-sm" data-u="${esc(u.username)}">Editar</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="muted">No hay usuarios en esta lista.</td></tr>'}
      </tbody></table></div>`;
    let t; $('#uQ', main).oninput = (e) => { clearTimeout(t); t = setTimeout(() => VIEW.usuarios(main, e.target.value.trim()).then(() => { const i = $('#uQ', main); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }), 350); };
    $$('#uF button', main).forEach(b => b.onclick = () => { uFilter = b.dataset.f; VIEW.usuarios(main, q); });
    $('#uNew', main).onclick = () => newUser(main);
    $('#uCsv', main).onclick = () => csv('querencia-usuarios', [['Usuario', 'Rol', 'Plan', 'Acceso hasta', 'Con acceso', 'Activa', 'Bloqueada', 'Último ingreso', 'Creada', 'Nota'],
      ...list.map(u => [u.username, ROLE[u.role] || u.role, u.plan || '', u.role !== 'user' ? 'siempre' : u.access_until ? isoDay(u.access_until) : u.plan ? 'sin vencimiento' : '', u.has_access ? 'sí' : 'no', u.active ? 'sí' : 'no', u.locked ? 'sí' : 'no', isoDay(u.last_login), isoDay(u.created_at), u.note || ''])]);
    $$('[data-u]', main).forEach(b => b.onclick = () => editUser(main, r.items.find(u => u.username === b.dataset.u)));
    $$('[data-ext]', main).forEach(b => b.onclick = () => { b.disabled = true; extend(r.items.find(u => u.username === b.dataset.ext), 30, () => VIEW.usuarios(main, q)).finally(() => { b.disabled = false; }); });
  },

  // ------------------------------------------------------------- Códigos
  async codigos(main, filtro = 'libres') {
    const r = await api('codigos', { filtro }); if (!r.ok) return main.innerHTML = '';
    const free = (c) => !c.revoked && c.uses < c.max_uses && (!c.expires_at || new Date(c.expires_at) > Date.now());
    main.innerHTML = `<div class="panel adm-gen"><b>Generar códigos para canjear</b>
      <div class="adm-grid">${fld('Cantidad', '<input class="input" id="gN" type="number" min="1" max="200" value="1">')}
        ${fld('Plan', sel('gPlan', PLAN_OPTS, 'total'))}
        ${fld('Días de acceso', '<input class="input" id="gDays" type="number" min="1" max="3650" value="30">', 'Vacío = acceso de por vida')}
        ${fld('Usos por código', '<input class="input" id="gUses" type="number" min="1" max="1000" value="1">')}
        ${fld('El código vence en (días)', '<input class="input" id="gExp" type="number" min="1" max="3650" placeholder="Nunca">', 'Si no se canjea antes, deja de servir')}
        ${fld('Nota (opcional)', '<input class="input" id="gNote" maxlength="120" placeholder="Ej.: regalo para Ana">')}</div>
      <div class="adm-presets" role="group" aria-label="Duración rápida">${[['7', '1 semana'], ['30', '1 mes'], ['90', '3 meses'], ['365', '1 año'], ['', 'De por vida']].map(([v, l]) => `<button type="button" data-days="${v}">${l}</button>`).join('')}</div>
      <button class="btn btn-coral" id="gGo">Generar</button><div id="gOut"></div></div>
      <div class="adm-bar"><div class="seg" id="cF">${[['libres', 'Libres'], ['usados', 'Usados'], ['revocados', 'Anulados'], ['todos', 'Todos']].map(([k, l]) => `<button data-f="${k}" class="${k === filtro ? 'on' : ''}">${l}</button>`).join('')}</div>
        <input class="input" id="cQ" placeholder="Buscar código, nota o usuario" autocapitalize="none" aria-label="Buscar código">
        <div class="adm-chips"><button class="btn btn-plum-outline btn-sm" id="cCopy">Copiar libres</button><button class="btn btn-plum-outline btn-sm" id="cCsv">Exportar CSV</button></div></div>
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Código</th><th>Plan</th><th>Días</th><th>Usos</th><th>Vence</th><th>Nota</th><th>Canjeado por</th><th></th></tr></thead><tbody>
      ${r.items.map(c => `<tr class="${c.revoked ? 'off' : ''}" data-s="${esc([c.code, c.note || '', ...(c.used_by || [])].join(' ').toLowerCase())}"><td><button class="code-cell" data-copy="${esc(c.code)}" title="Copiar">${esc(c.code)}</button></td><td>${c.plan === 'total' ? 'Total' : 'Básico'}</td><td>${c.days ?? 'Siempre'}</td>
        <td>${c.uses}/${c.max_uses}</td><td>${c.expires_at ? fmtDate(c.expires_at) : '—'}</td><td>${esc(c.note || '')}</td><td>${esc((c.used_by || []).join(', ') || '—')}</td>
        <td>${!c.revoked && c.uses < c.max_uses ? `<button class="btn btn-plum-outline btn-sm" data-rev="${esc(c.code)}">Anular</button>` : c.revoked ? '<span class="tag bad">Anulado</span>' : '<span class="tag">Usado</span>'}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No hay códigos en esta lista.</td></tr>'}
      </tbody></table></div>`;
    $$('#cF button', main).forEach(b => b.onclick = () => VIEW.codigos(main, b.dataset.f));
    $$('[data-days]', main).forEach(b => b.onclick = () => { $('#gDays', main).value = b.dataset.days; $$('[data-days]', main).forEach(x => x.classList.toggle('on', x === b)); });
    $('#cQ', main).oninput = (e) => { const v = e.target.value.trim().toLowerCase(); $$('tr[data-s]', main).forEach(tr => { tr.hidden = !!v && !tr.dataset.s.includes(v); }); };
    const visible = () => r.items.filter((c, i) => !$$('tr[data-s]', main)[i]?.hidden);
    $('#cCopy', main).onclick = () => { const l = visible().filter(free).map(c => c.code); l.length ? copy(l.join('\n'), l.length === 1 ? 'Código copiado' : `${l.length} códigos copiados`) : toast('No hay códigos libres en esta lista.'); };
    $('#cCsv', main).onclick = () => csv('querencia-codigos', [['Código', 'Plan', 'Días', 'Usos', 'Máximo', 'Vence', 'Estado', 'Nota', 'Canjeado por'],
      ...visible().map(c => [c.code, c.plan, c.days ?? 'siempre', c.uses, c.max_uses, isoDay(c.expires_at), c.revoked ? 'anulado' : free(c) ? 'libre' : 'usado', c.note || '', (c.used_by || []).join(' ')])]);
    $$('[data-copy]', main).forEach(b => b.onclick = () => copy(b.dataset.copy, 'Código copiado'));
    $$('[data-rev]', main).forEach(b => b.onclick = () => dialog({ title: 'Anular código', html: `<p>El código <b>${esc(b.dataset.rev)}</b> dejará de servir. Quien ya lo canjeó conserva su acceso.</p>`, okText: 'Anular', danger: true,
      onOk: async () => { const x = await api('codigo_revocar', { code: b.dataset.rev }); if (!x.ok) return Cloud.errorText(x); toast('Código anulado.'); VIEW.codigos(main, filtro); } }));
    $('#gGo', main).onclick = async (e) => {
      const args = { cantidad: +$('#gN', main).value || 1, plan: $('#gPlan', main).value, days: $('#gDays', main).value.trim(), usos: +$('#gUses', main).value || 1, vence_dias: $('#gExp', main).value.trim(), note: $('#gNote', main).value.trim() };
      const btn = e.currentTarget; btn.disabled = true; const x = await api('codigos_generar', args); btn.disabled = false;
      if (!x.ok) return;
      const txt = x.codes.join('\n');
      await VIEW.codigos(main, 'libres');
      $('#gOut', main).innerHTML = `<div class="gen-out"><p><b>${x.codes.length === 1 ? 'Código generado' : x.codes.length + ' códigos generados'}</b> · ${esc(planLabel(args.plan))} · ${args.days ? esc(args.days) + ' días' : 'de por vida'}</p>
        <pre>${esc(txt)}</pre><div class="acts"><button class="btn btn-coral btn-sm" id="gCopy">Copiar ${x.codes.length === 1 ? 'código' : 'todos'}</button></div></div>`;
      $('#gCopy', main).onclick = () => copy(txt, x.codes.length === 1 ? 'Código copiado' : 'Códigos copiados');
    };
  },

  // ------------------------------------------------------------- Compras
  async compras(main, estado = 'pendiente') {
    const r = await api('pedidos', estado === 'todos' ? {} : { estado }); if (!r.ok) return main.innerHTML = '';
    if (estado === 'pendiente') badge('compras', r.items.length);
    const total = r.items.filter(o => o.status === 'aprobado').reduce((s, o) => s + Number(o.amount || 0), 0);
    const cur = r.items[0]?.currency || '';
    main.innerHTML = `<div class="adm-bar"><div class="seg" id="oF">${[['pendiente', 'Por revisar'], ['aprobado', 'Aprobados'], ['rechazado', 'Rechazados'], ['todos', 'Todos']].map(([k, l]) => `<button data-f="${k}" class="${k === estado ? 'on' : ''}">${l}</button>`).join('')}</div>
      <input class="input" id="oQ" placeholder="Buscar pedido, nombre o contacto" aria-label="Buscar pedido">
      <div class="adm-chips"><button class="btn btn-plum-outline btn-sm" id="oCsv">Exportar CSV</button><button class="btn btn-plum-outline btn-sm" id="oR">Actualizar</button></div></div>
      <p class="muted small">${r.items.length} ${r.items.length === 1 ? 'pedido' : 'pedidos'}${total ? ` · aprobados en esta lista: <b>${esc(money(total, cur))}</b>` : ''}</p>
      <div class="orders">${r.items.map(o => `<article class="order ${o.status}" data-s="${esc([o.order, o.buyer_name, o.contact, o.reference || '', o.code || ''].join(' ').toLowerCase())}">
        <header><b>Pedido ${esc(o.order)}</b><span class="tag ${o.status === 'aprobado' ? 'ok' : o.status === 'rechazado' ? 'bad' : 'warn'}">${o.status === 'pendiente' ? 'Por revisar' : o.status === 'aprobado' ? 'Aprobado' : 'Rechazado'}</span></header>
        <p class="order-amt">${esc(money(o.amount, o.currency))} <small>${esc(o.plan_name)} · ${o.method === 'qr' ? 'Pago con QR' : 'Tarjeta'}</small></p>
        <dl><dt>Nombre</dt><dd>${esc(o.buyer_name)}</dd><dt>Contacto</dt><dd>${esc(o.contact)}</dd><dt>N.º de operación</dt><dd>${esc(o.reference || '—')}</dd><dt>Fecha</dt><dd>${fmtDT(o.created_at)}</dd>
          ${o.code ? `<dt>Código</dt><dd><button class="code-cell" data-copy="${esc(o.code)}">${esc(o.code)}</button></dd>` : ''}${o.admin_note ? `<dt>Nota</dt><dd>${esc(o.admin_note)}</dd>` : ''}
          ${o.reviewed_by ? `<dt>Revisó</dt><dd>${esc(o.reviewed_by)} · ${fmtDT(o.reviewed_at)}</dd>` : ''}</dl>
        <div class="acts">${o.has_receipt ? `<button class="btn btn-plum-outline btn-sm" data-rc="${o.id}">Ver comprobante</button>` : ''}
          ${o.status === 'pendiente' ? `<button class="btn btn-plum-outline btn-sm" data-no="${o.id}">Rechazar</button><button class="btn btn-coral btn-sm" data-ok="${o.id}">Aprobar y generar código</button>` : ''}
          ${o.status === 'aprobado' && o.code && waLink(o.contact, '') ? `<a class="btn btn-plum btn-sm" target="_blank" rel="noopener noreferrer" href="${esc(waLink(o.contact, `Hola ${o.buyer_name}, su pago fue aprobado. Su código de Querencia es ${o.code}. Entren a la página, toquen "Tengo un código" y creen su cuenta.`))}">Enviar por WhatsApp</a>` : ''}</div>
      </article>`).join('') || '<p class="muted">No hay pedidos en esta lista.</p>'}</div>`;
    $$('#oF button', main).forEach(b => b.onclick = () => VIEW.compras(main, b.dataset.f));
    $('#oR', main).onclick = () => VIEW.compras(main, estado);
    $('#oQ', main).oninput = (e) => { const v = e.target.value.trim().toLowerCase(); $$('.order[data-s]', main).forEach(a => { a.hidden = !!v && !a.dataset.s.includes(v); }); };
    $('#oCsv', main).onclick = () => csv('querencia-pedidos', [['Pedido', 'Estado', 'Monto', 'Moneda', 'Plan', 'Método', 'Nombre', 'Contacto', 'N.º de operación', 'Fecha', 'Código', 'Revisó'],
      ...r.items.filter((o, i) => !$$('.order[data-s]', main)[i]?.hidden).map(o => [o.order, o.status, o.amount, o.currency, o.plan_name, o.method, o.buyer_name, o.contact, o.reference || '', isoDay(o.created_at), o.code || '', o.reviewed_by || ''])]);
    $$('[data-copy]', main).forEach(b => b.onclick = () => copy(b.dataset.copy, 'Código copiado'));
    $$('[data-rc]', main).forEach(b => b.onclick = async () => {
      const x = await api('pedido_comprobante', { id: +b.dataset.rc }); if (!x.ok) return;
      if (!x.receipt || !/^data:image\/(jpeg|png|webp);base64,/.test(x.receipt)) return toast('Este pedido no tiene comprobante.');
      const d = dialog({ title: 'Comprobante', html: `<img class="receipt-big" alt="Comprobante de pago">`, okText: 'Cerrar', onOk: () => { } }); $('.receipt-big', d).src = x.receipt; $('[data-x]', d).remove();
    });
    $$('[data-ok]', main).forEach(b => b.onclick = () => {
      const o = r.items.find(x => x.id === +b.dataset.ok);
      dialog({ title: `Aprobar pedido ${o.order}`, okText: 'Aprobar', html: `<p>Confirmen que recibieron <b>${esc(money(o.amount, o.currency))}</b> de <b>${esc(o.buyer_name)}</b>${o.reference ? ` (operación ${esc(o.reference)})` : ''}. Se generará un código de <b>${esc(o.plan_name)}</b> que el comprador verá al consultar su pedido.</p>
          ${fld('Nota para el comprador (opcional)', '<input class="input" id="dNote" maxlength="200">')}`,
        onOk: async (d) => { const x = await api('pedido_aprobar', { id: o.id, note: $('#dNote', d).value.trim() }); if (!x.ok) return Cloud.errorText(x); toast('Pedido aprobado. Código ' + x.code); VIEW.compras(main, estado); } });
    });
    $$('[data-no]', main).forEach(b => b.onclick = () => {
      const o = r.items.find(x => x.id === +b.dataset.no);
      dialog({ title: `Rechazar pedido ${o.order}`, okText: 'Rechazar', danger: true, html: fld('Motivo (lo verá el comprador)', '<input class="input" id="dNote" maxlength="200" value="No encontramos el pago. Escríbannos para revisarlo.">'),
        onOk: async (d) => { const x = await api('pedido_rechazar', { id: o.id, note: $('#dNote', d).value.trim() }); if (!x.ok) return Cloud.errorText(x); toast('Pedido rechazado.'); VIEW.compras(main, estado); } });
    });
  },

  // ------------------------------------------------------------- Ajustes de la página
  async ajustes(main) {
    const r = await api('ajustes'); if (!r.ok) return main.innerHTML = '';
    const s = r.items || {}; let plans = Array.isArray(s.plans) ? s.plans.map(p => ({ ...p })) : []; let qr = typeof s.qr_image === 'string' ? s.qr_image : '';
    const ro = isSuper ? '' : 'disabled';
    const planRows = () => plans.map((p, i) => `<div class="plan-row" data-i="${i}">
      <input class="input" data-k="name" value="${esc(p.name)}" placeholder="Nombre" maxlength="40" ${ro}>
      <input class="input" data-k="price" type="number" min="0" step="0.01" value="${esc(p.price)}" placeholder="Precio" ${ro}>
      ${sel('pp' + i, PLAN_OPTS, p.plan).replace('<select', `<select data-k="plan" ${ro}`)}
      <input class="input" data-k="days" type="number" min="1" max="3650" value="${esc(p.days ?? '')}" placeholder="Días (vacío = siempre)" ${ro}>
      <input class="input wide" data-k="desc" value="${esc(p.desc || '')}" placeholder="Descripción corta" maxlength="160" ${ro}>
      ${isSuper ? `<button class="btn btn-plum-outline btn-sm" data-del="${i}">Quitar</button>` : ''}</div>`).join('');
    main.innerHTML = `${isSuper ? '' : '<div class="adm-alert">Solo el superadministrador puede cambiar los ajustes.</div>'}
      <div class="panel"><b>Planes y precios</b><p class="muted small">Lo que ven los compradores en "Comprar acceso".</p>
        ${fld('Moneda', `<input class="input" id="sCur" maxlength="8" value="${esc(s.currency ?? 'Bs')}" style="max-width:140px" ${ro}>`)}
        <div id="planRows">${planRows()}</div>${isSuper ? '<button class="btn btn-plum-outline btn-sm" id="addPlan">Agregar plan</button>' : ''}</div>
      <div class="panel"><b>Pago con QR</b><p class="muted small">Suban la imagen del QR de cobro de su banco o billetera. Se muestra al comprador con el monto.</p>
        <div class="qr-admin"><div class="qr-wrap small">${qr ? '<img class="qr-img" id="sQrImg" alt="QR de cobro">' : '<span class="muted small" id="sQrNo">Sin QR</span>'}</div>
          <div>${isSuper ? `<label class="btn btn-plum-outline btn-sm file-btn">Subir imagen del QR<input type="file" id="sQr" accept="image/png,image/jpeg,image/webp" hidden></label> ${qr ? '<button class="btn btn-ghost btn-sm" id="sQrDel">Quitar</button>' : ''}` : ''}</div></div>
        ${fld('Instrucciones del QR', `<textarea class="input" id="sQrText" maxlength="400" rows="2" ${ro}>${esc(s.qr_text || '')}</textarea>`)}</div>
      <div class="panel"><b>Pago con tarjeta de banco</b><p class="muted small">Pongan el enlace de cobro de su banco o pasarela (por ejemplo, un link de pago). La tarjeta del comprador debe estar habilitada para compras por internet.</p>
        ${fld('Enlace de pago (https://…)', `<input class="input" id="sCard" maxlength="500" value="${esc(s.card_link || '')}" placeholder="https://" ${ro}>`)}
        ${fld('Instrucciones de pago con tarjeta', `<textarea class="input" id="sCardText" maxlength="400" rows="2" ${ro}>${esc(s.card_text || '')}</textarea>`)}</div>
      <div class="panel"><b>Página</b>
        ${fld('WhatsApp para avisos de pago (con código de país)', `<input class="input" id="sWa" maxlength="20" value="${esc(s.whatsapp || '')}" placeholder="59171234567" ${ro}>`)}
        ${fld('Anuncio para todos los usuarios', `<textarea class="input" id="sAnn" maxlength="400" rows="2" placeholder="Vacío = sin anuncio" ${ro}>${esc(s.announcement || '')}</textarea>`)}
        <label class="adm-check"><input type="checkbox" id="sReg" ${s.registration_open !== false ? 'checked' : ''} ${ro}> Permitir crear cuentas con código</label>
        <label class="adm-check"><input type="checkbox" id="sSales" ${s.sales_open !== false ? 'checked' : ''} ${ro}> Ventas abiertas</label></div>
      ${isSuper ? '<div class="adm-save"><button class="btn btn-coral btn-lg" id="sSave">Guardar ajustes</button></div>' : ''}`;
    if (qr) $('#sQrImg', main).src = qr;
    if (!isSuper) return;
    const readPlans = () => $$('.plan-row', main).forEach(row => { const p = plans[+row.dataset.i]; $$('[data-k]', row).forEach(el => p[el.dataset.k] = el.value); });
    const bindRows = () => $$('[data-del]', main).forEach(b => b.onclick = () => { readPlans(); plans.splice(+b.dataset.del, 1); $('#planRows', main).innerHTML = planRows(); bindRows(); });
    bindRows();
    $('#addPlan', main).onclick = () => { readPlans(); plans.push({ id: '', name: '', price: 0, plan: 'total', days: 30, desc: '' }); $('#planRows', main).innerHTML = planRows(); bindRows(); };
    $('#sQr', main).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { qr = await qrImage(f); const w = $('.qr-wrap', main); w.innerHTML = '<img class="qr-img" alt="QR de cobro">'; $('img', w).src = qr; toast('QR listo. Toquen "Guardar ajustes".'); }
      catch { toast('No se pudo usar esa imagen. Prueben con una captura del QR en PNG o JPG.', 4000); }
    };
    $('#sQrDel', main) && ($('#sQrDel', main).onclick = () => { qr = ''; $('.qr-wrap', main).innerHTML = '<span class="muted small">Sin QR</span>'; });
    $('#sSave', main).onclick = async (e) => {
      readPlans();
      const used = new Set();
      const out = plans.filter(p => String(p.name).trim()).map((p, i) => {
        let id = String(p.id || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || ('plan' + (i + 1));
        while (used.has(id)) id = (id + 'x').slice(-20); used.add(id);
        const days = String(p.days ?? '').trim();
        return { id, name: String(p.name).trim(), price: Math.max(0, Math.round(Number(p.price || 0) * 100) / 100), plan: p.plan === 'basico' ? 'basico' : 'total', days: days ? Math.round(+days) : null, desc: String(p.desc || '').trim() };
      });
      const card = $('#sCard', main).value.trim();
      if (card && !/^https:\/\/\S+$/.test(card)) return toast('El enlace de pago debe empezar con https://', 4000);
      const args = { plans: out, currency: $('#sCur', main).value.trim() || 'Bs', qr_image: qr, qr_text: $('#sQrText', main).value.trim(), card_link: card, card_text: $('#sCardText', main).value.trim(),
        whatsapp: $('#sWa', main).value.replace(/[^\d+]/g, ''), announcement: $('#sAnn', main).value.trim(), registration_open: $('#sReg', main).checked, sales_open: $('#sSales', main).checked };
      const btn = e.currentTarget; btn.disabled = true; const x = await api('ajustes_guardar', args); btn.disabled = false;
      if (x.ok) { toast('Ajustes guardados.'); VIEW.ajustes(main); }
    };
  },

  // ------------------------------------------------------------- Actividad
  async registro(main) {
    const r = await api('registro'); if (!r.ok) return main.innerHTML = '';
    const det = (d) => !d ? '' : Object.entries(d).map(([k, v]) => `${esc(k)}: ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' · ');
    const RF = [['todo', 'Todo', () => true], ['ingresos', 'Ingresos', a => a.action === 'ingreso'], ['alertas', 'Alertas', a => ALERT.test(a.action)],
      ['ventas', 'Canjes y compras', a => /^(registro|canje|pedido_nuevo|admin_pedido_)/.test(a.action)], ['admin', 'Administración', a => a.action.startsWith('admin_')]];
    const fn = (k) => (RF.find(f => f[0] === k) || RF[0])[2];
    if (!RF.some(f => f[0] === aFilter)) aFilter = 'todo';
    const paint = () => {
      const q = ($('#aQ', main)?.value || '').trim().toLowerCase();
      const list = r.items.filter(fn(aFilter)).filter(a => !q || `${a.actor || ''} ${a.ip || ''} ${ACTION[a.action] || a.action}`.toLowerCase().includes(q));
      $('#aBody', main).innerHTML = list.map(a => `<tr class="${ALERT.test(a.action) ? 'warn' : ''}"><td>${fmtDT(a.at)}</td><td>${esc(a.actor || '—')}</td><td>${esc(ACTION[a.action] || a.action)}</td><td class="det">${det(a.detail)}</td><td>${esc(a.ip || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin actividad en esta lista.</td></tr>';
      $$('#aF button', main).forEach(b => { b.classList.toggle('on', b.dataset.f === aFilter); b.setAttribute('aria-pressed', String(b.dataset.f === aFilter)); });
    };
    main.innerHTML = `<p class="muted small">Últimos 300 eventos · ${r.items.filter(a => ALERT.test(a.action)).length} alertas. La IP ayuda a detectar intentos desde lugares desconocidos.</p>
      <div class="adm-bar">${chips('aF', RF, aFilter, k => r.items.filter(fn(k)).length)}<input class="input" id="aQ" placeholder="Buscar cuenta, evento o IP" autocapitalize="none" aria-label="Buscar en la actividad"></div>
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Evento</th><th>Detalle</th><th>IP</th></tr></thead><tbody id="aBody"></tbody></table></div>`;
    paint();
    $$('#aF button', main).forEach(b => b.onclick = () => { aFilter = b.dataset.f; paint(); });
    $('#aQ', main).oninput = paint;
  },
};

// ------------------------------------------------------------- Usuarios: crear y editar
function newUser(main) {
  dialog({ title: 'Nuevo usuario', okText: 'Crear', html: `${fld('Usuario', '<input class="input" id="nU" maxlength="24" autocapitalize="none" placeholder="3 a 24 letras o números">')}
      ${fld('PIN inicial', '<input class="input pin" id="nP" inputmode="numeric" maxlength="8" placeholder="4 a 8 números">', 'Compártanlo solo con esa persona y pídanle que lo cambie.')}
      ${isSuper ? fld('Rol', sel('nR', [['user', 'Usuario'], ['admin', 'Administrador']], 'user')) : ''}
      ${fld('Plan', sel('nPl', [['total', 'Acceso total (con +18)'], ['basico', 'Básico (sin +18)'], ['', 'Sin plan (sin acceso)']], 'total'))}
      ${fld('Días de acceso', '<input class="input" id="nD" type="number" min="1" max="3650" placeholder="Vacío = sin vencimiento">')}
      ${fld('Nota', '<input class="input" id="nN" maxlength="120">')}`,
    onOk: async (d) => {
      const args = { username: $('#nU', d).value.trim().toLowerCase(), pin: $('#nP', d).value, role: isSuper ? $('#nR', d).value : 'user', plan: $('#nPl', d).value, days: $('#nD', d).value.trim(), note: $('#nN', d).value.trim() };
      if (!/^[a-z0-9._-]{3,24}$/.test(args.username)) return 'El usuario debe tener de 3 a 24 letras o números, sin espacios.';
      if (!/^\d{4,8}$/.test(args.pin)) return 'El PIN debe tener de 4 a 8 números.';
      const x = await api('usuario_crear', args); if (!x.ok) return Cloud.errorText(x);
      toast('Usuario creado.'); VIEW.usuarios(main);
    } });
}
function editUser(main, u) {
  const self = u.username === C.me.username, top = u.role === 'superadmin';
  const canTouch = isSuper || u.role === 'user';
  const d = dialog({ title: `Usuario ${u.username}`, okText: 'Guardar', html: `<p class="muted small">${ROLE[u.role]} · creado el ${fmtDate(u.created_at)} · último ingreso ${fmtDT(u.last_login)}${u.locked ? ' · <b>bloqueado por intentos fallidos</b>' : ''}</p>
      ${u.role === 'user' ? `${fld('Plan', sel('eP', [['total', 'Acceso total (con +18)'], ['basico', 'Básico (sin +18)'], ['', 'Sin plan (sin acceso)']], u.plan ?? ''))}
      <div class="field"><label>Acceso actual</label><p>${esc(accessText({ plan: u.plan, access_until: u.access_until }))}</p></div>
      ${fld('Cambiar vencimiento', sel('eA', [['keep', 'Dejar como está'], ['days', 'Dar acceso por X días desde hoy'], ['date', 'Hasta una fecha'], ['life', 'Sin vencimiento']], 'keep'))}
      <div class="field" id="eDaysF" hidden><label>Días desde hoy</label><input class="input" id="eDays" type="number" min="1" max="3650" value="30"></div>
      <div class="field" id="eDateF" hidden><label>Fecha de vencimiento</label><input class="input" id="eDate" type="date"></div>` : ''}
      ${isSuper && !top ? fld('Rol', sel('eR', [['user', 'Usuario'], ['admin', 'Administrador']], u.role)) : ''}
      ${!top && canTouch ? `<label class="adm-check"><input type="checkbox" id="eAct" ${u.active ? 'checked' : ''}> Cuenta activa</label>` : ''}
      ${fld('Nota', `<input class="input" id="eN" maxlength="120" value="${esc(u.note || '')}">`)}
      ${canTouch ? `<div class="adm-subacts">${u.locked ? '<button class="btn btn-plum-outline btn-sm" data-a="unlock">Desbloquear</button>' : ''}
        ${!top || isSuper ? '<button class="btn btn-plum-outline btn-sm" data-a="pin">Restablecer PIN</button>' : ''}
        <button class="btn btn-plum-outline btn-sm" data-a="ses">Cerrar sus sesiones</button>
        ${!top && !self ? '<button class="btn btn-danger btn-sm" data-a="del">Eliminar</button>' : ''}</div>` : '<p class="muted small">Solo el superadministrador puede cambiar esta cuenta.</p>'}`,
    onOk: async (d) => {
      if (!canTouch) return;
      const args = { username: u.username, note: $('#eN', d).value.trim() };
      if (u.role === 'user') {
        args.plan = $('#eP', d).value;
        const a = $('#eA', d).value;
        if (a === 'days') args.days = +$('#eDays', d).value || 30;
        if (a === 'life') args.vitalicio = true;
        if (a === 'date') { const v = $('#eDate', d).value; if (!v) return 'Elijan una fecha.'; args.access_until = new Date(v + 'T23:59:59').toISOString(); }
      }
      if ($('#eR', d) && $('#eR', d).value !== u.role) args.role = $('#eR', d).value;
      if ($('#eAct', d)) args.active = $('#eAct', d).checked;
      const x = await api('usuario_editar', args); if (!x.ok) return Cloud.errorText(x);
      toast('Usuario guardado.'); VIEW.usuarios(main);
    } });
  const eA = $('#eA', d); if (eA) eA.onchange = () => { $('#eDaysF', d).hidden = eA.value !== 'days'; $('#eDateF', d).hidden = eA.value !== 'date'; };
  $$('[data-a]', d).forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'unlock') { const x = await api('usuario_editar', { username: u.username, unlock: true }); if (x.ok) { toast('Cuenta desbloqueada.'); d.remove(); VIEW.usuarios(main); } }
    if (a === 'ses') { const x = await api('usuario_sesiones', { username: u.username }); if (x.ok) toast('Sesiones cerradas.'); }
    if (a === 'pin') { d.remove(); dialog({ title: `Nuevo PIN para ${u.username}`, okText: 'Restablecer', html: fld('PIN nuevo', '<input class="input pin" id="rP" inputmode="numeric" maxlength="8" placeholder="4 a 8 números">', 'Se cerrarán sus sesiones abiertas.'),
      onOk: async (dd) => { const p = $('#rP', dd).value; if (!/^\d{4,8}$/.test(p)) return 'El PIN debe tener de 4 a 8 números.'; const x = await api('usuario_pin', { username: u.username, pin: p }); if (!x.ok) return Cloud.errorText(x); toast('PIN restablecido.'); VIEW.usuarios(main); } }); }
    if (a === 'del') { d.remove(); dialog({ title: `Eliminar a ${u.username}`, okText: 'Eliminar para siempre', danger: true, html: `<p>Se borrará la cuenta y su progreso. No se puede deshacer.</p>${fld(`Escriban <b>${esc(u.username)}</b> para confirmar`, '<input class="input" id="cU" autocapitalize="none">')}`,
      onOk: async (dd) => { if ($('#cU', dd).value.trim().toLowerCase() !== u.username) return 'El nombre no coincide.'; const x = await api('usuario_eliminar', { username: u.username }); if (!x.ok) return Cloud.errorText(x); toast('Usuario eliminado.'); VIEW.usuarios(main); } }); }
  });
}

// QR: se conserva nítido (PNG). Si es muy grande, se reduce a 900 px.
async function qrImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
    for (const max of [900, 700, 520]) {
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingEnabled = s < 1; x.drawImage(img, 0, 0, c.width, c.height);
      let d = c.toDataURL('image/png'); if (d.length > 650000) d = c.toDataURL('image/jpeg', .9);
      if (d.length <= 650000) return d;
    }
    throw new Error('grande');
  } finally { URL.revokeObjectURL(url); }
}
