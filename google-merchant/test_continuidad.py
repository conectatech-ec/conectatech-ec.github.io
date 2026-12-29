"""Cambios de corte simulados sin red, sin publicación y sin datos del catálogo."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import generar as feed


class Continuidad(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.products = [dict(sku=k, imageUrl='/actual.webp') for k in ('A', 'B')]
        self.seo = {p['sku']: dict(imagen='/anterior.webp', comercialVerificado=True, imagenPendiente=False)
                    for p in self.products}
        self.path = 'importacion/fotografia-publicada/direccion-1-1.json'
        self.write(self.path, dict(publicacion_verificada=True, productos={'A': {}, 'B': {}}))
        script = ("const file='" + self.path + "';const allowed=new Set(['A','B']);").encode()
        (self.root / 'scripts').mkdir()
        (self.root / feed.DIRECTION).write_bytes(script)
        pin = patch.object(feed, 'DIRECTION_SHA', hashlib.sha256(script).hexdigest())
        pin.start()
        self.addCleanup(pin.stop)
        self.advance('2026-12-17', 'a' * 64)

    def write(self, file, obj):
        path = self.root / file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(obj))

    def advance(self, date, sha):
        self.inventory = dict(fecha_corte=date, sha256_xlsx_privado=sha)
        self.write('datos-593/estado-ultimo-corte.json', dict(fecha_corte=date, origen_sha256=sha))
        self.sales = dict(fecha_corte=date, fuente_sha256=sha, presentation_status='PRESENTATION_READY',
                          presentation=dict(cut_date=date, source_sha256=sha, products={
                              k: {'approved_media': {'url': feed.BASE + '/actual.webp', 'sha256': 'c' * 64}}
                              for k in self.seo}))
        self.write(feed.PRESENTATION, self.sales)

    def read(self):
        return feed.covers_for_cut(self.root, self.products, self.seo, self.inventory)

    def test_new_sources_reuse_only_current_evidence(self):
        previous = self.read()
        self.advance('2026-12-18', 'b' * 64)
        self.assertEqual(previous, self.read())
        self.advance('2026-12-19', 'd' * 64)
        self.sales['presentation']['products']['A']['approved_media'] = None
        self.write(feed.PRESENTATION, self.sales)
        self.assertIsNone(self.read()['A'][1])
        self.assertEqual(self.read()['B'], previous['B'])

    def test_inventory_must_match_date_and_sha(self):
        for field, value in [('fecha_corte', '2026-12-18'), ('sha256_xlsx_privado', 'f' * 64)]:
            with self.subTest(field=field), self.assertRaisesRegex(feed.SourceIntegrityError, 'inventario_desfasado'):
                feed.covers_for_cut(self.root, self.products, self.seo, dict(self.inventory, **{field: value}))

    def test_missing_shared_files_are_not_sku_exclusions(self):
        for file in [feed.DIRECTION, feed.PRESENTATION, self.path]:
            path = self.root / file
            original = path.read_bytes()
            path.unlink()
            with self.subTest(file=file), self.assertRaises(feed.SourceIntegrityError):
                self.read()
            path.write_bytes(original)
        (self.root / feed.DIRECTION).write_bytes(b'otra revision')
        with self.assertRaisesRegex(feed.SourceIntegrityError, 'controlador_no_acreditado'):
            self.read()

    def test_empty_media_and_missing_registry_fail_closed(self):
        self.sales['presentation']['products'] = {'A': {}, 'B': {}}
        self.write(feed.PRESENTATION, self.sales)
        with self.assertRaisesRegex(feed.SourceIntegrityError, 'sin_medios'):
            self.read()
        self.write(self.path, dict(publicacion_verificada=True, productos={}))
        with self.assertRaisesRegex(feed.SourceIntegrityError, 'registro_vacio'):
            self.read()

    def test_no_dependency_without_replacements(self):
        (self.root / feed.PRESENTATION).unlink()
        self.seo['A']['imagen'] = '/actual.webp'
        self.seo['B']['comercialVerificado'] = False
        self.assertEqual({}, self.read())

    def test_stale_presentation_cannot_replace_last_xml_or_start_https(self):
        self.write('seo-contenido.json', self.seo)
        self.write('seo-pages.json', {})
        (self.root / 'index.html').write_text('const products=' + json.dumps(self.products) + ';\n')
        (self.root / 'datos-593/inventario-publico.csv').write_text('sku,categoria\n')
        old = self.sales
        self.advance('2026-12-18', 'b' * 64)
        self.write(feed.PRESENTATION, old)
        xml = self.root / 'productos-ec.xml'
        xml.write_bytes(b'ultimo XML verificado')
        with patch.object(feed, 'load_inventory', return_value=([], self.inventory)), \
                patch.object(feed, 'display_descriptions', return_value={}), \
                patch.object(feed, 'verify_public') as http:
            with self.assertRaisesRegex(feed.SourceIntegrityError, 'presentacion_desfasada'):
                feed.generate(self.root, self.root, public=True)
            http.assert_not_called()
        self.assertEqual(xml.read_bytes(), b'ultimo XML verificado')
        self.write(feed.PRESENTATION, self.sales)
        self.assertEqual(set(self.read()), {'A', 'B'})

    def test_shared_publication_reports_must_be_complete(self):
        def missing(path):
            raise feed.PublicationDataError('absent')
        with self.assertRaisesRegex(feed.SourceIntegrityError, 'comun_067_ausente'):
            feed.shared_publication_reports(missing)
        with self.assertRaisesRegex(feed.SourceIntegrityError, 'comun_067_modificado'):
            feed.shared_publication_reports(lambda path: b'invalid')
        with patch.object(feed, 'HTTP67', dict(archivo='http', sha256=hashlib.sha256(b'http').hexdigest())):
            with self.assertRaisesRegex(feed.SourceIntegrityError, 'comun_067_modificado'):
                feed.shared_publication_reports(lambda path: path.encode())
