/* Podniky, které znají reklamy a portál: názvy a pole, která jde upravovat. Klíče hlídá i databáze. */
window.QueeroVenues = {
  names: { heaven: 'Heaven', pitch: 'The Pitch', friends: 'Friends', b52: 'B52 bar', pianobar: 'Piano Bar', saints: 'The Saints', flirt: 'Café Bar Flirt', hacko: 'Bar Club H46', butbar: 'BUT Bar', lemon: 'Lemon Music Club', ikarus: 'Bar Ikarus', qcafe: 'Q Café', kacecko: 'KáCéčko', triocasci: 'Tři ocásci', stud: 'STUD', ostrava: 'Ostravský měsíc hrdosti' },
  clubs: ['heaven', 'pitch', 'friends'],
  places: { web: 'Úvod a Místa', komunita: 'Komunita', dating: 'Seznamka' },
  fields(v) {
    return this.clubs.includes(v)
      ? [['short', 'Krátký popis na úvodní kartě', 'line'], ['lead', 'Popis na stránce klubu', 'text'], ['hours', 'Otevírací doba (jeden údaj na řádek)', 'text'], ['where', 'Adresa', 'line'], ['phone', 'Telefon', 'line'], ['web', 'Web (https://…)', 'line'], ['instagram', 'Instagram (bez @)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text']]
      : [['copy', 'Popis', 'text'], ['hours', 'Otevírací doba', 'line'], ['address', 'Adresa', 'line'], ['url', 'Web (https://…)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text']];
  },
  values(v, content) {
    const row = (key) => (content || []).find((r) => r.key === key)?.value || {};
    const photo = row('photos')[v] || '';
    if (!this.clubs.includes(v)) return { ...(row('venue_info')[v] || {}), photo };
    const merged = window.nexoMergeContent(content);
    return { ...merged[v], short: merged.places[v], photo };
  },
  async upload(sb, venue, file) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    if (!ext || file.size > 5242880) throw new Error('Obrázek musí být JPG, PNG nebo WebP do 5 MB.');
    const path = `${venue}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('venues').upload(path, file, { contentType: file.type });
    if (error) throw error;
    return sb.storage.from('venues').getPublicUrl(path).data.publicUrl;
  },
};
