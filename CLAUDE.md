# Pokyny pro Claude

- Hotové úpravy webu nahrávej rovnou do větve `main`, bez dalšího ptaní. Server si je stáhne sám (`deploy/update.sh`, každé 2 minuty).
- Před nahráním spusť `python3 tests/browser/run_all.py`. Když přibude nová chyba, nejdřív ji oprav.
- Nejdřív se zeptej u změn, které nejdou vrátit, třeba u mazání dat v databázi.
- Po změně CSS nebo JS zvyš číslo verze (`?v=`) ve všech HTML souborech, které ho načítají.
