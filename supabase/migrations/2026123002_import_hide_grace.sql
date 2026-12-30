-- Import akcí běží každé 2 hodiny a skrytou akci sám znovu nezveřejní. Jedna nepovedená návštěva
-- stránky akce ji proto nesmí schovat: skrývá se až akce, kterou web podniku neukázal celý den.
do $mig$
declare f regprocedure; src text; old text := 'source_seen_at < t0)';
begin
 select p.oid::regprocedure into f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='import_events';
 src := pg_get_functiondef(f);
 if position($t$source_seen_at < t0 - interval '1 day')$t$ in src) > 0 then return; end if;
 if position(old in src) = 0 then raise exception 'import_events: podmínka pro skrytí nenalezena'; end if;
 execute replace(src, old, $n$source_seen_at < t0 - interval '1 day')$n$);
end $mig$;
