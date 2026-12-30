import { type FormEvent, useState } from "react";
import { sb } from "./servidor.ts";
import { BotonTema, Campo } from "./ui.tsx";

const Marco = ({ children }: { children: React.ReactNode }) => (
  <div className="acceso">
    <div className="portada"><h1>Gastos de marketing</h1><p>Proyectos, gastos fijos y auspicios del equipo, en dólares y por año.</p></div>
    <div className="entrada">{children}<BotonTema /></div>
  </div>
);

export function Entrar() {
  const [correo, setCorreo] = useState(""), [clave, setClave] = useState("");
  const [olvido, setOlvido] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState(""), [espera, setEspera] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setOk(""); setEspera(true);
    if (olvido) {
      const { error } = await sb.auth.resetPasswordForEmail(correo.trim(), { redirectTo: location.origin + location.pathname });
      if (error) setError("No se pudo enviar el correo. Pide a Coordinación una clave temporal.");
      else setOk("Si el correo tiene usuario, te llegará un enlace. Si no llega, pide a Coordinación una clave temporal.");
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: correo.trim(), password: clave });
      if (error) setError(error.code === "invalid_credentials" ? "El correo o la contraseña no coinciden."
        : error.status === 429 ? "Demasiados intentos. Espera unos minutos." : "No se pudo entrar. Revisa tu conexión e intenta de nuevo.");
    }
    setEspera(false);
  };
  return (
    <Marco>
      <form className="c pila" onSubmit={enviar}>
        <h2 style={{ fontSize: 24, fontWeight: 600 }}>{olvido ? "Recuperar contraseña" : "Iniciar sesión"}</h2>
        <Campo t="Correo" type="email" required autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        {!olvido && <Campo t="Contraseña" type="password" required autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />}
        {error && <p role="alert" className="alerta">{error}</p>}
        {ok && <p role="status" className="caja">{ok}</p>}
        <button className="b" disabled={espera}>{olvido ? "Enviar enlace" : "Entrar"}</button>
        <button type="button" className="b t" onClick={() => { setOlvido(!olvido); setError(""); setOk(""); }}>
          {olvido ? "Volver a iniciar sesión" : "Olvidé mi contraseña"}</button>
      </form>
    </Marco>
  );
}

export function NuevaClave({ alTerminar }: { alTerminar: () => void }) {
  const [a, setA] = useState(""), [b, setB] = useState(""), [error, setError] = useState(""), [espera, setEspera] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (a.length < 10) return setError("Usa al menos 10 caracteres.");
    if (a !== b) return setError("Las dos contraseñas no coinciden.");
    setError(""); setEspera(true);
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) setError(error.code === "same_password" ? "Elige una contraseña distinta de la temporal."
      : error.code === "weak_password" ? "Esa contraseña es muy fácil de adivinar. Prueba otra." : "No se pudo guardar. Intenta de nuevo.");
    else {
      const { error: e2 } = await sb.rpc("clave_cambiada");
      if (e2) setError("No se pudo guardar. Intenta de nuevo."); else alTerminar();
    }
    setEspera(false);
  };
  return (
    <Marco>
      <form className="c pila" onSubmit={enviar}>
        <h2 style={{ fontSize: 24, fontWeight: 600 }}>Crea tu contraseña</h2>
        <p className="mu">Solo tú la vas a conocer. Usa al menos 10 caracteres.</p>
        <Campo t="Contraseña nueva" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />
        <Campo t="Repite la contraseña" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
        {error && <p role="alert" className="alerta">{error}</p>}
        <button className="b" disabled={espera}>Guardar y entrar</button>
      </form>
    </Marco>
  );
}
