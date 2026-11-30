'use strict';
const assert=require('assert/strict');
const fs=require('fs');
const {sugerencias,inyectar}=require('./venta-cruzada.cjs');
const html=fs.readFileSync('index.html','utf8');
const match=html.match(/const products=(\[[\s\S]*?\]);\s*\n/);
assert(match,'Catálogo publicado no encontrado');
const products=JSON.parse(match[1]);
const slugs=JSON.parse(fs.readFileSync('seo-pages.json','utf8'));
const bySku=new Map(products.map(p=>[p.sku,p]));
let phones=0, recommendations=0;
for(const phone of products){
 const items=sugerencias(phone,products,slugs);
 if(items.length)phones++;
 assert(items.length<=4,'Máximo 4 accesorios por teléfono');
 for(const item of items){
  recommendations++;
  const p=bySku.get(item.sku);
  assert(p,'SKU inexistente '+item.sku);
  assert(p.stock>0,'Stock no disponible '+item.sku);
  assert.equal(item.promo,p.promo,'Precio contado ajeno a 593');
  assert.equal(item.pvp,p.pvp,'PVP ajeno a 593');
  assert(item.href.startsWith('/productos/'),'URL inválida');
  assert(item.warning&&item.warning.toLowerCase().includes('confirmar'),'Advertencia ausente');
 }
 if(!(phone.stock>0))assert.equal(items.length,0,'Teléfono agotado con recomendación');
}
// El stock real cambia con cada corte 593; los casos de renderizado no dependen de él.
const fixturePhone={sku:'TELF011',name:'TELEFONO SAMSUNG GALAXY A17 DE PRUEBA',stock:1,promo:150.90,pvp:188.63};
const fixtureAccessories=[
 {sku:'MICA006',name:'Mica de prueba',stock:2,promo:5.90,pvp:7.38},
 {sku:'ESTU050',name:'Estuche de prueba',stock:3,promo:9.90,pvp:12.38},
 {sku:'CARG037',name:'Cargador con cable de prueba',stock:1,promo:15.90,pvp:19.88},
 {sku:'CARG053',name:'Cargador de prueba',stock:1,promo:12.90,pvp:16.13},
 {sku:'CABL025',name:'Cable de prueba',stock:4,promo:6.90,pvp:8.63}
];
const fixtureProducts=[fixturePhone,...fixtureAccessories];
const fixtureSlugs=Object.fromEntries(fixtureAccessories.map(p=>[p.sku,'prueba-'+p.sku.toLowerCase()]));
const fixtureBefore=JSON.stringify({fixtureProducts,fixtureSlugs});
const fixtureHtml='<html><head></head><body><main><article><h1>Teléfono de prueba</h1></article></main></body></html>';
let controlledCases=0;
function available(phone,expected){
 const items=sugerencias(phone,fixtureProducts,fixtureSlugs);
 assert.deepEqual(items.map(p=>p.sku),expected,'Accesorios disponibles incorrectos');
 for(const item of items){
  const original=fixtureAccessories.find(p=>p.sku===item.sku);
  assert(original.stock>0,'Accesorio controlado agotado');
  assert.equal(item.promo,original.promo,'Cambió el contado controlado');
  assert.equal(item.pvp,original.pvp,'Cambió el PVP controlado');
  assert.equal(item.href,'/productos/'+fixtureSlugs[item.sku]+'/','URL controlada incorrecta');
  assert(item.warning&&item.warning.toLowerCase().includes('confirmar'),'Advertencia controlada ausente');
 }
 const preview=inyectar(fixtureHtml,phone,fixtureProducts,fixtureSlugs);
 assert(preview.includes('Completa tu compra'),'Falta módulo en ficha disponible');
 assert(preview.includes('data-ct-vc-action'),'Falta interacción de selección');
 assert.equal(inyectar(preview,phone,fixtureProducts,fixtureSlugs),preview,'Duplicó el módulo');
 controlledCases++;
}
function unavailable(phone,catalog,urls,label){
 assert.deepEqual(sugerencias(phone,catalog,urls),[],label);
 assert.equal(inyectar(fixtureHtml,phone,catalog,urls),fixtureHtml,label+' modificó la ficha');
 controlledCases++;
}
available(fixturePhone,['MICA006','ESTU050','CARG037']);
available({...fixturePhone,sku:'TELF-PRUEBA',name:'TELEFONO REDMI DE PRUEBA'},['MICA006','ESTU050','CARG053','CABL025']);
for(const stock of [0,-1])unavailable({...fixturePhone,stock},fixtureProducts,fixtureSlugs,'Teléfono controlado sin stock '+stock);
unavailable(fixturePhone,[fixturePhone],fixtureSlugs,'Sin accesorios en catálogo');
unavailable(fixturePhone,fixtureProducts.map(p=>({...p,stock:0})),fixtureSlugs,'Accesorios agotados');
unavailable(fixturePhone,fixtureProducts.map(p=>({...p,stock:-1})),fixtureSlugs,'Accesorios con stock negativo');
unavailable(fixturePhone,fixtureProducts.map(p=>({...p,promo:0})),fixtureSlugs,'Accesorios sin contado válido');
unavailable(fixturePhone,fixtureProducts.map(p=>({...p,pvp:0})),fixtureSlugs,'Accesorios sin PVP válido');
unavailable(fixturePhone,fixtureProducts,{},'Accesorios sin URL');
unavailable(fixturePhone,fixtureProducts,Object.fromEntries(fixtureAccessories.map(p=>[p.sku,'../invalida'])),'Accesorios con URL inválida');
unavailable(fixtureAccessories[1],fixtureProducts,fixtureSlugs,'Agregó venta cruzada a estuche');
assert.equal(JSON.stringify({fixtureProducts,fixtureSlugs}),fixtureBefore,'Modificó los datos controlados');
console.log(JSON.stringify({skuCatalogo:products.length,telefonos:phones,recomendaciones:recommendations,casosControlados:controlledCases,resultado:'OK'},null,2));

