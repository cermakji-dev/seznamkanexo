#!/usr/bin/env python3
"""Move legacy chat images via Storage API; never delete an unverified copy."""
import hashlib
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def migrate():
    env = {}
    for line in Path('/opt/nexo-supabase/.env').read_text().splitlines():
        if '=' in line and not line.startswith('#'):
            k, v = line.split('=', 1)
            env[k] = v.strip().strip('"').strip("'")
    port = int(env['KONG_HTTP_PORT'].rsplit(':', 1)[-1])
    base = f'http://127.0.0.1:{port}/storage/v1'
    key = env['SERVICE_ROLE_KEY']
    headers = {'Authorization': 'Bearer ' + key, 'apikey': key, 'Cache-Control': 'no-cache'}

    def request(method, path, data=None, extra=None):
        req = urllib.request.Request(base + path, data=data, method=method,
                                     headers={**headers, **(extra or {})})
        with urllib.request.urlopen(req, timeout=60) as response:
            return response.read()

    if '--purge' in sys.argv:
        req = urllib.request.Request(f'http://127.0.0.1:{port}/rest/v1/rpc/nexo_purge_expired_chat_photos',
                                     data=b'{}', headers={**headers, 'Content-Type':'application/json'}, method='POST')
        with urllib.request.urlopen(req,timeout=15): pass
        return 0

    query = """select coalesce(json_agg(name), '[]'::json) from storage.objects
               where bucket_id='photos' and split_part(name,'/',2)='chat'"""
    paths = json.loads(subprocess.check_output(
        ['docker', 'exec', '-i', '-e', 'PGPASSWORD=' + env['POSTGRES_PASSWORD'],
         'nexo-db', 'psql', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres',
         '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', query], text=True, stderr=subprocess.DEVNULL))
    failed = 0
    moved = 0
    for name in paths:
        path = urllib.parse.quote(name, safe='/')
        try:
            original = request('GET', '/object/authenticated/photos/' + path)
            try:
                request('POST', '/object/chat-media/' + path, original,
                        {'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'Cache-Control': 'max-age=0'})
            except urllib.error.HTTPError as error:
                # A prior attempt may already have copied this file. Verify it below.
                if error.code not in (400, 409):
                    raise
            copy = request('GET', '/object/authenticated/chat-media/' + path)
            if hashlib.sha256(original).digest() != hashlib.sha256(copy).digest():
                raise ValueError('Copy mismatch')
            request('DELETE', '/object/photos', json.dumps({'prefixes': [name]}).encode(),
                    {'Content-Type': 'application/json'})
            moved += 1
        except Exception:
            failed += 1
    print(f'Chat media: migrated {moved}; pending/error {failed}.')
    return 1 if failed else 0


if __name__ == '__main__':
    try:
        sys.exit(migrate())
    except Exception:
        print('Chat media migration failed; will retry. No unverified original deleted.', file=sys.stderr)
        sys.exit(1)
