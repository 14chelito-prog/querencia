-- =====================================================================
--  QUERENCIA · SALAS PARA JUGAR EN DOS CELULARES
--  Archivo corto: solo agrega las salas. Pegar completo en Supabase > SQL Editor > Run.
--  No borra ni cambia usuarios, códigos, compras ni contenido. Se puede ejecutar más de una vez.
--  (Requiere haber ejecutado antes instalar.sql, como ya hiciste.)
-- =====================================================================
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

-- ------------------------------------------------------------- Permisos de las salas
do $$ declare f text; begin
  foreach f in array array['q_room_create(text,text,text,bigint,jsonb,text,text)','q_room_join(text,text,text,text,text,text,text)',
    'q_room_state(text,text,text,int)','q_room_answer(text,text,text,int,int,int)','q_room_restart(text,text,text,int,bigint,jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

select 'Salas instaladas correctamente' as resultado;
