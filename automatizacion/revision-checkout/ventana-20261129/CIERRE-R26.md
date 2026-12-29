# PR 396 · Cierre administrativo de R26

## Estado acreditado

[Trabajo 155868193551](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/50515257722/job/155868193551) · [Recibo original](../resultado-50515257722.json) · [Restauración](https://github.com/conectatech-ec/conectatech-ec.github.io/commit/8e3b931382b47824e732cd2369918ff45cd8bfd3)

El primer control de cierre terminó a las 17:09:11 UTC del 19 de diciembre. La primera lectura de la puerta administrativa no satisfizo el predicado exacto. El paso independiente terminó a las 17:09:13 y acreditó el paquete original sin otra escritura. El 503 de compra cerrada, el 401 anónimo y el 404 de la ruta temporal acompañan la verificación de cuatro módulos y la conservación de los restantes y de los ajustes. Los árboles de 61e3b0a17 y 8e3b93138 coinciden en f14af6dc089e55e5a6e813ee8b1c1204f574fbb1.

El trabajo conserva failure y el recibo BLOCKED. La creación sintética, la prevención de duplicados, la cancelación y la restauración ya se acreditaron. Consumo final 5/1/5, sin permisos disponibles. Esta conciliación sólo acredita el estado al cierre de esa ejecución.

## Defecto y límite de la evidencia

El ejecutor comprobaba la restitución del paquete y hacía una sola lectura autenticada de la puerta administrativa. Una respuesta distinta de la esperada terminaba el paso y se perdía el diagnóstico de esa lectura. El recibo carece del estado HTTP y los encabezados de ese primer control. Una entrada temporal todavía servida durante la propagación reproduce el fallo localmente. Queda indeterminado qué respuesta concreta recibió R26.

## Corrección entregada a WORK

El parche inerte se aplica y revierte en un directorio temporal sobre el ejecutor de revisión sellado por SHA-256 en autorizacion-prueba-renovada.json. Se conservan intactos la revisión histórica, el ejecutor, los permisos y las rutas. La variante ejecutada en R26 sólo difiere en los límites de la autorización ya consumida.

- Para una futura recuperación expresamente autorizada del mismo protocolo, la primera señal de cierre válida sigue siendo el 503 exacto de la puerta original con JSON, no-store, no-referrer y sin marcas temporales.
- Sólo una prueba del candidato esperado, con desafío nuevo, firma válida, huella exacta y modo lectura, permite esperar. Máximo tres GET administrativos en 45 segundos, con pausas de 2 y 4 segundos, comprobación del paquete y ajustes antes y después de cada lectura y margen de autorización para cualquier lectura adicional. Una respuesta inesperada detiene el proceso.
- Sólo tras el cierre exacto se verifica la retirada de la ruta temporal con un GET de desafío, 404 y cuerpo y política esperados. Se vuelve a cotejar el paquete. Queda evidencia acotada del estado, marcas y comprobaciones sin cuerpo bruto, secreto, firma ni desafío.
- El control no cambia la política de escritura, no añade un POST ni reinstala. No aplicar al Worker abierto ni usar el 503 de este protocolo como prueba de que una compra pública funciona.

## Validación sin red

Desde este directorio, en una copia con el historial y las dependencias originales de PR 396, ejecutar `python3 -B test-cierre-r26.py`. La prueba usa el transporte interceptado de test-entry-404.py y comprueba la reversibilidad del parche, el recibo sellado, el cierre inmediato y diferido, la firma y el desafío, la deriva, los límites temporales y el rechazo de respuestas ambiguas. No ejecutar los parches de instalación ni regenerar la ventana R26.
