> **Resultado ejecutado por WORK — 08/12/2026, Quito.** Diagnóstico offline48215741990: SUCCESS con el respaldo original16139850120, hashes concordantes, los seis booleanos de configuración del binding verdaderos, Store runtime todavía no identificado. Cero GET/PUT al Worker y cero POST sintéticos. Contadores2/0/2 y clave permanente intactos; las24 comprobaciones no se repitieron. Job original restituidodaf0c77791f245f4a6fcf4bba603b30bcc799c6b. Evidencia: `store-diagnostic.json` y `ejecucion-offline-48215741990.json`. Se coordinó soporte específico en comentario7538574128 para acreditar el runtime Store, sin tocar el binding correcto ni instalar por hipótesis. La planificación usa R17 del08/12, vigente hasta09/12 a las12:07:36 Quito. No se ha creado ni solicitado otro permiso de instalación.

> **Continuación preparada:** el [desafío del runtime Store](RUNTIME-PROPUESTA.md)
> incorpora 18 comprobaciones nuevas aprobadas. No se repite el diagnóstico offline.
> El candidato sigue sin permiso de instalación; WORK conserva la ejecución exclusiva.

# PR #396 — Entry responde; Store privado no identificado

Continuidad del 08/12/2026, Quito. Soporte preparado; **ninguna ejecución remota**.
La instalación permanente del checkout inactivo continúa terminada y conservada.
**Merchant Center ACTIVACION - WORK mantiene la única ejecución coordinada.**
La prueba privada sigue pendiente de un recibo satisfactorio.

## Evidencia conservada

Se utiliza el [recibo de WORK](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-7507351383),
la ejecución [47995792869](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/47995792869),
job `147238688457`, artefacto temporal `0df12bb1be8fd9dedd46e8bf46a9c022fbd45a7e`
y ejecutor `87c2650768805f077278242958f052a971bd41de`.

Los seis GET autenticados devolvieron JSON/503, `X-CT-PR396-Entry: CT_PR396_STATE_V1`,
sin `X-CT-PR396-Store` y sin `syntheticTest:true`. El ejecutor bloqueó correctamente
antes del POST. La recuperación final comprobó bundle/configuración originales,
compra pública 503, administración anónima 401 y ruta privada 404.

Los recibos originales no se editan:

| Archivo | SHA-256 |
| --- | --- |
| `resultado-46487571615.json` | `e8d85610d48482f398e645ee462b400e90d30774a2df25a0f9566b31f7cbbc86` |
| `resultado-47995792869.json` | `581d18d5420df277ee3ff957372a29d32d1b1bde60d555ea2aa0e7fde398846c` |
| `cierre-47995792869.json` | `7f51d33cc824c8e6f5db33d344729feac7cce0e854829ee29ca917efa6ca2e02` |

Contadores acumulados: **2 instalaciones / 0 POST sintéticos / 2 restauraciones**.
Permisos de instalación/restauración consumidos. Clave conservada:
`CT_PRIVATE_TEST_20261119_V1`. El presupuesto POST restante no autoriza otro PUT.

## Causa demostrada y límite del recibo

La prueba nueva ejecuta el `MessengerTestInbox.fetch` real y su despacho de checkout,
con SQLite sintético y dependencias ajenas aisladas. El host compilado conserva el
SHA acreditado `f77dd1a5e253beef8a52fdd3a43b01f4e995c68953566f7c3052c6eb099c3047`.
Se comparan dos grafos de módulos, sin red:

| Recorrido local | Resultado |
| --- | --- |
| Entry temporal → host real con Entry permanente anterior (`218f1495…`) | 503 `COMPRA_NO_HABILITADA`, marcador Entry presente, Store ausente; seis respuestas iguales a la firma registrada |
| Entry temporal → mismo host real con Entry temporal | 503 `PEDIDO_PRUEBA_NO_ENCONTRADO`, ambos marcadores, `syntheticTest:true`; cero pedidos y cero consumos de clave |

El Entry permanente delega `/web-checkout/private-test/verify` a `checkoutFetch`
con `CHECKOUT_CONFIG.enabled:false`. `settings()` devuelve `COMPRA_NO_HABILITADA`
antes de despachar la ruta. El Entry temporal intercepta esa ruta antes del cierre
público. Por tanto, una capa Store anterior reproduce el fallo sin que exista un
defecto en la cotización, stock o persistencia de pedidos.

Hay dos defectos demostrados en el diagnóstico del ejecutor:

1. `COMPRA_NO_HABILITADA` faltaba en la lista de errores seguros y se convertía en
   `UNRECOGNIZED`. El recibo perdió el código que permitiría confirmar este caso.
2. La excepción de cierre en `finally` reemplazaba el primer fallo del GET. El
   último `PRIVATE_ROUTE_CLOSURE_NOT_VERIFIED` no identifica la causa del GET503.

**No se afirma una causa de infraestructura no acreditada.** El cuerpo original
del 503 no está en el recibo ni en los logs conservados. El caso reproducido es
compatible con un Store anterior; la evidencia disponible no distingue un desfase
de versión de un binding a otro destino. `settled()` verifica contenido en la API
del proveedor, pero esa comprobación no acredita el código que ejecutó el DO.
No se justifica otra instalación por una suposición de propagación.

## Corrección específica preparada

Sólo cambia el ejecutor **propuesto** existente en
`ventana-20261129/ejecutor-renovado.py`; no se cambia el wrapper operativo ni un workflow:

- Registra `COMPRA_NO_HABILITADA` de forma explícita y segura. Si los seis GET
  acreditan Entry y el cierre público del Store sin marcador privado, termina con
  `PRIVATE_STORE_PUBLIC_GATE_ACTIVE`. Nunca interpreta ese 503 como ausencia.
- Mantiene los seis GET, presupuesto temporal, validaciones de identidad antes y
  después de cada GET y todos los requisitos del único POST. No amplía permisos.
- Registra `initial_failure` con fase/código y un historial `recovery_checks`.
  Distingue comparación, restauración y cierres. Una recuperación posterior
  satisfactoria conserva el fallo inicial y los fallos previos de recuperación.
- Comprueba, antes de un futuro PUT autorizado, que `MESSENGER_TEST_INBOX` sea el
  binding único de la clase existente `MessengerTestInbox` en el mismo Worker,
  sin otro script o entorno. Si la API no permite acreditarlo, bloquea; no retoca
  bindings ni crea recursos. Sólo registra booleanos.
- Añade al mismo ejecutor `--inspect-existing-backup`: inspección **offline** del
  respaldo cifrado ya existente de `47995792869`, fijado al SHA del recibo y al
  hash cifrado `31de2881abfe219666f46813f4aef81d2aa7c801c7efe82d625d6eb06e6c9b3b`.
  No crea `CFClient`, no consulta al Worker, no evalúa fuentes ni ejecuta permisos
  operativos. Escribe sólo `store-diagnostic.json`, sin alterar `receipt.json`,
  también ante fallo. No publica configuración, namespace IDs ni secretos.

No cambia ningún módulo instalable, artefacto aprobado, ventana, SHA de inventario,
clave, contador, bandera o autorización. Se preservan ALEX, #416, Fábrica,
SIGNATURE, receptor, Data Hub, inventario y Sincronización 593.

## Validación relacionada

Comandos locales, sin red ni recursos de pago:

```text
node --experimental-vm-modules --test automatizacion/tests/checkout-store-routing.test.mjs
python automatizacion/revision-checkout/ventana-20261129/test-store-diagnostic.py
python automatizacion/revision-checkout/ventana-20261129/test-existing-receipt.py
```

Resultado: **2 pruebas nuevas de integración real Entry/DO + 10 regresiones nuevas
del diagnóstico/recuperación + 12 controles afectados de GET/POST: 24 aprobadas**.
No se repiten las baterías generales ya acreditadas. Las regresiones incluyen
seis GET sin POST, preservación del error inicial tras fallo transitorio de cierre,
recuperación final sin otro PUT, rechazo de permisos consumidos, ocultación de
valores privados y aislamiento del modo offline incluso si falla.

## Continuación exacta para WORK

1. Conservar los recibos, claves, respaldos y cierre actuales. No aplicar el patch
   de ejecución histórico ni los permisos consumidos. Este commit no autoriza
   instalación, restauración, POST ni cambios en la rama piloto.
2. Reutilizar el artefacto cifrado ya subido por el run `47995792869`:
   `checkout-pr396-backup-sealed`, artifact ID `16139850120`. No obtener otra
   captura del Worker para esta comprobación. En el contexto original que ya
   dispone legítimamente del token de descifrado, usar el mismo ejecutor:

   ```text
   CHECKOUT_APPROVED_REPO=<checkout-del-PR-396> CHECKOUT_EXECUTION_OUTPUT=<directorio-del-respaldo-existente> python automatizacion/revision-checkout/ventana-20261129/ejecutor-renovado.py --inspect-existing-backup
   ```

   No copiar, solicitar ni imprimir el token. No se crea ni despacha un workflow
   para este soporte. La inspección y su ejecución quedan a cargo de WORK.
3. Adjuntar `store-diagnostic.json` al mismo PR. Si el binding no corresponde,
   queda probado el destino incompatible y se detiene sin cambiarlo. Si corresponde,
   queda descartado ese error de configuración; **no queda probada la propagación
   ni habilitado un pedido**. Mantener el bloqueo mientras no haya evidencia
   autenticada del Store privado correspondiente.
4. Toda continuación debe conservar el único coordinador y acreditar ambos
   marcadores más ausencia explícita, o reutilizar un recibo ya completado. El
   permiso durable consumido sin pedido sigue bloqueando. Ningún 404, cierre
   público, error desconocido o ausencia de marcador autoriza un POST.

Estado final de este soporte: **parche y reproducción entregados; causa del destino
histórico pendiente del diagnóstico offline; cero intervención remota**. Compra
pública cerrada; `activar:false`, `datahub_scoped_content_enabled:false`,
`CHECKOUT_CONFIG.enabled:false`, `deliveries:[]`; costo adicional **$0**.
