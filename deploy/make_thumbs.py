#!/usr/bin/env python3
"""Queero — dopočítá malé náhledy profilových fotek (<uživatel>/t/<název>.jpg).

Originály nikdy nemění ani nemaže. Smaže jen náhledy, jejichž originál už neexistuje.
Potřebuje Pillow (sudo apt-get install -y python3-pil). Spouští ho deploy/update.sh."""
import io
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

MAX_SIDE, QUALITY, BATCH = 640, 78, 100

# Stejné pravidlo jako thumbPath v js/private-photos.js: <uživatel>/<název>.<přípona> -> <uživatel>/t/<název>.jpg
NAMES = """with o as (select name from storage.objects where bucket_id = 'photos'),
p as (select name, regexp_replace(name, '^([^/]+)/([^/]+)[.](jpe?g|png|webp|gif)$', '\\1/t/\\2.jpg', 'i') as thumb
      from o where name ~* '^[^/]+/[^/]+[.](jpe?g|png|webp|gif)$')
select json_build_object(
  'missing', coalesce((select json_agg(x) from (select name, thumb from p
      where not exists (select 1 from o where o.name = p.thumb) order by random() limit %d) x), '[]'::json),
  'orphans', coalesce((select json_agg(name) from (select name from o
      where name ~ '^[^/]+/t/[^/]+[.]jpg$' and not exists (select 1 from p where p.thumb = o.name) limit %d) y), '[]'::json))
""" % (BATCH, BATCH)


def thumbnail(data):
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=QUALITY)  # bez EXIF
    return out.getvalue()


def main():
    env = {}
    for line in Path('/opt/nexo-supabase/.env').read_text().splitlines():
        if '=' in line and not line.startswith('#'):
            k, v = line.split('=', 1)
            env[k] = v.strip().strip('"').strip("'")
    base = f"http://127.0.0.1:{int(env['KONG_HTTP_PORT'].rsplit(':', 1)[-1])}/storage/v1"
    key = env['SERVICE_ROLE_KEY']

    def request(method, path, data=None, content_type=None):
        headers = {'Authorization': 'Bearer ' + key, 'apikey': key}
        if content_type:
            headers['Content-Type'] = content_type
        req = urllib.request.Request(base + path, data=data, method=method, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.read()

    found = json.loads(subprocess.check_output(
        ['docker', 'exec', '-i', '-e', 'PGPASSWORD=' + env['POSTGRES_PASSWORD'],
         'nexo-db', 'psql', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres',
         '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', NAMES], text=True, stderr=subprocess.DEVNULL))
    made = failed = 0
    for row in found['missing']:
        try:
            small = thumbnail(request('GET', '/object/authenticated/photos/' + urllib.parse.quote(row['name'])))
            request('POST', '/object/photos/' + urllib.parse.quote(row['thumb']), small, 'image/jpeg')
            made += 1
        except Exception:
            failed += 1
    if found['orphans']:
        request('DELETE', '/object/photos', json.dumps({'prefixes': found['orphans']}).encode(), 'application/json')
    if made or failed or found['orphans']:
        print(f"Náhledy: vytvořeno {made}, chyb {failed}, odstraněno osiřelých {len(found['orphans'])}.")


if __name__ == '__main__':
    main()
