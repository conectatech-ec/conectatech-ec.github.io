import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test,after} from 'node:test';
import * as m from './bootstrap-original.mjs';
import {pathToFileURL} from 'node:url';

const RAW=Buffer.concat([Buffer.from('504b0304','hex'),Buffer.alloc(508,0x6b)]);
const SPEC={...m.TARGET,sha:m.sha(RAW),bytes:RAW.length};
const TOKEN='synthetic-token-ONLY-for-unit-tests-1234567890';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'ct593-bootstrap-tests-'));
after(()=>fs.rmSync(root,{recursive:true,force:true}));
let n=0;function area(){const base=path.join(root,String(++n));fs.mkdirSync(base);const repo=path.join(base,'repo');fs.mkdirSync(repo);return {base,repo,out:path.join(base,'private')};}
function env(repo){return {GITHUB_REPOSITORY:m.REPO,GITHUB_REF:'refs/heads/'+m.BRANCH,GITHUB_RUN_ATTEMPT:'1',GITHUB_RUN_ID:'12345',CF_FREE_ONLY_CONFIRMED:'true',CT593_INSTALL_AUTHORIZATION:'DG29_PR422_BOOTSTRAP_AUTORIZADO_V1',PILOT_TOKEN:TOKEN,GITHUB_TOKEN:'synthetic-github-read-token',GITHUB_WORKSPACE:repo};}
function records(spec=SPEC){return {state:{origen_sha256:spec.sha,fecha_corte:spec.date,revision_fuente:{secuencia:spec.revision,generado_en:spec.generated}},cut:{sha256_original:spec.sha,fecha_corte:spec.date,revision_fuente:{secuencia:spec.revision,generado_en:spec.generated},productos:[{sku:'SYNTHETIC'}]}};}
function fetcher(spec=SPEC,mutate){
 const observed=[];let reads=0;
 const f=async(url,options)=>{
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  if(url.startsWith('https://api.github.com/'))assert.equal(options.headers.Authorization,'Bearer synthetic-github-read-token');
  else{assert.ok(url.startsWith('https://raw.githubusercontent.com/'+m.REPO+'/'));assert.equal(options.headers.Authorization,undefined);}
  observed.push(url);const data=records(spec);if(mutate)mutate(data,reads,url);
  let body;if(url.endsWith('/git/ref/heads/main')){body={object:{sha:(reads++?'b':'a').repeat(40)}};}else body=url.endsWith('estado-ultimo-corte.json')?data.state:data.cut;
  return {ok:true,status:200,text:async()=>JSON.stringify(body)};
 };f.observed=observed;return f;
}
async function proof(e=env(root),spec=SPEC){return m.publicProof(e,await m.published(fetcher(spec),e,spec),spec);}
const copy=x=>JSON.parse(JSON.stringify(x));

test('scope requires original repo, branch, free-only, explicit authorization, first attempt and existing bindings',()=>{
 const e=env(root);m.guard(e);
 for(const name of ['GITHUB_REPOSITORY','GITHUB_REF','GITHUB_RUN_ATTEMPT','GITHUB_RUN_ID','CF_FREE_ONLY_CONFIRMED','CT593_INSTALL_AUTHORIZATION','PILOT_TOKEN','GITHUB_TOKEN']){
  assert.throws(()=>m.guard({...e,[name]:''}),/^Error: BOOTSTRAP_/);
 }
});
test('published snapshot pins both records to one main commit and does not forward authentication to raw host',async()=>{
 const e=env(root),f=fetcher();const s=await m.published(f,e,SPEC);
 assert.equal(s.observed_main_commit,'a'.repeat(40));assert.equal(f.observed.length,3);
 assert.ok(f.observed.slice(1).every(u=>u.includes('/'+'a'.repeat(40)+'/')));
});
test('new approved products and code commits do not change source identity',async()=>{
 const e=env(root),a=await m.published(fetcher(),e,SPEC);
 const b=await m.published(fetcher(SPEC,d=>{d.cut.productos.push({sku:'ANOTHER-APPROVED-SKU'});d.state.unrelated='allowed';}),e,SPEC);
 assert.equal(a.source_identity_sha256,b.source_identity_sha256);
});
test('source SHA, source date, revision or generation advancement cannot seed an old original',async()=>{
 for(const mutate of [
  d=>d.state.origen_sha256='f'.repeat(64),d=>d.cut.sha256_original='f'.repeat(64),
  d=>d.state.fecha_corte='2026-11-29',d=>d.cut.fecha_corte='2026-11-29',
  d=>d.state.revision_fuente.secuencia=8,d=>d.cut.revision_fuente.secuencia=8,
  d=>d.state.revision_fuente.generado_en='2026-11-30T00:00:00.000Z',
  d=>d.cut.revision_fuente.generado_en='2026-11-30T00:00:00.000Z']){
  await assert.rejects(m.published(fetcher(SPEC,mutate),env(root),SPEC),/BOOTSTRAP_PUBLISHED_SOURCE_CHANGED/);
 }
});
test('network failure, non-JSON and oversized observations fail without exposing response text',async()=>{
 await assert.rejects(m.published(async()=>{throw Error('private response secret');},env(root),SPEC),/^Error: BOOTSTRAP_PUBLIC_SOURCE_READ$/);
 await assert.rejects(m.published(async()=>({ok:false,status:403}),env(root),SPEC),/^Error: BOOTSTRAP_PUBLIC_SOURCE_HTTP_403$/);
 await assert.rejects(m.published(async()=>({ok:true,text:async()=>'PRIVATE secret'}),env(root),SPEC),/^Error: BOOTSTRAP_PUBLIC_SOURCE_JSON$/);
 await assert.rejects(m.published(async()=>({ok:true,text:async()=>'x'.repeat(2000001)}),env(root),SPEC),/^Error: BOOTSTRAP_PUBLIC_SOURCE_SIZE$/);
});
test('recipient derivation is deterministic per existing secret and source, never emits private material',async()=>{
 const e=env(root),p=await proof(e),same=await proof(e);
 assert.equal(p.public_key_spki_base64,same.public_key_spki_base64);m.verifyProof(p,SPEC);
 assert.equal(Buffer.from(p.public_key_spki_base64,'base64').length,44);
 assert.ok(!JSON.stringify(p).includes(TOKEN));assert.ok(!Object.keys(p).some(k=>k.includes('private')));
 const other=await proof({...e,PILOT_TOKEN:'another-synthetic-secret-123456789'});
 assert.notEqual(p.recipient_fingerprint,other.recipient_fingerprint);
});
test('encrypted transfer round-trips exact synthetic bytes with no raw or token persisted',async()=>{
 const e=env(root),p=await proof(e),encoded=m.encryptOriginal(RAW,p,SPEC);
 assert.deepEqual(m.decryptOriginal(encoded,e,SPEC),RAW);
 assert.ok(!JSON.stringify(encoded).includes(RAW.toString('base64')));
 assert.ok(!JSON.stringify(encoded).includes(TOKEN));
 assert.notEqual(JSON.stringify(encoded),JSON.stringify(m.encryptOriginal(RAW,p,SPEC)));
});
test('different recipient secret cannot import the encrypted original',async()=>{
 const p=await proof(),encoded=m.encryptOriginal(RAW,p,SPEC);
 assert.throws(()=>m.decryptOriginal(encoded,{...env(root),PILOT_TOKEN:'another-secret-test-value-123456'},SPEC),/BOOTSTRAP_RECIPIENT_CHANGED/);
});
test('wrong original hash, size or ZIP signature cannot be encrypted',async()=>{
 const p=await proof();
 assert.throws(()=>m.encryptOriginal(Buffer.alloc(RAW.length),p,SPEC),/BOOTSTRAP_ORIGINAL_INTEGRITY/);
 assert.throws(()=>m.encryptOriginal(RAW.subarray(0,100),p,SPEC),/BOOTSTRAP_ORIGINAL_INTEGRITY/);
 const altered=Buffer.from(RAW);altered[10]^=1;assert.throws(()=>m.encryptOriginal(altered,p,SPEC),/BOOTSTRAP_ORIGINAL_INTEGRITY/);
});
test('public proof refuses changed identity, key, fingerprint and extra private fields',async()=>{
 const p=await proof();
 for(const changed of [
  {...p,source_sha256:'a'.repeat(64)},{...p,source_date:'2026-11-29'},
  {...p,source_revision:8},{...p,raw_bytes:99},{...p,source_identity_sha256:'a'.repeat(64)},
  {...p,recipient_fingerprint:'b'.repeat(64)},{...p,private_key:'not allowed'},
  {...p,public_key_spki_base64:Buffer.alloc(44).toString('base64')}
 ])assert.throws(()=>m.verifyProof(changed,SPEC),/^Error: BOOTSTRAP_/);
});
test('tampered ciphertext, salt, IV or authentication tag cannot import',async()=>{
 const e=env(root),payload=m.encryptOriginal(RAW,await proof(e),SPEC);
 for(const key of ['ciphertext','salt','iv','tag']){
  const altered=copy(payload),bytes=Buffer.from(altered[key],'base64');bytes[0]^=1;altered[key]=bytes.toString('base64');
  assert.throws(()=>m.decryptOriginal(altered,e,SPEC),/^Error: BOOTSTRAP_/);
 }
});
test('proof and ephemeral header are authenticated and unknown payload fields rejected',async()=>{
 const e=env(root),payload=m.encryptOriginal(RAW,await proof(e),SPEC);
 const altered=copy(payload);altered.header.proof.observed_main_commit='c'.repeat(40);
 assert.throws(()=>m.decryptOriginal(altered,e,SPEC),/BOOTSTRAP_PAYLOAD_AUTHENTICATION/);
 assert.throws(()=>m.decryptOriginal({...payload,raw:'not allowed'},e,SPEC),/BOOTSTRAP_PAYLOAD/);
 const wrong=copy(payload);wrong.header.private_key='not allowed';assert.throws(()=>m.decryptOriginal(wrong,e,SPEC),/BOOTSTRAP_PAYLOAD/);
 const bad=copy(payload);bad.header.ephemeral_public_key_spki_base64=Buffer.alloc(44).toString('base64');assert.throws(()=>m.decryptOriginal(bad,e,SPEC),/^Error: BOOTSTRAP_/);
});
test('public-key output is outside repository and cannot overwrite files or follow a symlink',async()=>{
 const a=area(),e=env(a.repo),dest=path.join(a.out,'public-key.json');
 const result=await m.keyPhase(dest,{env:e,fetcher:fetcher(),spec:SPEC});
 assert.equal(result.private_key_persisted,false);assert.equal(result.publications,0);
 const written=JSON.parse(fs.readFileSync(dest));m.verifyProof(written,SPEC);
 assert.equal(fs.statSync(dest).mode&0o777,0o600);
 await assert.rejects(m.keyPhase(dest,{env:e,fetcher:fetcher(),spec:SPEC}),/BOOTSTRAP_OUTPUT_EXISTS_OR_PATH/);
 await assert.rejects(m.keyPhase(path.join(a.repo,'private.json'),{env:e,fetcher:fetcher(),spec:SPEC}),/BOOTSTRAP_PRIVATE_OUTPUT_REQUIRED/);
 const symlink=path.join(a.base,'link');fs.symlinkSync(a.out,symlink,'dir');
 await assert.rejects(m.keyPhase(path.join(symlink,'key.json'),{env:e,fetcher:fetcher(),spec:SPEC}),/BOOTSTRAP_OUTPUT_PATH/);
});
function integrationArea(){
 const a=area(),e=env(a.repo);
 const file=process.env.CT593_TEST_CACHE_MODULE||'/workspace/work/emergencia-593-20261129/cache-original/scripts/observador-593/source-cache.mjs';
 assert.ok(fs.existsSync(file),'Set CT593_TEST_CACHE_MODULE to the reviewed original source-cache.mjs');
 e.CT593_CACHE_MODULE=path.resolve(file);e.CT593_CACHE_MODULE_SHA256=m.sha(fs.readFileSync(file));return {...a,e};
}
test('import rewraps exact original with the original cache seal, writes only ciphertext and does not publish',async()=>{
 const a=integrationArea(),p=await proof(a.e),payload=m.encryptOriginal(RAW,p,SPEC);
 const input=path.join(a.base,'input.sealed.json'),out=path.join(a.out,'sealed.json');fs.writeFileSync(input,JSON.stringify(payload));
 const result=await m.importPhase(input,out,{env:a.e,fetcher:fetcher(),spec:SPEC});
 assert.equal(result.raw_sha256_verified,true);assert.equal(result.raw_written,false);assert.equal(result.publications,0);assert.equal(result.receiver_writes,0);
 assert.equal(result.sealed_sha256,m.sha(fs.readFileSync(out)));assert.equal(fs.statSync(out).mode&0o777,0o600);
 const cache=await import(pathToFileURL(a.e.CT593_CACHE_MODULE).href);
 assert.deepEqual(cache.unseal(JSON.parse(fs.readFileSync(out)),SPEC.sha,a.e),RAW);
 assert.ok(!JSON.stringify(result).includes(TOKEN));assert.ok(!JSON.stringify(result).includes(RAW.toString('base64')));
});
test('import verifies reviewed cache module SHA before importing and leaves no output on mismatch',async()=>{
 const a=integrationArea(),payload=m.encryptOriginal(RAW,await proof(a.e),SPEC);
 const input=path.join(a.base,'payload.json'),out=path.join(a.out,'sealed.json');fs.writeFileSync(input,JSON.stringify(payload));
 await assert.rejects(m.importPhase(input,out,{env:{...a.e,CT593_CACHE_MODULE_SHA256:'a'.repeat(64)},fetcher:fetcher(),spec:SPEC}),/BOOTSTRAP_CACHE_MODULE_IDENTITY/);
 assert.equal(fs.existsSync(out),false);
});
test('source identity advancement during import prevents writing the sealed backup',async()=>{
 const a=integrationArea(),payload=m.encryptOriginal(RAW,await proof(a.e),SPEC);
 const input=path.join(a.base,'payload.json'),out=path.join(a.out,'sealed.json');fs.writeFileSync(input,JSON.stringify(payload));
 const f=fetcher(SPEC,(d,reads,url)=>{if(reads>=2&&!url.endsWith('/git/ref/heads/main'))d.state.revision_fuente.secuencia=8;});
 await assert.rejects(m.importPhase(input,out,{env:a.e,fetcher:f,spec:SPEC}),/BOOTSTRAP_PUBLISHED_SOURCE_CHANGED/);assert.equal(fs.existsSync(out),false);
});
