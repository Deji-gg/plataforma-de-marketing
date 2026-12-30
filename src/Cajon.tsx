import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Ctx } from "./App.tsx";
import { anioDe, fechaLarga, leerMonto, num, original, usd } from "./formato.ts";
import { convertir, cotizacionPara, ESTADOS, type Gasto, type Moneda, type Proyecto, sumar } from "./modelo.ts";
import { cambiar, eliminar, insertar } from "./servidor.ts";
import { Barra, Campo, Lista, Meses, Opciones } from "./ui.tsx";

type V = Record<string, any>;
/** t: g = gasto, p = proyecto, f = gasto fijo. v.id existe solo al editar. */
export type Borrador = { t: "g" | "p" | "f"; v: V };

/** Quién financia por defecto: lo mismo que el último gasto de ese año y esa categoría. */
function financia(ctx: Ctx, categoria: string, anio: number) {
  const g = ctx.d.gastos.filter((x) => x.anio === anio && x.categoria === categoria);
  return g.sort((a, b) => a.mes - b.mes).at(-1)?.financia ?? "Datapar";
}
export function nuevoGasto(ctx: Ctx, p?: Proyecto): Borrador {
  const categoria = p?.categoria ?? ctx.d.categorias[0].nombre;
  return { t: "g", v: { descripcion: "", proveedor: "", categoria, proyecto_id: p?.id ?? "", moneda: "PYG", monto: "", fecha: ctx.hoy, debitado: "",
    financia: p?.financia ?? financia(ctx, categoria, anioDe(ctx.hoy)) } };
}
export const editarGasto = (ctx: Ctx, g: Gasto): Borrador => ({ t: "g", v: { ...g, fecha: g.fecha ?? "", proyecto_id: ctx.d.proyectos.some((p) => p.id === g.proyecto_id) ? g.proyecto_id : "",
  monto: num(g.monto, g.moneda === "PYG" ? 0 : 2), debitado: g.debitado_usd ? num(g.debitado_usd) : "" } });

const TITULO = { g: ["Nuevo gasto", "Editar gasto"], p: ["Nuevo proyecto", "Editar proyecto"], f: ["Nuevo gasto fijo", "Editar gasto fijo"] };

export function Cajon({ ctx, inicial, cerrar }: { ctx: Ctx; inicial: Borrador; cerrar: () => void }) {
  const { d, hoy } = ctx, { t } = inicial, id: string | undefined = inicial.v.id;
  const [v, setV] = useState<V>(inicial.v), [error, setError] = useState(""), [espera, setEspera] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("select, input")?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") return cerrar();
      if (e.key !== "Tab" || !ref.current) return; // el foco no sale del formulario
      const f = [...ref.current.querySelectorAll<HTMLElement>("button, input, select")].filter((x) => !(x as HTMLButtonElement).disabled);
      const [a, b] = e.shiftKey ? [f[0], f.at(-1)] : [f.at(-1), f[0]];
      if (document.activeElement === a) { e.preventDefault(); b?.focus(); }
    };
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("keydown", tecla); antes?.focus?.(); };
  }, []);

  const pon = (o: V) => { setV({ ...v, ...o }); setError(""); };
  const c = (k: string) => ({ value: v[k] ?? "", onChange: (e: { target: { value: string } }) => pon({ [k]: e.target.value }) });
  const categorias = d.categorias.map((x) => x.nombre);
  const terminar = async (accion: () => Promise<unknown>, aviso: string, deshacer?: () => Promise<unknown>, luego?: () => void) => {
    setEspera(true);
    const e = await ctx.hacer(accion, aviso, deshacer);
    if (e) { setEspera(false); return setError(e); }
    cerrar(); luego?.();
  };

  const original_ = id && t === "g" ? d.gastos.find((g) => g.id === id) : undefined;
  const proy = t === "g" ? d.proyectos.find((p) => p.id === v.proyecto_id) : undefined;
  const monto = leerMonto(v.monto), debitado = leerMonto(v.debitado);
  // Si el pago no cambió, vale la conversión ya guardada.
  const igual = original_ && original_.moneda === v.moneda && Math.abs(original_.monto - monto) < 0.005 && (original_.fecha ?? "") === v.fecha && (original_.debitado_usd ?? 0) === debitado;
  const cot = t === "g" ? (igual && original_.cot_fecha ? { fecha: original_.cot_fecha, usd_gs: original_.cot_usd!, brl_gs: original_.cot_brl!, futura: false, exacta: original_.cot_fecha === v.fecha } : cotizacionPara(d.cotizaciones, v.fecha, hoy)) : null;
  const valor = t !== "g" ? 0 : igual ? original_.usd : convertir({ moneda: v.moneda as Moneda, monto, debitado }, cot);
  const anioGasto = proy ? proy.anio : v.fecha && !original_?.fijo_id ? anioDe(v.fecha) : original_?.anio ?? ctx.anio;

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (espera) return;
    if (t === "g") return guardarGasto();
    const nombre = String(v.nombre).trim();
    if (!nombre) return setError(t === "p" ? "Falta el nombre del proyecto." : "Falta el nombre de la herramienta o servicio.");
    const n = leerMonto(t === "p" ? v.previsto : v.monto);
    if (!(n > 0)) return setError(t === "p" ? "Escribe un previsto mayor que cero." : "Escribe un monto mayor que cero.");
    if (t === "p") {
      const fila = { nombre, previsto: n, mes: Number(v.mes) || null, categoria: v.categoria, estado: v.estado, financia: String(v.financia).trim(), nota: String(v.nota).trim() };
      let nuevo = "";
      return void (id ? terminar(() => cambiar("proyectos", id, fila), `Cambios guardados en ${nombre}.`)
        : terminar(async () => { nuevo = await insertar("proyectos", { ...fila, anio: ctx.anio }); }, `${nombre} agregado a ${ctx.anio}.`, () => eliminar("proyectos", nuevo)));
    }
    const desde = Number(v.desde), hasta = Number(v.hasta);
    if (hasta < desde) return setError("El mes final no puede ser anterior al inicial.");
    // Al activarlo empieza desde hoy: no completa meses anteriores por su cuenta.
    const fila = { nombre, monto: n, categoria: v.categoria, desde, hasta, dia: Number(v.dia), auto_desde: v.modo === "auto" ? v.auto_desde ?? hoy : null, conexion: v.modo === "conexion" };
    let nuevo = "";
    void (id ? terminar(() => cambiar("fijos", id, fila), `Cambios guardados en ${nombre}.`)
      : terminar(async () => { nuevo = await insertar("fijos", { ...fila, anio: ctx.anio }); }, `${nombre} agregado a los gastos fijos.`, () => eliminar("fijos", nuevo)));
  };

  const guardarGasto = () => {
    const descripcion = String(v.descripcion).trim();
    if (!descripcion) return setError("Falta la descripción.");
    if (!v.fecha && !(original_ && !original_.fecha)) return setError("Falta la fecha de pago.");
    if (ctx.bloqueado(anioGasto)) return setError(`El año ${anioGasto} es histórico: solo Coordinación puede cargar en él.`);
    if (v.moneda !== "USD" && !cot && !debitado) return setError("No hay cotización para esa fecha. Usa dólares o el monto debitado.");
    if (!(monto > 0) || !(valor > 0)) return setError("Escribe un monto mayor que cero.");
    const fila = { descripcion, proveedor: String(v.proveedor).trim(), categoria: v.categoria, proyecto_id: v.proyecto_id || null, moneda: v.moneda, monto,
      debitado_usd: debitado || null, fecha: v.fecha || null, financia: String(v.financia).trim() };
    const pasa = proy && proy.id !== original_?.proyecto_id && (proy.estado === "Por aprobar" || proy.estado === "Aprobado");
    const donde = proy ? proy.nombre + (pasa ? ", que pasó a En curso" : "") : String(anioGasto);
    const luego = () => { if (anioGasto !== ctx.anio) ctx.ir("gastos", anioGasto); };
    if (id) return void terminar(() => cambiar("gastos", id, fila), `Gasto actualizado: ${usd(valor)} en ${donde}.`, undefined, luego);
    let nuevo = "";
    void terminar(async () => { nuevo = await insertar("gastos", { ...fila, anio: anioGasto, mes: Number(v.fecha.slice(5, 7)) }); }, `Gasto guardado: ${usd(valor)} en ${donde}.`,
      async () => { await eliminar("gastos", nuevo); if (proy?.estado === "Por aprobar") await cambiar("proyectos", proy.id, { estado: "Por aprobar" }); }, luego);
  };

  const financian = [...new Set(["Datapar", ...d.proyectos.map((p) => p.financia), ...d.gastos.map((g) => g.financia)])];
  const Financia = <><Campo t="Quién lo financia" list="financian" required {...c("financia")} /><datalist id="financian">{financian.map((f) => <option key={f} value={f} />)}</datalist></>;
  const lleva = proy ? sumar(d.gastos.filter((g) => g.proyecto_id === proy.id && g.id !== id), (g) => g.usd) : 0, llega = lleva + valor;

  return (
    <div className="fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <form ref={ref} className="cajon" role="dialog" aria-modal="true" aria-label={TITULO[t][id ? 1 : 0]} onSubmit={guardar}>
        <div className="fila entre"><h2 style={{ fontSize: 22, fontWeight: 600 }}>{TITULO[t][id ? 1 : 0]}</h2><button type="button" className="b g" onClick={cerrar}>Cerrar</button></div>
        {t === "g" && <>
          <Lista t="¿A qué proyecto pertenece?" value={v.proyecto_id} onChange={(e) => { const p = d.proyectos.find((x) => x.id === e.target.value); pon({ proyecto_id: e.target.value, ...(p ? { categoria: p.categoria, financia: p.financia } : {}) }); }}>
            <option value="">Ninguno, es un gasto general</option>
            {d.proyectos.filter((p) => p.id === v.proyecto_id || (p.estado !== "Cancelado" && !ctx.bloqueado(p.anio)))
              .sort((a, b) => Number(b.anio === ctx.anio) - Number(a.anio === ctx.anio) || b.anio - a.anio || a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.anio} · {p.nombre}</option>)}</Lista>
          {proy && <div className="caja"><strong style={{ fontWeight: 600 }}>{proy.nombre}</strong><Barra parte={llega} total={proy.previsto} color={llega > proy.previsto + 0.005 ? "var(--over)" : undefined} />
            <span style={{ fontSize: 14 }}>Lleva {usd(lleva)} de {usd(proy.previsto)}. Con este gasto llega a {usd(llega)}{llega > proy.previsto + 0.005 ? `, ${usd(llega - proy.previsto)} por encima.` : ` (${num((llega / proy.previsto) * 100, 0)}%).`}</span></div>}
          <Campo t="Descripción" {...c("descripcion")} /><Campo t="Proveedor" {...c("proveedor")} />
          <div className="rejilla">
            <Lista t="Categoría" value={v.categoria} onChange={(e) => pon({ categoria: e.target.value, ...(!proy && !id ? { financia: financia(ctx, e.target.value, anioGasto) } : {}) })}><Opciones de={categorias} /></Lista>
            <Lista t="Moneda" {...c("moneda")}><option value="PYG">Guaraníes</option><option value="USD">Dólares</option><option value="BRL">Reales</option></Lista>
            <Campo t="Monto" inputMode="decimal" {...c("monto")} /><Campo t="Fecha de pago" type="date" min="2020-01-01" max="2100-12-31" {...c("fecha")} />{Financia}</div>
          <Campo t="Dólares debitados por el banco o la tarjeta (opcional)" inputMode="decimal" {...c("debitado")} />
          <div aria-live="polite" className="caja" style={{ gap: 4 }}><span>{original(monto, v.moneda)} equivalen a</span><strong style={{ fontSize: 32, lineHeight: 1.15, letterSpacing: "-0.02em" }}>{usd(valor)}</strong>
            <span className="mu" style={{ fontSize: 14 }}>{debitado ? "Monto real debitado, sin usar cotización." : v.moneda === "USD" ? "Pago en dólares, sin conversión." : !cot ? "Sin cotización para esa fecha."
              : (v.moneda === "PYG" ? `1 dólar = Gs. ${num(cot.usd_gs)}` : `1 real = Gs. ${num(cot.brl_gs)} y 1 dólar = Gs. ${num(cot.usd_gs)}`) + (cot.futura ? `. Pago a futuro: se usa la última cotización del día de carga, la del ${fechaLarga(cot.fecha)}.`
                : `. Banco Central, ${fechaLarga(cot.fecha)}${cot.exacta ? "." : ", la última disponible para esa fecha."}`)} Se suma a {anioGasto}{proy ? " por el proyecto." : "."}</span></div>
        </>}
        {t === "p" && <><Campo t="Nombre del proyecto" {...c("nombre")} /><div className="rejilla"><Campo t="Previsto en US$" inputMode="decimal" {...c("previsto")} />
          <Lista t="Mes" {...c("mes")}><option value="0">Por definir</option><Meses /></Lista><Lista t="Categoría" {...c("categoria")}><Opciones de={categorias} /></Lista>
          <Lista t="Estado" {...c("estado")}><Opciones de={ESTADOS} /></Lista>{Financia}</div><Campo t="Nota" {...c("nota")} /></>}
        {t === "f" && <><Campo t="Herramienta o servicio" {...c("nombre")} /><div className="rejilla"><Campo t="Monto mensual en US$" inputMode="decimal" {...c("monto")} /><Lista t="Categoría" {...c("categoria")}><Opciones de={categorias} /></Lista>
          <Lista t="Desde" {...c("desde")}><Meses /></Lista><Lista t="Hasta" {...c("hasta")}><Meses /></Lista>
          <Lista t="Cómo se registra" {...c("modo")}><option value="auto">Solo, con este monto</option><option value="manual">Lo confirmo cada mes</option><option value="conexion">Desde Meta y Google Ads</option></Lista>
          {v.modo === "auto" && <Lista t="Día de cobro" {...c("dia")}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Lista>}</div>
          <p className="mu" style={{ fontSize: 14 }}>{v.modo === "auto" ? "El día de cobro se carga con este monto, sin que nadie confirme. Úsalo si el precio no cambia." : v.modo === "conexion" ? "El monto queda como previsto. Lo gastado se lee de las cuentas conectadas en Ajustes." : "Cada mes queda por confirmar, para que cargues el monto real."}</p></>}
        {error && <p role="alert" className="alerta">{error}</p>}
        <button className="b" style={{ minHeight: 48 }} disabled={espera}>{espera ? "Guardando…" : id ? "Guardar cambios" : "Guardar"}</button>
      </form>
    </div>
  );
}
