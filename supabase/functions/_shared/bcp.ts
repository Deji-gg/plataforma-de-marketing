// Lee la planilla anual del Banco Central: una fila por día y una columna por mes.
export const urlBcp = (anio: number, moneda: "USD" | "BRL") =>
  `https://www.bcp.gov.py/webapps/web/cotizacion/monedas-historica?anho=${anio}&moneda=${moneda}`;

const texto = (html: string) =>
  html.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").trim();

export function leerPlanilla(html: string, anio: number): Map<string, number> {
  const r = new Map<string, number>();
  const plano = texto(html).toUpperCase();
  if (!plano.includes(`AÑO ${anio}`) && !plano.includes(`A&NTILDE;O ${anio}`)) {
    throw new Error(`La página del Banco Central no muestra el año ${anio}.`);
  }
  for (const [, fila] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const c = [...fila.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => texto(m[1]));
    const dia = Number(c[0]);
    if (c.length !== 13 || !Number.isInteger(dia) || dia < 1 || dia > 31) continue;
    for (let mes = 1; mes <= 12; mes++) {
      if (!/^\d{1,3}(\.\d{3})*,\d+$/.test(c[mes])) continue; // "ND": sin dato ese día
      const f = `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      if (new Date(f + "T00:00:00Z").getUTCDate() !== dia) continue; // 30 de febrero
      r.set(f, Number(c[mes].replaceAll(".", "").replace(",", ".")));
    }
  }
  return r;
}

export function combinar(usd: Map<string, number>, brl: Map<string, number>) {
  return [...usd].filter(([f]) => brl.has(f)).sort()
    .map(([fecha, usd_gs]) => ({ fecha, usd_gs, brl_gs: brl.get(fecha)! }));
}
