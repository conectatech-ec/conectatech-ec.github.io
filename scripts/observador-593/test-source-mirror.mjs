import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {context,writePrivate,seal,unseal,lookup,pack,restore,publishMirror,assertCurrent,REPO,BRANCH,MIRROR} from './source-cache.mjs';

const raw=n=>Buffer.concat([Buffer.from('PK\x03\x04'),Buffer.alloc(240,n)]);
const OLDRAW=raw(31),RAW=raw(17),THIRDRAW=raw(49);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const OLD=sha(OLDRAW),SHA=sha(RAW),THIRD=sha(THIRDRAW);
const ENV={GITHUB_REPOSITORY:REPO,GITHUB_REF:'refs/heads/'+BRANCH,CF_FREE_ONLY_CONFIRMED:'true',PILOT_TOKEN:'synthetic-private-existing-key-for-mirror',GITHUB_TOKEN:'synthetic-read-only-token'};
const failAPI=async()=>assert.fail('mirror path must not call GitHub artifact APIs');

function setup(t,{current=OLD,source=SHA,withMirror=true}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ct593-mirror-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo'),work=path.join(root,'private');
 fs.mkdirSync(path.join(repo,'datos-593'),{recursive:true});
 const state=path.join(repo,'datos-593/estado-ultimo-corte.json');
 const cut=path.join(repo,'datos-593/corte-comercial-publico-validado.json');
 fs.writeFileSync(state,JSON.stringify({origen_sha256:current}));
 fs.writeFileSync(cut,JSON.stringify({sha256_original:current,revision_fuente:{anterior_sha256:'a'.repeat(64)}}));
 const filename=path.join(repo,MIRROR);
 if(withMirror)fs.writeFileSync(filename,JSON.stringify(seal(current===OLD?OLDRAW:RAW,current,ENV)));
 const ctx=context({repo,work,sha:source},{...ENV,GITHUB_OUTPUT:path.join(root,'outputs')});
 writePrivate(path.join(work,'reservation.json'),JSON.stringify({sha256:source,lease_until:Date.now()+900000,lease_token:'1'.repeat(36),stage:'claimed'}));
 return {root,repo,work,state,cut,filename,ctx};
}
function prepared(x,extra={}){
 writePrivate(path.join(x.work,'reservation.json'),JSON.stringify({sha256:x.ctx.sha,lease_until:Date.now()+900000,lease_token:'1'.repeat(36),stage:'prepared',base_sha256:x.ctx.previous,...extra}));
 fs.writeFileSync(x.cut,JSON.stringify({sha256_original:x.ctx.sha,revision_fuente:{anterior_sha256:x.ctx.previous}}));
}
async function packed(x){
 await lookup(x.ctx,failAPI);
 writePrivate(path.join(x.work,'Reporte-Inventario.xlsx'),RAW);
 await pack(x.ctx,'unused',async()=>assert.fail('received original must not be downloaded again'));
}

test('bootstrap restores exact published original from persistent encrypted mirror without artifact requests',async t=>{
 const x=setup(t);const before=fs.readFileSync(x.filename);
 const sel=await lookup(x.ctx,failAPI);
 assert.equal(sel.previous_kind,'mirror');assert.equal(sel.previous_artifact,null);
 assert.equal(await restore(x.ctx,undefined,undefined,failAPI),'mirror');
 assert.deepEqual(fs.readFileSync(path.join(x.work,'previous.xlsx')),OLDRAW);
 assert.equal(fs.statSync(path.join(x.work,'previous.xlsx')).mode&0o777,0o600);
 assert.deepEqual(fs.readFileSync(x.filename),before);
 assert(!fs.existsSync(path.join(x.repo,'previous.xlsx')));
});
test('main publication route can assert atomic headers without private keys or receiver access',t=>{
 const x=setup(t),before=fs.readFileSync(x.filename);
 const ctx=context({repo:x.repo,work:x.work,sha:OLD},{GITHUB_REPOSITORY:REPO,GITHUB_REF:'refs/heads/main'},{assertOnly:true});
 assert.equal(assertCurrent(ctx),true);assert.deepEqual(fs.readFileSync(x.filename),before);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
 assert.throws(()=>publishMirror(ctx),/ASSERT_ONLY/);
});
test('atomic assertion rejects a new state or cut with an older encrypted backup',t=>{
 const x=setup(t);
 const ctx=context({repo:x.repo,work:x.work,sha:OLD},ENV,{assertOnly:true});
 fs.writeFileSync(x.state,JSON.stringify({origen_sha256:SHA}));
 assert.throws(()=>assertCurrent(ctx),/ATOMIC_BACKUP_MISMATCH/);
 fs.writeFileSync(x.state,JSON.stringify({origen_sha256:OLD}));
 fs.writeFileSync(x.cut,JSON.stringify({sha256_original:SHA}));
 assert.throws(()=>assertCurrent(ctx),/ATOMIC_BACKUP_MISMATCH/);
});
test('atomic assertion rejects missing current backup and malformed cipher headers',t=>{
 const x=setup(t),ctx=context({repo:x.repo,work:x.work,sha:OLD},ENV,{assertOnly:true});
 fs.unlinkSync(x.filename);assert.throws(()=>assertCurrent(ctx),/PREVIOUS_BACKUP_UNAVAILABLE/);
 const envelope=seal(OLDRAW,OLD,ENV);envelope.algorithm='PLAIN';fs.writeFileSync(x.filename,JSON.stringify(envelope));
 assert.throws(()=>assertCurrent(ctx),/ENVELOPE/);
});
test('missing artifact cache cannot interrupt recovery of the persistent current original',async t=>{
 const x=setup(t);let calls=0;
 await lookup(x.ctx,async()=>{calls++;return {artifacts:[],total_count:0};});
 await restore(x.ctx,undefined,undefined,async()=>{calls++;return {artifacts:[],total_count:0};});
 assert.equal(calls,0);assert.deepEqual(fs.readFileSync(path.join(x.work,'previous.xlsx')),OLDRAW);
});
test('expired artifact cache cannot interrupt recovery of the persistent current original',async t=>{
 const x=setup(t);let calls=0;
 const expiredAPI=async()=>{calls++;return {artifacts:[{expired:true}],total_count:1};};
 await lookup(x.ctx,expiredAPI);await restore(x.ctx,undefined,undefined,expiredAPI);
 assert.equal(calls,0);assert.deepEqual(fs.readFileSync(path.join(x.work,'previous.xlsx')),OLDRAW);
});
test('first start with neither current encrypted backup nor artifact fails precisely without fabricating previous',async t=>{
 const x=setup(t,{withMirror:false});
 await assert.rejects(()=>lookup(x.ctx,async()=>({artifacts:[],total_count:0})),/PREVIOUS_BACKUP_UNAVAILABLE/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('an expired artifact without a persistent backup cannot be substituted for the current original',async t=>{
 const x=setup(t,{withMirror:false});
 await assert.rejects(()=>lookup(x.ctx,async()=>({artifacts:[{name:'ct593-source-'+OLD,expired:true}],total_count:1})),/PREVIOUS_BACKUP_UNAVAILABLE/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('older or unrelated encrypted originals never replace the published SHA',async t=>{
 const x=setup(t);fs.writeFileSync(x.filename,JSON.stringify(seal(THIRDRAW,THIRD,ENV)));
 await assert.rejects(()=>lookup(x.ctx,failAPI),/CURRENT_BACKUP_MISMATCH/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('correct mirror metadata cannot bypass ciphertext authentication',async t=>{
 const x=setup(t),envelope=JSON.parse(fs.readFileSync(x.filename));
 const b=Buffer.from(envelope.ciphertext,'base64');b[10]^=1;envelope.ciphertext=b.toString('base64');
 fs.writeFileSync(x.filename,JSON.stringify(envelope));await lookup(x.ctx,failAPI);
 await assert.rejects(()=>restore(x.ctx,undefined,undefined,failAPI),/AUTHENTICITY/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('wrong existing token cannot restore the original or modify the current encrypted mirror',async t=>{
 const x=setup(t);await lookup(x.ctx,failAPI);const before=fs.readFileSync(x.filename);
 x.ctx.env.PILOT_TOKEN='another-synthetic-private-existing-key';
 await assert.rejects(()=>restore(x.ctx,undefined,undefined,failAPI),/AUTHENTICITY/);
 assert.deepEqual(fs.readFileSync(x.filename),before);
});
test('mirror symlinks cannot expose another private file',async t=>{
 const x=setup(t);const outside=path.join(x.root,'private-envelope');fs.renameSync(x.filename,outside);fs.symlinkSync(outside,x.filename);
 await assert.rejects(()=>lookup(x.ctx,failAPI),/PATH/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('malformed encrypted mirror fails closed without falling back to another cut',async t=>{
 const x=setup(t);fs.writeFileSync(x.filename,'not an encrypted original');
 await assert.rejects(()=>lookup(x.ctx,failAPI));
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('mirror replacement after selection cannot be restored silently',async t=>{
 const x=setup(t);await lookup(x.ctx,failAPI);
 fs.writeFileSync(x.filename,JSON.stringify(seal(OLDRAW,OLD,ENV)));
 await assert.rejects(()=>restore(x.ctx,undefined,undefined,failAPI),/BACKUP_CHANGED/);
 assert(!fs.existsSync(path.join(x.work,'previous.xlsx')));
});
test('new received original is prepared for persistent backup even when artifact upload budget is unavailable',async t=>{
 const x=setup(t);const selected=await lookup(x.ctx,failAPI);assert.equal(selected.budget.can_upload,false);
 writePrivate(path.join(x.work,'Reporte-Inventario.xlsx'),RAW);
 assert.equal(await pack(x.ctx,'unused',async()=>assert.fail('no second download')),true);
 const envelope=JSON.parse(fs.readFileSync(path.join(x.work,'source-cache/sealed.json')));
 assert.deepEqual(unseal(envelope,SHA,ENV),RAW);
 const out=fs.readFileSync(x.ctx.env.GITHUB_OUTPUT,'utf8');assert(out.includes('pack_required=false'));assert(out.includes('mirror_prepared=true'));
 assert.deepEqual(unseal(JSON.parse(fs.readFileSync(x.filename)),OLD,ENV),OLDRAW);
});
test('claimed source cannot stage a public encrypted backup before original validation',async t=>{
 const x=setup(t);await packed(x);const before=fs.readFileSync(x.filename);
 fs.writeFileSync(x.cut,JSON.stringify({sha256_original:SHA,revision_fuente:{anterior_sha256:OLD}}));
 assert.throws(()=>publishMirror(x.ctx),/VALIDATED_CANDIDATE_REQUIRED/);
 assert.deepEqual(fs.readFileSync(x.filename),before);
});
test('wrong validated candidate SHA cannot replace the current backup',async t=>{
 const x=setup(t);await packed(x);prepared(x);const before=fs.readFileSync(x.filename);
 fs.writeFileSync(x.cut,JSON.stringify({sha256_original:THIRD,revision_fuente:{anterior_sha256:OLD}}));
 assert.throws(()=>publishMirror(x.ctx),/VALIDATED_CANDIDATE_REQUIRED/);
 assert.deepEqual(fs.readFileSync(x.filename),before);
});
test('prepared receipt must refer to the same previous published SHA',async t=>{
 const x=setup(t);await packed(x);prepared(x,{base_sha256:THIRD});
 assert.throws(()=>publishMirror(x.ctx),/VALIDATED_CANDIDATE_REQUIRED/);
});
test('candidate revision cannot skip the exact preceding published SHA',async t=>{
 const x=setup(t);await packed(x);prepared(x);
 fs.writeFileSync(x.cut,JSON.stringify({sha256_original:SHA,revision_fuente:{anterior_sha256:THIRD}}));
 assert.throws(()=>publishMirror(x.ctx),/VALIDATED_CANDIDATE_REQUIRED/);
});
test('expired reservation cannot stage even an otherwise validated encrypted original',async t=>{
 const x=setup(t);await packed(x);prepared(x,{lease_until:0});
 assert.throws(()=>publishMirror(x.ctx),/RESERVATION/);
});
test('only encrypted bytes are staged after original validation while commerce remains unchanged',async t=>{
 const x=setup(t);await packed(x);prepared(x);
 const state=fs.readFileSync(x.state),cut=fs.readFileSync(x.cut);
 assert.equal(publishMirror(x.ctx),true);
 const bytes=fs.readFileSync(x.filename),envelope=JSON.parse(bytes);
 assert.equal(envelope.source_sha256,SHA);assert.deepEqual(unseal(envelope,SHA,ENV),RAW);
 assert(!bytes.includes(RAW));assert(!bytes.toString().includes(ENV.PILOT_TOKEN));
 assert.deepEqual(fs.readFileSync(x.state),state);assert.deepEqual(fs.readFileSync(x.cut),cut);
 assert.equal(publishMirror(x.ctx),false);assert.deepEqual(fs.readFileSync(x.filename),bytes);
});
test('altered staging ciphertext cannot be published as the last validated original',async t=>{
 const x=setup(t);await packed(x);prepared(x);const before=fs.readFileSync(x.filename);
 const file=path.join(x.work,'source-cache/sealed.json'),envelope=JSON.parse(fs.readFileSync(file));
 envelope.tag=Buffer.alloc(16).toString('base64');fs.writeFileSync(file,JSON.stringify(envelope));
 assert.throws(()=>publishMirror(x.ctx),/AUTHENTICITY/);assert.deepEqual(fs.readFileSync(x.filename),before);
});
test('concurrent current mirror replacement is preserved during publication',async t=>{
 const x=setup(t);await packed(x);prepared(x);
 fs.writeFileSync(x.filename,JSON.stringify(seal(OLDRAW,OLD,ENV)));const fresh=fs.readFileSync(x.filename);
 assert.throws(()=>publishMirror(x.ctx),/BACKUP_CHANGED/);assert.deepEqual(fs.readFileSync(x.filename),fresh);
});
test('same already-published source restores without normalization, download or cipher rotation',async t=>{
 const x=setup(t,{current:SHA,source:SHA});const before=fs.readFileSync(x.filename);
 await lookup(x.ctx,failAPI);await restore(x.ctx,undefined,undefined,failAPI);
 assert.deepEqual(fs.readFileSync(path.join(x.work,'previous.xlsx')),RAW);
 assert.equal(await pack(x.ctx,'unused',async()=>assert.fail('no receiver download')),false);
 assert.equal(publishMirror(x.ctx),false);assert.deepEqual(fs.readFileSync(x.filename),before);
 assert(!fs.existsSync(path.join(x.work,'Reporte-Inventario.xlsx')));
});
test('a newer published base blocks recovery, packing and backup promotion',async t=>{
 const x=setup(t);await packed(x);prepared(x);const before=fs.readFileSync(x.filename);
 fs.writeFileSync(x.state,JSON.stringify({origen_sha256:THIRD}));
 await assert.rejects(()=>restore(x.ctx,undefined,undefined,failAPI),/BASE_CHANGED/);
 await assert.rejects(()=>pack(x.ctx,'unused',async()=>assert.fail('no download')),/BASE_CHANGED/);
 assert.throws(()=>publishMirror(x.ctx),/BASE_CHANGED/);assert.deepEqual(fs.readFileSync(x.filename),before);
});
