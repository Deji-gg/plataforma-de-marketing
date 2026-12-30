# Plataforma de gastos de marketing

Reemplaza la planilla manual: proyectos, gastos en guaraníes, dólares o reales convertidos a dólares, gastos fijos y auspicios, separados por año.

- **Pantallas:** React y Vite (`src/`). Es un sitio estático.
- **Datos y sesiones:** [Supabase](https://supabase.com) (`supabase/`). La base convierte los montos, fija la cotización y decide quién puede ver o cambiar cada fila.
- **Montos reales:** no están en este repositorio y no deben subirse. La carpeta `datos/` está ignorada.

## Reglas

| Tema | Regla |
| --- | --- |
| Cotización | Banco Central del Paraguay, la última publicada hasta la fecha de pago. Si el pago es futuro, la última del día de carga. Queda fija en el gasto. |
| Año | El del proyecto. Sin proyecto, el de la fecha de pago. |
| Estados | El primer gasto pasa el proyecto a "En curso". Si se queda sin gastos, vuelve a "Aprobado". "Por aprobar" y "Cancelado" no suman al previsto. |
| Gastos fijos | Los automáticos se registran a las 7:00 de Paraguay del día de cobro (`pg_cron`, función `registrar_fijos`). Los demás se confirman a mano. No se vuelve a crear lo que alguien eliminó. |
| Anuncios | Un gasto por plataforma y mes, desde 2027. A Meta se le consulta al abrir la app; Google Ads envía sus datos con un script diario. Se conectan en **Ajustes** y se respeta lo corregido a mano. Las claves quedan en la tabla `conexiones`, que la API no deja leer. |
| Permisos | Equipo: carga y edita desde el año en curso. Coordinación: todo, más usuarios, auspicios y cotizaciones. Dirección: solo mira resultados. Los salarios no llegan al equipo. |
| Eliminar | Nada se borra de la base, se marca como eliminado. |

## Puesta en marcha

1. Crear un proyecto en Supabase y, con su [CLI](https://supabase.com/docs/guides/local-development/cli/getting-started): `supabase link`, `supabase db push` y `supabase functions deploy`.
2. En **Authentication**, desactivar el registro libre, exigir 10 caracteres por contraseña y poner la dirección del sitio en **URL Configuration**.
3. Crear el primer usuario en **Authentication > Users** y darle el permiso de Coordinación en el editor SQL:

   ```sql
   insert into public.perfiles (id, nombre, correo, rol)
   select id, 'Nombre', email, 'coordinacion' from auth.users where email = 'persona@ejemplo.com';
   ```

   Los demás se crean desde **Ajustes** en la propia app, con una clave temporal.
4. Poner la dirección y la clave pública en `.env.production`. En GitHub, elegir **Settings > Pages > Source: GitHub Actions** y ejecutar el flujo **Publicar**.

El enlace de "Olvidé mi contraseña" necesita un servidor de correo propio (SMTP) en Supabase: el que trae por defecto solo escribe a miembros del proyecto. Mientras tanto, Coordinación puede generar claves temporales.

La página del Banco Central tiene protección contra accesos automáticos y puede rechazar a la función `cotizacion`. En ese caso la app avisa y Coordinación carga el valor del día en **Ajustes**.

## Desarrollo

```sh
npm install
npm test             # cálculos y lectura de la planilla del Banco Central
npm run pila         # base, sesiones, API y funciones en Docker
npm run test:pila    # permisos, conversión y funciones contra esa pila
cp pruebas/pila/.estado/app.env .env.local && npm run dev
```
