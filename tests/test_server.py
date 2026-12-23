"""Tester för server.py. Kör: python -m unittest discover -s tests"""

import http.client
import json
import os
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import server  # noqa: E402


class SaveSongTest(unittest.TestCase):
    def setUp(self):
        # Servern läser och skriver relativt arbetskatalogen
        self.cwd = os.getcwd()
        self.tmp = tempfile.TemporaryDirectory()
        os.chdir(self.tmp.name)
        os.makedirs(server.HAFTEN_DIR)
        self.write('songs/index.json', ['a.json'])
        self.write('songs/a.json', {'title': 'A'})
        self.write('songs/template.json', {'title': 'Mall'})
        server.logger.disabled = True
        server.Handler.log_message = lambda *a: None
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        os.chdir(self.cwd)
        self.tmp.cleanup()

    def write(self, path, data):
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f)

    def read(self, path):
        with open(path, encoding='utf-8') as f:
            return json.load(f)

    def post(self, path, body):
        conn = http.client.HTTPConnection('127.0.0.1', self.httpd.server_address[1], timeout=5)
        conn.request('POST', path, json.dumps(body), {'Content-Type': 'application/json'})
        status = conn.getresponse().status
        conn.close()
        return status

    def test_ny_lat_sparas_och_hamnar_i_poolen(self):
        self.assertEqual(self.post('/save-song', {'filename': 'b.json', 'content': {'title': 'B'}, 'ny': True}), 200)
        self.assertEqual(self.read('songs/b.json'), {'title': 'B'})
        self.assertEqual(self.read('songs/index.json'), ['a.json', 'b.json'])

    def test_ny_lat_skriver_inte_over_befintlig(self):
        self.assertEqual(self.post('/save-song', {'filename': 'a.json', 'content': {'title': 'X'}, 'ny': True}), 409)
        self.assertEqual(self.read('songs/a.json'), {'title': 'A'})

    def test_redigerad_lat_far_skrivas_over(self):
        self.assertEqual(self.post('/save-song', {'filename': 'a.json', 'content': {'title': 'X'}}), 200)
        self.assertEqual(self.read('songs/a.json'), {'title': 'X'})

    def test_misslyckad_skrivning_lamnar_filen_orord(self):
        with self.assertRaises(TypeError):
            server._write_json('songs/a.json', {'title': 'X', 'fel': object()})
        self.assertEqual(self.read('songs/a.json'), {'title': 'A'})
        self.assertFalse(os.path.exists('songs/a.json.tmp'))

    def test_register_och_mall_ar_skyddade(self):
        for name in ('index.json', 'template.json'):
            self.assertEqual(self.post('/save-song', {'filename': name, 'content': {}}), 400)
            self.assertEqual(self.post('/delete-song', {'filename': name}), 400)
        self.assertEqual(self.read('songs/index.json'), ['a.json'])
        self.assertEqual(self.read('songs/template.json'), {'title': 'Mall'})


if __name__ == '__main__':
    unittest.main()
