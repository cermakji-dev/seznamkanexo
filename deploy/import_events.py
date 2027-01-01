#!/usr/bin/env python3
"""NEXO — převezme program z webů Heaven, The Pitch a Friends do akcí na webu NEXO.

Spouští ho deploy/update.sh každé 2 hodiny. Ručně (vypíše, co našel, a nic neuloží):
    sudo python3 /var/www/nexo/deploy/import_events.py --dry-run
Uložit hned:
    sudo python3 /var/www/nexo/deploy/import_events.py

Jak hledá akce (nezávisle na konkrétním HTML, které se může změnit):
  1. strukturovaná data schema.org Event (JSON-LD) na stránce programu i na stránkách akcí,
  2. odkazy na stránky jednotlivých akcí; z každé vezme og:title / h1, og:description, og:image
     a datum a čas z textu („31. 12. 2026 | 22:00–05:00“, „So 26. 12. 20:00“…).
Respektuje robots.txt: web, který automatické stahování zakazuje, přeskočí (dokud ho v ALLOW_DESPITE_ROBOTS
nepovolíš na základě souhlasu podniku). Stahuje pomalu (1 s mezi stránkami) a jen pár desítek stránek.
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser
from zoneinfo import ZoneInfo

PRAGUE = ZoneInfo('Europe/Prague')
UA = 'Queero-program-import/1.0 (+https://queero.eu; program podniku pro web Queero)'
MAX_DETAILS = 40
DELAY = 1.0
# Zdroje. "links" = regulární výraz pro cestu stránky jedné akce; "lists" = stránky s programem.
SOURCES = {
    'heaven': {'base': 'https://www.heavenclub.cz', 'lists': ['/cs/program/', '/cs/'],
               'links': r'^/cs/(?:(?:program|akce|event|udalost)[^?#]*/[^/?#]+|\d{4}-\d{2}-\d{2}(?:-[^/?#]*)?)/?$'},
    'pitch': {'base': 'https://www.thepitch.cz', 'lists': ['/?lang=cs', '/'],
              'links': r'^/akce/\d+-[^/?#]+/?$'},
    'friends': {'base': 'https://www.friendsclub.cz', 'lists': ['/', '/program/', '/cs/program/'],
                'links': r'^/(?:cs/)?(?:program|akce|events?)/[^?#]+$'},
    'pianobar': {'base': 'https://piano-bar.cz', 'lists': ['/events/'], 'links': r'^/events/[^/?#]+/?$'},
}
# Podnik, který dal souhlas se stahováním, i když robots.txt obecně zakazuje roboty (např. 'friends').
ALLOW_DESPITE_ROBOTS = set(filter(None, os.environ.get('NEXO_IMPORT_ALLOW', '').split(',')))

MONTHS = {  # české názvy měsíců v 1. i 2. pádě
    'leden': 1, 'ledna': 1, 'únor': 2, 'února': 2, 'březen': 3, 'března': 3, 'duben': 4, 'dubna': 4,
    'květen': 5, 'května': 5, 'červen': 6, 'června': 6, 'červenec': 7, 'července': 7, 'srpen': 8, 'srpna': 8,
    'září': 9, 'říjen': 10, 'října': 10, 'listopad': 11, 'listopadu': 11, 'prosinec': 12, 'prosince': 12,
}


# ---------------------------------------------------------------- stahování
class Robots:
    def __init__(self):
        self.cache = {}

    def allowed(self, url):
        p = urllib.parse.urlsplit(url)
        host = f'{p.scheme}://{p.netloc}'
        if host not in self.cache:
            rp = urllib.robotparser.RobotFileParser()
            try:
                req = urllib.request.Request(host + '/robots.txt', headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=20) as r:
                    rp.parse(r.read().decode('utf-8', 'replace').splitlines())
            except urllib.error.HTTPError as e:
                if e.code in (401, 403):
                    rp.disallow_all = True
                else:
                    rp.allow_all = True       # robots.txt neexistuje = bez omezení
            except Exception as e:            # web neodpovídá: raději nic nestahovat
                raise RuntimeError(f'robots.txt nejde načíst ({e})')
            self.cache[host] = rp
        return self.cache[host].can_fetch(UA, url)


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'cs,en;q=0.5'})
    with urllib.request.urlopen(req, timeout=25) as r:
        raw = r.read(3_000_000)
        enc = r.headers.get_content_charset() or 'utf-8'
    time.sleep(DELAY)
    return raw.decode(enc, 'replace')


# ---------------------------------------------------------------- čtení HTML
class Page(HTMLParser):
    """Vytáhne z HTML odkazy, meta značky, JSON-LD, h1 a čitelný text."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.meta, self.jsonld, self.h1 = [], {}, [], ''
        self.text, self._skip, self._in_ld, self._ld, self._in_h1 = [], 0, False, [], False

    def handle_starttag(self, tag, a):
        a = dict(a)
        if tag == 'a' and a.get('href'):
            self.links.append(a['href'])
        elif tag == 'meta':
            k = (a.get('property') or a.get('name') or '').lower()
            if k and a.get('content'):
                self.meta.setdefault(k, a['content'])
        elif tag == 'script':
            if (a.get('type') or '').lower() == 'application/ld+json':
                self._in_ld, self._ld = True, []
            else:
                self._skip += 1
        elif tag in ('style', 'noscript', 'svg'):
            self._skip += 1
        elif tag == 'h1':
            self._in_h1 = True
        if tag in ('br', 'p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'section', 'article'):
            self.text.append('\n')
            if self._in_h1:
                self.h1 += ' '  # <br> v nadpisu nesmí slepit slova

    def handle_endtag(self, tag):
        if tag == 'script':
            if self._in_ld:
                self.jsonld.append(''.join(self._ld)); self._in_ld = False
            elif self._skip:
                self._skip -= 1
        elif tag in ('style', 'noscript', 'svg') and self._skip:
            self._skip -= 1
        elif tag == 'h1':
            self._in_h1 = False

    def handle_data(self, d):
        if self._in_ld:
            self._ld.append(d); return
        if self._skip:
            return
        if self._in_h1:
            self.h1 += d
        self.text.append(d)

    @property
    def plain(self):
        t = re.sub(r'[ \t\xa0]+', ' ', ''.join(self.text))
        return re.sub(r'\n\s*\n+', '\n', t).strip()


def parse(html_text):
    p = Page()
    p.feed(html_text)
    return p


def clean(s, n=None):
    s = re.sub(r'\s+', ' ', html.unescape(s or '')).strip()
    s = re.sub(r'^20\d\d/\d\d/\d\d\s*[|,·•:–—-]*\s*', '', s)  # Heaven lepí datum před název
    s = re.sub(r'([a-záčďéěíňóřšťúůýž])(20\d\d)(?!\d)', r'\1 \2', s)  # „year2027“ → „year 2027“
    return s[:n] if n else s


# ---------------------------------------------------------------- data a čas
def to_utc_iso(d, hh=None, mm=0):
    local = dt.datetime(d.year, d.month, d.day, hh if hh is not None else 20, mm, tzinfo=PRAGUE)
    return local.astimezone(dt.timezone.utc).isoformat()


def guess_year(day, month, today):
    """Rok k datu bez roku: nejbližší budoucí výskyt (program bývá dopředu, ne dozadu)."""
    y = today.year
    try:
        d = dt.date(y, month, day)
    except ValueError:
        return None
    if d < today - dt.timedelta(days=60):
        y += 1
    return y


DATE_NUM = re.compile(r'(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})?(?!\d)')
DATE_WORD = re.compile(r'(?<!\d)(\d{1,2})\.\s?(' + '|'.join(sorted(MONTHS, key=len, reverse=True)) + r')\b\.?\s?(\d{4})?', re.I)
TIME_RANGE = re.compile(r'(?<!\d)([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:–|-|—|až|do)\s*([01]?\d|2[0-3])[:.]([0-5]\d))?')


def find_when(text, today):
    """Najde první datum (+ čas a případný konec) v textu. Vrací (start_iso, end_iso) nebo None."""
    best = None
    for m in DATE_NUM.finditer(text):
        day, mon, year = int(m.group(1)), int(m.group(2)), m.group(3)
        if 1 <= day <= 31 and 1 <= mon <= 12:
            best = (m.start(), m.end(), day, mon, int(year) if year else None); break
    for m in DATE_WORD.finditer(text):
        if best and m.start() > best[0]:
            break
        best = (m.start(), m.end(), int(m.group(1)), MONTHS[m.group(2).lower()], int(m.group(3)) if m.group(3) else None); break
    if not best:
        return None
    _, end, day, mon, year = best
    year = year or guess_year(day, mon, today)
    if not year:
        return None
    try:
        d = dt.date(year, mon, day)
    except ValueError:
        return None
    t = TIME_RANGE.search(text[end:end + 80])
    hh = mm = None
    end_iso = None
    if t:
        hh, mm = int(t.group(1)), int(t.group(2))
        if t.group(3):
            eh, em = int(t.group(3)), int(t.group(4))
            ed = d + dt.timedelta(days=1) if (eh, em) <= (hh, mm) else d
            end_iso = to_utc_iso(ed, eh, em)
    return to_utc_iso(d, hh, mm or 0), end_iso


def price_note(text):
    m = re.search(r'((?:vstup(?:né)?|cena|od)\D{0,20}?\d[\d\s]{0,5}\s?(?:Kč|CZK)|vstup zdarma|free entry)', text, re.I)
    if not m:
        return None
    note = clean(m.group(1), 120)
    if note.replace('Kč', '').isupper():  # „OD 200 Kč“ → „Od 200 Kč“
        note = (note[:1] + note[1:].lower()).replace('kč', 'Kč').replace('czk', 'Kč')
    return note


# ---------------------------------------------------------------- JSON-LD
def jsonld_events(page, base_url):
    out = []
    for raw in page.jsonld:
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        stack = data if isinstance(data, list) else [data]
        while stack:
            n = stack.pop()
            if isinstance(n, dict):
                if '@graph' in n:
                    stack.extend(n['@graph'] if isinstance(n['@graph'], list) else [n['@graph']])
                types = n.get('@type')
                types = types if isinstance(types, list) else [types]
                if any(str(t).endswith('Event') for t in types) and n.get('startDate') and n.get('name'):
                    start = n['startDate']
                    try:
                        sd = dt.datetime.fromisoformat(start.replace('Z', '+00:00'))
                        if sd.tzinfo is None:
                            sd = sd.replace(tzinfo=PRAGUE)
                        start_iso = sd.astimezone(dt.timezone.utc).isoformat()
                    except ValueError:
                        continue
                    end_iso = None
                    if n.get('endDate'):
                        try:
                            ed = dt.datetime.fromisoformat(n['endDate'].replace('Z', '+00:00'))
                            end_iso = (ed if ed.tzinfo else ed.replace(tzinfo=PRAGUE)).astimezone(dt.timezone.utc).isoformat()
                        except ValueError:
                            pass
                    img = n.get('image')
                    if isinstance(img, list):
                        img = img[0] if img else None
                    if isinstance(img, dict):
                        img = img.get('url')
                    offers = n.get('offers')
                    if isinstance(offers, list):
                        offers = offers[0] if offers else None
                    pn = None
                    if isinstance(offers, dict) and offers.get('price') not in (None, ''):
                        pn = f"{offers.get('price')} {offers.get('priceCurrency', 'Kč')}".replace('CZK', 'Kč')
                    out.append({'url': urllib.parse.urljoin(base_url, n.get('url') or base_url),
                                'title': clean(n['name'], 120), 'description': clean(n.get('description'), 600),
                                'starts_at': start_iso, 'ends_at': end_iso,
                                'image': urllib.parse.urljoin(base_url, img) if img else None, 'price_note': pn})
                for v in n.values():
                    if isinstance(v, (dict, list)):
                        stack.extend(v if isinstance(v, list) else [v])
            elif isinstance(n, list):
                stack.extend(n)
    return out


# ---------------------------------------------------------------- jedna stránka akce
URL_DATE = re.compile(r'/(20\d\d)-(\d{2})-(\d{2})(?:[-/]|$)')


def url_date(url):
    m = URL_DATE.search(urllib.parse.urlsplit(url).path)
    if not m:
        return None
    try:
        return dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def detail_event(url, html_text, today):
    p = parse(html_text)
    ld = jsonld_events(p, url)
    if ld:
        e = ld[0]; e['url'] = url
        return e
    title = clean(p.meta.get('og:title') or p.h1 or p.meta.get('title'), 120)
    title = re.sub(r'\s*[|–-]\s*(The Pitch|Heaven|Friends)[^|]*$', '', title, flags=re.I).strip() or title
    if p.h1 and len(clean(p.h1)) >= 3:
        title = clean(p.h1, 120)
        if title.isupper():
            title = title.capitalize()
    text = p.plain
    when = find_when(text, today)
    labelled = re.search(r'\bDate:\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d\d)', text)
    if labelled:  # Piano Bar: „Date: 3. 1. 2027“ a „Time:19:00“
        hm = re.search(r'\bTime:\s*([01]?\d|2[0-3])[:.]([0-5]\d)', text)
        day = dt.date(int(labelled.group(3)), int(labelled.group(2)), int(labelled.group(1)))
        when = (to_utc_iso(day, int(hm.group(1)), int(hm.group(2))) if hm else to_utc_iso(day), None)
    if title and re.match(r'(?i)soukrom|zavřeno', title):
        return None  # uzavřená společnost není akce pro veřejnost
    url_day = url_date(url)
    if url_day and (not when or when[0][:10] != to_utc_iso(url_day)[:10]):
        # Datum v adrese akce (Heaven: /cs/2026-12-20/) je spolehlivější než první datum v textu.
        t = re.search(r'(?:od|začátek|start|open|doors?)\D{0,12}([01]?\d|2[0-3])[:.]([0-5]\d)', text, re.I)
        when = (to_utc_iso(url_day, int(t.group(1)), int(t.group(2))) if t else to_utc_iso(url_day), None)
    if not title or not when:
        return None
    img = p.meta.get('og:image')
    return {'url': url, 'title': title, 'description': clean(p.meta.get('og:description') or p.meta.get('description'), 600),
            'starts_at': when[0], 'ends_at': when[1],
            'image': urllib.parse.urljoin(url, img) if img else None, 'price_note': price_note(text)}


# ---------------------------------------------------------------- jeden zdroj
def import_source(key, robots, log, today):
    cfg = SOURCES[key]
    base = cfg['base']
    link_re = re.compile(cfg['links'])
    found, seen_urls, list_ok = [], set(), False
    for path in cfg['lists']:
        url = base + path
        if not robots.allowed(url) and key not in ALLOW_DESPITE_ROBOTS:
            raise PermissionError(f'{url}: robots.txt zakazuje automatické stahování')
        try:
            page_html = fetch(url)
        except Exception as e:
            log(f'  {url}: {e}')
            continue
        list_ok = True
        p = parse(page_html)
        evs = jsonld_events(p, url)
        log(f'  {url}: JSON-LD akcí {len(evs)}, odkazů {len(p.links)}')
        for e in evs:
            if e['url'] not in seen_urls:
                seen_urls.add(e['url']); found.append(e)
        cands = []
        for h in p.links:
            u = urllib.parse.urljoin(url, h)
            pu = urllib.parse.urlsplit(u)
            if pu.netloc.replace('www.', '') != urllib.parse.urlsplit(base).netloc.replace('www.', ''):
                continue
            if link_re.search(pu.path) and u not in seen_urls and u not in cands:
                cands.append(urllib.parse.urlunsplit(('https', pu.netloc, pu.path, pu.query, '')))
        log(f'  odkazů na akce: {len(cands)}' + (f' (např. {cands[0]})' if cands else ''))
        for u in cands[:MAX_DETAILS]:
            if not robots.allowed(u) and key not in ALLOW_DESPITE_ROBOTS:
                continue
            try:
                e = detail_event(u, fetch(u), today)
            except Exception as ex:
                log(f'    {u}: {ex}'); continue
            if e:
                seen_urls.add(u); found.append(e)
            else:
                log(f'    {u}: nenašel jsem název nebo datum')
        if found:
            break
    if not list_ok:
        raise RuntimeError('web podniku neodpovídá')
    now_utc = dt.datetime.now(dt.timezone.utc)
    upcoming = [e for e in found if dt.datetime.fromisoformat(e['starts_at']) > now_utc - dt.timedelta(hours=12)]
    return upcoming


# ---------------------------------------------------------------- uložení
def save(key, ok, items, message):
    env = {}
    for line in open('/opt/nexo-supabase/.env', encoding='utf-8'):
        if '=' in line and not line.startswith('#'):
            k, v = line.rstrip('\n').split('=', 1); env[k] = v
    tag = 'j' + secrets.token_hex(6)
    payload = json.dumps(items, ensure_ascii=False)
    msg = message.replace("'", "''")
    sql = (f"select private.import_events('{key}', {'true' if ok else 'false'}, "
           f"${tag}${payload}${tag}$::jsonb, '{msg}');\n")
    r = subprocess.run(['docker', 'exec', '-i', '-e', f"PGPASSWORD={env.get('POSTGRES_PASSWORD', '')}", 'nexo-db',
                        'psql', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-X', '-At'],
                       input=sql, text=True, capture_output=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:300])
    return r.stdout.strip()


def main():
    ap = argparse.ArgumentParser(description='Převezme program z webů podniků do NEXO.')
    ap.add_argument('--dry-run', action='store_true', help='jen vypíše, co by uložil')
    ap.add_argument('--only', choices=sorted(SOURCES), help='jen jeden podnik')
    a = ap.parse_args()
    robots = Robots()
    today = dt.datetime.now(PRAGUE).date()
    failed = 0
    for key in ([a.only] if a.only else SOURCES):
        print(f'== {key}')
        try:
            items = import_source(key, robots, print, today)
            items = [e for e in items if len(e['title']) >= 2]  # kratší název databáze odmítne i s celou dávkou
            ok, msg = True, f'nalezeno {len(items)} akcí'
        except PermissionError as e:
            items, ok, msg = [], False, f'přeskočeno: {e}'
        except Exception as e:
            items, ok, msg = [], False, f'chyba: {e}'
            failed += 1
        for e in items:
            print(f"  {e['starts_at'][:16]}  {e['title']}  {e.get('price_note') or ''}\n      {e['url']}")
        print(f'  {msg}')
        if not a.dry_run:
            try:
                print('  uloženo:', save(key, ok, items, msg))
            except Exception as e:
                print('  ULOŽENÍ SELHALO:', e); failed += 1
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
