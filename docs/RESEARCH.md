# Research-Notizen (V1)

## R1 Ordnerzugriff im Browser
- **File System Access API** (`showDirectoryPicker`) ist in Chromium/Edge verfügbar und erlaubt Lese-Zugriff auf einen ganzen Ordner; Handles lassen sich in IndexedDB speichern und später per `requestPermission` reaktivieren. Quelle: [developer.chrome.com – File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access), [MDN File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API).
- Firmen können die API per Edge-Policy sperren (`FileSystemReadAskForUrls`, `FileSystemReadBlockedForUrls`). Quelle: [Microsoft Learn – Edge Policies](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies). → **Entscheidung:** Fallback `<input type=file webkitdirectory>` (liest Ordner einmalig, ohne Handle).
- file://-Seiten teilen sich in Chromium einen Origin; Edge kann file://-Zugriffe einschränken. Quelle: [textslashplain – Restrictions on File URLs](https://textslashplain.com/2019/10/09/navigating-to-file-urls/). → **Entscheidung:** keine Notizinhalte in localStorage/IndexedDB ablegen.

## R2 Sicherheit
- Notizen können rohes HTML enthalten → XSS-Risiko. **DOMPurify** (Industriestandard) sanitisiert, zusätzlich CSP mit Script-Hash (kein `unsafe-inline` für Skripte), `connect-src 'none'`, `img-src blob: data:` (externe Bilder = Tracking-Pixel werden blockiert).
- SVG wird nur via `<img>` angezeigt (Skripte laufen dort nicht); HTML-Dateien aus dem Vault werden nie gerendert.

## R3 Markdown
- **marked** (GFM, erweiterbar über Tokenizer-Extensions) für Wikilinks/Embeds/Highlights/Kommentare; Callouts und Tags per DOM-Nachbearbeitung. Bundle ~40 kB.

## R4 Updates – Optionen
| Option | Pro | Contra |
|---|---|---|
| A GitHub Releases (manuell laden) | einfach, Versionierung, Changelog | privates Repo → Login nötig |
| B GitHub API + Token in App | automatisch | Token im Arbeitsbrowser = Risiko → **verworfen** |
| C Cloudflare Pages: `version.json` + HTML öffentlich | Prüfung per Klick, kein Token, App-Code enthält keine Daten | Code öffentlich (unkritisch) |
**Entscheidung:** C für Versionsprüfung (Build-Variable `UPDATE_URL`, nur dieser Host in `connect-src`), A als Archiv. Integrität: SHA-256 der HTML-Datei steht in `version.json` und in der App.

## R5 Graph
- Eigene Force-Simulation auf Canvas (~200 Zeilen) statt d3 → keine Abhängigkeit, ausreichend für lokale Graphen.

## R6 Installierbare App (V1.3, 2026-12-21)
- Edge installiert nur Websites über http(s) als App, nicht `file://`-Seiten → Hosting nötig. Anforderungen: Web-App-Manifest mit Name, Icons 192/512, `start_url`, `display`; Service Worker für Offline-Nutzung. Quelle: [Microsoft Learn – PWA in Edge](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/), [web.dev – Install criteria](https://web.dev/articles/install-criteria).
- **Entscheidung:** Repo öffentlich + GitHub Pages (kostenlos, Deploy per Action bei Push auf `main`). Cloudflare Pages bleibt Alternative.
- Datenschutz bleibt gewahrt: Vault wird per File System Access API lokal gelesen; der Service Worker cacht nur App-Dateien; CSP `connect-src 'self'`. GitHub sieht beim Aufruf IP-Adresse/User-Agent (Server-Logs), aber keine Vault-Inhalte.
- Update-Fluss: neuer Build → geänderter `sw.js` (Cache-Name mit Hash) → Browser lädt neue Version im Hintergrund → Hinweis „Jetzt aktualisieren“.
