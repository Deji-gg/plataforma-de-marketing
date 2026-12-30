import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useId, useState } from "react";
import { MESL } from "./formato.ts";

export const Icono = ({ d, s = 20 }: { d: string; s?: number }) => (
  <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}><path d={d} /></svg>
);

export function Barra({ parte, total, color = "var(--real)", alto = 10 }: { parte: number; total: number; color?: string; alto?: number }) {
  const w = total > 0 ? Math.min(100, (parte / total) * 100) : parte > 0 ? 100 : 0;
  return <span className="barra" style={{ height: alto }}><span style={{ width: w + "%", background: color }} /></span>;
}

export function Campo({ t, ...p }: { t: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="campo"><label htmlFor={id}>{t}</label><input id={id} className="i" {...p} /></div>;
}
export function Lista({ t, children, ...p }: { t: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div className="campo"><label htmlFor={id}>{t}</label><select id={id} className="i" {...p}>{children}</select></div>;
}
export const Opciones = ({ de }: { de: readonly string[] }) => de.map((v) => <option key={v}>{v}</option>);
export const Meses = () => MESL.map((v, i) => <option key={v} value={i + 1}>{v}</option>);
export const Titulo = ({ t, children }: { t: string; children?: ReactNode }) => (
  <header className="fila entre"><h1 className="h1">{t}</h1><div className="fila">{children}</div></header>
);

const guardado = () => { try { return localStorage.getItem("tema-gastos"); } catch { return null; } };
document.documentElement.dataset.tema = guardado() === "oscuro" ? "oscuro" : "claro";
export function BotonTema() {
  const [tema, setTema] = useState(document.documentElement.dataset.tema);
  const osc = tema === "oscuro";
  return (
    <button type="button" className="b g" onClick={() => {
      const v = osc ? "claro" : "oscuro";
      document.documentElement.dataset.tema = v;
      try { localStorage.setItem("tema-gastos", v); } catch { /* sin almacenamiento */ }
      setTema(v);
    }}>
      <Icono s={18} d={osc ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"
        : "M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10z"} />
      {osc ? "Modo claro" : "Modo oscuro"}
    </button>
  );
}
