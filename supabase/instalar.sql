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


-- =====================================================================
--  CONTENIDO DE LOS JUEGOS
--  Generado por herramientas/generar-sql.mjs. No editar a mano.
-- =====================================================================
insert into public.q_content(part, data, updated_at) values
  ('base', $qc${"B":{"BOMB":{"s":["Di 3 lugares donde se han besado.","Nombra 3 comidas favoritas de tu pareja.","Di 3 apodos cariñosos.","Nombra 3 películas que vieron juntos.","Di 3 cosas que admiras de tu pareja.","Nombra 3 canciones de amor.","Di 3 regalos que te gustaría recibir.","Nombra 3 lugares a los que quieres viajar juntos.","Di 3 colores que le quedan bien a tu pareja.","Nombra 3 amigos de tu pareja.","Di 3 emojis que más usan entre ustedes.","Nombra 3 citas que han tenido.","Di 3 palabras que describan a tu pareja.","Nombra 3 películas románticas.","Di 3 cosas que hacen juntos los domingos."],"m":["Di 3 cosas que te gustan del cuerpo de tu pareja.","Nombra 3 lugares donde te gustaría besarle.","Di 3 prendas suyas que te encantan.","Nombra 3 cosas que hacen que te pongas celoso/a.","Di 3 momentos en que te sentiste muy atraído/a.","Nombra 3 famosos que te parecen atractivos.","Di 3 cosas que te gustaría hacer esta noche.","Nombra 3 lugares de tu cuerpo donde te gustan los besos.","Di 3 canciones sexys.","Nombra 3 secretos pequeñitos (que puedas contar).","Di 3 cosas que harías en una luna de miel.","Nombra 3 caricias que te encantan."]},"COMPAT":[{"a":"com","q":"Cuando hay un problema, tú…","o":["Lo hablo al instante","Espero a calmarme","Lo escribo en un mensaje","Prefiero dejarlo pasar"]},{"a":"com","q":"¿Cuántos mensajes al día te parecen ideales?","o":["Todo el día","Varios","Unos pocos","Casi ninguno"]},{"a":"com","q":"Después de una pelea…","o":["Abrazo inmediato","Conversación larga","Necesito espacio","Como si nada"]},{"a":"com","q":"Ante los celos, eres…","o":["Muy celoso/a","Un poco","Confiado/a","Nada celoso/a"]},{"a":"fun","q":"Plan ideal de viernes:","o":["Fiesta","Cena fuera","Peli en casa","Dormir temprano"]},{"a":"fun","q":"Vacaciones soñadas:","o":["Aventura extrema","Ciudad y cultura","Playa y relax","Quedarse en casa"]},{"a":"fun","q":"¿Qué tan social eres?","o":["Muy social","Bastante","Poco","Ermitaño/a"]},{"a":"fun","q":"Música en el auto:","o":["Karaoke a todo volumen","Playlist suave","Podcast","Silencio"]},{"a":"int","q":"Frecuencia ideal de intimidad:","o":["Diario","Varias por semana","Una por semana","Cuando surja"]},{"a":"int","q":"Las muestras de cariño en público:","o":["Me encantan","Tomarse de la mano","Algo discreto","Mejor en privado"]},{"a":"int","q":"Probar cosas nuevas en la intimidad:","o":["Siempre","A veces","Con calma","Prefiero lo conocido"]},{"a":"int","q":"Tu forma de demostrar amor:","o":["Contacto físico","Palabras","Detalles","Ayudando"]},{"a":"fut","q":"¿Hijos?","o":["Varios","Uno","Quizás","No"]},{"a":"fut","q":"¿Dónde te ves viviendo?","o":["Gran ciudad","Barrio tranquilo","Campo","Viajando por el mundo"]},{"a":"fut","q":"¿Casarse?","o":["Sí, con todo","Algo íntimo","No es necesario","No creo en eso"]},{"a":"fut","q":"En 5 años quiero…","o":["Crecer en mi carrera","Formar un hogar","Viajar mucho","Paz y equilibrio"]},{"a":"money","q":"Con el dinero eres…","o":["Muy ahorrador/a","Organizado/a","Disfruto gastar","Vivo el momento"]},{"a":"money","q":"Finanzas en pareja:","o":["Todo compartido","Gastos comunes y resto propio","Cada uno lo suyo","Sin regla"]},{"a":"money","q":"El regalo ideal es…","o":["Algo caro","Hecho a mano","Una experiencia","Una carta"]},{"a":"life","q":"¿Mañanero/a o nocturno/a?","o":["Muy mañanero/a","Algo mañanero/a","Algo nocturno/a","Total búho"]},{"a":"life","q":"El orden en casa:","o":["Todo impecable","Ordenado/a","Caos controlado","Desastre feliz"]},{"a":"life","q":"Mascotas:","o":["Muchas","Una","Algo pequeño","Ninguna"]},{"a":"life","q":"Tiempo a solas:","o":["Lo necesito mucho","A veces","Poco","Siempre juntos"]},{"a":"int","q":"Iniciar la intimidad:","o":["Casi siempre yo","Mitad y mitad","Prefiero que me busquen","Que fluya"]}],"COMPAT_AREAS":{"com":{"name":"Comunicación"},"fun":{"name":"Diversión"},"int":{"name":"Intimidad"},"fut":{"name":"Futuro"},"money":{"name":"Dinero"},"life":{"name":"Rutina"}},"DARES":{"s":["Dale a {p} un abrazo de 20 segundos sin hablar.","Imita a {p} cuando se acaba de despertar.","Di 3 cosas que amas de {p} mirándole a los ojos.","Canta el coro de “su canción” (o inventa una ahora).","Dale a {p} un masaje de manos de 1 minuto.","Haz una declaración de amor al estilo telenovela.","Envíale a {p} un audio romántico ahora mismo, aunque esté a tu lado.","Bailen lento 30 segundos, con o sin música.","Dibuja a {p} en 30 segundos con los ojos cerrados.","Dale 10 besos en la mejilla contando en voz alta.","Hazle un cumplido a {p} con acento extranjero.","Escribe un poema de 4 versos para {p} en 1 minuto.","Mírense a los ojos 60 segundos. Si te ríes, cumples otro reto.","Pon tu foto favorita de {p} como fondo de pantalla por 24 horas.","Prepárale a {p} su bebida favorita.","Haz reír a {p} en menos de 30 segundos.","Peina a {p} como tú quieras.","Cuéntale a {p} la cita perfecta que planearías para mañana.","Dale un beso en la frente y dile algo muy tierno.","Dile a {p} 5 cosas por las que hoy le agradeces.","H|Carga a {p} en brazos y dale una vuelta.","H|Arrodíllate y declárale tu amor como en una propuesta.","M|Ponle a {p} un apodo nuevo y úsalo el resto del juego.","M|Cierra los ojos de {p} y dale un beso sorpresa donde tú quieras (apto todo público)."],"m":["Besa el cuello de {p} durante 10 segundos.","Susúrrale al oído a {p} lo que más te gusta de su cuerpo.","Dale a {p} un masaje de espalda de 2 minutos.","Deja que {p} revise tu galería 30 segundos.","Muéstrale a {p} tu última búsqueda en internet.","Haz un desfile sensual de 20 segundos.","Muérdele suavemente el labio inferior a {p}.","Siéntate en las piernas de {p} hasta tu próximo turno.","Besa a {p} como en su primera cita.","Con los ojos vendados, besa a {p} donde te indique.","Recorre el brazo de {p} con un hielo.","Escribe con tu dedo una palabra en la espalda de {p}: debe adivinarla.","Quítate un accesorio de forma sensual.","Dale a {p} un beso de 15 segundos sin parar.","Haz un baile sensual de 30 segundos con la canción que {p} elija.","Dale besos a {p} desde la mano hasta el hombro.","Hazle cosquillas a {p} 20 segundos.","Llama a {p} por un apodo sexy el resto del juego.","Hagan un beso esquimal y luego uno de película.","Dile a {p} qué ropa suya te gusta más y por qué.","H|Lleva a {p} contra la pared y dale un beso de película.","H|Dale a {p} un masaje de pies de 2 minutos.","M|Siéntate encima de {p} y susúrrale algo atrevido.","M|Muérdele suavemente el lóbulo de la oreja a {p}."]},"DATES":[{"id":1,"cat":"casa","t":"Noche de fondue","d":"Chocolate derretido, frutas y luces apagadas."},{"id":2,"cat":"casa","t":"Cine en el living","d":"Fuerte de mantas, palomitas y maratón de su saga favorita."},{"id":3,"cat":"casa","t":"Cocinen un país","d":"Elijan un país al azar y preparen su plato típico."},{"id":4,"cat":"casa","t":"Spa en casa","d":"Mascarillas, velas, música suave y masajes por turnos."},{"id":5,"cat":"casa","t":"Torneo de juegos de mesa","d":"Quien pierde prepara el desayuno de mañana."},{"id":6,"cat":"casa","t":"Karaoke privado","d":"Canten las canciones que marcaron su historia."},{"id":7,"cat":"casa","t":"Cata a ciegas","d":"Vinos, jugos o chocolates: adivinen con los ojos vendados."},{"id":8,"cat":"casa","t":"Desayuno en la cama","d":"Sorpresa total, bandeja incluida."},{"id":9,"cat":"casa","t":"Pijamada retro","d":"Música de los 2000, snacks y charla hasta tarde."},{"id":10,"cat":"casa","t":"Duelo de postres","d":"Cada uno prepara uno y el otro es el jurado."},{"id":11,"cat":"casa","t":"Álbum de recuerdos","d":"Impriman fotos y armen un álbum a mano."},{"id":12,"cat":"casa","t":"Clase online juntos","d":"Aprendan algo nuevo: salsa, origami o magia."},{"id":13,"cat":"casa","t":"Picnic en el living","d":"Mantel en el suelo y comida para picar."},{"id":14,"cat":"casa","t":"Noche sin pantallas","d":"Solo velas, conversación y música."},{"id":15,"cat":"casa","t":"Cartas al futuro","d":"Escríbanse una carta para abrir dentro de un año."},{"id":16,"cat":"casa","t":"Rompecabezas de 1000 piezas","d":"Con playlist y algo rico para tomar."},{"id":17,"cat":"aire","t":"Picnic al atardecer","d":"Canasta, manta y la mejor vista de la ciudad."},{"id":18,"cat":"aire","t":"Caminata a un mirador","d":"Lleven snacks y tómense la foto del año."},{"id":19,"cat":"aire","t":"Noche de estrellas","d":"Busquen constelaciones lejos de la ciudad."},{"id":20,"cat":"aire","t":"Paseo en bicicleta","d":"Una ruta nueva y una parada por helado."},{"id":21,"cat":"aire","t":"Amanecer juntos","d":"Levántense temprano y vean salir el sol."},{"id":22,"cat":"aire","t":"Día de playa, río o lago","d":"Sin celulares por 3 horas."},{"id":23,"cat":"aire","t":"Jardín botánico","d":"Elijan una flor y averigüen su significado."},{"id":24,"cat":"aire","t":"Mercado local","d":"Prueben 3 cosas que nunca hayan comido."},{"id":25,"cat":"aire","t":"Camping","d":"Una noche bajo las estrellas (o en el patio)."},{"id":26,"cat":"aire","t":"Kayak o bote","d":"Remen juntos… sin discutir."},{"id":27,"cat":"aire","t":"Día de río y pesca","d":"Paciencia, charla y naturaleza."},{"id":28,"cat":"aire","t":"Paseo con perritos de refugio","d":"Saquen a pasear a un peludo que lo necesita."},{"id":29,"cat":"barata","t":"Turistas en su ciudad","d":"Visiten lugares de su ciudad que nunca conocieron."},{"id":30,"cat":"barata","t":"El día del sí","d":"Uno propone, el otro solo puede decir que sí."},{"id":31,"cat":"barata","t":"Librería en 15 minutos","d":"Elijan un libro para el otro contra reloj."},{"id":32,"cat":"barata","t":"Ruta de comida callejera","d":"Presupuesto mínimo, sabor máximo."},{"id":33,"cat":"barata","t":"Outfit de segunda mano","d":"Armen el look más ridículo para el otro."},{"id":34,"cat":"barata","t":"Noche de listas","d":"Cada uno escribe 10 cosas que ama del otro."},{"id":35,"cat":"barata","t":"Reto del presupuesto mínimo","d":"Planeen una cita completa con muy poco dinero."},{"id":36,"cat":"barata","t":"Museo gratis","d":"Busquen el día gratuito de algún museo."},{"id":37,"cat":"barata","t":"Sesión de fotos urbana","d":"Elijan una temática y salgan a fotografiar."},{"id":38,"cat":"barata","t":"Atardecer en la azotea","d":"Con música y algo rico para tomar."},{"id":39,"cat":"barata","t":"Voluntariado juntos","d":"Ayuden en un comedor o refugio de animales."},{"id":40,"cat":"barata","t":"Noche de recuerdos","d":"Revisen fotos y chats de cuando se conocieron."},{"id":41,"cat":"romantica","t":"Recrear la primera cita","d":"Mismo lugar y, si se puede, la misma ropa."},{"id":42,"cat":"romantica","t":"Cena a la luz de las velas","d":"Mesa elegante en casa y vestimenta formal."},{"id":43,"cat":"romantica","t":"Carta de amor a mano","d":"Escríbanla y léanla en voz alta."},{"id":44,"cat":"romantica","t":"Baile lento en la cocina","d":"Su canción y luces bajas."},{"id":45,"cat":"romantica","t":"Búsqueda del tesoro","d":"Pistas por la casa que llevan a un regalo final."},{"id":46,"cat":"romantica","t":"Renovar promesas","d":"Escriban y digan sus votos de pareja."},{"id":47,"cat":"romantica","t":"Noche de hotel","d":"Escápense una noche, aunque sea en su ciudad."},{"id":48,"cat":"romantica","t":"Paseo en barco o carruaje","d":"Un clásico de película."},{"id":49,"cat":"romantica","t":"Cápsula del tiempo","d":"Guarden objetos y ábranla en 5 años."},{"id":50,"cat":"romantica","t":"Playlist de nuestra historia","d":"Una canción por cada etapa juntos."},{"id":51,"cat":"romantica","t":"Restaurante elegante","d":"Vístanse como para una gala."},{"id":52,"cat":"romantica","t":"Notitas escondidas","d":"Escondan mensajes de amor por toda la casa."},{"id":53,"cat":"romantica","t":"Sesión de fotos de pareja","d":"Con fotógrafo o con temporizador."},{"id":54,"cat":"romantica","t":"El mapa de su historia","d":"Marquen en un mapa los lugares importantes."},{"id":55,"cat":"aventura","t":"Escape room","d":"Pongan a prueba su trabajo en equipo."},{"id":56,"cat":"aventura","t":"Clase de baile","d":"Salsa, bachata o tango."},{"id":57,"cat":"aventura","t":"Parque de diversiones","d":"Montaña rusa obligatoria."},{"id":58,"cat":"aventura","t":"Viaje sorpresa","d":"Uno organiza; el otro solo hace la maleta."},{"id":59,"cat":"aventura","t":"Tirolesa o parapente","d":"Adrenalina de a dos."},{"id":60,"cat":"aventura","t":"Paintball o laser tag","d":"En equipo o como rivales."},{"id":61,"cat":"aventura","t":"Escalada indoor","d":"Uno asegura al otro: confianza total."},{"id":62,"cat":"aventura","t":"Road trip sin destino","d":"Lancen una moneda en cada cruce."},{"id":63,"cat":"aventura","t":"Clase de surf o buceo","d":"Algo totalmente nuevo para ambos."},{"id":64,"cat":"aventura","t":"Concierto de un desconocido","d":"Descubran música nueva juntos."},{"id":65,"cat":"aventura","t":"Cabalgata","d":"Paseo a caballo por el campo."},{"id":66,"cat":"aventura","t":"Comida exótica","d":"Atrévanse a probar algo raro."},{"id":67,"cat":"aventura","t":"Noche de bolos","d":"Cada chuza vale un beso."},{"id":68,"cat":"aventura","t":"Festival de música","d":"Música, comida y baile hasta el final."},{"id":69,"cat":"creativa","t":"Retrato del otro","d":"Píntense sin juzgar el talento."},{"id":70,"cat":"creativa","t":"Clase de cerámica","d":"Escena de película incluida."},{"id":71,"cat":"creativa","t":"Compongan una canción","d":"Letra y melodía de su historia."},{"id":72,"cat":"creativa","t":"Videoclip casero","d":"Playback de su canción favorita."},{"id":73,"cat":"creativa","t":"Construyan algo","d":"Una repisa, una maceta o una casita para pájaros."},{"id":74,"cat":"creativa","t":"Taller de cocina","d":"Aprendan sushi, pasta fresca o pan."},{"id":75,"cat":"creativa","t":"Planten algo juntos","d":"Una planta que represente su relación."},{"id":76,"cat":"creativa","t":"Camisetas de pareja","d":"Diséñenlas y úsenlas en público."},{"id":77,"cat":"creativa","t":"Cuento ilustrado","d":"Escriban e ilustren cómo se conocieron."},{"id":78,"cat":"creativa","t":"Noche de manualidades","d":"Velas, pulseras o jabones artesanales."},{"id":79,"cat":"creativa","t":"MasterChef de pareja","d":"Cocinen con 3 ingredientes al azar."},{"id":80,"cat":"creativa","t":"Mural de sueños","d":"Collage con sus metas de este año."},{"id":81,"cat":"creativa","t":"Tour fotográfico","d":"Cada uno toma 20 fotos y las comparan."},{"id":82,"cat":"creativa","t":"Inventen un cóctel","d":"Pónganle el nombre de su relación."}],"DATE_CATS":{"casa":{"name":"En casa"},"aire":{"name":"Aire libre"},"barata":{"name":"Económicas"},"romantica":{"name":"Románticas"},"aventura":{"name":"Aventura"},"creativa":{"name":"Creativas"},"picante":{"name":"Picantes","adult":true}},"DECK_HER":{"s":["Elige el plan de esta noche: {p} no puede negarse.","Dile a {p} qué fue lo primero que te atrajo de él.","Escríbele un mensaje de buenos días y prográmalo para mañana.","Dale un beso en la nariz y dile su apodo más tierno.","Cuéntale un sueño tuyo y pídele que te ayude a cumplirlo.","Hazle un masaje en la cabeza durante 2 minutos.","Elige una foto de ustedes y cuéntale por qué es tu favorita.","Felicítalo por algo que hizo bien esta semana.","Pídele que te cuente su recuerdo favorito de la infancia.","Ponle una canción y dedícasela con mirada intensa.","Dale un abrazo de oso de 30 segundos.","Tómense una selfie con la cara más graciosa posible."],"m":["Siéntate en sus piernas y dale un beso lento.","Quítate un accesorio sensualmente y déjalo en sus manos.","Muérdele el labio inferior suavemente.","Pasa tus dedos por su espalda por debajo de la camisa.","Dile al oído la parte de su cuerpo que más te gusta.","Desabróchale un botón de la camisa con los dientes.","Haz un desfile de 20 segundos solo para él.","Bésale el cuello mientras le acaricias el pelo.","Elige una canción y bailale sensualmente 30 segundos.","Envíale una foto (tierna o atrevida, tú decides) aunque esté a tu lado.","Dale un beso con los ojos cerrados donde tú elijas.","Juega con el cuello de su camisa mientras le miras a los ojos."]},"DECK_HIM":{"s":["Prepárale a {p} un desayuno sorpresa esta semana.","Dile a {p} tres cumplidos que no tengan que ver con su físico.","Escríbele una nota de amor y escóndela en su bolso o cartera.","Elige una canción que te recuerde a {p} y dedícasela ahora.","Dale un masaje en los hombros de 3 minutos.","Planea la próxima cita sin decirle a dónde van.","Abrázala por detrás y dile algo bonito al oído.","Cuéntale el momento exacto en que te enamoraste.","Péinala o hazle una trenza (o al menos inténtalo).","Invítala a bailar, aunque no haya música.","Imita su risa hasta que ella se ría de verdad.","Regálale una flor (o dibújala) antes de que termine el día."],"m":["Bésale el cuello lentamente mientras le dices qué te gusta de ella.","Dale un masaje de pies con crema durante 3 minutos.","Llévala contra la pared y bésala como en una película.","Descríbele el outfit en el que te parece más irresistible.","Susúrrale al oído lo que planeas para esta noche.","Muérdele suavemente el hombro.","Cárgala y llévala hasta el sofá o la cama.","Mírala a los ojos 30 segundos y luego bésala.","Dale besos en la espalda bajando por la columna.","Quítate la camisa y deja que ella decida qué hacer.","Baila con ella bien pegados una canción lenta.","Acaríciale el cabello mientras le das besos en la frente y el cuello."]},"DEEP":{"nosotros":{"name":"Nosotros","level":"s","q":["¿Qué es lo que más valoras de nuestra relación?","¿Cuál ha sido el momento en que más orgullo has sentido de mí?","¿Qué cosa te hace sentir más amado/a por mí?","¿Qué debería hacer más seguido para hacerte feliz?","¿Cómo te imaginas que seremos de viejitos?","¿Qué aprendiste de mí que no sabías antes?","¿Qué momento difícil nos hizo más fuertes?","¿Qué canción describe nuestra relación?","¿Qué es lo primero que le contarías de nosotros a un desconocido?","¿Qué te gustaría que celebráramos más?"]},"suenos":{"name":"Sueños","level":"s","q":["Si el dinero no importara, ¿a qué te dedicarías?","¿Qué lugar del mundo tienes que conocer sí o sí?","¿Qué meta personal quieres lograr antes de los 40?","¿Qué habilidad te gustaría dominar?","¿Cómo sería tu casa ideal?","Si pudieras vivir en otra época, ¿cuál elegirías?","¿Qué te gustaría que dijeran de ti dentro de 50 años?","¿Qué aventura loca quieres vivir conmigo?","¿Qué negocio emprenderías si no tuvieras miedo?","¿Cuál es tu definición de éxito?"]},"infancia":{"name":"Infancia","level":"s","q":["¿Cuál es tu recuerdo más feliz de la infancia?","¿Qué querías ser de grande cuando eras niño/a?","¿Cuál era tu juguete favorito?","¿Qué travesura hiciste que nadie descubrió?","¿Quién fue tu primer amor platónico?","¿Qué comida de tu infancia te transporta al pasado?","¿Qué miedo de niño/a todavía conservas?","¿Cómo eran las navidades o fiestas en tu casa?","¿Qué maestro/a marcó tu vida?","¿Qué dibujo animado veías sin falta?"]},"valores":{"name":"Valores","level":"m","q":["¿Qué es algo que nunca perdonarías?","¿Cuál es el valor más importante que quieres transmitir a tus hijos?","¿Qué opinas de pedir ayuda profesional en pareja?","¿Qué significa para ti la fidelidad?","¿Cuál es tu límite en una relación?","¿Qué rol debería tener la familia en nuestra vida?","¿Cómo te gustaría resolver las discusiones?","¿Qué harías si un amigo te pide encubrir una infidelidad?","¿Crees en el destino o en las decisiones?","¿Qué cosa de tu forma de ser te gustaría cambiar?"]},"divertidas":{"name":"Divertidas","level":"s","q":["Si fueras un animal, ¿cuál serías y por qué?","¿Qué superpoder elegirías para nuestra vida de pareja?","Si nuestra vida fuera película, ¿qué actores nos interpretarían?","¿Qué comida comerías el resto de tu vida?","¿Cuál es la canción que no puedes evitar bailar?","Si ganaras la lotería hoy, ¿qué sería lo primero que comprarías?","¿Qué famoso/a sería tu mejor amigo/a?","¿Cuál es el chiste más malo que conoces?","Si tuvieras que vivir en un videojuego, ¿cuál sería?","¿Cuál es tu placer culposo más vergonzoso?"]},"intimas":{"name":"Íntimas","level":"m","q":["¿En qué momento te sientes más vulnerable conmigo?","¿Qué inseguridad te gustaría que te ayudara a superar?","¿Qué necesitas de mí cuando estás triste?","¿Cuándo fue la última vez que lloraste y por qué?","¿Qué te da miedo perder?","¿Qué parte de tu pasado te gustaría sanar?","¿Qué te hace sentir deseado/a?","¿Qué palabras mías se te quedaron grabadas?","¿Qué es lo que más te cuesta mostrar de ti?","¿Qué te gustaría que supiera de ti y nunca te he preguntado?"]}},"DICE":{"s":{"act":["Besa","Abraza","Acaricia","Sopla","Masajea","Haz cosquillas en"],"zone":["la mejilla","la mano","la frente","el hombro","la nariz","el cabello"]},"m":{"act":["Besa","Mordisquea","Acaricia","Sopla","Masajea","Susurra en"],"zone":["el cuello","la oreja","la espalda","los labios","el abdomen","la pierna"]},"time":["10 seg","20 seg","30 seg","45 seg","1 min","¡Hasta que pida más!"]},"KNOW":[{"q":"¿Qué prefiero un domingo?","o":["Dormir hasta tarde","Salir a pasear","Maratón de series","Hacer deporte"]},{"q":"¿Cuál es mi comida favorita?","o":["Pizza","Sushi","Carne asada","Pasta"]},{"q":"¿Qué me pone de mal humor rápido?","o":["Tener hambre","La impuntualidad","El ruido","Que me ignoren"]},{"q":"¿Cómo me gusta celebrar mi cumpleaños?","o":["Gran fiesta","Cena especial","Escapada","Sin celebración"]},{"q":"¿Cuál es mi mayor miedo?","o":["Insectos","Las alturas o el mar","La soledad","El fracaso"]},{"q":"¿Qué superpoder elegiría?","o":["Volar","Viajar en el tiempo","Ser invisible","Leer mentes"]},{"q":"¿Cuál es mi lenguaje del amor principal?","o":["Palabras","Contacto físico","Regalos","Tiempo de calidad"]},{"q":"¿Qué haría con un día libre sorpresa?","o":["Compras","Descansar","Naturaleza","Ver amigos"]},{"q":"¿Qué tipo de película elijo?","o":["Comedia","Terror","Romance","Acción"]},{"q":"¿Cómo reacciono al estrés?","o":["Me encierro","Lo hablo","Como","Hago ejercicio"]},{"q":"¿Cuál es mi estación favorita?","o":["Primavera","Verano","Otoño","Invierno"]},{"q":"¿Qué valoro más en un regalo?","o":["Que sea caro","Que sea hecho a mano","Que sea una experiencia","Que tenga significado"]},{"q":"¿Qué mascota tendría?","o":["Perro","Gato","Peces","Ninguna"]},{"q":"¿Cuál es mi bebida preferida?","o":["Café","Vino","Gaseosa","Cóctel"]},{"q":"¿Qué me enamora más de una persona?","o":["El humor","La inteligencia","La mirada","La lealtad"]},{"q":"¿Qué viaje haría ya mismo?","o":["Europa","Caribe","Asia","Patagonia"]},{"q":"¿Cómo soy en una discusión?","o":["Explosivo/a","Frío/a","Sensible","Conciliador/a"]},{"q":"¿Qué hago primero al despertar?","o":["Ver el celular","Café","Ducharme","Cinco minutos más"]},{"q":"¿Cuál sería mi cita perfecta?","o":["Cena romántica","Algo de adrenalina","Peli y manta","Naturaleza"]},{"q":"¿Qué parte de mi cuerpo me gusta más?","o":["Mis ojos","Mi sonrisa","Mis brazos","Mis piernas"]}],"LIKELY":{"s":["¿Quién es más probable que olvide un aniversario?","¿Quién llora primero viendo una película?","¿Quién pide perdón primero después de una pelea?","¿Quién se pierde aunque use GPS?","¿Quién se come el último trozo de pizza?","¿Quién tarda más en arreglarse?","¿Quién se duerme primero en una película?","¿Quién sobreviviría más en una isla desierta?","¿Quién gasta más en cosas innecesarias?","¿Quién ronca más fuerte?","¿Quién cocina mejor?","¿Quién se ríe en el momento menos indicado?","¿Quién adoptaría 10 mascotas si pudiera?","¿Quién haría el ridículo bailando en una boda?","¿Quién es más romántico/a?","¿Quién deja todo para el último minuto?","¿Quién se haría viral en redes?","¿Quién gana siempre las discusiones?","¿Quién dice “te amo” más veces al día?","¿Quién planearía una sorpresa perfecta?"],"m":["¿Quién revisaría el celular del otro?","¿Quién coquetea más sin darse cuenta?","¿Quién es peor guardando un secreto?","¿Quién se pondría más celoso/a con un ex?","¿Quién saldría con un famoso si pudiera?","¿Quién se emborracha primero?","¿Quién propondría una aventura loca a las 3 a. m.?","¿Quién fingiría estar enfermo/a para no ir a una reunión familiar?","¿Quién se tatuaría el nombre del otro?","¿Quién mentiría sobre el precio de algo que compró?","¿Quién pediría matrimonio primero?","¿Quién guarda más secretos?","¿Quién haría una escena de celos en público?","¿Quién lloraría más en una despedida en el aeropuerto?","¿Quién se gastaría el sueldo en un viaje sorpresa?"]},"LOVE_LANG":{"P":{"name":"Palabras de afirmación","tip":"Dile lo que sientes: notas, mensajes y cumplidos sinceros le llenan el corazón."},"T":{"name":"Tiempo de calidad","tip":"Celulares fuera: atención plena, planes juntos y conversaciones largas."},"R":{"name":"Regalos","tip":"No importa el precio: un detalle pensado demuestra que piensas en esa persona."},"S":{"name":"Actos de servicio","tip":"Ayudar sin que te lo pidan: cocinar, ordenar, resolver algo pendiente."},"C":{"name":"Contacto físico","tip":"Abrazos, caricias, tomarse de la mano: la cercanía física es su idioma."}},"LOVE_LANG_Q":[[["Una nota que diga “estoy orgulloso/a de ti”","P"],["Un abrazo largo sin decir nada","C"]],[["Que me preparen el desayuno","S"],["Un regalo sorpresa","R"]],[["Una tarde entera solo nosotros","T"],["Que me digan lo especial que soy","P"]],[["Un masaje después de un día largo","C"],["Que hagan una tarea que yo odio","S"]],[["Recibir flores sin motivo","R"],["Una cena sin celulares","T"]],[["Que me elogien delante de otros","P"],["Que arreglen algo que se rompió","S"]],[["Caminar de la mano","C"],["Recibir entradas para algo que amo","R"]],[["Ver una peli abrazados con atención total","T"],["Besos y caricias espontáneas","C"]],[["Un mensaje lindo a media mañana","P"],["Un recuerdo de su viaje","R"]],[["Que me lleven a donde necesito","S"],["Una conversación profunda con café","T"]]],"NEVER":{"s":["Yo nunca he stalkeado las redes de mi pareja antes de salir.","Yo nunca me he quedado dormido/a en una cita.","Yo nunca he olvidado una fecha importante.","Yo nunca he fingido que me gustaba un regalo.","Yo nunca he usado ropa de mi pareja sin avisar.","Yo nunca he llorado viendo una película romántica.","Yo nunca he escrito un mensaje y lo he borrado antes de enviarlo.","Yo nunca he comido la comida de mi pareja a escondidas.","Yo nunca he presumido a mi pareja con mis amigos.","Yo nunca he guardado un recuerdo de nuestra primera cita.","Yo nunca he practicado una declaración frente al espejo.","Yo nunca he dicho “te quiero” por primera vez sin querer.","Yo nunca he imaginado nuestra boda.","Yo nunca he pensado nombres para nuestros hijos o mascotas en secreto.","Yo nunca he tenido celos de una mascota.","Yo nunca he dicho “ya casi llego” sin haber salido de casa.","Yo nunca he leído el horóscopo de mi pareja.","Yo nunca me he enamorado a primera vista.","Yo nunca he cantado una canción de amor pensando en mi pareja.","Yo nunca he visto una serie a escondidas sin mi pareja."],"m":["Yo nunca he mentido sobre dónde estaba.","Yo nunca he soñado con un ex estando en esta relación.","Yo nunca he revisado el celular de mi pareja.","Yo nunca he dicho algo hiriente en una pelea y me he arrepentido.","Yo nunca he hablado mal de mi pareja con amigos (aunque sea un poquito).","Yo nunca he fingido estar dormido/a para evitar una conversación.","Yo nunca he tenido una cita a ciegas.","Yo nunca he besado a alguien el mismo día que lo conocí.","Yo nunca he enviado un mensaje coqueto a la persona equivocada.","Yo nunca he tenido un crush en alguien del trabajo.","Yo nunca he coqueteado para conseguir algo gratis.","Yo nunca he inventado una excusa para no ver a mi familia política.","Yo nunca he escondido una compra a mi pareja.","Yo nunca he dado un beso en público que incomodó a alguien.","Yo nunca he dormido en el sofá después de una pelea.","Yo nunca he tenido una reconciliación épica.","Yo nunca he sentido celos de un amigo/a de mi pareja.","Yo nunca he pensado en terminar y luego me enamoré más.","Yo nunca he guardado una foto de un ex.","Yo nunca he dicho “estoy bien” cuando no lo estaba."]},"PACKS":{"risas":{"name":"Pack Risas","level":"s","price":150,"cards":["Habla como robot hasta tu próximo turno.","Haz una pasarela de modelo con lo primero que encuentres.","Imita a un famoso declarándole amor a {p}.","Cuenta un chiste malo: si {p} no se ríe, otro reto.","Haz una serenata con la canción de un comercial.","Usa un calcetín como títere y declárale tu amor a {p}.","Habla con acento de otro país hasta tu próximo turno.","Representa con mímica cómo se conocieron.","Haz 15 segundos de baile robot.","Deja que {p} te peine o maquille en 1 minuto."]},"atrevido":{"name":"Pack Atrevido","level":"m","price":250,"cards":["Lame una gota de miel o azúcar del dedo de {p}.","Quítate los calcetines de la forma más sexy posible.","Susúrrale a {p} lo que quieres hacer mañana al despertar.","Besa a {p} sin usar las manos durante 20 segundos.","Intercambien una prenda de ropa ahora mismo.","Dibuja un corazón con labial o marcador en la piel de {p}.","Abraza a {p} por la espalda y no le sueltes hasta tu próximo turno.","Pon una canción sexy y haz playback mirando fijamente a {p}.","Acaricia el cabello de {p} mientras le cuentas tu fantasía romántica.","Dale a {p} 5 besos lentos en lugares diferentes."]}},"PENALTY":{"s":["Dale un masaje de 1 minuto al ganador/a.","Prepara la próxima bebida o snack.","Haz una declaración de amor dramática.","Cumple un pequeño deseo del ganador/a.","Dale 10 besos donde el ganador/a diga (apto todo público).","Baila 15 segundos sin música."],"m":["Quítate un accesorio.","Dale un beso de 15 segundos al ganador/a.","Masaje de espalda de 2 minutos.","Susúrrale algo atrevido al ganador/a.","El ganador/a elige dónde le besas.","Siéntate en sus piernas hasta la próxima ronda."]},"RANKS":[[1,"Chispa",""],[3,"Flechazo",""],[5,"Enamorados",""],[8,"Cómplices",""],[12,"Inseparables",""],[16,"Almas gemelas",""],[20,"Leyenda del amor",""]],"SECRET":{"s":["Logra que {p} diga “te amo” sin pedírselo.","Haz que {p} te dé un beso en la mano.","Toma una foto de {p} sin que se dé cuenta.","Usa la palabra “pingüino” 3 veces en la conversación sin que sospeche.","Consigue que {p} te prepare algo de tomar.","Haz que {p} cante una canción contigo.","Logra que {p} te cuente un recuerdo de su infancia.","Consigue un abrazo de más de 10 segundos.","Haz que {p} se ría 5 veces en la próxima hora.","Logra que {p} te haga un cumplido sobre tu ropa.","Haz que {p} diga tu nombre completo.","Consigue que {p} proponga el próximo plan juntos.","Logra que {p} te dé un beso en la frente.","Haz que {p} mencione una comida que le encanta.","Consigue que {p} te tome de la mano en público."],"m":["Consigue que {p} te bese el cuello antes de que termine el día.","Logra que {p} te diga qué parte de tu cuerpo le gusta más.","Toca la pierna de {p} bajo la mesa 3 veces sin que nadie lo note.","Haz que {p} te mire fijamente 10 segundos.","Consigue que {p} te dé un masaje sin pedirlo directamente.","Logra que {p} te envíe un mensaje coqueto hoy.","Haz que {p} se sonroje.","Consigue que {p} te susurre algo al oído.","Logra que {p} baile contigo pegados.","Haz que {p} te diga un secreto."]},"THIS_THAT":{"s":[["Playa","Montaña"],["Café","Té"],["Amanecer","Noche"],["Perros","Gatos"],["Pizza","Sushi"],["Cine","Serie en casa"],["Viajar","Casa acogedora"],["Fiesta","Plan tranquilo"],["Libro","Videojuego"],["Dulce","Salado"],["Verano","Invierno"],["Karaoke","Baile"],["Carta","Regalo"],["Tacos","Hamburguesa"],["Road trip","Avión"],["Lluvia","Sol"],["Terror","Comedia"],["Camping","Hotel"],["Fotos","Videos"],["Postre","Entrada"],["Fiesta sorpresa","Cena íntima"],["Música","Podcast"],["Vino","Cerveza"],["Puzzle","Cartas"]],"m":[["Mensajes","Llamadas"],["Boda grande","Boda íntima"],["Dormir abrazados","Cada uno su espacio"],["Hablar al instante","Esperar a calmarse"],["Celos","Indiferencia"],["Beso en público","Beso en privado"],["Vivir en la ciudad","Vivir en el campo"],["Hijos pronto","Viajar primero"],["Ahorrar","Disfrutar"],["Sorpresas","Planes acordados"],["Abrazo","Beso"],["Contraseñas compartidas","Privacidad"]]},"TRIVIA":[{"q":"¿Qué hormona es conocida como “la hormona del amor”?","o":["Adrenalina","Oxitocina","Insulina","Melatonina"],"a":1,"f":"La oxitocina se libera con abrazos, besos y caricias y fortalece el vínculo."},{"q":"¿Qué día se celebra San Valentín?","o":["14 de febrero","14 de marzo","1 de febrero","24 de junio"],"a":0,"f":"En varios países de Latinoamérica se llama Día del Amor y la Amistad."},{"q":"¿Quién escribió “Romeo y Julieta”?","o":["Cervantes","Shakespeare","Neruda","Dante"],"a":1,"f":"William Shakespeare la escribió a finales del siglo XVI."},{"q":"¿En qué ciudad italiana transcurre “Romeo y Julieta”?","o":["Roma","Venecia","Verona","Florencia"],"a":2,"f":"En Verona existe la famosa “Casa de Julieta” con su balcón."},{"q":"¿Qué dios romano dispara flechas de amor?","o":["Marte","Apolo","Cupido","Baco"],"a":2,"f":"Su equivalente griego es Eros."},{"q":"¿Quién es la diosa griega del amor?","o":["Atenea","Hera","Afrodita","Artemisa"],"a":2,"f":"Su equivalente romana es Venus."},{"q":"Las bodas de plata celebran…","o":["10 años","25 años","40 años","50 años"],"a":1,"f":"Las bodas de oro son a los 50 años."},{"q":"Las bodas de oro celebran…","o":["25 años","30 años","50 años","75 años"],"a":2,"f":"¡Medio siglo juntos!"},{"q":"¿Qué monumento se construyó en memoria de una esposa amada?","o":["Coliseo","Taj Mahal","Torre Eiffel","Machu Picchu"],"a":1,"f":"El emperador Shah Jahan lo mandó construir en memoria de Mumtaz Mahal."},{"q":"¿Qué ciudad es conocida como “la ciudad del amor”?","o":["París","Lisboa","Praga","Buenos Aires"],"a":0,"f":"Paseos por el Sena y la Torre Eiffel la hicieron famosa."},{"q":"¿En qué dedo se usa tradicionalmente el anillo de compromiso?","o":["Índice","Medio","Anular","Meñique"],"a":2,"f":"Antiguamente se creía que una vena iba directo al corazón: la “vena amoris”."},{"q":"¿Qué significa “XOXO”?","o":["Jajaja","Besos y abrazos","Te extraño","Hasta luego"],"a":1,"f":"La X representa besos y la O abrazos."},{"q":"Según Gary Chapman, ¿cuántos lenguajes del amor existen?","o":["3","4","5","7"],"a":2,"f":"Palabras, tiempo, regalos, servicio y contacto físico. ¡Haz el test en la app!"},{"q":"¿Qué neurotransmisor produce euforia al enamorarse?","o":["Dopamina","Cortisol","Histamina","Glucosa"],"a":0,"f":"La dopamina activa el sistema de recompensa del cerebro."},{"q":"¿En qué película se dice “Siempre tendremos París”?","o":["Titanic","Casablanca","La La Land","Notting Hill"],"a":1,"f":"Clásico de 1942 con Humphrey Bogart e Ingrid Bergman."},{"q":"¿Qué película tiene la famosa escena del torno de alfarero?","o":["Ghost","Dirty Dancing","Pretty Woman","Diario de una pasión"],"a":0,"f":"“Ghost, la sombra del amor” (1990)."},{"q":"¿Cómo se llama el personaje de Leonardo DiCaprio en Titanic?","o":["Jack Dawson","Cal Hockley","Noah Calhoun","Jay Gatsby"],"a":0,"f":"Y sí: en esa tabla cabían los dos… o eso dicen."},{"q":"¿Qué es la filofobia?","o":["Miedo a las arañas","Miedo a enamorarse","Amor por los libros","Miedo a la soledad"],"a":1,"f":"Es el miedo intenso a enamorarse o a crear vínculos."},{"q":"¿Qué significa en francés “coup de foudre”?","o":["Beso francés","Amor a primera vista","Corazón roto","Cita romántica"],"a":1,"f":"Literalmente: “golpe de rayo”."},{"q":"Las bodas de cristal celebran…","o":["5 años","10 años","15 años","20 años"],"a":2,"f":"El cristal simboliza la transparencia de la relación."},{"q":"El color de rosa que simboliza amor apasionado es…","o":["Blanca","Amarilla","Roja","Rosada"],"a":2,"f":"La amarilla suele asociarse a la amistad."},{"q":"¿Qué poeta chileno escribió “Veinte poemas de amor y una canción desesperada”?","o":["Gabriela Mistral","Pablo Neruda","Vicente Huidobro","Nicanor Parra"],"a":1,"f":"Lo publicó con solo 19 años."},{"q":"¿Cuál es el santo patrón de los enamorados?","o":["San Antonio","San Valentín","San Pedro","San José"],"a":1,"f":"En algunos países, San Antonio es el santo de las solteras que buscan pareja."},{"q":"¿Cuál es una de las claves de las parejas duraderas según los psicólogos?","o":["Nunca discutir","Pensar igual en todo","Reparar después de los conflictos","Pasar 24 h juntos"],"a":2,"f":"Los estudios de John Gottman destacan los “intentos de reparación”."},{"q":"En el gesto de “te amo” en lengua de señas (ILY), ¿qué dedos se extienden?","o":["Índice y medio","Pulgar, índice y meñique","Solo el meñique","Todos"],"a":1,"f":"Combina las letras I, L e Y del alfabeto manual estadounidense."}],"TRUTHS":{"s":["¿Qué fue lo primero que pensaste de {p} cuando se conocieron?","¿Cuál es tu recuerdo favorito juntos?","¿Qué canción te recuerda a {p}?","¿Qué hábito de {p} te parece adorable en secreto?","¿En qué momento supiste que {p} te gustaba de verdad?","¿Cuál ha sido la cita más divertida que han tenido?","¿Qué es lo que más admiras de {p}?","¿Qué apodo para {p} nunca te atreviste a decir en voz alta?","Si pudieran viajar mañana a cualquier lugar, ¿a dónde irías con {p}?","¿Qué cosa pequeña hace {p} que te alegra el día?","¿Alguna vez sentiste celos sin decirlo? Cuéntalo.","¿Qué película verías mil veces con {p}?","¿Cuál fue el primer mensaje de {p} que te hizo sonreír como tonto/a?","¿Qué tradición te gustaría crear juntos?","Del 1 al 10, ¿qué tan romántico/a te consideras? Justifica.","¿Qué parte de tu vida mejoró desde que estás con {p}?","¿Cuál es el regalo más especial que te ha dado {p}?","¿Qué sueño te gustaría cumplir junto a {p} este año?","¿Qué te dio más nervios en su primera cita?","¿Qué hace {p} mejor que nadie en el mundo?","¿Cuál es la foto juntos que más te gusta y por qué?","¿Qué cosa de tu infancia nunca le has contado a {p}?"],"m":["¿Qué es lo que más te cuesta decirle a {p}?","¿Cuál ha sido su peor discusión y qué aprendiste de ella?","¿Hay algo que te gustaría que {p} hiciera más seguido?","¿Qué secreto pequeño nunca le has contado a {p}?","¿Alguna vez revisaste las redes de {p} buscando algo? ¿Qué encontraste?","¿Qué crees que piensa tu familia de {p}, sinceramente?","¿Qué miedo tienes sobre el futuro de la relación?","¿Qué parte de tu cuerpo te gusta que {p} mire?","¿Con qué famoso/a le darías “permiso” a {p}?","¿Qué fue lo más atrevido que hiciste para conquistar a {p}?","¿Cuál es tu mayor inseguridad en pareja?","¿Cuándo fue la última vez que le dijiste una mentira piadosa a {p}?","¿Qué ex te dejó una lección que aplicas hoy?","Si pudieras cambiar UNA sola cosa de {p}, ¿cuál sería?","¿Cuál fue tu primera impresión física de {p}, con detalle?","¿Qué te gustaría que {p} te dijera más seguido?","¿Qué fantasía romántica (no sexual) tienes pendiente?","Si escribieras un libro de su historia, ¿cómo se llamaría?","¿Qué es lo más celoso/a que te has sentido en esta relación?","¿Qué prenda de {p} te parece irresistible?","¿Qué pensaste la primera vez que se besaron?","¿Qué harías si {p} te propusiera mudarse a otro país mañana?"]},"WHEEL":{"s":["Beso","Abrazo","Cumplido","Masaje 1 min","Baile lento","Pregunta","Comodín","Tú eliges"],"m":["Beso en el cuello","Susurro al oído","Masaje 2 min","Mordisco suave","Baile sensual","Hielo","Venda","Tú mandas 1 min"]}},"X":{"CHARLA":["¿Qué es algo que te hizo sonreír esta semana y no me contaste?","Si pudiéramos mudarnos a cualquier ciudad por un año, ¿cuál sería?","¿Qué tradición de tu familia te gustaría que tuviéramos?","¿Cuál es el mejor consejo de pareja que has escuchado?","¿Qué canción pondrías en la película de nuestra vida?","¿Qué cosa nueva te gustaría aprender este año?","¿Qué te gustaría que hiciéramos más seguido?","¿En qué momento te sentiste más orgulloso/a de nosotros?","¿Cómo sería tu domingo perfecto conmigo?","¿Qué hábito mío te parece más tierno?","¿Qué te hace sentir en casa?","¿Qué sueño tenías de niño/a que todavía te gustaría cumplir?","¿Cuál es tu recuerdo favorito de nuestras primeras citas?","¿Qué tres palabras nos describen como pareja?","Si tuviéramos un día libre mañana, ¿qué haríamos?","¿Qué es lo más valiente que has hecho por amor?","¿Qué te gustaría que supiera sobre cómo te sientes últimamente?","¿Qué lugar te recuerda a mí?","¿Cuál ha sido nuestro mayor aprendizaje juntos?","Si escribieras una carta para nosotros en diez años, ¿qué dirías?","¿Qué cosa pequeña puedo hacer mañana para alegrarte el día?","¿Qué es lo más divertido que nos ha pasado juntos?","¿Qué opinas que hacemos muy bien como equipo?","¿Qué meta te gustaría que cumpliéramos este año?","¿Qué te gustaría celebrar que nunca celebramos?","¿Qué película te hizo creer en el amor?","¿Qué es lo primero que notaste de mí?","¿Qué te da paz cuando estás estresado/a?","¿Qué viaje haríamos si el dinero no importara?","¿Qué recuerdo de tu infancia te gustaría revivir conmigo?"],"COMPLETE":{"s":["Me enamoré de ti cuando…","Lo que más me hace reír de ti es…","Nuestro mejor viaje fue…","Si fueras una comida serías…","Lo primero que pensé de ti fue…","Me encanta cuando tú…","Nuestra canción debería ser…","Un día perfecto contigo sería…","Algo que nunca te dije es…","Me siento orgulloso/a de ti porque…","Si fuéramos una película seríamos…","Tu superpoder secreto es…","Cuando te veo dormir pienso…","Lo más tierno que has hecho fue…","Contigo aprendí que…"],"m":["Lo que más me atrae de ti es…","Me pongo celoso/a cuando…","Me encantaría que me sorprendieras con…","La ropa que más me gusta que uses es…","Un beso perfecto sería…","Me derrito cuando me dices…","Me gustaría que esta noche…","La primera vez que te besé sentí…","Algo que me gustaría probar contigo es…","Mi lugar favorito de tu cuerpo es…"]},"DAILY":{"s":["Hoy, díganse “gracias” por algo concreto antes de dormir.","Envíense una foto de algo que les recuerde al otro.","Cocinen juntos la cena, aunque sea algo sencillo.","Cinco minutos de abrazo sin hablar, sin celular.","Escriban en un papel tres recuerdos felices juntos y compárenlos.","Elijan una canción del día y bailen al menos una vez.","Hagan un cumplido sincero cada uno, mirándose a los ojos.","Caminen juntos al menos 15 minutos.","Pregúntense: ¿qué necesitas de mí esta semana?","Preparen el desayuno del otro mañana. Hoy compren lo que falte.","Vean fotos de su primer año juntos.","Cuéntense un chiste malo cada uno. Prohibido no reírse.","Hagan una lista de 10 cosas que les gustan del otro.","Planeen la próxima cita con fecha y hora.","Apaguen las pantallas una hora antes de dormir."],"m":["Besos en el cuello cada vez que se crucen en casa.","Mensajes coquetos durante el día: al menos tres cada uno.","Masaje de espalda de 5 minutos para cada uno.","Elijan la ropa interior del otro para mañana.","Una ducha juntos, sin prisa.","Bailen pegados una canción lenta con las luces bajas.","Duerman sin pijama esta noche.","Susúrrense al oído lo que más les gusta del otro.","Una cita en casa con vestimenta elegante.","Besos de 10 segundos al saludarse y al despedirse."]},"HEAT":{"m":["Un fin de semana sorpresa solo nosotros dos.","Bañarnos juntos con velas y música.","Una sesión de masajes por turnos.","Bailar pegados en la cocina.","Mandarnos mensajes coquetos todo el día.","Una cita a ciegas con venda en los ojos.","Besarnos bajo la lluvia.","Una noche de hotel en nuestra ciudad.","Dormir desnudos abrazados.","Una sesión de fotos sensual.","Ver una película romántica y no terminarla.","Darnos un baño de espuma con champaña."]},"KNOW_EXTRA":[{"q":"¿Qué hago cuando estoy aburrido/a?","o":["Veo videos","Como algo","Duermo","Escribo a alguien"]},{"q":"¿Qué me da más vergüenza?","o":["Hablar en público","Bailar","Cantar","Llorar delante de otros"]},{"q":"¿Cuál sería mi trabajo soñado?","o":["Artista","Viajero/a","Empresario/a","Ayudar a otros"]},{"q":"¿Qué hago primero al llegar a casa?","o":["Quitarme los zapatos","Comer algo","Tirarme en el sofá","Ducharme"]},{"q":"¿Qué tipo de música escucho más?","o":["Reguetón o urbano","Pop","Rock","Baladas"]},{"q":"¿Cómo prefiero que me pidan perdón?","o":["Con palabras","Con un abrazo","Con un detalle","Con hechos"]},{"q":"¿Qué haría con un millón de dólares?","o":["Viajar","Comprar una casa","Invertir","Regalar a mi familia"]},{"q":"¿Qué me pone más nervioso/a?","o":["Las entrevistas","Los aviones","Conocer gente","Llegar tarde"]},{"q":"¿Qué prefiero para cenar un viernes?","o":["Pizza","Hamburguesa","Sushi","Algo casero"]},{"q":"¿Cuál es mi forma favorita de relajarme?","o":["Un baño largo","Una serie","Salir a caminar","Dormir"]}],"MINI":["Mándale un audio de 10 segundos diciendo por qué te gusta.","Cocinen algo juntos sin usar receta.","Hagan una foto recreando su primera foto juntos.","Den un paseo de 20 minutos sin celular.","Escribe tres cosas que admiras de tu pareja en un papel y escóndelo.","Bailen una canción completa en la cocina.","Desayunen juntos antes de las 9 este fin de semana.","Hagan una lista de 5 lugares a los que quieren ir.","Abrazo de 20 segundos al llegar a casa. Hoy y mañana.","Elijan una serie nueva y vean solo el primer capítulo.","Cambien de lado de la cama por una noche.","Prepárale su bebida favorita sin que lo pida.","Hagan una playlist compartida con 10 canciones cada uno.","Envía un mensaje de amor a media mañana, sin motivo.","Lean en voz alta un capítulo de un libro, por turnos.","Planten una semilla y pónganle nombre.","Cuéntense un miedo que nunca han dicho en voz alta.","Hagan una cena con lo que quede en la nevera.","Paseo nocturno para mirar las luces de la ciudad.","Masaje de manos de 3 minutos para cada uno.","Tómense una foto en blanco y negro, muy de película.","Hagan un “día del sí”: proponer y aceptar sin discutir.","Escribe una nota y pégala en el espejo del baño.","Retense a 10 flexiones o sentadillas: el que pierde lava los platos.","Inventen un saludo secreto solo de ustedes.","Vean el atardecer juntos aunque sea desde la ventana.","Elijan un postre que nunca hayan probado y compártanlo.","Hagan una videollamada aunque estén en la misma casa (solo por risas).","Organicen un rincón de la casa juntos en 15 minutos.","Cuéntense el mejor momento de su semana.","Hoy, cada beso tiene que durar al menos 5 segundos.","Duerman abrazados toda la noche (o lo que aguanten).","Prepárense un baño o ducha caliente con velas.","Elijan la ropa del otro para mañana.","Hagan un brindis por algo pequeño que salió bien hoy.","Escuchen la canción de su primera cita con los ojos cerrados."],"PULL_QUOTES":["Amar no es mirarse el uno al otro; es mirar juntos en la misma dirección.","Las parejas que juegan juntas se ríen juntas, y las que se ríen juntas se quedan.","El romance no está en los grandes gestos: está en la atención de todos los días."],"QUIPS":{"wait":["{a} ya eligió sin dudar… {b}, ¿lo estás pensando demasiado?","{a} respondió en tiempo récord. Presión total para {b}.","{b}, piensa bien: {a} ya dejó su respuesta guardada.","El reloj corre, {b}. {a} está mirando el techo de lo tranquilo/a que está.","{a} ya votó. {b}, ¿vas a seguir tu corazón o tu instinto?","Dicen que la primera respuesta es la correcta, {b}. {a} ya la dio."],"diff":["¿Cómo vas a elegir eso, {a}, si {b} no piensa lo mismo?","Houston, tenemos un problema: {a} y {b} no se pusieron de acuerdo.","{a} dice una cosa, {b} dice otra. Esta noche hay tema de conversación.","Polos opuestos… pero dicen que se atraen.","Alguien no estaba prestando atención en las citas. ¿Verdad, {a}?","{b}, ¿estás seguro/a de que conoces a {a}?","Esta respuesta va directo al buzón de “lo hablamos después”.","Nadie gana discutiendo… pero esto merece una explicación."],"same":["Telepatía nivel experto.","Mismo cerebro, dos cuerpos.","{a} y {b}: sincronizados como el wifi de casa.","¡Coincidencia total! Alguien choque esos cinco.","Esto ya parece ensayado.","Si siguen así, van a terminar hablando al mismo tiempo.","Respuesta idéntica. El amor también es estadística."],"streakSame":["Van {n} coincidencias seguidas. ¿Se pasaron las respuestas por debajo de la mesa?","{n} seguidas iguales. Sospechoso… y adorable."],"streakDiff":["{n} diferencias seguidas. Esto se está poniendo interesante.","{n} seguidas sin coincidir. Respiren hondo y sigan."],"guessOk":["{b} te conoce mejor que tu propio celular, {a}.","¡Bingo! {b} sí prestaba atención.","Acierto limpio. {b} suma puntos de pareja."],"guessBad":["{b}, ¿con quién has estado viviendo todo este tiempo?","Fallo. {a} espera una explicación… y un beso de disculpa.","{b} necesita repasar la materia “{a}” urgentemente."]},"RANKS":[[1,"Chispa"],[3,"Flechazo"],[5,"Enamorados"],[8,"Cómplices"],[12,"Inseparables"],[16,"Almas gemelas"],[20,"Leyenda del amor"]],"RITUAL":[["Luz","Velas o una lámpara cálida. Nada de luz blanca."],["Música","Una lista suave a volumen bajo, que acompañe sin interrumpir."],["Aroma","Una vela perfumada, incienso o simplemente sábanas limpias."],["Pantallas","Celulares en otra habitación o boca abajo, en silencio."],["Algo rico","Una copa, un té o un postre para compartir."],["Un juego","Empiecen en nivel suave. Suban solo si los dos quieren."]],"SURPRISE_INTRO":["La suerte eligió por ustedes","Hoy toca esto","Plan sorpresa","El destino habló"],"THIS_THAT_EXTRA":[["Netflix","Salir a bailar"],["Desayuno","Cena"],["Ciudad","Pueblo"],["Lluvia de estrellas","Fuegos artificiales"],["Escribir","Llamar"],["Abrazo largo","Beso corto"],["Planificar","Improvisar"],["Mar","Piscina"],["Helado","Chocolate caliente"],["Mañana libre","Noche libre"]],"TIPS":[{"t":"La regla de los veinte minutos","b":"Antes de cualquier plan, regálense veinte minutos de conversación sin pantallas. Pregunten algo que no sea “¿cómo te fue?”: pregunten qué fue lo mejor del día y por qué."},{"t":"La luz lo cambia todo","b":"Apaguen la luz del techo. Una lámpara baja, velas o luces cálidas convierten la sala más común en un lugar íntimo. El cerebro asocia la luz cálida con descanso y cercanía."},{"t":"Cocinar es jugar","b":"Elijan una receta que ninguno haya hecho. Repártanse tareas, prueben, equivóquense. Lo importante no es el plato: es reírse del resultado juntos."},{"t":"El juego antes del juego","b":"Empiecen la noche con un juego suave y suban de nivel solo si los dos quieren. Las mejores noches se construyen poco a poco, nunca con prisa."},{"t":"La pregunta del año","b":"Una vez al mes, pregúntense: “¿Qué quieres que recordemos de este año?”. Anoten la respuesta. A fin de año, léanlas juntos."},{"t":"Escuchar sin arreglar","b":"Cuando tu pareja cuente algo difícil, pregunta primero: “¿Quieres que te escuche o que te ayude a resolverlo?”. Esa pregunta evita la mitad de las discusiones."},{"t":"La música marca el ritmo","b":"Armen una lista de canciones para la noche en tres partes: algo alegre para cenar, algo suave para conversar y algo lento para el final."},{"t":"Rituales pequeños, efectos grandes","b":"Un beso al salir, un mensaje a media tarde, un abrazo al llegar. Los rituales diarios pesan más que un gran gesto una vez al año."},{"t":"Sorprender sin gastar","b":"Una nota en el espejo, la cama hecha, el café servido. La sorpresa no se mide en dinero, se mide en atención."},{"t":"Cerrar el día en paz","b":"No se vayan a dormir enojados si pueden evitarlo. Si no hay solución esa noche, acuerden hablarlo mañana y dense un abrazo de todos modos."}],"TWO_TRUTHS":["tu infancia","tus primeros trabajos","tus viajes","tus amistades del colegio","cosas que te dan miedo","comidas que odias o amas","tu primera cita con alguien","cosas que hiciste por amor","tus talentos ocultos","momentos vergonzosos","tu familia","deportes o hobbies","cosas que te hacen llorar","secretos de adolescencia","tu primer celular o computadora","sueños que tuviste","cosas que rompiste sin querer","lugares donde viviste","premios o logros","manías que nadie conoce"]}}$qc$::jsonb, now()),
  ('x', $qc${"B":{"BOMB":{"x":["Di 3 posiciones que te gustan.","Nombra 3 lugares donde te gustaría hacerlo.","Di 3 fantasías en una palabra cada una.","Nombra 3 partes de su cuerpo que quieres besar ahora.","Di 3 juguetes o accesorios que probarías.","Nombra 3 prendas de lencería.","Di 3 palabras sucias (en voz baja).","Nombra 3 cosas que te excitan.","Di 3 roles que te gustaría interpretar.","Nombra 3 sabores para usar en la intimidad.","Di 3 cosas que le harías con una venda.","Nombra 3 horarios perfectos para un rapidito."]},"DARES":{"x":["Quítale una prenda a {p} usando solo los dientes.","Quítate una prenda (tú eliges cuál).","Venda los ojos de {p} y bésale en 3 lugares: debe adivinar dónde.","Dale a {p} un masaje con aceite en la zona que elija, 2 minutos.","Hazle a {p} un baile privado de 1 minuto.","Recorre con tus labios desde el cuello hasta el ombligo de {p}.","Usa un hielo en el cuerpo de {p} donde quieras, 30 segundos.","Describe al oído, con detalle, lo que le harás a {p} esta noche.","Besa a {p} en su zona favorita durante 20 segundos.","Deja que {p} te ate las manos (suave) hasta tu próximo turno.","Imita tu gemido más sexy.","{p} elige una posición: quédense así 30 segundos (con ropa… por ahora).","Toca a {p} solo con los labios durante 1 minuto.","Pon una canción y quítate ropa al ritmo hasta que termine el coro.","{p} elige una parte de tu cuerpo para besar hasta que diga basta.","Pon crema batida, chocolate o miel en el cuerpo de {p}… y límpialo con tu boca.","Muéstrale a {p} cómo te gusta que te toquen, guiando su mano.","Un minuto de besos sin usar las manos.","Escribe a {p} un mensaje subido de tono con tu fantasía y léelo en voz alta.","Quédate en ropa interior hasta el final del juego.","H|Desnuda a {p} lentamente, prenda por prenda, besando cada parte que descubras.","H|Besa el interior de los muslos de {p} durante 20 segundos.","H|Dale a {p} un masaje de espalda… y baja hasta donde te deje.","M|Hazle a {p} un striptease de 1 minuto.","M|Siéntate sobre {p} y muévete al ritmo de la música 30 segundos.","M|Besa el abdomen de {p} bajando lentamente hasta su cintura."]},"DATES":[{"id":83,"cat":"picante","t":"Noche de lencería","d":"Cada uno elige algo para el otro."},{"id":84,"cat":"picante","t":"Masaje con aceites","d":"Una hora completa, sin prisa."},{"id":85,"cat":"picante","t":"Baño de espuma con velas","d":"Música suave y algo para brindar."},{"id":86,"cat":"picante","t":"Juego de rol","d":"Elijan personajes y escenario."},{"id":87,"cat":"picante","t":"Hotel temático","d":"Jacuzzi incluido."},{"id":88,"cat":"picante","t":"Strip póker","d":"Las cartas deciden."},{"id":89,"cat":"picante","t":"Cita a ciegas… con venda","d":"Uno guía, el otro solo siente."},{"id":90,"cat":"picante","t":"Sexting todo el día","d":"Calienten la noche desde temprano."},{"id":91,"cat":"picante","t":"Ducha juntos","d":"Sin prisa, solo ustedes."},{"id":92,"cat":"picante","t":"Noche de fantasías","d":"Cada uno escribe 3 y sortean una."},{"id":93,"cat":"picante","t":"Cena afrodisíaca","d":"Ostras, chocolate, fresas y un toque picante."},{"id":94,"cat":"picante","t":"Tienda erótica juntos","d":"Elijan un juguete nuevo."},{"id":95,"cat":"picante","t":"Baile privado","d":"Uno organiza el show, el otro disfruta."},{"id":96,"cat":"picante","t":"Hielo y fuego","d":"Velas de masaje y cubos de hielo."},{"id":97,"cat":"picante","t":"Desconocidos en el bar","d":"Lleguen por separado y conquístense."},{"id":98,"cat":"picante","t":"Maratón de besos","d":"30 minutos solo de besos… si aguantan."},{"id":99,"cat":"picante","t":"Fin de semana sin ropa","d":"En casa, cortinas cerradas."},{"id":100,"cat":"picante","t":"Sesión boudoir","d":"Fotos sensuales solo para ustedes."}],"DECK_HER":{"x":["Hazle un striptease al ritmo de la canción que él elija.","Siéntate sobre él y muévete lento durante una canción.","Recorre con tu lengua su cuello hasta el pecho.","Quítale el cinturón y los pantalones lentamente.","Véndale los ojos y decide tú qué pasa los próximos 2 minutos.","Besa su abdomen bajando hasta donde te atrevas.","Ponte la prenda que más le gusta y modela para él.","Toma el control: él no puede usar las manos hasta el próximo turno.","Guía su mano y muéstrale cómo te gusta que te toque.","Siéntate frente a él y bésale sin parar durante 1 minuto.","Pon chocolate o miel en su cuerpo… y límpialo con tu boca.","Susúrrale al oído el sonido que harás esta noche."]},"DECK_HIM":{"x":["Desvístela despacio, besando cada parte que descubras.","Véndale los ojos y recorre su cuerpo con tus labios durante 1 minuto.","Dale un masaje con aceite de cuerpo completo, sin prisa.","Besa el interior de sus muslos durante 30 segundos.","Dile al oído, con detalle, cómo vas a terminar la noche.","Usa un hielo por su cuello, pecho y abdomen.","Ella elige una posición: complácela hasta el próximo turno.","Quítale la ropa interior sin usar las manos.","Dedica 2 minutos solo a su placer: ella guía, tú obedeces.","Átale las manos suavemente (con su permiso) y bésala hasta que pida más.","Hazle un striptease de 1 minuto. Sí, tú.","Susúrrale tres fantasías y deja que elija una para esta noche."]},"DEEP":{"pasion":{"name":"Pasión","level":"x","q":["¿Qué es lo que más te excita de mí?","¿Cuál es la fantasía que nunca me has contado?","¿Qué recuerdo íntimo nuestro repites en tu mente?","¿Qué te gustaría que hiciera diferente en la cama?","¿Qué lugar de la casa aún no hemos “estrenado”?","¿Qué ropa interior mía es tu favorita?","¿Qué palabra te gustaría que te dijera al oído en el momento?","¿Qué juguete o accesorio te da curiosidad?","¿Prefieres la mañana o la noche para la pasión? ¿Por qué?","¿Qué es lo más atrevido que harías conmigo este mes?"]}},"DICE":{"x":{"act":["Lame","Besa","Muerde suave","Acaricia","Masajea con aceite","Tú eliges qué hacer en"],"zone":["el pecho","los muslos","el abdomen","el cuello","los glúteos","donde quieras"]}},"LIKELY":{"x":["¿Quién inicia más la intimidad?","¿Quién tiene las fantasías más atrevidas?","¿Quién lo haría en un lugar público?","¿Quién es más ruidoso/a en la cama?","¿Quién compraría un juguete sexual primero?","¿Quién propondría un juego de rol?","¿Quién aguanta menos sin tocar al otro?","¿Quién enviaría una foto atrevida en horario de trabajo?","¿Quién se rinde primero ante un beso en el cuello?","¿Quién haría el mejor striptease?","¿Quién tiene más resistencia?","¿Quién prefiere la luz encendida?","¿Quién se despierta con ganas más seguido?","¿Quién usaría esposas primero?","¿Quién dejaría un chupetón visible “sin querer”?"]},"NEVER":{"x":["Yo nunca lo he hecho en un lugar público.","Yo nunca he enviado fotos atrevidas.","Yo nunca he usado un juguete sexual.","Yo nunca he tenido una fantasía con alguien famoso.","Yo nunca lo he hecho en un auto.","Yo nunca he usado esposas o vendas.","Yo nunca he hecho un striptease.","Yo nunca he sido interrumpido/a en pleno acto.","Yo nunca he hecho sexting en horario laboral.","Yo nunca he visto contenido para adultos con mi pareja.","Yo nunca he hecho un juego de rol en la cama.","Yo nunca lo he hecho más de 3 veces en un día.","Yo nunca he tenido un “rapidito” con gente cerca.","Yo nunca he dejado un chupetón visible.","Yo nunca lo he hecho en la ducha.","Yo nunca he usado comida en la intimidad.","Yo nunca he dormido completamente desnudo/a.","Yo nunca he fingido un orgasmo.","Yo nunca he pensado en mi pareja “de esa forma” en el trabajo.","Yo nunca lo he hecho al aire libre."]},"PACKS":{"fuego":{"name":"Pack Fuego","level":"x","price":400,"cards":["Juega a “frío o caliente” guiando las manos de {p} por tu cuerpo.","Cubre los ojos de {p}: debe adivinar qué parte de tu cuerpo está tocando.","Durante 2 minutos solo puedes decir “más” o “ahí”.","Elige una habitación de la casa: ahí será la próxima ronda.","Deja una marca de labial donde nadie más la verá.","Báñense juntos (o prométanlo para hoy, sin excusas).","Describe tu sueño erótico más reciente con detalles.","Excita a {p} solo con palabras, sin tocar, durante 1 minuto.","{p} elige una fantasía: tienes que cumplirla esta semana.","Dale a {p} un beso largo en el lugar que más le guste."]},"fantasias":{"name":"Pack Fantasías","level":"x","price":500,"cards":["Rol: jefe/a y empleado/a después de hora. 5 minutos de improvisación.","Rol: desconocidos en un bar. Conquista a {p} como si fuera la primera vez.","Rol: masajista y cliente VIP. Tú das el masaje.","Rol: doctor/a en una consulta muy “detallada”.","Rol: profesor/a particular muy estricto/a.","Rol: fotógrafo/a y modelo en una sesión privada.","Rol: piloto y azafata/o en un vuelo nocturno.","Rol: vecinos que piden una taza de azúcar… y algo más.","Rol: realeza y su guardaespaldas.","Rol: ladrón/a que se cuela en la habitación de {p}."]}},"PENALTY":{"x":["Quítate una prenda.","El ganador/a elige una posición para esta noche.","Besa al ganador/a donde te indique durante 20 segundos.","Masaje con aceite al ganador/a, 3 minutos.","Obedece al ganador/a durante 2 minutos.","Haz un baile privado de 30 segundos."]},"SECRET":{"x":["Consigue que {p} te quite una prenda antes de medianoche.","Logra que {p} te diga una fantasía sin que preguntes directamente.","Haz que {p} inicie un beso apasionado.","Consigue que {p} te proponga ducharse juntos.","Logra que {p} te envíe una foto atrevida.","Haz que {p} te susurre lo que quiere hacerte.","Consigue que {p} te muerda suavemente.","Logra que {p} te pida que no pares.","Haz que {p} te lleve de la mano al dormitorio.","Consigue una marca de beso donde no se vea."]},"THIS_THAT":{"x":[["Luz encendida","Luz apagada"],["Mañana","Noche"],["Lento","Intenso"],["Cama","Ducha"],["Dominar","Ser dominado/a"],["Lencería negra","Lencería roja"],["Venda","Esposas"],["Chocolate","Miel"],["Silencio","Palabras sucias"],["Hielo","Cera tibia"],["Juego de rol","Romántico"],["En casa","Hotel"]]},"TRUTHS":{"x":["¿Cuál es tu fantasía más secreta con {p}?","¿Qué parte del cuerpo de {p} te vuelve loco/a?","¿Cuál ha sido su mejor noche juntos y por qué?","¿En qué lugar prohibido te gustaría hacerlo con {p}?","¿Qué es algo nuevo que te gustaría probar en la cama?","¿Prefieres lento y romántico o intenso y salvaje? Explica con detalle.","¿Alguna vez pensaste en {p} “de esa forma” en un momento inapropiado? ¿Dónde?","¿Qué sonido o palabra de {p} te enciende más?","¿Cuál es tu posición favorita y por qué?","¿Qué te gustaría que {p} te hiciera ahora mismo?","¿Te gustaría usar juguetes juntos? ¿Cuál probarías primero?","¿Qué juego de rol te gustaría probar con {p}?","¿Cuál es tu hora favorita para la intimidad?","¿Qué es lo más atrevido que has hecho con {p}?","Describe el beso perfecto de {p} con todos los detalles.","¿Te gusta más que {p} tome el control o tomarlo tú?","¿Cuál es tu punto débil del cuerpo? Sé específico/a.","¿Alguna vez has fingido? Sé honesto/a.","¿Qué lencería o ropa interior te gustaría ver en {p}?","¿Fotos atrevidas: sí o no? ¿Por qué?","¿Cuál fue tu sueño erótico más reciente?","Del 1 al 10, ¿qué tan atrevido/a eres en la cama? Demuéstralo con un ejemplo."]},"WHEEL":{"x":["Quita una prenda","Beso donde quieras","Masaje con aceite","Posición sorpresa","Hielo por el cuerpo","Venda y caricias","Lengua","Tú mandas 2 min"]}},"X":{"COMPLETE":{"x":["Lo que más me excita de ti es…","Mi fantasía contigo es…","Esta noche quiero que me…","El lugar más atrevido donde lo haría contigo es…","Lo que más disfruto cuando estamos juntos en la cama es…","Me vuelve loco/a cuando tú…","Una cosa que nunca te pedí es…","Si tuviera una hora a solas contigo ahora mismo…","Mi recuerdo más caliente contigo es…","Quiero que me susurres…"]},"DAILY":{"x":["Esta noche manda uno y el otro obedece. Mañana se invierten los roles.","Venda en los ojos durante el juego previo.","Estrenen un lugar de la casa que nunca hayan usado.","Mensajes subidos de tono durante el día. La noche los cumple.","Masaje con aceite de cuerpo completo, sin límite de tiempo.","Cada uno elige una fantasía pequeña y la cumplen hoy.","Striptease por turnos con una canción elegida por el otro.","Hielo y velas: alternen frío y calor.","Prohibido usar las manos durante los primeros 10 minutos.","Una mañana entera en la cama, sin alarmas."]},"HEAT":{"x":["Usar una venda en los ojos.","Probar un juguete nuevo juntos.","Hacerlo en un lugar distinto de la casa.","Un juego de rol con disfraz.","Atar las manos suavemente.","Usar hielo y cera tibia.","Grabar audios atrevidos para el otro.","Hacerlo con un espejo cerca.","Una noche donde uno manda y el otro obedece.","Un striptease completo.","Usar comida en la intimidad.","Hacerlo al aire libre (con privacidad).","Una mañana entera en la cama.","Probar una posición nueva cada semana."]}}}$qc$::jsonb, now())
on conflict (part) do update set data = excluded.data, updated_at = now();
