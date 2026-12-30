import { anioDe, mesDe, primerDia, ultimoDia } from "./formato.ts";

export type Rol = "equipo" | "coordinacion" | "direccion";
export type Moneda = "PYG" | "USD" | "BRL";
export const ESTADOS = ["Por aprobar", "Aprobado", "En curso", "Finalizado", "Pausado", "Cancelado"] as const;
export type Estado = (typeof ESTADOS)[number];
export const DEFINICION: Record<Estado, string> = {
  "Por aprobar": "Idea que espera aprobación. Todavía no suma al previsto.",
  Aprobado: "Presupuesto aprobado, sin gastos cargados.",
  "En curso": "Ya tiene gastos. Pasa aquí solo al cargar el primero.",
  Finalizado: "Ya se hizo. Lo mueves tú al terminar.",
  Pausado: "Detenido. Su presupuesto sigue reservado.",
  Cancelado: "No se hará. Su previsto no suma.",
};

export type Perfil = { id: string; nombre: string; correo: string; rol: Rol; activo: boolean; cambiar_clave: boolean };
export type Categoria = { nombre: string; orden: number; reservada: boolean };
export type Cotizacion = { fecha: string; usd_gs: number; brl_gs: number };
export type Proyecto = {
  id: string; anio: number; mes: number | null; categoria: string; nombre: string;
  previsto: number; estado: Estado; financia: string; nota: string;
};
export type Gasto = {
  id: string; anio: number; mes: number; fecha: string | null; descripcion: string; proveedor: string;
  categoria: string; proyecto_id: string | null; fijo_id: string | null; moneda: Moneda; monto: number;
  debitado_usd: number | null; usd: number; cot_fecha: string | null; cot_usd: number | null;
  cot_brl: number | null; financia: string; automatico: boolean;
  origen: Plataforma | null;
};
export type Fijo = {
  id: string; anio: number; nombre: string; categoria: string; monto: number; desde: number; hasta: number;
  plan_monto: number | null; plan_desde: number | null; plan_hasta: number | null;
  dia: number; auto_desde: string | null; conexion: boolean;
};
export type Plataforma = "meta" | "google";
export type Conexion = {
  plataforma: Plataforma; cuenta: string | null; moneda: Moneda | null; leida_en: string | null;
  error: string | null; creado_en: string;
};
export const PLATAFORMAS: Record<Plataforma, string> = { meta: "Meta Ads", google: "Google Ads" };
export type Auspicio = { id: string; anio: number; nombre: string; monto: number; recibido: boolean };
export type Datos = {
  categorias: Categoria[]; cotizaciones: Cotizacion[]; proyectos: Proyecto[]; gastos: Gasto[];
  fijos: Fijo[]; auspicios: Auspicio[]; conexiones: Conexion[]; errorCotizacion: string | null;
};

export const sumar = <T,>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);
export const cuenta = (p: Proyecto) => p.estado !== "Por aprobar" && p.estado !== "Cancelado";

/** Lo previsto de un año: proyectos aprobados más los gastos fijos mes a mes. mes 0 = por definir. */
export function previstos(d: Datos, anio: number) {
  const r = d.proyectos.filter((p) => p.anio === anio && cuenta(p))
    .map((p) => ({ mes: p.mes ?? 0, categoria: p.categoria, monto: p.previsto }));
  for (const f of d.fijos) {
    if (f.anio !== anio) continue;
    for (let m = f.plan_desde ?? f.desde; m <= (f.plan_hasta ?? f.hasta); m++) {
      r.push({ mes: m, categoria: f.categoria, monto: f.plan_monto ?? f.monto });
    }
  }
  return r;
}

/** Día en que se cobra un gasto fijo; el 31 en un mes más corto es su último día. */
export function vence(f: Fijo, mes: number) {
  const fin = ultimoDia(f.anio, mes);
  return f.dia >= Number(fin.slice(8)) ? fin : fin.slice(0, 8) + String(f.dia).padStart(2, "0");
}
/** Todavía no se cobró y el servidor lo va a registrar solo ese día. */
export const seRegistra = (f: Fijo, mes: number, hoy: string) =>
  f.auto_desde !== null && vence(f, mes) >= f.auto_desde && vence(f, mes) > hoy;

/** Problema de una conexión que ya funcionaba: un error o más de tres días sin datos. */
export function fallaConexion(c: Conexion, ahora = Date.now()) {
  if (c.error) return c.error;
  if (c.leida_en && ahora - Date.parse(c.leida_en) > 3 * 86_400_000) return `${PLATAFORMAS[c.plataforma]} no envía datos hace más de tres días.`;
  return "";
}

/** Última cotización publicada hasta la fecha de pago; si el pago es futuro, hasta hoy. */
export function cotizacionPara(lista: Cotizacion[], fecha: string, hoy: string) {
  if (!fecha) return null;
  const futura = fecha > hoy, ref = futura ? hoy : fecha;
  const c = lista.findLast((x) => x.fecha <= ref);
  return c ? { ...c, futura, exacta: c.fecha === ref } : null;
}

export function convertir(p: { moneda: Moneda; monto: number; debitado: number }, c: Cotizacion | null) {
  if (p.debitado > 0) return p.debitado;
  if (p.moneda === "USD") return p.monto;
  if (!c) return 0;
  const v = p.moneda === "PYG" ? p.monto / c.usd_gs : (p.monto * c.brl_gs) / c.usd_gs;
  return Math.round(v * 100) / 100;
}

export type Filtros = { categoria: string; texto: string; proyecto: string; desde: string; hasta: string };
export const SIN_FILTROS: Filtros = { categoria: "", texto: "", proyecto: "", desde: "", hasta: "" };
const orden = (g: Gasto) => g.fecha ?? primerDia(g.anio, g.mes);

/** Filtra sin la categoría, para poder contar cuántos hay en cada una. */
export function filtrar(gastos: Gasto[], f: Filtros, nombreProyecto: (id: string | null) => string) {
  const t = f.texto.trim().toLowerCase();
  return gastos.filter((g) => {
    // Un gasto sin día exacto ocupa todo su mes.
    const a = orden(g), b = g.fecha ?? ultimoDia(g.anio, g.mes);
    const proy = nombreProyecto(g.proyecto_id);
    return (!t || `${g.descripcion} ${g.proveedor} ${proy}`.toLowerCase().includes(t)) &&
      (!f.proyecto || (f.proyecto === "-" ? !proy : g.proyecto_id === f.proyecto)) &&
      (!f.desde || b >= f.desde) && (!f.hasta || a <= f.hasta);
  }).sort((a, b) => orden(b).localeCompare(orden(a)));
}

export function anios(d: Datos, hoy: string) {
  const s = new Set([anioDe(hoy), ...d.proyectos.map((p) => p.anio), ...d.gastos.map((g) => g.anio), ...d.fijos.map((f) => f.anio)]);
  if (mesDe(hoy) >= 10) s.add(anioDe(hoy) + 1);
  return [...s].sort((a, b) => b - a);
}
