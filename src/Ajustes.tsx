import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Ctx } from "./App.tsx";
import { fechaLarga, leerMonto, num, usd } from "./formato.ts";
import type { Perfil, Rol } from "./modelo.ts";
import { eliminar, funcion, insertar, restaurar, sb } from "./servidor.ts";
import { Campo, Lista, Titulo } from "./ui.tsx";

const Roles = () => <><option value="equipo">Equipo de marketing</option><option value="coordinacion">Coordinación</option><option value="direccion">Dirección</option></>;

function Usuarios({ ctx }: { ctx: Ctx }) {
  const [lista, setLista] = useState<Perfil[]>([]), [n, setN] = useState({ nombre: "", correo: "", rol: "equipo" });
  const [clave, setClave] = useState<{ de: string; clave: string } | null>(null), [error, setError] = useState(""), [espera, setEspera] = useState(false);
  const leer = useCallback(async () => { const { data } = await sb.from("perfiles").select("*").order("nombre"); setLista(data ?? []); }, []);
  useEffect(() => void leer(), [leer]);
  const pedir = async (cuerpo: object, de: string, aviso = "") => {
    setEspera(true); setError(""); setClave(null);
    const r = await funcion<{ clave?: string }>("usuarios", cuerpo);
    setEspera(false);
    if (r.error) { setError(r.error); void leer(); return false; }
    if (r.clave) setClave({ de, clave: r.clave });
    if (aviso) ctx.avisar(aviso);
    void leer(); return true;
  };
  const crear = async (e: FormEvent) => { e.preventDefault(); if (await pedir({ accion: "crear", ...n }, n.nombre)) setN({ nombre: "", correo: "", rol: "equipo" }); };
  const permiso = (p: Perfil, o: Partial<Perfil>, aviso: string) => pedir({ accion: "permiso", id: p.id, rol: p.rol, activo: p.activo, ...o }, p.nombre, aviso);
  return (
    <section className="c pila"><h2 className="h2">Usuarios</h2>
      <form className="rejilla" onSubmit={crear}>
        <Campo t="Nombre" required value={n.nombre} onChange={(e) => setN({ ...n, nombre: e.target.value })} />
        <Campo t="Correo" type="email" required value={n.correo} onChange={(e) => setN({ ...n, correo: e.target.value })} />
        <Lista t="Permiso" value={n.rol} onChange={(e) => setN({ ...n, rol: e.target.value })}><Roles /></Lista>
        <button className="b" disabled={espera}>Crear usuario</button></form>
      {error && <p role="alert" className="alerta">{error}</p>}
      {clave && <div role="status" className="caja"><span>Clave temporal de {clave.de}. Se muestra una sola vez; al entrar, deberá crear la suya.</span><code style={{ fontSize: 20, userSelect: "all" }}>{clave.clave}</code></div>}
      <div className="tabla"><table className="corta"><thead><tr><th>Persona</th><th>Permiso</th><th>Acciones</th></tr></thead><tbody>{lista.map((p) => {
        const yo = p.id === ctx.yo.id;
        return (
          <tr key={p.id}><th scope="row">{p.nombre}{!p.activo && <> <span className="chip gris">Sin acceso</span></>}<span className="sub">{p.correo}</span></th>
            <td><select className="i" aria-label={`Permiso de ${p.nombre}`} disabled={yo || espera} value={p.rol} onChange={(e) => void permiso(p, { rol: e.target.value as Rol }, `Permiso de ${p.nombre} actualizado.`)}><Roles /></select></td>
            <td>{yo ? <span className="mu">Eres tú</span> : <div style={{ display: "flex" }}>
              <button className="b t" disabled={espera} onClick={() => void pedir({ accion: "clave", id: p.id }, p.nombre)}>Clave temporal</button>
              <button className={"b t" + (p.activo ? " x" : "")} disabled={espera} onClick={() => void permiso(p, { activo: !p.activo }, p.activo ? `${p.nombre} ya no puede entrar.` : `${p.nombre} puede entrar otra vez.`)}>{p.activo ? "Quitar acceso" : "Dar acceso"}</button></div>}</td></tr>);
      })}</tbody></table></div>
    </section>
  );
}

function Auspicios({ ctx }: { ctx: Ctx }) {
  const [n, setN] = useState({ nombre: "", monto: "", recibido: "" });
  const lista = ctx.d.auspicios.filter((a) => a.anio === ctx.anio);
  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    const monto = leerMonto(n.monto), nombre = n.nombre.trim();
    if (!nombre || !monto) return ctx.avisar("Escribe el nombre y un monto mayor que cero.");
    let id = "";
    const x = await ctx.hacer(async () => { id = await insertar("auspicios", { anio: ctx.anio, nombre, monto, recibido: n.recibido === "si" }); }, `${nombre} agregado a ${ctx.anio}.`, () => eliminar("auspicios", id));
    if (!x) setN({ nombre: "", monto: "", recibido: "" });
  };
  return (
    <section className="c pila"><h2 className="h2">Auspicios {ctx.anio}</h2>
      {lista.map((a) => <div key={a.id} className="fila entre"><span>{a.nombre} <span className="mu">{a.recibido ? "(recibido)" : "(previsto)"}</span></span><span className="fila n">{usd(a.monto)}
        <button className="b t x" onClick={() => void ctx.hacer(() => eliminar("auspicios", a.id), `${a.nombre} eliminado.`, () => restaurar("auspicios", a.id))}>Eliminar</button></span></div>)}
      <form className="rejilla" onSubmit={agregar}>
        <Campo t="Quién aporta" value={n.nombre} onChange={(e) => setN({ ...n, nombre: e.target.value })} /><Campo t="Monto en US$" inputMode="decimal" value={n.monto} onChange={(e) => setN({ ...n, monto: e.target.value })} />
        <Lista t="Situación" value={n.recibido} onChange={(e) => setN({ ...n, recibido: e.target.value })}><option value="">Previsto</option><option value="si">Recibido</option></Lista>
        <button className="b g">Agregar auspicio</button></form>
    </section>
  );
}

function Cotizaciones({ ctx }: { ctx: Ctx }) {
  const [n, setN] = useState({ fecha: ctx.hoy, usd_gs: "", brl_gs: "" });
  const u = ctx.d.cotizaciones.at(-1);
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const usd_gs = leerMonto(n.usd_gs), brl_gs = leerMonto(n.brl_gs);
    if (!n.fecha || n.fecha > ctx.hoy || !(usd_gs > brl_gs) || !brl_gs) return ctx.avisar("Revisa la fecha y los dos valores en guaraníes.");
    const x = await ctx.hacer(async () => { const { error } = await sb.from("cotizaciones").upsert({ fecha: n.fecha, usd_gs, brl_gs, fuente: "Carga manual" }); if (error) throw error; },
      `Cotización del ${fechaLarga(n.fecha)} guardada. Los gastos ya cargados no cambian.`);
    if (!x) setN({ ...n, usd_gs: "", brl_gs: "" });
  };
  return (
    <section className="c pila"><h2 className="h2">Cotizaciones</h2>
      <p>{u ? `Última: ${fechaLarga(u.fecha)}. 1 dólar = Gs. ${num(u.usd_gs)}, 1 real = Gs. ${num(u.brl_gs)}.` : "Todavía no hay ninguna."} <span className="mu">Se traen solas del Banco Central. Solo carga una a mano si falta.</span></p>
      {ctx.d.errorCotizacion && <p className="aviso">El último intento con el Banco Central falló.</p>}
      <form className="rejilla" onSubmit={guardar}>
        <Campo t="Fecha" type="date" max={ctx.hoy} value={n.fecha} onChange={(e) => setN({ ...n, fecha: e.target.value })} />
        <Campo t="Guaraníes por dólar" inputMode="decimal" value={n.usd_gs} onChange={(e) => setN({ ...n, usd_gs: e.target.value })} />
        <Campo t="Guaraníes por real" inputMode="decimal" value={n.brl_gs} onChange={(e) => setN({ ...n, brl_gs: e.target.value })} />
        <button className="b g">Guardar cotización</button></form>
    </section>
  );
}

export const Ajustes = ({ ctx }: { ctx: Ctx }) => <><Titulo t="Ajustes" /><Usuarios ctx={ctx} /><Auspicios key={ctx.anio} ctx={ctx} /><Cotizaciones ctx={ctx} /></>;
