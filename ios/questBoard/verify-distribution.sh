#!/bin/bash
# Verify an exported IPA locally. Never sends a build to Apple.
set -euo pipefail
if [[ $# != 4 ]]; then
  echo "Usage: $0 path.ipa version build apple-login:on|off" >&2
  exit 2
fi
base=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ditto -x -k "$1" "$tmp"
app="$tmp/Payload/questBoard.app"
codesign --verify --deep --strict "$app"
codesign -d --entitlements :- "$app" >"$tmp/signed.plist" 2>"$tmp/signature.log"
codesign -dv --verbose=4 "$app" 2>&1 | grep '^Authority=Apple Distribution:'
security cms -D -i "$app/embedded.mobileprovision" >"$tmp/profile.plist"
sh "$base/check-firebase.sh" "$app/GoogleService-Info.plist" "$app/Info.plist"
python3 - "$tmp" "$2" "$3" "$4" <<'PY'
import datetime, pathlib, plistlib, sys
root, version, build, mode = sys.argv[1:]
root = pathlib.Path(root)
app = root/'Payload/questBoard.app'
def read(path):
    return plistlib.loads(path.read_bytes())
def require(condition, name):
    if not condition:
        sys.exit('Verification failed: ' + name)
info = read(app/'Info.plist')
profile = read(root/'profile.plist')
bundle = 'com.entaku.questBoard'
team = '4YZQY4C47E'
for field, expected in {
    'CFBundleShortVersionString': version, 'CFBundleVersion': build,
    'CFBundleIdentifier': bundle, 'CFBundleDevelopmentRegion': 'ja',
    'CFBundleDisplayName': 'QuestBoard', 'UIDeviceFamily': [1, 2],
}.items():
    require(info.get(field) == expected, field)
require('ProvisionedDevices' not in profile and not profile.get('ProvisionsAllDevices'), 'App Store profile')
require(profile['ExpirationDate'] > datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None), 'profile expiration')
require(mode in ('on', 'off'), 'apple-login mode')
for source, ent in [('signed',read(root/'signed.plist')), ('profile',profile['Entitlements'])]:
    require(ent['application-identifier'] == team+'.'+bundle, source+' App ID')
    require(ent['com.apple.developer.team-identifier'] == team, source+' team')
    require(not ent.get('get-task-allow'), source+' debugging')
    apple = ent.get('com.apple.developer.applesignin', [])
    if mode == 'on':
        require('Default' in apple, source+' Apple login')
    elif source == 'signed':
        require(not apple, 'unexpected Apple login entitlement')
binary = (app/info['CFBundleExecutable']).read_bytes()
for fixture in (b'QUEST_STORE_ANNUAL', b'QUEST_SAMPLE_LIST', b'QUEST_ANNUAL_DRAFT'):
    require(fixture not in binary, 'simulator fixtures')
print('Verified', bundle, version, build, 'Apple login:', mode, 'Profile expires (UTC):', profile['ExpirationDate'])
PY
