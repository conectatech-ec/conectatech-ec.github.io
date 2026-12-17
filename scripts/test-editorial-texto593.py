"""La edición de nombres sin fotos no admite fuentes falsas ni cifras nuevas."""
import json,re,copy
from pathlib import Path
from editorial_texto593 import validate
cfg=json.loads(Path('importacion/editorial/publicados.json').read_text());ps={p['sku']:p for p in json.loads(re.search(r'const products=(\[[\s\S]*?\]);\s*\n',Path('index.html').read_text())[1])};entries={s:e for s,e in cfg['productos'].items()if e.get('verificacionTexto593')};assert len(entries)>=50
# 593 mantiene la última ficha verificada de cada identidad retenida fuera de la web.
cut=json.loads(Path('datos-593/corte-comercial-publico-validado.json').read_text())
held=cut.get('retenciones',{})
assert sorted(held)==cut.get('cobertura',{}).get('retenidos',[])
for sku,row in held.items():
 assert sku not in ps and sku not in cut['productos']
 assert row['ficha']['sku']==sku and not {'stock','pvp','promo'}.intersection(row['ficha'])
 ps[sku]=row['ficha']
for s,e in entries.items():assert validate(s,e,ps[s])
s,e=next(iter(entries.items()));mutations=[lambda x:x.update(titulo=x['titulo']+' 987654W'),lambda x:x.update(nombre593='Nombre cambiado'),lambda x:x.update(modelo='MODELO-INVENTADO'),lambda x:x.update(fuentes=['fuente no declarada']),lambda x:x['verificacionTexto593'].update(sha256Snapshot='0'*64),lambda x:x['verificacionTexto593'].update(sinAtributosAdicionales=False),lambda x:x['verificacionTexto593'].update(sha256Identidad='0'*64)]
for change in mutations:
 sample=copy.deepcopy(e);change(sample)
 try:validate(s,sample,ps[s])
 except AssertionError:pass
 else:raise AssertionError('Se aceptó evidencia alterada')
print(f'Nombre593:{len(entries)} entradas comprobadas;7 alteraciones de evidencia/cifras/modelos rechazadas.')
from editorial_referencia_propia import validate as validate_reference
refs={s:e for s,e in cfg['productos'].items()if e.get('verificacionReferenciaPropia')}
for s,e in refs.items():
 assert validate_reference(s,e,ps[s])
 # El historial de identidad no impide una portada posterior de otra sesión;
 # su aprobación/SHA corresponde a los controles fotográficos del compilador.
 future=dict(ps[s],imageUrl='/portada-posterior-controlada-por-modulo-fotografico.webp')
 assert validate_reference(s,e,future)
 for mutate in [lambda x:x.update(titulo=x['titulo']+' Bluetooth'),lambda x:x['evidenciaAtributos']['atributos'].update(Conexion='Inventada'),lambda x:x.update(marca='FABRICANTE-NO-VERIFICADO'),lambda x:x.update(foto='/imagen-no-aprobada.webp'),lambda x:x['verificacionReferenciaPropia'].update(noApruebaFotografiaComercial=False)]:
  sample=copy.deepcopy(e);mutate(sample)
  try:validate_reference(s,sample,ps[s])
  except AssertionError:pass
  else:raise AssertionError('La referencia propia aceptó un atributo o portada no verificados:'+s)
if refs:print(f'Referencias propias:{len(refs)} identidades;atributos,marca yportada no acreditados rechazados.')

# Error real de código en nombres de Drive: exigir la asignación del propietario
# y rechazar otra foto, un nombre o bytes distintos y la ausencia de confirmación.
from editorial_referencia_propia import validate_source_assignment
for s,e in refs.items():
 row=json.loads(Path(e['verificacionReferenciaPropia']['evidencia']).read_text())['productos'][s]
 if not row.get('asignacionFotosConfirmadaPorPropietario'):continue
 src=row['fuentesPropias'][0];assert validate_source_assignment(s,src,row)
 for field,value in [('id','ID_NO_CONFIRMADO'),('nombre','TERM001_otro.jpg'),('sha256','0'*64)]:
  changed=dict(src);changed[field]=value
  try:validate_source_assignment(s,changed,row)
  except AssertionError:pass
  else:raise AssertionError('Se aceptó una foto sin asignación exacta:'+field)
 missing=copy.deepcopy(row);missing.pop('asignacionFotosConfirmadaPorPropietario')
 try:validate_source_assignment(s,src,missing)
 except AssertionError:pass
 else:raise AssertionError('Se aceptó el prefijo equivocado sin confirmación del propietario')
 print('Asignación de fotos:'+s+'; ID,nombre,SHA yconfirmación obligatorios comprobados.')
