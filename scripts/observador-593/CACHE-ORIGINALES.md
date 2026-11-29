# Caché autenticada de originales del publicador 593

El helper conserva originales cifrados por SHA en los artefactos existentes de
GitHub Actions. Es una caché de ejecución: no es otro inventario, receptor,
normalizador o publicador. El canónico publicado determina qué SHA puede
restaurarse como previous.xlsx; el CLI original conserva todas sus validaciones.

No requiere npm, credenciales nuevas ni servicios. Node 22, PILOT_TOKEN existente
y GITHUB_TOKEN con actions: read en este repositorio. Se recomienda retención
14 días; el helper limita los artefactos activos ct593-source- a 8 MiB y no
descarga ni empaqueta otro original si no puede acreditar presupuesto disponible.
Nunca activa facturación. Si falta un artefacto anterior, no fabrica el XLSX:
el normalizador original determina si puede continuar o debe retener el corte.

## Inserción en el workflow original

Después de publisher-entry.py begin con steps.source.outputs.ready == 'true'
y antes del paso original de validación/aplicación:

1. node integration/scripts/observador-593/source-cache.mjs lookup --repo "$GITHUB_WORKSPACE" --work "$RUNNER_TEMP/ct593-input" --sha "$SOURCE_SHA256"
2. Si previous_artifact_id no está vacío, actions/download-artifact@v4 con
   artifact-ids, run-id: previous_artifact_run_id, github-token: github.token,
   repository: conectatech-ec/conectatech-ec.github.io y
   path: $RUNNER_TEMP/ct593-previous-artifact.
3. restore con los mismos tres argumentos y además
   --restored "$RUNNER_TEMP/ct593-previous-artifact" --artifact-id "$ID".
4. pack con los mismos tres argumentos y
   --transport transport/automatizacion/central-http.mjs.
5. Si pack_required == 'true', subir solamente
   $RUNNER_TEMP/ct593-input/source-cache/sealed.json mediante el upload existente,
   nombre source_artifact_name, retención 14 días y if-no-files-found: error.
6. Continuar el paso original; previous.xlsx queda fuera del checkout con modo
   0600. No modificar el normalizador, mutex, CAS o finalización del recibo.

Los pasos Node reciben los env estándar del runner, CF_FREE_ONLY_CONFIRMED=true,
GITHUB_TOKEN y PILOT_TOKEN. El transport es el central-http original fijado en
el workflow; stdout privado se captura y jamás se copia al log.

lookup emite previous_artifact_id, previous_artifact_run_id,
previous_artifact_digest, source_cache_exists, cache_upload_allowed y
source_artifact_name. pack emite pack_required, source_artifact_name y
sealed_sha256. El fichero cifrado usa AES-256-GCM, HKDF-SHA256, sal/nonce aleatorios
y SHA como AAD; no contiene claves ni bytes del Excel en claro. La autenticación
de GitHub no se reenvía a otros dominios. Al restaurar se exige origen del workflow
original, mismo repositorio/rama, artefacto vigente y digest estable; después se
verifican la etiqueta GCM y el SHA íntegro del XLSX.

Un artefacto creado antes de la validación contiene únicamente bytes originales
autenticados: nunca acredita aprobación. Sólo el SHA del estado publicado puede
seleccionarse después como anterior.

## Verificación aislada

node scripts/observador-593/test-source-cache.mjs

19 casos: cifrado y alteraciones, alcance/autenticación, procedencia de artefactos,
cero descargas con caché, presupuesto, reserva, restauración exacta, avance de base
y rechazo de symlinks. No lee Excel comercial ni llama a servicios.
