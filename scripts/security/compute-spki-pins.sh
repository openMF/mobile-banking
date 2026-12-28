#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Prints the SHA-256 SPKI pins (base64) of every certificate the server presents, for use in
# android/app/src/main/res/xml/network_security_config.xml (<pin digest="SHA-256">…</pin>).
# Usage: scripts/security/compute-spki-pins.sh <host> [port]     (host: the gateway of the active brand, brands/<id>/env/)
set -euo pipefail
HOST="${1:?Usage: scripts/security/compute-spki-pins.sh <host> [port]}"
PORT="${2:-443}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

openssl s_client -connect "${HOST}:${PORT}" -servername "${HOST}" -showcerts </dev/null 2>/dev/null \
  | awk -v dir="$TMP" '/BEGIN CERTIFICATE/{n++} n{print > (dir "/cert" n ".pem")} /END CERTIFICATE/{}'

i=0
for pem in "$TMP"/cert*.pem; do
  [ -s "$pem" ] || continue
  subject="$(openssl x509 -in "$pem" -noout -subject | sed 's/^subject=//')"
  issuer="$(openssl x509 -in "$pem" -noout -issuer | sed 's/^issuer=//')"
  expires="$(openssl x509 -in "$pem" -noout -enddate | sed 's/^notAfter=//')"
  pin="$(openssl x509 -in "$pem" -pubkey -noout \
        | openssl pkey -pubin -outform der \
        | openssl dgst -sha256 -binary | openssl enc -base64)"
  echo "[$i] ${subject}"
  echo "    issuer : ${issuer}"
  echo "    expires: ${expires}"
  echo "    pin    : ${pin}"
  i=$((i+1))
done
[ "$i" -gt 0 ] || { echo "No certificates received from ${HOST}:${PORT}" >&2; exit 1; }
