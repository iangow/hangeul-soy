"""Package private, prepared mono WAV folders for a source-blind review.

From the repository root, run python3 tools/prepare_review.py DEST LABEL=DIR ...
DEST must be outside the repository. Keep key.csv and all source folders private.
"""
import argparse
import base64
import csv
import hashlib
import json
from pathlib import Path
import re
import secrets
import subprocess
import wave
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'


def audio_bytes(path):
    with wave.open(str(path), 'rb') as src:
        assert src.getnchannels() == 1 and src.getsampwidth() == 2 and src.getframerate() == 48000, path
        assert 4800 <= src.getnframes() <= 144000, path
        pcm = src.readframes(src.getnframes())
        assert len(pcm) == 2 * src.getnframes() and any(pcm), path
    # Rebuild the WAV with no microphone, label or recording-time metadata.
    import io
    out = io.BytesIO()
    with wave.open(out, 'wb') as dst:
        dst.setparams((1, 2, 48000, 0, 'NONE', ''))
        dst.writeframes(pcm)
    return out.getvalue()


def make_pack(dest, speakers):
    rng = secrets.SystemRandom()
    contrasts = json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e',
        "import {contrasts} from './docs/review/listening.js'; console.log(JSON.stringify(contrasts))"
    ], cwd=ROOT))
    # One trial per target per speaker. A cycle through a three-way contrast
    # tests all its edges. All speakers get the same foil for each target.
    foils = {}
    for group in contrasts:
        members = rng.sample(group, len(group))
        for i, glyph in enumerate(members):
            if glyph in foils:
                raise ValueError('Each syllable must belong to one contrast group')
            foils[glyph] = members[(i+1) % len(members)]
    trials, key, files = [], [], {}
    blocks = {glyph: secrets.token_hex(8) for glyph in foils}
    for speaker, folder in speakers.items():
        for glyph, foil in foils.items():
            raw = audio_bytes(folder / (glyph + '.wav'))
            token = secrets.token_hex(8)
            files[token] = raw
            trials.append({'id':token, 'block':blocks[glyph], 'choices':''.join(sorted(glyph + foil))})
            key.append([token, speaker, glyph, foil, hashlib.sha256(raw).hexdigest()])
    rng.shuffle(trials)
    manifest = {'version':1, 'trials':trials}
    package = dest / 'Listening-review.zip'
    with zipfile.ZipFile(package, 'w', compression=zipfile.ZIP_STORED) as archive:
        def add(path, data):
            archive.writestr(zipfile.ZipInfo(path), data)
        add('items.json', json.dumps(manifest, ensure_ascii=False).encode())
        for item in trials:
            add(item['id'] + '.wav', files[item['id']])
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    with (dest / 'key.csv').open('w', encoding='utf-8-sig', newline='') as out:
        writer = csv.writer(out)
        writer.writerow(['set_id','clip_id','speaker','target','foil','wav_sha256'])
        writer.writerows([[digest] + row for row in key])
    return package


def standalone(package):
    def read(path):
        return (DOCS / path).read_text(encoding='utf8')
    def data(path, mime):
        return 'data:' + mime + ';base64,' + base64.b64encode((DOCS / path).read_bytes()).decode()
    html = read('review/index.html')
    css = read('style.css') + '\n' + read('review/review.css')
    for family in ['outfit', 'noto-sans-kr']:
        name = 'fonts/' + family + '.woff2'
        css = css.replace('./' + name, data(name, 'font/woff2'))
    for img in ['mark.svg','tiger.svg']:
        html = html.replace('../'+img, data(img,'image/svg+xml'))
    html = html.replace('<link rel="stylesheet" href="../style.css">', '<style>'+css+'</style>')
    html = html.replace('<link rel="stylesheet" href="./review.css">', '')
    html = re.sub('<!-- online -->.*?<!-- /online -->','',html,flags=re.S)
    html = html.replace('href="../"', 'href="#"')
    embedded = base64.b64encode(package.read_bytes()).decode()
    html = html.replace('<script defer src="./lib/fflate.js"></script>', '<script>'+read('review/lib/fflate.js')+'</script>')
    logic = re.sub(r'^export ', '', read('review/blind-set.js'), flags=re.M)
    app = logic + '\n' + read('review/blind.js').split('\n',1)[1]
    script = re.search(r'<script type="module" src="\./blind\.js(?:\?[^"]*)?"></script>', html)
    if not script:
        raise ValueError('Missing review script in template')
    html = html.replace(script.group(),
        '<script id="pack" type="application/octet-stream">'+embedded+'</script>\n<script type="module">'+app+'</script>')
    notices = '\n'.join(read(f) for f in ['LICENSE.txt','fonts/outfit-license.txt','fonts/noto-sans-kr-license.txt','review/lib/fflate-LICENSE.txt'])
    html = html.replace('</html>', '<!--\n'+notices+'-->\n</html>')
    package.with_suffix('.html').write_text(html,encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dest', type=Path)
    parser.add_argument('sources', nargs='+')
    args = parser.parse_args()
    if args.dest.resolve().is_relative_to(ROOT):
        parser.error('Write private materials outside the repository')
    sources = {}
    for arg in args.sources:
        label, _, folder = arg.partition('=')
        if not label or not folder or label in sources or label[0] in '=+-@':
            parser.error('Use a distinct LABEL=DIR for each source')
        sources[label] = Path(folder)
    args.dest.mkdir(parents=True,exist_ok=True)
    standalone(make_pack(args.dest, sources))
