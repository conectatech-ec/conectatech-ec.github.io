# PR #396: respuesta concluyente de GET antes de crear un pedido

Estado: **corrección preparada y validada localmente, sin ejecución remota**.
Único ejecutor: **Merchant Center ACTIVACION - WORK**.

## Evidencia y límites del diagnóstico

Se parte del [recibo actualizado](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-7288458488)
y de la ejecución `46487571615`, job `142091153930`, ejecutor
`476c0a40a415717cb88dfe975ccd29fa38aa5cdd` y módulos aprobados en
`7439ac8040d6fac4219f9bca145b3897015d4bb9`.

El lector efectivo y el corte del 30/11 ya fueron comprobados por ese intento;
no se repiten. La preparación del ejecutor reutiliza sus mismas precondiciones
de fuente y su misma ventana. No se renueva una fuente ni se amplía el plazo.

El candidato sí acepta GET y ambos routers contienen los hooks. El defecto
comprobado del ejecutor es que `settled()` sólo acredita el bundle de la API del
proveedor; no identifica qué versión atendió la solicitud HTTPS. El GET previo
registraba únicamente status, sin error ni capa del código que respondió.

Por ello **no puede atribuirse de forma definitiva el 404 histórico** a propagación,
al router externo o al store. Se reprodujo localmente el caso de entry nuevo con
store anterior: devuelve 404 pese a estar preparado un candidato que admite GET.
Ese resultado no acredita ausencia del pedido ni permite omitir su consulta.

## Cambio acotado

`checkout-entry.mjs` añade `CT_PR396_STATE_V1` en dos cabeceras de la ruta privada:
`X-CT-PR396-Entry` después de autenticar y `X-CT-PR396-Store` al responder desde
el handler del objeto existente. No se añaden rutas ni se modifica el Worker,
messenger-store, checkout-store, receptor, Data Hub o #416.

También se distingue, en GET, el caso de permiso durable consumido sin pedido:
responde `PRUEBA_PRIVADA_YA_CONSUMIDA`. No se borra ni reinicia ese permiso.

El mismo ejecutor incorpora una espera acotada **sólo de GET**: máximo seis,
pausa de dos segundos y presupuesto comprobado de 60 segundos. Revalida el bundle
completo y settings antes/después de cada respuesta, y la revisión/ventana antes
de crear. Conserva errores públicos permitidos, status, JSON y marcadores;
no registra cuerpo completo, credenciales ni cabeceras arbitrarias.

| Respuesta previa | Decisión |
| --- | --- |
| 404 sin marcadores | Estado ambiguo; sólo GET acotados, nunca ausencia |
| Entry identificado y store sin identificar | Propagación/ruta interna no acreditada; ningún POST |
| Ambas capas, 503, syntheticTest y PEDIDO_PRUEBA_NO_ENCONTRADO | Ausencia explícita; sólo el control original puede permitir un POST si su contador sigue en cero |
| Ambas capas, 200 y recibo completo cancelado, deduplicado y único | Reutilizar el recibo; cero POST |
| Permiso consumido, cierre pendiente, fuente inválida, 401 o respuesta incoherente | Bloquear creación |
| Límite de GET, tiempo o deriva de bundle/settings | Bloquear y conservar diagnóstico para WORK |

No se interpreta 404 como ausencia. No se reintenta POST. Se conservan la clave
`CT_PRIVATE_TEST_20261119_V1`, la verificación separada, cancelación, deduplicación,
los controles de fuente/fecha/precio/stock y la recuperación específica original.

## Identidad y archivos

- Entry candidato: `4548751f51b13dae70c46168ee1afa0a77e9d66a9bc168626365542b74240b6e`.
- Store temporal sin cambios: `ff71a6caa354900b742c5b4be0a2f9c06ed2116b4b64f9947ddceaa9de4a295d`.
- Parche de los dos módulos: `c27090d32f856fba1e78b889ba217850d7b1ba1a85b0baa2ffebf5aefed323c3`.
- Recibo anterior intacto: `e8d85610d48482f398e645ee462b400e90d30774a2df25a0f9566b31f7cbbc86`.

Archivos de comportamiento: `automatizacion/checkout-entry.mjs` y
`ventana-20261129/ejecutor-renovado.py`. Se actualizan únicamente sus parches,
identidades de propuesta y pruebas relacionadas. `manifest.json` conserva el
vínculo al intento anterior. El parche del ejecutor se entrega para aplicar al
**mismo ejecutor original**; no es otro workflow o sistema de prueba.

### Paquete para la continuación exclusiva de WORK

Los módulos y su manifiesto quedan fijados en
`bc8037057919b7224a49e92ea7ac82951120a728`.
`ejecutor-get.patch` se calcula contra el ejecutor realmente utilizado en
`476c0a40a415717cb88dfe975ccd29fa38aa5cdd`; conserva su fuente del 30, ventana,
padre y permisos. `workflow-ref.patch` propone únicamente el nuevo ref de artefactos
del mismo job. No se aplica ninguno de esos parches a la rama operativa.

Las tres líneas de precondiciones de fuente que diferían en la plantilla histórica
se alinean con el ejecutor ya utilizado el 30; no cambian el lector ni sus datos.
Los hashes del ejecutor y de ambos parches figuran en `manifest.json`.
El padre de ejecución consumido no se rearma: WORK debe conciliar explícitamente
su base y los presupuestos registrados antes de cualquier continuación. No es
una instrucción para repetir el intento con contadores a cero.

## Validación efectuada

```sh
python automatizacion/revision-checkout/ventana-20261129/test-existing-receipt.py
node --test automatizacion/tests/checkout-private-test.test.mjs
```

12 casos Python y 8 Node aprobados. Cubren propagación parcial, 404 persistente,
respuesta no identificada, deriva concurrente, tiempo agotado, autorización,
permiso consumido, ausencia confirmada, reutilización del recibo, un solo POST y
privacidad del diagnóstico. Se conserva el recorrido SQLite de pedido sintético,
cancelación, reinicio y deduplicación ya existente; sólo se comprueba la parte afectada.
Parche de módulos y su inversa exacta comprobados sobre la base original.
No se repitieron las baterías generales o la comprobación remota del lector.

## Entrega coordinada; sin reiniciar presupuestos

El recibo `resultado-46487571615.json` permanece **byte por byte intacto**:
instalación temporal **1**, POST **0**, reversión **1** y restauración verificada.
El presupuesto consumido no se reinicia por esta corrección, por un commit o por
cambiar de rama. Se conservan las actualizaciones de WORK en sus registros de
estado y autorización. No se declara terminada la prueba privada.

WORK revisará el cambio, fijará las identidades nuevas y conciliará el alcance,
contadores y base vigente antes de cualquier continuación coordinada del flujo
original. No se modifica aquí su ref de workflow, su rama operativa ni permisos.
Las confirmaciones comerciales del repartidor siguen separadas del ensayo.

Este soporte no instala, no despacha Actions y no consulta el Worker. Compra
pública cerrada; sin pedidos reales, cobros, mensajes a clientes, Ads ni costos
adicionales. Fábrica, SIGNATURE, inventario, Sincronización 593 y #416 intactos.
