#!/usr/bin/env python3
"""Synthetic-only tests. No remote access, credentials or real XLSX."""
import base64
import contextlib
import copy
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('confirm_r9', HERE / 'confirm-r9-original.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
LEASE = '00000000-1111-2222-3333-444444444444'
SECRET = 'SYNTHETIC_PRIVATE_DATA_NEVER_EXPORT'
LATER = 'a' * 40


class Confirmation(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.repo, self.work = self.base / 'repo', self.base / 'private'
        (self.repo / 'datos-593').mkdir(parents=True)
        revision = {'secuencia': 9, 'generado_en': m.GENERATED}
        self.state = {'origen_sha256': m.SOURCE, 'fecha_corte': m.DATE, 'revision_fuente': revision}
        self.cut = {'sha256_original': m.SOURCE, 'fecha_corte': m.DATE, 'revision_fuente': revision}
        self.mirror = {'contract': 'CT593_SOURCE_CACHE_V1', 'source_sha256': m.SOURCE,
                       'algorithm': 'AES-256-GCM-HKDF-SHA256',
                       **{key: base64.b64encode(bytes(n)).decode() for key, n in [('salt', 32), ('iv', 12), ('tag', 16), ('ciphertext', 160)]}}
        self.raw = {path: json.dumps(data).encode() for path, data in [(m.STATE, self.state), (m.CUT, self.cut), (m.MIRROR, self.mirror)]}
        self.anchor_raw = copy.deepcopy(self.raw)
        for path, raw in self.raw.items():
            (self.repo / path).write_bytes(raw)
        self.entry_module = m.load_entry(HERE / 'publisher-entry-original.py')
        self.entry = self.entry_module.Entry(self.repo, self.work, self.base / 'original-transport.mjs', self.base / 'unused', m.SOURCE)
        self.inbox = {'observer_contract': m.CONTRACT, 'pending': True, 'file_sha256': m.SOURCE,
                      'received_at': '2026-11-30T15:11:22.262Z', 'status': 'received'}
        self.receipt = {'sha256': m.SOURCE, 'status': 'received', 'lease_active': False,
                        'attempts': 7, 'retry_limit': 8, 'validated': False, 'private': SECRET}
        self.calls, self.writes, self.git_calls = [], [], []
        self.conflict = None
        self.post_attempts = None
        self.head = m.PUBLISHED
        self.entry_module.run = self.transport
        self.git_patch = patch.object(m, 'git', self.fake_git)
        self.git_patch.start()
        self.addCleanup(self.git_patch.stop)

    def fake_git(self, repo, *args):
        self.git_calls.append(args)
        if args == ('fetch', 'origin', 'main') or args[:2] == ('merge-base', '--is-ancestor'):
            return b''
        if args == ('rev-parse', 'origin/main'):
            return self.head.encode()
        if args[0] == 'show':
            ref, path = args[1].split(':', 1)
            return (self.raw if ref == 'origin/main' else self.anchor_raw)[path]
        raise AssertionError('Unexpected git command')

    def transport(self, args, **kwargs):
        if args[0] == 'git':
            return SimpleNamespace(returncode=0, stdout=self.fake_git(self.repo, *args[1:]).decode(), stderr='')
        self.assertEqual(args[:2], ['node', str(self.entry.transport)])
        path = args[2]
        self.calls.append(path)
        status = 200
        if path == '/commercial/status':
            result = copy.deepcopy(self.inbox)
        elif path == '/commercial/status?sha256=' + m.SOURCE:
            result = copy.deepcopy(self.receipt)
        elif path == '/commercial/complete':
            body = json.loads(kwargs['input'])
            self.writes.append(body['status'])
            if body['status'] == 'claim':
                self.receipt['lease_active'] = True
                result = {'sha256': m.SOURCE, 'lease_token': LEASE, 'lease_until': 9999999999999}
            elif body['status'] == 'processed':
                self.assertEqual(body['lease_token'], LEASE)
                if self.conflict:
                    result, status = self.conflict, 409
                else:
                    result = {'completed': True, 'raw_file_erased': True, 'lease_token': SECRET}
                    self.receipt.update(status='processed', lease_active=False, validated=True,
                                        published_commit=self.head, cut_date=m.DATE, generated_at=m.GENERATED)
                    self.inbox.update(status='processed', pending=False)
                if self.post_attempts is not None:
                    self.receipt['attempts'] = self.post_attempts
            else:
                raise AssertionError('Unexpected mutation')
        else:
            raise AssertionError('Report download or other endpoint forbidden')
        envelope = {'status': status, 'bytes_b64': base64.b64encode(json.dumps(result).encode()).decode()}
        return SimpleNamespace(returncode=0, stdout=json.dumps(envelope), stderr='')

    def run_reconcile(self):
        evidence = {}
        with contextlib.redirect_stdout(io.StringIO()) as stream:
            m.reconcile(self.entry, self.entry_module, evidence)
        rendered = json.dumps(evidence) + stream.getvalue()
        self.assertNotIn(LEASE, rendered)
        self.assertNotIn(SECRET, rendered)
        return evidence

    def blocked(self, code):
        evidence = {}
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, '^' + code + '$'):
            m.reconcile(self.entry, self.entry_module, evidence)
        self.assertNotIn(LEASE, json.dumps(evidence))
        self.assertNotIn(SECRET, json.dumps(evidence))
        return evidence

    def test_original_entry_exact_blob(self):
        self.assertEqual(m.blob_id((HERE / 'publisher-entry-original.py').read_bytes()), m.ENTRY_BLOB)

    def test_original_entry_tamper_rejected(self):
        changed = self.base / 'changed.py'
        changed.write_bytes((HERE / 'publisher-entry-original.py').read_bytes() + b'\n')
        with self.assertRaisesRegex(ValueError, 'ORIGINAL_ENTRY_VERSION_REQUIRED'):
            m.load_entry(changed)

    def test_begin_complete_original_no_report_no_publication(self):
        e = self.run_reconcile()
        self.assertEqual(e['result'], 'CONFIRMED_BY_ORIGINAL_ENTRY')
        self.assertEqual(self.writes, ['claim', 'processed'])
        self.assertFalse((self.work / 'Reporte-Inventario.xlsx').exists())
        self.assertEqual(e['after']['receipt']['attempts'], 7)
        self.assertEqual(e['report_downloads'], 0)
        self.assertEqual(e['publications'], 0)
        self.assertEqual((self.work / 'reservation.json').stat().st_mode & 0o777, 0o600)

    def test_processed_is_zero_mutation_noop(self):
        self.receipt.update(status='processed', lease_active=False, validated=True, published_commit=m.PUBLISHED,
                            cut_date=m.DATE, generated_at=m.GENERATED)
        self.inbox.update(status='processed', pending=False)
        self.assertEqual(self.run_reconcile()['result'], 'ALREADY_PROCESSED')
        self.assertEqual(self.writes, [])
        self.assertFalse(self.work.exists())

    def test_processed_with_wrong_commit_rejected(self):
        self.receipt.update(status='processed', lease_active=False, validated=True, published_commit='bad',
                            cut_date=m.DATE, generated_at=m.GENERATED)
        self.blocked('PROCESSED_COMMIT_REQUIRED')
        self.assertEqual(self.writes, [])

    def test_wrong_pending_source_blocks_before_claim(self):
        self.inbox['file_sha256'] = '0' * 64
        self.blocked('PENDING_SOURCE_MISMATCH')
        self.assertEqual(self.writes, [])

    def test_wrong_published_source_blocks_before_status(self):
        self.raw[m.STATE] = json.dumps({**self.state, 'origen_sha256': '0' * 64}).encode()
        self.blocked('PUBLISHED_SOURCE_MISMATCH')
        self.assertEqual(self.calls, [])

    def test_wrong_mirror_source_blocks_before_status(self):
        self.raw[m.MIRROR] = json.dumps({**self.mirror, 'source_sha256': '0' * 64}).encode()
        self.blocked('PUBLISHED_MIRROR_IDENTITY')
        self.assertEqual(self.calls, [])

    def test_wrong_revision_blocks_before_status(self):
        self.raw[m.STATE] = json.dumps({**self.state, 'revision_fuente': {'secuencia': 8, 'generado_en': m.GENERATED}}).encode()
        self.blocked('PUBLISHED_REVISION_MISMATCH')
        self.assertEqual(self.calls, [])

    def test_active_lease_blocks_before_claim(self):
        self.receipt['lease_active'] = True
        self.blocked('ORIGINAL_LEASE_ACTIVE_OR_UNKNOWN')
        self.assertEqual(self.writes, [])

    def test_unknown_lease_blocks_before_claim(self):
        self.receipt.pop('lease_active')
        self.blocked('ORIGINAL_LEASE_ACTIVE_OR_UNKNOWN')
        self.assertEqual(self.writes, [])

    def test_not_pending_blocks_before_claim(self):
        self.inbox['pending'] = False
        self.blocked('NO_ORIGINAL_PENDING_REPORT')
        self.assertEqual(self.writes, [])

    def test_unknown_attempts_blocks_before_claim(self):
        self.receipt['attempts'] = None
        self.blocked('RECEIPT_ATTEMPTS_UNKNOWN')
        self.assertEqual(self.writes, [])

    def test_attempts_eight_not_reset_or_incremented(self):
        self.receipt['attempts'] = 8
        self.assertEqual(self.run_reconcile()['after']['receipt']['attempts'], 8)
        self.assertEqual(self.writes, ['claim', 'processed'])

    def test_local_snapshot_required_blocks_before_status(self):
        (self.repo / m.STATE).write_text('{}')
        self.blocked('LOCAL_PUBLISHED_SNAPSHOT_REQUIRED')
        self.assertEqual(self.calls, [])

    def test_later_noncommercial_head_is_allowed(self):
        self.head = LATER
        self.assertEqual(self.run_reconcile()['after']['receipt']['published_commit'], LATER)

    def test_same_source_but_changed_commercial_snapshot_is_rejected(self):
        self.raw[m.CUT] = json.dumps({**self.cut, 'changed_product': 'unauthorized'}).encode()
        (self.repo / m.CUT).write_bytes(self.raw[m.CUT])
        self.blocked('ORIGINAL_PUBLISHED_SNAPSHOT_CHANGED')
        self.assertEqual(self.calls, [])

    def test_commercial_race_after_claim_blocks_processed(self):
        gate = m.published_gate
        evidence, count = {}, 0
        def race(repo, expected=None):
            nonlocal count
            count += 1
            if count == 3:
                self.raw[m.CUT] = json.dumps({**self.cut, 'unrelated': 1}).encode()
            return gate(repo, expected)
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, 'PUBLISHED_COMMERCIAL_SNAPSHOT_CHANGED'):
            m.reconcile(self.entry, self.entry_module, evidence, race)
        self.assertEqual(self.writes, ['claim'])

    def test_409_safe_original_code_readback_no_retry_or_release(self):
        for code in sorted(m.SAFE_409):
            with self.subTest(code=code):
                # Fresh claim journal for each synthetic isolated attempt.
                if self.entry.journal.exists(): self.entry.journal.unlink()
                self.receipt['lease_active'] = False
                self.writes.clear()
                self.conflict = {'error': code, 'private': SECRET, 'lease_token': LEASE}
                e = self.blocked('RECEIVER_HTTP_409')
                self.assertEqual(e['receiver_error_code'], code)
                self.assertTrue(e['attempts_unchanged'])
                self.assertEqual(self.writes, ['claim', 'processed'])
                self.assertEqual(self.calls[-2:], ['/commercial/status', '/commercial/status?sha256=' + m.SOURCE])

    def test_409_arbitrary_private_body_never_exported(self):
        self.conflict = {'error': SECRET, 'lease_token': LEASE}
        self.assertEqual(self.blocked('RECEIVER_HTTP_409')['receiver_error_code'], 'UNCLASSIFIED_409')
        self.assertEqual(self.writes, ['claim', 'processed'])

    def test_attempt_counter_change_fails_verification(self):
        self.post_attempts = 8
        self.blocked('ORIGINAL_ATTEMPTS_CHANGED')
        self.assertEqual(self.writes, ['claim', 'processed'])

    def test_original_transport_report_endpoint_explicitly_denied(self):
        original, _ = m.capture_409(self.entry_module, self.entry.transport)
        try:
            with self.assertRaisesRegex(ValueError, 'CONFIRMATION_REPORT_ACCESS_FORBIDDEN'):
                self.entry.request('/commercial/report?sha256=' + m.SOURCE)
            self.assertEqual(self.calls, [])
        finally:
            self.entry_module.run = original

    def test_original_transport_retry_and_release_explicitly_denied(self):
        original, _ = m.capture_409(self.entry_module, self.entry.transport)
        try:
            for op in ['retry', 'release', 'rejected']:
                with self.assertRaisesRegex(ValueError, 'CONFIRMATION_OPERATION_FORBIDDEN'):
                    self.entry.call('/commercial/complete', {'status': op, 'sha256': m.SOURCE})
            self.assertEqual(self.writes, [])
        finally:
            self.entry_module.run = original

    def test_original_git_push_and_normalizer_explicitly_denied(self):
        original, _ = m.capture_409(self.entry_module, self.entry.transport)
        try:
            for args in [['git', 'push', 'origin', 'main'], ['python', 'normalizar_593.py']]:
                with self.assertRaisesRegex(ValueError, 'CONFIRMATION_(PUBLICATION|EXECUTION)_FORBIDDEN'):
                    self.entry_module.run(args)
        finally:
            self.entry_module.run = original

    def test_guard_authorization_and_original_run(self):
        env = {'GITHUB_REF': m.BRANCH, 'CF_FREE_ONLY_CONFIRMED': 'true',
               'CT593_CONFIRM_AUTHORIZATION': 'DG30_R9_CONFIRM_ONLY_V1',
               'GITHUB_RUN_ATTEMPT': '1', 'GITHUB_REPOSITORY': m.REPOSITORY, 'GITHUB_RUN_ID': '123'}
        m.guard(env)
        for key in env:
            with self.subTest(missing=key), self.assertRaises(ValueError):
                m.guard({k: v for k, v in env.items() if k != key})


if __name__ == '__main__':
    unittest.main(verbosity=2)
