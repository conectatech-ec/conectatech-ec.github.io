> **Resultado 08/12/2026 — permiso de instalación y reversión consumido.** Ejecución47995792869: GET privado503 identificado sólo en Entry, sin identificación Store en las seis lecturas. Cero POST sintéticos y cero pedidos creados por este intento. Acumulados2 instalaciones /0 POST /2 reversiones. Recuperación final verificada: módulos originales, otros módulos/configuración preservados, compra503, administración anónima401 y ruta temporal404. No repetir instalación. Ver `resultado-47995792869.json` y `cierre-47995792869.json`. La preparación siguiente queda como historial; no es un permiso pendiente ni renovable automáticamente.

# Renovación técnica puntual — continuación privada PR #396

**Estado: preparado, pendiente de autorización específica. No instalado.**

La instalación permanente del checkout y del lector se conserva. La corrección entregada en el comentario 7289374642 de PR #396 tiene 20 comprobaciones aprobadas y no se vuelve a desarrollar ni instalar como un paquete completo.

## Antecedente y presupuesto conservados

El recibo original 46487571615 permanece intacto: SHA-256 `e8d85610d48482f398e645ee462b400e90d30774a2df25a0f9566b31f7cbbc86`, **instalación 1 / POST 0 / reversión 1**, restauración verificada. No se reinician estos contadores ni la clave durable `CT_PRIVATE_TEST_20261119_V1`.

Se solicita únicamente **una instalación temporal adicional**, hasta **un POST sintético dentro del presupuesto restante** y **una reversión específica adicional**. Los máximos acumulados, después de aprobar, serán **instalación 2 / POST 1 / reversión 2**. Si ya existe un recibo sintético completo, único y cancelado, se reutiliza sin POST. No se borra ni rearma el permiso durable; si está consumido sin pedido, se detiene.

## Compatibilidad actual comprobada

La lectura autenticada original 47986811441 terminó SUCCESS con **cero PUT y cero POST**. Su recibo `resultado-compatibilidad-47986811441.json` conserva el inventario efectivo y las huellas del bundle activo, sin cuerpos privados ni credenciales. Compra pública 503, administración anónima 401 y ruta temporal ausente 404; ese 404 no demuestra ausencia de un pedido anterior.

- Fuente 593 publicada: corte **07/12/2026**, secuencia 16.
- SHA original: `d2c18c97de869e9235d4857d86094afb1ca5bdb80fea865a27e733dfb018fced`.
- Generación original: **07/12 a las 22:31:11 Quito**; vencimiento auténtico **08/12 a las 22:31:11 Quito**.
- ADAP004: 11 unidades; USD 3,50 contado y USD 4,02 PVP. El ensayo usa una unidad y entrega ficticia de USD 5, que no aprueba una tarifa comercial.
- El flujo original se restauró exactamente después de esa lectura. La actualización e instalación independientes de ALEX (ejecución 47988118963), cerradas en `d8d07697b179c4bba10bac84cf54e9eaf2aba526` queda preservada. Ambos flujos comparten `comercial-cloud-piloto`, sin cancelación de ejecuciones, y el cambio de checkout no activa las rutas de despliegue de ALEX.

## Paquete preciso solicitado

Artefactos: `bd1071acefc91c0932c39567d6416446fdc86aed`. Sólo se reemplazan temporalmente estos dos módulos:

| Módulo | SHA-256 temporal |
| --- | --- |
| checkout-entry.mjs | `28d3b388c332e0b4df04b1014bc4661b5c179bf90a618c1033083db6351948db` |
| checkout-store.mjs | `ff71a6caa354900b742c5b4be0a2f9c06ed2116b4b64f9947ddceaa9de4a295d` |

Parche de módulos: `481a981bb16c3a7711a590a3dc5fce3acabecb23be1515e5792091ca9a46bad0`.
Las huellas del ejecutor y del parche de ejecución están en `autorizacion-prueba-renovada.json`.

Se conserva la corrección de disponibilidad: cabeceras autenticadas `X-CT-PR396-Entry` y `X-CT-PR396-Store`, protocolo `CT_PR396_STATE_V1`, hasta 6 GET y presupuesto 60 s. Sólo ambas capas identificadas y ausencia explícita permiten llegar al control de un POST. Un 404 o una respuesta ambigua nunca habilitan creación.

Respecto de la corrección validada, el módulo entry sólo renueva `testUntil`; store permanece idéntico. El ejecutor acumula los presupuestos 1/0/1 y fija fuente/ventana/base vigentes. Se verifican los 17 módulos relevantes del checkout, lector, cifrado, receptor y #416; el resto se conserva desde la captura viva, sin reemplazarlo por una copia histórica. Bundle completo y settings se revalidan antes y después de las operaciones, con respaldo cifrado y recuperación específica también ante fallo.

La aplicación propuesta cambia exclusivamente el ejecutor original y el ref de artefactos del mismo job en `.github/workflows/central-593.yml`, sobre padre `d8d07697b179c4bba10bac84cf54e9eaf2aba526`. No modifica otros jobs, permisos, módulos o infraestructura y no fusiona la rama completa.

## Ventana y resultado exigido

La ventana termina el **08/12/2026 a las 22:26:11 Quito**, cinco minutos antes del vencimiento auténtico. El inicio requiere al menos 180 s de margen adicional: último inicio **08/12 a las 22:23:11 Quito**. Inmediatamente antes de escribir se verifica el mismo inventario vigente, las identidades y la ausencia de deriva concurrente. Si alguna condición falla, detener sin ampliar fechas ni encadenar reintentos.

Objetivo: cotización, confirmación sintética, persistencia, consulta independiente, deduplicación y cancelación; conservar un único registro sintético cancelado. Al cierre deben recuperarse exactamente:

- entry original `218f1495d3c1f4c03166bc3cfb9280810bfd088a23c45aab40e9f221351f7cb5`.
- store original `23a4fe7631fedee65fc487f773b7ca4d79386d61b0d2192a1d91caa154b732ea`.
- compra pública 503, administración anónima 401 y ruta temporal retirada 404; otros módulos y configuración intactos.

Validaciones nuevas: 6 comprobaciones de presupuestos acumulados, 1 del cierre exacto de ventana y 2 de preservación de módulos ajenos; sintaxis y parches/inversas exactos. Las 20 comprobaciones del soporte y las baterías generales concluidas no se repitieron.

No se autorizan ventas reales, cobros, despachos, avisos a clientes, activación de fichas ni Ads. Repartidor, tarifa real y calendario corresponden a la apertura posterior y no bloquean este ensayo. Fábrica, SIGNATURE, inventario593 y automatizaciones originales se conservan. **Costo adicional USD 0.**
