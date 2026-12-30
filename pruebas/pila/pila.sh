#!/usr/bin/env bash
# Levanta la misma pila que usa Supabase (base, sesiones, API y funciones) para probar en local.
# Uso: npm run pila          (para apagarla: npm run pila -- apagar)
set -euo pipefail
cd "$(dirname "$0")"
raiz=$(cd ../.. && pwd)
mkdir -p .estado
docker rm -f gm-base gm-sesiones gm-api gm-funciones >/dev/null 2>&1 || true
if [ -f .estado/puerta.pid ]; then kill "$(cat .estado/puerta.pid)" 2>/dev/null || true; rm .estado/puerta.pid; fi
[ "${1:-}" = apagar ] && exit 0

secreto=$(node claves.mjs secreto)
docker run -d --name gm-base --network host -e POSTGRES_PASSWORD=pruebas -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:17-alpine -p 54330 >/dev/null
sql() { docker exec -i -e PGPORT=54330 gm-base psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
for _ in $(seq 60); do sql -c 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
sql < roles.sql

docker run -d --name gm-sesiones --network host \
  -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=54331 -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:pruebas@127.0.0.1:54330/postgres" \
  -e GOTRUE_SITE_URL=http://127.0.0.1:5173 -e GOTRUE_JWT_SECRET="$secreto" -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_EXP=3600 \
  -e GOTRUE_DISABLE_SIGNUP=true -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_PASSWORD_MIN_LENGTH=10 \
  supabase/gotrue:v2.200.0 >/dev/null
for _ in $(seq 60); do curl -fs http://127.0.0.1:54331/health >/dev/null && break; sleep 0.5; done
for f in "$raiz"/supabase/migrations/*.sql; do sql < "$f"; done

docker run -d --name gm-api --network host -e PGRST_DB_URI="postgres://authenticator:pruebas@127.0.0.1:54330/postgres" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$secreto" -e PGRST_DB_MAX_ROWS=1000 \
  -e PGRST_SERVER_PORT=54332 postgrest/postgrest:v18.0 >/dev/null
docker run -d --name gm-funciones --network host -v "$raiz/supabase/functions:/funciones:ro" -v "$PWD/principal.ts:/principal/index.ts:ro" \
  -e SUPABASE_URL=http://127.0.0.1:54321 -e SUPABASE_SERVICE_ROLE_KEY="$(node claves.mjs service_role)" -e BCP_URL=http://127.0.0.1:54321 -e META_URL=http://127.0.0.1:54321 \
  ${EXTRA_FUNCIONES:-} supabase/edge-runtime:v1.83.0 start --main-service /principal -p 54333 >/dev/null
nohup node puerta.mjs > .estado/puerta.log 2>&1 & echo $! > .estado/puerta.pid
for _ in $(seq 60); do curl -fs -o /dev/null http://127.0.0.1:54332/ && break; sleep 0.5; done
for _ in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:54333/usuarios -X OPTIONS && break; sleep 0.5; done
printf 'VITE_SUPABASE_URL=http://127.0.0.1:54321\nVITE_SUPABASE_KEY=%s\n' "$(node claves.mjs anon)" > .estado/app.env
echo "Pila lista en http://127.0.0.1:54321"
