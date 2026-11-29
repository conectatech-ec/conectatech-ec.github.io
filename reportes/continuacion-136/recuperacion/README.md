# Recuperación privada de las altas136

Estado original de esta copia: **26 de noviembre de 2026, 19:41:30 America/Guayaquil (UTC−05:00)**. Revisión de recuperación: **29 de noviembre de 2026**, sobre `main` `6fd38d05a159197251304cc2e7996168623b9678`.

Cuatro candidatos exactos: PARL017, MOUS047, PET001 y TECL034. Hay tres recursos aprobados: PARL017, MOUS047 y PET001. TECL034 conserva `verified.visual=false` y queda pendiente por fidelidad de las teclas; no tiene recurso aprobado en este paquete. No se cuenta como alta ni publicación.

El R7 inicial del 26 de noviembre, SHA-256 `a6b1797b33e6c69ed9b261a5d7cd05948730599a4e29df06958fb4306a147711`, quedó rechazado y no se usa. El flujo593 original publicó después el R7 de reemplazo: Reporte-Inventario.xlsx del 28 de noviembre de 2026; exportación original 22:24:27 Guayaquil (29 de noviembre, 03:24:27 UTC), secuencia7, 1601 SKU y SHA-256 `9f1b7d967fd37bec5a95d0b177fd6f5085e7fc41c0002f97efa7a4f8b244e4c6`. `main` y el XLSX empresarial descargado coinciden exactamente con ese recibo. Esto habilita la preparación selectiva; todavía no acredita la publicación web de estas tres altas.

Esta copia conserva el trabajo revisado para reanudarlo. No contiene el XLSX, originales privados, identificadores de Drive, enlaces firmados ni costos. No crea un motor, tarea, receptor, publicador ni despliegue nuevo. El guardado posterior en `archivo/**` corresponde al operador.

## Contenido

- `facts.json`: cuatro fichas comerciales revisadas; conserva el pendiente visual de TECL034.
- `recursos-locales.json`: metadatos, rutas públicas y SHA de los tres recursos aprobados. No regenerar sus maestros.
- `preparar-alta136.py`: helper selectivo de una sola activación; esquema completo de inputs en su documentación inicial. Usa la carpeta privada genérica `/tmp/conectatech-altas-136` y exige `--xlsx` explícito.

## Reanudación

El flujo593 original ya validó y publicó el R7 de reemplazo. **No reingresar el archivo, invocar observar593 o el publicador, ni modificar receptor, configuración, PIN o módulos originales.** Si la fuente publicada cambia otra vez, detener esta preparación y revisar la nueva fuente antes de cualquier escritura.

Recuperar los inputs privados legítimos en `/tmp/conectatech-altas-136`: estos tres archivos operativos y `referencias/SKU/refs.json` con sus originales de identificación y SHA. Usar el XLSX exacto desde una ruta privada expresada con `--xlsx`; este paquete no lo incluye. Conservar los recursos versionados `r136` y los maestros ya revisados mediante los mecanismos existentes. El recibo `reportes/continuacion-136/recursos-http.json` debe acreditar los tres tamaños de cada seleccionado, HTTP200 y SHA exacto.

Sólo después de que el estado y el corte globales acrediten R7, desde la raíz de la rama independiente y con una cabeza fresca revisada, simular únicamente los tres candidatos aprobados:

```bash
python /tmp/conectatech-altas-136/preparar-alta136.py \
  --sku PARL017 MOUS047 PET001 \
  --xlsx /ruta/privada/Reporte-Inventario.xlsx \
  --validador /ruta/privada/validador-original/normalizar_593.py \
  --base-head 6fd38d05a159197251304cc2e7996168623b9678
```

`--validador` es opcional: acepta el archivo original o su carpeta cacheada; sin él, `original_validator()` descarga y verifica sus cuatro módulos por los SHA originales. La simulación no modifica el repositorio. Después de revisar su resultado y cumplir todas sus guardas, el mismo comando con `--aplicar` prepara archivos locales; no publica.

El helper revisado exige el R7 de reemplazo exacto, reproduce íntegra su atestación de checkout y amplía la cobertura con las funciones originales. Conserva firmas previas, tiempos, secuencia y validadores. Actualiza únicamente la fila CSV preexistente de PARL017, añade los otros seleccionados, preserva los valores ajenos y `loteActual062`, y calcula incrementos dinámicos `+3` desde la base fresca. No inventa las columnas593 J/K ni agrega campos de estado. La versión original del helper quedó verificada por SHA `1c5de11be32512ac9d42b4120783dfe3f04bdfddf65e6f10bcf62b38cf35929e` antes de esta actualización de anclajes.

Continuar con los mecanismos originales: compilar editorial, generar sólo los tres PDP seleccionados, validar contratos con el manifiesto136 y completar QA móvil, HTTP/Chromium públicos y CI de cabeza final. Registrar fechas o prioridad sólo después de esas pruebas. Conservar la selección comercial inicial de Recomendados. La preparación y el archivado no acreditan publicidad ni publicación.

Esta activación136 es única: después de aplicarla, no reutilizar el helper para añadir TECL034 ni sobrescribir sus informes o backup. Mantener ese pendiente para un lote independiente revisado.

Ajuste de precisión comercial: la referencia no confirma si se incluye un collar. La unidad descrita es un localizador; no afirmar inclusión ni exclusión de accesorios que no están documentados. La imagen aprobada muestra sólo el dispositivo.
