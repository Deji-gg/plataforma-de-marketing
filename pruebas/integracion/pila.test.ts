// Necesita la pila encendida: npm run pila
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, test } from "vitest";
import { hoy } from "../../src/formato.ts";
// @ts-ignore: archivo auxiliar sin tipos
import { clave } from "../pila/claves.mjs";

const URL_ = "http://127.0.0.1:54321", opc = { auth: { persistSession: false } };
const nuevo = (k: string) => createClient(URL_, k, opc);
const admin = nuevo(clave("service_role")), anon = nuevo(clave("anon"));
const CLAVE = "clave-de-prueba-1", marca = Date.now();
const A = Number(hoy().slice(0, 4));
const quien = {} as Record<"equipo" | "coordinacion" | "direccion", SupabaseClient>, ids = {} as Record<string, string>;

const proyecto = async (db: SupabaseClient, o = {}) => {
  const r = await db.from("proyectos").insert({ anio: A + 1, nombre: "Feria", categoria: "Eventos y ferias", previsto: 1000, estado: "Aprobado", ...o }).select().single();
  return r;
};
const gasto = (db: SupabaseClient, o = {}) => db.from("gastos").insert({ anio: A, mes: 1, fecha: hoy(), descripcion: "Hotel", categoria: "Eventos y ferias", moneda: "USD", monto: 100, ...o }).select().single();
const estado = async (id: string) => (await admin.from("proyectos").select("estado").eq("id", id).single()).data!.estado;
const fn = async (db: SupabaseClient, nombre: string, body = {}) => {
  const { data, error } = await db.functions.invoke(nombre, { body });
  return error ? { status: (error.context as Response).status, ...(await error.context.json()) } : data;
};

beforeAll(async () => {
  for (const rol of ["equipo", "coordinacion", "direccion"] as const) {
    const email = `${rol}-${marca}@pruebas.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: CLAVE, email_confirm: true });
    if (error) throw error;
    ids[rol] = data.user.id;
    await admin.from("perfiles").insert({ id: data.user.id, nombre: rol, correo: email, rol }).throwOnError();
    quien[rol] = nuevo(clave("anon"));
    const s = await quien[rol].auth.signInWithPassword({ email, password: CLAVE });
    if (s.error) throw s.error;
  }
});

describe("acceso", () => {
  test("sin sesión no se ve nada ni se puede registrar", async () => {
    for (const t of ["gastos", "proyectos", "perfiles", "cotizaciones"]) expect((await anon.from(t).select("*")).error).toBeTruthy();
    expect((await anon.auth.signUp({ email: "x@pruebas.test", password: CLAVE })).error).toBeTruthy();
  });
  test("Dirección mira pero no carga", async () => {
    expect((await gasto(quien.direccion)).error?.code).toBe("42501");
    expect((await quien.direccion.from("gastos").select("id")).error).toBeNull();
  });
  test("el equipo no toca años cerrados y Coordinación sí", async () => {
    expect((await gasto(quien.equipo, { fecha: `${A - 1}-05-05` })).error?.code).toBe("42501");
    const g = await gasto(quien.coordinacion, { fecha: `${A - 1}-05-05` });
    expect(g.data).toMatchObject({ anio: A - 1, mes: 5 });
    expect((await quien.equipo.from("gastos").update({ monto: 1 }).eq("id", g.data.id).select()).data).toEqual([]);
  });
  test("los salarios no llegan al equipo", async () => {
    const g = await gasto(quien.coordinacion, { categoria: "Salarios", descripcion: "Sueldo" });
    expect(g.error).toBeNull();
    const ve = async (db: SupabaseClient) => (await db.from("gastos").select("id").eq("id", g.data.id)).data!.length;
    expect([await ve(quien.equipo), await ve(quien.direccion), await ve(quien.coordinacion)]).toEqual([0, 1, 1]);
    expect((await gasto(quien.equipo, { categoria: "Salarios" })).error?.code).toBe("42501");
    expect((await quien.equipo.from("categorias").select("nombre").eq("nombre", "Salarios")).data).toEqual([]);
  });
  test("nadie se cambia el permiso, borra filas ni fija el valor en dólares", async () => {
    expect((await quien.equipo.from("perfiles").update({ rol: "coordinacion" }).eq("id", ids.equipo)).error).toBeTruthy();
    expect((await quien.coordinacion.from("gastos").delete().eq("anio", A)).error).toBeTruthy();
    expect((await gasto(quien.equipo, { usd: 1 })).error).toBeTruthy();
    expect((await quien.equipo.from("cotizaciones").insert({ fecha: "2025-01-01", usd_gs: 1, brl_gs: 1 })).error).toBeTruthy();
  });
  test("sin acceso activo no se ve nada", async () => {
    await admin.from("perfiles").update({ activo: false }).eq("id", ids.direccion);
    expect((await quien.direccion.from("proyectos").select("id")).data).toEqual([]);
    await admin.from("perfiles").update({ activo: true }).eq("id", ids.direccion);
  });
});

describe("gastos", () => {
  test("convierte al cargar y la cotización queda fija", async () => {
    await admin.from("cotizaciones").upsert({ fecha: "2025-03-03", usd_gs: 8000, brl_gs: 1400 }).throwOnError();
    const c = quien.coordinacion, o = { fecha: "2025-03-04", proyecto_id: null };
    const g = (await gasto(c, { ...o, moneda: "PYG", monto: 8_000_000 }).throwOnError()).data;
    expect(g).toMatchObject({ usd: 1000, cot_fecha: "2025-03-03", cot_usd: 8000 });
    expect((await gasto(c, { ...o, moneda: "BRL", monto: 100 })).data.usd).toBe(17.5);
    expect((await gasto(c, { ...o, moneda: "BRL", monto: 100, debitado_usd: 18 })).data).toMatchObject({ usd: 18, cot_usd: null });
    await admin.from("cotizaciones").update({ usd_gs: 4000 }).eq("fecha", "2025-03-03");
    const e = (x: object) => c.from("gastos").update(x).eq("id", g.id).select().single();
    expect((await e({ descripcion: "Otro nombre" })).data.usd).toBe(1000);
    expect((await e({ monto: 4_000_000 })).data.usd).toBe(1000);
    expect((await gasto(c, { fecha: "2020-01-05", moneda: "PYG" })).error?.message).toBe("No hay cotización para esa fecha.");
  });
  test("un pago futuro usa la última cotización hasta hoy", async () => {
    await admin.from("cotizaciones").upsert({ fecha: "2099-01-01", usd_gs: 1, brl_gs: 1 }).throwOnError();
    const g = await gasto(quien.equipo, { fecha: `${A + 1}-03-01`, moneda: "PYG", monto: 1_000_000 });
    await admin.from("cotizaciones").delete().eq("fecha", "2099-01-01");
    expect(g.data.cot_fecha <= hoy()).toBe(true);
    expect(g.data.anio).toBe(A + 1);
  });
  test("el proyecto manda en el año y cambia de estado con sus gastos", async () => {
    const p = (await proyecto(quien.equipo)).data, q = (await proyecto(quien.equipo)).data, db = quien.equipo;
    const g = (await gasto(db, { proyecto_id: p.id })).data;
    expect(g).toMatchObject({ anio: A + 1, mes: 1 });
    expect(await estado(p.id)).toBe("En curso");
    const cambia = (x: object) => db.from("gastos").update(x).eq("id", g.id).throwOnError();
    await cambia({ proyecto_id: q.id });
    expect([await estado(p.id), await estado(q.id)]).toEqual(["Aprobado", "En curso"]);
    await cambia({ eliminado_en: new Date().toISOString() });
    expect(await estado(q.id)).toBe("Aprobado");
    await cambia({ eliminado_en: null });
    expect(await estado(q.id)).toBe("En curso");
    await db.from("proyectos").update({ estado: "Pausado" }).eq("id", q.id).throwOnError();
    await cambia({ monto: 5 });
    expect(await estado(q.id)).toBe("Pausado");
    expect((await cambia({ proyecto_id: null }), (await admin.from("gastos").select("anio").eq("id", g.id).single()).data!.anio)).toBe(A);
  });
  test("un gasto fijo se confirma una sola vez por mes", async () => {
    const f = (await quien.equipo.from("fijos").insert({ anio: A + 1, nombre: "Zoom", categoria: "Herramientas", monto: 10, desde: 1, hasta: 12 }).select().single()).data;
    const o = { fijo_id: f.id, anio: A + 1, mes: 3, fecha: null };
    const g = await gasto(quien.equipo, o);
    expect(g.data).toMatchObject({ anio: A + 1, mes: 3 });
    expect((await gasto(quien.equipo, o)).error?.code).toBe("23505");
    await quien.equipo.from("gastos").update({ eliminado_en: new Date().toISOString() }).eq("id", g.data.id);
    expect((await gasto(quien.equipo, o)).error).toBeNull();
  });
  test("los fijos automáticos se registran al vencer, una vez, sin revivir lo eliminado", async () => {
    const db = quien.equipo, B = A + 1; // B-02 termina el 28 o el 29
    const f = async (o = {}) => (await db.from("fijos").insert({ anio: B, nombre: "Zoom", categoria: "Herramientas", monto: 10, desde: 1, hasta: 12, dia: 31, auto_desde: `${B}-02-01`, ...o }).select().single().throwOnError()).data;
    const corre = (hasta_dia: string) => admin.rpc("registrar_fijos", { hasta_dia }).throwOnError();
    const pagos = async (id: string) => (await db.from("gastos").select("id, fecha, usd, automatico").eq("fijo_id", id).is("eliminado_en", null).order("mes")).data!;
    const auto = await f(), manual = await f({ auto_desde: null }), quitado = await f();
    await db.from("fijos").update({ eliminado_en: new Date().toISOString() }).eq("id", quitado.id).throwOnError();
    const aMano = await gasto(db, { fijo_id: auto.id, anio: B, mes: 4, fecha: null });
    const finFeb = new Date(Date.UTC(B, 2, 0)).toISOString().slice(0, 10);
    await corre(`${B}-02-27`);
    expect(await pagos(auto.id)).toHaveLength(1); // solo el de abril, hecho a mano
    await corre(`${B}-04-30`); await corre(`${B}-04-30`);
    const p = await pagos(auto.id);
    expect(p.map((x) => x.fecha)).toEqual([finFeb, `${B}-03-31`, null]);
    expect(p[0]).toMatchObject({ usd: 10, automatico: true });
    expect(p[2].id).toBe(aMano.data.id);
    expect([await pagos(manual.id), await pagos(quitado.id)]).toEqual([[], []]);
    await db.from("gastos").update({ eliminado_en: new Date().toISOString() }).eq("id", p[0].id).throwOnError();
    await corre(`${B}-04-30`);
    expect(await pagos(auto.id)).toHaveLength(2);
    expect((await db.rpc("registrar_fijos")).error).toBeTruthy();
    expect((await gasto(db, { automatico: true })).error).toBeTruthy();
  });
});

describe("funciones", () => {
  test("Coordinación crea usuarios con clave temporal; los demás no", async () => {
    const correo = `nueva-${marca}@pruebas.test`, alta = { accion: "crear", nombre: "Nueva", correo, rol: "equipo" };
    expect((await fn(anon, "usuarios", alta)).status).toBe(401);
    expect((await fn(quien.equipo, "usuarios", alta)).status).toBe(403);
    const r = await fn(quien.coordinacion, "usuarios", alta);
    expect(r.clave).toHaveLength(14);
    expect((await fn(quien.coordinacion, "usuarios", alta)).error).toBe("Ese correo ya tiene usuario.");
    const n = nuevo(clave("anon"));
    expect((await n.auth.signInWithPassword({ email: correo, password: r.clave })).error).toBeNull();
    expect((await n.auth.updateUser({ password: "mi-clave-propia-9" })).error).toBeNull();
    await n.rpc("clave_cambiada").throwOnError();
    const yo = (await n.from("perfiles").select("*")).data!;
    expect(yo).toHaveLength(1);
    expect(yo[0].cambiar_clave).toBe(false);
    const otra = await fn(quien.coordinacion, "usuarios", { accion: "clave", id: yo[0].id });
    expect((await n.auth.signInWithPassword({ email: correo, password: otra.clave })).error).toBeNull();
    expect(await fn(quien.coordinacion, "usuarios", { accion: "permiso", id: yo[0].id, rol: "direccion", activo: false })).toEqual({ ok: true });
    expect((await n.from("proyectos").select("id")).data).toEqual([]);
    expect((await fn(quien.coordinacion, "usuarios", { accion: "permiso", id: ids.coordinacion, rol: "equipo", activo: true })).status).toBe(400);
  });
  test("la cotización se completa sin pisar lo ya guardado", async () => {
    await admin.from("cotizacion_control").update({ revisada_en: null }).eq("id", 1).throwOnError();
    await admin.from("cotizaciones").delete().eq("fecha", `${A}-10-07`).throwOnError();
    await admin.from("cotizaciones").upsert({ fecha: `${A}-10-05`, usd_gs: 7777, brl_gs: 1111 }).throwOnError();
    expect((await fn(anon, "cotizacion")).status).toBe(401);
    const r = await fn(quien.equipo, "cotizacion");
    expect(r.error).toBeNull();
    expect(r.nuevas).toBeGreaterThan(0);
    const lee = async (f: string) => (await admin.from("cotizaciones").select("usd_gs").eq("fecha", f).maybeSingle()).data?.usd_gs;
    expect([await lee(`${A}-10-07`), await lee(`${A}-10-05`)]).toEqual([6192.16, 7777]);
    expect((await fn(quien.equipo, "cotizacion")).nuevas).toBe(0);
  });
  test("Meta: se conecta, carga el mes y no pisa correcciones", async () => {
    const c = quien.coordinacion, CLAVE_META = "clave-de-meta-para-pruebas";
    await admin.from("gastos").delete().not("origen", "is", null).throwOnError();
    await admin.from("conexiones").delete().neq("plataforma", "").throwOnError();
    const alta = (o = {}) => fn(c, "anuncios", { accion: "meta", cuenta: "act_12345-678", clave: CLAVE_META, ...o });
    expect((await fn(quien.equipo, "anuncios", { accion: "meta" })).status).toBe(403);
    expect((await fn(anon, "anuncios", { accion: "actualizar" })).status).toBe(401);
    expect((await alta({ clave: "una-clave-mala-y-larga" })).error).toContain("conectar la cuenta otra vez");
    expect((await alta({ cuenta: "77777" })).error).toContain("EUR");
    expect(await alta()).toEqual({ moneda: "USD", monto: 33.1 });
    expect((await quien.equipo.from("conexiones").select("clave")).error).toBeTruthy();
    expect((await quien.equipo.from("conexiones").select("plataforma, cuenta")).data).toEqual([{ plataforma: "meta", cuenta: "12345678" }]);
    // Antes de la fecha de inicio no se carga nada.
    await admin.from("conexiones").update({ desde: "2099-01-01" }).eq("plataforma", "meta").throwOnError();
    const lee = async () => (await admin.from("gastos").select("id, usd, mes, eliminado_en").eq("origen", "meta").throwOnError()).data!;
    const pide = async () => { await admin.from("conexiones").update({ intento_en: null }).eq("plataforma", "meta"); return fn(quien.direccion, "anuncios", { accion: "actualizar" }); };
    expect((await pide()).nuevas).toBe(0);
    await admin.from("conexiones").update({ desde: "2020-01-01" }).eq("plataforma", "meta").throwOnError();
    expect((await pide()).nuevas).toBe(1);
    expect(await fn(quien.equipo, "anuncios", { accion: "actualizar" })).toEqual({ nuevas: 0 }); // espera entre lecturas
    const [g] = await lee();
    expect(g).toMatchObject({ usd: 120.5, mes: 1 });
    const registra = async (monto: number) => (await admin.rpc("registrar_anuncios", { p_plataforma: "meta", p_moneda: "USD", p_filas: [{ mes: `${(await admin.from("gastos").select("anio").eq("id", g.id).single()).data!.anio}-01-01`, monto }] }).throwOnError()).data;
    expect(await registra(130)).toBe(1);
    expect(await registra(130)).toBe(0);
    await c.from("gastos").update({ categoria: "Medios e influencers" }).eq("id", g.id).throwOnError();
    expect(await registra(140)).toBe(1); // cambiar la categoría no detiene la lectura
    await c.from("gastos").update({ monto: 99 }).eq("id", g.id).throwOnError();
    expect(await registra(150)).toBe(0);
    await c.from("gastos").update({ eliminado_en: new Date().toISOString() }).eq("id", g.id).throwOnError();
    expect(await registra(160)).toBe(0);
    expect(await lee()).toMatchObject([{ usd: 99 }]);
    expect((await c.rpc("registrar_anuncios", { p_plataforma: "meta", p_moneda: "USD", p_filas: [] })).error).toBeTruthy();
  });
  test("Google: el script entra con su clave y nada más", async () => {
    const { script } = await fn(quien.coordinacion, "anuncios", { accion: "google" });
    await admin.from("conexiones").update({ desde: "2020-01-01" }).eq("plataforma", "google").throwOnError();
    // Se ejecuta el mismo texto que se pega en Google Ads, con sus servicios simulados.
    const filas = [{ m: "01", c: "1500000" }, { m: "01", c: "2500000" }];
    const envia = (texto: string, moneda = "USD", cuenta = "123-456-7890") => {
      let pedido: any;
      const it = (anio: string) => { let i = 0; return { hasNext: () => i < filas.length, next: () => ({ segments: { month: `${anio}-${filas[i].m}-01` }, metrics: { costMicros: filas[i++].c } }) }; };
      new Function("AdsApp", "Utilities", "UrlFetchApp", "Logger", texto + ";main();")(
        { currentAccount: () => ({ getTimeZone: () => "America/Asuncion", getCustomerId: () => cuenta, getCurrencyCode: () => moneda }), search: (q: string) => it(q.match(/'(\d{4})-01-01'/)![1]) },
        { formatDate: () => hoy() }, { fetch: (_u: string, o: any) => { pedido = o; return { getContentText: () => "" }; } }, { log: () => {} });
      return fetch(`${URL_}/functions/v1/anuncios`, { method: "POST", headers: { "content-type": pedido.contentType }, body: pedido.payload });
    };
    expect((await envia(script.replace(/CLAVE = "../, 'CLAVE = "zz'))).status).toBe(401);
    expect((await envia(script, "EUR")).status).toBe(400);
    expect(await (await envia(script)).json()).toEqual({ ok: true, actualizados: 1 });
    expect((await envia(script, "USD", "999-999-9999")).status).toBe(400);
    expect((await admin.from("gastos").select("usd, descripcion").eq("origen", "google")).data).toEqual([{ usd: 4, descripcion: "Google Ads" }]);
    expect((await admin.from("conexiones").select("cuenta, error").eq("plataforma", "google").single()).data).toEqual({ cuenta: "1234567890", error: null });
    expect(await fn(quien.coordinacion, "anuncios", { accion: "quitar", plataforma: "google" })).toEqual({ ok: true });
    expect((await envia(script)).status).toBe(401);
    expect((await admin.from("gastos").select("id").eq("origen", "google")).data).toHaveLength(1);
  });
});
