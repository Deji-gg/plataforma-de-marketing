// Lectura del gasto por mes en Meta y Google Ads.
export type Fila = { mes: string; monto: number };
export const MONEDAS = ["PYG", "USD", "BRL"];
export const PLATAFORMAS = ["meta", "google"];

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Desde enero del año del mes anterior hasta hoy: así también se completan los ajustes de cierre. */
export function periodo(hoy: string) {
  const d = new Date(hoy + "T00:00:00Z");
  d.setUTCDate(0);
  return { desde: `${d.getUTCFullYear()}-01-01`, hasta: hoy };
}
export function hace30(hoy: string) {
  const d = new Date(hoy + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 29);
  return { desde: iso(d), hasta: hoy };
}

/** Acepta 123456, act_123456 o 123-456. */
export const limpiarCuenta = (t: unknown) => String(t ?? "").replace(/^\s*act_/, "").replace(/[\s-]/g, "");

export function leerFilas(datos: unknown): Fila[] {
  if (!Array.isArray(datos) || datos.length > 60) throw new Error("Datos no válidos.");
  return datos.map((x) => {
    const mes = String(x?.mes ?? ""), monto = Number(x?.monto);
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(mes) || !Number.isFinite(monto) || monto < 0 || monto > 1e12) {
      throw new Error("Datos no válidos.");
    }
    return { mes, monto };
  });
}

export async function leerMeta(
  base: string, cuenta: string, clave: string, p: { desde: string; hasta: string }, porMes = true,
): Promise<{ moneda: string | null; filas: Fila[] }> {
  const q = new URLSearchParams({
    level: "account", fields: "spend,account_currency", limit: "100",
    time_range: JSON.stringify({ since: p.desde, until: p.hasta }),
    ...(porMes ? { time_increment: "monthly" } : {}),
  });
  const r = await fetch(`${base}/v26.0/act_${cuenta}/insights?${q}`, {
    headers: { authorization: `Bearer ${clave}` }, signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(j?.data)) {
    const c = j?.error?.code;
    throw new Error(c === 190 ? "Meta ya no acepta la clave de acceso. Hay que conectar la cuenta otra vez."
      : c === 10 || c === 100 || c === 200 || c === 803 ? "Meta no deja leer esa cuenta. Revisa el número y que la clave tenga permiso sobre ella."
      : `Meta respondió con un error (${c ?? r.status}). Se volverá a intentar.`);
  }
  return {
    moneda: j.data[0]?.account_currency ?? null,
    filas: j.data.map((x: { date_start: string; spend: string }) => ({ mes: x.date_start.slice(0, 8) + "01", monto: Number(x.spend) })),
  };
}

/** Script que la persona pega en Google Ads: suma el gasto por mes y lo envía a la función. */
export const scriptGoogle = (url: string, clave: string) => `// Envía a la plataforma de gastos de marketing lo gastado en esta cuenta.
// La clave es privada: no compartas este texto.
var URL_PLATAFORMA = ${JSON.stringify(url)};
var CLAVE = ${JSON.stringify(clave)};

function main() {
  var cuenta = AdsApp.currentAccount();
  var hoy = Utilities.formatDate(new Date(), cuenta.getTimeZone(), "yyyy-MM-dd");
  var anio = Number(hoy.slice(0, 4)) - (hoy.slice(5, 7) === "01" ? 1 : 0);
  var filas = AdsApp.search("SELECT segments.month, metrics.cost_micros FROM customer " +
    "WHERE segments.date BETWEEN '" + anio + "-01-01' AND '" + hoy + "'");
  var meses = {};
  while (filas.hasNext()) {
    var f = filas.next();
    meses[f.segments.month] = (meses[f.segments.month] || 0) + Number(f.metrics.costMicros) / 1e6;
  }
  var datos = Object.keys(meses).map(function (m) { return { mes: m, monto: Math.round(meses[m] * 100) / 100 }; });
  var r = UrlFetchApp.fetch(URL_PLATAFORMA, {
    method: "post", contentType: "application/json",
    payload: JSON.stringify({ plataforma: "google", clave: CLAVE, cuenta: cuenta.getCustomerId(), moneda: cuenta.getCurrencyCode(), filas: datos })
  });
  Logger.log(r.getContentText());
}
`;
