# Queero – nasazení komunitních funkcí

## Kontrola po aktualizaci

Na VPS běží deploy/update.sh. Migrace 2026122905 až 07 musí být zapsané v private.nexo_migrations. Stav GitHub Actions potvrzuje pouze práci nasazovacího procesu. Databázový test s dočasnou instancí PGlite ověřuje tyto migrace nad minimálním schématem. V adresáři tests/db spusť po instalaci @electric-sql/pglite příkaz `node circle.cjs`.

## Komunita a soukromí

V administraci otevři Komunita. Setkání čekají na schválení. Při kontrole selfie porovnej obličej s profilovou fotografií a požadovaným gestem. Jde o lidskou kontrolu, neposuzuje totožnost ani věk. Zamítnutí i přijetí žádost smaže. Zkontroluj v testovacích účtech, že blokované a skryté profily nevidí navzájem své členství. Přehled hlášení se ukazuje po dvou nezávislých hlášeních spamu nebo falešného profilu. Správce rozhoduje individuálně.

## Web Push

Na serveru je potřeba Python 3 s balíčkem cryptography, flock, kontejner nexo-db a plánovač deploy/update.sh. Klíč VAPID vzniká na VPS v /var/lib/nexo/queero-vapid.pem s omezeným přístupem. Nedávej ho do webového adresáře ani repozitáře. Při výměně klíče obnov předplatné zařízení. Proces odesílá upozornění bez textu zprávy; aktualizace ho spouští jako jednotku queero-push, která kontroluje zprávy zhruba po 10 sekundách (záznam: journalctl -u queero-push). Odesílají se jen nepřečtené zprávy za posledních 15 minut. Registrace se po 90 dnech bez obnovení smaže. Po 15 minutách bez signálu z procesu přestane aplikace nové push registrace nabízet. Na iOS testuj v aplikaci přidané na plochu. Zapni oznámení, aplikaci zavři a pošli zprávu z druhého testovacího účtu.

## Apple Wallet

Dokud chybí podepisovací materiál, tlačítko pro stažení zůstává skryté. V adresáři /etc/nexo/wallet s oprávněním 0700 připrav soukromý klíč pass.key v PEM s oprávněním 0600, odpovídající certifikát pass.pem, mezilehlý certifikát wwdr.pem a obrázky icon.png, icon@2x.png a icon@3x.png. Soubor config.json přidej až nakonec. Obsahuje hodnoty passTypeIdentifier a teamIdentifier z účtu Apple Developer. Všechny soubory musí zůstat mimo web. Proces vyrobí až 40 karet za běh. Stáhni první testovací kartu z účtu Queero+ a ověř v iPhonu. Karta obsahuje členské číslo. Nárok na slevu ověřuj vždy v aktuálním účtu. Skutečné nabídky publikuj po dohodě s partnerem. Ukázky nelze uplatnit.

## Google Wallet

V Google Pay & Wallet Console (https://pay.google.com/business/console) založ účet vydavatele a zapni Google Wallet API, tam je Issuer ID. V Google Cloud vytvoř service account, stáhni jeho klíč JSON a jeho e-mail přidej ve Wallet konzoli mezi uživatele. Klíč ulož jako /etc/nexo/wallet/google.json (0600) a do /etc/nexo/wallet/config.json přidej "googleIssuerId". Dokud Google účet vydavatele neschválí pro veřejné použití, jde karta uložit jen testovacím účtům přidaným v konzoli. Apple a Google fungují nezávisle, stačí nastavit jeden z nich.

## Hudba

Profil přijímá až 5 odkazů open.spotify.com/track (migrace 2026123001). Přehrávač se načte až po kliknutí. Aplikace se nepřihlašuje ke Spotify a nečte knihovnu uživatele.
