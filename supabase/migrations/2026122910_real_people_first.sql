-- Skuteční lidé v Okolí a Swipu vždy před ukázkovými profily. Nový člověk bez polohy
-- jinak skončil až za všemi ukázkami. Mění se jen začátek ORDER BY funkce nearby.
do $real$
declare src text;
begin
  src := pg_get_functiondef('public.nearby(jsonb,integer,integer,boolean)'::regprocedure);
  if src ~ 'order by\s+c\.is_demo,' then return; end if;
  if (select count(*) from regexp_matches(src, '\morder by\M', 'g')) <> 1 then
    raise exception 'Funkce nearby má nečekaný tvar';
  end if;
  execute regexp_replace(src, '\morder by\M', 'order by c.is_demo,');
end $real$;
