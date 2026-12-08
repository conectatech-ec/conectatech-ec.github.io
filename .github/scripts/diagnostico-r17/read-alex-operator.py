"""One-off original operator simulator: two internal turns, no deployment/outbound."""
import argparse, hashlib, importlib.util, json, os, re, subprocess, sys, urllib.request
from datetime import datetime, timezone
from pathlib import Path

BRANCH='refs/heads/automatizacion/piloto-cloud-3sku-20261015'
WORKER_SCRIPT='/workers/scripts/conectatech-comercial-piloto'
SOURCE='f7e10d63d9506abd5e84905a4b319f7f1ba0aaec36de1c64d8bfb62fdbe362e8'
PUBLIC='https://conectatech-ec.github.io/datos-593/estado-ultimo-corte.json'
PIN={'scoped_content.py':'fd4d2e717a0e65a03aa8d1ba94b7ff6d0b13548f41d084acd5c0295a9b17c13d','scoped_policy.py':'3aa71b602ccdb9f3d3917a674dc8b697898d1c542256a6e280ce5aa76fda4d7b','central-http.mjs':'eeaa847164b5e1e40a177cadadda30fb542b1f8e3cb482b6dd47003641462b8a'}
TARGETS={'TELF001':(15591,19488)}
ROUTE_PINS={
 'alex.mjs':{'ced6737ee9b8659782646032a998ec30aae82057df7d08936673eebf8a9fbaf8'},
 'messenger-store.mjs':{'f77dd1a5e253beef8a52fdd3a43b01f4e995c68953566f7c3052c6eb099c3047'},
 'observer-auth.mjs':{'a8a947ca7d6168d93b7738d949a7d4b143765475f16de2c6c3d2c5d4a8958723'},
 'checkout-entry.mjs':{'218f1495d3c1f4c03166bc3cfb9280810bfd088a23c45aab40e9f221351f7cb5'},
 'shared-hub.mjs':{'10ebe491335d008fec039e43b1ce7547d9ed45c69f2b6230b92ff8125b7018a9'},
 'central-source.mjs':{'70f808ec82d8d5999dfc67373bc038632421de046f62193fc9a56c5cd82ca8f4'},
 'alex-catalog.mjs':{'eb856a9b8711d9aa6a3ca63c43b9212f4501c54c948a96e39a676f08cb1eb3aa'},
 'worker.mjs':{'191f36e0a34b65033616592e95a733766ac633202d550f451eaefe13e701496d'},
 'alex-store.mjs':{'3921a50542324fea3342097d981d570a8b88bd8a6d7d8980b5e94b480cbaadff'},
}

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
    require(state.get('origen_sha256')==SOURCE and state.get('fecha_corte')=='2026-12-08' and state.get('revision_fuente',{}).get('secuencia')==17,'PUBLIC_R17_REQUIRED')
    return sha(raw)

def git_blob(raw):return hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()

def capture(api,expected_pins=ROUTE_PINS):
    settings=api.get_settings();bundle=api.get_bundle()
    modules={part.name:sha(part.body) for part in bundle.parts}
    git_blobs={part.name:git_blob(part.body) for part in bundle.parts}
    required={'central-source.mjs','worker.mjs','shared-hub.mjs','alex-catalog.mjs','alex-store.mjs','alex.mjs','messenger-store.mjs','observer-auth.mjs','checkout-entry.mjs'}
    relevant={'LIVE_DATA','FREE_TIER_VERIFIED','ALEX_ENABLED','CATALOG_FIRST','META_INGRESS_ENABLED','META_MODE'}
    allowed_flag_values={'true','false','development-only','development','production','disabled'}
    flags={b['name']:b.get('text') if b.get('text') in allowed_flag_values else 'UNEXPECTED_VALUE_NOT_RECORDED' for b in settings.get('bindings',[]) if b.get('name') in relevant and b.get('type')=='plain_text'}
    checks={'unique_modules':len(modules)==len(bundle.parts),'required_modules':required<=modules.keys(),'original_entrypoint':bundle.entrypoint=='worker.mjs','live_free':flags.get('LIVE_DATA')=='true' and flags.get('FREE_TIER_VERIFIED')=='true','pinned_route_modules':all(modules.get(name) in pins for name,pins in expected_pins.items())}
    # Whole pinned public bodies establish the executable branch, including prior
    # observer/checkout handlers. Additional checks document the precise route.
    text={part.name:part.body.decode('utf-8',errors='replace') for part in bundle.parts if part.name in required}
    worker=text.get('worker.mjs','');prefix="if(path==='/alex/chat'&&req.method==='POST'){";suffix="if(path==='/alex/collaborators'"
    start=worker.find(prefix);end=worker.find(suffix,start) if start>=0 else -1
    route=worker[start:end] if start>=0 and end>start else ''
    checks['operator_namespace_route']=worker.count(prefix)==1 and "idFromName('alex-demo-'+b.session_id)" in route and "fetch('https://inbox/alex/chat',{method:'POST',body:JSON.stringify(b)})" in route
    store=text.get('alex-store.mjs','');start=store.find(prefix);end=store.find('\n return null;',start) if start>=0 else -1
    store_route=store[start:end] if start>=0 and end>start else ''
    checks['operator_catalog_only_route']=bool(store_route) and "if(!box.name.startsWith('alex-demo-'))" in store_route and "sharedHub:box.env.LIVE_DATA==='true'" in store_route and "b.catalog_only===true?{...box.env,AI:null}:box.env" in store_route and 'outbound_enabled:false' in store_route
    error=None
    for name,code in [('unique_modules','RUNTIME_MODULE_DUPLICATE'),('required_modules','ALEX_RUNTIME_MODULES_REQUIRED'),('original_entrypoint','ORIGINAL_ENTRYPOINT_REQUIRED'),('live_free','LIVE_FREE_CATALOG_REQUIRED'),('pinned_route_modules','PUBLIC_ROUTE_PIN_MISMATCH'),('operator_namespace_route','ORIGINAL_OPERATOR_NAMESPACE_ROUTE_REQUIRED'),('operator_catalog_only_route','ORIGINAL_OPERATOR_CATALOG_ROUTE_REQUIRED')]:
        if not checks[name]:error=code;break
    return {'modules':modules,'git_blob_sha1':git_blobs,'entrypoint':bundle.entrypoint,'flags':flags,'settings_sha256':sha(json.dumps(settings,sort_keys=True,separators=(',',':')).encode()),'guards':checks,'preflight_error':error}

def operator_probe(transport,runner=subprocess.run):
    require(sha(Path(transport).read_bytes())==PIN['central-http.mjs'],'ORIGINAL_TRANSPORT_SHA_MISMATCH')
    script=Path(__file__).with_name('probe-alex-operator.mjs')
    # The child captures raw authenticated bodies only in RAM and emits sanitized facts.
    result=runner(['node',str(script),str(transport)],capture_output=True,text=True,timeout=210)
    try:summary=json.loads(result.stdout)
    except Exception:raise ProbeError('PRIVATE_PROBE_OUTPUT_INVALID') from None
    require(isinstance(summary,dict) and isinstance(summary.get('requests_attempted'),int) and 0<=summary['requests_attempted']<=2,'PRIVATE_PROBE_OUTPUT_INVALID')
    require(set(summary)<=set('ok requests_attempted internal_conversation_turns_confirmed isolated_sessions_created quotes error observed worker_puts inventory_publications order_writes outbound_messages Factory_invocations operator_memory_written private_bodies_recorded'.split()),'PRIVATE_PROBE_FIELDS_INVALID')
    require(all(summary.get(k)==0 for k in ['worker_puts','inventory_publications','order_writes','outbound_messages','Factory_invocations']) and summary.get('private_bodies_recorded') is False,'PRIVATE_PROBE_MUTATION_DENIED')
    if result.returncode or summary.get('ok') is not True:
        code=summary.get('error');summary['error']=code if isinstance(code,str) and re.fullmatch('[A-Z0-9_]{1,90}',code) else 'PRIVATE_PROBE_FAILED'
        summary['ok']=False;return summary
    require(summary['requests_attempted']==summary.get('internal_conversation_turns_confirmed')==2 and summary.get('isolated_sessions_created')==1 and summary.get('operator_memory_written') is True,'PRIVATE_PROBE_COUNTS_INVALID')
    quotes=summary.get('quotes');require(isinstance(quotes,list) and len(quotes)==2,'PRIVATE_PROBE_QUOTES_INVALID')
    seen=set()
    for q in quotes:
        require(isinstance(q,dict) and q.get('sku') in TARGETS and q.get('kind') in {'cash','card'},'PRIVATE_PROBE_TARGET_INVALID')
        pair=(q['sku'],q['kind']);require(pair not in seen,'PRIVATE_PROBE_DUPLICATE_TARGET');seen.add(pair)
        expected=TARGETS[q['sku']][0 if q['kind']=='cash' else 1]
        require(q.get('price_centavos')==expected and q.get('source_sha256')==SOURCE and q.get('inventory_cut_date')=='2026-12-08' and q.get('quote_current') is True and q.get('generative') is False and q.get('outbound_enabled') is False,'PRIVATE_PROBE_FACTS_INVALID')
    return summary

def inspect(api,transport,state_reader=public_state,probe_reader=operator_probe,expected_pins=ROUTE_PINS):
    initial_state=state_reader();before=capture(api,expected_pins)
    summary=None;probe_error=before['preflight_error']
    if probe_error is None:
        try:
            summary=probe_reader(transport)
            if not summary.get('ok'):probe_error=summary.get('error','PRIVATE_PROBE_FAILED')
        except ProbeError as error:
            code=str(error);probe_error=code if re.fullmatch('[A-Z0-9_]{1,90}',code) else 'PRIVATE_PROBE_FAILED'
    after=capture(api,expected_pins);final_state=state_reader()
    runtime_stable=before==after;source_stable=initial_state==final_state
    if not runtime_stable:probe_error='RUNTIME_CHANGED_DURING_PROBE'
    if not source_stable:probe_error='SOURCE_CHANGED_DURING_PROBE'
    return {'schema':'conectatech.alex.operator-r17.v1','ok':probe_error is None,'error':probe_error,'at_utc':datetime.now(timezone.utc).isoformat(),'source_sha256':SOURCE,'cut_date':'2026-12-08','sequence':17,'public_state_sha256':initial_state,'modules_sha256':before['modules'],'modules_git_blob_sha1':before['git_blob_sha1'],'runtime_flags':before['flags'],'route_guards':before['guards'],'runtime_stable':runtime_stable,'public_source_stable':source_stable,'operator':summary,'scope':'Original private operator simulator only; at most two deterministic internal turns in one fresh session. No customer message delivery claimed.','worker_puts':0,'inventory_publications':0,'order_writes':0,'outbound_messages':0,'Factory_invocations':0,'private_bodies_recorded':False,'extra_cost_usd':0}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--sdk',required=True);parser.add_argument('--transport',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
    require(os.environ.get('GITHUB_REF')==BRANCH,'ORIGINAL_BRANCH_REQUIRED')
    require(os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','FREE_ONLY_CONFIRMATION_REQUIRED')
    require(os.environ.get('ALEX_SIMULATOR_AUTHORIZATION')=='DG_R17_ALEX_SIMULATOR_TWO_QUOTES','OPERATOR_AUTHORIZATION_REQUIRED')
    require(os.environ.get('PILOT_TOKEN'),'PRIVATE_TOKEN_REQUIRED')
    sdk=load_sdk(args.sdk);api=readonly_client(sdk,os.environ.get('CLOUDFLARE_ACCOUNT_ID'),os.environ.get('CLOUDFLARE_API_TOKEN'))
    report=inspect(api,args.transport)
    out=Path(args.output);out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'schema':report['schema'],'ok':report['ok'],'error':report['error'],'source_sha256':SOURCE,'quotes_verified':len((report['operator'] or {}).get('quotes',[])),'worker_puts':0,'private_bodies_recorded':False}))
    if not report['ok']:raise SystemExit(1)

if __name__=='__main__':
    try:main()
    except Exception as error:
        code=str(error) if isinstance(error,ProbeError) and re.fullmatch('[A-Z0-9_]{1,90}',str(error)) else 'ALEX_READ_ONLY_PROBE_FAILED'
        print(json.dumps({'ok':False,'error':code,'worker_puts':0,'private_bodies_recorded':False}));sys.exit(1)
