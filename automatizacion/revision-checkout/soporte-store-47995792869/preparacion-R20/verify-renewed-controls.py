from pathlib import Path
import ast,json,hashlib,hmac,re,secrets,types,unittest,os
local=os.environ.get('CT_PR396_PREPARATION_DIR');r=Path(local) if local else Path(__file__).resolve().parents[3]
execpath=r/'executor-final.py' if local else r/'revision-checkout/ventana-20261129/ejecutor-renovado.py'
manifestpath=r/'candidate-manifest.json' if local else r/'revision-checkout/prueba-privada.json'
proofpath=Path(os.environ.get('CHECKOUT_RUNTIME_RENEWED_FIXTURE','/tmp/pr396-renewed-runtime-proof.json'))
tree=ast.parse(execpath.read_text());manifest=json.loads(manifestpath.read_text());fixture=json.loads(proofpath.read_text())
class Blocked(Exception):pass
def require(ok,code):
 if not ok:raise Blocked(code)
ns=dict(dict=dict,os=types.SimpleNamespace(environ={'PILOT_TOKEN':'local-synthetic-only'}),Blocked=Blocked,require=require,json=json,hmac=hmac,hashlib=hashlib,re=re,secrets=types.SimpleNamespace(token_hex=lambda n:fixture['nonce']),save=lambda report:None,artifacts=lambda:(manifest,{}),permission=lambda *args:None)
names={'initial','claim_continuation_put','verify_store_runtime'};nodes=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in names]
ns.update(APPROVED_COMMIT='LOCAL_NO_DEPLOYMENT',PATCH_SHA=manifest['patch_sha256'],STATE_PROTOCOL='CT_PR396_STATE_V1')
ns['os'].environ['GITHUB_RUN_ID']='LOCAL_NO_DEPLOYMENT'
exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-prepared-controls>','exec'),ns)
class NewPreparationChecks(unittest.TestCase):
 def test_carry_forward_two_zero_two(self):
  p=ns['initial']();self.assertEqual((p['installation_puts'],p['synthetic_post_attempts'],p['reversion_puts']),(2,0,2));self.assertEqual(p['cumulative_maximums'],{'installation_puts':3,'reversion_puts':3,'synthetic_post_attempts':1})
 def test_one_additional_install_and_reversion_no_reset(self):
  p=ns['initial']();ns['claim_continuation_put'](p,'installation_puts');ns['claim_continuation_put'](p,'reversion_puts');self.assertEqual((p['installation_puts'],p['reversion_puts']),(3,3))
  for kind in ('installation_puts','reversion_puts'):
   with self.assertRaises(Blocked):ns['claim_continuation_put'](p,kind)
 def test_historical_budget_cannot_be_reset_or_recovery_precede_install(self):
  p=ns['initial']()
  with self.assertRaisesRegex(Blocked,'NO_CONTINUATION_INSTALLATION'):ns['claim_continuation_put'](p,'reversion_puts')
  p['installation_puts']=1
  with self.assertRaisesRegex(Blocked,'BUDGET_EXHAUSTED_OR_RESET'):ns['claim_continuation_put'](p,'installation_puts')
 def test_renewed_javascript_fingerprint_and_hmac_match_actual_python_verifier(self):
  calls=[]
  def http(path,method='GET',diagnostic=None,runtime_nonce=None):
   calls.append(method);diagnostic.update(json=True,entry_protocol='CT_PR396_STATE_V1',store_protocol='CT_PR396_STATE_V1');return 200,fixture
  ns['http']=http;p={};ns['verify_store_runtime'](p,lambda:None)
  self.assertTrue(p['store_runtime_checks'][0]['runtime_verified']);self.assertEqual(calls,['GET'])
 def test_reader_change_is_only_projection_negative_guard_and_exclusion_survives(self):
  hubpath=r/'artifacts/automatizacion/shared-hub.mjs' if local else r/'shared-hub.mjs'
  after=hubpath.read_text().replace("import attestations from './central/source-attestations.json' with {type:'json'};","import attestations from './source-attestations.mjs';")
  marker='!Number.isSafeInteger(q.stock)||![';self.assertEqual(after.count(marker),1);before=after.replace(marker,'!Number.isSafeInteger(q.stock)||q.stock<0||![');self.assertEqual(hashlib.sha256(before.encode()).hexdigest(),'10ebe491335d008fec039e43b1ce7547d9ed45c69f2b6230b92ff8125b7018a9');self.assertEqual(after,before.replace('||q.stock<0',''));self.assertIn("row.stock<0)reasons.push('SHARED_STOCK_INVALID')",after)
  receiptpath=r/'compatibility-48466728465.json' if local else r/'revision-checkout/resultado-compatibilidad-48466728465.json';receipt=json.loads(receiptpath.read_text());self.assertEqual(receipt['effective_source_before']['error'],'SHARED_HUB_ATTESTATION_PRODUCT');self.assertEqual(receipt['effective_source']['negative_stock_blocked_skus'],['TELF001']);self.assertTrue(receipt['effective_source']['negative_stock_skus_excluded']);self.assertEqual(hashlib.sha256(after.encode()).hexdigest(),receipt['reader_candidate_sha256'])
if __name__=='__main__':unittest.main()
