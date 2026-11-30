// Private originals cache for the SAME 593 publisher. Never validates commerce.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const REPO='conectatech-ec/conectatech-ec.github.io';
export const BRANCH='automatizacion/piloto-cloud-3sku-20261015';
export const WORKFLOW='.github/workflows/publicar-corte-comercial-593.yml';
export const CONTRACT='CT593_SOURCE_CACHE_V1';
export const PREFIX='ct593-source-';
export const BUDGET=8*1024*1024;
export const MIRROR='datos-593/original-validado-cifrado.json';
const HASH=/^[a-f0-9]{64}$/;
const FAIL=code=>{throw new Error(code);};
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const readJSON=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const regular=p=>{try{const s=fs.lstatSync(p);return s.isFile()&&!s.isSymbolicLink();}catch{return false;}};
const output=(env,values)=>{if(env.GITHUB_OUTPUT)fs.appendFileSync(env.GITHUB_OUTPUT,Object.entries(values).map(([k,v])=>k+'='+String(v)).join('\n')+'\n');};
const event=data=>process.stdout.write(JSON.stringify(data)+'\n');

export function context(options,env=process.env,{assertOnly=false}={}){
 const branchAllowed=env.GITHUB_REF==='refs/heads/'+BRANCH||(assertOnly&&env.GITHUB_REF==='refs/heads/main');
 if(env.GITHUB_REPOSITORY!==REPO||!branchAllowed||(!assertOnly&&env.CF_FREE_ONLY_CONFIRMED!=='true'))FAIL('SOURCE_CACHE_SCOPE');
 if(!HASH.test(options.sha||''))FAIL('SOURCE_CACHE_SHA');
 const repo=fs.realpathSync(options.repo);
 fs.mkdirSync(options.work,{recursive:true,mode:0o700});
 const work=fs.realpathSync(options.work),relative=path.relative(repo,work);
 if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))FAIL('SOURCE_CACHE_PRIVATE_WORK');
 const state=readJSON(path.join(repo,'datos-593/estado-ultimo-corte.json'));
 if(!HASH.test(state.origen_sha256||''))FAIL('SOURCE_CACHE_PREVIOUS_SHA');
 return {repo,work,sha:options.sha,previous:state.origen_sha256,env,assertOnly};
}
const mutable=ctx=>{if(ctx.assertOnly)FAIL('SOURCE_CACHE_ASSERT_ONLY');};
function mirrorPath(ctx){
 const filename=path.join(ctx.repo,MIRROR),parent=path.dirname(filename);
 if(fs.realpathSync(parent)!==parent)FAIL('SOURCE_CACHE_PATH');
 if(fs.existsSync(filename)&&(!regular(filename)||fs.realpathSync(filename)!==filename))FAIL('SOURCE_CACHE_PATH');
 return filename;
}
export function mirror(ctx,expected=ctx.previous){
 const filename=mirrorPath(ctx);if(!fs.existsSync(filename))return null;
 if(fs.statSync(filename).size>1500000)FAIL('SOURCE_CACHE_ENVELOPE');
 const bytes=fs.readFileSync(filename),envelope=JSON.parse(bytes);
 if(envelope.source_sha256!==expected)FAIL('SOURCE_CACHE_CURRENT_BACKUP_MISMATCH');
 return {sha256:expected,cipher_sha256:digest(bytes),bytes,envelope};
}
export function writePrivate(filename,body){
 if(fs.existsSync(filename)&&!regular(filename))FAIL('SOURCE_CACHE_PATH');
 const fd=fs.openSync(filename,fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600);
 try{fs.writeFileSync(fd,body);fs.fchmodSync(fd,0o600);}finally{fs.closeSync(fd);}
}
export function validateBytes(raw,sha){
 if(!Buffer.isBuffer(raw)||raw.length<100||raw.length>1000000||raw.subarray(0,4).toString('hex')!=='504b0304'||digest(raw)!==sha)FAIL('SOURCE_CACHE_SOURCE_INTEGRITY');
 return raw;
}
function secret(env){if(typeof env.PILOT_TOKEN!=='string'||env.PILOT_TOKEN.length<16)FAIL('SOURCE_CACHE_KEY_REQUIRED');return Buffer.from(env.PILOT_TOKEN);}
function strict64(value,bytes){
 if(typeof value!=='string'||!value||value.length>2000000||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))FAIL('SOURCE_CACHE_ENVELOPE');
 const out=Buffer.from(value,'base64');
 if(out.toString('base64')!==value||(bytes!==undefined&&out.length!==bytes))FAIL('SOURCE_CACHE_ENVELOPE');
 return out;
}
export function seal(raw,sha,env=process.env){
 validateBytes(raw,sha);const salt=crypto.randomBytes(32),iv=crypto.randomBytes(12);
 const key=crypto.hkdfSync('sha256',secret(env),salt,Buffer.from(CONTRACT),32);
 const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(CONTRACT+'|'+sha));
 const ciphertext=Buffer.concat([cipher.update(raw),cipher.final()]);
 return {contract:CONTRACT,source_sha256:sha,algorithm:'AES-256-GCM-HKDF-SHA256',salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
}
export function unseal(envelope,sha,env=process.env){
 if(!envelope||Object.keys(envelope).sort().join(',')!=='algorithm,ciphertext,contract,iv,salt,source_sha256,tag'||envelope.contract!==CONTRACT||envelope.source_sha256!==sha||envelope.algorithm!=='AES-256-GCM-HKDF-SHA256')FAIL('SOURCE_CACHE_ENVELOPE');
 const salt=strict64(envelope.salt,32),iv=strict64(envelope.iv,12),tag=strict64(envelope.tag,16),encrypted=strict64(envelope.ciphertext);
 if(encrypted.length<100||encrypted.length>1000000)FAIL('SOURCE_CACHE_ENVELOPE');
 const key=crypto.hkdfSync('sha256',secret(env),salt,Buffer.from(CONTRACT),32);
 let raw;try{const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from(CONTRACT+'|'+sha));decipher.setAuthTag(tag);raw=Buffer.concat([decipher.update(encrypted),decipher.final()]);}catch{FAIL('SOURCE_CACHE_AUTHENTICITY');}
 return validateBytes(raw,sha);
}
export function apiReader(env=process.env,fetcher=fetch){
 if(!env.GITHUB_TOKEN)FAIL('SOURCE_CACHE_GITHUB_AUTH');
 return async suffix=>{
  if(!/^\/actions\/(?:artifacts(?:\/[0-9]+)?(?:\?(?:name=[A-Za-z0-9_-]+&)?per_page=100&page=[0-9]+)?|runs\/[0-9]+)$/.test(suffix))FAIL('SOURCE_CACHE_API_SCOPE');
  let response;try{response=await fetcher('https://api.github.com/repos/'+REPO+suffix,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'CONECTATECH-593-source-cache'}});}catch{FAIL('SOURCE_CACHE_GITHUB_READ');}
  if(!response.ok)FAIL('SOURCE_CACHE_GITHUB_HTTP_'+response.status);
  const text=await response.text();if(text.length>2000000)FAIL('SOURCE_CACHE_METADATA_LIMIT');
  try{return JSON.parse(text);}catch{FAIL('SOURCE_CACHE_GITHUB_JSON');}
 };
}
export async function verifyArtifact(artifact,sha,api){
 if(!artifact||!Number.isSafeInteger(artifact.id)||artifact.id<1||artifact.name!==PREFIX+sha||artifact.expired!==false||!Number.isSafeInteger(artifact.size_in_bytes)||artifact.size_in_bytes<100||artifact.size_in_bytes>2000000||!/^sha256:[a-f0-9]{64}$/.test(artifact.digest||'')||!Number.isSafeInteger(artifact.workflow_run?.id))FAIL('SOURCE_CACHE_ARTIFACT_IDENTITY');
 const run=await api('/actions/runs/'+artifact.workflow_run.id);
 if(run.id!==artifact.workflow_run.id||run.repository?.full_name!==REPO||run.head_repository?.full_name!==REPO||run.head_branch!==BRANCH||run.path!==WORKFLOW||run.event!=='workflow_dispatch')FAIL('SOURCE_CACHE_ARTIFACT_ORIGIN');
 return {id:artifact.id,name:artifact.name,digest:artifact.digest,run_id:run.id,size_in_bytes:artifact.size_in_bytes};
}
async function findArtifact(sha,api){
 const listing=await api('/actions/artifacts?name='+PREFIX+sha+'&per_page=100&page=1');
 if(!Array.isArray(listing.artifacts)||!Number.isSafeInteger(listing.total_count)||listing.total_count>100)FAIL('SOURCE_CACHE_ARTIFACT_LIST');
 const candidates=listing.artifacts.filter(x=>x.name===PREFIX+sha&&!x.expired).sort((a,b)=>b.id-a.id);
 for(const artifact of candidates){return await verifyArtifact(artifact,sha,api);}
 return null;
}
export async function budget(api){
 let bytes=0,pages=0,total=Infinity,seen=0;
 while(seen<total&&pages<20){
  const listing=await api('/actions/artifacts?per_page=100&page='+(++pages));
  if(!Array.isArray(listing.artifacts)||!Number.isSafeInteger(listing.total_count)||listing.total_count<0)FAIL('SOURCE_CACHE_ARTIFACT_LIST');
  total=listing.total_count;seen+=listing.artifacts.length;
  for(const a of listing.artifacts)if(typeof a.name==='string'&&a.name.startsWith(PREFIX)){
   if(typeof a.expired!=='boolean')return {bytes,can_upload:false,complete:false};
   if(!a.expired){if(!Number.isSafeInteger(a.size_in_bytes)||a.size_in_bytes<0)FAIL('SOURCE_CACHE_ARTIFACT_LIST');bytes+=a.size_in_bytes;}
  }
  if(bytes>BUDGET)return {bytes,can_upload:false,complete:seen>=total};
  if(!listing.artifacts.length)break;
 }
 // Reserve enough capacity for the largest allowed XLSX plus JSON/base64.
 return {bytes,can_upload:seen>=total&&bytes+1400000<=BUDGET,complete:seen>=total};
}
export async function lookup(ctx,api=apiReader(ctx.env)){
 mutable(ctx);
 const durable=mirror(ctx);
 if(durable){
  const selection={contract:CONTRACT,source_sha256:ctx.sha,previous_sha256:ctx.previous,previous_kind:'mirror',previous_mirror:{sha256:durable.sha256,cipher_sha256:durable.cipher_sha256},previous_artifact:null,source_artifact:null,budget:{bytes:null,can_upload:false,complete:true}};
  // The persistent, single-current backup avoids metadata scans and downloads.
  writePrivate(path.join(ctx.work,'cache-selection.json'),JSON.stringify(selection));
  output(ctx.env,{previous_source:'mirror',previous_artifact_id:'',previous_artifact_run_id:'',previous_artifact_digest:'',source_cache_exists:ctx.sha===ctx.previous,cache_upload_allowed:false,source_artifact_name:PREFIX+ctx.sha});
  event({stage:'source_cache_lookup',source_sha256:ctx.sha,previous_sha256:ctx.previous,previous_source:'mirror',previous_cache_found:true,source_cache_found:ctx.sha===ctx.previous,cache_budget_bytes:null,cache_budget_exhausted:false});
  return selection;
 }
 const previous=await findArtifact(ctx.previous,api);
 if(!previous)FAIL('SOURCE_CACHE_PREVIOUS_BACKUP_UNAVAILABLE');
 const source=ctx.sha===ctx.previous?previous:await findArtifact(ctx.sha,api);
 const capacity=source?{bytes:null,can_upload:false,complete:true}:await budget(api);
 const selection={contract:CONTRACT,source_sha256:ctx.sha,previous_sha256:ctx.previous,previous_kind:previous?'artifact':'none',previous_artifact:previous,source_artifact:source,budget:capacity};
 writePrivate(path.join(ctx.work,'cache-selection.json'),JSON.stringify(selection));
 const result={previous_source:selection.previous_kind,previous_artifact_id:previous?.id||'',previous_artifact_run_id:previous?.run_id||'',previous_artifact_digest:previous?.digest||'',source_cache_exists:!!source,cache_upload_allowed:capacity.can_upload,source_artifact_name:PREFIX+ctx.sha};
 output(ctx.env,result);event({stage:'source_cache_lookup',source_sha256:ctx.sha,previous_sha256:ctx.previous,previous_cache_found:!!previous,source_cache_found:!!source,cache_budget_bytes:capacity.bytes,cache_budget_exhausted:!source&&!capacity.can_upload});
 return selection;
}
function selection(ctx){
 const data=readJSON(path.join(ctx.work,'cache-selection.json'));
 const now=readJSON(path.join(ctx.repo,'datos-593/estado-ultimo-corte.json'));
 if(data.contract!==CONTRACT||data.source_sha256!==ctx.sha||data.previous_sha256!==ctx.previous||now.origen_sha256!==ctx.previous)FAIL('SOURCE_CACHE_BASE_CHANGED');
 return data;
}
function reservation(ctx){
 const r=readJSON(path.join(ctx.work,'reservation.json'));
 if(r.sha256!==ctx.sha||!Number.isFinite(r.lease_until)||r.lease_until<=Date.now()||!/^[a-f0-9-]{36}$/.test(r.lease_token||'')||!['claimed','prepared'].includes(r.stage))FAIL('SOURCE_CACHE_RESERVATION');
 return r;
}
export async function runTransport(transport,requestPath,env){
 if(path.basename(transport)!=='central-http.mjs'||!regular(transport))FAIL('SOURCE_CACHE_ORIGINAL_TRANSPORT');
 return await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[transport,requestPath],{env,stdio:['pipe','pipe','pipe']});
  let stdout='',size=0,done=false;
  const timeout=setTimeout(()=>{child.kill();finish(new Error('SOURCE_CACHE_RECEIVER_TIMEOUT'));},50000);
  function finish(error,value){if(done)return;done=true;clearTimeout(timeout);error?reject(error):resolve(value);}
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>2000000){child.kill();finish(new Error('SOURCE_CACHE_RECEIVER_LIMIT'));}else stdout+=chunk;});
  child.stderr.resume();child.on('error',()=>finish(new Error('SOURCE_CACHE_RECEIVER_READ')));
  child.on('close',code=>{if(code!==0)return finish(new Error('SOURCE_CACHE_RECEIVER_READ'));try{finish(null,JSON.parse(stdout));}catch{finish(new Error('SOURCE_CACHE_RECEIVER_READ'));}});
  child.stdin.end();
 });
}
export async function pack(ctx,transport,request=runTransport){
 mutable(ctx);
 const selected=selection(ctx);reservation(ctx);
 if(ctx.sha===ctx.previous&&selected.previous_kind==='mirror'){
  const prior=mirror(ctx);if(!prior||prior.cipher_sha256!==selected.previous_mirror.cipher_sha256)FAIL('SOURCE_CACHE_BACKUP_CHANGED');
  unseal(prior.envelope,ctx.sha,ctx.env);
  output(ctx.env,{pack_required:false,mirror_prepared:true,mirror_unchanged:true});
  event({stage:'source_mirror_already_current',source_sha256:ctx.sha,downloaded:false,mirror_unchanged:true});return false;
 }
 let raw,downloaded=false;const source=path.join(ctx.work,'Reporte-Inventario.xlsx');
 if(fs.existsSync(source)){if(!regular(source)||fs.statSync(source).size>1000000)FAIL('SOURCE_CACHE_PATH');raw=fs.readFileSync(source);}
 else if(ctx.sha===ctx.previous&&regular(path.join(ctx.work,'previous.xlsx'))){raw=fs.readFileSync(path.join(ctx.work,'previous.xlsx'));}
 else{
  const result=await request(transport,'/commercial/report?sha256='+ctx.sha,ctx.env);
  if(result?.status!==200||typeof result.bytes_b64!=='string')FAIL('SOURCE_CACHE_RECEIVER_READ');
  raw=strict64(result.bytes_b64);downloaded=true;
 }
 validateBytes(raw,ctx.sha);
 const folder=path.join(ctx.work,'source-cache');fs.mkdirSync(folder,{recursive:true,mode:0o700});
 if(fs.realpathSync(folder)!==folder)FAIL('SOURCE_CACHE_PATH');
 const sealed=Buffer.from(JSON.stringify(seal(raw,ctx.sha,ctx.env)));
 const filename=path.join(folder,'sealed.json');writePrivate(filename,sealed);
 // Artifact retention and quota are optional. The single-current backup must
 // still be prepared when upload is unavailable, before any public promotion.
 const upload=!selected.source_artifact&&selected.budget.can_upload;
 const result={pack_required:upload,mirror_prepared:true,mirror_unchanged:false,source_artifact_name:PREFIX+ctx.sha,sealed_sha256:digest(sealed)};
 output(ctx.env,result);event({stage:'source_cache_packed',source_sha256:ctx.sha,bytes:raw.length,downloaded,raw_logged:false});
 return true;
}
export async function restore(ctx,restored,artifactId,api=apiReader(ctx.env)){
 mutable(ctx);
 const selected=selection(ctx);
 if(selected.previous_kind==='mirror'){
  const current=mirror(ctx);
  if(!current||current.cipher_sha256!==selected.previous_mirror.cipher_sha256)FAIL('SOURCE_CACHE_BACKUP_CHANGED');
  const raw=unseal(current.envelope,ctx.previous,ctx.env);
  writePrivate(path.join(ctx.work,'previous.xlsx'),raw);
  event({stage:'previous_mirror_restored',source_sha256:ctx.sha,previous_sha256:ctx.previous,bytes:raw.length,raw_sha256_verified:true,raw_logged:false});return 'mirror';
 }
 const expected=selected.previous_artifact;
 if(!expected||String(expected.id)!==String(artifactId))FAIL('SOURCE_CACHE_ARTIFACT_IDENTITY');
 const metadata=await api('/actions/artifacts/'+expected.id);
 const observed=await verifyArtifact(metadata,ctx.previous,api);
 if(observed.id!==expected.id||observed.digest!==expected.digest||observed.run_id!==expected.run_id)FAIL('SOURCE_CACHE_ARTIFACT_CHANGED');
 const root=fs.realpathSync(restored),filename=path.join(root,'sealed.json');
 if(!regular(filename)||fs.statSync(filename).size>1500000||fs.realpathSync(filename)!==filename)FAIL('SOURCE_CACHE_PATH');
 const raw=unseal(readJSON(filename),ctx.previous,ctx.env);
 // The original normalizer still performs all schema/date/identity checks.
 writePrivate(path.join(ctx.work,'previous.xlsx'),raw);
 event({stage:'previous_cache_restored',source_sha256:ctx.sha,previous_sha256:ctx.previous,artifact_id:observed.id,bytes:raw.length,raw_sha256_verified:true,raw_logged:false});
 return observed.id;
}
export function publishMirror(ctx){
 mutable(ctx);
 const selected=selection(ctx),r=reservation(ctx);
 const state=readJSON(path.join(ctx.repo,'datos-593/estado-ultimo-corte.json'));
 const cut=readJSON(path.join(ctx.repo,'datos-593/corte-comercial-publico-validado.json'));
 if(cut.sha256_original!==ctx.sha)FAIL('SOURCE_CACHE_VALIDATED_CANDIDATE_REQUIRED');
 const already=state.origen_sha256===ctx.sha;
 if(!already&&(state.origen_sha256!==ctx.previous||r.stage!=='prepared'||r.base_sha256!==ctx.previous||cut.revision_fuente?.anterior_sha256!==ctx.previous))FAIL('SOURCE_CACHE_VALIDATED_CANDIDATE_REQUIRED');
 const target=mirrorPath(ctx);
 if(fs.existsSync(target)){
  if(fs.statSync(target).size>1500000)FAIL('SOURCE_CACHE_ENVELOPE');
  const bytes=fs.readFileSync(target),envelope=JSON.parse(bytes);
  if(envelope.source_sha256===ctx.sha){
   unseal(envelope,ctx.sha,ctx.env);
   event({stage:'validated_source_mirror_unchanged',source_sha256:ctx.sha,writes:0});return false;
  }
  if(envelope.source_sha256!==ctx.previous)FAIL('SOURCE_CACHE_CURRENT_BACKUP_MISMATCH');
  if(selected.previous_kind==='mirror'&&digest(bytes)!==selected.previous_mirror.cipher_sha256)FAIL('SOURCE_CACHE_BACKUP_CHANGED');
 }
 const prepared=path.join(ctx.work,'source-cache/sealed.json');
 if(!regular(prepared)||fs.statSync(prepared).size>1500000||fs.realpathSync(prepared)!==prepared)FAIL('SOURCE_CACHE_PATH');
 const encrypted=fs.readFileSync(prepared);unseal(JSON.parse(encrypted),ctx.sha,ctx.env);
 writePrivate(target,encrypted);
 event({stage:'validated_source_mirror_staged',source_sha256:ctx.sha,cipher_sha256:digest(encrypted),writes:1,scope:MIRROR,commercial_publication_performed:false});return true;
}
export function assertCurrent(ctx){
 const state=readJSON(path.join(ctx.repo,'datos-593/estado-ultimo-corte.json'));
 const cut=readJSON(path.join(ctx.repo,'datos-593/corte-comercial-publico-validado.json'));
 if(state.origen_sha256!==ctx.sha||cut.sha256_original!==ctx.sha)FAIL('SOURCE_CACHE_ATOMIC_BACKUP_MISMATCH');
 const current=mirror(ctx,ctx.sha);if(!current)FAIL('SOURCE_CACHE_PREVIOUS_BACKUP_UNAVAILABLE');
 const e=current.envelope;
 if(Object.keys(e).sort().join(',')!=='algorithm,ciphertext,contract,iv,salt,source_sha256,tag'||e.contract!==CONTRACT||e.algorithm!=='AES-256-GCM-HKDF-SHA256')FAIL('SOURCE_CACHE_ENVELOPE');
 strict64(e.salt,32);strict64(e.iv,12);strict64(e.tag,16);
 const cipher=strict64(e.ciphertext);if(cipher.length<100||cipher.length>1000000)FAIL('SOURCE_CACHE_ENVELOPE');
 event({stage:'source_mirror_atomic_consistency',source_sha256:ctx.sha,headers_only:true,writes:0,commercial_validation_performed:false});return true;
}
function options(args){
 const o={};for(let i=0;i<args.length;i+=2){if(!['--repo','--work','--sha','--transport','--restored','--artifact-id'].includes(args[i])||!args[i+1])FAIL('SOURCE_CACHE_ARGUMENTS');o[args[i].slice(2).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=args[i+1];}
 if(!o.repo||!o.work||!o.sha)FAIL('SOURCE_CACHE_ARGUMENTS');return o;
}
async function main(){
 const [mode,...args]=process.argv.slice(2),o=options(args),ctx=context(o,process.env,{assertOnly:mode==='assert-current'});
 if(mode==='lookup')await lookup(ctx);
 else if(mode==='pack'){if(!o.transport)FAIL('SOURCE_CACHE_ARGUMENTS');await pack(ctx,o.transport);}
 else if(mode==='restore')await restore(ctx,o.restored,o.artifactId);
 else if(mode==='publish-mirror')publishMirror(ctx);
 else if(mode==='assert-current')assertCurrent(ctx);
 else FAIL('SOURCE_CACHE_ARGUMENTS');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{
 const code=/^SOURCE_CACHE_[A-Z0-9_]{1,80}$/.test(error.message||'')?error.message:'SOURCE_CACHE_FAILED';
 process.stderr.write('::error::'+code+'\n');process.exitCode=1;
});
