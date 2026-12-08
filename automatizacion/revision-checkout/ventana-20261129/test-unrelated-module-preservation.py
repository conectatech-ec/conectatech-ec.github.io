import ast,hashlib,json,subprocess,unittest
from dataclasses import dataclass,replace
from pathlib import Path
from types import SimpleNamespace
@dataclass
class Part:
 name:str
 body:bytes
 headers:tuple=()
class ScopedRuntimePreservation(unittest.TestCase):
 def setUp(self):
  r=Path(__file__).resolve().parent;tree=ast.parse((r/'ejecutor-renovado.py').read_text());manifest=json.loads((r/'prueba-privada.json').read_text());replacements={n:(r/n).read_bytes()for n in ['checkout-entry.mjs','checkout-store.mjs']}
  names={'verify_protected_modules','candidate','require','digest'};nodes=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names or isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='PROTECTED_MODULES'for t in n.targets)]
  self.ns={'hashlib':hashlib,'Blocked':RuntimeError,'replace':replace,'Bundle':lambda entrypoint,parts:SimpleNamespace(entrypoint=entrypoint,parts=parts),'artifacts':lambda:(manifest,replacements)}
  exec(compile(ast.Module(body=nodes,type_ignores=[]),'scoped-runtime-preservation','exec'),self.ns)
  self.parts={n:Part(n,('synthetic-'+n).encode())for n in self.ns['PROTECTED_MODULES']}
  repo=r.parents[1]/'checkout-private-review'
  for n in replacements:self.parts[n]=Part(n,subprocess.check_output(['git','show','origin/merchant/compra-directa-20261103:compra/servidor/'+n],cwd=repo))
  self.receipt={'active_modules_sha256':{n:hashlib.sha256(p.body).hexdigest()for n,p in self.parts.items()}}
 def test_01_unrelated_update_is_preserved_while_only_two_modules_change(self):
  extra=Part('alex-ui.mjs',b'new authorized independent ALEX update');self.parts[extra.name]=extra
  self.ns['verify_protected_modules'](self.parts,self.receipt)
  before=SimpleNamespace(entrypoint='worker.mjs',parts=tuple(self.parts.values()));after=self.ns['candidate'](before)
  changed=[p.name for p in after.parts if p.body!=self.parts[p.name].body]
  self.assertEqual(set(changed),{'checkout-entry.mjs','checkout-store.mjs'})
  self.assertIs(next(p for p in after.parts if p.name=='alex-ui.mjs'),extra)
 def test_02_checkout_dependency_drift_is_rejected(self):
  self.parts['checkout-config.mjs']=Part('checkout-config.mjs',b'changed protected configuration')
  with self.assertRaises(RuntimeError):self.ns['verify_protected_modules'](self.parts,self.receipt)
if __name__=='__main__':unittest.main()
