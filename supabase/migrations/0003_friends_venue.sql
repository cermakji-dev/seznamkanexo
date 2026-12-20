-- Friends (Bartolomějská 11) jako třetí podnik + úklid ukázkového programu.

-- 1) akce můžou být i ve Friends
alter table public.events drop constraint if exists events_venue_check;
alter table public.events add constraint events_venue_check check (venue in ('heaven', 'pitch', 'friends', 'nexo'));

-- 2) Ukázkové akce z první migrace byly vymyšlené (speed dating v The Pitch, „Black Room“ v Heaven…).
--    U skutečných podniků by mátly, proto je skryjeme. Nic se nemaže: akce s rezervacemi zůstávají,
--    ostatní jdou v administraci (Akce) znovu zveřejnit.
update public.events e set published = false
where e.published
  and e.title in ('Speed Dating 25–35', 'Drag Bingo s Lady Vltava', 'NEXO Night', 'Komunitní večer: Coming out stories',
                  'Black Room', 'Speed Dating 35+', 'Pop Divas Night', 'NEXO Gala')
  and not exists (select 1 from public.tickets t where t.event_id = e.id);
