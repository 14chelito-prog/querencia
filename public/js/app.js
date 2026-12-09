// =====================================================================
//  QUERENCIA · Aplicación principal
// =====================================================================
import * as C from './content.js';
import { $, $$, esc, shuffle, pick, sfx, vibrate, toast, modal, confirmBox, confetti, startFx, ring, animateRings, countUp, LOGO_SVG, today } from './ui.js';
import { S, on, detectServer, seedDefaultUsers, register, login, resume, logout, save, levelInfo, reward, track, chestReady, openChest, claimMission, buy, setTheme, changePin, coupleCode, coupleJoin, partnerInfo, Room } from './store.js';
import { GAMES, CATS, COMPAT_GAME, LOVE_GAME, findGame, runGame, howTo } from './games.js';

const app = $('#app');
let tab = 'home', nav;

// ------------------------------------------------------------- Arranque
(async function boot() {
  startFx();
  app.innerHTML = `<div class="auth"><div class="logo-mark">${LOGO_SVG}</div><p class="muted small center" style="margin-top:14px">☁️ Conectando con el servidor...</p></div>`;
  await seedDefaultUsers();
  await detectServer();
  const u = await resume();
  if (u) { setTheme(u.theme); shell(); } else authLogin();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();

on('levelup', (lv) => {
  const li = levelInfo(); sfx.win(); vibrate([60, 40, 120]); confetti(innerWidth / 2, innerHeight / 2.4, 140);
  modal(`<div class="levelup"><div class="ring"><div class="num t-gold">${lv}</div></div><h2 class="t-silver">¡Subieron de nivel!</h2>
    <p class="muted">Rango: <b class="t-gold">${li.rankIcon} ${li.rank}</b></p><p>+${50} monedas de regalo 💰</p><div class="sp"></div>
    <button class="btn btn-gold block" data-close>¡Seguir jugando!</button></div>`, { centered: true });
});
on('achievement', (a) => { toast(`Logro desbloqueado: <b>${a.name}</b> · +40 💰`, a.icon, 3500); sfx.win(); });
on('mission', (m) => toast(`Misión lista para cobrar: <b>${m.t}</b>`, '🎯', 3200));
on('change', () => refreshHeader());

function refreshHeader() {
  if (!S.user) return;
  const li = levelInfo();
  $$('[data-coins]').forEach(e => e.textContent = S.user.coins);
  $$('[data-lv]').forEach(e => e.textContent = 'Nv. ' + li.lv);
  $$('[data-xpbar]').forEach(e => e.style.width = (li.pct * 100) + '%');
}

// =====================================================================
//  AUTENTICACIÓN: usuario + PIN de 4 dígitos
// =====================================================================
function authLogin(prefill = '') {
  nav?.remove(); nav = null;
  let pin = '';
  app.innerHTML = `<div class="auth">
    <div class="logo-mark">${LOGO_SVG}</div>
    <h1 class="brand t-gold">Querencia</h1>
    <p class="slogan">El juego de ser dos.</p>
    <div class="field"><label>Usuario</label><input class="input" id="lu" autocomplete="username" autocapitalize="none" placeholder="tu_usuario" value="${esc(prefill)}"></div>
    <div class="field"><label class="center">PIN de 4 números</label><div class="pin-dots" id="dots">${'<i></i>'.repeat(4)}</div></div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button class="ghost" data-k="bio">🔒</button><button data-k="0">0</button><button class="ghost" data-k="del">⌫</button></div>
    <p class="center muted small" id="lerr" style="min-height:1.2em"></p>
    <div class="center"><button class="link" id="toReg">¿Nuevos aquí? Crear cuenta</button></div>
    <p class="center muted small">${S.online ? '☁️ Servidor conectado · Listo para jugar en 2 celulares' : '📱 Modo sin conexión (1 celular)'}</p>
  </div>`;
  const dots = $('#dots'), err = $('#lerr');
  const paint = () => $$('i', dots).forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const submit = async () => {
    const u = $('#lu').value;
    if (!u.trim()) { err.textContent = 'Escribe tu usuario.'; pin = ''; paint(); return; }
    try { const p = await login(u, pin); setTheme(p.theme); sfx.ok(); shell(); toast(`¡Hola, ${esc(p.name)}! 💞`, '👋'); }
    catch (e) { sfx.bad(); vibrate([50, 50, 50]); err.textContent = e.message; dots.classList.add('err'); setTimeout(() => { dots.classList.remove('err'); pin = ''; paint(); }, 450); }
  };
  $$('.keypad button').forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'bio') { toast('Tu PIN protege su espacio privado 🔒', '🔒'); return; }
    else if (pin.length < 4) pin += k;
    paint(); vibrate(8);
    if (pin.length === 4) setTimeout(submit, 120);
  });
  addEventListener('keydown', function kd(e) {
    if (!$('#dots')) return removeEventListener('keydown', kd);
    if (document.activeElement === $('#lu')) { if (e.key === 'Enter') $('#lu').blur(); return; }
    if (/^\d$/.test(e.key) && pin.length < 4) { pin += e.key; paint(); if (pin.length === 4) setTimeout(submit, 120); }
    if (e.key === 'Backspace') { pin = pin.slice(0, -1); paint(); }
  });
  $('#toReg').onclick = authRegister;
}

function authRegister() {
  const st = { gender: '', partnerGender: '' };
  app.innerHTML = `<div class="auth" style="justify-content:flex-start">
    <div class="row between"><button class="iconbtn" id="back">←</button><h2 class="brand t-gold" style="font-size:1.8rem">Crear cuenta</h2><span style="width:42px"></span></div>
    <div class="field"><label>Tu nombre</label><input class="input" id="rn" placeholder="Ej: Sofía" maxlength="24"></div>
    <div class="field"><label>Soy</label><div class="seg" data-seg="gender"><button data-v="h">👨 Hombre</button><button data-v="m">👩 Mujer</button></div></div>
    <div class="field"><label>Nombre de tu pareja</label><input class="input" id="rp" placeholder="Ej: Daniel" maxlength="24"></div>
    <div class="field"><label>Mi pareja es</label><div class="seg" data-seg="partnerGender"><button data-v="h">👨 Hombre</button><button data-v="m">👩 Mujer</button></div></div>
    <div class="field"><label>Usuario</label><input class="input" id="ru" placeholder="sofi_y_dani" autocapitalize="none" maxlength="20"></div>
    <div class="grid2"><div class="field"><label>PIN (4 números)</label><input class="input" id="rk" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="••••"></div>
      <div class="field"><label>Repite el PIN</label><input class="input" id="rk2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="••••"></div></div>
    <label class="check"><input type="checkbox" id="radult"><span>Ambos somos <b>mayores de 18 años</b> y queremos desbloquear el contenido +18 (puedes activarlo después).</span></label>
    <p class="muted small center" id="rerr" style="min-height:1.2em;color:var(--red2)"></p>
    <button class="btn btn-gold block" id="rgo">Crear cuenta y jugar 💞</button>
    <p class="muted small center">Las cartas se adaptan a tu género. Puedes usar una cuenta para los dos en un celular, o una cuenta cada uno para jugar en 2 celulares.</p>
  </div>`;
  $$('[data-seg]').forEach(seg => $$('button', seg).forEach(b => b.onclick = () => { $$('button', seg).forEach(x => x.classList.remove('on')); b.classList.add('on'); st[seg.dataset.seg] = b.dataset.v; }));
  $('#back').onclick = () => authLogin();
  $('#rgo').onclick = async () => {
    const err = $('#rerr'); err.textContent = '';
    if ($('#rk').value !== $('#rk2').value) { err.textContent = 'Los PIN no coinciden.'; return; }
    try {
      const p = await register({ name: $('#rn').value.trim(), username: $('#ru').value, pin: $('#rk').value, gender: st.gender, partnerName: $('#rp').value.trim() || 'Mi amor', partnerGender: st.partnerGender || (st.gender === 'h' ? 'm' : 'h'), adult: $('#radult').checked });
      sfx.win(); confetti(); shell(); toast(`¡Bienvenidos, ${esc(p.name)} & ${esc(p.partnerName)}! Regalo: 100 💰 y 3 🃏`, '🎁', 4000);
    } catch (e) { err.textContent = e.message; sfx.bad(); }
  };
}

// =====================================================================
//  SHELL + NAVEGACIÓN
// =====================================================================
const TABS = [['home', '🎮', 'Juegos'], ['test', '💑', 'Test'], ['dates', '🌹', 'Citas'], ['rewards', '🎁', 'Premios'], ['profile', '👤', 'Perfil']];
function shell() {
  app.innerHTML = `<div class="view" id="view"></div>`;
  nav?.remove();
  nav = document.createElement('nav'); nav.className = 'nav';
  nav.innerHTML = TABS.map(([k, i, l]) => `<button data-t="${k}"><span class="i">${i}</span>${l}</button>`).join('');
  document.body.appendChild(nav);
  $$('button', nav).forEach(b => b.onclick = () => go(b.dataset.t));
  go(tab);
}
function go(t) {
  tab = t;
  const v = $('#view'); if (!v) return shell();
  v.className = 'view'; v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
  v.scrollTop = 0; nav.style.display = '';
  $$('button', nav).forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ({ home: viewHome, test: viewTest, dates: viewDates, rewards: viewRewards, profile: viewProfile })[t](v);
  animateRings(v);
}

function header() {
  const u = S.user, li = levelInfo();
  return `<div class="hero-user"><div class="avatar">${u.gender === 'm' ? '👩' : '👨'}</div>
    <div style="flex:1;min-width:0"><div class="row" style="gap:8px"><b style="font-size:1.08rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.name)} <span class="t-red">&</span> ${esc(u.partnerName)}</b></div>
      <div class="row" style="gap:8px;margin-top:3px"><span class="lvl-badge" data-lv>Nv. ${li.lv}</span><span class="muted small">${li.rankIcon} ${li.rank}</span></div>
      <div class="xpbar"><i data-xpbar style="width:${li.pct * 100}%"></i></div></div>
    <div class="coins">💰 <span data-coins>${u.coins}</span></div></div>`;
}

// =====================================================================
//  INICIO: juegos
// =====================================================================
function viewHome(v) {
  const u = S.user;
  v.innerHTML = header() + `
    <div class="sp"></div>
    <div class="panel gold-edge row between" id="quick" style="cursor:pointer"><div class="row"><span style="font-size:1.8rem">🎲</span><div><b>¿No saben qué jugar?</b><div class="muted small">Elegimos un juego al azar</div></div></div><span class="t-gold">➜</span></div>
    ${S.online ? `<div class="sp"></div><button class="btn btn-ghost block" id="joinRoom">📡 Unirse a partida con código</button>` : ''}
    ${Object.entries(CATS).map(([k, c]) => `<div class="section-title"><h3>${c.icon} ${c.name}</h3></div>
      <div class="tiles">${GAMES.filter(g => g.cat === k).map(tile).join('')}</div>`).join('')}`;
  $$('[data-play]', v).forEach(b => b.onclick = () => setup(findGame(b.dataset.play)));
  $$('[data-how]', v).forEach(b => b.onclick = () => howTo(findGame(b.dataset.how)));
  $('#quick').onclick = () => setup(pick(GAMES));
  $('#joinRoom') && ($('#joinRoom').onclick = joinDialog);
}
const tile = (g) => `<div class="tile" style="--tc:${g.color}">
  ${g.minLevel ? '<span class="badge18">HOT</span>' : g.online ? '<span class="badge2">📱📱</span>' : ''}
  <div class="ic">${g.icon}</div><div class="nm">${esc(g.name)}</div>
  <div class="acts"><button class="btn btn-accent" data-play="${g.id}">▶ Jugar</button><button class="btn btn-ghost how" data-how="${g.id}" aria-label="Cómo se juega">?</button></div></div>`;

// ------------------------------------------------------------- Configuración de partida
function setup(game) {
  const u = S.user;
  const minIdx = game.minLevel === 'm' ? 1 : 0;
  let level = minIdx ? 'm' : 's', mode = 'one';
  const m = modal(`<div class="center"><div style="font-size:3rem">${game.icon}</div><h2>${esc(game.name)}</h2>
      <p class="muted small">${esc(u.name)} & ${esc(u.partnerName)}</p></div><div class="sp"></div>
    ${game.levels === false ? '' : `<div class="field"><label>Nivel</label><div class="chips" id="lv">${Object.values(C.LEVELS).map((l, i) => `<button class="chip ${l.cls} ${i < minIdx || (l.id === 'x' && !u.adult) ? 'locked' : ''}" data-l="${l.id}">${l.icon} ${l.name}${l.id === 'x' && !u.adult ? ' 🔒' : ''}</button>`).join('')}</div></div><div class="sp"></div>`}
    ${game.online && S.online ? `<div class="field"><label>Modo</label><div class="seg" id="md"><button data-m="one" class="on">📱 Un celular</button><button data-m="two">📱📱 Dos celulares</button></div></div><div class="sp"></div>` : ''}
    <div class="actions"><button class="btn btn-ghost" data-how>¿Cómo se juega?</button><button class="btn btn-gold" data-go>▶ ¡Jugar!</button></div>`);
  const paintLv = () => $$('#lv .chip', m.el).forEach(c => c.classList.toggle('on', c.dataset.l === level));
  paintLv();
  $$('#lv .chip', m.el).forEach(c => c.onclick = async () => {
    const l = c.dataset.l;
    if (['s', 'm', 'x'].indexOf(l) < minIdx) return toast('Este juego empieza en nivel Medio 💛', '🌡️');
    if (l === 'x' && !u.adult) { if (!(await enableAdult())) return; c.classList.remove('locked'); c.textContent = '🔥 +18'; }
    level = l; paintLv();
  });
  $$('#md button', m.el).forEach(b => b.onclick = () => { $$('#md button', m.el).forEach(x => x.classList.remove('on')); b.classList.add('on'); mode = b.dataset.m; });
  $('[data-how]', m.el).onclick = () => howTo(game);
  $('[data-go]', m.el).onclick = async () => {
    m.close();
    if (mode === 'two') {
      try { const room = await Room.create(game.id, level); play(game, level, room); }
      catch (e) { toast(e.message, '⚠️'); }
    } else play(game, level, null);
  };
}

async function enableAdult() {
  const ok = await confirmBox('🔥 Activar contenido +18', 'Confirmo que <b>ambos somos mayores de 18 años</b>, que todo se hace con consentimiento y que cualquiera puede pasar una carta sin dar explicaciones.', 'Sí, somos +18');
  if (ok) { S.user.adult = true; save(); toast('Nivel +18 desbloqueado 🔥', '🔥'); }
  return ok;
}

function play(game, level, room) {
  const v = $('#view');
  nav.style.display = 'none';
  v.className = 'view full';
  const players = room ? room.playersList() : [{ name: S.user.name, gender: S.user.gender }, { name: S.user.partnerName, gender: S.user.partnerGender }];
  runGame(v, game, { level, room, players, onExit: () => go(tab) });
}

function joinDialog() {
  const m = modal(`<h2>📡 Unirse a partida</h2><p class="muted">Pídele a tu pareja el código de 4 letras que aparece en su pantalla.</p>
    <input class="input" id="jc" maxlength="4" placeholder="ABCD" style="text-align:center;font-size:2rem;letter-spacing:.4em;text-transform:uppercase"><div class="sp"></div>
    <button class="btn btn-gold block" id="jgo">Unirme</button>`);
  $('#jc', m.el).focus();
  $('#jgo', m.el).onclick = async () => {
    try { const room = await Room.join($('#jc', m.el).value); m.close(); play(findGame(room.game), room.level, room); }
    catch (e) { toast(e.message, '⚠️'); }
  };
}

// =====================================================================
//  TEST
// =====================================================================
function viewTest(v) {
  const u = S.user, last = (u.history || []).filter(h => h.t === 'compat').slice(-5);
  v.innerHTML = `<div class="topbar"><div class="title t-silver brand">Tests de pareja</div></div>
    <div class="panel gold-edge center" style="padding:22px 16px">
      <div style="font-size:3.4rem">💑</div><h2 class="brand" style="font-size:1.7rem">Test de Compatibilidad</h2>
      ${u.best ? `<p class="muted small">Mejor resultado: <b class="t-gold">${u.best}%</b></p>` : '<p class="muted small">12 preguntas · 6 áreas · resultado al instante</p>'}
      <div class="actions" style="margin-top:12px"><button class="btn btn-ghost" data-how="compat">¿Cómo funciona?</button><button class="btn btn-gold" data-play="compat">▶ Comenzar</button></div></div>
    <div class="sp"></div>
    <div class="tiles">${[LOVE_GAME, findGame('know'), findGame('tt'), findGame('heat')].map(tile).join('')}</div>
    ${last.length ? `<div class="section-title"><h3>📈 Historial</h3></div><div class="panel"><div class="bars">${last.map(h => `<div class="bar-row"><div class="lbl"><span>${new Date(h.d).toLocaleDateString()}</span><b>${h.v}%</b></div><div class="bar"><i data-w="${h.v}"></i></div></div>`).join('')}</div></div>` : ''}`;
  $$('[data-play]', v).forEach(b => b.onclick = () => { const g = findGame(b.dataset.play); g.levels === false || g.solo ? startDirect(g) : setup(g); });
  $$('[data-how]', v).forEach(b => b.onclick = () => howTo(findGame(b.dataset.how)));
}
function startDirect(g) {
  if (g.solo || !S.online || !g.online) return play(g, 's', null);
  setup(g);
}

// =====================================================================
//  100 CITAS
// =====================================================================
let dateCat = 'all';
function viewDates(v) {
  const u = S.user;
  const list = C.DATES.filter(d => (u.adult || !C.DATE_CATS[d.cat].adult) && (dateCat === 'all' || (dateCat === 'todo' ? !u.dates.includes(d.id) : d.cat === dateCat)));
  const total = u.adult ? 100 : C.DATES.filter(d => !C.DATE_CATS[d.cat].adult).length, done = u.dates.length;
  v.innerHTML = `<div class="topbar"><div class="title t-silver brand">100 citas contigo</div></div>
    <div class="panel gold-edge row" style="gap:16px"><div class="lv-ring" style="width:96px;height:96px;margin:0">${ring(done / total, 96, 8, 'gd')}<div class="c"><div><b class="t-gold" style="font-size:1.7rem">${done}</b><div class="muted" style="font-size:.62rem">de ${total}</div></div></div></div>
      <div style="flex:1"><b>Su libro de citas</b><p class="muted small" style="margin:4px 0 10px">Cada cita completada: +60 XP y +40 💰</p><button class="btn btn-red btn-sm" id="surprise">🎲 Sorpréndenos</button></div></div>
    <div class="sp"></div>
    <div class="hscroll"><button class="chip ${dateCat === 'all' ? 'on lv-m' : ''}" data-c="all">✨ Todas</button><button class="chip ${dateCat === 'todo' ? 'on lv-m' : ''}" data-c="todo">⏳ Pendientes</button>
      ${Object.entries(C.DATE_CATS).filter(([, c]) => u.adult || !c.adult).map(([k, c]) => `<button class="chip ${dateCat === k ? 'on ' + (c.adult ? 'lv-x' : 'lv-m') : ''}" data-c="${k}">${c.icon} ${c.name}</button>`).join('')}</div>
    <div class="sp"></div>
    <div class="list">${list.map(d => `<div class="item ${u.dates.includes(d.id) ? 'done' : ''}" data-d="${d.id}"><div class="num-badge">${d.id}</div><div class="ic">${u.dates.includes(d.id) ? '✔' : C.DATE_CATS[d.cat].icon}</div><div class="body"><b>${esc(d.t)}</b></div><span class="muted">›</span></div>`).join('')}</div>`;
  $$('[data-c]', v).forEach(c => c.onclick = () => { dateCat = c.dataset.c; viewDates(v); });
  $$('[data-d]', v).forEach(i => i.onclick = () => dateDetail(+i.dataset.d, v));
  $('#surprise').onclick = () => {
    const pend = C.DATES.filter(d => !u.dates.includes(d.id) && (u.adult || !C.DATE_CATS[d.cat].adult));
    if (!pend.length) return toast('¡Completaron todas las citas! 👑', '👑');
    sfx.flip(); dateDetail(pick(pend).id, v, true);
  };
}
function dateDetail(id, v, surprise) {
  const d = C.DATES.find(x => x.id === id), u = S.user, done = u.dates.includes(id), c = C.DATE_CATS[d.cat];
  const m = modal(`<div class="center">${surprise ? '<p class="t-gold small" style="letter-spacing:.2em">✨ LA SUERTE ELIGIÓ ✨</p>' : ''}<div style="font-size:3.6rem">${c.icon}</div><span class="tag">${c.name} · Cita #${d.id}</span>
    <h2 style="margin-top:10px">${esc(d.t)}</h2><p class="muted">${esc(d.d)}</p></div><div class="sp"></div>
    ${done ? `<button class="btn btn-ghost block" data-undo>Marcar como pendiente</button>` : `<button class="btn btn-gold block" data-ok>✔ ¡La hicimos!</button>`}`);
  $('[data-ok]', m.el) && ($('[data-ok]', m.el).onclick = () => { u.dates.push(id); track('dates'); reward(60, 40); sfx.win(); confetti(); m.close(); toast('¡Cita completada! +60 XP · +40 💰', '🌹'); viewDates(v); });
  $('[data-undo]', m.el) && ($('[data-undo]', m.el).onclick = () => { u.dates = u.dates.filter(x => x !== id); save(); m.close(); viewDates(v); });
}

// =====================================================================
//  PREMIOS: cofre, misiones, tienda, logros
// =====================================================================
function viewRewards(v) {
  const u = S.user, ready = chestReady();
  v.innerHTML = `<div class="topbar"><div class="title t-silver brand">Premios</div><div class="coins">💰 <span data-coins>${u.coins}</span></div></div>
    <div class="panel gold-edge center"><div class="chest ${ready ? '' : 'opened'}" id="chest">🎁</div>
      <h3>${ready ? 'Cofre diario disponible' : 'Vuelvan mañana por otro cofre'}</h3><p class="muted small">🔥 Racha: <b class="t-gold">${u.streak} día${u.streak === 1 ? '' : 's'}</b> · más racha, mejor premio</p>
      ${ready ? '<button class="btn btn-gold" id="openChest">Abrir cofre</button>' : ''}</div>
    <div class="section-title"><h3>🎯 Misiones de hoy</h3><span class="muted small">Se renuevan cada día</span></div>
    <div class="list">${u.missions.list.map(mi => `<div class="item ${mi.claimed ? 'done' : ''}"><div class="ic">${mi.claimed ? '✔' : mi.done ? '🎁' : '🎯'}</div><div class="body"><b>${mi.t}</b><div class="bar" style="margin-top:6px"><i data-w="${mi.p / mi.n * 100}"></i></div><span>${mi.p}/${mi.n} · +${mi.xp} XP · +${mi.c} 💰</span></div>${mi.done && !mi.claimed ? `<button class="btn btn-gold btn-sm" data-claim="${mi.id}">Cobrar</button>` : ''}</div>`).join('')}</div>
    <div class="section-title"><h3>🛍️ Tienda</h3><span class="muted small">🃏 Comodines: ${u.wild}</span></div>
    <div class="list">${C.SHOP.filter(i => u.adult || !i.adult).map(i => { const own = i.type !== 'wild' && u.owned.includes(i.id), eq = i.type === 'theme' && u.theme === i.id.split(':')[1];
      return `<div class="item ${own ? 'done' : ''}"><div class="ic">${i.icon}</div><div class="body"><b>${i.name}</b><span>${i.d}</span></div>
      <button class="btn ${own ? 'btn-ghost' : 'btn-gold'} btn-sm" data-buy="${i.id}" ${eq || (own && i.type === 'pack') ? 'disabled' : ''}>${eq ? 'En uso' : own ? (i.type === 'pack' ? 'Tuyo' : 'Usar') : `💰 ${i.price}`}</button></div>`; }).join('')}</div>
    <div class="section-title"><h3>🏅 Logros</h3><span class="muted small">${u.achievements.length}/${C.ACHIEVEMENTS.length}</span></div>
    <div class="ach">${C.ACHIEVEMENTS.map(a => `<div class="a ${u.achievements.includes(a.id) ? 'on' : ''}" data-ach="${a.id}"><div class="e">${a.icon}</div><div class="n">${a.name}</div></div>`).join('')}</div>`;
  $('#openChest') && ($('#openChest').onclick = () => {
    const r = openChest(); if (!r) return;
    sfx.win(); vibrate([40, 30, 80]); confetti(innerWidth / 2, 200, 120);
    modal(`<div class="center"><div style="font-size:4.5rem">✨🎁✨</div><h2 class="t-gold">¡Cofre abierto!</h2><div class="row" style="justify-content:center;gap:10px;margin:14px 0;flex-wrap:wrap"><span class="coins">💰 +${r.coins}</span><span class="coins">⭐ +${r.xp} XP</span>${r.wild ? '<span class="coins">🃏 +1</span>' : ''}</div><button class="btn btn-gold block" data-close>¡Genial!</button></div>`, { centered: true, onClose: () => viewRewards(v) });
  });
  $$('[data-claim]', v).forEach(b => b.onclick = () => { const it = claimMission(b.dataset.claim); if (it) { sfx.win(); confetti(); toast(`+${it.xp} XP · +${it.c} 💰`, '🎯'); viewRewards(v); animateRings(v); } });
  $$('[data-buy]', v).forEach(b => b.onclick = async () => {
    const item = C.SHOP.find(i => i.id === b.dataset.buy);
    try {
      if (item.price && !(item.type !== 'wild' && S.user.owned.includes(item.id)) && !(await confirmBox(`${item.icon} ${item.name}`, `${item.d}<br>Precio: <b>💰 ${item.price}</b>`, 'Comprar'))) return;
      const r = buy(item); if (r === 'bought') { sfx.win(); confetti(); toast(`¡${item.name} desbloqueado!`, item.icon); } viewRewards(v); animateRings(v);
    } catch (e) { sfx.bad(); toast(e.message, '💰'); }
  });
  $$('[data-ach]', v).forEach(a => a.onclick = () => { const x = C.ACHIEVEMENTS.find(y => y.id === a.dataset.ach); toast(`<b>${x.name}</b>: ${x.d}`, x.icon); });
}

// =====================================================================
//  PERFIL
// =====================================================================
function viewProfile(v) {
  const u = S.user, li = levelInfo(), next = C.RANKS.find(r => r[0] > li.lv);
  v.innerHTML = `<div class="topbar"><div class="title t-silver brand">Perfil</div><button class="iconbtn" id="logout" title="Cerrar sesión">⎋</button></div>
    <div class="panel gold-edge center"><div class="lv-ring">${ring(li.pct, 120, 9, 'gp')}<div class="c"><div><b class="t-gold">${li.lv}</b><div class="muted" style="font-size:.66rem">NIVEL</div></div></div></div>
      <h2 class="brand" style="margin-top:8px">${li.rankIcon} ${li.rank}</h2><p class="muted small">${li.cur}/${li.need} XP${next ? ` · próximo rango “${next[1]}” en nivel ${next[0]}` : ''}</p>
      <p class="small">@${esc(u.username)} · ${u.gender === 'm' ? '👩' : '👨'} ${esc(u.name)} <span class="t-red">♥</span> ${u.partnerGender === 'm' ? '👩' : '👨'} ${esc(u.partnerName)}</p></div>
    <div class="section-title"><h3>📊 Estadísticas</h3></div>
    <div class="grid2">${[['🎮', 'Partidas', u.stats.games], ['🃏', 'Retos cumplidos', u.stats.cards], ['🧠', 'Preguntas', u.stats.questions], ['🏆', 'Victorias', u.stats.wins], ['🌹', 'Citas', u.dates.length], ['🔥', 'Racha', u.streak + ' días']].map(s => `<div class="panel"><div style="font-size:1.4rem">${s[0]}</div><b style="font-size:1.4rem" class="t-gold">${s[2]}</b><div class="muted small">${s[1]}</div></div>`).join('')}</div>
    <div class="section-title"><h3>💞 Pareja</h3></div>
    <div class="list">
      <div class="item" id="editCouple"><div class="ic">✏️</div><div class="body"><b>Editar nombres y géneros</b><span>Personaliza las cartas</span></div><span>›</span></div>
      ${S.online ? `<div class="item" id="link"><div class="ic">🔗</div><div class="body"><b>${u.partnerUser ? 'Vinculado con @' + esc(u.partnerUser) : 'Vincular cuenta de mi pareja'}</b><span>Para jugar cada uno desde su celular</span></div><span>›</span></div>` : ''}
    </div>
    <div class="section-title"><h3>⚙️ Ajustes</h3></div>
    <div class="list">
      <div class="item" id="adult"><div class="ic">🔥</div><div class="body"><b>Contenido +18</b><span>${u.adult ? 'Activado' : 'Desactivado'}</span></div><span class="tag">${u.adult ? 'ON' : 'OFF'}</span></div>
      <div class="item" id="sound"><div class="ic">🔊</div><div class="body"><b>Sonidos</b><span>Efectos de juego</span></div><span class="tag">${sfx.on ? 'ON' : 'OFF'}</span></div>
      <div class="item" id="pin"><div class="ic">🔐</div><div class="body"><b>Cambiar PIN</b><span>Seguridad de la cuenta</span></div><span>›</span></div>
      <div class="item" id="install"><div class="ic">📲</div><div class="body"><b>Instalar app</b><span>Android y iPhone</span></div><span>›</span></div>
    </div>
    <p class="center muted small" style="margin-top:20px">Querencia · ${S.online ? '☁️ En la nube' : '📱 Guardado en este dispositivo'}</p>`;
  $('#logout').onclick = async () => { if (await confirmBox('Cerrar sesión', 'Necesitarás tu usuario y PIN para volver a entrar.', 'Cerrar sesión')) { const un = u.username; logout(); tab = 'home'; authLogin(un); } };
  $('#editCouple').onclick = () => editCouple(v);
  $('#link') && ($('#link').onclick = () => linkPartner(v));
  $('#adult').onclick = async () => { if (u.adult) { u.adult = false; save(); toast('Contenido +18 desactivado', '🤍'); } else await enableAdult(); viewProfile(v); animateRings(v); };
  $('#sound').onclick = () => { sfx.on = !sfx.on; localStorage.setItem('q_sound', sfx.on ? '1' : '0'); viewProfile(v); animateRings(v); };
  $('#pin').onclick = pinDialog;
  $('#install').onclick = installDialog;
}
function editCouple(v) {
  const u = S.user;
  const seg = (k) => `<div class="seg" data-k="${k}"><button data-v="h" class="${u[k] === 'h' ? 'on' : ''}">👨 Hombre</button><button data-v="m" class="${u[k] === 'm' ? 'on' : ''}">👩 Mujer</button></div>`;
  const m = modal(`<h2>Editar pareja</h2><div class="col"><div class="field"><label>Tu nombre</label><input class="input" id="en" value="${esc(u.name)}" maxlength="24"></div>${seg('gender')}
    <div class="field"><label>Nombre de tu pareja</label><input class="input" id="ep" value="${esc(u.partnerName)}" maxlength="24"></div>${seg('partnerGender')}
    <button class="btn btn-gold block" id="es">Guardar</button></div>`);
  const g = { gender: u.gender, partnerGender: u.partnerGender };
  $$('[data-k]', m.el).forEach(s => $$('button', s).forEach(b => b.onclick = () => { $$('button', s).forEach(x => x.classList.remove('on')); b.classList.add('on'); g[s.dataset.k] = b.dataset.v; }));
  $('#es', m.el).onclick = () => { u.name = $('#en', m.el).value.trim() || u.name; u.partnerName = $('#ep', m.el).value.trim() || u.partnerName; Object.assign(u, g); save(); m.close(); viewProfile(v); animateRings(v); toast('Guardado', '✔'); };
}
async function linkPartner(v) {
  const p = S.user.partnerUser ? await partnerInfo() : null;
  const m = modal(`<h2>🔗 Vincular pareja</h2>
    ${p ? `<div class="panel center"><b>@${esc(p.username)}</b> · ${esc(p.name)}<p class="muted small">Nivel ${levelInfo(p.xp).lv} · ${p.dates?.length || 0} citas</p></div><div class="sp"></div>` : ''}
    <p class="muted">Uno genera un código y el otro lo ingresa en su celular. Así juegan cada uno desde su cuenta.</p>
    <button class="btn btn-gold block" id="gen">Generar mi código</button><div id="code" class="room-code t-gold"></div>
    <div class="row"><input class="input" id="lc" maxlength="6" placeholder="Código de tu pareja" style="text-transform:uppercase"><button class="btn btn-red" id="lj">Unir</button></div>`);
  $('#gen', m.el).onclick = async () => { try { const r = await coupleCode(); $('#code', m.el).textContent = r.code; } catch (e) { toast(e.message, '⚠️'); } };
  $('#lj', m.el).onclick = async () => { try { await coupleJoin($('#lc', m.el).value.toUpperCase()); m.close(); confetti(); toast('¡Cuentas vinculadas! 💞', '🔗'); viewProfile(v); animateRings(v); } catch (e) { toast(e.message, '⚠️'); } };
}
function pinDialog() {
  const m = modal(`<h2>🔐 Cambiar PIN</h2><div class="col"><input class="input" id="op" type="password" inputmode="numeric" maxlength="4" placeholder="PIN actual"><input class="input" id="np" type="password" inputmode="numeric" maxlength="4" placeholder="PIN nuevo"><button class="btn btn-gold block" id="cp">Cambiar</button></div>`);
  $('#cp', m.el).onclick = async () => { try { await changePin($('#op', m.el).value, $('#np', m.el).value); m.close(); toast('PIN actualizado', '🔐'); } catch (e) { toast(e.message, '⚠️'); } };
}

// ------------------------------------------------------------- Instalación (PWA)
let deferred = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
export function installDialog() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (deferred && !ios) { deferred.prompt(); deferred.userChoice.finally(() => deferred = null); return; }
  modal(`<h2>📲 Instalar Querencia</h2>
    <div class="section-title"><h3>🍎 iPhone / iPad</h3></div><ol class="steps"><li><span>Abre esta página en <b>Safari</b>.</span></li><li><span>Toca <b>Compartir</b> ⬆️.</span></li><li><span>Elige <b>“Agregar a pantalla de inicio”</b>.</span></li></ol>
    <div class="section-title"><h3>🤖 Android</h3></div><ol class="steps"><li><span>Abre esta página en <b>Chrome</b>.</span></li><li><span>Toca el menú <b>⋮</b>.</span></li><li><span>Elige <b>“Instalar app”</b> o descarga el APK desde la web.</span></li></ol>
    <button class="btn btn-gold block" data-close>Entendido</button>`);
}
