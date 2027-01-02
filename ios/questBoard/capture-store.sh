#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${SIMULATOR_ID:?Set SIMULATOR_ID to a simulator UUID}"
case "${DEVICE:-}" in phone|pad) ;; *) echo "Set DEVICE to phone or pad" >&2; exit 1;; esac
dir=$(mktemp -d)
echo "$dir"
export QB_CAPTURE="$dir"
export QB_DERIVED="${DERIVED_DATA_PATH:-$dir/derived}"
export QB_DEST="platform=iOS Simulator,id=$SIMULATOR_ID"
export FIRESTORE_EMULATOR_HOST=127.0.0.1:18732
jar="$HOME/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar"
java -jar "$jar" --host 127.0.0.1 --port 18732 --project_id demo-questboard --rules firestore.rules >"$dir/firestore.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  kill -0 "$pid" || { cat "$dir/firestore.log"; exit 1; }
  if curl -sf --max-time 1 "http://$FIRESTORE_EMULATOR_HOST/" >/dev/null; then break; fi
  sleep 1
done
kill -0 "$pid"
firebase emulators:exec --only auth --project demo-questboard --config web/scripts/firebase-test.json \
  'test "$FIREBASE_AUTH_EMULATOR_HOST" = 127.0.0.1:19099 && xcodebuild -project ios/questBoard/questBoard.xcodeproj -scheme questBoard -derivedDataPath "$QB_DERIVED" -destination "$QB_DEST" -parallel-testing-enabled NO -only-testing:questBoardUITests/StoreScreenshots -resultBundlePath "$QB_CAPTURE/screens.xcresult" test'
xcrun xcresulttool export attachments --path "$dir/screens.xcresult" --output-path "$dir/raw"
swift docs/marketing/ios/render.swift "$dir/raw" "$dir/ja" "$DEVICE"
echo "$dir/ja"
