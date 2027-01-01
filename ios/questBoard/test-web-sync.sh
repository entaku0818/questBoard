#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${SIMULATOR_ID:?Set SIMULATOR_ID to an available iPhone simulator UUID}"
derived="${DERIVED_DATA_PATH:-${TMPDIR:-/tmp}/QuestBoardSync}"
jar="$HOME/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar"
test -f "$jar" || { echo "Missing $jar" >&2; exit 1; }
destination="platform=iOS Simulator,id=$SIMULATOR_ID"
xcodebuild -project ios/questBoard/questBoard.xcodeproj -scheme questBoard \
  -destination "$destination" -derivedDataPath "$derived" \
  -parallel-testing-enabled NO -only-testing:questBoardTests build-for-testing
run=$(find "$derived/Build/Products" -maxdepth 1 -name 'questBoard_questBoard_iphonesimulator*.xctestrun' -print)
test -f "$run" || { echo "Expected a single simulator xctestrun file" >&2; exit 1; }
export FIRESTORE_EMULATOR_HOST=127.0.0.1:18732
java -jar "$jar" --host 127.0.0.1 --port 18732 --project_id demo-questboard \
  --rules firestore.rules >"$derived/firestore-test.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  kill -0 "$pid" || { cat "$derived/firestore-test.log"; exit 1; }
  if curl -sf --max-time 1 "http://$FIRESTORE_EMULATOR_HOST/" >/dev/null; then break; fi
  sleep 1
done
kill -0 "$pid"
export QB_RUN="$run" QB_DEST="$destination"
firebase emulators:exec --only auth --project demo-questboard --config web/scripts/firebase-test.json \
  'node web/scripts/ios-roundtrip.mjs test-without-building -xctestrun "$QB_RUN" -destination "$QB_DEST" -parallel-testing-enabled NO -only-testing:questBoardTests'
