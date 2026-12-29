// Loaded only by the offline test. Intercept the executor's real Node fetch
// before it can use a socket. No real bindings, credentials, SQL or orders.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const {modules,entry,store,variant,trace} = JSON.parse(readFileSync(process.env.FIXTURE_396,'utf8'));
const token='test-only-396';
assert.equal(process.env.PILOT_TOKEN,token);
const calls={outer:0,store:0,cleanup:0};
const denied=()=>{throw Error('unexpected IO')};
function load(text,deps,names) {
  const source=text.replace(/^import .*$/gm,'').replace(/^export \{.*$/gm,'')
    .replace(/^export default /gm,'const worker=').replace(/^export /gm,'');
  return Function(...Object.keys(deps),'"use strict";\n'+source+'\nreturn {'+names+'};')(...Object.values(deps));
}
const edge=load(modules.edge,{},'checkoutDigest,checkoutPublic,checkoutAdmin');
const core=load(modules.core,{},'CheckoutError,fail,only,clean,calculate,customer');
const {CHECKOUT_CONFIG:config}=load(modules.config,{},'CHECKOUT_CONFIG');
function route(version) {
  const code=modules[version];
  const checkout=load(code.checkout,{...core,...edge},'checkoutFetch,checkoutInit');
  // Historical test clock inside this fixture only. No operational expiry changes.
  const clock={parse:Date.parse,now:()=>Date.parse(variant==='expired'?'2026-12-17T04:49:37Z':'2026-12-16T05:19:15Z')};
  return load(code.entry,{Date:clock,config,...edge,...checkout,seal:denied,unseal:denied,readCheckoutSource:denied},
    'handleCheckoutAdmin,handleCheckoutPublic,handleCheckoutStore,initCheckoutStore');
}
const {MessengerTestInbox}=load(modules[store].host,route(store),'MessengerTestInbox');
// PILOT_TOKEN bearer is explicitly passed through by the observer. The
// unrelated factory fallback denies every checkout request.
const {worker}=load(modules.worker,{...route(entry),handleObserverRequest:async()=>null,
  factorySyncAuthorized:async()=>false},'worker');
const env={PILOT_TOKEN:token,FREE_TIER_VERIFIED:'true',MESSENGER_TEST_INBOX:{
  idFromName(name){assert.equal(name,'messenger-development');return name;},
  get(name){return {async fetch(url,init){
    assert.equal(url,'https://inbox/web-checkout/private-test/runtime');
    assert.equal(init.method,'GET');
    calls.store++;
    const box=Object.assign(Object.create(MessengerTestInbox.prototype),{name,env,sql:{exec:denied},
      cleanup(){calls.cleanup++}});
    return box.fetch(new Request(url,init));
  }};}}};
globalThis.fetch=async(url,options)=>{
  assert.equal(++calls.outer,1);
  assert.equal(new URL(url).origin,'https://conectatech-comercial-piloto.conectatech-ecu.workers.dev');
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers.Authorization,'Bearer '+token);
  assert.match(options.headers['X-CT-PR396-Nonce'],/^[a-f0-9]{64}$/);
  calls.path=new URL(url).pathname;
  if(variant==='unknown')url+='/no-existe';
  if(variant==='unauthorized')options.headers.Authorization='Bearer wrong';
  if(variant==='bad-nonce')options.headers['X-CT-PR396-Nonce']='invalid';
  if(variant==='plain')delete options.headers['X-CT-PR396-Nonce'];
  const r=await worker.fetch(new Request(url,options),env,{});
  writeFileSync(trace,JSON.stringify(calls));
  return r;
};
