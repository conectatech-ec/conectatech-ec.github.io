import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes,hkdfSync,createCipheriv} from 'node:crypto';
import {OLD,CURRENT,REPOSITORY,guard,seal,unseal,published,pending,durable,retireVerified,runPhase} from './retire-superseded.mjs';
const root=await mkdtemp(join(tmpdir(),'ct593-superseded-test-'));
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS '+name);}
const env={GITHUB_REF:'refs/heads/automatizacion/piloto-cloud-3sku-20261015',CF_FREE_ONLY_CONFIRMED:'true',CT593_INSTALL_AUTHORIZATION:'DG29_REPARAR_REINTENTOS_593_V1',GITHUB_RUN_ATTEMPT:'1',GITHUB_REPOSITORY:REPOSITORY,GITHUB_RUN_ID:'1234',GITHUB_WORKSPACE:join(root,'repo'),PILOT_TOKEN:'synthetic-private-token',GITHUB_TOKEN:'synthetic-github-token'};
const work=join(root,'prepared'),restored=join(root,'restored');await mkdir(restored);
const hash=x=>createHash('sha256').update(x).digest('hex');
const generated='2026-11-29T03:24:27Z';
function fetcher(overrides={}){return async url=>{
 if(url.includes('/git/ref/'))return Response.json({object:{sha:'a'.repeat(40)}});
 if(url.includes('/actions/artifacts/'))return Response.json({id:99,name:'ct593-superseded-1234-'+OLD.slice(0,12),expired:false,size_in_bytes:1000,digest:'sha256:'+'f'.repeat(64),workflow_run:{id:1234,head_branch:'automatizacion/piloto-cloud-3sku-20261015'},...overrides.artifact});
 return Response.json(url.endsWith('estado-ultimo-corte.json')?{origen_sha256:CURRENT,fecha_corte:'2026-11-28',revision_fuente:{secuencia:7,generado_en:generated},...overrides.state}:{sha256_original:CURRENT,fecha_corte:'2026-11-28',revision_fuente:{secuencia:7,generado_en:generated},...overrides.cut});
};}
function transport(overrides={}){
 const writes=[];const call=async(path,body)=>{
  if(body){writes.push(body);assert.fail('No mutation permitted by this fixture');}
  if(path.includes('/commercial/report?'))return {bytes:overrides.raw??Buffer.alloc(200,1),status:200};
  const value=path.includes('?sha256=')?{sha256:OLD,status:'received',attempts:8,lease_active:false,...overrides.receipt}:{pending:true,file_sha256:OLD,...overrides.inbox};
  return {bytes:Buffer.from(JSON.stringify(value)),status:200};
 };return {call,writes};
}
const opts={work,restored};
async function run(overrides={},phase='prepare',config={}){const t=transport(overrides);try{return await runPhase(phase,opts,{env:{...env,...config},fetcher:fetcher(overrides),transport:t.call});}finally{assert.equal(t.writes.length,0);}}
function envelope(header={},token=env.PILOT_TOKEN){
 const h={contract:'CT593_SUPERSEDED_ENCRYPTED_BACKUP_V1',old_sha256:OLD,current_sha256:CURRENT,current_date:'2026-11-28',current_revision:7,repository:REPOSITORY,run_id:'1234',old_attempts:8,raw_size:200,...header};
 const salt=randomBytes(32),iv=randomBytes(12),key=hkdfSync('sha256',Buffer.from(token),salt,Buffer.from(h.contract),32),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(JSON.stringify(h)));
 const ciphertext=Buffer.concat([cipher.update(Buffer.alloc(200,1)),cipher.final()]);
 return Buffer.from(JSON.stringify({header:h,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')}));
}
function artifactEnv(encoded){return {...env,CT593_BACKUP_ARTIFACT_ID:'99',CT593_BACKUP_ARTIFACT_DIGEST:'f'.repeat(64),CT593_EXPECTED_BACKUP_SHA:hash(encoded)};}
try{
await test('authorization requires original branch, free-only, first attempt, repository, run and private token',()=>{
 guard(env);for(const k of ['GITHUB_REF','CF_FREE_ONLY_CONFIRMED','CT593_INSTALL_AUTHORIZATION','GITHUB_RUN_ATTEMPT','GITHUB_REPOSITORY','GITHUB_RUN_ID','PILOT_TOKEN'])assert.throws(()=>guard({...env,[k]:k==='PILOT_TOKEN'?'':'wrong'}));
});
await test('empty inbox is a no-op without claim or dispatch',async()=>assert.equal((await run({inbox:{pending:false,file_sha256:null}})).stage,'superseded_source_noop'));
await test('a different pending SHA cannot be retired',async()=>assert.equal((await run({inbox:{file_sha256:CURRENT}})).backup_required,false));
await test('active original lease is preserved',async()=>assert.equal((await run({receipt:{lease_active:true}})).reason,'active_original_lease'));
await test('expired or rejected receipt cannot be claimed',async()=>assert.equal((await run({receipt:{status:'expired'}})).reason,'no_matching_received_receipt'));
await test('foreign receipt identity cannot be claimed',async()=>assert.equal((await run({receipt:{sha256:CURRENT}})).reason,'no_matching_received_receipt'));
await test('missing accumulated counter blocks reconciliation',async()=>await assert.rejects(()=>run({receipt:{attempts:null}}),/EXHAUSTED_RECEIPT_REQUIRED/));
await test('fewer than eight attempts cannot be retired',async()=>await assert.rejects(()=>run({receipt:{attempts:7}}),/EXHAUSTED_RECEIPT_REQUIRED/));
await test('unknown lease state fails closed',async()=>await assert.rejects(()=>run({receipt:{lease_active:null}}),/EXHAUSTED_RECEIPT_REQUIRED/));
await test('newer canonical source blocks every operation',async()=>await assert.rejects(()=>run({state:{origen_sha256:'c'.repeat(64)}}),/PUBLISHED_CANONICAL_CHANGED/));
await test('canonical revision or date mismatch blocks every operation',async()=>{
 await assert.rejects(()=>run({cut:{fecha_corte:'2026-11-29'}}),/PUBLISHED_CANONICAL_CHANGED/);
 await assert.rejects(()=>run({state:{revision_fuente:{secuencia:8,generado_en:generated}}}),/PUBLISHED_CANONICAL_CHANGED/);
});
await test('generation must match in state and canonical receipt',async()=>await assert.rejects(()=>run({cut:{revision_fuente:{secuencia:7,generado_en:'2026-11-29T03:25:00Z'}}}),/PUBLISHED_CANONICAL_CHANGED/));
await test('published snapshot resolves main and both exact R7 records',async()=>assert.equal((await published(fetcher(),env)).commit,'a'.repeat(40)));
await test('private backup cannot be written into repository',async()=>await assert.rejects(()=>runPhase('prepare',{work:join(env.GITHUB_WORKSPACE,'private')},{env,fetcher:fetcher(),transport:transport().call}),/PRIVATE_WORK_MUST_BE_OUTSIDE_REPO/));
await test('wrong original file digest blocks backup and retirement',async()=>await assert.rejects(()=>run(),/OLD_SOURCE_INTEGRITY/));
await test('raw size cap blocks backup before encryption',async()=>await assert.rejects(()=>run({raw:Buffer.alloc(1000001)}),/OLD_SOURCE_INTEGRITY/));
await test('encryption refuses fabricated original bytes',()=>assert.throws(()=>seal(Buffer.alloc(200),env.PILOT_TOKEN,{}),/OLD_SOURCE_INTEGRITY/));
await test('encrypted backup is bound to source, target and current workflow run',()=>{
 for(const alter of [{run_id:'999'},{old_sha256:CURRENT},{current_sha256:OLD},{current_revision:8}])assert.throws(()=>unseal(envelope(alter),env.PILOT_TOKEN,env),/ENCRYPTED_BACKUP_IDENTITY/);
});
await test('wrong private token cannot authenticate encrypted artifact',()=>assert.throws(()=>unseal(envelope(), 'wrong-token',env),/ENCRYPTED_BACKUP_AUTHENTICATION/));
await test('modified ciphertext cannot authenticate encrypted artifact',()=>{
 const e=JSON.parse(envelope());const body=Buffer.from(e.ciphertext,'base64');body[0]^=1;e.ciphertext=body.toString('base64');assert.throws(()=>unseal(Buffer.from(JSON.stringify(e)),env.PILOT_TOKEN,env),/ENCRYPTED_BACKUP_AUTHENTICATION/);
});
await test('authenticated encrypted content still requires exact old-source digest',()=>assert.throws(()=>unseal(envelope(),env.PILOT_TOKEN,env),/ENCRYPTED_BACKUP_AUTHENTICATION/));
await test('missing durable artifact ID, digest or restored-file hash fails closed',async()=>await assert.rejects(()=>durable(fetcher(),env,Buffer.from('test')),/DURABLE_BACKUP_PROOF_REQUIRED/));
await test('durable evidence requires authenticated same-run artifact metadata',async()=>{
 const encoded=Buffer.from('synthetic encrypted bytes'),e=artifactEnv(encoded);assert.equal(await durable(fetcher(),e,encoded),'99');
 for(const artifact of [{id:100},{expired:true},{workflow_run:{id:999,head_branch:'automatizacion/piloto-cloud-3sku-20261015'}},{name:'another artifact'},{digest:'sha256:'+'e'.repeat(64)}])await assert.rejects(()=>durable(fetcher({artifact}),e,encoded),/DURABLE_ARTIFACT_IDENTITY/);
});
await test('artifact metadata requires an existing authenticated GitHub connection',async()=>{
 const b=Buffer.from('fixture');await assert.rejects(()=>durable(fetcher(),{...artifactEnv(b),GITHUB_TOKEN:''},b),/ARTIFACT_READ_AUTH_REQUIRED/);
});
await test('retirement rejects same prepared directory as alleged restored artifact',async()=>await assert.rejects(()=>runPhase('retire',{work,restored:work},{env,fetcher:fetcher(),transport:transport().call}),/RESTORED_ARTIFACT_DIRECTORY_REQUIRED/));
await test('restored ciphertext hash must match upload-phase output',async()=>{
 const encoded=envelope();await writeFile(join(restored,'sealed.json'),encoded);
 await assert.rejects(()=>run({},'retire',{...artifactEnv(encoded),CT593_EXPECTED_BACKUP_SHA:'0'.repeat(64)}),/DURABLE_BACKUP_PROOF_REQUIRED/);
});
await test('valid artifact metadata cannot bypass failed decryption before claim',async()=>{
 const encoded=envelope();await writeFile(join(restored,'sealed.json'),encoded);
 await assert.rejects(()=>run({},'retire',{...artifactEnv(encoded),PILOT_TOKEN:'wrong-token'}),/ENCRYPTED_BACKUP_AUTHENTICATION/);
});
async function finalFixture(alter={}){
 const e=artifactEnv(Buffer.from('fixture')),header={old_sha256:OLD,current_sha256:CURRENT,run_id:env.GITHUB_RUN_ID,old_attempts:8};
 const first=await published(fetcher(),e),writes=[];let rejected=false;
 const token='11111111-1111-4111-8111-111111111111';
 const request=async(path,body)=>{
  if(body){
   writes.push(body);
   if(body.status==='claim')return {bytes:Buffer.from(JSON.stringify({sha256:OLD,lease_token:token,lease_until:Date.now()+900000,...alter.claim})),status:200};
   if(body.status==='rejected'){
    assert.equal(body.lease_token,token);assert.equal(body.sha256,OLD);assert.equal(body.error_code,'SUPERSEDED_BY_VALIDATED_SOURCE');
    if(alter.rejectThrows)throw Error('synthetic completion failure');
    rejected=true;return {bytes:Buffer.from(JSON.stringify({completed:true,raw_file_erased:true,status:'rejected',...alter.result})),status:200};
   }
   if(body.status==='release')return {bytes:Buffer.from('{"released":true}'),status:200};
   assert.fail('No dispatch or other operation');
  }
  const value=path.includes('?sha256=')?{sha256:OLD,status:rejected?'rejected':'received',attempts:8,lease_active:false,...(rejected?{error_code:'SUPERSEDED_BY_VALIDATED_SOURCE',...alter.readback}:alter.receipt)}:{pending:true,file_sha256:OLD};
  return {bytes:Buffer.from(JSON.stringify(value)),status:200};
 };
 let refs=0;const f=async(url,opt)=>{
  if(url.includes('/git/ref/'))refs++;
  if(alter.advanceAfterClaim&&refs>=2)return fetcher({state:{origen_sha256:'c'.repeat(64)}})(url,opt);
  return fetcher()(url,opt);
 };
 return {e,header,first,writes,request,f,run:()=>retireVerified(request,f,e,first,header,e.CT593_EXPECTED_BACKUP_SHA)};
}
await test('verified retirement uses one official claim/reject and preserves accumulated count',async()=>{
 const x=await finalFixture(),r=await x.run();assert.equal(r.stage,'superseded_source_retired');assert.equal(r.attempts_preserved,8);
 assert.deepEqual(x.writes.map(b=>b.status),['claim','rejected']);assert.equal(r.dispatches,0);
});
await test('a lease acquired by another process before claim blocks retirement',async()=>{
 const x=await finalFixture({receipt:{lease_active:true}});await assert.rejects(x.run,/SOURCE_CHANGED_BEFORE_CLAIM/);assert.deepEqual(x.writes,[]);
});
await test('an accumulated counter change before claim blocks retirement',async()=>{
 const x=await finalFixture({receipt:{attempts:9}});await assert.rejects(x.run,/SOURCE_CHANGED_BEFORE_CLAIM/);assert.deepEqual(x.writes,[]);
});
await test('a wrong claim identity or lease cannot erase the original',async()=>{
 for(const claim of [{sha256:CURRENT},{lease_token:'unsafe token'},{lease_until:0}]){
  const x=await finalFixture({claim});await assert.rejects(x.run,/ORIGINAL_CLAIM_IDENTITY/);assert.deepEqual(x.writes.map(b=>b.status),['claim']);
 }
});
await test('canonical advancement after claim releases the same lease without retirement',async()=>{
 const x=await finalFixture({advanceAfterClaim:true});await assert.rejects(x.run,/PUBLISHED_CANONICAL_CHANGED/);assert.deepEqual(x.writes.map(b=>b.status),['claim','release']);
});
await test('failed original completion releases its lease and does not dispatch',async()=>{
 const x=await finalFixture({rejectThrows:true});await assert.rejects(x.run,/synthetic completion failure/);assert.deepEqual(x.writes.map(b=>b.status),['claim','rejected','release']);
});
await test('post-completion counter mismatch cannot be declared verified',async()=>{
 const x=await finalFixture({readback:{attempts:0}});await assert.rejects(x.run,/SUPERSEDED_READBACK_NOT_VERIFIED/);assert.deepEqual(x.writes.map(b=>b.status),['claim','rejected']);
});
await test('another backup header cannot enter the verified retirement stage',async()=>{
 const x=await finalFixture();x.header.current_sha256=OLD;await assert.rejects(x.run,/VERIFIED_BACKUP_IDENTITY/);assert.deepEqual(x.writes,[]);
});
console.log(JSON.stringify({tests:passed,passed,synthetic:true,real_private_file_used:false,provider_writes:0,claims:0,dispatches:0}));
}finally{await rm(root,{recursive:true,force:true});}
