"""Verificación offline de R26. Usa la intercepción Node del PR396 y un parche en memoria temporal."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
RECEIPT = HERE.parent / 'resultado-50515257722.json'
POLICY = json.loads((HERE / 'autorizacion-prueba-renovada.json').read_bytes())
DELTA = HERE / 'cierre-administrativo-r26.patch'
SHA = 'be904056037da0b936192b9449f194de37a1028cbec9e029e00839f0beea5bf4'


def module(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


fixture = module(HERE / 'test-entry-404.py')


def patched():
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'ejecutor-renovado.py'
        original = (HERE / path.name).read_bytes()
        if (hashlib.sha256(original).hexdigest() != POLICY['executor_sha256']
                or hashlib.sha256(DELTA.read_bytes()).hexdigest() != SHA):
            raise AssertionError('Cambió la base cerrada o el parche en revisión')
        path.write_bytes(original)
        subprocess.run(['git', 'apply', str(DELTA)], cwd=tmp, check=True)
        runner = module(path)
        subprocess.run(['git', 'apply', '-R', str(DELTA)], cwd=tmp, check=True)
        if path.read_bytes() != original:
            raise AssertionError('Reversión incorrecta')
        return runner


class Cierre(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runner = patched()
        swap = patch.object(fixture, 'runner', cls.runner)
        swap.start()
        cls.addClassCleanup(swap.stop)
        fixture.Entry404.setUpClass()

    def setUp(self):
        self.f = fixture.Entry404()
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.f.report.update(POLICY['consumed_counters'])
        self.api = Mock()
        self.api.get_bundle.return_value = 'original'
        self.api.get_settings.return_value = {}
        self.runner.time.time.return_value = self.runner.EXPIRY - 180
        env = patch.dict(self.runner.os.environ, {'CHECKOUT_JOB_DEADLINE_EPOCH': str(self.runner.EXPIRY)})
        env.start()
        self.addCleanup(env.stop)

    def tearDown(self):
        self.api.put_bundle.assert_not_called()
        self.runner.client.assert_not_called()
        self.assertEqual(self.runner.signal.getitimer(self.runner.signal.ITIMER_REAL)[0], 0)
        for key, count in POLICY['consumed_counters'].items():
            self.assertEqual(self.f.report[key], count)
        self.assertTrue(all(store == 0 for _, _, store in self.f.calls))

    def recover(self):
        with patch.multiple(self.runner, same_bundle=lambda a,b: a == b, same_json=lambda a,b: a == b,
                            closure=Mock()):
            self.runner.recover(self.api, dict(bundle='original', settings={}), 'candidate', self.f.report)

    def test_receipt_is_reconciled_without_reclassifying_the_failed_run(self):
        raw = RECEIPT.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(),
                         '7c1b54d29c60ad4ebc768fe2d2b0f2cc50fde56cfefff33636810ea70a056bb9')
        r = json.loads(raw)
        self.assertEqual((r['run_id'], r['status'], r['error']),
                         ('50515257722', 'BLOCKED', 'ORIGINAL_ADMIN_GATE_NOT_RESTORED'))
        self.assertEqual(r['recovery_checks'], POLICY['execution_receipt']['recovery_checks'])
        self.assertEqual([c['verified'] for c in r['recovery_checks']], [False, True])
        self.assertEqual([x['operation'] for x in r['provider_writes']], ['installation', 'recovery'])
        self.assertEqual(r['reversion'], 'original_bundle_verified_no_put_needed')
        self.assertEqual(r['original_module_sha256'], r['restored_sha256'])
        self.assertEqual(len(r['restored_sha256']), 4)
        self.assertTrue(r['other_modules_and_settings_preserved'] and r['separate_admin_verification'])
        self.assertEqual([r[k] for k in ('public_checkout_http','admin_unauthorized_http',
                                        'private_route_after_reversion_http')], [503, 401, 404])
        self.assertEqual(r['cumulative_maximums'], POLICY['consumed_counters'])
        self.assertEqual([r[k] for k in ('installation_puts','synthetic_post_attempts','reversion_puts')], [5,1,5])
        self.assertFalse(POLICY['authorization_granted'] or POLICY['automatic_retry_authorized'])
        self.assertEqual(POLICY['execution_receipt']['remaining_executions'], 0)
        self.assertEqual(POLICY['idempotency_key'], self.f.manifest['idempotency_key'])

    def test_signed_transition_then_exact_closure(self):
        nonces = self.f.wire([('new','base'), ('base','base'), ('base','base')])
        self.recover()
        self.assertEqual(self.f.calls, [(fixture.STABLE,200,0),(fixture.STABLE,503,0),(fixture.PRIVATE,404,0)])
        self.assertEqual(self.f.sleeps, [2])
        self.assertEqual(self.f.report['recovery_phase'], 'restoration_verified')
        checks = self.f.report['admin_closure_checks']
        self.assertTrue(checks[0]['signed_candidate'] and checks[1]['closed_admin_response'])
        for secret in [*nonces, fixture.TOKEN, '"proof"', '"body"']:
            self.assertNotIn(secret, json.dumps(self.f.report))

    def test_permanent_candidate_never_passes(self):
        self.f.wire([('new','new')] * 3)
        with self.assertRaisesRegex(self.runner.Blocked, 'ADMIN_GATE_RESTORATION_TIMEOUT'):
            self.recover()
        self.assertEqual(self.f.sleeps,[2,4])
        self.assertEqual(self.f.calls,[(fixture.STABLE,200,0)] * 3)
        self.assertNotIn('restored_sha256',self.f.report)

    def test_wrong_proof_nonce_marker_or_fingerprint_never_waits(self):
        for key in ('proof','nonce','entry_protocol','pin'):
            def altered(s,b,d):
                if key == 'entry_protocol': d[key] = 'UNRECOGNIZED'
                elif key == 'pin': self.f.manifest['runtime_attestation']['expected_entry_sha256'] = 'f' * 64
                else: b[key] = '0' * 64
                return s,b,d
            self.f.wire([('new','new')], altered)
            with self.subTest(key=key), self.assertRaisesRegex(self.runner.Blocked,'ORIGINAL_ADMIN_GATE_NOT_RESTORED'):
                self.recover()
        self.assertEqual(self.f.sleeps,[])
        self.assertEqual(len(self.f.calls),4)

    def test_concurrent_change_stops_before_second_get(self):
        self.f.wire([('new','new')])
        self.api.get_bundle.side_effect = ['original','original','concurrent']
        with self.assertRaisesRegex(self.runner.Blocked,'LIVE_RUNTIME_DRIFT'):
            self.recover()
        self.assertEqual(self.f.calls,[(fixture.STABLE,200,0)])
        self.assertFalse(self.f.sleeps)

    def test_private_route_still_requires_precise_404(self):
        def altered(s,b,d):
            if d['path'] == fixture.PRIVATE: d['json_no_store'] = False
            return s,b,d
        self.f.wire([('base','base'),('base','base')],altered)
        with self.assertRaisesRegex(self.runner.Blocked,'PRIVATE_ROUTE_CLOSURE_NOT_VERIFIED'):
            self.recover()
        self.assertNotIn('restored_sha256',self.f.report)

    def test_expired_budget_stops_before_wait(self):
        self.f.wire([('new','new')])
        self.runner.time.time.return_value = self.runner.EXPIRY
        with self.assertRaisesRegex(self.runner.Blocked,'AUTHORIZED_WINDOW_CLOSED'):
            self.recover()
        self.assertFalse(self.f.sleeps)

    def test_elapsed_limit_stops_before_wait(self):
        def slow(s,b,d):
            self.f.elapsed += 46
            return s,b,d
        self.f.wire([('new','new')],slow)
        with self.assertRaisesRegex(self.runner.Blocked,'ADMIN_GATE_RESTORATION_TIMEOUT'):
            self.recover()
        self.assertFalse(self.f.sleeps)

    def test_existing_signature_checks(self):
        # The existing preflight fixture represents a separate, unused synthetic budget.
        # Its zero-POST assertions must never write to the simulated R26 closure report.
        with patch.object(self.f, 'report', self.runner.initial()):
            self.f.test_06_bad_signature_replay_unexpected_marker_and_wrong_signed_identity()

    def test_existing_immediate_closure(self):
        self.f.test_11_recovery_checks_both_routes_only_on_original_bundle()

    def test_existing_generic_404_blocked(self):
        self.f.test_16_recovery_cannot_be_inferred_from_generic_404()


if __name__ == '__main__':
    unittest.main(verbosity=2)
