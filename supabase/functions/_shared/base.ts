import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (cuerpo: unknown, status = 200) =>
  Response.json(cuerpo, { status, headers: cors });

function claveSecreta(): string {
  const nuevas = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (nuevas) {
    const v = Object.values(JSON.parse(nuevas))[0];
    if (typeof v === "string") return v;
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
export const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, claveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

type Admin = ReturnType<typeof admin>;
type Perfil = { id: string; rol: string; activo: boolean };

/**
 * Responde OPTIONS, comprueba la sesión y entrega el perfil de quien llama.
 * `sinSesion` atiende antes a quien se identifica de otra forma; si devuelve null, sigue lo normal.
 */
export function atender(
  accion: (r: Request, db: Admin, yo: Perfil) => Promise<Response>,
  sinSesion?: (r: Request, db: Admin) => Promise<Response | null>,
) {
  Deno.serve(async (r) => {
    if (r.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (r.method !== "POST") return json({ error: "Método no permitido." }, 405);
    try {
      const db = admin();
      const directa = sinSesion && await sinSesion(r.clone(), db);
      if (directa) return directa;
      const token = (r.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
      const { data } = await db.auth.getUser(token);
      if (!data.user) return json({ error: "Vuelve a iniciar sesión." }, 401);
      const { data: yo } = await db.from("perfiles").select("id, rol, activo")
        .eq("id", data.user.id).maybeSingle();
      if (!yo?.activo) return json({ error: "Tu usuario no está activo." }, 403);
      return await accion(r, db, yo);
    } catch (e) {
      console.error(e);
      return json({ error: "No se pudo completar. Intenta de nuevo." }, 500);
    }
  });
}
