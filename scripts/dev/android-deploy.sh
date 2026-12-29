#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Construye, sincroniza, instala y abre la app en el dispositivo Android SOLO con comandos de Ionic CLI y Capacitor.
#
# Uso:
#   npm run android:deploy -- --list                 # dispositivos y emuladores (npx cap run android --list)
#   npm run android:deploy [-- --target <id>]        # build web + sync + compilación nativa + instalación + arranque
#   npm run android:deploy -- --live [--target <id>] # depuración con live reload y logs de consola en la terminal
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

TARGET="${ANDROID_SERIAL:-}"; LIVE=0; LIST=0
while [ $# -gt 0 ]; do
  case "$1" in
    --target|--serial) TARGET="$2"; shift 2;;
    --live) LIVE=1; shift;;
    --list) LIST=1; shift;;
    *) echo "✗ opción desconocida: $1"; exit 2;;
  esac
done
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
[ -d "$ANDROID_HOME" ] || { echo "✗ ANDROID_HOME no existe: $ANDROID_HOME"; exit 2; }

IONIC=(npx --no-install ionic)
"${IONIC[@]}" --version >/dev/null 2>&1 || { echo "✗ falta @ionic/cli local: npm i -D @ionic/cli@7 --legacy-peer-deps"; exit 2; }

if [ "$LIST" -eq 1 ]; then
  npx cap run android --list
  exit 0
fi

if [ -z "$TARGET" ]; then
  JSON=$(npx cap run android --list --json 2>/dev/null || true)
  TARGETS=$(printf '%s' "$JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const a=JSON.parse(d);(Array.isArray(a)?a:[]).forEach(t=>t&&t.id&&console.log(t.id))}catch{}})')
  COUNT=$(printf '%s' "$TARGETS" | grep -c . || true)
  if [ "$COUNT" -ne 1 ]; then
    echo "✗ se necesita un solo dispositivo o --target <id>. Dispositivos detectados:"
    npx cap run android --list || true
    exit 2
  fi
  TARGET="$TARGETS"
fi
echo "Dispositivo: $TARGET"

# Íconos y pantalla de apertura de la marca activa (los comparte con android-release.sh).
bash scripts/dev/android-resources.sh

if [ "$LIVE" -eq 1 ]; then
  echo "── ionic capacitor run android -l --external --consolelogs (Ctrl+C para terminar)"
  exec "${IONIC[@]}" capacitor run android -l --external --consolelogs --target "$TARGET"
fi

echo "── ionic capacitor run android --target $TARGET"
set +e
"${IONIC[@]}" capacitor run android --target "$TARGET" 2>&1 | tee /tmp/android-deploy.log
RC=${PIPESTATUS[0]}
set -e
if grep -q 'INSTALL_FAILED_UPDATE_INCOMPATIBLE' /tmp/android-deploy.log; then
  echo "✗ La app instalada tiene otra firma. Desinstalarla BORRA los datos locales: hazlo solo si puedes perderlos."
  exit 3
fi
[ "$RC" -eq 0 ] || { echo "✗ ionic capacitor run terminó con código $RC (ver /tmp/android-deploy.log)"; exit "$RC"; }

echo "✓ Instalada y abierta."
BRAND_ID=$(node scripts/brand/brand-info.mjs id)
APP_ID=$(node scripts/brand/brand-info.mjs native.appId)
echo "Para depurar: chrome://inspect/#devices → WebView de $APP_ID (marca $BRAND_ID)."
