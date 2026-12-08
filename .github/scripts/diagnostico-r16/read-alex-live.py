"""One-off GET-only ALEX runtime evidence; never deploy or persist private bodies."""
import argparse, hashlib, importlib.util, json, os, re, subprocess, sys, urllib.request
from datetime import datetime, timezone
from pathlib import Path

BRANCH='refs/heads/automatizacion/piloto-cloud-3sku-20261015'
WORKER_SCRIPT='/workers/scripts/conectatech-comercial-piloto'
SOURCE='d2c18c97de869e9235d4857d86094afb1ca5bdb80fea865a27e733dfb018fced'
PUBLIC='https://conectatech-ec.github.io/datos-593/estado-ultimo-corte.json'
PIN={'scoped_content.py':'fd4d2e717a0e65a03aa8d1ba94b7ff6d0b13548f41d084acd5c0295a9b17c13d','scoped_policy.py':'3aa71b602ccdb9f3d3917a674dc8b697898d1c542256a6e280ce5aa76fda4d7b','central-http.mjs':'eeaa847164b5e1e40a177cadadda30fb542b1f8e3cb482b6dd47003641462b8a'}
TARGETS={'TELF014':(24990,31238),'TELF020':(24590,30738)}

class ProbeError(RuntimeError):pass
def require(value,code):
    if not value:raise ProbeError(code)
def sha(raw):return hashlib.sha256(raw).hexdigest()

def load_sdk(folder):
    folder=Path(folder).resolve()
    for name in ('scoped_content.py','scoped_policy.py'):
        require(sha((folder/name).read_bytes())==PIN[name],'ORIGINAL_SDK_SHA_MISMATCH')
    sys.path.insert(0,str(folder))
    # Importing the original SDK does not execute its command-line main.
    spec=importlib.util.spec_from_file_location('scoped_content',folder/'scoped_content.py')
    module=importlib.util.module_from_spec(spec);sys.modules[spec.name]=module;spec.loader.exec_module(module)
    return module

def readonly_client(sdk,account,token,opener=None):
    class ReadOnlyCF(sdk.CFClient):
        def request(self,path,method='GET',data=None,content_type=None):
            require(method=='GET' and path in {WORKER_SCRIPT+'/settings',WORKER_SCRIPT+'/content/v2'} and data is None and content_type is None,'CF_READ_ONLY_SCOPE_DENIED')
            return super().request(path,method=method,data=data,content_type=content_type)
        def put_bundle(self,*args,**kwargs):raise ProbeError('CF_READ_ONLY_SCOPE_DENIED')
    return ReadOnlyCF(account,token,opener=opener)

def public_state(opener=None):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):raise ProbeError('PUBLIC_REDIRECT_DENIED')
    req=urllib.request.Request(PUBLIC,method='GET',headers={'Cache-Control':'no-cache','Accept':'application/json'})
    with (opener or urllib.request.build_opener(NoRedirect())).open(req,timeout=30) as response:
        raw=response.read(16385);require(response.status==200 and len(raw)<=16384,'PUBLIC_STATE_READ_FAILED')
    state=json.loads(raw)
    require(state.get('origen_sha256')==SOURCE and state.get('fecha_corte')=='2026-12-07' and state.get('revision_fuente',{}).get('secuencia')==16,'PUBLIC_R16_REQUIRED')
    return sha(raw)

def capture(api):
    settings=api.get_settings();bundle=api.get_bundle()
    modules={part.name:sha(part.body) for part in bundle.parts}
    require(len(modules)==len(bundle.parts),'RUNTIME_MODULE_DUPLICATE')
    required={'worker.mjs','shared-hub.mjs','alex-catalog.mjs','alex-store.mjs','banner.mjs','commerce.mjs'}
    require(required<=modules.keys(),'ALEX_RUNTIME_MODULES_REQUIRED')
    relevant={'LIVE_DATA','FREE_TIER_VERIFIED','ALEX_ENABLED','CATALOG_FIRST','META_INGRESS_ENABLED','META_MODE'}
    flags={b['name']:b.get('text') for b in settings.get('bindings',[]) if b.get('name') in relevant and b.get('type')=='plain_text'}
    require(flags.get('LIVE_DATA')=='true' and flags.get('FREE_TIER_VERIFIED')=='true','LIVE_FREE_CATALOG_REQUIRED')
    text={part.name:part.body.decode('utf-8') for part in bundle.parts if part.name in required}
    prefix="if(req.method==='GET' && /^\\/banners\\/[A-Z0-9]+$/.test(path)) {"
    suffix="if(req.method==='POST' && path==='/chat')"
    worker=text['worker.mjs'];require(worker.count(prefix)==1,'EXPECTED_READ_ONLY_BANNER_ROUTE_REQUIRED')
    start=worker.index(prefix);end=worker.find(suffix,start)
    require(end>start,'EXPECTED_READ_ONLY_BANNER_ROUTE_REQUIRED');route=worker[start:end]
    # Bind the successful quote to this GET branch, not coincidental names elsewhere.
    checks=[r"const\s+source\s*=\s*await\s+refreshAlexCatalog\(undefined,fetch,now,\{input:sku,focus:\[sku\],sharedHub:true\}\)",
            r"const\s+result\s*=\s*answer\(sku,'opciones de compra',now,source\)",
            r"const\s+product\s*=\s*source\.productos\.find\(p=>p\.sku===result\.sku\)",
            r"renderValidatedBanner\(result,product\.public_name,source,now\)",
            r"return\s+new\s+Response\(html,"]
    require(all(re.search(pattern,route) for pattern in checks) and route.count('refreshAlexCatalog(')==1,'EXPECTED_READ_ONLY_BANNER_ROUTE_REQUIRED')
    require('refreshAlexCatalog' in text['alex-store.mjs'] and 'readSharedHub' in text['alex-catalog.mjs'],'ALEX_SHARED_CATALOG_ROUTE_REQUIRED')
    return {'modules':modules,'entrypoint':bundle.entrypoint,'flags':flags,'settings_sha256':sha(json.dumps(settings,sort_keys=True,separators=(',',':')).encode())}

def quote(sku,transport,runner=subprocess.run):
    require(sku in TARGETS,'PROBE_SKU_DENIED')
    require(sha(Path(transport).read_bytes())==PIN['central-http.mjs'],'ORIGINAL_TRANSPORT_SHA_MISMATCH')
    script=Path(__file__).with_name('probe-alex-banners.mjs')
    # The child captures raw authenticated bodies only in RAM and emits sanitized facts.
    result=runner(['node',str(script),str(transport),sku],capture_output=True,text=True,timeout=55)
    try:summary=json.loads(result.stdout)
    except Exception:raise ProbeError('PRIVATE_PROBE_OUTPUT_INVALID') from None
    if result.returncode or summary.get('ok') is not True:
        code=summary.get('error')
        raise ProbeError(code if isinstance(code,str) and re.fullmatch('[A-Z0-9_]{1,90}',code) else 'PRIVATE_PROBE_FAILED') from None
    cash,pvp=TARGETS[sku]
    require(summary.get('sku')==sku and summary.get('http_status')==200 and summary.get('promo_centavos')==cash and summary.get('pvp_centavos')==pvp and summary.get('inventory_cut_date')=='2026-12-07' and summary.get('availability')=='in_stock' and summary.get('quantity_exposed') is False,'PRIVATE_PROBE_FACTS_INVALID')
    require(all(summary.get(k)==0 for k in ['worker_writes','outbound_messages','Factory_invocations']),'PRIVATE_PROBE_MUTATION_DENIED')
    return summary

def inspect(api,transport,state_reader=public_state,quote_reader=quote):
    initial_state=state_reader();before=capture(api)
    quotes=[];probe_error=None
    for sku in TARGETS:
        try:quotes.append(quote_reader(sku,transport))
        except ProbeError as error:
            code=str(error);probe_error=code if re.fullmatch('[A-Z0-9_]{1,90}',code) else 'PRIVATE_PROBE_FAILED'
            break
    after=capture(api);final_state=state_reader()
    require(before==after,'RUNTIME_CHANGED_DURING_PROBE')
    require(initial_state==final_state,'SOURCE_CHANGED_DURING_PROBE')
    return {'schema':'conectatech.alex.read-only-r16.v1','ok':probe_error is None,'error':probe_error,'at_utc':datetime.now(timezone.utc).isoformat(),'source_sha256':SOURCE,'cut_date':'2026-12-07','sequence':16,'public_state_sha256':initial_state,'modules_sha256':before['modules'],'runtime_flags':before['flags'],'runtime_stable':True,'public_source_stable':True,'quotes':quotes,'scope':'LIVE GET previews use the shared validated catalog and ALEX quote helpers; no chat/outbound delivery claimed.','source_identity_in_HTML':False,'exact_source_proof':'Official state identity plus current-cut quotes and captured runtime route; no invented HTML source-SHA field.','worker_puts':0,'inventory_publications':0,'order_writes':0,'outbound_messages':0,'Factory_invocations':0,'private_bodies_recorded':False,'extra_cost_usd':0}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--sdk',required=True);parser.add_argument('--transport',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
    require(os.environ.get('GITHUB_REF')==BRANCH,'ORIGINAL_BRANCH_REQUIRED')
    require(os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','FREE_ONLY_CONFIRMATION_REQUIRED')
    require(os.environ.get('ALEX_READ_ONLY_AUTHORIZATION')=='DG_R16_ALEX_READ_ONLY_GET2','READ_ONLY_AUTHORIZATION_REQUIRED')
    require(os.environ.get('PILOT_TOKEN'),'PRIVATE_TOKEN_REQUIRED')
    sdk=load_sdk(args.sdk);api=readonly_client(sdk,os.environ.get('CLOUDFLARE_ACCOUNT_ID'),os.environ.get('CLOUDFLARE_API_TOKEN'))
    report=inspect(api,args.transport)
    out=Path(args.output);out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'schema':report['schema'],'ok':report['ok'],'error':report['error'],'source_sha256':SOURCE,'quotes_verified':len(report['quotes']),'worker_puts':0,'private_bodies_recorded':False}))
    if not report['ok']:raise SystemExit(1)

if __name__=='__main__':
    try:main()
    except Exception as error:
        code=str(error) if isinstance(error,ProbeError) and re.fullmatch('[A-Z0-9_]{1,90}',str(error)) else 'ALEX_READ_ONLY_PROBE_FAILED'
        print(json.dumps({'ok':False,'error':code,'worker_puts':0,'private_bodies_recorded':False}));sys.exit(1)
