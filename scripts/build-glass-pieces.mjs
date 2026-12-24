// Genera las piezas «Cristal» (src/assets/pieces/cristal).
//
//   node scripts/build-glass-pieces.mjs
//
// Tinta opaca en el borde y, adentro, un vidrio translúcido con brillo y
// sombra, así cada pieza toma el color de su casilla. El caballo usa el contorno
// de Merida (GPLv2+, ya en el repo); las demás son dibujos propios. Las piezas
// «Glass» de Chess.com son de ellos: acá no hay nada copiado ni calcado.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const PIECES = new URL('../src/assets/pieces/', import.meta.url);
const OUT = new URL('cristal/', PIECES);
const INK = '#0d0f11';

const GLASS = {
  w: { top: '#ffffff', topA: 0.86, bottom: '#e4eaee', bottomA: 0.52, shade: '#14202c', shadeA: 0.4, light: '#ffffff', lightA: 0.85 },
  b: { top: '#4b5054', topA: 0.86, bottom: '#15191d', bottomA: 0.8, shade: '#000000', shadeA: 0.6, light: '#ffffff', lightA: 0.4 },
};

const ball = (x, y, r) => `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0-${2 * r}z`;

// `body`: partes de vidrio, que se tocan pero no se pisan (si no, se verían a
// través). `lines`: trazos de tinta por encima, sin relleno.
const DRAWN = {
  // Cabeza, collar, cuerpo y los dos discos de la base.
  P: {
    body: [
      ball(25, 12.8, 5),
      'M18.9 17.8h12.2a1.5 1.5 0 0 1 0 3H18.9a1.5 1.5 0 0 1 0-3z',
      'M21.6 20.8h6.8c.3 7.4 2.6 11.9 7.6 15.6H14c5-3.7 7.3-8.2 7.6-15.6z',
      'M13.6 36.4h22.8a2.2 2.2 0 0 1 0 4.4H13.6a2.2 2.2 0 0 1 0-4.4z',
      'M12.4 40.8h25.2a2.4 2.4 0 0 1 0 4.8H12.4a2.4 2.4 0 0 1 0-4.8z',
    ],
  },
  // Almenas anchas, fuste recto y zócalo de dos escalones; las uniones van curvas.
  R: {
    body: [
      'M10.8 9h6.6l.6 3.2h3.4l1.2-3.2h4.8l1.2 3.2H32l.6-3.2h6.6v7.4l-4 4c-6.8-.8-13.6-.8-20.4 0l-4-4z',
      'M14.8 20.4c6.8-.8 13.6-.8 20.4 0l.5 15.2c-7.1-.9-14.3-.9-21.4 0z',
      'M14.3 35.6c7.1-.9 14.3-.9 21.4 0 1.1.2 1.6.9 1.8 1.9l.6 2.9c-8.7-1.1-17.5-1.1-26.2 0l.6-2.9c.2-1 .7-1.7 1.8-1.9z',
      'M11.9 40.4c8.7-1.1 17.5-1.1 26.2 0l3.6.6v4.6H8.3V41z',
    ],
  },
  // Bolita, mitra ancha, cuello acampanado y pie en cinta; la cruz va en tinta.
  B: {
    body: [
      ball(25, 6.6, 3.4),
      'M23 9.4c1.3.8 2.7.8 4 0C30.4 12.4 36.6 16.4 36.6 23.2c0 3.4-2.2 6-5.6 7.8-4-1.3-8-1.3-12 0-3.4-1.8-5.6-4.4-5.6-7.8C13.4 16.4 19.6 12.4 23 9.4z',
      'M19 31c4-1.3 8-1.3 12 0 .9 2.4 2.4 4.4 4.6 6.2-6.4 3-14.8 3-21.2 0 2.2-1.8 3.7-3.8 4.6-6.2z',
      'M22 39.3c2 .2 4 .2 6 0 .8 1.4 2.8 1.6 5 1.4 4.2-.4 8.8-1.4 13.4 1.4l-3.4 4.6c-3.6-1.6-7-1-10.6-.7-3.6.3-6-.4-7.4-2.4-1.4 2-3.8 2.7-7.4 2.4-3.6-.3-7-.9-10.6.7l-3.4-4.6c4.6-2.8 9.2-1.8 13.4-1.4 2.2.2 4.2 0 5-1.4z',
    ],
    lines: ['M23.8 17.2h2.4v3.5h3.5v2.4h-3.5v3.5h-2.4v-3.5h-3.5v-2.4h3.5z', 'M18.4 35.6c4.4 1.4 8.8 1.4 13.2 0'],
  },
  // Tres puntas finas, el fondo de la corona asomando entre ellas y banda curva.
  Q: {
    body: [
      ball(7.2, 11.6, 3),
      ball(25, 7.4, 3),
      ball(42.8, 11.6, 3),
      'M8.2 14.4C10 20.6 13 25 16.8 25c4 0 6.4-6.4 7.5-14.6h1.4C26.8 18.6 29.2 25 33.2 25c3.8 0 6.8-4.4 8.6-10.6-.2 6.6-1.4 13.6-4 20.2-8-2.8-17.6-2.8-25.6 0-2.6-6.6-3.8-13.6-4-20.2z',
      'M10.9 20.8C14.4 18.9 18.4 18.1 22.65 18.15 21.3 22.3 19.4 25 16.8 25c-2.3 0-4.3-1.6-5.9-4.2z',
      'M39.1 20.8C35.6 18.9 31.6 18.1 27.35 18.15 28.7 22.3 30.6 25 33.2 25c2.3 0 4.3-1.6 5.9-4.2z',
      'M12.2 34.6c8-2.8 17.6-2.8 25.6 0-.4 2.6.4 5.4 2 8.2-9 3.4-20.6 3.4-29.6 0 1.6-2.8 2.4-5.6 2-8.2z',
    ],
    lines: ['M17.4 37.6c4.8-1.3 10.4-1.3 15.2 0', 'M17.8 41.4c4.6 1 9.8 1 14.4 0'],
  },
  // Dos lóbulos, el centro con bolita en vez de cruz, y banda curva.
  K: {
    body: [
      ball(25, 8.6, 3.2),
      'M25 11.8c3 1.2 4.8 3.4 4.8 6.2 0 3-2.2 7-4.8 11.4-2.6-4.4-4.8-8.4-4.8-11.4 0-2.8 1.8-5 4.8-6.2z',
      'M20.2 18c0 3 2.2 7 4.8 11.4V32c-4.4 0-8.4.7-12 2.2C8 32 5 28.8 5 24.6c0-4.6 3.8-8.4 8.6-8.4 2.6 0 4.8.6 6.6 1.8z',
      'M29.8 18c0 3-2.2 7-4.8 11.4V32c4.4 0 8.4.7 12 2.2 5-2.2 8-5.4 8-9.6 0-4.6-3.8-8.4-8.6-8.4-2.6 0-4.8.6-6.6 1.8z',
      'M13 34.2c7.4-2.9 16.6-2.9 24 0v8.6c-7 3.6-17 3.6-24 0z',
    ],
    lines: ['M17.4 37.4c4.8-1.4 10.4-1.4 15.2 0', 'M17.6 41.2c4.6 1 10.2 1 14.8 0'],
  },
};

const glassSvg = (body, ink, g, bodyAttrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" style="color-scheme:light only" fill-rule="evenodd" clip-rule="evenodd">` +
  `<defs>` +
  `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="10" y1="6" x2="40" y2="46"><stop stop-color="${g.top}" stop-opacity="${g.topA}"/><stop offset="1" stop-color="${g.bottom}" stop-opacity="${g.bottomA}"/></linearGradient>` +
  `<path id="i" d="${body}"/>` +
  `<clipPath id="c"><use href="#i" clip-rule="evenodd"/></clipPath>` +
  `<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1"/></filter>` +
  `</defs>` +
  `<use href="#i" fill="url(#g)"${bodyAttrs}/>` +
  `<g clip-path="url(#c)" fill="none" stroke-width="2.6"><g filter="url(#s)">` +
  `<use href="#i" stroke="${g.shade}" stroke-opacity="${g.shadeA}" transform="translate(-.7 -.7)"/>` +
  `<use href="#i" stroke="${g.light}" stroke-opacity="${g.lightA}" transform="translate(1 1)"/>` +
  `</g></g>${ink}</svg>\n`;

const writeBoth = (piece, ...args) => {
  for (const side of ['w', 'b']) {
    const [body, ink, attrs] = args;
    writeFileSync(new URL(`${side}${piece}.svg`, OUT), glassSvg(body, ink, GLASS[side], attrs));
  }
};

mkdirSync(OUT, { recursive: true });

for (const [piece, { body, lines = [] }] of Object.entries(DRAWN)) {
  writeBoth(
    piece,
    body.join(''),
    `<path d="${body.concat(lines).join('')}" fill="none" stroke="${INK}" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"/>`
  );
}

const source = readFileSync(new URL('merida/wN.svg', PIECES), 'utf8');
const paths = [...source.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map(m => m[1]);
if (paths.length !== 2) throw new Error(`wN.svg: esperaba borde e interior, hay ${paths.length} trazos`);
// El borde es la silueta menos el interior: si fuera maciza, taparía la casilla.
// El trazo negro de la máscara lo afina hasta el grosor de las demás piezas.
writeBoth(
  'N',
  paths[1],
  `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="50" height="50"><path fill="#fff" d="M0 0h50v50H0z"/><use href="#i" fill="#000" stroke="#000" stroke-width=".6"/></mask>` +
    `<path fill="${INK}" mask="url(#m)" d="${paths[0]}"/>`,
  ' stroke="url(#g)" stroke-width=".6"'
);
