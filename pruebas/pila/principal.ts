// Arranque de las funciones en la pila de pruebas: una carpeta, una función.
Deno.serve((r: Request) => {
  const nombre = new URL(r.url).pathname.split("/")[1];
  // @ts-ignore: existe solo dentro del motor de funciones de Supabase
  return EdgeRuntime.userWorkers.create({
    servicePath: `/funciones/${nombre}`, memoryLimitMb: 150, workerTimeoutMs: 60_000, noModuleCache: false,
    envVars: Object.entries(Deno.env.toObject()),
  }).then((w: { fetch: (r: Request) => Promise<Response> }) => w.fetch(r));
});
