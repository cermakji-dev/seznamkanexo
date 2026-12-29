-- Hlášky z databáze používají název Queero. Mění jen text v definicích funkcí, ne data.
-- Kód vstupenky NEXO-T: zůstává, už vydané vstupenky musí dál platit.
do $$
declare f record; def text;
begin
  for f in
    select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f' and p.prosrc ~ 'NEXO(\+| je pouze)'
  loop
    def := pg_catalog.pg_get_functiondef(f.oid);
    execute replace(replace(def, 'NEXO+', 'Queero+'), 'NEXO je pouze', 'Queero je pouze');
  end loop;
end $$;
