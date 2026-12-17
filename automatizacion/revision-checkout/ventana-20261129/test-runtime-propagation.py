"""Only propagation, deadline, consumed-budget and restore-trigger regressions.

Reuses the old synthetic fixture without running its already accredited suites.
No network, real orders, installs or provider calls.
"""
import ast,contextlib,hashlib,importlib.util,json,os,re,signal,subprocess,tempfile,textwrap,time,types,unittest
from pathlib import Path
from unittest.mock import Mock,patch

FOLDER=Path(__file__).resolve().parent
TREE=ast.parse((FOLDER/'ejecutor-renovado.py').read_text())
spec=importlib.util.spec_from_file_location('existing_runtime_fixture',FOLDER/'test-runtime-attestation.py')
old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
NAMES={'RUNTIME_ADOPTION_SECONDS','RUNTIME_RECHECK_SECONDS','RUNTIME_PROBE_SECONDS','RUNTIME_MAX_ATTEMPTS',
 'RUNTIME_RETRY_SECONDS','RECOVERY_RESERVE_SECONDS','ORDER_VERIFY_SECONDS','PRE_POST_RESERVE_SECONDS',
 'PRE_STATE_RESERVE_SECONDS','START_RESERVE_SECONDS','EXPIRY','APPROVED_COMMIT','PATCH_SHA'}
CONSTANTS=[n for n in TREE.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name)and t.id in NAMES for t in n.targets)]

class Clock:
 def __init__(self,expiry):self.elapsed=0;self.sleeps=[];self.base=expiry-3000
 def monotonic(self):return self.elapsed
 def time(self):return self.base+self.elapsed
 def sleep(self,seconds):self.sleeps.append(seconds);self.elapsed+=seconds

class Propagation(unittest.TestCase):
 def setUp(self):
  self.f=old.RuntimeAttestation();self.f.setUp();self.addCleanup(self.f.doCleanups)
  self.ns=self.f.ns
  exec(compile(ast.Module(body=CONSTANTS,type_ignores=[]),'bounded-readiness-policy','exec'),self.ns)
  self.clock=Clock(self.ns['EXPIRY']);self.nonces=[];self.timeouts=[]
  self.ns.update(time=self.clock,signal=signal,contextmanager=contextlib.contextmanager,
   digest=lambda b:hashlib.sha256(b).hexdigest(),Path=Path,ROOT=FOLDER.parents[2],load=lambda p:json.loads(p.read_text()))
  names={'readiness_deadline','require_remaining','probe_store_runtime','record_provider_write','restoration_message',
   'initial','claim_continuation_put','verify_prior_receipt','finish_with_recovery','recorded_recovery','failure_code'}
  nodes=[n for n in TREE.body if isinstance(n,ast.ClassDef)and n.name=='ReadinessDeadline' or isinstance(n,ast.FunctionDef)and n.name in names]
  exec(compile(ast.Module(body=nodes,type_ignores=[]),'new-propagation-controls','exec'),self.ns)
  self.f.report=self.ns['initial']()
  self.env=patch.dict(os.environ,{'CHECKOUT_JOB_DEADLINE_EPOCH':str(self.ns['EXPIRY']+86400)});self.env.start();self.addCleanup(self.env.stop)
  self.ns['permission']=lambda **kw:self.ns['require_remaining'](kw.get('minimum_remaining',self.ns['RECOVERY_RESERVE_SECONDS']))
  original=self.f.http
  def http(path,method='GET',diagnostic=None,runtime_nonce=None,timeout_seconds=75):
   if runtime_nonce is not None:self.nonces.append(runtime_nonce);self.timeouts.append(timeout_seconds)
   status,body=original(path,method,diagnostic,runtime_nonce)
   if diagnostic is not None:
    diagnostic['http_status']=status
    if body=={'error':'COMPRA_NO_HABILITADA'}:diagnostic['store_protocol']=None
   return status,body
  self.ns['http']=http;self.f.change=lambda b,n:(200,b)
 def no_post(self):
  self.assertNotIn('POST',[m for m,k in self.f.calls])
  self.assertEqual([self.f.report[k]for k in ('installation_puts','synthetic_post_attempts','reversion_puts')],[4,0,4])
 def legacy(self,*args):return 503,{'error':'COMPRA_NO_HABILITADA'}

 def test_01_default_deferred_adoption_at_300_seconds_becomes_verified_before_post(self):
  self.f.change=lambda b,n:self.legacy() if self.clock.elapsed<300 else (200,b)
  self.f.run_once()
  self.assertEqual(self.clock.elapsed,300)
  self.assertEqual(self.clock.sleeps[:5],[2,4,8,16,30])
  self.assertEqual([m for m,k in self.f.calls].count('POST'),1)
  self.assertEqual(self.f.report['synthetic_post_attempts'],1)
  self.assertTrue(self.f.report['store_runtime_checks'][-1]['runtime_verified'])
  self.assertEqual(self.f.report['store_runtime_checks'][-1]['wait_for_adoption'],False)
  self.assertEqual(len(set(self.nonces)),len(self.nonces));self.assertEqual(set(self.timeouts),{10})

 def test_02_ready_store_returns_immediately_without_sleep(self):
  self.f.verify();self.assertEqual(self.clock.sleeps,[]);self.assertEqual(self.f.probes,1);self.no_post()

 def test_03_persistent_legacy_gate_times_out_without_state_or_post(self):
  self.f.change=self.legacy
  with self.assertRaisesRegex(old.Blocked,'STORE_RUNTIME_ADOPTION_TIMEOUT'):self.f.run_once()
  self.assertEqual(self.clock.elapsed,360);self.assertLessEqual(self.f.probes,20)
  self.assertTrue(all(k=='runtime' for m,k in self.f.calls));self.no_post()

 def test_04_attempt_limit_stops_even_if_clock_does_not_advance(self):
  self.f.change=self.legacy;self.clock.sleep=lambda n:None
  with self.assertRaisesRegex(old.Blocked,'ADOPTION_TIMEOUT'):self.f.verify()
  self.assertEqual(self.f.probes,19);self.no_post()

 def test_05_opaque_error_and_unauthorized_response_are_not_retried(self):
  for status,body in [(503,{'error':'SYNTHETIC_PRIVATE_BODY'}),(401,{'error':'Unauthorized'}),(404,{})]:
   self.f.calls.clear();self.clock.sleeps.clear();self.f.change=lambda b,n,s=status,v=body:(s,v)
   with self.assertRaisesRegex(old.Blocked,'ROUTE_UNRECOGNIZED' if status==404 else 'NOT_IDENTIFIED'):self.f.verify()
   self.assertEqual(len(self.f.calls),1);self.assertEqual(self.clock.sleeps,[])
  self.assertNotIn('SYNTHETIC_PRIVATE_BODY',json.dumps(self.f.report));self.no_post()

 def test_06_wrong_signed_fingerprint_is_not_treated_as_propagation(self):
  self.f.change=lambda b,n:(200,self.f.signed(b['nonce'],runtimeSha256='f'*64))
  with self.assertRaisesRegex(old.Blocked,'FINGERPRINT_MISMATCH'):self.f.verify()
  self.assertEqual(self.f.probes,1);self.assertEqual(self.clock.sleeps,[]);self.no_post()

 def test_07_invalid_signature_or_nonce_never_causes_wait_or_post(self):
  for change,error in [(lambda b:{**b,'proof':'0'*64},'SIGNATURE_NOT_VERIFIED'),
   (lambda b:self.f.signed('0'*64),'CHALLENGE_NOT_VERIFIED')]:
   self.f.calls.clear();self.f.change=lambda b,n,c=change:(200,c(b))
   with self.assertRaisesRegex(old.Blocked,error):self.f.run_once()
   self.assertEqual(len(self.f.calls),1);self.assertEqual(self.clock.sleeps,[])
  self.no_post()

 def test_08_drift_during_a_probe_is_terminal(self):
  def changed():
   self.f.checks+=1
   if self.f.checks==2:raise old.Blocked('LIVE_RUNTIME_DRIFT')
  self.f.runtime_check=changed
  with self.assertRaisesRegex(old.Blocked,'LIVE_RUNTIME_DRIFT'):self.f.verify()
  self.assertEqual(self.clock.sleeps,[]);self.no_post()

 def test_09_window_margin_stops_backoff_before_reserve_is_spent(self):
  self.clock.base=self.ns['EXPIRY']-self.ns['PRE_STATE_RESERVE_SECONDS']-5
  self.f.change=self.legacy
  with self.assertRaisesRegex(old.Blocked,'RECOVERY_MARGIN_INSUFFICIENT'):self.f.verify()
  self.assertEqual(self.clock.elapsed,2);self.no_post()

 def test_10_pre_post_recheck_does_not_repeat_adoption_wait(self):
  self.f.change=lambda b,n:(200,b) if n==1 else self.legacy()
  with self.assertRaisesRegex(old.Blocked,'STORE_RUNTIME_NOT_IDENTIFIED'):self.f.run_once()
  self.assertEqual(self.f.calls,[('GET','runtime'),('GET','state'),('GET','runtime')])
  self.assertEqual(self.clock.sleeps,[]);self.no_post()

 def test_11_real_alarm_interrupts_a_blocked_read_and_is_removed_before_recovery(self):
  before=signal.getsignal(signal.SIGALRM);recovery=[]
  def read():
   with self.ns['readiness_deadline'](0.02):time.sleep(0.3)
  def recover():recovery.append(signal.getitimer(signal.ITIMER_REAL)[0])
  with self.assertRaisesRegex(old.Blocked,'ADOPTION_TIMEOUT'):
   self.ns['finish_with_recovery'](self.f.report,read,recover)
  self.assertEqual(recovery,[0]);self.assertEqual(signal.getsignal(signal.SIGALRM),before)
  self.assertEqual(self.f.report['initial_failure']['code'],'STORE_RUNTIME_ADOPTION_TIMEOUT');self.no_post()

 def test_12_consumed_counters_and_all_historical_receipts_stay_closed(self):
  self.ns['verify_prior_receipt']()
  for kind in ('installation_puts','reversion_puts'):
   with self.assertRaisesRegex(old.Blocked,'BUDGET_EXHAUSTED_OR_RESET'):self.ns['claim_continuation_put'](self.f.report,kind)
  self.f.report['cumulative_maximums']['installation_puts']=5
  with self.assertRaisesRegex(old.Blocked,'BUDGET_EXHAUSTED_OR_RESET'):self.ns['claim_continuation_put'](self.f.report,'installation_puts')
  self.assertEqual(self.f.report['previous_attempt_run'],'49725346610');self.no_post()

 def test_13_provider_ids_are_hashed_and_linked_to_runtime_checks(self):
  ids={'provider_version_id':'a'*32,'provider_deployment_id':'b'*32,'private':'DO_NOT_LOG'}
  self.ns['record_provider_write'](self.f.report,'installation',ids);self.f.verify()
  record=self.f.report['provider_writes'][0]
  self.assertEqual(self.f.report['store_runtime_checks'][0]['provider_write_identity_sha256'],record['identity_set_sha256'])
  text=json.dumps(self.f.report)
  for value in ids.values():self.assertNotIn(value,text)
  self.no_post()

 def test_14_source_and_job_window_are_both_required(self):
  self.assertEqual(self.ns['START_RESERVE_SECONDS'],1020)
  self.clock.base=self.ns['EXPIRY']-1020
  with self.assertRaisesRegex(old.Blocked,'MARGIN_INSUFFICIENT'):self.ns['require_remaining'](1020)
  self.clock.base-=1;self.ns['require_remaining'](1020)
  os.environ['CHECKOUT_JOB_DEADLINE_EPOCH']=str(int(self.clock.time()+100))
  with self.assertRaisesRegex(old.Blocked,'MARGIN_INSUFFICIENT'):self.ns['require_remaining'](300)
  del os.environ['CHECKOUT_JOB_DEADLINE_EPOCH']
  with self.assertRaisesRegex(old.Blocked,'JOB_DEADLINE_REQUIRED'):self.ns['require_remaining'](300)
  self.no_post()

 def test_15_runtime_transport_has_a_short_abort_and_subprocess_deadline(self):
  run=Mock(return_value=types.SimpleNamespace(returncode=0,stdout=json.dumps({'status':200,'body':{},'json':True})))
  ns=dict(self.ns,subprocess=types.SimpleNamespace(run=run,TimeoutExpired=subprocess.TimeoutExpired),STATE_ERROR_CODES=set())
  node=next(n for n in TREE.body if isinstance(n,ast.FunctionDef)and n.name=='http')
  exec(compile(ast.Module(body=[node],type_ignores=[]),'bounded-original-https','exec'),ns)
  ns['http']('/api/compra/admin/prueba',runtime_nonce='a'*64,timeout_seconds=10)
  self.assertEqual(run.call_args.kwargs['timeout'],12)
  self.assertEqual(json.loads(run.call_args.kwargs['input'])['timeout_seconds'],10)
  self.assertIn('AbortSignal.timeout(timeout_seconds*1000)',run.call_args.args[0][-1])
  run.side_effect=subprocess.TimeoutExpired('synthetic',12)
  with self.assertRaisesRegex(old.Blocked,'PRIVATE_HTTPS_TIMEOUT'):ns['http']('/api/compra/admin/prueba',runtime_nonce='b'*64,timeout_seconds=10)
  self.assertEqual(run.call_count,2);self.no_post()

 def job_guard(self,message,before='366f75ba92b2630d85ab3d65f5ec63de8dffe659',attempt=1):
  text=(FOLDER/'central-propuesto.yml').read_text().split('  prueba_privada_checkout_396:\n',1)[1]
  expr=next(line.strip()[4:] for line in text.splitlines()if line.strip().startswith('if:'))
  expr=expr.replace('&&',' and ').replace('!contains','not contains')
  github=types.SimpleNamespace(ref='refs/heads/automatizacion/piloto-cloud-3sku-20261015',event_name='push',run_attempt=attempt,
   event=types.SimpleNamespace(before=before,head_commit=types.SimpleNamespace(message=message)))
  return eval(expr,{'__builtins__':{}},{'github':github,'contains':lambda a,b:b in a,'startsWith':lambda a,b:a.startswith(b)})

 def test_16_accidentally_preserved_restore_tag_does_not_start_job(self):
  self.assertFalse(self.job_guard('Restore protected job after [checkout-private-396]'))
  self.assertFalse(self.job_guard('[checkout-private-396] Restore job',before='9b807efa3c4f7d7850d19f193d68c7938f11f592'))
  self.assertFalse(self.job_guard('Restore job\n\n[checkout-private-396] synthetic history'))

 def test_17_only_explicit_authorized_prefix_parent_and_attempt_can_start(self):
  self.assertTrue(self.job_guard('[checkout-private-396] DG approved fixed package'))
  self.assertFalse(self.job_guard('[checkout-private-396] DG approved fixed package',attempt=2))
  self.assertFalse(self.job_guard('[checkout-private-396] Restore [skip ci]'))

 def test_18_safe_restore_message_skips_all_push_workflows_and_has_no_trigger_tag(self):
  message=self.ns['restoration_message']()
  self.assertIn('[skip ci]',message);self.assertNotIn('[checkout-',message);self.assertNotIn('[observer',message)
  self.assertFalse(self.job_guard(message))

 def test_19_workflow_job_budget_is_consistent_and_environment_unchanged(self):
  text=(FOLDER/'central-propuesto.yml').read_text().split('  prueba_privada_checkout_396:\n',1)[1].split('\n  inspeccionar_observador_593:',1)[0]
  self.assertIn('timeout-minutes: 35',text);self.assertIn('+29*60',text)
  self.assertIn('environment: conectatech-piloto-gratis',text)
  self.assertIn('GITHUB_ENV',text);self.assertGreater(29*60,self.ns['START_RESERVE_SECONDS']+300)
  code=textwrap.dedent(text.split('        run: |\n',1)[1].split('      - uses:',1)[0])
  with tempfile.TemporaryDirectory() as temp:
   env_file=Path(temp)/'github-env';before=time.time()
   subprocess.run(['/bin/bash','-c',code],env={'PATH':os.environ['PATH'],'GITHUB_ENV':str(env_file)},check=True,capture_output=True,timeout=5)
   deadline=int(env_file.read_text().strip().split('=',1)[1])
   self.assertGreaterEqual(deadline,int(before)+29*60);self.assertLessEqual(deadline,int(time.time())+29*60)

 def test_20_existing_completed_receipt_is_reused_after_deferred_proof(self):
  self.f.state=(200,self.f.reply);self.f.change=lambda b,n:self.legacy() if n==1 else (200,b)
  result=self.f.run_once()
  self.assertEqual(result['id'],'SYNTHETIC_ONLY');self.assertEqual(self.clock.sleeps,[2]);self.no_post()

if __name__=='__main__':unittest.main()
