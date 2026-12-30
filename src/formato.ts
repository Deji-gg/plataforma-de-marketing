export const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const MESL = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto",
  "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export const num = (n: number, d = 2) =>
  n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
export const usd = (n: number, d = 2) => (n < -0.004 ? "-" : "") + "US$\u00a0" + num(Math.abs(n), d);
export const original = (n: number, m: string) =>
  m === "PYG" ? "Gs.\u00a0" + num(n, 0) : m === "BRL" ? "R$\u00a0" + num(n) : usd(n);

/** Entiende 12.500.000 · 1.234,56 · 1,234.56 · 99.90 */
export function leerMonto(t: string | number | null | undefined): number {
  let s = String(t ?? "").replace(/[^\d.,]/g, "").replace(/^[.,]+(?=\d+[.,])/, "");
  const p = s.lastIndexOf("."), c = s.lastIndexOf(",");
  if (p >= 0 && c >= 0) s = p > c ? s.replaceAll(",", "") : s.replaceAll(".", "").replace(",", ".");
  else if (c >= 0) s = /^\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replaceAll(",", "") : s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll(".", "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Fecha de hoy en Paraguay, AAAA-MM-DD. */
export const hoy = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const anioDe = (f: string) => Number(f.slice(0, 4));
export const mesDe = (f: string) => Number(f.slice(5, 7));
const dos = (n: number) => String(n).padStart(2, "0");
export const primerDia = (a: number, m: number) => `${a}-${dos(m)}-01`;
export const ultimoDia = (a: number, m: number) => `${a}-${dos(m)}-${dos(new Date(a, m, 0).getDate())}`;
export const fechaCorta = (f: string) => `${+f.slice(8)} ${MES[mesDe(f) - 1].toLowerCase()} ${f.slice(0, 4)}`;
export const fechaLarga = (f: string) => `${+f.slice(8)} de ${MESL[mesDe(f) - 1].toLowerCase()} de ${f.slice(0, 4)}`;
/** Último día de semana anterior a una fecha: la cotización más nueva que ya debería estar. */
export function habilAnterior(f: string) {
  const d = new Date(f + "T00:00:00Z");
  do d.setUTCDate(d.getUTCDate() - 1); while (d.getUTCDay() % 6 === 0);
  return d.toISOString().slice(0, 10);
}
