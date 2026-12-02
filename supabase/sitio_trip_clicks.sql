-- Conteo de clics de contacto en /trips (WhatsApp, mail, mapa) para el informe diario a La Olita.
-- 2/12: también el pop-up de Bramador (lugar bramador / bramador_tarjeta) y cuántas veces se mostró (tipo vista).
-- Tabla aparte (prefijo sitio_), RLS activado sin permisos directos: solo se escribe por la función.
create table if not exists public.sitio_trip_clicks (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  tipo text not null,
  lugar text,
  via text,
  dispositivo text
);
alter table public.sitio_trip_clicks enable row level security;
revoke all on public.sitio_trip_clicks from anon, authenticated;
create index if not exists sitio_trip_clicks_creado on public.sitio_trip_clicks (creado);

create or replace function public.sitio_trip_click(p_tipo text, p_lugar text default null, p_via text default null, p_disp text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_tipo not in ('whatsapp','mail','mail_via','mapa','vista') then return; end if;
  if p_lugar is not null and p_lugar not in ('portada','final','flotante','mapa','bramador','bramador_tarjeta') then p_lugar := null; end if;
  if p_via is not null and p_via not in ('gmail','outlook','app','copiar') then p_via := null; end if;
  if p_disp is not null and p_disp not in ('celu','compu') then p_disp := null; end if;
  insert into public.sitio_trip_clicks(tipo,lugar,via,dispositivo) values (p_tipo,p_lugar,p_via,p_disp);
end $$;
revoke all on function public.sitio_trip_click(text,text,text,text) from public;
grant execute on function public.sitio_trip_click(text,text,text,text) to anon, authenticated;
