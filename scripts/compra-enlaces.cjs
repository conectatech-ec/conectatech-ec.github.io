'use strict';
// Optional presentation hook only. Does not change catalog, price, stock or schema.
const policy=require('../politicas/enlaces.cjs');
module.exports=function compraEnlaces(html,product,{enabled=false,launchScope}={}){
  if(!enabled)return html;
  const list=launchScope?.allowedSkus;
  if(!html.includes('data-ct-checkout') && Number.isSafeInteger(product?.stock) && product.stock>0 &&
     Array.isArray(list) && list.includes(product.sku)){
    html=html.replace('<div class="note">Precios y disponibilidad sujetos a confirmación.</div>',
      '<div class="note">Precio de contado. Envío a Quito y valles cubiertos por $5. Revisa disponibilidad y total antes de confirmar.</div>');
    const link='<a data-ct-checkout class="cta" style="display:block;background:#075abd;color:white;text-align:center;padding:14px;border-radius:10px;text-decoration:none;font-weight:700;margin:14px 0" href="/compra/?sku='+encodeURIComponent(product.sku)+'">Comprar en la web</a>';
    const anchor=/<a\b[^>]*href="https:\/\/wa\.me\//;
    if(!anchor.test(html))throw Error('FICHA_SIN_ANCLA_DE_COMPRA');
    html=html.replace(anchor,match=>link+match);
  }
  return policy(html);
};
