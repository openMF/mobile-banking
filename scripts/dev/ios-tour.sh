#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Opens the app in an iPhone simulator and follows the steps of a file of scripts/dev/ios-tour/.
# It needs a Mac with Xcode and Maestro (https://maestro.dev). Build the app first: npm run ios:build
#
# Usage: npm run ios:tour -- start      only opens the app; it calls no server
#        npm run ios:tour -- demo       signs in with a demo user and goes through the main screens
#        npm run ios:tour -- boot       only starts the simulator, which is slow the first time, and does not wait for it
# Settings: IOS_DEVICE (iPhone 17). For demo, MAESTRO_DEMO_USER and MAESTRO_DEMO_PASSWORD (README.md, "Try the demo"):
# Maestro gives the steps every variable that starts with MAESTRO_.
# The screenshots go to release/ios-tour/<name>/. If a step fails, the log of the app and what Maestro saw are there too.
# There is no video: the Mac of GitHub gets so slow with the recorder of the simulator that it stops answering.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

TOUR="${1:-start}"
DEVICE="${IOS_DEVICE:-iPhone 17}"

# The simulator with that name on the newest iOS.
UDID=$(xcrun simctl list devices available -j | DEVICE="$DEVICE" node -e '
  let s = ""; process.stdin.on("data", (d) => s += d).on("end", () => {
    const version = (k) => (k.match(/iOS-(\d+)-(\d+)/) || [0, 0, 0]).slice(1).map(Number);
    const found = Object.entries(JSON.parse(s).devices).filter(([k]) => k.includes("iOS"))
      .sort(([a], [b]) => version(b)[0] - version(a)[0] || version(b)[1] - version(a)[1])
      .flatMap(([, list]) => list).find((d) => d.name === process.env.DEVICE);
    if (found) console.log(found.udid);
  });')
[ -n "$UDID" ] || { echo "✗ there is no simulator called $DEVICE (xcrun simctl list devices)"; exit 2; }
if [ "$TOUR" = boot ]; then
  xcrun simctl boot "$UDID" 2> /dev/null || true # already on
  echo "✓ $DEVICE is starting"; exit 0
fi

FLOW="$PWD/scripts/dev/ios-tour/$TOUR.yaml"
[ -f "$FLOW" ] || { echo "✗ there is no $FLOW"; exit 2; }
command -v maestro > /dev/null || { echo "✗ Maestro is needed: https://maestro.dev"; exit 2; }
VERSION=$(node scripts/dev/app-version.mjs)
APP="release/$(node scripts/brand/brand-info.mjs native.appId)-$VERSION-simulator.app"
[ -d "$APP" ] || { echo "✗ missing $APP. Run: npm run ios:build"; exit 2; }
APP_ID=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")

OUT="$PWD/release/ios-tour/$TOUR"
rm -rf "$OUT" && mkdir -p "$OUT"
echo "── $DEVICE ($UDID)"
xcrun simctl boot "$UDID" 2> /dev/null || true # already on
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl install "$UDID" "$APP"
# Zócalo, Mexico City: near the branches of the demo.
xcrun simctl location "$UDID" set 19.4326,-99.1332
xcrun simctl privacy "$UDID" grant location "$APP_ID"

echo "── $TOUR"
STARTED=$(date '+%Y-%m-%d %H:%M:%S')
RC=0
maestro --device "$UDID" test --test-output-dir "$OUT/maestro" -e APP_ID="$APP_ID" "$FLOW" || RC=$?
find "$OUT/maestro" -name '[0-9][0-9]-*.png' -exec mv {} "$OUT/" \;
if [ "$RC" -ne 0 ]; then
  xcrun simctl io "$UDID" screenshot "$OUT/failed.png" || true
  xcrun simctl spawn "$UDID" log show --start "$STARTED" --predicate 'process == "App"' --style compact > "$OUT/app.log" || true
  echo "✗ $TOUR failed: see $OUT"; exit "$RC"
fi
rm -rf "$OUT/maestro"
echo "✓ $OUT"
