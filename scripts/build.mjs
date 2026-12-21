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
  '/*MERMAID*/',
  ...fs.readdirSync(path.join(root, 'src/js')).sort().map(f => r('src/js/' + f))
];
// KaTeX-CSS mit eingebetteten woff2-Schriften (keine externen Dateien)
function katexCss() {
  return r('node_modules/katex/dist/katex.min.css')
    .replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("[^"]+"\)/g, '')
    .replace(/url\(fonts\/([^)]+\.woff2)\)/g, (_, f) =>
      `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, 'node_modules/katex/dist/fonts', f)).toString('base64')})`);
}

for (const lite of [false, true]) {
  const out = lite ? 'obsidian-reader-lite.html' : 'obsidian-reader.html';
  const js = parts.map(p => p === '/*MERMAID*/' ? (lite ? '' : r('node_modules/mermaid/dist/mermaid.min.js')) : p)
    .join('\n;\n').replace(/<\/script/gi, '<\\/script').replace(/\/\/# sourceMappingURL=.*$/gm, '');
  const hash = crypto.createHash('sha256').update(js, 'utf8').digest('base64');
  const connect = updateUrl ? new URL(updateUrl).origin : "'none'";
  const csp = [
    "default-src 'none'", `script-src 'sha256-${hash}'`, "style-src 'unsafe-inline'",
    'img-src blob: data:', 'media-src blob:', 'frame-src blob:', 'object-src blob:', 'font-src data:',
    `connect-src ${connect}`, "form-action 'none'", "base-uri 'none'"
  ].join('; ');
  const html = r('src/index.html')
    .replace('{{CSP}}', csp)
    .replace('{{CSS}}', () => katexCss() + '\n' + r('src/styles.css'))
    .replace('{{JS}}', () => js);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', out), html);
  const sha256 = crypto.createHash('sha256').update(html).digest('hex');
  if (!lite) fs.writeFileSync(path.join(root, 'dist/version.json'), JSON.stringify({ version: pkg.version, date, sha256, download: downloadUrl || out }, null, 2));
  console.log(`dist/${out}  v${pkg.version}  ${(html.length / 1024).toFixed(0)} kB  sha256 ${sha256.slice(0, 16)}…`);
}
