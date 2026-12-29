/* CONECTATECH: motor compartido de disponibilidad v1. Derivado del motor validado.
 * Consume exclusivamente stock del catálogo validado; sin caducidad comercial automática. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CONECTATECH_AVAILABILITY=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const STATES=Object.freeze(["available","backorder","out_of_stock","review_required","unknown","discontinued"]);
const invariant=(ok,message)=>{if(!ok)throw Error(message);};
const validSKU=s=>typeof s==='string'&&/^[A-Z0-9_-]{3,40}$/.test(s);
// Excepciones de venta confirmadas por Dirección. Nunca sustituir el saldo de 593.
// TABL005 tiene recepción física pendiente de registro. TELF020 se ofrece por pedido.
function approvedBackorder(row){
 if(!Number.isInteger(row?.stock) || row.stock>=0 || row.stock< -10000)return false;
 return row.sku==='TELF001' || (row.sku==='TELF020' && row.stock===-3) || (row.sku==='TABL005' && row.stock===-1);
}
function stockStatus(row) {
  if (row.discontinued===true) { invariant(typeof row.evidence==='string' && row.evidence.trim(), 'Discontinued requires explicit evidence'); return 'discontinued'; }
  if (row.stock===null) return 'unknown';
  invariant(typeof row.stock==='number' && Number.isFinite(row.stock) && Math.abs(row.stock)<=1e9, 'Invalid stock');
  if(row.sku==='TABL005' && approvedBackorder(row))return 'available';
  return row.stock>0?'available':row.stock===0?'out_of_stock':approvedBackorder(row)?'backorder':'review_required';
}
function publicAvailability(item) {
  const status=item?.status || 'unknown';
  invariant(STATES.includes(status),'Unknown state');
  return {status,label:({available:'Disponible',backorder:'Disponible por pedido',out_of_stock:'Agotado',review_required:'No disponible',unknown:'Consultar disponibilidad',discontinued:'Descontinuado'})[status],
    message:({available:'Confirma existencias antes de acordar la entrega.',backorder:'Reposición en proceso; confirma la fecha de entrega.',out_of_stock:'Temporalmente agotado',review_required:'No disponible',unknown:'Consultar disponibilidad',discontinued:'Producto descontinuado'})[status],
    main_catalog:['available','backorder','unknown'].includes(status),commercial_eligible:['available','backorder'].includes(status),
    immediate_purchase:false,requires_stock_confirmation:true,replenishment:status==='out_of_stock'};
}
function whatsappURL(product, item) {
  invariant(validSKU(product.sku) && typeof product.name==='string','Product identity required');
  const status=publicAvailability(item).status;
  const message=status==='out_of_stock'?`Hola, quisiera consultar la reposición de ${product.name}, código ${product.sku}.`:
    `Hola, quisiera consultar la disponibilidad de ${product.name}, código ${product.sku}.`;
  return 'https://wa.me/593998576759?text='+encodeURIComponent(message);
}
function forProduct(product){try{return publicAvailability({status:stockStatus(product)});}catch{return publicAvailability();}}
return Object.freeze({STATES,approvedBackorder,stockStatus,publicAvailability,whatsappURL,forProduct});
});
