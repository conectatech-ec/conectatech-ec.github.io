#!/usr/bin/env python3
"""One-off R9 receipt reconciliation. No report parsing or publication.

Imports the frozen ORIGINAL Entry and uses only its begin()/complete() protocol.
All exported evidence is allowlisted; the private reservation never is exported.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

SOURCE = 'ce46d692cc80b7aa1790d997fe5de7c4df8aa9b2c51f20fe0c0e064c522545fc'
PUBLISHED = '3827389a60560b09bf6434cdac834360c2a836dc'
ENTRY_BLOB = '8075110ae378b50231074ca3a72d5388388009dc'
REPOSITORY = 'conectatech-ec/conectatech-ec.github.io'
BRANCH = 'refs/heads/automatizacion/piloto-cloud-3sku-20261015'
STATE = 'datos-593/estado-ultimo-corte.json'
CUT = 'datos-593/corte-comercial-publico-validado.json'
MIRROR = 'datos-593/original-validado-cifrado.json'
DATE = '2026-11-30'
GENERATED = '2026-11-30T15:09:45.000Z'
SEQUENCE = 9
CONTRACT = 'CT593_OBSERVER_V1'
SAFE_409 = {'REPORT_CHANGED', 'REPORT_BUSY', 'REPORT_LEASE', 'PUBLISHED_COMMIT_REQUIRED'}
SAFE_STATUS = {'received', 'processed', 'rejected', 'expired', 'empty'}
SAFE_TRIGGER = {'triggered', 'dispatching', 'dispatch_failed', 'retry_limit',
                'not_pending', 'not_configured', 'cooldown', 'failed'}


def fail(code):
    raise ValueError(code)


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def blob_id(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def load_entry(path):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or blob_id(path.read_bytes()) != ENTRY_BLOB:
        fail('ORIGINAL_ENTRY_VERSION_REQUIRED')
    spec = importlib.util.spec_from_file_location('ct593_original_publisher_entry', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def guard(env):
    if env.get('GITHUB_REF') != BRANCH:
        fail('EXISTING_PILOT_BRANCH_REQUIRED')
    if env.get('CF_FREE_ONLY_CONFIRMED') != 'true':
        fail('FREE_ONLY_REQUIRED')
    if env.get('CT593_CONFIRM_AUTHORIZATION') != 'DG30_R9_CONFIRM_ONLY_V1':
        fail('R9_CONFIRM_AUTHORIZATION_REQUIRED')
    if env.get('GITHUB_RUN_ATTEMPT') != '1':
        fail('CONFIRMATION_NOT_REENTRANT')
    if env.get('GITHUB_REPOSITORY') != REPOSITORY or not re.fullmatch(r'\d+', env.get('GITHUB_RUN_ID', '')):
        fail('ORIGINAL_REPOSITORY_RUN_REQUIRED')


def git(repo, *args):
    child = subprocess.run(['git', *args], cwd=repo, capture_output=True, text=False,
                           timeout=55, check=False)
    if child.returncode:
        fail('PUBLISHED_GIT_GATE_FAILED')
    return child.stdout


def parsed(raw):
    if len(raw) > 12000000:
        fail('PUBLISHED_SNAPSHOT_SIZE')
    try:
        data = json.loads(raw)
    except Exception:
        fail('PUBLISHED_SNAPSHOT_INVALID')
    if not isinstance(data, dict):
        fail('PUBLISHED_SNAPSHOT_INVALID')
    return data


def validate_snapshots(state, cut, mirror):
    if state.get('origen_sha256') != SOURCE or cut.get('sha256_original') != SOURCE:
        fail('PUBLISHED_SOURCE_MISMATCH')
    for data in [state, cut]:
        revision = data.get('revision_fuente', {})
        if data.get('fecha_corte') != DATE or revision.get('secuencia') != SEQUENCE or revision.get('generado_en') != GENERATED:
            fail('PUBLISHED_REVISION_MISMATCH')
    if mirror.get('contract') != 'CT593_SOURCE_CACHE_V1' or mirror.get('source_sha256') != SOURCE or mirror.get('algorithm') != 'AES-256-GCM-HKDF-SHA256':
        fail('PUBLISHED_MIRROR_IDENTITY')
    # This gate inspects only the sealed envelope. It never decrypts the source.
    try:
        for field, size in [('salt', 32), ('iv', 12), ('tag', 16)]:
            if len(base64.b64decode(mirror[field], validate=True)) != size:
                fail('PUBLISHED_MIRROR_FORMAT')
        encrypted = base64.b64decode(mirror['ciphertext'], validate=True)
        if not 100 <= len(encrypted) <= 1000000:
            fail('PUBLISHED_MIRROR_FORMAT')
    except Exception:
        fail('PUBLISHED_MIRROR_FORMAT')


def published_gate(repo, expected_fingerprint=None):
    repo = Path(repo).resolve()
    git(repo, 'fetch', 'origin', 'main')
    head = git(repo, 'rev-parse', 'origin/main').decode().strip()
    if not re.fullmatch(r'[a-f0-9]{40}', head):
        fail('PUBLISHED_HEAD_UNAVAILABLE')
    git(repo, 'merge-base', '--is-ancestor', PUBLISHED, head)
    paths = [STATE, CUT, MIRROR]
    remote = [git(repo, 'show', 'origin/main:' + path) for path in paths]
    validate_snapshots(*(parsed(raw) for raw in remote))
    # An unrelated later commit is valid; a changed commercial snapshot is not.
    digest = hashlib.sha256(b'\0'.join(remote)).hexdigest()
    if expected_fingerprint and digest != expected_fingerprint:
        fail('PUBLISHED_COMMERCIAL_SNAPSHOT_CHANGED')
    anchor = [git(repo, 'show', PUBLISHED + ':' + path) for path in paths]
    if remote != anchor:
        fail('ORIGINAL_PUBLISHED_SNAPSHOT_CHANGED')
    for path, raw in zip(paths, remote):
        local = repo / path
        if local.is_symlink() or not local.is_file() or local.read_bytes() != raw:
            fail('LOCAL_PUBLISHED_SNAPSHOT_REQUIRED')
    return {'head': head, 'fingerprint': digest}


def safe_snapshot(data, inbox=False):
    """Only explicitly typed public receipt metadata; never arbitrary values."""
    result = {}
    source_key = 'file_sha256' if inbox else 'sha256'
    if re.fullmatch(r'[a-f0-9]{64}', str(data.get(source_key, ''))):
        result[source_key] = data[source_key]
    if data.get('status') in SAFE_STATUS:
        result['status'] = data['status']
    for key in ['pending', 'lease_active', 'validated']:
        if type(data.get(key)) is bool:
            result[key] = data[key]
    for key in ['attempts', 'retry_limit']:
        if type(data.get(key)) is int and 0 <= data[key] <= 8:
            result[key] = data[key]
    if re.fullmatch(r'[a-f0-9]{40}', str(data.get('published_commit', ''))):
        result['published_commit'] = data['published_commit']
    for key in ['published_at', 'received_at', 'generated_at', 'last_trigger_at']:
        value = data.get(key)
        if isinstance(value, str) and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z', value):
            result[key] = value
    if data.get('cut_date') == DATE:
        result['cut_date'] = DATE
    if data.get('trigger_state') in SAFE_TRIGGER:
        result['trigger_state'] = data['trigger_state']
    if data.get('error_code') in SAFE_409 | {'ORIGINAL_VALIDATOR_REJECTED', 'PREVIOUS_SOURCE_REQUIRED', 'PREVIOUS_SOURCE_INTEGRITY'}:
        result['error_code'] = data['error_code']
    return result


def capture_409(module, transport):
    """Observe the original transport result; do not alter Entry or its result."""
    original = module.run
    captured = []
    transport = str(Path(transport).resolve())

    def observed(args, **kwargs):
        # Enforce this one-off operation's narrow protocol even across races.
        if args and args[0] == 'git':
            if args[1:] not in [['fetch', 'origin', 'main'], ['rev-parse', 'origin/main'], ['show', 'origin/main:' + STATE]]:
                fail('CONFIRMATION_PUBLICATION_FORBIDDEN')
        elif args[:2] != ['node', transport]:
            fail('CONFIRMATION_EXECUTION_FORBIDDEN')
        if args[:2] == ['node', transport]:
            path = args[2] if len(args) == 3 else ''
            if path != '/commercial/complete' and path != '/commercial/status' and path != '/commercial/status?sha256=' + SOURCE:
                fail('CONFIRMATION_REPORT_ACCESS_FORBIDDEN')
            if path == '/commercial/complete':
                body = parsed(kwargs.get('input', '').encode())
                if body.get('status') not in {'claim', 'processed'} or body.get('sha256') != SOURCE:
                    fail('CONFIRMATION_OPERATION_FORBIDDEN')
        child = original(args, **kwargs)
        if args == ['node', transport, '/commercial/complete']:
            try:
                envelope = json.loads(child.stdout)
                if envelope.get('status') == 409:
                    encoded = envelope.get('bytes_b64', '')
                    if not isinstance(encoded, str) or len(encoded) > 8192:
                        captured.append('UNCLASSIFIED_409')
                    else:
                        error = json.loads(base64.b64decode(encoded, validate=True)).get('error')
                        captured.append(error if error in SAFE_409 else 'UNCLASSIFIED_409')
            except Exception:
                captured.append('UNCLASSIFIED_409')
        return child

    module.run = observed
    return original, captured


def read_status(entry):
    inbox = entry.call('/commercial/status')
    receipt = entry.call('/commercial/status?sha256=' + SOURCE)
    if inbox.get('observer_contract') != CONTRACT:
        fail('RECEIVER_CONTRACT_MISMATCH')
    if receipt.get('sha256') != SOURCE:
        fail('RECEIPT_SOURCE_MISMATCH')
    if type(receipt.get('attempts')) is not int or not 0 <= receipt['attempts'] <= 8 or receipt.get('retry_limit') != 8:
        fail('RECEIPT_ATTEMPTS_UNKNOWN')
    return inbox, receipt


def verify_processed(repo, receipt, gate):
    if receipt.get('status') != 'processed' or receipt.get('validated') is not True or receipt.get('lease_active') is not False:
        fail('PROCESSED_RECEIPT_NOT_VERIFIED')
    if receipt.get('cut_date') != DATE or receipt.get('generated_at') != GENERATED:
        fail('PROCESSED_REVISION_MISMATCH')
    commit = receipt.get('published_commit', '')
    if not re.fullmatch(r'[a-f0-9]{40}', commit):
        fail('PROCESSED_COMMIT_REQUIRED')
    git(repo, 'merge-base', '--is-ancestor', PUBLISHED, commit)
    git(repo, 'merge-base', '--is-ancestor', commit, gate['head'])
    validate_snapshots(*(parsed(git(repo, 'show', commit + ':' + path)) for path in [STATE, CUT, MIRROR]))


def reconcile(entry, module, evidence, gate_fn=published_gate):
    gate = gate_fn(entry.repo)
    evidence.update(source_sha256=SOURCE, cut_date=DATE, sequence=SEQUENCE,
                    published_commit=gate['head'], commercial_fingerprint=gate['fingerprint'],
                    entry_blob=ENTRY_BLOB, started_at=stamp(), writes_attempted=0,
                    report_downloads=0, publications=0)
    inbox, receipt = read_status(entry)
    evidence['before'] = {'inbox': safe_snapshot(inbox, True), 'receipt': safe_snapshot(receipt)}
    attempts = receipt['attempts']
    if receipt.get('status') == 'processed':
        verify_processed(entry.repo, receipt, gate)
        evidence.update(result='ALREADY_PROCESSED', finished_at=stamp())
        return evidence
    if receipt.get('lease_active') is not False:
        fail('ORIGINAL_LEASE_ACTIVE_OR_UNKNOWN')
    if inbox.get('file_sha256') != SOURCE:
        fail('PENDING_SOURCE_MISMATCH')
    if inbox.get('pending') is not True or receipt.get('status') != 'received':
        fail('NO_ORIGINAL_PENDING_REPORT')
    gate_fn(entry.repo, gate['fingerprint'])
    original_run, errors = capture_409(module, entry.transport)
    try:
        # Original Entry.begin claims without downloading because STATE is R9.
        evidence['writes_attempted'] = 1
        entry.begin()
        if not entry.journal.is_file():
            fail('ORIGINAL_CLAIM_NOT_ACQUIRED')
        reservation = module.read(entry.journal)
        if reservation.get('sha256') != SOURCE or reservation.get('stage') != 'claimed' or reservation.get('bytes', 0):
            fail('ORIGINAL_CLAIM_NOT_VERIFIED')
        inbox, claimed = read_status(entry)
        evidence['claimed'] = {'inbox': safe_snapshot(inbox, True), 'receipt': safe_snapshot(claimed)}
        if claimed.get('attempts') != attempts or claimed.get('lease_active') is not True or claimed.get('status') != 'received' or inbox.get('file_sha256') != SOURCE or inbox.get('pending') is not True:
            fail('ORIGINAL_CLAIM_STATE_CHANGED')
        gate_fn(entry.repo, gate['fingerprint'])
        evidence['writes_attempted'] = 2
        entry.complete()
        gate = gate_fn(entry.repo, gate['fingerprint'])
        inbox, after = read_status(entry)
        evidence['after'] = {'inbox': safe_snapshot(inbox, True), 'receipt': safe_snapshot(after)}
        if after.get('attempts') != attempts:
            fail('ORIGINAL_ATTEMPTS_CHANGED')
        verify_processed(entry.repo, after, gate)
        evidence.update(result='CONFIRMED_BY_ORIGINAL_ENTRY', finished_at=stamp())
        return evidence
    except ValueError as exc:
        if str(exc) == 'RECEIVER_HTTP_409':
            evidence['receiver_error_code'] = errors[-1] if errors else 'UNCLASSIFIED_409'
        try:
            inbox, after = read_status(entry)
            evidence['after'] = {'inbox': safe_snapshot(inbox, True), 'receipt': safe_snapshot(after)}
            evidence['attempts_unchanged'] = after['attempts'] == attempts
        except Exception:
            evidence['readback_error'] = 'ORIGINAL_STATUS_READBACK_FAILED'
        raise
    finally:
        module.run = original_run


def main():
    parser = argparse.ArgumentParser()
    for name in ['repo', 'work', 'transport', 'entry', 'evidence']:
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--validator', default='/unused-original-validator-never-invoked')
    args = parser.parse_args()
    evidence = {}
    evidence_path_input = Path(args.evidence)
    evidence_path = evidence_path_input.resolve()
    repo_path, work_path = Path(args.repo).resolve(), Path(args.work).resolve()
    if evidence_path.is_relative_to(repo_path) or evidence_path.is_relative_to(work_path) or evidence_path_input.is_symlink():
        print(json.dumps({'result': 'BLOCKED', 'error_code': 'SAFE_EVIDENCE_MUST_BE_SEPARATE'}))
        return 1
    try:
        guard(os.environ)
        module = load_entry(args.entry)
        entry = module.Entry(args.repo, args.work, args.transport, args.validator, SOURCE)
        reconcile(entry, module, evidence)
        entry.output(confirmation_ready=True)
        code = 0
    except Exception as exc:
        error = str(exc) if type(exc) is ValueError and re.fullmatch(r'[A-Z0-9_]{1,80}', str(exc)) else 'R9_CONFIRMATION_FAILED'
        evidence.update(result='BLOCKED', error_code=error, finished_at=stamp())
        code = 1
    # Safe evidence only. The original lease journal stays private in work.
    output = evidence_path
    output.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as stream:
        json.dump(evidence, stream, sort_keys=True)
    print(json.dumps(evidence, sort_keys=True))
    return code


if __name__ == '__main__':
    raise SystemExit(main())
