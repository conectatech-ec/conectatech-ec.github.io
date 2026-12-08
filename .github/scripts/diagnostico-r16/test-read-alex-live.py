import copy, importlib.util, json, os, types, unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent
ORIGINAL=Path(os.environ.get('CT_ALEX_ORIGINAL_DIR',ROOT/'original'))
spec=importlib.util.spec_from_file_location('probe',ROOT/'read-alex-live.py');probe=importlib.util.module_from_spec(spec);spec.loader.exec_module(probe)

WORKER_FIXTURE=b"""
if(req.method==='GET' && /^\\/banners\\/[A-Z0-9]+$/.test(path)) {
 const source=await refreshAlexCatalog(undefined,fetch,now,{input:sku,focus:[sku],sharedHub:true});
 const result=answer(sku,'opciones de compra',now,source);
 const product=source.productos.find(p=>p.sku===result.sku);
 html=renderValidatedBanner(result,product.public_name,source,now);
 return new Response(html,{});
}
if(req.method==='POST' && path==='/chat') {}
"""

class API:
    def __init__(self):
        self.calls=0
        names=['worker.mjs','shared-hub.mjs','alex-catalog.mjs','alex-store.mjs','banner.mjs','commerce.mjs']
        texts={n:b'original' for n in names}
        texts['worker.mjs']=WORKER_FIXTURE
        texts['alex-catalog.mjs']=b'function readSharedHub(){}'
        texts['alex-store.mjs']=b'function refreshAlexCatalog(){}'
        self.bundle=types.SimpleNamespace(entrypoint='worker.mjs',parts=[types.SimpleNamespace(name=n,body=texts[n]) for n in names])
        self.settings={'bindings':[{'name':'LIVE_DATA','type':'plain_text','text':'true'},{'name':'FREE_TIER_VERIFIED','type':'plain_text','text':'true'},{'name':'PRIVATE_SECRET','type':'secret_text','text':'MUST_NOT_RECORD'}]}
    def get_settings(self):self.calls+=1;return self.settings
    def get_bundle(self):self.calls+=1;return self.bundle

class FakeCF:
    def __init__(self,*args,**kwargs):self.calls=[]
    def request(self,path,method='GET',data=None,content_type=None):self.calls.append((path,method));return b'{}',{}

def quote(sku,path):return {'sku':sku,'quote_verified':True}

class Tests(unittest.TestCase):
    def test_original_sdk_integrity(self):self.assertTrue(hasattr(probe.load_sdk(ORIGINAL),'CFClient'))
    def test_read_only_cf_two_get_paths(self):
        client=probe.readonly_client(types.SimpleNamespace(CFClient=FakeCF),'x','y')
        for path in [probe.WORKER_SCRIPT+'/settings',probe.WORKER_SCRIPT+'/content/v2']:client.request(path)
        self.assertEqual(len(client.calls),2)
    def test_read_only_cf_mutations_denied(self):
        client=probe.readonly_client(types.SimpleNamespace(CFClient=FakeCF),'x','y')
        for method in ['POST','PUT','DELETE','PATCH']:
            with self.assertRaisesRegex(probe.ProbeError,'CF_READ_ONLY_SCOPE_DENIED'):client.request(probe.WORKER_SCRIPT+'/content',method=method)
        with self.assertRaisesRegex(probe.ProbeError,'CF_READ_ONLY_SCOPE_DENIED'):client.put_bundle(None)
        self.assertEqual(client.calls,[])
    def test_other_cf_script_denied(self):
        client=probe.readonly_client(types.SimpleNamespace(CFClient=FakeCF),'x','y')
        with self.assertRaises(probe.ProbeError):client.request('/workers/scripts/another/settings')
        with self.assertRaises(probe.ProbeError):client.request(probe.WORKER_SCRIPT+'/settings',data=b'{}')
        self.assertEqual(client.calls,[])
    def test_capture_sanitizes_secrets(self):
        out=probe.capture(API());self.assertNotIn('MUST_NOT_RECORD',json.dumps(out));self.assertNotIn('PRIVATE_SECRET',out['flags'])
    def test_live_data_required(self):
        api=API();api.settings['bindings'][0]['text']='false'
        with self.assertRaisesRegex(probe.ProbeError,'LIVE_FREE_CATALOG_REQUIRED'):probe.capture(api)
    def test_missing_module_fails(self):
        api=API();api.bundle.parts.pop()
        with self.assertRaisesRegex(probe.ProbeError,'ALEX_RUNTIME_MODULES_REQUIRED'):probe.capture(api)
    def test_duplicate_module_fails(self):
        api=API();api.bundle.parts.append(api.bundle.parts[0])
        with self.assertRaisesRegex(probe.ProbeError,'RUNTIME_MODULE_DUPLICATE'):probe.capture(api)
    def test_wrong_route_fails(self):
        api=API();api.bundle.parts[0].body=b'wrong'
        with self.assertRaisesRegex(probe.ProbeError,'EXPECTED_READ_ONLY_BANNER_ROUTE_REQUIRED'):probe.capture(api)
    def test_names_elsewhere_do_not_authorize_wrong_source(self):
        api=API();api.bundle.parts[0].body=api.bundle.parts[0].body.replace(b'focus:[sku],sharedHub:true',b'focus:[sku],sharedHub:false')+b'\n// refreshAlexCatalog sharedHub:true renderValidatedBanner'
        with self.assertRaisesRegex(probe.ProbeError,'EXPECTED_READ_ONLY_BANNER_ROUTE_REQUIRED'):probe.capture(api)
    def test_current_stable_read(self):
        out=probe.inspect(API(),'unused',state_reader=lambda:'fixed',quote_reader=quote)
        self.assertEqual(len(out['quotes']),2);self.assertEqual(out['worker_puts'],0);self.assertFalse(out['private_bodies_recorded'])
    def test_quote_failure_preserves_sanitized_runtime_evidence(self):
        api=API()
        def failed(sku,path):raise probe.ProbeError('BANNER_HTTP_409')
        out=probe.inspect(api,'unused',state_reader=lambda:'fixed',quote_reader=failed)
        self.assertFalse(out['ok']);self.assertEqual(out['error'],'BANNER_HTTP_409');self.assertEqual(out['quotes'],[])
        self.assertIn('shared-hub.mjs',out['modules_sha256']);self.assertTrue(out['runtime_stable']);self.assertEqual(api.calls,4)
    def test_source_change_fails(self):
        states=iter(['before','after'])
        with self.assertRaisesRegex(probe.ProbeError,'SOURCE_CHANGED_DURING_PROBE'):probe.inspect(API(),'unused',state_reader=lambda:next(states),quote_reader=quote)
    def test_runtime_change_fails(self):
        api=API()
        def changed(sku,path):
            api.settings['changed']=True
            return quote(sku,path)
        with self.assertRaisesRegex(probe.ProbeError,'RUNTIME_CHANGED_DURING_PROBE'):probe.inspect(api,'unused',state_reader=lambda:'fixed',quote_reader=changed)
    def test_error_does_not_record_raw_child_output(self):
        def runner(*args,**kwargs):return types.SimpleNamespace(returncode=1,stdout=json.dumps({'ok':False,'error':'PRIVATE_VALUE:must_not_log'}))
        with self.assertRaisesRegex(probe.ProbeError,'PRIVATE_PROBE_FAILED'):probe.quote('TELF014',ORIGINAL/'central-http.mjs',runner)

if __name__=='__main__':unittest.main()
