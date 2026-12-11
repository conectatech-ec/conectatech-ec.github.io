from pathlib import Path
import importlib.util,sys,types,json,unittest
from unittest.mock import patch
sdk=types.ModuleType('scoped_content');sdk.CFClient=lambda *a:None;sdk.NoRedirect=object;sdk.same_json=lambda a,b:a==b;sys.modules['scoped_content']=sdk
spec=importlib.util.spec_from_file_location('metadata',Path(__file__).with_name('leer-metadatos-proveedor.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
ACCOUNT='a'*32;TOKEN='SYNTHETIC_SECRET_NOT_TO_EXPORT';NAMESPACE='b'*32;VERSION='c'*32
class Response:
 status=200
 def __enter__(self):return self
 def __exit__(self,*a):pass
 def read(self,n):return b'{"success":true,"result":[]}'
class Opener:
 def __init__(self):self.requests=[]
 def open(self,req,timeout):self.requests.append(req);return Response()
class Checks(unittest.TestCase):
 def test_only_two_literal_metadata_endpoints_get_without_body(self):
  o=Opener();c=m.MetadataReader(ACCOUNT,TOKEN,o)
  c.read('namespace_registry');c.read('deployments')
  self.assertEqual(len(o.requests),2)
  self.assertTrue(all(r.get_method()=='GET' and r.data is None and r.full_url.startswith('https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT+'/')for r in o.requests))
  with self.assertRaises(m.MetadataBlocked):c.read('change_binding')
  self.assertEqual(len(o.requests),2)
 def test_constructor_rejects_other_accounts_and_empty_credentials(self):
  for account,token in [('other',TOKEN),(ACCOUNT,'')]:
   with self.assertRaises(m.MetadataBlocked):m.MetadataReader(account,token,Opener())
 def fixture(self,script=m.WORKER):
  settings={'bindings':[{'name':'MESSENGER_TEST_INBOX','type':'durable_object_namespace','namespace_id':NAMESPACE,'secret_value':TOKEN}]}
  namespaces=[{'id':'d'*32,'class':'UNRELATED_PRIVATE_CLASS','script':'UNRELATED_PRIVATE_SCRIPT'},{'id':NAMESPACE,'class':'MessengerTestInbox','script':script,'use_sqlite':True}]
  deployments={'deployments':[{'created_on':'2026-12-10T18:00:00Z','versions':[{'version_id':VERSION,'percentage':100}],'metadata':TOKEN}]}
  return settings,namespaces,deployments
 def test_actual_provider_target_and_only_sanitized_output(self):
  r=m.safe_result(*self.fixture());self.assertTrue(r['provider_namespace_target_verified']);self.assertTrue(r['single_full_traffic_version']);self.assertFalse(r['store_runtime_identified'])
  text=json.dumps(r)
  for private in [TOKEN,NAMESPACE,VERSION,'UNRELATED_PRIVATE_SCRIPT','UNRELATED_PRIVATE_CLASS']:self.assertNotIn(private,text)
 def test_destination_mismatch_detected_without_exposing_name(self):
  r=m.safe_result(*self.fixture('OTHER_PRIVATE_WORKER'));self.assertFalse(r['provider_namespace_target_verified']);self.assertFalse(r['provider_script_matches_expected_worker']);self.assertNotIn('OTHER_PRIVATE_WORKER',json.dumps(r))
 def test_provider_absence_and_malformed_versions_never_mean_empty_storage(self):
  a,b,c=self.fixture()
  with self.assertRaisesRegex(m.MetadataBlocked,'BOUND_NAMESPACE_NOT_RETURNED'):m.safe_result(a,[],c)
  c['deployments'][0]['versions'][0]['percentage']=True
  with self.assertRaisesRegex(m.MetadataBlocked,'VERSIONS_INVALID'):m.safe_result(a,b,c)
if __name__=='__main__':unittest.main()
