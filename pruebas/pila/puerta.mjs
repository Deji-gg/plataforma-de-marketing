// Puerta única, como la de Supabase: /auth, /rest y /functions. También hace de Banco Central.
import http from "node:http";
const RUTAS = [["/auth/v1", 54331, ""], ["/rest/v1", 54332, ""], ["/functions/v1", 54333, ""]];
const BRL = 1090.18, USD = 6183.16;
const gs = (n) => n.toLocaleString("de-DE", { minimumFractionDigits: 2 });
function banco(url) {
  const anio = url.searchParams.get("anho"), v = url.searchParams.get("moneda") === "USD" ? USD : BRL;
  const filas = Array.from({ length: 31 }, (_, d) => `<tr><td>${d + 1}</td>${Array.from({ length: 12 }, (_, m) =>
    `<td class="x">${d % 2 ? "ND" : gs(v + m)}</td>`).join("")}</tr>`).join("\n");
  return `<h1>PLANILLA DE COTIZACIONES DEL AÑO ${anio}</h1><table><tr><th>#</th></tr>${filas}</table>`;
}
// Hace de Meta: la clave "mala" falla y la cuenta 77777 está en euros.
function meta(q, url) {
  if (q.headers.authorization?.includes("mala")) return [400, { error: { code: 190 } }];
  const { since } = JSON.parse(url.searchParams.get("time_range")), moneda = url.pathname.includes("act_77777") ? "EUR" : "USD";
  const a = Number(since.slice(0, 4));
  return [200, { data: url.searchParams.get("time_increment") === "monthly" ? [{ date_start: `${a}-01-01`, spend: "120.50", account_currency: moneda }] : [{ date_start: since, spend: "33.10", account_currency: moneda }] }];
}
http.createServer((q, r) => {
  const url = new URL(q.url, "http://x");
  if (url.pathname.startsWith("/webapps/web/cotizacion")) return r.end(banco(url));
  if (url.pathname.startsWith("/v26.0/act_")) { const [s, j] = meta(q, url); return r.writeHead(s, { "content-type": "application/json" }).end(JSON.stringify(j)); }
  const ruta = RUTAS.find(([p]) => url.pathname.startsWith(p));
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  if (!ruta) return r.writeHead(404, cors).end();
  if (q.method === "OPTIONS") return r.writeHead(204, cors).end();
  const headers = { ...q.headers };
  if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
  const p = http.request({ host: "127.0.0.1", port: ruta[1], path: q.url.slice(ruta[0].length) || "/", method: q.method, headers }, (x) => {
    const h = Object.fromEntries(Object.entries(x.headers).filter(([k]) => !k.startsWith("access-control")));
    r.writeHead(x.statusCode, { ...h, ...cors }); x.pipe(r);
  });
  p.on("error", (e) => r.writeHead(502, cors).end(String(e)));
  q.pipe(p);
}).listen(54321, () => console.log("puerta lista en 54321"));
