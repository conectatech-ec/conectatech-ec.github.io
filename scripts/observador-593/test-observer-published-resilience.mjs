import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifyPublished593} from './observer-dispatch.mjs';
const source='a'.repeat(64),commit='b'.repeat(40),other='c'.repeat(40);
const validation={cut_date:'2026-11-30',generated_at:'2026-11-30T15:09:45.000Z'};
const goodState={origen_sha256:source,fecha_corte:validation.cut_date,revision_fuente:{generado_en:validation.generated_at}};
const repo='conectatech-ec/conectatech-ec.github.io';
const pkt=text=>(Buffer.byteLength(text)+4).toString(16).padStart(4,'0')+text;
const advertisement=(rows=[commit+' HEAD\0symref=HEAD:refs/heads/main\n',commit+' refs/heads/main\n'])=>pkt('# service=git-upload-pack\n')+'0000'+rows.map(pkt).join('')+'0000';
const smart=(text=advertisement(),init={})=>new Response(text,{headers:{'Content-Type':'application/x-git-upload-pack-advertisement'},...init});
let tests=0;
async function test(name,fn){await fn();tests++;console.log('PASS '+name);}
async function check({state=()=>Response.json(goodState),rest=()=>new Response(null,{status:403}),refs=()=>smart(),sha=source,id=commit,v=validation}={}){
 const calls=[];
 const result=await verifyPublished593(sha,id,v,{fetcher:async(url,options)=>{
  calls.push(url);assert.equal(options.redirect,'manual');assert(options.signal instanceof AbortSignal);
  assert.equal(new Headers(options.headers).get('Authorization'),null);
  if(url==='https://raw.githubusercontent.com/'+repo+'/'+id+'/datos-593/estado-ultimo-corte.json')return state();
  if(url==='https://api.github.com/repos/'+repo+'/compare/'+id+'...main')return rest();
  assert.equal(url,'https://github.com/'+repo+'.git/info/refs?service=git-upload-pack');
  assert.equal(options.method,'GET');assert.equal(options.headers.Accept,'application/x-git-upload-pack-advertisement');return refs();
 }});
 return {result,calls,smartCalls:calls.filter(x=>x.includes('git-upload-pack')).length};
}
await test('dispatch original y firma pública conservados',()=>{
 const candidate=readFileSync(new URL('./observer-dispatch.mjs',import.meta.url),'utf8');
 assert.equal(createHash('sha256').update(candidate.split('async function boundedText')[0]).digest('hex'),'cb4edad0b2c632ab723a41af8d209152da6d91ed486010d43641ab66a7583f04');
 assert(candidate.includes('export async function verifyPublished593(sha,commit,validation,{fetcher=fetch}={})'));
});
for(const status of ['ahead','identical'])await test('REST válido '+status+' no usa alternativa',async()=>{
 const r=await check({rest:()=>Response.json({status,merge_base_commit:{sha:commit}})});assert.equal(r.result,true);assert.equal(r.smartCalls,0);
});
for(const status of ['behind','diverged','unknown'])await test('REST explícito '+status+' se rechaza sin alternativa',async()=>{
 const r=await check({rest:()=>Response.json({status,merge_base_commit:{sha:commit}})});assert.equal(r.result,false);assert.equal(r.smartCalls,0);
});
await test('REST merge base distinto se rechaza sin alternativa',async()=>{
 const r=await check({rest:()=>Response.json({status:'ahead',merge_base_commit:{sha:other}})});assert.equal(r.result,false);assert.equal(r.smartCalls,0);
});
await test('REST JSON inválido se rechaza sin alternativa',async()=>{
 const r=await check({rest:()=>new Response('{')});assert.equal(r.result,false);assert.equal(r.smartCalls,0);
});
for(const status of [403,429,503])await test('REST HTTP '+status+' acepta sólo main exacto oficial',async()=>{
 const r=await check({rest:()=>new Response(null,{status})});assert.equal(r.result,true);assert.equal(r.smartCalls,1);
});
await test('REST fallo de red permite main exacto oficial',async()=>{
 const r=await check({rest:()=>{throw Error('unavailable');}});assert.equal(r.result,true);assert.equal(r.smartCalls,1);
});
await test('main diferente aunque HEAD coincida se rechaza',async()=>assert.equal((await check({refs:()=>smart(advertisement([commit+' HEAD\0cap\n',other+' refs/heads/main\n']))})).result,false));
await test('HEAD sin refs/heads/main no demuestra el commit',async()=>assert.equal((await check({refs:()=>smart(advertisement([commit+' HEAD\0cap\n']))})).result,false));
await test('ref similar o rama distinta no demuestra main',async()=>assert.equal((await check({refs:()=>smart(advertisement([commit+' HEAD\0cap\n',commit+' refs/heads/main-old\n']))})).result,false));
await test('ancestro desconocido no se acepta por HEAD nuevo',async()=>assert.equal((await check({refs:()=>smart(advertisement([other+' HEAD\0cap\n',other+' refs/heads/main\n']))})).result,false));
await test('refs Unicode respetan tamaños pkt-line en bytes',async()=>assert.equal((await check({refs:()=>smart(advertisement([commit+' HEAD\0cap\n',other+' refs/heads/revisión\n',commit+' refs/heads/main\n']))})).result,true));
for(const status of [302,403,429])await test('SmartHTTP '+status+' falla cerrado sin seguir redirects',async()=>assert.equal((await check({refs:()=>new Response(null,{status,headers:{Location:'https://untrusted.invalid'}})})).result,false));
await test('SmartHTTP Content-Type incorrecto se rechaza',async()=>assert.equal((await check({refs:()=>new Response(advertisement(),{headers:{'Content-Type':'text/html'}})})).result,false));
for(const [name,text] of Object.entries({empty:'',html:'<html>error</html>',truncated_header:'001',wrong_header:'zzzz',truncated_SHA:advertisement([commit.slice(0,-1)+' refs/heads/main\n']),duplicate_main:advertisement([commit+' HEAD\0cap\n',commit+' refs/heads/main\n',commit+' refs/heads/main\n']),missing_flush:advertisement().slice(0,-4),trailing_data:advertisement()+'junk',wrong_service:pkt('# service=git-receive-pack\n')+'0000'+pkt(commit+' refs/heads/main\n')+'0000',truncated_packet:advertisement().slice(0,-8),missing_newline:advertisement([commit+' refs/heads/main'])}))await test('pkt-line rechaza '+name,async()=>assert.equal((await check({refs:()=>smart(text)})).result,false));
for(const [name,value] of Object.entries({SHA:{...goodState,origen_sha256:other},date:{...goodState,fecha_corte:'2026-11-29'},generated:{...goodState,revision_fuente:{generado_en:'2026-11-30T15:09:46.000Z'}}}))await test('estado '+name+' distinto conserva rechazo exacto',async()=>{
 const r=await check({state:()=>Response.json(value)});assert.equal(r.result,false);assert.equal(r.smartCalls,0);
});
await test('source SHA truncado no genera consultas',async()=>{const r=await check({sha:source.slice(1)});assert.equal(r.result,false);assert.equal(r.calls.length,0);});
await test('commit SHA truncado no genera consultas',async()=>{const r=await check({id:commit.slice(1)});assert.equal(r.result,false);assert.equal(r.calls.length,0);});
await test('estado no disponible no usa alternativa',async()=>{const r=await check({state:()=>new Response(null,{status:403})});assert.equal(r.result,false);assert.equal(r.smartCalls,0);});
await test('SmartHTTP Content-Length mayor a 2MB se rechaza',async()=>assert.equal((await check({refs:()=>smart(advertisement(),{headers:{'Content-Type':'application/x-git-upload-pack-advertisement','Content-Length':'2000001'}})})).result,false));
await test('SmartHTTP stream mayor a 2MB se cancela',async()=>{
 let cancelled=false;const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(2000001));},cancel(){cancelled=true;}});
 assert.equal((await check({refs:()=>new Response(stream,{headers:{'Content-Type':'application/x-git-upload-pack-advertisement'}})})).result,false);assert.equal(cancelled,true);
});
await test('SmartHTTP plazo de 10 segundos falla cerrado',async()=>{
 const timeout=AbortSignal.timeout;let count=0,controller;
 try{AbortSignal.timeout=ms=>{assert.equal(ms,10000);count++;controller=new AbortController();return controller.signal;};assert.equal((await check({refs:()=>{controller.abort();return smart();}})).result,false);assert.equal(count,1);}
 finally{AbortSignal.timeout=timeout;}
});
await test('estado y anuncio R9 controlados sin recursos externos',async()=>{
 const id='3827389a60560b09bf6434cdac834360c2a836dc';
 const state={origen_sha256:'ce46d692cc80b7aa1790d997fe5de7c4df8aa9b2c51f20fe0c0e064c522545fc',fecha_corte:validation.cut_date,revision_fuente:{generado_en:validation.generated_at}};
 const body=advertisement([id+' HEAD\0symref=HEAD:refs/heads/main\n',id+' refs/heads/main\n']);
 const r=await check({state:()=>Response.json(state),refs:()=>smart(body),sha:state.origen_sha256,id,v:validation});assert.equal(r.result,true);
});
console.log(JSON.stringify({tests,passed:tests,controlled:true,remote_writes:0}));
