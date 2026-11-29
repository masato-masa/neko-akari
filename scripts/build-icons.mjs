// アプリアイコン: よるの盤に、ともったねこ 3×3。  node --experimental-strip-types scripts/build-icons.mjs
import { createRequire } from 'node:module';
import { catStatic } from '../src/ui/art.ts';
const sharp = createRequire(import.meta.url)('sharp');

const ON = catStatic('#f5a54f', '#ffe6b8', '#f58f8f', '#d9822b', true);
const OFF = catStatic('#7c6270', '#8d7683', '#6a5160', '#66505e', false);
const inner = (s) => s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const LIT = new Set([1, 3, 4, 5, 7]); // じゅうじ
const svg = (size) => {
  let cells = '';
  for (let i = 0; i < 9; i++) {
    const x = 14 + (i % 3) * 24;
    const y = 14 + Math.floor(i / 3) * 24;
    const lit = LIT.has(i);
    cells += `<g transform="translate(${x} ${y})"><rect x="1" y="1" width="22" height="22" rx="5" fill="${lit ? '#fff1cf' : '#3a3459'}"/><g transform="translate(1.2 1.2) scale(0.21)">${inner(lit ? ON : OFF)}</g></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f6f5ef"/>` +
    `<rect x="8" y="8" width="84" height="84" rx="14" fill="#4b4470"/>${cells}</svg>`;
};
for (const [size, name] of [[192, 'icon-192.png'], [512, 'icon-512.png'], [180, 'apple-touch-icon.png'], [64, 'favicon.png']]) {
  await sharp(Buffer.from(svg(size))).png({ compressionLevel: 9 }).toFile(`public/${name}`);
}
console.log('icons done');
