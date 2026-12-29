#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Builds the release APK of the active brand, without a signature: release/<appId>-<version>-unsigned.apk
# Usage: npm run android:release        (sign it with scripts/dev/android-sign.sh; see docs/releasing.md)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
[ -d "$ANDROID_HOME" ] || { echo "✗ ANDROID_HOME does not exist: $ANDROID_HOME"; exit 2; }
for f in env/.env env/.prod.env; do
  [ -f "$f" ] || { echo "✗ missing $f. Run: npm run env:init"; exit 2; }
done

VERSION=$(node scripts/dev/app-version.mjs)
APP_ID=$(node scripts/brand/brand-info.mjs native.appId)
echo "── $APP_ID $VERSION"
bash scripts/dev/android-resources.sh
echo "── web app, production"
npm run -s build:prod
echo "── cap sync"
npx cap sync android
echo "── gradle assembleRelease"
(cd android && ./gradlew assembleRelease --console=plain -q)

# R8 must not touch the annotations of the Capacitor plugins (android/app/proguard-rules.pro). The build does not fail
# without them, but the app cannot use the camera or the location.
A=com.getcapacitor.annotation.CapacitorPlugin
grep -q "^$A -> $A:" android/app/build/outputs/mapping/release/mapping.txt || {
  echo "✗ R8 removed or renamed $A: see android/app/proguard-rules.pro"; exit 1
}

mkdir -p release
OUT="release/$APP_ID-$VERSION-unsigned.apk"
cp android/app/build/outputs/apk/release/app-release-unsigned.apk "$OUT"
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
