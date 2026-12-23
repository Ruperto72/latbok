#!/usr/bin/env python3
"""Lokal utvecklingsserver för Låtbok.
Hanterar statiska filer + POST /save-song för att spara JSON-filer direkt till disk,
POST /set-song-haften för att uppdatera vilka häften en låt ingår i,
POST /save-haft för att skapa/byta namn på ett häfte och spara dess låtordning,
POST /delete-song för att radera en låt och städa bort den ur alla häften och
POST /delete-haft för att radera ett häfte (låtfilerna rörs inte).
"""

import json
import logging
import os
import re
import threading
import time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

HAFTEN_DIR = os.path.join('songs', 'haften')
POOL_INDEX = os.path.join('songs', 'index.json')
ID_RE = re.compile(r'[a-z0-9_-]+')
# Måste spegla RESERVED_HAFT_IDS i haften.js: __alla är pseudo-häftet, och
# "index" skulle peka ut songs/haften/index.json — själva häftesregistret.
RESERVED_HAFT_IDS = {'__alla', 'index'}

MAX_BODY_SIZE = 10 * 1024 * 1024

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger('latbok_server')

index_lock = threading.Lock()


def _read_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def _write_json(path, data):
    """Skriver till en temporärfil och byter namn, så att ett avbrott aldrig
    lämnar en halvskriven fil. Anropas med index_lock hållet."""
    tmp = path + '.tmp'
    try:
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        for forsok in range(5):
            try:
                os.replace(tmp, path)
                return
            except PermissionError:
                # Windows nekar bytet medan en annan tråd läser filen
                if forsok == 4:
                    raise
                time.sleep(0.05)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


# Speglar isValidSongFilename() och RESERVED_SONG_FILENAMES i haften.js. Poolens
# register och mallen ligger i samma mapp som låtarna och får aldrig skrivas över.
RESERVED_SONG_FILENAMES = {'index.json', 'template.json'}
SONG_FILENAME_RE = re.compile(r'[a-z0-9_-]+\.json')


def _valid_song_filename(name):
    return (isinstance(name, str) and bool(SONG_FILENAME_RE.fullmatch(name))
            and name not in RESERVED_SONG_FILENAMES)


def _valid_haft_id(hid):
    return isinstance(hid, str) and bool(ID_RE.fullmatch(hid)) and hid not in RESERVED_HAFT_IDS


def _iter_haften():
    """Yieldar (post, sökväg, låtlista) för varje häfte med giltigt id i registret."""
    for h in _read_json(os.path.join(HAFTEN_DIR, 'index.json'), []):
        if not _valid_haft_id(h.get('id')):
            continue
        path = os.path.join(HAFTEN_DIR, h['id'] + '.json')
        yield h, path, _read_json(path, [])


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        # Skydd mot DNS-rebinding: en främmande domän som pekats om till
        # 127.0.0.1 räknas som same-origin av webbläsaren, men skickar sitt
        # eget domännamn i Host.
        port = self.server.server_address[1]
        host = (self.headers.get('Host') or '').lower()
        if host not in (f'localhost:{port}', f'127.0.0.1:{port}'):
            self._reject(403, 'Okänd Host', host)
            return
        if self.path == '/save-song':
            data = self._read_json_body()
            if data is None:
                return
            try:
                filename = data.get('filename')
                content = data.get('content')

                if not _valid_song_filename(filename):
                    self._reject(400, 'Ogiltigt filnamn', filename)
                    return

                if content is None:
                    self._reject(400, 'Saknar innehåll (content)')
                    return

                path = os.path.join('songs', filename)
                with index_lock:
                    pool = _read_json(POOL_INDEX, [])
                    # ny: en ny låt (import, variant) får aldrig ersätta en befintlig
                    if data.get('ny') and (filename in pool or os.path.exists(path)):
                        self._reject(409, f'Det finns redan en låt med filnamnet {filename}')
                        return
                    _write_json(path, content)
                    if filename not in pool:
                        pool.append(filename)
                        pool.sort()
                        _write_json(POOL_INDEX, pool)

                self._respond(200, 'OK')
            except Exception as e:
                self._respond(500, str(e))
        elif self.path == '/set-song-haften':
            data = self._read_json_body()
            if data is None:
                return
            try:
                filename = data.get('filename')
                valda = data.get('haften')

                if not _valid_song_filename(filename):
                    self._reject(400, 'Ogiltigt filnamn', filename)
                    return
                if not isinstance(valda, list):
                    self._reject(400, 'haften måste vara en lista')
                    return

                with index_lock:
                    # Bygg klart alla ändringar innan något skrivs, så ett fel
                    # mitt i inte lämnar häftesfilerna halvuppdaterade.
                    att_skriva = []
                    for h, path, lista in _iter_haften():
                        hid = h['id']
                        namn = h.get('namn')
                        if not isinstance(namn, str) or namn == '':
                            continue
                        if hid in valda and filename not in lista:
                            lista = lista + [filename]
                        elif hid not in valda and filename in lista:
                            lista = [f for f in lista if f != filename]
                        else:
                            continue
                        att_skriva.append((path, lista))

                    for path, lista in att_skriva:
                        _write_json(path, lista)

                self._respond(200, 'OK')
            except Exception as e:
                self._respond(500, str(e))
        elif self.path == '/save-haft':
            data = self._read_json_body()
            if data is None:
                return
            try:
                hid = data.get('id')
                namn = data.get('namn')
                filenames = data.get('filenames')

                if not _valid_haft_id(hid):
                    self._reject(400, 'Ogiltigt häftes-id', hid)
                    return
                if not isinstance(namn, str) or namn.strip() == '':
                    self._reject(400, 'Häftet måste ha ett namn')
                    return
                if filenames is None:
                    filenames = []
                if not isinstance(filenames, list) or not all(_valid_song_filename(f) for f in filenames):
                    self._reject(400, 'filenames måste vara en lista med låtfilnamn', filenames)
                    return
                if len(set(filenames)) != len(filenames):
                    self._reject(400, 'filenames innehåller dubbletter')
                    return

                with index_lock:
                    pool = _read_json(POOL_INDEX, [])
                    saknade = [f for f in filenames if f not in pool]
                    if saknade:
                        self._reject(400, f'Okända låtar: {", ".join(saknade)}')
                        return

                    os.makedirs(HAFTEN_DIR, exist_ok=True)
                    _write_json(os.path.join(HAFTEN_DIR, hid + '.json'), filenames)

                    index_path = os.path.join(HAFTEN_DIR, 'index.json')
                    index = _read_json(index_path, [])
                    for h in index:
                        if h.get('id') == hid:
                            h['namn'] = namn.strip()
                            break
                    else:
                        index.append({'id': hid, 'namn': namn.strip()})
                    _write_json(index_path, index)

                self._respond(200, 'OK')
            except Exception as e:
                self._respond(500, str(e))
        elif self.path == '/delete-song':
            data = self._read_json_body()
            if data is None:
                return
            try:
                filename = data.get('filename')

                if not _valid_song_filename(filename):
                    self._reject(400, 'Ogiltigt filnamn', filename)
                    return

                with index_lock:
                    pool = _read_json(POOL_INDEX, [])
                    if filename not in pool:
                        self._reject(404, f'Okänd låt: {filename}')
                        return

                    # Bygg klart alla ändringar innan något skrivs, och skriv
                    # referenserna före filen — ett avbrott ska lämna en
                    # föräldralös fil, inte ett häfte som pekar på något som
                    # saknas.
                    att_skriva = [(POOL_INDEX, [f for f in pool if f != filename])]

                    for _h, path, lista in _iter_haften():
                        if filename in lista:
                            att_skriva.append((path, [f for f in lista if f != filename]))

                    for path, lista in att_skriva:
                        _write_json(path, lista)

                    song_path = os.path.join('songs', filename)
                    if os.path.exists(song_path):
                        os.remove(song_path)

                self._respond(200, 'OK')
            except Exception as e:
                self._respond(500, str(e))
        elif self.path == '/delete-haft':
            data = self._read_json_body()
            if data is None:
                return
            try:
                hid = data.get('id')

                if not _valid_haft_id(hid):
                    self._reject(400, 'Ogiltigt häftes-id', hid)
                    return

                with index_lock:
                    index_path = os.path.join(HAFTEN_DIR, 'index.json')
                    index = _read_json(index_path, [])
                    if not any(h.get('id') == hid for h in index):
                        self._reject(404, f'Okänt häfte: {hid}')
                        return

                    _write_json(index_path, [h for h in index if h.get('id') != hid])

                    # Låtfilerna rörs inte — bara urvalet försvinner.
                    haft_path = os.path.join(HAFTEN_DIR, hid + '.json')
                    if os.path.exists(haft_path):
                        os.remove(haft_path)

                self._respond(200, 'OK')
            except Exception as e:
                self._respond(500, str(e))
        else:
            self._reject(404, 'Not found')

    def _read_json_body(self):
        """Läser och tolkar request-kroppen som ett JSON-objekt. Svarar själv
        och returnerar None om den saknas, är för stor eller inte går att tolka."""
        # Kravet tvingar fram en CORS-preflight som servern aldrig godkänner, så
        # en främmande webbsida kan inte skriva hit via webbläsaren. text/plain
        # och formulärtyper skickas utan preflight och måste därför nekas.
        content_type = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        if content_type != 'application/json':
            self._reject(415, 'Content-Type måste vara application/json', content_type)
            return None
        try:
            length = int(self.headers.get('Content-Length', 0))
        except ValueError:
            length = -1
        if length < 0:
            self._reject(400, 'Ogiltig Content-Length')
            return None
        if length > MAX_BODY_SIZE:
            self._reject(413, 'För stor request')
            return None
        try:
            data = json.loads(self.rfile.read(length))
        except ValueError:
            self._reject(400, 'Ogiltig JSON')
            return None
        if not isinstance(data, dict):
            self._reject(400, 'Förväntade ett JSON-objekt')
            return None
        return data

    def _reject(self, code, message, indata=None):
        # indata loggas med %r så att radbrytningar i den inte kan förfalska loggrader.
        logger.warning('%s %s från %s avvisad (%d): %s%s',
                       self.command, self.path, self.client_address[0], code, message,
                       '' if indata is None else ' — %r' % (indata,))
        self._respond(code, message)

    def _respond(self, code, message):
        body = message.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', len(body))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        # Tysta GET-loggar för statiska filer, visa bara POST
        if self.command == 'POST':
            super().log_message(fmt, *args)

if __name__ == '__main__':
    port = 8005
    # Bara loopback: servern skriver och raderar filer utan inloggning.
    print(f'Låtbok-server startar på http://localhost:{port}')
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
