'use strict';
// Orden expresa de Direccion General, 15/11/2026. Politica de exposicion,
// nunca bajas, stock cero, cambios de precios ni borrado del inventario 593.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
const SKUS=new Set(['ENCH003','FLAS013','FLAS014','FLAS017','FLAS033','FOCO004']);
const BRAND=/\bSTEREN\b/i;
// Orden permanente DG 07/12/2026: la identidad real se conserva en maestros
// privados, pero esta denominación no forma parte de ninguna salida comercial.
// Las URLs son identidades estables y se preservan expresamente.
const PRIVATE_PUBLIC_BRAND=/\b(?:YANTECH|YAN[\s-]+TECH)\b/gi;
const PRIVATE_PUBLIC_BRAND_KEY=/\b(?:YANTECH|YAN[\s-]+TECH)\b/i;
// Orden permanente DG 12/12/2026: 4G/LTE se conserva en identidad y ficha
// técnica, pero no se usa como descriptor comercial visible de teléfonos.
const PHONE_4G=/(^|[^A-Za-z0-9])(?:4G|LTE)(?![A-Za-z0-9])/gi;
const PHONE_4G_KEY=/(^|[^A-Za-z0-9])(?:4G|LTE)(?![A-Za-z0-9])/i;
const claridad=require('./claridad-tecnica-comercial.cjs');
function publicText(value){
 const source=String(value);
 const branded=PRIVATE_PUBLIC_BRAND_KEY.test(source)?source.replace(PRIVATE_PUBLIC_BRAND,'').replace(/\s+([,.;:])/g,'$1').replace(/([(/])\s+/g,'$1').replace(/\s{2,}/g,' ').trim():source;
 return claridad.texto(branded);
}
function phoneCommercialText(sku,value){
 const source=publicText(value??'');
 if(!/^TELF\d+$/i.test(String(sku||''))||!PHONE_4G_KEY.test(source))return source;
 return source.replace(PHONE_4G,'$1').replace(/\s+([,.;:])/g,'$1').replace(/\s{2,}/g,' ').trim();
}
function stableLocation(value,key=''){
 return typeof value==='string'&&(/^(?:https?:)?\/\//i.test(value)||value.startsWith('/')||/(?:url|ruta|pagina|archivo|informe)$/i.test(key));
}
function publicValue(value,key=''){
 if(typeof value==='string')return stableLocation(value,key)?value:publicText(value);
 if(Array.isArray(value))return value.map(v=>publicValue(v,key));
 if(value&&typeof value==='object'){
  const result={};
  for(const [rawKey,rawValue]of Object.entries(value)){
   if(PRIVATE_PUBLIC_BRAND_KEY.test(rawKey))continue;
   const publicKey=publicText(rawKey);if(!publicKey)continue;
   if(Object.hasOwn(result,publicKey))throw Error('La política pública produce una clave duplicada: '+publicKey);
   result[publicKey]=publicValue(rawValue,rawKey);
  }
  return result;
 }
 return value;
}
const PRESENTATION_FIELDS=new Set(['nombre','tituloSeo','descripcionSeo','descripcion','caracteristicas','contenidoVenta','compatibilidad','relacionados','beneficios','destacadosComerciales','categoriaEncabezado']);
function publicPresentation(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return publicValue(value);
 return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,PRESENTATION_FIELDS.has(key)?publicValue(entry,key):entry]));
}
function excluded(p,meta={}){
 if(typeof p==='string')p={sku:p};
 return SKUS.has(p?.sku)||[p?.brand,p?.marca,p?.name,p?.nombre,p?.specs?.Marca,meta?.brand,meta?.marca,meta?.caracteristicas?.Marca,meta?.nombre].some(v=>typeof v==='string'&&BRAND.test(v));
}
let metadata;
function sourceMetadata(){
 if(metadata)return metadata;
 metadata={};
 const seo=path.join(root,'seo-contenido.json');if(fs.existsSync(seo))Object.assign(metadata,JSON.parse(fs.readFileSync(seo,'utf8')));
 const file=path.join(root,'datos-593/inventario-publico.csv');
 if(fs.existsSync(file))for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){
  const match=/^"?([A-Z0-9_-]+)"?,/.exec(line);
  if(match&&BRAND.test(line))metadata[match[1]]={...metadata[match[1]],brand:'STEREN'};
 }
 return metadata;
}
function deniedSku(sku){return excluded({sku},sourceMetadata()[sku]);}
function visible(products){return products.filter(p=>!excluded(p,sourceMetadata()[p.sku])).map(p=>publicValue(p));}
function previousCut(prior,current){
 if(!prior?.origen_sha256)return null;
 if((current?.sha256_original||current?.sha256)===prior.origen_sha256)return current;
 const cp=require('child_process');
 // Git es el historico existente; no se crea otra copia maestra de inventario.
 for(const file of ['datos-593/corte-comercial-publico-validado.json','datos-593/corte-stock-validado.json']){
  const commits=cp.execFileSync('git',['log','--format=%H','--',file],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
  for(const commit of commits){let c;try{c=JSON.parse(cp.execFileSync('git',['show',commit+':'+file],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024}));}catch{continue;}
   if((c.sha256_original||c.sha256)===prior.origen_sha256)return c;
  }
 }
 throw Error('No se encontro el corte previo validado; conservar ultimo inventario');
}
function completeForValidation(products,source,baseline){
 const all=[...products],seen=new Set(all.map(p=>p.sku));
 const sourceRows=source.productos||source.stock_por_sku||{};
 const oldRows=baseline?.productos||baseline?.stock_por_sku||{};
 for(const sku of Object.keys(oldRows))if(deniedSku(sku)&&!Object.hasOwn(sourceRows,sku))throw Error('La exclusión web no permite omitir inventario conservado: '+sku);
 for(const sku of Object.keys(sourceRows))if(!seen.has(sku)&&deniedSku(sku)){
  const b=oldRows[sku];if(b===undefined)throw Error('Falta el corte previo para validar SKU excluido: '+sku);
  all.push({sku,stock:typeof b==='object'?b.stock:b,promo:typeof b==='object'?b.promo_centavos/100:undefined,pvp:typeof b==='object'?b.pvp_centavos/100:undefined});
 }
 return all;
}
const retired='<html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Producto retirado del catálogo | CONECTATECH</title></head><body><main><h1>Producto retirado del catálogo</h1><p>Esta referencia ya no está disponible en nuestra web.</p><a href="/">Volver al catálogo</a></main></body></html>\n';
function apply(){
 const web=path.join(root,'index.html'),rx=/const products=(\[[\s\S]*?\]);\s*\n/;
 let html=fs.readFileSync(web,'utf8');const m=html.match(rx);if(!m)throw Error('No se encontro catalogo para aplicar exclusion');
 const stateFile=path.join(root,'datos-593/estado-ultimo-corte.json');
 const state=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile,'utf8')):null;
 const held=new Set(state?.cobertura?.retenidos||[]);
 if(state?.cobertura&&(state.cobertura.fuente_sha256!==state.origen_sha256||held.size!==state.cobertura.cantidad_retenidos))throw Error('HELD_STATE_MISMATCH');
 const all=JSON.parse(m[1]),keep=visible(all).filter(p=>!held.has(p.sku)),pagesFile=path.join(root,'seo-pages.json');
 const pages=JSON.parse(fs.readFileSync(pagesFile,'utf8'));
 for(const [sku,slug]of Object.entries(pages))if(deniedSku(sku)||held.has(sku)){
  if(!/^[a-z0-9-]+$/.test(slug))throw Error('Ruta retirada invalida');
  const dir=path.join(root,'productos',slug);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'index.html'),retired);delete pages[sku];
 }
 html=html.replace(m[0],'const products='+JSON.stringify(keep)+';\n');
 for(const key of ['productFrames','seoPages']){
  const re=new RegExp('const '+key+'=(\\{[^\\n]*\\});\\s*\\n');const found=html.match(re);if(!found)continue;
  const data=JSON.parse(found[1]);for(const sku of Object.keys(data))if(deniedSku(sku)||held.has(sku))delete data[sku];
  html=html.replace(found[0],'const '+key+'='+JSON.stringify(data)+';\n');
 }
 if(html!==fs.readFileSync(web,'utf8'))fs.writeFileSync(web,html);
 const encoded=JSON.stringify(pages,null,2)+'\n';if(encoded!==fs.readFileSync(pagesFile,'utf8'))fs.writeFileSync(pagesFile,encoded);
 const keptSkus=new Set(keep.map(p=>p.sku));
 return {removed:all.filter(p=>!keptSkus.has(p.sku)).map(p=>p.sku),publicCount:keep.length};
}
module.exports={excluded,deniedSku,visible,publicText,publicValue,publicPresentation,phoneCommercialText,previousCut,completeForValidation,apply,retired};
if(require.main===module)console.log(JSON.stringify(apply()));
