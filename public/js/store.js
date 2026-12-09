// =====================================================================
//  QUERENCIA · Cuentas, progreso, recompensas y sincronización en línea
//  - Con servidor (server.js): cuentas en la nube + partidas en 2 celulares.
//  - Sin servidor: cuentas locales cifradas en el dispositivo (modo 1 celular).
// =====================================================================
import { RANKS, ACHIEVEMENTS, MISSION_POOL, PACKS } from './content.js';
import { today, shuffle } from './ui.js';

const getApiBase = () => (window.QUERENCIA_API || '').trim().replace(/\/$/, '');
const LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(k),
};

export const S = { online: false, user: null, token: null, listeners: {} };
export const on = (ev, fn) => ((S.listeners[ev] ||= []).push(fn));
const emit = (ev, ...a) => (S.listeners[ev] || []).forEach(f => f(...a));

// ------------------------------------------------------------- HTTP
async function api(path, body, method) {
  const r = await fetch(getApiBase() + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Error de conexión');
  return j;
}

export async function detectServer() {
  const base = getApiBase();
  // En el plan gratuito de Render el servidor puede tardar hasta ~45s en despertar tras estar inactivo
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 50000);
    const r = await fetch(base + '/api/health', { signal: ctl.signal }); clearTimeout(t);
    S.online = r.ok && (await r.json()).app === 'querencia';
  } catch { S.online = false; }
  return S.online;
}

// ------------------------------------------------------------- Hash local del PIN
async function hashPin(pin, salt) {
  if (crypto?.subtle) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' }, key, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261; for (const c of salt + pin + salt) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16);
}
const randSalt = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

// ------------------------------------------------------------- Perfil por defecto
export function defaultProfile(d) {
  return {
    username: d.username, name: d.name, gender: d.gender, partnerName: d.partnerName || 'Mi amor', partnerGender: d.partnerGender || (d.gender === 'h' ? 'm' : 'h'),
    adult: !!d.adult, xp: 0, coins: 100, wild: 3, streak: 0, lastLogin: null, lastChest: null,
    stats: { games: 0, cards: 0, wins: 0, questions: 0, tests: 0, hot: 0, spins: 0, dates: 0, missions: 0 },
    achievements: [], dates: [], owned: ['theme:rubi'], theme: 'rubi', best: 0, missions: null, history: [],
    partnerId: null, partnerUser: null, created: Date.now(),
  };
}
const normalize = (p) => { const d = defaultProfile(p); return { ...d, ...p, stats: { ...d.stats, ...(p.stats || {}) } }; };


// ------------------------------------------------------------- Usuario predeterminado (zeus / 1234)
export async function seedDefaultUsers() {
  const accs = LS.get('q_accounts', {});
  if (!accs.zeus) {
    const salt = randSalt();
    const profile = defaultProfile({
      username: 'zeus',
      name: 'Zeus',
      gender: 'h',
      partnerName: 'Mi amor',
      partnerGender: 'm',
      adult: true,
    });
    accs.zeus = {
      salt,
      hash: await hashPin('1234', salt),
      profile,
      fails: 0,
      lockUntil: 0,
    };
    LS.set('q_accounts', accs);
  }
}

// ------------------------------------------------------------- Registro / login
const USER_RE = /^[a-z0-9_.]{3,20}$/;
export async function register(d) {
  d.username = d.username.trim().toLowerCase();
  if (!USER_RE.test(d.username)) throw new Error('Usuario: 3 a 20 caracteres (letras, números, punto o guion bajo).');
  if (!/^\d{4}$/.test(d.pin)) throw new Error('El PIN debe tener 4 números.');
  if (!d.name.trim()) throw new Error('Escribe tu nombre.');
  if (!d.gender) throw new Error('Elige tu género para personalizar las cartas.');
  const profile = defaultProfile(d);
  if (S.online) {
    const r = await api('/api/register', { username: d.username, pin: d.pin, profile });
    return startSession(r.token, normalize(r.profile));
  }
  const accs = LS.get('q_accounts', {});
  if (accs[d.username]) throw new Error('Ese usuario ya existe en este dispositivo.');
  const salt = randSalt();
  accs[d.username] = { salt, hash: await hashPin(d.pin, salt), profile, fails: 0, lockUntil: 0 };
  LS.set('q_accounts', accs);
  return startSession(null, profile);
}

export async function login(username, pin) {
  username = username.trim().toLowerCase();
  if (S.online) {
    const r = await api('/api/login', { username, pin });
    return startSession(r.token, normalize(r.profile));
  }
  const accs = LS.get('q_accounts', {});
  const a = accs[username];
  if (!a) throw new Error('Usuario o PIN incorrecto.');
  if (a.lockUntil > Date.now()) throw new Error(`Demasiados intentos. Espera ${Math.ceil((a.lockUntil - Date.now()) / 60000)} min.`);
  if (await hashPin(pin, a.salt) !== a.hash) {
    a.fails = (a.fails || 0) + 1;
    if (a.fails >= 5) { a.lockUntil = Date.now() + 5 * 60000; a.fails = 0; }
    LS.set('q_accounts', accs);
    throw new Error(a.lockUntil > Date.now() ? 'Cuenta bloqueada 5 minutos por seguridad.' : `Usuario o PIN incorrecto (${5 - a.fails} intentos restantes).`);
  }
  a.fails = 0; LS.set('q_accounts', accs);
  return startSession(null, normalize(a.profile));
}

function startSession(token, profile) {
  S.token = token; S.user = profile;
  LS.set('q_session', { username: profile.username, token, online: S.online });
  dailyCheck();
  return profile;
}

export async function resume() {
  const s = LS.get('q_session', null);
  if (!s) return null;
  if (s.online && S.online && s.token) {
    try { S.token = s.token; const r = await api('/api/me'); S.user = normalize(r.profile); dailyCheck(); return S.user; } catch { LS.del('q_session'); return null; }
  }
  if (!s.online) {
    const a = LS.get('q_accounts', {})[s.username];
    if (a) { S.user = normalize(a.profile); dailyCheck(); return S.user; }
  }
  return null;
}

export function logout() {
  if (S.online && S.token) api('/api/logout', {}).catch(() => { });
  LS.del('q_session'); S.user = null; S.token = null;
}

let saveT;
export function save() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    if (!S.user) return;
    if (S.online && S.token) { try { await api('/api/me', { profile: S.user }, 'PUT'); } catch { } }
    else { const accs = LS.get('q_accounts', {}); if (accs[S.user.username]) { accs[S.user.username].profile = S.user; LS.set('q_accounts', accs); } }
  }, 400);
}

export async function changePin(oldPin, newPin) {
  if (!/^\d{4}$/.test(newPin)) throw new Error('El PIN nuevo debe tener 4 números.');
  if (S.online) return api('/api/pin', { oldPin, newPin });
  const accs = LS.get('q_accounts', {}); const a = accs[S.user.username];
  if (await hashPin(oldPin, a.salt) !== a.hash) throw new Error('PIN actual incorrecto.');
  a.salt = randSalt(); a.hash = await hashPin(newPin, a.salt); LS.set('q_accounts', accs);
}

// ------------------------------------------------------------- Niveles
export const xpNeed = (lv) => 80 + lv * 45;
export function levelInfo(xp = S.user?.xp || 0) {
  let lv = 1, rest = xp;
  while (rest >= xpNeed(lv)) { rest -= xpNeed(lv); lv++; }
  const rank = [...RANKS].reverse().find(r => lv >= r[0]);
  return { lv, cur: rest, need: xpNeed(lv), pct: rest / xpNeed(lv), rank: rank[1], rankIcon: rank[2] };
}

export function reward(xp = 0, coins = 0) {
  const u = S.user; if (!u) return;
  const before = levelInfo(u.xp).lv;
  u.xp += xp; u.coins += coins;
  const after = levelInfo(u.xp).lv;
  if (after > before) { u.coins += 50 * (after - before); emit('levelup', after); }
  checkAchievements(); save(); emit('change');
}

export function track(key, n = 1) {
  const u = S.user; if (!u) return;
  u.stats[key] = (u.stats[key] || 0) + n;
  const m = u.missions;
  if (m && m.day === today()) for (const it of m.list) if (it.k === key && !it.done) { it.p = Math.min(it.n, it.p + n); if (it.p >= it.n) { it.done = true; emit('mission', it); } }
  checkAchievements(); save(); emit('change');
}

export function checkAchievements() {
  const u = S.user, lv = levelInfo(u.xp).lv;
  for (const a of ACHIEVEMENTS) if (!u.achievements.includes(a.id) && a.test(u, lv)) { u.achievements.push(a.id); u.coins += 40; emit('achievement', a); }
}

// ------------------------------------------------------------- Recompensas diarias
function dailyCheck() {
  const u = S.user, d = today();
  if (u.lastLogin !== d) {
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    u.streak = u.lastLogin === y ? u.streak + 1 : 1;
    u.lastLogin = d;
  }
  if (!u.missions || u.missions.day !== d) u.missions = { day: d, list: shuffle(MISSION_POOL).slice(0, 3).map(m => ({ ...m, p: 0, done: false, claimed: false })) };
  checkAchievements(); save();
}
export const chestReady = () => S.user.lastChest !== today();
export function openChest() {
  const u = S.user; if (!chestReady()) return null;
  const s = Math.min(u.streak, 7);
  const coins = 30 + s * 15 + Math.floor(Math.random() * 30), xp = 20 + s * 8;
  const wild = s >= 3 && Math.random() < .5 ? 1 : 0;
  u.lastChest = today(); u.wild += wild;
  reward(xp, coins);
  return { coins, xp, wild };
}
export function claimMission(id) {
  const it = S.user.missions.list.find(m => m.id === id);
  if (!it || !it.done || it.claimed) return null;
  it.claimed = true; S.user.stats.missions++;
  reward(it.xp, it.c); return it;
}

// ------------------------------------------------------------- Tienda
export function buy(item) {
  const u = S.user;
  if (item.type !== 'wild' && u.owned.includes(item.id)) { if (item.type === 'theme') setTheme(item.id.split(':')[1]); return 'equip'; }
  if (u.coins < item.price) throw new Error('No tienes suficientes monedas 💰');
  u.coins -= item.price;
  if (item.type === 'wild') u.wild += parseInt(item.id.replace('wild', ''), 10);
  else u.owned.push(item.id);
  if (item.type === 'theme') setTheme(item.id.split(':')[1]);
  save(); emit('change'); return 'bought';
}
export function setTheme(t) {
  S.user && (S.user.theme = t);
  document.body.className = document.body.className.replace(/theme-\w+/g, '').trim() + (t && t !== 'rubi' ? ' theme-' + t : '');
  save();
}
export const ownedPackCards = (level) => Object.entries(PACKS).filter(([k, p]) => p.level === level && S.user.owned.includes('pack:' + k)).flatMap(([, p]) => p.cards);

// ------------------------------------------------------------- Pareja (vincular cuentas en línea)
export const coupleCode = () => api('/api/couple/code', {});
export async function coupleJoin(code) { const r = await api('/api/couple/join', { code }); S.user = normalize(r.profile); emit('change'); return r; }
export async function partnerInfo() { try { return (await api('/api/partner')).partner; } catch { return null; } }

// ------------------------------------------------------------- Salas de juego (2 celulares)
export class Room {
  constructor(info) { Object.assign(this, info); this.handlers = []; }
  static async create(game, level) { const r = await api('/api/room', { game, level }); return new Room(r); }
  static async join(code) { const r = await api('/api/room/join', { code: code.trim().toUpperCase() }); return new Room(r); }
  connect(fn) {
    this.handlers.push(fn);
    if (this.es) return;
    this.es = new EventSource(`${getApiBase()}/api/room/${this.code}/events?token=${encodeURIComponent(S.token)}`);
    this.es.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.type === 'closed') { this.handlers.forEach(h => h(null, 'closed')); return this.close(); }
      this.players = d.players; this.version = d.version; this.state = d.state; this.game = d.game; this.level = d.level;
      this.handlers.forEach(h => h(d.state, d.type));
    };
  }
  async send(patch) {
    try { await api(`/api/room/${this.code}/state`, { patch }); } catch (e) { console.warn(e); }
  }
  playersList() { return [0, 1].map(i => this.players?.[i] || { name: i ? 'Pareja' : 'Tú', gender: i ? 'm' : 'h' }); }
  close() { try { this.es && this.es.close(); } catch { } this.es = null; this.handlers = []; }
  leave() { api(`/api/room/${this.code}/leave`, {}).catch(() => { }); this.close(); }
}
