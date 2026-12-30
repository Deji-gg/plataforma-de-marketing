import { useState } from "react";
import type { Ctx } from "./App.tsx";
import { nuevoGasto } from "./Cajon.tsx";
import { MESL, num, usd } from "./formato.ts";
import { cuenta, DEFINICION, type Estado, ESTADOS, type Proyecto, sumar } from "./modelo.ts";
import { ElegirCategoria } from "./Resumen.tsx";
import { cambiar, eliminar, restaurar } from "./servidor.ts";
import { Barra, Opciones, Titulo } from "./ui.tsx";

const COLOR: Record<Estado, string> = {
  "Por aprobar": "var(--mu)", Aprobado: "var(--si)", "En curso": "var(--pr)", Finalizado: "var(--oki)", Pausado: "var(--wai)", Cancelado: "var(--noi)",
};
const EFECTO: Partial<Record<Estado, string>> = {
  Cancelado: " Su previsto ya no suma.", Pausado: " Su presupuesto sigue reservado.", "Por aprobar": " Su previsto no suma hasta aprobarlo.",
};

export function Proyectos({ ctx }: { ctx: Ctx }) {
  const { d, anio, puede, filtros: { categoria } } = ctx;
  const [lleva, setLleva] = useState(""), [sobre, setSobre] = useState("");
  const lista = d.proyectos.filter((p) => p.anio === anio && (!categoria || p.categoria === categoria)).sort((a, b) => (a.mes ?? 13) - (b.mes ?? 13) || a.nombre.localeCompare(b.nombre));

  const mover = (id: string, estado: Estado) => {
    const p = lista.find((x) => x.id === id);
    if (!p || p.estado === estado || !puede) return;
    ctx.ajustar((x) => ({ ...x, proyectos: x.proyectos.map((y) => (y.id === id ? { ...y, estado } : y)) }));
    void ctx.hacer(() => cambiar("proyectos", id, { estado }), `${p.nombre} pasó a ${estado}.${EFECTO[estado] ?? ""}`, () => cambiar("proyectos", id, { estado: p.estado }));
  };

  const tarjeta = (p: Proyecto) => {
    const g = d.gastos.filter((x) => x.proyecto_id === p.id), r = sumar(g, (x) => x.usd), over = r > p.previsto + 0.005, falta = p.estado === "Finalizado" && !r;
    return (
      <article key={p.id} className="tarjeta" draggable={puede} onDragStart={(e) => { e.dataTransfer.setData("text/plain", p.id); e.dataTransfer.effectAllowed = "move"; setLleva(p.id); }} onDragEnd={() => { setLleva(""); setSobre(""); }}>
        <h3>{p.nombre}</h3>
        <span className="chico mu">{p.mes ? MESL[p.mes - 1] : "Mes por definir"} · {p.financia}</span>
        <span className="n" style={{ fontSize: 14 }}><strong style={{ fontWeight: 600 }}>{usd(r)}</strong> de {usd(p.previsto)}</span>
        <Barra parte={r} total={p.previsto} alto={8} color={over ? "var(--over)" : undefined} />
        {(over || falta || p.nota) && <span className="chico" style={{ color: over || falta ? "var(--wai)" : "var(--mu)" }}>{over ? `Excedido por ${usd(r - p.previsto)}` : falta ? "Falta cargar el gasto" : p.nota}</span>}
        {g.length > 0 && ctx.yo.rol !== "direccion" && <button className="b t" style={{ alignSelf: "flex-start", padding: 0 }} onClick={() => ctx.ir("gastos", anio, { proyecto: p.id })}>{g.length === 1 ? "Ver 1 gasto" : `Ver ${g.length} gastos`}</button>}
        {puede && <>
          <select className="i" aria-label={`Estado de ${p.nombre}`} value={p.estado} onChange={(e) => mover(p.id, e.target.value as Estado)}><Opciones de={ESTADOS} /></select>
          <div className="acciones">
            <button className="b t" disabled={p.estado === "Cancelado"} onClick={() => ctx.abrir(nuevoGasto(ctx, p))}>Cargar gasto</button>
            <button className="b t" onClick={() => ctx.abrir({ t: "p", v: { ...p, previsto: num(p.previsto), mes: String(p.mes ?? 0) } })}>Editar</button>
            <button className="b t x" onClick={() => void ctx.hacer(() => eliminar("proyectos", p.id), `${p.nombre} eliminado.${g.length ? " Sus gastos quedan como generales." : ""}`, () => restaurar("proyectos", p.id))}>Eliminar</button>
          </div></>}
      </article>
    );
  };

  return (
    <>
      <Titulo t={`Proyectos ${anio}`}><ElegirCategoria ctx={ctx} />
        {puede && <button className="b" onClick={() => ctx.abrir({ t: "p", v: { nombre: "", previsto: "", mes: "0", categoria: categoria || d.categorias[0].nombre, estado: "Por aprobar", financia: "Datapar", nota: "" } })}>Nuevo proyecto</button>}</Titulo>
      <p className="mu">{lista.length === 1 ? "1 proyecto" : `${lista.length} proyectos`}, {usd(sumar(lista.filter(cuenta), (p) => p.previsto))} previstos.{puede && " Arrastra una tarjeta a otra columna o cambia su estado en la lista."}</p>
      <div className="kanban"><div>{ESTADOS.map((e) => {
        const c = lista.filter((p) => p.estado === e);
        return (
          <section key={e} aria-label={e} className={"col" + (lleva && sobre === e ? " sobre" : "")}
            onDragOver={(ev) => { if (puede && lleva) { ev.preventDefault(); setSobre(e); } }} onDrop={(ev) => { ev.preventDefault(); if (lleva) mover(lleva, e); setLleva(""); setSobre(""); }}>
            <header>
              <div className="fila" style={{ gap: 8, fontSize: 16 }}><span style={{ width: 10, height: 10, borderRadius: 99, background: COLOR[e] }} /><h2 style={{ fontSize: 16, fontWeight: 600, flex: 1 }}>{e}</h2><span style={{ fontWeight: 600 }}>{c.length}</span></div>
              <span className="mu">{DEFINICION[e]}</span><span style={{ fontWeight: 500 }}>{usd(sumar(c, (p) => p.previsto), 0)}</span>
            </header>
            <div className="tarjetas">{c.map(tarjeta)}</div>
            {!c.length && <p className="mu" style={{ textAlign: "center", padding: "18px 8px", fontSize: 14 }}>Sin proyectos</p>}
          </section>
        );
      })}</div></div>
    </>
  );
}
