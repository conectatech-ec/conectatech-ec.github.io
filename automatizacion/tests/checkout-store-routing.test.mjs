// Local proof of the Entry -> real MessengerTestInbox.fetch -> Store boundary.
// No HTTP, provider calls, production data or deployment is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash, webcrypto} from 'node:crypto';

const root = new URL('../', import.meta.url);
const permanentEntry = execFileSync('git', ['show', '780a2f80a7e5fcb20bca0b15b98975b6fab9b650:automatizacion/checkout-entry.mjs'], {cwd: root, encoding: 'utf8'});
const permanentStore = execFileSync('git', ['show', '780a2f80a7e5fcb20bca0b15b98975b6fab9b650:automatizacion/checkout-store.mjs'], {cwd: root, encoding: 'utf8'});
const sha = body => createHash('sha256').update(body).digest('hex');
assert.equal(sha(permanentEntry), '218f1495d3c1f4c03166bc3cfb9280810bfd088a23c45aab40e9f221351f7cb5');
assert.equal(sha(permanentStore), '23a4fe7631fedee65fc487f773b7ca4d79386d61b0d2192a1d91caa154b732ea');
const realHost = await readFile(new URL('revision-checkout/candidato-base-activa/messenger-store.mjs',root),'utf8');
assert.equal(sha(realHost),'f77dd1a5e253beef8a52fdd3a43b01f4e995c68953566f7c3052c6eb099c3047');
const runtimeHook = "  if(path==='/web-checkout/private-test/runtime')return handleCheckoutStore(path,req,this);\n";
const candidateHost = (await readFile(new URL('messenger-store.mjs',root),'utf8')).replace(
  "import catalog from './generated/catalogo.json' with {type:'json'};", "import catalog from './catalog.mjs';");
assert.equal(candidateHost.replace(runtimeHook,''),realHost);
const fixtureSource = {sourceHash:'a'.repeat(64),version:'b'.repeat(64),cutDate:'2026-12-07',
  sourceGeneratedAt:'2026-12-08T03:31:11Z',sourceTimestampBasis:'original_workbook_core',products:[]};

async function graph(t, entry = null, {hostBody=realHost,now='2026-12-08T05:37:00Z'}={}) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  const clock = class extends Date {static now() {return Date.parse(now);}};
  const sqlCalls=[];let sourceReads=0;
  const context = vm.createContext({Date:clock,URL,Request,Response,Headers,TextEncoder,TextDecoder,
    crypto:webcrypto,structuredClone});
  const noop = () => null;
  // Unrelated services remain outside this routing test. The host constructor,
  // cleanup, dispatch, Entry and checkout storage implementation are real code.
  const fixtures = {
    './central-source.mjs': {central:{}}, './shared-hub.mjs': {readSharedHub:noop},
    './checkout-shared-source.mjs': {readCheckoutSource:async () => {sourceReads++;return fixtureSource;}},
    './messenger-control.mjs': Object.fromEntries(['seal','unseal','controlInit','controlCleanup','controlNextAlarm','controlFetch'].map(k=>[k,noop])),
    './commerce.mjs':{answer:noop}, './catalog.mjs':{default:{}},
    './alex-store.mjs':Object.fromEntries(['alexInit','alexCleanup','alexNext','alexFetch'].map(k=>[k,noop])),
    './messenger-seller.mjs':Object.fromEntries(['sellerInit','sellerCleanup','sellerFetch','sellerAlarm','sellerNext','sellerActive'].map(k=>[k,noop])),
    './live.mjs':{refreshCatalog:noop,verifyAssets:noop},
    './commercial-reception.mjs':Object.fromEntries(['commercialInit','commercialCleanup','commercialFetch'].map(k=>[k,noop]))
  };
  const modules = new Map();
  async function get(name) {
    if (modules.has(name)) return modules.get(name);
    let mod;
    if (fixtures[name]) {
      const values = fixtures[name];
      mod = new vm.SyntheticModule(Object.keys(values), function() {for (const [k,v] of Object.entries(values)) this.setExport(k,v);}, {context,identifier:name});
    } else {
      let body;
      if (name === './checkout-entry.mjs' && entry !== null) body = entry;
      else if (name === './checkout-store.mjs' && entry !== null) body = permanentStore;
      else if (name === './messenger-store.mjs') body = hostBody;
      else body = await readFile(new URL(name, root), 'utf8');
      mod = new vm.SourceTextModule(body, {context,identifier:name});
    }
    modules.set(name, mod);
    await mod.link(specifier => get(specifier));
    return mod;
  }
  const host = await get('./messenger-store.mjs'); await host.evaluate();
  const env = {PILOT_TOKEN:'local-synthetic-only',FREE_TIER_VERIFIED:'true'};
  const storage = {sql:{exec(sql,...args) {sqlCalls.push(sql);const rows=db.prepare(sql).all(...args);return {toArray:()=>rows,one:()=>rows[0]};}},
    setAlarm:async()=>{},transactionSync(fn) {db.exec('BEGIN IMMEDIATE');try {const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}};
  const box = new host.namespace.MessengerTestInbox({id:{name:'messenger-development'},storage},env);
  return {entry:modules.get('./checkout-entry.mjs').namespace,env,box,db,sqlCalls,get sourceReads(){return sourceReads;}};
}
async function outer(entryGraph, storeGraph, {nonce=null,method='GET',auth=true}={}) {
  const env = {...entryGraph.env,MESSENGER_TEST_INBOX:{idFromName:name=>name,get(name) {
    assert.equal(name,'messenger-development');return {fetch:(url,options)=>storeGraph.box.fetch(new Request(url,options))};
  }}};
  return entryGraph.entry.handleCheckoutAdmin(new Request('https://pilot/api/compra/admin/prueba',{
    method,headers:{...(auth?{Authorization:'Bearer '+env.PILOT_TOKEN}:{}),...(nonce!==null?{'X-CT-PR396-Nonce':nonce}:{})}}),env);
}

test('real permanent DO behind temporary Entry reproduces the six recorded 503 signatures',async t=>{
  const fresh = await graph(t), permanent = await graph(t,permanentEntry);
  for(let i=0;i<6;i++) {
    const response=await outer(fresh,permanent);
    assert.equal(response.status,503);
    assert.equal(response.headers.get('X-CT-PR396-Entry'),'CT_PR396_STATE_V1');
    assert.equal(response.headers.get('X-CT-PR396-Store'),null);
    assert.deepEqual(await response.json(),{error:'COMPRA_NO_HABILITADA'});
  }
  assert.deepEqual(permanent.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'checkout_%'").all(),[]);
});

test('runtime: fresh signed DO proof matches compiled candidate without SQL, source, cleanup or order',async t=>{
  const s=await graph(t,null,{hostBody:candidateHost,now:'2026-12-10T00:00:00Z'});
  const manifest=JSON.parse(await readFile(new URL('revision-checkout/prueba-privada.json',root)));
  s.sqlCalls.length=0;
  const first=await outer(s,s,{nonce:'a'.repeat(64)}), second=await outer(s,s,{nonce:'b'.repeat(64)});
  const one=await first.json(),two=await second.json();
  assert.equal(first.status,200);assert.equal(second.status,200);
  assert.equal(first.headers.get('X-CT-PR396-Entry'),'CT_PR396_STATE_V1');
  assert.equal(first.headers.get('X-CT-PR396-Store'),'CT_PR396_STATE_V1');
  assert.equal(one.protocol,'CT_PR396_RUNTIME_V1');assert.equal(one.nonce,'a'.repeat(64));
  assert.equal(one.runtimeSha256,await s.entry.privateRuntimeFingerprint(Object.getPrototypeOf(s.box).constructor));
  assert.equal(one.runtimeSha256,manifest.runtime_attestation.expected_fingerprint_sha256);
  assert.equal(two.runtimeSha256,one.runtimeSha256);assert.notEqual(two.proof,one.proof);
  assert.equal(one.readOnly,true);assert.equal(one.publicCheckoutEnabled,false);assert.equal(one.publicDeliveries,0);
  assert.deepEqual(s.sqlCalls,[]);assert.equal(s.sourceReads,0);
  assert.deepEqual(s.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'checkout_%'").all(),[]);
  if(process.env.CHECKOUT_RUNTIME_CROSS_FIXTURE)await writeFile(process.env.CHECKOUT_RUNTIME_CROSS_FIXTURE,JSON.stringify(one));
  // Runtime identity does not renew the expired order-test window.
  assert.equal((await outer(s,s,{method:'POST'})).status,503);
  assert.deepEqual(s.sqlCalls,[]);
});

test('runtime: correct generic Store marker with old host still has a different runtime fingerprint',async t=>{
  const s=await graph(t); // Permanent real host, temporary Entry. Old host performs cleanup.
  const manifest=JSON.parse(await readFile(new URL('revision-checkout/prueba-privada.json',root)));
  const response=await outer(s,s,{nonce:'c'.repeat(64)}),body=await response.json();
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-CT-PR396-Store'),'CT_PR396_STATE_V1');
  assert.notEqual(body.runtimeSha256,manifest.runtime_attestation.expected_fingerprint_sha256);
  assert.equal(s.sourceReads,0);
});

test('runtime: previous DO code is identified as incompatible without creating checkout state',async t=>{
  const fresh=await graph(t,null,{hostBody:candidateHost}),old=await graph(t,permanentEntry);
  const response=await outer(fresh,old,{nonce:'d'.repeat(64)});
  assert.equal(response.status,503);assert.equal(response.headers.get('X-CT-PR396-Store'),null);
  assert.deepEqual(await response.json(),{error:'COMPRA_NO_HABILITADA'});
  assert.deepEqual(old.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'checkout_%'").all(),[]);
});

test('runtime: authentication, request signature and method are required and durable claims are preserved',async t=>{
  const s=await graph(t,null,{hostBody:candidateHost});s.sqlCalls.length=0;
  assert.equal((await outer(s,s,{nonce:'e'.repeat(64),auth:false})).status,401);
  assert.equal((await outer(s,s,{nonce:'wrong'})).status,400);
  assert.equal((await outer(s,s,{nonce:'e'.repeat(64),method:'POST'})).status,400);
  const path='https://inbox/web-checkout/private-test/runtime';
  assert.equal((await s.box.fetch(new Request(path,{headers:{'X-CT-PR396-Nonce':'e'.repeat(64)}}))).status,401);
  assert.equal((await s.box.fetch(new Request(path,{method:'POST'}))).status,405);
  assert.deepEqual(s.sqlCalls,[]);
  s.db.exec('CREATE TABLE checkout_rate (scope TEXT PRIMARY KEY, n INTEGER, expires INTEGER)');
  s.db.prepare('INSERT INTO checkout_rate VALUES (?,1,0)').run('private-test:CT_PRIVATE_TEST_20261119_V1');
  assert.equal((await outer(s,s,{nonce:'f'.repeat(64)})).status,200);
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM checkout_rate').get().n,1);
  assert.deepEqual(s.sqlCalls,[]);assert.equal(s.sourceReads,0);
});

test('same real DO with the temporary module reaches Store and proves absence without an order or claim',async t=>{
  const fresh=await graph(t);
  const response=await outer(fresh,fresh);
  assert.equal(response.status,503);
  assert.equal(response.headers.get('X-CT-PR396-Entry'),'CT_PR396_STATE_V1');
  assert.equal(response.headers.get('X-CT-PR396-Store'),'CT_PR396_STATE_V1');
  assert.deepEqual(await response.json(),{error:'PEDIDO_PRUEBA_NO_ENCONTRADO',syntheticTest:true});
  assert.equal(fresh.db.prepare('SELECT count(*) AS n FROM checkout_orders').get().n,0);
  assert.equal(fresh.db.prepare('SELECT count(*) AS n FROM checkout_rate').get().n,0);
});
