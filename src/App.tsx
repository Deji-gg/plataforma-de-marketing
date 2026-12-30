import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ajustes } from "./Ajustes.tsx";
import { Cajon, type Borrador } from "./Cajon.tsx";
import { Fijos } from "./Fijos.tsx";
import { anioDe, fechaLarga, habilAnterior, hoy as hoyPy, mesDe, usd } from "./formato.ts";
import { Gastos } from "./Gastos.tsx";
import { anios, type Datos, fallaConexion, type Filtros, type Perfil, previstos, seRegistra, SIN_FILTROS, sumar } from "./modelo.ts";
import { Proyectos } from "./Proyectos.tsx";
import { Resumen } from "./Resumen.tsx";
import { cargar, funcion, mensaje, sb } from "./servidor.ts";
import { Barra, BotonTema, Icono } from "./ui.tsx";

export type Pantalla = "resumen" | "proyectos" | "gastos" | "fijos" | "ajustes";
/** Lo que comparten todas las pantallas. */
export type Ctx = {
  d: Datos; yo: Perfil; anio: number; hoy: string; puede: boolean; bloqueado: (anio: number) => boolean;
  filtros: Filtros; setFiltros: (f: Partial<Filtros>) => void;
  abrir: (b: Borrador) => void; ir: (p: Pantalla, anio?: number, f?: Partial<Filtros>) => void;
  /** Guarda, vuelve a leer los datos y avisa. Devuelve el error, si hubo. */
  hacer: (accion: () => Promise<unknown>, aviso: string, deshacer?: () => Promise<unknown>) => Promise<string | null>;
  avisar: (t: string) => void; ajustar: (f: (d: Datos) => Datos) => void;
};

const ROLES = {
  equipo: ["Equipo de marketing", "Carga y edita desde el año en curso. No ve salarios."],
  coordinacion: ["Coordinación", "Edita todos los años y ve los salarios."],
  direccion: ["Dirección", "Ve solo los resultados, salarios incluidos."],
} as const;
const NAV: [Pantalla, string, string][] = [
  ["resumen", "Resumen", "M4 11l8-7 8 7v9h-5v-6H9v6H4z"], ["proyectos", "Proyectos", "M3 6h6l2 2h10v11H3z"],
  ["gastos", "Gastos", "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"],
  ["fijos", "Gastos fijos", "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"],
  ["ajustes", "Ajustes", "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"],
];
const leerRuta = () => {
  const m = location.hash.match(/^#\/(\d{4})\/(\w+)$/);
  return { anio: m ? Number(m[1]) : 0, pantalla: (NAV.find((n) => n[0] === m?.[2])?.[0] ?? "resumen") as Pantalla };
};

export function App({ yo }: { yo: Perfil }) {
  const [d, setD] = useState<Datos | null>(null), [falla, setFalla] = useState(false);
  const [ruta, setRuta] = useState(leerRuta), [filtros, setF] = useState(SIN_FILTROS);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [toast, setToast] = useState<{ t: string; deshacer?: () => Promise<unknown> } | null>(null);
  const [hoy, setHoy] = useState(hoyPy);
  const pedido = useRef(0);

  const releer = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const x = await cargar();
      if (n === pedido.current) { setD(x); setFalla(false); setHoy(hoyPy()); }
    } catch { if (n === pedido.current) setFalla(true); }
  }, []);
  useEffect(() => {
    // Primero lo guardado; después se buscan cotizaciones nuevas en el Banco Central.
    const revisar = async () => {
      // Primero la cotización: el gasto en anuncios puede necesitarla para convertirse.
      const c = await funcion<{ nuevas?: number }>("cotizacion");
      const a = await funcion<{ nuevas?: number }>("anuncios", { accion: "actualizar" });
      if (c.nuevas || a.nuevas) void releer();
    };
    void releer().then(revisar);
    const volver = () => { if (document.visibilityState === "visible") { void releer(); void revisar(); } };
    const cambioRuta = () => { setRuta(leerRuta()); setF(SIN_FILTROS); };
    document.addEventListener("visibilitychange", volver);
    window.addEventListener("hashchange", cambioRuta);
    return () => { document.removeEventListener("visibilitychange", volver); window.removeEventListener("hashchange", cambioRuta); };
  }, [releer]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.deshacer ? 12_000 : 7_000);
    return () => clearTimeout(t);
  }, [toast]);

  const esteAnio = anioDe(hoy), dir = yo.rol === "direccion";
  const bloqueado = useCallback((a: number) => dir || (yo.rol === "equipo" && a < esteAnio), [dir, yo.rol, esteAnio]);
  const lista = useMemo(() => (d ? anios(d, hoy) : []), [d, hoy]);

  if (!d) return <div className="centro">{falla
    ? <div className="c pila"><p>No se pudieron leer los datos.</p><button className="b" onClick={() => void releer()}>Reintentar</button></div>
    : <p className="mu" role="status">Cargando…</p>}</div>;

  const anio = lista.includes(ruta.anio) ? ruta.anio : 0, puede = !bloqueado(anio);
  const visibles = NAV.filter(([p]) => p === "resumen" || p === "proyectos" || (p === "ajustes" ? yo.rol === "coordinacion" : !dir && (p === "gastos" || puede)));
  const pantalla = visibles.some((n) => n[0] === ruta.pantalla) ? ruta.pantalla : "resumen";

  const ctx: Ctx = {
    d, yo, anio, hoy, puede, bloqueado, filtros,
    setFiltros: (f) => setF((x) => ({ ...x, ...f })),
    abrir: (b) => { setToast(null); setBorrador(b); },
    ir: (p, a = anio, f = {}) => {
      history.pushState(null, "", `#/${a}/${p}`);
      setRuta({ anio: a, pantalla: p }); setF({ ...SIN_FILTROS, ...f }); window.scrollTo(0, 0);
    },
    hacer: async (accion, aviso, deshacer) => {
      try { await accion(); } catch (e) {
        console.error(e);
        const t = mensaje(e); setToast({ t }); void releer(); return t;
      }
      setToast({ t: aviso, deshacer }); await releer(); return null;
    },
    avisar: (t) => setToast({ t }),
    ajustar: (f) => { pedido.current++; setD((x) => x && f(x)); },
  };

  const salir = <button className="b g" onClick={() => void sb.auth.signOut()}>Cerrar sesión</button>;
  const cierre = (
    <>
      {borrador && <Cajon key={borrador.t + (borrador.v.id ?? "")} ctx={ctx} inicial={borrador} cerrar={() => setBorrador(null)} />}
      {toast && <div role="status" className="toast"><span>{toast.t}</span>
        {toast.deshacer && <button className="deshacer" onClick={() => { const f = toast.deshacer!; setToast(null); void ctx.hacer(f, "Cambio deshecho."); }}>Deshacer</button>}
        <button aria-label="Cerrar aviso" onClick={() => setToast(null)}><Icono s={18} d="M6 6l12 12M18 6L6 18" /></button></div>}
    </>
  );

  if (!anio) return (
    <div className="anios">
      <div className="fila entre"><strong style={{ fontSize: 18 }}>Gastos de marketing</strong>
        <span className="fila"><span className="mu">{yo.nombre}</span><BotonTema />{salir}</span></div>
      <h1 className="h1" style={{ fontSize: 38 }}>Elige el año</h1>
      <div className="lista">{lista.map((a) => {
        const real = sumar(d.gastos.filter((g) => g.anio === a), (g) => g.usd), prev = sumar(previstos(d, a), (p) => p.monto);
        return (
          <button key={a} className="c anio" onClick={() => ctx.ir("resumen", a)}>
            <span className="fila entre"><span className="grande">{a}</span>
              <span className={"chip" + (a < esteAnio ? " gris" : "")}>{a < esteAnio ? "Histórico" : a === esteAnio ? "Año en curso" : "Próximo año"}</span></span>
            <span className="n" style={{ fontSize: 17 }}><strong>{usd(real)}</strong> de {usd(prev)} previstos</span>
            <Barra parte={real} total={prev} />
            {a < esteAnio && <span className="mu">Solo Coordinación puede corregirlo.</span>}
            <span style={{ fontWeight: 600, color: "var(--si)" }}>Abrir {a}</span>
          </button>
        );
      })}</div>
      <p className="mu">Un gasto entra en el año de su proyecto. Si es general, en el año de su fecha de pago.</p>
      {cierre}
    </div>
  );

  const mes = anio === esteAnio ? mesDe(hoy) : anio < esteAnio ? 12 : 1;
  const pendientes = d.fijos.filter((f) => f.anio === anio && f.desde <= mes && f.hasta >= mes && !f.conexion && !seRegistra(f, mes, hoy) && !d.gastos.some((g) => g.fijo_id === f.id && g.mes === mes)).length;
  const ultima = d.cotizaciones.at(-1)?.fecha;
  const atrasada = !dir && (!ultima || ultima < habilAnterior(hoy));

  return (
    <div className="app">
      <nav aria-label="Principal" className="nav">
        <strong style={{ fontSize: 18, padding: "0 10px" }}>Gastos de marketing</strong>
        <button className="b g" style={{ minHeight: 58, justifyContent: "space-between" }} onClick={() => ctx.ir("resumen", 0)}>
          <span style={{ fontWeight: 700, fontSize: 24 }}>{anio}</span><span className="chico mu">Cambiar año</span></button>
        <div>{visibles.map(([p, t, i]) => (
          <button key={p} className="ir" aria-current={p === pantalla ? "page" : undefined} onClick={() => ctx.ir(p)}>
            <Icono d={i} /><span style={{ flex: 1 }}>{t}</span>{p === "fijos" && pendientes > 0 && <span className="chico" title="Por confirmar">{pendientes}</span>}</button>
        ))}</div>
        <div className="pila" style={{ gap: 8 }}>
          <div style={{ padding: "0 10px 6px" }}><strong style={{ fontWeight: 600 }}>{yo.nombre}</strong>
            <p className="chico mu">{ROLES[yo.rol][0]}. {ROLES[yo.rol][1]}</p></div>
          <BotonTema />{salir}</div>
      </nav>
      <main>
        {falla && <p className="aviso">Sin conexión: estás viendo los últimos datos leídos.</p>}
        {atrasada && <p className="aviso">{ultima ? `La última cotización guardada es del ${fechaLarga(ultima)}.` : "Todavía no hay cotizaciones."} {yo.rol === "coordinacion" ? "Si hubo una más nueva, cárgala en Ajustes." : "Si hubo una más nueva, avisa a Coordinación."}</p>}
        {!dir && d.conexiones.map((c) => { const f = fallaConexion(c); return f && <p key={c.plataforma} className="aviso">{f} {yo.rol === "coordinacion" ? "Revísalo en Ajustes." : "Avisa a Coordinación."}</p>; })}
        {pantalla === "resumen" && <Resumen ctx={ctx} mes={mes} pendientes={pendientes} />}
        {pantalla === "proyectos" && <Proyectos ctx={ctx} />}
        {pantalla === "gastos" && <Gastos ctx={ctx} />}
        {pantalla === "fijos" && <Fijos key={anio} ctx={ctx} mesInicial={mes} />}
        {pantalla === "ajustes" && <Ajustes ctx={ctx} />}
      </main>
      {cierre}
    </div>
  );
}
