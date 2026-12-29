# PR #396 — adopción comprobada del Store y restauración sin disparos

**Preparado y comprobado localmente. Sin instalación, consulta remota al Worker
ni permiso nuevo. WORK conserva la ejecución exclusiva.**

Se continúa desde el [recibo de metadatos de WORK](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-7605108549),
run `48679499929`. Namespace, Worker, clase y SQLite quedaron acreditados y había
una versión al 100%. Esa evidencia se reutiliza íntegra; no demuestra el runtime
que atendió el intento `48612697994`. No se modifica la estrategia de adopción,
que es write-only, ni se deduce su valor de GET deployments.

La [documentación citada por WORK](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)
describe hasta 300 segundos de adopción diferida por defecto. La comprobación
inmediata era una carencia demostrada del ejecutor. La propagación sigue siendo
una explicación compatible del 503 histórico, no una causa remota demostrada.

## Cambio mínimo en el mismo ejecutor

- Tras `settled(bundle/settings)`, se sondea el mismo GET autenticado del desafío
  durante **un máximo de 360 segundos**, con límite duro que también interrumpe
  lecturas bloqueadas. Máximo 20 intentos; pausas progresivas 2, 4, 8, 16 y hasta
  30 segundos. Si la versión correcta responde antes, se continúa inmediatamente.
- Cada intento usa nonce nuevo, HMAC y huella exacta. Se conserva la comparación
  completa de bundle/settings y la revisión remota antes y después del GET.
  HTTPS tiene aborto de 10 segundos y el proceso auxiliar un límite de 12.
- **Sólo** se reintenta el 503 JSON exacto `COMPRA_NO_HABILITADA` con Entry
  identificado y Store ausente: la respuesta permanente anterior conocida.
  Respuesta opaca, 401/403/404, protocolo incorrecto, huella distinta, firma
  inválida, nonce repetido o deriva detienen sin intentar el pedido.
- Tras acreditar Store sigue siendo obligatorio comprobar ausencia concluyente
  o reutilizar el recibo ya completado. Antes del POST hay otro desafío fresco,
  con máximo de 60 segundos para sus lecturas y **sin repetir toda la espera**.
  El sondeo nunca consume una oportunidad de pedido ni envía un POST.
- El transporte original ya devuelve identidades del PUT. Ahora se guardan sólo
  sus hashes y se vinculan a las comprobaciones de runtime. No se añaden GET de
  metadatos ni se publican IDs. Esa correlación no sustituye la huella del Store
  ni afirma que el DO haya declarado una versión del proveedor.

## Márgenes comprobados y recuperación

| Control | Límite o reserva |
| --- | --- |
| Antes de preparar/escribir | al menos 1.020 segundos (17 min) de ventana restante |
| Adopción progresiva | 360 segundos, límite duro, máximo 20 GET |
| Antes de consultar el estado | preservar 600 segundos para las fases siguientes |
| Segundo desafío | 60 segundos, un GET, sin espera de adopción |
| Antes del POST | preservar 480 segundos: 180 para prueba/verificación y 300 para recuperación |
| Job existente | máximo 35 min; plazo operativo de 29 min, dejando margen para cierre independiente y recibo |

Se exige el menor plazo entre la ventana aprobada y el límite operativo del job.
La ventana no se renueva ni se sustituye la fuente. Si el tiempo disponible no
alcanza, se detiene; no se fuerza la operación ni se consume otro pedido.

El temporizador sólo rodea lecturas y se retira **antes** de recuperar. No
interrumpe un PUT. Se mantienen el respaldo cifrado, la correspondencia exacta
de bundle/settings, el único intento de escritura y la recuperación específica
de los cuatro módulos ya aprobados. Una discrepancia conserva el fallo inicial
y la evidencia de recuperación; no habilita un rollback global ni otro PUT.

## Corrección del disparo por etiquetas conservadas

La restauración `7051fd…` conservó la etiqueta y arrancó `48679613821`; el guard
interno lo detuvo con 0/0/0. Ese recibo no reemplaza el acumulado real **3/0/3**.

La plantilla del job privado exige ahora, **antes de arrancar el runner**, el
prefijo explícito `[checkout-private-396] `, el `event.before` igual al padre
autorizado, primer intento y ausencia de `[skip ci]`. Las comprobaciones internas
del commit/padre, alcance, rama, entorno y revisión siguen presentes.

Además se entrega un mensaje de restauración exacto, sin etiquetas de ejecución:

```text
Restaurar job y wrapper protegidos PR396 [skip ci]
```

Está en `mensaje-restauracion.txt` y lo genera el mismo ejecutor con
`--restoration-message`, sin credenciales, API ni cambios de recibo. WORK debe
usarlo íntegro en el campo `message` de GitHub o con `git commit --file`, sin
copiar el título/mensaje del intento. `[skip ci]` evita los workflows de push
incluso cuando el archivo restaurado conserva un guard antiguo basado en
`contains`. Se restaura el árbol original byte a byte; no hace falta modificarlo.
Esto no suspende las ejecuciones programadas de Sincronización 593.

## Validación y entrega a WORK

**20 pruebas sintéticas nuevas aprobadas** con reloj virtual. Incluyen adopción
al segundo 300, éxito inmediato sin espera, agotamiento del plazo, límites de
intentos, respuestas terminales, margen de ventana/job, segundo desafío,
temporizador real retirado antes de recuperar, hashes del proveedor y mensajes
de restauración con etiquetas conservadas. No se repiten consultas concluidas
ni las baterías previas de módulos, inventario o checkout. Se reutiliza su fixture
HMAC y se adapta únicamente su soporte a las nuevas funciones del ejecutor.

```text
python automatizacion/revision-checkout/ventana-20261129/test-runtime-propagation.py
```

YAML validado con PyYAML ya instalado; inversa del nuevo parche comprobada.
No se instalaron dependencias. `propagacion-ejecutor.patch` contiene únicamente
los cambios del ejecutor y la plantilla propuestos frente a `43a7961f…`.
El viejo `ejecucion-renovada.patch` queda como evidencia del permiso consumido;
no se reaplica. `validacion-propagacion.json` fija los SHA de esta preparación.

Los cuatro módulos del paquete `298de07…`, su parche, su huella y las banderas
comerciales permanecen intactos. Los contadores iniciales parten de **3/0/3** y
los máximos actuales de PUT siguen agotados. Alterar un máximo sólo en el recibo
no crea permiso: debe coincidir con el código autorizado. No se reconstruye ni
se genera una autorización nueva.

Para una intervención futura, WORK fijará el artefacto/padre revisados en el mismo
flujo y obtendrá la autorización de un único intento, sin reiniciar el acumulado.
Deberá existir fuente aprobada vigente y una ventana con el margen indicado;
cambiarla exige recalcular los SHA/huella del candidato definitivo. Los pins y
la ventana consumidos de esta propuesta **no habilitan una ejecución ahora**.
No se añade workflow, infraestructura, metadato write-only ni permiso de token.

Main, rama piloto, ALEX, #416, receptor, Data Hub, inventario, SIGNATURE y
Sincronización 593 no se modifican. Compra pública y entregas cerradas;
`activar:false`, `datahub_scoped_content_enabled:false`. La prueba privada y
la identificación remota del Store siguen pendientes del recibo de WORK.
**Costo adicional: $0. Sin Ads ni pedidos reales.**
