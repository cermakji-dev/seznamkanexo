"""Send a generic, payload-free Web Push to explicitly subscribed browsers."""
import base64, json, os, re, subprocess, time, urllib.parse, http.client, uuid
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from cryptography.hazmat.primitives import hashes, serialization as ser
from cryptography.hazmat.primitives.asymmetric import ec, utils

def db(sql):
    return subprocess.run(['docker','exec','-i','nexo-db','psql','-U','supabase_admin','-d','postgres','-qAtX','-v','ON_ERROR_STOP=1'],input=sql,text=True,check=True,capture_output=True,timeout=12).stdout.strip()

def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

def token(key,origin):
    def part(obj): return b64(json.dumps(obj,separators=(',',':')).encode())
    raw=part({'typ':'JWT','alg':'ES256'})+'.'+part({'aud':origin,'exp':int(time.time())+3600,'sub':'https://queero.eu/#provozovatel'})
    sig=key.sign(raw.encode(),ec.ECDSA(hashes.SHA256()))
    return raw+'.'+b64(b''.join(n.to_bytes(32,'big') for n in utils.decode_dss_signature(sig)))

def main():
    os.umask(0o077)
    path=Path('/var/lib/nexo/queero-vapid.pem')
    if not path.exists():
        with path.open('xb') as f:
            f.write(ec.generate_private_key(ec.SECP256R1()).private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption()))
    key=ser.load_pem_private_key(path.read_bytes(),None)
    pub=b64(key.public_key().public_bytes(ser.Encoding.X962,ser.PublicFormat.UncompressedPoint))
    rows=json.loads(db(f"""
        insert into private.q_vapid(public_key) values('{pub}') on conflict(id) do update set ready=now(), public_key=excluded.public_key;
        delete from private.q_devices where renewed<now()-interval '90 days';
        select coalesce(json_agg(x),'[]') from (
          select d.id,d.endpoint,max(m.created_at) as latest
          from private.q_devices d join public.messages m on m.recipient=d.owner_id
          where m.created_at>greatest(d.since,now()-interval '15 minutes') and m.read_at is null
          and not (d.muted ? m.sender::text) and not private.is_blocked(d.owner_id,m.sender)
          group by d.id order by max(m.created_at) limit 150
        ) x;
    """))
    def send(row):
        url=urllib.parse.urlsplit(row['endpoint'])
        if url.scheme!='https' or not re.fullmatch(r'fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|([a-z0-9-]+\.)?web\.push\.apple\.com',url.netloc):return ''
        conn=http.client.HTTPSConnection(url.netloc,timeout=4)
        try:
            auth='vapid t='+token(key,'https://'+url.netloc)+', k='+pub
            conn.request('POST',url.path+('?'+url.query if url.query else ''),body=b'',headers={'Authorization':auth,'TTL':'300','Urgency':'normal'})
            code=conn.getresponse().status
            ident=uuid.UUID(row['id'])
            if code in (404,410):return f"delete from private.q_devices where id='{ident}';"
            if 200<=code<300 and re.fullmatch(r'[0-9T+:.Z-]+',row['latest']):
                return f"update private.q_devices set since=greatest(since,'{row['latest']}') where id='{ident}';"
        except (OSError,http.client.HTTPException):pass
        finally:conn.close()
        return ''
    if rows:
        with ThreadPoolExecutor(max_workers=12) as pool:
            db(''.join(pool.map(send,rows)))

def watch(seconds=110,step=10):
    # Časovač serveru běží po 2 minutách; mezitím se nové zprávy hlídají po pár vteřinách.
    end=time.monotonic()+seconds
    while True:
        main()
        if time.monotonic()+step>=end:return
        time.sleep(step)

if __name__=='__main__':watch()
