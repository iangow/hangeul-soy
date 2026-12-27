"""Build one encrypted, ten-clip link from a private two-voice listening set.

Only the encrypted packet belongs under docs. The link contains the decryption
key and is written next to the original private ZIP, outside the repository.
Requires Python 3.10+ and the cryptography package.
"""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import re
import secrets
from urllib.parse import urlparse
import zipfile

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'docs' / 'review' / 'invitations'


def select_session(source, rng):
    """Pick five distinct contrasts, using both recordings of each target."""
    with zipfile.ZipFile(io.BytesIO(source)) as archive:
        manifest = json.loads(archive.read('items.json'))
        blocks = {}
        for item in manifest['trials']:
            if (not re.fullmatch('[a-f0-9]{16}', item['id']) or
                    not re.fullmatch('[a-f0-9]{16}', item['block']) or
                    not re.fullmatch('[가-힣]{2}', item['choices'])):
                raise ValueError('Expected an anonymous review set')
            blocks.setdefault(item['block'], []).append(item)
        pairs, selected = set(), []
        for group in rng.sample(list(blocks.values()), len(blocks)):
            if len(group) != 2 or group[0]['choices'] != group[1]['choices']:
                raise ValueError('This pilot requires a two-voice review set')
            if group[0]['choices'] in pairs:
                continue
            pairs.add(group[0]['choices'])
            selected.extend({k: row[k] for k in ('id', 'block', 'choices')} for row in group)
            if len(selected) == 10:
                break
        if len(selected) != 10 or len({t['id'] for t in selected}) != 10:
            raise ValueError('Need five different pairs and ten distinct clips')
        rng.shuffle(selected)
        output = io.BytesIO()
        with zipfile.ZipFile(output, 'w') as small:
            small.writestr('items.json', json.dumps({'version': 1, 'trials': selected}))
            for item in selected:
                name = item['id'] + '.wav'
                small.writestr(name, archive.read(name))
    # Retain the full set ID for joins to the existing organizer key.
    return hashlib.sha256(source).digest() + output.getvalue()


def create(package, base_url):
    if package.resolve().is_relative_to(ROOT):
        raise ValueError('Keep the input ZIP and resulting link outside this repository')
    parsed = urlparse(base_url)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.query or parsed.fragment:
        raise ValueError('Use the HTTPS address of the review directory')
    payload = select_session(package.read_bytes(), secrets.SystemRandom())
    token = secrets.token_hex(8)
    key = AESGCM.generate_key(bit_length=256)
    nonce = secrets.token_bytes(12)
    sealed = AESGCM(key).encrypt(nonce, payload, token.encode('ascii'))
    fragment = base64.urlsafe_b64encode(key).decode('ascii').rstrip('=')
    link = package.parent / ('invite-' + token + '.txt')
    link.touch(mode=0o600, exist_ok=False)
    link.write_text(f"{base_url.rstrip('/')}/?test={token}#{fragment}\n", encoding='ascii')
    DEST.mkdir(exist_ok=True)
    packet = DEST / (token + '.bin')
    with packet.open('xb') as f:
        f.write(nonce + sealed)
    return packet, link


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--url', default='https://iangow.github.io/hangeul-soy/review/')
    args = parser.parse_args()
    packet, link = create(args.package, args.url)
    print('Publish only', packet.relative_to(ROOT))
    print('Private link saved in', link)
