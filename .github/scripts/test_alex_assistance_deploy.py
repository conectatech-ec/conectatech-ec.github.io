import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('assist',Path(__file__).with_name('alex_assistance_deploy.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
from scoped_content import Bundle,Part
class GuardTest(unittest.TestCase):
 def setUp(self):
  self.old={n:b'baseline'*30 for n in m.OWNED};self.old['alex-ui.mjs']+=b'export function privacyPage(){return "unchanged";}'
  self.new={n:b'updated'+b for n,b in self.old.items()}
  self.bundle=Bundle('worker.mjs',tuple(Part(n,n,'application/javascript+module',b) for n,b in {**self.old,'worker.mjs':b'host','central-data.mjs':b'R16','checkout.mjs':b'other project','alex-signature-release.mjs':b'unchanged approvals'}.items()))
 def test_only_two_existing_modules_may_change(self):
  out=m.prepare(self.bundle,self.new,self.old)
  for p in self.bundle.parts:
   if p.name not in m.OWNED:self.assertEqual(p,next(x for x in out.parts if x.name==p.name))
 def test_stale_code_privacy_and_scope_expansion_rejected(self):
  old={**self.old,'alex.mjs':b'concurrent edit'};self.assertRaises(ValueError,m.prepare,self.bundle,self.new,old)
  new={**self.new,'alex-ui.mjs':self.new['alex-ui.mjs']+b'privacy change'};self.assertRaises(ValueError,m.prepare,self.bundle,new,self.old)
  self.assertRaises(ValueError,m.prepare,self.bundle,{**self.new,'worker.mjs':b'bad'},self.old)
if __name__=='__main__':unittest.main()
