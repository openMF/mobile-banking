#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Signs a release APK and checks the signature.
# Usage: ANDROID_KEYSTORE_BASE64=… ANDROID_KEYSTORE_PASSWORD=… bash scripts/dev/android-sign.sh <unsigned.apk> <signed.apk>
# The key is a PKCS12 file in base64, with one key in it. It only exists on disk while this script runs.
set -euo pipefail
[ $# -eq 2 ] || { echo "Usage: android-sign.sh <unsigned.apk> <signed.apk>"; exit 2; }
: "${ANDROID_KEYSTORE_BASE64:?is not set}" "${ANDROID_KEYSTORE_PASSWORD:?is not set}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" ANDROID_KEYSTORE_PASSWORD
TOOLS=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
(umask 077; printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$TMP/key.p12")

"$TOOLS/zipalign" -f 4 "$1" "$TMP/aligned.apk"
"$TOOLS/apksigner" sign --ks "$TMP/key.p12" --ks-type PKCS12 --ks-pass env:ANDROID_KEYSTORE_PASSWORD --out "$2" "$TMP/aligned.apk"
rm -f "$2.idsig"
"$TOOLS/apksigner" verify --print-certs "$2" | grep -E 'SHA-256 digest' | head -1
echo "✓ $2"
