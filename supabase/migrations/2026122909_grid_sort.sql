-- Řazení Okolí: p_filters->>'sort' = 'newest' | 'popular', jinak podle polohy jako dosud.
-- Upravuje se jen ORDER BY nainstalované funkce, zbytek (soukromí, blokace, věk) zůstává.
-- Populární = lajky a přidání do oblíbených za posledních 30 dní.
do $sort$
declare src text; updated text;
begin
  src := pg_get_functiondef('public.nearby(jsonb,integer,integer,boolean)'::regprocedure);
  if src like '%''popular''%' then return; end if;
  updated := replace(src, 'order by case when coalesce((select sort_shared',
    $new$order by
    case when p_filters->>'sort' = 'newest' then c.created_at end desc nulls last,
    case when p_filters->>'sort' = 'popular' then
      (select count(*) from public.swipes s where s.target = c.id and s.liked and s.created_at > now() - interval '30 days')
      + (select count(*) from public.favorites v where v.target = c.id and v.created_at > now() - interval '30 days')
    end desc nulls last,
    case when coalesce((select sort_shared$new$);
  if updated = src then raise exception 'ORDER BY ve funkci nearby nenalezen'; end if;
  execute updated;
end $sort$;
