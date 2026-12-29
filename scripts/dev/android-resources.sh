#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Makes the Android icons and the opening screen of the active brand (git ignores them) with the Capacitor tool, from
# brands/<brand>/resources/icon and resources/splash. @capacitor/assets wants the five files together: they are copied to
# android/.brand-resources/. It only runs again if a file is missing, the brand changed or one of its pictures changed
# (android/.brand-assets keeps the brand and the fingerprint of the pictures).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

BRAND_ID=$(node scripts/brand/brand-info.mjs id)
RES_STAMP=android/.brand-assets
RES_FILES=()
for f in icon/icon-only icon/icon-foreground icon/icon-background splash/splash splash/splash-dark; do
  RES_FILES+=("brands/$BRAND_ID/resources/$f.png")
done
KEY_FILES=("${RES_FILES[@]}")
DARK_SYMBOL="brands/$BRAND_ID/resources/icon/icon-foreground-dark.png" # optional
if [ -f "$DARK_SYMBOL" ]; then KEY_FILES+=("$DARK_SYMBOL"); fi
RES_KEY="$BRAND_ID $(cat "${KEY_FILES[@]}" 2>/dev/null | sha256sum | cut -c1-16)"
SPLASH_ICON=android/app/src/main/res/drawable-nodpi/splash_icon.png
if [ ! -f android/app/src/main/res/drawable/splash.png ] || [ ! -f "$SPLASH_ICON" ] || [ "$(cat "$RES_STAMP" 2>/dev/null)" != "$RES_KEY" ]; then
  ICON_BG=$(node scripts/brand/brand-info.mjs native.iconBackground)
  SPLASH_BG=$(node scripts/brand/brand-info.mjs native.splashBackground)
  echo "── npx @capacitor/assets generate (brand $BRAND_ID)"
  STAGE=android/.brand-resources
  rm -rf "$STAGE" && mkdir -p "$STAGE"
  for f in "${RES_FILES[@]}"; do
    cp "$f" "$STAGE/" || { echo "✗ missing $f (npm run check:brand)"; exit 1; }
  done
  npx @capacitor/assets generate --android --assetPath "$STAGE" \
    --iconBackgroundColor "$ICON_BG" --iconBackgroundColorDark "$ICON_BG" \
    --splashBackgroundColor "$SPLASH_BG" --splashBackgroundColorDark "$SPLASH_BG"
  # Opening screen (values/styles.xml): the symbol of the icon on native.splashBackground.
  mkdir -p "$(dirname "$SPLASH_ICON")" && cp "$STAGE/icon-foreground.png" "$SPLASH_ICON"
  # Dark mode: its own symbol if the brand has one. If not, the one of the previous brand is removed and the same is used.
  SPLASH_ICON_DARK=android/app/src/main/res/drawable-night-nodpi/splash_icon.png
  rm -f "$SPLASH_ICON_DARK"
  if [ -f "$DARK_SYMBOL" ]; then mkdir -p "$(dirname "$SPLASH_ICON_DARK")" && cp "$DARK_SYMBOL" "$SPLASH_ICON_DARK"; fi
  printf '%s\n' "$RES_KEY" > "$RES_STAMP"
fi
