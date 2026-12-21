# Obsidian Reader

Offline-Leser für Obsidian-Vaults als **eine einzige HTML-Datei** – läuft per Doppelklick in Microsoft Edge, ohne Installation, ohne Netzwerk.

## Nutzung
1. `obsidian-reader.html` herunterladen (GitHub → Releases oder `npm run build` → `dist/`).
2. Datei in Edge öffnen → **Vault-Ordner öffnen** → Ordner wählen.
3. Falls die Ordnerauswahl per Firmen-Richtlinie gesperrt ist: **Kompatibilitätsmodus** (liest den Ordner einmalig ein).

**Kürzel:** Strg+Klick/Mittelklick neuer Tab · Alt+1–9 Tab wechseln · Alt+W Tab schließen · Strg+O/Strg+K Schnellwechsler · Strg+Umschalt+F Suche · Strg+G Graph · Alt+←/→ Zurück/Vor

**Suche:** `wort1 wort2`, `"phrase"`, `-ausschluss`, `tag:#x` / `#x`, `path:ordner`, `file:name` – Umlaute egal, Tippfehler werden toleriert.

## Varianten
- `obsidian-reader.html` (~3,4 MB): alles inkl. Mermaid-Diagrammen
- `obsidian-reader-lite.html` (~0,8 MB): ohne Mermaid, startet schneller

## Funktionen
Wikilinks inkl. Alias/Überschrift, Embeds (Bilder mit Größe, PDF, Audio/Video, Notiz-Transklusion inkl. Abschnitt), Callouts (einklappbar), Tags, Frontmatter-Eigenschaften, Highlights, Kommentare, Tabellen, Aufgaben, Gliederung, Rückverweise, lokaler + globaler Graph, Tabs, Lesezeichen aus Obsidian, Formeln (KaTeX), Mermaid, Fußnoten, Block-Referenzen, Sortierung, Dark/Light.

## Datenschutz & Sicherheit
- Content-Security-Policy: `default-src 'none'`, Skript nur per SHA-256-Hash, `connect-src 'none'` (außer optionaler Update-URL).
- Notiz-HTML wird mit DOMPurify bereinigt; externe Bilder (Tracking) werden nicht geladen.
- Nur-Lesen-Zugriff. Keine Notizinhalte in localStorage/IndexedDB (gespeichert werden nur Theme, letzte Notiz, Ordner-Handle).

## Updates
- **Archiv:** Tag `vX.Y.Z` pushen → GitHub Action baut und hängt `obsidian-reader.html` + `version.json` (mit SHA-256) an das Release.
- **Update-Prüfung in der App (optional):** Repo-Variablen `UPDATE_URL` (z. B. `https://obsidian-reader.pages.dev/version.json`) und `DOWNLOAD_URL` setzen sowie Secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` → die Action veröffentlicht auf Cloudflare Pages; die App prüft nur auf Knopfdruck (ⓘ → „Nach Updates suchen“). Kein Token in der App.

## Entwicklung
```
npm install
npm run build      # → dist/obsidian-reader.html
npm test           # Build + Playwright-Smoke-Test mit test/sample-vault (benötigt playwright)
```
Struktur: `src/index.html` (Gerüst), `src/styles.css`, `src/js/*` (util, vault, markdown, search, graph, app), `scripts/build.mjs` (inlined alles, berechnet CSP-Hash). Anforderungen: [docs/PRD.md](docs/PRD.md), Recherche: [docs/RESEARCH.md](docs/RESEARCH.md).
