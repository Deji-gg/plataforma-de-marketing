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
http.createServer((q, r) => {
  const url = new URL(q.url, "http://x");
  if (url.pathname.startsWith("/webapps/web/cotizacion")) return r.end(banco(url));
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
