"""Run from the deployment timer. Signing material stays outside the web root."""
import hashlib,io,json,uuid,zipfile,base64
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.serialization import pkcs7
from queero_push import db

def package(cfg,number,key,cert,wwdr,images):
    member=str(int(number)).zfill(6)
    card={'formatVersion':1,'passTypeIdentifier':cfg['passTypeIdentifier'],'teamIdentifier':cfg['teamIdentifier'],
          'serialNumber':str(uuid.uuid4()),'organizationName':'Queero','description':'Queero – členské číslo',
          'backgroundColor':'rgb(33,21,56)','foregroundColor':'rgb(255,255,255)','logoText':'Queero',
          'generic':{'primaryFields':[{'label':'ČLENSKÉ ČÍSLO','key':'member','value':member}],
                     'backFields':[{'label':'Členství','key':'terms','value':'Karta slouží pouze k identifikaci členského čísla. Platnost výhod ověřuje obsluha v Queero.'}]}}
    files={**images,'pass.json':json.dumps(card,ensure_ascii=False).encode()}
    manifest=json.dumps({n:hashlib.sha1(b).hexdigest() for n,b in files.items()}).encode()
    files['manifest.json']=manifest
    files['signature']=pkcs7.PKCS7SignatureBuilder().set_data(manifest).add_signer(cert,key,hashes.SHA256()).add_certificate(wwdr).sign(serialization.Encoding.DER,[pkcs7.PKCS7Options.Binary,pkcs7.PKCS7Options.DetachedSignature])
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
        for name,value in files.items():z.writestr(name,value)
    return stream.getvalue()

def main():
    root=Path('/etc/nexo/wallet')
    cfg=json.loads((root/'config.json').read_text())
    key=serialization.load_pem_private_key((root/'pass.key').read_bytes(),None)
    cert=x509.load_pem_x509_certificate((root/'pass.pem').read_bytes())
    wwdr=x509.load_pem_x509_certificate((root/'wwdr.pem').read_bytes())
    images={n:(root/n).read_bytes() for n in ('icon.png','icon@2x.png','icon@3x.png')}
    rows=json.loads(db("""insert into private.q_wallet_status(ready) values(now()) on conflict(id) do update set ready=now();
      select coalesce(json_agg(r),'[]') from (select owner_id,member_no from private.q_wallet where package is null order by requested limit 40) r;"""))
    for row in rows:
        number=int(row['member_no'])
        data=base64.b64encode(package(cfg,number,key,cert,wwdr,images)).decode()
        db(f"update private.q_wallet set package=decode('{data}','base64') where owner_id='{uuid.UUID(row['owner_id'])}' and member_no={number} and package is null;")

if __name__=='__main__':main()
