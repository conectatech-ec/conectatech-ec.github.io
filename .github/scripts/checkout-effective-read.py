"""Read existing runtime/source/closure; no write or synthetic order operation."""
import importlib.util,json,os,subprocess,sys,time
from pathlib import Path
root=Path(os.environ['CHECKOUT_APPROVED_REPO']);sys.path.insert(0,str(root/'automatizacion'))
from scoped_content import CFClient,ScopedDeployer,same_bundle,same_json
from install_checkout import closure_probe
spec=importlib.util.spec_from_file_location('reviewed_executor',root/'automatizacion/revision-checkout/ventana-20261129/ejecutor-renovado.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
api=CFClient(os.environ['CLOUDFLARE_ACCOUNT_ID'],os.environ['CLOUDFLARE_API_TOKEN']);guard=ScopedDeployer(api)
capture=guard.capture();parts={p.name:p for p in capture['bundle'].parts}
names={'central-source.mjs','central-data.mjs','central-enrichment.mjs','source-attestations.mjs','shared-hub.mjs','checkout-shared-source.mjs'}
values={n:parts[n].body.decode() for n in names}
r=subprocess.run(['node','--experimental-vm-modules','--input-type=module','-e',m.SOURCE_EVAL],input=json.dumps(values),capture_output=True,text=True,timeout=100,env={'PATH':os.environ['PATH']})
observed=json.loads(r.stdout)
selected=['worker.mjs','shared-hub.mjs','checkout-entry.mjs','checkout-store.mjs','checkout-config.mjs','commercial-reception.mjs','observer-auth.mjs','observer-dispatch.mjs','source-attestations.mjs','messenger-store.mjs']
report={'operation':'checkout-effective-source-read-only','run_id':os.environ['GITHUB_RUN_ID'],'worker_puts':0,'synthetic_posts':0,'order_created':False,'effective_source':observed,'effective_source_read_ok':r.returncode==0,'selected_sha256':{n:m.digest(parts[n].body) for n in selected}}
closure_probe();report.update(public_checkout_http=503,admin_anonymous_http=401,authenticated_admin_disabled_http=503)
code="const r=await fetch('https://conectatech-comercial-piloto.conectatech-ecu.workers.dev/api/compra/admin/prueba',{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+process.env.PILOT_TOKEN},signal:AbortSignal.timeout(30000)});process.stdout.write(JSON.stringify({status:r.status}));"
p=subprocess.run(['node','--input-type=module','-e',code],capture_output=True,text=True,timeout=40);report['private_route_http']=json.loads(p.stdout)['status']
report['stable_during_read']=same_bundle(api.get_bundle(),capture['bundle']) and same_json(api.get_settings(),capture['settings'])
report['observed_at_utc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime());out=Path('checkout-effective-read');out.mkdir(exist_ok=True);(out/'receipt.json').write_text(json.dumps(report,indent=2)+'\n')
print('CHECKOUT_EFFECTIVE_READ='+json.dumps(report,separators=(',',':')))
