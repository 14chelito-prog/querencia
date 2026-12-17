// =====================================================================
//  QUERENCIA · La carta: panel de información fijo + carrusel en rueda
//  01 · CARRUSEL GUIADO POR SCROLL
//  Las categorías van sobre una mesa redonda vista desde arriba. La sección es alta y su escenario es
//  position: sticky: el ángulo de la rueda sale de la posición del scroll y se aplica con transform: rotate()
//  en requestAnimationFrame. Al entrar a una categoría, sus juegos aparecen en una segunda rueda igual.
//  En el celular también gira al deslizar con el dedo. Con cada giro cambia al azar la foto de fondo.
// =====================================================================
import { RM, splitText, odo } from './efectos.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pips = (n) => `<span class="pips" aria-hidden="true">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</span>`;
export const lvClass = (n) => n >= 4 ? 'x' : n === 3 ? 'm' : 's';

/**
 * cats:   [{ id, name, line, img, games: [id…] }]
 * game:   (id) => { name, line, lvl, img, n, unit }
 * photos: fotos de la pareja para el fondo
 * play:   (id) => abre el juego · isFav / toggleFav: favoritos
 */
export function initCarta({ cats, game, photos, play, isFav, toggleFav }) {
  const sec = $('#juegos'), sticky = $('.carta-sticky', sec), stage = $('#stage'), wheel = $('#cwheel'), dotsEl = $('#cdots'), snaps = $('#cartaSnaps');
  const bgs = [...sec.querySelectorAll('.carta-bg i')];
  const ui = { name: $('#infoName'), line: $('#infoLine'), kicker: $('#infoKicker'), back: $('#infoBack'), play: $('#infoPlay'), fav: $('#infoFav'), p: $('#chP'), i: $('#chI'), n: $('#chN'), nl: $('#chNl'), hint: $('#cartaHint') };
  const SP = 34;                       // grados entre un elemento y el siguiente sobre la mesa
  const catItems = cats.map(c => {
    const gs = c.games.map(game);
    return { key: c.id, name: c.name, line: c.line, img: c.img, players: 2, lvl: Math.max(...gs.map(g => g.lvl)), n: gs.filter(g => g.count).reduce((a, g) => a + g.n, 0), unit: 'cartas', count: c.games.length };
  });
  let mode = 'cats', items = catItems, catIdx = 0, active = -1;
  let cur = 0, target = 0, drag = 0, raf = 0, last = 0;
  let STEP = 300, R = 300, top0 = 0, vw = 0, vh = 0;
  let els = [];

  // ----------------------------------------------------------- Construcción de la rueda
  function build() {
    wheel.className = 'cwheel ' + mode;
    wheel.innerHTML = items.map((it, i) => mode === 'cats'
      ? `<button class="w-item w-cat" data-i="${i}" tabindex="-1"><span class="w-ph" style="background-image:url(img/t/${it.img}.jpg)"></span><span class="w-name">${esc(it.name)}</span><span class="w-count">${it.count} ${it.count === 1 ? 'juego' : 'juegos'}</span><span class="w-dim"></span></button>`
      : `<button class="w-item w-game ${lvClass(it.lvl)}" data-i="${i}" tabindex="-1"><span class="w-num">${pad(i + 1)}</span><span class="w-name" data-reveal="img/t/${it.img}.jpg">${esc(it.name)}</span>${pips(it.lvl)}<span class="w-suit" aria-hidden="true"></span><span class="w-dim"></span></button>`).join('');
    els = [...wheel.children];
    dotsEl.innerHTML = items.map((it, i) => `<button role="tab" data-d="${i}" aria-label="${esc(it.name)}"><i></i></button>`).join('');
    stage.setAttribute('aria-label', mode === 'cats' ? 'Categorías' : `Juegos de ${cats[catIdx].name}`);
    ui.back.hidden = mode === 'cats';
    active = -1;
  }

  // ----------------------------------------------------------- Medidas (se recalculan solo si cambia el tamaño real)
  function layout(force) {
    const w = stage.clientWidth, h = stage.clientHeight, H = sticky.offsetHeight;
    if (!force && w === vw && h === vh && H === layout.H) return;
    vw = w; vh = h; layout.H = H;
    const it = Math.round(clamp(Math.min(w * .42, h * .44), 128, 236));
    R = Math.round(Math.max(w * .66, it * 1.55));
    const y = Math.round(h * (w < 700 ? .44 : .46));
    wheel.style.cssText = `width:${R * 2}px;height:${R * 2}px;left:${Math.round(w / 2 - R)}px;top:${y}px;--it:${it}px;--R:${R}px`;
    STEP = Math.round(clamp(H * .42, 220, 420));
    sec.style.height = H + (items.length - 1) * STEP + 'px';
    snaps.innerHTML = items.map((_, k) => `<i style="top:${k * STEP}px"></i>`).join('');
    top0 = sec.getBoundingClientRect().top + scrollY;
    readScroll();
    cur = target; paint();
  }
  const readScroll = () => { target = clamp((scrollY - top0) / STEP, 0, items.length - 1); };

  // ----------------------------------------------------------- Pintar un cuadro: solo transform y opacity
  function paint() {
    const rm = RM();
    wheel.style.transform = rm ? 'none' : `rotate(${(-cur * SP).toFixed(2)}deg)`;
    for (let i = 0; i < els.length; i++) {
      const el = els[i], d = i - cur, ad = Math.abs(d);
      if (rm) {
        el.style.transform = `translateY(${-R}px)`;
        el.style.opacity = i === active ? 1 : 0;
        el.style.visibility = i === active ? '' : 'hidden';
        continue;
      }
      const s = 1 - Math.min(ad, 2) * .26;
      el.style.transform = `rotate(${i * SP}deg) translateY(${-R}px) rotate(${(-d * SP).toFixed(2)}deg) scale(${s.toFixed(3)})`;
      el.style.opacity = ad > 2.7 ? 0 : (1 - Math.min(ad, 2.7) * .3).toFixed(3);
      el.style.visibility = ad > 2.7 ? 'hidden' : '';
      el.style.zIndex = 50 - Math.round(ad * 10);
      el.lastElementChild.style.opacity = Math.min(ad, 1).toFixed(3);   // las que no están al frente, apagadas
    }
  }
  function tick(t) {
    const dt = Math.min(64, last ? t - last : 16.7); last = t;
    const goal = clamp(target + drag, -.35, items.length - .65);
    if (RM()) cur = Math.round(clamp(goal, 0, items.length - 1));
    else { cur += (goal - cur) * (1 - Math.pow(.84, dt / 16.7)); if (Math.abs(goal - cur) < .0006) cur = goal; }
    const idx = Math.round(clamp(goal, 0, items.length - 1));
    if (idx !== active) setActive(idx);
    paint();
    if (cur !== goal && !RM()) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  // ----------------------------------------------------------- Panel de información (02 split text + 03 odómetro)
  function setActive(i) {
    const first = active === -1;
    active = i;
    const it = items[i], n = items.length;
    splitText(ui.name, it.name);
    ui.line.textContent = it.line;
    ui.line.classList.remove('in'); void ui.line.offsetWidth; ui.line.classList.add('in');
    ui.kicker.textContent = mode === 'cats' ? `Categoría ${pad(i + 1)} de ${pad(n)}` : `${cats[catIdx].name} · ${pad(i + 1)} de ${pad(n)}`;
    odo(ui.p, it.players); odo(ui.i, it.lvl); odo(ui.n, it.n);
    ui.nl.textContent = it.unit;
    ui.play.textContent = 'Jugar';
    ui.play.setAttribute('aria-label', mode === 'cats' ? `Ver los juegos de ${it.name}` : `Jugar ${it.name}`);
    ui.fav.hidden = mode === 'cats';
    if (mode === 'games') ui.fav.setAttribute('aria-pressed', String(isFav(it.key)));
    els.forEach((e, k) => { e.tabIndex = k === i ? 0 : -1; e.toggleAttribute('aria-current', k === i); e.setAttribute('aria-label', `${items[k].name}${k === i ? (mode === 'cats' ? ', ver juegos' : ', jugar') : ''}`); });
    [...dotsEl.children].forEach((d, k) => { d.classList.toggle('on', k === i); d.setAttribute('aria-selected', String(k === i)); });
    if (!first) { swapBg(); ui.hint.classList.add('gone'); }
  }

  // ----------------------------------------------------------- Fondo: foto de la pareja al azar en cada giro
  let bgOn = 0, bgPhoto = '', bgTimer = 0;
  function swapBg(now) {
    clearTimeout(bgTimer);
    bgTimer = setTimeout(() => {
      const pool = photos.filter(p => p !== bgPhoto), p = pool[Math.floor(Math.random() * pool.length)];
      const im = new Image(); im.src = p;
      (im.decode ? im.decode() : Promise.resolve()).catch(() => { }).then(() => {
        bgPhoto = p;
        const nx = bgs[1 - bgOn];
        nx.style.backgroundImage = `url("${p}")`;
        nx.classList.add('on'); bgs[bgOn].classList.remove('on'); bgOn = 1 - bgOn;
      });
    }, now ? 0 : 220);
  }

  // ----------------------------------------------------------- Navegar
  const html = document.documentElement;
  function scrollToIndex(i) {
    const prev = html.style.scrollBehavior; html.style.scrollBehavior = 'auto';
    scrollTo(0, Math.round(top0 + i * STEP));
    html.style.scrollBehavior = prev;
    readScroll(); kick();
  }
  const go = (i) => scrollToIndex(clamp(i, 0, items.length - 1));
  function swapWheel(fn) {
    if (RM()) return fn();
    stage.classList.add('swap');
    setTimeout(() => { fn(); requestAnimationFrame(() => stage.classList.remove('swap')); }, 230);
  }
  function enter(ci) {
    swapWheel(() => {
      mode = 'games'; catIdx = ci; items = cats[ci].games.map(id => ({ key: id, ...game(id) }));
      build(); layout(true); scrollToIndex(0); cur = -1.2; kick();   // la segunda rueda entra girando
      stage.focus({ preventScroll: true });
    });
  }
  function back() {
    swapWheel(() => {
      mode = 'cats'; items = catItems;
      build(); layout(true); scrollToIndex(catIdx); cur = catIdx + 1.2; kick();
      stage.focus({ preventScroll: true });
    });
  }
  function activate() {
    if (active < 0) return;
    if (mode === 'cats') enter(active); else play(items[active].key);
  }

  // ----------------------------------------------------------- Eventos
  addEventListener('scroll', () => { readScroll(); kick(); }, { passive: true });
  addEventListener('resize', () => layout(), { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => layout()).observe(stage);
  ui.play.addEventListener('click', activate);
  ui.back.addEventListener('click', back);
  ui.fav.addEventListener('click', () => { if (mode === 'games') ui.fav.setAttribute('aria-pressed', String(toggleFav(items[active].key, ui.fav))); });
  dotsEl.addEventListener('click', e => { const d = e.target.closest('[data-d]'); if (d) go(+d.dataset.d); });
  let noClick = false;
  wheel.addEventListener('click', e => {
    if (noClick) { noClick = false; return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const i = +b.dataset.i;
    if (i !== active) go(i); else activate();
  });
  stage.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(active + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(active - 1); }
    else if ((e.key === 'Escape' || e.key === 'Backspace') && mode === 'games') { e.preventDefault(); back(); }
  });
  // Deslizar con el dedo (o arrastrar con el mouse): la rueda sigue al dedo y al soltar queda en la más cercana
  let px = 0, py = 0, state = null, pid = 0, t0 = 0;
  stage.addEventListener('pointerdown', e => { if (e.button) return; px = e.clientX; py = e.clientY; state = 'maybe'; pid = e.pointerId; t0 = performance.now(); });
  stage.addEventListener('pointermove', e => {
    if (!state || e.pointerId !== pid) return;
    const dx = e.clientX - px, dy = e.clientY - py;
    if (state === 'maybe') {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { state = 'x'; try { stage.setPointerCapture(pid); } catch { } stage.classList.add('dragging'); }
      else if (Math.abs(dy) > 10) { state = null; return; } else return;
    }
    drag = -dx / (R * .58);
    kick();
  });
  const release = (e) => {
    if (state === 'x') {
      const dx = e.clientX - px, fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > .45;
      let dest = Math.round(target + drag);
      if (dest === Math.round(target) && (Math.abs(dx) > 34 || fast)) dest += dx < 0 ? 1 : -1;
      dest = clamp(dest, 0, items.length - 1);
      drag = 0; noClick = Math.abs(dx) > 6;
      stage.classList.remove('dragging');
      scrollToIndex(dest);
    }
    state = null;
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  // ----------------------------------------------------------- Arranque
  build(); layout(true); swapBg(true);
  setActive(Math.round(target)); paint();

  return {
    refresh() { if (mode === 'games' && active >= 0) ui.fav.setAttribute('aria-pressed', String(isFav(items[active].key))); },
    layout: () => layout(true),
  };
}
