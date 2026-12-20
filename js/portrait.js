/* Neonové portréty: silueta nasvícená dvěma barevnými světly, jako na parketu ve dvě ráno.
   Deterministické podle id — každý člověk má vždy stejné světlo, účes i postavu. */
(() => {
  'use strict';

  // Páry světel ladí s paletou NEXO (fialová, růžová, tyrkys, jantar)
  const LIGHTS = [
    [272, 322], [322, 28], [196, 284], [286, 176], [338, 262], [212, 330], [258, 42], [168, 300],
  ];

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  const hash = (str) => [...String(str)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 2166136261);

  function hair(kind, cx, top, rx, uid) {
    const f = `url(#b${uid})`;
    switch (kind) {
      case 'quiff':
        return `<path d="M${cx - rx * 0.95} ${top + 18} C${cx - rx} ${top - 6}, ${cx - 8} ${top - 22}, ${cx + rx * 0.55} ${top - 14} C${cx + rx * 1.05} ${top - 6}, ${cx + rx} ${top + 12}, ${cx + rx * 0.92} ${top + 22} Z" fill="${f}"/>`;
      case 'curly': {
        let c = '';
        for (let i = 0; i < 9; i++) {
          const a = Math.PI * (1.08 + (i / 8) * 0.84);
          c += `<circle cx="${(cx + Math.cos(a) * rx * 0.92).toFixed(1)}" cy="${(top + 24 + Math.sin(a) * 30).toFixed(1)}" r="${9 + (i % 3) * 2.5}" fill="${f}"/>`;
        }
        return c;
      }
      case 'side':
        return `<path d="M${cx + rx * 0.95} ${top + 18} C${cx + rx} ${top - 4}, ${cx + 6} ${top - 18}, ${cx - rx * 0.6} ${top - 10} C${cx - rx * 1.05} ${top - 2}, ${cx - rx} ${top + 14}, ${cx - rx * 0.9} ${top + 24} Z" fill="${f}"/>`;
      case 'long':
        return `<path d="M${cx - rx * 1.05} ${top + 70} C${cx - rx * 1.25} ${top + 20}, ${cx - rx * 0.7} ${top - 10}, ${cx} ${top - 8} C${cx + rx * 0.7} ${top - 10}, ${cx + rx * 1.25} ${top + 20}, ${cx + rx * 1.05} ${top + 70} L${cx + rx * 0.82} ${top + 70} L${cx + rx * 0.8} ${top + 26} L${cx - rx * 0.8} ${top + 26} L${cx - rx * 0.82} ${top + 70} Z" fill="${f}"/>`;
      case 'cap':
        return `<path d="M${cx - rx * 1.02} ${top + 24} C${cx - rx} ${top - 8}, ${cx + rx} ${top - 8}, ${cx + rx * 1.02} ${top + 24} Z" fill="${f}"/><path d="M${cx + rx * 0.4} ${top + 20} L${cx + rx * 1.7} ${top + 26} L${cx + rx * 0.9} ${top + 30} Z" fill="${f}"/>`;
      default:
        return '';
    }
  }

  function portrait(id) {
    const r = rng(hash(id));
    // id přechodů musí být na stránce unikátní: stejný člověk bývá vykreslený víckrát (panel zpráv + seznam)
    // a odkaz do skryté kopie by prohlížeč vykreslil černě.
    const uid = (hash(id) % 1e7).toString(36) + '-' + (++portrait.n).toString(36);
    const [hA, hB] = LIGHTS[Math.floor(r() * LIGHTS.length)];
    const flip = r() < 0.5;
    const L = flip ? hB : hA, R = flip ? hA : hB;
    const cx = 100 + (r() - 0.5) * 14;
    const rx = 30 + r() * 8, ry = 39 + r() * 7;
    const cy = 102 + (r() - 0.5) * 10;
    const top = cy - ry;
    const sw = 66 + r() * 24;           // šířka ramen
    const sy = cy + ry + 12 + r() * 6;  // výška ramen
    const tilt = (r() - 0.5) * 6;
    const kinds = ['quiff', 'curly', 'side', 'buzz', 'quiff', 'side', 'curly'];
    const kind = kinds[Math.floor(r() * kinds.length)];
    const glow = 0.32 + r() * 0.2;

    return `<svg class="portrait" viewBox="0 0 200 250" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
  <defs>
    <radialGradient id="l${uid}" cx="0" cy="0.35" r="0.95"><stop offset="0" stop-color="hsl(${L} 95% 62%)" stop-opacity="${glow}"/><stop offset="1" stop-color="hsl(${L} 95% 50%)" stop-opacity="0"/></radialGradient>
    <radialGradient id="r${uid}" cx="1" cy="0.55" r="0.95"><stop offset="0" stop-color="hsl(${R} 95% 62%)" stop-opacity="${glow * 0.9}"/><stop offset="1" stop-color="hsl(${R} 95% 50%)" stop-opacity="0"/></radialGradient>
    <radialGradient id="v${uid}" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <linearGradient id="b${uid}" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="hsl(${L} 90% 70%)"/>
      <stop offset="0.1" stop-color="hsl(${L} 55% 24%)"/>
      <stop offset="0.27" stop-color="#09060e"/>
      <stop offset="0.73" stop-color="#09060e"/>
      <stop offset="0.9" stop-color="hsl(${R} 55% 24%)"/>
      <stop offset="1" stop-color="hsl(${R} 90% 70%)"/>
    </linearGradient>
  </defs>
  <rect width="200" height="250" fill="#07050b"/>
  <rect width="200" height="250" fill="url(#l${uid})"/>
  <rect width="200" height="250" fill="url(#r${uid})"/>
  <rect width="200" height="250" fill="url(#v${uid})"/>
  <g transform="rotate(${tilt.toFixed(1)} ${cx} ${cy})">
    <path d="M${cx - sw} 260 C${cx - sw + 4} ${sy + 8}, ${cx - sw * 0.55} ${sy - 4}, ${cx - 15} ${sy - 10} L${cx - 14} ${cy + ry - 8} L${cx + 14} ${cy + ry - 8} L${cx + 15} ${sy - 10} C${cx + sw * 0.55} ${sy - 4}, ${cx + sw - 4} ${sy + 8}, ${cx + sw} 260 Z" fill="url(#b${uid})"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#b${uid})"/>
    ${hair(kind, cx, top, rx, uid)}
  </g>
</svg>`;
  }

  portrait.n = 0;
  window.NexoPortrait = portrait;
})();
