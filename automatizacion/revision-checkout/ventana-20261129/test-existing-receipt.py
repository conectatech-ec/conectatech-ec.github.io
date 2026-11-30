"""Only the new pre-creation control; no remote calls or historical suites."""
import ast,unittest
from pathlib import Path

class ExistingReceiptControl(unittest.TestCase):
 def setUp(self):
  code=ast.parse(Path(__file__).with_name('ejecutor-renovado.py').read_text())
  nodes=[x for x in code.body if isinstance(x,ast.FunctionDef) and x.name in {'run_once_or_verify','conclusive_existing_state'}]
  self.calls=[];self.replies=[];self.waits=[];self.runtime_checks=0
  def require(value,code):
   if not value:raise RuntimeError(code)
  def http(path,method='GET',diagnostic=None):
   self.calls.append((path,method));reply=self.replies.pop(0)
   status,body=reply[:2]
   if diagnostic is not None:
    diagnostic.update(http_status=status,json=True,entry_protocol='CT_PR396_STATE_V1',store_protocol='CT_PR396_STATE_V1')
    if len(reply)>2:diagnostic.update(reply[2])
   return status,body
  import types
  ns={'require':require,'http':http,'save':lambda report:None,'permission':lambda:None,'Blocked':RuntimeError,
      'time':types.SimpleNamespace(sleep=self.waits.append,monotonic=lambda:0),
      'STATE_PROTOCOL':'CT_PR396_STATE_V1','STATE_GET_ATTEMPTS':6,'STATE_GET_DELAY_SECONDS':2,'STATE_GET_BUDGET_SECONDS':60}
  exec(compile(ast.Module(body=nodes,type_ignores=[]),'new-receipt-control','exec'),ns)
  self.run_once=lambda report:ns['run_once_or_verify'](report,self.runtime_check)
  self.ns=ns;self.report={'synthetic_post_attempts':0}
  self.receipt={'syntheticTest':True,'verifiedInSeparateRequest':True,'id':'SYNTHETIC-ONLY',
   'allocation':'cancelled','duplicatePrevented':True,'orderCount':1}
 def runtime_check(self):self.runtime_checks+=1
 def test_completed_existing_order_is_reused_without_post(self):
  self.replies=[(200,self.receipt)]
  self.assertEqual(self.run_once(self.report)['id'],'SYNTHETIC-ONLY')
  self.assertEqual([x[1]for x in self.calls],['GET']);self.assertEqual(self.report['synthetic_post_attempts'],0)
 def test_absent_order_allows_exactly_one_post(self):
  self.replies=[(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'}),(200,{**self.receipt,'quote':200,'confirm':201})]
  self.run_once(self.report)
  self.assertEqual([x[1]for x in self.calls],['GET','POST']);self.assertEqual(self.report['synthetic_post_attempts'],1)
 def test_ambiguous_pending_or_unauthorized_state_never_creates(self):
  for status,body in [(503,{'syntheticTest':True,'error':'CIERRE_PRUEBA_PENDIENTE'}),(401,{'error':'Unauthorized'}),(200,{**self.receipt,'orderCount':2})]:
   self.calls.clear();self.replies=[(status,body)]
   with self.assertRaises(RuntimeError):self.run_once(self.report)
   self.assertEqual([x[1]for x in self.calls],['GET']);self.assertEqual(self.report['synthetic_post_attempts'],0)
 def test_consumed_failed_attempt_cannot_chain_another_post(self):
  absent=(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})
  self.replies=[absent,(409,{'syntheticTest':True,'error':'PRUEBA_PRIVADA_YA_CONSUMIDA'})]
  with self.assertRaises(RuntimeError):self.run_once(self.report)
  self.replies=[absent]
  with self.assertRaises(RuntimeError):self.run_once(self.report)
  self.assertEqual([x[1]for x in self.calls],['GET','POST','GET'])

 def test_stale_edge_then_stale_store_then_identified_absence_allows_one_post(self):
  self.replies=[(404,{'error':'Not found'},{'entry_protocol':None,'store_protocol':None}),
      (404,{'error':'Not found'},{'store_protocol':None}),
      (503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'}),
      (200,{**self.receipt,'quote':200,'confirm':201})]
  self.run_once(self.report)
  self.assertEqual([x[1]for x in self.calls],['GET','GET','GET','POST'])
  self.assertEqual(self.waits,[2,2]);self.assertEqual(self.report['synthetic_post_attempts'],1)
  self.assertEqual(len(self.report['precreation_get_checks']),3)
  self.assertGreaterEqual(self.runtime_checks,7)

 def test_persistent_404_is_bounded_recorded_and_never_becomes_absence(self):
  self.replies=[(404,{'error':'Not found'},{'entry_protocol':None,'store_protocol':None})]*6
  with self.assertRaisesRegex(RuntimeError,'ROUTE_NOT_READY'):self.run_once(self.report)
  self.assertEqual([x[1]for x in self.calls],['GET']*6);self.assertEqual(self.waits,[2]*5)
  self.assertEqual(self.report['synthetic_post_attempts'],0)
  self.assertEqual([x['http_status']for x in self.report['precreation_get_checks']],[404]*6)

 def test_valid_absence_from_unidentified_runtime_does_not_allow_post(self):
  self.replies=[(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'},{'store_protocol':None})]*6
  with self.assertRaises(RuntimeError):self.run_once(self.report)
  self.assertEqual(self.report['synthetic_post_attempts'],0)
  self.assertEqual([x[1]for x in self.calls],['GET']*6)

 def test_consumed_durable_claim_without_order_blocks_before_post(self):
  self.replies=[(503,{'syntheticTest':True,'error':'PRUEBA_PRIVADA_YA_CONSUMIDA'})]
  with self.assertRaisesRegex(RuntimeError,'BLOCKS_CREATION'):self.run_once(self.report)
  self.assertEqual([x[1]for x in self.calls],['GET']);self.assertEqual(self.report['synthetic_post_attempts'],0)

 def test_concurrent_change_detected_after_get_blocks_before_post(self):
  self.replies=[(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})]
  def changed():
   self.runtime_checks+=1
   if self.runtime_checks==2:raise RuntimeError('LIVE_RUNTIME_DRIFT')
  self.runtime_check=changed
  with self.assertRaisesRegex(RuntimeError,'LIVE_RUNTIME_DRIFT'):self.run_once(self.report)
  self.assertEqual(self.report['synthetic_post_attempts'],0);self.assertEqual([x[1]for x in self.calls],['GET'])

 def test_closed_window_or_unauthorized_response_is_not_retried(self):
  for status,error in [(503,'PRUEBA_PRIVADA_CERRADA'),(401,'Unauthorized')]:
   self.calls.clear();self.replies=[(status,{'error':error},{'entry_protocol':None,'store_protocol':None})]
   with self.assertRaises(RuntimeError):self.run_once(self.report)
   self.assertEqual([x[1]for x in self.calls],['GET']);self.assertEqual(self.report['synthetic_post_attempts'],0)

 def test_get_time_budget_blocks_creation_even_after_identified_reply(self):
  values=iter([0,0,61]);self.ns['time'].monotonic=lambda:next(values)
  self.replies=[(503,{'syntheticTest':True,'error':'PEDIDO_PRUEBA_NO_ENCONTRADO'})]
  with self.assertRaisesRegex(RuntimeError,'BUDGET_EXHAUSTED'):self.run_once(self.report)
  self.assertEqual(self.report['synthetic_post_attempts'],0);self.assertEqual([x[1]for x in self.calls],['GET'])

 def test_http_diagnostics_withhold_unknown_body_and_header_values(self):
  import json,types
  from unittest.mock import Mock
  tree=ast.parse(Path(__file__).with_name('ejecutor-renovado.py').read_text())
  nodes=[x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name=='http']
  constants=[x for x in tree.body if isinstance(x,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='STATE_ERROR_CODES' for t in x.targets)]
  transport=Mock(return_value=types.SimpleNamespace(returncode=0,stdout=json.dumps({
      'status':404,'body':{'error':'PRIVATE_BODY_VALUE'},'json':True,
      'entry_protocol':'PRIVATE_HEADER_VALUE','store_protocol':None})))
  def require(value,code):
   if not value:raise RuntimeError(code)
  ns={'require':require,'json':json,'subprocess':types.SimpleNamespace(run=transport),
      'STATE_PROTOCOL':'CT_PR396_STATE_V1','Blocked':RuntimeError}
  exec(compile(ast.Module(body=constants+nodes,type_ignores=[]),'bounded-get-diagnostics','exec'),ns)
  diagnostic={};ns['http']('/api/compra/admin/prueba',diagnostic=diagnostic)
  self.assertEqual(diagnostic['http_status'],404)
  self.assertEqual(diagnostic['error_code'],'UNRECOGNIZED')
  self.assertEqual(diagnostic['entry_protocol'],'UNRECOGNIZED')
  self.assertNotIn('PRIVATE_',json.dumps(diagnostic))
  self.assertEqual(json.loads(transport.call_args.kwargs['input'])['method'],'GET')
  with self.assertRaisesRegex(RuntimeError,'HTTP_SCOPE_CHANGED'):ns['http']('https://foreign.invalid/')
  self.assertEqual(transport.call_count,1)

if __name__=='__main__':unittest.main()
