'use strict';
const fs=require('fs'),crypto=require('node:crypto');
const {orderProducts}=require('./prioridad-comercial-meta.cjs');
// Algunos campos Graph devuelven FBID como números JSON. Conservar los enteros exactos.
const parseGraphData=s=>JSON.parse(s.replace(/("ordering_info"\s*:\s*\[)([\d,\s]*)(\])/g,(_,a,b,c)=>a+b.replace(/\d+/g,n=>JSON.stringify(n))+c));
const CATALOG='1036301566100990';
const FEED='https://conectatech-ec.github.io/exportaciones/meta-catalogo-piloto.csv';
const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const stable=x=>JSON.stringify(canonical(typeof x==='string'?JSON.parse(x):x));
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
const stock=x=>normal(x).replace(/_/g,' ');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
class Graph{
 constructor({token,version,transport=fetch,deletableProductSetIds=[],deletableProductItemIds=[]}){
  if(!token||!/^v\d+\.\d+$/.test(version||''))throw Error('Falta credencial o versión Graph');
  this.token=token;this.version=version;this.transport=transport;
  this.deletableProductSetIds=new Set(deletableProductSetIds.map(String));
  this.deletableProductItemIds=new Set(deletableProductItemIds.map(String));
 }
 async request(method,path,params={},file=null){
  if((!['GET','POST'].includes(method)&&!(method==='DELETE'&&(this.deletableProductSetIds.has(path)||this.deletableProductItemIds.has(path))&&/^\d+$/.test(path)))||!/^\d+(\/(product_sets|product_feeds|products|uploads))?$/.test(path))throw Error('Operación Meta fuera de alcance');
  const url=new URL('https://graph.facebook.com/'+this.version+'/'+path);
  const options={method,headers:{Authorization:'Bearer '+this.token},redirect:'error',signal:AbortSignal.timeout(30000)};
  if(method==='GET')for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
  else if(file){const body=new FormData();for(const [k,v] of Object.entries(params))body.set(k,String(v));body.set('file',new Blob([file.content],{type:'text/csv'}),file.name);options.body=body;}
  else options.body=new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k,v])=>[k,typeof v==='object'?JSON.stringify(v):String(v)])));
  let res,data;
  try{res=await this.transport(url,options);data=typeof res.text==='function'?parseGraphData(await res.text()):await res.json();}catch{throw Error('META_TRANSPORTE_O_RESPUESTA_INVALIDA');}
  if(!res.ok||data.error){
   const e=new Error('META_HTTP_'+res.status+'_CODIGO_'+(Number(data.error?.code)||'NO_DISPONIBLE'));
   const reason=String(data.error?.message||'').split(this.token).join('[OCULTO]').split(encodeURIComponent(this.token)).join('[OCULTO]').slice(0,500);
   e.meta={code:Number(data.error?.code)||null,subcode:Number(data.error?.error_subcode)||null,reason};throw e;
  }
  return data;
 }
 async list(path,fields){
  const rows=[];let after;const seen=new Set();
  for(let page=0;page<1000;page++){
   const r=await this.request('GET',path,{fields,limit:100,...(after?{after}:{})});
   if(!Array.isArray(r.data))throw Error('META_LISTA_INVALIDA');rows.push(...r.data);
   if(!r.paging?.next)return rows;
   after=r.paging.cursors?.after;if(!after||seen.has(after))throw Error('META_PAGINACION_INVALIDA');seen.add(after);
  }
  throw Error('META_LIMITE_PAGINACION');
 }
}
function reconcile(plan,existing){
 if(plan.catalog_id!==CATALOG)throw Error('Catálogo distinto del Maestro');
 return reconcileGroups(plan,existing);
}
function reconcileGroups(plan,existing){
 const used=new Set();
 return plan.groups.map(g=>{
  const names=[g.name,...(g.aliases||[])].map(normal);
  const matches=existing.filter(s=>s.retailer_id===g.retailer_id||names.includes(normal(s.name)));
  if(matches.length>1)throw Error('CONJUNTOS_DUPLICADOS_'+g.retailer_id);
  const found=matches[0];if(found&&used.has(found.id))throw Error('CONJUNTO_ASIGNADO_DOS_VECES');if(found)used.add(found.id);
  return {group:g,found,action:!found?(g.sku.length?'CREAR':'OMITIR_VACIO'):
   (stable(found.filter)!==stable(g.filter)||found.retailer_id!==g.retailer_id?'ACTUALIZAR':'SIN_CAMBIOS')};
 });
}
// update_only keeps old rows that are omitted from the commercial feed.
// Only withdraw an existing active ID. Never send a price or create an item here.
function heldIds(plan){
 const c=plan.cobertura;if(!c)return new Set();
 if(c.version!==1||c.fuente_sha256!==plan.fuente_sha256||!Array.isArray(c.retenidos)||
    !/^[a-f0-9]{64}$/.test(c.fuente_sha256)||c.retenidos.length!==c.cantidad_retenidos||
    c.retenidos.some(s=>!/^[A-Z0-9_-]{3,40}$/.test(s)))throw Error('META_COBERTURA_INVALIDA');
 const held=new Set(c.retenidos);
 if(held.size!==c.retenidos.length||plan.groups.some(g=>g.sku.some(s=>held.has(s)))||
    plan.exclusions?.some(p=>held.has(p.sku)))throw Error('META_RETENCION_INCOMPATIBLE');
 return held;
}
async function withhold({api,held,plan,catalogId,feed,uploads,poll,onCheckpoint,receipt,checkpoint}){
 if(!held.size)return null;
 const rows=await api.list(catalogId+'/products','id,retailer_id,custom_label_0,availability');
 const found=rows.filter(p=>held.has(p.retailer_id));
 if(new Set(found.map(p=>p.retailer_id)).size!==found.length)throw Error('META_SKU_DUPLICADO');
 if(found.some(p=>!['in stock','out of stock'].includes(stock(p.availability))))throw Error('META_RETENCION_ESTADO_DESCONOCIDO');
 const active=found.filter(p=>stock(p.availability)==='in stock').map(p=>p.retailer_id).sort();
 if(!active.length)return null;
 const content='id,availability\n'+active.map(s=>s+',out of stock\n').join('');
 const digest=crypto.createHash('sha256').update(plan.fuente_sha256+'\n'+content).digest('hex');
 const name='ct-'+digest+'.csv',prior=checkpoint?.retencion;
 let task=uploads.find(u=>String(u.filename||'').endsWith(name));
 if(!task&&checkpoint?.catalog_id===catalogId&&checkpoint.feed_id===feed.id&&prior?.digest===digest){
  task=uploads.find(u=>u.id===prior.id);
  if(!task)throw Error('META_RETENCION_RECIBO_PENDIENTE');
 }
 if(!task){
  if(uploads.some(u=>!u.end_time&&!u.error_count&&u.id!==receipt.upload_id))throw Error('META_IMPORTACION_PREVIA_EN_CURSO');
  task=await api.request('POST',feed.id+'/uploads',{update_only:true},{name,content});
 }
 if(!/^\d+$/.test(task?.id||''))throw Error('META_RETENCION_SIN_ID');
 const retencion={digest,id:task.id,fuente_sha256:plan.fuente_sha256,cantidad:active.length};
 onCheckpoint({...receipt,retencion});
 const done=await poll(task);
 if(!done?.end_time||done.error_count||done.num_invalid_items||done.num_persisted_items!==active.length)
  throw Error('META_RETENCION_NO_CONFIRMADA');
 return retencion;
}
function checkRemote(plan,remote){
 const held=heldIds(plan);
 for(const r of remote)if(held.has(r.retailer_id)&&stock(r.availability)!=='out of stock')throw Error('META_IMPORTACION_NO_COINCIDE_'+r.retailer_id);
 const by=new Map();for(const r of remote){if(by.has(r.retailer_id))throw Error('META_SKU_DUPLICADO');by.set(r.retailer_id,r);}
 const expected=new Map(plan.groups.flatMap(g=>g.sku.map(s=>[s,g.label])));
 for(const [sku,label] of expected){const r=by.get(sku);if(!r||r.custom_label_0!==label||stock(r.availability)!=='in stock')throw Error('META_IMPORTACION_NO_COINCIDE_'+sku);}
 for(const r of remote)if(String(r.custom_label_0||'').startsWith('ct-web:')&&stock(r.availability)==='in stock'&&!expected.has(r.retailer_id))throw Error('META_SKU_FUERA_DE_SELECCION_'+r.retailer_id);
 return true;
}
async function synchronize(options){
 if(options.plan?.catalog_id!==CATALOG)throw Error('Plan Meta inválido');
 return synchronizeCatalog({...options,target:{id:CATALOG,name:'CONECTATECH | Catálogo Maestro',selectFeed:async(api,feeds)=>{
  const candidates=feeds.filter(f=>f.schedule?.url===FEED);
  if(candidates.length!==1)throw Error('No se identificó una única fuente existente con la URL aprobada');
  return candidates[0];
 }}});
}
// Motor compartido; el adaptador secundario valida identidad, descendientes y credencial propios.
async function synchronizeCatalog({plan,csv,api,target,wait=pause,attempts=40,uploadAttempts=attempts,onProgress=()=>{},checkpoint=null,onCheckpoint=()=>{}}){
 const catalogId=target?.id;
 if(!/^\d+$/.test(catalogId||'')||!target.name||typeof target.selectFeed!=='function')throw Error('Destino Meta inválido');
 if(plan.catalog_id!==catalogId||!plan.groups.length||!plan.productos_meta)throw Error('Plan Meta inválido');
 const held=heldIds(plan);
 const catalog=await api.request('GET',catalogId,{fields:'id,name'});
 if(catalog.id!==catalogId||normal(catalog.name)!==normal(target.name))throw Error('Identidad del catálogo de destino no coincide');
 const feeds=await api.list(catalogId+'/product_feeds','id,name,schedule');
 const feed=await target.selectFeed(api,feeds);
 if(!/^\d+$/.test(feed?.id||''))throw Error('Fuente Meta sin ID');
 const operations=reconcileGroups(plan,await api.list(catalogId+'/product_sets','id,name,retailer_id,filter'));
 const digest=crypto.createHash('sha256').update(csv).digest('hex');
 const filename='ct-'+digest+'.csv';
 const uploads=await api.list(feed.id+'/uploads','id,filename,end_time,error_count,num_invalid_items,num_persisted_items');
 const poll=async current=>{
  if(current.end_time)return current;
  onProgress('META_IMPORTACION_EN_CURSO_ID_'+current.id);
  for(let i=0;i<uploadAttempts;i++){
   current=await api.request('GET',current.id,{fields:'id,end_time,error_count,num_invalid_items,num_persisted_items'});
   if(current.end_time)return current;
   if(i%2===0)onProgress('META_IMPORTACION_EN_CURSO_PERSISTIDOS_'+(current.num_persisted_items??0));
   await wait(30000);
  }
  return current;
 };
 const recorded=checkpoint?.catalog_id===catalogId&&checkpoint.feed_id===feed.id&&checkpoint.feed_sha256===digest;
 // A recovered item can make the CSV byte-identical to a pre-hold file.
 const restoring=plan.reintegrados?.length>0;
 let upload=uploads.find(u=>(!restoring||recorded&&checkpoint.upload_id===u.id)&&String(u.filename||'').endsWith(filename)&&!u.error_count&&!u.num_invalid_items)||
  (recorded?uploads.find(u=>u.id===checkpoint.upload_id):null);
 if(!upload){
  const pending=uploads.find(u=>!u.end_time&&!u.error_count);
  if(pending){const prior=await poll(pending);if(!prior.end_time)throw Error('META_IMPORTACION_PREVIA_EN_CURSO');}
  onProgress('IMPORTANDO_FEED_EXISTENTE');
  const submitted=await api.request('POST',feed.id+'/uploads',{update_only:true},{name:filename,content:csv});
  if(!/^\d+$/.test(submitted.id||''))throw Error('Respuesta de importación sin ID');
  upload={id:submitted.id};
 }
 const receipt={catalog_id:catalogId,feed_id:feed.id,feed_sha256:digest,upload_id:upload.id};
 if(recorded&&checkpoint.retencion?.fuente_sha256===plan.fuente_sha256)receipt.retencion=checkpoint.retencion;
 onCheckpoint(receipt);
 upload=await poll(upload);
 if(!upload?.end_time)throw Error('META_IMPORTACION_PENDIENTE');
 if(upload.error_count||upload.num_invalid_items||upload.num_persisted_items<plan.productos_meta)throw Error('META_IMPORTACION_CON_ERRORES_O_INCOMPLETA');
 const retencion=await withhold({api,held,plan,catalogId,feed,uploads,poll,onCheckpoint,receipt,checkpoint});
 // Verificar primero la importación y disponibilidad; no crear conjuntos sobre datos antiguos.
 let verified=false;
 for(let i=0;i<attempts;i++){
  try{checkRemote(plan,await api.list(catalogId+'/products','id,retailer_id,custom_label_0,availability'));verified=true;break;}
  catch(e){if(!/^META_(IMPORTACION_NO_COINCIDE|SKU_FUERA_DE_SELECCION)_/.test(e.message)||i===attempts-1)throw e;await wait(3000);}
 }
 if(!verified)throw Error('META_IMPORTACION_NO_VERIFICADA');
 const results=[];
 for(const op of operations){
  const {group:g,found,action}=op;if(action==='OMITIR_VACIO')continue;
  let id=found?.id;
  if(action==='CREAR'){
   const r=await api.request('POST',catalogId+'/product_sets',{name:g.name,filter:g.filter,retailer_id:g.retailer_id});id=r.id;
  }else if(action==='ACTUALIZAR')await api.request('POST',id,{filter:g.filter,retailer_id:g.retailer_id});
  if(!/^\d+$/.test(id||''))throw Error('CONJUNTO_SIN_ID');
  const readback=await api.request('GET',id,{fields:'id,filter,retailer_id'});
  if(stable(readback.filter)!==stable(g.filter)||readback.retailer_id!==g.retailer_id)throw Error('CONJUNTO_NO_COINCIDE_'+id);
  let matched=false,members=[];
  for(let i=0;i<attempts;i++){
   members=await api.list(id+'/products','id,retailer_id');
   if(stable(members.map(p=>p.retailer_id).sort())===stable(g.sku)){matched=true;break;}
   await wait(3000);
  }
  if(!matched)throw Error('PERTENENCIA_NO_VERIFICADA_'+id);
  let orden;
  try{orden=await orderProducts({api,id,group:g,members});}
  catch(e){orden={estado:'ORDEN_PRODUCTOS_PENDIENTE',destacados:g.featured_sku||[],...(e.meta?{meta:e.meta}:{}),codigo:e.message.startsWith('META_HTTP_')?e.message:'ORDEN_NO_CONFIRMADO'};}
  results.push({id,familia:g.family,accion:action,sku:g.sku.length,estado:'CONJUNTO_META_VERIFICADO',prioridad_solicitada:g.prioridad,orden});onProgress('CONJUNTO_META_VERIFICADO');
 }
 return {estado:'META_SINCRONIZADO',catalog_id:catalogId,fuente_sha256:plan.fuente_sha256,feed_sha256:digest,importacion_id:upload.id,
  ...(retencion?{retencion}:{}),conjuntos:results,colecciones_whatsapp_verificadas:false,
  orden_colecciones_whatsapp:'PENDIENTE_REORDENAR_EN_APLICACION',
  nota:'Importación y pertenencia comprobadas en Meta. Visibilidad y orden de colecciones en WhatsApp requieren evidencia de cliente.'};
}
async function main(){
 const plan=JSON.parse(fs.readFileSync('exportaciones/meta-conjuntos-web.json','utf8'));
 let receipt={estado:'PENDIENTE_AUTORIZACION_META',familias:plan.groups.filter(g=>g.sku.length).length,sku_clasificados:plan.groups.reduce((n,g)=>n+g.sku.length,0),colecciones_whatsapp_verificadas:false};
 if(!process.argv.includes('--plan')&&process.env.META_SYNC_ENABLED==='true'&&process.env.META_ACCESS_TOKEN&&process.env.META_GRAPH_VERSION){
  const cp='reportes/integracion-whatsapp/ultima-importacion.json';
  const checkpoint=fs.existsSync(cp)?JSON.parse(fs.readFileSync(cp,'utf8')):null;
  receipt=await synchronize({plan,checkpoint,onCheckpoint:c=>{fs.mkdirSync('work/auto-meta',{recursive:true});fs.writeFileSync('work/auto-meta/importacion.json',JSON.stringify(c,null,2)+'\n');},csv:fs.readFileSync('exportaciones/meta-catalogo-piloto.csv','utf8'),api:new Graph({token:process.env.META_ACCESS_TOKEN,version:process.env.META_GRAPH_VERSION}),onProgress:s=>console.log(s)});
 }
 fs.mkdirSync('work/auto-meta',{recursive:true});fs.writeFileSync('work/auto-meta/resultado.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'\nEstado de integración Meta: '+receipt.estado+'\nColecciones WhatsApp verificadas: no\n');
}
module.exports={Graph,reconcile,checkRemote,synchronize,synchronizeCatalog,parseGraphData};
if(require.main===module)main().catch(e=>{
 const code=/^META_HTTP_[0-9]+_CODIGO_[A-Z0-9_]+$/.test(e.message)?e.message:
  (e.message.match(/^(META_[A-Z_]+|CONJUNTO_[A-Z_]+|PERTENENCIA_NO_VERIFICADA|CONJUNTOS_DUPLICADOS)/)||['ERROR_DE_VALIDACION'])[0];
 const result={estado:'ERROR',codigo:code,...(e.meta?{meta:e.meta}:{}),detalle:'Sincronización no confirmada; no se acreditó visibilidad WhatsApp.'};
 fs.mkdirSync('work/auto-meta',{recursive:true});fs.writeFileSync('work/auto-meta/resultado.json',JSON.stringify(result,null,2)+'\n');
 console.error('ERROR_META: '+JSON.stringify(result));process.exitCode=1;
});

