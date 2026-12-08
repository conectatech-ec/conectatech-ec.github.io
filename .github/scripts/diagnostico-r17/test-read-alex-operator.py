import importlib.util, json, os, types, unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent
ORIGINAL=Path(os.environ.get('CT_ALEX_ORIGINAL_DIR',ROOT/'original'))
spec=importlib.util.spec_from_file_location('operator_probe',ROOT/'read-alex-operator.py');probe=importlib.util.module_from_spec(spec);spec.loader.exec_module(probe)
WORKER=b"""
export default {async fetch(req,env){
if(path==='/alex/chat'&&req.method==='POST'){
 return env.MESSENGER_TEST_INBOX.get(env.MESSENGER_TEST_INBOX.idFromName('alex-demo-'+b.session_id)).fetch('https://inbox/alex/chat',{method:'POST',body:JSON.stringify(b)});
}
if(path==='/alex/collaborators'&&req.method==='GET')return null;
}};
"""
STORE=b"""
if(path==='/alex/chat'&&req.method==='POST'){
 if(!box.name.startsWith('alex-demo-'))return null;
 const source=refreshAlexCatalog(baseline,fetch,Date.now(),{sharedHub:box.env.LIVE_DATA==='true'});
 const result=generateAlex(input,source,memory,b.catalog_only===true?{...box.env,AI:null}:box.env);
 return json({outbound_enabled:false});
}
 return null;
"""

class API:
    def __init__(self):
        names=['central-source.mjs','worker.mjs','shared-hub.mjs','alex-catalog.mjs','alex-store.mjs','alex.mjs','messenger-store.mjs','observer-auth.mjs','checkout-entry.mjs']
        bodies={name:b'original fixture' for name in names};bodies['worker.mjs']=WORKER;bodies['alex-store.mjs']=STORE
        self.bundle=types.SimpleNamespace(entrypoint='worker.mjs',parts=[types.SimpleNamespace(name=n,body=bodies[n]) for n in names])
        self.settings={'bindings':[{'name':'LIVE_DATA','type':'plain_text','text':'true'},{'name':'FREE_TIER_VERIFIED','type':'plain_text','text':'true'},{'name':'PRIVATE_SECRET','type':'secret_text','text':'MUST_NOT_RECORD'}]}
        self.calls=0
    def get_settings(self):self.calls+=1;return self.settings
    def get_bundle(self):self.calls+=1;return self.bundle
    def fixture_pins(self):return {p.name:{probe.sha(p.body)} for p in self.bundle.parts if p.name in probe.ROUTE_PINS}

class FakeCF:
    def __init__(self,*args,**kwargs):self.calls=[]
    def request(self,path,method='GET',data=None,content_type=None):self.calls.append((path,method));return b'{}',{}

def operator_result():
    quotes=[]
    for sku,(cash,card) in probe.TARGETS.items():
        for kind,price in [('cash',cash),('card',card)]:quotes.append({'sku':sku,'kind':kind,'price_centavos':price,'source_sha256':probe.SOURCE,'inventory_cut_date':'2026-12-08','quote_current':True,'generative':False,'outbound_enabled':False})
    return {'ok':True,'requests_attempted':2,'internal_conversation_turns_confirmed':2,'isolated_sessions_created':1,'quotes':quotes,'error':None,'observed':None,'worker_puts':0,'inventory_publications':0,'order_writes':0,'outbound_messages':0,'Factory_invocations':0,'operator_memory_written':True,'private_bodies_recorded':False}

class Tests(unittest.TestCase):
    def test_sdk_original_bytes(self):self.assertTrue(hasattr(probe.load_sdk(ORIGINAL),'CFClient'))
    def test_cf_gets_only(self):
        c=probe.readonly_client(types.SimpleNamespace(CFClient=FakeCF),'x','y')
        for suffix in ['/settings','/content/v2']:c.request(probe.WORKER_SCRIPT+suffix)
        self.assertEqual(len(c.calls),2)
        for method in ['POST','PUT','PATCH','DELETE']:
            with self.assertRaises(probe.ProbeError):c.request(probe.WORKER_SCRIPT+'/content',method=method)
        with self.assertRaises(probe.ProbeError):c.put_bundle(None)
        with self.assertRaises(probe.ProbeError):c.request('/workers/scripts/other/settings')
        self.assertEqual(len(c.calls),2)
    def test_capture_gives_sha256_and_git_blob(self):
        api=API();r=probe.capture(api,api.fixture_pins());self.assertIsNone(r['preflight_error']);self.assertEqual(len(r['git_blob_sha1']['worker.mjs']),40)
        self.assertEqual(r['git_blob_sha1']['worker.mjs'],probe.git_blob(WORKER));self.assertNotIn('MUST_NOT_RECORD',json.dumps(r))
    def test_unknown_pin_blocks_but_preserves_hashes(self):
        r=probe.capture(API());self.assertEqual(r['preflight_error'],'PUBLIC_ROUTE_PIN_MISMATCH');self.assertIn('worker.mjs',r['modules']);self.assertIn('worker.mjs',r['git_blob_sha1'])
    def test_unsafe_flags_block_but_preserve_hashes(self):
        api=API();api.settings['bindings'][0]['text']='false';r=probe.capture(api,api.fixture_pins());self.assertEqual(r['preflight_error'],'LIVE_FREE_CATALOG_REQUIRED');self.assertIn('worker.mjs',r['modules'])
    def test_unexpected_plaintext_flag_value_is_not_recorded(self):
        api=API();api.settings['bindings'].append({'name':'ALEX_ENABLED','type':'plain_text','text':'SYNTHETIC_PRIVATE_SECRET'})
        r=probe.capture(api,api.fixture_pins());self.assertNotIn('SYNTHETIC_PRIVATE_SECRET',json.dumps(r));self.assertEqual(r['flags']['ALEX_ENABLED'],'UNEXPECTED_VALUE_NOT_RECORDED')
    def test_missing_module_preserves_captured_hashes(self):
        api=API();api.bundle.parts.pop();r=probe.capture(api,api.fixture_pins());self.assertEqual(r['preflight_error'],'ALEX_RUNTIME_MODULES_REQUIRED');self.assertIn('worker.mjs',r['modules'])
    def test_false_namespace_cannot_pass_guard(self):
        api=API();next(p for p in api.bundle.parts if p.name=='worker.mjs').body=WORKER.replace(b"'alex-demo-'+b.session_id",b"'messenger-development'")
        r=probe.capture(api,api.fixture_pins());self.assertEqual(r['preflight_error'],'ORIGINAL_OPERATOR_NAMESPACE_ROUTE_REQUIRED')
    def test_catalog_only_cannot_enable_ai(self):
        api=API();next(p for p in api.bundle.parts if p.name=='alex-store.mjs').body=STORE.replace(b'AI:null',b'AI:box.env.AI')
        r=probe.capture(api,api.fixture_pins());self.assertEqual(r['preflight_error'],'ORIGINAL_OPERATOR_CATALOG_ROUTE_REQUIRED')
    def test_route_guard_failure_produces_evidence_without_simulator_calls(self):
        api=API();calls=[]
        r=probe.inspect(api,'unused',state_reader=lambda:'fixed',probe_reader=lambda _:calls.append('NOT_ALLOWED'))
        self.assertFalse(r['ok']);self.assertEqual(calls,[]);self.assertIn('worker.mjs',r['modules_git_blob_sha1']);self.assertTrue(r['runtime_stable']);self.assertEqual(api.calls,4)
    def test_success_is_two_turns_not_zero_writes(self):
        api=API();r=probe.inspect(api,'unused',state_reader=lambda:'fixed',probe_reader=lambda _:operator_result(),expected_pins=api.fixture_pins())
        self.assertTrue(r['ok']);self.assertTrue(r['operator']['operator_memory_written']);self.assertEqual(r['operator']['internal_conversation_turns_confirmed'],2);self.assertEqual(r['order_writes'],0)
    def test_runtime_change_is_recorded(self):
        api=API()
        def change(_):api.settings['changed']=True;return operator_result()
        r=probe.inspect(api,'unused',state_reader=lambda:'fixed',probe_reader=change,expected_pins=api.fixture_pins());self.assertFalse(r['ok']);self.assertEqual(r['error'],'RUNTIME_CHANGED_DURING_PROBE');self.assertIn('worker.mjs',r['modules_git_blob_sha1'])
    def test_source_change_is_recorded(self):
        api=API();states=iter(['before','after']);r=probe.inspect(api,'unused',state_reader=lambda:next(states),probe_reader=lambda _:operator_result(),expected_pins=api.fixture_pins());self.assertEqual(r['error'],'SOURCE_CHANGED_DURING_PROBE')
    def test_operator_output_requires_exact_two_unique_quotes(self):
        response=operator_result()
        def runner(*args,**kwargs):return types.SimpleNamespace(returncode=0,stdout=json.dumps(response))
        self.assertTrue(probe.operator_probe(ORIGINAL/'central-http.mjs',runner)['ok'])
        response['quotes'][1]=response['quotes'][0]
        with self.assertRaisesRegex(probe.ProbeError,'PRIVATE_PROBE_DUPLICATE_TARGET'):probe.operator_probe(ORIGINAL/'central-http.mjs',runner)
    def test_operator_output_cannot_add_private_field(self):
        response=operator_result();response['private_secret']='MUST_NOT_RECORD'
        def runner(*args,**kwargs):return types.SimpleNamespace(returncode=0,stdout=json.dumps(response))
        with self.assertRaisesRegex(probe.ProbeError,'PRIVATE_PROBE_FIELDS_INVALID'):probe.operator_probe(ORIGINAL/'central-http.mjs',runner)
    def test_operator_failure_is_reported_without_retry(self):
        api=API();response=operator_result();response.update(ok=False,error='SIMULATOR_SOURCE_NOT_CURRENT',requests_attempted=1,internal_conversation_turns_confirmed=1,quotes=[])
        count=[]
        def blocked(_):count.append(1);return response
        r=probe.inspect(api,'unused',state_reader=lambda:'fixed',probe_reader=blocked,expected_pins=api.fixture_pins());self.assertFalse(r['ok']);self.assertEqual(count,[1]);self.assertEqual(r['error'],'SIMULATOR_SOURCE_NOT_CURRENT');self.assertIn('worker.mjs',r['modules_sha256'])

if __name__=='__main__':unittest.main()
