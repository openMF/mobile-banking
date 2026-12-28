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

# Íconos y splash (ignorados por git) con la herramienta de Capacitor, desde brands/<marca activa>/resources/icon y
# resources/splash. @capacitor/assets espera los cinco archivos juntos: se copian a android/.brand-resources/.
# Se regeneran si faltan, si la marca activa cambió o si cambió alguna de sus imágenes desde la última generación
# (android/.brand-assets guarda la marca y la huella de las cinco imágenes).
BRAND_ID=$(node scripts/brand/brand-info.mjs id)
RES_STAMP=android/.brand-assets
RES_FILES=()
for f in icon/icon-only icon/icon-foreground icon/icon-background splash/splash splash/splash-dark; do
  RES_FILES+=("brands/$BRAND_ID/resources/$f.png")
done
KEY_FILES=("${RES_FILES[@]}")
DARK_SYMBOL="brands/$BRAND_ID/resources/icon/icon-foreground-dark.png" # opcional
if [ -f "$DARK_SYMBOL" ]; then KEY_FILES+=("$DARK_SYMBOL"); fi
RES_KEY="$BRAND_ID $(cat "${KEY_FILES[@]}" 2>/dev/null | sha256sum | cut -c1-16)"
SPLASH_ICON=android/app/src/main/res/drawable-nodpi/splash_icon.png
if [ ! -f android/app/src/main/res/drawable/splash.png ] || [ ! -f "$SPLASH_ICON" ] || [ "$(cat "$RES_STAMP" 2>/dev/null)" != "$RES_KEY" ]; then
  ICON_BG=$(node scripts/brand/brand-info.mjs native.iconBackground)
  SPLASH_BG=$(node scripts/brand/brand-info.mjs native.splashBackground)
  echo "── npx @capacitor/assets generate (marca $BRAND_ID)"
  STAGE=android/.brand-resources
  rm -rf "$STAGE" && mkdir -p "$STAGE"
  for f in "${RES_FILES[@]}"; do
    cp "$f" "$STAGE/" || { echo "✗ falta $f (npm run check:brand)"; exit 1; }
  done
  npx @capacitor/assets generate --android --assetPath "$STAGE" \
    --iconBackgroundColor "$ICON_BG" --iconBackgroundColorDark "$ICON_BG" \
    --splashBackgroundColor "$SPLASH_BG" --splashBackgroundColorDark "$SPLASH_BG"
  # Pantalla de apertura (values/styles.xml): el símbolo del ícono sobre native.splashBackground.
  mkdir -p "$(dirname "$SPLASH_ICON")" && cp "$STAGE/icon-foreground.png" "$SPLASH_ICON"
  # En modo oscuro, el suyo si la marca lo trae. Si no, se quita el de la marca anterior y se usa el mismo.
  SPLASH_ICON_DARK=android/app/src/main/res/drawable-night-nodpi/splash_icon.png
  rm -f "$SPLASH_ICON_DARK"
  if [ -f "$DARK_SYMBOL" ]; then mkdir -p "$(dirname "$SPLASH_ICON_DARK")" && cp "$DARK_SYMBOL" "$SPLASH_ICON_DARK"; fi
  printf '%s\n' "$RES_KEY" > "$RES_STAMP"
fi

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
APP_ID=$(node scripts/brand/brand-info.mjs native.appId)
echo "Para depurar: chrome://inspect/#devices → WebView de $APP_ID (marca $BRAND_ID)."
