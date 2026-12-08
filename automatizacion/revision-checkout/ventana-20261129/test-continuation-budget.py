"""Only renewed cumulative budgets; does not repeat GET-readiness suites."""
import ast,json,os,tempfile,unittest,hashlib
from pathlib import Path
class ContinuationBudgets(unittest.TestCase):
 def setUp(self):
  tree=ast.parse(Path(__file__).with_name('ejecutor-renovado.py').read_text());names={'initial','require','digest','load','verify_prior_receipt','claim_continuation_put','run_once_or_verify'}
  self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.calls=[]
  self.ns={'Path':Path,'json':json,'hashlib':hashlib,'os':os,'ROOT':Path(self.temp.name),'APPROVED_COMMIT':'synthetic-artifact','PATCH_SHA':'synthetic-patch','Blocked':RuntimeError,'save':lambda r:None,'permission':lambda:None}
  exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names],type_ignores=[]),'cumulative-budget-only','exec'),self.ns)
  self.report=self.ns['initial']()
 def test_01_historical_counters_are_carried_forward(self):
  r=self.report;self.assertEqual([r[x]for x in ['installation_puts','synthetic_post_attempts','reversion_puts']],[1,0,1]);self.assertEqual(r['cumulative_maximums'],{'installation_puts':2,'reversion_puts':2,'synthetic_post_attempts':1});self.assertEqual(r['previous_attempt_run'],'46487571615')
 def test_02_only_one_additional_installation_can_be_claimed(self):
  f=self.ns['claim_continuation_put'];f(self.report,'installation_puts');self.assertEqual(self.report['installation_puts'],2)
  with self.assertRaises(RuntimeError):f(self.report,'installation_puts')
  self.assertEqual(self.report['installation_puts'],2)
 def test_03_reset_historical_counter_is_rejected(self):
  self.report['installation_puts']=0
  with self.assertRaises(RuntimeError):self.ns['claim_continuation_put'](self.report,'installation_puts')
 def test_04_recovery_requires_this_installation_and_cannot_repeat(self):
  f=self.ns['claim_continuation_put']
  with self.assertRaises(RuntimeError):f(self.report,'reversion_puts')
  f(self.report,'installation_puts');f(self.report,'reversion_puts');self.assertEqual(self.report['reversion_puts'],2)
  with self.assertRaises(RuntimeError):f(self.report,'reversion_puts')
  self.assertEqual(self.report['reversion_puts'],2)
 def test_05_original_receipt_hash_and_counters_are_required(self):
  folder=Path(__file__).resolve().parents[1];source=folder/'resultado-46487571615.json'
  if not source.exists():source=folder/'previous-receipt.json'
  raw=source.read_bytes();p=self.ns['ROOT']/'automatizacion/revision-checkout/resultado-46487571615.json';p.parent.mkdir(parents=True);p.write_bytes(raw);self.ns['verify_prior_receipt']()
  bad=json.loads(raw);bad['installation_puts']=0;p.write_text(json.dumps(bad))
  with self.assertRaises(RuntimeError):self.ns['verify_prior_receipt']()
 def test_06_remaining_post_budget_stays_one_for_the_whole_history(self):
  self.ns['conclusive_existing_state']=lambda *a:(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})
  def http(path,method):
   self.calls.append((path,method));return 200,{'syntheticTest':True,'quote':200,'confirm':201,'allocation':'cancelled','duplicatePrevented':True,'orderCount':1}
  self.ns['http']=http;f=self.ns['run_once_or_verify'];f(self.report,lambda:None)
  with self.assertRaises(RuntimeError):f(self.report,lambda:None)
  self.assertEqual([x[1]for x in self.calls],['POST']);self.assertEqual(self.report['synthetic_post_attempts'],1);self.assertEqual(self.report['continuation_synthetic_post_attempts'],1)
if __name__=='__main__':unittest.main()
