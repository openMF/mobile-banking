#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Makes the iOS icon and the opening screen of the active brand (git ignores them) with the Capacitor tool, from
# brands/<brand>/resources/icon and resources/splash. It only runs again if a file is missing, the brand changed or one of
# its pictures changed (ios/.brand-assets keeps the brand and the fingerprint of the pictures).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

BRAND_ID=$(node scripts/brand/brand-info.mjs id)
STAMP=ios/.brand-assets
ASSETS=ios/App/App/Assets.xcassets
FILES=()
for f in icon/icon-only icon/icon-foreground icon/icon-background splash/splash splash/splash-dark; do
  FILES+=("brands/$BRAND_ID/resources/$f.png")
done
for f in "${FILES[@]}"; do
  [ -f "$f" ] || { echo "✗ missing $f (npm run check:brand)"; exit 1; }
done
KEY="$BRAND_ID $(cat "${FILES[@]}" | shasum -a 256 | cut -c1-16)"
if [ -f "$ASSETS/AppIcon.appiconset/Contents.json" ] && [ -f "$ASSETS/Splash.imageset/Contents.json" ] \
  && [ "$(cat "$STAMP" 2>/dev/null)" = "$KEY" ]; then exit 0; fi

ICON_BG=$(node scripts/brand/brand-info.mjs native.iconBackground)
SPLASH_BG=$(node scripts/brand/brand-info.mjs native.splashBackground)
echo "── npx @capacitor/assets generate (brand $BRAND_ID)"
STAGE=ios/.brand-resources
rm -rf "$STAGE" "$ASSETS/AppIcon.appiconset" "$ASSETS/Splash.imageset"
mkdir -p "$STAGE" "$ASSETS/AppIcon.appiconset" "$ASSETS/Splash.imageset"
cp "${FILES[@]}" "$STAGE/"
# The tool needs these two lists to exist, and fills them in.
for set in AppIcon.appiconset Splash.imageset; do
  echo '{ "images": [], "info": { "author": "xcode", "version": 1 } }' > "$ASSETS/$set/Contents.json"
done
npx @capacitor/assets generate --ios --assetPath "$STAGE" \
  --iconBackgroundColor "$ICON_BG" --iconBackgroundColorDark "$ICON_BG" \
  --splashBackgroundColor "$SPLASH_BG" --splashBackgroundColorDark "$SPLASH_BG"
# It ends without an error even when it could not make them.
for set in AppIcon.appiconset Splash.imageset; do
  grep -q '\.png' "$ASSETS/$set/Contents.json" || { rm -f "$ASSETS/$set/Contents.json"; echo "✗ $set was not made"; exit 1; }
done
printf '%s\n' "$KEY" > "$STAMP"
