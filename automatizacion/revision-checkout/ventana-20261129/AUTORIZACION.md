# Prueba privada única ya autorizada — preparación vigente

Dirección General autorizó este mismo ensayo y los ajustes de ventana, inventario auténtico, rama y huellas. **No falta otra aprobación para ese alcance.** Este chat es el único ejecutor; el apoyo técnico no debe iniciar otra prueba ni intervención concurrente.

## Inventario y dependencia real

El corte del 28/11, secuencia 7, SHA `9f1b7d967fd37bec5a95d0b177fd6f5085e7fc41c0002f97efa7a4f8b244e4c6`, ya fue publicado y sus 441 referencias Merchant conciliadas sin diferencias. La lectura autenticada 46346203317 confirmó que el lector instalado consume ese mismo corte. La ventana y su vigencia ya vencieron: no se reingiere ni se prolonga.

El siguiente original está disponible: 181.994 bytes, generación interna 29/11/2026 21:42:23 Quito, SHA `3c2a267642015a25a3105632752a2bd2167cb75a4fbb4686cceae69d7710f657`, vencimiento real 30/11/2026 21:42:23 Quito. ZIP íntegro y estructura aceptada por el lector original; ADAP004 conserva stock11 y contado350/PVP402 centavos. La ejecución original 46347073341 se detuvo en `scripts/test-venta-cruzada.cjs:31` con «Falta módulo en ficha», antes de publicar. Main conserva R7. No falta otro Excel; falta que el flujo original corrija ese impedimento y publique el nuevo SHA. Coordinación: issue91 comentario7267894816.

## Paquete conservado

- Artefactos fijados en `7439ac8040d6fac4219f9bca145b3897015d4bb9`.
- Únicos módulos temporales: `checkout-entry.mjs` y `checkout-store.mjs`. Cambia sólo la fecha de cierre del entry respecto de la propuesta anterior; store y comportamiento no cambian.
- Ventana preparada hasta30/11/2026 21:37:23 Quito (`2026-12-01T02:37:23Z`); comenzar con al menos180segundos de margen adicional. No amplía las24horas del original. Antes de PUT se exige el mismo SHA oficialmente publicado, generación auténtica y condiciones de ADAP004.
- Misma clave `CT_PRIVATE_TEST_20261119_V1`: primero consultar la ejecución almacenada. Si ya existe una prueba íntegra y cancelada, verificar y reutilizarla sin crear otra. Cualquier estado ambiguo detiene la creación.
- Máximo un PUT temporal, un POST autenticado sintético y un PUT de reversión específica. La recuperación se ejecuta también si la prueba falla; no hay reintentos automáticos ni otra clave para evadir un ensayo consumido.
- Captura cifrada recuperable antes de escribir; comprobación exacta de los módulos originales, demás módulos, settings, revisión de rama y concurrencia. Se conserva el receptor reparado por#421 (`0b318288…`), el lector permanente y#416/#422.
- La preparación del wrapper cambia sólo el ref del artefacto en el job existente y su ejecutor. No se cambia el workflow original en el piloto mientras falte publicación. No se fusiona esta rama completa.

Finalizada la lectura, se retiró su auxiliar y se restauró exactamente el árbol original del piloto `f23a8e4763624990236ea3c8c065d25c20280e4c`, conservando #416/#421/#422. No queda otro job de diagnóstico. La revisión actual resultante es `611203db1cd56888895e0cc7c67bc75a7af77e89`: es el padre exigido por la preparación de ejecución. La revisión `c3dbc500…` del manifiesto/recibo corresponde a la lectura ya realizada, no a una autorización para sobrescribir una rama posterior. Si cambia el padre, volver a conciliarlo antes de escribir.

Al terminar deben acreditarse un registro sintético cancelado, cotización/confirmación/consulta separada/deduplicación, SHA originales de ambos módulos, compra pública503, administración anónima401 y ruta temporal404. Conservar sólo el registro sintético y los recibos sin credenciales ni datos de clientes. El envío ficticio deUSD5 no aprueba la tarifa comercial.

Validación nueva: cuatro comprobaciones del control previo de ejecución existente, sintaxis y parche/inversa exactos. Las suites históricas de fuente, checkout y políticas no se repitieron. Esta preparación no instala módulos ni crea pedidos.

El lanzamiento comercial requiere una decisión posterior y separada: publicación selectiva de web/políticas/compra, cobertura y calendario confirmados, tarifa real, lista final de SKU del mismo inventario vigente y retiro de exclusión Free_listings sólo para esa lista. Shopping_ads, nacional y transferencia permanecen deshabilitados. Costo adicionalUSD0.
