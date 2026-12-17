// =====================================================================
//  QUERENCIA v2 · Aplicación (sitio estático: funciona en Vercel, GitHub Pages o cualquier hosting)
//  El progreso se guarda en el navegador y, si configuras Supabase en js/config.js, también en la nube.
// =====================================================================
import * as B from './base.js';
import * as X from './extra.js';
import * as Cloud from './cloud.js';

// ------------------------------------------------------------- Utilidades
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hashStr = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const vib = (p = 12) => { try { navigator.vibrate && navigator.vibrate(p); } catch { } };
const LETTERS = 'ABCD';
const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20c-6-4-9-7.4-9-10.8C3 6.6 5 4.7 7.4 4.7c1.9 0 3.6 1.2 4.6 2.9 1-1.7 2.7-2.9 4.6-2.9C19 4.7 21 6.6 21 9.2 21 12.6 18 16 12 20z" fill="#FF5E7E"/></svg>',
};

// ------------------------------------------------------------- Estado persistente
// ------------------------------------------------------------- Inicio de sesión (cuentas guardadas en este dispositivo)
// Sitio estático: no hay servidor, así que cada cuenta vive en el navegador. La contraseña se guarda cifrada
// (PBKDF2 con SHA-256 y sal aleatoria) y cada cuenta tiene su propio progreso.
const USERS_KEY = 'querencia2_users', SESSION_KEY = 'querencia2_session', TOKEN_KEY = 'querencia2_token', GUEST = '__guest';
const CLOUD = Cloud.enabled();
const readUsers = () => { try { return JSON.parse(localStorage.getItem(USERS_KEY) || '{}'); } catch { return {}; } };
const writeUsers = (u) => { try { localStorage.setItem(USERS_KEY, JSON.stringify(u)); } catch { } };
const b64 = (u8) => btoa(String.fromCharCode(...u8));
async function hashPass(pass, salt) {
  if (globalThis.crypto?.subtle) {
    const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 150000, hash: 'SHA-256' }, key, 256);
    return b64(new Uint8Array(bits));
  }
  return 'f' + hashStr(salt + pass).toString(16);
}
function authGate() {
  const auth = $('#auth'), sess = localStorage.getItem(SESSION_KEY);
  if (CLOUD) $('.auth-note').textContent = 'Su cuenta se guarda en la nube: pueden entrar desde cualquier celular o computadora.';
  if (sessionStorage.getItem('q2_expired')) { sessionStorage.removeItem('q2_expired'); $('#authErr').textContent = 'Su sesión terminó. Inicien sesión otra vez.'; }
  if (sess && (sess === GUEST || (CLOUD ? localStorage.getItem(TOKEN_KEY) : readUsers()[sess]))) { auth.hidden = true; document.body.classList.remove('lock'); return Promise.resolve(sess); }
  return new Promise(resolve => {
    let mode = 'login';
    const form = $('#authForm'), u = $('#authUser'), pw = $('#authPass'), pw2 = $('#authPass2'), err = $('#authErr'), btn = $('#authSubmit');
    const setMode = (m) => {
      mode = m; err.textContent = '';
      $$('.auth-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-selected', String(b.dataset.mode === m)); });
      $('#authPass2Field').hidden = m === 'login';
      pw.autocomplete = m === 'login' ? 'current-password' : 'new-password';
      $('#authTitle').textContent = m === 'login' ? 'Bienvenidos de nuevo' : 'Creen su cuenta';
      $('#authSub').textContent = m === 'login' ? 'Inicien sesión para seguir con su nivel, su racha y sus citas cumplidas.' : 'Una cuenta para los dos: ahí se guardan su nivel, su racha y las citas que cumplan.';
      btn.textContent = m === 'login' ? 'Entrar' : 'Crear cuenta';
      $('#authSwitch').innerHTML = m === 'login' ? '¿Primera vez? <button type="button" class="mini-link" data-mode="register">Crear una cuenta</button>' : '¿Ya tienen cuenta? <button type="button" class="mini-link" data-mode="login">Iniciar sesión</button>';
    };
    form.addEventListener('click', e => { const m = e.target.closest('[data-mode]'); if (m) setMode(m.dataset.mode); });
    $('#authEye').onclick = (e) => { const show = pw.type === 'password'; pw.type = pw2.type = show ? 'text' : 'password'; e.currentTarget.classList.toggle('on', show); e.currentTarget.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña'); };
    const fail = (m) => { err.textContent = m; form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); vib([40, 40, 40]); };
    const done = (name) => { try { localStorage.setItem(SESSION_KEY, name); } catch { } auth.classList.add('out'); document.body.classList.remove('lock'); setTimeout(() => { auth.hidden = true; }, 450); resolve(name); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = u.value.trim().toLowerCase(), pass = pw.value;
      if (!/^[a-z0-9._-]{3,24}$/.test(name)) return fail('El usuario debe tener de 3 a 24 letras o números, sin espacios.');
      if (pass.length < 4) return fail('La contraseña debe tener al menos 4 caracteres.');
      if (mode === 'register' && pass !== pw2.value) return fail('Las contraseñas no coinciden.');
      btn.disabled = true;
      if (CLOUD) {
        btn.textContent = mode === 'login' ? 'Entrando…' : 'Creando cuenta…';
        const r = await (mode === 'login' ? Cloud.login(name, pass) : Cloud.register(name, pass));
        btn.disabled = false; btn.textContent = mode === 'login' ? 'Entrar' : 'Crear cuenta';
        if (!r.ok || !r.token) return fail(Cloud.errorText(r));
        try { localStorage.setItem(TOKEN_KEY, r.token); } catch { }
        return done(r.username);
      }
      const users = readUsers();
      try {
        if (mode === 'register') {
          if (users[name]) return fail('Ese usuario ya existe en este dispositivo. Inicien sesión.');
          if (pass !== pw2.value) return fail('Las contraseñas no coinciden.');
          const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
          users[name] = { salt, hash: await hashPass(pass, salt), created: Date.now() };
          // La primera cuenta del dispositivo se queda con el progreso que ya tenían sin cuenta.
          const legacy = localStorage.getItem('querencia2');
          if (legacy && Object.keys(users).length === 1 && !localStorage.getItem('querencia2:' + name)) localStorage.setItem('querencia2:' + name, legacy);
          writeUsers(users); return done(name);
        }
        const rec = users[name];
        if (rec?.lockUntil > Date.now()) return fail(`Demasiados intentos. Esperen ${Math.ceil((rec.lockUntil - Date.now()) / 1000)} segundos.`);
        if (!rec || await hashPass(pass, rec.salt) !== rec.hash) {
          if (rec) { rec.fails = (rec.fails || 0) + 1; if (rec.fails >= 5) { rec.fails = 0; rec.lockUntil = Date.now() + 60000; } writeUsers(users); }
          return fail('Usuario o contraseña incorrectos.');
        }
        rec.fails = 0; rec.lockUntil = 0; writeUsers(users); done(name);
      } finally { btn.disabled = false; }
    };
    $('#authGuest').onclick = () => done(GUEST);
    if (matchMedia('(min-width: 761px)').matches) setTimeout(() => u.focus(), 60);
  });
}
async function logout() {
  if (CLOUD_ON) { await pushNow(); await Cloud.logout(TOKEN); }
  try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(TOKEN_KEY); } catch { }
  sessionStorage.removeItem('q2_x'); location.reload();
}
const accountHTML = () => `<div class="panel"><b>Cuenta</b><p class="muted" style="font-size:.9rem;margin:4px 0 10px">${USER === GUEST ? 'Están jugando sin cuenta. Su progreso se guarda en este dispositivo.' : `Sesión iniciada como <b>${esc(USER)}</b>.`}${CLOUD_ON ? `<br><span data-sync>${syncText()}</span>` : ''}</p>
  <button class="btn btn-plum-outline btn-sm" data-logout>${USER === GUEST ? 'Iniciar sesión o crear cuenta' : 'Cerrar sesión'}</button></div>`;
document.addEventListener('click', e => { if (e.target.closest('[data-logout]')) logout(); });

const USER = await authGate();

// ------------------------------------------------------------- Estado (uno por cuenta)
const KEY = USER === GUEST ? 'querencia2' : 'querencia2:' + USER;
const DEF = { players: [{ name: 'Ana', g: 'm' }, { name: 'Luis', g: 'h' }], turn: 0, xp: 0, streak: 1, last: null, rounds: { day: '', n: 0 }, total: 0, done: [], daily: {}, adult: false, pin: null, ritual: [], tip: 0, best: 0 };
const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
let S = { ...DEF, ...(readJSON(KEY) || {}) };

// Nube: el progreso se descarga al entrar y se sube unos segundos después de cada cambio.
const TOKEN = localStorage.getItem(TOKEN_KEY);
const CLOUD_ON = CLOUD && USER !== GUEST && !!TOKEN;
const DIRTY_KEY = 'querencia2_dirty:' + USER;
let syncState = 'ok', pushTimer = null;
const syncText = () => ({ ok: 'Progreso guardado en la nube.', pend: 'Guardando en la nube…', off: 'Sin conexión: se guardará en la nube cuando vuelva internet.' })[syncState];
const setSync = (st) => { syncState = st; $$('[data-sync]').forEach(e => e.textContent = syncText()); };
// Si jugaron en dos dispositivos sin conexión, se conserva lo mejor de cada uno.
const mergeState = (r, l) => ({
  ...r, ...l, xp: Math.max(r.xp || 0, l.xp || 0), total: Math.max(r.total || 0, l.total || 0), best: Math.max(r.best || 0, l.best || 0),
  done: [...new Set([...(r.done || []), ...(l.done || [])])], daily: { ...(r.daily || {}), ...(l.daily || {}) },
});
async function pushNow(keepalive = false) {
  clearTimeout(pushTimer); pushTimer = null;
  if (!CLOUD_ON || !localStorage.getItem(DIRTY_KEY)) return;
  setSync('pend');
  const r = await Cloud.save(TOKEN, S, keepalive);
  if (r.ok) { localStorage.removeItem(DIRTY_KEY); setSync('ok'); }
  else if (r.error === 'sesion') sessionEnded();
  else setSync('off');
}
function sessionEnded() {
  try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(SESSION_KEY); } catch { }
  sessionStorage.setItem('q2_expired', '1'); location.reload();
}
if (CLOUD_ON) {
  const r = await Cloud.load(TOKEN);
  if (r.ok) {
    const remote = r.data && typeof r.data === 'object' && Object.keys(r.data).length ? r.data : null;
    const local = readJSON(KEY), dirty = localStorage.getItem(DIRTY_KEY);
    if (!remote) {
      // Primera vez en la nube: suben el progreso que ya tenían en este dispositivo (con cuenta local o sin cuenta).
      S = { ...DEF, ...(local || readJSON('querencia2') || {}) };
      try { localStorage.setItem(DIRTY_KEY, '1'); } catch { }
    } else if (dirty && local) S = { ...DEF, ...mergeState(remote, local) };
    else S = { ...DEF, ...remote };
  } else if (r.error === 'sesion') { sessionEnded(); await new Promise(() => { }); }
  else setSync('off');
  addEventListener('online', () => pushNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushNow(true); });
  addEventListener('pagehide', () => pushNow(true));
}
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { }
  if (CLOUD_ON) { try { localStorage.setItem(DIRTY_KEY, '1'); } catch { } clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 1500); }
};
(function dailyVisit() {
  const t = dayStr(), y = dayStr(new Date(Date.now() - 864e5));
  if (S.last !== t) { S.streak = S.last === y ? S.streak + 1 : 1; S.last = t; }
  if (S.rounds.day !== t) S.rounds = { day: t, n: 0 };
  save();
})();
const P = (i) => S.players[i];
const nm = (i) => esc(P(i).name);

// ------------------------------------------------------------- Progreso
const xpNeed = (lv) => 60 + lv * 40;
function levelInfo(xp = S.xp) { let lv = 1, r = xp; while (r >= xpNeed(lv)) { r -= xpNeed(lv); lv++; } const rank = [...X.RANKS].reverse().find(k => lv >= k[0])[1]; return { lv, cur: r, need: xpNeed(lv), pct: r / xpNeed(lv), rank }; }
function addXP(n) {
  const a = levelInfo().lv; S.xp += n; const b = levelInfo(); save(); paintProgress();
  if (b.lv > a) { toast(`Subieron a nivel ${b.lv}. Rango: ${b.rank}.`); confetti(); }
}
function round() {
  S.turn = 1 - S.turn; S.rounds.n++; S.total++; save(); paintCounters(true);
}
function paintProgress() {
  const li = levelInfo();
  $('#lvlNum').textContent = 'Nv. ' + li.lv;
  $('#lvlBar').style.width = (li.pct * 100) + '%';
  $('#cRank').textContent = 'Rango: ' + li.rank;
}
function paintCounters(bump) {
  $('#cTurn').textContent = P(S.turn).name;
  $('#cStreak').textContent = S.streak;
  $('#cStreakNote').textContent = S.streak >= 7 ? '¡Semana perfecta!' : S.streak >= 3 ? '¡Van muy bien!' : 'Vuelvan mañana';
  $('#cRounds').textContent = S.rounds.n;
  if (bump) $$('.counter').forEach(c => { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); });
  paintProgress();
}

// ------------------------------------------------------------- Toasts y confeti
function toast(msg, ms = 2800) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = msg; $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, ms);
}
function confetti(n = 90) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;z-index:95;pointer-events:none';
  const d = Math.min(devicePixelRatio || 1, 2); c.width = innerWidth * d; c.height = innerHeight * d; document.body.appendChild(c);
  const x = c.getContext('2d'); x.scale(d, d);
  const cols = ['#FF5E7E', '#2D1B2E', '#FFB3C2', '#F7EDE6', '#E8466A'];
  const ps = Array.from({ length: n }, () => ({ x: innerWidth / 2, y: innerHeight / 2.6, vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 3, s: 5 + Math.random() * 7, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: pick(cols) }));
  let f = 0;
  (function loop() { x.clearRect(0, 0, innerWidth, innerHeight); for (const p of ps) { p.x += p.vx; p.y += p.vy; p.vy += .35; p.vx *= .99; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); } if (++f < 110) requestAnimationFrame(loop); else c.remove(); })();
}

// =====================================================================
//  MODAL
// =====================================================================
const M = { id: null, level: 's', cleanup: null };
function openModal({ eyebrow = '', title = '', wide = false }) {
  M.cleanup && M.cleanup(); M.cleanup = null;
  $('#mEyebrow').textContent = eyebrow; $('#mTitle').textContent = title;
  $('#mLevels').innerHTML = ''; $('.sheet').classList.toggle('wide', wide);
  const m = $('#modal'); m.hidden = false; document.body.classList.add('lock');
  // Cuerpo nuevo en cada apertura: los temporizadores de un juego anterior no pueden escribir en el nuevo.
  const old = $('#mBody'), nb = old.cloneNode(false); old.replaceWith(nb);
  return nb;
}
function closeModal() {
  M.cleanup && M.cleanup(); M.cleanup = null; M.id = null;
  $('#modal').hidden = true; document.body.classList.remove('lock');
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
}
$$('[data-close]').forEach(b => b.addEventListener('click', closeModal));
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

// ------------------------------------------------------------- Niveles y +18 con PIN
const LV = { s: 'Suave', m: 'Medio', x: '+18' };
async function hashPin(pin) {
  const data = new TextEncoder().encode('querencia·' + pin);
  if (crypto?.subtle) { const h = await crypto.subtle.digest('SHA-256', data); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  return 'f' + hashStr('querencia·' + pin).toString(16);
}
const unlocked = () => S.adult && sessionStorage.getItem('q2_x') === '1';
function gateAdult(body, onOk, onCancel) {
  const first = !S.adult || !S.pin;
  body.innerHTML = `<div class="panel plum" style="max-width:460px;margin:0 auto">
    <p class="eyebrow light">${ICON.lock.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Contenido protegido</p>
    <h3 style="margin-bottom:10px">${first ? 'Activar nivel +18' : 'Ingresa su PIN'}</h3>
    <p style="opacity:.8;margin-bottom:16px">${first ? 'Confirmen que ambos son mayores de 18 años y creen un PIN de 4 números para que nadie más abra este nivel en este dispositivo.' : 'Escriban el PIN de 4 números para abrir el nivel +18.'}</p>
    ${first ? '<label class="toggle" id="ageOk" style="color:var(--cream)"><i></i>Ambos somos mayores de 18 y todo es con consentimiento</label><div class="sp"></div>' : ''}
    <div class="field"><input class="input pin-in" id="pinIn" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="••••" autocomplete="off"></div>
    ${first ? '<div class="field"><input class="input pin-in" id="pinIn2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="Repetir" autocomplete="off"></div>' : ''}
    <p id="pinErr" style="color:#FFB3C2;min-height:1.4em;font-size:.88rem"></p>
    <div class="acts"><button class="btn btn-light" id="pinCancel">Volver</button><button class="btn btn-coral" id="pinOk">${first ? 'Activar' : 'Entrar'}</button></div></div>`;
  let age = false;
  $('#ageOk', body)?.addEventListener('click', e => { age = !age; e.currentTarget.classList.toggle('on', age); });
  $('#pinIn', body).focus();
  $('#pinCancel', body).onclick = onCancel;
  $('#pinOk', body).onclick = async () => {
    const p = $('#pinIn', body).value, err = $('#pinErr', body);
    if (!/^\d{4}$/.test(p)) return err.textContent = 'El PIN debe tener 4 números.';
    if (first) {
      if (!age) return err.textContent = 'Confirmen que ambos son mayores de edad.';
      if (p !== $('#pinIn2', body).value) return err.textContent = 'Los PIN no coinciden.';
      S.adult = true; S.pin = await hashPin(p); save();
    } else {
      const fails = +(sessionStorage.getItem('q2_f') || 0);
      if (fails >= 5) return err.textContent = 'Demasiados intentos. Cierra y vuelve a intentarlo más tarde.';
      if (await hashPin(p) !== S.pin) { sessionStorage.setItem('q2_f', fails + 1); vib([40, 40, 40]); return err.textContent = `PIN incorrecto. Te quedan ${4 - fails} intentos.`; }
    }
    sessionStorage.setItem('q2_x', '1'); sessionStorage.removeItem('q2_f'); toast('Nivel +18 desbloqueado en este dispositivo.'); onOk();
  };
}

// =====================================================================
//  COMPONENTES DE JUEGO
// =====================================================================
const fill = (t, actor) => esc(t.replace(/^[HM]\|/, '')).replaceAll('{p}', `<strong>${nm(1 - actor)}</strong>`).replaceAll('{y}', `<strong>${nm(actor)}</strong>`);
const genderOk = (t, g) => !(t.startsWith('H|') && g !== 'h') && !(t.startsWith('M|') && g !== 'm');
const dots = (n, max) => `<div class="dots">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
const scoreHTML = (sc, turn, labels) => `<div class="score">${[0, 1].map(i => `<div class="pl ${turn === i ? 'on' : ''}"><span>${nm(i)}</span><b>${labels ? labels[i] : sc[i]}</b></div>`).join('')}</div>`;
let cardSeq = 0;
function cardHTML(kind, text, lvl = 's', foot = '') {
  const id = 'fc' + (++cardSeq);
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.classList.add('on')));
  return `<div class="card-wrap"><div class="flip" id="${id}"><div class="face back"><span>Querencia</span></div>
    <div class="face front ${lvl}"><span class="k">${esc(kind)}</span><div class="t">${text}</div>${foot ? `<span class="f">${foot}</span>` : ''}</div></div></div>`;
}
const optHTML = (o, i, cls = '') => `<button class="opt ${cls}" data-i="${i}"><span class="l">${LETTERS[i] || i + 1}</span><span>${esc(o)}</span></button>`;
const FORFEIT = { s: 'Penitencia: dale a {p} un beso en la mejilla y un cumplido.', m: 'Penitencia: un sorbo de tu bebida o un beso de 10 segundos a {p}.', x: 'Penitencia: fuera una prenda. Sin discusión.' };

function endScreen(body, { winner = null, title, lines = [], penalty = false, again, level = 's', xp = 25 }) {
  addXP(xp); round(); confetti();
  const pen = penalty && winner !== null ? pick(B.PENALTY[level]) : null;
  body.innerHTML = `<div class="center"><p class="eyebrow">Fin de la partida</p>
    <h3 class="big-title">${title || (winner === null ? 'Empate de amor' : `Gana ${nm(winner)}`)}</h3>
    ${lines.map(l => `<p class="muted">${l}</p>`).join('')}</div><div class="sp"></div>
    ${pen ? `<div class="panel coral center"><p class="eyebrow" style="color:#fff;opacity:.85">Castigo para ${nm(1 - winner)}</p><p style="font-family:var(--serif);font-size:1.3rem">${esc(pen)}</p></div><div class="sp"></div>` : ''}
    <p class="center muted" style="font-size:.9rem">+${xp} puntos de experiencia para la pareja</p><div class="sp"></div>
    <div class="acts"><button class="btn btn-plum-outline" data-close-end>Salir</button><button class="btn btn-coral" data-again>Jugar otra vez</button></div>`;
  $('[data-close-end]', body).onclick = closeModal;
  $('[data-again]', body).onclick = again;
}

// ------------------------------------------------------------- Motor: los dos a la vez (tests simultáneos)
function fmt(t, v) { return t.replaceAll('{a}', `<b>${esc(v.a)}</b>`).replaceAll('{b}', `<b>${esc(v.b)}</b>`).replaceAll('{n}', v.n ?? ''); }
function duo(body, cfg) {
  // cfg: qs [{q,o,sub?}], mode 'same'|'guess', subject (guess), paneSub(i), result(st), again
  const st = { i: 0, ans: [[], []], cur: [null, null], f2f: false, run: { t: null, n: 0 }, quip: null, quipCls: '' };
  const N = cfg.qs.length;
  const render = () => {
    const q = cfg.qs[st.i], both = st.cur[0] !== null && st.cur[1] !== null;
    body.innerHTML = `${dots(st.i, N)}<div class="duo-q"><p class="eyebrow">${cfg.label || 'Respondan a la vez'} · ${st.i + 1} de ${N}</p><h3 class="q">${esc(q.q)}</h3></div>
      ${st.quip ? `<div class="quip ${st.quipCls}"><span>${st.quip}</span></div>` : `<div class="quip"><span>${fmt(cfg.intro || 'Elijan al mismo tiempo, sin mirar la respuesta del otro.', { a: P(0).name, b: P(1).name })}</span></div>`}
      <div class="duo ${st.f2f ? 'face2face' : ''}">${[0, 1].map(i => `<div class="pane ${st.cur[i] !== null && !both ? 'locked' : ''} ${both ? 'reveal' : ''}" data-p="${i}">
        <div class="pane-h"><b>${nm(i)}</b><small>${esc(cfg.paneSub ? cfg.paneSub(i) : 'Tu respuesta')}</small></div>
        <div class="opts">${(cfg.optsFor ? cfg.optsFor(q, i) : q.o).map((o, k) => optHTML(o, k, both && st.cur[i] === k ? (cfg.mode === 'guess' && i !== cfg.subject ? (st.cur[0 + (cfg.subject === 0 ? 0 : 1)] === k ? 'ok' : 'bad') : 'sel') : '')).join('')}</div>
        <div class="lockmsg">Respuesta guardada.<br>Esperando a ${nm(1 - i)}…</div></div>`).join('')}</div>
      <div class="duo-tools"><button class="toggle ${st.f2f ? 'on' : ''}" id="f2f"><i></i>Frente a frente</button>
        ${both ? `<button class="btn btn-coral" id="dNext">${st.i + 1 >= N ? 'Ver resultado' : 'Siguiente'}</button>` : ''}</div>`;
    $('#f2f', body).onclick = () => { st.f2f = !st.f2f; render(); };
    $$('.pane', body).forEach(pn => {
      const i = +pn.dataset.p;
      $$('.opt', pn).forEach(b => b.onclick = () => {
        if (st.cur[i] !== null) return;
        st.cur[i] = +b.dataset.i; vib();
        if (st.cur[1 - i] === null) { st.quip = fmt(pick(X.QUIPS.wait), { a: P(i).name, b: P(1 - i).name }); st.quipCls = ''; }
        else reveal();
        render();
      });
    });
    $('#dNext', body) && ($('#dNext', body).onclick = next);
  };
  const reveal = () => {
    const [a, b] = st.cur; addXP(2);
    if (cfg.mode === 'guess') {
      const s = cfg.subject, ok = st.cur[s] === st.cur[1 - s];
      st.quip = fmt(pick(ok ? X.QUIPS.guessOk : X.QUIPS.guessBad), { a: P(s).name, b: P(1 - s).name }); st.quipCls = ok ? 'same' : 'diff';
      return;
    }
    const same = cfg.isSame ? cfg.isSame(a, b, cfg.qs[st.i]) : a === b, t = same ? 'same' : 'diff';
    st.run = st.run.t === t ? { t, n: st.run.n + 1 } : { t, n: 1 };
    const who = Math.random() < .5 ? 0 : 1;
    const pool = st.run.n >= 3 ? (same ? X.QUIPS.streakSame : X.QUIPS.streakDiff) : X.QUIPS[t];
    st.quip = fmt(pick(pool), { a: P(who).name, b: P(1 - who).name, n: st.run.n }); st.quipCls = t;
  };
  const next = () => {
    st.ans[0].push(st.cur[0]); st.ans[1].push(st.cur[1]); st.cur = [null, null]; st.quip = null;
    if (++st.i >= N) { body.innerHTML = cfg.result(st); animate(body); bindEnd(body, cfg); addXP(25); round(); confetti(); return; }
    render();
  };
  render();
}
function bindEnd(body, cfg) {
  $('[data-again]', body) && ($('[data-again]', body).onclick = cfg.again);
  $('[data-swap]', body) && ($('[data-swap]', body).onclick = cfg.swap);
  $('[data-close-end]', body) && ($('[data-close-end]', body).onclick = closeModal);
  $('[data-copy]', body) && ($('[data-copy]', body).onclick = async (e) => { const v = $('[data-link]', body).value; try { await navigator.clipboard.writeText(v); toast('Enlace copiado. Envíalo a tu pareja.'); } catch { $('[data-link]', body).select(); toast('Selecciona y copia el enlace.'); } });
}
function animate(root) { requestAnimationFrame(() => requestAnimationFrame(() => { $$('.bar i[data-w]', root).forEach(b => b.style.width = b.dataset.w + '%'); $$('.ring', root).forEach(a => a.style.strokeDashoffset = a.dataset.t); })); }
function gauge(pct, big, small) {
  const r = 88, c = 2 * Math.PI * r;
  return `<div class="gauge"><svg width="200" height="200"><circle cx="100" cy="100" r="${r}" stroke="rgba(45,27,46,.08)" stroke-width="14" fill="none"/><circle class="ring" cx="100" cy="100" r="${r}" stroke="#FF5E7E" stroke-width="14" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-t="${c * (1 - pct)}" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)"/></svg><div class="v"><div><b>${big}</b><small>${small}</small></div></div></div>`;
}
const endButtons = (extra = '') => `<div class="sp"></div><div class="acts"><button class="btn btn-plum-outline" data-close-end>Salir</button>${extra}<button class="btn btn-coral" data-again>Jugar otra vez</button></div>`;

// ------------------------------------------------------------- Motor: un jugador (modo dos celulares por enlace)
function solo(body, { qs, who, label, onDone }) {
  let i = 0; const ans = [];
  const render = () => {
    const q = qs[i];
    body.innerHTML = `${dots(i, qs.length)}<p class="eyebrow center">${esc(label)} · ${i + 1} de ${qs.length}</p><h3 class="q">${esc(q.q)}</h3>
      <div class="opts">${q.o.map((o, k) => optHTML(o, k)).join('')}</div>
      <div class="quip"><span>${esc(who)}, ${pick(['tu pareja responderá lo mismo en su celular. ¿Coincidirán?', 'responde con el corazón: después se comparan.', 'nada de responder lo que crees que tu pareja quiere oír.', 'piensa rápido: la primera respuesta suele ser la verdadera.'])}</span></div>`;
    $$('.opt', body).forEach(b => b.onclick = () => { b.classList.add('sel'); vib(); ans.push(+b.dataset.i); setTimeout(() => (++i >= qs.length ? onDone(ans) : render()), 200); });
  };
  render();
}
const enc = (a) => a.join('');
const dec = (s) => (s || '').split('').map(Number);
const linkFor = (params) => `${location.origin}${location.pathname}?${new URLSearchParams(params)}`;

// =====================================================================
//  JUEGOS
// =====================================================================
const G = {};

// ------------------------------------------------------------- Verdad o Reto
G.vr = {
  title: 'Verdad o Reto', eyebrow: 'Destacado · por turnos', levels: 'smx', modes: ['Un dispositivo', 'Por turnos'],
  how: ['Por turnos, cada uno elige <b>Verdad</b> o <b>Reto</b>.', 'Las cartas te nombran y se adaptan a si eres él o ella.', 'Verdad cumplida suma 1 punto; reto cumplido suma 2.', 'Si pasas, pagas una penitencia. Tienen 3 cambios de carta por partida.', 'Gana quien tenga más puntos tras 12 cartas.'],
  start(body, lv) {
    const st = { t: S.turn, r: 0, max: 12, sc: [0, 0], card: null, uT: [], uD: [], swaps: 3 };
    const pools = (k, g) => (k === 'v' ? B.TRUTHS[lv] : [...B.DARES[lv], ...Object.values(B.PACKS).filter(p => p.level === lv).flatMap(p => p.cards)]).filter(t => genderOk(t, g));
    const draw = (k) => {
      const list = pools(k, P(st.t).g), key = k === 'v' ? 'uT' : 'uD';
      let free = list.map((_, i) => i).filter(i => !st[key].includes(i)); if (!free.length) { st[key] = []; free = list.map((_, i) => i); }
      const i = pick(free); st[key].push(i); st.card = { k, t: list[i] }; render();
    };
    const next = (gain) => {
      if (gain) { st.sc[st.t] += gain; addXP(5); }
      st.r++; st.card = null; st.t = 1 - st.t; S.turn = st.t; save(); paintCounters();
      if (st.r >= st.max) return endScreen(body, { winner: st.sc[0] === st.sc[1] ? null : st.sc[0] > st.sc[1] ? 0 : 1, lines: [`Puntaje final: ${st.sc[0]} a ${st.sc[1]}`], penalty: true, level: lv, again: () => G.vr.start(body, lv) });
      render();
    };
    const render = () => {
      let h = scoreHTML(st.sc, st.t) + dots(st.r, st.max);
      if (!st.card) h += `<p class="turn">Turno de <b>${nm(st.t)}</b>. ¿Qué eliges?</p><div class="opts"><button class="opt big" data-k="v">Verdad<small style="font-family:var(--sans);font-size:.8rem;font-weight:500;color:var(--muted)">1 punto</small></button><button class="opt big" data-k="r">Reto<small style="font-family:var(--sans);font-size:.8rem;font-weight:500;color:var(--muted)">2 puntos</small></button></div>`;
      else h += cardHTML(st.card.k === 'v' ? 'Verdad' : 'Reto', fill(st.card.t, st.t), lv, `${nm(st.t)} · ${st.card.k === 'v' ? '1 punto' : '2 puntos'}`) +
        `<div class="acts"><button class="btn btn-plum-outline" data-a="pass">Paso</button><button class="btn btn-soft btn-sm" data-a="swap" ${st.swaps ? '' : 'disabled'}>Cambiar (${st.swaps})</button><button class="btn btn-coral" data-a="ok">Cumplido</button></div>`;
      body.innerHTML = h;
      $$('[data-k]', body).forEach(b => b.onclick = () => draw(b.dataset.k));
      $('[data-a=ok]', body) && ($('[data-a=ok]', body).onclick = () => { vib(20); next(st.card.k === 'v' ? 1 : 2); });
      $('[data-a=pass]', body) && ($('[data-a=pass]', body).onclick = () => { toast(fill(FORFEIT[lv], st.t), 3600); next(0); });
      $('[data-a=swap]', body) && ($('[data-a=swap]', body).onclick = () => { st.swaps--; draw(st.card.k); });
    };
    render();
  },
};

// ------------------------------------------------------------- Qué tanto me conoces
G.know = {
  title: 'Qué tanto me conoces', eyebrow: 'Los dos a la vez', levels: false, modes: ['Los dos a la vez', 'Misma pantalla'],
  how: ['Uno es el <b>protagonista</b> y responde sobre sí mismo.', 'Al mismo tiempo, el otro intenta <b>adivinar</b> qué respondió.', 'Las respuestas se ocultan hasta que los dos eligen.', 'Cada acierto suma. Al final pueden cambiar los roles.'],
  start(body, lv, opts = {}) {
    const s = opts.subject ?? 0;
    const qs = shuffle([...B.KNOW, ...X.KNOW_EXTRA]).slice(0, 8);
    duo(body, {
      qs, mode: 'guess', subject: s, label: `Sobre ${P(s).name}`,
      intro: `${P(s).name} responde la verdad. ${P(1 - s).name} intenta adivinar. ¡A la vez!`,
      paneSub: (i) => i === s ? 'Responde sobre ti' : `Adivina a ${P(s).name}`,
      result: (st) => {
        const ok = qs.filter((_, i) => st.ans[s][i] === st.ans[1 - s][i]).length, pct = ok / qs.length;
        return `<div class="center">${gauge(pct, `${ok}/${qs.length}`, 'aciertos')}<h3 class="big-title">${nm(1 - s)} ${pct >= .75 ? 'te conoce de memoria' : pct >= .5 ? 'te conoce bastante bien' : 'tiene mucho por descubrir'}</h3></div>
          <div class="res-list">${qs.map((q, i) => { const a = st.ans[s][i], b = st.ans[1 - s][i]; return `<div class="res-item ${a === b ? 'ok' : ''}"><div><b>${esc(q.q)}</b><span>${nm(s)}: ${esc(q.o[a])}${a === b ? ' · acertado' : ` · ${nm(1 - s)} dijo: ${esc(q.o[b])}`}</span></div></div>`; }).join('')}</div>
          ${endButtons(`<button class="btn btn-soft" data-swap>Cambiar roles</button>`)}`;
      },
      again: () => G.know.start(body, lv, { subject: s }), swap: () => G.know.start(body, lv, { subject: 1 - s }),
    });
  },
};

// ------------------------------------------------------------- Preguntas profundas
G.deep = {
  title: 'Preguntas profundas', eyebrow: 'Para conocerse', levels: 'smx',
  how: ['Elijan una categoría: Nosotros, Sueños, Infancia, Valores, Divertidas, Íntimas o Pasión (+18).', 'Uno pregunta y el otro responde. Luego cambian.', 'No hay respuestas incorrectas: escuchen sin juzgar.', 'Cada pregunta respondida suma experiencia.'],
  start(body, lv) {
    const allow = { s: ['s'], m: ['s', 'm'], x: ['s', 'm', 'x'] }[lv];
    let cat = null, deck = [], i = 0, t = S.turn, n = 0;
    const render = () => {
      if (!cat) {
        body.innerHTML = `<p class="turn">Elijan una categoría</p><div class="opts">${Object.entries(B.DEEP).filter(([, c]) => allow.includes(c.level)).map(([k, c]) => `<button class="opt big" data-c="${k}">${esc(c.name)}<small style="font-family:var(--sans);font-size:.78rem;font-weight:500;color:var(--muted)">${c.q.length} preguntas</small></button>`).join('')}</div>`;
        $$('[data-c]', body).forEach(b => b.onclick = () => { cat = b.dataset.c; deck = shuffle(B.DEEP[cat].q); i = 0; render(); });
        return;
      }
      const c = B.DEEP[cat];
      body.innerHTML = `${dots(n % 10, 10)}<p class="turn"><b>${nm(1 - t)}</b> pregunta y responde <b>${nm(t)}</b></p>${cardHTML(c.name, esc(deck[i % deck.length]), c.level)}
        <div class="acts"><button class="btn btn-plum-outline" data-a="cat">Cambiar categoría</button><button class="btn btn-coral" data-a="next">Respondida</button></div>`;
      $('[data-a=cat]', body).onclick = () => { cat = null; render(); };
      $('[data-a=next]', body).onclick = () => { addXP(4); n++; i++; t = 1 - t; S.turn = t; save(); paintCounters(); if (n >= 10) return endScreen(body, { title: 'Diez preguntas: hoy se conocen un poco más', again: () => G.deep.start(body, lv) }); render(); };
    };
    render();
  },
};

// ------------------------------------------------------------- Ruleta (componente)
function wheelHTML(labels) {
  const N = labels.length, step = 360 / N, cols = ['#FF5E7E', '#2D1B2E', '#E8466A', '#4A2E4C'];
  const grad = labels.map((_, i) => `${cols[i % 4]} ${i * step}deg ${(i + 1) * step}deg`).join(',');
  return `<div class="wheel-box"><div class="wheel-pin"></div><div class="wheel" style="background:conic-gradient(${grad})">
    ${labels.map((l, i) => `<div class="lab" style="transform:rotate(${i * step + step / 2 - 90}deg)">${esc(l)}</div>`).join('')}</div><div class="wheel-hub">${ICON.heart}</div></div>`;
}
function spinWheel(body, N, state, done) {
  const w = $('.wheel', body); const step = 360 / N;
  state.angle += 1440 + Math.floor(Math.random() * 360);
  w.style.transform = `rotate(${state.angle}deg)`;
  const idx = Math.floor(((360 - (state.angle % 360)) % 360) / step);
  setTimeout(() => { vib(30); done(idx); }, 4500);
}

// ------------------------------------------------------------- Ruleta de citas
const CAT_LABEL = { casa: 'En casa', aire: 'Aire libre', barata: 'Económica', romantica: 'Romántica', aventura: 'Aventura', creativa: 'Creativa', picante: 'Picante' };
G.roulette = {
  title: 'Ruleta de citas', eyebrow: 'Que decida la suerte', levels: false,
  how: ['Giren la ruleta: elige un tipo de cita.', 'Les mostramos una idea concreta de ese tipo, de su lista de 100.', 'Si les gusta, márquenla como hecha cuando la cumplan.', 'Las citas picantes solo aparecen si desbloquearon el nivel +18.'],
  start(body) {
    const cats = Object.keys(CAT_LABEL).filter(c => c !== 'picante' || unlocked());
    const labels = [...cats.map(c => CAT_LABEL[c]), 'Sorpresa'];
    const st = { angle: 0, busy: false };
    body.innerHTML = `${wheelHTML(labels)}<div id="rRes" style="min-height:40px"></div><div class="acts"><button class="btn btn-coral" id="rSpin">Girar la ruleta</button></div>`;
    $('#rSpin', body).onclick = () => {
      if (st.busy) return; st.busy = true; $('#rRes', body).innerHTML = '';
      spinWheel(body, labels.length, st, (idx) => {
        st.busy = false;
        const cat = idx < cats.length ? cats[idx] : pick(cats);
        const pool = B.DATES.filter(d => d.cat === cat && !S.done.includes('c' + d.id));
        const d = pick(pool.length ? pool : B.DATES.filter(x => x.cat === cat));
        $('#rRes', body).innerHTML = `<div class="panel plum center" style="animation:pop .4s"><p class="eyebrow light">${esc(labels[idx])} · Cita ${d.id}</p><h3 style="font-size:1.8rem">${esc(d.t)}</h3><p style="opacity:.8;margin-top:6px">${esc(d.d)}</p>
          <div class="sp"></div><button class="btn btn-coral" id="rDone">${S.done.includes('c' + d.id) ? 'Ya la hicieron' : 'Marcar como hecha'}</button></div><div class="sp"></div>`;
        $('#rDone', body).onclick = (e) => { toggleDone('c' + d.id, true); e.target.textContent = 'Hecha'; e.target.disabled = true; };
        addXP(3);
      });
    };
  },
};

// ------------------------------------------------------------- Reto del día
G.daily = {
  title: 'Reto del día', eyebrow: 'Uno nuevo cada día', levels: 'smx',
  how: ['Cada día hay un reto distinto para la pareja, igual para todos los niveles que elijan.', 'Cúmplanlo antes de que termine el día y márquenlo.', 'Cada reto cumplido suma experiencia y mantiene su racha.', 'Mañana a las 00:00 aparece uno nuevo.'],
  start(body, lv) {
    const t = dayStr(), pool = X.DAILY[lv], txt = pool[hashStr(t + lv) % pool.length], key = t + lv, done = !!S.daily[key];
    const now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), h = Math.floor((mid - now) / 36e5), m = Math.floor((mid - now) / 6e4) % 60;
    body.innerHTML = `${cardHTML(`Reto de hoy · ${LV[lv]}`, esc(txt), lv, `Quedan ${h} h ${m} min`)}
      <div class="acts"><button class="btn btn-coral" id="dDone" ${done ? 'disabled' : ''}>${done ? 'Reto cumplido' : 'Lo cumplimos'}</button></div>
      <p class="center muted" style="margin-top:14px;font-size:.9rem">Racha actual: <b>${S.streak} días</b> · Rondas hoy: <b>${S.rounds.n}</b></p>`;
    $('#dDone', body).onclick = () => { S.daily[key] = true; save(); addXP(30); round(); confetti(); toast('Reto del día cumplido. +30 de experiencia.'); G.daily.start(body, lv); };
  },
};

// ------------------------------------------------------------- Test de compatibilidad (a la vez o en dos celulares)
const compatQs = (seed) => { const r = rng(seed); return shuffle(Object.keys(B.COMPAT_AREAS).flatMap(a => shuffle(B.COMPAT.filter(q => q.a === a), r).slice(0, 2)), r); };
function compatResult(qs, A, Bn, nA, nB) {
  const areas = {}, items = [];
  qs.forEach((q, i) => { const d = Math.abs(A[i] - Bn[i]); const s = d === 0 ? 1 : d === 1 ? .62 : d === 2 ? .3 : .12; (areas[q.a] ||= []).push(s); items.push({ q, a: A[i], b: Bn[i], s }); });
  const all = items.map(x => x.s), total = Math.round(all.reduce((x, y) => x + y, 0) / all.length * 100);
  S.best = Math.max(S.best || 0, total); save();
  const tier = total >= 85 ? 'Almas gemelas' : total >= 70 ? 'Gran equipo' : total >= 55 ? 'Se complementan' : total >= 40 ? 'Opuestos que se atraen' : 'Chispa y desafío';
  const strong = items.filter(x => x.s === 1).slice(0, 3), talk = items.filter(x => x.s < .5).slice(0, 3);
  return `<div class="center">${gauge(total / 100, total + '%', 'compatibles')}<h3 class="big-title">${tier}</h3><p class="muted">${esc(nA)} y ${esc(nB)}</p></div><div class="sp"></div>
    <div class="panel"><div class="bars">${Object.entries(areas).map(([k, v]) => { const p = Math.round(v.reduce((x, y) => x + y, 0) / v.length * 100); return `<div class="bar-row"><div class="lbl"><span>${esc(B.COMPAT_AREAS[k].name)}</span><b>${p}%</b></div><div class="bar"><i data-w="${p}"></i></div></div>`; }).join('')}</div></div>
    ${strong.length ? `<h4 style="margin:20px 0 4px">Donde coinciden</h4><div class="res-list">${strong.map(x => `<div class="res-item ok"><div><b>${esc(x.q.q)}</b><span>Los dos: ${esc(x.q.o[x.a])}</span></div></div>`).join('')}</div>` : ''}
    ${talk.length ? `<h4 style="margin:20px 0 4px">Para conversar esta noche</h4><div class="res-list">${talk.map(x => `<div class="res-item"><div><b>${esc(x.q.q)}</b><span>${esc(nA)}: ${esc(x.q.o[x.a])} · ${esc(nB)}: ${esc(x.q.o[x.b])}</span></div></div>`).join('')}</div>` : ''}`;
}
function linkGame(body, { id, qs, seed, title, resultFn, link, extra = {} }) {
  // link: {a, n, b, m} desde la URL, o vacío para empezar
  if (link?.a && link?.b) { body.innerHTML = resultFn(dec(link.a), dec(link.b), link.n, link.m) + endButtons(); animate(body); bindEnd(body, { again: () => openGame(id) }); return; }
  body.innerHTML = `<div class="panel"><div class="field"><label>${link?.a ? `${esc(link.n)} ya respondió. ¿Cómo te llamas?` : '¿Cómo te llamas?'}</label><input class="input" id="lnName" value="${esc(link?.a ? P(1).name : P(0).name)}" maxlength="24"></div>
    <button class="btn btn-coral btn-block" id="lnGo">${link?.a ? 'Responder y ver resultado' : 'Empezar en mi celular'}</button></div>`;
  $('#lnGo', body).onclick = () => {
    const me = $('#lnName', body).value.trim() || 'Yo';
    solo(body, {
      qs, who: me, label: title, onDone: (ans) => {
        addXP(25); round();
        if (link?.a) {
          const share = linkFor({ j: id, s: seed, ...extra, a: link.a, n: link.n, b: enc(ans), m: me });
          body.innerHTML = resultFn(dec(link.a), ans, link.n, me) + `<div class="sp"></div><div class="panel"><b>Envíale el resultado a ${esc(link.n)}</b><div class="share"><input data-link readonly value="${esc(share)}"><button class="btn btn-coral btn-sm" data-copy>Copiar</button></div>
            <a class="btn btn-plum btn-sm" style="margin-top:10px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Mira nuestro resultado en Querencia: ' + share)}">Enviar por WhatsApp</a></div>` + endButtons();
          confetti();
        } else {
          const share = linkFor({ j: id, s: seed, ...extra, a: enc(ans), n: me });
          body.innerHTML = `<div class="center"><p class="eyebrow">Listo, ${esc(me)}</p><h3 class="big-title">Ahora le toca a tu pareja</h3><p class="muted">Envíale este enlace. Responderá las mismas preguntas en su celular y los dos verán el resultado.</p></div><div class="sp"></div>
            <div class="panel"><div class="share"><input data-link readonly value="${esc(share)}"><button class="btn btn-coral btn-sm" data-copy>Copiar</button></div>
            <a class="btn btn-plum btn-sm" style="margin-top:10px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Responde este test conmigo en Querencia: ' + share)}">Enviar por WhatsApp</a></div>` + endButtons();
        }
        animate(body); bindEnd(body, { again: () => openGame(id) });
      },
    });
  };
}
function chooseMode(body, onSame, onLink) {
  body.innerHTML = `<p class="turn">¿Cómo quieren responder?</p><div class="opts">
    <button class="opt big" id="mSame">En esta pantalla<small style="font-family:var(--sans);font-size:.82rem;font-weight:500;color:var(--muted)">Los dos a la vez, cada uno en su lado</small></button>
    <button class="opt big" id="mLink">Cada uno en su celular<small style="font-family:var(--sans);font-size:.82rem;font-weight:500;color:var(--muted)">Respondes tú y le envías un enlace</small></button></div>`;
  $('#mSame', body).onclick = onSame; $('#mLink', body).onclick = onLink;
}
G.compat = {
  title: 'Test de compatibilidad', eyebrow: 'Los dos a la vez', levels: false, wide: true,
  how: ['12 preguntas al azar sobre 6 áreas: comunicación, diversión, intimidad, futuro, dinero y rutina.', '<b>En una pantalla:</b> cada uno responde en su lado al mismo tiempo. Las respuestas se ocultan hasta que los dos eligen.', '<b>En dos celulares:</b> respondes tú y le envías un enlace a tu pareja.', 'Mientras responden, la app comenta sus coincidencias… y sus diferencias.', 'Al final: porcentaje, resultado por área y temas para conversar.'],
  start(body, lv, opts = {}) {
    const seed = opts.link?.s ? +opts.link.s : Math.floor(Math.random() * 1e9), qs = compatQs(seed);
    const link = () => linkGame(body, { id: 'compat', qs, seed, title: 'Test de compatibilidad', link: opts.link, resultFn: (A, Bn, nA, nB) => compatResult(qs, A, Bn, nA, nB) });
    if (opts.link) return link();
    chooseMode(body, () => duo(body, {
      qs, label: 'Test de compatibilidad', intro: 'Respondan sobre ustedes mismos, al mismo tiempo. Nada de copiar.',
      isSame: (a, b) => Math.abs(a - b) <= 0, result: (st) => compatResult(qs, st.ans[0], st.ans[1], P(0).name, P(1).name) + endButtons(),
      again: () => G.compat.start(body, lv),
    }), link);
  },
};

// ------------------------------------------------------------- Esto o aquello (a la vez o por enlace)
const ttQs = (seed, lv) => { const r = rng(seed); const T = B.THIS_THAT; const base = lv === 's' ? [...T.s, ...X.THIS_THAT_EXTRA] : lv === 'm' ? [...T.m, ...shuffle(T.s, r).slice(0, 4)] : [...T.x, ...shuffle(T.m, r).slice(0, 3)]; return shuffle(base, r).slice(0, 10).map(o => ({ q: '¿Esto o aquello?', o })); };
function ttResult(qs, A, Bn, nA, nB) {
  const same = qs.filter((_, i) => A[i] === Bn[i]).length, pct = same / qs.length;
  return `<div class="center">${gauge(pct, Math.round(pct * 100) + '%', 'coincidencia')}<h3 class="big-title">${pct >= .8 ? 'Mentes gemelas' : pct >= .6 ? 'Muy conectados' : pct >= .4 ? 'Se complementan' : 'Polos opuestos'}</h3></div>
    <div class="res-list">${qs.map((q, i) => `<div class="res-item ${A[i] === Bn[i] ? 'ok' : ''}"><div><b>${esc(q.o[0])} o ${esc(q.o[1])}</b><span>${esc(nA)}: ${esc(q.o[A[i]])} · ${esc(nB)}: ${esc(q.o[Bn[i]])}</span></div></div>`).join('')}</div>`;
}
G.tt = {
  title: 'Esto o aquello', eyebrow: 'Los dos a la vez', levels: 'smx', wide: true,
  how: ['Aparecen dos opciones. Cada uno elige la suya al mismo tiempo.', 'Pueden jugar en una pantalla o cada uno en su celular con un enlace.', 'La app comenta si coinciden o no.', 'Al final ven su porcentaje de coincidencia.'],
  start(body, lv, opts = {}) {
    const seed = opts.link?.s ? +opts.link.s : Math.floor(Math.random() * 1e9), L = opts.link?.l || lv, qs = ttQs(seed, L);
    const link = () => linkGame(body, { id: 'tt', qs, seed, extra: { l: L }, title: 'Esto o aquello', link: opts.link, resultFn: (A, Bn, nA, nB) => ttResult(qs, A, Bn, nA, nB) });
    if (opts.link) return link();
    chooseMode(body, () => duo(body, { qs, label: 'Esto o aquello', result: (st) => ttResult(qs, st.ans[0], st.ans[1], P(0).name, P(1).name) + endButtons(), again: () => G.tt.start(body, lv) }), link);
  },
};

// ------------------------------------------------------------- ¿Quién es más probable?
G.likely = {
  title: '¿Quién es más probable?', eyebrow: 'Votan los dos a la vez', levels: 'smx',
  how: ['Lean la pregunta.', 'Cada uno vota en su lado de la pantalla, al mismo tiempo y en secreto.', 'Si coinciden, suman conexión; si no, les tocará defender su voto.', 'Al final verán quién “ganó” más categorías.'],
  start(body, lv) {
    const qs = shuffle(B.LIKELY[lv]).slice(0, 10).map(q => ({ q, o: [P(0).name, P(1).name] }));
    duo(body, {
      qs, label: 'Voten', intro: 'Cuenten hasta tres y voten. Sin mirar.', paneSub: () => 'Tu voto',
      result: (st) => {
        const t = [0, 0]; let m = 0; qs.forEach((_, i) => { t[st.ans[0][i]]++; t[st.ans[1][i]]++; if (st.ans[0][i] === st.ans[1][i]) m++; });
        return `<div class="center">${gauge(m / qs.length, `${m}/${qs.length}`, 'coincidencias')}<h3 class="big-title">${t[0] === t[1] ? 'Empate total' : `${nm(t[0] > t[1] ? 0 : 1)} se lleva más votos`}</h3><p class="muted">${nm(0)}: ${t[0]} votos · ${nm(1)}: ${t[1]} votos</p></div>
          <div class="res-list">${qs.map((q, i) => `<div class="res-item ${st.ans[0][i] === st.ans[1][i] ? 'ok' : ''}"><div><b>${esc(q.q)}</b><span>${nm(0)} votó por ${nm(st.ans[0][i])} · ${nm(1)} votó por ${nm(st.ans[1][i])}</span></div></div>`).join('')}</div>${endButtons()}`;
      },
      again: () => G.likely.start(body, lv),
    });
  },
};

// ------------------------------------------------------------- Termómetro de pasión
G.heat = {
  title: 'Termómetro de pasión', eyebrow: 'Deseos compartidos', levels: 'mx',
  how: ['Aparece una propuesta.', 'Cada uno califica en secreto cuánto le apetece: Nada, Algo, Mucho o Ya mismo.', 'Si los dos ponen Mucho o Ya mismo, es un deseo compartido.', 'Al final verán su lista de deseos compartidos.'],
  start(body, lv) {
    const qs = shuffle(lv === 'x' ? [...X.HEAT.x, ...X.HEAT.m] : X.HEAT.m).slice(0, 8).map(q => ({ q, o: ['Nada', 'Algo', 'Mucho', 'Ya mismo'] }));
    duo(body, {
      qs, label: 'Califiquen en secreto', intro: 'Nadie juzga: respondan con sinceridad.', isSame: (a, b) => a >= 2 && b >= 2,
      result: (st) => {
        const hits = qs.filter((_, i) => st.ans[0][i] >= 2 && st.ans[1][i] >= 2);
        return `<div class="center"><p class="eyebrow">Resultado</p><h3 class="big-title">${hits.length} deseos compartidos</h3><p class="muted">${hits.length ? 'Agéndenlos. Ya saben qué hacer.' : 'Sigan explorando: la confianza se construye jugando.'}</p></div>
          <div class="res-list">${hits.map(h => `<div class="res-item ok"><div><b>${esc(h.q)}</b></div></div>`).join('')}</div>${endButtons()}`;
      },
      again: () => G.heat.start(body, lv),
    });
  },
};

// ------------------------------------------------------------- Lenguajes del amor
G.love = {
  title: 'Lenguajes del amor', eyebrow: 'Test para los dos', levels: false, wide: true,
  how: ['Diez preguntas: elijan lo que más les hace sentir amados.', 'Responden los dos a la vez, cada uno en su lado.', 'Descubran el lenguaje del amor de cada uno y cómo hablar el del otro.'],
  start(body) {
    const qs = B.LOVE_LANG_Q.map(p => ({ q: '¿Qué te hace sentir más amado/a?', o: p.map(x => x[0]), k: p.map(x => x[1]) }));
    duo(body, {
      qs, label: 'Lenguajes del amor', intro: 'No hay respuestas correctas. Elijan con el corazón.',
      result: (st) => {
        const top = (i) => { const c = { P: 0, T: 0, R: 0, S: 0, C: 0 }; st.ans[i].forEach((a, k) => c[qs[k].k[a]]++); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
        return `<div class="grid2">${[0, 1].map(i => { const t = top(i), L = B.LOVE_LANG[t[0][0]]; return `<div class="panel ${i ? 'plum' : ''}"><p class="eyebrow ${i ? 'light' : ''}">${nm(i)}</p><h3>${esc(L.name)}</h3><p style="opacity:.8;margin:8px 0 14px;font-size:.92rem">${esc(L.tip)}</p>
          <div class="bars">${t.map(([k, v]) => `<div class="bar-row"><div class="lbl"><span>${esc(B.LOVE_LANG[k].name)}</span><b>${v * 10}%</b></div><div class="bar"><i data-w="${v * 10}"></i></div></div>`).join('')}</div></div>`; }).join('')}</div>${endButtons()}`;
      },
      again: () => G.love.start(body),
    });
  },
};

// ------------------------------------------------------------- Yo nunca nunca
G.never = {
  title: 'Yo nunca nunca', eyebrow: 'Confesiones', levels: 'smx',
  how: ['Lean la frase en voz alta.', 'Quien sí lo haya hecho toca su botón y cumple: un sorbo, la historia completa o, en +18, una prenda.', 'Al final verán quién es el más travieso.'],
  start(body, lv) {
    const deck = shuffle(B.NEVER[lv]).slice(0, 12), conf = [0, 0]; let i = 0, mk = [false, false];
    const render = () => {
      body.innerHTML = scoreHTML(conf, i % 2, conf.map(c => c + ' sí')) + dots(i, deck.length) + cardHTML('Yo nunca nunca', esc(deck[i]), lv, `Lee ${nm(i % 2)}`) +
        `<div class="acts">${[0, 1].map(k => `<button class="btn ${mk[k] ? 'btn-coral' : 'btn-plum-outline'}" data-m="${k}">${nm(k)} sí lo hizo</button>`).join('')}</div><div class="sp"></div>
        <button class="btn btn-plum btn-block" data-a="next">Siguiente</button><p class="center muted" style="margin-top:10px;font-size:.88rem">${{ s: 'Si lo hiciste: cuenta la historia.', m: 'Si lo hiciste: un sorbo y la historia completa.', x: 'Si lo hiciste: un sorbo o fuera una prenda.' }[lv]}</p>`;
      $$('[data-m]', body).forEach(b => b.onclick = () => { mk[+b.dataset.m] = !mk[+b.dataset.m]; render(); });
      $('[data-a=next]', body).onclick = () => {
        mk.forEach((v, k) => v && conf[k]++); mk = [false, false]; addXP(3);
        if (++i >= deck.length) return endScreen(body, { title: conf[0] === conf[1] ? 'Igual de traviesos' : `${nm(conf[0] > conf[1] ? 0 : 1)} es quien más ha vivido`, lines: [`Confesiones: ${conf[0]} a ${conf[1]}`], again: () => G.never.start(body, lv) });
        render();
      };
    };
    render();
  },
};

// ------------------------------------------------------------- Baraja Él & Ella
G.deck = {
  title: 'Baraja Él & Ella', eyebrow: 'Cartas según el género', levels: 'smx',
  how: ['Hay dos mazos: Para él y Para ella. Cada uno roba del suyo.', 'Las cartas están pensadas para cumplirlas con tu pareja.', 'Cumplida suma 1 punto; si pasas, pagas penitencia.', '10 cartas por partida.'],
  start(body, lv) {
    const st = { t: S.turn, r: 0, sc: [0, 0], card: null, used: { h: [], m: [] } };
    const render = () => {
      const g = P(st.t).g, D = (g === 'm' ? B.DECK_HER : B.DECK_HIM)[lv];
      let h = scoreHTML(st.sc, st.t) + dots(st.r, 10);
      if (!st.card) h += `<p class="turn">Turno de <b>${nm(st.t)}</b></p><div class="card-wrap" style="max-width:320px;cursor:pointer" id="drw"><div class="flip"><div class="face back"><span>Para ${g === 'm' ? 'ella' : 'él'}</span><p style="opacity:.7;font-size:.85rem;margin-top:8px">Toca para robar</p></div></div></div>`;
      else h += cardHTML(g === 'm' ? 'Para ella' : 'Para él', fill(st.card, st.t), lv) + `<div class="acts"><button class="btn btn-plum-outline" data-a="pass">Paso</button><button class="btn btn-coral" data-a="ok">Hecho</button></div>`;
      body.innerHTML = h;
      $('#drw', body) && ($('#drw', body).onclick = () => { let free = D.map((_, i) => i).filter(i => !st.used[g].includes(i)); if (!free.length) { st.used[g] = []; free = D.map((_, i) => i); } const i = pick(free); st.used[g].push(i); st.card = D[i]; render(); });
      const next = (ok) => { if (ok) { st.sc[st.t]++; addXP(5); } else toast(fill(FORFEIT[lv], st.t), 3600); st.card = null; st.r++; st.t = 1 - st.t; S.turn = st.t; save(); paintCounters(); if (st.r >= 10) return endScreen(body, { winner: st.sc[0] === st.sc[1] ? null : st.sc[0] > st.sc[1] ? 0 : 1, lines: [`Cartas cumplidas: ${st.sc[0]} a ${st.sc[1]}`], penalty: true, level: lv, again: () => G.deck.start(body, lv) }); render(); };
      $('[data-a=ok]', body) && ($('[data-a=ok]', body).onclick = () => next(true));
      $('[data-a=pass]', body) && ($('[data-a=pass]', body).onclick = () => next(false));
    };
    render();
  },
};

// ------------------------------------------------------------- Dados del amor
G.dice = {
  title: 'Dados del amor', eyebrow: 'Acción, zona y tiempo', levels: 'smx',
  how: ['Lancen los tres dados: acción, zona y tiempo.', 'Quien lanza le hace a su pareja lo que digan los dados.', 'Se alternan los turnos. En +18, los dados se calientan.'],
  start(body, lv) {
    const D = B.DICE[lv]; let t = S.turn, n = 0;
    const render = (r) => {
      body.innerHTML = `<p class="turn">Lanza <b>${nm(t)}</b> para ${nm(1 - t)}</p><div class="dice">${[['Acción', r ? D.act[r[0]] : '?'], ['Zona', r ? D.zone[r[1]] : '?'], ['Tiempo', r ? B.DICE.time[r[2]] : '?']].map(([k, v]) => `<div class="die"><div><small>${k}</small>${esc(v)}</div></div>`).join('')}</div>
        <div class="acts"><button class="btn btn-plum-outline" data-a="end">Terminar</button><button class="btn btn-coral" data-a="roll">Lanzar los dados</button></div>`;
      $('[data-a=end]', body).onclick = () => endScreen(body, { title: '¡Qué buena suerte!', lines: [`${n} lanzamientos`], again: () => G.dice.start(body, lv) });
      $('[data-a=roll]', body).onclick = () => {
        const dice = $$('.die', body), src = [D.act, D.zone, B.DICE.time], res = [0, 1, 2].map(() => Math.floor(Math.random() * 6));
        dice.forEach(d => d.classList.add('roll'));
        const iv = setInterval(() => dice.forEach((d, i) => d.lastElementChild.lastChild.textContent = pick(src[i])), 90);
        $('[data-a=roll]', body).disabled = true;
        setTimeout(() => { clearInterval(iv); vib(25); n++; addXP(4); render(res); t = 1 - t; S.turn = t; save(); paintCounters(); $('.turn', body).innerHTML = `Ahora lanza <b>${nm(t)}</b>`; }, 1100);
      };
    };
    render(null);
  },
};

// ------------------------------------------------------------- Ruleta del deseo
G.desire = {
  title: 'Ruleta del deseo', eyebrow: 'Premios por nivel', levels: 'smx',
  how: ['Por turnos, giren la ruleta.', 'Quien gira le hace a su pareja lo que salga.', 'Los premios cambian según el nivel.'],
  start(body, lv) {
    const labels = B.WHEEL[lv], st = { angle: 0, busy: false }; let t = S.turn, n = 0;
    body.innerHTML = `<p class="turn" id="wT">Gira <b>${nm(t)}</b></p>${wheelHTML(labels)}<div id="wRes" style="min-height:20px"></div><div class="acts"><button class="btn btn-plum-outline" data-a="end">Terminar</button><button class="btn btn-coral" data-a="spin">Girar</button></div>`;
    $('[data-a=end]', body).onclick = () => endScreen(body, { title: 'La ruleta ha hablado', lines: [`${n} giros`], again: () => G.desire.start(body, lv) });
    $('[data-a=spin]', body).onclick = () => {
      if (st.busy) return; st.busy = true; $('#wRes', body).innerHTML = '';
      spinWheel(body, labels.length, st, (idx) => {
        st.busy = false; n++; addXP(4);
        $('#wRes', body).innerHTML = `<div class="panel coral center" style="animation:pop .4s;margin-bottom:14px"><p style="opacity:.85;font-size:.88rem">${nm(t)} a ${nm(1 - t)}</p><h3 style="font-size:1.8rem">${esc(labels[idx])}</h3></div>`;
        t = 1 - t; S.turn = t; save(); paintCounters(); $('#wT', body).innerHTML = `Ahora gira <b>${nm(t)}</b>`;
      });
    };
  },
};

// ------------------------------------------------------------- Completa la frase
G.complete = {
  title: 'Completa la frase', eyebrow: 'Rápido y sin pensar', levels: 'smx',
  how: ['Aparece el inicio de una frase.', 'Quien tiene el turno la completa en voz alta, sin pensarlo mucho.', 'Si tu pareja se sonroja o se ríe, ganas un punto.'],
  start(body, lv) {
    const deck = shuffle(X.COMPLETE[lv]).slice(0, 10), sc = [0, 0]; let i = 0, t = S.turn;
    const render = () => {
      body.innerHTML = scoreHTML(sc, t) + dots(i, deck.length) + cardHTML('Completa la frase', esc(deck[i]), lv, `Completa ${nm(t)}`) +
        `<div class="acts"><button class="btn btn-plum-outline" data-a="no">Siguiente</button><button class="btn btn-coral" data-a="yes">Se sonrojó o se rió</button></div>`;
      const nx = (p) => { if (p) sc[t]++; addXP(3); t = 1 - t; S.turn = t; save(); paintCounters(); if (++i >= deck.length) return endScreen(body, { winner: sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1, lines: [`Puntos: ${sc[0]} a ${sc[1]}`], again: () => G.complete.start(body, lv) }); render(); };
      $('[data-a=no]', body).onclick = () => nx(false); $('[data-a=yes]', body).onclick = () => nx(true);
    };
    render();
  },
};

// ------------------------------------------------------------- Dos verdades y una mentira
G.two = {
  title: 'Dos verdades y una mentira', eyebrow: 'Engaña a tu pareja', levels: false,
  how: ['Aparece un tema. Quien tiene el turno cuenta tres datos sobre ese tema: dos verdaderos y uno falso.', 'Su pareja debe adivinar cuál es la mentira.', 'Si adivina, gana el punto quien adivinó; si no, quien engañó.', 'Ocho rondas.'],
  start(body) {
    const topics = shuffle(X.TWO_TRUTHS).slice(0, 8), sc = [0, 0]; let i = 0, t = S.turn;
    const render = () => {
      body.innerHTML = scoreHTML(sc, t) + dots(i, topics.length) + cardHTML('Tema', `Dos verdades y una mentira sobre <strong>${esc(topics[i])}</strong>`, 's', `Cuenta ${nm(t)} · adivina ${nm(1 - t)}`) +
        `<div class="acts"><button class="btn btn-plum-outline" data-a="fooled">${nm(t)} engañó</button><button class="btn btn-coral" data-a="guess">${nm(1 - t)} adivinó</button></div>`;
      const nx = (w) => { sc[w]++; addXP(4); t = 1 - t; S.turn = t; save(); paintCounters(); if (++i >= topics.length) return endScreen(body, { winner: sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1, lines: [`Puntos: ${sc[0]} a ${sc[1]}`], penalty: true, again: () => G.two.start(body) }); render(); };
      $('[data-a=fooled]', body).onclick = () => nx(t); $('[data-a=guess]', body).onclick = () => nx(1 - t);
    };
    render();
  },
};

// ------------------------------------------------------------- Trivia del amor
G.trivia = {
  title: 'Trivia del amor', eyebrow: 'Cultura romántica', levels: false,
  how: ['Diez preguntas de cultura romántica y preguntas frecuentes de pareja.', 'Por turnos, cada uno responde la suya.', 'Respuesta correcta: 1 punto. Quien pierde paga un castigo.'],
  start(body) {
    const qs = shuffle(B.TRIVIA).slice(0, 10), sc = [0, 0]; let i = 0, t = S.turn, pk = null;
    const render = () => {
      const q = qs[i];
      body.innerHTML = scoreHTML(sc, t) + dots(i, qs.length) + `<p class="turn">Responde <b>${nm(t)}</b></p><h3 class="q">${esc(q.q)}</h3>
        <div class="opts">${q.o.map((o, k) => optHTML(o, k, pk === null ? '' : k === q.a ? 'ok' : k === pk ? 'bad' : '')).join('')}</div>
        ${pk !== null ? `<div class="quip ${pk === q.a ? 'same' : 'diff'}"><span>${esc(q.f)}</span></div><div class="sp"></div><button class="btn btn-coral btn-block" data-a="next">Siguiente</button>` : ''}`;
      if (pk === null) $$('.opt', body).forEach(b => b.onclick = () => { pk = +b.dataset.i; if (pk === q.a) { sc[t]++; vib(20); } else vib([40, 40, 40]); addXP(2); render(); });
      $('[data-a=next]', body) && ($('[data-a=next]', body).onclick = () => { pk = null; t = 1 - t; S.turn = t; save(); paintCounters(); if (++i >= qs.length) return endScreen(body, { winner: sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1, lines: [`Aciertos: ${sc[0]} a ${sc[1]}`], penalty: true, again: () => G.trivia.start(body) }); render(); });
    };
    render();
  },
};

// ------------------------------------------------------------- Bomba pasional
G.bomb = {
  title: 'Bomba pasional', eyebrow: 'Contra reloj', levels: 'smx',
  how: ['La bomba tiene una mecha secreta de 20 a 45 segundos.', 'Respondan la consigna rápido y pasen el celular.', 'A quien le explote en las manos, paga un castigo.', 'Tres rondas.'],
  start(body, lv) {
    const list = shuffle(B.BOMB[lv]); let holder = S.turn, qi = 0, raf, lost = [0, 0], rounds = 0, fuse, t0;
    const intro = () => { body.innerHTML = scoreHTML(lost, null, lost.map(l => l + ' explosiones')) + `<div class="bomb">${rounds + 1}/3</div><p class="turn">Empieza <b>${nm(holder)}</b></p><button class="btn btn-coral btn-block" data-a="go">Encender la mecha</button>`; $('[data-a=go]', body).onclick = () => { fuse = 20000 + Math.random() * 25000; t0 = performance.now(); show(); tick(); }; };
    const show = () => { body.innerHTML = `<p class="turn">Tiene la bomba <b>${nm(holder)}</b></p><div class="bomb tick" id="bb">Q</div><div class="panel center"><h3 style="font-size:1.4rem">${esc(list[qi++ % list.length])}</h3></div><div class="sp"></div><button class="btn btn-coral btn-block btn-lg" data-a="pass">Listo, pasar a ${nm(1 - holder)}</button>`; $('[data-a=pass]', body).onclick = () => { holder = 1 - holder; vib(25); addXP(1); show(); }; };
    const tick = () => { const left = fuse - (performance.now() - t0); $('#bb', body)?.classList.toggle('fast', left < 6000); if (left <= 0) return boom(); raf = requestAnimationFrame(tick); };
    const boom = () => {
      vib([200, 80, 300]); lost[holder]++; rounds++;
      body.innerHTML = `<div class="bomb fast" style="animation:none">Boom</div><h3 class="big-title">Le explotó a ${nm(holder)}</h3><div class="panel coral center"><p style="opacity:.85">Castigo</p><p style="font-family:var(--serif);font-size:1.3rem">${esc(pick(B.PENALTY[lv]))}</p></div><div class="sp"></div><button class="btn btn-plum btn-block" data-a="nx">${rounds >= 3 ? 'Ver resultado' : 'Siguiente ronda'}</button>`;
      $('[data-a=nx]', body).onclick = () => { if (rounds >= 3) return endScreen(body, { winner: lost[0] === lost[1] ? null : lost[0] < lost[1] ? 0 : 1, lines: [`Explosiones: ${lost[0]} a ${lost[1]}`], again: () => G.bomb.start(body, lv) }); holder = 1 - holder; intro(); };
    };
    M.cleanup = () => cancelAnimationFrame(raf);
    intro();
  },
};

// ------------------------------------------------------------- Misión secreta
G.secret = {
  title: 'Misión secreta', eyebrow: 'Sin que lo note', levels: 'smx',
  how: ['Cada uno recibe una misión secreta que el otro no puede ver.', 'Cúmplanla durante el día o la cita sin ser descubiertos.', 'Al final revelen: cumplida en secreto vale 3 puntos; descubierta, 1 punto para cada uno.'],
  start(body, lv) {
    const ms = shuffle(B.SECRET[lv]).slice(0, 2), res = [null, null]; let w = 0;
    const reveal = () => {
      body.innerHTML = `<div class="center"><p class="eyebrow">Turno de ${nm(w)}</p><h3 class="big-title">Toma el celular</h3><p class="muted">Que ${nm(1 - w)} no mire. Toca para ver tu misión.</p></div><div class="sp"></div><div id="mc"></div><button class="btn btn-coral btn-block" id="see">Ver mi misión</button>`;
      $('#see', body).onclick = (e) => {
        if (e.target.dataset.s) { if (w === 0) { w = 1; return reveal(); } return active(); }
        $('#mc', body).innerHTML = cardHTML('Misión secreta', fill(ms[w], w), lv); e.target.textContent = 'Memorizada, ocultar'; e.target.dataset.s = 1;
      };
    };
    const active = () => { body.innerHTML = `<div class="center"><p class="eyebrow">Misiones en curso</p><h3 class="big-title">Ahora, a disimular</h3><p class="muted">Cumplan su misión sin que el otro lo note. Al terminar la cita o el día, vuelvan aquí.</p></div><div class="sp"></div><button class="btn btn-coral btn-block" id="rv">Revelar resultados</button>`; $('#rv', body).onclick = result; };
    const result = () => {
      const opts = [['s', 'La cumplí en secreto'], ['c', 'La cumplí, pero me descubrieron'], ['n', 'No la cumplí']];
      body.innerHTML = [0, 1].map(i => `<div class="panel" style="margin-bottom:12px"><p class="eyebrow">Misión de ${nm(i)}</p><p style="margin-bottom:10px">${fill(ms[i], i)}</p><div class="opts one">${opts.map(([k, l], j) => `<button class="opt ${res[i] === k ? 'sel' : ''}" data-r="${i}:${k}"><span class="l">${LETTERS[j]}</span><span>${l}</span></button>`).join('')}</div></div>`).join('');
      $$('[data-r]', body).forEach(b => b.onclick = () => { const [i, k] = b.dataset.r.split(':'); res[+i] = k; if (res[0] && res[1]) { const sc = [0, 0]; [0, 1].forEach(j => { if (res[j] === 's') sc[j] += 3; if (res[j] === 'c') { sc[j]++; sc[1 - j]++; } }); endScreen(body, { winner: sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1, lines: [`Puntos: ${sc[0]} a ${sc[1]}`], penalty: true, level: lv, again: () => G.secret.start(body, lv) }); } else result(); });
    };
    reveal();
  },
};

// ------------------------------------------------------------- Pantalla dividida (minijuegos)
function splitScreen(render) {
  const ov = document.createElement('div'); ov.className = 'splitscreen';
  ov.innerHTML = `<div class="half top" data-h="1"></div><div class="half" data-h="0"></div><button class="icon-btn x" aria-label="Salir"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`;
  document.body.appendChild(ov);
  const halves = [$('[data-h="0"]', ov), $('[data-h="1"]', ov)];
  const close = () => ov.remove();
  $('.x', ov).onclick = () => { M.cleanup && M.cleanup(); close(); };
  return { ov, halves, close };
}
G.reflex = {
  title: 'Duelo de reflejos', eyebrow: 'Minijuego · un celular', levels: false,
  how: ['Pongan el celular entre los dos: cada uno toma su mitad de la pantalla.', 'Cuando su mitad se ponga coral, ¡toquen lo más rápido posible!', 'Si tocas antes de tiempo, el punto es para tu pareja.', 'Gana quien llegue primero a 3. El perdedor paga castigo.'],
  start(body) {
    body.innerHTML = `<div class="center"><h3 class="big-title">Pantalla completa</h3><p class="muted">El duelo se juega a pantalla completa en el celular, con cada uno en un extremo.</p><div class="sp"></div><button class="btn btn-coral btn-lg" id="go">Empezar el duelo</button></div>`;
    $('#go', body).onclick = () => {
      const sc = [0, 0]; let phase = 'idle', timer, goAt; const s = splitScreen();
      const paint = (msg, cls = ['', '']) => s.halves.forEach((h, i) => { h.className = 'half ' + (i ? 'top ' : '') + cls[i]; h.innerHTML = `<div><div class="nm">${nm(i)}</div><div class="sc">${sc[i]}</div><div class="ms">${Array.isArray(msg) ? msg[i] : msg}</div></div>`; });
      const roundR = () => { phase = 'wait'; paint('Espera el color…'); timer = setTimeout(() => { phase = 'go'; goAt = performance.now(); s.halves.forEach(h => { h.classList.add('go'); h.querySelector('.ms').textContent = '¡Toca ya!'; }); }, 1400 + Math.random() * 2600); };
      const award = (w, msg) => { phase = 'res'; clearTimeout(timer); sc[w]++; vib(30); paint(w === 0 ? msg : [msg[1], msg[0]], [w === 0 ? 'win' : 'lose', w === 1 ? 'win' : 'lose']); if (sc[w] >= 3) setTimeout(() => { s.close(); endScreen(body, { winner: w, lines: [`Rondas: ${sc[0]} a ${sc[1]}`], penalty: true, again: () => G.reflex.start(body) }); }, 1300); else setTimeout(roundR, 1500); };
      s.halves.forEach((h, i) => h.addEventListener('pointerdown', () => {
        if (phase === 'idle') { phase = 'start'; return setTimeout(roundR, 300); }
        if (phase === 'wait') award(1 - i, i === 0 ? ['Punto regalado', 'Muy pronto'] : ['Muy pronto', 'Punto regalado']);
        else if (phase === 'go') { const ms = Math.round(performance.now() - goAt); award(i, i === 0 ? [`¡Ganaste! ${ms} ms`, 'Más lento'] : ['Más lento', `¡Ganaste! ${ms} ms`]); }
      }));
      M.cleanup = () => { clearTimeout(timer); s.close(); };
      paint('Toca para empezar');
    };
  },
};
G.taps = {
  title: 'Carrera de toques', eyebrow: 'Minijuego · un celular', levels: false,
  how: ['Cada uno toma su mitad de la pantalla.', 'Tras la cuenta regresiva, toquen su mitad lo más rápido posible durante 10 segundos.', 'Gana quien haga más toques.'],
  start(body) {
    body.innerHTML = `<div class="center"><h3 class="big-title">Pantalla completa</h3><p class="muted">Diez segundos de toques sin parar. Que gane el más rápido.</p><div class="sp"></div><button class="btn btn-coral btn-lg" id="go">Empezar la carrera</button></div>`;
    $('#go', body).onclick = () => {
      const n = [0, 0]; let phase = 'idle', end; const s = splitScreen();
      const paint = (msg) => s.halves.forEach((h, i) => { h.innerHTML = `<div class="fill" style="width:${Math.min(100, n[i] * 1.2)}%"></div><div style="position:relative"><div class="nm">${nm(i)}</div><div class="sc">${n[i]}</div><div class="ms">${msg}</div></div>`; });
      paint('Toca para empezar');
      const loop = () => { const left = end - performance.now(); s.halves.forEach(h => h.querySelector('.ms').textContent = (Math.max(0, left) / 1000).toFixed(1) + ' s'); if (left > 0) return requestAnimationFrame(loop); phase = 'done'; const w = n[0] === n[1] ? null : n[0] > n[1] ? 0 : 1; s.halves.forEach((h, i) => h.classList.add(w === null ? 'go' : w === i ? 'win' : 'lose')); setTimeout(() => { s.close(); endScreen(body, { winner: w, lines: [`Toques: ${n[0]} a ${n[1]}`], penalty: true, again: () => G.taps.start(body) }); }, 1400); };
      s.halves.forEach((h, i) => h.addEventListener('pointerdown', () => {
        if (phase === 'idle') { phase = 'count'; let c = 3; const cd = () => { if (!c) { phase = 'go'; end = performance.now() + 10000; return loop(); } paint(String(c--)); setTimeout(cd, 700); }; return cd(); }
        if (phase !== 'go') return; n[i]++; h.querySelector('.sc').textContent = n[i]; h.querySelector('.fill').style.width = Math.min(100, n[i] * 1.2) + '%';
      }));
      M.cleanup = () => s.close();
    };
  },
};

// ------------------------------------------------------------- Lista "Más juegos"
const MORE = [
  ['tt', 'Esto o aquello', 'Dos opciones, los dos eligen a la vez.', ['A la vez', 'Dos celulares']],
  ['likely', '¿Quién es más probable?', 'Voten en secreto y comparen.', ['A la vez']],
  ['love', 'Lenguajes del amor', 'Descubran cómo se sienten amados.', ['Test', 'A la vez']],
  ['heat', 'Termómetro de pasión', 'Descubran deseos compartidos.', ['Medio', '+18']],
  ['never', 'Yo nunca nunca', 'Confesiones con penitencia.', ['3 niveles']],
  ['deck', 'Baraja Él & Ella', 'Un mazo para cada uno.', ['3 niveles']],
  ['desire', 'Ruleta del deseo', 'Que la suerte decida el premio.', ['3 niveles']],
  ['dice', 'Dados del amor', 'Acción, zona y tiempo.', ['3 niveles']],
  ['complete', 'Completa la frase', 'Sin pensar, en voz alta.', ['3 niveles']],
  ['two', 'Dos verdades y una mentira', '¿Quién engaña mejor?', ['Por turnos']],
  ['trivia', 'Trivia del amor', 'Cultura romántica por turnos.', ['Competencia']],
  ['bomb', 'Bomba pasional', 'Respondan antes de que explote.', ['3 niveles']],
  ['secret', 'Misión secreta', 'Cúmplela sin que lo note.', ['3 niveles']],
  ['reflex', 'Duelo de reflejos', 'Pantalla dividida, gana el más rápido.', ['Minijuego']],
  ['taps', 'Carrera de toques', 'Diez segundos de toques sin parar.', ['Minijuego']],
];
$('#moreGames').innerHTML = MORE.map(([id, t, d, tags], i) => `<article class="g-card"><span class="g-num">${pad(i + 1)}</span><h4>${esc(t)}</h4><p class="g-sub">${esc(d)}</p><div class="g-tags">${tags.map(x => `<span>${esc(x)}</span>`).join('')}</div>
  <div class="b-acts"><button class="btn btn-coral btn-sm" data-play="${id}">Jugar</button><button class="btn btn-plum-outline btn-sm" data-how="${id}">Cómo se juega</button></div></article>`).join('');

// =====================================================================
//  ABRIR JUEGOS
// =====================================================================
function openGame(id, opts = {}) {
  const g = G[id]; if (!g) return;
  const body = openModal({ eyebrow: g.eyebrow, title: g.title, wide: g.wide });
  M.id = id;
  const lvs = g.levels ? g.levels.split('') : null;
  M.level = lvs ? (lvs.includes(M.level) && (M.level !== 'x' || unlocked()) ? M.level : lvs[0]) : 's';
  const paintLv = () => {
    $('#mLevels').innerHTML = lvs ? lvs.map(l => `<button class="lv ${l} ${M.level === l ? 'on' : ''}" data-l="${l}">${l === 'x' && !unlocked() ? ICON.lock : ''}${LV[l]}</button>`).join('') + `<button class="lv" data-howin>Cómo se juega</button>` : `<button class="lv" data-howin>Cómo se juega</button>`;
    $$('#mLevels [data-l]').forEach(b => b.onclick = () => {
      const l = b.dataset.l; if (l === M.level) return;
      const go = () => { M.cleanup && M.cleanup(); M.cleanup = null; M.level = l; paintLv(); g.start(body, l); };
      if (l === 'x' && !unlocked()) gateAdult(body, go, () => g.start(body, M.level)); else go();
    });
    $('#mLevels [data-howin]').onclick = () => howInline(body, g);
  };
  paintLv();
  g.start(body, M.level, opts);
}
function howInline(body, g) {
  const box = document.createElement('div'); box.className = 'howto';
  box.innerHTML = `<b>Cómo se juega</b><ol>${g.how.map(s => `<li>${s}</li>`).join('')}</ol>`;
  $('.howto', body)?.remove(); body.prepend(box); body.scrollTop = 0;
}
function openHow(id) {
  const g = G[id]; const body = openModal({ eyebrow: g.eyebrow, title: g.title });
  body.innerHTML = `<div class="howto"><ol>${g.how.map(s => `<li>${s}</li>`).join('')}</ol>${g.modes ? `<div class="how-modes">${g.modes.map(m => `<span>${esc(m)}</span>`).join('')}</div>` : ''}</div><button class="btn btn-coral btn-block" id="hPlay">Jugar ahora</button>`;
  $('#hPlay', body).onclick = () => openGame(id);
}
document.addEventListener('click', (e) => {
  const p = e.target.closest('[data-play]'); if (p) { e.preventDefault(); return openGame(p.dataset.play); }
  const h = e.target.closest('[data-how]'); if (h) { e.preventDefault(); return openHow(h.dataset.how); }
});

// =====================================================================
//  SECCIÓN 2: contadores y nombres
// =====================================================================
$('#swapTurn').onclick = () => { S.turn = 1 - S.turn; save(); paintCounters(true); };
$('#editPlayers').onclick = editPlayers;
function editPlayers() {
  const body = openModal({ eyebrow: 'Jugadores', title: 'Personalizar nombres' });
  const g = [P(0).g, P(1).g];
  body.innerHTML = `<p class="muted" style="margin-bottom:16px">Las cartas los llaman por su nombre y se dirigen según si son él o ella.</p>
    <div class="grid2">${[0, 1].map(i => `<div class="panel"><div class="field"><label>Jugador ${i + 1}</label><input class="input" id="pn${i}" value="${esc(P(i).name)}" maxlength="20"></div>
      <div class="seg" data-i="${i}"><button data-g="m" class="${g[i] === 'm' ? 'on' : ''}">Ella</button><button data-g="h" class="${g[i] === 'h' ? 'on' : ''}">Él</button></div></div>`).join('')}</div>
    <div class="sp"></div><div class="panel"><b>Nivel +18</b><p class="muted" style="font-size:.9rem;margin:4px 0 10px">${S.adult ? 'Activado y protegido con PIN en este dispositivo.' : 'Desactivado. Se activa al elegir +18 en un juego.'}</p>
      ${S.adult ? '<button class="btn btn-plum-outline btn-sm" id="resetAdult">Desactivar y borrar PIN</button>' : ''}</div>
    <div class="sp"></div>${accountHTML()}
    <div class="sp"></div><div class="acts"><button class="btn btn-plum-outline btn-sm" id="resetAll">Borrar progreso</button><button class="btn btn-coral" id="savePl">Guardar</button></div>`;
  $$('.seg', body).forEach(sg => $$('button', sg).forEach(b => b.onclick = () => { $$('button', sg).forEach(x => x.classList.remove('on')); b.classList.add('on'); g[+sg.dataset.i] = b.dataset.g; }));
  $('#savePl', body).onclick = () => { S.players = [0, 1].map(i => ({ name: $('#pn' + i, body).value.trim() || DEF.players[i].name, g: g[i] })); save(); paintCounters(true); renderDailyPreview(); closeModal(); toast(`Listo, ${esc(P(0).name)} y ${esc(P(1).name)}. ¡A jugar!`); };
  $('#resetAdult', body) && ($('#resetAdult', body).onclick = () => { S.adult = false; S.pin = null; sessionStorage.removeItem('q2_x'); save(); editPlayers(); toast('Nivel +18 desactivado.'); });
  $('#resetAll', body).onclick = (e) => { if (e.target.dataset.sure) { const pl = S.players; S = { ...DEF, players: pl, last: dayStr(), rounds: { day: dayStr(), n: 0 } }; save(); paintCounters(true); renderWall(true); closeModal(); toast('Progreso borrado.'); } else { e.target.dataset.sure = 1; e.target.textContent = 'Toca otra vez para confirmar'; } };
}
$('#lvlChip').onclick = () => {
  const li = levelInfo(), body = openModal({ eyebrow: 'Su progreso', title: `Nivel ${li.lv} · ${li.rank}` });
  const next = X.RANKS.find(r => r[0] > li.lv);
  body.innerHTML = `<div class="center">${gauge(li.pct, li.lv, 'nivel')}<p class="muted">${li.cur} de ${li.need} puntos para el siguiente nivel${next ? ` · próximo rango “${next[1]}” en nivel ${next[0]}` : ''}</p></div><div class="sp"></div>
    <div class="grid2">${[['Rondas jugadas', S.total], ['Racha', S.streak + (S.streak === 1 ? ' día' : ' días')], ['Ideas cumplidas', S.done.length], ['Mejor compatibilidad', (S.best || 0) + '%']].map(([k, v]) => `<div class="panel"><p class="muted" style="font-size:.85rem">${k}</p><b style="font-family:var(--serif);font-size:1.8rem">${v}</b></div>`).join('')}</div>
    <div class="sp"></div><p class="muted center" style="font-size:.9rem">Ganan experiencia con cada carta, pregunta, cita cumplida y reto del día.</p><div class="sp"></div>${accountHTML()}`;
  animate(body);
};

// =====================================================================
//  SECCIÓN 3: reto del día (vista previa)
// =====================================================================
function renderDailyPreview() {
  const lv = 's', t = dayStr(), txt = X.DAILY[lv][hashStr(t + lv) % X.DAILY[lv].length];
  $('#dailyPreview').textContent = txt;
  $('#dailyTag').textContent = S.daily[t + 's'] || S.daily[t + 'm'] || S.daily[t + 'x'] ? 'Cumplido hoy' : 'Hoy';
}

// =====================================================================
//  SECCIÓN 4: muro de ideas (masonry)
// =====================================================================
const WALL_IMGS = ['img/idea-1.jpg', 'img/idea-2.jpg', 'img/idea-3.jpg', 'img/idea-4.jpg', 'img/idea-5.jpg', 'img/idea-6.jpg'];
let wallFilter = 'all', wallShown = 24;
function wallItems() {
  const dates = B.DATES.filter(d => d.cat !== 'picante' || S.adult).map(d => ({ id: 'c' + d.id, f: 'cita', kind: `Cita ${d.id} · ${CAT_LABEL[d.cat]}`, t: d.t, d: d.d }));
  const mini = X.MINI.map((t, i) => ({ id: 'm' + i, f: 'mini', kind: 'Mini-reto', t, d: '' }));
  const ch = X.CHARLA.map((t, i) => ({ id: 'h' + i, f: 'charla', kind: 'Charla', t, d: '' }));
  const r = rng(77); const all = shuffle([...dates, ...mini, ...ch], r);
  return wallFilter === 'all' ? all : all.filter(x => x.f === wallFilter);
}
function ideaHTML(x, i) {
  const done = S.done.includes(x.id);
  let cls = '', ph = '';
  if (x.f === 'cita' && i % 5 === 1) { const ar = ['4/5', '1/1', '3/4', '4/3'][i % 4]; ph = `<div class="ph" style="--ar:${ar};background-image:url(${WALL_IMGS[(i / 5 | 0) % WALL_IMGS.length]})"></div>`; }
  else if (x.f === 'charla') cls = i % 3 === 0 ? 'quote tall' : 'quote';
  else if (x.f === 'mini') cls = i % 4 === 0 ? 'coral' : i % 4 === 2 ? 'blush tall' : '';
  else if (i % 7 === 3) cls = 'tall';
  return `<article class="idea ${cls} ${done ? 'done' : ''}" style="animation-delay:${(i % 12) * 30}ms" data-id="${x.id}">${ph}<div class="in"><span class="kind">${esc(x.kind)}</span><h4>${esc(x.t)}</h4>${x.d ? `<p>${esc(x.d)}</p>` : ''}</div>
    <button class="check" aria-pressed="${done}" aria-label="${done ? 'Marcar como pendiente' : 'Marcar como hecha'}">${ICON.check}</button></article>`;
}
function renderWall(reset) {
  if (reset) wallShown = 24;
  const items = wallItems();
  $('#wall').innerHTML = items.slice(0, wallShown).map(ideaHTML).join('');
  $('#wallMore').style.display = wallShown >= items.length ? 'none' : '';
  $('#doneCount').textContent = S.done.length;
}
function toggleDone(id, force) {
  const has = S.done.includes(id);
  if (has && force) return;
  if (has) S.done = S.done.filter(x => x !== id); else { S.done.push(id); addXP(10); vib(20); }
  save(); $('#doneCount').textContent = S.done.length;
  const el = $(`.idea[data-id="${id}"]`); if (el) { el.classList.toggle('done', !has); const b = $('.check', el); b.setAttribute('aria-pressed', String(!has)); b.setAttribute('aria-label', !has ? 'Marcar como pendiente' : 'Marcar como hecha'); }
  if (!has) toast('Idea cumplida. +10 de experiencia.');
}
$('#wall').addEventListener('click', e => { const b = e.target.closest('.check'); if (b) toggleDone(b.closest('.idea').dataset.id); });
$$('.filter').forEach(f => f.onclick = () => { $$('.filter').forEach(x => { x.classList.toggle('on', x === f); x.setAttribute('aria-selected', String(x === f)); }); wallFilter = f.dataset.f; renderWall(true); });
$('#wallMore').onclick = () => { wallShown += 24; renderWall(); };

// =====================================================================
//  SECCIÓN 5: guía nocturna
// =====================================================================
function paintTip(anim) {
  const t = X.TIPS[S.tip % X.TIPS.length];
  $('#tipNum').textContent = pad(S.tip % X.TIPS.length + 1);
  $('#tipTitle').textContent = t.t; $('#tipBody').textContent = t.b;
  $('#tipOf').textContent = `Consejo ${S.tip % X.TIPS.length + 1} de ${X.TIPS.length}`;
  const q = $('#pullQuote'), qi = Math.floor(S.tip / 3) % X.PULL_QUOTES.length;
  if (q.textContent !== X.PULL_QUOTES[qi]) { q.style.opacity = 0; setTimeout(() => { q.textContent = X.PULL_QUOTES[qi]; $('.ed-quote cite').textContent = qi === 0 ? 'Antoine de Saint-Exupéry' : 'Guía nocturna de Querencia'; q.style.opacity = 1; }, 300); }
  if (anim) { const d = $('.tip > div'); d.classList.remove('fade'); void d.offsetWidth; d.classList.add('fade'); }
}
$('#nextTip').onclick = () => { S.tip++; save(); paintTip(true); };
function paintRitual() {
  $('#ritualList').innerHTML = X.RITUAL.map(([t, d], i) => `<li class="${S.ritual.includes(i) ? 'on' : ''}" data-r="${i}" role="checkbox" aria-checked="${S.ritual.includes(i)}" tabindex="0"><i></i><div><b>${esc(t)}</b>${esc(d)}</div></li>`).join('');
}
$('#ritualList').addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; const i = +li.dataset.r; S.ritual = S.ritual.includes(i) ? S.ritual.filter(x => x !== i) : [...S.ritual, i]; save(); paintRitual(); });
$('#ritualDone').onclick = () => {
  if (S.ritual.length < 3) return toast('Marquen al menos tres pasos del ritual.');
  addXP(15); confetti(); toast('Ambiente listo. Ahora elijan un juego suave para empezar.');
  S.ritual = []; save(); paintRitual();
};

// =====================================================================
//  SORPRÉNDENOS
// =====================================================================
$('#surprise').onclick = () => {
  if (Math.random() < .55) {
    const ids = ['vr', 'know', 'deep', 'roulette', 'daily', 'compat', ...MORE.map(m => m[0])];
    const id = pick(ids); toast(`${pick(X.SURPRISE_INTRO)}: ${G[id].title}`); return openGame(id);
  }
  const pool = B.DATES.filter(d => !S.done.includes('c' + d.id) && (d.cat !== 'picante' || unlocked()));
  const d = pick(pool), body = openModal({ eyebrow: pick(X.SURPRISE_INTRO), title: 'Su plan sorpresa' });
  body.innerHTML = `<div class="panel plum center" style="padding:30px 22px"><p class="eyebrow light">${esc(CAT_LABEL[d.cat])} · Cita ${d.id}</p><h3 style="font-size:2rem">${esc(d.t)}</h3><p style="opacity:.8;margin-top:8px">${esc(d.d)}</p></div><div class="sp"></div>
    <div class="acts"><button class="btn btn-plum-outline" id="sAgain">Otra sorpresa</button><button class="btn btn-coral" id="sDone">Marcar como hecha</button></div>`;
  $('#sAgain', body).onclick = () => $('#surprise').click();
  $('#sDone', body).onclick = () => { toggleDone('c' + d.id, true); renderWall(); closeModal(); };
};

// =====================================================================
//  DESCARGA (app instalable en Android, iPhone y computadora)
// =====================================================================
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
addEventListener('appinstalled', () => toast('Querencia quedó instalada. Búsquenla en su pantalla de inicio.'));
const apkExists = () => fetch(window.QUERENCIA_APK || 'downloads/querencia.apk', { method: 'HEAD' }).then(r => r.ok).catch(() => false);
async function download(kind) {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!kind) kind = ios ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'pc';
  if (kind === 'android' && await apkExists()) { location.href = window.QUERENCIA_APK || 'downloads/querencia.apk'; return; }
  if (kind !== 'ios' && deferred) { deferred.prompt(); deferred.userChoice.finally(() => deferred = null); return; }
  if (kind === 'ios' && window.QUERENCIA_APPSTORE) { location.href = window.QUERENCIA_APPSTORE; return; }
  const steps = {
    android: ['Abre esta página en <b>Chrome</b>.', 'Toca el menú de tres puntos, arriba a la derecha.', 'Elige <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.', 'Querencia aparecerá con su ícono, como cualquier app.'],
    ios: ['Abre esta página en <b>Safari</b>.', 'Toca el botón <b>Compartir</b> (el cuadrado con la flecha).', 'Elige <b>Agregar a pantalla de inicio</b> y toca <b>Agregar</b>.', 'Querencia aparecerá con su ícono y se abrirá a pantalla completa.'],
    pc: ['Abre esta página en <b>Chrome</b> o <b>Edge</b>.', 'En la barra de direcciones, toca el ícono de <b>Instalar</b> (una pantalla con una flecha).', 'Confirma con <b>Instalar</b>.', 'Querencia se abrirá en su propia ventana.'],
  };
  const body = openModal({ eyebrow: 'Descargar', title: 'Instalar Querencia' });
  body.innerHTML = `<div class="seg" id="dlSeg">${[['android', 'Android'], ['ios', 'iPhone'], ['pc', 'Computadora']].map(([k, l]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('')}</div><div class="sp"></div><div class="howto" id="dlSteps"></div>
    <p class="muted" style="font-size:.88rem">Es gratis, ocupa muy poco espacio y funciona sin conexión.</p>`;
  const paint = (k) => { $('#dlSteps', body).innerHTML = `<ol>${steps[k].map(s => `<li>${s}</li>`).join('')}</ol>`; $$('#dlSeg button', body).forEach(b => b.classList.toggle('on', b.dataset.k === k)); };
  $$('#dlSeg button', body).forEach(b => b.onclick = () => paint(b.dataset.k)); paint(kind);
}
document.addEventListener('click', e => { const d = e.target.closest('[data-download]'); if (d) download(d.dataset.download || null); });

// =====================================================================
//  NAV y arranque
// =====================================================================
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('solid', scrollY > innerHeight * .6);
addEventListener('scroll', onScroll, { passive: true }); onScroll();
paintCounters(); renderDailyPreview(); renderWall(); paintTip(); paintRitual();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

// Enlaces de "dos celulares": ?j=compat&s=...&a=...&n=...
(function fromLink() {
  const q = new URLSearchParams(location.search), j = q.get('j');
  if (!j || !G[j]) return;
  const link = { s: q.get('s'), a: q.get('a'), n: q.get('n') || 'Tu pareja', b: q.get('b'), m: q.get('m') || 'Yo', l: q.get('l') };
  if (!/^\d+$/.test(link.s || '') || (link.a && !/^[0-3]+$/.test(link.a)) || (link.b && !/^[0-3]+$/.test(link.b)) || (link.l && !/^[smx]$/.test(link.l))) return;
  openGame(j, { link });
})();
