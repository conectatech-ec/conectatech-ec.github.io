# Cobertura de Merchant · R24 a R26

[Instrucción DG](https://github.com/conectatech-ec/conectatech-ec.github.io/pull/396#issuecomment-7659149127) · [Ejecución de WORK](https://github.com/conectatech-ec/conectatech-ec.github.io/actions/runs/50512608463) · [Recibo HTTPS](https://github.com/conectatech-ec/conectatech-ec.github.io/blob/cd0082e1ddeda723e9447ed3ceef3167e354b7c8/google-merchant/validacion.json)

| Fuente y control | Web | Únicos en XML | Disponibles | Agotados | Fuera | Δ contra R24 original |
|---|---:|---:|---:|---:|---:|---:|
| R24 original · 9173b66ea | 1247 | 478 | 428 | 50 | 769 | 0 |
| R24 simulación histórica con propuesta | 1247 | 1009 | 913 | 96 | 238 | +531 |
| **R26 HTTPS de WORK · cd0082e1d** | **1261** | **1006** | **908** | **98** | **255** | **+528** |
| R26 local · base 8128a5641 de WORK | 1261 | 1009 | 910 | 99 | 252 | +531 |
| R26 local · propuesta | 1261 | 1018 | 919 | 99 | 243 | +540 |

Los totales son distintos escenarios, nunca acumulables. R26 ya pasó las mil referencias técnicas en el productor aislado. Los destinos Free_listings y Shopping_ads siguen excluidos en cada artículo. La disponibilidad es binaria al corte. No se acredita aprobación, visibilidad ni clics de Google. Las cuatro prioridades TABL005, TABL006, TELF014 y TELF026 estaban incluidas y disponibles en ambos recibos.

[Cobertura por SKU](cobertura.csv) permite filtrar las 769 exclusiones por r24_original y las 14 incorporaciones posteriores por nuevo. Cada columna de resultado contiene disponibilidad si se incluyó o primer bloqueo. El lote orienta la revisión, sin crear reservas. [Portadas](portadas.csv) vincula los 548 casos con sus rutas, SHA-256 y registro de importacion/fotografia-publicada. Ambos archivos son evidencia estática sin efecto en el productor.

## Qué cambió

En R24 el contrato y SEO conservaban la imagen de la revisión histórica. La web aplicaba una portada posterior mediante el lector editorial. En los 548 SKU coinciden la URL de ficha, la ruta de portada efectiva, los bytes WebP y el medio aprobado de exportaciones/catalogo-ventas.json. El enlace al contrato es directo en 464 y pasa por portadas previas autorizadas en 84. Comparando SHA del maestro editorial y vigente, 416 conservan original y 132 tienen otro maestro registrado. Se contrastó el resultado con scripts/editorial-fotografia-efectiva.cjs y fotografia-direccion.cjs. Un cambio de maestro por sí solo no acredita identidad.

- WORK incorporó el comparador en 34c782063. El recibo HTTPS admite 523 de los 548, MICR30 del grupo de 193 y ocho altas nuevas. De los 478 iniciales permanecen 474. SOPO015, SOPO059 y SOPO060 salen por control de marca y TABL004 por HTTP 503. AUDI049 también devolvió 503. Ambos requieren HTTPS satisfactorio en el flujo habitual. HUB016 tiene una miniatura 300 × 200 que WORK ya trata en 8128a5641 sin reducir la exigencia de la portada.
- Este parche exige la publicación de la revisión aplicable, identidad, variante, titularidad autorizada, página, contrato y hash de la revisión visual original. Aísla las diferencias explícitas. En AUDI015 la variante SEO conserva azul y crema frente a blanco y azul. REL071 conserva borde dorado frente a gris/plomo. AUDI061 conserva AI frente a ANC. Producción puede conciliar los campos con sus correcciones ya documentadas, incluidas las del lote 076. No regenerar fotos ni invalidar la decisión del propietario. Los dos primeros estaban en el recibo de WORK. El tercero ya estaba fuera.
- Se recuperó el enlace perdido entre el informe HTTP del lote 067 y su QA pública de Chromium. Sólo se completa una copia en memoria cuando falta la referencia móvil y coinciden los dos informes fijados por SHA. Se comprueban SKU único, URL pública, portada histórica, HTML, HTTP, verificaciones, capturas móvil y escritorio y el validador original. Se conserva el GET actual de ficha y foto. Ninguna evidencia presente se sobrescribe.
- La propuesta aporta 11 altas locales sobre 8128a5641, nueve de imagen y dos de otros motivos, y retiene dos por variante. Saldo +9 con todos los artículos comunes idénticos. Frente al recibo HTTPS, la diferencia local de 12 incluye también los dos 503 y HUB016. Ninguna alta local sustituye el próximo recibo de WORK.

De los **548** pasan localmente **532**. Siguen pendientes 10 por QA del lote 066, tres por identidad y tres por marca (SOPO019, SOPO020, TARJ004). El lote 066 conserva informe HTTP pero falta vincular la evidencia pública de navegador y capturas de la misma revisión. No usar capturas locales ni HTML de otra versión.

## Relevo a Producción SKU

De **193** sin aprobación en R24, 191 carecían de contrato y de imageUrl. Los otros dos tenían contrato pendiente. Ninguno tenía medio empresarial aprobado en ese corte. En R26 cambió lo siguiente.

| Lote de cobertura.csv | SKU | Intervención en el flujo original |
|---|---:|---|
| conservar | 1 | MICR30 ya pasó HTTPS. |
| publicacion_local dentro de los 193 | 4 | ADAP095, AUDI004, JUGU162 y PADM004. Enlazar cierre público de la versión aprobada. |
| en_PR498 | 3 | TECL001, TECL027 y AUDI083 están en el lote 166. Evitar duplicación. |
| retomar_reserva | 4 | GADG003, JUGU155, MONI002, TELF015. Reutilizar resultados de fotografía de la cola compartida. |
| referencias_indexadas | 30 | Hay referencias en fuentes-drive-sku y cola-drive. Priorizar 27 con disponibilidad. Validar titularidad, SKU, variante y fotografía antes de cerrar el contrato de la ficha. |
| localizar_evidencia | 149 | 134 con disponibilidad. Sin referencia en esos índices. Buscar en fuentes originales por SKU y variante antes de solicitar material. |
| derechos_y_revision | 1 | TELF001 tiene derechos pendientes y calidad REVISAR. |
| identidad_en_conflicto | 1 | TELF012 mezcla Samsung A17 y Redmi A7 Pro. Mantener bloqueado. |

De los 186 sin contrato en R26, 164 tienen publicación editorial de texto con foto y hash vacíos y 22 carecen de esa entrada. Una referencia de Drive o el título publicado no acreditan una portada. Consultar importacion/editorial/publicados.json, importacion/fuentes-drive-sku.json, importacion/cola-drive.json y la cola compartida antes de tomar un SKU. Esta clasificación corresponde a la base fijada y no sustituye reservas activas.

De los **28 restantes**, AUDI005 y AUDI047 superan la validación local con QA 067. Quedan seis de QA 066, siete títulos (CHIP003 incluso cambia de operador), una restricción de marca, cuatro portadas con caja, cuatro identidades con discrepancias, dos cierres de publicación, MICR27 sin contrato y PROT003 con enlace inconsistente. Mantener los controles de marca y presentación.

## Reproducción y límites

- R24 web 7bcbee725d9870d9dfe88887517ee577a4da4c63 y feed 9173b66ea10eb9f0584b899eee435f99478857f9. R26 web e06b420cfba602be35c62a108843b962e385f111 y feed cd0082e1ddeda723e9447ed3ceef3167e354b7c8.
- Para reproducir localmente, usar la copia de lectura fuente-vigente del flujo original con el commit correspondiente. Ejecutar materialize_publication_evidence, las pruebas test_feed.py y preparar_fuente.prepare sobre un inventario temporal. Ejecutar generar.generate con ese inventario y salida temporal. El modo local omite la conexión pública. Comparar por g:id, disponibilidad, contenido, destinos, evidencias y exclusiones. Se aprobaron las 34 pruebas del generador. La copia de fuente R26 quedó sin diferencias en Git.
- SHA-256 del XML R26 HTTPS de WORK `0b048ad5ef8dffd49cceb561023fdc1a49d504d3531869b878fc36a03c10fe2b`. Simulación R26 `3e2c8ae31edead9328801005bcf6ed052cf87d38c240e602d3d3bf7007b1abab`. Simulación histórica R24 `00d10bf85bf9234c1c7fadc71d75c6c6e76f44d48eb7e12f5924f8549c79b232`.
- WORK conserva la única ejecución. Integrar el generador en la rama de integración puede disparar el flujo original. Coordinar con ese ciclo, sin segundo disparo. Verificar fuente vigente y HTTPS antes de contabilizar altas. No cambiar XML a mano ni activar comercio.
