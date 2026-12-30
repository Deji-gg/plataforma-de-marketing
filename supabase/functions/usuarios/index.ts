// Altas, claves temporales y permisos. Solo Coordinación.
import { atender, json } from "../_shared/base.ts";

const ROLES = ["equipo", "coordinacion", "direccion"];

function claveTemporal() {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  while (c.length < 14) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < 256 - (256 % letras.length)) c += letras[n % letras.length];
  }
  return c;
}

atender(async (r, db, yo) => {
  if (yo.rol !== "coordinacion") return json({ error: "Solo Coordinación maneja usuarios." }, 403);
  const p = await r.json().catch(() => ({}));

  if (p.accion === "crear") {
    const nombre = String(p.nombre ?? "").trim();
    const correo = String(p.correo ?? "").trim().toLowerCase();
    if (!nombre || !/^\S+@\S+\.\S+$/.test(correo) || !ROLES.includes(p.rol)) {
      return json({ error: "Revisa el nombre, el correo y el permiso." }, 400);
    }
    const clave = claveTemporal();
    const { data, error } = await db.auth.admin.createUser({
      email: correo, password: clave, email_confirm: true,
    });
    if (error) {
      const ya = error.code === "email_exists";
      return json({ error: ya ? "Ese correo ya tiene usuario." : "No se pudo crear el usuario." }, 400);
    }
    const { error: e } = await db.from("perfiles")
      .insert({ id: data.user.id, nombre, correo, rol: p.rol, cambiar_clave: true });
    if (e) {
      await db.auth.admin.deleteUser(data.user.id);
      throw e;
    }
    return json({ clave });
  }

  const id = String(p.id ?? "");
  if (id === yo.id) return json({ error: "No puedes cambiar tu propio usuario desde aquí." }, 400);

  if (p.accion === "clave") {
    const clave = claveTemporal();
    const { data: existe } = await db.from("perfiles").select("id").eq("id", id).maybeSingle();
    if (!existe) return json({ error: "Ese usuario no existe." }, 404);
    const { error } = await db.auth.admin.updateUserById(id, { password: clave });
    if (error) throw error;
    await db.from("perfiles").update({ cambiar_clave: true }).eq("id", id);
    return json({ clave });
  }
  if (p.accion === "permiso") {
    if (!ROLES.includes(p.rol) || typeof p.activo !== "boolean") {
      return json({ error: "Permiso no válido." }, 400);
    }
    const { error } = await db.from("perfiles").update({ rol: p.rol, activo: p.activo }).eq("id", id);
    if (error) throw error;
    return json({ ok: true });
  }
  return json({ error: "Acción desconocida." }, 400);
});
