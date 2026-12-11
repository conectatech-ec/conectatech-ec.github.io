> **Preparación final WORK — R20, 09/12/2026 Quito.** La solución de este documento se integró sin repetir sus18 comprobaciones. El candidato definitivo requiere cuatro módulos: los tres de acreditación Store y un ajuste mínimo de shared-hub.mjs por incompatibilidad comprobada de R20 con TELF001 negativo. Se comprobó en memoria que conserva la firma completa de la proyección, aísla ese SKU y admite900 disponibles, sin cambiar inventario ni código activo. Se renovó la ventana hasta10/12 22:09:29 Quito y la huella real derivada a3f1ee3a413d2fd70cb7caccdee07d56ee04e5f33efd29de7e953541bd2b3a596. Artefactos298de07d62f9e438c247d1ac84e20a5a6ce39401; autorización false. Ver `../ventana-20261129/AUTORIZACION.md` (ruta desde revision-checkout) y manifiesto actual. Las identidades y ventana siguientes describen exclusivamente el soporte histórico8d7525501; no deben instalarse con sus datos vencidos.

# PR #396 — acreditar el código ejecutado por el Store antes del pedido

Preparación del 08/12/2026, Quito, desde el [recibo de WORK](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-7538574128).
**Delta preparado; ninguna intervención remota. WORK conserva la ejecución exclusiva.**

El diagnóstico offline `48215741990` acredita el binding histórico correcto. Se
reutiliza su recibo íntegro; no se repite ni modifica esa configuración. Sigue
sin existir un recibo que identifique el runtime Store remoto. La causa de
infraestructura del 503 anterior no se presenta como demostrada.

## Solución concreta

Se amplía el mismo `GET /api/compra/admin/prueba`, autenticado con el token
existente. Una cabecera `X-CT-PR396-Nonce` selecciona exclusivamente el desafío
de runtime; sin ella, las rutas de prueba anteriores conservan su comportamiento.

1. El ejecutor genera un nonce aleatorio nuevo de 32 bytes. Entry autentica al
   propietario y envía un GET interno firmado al mismo objeto
   `MESSENGER_TEST_INBOX`, nombre `messenger-development`.
2. Un único gancho en `MessengerTestInbox.fetch` atiende
   `/web-checkout/private-test/runtime` **antes de `cleanup()`**. No cambia el
   binding, objeto, constructor, alarmas ni los demás caminos de despacho.
3. El Store calcula SHA-256 de las fuentes de sus funciones cargadas y de su
   clase real, más la configuración cerrada y las constantes de la prueba.
   Devuelve sólo huella, protocolo, nonce, identidad lógica del objeto y estado
   cerrado, firmados con HMAC-SHA256 y el token existente.
4. El ejecutor exige HTTP200, ambos marcadores, nonce fresco, firma válida y
   huella idéntica al manifiesto. Compara bundle/settings completos antes y
   después del GET. La prueba se hace antes de consultar el pedido y se repite
   con otro nonce inmediatamente antes del único POST permitido.

La huella usa `Function.prototype.toString` sobre código cargado. **No se etiqueta
como SHA de los bytes completos del módulo.** Los SHA de esos bytes se verifican
por separado mediante el transporte y los controles de bundle originales. No se
publican fuentes, configuraciones privadas, nonce ni firmas en el recibo normal;
se registran huellas y resultados booleanos. No hay caché de acreditación.

Un Store anterior devuelve cierre/ausencia de marcador o una huella distinta.
Incluso Entry nuevo + host anterior con el marcador genérico correcto es
rechazado. Un fallo de desafío detiene la ejecución antes de consultar/crear el
pedido; no desencadena otro PUT ni un bucle de reinstalación.

## Delta e identidades exactas

Se conserva el mecanismo de actualización acotada del mismo workflow. El
candidato temporal tiene tres módulos; `checkout-store.mjs` reutiliza exactamente
los bytes ya revisados. El cambio nuevo del host es una sola línea de despacho.

| Módulo compilado | SHA-256 del candidato |
| --- | --- |
| `checkout-entry.mjs` | `87f90d44a7dc052a26a21dcd5c3697e1c462356498b5d18a92763ae5d3d359f3` |
| `checkout-store.mjs` | `ff71a6caa354900b742c5b4be0a2f9c06ed2116b4b64f9947ddceaa9de4a295d` |
| `messenger-store.mjs` | `0c15e827437c8b4daaa273e842cc7d09d8fce388d1db6e7b4c7d12ee44b566c9` |

Huella del runtime esperado:
`7c02a23aefb53f7bbef687c81754cdcea6ea26835978a2b30aa15820c4165353`.

SHA del delta `prueba-privada.patch`:
`3b2c61c91cf05bb63afcb581b01326bfe0d84608b3a574e24e4ccc5e38a65edd`.

El manifiesto conserva la identidad del candidato anterior en
`executed_candidate_preserved`, sus recibos y el acumulado **2/0/2**. La clave
continúa siendo `CT_PRIVATE_TEST_20261119_V1`. Autorización del candidato nuevo:
**false**; instalación y reversión restantes: **0**. No se reconstruyen permisos.

Los módulos ajenos al alcance y settings se conservan byte a byte del bundle
capturado. La recuperación específica sólo admite el candidato completo exacto
y settings idénticos, y restaura los tres módulos desde ese respaldo; toda deriva
detiene la escritura. Se validó la inversa exacta del parche. No hay rollback
global autorizado, nuevos bindings ni infraestructura. El mismo límite comprimido
del instalador original, inferior a 3.000.000 bytes, se exige antes de escribir.

## Validación nueva, sin repetir las 24 comprobaciones anteriores

**18 comprobaciones nuevas aprobadas**: 4 de Entry/DO real, 12 del desafío y del
control previo al POST, y 2 del delta/reversión/límite gratuito. Incluyen una
respuesta HMAC producida por el JavaScript real verificada en Python; nonce
antiguo, host antiguo, firma inválida y deriva bloquean el POST. Una respuesta
completada se reutiliza y la clave durable permanece intacta.

El handler del desafío ejecuta **0 SQL**, **0 lecturas de fuente**, **0 creaciones
de tablas/pedidos**, **0 limpieza** y **0 consumo de permisos**. La inicialización
existente del objeto no se modifica. Las pruebas acreditan ese handler después
de la inicialización normal; no afirman una auditoría nueva de todo el Worker.

```text
CHECKOUT_RUNTIME_CROSS_FIXTURE=/tmp/pr396-runtime-cross-proof.json node --experimental-vm-modules --test --test-name-pattern='^runtime:' automatizacion/tests/checkout-store-routing.test.mjs
CHECKOUT_RUNTIME_CROSS_FIXTURE=/tmp/pr396-runtime-cross-proof.json python automatizacion/revision-checkout/ventana-20261129/test-runtime-attestation.py
```

Esos comandos son locales: usan datos y token sintéticos; no acceden al Worker.
Los recibos originales, incluido el diagnóstico offline, conservan sus hashes.

## Continuación única de WORK

Este commit entrega el cambio revisable. **No se copia al wrapper operativo ni
se despacha un workflow.** No hay prueba privada completada ni runtime remoto
acreditado por esta preparación.

Para una intervención futura, el propietario deberá autorizar expresamente el
delta de tres módulos y un permiso nuevo de instalación/recuperación, manteniendo
el acumulado 2/0/2. WORK fijará el commit revisado, padre y revisión remota en el
mismo flujo existente; no reutilizará `0df12bb…` ni el permiso consumido.

El desafío de identidad no utiliza inventario y puede responder con la ventana
de pedidos vencida. **No la renueva ni habilita el POST.** Para la prueba de pedido,
WORK debe aplicar sus controles vigentes de fuente aprobada, integridad y vigencia.
R17 sigue siendo planificación comercial, no una aprobación nueva de este soporte.
Los pins y la ventana anteriores se conservan cerrados. Cambiar esa ventana
cambia las identidades: hay que recalcular huella y SHA del candidato definitivo,
fijarlos y revisarlos antes de autorizarlo, sin sustituir automáticamente una fuente.

Dentro de una única ejecución futura autorizada: validar base/respaldo/payload;
instalar el delta aprobado una sola vez; exigir desafío válido; exigir ausencia
concluyente o reutilizar recibo; exigir segundo desafío antes de un posible POST;
verificar persistencia/cancelación y efectuar sólo la recuperación específica
permitida. Un desafío fallido se registra con su código y conserva los registros
de recuperación. No se fuerza propagación ni se reinicia el objeto.

Compra pública cerrada: `CHECKOUT_CONFIG.enabled:false`, `deliveries:[]`,
`activar:false`, `datahub_scoped_content_enabled:false`. ALEX, #416, Fábrica,
SIGNATURE, inventario, receptor, Data Hub y Sincronización 593 permanecen intactos.
**Costo adicional: $0. Sin Ads.**
