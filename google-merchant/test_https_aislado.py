"""Sólo transporte simulado. No descargar ni publicar el catálogo."""
import hashlib
import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from PIL import Image
import generar as feed


class HttpsAislado(unittest.TestCase):
    def setUp(self):
        buffer = io.BytesIO()
        Image.new('RGB', (300, 300), 'gray').save(buffer, 'WEBP')
        self.image = buffer.getvalue()
        self.pairs = []
        self.data = {}
        self.errors = {}
        self.calls = []
        for sku in ('B', 'A', 'C'):
            url = feed.BASE + '/productos/' + sku.lower() + '/'
            img = feed.BASE + '/imagenes/' + sku.lower() + '/1.webp'
            row = dict(id=sku, link=url, image_link=img, title=sku, description='Prueba',
                       availability='in_stock', price='3.50 USD',
                       excluded_destination=['Shopping_ads','Free_listings'])
            self.pairs.append((row, dict(imagen_sha256=hashlib.sha256(self.image).hexdigest())))
            schema = dict(sku=sku, name=sku, description='Prueba', image=[img],
                          offers=dict(price='3.50', priceCurrency='USD', url=url, availability='InStock'))
            schema['@type'] = 'Product'
            html = '<script type="application/ld+json">' + json.dumps(schema) + '</script><div class="price">$3,50</div>'
            self.data[url] = html.encode(), 'text/html'
            self.data[img] = self.image, 'image/webp'
        self.link, self.img = self.pairs[0][0]['link'], self.pairs[0][0]['image_link']

    def check(self):
        self.calls.clear()
        def get(url):
            self.calls.append(url)
            if self.errors.get(url):
                raise self.errors[url].pop(0)
            return self.data[url]
        with patch.object(feed, 'download', get), patch.object(feed.time, 'sleep') as delay:
            excluded = []
            pairs, check = feed.verify_batch(self.pairs, excluded)
            for row, proof in pairs:
                self.assertEqual(row['excluded_destination'], ['Shopping_ads','Free_listings'])
                self.assertEqual(proof['http_publico'], 'verificado')
            return [row['id'] for row,_ in pairs], excluded, check, delay.call_count

    def test_success_has_no_extra_calls(self):
        self.assertEqual(self.check(), (['A','B','C'], [], None, 0))
        self.assertEqual(len(self.calls), 6)

    def test_single_503_is_verified_again_in_full(self):
        for url in (self.link, self.img):
            self.errors = {url:[HTTPError(url,503,'unavailable',{},None)]}
            self.assertEqual(self.check(), (['A','B','C'], [], dict(sku='B',estado_inicial=503,verificado=True), 1))
            self.assertEqual(self.calls.count(self.link), 2)
            self.assertEqual(self.calls.count(url), 2)

    def test_repeated_503_stays_excluded(self):
        self.errors = {self.link:[HTTPError(self.link,503,'unavailable',{},None) for _ in range(2)]}
        ids, excluded, check, delays = self.check()
        self.assertEqual((ids,len(excluded),check['verificado'],delays), (['A','C'],1,False,1))
        self.assertEqual(self.calls.count(self.link), 2)

    def test_drift_in_price_stock_link_and_photo_is_not_accepted(self):
        html = self.data[self.link]
        for old, new in [(b'3.50',b'4.50'), (b'InStock',b'OutOfStock'), (b'1.webp',b'2.webp'), (None,None)]:
            self.errors = {self.link:[HTTPError(self.link,503,'unavailable',{},None)]}
            self.data[self.link] = (html[0].replace(old,new),html[1]) if old else html
            if old is None:
                self.data[self.img] = b'changed', 'image/webp'
            ids, excluded, check, delays = self.check()
            self.assertEqual((ids,excluded[0]['sku'],check['verificado'],delays), (['A','C'],'B',False,1))

    def test_no_retry_after_redirect_rate_limit_or_other_errors(self):
        for code, url, headers in [(503,self.link,{'Retry-After':'120'}),(503,self.link+'otra',{}),
                                    (429,self.link,{}),(401,self.link,{}),(404,self.link,{})]:
            self.errors = {self.link:[HTTPError(url,code,'error',headers,None)]}
            self.assertEqual(self.check()[2:], (None,0))
            self.assertEqual(self.calls.count(self.link),1)

    def test_multiple_failures_never_create_a_second_batch(self):
        for row,_ in self.pairs[:2]:
            self.errors[row['link']] = [HTTPError(row['link'],503,'unavailable',{},None)]
        ids, excluded, check, delays = self.check()
        self.assertEqual((ids,len(excluded),check,delays), (['C'],2,None,0))
