"""Assemble a local Japanese listing draft from the reviewed copy and screenshots."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('screens', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
base = Path(__file__).resolve().parent
copy = (base.parent / 'aso_description_appstore_ja.md').read_text(encoding='utf-8')

def section(title):
    return copy.split('## ' + title + '\n', 1)[1].split('\n## ', 1)[0].strip().strip('`').strip()

keywords = (base.parent / 'aso_keywords_ja.md').read_text(encoding='utf-8').split('```')[1].strip()
fields = {
    'name': 'QuestBoard',
    'subtitle': section('サブタイトル案'),
    'promotional_text': section('プロモーションテキスト'),
    'description': section('説明文'),
    'keywords': keywords,
    'support_url': 'https://myquestboard.entaku.app/support',
    'privacy_url': 'https://myquestboard.entaku.app/privacy',
}
for key, limit in [('name',30), ('subtitle',30), ('promotional_text',170), ('description',4000), ('keywords',100)]:
    length = len(fields[key].encode('utf-8')) if key == 'keywords' else len(fields[key])
    if not 0 < length <= limit:
        parser.error(f'{key} length {length} exceeds bounds')
    print(key, length)
if any(len(word.strip()) < 3 for word in keywords.split(',')):
    parser.error('Check short or empty keywords')

images = []
for device, size in [('phone',(1320,2868)), ('pad',(2048,2732))]:
    for index, title in enumerate(['Life','Steps','Year','Share'], 1):
        path = args.screens / f'{device}-{index:02}-{title}.png'
        info = subprocess.check_output(['sips','-g','format','-g','pixelWidth','-g','pixelHeight',
                                        '-g','hasAlpha','-g','space',str(path)],text=True)
        props = dict(line.strip().split(': ',1) for line in info.splitlines()[1:] if ': ' in line)
        if (props.get('format'), props.get('space'), props.get('hasAlpha'),
            props.get('pixelWidth'),props.get('pixelHeight')) != ('png','RGB','no',str(size[0]),str(size[1])):
            parser.error(f'Unexpected screenshot format or dimensions: {path.name}')
        images.append(path)

with ZipFile(args.output, 'x', ZIP_DEFLATED) as archive:
    for key, value in fields.items():
        archive.writestr(f'metadata/ja/{key}.txt',value.encode('utf-8'))
    for path in images:
        archive.write(path,'screenshots/ja/'+path.name)
    for name in ['review-notes-en.txt','app-privacy-010.md','README.md']:
        archive.write(base/name,'review/'+name)
with ZipFile(args.output) as saved:
    if saved.testzip() is not None:
        parser.error('ZIP verification failed')
print('Verified screenshots:', len(images))
