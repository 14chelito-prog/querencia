// =====================================================================
//  QUERENCIA v2 · Aplicación (sitio estático: funciona en Vercel, GitHub Pages o cualquier hosting)
//  Se entra con usuario y PIN (ver js/acceso.js). El contenido de los juegos llega desde la base de datos
//  solo para cuentas con acceso vigente, y el progreso se guarda en el navegador y en la nube.
// =====================================================================
import * as Cloud from './cloud.js';
import * as Acc from './acceso.js';
import * as Fx from './efectos.js';
import { initCarta, lvClass } from './carta.js';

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
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20c-6-4-9-7.4-9-10.8C3 6.6 5 4.7 7.4 4.7c1.9 0 3.6 1.2 4.6 2.9 1-1.7 2.7-2.9 4.6-2.9C19 4.7 21 6.6 21 9.2 21 12.6 18 16 12 20z" fill="#EC2D63"/></svg>',
  heartLine: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20c-6-4-9-7.4-9-10.8C3 6.6 5 4.7 7.4 4.7c1.9 0 3.6 1.2 4.6 2.9 1-1.7 2.7-2.9 4.6-2.9C19 4.7 21 6.6 21 9.2 21 12.6 18 16 12 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};

// ------------------------------------------------------------- Instalación como app
// Chrome avisa que la app se puede instalar apenas abre la página (todavía en la pantalla de inicio de sesión):
// hay que escuchar ese aviso ANTES de iniciar sesión, si no se pierde y el botón "Descargar" solo mostraría los pasos.
let deferred = null, installed = false;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
addEventListener('appinstalled', () => { installed = true; deferred = null; toast('Querencia quedó instalada. Búsquenla en su pantalla de inicio.'); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ------------------------------------------------------------- Acceso (usuario + PIN, códigos y compras: js/acceso.js)
const ACC = await Acc.start();
const B = ACC.B, X = ACC.X, USER = ACC.user, TOKEN = ACC.token;
const CAN_X = ACC.me.plan === 'total';   // el nivel +18 solo llega con acceso total
const accountHTML = () => Acc.accountHTML(`<span data-sync>${syncText()}</span>`);
async function logout() { await Acc.logout(() => pushNow()); }
document.addEventListener('click', e => { if (e.target.closest('[data-logout]')) logout(); });

// ------------------------------------------------------------- Estado (uno por cuenta)
const KEY = 'querencia2:' + USER;
const DEF = { players: [{ name: 'Ana', g: 'm' }, { name: 'Luis', g: 'h' }], turn: 0, xp: 0, streak: 1, last: null, rounds: { day: '', n: 0 }, total: 0, done: [], daily: {}, adult: false, pin: null, ritual: [], tip: 0, best: 0, favs: [] };
const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
let S = { ...DEF, ...(readJSON(KEY) || {}) };

// Nube: el progreso se descarga al entrar y se sube unos segundos después de cada cambio.
const CLOUD_ON = !!TOKEN;
const DIRTY_KEY = 'querencia2_dirty:' + USER;
let syncState = 'ok', pushTimer = null;
const syncText = () => ({ ok: 'Progreso guardado en la nube.', pend: 'Guardando en la nube…', off: 'Sin conexión: se guardará en la nube cuando vuelva internet.' })[syncState];
const setSync = (st) => { syncState = st; $$('[data-sync]').forEach(e => e.textContent = syncText()); };
// Si jugaron en dos dispositivos sin conexión, se conserva lo mejor de cada uno.
const mergeState = (r, l) => ({
  ...r, ...l, xp: Math.max(r.xp || 0, l.xp || 0), total: Math.max(r.total || 0, l.total || 0), best: Math.max(r.best || 0, l.best || 0),
  done: [...new Set([...(r.done || []), ...(l.done || [])])], daily: { ...(r.daily || {}), ...(l.daily || {}) },
  favs: Array.isArray(l.favs) ? l.favs : (r.favs || []),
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
const sessionEnded = () => Acc.sessionEnded();
if (CLOUD_ON) {
  const r = await Cloud.load(TOKEN);
  if (r.ok) {
    const remote = r.data && typeof r.data === 'object' && Object.keys(r.data).length ? r.data : null;
    const local = readJSON(KEY), dirty = localStorage.getItem(DIRTY_KEY);
    if (!remote) {
      // Primera vez en la nube: suben el progreso que ya tenían en este dispositivo.
      S = { ...DEF, ...(local || {}) };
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
let ONLINE = null;   // nombres de la sala mientras se juega en dos celulares
const P = (i) => (ONLINE || S.players)[i];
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
  Fx.odo($('#cStreak'), S.streak);
  $('#cStreakNote').textContent = S.streak >= 7 ? '¡Semana perfecta!' : S.streak >= 3 ? '¡Van muy bien!' : 'Vuelvan mañana';
  Fx.odo($('#cRounds'), S.rounds.n);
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
  const cols = ['#EC2D63', '#FF7A9C', '#F7EDF0', '#8E1B3E', '#E9C48A'];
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
const unlocked = () => CAN_X && S.adult && sessionStorage.getItem('q2_x') === '1';
function gateAdult(body, onOk, onCancel) {
  if (!CAN_X) {
    // Cuenta con acceso básico: el contenido +18 ni siquiera se descargó.
    body.innerHTML = `<div class="panel plum" style="max-width:460px;margin:0 auto">
      <p class="eyebrow light">${ICON.lock.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Acceso total</p>
      <h3 style="margin-bottom:10px">El nivel +18 es parte del acceso total</h3>
      <p style="opacity:.8;margin-bottom:16px">Su cuenta tiene acceso básico. Canjeen un código de acceso total o compren un plan para desbloquear todos los niveles.</p>
      <div class="acts"><button class="btn btn-light" id="pinCancel">Volver</button><button class="btn btn-light" data-acc="buy">Comprar</button><button class="btn btn-coral" data-acc="redeem">Canjear código</button></div></div>`;
    $('#pinCancel', body).onclick = onCancel;
    return;
  }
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
const dots = (n, max) => `<div class="dots" data-n="${n}" data-max="${max}" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${n}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
const scoreHTML = (sc, turn, labels) => `<div class="score">${[0, 1].map(i => `<div class="pl ${turn === i ? 'on' : ''}"><span>${nm(i)}</span><b>${labels ? labels[i] : sc[i]}</b></div>`).join('')}</div>`;
let cardSeq = 0;
function cardHTML(kind, text, lvl = 's', foot = '') {
  const id = 'fc' + (++cardSeq);
  requestAnimationFrame(() => requestAnimationFrame(() => Fx.deal(document.getElementById(id))));
  return `<div class="card-wrap"><div class="flip" id="${id}"><div class="face back"><span>Q</span></div>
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

// ------------------------------------------------------------- Motor de tests: por turnos (un celular) o en vivo (dos celulares)
// Un celular: una sola pantalla que cambia de turno; la respuesta de cada uno queda oculta hasta que responden los dos.
// Dos celulares: los dos se conectan a la misma sala, cada uno responde en su pantalla y ambos ven la frase y el resultado.
function fmt(t, v) { return t.replaceAll('{a}', `<b>${esc(v.a)}</b>`).replaceAll('{b}', `<b>${esc(v.b)}</b>`).replaceAll('{n}', v.n ?? ''); }
const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const optsOf = (cfg, q, who) => cfg.optsFor ? cfg.optsFor(q, who) : q.o;
// La frase de cada pregunta sale del número de partida: así los dos celulares muestran exactamente la misma.
function judge(cfg, i, A, Bn) {
  const r = rng((cfg.seed || 1) * 31 + i * 7919 + 101);
  if (cfg.mode === 'guess') {
    const s = cfg.subject, ok = A[i] === Bn[i];
    return { cls: ok ? 'same' : 'diff', quip: fmt(pick(ok ? X.QUIPS.guessOk : X.QUIPS.guessBad, r), { a: P(s).name, b: P(1 - s).name }) };
  }
  const kind = (k) => (cfg.isSame ? cfg.isSame(A[k], Bn[k], cfg.qs[k]) : A[k] === Bn[k]) ? 'same' : 'diff';
  const t = kind(i); let n = 1; for (let k = i - 1; k >= 0 && kind(k) === t; k--) n++;
  const who = r() < .5 ? 0 : 1;
  const pool = n >= 3 ? (t === 'same' ? X.QUIPS.streakSame : X.QUIPS.streakDiff) : X.QUIPS[t];
  return { cls: t, quip: fmt(pick(pool, r), { a: P(who).name, b: P(1 - who).name, n }) };
}
const qHead = (cfg, i) => `${dots(i, cfg.qs.length)}<div class="duo-q"><p class="eyebrow">${esc(cfg.label || 'Test')} · ${i + 1} de ${cfg.qs.length}</p><h3 class="q">${esc(cfg.qs[i].q)}</h3></div>`;
function revealHTML(cfg, i, A, Bn, foot) {
  const q = cfg.qs[i], j = judge(cfg, i, A, Bn), s = cfg.subject ?? 0;
  const rows = [0, 1].map(k => {
    const v = k === 0 ? A[i] : Bn[i];
    const role = cfg.mode === 'guess' ? (k === s ? 'respondió' : 'adivinó') : 'eligió';
    const cls = cfg.mode === 'guess' ? (k === s ? 'sel' : A[i] === Bn[i] ? 'ok' : 'bad') : j.cls === 'same' ? 'ok' : 'sel';
    return `<div class="ans-row ${cls}"><span>${nm(k)} ${role}</span><b>${esc(optsOf(cfg, q, k)[v])}</b></div>`;
  }).join('');
  return `${qHead(cfg, i)}<div class="ans-reveal">${rows}</div><div class="quip ${j.cls}"><span>${j.quip}</span></div>${foot}`;
}
function duoFinish(body, cfg, A, Bn, extra = {}) {
  body.innerHTML = cfg.result({ ans: [A, Bn] }); animate(body); bindEnd(body, { ...cfg, ...extra });
  addXP(25); round(); confetti();
}
function duo(body, cfg) {
  if (cfg.room) return duoOnline(body, cfg);
  const N = cfg.qs.length, A = [], Bn = []; let i = 0;
  const order = () => cfg.mode === 'guess' ? [cfg.subject, 1 - cfg.subject] : (i % 2 ? [1, 0] : [0, 1]);
  const ask = (step) => {
    const who = order()[step], q = cfg.qs[i];
    body.innerHTML = `${qHead(cfg, i)}<div class="turn-badge"><span>Turno de</span><b>${nm(who)}</b><small>${esc(cfg.paneSub ? cfg.paneSub(who) : 'Tu respuesta')}</small></div>
      <div class="opts">${optsOf(cfg, q, who).map((o, k) => optHTML(o, k)).join('')}</div>
      <div class="quip"><span>${step ? `${nm(1 - who)} ya respondió en secreto. Ahora tú, ${nm(who)}.` : fmt(cfg.intro || 'Respondan por turnos, sin mirar la respuesta del otro.', { a: P(0).name, b: P(1).name })}</span></div>`;
    $$('.opt', body).forEach(b => b.onclick = () => {
      (who === 0 ? A : Bn)[i] = +b.dataset.i; b.classList.add('sel'); vib();
      setTimeout(() => step === 0 ? pass(who) : reveal(), 180);
    });
  };
  const pass = (who) => {
    body.innerHTML = `${dots(i, N)}<div class="pass"><span class="pass-ic">${LOCK_ICON}</span><p class="eyebrow">Respuesta guardada</p>
      <h3 class="big-title">Pasa el celular a ${nm(1 - who)}</h3><p class="muted">La respuesta de ${nm(who)} queda oculta hasta que ${nm(1 - who)} elija la suya.</p>
      <button class="btn btn-coral btn-lg" id="dGo">Soy ${nm(1 - who)}, ver la pregunta</button></div>`;
    $('#dGo', body).onclick = () => ask(1);
  };
  const reveal = () => {
    addXP(2);
    body.innerHTML = revealHTML(cfg, i, A, Bn, `<div class="acts"><button class="btn btn-coral" id="dNext">${i + 1 >= N ? 'Ver resultado' : 'Siguiente'}</button></div>`);
    $('#dNext', body).onclick = () => (++i >= N ? duoFinish(body, cfg, A, Bn) : ask(0));
  };
  ask(0);
}

// ------------------------------------------------------------- Salas (dos celulares)
const ROOM = { R: null, timer: null, busy: false, view: null };
const ROOM_KEYS = 'querencia2_rooms';
const roomKeys = () => { try { return JSON.parse(localStorage.getItem(ROOM_KEYS) || '{}'); } catch { return {}; } };
const saveRoomKey = (code, key) => { const m = roomKeys(); m[code] = { key, at: Date.now() }; for (const [c, v] of Object.entries(m)) if (Date.now() - v.at > 2 * 864e5) delete m[c]; try { localStorage.setItem(ROOM_KEYS, JSON.stringify(m)); } catch { } };
const roomLink = (code) => `${location.origin}${location.pathname}?sala=${code}`;
const playersOf = (d) => [d.players[0] || { name: 'Jugador 1', g: 'm' }, d.players[1] || { name: 'Tu pareja', g: 'h' }];
function stopRoom() { clearTimeout(ROOM.timer); ROOM.R = null; ROOM.view = null; ONLINE = null; paintCounters(); }
function roomError(r) {
  if (r.error === 'sesion') return sessionEnded();
  toast(Cloud.errorText(r), 4000);
}
// Consulta la sala cada segundo y medio; avisa a la vista activa solo si algo cambió.
function pollRoom() {
  clearTimeout(ROOM.timer);
  const R = ROOM.R; if (!R) return;
  ROOM.timer = setTimeout(async () => {
    if (ROOM.R !== R) return;
    if (!ROOM.busy) {
      const r = await Cloud.roomState(TOKEN, R.code, R.key, R.d.version);
      if (ROOM.R !== R) return;
      if (r.ok) { R.seen = r.partner_seen; if (!r.same && r.version > R.d.version) R.d = r; ROOM.view && ROOM.view(); }
      else if (r.error === 'sesion') return sessionEnded();
      else if (r.error === 'sala_no_existe') { toast('La sala ya no existe.'); stopRoom(); return closeModal(); }
    }
    pollRoom();
  }, document.visibilityState === 'visible' ? 1500 : 5000);
}
function useRoom(R) {
  if (ROOM.R !== R) { ROOM.R = R; pollRoom(); }
  ONLINE = playersOf(R.d);
  M.cleanup = stopRoom;
}
// Entra a jugar con la sala (los dos celulares abren el mismo juego con la misma partida).
function launchRoom(R) {
  const go = () => openGame(R.d.game, { room: R });
  if (R.d.level === 'x' && !unlocked()) { const body = openModal({ eyebrow: 'Sala ' + R.code, title: G[R.d.game].title }); return gateAdult(body, go, closeModal); }
  go();
}
async function restartRoom(R, opts) {
  ROOM.busy = true;
  const r = await Cloud.roomRestart(TOKEN, R.code, R.key, R.d.round, Math.floor(Math.random() * 1e9), opts);
  ROOM.busy = false;
  if (!r.ok) return roomError(r);
  R.d = r; ROOM.view && ROOM.view();
}
function duoOnline(body, cfg) {
  const R = cfg.room, N = cfg.qs.length, me = R.d.me, round0 = R.d.round;
  useRoom(R);
  let i = 0, last = '', finished = false;
  const pair = (k) => R.d.answers[k] || [null, null];
  const col = (p) => cfg.qs.map((_, k) => pair(k)[p]);
  const partner = () => nm(1 - me);
  const offline = () => (R.seen ?? R.d.partner_seen ?? 0) > 20;
  const xpDone = new Set();
  const status = () => `<p class="room-status ${offline() ? 'warn' : ''}"><i></i>Sala ${esc(R.code)} · ${offline() ? `${partner()} parece desconectado. Puede volver a entrar con el código ${esc(R.code)}.` : `${partner()} está conectado`}</p>`;
  const view = () => {
    if (R.d.round !== round0) { ROOM.view = null; return G[R.d.game].start(body, R.d.level, { room: R }); }
    if (finished) return;
    if (i >= N) {
      if (cfg.qs.some((_, k) => pair(k)[0] === null || pair(k)[1] === null)) return;
      finished = true;
      const s = R.d.opts.subject ?? 0;
      return duoFinish(body, cfg, col(0), col(1), {
        again: () => restartRoom(R, R.d.opts),
        swap: () => restartRoom(R, { ...R.d.opts, subject: 1 - s }),
      });
    }
    const p = pair(i), mine = p[me], theirs = p[1 - me];
    const key = [i, mine, theirs, offline()].join('|');
    if (key === last) return; last = key;
    const q = cfg.qs[i];
    if (mine === null) {
      body.innerHTML = `${qHead(cfg, i)}<div class="turn-badge"><span>Responde en tu celular</span><b>${nm(me)}</b><small>${esc(cfg.paneSub ? cfg.paneSub(me) : 'Tu respuesta')}</small></div>
        <div class="opts">${optsOf(cfg, q, me).map((o, k) => optHTML(o, k)).join('')}</div>
        <div class="quip"><span>${theirs !== null ? `${partner()} ya respondió. Te toca, ${nm(me)}.` : `${partner()} está respondiendo lo mismo en su celular.`}</span></div>${status()}`;
      $$('.opt', body).forEach(b => b.onclick = () => answer(+b.dataset.i));
    } else if (theirs === null) {
      const r = rng((cfg.seed || 1) * 17 + i);
      body.innerHTML = `${qHead(cfg, i)}<div class="ans-reveal"><div class="ans-row sel"><span>Tu respuesta</span><b>${esc(optsOf(cfg, q, me)[mine])}</b></div>
        <div class="ans-row wait"><span>${partner()}</span><b>Pensando…</b></div></div>
        <div class="quip"><span>${fmt(pick(X.QUIPS.wait, r), { a: P(me).name, b: P(1 - me).name })}</span></div>${status()}`;
    } else {
      if (!xpDone.has(i)) { xpDone.add(i); addXP(2); }
      body.innerHTML = revealHTML(cfg, i, col(0), col(1), `<div class="acts"><button class="btn btn-coral" id="dNext">${i + 1 >= N ? 'Ver resultado' : 'Siguiente'}</button></div>${status()}`);
      $('#dNext', body).onclick = () => { i++; last = ''; view(); };
    }
  };
  const answer = async (k) => {
    const p = [...pair(i)]; p[me] = k; R.d.answers = { ...R.d.answers, [i]: p }; vib(); view();
    ROOM.busy = true;
    const r = await Cloud.roomAnswer(TOKEN, R.code, R.key, round0, i, k);
    ROOM.busy = false;
    if (r.ok) { R.d = r; }
    else if (r.error === 'ronda_vieja') { const s = await Cloud.roomState(TOKEN, R.code, R.key, -1); if (s.ok) R.d = s; }
    else { const p2 = [...pair(i)]; p2[me] = null; R.d.answers = { ...R.d.answers, [i]: p2 }; last = ''; roomError(r); }
    view();
  };
  ROOM.view = view;
  view();
}

// Elegir cómo jugar: un celular por turnos, o dos celulares en vivo.
function duoMode(body, id, lv, cfg, seed, roomOpts = {}) {
  body.innerHTML = `<p class="turn">¿Cómo quieren jugar?</p><div class="opts">
    <button class="opt big" id="mOne">Un celular, por turnos<small>Una sola pantalla: responde uno, pasa el celular y responde el otro</small></button>
    <button class="opt big" id="mTwo">Dos celulares, en vivo<small>Cada uno responde en su celular y los dos ven el resultado al mismo tiempo</small></button></div>`;
  $('#mOne', body).onclick = () => duo(body, cfg);
  $('#mTwo', body).onclick = () => roomLobby(body, id, lv, seed, roomOpts);
}
const whoHTML = (pre) => `<div class="field"><label>¿Quién eres tú?</label><div class="seg who-seg">${[0, 1].map(i => `<button type="button" data-w="${i}" class="${i === pre ? 'on' : ''}">${esc(S.players[i].name)}</button>`).join('')}</div></div>`;
function bindWho(body, pre) {
  let w = pre;
  $$('.who-seg button', body).forEach(b => b.onclick = () => { w = +b.dataset.w; $$('.who-seg button', body).forEach(x => x.classList.toggle('on', x === b)); });
  return () => S.players[w];
}
function roomLobby(body, id, lv, seed, roomOpts) {
  body.innerHTML = `<div class="grid2">
    <div class="panel"><b>Crear una sala</b><p class="muted small" style="margin:6px 0 12px">Tu pareja entra con el código desde su celular.</p>${whoHTML(0)}<button class="btn btn-coral btn-block" id="rNew">Crear sala</button></div>
    <div class="panel"><b>Unirme a la sala de mi pareja</b><p class="muted small" style="margin:6px 0 12px">Escribe el código que ves en su celular.</p>
      <div class="field"><input class="input code-in" id="rCode" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="Código de 6 letras"></div>
      <button class="btn btn-plum btn-block" id="rJoin">Unirme</button></div></div>`;
  const me = bindWho(body, 0);
  $('#rCode', body).oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); };
  $('#rJoin', body).onclick = () => joinRoom($('#rCode', body).value);
  $('#rNew', body).onclick = async (e) => {
    const b = e.currentTarget, p = me(); b.disabled = true;
    const r = await Cloud.roomCreate(TOKEN, id, lv, seed, roomOpts, p.name, p.g);
    b.disabled = false;
    if (!r.ok) return roomError(r);
    saveRoomKey(r.code, r.key);
    const R = { code: r.code, key: r.key, d: r };
    useRoom(R);
    const link = roomLink(r.code);
    const paint = () => {
      if (R.d.players[1]) { ROOM.view = null; toast(`${esc(R.d.players[1].name)} se unió. ¡A jugar!`); return launchRoom(R); }
    };
    body.innerHTML = `<div class="center room-wait"><p class="eyebrow">Sala creada</p><h3 class="big-title">Código de la sala</h3>
      <div class="room-code" id="rcCode">${esc(r.code)}</div>
      <p class="muted">En el celular de tu pareja: abran Querencia, elijan este mismo juego, toquen <b>Dos celulares, en vivo</b> y escriban el código. O envíenle el enlace.</p>
      <div class="share"><input data-link readonly value="${esc(link)}"><button class="btn btn-coral btn-sm" data-copy>Copiar</button></div>
      <a class="btn btn-plum btn-sm" style="margin-top:10px" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent('Juguemos en Querencia. Entra a la sala ' + r.code + ': ' + link)}">Enviar por WhatsApp</a>
      <p class="room-status"><i></i>Esperando a tu pareja…</p></div>`;
    bindEnd(body, {});
    ROOM.view = paint;
  };
}
// Quien se une entra como el otro jugador (si el nombre coincide con el de quien creó la sala, el servidor usa el otro).
async function joinRoom(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) return toast('El código de la sala tiene 6 letras y números.');
  const r = await Cloud.roomJoin(TOKEN, code, S.players[1], S.players[0], roomKeys()[code]?.key);
  if (!r.ok) return roomError(r);
  const key = r.key || roomKeys()[code]?.key;
  saveRoomKey(code, key);
  launchRoom({ code, key, d: r });
}
// Unirse desde un enlace ?sala=CODIGO
function joinFromLink(code) {
  const body = openModal({ eyebrow: 'Dos celulares, en vivo', title: 'Unirse a la sala ' + code });
  body.innerHTML = `<div class="panel center" style="max-width:460px;margin:0 auto"><p class="muted" style="margin-bottom:14px">Tu pareja te invitó a jugar en vivo: cada uno responde en su celular y los dos ven el resultado al mismo tiempo.</p><button class="btn btn-coral btn-block" id="rGo">Entrar a la sala</button></div>`;
  $('#rGo', body).onclick = () => joinRoom(code);
}

// Datos de la partida: de la sala (dos celulares) o nuevos (un celular).
function gameCtx(opts, lv) {
  const R = opts.room;
  if (R) { ONLINE = playersOf(R.d); return { R, seed: +R.d.seed || 1, o: R.d.opts || {}, lv: R.d.level }; }
  return { R: null, seed: Math.floor(Math.random() * 1e9) + 1, o: opts, lv };
}
// Arranca un test: en la sala, por turnos, o primero pregunta cómo quieren jugar.
function play(body, id, c, cfg, roomOpts = {}) {
  cfg = { ...cfg, seed: c.seed };
  if (c.R) return duo(body, { ...cfg, room: c.R });
  if (c.o.turns) return duo(body, cfg);
  duoMode(body, id, c.lv, cfg, c.seed, roomOpts);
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
  return `<div class="gauge"><svg width="200" height="200"><circle cx="100" cy="100" r="${r}" stroke="rgba(255,255,255,.08)" stroke-width="14" fill="none"/><circle class="ring" cx="100" cy="100" r="${r}" stroke="#EC2D63" stroke-width="14" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-t="${c * (1 - pct)}" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)"/></svg><div class="v"><div><b>${big}</b><small>${small}</small></div></div></div>`;
}
const endButtons = (extra = '') => `<div class="sp"></div><div class="acts"><button class="btn btn-plum-outline" data-close-end>Salir</button>${extra}<button class="btn btn-coral" data-again>Jugar otra vez</button></div>`;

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
  title: 'Qué tanto me conoces', eyebrow: 'Por turnos o en dos celulares', levels: false, modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['Uno es el <b>protagonista</b> y responde sobre sí mismo.', 'El otro intenta <b>adivinar</b> qué respondió.', '<b>En un celular:</b> responde el protagonista, pasa el celular y responde el otro. La respuesta queda oculta.', '<b>En dos celulares:</b> cada uno responde en el suyo y los dos ven el resultado de cada pregunta al mismo tiempo.', 'Cada acierto suma. Al final pueden cambiar los roles.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv), s = c.o.subject ? 1 : 0;
    const qs = shuffle([...B.KNOW, ...X.KNOW_EXTRA], rng(c.seed)).slice(0, 8);
    play(body, 'know', c, {
      qs, mode: 'guess', subject: s, label: `Sobre ${P(s).name}`,
      intro: `${P(s).name} responde la verdad. ${P(1 - s).name} intenta adivinar.`,
      paneSub: (i) => i === s ? 'Responde sobre ti' : `Adivina a ${P(s).name}`,
      result: (st) => {
        const ok = qs.filter((_, i) => st.ans[s][i] === st.ans[1 - s][i]).length, pct = ok / qs.length;
        return `<div class="center">${gauge(pct, `${ok}/${qs.length}`, 'aciertos')}<h3 class="big-title">${nm(1 - s)} ${pct >= .75 ? 'te conoce de memoria' : pct >= .5 ? 'te conoce bastante bien' : 'tiene mucho por descubrir'}</h3></div>
          <div class="res-list">${qs.map((q, i) => { const a = st.ans[s][i], b = st.ans[1 - s][i]; return `<div class="res-item ${a === b ? 'ok' : ''}"><div><b>${esc(q.q)}</b><span>${nm(s)}: ${esc(q.o[a])}${a === b ? ' · acertado' : ` · ${nm(1 - s)} dijo: ${esc(q.o[b])}`}</span></div></div>`; }).join('')}</div>
          ${endButtons(`<button class="btn btn-soft" data-swap>Cambiar roles</button>`)}`;
      },
      again: () => G.know.start(body, lv, { turns: true, subject: s }), swap: () => G.know.start(body, lv, { turns: true, subject: 1 - s }),
    }, { subject: s });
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
  const N = labels.length, step = 360 / N, cols = ['#EC2D63', '#3A1422', '#8E1B3E', '#22101A'];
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

// ------------------------------------------------------------- Test de compatibilidad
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
G.compat = {
  title: 'Test de compatibilidad', eyebrow: 'Por turnos o en dos celulares', levels: false, wide: true, modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['12 preguntas al azar sobre 6 áreas: comunicación, diversión, intimidad, futuro, dinero y rutina.', '<b>En un celular:</b> responde uno, pasa el celular y responde el otro. Nadie ve la respuesta del otro hasta que los dos eligen.', '<b>En dos celulares:</b> crean una sala, cada uno responde en su celular y los dos ven la frase de cada pregunta al mismo tiempo.', 'Al final: porcentaje, resultado por área y temas para conversar.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv), qs = compatQs(c.seed);
    play(body, 'compat', c, {
      qs, label: 'Test de compatibilidad', intro: 'Respondan sobre ustedes mismos. Nada de copiar.',
      result: (st) => compatResult(qs, st.ans[0], st.ans[1], P(0).name, P(1).name) + endButtons(),
      again: () => G.compat.start(body, lv, { turns: true }),
    });
  },
};

// ------------------------------------------------------------- Esto o aquello
const ttQs = (seed, lv) => { const r = rng(seed); const T = B.THIS_THAT; const base = lv === 's' ? [...T.s, ...X.THIS_THAT_EXTRA] : lv === 'm' ? [...T.m, ...shuffle(T.s, r).slice(0, 4)] : [...T.x, ...shuffle(T.m, r).slice(0, 3)]; return shuffle(base, r).slice(0, 10).map(o => ({ q: '¿Esto o aquello?', o })); };
function ttResult(qs, A, Bn, nA, nB) {
  const same = qs.filter((_, i) => A[i] === Bn[i]).length, pct = same / qs.length;
  return `<div class="center">${gauge(pct, Math.round(pct * 100) + '%', 'coincidencia')}<h3 class="big-title">${pct >= .8 ? 'Mentes gemelas' : pct >= .6 ? 'Muy conectados' : pct >= .4 ? 'Se complementan' : 'Polos opuestos'}</h3></div>
    <div class="res-list">${qs.map((q, i) => `<div class="res-item ${A[i] === Bn[i] ? 'ok' : ''}"><div><b>${esc(q.o[0])} o ${esc(q.o[1])}</b><span>${esc(nA)}: ${esc(q.o[A[i]])} · ${esc(nB)}: ${esc(q.o[Bn[i]])}</span></div></div>`).join('')}</div>`;
}
G.tt = {
  title: 'Esto o aquello', eyebrow: 'Por turnos o en dos celulares', levels: 'smx', wide: true, modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['Aparecen dos opciones y cada uno elige la suya.', '<b>En un celular:</b> elige uno, pasa el celular y elige el otro.', '<b>En dos celulares:</b> cada uno elige en el suyo y los dos ven el resultado al mismo tiempo.', 'La app comenta si coinciden o no. Al final ven su porcentaje de coincidencia.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv), qs = ttQs(c.seed, c.lv);
    play(body, 'tt', c, { qs, label: 'Esto o aquello', result: (st) => ttResult(qs, st.ans[0], st.ans[1], P(0).name, P(1).name) + endButtons(), again: () => G.tt.start(body, lv, { turns: true }) });
  },
};

// ------------------------------------------------------------- ¿Quién es más probable?
G.likely = {
  title: '¿Quién es más probable?', eyebrow: 'Votan los dos en secreto', levels: 'smx', modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['Lean la pregunta.', 'Cada uno vota en secreto: por turnos en un celular, o cada uno en el suyo.', 'Si coinciden, suman conexión; si no, les tocará defender su voto.', 'Al final verán quién “ganó” más categorías.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv);
    const qs = shuffle(B.LIKELY[c.lv], rng(c.seed)).slice(0, 10).map(q => ({ q, o: [P(0).name, P(1).name] }));
    play(body, 'likely', c, {
      qs, label: 'Voten', intro: 'Voten en secreto, sin mirar.', paneSub: () => 'Tu voto',
      result: (st) => {
        const t = [0, 0]; let m = 0; qs.forEach((_, i) => { t[st.ans[0][i]]++; t[st.ans[1][i]]++; if (st.ans[0][i] === st.ans[1][i]) m++; });
        return `<div class="center">${gauge(m / qs.length, `${m}/${qs.length}`, 'coincidencias')}<h3 class="big-title">${t[0] === t[1] ? 'Empate total' : `${nm(t[0] > t[1] ? 0 : 1)} se lleva más votos`}</h3><p class="muted">${nm(0)}: ${t[0]} votos · ${nm(1)}: ${t[1]} votos</p></div>
          <div class="res-list">${qs.map((q, i) => `<div class="res-item ${st.ans[0][i] === st.ans[1][i] ? 'ok' : ''}"><div><b>${esc(q.q)}</b><span>${nm(0)} votó por ${nm(st.ans[0][i])} · ${nm(1)} votó por ${nm(st.ans[1][i])}</span></div></div>`).join('')}</div>${endButtons()}`;
      },
      again: () => G.likely.start(body, lv, { turns: true }),
    });
  },
};

// ------------------------------------------------------------- Termómetro de pasión
G.heat = {
  title: 'Termómetro de pasión', eyebrow: 'Deseos compartidos', levels: 'mx', modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['Aparece una propuesta.', 'Cada uno califica en secreto cuánto le apetece: Nada, Algo, Mucho o Ya mismo.', 'Si los dos ponen Mucho o Ya mismo, es un deseo compartido.', 'Al final verán su lista de deseos compartidos.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv);
    const qs = shuffle(c.lv === 'x' ? [...X.HEAT.x, ...X.HEAT.m] : X.HEAT.m, rng(c.seed)).slice(0, 8).map(q => ({ q, o: ['Nada', 'Algo', 'Mucho', 'Ya mismo'] }));
    play(body, 'heat', c, {
      qs, label: 'Califiquen en secreto', intro: 'Nadie juzga: respondan con sinceridad.', isSame: (a, b) => a >= 2 && b >= 2,
      result: (st) => {
        const hits = qs.filter((_, i) => st.ans[0][i] >= 2 && st.ans[1][i] >= 2);
        return `<div class="center"><p class="eyebrow">Resultado</p><h3 class="big-title">${hits.length} deseos compartidos</h3><p class="muted">${hits.length ? 'Agéndenlos. Ya saben qué hacer.' : 'Sigan explorando: la confianza se construye jugando.'}</p></div>
          <div class="res-list">${hits.map(h => `<div class="res-item ok"><div><b>${esc(h.q)}</b></div></div>`).join('')}</div>${endButtons()}`;
      },
      again: () => G.heat.start(body, lv, { turns: true }),
    });
  },
};

// ------------------------------------------------------------- Lenguajes del amor
G.love = {
  title: 'Lenguajes del amor', eyebrow: 'Test para los dos', levels: false, wide: true, modes: ['Un celular, por turnos', 'Dos celulares, en vivo'],
  how: ['Diez preguntas: elijan lo que más les hace sentir amados.', 'Responden por turnos en un celular, o cada uno en el suyo.', 'Descubran el lenguaje del amor de cada uno y cómo hablar el del otro.'],
  start(body, lv, opts = {}) {
    const c = gameCtx(opts, lv);
    const qs = B.LOVE_LANG_Q.map(p => ({ q: '¿Qué te hace sentir más amado/a?', o: p.map(x => x[0]), k: p.map(x => x[1]) }));
    play(body, 'love', c, {
      qs, label: 'Lenguajes del amor', intro: 'No hay respuestas correctas. Elijan con el corazón.',
      result: (st) => {
        const top = (i) => { const c = { P: 0, T: 0, R: 0, S: 0, C: 0 }; st.ans[i].forEach((a, k) => c[qs[k].k[a]]++); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
        return `<div class="grid2">${[0, 1].map(i => { const t = top(i), L = B.LOVE_LANG[t[0][0]]; return `<div class="panel ${i ? 'plum' : ''}"><p class="eyebrow ${i ? 'light' : ''}">${nm(i)}</p><h3>${esc(L.name)}</h3><p style="opacity:.8;margin:8px 0 14px;font-size:.92rem">${esc(L.tip)}</p>
          <div class="bars">${t.map(([k, v]) => `<div class="bar-row"><div class="lbl"><span>${esc(B.LOVE_LANG[k].name)}</span><b>${v * 10}%</b></div><div class="bar"><i data-w="${v * 10}"></i></div></div>`).join('')}</div></div>`; }).join('')}</div>${endButtons()}`;
      },
      again: () => G.love.start(body, lv, { turns: true }),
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
  ['tt', 'Esto o aquello', 'Dos opciones, cada uno elige la suya.', ['Por turnos', 'Dos celulares']],
  ['likely', '¿Quién es más probable?', 'Voten en secreto y comparen.', ['Por turnos', 'Dos celulares']],
  ['love', 'Lenguajes del amor', 'Descubran cómo se sienten amados.', ['Test', 'Dos celulares']],
  ['heat', 'Termómetro de pasión', 'Descubran deseos compartidos.', ['+18', 'Dos celulares']],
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

// =====================================================================
//  LA CARTA: categorías y ficha de cada juego (solo presentación: los juegos son los mismos de G)
// =====================================================================
const cnt = (o) => Array.isArray(o) ? o.length : o && typeof o === 'object' ? Object.values(o).reduce((a, v) => a + cnt(v), 0) : 0;
const CARTA = [
  { id: 'retos', name: 'Retos', line: 'Atrévanse con verdades, retos y misiones.', img: 'verdad-reto', games: ['vr', 'daily', 'secret', 'bomb'] },
  { id: 'preguntas', name: 'Preguntas', line: 'Conózcanse un poco más cada noche.', img: 'conocer', games: ['know', 'deep', 'two', 'complete'] },
  { id: 'tests', name: 'Tests', line: 'Respondan juntos y midan su conexión.', img: 'compat', games: ['compat', 'love', 'tt'] },
  { id: 'beber', name: 'Para beber', line: 'Un sorbo por cada confesión.', img: 'hero', games: ['never', 'likely'] },
  { id: 'cartas', name: 'Cartas y deseo', line: 'Cartas, dados y ruletas que suben la temperatura.', img: 'noche-2', games: ['deck', 'dice', 'desire', 'heat'] },
  { id: 'mini', name: 'Minijuegos', line: 'Un celular, dos dedos, mucha prisa.', img: 'pareja', games: ['reflex', 'taps', 'trivia'] },
  { id: 'citas', name: 'Citas', line: 'Que la suerte elija su próxima cita.', img: 'ruleta', games: ['roulette'] },
];
// Ficha: frase corta (máx. 8 palabras), intensidad 1–5, foto y tercer dato [número, etiqueta, ¿se cuenta como carta?]
const FICHA = {
  vr: ['Verdad o reto, con puntos y penitencias.', 3, 'verdad-reto', () => [cnt(B.TRUTHS) + cnt(B.DARES) + cnt(B.PACKS), 'cartas', 1]],
  daily: ['Un reto nuevo para ustedes cada día.', 2, 'idea-4', () => [cnt(X.DAILY), 'retos', 1]],
  secret: ['Cumple tu misión sin que te descubran.', 2, 'idea-6', () => [cnt(B.SECRET), 'misiones', 1]],
  bomb: ['Respondan rápido antes de que explote.', 3, 'idea-5', () => [cnt(B.BOMB), 'consignas', 1]],
  know: ['Uno responde, el otro adivina.', 1, 'conocer', () => [cnt(B.KNOW) + cnt(X.KNOW_EXTRA), 'preguntas', 1]],
  deep: ['Preguntas para conocerse de verdad.', 2, 'profundas', () => [cnt(B.DEEP), 'preguntas', 1]],
  two: ['¿Quién engaña mejor a quién?', 2, 'idea-1', () => [cnt(X.TWO_TRUTHS), 'temas', 1]],
  complete: ['Completa la frase sin pensarlo.', 2, 'idea-3', () => [cnt(X.COMPLETE), 'frases', 1]],
  compat: ['Doce preguntas y su porcentaje de conexión.', 1, 'compat', () => [cnt(B.COMPAT), 'preguntas', 1]],
  love: ['Descubran cómo se sienten amados.', 1, 'login', () => [cnt(B.LOVE_LANG_Q), 'preguntas', 1]],
  tt: ['Dos opciones: ¿coinciden o no?', 2, 'pareja', () => [cnt(B.THIS_THAT) + cnt(X.THIS_THAT_EXTRA), 'duelos', 1]],
  never: ['Confiesa lo que sí hiciste.', 3, 'noche-1', () => [cnt(B.NEVER), 'cartas', 1]],
  likely: ['Voten en secreto quién lo haría.', 2, 'hero', () => [cnt(B.LIKELY), 'preguntas', 1]],
  deck: ['Un mazo para él y otro para ella.', 3, 'noche-2', () => [cnt(B.DECK_HER) + cnt(B.DECK_HIM), 'cartas', 1]],
  dice: ['Acción, zona y tiempo al azar.', 4, 'idea-2', () => [10, 'minutos', 0]],
  desire: ['Gira la ruleta y cumple el premio.', 4, 'verdad-reto', () => [cnt(B.WHEEL), 'premios', 1]],
  heat: ['Descubran qué deseos comparten.', 5, 'login', () => [cnt(X.HEAT), 'propuestas', 1]],
  reflex: ['Toca primero cuando cambie el color.', 1, 'idea-2', () => [3, 'minutos', 0]],
  taps: ['Diez segundos de toques sin parar.', 1, 'ruleta', () => [1, 'minuto', 0]],
  trivia: ['Cultura romántica por turnos.', 1, 'idea-3', () => [cnt(B.TRIVIA), 'preguntas', 1]],
  roulette: ['Gira y descubre su próxima cita.', 1, 'ruleta', () => [cnt(B.DATES), 'citas', 1]],
};
const ficha = (id) => { const [line, lvl, img, k] = FICHA[id], [n, unit, count] = k(); return { name: G[id].title, line, lvl, img, n, unit, count, players: 2 }; };
// Fotos de la pareja para el fondo de la carta
const PHOTOS = ['img/hero.jpg', 'img/pareja.jpg', 'img/verdad-reto.jpg', 'img/conocer.jpg', 'img/compat.jpg', 'img/noche-2.jpg', 'img/login.jpg', 'img/ruleta.jpg'];

// ------------------------------------------------------------- Mis favoritos (06 · fly to cart)
let carta = null;
const isFav = (id) => (S.favs || []).includes(id);
function paintFavs() {
  const n = (S.favs || []).length, b = $('#favCount');
  b.hidden = !n; if (n) Fx.odo(b, n);
  $$('[data-fav]').forEach(x => x.setAttribute('aria-pressed', String(isFav(x.dataset.fav))));
  carta && carta.refresh();
}
function toggleFav(id, src) {
  S.favs = isFav(id) ? S.favs.filter(x => x !== id) : [...(S.favs || []), id]; save();
  const on = isFav(id), nav = $('#favBtn');
  if (on && src && nav.offsetParent) {
    const thumb = document.createElement('div');
    thumb.className = 'fly-thumb'; thumb.style.backgroundImage = `url(img/t/${FICHA[id][2]}.jpg)`;
    Fx.fly(thumb, src, nav.querySelector('svg'), { arc: .55, rot: 20 }).then(() => { Fx.bump(nav); paintFavs(); });
    $$('[data-fav]').forEach(x => x.setAttribute('aria-pressed', String(isFav(x.dataset.fav))));
  } else paintFavs();
  toast(on ? `${esc(G[id].title)} quedó en Mis favoritos.` : `${esc(G[id].title)} salió de Mis favoritos.`, 2000);
  return on;
}
document.addEventListener('click', e => { const f = e.target.closest('[data-fav]'); if (f) { e.preventDefault(); toggleFav(f.dataset.fav, f); } });
function openFavs() {
  const body = openModal({ eyebrow: 'Guardados', title: 'Mis favoritos' });
  const paint = () => {
    const f = (S.favs || []).filter(id => G[id] && FICHA[id]);
    body.innerHTML = f.length ? `<div class="fav-list">${f.map(id => `<div class="fav-row"><span class="fav-ph" style="background-image:url(img/t/${FICHA[id][2]}.jpg)"></span><div class="fav-tx"><b>${esc(G[id].title)}</b><small>${esc(FICHA[id][0])}</small></div>
      <button class="icon-btn" data-unfav="${id}" aria-label="Quitar ${esc(G[id].title)} de favoritos"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><button class="btn btn-coral btn-sm magnetic" data-play="${id}">Jugar</button></div>`).join('')}</div>`
      : `<div class="empty-favs"><span class="ef-ic">${ICON.heartLine}</span><h3>Aún no guardan juegos</h3><p class="muted">Toquen el corazón de un juego en la carta.</p></div>`;
    $$('[data-unfav]', body).forEach(b => b.onclick = () => { toggleFav(b.dataset.unfav); paint(); });
  };
  paint();
}
$('#favBtn').onclick = openFavs;

// ------------------------------------------------------------- La carta completa (lista con vista previa: 05 · hover image reveal)
const pipsHTML = (n) => `<span class="pips" role="img" aria-label="Intensidad ${n} de 5">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</span>`;
$('#menuList').innerHTML = CARTA.map((c, ci) => `<section class="menu-cat"><h3><span>${pad(ci + 1)}</span>${esc(c.name)}</h3><ul>${c.games.map(id => `<li class="${lvClass(FICHA[id][1])}">
  <button class="menu-row" data-play="${id}" data-reveal="img/t/${FICHA[id][2]}.jpg"><span class="mr-name">${esc(G[id].title)}</span><span class="mr-lead" aria-hidden="true"></span>${pipsHTML(FICHA[id][1])}</button>
  <button class="mini-fav" data-fav="${id}" aria-pressed="${isFav(id)}" aria-label="Guardar ${esc(G[id].title)} en favoritos">${ICON.heartLine}</button></li>`).join('')}</ul></section>`).join('');

// =====================================================================
//  ABRIR JUEGOS
// =====================================================================
function openGame(id, opts = {}) {
  const g = G[id]; if (!g) return;
  const body = openModal({ eyebrow: g.eyebrow, title: g.title, wide: g.wide });
  M.id = id;
  if (opts.room) {
    // Partida en sala: el nivel lo eligió quien creó la sala.
    M.level = opts.room.d.level;
    $('#mLevels').innerHTML = `<span class="lv on room-chip">Sala ${esc(opts.room.code)}${g.levels ? ' · ' + LV[M.level] : ''}</span>`;
    return g.start(body, M.level, opts);
  }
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
const apkExists = () => fetch(window.QUERENCIA_APK || 'downloads/querencia.apk', { method: 'HEAD' }).then(r => r.ok).catch(() => false);
async function download(kind) {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!kind) kind = ios ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'pc';
  if (isStandalone()) { toast('Ya están usando Querencia instalada como app.'); return; }
  // Primero el instalador del navegador: debe abrirse en el mismo toque, sin esperas.
  if (kind !== 'ios' && deferred) {
    const d = deferred; deferred = null;
    d.prompt();
    d.userChoice.then(c => { if (c.outcome === 'accepted') toast('Instalando Querencia…'); }).catch(() => { });
    return;
  }
  if (kind === 'android' && await apkExists()) { location.href = window.QUERENCIA_APK || 'downloads/querencia.apk'; return; }
  if (kind === 'ios' && window.QUERENCIA_APPSTORE) { location.href = window.QUERENCIA_APPSTORE; return; }
  const steps = {
    android: ['Abre esta página en <b>Chrome</b>.', 'Toca el menú de tres puntos, arriba a la derecha.', 'Elige <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.', 'Querencia aparecerá con su ícono, como cualquier app.'],
    ios: ['Abre esta página en <b>Safari</b>.', 'Toca el botón <b>Compartir</b> (el cuadrado con la flecha).', 'Elige <b>Agregar a pantalla de inicio</b> y toca <b>Agregar</b>.', 'Querencia aparecerá con su ícono y se abrirá a pantalla completa.'],
    pc: ['Abre esta página en <b>Chrome</b> o <b>Edge</b>.', 'En la barra de direcciones, toca el ícono de <b>Instalar</b> (una pantalla con una flecha).', 'Confirma con <b>Instalar</b>.', 'Querencia se abrirá en su propia ventana.'],
  };
  const body = openModal({ eyebrow: 'Descargar', title: 'Instalar Querencia' });
  body.innerHTML = `<div class="seg" id="dlSeg">${[['android', 'Android'], ['ios', 'iPhone'], ['pc', 'Computadora']].map(([k, l]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('')}</div><div class="sp"></div><div class="howto" id="dlSteps"></div>
    <p class="muted" style="font-size:.88rem">Es gratis, ocupa muy poco espacio y funciona sin conexión.${installed ? ' Ya la instalaron en este dispositivo: búsquenla en su pantalla de inicio.' : kind === 'ios' ? ' En iPhone, Apple solo permite instalarla así, desde Safari.' : ' Si el botón no abrió el instalador, puede que ya esté instalada o que su navegador no lo permita: sigan estos pasos.'}</p>`;
  const paint = (k) => { $('#dlSteps', body).innerHTML = `<ol>${steps[k].map(s => `<li>${s}</li>`).join('')}</ol>`; $$('#dlSeg button', body).forEach(b => b.classList.toggle('on', b.dataset.k === k)); };
  $$('#dlSeg button', body).forEach(b => b.onclick = () => paint(b.dataset.k)); paint(kind);
}
document.addEventListener('click', e => { const d = e.target.closest('[data-download]'); if (d) download(d.dataset.download || null); });

// =====================================================================
//  NAV y arranque
// =====================================================================
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true }); onScroll();
paintCounters(); renderDailyPreview(); renderWall(); paintTip(); paintRitual();
Fx.initMagnetic(); Fx.initReveal(); Fx.watchModal($('#modal'));
carta = initCarta({ cats: CARTA, game: ficha, photos: PHOTOS, play: (id) => openGame(id), isFav, toggleFav });
paintFavs();

// Botones de cuenta y administración en la barra superior
const ADMIN = ACC.me.role === 'admin' || ACC.me.role === 'superadmin';
$('.nav-r').insertAdjacentHTML('afterbegin', `${ADMIN ? '<button class="nav-ic nav-admin" data-acc="admin" aria-label="Administración" title="Administración"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Admin</span></button>' : ''}
  <button class="nav-ic acc-btn" data-acc="account" aria-label="Mi cuenta" title="Mi cuenta"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`);
Acc.notices(toast);
Acc.watch(ACC.offline);
if (ACC.offline) toast('Sin conexión: están jugando con la copia guardada en este dispositivo.', 4000);

// Enlace de sala para jugar en dos celulares: ?sala=CODIGO
(function fromLink() {
  const code = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return;
  joinFromLink(code);
})();
