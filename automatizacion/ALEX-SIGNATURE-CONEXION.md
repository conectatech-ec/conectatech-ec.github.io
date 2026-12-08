ALEX consume la biblioteca ORIGINAL de SIGNATURE PRO. No genera imágenes ni cambia
el motor de Fábrica, sus aprobaciones, los precios de 593 o los permisos de Drive.

La asistencia existente está en:
https://conectatech-comercial-piloto.conectatech-ecu.workers.dev/alex

Cada imagen comercial exige aprobación nativa del PNG exacto, revisión visual,
campaña NAVIDAD autorizada y coincidencia de Promo contado y PVP con el Data Hub
vigente. El Worker vuelve a comprobar precio y disponibilidad al entregar el PNG.
Las imágenes se guardan cifradas en el almacenamiento privado que Alex ya utiliza.
El HTML verifica sus bytes antes de permitir descargar o abrir Compartir.
Las imágenes aprobadas solamente para el simulador conservan esa restricción.

Conexión periódica: preparada; requiere instalación autorizada una sola vez.

1. Entrar en Alex con la clave privada habitual. En «Estado de esta prueba»,
   pulsar «Descargar conexión de Fábrica». El JSON contiene una credencial limitada
   a esta biblioteca; no permite acceder a conversaciones, Meta ni administrar 593.
2. En el proyecto Apps Script del observador 593 YA EXISTENTE y autorizado, añadir
   un archivo con el contenido de `alex-factory-consumer.gs`. No reemplazar archivos,
   manifiesto, triggers ni funciones existentes. No modificar SIGNATURE PRO.
3. En Configuración del proyecto → Propiedades del script, guardar el JSON completo
   como valor de `ALEX_SIGNATURE_CONNECTION`. No guardarlo en código ni GitHub.
4. Ejecutar `alexFactoryInstall` desde la cuenta corporativa propietaria. Aceptar
   únicamente lectura de Drive, solicitudes HTTPS e instalación del trigger de este
   consumidor. No desplegar una web app ni ampliar la ACL de los archivos.
5. Revisar la propiedad privada `ALEX_SIGNATURE_LAST_RESULT`. La función conserva
   las automatizaciones existentes y añade solo un trigger horario `alexFactorySync`.
6. Para acreditar automatización, una actualización real del índice/control original
   debe producir una nueva versión en Alex, transferir el PNG cambiado, verificar su
   descarga exacta y mostrarlo en el chat. Un trigger instalado no acredita esa entrega.

El consumidor registra el snapshot, invalida imágenes retiradas o reemplazadas,
transfiere hasta cuatro archivos pendientes por ejecución y verifica la lectura de
cada uno. No vuelve a transferir los que ya coinciden. Si falta una aprobación,
cambia el importe, no hay disponibilidad, vence el snapshot o falla la sincronización,
Alex conserva la fotografía verificada y la conversación. No publica stock numérico.

Los regalos impresos de las plantillas de teléfonos/tablets permanecen bloqueados
para descarga comercial salvo confirmación nativa de vigencia, condiciones y regalo
disponible. La autorización visual de un diseño no confirma esos hechos comerciales.

La conexión actual desde ChatGPT a Drive no concede credenciales al Worker ni permite
editar/autorizar Apps Script. Por eso la instalación anterior requiere a su propietario;
no requiere aprobaciones por SKU, token personal GitHub, plan de pago ni tarjeta.
Límites conservados: máximo 100 registros, PNG de 2 MB, snapshot de 24 horas y control
económico original de Alex. Apps Script y Workers Free pueden suspender la ejecución
al alcanzar sus cuotas; no hay respaldo pagado. `alexFactoryStop` elimina únicamente
el trigger de este consumidor y conserva las demás automatizaciones.

La conexión personal de Marketplace continúa bloqueada por la capacidad oficial de
Meta documentada previamente. Esta descarga/compartición voluntaria no se presenta
como acceso a sus mensajes ni envío automático dentro de Marketplace. No se ha
presentado un caso a soporte sin un portal o canal oficial autenticado disponible.
