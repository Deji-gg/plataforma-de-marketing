import { useEffect, useState } from "react";
import type { Ctx } from "./App.tsx";
import { editarGasto, nuevoGasto } from "./Cajon.tsx";
import { fechaCorta, MES, num, original, primerDia, ultimoDia, usd } from "./formato.ts";
import { filtrar, type Gasto, SIN_FILTROS, sumar } from "./modelo.ts";
import { eliminar, restaurar } from "./servidor.ts";
import { Campo, Lista, Meses, Titulo } from "./ui.tsx";

const PAGINA = 25;
const cotizacion = (g: Gasto) => g.moneda === "USD" ? "" : g.debitado_usd ? "monto debitado"
  : g.moneda === "PYG" ? `a Gs. ${num(g.cot_usd!)}` : `a R$ ${num(g.cot_usd! / g.cot_brl!, 4)}`;

export function Gastos({ ctx }: { ctx: Ctx }) {
  const { d, anio, puede, filtros: f, setFiltros } = ctx;
  const [tope, setTope] = useState(PAGINA);
  useEffect(() => setTope(PAGINA), [f, anio]);
  const proyecto = (id: string | null) => { const p = d.proyectos.find((x) => x.id === id); return p ? p.nombre : ""; };
  const base = filtrar(d.gastos.filter((g) => g.anio === anio), f, proyecto);
  const filas = f.categoria ? base.filter((g) => g.categoria === f.categoria) : base;
  const mes = Array.from({ length: 12 }, (_, i) => i + 1).find((m) => f.desde === primerDia(anio, m) && f.hasta === ultimoDia(anio, m));
  const chips = ["", ...d.categorias.map((c) => c.nombre)].map((c) => ({ c, n: c ? base.filter((g) => g.categoria === c).length : base.length })).filter((x) => !x.c || x.n || x.c === f.categoria);

  return (
    <>
      <Titulo t={`Gastos ${anio}`}>{puede && <button className="b" onClick={() => ctx.abrir(nuevoGasto(ctx))}>Nuevo gasto</button>}</Titulo>
      <div className="filtros" role="group" aria-label="Filtrar por categoría">{chips.map(({ c, n }) => (
        <button key={c} aria-pressed={f.categoria === c} onClick={() => setFiltros({ categoria: c })}>{c || "Todas"} ({n})</button>))}</div>
      <div className="c rejilla" style={{ padding: 18, gridTemplateColumns: "repeat(auto-fit, minmax(min(145px, 100%), 1fr))" }}>
        <Campo t="Buscar" placeholder="Gasto o proveedor" value={f.texto} onChange={(e) => setFiltros({ texto: e.target.value })} />
        <Lista t="Proyecto" value={f.proyecto} onChange={(e) => setFiltros({ proyecto: e.target.value })}><option value="">Todos</option><option value="-">Gastos generales</option>
          {d.proyectos.filter((p) => p.anio === anio).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Lista>
        <Lista t="Mes" value={mes ?? ""} onChange={(e) => { const m = Number(e.target.value); setFiltros(m ? { desde: primerDia(anio, m), hasta: ultimoDia(anio, m) } : { desde: "", hasta: "" }); }}><option value="">Todo el año</option><Meses /></Lista>
        <Campo t="Desde" type="date" value={f.desde} onChange={(e) => setFiltros({ desde: e.target.value })} />
        <Campo t="Hasta" type="date" value={f.hasta} onChange={(e) => setFiltros({ hasta: e.target.value })} />
        {Object.values(f).some(Boolean) && <button className="b g" onClick={() => setFiltros(SIN_FILTROS)}>Limpiar filtros</button>}
      </div>
      <section className="c" style={{ padding: "12px 16px 16px" }}>
        <p style={{ margin: "8px 10px", fontWeight: 500 }}>{filas.length === 1 ? "1 gasto" : `${filas.length} gastos`}, {usd(sumar(filas, (g) => g.usd))} en total</p>
        {filas.length ? <div className="tabla"><table><thead><tr><th>Pago</th><th>Gasto</th><th>Proyecto</th><th className="n">Monto original</th><th className="n">En dólares</th><th>Financia</th>{puede && <th>Acciones</th>}</tr></thead>
          <tbody>{filas.slice(0, tope).map((g) => (
            <tr key={g.id}>
              <td style={{ whiteSpace: "nowrap" }}>{g.fecha ? fechaCorta(g.fecha) : `${MES[g.mes - 1]} ${g.anio}`}</td>
              <th scope="row">{g.descripcion}<span className="sub">{[g.categoria, g.proveedor, g.origen ? "Leído de la cuenta" : g.automatico && "Registrado solo"].filter(Boolean).join(" · ")}</span></th>
              <td>{proyecto(g.proyecto_id) || "Gasto general"}</td>
              <td className="n">{original(g.monto, g.moneda)}<span className="sub">{cotizacion(g)}</span></td>
              <td className="n">{usd(g.usd)}</td><td>{g.financia}</td>
              {puede && <td><div style={{ display: "flex" }}>
                <button className="b t" onClick={() => ctx.abrir(editarGasto(ctx, g))}>Editar</button>
                <button className="b t x" onClick={() => void ctx.hacer(() => eliminar("gastos", g.id), `Gasto eliminado: ${g.descripcion}.${g.fijo_id ? " Vuelve a quedar por confirmar." : ""}`, () => restaurar("gastos", g.id))}>Eliminar</button></div></td>}
            </tr>))}</tbody></table></div>
          : <p style={{ padding: "20px 10px" }}>{Object.values(f).some(Boolean) ? "Ningún gasto coincide con los filtros." : `Todavía no hay gastos en ${anio}.`}</p>}
        {filas.length > tope && <button className="b g" style={{ margin: "14px 10px 0" }} onClick={() => setTope(tope + PAGINA)}>Ver más ({filas.length - tope})</button>}
      </section>
    </>
  );
}
