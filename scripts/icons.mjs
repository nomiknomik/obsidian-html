// Rendert PNG-Icons aus src/pwa/icon.svg (einmalig nach Logo-Änderung ausführen; braucht playwright)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src/pwa');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
// maskable: Hintergrund vollflächig, Motiv auf 80 % in die sichere Zone
const maskable = svg
  .replace(/<rect id="bg"[^>]*\/>/, '<rect x="0" y="0" width="512" height="512" fill="url(#bgGrad)"/>')
  .replace('<g id="motif">', '<g id="motif" transform="translate(256 256) scale(0.8) translate(-256 -256)">');
const browser = await chromium.launch();
const page = await browser.newPage();
const render = async (src, size, file, transparent) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${src}`);
  await page.screenshot({ path: path.join(dir, file), omitBackground: transparent });
};
for (const n of [192, 512]) {
  await render(svg, n, `icon-${n}.png`, true);
  await render(maskable, n, `icon-maskable-${n}.png`, false);
}
await browser.close();
console.log('Icons erzeugt in', dir);
