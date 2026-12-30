import { describe, expect, test } from "vitest";
import { habilAnterior, hoy, leerMonto, ultimoDia } from "../../src/formato.ts";
import { anios, convertir, cotizacionPara, type Datos, type Fijo, filtrar, type Gasto, previstos, seRegistra, SIN_FILTROS, vence } from "../../src/modelo.ts";
import { combinar, leerPlanilla } from "../../supabase/functions/_shared/bcp.ts";
import { leerFilas, limpiarCuenta, periodo } from "../../supabase/functions/_shared/anuncios.ts";

const cot = [{ fecha: "2026-12-24", usd_gs: 6189.21, brl_gs: 1095.96 }, { fecha: "2026-12-28", usd_gs: 6183.16, brl_gs: 1090.18 }];
const gasto = (o: Partial<Gasto>): Gasto => ({ id: "1", anio: 2026, mes: 5, fecha: null, descripcion: "Hotel", proveedor: "", categoria: "Herramientas",
  proyecto_id: null, fijo_id: null, moneda: "USD", monto: 1, debitado_usd: null, usd: 1, cot_fecha: null, cot_usd: null, cot_brl: null, financia: "Datapar", automatico: false, origen: null, ...o });

test.each([["12.500.000", 12500000], ["1.234,56", 1234.56], ["1,234.56", 1234.56], ["99.90", 99.9], ["1.500", 1500], ["99,9", 99.9], ["1,500,000", 1500000], ["Gs. 3.000.000", 3000000], ["", 0], ["abc", 0]])("lee el monto %s", (t, n) => expect(leerMonto(t)).toBe(n));

test("el día se cuenta con la hora de Paraguay", () => {
  expect(hoy(new Date("2027-01-01T02:30:00Z"))).toBe("2026-12-31");
  expect(["2026-12-28", "2026-12-27", "2026-12-30"].map(habilAnterior)).toEqual(["2026-12-25", "2026-12-25", "2026-12-29"]);
  expect(ultimoDia(2028, 2)).toBe("2028-02-29");
});

describe("cotización", () => {
  test("pago futuro: la del día de carga, no una posterior", () => {
    expect(cotizacionPara(cot, "2027-02-01", "2026-12-26")).toMatchObject({ fecha: "2026-12-24", futura: true });
  });
  test("sin publicación ese día: la última anterior", () => {
    expect(cotizacionPara(cot, "2026-12-27", "2026-12-30")).toMatchObject({ fecha: "2026-12-24", exacta: false });
    expect(cotizacionPara(cot, "2026-01-01", "2026-12-30")).toBeNull();
  });
  test("convierte guaraníes, reales y monto debitado", () => {
    expect(convertir({ moneda: "PYG", monto: 3e6, debitado: 0 }, cot[1])).toBe(485.19);
    expect(convertir({ moneda: "BRL", monto: 500, debitado: 0 }, cot[1])).toBe(88.16);
    expect(convertir({ moneda: "PYG", monto: 3e6, debitado: 490 }, cot[1])).toBe(490);
  });
});

test("el previsto respeta el plan congelado y no suma lo cancelado", () => {
  const f = { id: "f", anio: 2026, nombre: "X", categoria: "Herramientas", monto: 10, desde: 1, hasta: 5, plan_monto: null, dia: 1, auto_desde: null, conexion: false, plan_desde: 1, plan_hasta: 12 };
  const p = { id: "p", anio: 2026, mes: null, categoria: "Herramientas", nombre: "P", previsto: 100, estado: "Aprobado" as const, financia: "", nota: "" };
  const d: Datos = { categorias: [], cotizaciones: [], gastos: [], auspicios: [], conexiones: [], errorCotizacion: null, fijos: [f, { ...f, id: "g", plan_desde: null, plan_hasta: null }],
    proyectos: [p, { ...p, id: "q", estado: "Cancelado" }, { ...p, id: "r", estado: "Por aprobar" }] };
  expect(previstos(d, 2026).reduce((t, x) => t + x.monto, 0)).toBe(100 + 120 + 50);
  expect(anios(d, "2026-12-30")).toEqual([2027, 2026]);
  expect(anios(d, "2027-01-02")).toEqual([2027, 2026]);
});

test("filtra por fecha, proyecto y texto", () => {
  const g = [gasto({ id: "a", mes: 5 }), gasto({ id: "b", fecha: "2026-05-28", proyecto_id: "p" }), gasto({ id: "c", mes: 6 })];
  const ids = (f: object) => filtrar(g, { ...SIN_FILTROS, ...f }, (id) => (id === "p" ? "Feria" : "")).map((x) => x.id).sort().join("");
  expect(ids({ desde: "2026-05-01", hasta: "2026-05-31" })).toBe("ab");
  expect(ids({ desde: "2026-05-01", hasta: "2026-05-20" })).toBe("a");
  expect(ids({ proyecto: "-" })).toBe("ac");
  expect(ids({ texto: "feria" })).toBe("b");
});

test("lee la planilla del Banco Central y descarta los días sin dato", () => {
  const fila = (d: number, ene: string) => `<tr class="f"><td>${d}</td><td> <span>${ene}</span>&nbsp;</td>${"<td>ND</td>".repeat(11)}</tr>`;
  const html = `<h2>PLANILLA DE COTIZACIONES DEL AÑO 2026 DE MONEDA</h2><table><thead><tr><th>#</th></tr></thead>${fila(1, "ND")}${fila(2, "6.627,60")}</table>`;
  expect([...leerPlanilla(html, 2026)]).toEqual([["2026-01-02", 6627.6]]);
  expect(() => leerPlanilla(html, 2027)).toThrow();
  expect(combinar(new Map([["b", 2], ["a", 1]]), new Map([["a", 9]]))).toEqual([{ fecha: "a", usd_gs: 1, brl_gs: 9 }]);
});

test("un gasto fijo automático avisa su próximo cobro", () => {
  const f = { anio: 2027, dia: 31, auto_desde: "2027-02-01" } as Fijo;
  expect([vence(f, 1), vence(f, 2), vence({ ...f, dia: 5 }, 3)]).toEqual(["2027-01-31", "2027-02-28", "2027-03-05"]);
  expect(seRegistra(f, 2, "2027-02-27")).toBe(true);
  expect(seRegistra(f, 2, "2027-02-28")).toBe(false); // ya venció: o está registrado o se confirma a mano
  expect(seRegistra(f, 1, "2027-01-01")).toBe(false); // anterior a activarlo
  expect(seRegistra({ ...f, auto_desde: null }, 5, "2027-01-01")).toBe(false);
});

test("el período de anuncios incluye el cierre del año anterior en enero", () => {
  expect(periodo("2027-01-03")).toEqual({ desde: "2026-01-01", hasta: "2027-01-03" });
  expect(periodo("2027-03-31")).toEqual({ desde: "2027-01-01", hasta: "2027-03-31" });
  expect(limpiarCuenta(" act_123-456 78")).toBe("12345678");
  expect(() => leerFilas([{ mes: "2027-13-01", monto: 1 }])).toThrow();
  expect(() => leerFilas([{ mes: "2027-01-01", monto: -1 }])).toThrow();
});
