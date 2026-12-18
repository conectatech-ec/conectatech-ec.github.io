"""Execute the owner's pinned PR396 delta through the original scoped transport.

The only deployable bytes come from APPROVED_COMMIT. Captures remain encrypted;
source evaluation uses the live modules in RAM and never substitutes data.
"""
import base64, gzip, hashlib, hmac, json, os, re, secrets, signal, subprocess, sys, time, urllib.error, urllib.request
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path

APPROVED_COMMIT = '565b74cc28421d4a1cb30eb5ae31d42e4108ac00'
PATCH_SHA = 'a29dee5aa133c4cf17b0487ccc44ae88cce99dcd22fbb11c56b8f17c9612033e'
SOURCE_SHA = 'bf3af68132a646f89b61e1aecb664047498f6559711588f7c0f105ac40b60f82'
EXPIRY = 1797625445  # 2026-12-18T20:24:05Z
SOURCE_GENERATED = '2026-12-17T20:29:05.000Z'
BASE = 'https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'
ROOT = Path(os.environ.get('CHECKOUT_APPROVED_REPO', '.')).resolve()
OUT = Path(os.environ.get('CHECKOUT_EXECUTION_OUTPUT', 'checkout-pr396-evidence')).resolve()
sys.path.insert(0, str(ROOT / 'automatizacion'))
from scoped_content import CFClient, ScopedDeployer, Bundle, NoRedirect, same_bundle, same_json, encode_bundle
from install_checkout import cipher, pack_capture, unpack_capture

RUNTIME_ADOPTION_SECONDS = 360
RUNTIME_RECHECK_SECONDS = 60
RUNTIME_PROBE_SECONDS = 10
RUNTIME_MAX_ATTEMPTS = 20
ENTRY_MAX_ATTEMPTS = 5
ENTRY_PROBE_PATH = '/api/compra/admin/pedidos'
ENTRY_PROTOCOL = 'CT_PR396_ENTRY_V1'
RUNTIME_RETRY_SECONDS = (2, 4, 8, 16, 30)
RECOVERY_RESERVE_SECONDS = 300
ORDER_VERIFY_SECONDS = 180
PRE_POST_RESERVE_SECONDS = RECOVERY_RESERVE_SECONDS + ORDER_VERIFY_SECONDS
PRE_STATE_RESERVE_SECONDS = PRE_POST_RESERVE_SECONDS + RUNTIME_RECHECK_SECONDS + 60
START_RESERVE_SECONDS = 60 + RUNTIME_ADOPTION_SECONDS + PRE_STATE_RESERVE_SECONDS

class Blocked(Exception): pass
class ReadinessDeadline(BaseException): pass

@contextmanager
def readiness_deadline(seconds,error_code='STORE_RUNTIME_ADOPTION_TIMEOUT'):
    # Only read-only checks run under this alarm; recovery runs after removal.
    require(signal.getitimer(signal.ITIMER_REAL)[0]==0,'READINESS_TIMER_ALREADY_ACTIVE')
    previous=signal.getsignal(signal.SIGALRM)
    def expired(*unused):raise ReadinessDeadline()
    signal.signal(signal.SIGALRM,expired)
    signal.setitimer(signal.ITIMER_REAL,seconds)
    try:yield
    except ReadinessDeadline:raise Blocked(error_code) from None
    finally:
        signal.setitimer(signal.ITIMER_REAL,0)
        signal.signal(signal.SIGALRM,previous)
def require(ok, code):
    if not ok: raise Blocked(code)
def digest(body): return hashlib.sha256(body).hexdigest()
def load(path): return json.loads(Path(path).read_text())
def require_remaining(seconds):
    value=os.environ.get('CHECKOUT_JOB_DEADLINE_EPOCH','')
    require(re.fullmatch(r'[0-9]{10,12}',value) is not None,'WORKFLOW_JOB_DEADLINE_REQUIRED')
    require(time.time()<min(EXPIRY,int(value))-seconds,
        'AUTHORIZED_WINDOW_CLOSED_OR_RECOVERY_MARGIN_INSUFFICIENT')
def save(report):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT/'receipt.json').write_text(json.dumps(report, indent=2)+'\n')
def initial():
    return dict(schema='conectatech.pr396.remote.v1', approved_commit=APPROVED_COMMIT,
        patch_sha256=PATCH_SHA, run_id=os.environ.get('GITHUB_RUN_ID'),
        worker='conectatech-comercial-piloto', installation_puts=4, reversion_puts=4,
        synthetic_post_attempts=0, continuation_installation_puts=0, continuation_reversion_puts=0,
        continuation_synthetic_post_attempts=0, previous_attempt_run='49725346610',
        previous_receipt_sha256='4343b29da235b863ccd44d584313c8154271c30f85daa335218be4b3acebd68a',
        cumulative_maximums={'installation_puts':4,'reversion_puts':4,'synthetic_post_attempts':1},
        public_checkout_enabled=False, cost_additional_usd=0)
def permission(fresh=True,minimum_remaining=RECOVERY_RESERVE_SECONDS):
    require(os.environ.get('GITHUB_REF')=='refs/heads/automatizacion/piloto-cloud-3sku-20261015'
        and os.environ.get('GITHUB_EVENT_NAME')=='push' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1'
        and os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true', 'EXECUTION_SCOPE_NOT_AUTHORIZED')
    require(subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==APPROVED_COMMIT,
        'APPROVED_COMMIT_MISMATCH')
    executor=Path(os.environ['CHECKOUT_EXECUTOR_REPO'])
    git=lambda *args: subprocess.check_output(['git',*args],cwd=executor,text=True).strip()
    require(git('rev-parse','HEAD')==os.environ.get('GITHUB_SHA') and git('rev-parse','HEAD^')=='61e3b0a172a067820f0849582387b9150a837621',
        'EXECUTION_COMMIT_OR_PARENT_CHANGED')
    require(set(git('diff-tree','--no-commit-id','--name-only','-r','HEAD').splitlines())=={
        '.github/workflows/central-593.yml','.github/scripts/checkout-pr396-run.py'},'EXECUTION_WRAPPER_SCOPE_CHANGED')
    if fresh:
        require_remaining(minimum_remaining)
        from github_revision_read import read_authenticated_revision
        require(read_authenticated_revision()==os.environ.get('GITHUB_SHA'),'AUTHORIZED_PILOT_REVISION_CHANGED')
def artifacts():
    permission(False)
    path=ROOT/'automatizacion/revision-checkout'
    m=load(path/'prueba-privada.json')
    require(digest((path/'prueba-privada.patch').read_bytes())==PATCH_SHA,'APPROVED_PATCH_MISMATCH')
    require(set(x['module'] for x in m['modules'])=={'checkout-entry.mjs','checkout-store.mjs','messenger-store.mjs','shared-hub.mjs'},'MODULE_SCOPE_CHANGED')
    replacements={}
    for item in m['modules']:
        body=(ROOT/'automatizacion'/item['module']).read_bytes()
        if item['module']=='messenger-store.mjs':
            body=body.replace(b"import catalog from './generated/catalogo.json' with {type:'json'};",b"import catalog from './catalog.mjs';")
        elif item['module']=='shared-hub.mjs':
            body=body.replace(b"import attestations from './central/source-attestations.json' with {type:'json'};",b"import attestations from './source-attestations.mjs';")
        require(digest(body)==item['candidate_sha256'],'APPROVED_MODULE_MISMATCH')
        replacements[item['module']]=body
    a=m.get('runtime_attestation',{})
    require(a.get('entry_protocol')==ENTRY_PROTOCOL and
        re.fullmatch(r'[a-f0-9]{64}',a.get('expected_entry_sha256','')) is not None,'ENTRY_RUNTIME_MANIFEST_INVALID')
    require(a.get('protocol')=='CT_PR396_RUNTIME_V1' and
        re.fullmatch(r'[a-f0-9]{64}',a.get('expected_fingerprint_sha256','')) is not None,'STORE_RUNTIME_MANIFEST_INVALID')
    return m,replacements
def candidate(before):
    m,replacements=artifacts(); original={p.name:p for p in before.parts}
    for item in m['modules']:
        require(item['module'] in original and digest(original[item['module']].body)==item['before_sha256'],
            'LIVE_MODULE_IDENTITY_MISMATCH')
    after=Bundle(before.entrypoint,tuple(replace(p,body=replacements[p.name],headers=tuple(
        (k,str(len(replacements[p.name])) if k.lower()=='content-length' else v) for k,v in p.headers))
        if p.name in replacements else p for p in before.parts))
    require(len(gzip.compress(encode_bundle(after)[0]))<3_000_000,'CHECKOUT_FREE_BUNDLE_LIMIT')
    return after
def client(): return CFClient(os.environ.get('CLOUDFLARE_ACCOUNT_ID'),os.environ.get('CLOUDFLARE_API_TOKEN'))

def record_provider_write(report,operation,observed):
    # Correlate the original transport's response with later probes, without
    # exporting private provider IDs or adding metadata requests.
    hashes={}
    if isinstance(observed,dict):
        for key in ('provider_version_id','provider_deployment_id'):
            value=observed.get(key)
            if isinstance(value,str) and re.fullmatch(r'[a-f0-9-]{16,64}',value):hashes[key+'_sha256']=digest(value.encode())
    report.setdefault('provider_writes',[]).append(dict(operation=operation,
        identities_observed=bool(hashes),identity_set_sha256=digest(json.dumps(hashes,sort_keys=True).encode()) if hashes else None,**hashes))
    save(report)

def restoration_message():
    return 'Restaurar job y wrapper protegidos PR396 [skip ci]\n'

SOURCE_EVAL = r'''
import vm from 'node:vm'; import path from 'node:path'; import {webcrypto} from 'node:crypto';
let input=''; for await(const c of process.stdin) input+=c;
const bodies=JSON.parse(input), modules=new Map();let effective=null;
const allowed=new Set(['datos-593/estado-ultimo-corte.json','datos-593/corte-comercial-publico-validado.json','exportaciones/catalogo-ventas.json']);
const fetcher=(url,options={})=>{const u=new URL(url);if(u.origin!=='https://conectatech-ec.github.io'||u.search||u.hash||!allowed.has(u.pathname.slice(1))||options.method&&options.method!=='GET')throw Error('SOURCE_READ_SCOPE_DENIED');return fetch(url,options);};
const context=vm.createContext({fetch:fetcher,Date,URL,AbortSignal,TextEncoder,crypto:webcrypto,structuredClone});
async function get(name){if(modules.has(name))return modules.get(name);if(!Object.hasOwn(bodies,name))throw Error('SOURCE_MODULE_NOT_CAPTURED');const m=new vm.SourceTextModule(bodies[name],{context,identifier:name});modules.set(name,m);await m.link((specifier,parent)=>{if(!specifier.startsWith('./'))throw Error('SOURCE_IMPORT_SCOPE_DENIED');return get(path.posix.normalize(path.posix.join(path.posix.dirname(parent.identifier),specifier)));});return m;}
try{const central=await get('central-source.mjs');await central.evaluate();const hub=await get('shared-hub.mjs');await hub.evaluate();const checkout=await get('checkout-shared-source.mjs');await checkout.evaluate();const s=await checkout.namespace.readCheckoutSource({central:central.namespace.central,readSharedHub:async(...args)=>{effective=await hub.namespace.readSharedHub(...args);return effective;},fetcher});const p=s.products.find(p=>p.sku==='ADAP004');process.stdout.write(JSON.stringify({cutDate:s.cutDate,sourceHash:s.sourceHash,sourceGeneratedAt:s.sourceGeneratedAt,sourceTimestampBasis:s.sourceTimestampBasis,product:p?{sku:p.sku,stock:p.stock,priceCents:p.priceCents,pvpCents:p.pvpCents}:null}));}catch(error){const codes=['SHARED_HUB_ATTESTATION_PRODUCT','SOURCE_MODULE_NOT_CAPTURED','SOURCE_IMPORT_SCOPE_DENIED','SOURCE_READ_SCOPE_DENIED','SHARED_HUB_VERSION_MISMATCH','SHARED_HUB_RELABELED_REPORT','SHARED_HUB_DATE','SHARED_HUB_SCHEMA','SHARED_HUB_UNAVAILABLE','SHARED_HUB_SIZE','SHARED_HUB_OLDER_THAN_LAST_VALID','SHARED_HUB_READ_FAILED','CENTRAL_SCHEMA','CENTRAL_DATE','CENTRAL_PRODUCT','CENTRAL_PRICE','CENTRAL_PRIVATE_FIELD','CHECKOUT_SOURCE_UNVERIFIED','CHECKOUT_SOURCE_UNAVAILABLE','CHECKOUT_SOURCE_SIZE','CHECKOUT_SOURCE_VERSION_MISMATCH','CHECKOUT_SOURCE_PRODUCT_MISMATCH','CHECKOUT_SOURCE_EMPTY'];const diagnostic=effective?{source_sha256:effective.source?.sha256,cut_date:effective.source?.cut_date,generated_at:effective.source?.generated_at,expires_at:effective.expires_at,timestamp_basis:effective.source?.timestamp_basis,shared_state:effective.shared_hub_status?.state,products:effective.products.length,blocked_products:effective.products.filter(p=>p.availability==='blocked'||p.blocked_reasons?.length).length,price_matches_true:effective.products.filter(p=>p.web?.price_matches===true).length,adap004:(()=>{const p=effective.products.find(p=>p.sku==='ADAP004');return p?{availability:p.availability,blocked_reasons:p.blocked_reasons,web_price_matches:p.web?.price_matches??null,has_product_url:!!p.web?.url?.startsWith('https://conectatech-ec.github.io/productos/'),has_product_image:!!(effective.presentation?.products?.[p.sku]?.approved_media?.url||p.web?.image_url)?.startsWith('https://conectatech-ec.github.io/imagenes/'),promo_cents:p.prices?.promo_cash_cents,pvp_cents:p.prices?.pvp_card_cents}:null;})()}:null;process.stdout.write(JSON.stringify({diagnostic,error:codes.includes(error.message)?error.message:'LIVE_SOURCE_EVALUATOR_INTERNAL_ERROR',error_type:['Error','TypeError','ReferenceError','SyntaxError'].includes(error.name)?error.name:'OtherError',node_code:['ERR_VM_MODULE_LINK_FAILURE','ERR_VM_MODULE_NOT_MODULE','ERR_MODULE_NOT_FOUND','ERR_VM_MODULE_STATUS'].includes(error.code)?error.code:null}));process.exitCode=1;}
'''
def source_preflight(capture,report):
    names={'central-source.mjs','central-data.mjs','central-enrichment.mjs','source-attestations.mjs',
           'shared-hub.mjs','checkout-shared-source.mjs'}
    values={p.name:p.body.decode() for p in capture['bundle'].parts if p.name in names}
    require(set(values)==names,'SOURCE_MODULE_LAYOUT_CHANGED')
    m,replacements=artifacts()
    reader=next(x for x in m['modules'] if x['module']=='shared-hub.mjs')
    require(digest(values['shared-hub.mjs'].encode())==reader['before_sha256'],'SOURCE_PREFLIGHT_ORIGINAL_READER_CHANGED')
    values['shared-hub.mjs']=replacements['shared-hub.mjs'].decode()
    report['source_preflight_reader']='APPROVED_CANDIDATE_IN_MEMORY'
    report['source_preflight_reader_sha256']=reader['candidate_sha256']
    result=subprocess.run(['node','--experimental-vm-modules','--input-type=module','-e',SOURCE_EVAL],
        input=json.dumps(values),capture_output=True,text=True,timeout=100,
        env={'PATH':os.environ['PATH']})
    try: observed=json.loads(result.stdout)
    except Exception: raise Blocked('LIVE_SOURCE_EVALUATION_FAILED') from None
    report['effective_source_preflight']=observed;save(report)
    require(result.returncode==0,observed.get('error','LIVE_SOURCE_EVALUATION_FAILED'))
    require(observed.get('cutDate')=='2026-12-17' and observed.get('sourceHash')==SOURCE_SHA,
        'EFFECTIVE_SOURCE_IDENTITY_MISMATCH')
    from scoped_policy import source_time
    require(source_time(observed.get('sourceGeneratedAt'))==source_time(SOURCE_GENERATED),
        'EFFECTIVE_SOURCE_GENERATION_NOT_ATTESTED')
    require(observed.get('product')==dict(sku='ADAP004',stock=11,priceCents=350,pvpCents=402),
        'ADAP004_AUTHORIZED_CONDITIONS_CHANGED')
    permission()
STATE_PROTOCOL = 'CT_PR396_STATE_V1'
STATE_GET_ATTEMPTS = 6
STATE_GET_DELAY_SECONDS = 2
STATE_GET_BUDGET_SECONDS = 60
STATE_ERROR_CODES = frozenset({'Not found','RUTA_NO_DISPONIBLE','Unauthorized','PRUEBA_PRIVADA_CERRADA',
    'COMPRA_NO_HABILITADA',
    'PRUEBA_RUNTIME_SOLICITUD_INVALIDA','PRUEBA_RUNTIME_NO_AUTORIZADA',
    'PEDIDO_PRUEBA_NO_ENCONTRADO','PRUEBA_PRIVADA_YA_CONSUMIDA','CIERRE_PRUEBA_PENDIENTE',
    'IDENTIDAD_PRUEBA_INVALIDA','CONSULTA_PRUEBA_FALLIDA','DEDUPLICACION_PRUEBA_FALLIDA',
    'FUENTE_PRUEBA_NO_VIGENTE','METODO_NO_DISPONIBLE'})
def http(path,method='GET',anonymous=False,diagnostic=None,runtime_nonce=None,timeout_seconds=75):
    require(path in {'/api/compra/admin/prueba','/api/compra/catalogo','/api/compra/admin/pedidos'},'HTTP_SCOPE_CHANGED')
    require(method=='GET' or path=='/api/compra/admin/prueba' and method=='POST','HTTP_METHOD_SCOPE_CHANGED')
    require(path!=ENTRY_PROBE_PATH or anonymous or runtime_nonce is not None,'ENTRY_NONCE_REQUIRED')
    require(runtime_nonce is None or path in {'/api/compra/admin/prueba',ENTRY_PROBE_PATH} and method=='GET' and not anonymous
        and isinstance(runtime_nonce,str) and re.fullmatch(r'[a-f0-9]{64}',runtime_nonce) is not None,'RUNTIME_GET_SCOPE_CHANGED')
    require(type(timeout_seconds) is int and 1<=timeout_seconds<=75,'HTTP_TIMEOUT_SCOPE_CHANGED')
    # The existing GET transport uses Node fetch; retain the same authenticated HTTPS semantics.
    # The Python urllib probe of /commercial/status returned 403 while the original Node transport returned 200.
    code=r"""
let text='';for await(const c of process.stdin)text+=c;const {path,method,anonymous,runtime_nonce,timeout_seconds}=JSON.parse(text);
const paths=new Set(['/api/compra/admin/prueba','/api/compra/catalogo','/api/compra/admin/pedidos']);
if(!paths.has(path)||!(method==='GET'||path==='/api/compra/admin/prueba'&&method==='POST')||anonymous&&path!=='/api/compra/admin/pedidos'||!process.env.PILOT_TOKEN)process.exit(2);
if(path==='/api/compra/admin/pedidos'&&!anonymous&&runtime_nonce===null)process.exit(2);
if(runtime_nonce!==null&&!(['/api/compra/admin/prueba','/api/compra/admin/pedidos'].includes(path)&&method==='GET'&&!anonymous&&/^[a-f0-9]{64}$/.test(runtime_nonce)))process.exit(2);
if(!Number.isInteger(timeout_seconds)||timeout_seconds<1||timeout_seconds>75)process.exit(2);
try{const response=await fetch('https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'+path,{method,redirect:'error',cache:'no-store',headers:{Accept:'application/json','Cache-Control':'no-cache, no-store',Pragma:'no-cache',...(!anonymous?{Authorization:'Bearer '+process.env.PILOT_TOKEN}:{}),...(runtime_nonce!==null?{'X-CT-PR396-Nonce':runtime_nonce}:{}),...(path==='/api/compra/catalogo'?{Origin:'https://conectatech-ec.github.io'}:{})},...(method==='POST'?{body:'{}'}:{}),signal:AbortSignal.timeout(timeout_seconds*1000)});
const chunks=[];let n=0;for await(const part of response.body){n+=part.byteLength;if(n>50000)throw Error();chunks.push(part);}let body={},json=true;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{json=false;}
const h=response.headers;
process.stdout.write(JSON.stringify({status:response.status,body,json,entry_protocol:h.get('X-CT-PR396-Entry'),store_protocol:h.get('X-CT-PR396-Store'),
  json_no_store:/^application\/json(?:;|$)/i.test(h.get('Content-Type')||'')&&h.get('Cache-Control')==='no-store',
  closed_admin_policy:h.get('Referrer-Policy')==='no-referrer'}));}catch{process.exitCode=1;}
"""
    try:
        child=subprocess.run(['node','--input-type=module','-e',code],input=json.dumps({'path':path,'method':method,'anonymous':anonymous,'runtime_nonce':runtime_nonce,'timeout_seconds':timeout_seconds}),capture_output=True,text=True,timeout=timeout_seconds+(2 if runtime_nonce is not None else 10))
    except subprocess.TimeoutExpired:raise Blocked('PRIVATE_HTTPS_TIMEOUT') from None
    require(child.returncode==0,'PRIVATE_HTTPS_TRANSPORT_FAILED')
    try:
        result=json.loads(child.stdout);body=result['body']
        require(isinstance(result['status'],int) and isinstance(body,dict),'PRIVATE_HTTPS_RESPONSE_INVALID')
        if diagnostic is not None:
            marker=lambda key: STATE_PROTOCOL if result.get(key)==STATE_PROTOCOL else 'UNRECOGNIZED' if result.get(key) is not None else None
            error=body.get('error')
            diagnostic.update(path=path,method=method,http_status=result['status'],json=result.get('json') is True,
                json_no_store=result.get('json_no_store') is True,closed_admin_policy=result.get('closed_admin_policy') is True,
                entry_protocol=marker('entry_protocol'),store_protocol=marker('store_protocol'),
                synthetic_test=body.get('syntheticTest') is True,
                error_code=error if isinstance(error,str) and error in STATE_ERROR_CODES else 'UNRECOGNIZED' if error is not None else None)
        return result['status'],body
    except Exception:raise Blocked('PRIVATE_HTTPS_RESPONSE_INVALID') from None

def closure():
    report=load(OUT/'receipt.json')
    observed=[]
    for path,anonymous,expected,code in [('/api/compra/catalogo',False,503,'COMPRA_NO_HABILITADA'),
        ('/api/compra/admin/pedidos',True,401,'Unauthorized')]:
        args=['node',str(ROOT/'automatizacion/scoped-http.mjs'),path]+(['--anonymous'] if anonymous else [])
        child=subprocess.run(args,capture_output=True,text=True,timeout=55)
        envelope=json.loads(child.stdout)
        body=json.loads(base64.b64decode(envelope['bytes_b64']))
        value=body.get('error'); allowed={'COMPRA_NO_HABILITADA','ORIGEN_NO_AUTORIZADO','Unauthorized','RUTA_NO_DISPONIBLE'}
        observed.append({'path':path,'http_status':envelope.get('status'),'error_code':value if value in allowed else 'UNEXPECTED_RESPONSE'})
        report['closure_preflight']=observed;save(report)
        require(not child.returncode and envelope.get('status')==expected and value==code,'CHECKOUT_CLOSURE_RESPONSE_MISMATCH')
def exact(api,bundle,settings):
    require(same_bundle(api.get_bundle(),bundle) and same_json(api.get_settings(),settings),'LIVE_RUNTIME_DRIFT')
def settled(api,bundle,settings):
    for attempt in range(6):
        if same_bundle(api.get_bundle(),bundle):
            require(same_json(api.get_settings(),settings),'LIVE_SETTINGS_DRIFT');return
        if attempt<5: time.sleep(2)
    raise Blocked('BUNDLE_PROPAGATION_NOT_VERIFIED')
def recover(api,capture,after,report):
    report['recovery_phase']='compare_runtime';save(report)
    actual=api.get_bundle();settings=api.get_settings()
    require(same_json(settings,capture['settings']),'REVERSION_SETTINGS_DRIFT')
    if same_bundle(actual,capture['bundle']):
        report['reversion']='original_bundle_verified_no_put_needed'
    else:
        require(same_bundle(actual,after),'REVERSION_RUNTIME_DRIFT')
        exact(api,after,capture['settings'])
        claim_continuation_put(report,'reversion_puts')
        report['recovery_phase']='restore_original_modules';save(report)
        record_provider_write(report,'recovery',api.put_bundle(capture['bundle']))
        settled(api,capture['bundle'],capture['settings'])
        report['reversion']='original_scoped_modules_verified'
    report['recovery_phase']='public_closure';save(report)
    closure()
    report['recovery_phase']='private_route_closure';save(report)
    # Never invoke an order lookup while waiting for the restored router.
    # A generic 404 cannot prove recovery on its own.
    check={}
    status,body=http(ENTRY_PROBE_PATH,diagnostic=check,runtime_nonce=secrets.token_hex(32),timeout_seconds=RUNTIME_PROBE_SECONDS)
    require(closed_entry(status,body,check),'ORIGINAL_ADMIN_GATE_NOT_RESTORED')
    check={}
    status,body=http('/api/compra/admin/prueba',diagnostic=check,runtime_nonce=secrets.token_hex(32),timeout_seconds=RUNTIME_PROBE_SECONDS)
    require(status==404 and body=={'error':'Not found'} and check.get('json_no_store') is True
        and check.get('entry_protocol') is None and check.get('store_protocol') is None,'PRIVATE_ROUTE_CLOSURE_NOT_VERIFIED')
    exact(api,capture['bundle'],capture['settings'])
    report['public_checkout_http']=503;report['admin_unauthorized_http']=401
    report['private_route_after_reversion_http']=status
    m,_=artifacts();report['restored_sha256']={x['module']:x['before_sha256'] for x in m['modules']}
    report['other_modules_and_settings_preserved']=True
    report['recovery_phase']='restoration_verified';save(report)

def failure_code(error):
    # Only local Blocked codes may reach the receipt. Provider exceptions, bodies,
    # tokens, URLs and arbitrary exception text are never serialized.
    value=str(error) if type(error) is Blocked else ''
    return value if re.fullmatch(r'[A-Z][A-Z0-9_]{0,99}',value) else 'REMOTE_EXECUTION_FAILED_DETAILS_WITHHELD'

def recorded_recovery(report,recovery):
    try:
        recovery()
    except BaseException as error:
        report.setdefault('recovery_checks',[]).append({
            'phase':report.get('recovery_phase','recovery'), 'code':failure_code(error), 'verified':False})
        report['status']='BLOCKED'
        report.setdefault('error',failure_code(error));save(report)
        raise
    else:
        report.setdefault('recovery_checks',[]).append({'phase':'restoration_verified','verified':True})
        save(report)

def finish_with_recovery(report,operation,recovery):
    primary=None
    try:
        return operation()
    except BaseException as error:
        primary=error
        report.setdefault('initial_failure',{'phase':report.get('phase','execution'),'code':failure_code(error)})
        report['status']='BLOCKED'
        report.setdefault('error',report['initial_failure']['code']);save(report)
        raise
    finally:
        save(report)
        try:
            recorded_recovery(report,recovery)
        except BaseException:
            # Preserve the original failure while retaining the independent
            # recovery failure. This does not retry or grant another PUT.
            if primary is None:raise

def store_target_evidence(settings):
    bindings=settings.get('bindings',[])
    matches=[b for b in bindings if isinstance(b,dict) and b.get('name')=='MESSENGER_TEST_INBOX'] if isinstance(bindings,list) else []
    binding=matches[0] if len(matches)==1 else {}
    result=dict(binding_unique=len(matches)==1,
        durable_namespace=binding.get('type')=='durable_object_namespace',
        expected_class=binding.get('class_name')=='MessengerTestInbox',
        self_script=binding.get('script_name') in (None,'','conectatech-comercial-piloto'),
        no_other_environment=binding.get('environment') in (None,''))
    result['target_verified']=all(result.values())
    # No namespace ID, configuration value, secret binding or module body leaves RAM.
    return result

def verify_store_target(capture,report):
    report['store_binding_check']=store_target_evidence(capture['settings']);save(report)
    require(report['store_binding_check']['target_verified'],'PRIVATE_STORE_BINDING_TARGET_UNVERIFIED')

def inspect_existing_backup():
    # Offline only: inspect the already encrypted capture from the failed attempt.
    # This mode never constructs CFClient, calls permission(), evaluates a source,
    # mutates receipt.json, or makes an HTTP/DO request.
    raw=(ROOT/'automatizacion/revision-checkout/resultado-47995792869.json').read_bytes()
    require(digest(raw)=='581d18d5420df277ee3ff957372a29d32d1b1bde60d555ea2aa0e7fde398846c',
        'DIAGNOSTIC_HISTORICAL_RECEIPT_CHANGED')
    receipt=json.loads(raw)
    require(str(receipt.get('run_id'))=='47995792869' and
        tuple(receipt.get(k) for k in ('installation_puts','synthetic_post_attempts','reversion_puts'))==(2,0,2),
        'DIAGNOSTIC_RECEIPT_SCOPE_CHANGED')
    sealed=(OUT/'backup.sealed.json').read_text()
    require(digest(sealed.encode())==receipt.get('backup_sealed_sha256'),'SEALED_BACKUP_CHANGED')
    capture=json.loads(cipher(sealed,opening=True))
    require(isinstance(capture,dict) and isinstance(capture.get('settings'),dict),'DIAGNOSTIC_CAPTURE_INVALID')
    result=dict(schema='conectatech.pr396.store-diagnostic.v1',run_id='47995792869',
        source_receipt_sha256=digest(raw),backup_sealed_sha256=digest(sealed.encode()),
        store_binding_check=store_target_evidence(capture['settings']),
        store_runtime_identified=False,
        worker_puts=0,worker_gets=0,synthetic_post_attempts=0,
        historical_counters={'installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2},
        execution_owner='Merchant Center ACTIVACION - WORK')
    (OUT/'store-diagnostic.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,separators=(',',':')))
PROTECTED_MODULES=frozenset({'worker.mjs','messenger-store.mjs','messenger-control.mjs',
    'checkout-entry.mjs','checkout-store.mjs','checkout-config.mjs','checkout-core.mjs','checkout-edge.mjs',
    'checkout-shared-source.mjs','central-source.mjs','central-data.mjs','central-enrichment.mjs',
    'source-attestations.mjs','shared-hub.mjs','commercial-reception.mjs','observer-auth.mjs','observer-dispatch.mjs'})
def verify_protected_modules(parts,current):
    expected=current['active_modules_sha256']
    require(all(n in parts and n in expected and digest(parts[n].body)==expected[n] for n in PROTECTED_MODULES),
        'CURRENT_PROTECTED_RUNTIME_IDENTITY_CHANGED')

def verify_prior_receipt():
    path=ROOT/'automatizacion/revision-checkout'
    first=(path/'resultado-46487571615.json').read_bytes()
    require(digest(first)=='e8d85610d48482f398e645ee462b400e90d30774a2df25a0f9566b31f7cbbc86','FIRST_RECEIPT_CHANGED')
    raw=(path/'resultado-47995792869.json').read_bytes()
    require(digest(raw)=='581d18d5420df277ee3ff957372a29d32d1b1bde60d555ea2aa0e7fde398846c','PRIOR_RECEIPT_CHANGED')
    raw=(path/'resultado-48612697994.json').read_bytes()
    require(digest(raw)=='d34c801b8413250562a1bed1f0079b9cc84edc54d92e84203e83c2b92064dfa4','LATEST_RECEIPT_CHANGED')
    p=json.loads(raw)
    require((p.get('installation_puts'),p.get('synthetic_post_attempts'),p.get('reversion_puts'))==(3,0,3)
        and p.get('other_modules_and_settings_preserved') is True,'PRIOR_COUNTERS_OR_RESTORATION_CHANGED')
    raw=(path/'resultado-49725346610.json').read_bytes()
    require(digest(raw)==initial()['previous_receipt_sha256'],'R23_RECEIPT_CHANGED')
    p=json.loads(raw)
    require(p.get('run_id')==initial()['previous_attempt_run'] and
        (p.get('installation_puts'),p.get('synthetic_post_attempts'),p.get('reversion_puts'))==(4,0,4)
        and p.get('other_modules_and_settings_preserved') is True and p.get('recovery_phase')=='restoration_verified'
        and p.get('original_module_sha256')==p.get('restored_sha256'),'R23_COUNTERS_OR_RESTORATION_CHANGED')

def claim_continuation_put(report,kind):
    require(kind in {'installation_puts','reversion_puts'},'CONTINUATION_PUT_KIND_INVALID')
    phase='continuation_'+kind
    approved=initial();baseline=approved[kind]
    require(report.get(kind)==baseline and report.get(phase)==0
        and report['cumulative_maximums']==approved['cumulative_maximums']
        and approved['cumulative_maximums'][kind]==baseline+1,'CONTINUATION_PUT_BUDGET_EXHAUSTED_OR_RESET')
    if kind=='reversion_puts':
        require(report.get('continuation_installation_puts')==1,'NO_CONTINUATION_INSTALLATION_TO_RECOVER')
    report[kind]=baseline+1;report[phase]=1;save(report)

def prepare():
    permission(minimum_remaining=START_RESERVE_SECONDS);verify_prior_receipt();m,_=artifacts()
    report=initial();save(report)
    require(report['installation_puts']<report['cumulative_maximums']['installation_puts'],'INSTALLATION_PERMISSION_CONSUMED')
    api=client();guard=ScopedDeployer(api)
    capture=guard.capture();verify_store_target(capture,report);candidate(capture['bundle'])
    installed=load(ROOT/'automatizacion/revision-checkout/resultado-44160098418.json')['delta_sha256']
    source_install=load(ROOT/'automatizacion/revision-checkout/resultado-fuente-45915507220.json')
    require(source_install.get('status')=='INSTALLED_VERIFIED_BY_INDEPENDENT_READ' and source_install.get('installed_sha256')=='10ebe491335d008fec039e43b1ce7547d9ed45c69f2b6230b92ff8125b7018a9','SOURCE_INSTALLATION_NOT_VERIFIED')
    installed['shared-hub.mjs']=source_install['installed_sha256']
    current=load(ROOT/'automatizacion/revision-checkout/resultado-compatibilidad-48466728465.json')
    # The historical installation dispatcher changed in authorized ALEX updates.
    # Pin its current independently authenticated identity; all 17 current pins are checked below.
    installed['worker.mjs']=current['active_modules_sha256']['worker.mjs']
    parts={p.name:p for p in capture['bundle'].parts}
    require(all(name in parts and digest(parts[name].body)==value for name,value in installed.items()),
        'INSTALLED_CHECKOUT_BASELINE_CHANGED')
    require(current.get('status')=='CURRENT_COMPATIBILITY_READ_VERIFIED' and current.get('stable_during_read') is True
        and current.get('worker_puts')==0 and current.get('synthetic_posts')==0
        and current.get('preserved_counters')=={'installation_puts':2,'synthetic_post_attempts':0,'reversion_puts':2},'CURRENT_COMPATIBILITY_RECEIPT_INVALID')
    verify_protected_modules(parts,current)
    # All other live modules/settings are captured and preserved by candidate(),
    # guard.check_before_put(), exact() and the specific rollback; never replace them from Git.
    report['original_module_sha256']={x['module']:digest(parts[x['module']].body) for x in m['modules']}
    report['live_baseline_verified']=True;save(report)
    closure();report.update(load(OUT/'receipt.json'));source_preflight(capture,report);guard.check_before_put(capture)
    sealed=cipher(json.dumps(pack_capture(capture),separators=(',',':')))
    (OUT/'backup.sealed.json').write_text(sealed)
    report.update(status='PREPARED_AUTHENTICATED',backup_sealed_sha256=digest(sealed.encode()))
    save(report)
def conclusive_existing_state(report,runtime_check):
    require(callable(runtime_check),'READINESS_RUNTIME_VERIFIER_REQUIRED')
    deadline=time.monotonic()+STATE_GET_BUDGET_SECONDS
    for attempt in range(1,STATE_GET_ATTEMPTS+1):
        permission();runtime_check()
        require(time.monotonic()<deadline,'EXISTING_SYNTHETIC_ROUTE_GET_BUDGET_EXHAUSTED')
        diagnostic={'attempt':attempt}
        status,existing=http('/api/compra/admin/prueba',diagnostic=diagnostic)
        report.setdefault('precreation_get_checks',[]).append(diagnostic)
        report['existing_test_http']=status;save(report)
        runtime_check()
        require(time.monotonic()<deadline,'EXISTING_SYNTHETIC_ROUTE_GET_BUDGET_EXHAUSTED')
        require(status!=404,'PRIVATE_STATE_ROUTE_UNRECOGNIZED')
        identified=(diagnostic.get('entry_protocol')==STATE_PROTOCOL and diagnostic.get('store_protocol')==STATE_PROTOCOL
            and diagnostic.get('json') is True)
        if (status==503 and diagnostic.get('entry_protocol')==STATE_PROTOCOL
            and diagnostic.get('store_protocol') is None and diagnostic.get('json') is True
            and existing.get('error')=='COMPRA_NO_HABILITADA'):
            diagnostic['store_state']='PUBLIC_CHECKOUT_GATE_ACTIVE';save(report)
        if identified and status in {200,503}:
            report['private_state_runtime_identified']=True;save(report)
            return status,existing
        require(status in {200,503} and existing.get('error')!='PRUEBA_PRIVADA_CERRADA',
            'EXISTING_SYNTHETIC_STATE_BLOCKS_CREATION')
        if attempt<STATE_GET_ATTEMPTS:time.sleep(STATE_GET_DELAY_SECONDS)
    if all(d.get('store_state')=='PUBLIC_CHECKOUT_GATE_ACTIVE' for d in report['precreation_get_checks'][-STATE_GET_ATTEMPTS:]):
        raise Blocked('PRIVATE_STORE_PUBLIC_GATE_ACTIVE')
    raise Blocked('EXISTING_SYNTHETIC_ROUTE_NOT_READY')

def run_once_or_verify(report,runtime_check):
    # Same installed authenticated verifier and permanent idempotency key.
    # A completed existing receipt is reused; any ambiguous response blocks creation.
    verify_store_runtime(report,runtime_check)
    report.update(phase='check_existing_synthetic_test');save(report)
    status,existing=conclusive_existing_state(report,runtime_check)
    if status==200:
        require(existing.get('syntheticTest') is True and existing.get('verifiedInSeparateRequest') is True
            and existing.get('allocation')=='cancelled' and existing.get('duplicatePrevented') is True
            and existing.get('orderCount')==1 and bool(existing.get('id')),'EXISTING_SYNTHETIC_RECEIPT_NOT_VERIFIED')
        report['existing_completed_test_reused']=True;save(report)
        return existing
    require(status==503 and existing.get('syntheticTest') is True
        and existing.get('error')=='PEDIDO_PRUEBA_NO_ENCONTRADO','EXISTING_SYNTHETIC_STATE_BLOCKS_CREATION')
    require(report.get('synthetic_post_attempts')==0,'SYNTHETIC_POST_ALREADY_CONSUMED')
    verify_store_runtime(report,runtime_check,wait_for_adoption=False)
    runtime_check();permission(minimum_remaining=PRE_POST_RESERVE_SECONDS)
    require(report.get('continuation_synthetic_post_attempts',0)==0,'CONTINUATION_SYNTHETIC_POST_ALREADY_CONSUMED')
    report.update(phase='synthetic_test',synthetic_post_attempts=1,continuation_synthetic_post_attempts=1);save(report)
    status,result=http('/api/compra/admin/prueba','POST')
    report['test_http']=status;save(report)
    require(status==200 and result.get('syntheticTest') is True,'SYNTHETIC_TEST_FAILED')
    require(result.get('quote')==200 and result.get('confirm')==201 and result.get('allocation')=='cancelled'
        and result.get('duplicatePrevented') is True and result.get('orderCount')==1,'SYNTHETIC_RESULT_NOT_VERIFIED')
    return result

def closed_entry(status,body,check):
    # Exact response of the authenticated, disabled checkoutAdmin route.
    # Never establishes identity, order absence or permission to proceed.
    return (status==503 and body=={'error':'COMPRA_NO_HABILITADA'}
        and check.get('path')==ENTRY_PROBE_PATH and check.get('method')=='GET'
        and check.get('json') is True and check.get('json_no_store') is True
        and check.get('closed_admin_policy') is True and check.get('entry_protocol') is None
        and check.get('store_protocol') is None)

def probe_entry(report,runtime_check,expected,reserve,attempt,started,wait_for_adoption):
    nonce=secrets.token_hex(32)
    permission(minimum_remaining=reserve);runtime_check()
    check={}
    status,body=http(ENTRY_PROBE_PATH,diagnostic=check,runtime_nonce=nonce,timeout_seconds=RUNTIME_PROBE_SECONDS)
    runtime_check();permission(minimum_remaining=reserve)
    legacy=closed_entry(status,body,check)
    identified=(status==200 and check.get('path')==ENTRY_PROBE_PATH and check.get('method')=='GET'
        and check.get('json') is True and check.get('json_no_store') is True
        and check.get('entry_protocol')==STATE_PROTOCOL and check.get('store_protocol') is None)
    challenge_ok=(set(body)=={'protocol','nonce','entrySha256','readOnly','proof'}
        and body.get('protocol')==ENTRY_PROTOCOL and body.get('nonce')==nonce and body.get('readOnly') is True)
    observed=body.get('entrySha256')
    valid_hash=isinstance(observed,str) and re.fullmatch(r'[a-f0-9]{64}',observed) is not None
    fingerprint_ok=valid_hash and hmac.compare_digest(observed,expected)
    proof=body.get('proof');token=os.environ.get('PILOT_TOKEN')
    signed=False
    if challenge_ok and valid_hash and token and isinstance(proof,str) and re.fullmatch(r'[a-f0-9]{64}',proof):
        message=json.dumps([ENTRY_PROTOCOL,'response',nonce,observed,ENTRY_PROBE_PATH,
            '/api/compra/admin/prueba',False,0,True],separators=(',',':'))
        signed=hmac.compare_digest(proof,hmac.new(token.encode(),('checkout:'+message).encode(),hashlib.sha256).hexdigest())
    report.setdefault('entry_runtime_checks',[]).append(dict(check,attempt=attempt,
        elapsed_seconds=round(time.monotonic()-started,3),wait_for_adoption=wait_for_adoption,
        closed_admin_response=legacy,expected_fingerprint_sha256=expected,
        observed_fingerprint_sha256=observed if valid_hash else None,challenge_verified=challenge_ok,
        signature_verified=signed,runtime_verified=identified and challenge_ok and fingerprint_ok and signed))
    save(report)
    if legacy:return False
    require(identified,'ENTRY_RUNTIME_NOT_IDENTIFIED')
    require(challenge_ok,'ENTRY_RUNTIME_CHALLENGE_NOT_VERIFIED')
    require(fingerprint_ok,'ENTRY_RUNTIME_FINGERPRINT_MISMATCH')
    require(signed,'ENTRY_RUNTIME_SIGNATURE_NOT_VERIFIED')
    return True

def verify_store_runtime(report,runtime_check,wait_for_adoption=True):
    # A fresh, signed response from the real DO is required every time. Never
    # trust an old report flag or the provider's bundle readiness alone.
    require(callable(runtime_check),'READINESS_RUNTIME_VERIFIER_REQUIRED')
    manifest,_=artifacts()
    expected=manifest['runtime_attestation']['expected_fingerprint_sha256']
    require(re.fullmatch(r'[a-f0-9]{64}',expected) is not None,'STORE_RUNTIME_MANIFEST_INVALID')
    entry=manifest['runtime_attestation']['expected_entry_sha256']
    require(re.fullmatch(r'[a-f0-9]{64}',entry) is not None,'ENTRY_RUNTIME_MANIFEST_INVALID')
    report['phase']='check_entry_runtime';save(report)
    budget=RUNTIME_ADOPTION_SECONDS if wait_for_adoption else RUNTIME_RECHECK_SECONDS
    reserve=PRE_STATE_RESERVE_SECONDS if wait_for_adoption else PRE_POST_RESERVE_SECONDS
    started=time.monotonic();deadline=started+budget
    with readiness_deadline(min(budget,RUNTIME_RECHECK_SECONDS),'ENTRY_RUNTIME_ADOPTION_TIMEOUT' if wait_for_adoption else 'ENTRY_RUNTIME_RECHECK_TIMEOUT'):
        # Share the same wall-clock, total GET cap and recovery reserve. No
        # second adoption window. The final check is single-shot for both.
        entry_deadline=min(deadline,started+RUNTIME_RECHECK_SECONDS)
        for used in range(1,ENTRY_MAX_ATTEMPTS+1):
            require(time.monotonic()<entry_deadline,'ENTRY_RUNTIME_ADOPTION_TIMEOUT')
            ready=probe_entry(report,runtime_check,entry,reserve,used,started,wait_for_adoption)
            require(time.monotonic()<entry_deadline,'ENTRY_RUNTIME_ADOPTION_TIMEOUT')
            if ready:break
            require(wait_for_adoption,'ENTRY_RUNTIME_NOT_IDENTIFIED')
            require(used<ENTRY_MAX_ATTEMPTS,'ENTRY_RUNTIME_ADOPTION_TIMEOUT')
            delay=RUNTIME_RETRY_SECONDS[used-1]
            require(time.monotonic()+delay<entry_deadline,'ENTRY_RUNTIME_ADOPTION_TIMEOUT')
            permission(minimum_remaining=reserve+delay)
            time.sleep(delay)
    report['phase']='check_store_runtime';save(report)
    remaining=deadline-time.monotonic()
    require(remaining>0,'STORE_RUNTIME_ADOPTION_TIMEOUT' if wait_for_adoption else 'STORE_RUNTIME_RECHECK_TIMEOUT')
    store_timeout='STORE_RUNTIME_ADOPTION_TIMEOUT' if wait_for_adoption else 'STORE_RUNTIME_RECHECK_TIMEOUT'
    with readiness_deadline(remaining,store_timeout):
        for attempt in range(1,RUNTIME_MAX_ATTEMPTS-used+1):
            require(time.monotonic()<deadline,store_timeout)
            if probe_store_runtime(report,runtime_check,expected,reserve,attempt,started,wait_for_adoption):
                require(time.monotonic()<deadline,store_timeout)
                return
            require(wait_for_adoption,'STORE_RUNTIME_NOT_IDENTIFIED')
            if attempt+used==RUNTIME_MAX_ATTEMPTS:break
            delay=min(RUNTIME_RETRY_SECONDS[min(attempt-1,len(RUNTIME_RETRY_SECONDS)-1)],max(0,deadline-time.monotonic()))
            permission(minimum_remaining=reserve+delay)
            require(delay>0,'STORE_RUNTIME_ADOPTION_TIMEOUT')
            time.sleep(delay)
    raise Blocked('STORE_RUNTIME_ADOPTION_TIMEOUT')

def probe_store_runtime(report,runtime_check,expected,reserve,attempt,started,wait_for_adoption):
    nonce=secrets.token_hex(32)
    permission(minimum_remaining=reserve);runtime_check()
    diagnostic={}
    status,body=http('/api/compra/admin/prueba',diagnostic=diagnostic,runtime_nonce=nonce,timeout_seconds=RUNTIME_PROBE_SECONDS)
    runtime_check();permission(minimum_remaining=reserve)
    observed=body.get('runtimeSha256')
    challenge_ok=body.get('nonce')==nonce
    fields_ok=(set(body)=={'protocol','nonce','runtimeSha256','objectName','publicCheckoutEnabled',
        'publicDeliveries','readOnly','proof'} and body.get('protocol')=='CT_PR396_RUNTIME_V1'
        and body.get('objectName')=='messenger-development' and body.get('publicCheckoutEnabled') is False
        and type(body.get('publicDeliveries')) is int and body['publicDeliveries']==0 and body.get('readOnly') is True)
    fingerprint_ok=isinstance(observed,str) and re.fullmatch(r'[a-f0-9]{64}',observed) is not None and hmac.compare_digest(observed,expected)
    proof_ok=False
    token=os.environ.get('PILOT_TOKEN')
    if (fields_ok and challenge_ok and fingerprint_ok and isinstance(body.get('proof'),str)
        and re.fullmatch(r'[a-f0-9]{64}',body['proof']) is not None and token):
        message=json.dumps(['CT_PR396_RUNTIME_V1','response',nonce,observed,'messenger-development',False,0,True],separators=(',',':'))
        signed=hmac.new(token.encode(),('checkout:'+message).encode(),hashlib.sha256).hexdigest()
        proof_ok=hmac.compare_digest(body['proof'],signed)
    identified=(diagnostic.get('json') is True and diagnostic.get('entry_protocol')==STATE_PROTOCOL
        and diagnostic.get('store_protocol')==STATE_PROTOCOL)
    legacy=(status==503 and diagnostic.get('json') is True and diagnostic.get('entry_protocol')==STATE_PROTOCOL
        and diagnostic.get('store_protocol') is None and body=={'error':'COMPRA_NO_HABILITADA'})
    writes=[r for r in report.get('provider_writes',[]) if r['operation']=='installation']
    report.setdefault('store_runtime_checks',[]).append(dict(diagnostic,
        attempt=attempt,elapsed_seconds=round(time.monotonic()-started,3),wait_for_adoption=wait_for_adoption,
        legacy_permanent_gate=legacy,provider_write_identity_sha256=writes[-1]['identity_set_sha256'] if writes else None,
        expected_fingerprint_sha256=expected,
        observed_fingerprint_sha256=observed if isinstance(observed,str) and re.fullmatch(r'[a-f0-9]{64}',observed) else None,
        challenge_verified=challenge_ok,signature_verified=proof_ok,
        runtime_verified=status==200 and identified and fields_ok and challenge_ok and fingerprint_ok and proof_ok))
    save(report)
    if legacy:return False
    require(status!=404,'PRIVATE_RUNTIME_ROUTE_UNRECOGNIZED')
    require(status==200 and identified,'STORE_RUNTIME_NOT_IDENTIFIED')
    require(fields_ok and challenge_ok,'STORE_RUNTIME_CHALLENGE_NOT_VERIFIED')
    require(fingerprint_ok,'STORE_RUNTIME_FINGERPRINT_MISMATCH')
    require(proof_ok,'STORE_RUNTIME_SIGNATURE_NOT_VERIFIED')
    return True

def execute(recovery_only=False):
    report=load(OUT/'receipt.json');api=client()
    sealed=(OUT/'backup.sealed.json').read_text()
    require(digest(sealed.encode())==report['backup_sealed_sha256'],'SEALED_BACKUP_CHANGED')
    capture=unpack_capture(json.loads(cipher(sealed,opening=True)));after=candidate(capture['bundle'])
    if recovery_only:
        if report.get('continuation_installation_puts'): recorded_recovery(report,lambda:recover(api,capture,after,report))
        return
    require(report.get('status')=='PREPARED_AUTHENTICATED' and report['installation_puts']==initial()['installation_puts']
        and report['cumulative_maximums']==initial()['cumulative_maximums']
        and report['installation_puts']<report['cumulative_maximums']['installation_puts']
        and report.get('continuation_installation_puts')==0,'EXECUTION_ALREADY_CONSUMED')
    guard=ScopedDeployer(api);guard.check_before_put(capture);source_preflight(capture,report)
    def operation():
        permission(minimum_remaining=START_RESERVE_SECONDS);report.update(phase='installation');claim_continuation_put(report,'installation_puts')
        record_provider_write(report,'installation',api.put_bundle(after))
        settled(api,after,capture['settings']);closure()
        exact(api,after,capture['settings']);permission()
        result=run_once_or_verify(report,lambda:exact(api,after,capture['settings']))
        status,verified=http('/api/compra/admin/prueba')
        require(status==200 and verified.get('verifiedInSeparateRequest') is True and verified.get('id')==result.get('id')
            and verified.get('allocation')=='cancelled' and verified.get('duplicatePrevented') is True
            and verified.get('orderCount')==1,'PERSISTENCE_OR_CANCELLATION_NOT_VERIFIED')
        report['synthetic_result']={k:result.get(k) for k in ('id','quote','confirm','admin','duplicatePrevented','orderCount','allocation','sourceHash','totalCents')}
        report['separate_admin_verification']=True;report['status']='REMOTE_TEST_PASSED'
    finish_with_recovery(report,operation,lambda:recover(api,capture,after,report))

if __name__=='__main__':
    if sys.argv[1]=='--restoration-message':
        print(restoration_message(),end='');sys.exit(0)
    if sys.argv[1]=='--inspect-existing-backup':
        try:inspect_existing_backup()
        except BaseException as error:
            # This read-only mode must not fall into the operational receipt
            # writer, even on a failure. Never overwrite the historical receipt.
            print(json.dumps({'status':'DIAGNOSTIC_BLOCKED','error':failure_code(error)}));sys.exit(1)
        sys.exit(0)
    try:
        if sys.argv[1]=='--prepare': prepare()
        elif sys.argv[1]=='--run': execute()
        elif sys.argv[1]=='--recover':
            if (OUT/'backup.sealed.json').exists(): execute(True)
        else: raise Blocked('EXECUTION_MODE_INVALID')
    except BaseException as error:
        report=load(OUT/'receipt.json') if (OUT/'receipt.json').exists() else initial()
        report['status']='BLOCKED'
        report.setdefault('error',failure_code(error))
        save(report);print(json.dumps(report,separators=(',',':')));sys.exit(1)
    if (OUT/'receipt.json').exists(): print((OUT/'receipt.json').read_text())
