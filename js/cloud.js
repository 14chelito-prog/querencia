// =====================================================================
//  QUERENCIA · Conexión con la base de datos (Supabase)
//  Habla con las funciones de supabase/esquema.sql mediante la API REST de Supabase (sin librerías).
//  Toda la seguridad vive en la base de datos: esta página solo envía usuario, PIN y el token de sesión.
// =====================================================================
const cfg = () => ({
  url: String(window.QUERENCIA_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  key: String(window.QUERENCIA_SUPABASE_KEY || '').trim(),
});
export const enabled = () => { const { url, key } = cfg(); return /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(url) && key.length > 20; };

async function rpc(fn, args = {}, { timeout = 12000, keepalive = false } = {}) {
  const { url, key } = cfg();
  const headers = { 'Content-Type': 'application/json', apikey: key };
  // Las claves antiguas ("anon", un JWT) también van en Authorization; las nuevas (sb_publishable_...) no.
  if (!key.startsWith('sb_')) headers.Authorization = 'Bearer ' + key;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: ctl.signal, keepalive, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      console.warn('[Querencia] Supabase', fn, r.status, e.message || '');
      return { ok: false, error: 'servidor', status: r.status };
    }
    const j = await r.json();
    return j && typeof j === 'object' ? j : { ok: false, error: 'servidor' };
  } catch {
    return { ok: false, error: 'red' };
  } finally { clearTimeout(t); }
}

// Cuenta
export const login = (username, pin) => rpc('q_login', { p_username: username, p_pin: pin });
export const registerCode = (code, username, pin) => rpc('q_register_code', { p_code: code, p_username: username, p_pin: pin });
export const me = (token) => rpc('q_me', { p_token: token }, { timeout: 8000 });
export const content = (token) => rpc('q_content', { p_token: token }, { timeout: 15000 });
export const redeem = (token, code) => rpc('q_redeem', { p_token: token, p_code: code });
export const changePin = (token, oldPin, newPin) => rpc('q_change_pin', { p_token: token, p_old: oldPin, p_new: newPin });
export const logout = (token) => rpc('q_logout', { p_token: token }, { timeout: 4000 });
// Progreso
export const load = (token) => rpc('q_load', { p_token: token }, { timeout: 6000 });
export const save = (token, data, keepalive = false) => rpc('q_save', { p_token: token, p_data: data }, { keepalive });
// Tienda
export const publicInfo = () => rpc('q_public_info');
export const orderCreate = (o) => rpc('q_order_create', { p_plan_id: o.plan, p_method: o.method, p_name: o.name, p_contact: o.contact, p_reference: o.reference || '', p_receipt: o.receipt || '' }, { timeout: 30000 });
export const orderStatus = (order, key) => rpc('q_order_status', { p_order: order, p_key: key });
// Salas: dos celulares jugando el mismo test en vivo
export const roomCreate = (token, game, level, seed, opts, name, g) => rpc('q_room_create', { p_token: token, p_game: game, p_level: level, p_seed: seed, p_opts: opts, p_name: name, p_g: g });
export const roomJoin = (token, code, me, alt, key) => rpc('q_room_join', { p_token: token, p_code: code, p_name: me.name, p_g: me.g, p_key: key || '', p_alt_name: alt.name, p_alt_g: alt.g });
export const roomState = (token, code, key, version) => rpc('q_room_state', { p_token: token, p_code: code, p_key: key, p_version: version }, { timeout: 8000 });
export const roomAnswer = (token, code, key, round, q, a) => rpc('q_room_answer', { p_token: token, p_code: code, p_key: key, p_round: round, p_q: q, p_a: a });
export const roomRestart = (token, code, key, round, seed, opts) => rpc('q_room_restart', { p_token: token, p_code: code, p_key: key, p_round: round, p_seed: seed, p_opts: opts });
// Administración (la base de datos verifica el rol en cada llamada)
export const admin = (token, action, args = {}) => rpc('q_admin', { p_token: token, p_action: action, p_args: args }, { timeout: 20000 });

const MSG = {
  credenciales: 'Usuario o PIN incorrectos.',
  usuario_invalido: 'El usuario debe tener de 3 a 24 letras o números, sin espacios.',
  pin_invalido: 'El PIN debe tener de 4 a 8 números.',
  pin_actual: 'El PIN actual no es correcto.',
  pin_admin_corto: 'Las cuentas de administración necesitan un PIN de al menos 6 números.',
  usuario_existe: 'Ese usuario ya existe. Elijan otro.',
  cuenta_desactivada: 'Esta cuenta está desactivada. Escriban a quien administra la página.',
  codigo_invalido: 'Ese código no existe. Revisen que esté bien escrito.',
  codigo_usado: 'Ese código ya fue usado.',
  codigo_revocado: 'Ese código fue anulado.',
  codigo_vencido: 'Ese código ya venció.',
  registro_cerrado: 'Por ahora no se pueden crear cuentas nuevas.',
  ventas_cerradas: 'Por ahora no hay ventas. Vuelvan más tarde.',
  demasiados_intentos: 'Demasiados intentos seguidos. Esperen unos minutos e inténtenlo otra vez.',
  plan_invalido: 'Elijan un plan.',
  metodo_invalido: 'Elijan cómo van a pagar.',
  nombre_invalido: 'Escriban su nombre (de 2 a 60 letras).',
  contacto_invalido: 'Escriban un WhatsApp, teléfono o correo para avisarles.',
  referencia_invalida: 'El número de operación es demasiado largo.',
  comprobante_invalido: 'La foto del comprobante no es válida. Prueben con otra imagen.',
  falta_comprobante: 'Escriban el número de operación o suban la foto del comprobante.',
  pedido_no_encontrado: 'No encontramos ese pedido. Revisen el número y la clave.',
  sesion: 'Su sesión terminó. Inicien sesión otra vez.',
  sin_acceso: 'Su acceso terminó.',
  sin_permiso: 'No tienen permiso para esto.',
  solo_superadmin: 'Solo el superadministrador puede hacer esto.',
  no_superadmin: 'No se puede hacer eso con esta cuenta.',
  no_existe: 'No existe.',
  ya_revisado: 'Este pedido ya fue revisado.',
  rol_invalido: 'Rol no válido.',
  cantidad_invalida: 'La cantidad debe ser de 1 a 200.',
  dias_invalidos: 'Los días deben ser de 1 a 3650.',
  planes_invalidos: 'Revisen los planes: cada uno necesita nombre, precio y un identificador único.',
  imagen_invalida: 'La imagen del QR no es válida (JPG, PNG o WEBP, máximo 500 KB).',
  enlace_invalido: 'El enlace de pago debe empezar con https://',
  moneda_invalida: 'La moneda debe tener de 1 a 8 caracteres.',
  texto_invalido: 'Uno de los textos es demasiado largo (máximo 400 caracteres).',
  valor_invalido: 'Valor no válido.',
  sala_no_existe: 'No encontramos esa sala. Revisen el código (6 letras y números).',
  sala_llena: 'Esa sala ya tiene dos jugadores.',
  nivel_total: 'Esa sala es del nivel +18, que es parte del acceso total.',
  juego_invalido: 'Ese juego no se puede jugar en dos celulares.',
  ronda_vieja: 'La partida cambió. Actualizando…',
  red: 'No hay conexión. Revisen su internet e inténtenlo de nuevo.',
};
export function errorText(r) {
  if (r?.error === 'bloqueado') { const s = r.segundos || 60; return `Cuenta bloqueada por varios intentos fallidos. Esperen ${s >= 120 ? Math.ceil(s / 60) + ' minutos' : s + ' segundos'}.`; }
  return MSG[r?.error] || 'No se pudo conectar con la base de datos. Inténtenlo en un momento.';
}
