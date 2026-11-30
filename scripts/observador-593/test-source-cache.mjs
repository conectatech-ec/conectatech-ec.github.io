import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {context,writePrivate,validateBytes,seal,unseal,apiReader,verifyArtifact,budget,lookup,pack,restore,REPO,BRANCH,WORKFLOW,CONTRACT,PREFIX,BUDGET} from './source-cache.mjs';

const RAW=Buffer.concat([Buffer.from('PK\x03\x04'),Buffer.alloc(200,17)]);
const SHA=crypto.createHash('sha256').update(RAW).digest('hex');
const OLDRAW=Buffer.concat([Buffer.from('PK\x03\x04'),Buffer.alloc(200,31)]);
const OLD=crypto.createHash('sha256').update(OLDRAW).digest('hex');
const env={GITHUB_REPOSITORY:REPO,GITHUB_REF:'refs/heads/'+BRANCH,CF_FREE_ONLY_CONFIRMED:'true',PILOT_TOKEN:'private-synthetic-token-never-printed',GITHUB_TOKEN:'synthetic-read-token'};
const run={id:123,repository:{full_name:REPO},head_repository:{full_name:REPO},head_branch:BRANCH,path:WORKFLOW,event:'workflow_dispatch'};
const artifact=sha=>({id:456,name:PREFIX+sha,expired:false,size_in_bytes:500,digest:'sha256:'+'a'.repeat(64),workflow_run:{id:123}});
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ct593-source-cache-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo'),work=path.join(root,'private'),restored=path.join(root,'restored');
 fs.mkdirSync(path.join(repo,'datos-593'),{recursive:true});fs.mkdirSync(restored);
 fs.writeFileSync(path.join(repo,'datos-593/estado-ultimo-corte.json'),JSON.stringify({origen_sha256:OLD}));
 const ctx=context({repo,work,sha:SHA},{...env});
 writePrivate(path.join(work,'reservation.json'),JSON.stringify({sha256:SHA,lease_until:Date.now()+900000,lease_token:'1'.repeat(36),stage:'claimed'}));
 return {root,repo,work,restored,ctx};
}
function apiFixture({previous=true,source=false,tooLarge=false,origin=run}={}){
 return async url=>{
  if(url==='/actions/runs/123')return origin;
  if(url==='/actions/artifacts/456')return artifact(OLD);
  if(url.includes('?name='+PREFIX+OLD))return {total_count:previous?1:0,artifacts:previous?[artifact(OLD)]:[]};
  if(url.includes('?name='+PREFIX+SHA))return {total_count:source?1:0,artifacts:source?[artifact(SHA)]:[]};
  if(url==='/actions/artifacts?per_page=100&page=1')return {total_count:1,artifacts:[{name:PREFIX+OLD,expired:false,size_in_bytes:tooLarge?BUDGET:500}]};
  throw Error('unexpected private path '+url);
 };
}
test('encrypted envelope round-trips exact bytes without recording keys or raw contents',()=>{
 const sealed=seal(RAW,SHA,env);assert.deepEqual(unseal(sealed,SHA,env),RAW);
 const text=JSON.stringify(sealed);assert(!text.includes(env.PILOT_TOKEN));assert(!text.includes(RAW.toString('base64')));
 assert.equal(sealed.contract,CONTRACT);
});
test('ciphertext alteration and wrong existing key fail closed',()=>{
 const sealed=seal(RAW,SHA,env),mutated=structuredClone(sealed);
 const raw=Buffer.from(mutated.ciphertext,'base64');raw[20]^=1;mutated.ciphertext=raw.toString('base64');
 assert.throws(()=>unseal(mutated,SHA,env),/AUTHENTICITY/);
 assert.throws(()=>unseal(sealed,SHA,{...env,PILOT_TOKEN:'wrong-long-synthetic-existing-key'}),/AUTHENTICITY/);
});
test('foreign SHA, malformed envelope and invented raw XLSX fail',()=>{
 assert.throws(()=>unseal(seal(RAW,SHA,env),OLD,env),/ENVELOPE/);
 assert.throws(()=>unseal({...seal(RAW,SHA,env),secret:'not allowed'},SHA,env),/ENVELOPE/);
 assert.throws(()=>validateBytes(Buffer.alloc(204),SHA),/INTEGRITY/);
 assert.throws(()=>validateBytes(RAW,OLD),/INTEGRITY/);
});
test('private workspace must be outside repository and scope is restricted',t=>{
 const x=setup(t);
 assert.throws(()=>context({repo:x.repo,work:path.join(x.repo,'raw'),sha:SHA},env),/PRIVATE_WORK/);
 for(const key of ['GITHUB_REPOSITORY','GITHUB_REF','CF_FREE_ONLY_CONFIRMED'])assert.throws(()=>context({repo:x.repo,work:x.work,sha:SHA},{...env,[key]:'foreign'}),/SCOPE/);
});
test('API reads remain in one repository, never follow redirects and do not mutate',async()=>{
 const calls=[],read=apiReader(env,async(url,opts)=>{calls.push({url,opts});return {ok:true,text:async()=>JSON.stringify({artifacts:[],total_count:0})};});
 await read('/actions/artifacts?per_page=100&page=1');
 assert.equal(calls[0].url,'https://api.github.com/repos/'+REPO+'/actions/artifacts?per_page=100&page=1');
 assert.equal(calls[0].opts.redirect,'error');assert.equal(calls[0].opts.method,'GET');
 assert.equal(calls[0].opts.headers.Authorization,'Bearer '+env.GITHUB_TOKEN);
 await assert.rejects(()=>read('/actions/artifacts/../secrets'),/API_SCOPE/);
 assert.throws(()=>apiReader({...env,GITHUB_TOKEN:''}),/GITHUB_AUTH/);
});
test('redirect/network failure never forwards authorization to another host',async()=>{
 const read=apiReader(env,async()=>{throw Error('redirect to another provider');});
 await assert.rejects(()=>read('/actions/artifacts?per_page=100&page=1'),/GITHUB_READ/);
});
test('artifact requires original publisher/repository/branch, never foreign workflow',async()=>{
 await verifyArtifact(artifact(OLD),OLD,async()=>run);
 for(const key of ['head_branch','path','event'])await assert.rejects(()=>verifyArtifact(artifact(OLD),OLD,async()=>({...run,[key]:'foreign'})),/ORIGIN/);
 await assert.rejects(()=>verifyArtifact(artifact(OLD),OLD,async()=>({...run,repository:{full_name:'foreign/repo'}})),/ORIGIN/);
 await assert.rejects(()=>verifyArtifact({...artifact(OLD),expired:true},OLD,async()=>run),/IDENTITY/);
 await assert.rejects(()=>verifyArtifact({...artifact(OLD),digest:''},OLD,async()=>run),/IDENTITY/);
});
test('lookup records previous artifact but never reads an Excel or calls receiver',async t=>{
 const x=setup(t),sel=await lookup(x.ctx,apiFixture());
 assert.equal(sel.previous_artifact.id,456);assert.equal(sel.source_artifact,null);
 assert.equal(fs.existsSync(path.join(x.work,'previous.xlsx')),false);
 assert.equal(fs.existsSync(path.join(x.work,'Reporte-Inventario.xlsx')),false);
 assert.equal(fs.statSync(path.join(x.work,'cache-selection.json')).mode&0o777,0o600);
});
test('private raw already downloaded by original entry is packed without second download',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());
 writePrivate(path.join(x.work,'Reporte-Inventario.xlsx'),RAW);
 let count=0;assert.equal(await pack(x.ctx,'unused',async()=>{count++;throw Error('should not request');}),true);
 assert.equal(count,0);const file=path.join(x.work,'source-cache/sealed.json');
 assert.equal(fs.statSync(file).mode&0o777,0o600);assert.deepEqual(unseal(JSON.parse(fs.readFileSync(file)),SHA,env),RAW);
});
test('already-published cache miss fetches exact authenticated receiver once without normalizer',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());let count=0;
 await pack(x.ctx,'approved-original-central-http.mjs',async(transport,p,e)=>{
  count++;assert.equal(p,'/commercial/report?sha256='+SHA);assert.equal(e.PILOT_TOKEN,env.PILOT_TOKEN);
  return {status:200,bytes_b64:RAW.toString('base64')};
 });
 assert.equal(count,1);assert(!fs.existsSync(path.join(x.work,'Reporte-Inventario.xlsx')));
});
test('existing source artifact avoids re-upload but still prepares the persistent mirror from the received original',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture({source:true}));
 writePrivate(path.join(x.work,'Reporte-Inventario.xlsx'),RAW);
 assert.equal(await pack(x.ctx,'unused',async()=>assert.fail('no download')),true);
 assert.deepEqual(unseal(JSON.parse(fs.readFileSync(path.join(x.work,'source-cache/sealed.json'))),SHA,env),RAW);
});
test('exhausted artifact budget never prevents preparing the last-valid encrypted original',async t=>{
 const x=setup(t);const s=await lookup(x.ctx,apiFixture({tooLarge:true}));assert.equal(s.budget.can_upload,false);
 writePrivate(path.join(x.work,'Reporte-Inventario.xlsx'),RAW);
 assert.equal(await pack(x.ctx,'unused',async()=>assert.fail('no second download')),true);
 assert.deepEqual(unseal(JSON.parse(fs.readFileSync(path.join(x.work,'source-cache/sealed.json'))),SHA,env),RAW);
});
test('unknown/incomplete artifact budget cannot open storage consumption',async()=>{
 const b=await budget(async()=>({total_count:2500,artifacts:[]}));
 assert.equal(b.can_upload,false);assert.equal(b.complete,false);
});
test('missing expiration metadata never undercounts encrypted-cache storage',async()=>{
 const b=await budget(async()=>({total_count:1,artifacts:[{name:PREFIX+SHA,size_in_bytes:500}]}));
 assert.equal(b.can_upload,false);assert.equal(b.complete,false);
});
test('expired or foreign lease cannot retrieve a private source',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());
 for(const altered of [{sha256:OLD},{lease_until:0},{lease_token:'invalid'},{stage:'complete'}]){
  const file=path.join(x.work,'reservation.json'),original=JSON.parse(fs.readFileSync(file));
  writePrivate(file,JSON.stringify({...original,...altered}));
  await assert.rejects(()=>pack(x.ctx,'unused',async()=>assert.fail('no read')),/RESERVATION/);
  writePrivate(file,JSON.stringify(original));
 }
});
test('restore authenticates original artifact and raw hash into previous.xlsx outside checkout',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());
 writePrivate(path.join(x.restored,'sealed.json'),JSON.stringify(seal(OLDRAW,OLD,env)));
 assert.equal(await restore(x.ctx,x.restored,'456',apiFixture()),456);
 assert.deepEqual(fs.readFileSync(path.join(x.work,'previous.xlsx')),OLDRAW);
 assert.equal(fs.statSync(path.join(x.work,'previous.xlsx')).mode&0o777,0o600);
 assert(!fs.existsSync(path.join(x.repo,'previous.xlsx')));
});
test('restore rejects artifact replacement and unrelated original without writing previous',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());writePrivate(path.join(x.restored,'sealed.json'),JSON.stringify(seal(RAW,SHA,env)));
 await assert.rejects(()=>restore(x.ctx,x.restored,'456',apiFixture()),/ENVELOPE/);
 const changed=async url=>url==='/actions/artifacts/456'?{...artifact(OLD),digest:'sha256:'+'b'.repeat(64)}:run;
 await assert.rejects(()=>restore(x.ctx,x.restored,'456',changed),/ARTIFACT_CHANGED/);
 await assert.rejects(()=>restore(x.ctx,x.restored,'123',apiFixture()),/IDENTITY/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('base advancing after lookup does not restore an old original',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());
 fs.writeFileSync(path.join(x.repo,'datos-593/estado-ultimo-corte.json'),JSON.stringify({origen_sha256:SHA}));
 await assert.rejects(()=>restore(x.ctx,x.restored,'456',apiFixture()),/BASE_CHANGED/);
});
test('symlink original and symlink artifact are refused',async t=>{
 const x=setup(t);await lookup(x.ctx,apiFixture());const outside=path.join(x.root,'secret');fs.writeFileSync(outside,RAW);
 fs.symlinkSync(outside,path.join(x.work,'Reporte-Inventario.xlsx'));
 await assert.rejects(()=>pack(x.ctx,'unused',async()=>assert.fail('no read')),/PATH/);
 fs.symlinkSync(outside,path.join(x.restored,'sealed.json'));
 await assert.rejects(()=>restore(x.ctx,x.restored,'456',apiFixture()),/PATH/);
});
