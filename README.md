# NEXO — People • Places • Experiences

Jeden ekosystém pro gay komunitu v Praze. Seznamka, e-shop, kluby, meetingy a komunita propojené jedním členstvím **NEXO+**.

![Návrh](docs/navrh.png)

## Co web umí (demo)

| Sekce | Funkce |
|---|---|
| **Domů** | Hero, karta NEXO+, 5 pilířů ekosystému, tarify |
| **Seznamka** (samostatná aplikace `app/`) | **Skutečná, nad Supabase.** Registrace e-mailem (18+), profil s až 6 fotkami (EXIF/GPS se odstraní), **Okolí** = mřížka podle vzdálenosti s online stavem a filtry (Grindr), **Swipe** s matchem při vzájemném lajku (Tinder), **tapy** 👋🔥😉, **chat v reálném čase** s fotkami a „Přečteno“, blokování, nahlášení, skrytí vzdálenosti, smazání účtu |
| **E-shop** (`#/shop`) | Kategorie, produkty, exkluzivní merch jen pro členy, košík, sleva 5–10 % pro NEXO+, body za nákup |
| **Heaven** (`#/heaven`) | Program klubu, vstupenky, members-only noci, sleva 20 % pro NEXO+ |
| **The Pitch** (`#/pitch`) | Speed dating (kapacita), drag shows, komunitní večery, prioritní registrace |
| **Friends** (`#/friends`) | Tematické skupiny a meetupy, privátní skupina pro členy |
| **Členství** (`#/clenstvi`) | Free / Dating Ad-Free (99 Kč) / NEXO+ (299 Kč), srovnávací tabulka, FAQ |
| **Účet** (`#/ucet`) | Digitální členský průkaz s QR, NEXO Rewards (body a odměny), vstupenky, skupiny |

Seznamka běží naostro na Supabase (projekt `nexo`, Frankfurt). Ostatní části (e-shop, akce, členství) jsou zatím demo se stavem v `localStorage`.

### Backend (Supabase)
- Tabulky `profiles`, `locations`, `swipes`, `matches`, `taps`, `messages`, `blocks`, `reports` — vše s RLS.
- Poloha je v tabulce `locations`, kterou nikdo kromě vlastníka nepřečte; ostatní dostanou jen vypočtenou vzdálenost z funkce `nearby()`.
- RPC: `nearby`, `swipe`, `conversations`, `mark_read`, `mark_taps_seen`, `heartbeat`, `delete_account`.
- Realtime na `messages`, `taps`, `matches`. Fotky v bucketu `photos` (zápis jen do vlastní složky).
- **Registrace:** dokud není nastavený e-mail, zakládá účty funkce `test_signup` bez ověření (jen když je web otevřený). Ověření e-mailu a obnovu hesla zapne na serveru `sudo bash /var/www/nexo/deploy/setup-email.sh`: zeptá se na SMTP, pošle zkušební zprávu a teprve potom testovací registraci vypne. Šablony jsou v `assets/mail/`.
- **Čištění stylů:** `deploy/build.py` při sestavení vynechá pravidla pro třídy, které se nevyskytují ve skriptech ani HTML dané stránky (`deploy/css_prune.py`). Název třídy proto musí být ve skriptu celý, nebo složený jako `'zacatek-' + hodnota`.
- **Test soukromí databáze:** `bash tests/db/security.sh` postaví databázi ze všech migrací a zkouší se dostat k cizím datům.
- 8 ukázkových profilů (`is_demo = true`) — lajkují zpět a v chatu automaticky odpoví. Smazání: `delete from auth.users where email like 'demo.%@nexo.invalid';`
- Schéma je v migracích projektu (Supabase Dashboard → Database → Migrations).

## Seznamka `/app/` (naostro)

- **Okolí**: mřížka podle vzdálenosti, filtry (věk, vzdálenost, výška, váha, pozice, kmeny…), oblíbení, štítek „Nový“, **prozkoumat čtvrť** (16 pražských čtvrtí, vzdálenosti od zvoleného místa).
- **Swipe**: like/další, matche; s NEXO+ **vrátit poslední swipe** a **super like** (5 denně, druhý ho uvidí hned jako tap).
- **Zájem**: kdo mě lajkl (lajkni zpátky = match), kdo si prohlédl profil (30 dní), tapy, oblíbení.
- **Zprávy**: realtime chat, „píše…“ (broadcast, nic se neukládá), Přečteno/Odesláno, oddělovače dnů, fotky, **poloha** (odkaz do Mapy.cz), **soukromé album**, **rychlé odpovědi**, **zrušit match** (konverzace zmizí oběma), blokovat, nahlásit.
- **Profil**: skóre vyplnění s odkazy na chybějící části, 6 veřejných fotek, **soukromé album** (12 fotek v neveřejném bucketu `albums`, čte jen majitel a ti, komu ho sdílí), **inkognito** (mimo Okolí a Swipe, bez stop v návštěvách), skrytí vzdálenosti, pravidla komunity.
- **Registrace** ve 3 krocích (o tobě + 18+ a pravidla, fotky, co hledáš) s vysvětlením polohy předem.
- Logika je v databázi: `nearby`, `profile_cards`, `interest`, `view_profile`, `swipe(p_super)`, `undo_swipe`, `unmatch`, `share_album`, `unshare_album` (migrace `0004_dating_social.sql`). Skrytí profilu moderátorem (`show_in_grid`) uživatel sám změnit nemůže.

## Akce, vstupenky a administrace (naostro)

- **Jeden účet** pro web i seznamku (Supabase Auth). Tabulka `members`: číslo člena, tarif (`free`/`adfree`/`plus`, volitelně do data), příznak admina.
- **Akce** (`events`) a **vstupenky** (`tickets`): rezervace 1–4 vstupů, kapacita, akce jen pro NEXO+, přednostní registrace pro NEXO+, sleva NEXO+ (−20 %, akce NEXO −10 %).
  Placené vstupenky se platí u vstupu (stav „Platba u vstupu“), zdarma jsou hned potvrzené. Zrušit lze do začátku akce.
- Vstupenka má kód `XXXX-XXXX` a QR `NEXO-T:XXXX-XXXX` (bez 0/O a 1/I).
- **Program z webů podniků** (Heaven, The Pitch, Friends) se přebírá automaticky: `deploy/import_events.py` na serveru, spouští ho `deploy/update.sh` každé 2 hodiny jako jednotku `queero-events` (výpis v `/var/log/nexo-import.log`).
  - Hledá strukturovaná data akcí (JSON-LD) a stránky jednotlivých akcí; z nich bere název, popis, plakát (`og:*`), datum a čas z textu a cenu („od 200 Kč“). Nezávisí na konkrétních třídách v HTML.
  - Převzaté akce se na webu ukazují s odkazem „Na webu podniku“ a nejdou rezervovat přes NEXO. Správce je může skrýt; import je znovu nezveřejní. Budoucí akce, které z webu podniku zmizí, se skryjí.
  - Respektuje robots.txt. Friends ho teď pro roboty zakazuje, takže se přeskakuje; se souhlasem podniku: `echo 'NEXO_IMPORT_ALLOW=friends' | sudo tee /etc/nexo/import.env`.
  - Vyzkoušet ručně bez ukládání: `sudo python3 /var/www/nexo/deploy/import_events.py --dry-run` (nebo `--only heaven`).
  - Stav posledního běhu je v administraci v sekci Akce. Databáze: `private.import_events`, `admin_import_status`, `import_runs` (migrace `0008_imported_events.sql`).
- **Vstup** `/vstup/`: samostatná aplikace pro kontrolu vstupenek u dveří (dřív záložka Odbavení v administraci).
  - Smí sem správce, tester a role **Vstup** (`door`). Ta nevidí nic jiného: v administraci dostane jen odkaz sem.
  - Na mobilu rovnou kamera se skenerem QR, výsledek přes celou obrazovku (zelená = platná, oranžová = platit u vstupu / už uvnitř / jiná akce, červená = neplatná), zvuk a vibrace, po odbavení se sama vrátí ke skenování. Obrazovka během skenování nezhasne.
  - Nahoře vybraná akce a počty: uvnitř, ještě nepřišlo, platí u vstupu (obnovují se každých 20 s, když je u dveří víc lidí).
  - Seznam hostů s hledáním podle jména, e-mailu nebo kódu, když někdo nemá QR.
  - Na desktopu skener a seznam vedle sebe. Dá se přidat na plochu telefonu jako aplikace.
  - Kamera potřebuje HTTPS. `deploy/update.sh` na serveru jednorázově opraví nginx, který dřív kameru zakazoval (`Permissions-Policy: camera=()`).
  - Databáze: `door_events`, `door_tickets`, `admin_check_in` (migrace `0006_door_checkin.sql`).
- **Administrace** `/admin/` s rolemi (`members.roles`, jeden účet může mít víc rolí):

  | Sekce | Správce | Moderátor | Tester | Vstup |
  |---|:-:|:-:|:-:|:-:|
  | Kontrola vstupenek `/vstup/` | ✓ | | ✓ | ✓ |
  | Přehled a statistiky | ✓ | ✓ | ✓ | |
  | Akce a vstupenky | ✓ | | | |
  | Členové (tarify, role) | ✓ | | | |
  | Seznamka: ověření, skrytí, mazání fotek a účtů | ✓ | ✓ | | |
  | Nahlášení: vyřízení s poznámkou | ✓ | ✓ | | |
  | Obsah webu (texty, ceny, FAQ) | ✓ | | | |
  | Testování: vlastní tarif, reset dat, testovací a ukázkové účty | ✓ | | ✓ | |
  | Záznam změn | ✓ | | | |

  - Práva hlídá databáze, ne stránka (`private.has_role`, `private.require_role`). Moderátor nesmaže účet, který má roli; správce si nemůže sám odebrat roli správce.
  - Každá změna v administraci se zapisuje do `audit_log` (kdo, kdy, co, stav před a po).
  - Texty webu se ukládají do `site_content`. Co v administraci nevyplníš, zůstane z `js/content.js`.
  - Ověřené profily mají v seznamce odznak a dají se filtrovat.
- Logika je v databázi (RLS + funkce `event_list`, `book_ticket`, `cancel_ticket`, `my_tickets`, `my_account`, `admin_*`) — viz `supabase/migrations/`.

### Databázové migrace na serveru

Nové soubory v `supabase/migrations/*.sql` se na serveru spustí samy po stažení nové verze (`deploy/update.sh`, každé 2 minuty),
každý jednou a celý v transakci. Jednorázové zapnutí a přidání admina:

```bash
sudo git -C /var/www/nexo pull && sudo bash /var/www/nexo/deploy/install-auto-update.sh
sudo bash /var/www/nexo/deploy/make-admin.sh tvuj@email.cz
```

### Soukromí, souhlas a právní stránky

- `0000_dating_base.sql` obsahuje základní schéma seznamky, takže celá instalace jde postavit z repozitáře (na existující databázi se přeskočí).
- `0016_privacy.sql`: cizí profily nejdou číst přímo z tabulky, jen přes funkce okolí a karet (věk místo data narození, respektují inkognito).
  Vzdálenost se počítá z polohy zaokrouhlené na mřížku zhruba 300 m a ukazuje se po 100 m, takže z ní nejde dopočítat, kde kdo bydlí.
  Nový profil nevznikne bez výslovného souhlasu s citlivými údaji; starší účty se jednou zeptá seznamka.
- Web má stránky **Pravidla komunity** (`#pravidla`), **Zásady ochrany osobních údajů** (`#soukromi`) a **Provozovatel a kontakt** (`#provozovatel`),
  dostupné i bez přihlášení. Údaje o provozovateli vyplň v administraci: Obsah webu → Provozovatel. Texty jsou návrh pro advokáta.
- Bezpečnostní hlavička CSP je v `deploy/csp.conf`; `deploy/update.sh` ji nasadí do nginx (s kontrolou `nginx -t`).

### Testy

```bash
python3 tests/browser/run_all.py                    # web, seznamka, administrace a Vstup v prohlížeči (Playwright)
su postgres -c "bash tests/db/run_migrations.sh"    # všechny migrace na čistém PostgreSQL 16
su postgres -c "EXTRA_SQL=$PWD/tests/db/privacy_test.sql bash tests/db/run_migrations.sh"   # + test soukromí
```

## Spuštění

Žádný build. Stačí statický server:

```bash
python3 -m http.server 8000
# otevři http://localhost:8000
```

Nasazení na vlastní VPS: viz [deploy/README.md](deploy/README.md) (GitHub Actions → rsync přes SSH, konfigurace nginx).

Záložní verze na GitHub Pages:

- Web Queero: https://queero.eu/
- Seznamka (samostatná aplikace, jde přidat na plochu telefonu): https://queero.eu/app/

## Struktura

```
index.html        web NEXO
app/index.html    samostatná aplikace Seznamka (+ manifest pro instalaci)
css/styles.css    design (tmavý, fialovo-růžový gradient)
js/icons.js       SVG ikony
js/data.js        ukázková data: profily, produkty, akce, skupiny, tarify, odměny
js/app.js         router a logika webu
js/dating.js      seznamka (Supabase klient)
js/dating-more.js  druhá část seznamky (profil, nastavení, registrace, Momentky, okna); stahuje se až po Okolí
js/config.js      URL a publishable klíč Supabase (na serveru nahrazený /etc/nexo/config.js)
js/admin.js       administrace
js/vendor/        QR generátor a čtečka (licence v LICENSES.md)
admin/            stránka administrace
supabase/migrations/  databázové migrace
css/dating.css    vzhled seznamky
assets/           favicon
docs/navrh.png    původní návrh
```

## Další kroky pro produkci

- Platební brána (GoPay / Comgate / Stripe) pro předplatné, e-shop a vstupenky (potřebuje účet provozovatele)
- Upozornění na telefon (Web Push) na nové zprávy a matche
- Ověření profilu selfie s gestem
- Kontrola právních textů advokátem a doplnění údajů o provozovateli
