# Continuidad vigente · R23 restaurado, 4/0/4

El [recibo de R23](resultado-49725346610.json) y el [cierre](cierre-49725346610.json)
conservan cuatro instalaciones, cero POST y cuatro restauraciones. Permiso agotado.
Se entrega a Merchant Center ACTIVACION - WORK la [comprobación firmada de Entry
antes del Store](ventana-20261129/ENTRADA-49725346610.md). Validación local,
sin intervención remota. WORK conserva la ejecución exclusiva. La instalación
permanente sigue cerrada y la prueba privada sigue pendiente de recibo.

# Historial de soporte · adopción progresiva del Store

La instalación permanente inactiva está terminada. El intento `48612697994`
restauró su base: acumulado **3 instalaciones / 0 POST / 3 restauraciones**.
WORK acreditó el namespace, Worker y clase en `48679499929`; no se repite esa
consulta. El runtime Store y la prueba privada siguen pendientes de recibo.
**Merchant Center ACTIVACION - WORK conserva la ejecución exclusiva.**
Se entrega la [corrección de propagación y disparos de restauración](soporte-store-48612697994/PROPAGACION-PROPUESTA.md),
con 20 pruebas nuevas aprobadas y permisos agotados. Sin intervención remota,
renovación de ventana ni cambio de fuente o configuración.

# Historial de soporte — 08/12/2026

La instalación permanente del checkout inactivo está terminada. La continuación
`47995792869` restauró su base y quedó bloqueada antes del POST; acumulado **2/0/2**
(instalaciones/POST/restauraciones). Permisos de escritura consumidos. La prueba
privada sigue pendiente. **Merchant Center ACTIVACION - WORK es el único ejecutor.**
WORK acreditó el binding en `48215741990`; ese diagnóstico queda cerrado.
Véase la [propuesta de desafío del runtime Store](soporte-store-47995792869/RUNTIME-PROPUESTA.md):
18 comprobaciones nuevas aprobadas, candidato sin autorización de instalación.
El [diagnóstico anterior](soporte-store-47995792869/DIAGNOSTICO.md) se conserva como historial.
Este soporte no ejecuta consultas remotas, despliegues ni otra instalación.

# Propuesta histórica de comprobación remota privada

El checkout instalado en la ejecución 44160098418 está cerrado tanto al público como a administración. Esta propuesta permite comprobar el motor y SQLite ya instalados mediante la autenticación existente del propietario.

## Delta propuesto

Sólo `checkout-entry.mjs` y `checkout-store.mjs`. Identidades completas en `prueba-privada.json` y cambio reversible en `prueba-privada.patch`. Las identidades anteriores coinciden con el recibo de instalación. Cuatro comprobaciones nuevas específicas aprobaron. Las baterías anteriores no se ejecutaron de nuevo.

- `POST /api/compra/admin/prueba` acepta exclusivamente la autenticación PILOT_TOKEN existente. Ignora cuerpos comerciales suministrados por el cliente. Ejecuta una sola cotización y confirmación de una unidad de ADAP004, con contacto fijo sintético y envío de prueba USD 5. El calendario y código postal 000000 son fixtures privados sin despacho.
- Utiliza `sourceProvider` real sin sustituir SKU, precios, cantidades, identidades, vencimientos ni fuente por fixtures remotos. Una fuente inválida, desactualizada o incongruente bloquea antes de crear tablas o pedidos. ADAP004 debe seguir admitido y disponible.
- Usa el mismo objeto `messenger-development`, cifrado, tablas y `checkoutFetch`. El pedido lleva `syntheticTest:true` y `liveOrder:false`. Se prueba el reintento con la misma clave existente y se cierra el pedido mediante la cancelación administrativa original, también ante un fallo posterior a la inserción. Conserva el registro sintético cancelado y su historial.
- `GET /api/compra/admin/prueba`, también autenticado, verifica en una solicitud separada el pedido persistido y cancelado, lectura administrativa y el mismo recibo al repetir la confirmación. Devuelve únicamente metadatos del ensayo. No invoca notificaciones, pagos ni escrituras 593.
- La configuración pública conserva `enabled:false` y `deliveries:[]`. No modifica worker.mjs, permisos, secretos, bindings, fuente, receptor ni otros módulos. El acceso de prueba caduca el **25/11/2026 a las 23:27:09 de Quito**, coincidiendo con la vigencia del corte autorizado. Si la autorización llega después, se deberá revisar esa fecha y los hashes antes de instalar.

## Autorización específica propuesta

Instalar sólo los dos módulos identificados, con un PUT acotado sobre el bundle activo capturado mediante el transporte original y comprobación inmediatamente anterior de esos hashes y del resto del bundle/settings. Conservar en memoria el contenido anterior y la fuente privada actual. Un cambio concurrente o identidad desconocida bloquea sin escritura. No usar el instalador completo de ocho módulos ni su permiso consumido.

Realizar un POST de prueba y un GET de verificación utilizando exclusivamente el entorno protegido existente. Comprobar además 503 en compra pública y 401 sin autenticación. Detenerse ante cualquier fallo, sin repetir el POST. Si la cancelación queda pendiente, atender únicamente ese pedido sintético por su clave exacta mediante el mismo acceso.

Al terminar, revertir exclusivamente ambos módulos a sus SHA anteriores mediante un PUT de reversión específica. Exigir antes de revertir que esos dos módulos coincidan con los candidatos y que no exista deriva concurrente. Conservar todos los demás módulos, settings y registros. Verificar el retorno de ambos hashes y cierre de la ruta privada. Si hay deriva, detenerse y presentar el cambio en vez de restaurar globalmente.

## Renovación del 25/11/2026

Los tres controles oficiales de publicación coinciden con el corte del 24/11, secuencia 5, SHA `c269ee41eda90fa3b7c6b6ddf0fcb012a803ddff3c7ac25ee2c113af730549a9`. Generación interna `2026-11-25T04:27:09.000Z`; vencimiento `2026-11-26T04:27:09Z`. ADAP004 registra stock 11, Promo Contado 350 centavos y PVP 402 centavos. No se modifican estos datos.

El único cambio de comportamiento respecto a la propuesta anterior es la fecha límite. Se actualizan el manifiesto, el parche y el dato temporal del caso de caducidad. Las cuatro comprobaciones anteriores se conservan como evidencia de comportamiento; no se repiten las suites. Se comprueban sintaxis, diff e inversa exacta del delta renovado.

Las identidades originales de los dos módulos siguen fijadas por el recibo de instalación 44160098418. No se declara una nueva captura autenticada del bundle activo desde este entorno. Antes de escribir, el mecanismo protegido existente deberá volver a leer los módulos/settings, exigir esos hashes e igualdad completa sin concurrencia y comprobar que el lector real del checkout admite el corte autorizado con ADAP004 disponible y vigente. Un corte público validado no sustituye esa comprobación del Worker. Cualquier discrepancia detiene la operación antes del PUT, sin ingestión o cambio de Data Hub.

Esta propuesta no se ha instalado ni ejecutado remotamente. Por instrucción expresa de Dirección General, la ventana y hashes renovados requieren autorización específica antes de instalar y revertir. La autorización caducada anterior no se reutiliza. Costo adicional USD 0.
