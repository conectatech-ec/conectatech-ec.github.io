"""Only the new pre-creation control; no remote calls or historical suites."""
import ast,unittest
from pathlib import Path

class ExistingReceiptControl(unittest.TestCase):
 def setUp(self):
  code=ast.parse(Path(__file__).with_name('ejecutor-renovado.py').read_text())
  node=next(x for x in code.body if isinstance(x,ast.FunctionDef) and x.name=='run_once_or_verify')
  self.calls=[];self.replies=[]
  def require(value,code):
   if not value:raise RuntimeError(code)
  def http(path,method='GET'):
   self.calls.append((path,method));return self.replies.pop(0)
  ns={'require':require,'http':http,'save':lambda report:None}
  exec(compile(ast.Module(body=[node],type_ignores=[]),'new-receipt-control','exec'),ns)
  self.run_once=ns['run_once_or_verify'];self.report={'synthetic_post_attempts':0}
  self.receipt={'syntheticTest':True,'verifiedInSeparateRequest':True,'id':'SYNTHETIC-ONLY',
   'allocation':'cancelled','duplicatePrevented':True,'orderCount':1}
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

if __name__=='__main__':unittest.main()
