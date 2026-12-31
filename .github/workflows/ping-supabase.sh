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
falla() {
  echo "::error::La base de datos de Supabase no responde ($1)."
  echo "Lo más probable es que el proyecto esté pausado. Para reactivarlo:"
  echo "  1. Entren a https://supabase.com/dashboard"
  echo "  2. Abran el proyecto de Querencia y toquen 'Restore project' (o 'Resume')."
  echo "  3. Esperen unos minutos y vuelvan a ejecutar esta tarea desde la pestaña Actions."
  echo "Si el proyecto ya no aparece en la lista, fue eliminado: hay que crear uno nuevo (ver GUIA_BASE_DE_DATOS.md)."
  exit 1
}
RES=$(curl -sS --retry 3 --retry-delay 20 --retry-all-errors -m 30 -X POST "$URL/rest/v1/rpc/q_load" -H "apikey: $KEY" "${AUTH[@]}" \
  -H "Content-Type: application/json" -d '{"p_token":"ping"}' -w '\n%{http_code}' 2>&1) || { echo "$RES" | sed '$d'; falla "sin conexión"; }
CODE=$(echo "$RES" | tail -n 1)
BODY=$(echo "$RES" | sed '$d')
echo "Respuesta ($CODE): $BODY"
case "$CODE" in 2??) ;; *) falla "respondió con el código $CODE" ;; esac
echo "$BODY" | grep -q '"sesion"' && echo "Base de datos activa." || falla "respuesta inesperada"
