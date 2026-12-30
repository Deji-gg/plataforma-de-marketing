-- Los gastos fijos con auto_desde se registran solos el día de cobro. Sin auto_desde, se confirman a mano.
alter table public.fijos
  add column dia smallint not null default 1 check (dia between 1 and 31),
  add column auto_desde date;
alter table public.gastos add column automatico boolean not null default false;
grant insert (dia, auto_desde), update (dia, auto_desde) on public.fijos to authenticated;

-- Registra los cobros que ya vencieron. Si un día no corre, la siguiente vez se pone al día.
create function public.registrar_fijos(hasta_dia date default public.hoy_py()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  insert into public.gastos (anio, mes, fecha, descripcion, categoria, fijo_id, moneda, monto, automatico)
  select f.anio, m, v.vence, f.nombre, f.categoria, f.id, 'USD', f.monto, true
  from public.fijos f
  cross join lateral generate_series(f.desde::int, f.hasta::int) m
  -- El día 31 en un mes más corto es su último día.
  cross join lateral (select least(make_date(f.anio, m, 1) + f.dia - 1,
    (make_date(f.anio, m, 1) + interval '1 month - 1 day')::date) as vence) v
  where f.eliminado_en is null and v.vence between f.auto_desde and hasta_dia
    -- Ni repite lo confirmado a mano ni vuelve a crear lo que alguien eliminó.
    and not exists (select 1 from public.gastos g where g.fijo_id = f.id and g.mes = m
                    and (g.eliminado_en is null or g.automatico))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.registrar_fijos(date) from public, anon, authenticated;
grant execute on function public.registrar_fijos(date) to service_role;

-- Todos los días a las 7:00 de Paraguay. La pila de pruebas no trae pg_cron.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('registrar-fijos', '0 10 * * *', 'select public.registrar_fijos()');
  end if;
end $$;
