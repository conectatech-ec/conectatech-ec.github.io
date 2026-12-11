// Local proof of the Entry -> real MessengerTestInbox.fetch -> Store boundary.
// No HTTP, provider calls, production data or deployment is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash, webcrypto} from 'node:crypto';

const root = process.env.CT_PR396_PREPARATION_DIR ? new URL('./artifacts/automatizacion/', 'file://'+process.env.CT_PR396_PREPARATION_DIR+'/') : new URL('../../../', import.meta.url);
const sha = body => createHash('sha256').update(body).digest('hex');
const permanentStore='';
const runtimeHook = "  if(path==='/web-checkout/private-test/runtime')return handleCheckoutStore(path,req,this);\n";
const candidateHost=(await readFile(new URL('messenger-store.mjs',root),'utf8')).replace("import catalog from './generated/catalogo.json' with {type:'json'};","import catalog from './catalog.mjs';");
assert.equal(candidateHost.split(runtimeHook).length,2);
const realHost=candidateHost.replace(runtimeHook,'');
assert.equal(sha(realHost),'f77dd1a5e253beef8a52fdd3a43b01f4e995c68953566f7c3052c6eb099c3047');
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


const manifestPath=process.env.CT_PR396_PREPARATION_DIR ? new URL('../../candidate-manifest.json',root) : new URL('revision-checkout/prueba-privada.json',root);
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const expiry=Date.parse(manifest.expiry_utc),callbacks=[];
const g=await graph({after:fn=>callbacks.push(fn)},null,{hostBody:candidateHost,now:new Date(expiry+1).toISOString()});g.sqlCalls.length=0;
const response=await outer(g,g,{nonce:'a'.repeat(64)}),body=await response.json();
assert.equal(response.status,200);assert.equal(body.runtimeSha256,manifest.runtime_attestation.expected_fingerprint_sha256);
assert.equal(body.runtimeSha256,await g.entry.privateRuntimeFingerprint(Object.getPrototypeOf(g.box).constructor));
assert.equal(response.headers.get('X-CT-PR396-Store'),'CT_PR396_STATE_V1');assert.deepEqual(g.sqlCalls,[]);assert.equal(g.sourceReads,0);
assert.equal((await outer(g,g,{method:'POST'})).status,503);assert.deepEqual(g.sqlCalls,[]);
await writeFile(process.env.CHECKOUT_RUNTIME_RENEWED_FIXTURE||'/tmp/pr396-renewed-runtime-proof.json',JSON.stringify(body));
console.log(JSON.stringify({runtime_fingerprint:body.runtimeSha256,expired_order_window_closed:true,sql:0,source_reads:0}));
for(const fn of callbacks)fn();
