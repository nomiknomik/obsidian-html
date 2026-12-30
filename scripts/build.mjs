// Baut dist/obsidian-reader.html (eine Datei, alles inline) + dist/version.json
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const r = p => fs.readFileSync(path.join(root, p), 'utf8');
const pkg = JSON.parse(r('package.json'));
const updateUrl = process.env.UPDATE_URL || pkg.config?.updateUrl || '';
const downloadUrl = process.env.DOWNLOAD_URL || pkg.config?.downloadUrl || '';
const date = new Date().toISOString().slice(0, 10);

const build = { version: pkg.version, date, updateUrl };
const parts = [
  `const OR_BUILD = ${JSON.stringify(build)};`,
  r('node_modules/dompurify/dist/purify.min.js'),
  r('node_modules/marked/lib/marked.umd.js'),
  r('node_modules/marked-footnote/dist/index.umd.js'),
  r('node_modules/katex/dist/katex.min.js'),
  ...fs.readdirSync(path.join(root, 'src/js')).sort().map(f => r('src/js/' + f))
];
// KaTeX-CSS mit eingebetteten woff2-Schriften (keine externen Dateien)
function katexCss() {
  return r('node_modules/katex/dist/katex.min.css')
    .replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("[^"]+"\)/g, '')
    .replace(/url\(fonts\/([^)]+\.woff2)\)/g, (_, f) =>
      `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, 'node_modules/katex/dist/fonts', f)).toString('base64')})`);
}

{
  const out = 'obsidian-reader.html';
  const js = parts
    .join('\n;\n').replace(/<\/script/gi, '<\\/script').replace(/\/\/# sourceMappingURL=.*$/gm, '');
  // Mermaid als eigener, zunächst inaktiver Block (Ausführung erst beim ersten Diagramm, siehe 03b-mermaid.js)
  const mermaid = r('node_modules/mermaid/dist/mermaid.min.js').replace(/\/\/# sourceMappingURL=.*$/gm, '').replace(/\r\n?/g, '\n');
  if (/<\/script|<!--/i.test(mermaid)) throw new Error('Mermaid lässt sich nicht unverändert in ein <script> einbetten');
  const cspHash = s => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
  const connect = "'self'" + (updateUrl ? ' ' + new URL(updateUrl).origin : '');
  const csp = [
    "default-src 'none'", `script-src ${cspHash(js)} ${cspHash(mermaid)}`, "style-src 'unsafe-inline'",
    "img-src 'self' blob: data:", 'media-src blob:', 'frame-src blob:', 'object-src blob:', 'font-src data:',
    "worker-src 'self'", "manifest-src 'self'",
    `connect-src ${connect}`, "form-action 'none'", "base-uri 'none'"
  ].join('; ');
  const html = r('src/index.html')
    .replace('{{CSP}}', csp)
    .replaceAll('{{LOGO}}', 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'src/pwa/logo-64.png')).toString('base64'))
    .replace('{{CSS}}', () => katexCss() + '\n' + r('src/styles.css'))
    .replace('{{JS}}', () => js)
    .replace('{{MERMAID}}', () => mermaid);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', out), html);
  // PWA-Dateien für die Online-Version (GitHub Pages): index.html, Manifest, Icons, Service Worker
  fs.writeFileSync(path.join(root, 'dist/index.html'), html);
  const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'];
  for (const f of icons) fs.copyFileSync(path.join(root, 'src/pwa', f), path.join(root, 'dist', f));
  // Icon-URLs mit Inhalts-Hash versehen: geändertes Symbol = neue URL → Edge aktualisiert die installierte App selbst
  const iconHash = crypto.createHash('sha256').update(Buffer.concat(icons.map(f => fs.readFileSync(path.join(root, 'src/pwa', f))))).digest('hex').slice(0, 8);
  const manifest = JSON.parse(r('src/pwa/manifest.webmanifest'));
  for (const i of manifest.icons) i.src += '?v=' + iconHash;
  fs.writeFileSync(path.join(root, 'dist/manifest.webmanifest'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(root, 'dist/sw.js'), r('src/pwa/sw.js').replace('__VERSION__', pkg.version + '-' + crypto.createHash('sha256').update(html).digest('hex').slice(0, 8)));
  const sha256 = crypto.createHash('sha256').update(html).digest('hex');
  fs.writeFileSync(path.join(root, 'dist/version.json'), JSON.stringify({ version: pkg.version, date, sha256, download: downloadUrl || out }, null, 2));
  console.log(`dist/${out}  v${pkg.version}  ${(html.length / 1024).toFixed(0)} kB  sha256 ${sha256.slice(0, 16)}…`);
}
