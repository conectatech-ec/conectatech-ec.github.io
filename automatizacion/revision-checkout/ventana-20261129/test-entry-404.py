"""PR396 · offline replay of the exact R23 GET and new Entry gate.
Only the intercepted Node transport runs. No HTTP sockets, real tokens or PUTs.
"""
import ast, hashlib, importlib.util, json, os, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import Mock, patch

HERE=Path(__file__).resolve().parent
REV=HERE.parent
AUTO=REV.parent
ROOT=AUTO.parent
R23='44f5ea7bd3b091c6a341e9a8b01bb6f4840097bc'
PRIVATE='/api/compra/admin/prueba'
STABLE='/api/compra/admin/pedidos'
TOKEN='test-only-396'
def sha(b):return hashlib.sha256(b).hexdigest()
def previous(path):
    return subprocess.check_output(['git','show',R23+':'+str(path.relative_to(ROOT))],cwd=ROOT)
def module(name):
    spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m
sys.path.insert(0,str(AUTO))
runner=module('ejecutor-renovado')
gen=module('preparar-siguiente')

def router():
    # Exact text deltas of 8bce2f07c (observer) and 4de9e843b (ALEX),
    # applied in memory to the original installed dispatcher. Never deployed.
    w=(REV/'candidato-base-activa/worker.mjs').read_text()
    w=w.replace("import {uploadPage,centralStatus} from './commercial-reception.mjs';",
        "import {uploadPage,centralStatus} from './commercial-reception.mjs';\nimport {handleObserverRequest} from './observer-auth.mjs';")
    w=w.replace('  if(!await authorized(req,env))',
        '  const observer=await handleObserverRequest(req,env);if(observer)return observer;\n  if(!await authorized(req,env))')
    return ("import {factorySyncAuthorized} from './alex-signature-library.mjs';\n"+w
        .replace('if(!await authorized(req,env))','if(!await authorized(req,env)&&!await factorySyncAuthorized(req,env))')
        .replace("if(/^\\/alex\\/signature","if(path.startsWith('/alex/signature/library/')||/^\\/alex\\/signature"))

class Entry404(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        raw=(REV/'resultado-49725346610.json').read_bytes()
        gen.check(sha(raw)=='4343b29da235b863ccd44d584313c8154271c30f85daa335218be4b3acebd68a','RECEIPT')
        cls.receipt=json.loads(raw)
        pins=json.loads((REV/'resultado-compatibilidad-48466728465.json').read_bytes())['active_modules_sha256']
        cls.modules={'worker':router(),'edge':(AUTO/'checkout-edge.mjs').read_text(),
            'core':(AUTO/'checkout-core.mjs').read_text(),'config':(AUTO/'checkout-config.mjs').read_text()}
        for k,value in cls.modules.items():
            name=('' if k=='worker' else 'checkout-')+k+'.mjs'
            gen.check(sha(value.encode())==pins[name],name)
        names={'entry':'checkout-entry.mjs','host':'messenger-store.mjs','checkout':'checkout-store.mjs'}
        old=json.loads(previous(REV/'prueba-privada.json'))
        delta=previous(REV/'prueba-privada.patch')
        gen.check(sha(delta)==cls.receipt['patch_sha256'],'R23_PATCH')
        original=gen.inverse({'automatizacion/'+x['module']:previous(AUTO/x['module']).decode() for x in old['modules']},delta.decode())
        for key,load,manifest in [('base',lambda n:original['automatizacion/'+n],old),
                ('r23',lambda n:previous(AUTO/n).decode(),old),('new',lambda n:(AUTO/n).read_text(),runner.load(REV/'prueba-privada.json'))]:
            cls.modules[key]={k:gen.deployed(load(n)) for k,n in names.items()}
            for k,n in names.items():
                pin=next(m for m in manifest['modules'] if m['module']==n)
                expected=pin['before_sha256' if key=='base' else 'candidate_sha256']
                gen.check(sha(cls.modules[key][k].encode())==expected,n)
                if key=='base':gen.check(expected==cls.receipt['restored_sha256'][n],'RESTORED')
        old_code=previous(HERE/'ejecutor-renovado.py')
        gen.check(sha(old_code)=='ecd26bc67cddfccbf2924e7e4ef64b829e65595c34ab5147900827ffa093edf0','R23_TRANSPORT')
        tree=ast.parse(old_code)
        ns=vars(runner).copy()
        exec(compile(ast.Module(body=[f for f in tree.body if isinstance(f,ast.FunctionDef) and f.name=='http'],
            type_ignores=[]),'R23-original-http','exec'),ns)
        cls.original_http=staticmethod(ns['http'])
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.config=Path(self.tmp.name)/'fixture.json'
        self.trace=Path(self.tmp.name)/'trace.json'
        self.calls=[];self.sleeps=[];self.elapsed=0;self.report=runner.initial()
        self.manifest=runner.load(REV/'prueba-privada.json')
        self.real_http=runner.http
        real_run=subprocess.run
        def offline(args,**kw):
            self.assertEqual(args[:3],['node','--input-type=module','-e'])
            self.assertEqual(len(args),4)
            # No credentials or inherited Node options. Preload intercepts every fetch.
            return real_run(['node','--import',str(HERE/'fixture-entry-404.mjs'),*args[1:]],**kw,
                env={'PATH':os.environ['PATH'],'PILOT_TOKEN':TOKEN,'FIXTURE_396':str(self.config)})
        def sleep(seconds):self.sleeps.append(seconds);self.elapsed+=seconds
        def use(p):p.start();self.addCleanup(p.stop)
        use(patch.dict(os.environ,{'PILOT_TOKEN':TOKEN}))
        use(patch.object(subprocess,'run',offline))
        use(patch.multiple(runner,ROOT=ROOT,permission=Mock(),save=Mock(),artifacts=lambda:(self.manifest,{}),
            time=Mock(monotonic=lambda:self.elapsed,sleep=sleep),client=Mock(side_effect=AssertionError('no provider'))))
    def get(self,entry,store,path=PRIVATE,variant='',old=False,nonce='1'*64):
        self.config.write_text(json.dumps(dict(modules=self.modules,entry=entry,store=store,variant=variant,trace=str(self.trace))))
        diag={}
        s,b=(self.original_http if old else self.real_http)(path,runtime_nonce=nonce,diagnostic=diag,timeout_seconds=10)
        calls=json.loads(self.trace.read_text())
        self.assertEqual(calls['path'],path)
        self.calls.append((path,s,calls['store']))
        return s,b,diag

    def test_01_R23_old_entry_reproduces_receipt_even_with_new_store(self):
        for store in ('base','r23'):
            s,b,d=self.get('base',store,old=True)
            self.assertEqual((s,b,self.calls[-1][2]),(404,{'error':'Not found'},0))
            expected=self.receipt['store_runtime_checks'][0]
            self.assertEqual(d,{k:expected[k] for k in d})
        self.assertEqual(self.get('r23','r23',variant='unknown',old=True)[2],d)
        self.assertEqual(self.calls[-1][2],0)

    def test_02_R23_entry_reaches_store_with_original_transport(self):
        s,b,d=self.get('r23','base',old=True)
        self.assertEqual((s,b,d['entry_protocol'],d['store_protocol']),(503,{'error':'COMPRA_NO_HABILITADA'},runner.STATE_PROTOCOL,None))
        s,b,d=self.get('r23','r23',old=True)
        self.assertEqual((s,b['runtimeSha256'],d['entry_protocol'],d['store_protocol']),
            (200,self.receipt['store_runtime_checks'][0]['expected_fingerprint_sha256'],runner.STATE_PROTOCOL,runner.STATE_PROTOCOL))
        self.assertEqual(self.get('r23','r23',variant='unauthorized',old=True)[0],401)
        self.assertEqual(self.get('r23','r23',variant='bad-nonce',old=True)[0],400)

    def wire(self,versions,change=None):
        seen=set()
        def read(path,method='GET',diagnostic=None,runtime_nonce=None,timeout_seconds=75):
            self.assertEqual(method,'GET','POST forbidden')
            self.assertEqual(timeout_seconds,10)
            self.assertIsNotNone(runtime_nonce)
            self.assertNotIn(runtime_nonce,seen);seen.add(runtime_nonce)
            self.assertTrue(versions,'unexpected GET')
            entry,store,*variant=versions.pop(0)
            result=self.get(entry,store,path=path,nonce=runtime_nonce,variant=variant[0] if variant else '')
            s,b,d=change(*result) if change else result
            diagnostic.update(d)
            return s,b
        mock=patch.object(runner,'http',read);mock.start();self.addCleanup(mock.stop)
        return seen

    def blocked(self,code):
        with self.assertRaisesRegex(runner.Blocked,code):
            runner.run_once_or_verify(self.report,lambda:None)
        self.assertEqual(self.report['synthetic_post_attempts'],0)
        self.assertNotIn('precreation_get_checks',self.report)

    def test_03_transition_old_entry_old_store_new_store(self):
        nonces=self.wire([('base','base'),('new','base'),('new','base'),('new','new')])
        exact=Mock()
        runner.verify_store_runtime(self.report,exact)
        self.assertEqual(self.calls,[(STABLE,503,0),(STABLE,200,0),(PRIVATE,503,1),(PRIVATE,200,1)])
        self.assertEqual(exact.call_count,8)
        self.assertEqual(self.sleeps,[2,2])
        for key in ('entry_runtime_checks','store_runtime_checks'):
            self.assertEqual([x['runtime_verified'] for x in self.report[key]],[False,True])
        for value in [TOKEN,'"proof"',*nonces]:self.assertNotIn(value,json.dumps(self.report))

    def test_04_unsigned_old_entry_cannot_advance_even_if_store_new(self):
        self.wire([('r23','new')]*5)
        self.blocked('ENTRY_RUNTIME_ADOPTION_TIMEOUT')
        self.assertEqual(self.calls,[(STABLE,503,0)]*5)
        self.assertEqual(self.sleeps,[2,4,8,16])

    def test_05_404_never_retried_on_either_path(self):
        for count,code in ((1,'ENTRY_RUNTIME_NOT_IDENTIFIED'),(2,'PRIVATE_RUNTIME_ROUTE_UNRECOGNIZED')):
            self.calls.clear()
            def missing(s,b,d):
                if len(self.calls)==count:
                    self.assertEqual(s,404)
                    self.assertEqual(b,{'error':'Not found'})
                return s,b,d
            self.wire([('new','new')]*(count-1)+[('new','new','unknown')],missing)
            self.blocked(code)
            self.assertEqual(len(self.calls),count);self.assertEqual(self.sleeps,[])

    def test_06_bad_signature_replay_unexpected_marker_and_wrong_signed_identity(self):
        for field,code in [('proof','SIGNATURE_NOT_VERIFIED'),('nonce','CHALLENGE_NOT_VERIFIED'),
                           ('marker','NOT_IDENTIFIED'),('pin','FINGERPRINT_MISMATCH')]:
            with self.subTest(field=field):
                def altered(s,b,d):
                    if field=='marker':d['entry_protocol']='UNRECOGNIZED'
                    if field in ('nonce','proof'):b[field]='0'*64
                    return s,b,d
                if field=='pin':self.manifest['runtime_attestation']['expected_entry_sha256']='f'*64
                self.wire([('new','new')],altered)
                self.blocked('ENTRY_RUNTIME_'+code)
                if field=='pin':self.assertTrue(self.report['entry_runtime_checks'][-1]['signature_verified'])
                self.assertEqual(self.sleeps,[])
                self.assertEqual(self.calls[-1],(STABLE,200,0))

    def test_07_stable_path_is_private_bounded_and_order_free(self):
        for variant,status in [('plain',503),('bad-nonce',400),('unauthorized',401),('expired',503),('unknown',404)]:
            s,b,d=self.get('new','new',path=STABLE,variant=variant)
            self.assertEqual((s,self.calls[-1][2]),(status,0))
            self.assertNotIn('proof',b)
            self.assertFalse(runner.closed_entry(s,b,d) and variant!='plain')
        for opts in ({},{'method':'POST','runtime_nonce':'a'*64},{'anonymous':True,'runtime_nonce':'a'*64}):
            with self.assertRaises(runner.Blocked):self.real_http(STABLE,**opts)

    def test_08_wrong_503_and_drift_fail_without_wait(self):
        def opaque(s,b,d):return s,b,{**d,'closed_admin_policy':False}
        self.wire([('base','base')],opaque)
        self.blocked('ENTRY_RUNTIME_NOT_IDENTIFIED')
        self.wire([('new','new')])
        with self.assertRaisesRegex(runner.Blocked,'LIVE_RUNTIME_DRIFT'):
            runner.verify_store_runtime(self.report,Mock(side_effect=[None,runner.Blocked('LIVE_RUNTIME_DRIFT')]))
        self.assertEqual(self.calls,[(STABLE,503,0),(STABLE,200,0)])
        self.assertEqual(self.sleeps,[])

    def test_09_pre_post_entry_regression_blocks_even_after_conclusive_absence(self):
        self.wire([('new','new'),('new','new'),('base','new')])
        with patch.object(runner,'conclusive_existing_state',return_value=(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})):
            self.blocked('ENTRY_RUNTIME_NOT_IDENTIFIED')
        self.assertEqual(self.calls,[(STABLE,200,0),(PRIVATE,200,1),(STABLE,503,0)])
        self.assertEqual(self.sleeps,[])

    def test_10_state_404_is_terminal_after_both_proofs(self):
        self.wire([('new','new'),('new','new')])
        read=runner.http
        def with_missing_state(path,method='GET',**kw):
            self.assertEqual(method,'GET')
            if kw.get('runtime_nonce'):return read(path,method,**kw)
            self.assertEqual(path,PRIVATE)
            return 404,{'error':'Not found'}
        with patch.object(runner,'http',with_missing_state),self.assertRaisesRegex(runner.Blocked,'PRIVATE_STATE_ROUTE_UNRECOGNIZED'):
            runner.run_once_or_verify(self.report,lambda:None)
        self.assertEqual(len(self.report['precreation_get_checks']),1)
        self.assertEqual(self.report['synthetic_post_attempts'],0)
        self.assertEqual(self.sleeps,[])

    def test_11_recovery_checks_both_routes_only_on_original_bundle(self):
        api=Mock();api.get_bundle.return_value='original';api.get_settings.return_value={}
        capture=dict(bundle='original',settings={})
        self.wire([('base','base')]*2)
        with patch.object(runner,'same_bundle',lambda a,b:a==b),patch.object(runner,'closure'),patch.object(runner,'same_json',lambda a,b:a==b):
            runner.recover(api,capture,'candidate',self.report)
            self.assertEqual(self.report['recovery_phase'],'restoration_verified')
            self.assertEqual(self.calls,[(STABLE,503,0),(PRIVATE,404,0)])
            api.get_bundle.return_value='concurrent'
            with self.assertRaisesRegex(runner.Blocked,'REVERSION_RUNTIME_DRIFT'):runner.recover(api,capture,'candidate',self.report)
        api.put_bundle.assert_not_called()
        self.assertEqual(len(self.calls),2)

    def test_12_shared_deadline_and_primary_failure_survive_recovery_failure(self):
        self.wire([('new','new')])
        def slow():self.elapsed+=31
        def fail():
            self.assertEqual(runner.signal.getitimer(runner.signal.ITIMER_REAL)[0],0)
            raise runner.Blocked('REVERSION_SETTINGS_DRIFT')
        with self.assertRaisesRegex(runner.Blocked,'ENTRY_RUNTIME_ADOPTION_TIMEOUT'):
            runner.finish_with_recovery(self.report,lambda:runner.verify_store_runtime(self.report,slow),fail)
        self.assertEqual(self.report['initial_failure'],dict(phase='check_entry_runtime',code='ENTRY_RUNTIME_ADOPTION_TIMEOUT'))
        self.assertEqual(self.report['recovery_checks'][0]['code'],'REVERSION_SETTINGS_DRIFT')
        self.assertEqual(self.report['synthetic_post_attempts'],0)

    def test_13_prior_receipts_and_exhausted_scope(self):
        runner.verify_prior_receipt()
        self.assertEqual([self.report[k] for k in ['installation_puts','synthetic_post_attempts','reversion_puts']],[4,0,4])
        self.assertEqual(self.manifest['idempotency_key'],runner.load(REV/'cierre-49725346610.json')['idempotency_key'])
        for k in ('installation_puts','reversion_puts'):
            with self.assertRaisesRegex(runner.Blocked,'BUDGET_EXHAUSTED_OR_RESET'):
                runner.claim_continuation_put(self.report,k)
        with self.assertRaisesRegex(runner.Blocked,'INSTALLATION_PERMISSION_CONSUMED'):runner.prepare()
        runner.client.assert_not_called()

    def test_14_actual_R23_store_proof_cannot_pass_new_entry(self):
        self.wire([('new','r23'),('new','r23')])
        self.blocked('STORE_RUNTIME_FINGERPRINT_MISMATCH')
        self.assertTrue(self.report['entry_runtime_checks'][0]['runtime_verified'])
        self.assertEqual(self.report['store_runtime_checks'][0]['observed_fingerprint_sha256'],
            self.receipt['store_runtime_checks'][0]['expected_fingerprint_sha256'])
        self.assertEqual(self.sleeps,[])

    def test_15_final_checks_share_sixty_seconds_even_when_both_signatures_are_correct(self):
        self.wire([('new','new'),('new','new')])
        def slow():self.elapsed+=16
        with self.assertRaisesRegex(runner.Blocked,'STORE_RUNTIME_RECHECK_TIMEOUT'):
            runner.verify_store_runtime(self.report,slow,wait_for_adoption=False)
        self.assertEqual(self.sleeps,[])
        self.assertEqual(self.report['synthetic_post_attempts'],0)

    def test_16_recovery_cannot_be_inferred_from_generic_404(self):
        api=Mock();api.get_bundle.return_value='original';api.get_settings.return_value={}
        capture=dict(bundle='original',settings={})
        self.wire([('base','base','unknown')])
        with patch.object(runner,'same_bundle',lambda a,b:a==b),patch.object(runner,'closure'),patch.object(runner,'same_json',lambda a,b:a==b):
            with self.assertRaisesRegex(runner.Blocked,'ORIGINAL_ADMIN_GATE_NOT_RESTORED'):
                runner.recover(api,capture,'candidate',self.report)
        api.put_bundle.assert_not_called()
        self.assertNotIn('restored_sha256',self.report)

if __name__=='__main__':unittest.main(verbosity=2)
