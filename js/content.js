/* Výchozí obsah webu. Administrace (sekce Obsah) ukládá změny do tabulky site_content,
   web je při načtení přepíše přes tyto výchozí hodnoty. */
window.NEXO_CONTENT_DEFAULTS = {
  home: {
    claim: 'LGBTQ+ seznamka pro celé Česko.',
    lead: 'A program Heavenu, The Pitch a Friends, ať je kde se potkat. Základ je zdarma, od 18\u00a0let.',
    dating_title: 'Jak seznamka funguje',
    dating_text: 'V Okolí vidíš lidi od nejbližšího a můžeš jim rovnou napsat. Kdo radši swipuje, má Swipe. Ostatní uvidí jen vzdálenost, nikdy místo, kde jsi.',
    plans_text: 'Seznamku můžeš používat zdarma. Placené tarify jdou kdykoli zrušit.',
  },
  places: {
    heaven: 'Gay klub v Gorazdově, funguje od roku 1998. Čtvrtek až sobota do rána, laser show a dva bary.',
    pitch: 'Bar a klub v Ječné. Přes týden karaoke a happy hours, o víkendu party do pěti.',
    friends: 'Bar a klub ve sklepě v Bartolomějské. Každý večer od devíti do rána.',
  },
  /* Podniky. Otevírací doba a pravidelné večery: jeden údaj na řádek.
     Pravidelné večery ve tvaru „Den | Název | Poznámka“. */
  /* Fotky klubů a míst (adresy obrázků), nahrávají se v administraci. */
  photos: { heaven: '', pitch: '', friends: '', qcafe: '', kacecko: '', triocasci: '', stud: '', ostrava: '', b52: '', pianobar: '', saints: '', flirt: '', hacko: '', butbar: '', lemon: '', ikarus: '' },
  gallery: { heaven: '', pitch: '', friends: '', b52: '', pianobar: '', saints: '', flirt: '', hacko: '', butbar: '', lemon: '', ikarus: '', qcafe: '', kacecko: '', triocasci: '', stud: '', ostrava: '' },
  venue_info: { b52: {}, pianobar: {}, saints: {}, flirt: {}, hacko: {}, butbar: {}, lemon: {}, ikarus: {}, qcafe: {}, kacecko: {}, triocasci: {}, stud: {}, ostrava: {} },
  heaven: {
    lead: 'Gay music club v Praze 2, který funguje od roku 1998. Laser show, dva bary, koktejlový bar, čepované pivo, domácí tapas a erotic shop. Klub si můžeš pronajmout i na soukromou akci.',
    hours: 'Klub: Čt 20:00–03:00, Pá a So 20:00–05:00\nChillout bar: Út a St 14:00–02:00, Čt 14:00–03:00, Pá a So 14:00–05:00\nV pondělí a v neděli zavřeno',
    where: 'Gorazdova 11/1995, Praha 2',
    phone: '+420 224 921 282',
    web: 'https://www.heavenclub.cz/cs/',
    instagram: 'heaven_praha',
    regular: 'Út | Beer Tuesday | pivní speciály v baru\nSt | Happy Wednesday | kolo štěstí, drinky a koktejly\nČt | Karaoke | karaoke night s Fini v klubu',
    plus: 'Vstup −20 %, bez fronty, noci jen pro členy',
  },
  pitch: {
    lead: 'Music club a cafe bar na Novém Městě. Přes týden bar s karaoke a happy hours, v pátek a v sobotu klub do rána. Bar i klub se dají pronajmout na soukromé akce.',
    hours: 'Bar: Po–Čt 17:00–02:00, Pá a So 18:00–03:00\nKlub: Pá a So 22:00–05:00\nV neděli zavřeno',
    where: 'Ječná 12, Praha 2 – Nové Město',
    phone: '+420 604 630 865',
    web: 'https://www.thepitch.cz/',
    instagram: '',
    regular: 'Po–Pá | Happy Hours | 17:00–20:00, koktejly za polovic\nÚt–Čt | Karaoke | mikrofon od 20:00',
    plus: 'Akce −20 %, přednostní registrace',
  },
  friends: {
    lead: 'Bar a klub ve sklepě v Bartolomějské, kousek od Karlova mostu. Každý večer hrají DJs, k tomu drag show, karaoke, tematické party a kvízy. Chodí sem místní i turisti.',
    hours: 'Každý den 21:00–06:00',
    where: 'Bartolomějská 11, Praha 1 – Staré Město',
    phone: '',
    web: 'https://www.friendsclub.cz/',
    instagram: '',
    regular: '',
    plus: '',
  },
  plans: {
    adfree_price: 99,
    plus_price: 299,
    membership_lead: 'Základ je zdarma. Ad-Free vypne reklamy v seznamce, Queero+ k tomu přidá slevu na vstup do klubů. Zrušit jde kdykoli.',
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
/* Provozovatel a kontakty pro právní stránky (Zásady, Pravidla, Provozovatel). Prázdné pole web
   ukáže jako „doplní provozovatel“, dokud ho správce nevyplní v administraci (Obsah webu → Provozovatel). */
window.NEXO_CONTENT_DEFAULTS.legal = {
  operator: '',
  ico: '',
  address: '',
  email: '',
  phone: '',
  updated: '29. 12. 2026',
};

/* Dřívější výchozí texty. Administrace ukládá celou sekci najednou, takže mohly zůstat v databázi;
   bereme je jako nevyplněné, aby se ukázalo aktuální znění. Vlastní texty správce platí vždy. */
const RETIRED = new Set([
  'Lidé a místa napříč Českem.',
  'Poznej někoho nového, objev queer friendly kavárny nebo si vyber, kam vyrazit na Pride.',
  'Kdo je teď poblíž',
  'Mřížka lidí seřazená podle vzdálenosti, swipe pro rande a chat v reálném čase. Kategorie a filtry jako na Grindru, matche jako na Tinderu. Pouze 18+.',
  'Základ je zdarma. Queero+ platí všude: v seznamce, u vstupu do klubů i v e-shopu.',
  'Základ je zdarma. Ad-Free vypne reklamy v seznamce, Queero+ platí všude: v seznamce, u vstupu do klubů i v e-shopu. Zrušit jde kdykoli.',
]);
window.nexoMergeContent = function (rows) {
  const D = window.NEXO_CONTENT_DEFAULTS;
  const out = JSON.parse(JSON.stringify(D));
  for (const r of rows || []) {
    if (!out[r.key] || !r.value || typeof r.value !== 'object') continue;
    for (const [k, v] of Object.entries(r.value)) {
      if (!(k in out[r.key])) continue;
      if (v === null || v === '' || RETIRED.has(v) || (Array.isArray(v) && !v.length)) continue;
      out[r.key][k] = v;
    }
  }
  return out;
};
