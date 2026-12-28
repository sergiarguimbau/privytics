#!/usr/bin/env bash
# Downloads the two drafts from the Council register and checks that every clause
# quoted in the article is on the page the README gives. Needs curl and pdftotext.
# pdftotext drops strikethrough: whether a clause is deleted has to be seen in the PDF.
set -euo pipefail
dir=$(mktemp -d)
base=https://data.consilium.europa.eu/doc/document
curl -sSfL --retry 5 --retry-all-errors -o "$dir/commission.pdf" "$base/ST-15698-2025-INIT/en/pdf"
curl -sSfL --retry 5 --retry-all-errors -o "$dir/council.pdf" "$base/ST-14756-2026-INIT/en/pdf"

failed=0
expect() { # draft, PDF page, words
  if pdftotext -f "$2" -l "$2" "$dir/$1.pdf" - | tr -s '[:space:]' ' ' | grep -qF -- "$3"; then
    echo "ok       $1 p.$2: $3"
  else
    echo "MISSING  $1 p.$2: $3"
    failed=1
  fi
}

while IFS='|' read -r draft page words; do
  expect "$draft" "$page" "$words"
done < "$(dirname "$0")/clauses.txt"
exit "$failed"
