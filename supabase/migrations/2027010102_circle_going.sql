-- Kdo jde: počet účastníků u každé akce, fotky v seznamu a hodnocení i pro nově přidané podniky.
-- Jména a fotky dál vidí jen ten, kdo se sám přidal.
do $$
declare def text := pg_get_functiondef('public.q_circle(text,jsonb)'::regprocedure); old text; new text; i int;
  pairs text[] := array[
    $a$'joined',coalesce((select jsonb_agg(topic) from private.q_circle where kind='join' and actor=me),'[]'));$a$,
    $b$'joined',coalesce((select jsonb_agg(topic) from private.q_circle where kind='join' and actor=me),'[]'),
   'going',coalesce((select jsonb_object_agg(topic,n) from (
     select c.topic,count(*) as n from private.q_circle c join public.profiles p on p.id=c.actor
     where c.kind='join' and p.show_in_grid and not p.incognito and not private.is_blocked(me,p.id)
     group by c.topic) g),'{}'));$b$,
    $a$select p.id,p.display_name from private.q_circle c join public.profiles p on p.id=c.actor$a$,
    $b$select p.id,p.display_name,p.photos[1] as photo from private.q_circle c join public.profiles p on p.id=c.actor$b$,
    $a$'Heaven Club','Friends','The Pitch')$a$,
    $b$'Heaven Club','Friends','The Pitch','B52 bar','Piano Bar','The Saints','Café Bar Flirt','Bar Club H46','BUT Bar','Lemon Music Club','Bar Ikarus')$b$];
begin
  for i in 1..3 loop
    old := pairs[2*i-1]; new := pairs[2*i];
    if position(old in def) = 0 then raise exception 'q_circle: nečekaná podoba funkce (krok %)', i; end if;
    def := replace(def, old, new);
  end loop;
  execute def;
end $$;
