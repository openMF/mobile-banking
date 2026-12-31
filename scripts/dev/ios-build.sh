#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Builds the app of the active brand for the iPhone simulator: release/<app id>-<version>-simulator.app
# It needs a Mac with Xcode 26 or later. Without one, GitHub does it (.github/workflows/ios.yml, docs/ios.md).
# Usage: npm run ios:build
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
command -v xcodebuild > /dev/null || { echo "✗ Xcode is needed, and it only runs on a Mac. See docs/ios.md"; exit 2; }
for f in env/.env env/.prod.env; do
  [ -f "$f" ] || { echo "✗ missing $f. Run: npm run env:init"; exit 2; }
done

VERSION=$(node scripts/dev/app-version.mjs)
APP_ID=$(node scripts/brand/brand-info.mjs native.appId)
echo "── $APP_ID $VERSION"
bash scripts/dev/ios-resources.sh
echo "── web app, production"
npm run -s build:prod
echo "── cap sync"
npx cap sync ios
echo "── xcodebuild"
# The signature "-" needs no Apple account. Without any signature the app could not use the encrypted storage (keychain).
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/DerivedData \
  ARCHS=arm64 CODE_SIGN_IDENTITY=- -quiet build

mkdir -p release
OUT="release/$APP_ID-$VERSION-simulator.app"
rm -rf "$OUT"
cp -R ios/DerivedData/Build/Products/Release-iphonesimulator/App.app "$OUT"
echo "✓ $OUT ($(du -sh "$OUT" | cut -f1))"
