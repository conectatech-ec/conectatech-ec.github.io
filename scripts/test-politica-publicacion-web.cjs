'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),policy=require('./politica-publicacion-web.cjs');
const {prepare}=require('./aplicar-corte-comercial-593.cjs'),{validar}=require('./validar-exportacion-593.cjs');
const html=fs.readFileSync('index.html','utf8'),rx=/const products=(\[[\s\S]*?\]);\s*\n/;
const products=JSON.parse(html.match(rx)[1]),cut=JSON.parse(fs.readFileSync('datos-593/corte-comercial-publico-validado.json')),state=JSON.parse(fs.readFileSync('datos-593/estado-ultimo-corte.json'));
const clone=x=>JSON.parse(JSON.stringify(x));let checks=0;
const nextDay=new Date(cut.fecha_corte+'T00:00:00Z');nextDay.setUTCDate(nextDay.getUTCDate()+1);const nextCutDate=nextDay.toISOString().slice(0,10);
// Revisiones sintéticas completas: el recibo publicado no se reutiliza para otra fuente.
function withNextRevision(candidate,run){
 if(candidate.cobertura)candidate.cobertura.fuente_sha256=candidate.sha256_original;
 const generated=nextCutDate+'T17:00:00.000Z',received=nextCutDate+'T17:00:01.000Z';
 candidate.revision_fuente={version:1,anterior_sha256:state.origen_sha256,secuencia:(state.revision_fuente?.secuencia||0)+1,generado_en:generated,recibido_en:received,evidencia:'XLSX_CORE_CREATED_EQUALS_MODIFIED'};
 const previousNow=Date.now;
 try{Date.now=()=>Date.parse(received)+1000;return run();}finally{Date.now=previousNow;}
}
function test(name,fn){fn();checks++;console.log('OK '+name);}
test('marca futura, mayusculas y datos de marca quedan excluidos',()=>{for(const p of [{sku:'NEW001',name:'Memoria StErEn 512GB'},{sku:'NEW002',brand:'STEREN'},{sku:'NEW003',specs:{Marca:'Steren'}},{sku:'NEW004',marca:'STEREN'}])assert.equal(policy.excluded(p),true);assert.equal(policy.excluded({sku:'NEW005',name:'Memoria Sandisk'}),false)});
test('las seis referencias están bloqueadas aunque cambien el titulo',()=>{for(const sku of ['ENCH003','FLAS013','FLAS014','FLAS017','FLAS033','FOCO004'])assert.equal(policy.excluded({sku,name:'Otro título'}),true)});
test('catalogo y mapas públicos no contienen referencias retiradas',()=>{assert(products.every(p=>!policy.excluded(p)));for(const sku of ['ENCH003','FLAS013','FLAS014','FLAS017','FLAS033','FOCO004'])assert(!html.includes(sku))});
test('presentación pública omite Yantech sin alterar URL ni fuente privada',()=>{const input={name:'Soporte Yantech T7-01',searchTerms:'YAN Tech soporte',url:'https://conectatech-ec.github.io/productos/tarj004-yan-tech/',specs:{Marca:'YANTECH'}};const output=policy.publicValue(input);assert.equal(output.name,'Soporte T7-01');assert.equal(output.searchTerms,'soporte');assert.equal(output.specs.Marca,'');assert.equal(output.url,input.url);assert.equal(policy.publicText('6,35 mm / 1/4 de pulgada'),'6,35 mm / 1/4 de pulgada');assert.match(fs.readFileSync('importacion/reglas-sku.json','utf8'),/Yantech/);assert(!products.some(p=>/\b(?:Yantech|YAN[\s-]+TECH)\b/i.test(JSON.stringify(p))));});
test('recurso editorial público omite la denominación privada fuera de URLs estables',()=>{const raw=fs.readFileSync('assets/editorial-titulos-datos.js','utf8'),cfg=JSON.parse(raw.slice(raw.indexOf('=')+1).trim().replace(/;$/,''));assert.deepEqual(cfg,policy.publicValue(cfg));});
test('teléfonos 4G omiten red en presentación comercial y teléfonos 5G la conservan',()=>{
 const seo=JSON.parse(fs.readFileSync('seo-contenido.json')),editorial=JSON.parse(fs.readFileSync('importacion/editorial/publicados.json'));
 const four=/(^|[^A-Za-z0-9])(?:4G|LTE)(?![A-Za-z0-9])/i,five=/(^|[^A-Za-z0-9])5G(?![A-Za-z0-9])/i;
 for(const p of products.filter(p=>/^TELF\d+$/.test(p.sku))){
  const meta=seo[p.sku]||{},entry=editorial.productos?.[p.sku],title=entry?.mostrarTituloEnFicha?entry.titulo:(meta.nombre||p.name);
  for(const [field,value]of Object.entries({title,tituloSeo:meta.tituloSeo,descripcionSeo:meta.descripcionSeo,descripcion:meta.descripcion}))if(value)assert(!four.test(value),p.sku+' '+field+' expone 4G/LTE');
  if(five.test(JSON.stringify(p.specs||{})))assert(five.test(title),p.sku+' omite 5G acreditado');
 }
 for(const file of fs.readdirSync('importacion/contratos').filter(name=>/^TELF\d+\.json$/.test(name))){
  const c=JSON.parse(fs.readFileSync('importacion/contratos/'+file));
  assert(!four.test(c.titulo_comercial),c.sku+' contrato expone 4G/LTE en título');
  if(c.descripcion)assert(!four.test(c.descripcion),c.sku+' contrato expone 4G/LTE en descripción');
  if(five.test(JSON.stringify(c.especificaciones||[])))assert(five.test(c.titulo_comercial),c.sku+' contrato omite 5G acreditado');
 }
 assert.equal(policy.phoneCommercialText('TELF021','Redmi Note 15 Pro 4G 256 GB'),'Redmi Note 15 Pro 256 GB');
 assert.equal(policy.phoneCommercialText('TELF039','Redmi Note 17 Pro 5G 512 GB'),'Redmi Note 17 Pro 5G 512 GB');
 assert.equal(policy.phoneCommercialText('ROUT001','Router 4G LTE'),'Router 4G LTE');
 assert.equal(policy.phoneCommercialText('TELF038','4 GB RAM'),'4 GB RAM');
 const titles=require('../assets/editorial-titulos.js'),phone={sku:'TELF021',name:'Redmi Note 15 Pro 4G 256 GB | 16 GB RAM total'};
 assert.equal(titles.commercialName(phone),'Redmi Note 15 Pro 256 GB | 16 GB RAM total');
 assert(!four.test(titles.nameHTML(phone,'/productos/telf021/')),'tarjeta expone 4G/LTE en texto o tooltip');
 assert.equal(titles.commercialName({sku:'ROUT001',name:'Router 4G LTE'}),'Router 4G LTE');
});
test('cobertura completa distingue exclusión de pérdida de inventario',()=>{assert.equal(validar({products,inventoryState:state,cut}),true);assert.equal(products.length+Object.keys(cut.productos).filter(policy.deniedSku).length,state.sku_web)});
test('una ausencia de producto permitido sigue rechazándose',()=>assert.throws(()=>validar({products:products.slice(1),inventoryState:state,cut}),/Cobertura/));
test('precio de otro producto no puede cambiar',()=>{const p=clone(products);p[0].promo+=1;assert.throws(()=>validar({products:p,inventoryState:state,cut}),/Precio distinto/)});
test('stock de otro producto no puede cambiar',()=>{const p=clone(products);p[0].stock+=1;assert.throws(()=>validar({products:p,inventoryState:state,cut}),/Stock distinto/)});
test('reaplicar el corte conserva precios, stock y estado canónicos',()=>{const r=prepare(html,cut,state);assert.equal(r.changed.length,0);assert.deepEqual(r.summary,state);assert.deepEqual(JSON.parse(r.html.match(rx)[1]),products)});
test('corte posterior con recibo válido también valida cambios de inventario oculto',()=>{const c=clone(cut);c.sha256_original='a'.repeat(64);c.fecha_corte=nextCutDate;c.productos.FLAS013.stock++;c.verificacion={stock_cambiado:1,disponibilidad_cambiada:Number((cut.productos.FLAS013.stock>0)!==(c.productos.FLAS013.stock>0)),promo_cambiado:0,pvp_cambiado:0,precios_productos_cambiados:0};const r=withNextRevision(c,()=>prepare(html,c,state,cut));assert.equal(r.changed.length,1);assert.equal(r.summary.sku_web,cut.cantidad_sku_web);assert(!r.html.includes('FLAS013'));assert.deepEqual(JSON.parse(r.html.match(rx)[1]),products)});
test('exclusion no permite borrar referencias del corte conservado',()=>{const c=clone(cut);delete c.productos.FLAS013;c.cantidad_sku_web--;assert.throws(()=>prepare(html,c,state,cut),/omitir inventario conservado/)});
test('conteos comerciales incorrectos continúan rechazándose con recibo válido',()=>{const c=clone(cut);c.sha256_original='b'.repeat(64);c.fecha_corte=nextCutDate;c.verificacion.stock_cambiado=100;withNextRevision(c,()=>assert.throws(()=>prepare(html,c,state,cut),/Control incorrecto/))});
test('no se habilitan otros SHA intradía sin recibo',()=>{const c=clone(cut);c.sha256_original='c'.repeat(64);delete c.revision_fuente;assert.throws(()=>prepare(html,c,state,cut),/FALTA_RECIBO_ORDEN/)});
test('un recibo enlazado a otra base continúa rechazándose',()=>{const c=clone(cut);c.sha256_original='c'.repeat(64);c.revision_fuente={version:1,anterior_sha256:'d'.repeat(64)};assert.throws(()=>prepare(html,c,state,cut),/BASE_CAMBIO_REVALIDAR/)});
test('publicador de stock tampoco repone SKU excluidos',()=>{const s={fecha_corte:cut.fecha_corte,sha256:cut.sha256_original,cantidad_sku:Object.keys(cut.productos).length,stock_por_sku:Object.fromEntries(Object.entries(cut.productos).map(([k,v])=>[k,v.stock])),validacion_web:{sku_web_esperados:state.sku_web}};const r=require('./aplicar-corte-stock.cjs').planificar(html,s,state,cut);assert.deepEqual(JSON.parse(r.rendered.match(rx)[1]),products);assert.deepEqual(r.summary,state)});
test('fichas retiradas no contienen ofertas, compras ni JSONLD',()=>{const slugs=['ench003-enchufe-inteligente-steren','flas013-flash-memory-128gb-steren-usb-c-usb-a','flas014-flash-memory-256gb-steren-usb-c-usb-a','flas017-flash-memory-32gb-steren-32gb-usb-c-usb-a','flas033-flash-memory-64gb-steren-usb-c-usb-a','foco004-foco-inteligente-steren'];for(const slug of slugs){const s=fs.readFileSync('productos/'+slug+'/index.html','utf8');assert(s.includes('Producto retirado'));assert(s.includes('noindex'));assert(!/application\/ld\+json|wa\.me|PROMO|PVP|schema.org\/Offer/i.test(s));assert(!fs.readFileSync('sitemap.xml','utf8').includes('/productos/'+slug+'/'))}});
test('todos los feeds generados excluyen las seis referencias',()=>{for(const file of fs.readdirSync('exportaciones')){const s=fs.readFileSync('exportaciones/'+file,'utf8');for(const sku of ['ENCH003','FLAS013','FLAS014','FLAS017','FLAS033','FOCO004'])assert(!s.includes(sku),file+' '+sku)}});
test('presentacion publica firmada válida y sin productos retirados',()=>{const p=JSON.parse(fs.readFileSync('exportaciones/catalogo-ventas.json')).presentation;assert(require('./presentacion-publica-alex.cjs').validPresentation(p));assert(Object.keys(p.products).every(s=>!policy.deniedSku(s)))});
console.log(JSON.stringify({passed:checks,canonical_sku:state.sku_web,public_sku:products.length,source_unchanged:true}));

test('recomendaciones estáticas no exponen ninguna referencia retirada',()=>{for(const dir of fs.readdirSync('productos')){const file='productos/'+dir+'/index.html';if(fs.existsSync(file)){const s=fs.readFileSync(file,'utf8');for(const sku of ['ENCH003','FLAS013','FLAS014','FLAS017','FLAS033','FOCO004'])assert(!s.includes(sku),file+' '+sku)}}});
test('renderer filtra relacionados sin modificar la fuente editorial',()=>{const seo=JSON.parse(fs.readFileSync('seo-contenido.json'));const p=products.find(p=>p.sku==='FLAS003')||cut.retenciones?.FLAS003?.ficha,c=seo.FLAS003,before=JSON.stringify(c);const result=require('./ficha-comercial.cjs')(p,c,'https://conectatech-ec.github.io/productos/flas003-flash-memory-64gb-2-0-kingston-tipo-llavero/');assert(!/flas013|Flash Memory 128GB Steren/i.test(result));assert.equal(JSON.stringify(c),before)});
