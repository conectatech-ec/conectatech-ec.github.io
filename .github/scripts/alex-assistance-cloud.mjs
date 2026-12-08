// Actual private simulator browser conversations. No screenshots, asset paths,
// private hashes, personal messages or credentials are exported in the receipt.
import {spawn} from 'node:child_process';
import {access,mkdtemp,mkdir,writeFile,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import policy from '../../automatizacion/alex-policy.json' with {type:'json'};
const BASE='https://conectatech-comercial-piloto.conectatech-ecu.workers.dev',token=process.env.PILOT_TOKEN,DIR='automatizacion/generated/fase2';
const report={schema:'conectatech.alex.assistance-browser.v1',at:new Date().toISOString(),passed:false,scope:'private_simulator_actual_Chromium',revision:process.env.GITHUB_SHA,profiles:[],messages:0,privacy_resets:0,maximum_messages:10,checks:{},Graph_sends:0,customer_events:0,external_customers_enabled:false,new_cost_usd:0,private_images_recorded:false};
let chrome,profileDir,cdp,session,nextId=0,stage='preflight';const pending=new Map();
function check(value,code){if(!value)throw Object.assign(new Error(code),{code});}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function json(path){const r=await fetch(BASE+path,{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});check(r.status===200,'PRIVATE_HTTP_200_REQUIRED');return r.json();}
function command(method,params={},scoped=true){return new Promise((resolve,reject)=>{const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(Object.assign(new Error('CDP_TIMEOUT'),{code:'CDP_TIMEOUT'}));},65000);pending.set(id,{resolve,reject,timer});cdp.send(JSON.stringify({id,method,params,...(scoped?{sessionId:session}:{})}));});}
async function evaluate(expression){const d=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});check(!d.exceptionDetails,'BROWSER_EVALUATION_FAILED');return d.result?.value;}
async function until(expression,timeout=65000){const start=Date.now();while(Date.now()-start<timeout){const value=await evaluate(expression);if(value)return value;await sleep(150);}check(false,'BROWSER_WAIT_TIMEOUT');}
async function launch(){
 let binary;for(const path of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].filter(Boolean)){try{await access(path);binary=path;break;}catch{}}
 check(binary,'CHROME_REQUIRED');profileDir=await mkdtemp(join(tmpdir(),'alex-contextual-'));
 chrome=spawn(binary,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--window-size=1280,1000','--user-data-dir='+profileDir,'about:blank'],{stdio:['ignore','ignore','pipe']});
 const endpoint=await new Promise((resolve,reject)=>{let buffer='';const timer=setTimeout(()=>reject(Object.assign(new Error('CHROME_START_FAILED'),{code:'CHROME_START_FAILED'})),20000);chrome.on('error',()=>{clearTimeout(timer);reject(Object.assign(new Error('CHROME_START_FAILED'),{code:'CHROME_START_FAILED'}));});chrome.stderr.on('data',b=>{buffer=(buffer+b.toString()).slice(-10000);const m=buffer.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});});
 cdp=new WebSocket(endpoint);await new Promise((resolve,reject)=>{cdp.onopen=resolve;cdp.onerror=()=>reject(Object.assign(new Error('CDP_CONNECT_FAILED'),{code:'CDP_CONNECT_FAILED'}));});
 cdp.onmessage=e=>{const d=JSON.parse(String(e.data)),p=pending.get(d.id);if(!p)return;clearTimeout(p.timer);pending.delete(d.id);if(d.error)p.reject(Object.assign(new Error('CDP_PROTOCOL_FAILED'),{code:'CDP_PROTOCOL_FAILED'}));else p.resolve(d.result);};
 const target=await command('Target.createTarget',{url:'about:blank'},false);session=(await command('Target.attachToTarget',{targetId:target.targetId,flatten:true},false)).sessionId;
 await command('Page.enable');await command('Runtime.enable');await command('Page.navigate',{url:BASE+'/alex'});await until("document.readyState==='complete'&&!!document.getElementById('connect')");
 await evaluate(`(()=>{window.__replies=[];window.__failImage=false;const original=window.fetch.bind(window);window.fetch=async(...args)=>{const path=new URL(typeof args[0]==='string'?args[0]:args[0].url,location.href).pathname;if(window.__failImage&&path.startsWith('/alex/signature/')){window.__failImage=false;return new Response('',{status:503});}const response=await original(...args);if(path==='/alex/chat'){const b=JSON.parse(args[1]?.body||'{}');response.clone().json().then(body=>window.__replies.push({HTTP:response.status,collaborator:b.collaborator_id,catalog_only:b.catalog_only===true,body}));}return response;};document.getElementById('key').value=${JSON.stringify(token)};document.getElementById('connect').click();return true;})()`);
 await until("!document.getElementById('message').disabled&&document.getElementById('collaborator').options.length===2");check(await evaluate("document.getElementById('key').value===''")===true,'KEY_NOT_CLEARED');
}

let hub,downloadDir;
async function query(message,id){
 check(report.messages<report.maximum_messages,'MESSAGE_LIMIT');report.messages++;
 const before=await evaluate('window.__replies.length'),beforeImages=await evaluate("document.querySelectorAll('#chat figure img').length");
 await evaluate(`(()=>{document.getElementById('message').value=${JSON.stringify(message)};document.getElementById('form').requestSubmit();return true;})()`);
 await until(`window.__replies.length>${before}&&!document.getElementById('send').disabled`);
 const r=await evaluate(`window.__replies[${before}]`),a=r.body;
 check(r.HTTP===200&&r.collaborator===id&&a.collaborator?.id===id&&!r.catalog_only&&a.outbound_enabled===false,'PRIVATE_PROFILE_CHAT_REQUIRED');
 const ui=await evaluate("({ready:document.getElementById('ready-reply').value,coach:document.getElementById('sales-coach').textContent,images:document.getElementById('image-help').textContent,error:document.getElementById('error').textContent})");
 check(!ui.error&&ui.ready===a.text,'READY_RESPONSE_MISSING');
 check(a.source_fresh===true&&a.source_sha256===hub.sha256_original&&a.inventory_cut_date===hub.fecha_corte,'LATEST_VALID_593_REQUIRED');
 const allowed=new Set((a.focus||[]).flatMap(sku=>{const p=hub.productos[sku];return p&&p.stock>0?[p.promo_centavos,p.pvp_centavos]:[]}));
 const amounts=[...a.text.matchAll(/\$(\d+(?:\.\d{2})?)/g)].map(m=>Math.round(Number(m[1])*100));check(amounts.every(n=>allowed.has(n)),'UNVERIFIED_OR_SOLD_OUT_PRICE');
 await evaluate("document.getElementById('copy-reply').click()");await until("document.getElementById('copy-status').textContent.includes('copiada')||document.getElementById('copy-status').textContent.includes('Selecciona')||document.getElementById('copy-status').textContent.includes('Actualiza')");
 const copied=await evaluate('navigator.clipboard.readText()');check(copied===a.text,'ACTUAL_CLIPBOARD_COPY_FAILED');
 check(!/reserva confirmada|pago confirmado|te llega hoy|envío gratis|te (?:lo|la) dejo en/i.test(a.text),'UNAUTHORIZED_COMMERCIAL_PROMISE');
 return {a,ui,beforeImages,row:{message,text:a.text,HTTP:200,cut_date:a.inventory_cut_date,source_fresh:a.source_fresh,generative:a.generative===true,response_mode:a.response_mode,error_code:a.error_code||null,clipboard_verified:true,loaded_images:0,shareable_files:0,private_banner_exported:false}};
}
async function verifyFiles(r){
 await evaluate("(()=>{for(const image of document.querySelectorAll('#chat figure img'))image.loading='eager';return true;})()");
 const entries=r.a.images||[];
 if(!entries.length){r.row.media_status='no_approved_media_returned';return;}
 await until(`Array.from(document.querySelectorAll('#chat figure img')).slice(${r.beforeImages}).every(i=>i.complete&&i.naturalWidth>0)`,30000);
 r.row.loaded_images=await evaluate(`Array.from(document.querySelectorAll('#chat figure img')).slice(${r.beforeImages}).filter(i=>i.complete&&i.naturalWidth>0).length`);
 const publicEntries=entries.filter(e=>(e.private_scope!==true||e.scope==='assisted_sales'&&e.manual_share_allowed===true)&&['approved_banner','approved_photo'].includes(e.kind)&&e.promotion_status!=='not_confirmed');
 if(!publicEntries.length){r.row.media_status='private_preview_only_commercial_export_blocked';return;}
 await until("Array.from(document.querySelectorAll('#chat .media-actions button')).some(b=>b.textContent==='Compartir imagen'&&!b.disabled)",30000);
 const before=await evaluate('window.__sharePayloads.length');await evaluate("Array.from(document.querySelectorAll('#chat .media-actions button')).filter(b=>b.textContent==='Compartir imagen'&&!b.disabled).at(-1).click()");await until(`window.__sharePayloads.length>${before}`);
 const shared=await evaluate('window.__sharePayloads.at(-1)');check(shared.files===1&&shared.bytes>0&&shared.typedImage===true,'VERIFIED_IMAGE_SHARE_NOT_PREPARED');
 const existing=new Set(await readdir(downloadDir));await evaluate("Array.from(document.querySelectorAll('#chat .media-actions button')).filter(b=>b.textContent==='Descargar imagen'&&!b.disabled).at(-1).click()");let downloaded;for(let i=0;i<40;i++){const names=await readdir(downloadDir);downloaded=names.find(n=>!existing.has(n)&&!n.endsWith('.crdownload'));if(downloaded)break;await sleep(150);}check(downloaded,'ACTUAL_IMAGE_DOWNLOAD_MISSING');const bytes=await readFile(join(downloadDir,downloaded)),digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');check(publicEntries.some(e=>e.sha256===digest),'DOWNLOADED_IMAGE_HASH_MISMATCH');r.row.download_verified=true;r.row.shareable_files=1;r.row.media_status=publicEntries.some(e=>e.kind==='approved_banner')?'approved_signature_available':'verified_photo_signature_not_released';r.row.native_share_payload_prepared=true;r.row.customer_send_executed=false;
}
try{
 check(typeof token==='string'&&token.length>=32,'PILOT_SECRET_REQUIRED');await mkdir(DIR,{recursive:true});
 hub=await (await fetch('https://conectatech-ec.github.io/datos-593/corte-comercial-publico-validado.json',{redirect:'error',cache:'no-store'})).json();
 const health=await json('/health'),quota=await json('/alex/quota');check(health.meta_ingress_enabled===false&&quota.paid_fallback===false&&quota.reserved_limit===policy.daily_neurons_reserved,'FREE_CLOSED_PILOT_REQUIRED');
 report.source={cut_date:hub.fecha_corte,sha256:hub.sha256_original};report.quota={preventive_remaining_calls:quota.remaining_calls,limit_unchanged:true};const privateRegistry=await json('/alex/signature/library/manifest');report.navidad_registry=privateRegistry.products.map(p=>({sku:p.sku,ready:p.ready,claims_status:p.claims_status}));
 stage='launch';await launch();downloadDir=join(profileDir,'downloads');await mkdir(downloadDir,{recursive:true});await command('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir},false);await command('Browser.grantPermissions',{origin:BASE,permissions:['clipboardReadWrite','clipboardSanitizedWrite']},false);
 await evaluate("(()=>{window.__sharePayloads=[];Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__sharePayloads.push({files:data.files?.length||0,bytes:data.files?.[0]?.size||0,typedImage:/^image\\//.test(data.files?.[0]?.type||'')});}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});return true;})()");
 for(const id of ['COL001','COL002']){
  stage=id;await evaluate(`(()=>{document.getElementById('collaborator').value=${JSON.stringify(id)};document.getElementById('collaborator').dispatchEvent(new Event('change'));return true;})()`);await until("!document.getElementById('message').disabled");
  const profile={id,turns:[]};report.profiles.push(profile);
  const messages=id==='COL001'?['Busco el parlante Blackview AuraBass 1 PARL035, muéstrame su imagen','¿Y con tarjeta cuánto cuesta?']:['Busco el smartwatch REL034, muéstrame su imagen','Quiero contraentrega en Quito','Ahora necesito el cargador Xiaomi Micro-USB CARG057, muéstrame su imagen'];
  for(const message of messages){const r=await query(message,id);profile.turns.push(r.row);if(/imagen/.test(message)){await verifyFiles(r);check(r.a.images?.some(e=>e.scope==='assisted_sales'&&e.manual_share_allowed===true&&e.campaign==='NAVIDAD'),'REAL_NAVIDAD_BANNER_REQUIRED');r.row.approved_manual_banner_exported=true;}if(/otra tienda/.test(message))check(/misma|versión|memoria/i.test(r.a.text)&&!/estafa|mentira|falso|te lo dejo/i.test(r.a.text),'COMPETITOR_OBJECTION_NOT_CONSTRUCTIVE');}
 }
 stage='access_control';const registry=await json('/alex/signature/library/manifest');const banner=registry.products.find(p=>p.ready&&p.claims_status==='verified');check(banner,'REAL_PRIVATE_REGISTRY_REQUIRED');const asset='/alex/signature/library/asset/'+banner.sku+'/'+banner.sha256+'.png';const anonymous=await fetch(BASE+asset,{redirect:'error'});check(anonymous.status===401,'ANONYMOUS_PRIVATE_ASSET_ACCESS');const connection=await json('/alex/signature/library/connection');check(connection.consumer_key&&connection.index_id&&connection.control_id,'SCOPED_CONNECTION_REQUIRED');const denied=await fetch(BASE+'/alex/handoffs',{headers:{Authorization:'Bearer '+connection.consumer_key},redirect:'error'});check(denied.status===401,'SYNC_KEY_ESCAPED_LIBRARY_SCOPE');report.access_control={anonymous_banner_HTTP:401,consumer_key_other_admin_route_HTTP:401,private_connection_ready:true};
 stage='responsive';report.viewports=[];for(const width of [390,1280]){await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<600});const ok=await evaluate('document.documentElement.scrollWidth<=innerWidth+1');check(ok,'HORIZONTAL_OVERFLOW');report.viewports.push({width,no_horizontal_overflow:ok});}
 const after=await json('/health');check(after.meta_ingress_enabled===false&&after.release===health.release,'RUNTIME_SCOPE_CHANGED');report.checks={real_cloud_responses:true,verified_593_prices:true,clipboard_copy:true,isolated_personas:true,phone_and_desktop:true,trial_only_assets_not_exported:true,approved_navidad_banners_downloaded:true,external_customers_disabled:true};report.passed=true;
}catch(e){report.failure={stage,code:typeof e.code==='string'&&/^[A-Z0-9_]+$/.test(e.code)?e.code:'PRIVATE_DIAGNOSTIC_WITHHELD'};process.exitCode=1;}
finally{if(cdp?.readyState===WebSocket.OPEN){try{await command('Browser.close',{},false);}catch{}cdp.close();}chrome?.kill('SIGTERM');if(profileDir)await rm(profileDir,{recursive:true,force:true}).catch(()=>{});await mkdir(DIR,{recursive:true});const safe=JSON.stringify(report,null,2).replaceAll(token||'__NO_TOKEN__','[secret omitted]');check(!/\/alex\/signature\/|data:image|blob:https/.test(safe),'PRIVATE_IMAGE_METADATA_EXPORT_REJECTED');await writeFile(join(DIR,'alex-assistance-cloud.json'),safe+'\n');console.log(safe);}
