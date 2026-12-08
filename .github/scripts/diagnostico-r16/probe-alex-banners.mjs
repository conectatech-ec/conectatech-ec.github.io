// One-off READ-ONLY probe. Never deployed; no Worker, inventory, or Factory writes.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';

export const ORIGIN='https://conectatech-comercial-piloto.conectatech-ecu.workers.dev';
export const TARGETS=Object.freeze({
 TELF014:Object.freeze({promo_centavos:24990,pvp_centavos:31238,cut_date:'2026-12-07'}),
 TELF020:Object.freeze({promo_centavos:24590,pvp_centavos:30738,cut_date:'2026-12-07'})
});
export const PATHS=new Set(Object.keys(TARGETS).map(sku=>'/banners/'+sku));
const transportSHA='eeaa847164b5e1e40a177cadadda30fb542b1f8e3cb482b6dd47003641462b8a';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function requireSafe(value,code){if(!value)throw Error(code);}

// This guard sits below the original privateRequest, so even its report/complete
// capabilities cannot be used by this probe. No redirects or request body.
export function guardedFetch(fetcher){
 return async function(url,options={}){
  const u=new URL(url);
  requireSafe(u.origin===ORIGIN&&!u.username&&!u.password&&!u.search&&!u.hash&&PATHS.has(u.pathname),'PROBE_URL_DENIED');
  requireSafe(options.method==='GET'&&options.body===undefined&&options.redirect==='error','PROBE_METHOD_DENIED');
  const headers=new Headers(options.headers);
  requireSafe(/^Bearer .+$/.test(headers.get('Authorization')||''),'PROBE_AUTH_REQUIRED');
  requireSafe(!headers.has('Cookie'),'PROBE_COOKIE_DENIED');
  return fetcher(url,options);
 };
}

export async function loadOriginalTransport(path,{expectedSHA=transportSHA}={}){
 const raw=fs.readFileSync(path);
 requireSafe(digest(raw)===expectedSHA,'ORIGINAL_TRANSPORT_SHA_MISMATCH');
 const text=raw.toString('utf8');
 const needle="'/messenger/seller/status']);";
 requireSafe(text.split(needle).length===2,'ORIGINAL_TRANSPORT_SHAPE_MISMATCH');
 // Extend the read-only set IN MEMORY only. Original source on disk is intact.
 const adapted=text.replace(needle,"'/messenger/seller/status','/banners/TELF014','/banners/TELF020']);");
 const module=await import('data:text/javascript;base64,'+Buffer.from(adapted).toString('base64'));
 requireSafe(typeof module.privateRequest==='function','ORIGINAL_TRANSPORT_EXPORT_REQUIRED');
 return module.privateRequest;
}

export function verifyBanner(sku,status,html){
 const target=TARGETS[sku];requireSafe(target,'PROBE_SKU_DENIED');
 requireSafe(status===200,'BANNER_HTTP_'+Number(status));
 requireSafe(typeof html==='string'&&Buffer.byteLength(html)>0&&Buffer.byteLength(html)<=2_000_000,'BANNER_BODY_INVALID');
 requireSafe(/^<!doctype html>/i.test(html)&&html.includes('CONECTATECH · '+sku),'BANNER_IDENTITY_MISMATCH');
 const cash=html.match(/PROMO CONTADO \$(\d+\.\d{2})(?=<)/);
 const pvp=html.match(/PVP \$(\d+\.\d{2})(?=<)/);
 requireSafe(cash&&Math.round(Number(cash[1])*100)===target.promo_centavos,'BANNER_PROMO_MISMATCH');
 requireSafe(pvp&&Math.round(Number(pvp[1])*100)===target.pvp_centavos,'BANNER_PVP_MISMATCH');
 requireSafe(html.includes('Corte 593 confirmado: '+target.cut_date),'BANNER_CUT_MISMATCH');
 requireSafe(html.includes('<p>Disponibilidad referencial: Disponible, sujeto a confirmación</p>'),'BANNER_AVAILABILITY_MISMATCH');
 const visible=html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ');
 requireSafe(!/\b(?:stock|existencias|unidades|cantidad)\s*[:=]?\s*\d+/i.test(visible),'BANNER_PRIVATE_QUANTITY_EXPOSED');
 requireSafe(!/\b(?:costos?|margen|utilidad)\s*[:=$]?\s*\d+/i.test(visible),'BANNER_PRIVATE_COST_EXPOSED');
 requireSafe(!/(?:Bearer\s+\S+|PILOT_TOKEN|CLOUDFLARE_API_TOKEN|access_token\s*[:=])/i.test(html),'BANNER_CREDENTIAL_EXPOSED');
 const amounts=[...html.matchAll(/\$(\d+(?:\.\d{2})?)/g)].map(m=>Math.round(Number(m[1])*100));
 requireSafe(amounts.length===2&&amounts.every(x=>[target.promo_centavos,target.pvp_centavos].includes(x)),'BANNER_UNEXPECTED_PRICE');
 return {sku,http_status:status,html_sha256:digest(html),html_bytes:Buffer.byteLength(html),promo_centavos:target.promo_centavos,pvp_centavos:target.pvp_centavos,inventory_cut_date:target.cut_date,availability:'in_stock',quantity_exposed:false,quote_verified:true};
}

export async function probe({sku,request,token,fetcher=fetch}){
 requireSafe(Object.hasOwn(TARGETS,sku),'PROBE_SKU_DENIED');
 requireSafe(typeof token==='string'&&token.length>0,'PROBE_AUTH_REQUIRED');
 const response=await request({path:'/banners/'+sku,input:'',token,fetcher:guardedFetch(fetcher)});
 requireSafe(response&&response.status===200,'BANNER_HTTP_'+Number(response?.status||0));
 requireSafe(typeof response.bytes_b64==='string','BANNER_BODY_INVALID');
 const bytes=Buffer.from(response.bytes_b64,'base64');
 requireSafe(bytes.toString('base64')===response.bytes_b64,'BANNER_ENCODING_INVALID');
 const html=bytes.toString('utf8');
 requireSafe(!html.includes(token),'BANNER_CREDENTIAL_EXPOSED');
 return verifyBanner(sku,response.status,html);
}

async function main(){
 requireSafe(process.argv.length===4,'PROBE_ARGUMENTS_INVALID');
 const request=await loadOriginalTransport(process.argv[2]);
 const summary=await probe({sku:process.argv[3],request,token:process.env.PILOT_TOKEN});
 console.log(JSON.stringify({ok:true,at_utc:new Date().toISOString(),...summary,worker_writes:0,outbound_messages:0,Factory_invocations:0}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(error=>{const code=/^[A-Z0-9_]+$/.test(error?.message||'')?error.message:'ALEX_READ_ONLY_PROBE_FAILED';console.log(JSON.stringify({ok:false,error:code,private_values_recorded:false,worker_writes:0}));process.exitCode=1;});
}
