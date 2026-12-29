"""Proposed one-time provider metadata read. No Worker code, binding or data writes."""
import hashlib,json,os,re,sys,urllib.request,urllib.error
from pathlib import Path
ROOT=Path(os.environ.get('CHECKOUT_APPROVED_REPO','.')).resolve()
OUT=Path(os.environ.get('CHECKOUT_EXECUTION_OUTPUT','checkout-pr396-metadata')).resolve()
sys.path.insert(0,str(ROOT/'automatizacion'))
from scoped_content import CFClient,NoRedirect,same_json
WORKER='conectatech-comercial-piloto'
PATHS={'namespace_registry':'/workers/durable_objects/namespaces?per_page=1000&page=1',
       'deployments':'/workers/scripts/'+WORKER+'/deployments'}
RECEIPT_SHA='d34c801b8413250562a1bed1f0079b9cc84edc54d92e84203e83c2b92064dfa4'
class MetadataBlocked(Exception):pass
def require(ok,code):
    if not ok:raise MetadataBlocked(code)
class MetadataReader:
    def __init__(self,account,token,opener=None):
        require(re.fullmatch(r'[a-f0-9]{32}',account or '') and bool(token),'METADATA_CONFIGURATION_REQUIRED')
        self.base='https://api.cloudflare.com/client/v4/accounts/'+account
        self.token=token
        self.opener=opener or urllib.request.build_opener(NoRedirect())
        self.requests=0
    def read(self,kind):
        require(kind in PATHS,'METADATA_ENDPOINT_NOT_AUTHORIZED')
        req=urllib.request.Request(self.base+PATHS[kind],method='GET',
            headers={'Authorization':'Bearer '+self.token,'Accept':'application/json','Cache-Control':'no-cache'})
        self.requests+=1
        try:
            with self.opener.open(req,timeout=30) as response:
                raw=response.read(2000001)
                require(response.status==200 and len(raw)<=2000000,'METADATA_RESPONSE_INVALID')
                body=json.loads(raw)
        except MetadataBlocked:raise
        except urllib.error.HTTPError as error:
            raise MetadataBlocked('METADATA_HTTP_'+str(error.code)) from None
        except Exception:raise MetadataBlocked('METADATA_READ_FAILED') from None
        require(isinstance(body,dict) and body.get('success') is True,'METADATA_PROVIDER_RESPONSE_INVALID')
        return body.get('result')
def safe_result(settings,namespaces,deployments):
    bindings=settings.get('bindings',[])
    matches=[b for b in bindings if isinstance(b,dict) and b.get('name')=='MESSENGER_TEST_INBOX']
    require(len(matches)==1 and matches[0].get('type')=='durable_object_namespace','METADATA_BINDING_NOT_UNIQUE')
    target=matches[0].get('namespace_id')
    require(re.fullmatch(r'[a-f0-9]{32}',target or ''),'METADATA_BOUND_NAMESPACE_ID_INVALID')
    require(isinstance(namespaces,list),'METADATA_NAMESPACE_LIST_INVALID')
    found=[n for n in namespaces if isinstance(n,dict) and n.get('id')==target]
    require(len(found)==1,'METADATA_BOUND_NAMESPACE_NOT_RETURNED')
    n=found[0]
    require(isinstance(n.get('script'),str) and isinstance(n.get('class'),str),'METADATA_NAMESPACE_OWNER_UNAVAILABLE')
    result={'namespace_found':True,'provider_script_matches_expected_worker':n['script']==WORKER,
        'provider_class_matches_expected_class':n['class']=='MessengerTestInbox',
        'sqlite_backend':n.get('use_sqlite') is True,
        'store_runtime_identified':False}
    result['provider_namespace_target_verified']=all(result[k] for k in (
        'namespace_found','provider_script_matches_expected_worker','provider_class_matches_expected_class','sqlite_backend'))
    rows=deployments.get('deployments') if isinstance(deployments,dict) else deployments
    require(isinstance(rows,list) and 0<len(rows)<=100,'METADATA_DEPLOYMENTS_INVALID')
    latest=max(rows,key=lambda d:str(d.get('created_on','')) if isinstance(d,dict) else '')
    require(isinstance(latest,dict) and isinstance(latest.get('versions'),list),'METADATA_DEPLOYMENT_VERSIONS_INVALID')
    versions=latest['versions']
    require(0<len(versions)<=100,'METADATA_DEPLOYMENT_VERSIONS_INVALID')
    require(all(isinstance(v,dict) and re.fullmatch(r'[a-f0-9-]{16,64}',v.get('version_id','')) and
        isinstance(v.get('percentage'),(int,float)) and not isinstance(v.get('percentage'),bool) and
        0<=v['percentage']<=100 for v in versions),'METADATA_DEPLOYMENT_VERSIONS_INVALID')
    result['active_versions_count']=len(versions)
    result['single_full_traffic_version']=len(versions)==1 and versions[0]['percentage']==100
    result['version_set_sha256']=hashlib.sha256(json.dumps(sorted(
        (v['version_id'],v['percentage']) for v in versions),separators=(',',':')).encode()).hexdigest()
    return result
def main():
    report={'schema':'conectatech.pr396.provider-metadata-read.v1','source_run':48612697994,
        'execution_run':os.environ.get('GITHUB_RUN_ID'),'worker_application_gets':0,'worker_puts':0,
        'synthetic_post_attempts':0,'historical_counters':{'installation_puts':3,'synthetic_post_attempts':0,'reversion_puts':3},
        'public_checkout_enabled':False,'cost_additional_usd':0}
    try:
        require(sys.argv[1:]==['--read-provider-metadata'],'METADATA_MODE_NOT_AUTHORIZED')
        require(os.environ.get('GITHUB_REF')=='refs/heads/automatizacion/piloto-cloud-3sku-20261015' and
            os.environ.get('GITHUB_EVENT_NAME')=='push' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and
            os.environ.get('CF_FREE_ONLY_CONFIRMED')=='true','METADATA_EXECUTION_CONTEXT_REQUIRED')
        control=json.loads((ROOT/'automatizacion/revision-checkout/ventana-20261129/autorizacion-prueba-renovada.json').read_text())
        require(control.get('provider_metadata_read_proposal',{}).get('authorization_granted') is True,
            'METADATA_EXPLICIT_AUTHORIZATION_REQUIRED')
        raw=(ROOT/'automatizacion/revision-checkout/resultado-48612697994.json').read_bytes()
        require(hashlib.sha256(raw).hexdigest()==RECEIPT_SHA,'METADATA_SOURCE_RECEIPT_CHANGED')
        old=json.loads(raw)
        require(tuple(old.get(k) for k in ('installation_puts','synthetic_post_attempts','reversion_puts'))==(3,0,3)
            and old.get('other_modules_and_settings_preserved') is True,'METADATA_SOURCE_RESTORATION_NOT_VERIFIED')
        account=os.environ.get('CLOUDFLARE_ACCOUNT_ID');token=os.environ.get('CLOUDFLARE_API_TOKEN')
        original=CFClient(account,token);before=original.get_settings()
        reader=MetadataReader(account,token)
        result=safe_result(before,reader.read('namespace_registry'),reader.read('deployments'))
        require(same_json(before,original.get_settings()),'METADATA_SETTINGS_DRIFT')
        report.update(status='READ_ONLY_METADATA_COMPLETED',provider_checks=result,metadata_gets=reader.requests,
            original_settings_gets=2,private_values_exported=False)
    except Exception as error:
        report.update(status='READ_ONLY_METADATA_BLOCKED',error=str(error) if isinstance(error,MetadataBlocked)
            else 'METADATA_PREPARATION_FAILED_DETAILS_WITHHELD')
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'provider-metadata-diagnostic.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,separators=(',',':')))
    if report['status']!='READ_ONLY_METADATA_COMPLETED':raise SystemExit(1)
if __name__=='__main__':main()
