# Paquete de apertura local del 28 de diciembre

Este cierre sustituye los pendientes históricos. [Lista máxima y sectores](config.json) · [Control de publicación y evidencias](../politicas/merchant-center.json) · [Cierre de R26](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-8173270235).

La dirección aprobó la operación local. La publicación sigue cerrada. Quedan prohibidos el parche histórico de instalación completa, la fusión íntegra de ramas y otra ejecución de R26.

1. Servir la misma web en un origen de comercio admitido. GitHub Pages no admite operar la tienda. Verificar la cuenta, el dominio, el nivel gratuito y la continuidad de la publicación original sin ampliar permisos. Conservar un solo escaparate, sin publicar código interno, credenciales o documentación de revisión.
2. Validar el corte actual de 593 y el inventario efectivo. El lote máximo de 788 se reduce ante cualquier diferencia y no se amplía automáticamente. Aplicar solo si hace falta el ajuste de lectura de #396 para los negativos de #508 sobre la huella exacta indicada. Preservar los saldos, la evidencia y los bloqueos por producto. Respaldar y revertir el delta ante fallo.
3. Integrar en el Worker existente solo los tres módulos de checkout identificados en el control. Fijar el origen comercial verificado en ambas propiedades del origen, sin comodines. Preparar las entregas mediante prepareQuitoDeliveries con el subconjunto válido. Cambiar a la fuente posterior únicamente al validar el nuevo corte. Mantener fuera de compra cualquier producto agotado, bloqueado, no identificado o sin precio e imagen coincidentes. Ninguna bandera se enciende con este paquete.
4. Aplicar el parche de enlace SEO sobre la versión vigente compatible. Conectar la dirección de API en la etiqueta de compra. Conservar los textos aprobados y publicar sin rótulos de revisión. Incluir enlaces de políticas también en el pie de la portada. Comprobar el total desglosado, los cambios de fecha y la protección administrativa. No emitir pedidos para probar. Registrar a diario devoluciones y acreditaciones para cumplir siete días calendario o el máximo obligatorio menor.
5. Tras la verificación HTTPS del dominio comercial y de las fichas habilitadas, actualizar los enlaces canónicos y del feed por el productor original. Usar la selección de #363 con controles de #500 y protección del resto. El productor vigente exige todos los destinos excluidos. Adaptar esa comprobación solo al subconjunto autorizado, rechazando cualquier diferencia de IDs y conservando el bloqueo general por defecto. Mantener Shopping_ads excluido en cada fila. Retirar solo el servicio nacional incompleto de Merchant, sin prometer USD 5 fuera de la zona. Verificar el procesamiento posterior de Google. Ante fallo, restituir destino excluido y cerrar compra antes de retirar enlaces.

## Historial conservado

# Compra directa — continuidad del 07/12/2026

La corrección del GET está entregada en PR #396, con 20 comprobaciones del soporte conservadas. La revisión 43dd9651af28a604849ad604804ad0078a56bf64 prepara su continuación sobre el corte 593 del 07/12, secuencia 16, generado a las 22:31:11 Quito y verificado en lectura autenticada 47986811441. Compra pública cerrada; esta lectura no instaló módulos ni creó pedidos.

El recibo 46487571615 permanece intacto: instalación 1 / POST 0 / reversión 1. Falta únicamente renovar el permiso técnico de una instalación temporal y una reversión adicionales; el máximo acumulado propuesto será 2/1/2, con la misma clave durable. La nueva ventana propuesta termina el 08/12 a las 22:26:11 Quito, sin ampliar la vigencia auténtica del inventario. No se repiten instalaciones concluidas, ingestiones, ni baterías generales.

El feed actual existente tiene 449 referencias: 404 con stock y 45 agotadas, SHA 39590d2a365e10148dfb8c3d81daf657e9e79fab19674a9b7c2603ce0e1bf510. Todos los destinos siguen excluidos. No es una lista final de elegibles; conservar los 36 aislados y las restricciones comerciales. No se regeneró el XML.

Políticas y aviso de datos aprobados se conservan. Cobertura, tarifa final, calendario real del repartidor y capacidad de cumplir los reembolsos aprobados corresponden a la apertura posterior. No condicionan el ensayo. Costo adicional USD 0, sin Ads.

## Historial anterior conservado — prevalece el estado del 07/12

# Compra directa — continuidad del 30/11/2026

El checkout inactivo y el lector ya están instalados. Prevalecen el recibo de [46487571615](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/46487571615) y el estado actual de [integración](servidor/INTEGRACION-DATAHUB.md). Inventario del 30/11 comprobado; intento detenido por 404 en consulta privada previa, instalación 1 / POST 0 / reversión 1, con restauración verificada. Conservar recibo, contadores y clave permanente; no repetir el intento a ciegas.

MERCHANT CENTER — CODEX debe dejar la corrección técnica en PR #396; este chat ejecuta el ensayo. No falta otra carga de 593 ni una confirmación del repartidor para la prueba. La preparación comercial continúa con el feed ya emitido del 30/11: 443 referencias, 406 disponibles según stock y 37 agotadas, destinos excluidos. No es lista final de elegibles.

Se conservan las políticas aprobadas, los siete días calendario de reembolso y el aviso de datos preparado. Tarifa final, sectores/códigos, calendario y capacidad del reembolso pertenecen a la apertura posterior. Producción, compra pública y Ads siguen cerrados. Costo adicional USD 0.

## Historial conservado de preparación — no reinstalar ni repetir auditorías

# Compra directa — preparación del 3 de noviembre de 2026

Rama `merchant/compra-directa-20261103`, base `5131e09133336a996c810cb68fcdcfc9ebd08204`. No publicar ni habilitar destinos de Merchant desde esta entrega. Costo adicional autorizado $0.

## Alcance ejecutado

- Flujo en `/compra/`: catálogo existente, cantidades, entrega, pago, total revisado antes de confirmar, registro durable de un pedido sintético y comprobante. WhatsApp es ayuda opcional.
- Lee 1198 SKU del catálogo y el corte validado593 de 02/11, sin regenerar ni aplicar inventario. Nombres y fotografías pasan por lectores ya existentes. No hay nuevo inventario, Data Hub ni servicio contratado.
- `preview.mjs` integra temporalmente el botón de compra en fichas existentes, conservando sus URL, imágenes y precios. El generador incorpora el mismo gancho, deshabilitado por defecto en `config.json`; devuelve HTML idéntico cuando está apagado.
- Pedidos de prueba fuera del repositorio y de la superficie estática. Registro atómico, deduplicación, rechazo de sobreventa dentro de las pruebas, precio y fuente revalidados. Nunca registra pago realizado.
- Etapa inicial: únicamente Quito con contraentrega. Nacional y transferencia permanecen deshabilitados, sin bloquear la preparación del MVP local. Contraentrega es el método probado. Transferencia queda deshabilitada sin cuenta e instrucciones comerciales verificadas. No se conectó Google Ads.
- Parte de `politicas/` y `cambios-devoluciones-garantias/` de `revision/politica-garantias-20261016` (87d7a9937b7a938bb69ae2c4a99a39bd0010cb61). Mantiene plazos comerciales y los derechos legales separados; no inventa costos, reembolsos ni plazos operativos. La revisión del 03/11 completa la razón social y la aceptación de devolución por error de tienda, e incorpora envíos/pagos en la misma fuente `politica.json`. La etiqueta pendiente de aprobación se conserva porque falta cerrar la operativa. La nueva página `/compra/envios-pagos.html` se enlaza desde entrega, aceptación de condiciones y pie de compra.

## Ejecutar sin producción

Node24, sin instalación de dependencias. `npm run dev` inicia solo el servidor de QA. En Work usar `sites-preview start RUTA_ABSOLUTA`, que administra el servidor. `npm run test:compra` y `npm run test:politicas` ejecutan controles existentes y nuevos.

El servidor sirve únicamente el catálogo, recursos públicos y las páginas de prueba. Nunca sirve `.git`, código de servidor, configuración ni registros. Usa datos ficticios. En la demostración actual la tarifa Quito $3.50 y ETA1–4 días son fixtures explícitos, no una zona o promesa aprobada. No trasladarlos a Merchant ni producción. El corte no es stock en tiempo real.

## Conexión técnica indispensable

El Data Hub existente está en `correccion/datahub-integracion-segura-20261103` (169f3832032afd02d27ccd3bb7bad54d3fa4c4c0). Su `/interesados` solo guarda solicitudes pendientes cuando hay DB; no confirma ventas ni reserva existencias. No se modificó su Worker ni se creó almacenamiento cloud.

La transacción y los ganchos preparados están descritos en `servidor/INTEGRACION-DATAHUB.md`. La conexión ejecutable al mismo Worker y Durable Object está preparada en `servidor/checkout-*.mjs`, con parche verificado contra la rama operativa74729149. Registra pedidos COD durables/cifrados, deduplica y deriva cantidades pendientes sin crear inventario. No se ha aplicado ni desplegado. La conciliación con593 se acredita mediante referencia operativa; no se promete reserva nativa ni tiempo real. Faltan configuración comercial real y comprobación HTTPS posterior a autorización de publicación.

## Condiciones recuperadas, sin volver a solicitarlas

- Responsable: **VELASCO VALDERRAMA JOSE RAFAEL**, razón social indicada para 593 el 26/08 y corroborada en el contexto comercial del 16/10. No se añaden RUC ni números bancarios al repositorio.
- Servientrega nacional: **$6.90**, pago anticipado de producto + envío y plazo informado **1–3 días hábiles** (propietario, 17/10/2026 01:40 y 01:46 UTC). A las 01:50 indicó dejar inicialmente $6.90 para todos los productos y asumir cualquier sobrecosto. Se conserva como regla comercial inicial, incluso para pesados: ya no se pide una nueva lista de SKU elegibles ni se carga el excedente al cliente. Una modificación futura no altera pedidos confirmados.
- Quito: contraentrega. Se recuperó un cobro de **$3.50 IVA incluido** al cliente (01/10/2026 19:44:08UTC), con transportista$5, referido a una proforma particular; no es una tarifa general autorizada. El rango posterior $2.90 a $25/$30 tampoco define zonas. La configuración operativa sigue vacía hasta fijar cobertura y plazo.
- Transferencia/depósito anticipado antes del despacho: presente en la pieza comercial existente de envíos nacionales. No se recuperó una instrucción bancaria completa; los planes de tarjeta de Alex no son datos de una cuenta receptora. No se traslada la promoción de tarjetas de octubre a noviembre ni se incorpora una pasarela.
- Aprobación expresa03/11: celulares y tablets, 1 año; accesorios y demás productos, 30 días, por defectos de fabricación y funcionamiento en condiciones normales de uso. Sin cambios ni devoluciones voluntarias por preferencias personales. Redacción aprobada, operativa y publicación pendientes. Devolución aceptada si el error es de la tienda. Derechos legales conservados por separado.

Estos datos se guardan en `politicas/politica.json`; `node politicas/construir.mjs` genera las páginas de revisión. No configuran automáticamente rutas operativas ni habilitan pagos. La tarifa del fixture sigue siendo sintética.

## Decisiones comerciales realmente pendientes

1. **Entrega:** zonas/tarifas exactas y plazo Quito. Para Quito falta el calendario que permita calcular fecha estimada. Nacional queda preparado y deshabilitado; sus pendientes no se piden para comenzar Quito.
2. **Devoluciones:** recibir en local, por envío o ambos; quién paga el retorno cuando no corresponde asumirlo a la tienda; existencia o ausencia de cargo de reposición; medio y máximo operativo de reembolso. Los derechos y gastos legalmente exigibles no quedan sujetos a una decisión comercial. No se pregunta nuevamente por garantías, aceptación por error ni razón social.
La primera fase Quito usa contraentrega: no pide datos bancarios, contratación ni pasarela. Las instrucciones bancarias sólo se completarán cuando se autorice avanzar con nacional.

La conexión DataHub está codificada y probada localmente. Aplicación del parche, despliegue HTTPS, configuración de cobertura y verificación pública siguen pendientes; no se presentan como hechos.

## Merchant Center: puerta de activación

Cuenta5874003439; fuente10791678121. El XML existente descargado el03/11 contiene370 productos, SHA256 `dd9e188add0555910ca703a9aa las 223019f3882bccacf4a61a71bf9fa9e9d1fb84`. Conserva exclusiones `Shopping_ads` y `Free_listings`. No se revalidó ni regeneró el feed.

**Recepción acreditada en Merchant el03/11:** última actualización03/11/2026 10:00AM,370 productos actualizados,5 nuevos, todos los atributos reconocidos y archivo sin errores. Se recuperó la sesión del navegador Work; no fue necesario forzar otra actualización ni crear otra fuente. Diagnósticos: ninguna incidencia de productos y «No issues for you to fix» en problemas de configuración/políticas de cuenta. Esto no constituye habilitación ni aprobación de fichas gratuitas.

Evidencia directa: https://merchants.google.com/mc/products/sources/detail?a=5874003439&afmDataSourceId=10791678121&tab=processing&hl=en . El servicio de envío existente indicaba1–4 días; no se modifica hasta mapear correctamente el plazo comercial1–3 a preparación y tránsito. Devoluciones sigue sin enviarse: requiere URL pública real y campos completos.

Antes de solicitar activación: compra real completa y persistida, precio y disponibilidad coherentes, total y ETA reales, política pública y coherente, dominio verificado y cobertura real. La política en la web es requerida; configurarla también en Merchant es recomendado y no justifica inventar un equivalente numérico de términos legales. Solo tras autorización de publicación y verificación HTTPS se retira exclusivamente la exclusión Free_listings de productos realmente aptos. Mantener Shopping_ads excluido. Ecuador no aparecía disponible para fichas gratuitas locales en la comprobación previa; no activar anuncios locales como sustituto.

Google admite contraentrega, facturación o pago al recoger: https://support.google.com/merchants/answer/10249082?hl=es . No se encontró confirmación explícita equivalente para transferencia bancaria en la documentación revisada; no se declara aceptación garantizada. Requisitos de sitio: https://support.google.com/merchants/answer/12160471?hl=es . Devoluciones: https://support.google.com/merchants/answer/14011730?hl=es . Revisión03/11/2026. La conformidad técnica no garantiza aprobación de Google.

Revisión de política final03/11: página breve en cuatro apartados, sin cortesías, plazos voluntarios ni cargos nuevos. Se mantienen el término legal15 días y garantías1año/30días; faltan medios de recepción, gastos reales y método/plazo de reembolso. No se crean documentos adicionales.

Continuidad06/11: estructura de políticas aprobada. Texto comercial exacto en `/garantias/` y condiciones en la URL independiente existente, enlazadas en el pie. Plazo de reembolso propuesto7 días, pendiente de aprobación; propuesta30 rechazada. El cómputo de15 términos legales no tiene equivalencia numérica confirmada. Cuenta Merchant pendiente de nueva sesión empresarial. La integración Data Hub se vuelve a verificar sobrec92ed56ca378e950babbb38d078d29f442ff78c9, conservando los cambios SIGNATURE existentes.
