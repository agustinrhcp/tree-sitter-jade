#!/usr/bin/env bash
# Parses every .jd in the given checkouts and fails if the grammar rejects one.
# This is the sync check: the compiler is the source of truth for the language,
# so anything it accepts the grammar has to parse.
#
#   script/parse-sources.sh ../jade ../jade-sql
set -uo pipefail

# Sources the compiler itself rejects. Keep the reason, drop the entry once the
# upstream file is fixed.
SKIP=(
  "examples/interop.jd"  # stale: uses the pre-0.5 `uses` syntax, does not compile
)

skip() {
  local path="$1"
  for s in "${SKIP[@]}"; do [[ "$path" == *"$s" ]] && return 0; done
  return 1
}

failed=0
total=0

for root in "$@"; do
  while IFS= read -r file; do
    skip "$file" && continue
    total=$((total + 1))

    if ! tree-sitter parse -q "$file" >/dev/null 2>&1; then
      failed=$((failed + 1))
      echo "rejected: $file"
      tree-sitter parse "$file" 2>&1 | grep -E "ERROR|MISSING" | head -3 | sed 's/^/    /'
    fi
  done < <(find "$root" -name '*.jd' -not -path '*/node_modules/*' | sort)
done

echo "parsed $total files, $failed rejected"
[ "$failed" -eq 0 ]
