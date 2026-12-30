// Conecta Meta y Google Ads. A Meta se le pregunta; Google Ads envía sus datos con un script.
import { atender, json } from "../_shared/base.ts";
import { hace30, leerFilas, leerMeta, limpiarCuenta, MONEDAS, periodo, PLATAFORMAS, scriptGoogle } from "../_shared/anuncios.ts";

const HORAS = 3;
const META = Deno.env.get("META_URL") ?? "https://graph.facebook.com"; // META_URL: solo para pruebas
const hoyPy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
const ahora = () => new Date().toISOString();
const texto = (e: unknown) => e instanceof Error && !/abort|timed? ?out|fetch|connect/i.test(e.message)
  ? e.message : "No hubo respuesta de Meta. Se volverá a intentar.";

atender(async (r, db, yo) => {
  const p = await r.json().catch(() => ({}));

  // Lo llama la app al abrirse. Dirección también: así ve el dato al día.
  if (p.accion === "actualizar") {
    const { data: c } = await db.from("conexiones").select("*").eq("plataforma", "meta").maybeSingle();
    if (!c || (c.intento_en && Date.now() - Date.parse(c.intento_en) < HORAS * 3_600_000)) return json({ nuevas: 0 });
    const guarda = (o: object) => db.from("conexiones").update(o).eq("plataforma", "meta");
    await guarda({ intento_en: ahora() });
    try {
      const { moneda, filas } = await leerMeta(META, c.cuenta, c.clave, periodo(hoyPy()));
      if (moneda && !MONEDAS.includes(moneda)) throw new Error(`La cuenta de Meta está en ${moneda}, una moneda que la plataforma no convierte.`);
      const { data, error } = await db.rpc("registrar_anuncios", { p_plataforma: "meta", p_moneda: moneda ?? c.moneda ?? "USD", p_filas: filas });
      if (error) throw new Error("No se pudo guardar el gasto de Meta.");
      await guarda({ leida_en: ahora(), error: null, ...(moneda ? { moneda } : {}) });
      return json({ nuevas: data });
    } catch (e) {
      console.error(e);
      await guarda({ error: texto(e) });
      return json({ nuevas: 0 });
    }
  }

  if (yo.rol !== "coordinacion") return json({ error: "Solo Coordinación conecta cuentas." }, 403);

  if (p.accion === "meta") {
    const cuenta = limpiarCuenta(p.cuenta), clave = String(p.clave ?? "").trim();
    if (!/^\d{5,25}$/.test(cuenta) || clave.length < 20) return json({ error: "Revisa el número de cuenta y la clave de acceso." }, 400);
    let prueba;
    try {
      prueba = await leerMeta(META, cuenta, clave, hace30(hoyPy()), false);
    } catch (e) {
      return json({ error: texto(e) }, 400);
    }
    if (prueba.moneda && !MONEDAS.includes(prueba.moneda)) {
      return json({ error: `La cuenta está en ${prueba.moneda}, una moneda que la plataforma no convierte.` }, 400);
    }
    const { error } = await db.from("conexiones").upsert({
      plataforma: "meta", cuenta, clave, moneda: prueba.moneda, intento_en: null, leida_en: null, error: null,
    });
    if (error) throw error;
    return json({ moneda: prueba.moneda, monto: prueba.filas[0]?.monto ?? 0 });
  }

  if (p.accion === "google") {
    const { data: c } = await db.from("conexiones").select("clave").eq("plataforma", "google").maybeSingle();
    let clave = c?.clave;
    if (!clave) {
      clave = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const { error } = await db.from("conexiones").insert({ plataforma: "google", clave });
      if (error) throw error;
    }
    return json({ script: scriptGoogle(`${Deno.env.get("SUPABASE_URL")}/functions/v1/anuncios`, clave) });
  }

  if (p.accion === "quitar" && PLATAFORMAS.includes(p.plataforma)) {
    const { error } = await db.from("conexiones").delete().eq("plataforma", p.plataforma);
    if (error) throw error;
    return json({ ok: true });
  }
  return json({ error: "Acción desconocida." }, 400);
}, async (r, db) => {
  // El script de Google Ads no tiene sesión: se identifica con su clave.
  const p = await r.json().catch(() => null);
  if (p?.plataforma !== "google" || p.accion) return null; // con acción, es la app
  const { data: c } = await db.from("conexiones").select("clave, cuenta").eq("plataforma", "google").maybeSingle();
  if (!c || typeof p.clave !== "string" || p.clave !== c.clave) return json({ error: "Clave no válida." }, 401);
  const cuenta = limpiarCuenta(p.cuenta);
  const guarda = (o: object) => db.from("conexiones").update(o).eq("plataforma", "google");
  if (c.cuenta && c.cuenta !== cuenta) return json({ error: "Este script ya está conectado a otra cuenta." }, 400);
  if (!/^\d{5,25}$/.test(cuenta)) return json({ error: "Cuenta no válida." }, 400);
  if (!MONEDAS.includes(p.moneda)) {
    await guarda({ error: "La cuenta de Google Ads está en una moneda que la plataforma no convierte." });
    return json({ error: "Moneda no admitida." }, 400);
  }
  let filas;
  try { filas = leerFilas(p.filas); } catch { return json({ error: "Datos no válidos." }, 400); }
  const { data, error } = await db.rpc("registrar_anuncios", { p_plataforma: "google", p_moneda: p.moneda, p_filas: filas });
  if (error) {
    await guarda({ error: "No se pudo guardar el gasto de Google Ads." });
    throw error;
  }
  await guarda({ cuenta, moneda: p.moneda, leida_en: ahora(), error: null });
  return json({ ok: true, actualizados: data });
});
