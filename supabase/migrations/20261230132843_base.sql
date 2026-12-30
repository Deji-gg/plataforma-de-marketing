-- Base de la plataforma de gastos de marketing.
create type public.rol as enum ('equipo', 'coordinacion', 'direccion');
create type public.moneda as enum ('PYG', 'USD', 'BRL');
create type public.estado_proyecto as enum
  ('Por aprobar', 'Aprobado', 'En curso', 'Finalizado', 'Pausado', 'Cancelado');

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  correo text not null,
  rol public.rol not null default 'equipo',
  activo boolean not null default true,
  cambiar_clave boolean not null default false,
  creado_en timestamptz not null default now()
);

-- Una categoría reservada (salarios) solo la ven Coordinación y Dirección.
create table public.categorias (
  nombre text primary key,
  orden smallint not null,
  reservada boolean not null default false
);
insert into public.categorias (nombre, orden, reservada) values
  ('Eventos y ferias', 1, false), ('Materiales promocionales', 2, false),
  ('Publicidad digital', 3, false), ('Medios e influencers', 4, false),
  ('Herramientas', 5, false), ('Publicidad tradicional', 6, false),
  ('Salarios', 7, true);

create table public.cotizaciones (
  fecha date primary key,
  usd_gs numeric(12, 2) not null check (usd_gs > 0),
  brl_gs numeric(12, 2) not null check (brl_gs > 0),
  fuente text not null default 'Banco Central del Paraguay'
);
-- Última vez que se consultó al Banco Central. Solo la escribe la función "cotizacion".
create table public.cotizacion_control (
  id smallint primary key default 1 check (id = 1),
  revisada_en timestamptz,
  error text
);
insert into public.cotizacion_control (id) values (1);

create table public.proyectos (
  id uuid primary key default gen_random_uuid(),
  anio smallint not null check (anio between 2020 and 2100),
  mes smallint check (mes between 1 and 12),
  categoria text not null references public.categorias (nombre) on update cascade,
  nombre text not null check (btrim(nombre) <> ''),
  previsto numeric(14, 2) not null check (previsto > 0),
  estado public.estado_proyecto not null default 'Por aprobar',
  financia text not null default 'Datapar',
  nota text not null default '',
  creado_por uuid default auth.uid(),
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);

-- Los campos plan_* congelan el previsto cuando ya no coincide con lo que se paga hoy.
create table public.fijos (
  id uuid primary key default gen_random_uuid(),
  anio smallint not null check (anio between 2020 and 2100),
  nombre text not null check (btrim(nombre) <> ''),
  categoria text not null references public.categorias (nombre) on update cascade,
  monto numeric(14, 2) not null check (monto > 0),
  desde smallint not null check (desde between 1 and 12),
  hasta smallint not null check (hasta between 1 and 12),
  plan_monto numeric(14, 2),
  plan_desde smallint check (plan_desde between 1 and 12),
  plan_hasta smallint check (plan_hasta between 1 and 12),
  creado_por uuid default auth.uid(),
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz,
  check (hasta >= desde)
);

create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  anio smallint not null check (anio between 2020 and 2100),
  mes smallint not null check (mes between 1 and 12),
  fecha date,
  descripcion text not null check (btrim(descripcion) <> ''),
  proveedor text not null default '',
  categoria text not null references public.categorias (nombre) on update cascade,
  proyecto_id uuid references public.proyectos (id),
  fijo_id uuid references public.fijos (id),
  moneda public.moneda not null,
  monto numeric(16, 2) not null check (monto > 0),
  debitado_usd numeric(14, 2) check (debitado_usd > 0),
  usd numeric(14, 2) not null check (usd > 0),
  cot_fecha date,
  cot_usd numeric(12, 2),
  cot_brl numeric(12, 2),
  financia text not null default 'Datapar',
  creado_por uuid default auth.uid(),
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);
create index on public.gastos (anio) where eliminado_en is null;
create index on public.gastos (proyecto_id);
create unique index un_fijo_por_mes on public.gastos (fijo_id, anio, mes)
  where fijo_id is not null and eliminado_en is null;

create table public.auspicios (
  id uuid primary key default gen_random_uuid(),
  anio smallint not null check (anio between 2020 and 2100),
  nombre text not null check (btrim(nombre) <> ''),
  monto numeric(14, 2) not null check (monto > 0),
  recibido boolean not null default false,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);

-- ---------- Permisos ----------
create function public.mi_rol() returns public.rol
language sql stable security definer set search_path = '' as $$
  select rol from public.perfiles where id = auth.uid() and activo
$$;

create function public.hoy_py() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Asuncion')::date
$$;

create function public.puede_ver(cat text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.mi_rol() in ('coordinacion', 'direccion')
    or (public.mi_rol() = 'equipo'
        and not (select reservada from public.categorias where nombre = cat)), false)
$$;

-- Coordinación edita todo. El equipo edita desde el año en curso; Dirección solo mira.
create function public.puede_editar(a int, cat text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.mi_rol() = 'coordinacion'
    or (public.mi_rol() = 'equipo' and a >= extract(year from public.hoy_py())
        and public.puede_ver(cat)), false)
$$;

create function public.clave_cambiada() returns void
language sql security definer set search_path = '' as $$
  update public.perfiles set cambiar_clave = false where id = auth.uid()
$$;

-- ---------- Conversión, año y estados ----------
create function public.marcar_cambio() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end $$;

create function public.preparar_gasto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p record;
  ref date;
  c record;
  a int;
begin
  -- El año es el del proyecto; sin proyecto, el de la fecha de pago.
  if tg_op = 'INSERT' or new.proyecto_id is distinct from old.proyecto_id
     or new.fecha is distinct from old.fecha then
    if new.proyecto_id is not null then
      select anio into p from public.proyectos where id = new.proyecto_id;
      new.anio := p.anio;
    elsif new.fecha is not null and new.fijo_id is null then
      new.anio := extract(year from new.fecha);
    end if;
    if new.fecha is not null and new.fijo_id is null then
      a := extract(year from new.fecha);
      new.mes := case when a < new.anio then 1 when a > new.anio then 12
                      else extract(month from new.fecha) end;
    end if;
  elsif new.anio <> old.anio or new.mes <> old.mes then
    new.anio := old.anio;
    new.mes := old.mes;
  end if;

  -- La cotización se fija al cargar y solo se recalcula si cambia el pago.
  if tg_op = 'INSERT' or (new.moneda, new.monto, new.debitado_usd, new.fecha)
       is distinct from (old.moneda, old.monto, old.debitado_usd, old.fecha) then
    new.cot_fecha := null; new.cot_usd := null; new.cot_brl := null;
    if new.debitado_usd is not null then
      new.usd := new.debitado_usd;
    elsif new.moneda = 'USD' then
      new.usd := new.monto;
    else
      if new.fecha is null then
        raise exception 'Falta la fecha de pago.' using errcode = 'P0001';
      end if;
      ref := least(new.fecha, public.hoy_py());
      select * into c from public.cotizaciones where fecha <= ref order by fecha desc limit 1;
      if not found then
        raise exception 'No hay cotización para esa fecha.' using errcode = 'P0001';
      end if;
      new.cot_fecha := c.fecha; new.cot_usd := c.usd_gs; new.cot_brl := c.brl_gs;
      new.usd := round(case new.moneda when 'PYG' then new.monto / c.usd_gs
                       else new.monto * c.brl_gs / c.usd_gs end, 2);
    end if;
  else
    new.usd := old.usd; new.cot_fecha := old.cot_fecha;
    new.cot_usd := old.cot_usd; new.cot_brl := old.cot_brl;
  end if;
  return new;
end $$;

-- El primer gasto pasa el proyecto a "En curso"; si se queda sin gastos, vuelve a "Aprobado".
create function public.mover_proyecto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes uuid;
  ahora uuid;
begin
  if tg_op = 'UPDATE' and old.eliminado_en is null then antes := old.proyecto_id; end if;
  if new.eliminado_en is null then ahora := new.proyecto_id; end if;
  if antes is not distinct from ahora then return null; end if;
  update public.proyectos set estado = 'En curso'
    where id = ahora and estado in ('Por aprobar', 'Aprobado');
  update public.proyectos set estado = 'Aprobado'
    where id = antes and estado = 'En curso' and not exists
      (select 1 from public.gastos where proyecto_id = antes and eliminado_en is null);
  return null;
end $$;

create trigger a_preparar before insert or update on public.gastos
  for each row execute function public.preparar_gasto();
create trigger mover_proyecto after insert or update on public.gastos
  for each row execute function public.mover_proyecto();
create trigger marcar before update on public.gastos
  for each row execute function public.marcar_cambio();
create trigger marcar before update on public.proyectos
  for each row execute function public.marcar_cambio();
create trigger marcar before update on public.fijos
  for each row execute function public.marcar_cambio();
create trigger marcar before update on public.auspicios
  for each row execute function public.marcar_cambio();

-- ---------- Seguridad por fila ----------
alter table public.perfiles enable row level security;
alter table public.categorias enable row level security;
alter table public.cotizaciones enable row level security;
alter table public.cotizacion_control enable row level security;
alter table public.proyectos enable row level security;
alter table public.fijos enable row level security;
alter table public.gastos enable row level security;
alter table public.auspicios enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on function public.mi_rol(), public.hoy_py(), public.puede_ver(text),
  public.puede_editar(int, text), public.clave_cambiada() to authenticated;
grant select on all tables in schema public to authenticated;

-- Nada se borra: eliminar es marcar eliminado_en, así siempre se puede deshacer.
grant insert (anio, mes, categoria, nombre, previsto, estado, financia, nota),
  update (mes, categoria, nombre, previsto, estado, financia, nota, eliminado_en)
  on public.proyectos to authenticated;
grant insert (anio, nombre, categoria, monto, desde, hasta),
  update (nombre, categoria, monto, desde, hasta, eliminado_en)
  on public.fijos to authenticated;
grant insert (anio, mes, fecha, descripcion, proveedor, categoria, proyecto_id, fijo_id,
              moneda, monto, debitado_usd, financia),
  update (fecha, descripcion, proveedor, categoria, proyecto_id, moneda, monto,
          debitado_usd, financia, eliminado_en)
  on public.gastos to authenticated;
grant insert (anio, nombre, monto, recibido), update (nombre, monto, recibido, eliminado_en)
  on public.auspicios to authenticated;
grant insert, update on public.cotizaciones to authenticated;

create policy ver on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select public.mi_rol()) = 'coordinacion');
create policy ver on public.categorias for select to authenticated
  using (public.puede_ver(nombre));
create policy ver on public.cotizaciones for select to authenticated
  using ((select public.mi_rol()) is not null);
create policy cargar on public.cotizaciones for insert to authenticated
  with check ((select public.mi_rol()) = 'coordinacion');
create policy corregir on public.cotizaciones for update to authenticated
  using ((select public.mi_rol()) = 'coordinacion');
create policy ver on public.cotizacion_control for select to authenticated
  using ((select public.mi_rol()) is not null);

create policy ver on public.proyectos for select to authenticated
  using (public.puede_ver(categoria));
create policy cargar on public.proyectos for insert to authenticated
  with check (public.puede_editar(anio, categoria));
create policy editar on public.proyectos for update to authenticated
  using (public.puede_editar(anio, categoria)) with check (public.puede_editar(anio, categoria));

create policy ver on public.fijos for select to authenticated
  using (public.puede_ver(categoria));
create policy cargar on public.fijos for insert to authenticated
  with check (public.puede_editar(anio, categoria));
create policy editar on public.fijos for update to authenticated
  using (public.puede_editar(anio, categoria)) with check (public.puede_editar(anio, categoria));

create policy ver on public.gastos for select to authenticated
  using (public.puede_ver(categoria));
create policy cargar on public.gastos for insert to authenticated
  with check (public.puede_editar(anio, categoria));
create policy editar on public.gastos for update to authenticated
  using (public.puede_editar(anio, categoria)) with check (public.puede_editar(anio, categoria));

create policy ver on public.auspicios for select to authenticated
  using ((select public.mi_rol()) is not null);
create policy cargar on public.auspicios for insert to authenticated
  with check ((select public.mi_rol()) = 'coordinacion');
create policy editar on public.auspicios for update to authenticated
  using ((select public.mi_rol()) = 'coordinacion');
