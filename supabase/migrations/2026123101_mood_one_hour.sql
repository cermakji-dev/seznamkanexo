-- Nálada platí 1 hodinu (dřív 24). Už nastavené nálady doběhnou podle původního času.
do $mig$
declare src text := pg_get_functiondef('public.nexo_set_mood(text)'::regprocedure);
begin
 if position($t$interval '1 hour'$t$ in src) > 0 then return; end if;
 if position($t$interval '24 hours'$t$ in src) = 0 then raise exception 'nexo_set_mood: platnost nenalezena'; end if;
 execute replace(src, $t$interval '24 hours'$t$, $t$interval '1 hour'$t$);
end $mig$;
