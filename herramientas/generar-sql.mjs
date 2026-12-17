// Genera supabase/instalar.sql = supabase/esquema.sql + el contenido de los juegos.
// El contenido (js/base.js y js/extra.js) NO se publica en la página (ver .vercelignore):
// solo lo entrega la base de datos a cuentas con acceso vigente.
// El nivel +18 va aparte: solo lo reciben las cuentas con plan "total".
// Uso:  node herramientas/generar-sql.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = { ...(await import(pathToFileURL(join(root, 'js/base.js')))) };
const X = { ...(await import(pathToFileURL(join(root, 'js/extra.js')))) };

// Separa lo +18: claves "x", objetos con level "x" y las citas picantes.
function split(obj) {
  const base = {}, x = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'x') { x[k] = v; continue; }
    if (k === 'DATES' && Array.isArray(v)) {
      base[k] = v.filter(d => d.cat !== 'picante');
      x[k] = v.filter(d => d.cat === 'picante');
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (v.level === 'x') { x[k] = v; continue; }
      const [b2, x2] = split(v);
      base[k] = b2;
      if (Object.keys(x2).length) x[k] = x2;
      continue;
    }
    base[k] = v;
  }
  return [base, x];
}

const [bB, xB] = split(B);
const [bX, xX] = split(X);
const base = JSON.stringify({ B: bB, X: bX });
const plus = JSON.stringify({ B: xB, X: xX });
for (const s of [base, plus]) if (s.includes('$qc$')) throw new Error('El contenido contiene el delimitador $qc$');

const sql = readFileSync(join(root, 'supabase/esquema.sql'), 'utf8') + `

-- =====================================================================
--  CONTENIDO DE LOS JUEGOS
--  Generado por herramientas/generar-sql.mjs. No editar a mano.
-- =====================================================================
insert into public.q_content(part, data, updated_at) values
  ('base', $qc$${base}$qc$::jsonb, now()),
  ('x', $qc$${plus}$qc$::jsonb, now())
on conflict (part) do update set data = excluded.data, updated_at = now();
`;
writeFileSync(join(root, 'supabase/instalar.sql'), sql);
const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(1) + ' KB';
console.log('supabase/instalar.sql generado:', kb(sql), '| contenido base', kb(base), '| +18', kb(plus));
