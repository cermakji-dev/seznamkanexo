/* Výchozí obsah webu. Administrace (sekce Obsah) ukládá změny do tabulky site_content,
   web je při načtení přepíše přes tyto výchozí hodnoty. */
window.NEXO_CONTENT_DEFAULTS = {
  home: {
    claim: 'Lidé, místa a noci v Praze.',
    lead: 'Seznamka, klub Heaven, akce v The Pitch, komunita a e-shop. Jeden účet a jedno členství pro všechno.',
    dating_title: 'Kdo je teď poblíž',
    dating_text: 'Mřížka lidí seřazená podle vzdálenosti, swipe pro rande a chat v reálném čase. Kategorie a filtry jako na Grindru, matche jako na Tinderu. Pouze 18+.',
    plans_text: 'Základ je zdarma. NEXO+ platí všude: v seznamce, u vstupu do klubů i v e-shopu.',
  },
  places: {
    seznamka: 'Lidé v okolí podle vzdálenosti, swipe, když chceš rande, a chat.',
    heaven: 'Klub v centru. Pátky a soboty do rána, dva sály, rezidentní DJs.',
    pitch: 'Speed dating, drag a komunitní večery v baru na Vinohradech.',
    friends: 'Běh ve Stromovce, výlety, deskovky a parta pro nové v Praze.',
    shop: 'Péče, intimní zboží a merch. Vždy v neutrálním balení.',
  },
  heaven: {
    lead: 'Gay klub v centru Prahy. Pátky a soboty do rána, dva sály, rezidentní DJs a světla, kvůli kterým se vyplatí zůstat do zavíračky.',
    hours: 'Pá a So 22:00–06:00',
    where: 'Praha 1',
    plus: 'Vstup −20 %, bez fronty, noci jen pro členy',
  },
  pitch: {
    lead: 'Bar a scéna pro seznamování. Speed dating, drag show a komunitní večery, kde se lidi opravdu potkají.',
    hours: 'St–So od 18:00',
    where: 'Praha 2, Vinohrady',
    plus: 'Akce −20 %, přednostní registrace',
  },
  plans: {
    adfree_price: 99,
    plus_price: 299,
    membership_lead: 'Základ je zdarma. Ad-Free vypne reklamy v seznamce, NEXO+ platí všude: v seznamce, u vstupu do klubů i v e-shopu. Zrušit jde kdykoli.',
    activation_note: 'Placené tarify zatím aktivujeme ručně, online platby spustíme brzy. Řekni si o aktivaci u baru v Heaven nebo na akci v The Pitch.',
  },
  faq: {
    items: [
      { q: 'Jak členství funguje offline?', a: 'V účtu máš členský průkaz s číslem. U vstupu do Heaven a The Pitch ho ukážeš a sleva se uplatní.' },
      { q: 'Jak zaplatím vstupenku?', a: 'Rezervace je zdarma, placenou vstupenku zaplatíš na místě u vstupu. Rezervaci můžeš do začátku akce zrušit v účtu.' },
      { q: 'Jsou moje data v bezpečí?', a: 'Data máme na vlastním serveru v Praze. Polohu nikomu neukazujeme, jen vzdálenost, a z fotek mažeme údaje o místě pořízení.' },
    ],
  },
};

/* Sloučí obsah z databáze přes výchozí hodnoty (jen známé klíče, prázdné hodnoty se ignorují). */
window.nexoMergeContent = function (rows) {
  const D = window.NEXO_CONTENT_DEFAULTS;
  const out = JSON.parse(JSON.stringify(D));
  for (const r of rows || []) {
    if (!out[r.key] || !r.value || typeof r.value !== 'object') continue;
    for (const [k, v] of Object.entries(r.value)) {
      if (!(k in out[r.key])) continue;
      if (v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
      out[r.key][k] = v;
    }
  }
  return out;
};
