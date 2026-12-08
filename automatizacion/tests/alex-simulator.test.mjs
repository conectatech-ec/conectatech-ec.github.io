// Browser-script contract tests with synthetic HTTP responses. No provider, account or network calls.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
const PRIVATE_ORIGIN='https://conectatech-comercial-piloto.conectatech-ecu.workers.dev';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO/aS0sAAAAASUVORK5CYII=','base64'),PNG_SHA=createHash('sha256').update(PNG).digest('hex');
import {alexPage} from '../alex-ui.mjs';

class Element {
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attributes={};this.value='';this.hidden=false;this.disabled=false;this._text='';this.listeners={};this.classList={add(){},remove(){},toggle(){}};}
 set textContent(value){this._text=String(value);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>c.textContent||'').join('');}
 get childNodes(){return this.children;}
 append(...nodes){for(let n of nodes){if(typeof n==='string'){const t=new Element();t.textContent=n;n=t;}n.parent=this;this.children.push(n);}}
 appendChild(node){this.append(node);return node;}
 replaceChildren(...nodes){this._text='';this.children=[];this.append(...nodes);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 setAttribute(k,v){this.attributes[k]=String(v);if(k==='disabled')this.disabled=true;}
 getAttribute(k){return this.attributes[k]??null;}
 removeAttribute(k){delete this.attributes[k];if(k==='disabled')this.disabled=false;}
 addEventListener(k,fn){this.listeners[k]=fn;}
 focus(){} scrollIntoView(){} scrollTo(){}
 querySelectorAll(selector){return descendants(this).filter(n=>selector==='[data-choice]'?Object.hasOwn(n.dataset,'choice'):selector==='button'?n.tagName==='BUTTON':false);}
}
function descendants(el){return el.children.flatMap(c=>[c,...descendants(c)]);}
const answer=(extra={})=>({text:'Respuesta HTTP sintética para verificar la interfaz.',generative:true,response_mode:'generative',image:null,quick_replies:[],source_fresh:true,inventory_cut_date:'2026-11-03',source_sha256:'a'.repeat(64),memory:{turn_count:1},...extra});
const event=()=>({preventDefault(){},key:'Enter',shiftKey:false,isComposing:false});
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
const registryFixture=()=>({max_collaborators:10,scope:'owner_simulator_only',external_enabled:false,profiles:[
 {id:'COL001',commercial_name:'Rafa Valderrama',gender:'masculine',style:'jocoso,directo'},
 {id:'COL002',commercial_name:'Jessy Fox',gender:'feminine',style:'amable,cercana'}
]});
async function harness({chat=()=>Response.json(answer()),status=200,registry=registryFixture(),imageDelivery='loaded',asset=()=>new Response(PNG,{headers:{'Content-Type':'image/png'}})}={}){
 const response=alexPage(),html=await response.text(),script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];assert.ok(script);
 const nodes=new Map();for(const match of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const n=new Element(match[1]);n.id=match[2];n.disabled=/\bdisabled\b/.test(match[0]);nodes.set(n.id,n);}
 const copied=[],shared=[],created=[],calls=[],timers=new Map(),windowEvents={},objectUrls=new Map(),revoked=[];let uuid=0,timerId=0,blobId=0;
 class BrowserURL extends URL {static createObjectURL(blob){const url='blob:'+PRIVATE_ORIGIN+'/fixture-'+(++blobId);objectUrls.set(url,blob);return url;}static revokeObjectURL(url){revoked.push(url);objectUrls.delete(url);}}
 function deliverImage(image,delivery='loaded'){image.naturalWidth=delivery==='loaded'?800:0;image.naturalHeight=delivery==='loaded'?1000:0;if(delivery==='error')image.onerror?.();else image.onload?.();}
 const document={getElementById:id=>{assert.ok(nodes.has(id),'Unknown DOM id '+id);return nodes.get(id);},createElement:tag=>{const n=new Element(tag);created.push(n);if(tag.toLowerCase()==='img'){n.naturalWidth=0;n.naturalHeight=0;Object.defineProperty(n,'src',{get(){return this._src;},set(value){this._src=value;if(imageDelivery!=='manual')Promise.resolve().then(()=>deliverImage(this,imageDelivery));}});}return n;},createTextNode:text=>{const n=new Element();n.textContent=text;return n;},querySelectorAll:()=>[],addEventListener(){}};
 const fetch=async(url,options={})=>{
  const call={url,options,body:options.body?JSON.parse(options.body):null};calls.push(call);
  if(url.startsWith('/alex/signature/')||url.startsWith('https://conectatech-ec.github.io/'))return asset(call);
  if(url==='/alex/status')return Response.json({name:'Alex, tu asesor de CONECTATECH',generative:true,free_only:true,memory_hours:24},{status});
  if(url==='/alex/collaborators')return Response.json(registry);
  if(url==='/alex/quota')return Response.json({remaining_calls:20,reset_at:'2026-11-04T00:00:00Z'});
  if(url==='/alex/chat')return /olvida.*conversaci[oó]n/i.test(call.body.message)?Response.json(answer({action:'erase'})):chat(call);
  throw Error('Unapproved request in UI test');
 };
 const context=vm.createContext({document,fetch,Response,Request,Headers,URL:BrowserURL,Blob,navigator:{clipboard:{writeText:async text=>copied.push(text)},share:async data=>shared.push(data),canShare:()=>true},Uint8Array,AbortController,DOMException,Date,Intl,Promise,console,
  crypto:{subtle:webcrypto.subtle,randomUUID:()=>`01234567-89ab-4cde-8000-${String(++uuid).padStart(12,'0')}`},
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
  requestAnimationFrame:fn=>fn(),window:{addEventListener:(name,fn)=>windowEvents[name]=fn},location:{origin:PRIVATE_ORIGIN}});
 vm.runInContext(script,context,{timeout:1000});
 async function click(id){const n=nodes.get(id);assert.ok(n);if(!n.disabled)await n.onclick?.(event());await settle();}
 async function connect(){nodes.get('key').value='synthetic-private-operator-key-for-browser-tests';await click('connect');}
 async function switchProfile(id){nodes.get('collaborator').value=id;await nodes.get('collaborator').onchange?.(event());await settle();}
 async function send(text){nodes.get('message').value=text;await nodes.get('form').onsubmit?.(event());await settle();}
 return {response,html,nodes,calls,copied,shared,created,timers,windowEvents,objectUrls,revoked,click,connect,send,switchProfile,deliverImage,text:()=>[...nodes.values()].map(n=>n.textContent).join('\n')};
}

test('The HTML is a protected same-origin client, without credentials, local persistence or executable reply markup',async()=>{
 const h=await harness();assert.match(h.response.headers.get('content-security-policy'),/connect-src 'self'/);assert.match(h.response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.equal(h.response.headers.get('cache-control'),'no-store');assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB/.test(h.html));
 assert.ok(!h.html.includes('synthetic-private-operator-key'));assert.ok(!/\.innerHTML\s*=/.test(h.html));assert.ok(h.nodes.has('reset'));assert.ok(h.nodes.has('collaborator'));
 assert.ok(!/Rafa Valderrama|Jessy Fox/.test(h.html),'Identity options must come from the authenticated registry, not public HTML');
});
test('Connection validates the private endpoint, clears the visible key and uses one session for actual chat requests',async()=>{
 const h=await harness();await h.connect();assert.ok(h.calls.some(c=>c.url==='/alex/status'));assert.equal(h.nodes.get('key').value,'');
 assert.ok(h.calls.findIndex(c=>c.url==='/alex/status')<h.calls.findIndex(c=>c.url==='/alex/collaborators'));assert.match(h.nodes.get('advisor-title').textContent,/Rafa Valderrama/);
 await h.send('Busco un Redmi 15C de 128 GB');await h.send('¿Y con tarjeta?');
 const chats=h.calls.filter(c=>c.url==='/alex/chat');assert.equal(chats.length,2);assert.equal(chats[0].body.session_id,chats[1].body.session_id);
 for(const c of chats){assert.notEqual(c.body.catalog_only,true,'Ordinary messages must use the real Alex mode');assert.equal(c.body.collaborator_id,'COL001');assert.equal(c.body.channel,'simulator');assert.ok(!JSON.stringify(c.body).includes('synthetic-private-operator-key'));assert.equal(c.options.headers.Authorization,'Bearer synthetic-private-operator-key-for-browser-tests');}
 assert.ok(h.calls.every(c=>c.url.startsWith('/')&&!c.url.includes('?')),'Credentials never enter a URL');
 assert.match(h.nodes.get('chat').textContent,/Respuesta HTTP sintética/);
});
test('New conversation erases the current cloud context without spending AI and uses a different session afterward',async()=>{
 const h=await harness();await h.connect();await h.send('Primera conversación');
 const first=h.calls.find(c=>c.url==='/alex/chat').body.session_id;await h.click('reset');
 const erase=h.calls.filter(c=>c.url==='/alex/chat').find(c=>/olvida.*conversaci[oó]n/i.test(c.body.message));
 assert.ok(erase);assert.equal(erase.body.session_id,first);assert.equal(erase.body.catalog_only,true);assert.ok(!h.nodes.get('chat').textContent.includes('Primera conversación'));
 assert.equal(erase.body.collaborator_id,'COL001');assert.equal(erase.body.channel,'simulator');
 await h.send('Segunda conversación');const last=h.calls.filter(c=>c.url==='/alex/chat').at(-1);assert.notEqual(last.body.session_id,first);
});
test('Owner-authorized profiles retain independent RAM histories and sessions, and reset only erases the active profile',async()=>{
 const h=await harness({chat:c=>Response.json(answer({text:'Respuesta sintética '+c.body.collaborator_id+': '+c.body.message}))});
 await h.connect();await h.send('Consulta de Rafa');const rafaFirst=h.calls.filter(c=>c.url==='/alex/chat').at(-1).body;
 await h.switchProfile('COL002');assert.match(h.nodes.get('advisor-title').textContent,/Jessy Fox/);assert.ok(!h.nodes.get('chat').textContent.includes('Consulta de Rafa'));
 await h.send('Consulta de Jessy');const jessyFirst=h.calls.filter(c=>c.url==='/alex/chat').at(-1).body;
 assert.equal(jessyFirst.collaborator_id,'COL002');assert.equal(jessyFirst.channel,'simulator');assert.notEqual(jessyFirst.session_id,rafaFirst.session_id);
 await h.switchProfile('COL001');assert.match(h.nodes.get('chat').textContent,/Consulta de Rafa/);assert.ok(!h.nodes.get('chat').textContent.includes('Consulta de Jessy'));
 await h.send('Seguimiento de Rafa');assert.equal(h.calls.filter(c=>c.url==='/alex/chat').at(-1).body.session_id,rafaFirst.session_id);
 await h.click('reset');assert.ok(!h.nodes.get('chat').textContent.includes('Consulta de Rafa'));
 const erase=h.calls.filter(c=>c.url==='/alex/chat'&&/olvida.*conversaci[oó]n/i.test(c.body.message));assert.equal(erase.length,1);assert.equal(erase[0].body.collaborator_id,'COL001');assert.equal(erase[0].body.session_id,rafaFirst.session_id);
 await h.send('Nueva consulta de Rafa');assert.notEqual(h.calls.filter(c=>c.url==='/alex/chat').at(-1).body.session_id,rafaFirst.session_id);
 await h.switchProfile('COL002');assert.match(h.nodes.get('chat').textContent,/Consulta de Jessy/);assert.ok(!h.nodes.get('chat').textContent.includes('Nueva consulta de Rafa'));
 await h.send('Seguimiento de Jessy');assert.equal(h.calls.filter(c=>c.url==='/alex/chat').at(-1).body.session_id,jessyFirst.session_id);
});
test('Switching profiles aborts the pending transport and prevents a late reply from leaking into either other profile',async()=>{
 let release;const deferred=new Promise(resolve=>release=resolve);
 const h=await harness({chat:c=>c.body.message==='Consulta pendiente de Rafa'?deferred:Response.json(answer({text:'RESPUESTA_DE_JESSY'}))});
 await h.connect();const pending=h.send('Consulta pendiente de Rafa');await settle();const oldRequest=h.calls.find(c=>c.url==='/alex/chat');
 await h.switchProfile('COL002');assert.equal(oldRequest.options.signal.aborted,true);await h.send('Consulta de Jessy');
 release(Response.json(answer({text:'RESPUESTA_TARDIA_DE_RAFA'})));await pending;await settle();
 assert.match(h.nodes.get('chat').textContent,/RESPUESTA_DE_JESSY/);assert.ok(!h.nodes.get('chat').textContent.includes('RESPUESTA_TARDIA_DE_RAFA'));
 await h.switchProfile('COL001');assert.match(h.nodes.get('chat').textContent,/Consulta pendiente de Rafa/);assert.ok(!h.nodes.get('chat').textContent.includes('RESPUESTA_TARDIA_DE_RAFA'));assert.ok(!h.nodes.get('chat').textContent.includes('RESPUESTA_DE_JESSY'));
 assert.match(h.nodes.get('status').textContent,/no se confirm[oó]|no se reenvi[oó]/i);
 assert.equal(h.calls.filter(c=>c.url==='/alex/chat'&&c.body.message==='Consulta pendiente de Rafa').length,1);
});
test('A registry that enables external operation or invents duplicate profiles does not authorize a conversation',async()=>{
 const variants=[{...registryFixture(),external_enabled:true},{...registryFixture(),scope:'public_customers'},
  {...registryFixture(),profiles:[registryFixture().profiles[0],registryFixture().profiles[0]]},{...registryFixture(),max_collaborators:11}];
 for(const registry of variants){const h=await harness({registry});await h.connect();await h.send('No debe salir');assert.equal(h.calls.filter(c=>c.url==='/alex/chat').length,0);assert.match(h.nodes.get('error').textContent,/perfiles.*autorizados/i);}
 const h=await harness();await h.connect();await h.switchProfile('COL999');await h.send('Perfil no registrado');
 assert.equal(h.calls.filter(c=>c.url==='/alex/chat').at(-1).body.collaborator_id,'COL001','An arbitrary selector value must not grant a new collaborator');
});
test('Authentication and service failures become readable errors and never display raw private bodies',async()=>{
 const denied=await harness({status:401});await denied.connect();assert.match(denied.text(),/clave|acceso|sesi[oó]n/i);await denied.send('Hola');assert.equal(denied.calls.filter(c=>c.url==='/alex/chat').length,0);
 for(const code of [401,429,503]){
  const h=await harness({chat:()=>Response.json({error:'PRIVATE_RESPONSE_SHOULD_NOT_BE_PRINTED'},{status:code})});await h.connect();await h.send('Hola');
  assert.ok(h.nodes.get('error').textContent||h.nodes.get('mode').textContent);assert.ok(!h.text().includes('PRIVATE_RESPONSE_SHOULD_NOT_BE_PRINTED'));assert.ok(!/TypeError|stack trace|undefined/.test(h.nodes.get('error').textContent));
 }
});
test('Concurrent sends are bounded, and a response arriving after logout cannot restore the old conversation',async()=>{
 let release;const deferred=new Promise(resolve=>release=resolve),h=await harness({chat:()=>deferred});await h.connect();
 const pending=h.send('Mensaje pendiente');await settle();const concurrent=h.send('No duplicar');await settle();assert.equal(h.calls.filter(c=>c.url==='/alex/chat').length,1);
 await h.click('leave');release(Response.json(answer({text:'OLD_RESPONSE_AFTER_LOGOUT'})));await Promise.all([pending,concurrent]);await settle();
 assert.ok(!h.nodes.get('chat').textContent.includes('OLD_RESPONSE_AFTER_LOGOUT'));assert.ok(!h.nodes.get('chat').textContent.includes('Mensaje pendiente'));assert.equal(h.nodes.get('key').value,'');
});
test('Only approved catalogue image origins render, and old quick replies do not remain active',async()=>{
 let count=0;const h=await harness({chat:()=>Response.json(answer(++count===1?{image:'https://conectatech-ec.github.io/imagenes/TELF017-01.webp',quick_replies:[{title:'Ver fotografía',payload:'ALEX:photo:TELF017'}]}:{image:'https://conectatech-ec.github.io.evil.test/imagenes/incorrect.png'}))});
 await h.connect();await h.send('Primera');let images=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG');assert.equal(images.length,1);assert.match(images[0].src,/^https:\/\/conectatech-ec\.github\.io\/imagenes\//);
 await h.send('Segunda');images=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG');assert.equal(images.length,1,'An unapproved origin must not insert a new image');
 assert.equal(h.nodes.get('chat').querySelectorAll('[data-choice]').filter(n=>!n.disabled).length,0,'Old choices cannot remain active');
});
test('An authorized comparison shows two distinct variant images with public labels, bounded media and no legacy duplicate',async()=>{
 const first='https://conectatech-ec.github.io/imagenes/TELF011-01.webp',second='https://conectatech-ec.github.io/imagenes/banners/TELF012-approved.png';
 const h=await harness({chat:()=>Response.json(answer({image:first,images:[
  {sku:'TELF011',url:first,kind:'approved_photo',label:'Samsung Galaxy A17 128 GB'},
  {sku:'TELF011',url:first,kind:'approved_photo',label:'Samsung Galaxy A17 128 GB'},
  {sku:'TELF012',url:second,kind:'approved_banner',label:'Samsung Galaxy A17 256 GB'},
  {sku:'TELF017',url:'https://conectatech-ec.github.io/imagenes/TELF017-01.webp',kind:'approved_photo',label:'Redmi 15C 128 GB'}
 ]}))});
 await h.connect();await h.send('Compara las dos variantes');
 const rendered=descendants(h.nodes.get('chat')),images=rendered.filter(n=>n.tagName==='IMG'),captions=rendered.filter(n=>n.tagName==='FIGCAPTION').map(n=>n.textContent);
 assert.deepEqual(images.map(n=>n.src),[first,second]);assert.equal(images.filter(n=>n.src===first).length,1,'The legacy field and duplicate array entry cannot repeat the image');
 assert.match(captions[0],/Fotograf[ií]a verificada.*Samsung Galaxy A17 128 GB/);assert.match(captions[1],/Banner comercial aprobado.*Samsung Galaxy A17 256 GB/);
 assert.ok(!/TELF011|TELF012|TELF017|SIGNATURE/.test(captions.join(' ')),'Customer-facing captions must not expose internal SKU or claim a SIGNATURE authorization');
 assert.match(h.nodes.get('media-note').textContent,/2 im[aá]genes verificadas/);
 await h.switchProfile('COL002');assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0);
 await h.switchProfile('COL001');assert.deepEqual(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').map(n=>n.src),[first,second],'Approved media belongs to its existing collaborator history');
});
test('An empty authoritative images array never falls back to a legacy image, and unapproved media kinds or origins stay hidden',async()=>{
 const legacy='https://conectatech-ec.github.io/imagenes/TELF017-01.webp';
 for(const images of [[],[
  {sku:'TELF017',url:legacy,kind:'unapproved_banner'},
  {sku:'TELF017',url:legacy,kind:'legacy_image'},
  {sku:'TELF017',url:'https://conectatech-ec.github.io.evil.test/imagenes/leak.png',kind:'approved_photo'},
  {sku:'TELF017',url:legacy+'?token=should-not-render',kind:'approved_photo'}
 ]]){
  const h=await harness({chat:()=>Response.json(answer({image:legacy,images}))});await h.connect();await h.send('Muéstrame la imagen');
  assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0,'Only the approved array is authoritative when present');
  assert.match(h.nodes.get('media-note').textContent,/Sin imagen autorizada/);
 }
});
test('Media captions and alternative text ignore internal filenames or SKU metadata while preserving safe public model names',async()=>{
 const h=await harness({chat:()=>Response.json(answer({images:[
  {sku:'TELF011',url:'https://conectatech-ec.github.io/imagenes/TELF011-01.webp',kind:'approved_banner',label:'SIGNATURE TELF011.png',alt:'TELF011 PRIVATE_INTERNAL_LABEL'},
  {sku:'TELF012',url:'https://conectatech-ec.github.io/imagenes/TELF012-01.webp',kind:'approved_photo',label:'Samsung Galaxy A17 256 GB',alt:'Fotografía del Samsung Galaxy A17 de 256 GB'}
 ]}))});await h.connect();await h.send('Ver imágenes');
 const rendered=descendants(h.nodes.get('chat')),images=rendered.filter(n=>n.tagName==='IMG'),captions=rendered.filter(n=>n.tagName==='FIGCAPTION').map(n=>n.textContent);
 assert.equal(images.length,2);assert.equal(captions[0],'Banner comercial aprobado');assert.match(captions[1],/Samsung Galaxy A17 256 GB/);
 assert.ok(!/TELF011|TELF012|PRIVATE_INTERNAL|SIGNATURE|\.png/.test([...captions,...images.map(n=>n.alt)].join(' ')));
 assert.equal(images[1].alt,'Fotografía del Samsung Galaxy A17 de 256 GB');
});

test('An inserted image is pending until the browser decodes it; a zero-sized load is never reported as delivered',async()=>{
 const h=await harness({imageDelivery:'manual',chat:()=>Response.json(answer({images:[{sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/a17.webp',label:'Samsung A17 128 GB'}]}))});
 await h.connect();await h.send('Muéstrame una imagen');
 const figure=descendants(h.nodes.get('chat')).find(n=>n.tagName==='FIGURE'),image=descendants(figure).find(n=>n.tagName==='IMG');
 assert.equal(image.loading,'eager');assert.equal(figure.dataset.mediaState,'loading');assert.match(h.nodes.get('media-note').textContent,/Cargando/);
 assert.ok(!/mostrada|mostradas/.test(h.nodes.get('media-note').textContent),'Creating an img node is not successful delivery');
 h.deliverImage(image,'zero');await settle();
 assert.equal(figure.dataset.mediaState,'error');assert.equal(descendants(figure).filter(n=>n.tagName==='IMG').length,0);
 assert.match(h.nodes.get('media-note').textContent,/No se pudo mostrar/);assert.match(figure.textContent,/ped[ií]rsela de nuevo|abrir el enlace/);
});
test('Successful and failed media are counted separately after real browser load/error callbacks',async()=>{
 const h=await harness({imageDelivery:'manual',chat:()=>Response.json(answer({images:[
  {sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/a17-128.webp',label:'Samsung A17 128 GB'},
  {sku:'TELF012',kind:'approved_banner',url:'https://conectatech-ec.github.io/imagenes/a17-256-banner.png',label:'Samsung A17 256 GB'}
 ]}))});await h.connect();await h.send('Muéstrame las dos versiones');
 const images=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG');h.deliverImage(images[0]);await settle();
 assert.match(h.nodes.get('media-note').textContent,/1 imagen verificada mostrada; 1 imagen/);
 h.deliverImage(images[1],'error');await settle();
 assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,1);
 assert.match(h.nodes.get('media-note').textContent,/1 imagen verificada y mostrada.*1 no pudo cargarse/);
 assert.ok(!/2 im[aá]genes.*mostradas/.test(h.nodes.get('media-note').textContent));
});
test('A late image load updates only its original profile history and cannot overwrite the selected profile summary',async()=>{
 const h=await harness({imageDelivery:'manual',chat:c=>Response.json(answer(c.body.collaborator_id==='COL001'?{images:[{sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/a17.webp',label:'Samsung A17'}]}:{text:'Respuesta independiente de Jessy',images:[]}))});
 await h.connect();await h.send('Busco A17');const originalImage=descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG');
 await h.switchProfile('COL002');await h.send('Otra consulta');const jessySummary=h.nodes.get('media-note').textContent;
 h.deliverImage(originalImage);await settle();assert.equal(h.nodes.get('media-note').textContent,jessySummary);assert.ok(!h.nodes.get('chat').textContent.includes('Samsung A17'));
 await h.switchProfile('COL001');assert.match(h.nodes.get('media-note').textContent,/1 imagen verificada y mostrada/);assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,1);
});
test('An old pending image cannot replace the latest reply summary or restore a reset conversation',async()=>{
 let count=0;const h=await harness({imageDelivery:'manual',chat:()=>Response.json(answer(++count===1?{images:[{sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/a17.webp'}]}:{images:[]}))});
 await h.connect();await h.send('Primera imagen');const oldImage=descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG');
 await h.send('Sin imagen adicional');const currentSummary=h.nodes.get('media-note').textContent;h.deliverImage(oldImage);await settle();assert.equal(h.nodes.get('media-note').textContent,currentSummary);
 await h.click('reset');oldImage.onerror?.();await settle();assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0);assert.match(h.nodes.get('media-note').textContent,/solo aparecen cuando/);
});
test('A shared approved photograph can describe both variants without leaking their internal codes',async()=>{
 const h=await harness({chat:()=>Response.json(answer({images:[{sku:'TELF011',skus:['TELF011','TELF012'],kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/a17.webp',label:'Samsung A17 · 128 GB / 4 GB RAM y 256 GB / 8 GB RAM'}]}))});
 await h.connect();await h.send('Muéstrame las versiones');const image=descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG'),caption=descendants(h.nodes.get('chat')).find(n=>n.tagName==='FIGCAPTION').textContent;
 assert.match(caption,/128 GB.*256 GB/);assert.match(image.alt,/128 GB.*256 GB/);assert.ok(!/TELF011|TELF012/.test(caption));assert.match(h.nodes.get('media-note').textContent,/1 imagen verificada y mostrada/);
});
test('Only an explicitly attested signature banner receives the SIGNATURE caption',async()=>{
 const h=await harness({chat:()=>Response.json(answer({images:[
  {sku:'TELF011',kind:'approved_banner',signature_verified:true,scope:'private_simulator',url:'https://conectatech-ec.github.io/imagenes/a17-approved.png',label:'Samsung A17 128 GB'},
  {sku:'TELF012',kind:'approved_banner',url:'https://conectatech-ec.github.io/imagenes/a17-other.png',label:'Samsung A17 256 GB'}
 ]}))});await h.connect();await h.send('Muéstrame los banners');const captions=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='FIGCAPTION').map(n=>n.textContent);
 assert.match(captions[0],/^Banner SIGNATURE aprobado.*128 GB/);assert.match(captions[1],/^Banner comercial aprobado.*256 GB/);assert.ok(!captions[1].includes('SIGNATURE'));
});


const privateEntry=(sku='TELF011',extra={})=>({sku,url:PRIVATE_ORIGIN+'/alex/signature/'+sku+'/'+PNG_SHA+'.png',kind:'approved_banner',signature_verified:true,private_scope:true,scope:'private_simulator',sha256:PNG_SHA,label:'Samsung A17 128 GB',...extra});
async function waitFor(check){for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.ok(check(),'Expected asynchronous private media delivery');}
test('A private signature is fetched only with same-origin header auth, verified as PNG/SHA and decoded from a revocable Blob',async()=>{
 const entry=privateEntry('TELF011',{promotion_status:'not_confirmed'}),h=await harness({chat:()=>Response.json(answer({images:[entry]}))});
 await h.connect();await h.send('Muéstrame el banner aprobado');await waitFor(()=>h.nodes.get('media-note').textContent.includes('mostrada'));
 const rendered=descendants(h.nodes.get('chat')),image=rendered.find(n=>n.tagName==='IMG'),caption=rendered.find(n=>n.tagName==='FIGCAPTION').textContent,request=h.calls.find(c=>c.url.startsWith('/alex/signature/'));
 assert.ok(image.src.startsWith('blob:'+PRIVATE_ORIGIN+'/'));assert.equal(image.dataset.sourceUrl,entry.url);assert.equal(image.referrerPolicy,'no-referrer');assert.equal(request.options.headers.Authorization,'Bearer synthetic-private-operator-key-for-browser-tests');assert.equal(request.options.cache,'no-store');assert.equal(request.options.redirect,'error');
 assert.ok(h.calls.every(c=>c.url.startsWith('/')&&!c.url.includes('?')));assert.match(caption,/SIGNATURE aprobado \(solo prueba\)/);assert.match(caption,/Promoción mostrada pendiente de confirmar; no se ofrece como beneficio/);
 const csp=h.response.headers.get('content-security-policy');assert.match(csp,/img-src 'self' blob: https:\/\/conectatech-ec\.github\.io;/);assert.match(csp,/connect-src 'self' https:\/\/conectatech-ec\.github\.io;/);assert.ok(!csp.includes('raw.githubusercontent.com'));
 const loadedUrl=image.src;await h.click('leave');assert.ok(h.revoked.includes(loadedUrl));assert.equal(h.objectUrls.size,0);
});
test('Private banners reject raw/public repositories, foreign origins, wrong SKU/hash and missing scope before fetching',async()=>{
 const entry=privateEntry(),invalid=[{...entry,url:'https://raw.githubusercontent.com/conectatech-ec/conectatech-ec.github.io/'+ 'a'.repeat(40)+'/automatizacion/approved-signature/TELF011/'+PNG_SHA+'.png'},
 {...entry,url:entry.url.replace(PRIVATE_ORIGIN,'https://evil.test')},{...entry,url:entry.url.replace('/TELF011/','/TELF012/')},{...entry,sha256:'c'.repeat(64)},
 {...entry,private_scope:false},{...entry,scope:'messenger'},{...entry,scope:undefined},{...entry,signature_verified:false},{...entry,kind:'approved_photo'},
 {...entry,url:entry.url+'?token=private'},{...entry,url:entry.url+'#unapproved'},{...entry,url:entry.url.replace('https://','https://user:password@')},{...entry,url:entry.url.replace('/TELF011/','/UNUSED/../TELF011/')}];
 for(const image of invalid){const h=await harness({chat:()=>Response.json(answer({images:[image]}))});await h.connect();await h.send('Ver banner');assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0);assert.equal(h.calls.filter(c=>c.url.startsWith('/alex/signature/')).length,0);assert.match(h.nodes.get('media-note').textContent,/Sin imagen autorizada/);}
});
test('Private image MIME, PNG signature, size and served hash must all validate before creating a Blob',async()=>{
 const fixtures=[()=>new Response(PNG,{headers:{'Content-Type':'text/html'}}),()=>new Response(PNG,{headers:{'Content-Type':'image/png','Content-Length':'2097153'}}),
 ()=>new Response('not a png',{headers:{'Content-Type':'image/png'}}),()=>new Response(Buffer.concat([PNG,Buffer.from('changed')]),{headers:{'Content-Type':'image/png'}}),()=>new Response(PNG,{status:403,headers:{'Content-Type':'image/png'}})];
 for(const asset of fixtures){const h=await harness({asset,chat:()=>Response.json(answer({images:[privateEntry()]}))});await h.connect();await h.send('Ver banner');await waitFor(()=>h.nodes.get('media-note').textContent.includes('No se pudo mostrar'));assert.equal(h.objectUrls.size,0);assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0);assert.ok(!/Bearer|private_image_hash/.test(h.nodes.get('chat').textContent));}
});
test('Switching profiles cancels a private download; its late response cannot reveal a Blob in either profile',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),h=await harness({asset:()=>pending,chat:()=>Response.json(answer({images:[privateEntry()]}))});
 await h.connect();await h.send('Banner de Rafa');const request=h.calls.find(c=>c.url.startsWith('/alex/signature/'));await h.switchProfile('COL002');const summary=h.nodes.get('media-note').textContent;assert.equal(request.options.signal.aborted,true);
 release(new Response(PNG,{headers:{'Content-Type':'image/png'}}));await settle();assert.equal(h.objectUrls.size,0);assert.equal(h.nodes.get('media-note').textContent,summary);assert.equal(descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG').length,0);
 await h.switchProfile('COL001');assert.match(h.nodes.get('media-note').textContent,/No se pudo mostrar/);
});
test('Reset revokes only the selected profile private images while preserving the other profile Blob history',async()=>{
 const h=await harness({chat:c=>Response.json(answer({images:[privateEntry(c.body.collaborator_id==='COL001'?'TELF011':'TELF012')]}))});await h.connect();await h.send('Banner Rafa');await waitFor(()=>h.objectUrls.size===1);const rafa=descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG').src;
 await h.switchProfile('COL002');await h.send('Banner Jessy');await waitFor(()=>h.objectUrls.size===2);const jessy=descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG').src;
 await h.switchProfile('COL001');await h.click('reset');assert.ok(h.revoked.includes(rafa));assert.ok(!h.revoked.includes(jessy));assert.equal(h.objectUrls.size,1);await h.switchProfile('COL002');assert.equal(descendants(h.nodes.get('chat')).find(n=>n.tagName==='IMG').src,jessy);
});

test('Compact sales copy replaces duplicate facts only after every required banner actually loads',async()=>{
 const full='128 GB / 4 GB RAM: $185.90; 256 GB / 8 GB RAM: $239.90.',compact='Aquí van las dos 😎. Una cuida más el bolsillo y la otra ofrece más espacio.';
 const h=await harness({imageDelivery:'manual',chat:()=>Response.json(answer({text:full,images:[privateEntry('TELF011'),privateEntry('TELF012')],presentation:{with_banner:compact,fallback:full,required_skus:['TELF011','TELF012'],only_after_all_images_loaded:true}}))});
 await h.connect();await h.send('Busco Samsung A17');await waitFor(()=>h.objectUrls.size===2);
 assert.ok(h.nodes.get('chat').textContent.includes(full));const imgs=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG');h.deliverImage(imgs[0]);await settle();assert.ok(h.nodes.get('chat').textContent.includes(full));
 h.deliverImage(imgs[1]);await settle();assert.ok(h.nodes.get('chat').textContent.includes(compact));assert.ok(!h.nodes.get('chat').textContent.includes(full));
});
test('Failed or rejected required banners keep indispensable verified text instead of a promise',async()=>{
 for(const rejected of [false,true]){
  const full='128 GB: $185.90; 256 GB: $239.90.',compact='Compara las opciones en las imágenes.';
  const second=privateEntry('TELF012',rejected?{url:'https://other.test/private.png'}:{});
  const h=await harness({imageDelivery:'manual',chat:()=>Response.json(answer({text:full,images:[privateEntry('TELF011'),second],presentation:{with_banner:compact,fallback:full,required_skus:['TELF011','TELF012'],only_after_all_images_loaded:true}}))});
  await h.connect();await h.send('Busco Samsung A17');await waitFor(()=>h.objectUrls.size===(rejected?1:2));const imgs=descendants(h.nodes.get('chat')).filter(n=>n.tagName==='IMG');h.deliverImage(imgs[0]);if(!rejected)h.deliverImage(imgs[1],'error');await settle();
  assert.ok(h.nodes.get('chat').textContent.includes(full));assert.ok(!h.nodes.get('chat').textContent.includes(compact));
 }
});

test('Assistance copies the full verified answer, retains each seller and clears on logout',async()=>{
 const text='Samsung Galaxy A17: 💵 $185.90 contado. ¿Prefieres retiro o entrega?';
 const h=await harness({chat:c=>Response.json(answer({text:c.body.collaborator_id==='COL001'?text:'Respuesta propia de Jessy',quote_current:true,source_verified_at:new Date().toISOString(),focus:['TELF011'],images:[]}))});
 await h.connect();await h.send('En otra tienda me ofrecen menos');await h.click('copy-reply');assert.deepEqual(h.copied,[text]);assert.equal(h.nodes.get('ready-reply').value,text);assert.match(h.nodes.get('sales-coach').textContent,/misma variante/);assert.match(h.nodes.get('sales-coach').textContent,/compatibilidad/);
 await h.switchProfile('COL002');assert.equal(h.nodes.get('ready-reply').value,'');await h.send('Una consulta');await h.click('share-reply');assert.equal(h.shared[0].text,'Respuesta propia de Jessy');await h.switchProfile('COL001');assert.equal(h.nodes.get('ready-reply').value,text);
 await h.click('leave');assert.equal(h.nodes.get('ready-reply').value,'');assert.equal(h.nodes.get('copy-reply').disabled,true);assert.ok(!h.copied.some(t=>t.includes('synthetic-private-operator')));
});
test('Assistance blocks copying expired prices while preserving useful non-price answers',async()=>{
 for(const expired of [true,false]){
  const h=await harness({chat:()=>Response.json(answer({text:expired?'Precio $185.90':'La cobertura y garantía deben confirmarse.',quote_current:!expired,source_fresh:!expired,source_verified_at:new Date(Date.now()-25*3600000).toISOString()}))});
  await h.connect();await h.send('Consulta');await h.click('copy-reply');assert.equal(h.copied.length,expired?0:1);if(expired)assert.match(h.nodes.get('copy-status').textContent,/Actualiza/);
 }
});
test('Verified public photos can be downloaded/shared without credentials; private SIGNATURE previews cannot',async()=>{
 for(const privatePreview of [false,true]){
  const entry=privatePreview?privateEntry('TELF011'):{sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/telf011/test.png',sha256:PNG_SHA};
  const h=await harness({chat:()=>Response.json(answer({images:[entry],quote_current:true,source_verified_at:new Date().toISOString()}))});await h.connect();await h.send('Muéstrame la imagen');
  if(privatePreview){await waitFor(()=>h.objectUrls.size===1);assert.ok(!h.created.some(n=>n.textContent==='Descargar imagen'));assert.match(h.nodes.get('image-help').textContent,/solo para prueba privada/);}
  else{await waitFor(()=>h.created.some(n=>n.tagName==='BUTTON'&&n.textContent==='Compartir imagen'&&!n.disabled));const req=h.calls.find(c=>c.url===entry.url);assert.equal(req.options.credentials,'omit');assert.equal(req.options.headers,undefined);const share=h.created.find(n=>n.textContent==='Compartir imagen');await share.onclick();assert.equal(h.shared[0].files[0].type,'image/png');assert.ok(h.objectUrls.size>0);}
  await h.click('leave');assert.equal(h.objectUrls.size,0);
 }
});
test('Download remains blocked on an incorrect image hash',async()=>{
 const h=await harness({chat:()=>Response.json(answer({images:[{sku:'TELF011',kind:'approved_photo',url:'https://conectatech-ec.github.io/imagenes/telf011/test.png',sha256:'0'.repeat(64)}]}))});await h.connect();await h.send('Una imagen');await waitFor(()=>h.created.some(n=>n.textContent.includes('No se pudo verificar la descarga')));assert.equal(h.created.find(n=>n.textContent==='Descargar imagen').disabled,true);assert.equal(h.objectUrls.size,0);
});
