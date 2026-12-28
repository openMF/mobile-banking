#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Verificación completa, la misma que corre en cada pull request (CONTRIBUTING.md).
# Uso: npm run verify [-- --quick] [-- --update-baseline]
#   --quick            omite build:prod (para iterar; antes de commitear se corre completo)
#   --update-baseline  reescribe la línea base de lint y pruebas con los resultados actuales.
#                      Úsalo solo cuando el cambio la mejora.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

QUICK=0; UPDATE=0
for a in "$@"; do
  case "$a" in --quick) QUICK=1;; --update-baseline) UPDATE=1;; esac
done

LOGDIR="${TMPDIR:-/tmp}/mobile-banking-verify"; mkdir -p "$LOGDIR"
declare -a RESULTS=(); FAILED=0
ok()   { RESULTS+=("✓ $1"); }
bad()  { RESULTS+=("✗ $1"); FAILED=1; }
step() { echo; echo "── $1"; }

step "Entorno"
node scripts/brand/sync-brand.mjs || exit 2
for f in env/.env env/.prod.env; do
  [ -f "$f" ] || { echo "Falta $f. Ejecuta: npm run env:init (y revisa los valores)"; exit 2; }
done
ok "env/*.env presentes"

step "Lint"
npx eslint . --ext .ts,.html -f json -o "$LOGDIR/lint.json" >/dev/null 2>&1
read -r LERR LWARN < <(node -e '
  const r=require(process.argv[1]); let e=0,w=0; for(const f of r){e+=f.errorCount;w+=f.warningCount}
  console.log(e, w);' "$LOGDIR/lint.json")
BWARN=$(node -e 'console.log(require("./scripts/dev/baseline/lint.json").warnings)')
echo "errores=$LERR advertencias=$LWARN (base $BWARN)"
if [ "$UPDATE" -eq 1 ] && [ "$LERR" -eq 0 ]; then
  printf '{\n  "errors": 0,\n  "warnings": %s\n}\n' "$LWARN" > scripts/dev/baseline/lint.json; BWARN=$LWARN
fi
if [ "$LERR" -gt 0 ]; then
  npx eslint . --ext .ts,.html --quiet | tail -30
  bad "lint: $LERR errores"
elif [ "$LWARN" -gt "$BWARN" ]; then
  bad "lint: advertencias $LWARN > base $BWARN (corrige las nuevas: npx eslint <archivos tocados>)"
else
  ok "lint: 0 errores, $LWARN advertencias (base $BWARN)"
fi

step "Build (dev)"
if npm run -s build > "$LOGDIR/build.log" 2>&1; then ok "build"; else tail -30 "$LOGDIR/build.log"; bad "build"; fi

if [ "$QUICK" -eq 0 ]; then
  step "Build (prod)"
  if npm run -s build:prod > "$LOGDIR/build-prod.log" 2>&1; then
    SIZE=$(grep -aE 'Initial total' "$LOGDIR/build-prod.log" | tail -1 | tr -s ' |' ' ' | sed 's/^ *//')
    ok "build:prod (${SIZE:-sin tamaño})"
  else tail -30 "$LOGDIR/build-prod.log"; bad "build:prod"; fi
else
  RESULTS+=("- build:prod omitido (--quick): NO commitear sin la corrida completa")
fi

step "Pruebas unitarias"
npm run -s test:ci > "$LOGDIR/test.log" 2>&1 || true
if [ "$UPDATE" -eq 1 ]; then node scripts/dev/test-report.mjs "$LOGDIR/test.log" --update; fi
if node scripts/dev/test-report.mjs "$LOGDIR/test.log"; then ok "test: sin fallos nuevos"; else bad "test: fallos nuevos o la suite no corrió (log: $LOGDIR/test.log)"; fi

step "i18n"
if node scripts/dev/check-i18n.mjs; then ok "i18n"; else bad "i18n"; fi
if node scripts/dev/check-bottom-bar.mjs; then ok "barra inferior"; else bad "barra inferior"; fi

step "Ventanas y avisos"
if node scripts/dev/check-dialogs.mjs; then ok "ventanas y avisos con el diseño actual"; else bad "ventanas y avisos (docs/architecture.md)"; fi

step "Marca"
# Arquitectura de marca: brands/<id> completas y src/ sin colores ni nombres de institución (docs/branding.md).
if node scripts/brand/check-brand.mjs; then ok "marca ($(node scripts/brand/brand-info.mjs id))"; else bad "marca"; fi

step "Licencia"
# Todo archivo de código lleva el encabezado de la MPL 2.0 (scripts/license/exceptions.json: los que no, y por qué).
if node scripts/license/file-headers.mjs; then ok "licencia: encabezado MPL 2.0"; else bad "licencia (npm run headers:add)"; fi

step "Secretos"
if bash scripts/dev/check-secrets.sh; then ok "secretos"; else bad "secretos"; fi

step "Línea base"
# La línea base solo puede bajar: subirla oculta regresiones .
BASE_OK=1
HEAD_WARN=$(git show HEAD:scripts/dev/baseline/lint.json 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{console.log(JSON.parse(d).warnings)}catch{console.log("")}})')
CUR_WARN=$(node -e 'console.log(require("./scripts/dev/baseline/lint.json").warnings)')
if [ -n "$HEAD_WARN" ] && [ "$CUR_WARN" -gt "$HEAD_WARN" ]; then
  echo "baseline/lint.json: $CUR_WARN advertencias > $HEAD_WARN en HEAD"; BASE_OK=0
fi
HEAD_FAILS=$(git show HEAD:scripts/dev/baseline/test-failures.txt 2>/dev/null | grep -c . || true)
CUR_FAILS=$(grep -c . scripts/dev/baseline/test-failures.txt || true)
if [ -n "$HEAD_FAILS" ] && [ "$HEAD_FAILS" -gt 0 ] && [ "$CUR_FAILS" -gt "$HEAD_FAILS" ]; then
  echo "baseline/test-failures.txt: $CUR_FAILS fallos > $HEAD_FAILS en HEAD"; BASE_OK=0
fi
if [ "$BASE_OK" -eq 1 ]; then ok "línea base sin aumentos"; else bad "la línea base subió: corrige las advertencias o pruebas nuevas en lugar de subirla"; fi

step "Modos de archivo"
MODES=$(git diff HEAD --summary | grep 'mode change' || true)
if [ -n "$MODES" ]; then echo "$MODES"; bad "cambios de modo (restaura con chmod +x)"; else ok "sin cambios de modo"; fi

step "console.* nuevos"
CONSOLE=$(git diff HEAD -U0 --no-color -- ':(glob)src/**/*.ts' ':(glob,exclude)src/**/*.spec.ts' | grep -E '^\+' | grep -vE '^\+\+\+' | grep -E '\bconsole\.(log|debug|info|warn|error)\(' || true)
if [ -n "$CONSOLE" ]; then echo "$CONSOLE" | cut -c1-140; bad "console.* nuevos en src/"; else ok "sin console.* nuevos"; fi

echo; echo "══ Resumen verify"; printf '%s\n' "${RESULTS[@]}"
echo "Logs: $LOGDIR"
exit $FAILED
