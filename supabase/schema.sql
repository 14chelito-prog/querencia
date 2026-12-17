-- =====================================================================
--  QUERENCIA · Base de datos (Supabase / PostgreSQL)
--  Cuentas con usuario y contraseña (sin correo) y progreso guardado en la nube.
--
--  Cómo usarlo: en Supabase, abre "SQL Editor", pega TODO este archivo y toca "Run".
--  Se puede ejecutar varias veces sin problema.
--
--  Seguridad:
--   · Las contraseñas se guardan con bcrypt (nunca en texto plano).
--   · Nadie puede leer las tablas directamente con la clave pública: RLS activado y sin permisos.
--   · Todo pasa por funciones que verifican la sesión.
--   · Tras 5 contraseñas incorrectas, la cuenta se bloquea 1 minuto (controlado en el servidor).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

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

create table if not exists public.q_sessions (
  token_hash  text primary key,
  username    text not null references public.q_users(username) on delete cascade on update cascade,
  expires_at  timestamptz not null default now() + interval '180 days'
);
create index if not exists q_sessions_username on public.q_sessions(username);

alter table public.q_users    enable row level security;
alter table public.q_sessions enable row level security;
revoke all on public.q_users, public.q_sessions from public, anon, authenticated;

-- ------------------------------------------------------------- Funciones internas (no accesibles desde la web)
create or replace function public.q_new_session(p_user text)
returns text language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.q_sessions where username = p_user and expires_at < now();
  insert into public.q_sessions(token_hash, username)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), p_user);
  return t;
end $$;

create or replace function public.q_user_from_token(p_token text)
returns text language sql stable security definer set search_path = '' as $$
  select username from public.q_sessions
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and expires_at > now();
$$;

revoke all on function public.q_new_session(text)     from public, anon, authenticated;
revoke all on function public.q_user_from_token(text) from public, anon, authenticated;

-- ------------------------------------------------------------- Crear cuenta
create or replace function public.q_register(p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_username, '')));
begin
  if u !~ '^[a-z0-9._-]{3,24}$' then return jsonb_build_object('ok', false, 'error', 'usuario_invalido'); end if;
  if length(coalesce(p_password, '')) < 4 or length(p_password) > 72 then return jsonb_build_object('ok', false, 'error', 'pass_invalida'); end if;
  begin
    insert into public.q_users(username, pass_hash) values (u, extensions.crypt(p_password, extensions.gen_salt('bf', 10)));
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'usuario_existe');
  end;
  return jsonb_build_object('ok', true, 'username', u, 'token', public.q_new_session(u), 'data', '{}'::jsonb);
end $$;

-- ------------------------------------------------------------- Iniciar sesión
create or replace function public.q_login(p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_username, ''))); r public.q_users%rowtype;
begin
  select * into r from public.q_users where username = u for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'credenciales'); end if;
  if r.lock_until is not null and r.lock_until > now() then
    return jsonb_build_object('ok', false, 'error', 'bloqueado', 'segundos', ceil(extract(epoch from r.lock_until - now())));
  end if;
  if r.pass_hash <> extensions.crypt(coalesce(p_password, ''), r.pass_hash) then
    if r.fails + 1 >= 5 then
      update public.q_users set fails = 0, lock_until = now() + interval '1 minute' where username = u;
      return jsonb_build_object('ok', false, 'error', 'bloqueado', 'segundos', 60);
    end if;
    update public.q_users set fails = r.fails + 1 where username = u;
    return jsonb_build_object('ok', false, 'error', 'credenciales');
  end if;
  update public.q_users set fails = 0, lock_until = null where username = u;
  return jsonb_build_object('ok', true, 'username', u, 'token', public.q_new_session(u), 'data', r.data, 'updated_at', r.updated_at);
end $$;

-- ------------------------------------------------------------- Leer y guardar progreso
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

-- ------------------------------------------------------------- Cerrar sesión
create or replace function public.q_logout(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from public.q_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------- Permisos: la web solo puede usar estas 5 funciones
revoke all on function public.q_register(text, text), public.q_login(text, text), public.q_load(text),
  public.q_save(text, jsonb), public.q_logout(text) from public;
grant execute on function public.q_register(text, text), public.q_login(text, text), public.q_load(text),
  public.q_save(text, jsonb), public.q_logout(text) to anon, authenticated;
