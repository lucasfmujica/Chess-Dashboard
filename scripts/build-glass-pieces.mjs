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
  w: { top: '#ffffff', topA: 0.86, bottom: '#e4eaee', bottomA: 0.52, shade: '#14202c', shadeA: 0.5, light: '#ffffff', lightA: 0.85 },
  b: { top: '#4b5054', topA: 0.86, bottom: '#15191d', bottomA: 0.8, shade: '#000000', shadeA: 0.75, light: '#ffffff', lightA: 0.4 },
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
  // Almenas, fuste y zócalo de dos escalones.
  R: {
    body: [
      'M13.6 8h4.8v2.8h4V8h5.2v2.8h4V8h4.8v7.6l-2.8 3H16.4l-2.8-3z',
      'M16.4 18.6h17.2l1.2 19.2H15.2z',
      'M13.2 37.8h23.6l1.8 3.6H11.4z',
      'M9.8 41.4h30.4v4.2H9.8z',
    ],
  },
  // Bolita, mitra, cuello y pie en cinta; la cruz va calada en tinta.
  B: {
    body: [
      ball(25, 7.6, 3),
      'M25 10.6c5.6 3.6 9.8 8 9.8 13.2 0 3.6-1.8 6.2-4.4 8H19.6c-2.6-1.8-4.4-4.4-4.4-8 0-5.2 4.2-9.6 9.8-13.2z',
      'M19.6 31.8h10.8l3 5.8c-5 1.8-11.8 1.8-16.8 0z',
      'M25 43c1 2 3.8 2.8 7.6 2.6 3-.2 5.8-.4 9 .8l2-3.8c-2.6-1.2-5.8-1.6-10-1.4-3.6.2-6.4-.2-7.6-2.2h-2c-1.2 2-4 2.4-7.6 2.2-4.2-.2-7.4.2-10 1.4l2 3.8c3.2-1.2 6-1 9-.8 3.8.2 6.6-.6 7.6-2.6z',
    ],
    lines: ['M23.6 18h2.8v3.7h3.7v2.8h-3.7v3.7h-2.8v-3.7h-3.7v-2.8h3.7z', 'M19.6 34.4c3.4 1 7.4 1 10.8 0'],
  },
  // Tres puntas con bolita y banda curva.
  Q: {
    body: [
      ball(7.6, 12.8, 2.8),
      ball(25, 8.4, 2.8),
      ball(42.4, 12.8, 2.8),
      'M8.8 15.4c2.6 6 5.4 9 8.6 9 3.6 0 5.6-4.8 6.7-13.2h1.8c1.1 8.4 3.1 13.2 6.7 13.2 3.2 0 6-3 8.6-9l-4.4 18.4c-7.6-2.4-16-2.4-23.6 0z',
      'M13.2 33.8c7.6-2.4 16-2.4 23.6 0 .1 3.8.7 7 2 9.8-8.4 2.8-19.2 2.8-27.6 0 1.3-2.8 1.9-6 2-9.8z',
    ],
    lines: ['M17.6 37.4c4.8-1.2 10-1.2 14.8 0', 'M17.8 41.2c4.6.8 9.8.8 14.4 0'],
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
    `<path d="${body.concat(lines).join('')}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/>`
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
  `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="50" height="50"><path fill="#fff" d="M0 0h50v50H0z"/><use href="#i" fill="#000" stroke="#000" stroke-width=".4"/></mask>` +
    `<path fill="${INK}" mask="url(#m)" d="${paths[0]}"/>`,
  ' stroke="url(#g)" stroke-width=".4"'
);
