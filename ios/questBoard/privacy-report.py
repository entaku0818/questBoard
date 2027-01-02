"""Print SDK declarations from an exported IPA. This does not inspect network traffic."""
import argparse
import plistlib
from zipfile import ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('ipa')
args = parser.parse_args()
root = 'Payload/questBoard.app/'
rows = set()
domains = set()
tracking = set()
with ZipFile(args.ipa) as ipa:
    app = plistlib.loads(ipa.read(root + 'Info.plist'))
    manifests = sorted(name for name in ipa.namelist()
                       if name.startswith(root) and name.endswith('/PrivacyInfo.xcprivacy'))
    if not manifests:
        parser.error('No privacy manifests in QuestBoard IPA')
    for path in manifests:
        owner = path[len(root):].rsplit('/', 1)[0] if '/' in path[len(root):] else 'app'
        data = plistlib.loads(ipa.read(path))
        domains.update(data.get('NSPrivacyTrackingDomains', []))
        if data.get('NSPrivacyTracking'):
            tracking.add(owner)
        for field in data.get('NSPrivacyCollectedDataTypes', []):
            if field['NSPrivacyCollectedDataTypeTracking']:
                tracking.add(owner)
            rows.add((owner, field['NSPrivacyCollectedDataType'].replace('NSPrivacyCollectedDataType', ''),
                      'linked' if field['NSPrivacyCollectedDataTypeLinked'] else 'unlinked',
                      ', '.join(sorted(item.replace('NSPrivacyCollectedDataTypePurpose', '')
                                       for item in field['NSPrivacyCollectedDataTypePurposes']))))

print(app['CFBundleIdentifier'], app['CFBundleShortVersionString'], app['CFBundleVersion'])
print('Manifests:', len(manifests))
print('Tracking declared:', sorted(tracking))
print('Tracking domains:', sorted(domains))
print('| Bundle | Data | Link | Purpose |')
print('|---|---|---|---|')
for row in sorted(rows):
    print('| ' + ' | '.join(row) + ' |')
