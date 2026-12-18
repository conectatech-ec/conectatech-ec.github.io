"""New runtime challenge/gate only. All HTTP/permissions are synthetic mocks."""
import ast,contextlib,gzip,hashlib,hmac,json,os,re,secrets,signal,subprocess,sys,tempfile,types,unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import Mock,patch

FOLDER=Path(__file__).resolve().parents[1]
TREE=ast.parse(Path(__file__).with_name('ejecutor-renovado.py').read_text())
MANIFEST=json.loads((FOLDER/'prueba-privada.json').read_text())
EXPECTED=MANIFEST['runtime_attestation']['expected_fingerprint_sha256']
ROOT=FOLDER.parents[1]
sys.path.insert(0,str(ROOT/'automatizacion'))
from scoped_content import Bundle,Part,encode_bundle
TOKEN='local-synthetic-only'
class Blocked(Exception):pass

def require(value,code):
    if not value:raise Blocked(code)

class RuntimeAttestation(unittest.TestCase):
    def setUp(self):
        self.calls=[];self.checks=0;self.probes=0;self.change=lambda body,n:body
        self.state=(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})
        self.reply={'syntheticTest':True,'verifiedInSeparateRequest':True,'id':'SYNTHETIC_ONLY',
            'quote':200,'confirm':201,'allocation':'cancelled','duplicatePrevented':True,'orderCount':1}
        self.env=patch.dict(os.environ,{'PILOT_TOKEN':TOKEN});self.env.start();self.addCleanup(self.env.stop)
        names={'verify_store_runtime','probe_store_runtime','readiness_deadline','run_once_or_verify'}
        self.elapsed=0
        def sleep(seconds):self.elapsed+=seconds
        self.ns=dict(require=require,Blocked=Blocked,re=re,hmac=hmac,json=json,os=os,hashlib=hashlib,
            secrets=secrets,signal=signal,contextmanager=contextlib.contextmanager,
            ReadinessDeadline=type('ReadinessDeadline',(BaseException,),{}),
            time=types.SimpleNamespace(monotonic=lambda:self.elapsed,sleep=sleep),
            artifacts=lambda:(MANIFEST,{}),permission=lambda **kw:None,save=lambda r:None,
            # Store unit fixture. Real Entry signatures are exercised in test-entry-404.py.
            probe_entry=lambda *a:True,
            http=self.http,conclusive_existing_state=lambda *a:self.read_state(),STATE_PROTOCOL='CT_PR396_STATE_V1')
        constants=[n for n in TREE.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and
            t.id.startswith(('ENTRY_','RUNTIME_','RECOVERY_','ORDER_','PRE_','START_')) for t in n.targets)]
        exec(compile(ast.Module(body=constants,type_ignores=[]),'runtime-policy-fixture','exec'),self.ns)
        exec(compile(ast.Module(body=[n for n in TREE.body if isinstance(n,ast.FunctionDef) and n.name in names],type_ignores=[]),'actual-runtime-gate','exec'),self.ns)
        self.report={'installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2}

    def signed(self,nonce,**changes):
        b=dict(protocol='CT_PR396_RUNTIME_V1',nonce=nonce,runtimeSha256=EXPECTED,objectName='messenger-development',
            publicCheckoutEnabled=False,publicDeliveries=0,readOnly=True)
        b.update(changes)
        message=json.dumps([b['protocol'],'response',b['nonce'],b['runtimeSha256'],b['objectName'],
            b['publicCheckoutEnabled'],b['publicDeliveries'],b['readOnly']],separators=(',',':'))
        b['proof']=hmac.new(TOKEN.encode(),('checkout:'+message).encode(),hashlib.sha256).hexdigest()
        return b

    def runtime_check(self):self.checks+=1
    def read_state(self):self.calls.append(('GET','state'));return self.state
    def http(self,path,method='GET',diagnostic=None,runtime_nonce=None,timeout_seconds=75):
        self.assertEqual(path,'/api/compra/admin/prueba')
        self.calls.append((method,'runtime' if runtime_nonce else 'order'))
        if method=='POST':return 200,self.reply
        self.probes+=1
        diagnostic.update(http_status=200,json=True,entry_protocol='CT_PR396_STATE_V1',store_protocol='CT_PR396_STATE_V1')
        return self.change(self.signed(runtime_nonce),self.probes)
    def verify(self):return self.ns['verify_store_runtime'](self.report,self.runtime_check)
    def run_once(self):return self.ns['run_once_or_verify'](self.report,self.runtime_check)
    def no_post(self):
        self.assertNotIn('POST',[x[0]for x in self.calls]);self.assertEqual(self.report['synthetic_post_attempts'],0)
        self.assertEqual(self.report['installation_puts'],2);self.assertEqual(self.report['reversion_puts'],2)

    def test_01_fresh_signed_proof_is_checked_again_even_if_old_report_claims_success(self):
        self.report['store_runtime_identified']=True
        self.change=lambda b,n:(200,b)
        self.verify();self.verify()
        self.assertEqual(self.probes,2);self.assertEqual(self.checks,4)
        self.assertTrue(all(x['runtime_verified']for x in self.report['store_runtime_checks']))
        text=json.dumps(self.report);self.assertNotIn(TOKEN,text);self.assertNotIn('"proof"',text);self.assertNotIn('"nonce"',text)
        self.no_post()

    def test_02_permanent_store_503_never_reaches_state_or_post(self):
        def old(path,method='GET',diagnostic=None,runtime_nonce=None,timeout_seconds=75):
            self.calls.append((method,'runtime'));diagnostic.update(json=True,entry_protocol='CT_PR396_STATE_V1',store_protocol=None,error_code='COMPRA_NO_HABILITADA')
            return 503,{'error':'COMPRA_NO_HABILITADA'}
        self.ns['http']=old
        with self.assertRaisesRegex(Blocked,'STORE_RUNTIME_ADOPTION_TIMEOUT'):self.run_once()
        self.assertGreater(len(self.calls),1);self.assertTrue(all(call==('GET','runtime') for call in self.calls));self.no_post()

    def test_03_replayed_response_for_a_different_nonce_is_rejected(self):
        self.change=lambda b,n:(200,self.signed('0'*64))
        with self.assertRaisesRegex(Blocked,'CHALLENGE_NOT_VERIFIED'):self.run_once()
        self.no_post()

    def test_04_correct_signature_for_a_different_class_or_version_is_rejected(self):
        self.change=lambda b,n:(200,self.signed(b['nonce'],runtimeSha256='f'*64))
        with self.assertRaisesRegex(Blocked,'FINGERPRINT_MISMATCH'):self.run_once()
        self.no_post()

    def test_05_invalid_signature_is_rejected(self):
        self.change=lambda b,n:(200,{**b,'proof':'0'*64})
        with self.assertRaisesRegex(Blocked,'SIGNATURE_NOT_VERIFIED'):self.run_once()
        self.no_post()

    def test_06_unsafe_configuration_or_wrong_object_cannot_satisfy_proof(self):
        for change in ({'readOnly':False},{'publicCheckoutEnabled':True},{'publicDeliveries':1},
                {'publicDeliveries':False},{'objectName':'another-object'},{'protocol':'another-protocol'}):
            self.change=lambda b,n,c=change:(200,self.signed(b['nonce'],**c))
            with self.subTest(change=change),self.assertRaisesRegex(Blocked,'CHALLENGE_NOT_VERIFIED'):self.verify()
        self.no_post()

    def test_07_drift_after_get_stops_before_test_and_before_any_post(self):
        self.change=lambda b,n:(200,b)
        def drift():
            self.checks+=1
            if self.checks==2:raise Blocked('LIVE_RUNTIME_DRIFT')
        self.ns['conclusive_existing_state']=Mock(side_effect=AssertionError('State must not run'))
        with self.assertRaisesRegex(Blocked,'LIVE_RUNTIME_DRIFT'):
            self.ns['run_once_or_verify'](self.report,drift)
        self.ns['conclusive_existing_state'].assert_not_called();self.no_post()

    def test_08_second_proof_failure_blocks_post_after_confirmed_absence(self):
        self.change=lambda b,n:(200,b if n==1 else {**b,'runtimeSha256':'f'*64})
        with self.assertRaisesRegex(Blocked,'FINGERPRINT_MISMATCH'):self.run_once()
        self.assertEqual(self.calls,[('GET','runtime'),('GET','state'),('GET','runtime')]);self.no_post()

    def test_09_two_valid_proofs_preserve_absence_and_single_post_control(self):
        self.change=lambda b,n:(200,b)
        self.assertEqual(self.run_once()['orderCount'],1)
        self.assertEqual(self.calls,[('GET','runtime'),('GET','state'),('GET','runtime'),('POST','order')])
        self.assertEqual(self.report['synthetic_post_attempts'],1)
        with self.assertRaisesRegex(Blocked,'POST_ALREADY_CONSUMED'):self.run_once()
        self.assertEqual([m for m,k in self.calls].count('POST'),1)

    def test_10_completed_receipt_is_reused_after_proof_without_post(self):
        self.change=lambda b,n:(200,b);self.state=(200,self.reply)
        self.assertEqual(self.run_once()['id'],'SYNTHETIC_ONLY')
        self.assertEqual(self.calls,[('GET','runtime'),('GET','state')]);self.no_post()

    def test_11_actual_javascript_do_proof_passes_python_hmac_and_runtime_verifier(self):
        path=os.environ.get('CHECKOUT_RUNTIME_CROSS_FIXTURE')
        self.assertTrue(path,'Run the four new runtime Node tests with CHECKOUT_RUNTIME_CROSS_FIXTURE first')
        actual=json.loads(Path(path).read_text())
        self.ns['secrets']=types.SimpleNamespace(token_hex=lambda n:actual['nonce'])
        self.change=lambda b,n:(200,actual)
        self.verify();self.assertTrue(self.report['store_runtime_checks'][-1]['runtime_verified']);self.no_post()

    def test_12_runtime_transport_scope_is_get_only_on_existing_authenticated_path(self):
        run=Mock(return_value=types.SimpleNamespace(returncode=0,stdout=json.dumps({'status':200,'body':{},'json':True})))
        ns=dict(self.ns,subprocess=types.SimpleNamespace(run=run),STATE_ERROR_CODES=set())
        nodes=[n for n in TREE.body if isinstance(n,ast.FunctionDef) and n.name=='http']
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'actual-runtime-transport','exec'),ns)
        ns['http']('/api/compra/admin/prueba',runtime_nonce='a'*64)
        self.assertEqual(json.loads(run.call_args.kwargs['input'])['runtime_nonce'],'a'*64)
        for args in ({'method':'POST'},{'anonymous':True},{'runtime_nonce':'malformed'}):
            values={'runtime_nonce':'a'*64,**args}
            with self.assertRaisesRegex(Blocked,'RUNTIME_GET_SCOPE_CHANGED'):ns['http']('/api/compra/admin/prueba',**values)
        with self.assertRaises(Blocked):ns['http']('/api/compra/catalogo',runtime_nonce='a'*64)
        self.assertEqual(run.call_count,1)

    def delta_fixture(self):
        compiled=lambda name,b:b.replace(b"import catalog from './generated/catalogo.json' with {type:'json'};",b"import catalog from './catalog.mjs';") if name=='messenger-store.mjs' else b
        replacements={i['module']:compiled(i['module'],(ROOT/'automatizacion'/i['module']).read_bytes()) for i in MANIFEST['modules']}
        parts=[]
        for i in MANIFEST['modules']:
            b=subprocess.check_output(['git','show',MANIFEST['base_commit']+':automatizacion/'+i['module']],cwd=ROOT)
            b=compiled(i['module'],b)
            self.assertEqual(hashlib.sha256(b).hexdigest(),i['before_sha256'])
            self.assertEqual(hashlib.sha256(replacements[i['module']]).hexdigest(),i['candidate_sha256'])
            parts.append(Part(i['module'],i['module'],'application/javascript+module',b))
        parts.append(Part('alex-fixture.mjs','alex-fixture.mjs','application/javascript+module',b'export default "UNCHANGED_SYNTHETIC_ALEX";'))
        ns=dict(self.ns,Bundle=Bundle,replace=replace,gzip=gzip,encode_bundle=encode_bundle,
            digest=lambda b:hashlib.sha256(b).hexdigest(),artifacts=lambda:(MANIFEST,replacements))
        nodes=[n for n in TREE.body if isinstance(n,ast.FunctionDef) and n.name=='candidate']
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'actual-three-module-delta','exec'),ns)
        return ns,Bundle('worker.mjs',tuple(parts)),compiled

    def test_13_three_module_delta_preserves_alex_and_patch_reversal_is_exact(self):
        ns,before,compiled=self.delta_fixture();after=ns['candidate'](before)
        self.assertEqual({a.name for a,b in zip(after.parts,before.parts)if a.body!=b.body},
            {'checkout-entry.mjs','checkout-store.mjs','messenger-store.mjs'})
        self.assertEqual(after.parts[-1],before.parts[-1])
        patch_file=FOLDER/'prueba-privada.patch'
        self.assertEqual(hashlib.sha256(patch_file.read_bytes()).hexdigest(),MANIFEST['patch_sha256'])
        with tempfile.TemporaryDirectory() as temp:
            temp=Path(temp);(temp/'automatizacion').mkdir()
            for i in MANIFEST['modules']:(temp/'automatizacion'/i['module']).write_bytes((ROOT/'automatizacion'/i['module']).read_bytes())
            subprocess.run(['git','apply','--reverse',str(patch_file)],cwd=temp,check=True,capture_output=True)
            for i in MANIFEST['modules']:
                self.assertEqual(hashlib.sha256(compiled(i['module'],(temp/'automatizacion'/i['module']).read_bytes())).hexdigest(),i['before_sha256'])
            subprocess.run(['git','apply',str(patch_file)],cwd=temp,check=True,capture_output=True)
            for i in MANIFEST['modules']:
                self.assertEqual(hashlib.sha256(compiled(i['module'],(temp/'automatizacion'/i['module']).read_bytes())).hexdigest(),i['candidate_sha256'])

    def test_14_new_delta_rejects_changed_base_and_payload_over_free_limit(self):
        ns,before,_=self.delta_fixture()
        changed=Bundle(before.entrypoint,(replace(before.parts[0],body=b'UNKNOWN_CONCURRENT_CHANGE'),*before.parts[1:]))
        with self.assertRaisesRegex(Blocked,'LIVE_MODULE_IDENTITY_MISMATCH'):ns['candidate'](changed)
        oversized=Bundle(before.entrypoint,(*before.parts,Part('synthetic-random.bin','synthetic-random.bin','application/octet-stream',os.urandom(3_000_000))))
        with self.assertRaisesRegex(Blocked,'CHECKOUT_FREE_BUNDLE_LIMIT'):ns['candidate'](oversized)

if __name__=='__main__':unittest.main()
