import { useState } from "react";
import type { Ctx } from "./App.tsx";
import { nuevoGasto } from "./Cajon.tsx";
import { MES, MESL, num, usd } from "./formato.ts";
import { cuenta, previstos, sumar } from "./modelo.ts";
import { Barra, Titulo } from "./ui.tsx";

export function ElegirCategoria({ ctx }: { ctx: Ctx }) {
  return (
    <select aria-label="Filtrar por categoría" className="i" style={{ width: 230 }} value={ctx.filtros.categoria} onChange={(e) => ctx.setFiltros({ categoria: e.target.value })}>
      <option value="">Todas las categorías</option>{ctx.d.categorias.map((c) => <option key={c.nombre}>{c.nombre}</option>)}
    </select>
  );
}
const Kpi = ({ t, v, s }: { t: string; v: string; s: string }) => <div className="c kpi"><span className="mu">{t}</span><strong>{v}</strong><span className="chico mu">{s}</span></div>;

export function Resumen({ ctx, mes, pendientes }: { ctx: Ctx; mes: number; pendientes: number }) {
  const { d, anio, filtros: { categoria } } = ctx;
  const [sel, setSel] = useState(mes);
  const en = (c: string) => !categoria || c === categoria;
  const plan = previstos(d, anio), real = d.gastos.filter((g) => g.anio === anio);
  const P = plan.filter((p) => en(p.categoria)), R = real.filter((g) => en(g.categoria));
  const tp = sumar(P, (p) => p.monto), tr = sumar(R, (g) => g.usd);
  const deAnio = d.proyectos.filter((p) => p.anio === anio && en(p.categoria));
  const canc = sumar(deAnio.filter((p) => p.estado === "Cancelado"), (p) => p.previsto);
  const sinMes = deAnio.filter((p) => !p.mes && cuenta(p));
  const meses = MES.map((t, i) => ({ t, p: sumar(P.filter((x) => x.mes === i + 1), (x) => x.monto), r: sumar(R.filter((x) => x.mes === i + 1), (x) => x.usd) }));
  const tope = Math.max(1, ...meses.map((m) => Math.max(m.p, m.r)));
  const txt = (m: { p: number; r: number }) => `${usd(m.r)} realizados de ${usd(m.p)} previstos`;

  const aus = d.auspicios.filter((a) => a.anio === anio), aporte = sumar(aus, (a) => a.monto);
  const cubiertos = real.filter((g) => g.financia !== "Datapar"), saldo = aporte - sumar(cubiertos, (g) => g.usd);
  const recibidos = aus.every((a) => a.recibido);

  return (
    <>
      <Titulo t={`Resumen ${anio}`}><ElegirCategoria ctx={ctx} />
        {ctx.puede && <button className="b" onClick={() => ctx.abrir(nuevoGasto(ctx))}>Nuevo gasto</button>}</Titulo>
      <div className="kpis">
        <div className="hero">
          <span className="suave">Realizado en {anio}</span>
          <div className="fila" style={{ alignItems: "baseline" }}><span className="grande">{usd(tr, 0)}</span><span className="suave" style={{ fontSize: 18 }}>de {usd(tp, 0)} previstos</span></div>
          <span className="barra" style={{ height: 12, background: "rgba(255,255,255,.22)" }}><span style={{ width: Math.min(100, tp ? (tr / tp) * 100 : 0) + "%", background: "#fff" }} /></span>
          <span className="suave">{num(tp ? (tr / tp) * 100 : 0, 0)}% ejecutado.{canc > 0 && ` No suma ${usd(canc, 0)} de proyectos cancelados.`}</span>
        </div>
        <Kpi t="Disponible" v={usd(tp - tr)} s="Previsto menos realizado" />
        <Kpi t={saldo < 0 ? "Auspicio excedido" : "Auspicio disponible"} v={usd(saldo)} s={`de ${usd(aporte, 0)} ${recibidos ? "recibidos" : "previstos"}`} />
        <Kpi t="Gastos fijos por confirmar" v={String(pendientes)} s={`${MESL[mes - 1]} de ${anio}`} />
      </div>
      <section className="c pila" aria-label="Gasto por mes">
        <div className="fila entre"><h2 className="h2">Previsto y realizado por mes</h2>
          <div className="fila chico"><span className="punto" style={{ background: "var(--prev)" }} />Previsto <span className="punto" style={{ background: "var(--real)" }} />Realizado</div></div>
        <p><strong style={{ fontWeight: 600 }}>{MESL[sel - 1]}:</strong> {txt(meses[sel - 1])}</p>
        <div className="meses">{meses.map((m, i) => (
          <button key={m.t} aria-pressed={sel === i + 1} aria-label={`${MESL[i]}: ${txt(m)}`} onMouseEnter={() => setSel(i + 1)} onFocus={() => setSel(i + 1)} onClick={() => setSel(i + 1)}>
            <span className="par"><span style={{ height: (m.p / tope) * 100 + "%", background: "var(--prev)" }} /><span style={{ height: (m.r / tope) * 100 + "%", background: "var(--real)" }} /></span>
            <span className="chico mu">{m.t}</span></button>
        ))}</div>
        {sinMes.length > 0 && <p className="caja">{usd(sumar(sinMes, (p) => p.previsto), 0)} previstos todavía no tienen mes: {sinMes.map((p) => p.nombre).join(", ")}.</p>}
      </section>
      <div className="dos">
        <section className="c pila"><h2 className="h2">Por categoría</h2>
          {d.categorias.map(({ nombre }) => {
            if (!en(nombre)) return null;
            const r = sumar(real.filter((g) => g.categoria === nombre), (g) => g.usd), p = sumar(plan.filter((x) => x.categoria === nombre), (x) => x.monto);
            if (!r && !p) return null;
            const over = r > p + 0.005;
            return (
              <div key={nombre} className="pila" style={{ gap: 6 }}>
                <div className="fila entre"><span style={{ fontWeight: 500 }}>{nombre}</span><span className="n">{usd(r)} <span className="mu">de {usd(p)}</span></span></div>
                <Barra parte={r} total={p} color={over ? "var(--over)" : undefined} />
                <span className="chico" style={{ color: over ? "var(--wai)" : "var(--mu)" }}>{over ? `Excedido por ${usd(r - p)}` : r > p - 0.005 ? "Ejecutado por completo" : `Quedan ${usd(p - r)}`}</span>
              </div>
            );
          })}</section>
        <section className="c pila"><h2 className="h2">Auspicios</h2>
          {aus.map((a) => <div key={a.id} className="fila entre n"><span>{a.nombre}{!a.recibido && " (previsto)"}</span><span>{usd(a.monto)}</span></div>)}
          {d.categorias.map(({ nombre }) => {
            const u = sumar(cubiertos.filter((g) => g.categoria === nombre), (g) => g.usd);
            return u > 0 && <div key={nombre} className="fila entre n"><span>Usado en {nombre.toLowerCase()}</span><span>{usd(-u)}</span></div>;
          })}
          <div className="fila entre n" style={{ fontWeight: 600, borderTop: "1px solid var(--ln)", paddingTop: 12 }}><span>Saldo</span><span>{usd(saldo)}</span></div>
        </section>
      </div>
    </>
  );
}
