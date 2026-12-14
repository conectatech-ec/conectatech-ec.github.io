'use strict';
const assert=require('assert'),fs=require('fs');
const claridad=require('./claridad-tecnica-comercial.cjs');
const policy=require('./politica-publicacion-web.cjs');
const staticHtml=require('./aplicar-claridad-tecnica-comercial.cjs');

assert.equal(claridad.texto('RGB y CCT, según empaque'),'RGB y CCT');
assert.equal(claridad.texto('USB-C, según empaque y puerto fotografiado'),'USB-C');
assert.equal(claridad.texto('Hasta 120 Hz según etiqueta del modelo'),'Hasta 120 Hz');
assert.equal(claridad.texto('40W, según inventario y empaque'),'40W');
assert.equal(claridad.texto('Velocidades nominales según empaque'),'Velocidades nominales');
assert.equal(claridad.texto('RGB indicada en empaque'),'RGB');
assert.equal(claridad.texto('ANC indicada en el empaque; no se anuncia IA'),'ANC');
assert.equal(claridad.texto('USB-C; el empaque indica que no incluye cable USB-C'),'USB-C; no incluye cable USB-C');
assert.equal(claridad.texto('Velocidades indicadas en el empaque; el rendimiento depende del equipo y la red.'),'El rendimiento depende del equipo y la red.');
assert.equal(claridad.texto('El empaque indica lectura de hasta 100 MB/s.'),'Lectura de hasta 100 MB/s.');
assert.equal(claridad.texto('Potencia nominal de 25W indicada en el empaque y conexión USB-C.'),'Potencia nominal de 25W y conexión USB-C.');
assert.equal(claridad.texto('Llamadas Bluetooth indicadas en la caja y correa de silicona.'),'Llamadas Bluetooth y correa de silicona.');
assert.equal(claridad.texto('Windows 10 o posterior; para macOS el empaque indica reformateo.'),'Windows 10 o posterior; para usarlo con macOS se requiere reformateo.');
assert.equal(claridad.texto('Batería típica de 8.340 mAh'),'Batería típica de 8.340 mAh');
assert.throws(()=>claridad.texto('Según el empaque: 15W'),/Muletilla de procedencia pendiente/);
assert.throws(()=>claridad.texto('15W de acuerdo con la etiqueta'),/Muletilla de procedencia pendiente/);

const sample=policy.publicValue({specs:{'Velocidades nominales según empaque':'10/100/1000 Mbps','Potencia máxima':'67W según etiqueta del fabricante'},fuente:'interna'});
assert.deepEqual(sample,{specs:{'Velocidades nominales':'10/100/1000 Mbps','Potencia máxima':'67W'},fuente:'interna'});
const internal=policy.publicPresentation({descripcion:'Carga USB-C según empaque',evidencia:'Dato leído según etiqueta del fabricante'});
assert.deepEqual(internal,{descripcion:'Carga USB-C',evidencia:'Dato leído según etiqueta del fabricante'});
const htmlSample='<meta name="description" content="Hasta 120 Hz según etiqueta"><p>USB-C, según empaque</p><script type="application/ld+json">{"description":"El empaque indica carga máxima de 67W."}</script>';
assert.equal(staticHtml.transformarHtml(htmlSample),'<meta name="description" content="Hasta 120 Hz"><p>USB-C</p><script type="application/ld+json">{"description":"Carga máxima de 67W."}</script>');
assert.equal(staticHtml.transformarHtml('<strong>Potencia:</strong> 15W según empaque'),'<strong>Potencia:</strong> 15W');

const html=fs.readFileSync('index.html','utf8');
const match=html.match(/const products=(\[[\s\S]*?\]);\s*\n/);assert(match);
const products=JSON.parse(match[1]);
for(const p of products){
 const publicProduct=policy.publicValue(p);
 assert.deepEqual(p,publicProduct,'Producto sin normalizar: '+p.sku);
 assert.equal(claridad.evasivas(JSON.stringify(p)).length,0,'Muletilla pública en '+p.sku);
}
console.log(JSON.stringify({estado:'OK',productos:products.length,coincidencias_publicas:0}));
