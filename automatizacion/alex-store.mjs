import {alexBaseline as baseline,refreshAlexCatalog,quoteCurrent,publicName} from './alex-catalog.mjs';
import {generateAlex,policy,redact,quickReplies,fresh,simulatorAction,simulatorConversation} from './alex.mjs';
import {verifyAssets} from './live.mjs';
import {seal,unseal} from './messenger-control.mjs';
import {normalizeAlexAction} from './channels.mjs';
import {reviewInit,reviewCleanup,reviewNext,reviewFetch,cancelConversationReviews} from './alex-review.mjs';
import {personaForNamespace,withPersona,attributionFor} from './alex-collaborators.mjs';
import {collectAlexMedia} from './alex-media.mjs';
import signatureLibrary from './marketplace-library.json' with {type:'json'};
import {signatureAssetFetch,privateSignatureReady} from './alex-signature-store.mjs';
import {factoryLibraryCandidate} from './alex-signature-library.mjs';
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export function alexInit(box){
 for(const q of [
  'CREATE TABLE IF NOT EXISTS alex_memory (who TEXT PRIMARY KEY, sealed TEXT, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS alex_inputs (job TEXT PRIMARY KEY, sealed TEXT, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS alex_opportunities (who TEXT PRIMARY KEY, sealed TEXT, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS alex_usage (day INTEGER PRIMARY KEY, reserved INTEGER, calls INTEGER)'
 ])box.sql.exec(q);
 reviewInit(box);
}
export function alexCleanup(box,now){for(const name of ['alex_memory','alex_inputs','alex_opportunities'])box.sql.exec('DELETE FROM '+name+' WHERE expires<=?',now);box.sql.exec('DELETE FROM alex_usage WHERE day<?',Math.floor(now/86400000)-1);reviewCleanup(box,now);}
export function alexNext(box){return Math.min(reviewNext(box),...['alex_memory','alex_inputs','alex_opportunities'].map(n=>box.sql.exec('SELECT MIN(expires) AS t FROM '+n).one().t||Infinity));}
export async function reserveAI(box){
 const ns=box.env.MESSENGER_TEST_INBOX;if(!ns)return false;
 const r=await ns.get(ns.idFromName('alex-ai-quota')).fetch('https://inbox/alex/quota',{method:'POST',body:'{}'});return r.ok&&(await r.json()).reserved===true;
}
export async function loadMemory(box,who){const row=box.sql.exec('SELECT sealed FROM alex_memory WHERE who=?',who).toArray()[0];if(!row)return {history:[],focus:[],shown:[]};try{return JSON.parse(await unseal(row.sealed,box.env.PILOT_TOKEN));}catch{return {history:[],focus:[],shown:[]};}}
export async function saveMemory(box,who,memory){const data=await seal(JSON.stringify(memory),box.env.PILOT_TOKEN);box.sql.exec('INSERT INTO alex_memory VALUES (?,?,?) ON CONFLICT(who) DO UPDATE SET sealed=excluded.sealed,expires=excluded.expires',who,data,Date.now()+policy.memory_idle_hours*3600000);}
export async function saveInput(box,key,text){const data=await seal(redact(text),box.env.PILOT_TOKEN);box.sql.exec('INSERT OR IGNORE INTO alex_inputs VALUES (?,?,?)',key,data,Date.now()+86400000);}
export async function approvedImage(product,verifier=verifyAssets,allowBanner=true){
 if(!product.foto||!product.foto_sha256)throw Error('NO_VERIFIED_IMAGE');
 const old=baseline.productos.find(p=>p.sku===product.sku);
 if(!product.presentation_photo&&product.banner&&allowBanner&&old&&product.promo===old.promo&&product.pvp===old.pvp&&product.stock===old.stock){try{await verifier(product);return product.banner;}catch{/* An unavailable banner never replaces the verified exact photo. */}}
 await verifier({...product,banner:null});return product.foto;
}
export async function resolveAlexMedia(result,source,memory,{verify=verifyAssets,deliveryScope='messenger',library=signatureLibrary,privateAssetReady,factoryAsset}={}){
 if(!['messenger','private_simulator'].includes(deliveryScope))throw Error('INVALID_MEDIA_SCOPE');
 if(['erase','handoff'].includes(result.action))return {image:null,images:[],deliveryScope};
 const explicit=result.media_requested===true||result.intent==='photo',variants=Array.isArray(result.variant_options)?result.variant_options:null;
 if(variants||explicit||deliveryScope==='private_simulator'){
  const focus=[...new Set([...(result.focus||[]),...(variants||[]).map(p=>p.sku)])];
  const requested=Array.isArray(result.images)&&result.images.length?result.images:result.image?[result.image]:explicit||deliveryScope==='private_simulator'?focus:[];
  const media=await collectAlexMedia({...result,focus,images:requested},source,memory,{verify,signatureLibrary:library,deliveryScope,privateAssetReady,factoryAsset});
  result.memory.shown=media.shown;result.memory.shown_media=media.shown_media;
  const images=media.images.map(image=>{
   const labels=(image.skus||[image.sku]).map(sku=>(variants||[]).find(p=>p.sku===sku)?.label||publicName(source.productos.find(p=>p.sku===sku)));
   return {...image,label:labels.join(' / ')};
  });
  return {image:images[0]?.url||null,images,deliveryScope};
 }
 const product=source.productos.find(p=>p.sku===result.image),already=(memory.shown||[]).includes(result.image);
 if(!product?.foto||already)return {image:null,images:[],deliveryScope};
 try{
  const url=await approvedImage(product,verify,quoteCurrent(source,product)),kind=url===product.banner?'approved_banner':'approved_photo';
  result.memory.shown=[...new Set([...(memory.shown||[]),product.sku])];
  return {image:url,images:[{sku:product.sku,skus:[product.sku],url,kind,label:publicName(product)}],deliveryScope};
 }catch{return {image:null,images:[],deliveryScope};}
}
export async function prepareAlex(box,row,deps={refreshCatalog:refreshAlexCatalog,verifyAssets}){
 const data=box.sql.exec('SELECT sealed FROM alex_inputs WHERE job=?',row.k).toArray()[0];if(!data)throw Error('ALEX_INPUT_EXPIRED');
 const input=await unseal(data.sealed,box.env.PILOT_TOKEN),memory=await loadMemory(box,row.who);
 let source;try{source=await (deps.refreshCatalog===refreshAlexCatalog?refreshAlexCatalog(baseline,fetch,Date.now(),{input,focus:memory.focus||[],sharedHub:box.env.LIVE_DATA==='true'}):deps.refreshCatalog(baseline));}catch{source={...baseline,source_error_code:'SOURCE_UNAVAILABLE',fuente_fecha:null,productos:baseline.productos.map(p=>({...p,stock:0}))};}
 const result=await generateAlex(input,source,memory,box.env,()=>reserveAI(box));
 if(['erase','handoff'].includes(result.action))cancelConversationReviews(box,row.who);
 if(!result.image&&result.focus.length===1&&result.facts?.some(k=>k.startsWith(result.focus[0]+'.'))&&!(memory.shown||[]).includes(result.focus[0]))result.image=result.focus[0];
 if(result.action==='erase'){
  box.sql.exec('DELETE FROM alex_memory WHERE who=?',row.who);box.sql.exec('DELETE FROM seller_handoffs WHERE who=?',row.who);box.sql.exec('DELETE FROM alex_opportunities WHERE who=?',row.who);
  box.sql.exec("DELETE FROM alex_inputs WHERE job IN (SELECT k FROM seller_jobs WHERE who=?)",row.who);
  box.sql.exec("UPDATE seller_jobs SET status='privacy_erased',sealed='',error='PRIVACY_REQUEST' WHERE who=? AND k<>? AND status IN ('queued','awaiting_review')",row.who,row.k);
  box.sql.exec("UPDATE seller_jobs SET sealed='' WHERE who=? AND status NOT IN ('queued','processing','sending')",row.who);
 }
 if(result.action==='interest'||result.action==='handoff'){
  const context={focus:result.memory.focus,stage:result.action==='interest'?'interes_pendiente':'derivacion_pendiente',budget:result.memory.budget,delivery:result.memory.delivery,sector:result.memory.sector,payment:result.memory.payment,history:result.memory.history};
  const encrypted=await seal(JSON.stringify(context),box.env.PILOT_TOKEN);box.sql.exec('INSERT INTO alex_opportunities VALUES (?,?,?) ON CONFLICT(who) DO UPDATE SET sealed=excluded.sealed,expires=excluded.expires',row.who,encrypted,Date.now()+7*86400000);
 }
 const messages=[{text:result.text,quick_replies:quickReplies(result)}];if(!messages[0].quick_replies.length)delete messages[0].quick_replies;
 const media=await resolveAlexMedia(result,source,memory,{verify:deps.verifyAssets,deliveryScope:'messenger'});
 for(const image of media.images){
  const p=source.productos.find(p=>p.sku===image.sku),title=image.skus.length>1?publicName(p)+' · '+image.label:publicName(p);
  messages.push({attachment:{type:'template',payload:{template_type:'generic',elements:[{title:title.slice(0,80),image_url:image.url,buttons:[{type:'web_url',title:'Ver ficha',url:p.url}]}]}}});
 }
 return {messages,result,source};
}
export async function alexFetch(path,req,box){
 const q=box.sql,now=Date.now();
 const asset=await signatureAssetFetch(path,req,box);if(asset)return asset;
 const review=await reviewFetch(path,req,box);if(review)return review;
 if(path==='/alex/quota/status'&&req.method==='GET'){
  if(box.name!=='alex-ai-quota')return json({error:'Quota scope'},409);
  const day=Math.floor(now/86400000),row=q.exec('SELECT reserved,calls FROM alex_usage WHERE day=?',day).toArray()[0];
  return json({reserved_neurons:row?.reserved||0,calls:row?.calls||0,remaining_calls:Math.max(0,Math.floor((policy.daily_neurons_reserved-(row?.reserved||0))/policy.neurons_reserved_per_call)),reset_at:new Date((day+1)*86400000).toISOString(),reserved_limit:policy.daily_neurons_reserved,estimation_only_not_provider_meter:true,paid_fallback:false});
 }
 if(path==='/alex/quota'&&req.method==='POST'){
  if(box.name!=='alex-ai-quota')return json({error:'Quota scope'},409);
  const day=Math.floor(now/86400000),row=q.exec('SELECT reserved,calls FROM alex_usage WHERE day=?',day).toArray()[0];
  if((row?.reserved||0)+policy.neurons_reserved_per_call>policy.daily_neurons_reserved)return json({reserved:false});
  q.exec('INSERT INTO alex_usage VALUES (?,?,1) ON CONFLICT(day) DO UPDATE SET reserved=reserved+excluded.reserved,calls=calls+1',day,policy.neurons_reserved_per_call);return json({reserved:true});
 }
 if(path==='/alex/status'&&req.method==='GET')return json({name:'Alex, tu asesor de CONECTATECH',generative:box.env.ALEX_ENABLED==='true',model:policy.model,free_only:box.env.FREE_TIER_VERIFIED==='true',memory_hours:policy.memory_idle_hours,opportunities:q.exec('SELECT COUNT(*) AS n FROM alex_opportunities').one().n,live_customers_enabled:false});
 if(path==='/alex/handoffs'&&req.method==='GET'){
  const rows=q.exec('SELECT who,sealed,expires FROM alex_opportunities ORDER BY rowid DESC LIMIT 20').toArray();const contexts=[];
  for(const row of rows){try{contexts.push({reference:row.who,context:JSON.parse(await unseal(row.sealed,box.env.PILOT_TOKEN)),expires_at:new Date(row.expires).toISOString()});}catch{}}
  return json({opportunities:contexts,private:true});
 }
 if(path==='/alex/chat'&&req.method==='POST'){
  // Operator demonstration namespaces never enter Graph transport.
  if(!box.name.startsWith('alex-demo-'))return json({error:'Demo only'},409);
  const b=await req.json();if(typeof b.message!=='string'||b.message.length>1000)return json({error:'Invalid message'},400);
  if(b.reset===true){q.exec('DELETE FROM alex_memory');q.exec('DELETE FROM alex_opportunities');}
  const memory=await loadMemory(box,'demo'),persona=personaForNamespace(box.name);
  const input=(persona?simulatorAction(b.quick_reply_payload,memory):null)||normalizeAlexAction(b.quick_reply_payload)||b.message;
  let source;try{source=await refreshAlexCatalog(baseline,fetch,Date.now(),{input,focus:memory.focus||[],sharedHub:box.env.LIVE_DATA==='true'});}catch{source={...baseline,source_error_code:'SOURCE_UNAVAILABLE',fuente_fecha:null,productos:baseline.productos.map(p=>({...p,stock:0}))};}
  if(persona)source=withPersona(source,persona);
  const result=await generateAlex(input,source,memory,b.catalog_only===true?{...box.env,AI:null}:box.env,()=>reserveAI(box));
  const attribution=persona?attributionFor(persona,result.action):null;
  if(attribution&&['interest','handoff'].includes(result.action)){
   const context={attribution,focus:result.memory.focus,budget:result.memory.budget,delivery:result.memory.delivery,payment:result.memory.payment,history:result.memory.history};
   const encrypted=await seal(JSON.stringify(context),box.env.PILOT_TOKEN);q.exec('INSERT INTO alex_opportunities VALUES (?,?,?) ON CONFLICT(who) DO UPDATE SET sealed=excluded.sealed,expires=excluded.expires','demo',encrypted,now+7*86400000);
  }
  if(!result.image&&result.focus.length===1&&result.facts?.some(k=>k.startsWith(result.focus[0]+'.'))&&!(memory.shown||[]).includes(result.focus[0]))result.image=result.focus[0];
  if(result.action==='erase'){q.exec('DELETE FROM alex_memory');q.exec('DELETE FROM alex_opportunities');}else await saveMemory(box,'demo',result.memory);
  const {image,images}=await resolveAlexMedia(result,source,memory,{deliveryScope:persona?'private_simulator':'messenger',privateAssetReady:persona?request=>privateSignatureReady(box,request):undefined,factoryAsset:persona?request=>factoryLibraryCandidate(box,request):undefined});
  const conversation=persona?simulatorConversation(result,source,{input,payload:b.quick_reply_payload,images}):{presentation:null,quick_replies:quickReplies(result)};
  if(result.action!=='erase')await saveMemory(box,'demo',result.memory);
  if(Number.isFinite(alexNext(box)))await box.state.storage.setAlarm(alexNext(box));
  return json({name:'Alex',collaborator:persona?{id:persona.id,commercial_name:persona.commercial_name,gender:persona.gender}:null,attribution,text:result.text,generative:result.generative,model:result.model||null,error_code:result.error_code||null,focus:result.focus,intent:result.intent,action:result.action,image,images,presentation:conversation.presentation,variant_options:result.variant_options,quick_replies:conversation.quick_replies,facts:result.facts||[],memory:{focus:result.memory.focus,recent_products:result.memory.recent_products||[],budget:result.memory.budget,sector:result.memory.sector,payment:result.memory.payment,bank:result.memory.bank||null,last_bank_mentioned:result.memory.last_bank_mentioned||null,months:result.memory.months||null,last_bank_months:result.memory.last_bank_months||null,rejected_banks:result.memory.rejected_banks||[],card_declined:result.memory.card_declined===true,payment_change_pending:result.memory.payment_change_pending===true,stage:result.memory.stage||null,purchase_deferred:result.memory.purchase_deferred===true,delivery:result.memory.delivery,turn_count:result.memory.turn_count||0,turns:result.memory.history?.length||0},presentation_version:source.presentation_version||null,presentation_state:source.presentation_state||'unavailable',presentation_error_code:source.presentation_error_code||null,presentation_ignored_unknown_count:source.presentation_ignored_unknown_count||0,source_fresh:fresh(source),source_kind:source.source_kind||null,source_sha256:source.source_sha256||null,source_published_at:source.feed_published_at||source.fuente_fecha,source_verified_at:source.fuente_fecha,inventory_cut_date:source.inventory_cut_date||null,inventory_updated_at:source.inventory_updated_at||null,inventory_commit:source.inventory_commit||null,shared_hub_status:source.shared_hub_status||null,source_error_code:source.source_error_code||null,response_mode:result.response_mode||(result.generative?'generative':'control'),quote_current:result.focus.every(s=>quoteCurrent(source,source.productos.find(p=>p.sku===s))),outbound_enabled:false});
 }
 return null;
}
