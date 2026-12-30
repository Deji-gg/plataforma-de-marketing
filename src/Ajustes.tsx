import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Ctx } from "./App.tsx";
import { fechaLarga, hoy, leerMonto, num, original, usd } from "./formato.ts";
import { fallaConexion, type Moneda, type Perfil, type Rol } from "./modelo.ts";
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

function Anuncios({ ctx }: { ctx: Ctx }) {
  const [n, setN] = useState({ cuenta: "", clave: "" }), [script, setScript] = useState(""), [error, setError] = useState(""), [espera, setEspera] = useState(false);
  const de = (p: string) => ctx.d.conexiones.find((c) => c.plataforma === p);
  const pedir = async <T,>(cuerpo: object) => {
    setEspera(true); setError("");
    const r = await funcion<T>("anuncios", cuerpo);
    setEspera(false);
    if (r.error) { setError(r.error); return null; }
    return r;
  };
  const listo = (aviso: string) => ctx.hacer(async () => {}, aviso);
  const meta = async (e: FormEvent) => {
    e.preventDefault();
    const r = await pedir<{ moneda: Moneda | null; monto: number }>({ accion: "meta", ...n });
    if (!r) return;
    setN({ cuenta: "", clave: "" });
    await funcion("anuncios", { accion: "actualizar" });
    void listo(r.moneda ? `Meta Ads conectado. Gasto de los últimos 30 días: ${original(r.monto, r.moneda)}.` : "Meta Ads conectado. No tuvo gasto en los últimos 30 días.");
  };
  const google = async () => { const r = await pedir<{ script: string }>({ accion: "google" }); if (r) { setScript(r.script); if (!de("google")) void listo("Script listo. Cópialo en Google Ads."); } };
  const copiar = async () => { try { await navigator.clipboard.writeText(script); ctx.avisar("Script copiado."); } catch { ctx.avisar("No se pudo copiar. Selecciona el texto y cópialo a mano."); } };
  const quitar = async (plataforma: string, nombre: string) => { if (await pedir({ accion: "quitar", plataforma })) { setScript(""); void listo(`${nombre} desconectado. Lo ya cargado se conserva.`); } };
  const Estado = ({ p, nombre }: { p: string; nombre: string }) => {
    const c = de(p), falla = c && fallaConexion(c);
    return <div className="fila entre"><h3 style={{ fontWeight: 600 }}>{nombre} <span className={"chip" + (c?.leida_en && !falla ? " ok" : " gris")}>{!c ? "Sin conectar" : falla ? "Con problemas" : c.leida_en ? `Al día, ${fechaLarga(hoy(new Date(c.leida_en)))}` : "Esperando los primeros datos"}</span></h3>
      {c && <button className="b t x" disabled={espera} onClick={() => void quitar(p, nombre)}>Desconectar</button>}</div>;
  };
  return (
    <section className="c pila"><h2 className="h2">Cuentas de anuncios</h2>
      <p className="mu">El gasto real de cada mes se carga solo desde 2027 en Publicidad digital. Si corriges un monto a mano, se respeta tu corrección.</p>
      {error && <p role="alert" className="alerta">{error}</p>}
      <Estado p="meta" nombre="Meta Ads" />
      {(!de("meta") || de("meta")?.error) && <><details><summary style={{ cursor: "pointer", fontWeight: 500 }}>Cómo obtener la clave de acceso</summary>
        <ol style={{ margin: "10px 0 0", paddingLeft: 22, display: "grid", gap: 6 }}>
          <li>En <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">Meta for Developers</a> crea una app con el caso de uso de la API de marketing y elige el portafolio comercial de la empresa.</li>
          <li>En la <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer">configuración del negocio</a>, abre Usuarios, Usuarios del sistema, y agrega uno con acceso de empleado.</li>
          <li>Asígnale dos activos: la app y la cuenta publicitaria. En la cuenta alcanza con el permiso para ver el rendimiento.</li>
          <li>Pulsa Generar token, elige la app, caducidad Nunca y solo el permiso ads_read. Copia la clave: Meta la muestra una sola vez.</li>
          <li>Pégala aquí junto con el número de la cuenta, que está en el Administrador de anuncios. No la envíes por chat ni por correo.</li></ol></details>
      <form className="rejilla" onSubmit={meta}>
        <Campo t="Número de la cuenta publicitaria" required value={n.cuenta} onChange={(e) => setN({ ...n, cuenta: e.target.value })} />
        <Campo t="Clave de acceso" type="password" autoComplete="off" required value={n.clave} onChange={(e) => setN({ ...n, clave: e.target.value })} />
        <button className="b" disabled={espera}>Conectar Meta Ads</button></form></>}
      <Estado p="google" nombre="Google Ads" />
      <div className="fila"><button className="b g" disabled={espera} onClick={() => void google()}>{de("google") ? "Ver el script" : "Crear el script"}</button>{script && <button className="b" onClick={() => void copiar()}>Copiar script</button>}</div>
      {script && <><p>En Google Ads abre Herramientas, Acciones masivas, Secuencias de comandos. Crea una nueva con el botón +, reemplaza todo el texto por este, pulsa Autorizar y después Ejecutar. En la lista de secuencias, pon su frecuencia en Diaria.</p>
        <textarea className="i" readOnly rows={8} aria-label="Script para Google Ads" style={{ fontFamily: "monospace", fontSize: 13, height: "auto", padding: 12 }} value={script} onFocus={(e) => e.target.select()} /></>}
    </section>
  );
}

export const Ajustes = ({ ctx }: { ctx: Ctx }) => <><Titulo t="Ajustes" /><Usuarios ctx={ctx} /><Auspicios key={ctx.anio} ctx={ctx} /><Cotizaciones ctx={ctx} /><Anuncios ctx={ctx} /></>;
