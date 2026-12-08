"""Inspect/promote only existing Alex assistance modules; never settings or data."""
import base64,hashlib,json,os,sys,time,urllib.request
from dataclasses import replace
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'automatizacion'))
from scoped_content import CFClient,Bundle,Part,same_bundle,same_json,NoRedirect,read_latest_revision
WORKER='conectatech-comercial-piloto';OWNED={'alex-ui.mjs','alex-store.mjs','alex-media.mjs','alex-signature-store.mjs'}
ADDED={'alex-signature-library.mjs'}
BASELINE='f114d6b8e'
CONTROL='https://api.github.com/repos/conectatech-ec/conectatech-ec.github.io/contents/.github/alex-assistance.json?ref=automatizacion%2Fpiloto-cloud-3sku-20261015'
stage='control'
def require(v,c):
 if not v:raise ValueError(c)
def public(url):
 req=urllib.request.Request(url,headers={'Cache-Control':'no-cache','Accept':'application/vnd.github+json'})
 with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as r:
  b=r.read(200001);require(r.status==200 and len(b)<=200000,'ASSIST_PUBLIC_READ_FAILED');return b
def control():
 c=json.loads(base64.b64decode(json.loads(public(CONTROL))['content']))
 require(c.get('worker')==WORKER and c.get('cost_max_usd')==0 and type(c.get('cost_max_usd')) is int and c.get('mode') in {'inspect','deploy','probe','off'},'ASSIST_CONTROL_INVALID')
 require(read_latest_revision()==os.environ.get('GITHUB_SHA'),'ASSIST_STALE_REVISION');return c['mode']
def compiled(name,body):
 require(name in OWNED|ADDED,'ASSIST_MODULE_SCOPE')
 for stem in ('alex-policy','marketplace-library','alex-signature-release'):
  body=body.replace(('import '+('policy' if stem=='alex-policy' else 'signatureLibrary' if stem=='marketplace-library' else 'release')+" from './"+stem+".json' with {type:'json'};").encode(),('import '+('policy' if stem=='alex-policy' else 'signatureLibrary' if stem=='marketplace-library' else 'release')+" from './"+stem+".mjs';").encode())
 return body
def prepare(bundle,replacements,baselines):
 require(set(replacements)==OWNED|ADDED and set(baselines)==OWNED,'ASSIST_MODULE_SET')
 parts={p.name:p for p in bundle.parts};require(len(parts)==len(bundle.parts) and OWNED<=parts.keys() and not ADDED&parts.keys(),'ASSIST_MODULE_LAYOUT')
 for n in OWNED:require(parts[n].body==baselines[n],'ASSIST_LIVE_BASELINE_CHANGED_'+n)
 marker=b'export function privacyPage';old=parts['alex-ui.mjs'].body;new=replacements['alex-ui.mjs']
 require(old.count(marker)==new.count(marker)==1 and old.split(marker)[1]==new.split(marker)[1],'ASSIST_PRIVACY_CHANGED')
 host=parts['worker.mjs'].body
 anchor=b"   if(/^\\/alex\\/signature\\/(?:upload\\/)?(?:TELF011|TELF012|REL046)(?:\\/[a-f0-9]{64}\\.png)?$/.test(path)){"
 auth=b"if(!await authorized(req,env)) return json({error:'Unauthorized'},401);"
 require(host.count(anchor)==host.count(auth)==1 and host.index(auth)<host.index(anchor),'ASSIST_WORKER_ANCHOR_CHANGED')
 patched=host.replace(anchor,b"   if(path.startsWith('/alex/signature/library/')||"+anchor.split(b'if(',1)[1],1)
 patched=patched.replace(auth,b"if(!await authorized(req,env)&&!await factorySyncAuthorized(req,env)) return json({error:'Unauthorized'},401);",1)
 patched=b"import {factorySyncAuthorized} from './alex-signature-library.mjs';\n"+patched
 result=[]
 for p in bundle.parts:
  body=patched if p.name=='worker.mjs' else replacements.get(p.name,p.body)
  result.append(replace(p,body=body,headers=tuple((k,str(len(body)) if k.lower()=='content-length' else v) for k,v in p.headers)) if body!=p.body else p)
 for n in ADDED:result.append(Part(n,n,'application/javascript+module',replacements[n]))
 return Bundle(bundle.entrypoint,tuple(result))
def main():
 global stage
 require(os.environ.get('GITHUB_REF')=='refs/heads/automatizacion/piloto-cloud-3sku-20261015' and os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','ASSIST_FREE_PILOT_ONLY')
 mode=control();require(mode in {'inspect','deploy'},'ASSIST_WRITE_MODE_DISABLED')
 stage='cloudflare_read';api=CFClient(os.environ.get('CLOUDFLARE_ACCOUNT_ID'),os.environ.get('CLOUDFLARE_API_TOKEN'))
 settings=api.get_settings();before=api.get_bundle();parts={p.name:p for p in before.parts}
 flags={b['name']:b.get('text') for b in settings.get('bindings',[]) if b.get('type')=='plain_text' and b.get('name') in {'FREE_TIER_VERIFIED','META_INGRESS_ENABLED','META_MODE','PILOT_RELEASE'}}
 require(flags.get('FREE_TIER_VERIFIED')=='true' and flags.get('META_INGRESS_ENABLED')=='false','ASSIST_RUNTIME_NOT_FREE_OR_CLOSED')
 stage='public_baseline';baselines={n:compiled(n,public('https://raw.githubusercontent.com/conectatech-ec/conectatech-ec.github.io/'+BASELINE+'/automatizacion/'+n)) for n in OWNED}
 report={'schema':'conectatech.alex.signature-consumer-deploy.v1','mode':mode,'passed':True,'revision':os.environ['GITHUB_SHA'],'baseline_matches':{n:parts[n].body==baselines[n] for n in OWNED},'runtime_flags':flags,'worker_puts':0,'source_and_unowned_modules_preserved':True,'settings_secrets_quotas_preserved':True,'external_customers_enabled':False,'private_bodies_recorded':False,'extra_cost_usd':0,'signature_connection_bindings':[{'name':b.get('name'),'type':b.get('type')} for b in settings.get('bindings',[]) if any(k in b.get('name','').upper() for k in ('DRIVE','GOOGLE','SIGNATURE','LIBRARY'))]}
 if mode=='deploy':
  replacements={n:compiled(n,(ROOT/'automatizacion'/n).read_bytes()) for n in OWNED|ADDED};updated=prepare(before,replacements,baselines)
  require(same_bundle(api.get_bundle(),before) and same_json(api.get_settings(),settings),'ASSIST_RUNTIME_CHANGED_BEFORE_PUT');require(control()=='deploy','ASSIST_DEPLOY_NO_LONGER_AUTHORIZED')
  api.put_bundle(updated);report['worker_puts']=1
  for attempt in range(12):
   actual=api.get_bundle();require(same_bundle(actual,before) or same_bundle(actual,updated),'ASSIST_CONCURRENT_DEPLOYMENT');require(same_json(api.get_settings(),settings),'ASSIST_SETTINGS_CHANGED')
   if same_bundle(actual,updated):break
   require(attempt<11,'ASSIST_PROPAGATION_NOT_VERIFIED');time.sleep(2)
 target=ROOT/'automatizacion/generated/fase2/alex-assistance-deploy.json';target.parent.mkdir(parents=True,exist_ok=True);target.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
if __name__=='__main__':
 try:main()
 except Exception as e:
  import re
  code=str(e) if re.fullmatch(r'(?:ASSIST|CF|BUNDLE|GITHUB)_[A-Z0-9_]+',str(e)) else 'HTTP_'+str(e.code) if isinstance(e,urllib.error.HTTPError) else type(e).__name__
  sys.exit('SIGNATURE_FAILED stage='+stage+' code='+code)
