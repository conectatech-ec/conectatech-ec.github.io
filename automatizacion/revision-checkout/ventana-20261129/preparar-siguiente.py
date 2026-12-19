"""PR396. Derivación offline y sin credenciales. Sin red, despacho ni autorización."""
from decimal import Decimal
import argparse, datetime as dt, difflib, hashlib, json, re, subprocess, tempfile, time
from pathlib import Path

PARENT='61e3b0a172a067820f0849582387b9150a837621'
PR='0a8bddc5008bc731fe97ab880a1af39dac3eeb63'
R23='7bc845919f4b549461124fb1890bec9e10ac819ae843c89dda4b8aad93ed3578'
OLD_PARENT='366f75ba92b2630d85ab3d65f5ec63de8dffe659'
OLD_ARTIFACT='623201b9a10ed3d7ec7c9d9f6eb72ea45501d873'
JOB='  prueba_privada_checkout_396:'
NEXT='  inspeccionar_observador_593:'
KEY='CT_PRIVATE_TEST_20261119_V1'
PINS={
    "pilot/central-593.yml":"65282bc98ba53c50e17cbf1626f3cf3aae04f7ede4865e3dd2ce26c10347727e",
    "pilot/checkout-pr396-run.py":"330face99e0ee06f4a2df5d758f407d89ed0747f22bee4a49900268dbe74910f",
    "pr/central-propuesto.yml":"7e9e3a8210b93ce66b4a607c7e98553cb24f8e87988b31329a77be673176c721",
    "pr/checkout-config.mjs":"291531ae313419e9f897fe639df956590d1c04490eafc17cbc4ec0f8965241c6",
    "pr/checkout-edge.mjs":"587ea5b9e1c0f13d7962d6ee6a11521c7a4761e63229f85aca8fbd5c5a2d8af0",
    "pr/checkout-entry.mjs":"006d39a5fcc8af90b521bc72a804050c184097787834b35cbc83f1fdad3a7d94",
    "pr/checkout-store.mjs":"ff71a6caa354900b742c5b4be0a2f9c06ed2116b4b64f9947ddceaa9de4a295d",
    "pr/ejecutor-renovado.py":"c73e768ee878a8333f7f81d8649c03a73c0f2bdb881ab8773b46ee7855ab18ed",
    "pr/mensaje-restauracion.txt":"7a876a7b01936adf05892362862f5c939386a4148e213a17713e1b05ef1dba0c",
    "pr/messenger-store.mjs":"d7a1607e09d98fa4705beb94d5353c57a636a6481a70ce6e23749e22334bf06e",
    "pr/prueba-privada.json":"3a0e449a17995f7737dc0a8169d669d65f97e3fb093b140edb50db15029286cd",
    "pr/prueba-privada.patch":"53329549ee9232425b78fc49a611c1eff97074eb4802bdbb1273c78ba4d2275f",
    "pr/resultado-46487571615.json":"e8d85610d48482f398e645ee462b400e90d30774a2df25a0f9566b31f7cbbc86",
    "pr/resultado-47995792869.json":"581d18d5420df277ee3ff957372a29d32d1b1bde60d555ea2aa0e7fde398846c",
    "pr/resultado-48612697994.json":"d34c801b8413250562a1bed1f0079b9cc84edc54d92e84203e83c2b92064dfa4",
    "pr/resultado-49725346610.json":"4343b29da235b863ccd44d584313c8154271c30f85daa335218be4b3acebd68a",
    "pr/resultado-compatibilidad-48466728465.json":"e9f7260b467e39bc14154e96d7313c2ceac48ac695db959019f8e1563cc2a8fa",
    "pr/shared-hub.mjs":"28ae989df0d67c49d9bb2a5da2c9ff817b7f289e6fdadcf9814ad677f5323985",
}
def check(ok,code):
    if not ok: raise ValueError(code)
def sha(t): return hashlib.sha256(t.encode()).hexdigest()
def dump(o): return json.dumps(o,ensure_ascii=False,indent=2)+'\n'
def one(t,a,b):
    check(t.count(a)==1,'ANCHOR_DRIFT '+a[:40])
    return t.replace(a,b)
def deployed(t):
    return t.replace("import catalog from './generated/catalogo.json' with {type:'json'};", "import catalog from './catalog.mjs';").replace("import attestations from './central/source-attestations.json' with {type:'json'};", "import attestations from './source-attestations.mjs';")
def inverse(files,patch):
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        for name,t in files.items():
            (root/name).parent.mkdir(parents=True,exist_ok=True)
            (root/name).write_text(t)
        def apply(*args):
            subprocess.run(['git','apply',*args,'-'],input=patch,text=True,cwd=root,check=True)
            return {name:(root/name).read_text() for name in files}
        before=apply('--reverse')
        check(apply()==files,'PATCH_ROUNDTRIP')
        return before

# Compute the candidate fingerprint with the actual function sources. No Worker,
# imports, storage or network. Only pinned module texts are evaluated.
NODE=r"""
const fs=require('node:fs'), {webcrypto}=require('node:crypto');
const data=JSON.parse(fs.readFileSync(0,'utf8'));
function read(k){return data[k].replace(/^import .*$/gm,'').replace(/^export /gm,'');}
const config=Function(read('checkout-config.mjs')+';return CHECKOUT_CONFIG')();
if(config.enabled!==false||config.deliveries.length||config.nationalShippingEnabled!==false)throw Error('PUBLIC');
const host=Function(read('messenger-store.mjs')+';return MessengerTestInbox')();
const digest=Function(read('checkout-edge.mjs')+';return checkoutDigest')();
const {checkoutFetch,checkoutInit}=Function(read('checkout-store.mjs')+';return {checkoutFetch,checkoutInit}')();
const {privateRuntimeFingerprint,privateEntryFingerprint}=Function('config','checkoutDigest','checkoutFetch','checkoutInit','crypto',
 read('checkout-entry.mjs')+';return {privateRuntimeFingerprint,privateEntryFingerprint}')(config,digest,checkoutFetch,checkoutInit,webcrypto);
Promise.all([privateRuntimeFingerprint(host),privateEntryFingerprint()]).then(x=>process.stdout.write(JSON.stringify(x)));
"""
def node(code,data):
    return subprocess.check_output(['node','-e',code],text=True,input=json.dumps(data),timeout=15).strip()

def static(root):
    d={}
    for path,h in PINS.items():
        s=(root/path).read_bytes().decode()
        check(sha(s)==h,'PIN_DRIFT '+path)
        d[Path(path).name]=s
    m=json.loads(d['prueba-privada.json'])
    prev=json.loads(d['resultado-49725346610.json'])
    check(m['idempotency_key']==KEY and [prev[k] for k in ['installation_puts','synthetic_post_attempts','reversion_puts']]==[4,0,4] and prev['other_modules_and_settings_preserved'] is True,'COUNTERS')
    a=m['runtime_attestation']
    check(a['entry_protocol']=='CT_PR396_ENTRY_V1' and
          json.loads(node(NODE,d))==[a['expected_fingerprint_sha256'],a['expected_entry_sha256']],'FINGERPRINT_BASE')
    proposed=d['central-propuesto.yml']
    base=d['central-593.yml']
    job=JOB+proposed.split(JOB)[1].split(NEXT)[0]
    current=JOB+base.split(JOB)[1].split(NEXT)[0]
    wf=one(base,current,one(job,OLD_PARENT,PARENT))
    runner=one(d['ejecutor-renovado.py'],OLD_PARENT,PARENT)
    # R23 is consumed. Deriving an artifact must never extend the write budget.
    check("cumulative_maximums={'installation_puts':4,'reversion_puts':4," in runner,'CLOSED_BUDGET')
    return d,m,wf,runner

def material(d,m,wf,runner):
    modules={'automatizacion/'+x['module']:d[x['module']] for x in m['modules']}
    original=inverse(modules,d['prueba-privada.patch'])
    for x in m['modules']:
        path='automatizacion/'+x['module']
        check(sha(deployed(original[path]))==x['before_sha256'] and sha(deployed(modules[path]))==x['candidate_sha256'],'DELTA '+path)
    patch=''
    new={}
    for path,body in [('.github/workflows/central-593.yml',wf),('.github/scripts/checkout-pr396-run.py',runner)]:
        new[path]=body
        old=d[Path(path).name]
        patch+=''.join(difflib.unified_diff(old.splitlines(True),body.splitlines(True),'a/'+path,'b/'+path))
    check(all(value==d[Path(path).name] for path,value in inverse(new,patch).items()),'PILOT_RESTORE')
    compile(runner,'offline','exec')
    return patch

def fresh(root,d,m):
    def read(name):
        raw=(root/'web'/name).read_bytes()
        check(raw==(root/'https'/name).read_bytes(),'PAGES_DRIFT '+name)
        return json.loads(raw)
    p=read('estado-ultimo-corte.json')
    cut=read('corte-comercial-publico-validado.json')
    e=cut['evidencia_checkout']
    r=p['revision_fuente']
    check(r['secuencia']>23 and e['source_sha256']!=R23 and (r['secuencia']!=24 or r['anterior_sha256']==R23),'NO_NEW_AUTHENTIC_REVISION')
    check(p['cobertura']['validados']==len(cut['productos']) and p['cobertura']['cantidad_retenidos']==len(p['cobertura']['retenidos']),'INCOMPLETE_COVERAGE')
    check(p['tipo_corte']=='comercial' and p['cobertura']==cut['cobertura'] and p['cobertura']['fuente_sha256']==p['origen_sha256'],'COVERAGE')
    q=cut['productos']['ADAP004']
    check(all(type(q[k]) is int and q[k]>0 for k in ['stock','promo_centavos','pvp_centavos']) and q['pvp_centavos']>=q['promo_centavos'],'ADAP004')
    check('ADAP004' not in json.dumps(p['cobertura']['retenidos']),'ADAP004_HELD')
    sales=read('catalogo-ventas.json')
    check(sales['fecha_corte']==e['cut_date'] and sales['fuente_sha256']==e['source_sha256'],'SALES_MIXED_SOURCE')
    row,=[x for x in sales['productos'] if x['sku']=='ADAP004']
    image=sales['presentation']['products']['ADAP004']['approved_media']
    check(row['stock']==q['stock'] and all(Decimal(str(row[k]))*100==q[v] for k,v in
          [('promo','promo_centavos'),('pvp','pvp_centavos')]) and row['url'].startswith('https://conectatech-ec.github.io/productos/')
          and image['url'].startswith('https://conectatech-ec.github.io/imagenes/adap004/') and re.fullmatch('[a-f0-9]{64}',image['sha256']),'SALES_ADAP004')
    # Validate projection, validator, revision, expiry and all signatures' coverage.
    # The actual private identity and source are still mandatory in --prepare and --run.
    js=r"""
const fs=require('node:fs'),{webcrypto}=require('node:crypto');
const {hub,p,cut}=JSON.parse(fs.readFileSync(0,'utf8'));
const verify=Function('crypto',hub.replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return publishedSourceEvidence')(webcrypto);
verify(p,cut,{source:{},products:[]}).then(e=>process.stdout.write(e.attestation_sha256));
"""
    check(node(js,dict(hub=d['shared-hub.mjs'],p=p,cut=cut))==e['attestation_sha256'],'ATTESTATION')
    t=dt.datetime.fromisoformat(e['expires_at'].replace('Z','+00:00'))
    expiry=int(t.timestamp())-300
    check(time.time()<expiry-1020,'NO_START_MARGIN')
    return dict(cut_date=e['cut_date'],sha256=e['source_sha256'],sequence=r['secuencia'],generated_at=e['generated_at'],
                expires_at=e['expires_at'],validator_commit=e['validator_commit'],attestation_sha256=e['attestation_sha256'],
                adap004=q,expiry=iso(expiry),start_before_exclusive=iso(expiry-1020))
def iso(n):return dt.datetime.fromtimestamp(n,dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def derive(root,stage,artifact=None):
    d,m,wf,runner=static(root)
    meta=dict(status='STATIC_ONLY_NOT_EXECUTABLE',authorization_granted=False,pr_input=PR,execution_parent=PARENT,
              consumed=[4,0,4],remaining_installation_authorizations=0,idempotency_key=KEY,public_checkout=False,
              restoration_message=d['mensaje-restauracion.txt'].strip(),prior_inputs_sha256=PINS)
    if stage!='static':
        s=fresh(root,d,m)
        old=m['source_preflight']
        until=s['expiry']
        for name in ['checkout-entry.mjs','prueba-privada.patch']:
            d[name]=one(d[name],m['expiry_utc'],until)
        fingerprint,entry=json.loads(node(NODE,d))
        check(re.fullmatch('[a-f0-9]{64}',fingerprint) and fingerprint!=m['runtime_attestation']['expected_fingerprint_sha256'],'NEW_RUNTIME_HASH')
        check(re.fullmatch('[a-f0-9]{64}',entry) and entry!=m['runtime_attestation']['expected_entry_sha256'],'NEW_ENTRY_HASH')
        att=dict(m['runtime_attestation'],expected_fingerprint_sha256=fingerprint,expected_entry_sha256=entry,
                 status='UNVERIFIED_PENDING_OWNER')
        att.pop('new_checks_passed',None)
        for mod in m['modules']:
            if mod['module']=='checkout-entry.mjs':mod['candidate_sha256']=sha(d[mod['module']])
        expiry=int(dt.datetime.fromisoformat(until.replace('Z','+00:00')).timestamp())
        for a,b in [(old['sha256'],s['sha256']),(old['cut_date'],s['cut_date']),('2026-12-16T04:54:37.000Z',s['generated_at']),
                    ('1797482977',str(expiry)),(m['expiry_utc'],until),(m['patch_sha256'],sha(d['prueba-privada.patch'])),
                    ('stock=11,priceCents=350,pvpCents=402','stock={stock},priceCents={promo_centavos},pvpCents={pvp_centavos}'.format(**s['adap004']))]:
            runner=one(runner,a,b)
        m={k:m[k] for k in ['schema','modules','idempotency_key','sku','synthetic_shipping_cents','public_checkout_enabled','public_deliveries','max_synthetic_orders','new_permissions','new_credentials','cost_additional_usd','preexisting_completed_test_check_required','precreation_protocol','source','synthetic_shipping_is_commercial_approval','required_puts_if_authorized','consumed_counters']}
        m.update(status='REVIEW_ONLY',authorization_granted=False,base_commit=PARENT,expiry_utc=until,source_preflight=s,
                 runtime_attestation=att,patch_sha256=sha(d['prueba-privada.patch']),previous_attempt=49725346610,
                 cumulative_maximums_after_approval=dict(installation_puts=4,synthetic_post_attempts=1,reversion_puts=4))
        meta.update(status='AWAIT_ARTIFACT_COMMIT',source=s,runtime_fingerprint=fingerprint,entry_fingerprint=entry)
        if stage=='review':
            check(re.fullmatch('[0-9a-f]{40}',artifact or '') and artifact not in (PR,PARENT,OLD_ARTIFACT),'ARTIFACT_REQUIRED')
            for name,body in [('checkout-entry.mjs',d['checkout-entry.mjs']),('prueba-privada.patch',d['prueba-privada.patch']),('prueba-privada.json',dump(m))]:
                check((root/'artifact'/name).read_bytes()==body.encode(),'ARTIFACT_DRIFT '+name)
            wf=one(wf,OLD_ARTIFACT,artifact)
            runner=one(runner,OLD_ARTIFACT,artifact)
            meta.update(status='REVIEW_ONLY_NO_GRANT',artifact_commit=artifact)
    patch=material(d,m,wf,runner)
    meta.update(modules=m['modules'],module_delta_sha256=sha(d['prueba-privada.patch']),workflow_sha256=sha(wf),wrapper_sha256=sha(runner),execution_delta_sha256=sha(patch))
    files={'revision.json':dump(meta)}
    if stage=='artifact': files.update({'checkout-entry.mjs':d['checkout-entry.mjs'],'prueba-privada.patch':d['prueba-privada.patch'],'prueba-privada.json':dump(m)})
    if stage=='review': files.update({'ejecucion-renovada.patch':patch,'central-propuesto.yml':wf,'ejecutor-renovado.py':runner})
    if stage=='static':
        files['delta-estatico.diff.txt']='PREVIEW ONLY / NO APLICAR\n'+patch.replace(OLD_ARTIFACT,'<ARTIFACT_PENDING>').replace(PINS['pr/prueba-privada.patch'],'<MODULE_DELTA_PENDING>').replace(m['source_preflight']['sha256'],'<SOURCE_PENDING>').replace('1797482977','<EXPIRY_PENDING>').replace(m['expiry_utc'],'<UNTIL_PENDING>').replace('2026-12-16T04:54:37.000Z','<GENERATED_PENDING>').replace('2026-12-15','<CUT_PENDING>').replace('stock=11,priceCents=350,pvpCents=402','<ADAP004_PENDING>')
        for k in ['workflow_sha256','wrapper_sha256','execution_delta_sha256','module_delta_sha256']:meta.pop(k)
        meta['note']='No aplicar la plantilla. Regenerar diff con el artefacto fijado. Sin ventana ni permiso.'
        meta['modules']=[dict(x,candidate_sha256=None) if x['module']=='checkout-entry.mjs' else x for x in m['modules']]
        meta.update(offline_delta_template_sha256=sha(files['delta-estatico.diff.txt']),reversible_base=True)
        files['revision.json']=dump(meta)
    if stage!='static': check(time.time()<expiry-1020,'NO_START_MARGIN')
    return files
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('stage',choices=['static','artifact','review'])
    parser.add_argument('inputs',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--artifact')
    args=parser.parse_args()
    files=derive(args.inputs,args.stage,args.artifact)
    args.output.mkdir(exist_ok=False)
    for name,body in files.items(): (args.output/name).write_text(body)
