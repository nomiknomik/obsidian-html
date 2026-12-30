// Design-Regel (docs/DESIGN.md): bunte Farben nur als Token; Schwarz/Weiß/Grau sind frei
import fs from 'node:fs';
import path from 'node:path';
import { check, root } from '../lib.mjs';

const chromatic = hex => {
  const h = hex.length < 6 ? [...hex].map(c => c + c).join('') : hex;
  return !(h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6));
};

export default async function () {
  const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[\w-]+\s*:[^;}]*/g, ''); // Token-Definitionen
  const found = [...css.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g)].filter(m => chromatic(m[1].toLowerCase())).map(m => m[0]);
  check('Keine festen Farben außerhalb der Tokens: ' + (found.join(', ') || 'keine'), found.length === 0);
}
