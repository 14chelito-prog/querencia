// =====================================================================
//  QUERENCIA · Conexión con la base de datos (Supabase)
//  Solo se activa si js/config.js tiene QUERENCIA_SUPABASE_URL y QUERENCIA_SUPABASE_KEY.
//  Habla con las funciones de supabase/schema.sql mediante la API REST de Supabase (sin librerías).
// =====================================================================
const cfg = () => ({
  url: String(window.QUERENCIA_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  key: String(window.QUERENCIA_SUPABASE_KEY || '').trim(),
});
export const enabled = () => { const { url, key } = cfg(); return /^https?:\/\//.test(url) && key.length > 20; };

async function rpc(fn, args, { timeout = 10000, keepalive = false } = {}) {
  const { url, key } = cfg();
  const headers = { 'Content-Type': 'application/json', apikey: key };
  // Las claves antiguas ("anon", un JWT) también van en Authorization; las nuevas (sb_publishable_...) no.
  if (!key.startsWith('sb_')) headers.Authorization = 'Bearer ' + key;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: ctl.signal, keepalive });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      console.warn('[Querencia] Supabase', fn, r.status, e.message || '');
      return { ok: false, error: 'servidor', status: r.status, detail: e.message || '' };
    }
    return await r.json();
  } catch {
    return { ok: false, error: 'red' };
  } finally { clearTimeout(t); }
}

export const register = (username, password) => rpc('q_register', { p_username: username, p_password: password });
export const login = (username, password) => rpc('q_login', { p_username: username, p_password: password });
export const load = (token) => rpc('q_load', { p_token: token }, { timeout: 6000 });
export const save = (token, data, keepalive = false) => rpc('q_save', { p_token: token, p_data: data }, { keepalive });
export const logout = (token) => rpc('q_logout', { p_token: token }, { timeout: 4000 });

// Mensajes para la pantalla de inicio de sesión
export function errorText(r) {
  switch (r.error) {
    case 'usuario_invalido': return 'El usuario debe tener de 3 a 24 letras o números, sin espacios.';
    case 'pass_invalida': return 'La contraseña debe tener entre 4 y 72 caracteres.';
    case 'usuario_existe': return 'Ese usuario ya existe. Elijan otro o inicien sesión.';
    case 'credenciales': return 'Usuario o contraseña incorrectos.';
    case 'bloqueado': return `Demasiados intentos. Esperen ${r.segundos || 60} segundos.`;
    case 'red': return 'No hay conexión. Revisen su internet e inténtenlo de nuevo.';
    default: return 'No se pudo conectar con la base de datos. Inténtenlo en un momento.';
  }
}
