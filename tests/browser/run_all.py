#!/usr/bin/env python3
"""Queero — automatické testy v prohlížeči (Chrome přes Playwright) se simulovanou Supabase.

Spuštění:  python3 tests/browser/run_all.py          (potřebuje: pip install playwright; Chrome nebo Chromium)
Proběhne web, seznamku, administraci a Vstup ve všech třech režimech, kontroluje chyby JavaScriptu,
přetékání na mobilu, překrývání horní lišty, souhlas při registraci, právní stránky bez přihlášení,
tlačítko Zpět, hlavní akce administrace a porušení bezpečnostní politiky CSP."""
import functools, http.server, os, re, shutil, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('QUEERO_TEST_PORT', '8811'))
B = f'http://localhost:{PORT}'
FULL = open(os.path.join(HERE, 'mock_full.js')).read()
ADM = open(os.path.join(HERE, 'mock_admin.js')).read()
CSP = re.search(r'add_header Content-Security-Policy "(.*)" always;', open(os.path.join(ROOT, 'deploy', 'csp.conf')).read()).group(1)
CSP = CSP.replace('$host', f'localhost:{PORT}').replace('SUPABASE_ORIGIN', '').replace('SUPABASE_WS', '')

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        super().end_headers()
    def log_message(self, *a):
        pass

results, failures = [], []
def check(name, ok, detail=''):
    (results if ok else failures).append(f'{"OK  " if ok else "FAIL"} {name}{(" — " + detail) if detail and not ok else ""}')

def chrome():
    for c in [os.environ.get('CHROME'), '/usr/bin/google-chrome', shutil.which('google-chrome'), shutil.which('chromium')]:
        if c and os.path.exists(c):
            return c
    return None

def page(b, width=1280, theme='dark', init='', mock=FULL, mobile=False):
    ctx = b.new_context(viewport={'width': width, 'height': 844 if mobile else 900}, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script(f"localStorage.setItem('nexo-theme','{theme}');" + init)
    pg = ctx.new_page()
    pg.errors = []
    pg.on('pageerror', lambda e: pg.errors.append(str(e)))
    pg.on('console', lambda m: ('Content Security Policy' in m.text) and pg.errors.append('CSP: ' + m.text[:160]))
    pg.route(lambda u: not u.startswith(B) and '/dist/supabase.' not in u, lambda r: r.abort())
    pg.route('**/dist/supabase.*.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mock))
    return ctx, pg

def go(pg, path, wait=1100):
    pg.goto(B + path, wait_until='domcontentloaded')
    pg.wait_for_timeout(wait)

def main():
    srv = http.server.ThreadingHTTPServer(('', PORT), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    exe = chrome()
    # 0) dist/ odpovídá zdrojům v css/ a js/ (jinak by se úprava na webu neprojevila)
    sys.path.insert(0, os.path.join(ROOT, 'deploy'))
    import build
    stale = build.check()
    check('dist/ odpovídá zdrojům (python3 deploy/build.py)', not stale, '; '.join(stale))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=exe, args=['--no-sandbox']) if exe else p.chromium.launch()

        # 1) Všechny stránky ve třech režimech, počítač i mobil
        for theme in ['dark', 'light', 'color']:
            for width, mobile in [(1280, False), (390, True)]:
                for path in ['/', '/#soukromi', '/#shop', '/app/#okoli', '/app/#zpravy', '/app/#profil', '/admin/#prehled', '/admin/#akce', '/admin/#nahlaseni', '/vstup/']:
                    ctx, pg = page(b, width, theme, mock=ADM if path.startswith('/admin') else FULL, mobile=mobile)
                    go(pg, path)
                    over = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
                    check(f'{theme} {width}px {path}', not pg.errors and over <= 0, '; '.join(pg.errors[:2]) or f'přetéká o {over}px')
                    ctx.close()

        # 2) Horní lišta na mobilu se nepřekrývá (web i seznamka)
        for width in [360, 390]:
            for path, sel in [('/', '.topbar'), ('/app/#okoli', '.app-bar')]:
                ctx, pg = page(b, width, mobile=True)
                go(pg, path)
                overlap = pg.evaluate(f"""(() => {{
                  const els = [...document.querySelectorAll('{sel} a, {sel} button')].filter(e => e.offsetParent && e.getBoundingClientRect().width > 0);
                  const r = els.map(e => e.getBoundingClientRect());
                  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {{
                    const a = r[i], c = r[j];
                    if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
                    if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) return els[i].className + ' × ' + els[j].className;
                    if (a.right > innerWidth + 1) return 'mimo obrazovku: ' + els[i].className;
                  }}
                  return '';
                }})()""")
                check(f'lišta bez překrývání {path} {width}px', not overlap, overlap)
                ctx.close()

        # 3) Seznamka: záložky, souhlas při registraci a u staršího účtu
        ctx, pg = page(b)
        go(pg, '/app/#okoli')
        for tab in ['swipe', 'zajem', 'zpravy', 'profil', 'okoli']:
            pg.evaluate(f"location.hash = '#{tab}'"); pg.wait_for_timeout(300)
        check('seznamka: záložky bez chyb', not pg.errors, '; '.join(pg.errors[:2]))
        ctx.close()
        ctx, pg = page(b, init="localStorage.setItem('mock-me','none')")
        go(pg, '/app/')
        check('registrace: povinný souhlas s pravidly i citlivými údaji', pg.locator('#dOnboard input[type=checkbox][required]').count() == 2)
        ctx.close()
        ctx, pg = page(b, init="localStorage.setItem('mock-consent','missing')")
        go(pg, '/app/', 1500)
        check('starší účet: dotaz na souhlas', pg.is_visible('#dConsent'))
        ctx.close()

        # 3b) Výpadek sítě: zpráva počká, po připojení odejde jednou a dotáhne se i to, co mezitím přišlo
        ctx, pg = page(b, 390, 'light', mobile=True)
        other = '00000000-0000-4000-8000-000000000000'
        go(pg, '/app/#zpravy/' + other, 1500)
        ctx.set_offline(True); pg.wait_for_timeout(200)
        check('výpadek: štítek Jsi offline', pg.is_visible('#dOffline.show'))
        pg.fill('#dChatInput', 'Zpráva z tunelu'); pg.click('#dChatForm .d-send'); pg.wait_for_timeout(500)
        check('výpadek: zpráva čeká na připojení', 'Čeká na připojení' in pg.inner_text('#chatBody'))
        pg.evaluate(f"mockMessages.push({{id:'missed',sender:'{other}',recipient:'00000000-0000-4000-8000-0000000000ff',body:'Přišlo při výpadku',kind:'text',created_at:new Date().toISOString(),read_at:null,reactions:{{}}}})")
        ctx.set_offline(False); pg.wait_for_timeout(900)
        text = pg.inner_text('#chatBody')
        check('po připojení: zpráva odeslaná jednou', text.count('Zpráva z tunelu') == 1 and 'Čeká na' not in text and pg.evaluate("mockMessages.filter(m=>m.body==='Zpráva z tunelu').length") == 1, text[-200:])
        check('po připojení: dotažená zmeškaná zpráva', 'Přišlo při výpadku' in text and not pg.is_visible('#dOffline'), text[-200:])
        check('výpadek: bez chyb skriptu', not pg.errors, '; '.join(pg.errors[:2]))
        ctx.close()
        ctx, pg = page(b)
        go(pg, '/app/', 600)
        pg.evaluate('navigator.serviceWorker.ready.then(() => 1)')
        ctx.set_offline(True)
        pg.goto(B + '/app/', wait_until='domcontentloaded')
        check('otevření bez připojení: vlastní stránka', 'Jsi offline' in pg.inner_text('body'))
        ctx.close()

        # 3c) Vstupenka: do kalendáře, fokus v okně a zpět; písma jen z vlastního serveru
        ctx, pg = page(b)
        outside = []
        pg.on('request', lambda r: r.url.startswith('http') and not r.url.startswith(B) and outside.append(r.url))
        go(pg, '/#ucet')
        pg.focus('[data-act=show-ticket]'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
        ics = pg.evaluate("decodeURIComponent(document.querySelector('.w-ticket-modal a[download]').href.split(',').slice(1).join(','))")
        check('vstupenka do kalendáře', 'SUMMARY:Speed Dating\\; 25–35' in ics and 'Ječná 12\\, Praha 2' in ics.replace('\r\n ', '') and 'AB3D' not in ics and all(len(x.encode()) <= 75 for x in ics.split('\r\n')), ics)
        for _ in range(6): pg.keyboard.press('Tab')
        check('okno: Tab zůstane uvnitř', pg.evaluate("document.querySelector('#modal').contains(document.activeElement)"))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        check('okno: po zavření fokus zpět', pg.evaluate("document.activeElement.dataset.act") == 'show-ticket')
        check('písma z vlastního serveru', pg.evaluate("document.fonts.ready.then(() => document.fonts.check('16px \"Hanken Grotesk\"', 'ěšč') && [...document.fonts].some(f => f.status === 'loaded'))") and not any('font' in u for u in outside), str(outside[:2]))
        ctx.close()

        # 3d) Registrace a obnova hesla e-mailem (po deploy/setup-email.sh), odkazy z e-mailu, výchozí testovací režim
        mail = FULL.replace('queero_access_closed: () => false', 'queero_access_closed: () => false, queero_email_ready: () => true')
        out = "localStorage.setItem('mock-logged-out','1');"
        ctx, pg = page(b, init=out, mock=mail)
        go(pg, '/app/')
        check('nové zařízení: začíná registrací', 'Založit účet' in pg.inner_text('.d-auth-card'))
        go(pg, '/app/#prihlaseni')
        pg.click('[data-m=reset]')
        check('zapomenuté heslo', 'Obnova hesla' in pg.inner_text('.d-auth-card'))
        pg.click('[data-m=login]'); pg.click('[data-m=signup]')
        pg.fill('#dAuth [name=email]', 'novy@queero.test'); pg.fill('#dAuth [name=password]', 'heslo12345'); pg.check('#dAuth [name=adult]')
        pg.click('#dAuth .btn-grad'); pg.wait_for_timeout(200)
        check('registrace: zkontroluj e-mail', 'novy@queero.test' in pg.inner_text('#modal') and pg.evaluate("mockSignup.email") == 'novy@queero.test')
        pg.click('[data-d=auth-resend]'); pg.wait_for_timeout(100)
        check('registrace: poslat znovu', pg.evaluate("mockResend.email") == 'novy@queero.test' and pg.is_disabled('[data-d=auth-resend]'))
        go(pg, '/app/?token_hash=abc&type=email')
        check('odkaz z e-mailu: přihlásí a zmizí z adresy', pg.evaluate("mockOtp.token_hash") == 'abc' and 'token' not in pg.url and pg.locator('.d-shell').count() == 1)
        go(pg, '/app/?token_hash=abc&type=recovery')
        check('odkaz z e-mailu: nové heslo', pg.is_visible('#dNewPass'))
        go(pg, '/app/?token_hash=stary&type=email')
        check('odkaz z e-mailu: prošlý', 'Odkaz už neplatí' in pg.inner_text('#toast') and pg.is_visible('#dAuth') and not pg.errors, '; '.join(pg.errors[:2]))
        go(pg, '/')
        pg.evaluate("document.querySelector('[data-act=login]')?.click()"); pg.wait_for_timeout(100)
        if pg.locator('#wAuth').count() == 0: go(pg, '/#ucet')
        pg.click('[data-act=auth-mode][data-m=signup]'); pg.fill('#wAuth [name=email]', 'web@queero.test'); pg.fill('#wAuth [name=password]', 'heslo12345'); pg.check('#wAuth [type=checkbox]')
        pg.click('#wAuth .btn-grad'); pg.wait_for_timeout(200)
        check('registrace na webu: zkontroluj e-mail', 'web@queero.test' in pg.inner_text('#modal') and pg.evaluate("mockSignup.email") == 'web@queero.test')
        ctx.close()
        ctx, pg = page(b, init=out)
        go(pg, '/app/')
        check('bez e-mailů se obnova hesla nenabízí', pg.locator('[data-m=reset]').count() == 0 and pg.locator('[data-m=login]').count() == 1)
        ctx.close()

        # 3e) Dlouhá konverzace: po částech, bez poskočení, překreslí se jen změněný řádek
        LONG = FULL.replace("Array.from({ length: 8 }", "Array.from({ length: 170 }").replace("[i], kind: 'text'", "[i % 8] + ' č.' + i, reply_to: i === 165 ? 'm3' : null, kind: 'text'").replace("now - (8 - i) * 6", "now - (170 - i) * 6")
        ctx, pg = page(b, 390, mobile=True, mock=LONG)
        go(pg, '/app/#zpravy/' + other, 900)
        rows = "document.querySelectorAll('#chatBody [data-msg-id]').length"
        n = pg.evaluate(rows)
        check('chat: otevře se s posledními zprávami dole', n == 50 and pg.evaluate("(()=>{const b=document.querySelector('#chatBody');return b.scrollHeight-b.clientHeight-b.scrollTop<3})()"), str(n))
        shift = pg.evaluate("""async()=>{const b=document.querySelector('#chatBody');b.scrollTop=300;
          const n=[...b.querySelectorAll('[data-msg-id]')].find(x=>x.getBoundingClientRect().bottom>b.getBoundingClientRect().top),t=n.getBoundingClientRect().top;
          await new Promise(r=>setTimeout(r,500));return [n.isConnected,Math.abs(n.getBoundingClientRect().top-t)]}""")
        check('chat: starší zprávy se dotáhnou a text neposkočí', pg.evaluate(rows) == 99 and shift[0] and shift[1] < 2, f'{pg.evaluate(rows)} {shift}')
        pg.evaluate("document.querySelector('#chatBody').scrollTop=1e6"); pg.wait_for_timeout(100)
        pg.evaluate("window.keep=document.querySelector('[data-msg-id=m160]');document.querySelector('[data-msg-id=m165] [data-d=reply-jump]').click()"); pg.wait_for_timeout(2200)
        ids = pg.evaluate("[...document.querySelectorAll('#chatBody [data-msg-id]')].map(x=>+x.dataset.msgId.slice(1))")
        check('chat: odpověď dojede na starou zprávu, nic nechybí ani se neopakuje', ids == list(range(170)) and pg.evaluate("document.querySelector('[data-msg-id=m3]').getBoundingClientRect().top>0"), str(len(ids)))
        check('chat: nezměněné řádky zůstaly na místě', pg.evaluate("keep.isConnected") and pg.locator('.d-chat-older').count() == 0 and not pg.errors, '; '.join(pg.errors[:2]))
        pg.fill('#dChatInput', 'nová zpráva'); pg.click('#dChatForm .d-send'); pg.wait_for_timeout(400)
        check('chat: odeslaná zpráva je jednou a dole', pg.locator('#chatBody .msg', has_text='nová zpráva').count() == 1 and pg.evaluate("keep.isConnected && document.querySelector('#chatBody').lastElementChild.textContent.includes('nová zpráva')"))
        ctx.close()

        # 3f) Bez fotky: barevná karta s písmenem bez černého přechodu, čitelné jméno; počty nepřečtených mají podklad
        ctx, pg = page(b, 390, 'light', mobile=True)
        go(pg, '/app/#swipe')
        css = lambda sel, prop: pg.evaluate("([s,p])=>getComputedStyle(document.querySelector(s))[p]", [sel, prop])
        def contrast(*colors):
            lum = [sum(w * (c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4) for w, c in zip((.2126, .7152, .0722), (int(x) / 255 for x in re.findall(r'\d+', col)[:3]))) for col in colors]
            return (max(lum) + .05) / (min(lum) + .05)
        check('swipe bez fotky: žádný černý blok', css('.pcard.top .pcard-info', 'backgroundImage') == 'none' and contrast(css('.pcard.top h2', 'color'), css('.pcard.top .d-av', 'backgroundColor')) >= 4.5)
        check('odznak počtu je vidět', css('.d-tabs .d-badge:not([hidden])', 'backgroundColor') != css('.d-tabs .d-badge:not([hidden])', 'color'))
        go(pg, '/app/#okoli')
        pg.click('.d-person-card .d-tile'); pg.wait_for_timeout(400)
        check('detail bez fotky: písmeno místo nápisu přes jméno', pg.locator('.d-profile-no-photo .d-av-initials').count() == 1 and 'Bez profilové' not in pg.inner_text('#modal') and not pg.errors)
        ctx.close()

        # 3g) Profil na telefonu: gesta dotykem a otevření z fotky
        DL = """download: async () => { const v=document.createElement('canvas');v.width=300;v.height=400;const g=v.getContext('2d');g.fillStyle='#8a5a44';g.fillRect(0,0,300,400);return {data:await new Promise(r=>v.toBlob(r,'image/jpeg')),error:null}; }, """
        PHOTOS = FULL.replace("photos: [], looking_for", "photos: i === 1 ? ['u/a.jpg', 'u/b.jpg'] : [`u/${i}.jpg`], looking_for", 1).replace("from: () => ({ upload:", "from: () => ({ " + DL + "upload:")
        ctx, pg = page(b, 390, mobile=True, mock=PHOTOS)
        cdp = ctx.new_cdp_session(pg)
        def drag(x, y, dx, dy, steps=8, hold=0, release=True):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
            for i in range(1, steps + 1):
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * i / steps, 'y': y + dy * i / steps}]}); pg.wait_for_timeout(12)
            pg.wait_for_timeout(hold)
            if release: cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        pos = lambda: pg.inner_text('#dProfilePosition')
        opened = lambda: pg.locator('#modal.open .modal-profile').count() == 1
        go(pg, '/app/#okoli')
        flown = pg.evaluate("""async()=>{const t=document.querySelector('.d-person-card .d-tile'),a=t.querySelector('.d-av').getBoundingClientRect();let first=null,last=null;t.click();
          for(let i=0;i<60;i++){await new Promise(requestAnimationFrame);const f=document.querySelector('.d-fly');if(f){const r=f.getBoundingClientRect();first??=[a.width,r.width,Math.abs(a.left+a.width/2-r.left-r.width/2)];last=r.width;window.flyTop=Math.abs(r.top-document.querySelector('.d-profile-media').getBoundingClientRect().top);}}
          return {first,last,left:document.querySelectorAll('.d-fly').length}}""")
        check('profil: fotka vyletí z karty a zmizí po sobě', flown['first'] and flown['first'][1] < 300 and flown['last'] > 380 and pg.evaluate('flyTop') < 4 and flown['left'] == 0, str(flown))
        pg.wait_for_timeout(200)
        check('profil: velká fotka je vidět', pg.evaluate("(()=>{const i=document.querySelector('#dProfileGallery img');return i.naturalWidth>0&&!i.style.background&&getComputedStyle(document.querySelector('.d-profile-caption')).opacity==='1'})()"))
        drag(200, 600, 0, 70, hold=150); pg.wait_for_timeout(350)
        check('profil: krátké stažení se vrátí', opened() and pg.evaluate("document.querySelector('.modal-profile').style.transform") == '')
        drag(300, 620, -170, 5); pg.wait_for_timeout(600)
        check('profil: tažení doleva ukáže dalšího', pos().startswith('2 /') and pg.locator('.d-profile-detail').count() == 1, pos())
        drag(300, 250, -180, 4); pg.wait_for_timeout(700)
        check('profil: více fotek se nejdřív prolistuje', pos().startswith('2 /') and pg.inner_text('#dGalleryCounter').startswith('2'), pos())
        drag(300, 250, -180, 4); pg.wait_for_timeout(600)
        check('profil: za poslední fotkou je další člověk', pos().startswith('3 /'), pos())
        drag(90, 620, 180, 4); pg.wait_for_timeout(600)
        check('profil: tažení doprava vrátí předchozího', pos().startswith('2 /'), pos())
        check('profil: listuje se jen gestem, bez šipek', pg.locator('.modal-profile [aria-label="Předchozí profil"], .modal-profile [aria-label="Další profil"], .d-profile-nav').count() == 0)
        pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(500)
        drag(100, 620, 200, 3); pg.wait_for_timeout(500)
        check('profil: před prvním člověkem nic není, karta se vrátí', pos().startswith('1 /') and pg.evaluate("document.querySelector('.d-profile-detail').style.transform") == '', pos())
        drag(200, 650, 0, -250); pg.wait_for_timeout(500)
        top = pg.evaluate("document.querySelector('.d-profile-layout').scrollTop")
        drag(200, 400, 0, 40, hold=150); pg.wait_for_timeout(300)
        check('profil: posouvání textu funguje dál', top > 20 and opened(), str(top))
        pg.evaluate("document.querySelector('.d-profile-layout').scrollTop=0")
        drag(200, 500, 0, 220); pg.wait_for_timeout(500)
        check('profil: stažení dolů zavře a uklidí', not opened() and pg.evaluate("document.body.style.overflow") == '' and not pg.errors, '; '.join(pg.errors[:2]))
        ctx.close()

        # 3g2) Plynulost: pomalý server nesmí zdržet další profil ani další kartu
        SLOW = PHOTOS + """;(()=>{window.sent=[];window.failSwipe=false;const mk=supabase.createClient;supabase.createClient=(...a)=>{const c=mk(...a),r=c.rpc;c.rpc=(n,x)=>{
          if(n==='swipe'){sent.push([x.p_target.slice(-2),x.p_liked]);return new Promise(k=>setTimeout(()=>k(failSwipe?{data:null,error:{message:'Zkus to znovu'}}:{data:false,error:null}),400));}
          return n==='profile_cards'?new Promise(k=>setTimeout(k,400)).then(()=>r.call(c,n,x)):r.call(c,n,x);};return c;};})();"""
        ctx, pg = page(b, 390, mobile=True, mock=SLOW)
        cdp = ctx.new_cdp_session(pg)
        go(pg, '/app/#okoli')
        pg.click('.d-person-card .d-tile'); pg.wait_for_selector('#modal.open .d-profile-detail'); pg.wait_for_timeout(600)
        drag(300, 620, -170, 5); pg.wait_for_timeout(120)
        quick = pos()
        check('profil: odcházející člověk odjíždí vedle nového', pg.evaluate("(()=>{const e=document.querySelector('.d-profile-leaving');return !e||Math.abs(e.getBoundingClientRect().y-document.querySelector('.modal-profile').getBoundingClientRect().y)<2})()"))
        drag(300, 620, -170, 5); pg.wait_for_timeout(120)
        check('profil: další se ukáže hned, i když server odpovídá pomalu', quick.startswith('2 /'), quick)
        pg.wait_for_timeout(900)
        check('profil: po přechodu zůstane jen jeden a je na místě', pg.locator('.d-profile-detail').count() == 1 and pg.evaluate("Math.abs(document.querySelector('.d-profile-detail').getBoundingClientRect().x)") < 1 and not pg.errors, '; '.join(pg.errors[:2]))
        go(pg, '/app/#swipe')
        box = pg.locator('.deck').bounding_box()
        check('swipe: karty jsou na střed', abs(box['x'] * 2 + box['width'] - 390) < 2 and box['width'] > 350, str(box))
        top = lambda: pg.evaluate("document.querySelector('.pcard.top').dataset.id.slice(-2)")
        pg.evaluate("window.second=[...document.querySelectorAll('.pcard')].at(-2)")
        seen = []
        for dx in (-160, 160, -160):
            seen.append(top()); drag(200, 380, dx, 0); pg.wait_for_timeout(60)
        check('swipe: další karta je připravená a nepřestavuje se', seen == ['00', '01', '02'] and top() == '03', str(seen))
        pg.wait_for_timeout(1500)
        check('swipe: rychlé tahy odejdou popořadě a každý jednou', pg.evaluate('sent') == [['00', False], ['01', True], ['02', False]], str(pg.evaluate('sent')))
        check('swipe: odletěné karty po sobě uklidí', pg.locator('.pcard').count() == 3 and pg.locator('.pcard.is-gone').count() == 0)
        pg.evaluate("const q=document.querySelector('.round-like');q.click();q.click()"); pg.wait_for_timeout(700)
        check('swipe: dvojklik nerozhodne o dvou lidech', len(pg.evaluate('sent')) == 4 and top() == '04', str(pg.evaluate('sent')))
        pg.evaluate('failSwipe=true'); drag(200, 380, 160, 0); pg.wait_for_timeout(700)
        check('swipe: když server odmítne, karta se vrátí', top() == '04' and not pg.errors, top())
        ctx.close()

        # 3g3) Vzhled na nejmenším telefonu: nic se neláme uprostřed slova a nepřekrývá
        ctx, pg = page(b, 320, mobile=True, init="localStorage.setItem('mock-plan','free');")
        go(pg, '/app/#swipe'); pg.click('[data-d=super]'); pg.wait_for_timeout(400)
        check('320px: hláška nerozláme odkaz', pg.evaluate("(()=>{const a=document.querySelector('#toast.show a');return !!a&&a.getBoundingClientRect().height<30})()"))
        go(pg, '/app/#momentky')
        check('320px: nadpis Momentky je na jednom řádku', pg.evaluate("document.querySelector('.d-view-head h1').getBoundingClientRect().height") < 50)
        go(pg, '/app/#okoli')
        check('320px: řazení se nepřekrývá', pg.evaluate("[...document.querySelectorAll('.q-sort .chip')].every(e=>e.scrollWidth<=e.clientWidth+1)"))
        go(pg, '/#komunita?sekce=novinky')
        check('320px: vybraná záložka je vidět', pg.evaluate("(()=>{const r=document.querySelector('.qc nav [aria-current]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()"))
        go(pg, '/vstup/')
        check('320px: odhlášení u vstupu je vidět celé', pg.evaluate("document.querySelector('[data-a=logout]').getBoundingClientRect().right<=innerWidth"))
        ctx.close()
        for theme in ('dark', 'light', 'color'):
            ctx, pg = page(b, 390, theme, mobile=True)
            go(pg, '/app/#profil')
            check(f'{theme}: tlačítko na profilové kartě je čitelné', pg.evaluate("(()=>{const s=getComputedStyle(document.querySelector('.d-pro-card')),L=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]},a=L(s.color),b=L(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})()") >= 4.5)
            go(pg, '/'); home = pg.evaluate("document.querySelector('#app').innerText.match(/The Pitch, (\\d\\d:\\d\\d)/)?.[1]")
            go(pg, '/#komunita'); hub = pg.evaluate("document.querySelector('.qc-card .qc-when b').innerText.slice(0,5)")
            check(f'{theme}: stejná akce má na webu všude stejný čas', bool(home) and home == hub, f'{home} {hub}')
            ctx.close()

        # 3g4) Nálady na malých kartičkách; fotky se ukazují přesně tak, jak jsou uložené, bez vodoznaku
        MOOD = FULL.replace('nexo_profile_moods: () => []', 'nexo_profile_moods: (a) => a.p_ids.map((id,i)=>({user_id:id,mood:["chat","coffee","date","walk","night","friends"][i%6],expires_at:new Date(Date.now()+3e6).toISOString()}))', 1)
        for w in (390, 320):
            ctx, pg = page(b, w, mobile=True, mock=MOOD)
            go(pg, '/app/#okoli', 900)
            check(f'{w}px: nálada je vidět celá a nepřekrývá jméno', pg.evaluate("(()=>{const a=[...document.querySelectorAll('.d-tile .d-mood-chip:not([hidden])')];return a.length>5&&a.every(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().bottom<=e.closest('.d-tile').querySelector('.d-tile-info').getBoundingClientRect().top+1)})()"))
            ctx.close()
        PHOTO = FULL.replace("photos: [], looking_for", "photos: [`u/${i}.jpg`], looking_for", 1).replace("from: () => ({ upload:", "from: () => ({ download: async () => ({data:window.__ph||=await new Promise(r=>{const c=document.createElement('canvas');c.width=300;c.height=400;c.getContext('2d').fillRect(0,0,300,400);c.toBlob(r,'image/jpeg')}),error:null}), upload:", 1)
        ctx, pg = page(b, 390, mobile=True, mock=PHOTO, init="window.blobs=new Map();{const c=URL.createObjectURL;URL.createObjectURL=b=>{const u=c.call(URL,b);blobs.set(u,b);return u}}")
        go(pg, '/app/#okoli', 900); pg.locator('.d-person-card .d-tile').first.click(); pg.wait_for_timeout(900)
        SAME = "(()=>{const u=document.querySelector('.d-gallery img').src;return u.startsWith('blob:')&&window.blobs.get(u)===window.__ph})()"
        check('fotka: bez vodoznaku', pg.evaluate(SAME))
        touch = ctx.new_cdp_session(pg)
        touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 190, 'y': 400}]}); pg.wait_for_timeout(700)
        check('fotka: podržení prstu ji nezmění', pg.evaluate(SAME) and not pg.errors, '; '.join(pg.errors[:2]))
        ctx.close()

        # 3h) První otevření: přihlášený vidí kostru stránky ještě před skripty, odhlášený ne; QR knihovna se dotáhne sama
        ctx, pg = page(b, 390, mobile=True, init="localStorage.setItem('sb-test-auth-token','{}');")
        held = []
        pg.route('**/dist/app.*.js', lambda r: held.append(r))
        pg.goto(B + '/app/#okoli', wait_until='commit'); pg.wait_for_selector('.d-skel i', state='visible', timeout=5000)
        check('kostra: vidět před načtením skriptů', pg.is_visible('.app-bar') and pg.locator('.d-person-card').count() == 0)
        for r in held: r.continue_()
        pg.wait_for_selector('.d-person-card', timeout=5000)
        check('kostra: po načtení zmizí', pg.locator('.d-skel').count() == 0 and not pg.evaluate("'boot' in document.documentElement.dataset") and not pg.errors, '; '.join(pg.errors[:2]))
        go(pg, '/app/#profil', 700)
        pg.evaluate("window.qrcode=undefined"); pg.click('[data-d=member-card]'); pg.wait_for_timeout(600)
        check('členská karta: QR kód se vykreslí', pg.locator('.d-member-card svg path').count() == 1 and not pg.errors)
        ctx.close()
        ctx, pg = page(b, 390, mobile=True, init="localStorage.setItem('mock-logged-out','1');localStorage.setItem('sb-test-auth-token','{}');")
        go(pg, '/app/')
        check('kostra: po vypršení přihlášení je čisté přihlášení', pg.is_visible('#dAuth') and pg.locator('.d-skel').count() == 0 and not pg.evaluate("'boot' in document.documentElement.dataset"))
        ctx.close()

        # 3i) Rozdělené skripty: Okolí se načte jednou a bez druhé části; co ji potřebuje dřív, na ni počká
        COUNT = ";(()=>{window.near=[];const mk=supabase.createClient;supabase.createClient=(...a)=>{const c=mk(...a),r=c.rpc;c.rpc=(n,x)=>{if(n==='nearby'&&!x.p_exclude_swiped)near.push([(x.p_filters.gender||[]).length,!!window.acct]);return n==='my_account'?new Promise(k=>setTimeout(k,80)).then(()=>{window.acct=true;return r(n,x)}):r(n,x)};return c}})();"
        start = lambda gender: "localStorage.setItem('nexo-dating-start', JSON.stringify({owner:'00000000-0000-4000-8000-0000000000ff',gender:%s}));" % gender
        for name, init, count in (('první návštěva', '', 1), ('další návštěva', start('null'), 1), ('změněná volba z jiného zařízení', start("'women'"), 2)):
            ctx, pg = page(b, 390, mobile=True, init=init, mock=FULL + COUNT)
            go(pg, '/app/#okoli', 900)
            near = pg.evaluate('near')
            check('start Okolí: ' + name, len(near) == count and near[-1][0] == 0 and near[0][1] == (not init) and pg.locator('.d-person-card').count() > 5 and not pg.errors, f"{near} {'; '.join(pg.errors[:2])}")
            ctx.close()
        for path, before, after in (('/app/#okoli', '.d-person-card', '#modal.open .d-form, #modal.open form'), ('/app/#profil', '.d-shell .d-loading', '[data-d=member-card]'), ('/app/#komunita', '.d-shell .d-loading', '#communityFeed')):
            ctx, pg = page(b, 390, mobile=True)
            held = []
            pg.route('**/dist/app-more.*.js', lambda r: held.append(r))
            pg.goto(B + path, wait_until='commit'); pg.wait_for_selector(before, timeout=5000)
            if path.endswith('okoli'): pg.locator('[data-d=filters]').first.evaluate('e => e.click()')
            pg.wait_for_timeout(300)
            waits = len(held) == 1 and pg.locator(after).count() == 0
            for r in held: r.continue_()
            pg.wait_for_selector(after, timeout=5000)
            check('druhá část skriptů: ' + path + ' na ni počká', waits and pg.locator('.d-shell .d-main > .d-loading').count() == 0 and not pg.errors, '; '.join(pg.errors[:2]))
            ctx.close()
        ctx, pg = page(b, 390, mobile=True)
        pg.route('**/dist/app-more.*.js', lambda r: r.abort())
        go(pg, '/app/#okoli'); pg.locator('[data-d=filters]').first.evaluate('e => e.click()'); pg.wait_for_timeout(300)
        told = 'nepodařilo načíst' in pg.inner_text('#toast') and pg.locator('.d-person-card').count() > 5
        pg.evaluate("document.querySelector('[data-d=view][data-v=me]').click()"); pg.wait_for_timeout(300)
        check('druhá část skriptů: výpadek se ohlásí a jde zkusit znovu', told and pg.is_visible('[data-d=retry-load]'))
        ctx.close()
        ctx, pg = page(b, 390, mobile=True)
        go(pg, '/app/#okoli')
        kept = pg.evaluate("!!localStorage.getItem('nexo-dating-start')")
        pg.evaluate("localStorage.setItem('mock-me','none')"); pg.reload(wait_until='domcontentloaded'); pg.wait_for_selector('.d-onboard, #dOnboard, form[id*=nboard]', timeout=5000)
        check('druhá část skriptů: registrace se vykreslí', kept and not pg.errors, '; '.join(pg.errors[:2]))
        ctx.close()

        # 3j) Zvuk nesmí vypnout hudbu z jiné appky: nic nehraje přes <audio>, iPhone má režim „ambient“, hlasovka jde přes Web Audio
        import base64, io, math, struct, wave as wavelib
        buf = io.BytesIO(); w = wavelib.open(buf, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
        w.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(i / 3))) for i in range(8000 * 3))); w.close()
        VOICE = (";(()=>{const mk=supabase.createClient;supabase.createClient=(...a)=>{const c=mk(...a),r=c.rpc;c.rpc=(n,x)=>n==='queero_voice_data'?Promise.resolve({data:{mime:'audio/wav',audio:'" + base64.b64encode(buf.getvalue()).decode()
                 + "'},error:null}):r(n,x);return c};Object.assign(mockMessages[0],{kind:'voice',body:'',voice_id:'v1'})})();")
        ctx, pg = page(b, 390, mobile=True, mock=FULL + VOICE, init='''window.elPlays=0;const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){elPlays++;return play.call(this)};
          window.started=[];const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){started.push([this.buffer.duration,a[1]||0]);return start.apply(this,a)};
          Object.defineProperty(navigator,'audioSession',{value:{type:'auto'},configurable:true});''')
        go(pg, '/app/#okoli', 700)
        pg.click('.d-view-head h1'); pg.wait_for_timeout(500); pg.click('.d-view-head h1')
        alert_ok = pg.evaluate('NexoMobile.preview()'); pg.wait_for_timeout(200)
        check('zvuk: upozornění hraje a hudbu nevypne', alert_ok and pg.evaluate("elPlays===0 && navigator.audioSession.type==='ambient' && started.some(x=>x[0]>.3)"), str(pg.evaluate('[elPlays,started]')))
        go(pg, '/app/#zpravy/00000000-0000-4000-8000-000000000000', 900)
        pg.click('[data-d=voice-play]'); pg.wait_for_timeout(700)
        check('hlasová zpráva: jedním klepnutím hraje vedle hudby', pg.locator('.qx-player button.on').count() == 1 and pg.evaluate("elPlays===0 && !document.querySelector('audio') && Number(document.querySelector('.qx-player input').value)>.2 && document.querySelectorAll('.qx-wave i.done').length>0") and not pg.errors, '; '.join(pg.errors[:2]))
        pg.click('[data-d=voice-play]'); pg.wait_for_timeout(150); at = float(pg.input_value('.qx-player input')); pg.wait_for_timeout(300)
        paused = float(pg.input_value('.qx-player input')) == at > 0 and pg.locator('.qx-player button.on').count() == 0
        pg.click('[data-d=voice-play]'); pg.wait_for_timeout(200)
        check('hlasová zpráva: pauza a pokračování', paused and abs(pg.evaluate('started.at(-1)[1]') - at) < .05)
        pg.evaluate("(()=>{const r=document.querySelector('.qx-player input');r.value=2.6;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(250)
        moved = abs(pg.evaluate('started.at(-1)[1]') - 2.6) < .05; pg.wait_for_timeout(700)
        check('hlasová zpráva: posun a konec', moved and pg.locator('.qx-player button.on').count() == 0 and float(pg.input_value('.qx-player input')) == 0 and not pg.errors)
        ctx.close()

        # 3k) Úvod: dnešní otevírací doba podle dne, žádná smyšlená nabídka, staré výchozí texty z databáze se nepoužijí
        friday = ['Dnes klub 20:00–05:00, chillout bar 14:00–05:00', 'Dnes bar 18:00–03:00, klub 22:00–05:00', 'Dnes 21:00–06:00']
        for when, want in (('2027-01-04T18:00:00', ['Dnes zavřeno', 'Dnes bar 17:00–02:00', 'Dnes 21:00–06:00']),
                           ('2027-01-08T21:00:00', friday), ('2027-01-09T02:00:00', friday),
                           ('2027-01-10T20:00:00', ['Dnes zavřeno', 'Dnes zavřeno', 'Dnes 21:00–06:00'])):
            ctx, pg = page(b, 1280); pg.clock.set_fixed_time(when); go(pg, '/', 500)
            got = [pg.inner_text(f'.h-club.is-{v} .h-club-info b') for v in ('heaven', 'pitch', 'friends')]
            check('otevřeno dnes: ' + when[:13], got == want and not pg.errors, f"{got} {'; '.join(pg.errors[:2])}")
            ctx.close()
        ctx, pg = page(b, 390, mobile=True); go(pg, '/#shop')
        check('e-shop nenabízí smyšlené zboží', pg.locator('.product, [data-act=add]').count() == 0 and 'Zatím nic neprodáváme' in pg.inner_text('#app') and not pg.errors)
        merged = pg.evaluate("[{home:{claim:'Lidé a místa napříč Českem.'}},{home:{claim:'Vlastní věta'}}].map(x=>nexoMergeContent([{key:'home',value:x.home}]).home.claim)")
        check('obsah: starý výchozí text ustoupí, vlastní zůstane', merged == ['LGBTQ+ seznamka pro celé Česko.', 'Vlastní věta'], str(merged)); ctx.close()

        # 3l) Celá cesta nového člověka: úvod, registrace, tři kroky, Okolí, první zpráva
        def swap(m, x, y):
            assert m.count(x) == 1, x
            return m.replace(x, y)
        fresh = swap(FULL, "const noMe = localStorage.getItem('mock-me') === 'none';", "let noMe = true;")
        fresh = swap(fresh, "nexo_community_feed: () => [],", "nexo_community_feed: () => [], test_signup: (a) => { window.mockTestSignup = a; return null; },")
        fresh = swap(fresh, "if (k === 'insert' && table === 'messages')", "if (k === 'insert' && table === 'profiles') return (row) => { window.mockProfile = row; Object.assign(me, row); noMe = false; eqId = ME; return q; };\n        if (k === 'insert' && table === 'messages')")
        ctx, pg = page(b, 390, mobile=True, init="if(!sessionStorage.j){localStorage.setItem('mock-logged-out','1');sessionStorage.j=1}", mock=fresh)
        go(pg, '/')
        pg.click('.hero-cta .btn'); pg.wait_for_selector('#dAuth [name=adult]', timeout=5000)
        check('cesta: z úvodu rovnou na registraci', '#registrace' in pg.url)
        pg.fill('#dAuth [name=email]', 'novy@queero.test'); pg.fill('#dAuth [name=password]', 'heslo12345'); pg.check('#dAuth [name=adult]'); pg.click('#dAuth .btn-grad')
        pg.wait_for_selector('#dOnboard', timeout=5000)
        pg.fill('#dOnboard [name=name]', 'Jakub'); pg.select_option('#qAgeList', '27'); pg.check('#dOnboard [name=rules]'); pg.check('#dOnboard [name=consent]')
        nxt = '.d-ob-actions .btn-grad'
        pg.click(nxt); pg.wait_for_selector('#dOnboard[data-step="2"]')
        check('cesta: nový krok začíná nahoře u nadpisu', pg.evaluate("scrollY === 0 && document.activeElement.textContent === 'Fotky'"))
        pg.click('[data-d=ob-back]'); kept = pg.evaluate("[document.querySelector('[name=name]').value, document.querySelector('[name=age_years]').value, document.querySelector('[name=consent]').checked]")
        check('cesta: Zpět nic nesmaže', kept == ['Jakub', '27', True], str(kept))
        pg.click(nxt); pg.click(nxt); pg.wait_for_selector('#dOnboard[data-step="3"]'); pg.click('#dOnboard label:has([value=men])'); pg.click(nxt)
        pg.wait_for_selector('.d-person-card', timeout=5000)
        row = pg.evaluate('mockProfile')
        check('cesta: profil se uloží', row['display_name'] == 'Jakub' and row['age_years'] == 27 and row['discover_gender'] == 'men' and bool(row['rules_accepted_at']) and bool(row['sensitive_consent_at']), str(row))
        pg.click('[data-d=photo-nudge]'); pg.wait_for_timeout(200)
        check('cesta: připomínka vede k fotkám', pg.locator('.d-photo-add').count() > 0)
        pg.evaluate("location.hash='#okoli'"); pg.wait_for_selector('.d-person-card'); pg.click('[data-d=photo-later]')
        pg.locator('.d-person-card .d-tile').nth(2).click(); pg.click('#modal [data-d=chat]'); pg.fill('#dChatInput', 'Ahoj!'); pg.click('#dChatForm .d-send'); pg.wait_for_timeout(400)
        check('cesta: první zpráva odejde', pg.evaluate("mockMessages.at(-1).body") == 'Ahoj!' and not [e for e in pg.errors if 'Transition' not in e], '; '.join(pg.errors[:3]))
        ctx.close()

        # 4) Právní stránky bez přihlášení (uzavřený provoz)
        closed = FULL.replace('queero_access_closed: () => false', 'queero_access_closed: () => true')
        ctx, pg = page(b, init="localStorage.setItem('mock-logged-out','1')", mock=closed)
        go(pg, '/')
        check('uzavřený web: přihlášení s odkazy na pravidla', pg.is_visible('.queero-gate-legal a[href="#pravidla"]'))
        for r in ['pravidla', 'soukromi', 'provozovatel']:
            go(pg, '/#' + r, 600)
            check(f'právní stránka bez přihlášení: {r}', pg.is_visible('.legal h1'))
        ctx.close()

        # 5) Zpět z administrace a Vstupu jedním klikem
        ctx, pg = page(b, mock=ADM)
        go(pg, '/#heaven', 500)
        pg.evaluate("location.href='/admin/#prehled'"); pg.wait_for_timeout(900)
        for t in ['akce', 'clenove', 'nahlaseni']:
            pg.click(f'#tabs a[href="#{t}"]'); pg.wait_for_timeout(200)
        pg.click('[data-staff-back]'); pg.wait_for_timeout(800)
        check('Zpět z administrace po proklikání sekcí', pg.evaluate('location.pathname + location.hash') == '/#heaven')
        ctx.close()

        # 6) Administrace: hlavní akce
        ctx, pg = page(b, mock=ADM)
        try:
            go(pg, '/admin/#akce', 700)
            pg.click('[data-a=events-range][data-k=past]'); pg.wait_for_timeout(300)
            pg.click('[data-a=tickets] >> nth=0'); pg.wait_for_timeout(300); assert pg.is_visible('#aTList table'); pg.keyboard.press('Escape')
            go(pg, '/admin/#nahlaseni', 600)
            assert 'Možná nezletilý' in pg.inner_text('.a-report >> nth=0')
            go(pg, '/admin/#obsah', 600)
            for k in ['faq', 'legal', 'heaven']:
                pg.click(f'[data-a=ctab][data-k={k}]'); pg.wait_for_timeout(150)
            go(pg, '/admin/#seznamka', 600)
            pg.click('[data-a=pfilter][data-k=verified]'); pg.wait_for_timeout(300)
            go(pg, '/admin/#testovani', 600)
            pg.fill('#aDemo input[name=name]', 'Test'); pg.click('#aDemo .btn-grad'); pg.wait_for_timeout(300)
            check('administrace: akce, nahlášení, obsah, seznamka, testování', not pg.errors, '; '.join(pg.errors[:2]))
        except Exception as e:
            check('administrace: akce, nahlášení, obsah, seznamka, testování', False, repr(e)[:200])
        ctx.close()
        ctx, pg = page(b, 390, mock=ADM, mobile=True)
        go(pg, '/admin/#prehled', 900)
        pg.tap('#aBottom [data-a=nav-toggle]'); pg.wait_for_timeout(300)
        pg.tap('#aSidebar a[href="#zaznam"]'); pg.wait_for_timeout(400)
        check('administrace na mobilu: Více → Záznam změn', pg.evaluate('location.hash') == '#zaznam' and pg.is_visible('#aBottom'))
        ctx.close()
        b.close()
    srv.shutdown()
    for r in results + failures:
        print(r)
    print(f'\n{len(results)} prošlo, {len(failures)} selhalo')
    sys.exit(1 if failures else 0)

if __name__ == '__main__':
    main()
