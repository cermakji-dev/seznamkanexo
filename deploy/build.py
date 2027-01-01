#!/usr/bin/env python3
"""Queero — spojí a zmenší styly a skripty z css/ a js/ do složky dist/ a přepíše odkazy v HTML.

Použití:  python3 deploy/build.py           po každé změně v css/ nebo js/ (potřebuje Node: spouští npx esbuild)
          python3 deploy/build.py --check   jen ověří, že dist/ a HTML odpovídají zdrojům (bez Node)

Upravuj vždy css/ a js/, nikdy dist/. Název souboru obsahuje otisk zdrojů, proto ho prohlížeč smí držet
v mezipaměti rok. js/config.js se nespojuje: na serveru ho nahrazuje /etc/nexo/config.js."""
import glob, hashlib, os, re, subprocess, sys

sys.dont_write_bytecode = True
from css_prune import prune

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ESBUILD = '0.28.2'
V = 'js/vendor/'
css = lambda s: [f'css/{n}.css' for n in s.split()]
js = lambda s: [f'js/{n}.js' for n in s.split()]
# Pořadí souborů je důležité (styly se přebíjejí, skripty na sebe navazují).
BUNDLES = {
    'site.css': css('fonts styles site staff-nav brand community circle'),
    'app.css': css('fonts styles dating dating-refined staff-nav themes motion chat-cozy warmth brand experience age-wheel giphy circle entry app-look'),
    'admin.css': css('fonts styles site dating admin staff-back brand admin-workspace circle'),
    'door.css': css('fonts styles site door staff-back brand'),
    'partner.css': css('fonts styles site brand circle partner'),
    'theme.js': js('theme'),
    'partner.js': js('content ads venues partner'),
    'supabase.js': [V + 'supabase.js'],
    'qrcode.js': [V + 'qrcode.js'],
    'jsqr.js': [V + 'jsQR.js'],
    'site.js': js('content portrait icons data staff-nav modal-focus private-photos circle ads app'),
    'app.js': js('portrait icons staff-nav modal-focus mobile private-photos giphy-client circle ads dating experience-install app-mount'),
    'app-more.js': js('choices dating-more'),
    'admin.js': js('content portrait icons private-photos giphy-client circle ads venues modal-focus admin-business admin staff-back'),
    'door.js': js('icons modal-focus door staff-back'),
}
# Ke každým stylům stránka a skripty, které její prvky vytvářejí (podle nich se pozná nepoužité pravidlo).
USED_BY = {
    'site.css': ('index.html', ['site.js', 'theme.js']),
    'app.css': ('app/index.html', ['app.js', 'app-more.js', 'theme.js']),
    'admin.css': ('admin/index.html', ['admin.js', 'theme.js']),
    'door.css': ('vstup/index.html', ['door.js', 'theme.js']),
    'partner.css': ('podniky/index.html', ['partner.js', 'theme.js']),
}
PAGES = ['index.html', 'app/index.html', 'admin/index.html', 'vstup/index.html', 'podniky/index.html']

def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        return f.read()

def source(name):
    # středník odděluje skripty, kdyby některý končil bez něj
    return ('\n;\n' if name.endswith('.js') else '\n').join(read(f) for f in BUNDLES[name])

def markup(name):
    page, scripts = USED_BY[name]
    return re.sub(r'dist/[\w.-]+', '', read(page)) + '\n'.join(source(s) for s in scripts)

def out_name(name):
    stem, ext = name.rsplit('.', 1)
    text = ESBUILD + source(name) + (read('deploy/css_prune.py') + markup(name) if ext == 'css' else '')
    return f'{stem}.{hashlib.sha256(text.encode()).hexdigest()[:10]}.{ext}'

def link(html, names):
    for name, out in names.items():
        stem, ext = name.rsplit('.', 1)
        html = re.sub(rf'dist/{stem}\.[0-9a-f]{{10}}\.{ext}', f'dist/{out}', html)
    return html

def check():
    names = {n: out_name(n) for n in BUNDLES}
    bad = [f'chybí dist/{o}' for o in names.values() if not os.path.exists(os.path.join(ROOT, 'dist', o))]
    bad += [f'{p} odkazuje na starou verzi' for p in PAGES if link(read(p), names) != read(p)]
    return bad

def build():
    names = {n: out_name(n) for n in BUNDLES}
    dist = os.path.join(ROOT, 'dist')
    os.makedirs(dist, exist_ok=True)
    for name, out in names.items():
        path = os.path.join(dist, out)
        if os.path.exists(path):
            continue
        r = subprocess.run(['npx', '--yes', f'esbuild@{ESBUILD}', '--minify', '--loader=' + name.rsplit('.', 1)[1]],
                           input=source(name).encode(), capture_output=True)
        if r.returncode or not r.stdout:
            sys.exit(f'{name}: {r.stderr.decode()}')
        data = r.stdout
        if name in USED_BY:
            data = prune(data.decode(), markup(name)).encode()
        with open(path, 'wb') as f:
            f.write(data)
        print(f'dist/{out}  {len(data) // 1024} KB' + (f' (z {len(r.stdout) // 1024} KB)' if len(data) < len(r.stdout) else ''))
    for p in PAGES:
        html, new = read(p), link(read(p), names)
        if html != new:
            with open(os.path.join(ROOT, p), 'w', encoding='utf-8') as f:
                f.write(new)
    for f in glob.glob(os.path.join(dist, '*')):
        if os.path.basename(f) not in names.values():
            os.remove(f)

if __name__ == '__main__':
    if '--check' not in sys.argv:
        build()
    bad = check()
    if bad:
        sys.exit('Spusť python3 deploy/build.py: ' + '; '.join(bad))
    print('dist/ odpovídá zdrojům')
