#!/usr/bin/env bash
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Busca secretos en las líneas AGREGADAS del cambio pendiente (staged + unstaged + archivos nuevos no ignorados)
# respecto a HEAD, y archivos prohibidos. No imprime el valor encontrado, solo archivo y patrón.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0
# 1) Archivos que nunca deben entrar al repo (también env/<marca>/.env y similares).
forbidden=$(git status --porcelain --untracked-files=all | awk '{print $NF}' \
  | grep -E '(^|/)env/([a-z][a-z0-9.-]*/)?\.(env|prod\.env|preprod\.env|env\.local)$|(^|/)storage\.patch$|\.(jks|keystore|p12|pem)$|(^|/)google-services\.json$' || true)
if [ -n "$forbidden" ]; then
  echo "✗ archivos prohibidos en el cambio:"; echo "$forbidden" | sed 's/^/  /'; fail=1
fi

# 2) Patrones de secretos en líneas agregadas.
patterns='(password|passwd|pwd)["'"'"' ]*[:=]["'"'"' ]*[^"'"'"' ,;)]{6,}|graviteeApiKey["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9-]{16,}|X-Gravitee-Api-Key["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9-]{16,}|Basic [A-Za-z0-9+/=]{24,}|Bearer [A-Za-z0-9._-]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|refreshToken["'"'"' ]*[:=]["'"'"' ]*["'"'"'][A-Za-z0-9+/=._-]{24,}|[A-Z]{4}[0-9]{6}[HM][A-Z]{5}[A-Z0-9][0-9]'
added=$( { git diff HEAD -U0 --no-color -- . ':(exclude)package-lock.json' ':(exclude)scripts/dev/check-secrets.sh' ':(exclude)scripts/dev/baseline/**' ':(exclude)src/assets/i18n/**';
           git ls-files --others --exclude-standard -z -- . ':(exclude)scripts/dev/baseline/**' | xargs -0 -r -I{} sh -c 'sed "s|^|+|" "{}" | sed "1i +++ b/{}"'; } 2>/dev/null )
current=""
hits=0
while IFS= read -r line; do
  case "$line" in
    "+++ b/"*) current="${line#+++ b/}";;
    "+"*)
      if printf '%s' "${line:1}" | grep -qiE "$patterns"; then
        # Excepciones: placeholders documentados y specs con valores ficticios evidentes.
        if printf '%s' "${line:1}" | grep -qiE 'TEST_PASSWORD|TEST_USERNAME|<[a-z_ -]+>|\.\.\.|example|placeholder|xxxx|access-token-abc|fake|dummy'; then continue; fi
        echo "✗ posible secreto en ${current}: $(printf '%s' "${line:1}" | grep -oiE "$patterns" | head -1 | cut -c1-12)…"
        hits=$((hits+1))
      fi;;
  esac
done <<< "$added"
[ "$hits" -gt 0 ] && fail=1

if [ "$fail" -eq 0 ]; then echo "✓ secretos: sin hallazgos en el cambio pendiente"; fi
exit $fail
