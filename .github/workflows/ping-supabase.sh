#!/usr/bin/env bash
# Lee la configuración de Supabase de js/config.js y hace una consulta mínima.
set -euo pipefail
CFG="${1:-js/config.js}"
URL=$(sed -n "s/^window\.QUERENCIA_SUPABASE_URL *= *'\([^']*\)'.*/\1/p" "$CFG")
KEY=$(sed -n "s/^window\.QUERENCIA_SUPABASE_KEY *= *'\([^']*\)'.*/\1/p" "$CFG")
if [ -z "$URL" ] || [ -z "$KEY" ]; then
  echo "Supabase no está configurado en $CFG; no hay nada que mantener activo."
  exit 0
fi
URL="${URL%/}"
AUTH=()
case "$KEY" in sb_*) ;; *) AUTH=(-H "Authorization: Bearer $KEY") ;; esac
RES=$(curl -fsS -X POST "$URL/rest/v1/rpc/q_load" -H "apikey: $KEY" "${AUTH[@]}" -H "Content-Type: application/json" -d '{"p_token":"ping"}')
echo "Respuesta: $RES"
echo "$RES" | grep -q '"sesion"' && echo "Base de datos activa."
