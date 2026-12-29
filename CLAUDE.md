# Pokyny pro Claude

- Hotové úpravy webu nahrávej rovnou do větve `main`, bez dalšího ptaní. Server si je stáhne sám (`deploy/update.sh`, každé 2 minuty).
- Před nahráním spusť `python3 tests/browser/run_all.py`. Když přibude nová chyba, nejdřív ji oprav.
- Nejdřív se zeptej u změn, které nejdou vrátit, třeba u mazání dat v databázi.
- Styly a skripty upravuj v `css/` a `js/`, nikdy v `dist/`. Po každé změně spusť `python3 deploy/build.py` a výsledek nahraj spolu se změnou, jinak se na webu neprojeví. Čísla verzí se ručně nemění.
