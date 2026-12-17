// =====================================================================
//  QUERENCIA · Efectos de presentación (solo animan: no cambian ningún juego ni su lógica)
//  02 · SPLIT TEXT · 03 · ODÓMETRO · 04 · BOTÓN MAGNÉTICO · 05 · HOVER IMAGE REVEAL · 06 · FLY TO CART
//  Todo anima solo transform y opacity (salvo el círculo del reveal, que usa clip-path como se pidió).
//  Con "reducir movimiento" activo no hay giros ni vuelos: solo cambios simples.
// =====================================================================
const MQ = matchMedia('(prefers-reduced-motion: reduce)');
export const RM = () => MQ.matches;
const FINE = matchMedia('(hover: hover) and (pointer: fine)');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const raf2 = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

// ------------------------------------------------------------- 02 · SPLIT TEXT
// Cada letra en su propio span: entra desde abajo (translateY(105%) → 0) con un retraso de índice × 22 ms.
export function splitText(el, text = el.textContent) {
  if (!el) return;
  text = String(text).trim();
  let i = 0;
  const words = text.split(/\s+/).map(w => `<span class="st-w">${[...w].map(ch => `<span class="st-l" style="--i:${i++}">${esc(ch)}</span>`).join('')}</span>`).join(' ');
  el.innerHTML = `<span class="sr">${esc(text)}</span><span class="st" aria-hidden="true">${words}</span>`;
  el.dataset.st = text;
  if (RM()) { el.classList.add('st-on'); return; }
  el.classList.remove('st-on');
  raf2(() => el.classList.add('st-on'));
}

// ------------------------------------------------------------- 03 · ODÓMETRO
// Cada dígito es una columna 0–9 que se desliza con translateY, como un cuentakilómetros.
const COL = Array.from({ length: 10 }, (_, d) => `<span>${d}</span>`).join('');
export function odo(el, value, from) {
  if (!el) return;
  const to = String(value);
  const prev = from != null ? String(from) : el.dataset.odo != null ? el.dataset.odo : to.replace(/\d/g, '0');
  el.dataset.odo = to;
  el.classList.add('odo');
  const fd = [...prev].filter(c => c >= '0' && c <= '9').reverse();
  const chars = [...to];
  let r = chars.filter(c => c >= '0' && c <= '9').length;
  const cells = chars.map((c) => {
    if (c < '0' || c > '9') return `<span class="odo-c">${c === ' ' ? '&nbsp;' : esc(c)}</span>`;
    r--;
    const f = +(fd[r] ?? 0);
    return `<span class="odo-d"><span class="odo-col" data-to="${c}" style="transform:translateY(-${f * 10}%);--k:${r}">${COL}</span></span>`;
  }).join('');
  el.innerHTML = `<span class="sr">${esc(to)}</span><span class="odo-w" aria-hidden="true">${cells}</span>`;
  const cols = el.querySelectorAll('.odo-col');
  if (RM()) { cols.forEach(c => c.style.transform = `translateY(-${c.dataset.to * 10}%)`); return; }
  raf2(() => cols.forEach(c => { c.classList.add('go'); c.style.transform = `translateY(-${c.dataset.to * 10}%)`; }));
}

// ------------------------------------------------------------- 04 · BOTÓN MAGNÉTICO
// Con mouse: el botón se pega al cursor cuando se acerca (28 % en X y 35 % en Y) y vuelve suave al soltarlo.
// En pantallas táctiles (sin hover): se hunde un poco al presionarlo y rebota al soltar.
const MAG = '.magnetic';
export function initMagnetic() {
  // Táctil: efecto de presión
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    const b = e.target.closest(MAG); if (b) { b.classList.remove('rebound'); b.classList.add('pressing'); }
  }, { passive: true });
  const up = () => document.querySelectorAll(`${MAG}.pressing`).forEach(b => {
    b.classList.remove('pressing'); if (RM()) return;
    b.classList.add('rebound'); setTimeout(() => b.classList.remove('rebound'), 460);
  });
  document.addEventListener('pointerup', up, { passive: true });
  document.addEventListener('pointercancel', up, { passive: true });

  // Mouse: atracción hacia el cursor
  let px = -1e4, py = -1e4, queued = false;
  const stuck = new Set();
  const frame = () => {
    queued = false;
    if (!FINE.matches || RM()) return;
    const near = new Set();
    document.querySelectorAll(MAG).forEach(b => {
      const r = b.getBoundingClientRect(); if (!r.width) return;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = px - cx, dy = py - cy;
      // "Cerca": dentro del botón o a menos de 36 px de su borde
      if (Math.abs(dx) < r.width / 2 + 36 && Math.abs(dy) < r.height / 2 + 36) {
        near.add(b); b.classList.add('mag-on');
        b.style.translate = `${(dx * .28).toFixed(1)}px ${(dy * .35).toFixed(1)}px`;
      }
    });
    stuck.forEach(b => { if (!near.has(b)) { b.classList.remove('mag-on'); b.style.translate = ''; } });
    stuck.clear(); near.forEach(b => stuck.add(b));
  };
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    px = e.clientX; py = e.clientY;
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { px = py = -1e4; requestAnimationFrame(frame); });
  addEventListener('scroll', () => { if (stuck.size && !queued) { queued = true; requestAnimationFrame(frame); } }, { passive: true });
}

// ------------------------------------------------------------- 05 · HOVER IMAGE REVEAL
// Al pasar el mouse por un nombre con data-reveal aparece su vista previa, que sigue al cursor y se abre con clip-path: circle().
// En el celular aparece al mantener presionado y se oculta al soltar (sin abrir el juego).
export function initReveal() {
  const box = document.createElement('div');
  box.className = 'reveal'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = '<i></i>';
  document.body.appendChild(box);
  const img = box.firstChild;
  let x = 0, y = 0, tx = 0, ty = 0, raf = 0, on = false, src = '';
  const loop = () => {
    x += (tx - x) * .2; y += (ty - y) * .2;
    box.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    raf = on || Math.abs(tx - x) + Math.abs(ty - y) > .5 ? requestAnimationFrame(loop) : 0;
  };
  const show = (el, cx, cy) => {
    const s = el.dataset.reveal; if (!s) return;
    if (s !== src) { src = s; img.style.backgroundImage = `url("${s}")`; }
    if (!on) { x = tx = cx; y = ty = cy; }
    on = true; box.classList.add('on');
    if (!raf) raf = requestAnimationFrame(loop);
  };
  const hide = () => { on = false; box.classList.remove('on'); };

  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest('[data-reveal]'); if (el) show(el, e.clientX, e.clientY);
  });
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && on) { tx = e.clientX; ty = e.clientY; } }, { passive: true });
  document.addEventListener('pointerout', e => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest('[data-reveal]');
    if (el && !el.contains(e.relatedTarget)) hide();
  });
  addEventListener('scroll', () => { if (on && FINE.matches) hide(); }, { passive: true });

  // Táctil: mantener presionado
  let timer = 0, suppress = false, sx = 0, sy = 0;
  document.addEventListener('touchstart', e => {
    const el = e.target.closest('[data-reveal]'); if (!el) return;
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => { suppress = true; show(el, sx, sy - 70); }, 380);
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (on) { tx = t.clientX; ty = t.clientY - 70; }
    else if (Math.hypot(t.clientX - sx, t.clientY - sy) > 10) clearTimeout(timer);
  }, { passive: true });
  const end = () => { clearTimeout(timer); if (on) hide(); if (suppress) setTimeout(() => { suppress = false; }, 450); };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
  // Al soltar después de mantener presionado no se abre el juego
  document.addEventListener('click', e => { if (suppress) { suppress = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest('[data-reveal]')) e.preventDefault(); });
}

// ------------------------------------------------------------- 06 · FLY TO CART (adaptado)
// Un elemento vuela en arco (curva con Math.sin) de un punto a otro con element.animate(), en unos 850 ms.
// size: 'from' (el elemento mide como el origen) o 'to' (mide como el destino y crece desde el origen).
export function fly(node, from, to, { dur = 850, arc = .32, rot = 0, rotFrom = 0, size = 'from', fade = false, z = 140 } = {}) {
  const a = from instanceof Element ? from.getBoundingClientRect() : from;
  const b = to instanceof Element ? to.getBoundingClientRect() : to;
  if (RM() || !a || !b || !node.animate) return Promise.resolve();
  const P = size === 'to' ? b : a;
  node.classList.add('flyer');
  node.style.cssText += `;position:fixed;left:${P.left}px;top:${P.top}px;width:${P.width}px;height:${P.height}px;margin:0;z-index:${z};pointer-events:none;transform-origin:50% 50%;`;
  document.body.appendChild(node);
  const pc = { x: P.left + P.width / 2, y: P.top + P.height / 2 };
  const ca = { x: a.left + a.width / 2 - pc.x, y: a.top + a.height / 2 - pc.y }, cb = { x: b.left + b.width / 2 - pc.x, y: b.top + b.height / 2 - pc.y };
  const sa = a.width / P.width, sb = b.width / P.width;
  const H = Math.max(70, Math.hypot(cb.x - ca.x, cb.y - ca.y) * arc);
  const frames = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const x = ca.x + (cb.x - ca.x) * e;
    const y = ca.y + (cb.y - ca.y) * e - Math.sin(Math.PI * e) * H;   // el arco
    const s = sa + (sb - sa) * e, r = rotFrom + (rot - rotFrom) * e;
    frames.push({ transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${s.toFixed(3)})`, opacity: fade ? 1 - Math.max(0, (t - .7) / .3) : 1 });
  }
  const an = node.animate(frames, { duration: dur, easing: 'linear', fill: 'forwards' });
  return an.finished.catch(() => { }).then(() => node.remove());
}
// Rebote corto del destino al recibir algo
export function bump(el) {
  if (!el || RM()) return;
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
}

// ------------------------------------------------------------- 06 · Cartas: del mazo al centro y de ahí al descarte
let dealt = null;            // la carta que está en la mesa: { flip, body, rect, clone, text }
let sameText = null;         // el juego volvió a pintar la misma carta (por ejemplo al marcar "sí lo hizo")
const cardText = (root) => root?.querySelector('.front .t')?.textContent ?? null;
// Reparte una carta: vuela desde el mazo, gira en el aire y se voltea (rotateY) al llegar.
export function deal(flip) {
  if (!flip) return;
  const wrap = flip.closest('.card-wrap');
  const body = flip.closest('.m-body');
  const text = cardText(flip);
  const keep = () => { if (flip.isConnected && wrap) dealt = { flip, body, rect: wrap.getBoundingClientRect(), clone: wrap.cloneNode(true), text }; };
  if (sameText !== null && text === sameText) {
    // Misma carta: se queda boca arriba, sin volar otra vez
    sameText = null; flip.classList.add('instant', 'on'); keep(); return;
  }
  sameText = null;
  const done = () => { flip.classList.add('on'); setTimeout(keep, RM() ? 0 : 720); };
  if (!wrap || RM()) return done();
  const deckEl = body && body.querySelector('.pile.deck .pile-stack');
  const b = wrap.getBoundingClientRect();
  const a = deckEl ? deckEl.getBoundingClientRect() : { left: b.left + b.width * .35, top: b.top - b.height * .35, width: b.width * .3, height: b.height * .3 };
  const ghost = document.createElement('div');
  ghost.className = 'fly-card';
  ghost.innerHTML = '<div class="face back"><span>Q</span></div>';
  wrap.classList.add('incoming');
  fly(ghost, a, b, { size: 'to', rotFrom: -18, rot: 0, arc: .45, z: 70 }).then(() => { wrap.classList.remove('incoming'); done(); });
}
// La carta anterior vuela a la pila de descarte cuando el juego pinta la siguiente.
function discardPrev(newBody) {
  const d = dealt;
  if (!d || d.flip.isConnected) return;
  if (d.body !== newBody) { dealt = null; return; }
  const nt = cardText(newBody.querySelector('.card-wrap'));
  if (nt !== null && nt === d.text) { sameText = nt; return; }
  dealt = null;
  if (RM()) return;
  const target = newBody.querySelector('.pile.discard .pile-stack');
  const node = d.clone; node.classList.add('discarding');
  const to = target ? target.getBoundingClientRect() : { left: d.rect.right + 40, top: d.rect.top + d.rect.height * .6, width: d.rect.width * .2, height: d.rect.height * .2 };
  fly(node, d.rect, to, { rot: 16, arc: .25, fade: !target, z: 72 }).then(() => target && bump(target));
}

// ------------------------------------------------------------- Decorador del modal de juegos
// Observa lo que pinta cada juego y le agrega las animaciones, sin tocar su lógica.
const ICONS = [
  '<path d="M12 20c-6-4-9-7.4-9-10.8C3 6.6 5 4.7 7.4 4.7c1.9 0 3.6 1.2 4.6 2.9 1-1.7 2.7-2.9 4.6-2.9C19 4.7 21 6.6 21 9.2 21 12.6 18 16 12 20z"/>',
  '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  '<path d="M12 21c-4 0-7-2.7-7-6.6 0-3.2 2.2-5.3 3.6-7.4.5 1.8 1.6 2.9 2.7 3.2C11 6.6 12.3 4.3 14.6 3c-.3 2.9 1 4.6 2.4 6.4C18.3 11 19 12.5 19 14.4 19 18.3 16 21 12 21z"/>',
  '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
];
const iconSVG = (i) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[i % ICONS.length]}</svg>`;
let lastBody = null, lastScore = [null, null], lastPile = { deck: null, discard: null };

export function decorate(body) {
  if (!body) return;
  if (body !== lastBody) { lastBody = body; lastScore = [null, null]; lastPile = { deck: null, discard: null }; }

  // 02 · Split text: títulos de resultado, de fin de partida y de "pasa el celular"
  body.querySelectorAll('.big-title:not([data-st])').forEach(t => splitText(t, t.textContent));

  // 03 · Odómetro: porcentaje y aciertos del resultado
  body.querySelectorAll('.gauge .v b:not([data-odo])').forEach(b => odo(b, b.textContent.trim()));
  // 03 · Odómetro: puntajes de los juegos
  body.querySelectorAll('.score .pl b:not([data-odo])').forEach((b, i) => {
    const v = b.textContent.trim(); odo(b, v, lastScore[i] ?? v.replace(/\d/g, '0')); lastScore[i] = v;
  });

  // 06 · Pilas de mazo y descarte junto a la carta, con contador de cartas (odómetro)
  const dots = body.querySelector('.dots[data-max]');
  const wrap = body.querySelector('.card-wrap:not(.has-piles)');
  if (wrap && dots && wrap.querySelector('.front')) {
    wrap.classList.add('has-piles');
    const n = +dots.dataset.n, max = +dots.dataset.max, left = Math.max(0, max - n - 1);
    const p = document.createElement('div');
    p.className = 'piles';
    p.innerHTML = `<div class="pile deck"><span class="pile-stack"><i></i><i></i><i></i></span><span><b class="pile-n"></b><small>en el mazo</small></span></div>
      <div class="pile discard"><span><b class="pile-n"></b><small>jugadas</small></span><span class="pile-stack"><i></i><i></i></span></div>`;
    wrap.before(p);
    const [dn, xn] = p.querySelectorAll('.pile-n');
    odo(dn, left, lastPile.deck ?? left + 1); odo(xn, n, lastPile.discard ?? Math.max(0, n - 1));
    lastPile = { deck: left, discard: n };
    if (!n) p.querySelector('.discard').classList.add('empty');
  }
  discardPrev(body);

  // 05 · Tests: cada opción muestra su ícono al pasar el mouse (o al presionarla)
  if (body.querySelector('.duo-q')) body.querySelectorAll('.opts .opt:not(.has-ic)').forEach((o, i) => {
    o.classList.add('has-ic'); o.insertAdjacentHTML('beforeend', `<span class="opt-ic">${iconSVG(+o.dataset.i || i)}</span>`);
  });

  // 04 · Botones principales magnéticos: Jugar, Siguiente, Reto…
  body.querySelectorAll('.acts .btn-coral, #dNext, #dGo, [data-k], [data-a="next"], #go, #rSpin, #hPlay, [data-a="spin"], [data-a="roll"]').forEach(b => b.classList.add('magnetic'));
}

// 06 · Tests: la respuesta elegida vuela a la barra de progreso
export function answerFly(opt, body) {
  if (RM() || !body.querySelector('.duo-q')) return;
  const bar = body.querySelector('.dots');
  if (!bar) return;
  const segs = bar.querySelectorAll('i');
  const n = +bar.dataset.n || 0;
  const target = segs[Math.min(n, segs.length - 1)] || bar;
  const node = opt.cloneNode(true);
  node.classList.add('fly-opt'); node.classList.remove('magnetic');
  const t = target.getBoundingClientRect();
  fly(node, opt, { left: t.left + t.width / 2 - 14, top: t.top + t.height / 2 - 10, width: 28, height: 20 }, { arc: .4, rot: -6, z: 75 }).then(() => {
    const now = (lastBody || body).querySelector('.dots');
    if (now) bump(now);
  });
}

export function watchModal(modal) {
  let queued = false;
  const run = () => { queued = false; decorate(modal.querySelector('.m-body')); };
  new MutationObserver(() => { if (!queued) { queued = true; queueMicrotask(run); } }).observe(modal, { childList: true, subtree: true });
  // Respuesta de test: se captura antes de que el juego pinte la siguiente pantalla
  modal.addEventListener('click', e => {
    const o = e.target.closest('.m-body .opts .opt');
    if (o && !o.disabled) answerFly(o, o.closest('.m-body'));
  }, true);
}
