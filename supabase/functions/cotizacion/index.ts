// Trae del Banco Central las cotizaciones que falten. La llama la app al abrirse.
import { atender, json } from "../_shared/base.ts";
import { combinar, leerPlanilla, urlBcp } from "../_shared/bcp.ts";

const MINUTOS = 30;
const base = Deno.env.get("BCP_URL"); // solo para pruebas

async function planilla(anio: number, moneda: "USD" | "BRL") {
  const url = urlBcp(anio, moneda);
  const r = await fetch(base ? url.replace("https://www.bcp.gov.py", base) : url, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`El Banco Central respondió ${r.status}.`);
  return leerPlanilla(await r.text(), anio);
}

atender(async (_r, db) => {
  const { data: c } = await db.from("cotizacion_control").select("revisada_en, error").single();
  if (c?.revisada_en && Date.now() - Date.parse(c.revisada_en) < MINUTOS * 60_000) {
    return json({ nuevas: 0, error: c.error });
  }
  await db.from("cotizacion_control").update({ revisada_en: new Date().toISOString() }).eq("id", 1);

  const hoy = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Asuncion" }));
  const anio = hoy.getFullYear();
  // En enero también se completa diciembre, y la planilla nueva puede no existir todavía.
  const anios = hoy.getMonth() === 0 ? [anio - 1, anio] : [anio];
  let nuevas = 0;
  let error: string | null = null;
  for (const a of anios) {
    try {
      const filas = combinar(await planilla(a, "USD"), await planilla(a, "BRL"));
      if (!filas.length && a === anio && hoy.getMonth() > 0) throw new Error("La planilla llegó vacía.");
      if (!filas.length) continue;
      // Lo ya guardado no se toca: puede haberlo corregido Coordinación.
      const { data, error: e } = await db.from("cotizaciones")
        .upsert(filas, { onConflict: "fecha", ignoreDuplicates: true }).select("fecha");
      if (e) throw new Error(e.message);
      nuevas += data.length;
    } catch (e) {
      console.error(e);
      error = e instanceof Error ? e.message : String(e);
    }
  }
  await db.from("cotizacion_control").update({ error }).eq("id", 1);
  return json({ nuevas, error });
});
