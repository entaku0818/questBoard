#!/bin/bash
# Read-only App Store checks. No upload, login, or account deletion.
set -eu
if [[ $# != 4 || ! -f "$1" || ! -d "$4/dSYMs" ]]; then
  echo "Usage: $0 path.ipa version build path.xcarchive" >&2
  exit 2
fi
base=$(cd "$(dirname "$0")" && pwd)
failed=0
if ! bash "$base/verify-distribution.sh" "$1" "$2" "$3" on "$4"; then
  echo 'BLOCKED: verify the distribution IPA, Apple login entitlements and archive.' >&2
  failed=1
fi
if ! node "$base/../../web/scripts/release-check.mjs"; then
  echo 'BLOCKED: confirm production services and store links.' >&2
  failed=1
fi
if [[ $failed == 0 ]]; then
  echo 'Automated checks passed. Device tests and App Store Connect review information still require verification.'
fi
exit "$failed"
