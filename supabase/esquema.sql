-- =====================================================================
--  QUERENCIA · Base de datos (Supabase / PostgreSQL)
--  Cuentas con usuario y PIN, códigos de acceso, compras, panel de administración
--  y contenido protegido (solo lo reciben cuentas con acceso vigente).
--
--  NO pegues este archivo: pega supabase/instalar.sql (incluye este esquema + el contenido).
--  Se puede ejecutar varias veces: no borra cuentas, códigos ni pedidos.
--
--  Seguridad:
--   · PIN guardado con bcrypt. Tokens de sesión guardados como hash SHA-256.
--   · Las tablas no se pueden leer con la clave pública (RLS activado y sin permisos).
--     Todo pasa por funciones que verifican la sesión, el rol y el acceso.
--   · Bloqueo progresivo por cuenta (1 min, 5 min, 15 min, 1 h, 6 h) y límites por IP.
--   · Sesiones de administrador de 12 horas; de usuario, 30 días.
--   · Registro de actividad (ingresos, canjes, acciones de administración).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Borra las funciones de versiones anteriores (se crean de nuevo abajo; los datos no se tocan).
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'q\_%' loop
    execute format('drop function if exists %s cascade', f);
  end loop;
end $$;

-- ------------------------------------------------------------- Tablas
create table if not exists public.q_users (
  username    text primary key check (username ~ '^[a-z0-9._-]{3,24}$'),
  pass_hash   text not null,
  fails       int  not null default 0,
  lock_until  timestamptz,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
alter table public.q_users add column if not exists role         text not null default 'user';
alter table public.q_users add column if not exists plan         text;
alter table public.q_users add column if not exists access_until timestamptz;
alter table public.q_users add column if not exists active       boolean not null default true;
alter table public.q_users add column if not exists last_login   timestamptz;
alter table public.q_users add column if not exists default_pin  boolean not null default false;
alter table public.q_users add column if not exists note         text;
do $$ begin
  alter table public.q_users add constraint q_users_role_chk check (role in ('superadmin', 'admin', 'user'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.q_users add constraint q_users_plan_chk check (plan is null or plan in ('basico', 'total'));
exception when duplicate_object then null; end $$;

create table if not exists public.q_sessions (
  token_hash  text primary key,
  username    text not null references public.q_users(username) on delete cascade on update cascade,
  expires_at  timestamptz not null default now() + interval '30 days'
);
alter table public.q_sessions add column if not exists created_at timestamptz not null default now();
alter table public.q_sessions add column if not exists ip text;
create index if not exists q_sessions_username on public.q_sessions(username);

create table if not exists public.q_codes (
  code        text primary key,
  plan        text not null check (plan in ('basico', 'total')),
  days        int check (days is null or days between 1 and 3650),
  max_uses    int not null default 1 check (max_uses between 1 and 1000),
  uses        int not null default 0,
  expires_at  timestamptz,
  revoked     boolean not null default false,
  note        text,
  order_id    bigint,
  created_by  text,
  created_at  timestamptz not null default now()
);
create table if not exists public.q_redemptions (
  id          bigserial primary key,
  code        text not null references public.q_codes(code) on delete cascade,
  username    text not null,
  at          timestamptz not null default now()
);

create table if not exists public.q_orders (
  id          bigserial primary key,
  public_id   text unique not null,
  key_hash    text not null,
  plan_id     text not null,
  plan_name   text not null,
  plan        text not null,
  days        int,
  amount      numeric(12, 2) not null,
  currency    text not null,
  method      text not null check (method in ('qr', 'tarjeta')),
  buyer_name  text not null,
  contact     text not null,
  reference   text,
  receipt     text,
  status      text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'rechazado')),
  code        text,
  admin_note  text,
  reviewed_by text,
  reviewed_at timestamptz,
  ip          text,
  created_at  timestamptz not null default now()
);
create index if not exists q_orders_status on public.q_orders(status, created_at desc);

create table if not exists public.q_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.q_audit (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor       text,
  action      text not null,
  detail      jsonb,
  ip          text
);
create index if not exists q_audit_at on public.q_audit(at desc);

create table if not exists public.q_rate (
  k            text primary key,
  window_start timestamptz not null,
  n            int not null
);

create table if not exists public.q_content (
  part        text primary key check (part in ('base', 'x')),
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['q_users','q_sessions','q_codes','q_redemptions','q_orders','q_settings','q_audit','q_rate','q_content'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on all sequences in schema public from anon, authenticated;

-- ------------------------------------------------------------- Ajustes iniciales (no se sobrescriben al volver a ejecutar)
insert into public.q_settings(key, value) values
  ('plans', '[
     {"id":"mes","name":"1 mes","price":25,"plan":"total","days":30,"desc":"Todos los juegos, incluido el nivel +18."},
     {"id":"anio","name":"1 año","price":150,"plan":"total","days":365,"desc":"Un año completo de juegos y citas."},
     {"id":"siempre","name":"Para siempre","price":300,"plan":"total","days":null,"desc":"Pago único, acceso de por vida."}
   ]'::jsonb),
  ('currency', '"Bs"'::jsonb),
  ('qr_image', '""'::jsonb),
  ('qr_text', '"Escanea el QR desde la app de tu banco, paga el monto exacto y escribe abajo el número de la transacción."'::jsonb),
  ('card_link', '""'::jsonb),
  ('card_text', '"Paga con tu tarjeta habilitada para compras por internet y escribe abajo el número de la transacción."'::jsonb),
  ('whatsapp', '""'::jsonb),
  ('announcement', '""'::jsonb),
  ('registration_open', 'true'::jsonb),
  ('sales_open', 'true'::jsonb)
on conflict (key) do nothing;

-- ------------------------------------------------------------- Funciones internas (no accesibles desde la web)
create or replace function public.q_ip()
returns text language sql stable set search_path = '' as $$
  select left(coalesce(
    nullif(btrim(coalesce(current_setting('request.headers', true), '{}')::json->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(current_setting('request.headers', true), '{}')::json->>'x-forwarded-for', ',', 1)), ''),
    'sin-ip'), 64);
$$;

create or replace function public.q_log(p_actor text, p_action text, p_detail jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.q_audit(actor, action, detail, ip) values (p_actor, p_action, p_detail, public.q_ip());
$$;

-- true = permitido. Cuenta intentos por clave en una ventana de tiempo.
create or replace function public.q_rate_ok(p_key text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  insert into public.q_rate as r (k, window_start, n) values (p_key, now(), 1)
  on conflict (k) do update set
    n = case when r.window_start < now() - p_window then 1 else r.n + 1 end,
    window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning n into v;
  if random() < 0.01 then delete from public.q_rate where window_start < now() - interval '1 day'; end if;
  return v <= p_max;
end $$;

create or replace function public.q_setting(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select value from public.q_settings where key = p_key;
$$;

create or replace function public.q_new_session(p_user text)
returns text language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex'); r text;
begin
  select role into r from public.q_users where username = p_user;
  delete from public.q_sessions where username = p_user and expires_at < now();
  -- Máximo 10 sesiones abiertas por cuenta: se cierran las más antiguas.
  delete from public.q_sessions where token_hash in (
    select token_hash from public.q_sessions where username = p_user order by created_at desc offset 9);
  insert into public.q_sessions(token_hash, username, expires_at, ip)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), p_user,
          now() + case when r in ('admin', 'superadmin') then interval '12 hours' else interval '30 days' end, public.q_ip());
  return t;
end $$;

create or replace function public.q_user_from_token(p_token text)
returns text language sql stable security definer set search_path = '' as $$
  select s.username from public.q_sessions s join public.q_users u on u.username = s.username
  where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.expires_at > now() and u.active;
$$;

create or replace function public.q_has_access(p_user text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.q_users where username = p_user and active and
    (role in ('admin', 'superadmin') or (plan is not null and (access_until is null or access_until > now()))));
$$;

-- Devuelve el usuario si el token es de un administrador (o superadministrador si p_super).
create or replace function public.q_admin_from_token(p_token text, p_super boolean default false)
returns text language sql stable security definer set search_path = '' as $$
  select u.username from public.q_users u where u.username = public.q_user_from_token(p_token)
  and (u.role = 'superadmin' or (not p_super and u.role = 'admin'));
$$;

create or replace function public.q_me_json(p_user text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', u.username, 'role', u.role,
    'plan', case when u.role in ('admin', 'superadmin') then 'total' else u.plan end,
    'access_until', case when u.role in ('admin', 'superadmin') then null else u.access_until end,
    'has_access', public.q_has_access(u.username), 'default_pin', u.default_pin,
    'announcement', public.q_setting('announcement'))
  from public.q_users u where u.username = p_user;
$$;

-- Genera un código del tipo QRN-7KX2-M9PD-4HTW (sin letras que se confunden: I, L, O, 0, 1).
create or replace function public.q_gen_code()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; s text; i int; v int;
begin
  loop
    s := ''; b := extensions.gen_random_bytes(32); i := 0;
    while length(s) < 12 and i < 32 loop
      v := get_byte(b, i); i := i + 1;
      if v < 248 then s := s || substr(a, (v % 31) + 1, 1); end if;
    end loop;
    if length(s) = 12 then
      s := 'QRN-' || substr(s, 1, 4) || '-' || substr(s, 5, 4) || '-' || substr(s, 9, 4);
      exit when not exists(select 1 from public.q_codes where code = s);
    end if;
  end loop;
  return s;
end $$;

create or replace function public.q_norm_code(p_code text)
returns text language sql immutable set search_path = '' as $$
  select case when length(c) = 15 and left(c, 3) = 'QRN' then 'QRN-' || substr(c, 4, 4) || '-' || substr(c, 8, 4) || '-' || substr(c, 12, 4)
              when length(c) = 12 then 'QRN-' || substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4)
              else c end
  from (select regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g') as c) t;
$$;

-- Aplica un código a una cuenta: extiende el acceso y sube de plan si corresponde.
create or replace function public.q_apply_code(p_user text, c public.q_codes)
returns void language plpgsql security definer set search_path = '' as $$
declare u public.q_users%rowtype; base timestamptz;
begin
  select * into u from public.q_users where username = p_user for update;
  base := greatest(coalesce(u.access_until, now()), now());
  update public.q_users set
    plan = case when u.plan = 'total' or c.plan = 'total' then 'total' else 'basico' end,
    access_until = case
      when c.days is null then null
      when u.plan is not null and u.access_until is null then null
      else base + make_interval(days => c.days) end
  where username = p_user;
  update public.q_codes set uses = uses + 1 where code = c.code;
  insert into public.q_redemptions(code, username) values (c.code, p_user);
end $$;

-- Busca un código válido para canjear (o explica por qué no lo es).
create or replace function public.q_check_code(p_code text, out c public.q_codes, out err text)
language plpgsql security definer set search_path = '' as $$
begin
  select * into c from public.q_codes where code = public.q_norm_code(p_code) for update;
  if not found then err := 'codigo_invalido';
  elsif c.revoked then err := 'codigo_revocado';
  elsif c.uses >= c.max_uses then err := 'codigo_usado';
  elsif c.expires_at is not null and c.expires_at < now() then err := 'codigo_vencido';
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['q_ip()','q_log(text,text,jsonb)','q_rate_ok(text,int,interval)','q_setting(text)','q_new_session(text)',
    'q_user_from_token(text)','q_has_access(text)','q_admin_from_token(text,boolean)','q_me_json(text)','q_gen_code()','q_norm_code(text)',
    'q_apply_code(text,public.q_codes)','q_check_code(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- =====================================================================
--  FUNCIONES PÚBLICAS (las usa la página)
-- =====================================================================

-- ------------------------------------------------------------- Iniciar sesión (usuario + PIN)
create or replace function public.q_login(p_username text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_username, ''))); r public.q_users%rowtype; lvl int; mins int;
begin
  if not public.q_rate_ok('login:' || public.q_ip(), 20, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;
  select * into r from public.q_users where username = u for update;
  if not found then
    perform extensions.crypt(coalesce(p_pin, ''), '$2a$10$abcdefghijklmnopqrstuv');  -- mismo tiempo de respuesta
    return jsonb_build_object('ok', false, 'error', 'credenciales');
  end if;
  if r.lock_until is not null and r.lock_until > now() then
    return jsonb_build_object('ok', false, 'error', 'bloqueado', 'segundos', ceil(extract(epoch from r.lock_until - now())));
  end if;
  if r.pass_hash <> extensions.crypt(coalesce(p_pin, ''), r.pass_hash) then
    lvl := (r.fails + 1) / 5;
    if (r.fails + 1) % 5 = 0 then
      mins := case lvl when 1 then 1 when 2 then 5 when 3 then 15 when 4 then 60 else 360 end;
      update public.q_users set fails = r.fails + 1, lock_until = now() + make_interval(mins => mins) where username = u;
      perform public.q_log(u, 'cuenta_bloqueada', jsonb_build_object('minutos', mins, 'fallos', r.fails + 1));
      return jsonb_build_object('ok', false, 'error', 'bloqueado', 'segundos', mins * 60);
    end if;
    update public.q_users set fails = r.fails + 1 where username = u;
    return jsonb_build_object('ok', false, 'error', 'credenciales');
  end if;
  if not r.active then return jsonb_build_object('ok', false, 'error', 'cuenta_desactivada'); end if;
  update public.q_users set fails = 0, lock_until = null, last_login = now() where username = u;
  perform public.q_log(u, 'ingreso', null);
  return jsonb_build_object('ok', true, 'token', public.q_new_session(u), 'me', public.q_me_json(u));
end $$;

-- ------------------------------------------------------------- Crear cuenta con un código
create or replace function public.q_register_code(p_code text, p_username text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_username, ''))); ck record;
begin
  if not public.q_rate_ok('registro:' || public.q_ip(), 10, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;
  if coalesce(public.q_setting('registration_open'), 'true'::jsonb) = 'false'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'registro_cerrado');
  end if;
  if u !~ '^[a-z0-9._-]{3,24}$' then return jsonb_build_object('ok', false, 'error', 'usuario_invalido'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok', false, 'error', 'pin_invalido'); end if;
  select * into ck from public.q_check_code(p_code);
  if ck.err is not null then
    perform public.q_log(u, 'canje_fallido', jsonb_build_object('error', ck.err));
    return jsonb_build_object('ok', false, 'error', ck.err);
  end if;
  begin
    insert into public.q_users(username, pass_hash, role) values (u, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), 'user');
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'usuario_existe');
  end;
  perform public.q_apply_code(u, ck.c);
  update public.q_users set last_login = now() where username = u;
  perform public.q_log(u, 'registro', jsonb_build_object('codigo', (ck.c).code));
  return jsonb_build_object('ok', true, 'token', public.q_new_session(u), 'me', public.q_me_json(u));
end $$;

-- ------------------------------------------------------------- Mi cuenta
create or replace function public.q_me(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token);
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'me', public.q_me_json(u));
end $$;

-- Canjear un código con una cuenta que ya existe (renovar o subir de plan)
create or replace function public.q_redeem(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token); ck record;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not public.q_rate_ok('canje:' || public.q_ip(), 10, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;
  select * into ck from public.q_check_code(p_code);
  if ck.err is not null then
    perform public.q_log(u, 'canje_fallido', jsonb_build_object('error', ck.err));
    return jsonb_build_object('ok', false, 'error', ck.err);
  end if;
  perform public.q_apply_code(u, ck.c);
  perform public.q_log(u, 'canje', jsonb_build_object('codigo', (ck.c).code));
  return jsonb_build_object('ok', true, 'me', public.q_me_json(u));
end $$;

create or replace function public.q_change_pin(p_token text, p_old text, p_new text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token); r public.q_users%rowtype;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not public.q_rate_ok('pin:' || u, 10, interval '10 minutes') then return jsonb_build_object('ok', false, 'error', 'demasiados_intentos'); end if;
  select * into r from public.q_users where username = u;
  if r.pass_hash <> extensions.crypt(coalesce(p_old, ''), r.pass_hash) then return jsonb_build_object('ok', false, 'error', 'pin_actual'); end if;
  if coalesce(p_new, '') !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok', false, 'error', 'pin_invalido'); end if;
  if r.role in ('admin', 'superadmin') and length(p_new) < 6 then return jsonb_build_object('ok', false, 'error', 'pin_admin_corto'); end if;
  update public.q_users set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), default_pin = false where username = u;
  -- Cierra las demás sesiones abiertas de la cuenta
  delete from public.q_sessions where username = u and token_hash <> encode(extensions.digest(p_token, 'sha256'), 'hex');
  perform public.q_log(u, 'cambio_pin', null);
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------- Contenido protegido
create or replace function public.q_content(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token); m jsonb;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  m := public.q_me_json(u);
  if not (m->>'has_access')::boolean then return jsonb_build_object('ok', false, 'error', 'sin_acceso', 'me', m); end if;
  return jsonb_build_object('ok', true, 'me', m,
    'base', (select data from public.q_content where part = 'base'),
    'x', case when m->>'plan' = 'total' then (select data from public.q_content where part = 'x') end);
end $$;

-- ------------------------------------------------------------- Progreso
create or replace function public.q_load(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token); r public.q_users%rowtype;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into r from public.q_users where username = u;
  return jsonb_build_object('ok', true, 'username', u, 'data', r.data, 'updated_at', r.updated_at);
end $$;

create or replace function public.q_save(p_token text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := public.q_user_from_token(p_token); t timestamptz;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'datos_invalidos');
  end if;
  update public.q_users set data = p_data, updated_at = now() where username = u returning updated_at into t;
  return jsonb_build_object('ok', true, 'updated_at', t);
end $$;

create or replace function public.q_logout(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from public.q_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------- Tienda (sin iniciar sesión)
create or replace function public.q_public_info()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true,
    'plans', public.q_setting('plans'), 'currency', public.q_setting('currency'),
    'qr_image', public.q_setting('qr_image'), 'qr_text', public.q_setting('qr_text'),
    'card_link', public.q_setting('card_link'), 'card_text', public.q_setting('card_text'),
    'whatsapp', public.q_setting('whatsapp'), 'registration_open', public.q_setting('registration_open'),
    'sales_open', public.q_setting('sales_open'));
$$;

create or replace function public.q_order_create(p_plan_id text, p_method text, p_name text, p_contact text, p_reference text, p_receipt text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p jsonb; k text := encode(extensions.gen_random_bytes(12), 'hex'); pid text;
begin
  if coalesce(public.q_setting('sales_open'), 'true'::jsonb) = 'false'::jsonb then return jsonb_build_object('ok', false, 'error', 'ventas_cerradas'); end if;
  if not public.q_rate_ok('pedido:' || public.q_ip(), 5, interval '1 hour') then return jsonb_build_object('ok', false, 'error', 'demasiados_intentos'); end if;
  select e.value into p from jsonb_array_elements(coalesce(public.q_setting('plans'), '[]'::jsonb)) as e where e.value->>'id' = p_plan_id;
  if p is null then return jsonb_build_object('ok', false, 'error', 'plan_invalido'); end if;
  if p_method not in ('qr', 'tarjeta') then return jsonb_build_object('ok', false, 'error', 'metodo_invalido'); end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 60 then return jsonb_build_object('ok', false, 'error', 'nombre_invalido'); end if;
  if length(btrim(coalesce(p_contact, ''))) not between 5 and 60 then return jsonb_build_object('ok', false, 'error', 'contacto_invalido'); end if;
  if length(coalesce(p_reference, '')) > 80 then return jsonb_build_object('ok', false, 'error', 'referencia_invalida'); end if;
  if coalesce(p_receipt, '') <> '' and (length(p_receipt) > 700000 or p_receipt !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$') then
    return jsonb_build_object('ok', false, 'error', 'comprobante_invalido');
  end if;
  if btrim(coalesce(p_reference, '')) = '' and coalesce(p_receipt, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'falta_comprobante');
  end if;
  pid := upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
  insert into public.q_orders(public_id, key_hash, plan_id, plan_name, plan, days, amount, currency, method, buyer_name, contact, reference, receipt, ip)
  values (pid, encode(extensions.digest(k, 'sha256'), 'hex'), p->>'id', p->>'name', coalesce(p->>'plan', 'total'),
          nullif(p->>'days', '')::int, coalesce((p->>'price')::numeric, 0), coalesce(public.q_setting('currency')#>>'{}', ''),
          p_method, btrim(p_name), btrim(p_contact), nullif(btrim(coalesce(p_reference, '')), ''), nullif(p_receipt, ''), public.q_ip());
  perform public.q_log(null, 'pedido_nuevo', jsonb_build_object('pedido', pid, 'plan', p->>'name', 'metodo', p_method));
  return jsonb_build_object('ok', true, 'order', pid, 'key', k);
end $$;

create or replace function public.q_order_status(p_order text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.q_orders%rowtype;
begin
  if not public.q_rate_ok('seguimiento:' || public.q_ip(), 30, interval '10 minutes') then return jsonb_build_object('ok', false, 'error', 'demasiados_intentos'); end if;
  select * into o from public.q_orders where public_id = upper(btrim(coalesce(p_order, '')))
    and key_hash = encode(extensions.digest(lower(btrim(coalesce(p_key, ''))), 'sha256'), 'hex');
  if not found then return jsonb_build_object('ok', false, 'error', 'pedido_no_encontrado'); end if;
  return jsonb_build_object('ok', true, 'order', o.public_id, 'status', o.status, 'plan_name', o.plan_name, 'amount', o.amount,
    'currency', o.currency, 'created_at', o.created_at, 'note', o.admin_note, 'code', case when o.status = 'aprobado' then o.code end);
end $$;

-- =====================================================================
--  ADMINISTRACIÓN: una sola función con acciones. Verifica rol en cada llamada.
-- =====================================================================
create or replace function public.q_admin(p_token text, p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a text := public.q_admin_from_token(p_token, false);
  is_super boolean := public.q_admin_from_token(p_token, true) is not null;
  x jsonb := coalesce(p_args, '{}'::jsonb);
  t public.q_users%rowtype; o public.q_orders%rowtype;
  n int; i int; c text; codes text[] := '{}'; res jsonb; target text; d int; pl text;
begin
  if a is null then return jsonb_build_object('ok', false, 'error', 'sin_permiso'); end if;
  target := lower(btrim(coalesce(x->>'username', '')));

  case p_action
  -- ---------- Resumen
  when 'resumen' then
    return jsonb_build_object('ok', true,
      'usuarios', (select count(*) from public.q_users),
      'con_acceso', (select count(*) from public.q_users where public.q_has_access(username)),
      'nuevos_7d', (select count(*) from public.q_users where created_at > now() - interval '7 days'),
      'codigos_libres', (select count(*) from public.q_codes where not revoked and uses < max_uses and (expires_at is null or expires_at > now())),
      'pedidos_pendientes', (select count(*) from public.q_orders where status = 'pendiente'),
      'ventas_mes', (select coalesce(sum(amount), 0) from public.q_orders where status = 'aprobado' and reviewed_at > date_trunc('month', now())),
      'ventas_total', (select coalesce(sum(amount), 0) from public.q_orders where status = 'aprobado'),
      'moneda', public.q_setting('currency'),
      'yo', jsonb_build_object('username', a, 'superadmin', is_super, 'default_pin', (select default_pin from public.q_users where username = a)));

  -- ---------- Usuarios
  when 'usuarios' then
    return jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'username', username, 'role', role, 'plan', plan, 'access_until', access_until, 'active', active,
      'has_access', public.q_has_access(username), 'last_login', last_login, 'created_at', created_at,
      'locked', lock_until is not null and lock_until > now(), 'note', note) order by created_at desc)
      from public.q_users where x->>'q' is null or username ilike '%' || (x->>'q') || '%'), '[]'::jsonb));

  when 'usuario_crear' then
    if target !~ '^[a-z0-9._-]{3,24}$' then return jsonb_build_object('ok', false, 'error', 'usuario_invalido'); end if;
    if coalesce(x->>'pin', '') !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok', false, 'error', 'pin_invalido'); end if;
    if coalesce(x->>'role', 'user') <> 'user' and not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    if coalesce(x->>'role', 'user') not in ('user', 'admin') then return jsonb_build_object('ok', false, 'error', 'rol_invalido'); end if;
    pl := nullif(x->>'plan', ''); d := nullif(x->>'days', '')::int;
    if pl is not null and pl not in ('basico', 'total') then return jsonb_build_object('ok', false, 'error', 'plan_invalido'); end if;
    begin
      insert into public.q_users(username, pass_hash, role, plan, access_until, note)
      values (target, extensions.crypt(x->>'pin', extensions.gen_salt('bf', 10)), coalesce(x->>'role', 'user'), pl,
              case when pl is not null and d is not null then now() + make_interval(days => d) end, nullif(x->>'note', ''));
    exception when unique_violation then return jsonb_build_object('ok', false, 'error', 'usuario_existe');
    end;
    perform public.q_log(a, 'admin_usuario_crear', jsonb_build_object('usuario', target, 'rol', coalesce(x->>'role', 'user'), 'plan', pl, 'dias', d));
    return jsonb_build_object('ok', true);

  when 'usuario_editar' then
    select * into t from public.q_users where username = target for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    if t.role in ('admin', 'superadmin') and not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    if t.role = 'superadmin' and x ? 'active' and not (x->>'active')::boolean then return jsonb_build_object('ok', false, 'error', 'no_superadmin'); end if;
    if x ? 'role' then
      if not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
      if t.role = 'superadmin' or x->>'role' not in ('user', 'admin') then return jsonb_build_object('ok', false, 'error', 'rol_invalido'); end if;
    end if;
    if x ? 'plan' and nullif(x->>'plan', '') is not null and x->>'plan' not in ('basico', 'total') then return jsonb_build_object('ok', false, 'error', 'plan_invalido'); end if;
    update public.q_users set
      role = case when x ? 'role' then x->>'role' else role end,
      plan = case when x ? 'plan' then nullif(x->>'plan', '') else plan end,
      access_until = case
        when x ? 'vitalicio' and (x->>'vitalicio')::boolean then null
        when x ? 'days' and nullif(x->>'days', '') is not null then now() + make_interval(days => (x->>'days')::int)
        when x ? 'access_until' then nullif(x->>'access_until', '')::timestamptz
        else access_until end,
      active = case when x ? 'active' then (x->>'active')::boolean else active end,
      fails = case when x ? 'unlock' then 0 else fails end,
      lock_until = case when x ? 'unlock' then null else lock_until end,
      note = case when x ? 'note' then nullif(x->>'note', '') else note end
    where username = target;
    if x ? 'active' and not (x->>'active')::boolean then delete from public.q_sessions where username = target; end if;
    if x ? 'role' then delete from public.q_sessions where username = target; end if;
    perform public.q_log(a, 'admin_usuario_editar', jsonb_build_object('usuario', target) || (x - 'username'));
    return jsonb_build_object('ok', true);

  when 'usuario_pin' then
    select * into t from public.q_users where username = target;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    if t.role in ('admin', 'superadmin') and not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    if coalesce(x->>'pin', '') !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok', false, 'error', 'pin_invalido'); end if;
    update public.q_users set pass_hash = extensions.crypt(x->>'pin', extensions.gen_salt('bf', 10)), fails = 0, lock_until = null, default_pin = false where username = target;
    delete from public.q_sessions where username = target;
    perform public.q_log(a, 'admin_usuario_pin', jsonb_build_object('usuario', target));
    return jsonb_build_object('ok', true);

  when 'usuario_sesiones' then
    select * into t from public.q_users where username = target;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    if t.role = 'superadmin' and not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    delete from public.q_sessions where username = target and (target <> a or token_hash <> encode(extensions.digest(p_token, 'sha256'), 'hex'));
    perform public.q_log(a, 'admin_cerrar_sesiones', jsonb_build_object('usuario', target));
    return jsonb_build_object('ok', true);

  when 'usuario_eliminar' then
    select * into t from public.q_users where username = target;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    if t.role = 'superadmin' or target = a then return jsonb_build_object('ok', false, 'error', 'no_superadmin'); end if;
    if t.role = 'admin' and not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    delete from public.q_users where username = target;
    perform public.q_log(a, 'admin_usuario_eliminar', jsonb_build_object('usuario', target));
    return jsonb_build_object('ok', true);

  -- ---------- Códigos
  when 'codigos' then
    return jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'code', k.code, 'plan', k.plan, 'days', k.days, 'max_uses', k.max_uses, 'uses', k.uses, 'expires_at', k.expires_at,
      'revoked', k.revoked, 'note', k.note, 'created_by', k.created_by, 'created_at', k.created_at,
      'used_by', (select jsonb_agg(r.username order by r.at) from public.q_redemptions r where r.code = k.code)) order by k.created_at desc)
      from (select * from public.q_codes q where
        case coalesce(x->>'filtro', 'todos')
          when 'libres' then not q.revoked and q.uses < q.max_uses and (q.expires_at is null or q.expires_at > now())
          when 'usados' then q.uses > 0
          when 'revocados' then q.revoked
          else true end
        order by q.created_at desc limit 500) k), '[]'::jsonb));

  when 'codigos_generar' then
    n := coalesce(nullif(x->>'cantidad', '')::int, 1);
    if n not between 1 and 200 then return jsonb_build_object('ok', false, 'error', 'cantidad_invalida'); end if;
    if coalesce(x->>'plan', '') not in ('basico', 'total') then return jsonb_build_object('ok', false, 'error', 'plan_invalido'); end if;
    d := nullif(x->>'days', '')::int;
    if d is not null and d not between 1 and 3650 then return jsonb_build_object('ok', false, 'error', 'dias_invalidos'); end if;
    for i in 1..n loop
      c := public.q_gen_code();
      insert into public.q_codes(code, plan, days, max_uses, expires_at, note, created_by)
      values (c, x->>'plan', d, coalesce(nullif(x->>'usos', '')::int, 1),
              case when nullif(x->>'vence_dias', '') is not null then now() + make_interval(days => (x->>'vence_dias')::int) end,
              nullif(left(x->>'note', 120), ''), a);
      codes := codes || c;
    end loop;
    perform public.q_log(a, 'admin_codigos_generar', jsonb_build_object('cantidad', n, 'plan', x->>'plan', 'dias', d));
    return jsonb_build_object('ok', true, 'codes', to_jsonb(codes));

  when 'codigo_revocar' then
    update public.q_codes set revoked = true where code = public.q_norm_code(x->>'code');
    get diagnostics n = row_count;
    if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    perform public.q_log(a, 'admin_codigo_revocar', jsonb_build_object('codigo', public.q_norm_code(x->>'code')));
    return jsonb_build_object('ok', true);

  -- ---------- Pedidos (compras)
  when 'pedidos' then
    return jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'order', public_id, 'plan_name', plan_name, 'plan', plan, 'days', days, 'amount', amount, 'currency', currency,
      'method', method, 'buyer_name', buyer_name, 'contact', contact, 'reference', reference, 'has_receipt', receipt is not null,
      'status', status, 'code', code, 'admin_note', admin_note, 'reviewed_by', reviewed_by, 'reviewed_at', reviewed_at,
      'created_at', created_at) order by created_at desc)
      from (select * from public.q_orders where status = coalesce(x->>'estado', status) order by created_at desc limit 300) z), '[]'::jsonb));

  when 'pedido_comprobante' then
    return jsonb_build_object('ok', true, 'receipt', (select receipt from public.q_orders where id = (x->>'id')::bigint));

  when 'pedido_aprobar' then
    select * into o from public.q_orders where id = (x->>'id')::bigint for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    if o.status <> 'pendiente' then return jsonb_build_object('ok', false, 'error', 'ya_revisado'); end if;
    c := public.q_gen_code();
    insert into public.q_codes(code, plan, days, max_uses, note, order_id, created_by)
    values (c, o.plan, o.days, 1, 'Pedido ' || o.public_id || ' · ' || o.buyer_name, o.id, a);
    update public.q_orders set status = 'aprobado', code = c, reviewed_by = a, reviewed_at = now(), admin_note = nullif(x->>'note', '') where id = o.id;
    perform public.q_log(a, 'admin_pedido_aprobar', jsonb_build_object('pedido', o.public_id, 'monto', o.amount));
    return jsonb_build_object('ok', true, 'code', c);

  when 'pedido_rechazar' then
    update public.q_orders set status = 'rechazado', reviewed_by = a, reviewed_at = now(), admin_note = nullif(x->>'note', '')
    where id = (x->>'id')::bigint and status = 'pendiente';
    get diagnostics n = row_count;
    if n = 0 then return jsonb_build_object('ok', false, 'error', 'ya_revisado'); end if;
    perform public.q_log(a, 'admin_pedido_rechazar', jsonb_build_object('id', x->>'id'));
    return jsonb_build_object('ok', true);

  -- ---------- Ajustes de la página
  when 'ajustes' then
    return jsonb_build_object('ok', true, 'items', (select jsonb_object_agg(key, value) from public.q_settings));

  when 'ajustes_guardar' then
    if not is_super then return jsonb_build_object('ok', false, 'error', 'solo_superadmin'); end if;
    if x ? 'plans' and (jsonb_typeof(x->'plans') <> 'array' or jsonb_array_length(x->'plans') > 12 or exists(
         select 1 from jsonb_array_elements(x->'plans') e(p) where jsonb_typeof(p) <> 'object'
           or coalesce(p->>'id', '') !~ '^[a-z0-9_-]{1,20}$'
           or length(btrim(coalesce(p->>'name', ''))) not between 1 and 40
           or jsonb_typeof(p->'price') <> 'number' or (p->>'price')::numeric < 0
           or coalesce(p->>'plan', '') not in ('basico', 'total')
           or (p->'days' is not null and jsonb_typeof(p->'days') <> 'null'
               and (jsonb_typeof(p->'days') <> 'number' or (p->>'days')::numeric not between 1 and 3650 or (p->>'days')::numeric % 1 <> 0))
           or length(coalesce(p->>'desc', '')) > 160)
         or (select count(distinct p->>'id') from jsonb_array_elements(x->'plans') e(p)) <> jsonb_array_length(x->'plans')) then
      return jsonb_build_object('ok', false, 'error', 'planes_invalidos');
    end if;
    if x ? 'currency' and length(coalesce(x->>'currency', '')) not between 1 and 8 then return jsonb_build_object('ok', false, 'error', 'moneda_invalida'); end if;
    if exists(select 1 from jsonb_each(x) e(k, v) where k in ('qr_text', 'card_text', 'whatsapp', 'announcement')
              and (jsonb_typeof(v) <> 'string' or length(v#>>'{}') > 400)) then return jsonb_build_object('ok', false, 'error', 'texto_invalido'); end if;
    if exists(select 1 from jsonb_each(x) e(k, v) where k in ('registration_open', 'sales_open') and jsonb_typeof(v) <> 'boolean') then
      return jsonb_build_object('ok', false, 'error', 'valor_invalido');
    end if;
    if x ? 'qr_image' and x->>'qr_image' <> '' and (length(x->>'qr_image') > 700000 or x->>'qr_image' !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$') then
      return jsonb_build_object('ok', false, 'error', 'imagen_invalida');
    end if;
    if x ? 'card_link' and x->>'card_link' <> '' and x->>'card_link' !~ '^https://[^\s<>"'']+$' then return jsonb_build_object('ok', false, 'error', 'enlace_invalido'); end if;
    insert into public.q_settings(key, value, updated_at)
    select k, v, now() from jsonb_each(x) as e(k, v)
    where k in ('plans', 'currency', 'qr_image', 'qr_text', 'card_link', 'card_text', 'whatsapp', 'announcement', 'registration_open', 'sales_open')
    on conflict (key) do update set value = excluded.value, updated_at = now();
    perform public.q_log(a, 'admin_ajustes', to_jsonb(array(select jsonb_object_keys(x))));
    return jsonb_build_object('ok', true);

  -- ---------- Registro de actividad
  when 'registro' then
    return jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'at', at, 'actor', actor, 'action', action, 'detail', detail, 'ip', ip) order by id desc)
      from (select * from public.q_audit order by id desc limit 300) z), '[]'::jsonb));

  else
    return jsonb_build_object('ok', false, 'error', 'accion_invalida');
  end case;
end $$;

-- =====================================================================
--  SALAS: dos celulares jugando el mismo test en vivo
--  Cada celular responde en su pantalla; cuando los dos respondieron, ambos ven la frase y el resultado.
-- =====================================================================
create table if not exists public.q_rooms (
  code        text primary key,
  game        text not null,
  level       text not null default 's',
  seed        bigint not null,
  opts        jsonb not null default '{}'::jsonb,
  round       int not null default 1,
  host        jsonb not null,
  guest       jsonb,
  host_key    text not null,
  guest_key   text,
  host_seen   timestamptz not null default now(),
  guest_seen  timestamptz,
  answers     jsonb not null default '{}'::jsonb,
  version     int not null default 1,
  created_by  text,
  created_at  timestamptz not null default now()
);
alter table public.q_rooms enable row level security;
revoke all on public.q_rooms from public, anon, authenticated;

-- Datos de la sala que ve cada jugador (sin claves).
create or replace function public.q_room_json(r public.q_rooms, p_slot int)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('ok', true, 'code', r.code, 'game', r.game, 'level', r.level, 'seed', r.seed, 'opts', r.opts,
    'round', r.round, 'players', jsonb_build_array(r.host, r.guest), 'answers', r.answers, 'version', r.version, 'me', p_slot,
    'partner_seen', floor(extract(epoch from now() - case when p_slot = 0 then coalesce(r.guest_seen, r.created_at) else r.host_seen end)));
$$;
revoke all on function public.q_room_json(public.q_rooms, int) from public, anon, authenticated;

-- Comprueba sesión, acceso y nivel. Devuelve el usuario o un error.
create or replace function public.q_room_user(p_token text, p_level text, out u text, out err text)
language plpgsql stable security definer set search_path = '' as $$
declare m jsonb;
begin
  u := public.q_user_from_token(p_token);
  if u is null then err := 'sesion'; return; end if;
  m := public.q_me_json(u);
  if not (m->>'has_access')::boolean then err := 'sin_acceso'; u := null; return; end if;
  if p_level = 'x' and m->>'plan' <> 'total' then err := 'nivel_total'; u := null; end if;
end $$;
revoke all on function public.q_room_user(text, text) from public, anon, authenticated;

create or replace function public.q_room_player(p_name text, p_g text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('name', left(coalesce(nullif(btrim(p_name), ''), 'Jugador'), 24), 'g', case when p_g = 'h' then 'h' else 'm' end);
$$;
revoke all on function public.q_room_player(text, text) from public, anon, authenticated;

create or replace function public.q_room_create(p_token text, p_game text, p_level text, p_seed bigint, p_opts jsonb, p_name text, p_g text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ck record; c text; k text := encode(extensions.gen_random_bytes(16), 'hex'); a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; i int; r public.q_rooms;
begin
  if p_game not in ('know', 'compat', 'tt', 'likely', 'heat', 'love') then return jsonb_build_object('ok', false, 'error', 'juego_invalido'); end if;
  if coalesce(p_level, '') not in ('s', 'm', 'x') then return jsonb_build_object('ok', false, 'error', 'nivel_invalido'); end if;
  select * into ck from public.q_room_user(p_token, p_level);
  if ck.err is not null then return jsonb_build_object('ok', false, 'error', ck.err); end if;
  if not public.q_rate_ok('sala_crear:' || ck.u, 40, interval '1 hour') then return jsonb_build_object('ok', false, 'error', 'demasiados_intentos'); end if;
  if p_opts is not null and (jsonb_typeof(p_opts) <> 'object' or length(p_opts::text) > 500) then return jsonb_build_object('ok', false, 'error', 'datos_invalidos'); end if;
  delete from public.q_rooms where created_at < now() - interval '2 days';
  loop
    c := ''; for i in 1..6 loop c := c || substr(a, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 31), 1); end loop;
    exit when not exists(select 1 from public.q_rooms where code = c);
  end loop;
  insert into public.q_rooms(code, game, level, seed, opts, host, host_key, created_by)
  values (c, p_game, p_level, coalesce(p_seed, 1), coalesce(p_opts, '{}'::jsonb), public.q_room_player(p_name, p_g),
          encode(extensions.digest(k, 'sha256'), 'hex'), ck.u)
  returning * into r;
  return public.q_room_json(r, 0) || jsonb_build_object('key', k);
end $$;

-- p_alt_name / p_alt_g: el otro jugador del dispositivo, por si p_name es el mismo nombre de quien creó la sala.
create or replace function public.q_room_join(p_token text, p_code text, p_name text, p_g text, p_key text, p_alt_name text, p_alt_g text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ck record; r public.q_rooms; h text := encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'); k text; pl jsonb;
begin
  if not public.q_rate_ok('sala_unir:' || public.q_ip(), 40, interval '10 minutes') then return jsonb_build_object('ok', false, 'error', 'demasiados_intentos'); end if;
  select * into r from public.q_rooms where code = upper(btrim(coalesce(p_code, ''))) and created_at > now() - interval '2 days' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'sala_no_existe'); end if;
  select * into ck from public.q_room_user(p_token, r.level);
  if ck.err is not null then return jsonb_build_object('ok', false, 'error', ck.err); end if;
  if coalesce(p_key, '') <> '' and h = r.host_key then
    update public.q_rooms set host_seen = now() where code = r.code returning * into r;
    return public.q_room_json(r, 0);
  end if;
  if coalesce(p_key, '') <> '' and h = r.guest_key then
    update public.q_rooms set guest_seen = now() where code = r.code returning * into r;
    return public.q_room_json(r, 1);
  end if;
  if r.guest_key is not null then return jsonb_build_object('ok', false, 'error', 'sala_llena'); end if;
  k := encode(extensions.gen_random_bytes(16), 'hex');
  pl := public.q_room_player(p_name, p_g);
  if lower(pl->>'name') = lower(r.host->>'name') and coalesce(btrim(p_alt_name), '') <> '' then pl := public.q_room_player(p_alt_name, p_alt_g); end if;
  update public.q_rooms set guest = pl, guest_key = encode(extensions.digest(k, 'sha256'), 'hex'),
    guest_seen = now(), version = version + 1 where code = r.code returning * into r;
  return public.q_room_json(r, 1) || jsonb_build_object('key', k);
end $$;

-- Encuentra la sala y el lugar (0 anfitrión, 1 invitado) a partir de la clave del jugador.
create or replace function public.q_room_slot(p_token text, p_code text, p_key text, out r public.q_rooms, out slot int, out err text)
language plpgsql security definer set search_path = '' as $$
declare h text := encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
begin
  if public.q_user_from_token(p_token) is null then err := 'sesion'; return; end if;
  select * into r from public.q_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then err := 'sala_no_existe'; return; end if;
  slot := case when h = r.host_key then 0 when h = r.guest_key then 1 end;
  if slot is null then err := 'sala_no_existe'; end if;
end $$;
revoke all on function public.q_room_slot(text, text, text) from public, anon, authenticated;

create or replace function public.q_room_state(p_token text, p_code text, p_key text, p_version int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record; r public.q_rooms;
begin
  select * into x from public.q_room_slot(p_token, p_code, p_key);
  if x.err is not null then return jsonb_build_object('ok', false, 'error', x.err); end if;
  r := x.r;
  -- "Visto por última vez" (para saber si la pareja sigue conectada), sin escribir en cada consulta.
  if x.slot = 0 and r.host_seen < now() - interval '4 seconds' then update public.q_rooms set host_seen = now() where code = r.code returning * into r; end if;
  if x.slot = 1 and (r.guest_seen is null or r.guest_seen < now() - interval '4 seconds') then update public.q_rooms set guest_seen = now() where code = r.code returning * into r; end if;
  if p_version = r.version then
    return jsonb_build_object('ok', true, 'same', true, 'version', r.version,
      'partner_seen', floor(extract(epoch from now() - case when x.slot = 0 then coalesce(r.guest_seen, r.created_at) else r.host_seen end)));
  end if;
  return public.q_room_json(r, x.slot);
end $$;

create or replace function public.q_room_answer(p_token text, p_code text, p_key text, p_round int, p_q int, p_a int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record; cur jsonb; r public.q_rooms;
begin
  select * into x from public.q_room_slot(p_token, p_code, p_key);
  if x.err is not null then return jsonb_build_object('ok', false, 'error', x.err); end if;
  r := x.r;
  if r.round <> p_round then return jsonb_build_object('ok', false, 'error', 'ronda_vieja'); end if;
  if p_q not between 0 and 49 or p_a not between 0 and 9 then return jsonb_build_object('ok', false, 'error', 'datos_invalidos'); end if;
  cur := coalesce(r.answers -> p_q::text, '[null, null]'::jsonb);
  if jsonb_typeof(cur -> x.slot) <> 'null' then return public.q_room_json(r, x.slot); end if;
  cur := jsonb_set(cur, array[x.slot::text], to_jsonb(p_a));
  update public.q_rooms set answers = jsonb_set(answers, array[p_q::text], cur), version = version + 1
  where code = r.code returning * into r;
  return public.q_room_json(r, x.slot);
end $$;

-- Nueva partida en la misma sala (jugar otra vez o cambiar roles): los dos celulares la empiezan juntos.
create or replace function public.q_room_restart(p_token text, p_code text, p_key text, p_round int, p_seed bigint, p_opts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record; r public.q_rooms;
begin
  select * into x from public.q_room_slot(p_token, p_code, p_key);
  if x.err is not null then return jsonb_build_object('ok', false, 'error', x.err); end if;
  r := x.r;
  if r.round <> p_round then return public.q_room_json(r, x.slot); end if;  -- la pareja ya la reinició
  if p_opts is not null and (jsonb_typeof(p_opts) <> 'object' or length(p_opts::text) > 500) then return jsonb_build_object('ok', false, 'error', 'datos_invalidos'); end if;
  update public.q_rooms set round = round + 1, seed = coalesce(p_seed, seed), opts = coalesce(p_opts, opts), answers = '{}'::jsonb, version = version + 1
  where code = r.code returning * into r;
  return public.q_room_json(r, x.slot);
end $$;

-- ------------------------------------------------------------- Permisos: la web solo puede usar estas funciones
do $$ declare f text; begin
  foreach f in array array['q_login(text,text)','q_register_code(text,text,text)','q_me(text)','q_redeem(text,text)',
    'q_change_pin(text,text,text)','q_content(text)','q_load(text)','q_save(text,jsonb)','q_logout(text)','q_public_info()',
    'q_order_create(text,text,text,text,text,text)','q_order_status(text,text)','q_admin(text,text,jsonb)',
    'q_room_create(text,text,text,bigint,jsonb,text,text)','q_room_join(text,text,text,text,text,text,text)','q_room_state(text,text,text,int)',
    'q_room_answer(text,text,text,int,int,int)','q_room_restart(text,text,text,int,bigint,jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- ------------------------------------------------------------- Cuentas iniciales
-- zeus: superadministrador. eris: usuaria normal con acceso total y sin vencimiento.
-- Si ya existen, NO se cambian (su PIN se conserva al volver a ejecutar el script).
insert into public.q_users(username, pass_hash, role, plan, access_until, default_pin, note) values
  ('zeus', extensions.crypt('1234', extensions.gen_salt('bf', 10)), 'superadmin', 'total', null, true, 'Superadministrador'),
  ('eris', extensions.crypt('1234', extensions.gen_salt('bf', 10)), 'user', 'total', null, true, 'Acceso total sin vencimiento')
on conflict (username) do nothing;
