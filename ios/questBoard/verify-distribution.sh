#!/bin/bash
# Verify an exported IPA locally. Never sends a build to Apple.
set -euo pipefail
if [[ $# != 4 && $# != 5 ]]; then
  echo "Usage: $0 path.ipa version build apple-login:on|off [path.xcarchive]" >&2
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
python3 - "$tmp" "$2" "$3" "$4" "${5:-}" <<'PY'
import datetime, pathlib, plistlib, re, subprocess, sys
root, version, build, mode, archive = sys.argv[1:]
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
if archive:
    symbols = pathlib.Path(archive)/'dSYMs'
    def tool(*args):
        return subprocess.check_output(['xcrun', *args], text=True)
    def ids(path):
        return set(re.findall(r'^UUID: (\S+ \(\S+\))', tool('dwarfdump', '--uuid', path), re.M))
    packages = [app, *app.rglob('*.appex'), *app.rglob('*.framework')]
    executables = {p: p/read(p/'Info.plist')['CFBundleExecutable'] for p in packages}
    stubs = {'FirebaseFirestoreInternal', 'absl', 'grpc', 'grpcpp', 'openssl_grpc'}
    for package, executable in executables.items():
        dsym = symbols/(package.name+'.dSYM')/'Contents/Resources/DWARF'/executable.name
        uuids = ids(executable)
        require(uuids, package.name+' UUID')
        if dsym.is_file():
            require(ids(dsym) == uuids, package.name+' dSYM UUID mismatch')
            print('Matched', package.name, *sorted(uuids))
            continue
        require(package.suffix == '.framework' and package.stem in stubs, package.name+' missing dSYM')
        sections = tool('otool', '-arch', 'all', '-l', executable).split('\nSection\n')[1:]
        sizes = [int(re.search(r'\bsize (0x\w+)', section)[1], 16) for section in sections
                 if re.match(r'\s*sectname __text\s+segname __TEXT\s', section)]
        require(len(sizes) == len(uuids) and not any(sizes), package.name+' executable code')
        require(all('/'+package.name+'/' not in tool('otool', '-L', other)
                    for other in executables.values() if other != executable), package.name+' dynamically linked')
        manifests = list(package.rglob('PrivacyInfo.xcprivacy'))
        require(manifests and all(isinstance(read(m), dict) for m in manifests), package.name+' privacy manifest')
        print('No __text, privacy resource retained', package.name, *sorted(uuids))
print('Verified', bundle, version, build, 'Apple login:', mode, 'Profile expires (UTC):', profile['ExpirationDate'])
PY
