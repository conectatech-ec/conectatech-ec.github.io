> **Intervención autorizada consumida — 10/12/2026.** Ejecución48612697994: Store no acreditado,503COMPRA_NO_HABILITADA; cero POST sintéticos. Acumulados3/0/3. Los cuatro módulos originales y el cierre público se restauraron y verificaron; no hay permiso restante de instalación/reversión. La propuesta siguiente se conserva como historial. La única operación nueva preparada es una lectura adicional de metadatos, aún no autorizada, en `../soporte-store-48612697994/LECTURA-PROPUESTA.md`.

# Autorización técnica específica — una intervención combinada PR #396

**Preparado; autorización pendiente. No instalado.** Artefactos `298de07d62f9e438c247d1ac84e20a5a6ce39401`.

Se solicita una sola instalación temporal y una sola recuperación específica de los cuatro módulos de la tabla, con hasta el único POST sintético restante de ADAP004 (una unidad, datos ficticios). El desafío autenticado de almacenamiento y el ensayo completo se realizan dentro de esa misma ejecución. No se hace otra instalación sólo para diagnosticar.

## Por qué son cuatro módulos

La solución CODEX8d7525501 de acreditación Store (18 comprobaciones conservadas) añade la firma HMAC y un gancho antes de cleanup en el host existente. La ventana renovada cambia la huella esperada.

La lectura autenticada48466363704 comprobó las identidades actuales, pero R20 no pudo pasar el lector. La comprobación acotada48466728465 demostró el código exacto `SHARED_HUB_ATTESTATION_PRODUCT`: TELF001 tiene stock negativo auténtico en R20. El verificador de la proyección rechaza ese registro antes de alcanzar el aislamiento por producto que ya existe. No se cambia ningún dato del inventario.

El cuarto módulo, shared-hub.mjs, requiere únicamente dejar que ese entero del corte validado participe íntegramente en la comprobación criptográfica de la proyección. La validación por SKU `row.stock<0 → SHARED_STOCK_INVALID` y la exclusión posterior del checkout siguen intactas. Los hashes de integridad, identidades, precios, fechas y cobertura se conservan. En memoria, con los seis módulos instalados capturados, el candidato aceptó R20, excluyó TELF001 y devolvió900 SKU disponibles, con ADAP004 a11 unidades /350centavos contado /402centavos PVP. No son900 fichas Google aprobadas ni un cambio de los922 históricos o los36 aislados.

El ajuste lector se incorpora y se restaura dentro del mismo PUT de cuatro módulos. El lector instalado no se reinstala por separado. ALEX, receptor, #416, Fábrica, SIGNATURE y demás módulos/configuración se conservan desde la captura viva; no se sustituyen desde una rama antigua.

## Delta autorizado a revisar

| Módulo | SHA-256 compilado temporal |
| --- | --- |
| checkout-entry.mjs | `795ce9c87b455865f5c1692b37d1e013c665495a8a659b48cbf5c19e763c8b0a` |
| checkout-store.mjs | `ff71a6caa354900b742c5b4be0a2f9c06ed2116b4b64f9947ddceaa9de4a295d` |
| messenger-store.mjs | `0c15e827437c8b4daaa273e842cc7d09d8fce388d1db6e7b4c7d12ee44b566c9` |
| shared-hub.mjs | `c063dedaf0482e653f2bf6f1e7e2794713e3069873466483f6e8abf0e176d9f2` |

Delta de módulos SHA-256: `b2eee2174de3dc777f0c867bebe416b4ca1d39c19b5c26dd0412029c4b1c03ab`.
Huella del código Store realmente cargado: `3f1ee3a413d2fd70cb7caccdee07d56ee04e5f33efd29de7e953541bd2b3a596`. Los hashes de bytes completos se comprueban por separado.
Ejecutor SHA-256: `c0a97e7d7372929c32346f4394828f5edc751b57390b0a4f4a2ae1722a2b8b00`.
Parche del ejecutor/workflow: `c66f6abecb6513084fe772f76538b385930408af851bc29c2b2f0751c6bdda80`.
Padre de ejecución preparado: `1f316091686144a78a801cbd06ff94d5ff9385fd`; sólo se proponen el wrapper original y el ref de artefactos del mismo job. No se ha aplicado ese cambio a la rama piloto ni al Worker; no se fusiona el PR completo.

## Fuente y ventana auténticas

- Corte oficial09/12/2026, secuencia20; SHA `6dc387eaa73ace6a3aa4255573f43d04993efb2e3a794241d8525cbbb58251ed`.
- Generación:09/12/2026 22:14:29 Quito. Vencimiento original:10/12/2026 22:14:29 Quito.
- Ventana del ensayo hasta10/12/2026 22:09:29 Quito; último inicio10/12 22:06:29, manteniendo180s de margen y cinco minutos antes del vencimiento de fuente.
- Se revalidan fuente, ADAP004, identidades, ausencia de concurrencia y respaldo recuperable antes de cualquier PUT. Si cambian o caducan, detener; no cambiar fechas ni reutilizar una aprobación para identidades distintas.

## Presupuesto y recorrido único

Los recibos anteriores quedan intactos: acumulados **2 instalaciones /0 POST sintéticos /2 reversiones**. No se reinicia el permiso durable ni la clave `CT_PRIVATE_TEST_20261119_V1`.

Se solicita exactamente **1 PUT de instalación adicional, hasta1 POST sintético restante y1 PUT de reversión adicional**. Máximos acumulados después de aprobar: **3 /1 /3**. Este documento y el manifiesto mantienen autorización false.

1. Respaldar cifrado y validar los cuatro módulos y bundle/settings completos.
2. Instalar una vez el delta fijado. Compra pública, entregas y pagos siguen cerrados.
3. Exigir desafío con nonce fresco, HMAC válido y huella real Store coincidente, sin SQL ni lecturas de inventario del desafío.
4. Consultar el ensayo existente. Reutilizarlo si ya es único, completo y cancelado. Sólo una ausencia explícita y acreditada permite avanzar. Un404, un503 ambiguo, un permiso consumido sin pedido, firma incorrecta o huella anterior bloquean creación.
5. Antes del único POST, exigir otro desafío fresco. Cotizar, confirmar con datos ficticios, consultar persistencia, deduplicar y cancelar; conservar un solo registro sintético cancelado.
6. Restaurar específicamente los cuatro módulos incluso ante fallo; comprobar sus SHA originales, bundle/settings completos, compra pública503, administración anónima401 y ruta temporal404. No hay rollback global ni bucle de reinstalación.

No se envían mensajes, despachos ni cobros. Los5USD son una fixture del ensayo, sin aprobar tarifa comercial. Fichas y Ads no se activan. Costo adicional autorizadoUSD0.

## Verificación de la preparación

Se conservan las18 comprobaciones de CODEX y las24 anteriores sin repetirlas. Se añadieron cinco comprobaciones del presupuesto2→3, rechazo de reinicio y recuperación indebida, firma JavaScript real aceptada por el verificador Python con la huella renovada y delta mínimo del lector. Se derivó además la huella con la clase real candidata y se verificó cierre exacto de ventana sin SQL ni lecturas de fuente. Ambos parches y sus inversas son exactos.

La compatibilidad R20 y exclusión de TELF001 se comprobaron sólo en memoria; los dos controles GET de preparación no efectuaron PUT ni POST sintéticos. El job y wrapper originales quedaron restituidos. **La instalación y la prueba remota del paquete final siguen pendientes de esta autorización específica.**
