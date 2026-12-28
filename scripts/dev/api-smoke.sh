#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Pruebas de humo contra el gateway con el usuario de prueba. Solo hace CONSULTAS y cierra la sesión que abre.
# Requiere TEST_USERNAME y TEST_PASSWORD en el entorno (nunca en el repo). No imprime tokens ni datos personales.
# Uso: npm run api:smoke [-- --refresh]   (--refresh prueba también la rotación del refresh token)
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
command -v jq >/dev/null || { echo "✗ requiere jq"; exit 2; }
: "${TEST_USERNAME:?define TEST_USERNAME en tu entorno}"; : "${TEST_PASSWORD:?define TEST_PASSWORD en tu entorno}"

envval() { grep -E "^$1=" env/.env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'; }
BASE="${BASE_URL:-$(envval BASE_URL)}"; TENANT="${TENANT_ID:-$(envval TENANT_ID)}"
[ -n "$BASE" ] && [ -n "$TENANT" ] || { echo "✗ BASE_URL/TENANT_ID no definidos (env/.env)"; exit 2; }
H=(-H "Fineract-Platform-TenantId: $TENANT" -H "Content-Type: application/json")
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then echo "✓ $1 → $2"; pass=$((pass+1)); else echo "✗ $1 → $2 (esperado $3)"; fail=$((fail+1)); fi; }
call() { curl -sS -o "$TMP/body" -w '%{http_code}' "$@"; }

echo "Gateway: $BASE · tenant: $TENANT"
BODY=$(jq -n --arg u "$TEST_USERNAME" --arg p "$TEST_PASSWORD" '{username:$u,password:$p}')
code=$(call -X POST "$BASE/self/authentication" "${H[@]}" -d "$BODY"); check "POST /self/authentication" "$code" 200
TOKEN=$(jq -r '.base64EncodedAuthenticationKey // empty' "$TMP/body"); REFRESH=$(jq -r '.refreshToken // empty' "$TMP/body")
CLIENT=$(jq -r '.clients[0] // empty' "$TMP/body")
jq -c '{authenticated, userId, clients, officeId, shouldRenewPassword, isTwoFactorAuthenticationRequired,
        hasToken: (.base64EncodedAuthenticationKey!=null), hasRefresh: (.refreshToken!=null)}' "$TMP/body"
[ -n "$TOKEN" ] || { echo "✗ sin token; se detiene"; exit 1; }

code=$(call -X POST "$BASE/self/authentication" "${H[@]}" -d "$(jq -n --arg u "$TEST_USERNAME" '{username:$u,password:"x-invalid-x"}')")
check "POST /self/authentication (contraseña inválida)" "$code" 401

code=$(call "$BASE/self/clients/$CLIENT/accounts" "${H[@]}" -H "Authorization: Basic $TOKEN"); check "GET /self/clients/{id}/accounts" "$code" 200
jq -c '{savings: (.savingsAccounts|length), loans: (.loanAccounts|length)}' "$TMP/body" 2>/dev/null
code=$(call "$BASE/self/clients/$CLIENT/accounts" "${H[@]}" -H "Authorization: Bearer $TOKEN")
if [ "$code" = 401 ] || [ "$code" = 403 ]; then check "GET accounts con Bearer (debe rechazarse: 401/403)" ok ok; else check "GET accounts con Bearer (debe rechazarse: 401/403)" "$code" "401|403"; fi
code=$(call "$BASE/self/stepup/config" "${H[@]}" -H "Authorization: Basic $TOKEN"); echo "· GET /self/stepup/config → $code $(jq -c '{enabled, protectedActions, availableChannels}' "$TMP/body" 2>/dev/null)"

# Actividad: solo totales y tipos, nunca nombres, montos ni IP.
code=$(call "$BASE/self/activity?limit=5&offset=0" "${H[@]}" -H "Authorization: Basic $TOKEN"); check "GET /self/activity" "$code" 200
jq -c '{totalFilteredRecords, types: [.pageItems[]?.type], horaSinZona: ([.pageItems[]?.occurredAt | test("(Z|[+-][0-9]{2}:[0-9]{2})$") | not] | all)}' "$TMP/body" 2>/dev/null
code=$(call "$BASE/self/activity?type=LOGIN" "${H[@]}"); if [ "$code" = 401 ] || [ "$code" = 403 ]; then check "GET /self/activity sin sesión (debe rechazarse)" ok ok; else check "GET /self/activity sin sesión (debe rechazarse)" "$code" "401|403"; fi

if [ "${1:-}" = "--refresh" ]; then
  code=$(call -X POST "$BASE/self/authentication/token" "${H[@]}" -d "$(jq -n --arg r "$REFRESH" '{refreshToken:$r}')")
  echo "· refresh SIN Authorization → $code (200 si el servidor tiene el refresh público de la tercera entrega; 401/403 si no)"
  code=$(call -X POST "$BASE/self/authentication/token" "${H[@]}" -H "Authorization: Basic $TOKEN" -d "$(jq -n --arg r "$REFRESH" '{refreshToken:$r}')")
  check "refresh CON Authorization: Basic" "$code" 200
  NEWTOKEN=$(jq -r '.base64EncodedAuthenticationKey // empty' "$TMP/body"); NEWREFRESH=$(jq -r '.refreshToken // empty' "$TMP/body")
  if [ -n "$NEWTOKEN" ]; then
    [ "$NEWREFRESH" != "$REFRESH" ] && echo "✓ refreshToken rotado" || echo "✗ refreshToken no cambió"
    code=$(call -X POST "$BASE/self/authentication/token" "${H[@]}" -H "Authorization: Basic $NEWTOKEN" -d "$(jq -n --arg r "$REFRESH" '{refreshToken:$r}')")
    echo "· refresh con el refreshToken VIEJO → $code (se espera rechazo)"
    TOKEN="$NEWTOKEN"
  fi
fi

code=$(call -X POST "$BASE/self/authentication/logout" "${H[@]}" -H "Authorization: Basic $TOKEN"); check "POST /self/authentication/logout (sin cuerpo)" "$code" 200
code=$(call "$BASE/self/clients" "${H[@]}" -H "Authorization: Basic $TOKEN"); check "GET /self/clients con token revocado" "$code" 401

echo "Resultado: $pass OK · $fail fallos"
[ "$fail" -eq 0 ]
