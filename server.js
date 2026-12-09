// =====================================================================
//  QUERENCIA · Servidor (Node.js 18+, sin dependencias)
//  - Sirve la web / PWA (carpeta public/)
//  - Cuentas: usuario + PIN de 4 dígitos (scrypt + sal, bloqueo por intentos)
//  - Vincular parejas y salas de juego en tiempo real (Server-Sent Events)
//  Uso:  node server.js      (PORT=8080 por defecto)
// =====================================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data', 'db.json');
const MAX_FAILS = 5, LOCK_MS = 5 * 60 * 1000, SESSION_DAYS = 60;

// ------------------------------------------------------------- Base de datos (archivo JSON)
let db = { users: {}, sessions: {} };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { fs.mkdirSync(path.dirname(DB_FILE), { recursive: true }); }
let saveT;
const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }, 300); };

const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
if (!db.users.zeus) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.users.zeus = {
    salt,
    hash: hashPin('1234', salt),
    profile: {
      username: 'zeus', name: 'Zeus', gender: 'h', partnerName: 'Mi amor', partnerGender: 'm',
      adult: true, xp: 0, coins: 100, wild: 3, streak: 0, lastLogin: null, lastChest: null,
      stats: { games: 0, cards: 0, wins: 0, questions: 0, tests: 0, hot: 0, spins: 0, dates: 0, missions: 0 },
      achievements: [], dates: [], owned: ['theme:rubi'], theme: 'rubi', best: 0, missions: null, history: [],
      created: Date.now()
    },
    fails: 0, lockUntil: 0, partner: null, created: Date.now()
  };
  persist();
}
const safeEq = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const newToken = () => crypto.randomBytes(32).toString('hex');
const code = (n = 4) => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (const b of crypto.randomBytes(n)) s += A[b % A.length]; return s; };

// ------------------------------------------------------------- Limpieza del perfil enviado por el cliente
const PROFILE_KEYS = { username: 's', name: 's', gender: 's', partnerName: 's', partnerGender: 's', adult: 'b', xp: 'n', coins: 'n', wild: 'n', streak: 'n', lastLogin: 's', lastChest: 's', stats: 'o', achievements: 'a', dates: 'a', owned: 'a', theme: 's', best: 'n', missions: 'o', history: 'a', created: 'n' };
function cleanProfile(p, prev = {}) {
  const out = { ...prev };
  for (const [k, t] of Object.entries(PROFILE_KEYS)) {
    if (!(k in (p || {}))) continue;
    const v = p[k];
    if (t === 's' && (typeof v === 'string' || v === null)) out[k] = v === null ? null : v.slice(0, 40);
    else if (t === 'n' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(1e9, Math.floor(v)));
    else if (t === 'b') out[k] = !!v;
    else if ((t === 'a' && Array.isArray(v)) || (t === 'o' && v && typeof v === 'object' && !Array.isArray(v))) { const s = JSON.stringify(v); if (s.length < 20000) out[k] = JSON.parse(s); }
  }
  out.username = prev.username || out.username;
  return out;
}
const publicProfile = (u) => ({ ...u.profile, partnerUser: u.partner || null });

// ------------------------------------------------------------- HTTP helpers
const send = (res, code, obj, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((ok, bad) => {
  let size = 0, chunks = [];
  req.on('data', c => { size += c.length; if (size > 300000) { bad(new Error('too big')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { ok({}); } });
});
function auth(req, url) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
  const s = t && db.sessions[t];
  if (!s || s.exp < Date.now()) return null;
  const u = db.users[s.u]; return u ? { u, token: t } : null;
}

// ------------------------------------------------------------- Parches de estado (mismo formato que el cliente)
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function applyPatch(st, patch) {
  if (patch && '$' in patch) return JSON.parse(JSON.stringify(patch.$ ?? null));
  st = JSON.parse(JSON.stringify(st || {}));
  for (const [k, v] of Object.entries(patch || {})) {
    const p = k.split('.'); if (p.some(x => BAD_KEYS.has(x))) continue;
    let o = st; for (let i = 0; i < p.length - 1; i++) { if (typeof o[p[i]] !== 'object' || o[p[i]] === null) o[p[i]] = {}; o = o[p[i]]; }
    o[p[p.length - 1]] = v;
  }
  return st;
}

// ------------------------------------------------------------- Salas y códigos de pareja
const rooms = new Map();      // code -> { code, game, level, players:[], state, clients:Set, t }
const coupleCodes = new Map(); // code -> { u, exp }
const roomInfo = (r, seat) => ({ code: r.code, game: r.game, level: r.level, seat, players: r.players.map(p => ({ name: p.name, gender: p.gender })) });
function broadcast(r, type, exceptSeat) {
  const msg = `data: ${JSON.stringify({ type, state: r.state, players: r.players.map(p => ({ name: p.name, gender: p.gender })), game: r.game, level: r.level })}\n\n`;
  for (const c of r.clients) if (c.seat !== exceptSeat) c.res.write(msg);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, r] of rooms) { if (now - r.t > 6 * 3600e3) { broadcast(r, 'closed'); rooms.delete(k); } else for (const c of r.clients) c.res.write(': ping\n\n'); }
  for (const [k, c] of coupleCodes) if (c.exp < now) coupleCodes.delete(k);
  for (const [t, s] of Object.entries(db.sessions)) if (s.exp < now) delete db.sessions[t];
}, 25000).unref();

// ------------------------------------------------------------- API
const USER_RE = /^[a-z0-9_.]{3,20}$/;
async function handleApi(req, res, url) {
  const p = url.pathname, m = req.method;
  if (p === '/api/health') return send(res, 200, { app: 'querencia', ok: true });

  if (p === '/api/register' && m === 'POST') {
    const b = await readBody(req);
    const username = String(b.username || '').trim().toLowerCase();
    if (!USER_RE.test(username)) return send(res, 400, { error: 'Usuario: 3 a 20 caracteres (letras, números, punto o guion bajo).' });
    if (!/^\d{4}$/.test(String(b.pin))) return send(res, 400, { error: 'El PIN debe tener 4 números.' });
    if (db.users[username]) return send(res, 409, { error: 'Ese usuario ya existe. Prueba otro.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const profile = cleanProfile(b.profile || {}, { username });
    db.users[username] = { salt, hash: hashPin(b.pin, salt), profile, fails: 0, lockUntil: 0, partner: null, created: Date.now() };
    const token = newToken(); db.sessions[token] = { u: username, exp: Date.now() + SESSION_DAYS * 864e5 }; persist();
    return send(res, 201, { token, profile: publicProfile(db.users[username]) });
  }

  if (p === '/api/login' && m === 'POST') {
    const b = await readBody(req);
    const username = String(b.username || '').trim().toLowerCase(), u = db.users[username];
    if (!u) { hashPin('0000', 'x'); return send(res, 401, { error: 'Usuario o PIN incorrecto.' }); }
    if (u.lockUntil > Date.now()) return send(res, 429, { error: `Cuenta bloqueada por seguridad. Espera ${Math.ceil((u.lockUntil - Date.now()) / 60000)} min.` });
    if (!safeEq(hashPin(String(b.pin || ''), u.salt), u.hash)) {
      u.fails = (u.fails || 0) + 1;
      if (u.fails >= MAX_FAILS) { u.lockUntil = Date.now() + LOCK_MS; u.fails = 0; persist(); return send(res, 429, { error: 'Demasiados intentos: cuenta bloqueada 5 minutos.' }); }
      persist(); return send(res, 401, { error: `Usuario o PIN incorrecto (${MAX_FAILS - u.fails} intentos restantes).` });
    }
    u.fails = 0; const token = newToken(); db.sessions[token] = { u: username, exp: Date.now() + SESSION_DAYS * 864e5 }; persist();
    return send(res, 200, { token, profile: publicProfile(u) });
  }

  const a = auth(req, url);
  if (!a) return send(res, 401, { error: 'Sesión expirada. Vuelve a entrar.' });
  const me = a.u, myName = me.profile.username;

  if (p === '/api/logout' && m === 'POST') { delete db.sessions[a.token]; persist(); return send(res, 200, { ok: true }); }
  if (p === '/api/me' && m === 'GET') return send(res, 200, { profile: publicProfile(me) });
  if (p === '/api/me' && m === 'PUT') { const b = await readBody(req); me.profile = cleanProfile(b.profile || {}, me.profile); persist(); return send(res, 200, { ok: true }); }
  if (p === '/api/pin' && m === 'POST') {
    const b = await readBody(req);
    if (!safeEq(hashPin(String(b.oldPin || ''), me.salt), me.hash)) return send(res, 401, { error: 'PIN actual incorrecto.' });
    if (!/^\d{4}$/.test(String(b.newPin))) return send(res, 400, { error: 'El PIN nuevo debe tener 4 números.' });
    me.salt = crypto.randomBytes(16).toString('hex'); me.hash = hashPin(b.newPin, me.salt);
    for (const [t, s] of Object.entries(db.sessions)) if (s.u === myName && t !== a.token) delete db.sessions[t];
    persist(); return send(res, 200, { ok: true });
  }

  // Vincular pareja
  if (p === '/api/couple/code' && m === 'POST') { const c = code(6); coupleCodes.set(c, { u: myName, exp: Date.now() + 10 * 60e3 }); return send(res, 200, { code: c }); }
  if (p === '/api/couple/join' && m === 'POST') {
    const b = await readBody(req), c = coupleCodes.get(String(b.code || '').toUpperCase());
    if (!c || c.exp < Date.now()) return send(res, 404, { error: 'Código inválido o vencido.' });
    if (c.u === myName) return send(res, 400, { error: 'Ese es tu propio código 😉' });
    const other = db.users[c.u]; me.partner = c.u; other.partner = myName; coupleCodes.delete(String(b.code).toUpperCase());
    me.profile.partnerName = other.profile.name; me.profile.partnerGender = other.profile.gender;
    other.profile.partnerName = me.profile.name; other.profile.partnerGender = me.profile.gender;
    persist(); return send(res, 200, { profile: publicProfile(me) });
  }
  if (p === '/api/partner' && m === 'GET') {
    const o = me.partner && db.users[me.partner];
    return send(res, 200, { partner: o ? { username: o.profile.username, name: o.profile.name, xp: o.profile.xp, dates: o.profile.dates, best: o.profile.best } : null });
  }

  // Salas de juego
  if (p === '/api/room' && m === 'POST') {
    const b = await readBody(req); let c; do c = code(4); while (rooms.has(c));
    const r = { code: c, game: String(b.game || '').slice(0, 20), level: ['s', 'm', 'x'].includes(b.level) ? b.level : 's', players: [{ u: myName, name: me.profile.name, gender: me.profile.gender }], state: null, clients: new Set(), t: Date.now() };
    rooms.set(c, r); return send(res, 201, roomInfo(r, 0));
  }
  if (p === '/api/room/join' && m === 'POST') {
    const b = await readBody(req), r = rooms.get(String(b.code || '').toUpperCase());
    if (!r) return send(res, 404, { error: 'No existe una sala con ese código.' });
    let seat = r.players.findIndex(x => x.u === myName);
    if (seat < 0) { if (r.players.length >= 2) return send(res, 409, { error: 'La sala ya está llena.' }); r.players.push({ u: myName, name: me.profile.name, gender: me.profile.gender }); seat = 1; }
    r.t = Date.now(); broadcast(r, 'join'); return send(res, 200, roomInfo(r, seat));
  }
  const rm = p.match(/^\/api\/room\/([A-Z0-9]{4})\/(events|state|leave)$/);
  if (rm) {
    const r = rooms.get(rm[1]); if (!r) return send(res, 404, { error: 'La sala ya no existe.' });
    const seat = r.players.findIndex(x => x.u === myName); if (seat < 0) return send(res, 403, { error: 'No estás en esta sala.' });
    if (rm[2] === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const c = { res, seat }; r.clients.add(c);
      res.write(`retry: 2000\ndata: ${JSON.stringify({ type: 'state', state: r.state, players: r.players.map(x => ({ name: x.name, gender: x.gender })), game: r.game, level: r.level })}\n\n`);
      req.on('close', () => r.clients.delete(c));
      return;
    }
    if (rm[2] === 'state' && m === 'POST') { const b = await readBody(req); r.state = applyPatch(r.state, b.patch); r.t = Date.now(); broadcast(r, 'state'); return send(res, 200, { ok: true }); }
    if (rm[2] === 'leave' && m === 'POST') { broadcast(r, 'closed', seat); for (const c of r.clients) c.res.end(); rooms.delete(r.code); return send(res, 200, { ok: true }); }
  }
  return send(res, 404, { error: 'No encontrado' });
}

// ------------------------------------------------------------- Archivos estáticos
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.apk': 'application/vnd.android.package-archive', '.txt': 'text/plain' };
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel === '/app') rel = '/app.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('No encontrado'); }
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=3600' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // CORS para la app nativa (Capacitor) que se conecta desde otro origen
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    serveStatic(req, res, url);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Error del servidor' }); }
});
server.listen(PORT, '0.0.0.0', () => console.log(`💞 Querencia lista en http://0.0.0.0:${PORT}`));
