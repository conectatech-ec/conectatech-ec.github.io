#!/usr/bin/env python3
"""Exportador de solo lectura. No importa ni ejecuta generadores del catálogo."""
import argparse
import concurrent.futures
import csv
import hashlib
import html
import io
import importlib.util
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from contextlib import contextmanager
from collections import Counter
from decimal import Decimal, InvalidOperation
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from PIL import Image

BASE = 'https://conectatech-ec.github.io'
NS = 'http://base.google.com/ns/1.0'
ET.register_namespace('g', NS)
PUBLICATION_HELPERS = ('scripts/validar-contrato.py', 'scripts/reglas_sku.py', 'scripts/presentacion_sellada.py', 'scripts/claridad-tecnica-comercial.cjs')


# Fotografía de Dirección, mismo orden de sustitución que usa la web.
# Nunca se ejecuta el controlador ni se modifican el contrato o la galería.
DIRECTION = 'scripts/fotografia-direccion.cjs'
DIRECTION_SHA = '4c30afbc61df936c41fad0d2f0db677b4cc0b88edb9aba9b6e16eeefc623557f'
PRESENTATION = 'exportaciones/catalogo-ventas.json'


QA67 = 'reportes/lote-067/qa-publica-recuperada/movil.json'
QA67_SHA = '8e804a4d717c4667126dae0d509f61545124859d316cfd6562fa7784bcf1eb0a'
HTTP67 = {'archivo': 'reportes/lote-067/http-publicacion-recuperada.json',
          'sha256': 'b6e1251059fc78e8bad4105069c0d3425737a1119734cb1c48e547148f340953'}


def with_mobile(root, contract):
    """Join the original public QA by SKU only for the exact historical HTTP report."""
    checks = contract['validaciones']
    if 'movil' in checks or checks.get('publicacion_http') != HTTP67:
        return contract
    path = root / QA67
    if path.resolve() != path.absolute() or not path.is_file():
        return contract
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != QA67_SHA:
        return contract
    report = json.loads(raw)
    rows = [r for r in report['resultados'] if r.get('sku') == contract['sku']]
    if report['base'] != BASE or len(rows) != 1:
        return contract
    row = rows[0]
    if (row.get('estado') != 'VERIFICADO' or row.get('errores') != [] or row.get('http') != 200
            or row.get('solicitado') != contract['sku'] or row.get('url_comprobada') != row.get('url')
            or row.get('sha256_html') != row.get('sha256_html_local')
            or row.get('url') != contract.get('url_publica') or not row.get('escritorio')
            or row.get('imagen', {}).get('src') != BASE + contract['imagen_principal']
            or not row.get('verificaciones') or not all(x is True for x in row['verificaciones'].values())):
        return contract
    # publication_verified still requires both PNG hashes, HTTP images and identical HTML.
    return dict(contract, validaciones=dict(checks, movil=row))


def verify_cover_identity(contract, seo, record):
    """Contrastar la identidad editorial con el contrato que autorizó la foto anterior."""
    checks = contract['validaciones']
    identity = checks['identidad']
    visual = checks.get('revision_visual', {})
    if (not contract.get('variante') or identity.get('variante_verificado') is not True
            or (identity.get('marca_verificado') is not True and identity.get('marca_no_declarada') is not True)
            or (identity.get('modelo_verificado') is not True and identity.get('modelo_no_declarado') is not True)
            or contract.get('titulo_comercial') != seo.get('nombre')
            or not contract.get('tipo') or contract['tipo'] != seo.get('tipo')
            or any(seo.get(field) and seo[field] != contract.get(field) for field in ('marca', 'modelo', 'variante'))
            or seo.get('fuenteVerificacion') != 'importacion/contratos/' + contract['sku'] + '.json'
            or local_url(record.get('pagina')) != contract.get('url_publica')):
        raise ValueError('identidad_portada_pendiente')
    if (contract.get('derechos_imagen', {}).get('estado') != 'AUTORIZADO'
            or visual.get('estado') != 'VERIFICADO'
            or not re.fullmatch('[a-f0-9]{64}', visual.get('sha256_maestro', ''))
            or visual['sha256_maestro'] != seo['imagenProfesional'].get('sha256_original')):
        raise ValueError('maestro_portada_no_acreditado')


def direction_files(data):
    if hashlib.sha256(data).hexdigest() != DIRECTION_SHA:
        return []
    return re.findall(r"'(importacion/fotografia-publicada/direccion-[0-9]+-[0-9]+\.json)'", data.decode())


def published_covers(root, *, inventory=None):
    """Sólo decisiones visuales ya publicadas en la misma revisión de 593."""
    # Al preparar el checkout se pueden sondear fuentes opcionales. Al generar
    # nunca convertir una dependencia común ausente en cientos de bajas de SKU.
    def unavailable(reason):
        if inventory is not None:
            raise SourceIntegrityError(reason)
        return {}

    if not (root / DIRECTION).is_file() or not (root / PRESENTATION).is_file():
        return unavailable('portadas_fuente_comun_ausente')
    controller = (root / DIRECTION).read_bytes()
    paths = direction_files(controller)
    if not paths:
        return unavailable('portadas_controlador_no_acreditado')
    state = json.loads((root / 'datos-593/estado-ultimo-corte.json').read_bytes())
    sales = json.loads((root / PRESENTATION).read_bytes())
    view = sales.get('presentation') or {}
    if not (sales.get('presentation_status') == 'PRESENTATION_READY'
            and view.get('cut_date') == sales.get('fecha_corte') == state['fecha_corte']
            and view.get('source_sha256') == sales.get('fuente_sha256') == state['origen_sha256']
            and re.fullmatch('[a-f0-9]{64}', state['origen_sha256'])):
        return unavailable('portadas_presentacion_desfasada')
    if inventory is not None and (inventory.get('fecha_corte') != state['fecha_corte']
                                  or inventory.get('sha256_xlsx_privado') != state['origen_sha256']):
        raise SourceIntegrityError('portadas_inventario_desfasado')
    if inventory is not None and (not isinstance(view.get('products'), dict) or not view['products']):
        return unavailable('portadas_presentacion_vacia')
    allowed = set(re.findall(r"'([A-Za-z0-9_-]+)'", controller.decode().split('const allowed=new Set(')[1].split(');')[0]))
    selected = {}
    for path in paths:
        # No volver a un registro anterior si falta una revisión de Dirección.
        if not (root / path).is_file():
            return unavailable('portadas_registro_incompleto')
        raw = (root / path).read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        registry = json.loads(raw)
        for sku, row in registry['productos'].items():
            if registry.get('publicacion_verificada') is not True:
                selected.pop(sku, None)  # Nunca retroceder a una portada anterior del SKU.
            elif sku in allowed:
                selected[sku] = (row, view['products'].get(sku, {}).get('approved_media'), path, digest)
    return selected


def covers_for_cut(root, products, seo, inventory):
    changed = {p['sku'] for p in products
               if seo.get(p['sku'], {}).get('comercialVerificado') is True
               and seo[p['sku']].get('imagenPendiente') is False
               and p.get('imageUrl') and seo[p['sku']].get('imagen')
               and p['imageUrl'] != seo[p['sku']]['imagen']}
    if not changed:
        return {}
    covers = published_covers(root, inventory=inventory)
    registered = changed.intersection(covers)
    if not covers:
        raise SourceIntegrityError('portadas_registro_vacio')
    media = (covers[sku][1] for sku in registered)
    if len(registered) > 1 and not any(isinstance(m, dict) and m.get('url') and m.get('sha256') for m in media):
        raise SourceIntegrityError('portadas_sin_medios_en_presentacion')
    return covers


def cover_bytes(root, sku, version):
    url = version['url']
    if not re.fullmatch('/imagenes/' + re.escape(sku.lower()) + '/[A-Za-z0-9_.-]+[.]webp', url):
        raise ValueError('ruta_portada_no_admitida')
    path = root / url.lstrip('/')
    if path.resolve() != path.absolute():
        raise ValueError('ruta_portada_no_admitida')
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != version['sha256']:
        raise ValueError('hash_fotografia_no_coincide')
    return data


def replacement(root, sku, old, current, approval):
    if not approval:
        raise ValueError('imagen_no_coincide')
    row, media, path, digest = approval
    photo = row.get('imagenProfesional') or row.get('portada_conservada_profesional') or {}
    versions = photo.get('versiones', {})
    target = versions.get('1200', {})
    previous = [row['portada_anterior'], *row.get('portadas_previas_autorizadas', [])]
    if not (row.get('sku') == sku and row.get('revisado_visual') is True and row.get('autorizacion')
            and any(v.get('url') == old['url'] and v.get('sha256') == old['sha256'] for v in previous)
            and photo.get('posicion') == 1 and photo.get('contiene_caja') is False and photo.get('revision_visual')
            and set(versions) == {'1200', '600', '300'} and target.get('url') == current
            and media and media.get('url') == local_url(current) and media.get('sha256') == target.get('sha256')):
        raise ValueError('imagen_no_coincide')
    cover_bytes(root, sku, old)
    # Sólo la portada se envía a Google. La miniatura puede ser 300 × 200.
    for size in ('300', '600'):
        variant = versions[size]
        with Image.open(io.BytesIO(cover_bytes(root, sku, variant))) as thumb:
            if (thumb.format != 'WEBP' or thumb.width != int(size)
                    or thumb.size != (variant.get('ancho'), variant.get('alto'))
                    or not 0 < thumb.height <= 1200):
                raise ValueError('miniatura_no_coincide')
            thumb.verify()
    data = cover_bytes(root, sku, target)
    picture(data)
    return local_url(current), data


def publication_reference(root, evidence, suffixes=('.json',)):
    """Accept only hashed report artifacts inside the source checkout."""
    if not isinstance(evidence, dict) or not re.fullmatch(r'[a-f0-9]{64}', str(evidence.get('sha256', ''))):
        raise ValueError('publicacion_sin_hash_valido')
    relative = evidence.get('archivo')
    if (not isinstance(relative, str) or not re.fullmatch(r'reportes/[A-Za-z0-9_./-]+', relative)
            or Path(relative).suffix not in suffixes
            or any(part in ('', '.', '..') for part in relative.split('/'))):
        raise ValueError('ruta_publicacion_no_admitida')
    dest = Path(root).resolve() / relative
    if dest.resolve() != dest:
        raise ValueError('ruta_publicacion_no_admitida')
    return relative, evidence['sha256']


class SourceIntegrityError(ValueError):
    """Global failure: the isolated source checkout no longer matches its commit."""


class PublicationDataError(ValueError):
    """A source report for one candidate cannot establish publication."""


def shared_publication_reports(source_bytes):
    # Sólo para el par fijado del lote 067. Las capturas individuales siguen
    # aisladas por SKU y se comprueban con el validador original.
    def checked(path, expected):
        try:
            data = source_bytes(path)
        except PublicationDataError as exc:
            raise SourceIntegrityError('informe_comun_067_ausente') from exc
        if hashlib.sha256(data).hexdigest() != expected:
            raise SourceIntegrityError('informe_comun_067_modificado')
        return data

    checked(HTTP67['archivo'], HTTP67['sha256'])
    return checked(QA67, QA67_SHA)


def materialize_publication_evidence(root):
    """Read pinned evidence; isolate invalid candidates before materializing files."""
    root = Path(root).resolve()
    commit = subprocess.check_output(['git', '-C', str(root), 'rev-parse', '--verify', 'HEAD^{commit}'], text=True).strip()
    if not re.fullmatch(r'[a-f0-9]{40}', commit):
        raise SourceIntegrityError('fuente_commit_no_valido')
    blob_cache = {}

    def source_bytes(relative):
        dest = root / relative
        if dest.resolve() != dest:
            raise SourceIntegrityError('ruta_fuente_no_admitida')
        if relative not in blob_cache:
            try:
                blob_cache[relative] = subprocess.check_output(
                    ['git', '-C', str(root), 'show', commit + ':' + relative], stderr=subprocess.DEVNULL)
            except subprocess.CalledProcessError as exc:
                if dest.exists():
                    raise SourceIntegrityError('fuente_local_no_registrada') from exc
                raise PublicationDataError('informe_fuente_ausente') from exc
        payload = blob_cache[relative]
        if dest.exists() and (not dest.is_file() or dest.read_bytes() != payload):
            raise SourceIntegrityError('fuente_local_modificada: ' + relative)
        return payload

    def materialize(relative, payload):
        dest = root / relative
        if not dest.exists():
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(payload)

    for helper in PUBLICATION_HELPERS:
        try:
            payload = source_bytes(helper)
        except PublicationDataError as exc:
            raise SourceIntegrityError('dependencia_original_no_disponible') from exc
        materialize(helper, payload)
    products = json.loads(re.search(r'const products=(\[[\s\S]*?\]);\s*\n', (root / 'index.html').read_text())[1])
    seo = json.loads((root / 'seo-contenido.json').read_text())
    # Materializar sólo los insumos de lectura del mismo commit de la web.
    if any(p.get('imageUrl') and p['imageUrl'] != seo.get(p.get('sku'), {}).get('imagen') for p in products):
        try:
            controller = source_bytes(DIRECTION)
            for relative in [DIRECTION, PRESENTATION, *direction_files(controller)]:
                materialize(relative, source_bytes(relative))
        except PublicationDataError:
            pass  # Sin trazabilidad el comparador mantiene la exclusión original.
    covers = published_covers(root)
    references, rejected = set(), []
    for product in products:
        sku = product.get('sku')
        if not isinstance(sku, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,50}', sku):
            continue
        path = root / 'importacion/contratos' / (sku + '.json')
        if not path.is_file():
            continue
        try:
            contract = json.loads(path.read_text())
            approved_contract(root, product, seo.get(sku, {}), covers=covers)
        except (ValueError, OSError, KeyError, TypeError, AttributeError):
            continue
        evidence = contract.get('validaciones', {}).get('publicacion_http', {})
        if isinstance(evidence, dict) and evidence.get('estado') == 'VERIFICADO':
            continue
        try:
            if evidence == HTTP67 and 'movil' not in contract['validaciones']:
                materialize(QA67, shared_publication_reports(source_bytes))
                contract = with_mobile(root, contract)
            mobile = contract.get('validaciones', {}).get('movil', {})
            artifacts = [(evidence, ('.json',)), (mobile, ('.png',))]
            if isinstance(mobile, dict) and mobile.get('escritorio'):
                artifacts.append((mobile['escritorio'], ('.png',)))
            pending = {}
            for artifact_evidence, suffixes in artifacts:
                relative, expected = publication_reference(root, artifact_evidence, suffixes)
                payload = source_bytes(relative)
                if hashlib.sha256(payload).hexdigest() != expected:
                    raise PublicationDataError('hash_publicacion_no_coincide')
                pending[relative] = payload
        except SourceIntegrityError:
            raise
        except (ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
            reason = str(exc) if isinstance(exc, PublicationDataError) else 'referencia_publicacion_invalida'
            rejected.append({'sku': sku, 'motivo': reason})
            continue
        # Every artifact of this SKU has passed before any of its files is written.
        for relative, payload in pending.items():
            materialize(relative, payload)
            references.add(relative)
    return {'source_commit': commit, 'helpers': list(PUBLICATION_HELPERS),
            'reports': sorted(references), 'rejected_publication': rejected}


@contextmanager
def original_publication_validator(root):
    """Load the authoritative source helpers without leaking import state."""
    scripts = Path(root).resolve() / 'scripts'
    module_name = '_merchant_source_publication_validator'
    names = ('reglas_sku', 'presentacion_sellada', module_name)
    previous = {name: sys.modules.get(name) for name in names}
    search_path = sys.path[:]
    try:
        for name in names:
            sys.modules.pop(name, None)
        sys.path.insert(0, str(scripts))
        spec = importlib.util.spec_from_file_location(module_name, scripts / 'validar-contrato.py')
        validator = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = validator
        spec.loader.exec_module(validator)
        yield validator
    finally:
        sys.path[:] = search_path
        for name, module in previous.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module


def publication_verified(root, contract, photos):
    """Reuse the source validator for its canonical file/hash evidence format."""
    if contract.get('estado_calidad') != 'APROBADO' or contract.get('estado_publicacion') != 'PUBLICADO_VERIFICADO':
        raise ValueError('publicacion_no_verificada')
    evidence = contract.get('validaciones', {}).get('publicacion_http', {})
    if isinstance(evidence, dict) and evidence.get('estado') == 'VERIFICADO':
        return  # Preserve the existing inline format.
    publication_reference(root, evidence)
    mobile = contract.get('validaciones', {}).get('movil', {})
    publication_reference(root, mobile, ('.png',))
    if (mobile.get('estado') != 'VERIFICADO' or mobile.get('sku') != contract.get('sku')
            or mobile.get('url') != contract.get('url_publica')):
        raise ValueError('revision_movil_no_verificada')
    if mobile.get('escritorio'):
        publication_reference(root, mobile['escritorio'], ('.png',))
    with original_publication_validator(root) as validator:
        validator.artifact(Path(root), mobile)
        if mobile.get('escritorio'):
            validator.artifact(Path(root), mobile['escritorio'])
        errors = validator.validate_publication(Path(root), contract, photos)
        if errors:
            raise ValueError('publicacion_no_verificada: ' + json.dumps(errors, ensure_ascii=False))


def load_inventory(path):
    metadata = json.loads(path.read_text())
    cut = date.fromisoformat(metadata['fecha_corte'])
    if cut < date(2026, 10, 16):
        raise ValueError('No se permite volver al corte del 10/10')
    records = metadata['productos']
    canonical = json.dumps(records, sort_keys=True, separators=(',', ':')).encode()
    if hashlib.sha256(canonical).hexdigest() != metadata.get('sha256_productos'):
        raise ValueError('La revisión limitada no coincide con su manifiesto')
    expected = {'sku', 'availability', 'precio_coincide_corte', 'precio_publico_validado'}
    if not records or any(set(row) != expected for row in records):
        raise ValueError('Inventario: campos públicos incorrectos')
    if len({r['sku'] for r in records}) != len(records) or len(records) != metadata['referencias_exportadas']:
        raise ValueError('Inventario: SKU duplicados o cantidad incorrecta')
    for row in records:
        if row['availability'] not in ('in_stock', 'out_of_stock'):
            raise ValueError('Disponibilidad no válida en revisión limitada')
        row['_fecha_corte'] = cut.strftime('%d/%m/%Y')
        row['_sha256_fuente'] = metadata['sha256_productos']
    return records, metadata


def money(value):
    if isinstance(value, bool):
        raise ValueError('precio_no_confiable')
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount <= 0 or amount != amount.quantize(Decimal('.01')):
            raise ValueError('precio_no_confiable')
        return amount
    except InvalidOperation as exc:
        raise ValueError('precio_no_confiable') from exc


def local_url(value):
    raw_path = urlsplit(value or '').path
    if any(part in ('.', '..') for part in raw_path.split('/')):
        raise ValueError('ruta_no_admitida')
    url = urljoin(BASE + '/', value or '')
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or parsed.netloc != urlsplit(BASE).netloc or parsed.query or parsed.fragment:
        raise ValueError('url_no_admitida')
    if any(part in ('.', '..') for part in parsed.path.split('/')) or '%' in parsed.path:
        raise ValueError('ruta_no_admitida')
    return url


def product_schema(document):
    for block in re.findall(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', document, re.S | re.I):
        obj = json.loads(block)
        candidates = obj if isinstance(obj, list) else obj.get('@graph', [obj])
        for candidate in candidates:
            if candidate.get('@type') == 'Product':
                return candidate
    raise ValueError('sin_datos_estructurados_producto')


def picture(data):
    with Image.open(io.BytesIO(data)) as im:
        if im.format not in ('JPEG', 'PNG', 'WEBP') or min(im.size) < 250 or im.width * im.height > 64000000:
            raise ValueError('fotografia_no_valida')
        im.verify()


def check_page(document, row):
    obj = product_schema(document)
    offer = obj.get('offers', {})
    if obj.get('sku') != row['id'] or obj.get('name') != row['title'] or obj.get('description') != row['description']:
        raise ValueError('ficha_no_coincide')
    if offer.get('priceCurrency') != 'USD' or money(offer.get('price')) != money(row['price'].split()[0]):
        raise ValueError('precio_ficha_no_coincide')
    expected = 'InStock' if row['availability'] == 'in_stock' else 'OutOfStock'
    if offer.get('availability', '').rsplit('/', 1)[-1] != expected:
        raise ValueError('stock_ficha_no_coincide')
    images = obj.get('image', [])
    if isinstance(images, str):
        images = [images]
    if row['image_link'] not in images or offer.get('url') != row['link']:
        raise ValueError('enlaces_ficha_no_coinciden')
    shown = re.search(r'<div class="price">(.*?)</div>', document, re.S)
    if not shown or money(html.unescape(re.sub('<[^>]+>', '', shown[1])).replace('$', '').replace(',', '.').strip()) != money(row['price'].split()[0]):
        raise ValueError('precio_visible_no_coincide')
    return obj


def approved_contract(root, p, o, *, covers=None):
    sku = p.get('sku')
    if not isinstance(sku, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,50}', sku):
        raise ValueError('sku_no_valido')
    if o.get('comercialVerificado') is not True or o.get('imagenPendiente') is not False:
        raise ValueError('producto_no_aprobado')
    cp = root / 'importacion/contratos' / (sku + '.json')
    if not cp.is_file():
        raise ValueError('sin_contrato')
    contract = json.loads(cp.read_text())
    if not isinstance(contract, dict):
        raise ValueError('contrato_no_valido')
    checks = contract.get('validaciones', {})
    identity = checks.get('identidad', {})
    if contract.get('sku') != sku or identity.get('sku_verificado') is not True or identity.get('discrepancias_pendientes'):
        raise ValueError('identidad_pendiente')
    if checks.get('ficha', {}).get('verificada') is not True or contract.get('unidad_venta', {}).get('verificada') is not True:
        raise ValueError('ficha_o_unidad_pendiente')
    if contract.get('estado_calidad') != 'APROBADO' or contract.get('estado_publicacion') != 'PUBLICADO_VERIFICADO':
        raise ValueError('publicacion_no_verificada')
    identity_text = ' '.join(str(x) for x in (contract.get('marca'), contract.get('modelo'),
                                              contract.get('nombre_original'), o.get('nombre'), o.get('descripcion')))
    if (sku in {'ENCH003', 'FLAS013', 'FLAS014', 'FLAS017', 'FLAS033', 'FOCO004'}
            or re.search(r'\b(?:ster[eé]n|yan[ -]?tech)\b', identity_text, re.I)
            or any(re.fullmatch(r'yan[ -]?tech', brand, re.I)
                   for brand in (o.get('reglaSKU') or {}).get('marcas_excluidas_imagen', []))):
        raise ValueError('identidad_comercial_restringida')
    title, description = o.get('nombre'), o.get('descripcion')
    if not title or not description or len(title) > 150 or len(description) > 5000 or re.search('<[^>]+>', title + description):
        raise ValueError('texto_incompleto_o_no_valido')
    if p.get('name') != title:
        raise ValueError('titulo_catalogo_no_coincide')
    image = local_url(o.get('imagen'))
    if not o.get('imagen') or image != local_url(contract.get('imagen_principal')):
        raise ValueError('imagen_no_coincide')
    info = o.get('imagenProfesional', {})
    version = next((v for v in info.get('versiones', {}).values() if local_url(v.get('url')) == image), None)
    if info.get('contiene_caja') is not False or not info.get('revision_visual') or not version:
        raise ValueError('fotografia_no_aprobada')
    if image != local_url(p.get('imageUrl')):
        if not covers or version != info['versiones'].get('1200') or version['url'] != o['imagen']:
            raise ValueError('imagen_no_coincide')
        image, data = replacement(root, sku, version, p['imageUrl'], covers.get(sku))
        verify_cover_identity(contract, o, covers[sku][0])
        return contract, image, data
    image_bytes = (root / urlsplit(image).path.lstrip('/')).read_bytes()
    if hashlib.sha256(image_bytes).hexdigest() != version.get('sha256'):
        raise ValueError('hash_fotografia_no_coincide')
    picture(image_bytes)
    return contract, image, image_bytes


# Keep the approved source untouched. Only the display copy uses the exact
# version of the commercial wording policy already reviewed on the website.
CLARITY = 'scripts/claridad-tecnica-comercial.cjs'
CLARITY_SHA = '62518976260faa24e971f5e384eadd04770b8939d5b1eb07a9e87baa92155e44'


def display_descriptions(root, seo):
    helper = Path(root) / CLARITY
    if helper.resolve() != Path(root).resolve() / CLARITY or not helper.is_file() or hashlib.sha256(helper.read_bytes()).hexdigest() != CLARITY_SHA:
        raise SourceIntegrityError('politica_web_no_acreditada')
    originals = {sku: meta['descripcion'] for sku, meta in seo.items()
                 if isinstance(meta, dict) and isinstance(meta.get('descripcion'), str)
                 and 0 < len(meta['descripcion']) <= 5000}
    program = """
const fs=require('node:fs'),crypto=require('node:crypto');
const file=process.argv[1];
if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==process.argv[2])process.exit(2);
const policy=require(file),input=JSON.parse(fs.readFileSync(0,'utf8'));
const entries=Object.entries(input).map(([sku,value])=>{
 try{return [sku,policy.texto(value)];}catch{return [sku,null];}
});
process.stdout.write(JSON.stringify(Object.fromEntries(entries)));
"""
    result = subprocess.run(['node', '-e', program, str(helper.resolve()), CLARITY_SHA],
                            input=json.dumps(originals), text=True, capture_output=True, timeout=90, check=True)
    copies = json.loads(result.stdout)
    if not isinstance(copies, dict) or copies.keys() != originals.keys():
        raise SourceIntegrityError('cobertura_texto_invalida')
    return copies


def candidate(root, p, o, slug, master, *, display=None, covers=None):
    contract, image, image_bytes = approved_contract(root, p, o, covers=covers)
    sku = p['sku']
    cp = root / 'importacion/contratos' / (sku + '.json')
    if display is None:
        display = display_descriptions(root, {sku: o})
    title, description = o['nombre'], display.get(sku)
    if not isinstance(description, str) or not description.strip() or len(description) > 5000 or re.search('<[^>]+>', description):
        raise ValueError('descripcion_comercial_no_verificada')
    publication = with_mobile(root, contract)
    publication_verified(root, publication, o.get('galeria') or [o.get('imagenProfesional', {})])
    if not master:
        raise ValueError('sin_revision_limitada_corte16')
    price = money(p.get('promo'))
    if master.get('precio_coincide_corte') is not True or price != money(master.get('precio_publico_validado')):
        raise ValueError('precio_inventario_no_coincide')
    web_stock = p.get('stock')
    if isinstance(web_stock, bool) or not isinstance(web_stock, int) or web_stock < 0:
        raise ValueError('stock_no_confiable')
    availability = master.get('availability')
    if availability not in ('in_stock', 'out_of_stock'):
        raise ValueError('disponibilidad_corregida_no_confiable')
    if not slug or not re.fullmatch(r'[a-z0-9-]+', slug):
        raise ValueError('sin_url_estable')
    row = dict(id=sku, title=title, description=description, link=BASE + '/productos/' + slug + '/',
               image_link=image, availability=availability, price=f'{price:.2f} USD',
               excluded_destination=['Shopping_ads', 'Free_listings'])
    page_path = root / 'productos' / slug / 'index.html'
    document = page_path.read_text()
    obj = check_page(document, row)
    conditions = {'NewCondition': 'new', 'UsedCondition': 'used', 'RefurbishedCondition': 'refurbished'}
    condition = conditions.get(obj.get('offers', {}).get('itemCondition', '').rsplit('/', 1)[-1])
    if condition:
        row['condition'] = condition
    # Solo marca explícita en contrato y ficha; nunca deducir de título, SKU o compatibilidad.
    brand = obj.get('brand', {})
    brand = brand.get('name') if isinstance(brand, dict) else brand
    if brand and brand == contract.get('marca') and contract.get('tipo') != 'generico' and str(brand).lower() not in ('genérico', 'generico', 'generic', 'n/a'):
        row['brand'] = brand
    # La ausencia de identificadores no prueba que no existan: no fabricar GTIN/MPN ni identifier_exists=no.
    if master.get('categoria'):
        row['product_type'] = master['categoria']
    proof = dict(sku=sku, disponibilidad_corte16=availability, fecha_inventario=master.get('_fecha_corte'), stock_tiempo_real=False,
                 inventario_sha256=master.get('_sha256_fuente'),
                 contrato=str(cp.relative_to(root)), precio_fuente='precio web sin modificar = corte corregido 593.promo_contado = ficha.offers.price = precio visible',
                 html_sha256=hashlib.sha256(document.encode()).hexdigest(), imagen_sha256=hashlib.sha256(image_bytes).hexdigest())
    if image != local_url(o['imagen']):
        # El informe HTTP histórico sigue validándose con sus fotos originales.
        # También exigimos la variante vigente en la ficha y en el GET público.
        if contract.get('url_publica') != row['link'] or not re.fullmatch('[a-f0-9]{64}', master.get('_sha256_fuente', '')):
            raise ValueError('portada_sin_ficha_o_corte')
        proof['portada_direccion'] = dict(archivo=covers[sku][2], sha256=covers[sku][3],
                                        contrato_sha256=hashlib.sha256(cp.read_bytes()).hexdigest())
    if publication is not contract:
        proof['qa_publica_recuperada'] = dict(archivo=QA67, sha256=QA67_SHA)
    return row, proof


def download(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'ConectaTech-Merchant-Validator/1.0'})
    with urllib.request.urlopen(request, timeout=30) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError('http_o_redireccion_no_validos')
        return response.read(20000001), response.headers.get_content_type()


def verify_public(pair):
    row, proof = pair
    page, content_type = download(row['link'])
    if content_type != 'text/html':
        raise ValueError('http_ficha_no_html')
    check_page(page.decode('utf-8'), row)
    data, content_type = download(row['image_link'])
    if not content_type.startswith('image/') or hashlib.sha256(data).hexdigest() != proof['imagen_sha256']:
        raise ValueError('http_fotografia_no_coincide')
    picture(data)
    return dict(proof, http_publico='verificado')


def verify_batch(pairs, exclusions):
    """Una sola segunda lectura de una ficha si es el único fallo HTTPS del lote."""
    verified, failures = [], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(verify_public, pair): pair for pair in pairs}
        for future in concurrent.futures.as_completed(futures):
            pair = futures[future]
            row = pair[0]
            try:
                verified.append((row, future.result()))
            except Exception as exc:
                eligible = (isinstance(exc, urllib.error.HTTPError) and exc.code == 503
                            and exc.url in (row['link'], row['image_link']) and exc.url.startswith(BASE + '/')
                            and exc.headers is not None and exc.headers.get('Retry-After') is None)
                failures.append((pair, 'http_publico: ' + str(exc), eligible))
                if isinstance(exc, urllib.error.HTTPError):
                    exc.close()
    recheck = None
    if len(failures) == 1 and failures[0][2] and verified:
        pair, _, _ = failures.pop()
        row = pair[0]
        recheck = dict(sku=row['id'], estado_inicial=503, verificado=False)
        time.sleep(2)
        try:
            # Releer ficha y foto completas, sin aceptar bytes o precios anteriores.
            proof = verify_public(pair)
        except Exception as exc:
            failures.append((pair, 'http_publico: ' + str(exc), False))
            if isinstance(exc, urllib.error.HTTPError):
                exc.close()
        else:
            verified.append((row, proof))
            recheck['verificado'] = True
    exclusions.extend(dict(sku=row['id'], motivo=reason) for (row, _), reason, _ in failures)
    return sorted(verified, key=lambda pair: pair[0]['id']), recheck


def xml_feed(rows):
    rss = ET.Element('rss', {'version': '2.0'})
    channel = ET.SubElement(rss, 'channel')
    for key, value in [('title', 'ConectaTech — catálogo Ecuador'), ('link', BASE), ('description', 'Productos del catálogo aprobado de ConectaTech'), ('language', 'es-EC')]:
        ET.SubElement(channel, key).text = value
    for row in rows:
        item = ET.SubElement(channel, 'item')
        for key, value in row.items():
            if key in ('title', 'description'):
                # Textos editoriales del catálogo mantenidos con asistencia generativa.
                structured = ET.SubElement(item, '{' + NS + '}structured_' + key)
                ET.SubElement(structured, '{' + NS + '}digital_source_type').text = 'trained_algorithmic_media'
                ET.SubElement(structured, '{' + NS + '}content').text = str(value)
            else:
                for entry in value if isinstance(value, list) else [value]:
                    ET.SubElement(item, '{' + NS + '}' + key).text = str(entry)
    ET.indent(rss)
    data = ET.tostring(rss, encoding='utf-8', xml_declaration=True) + b'\n'
    ET.fromstring(data)
    return data


def generate(root, out, public=False, inventory=None):
    products = json.loads(re.search(r'const products=(\[[\s\S]*?\]);\s*\n', (root / 'index.html').read_text())[1])
    seo = json.loads((root / 'seo-contenido.json').read_text())
    urls = json.loads((root / 'seo-pages.json').read_text())
    inventory = inventory or Path(__file__).resolve().parent / 'fuentes/vigente.json'
    master_rows, inventory_metadata = load_inventory(inventory)
    master = {p['sku']: p for p in master_rows}
    # Reutilizar categoría pública existente sin tomar precios/stock del corte antiguo.
    with (root / 'datos-593/inventario-publico.csv').open(newline='') as f:
        for row in csv.DictReader(f):
            if row['sku'] in master:
                master[row['sku']]['categoria'] = row.get('categoria', '')
    if len(master) != len(master_rows) or len({p['sku'] for p in products}) != len(products):
        raise ValueError('SKU duplicado; se cancela toda la exportación')
    display = display_descriptions(root, seo)
    covers = covers_for_cut(root, products, seo, inventory_metadata)
    pairs, exclusions = [], []
    for p in sorted(products, key=lambda p: p['sku']):
        try:
            pairs.append(candidate(root, p, seo.get(p['sku'], {}), urls.get(p['sku']), master.get(p['sku']), display=display, covers=covers))
        except (ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
            exclusions.append(dict(sku=p['sku'], motivo=str(exc)))
    local_covers = sum('portada_direccion' in proof for _, proof in pairs)
    recheck = None
    if public:
        pairs, recheck = verify_batch(pairs, exclusions)
    if not pairs:
        raise ValueError('Cero productos verificables; no se reemplaza el feed anterior')
    rows = [pair[0] for pair in pairs]
    data = xml_feed(rows)
    out.mkdir(parents=True, exist_ok=True)
    source_commit = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
    summary = dict(merchant_center='5874003439', idioma='es', pais='EC', moneda='USD', costo_autorizado=0,
                   publicacion_habilitada=False, estado='SOLO_VALIDACION_COMERCIAL_PENDIENTE',
                   source_commit=source_commit, validacion='local_y_http_publico' if public else 'local; HTTP público pendiente',
                   inventario_corregido={k: v for k, v in inventory_metadata.items() if k != 'productos'},
                   productos_origen=len(products), incluidos=len(rows), excluidos=len(exclusions),
                   disponibles=sum(r['availability'] == 'in_stock' for r in rows),
                   agotados=sum(r['availability'] == 'out_of_stock' for r in rows),
                   portadas_locales=local_covers,
                   portadas_incluidas=sum('portada_direccion' in proof for _, proof in pairs),
                   qa_recuperadas_incluidas=sum('qa_publica_recuperada' in proof for _, proof in pairs),
                   motivos=dict(sorted(Counter(e['motivo'] for e in exclusions).items())),
                   feed_sha256=hashlib.sha256(data).hexdigest(),
                   advertencias=['Stock registrado: no implica inventario en tiempo real.',
                                 'Faltan verificar compra online, precio final, envíos y devoluciones; XML válido no garantiza aprobación de Google.',
                                 'GTIN/MPN ausentes se omiten; no se declara identifier_exists=no.',
                                 'País e idioma se configuran también en Merchant Center.'])
    if recheck is not None:
        summary['relectura_https_503'] = recheck
    (out / 'productos-ec.xml').write_bytes(data)
    for name, value in [('validacion.json', summary), ('exclusiones.json', sorted(exclusions, key=lambda e: e['sku'])), ('evidencias.json', [pair[1] for pair in pairs])]:
        (out / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({k: summary[k] for k in ('productos_origen', 'incluidos', 'excluidos', 'validacion')}, ensure_ascii=False))
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--output', type=Path)
    parser.add_argument('--verify-public', action='store_true')
    parser.add_argument('--inventory', type=Path)
    args = parser.parse_args()
    generate(args.root.resolve(), args.output or args.root / 'google-merchant', args.verify_public, args.inventory)
