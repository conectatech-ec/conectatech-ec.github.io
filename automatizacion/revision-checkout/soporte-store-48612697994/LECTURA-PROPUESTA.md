# Resultado y consulta mínima pendiente — ejecución48612697994

La intervención autorizada de cuatro módulos se ejecutó y se recuperó. El desafío devolvió503 `COMPRA_NO_HABILITADA`: Entry identificado, Store ausente, sin huella ni HMAC acreditados. La prueba se bloqueó antes de consultar/crear el pedido. **Cero POST sintéticos.** Contadores acumulados **3 instalaciones /0 POST /3 reversiones**, clave permanente intacta.

La comprobación final confirmó los cuatro SHA originales, bundle y settings conservados, compra pública503, administración anónima401 y ruta temporal404. La recuperación final no añadió otro PUT. Se conserva el primer fallo `STORE_RUNTIME_NOT_IDENTIFIED` y el historial del error transitorio de cierre, seguido de recuperación satisfactoria.

## Siguiente operación precisa a autorizar

**Una sola consulta de metadatos del proveedor, sin instalación ni nuevo ensayo.**

- Mismo entorno protegido y job originales; mismo token empresarial existente, sin pedirlo, copiar valores, modificarlo ni ampliar sus permisos.
- Leer settings actuales con el transporte original; seleccionar en memoria el namespace del binding MESSENGER_TEST_INBOX.
- GET del registro oficial de namespaces; seleccionar sólo ese id y comprobar el Worker/clase/back-end realmente registrados. No consultar objetos, SQL, inventario ni pedidos.
- GET de deployments del Worker conectatech-comercial-piloto para comprobar cuántas versiones reciben tráfico. No desplegar, promover, revertir ni reiniciar nada.
- Releer settings para detectar deriva. Emitir sólo booleanos, conteos y una huella del conjunto de versiones; sin namespace IDs, nombres ajenos, valores de configuración ni credenciales.
- Una ejecución, dos GET nuevos de metadatos y dos lecturas de settings ya permitidas. Sin reintentos automáticos. Cero PUT/POST y cero llamadas a la aplicación Worker.

El código revisable es `leer-metadatos-proveedor.py`, SHA-256
`d20be46b510e7fc98623c670e60c98672f78cfb9df82b177cd208edec0a9668a`.
El control existente `ventana-20261129/autorizacion-prueba-renovada.json` mantiene el permiso de esta lectura en **false**. No se ha ejecutado la consulta nueva.

Esta autorización de alcance de lectura es distinta del permiso de instalación ya consumido: CFClient.request en el transporte original sólo permite GET settings/content y PUT content. Los dos endpoints de metadatos no están en esa lista. No se modifica ese SDK ni se eluden sus controles; el lector nuevo de diagnóstico admite únicamente esas dos rutas GET, bloquea rutas distintas y no ofrece método de escritura. La consola oficial disponible presenta la pantalla de inicio de sesión; no hay sesión Cloudflare recuperada y no se solicitaron claves.

Cinco comprobaciones locales nuevas acreditan rutas literales GET sin cuerpo, rechazo de cuenta/credenciales sintéticas inválidas, detección de destino diferente, rechazo de metadatos ausentes/malformados y ocultación de valores privados. No se repitieron baterías concluidas ni el diagnóstico offline anterior.

La lista de namespaces del proveedor documenta el Worker/clase que respalda cada namespace; el registro del binding por sí solo no acredita esa relación. Referencia oficial:
https://developers.cloudflare.com/api/durable-objects/namespaces/methods/list/

Los recibos anteriores, ALEX, #416, Fábrica, SIGNATURE, receptor e inventario siguen intactos. Compra pública cerrada, sin Ads. **Costo adicionalUSD0.**
