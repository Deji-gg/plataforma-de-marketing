// Claves de juguete para la pila local. No sirven en ningún otro sitio.
import { createHmac } from "node:crypto";
export const SECRETO = "pila-de-pruebas-local-sin-valor-fuera-de-aqui";
const b = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
export const clave = (role) => {
  const t = `${b({ alg: "HS256", typ: "JWT" })}.${b({ role, iss: "pruebas", exp: 4102444800 })}`;
  return `${t}.${createHmac("sha256", SECRETO).update(t).digest("base64url")}`;
};
if (process.argv[2]) console.log(process.argv[2] === "secreto" ? SECRETO : clave(process.argv[2]));
