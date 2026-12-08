"""One GET-only preparation through the existing private job; no test execution."""
import ast,hashlib,json,os,subprocess,sys
from pathlib import Path
ROOT=Path(os.environ['CHECKOUT_APPROVED_REPO']).resolve()
EXEC=Path(os.environ['CHECKOUT_EXECUTOR_REPO']).resolve()
OUT=Path(os.environ['CHECKOUT_EXECUTION_OUTPUT']).resolve()
sys.path.insert(0,str(ROOT/'automatizacion'))
from scoped_content import CFClient,SCRIPT,same_bundle,same_json
def require(value,code):
    if not value:raise RuntimeError(code)
class ReadOnlyClient(CFClient):
    def request(self,path,method='GET',data=None,content_type=None):
        require(method=='GET' and data is None and path in {SCRIPT+'/settings',SCRIPT+'/content/v2'},'READ_ONLY_SCOPE_REQUIRED')
        return super().request(path,method,data,content_type)
    def put_bundle(self,*args):raise RuntimeError('READ_ONLY_WRITES_FORBIDDEN')
def sha(b):return hashlib.sha256(b).hexdigest()
def scope():
    require(sys.argv[1:]==['--prepare'],'READ_ONLY_PREPARATION_MODE_REQUIRED')
    require(os.environ.get('GITHUB_REF')=='refs/heads/automatizacion/piloto-cloud-3sku-20261015' and os.environ.get('GITHUB_EVENT_NAME')=='push' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','READ_ONLY_ENVIRONMENT_REQUIRED')
    git=lambda *a:subprocess.check_output(['git',*a],cwd=EXEC,text=True).strip()
    require(git('rev-parse','HEAD')==os.environ.get('GITHUB_SHA') and git('rev-parse','HEAD^')=='bf210ac66b94036a3a95830748948fdba0b6e351','READ_ONLY_EXECUTION_REVISION_CHANGED')
    require(set(git('diff-tree','--no-commit-id','--name-only','-r','HEAD').splitlines())=={'.github/workflows/central-593.yml','.github/scripts/checkout-pr396-run.py'},'READ_ONLY_EXECUTION_DELTA_CHANGED')
    from github_revision_read import read_authenticated_revision
    require(read_authenticated_revision()==os.environ['GITHUB_SHA'],'READ_ONLY_PILOT_REVISION_CHANGED')
def main():
    report={'operation':'pr396-current-compatibility-read-only','run_id':os.environ.get('GITHUB_RUN_ID'),'worker_puts':0,'synthetic_posts':0,'previous_attempt':'46487571615','preserved_counters':{'installation_puts':1,'synthetic_post_attempts':0,'reversion_puts':1},'public_checkout_enabled':False,'cost_additional_usd':0}
    try:
        scope()
        source=ROOT/'automatizacion/revision-checkout/ventana-20261129/ejecutor-renovado.py'
        require(sha(source.read_bytes())=='d51f4305bbf5e7c0c622d4d57b48c9427fcbf0be6ac72dbf3552cf84be072f2e','CORRECTED_EXECUTOR_IDENTITY_CHANGED')
        tree=ast.parse(source.read_text())
        evaluator=next(ast.literal_eval(n.value)for n in tree.body if isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='SOURCE_EVAL'for t in n.targets))
        api=ReadOnlyClient(os.environ['CLOUDFLARE_ACCOUNT_ID'],os.environ['CLOUDFLARE_API_TOKEN'])
        settings=api.get_settings();bundle=api.get_bundle()
        report['active_modules_sha256']={p.name:sha(p.body)for p in bundle.parts}
        names={'central-source.mjs','central-data.mjs','central-enrichment.mjs','source-attestations.mjs','shared-hub.mjs','checkout-shared-source.mjs'}
        bodies={p.name:p.body.decode()for p in bundle.parts if p.name in names};require(set(bodies)==names,'CURRENT_SOURCE_LAYOUT_CHANGED')
        child=subprocess.run(['node','--experimental-vm-modules','--input-type=module','-e',evaluator],input=json.dumps(bodies),capture_output=True,text=True,timeout=100,env={'PATH':os.environ['PATH']})
        observed=json.loads(child.stdout);report['effective_source']=observed
        require(child.returncode==0 and observed.get('sourceHash')=='d2c18c97de869e9235d4857d86094afb1ca5bdb80fea865a27e733dfb018fced' and observed.get('cutDate')=='2026-12-07' and observed.get('sourceGeneratedAt')=='2026-12-08T03:31:11.000Z','CURRENT_EFFECTIVE_SOURCE_NOT_VERIFIED')
        require(observed.get('product')=={'sku':'ADAP004','stock':11,'priceCents':350,'pvpCents':402},'CURRENT_ADAP004_CONDITIONS_CHANGED')
        code=r'''
const paths=[['/api/compra/catalogo',false],['/api/compra/admin/pedidos',true],['/api/compra/admin/prueba',false]];const rows=[];
for(const[path,anonymous]of paths){const response=await fetch('https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'+path,{method:'GET',redirect:'error',headers:{Accept:'application/json','Cache-Control':'no-cache',...(anonymous?{}:{Authorization:'Bearer '+process.env.PILOT_TOKEN}),...(path==='/api/compra/catalogo'?{Origin:'https://conectatech-ec.github.io'}:{})},signal:AbortSignal.timeout(25000)});const chunks=[];let n=0;for await(const p of response.body){n+=p.length;if(n>50000)throw Error();chunks.push(p);}let b={};try{b=JSON.parse(Buffer.concat(chunks).toString());}catch{}const allowed=new Set(['COMPRA_NO_HABILITADA','Unauthorized','RUTA_NO_DISPONIBLE']);rows.push({path,http:response.status,error:allowed.has(b.error)?b.error:null});}process.stdout.write(JSON.stringify(rows));
'''
        child=subprocess.run(['node','--input-type=module','-e',code],capture_output=True,text=True,timeout=90)
        require(child.returncode==0,'CURRENT_CLOSURE_READ_FAILED');rows=json.loads(child.stdout);report['closure']=rows
        require([r['http']for r in rows]==[503,401,404],'CURRENT_PUBLIC_CLOSURE_CHANGED')
        require(same_bundle(api.get_bundle(),bundle)and same_json(api.get_settings(),settings),'CURRENT_RUNTIME_DRIFT_DURING_READ');scope()
        report.update(status='CURRENT_COMPATIBILITY_READ_VERIFIED',stable_during_read=True,source_current_at_read=True)
    except Exception as e:
        known=str(e);report.update(status='READ_ONLY_BLOCKED',error=known if known.isupper()and len(known)<100 else 'READ_ONLY_PREPARATION_FAILED')
    OUT.mkdir(parents=True,exist_ok=True);(OUT/'receipt.json').write_text(json.dumps(report,indent=2)+'\n');print('PR396_COMPATIBILITY='+json.dumps(report,separators=(',',':')))
    if report['status']!='CURRENT_COMPATIBILITY_READ_VERIFIED':raise SystemExit(1)
if __name__=='__main__':main()
