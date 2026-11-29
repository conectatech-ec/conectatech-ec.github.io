import copy,importlib.util,unittest
from dataclasses import dataclass,replace
from pathlib import Path
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('retry_repair',Path(__file__).with_name('repair-retries.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

@dataclass(frozen=True)
class Part:
    name:str;body:bytes;headers:tuple=()
@dataclass(frozen=True)
class Bundle:
    entrypoint:str;parts:tuple
def same_bundle(a,b):return a.entrypoint==b.entrypoint and len(a.parts)==len(b.parts) and {p.name:p for p in a.parts}=={p.name:p for p in b.parts}
def same_json(a,b):return type(a) is type(b) and a==b

class API:
    def __init__(self,bundle):
        self.bundle=bundle;self.settings={'bindings':[{'name':'PRIVATE','value':'synthetic'}],'cron':['existing'],'compatibility_date':'2026-10-01'}
        self.puts=[];self.bundle_reads=0;self.settings_reads=0;self.on_bundle=None;self.on_settings=None;self.on_put=None
    def get_bundle(self):
        self.bundle_reads+=1
        if self.on_bundle:self.on_bundle(self)
        return self.bundle
    def get_settings(self):
        self.settings_reads+=1
        if self.on_settings:self.on_settings(self)
        return copy.deepcopy(self.settings)
    def put_bundle(self,bundle):
        self.puts.append(bundle)
        if self.on_put:self.on_put(self,bundle)
        else:self.bundle=bundle
        return {'provider_version_id':'synthetic-version'}

class Tests(unittest.TestCase):
    def setUp(self):
        self.old=b'old reviewed receiver';self.new=b'new reviewed receiver'
        self.before_patch=patch.object(m,'BEFORE_SHA',m.sha(self.old));self.after_patch=patch.object(m,'AFTER_SHA',m.sha(self.new))
        self.before_patch.start();self.after_patch.start()
        self.before=Bundle('worker.mjs',(Part('worker.mjs',b'worker unchanged'),Part(m.NAME,self.old,(('Content-Length',str(len(self.old))),('X-Fixture','keep'))),*(Part('private-'+str(i)+'.mjs',b'UNRELATED-'+str(i).encode()) for i in range(41))))
        self.api=API(self.before)
    def tearDown(self):self.before_patch.stop();self.after_patch.stop()
    def apply(self):return m.apply(self.api,Bundle,same_bundle,same_json,self.new)
    def test_only_receiver_changes_and_headers_are_preserved(self):
        after=m.change(self.before,m.BEFORE_SHA,self.new,Bundle)
        self.assertEqual(len(after.parts),43)
        for old,new in zip(self.before.parts,after.parts):
            if old.name==m.NAME:
                self.assertEqual(new.body,self.new);self.assertEqual(dict(new.headers)['Content-Length'],str(len(self.new)));self.assertEqual(dict(new.headers)['X-Fixture'],'keep')
            else:self.assertEqual(old,new)
    def test_success_verifies_all_42_other_modules_and_settings(self):
        settings=copy.deepcopy(self.api.settings);result=self.apply()
        self.assertEqual(result['stage'],'receiver_retries_repaired');self.assertEqual(len(self.api.puts),1)
        self.assertEqual(result['other_modules_preserved'],42);self.assertEqual(self.api.settings,settings)
        self.assertFalse(result['counter_reset']);self.assertEqual(result['MAX_TRIGGERS'],8);self.assertEqual(result['lease_ms'],900000)
    def test_unreviewed_live_receiver_blocks_before_put(self):
        self.api.bundle=m.change(self.before,m.BEFORE_SHA,b'foreign receiver',Bundle)
        with self.assertRaisesRegex(ValueError,'RETRY_RECEIVER_BASE_CHANGED'):self.apply()
        self.assertEqual(self.api.puts,[])
    def test_unknown_candidate_blocks_before_any_provider_read(self):
        with self.assertRaisesRegex(ValueError,'RETRY_REPAIR_CANDIDATE_CHANGED'):m.apply(self.api,Bundle,same_bundle,same_json,b'changed candidate')
        self.assertEqual(self.api.puts,[]);self.assertEqual(self.api.bundle_reads,0)
    def test_already_applied_does_not_write_twice(self):
        self.api.bundle=m.change(self.before,m.BEFORE_SHA,self.new,Bundle)
        self.assertEqual(self.apply()['writes'],0);self.assertEqual(self.api.puts,[])
    def test_preflight_bundle_change_blocks_without_put(self):
        def changed(api):
            if api.bundle_reads==2:api.bundle=replace(api.bundle,parts=(*api.bundle.parts,Part('concurrent.mjs',b'keep')))
        self.api.on_bundle=changed
        with self.assertRaisesRegex(ValueError,'RUNTIME_CHANGED_BEFORE_PUT'):self.apply()
        self.assertEqual(self.api.puts,[])
    def test_preflight_settings_change_blocks_without_put(self):
        def changed(api):
            if api.settings_reads==2:api.settings['concurrent_binding']='keep'
        self.api.on_settings=changed
        with self.assertRaisesRegex(ValueError,'RUNTIME_CHANGED_BEFORE_PUT'):self.apply()
        self.assertEqual(self.api.puts,[])
    def test_uncertain_put_that_applied_is_rolled_back_and_verified(self):
        def fail(api,bundle):
            api.bundle=bundle
            if len(api.puts)==1:raise OSError('synthetic uncertainty')
        self.api.on_put=fail
        with self.assertRaisesRegex(ValueError,'RETRY_REPAIR_NOT_VERIFIED'):self.apply()
        self.assertEqual(len(self.api.puts),2);self.assertEqual(self.api.bundle,self.before)
    def test_uncertain_put_that_did_not_apply_is_not_repeated(self):
        self.api.on_put=lambda *args:(_ for _ in ()).throw(OSError('synthetic uncertainty'))
        with self.assertRaisesRegex(ValueError,'RETRY_REPAIR_NOT_VERIFIED'):self.apply()
        self.assertEqual(len(self.api.puts),1);self.assertEqual(self.api.bundle,self.before)
    def test_readback_mismatch_rolls_back_only_owned_module(self):
        def mutate(api,bundle):
            api.bundle=bundle
            if len(api.puts)==1:api.bundle=replace(bundle,parts=tuple(replace(p,body=b'concurrent private edit') if p.name=='private-0.mjs' else p for p in bundle.parts))
        self.api.on_put=mutate
        with self.assertRaisesRegex(ValueError,'RETRY_REPAIR_NOT_VERIFIED'):self.apply()
        current=m.indexed(self.api.bundle)
        self.assertEqual(current[m.NAME].body,self.old);self.assertEqual(current['private-0.mjs'].body,b'concurrent private edit');self.assertEqual(len(self.api.puts),2)
    def test_rollback_cannot_overwrite_new_unknown_receiver_work(self):
        def mutate(api,bundle):api.bundle=replace(bundle,parts=tuple(replace(p,body=b'new owned work') if p.name==m.NAME else p for p in bundle.parts))
        self.api.on_put=mutate
        with self.assertRaisesRegex(ValueError,'RETRY_RECEIVER_BASE_CHANGED'):self.apply()
        self.assertEqual(m.indexed(self.api.bundle)[m.NAME].body,b'new owned work');self.assertEqual(len(self.api.puts),1)
    def test_settings_mismatch_is_not_repaired_by_writing_old_bindings(self):
        def mutate(api,bundle):
            api.bundle=bundle
            if len(api.puts)==1:api.settings['concurrent_binding']='keep'
        self.api.on_put=mutate
        with self.assertRaisesRegex(ValueError,'RETRY_REPAIR_NOT_VERIFIED'):self.apply()
        self.assertEqual(self.api.settings['concurrent_binding'],'keep');self.assertEqual(self.api.bundle,self.before);self.assertEqual(len(self.api.puts),2)
    def test_duplicate_module_layout_is_rejected(self):
        duplicate=replace(self.before,parts=(*self.before.parts,self.before.parts[1]))
        with self.assertRaisesRegex(ValueError,'BUNDLE_LAYOUT_CHANGED'):m.change(duplicate,m.BEFORE_SHA,self.new,Bundle)
    def test_guard_requires_authorization_branch_free_scope_and_first_attempt(self):
        env={'GITHUB_REF':'refs/heads/automatizacion/piloto-cloud-3sku-20261015','CF_FREE_ONLY_CONFIRMED':'true','CT593_INSTALL_AUTHORIZATION':m.AUTHORIZATION,'GITHUB_RUN_ATTEMPT':'1'}
        m.guard(env)
        for key in env:
            with self.subTest(key=key),self.assertRaises(ValueError):m.guard({**env,key:'wrong'})

class OriginalCandidate(unittest.TestCase):
    def test_reviewed_body_matches_the_approved_receiver_sha(self):self.assertEqual(m.sha(m.reviewed_body()),m.AFTER_SHA)

if __name__=='__main__':unittest.main()
