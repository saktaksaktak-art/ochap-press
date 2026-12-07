#!/usr/bin/env python3
"""Reject saved Gemini forecasts disconnected from their indexed newspaper."""
import base64
import gzip
import hashlib
import json
from pathlib import Path
import re
from gemi_v8_contract import V8, check_v8, version_main_count, require, valid_sha

ROOT = Path(__file__).resolve().parents[1]

def read_bytes(path, *, allow_terminal_newline=False):
    raw = (ROOT / path).read_bytes()
    if path.endswith('.gz.b64.txt'):
        # Some pre-pin historical transports have exactly one trailing LF/CRLF.
        # Keep the strict original behavior for pinned editions.
        if allow_terminal_newline:
            raw = raw.removesuffix(b'\r\n') if raw.endswith(b'\r\n') else raw.removesuffix(b'\n')
        return gzip.decompress(base64.b64decode(raw, validate=True))
    if path.endswith('.gz'):
        return gzip.decompress(raw)
    return raw

def main():
    manifest = json.loads((ROOT / 'data/issue-index.json').read_text())
    issues = {item['date']: item for item in manifest['issues']}
    for file in (ROOT / 'data/gemi').glob('*.json*'):
        date = file.name[:10]
        if date not in issues or date < '2026-11-05':
            continue
        item = issues[date]
        assert item.get('gemi_tabs') is True, f'{date}: saved Gemi forecast has no tabs'
        assert item.get('gemi_json'), f'{date}: saved Gemi forecast disconnected from results'
    count = 0
    v8_count = 0
    v8_holds = []
    for date, item in issues.items():
        if not item.get('gemi_json'):
            require(not item.get('gemi_public_sha256'), date+': indexed SHA without public path')
            continue
        raw = read_bytes(item['gemi_json'], allow_terminal_newline=not item.get('gemi_public_sha256'))
        doc = json.loads(raw)
        if doc.get('schema_version') == V8:
            require(doc.get('date') == date, date+": v8 issue date")
            html = read_bytes(item['path']).decode()
            ids = re.findall(r'<article\b[^>]*\bid="([^"]+)"', html)
            require(len(ids) == item['races'], date+": HTML race count")
            v8_count += check_v8(doc, ids)
            if item.get('gemi_data'):
                require(read_bytes(item['gemi_data']) == raw, date+": plain/gzip public bytes mismatch")
            pin = item.get('gemi_public_sha256')
            if pin is not None:
                require(valid_sha(pin) and hashlib.sha256(raw).hexdigest() == pin, date+": public SHA mismatch")
                meta = item.get('reporters',{}).get('gemi',{})
                sha = doc['shared_input']['sha256']
                require(meta.get('input_sha256') == sha, date+": indexed input SHA")
                if sha != item['reporters']['ocha']['input_sha256']:
                    require(item.get('reporter_input_versions_differ') is True and item.get('pair_comparison_eligible') is False, date+": input difference not recorded")
            # Public-index linkage is not independent freeze/official-manifest proof.
            v8_holds.append(date + (": no public SHA pin" if pin is None else ": independent receipt/manifest pending"))
            continue
        if not item.get('gemi_public_sha256'):
            continue  # Legacy editions retain their original publication contract.
        assert hashlib.sha256(raw).hexdigest() == item['gemi_public_sha256'], date
        assert doc['date'] == date and doc['reporter'] == 'gemi', date
        html = read_bytes(item['path']).decode()
        ids = re.findall(r'<article\b[^>]*\bid="([^"]+)"', html)
        assert len(ids) == item['races'] and set(ids) == set(doc['races']), date
        ocha_sha = item['reporters']['ocha']['input_sha256']
        sha = item['reporters']['gemi']['input_sha256']
        assert doc['shared_input']['sha256'] == sha, date
        if sha != ocha_sha:
            # Both originals remain readable; an explicitly recorded difference
            # must never be certified as an identical-input comparison.
            assert item.get('reporter_input_versions_differ') is True, date
            assert item.get('pair_comparison_eligible') is False, date
            assert item.get('formal_bc_eligible') is False, date
        assert (ROOT / item['gemi_script']).is_file(), date
        for rid, rec in doc['races'].items():
            assert rec['status'] == 'published' and rec['input_sha256'] == sha, rid
            assert rec['freeze_at'] == item['reporters']['gemi']['recorded_freeze_at_jst'], rid
            expected_main = version_main_count(doc)
            assert len(rec['bets']['main']) == expected_main, rid
            for tickets in rec['bets'].values():
                assert all(re.fullmatch('[1-6]-[1-6]-[1-6]', t) and len(set(t.split('-'))) == 3 for t in tickets), rid
        count += len(ids)
    print(f'Gemi legacy publication linkage passed: {count} indexed race panels')
    print(f'Gemi v8 public shape checked: {v8_count} race panels; independent acceptance UNVERIFIED_HOLD for {len(v8_holds)} issues')
    for hold in v8_holds:
        print(hold)

if __name__ == '__main__':
    main()


