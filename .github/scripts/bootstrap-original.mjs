// One-off, encrypted transfer of the already published original. No publisher.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';

export const REPO='conectatech-ec/conectatech-ec.github.io';
export const BRANCH='automatizacion/piloto-cloud-3sku-20261015';
export const TARGET=Object.freeze({sha:'9f1b7d967fd37bec5a95d0b177fd6f5085e7fc41c0002f97efa7a4f8b244e4c6',date:'2026-11-28',revision:7,generated:'2026-11-29T03:24:27.000Z',bytes:181987});
export const KEY_CONTRACT='CT593_BOOTSTRAP_X25519_V1';
export const PAYLOAD_CONTRACT='CT593_BOOTSTRAP_TRANSFER_V1';
const HASH=/^[a-f0-9]{64}$/;
const PRIVATE_PREFIX=Buffer.from('302e020100300506032b656e04220420','hex');
const PUBLIC_PREFIX=Buffer.from('302a300506032b656e032100','hex');
const fail=code=>{throw new Error(code);};
export const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const regular=p=>{try{const s=fs.lstatSync(p);return s.isFile()&&!s.isSymbolicLink();}catch{return false;}};
function readJSON(file,max=1600000){
 if(!regular(file)||fs.statSync(file).size>max)fail('BOOTSTRAP_FILE');
 try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{fail('BOOTSTRAP_JSON');}
}
function token(env){if(typeof env.PILOT_TOKEN!=='string'||env.PILOT_TOKEN.length<16)fail('BOOTSTRAP_PRIVATE_BINDING');return Buffer.from(env.PILOT_TOKEN);}
export function guard(env){
 if(env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=='refs/heads/'+BRANCH)fail('BOOTSTRAP_ORIGINAL_SCOPE');
 if(env.CF_FREE_ONLY_CONFIRMED!=='true')fail('BOOTSTRAP_FREE_ONLY');
 if(env.GITHUB_RUN_ATTEMPT!=='1'||!/^\d+$/.test(env.GITHUB_RUN_ID||''))fail('BOOTSTRAP_NOT_REENTRANT');
 if(env.CT593_INSTALL_AUTHORIZATION!=='DG29_PR422_BOOTSTRAP_AUTORIZADO_V1')fail('BOOTSTRAP_AUTHORIZATION');
 if(!env.GITHUB_TOKEN)fail('BOOTSTRAP_GITHUB_AUTH');
 token(env);
}
export function identity(spec=TARGET){
 return {repository:REPO,source_sha256:spec.sha,source_date:spec.date,source_revision:spec.revision,generated_at:spec.generated,raw_bytes:spec.bytes};
}
const identitySHA=spec=>sha(Buffer.from(JSON.stringify(identity(spec))));
function assertTarget(state,cut,spec){
 if(state.origen_sha256!==spec.sha||cut.sha256_original!==spec.sha||state.fecha_corte!==spec.date||cut.fecha_corte!==spec.date||
 state.revision_fuente?.secuencia!==spec.revision||cut.revision_fuente?.secuencia!==spec.revision||
 state.revision_fuente?.generado_en!==spec.generated||cut.revision_fuente?.generado_en!==spec.generated)fail('BOOTSTRAP_PUBLISHED_SOURCE_CHANGED');
}
async function jsonRead(fetcher,url,env,authenticated){
 const headers={Accept:'application/vnd.github+json','User-Agent':'CONECTATECH-593-original-bootstrap','Cache-Control':'no-cache'};
 if(authenticated)headers.Authorization='Bearer '+env.GITHUB_TOKEN;
 let response;try{response=await fetcher(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(20000)});}catch{fail('BOOTSTRAP_PUBLIC_SOURCE_READ');}
 if(!response.ok)fail('BOOTSTRAP_PUBLIC_SOURCE_HTTP_'+response.status);
 const text=await response.text();if(text.length>2000000)fail('BOOTSTRAP_PUBLIC_SOURCE_SIZE');
 try{return JSON.parse(text);}catch{fail('BOOTSTRAP_PUBLIC_SOURCE_JSON');}
}
export async function published(fetcher,env,spec=TARGET){
 const ref=await jsonRead(fetcher,'https://api.github.com/repos/'+REPO+'/git/ref/heads/main',env,true);
 const commit=ref.object?.sha;if(!/^[a-f0-9]{40}$/.test(commit||''))fail('BOOTSTRAP_MAIN_IDENTITY');
 const base='https://raw.githubusercontent.com/'+REPO+'/'+commit+'/datos-593/';
 const [state,cut]=await Promise.all(['estado-ultimo-corte.json','corte-comercial-publico-validado.json'].map(p=>jsonRead(fetcher,base+p,env,false)));
 assertTarget(state,cut,spec);
 return {observed_main_commit:commit,source_identity_sha256:identitySHA(spec)};
}
function parse64(text,size){
 if(typeof text!=='string'||!text||text.length>1500000||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))fail('BOOTSTRAP_ENCODING');
 const out=Buffer.from(text,'base64');
 if(out.toString('base64')!==text||(size!==undefined&&out.length!==size))fail('BOOTSTRAP_ENCODING');
 return out;
}
function publicKey(encoded){
 const der=parse64(encoded,44);if(!der.subarray(0,12).equals(PUBLIC_PREFIX))fail('BOOTSTRAP_PUBLIC_KEY');
 let key;try{key=crypto.createPublicKey({key:der,format:'der',type:'spki'});}catch{fail('BOOTSTRAP_PUBLIC_KEY');}
 if(key.asymmetricKeyType!=='x25519')fail('BOOTSTRAP_PUBLIC_KEY');return key;
}
export function keys(env,spec=TARGET){
 const seed=Buffer.from(crypto.hkdfSync('sha256',token(env),Buffer.from(REPO),Buffer.from(KEY_CONTRACT+'|'+spec.sha),32));
 const encoded=Buffer.concat([PRIVATE_PREFIX,seed]);
 let privateKey;try{privateKey=crypto.createPrivateKey({key:encoded,format:'der',type:'pkcs8'});}finally{seed.fill(0);encoded.fill(0);}
 const der=crypto.createPublicKey(privateKey).export({format:'der',type:'spki'});
 return {privateKey,public_key_spki_base64:der.toString('base64'),recipient_fingerprint:sha(der)};
}
export function verifyProof(proof,spec=TARGET){
 const allowed='contract,generated_at,observed_main_commit,public_key_spki_base64,raw_bytes,recipient_fingerprint,repository,source_date,source_identity_sha256,source_revision,source_sha256';
 if(!proof||Object.keys(proof).sort().join(',')!==allowed||proof.contract!==KEY_CONTRACT)fail('BOOTSTRAP_KEY_PROOF');
 for(const [key,value]of Object.entries(identity(spec)))if(proof[key]!==value)fail('BOOTSTRAP_KEY_PROOF');
 if(proof.source_identity_sha256!==identitySHA(spec)||!/^[a-f0-9]{40}$/.test(proof.observed_main_commit||''))fail('BOOTSTRAP_KEY_PROOF');
 const key=publicKey(proof.public_key_spki_base64);
 if(proof.recipient_fingerprint!==sha(parse64(proof.public_key_spki_base64,44)))fail('BOOTSTRAP_KEY_FINGERPRINT');
 return key;
}
export function publicProof(env,snapshot,spec=TARGET){
 const k=keys(env,spec);return {contract:KEY_CONTRACT,...identity(spec),...snapshot,public_key_spki_base64:k.public_key_spki_base64,recipient_fingerprint:k.recipient_fingerprint};
}
export function validateOriginal(raw,spec=TARGET){
 if(!Buffer.isBuffer(raw)||raw.length!==spec.bytes||raw.length<100||raw.length>1000000||raw.subarray(0,4).toString('hex')!=='504b0304'||sha(raw)!==spec.sha)fail('BOOTSTRAP_ORIGINAL_INTEGRITY');
 return raw;
}
export function encryptOriginal(raw,proof,spec=TARGET){
 validateOriginal(raw,spec);const recipient=verifyProof(proof,spec);
 const pair=crypto.generateKeyPairSync('x25519'),ephemeral=pair.publicKey.export({format:'der',type:'spki'}).toString('base64');
 const header={contract:PAYLOAD_CONTRACT,proof,ephemeral_public_key_spki_base64:ephemeral};
 let shared;try{shared=crypto.diffieHellman({privateKey:pair.privateKey,publicKey:recipient});}catch{fail('BOOTSTRAP_KEY_AGREEMENT');}
 const salt=crypto.randomBytes(32),iv=crypto.randomBytes(12);
 const key=crypto.hkdfSync('sha256',shared,salt,Buffer.from(PAYLOAD_CONTRACT+'|'+spec.sha),32);shared.fill(0);
 const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(JSON.stringify(header)));
 const encrypted=Buffer.concat([cipher.update(raw),cipher.final()]);
 return {header,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:encrypted.toString('base64')};
}
export function decryptOriginal(payload,env,spec=TARGET){
 if(!payload||Object.keys(payload).sort().join(',')!=='ciphertext,header,iv,salt,tag'||payload.header?.contract!==PAYLOAD_CONTRACT||Object.keys(payload.header).sort().join(',')!=='contract,ephemeral_public_key_spki_base64,proof')fail('BOOTSTRAP_PAYLOAD');
 const proof=payload.header.proof;verifyProof(proof,spec);
 const recipient=keys(env,spec);
 if(recipient.recipient_fingerprint!==proof.recipient_fingerprint)fail('BOOTSTRAP_RECIPIENT_CHANGED');
 let shared;try{shared=crypto.diffieHellman({privateKey:recipient.privateKey,publicKey:publicKey(payload.header.ephemeral_public_key_spki_base64)});}catch{fail('BOOTSTRAP_KEY_AGREEMENT');}
 const salt=parse64(payload.salt,32),iv=parse64(payload.iv,12),tag=parse64(payload.tag,16),body=parse64(payload.ciphertext);
 if(body.length!==spec.bytes)fail('BOOTSTRAP_PAYLOAD_SIZE');
 const key=crypto.hkdfSync('sha256',shared,salt,Buffer.from(PAYLOAD_CONTRACT+'|'+spec.sha),32);shared.fill(0);
 let raw;try{const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from(JSON.stringify(payload.header)));decipher.setAuthTag(tag);raw=Buffer.concat([decipher.update(body),decipher.final()]);}catch{fail('BOOTSTRAP_PAYLOAD_AUTHENTICATION');}
 return validateOriginal(raw,spec);
}
export function writeOutput(filename,body,{privateOutput=false,env=process.env}={}){
 const resolved=path.resolve(filename),parent=path.dirname(resolved);
 fs.mkdirSync(parent,{recursive:true,mode:0o700});
 if(fs.realpathSync(parent)!==parent)fail('BOOTSTRAP_OUTPUT_PATH');
 if(privateOutput){
  if(!env.GITHUB_WORKSPACE)fail('BOOTSTRAP_WORKSPACE');
  const r=path.relative(fs.realpathSync(env.GITHUB_WORKSPACE),parent);
  if(r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r)))fail('BOOTSTRAP_PRIVATE_OUTPUT_REQUIRED');
 }
 let fd;try{fd=fs.openSync(resolved,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW|fs.constants.O_WRONLY,0o600);}catch{fail('BOOTSTRAP_OUTPUT_EXISTS_OR_PATH');}
 try{fs.writeFileSync(fd,body);fs.fchmodSync(fd,0o600);}finally{fs.closeSync(fd);}
 return resolved;
}
export async function keyPhase(out,{env=process.env,fetcher=fetch,spec=TARGET}={}){
 guard(env);const snapshot=await published(fetcher,env,spec),proof=publicProof(env,snapshot,spec);verifyProof(proof,spec);
 writeOutput(out,Buffer.from(JSON.stringify(proof)),{privateOutput:true,env});
 return {stage:'bootstrap_public_key',proof,private_key_persisted:false,normalizations:0,publications:0};
}
export async function importPhase(input,out,{env=process.env,fetcher=fetch,spec=TARGET}={}){
 guard(env);const first=await published(fetcher,env,spec),payload=readJSON(input);
 if(payload.header?.proof?.source_identity_sha256!==first.source_identity_sha256)fail('BOOTSTRAP_PUBLISHED_SOURCE_CHANGED');
 const raw=decryptOriginal(payload,env,spec);
 const moduleFile=env.CT593_CACHE_MODULE,expected=env.CT593_CACHE_MODULE_SHA256;
 if(!moduleFile||path.basename(moduleFile)!=='source-cache.mjs'||!regular(moduleFile)||!HASH.test(expected||'')||sha(fs.readFileSync(moduleFile))!==expected)fail('BOOTSTRAP_CACHE_MODULE_IDENTITY');
 const cache=await import(pathToFileURL(path.resolve(moduleFile)).href);
 if(cache.CONTRACT!=='CT593_SOURCE_CACHE_V1'||typeof cache.seal!=='function'||typeof cache.unseal!=='function')fail('BOOTSTRAP_CACHE_CONTRACT');
 const sealed=cache.seal(raw,spec.sha,env),restored=cache.unseal(sealed,spec.sha,env);
 if(!restored.equals(raw))fail('BOOTSTRAP_CACHE_READBACK');
 const second=await published(fetcher,env,spec);
 if(first.source_identity_sha256!==second.source_identity_sha256)fail('BOOTSTRAP_PUBLISHED_SOURCE_CHANGED');
 const bytes=Buffer.from(JSON.stringify(sealed));writeOutput(out,bytes,{privateOutput:true,env});
 return {stage:'bootstrap_original_sealed',source_sha256:spec.sha,source_date:spec.date,source_revision:spec.revision,bytes:raw.length,sealed_sha256:sha(bytes),sealed_bytes:bytes.length,source_identity_sha256:second.source_identity_sha256,observed_main_commit:second.observed_main_commit,cache_module_sha256:expected,raw_sha256_verified:true,raw_written:false,private_key_persisted:false,normalizations:0,publications:0,receiver_writes:0};
}
function options(args){
 const o={};for(let i=0;i<args.length;i+=2){if(!['--input','--out','--public-key'].includes(args[i])||!args[i+1])fail('BOOTSTRAP_ARGUMENTS');o[args[i].slice(2).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=args[i+1];}return o;
}
async function main(){
 const [mode,...args]=process.argv.slice(2),o=options(args);if(!o.out)fail('BOOTSTRAP_ARGUMENTS');
 let result;
 if(mode==='key')result=await keyPhase(o.out);
 else if(mode==='import'){if(!o.input)fail('BOOTSTRAP_ARGUMENTS');result=await importPhase(o.input,o.out);}
 else if(mode==='encrypt'){
  if(!o.input||!o.publicKey||path.resolve(o.input)===path.resolve(o.out)||!regular(o.input)||fs.statSync(o.input).size>1000000)fail('BOOTSTRAP_ARGUMENTS');
  const proof=readJSON(o.publicKey,10000),raw=fs.readFileSync(o.input),payload=encryptOriginal(raw,proof),encoded=Buffer.from(JSON.stringify(payload));
  writeOutput(o.out,encoded);result={stage:'bootstrap_original_encrypted',source_sha256:TARGET.sha,bytes:raw.length,encrypted_sha256:sha(encoded),recipient_fingerprint:proof.recipient_fingerprint,raw_written:false,normalizations:0,publications:0};
 }else fail('BOOTSTRAP_ARGUMENTS');
 console.log(JSON.stringify(result));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{const code=/^BOOTSTRAP_[A-Z0-9_]{1,80}$/.test(e.message||'')?e.message:'BOOTSTRAP_FAILED';console.error('::error::'+code);process.exitCode=1;});
