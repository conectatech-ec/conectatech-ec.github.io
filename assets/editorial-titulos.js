/* Presentación opcional: conserva los objetos de producto y sus datos originales. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CONECTATECH_TITULOS_PRO=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const config=()=>typeof window!=='undefined'?window.CONECTATECH_TITULOS_PRO_DATOS:null;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const phone4G=/(^|[^A-Za-z0-9])(?:4G|LTE)(?![A-Za-z0-9])/gi;
  const phone4GKey=/(^|[^A-Za-z0-9])(?:4G|LTE)(?![A-Za-z0-9])/i;
  const commercialName=p=>{const source=String(p?.name??'');return /^TELF\d+$/i.test(String(p?.sku||''))&&phone4GKey.test(source)?source.replace(phone4G,'$1').replace(/\s+([,.;:])/g,'$1').replace(/\s{2,}/g,' ').trim():source;};
  const specBrand=p=>(config()?.marcasOmitidasEnTitulosSubtitulos||[]).some(b=>norm(p.name).includes(norm(b)));
  const text=v=>esc(v).replace(/\b[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+\b/g,'<span class="ct-pro-token">$&</span>');
  function entry(p,c=config()){
    if(!c?.activo)return null;
    if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('titulos')==='original')return null;
    if((c.excluirPrefijos||[]).some(prefix=>p.sku.startsWith(prefix))&&!(c.faseFinalCelularesTablets?.autorizada===true&&c.faseFinalCelularesTablets.skus.includes(p.sku)))return null;
    const e=c.productos?.[p.sku];return e&&typeof e.titulo==='string'&&e.titulo.trim()&&typeof e.subtitulo==='string'?e:null;
  }
  return {entry,commercialName,verifiedDate(p){const e=entry(p),v=e?.publicacionVerificada||e?.publicacionAnterior,f=config()?.actualizacionesFicha?.[p.sku]?.publicacionVerificada;return [v,f].filter(x=>x?.estado==='VERIFICADO_HTTP_CHROMIUM'&&x.sha256Informe&&Number.isFinite(Date.parse(x.fecha))).map(x=>x.fecha).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||'';},conditionText(p){return config()?.actualizacionesFicha?.[p.sku]?.condicionTarjeta??entry(p)?.condicionTarjeta??'';},searchText(p){const e=entry(p);return e?[e.nombre593,e.titulo,e.subtitulo,e.marca,e.modelo,...(e.modelosBusquedaVerificados||[]),...(e.nombres593Anteriores||[])].join(' '):'';},
    nameHTML(p,href){const e=entry(p),name=commercialName(p);return e?`<a class="name product-link ct-pro-title" href="${esc(href)}" title="${esc(specBrand(p)?e.titulo:name)}">${text(e.titulo)}</a>${e.subtitulo.trim()?`<div class="ct-pro-subtitle">${text(e.subtitulo)}</div>`:''}`:name!==p.name?`<a class="name product-link" href="${esc(href)}">${text(name)}</a>`:null;}};
});
