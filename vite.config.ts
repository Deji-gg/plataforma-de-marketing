import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Rutas relativas: sirve igual en un dominio propio o en una subcarpeta (GitHub Pages).
export default defineConfig({ base: "./", plugins: [react()] });
