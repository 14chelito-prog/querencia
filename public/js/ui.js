// =====================================================================
//  QUERENCIA · Utilidades de interfaz y efectos visuales
// =====================================================================

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export const today = () => new Date().toISOString().slice(0, 10);

// ------------------------------------------------------------- Sonido (sintetizado, sin archivos)
let actx;
const tone = (freq, dur = .08, type = 'sine', vol = .05, delay = 0) => {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    const t = actx.currentTime + delay;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + .02);
  } catch { /* sin audio */ }
};
export const sfx = {
  on: localStorage.getItem('q_sound') !== '0',
  tap() { if (this.on) tone(660, .05, 'triangle', .03); },
  flip() { if (this.on) { tone(420, .07, 'triangle', .04); tone(720, .08, 'triangle', .03, .06); } },
  ok() { if (this.on) [523, 659, 784].forEach((f, i) => tone(f, .14, 'sine', .05, i * .08)); },
  bad() { if (this.on) { tone(220, .18, 'sawtooth', .03); tone(160, .22, 'sawtooth', .03, .1); } },
  win() { if (this.on) [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'triangle', .05, i * .09)); },
  tick() { if (this.on) tone(1200, .03, 'square', .02); },
  boom() { if (this.on) { tone(80, .5, 'sawtooth', .08); tone(50, .6, 'square', .05, .05); } },
};
export const vibrate = (p = 15) => { try { navigator.vibrate && navigator.vibrate(p); } catch { } };

// ------------------------------------------------------------- Toasts
export function toast(msg, icon = '✨', ms = 2600) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span style="font-size:1.3rem">${icon}</span><span>${msg}</span>`;
  box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, ms);
}

export function floatText(text, x, y) {
  const el = document.createElement('div');
  el.className = 'float-xp'; el.textContent = text;
  el.style.left = (x ?? innerWidth / 2 - 30) + 'px'; el.style.top = (y ?? innerHeight / 2) + 'px';
  document.body.appendChild(el); setTimeout(() => el.remove(), 1400);
}

// ------------------------------------------------------------- Modales
export function modal(html, { centered = false, onClose, dismiss = true } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg' + (centered ? ' mid' : '');
  bg.innerHTML = `<div class="modal${centered ? ' centered' : ''}">${centered ? '' : '<div class="grab"></div>'}${html}</div>`;
  const close = () => { if (!bg.isConnected) return; bg.style.animation = 'fade .2s reverse forwards'; setTimeout(() => bg.remove(), 180); onClose && onClose(); };
  if (dismiss) bg.addEventListener('click', e => { if (e.target === bg) close(); });
  bg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  document.body.appendChild(bg);
  return { el: bg.firstElementChild, close };
}

export function confirmBox(title, text, okLabel = 'Aceptar', cancel = 'Cancelar') {
  return new Promise(res => {
    const m = modal(`<h2>${title}</h2><p class="muted">${text}</p><div class="sp"></div>
      <div class="actions"><button class="btn btn-ghost" data-no>${cancel}</button><button class="btn btn-gold" data-yes>${okLabel}</button></div>`, { centered: true, onClose: () => res(false) });
    m.el.querySelector('[data-no]').onclick = () => { m.close(); };
    m.el.querySelector('[data-yes]').onclick = () => { res(true); m.close(); };
  });
}

// ------------------------------------------------------------- Ripple en botones
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn, .opt, .chip, .item, .keypad button');
  if (!b) return;
  sfx.tap();
  if (!b.classList.contains('btn')) return;
  const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height);
  const sp = document.createElement('span');
  sp.className = 'ripple';
  sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
  b.appendChild(sp); setTimeout(() => sp.remove(), 600);
});

// ------------------------------------------------------------- Partículas de fondo + confeti
const FX = { parts: [], burst: [] };
export function startFx() {
  const c = document.getElementById('fx'); if (!c) return;
  const ctx = c.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const resize = () => { c.width = innerWidth * dpr; c.height = innerHeight * dpr; };
  resize(); addEventListener('resize', resize);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = reduce ? 0 : Math.min(36, Math.floor(innerWidth / 18));
  for (let i = 0; i < N; i++) FX.parts.push(newPart(true));
  function newPart(init) {
    const heart = Math.random() < .25;
    return { x: Math.random() * innerWidth, y: init ? Math.random() * innerHeight : innerHeight + 20, r: heart ? 5 + Math.random() * 5 : .6 + Math.random() * 1.8,
      vy: -(.15 + Math.random() * .45), vx: (Math.random() - .5) * .2, a: .15 + Math.random() * .5, heart,
      col: heart ? (Math.random() < .5 ? '210,18,46' : '212,175,55') : (Math.random() < .5 ? '246,220,133' : '220,225,232'), ph: Math.random() * 6.28 };
  }
  const heartPath = (x, y, s) => {
    ctx.beginPath(); ctx.moveTo(x, y + s * .3);
    ctx.bezierCurveTo(x, y, x - s * .5, y, x - s * .5, y + s * .3);
    ctx.bezierCurveTo(x - s * .5, y + s * .6, x, y + s * .8, x, y + s);
    ctx.bezierCurveTo(x, y + s * .8, x + s * .5, y + s * .6, x + s * .5, y + s * .3);
    ctx.bezierCurveTo(x + s * .5, y, x, y, x, y + s * .3); ctx.fill();
  };
  (function loop(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of FX.parts) {
      p.y += p.vy; p.x += p.vx + Math.sin(t / 1400 + p.ph) * .15;
      if (p.y < -20) Object.assign(p, newPart(false));
      const tw = .6 + .4 * Math.sin(t / 600 + p.ph);
      ctx.fillStyle = `rgba(${p.col},${p.a * tw})`;
      if (p.heart) heartPath(p.x, p.y, p.r * 2); else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); }
    }
    for (let i = FX.burst.length - 1; i >= 0; i--) {
      const b = FX.burst[i];
      b.x += b.vx; b.y += b.vy; b.vy += .18; b.vx *= .99; b.rot += b.vr; b.life -= 1;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.globalAlpha = Math.max(0, b.life / 90);
      ctx.fillStyle = b.col;
      if (b.heart) heartPath(0, -b.s / 2, b.s); else ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
      ctx.restore();
      if (b.life <= 0 || b.y > innerHeight + 40) FX.burst.splice(i, 1);
    }
    requestAnimationFrame(loop);
  })(0);
}
export function confetti(x = innerWidth / 2, y = innerHeight / 2.5, n = 90) {
  const cols = ['#d4af37', '#f6dc85', '#ffffff', '#c9ced6', '#d2122e', '#ff3d55'];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 7;
    FX.burst.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4, s: 6 + Math.random() * 8, rot: Math.random() * 6, vr: (Math.random() - .5) * .3, col: pick(cols), life: 70 + Math.random() * 40, heart: Math.random() < .3 });
  }
}

// ------------------------------------------------------------- Componentes reutilizables
export const optBtn = (o, i, extra = '') => `<button class="opt ${extra}" data-i="${i}"><span class="img">${o[0]}</span><span class="lb">${esc(o[1])}</span></button>`;

export function ring(pct, size = 120, stroke = 9, id = 'g') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--accent2)"/><stop offset="1" stop-color="#f6dc85"/></linearGradient></defs>
  <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="rgba(255,255,255,.08)" stroke-width="${stroke}" fill="none"/>
  <circle class="ring-arc" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="url(#${id})" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-target="${c * (1 - pct)}" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)"/></svg>`;
}
export function animateRings(root = document) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $$('.ring-arc', root).forEach(a => a.style.strokeDashoffset = a.dataset.target);
    $$('.bar i[data-w]', root).forEach(b => b.style.width = b.dataset.w + '%');
  }));
}

export function countUp(el, to, ms = 1200) {
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

export const LOGO_SVG = `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
<defs>
 <linearGradient id="lg-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e3c05a"/><stop offset=".6" stop-color="#b8892a"/><stop offset="1" stop-color="#f6dc85"/></linearGradient>
 <linearGradient id="lg-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#9aa1aa"/><stop offset="1" stop-color="#eef0f3"/></linearGradient>
 <linearGradient id="lg-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a6e"/><stop offset="1" stop-color="#9e0b20"/></linearGradient>
</defs>
<circle cx="60" cy="60" r="55" fill="none" stroke="url(#lg-s)" stroke-width="2.5"/>
<path d="M60 96 C 18 70, 22 34, 44 32 C 53 31, 58 37, 60 42 C 62 37, 67 31, 76 32 C 98 34, 102 70, 60 96Z" fill="url(#lg-r)"/>
<path d="M60 86 C 52 76, 50 66, 56 58 C 56 64, 60 66, 61 62 C 62 55, 58 50, 62 44 C 64 52, 72 56, 71 68 C 70 78, 64 82, 60 86Z" fill="url(#lg-g)"/>
</svg>`;
