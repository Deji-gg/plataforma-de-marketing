import { createClient } from "@supabase/supabase-js";
import type { Datos } from "./modelo.ts";

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CLAVE = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const configurado = Boolean(URL_ && CLAVE);
export const sb = createClient(URL_ || "http://sin-configurar.invalid", CLAVE || "sin-configurar");

const MENSAJES: Record<string, string> = {
  "42501": "No tienes permiso para hacer ese cambio.",
  "23505": "Eso ya estaba cargado.",
  "23514": "Hay un dato fuera de lo permitido.",
};
export function mensaje(e: unknown): string {
  const x = e as { code?: string; message?: string } | null;
  if (x?.code === "P0001" && x.message) return x.message;
  if (x?.code && MENSAJES[x.code]) return MENSAJES[x.code];
  if (/fetch|network/i.test(x?.message ?? "")) return "No hay conexión con el servidor. Tu cambio no se guardó.";
  return "No se pudo guardar. Intenta de nuevo.";
}

/** El servidor entrega como máximo 1.000 filas por consulta: se piden por páginas. */
async function todas<T>(tabla: string, ordenar: string, vivas = true): Promise<T[]> {
  const r: T[] = [];
  for (;;) {
    let q = sb.from(tabla).select("*").order(ordenar);
    if (ordenar !== "fecha" && ordenar !== "nombre") q = q.order("id");
    if (vivas) q = q.is("eliminado_en", null);
    const { data, error } = await q.range(r.length, r.length + 999);
    if (error) throw error;
    r.push(...(data as T[]));
    if (data.length < 1000) return r;
  }
}

export async function cargar(): Promise<Datos> {
  const [categorias, cotizaciones, proyectos, gastos, fijos, auspicios, control, conexiones] = await Promise.all([
    todas<Datos["categorias"][0]>("categorias", "nombre", false),
    todas<Datos["cotizaciones"][0]>("cotizaciones", "fecha", false),
    todas<Datos["proyectos"][0]>("proyectos", "anio"),
    todas<Datos["gastos"][0]>("gastos", "anio"),
    todas<Datos["fijos"][0]>("fijos", "anio"),
    todas<Datos["auspicios"][0]>("auspicios", "anio"),
    sb.from("cotizacion_control").select("error").single(),
    sb.from("conexiones").select("plataforma, cuenta, moneda, leida_en, error, creado_en"),
  ]);
  categorias.sort((a, b) => a.orden - b.orden);
  return { categorias, cotizaciones, proyectos, gastos, fijos, auspicios, conexiones: (conexiones.data ?? []) as Datos["conexiones"], errorCotizacion: control.data?.error ?? null };
}

export async function insertar(tabla: string, fila: object): Promise<string> {
  const { data, error } = await sb.from(tabla).insert(fila).select("id").single();
  if (error) throw error;
  return data.id;
}
export async function cambiar(tabla: string, id: string, fila: object) {
  const { data, error } = await sb.from(tabla).update(fila).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw { code: "42501" }; // la regla de permisos no dejó tocar la fila
}
export const eliminar = (tabla: string, id: string) => cambiar(tabla, id, { eliminado_en: new Date().toISOString() });
export const restaurar = (tabla: string, id: string) => cambiar(tabla, id, { eliminado_en: null });

/** Llama a una función del servidor y devuelve su respuesta o su mensaje de error. */
export async function funcion<T>(nombre: string, cuerpo: object = {}): Promise<T & { error?: string }> {
  const { data, error } = await sb.functions.invoke(nombre, { body: cuerpo });
  if (!error) return data;
  const r = (error as { context?: Response }).context;
  const j = r && typeof r.json === "function" ? await r.json().catch(() => null) : null;
  return { error: j?.error ?? "No se pudo completar. Intenta de nuevo." } as T & { error: string };
}
