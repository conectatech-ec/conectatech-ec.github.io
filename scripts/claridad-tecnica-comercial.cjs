'use strict';

// Política permanente DG 13/12/2026: la procedencia se conserva en los
// contratos y registros de evidencia, pero no se usa como muletilla en la
// presentación comercial. Esta capa sólo transforma copias destinadas a la
// web; nunca escribe sobre las fuentes técnicas.
const SOPORTE='(?:empaque|etiqueta|caja|embalaje|envoltorio)';
const PROVEEDOR='(?:descripci[oó]n|ficha|texto)\\s+(?:del|de(?:l)?\\s+)?proveedor';
const FUENTE='(?:'+SOPORTE+'|'+PROVEEDOR+')';

// Las expresiones vigentes aparecen como cláusulas finales. Limitar la
// transformación a ese lugar evita borrar un dato que pudiera venir después.
const CLAUSULA_FINAL=new RegExp('(?<=\\S)(?:\\s*,?\\s*)\\bseg[uú]n\\b(?=[^,.;]{0,180}\\b'+FUENTE+'\\b)[^,.;]{0,240}(?=$|[.;])','giu');
const ATRIBUCION=new RegExp('(?:\\s*,?\\s*)(?:indicado|indicada|indicados|indicadas|declarado|declarada|declarados|declaradas)\\s+en\\s+(?:(?:la\\s+)?(?:base comercial|inventario|tarjeta)\\s+y\\s+)?(?:el|la|su)?\\s*'+SOPORTE,'giu');
const FUENTE_INDICA=new RegExp('(^|[.;:]\\s+|["\u201c\u201d]\\s*)(?:(?:el|la)\\s+)?'+SOPORTE+'\\s+(?:indica|se[nñ]ala|declara)\\s+(?:que\\s+)?(\\S)','giu');

// Guarda más amplia para expresiones futuras: si no pueden resolverse como
// cláusula final segura, el publicador debe detenerse y pedir revisión.
const EVASIVA=new RegExp('(?:\\bseg[uú]n\\b|\\bde acuerdo con\\b|\\bconforme a\\b|\\bcomo\\s+(?:indica|se indica|figura)\\b|\\b(?:indicado|indicada|indicados|indicadas|declarado|declarada|declarados|declaradas)\\s+en\\b)[^,.;]{0,180}\\b'+FUENTE+'\\b|\\b'+FUENTE+'\\b[^,.;]{0,100}\\b(?:indica|se[nñ]ala|declara|describe)\\b','giu');

function normalizar(value){
 const source=String(value??'');
 if(!evasivas(source).length)return source;
 const result=source.replace(/\bpara macOS (?:el|la)?\s*(?:empaque|etiqueta|caja)\s+indica\s+reformateo/giu,'para usarlo con macOS se requiere reformateo').replace(/^velocidades\s+(?:indicadas|declaradas)\s+en\s+(?:el|la)?\s*(?:empaque|etiqueta|caja)\s*;\s*(\S)/iu,(_,letter)=>letter.toLocaleUpperCase('es-EC')).replace(CLAUSULA_FINAL,'').replace(ATRIBUCION,'').replace(FUENTE_INDICA,(_,prefix,letter)=>prefix+(prefix.trim()===';'?letter:letter.toLocaleUpperCase('es-EC'))).replace(/;\s*no se anuncia IA\b/giu,'').replace(/\s+([,.;:])/g,'$1').replace(/\(\s+/g,'(').replace(/\s{2,}/g,' ').trim();
 return result;
}

function evasivas(value){
 const source=String(value??'');
 EVASIVA.lastIndex=0;
 return [...source.matchAll(EVASIVA)].map(m=>m[0]);
}

function exigir(value,contexto='texto público'){
 const matches=evasivas(value);
 if(matches.length)throw Error('Muletilla de procedencia pendiente en '+contexto+': '+matches.join(' | '));
 return value;
}

function texto(value,contexto='texto público'){
 const result=normalizar(value);
 return exigir(result,contexto);
}

module.exports={normalizar,evasivas,exigir,texto};
