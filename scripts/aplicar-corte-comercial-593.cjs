'use strict';
/* Aplica solamente stock, Promo Contado, PVP y fecha del ultimo Excel 593 validado.
 * NO publicar Excel/costos, NO regenerar nombres, imagenes, SKU o URLs.
 */
const fs=require('fs');
const INPUT='datos-593/corte-comercial-publico-validado.json';
const STATE='datos-593/estado-ultimo-corte.json';
const WEB='index.html';
const RX=/const products=(\[[\s\S]*?\]);\s*\n/;
// Revision expresa de Direccion General, 09/11/2026: exclusivamente este par de
// archivos y esta proyeccion comercial verificada. No habilita cortes intradia
// generales, no cambia la fecha ni omite cobertura, valores o controles de diff.
function revisionExpresa0911(cut,prior){
 if(cut.fecha_corte!=='2026-11-09'||prior?.fecha_corte!==cut.fecha_corte||
    prior.origen_sha256!=='9b977202fb8cd99ba904fa9cea8d66690903ba0547112c9cb066a5c44114fac3'||
    cut.sha256_original!=='e0b07f3af80ecf6302ea34b96bd69040236feedfb53fc73e4e4d9cb450556955')return false;
 const data=Object.keys(cut.productos||{}).sort().map(s=>[s,cut.productos[s].stock,cut.productos[s].promo_centavos,cut.productos[s].pvp_centavos]);
 return require('crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex')==='27628e3a5ba93c5eca07b68037c569166f51fb3709b6c718a8bf2224d37e163f';
}
// Revision puntual propuesta para la carga DG del16/11 a las16:46 Ecuador.
// Unicamente origen previo, origen nuevo, fecha y proyeccion completos exactos.
// La integracion de este cambio constituye la autorizacion de la revision;
// conserva cobertura, controles de diferencias, precios y exclusiones vigentes.
function revisionExpresa1611(cut,prior){
 if(cut.fecha_corte!=='2026-11-16'||prior?.fecha_corte!==cut.fecha_corte||
    prior.origen_sha256!=="2c061524b0468c7012bd456c2ac2cca388aacb48a34df854bebfba1aae0b56ff"||cut.sha256_original!=="e6f4770fedd8d06f50012a839023a9665148972f6998b79c7f7f0b9d13590bdc")return false;
 const data=Object.keys(cut.productos||{}).sort().map(s=>[s,cut.productos[s].stock,cut.productos[s].promo_centavos,cut.productos[s].pvp_centavos]);
 return require('crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex')==="dd44d1a6a1fb3eab937bdec2bcaa6daa7fc4e0dc184f952ec8adc3f9901e7f46";
}
// No historical price or quantity enters a held listing. Keep its public
// presentation only, so recovery never has to rebuild it from an ERP name.
function coverage(cut) {
 const holds=cut.retenciones||{}, keys=Object.keys(holds).sort(), c=cut.cobertura;
 if(!c&&!keys.length)return keys;
 const count=Object.keys(cut.productos).length;
 if(!c||count!==cut.cantidad_sku_web||!Number.isSafeInteger(c.filas)||c.version!==1||c.fuente_sha256!==cut.sha256_original||c.filas!==cut.cantidad_sku_original||
    c.validados!==count||c.cantidad_retenidos!==keys.length||c.universo_comercial!==count+keys.length||
    c.fuera_de_alcance!==c.filas-c.universo_comercial||c.fuera_de_alcance<0||
    c.estado!==(keys.length?'CON_RETENCIONES':'VALIDADO')||
    JSON.stringify(c.retenidos)!==JSON.stringify(keys))throw Error('HELD_COVERAGE_MISMATCH');
 for(const sku of keys){
   const item=holds[sku],p=item.ficha;
   if(!/^[A-Z0-9_-]{3,40}$/.test(sku)||Object.hasOwn(cut.productos,sku)||p?.sku!==sku||
      !Number.isSafeInteger(item.fila)||item.fila<1||!(/^[a-f0-9]{64}$/.test(item.identidad_verificada))||
      ['stock','promo','pvp'].some(k=>Object.hasOwn(p,k))||Object.hasOwn(cut.evidencia_checkout?.identity_signatures||{},sku))
     throw Error('HELD_ITEM_INVALID');
 }
 return keys;
}
function isolate(items,cut,baseline,prior,policy) {
 if(prior?.cobertura&&!cut.cobertura)throw Error('HELD_COVERAGE_MISSING');
 if(baseline)for(const sku of Object.keys(baseline.productos||{})){
   if(policy.deniedSku(sku)&&!Object.hasOwn(cut.productos,sku))throw Error('La exclusión web no permite omitir inventario conservado: '+sku);
 }
 const held=coverage(cut), previous=baseline?.retenciones||{};
 if(prior?.origen_sha256===cut.sha256_original&&!require('util').isDeepStrictEqual(prior.cobertura,cut.cobertura))throw Error('HELD_STATE_MISMATCH');
 if(!held.length&&!Object.keys(previous).length&&!prior?.cobertura?.cantidad_retenidos)return items;
 const same=prior?.origen_sha256===cut.sha256_original;
 const old=same?cut:baseline;
 if(!old||old.sha256_original!==prior?.origen_sha256||
   !require('util').isDeepStrictEqual(prior.cobertura,old.cobertura))throw Error('HELD_BASE_MISMATCH');
 const last=coverage(old),present=new Map(items.map(p=>[p.sku,p]));
 if(present.size!==items.length)throw Error('HELD_DUPLICATE');
 const union=c=>[...Object.keys(c.productos),...Object.keys(c.retenciones||{})].sort();
 if(!require('util').isDeepStrictEqual(union(cut),union(old)))throw Error('HELD_UNIVERSE_MISMATCH');
 for(const sku of last){
   if(present.has(sku))throw Error('HELD_WEB_LEAK');
   if(!held.includes(sku)){
     if(policy.deniedSku(sku))throw Error('HELD_POLICY_CONFLICT');
     const template=old.retenciones[sku].ficha;
     if(policy.excluded(template))throw Error('HELD_POLICY_CONFLICT');
     present.set(sku,{...template,stock:null,promo:null,pvp:null});
   }
 }
 for(const sku of held){
   const oldItem=old.retenciones?.[sku]?.ficha||present.get(sku);
   if(!oldItem||policy.deniedSku(sku))throw Error('HELD_SOURCE_MISSING');
   const template={...oldItem};
   for(const key of ['stock','promo','pvp'])delete template[key];
   if(!require('util').isDeepStrictEqual(cut.retenciones[sku].ficha,template))throw Error('HELD_TEMPLATE_CHANGED');
   present.delete(sku);
 }
 return [...present.values()];
}

function prepare(html,cut,prior,baseline=null){
 if(!cut||!/^20\d{2}-\d{2}-\d{2}$/.test(cut.fecha_corte)||!/^[a-f0-9]{64}$/.test(cut.sha256_original))throw Error('Fuente o fecha invalida');
 if(prior?.fecha_corte>cut.fecha_corte)throw Error('Retroceso de fecha de inventario');
 const legacy=revisionExpresa0911(cut,prior)||revisionExpresa1611(cut,prior);
 const revision=legacy?null:require('./revisiones-comerciales-593.cjs').validar(cut,prior,baseline);
 const m=html.match(RX);if(!m)throw Error('No se encontro array de productos');
 const policy=require('./politica-publicacion-web.cjs');
 const original=JSON.parse(m[1]);
 const filtered=isolate(original,cut,baseline,prior,policy);
 const all=policy.completeForValidation(filtered,cut,baseline||(prior?.origen_sha256===cut.sha256_original?cut:null));
 const by=Object.keys(cut.productos||{});
 if(all.length!==cut.cantidad_sku_web||all.length!==by.length||all.length<1000)throw Error('Cobertura de SKU insuficiente');
 if(cut.cantidad_sku_original<cut.cantidad_sku_web||cut.cantidad_sku_original<1000)throw Error('Excel no completo');
 const seen=new Set(),before=new Map(),updated=[];
 for(const p of all){
  if(seen.has(p.sku))throw Error('Duplicado '+p.sku);
  seen.add(p.sku);
  const src=cut.productos[p.sku];
  if(!src)throw Error('Falta SKU: '+p.sku);
  const {stock,promo_centavos,pvp_centavos}=src;
  if(!Number.isInteger(stock)||stock< -10000||stock>1000000||
     !Number.isInteger(promo_centavos)||promo_centavos<0||
     !Number.isInteger(pvp_centavos)||pvp_centavos<0)throw Error('Valores invalidos '+p.sku);
  before.set(p.sku,p);
  updated.push({...p,stock,promo:promo_centavos/100,pvp:pvp_centavos/100});
 }
 require('./proteger-inventario-593.cjs').comprobar({before:all,after:updated,sourceSkus:by,sourceCount:cut.cantidad_sku_original});
 if(filtered!==original)require('./proteger-inventario-593.cjs').comprobar({
   before:original,after:updated,sourceSkus:by.concat(Object.keys(cut.retenciones||{})),sourceCount:cut.cantidad_sku_original});
 const diff=updated.filter(p=>p.stock!==before.get(p.sku).stock||
    Math.round(p.promo*100)!==Math.round(before.get(p.sku).promo*100)||
    Math.round(p.pvp*100)!==Math.round(before.get(p.sku).pvp*100));
 const changedStock=updated.filter(p=>p.stock!==before.get(p.sku).stock).length;
 const changedAvailability=updated.filter(p=>(p.stock>0)!==(before.get(p.sku).stock>0)).length;
 const changedPromo=updated.filter(p=>Math.round(p.promo*100)!==Math.round(before.get(p.sku).promo*100)).length;
 const changedPvp=updated.filter(p=>Math.round(p.pvp*100)!==Math.round(before.get(p.sku).pvp*100)).length;
 const changedPrice=updated.filter(p=>Math.round(p.promo*100)!==Math.round(before.get(p.sku).promo*100)||Math.round(p.pvp*100)!==Math.round(before.get(p.sku).pvp*100)).length;
 const sameSource=prior?.origen_sha256===cut.sha256_original&&prior?.fecha_corte===cut.fecha_corte;
 const stockOnly=prior?.tipo_corte==='stock'||prior?.precios_y_demas_atributos_intactos===true;
 if(sameSource&&!stockOnly&&prior?.referencia!==INPUT)throw Error('Modalidad del corte previo no verificada');
 const already=sameSource&&!stockOnly;
 if(already&&diff.length)throw Error('Corte ya aplicado pero hay diferencias en web; no revertir');
 if(!already){
  const v=cut.verificacion||{};
  for(const [k,n] of Object.entries({stock_cambiado:changedStock,disponibilidad_cambiada:changedAvailability,promo_cambiado:changedPromo,pvp_cambiado:changedPvp,precios_productos_cambiados:changedPrice})){
   const historical={stock_cambiado:'cambios_stock',disponibilidad_cambiada:'cambios_disponibilidad'}[k];
   const completingStock=sameSource&&stockOnly&&historical;
   if(completingStock&&n!==0)throw Error('Stock ya aplicado difiere del corte comercial');
   const checked=completingStock?prior[historical]:n;
   if(!Number.isSafeInteger(checked)||v[k]!==checked)throw Error('Control incorrecto '+k+': '+checked+' != '+v[k]);
  }
 }
 for(let i=0;i<all.length;i++){
  const a={...all[i]},b={...updated[i]};
  for(const k of ['stock','promo','pvp']){delete a[k];delete b[k];}
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Campo no comercial alterado '+all[i].sku);
 }
 const summary={
  tipo_corte:'comercial',fecha_corte:cut.fecha_corte,origen_sha256:cut.sha256_original,sku_fuente:cut.cantidad_sku_original,
  sku_web:updated.length,cambios_stock:sameSource?prior.cambios_stock:changedStock,
  cambios_disponibilidad:sameSource?prior.cambios_disponibilidad:changedAvailability,
  cambios_promo:already?prior.cambios_promo:changedPromo,
  cambios_pvp:already?prior.cambios_pvp:changedPvp,
  cambios_productos_precio:already?prior.cambios_productos_precio:changedPrice,
  con_stock:updated.filter(p=>p.stock>0).length,stock_cero:updated.filter(p=>p.stock===0).length,
  stock_negativo:updated.filter(p=>p.stock<0).length,fecha_precios:cut.fecha_corte,
  demas_atributos_intactos:true,referencia:'datos-593/corte-comercial-publico-validado.json'
 };
 if(revision)summary.revision_fuente=revision;
 if(cut.cobertura)summary.cobertura=cut.cobertura;
 if(!already)summary.sku_modificados_comerciales=diff.map(p=>p.sku).sort();
 else if(prior.sku_modificados_comerciales)summary.sku_modificados_comerciales=prior.sku_modificados_comerciales;
 return {summary,html:html.replace(m[0],'const products='+JSON.stringify(policy.visible(updated))+';\n'),changed:diff};
}
function run(){
 const cut=JSON.parse(fs.readFileSync(INPUT,'utf8'));
 const prior=fs.existsSync(STATE)?JSON.parse(fs.readFileSync(STATE,'utf8')):null;
 require('./revisiones-comerciales-593.cjs').comprobarHistorial(cut,prior);
 const previous=fs.readFileSync(WEB,'utf8');
 const result=prepare(previous,cut,prior,require('./politica-publicacion-web.cjs').previousCut(prior,cut));
 if(process.env.APLICAR_COMERCIAL_593==='SI'){
  if(previous!==result.html)fs.writeFileSync(WEB,result.html);
  fs.writeFileSync(STATE,JSON.stringify(result.summary,null,2)+'\n');
 }
 console.log(JSON.stringify({modo:process.env.APLICAR_COMERCIAL_593==='SI'?'APLICADO':'SIMULADO',...result.summary},null,2));
 return result;
}
module.exports={prepare,run,coverage};
if(require.main===module)run();
