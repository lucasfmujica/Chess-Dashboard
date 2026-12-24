// Genera las piezas «Cristal» (src/assets/pieces/cristal) a partir de Merida.
//
//   node scripts/build-glass-pieces.mjs
//
// Usa el contorno de Merida (GPLv2+, ya en el repo) y cambia el relleno: tinta
// opaca en el borde y, adentro, un vidrio translúcido con brillo y sombra, así
// cada pieza toma el color de su casilla. El peón es un dibujo propio, con
// collar y base de dos discos: el de Merida es una silueta lisa. Los dos bandos salen del dibujo de
// las blancas, porque las negras de Merida son una silueta maciza sin interior.
// Las piezas «Glass» de Chess.com son de ellos: acá no hay nada copiado.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const PIECES = new URL('../src/assets/pieces/', import.meta.url);
const OUT = new URL('cristal/', PIECES);

const GLASS = {
  w: { top: '#ffffff', topA: 0.86, bottom: '#e4eaee', bottomA: 0.52, shade: '#14202c', shadeA: 0.5, light: '#ffffff', lightA: 0.85 },
  b: { top: '#4b5054', topA: 0.86, bottom: '#15191d', bottomA: 0.8, shade: '#000000', shadeA: 0.75, light: '#ffffff', lightA: 0.4 },
};

const INK = '#0d0f11';

// Cabeza, collar, cuerpo y los dos discos de la base.
const PAWN = [
  'M25 7.8a5 5 0 1 1 0 10a5 5 0 1 1 0-10z',
  'M18.9 17.8h12.2a1.5 1.5 0 0 1 0 3H18.9a1.5 1.5 0 0 1 0-3z',
  'M21.6 20.8h6.8c.3 7.4 2.6 11.9 7.6 15.6H14c5-3.7 7.3-8.2 7.6-15.6z',
  'M13.6 36.4h22.8a2.2 2.2 0 0 1 0 4.4H13.6a2.2 2.2 0 0 1 0-4.4z',
  'M12.4 40.8h25.2a2.4 2.4 0 0 1 0 4.8H12.4a2.4 2.4 0 0 1 0-4.8z',
].join('');

const glassSvg = (outline, body, g) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" style="color-scheme:light only" fill-rule="evenodd" clip-rule="evenodd">` +
  `<defs>` +
  `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${g.top}" stop-opacity="${g.topA}"/><stop offset="1" stop-color="${g.bottom}" stop-opacity="${g.bottomA}"/></linearGradient>` +
  `<path id="i" d="${body}"/>` +
  `<clipPath id="c"><use href="#i" clip-rule="evenodd"/></clipPath>` +
  // El borde es la silueta menos el interior: si fuera maciza, taparía la casilla.
  (outline
    ? `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="50" height="50"><path fill="#fff" d="M0 0h50v50H0z"/><use href="#i" fill="#000"/></mask>`
    : '') +
  `<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1"/></filter>` +
  `</defs>` +
  `<use href="#i" fill="url(#g)"/>` +
  `<g clip-path="url(#c)" fill="none" stroke-width="2.6"><g filter="url(#s)">` +
  `<use href="#i" stroke="${g.shade}" stroke-opacity="${g.shadeA}" transform="translate(-.7 -.7)"/>` +
  `<use href="#i" stroke="${g.light}" stroke-opacity="${g.lightA}" transform="translate(1 1)"/>` +
  `</g></g>` +
  (outline
    ? `<path fill="${INK}" mask="url(#m)" d="${outline}"/>`
    : `<use href="#i" fill="none" stroke="${INK}" stroke-width="1.6"/>`) +
  `</svg>\n`;

mkdirSync(OUT, { recursive: true });
const writeBoth = (piece, outline, body) => {
  for (const side of ['w', 'b']) {
    writeFileSync(new URL(`${side}${piece}.svg`, OUT), glassSvg(outline, body, GLASS[side]));
  }
};

writeBoth('P', null, PAWN);
for (const piece of 'NBRQK') {
  const source = readFileSync(new URL(`merida/w${piece}.svg`, PIECES), 'utf8');
  const paths = [...source.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map(m => m[1]);
  if (paths.length !== 2) throw new Error(`w${piece}.svg: esperaba borde e interior, hay ${paths.length} trazos`);
  writeBoth(piece, paths[0], paths[1]);
}
