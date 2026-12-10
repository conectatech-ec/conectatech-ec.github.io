"""GET-only compatibility preparation; no installation, no synthetic invocation."""
import ast,hashlib,json,os,subprocess,sys
from pathlib import Path
ROOT=Path(os.environ['CHECKOUT_APPROVED_REPO']).resolve()
EXEC=Path(os.environ['CHECKOUT_EXECUTOR_REPO']).resolve()
OUT=Path(os.environ['CHECKOUT_EXECUTION_OUTPUT']).resolve()
sys.path.insert(0,str(ROOT/'automatizacion'))
from scoped_content import CFClient,SCRIPT,same_bundle,same_json
def require(value,code):
    if not value:raise RuntimeError(code)
def sha(value):return hashlib.sha256(value).hexdigest()
class ReadOnlyClient(CFClient):
    def request(self,path,method='GET',data=None,content_type=None):
        require(method=='GET' and data is None and path in {SCRIPT+'/settings',SCRIPT+'/content/v2'},'READ_ONLY_SCOPE_REQUIRED')
        return super().request(path,method,data,content_type)
    def put_bundle(self,*args):raise RuntimeError('READ_ONLY_WRITES_FORBIDDEN')
def scope():
    require(sys.argv[1:]==['--prepare'],'READ_ONLY_PREPARATION_MODE_REQUIRED')
    require(os.environ.get('GITHUB_REF')=='refs/heads/automatizacion/piloto-cloud-3sku-20261015' and os.environ.get('GITHUB_EVENT_NAME')=='push' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','READ_ONLY_ENVIRONMENT_REQUIRED')
    git=lambda *args:subprocess.check_output(['git',*args],cwd=EXEC,text=True).strip()
    require(git('rev-parse','HEAD')==os.environ.get('GITHUB_SHA') and git('rev-parse','HEAD^')=='f044cd8e998c4fd26420f145b7379bcdebd37cd0','READ_ONLY_EXECUTION_REVISION_CHANGED')
    require(set(git('diff-tree','--no-commit-id','--name-only','-r','HEAD').splitlines())=={'.github/workflows/central-593.yml','.github/scripts/checkout-pr396-run.py'},'READ_ONLY_EXECUTION_DELTA_CHANGED')
    from github_revision_read import read_authenticated_revision
    require(read_authenticated_revision()==os.environ['GITHUB_SHA'],'READ_ONLY_PILOT_REVISION_CHANGED')
def main():
    report=dict(operation='pr396-r20-reader-candidate-memory-only-compatibility',run_id=os.environ.get('GITHUB_RUN_ID'),worker_puts=0,synthetic_posts=0,previous_attempt='47995792869',preserved_counters=dict(installation_puts=2,synthetic_post_attempts=0,reversion_puts=2),public_checkout_enabled=False,cost_additional_usd=0)
    try:
        scope()
        raw=(ROOT/'automatizacion/revision-checkout/resultado-47995792869.json').read_bytes()
        require(sha(raw)=='581d18d5420df277ee3ff957372a29d32d1b1bde60d555ea2aa0e7fde398846c','HISTORICAL_RECEIPT_CHANGED')
        source=ROOT/'automatizacion/revision-checkout/ventana-20261129/ejecutor-renovado.py'
        require(sha(source.read_bytes())=='64d43f0845140ac8f646d321b4e4b089254bcc3dfe3b87cd28c192437e743b2c','SUPPORT_EXECUTOR_IDENTITY_CHANGED')
        tree=ast.parse(source.read_text())
        evaluator=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='SOURCE_EVAL' for t in n.targets))
        evaluator=evaluator.replace('const codes=[',"const codes=['SHARED_HUB_ATTESTATION_PRODUCT',")
        evaluator=evaluator.replace('product:p?{sku:p.sku,stock:p.stock,priceCents:p.priceCents,pvpCents:p.pvpCents}:null','product:p?{sku:p.sku,stock:p.stock,priceCents:p.priceCents,pvpCents:p.pvpCents}:null,checkout_product_count:s.products.length,checkout_in_stock_count:s.products.filter(p=>p.stock>0).length,negative_stock_blocked_skus:effective.products.filter(p=>p.blocked_reasons?.includes(\"SHARED_STOCK_INVALID\")).map(p=>p.sku),negative_stock_skus_excluded:effective.products.filter(p=>p.blocked_reasons?.includes(\"SHARED_STOCK_INVALID\")).every(p=>!s.products.some(q=>q.sku===p.sku))')
        fn=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='store_target_evidence')
        ns={};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<validated-store-target>','exec'),ns)
        api=ReadOnlyClient(os.environ['CLOUDFLARE_ACCOUNT_ID'],os.environ['CLOUDFLARE_API_TOKEN'])
        settings=api.get_settings();bundle=api.get_bundle()
        report['active_modules_sha256']={p.name:sha(p.body) for p in bundle.parts}
        report['store_binding_check']=ns['store_target_evidence'](settings)
        require(report['store_binding_check']['target_verified'],'CURRENT_STORE_BINDING_TARGET_UNVERIFIED')
        names={'central-source.mjs','central-data.mjs','central-enrichment.mjs','source-attestations.mjs','shared-hub.mjs','checkout-shared-source.mjs'}
        bodies={p.name:p.body.decode() for p in bundle.parts if p.name in names};require(set(bodies)==names,'CURRENT_SOURCE_LAYOUT_CHANGED')
        def evaluate(values):
            return subprocess.run(['node','--experimental-vm-modules','--input-type=module','-e',evaluator],input=json.dumps(values),capture_output=True,text=True,timeout=100,env={'PATH':os.environ['PATH']})
        child=evaluate(bodies);before=json.loads(child.stdout);report['effective_source_before']=before
        require(child.returncode!=0 and before.get('error')=='SHARED_HUB_ATTESTATION_PRODUCT','NEGATIVE_STOCK_ATTESTATION_BLOCK_NOT_REPRODUCED')
        hub=bodies['shared-hub.mjs']
        require(sha(hub.encode())=='10ebe491335d008fec039e43b1ce7547d9ed45c69f2b6230b92ff8125b7018a9' and hub.count('||q.stock<0')==1,'READER_DELTA_IDENTITY_CHANGED')
        bodies['shared-hub.mjs']=hub.replace('||q.stock<0','')
        report['reader_candidate_sha256']=sha(bodies['shared-hub.mjs'].encode())
        child=evaluate(bodies)
        observed=json.loads(child.stdout);report['effective_source']=observed
        require(observed.get('negative_stock_skus_excluded') is True and len(observed.get('negative_stock_blocked_skus',[]))==1,'NEGATIVE_STOCK_ISOLATION_NOT_PROVEN')
        report['reader_delta_memory_only']=True
        require(child.returncode==0 and observed.get('sourceHash')=='6dc387eaa73ace6a3aa4255573f43d04993efb2e3a794241d8525cbbb58251ed' and observed.get('cutDate')=='2026-12-09' and observed.get('sourceGeneratedAt')=='2026-12-10T03:14:29.000Z','CURRENT_EFFECTIVE_SOURCE_NOT_VERIFIED')
        require(observed.get('product')=={'sku':'ADAP004','stock':11,'priceCents':350,'pvpCents':402},'CURRENT_ADAP004_CONDITIONS_CHANGED')
        code=r"""
const rows=[];
for(const[path,anonymous]of [['/api/compra/catalogo',false],['/api/compra/admin/pedidos',true],['/api/compra/admin/prueba',false]]){
 const r=await fetch('https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'+path,{method:'GET',redirect:'error',headers:{Accept:'application/json','Cache-Control':'no-cache',...(anonymous?{}:{Authorization:'Bearer '+process.env.PILOT_TOKEN}),...(path==='/api/compra/catalogo'?{Origin:'https://conectatech-ec.github.io'}:{})},signal:AbortSignal.timeout(25000)});
 const chunks=[];let n=0;for await(const p of r.body){n+=p.length;if(n>50000)throw Error();chunks.push(p);}
 let b={};try{b=JSON.parse(Buffer.concat(chunks).toString());}catch{}
 const safe=new Set(['COMPRA_NO_HABILITADA','Unauthorized','RUTA_NO_DISPONIBLE']);
 rows.push({path,http:r.status,error:safe.has(b.error)?b.error:null});
}process.stdout.write(JSON.stringify(rows));
"""
        child=subprocess.run(['node','--input-type=module','-e',code],capture_output=True,text=True,timeout=90)
        require(child.returncode==0,'CURRENT_CLOSURE_READ_FAILED');rows=json.loads(child.stdout);report['closure']=rows
        require([r['http'] for r in rows]==[503,401,404],'CURRENT_PUBLIC_CLOSURE_CHANGED')
        require(same_bundle(api.get_bundle(),bundle) and same_json(api.get_settings(),settings),'CURRENT_RUNTIME_DRIFT_DURING_READ');scope()
        report.update(status='CURRENT_COMPATIBILITY_READ_VERIFIED',stable_during_read=True,source_current_at_read=True)
    except Exception as error:
        code=str(error);report.update(status='READ_ONLY_BLOCKED',error=code if code.isupper() and len(code)<100 else 'READ_ONLY_PREPARATION_FAILED')
    OUT.mkdir(parents=True,exist_ok=True);(OUT/'receipt.json').write_text(json.dumps(report,indent=2)+'\n')
    print('PR396_FINAL_COMPATIBILITY='+json.dumps(report,separators=(',',':')))
    if report['status']!='CURRENT_COMPATIBILITY_READ_VERIFIED':raise SystemExit(1)
if __name__=='__main__':main()
