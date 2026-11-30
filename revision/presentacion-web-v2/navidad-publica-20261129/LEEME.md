# Navidad publicada — comprobación pública

[PR 425](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/425), integrada por la orden del propietario «cambia la tematica de la web a navidad».

- Base: `4e7a085a72380323afc141ead6b505fcc7f5b8ff`.
- Fuente validada: `5d9b741fdca26e954248a930649ad9b36455b39d`; árbol `d878c8cd0da2bafc07aa61971682ce9af7971b29`, idéntico al árbol local probado. Archivos transferidos por la integración de GitHub y cotejados por SHA de Git, sin force.
- CI de presentación [46351870805](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/46351870805): correcto. Pruebas existentes: 46 + 1567 + 264 correctas.
- Integración: `7e2bdd085896cb4be86db8725844d6002c6d48ca`. Primer padre igual a la base; sólo siete archivos propios de presentación/index y el directorio de comparación.
- Fuente publicada: `6ef30cb2553838c79fb576665e1066e510ec9556`; frente a la integración sólo cambia el informe SEO automático.
- [Pages 46352109474](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/46352109474), intento 1: build, report-build-status y deploy correctos. Exportación multicanal, generación SEO y auditoría SEO también finalizaron correctamente.

[Tienda pública](https://conectatech-ec.github.io/?presentacion=navidad-v33#vitrina). [Comparación real antes/ahora](https://conectatech-ec.github.io/revision/presentacion-web-v2/navidad-20261129/), HTTP 200; selector de ocho vistas y 16 capturas comprobado.

294 comprobaciones públicas correctas en Chromium, en 320/360/390/600/768/900/1100/1440 px. Nueve recursos públicos verificados por SHA-256: index, CSS v33, config v14, portada v24, dos SVG navideños, banner promocional original, rótulo original y esfera original. Los recursos de la modalidad pública se descargan sólo por HTTPS desde github.io; no se sustituyen por archivos locales.

Se compara la publicación con la versión validada: tema y textos de vitrina, color/dimensiones/posición del encabezado, originales del logo y rótulo, detalle navideño, productos, metadatos, catálogo, destacados, diapositivas, fotografías, enlaces, regalo y pie. Sin desbordamientos. Avance automático sin pulsar play, controles manuales, compra WhatsApp con navegación interceptada sin mensajes, búsqueda por SKU, condiciones y ampliación del banner. Movimiento reducido respetado y cambio automático a identidad el 1 de enero con retirada de la decoración.

Navidad funciona desde el 29 de noviembre al 31 de diciembre en America/Guayaquil, sin servicios ni tareas nuevas. Precio, stock, SKU, fotografías, nombres comerciales, fechas reales, condiciones, fichas, URLs, 593, Data Hub, SIGNATURE y otras automatizaciones se conservan. Costo adicional $0.

Esta rama sólo conserva evidencia y no debe fusionarse ni desplegarse. La comparación/local de la fuente está en `revision/presentacion-web-v2/navidad-20261129/`. El runner público reproduce la prueba usando `NAVIDAD_REPO`, `NAVIDAD_QA_OUT` y `PLAYWRIGHT_PATH`; primero requiere la referencia local contemporánea `resultado-local.json` en el mismo directorio de salida. No reutilizar estos resultados para afirmar que una revisión futura está comprobada.
