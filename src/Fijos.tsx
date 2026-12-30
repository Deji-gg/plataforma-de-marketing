import { useState } from "react";
import type { Ctx } from "./App.tsx";
import { editarGasto } from "./Cajon.tsx";
import { fechaCorta, leerMonto, MESL, num, usd } from "./formato.ts";
import { type Fijo, seRegistra, sumar, vence } from "./modelo.ts";
import { cambiar, eliminar, insertar, restaurar } from "./servidor.ts";
import { Meses, Titulo } from "./ui.tsx";

export function Fijos({ ctx, mesInicial }: { ctx: Ctx; mesInicial: number }) {
  const { d, anio } = ctx;
  const [mes, setMes] = useState(mesInicial), [montos, setMontos] = useState<Record<string, string>>({}), [ocupado, setOcupado] = useState("");
  const lista = d.fijos.filter((f) => f.anio === anio && f.desde <= mes && f.hasta >= mes).sort((a, b) => a.nombre.localeCompare(b.nombre));

  const anuncios = (m: number) => sumar(d.gastos.filter((g) => g.origen && g.anio === anio && g.mes === m), (g) => g.usd);
  const confirmar = async (f: Fijo, texto: string) => {
    const monto = leerMonto(texto);
    if (!monto) return ctx.avisar(`Escribe un monto mayor que cero para ${f.nombre}.`);
    setOcupado(f.id);
    let id = "";
    await ctx.hacer(async () => {
      id = await insertar("gastos", { anio, mes, descripcion: f.nombre, categoria: f.categoria, fijo_id: f.id, moneda: "USD", monto, financia: "Datapar" });
    }, `${f.nombre} confirmado por ${usd(monto)}.`, () => eliminar("gastos", id));
    setOcupado("");
  };
  const quitar = (f: Fijo) => f.desde < mes
    ? ctx.hacer(() => cambiar("fijos", f.id, { hasta: mes - 1 }), `${f.nombre} ya no se genera desde ${MESL[mes - 1].toLowerCase()}.`, () => cambiar("fijos", f.id, { hasta: f.hasta }))
    : ctx.hacer(() => eliminar("fijos", f.id), `${f.nombre} eliminado de los gastos fijos.`, () => restaurar("fijos", f.id));

  return (
    <>
      <Titulo t={`Gastos fijos ${anio}`}>
        <select aria-label="Mes" className="i" style={{ width: 170 }} value={mes} onChange={(e) => setMes(Number(e.target.value))}><Meses /></select>
        <button className="b" onClick={() => ctx.abrir({ t: "f", v: { nombre: "", monto: "", categoria: "Herramientas", desde: String(mes), hasta: "12", dia: "1", modo: "auto" } })}>Agregar gasto fijo</button></Titulo>
      <p className="mu" style={{ maxWidth: 680 }}>Los automáticos se registran solos el día de cobro. Los demás esperan que confirmes el monto. Si quitas uno, deja de generarse desde el mes elegido y lo ya pagado se conserva.</p>
      <section className="c" style={{ padding: "6px 24px" }}>
        {lista.map((f) => {
          const g = d.gastos.find((x) => x.fijo_id === f.id && x.mes === mes), k = `${f.id}-${mes}`, v = montos[k] ?? num(f.monto);
          return (
            <div key={f.id} className="linea">
              <div style={{ flex: "1 1 200px" }}><strong style={{ fontWeight: 600 }}>{f.nombre}</strong><div className="mu" style={{ fontSize: 14 }}>{f.categoria}, {usd(f.monto)} por mes, {f.conexion ? "leído de las cuentas de anuncios" : f.auto_desde ? `automático el día ${f.dia}` : "se confirma a mano"}</div></div>
              {g ? <><span className="chip ok">{g.automatico ? "Registrado solo" : "Confirmado"}, {usd(g.usd)}</span>
                <button key="corregir" className="b t" onClick={() => ctx.abrir(editarGasto(ctx, g))}>Corregir pago</button></>
                : f.conexion ? <span className="chip gris">Meta y Google: {usd(anuncios(mes))}</span>
                : seRegistra(f, mes, ctx.hoy) ? <span className="chip gris">Se registra solo el {fechaCorta(vence(f, mes))}</span> : <>
                <label className="fila">US$ <input className="i" aria-label={`Monto de ${f.nombre}`} inputMode="decimal" style={{ width: 110, textAlign: "right" }} value={v} onChange={(e) => setMontos({ ...montos, [k]: e.target.value })} /></label>
                <button key="confirmar" className="b" disabled={ocupado === f.id} onClick={() => void confirmar(f, v)}>Confirmar</button></>}
              <div style={{ display: "flex" }}>
                <button className="b t" onClick={() => ctx.abrir({ t: "f", v: { ...f, monto: num(f.monto), desde: String(f.desde), hasta: String(f.hasta), dia: String(f.dia), modo: f.conexion ? "conexion" : f.auto_desde ? "auto" : "manual" } })}>Editar</button>
                <button className="b t x" onClick={() => void quitar(f)}>Quitar</button></div>
            </div>);
        })}
        {!lista.length && <p style={{ padding: "20px 0" }}>No hay gastos fijos en este mes.</p>}
      </section>
    </>
  );
}
