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
check "index.html" "50c1ff113af79f5949c33513a6184f1def6e097a" # R04-B2 authorized isolated candidate only
check "scripts/render_ochap_frozen.mjs" "3535236ac7dc765a1b685c4bb15a30b08ae9c2ef" # 2026-12-04 owner-approved legacy grade reference table
check "scripts/reader_methods.mjs" "ef74fd18c93fe42b9c52118e75ef49e31696d9f0" # No.11-K06 isolated authorized verified method projection
check "assets/reader-table-layout.css" "97889bbd8b8eadfc53316d1fcfe3db6ca8660f13"
check "assets/reader-table-layout.js" "0a7878c1425fed1b97ad7db636b2829fd4d4eb97"
check "assets/reader-course-baseline.mjs" "cf0d543c899c4f590d32157d00f668ce251df5e6" # No.11-K05 isolated authorized baseline repair
check "assets/reader-course-copy.js" "a65e3be0fdf82cde47af861b9f1bc7c34031e77d"
check "assets/reader-st-supplement.js" "9fd29622bf86c6d641db15b11806bd55e21fa7fc"
check "assets/reader-method-supplement.mjs" "ce2d0114e216e3410f51e910a39ac41053e7a515"
check "assets/reader-method-supplement-boot.mjs" "70e38b631d50628c59e4036bd779e4848225a079"
check "data/method-supplements/2026-12-07.json" "7ce4e13e4b96e4ad1ab3faae15b10be02d43d162"
if grep -Eq 'OchaPReaderPresentation\.(cleanMarkup|install)|readerPresentation\.cleanMarkup' index.html scripts/render_ochap_frozen.mjs; then
  echo "::error::Unapproved HTML filtering is active"
  exit 1
fi
echo "PASS: approved newspaper reader and generator hashes match."
