// Read-only consumer of the original Factory registry. No Factory generation,
// public Drive ACL, inventory copy or automatic customer transport is created.
import {refreshAlexCatalog,alexBaseline,quoteCurrent} from './alex-catalog.mjs';
import {seal,unseal} from './messenger-control.mjs';
const NS='alex-private-signature',PREFIX='/alex/signature/library',MAX=2000000;
const SHA=/^[a-f0-9]{64}$/,SKU=/^[A-Z0-9_-]{3,40}$/;
const json=(x,s=200)=>Response.json(x,{status:s,headers:{'Cache-Control':'private, no-store'}});
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
const cents=n=>typeof n==='number'&&Number.isFinite(n)?Math.round(n*100):null;
export async function factorySyncKey(env){return digest(new TextEncoder().encode(env.PILOT_TOKEN+'\nCONECTATECH/alex/factory-read-consumer/v1'));}
export async function factorySyncAuthorized(req,env){
 const p=new URL(req.url).pathname;
 if(!env.PILOT_TOKEN||!(req.method==='GET'&&/^\/alex\/signature\/library\/(?:manifest|asset\/[A-Z0-9_-]{3,40}\/[a-f0-9]{64}\.png)$/.test(p)||req.method==='POST'&&/^\/alex\/signature\/library\/(?:manifest|upload\/[A-Z0-9_-]{3,40})$/.test(p)))return false;
 const got=req.headers.get('Authorization')||'',expected='Bearer '+await factorySyncKey(env);if(got.length!==expected.length)return false;let delta=0;for(let i=0;i<got.length;i++)delta|=got.charCodeAt(i)^expected.charCodeAt(i);return delta===0;
}
export function validFactoryManifest(m,now=Date.now()){
 if(m?.schema!=='conectatech.alex.factory-consumer.v1'||m.campaign!=='navidad'||m.original_registry_only!==true||m.approval_preserved!==true||m.automatic_customer_delivery!==false||!SHA.test(m.version||'')||!Array.isArray(m.products)||m.products.length>100)return false;
 const seen=Date.parse(m.observed_at),upstream=Date.parse(m.index_updated_at);
 if(!Number.isFinite(seen)||!Number.isFinite(upstream)||seen>now+60000||seen<now-86400000||upstream>seen+60000)return false;
 const ids=new Set();
 for(const p of m.products){
  if(!SKU.test(p.sku||'')||ids.has(p.sku)||!SHA.test(p.sha256||'')||!Number.isInteger(p.bytes_count)||p.bytes_count<25||p.bytes_count>MAX||p.variant!=='general'||p.native_approved!==true||!['verified','gift_unconfirmed'].includes(p.claims_status)||!Number.isSafeInteger(p.promo_cash_cents)||!Number.isSafeInteger(p.pvp_card_cents)||p.promo_cash_cents<=0||p.pvp_card_cents<p.promo_cash_cents||!/^20\d\d-\d\d-\d\d$/.test(p.printed_cut_date||'')||typeof p.identity!=='string'||p.identity.length>200)return false;
  ids.add(p.sku);
 }
 return true;
}
export function factoryBannerAllowed(m,p,source,product,now=Date.now()){
 return validFactoryManifest(m,now)&&p?.claims_status==='verified'&&p.native_approved===true&&product?.sku===p.sku&&quoteCurrent(source,product,now)&&product.price_verified===true&&product.stock>0&&product.disponible!==false&&(!product.central_availability||product.central_availability==='in_stock')&&!(product.blocked_reasons||[]).length&&cents(product.promo)===p.promo_cash_cents&&cents(product.pvp)===p.pvp_card_cents;
}
function init(box){box.sql.exec('CREATE TABLE IF NOT EXISTS alex_factory_registry (id TEXT PRIMARY KEY, sealed TEXT NOT NULL)');box.sql.exec('CREATE TABLE IF NOT EXISTS alex_factory_assets (sku TEXT PRIMARY KEY, sha TEXT NOT NULL, sealed BLOB NOT NULL, iv BLOB NOT NULL, bytes INTEGER NOT NULL)');}
async function manifest(box){const r=box.sql.exec("SELECT sealed FROM alex_factory_registry WHERE id='current'").toArray()[0];if(!r)return null;try{return JSON.parse(await unseal(r.sealed,box.env.PILOT_TOKEN));}catch{return null;}}
async function key(box){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode(box.env.PILOT_TOKEN+'\nCONECTATECH/alex/factory-assets/v1')),'AES-GCM',false,['encrypt','decrypt']);}
const aad=(sku,sha)=>new TextEncoder().encode('factory|'+sku+'|'+sha);
async function bounded(req,max){const reader=req.body?.getReader();if(!reader)throw Error();const chunks=[];let length=0;for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max){await reader.cancel();throw Error();}chunks.push(value);}const b=new Uint8Array(length);let i=0;for(const c of chunks){b.set(c,i);i+=c.length;}return b;}
export async function factoryLibraryFetch(path,req,box){
 if(!path.startsWith(PREFIX+'/'))return null;
 if(box.name!==NS)return json({error:'Private library scope required'},403);
 init(box);
 if(path===PREFIX+'/connection'&&req.method==='GET'){const m=await manifest(box);if(!m?.upstream?.index_id||!m?.upstream?.control_id)return json({error:'Original connection pending'},409);return json({schema:'conectatech.alex.factory-connection.v1',worker:'https://conectatech-comercial-piloto.conectatech-ecu.workers.dev',consumer_key:await factorySyncKey(box.env),index_id:m.upstream.index_id,control_id:m.upstream.control_id,scope:'Original SIGNATURE consumer only',paid_services:false});}
 if(path===PREFIX+'/manifest'&&req.method==='POST'){
  let m;try{m=JSON.parse(new TextDecoder().decode(await bounded(req,160000)));}catch{return json({error:'Invalid registry'},400);}
  if(!validFactoryManifest(m))return json({error:'Unverified or expired original registry'},409);
  const old=await manifest(box);if(old&&Date.parse(old.index_updated_at)>Date.parse(m.index_updated_at))return json({error:'Registry rollback rejected'},409);
  // Private snapshot only. The original Factory remains the approval authority.
  const data=await seal(JSON.stringify(m),box.env.PILOT_TOKEN);
  box.sql.exec("INSERT INTO alex_factory_registry VALUES ('current',?) ON CONFLICT(id) DO UPDATE SET sealed=excluded.sealed",data);
  for(const r of box.sql.exec('SELECT sku,sha FROM alex_factory_assets').toArray())if(!m.products.some(p=>p.sku===r.sku&&p.sha256===r.sha&&p.claims_status==='verified'))box.sql.exec('DELETE FROM alex_factory_assets WHERE sku=?',r.sku);
  return json({ok:true,registered:m.products.length,private:true,automatic_customer_delivery:false});
 }
 const m=await manifest(box);
 if(path===PREFIX+'/manifest'&&req.method==='GET'){
  if(!m)return json({error:'Factory connection pending'},404);
  const rows=box.sql.exec('SELECT sku,sha,bytes FROM alex_factory_assets').toArray();
  return json({...m,products:m.products.map(p=>({...p,ready:rows.some(r=>r.sku===p.sku&&r.sha===p.sha256&&r.bytes===p.bytes_count)}))});
 }
 const upload=new RegExp('^'+PREFIX+'/upload/([A-Z0-9_-]{3,40})$').exec(path),get=new RegExp('^'+PREFIX+'/asset/([A-Z0-9_-]{3,40})/([a-f0-9]{64})\\.png$').exec(path);
 const sku=upload?.[1]||get?.[1],p=m?.products?.find(p=>p.sku===sku);
 if(!m||!validFactoryManifest(m)||!p||p.claims_status!=='verified')return json({error:'Approved current banner unavailable'},404);
 if(upload&&req.method==='POST'){
  if(req.headers.get('content-type')!=='image/png')return json({error:'PNG required'},415);
  let b;try{b=await bounded(req,MAX);}catch{return json({error:'Image too large'},413);}
  if(b.length!==p.bytes_count||![137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n)||await digest(b)!==p.sha256)return json({error:'Exact approved PNG required'},409);
  const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(sku,p.sha256)},await key(box),b);
  box.sql.exec('INSERT INTO alex_factory_assets VALUES (?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET sha=excluded.sha,sealed=excluded.sealed,iv=excluded.iv,bytes=excluded.bytes',sku,p.sha256,cipher,iv.buffer,b.length);
  return json({ok:true,sku,private:true,exact_bytes_verified:true});
 }
 if(get&&['GET','HEAD'].includes(req.method)&&get[2]===p.sha256){
  let source;try{source=await refreshAlexCatalog(alexBaseline,fetch,Date.now(),{input:sku,focus:[sku],sharedHub:box.env.LIVE_DATA==='true'});}catch{return json({error:'Commercial data temporarily unavailable'},503);}
  const product=source.productos?.find(v=>v.sku===sku);if(!factoryBannerAllowed(m,p,source,product))return json({error:'Banner requires commercial revalidation'},409);
  const r=box.sql.exec('SELECT sha,sealed,iv,bytes FROM alex_factory_assets WHERE sku=?',sku).toArray()[0];if(!r||r.sha!==p.sha256||r.bytes!==p.bytes_count)return json({error:'Banner pending transfer'},404);
  if(req.method==='HEAD')return new Response(null,{headers:{'Content-Type':'image/png','Content-Length':String(r.bytes),'Cache-Control':'private, no-store','X-Alex-Asset-Scope':'assisted_sales'}});
  let b;try{b=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(r.iv),additionalData:aad(sku,r.sha)},await key(box),new Uint8Array(r.sealed));}catch{return json({error:'Banner temporarily unavailable'},503);}
  if(b.byteLength!==p.bytes_count||await digest(b)!==p.sha256)return json({error:'Banner temporarily unavailable'},503);
  return new Response(b,{headers:{'Content-Type':'image/png','Content-Length':String(b.byteLength),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Alex-Asset-Scope':'assisted_sales','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}});
 }
 return json({error:'Not found'},404);
}
export async function factoryLibraryCandidate(box,{source,product,deliveryScope,now=Date.now()}){
 if(deliveryScope!=='private_simulator'||!box.env.MESSENGER_TEST_INBOX)return null;
 try{const ns=box.env.MESSENGER_TEST_INBOX,r=await ns.get(ns.idFromName(NS)).fetch('https://inbox'+PREFIX+'/manifest');if(!r.ok)return null;const m=await r.json(),p=m.products?.find(v=>v.sku===product?.sku);if(!p?.ready||!factoryBannerAllowed(m,p,source,product,now))return null;
  return {url:'https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'+PREFIX+'/asset/'+p.sku+'/'+p.sha256+'.png',sha:p.sha256,kind:'approved_banner',signature_verified:true,private_scope:true,scope:'assisted_sales',manual_share_allowed:true,promotion_status:'verified',campaign:'NAVIDAD'};
 }catch{return null;}
}
