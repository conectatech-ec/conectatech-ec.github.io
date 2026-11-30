# Original anterior autenticado del publicador 593

El estado comercial publicado sigue siendo la autoridad para seleccionar el SHA
del Excel anterior. Este helper no interpreta productos, fechas, precios o stock;
esas validaciones pertenecen al mismo normalizador y publicador originales.

`datos-593/original-validado-cifrado.json` conserva únicamente el último original
validado como contenedor AES-256-GCM/HKDF-SHA256, protegido por `PILOT_TOKEN`
existente. Su SHA está autenticado como AAD. El repositorio nunca recibe el XLSX
en claro, claves ni credenciales. Al restaurarlo, los bytes descifrados se escriben
sólo fuera del checkout, con modo0600 y SHA exacto del estado publicado.

Este respaldo persistente no depende de la retención de14d de los artefactos.
Cuando existe el respaldo actual, no se consultan ni descargan artefactos. Los
artefactos anteriores siguen siendo compatibles si el archivo persistente falta;
se exige origen del mismo workflow/repositorio/rama, vigencia, digest estable,
autenticación GCM y SHA del original. Sin ninguno de los dos originales auténticos
el flujo se detiene con `SOURCE_CACHE_PREVIOUS_BACKUP_UNAVAILABLE`, sin fabricar
un Excel, usar un corte anterior ni omitir validaciones.

## Arranque

Antes de instalar, el respaldo auténtico del último corte publicado debe cifrarse
con la clave privada existente, verificarse contra el SHA registrado e incorporarse
al archivo persistente. La primera comprobación real es una restauración de ese
respaldo; no se reingresa ni se republica el corte para probarlo. La recuperación
del mismo corte conserva los bytes cifrados, sin descargas ni rotación innecesaria.

## Workflow original

Después de `publisher-entry.py begin`, manteniendo su reserva original:

1. `source-cache.mjs lookup --repo ... --work ... --sha ...` emite
   `previous_source=mirror|artifact`. Para un artefacto emite además ID,runID y
   digest. El modo `mirror` no hace solicitudes de metadatos de artefactos.
2. Si es artefacto, `download-artifact@v4` requiere `artifact-ids`, `run-id`,
   `github-token`, repositorio exacto y una carpeta temporal fuera del checkout.
3. `restore` usa sólo los tres argumentos base para el respaldo persistente;
   para artefactos se añaden `--restored` y `--artifact-id`. El SHA debe coincidir
   con `estado-ultimo-corte.json`, aunque el propietario reemplace el Excel de
   entrada y aunque los artefactos ya hayan caducado.
4. `pack --transport transport/automatizacion/central-http.mjs` prepara
   `source-cache/sealed.json` del original ya recibido. No vuelve a descargarlo
   si el publicador lo tiene. `mirror_prepared=true` acredita preparación cifrada;
   no acredita aprobación comercial. `pack_required` controla sólo el upload
   opcional de artefactos, sujeto al presupuesto8MiB y retención14d.
5. Ejecutar el `prepare` ORIGINAL. Sólo después de su aprobación, y antes de
   aplicar el corte, ejecutar `publish-mirror` con los mismos tres argumentos.
   Exige candidato y reserva preparados, SHA de origen, precedente y lease
   exactos. Sólo escribe el archivo cifrado fijo; los originales en claro quedan
   privados. Un error de validación no reemplaza el respaldo vigente.
6. Aplicar y exportar con los comandos originales. Antes del commit ejecutar
   `assert-current` con el SHA del canónico: exige identidad triple entre
   estado,canónico y respaldo cifrado. Es una comprobación local de cabeceras,
   no otro validador comercial, y no requiere clave privada.
7. Incluir únicamente `datos-593/original-validado-cifrado.json` junto al corte
   y estado originales en el MISMO commit y CAS. Conservar mutex y finalización
   del recibo originales. Así no se publica un estado nuevo con respaldo viejo.

Los modos privados están limitados a la rama piloto autorizada, cuenta/repositorio
originales y `CF_FREE_ONLY_CONFIRMED=true`. `assert-current` también permite la
ruta original de publicación de main, incluso sin input de fuente y sin secretos;
ese contexto de sólo comprobación no permite las operaciones privadas.

No se requieren npm, otro receptor, cron, base comercial, servicio o credencial.
Los valores de PILOT_TOKEN/GITHUB_TOKEN no se imprimen. GitHubtoken sólo necesita
`actions: read` para los artefactos de este repositorio. La ruta actual persistente
evita ese consumo en el caso normal y el presupuesto desconocido impide nuevas
cargas opcionales, sin omitir el normalizador original.

## Pruebas de la versión final

```
node scripts/observador-593/test-source-cache.mjs
node scripts/observador-593/test-source-mirror.mjs
```

19casos de cifrado, autenticación, artefactos, presupuesto, reservas y rutas;
25casos de arranque, ausencia/caducidad de caché, integridad, anti-retrocesos,
publicación atómica y recuperación idempotente. Sólo usan datos sintéticos;
no leen inventario real ni ejecutan publicaciones.
