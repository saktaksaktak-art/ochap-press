#!/usr/bin/env bash
# Approved reader contract (restored 2026-11-10). Bump hashes only with explicit user approval.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
check() {
  local path="$1" expected="$2" actual
  actual="$(git hash-object "$path")"
  if [[ "$actual" != "$expected" ]]; then
    echo "::error file=$path::UNAPPROVED_READER_CHANGE: expected $expected, got $actual"
    echo "Do not auto-rewrite reader HTML, hide data sections or redesign the newspaper."
    echo "Restore the approved version or obtain explicit owner approval and update this lock in a reviewed PR."
    return 1
  fi
}
check "index.html" "7b36242afd86c113dca56f935296be1f46a485b9" # 2026-12-22 owner-approved limited morning edition notice only
check "scripts/render_ochap_frozen.mjs" "82b13e18f5c6b5a2ff576dc975f130a13c3ef767" # 2027-01-02 owner-approved slit geometry for Jan 2+; previous grade scope and historical reader preserved
check "scripts/reader_methods.mjs" "2398156ece5cc2f9b32571b8fd6d2b5b0b1da164" # 2026-12-15 director-approved provider grade contract; historical scopes preserved
check "assets/reader-table-layout.css" "97889bbd8b8eadfc53316d1fcfe3db6ca8660f13"
check "assets/reader-table-layout.js" "0a7878c1425fed1b97ad7db636b2829fd4d4eb97"
check "assets/reader-course-baseline.mjs" "ec6b8434b7fd05c2dc95ff34ade2428b2268e4e6" # No.11-K05 isolated authorized baseline repair
check "assets/reader-course-copy.js" "a65e3be0fdf82cde47af861b9f1bc7c34031e77d"
check "assets/reader-st-supplement.js" "9fd29622bf86c6d641db15b11806bd55e21fa7fc"
check "assets/reader-method-supplement.mjs" "ce2d0114e216e3410f51e910a39ac41053e7a515"
check "assets/reader-method-supplement-boot.mjs" "70e38b631d50628c59e4036bd779e4848225a079"
check "data/method-supplements/2026-12-07.json" "7ce4e13e4b96e4ad1ab3faae15b10be02d43d162"
check "assets/reader-course-recovery-20261215.mjs" "ce3ebfe8c229859383639b27feef0b8bcf05b71e"
check "data/course-recovery/2026-12-15.json.gz.b64.txt" "e0aea007c874fe69204061f3fcce65b430653852"
if grep -Eq 'OchaPReaderPresentation\.(cleanMarkup|install)|readerPresentation\.cleanMarkup' index.html scripts/render_ochap_frozen.mjs; then
  echo "::error::Unapproved HTML filtering is active"
  exit 1
fi
echo "PASS: approved newspaper reader and generator hashes match."
