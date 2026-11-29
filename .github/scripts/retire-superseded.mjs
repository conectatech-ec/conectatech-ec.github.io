#!/usr/bin/env node
// One-off reconciliation through the ORIGINAL private transport only.
import {createHash,randomBytes,hkdfSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {resolve,relative,basename} from 'node:path';
import {pathToFileURL} from 'node:url';

export const OLD='a6b1797b33e6c69ed9b261a5d7cd05948730599a4e29df06958fb4306a147711';
export const CURRENT='9f1b7d967fd37bec5a95d0b177fd6f5085e7fc41c0002f97efa7a4f8b244e4c6';
export const REPOSITORY='conectatech-ec/conectatech-ec.github.io';
const CONTRACT='CT593_SUPERSEDED_ENCRYPTED_BACKUP_V1',ERROR_CODE='SUPERSEDED_BY_VALIDATED_SOURCE';
const sha=x=>createHash('sha256').update(x).digest('hex');
const fail=code=>{throw new Error(code);};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
export function guard(env){
 if(env.GITHUB_REF!=='refs/heads/automatizacion/piloto-cloud-3sku-20261015')fail('EXISTING_PILOT_BRANCH_REQUIRED');
 if(env.CF_FREE_ONLY_CONFIRMED!=='true')fail('FREE_ONLY_REQUIRED');
 if(env.CT593_INSTALL_AUTHORIZATION!=='DG29_REPARAR_REINTENTOS_593_V1')fail('RECONCILIATION_AUTHORIZATION_REQUIRED');
 if(env.GITHUB_RUN_ATTEMPT!=='1')fail('RECONCILIATION_NOT_REENTRANT');
 if(env.GITHUB_REPOSITORY!==REPOSITORY||!/^\d+$/.test(env.GITHUB_RUN_ID||''))fail('ORIGINAL_REPOSITORY_RUN_REQUIRED');
 if(!env.PILOT_TOKEN)fail('ORIGINAL_PRIVATE_TOKEN_REQUIRED');
}
function outside(work,workspace){
 if(!workspace)fail('ORIGINAL_WORKSPACE_REQUIRED');
 const r=relative(resolve(workspace),resolve(work));if(r===''||(!r.startsWith('..')&&!r.startsWith('/')))fail('PRIVATE_WORK_MUST_BE_OUTSIDE_REPO');
}
const artifactName=env=>'ct593-superseded-'+env.GITHUB_RUN_ID+'-'+OLD.slice(0,12);
function key(token,salt){return hkdfSync('sha256',Buffer.from(token),salt,Buffer.from(CONTRACT),32);}
export function seal(raw,token,header){
 if(raw.length<100||raw.length>1000000||sha(raw)!==OLD)fail('OLD_SOURCE_INTEGRITY');
 const salt=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(token,salt),iv);
 cipher.setAAD(Buffer.from(JSON.stringify(header)));
 const body=Buffer.concat([cipher.update(raw),cipher.final()]);
 return Buffer.from(JSON.stringify({header,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:body.toString('base64')}));
}
export function unseal(encoded,token,env){
 if(encoded.length>1500000)fail('ENCRYPTED_BACKUP_SIZE');
 let envelope;try{envelope=JSON.parse(encoded);}catch{fail('ENCRYPTED_BACKUP_INVALID');}
 const h=envelope.header;
 if(h?.contract!==CONTRACT||h.old_sha256!==OLD||h.current_sha256!==CURRENT||h.repository!==REPOSITORY||h.run_id!==env.GITHUB_RUN_ID||h.current_date!=='2026-11-28'||h.current_revision!==7||!Number.isSafeInteger(h.old_attempts)||h.old_attempts<8)fail('ENCRYPTED_BACKUP_IDENTITY');
 try{
  const salt=Buffer.from(envelope.salt,'base64'),iv=Buffer.from(envelope.iv,'base64'),tag=Buffer.from(envelope.tag,'base64'),body=Buffer.from(envelope.ciphertext,'base64');
  if(salt.length!==32||iv.length!==12||tag.length!==16)fail('ENCRYPTED_BACKUP_INVALID');
  const decipher=createDecipheriv('aes-256-gcm',key(token,salt),iv);decipher.setAAD(Buffer.from(JSON.stringify(h)));decipher.setAuthTag(tag);
  const raw=Buffer.concat([decipher.update(body),decipher.final()]);
  if(raw.length!==h.raw_size||raw.length<100||raw.length>1000000||sha(raw)!==OLD)fail('OLD_SOURCE_INTEGRITY');
  return {raw,header:h};
 }catch{fail('ENCRYPTED_BACKUP_AUTHENTICATION');}
}
export function originalTransport(env){
 const file=env.CT593_ORIGINAL_HTTP;if(!file||basename(file)!=='central-http.mjs')fail('ORIGINAL_TRANSPORT_REQUIRED');
 return async(path,body)=>{
  const p=spawnSync(process.execPath,[file,path],{input:body===undefined?'':JSON.stringify(body),encoding:'utf8',timeout:55000,maxBuffer:2200000,env});
  let e;try{e=JSON.parse(p.stdout);}catch{fail('ORIGINAL_TRANSPORT_FAILED');}
  if(p.status!==0||!Number.isInteger(e.status)||e.status<200||e.status>=300)fail('ORIGINAL_TRANSPORT_HTTP_'+(Number.isInteger(e?.status)?e.status:0));
  const bytes=Buffer.from(e.bytes_b64||'','base64');
  if(bytes.length>1100000)fail('ORIGINAL_TRANSPORT_SIZE');
  return {bytes,status:e.status};
 };
}
async function jsonRequest(fetcher,url,env,authenticated=false){
 const headers={Accept:'application/vnd.github+json','User-Agent':'CONECTATECH-593-reconciliation','Cache-Control':'no-cache'};
 if(authenticated){if(!env.GITHUB_TOKEN)fail('ARTIFACT_READ_AUTH_REQUIRED');headers.Authorization='Bearer '+env.GITHUB_TOKEN;}
 const r=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)fail('PUBLISHED_OR_ARTIFACT_READ_FAILED');const text=await r.text();if(text.length>2000000)fail('PUBLISHED_OR_ARTIFACT_SIZE');
 let value;try{value=JSON.parse(text);}catch{fail('PUBLISHED_OR_ARTIFACT_INVALID');}return {value,text};
}
export async function published(fetcher,env){
 const ref=await jsonRequest(fetcher,'https://api.github.com/repos/'+REPOSITORY+'/git/ref/heads/main',env,true);
 const commit=ref.value.object?.sha;if(!/^[a-f0-9]{40}$/.test(commit||''))fail('PUBLISHED_MAIN_IDENTITY');
 const base='https://raw.githubusercontent.com/'+REPOSITORY+'/'+commit+'/';
 const [state,cut]=await Promise.all(['datos-593/estado-ultimo-corte.json','datos-593/corte-comercial-publico-validado.json'].map(p=>jsonRequest(fetcher,base+p,env)));
 if(state.value.origen_sha256!==CURRENT||cut.value.sha256_original!==CURRENT||state.value.fecha_corte!=='2026-11-28'||cut.value.fecha_corte!=='2026-11-28'||state.value.revision_fuente?.secuencia!==7||cut.value.revision_fuente?.secuencia!==7||state.value.revision_fuente?.generado_en!==cut.value.revision_fuente?.generado_en)fail('PUBLISHED_CANONICAL_CHANGED');
 return {commit,fingerprint:sha(Buffer.from(state.text+'\0'+cut.text))};
}
async function call(transport,path,body){const r=await transport(path,body);try{return JSON.parse(r.bytes);}catch{fail('ORIGINAL_RECEIPT_INVALID');}}
export async function pending(transport){
 const inbox=await call(transport,'/commercial/status');
 if(inbox.pending!==true||inbox.file_sha256!==OLD)return {eligible:false,reason:'no_matching_pending_source'};
 const receipt=await call(transport,'/commercial/status?sha256='+OLD);
 if(receipt.sha256!==OLD||receipt.status!=='received')return {eligible:false,reason:'no_matching_received_receipt'};
 if(receipt.lease_active===true)return {eligible:false,reason:'active_original_lease'};
 if(receipt.lease_active!==false||!Number.isSafeInteger(receipt.attempts)||receipt.attempts<8)fail('EXHAUSTED_RECEIPT_REQUIRED');
 return {eligible:true,receipt};
}
export async function durable(fetcher,env,encoded){
 const id=env.CT593_BACKUP_ARTIFACT_ID,digest=env.CT593_BACKUP_ARTIFACT_DIGEST,expected=env.CT593_EXPECTED_BACKUP_SHA;
 if(!/^\d+$/.test(id||'')||!/^([a-f0-9]{64}|sha256:[a-f0-9]{64})$/.test(digest||'')||!/^[a-f0-9]{64}$/.test(expected||'')||sha(encoded)!==expected)fail('DURABLE_BACKUP_PROOF_REQUIRED');
 const {value:a}=await jsonRequest(fetcher,'https://api.github.com/repos/'+REPOSITORY+'/actions/artifacts/'+id,env,true);
 if(String(a.id)!==id||a.name!==artifactName(env)||a.expired!==false||String(a.workflow_run?.id)!==env.GITHUB_RUN_ID||a.workflow_run?.head_branch!=='automatizacion/piloto-cloud-3sku-20261015'||a.digest!=='sha256:'+digest.replace(/^sha256:/,'')||!Number.isSafeInteger(a.size_in_bytes)||a.size_in_bytes<=0)fail('DURABLE_ARTIFACT_IDENTITY');
 return id;
}
// This final step is reached only after authenticated artifact readback and
// decryption in runPhase; keep the original claim and completion fencing here.
export async function retireVerified(transport,fetcher,env,first,header,encryptedSha){
 if(header?.old_sha256!==OLD||header.current_sha256!==CURRENT||header.run_id!==env.GITHUB_RUN_ID||!Number.isSafeInteger(header.old_attempts)||header.old_attempts<8||encryptedSha!==env.CT593_EXPECTED_BACKUP_SHA)fail('VERIFIED_BACKUP_IDENTITY');
 const beforeClaim=await published(fetcher,env),fresh=await pending(transport);
 if(beforeClaim.fingerprint!==first.fingerprint||!fresh.eligible||fresh.receipt.attempts!==header.old_attempts)fail('SOURCE_CHANGED_BEFORE_CLAIM');
 const claim=await call(transport,'/commercial/complete',{status:'claim',sha256:OLD});
 if(claim.sha256!==OLD||!uuid(claim.lease_token)||!Number.isFinite(claim.lease_until)||claim.lease_until<=Date.now())fail('ORIGINAL_CLAIM_IDENTITY');
 let completed=false;
 try{
  const fence=await published(fetcher,env);
  if(fence.fingerprint!==first.fingerprint)fail('PUBLISHED_CANONICAL_CHANGED');
  const result=await call(transport,'/commercial/complete',{status:'rejected',sha256:OLD,lease_token:claim.lease_token,error_code:ERROR_CODE});
  if(result.completed!==true||result.raw_file_erased!==true||result.status!=='rejected')fail('SUPERSEDED_COMPLETION_NOT_VERIFIED');
  completed=true;const readback=await call(transport,'/commercial/status?sha256='+OLD),last=await published(fetcher,env);
  if(readback.sha256!==OLD||readback.status!=='rejected'||readback.error_code!==ERROR_CODE||readback.attempts!==header.old_attempts||readback.lease_active!==false||last.fingerprint!==first.fingerprint)fail('SUPERSEDED_READBACK_NOT_VERIFIED');
  return {stage:'superseded_source_retired',sha256:OLD,published_source_sha256:CURRENT,attempts_preserved:readback.attempts,artifact_id:env.CT593_BACKUP_ARTIFACT_ID,encrypted_backup_sha256:encryptedSha,raw_file_erased:true,official_receipt_status:'rejected',error_code:ERROR_CODE,dispatches:0};
 }finally{
  if(!completed){try{await call(transport,'/commercial/complete',{status:'release',sha256:OLD,lease_token:claim.lease_token});}catch{}}
 }
}
export async function runPhase(phase,options,{env=process.env,fetcher=fetch,transport}={}){
 guard(env);if(!['prepare','retire'].includes(phase))fail('RECONCILIATION_PHASE');outside(options.work,env.GITHUB_WORKSPACE);
 transport??=originalTransport(env);
 const first=await published(fetcher,env),status=await pending(transport);
 if(!status.eligible)return {stage:'superseded_source_noop',reason:status.reason,backup_required:false,writes:0};
 if(phase==='prepare'){
  const {bytes:raw}=await transport('/commercial/report?sha256='+OLD);
  if(raw.length<100||raw.length>1000000||sha(raw)!==OLD)fail('OLD_SOURCE_INTEGRITY');
  const second=await published(fetcher,env),fresh=await pending(transport);
  if(second.fingerprint!==first.fingerprint||!fresh.eligible||fresh.receipt.attempts!==status.receipt.attempts)fail('SOURCE_CHANGED_DURING_BACKUP');
  const header={contract:CONTRACT,old_sha256:OLD,current_sha256:CURRENT,current_date:'2026-11-28',current_revision:7,repository:REPOSITORY,run_id:env.GITHUB_RUN_ID,old_attempts:status.receipt.attempts,raw_size:raw.length,created_at:new Date().toISOString()};
  const encoded=seal(raw,env.PILOT_TOKEN,header);unseal(encoded,env.PILOT_TOKEN,env);
  await mkdir(options.work,{recursive:true,mode:0o700});await writeFile(resolve(options.work,'sealed.json'),encoded,{mode:0o600,flag:'wx'});
  return {stage:'superseded_backup_prepared',backup_required:true,backup_sha256:sha(encoded),artifact_name:artifactName(env),writes:0};
 }
 if(!options.restored||resolve(options.restored)===resolve(options.work))fail('RESTORED_ARTIFACT_DIRECTORY_REQUIRED');outside(options.restored,env.GITHUB_WORKSPACE);
 const encoded=await readFile(resolve(options.restored,'sealed.json'));
 await durable(fetcher,env,encoded);const backup=unseal(encoded,env.PILOT_TOKEN,env);
 return retireVerified(transport,fetcher,env,first,backup.header,sha(encoded));
}
async function main(){
 const args=process.argv.slice(2),phase=args.shift(),options={};
 while(args.length){const k=args.shift(),v=args.shift();if(!['--work','--restored'].includes(k)||!v)fail('RECONCILIATION_ARGUMENTS');options[k.slice(2)]=v;}
 if(!options.work)fail('PRIVATE_WORK_REQUIRED');const result=await runPhase(phase,options);
 if(process.env.GITHUB_OUTPUT){for(const key of ['backup_required','backup_sha256','artifact_name'])if(result[key]!==undefined)await appendFile(process.env.GITHUB_OUTPUT,key+'='+String(result[key])+'\n');}
 console.log(JSON.stringify(result));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){main().catch(e=>{const code=/^[A-Z][A-Z0-9_]{0,95}$/.test(e.message)?e.message:'SUPERSEDED_RECONCILIATION_FAILED';console.error('::error::'+code);process.exitCode=1;});}
