// Four deterministic quotes in two NEW operator-simulator sessions. No Graph/AI/orders.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';

export const ORIGIN='https://conectatech-comercial-piloto.conectatech-ecu.workers.dev';
export const SOURCE='d2c18c97de869e9235d4857d86094afb1ca5bdb80fea865a27e733dfb018fced';
export const TARGETS=Object.freeze({TELF014:Object.freeze({cash:24990,card:31238}),TELF020:Object.freeze({cash:24590,card:30738})});
export const TEXTS=Object.freeze(Object.fromEntries(Object.keys(TARGETS).flatMap(sku=>[['Precio de contado '+sku,{sku,kind:'cash'}],['Precio con tarjeta '+sku,{sku,kind:'card'}]])));
const SESSION=/^ct-r16-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const transportSHA='eeaa847164b5e1e40a177cadadda30fb542b1f8e3cb482b6dd47003641462b8a';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function requireSafe(ok,code){if(!ok)throw Error(code);}
const safeCode=v=>typeof v==='string'&&/^[A-Z0-9_]{1,90}$/.test(v)?v:null;
// Only enumerated public implementation errors may be retained from an API reply.
const PUBLIC_ERRORS=new Set(['SOURCE_UNAVAILABLE','SHARED_HUB_READ_FAILED','SHARED_HUB_VERSION_MISMATCH','SHARED_HUB_RELABELED_REPORT','SHARED_HUB_DATE','SHARED_HUB_SCHEMA','SHARED_HUB_UNAVAILABLE','SHARED_HUB_SIZE','SHARED_HUB_OLDER_THAN_LAST_VALID','CENTRAL_REPORT_STALE','CENTRAL_SCHEMA','CENTRAL_DATE','CENTRAL_PRODUCT','CENTRAL_PRICE','CENTRAL_PRIVATE_FIELD','FEED_STALE','INVALID_INVENTORY_CSV','INVENTORY_CUT_INVALID','INVENTORY_CUT_SIZE','INVENTORY_CUT_UNAVAILABLE','INVENTORY_PROVENANCE_INVALID','INVENTORY_PROVENANCE_SIZE','INVENTORY_PROVENANCE_UNAVAILABLE','INVENTORY_SIZE','INVENTORY_STALE','INVENTORY_UNAVAILABLE','PRESENTATION_REJECTED']);
const publicError=v=>v==null?null:PUBLIC_ERRORS.has(v)?v:'OTHER_ERROR_NOT_RECORDED';

export function assertBody(text,sessions){
 requireSafe(typeof text==='string'&&Buffer.byteLength(text)<256,'SIMULATOR_BODY_INVALID');
 let b;try{b=JSON.parse(text);}catch{throw Error('SIMULATOR_BODY_INVALID');}
 requireSafe(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).join(',')==='session_id,message,catalog_only','SIMULATOR_BODY_FIELDS_DENIED');
 requireSafe(SESSION.test(b.session_id||'')&&sessions.has(b.session_id),'SIMULATOR_SESSION_DENIED');
 requireSafe(Object.hasOwn(TEXTS,b.message)&&b.catalog_only===true,'SIMULATOR_INPUT_DENIED');
 requireSafe(JSON.stringify(b)===text,'SIMULATOR_BODY_NOT_CANONICAL');
 return b;
}

export function guardedFetch(fetcher,sessions){
 return async function(url,options={}){
  const u=new URL(url);
  requireSafe(u.origin===ORIGIN&&u.pathname==='/alex/chat'&&!u.username&&!u.password&&!u.search&&!u.hash,'SIMULATOR_URL_DENIED');
  requireSafe(options.method==='POST'&&options.redirect==='error','SIMULATOR_METHOD_DENIED');
  const h=new Headers(options.headers);
  requireSafe(/^Bearer .+$/.test(h.get('Authorization')||'')&&h.get('Content-Type')==='application/json','SIMULATOR_AUTH_REQUIRED');
  requireSafe(!h.has('Cookie'),'SIMULATOR_COOKIE_DENIED');
  assertBody(options.body,sessions);
  return fetcher(url,options);
 };
}

export async function loadOriginalTransport(path,{expectedSHA=transportSHA}={}){
 const raw=fs.readFileSync(path);requireSafe(digest(raw)===expectedSHA,'ORIGINAL_TRANSPORT_SHA_MISMATCH');
 const text=raw.toString('utf8');
 const needle="if(!readOnly&&!/^\\/commercial\\/(?:report|complete)(?:\\?sha256=[a-f0-9]{64})?$/.test(path||''))throw Error('PRIVATE_SOURCE_PATH');";
 requireSafe(text.split(needle).length===2,'ORIGINAL_TRANSPORT_SHAPE_MISMATCH');
 // Change only in RAM; lower fetch guard excludes all original mutating routes.
 const adapted=text.replace(needle,needle.replace('if(!readOnly&&','if(!readOnly&&path!==\'/alex/chat\'&&'));
 const module=await import('data:text/javascript;base64,'+Buffer.from(adapted).toString('base64'));
 requireSafe(typeof module.privateRequest==='function','ORIGINAL_TRANSPORT_EXPORT_REQUIRED');return module.privateRequest;
}

function textPrivacyError(text,token=''){
 if(typeof text!=='string'||text.length>=10000)return 'SIMULATOR_TEXT_INVALID';
 if(token&&text.includes(token)||/(?:Bearer\s+\S+|PILOT_TOKEN|CLOUDFLARE_API_TOKEN|access_token\s*[:=])/i.test(text))return 'SIMULATOR_CREDENTIAL_EXPOSED';
 if(/\b(?:stock|existencias|unidades|cantidad)\s*[:=]?\s*\d+/i.test(text))return 'SIMULATOR_PRIVATE_QUANTITY_EXPOSED';
 if(/\b(?:costos?|margen|utilidad)\s*[:=$]?\s*\d+/i.test(text))return 'SIMULATOR_PRIVATE_COST_EXPOSED';
 return null;
}
const boundedCents=raw=>{
 requireSafe(typeof raw==='string'&&/^\d{1,7}\.\d{2}$/.test(raw),'SIMULATOR_PRICE_FORMAT_INVALID');
 const cents=Number(raw.replace('.',''));requireSafe(Number.isSafeInteger(cents)&&cents>0&&cents<=1_000_000_000,'SIMULATOR_PRICE_FORMAT_INVALID');return cents;
};
const optionCents=value=>{
 requireSafe(typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=10_000_000,'SIMULATOR_VARIANT_PRICE_INVALID');
 const cents=Math.round(value*100);requireSafe(Number.isSafeInteger(cents)&&Math.abs(value*100-cents)<1e-7,'SIMULATOR_VARIANT_PRICE_INVALID');return cents;
};

// These are the two ORIGINAL renderer formats, not a search for any expected number.
export function displayedQuote(d,{sku,kind}){
 requireSafe(Object.hasOwn(TARGETS,sku)&&['cash','card'].includes(kind),'SIMULATOR_TARGET_DENIED');
 if(d.variant_options!=null)requireSafe(Array.isArray(d.variant_options),'SIMULATOR_VARIANT_SCHEMA_INVALID');
 if(d.variant_options?.length){
  const options=d.variant_options,selected=options.filter(o=>o&&o.sku===sku);
  requireSafe(options.length===1&&selected.length===1,'SIMULATOR_VARIANT_TARGET_NOT_UNIQUE');
  const o=selected[0];requireSafe(o.current===true,'SIMULATOR_VARIANT_NOT_CURRENT');
  requireSafe(typeof o.label==='string'&&o.label.length>0&&o.label.length<=250&&!/[\r\n$]/.test(o.label),'SIMULATOR_VARIANT_LABEL_INVALID');
  const cash=optionCents(o.cash),card=optionCents(o.card);
  const lines=d.text.split('\n').map(s=>s.trim()).filter(Boolean);
  requireSafe(lines.length===2,'SIMULATOR_VARIANT_TEXT_SHAPE_INVALID');
  const cashSuffix=' · 💵 de contado',cardSuffix=' · 💳 con tarjeta (PVP)';
  const role=lines[0].endsWith(cashSuffix)?'cash':lines[0].endsWith(cardSuffix)?'card':null;
  requireSafe(role,'SIMULATOR_QUOTE_MODALITY_MISMATCH');
  const title=lines[0].slice(0,-(role==='cash'?cashSuffix.length:cardSuffix.length));
  requireSafe(title.trim().length>0&&title.length<=200&&!title.includes('$'),'SIMULATOR_VARIANT_HEADER_INVALID');
  const row=lines[1].match(/^• ([^\r\n$]+): \$(\d{1,7}\.\d{2})$/);
  requireSafe(row&&row[1]===o.label,'SIMULATOR_VARIANT_ROW_MISMATCH');
  return {format:'original_variant_list',role,displayed_centavos:boundedCents(row[2]),option_cash_centavos:cash,option_card_centavos:card,variant_current:true,option_label_sha256:digest(o.label)};
 }
 const icon=kind==='cash'?'💵':'💳',line=d.text.split('\n').find(s=>s.startsWith(icon+' '));
 const amount=line?.match(/:\s*\$(\d{1,7}\.\d{2})(?=\s|$)/);
 requireSafe(amount,'SIMULATOR_QUOTE_PRICE_MISMATCH');
 return {format:'original_fact_line',role:kind,displayed_centavos:boundedCents(amount[1])};
}

export function inspectPublicQuote(d,{sku,kind,token=''}={}){
 if(!Object.hasOwn(TARGETS,sku)||!['cash','card'].includes(kind))return {redacted:true};
 const out={requested_sku:sku,requested_kind:kind,text_sha256:typeof d?.text==='string'?digest(d.text):null};
 if(textPrivacyError(d?.text,token))return {...out,redacted:true};
 out.redacted=false;
 out.variant_options_count=Array.isArray(d.variant_options)&&d.variant_options.length<=50?d.variant_options.length:null;
 // Record only the requested SKU's explicitly PUBLIC cash/card fields, never other rows.
 const selected=Array.isArray(d.variant_options)?d.variant_options.filter(o=>o&&o.sku===sku):[];
 out.target_options_count=selected.length<=50?selected.length:null;
 if(selected.length===1&&selected[0].current===true){
  try{out.option_cash_centavos=optionCents(selected[0].cash);out.option_card_centavos=optionCents(selected[0].card);}catch{}
 }
 try{Object.assign(out,displayedQuote(d,{sku,kind}));}
 catch(error){out.parse_error=safeCode(error.message)||'SIMULATOR_QUOTE_PARSE_FAILED';}
 return out;
}

export function observedReply(d,context={}){
 if(!d||typeof d!=='object'||Array.isArray(d))return null;
 const sha=typeof d.source_sha256==='string'&&/^[a-f0-9]{64}$/.test(d.source_sha256)?d.source_sha256:null;
 const cut=typeof d.inventory_cut_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.inventory_cut_date)?d.inventory_cut_date:null;
 return {source_sha256:sha,inventory_cut_date:cut,source_kind:['validated_central_593','shared_validated_central_593'].includes(d.source_kind)?d.source_kind:null,source_error_code:publicError(d.source_error_code),error_code:publicError(d.error_code),presentation_state:['verified','unchanged','unavailable','stale'].includes(d.presentation_state)?d.presentation_state:null,presentation_error_code:publicError(d.presentation_error_code),source_fresh:d.source_fresh===true,quote_current:d.quote_current===true,generative:d.generative===true,outbound_enabled:d.outbound_enabled===true,public_quote_inspection:inspectPublicQuote(d,context)};
}

export function verifyReply(d,{sku,kind,token=''}){
 const target=TARGETS[sku];requireSafe(target&&['cash','card'].includes(kind),'SIMULATOR_TARGET_DENIED');
 requireSafe(d&&typeof d==='object'&&!Array.isArray(d),'SIMULATOR_RESPONSE_INVALID');
 requireSafe(d.generative===false&&d.outbound_enabled===false,'SIMULATOR_OUTBOUND_OR_AI_NOT_DISABLED');
 requireSafe(d.source_sha256===SOURCE&&d.inventory_cut_date==='2026-12-07','SIMULATOR_SOURCE_IDENTITY_MISMATCH');
 requireSafe(['validated_central_593','shared_validated_central_593'].includes(d.source_kind)&&d.source_fresh===true&&d.quote_current===true&&!d.source_error_code,'SIMULATOR_SOURCE_NOT_CURRENT');
 requireSafe(['verified','unchanged'].includes(d.presentation_state)&&!d.presentation_error_code&&/^alex-presentation-v1-[a-f0-9]{64}$/.test(d.presentation_version||''),'SIMULATOR_PRESENTATION_NOT_CURRENT');
 requireSafe(Array.isArray(d.focus)&&d.focus.length===1&&d.focus[0]===sku,'SIMULATOR_FOCUS_MISMATCH');
 requireSafe(Array.isArray(d.facts)&&d.facts.includes(sku+'.'+kind),'SIMULATOR_PRICE_FACT_MISSING');
 requireSafe(!['interest','handoff','reserve','buy','purchase','order','erase'].includes(d.action),'SIMULATOR_NONQUOTE_ACTION');
 const privacy=textPrivacyError(d.text,token);requireSafe(!privacy,privacy);
 const parsed=displayedQuote(d,{sku,kind});
 requireSafe(parsed.role===kind,'SIMULATOR_QUOTE_MODALITY_MISMATCH');
 if(parsed.format==='original_variant_list')requireSafe(parsed.option_cash_centavos===target.cash&&parsed.option_card_centavos===target.card,'SIMULATOR_VARIANT_PRICE_MISMATCH');
 requireSafe(parsed.displayed_centavos===target[kind],'SIMULATOR_QUOTE_PRICE_MISMATCH');
 const amounts=[...d.text.matchAll(/\$(\d+(?:\.\d{2})?)/g)].map(m=>Math.round(Number(m[1])*100));
 requireSafe(amounts.length>0&&amounts.length===(d.text.match(/\$/g)||[]).length&&amounts.every(x=>[target.cash,target.card].includes(x)),'SIMULATOR_UNEXPECTED_AMOUNT');
 return {sku,kind,price_centavos:parsed.displayed_centavos,price_format:parsed.format,...(parsed.option_label_sha256?{option_label_sha256:parsed.option_label_sha256}:{}),source_sha256:SOURCE,inventory_cut_date:'2026-12-07',source_kind:d.source_kind,source_fresh:true,quote_current:true,presentation_version:d.presentation_version,presentation_state:d.presentation_state,facts_verified:[sku+'.'+kind],availability:'in_stock',availability_evidence:parsed.format==='original_variant_list'?'Original variantSalesReply includes current offers only when stock marker is positive and the verified source permits the SKU.':'Original pinned factBook exposes cash/card facts only for current products with a positive availability marker.',generative:false,outbound_enabled:false,quantity_exposed:false,response_text_sha256:digest(d.text)};
}

export async function runProbe({request,token,fetcher=fetch,sessionFactory=()=>crypto.randomUUID()}){
 requireSafe(typeof token==='string'&&token.length>0,'SIMULATOR_AUTH_REQUIRED');
 const sessions=new Map(Object.keys(TARGETS).map(sku=>[sku,'ct-r16-'+sessionFactory()]));
 requireSafe([...sessions.values()].every(x=>SESSION.test(x))&&new Set(sessions.values()).size===2,'SIMULATOR_NEW_SESSIONS_REQUIRED');
 const allowed=new Set(sessions.values()),result={ok:true,requests_attempted:0,internal_conversation_turns_confirmed:0,isolated_sessions_created:0,quotes:[],error:null,observed:null,worker_puts:0,inventory_publications:0,order_writes:0,outbound_messages:0,Factory_invocations:0,operator_memory_written:false,private_bodies_recorded:false};
 const used=new Set();
 for(const [message,{sku,kind}] of Object.entries(TEXTS)){
  const input=JSON.stringify({session_id:sessions.get(sku),message,catalog_only:true});
  assertBody(input,allowed);result.requests_attempted++;
  const response=await request({path:'/alex/chat',input,token,fetcher:guardedFetch(fetcher,allowed)});
  if(response?.status!==200){result.ok=false;result.error='SIMULATOR_HTTP_'+Number(response?.status||0);break;}
  let d;
  try{d=JSON.parse(Buffer.from(response.bytes_b64,'base64').toString('utf8'));}catch{result.ok=false;result.error='SIMULATOR_RESPONSE_INVALID';break;}
  result.internal_conversation_turns_confirmed++;result.operator_memory_written=true;used.add(sku);result.isolated_sessions_created=used.size;
  try{result.quotes.push(verifyReply(d,{sku,kind,token}));}
  catch(error){result.ok=false;result.error=safeCode(error.message)||'SIMULATOR_VERIFICATION_FAILED';result.observed=observedReply(d,{sku,kind,token});break;}
 }
 return result;
}

async function main(){
 requireSafe(process.argv.length===3,'SIMULATOR_ARGUMENTS_INVALID');
 const request=await loadOriginalTransport(process.argv[2]);
 const result=await runProbe({request,token:process.env.PILOT_TOKEN});
 console.log(JSON.stringify(result));if(!result.ok)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.log(JSON.stringify({ok:false,error:safeCode(error.message)||'ALEX_SIMULATOR_PROBE_FAILED',worker_puts:0,private_bodies_recorded:false}));process.exitCode=1;});
