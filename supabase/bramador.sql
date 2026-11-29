-- Bramador (app del viento de Escuela de Wingfoil) en el proyecto de Supabase compartido con Sliabh.
-- Todo lleva prefijo bram_ y no toca nada más. Sin usuarios de Supabase: cada teléfono tiene id + token.
-- Las tablas tienen RLS sin políticas: solo se accede por las funciones de abajo.

create table public.bram_spots (
  id text primary key, nombre text not null, lat double precision not null, lng double precision not null
);
insert into public.bram_spots values
 ('sanisidro','San Isidro',-34.4678,-58.5086),('peru','Perú Beach',-34.4790,-58.4985),
 ('martinez','Martínez',-34.4885,-58.4905),('olivos','Olivos',-34.5075,-58.4770),
 ('quilmes','Quilmes',-34.7135,-58.2385),('puntalara','Punta Lara',-34.8180,-57.9690);

create table public.bram_riders (
  id uuid primary key, token_hash text not null, nombre text, apellido text, mail text,
  alas jsonb not null default '[]'::jsonb, creado timestamptz not null default now(), visto timestamptz not null default now()
);

create table public.bram_reportes (
  id bigint generated always as identity primary key,
  rider uuid not null references public.bram_riders(id) on delete cascade,
  spot text not null references public.bram_spots(id),
  tag text not null,          -- bien, rachado, pocaagua, gente, bajando, subiendo, ala, o no_<tag> ("Ya no")
  ala_marca text, ala_m numeric(3,1),
  kn numeric(4,1),            -- viento del pronóstico en ese momento (para "días de viento")
  t timestamptz not null default now()
);
create index bram_reportes_spot_t on public.bram_reportes (spot, t desc);
create index bram_reportes_rider_t on public.bram_reportes (rider, t desc);

create table public.bram_sponsors (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, logo text,               -- logo chico como data URL
  spot text references public.bram_spots(id),     -- null = todos los spots
  slot text not null default 'senal',             -- senal (SALÍ), alerta, ...
  desde date not null, hasta date not null, activo boolean not null default true,
  actualizado timestamptz not null default now()
);

create table public.bram_impresiones (
  sponsor uuid not null references public.bram_sponsors(id) on delete cascade,
  slot text not null, spot text not null, dia date not null, n integer not null default 0,
  primary key (sponsor, slot, spot, dia)
);

create table public.bram_config (clave text primary key, valor text not null);

alter table public.bram_spots enable row level security;
alter table public.bram_riders enable row level security;
alter table public.bram_reportes enable row level security;
alter table public.bram_sponsors enable row level security;
alter table public.bram_impresiones enable row level security;
alter table public.bram_config enable row level security;
revoke all on public.bram_spots, public.bram_riders, public.bram_reportes, public.bram_sponsors,
  public.bram_impresiones, public.bram_config from anon, authenticated;

create or replace function public.bram_hoy() returns date language sql stable
set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;

create or replace function public._bram_rider_ok(p_id uuid, p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.bram_riders r where r.id = p_id
    and r.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex'))
$$;

create or replace function public._bram_admin_ok(p_clave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.bram_config c where c.clave = 'admin'
    and c.valor = extensions.crypt(coalesce(p_clave,''), c.valor))
$$;

-- Alta o actualización del rider (la primera vez fija el token).
create or replace function public.bram_registrar(p_id uuid, p_token text, p_nombre text, p_apellido text, p_mail text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or length(p_token) < 24 then return false; end if;
  if exists(select 1 from public.bram_riders where id = p_id) then
    if not public._bram_rider_ok(p_id, p_token) then return false; end if;
    update public.bram_riders set nombre = coalesce(nullif(left(p_nombre,60),''), nombre),
      apellido = coalesce(nullif(left(p_apellido,60),''), apellido), mail = coalesce(nullif(left(p_mail,120),''), mail), visto = now()
      where id = p_id;
  else
    insert into public.bram_riders(id, token_hash, nombre, apellido, mail)
      values (p_id, encode(extensions.digest(p_token, 'sha256'), 'hex'), nullif(left(p_nombre,60),''), nullif(left(p_apellido,60),''), nullif(left(p_mail,120),''));
  end if;
  return true;
end $$;

create or replace function public.bram_guardar_alas(p_id uuid, p_token text, p_alas jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public._bram_rider_ok(p_id, p_token) or jsonb_typeof(p_alas) <> 'array' or jsonb_array_length(p_alas) > 12 then return false; end if;
  update public.bram_riders set alas = p_alas, visto = now() where id = p_id;
  return true;
end $$;

-- Estado del spot: últimas 2 h, un voto por rider y etiqueta, los nuevos pesan más.
create or replace function public.bram_estado(p_spot text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ult as (
    select rider, tag, max(t) t, (array_agg(ala_marca order by t desc))[1] marca, (array_agg(ala_m order by t desc))[1] m
    from public.bram_reportes where spot = p_spot and t > now() - interval '2 hours' group by rider, tag
  ), w as (
    select *, exp(-extract(epoch from now() - t) / 3600.0) peso from ult
  ), est as (
    select p.tag, sum(p.peso) - coalesce((select sum(n.peso) from w n where n.tag = 'no_' || p.tag), 0) puntaje,
           count(distinct p.rider) riders, max(p.t) ultimo
    from w p where p.tag in ('bien','rachado','pocaagua','gente','bajando','subiendo') group by p.tag
  ), gan as (select * from est where puntaje > 0.3 order by puntaje desc, ultimo desc limit 1),
  alas as (select * from w where tag = 'ala' and m is not null),
  rango as (select floor(m)::int base, count(*) c from alas group by 1 order by 2 desc, 1 limit 1),
  marcas as (select marca, count(*) c from alas where marca is not null group by 1 order by 2 desc, 1 limit 2)
  select jsonb_build_object(
    'tag', (select tag from gan), 'riders', (select riders from gan),
    'hace', (select extract(epoch from now() - ultimo)::int from gan),
    'otros', (select coalesce(jsonb_agg(jsonb_build_object('tag', tag, 'riders', riders) order by puntaje desc), '[]') from est where puntaje > 0.3 and tag <> coalesce((select tag from gan), '')),
    'alas_n', (select count(distinct rider) from alas),
    'alas_rango', (select base from rango),
    'alas_marcas', (select coalesce(jsonb_agg(marca order by c desc, marca), '[]') from marcas))
$$;

-- Un toque desde el spot. Valida distancia (1,5 km), etiqueta y frecuencia.
create or replace function public.bram_reportar(p_id uuid, p_token text, p_spot text, p_tag text,
  p_lat double precision, p_lng double precision, p_marca text default null, p_m numeric default null, p_kn numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s record; dist double precision; prev bigint;
begin
  if not public._bram_rider_ok(p_id, p_token) then return jsonb_build_object('ok', false, 'motivo', 'rider'); end if;
  if p_tag not in ('bien','rachado','pocaagua','gente','bajando','subiendo','ala','no_bien','no_rachado','no_pocaagua','no_gente','no_bajando','no_subiendo') then
    return jsonb_build_object('ok', false, 'motivo', 'tag'); end if;
  select * into s from public.bram_spots where id = p_spot;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'spot'); end if;
  if p_lat is null or p_lng is null then return jsonb_build_object('ok', false, 'motivo', 'lejos'); end if;
  dist := 2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - s.lat) / 2), 2) +
          cos(radians(s.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.lng) / 2), 2)));
  -- 2 km de zona + 1 km de margen del GPS (la app chequea con la precisión).
  if dist > 3000 then return jsonb_build_object('ok', false, 'motivo', 'lejos', 'metros', round(dist)); end if;
  if (select count(*) from public.bram_reportes where rider = p_id and t > now() - interval '1 day') >= 40 then
    return jsonb_build_object('ok', false, 'motivo', 'muchos'); end if;
  if p_tag = 'ala' and (p_m is null or p_m < 1 or p_m > 12) then return jsonb_build_object('ok', false, 'motivo', 'ala'); end if;
  -- El mismo toque en 10 minutos no suma otro voto: solo renueva la hora.
  select id into prev from public.bram_reportes where rider = p_id and spot = p_spot and tag = p_tag and t > now() - interval '10 minutes' order by t desc limit 1;
  if prev is not null then
    update public.bram_reportes set t = now(), ala_marca = left(p_marca,30), ala_m = p_m, kn = coalesce(p_kn, kn) where id = prev;
  else
    insert into public.bram_reportes(rider, spot, tag, ala_marca, ala_m, kn) values (p_id, p_spot, p_tag, left(p_marca,30), p_m, p_kn);
  end if;
  update public.bram_riders set visto = now() where id = p_id;
  return jsonb_build_object('ok', true, 'estado', public.bram_estado(p_spot));
end $$;

-- "Subió el viento": por spot, riders que lo dijeron en los últimos 45 min (si son más que los que dicen "Ya no").
-- La app la consulta cada 2 minutos para avisar rápido en ese spot.
create or replace function public.bram_subidas() returns jsonb
language sql stable security definer set search_path = '' as $$
  with ult as (
    select rider, spot, tag, max(t) t from public.bram_reportes
    where tag in ('subiendo','no_subiendo') and t > now() - interval '45 minutes' group by rider, spot, tag
  ), s as (
    select spot, count(*) filter (where tag = 'subiendo') si, count(*) filter (where tag = 'no_subiendo') no,
           max(t) filter (where tag = 'subiendo') ultimo
    from ult group by spot
  )
  select coalesce(jsonb_object_agg(spot, jsonb_build_object('riders', si, 'hace', extract(epoch from now() - ultimo)::int, 't', extract(epoch from ultimo)::bigint)), '{}'::jsonb)
  from s where si > no
$$;

-- Sponsors vigentes hoy (la app los guarda y elige por spot y lugar).
create or replace function public.bram_sponsors_activos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'logo', logo, 'spot', spot, 'slot', slot,
    'v', extract(epoch from actualizado)::bigint) order by spot nulls last), '[]')
  from public.bram_sponsors where activo and public.bram_hoy() between desde and hasta
$$;

create or replace function public.bram_impresion(p_sponsor uuid, p_slot text, p_spot text) returns void
language sql security definer set search_path = '' as $$
  insert into public.bram_impresiones(sponsor, slot, spot, dia, n)
  select p_sponsor, left(p_slot,20), left(p_spot,20), public.bram_hoy(), 1
  where exists(select 1 from public.bram_sponsors where id = p_sponsor)
  on conflict (sponsor, slot, spot, dia) do update set n = public.bram_impresiones.n + 1
$$;

-- ───────── Admin (clave de Francisco) ─────────
create or replace function public.bram_admin_ok(p_clave text) returns boolean
language sql stable security definer set search_path = '' as $$ select public._bram_admin_ok(p_clave) $$;

create or replace function public.bram_admin_sponsors(p_clave text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._bram_admin_ok(p_clave) then raise exception 'clave'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('impresiones', (select coalesce(sum(n),0) from public.bram_impresiones i where i.sponsor = s.id)) order by s.desde desc, s.nombre), '[]') from public.bram_sponsors s);
end $$;

create or replace function public.bram_admin_guardar_sponsor(p_clave text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare nid uuid;
begin
  if not public._bram_admin_ok(p_clave) then raise exception 'clave'; end if;
  if nullif(p->>'id','') is null then
    insert into public.bram_sponsors(nombre, logo, spot, slot, desde, hasta, activo)
    values (p->>'nombre', p->>'logo', nullif(p->>'spot',''), coalesce(nullif(p->>'slot',''),'senal'), (p->>'desde')::date, (p->>'hasta')::date, coalesce((p->>'activo')::boolean, true))
    returning id into nid;
  else
    update public.bram_sponsors set nombre = p->>'nombre', logo = coalesce(p->>'logo', logo), spot = nullif(p->>'spot',''),
      slot = coalesce(nullif(p->>'slot',''),'senal'), desde = (p->>'desde')::date, hasta = (p->>'hasta')::date,
      activo = coalesce((p->>'activo')::boolean, true), actualizado = now()
    where id = (p->>'id')::uuid returning id into nid;
  end if;
  return nid;
end $$;

-- Sin función de borrar: un sponsor se apaga (activo = false) y sus impresiones quedan.

-- Panel para sponsors, entre dos fechas (hora de Buenos Aires).
create or replace function public.bram_admin_panel(p_clave text, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public._bram_admin_ok(p_clave) then raise exception 'clave'; end if;
  with rep as (
    select r.*, (r.t at time zone 'America/Argentina/Buenos_Aires')::date dia from public.bram_reportes r
    where (r.t at time zone 'America/Argentina/Buenos_Aires')::date between p_desde and p_hasta
  )
  select jsonb_build_object(
    'reportes_dia', (select coalesce(jsonb_agg(x order by x.dia, x.spot), '[]') from (select dia, spot, count(*) reportes, count(distinct rider) riders from rep group by 1,2) x),
    'riders_semana', (select coalesce(jsonb_agg(x order by x.semana), '[]') from (select date_trunc('week', dia)::date semana, count(distinct rider) riders from rep group by 1) x),
    'riders_mes', (select coalesce(jsonb_agg(x order by x.mes), '[]') from (select to_char(dia, 'YYYY-MM') mes, count(distinct rider) riders from rep group by 1) x),
    'dias_viento', (select coalesce(jsonb_agg(x order by x.dia, x.spot), '[]') from (select dia, spot, max(kn) kn_max, count(*) reportes, count(distinct rider) riders from rep group by 1,2 having max(kn) >= 12) x),
    'alas_medida', (select coalesce(jsonb_agg(x order by x.spot, x.riders desc), '[]') from (select spot, ala_m m, count(distinct rider) riders from rep where tag = 'ala' and ala_m is not null group by 1,2) x),
    'alas_marca', (select coalesce(jsonb_agg(x order by x.spot, x.riders desc), '[]') from (select spot, ala_marca marca, count(distinct rider) riders from rep where tag = 'ala' and ala_marca is not null group by 1,2) x),
    'etiquetas', (select coalesce(jsonb_agg(x order by x.spot, x.reportes desc), '[]') from (select spot, tag, count(*) reportes from rep group by 1,2) x),
    'impresiones', (select coalesce(jsonb_agg(x order by x.mes, x.sponsor, x.slot, x.spot), '[]') from (
        select to_char(i.dia, 'YYYY-MM') mes, s.nombre sponsor, i.slot, i.spot, sum(i.n) impresiones
        from public.bram_impresiones i join public.bram_sponsors s on s.id = i.sponsor
        where i.dia between p_desde and p_hasta group by 1,2,3,4) x),
    'usuarios_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]') from (
        select (creado at time zone 'America/Argentina/Buenos_Aires')::date dia, count(*) altas from public.bram_riders
        where (creado at time zone 'America/Argentina/Buenos_Aires')::date between p_desde and p_hasta group by 1) x),
    'usuarios_resumen', (select jsonb_build_object(
        'total', count(*),
        'hoy', count(*) filter (where (creado at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date),
        'ult7', count(*) filter (where creado >= now() - interval '7 days'),
        'con_alas', count(*) filter (where jsonb_array_length(alas) > 0),
        'con_reportes', (select count(distinct rider) from public.bram_reportes)) from public.bram_riders),
    'riders_total', (select count(*) from public.bram_riders)
  ) into r;
  return r;
end $$;


-- La clave de admin se guarda encriptada en bram_config (clave = 'admin') con extensions.crypt(..., gen_salt('bf')).

-- 2/11: entrar solo con el mail si ya se usó Bramador en otro equipo (devuelve true/false, no expone datos).
create or replace function public.bram_mail_registrado(p_mail text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.bram_riders r
    where length(coalesce(p_mail,'')) between 5 and 120
      and lower(trim(r.mail)) = lower(trim(p_mail)));
$$;
revoke all on function public.bram_mail_registrado(text) from public;
grant execute on function public.bram_mail_registrado(text) to anon, authenticated;

-- ─── Seguridad del admin (2/11) ─────────────────────────────────────────────
-- Registro de intentos y bloqueo: 5 fallos en 15 min desde la misma IP, o
-- 30 fallos en 1 hora en total → 'bloqueado'. Las funciones de admin
-- (panel, sponsors, guardar_sponsor, usuarios) devuelven null con clave mala
-- en vez de tirar error, para que el intento fallido quede registrado.
create table if not exists public.bram_admin_intentos (
  id bigint generated always as identity primary key,
  t timestamptz not null default now(),
  ip text,
  ok boolean not null
);
alter table public.bram_admin_intentos enable row level security;
revoke all on public.bram_admin_intentos from anon, authenticated;

create or replace function public._bram_ip() returns text language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'sin-ip')
$$;

create or replace function public._bram_admin_ok(p_clave text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ip text := public._bram_ip(); v_ok boolean;
begin
  if (select count(*) from public.bram_admin_intentos where not ok and ip = v_ip and t > now() - interval '15 minutes') >= 5
     or (select count(*) from public.bram_admin_intentos where not ok and t > now() - interval '1 hour') >= 30 then
    raise exception 'bloqueado' using errcode = 'P0001';
  end if;
  select exists(select 1 from public.bram_config c where c.clave = 'admin'
    and c.valor = extensions.crypt(coalesce(p_clave, ''), c.valor)) into v_ok;
  if not v_ok then
    insert into public.bram_admin_intentos (ip, ok) values (v_ip, false);
  end if;
  return v_ok;
end $$;

create or replace function public.bram_admin_ok(p_clave text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public._bram_admin_ok(p_clave) then
    insert into public.bram_admin_intentos (ip, ok) values (public._bram_ip(), true);
    return true;
  end if;
  return false;
end $$;

revoke execute on function public._bram_admin_ok(text) from public, anon, authenticated;
revoke execute on function public._bram_ip() from public, anon, authenticated;
revoke execute on function public._bram_rider_ok(uuid, text) from public, anon, authenticated;

-- Dashboard del admin: lista de usuarios y series para gráficos.
-- (definición completa aplicada en Supabase como migración bram_admin_usuarios)
-- bram_admin_usuarios(p_clave) → {usuarios[], altas_dia[], activos_dia[], hora_alta[],
--   marcas[], medidas[], reportes_tag[], accesos[últimos 25]}; null si la clave es mala.

-- ─── Sponsors pagos con Mercado Pago (suscripción mensual por spot) ─────────
-- Cada contratación crea dos filas (senal + alerta) con el mismo "grupo".
-- Arrancan apagadas; se prenden cuando Mercado Pago confirma el cobro y
-- "hasta" se corre a (último cobro + 1 mes + 3 días de gracia). Si el mes
-- siguiente no se cobra, "hasta" vence y el sponsor sale solo.
alter table public.bram_sponsors
  add column if not exists origen text not null default 'manual',
  add column if not exists grupo uuid,
  add column if not exists mail text,
  add column if not exists mp_id text,
  add column if not exists mp_estado text,
  add column if not exists creado timestamptz not null default now();
create index if not exists bram_sponsors_grupo on public.bram_sponsors (grupo);

-- Solo el servidor (función bramador-sponsor, con la service role) puede
-- usar las funciones bram_srv_*.
create or replace function public._bram_srv_ok(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
    or exists(select 1 from public.bram_config c where c.clave = 'servidor' and c.valor = extensions.crypt(coalesce(p, ''), c.valor))
$$;
revoke execute on function public._bram_srv_ok(text) from public, anon, authenticated;

-- Spots que hoy no tienen sponsor (para ofrecerlos en la página).
create or replace function public.bram_spots_libres() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s.id order by s.id), '[]') from public.bram_spots s
  where not exists(select 1 from public.bram_sponsors x
    where x.activo and x.hasta >= public.bram_hoy() and (x.spot = s.id or x.spot is null))
$$;

create or replace function public.bram_srv_sponsor_nuevo(p_secreto text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g uuid := gen_random_uuid(); v_spot text := p->>'spot';
begin
  if not public._bram_srv_ok(p_secreto) then return null; end if;
  if not exists(select 1 from public.bram_spots where id = v_spot) then return jsonb_build_object('error', 'spot'); end if;
  if exists(select 1 from public.bram_sponsors x where x.activo and x.hasta >= public.bram_hoy() and (x.spot = v_spot or x.spot is null)) then
    return jsonb_build_object('error', 'ocupado');
  end if;
  -- Freno anti abuso: como mucho 20 pedidos sin pagar por hora.
  if (select count(*) from public.bram_sponsors where origen = 'mp' and not activo and creado > now() - interval '1 hour') >= 40 then
    return jsonb_build_object('error', 'muchos');
  end if;
  insert into public.bram_sponsors(nombre, logo, spot, slot, desde, hasta, activo, origen, grupo, mail)
  select left(p->>'nombre', 40), p->>'logo', v_spot, sl, public.bram_hoy(), public.bram_hoy(), false, 'mp', g, left(lower(p->>'mail'), 120)
  from unnest(array['senal','alerta']) sl;
  return jsonb_build_object('grupo', g);
end $$;

-- p: {grupo, mp_id, mp_estado, cobrado (fecha del último cobro, opcional)}
create or replace function public.bram_srv_sponsor_mp(p_secreto text, p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_hasta date;
begin
  if not public._bram_srv_ok(p_secreto) then return null; end if;
  if nullif(p->>'cobrado', '') is not null then
    v_hasta := ((p->>'cobrado')::timestamptz at time zone 'America/Argentina/Buenos_Aires')::date + interval '1 month' + interval '3 days';
  end if;
  -- Solo un cobro nuevo (que corre "hasta") lo prende: si Francisco lo apaga a mano, queda apagado hasta el próximo pago.
  update public.bram_sponsors set
    mp_id = coalesce(nullif(p->>'mp_id', ''), mp_id),
    mp_estado = coalesce(nullif(p->>'mp_estado', ''), mp_estado),
    activo = case when v_hasta is not null and v_hasta > hasta then true else activo end,
    hasta = case when v_hasta is not null then greatest(hasta, v_hasta) else hasta end,
    actualizado = now()
  where grupo = (p->>'grupo')::uuid and origen = 'mp';
  return found;
end $$;

-- Suscripciones a revisar: todas las que tienen id de Mercado Pago y no
-- llevan más de 60 días vencidas o canceladas.
create or replace function public.bram_srv_sponsors_mp(p_secreto text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._bram_srv_ok(p_secreto) then return null; end if;
  return (select coalesce(jsonb_agg(distinct jsonb_build_object('grupo', grupo, 'mp_id', mp_id)), '[]')
    from public.bram_sponsors where origen = 'mp' and mp_id is not null
      and (hasta >= public.bram_hoy() - 60 or creado > now() - interval '7 days'));
end $$;

grant execute on function public.bram_spots_libres() to anon;
revoke execute on function public.bram_srv_sponsor_nuevo(text, jsonb), public.bram_srv_sponsor_mp(text, jsonb),
  public.bram_srv_sponsors_mp(text) from public, anon, authenticated;
grant execute on function public.bram_srv_sponsor_nuevo(text, jsonb), public.bram_srv_sponsor_mp(text, jsonb),
  public.bram_srv_sponsors_mp(text) to service_role;

-- Llave de Mercado Pago: insert into bram_config(clave, valor) values ('mp_token', 'APP_USR-…')
-- (tabla privada; la lee solo la función bramador-sponsor).

-- Revisión de cobros cada 3 horas.
create extension if not exists pg_net with schema extensions;
select cron.schedule('bramador-sponsors-mp', '17 */3 * * *',
  $$select net.http_get(url:='https://pfwazngwcvirdeyamvsd.supabase.co/functions/v1/bramador-sponsor', timeout_milliseconds:=30000)$$);

-- 2/11: un pedido puede incluir varios spots (p.spots); el precio es
-- $99.900 × spots en una sola suscripción. bram_srv_sponsor_nuevo acepta
-- p.spots (array) o p.spot, rechaza si alguno está ocupado ({error:'ocupado', spots})
-- y crea 2 filas (senal + alerta) por spot con el mismo grupo.

-- ─── Avisos con la app cerrada (web push) ───
-- Cada teléfono que da permiso guarda acá su suscripción y los spots que sigue (su spot + los de sus alertas).
-- La función bramador-push (cada 3 min, por cron) mira el Náutico, el pronóstico y los "Subió el viento"
-- y manda el aviso a quienes siguen ese spot. bram_push_avisos evita repetir: uno por spot y tipo por hora.
create table public.bram_push (
  endpoint text primary key,
  rider uuid references public.bram_riders(id) on delete cascade,
  sub jsonb not null,
  spots text[] not null default '{}',
  creado timestamptz not null default now(), visto timestamptz not null default now()
);
create index bram_push_spots on public.bram_push using gin (spots);
create table public.bram_push_avisos (
  spot text not null, tipo text not null, t timestamptz not null default now(), texto text, enviados int,
  primary key (spot, tipo)
);
alter table public.bram_push enable row level security;
alter table public.bram_push_avisos enable row level security;
revoke all on public.bram_push, public.bram_push_avisos from anon, authenticated;

create or replace function public.bram_push_guardar(p_id uuid, p_token text, p_sub jsonb, p_spots text[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare ep text := p_sub->>'endpoint';
begin
  if not public._bram_rider_ok(p_id, p_token) then return false; end if;
  if ep is null or ep !~ '^https://' or length(ep) > 1000 or p_sub->'keys'->>'p256dh' is null or p_sub->'keys'->>'auth' is null then return false; end if;
  insert into public.bram_push(endpoint, rider, sub, spots)
  values (ep, p_id, p_sub, (select coalesce(array_agg(distinct x), '{}') from unnest(p_spots) x where x in (select id from public.bram_spots)))
  on conflict (endpoint) do update set rider = excluded.rider, sub = excluded.sub, spots = excluded.spots, visto = now();
  return true;
end $$;

create or replace function public.bram_push_borrar(p_endpoint text) returns void
language sql security definer set search_path = '' as $$ delete from public.bram_push where endpoint = p_endpoint $$;

-- Llave pública VAPID para que la app se suscriba (la privada nunca sale de bram_config).
create or replace function public.bram_push_clave() returns text
language sql stable security definer set search_path = '' as $$ select valor from public.bram_config where clave = 'vapid_pub' $$;

-- ─── Antispam del registro (29/11) ──────────────────────────────────────────
-- Desde el 15/11 entraban registros falsos ("Jdjdjd", mails "@hdjd.cim").
-- Ahora todo registro pasa por la función bramador-alta (Supabase Edge):
--   1. campo trampa invisible (si viene lleno, se simula éxito y no se guarda nada)
--   2. máximo 3 intentos cada 5 minutos por IP
--   3. nombre y apellido con sentido, mail con formato estricto, sin dominios
--      descartables ni errores típicos (hotmail.con), y el dominio tiene que
--      recibir mails (MX); si hay llave de mail, además un código de 6 números
--   4. captcha invisible de Cloudflare (Turnstile) si está la llave
-- bram_registrar solo guarda nombre/apellido/mail si ese mail pasó el control
-- (o ya era de un rider). Si no, el teléfono igual funciona, pero sin datos.
--
-- Llaves opcionales en bram_config (nunca en el repo):
--   turnstile_sitekey / turnstile_secret → prende el captcha
--   brevo_key + mail_remitente (o resend_key + mail_remitente) → prende el código por mail
create table if not exists public.bram_altas_intentos (
  id bigint generated always as identity primary key,
  t timestamptz not null default now(), ip text, que text, motivo text
);
create index if not exists bram_altas_intentos_ip on public.bram_altas_intentos (ip, t);
create table if not exists public.bram_altas (
  mail text primary key,
  nombre text, apellido text, origen text, ip text,
  estado text not null default 'validado' check (estado in ('validado','codigo','verificado')),
  codigo_hash text, intentos int not null default 0, vence timestamptz,
  creado timestamptz not null default now(), t timestamptz not null default now()
);
create table if not exists public.bram_desechables (dominio text primary key);
alter table public.bram_altas_intentos enable row level security;
alter table public.bram_altas enable row level security;
alter table public.bram_desechables enable row level security;
revoke all on public.bram_altas_intentos, public.bram_altas, public.bram_desechables from anon, authenticated;

insert into public.bram_desechables(dominio) select unnest(array[
 'mailinator.com','mailinator.net','mailinator2.com','yopmail.com','yopmail.fr','yopmail.net','cool.fr.nf','jetable.fr.nf','nospam.ze.tc',
 'nomail.xl.cx','mega.zik.dj','speed.1s.fr','courriel.fr.nf','moncourrier.fr.nf','monemail.fr.nf','monmail.fr.nf',
 'guerrillamail.com','guerrillamail.net','guerrillamail.org','guerrillamail.biz','guerrillamail.de','guerrillamailblock.com','grr.la','sharklasers.com','pokemail.net','spam4.me',
 'temp-mail.org','temp-mail.io','tempmail.com','tempmail.net','tempmail.dev','tempmailo.com','tempmail.plus','tempr.email','tempail.com','temp-mail.ru',
 '10minutemail.com','10minutemail.net','10minutemail.co.uk','10minemail.com','20minutemail.com','30minutemail.com','minutemail.com',
 'throwawaymail.com','trashmail.com','trashmail.net','trashmail.de','trashmail.me','trash-mail.com','wegwerfmail.de','wegwerfmail.net',
 'dispostable.com','discard.email','discardmail.com','fakeinbox.com','fakemail.net','fake-mail.net','emailfake.com','fakemailgenerator.com',
 'getnada.com','nada.email','getairmail.com','maildrop.cc','mailnesia.com','mailcatch.com','mintemail.com','mohmal.com','mytemp.email',
 'spambox.us','spamgourmet.com','spamex.com','mailnull.com','incognitomail.org','anonbox.net','burnermail.io','33mail.com',
 'emailondeck.com','moakt.com','tmail.ws','tmails.net','tmpmail.org','tmpmail.net','tmpeml.com','inboxkitten.com','harakirimail.com',
 'mailpoof.com','mail.tm','mail.gw','emltmp.com','byom.de','owlymail.com','linshiyouxiang.net','dropmail.me','10mail.org','yomail.info',
 'luxusmail.org','spamdecoy.net','mvrht.com','mailtemp.info','tempinbox.com','spambog.com','spambog.de','trbvm.com','eyepaste.com',
 'mailforspam.com','mailexpire.com','tempemail.net','temporaryemail.net','temporarymail.com','instantemailaddress.com','crazymailing.com',
 'mailsac.com','correotemporal.org','email-temp.com','tempmailaddress.com','vomoto.com','dodgit.com','sneakemail.com','mailmoat.com',
 'example.com','example.org','example.net','test.com','prueba.com','correo.com','asd.com','asdf.com','aaa.com','abc.com','qwe.com','xxx.com'
]) on conflict do nothing;

create or replace function public._bram_nombre_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select length(btrim(coalesce(p,''))) between 2 and 60
    and btrim(p) ~* '[aeiouyáéíóúüàèìòù]'                 -- tiene al menos una vocal
    and btrim(p) !~ '[0-9@_/\\<>{}\[\]=+*#$%^&|~]'          -- sin números ni símbolos
    and lower(btrim(p)) !~ '^(.)\1+$'                       -- no "aaa"
    and lower(btrim(p)) !~ '^(.{1,3})\1{2,}$'                -- no "jdjdjd", "asasas"
    and lower(btrim(p)) not in ('asd','asdf','qwe','qwerty','test','prueba','xxx','nn','no','na','nada','aa','ee')
$$;

create or replace function public._bram_mail_ok(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select length(coalesce(p,'')) between 6 and 120
    and lower(btrim(p)) ~ '^[a-z0-9]([a-z0-9._%+-]{0,62}[a-z0-9_-])?@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$'
    and lower(btrim(p)) !~ '\.\.'
    and split_part(lower(btrim(p)),'@',2) not in ('gmail.co','gmail.con','gmail.cm','gmail.om','gmial.com','gmai.com','gamil.com','gmal.com','gmil.com',
      'gmaill.com','gmail.comm','gmail.com.ar','gnail.com','hmail.com','gm.com.ar','gmm.com','g.com','gmail.cim','hotmail.con','hotmail.comu','hotmial.com',
      'hotmai.com','hotmal.com','hotmil.com','hotmail.co','hormail.com','homail.com','yahoo.con','yaho.com','outlok.com','outlook.con','icloud.con','iclod.com')
    and not exists (select 1 from public.bram_desechables d where d.dominio = split_part(lower(btrim(p)),'@',2))
$$;

-- El mail pasó el control de bramador-alta (o ya era de un rider registrado).
create or replace function public._bram_alta_ok(p_mail text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public._bram_mail_ok(p_mail) and (
    exists (select 1 from public.bram_altas a where a.mail = lower(btrim(p_mail))
      and (a.estado = 'verificado' or (a.estado = 'validado'
           and not exists (select 1 from public.bram_config c where c.clave in ('brevo_key','resend_key') and coalesce(c.valor,'') <> ''))))
    or exists (select 1 from public.bram_riders r where lower(btrim(r.mail)) = lower(btrim(p_mail))
      and public._bram_nombre_ok(r.nombre)))
$$;

create or replace function public.bram_registrar(p_id uuid, p_token text, p_nombre text, p_apellido text, p_mail text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_ip text := public._bram_ip(); v_ok boolean := false;
begin
  if p_token is null or length(p_token) < 24 then return false; end if;
  -- Solo se guardan nombre, apellido y mail si el mail pasó el control.
  if nullif(btrim(coalesce(p_mail,'')),'') is not null then
    v_ok := public._bram_alta_ok(p_mail)
            and (nullif(btrim(coalesce(p_nombre,'')),'') is null or public._bram_nombre_ok(p_nombre))
            and (nullif(btrim(coalesce(p_apellido,'')),'') is null or public._bram_nombre_ok(p_apellido));
  end if;
  if exists(select 1 from public.bram_riders where id = p_id) then
    if not public._bram_rider_ok(p_id, p_token) then return false; end if;
    update public.bram_riders set
      nombre = case when v_ok then coalesce(nullif(left(btrim(p_nombre),60),''), nombre) else nombre end,
      apellido = case when v_ok then coalesce(nullif(left(btrim(p_apellido),60),''), apellido) else apellido end,
      mail = case when v_ok then lower(left(btrim(p_mail),120)) else mail end,
      visto = now()
      where id = p_id;
  else
    -- Tope de teléfonos nuevos por IP (un club con wifi compartido entra holgado).
    if (select count(*) from public.bram_altas_intentos where que = 'rider' and ip = v_ip and t > now() - interval '5 minutes') >= 10 then
      return false;
    end if;
    insert into public.bram_altas_intentos (ip, que, motivo) values (v_ip, 'rider', case when v_ok then 'ok' else 'sin-datos' end);
    insert into public.bram_riders(id, token_hash, nombre, apellido, mail)
      values (p_id, encode(extensions.digest(p_token, 'sha256'), 'hex'),
        case when v_ok then nullif(left(btrim(p_nombre),60),'') end,
        case when v_ok then nullif(left(btrim(p_apellido),60),'') end,
        case when v_ok then lower(left(btrim(p_mail),120)) end);
  end if;
  return true;
end $$;

-- Para la función bramador-alta (usa la llave de servicio, nunca el navegador).
revoke all on function public._bram_nombre_ok(text), public._bram_mail_ok(text), public._bram_alta_ok(text) from public, anon, authenticated;
grant execute on function public._bram_nombre_ok(text), public._bram_mail_ok(text), public._bram_alta_ok(text) to service_role;
