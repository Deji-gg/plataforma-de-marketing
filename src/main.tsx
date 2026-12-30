import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import "./estilos.css";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Entrar, NuevaClave } from "./Acceso.tsx";
import { App } from "./App.tsx";
import type { Perfil } from "./modelo.ts";
import { configurado, sb } from "./servidor.ts";

function Raiz() {
  // undefined: averiguando; null: sin sesión.
  const [uid, setUid] = useState<string | null | undefined>();
  const [perfil, setPerfil] = useState<Perfil | null | undefined>();
  const [recupera, setRecupera] = useState(false), [error, setError] = useState(false);

  useEffect(() => {
    const { data } = sb.auth.onAuthStateChange((ev, s) => {
      if (ev === "PASSWORD_RECOVERY") setRecupera(true);
      if (ev === "SIGNED_OUT") setRecupera(false);
      setUid(s?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const leer = useCallback(async () => {
    setError(false);
    if (!uid) return setPerfil(undefined);
    const { data, error } = await sb.from("perfiles").select("*").eq("id", uid).maybeSingle();
    if (error) return setError(true);
    setPerfil(data);
  }, [uid]);
  useEffect(() => { setPerfil(undefined); void leer(); }, [leer]);

  const salir = <button className="b g" onClick={() => void sb.auth.signOut()}>Cerrar sesión</button>;
  if (!configurado) return <p className="centro">Falta conectar la base de datos. Mira el README.</p>;
  if (uid === null) return <Entrar />;
  if (error) return <div className="centro"><div className="c pila"><p>No hay conexión con el servidor.</p><button className="b" onClick={() => void leer()}>Reintentar</button>{salir}</div></div>;
  if (uid === undefined || perfil === undefined) return <p className="centro mu" role="status">Cargando…</p>;
  if (!perfil?.activo) return <div className="centro"><div className="c pila"><p>Tu usuario no está activo. Habla con Coordinación.</p>{salir}</div></div>;
  if (recupera || perfil.cambiar_clave) return <NuevaClave alTerminar={() => { setRecupera(false); void leer(); }} />;
  return <App key={perfil.id} yo={perfil} />;
}

createRoot(document.getElementById("raiz")!).render(<Raiz />);
