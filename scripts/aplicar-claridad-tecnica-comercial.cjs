'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const claridad=require('./claridad-tecnica-comercial.cjs');
const policy=require('./politica-publicacion-web.cjs');
const root=path.resolve(__dirname,'..');

function textoSeguro(value){
 if(!claridad.evasivas(value).length&&!/\bseg[uú]n\b[^,.;]{0,180}\b(?:empaque|etiqueta|caja|embalaje|envoltorio)\b/iu.test(value))return value;
 const leading=value.match(/^\s*/u)[0],trailing=value.match(/\s*$/u)[0];
 const core=value.slice(leading.length,value.length-trailing.length);
 return leading+claridad.texto(core)+trailing;
}

function transformarHtml(html,archivo='HTML público'){
 const pieces=html.split(/(<[^>]+>)/g).map(piece=>{
  if(!piece.startsWith('<'))return textoSeguro(piece);
  return piece.replace(/(\b(?:content|title|aria-label|alt)=")([^"]*)(")/giu,(_,start,value,end)=>start+textoSeguro(value)+end);
 });
 const result=pieces.join('');
 const pending=claridad.evasivas(result);
 if(pending.length)throw Error('Muletilla pendiente en '+archivo+': '+pending.slice(0,3).join(' | '));
 return result;
}

function aplicar(){
 const productRoot=path.join(root,'productos'),changed=[];
 for(const entry of fs.readdirSync(productRoot,{withFileTypes:true})){
  if(!entry.isDirectory())continue;
  const file=path.join(productRoot,entry.name,'index.html');if(!fs.existsSync(file))continue;
  const before=fs.readFileSync(file,'utf8');if(!claridad.evasivas(before).length)continue;
  const after=transformarHtml(before,path.relative(root,file));
  if(after!==before){fs.writeFileSync(file,after);changed.push(path.relative(root,file));}
 }
 const editorialFile=path.join(root,'assets/editorial-titulos-datos.js');
 const editorialRaw=fs.readFileSync(editorialFile,'utf8');
 const editorialCfg=JSON.parse(editorialRaw.slice(editorialRaw.indexOf('=')+1).trim().replace(/;$/,''));
 const editorialPublic='window.CONECTATECH_TITULOS_PRO_DATOS='+JSON.stringify(policy.publicValue(editorialCfg)).replaceAll('<','\\u003c')+';\n';
 const recursoEditorial=editorialPublic!==editorialRaw;
 if(recursoEditorial)fs.writeFileSync(editorialFile,editorialPublic);
 const digest=crypto.createHash('sha256').update(editorialPublic).digest('hex').slice(0,12);
 const indexFile=path.join(root,'index.html'),indexBefore=fs.readFileSync(indexFile,'utf8');
 const indexAfter=indexBefore.replace(/\/assets\/editorial-titulos-datos\.js(?:\?v=[a-f0-9]+)?/g,'/assets/editorial-titulos-datos.js?v='+digest);
 if(indexAfter!==indexBefore)fs.writeFileSync(indexFile,indexAfter);
 return {estado:'APLICADO',fichas:changed.length,recurso_editorial:recursoEditorial,archivos:changed};
}

module.exports={transformarHtml,aplicar};
if(require.main===module)console.log(JSON.stringify(aplicar()));
