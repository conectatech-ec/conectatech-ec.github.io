"""Regressions for run 47995792869. Synthetic calls only; no provider/HTTP."""
import ast,hashlib,json,re,tempfile,types,unittest
from pathlib import Path
from unittest.mock import Mock

EXECUTOR=Path(__file__).with_name('ejecutor-renovado.py')
TREE=ast.parse(EXECUTOR.read_text())
FOLDER=EXECUTOR.parents[1]
class Blocked(Exception):pass

def functions(names,**overrides):
    def require(ok,code):
        if not ok:raise Blocked(code)
    ns=dict(Blocked=Blocked,require=require,re=re,json=json,Path=Path,
        save=lambda report:None,digest=lambda b:hashlib.sha256(b).hexdigest())
    ns.update(overrides)
    nodes=[n for n in TREE.body if isinstance(n,ast.FunctionDef) and n.name in names]
    exec(compile(ast.Module(body=nodes,type_ignores=[]),'pr396-store-regressions','exec'),ns)
    return ns

def settings(**changes):
    return {'bindings':[{'name':'MESSENGER_TEST_INBOX','type':'durable_object_namespace',
        'class_name':'MessengerTestInbox',**changes},
        {'name':'PILOT_TOKEN','type':'secret_text','value':'SYNTHETIC_PRIVATE_VALUE'}]}

class StoreDiagnostic(unittest.TestCase):
    def test_public_gate_error_is_recorded_without_exposing_unknown_body(self):
        payload={'status':503,'json':True,'body':{'error':'COMPRA_NO_HABILITADA','private':'DO_NOT_LOG'},
            'entry_protocol':'CT_PR396_STATE_V1','store_protocol':None}
        transport=Mock(return_value=types.SimpleNamespace(returncode=0,stdout=json.dumps(payload)))
        constants=[n for n in TREE.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='STATE_ERROR_CODES' for t in n.targets)]
        ns=functions({'http'},subprocess=types.SimpleNamespace(run=transport),STATE_PROTOCOL='CT_PR396_STATE_V1')
        exec(compile(ast.Module(body=constants,type_ignores=[]),'state-codes','exec'),ns)
        diagnostic={};ns['http']('/api/compra/admin/prueba',diagnostic=diagnostic)
        self.assertEqual(diagnostic['error_code'],'COMPRA_NO_HABILITADA')
        self.assertNotIn('DO_NOT_LOG',json.dumps(diagnostic))
        payload['body']['error']='SYNTHETIC_PRIVATE_VALUE';transport.return_value.stdout=json.dumps(payload)
        ns['http']('/api/compra/admin/prueba',diagnostic=diagnostic)
        self.assertEqual(diagnostic['error_code'],'UNRECOGNIZED')

    def test_six_realistic_public_gate_replies_stop_before_any_post(self):
        calls=[]
        def http(path,method='GET',diagnostic=None):
            calls.append(method);diagnostic.update(json=True,entry_protocol='CT_PR396_STATE_V1',store_protocol=None)
            return 503,{'error':'COMPRA_NO_HABILITADA'}
        ns=functions({'run_once_or_verify','conclusive_existing_state'},http=http,permission=lambda:None,
            time=types.SimpleNamespace(monotonic=lambda:0,sleep=lambda x:None),STATE_PROTOCOL='CT_PR396_STATE_V1',
            STATE_GET_ATTEMPTS=6,STATE_GET_DELAY_SECONDS=2,STATE_GET_BUDGET_SECONDS=60)
        report={'installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2}
        with self.assertRaisesRegex(Blocked,'PRIVATE_STORE_PUBLIC_GATE_ACTIVE'):
            ns['run_once_or_verify'](report,lambda:None)
        self.assertEqual(calls,['GET']*6)
        self.assertEqual([report[k]for k in ('installation_puts','synthetic_post_attempts','reversion_puts')],[2,0,2])

    def test_original_error_survives_transient_closure_failure_and_final_verified_read(self):
        ns=functions({'finish_with_recovery','recorded_recovery','failure_code'})
        report={'phase':'check_existing_synthetic_test','installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2}
        def initial():raise Blocked('PRIVATE_STORE_PUBLIC_GATE_ACTIVE')
        def recovery():
            report['recovery_phase']='private_route_closure'
            raise Blocked('PRIVATE_ROUTE_CLOSURE_NOT_VERIFIED')
        with self.assertRaisesRegex(Blocked,'PRIVATE_STORE_PUBLIC_GATE_ACTIVE'):
            ns['finish_with_recovery'](report,initial,recovery)
        self.assertEqual(report['initial_failure'],{'phase':'check_existing_synthetic_test','code':'PRIVATE_STORE_PUBLIC_GATE_ACTIVE'})
        self.assertEqual(report['recovery_checks'][0]['code'],'PRIVATE_ROUTE_CLOSURE_NOT_VERIFIED')
        ns['recorded_recovery'](report,lambda:None)
        self.assertEqual(report['error'],'PRIVATE_STORE_PUBLIC_GATE_ACTIVE')
        self.assertEqual(report['status'],'BLOCKED')
        self.assertEqual([x['verified']for x in report['recovery_checks']],[False,True])
        self.assertEqual(report['reversion_puts'],2)

    def test_recovery_failure_after_success_is_not_reported_as_success(self):
        ns=functions({'finish_with_recovery','recorded_recovery','failure_code'})
        report={'status':'REMOTE_TEST_PASSED'}
        def recovery():raise Blocked('REVERSION_RUNTIME_DRIFT')
        with self.assertRaisesRegex(Blocked,'REVERSION_RUNTIME_DRIFT'):
            ns['finish_with_recovery'](report,lambda:None,recovery)
        self.assertEqual(report['status'],'BLOCKED')
        self.assertEqual(report['error'],'REVERSION_RUNTIME_DRIFT')
        self.assertNotIn('initial_failure',report)

    def test_private_exception_text_is_withheld_in_both_failure_channels(self):
        ns=functions({'finish_with_recovery','recorded_recovery','failure_code'})
        report={}
        def fail():raise ValueError('SYNTHETIC_PRIVATE_TOKEN_AND_BODY')
        with self.assertRaises(ValueError):ns['finish_with_recovery'](report,fail,fail)
        self.assertNotIn('SYNTHETIC_PRIVATE',json.dumps(report))

    def test_target_check_accepts_only_existing_self_class_and_logs_booleans(self):
        ns=functions({'store_target_evidence','verify_store_target'})
        for changes in ({},{'script_name':'conectatech-comercial-piloto'}):
            report={};ns['verify_store_target']({'settings':settings(**changes)},report)
            self.assertTrue(report['store_binding_check']['target_verified'])
            self.assertTrue(all(type(v)is bool for v in report['store_binding_check'].values()))
            self.assertNotIn('SYNTHETIC_PRIVATE',json.dumps(report))
        for changes in ({'script_name':'another-worker'},{'environment':'other'},
                {'class_name':'OtherClass'},{'type':'service'},{'class_name':None}):
            with self.assertRaisesRegex(Blocked,'PRIVATE_STORE_BINDING_TARGET_UNVERIFIED'):
                ns['verify_store_target']({'settings':settings(**changes)},{})
        with self.assertRaises(Blocked):ns['verify_store_target']({'settings':{'bindings':[]}}, {})
        duplicate=settings();duplicate['bindings'].append(duplicate['bindings'][0])
        with self.assertRaises(Blocked):ns['verify_store_target']({'settings':duplicate}, {})

    def test_final_recovery_read_does_not_issue_put_or_reset_consumed_counters(self):
        original=object();api=Mock();api.get_bundle.return_value=original;api.get_settings.return_value={}
        ns=functions({'recover'},same_bundle=lambda a,b:a is b,same_json=lambda a,b:a==b,
            closure=lambda:None,http=lambda path:(404,{}),
            artifacts=lambda:({'modules':[{'module':'checkout-entry.mjs','before_sha256':'a'*64}]},{}))
        report={'installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2}
        ns['recover'](api,{'bundle':original,'settings':{}},object(),report)
        api.put_bundle.assert_not_called()
        self.assertTrue(report['other_modules_and_settings_preserved'])
        self.assertEqual(report['reversion_puts'],2)

    def test_consumed_permissions_reject_installation_and_restoration(self):
        ns=functions({'claim_continuation_put'})
        report={'installation_puts':2,'reversion_puts':2,'synthetic_post_attempts':0,
            'continuation_installation_puts':1,'continuation_reversion_puts':1}
        for kind in ('installation_puts','reversion_puts'):
            with self.assertRaisesRegex(Blocked,'BUDGET_EXHAUSTED_OR_RESET'):ns['claim_continuation_put'](report,kind)
        self.assertEqual(report['installation_puts'],2);self.assertEqual(report['reversion_puts'],2)

    def test_existing_backup_diagnostic_never_calls_live_transport_or_changes_receipt(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);out=root/'output';out.mkdir()
            historical=root/'automatizacion/revision-checkout/resultado-47995792869.json'
            historical.parent.mkdir(parents=True);historical.write_bytes((FOLDER/'resultado-47995792869.json').read_bytes())
            live_receipt=out/'receipt.json';live_receipt.write_text('IMMUTABLE_OPERATION_RECEIPT')
            sealed='SYNTHETIC_ENCRYPTED_CAPTURE';(out/'backup.sealed.json').write_text(sealed)
            expected=json.loads(historical.read_text())['backup_sealed_sha256']
            no_call=Mock(side_effect=AssertionError('Offline mode attempted an operation'))
            cipher=Mock(return_value=json.dumps({'settings':settings()}))
            ns=functions({'inspect_existing_backup','store_target_evidence'},ROOT=root,OUT=out,
                cipher=cipher,unpack_capture=lambda value:value,CFClient=no_call,permission=no_call,
                source_preflight=no_call,http=no_call,print=lambda *a:None,
                digest=lambda b:expected if b==sealed.encode() else hashlib.sha256(b).hexdigest())
            ns['inspect_existing_backup']()
            result=json.loads((out/'store-diagnostic.json').read_text())
            self.assertEqual((result['worker_puts'],result['worker_gets'],result['synthetic_post_attempts']),(0,0,0))
            self.assertEqual(live_receipt.read_text(),'IMMUTABLE_OPERATION_RECEIPT')
            self.assertFalse(result['store_runtime_identified'])
            self.assertNotIn('SYNTHETIC_PRIVATE',json.dumps(result));no_call.assert_not_called()
            (out/'backup.sealed.json').write_text('CORRUPT')
            with self.assertRaisesRegex(Blocked,'SEALED_BACKUP_CHANGED'):ns['inspect_existing_backup']()
            self.assertEqual(cipher.call_count,1)
            self.assertEqual(live_receipt.read_text(),'IMMUTABLE_OPERATION_RECEIPT')

    def test_offline_cli_failure_cannot_fall_through_to_operational_receipt_writer(self):
        # Regression for SystemExit being caught by the operational BaseException
        # handler: offline success/failure must exit before reaching that handler.
        main=next(n for n in TREE.body if isinstance(n,ast.If) and ast.unparse(n.test)=="__name__ == '__main__'")
        branch=main.body[0]
        for fails in (False,True):
            writer=Mock(side_effect=AssertionError('Historical receipt write'))
            inspect=Mock(side_effect=Blocked('SEALED_BACKUP_CHANGED') if fails else None)
            def exit_code(code):raise SystemExit(code)
            ns=functions({'failure_code'},sys=types.SimpleNamespace(argv=['runner','--inspect-existing-backup'],exit=exit_code),
                inspect_existing_backup=inspect,save=writer,print=lambda *a:None)
            with self.assertRaises(SystemExit) as result:
                exec(compile(ast.Module(body=[branch],type_ignores=[]),'offline-cli-only','exec'),ns)
            self.assertEqual(result.exception.code,1 if fails else 0)
            writer.assert_not_called();inspect.assert_called_once()

if __name__=='__main__':unittest.main()
