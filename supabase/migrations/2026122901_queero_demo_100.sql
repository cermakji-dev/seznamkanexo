-- Queero: 100 visible demo profiles, no passwords or login identities.
-- The deployment runner wraps this file in one transaction.
-- Pojistka uzavřené registrace platí pro lidi, ne pro tuhle migraci (jinak by spadla čistá instalace).
alter table auth.users disable trigger queero_signup_guard;
do $batch$
declare
  r record;
  uid uuid;
  ids uuid[] := '{}';
begin
  for r in select * from (values
    (1, 'Petr B.', 19, 'Praha · Fotím město na film. Dáme někdy kafe?', 'Fotografie', 'date', 50.08, 14.43),
    (2, 'Marek B.', 32, 'Brno · V neděli peču chleba. Rád poznám někoho na deskovky.', 'Vaření', 'friends', 49.19, 16.61),
    (3, 'Pavel B.', 45, 'Ostrava · Po práci chodím na stěnu. Znám skvělý místo na brunch.', 'Lezení', 'chat', 49.83, 18.26),
    (4, 'Aleš B.', 21, 'Plzeň · Hraju na basu v kapele. Mám slabost pro suchý humor.', 'Hudba', 'date,friends', 49.74, 13.38),
    (5, 'Jan B.', 34, 'Liberec · Na výlety vyrážím prvním vlakem. Poradíš mi dobrej seriál?', 'Cestování', 'chat,date', 50.77, 15.06),
    (6, 'Patrik B.', 47, 'Olomouc · Učím se italsky. Pošli mi song, co máš teď na repeat.', 'Jazyky', 'friends,chat', 49.59, 17.25),
    (7, 'Matěj B.', 23, 'České Budějovice · Jezdím na kole i v zimě. Večer mě často najdeš na Discordu.', 'Cyklistika', 'date', 48.97, 14.47),
    (8, 'Dominik B.', 36, 'Hradec Králové · Mám doma dvě kočky. Jakou knížku teď čteš?', 'Kočky', 'friends', 50.21, 15.83),
    (9, 'Vojta B.', 49, 'Pardubice · V kině sedím vždycky vzadu. Nejlíp se mi povídá na procházce.', 'Film', 'chat', 50.03, 15.78),
    (10, 'Dan B.', 25, 'Zlín · Sbírám starý desky. Kam bys vyrazil na víkend?', 'Vinyl', 'date,friends', 49.22, 17.67),
    (11, 'Michal B.', 38, 'Jihlava · Fotím město na film. Jakou knížku teď čteš?', 'Fotografie', 'chat,date', 49.4, 15.59),
    (12, 'Honza B.', 51, 'Ústí nad Labem · V neděli peču chleba. Nejlíp se mi povídá na procházce.', 'Vaření', 'friends,chat', 50.66, 14.04),
    (13, 'Jirka B.', 27, 'Karlovy Vary · Po práci chodím na stěnu. Kam bys vyrazil na víkend?', 'Lezení', 'date', 50.23, 12.87),
    (14, 'Radek B.', 40, 'Kladno · Hraju na basu v kapele. Dáme někdy kafe?', 'Hudba', 'friends', 50.14, 14.1),
    (15, 'Robert B.', 53, 'Praha · Na výlety vyrážím prvním vlakem. Rád poznám někoho na deskovky.', 'Cestování', 'chat', 50.08, 14.43),
    (16, 'Erik B.', 29, 'Brno · Učím se italsky. Znám skvělý místo na brunch.', 'Jazyky', 'date,friends', 49.19, 16.61),
    (17, 'Šimon B.', 42, 'Ostrava · Jezdím na kole i v zimě. Mám slabost pro suchý humor.', 'Cyklistika', 'chat,date', 49.83, 18.26),
    (18, 'Leoš B.', 55, 'Plzeň · Mám doma dvě kočky. Poradíš mi dobrej seriál?', 'Kočky', 'friends,chat', 49.74, 13.38),
    (19, 'Vítek B.', 31, 'Liberec · V kině sedím vždycky vzadu. Pošli mi song, co máš teď na repeat.', 'Film', 'date', 50.77, 15.06),
    (20, 'René B.', 44, 'Olomouc · Sbírám starý desky. Večer mě často najdeš na Discordu.', 'Vinyl', 'friends', 49.59, 17.25),
    (21, 'Kryštof B.', 20, 'České Budějovice · Fotím město na film. Poradíš mi dobrej seriál?', 'Fotografie', 'chat', 48.97, 14.47),
    (22, 'Karel B.', 33, 'Hradec Králové · V neděli peču chleba. Pošli mi song, co máš teď na repeat.', 'Vaření', 'date,friends', 50.21, 15.83),
    (23, 'Matyáš B.', 46, 'Pardubice · Po práci chodím na stěnu. Večer mě často najdeš na Discordu.', 'Lezení', 'chat,date', 50.03, 15.78),
    (24, 'Oliver B.', 22, 'Zlín · Hraju na basu v kapele. Jakou knížku teď čteš?', 'Hudba', 'friends,chat', 49.22, 17.67),
    (25, 'Tadeáš B.', 35, 'Jihlava · Na výlety vyrážím prvním vlakem. Nejlíp se mi povídá na procházce.', 'Cestování', 'date', 49.4, 15.59),
    (26, 'Petr K.', 48, 'Ústí nad Labem · Učím se italsky. Kam bys vyrazil na víkend?', 'Jazyky', 'friends', 50.66, 14.04),
    (27, 'Marek K.', 24, 'Karlovy Vary · Jezdím na kole i v zimě. Dáme někdy kafe?', 'Cyklistika', 'chat', 50.23, 12.87),
    (28, 'Pavel K.', 37, 'Kladno · Mám doma dvě kočky. Rád poznám někoho na deskovky.', 'Kočky', 'date,friends', 50.14, 14.1),
    (29, 'Aleš K.', 50, 'Praha · V kině sedím vždycky vzadu. Znám skvělý místo na brunch.', 'Film', 'chat,date', 50.08, 14.43),
    (30, 'Jan K.', 26, 'Brno · Sbírám starý desky. Mám slabost pro suchý humor.', 'Vinyl', 'friends,chat', 49.19, 16.61),
    (31, 'Patrik K.', 39, 'Ostrava · Fotím město na film. Rád poznám někoho na deskovky.', 'Fotografie', 'date', 49.83, 18.26),
    (32, 'Matěj K.', 52, 'Plzeň · V neděli peču chleba. Znám skvělý místo na brunch.', 'Vaření', 'friends', 49.74, 13.38),
    (33, 'Dominik K.', 28, 'Liberec · Po práci chodím na stěnu. Mám slabost pro suchý humor.', 'Lezení', 'chat', 50.77, 15.06),
    (34, 'Vojta K.', 41, 'Olomouc · Hraju na basu v kapele. Poradíš mi dobrej seriál?', 'Hudba', 'date,friends', 49.59, 17.25),
    (35, 'Dan K.', 54, 'České Budějovice · Na výlety vyrážím prvním vlakem. Pošli mi song, co máš teď na repeat.', 'Cestování', 'chat,date', 48.97, 14.47),
    (36, 'Michal K.', 30, 'Hradec Králové · Učím se italsky. Večer mě často najdeš na Discordu.', 'Jazyky', 'friends,chat', 50.21, 15.83),
    (37, 'Honza K.', 43, 'Pardubice · Jezdím na kole i v zimě. Jakou knížku teď čteš?', 'Cyklistika', 'date', 50.03, 15.78),
    (38, 'Jirka K.', 19, 'Zlín · Mám doma dvě kočky. Nejlíp se mi povídá na procházce.', 'Kočky', 'friends', 49.22, 17.67),
    (39, 'Radek K.', 32, 'Jihlava · V kině sedím vždycky vzadu. Kam bys vyrazil na víkend?', 'Film', 'chat', 49.4, 15.59),
    (40, 'Robert K.', 45, 'Ústí nad Labem · Sbírám starý desky. Dáme někdy kafe?', 'Vinyl', 'date,friends', 50.66, 14.04),
    (41, 'Erik K.', 21, 'Karlovy Vary · Fotím město na film. Nejlíp se mi povídá na procházce.', 'Fotografie', 'chat,date', 50.23, 12.87),
    (42, 'Šimon K.', 34, 'Kladno · V neděli peču chleba. Kam bys vyrazil na víkend?', 'Vaření', 'friends,chat', 50.14, 14.1),
    (43, 'Leoš K.', 47, 'Praha · Po práci chodím na stěnu. Dáme někdy kafe?', 'Lezení', 'date', 50.08, 14.43),
    (44, 'Vítek K.', 23, 'Brno · Hraju na basu v kapele. Rád poznám někoho na deskovky.', 'Hudba', 'friends', 49.19, 16.61),
    (45, 'René K.', 36, 'Ostrava · Na výlety vyrážím prvním vlakem. Znám skvělý místo na brunch.', 'Cestování', 'chat', 49.83, 18.26),
    (46, 'Kryštof K.', 49, 'Plzeň · Učím se italsky. Mám slabost pro suchý humor.', 'Jazyky', 'date,friends', 49.74, 13.38),
    (47, 'Karel K.', 25, 'Liberec · Jezdím na kole i v zimě. Poradíš mi dobrej seriál?', 'Cyklistika', 'chat,date', 50.77, 15.06),
    (48, 'Matyáš K.', 38, 'Olomouc · Mám doma dvě kočky. Pošli mi song, co máš teď na repeat.', 'Kočky', 'friends,chat', 49.59, 17.25),
    (49, 'Oliver K.', 51, 'České Budějovice · V kině sedím vždycky vzadu. Večer mě často najdeš na Discordu.', 'Film', 'date', 48.97, 14.47),
    (50, 'Tadeáš K.', 27, 'Hradec Králové · Sbírám starý desky. Jakou knížku teď čteš?', 'Vinyl', 'friends', 50.21, 15.83),
    (51, 'Petr R.', 40, 'Pardubice · Fotím město na film. Pošli mi song, co máš teď na repeat.', 'Fotografie', 'chat', 50.03, 15.78),
    (52, 'Marek R.', 53, 'Zlín · V neděli peču chleba. Večer mě často najdeš na Discordu.', 'Vaření', 'date,friends', 49.22, 17.67),
    (53, 'Pavel R.', 29, 'Jihlava · Po práci chodím na stěnu. Jakou knížku teď čteš?', 'Lezení', 'chat,date', 49.4, 15.59),
    (54, 'Aleš R.', 42, 'Ústí nad Labem · Hraju na basu v kapele. Nejlíp se mi povídá na procházce.', 'Hudba', 'friends,chat', 50.66, 14.04),
    (55, 'Jan R.', 55, 'Karlovy Vary · Na výlety vyrážím prvním vlakem. Kam bys vyrazil na víkend?', 'Cestování', 'date', 50.23, 12.87),
    (56, 'Patrik R.', 31, 'Kladno · Učím se italsky. Dáme někdy kafe?', 'Jazyky', 'friends', 50.14, 14.1),
    (57, 'Matěj R.', 44, 'Praha · Jezdím na kole i v zimě. Rád poznám někoho na deskovky.', 'Cyklistika', 'chat', 50.08, 14.43),
    (58, 'Dominik R.', 20, 'Brno · Mám doma dvě kočky. Znám skvělý místo na brunch.', 'Kočky', 'date,friends', 49.19, 16.61),
    (59, 'Vojta R.', 33, 'Ostrava · V kině sedím vždycky vzadu. Mám slabost pro suchý humor.', 'Film', 'chat,date', 49.83, 18.26),
    (60, 'Dan R.', 46, 'Plzeň · Sbírám starý desky. Poradíš mi dobrej seriál?', 'Vinyl', 'friends,chat', 49.74, 13.38),
    (61, 'Michal R.', 22, 'Liberec · Fotím město na film. Znám skvělý místo na brunch.', 'Fotografie', 'date', 50.77, 15.06),
    (62, 'Honza R.', 35, 'Olomouc · V neděli peču chleba. Mám slabost pro suchý humor.', 'Vaření', 'friends', 49.59, 17.25),
    (63, 'Jirka R.', 48, 'České Budějovice · Po práci chodím na stěnu. Poradíš mi dobrej seriál?', 'Lezení', 'chat', 48.97, 14.47),
    (64, 'Radek R.', 24, 'Hradec Králové · Hraju na basu v kapele. Pošli mi song, co máš teď na repeat.', 'Hudba', 'date,friends', 50.21, 15.83),
    (65, 'Robert R.', 37, 'Pardubice · Na výlety vyrážím prvním vlakem. Večer mě často najdeš na Discordu.', 'Cestování', 'chat,date', 50.03, 15.78),
    (66, 'Erik R.', 50, 'Zlín · Učím se italsky. Jakou knížku teď čteš?', 'Jazyky', 'friends,chat', 49.22, 17.67),
    (67, 'Šimon R.', 26, 'Jihlava · Jezdím na kole i v zimě. Nejlíp se mi povídá na procházce.', 'Cyklistika', 'date', 49.4, 15.59),
    (68, 'Leoš R.', 39, 'Ústí nad Labem · Mám doma dvě kočky. Kam bys vyrazil na víkend?', 'Kočky', 'friends', 50.66, 14.04),
    (69, 'Vítek R.', 52, 'Karlovy Vary · V kině sedím vždycky vzadu. Dáme někdy kafe?', 'Film', 'chat', 50.23, 12.87),
    (70, 'René R.', 28, 'Kladno · Sbírám starý desky. Rád poznám někoho na deskovky.', 'Vinyl', 'date,friends', 50.14, 14.1),
    (71, 'Kryštof R.', 41, 'Praha · Fotím město na film. Kam bys vyrazil na víkend?', 'Fotografie', 'chat,date', 50.08, 14.43),
    (72, 'Karel R.', 54, 'Brno · V neděli peču chleba. Dáme někdy kafe?', 'Vaření', 'friends,chat', 49.19, 16.61),
    (73, 'Matyáš R.', 30, 'Ostrava · Po práci chodím na stěnu. Rád poznám někoho na deskovky.', 'Lezení', 'date', 49.83, 18.26),
    (74, 'Oliver R.', 43, 'Plzeň · Hraju na basu v kapele. Znám skvělý místo na brunch.', 'Hudba', 'friends', 49.74, 13.38),
    (75, 'Tadeáš R.', 19, 'Liberec · Na výlety vyrážím prvním vlakem. Mám slabost pro suchý humor.', 'Cestování', 'chat', 50.77, 15.06),
    (76, 'Petr S.', 32, 'Olomouc · Učím se italsky. Poradíš mi dobrej seriál?', 'Jazyky', 'date,friends', 49.59, 17.25),
    (77, 'Marek S.', 45, 'České Budějovice · Jezdím na kole i v zimě. Pošli mi song, co máš teď na repeat.', 'Cyklistika', 'chat,date', 48.97, 14.47),
    (78, 'Pavel S.', 21, 'Hradec Králové · Mám doma dvě kočky. Večer mě často najdeš na Discordu.', 'Kočky', 'friends,chat', 50.21, 15.83),
    (79, 'Aleš S.', 34, 'Pardubice · V kině sedím vždycky vzadu. Jakou knížku teď čteš?', 'Film', 'date', 50.03, 15.78),
    (80, 'Jan S.', 47, 'Zlín · Sbírám starý desky. Nejlíp se mi povídá na procházce.', 'Vinyl', 'friends', 49.22, 17.67),
    (81, 'Patrik S.', 23, 'Jihlava · Fotím město na film. Večer mě často najdeš na Discordu.', 'Fotografie', 'chat', 49.4, 15.59),
    (82, 'Matěj S.', 36, 'Ústí nad Labem · V neděli peču chleba. Jakou knížku teď čteš?', 'Vaření', 'date,friends', 50.66, 14.04),
    (83, 'Dominik S.', 49, 'Karlovy Vary · Po práci chodím na stěnu. Nejlíp se mi povídá na procházce.', 'Lezení', 'chat,date', 50.23, 12.87),
    (84, 'Vojta S.', 25, 'Kladno · Hraju na basu v kapele. Kam bys vyrazil na víkend?', 'Hudba', 'friends,chat', 50.14, 14.1),
    (85, 'Dan S.', 38, 'Praha · Na výlety vyrážím prvním vlakem. Dáme někdy kafe?', 'Cestování', 'date', 50.08, 14.43),
    (86, 'Michal S.', 51, 'Brno · Učím se italsky. Rád poznám někoho na deskovky.', 'Jazyky', 'friends', 49.19, 16.61),
    (87, 'Honza S.', 27, 'Ostrava · Jezdím na kole i v zimě. Znám skvělý místo na brunch.', 'Cyklistika', 'chat', 49.83, 18.26),
    (88, 'Jirka S.', 40, 'Plzeň · Mám doma dvě kočky. Mám slabost pro suchý humor.', 'Kočky', 'date,friends', 49.74, 13.38),
    (89, 'Radek S.', 53, 'Liberec · V kině sedím vždycky vzadu. Poradíš mi dobrej seriál?', 'Film', 'chat,date', 50.77, 15.06),
    (90, 'Robert S.', 29, 'Olomouc · Sbírám starý desky. Pošli mi song, co máš teď na repeat.', 'Vinyl', 'friends,chat', 49.59, 17.25),
    (91, 'Erik S.', 42, 'České Budějovice · Fotím město na film. Mám slabost pro suchý humor.', 'Fotografie', 'date', 48.97, 14.47),
    (92, 'Šimon S.', 55, 'Hradec Králové · V neděli peču chleba. Poradíš mi dobrej seriál?', 'Vaření', 'friends', 50.21, 15.83),
    (93, 'Leoš S.', 31, 'Pardubice · Po práci chodím na stěnu. Pošli mi song, co máš teď na repeat.', 'Lezení', 'chat', 50.03, 15.78),
    (94, 'Vítek S.', 44, 'Zlín · Hraju na basu v kapele. Večer mě často najdeš na Discordu.', 'Hudba', 'date,friends', 49.22, 17.67),
    (95, 'René S.', 20, 'Jihlava · Na výlety vyrážím prvním vlakem. Jakou knížku teď čteš?', 'Cestování', 'chat,date', 49.4, 15.59),
    (96, 'Kryštof S.', 33, 'Ústí nad Labem · Učím se italsky. Nejlíp se mi povídá na procházce.', 'Jazyky', 'friends,chat', 50.66, 14.04),
    (97, 'Karel S.', 46, 'Karlovy Vary · Jezdím na kole i v zimě. Kam bys vyrazil na víkend?', 'Cyklistika', 'date', 50.23, 12.87),
    (98, 'Matyáš S.', 22, 'Kladno · Mám doma dvě kočky. Dáme někdy kafe?', 'Kočky', 'friends', 50.14, 14.1),
    (99, 'Oliver S.', 35, 'Praha · V kině sedím vždycky vzadu. Rád poznám někoho na deskovky.', 'Film', 'chat', 50.08, 14.43),
    (100, 'Tadeáš S.', 48, 'Brno · Sbírám starý desky. Znám skvělý místo na brunch.', 'Vinyl', 'date,friends', 49.19, 16.61)
  ) as seed(n, nickname, years_old, about_me, hobby, goals, latitude, longitude)
  loop
    uid := ('d032ad9a-07de-43ad-b334-' || lpad(r.n::text,12,'0'))::uuid;
    ids := array_append(ids,uid);
    if exists (select 1 from auth.users where id=uid) then
      if not exists (select 1 from auth.users where id=uid and raw_app_meta_data->>'demo_batch'='queero100_v1') then
        raise exception 'Unexpected existing account %', uid;
      end if;
      continue;
    end if;
    insert into auth.users(id,instance_id,email,aud,role,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    values(uid,'00000000-0000-0000-0000-000000000000','demo.q100.'||r.n||'@nexo.invalid',
      'authenticated','authenticated','{"demo_batch":"queero100_v1"}','{}',now(),now());
    insert into public.profiles(id,display_name,birthdate,bio,tags,looking_for,height_cm,is_demo,show_in_grid,last_active)
    values(uid,r.nickname,(current_date - make_interval(years => r.years_old, days => (r.n*47)%350))::date,
      r.about_me,array[r.hobby],string_to_array(r.goals,','),164+(r.n*17)%34,true,true,now()-r.n*interval '1 hour');
    insert into public.locations(user_id,lat,lng) values(uid,r.latitude,r.longitude);
  end loop;
  if (select count(*) from public.profiles p join public.locations l on l.user_id=p.id
      where p.id=any(ids) and p.is_demo and p.show_in_grid) <> 100 then
    raise exception 'Expected 100 visible Queero demo profiles';
  end if;
end
$batch$;
alter table auth.users enable trigger queero_signup_guard;
