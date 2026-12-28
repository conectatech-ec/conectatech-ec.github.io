'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const dir=__dirname,root=path.resolve(dir,'../..'),sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(dir,'config.js'),'utf8'),sandbox);
const cfg=sandbox.window.CONECTATECH_PRESENTACION,automatico={...cfg,tema:'automatico'},api=require('./temporadas.js');let count=0;
function check(label,actual,expected){assert.deepEqual(actual,expected,label);count++}
for(const [date,id] of [['2026-10-31','halloween'],['2026-11-01','black-month'],['2026-11-26','black-month'],['2026-11-27','black-month'],['2026-11-28','black-month'],['2026-11-29','navidad'],['2026-11-30','navidad'],['2026-12-01','navidad'],['2026-12-25','navidad'],['2026-12-26','ano-nuevo'],['2026-12-31','ano-nuevo'],['2027-01-01','ano-nuevo'],['2027-01-06','ano-nuevo'],['2027-01-07','identidad'],['2027-11-26','black-month'],['2027-11-29','navidad']])check('Calendario '+date,api.resolver(automatico,date).id,id);
check('Medianoche de Quito, antes',api.resolver(automatico,new Date('2026-11-01T04:59:59Z')).id,'halloween');
check('Medianoche de Quito, después',api.resolver(automatico,new Date('2026-11-01T05:00:00Z')).id,'black-month');
for(const [date,id] of [['2026-11-03','black-month'],['2026-11-30','navidad'],['2026-12-01','navidad'],['2027-11-03','black-month'],['2027-12-01','navidad']])check('Campaña noviembre y relevo automático '+date,api.resolver(automatico,date).id,id);
check('Inicio de Navidad en Quito, antes',api.resolver(automatico,new Date('2026-11-29T04:59:59Z')).id,'black-month');
check('Inicio de Navidad en Quito, después',api.resolver(automatico,new Date('2026-11-29T05:00:00Z')).id,'navidad');
check('Relevo de Navidad en Quito, antes',api.resolver(automatico,new Date('2026-12-26T04:59:59Z')).id,'navidad');
check('Relevo a Año Nuevo en Quito, después',api.resolver(automatico,new Date('2026-12-26T05:00:00Z')).id,'ano-nuevo');
check('Año Nuevo sin corte a medianoche',api.resolver(automatico,new Date('2027-01-01T05:00:00Z')).id,'ano-nuevo');
check('Fin de Año Nuevo en Quito, antes',api.resolver(automatico,new Date('2027-01-07T04:59:59Z')).id,'ano-nuevo');
check('Fin de Año Nuevo en Quito, después',api.resolver(automatico,new Date('2027-01-07T05:00:00Z')).id,'identidad');
check('Cambio manual',api.resolver({...cfg,tema:'navidad'},'2026-10-25').id,'navidad');
check('Valor inválido seguro',api.resolver(cfg,'2026-10-25','no-existe').id,'identidad');
const custom={...cfg,blackFridayAutomatico:false,calendario:[{desde:'12-15',hasta:'01-06',tema:'navidad'}]};
check('Temporada configurable entre años',api.resolver(custom,'2027-01-05').id,'navidad');
check('Fin de temporada entre años',api.resolver(custom,'2027-01-07').id,'identidad');
for(const name of ['config.js','temporadas.js','rotacion.js','comercial.js','portada.js'])new vm.Script(fs.readFileSync(path.join(dir,name),'utf8'),{filename:name});
const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),parse=s=>JSON.parse(s.match(/const products=(\[[\s\S]*?\]);\s*\n/)[1]),items=parse(index);
check('SKU seleccionados existentes y únicos',new Set(cfg.productosPortada).size,cfg.productosPortada.length);
for(const sku of cfg.productosPortada)check('SKU '+sku+' real',items.some(p=>p.sku===sku),true);
for(const file of ['estilos.css','config.js','temporadas.js','rotacion.js','comercial.js','portada.js'])check('Referencia única '+file,(index.match(new RegExp('/assets/presentacion-web/'+file.replace('.','\\.')+'\\?v=[^"\\s]+','g'))||[]).length,1);
let parent;
try{parent=cp.execFileSync('git',['show','HEAD^:index.html'],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024})}catch(_){throw Error('Se necesita al menos fetch-depth: 2 para comparar con el padre.')}
check('Objetos comerciales intactos frente al padre',parse(index),parse(parent));
const sinReferencias=s=>s.replace(/<link rel="stylesheet" href="\/assets\/presentacion-web\/estilos\.css\?v=[^"]+">\n/g,'').replace(/<script src="\/assets\/presentacion-web\/(?:config|temporadas|rotacion|comercial|portada)\.js\?v=[^"]+"><\/script>\n/g,'');
check('Índice sólo incorpora la capa de presentación',sinReferencias(index),sinReferencias(parent));
const changed=cp.execFileSync('git',['diff','--name-only','HEAD^','HEAD'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
check('Ámbito aislado y archivos de otros proyectos intactos',changed.filter(p=>!/^index\.html$|^assets\/presentacion-web\/|^revision\/presentacion-web-v2\/|^revision\/presentacion-web-v1\/(index|despues)\.html$|^\.github\/workflows\/presentacion-web\.yml$/.test(p)),[]);
const provenance=JSON.parse(fs.readFileSync(path.join(dir,'procedencia.json'),'utf8'));
for(const [name,ref] of [['encabezado-marca-aprobado.png',provenance.encabezado],['banner-regalos-original.png',provenance.banner]])check('Arte original sin cambios: '+name,crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,name))).digest('hex'),ref.sha256);
check('Licencia Sora incluida',fs.existsSync(path.join(dir,'fonts/OFL-Sora.txt')),true);
if(provenance.rotuloTransparente)check('Trazos originales transparentes intactos',crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,provenance.rotuloTransparente.archivo))).digest('hex'),provenance.rotuloTransparente.sha256);
console.log(count+' verificaciones de presentación, calendario e integridad correctas. Sin generación ni publicación de datos.');

require('./rotacion-pruebas.cjs');

require('./comercial-pruebas.cjs');
