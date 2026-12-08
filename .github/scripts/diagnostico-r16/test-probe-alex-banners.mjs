import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {guardedFetch,loadOriginalTransport,probe,verifyBanner,ORIGIN} from './probe-alex-banners.mjs';
let count=0;
const test=async(name,fn)=>{await fn();count++;};
const banner=(sku,cash,pvp,cut='2026-12-07',available='Disponible, sujeto a confirmación')=>`<!doctype html><html><header>CONECTATECH · ${sku}</header><strong>PROMO CONTADO $${cash}</strong><p>PVP $${pvp}</p><p>Disponibilidad referencial: ${available}</p><small>Corte 593 confirmado: ${cut}</small></html>`;
const headers={Authorization:'Bearer synthetic-test-token'};
const options={method:'GET',redirect:'error',headers,body:undefined};
const denied=async(url,opts=options)=>assert.rejects(guardedFetch(()=>{throw Error('SHOULD_NOT_FETCH');})(url,opts),/PROBE_/);
await test('two exact GET paths allowed',async()=>{let n=0;const f=guardedFetch(async()=>{n++;return new Response('ok');});await f(ORIGIN+'/banners/TELF014',options);await f(ORIGIN+'/banners/TELF020',options);assert.equal(n,2);});
for(const [name,path] of [['other SKU','/banners/TELF011'],['report','/commercial/report'],['complete','/commercial/complete'],['checkout','/checkout'],['chat','/alex/chat'],['query','/banners/TELF014?scope=ci'],['fragment','/banners/TELF020#x'],['encoded path','/banners/%54ELF020']])await test(name,()=>denied(ORIGIN+path));
await test('wrong host denied',()=>denied('https://example.com/banners/TELF014'));
await test('HTTP denied',()=>denied(ORIGIN.replace('https:','http:')+'/banners/TELF014'));
await test('userinfo denied',()=>denied(ORIGIN.replace('https://','https://user:pass@')+'/banners/TELF014'));
for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])await test(method+' denied',()=>denied(ORIGIN+'/banners/TELF014',{...options,method}));
await test('request body denied',()=>denied(ORIGIN+'/banners/TELF014',{...options,body:'{}'}));
await test('redirect following denied',()=>denied(ORIGIN+'/banners/TELF014',{...options,redirect:'follow'}));
await test('cookie denied',()=>denied(ORIGIN+'/banners/TELF014',{...options,headers:{...headers,Cookie:'synthetic'}}));
await test('missing auth denied',()=>denied(ORIGIN+'/banners/TELF014',{...options,headers:{}}));
await test('valid TELF014 quote',()=>assert.equal(verifyBanner('TELF014',200,banner('TELF014','249.90','312.38')).quote_verified,true));
await test('valid TELF020 quote',()=>assert.equal(verifyBanner('TELF020',200,banner('TELF020','245.90','307.38')).availability,'in_stock'));
for(const [name,sku,status,body,code] of [
 ['stock zero', 'TELF014',409,JSON.stringify({error:'BANNER_SOURCE_UNAVAILABLE'}),'BANNER_HTTP_409'],
 ['old price','TELF014',200,banner('TELF014','262.90','328.63'),'BANNER_PROMO_MISMATCH'],
 ['wrong PVP','TELF020',200,banner('TELF020','245.90','353.49'),'BANNER_PVP_MISMATCH'],
 ['old cut','TELF020',200,banner('TELF020','245.90','307.38','2026-12-06'),'BANNER_CUT_MISMATCH'],
 ['other SKU','TELF014',200,banner('TELF020','249.90','312.38'),'BANNER_IDENTITY_MISMATCH'],
 ['unknown SKU','TELF011',200,banner('TELF011','205.90','257.38'),'PROBE_SKU_DENIED'],
 ['missing availability','TELF014',200,banner('TELF014','249.90','312.38','2026-12-07','Agotado'),'BANNER_AVAILABILITY_MISMATCH'],
 ['unexpected amount','TELF014',200,banner('TELF014','249.90','312.38')+'<p>$500.00</p>','BANNER_UNEXPECTED_PRICE'],
 ['private quantity','TELF014',200,banner('TELF014','249.90','312.38')+'<p>Stock: 3</p>','BANNER_PRIVATE_QUANTITY_EXPOSED'],
 ['private cost','TELF014',200,banner('TELF014','249.90','312.38')+'<p>Costo: 100</p>','BANNER_PRIVATE_COST_EXPOSED'],
 ['credential leak','TELF014',200,banner('TELF014','249.90','312.38')+'<!-- Bearer synthetic-secret -->','BANNER_CREDENTIAL_EXPOSED']
])await test(name,()=>assert.throws(()=>verifyBanner(sku,status,body),new RegExp(code)));
const original=path.join(process.env.CT_ALEX_ORIGINAL_DIR||fileURLToPath(new URL('./original/',import.meta.url)),'central-http.mjs');
await test('original transport SHA gate',()=>assert.rejects(loadOriginalTransport(original,{expectedSHA:'0'.repeat(64)}),/ORIGINAL_TRANSPORT_SHA_MISMATCH/));
const request=await loadOriginalTransport(original);
await test('original transport positive read only extension',async()=>{let n=0;const result=await probe({sku:'TELF014',request,token:'synthetic-test-token',fetcher:async(url,opts)=>{n++;assert.equal(url,ORIGIN+'/banners/TELF014');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.body,undefined);return new Response(banner('TELF014','249.90','312.38'));}});assert.equal(n,1);assert.equal(result.promo_centavos,24990);assert.equal(result.quantity_exposed,false);});
await test('guard prevents original mutation routes',async()=>{let n=0;const result=await request({path:'/commercial/complete',input:'{}',token:'synthetic-test-token',fetcher:guardedFetch(async()=>{n++;return new Response('{}');})});assert.equal(n,0);assert.equal(result.status,0);});
await test('bad remote status not treated as verified',()=>assert.rejects(probe({sku:'TELF014',request,token:'synthetic-test-token',fetcher:async()=>new Response('{}',{status:409})}),/BANNER_HTTP_409/));
await test('same private token cannot appear in HTML',()=>assert.rejects(probe({sku:'TELF014',request,token:'synthetic-test-token',fetcher:async()=>new Response(banner('TELF014','249.90','312.38')+'<!-- synthetic-test-token -->')}),/BANNER_CREDENTIAL_EXPOSED/));
await test('original transport unchanged',async()=>{const text=await readFile(original,'utf8');assert.equal(text.includes("'/banners/TELF014'"),false);});
console.log(JSON.stringify({ok:true,tests_passed:count,network_requests:0,mutations:0}));
