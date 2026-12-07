#!/usr/bin/env python3
"""K07 isolated receive-side path gate. Proof of concept for a private bare test
repository only; not installed in GitHub or the production GAS project."""
import datetime
import re
import subprocess
import sys

INDEX = 'data/issue-index.json'
PATTERNS = (
    r'archives/(20\d{2}-\d{2}-\d{2})\.html\.gz\.b64\.txt',
    r'ochap_press_(20\d{2}-\d{2}-\d{2})\.html',
    r'data/gemi/(20\d{2}-\d{2}-\d{2})\.json(?:\.gz\.b64\.txt)?',
    r'data/consensus/(20\d{2}-\d{2}-\d{2})\.json',
)

def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL)

def allowed(path):
    if path == INDEX:
        return True
    for pattern in PATTERNS:
        m = re.fullmatch(pattern, path)
        if m:
            try:
                return datetime.date.fromisoformat(m[1]).isoformat() == m[1]
            except ValueError:
                return False
    return False

def inspect(old, new, ref):
    # Receiving endpoint cannot be used for code PRs or ref creation/deletion.
    if ref != 'refs/heads/daily' or old == '0'*40 or new == '0'*40:
        raise ValueError('REF_NOT_ALLOWED')
    parents = git('rev-list', '--parents', '-n', '1', new).decode().split()
    if parents != [new, old]:
        raise ValueError('HEAD_CONFLICT_OR_MULTICOMMIT')
    raw = git('diff-tree', '--no-commit-id', '--no-renames', '-r', '--raw', '-z', old, new)
    parts = raw.split(b'\0')
    if parts[-1] or (len(parts)-1) % 2:
        raise ValueError('INVALID_DIFF')
    for meta, pathbytes in zip(parts[0:-1:2], parts[1:-1:2]):
        path = pathbytes.decode('utf-8', 'strict')
        if not allowed(path):
            # Do not echo arbitrary untrusted path content.
            raise ValueError('PATH_NOT_ALLOWED')
        omode, nmode, _oldsha, _newsha, status = meta.decode().lstrip(':').split()
        if nmode != '100644' or status not in ('A','M'):
            raise ValueError('MODE_OR_DELETE_NOT_ALLOWED')
        if path != INDEX and (status != 'A' or omode != '000000'):
            raise ValueError('EXISTING_ARTIFACT_CHANGE_REQUIRES_REVIEW')
    # The receive gate is intentionally only defense in depth; independent
    # trusted writer must also run the semantic index/payload and receipt checks.

def main():
    try:
        updates = [line.split() for line in sys.stdin if line.strip()]
        if len(updates) != 1 or len(updates[0]) != 3:
            raise ValueError('MULTI_REF_NOT_ALLOWED')
        inspect(*updates[0])
    except (ValueError, UnicodeError, subprocess.CalledProcessError):
        print('K07_RECEIVER_REJECTED', file=sys.stderr)
        return 1
    return 0

if __name__ == '__main__':
    sys.exit(main())
