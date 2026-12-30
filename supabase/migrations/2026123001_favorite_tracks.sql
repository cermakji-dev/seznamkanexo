-- Vizitka: až 5 oblíbených skladeb ze Spotify (dřív jedna).
do $mig$
declare f regprocedure; src text; old text := $o$then d->>'spotify' end);$o$;
begin
 select p.oid::regprocedure into f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='q_circle';
 src := pg_get_functiondef(f);
 if position($t$'tracks'$t$ in src) > 0 then return; end if;
 if position(old in src) = 0 then raise exception 'q_circle: místo pro skladby nenalezeno'; end if;
 execute replace(src, old, $n$then d->>'spotify' end,
   'tracks',(select coalesce(jsonb_agg(s order by n),'[]') from (select s,n from jsonb_array_elements_text(case when jsonb_typeof(d->'tracks')='array' then d->'tracks' else '[]'::jsonb end) with ordinality e(s,n) where s ~ '^[A-Za-z0-9]{22}$' order by n limit 5) y));$n$);
end $mig$;
