"""Run from the deployment timer. Signing material stays outside the web root."""
import hashlib,io,json,re,sys,time,uuid,zipfile,base64
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.serialization import pkcs7
from queero_push import db

def package(cfg,number,key,cert,wwdr,images,code):
    member=str(int(number)).zfill(6)
    card={'formatVersion':1,'passTypeIdentifier':cfg['passTypeIdentifier'],'teamIdentifier':cfg['teamIdentifier'],
          'serialNumber':str(uuid.uuid4()),'organizationName':'Queero','description':'Queero – členské číslo',
          'barcodes':[{'format':'PKBarcodeFormatQR','message':code,'messageEncoding':'iso-8859-1'}],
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

def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

def google_link(issuer,account,key,owner,number,code):
    """Odkaz pro Google Wallet: karta je celá v podepsaném JWT, Google API se nevolá."""
    member=str(int(number)).zfill(6)
    text=lambda value:{'defaultValue':{'language':'cs','value':value}}
    class_id=f'{issuer}.queero_member'
    # Jiné číslo nebo jiný účet = jiná karta.
    object_id=f'{class_id}_{member}_{uuid.UUID(owner).hex}'
    card={'id':object_id,'classId':class_id,'cardTitle':text('Queero'),'subheader':text('ČLENSKÉ ČÍSLO'),'header':text(member),
          'hexBackgroundColor':'#211538','barcode':{'type':'QR_CODE','value':code},'logo':{'sourceUri':{'uri':'https://queero.eu/assets/icons/icon-512.png'},'contentDescription':text('Queero')},
          'textModulesData':[{'id':'terms','header':'Členství','body':'Karta slouží pouze k identifikaci členského čísla. Platnost výhod ověřuje obsluha v Queero.'}]}
    claims={'iss':account,'aud':'google','typ':'savetowallet','iat':int(time.time()),'origins':['https://queero.eu'],
            'payload':{'genericClasses':[{'id':class_id}],'genericObjects':[card]}}
    raw='.'.join(b64(json.dumps(part,ensure_ascii=False,separators=(',',':')).encode()) for part in ({'alg':'RS256','typ':'JWT'},claims))
    return 'https://pay.google.com/gp/v/save/'+raw+'.'+b64(key.sign(raw.encode(),padding.PKCS1v15(),hashes.SHA256()))

def apple(root,cfg):
    key=serialization.load_pem_private_key((root/'pass.key').read_bytes(),None)
    cert=x509.load_pem_x509_certificate((root/'pass.pem').read_bytes())
    wwdr=x509.load_pem_x509_certificate((root/'wwdr.pem').read_bytes())
    images={n:(root/n).read_bytes() for n in ('icon.png','icon@2x.png','icon@3x.png')}
    rows=json.loads(db("""insert into private.q_wallet_status(ready) values(now()) on conflict(id) do update set ready=now();
      select coalesce(json_agg(r),'[]') from (select w.owner_id,w.member_no,m.card_code from private.q_wallet w join public.members m on m.user_id=w.owner_id where w.package is null order by w.requested limit 40) r;"""))
    for row in rows:
        number=int(row['member_no'])
        data=base64.b64encode(package(cfg,number,key,cert,wwdr,images,'QUEERO-M:'+row['card_code'])).decode()
        db(f"update private.q_wallet set package=decode('{data}','base64') where owner_id='{uuid.UUID(row['owner_id'])}' and member_no={number} and package is null;")

def google(root,cfg):
    issuer=str(int(cfg['googleIssuerId']))
    service=json.loads((root/'google.json').read_text())
    key=serialization.load_pem_private_key(service['private_key'].encode(),None)
    rows=json.loads(db("""insert into private.q_wallet_status(ready,google_ready) values('epoch',now()) on conflict(id) do update set google_ready=now();
      select coalesce(json_agg(r),'[]') from (select w.owner_id,w.member_no,m.card_code from private.q_wallet w join public.members m on m.user_id=w.owner_id where w.google_requested and w.google_no is distinct from w.member_no order by w.requested limit 40) r;"""))
    for row in rows:
        number=int(row['member_no']);owner=str(uuid.UUID(row['owner_id']))
        link=google_link(issuer,service['client_email'],key,owner,number,'QUEERO-M:'+row['card_code'])
        if not re.fullmatch(r'https://pay\.google\.com/gp/v/save/[A-Za-z0-9._-]+',link):raise ValueError('Neplatný odkaz')
        db(f"update private.q_wallet set google='{link}',google_no={number} where owner_id='{owner}' and member_no={number};")

def main():
    root=Path('/etc/nexo/wallet')
    cfg=json.loads((root/'config.json').read_text())
    # Apple a Google se nastavují nezávisle na sobě.
    failed=False
    for ready,run in ((cfg.get('passTypeIdentifier'),apple),(cfg.get('googleIssuerId'),google)):
        if not ready:continue
        try:run(root,cfg)
        except Exception as error:
            failed=True;print(f'Wallet {run.__name__}: {type(error).__name__}: {error}',file=sys.stderr)
    if failed:raise SystemExit(1)

if __name__=='__main__':main()
