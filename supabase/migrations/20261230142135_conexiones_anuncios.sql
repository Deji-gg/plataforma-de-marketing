-- Gasto real de Meta y Google Ads: un gasto por plataforma y mes, que se actualiza hasta que cierra.
create table public.conexiones (
  plataforma text primary key check (plataforma in ('meta', 'google')),
  cuenta text,
  moneda public.moneda,
  -- Meta: permiso de lectura de la cuenta. Google: clave con la que su script se identifica aquí.
  clave text not null,
  desde date not null default '2027-01-01',
  leida_en timestamptz,
  intento_en timestamptz,
  error text,
  creado_en timestamptz not null default now()
);
alter table public.conexiones enable row level security;
revoke all on public.conexiones from anon, authenticated;
grant all on public.conexiones to service_role;
-- La clave nunca sale por la API.
grant select (plataforma, cuenta, moneda, desde, leida_en, error, creado_en) on public.conexiones to authenticated;
create policy ver on public.conexiones for select to authenticated
  using ((select public.mi_rol()) in ('coordinacion', 'equipo'));

alter table public.gastos
  add column origen text check (origen in ('meta', 'google')),
  add column monto_origen numeric(16, 2);
create unique index un_gasto_por_origen_y_mes on public.gastos (origen, anio, mes) where origen is not null;

alter table public.fijos add column conexion boolean not null default false,
  add constraint un_solo_modo check (not (conexion and auto_desde is not null));
grant insert (conexion), update (conexion) on public.fijos to authenticated;

-- filas: [{"mes": "2027-01-01", "monto": 123.45}]. Devuelve cuántos gastos creó o actualizó.
create function public.registrar_anuncios(p_plataforma text, p_moneda public.moneda, p_filas jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  insert into public.gastos as g (anio, mes, fecha, descripcion, categoria, moneda, monto, monto_origen, origen, automatico)
  select extract(year from x.mes), extract(month from x.mes),
    least((x.mes + interval '1 month - 1 day')::date, public.hoy_py()),
    case p_plataforma when 'meta' then 'Meta Ads' else 'Google Ads' end,
    'Publicidad digital', p_moneda, round(x.monto, 2), round(x.monto, 2), p_plataforma, true
  from jsonb_to_recordset(p_filas) as x(mes date, monto numeric)
  join public.conexiones c on c.plataforma = p_plataforma and x.mes >= c.desde
  where round(x.monto, 2) > 0 and x.mes <= public.hoy_py() and extract(day from x.mes) = 1
  on conflict (origen, anio, mes) where origen is not null do update
    set monto = excluded.monto, monto_origen = excluded.monto, moneda = excluded.moneda, fecha = excluded.fecha
    -- Si alguien corrigió el monto o eliminó el gasto, se respeta.
    where g.eliminado_en is null and g.monto = g.monto_origen and g.debitado_usd is null
      and (g.monto, g.moneda) is distinct from (excluded.monto, excluded.moneda);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.registrar_anuncios(text, public.moneda, jsonb) from public, anon, authenticated;
grant execute on function public.registrar_anuncios(text, public.moneda, jsonb) to service_role;
