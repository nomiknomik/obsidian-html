# Obsidian Reader

Offline-Leser für Obsidian-Vaults als **eine einzige HTML-Datei** (ca. 3,5 MB) – läuft per Doppelklick in Microsoft Edge, ohne Installation, ohne Netzwerk.

## Nutzung
**Als App (empfohlen):** https://nomiknomik.github.io/obsidian-html/ in Edge öffnen → in der Adressleiste „App installieren“ (bzw. Menü … → Apps → Diese Website als App installieren). Danach startet der Reader wie ein Programm, funktioniert auch offline und meldet neue Versionen (Suche beim Start höchstens einmal am Tag).

**Als Datei:** `obsidian-reader.html` aus GitHub → Releases herunterladen und per Doppelklick öffnen (sucht beim Start ebenfalls höchstens einmal am Tag nach neuen Versionen).

Dann **Vault-Ordner öffnen** → Ordner wählen. Falls die Ordnerauswahl per Firmen-Richtlinie gesperrt ist: **Kompatibilitätsmodus**.

**Wichtig:** Der Vault wird nur lokal im Browser gelesen – auch in der Online-Version wird nichts hochgeladen. Die Seite darf technisch (CSP) nur mit ihrer eigenen Adresse sprechen und lädt dort nur `version.json`. Wo was liegt, zeigt der Link **Wo liegen meine Daten?** (Startseite und unten rechts).

**Kürzel:** Strg+Klick/Mittelklick neuer Tab · Alt+1–9 Tab wechseln · Alt+W Tab schließen · Strg+O/Strg+K Schnellwechsler · Strg+Umschalt+F Suche · Strg+G Graph · Alt+←/→ Zurück/Vor

**Suche (wie Obsidian):** `wort1 wort2`, `a OR b`, `-ausschluss`, `"phrase"`, `(gruppen)`, `/regex/`, `file:` `path:` `content:` `tag:`/`#tag` `line:` `block:` `section:` `task:` `task-todo:` `task-done:` `match-case:` `ignore-case:`, `[eigenschaft]`, `[eigenschaft:wert]` – Umlaute egal; findet exakt nichts, werden Tippfehler toleriert.

## Funktionen
Wikilinks inkl. Alias/Überschrift, Embeds (Bilder mit Größe, PDF, Audio/Video, Notiz-Transklusion inkl. Abschnitt), Callouts (einklappbar), Tags, Frontmatter-Eigenschaften, Highlights, Kommentare, Tabellen, Aufgaben, Gliederung, Rückverweise, lokaler + globaler Graph, Tabs, Lesezeichen aus Obsidian, Formeln (KaTeX), Mermaid-Diagramme (hell/dunkel passend, offline), Fußnoten, Block-Referenzen, Sortierung, Dark/Light.

## Datenschutz & Sicherheit
- Content-Security-Policy: `default-src 'none'`, Skript nur per SHA-256-Hash (kein `unsafe-eval`), `connect-src 'self'` + Update-Host (nur `version.json`).
- Notiz-HTML wird mit DOMPurify bereinigt; externe Bilder (Tracking) werden nicht geladen.
- Mermaid läuft erst beim ersten Diagramm, mit `securityLevel: strict`; Links und externe Verweise werden aus Diagrammen entfernt.
- Nur-Lesen-Zugriff. Keine Notizinhalte in localStorage/IndexedDB (localStorage: Design, Sortierung von Dateibaum und Suche, Schnellstart-Schalter, je Vault zuletzt geöffnete Notiz und offene Tabs als Pfade, Zeitpunkt der letzten erfolgreichen Update-Suche (`lastUpdateCheck`), Diagnose-Log (`diag`: nur Zahlen, Zeiten, Fehlerarten); IndexedDB: Ordner-Handle) – außer du schaltest **Schnellstart** ein: dann liegen Notiztexte, Dateiliste und Lesezeichen unverschlüsselt in IndexedDB auf diesem Gerät. Der Vault erscheint beim Öffnen sofort daraus und wird danach im Hintergrund abgeglichen; nur geänderte Notizen (Datum/Größe) werden neu gelesen. Ausschalten löscht den Zwischenspeicher. „Neu einlesen“ liest immer nur Geändertes.
- Beim Start werden nur Notizen gelesen; aus `.obsidian` nur `app.json` (Anhangsordner), `bookmarks.json` und `starred.json`. Anhänge werden erst beim Anzeigen gelesen; ein in Obsidian fest eingestellter Anhangsordner wird erst nach der ersten Anzeige durchsucht (nicht im Kompatibilitätsmodus, dort listet der Browser alles selbst auf).

## Updates
- Jeder Push auf `main` baut und veröffentlicht automatisch auf GitHub Pages (`.github/workflows/pages.yml`).
- Beim Start sucht die App höchstens einmal pro Kalendertag nach einer neuen Version (`version.json`); nur eine erfolgreiche Suche zählt. Ohne Neuigkeit erscheint nichts. Der Browser prüft den Service Worker beim Laden zusätzlich selbst.
- Installierte App: installiert eine neue Version im Hintergrund (Service Worker); ist schon ein Vault offen, erscheint nur ein Hinweis, und die neue Version wird beim nächsten Start aktiv.
- HTML-Datei: verlinkt die neue Version. Der Link öffnet sie im Browser; dort mit Strg+S als „Webseite, nur HTML“ speichern.
- Klick auf die Versionsnummer unten rechts (oder „Nach Updates suchen“): sucht sofort. Die installierte App installiert eine neue Version und startet ohne weiteren Klick neu; offene Tabs bleiben, der Vault muss ggf. erneut geöffnet werden. Die HTML-Datei zeigt einen Link zum Öffnen der neuen Version. „Über & Updates“ öffnet das Info-Symbol.
- Archiv: Tag `vX.Y.Z` pushen → Release mit `obsidian-reader.html` + `version.json` (SHA-256).

## Entwicklung
```
npm install
npm run build      # → dist/obsidian-reader.html
npm test           # Build + Smoke-Test (Playwright; einmalig: npx playwright install chromium)
```
Struktur: `src/index.html` (Gerüst), `src/styles.css`, `src/js/*` (util, vault, markdown, search, graph, app), `scripts/build.mjs` (inlined alles, berechnet CSP-Hash). Anforderungen: [docs/PRD.md](docs/PRD.md), Recherche: [docs/RESEARCH.md](docs/RESEARCH.md).
