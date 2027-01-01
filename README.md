# Obsidian Reader

Offline-Leser für Obsidian-Vaults als **eine einzige HTML-Datei** (ca. 3,5 MB) – läuft per Doppelklick in Microsoft Edge, ohne Installation, ohne Netzwerk.

## Nutzung
**Als App (empfohlen):** https://nomiknomik.github.io/obsidian-html/ in Edge öffnen → in der Adressleiste „App installieren“ (bzw. Menü … → Apps → Diese Website als App installieren). Danach startet der Reader wie ein Programm, funktioniert auch offline und meldet neue Versionen (Suche beim Start höchstens einmal am Tag).

**Als Datei:** `obsidian-reader.html` aus GitHub → Releases herunterladen und per Doppelklick öffnen (sucht beim Start ebenfalls höchstens einmal am Tag nach neuen Versionen).

Dann **Vault-Ordner öffnen** → Ordner wählen. Falls die Ordnerauswahl per Firmen-Richtlinie gesperrt ist: **Kompatibilitätsmodus**.

**Wichtig:** Der Vault wird nur lokal im Browser gelesen – auch in der Online-Version wird nichts hochgeladen. Die Seite darf technisch (CSP) nur mit ihrer eigenen Adresse sprechen und lädt dort nur `version.json`. Wo was liegt, zeigt der Link **Wo liegen meine Daten?** (Startseite und unten rechts). Dort erklärt **Alte unverschlüsselte Daten**, wo Reste früherer Versionen liegen können und wie man sie löscht.

**Kürzel:** Strg+Klick/Mittelklick neuer Tab · Alt+1–9 Tab wechseln · Alt+W Tab schließen · Strg+O/Strg+K Schnellwechsler · Strg+Umschalt+F Suche · Strg+G Graph · Alt+←/→ Zurück/Vor

**Suche (wie Obsidian):** `wort1 wort2`, `a OR b`, `-ausschluss`, `"phrase"`, `(gruppen)`, `/regex/`, `file:` `path:` `content:` `tag:`/`#tag` `line:` `block:` `section:` `task:` `task-todo:` `task-done:` `match-case:` `ignore-case:`, `[eigenschaft]`, `[eigenschaft:wert]` – Umlaute egal; findet exakt nichts, werden Tippfehler toleriert.

## Funktionen
Wikilinks inkl. Alias/Überschrift, Embeds (Bilder mit Größe, PDF, Audio/Video, Notiz-Transklusion inkl. Abschnitt), Callouts (einklappbar), Tags, Frontmatter-Eigenschaften, Highlights, Kommentare, Tabellen, Aufgaben, Gliederung, Rückverweise, lokaler + globaler Graph, Tabs, Lesezeichen aus Obsidian, Formeln (KaTeX), Mermaid-Diagramme (hell/dunkel passend, offline), Fußnoten, Block-Referenzen, Sortierung (Name, Erstellt, Geändert, Größe; „Erstellt“ nimmt die Property `created` der Notiz, ohne sie und bei Anhängen ans Ende), Dark/Light.

## Datenschutz & Sicherheit
- Content-Security-Policy: `default-src 'none'`, Skript nur per SHA-256-Hash (kein `unsafe-eval`), `connect-src 'self'` + Update-Host (nur `version.json`).
- Notiz-HTML wird mit DOMPurify bereinigt; externe Bilder (Tracking) werden nicht geladen.
- Mermaid läuft erst beim ersten Diagramm, mit `securityLevel: strict`; Links und externe Verweise werden aus Diagrammen entfernt.
- Nur-Lesen-Zugriff auf den Vault. Einzige Ausnahme: Design und Sortierung werden in die Schlüsseldatei geschrieben (Schreibrecht nur für diese Datei, der Browser fragt nach).
- Beim Start öffnet sich der zuletzt geöffnete Vault ohne Klick (direkter Ordnerzugriff). Verlangt der Browser die Freigabe neu, genügt ein Klick; mit „Bei jedem Besuch zulassen“ entfällt er künftig. Ein anderer Vault lässt sich über das Ordner-Symbol links öffnen.
- Alles, was die App über den Inhalt eines Vaults auf dem Gerät speichert, ist mit AES-256-GCM verschlüsselt: Schnellstart (Notiztexte, Dateiliste, Lesezeichen), offene Tabs, zuletzt geöffnete Notiz. In der Adresse und damit im Browser-Verlauf steht nur eine Nummer.
- Unverschlüsselt bleiben (im Browser und, für Design, Sortierung und Namen aufgeklappter Ordner, in der Schlüsseldatei; im Browser liegen die Ordnernamen nur verschlüsselt): Start-Zähler, Pfad aus der Verknüpfung (nur für die Sitzung), Design, Sortierung von Dateibaum und Suche, Zeitpunkt der letzten erfolgreichen Update-Suche (`lastUpdateCheck`), Diagnose-Log (`diag`: nur Zahlen, Zeiten, Fehlerarten) sowie der Merker für den Ordner samt Vault-Name, je geöffnetem Vault ein Ordner-Verweis (unterscheidet gleichnamige Ordner) und der Vault-Name in den Eintragsnamen.
- **Schnellstart** ist immer an (mit Schlüsseldatei): Der Vault erscheint beim Öffnen sofort aus dem Speicher und wird danach im Hintergrund abgeglichen; nur geänderte Notizen (Datum/Größe) werden neu gelesen. „Neu einlesen“ liest immer nur Geändertes.
- **Abgleich bei offener App:** beim Zurückkehren zum Fenster und sonst alle 5 Minuten. Gelöschtes verschwindet aus Anzeige, Tabs, Baum und Suche (nicht im Kompatibilitätsmodus; dort „Neu einlesen“).

- Beim Start werden nur Notizen gelesen; aus `.obsidian` nur `app.json` (Anhangsordner), `bookmarks.json`, `starred.json` und die Schlüsseldatei. Anhänge werden erst beim Anzeigen gelesen; ein in Obsidian fest eingestellter Anhangsordner wird erst nach der ersten Anzeige durchsucht (nicht im Kompatibilitätsmodus, dort listet der Browser alles selbst auf).

### Schlüsseldatei
Der Schlüssel ist die Datei `obsidian-reader-schluessel.txt` im Ordner `.obsidian` des Vaults (bis 1.12 im Wurzelordner; eine dort liegende Datei gilt weiter und kann nach `.obsidian` verschoben werden). Lege den Vault dafür an einen Ort, den nur du lesen kannst (z. B. persönliches Netzlaufwerk). Anlegen: Vault öffnen → **Schlüsseldatei anlegen** → im vorgeschlagenen Ordner `.obsidian` speichern. Im Kompatibilitätsmodus wird die Datei heruntergeladen und muss in den Ordner `.obsidian` des Vaults verschoben werden. Eine vorhandene Datei wird nie ersetzt. Ohne sie liest die App den Vault normal, speichert aber nichts über den Inhalt. Wird sie gelöscht oder ausgetauscht, wird der alte Speicher verworfen.

**Einstellungen auf allen Rechnern:** Mit direktem Ordnerzugriff stehen Design, Sortierung (Dateibaum, Suche) und die aufgeklappten Ordner als zweite Zeile in der Schlüsseldatei. Beim Öffnen des Vaults gelten die Werte aus der Datei; gespeichert wird bei jeder Änderung. Der Browser fragt dafür nach Schreibzugriff auf diese Datei. Im Kompatibilitätsmodus werden sie nur gelesen.

**Weniger Klicks, wenn der Browser den Ordner vergisst:** In der Desktop-Verknüpfung an die Adresse `#vault=` und den Ordnerpfad anhängen, z. B. `https://nomiknomik.github.io/obsidian-html/#vault=H:\\Obsidian\\Arbeit`. Beim Klick auf **Vault-Ordner öffnen** liegt der Pfad dann in der Zwischenablage (Strg+V, Enter). Der Pfad geht nicht an den Server, steht aber im Browser-Verlauf.

Nicht geschützt ist gegen Personen, die mit deinem Windows-Konto arbeiten oder den Vault-Ordner lesen können, gegen Schadsoftware, Arbeitsspeicher und Auslagerungsdatei.

Beim Update von 1.10 oder älter löscht die App alte Klartext-Einträge beim Start. Reste in den Edge-Dateien einmalig entfernen: Anleitung im Dialog **Wo liegen meine Daten?** → **Alte unverschlüsselte Daten**.

## Updates
- Jeder Push auf `main` baut und veröffentlicht automatisch auf GitHub Pages (`.github/workflows/pages.yml`).
- Beim Start sucht die App höchstens einmal pro Kalendertag nach einer neuen Version (`version.json`); nur eine erfolgreiche Suche zählt. Ohne Neuigkeit erscheint nichts. Der Browser prüft den Service Worker beim Laden zusätzlich selbst.
- Installierte App: installiert eine neue Version im Hintergrund (Service Worker); ist schon ein Vault offen, erscheint nur ein Hinweis, und die neue Version wird beim nächsten Start aktiv.
- HTML-Datei: verlinkt die neue Version. Der Link öffnet sie im Browser; dort mit Strg+S als „Webseite, nur HTML“ speichern.
- Klick auf die Versionsnummer unten rechts (oder „Nach Updates suchen“): sucht sofort. Die installierte App installiert eine neue Version und startet ohne weiteren Klick neu; offene Tabs bleiben (nur mit Schlüsseldatei). Der zuletzt geöffnete Vault öffnet sich beim Start selbst; verlangt der Browser die Freigabe neu, genügt ein Klick. Die HTML-Datei zeigt einen Link zum Öffnen der neuen Version. „Über & Updates“ öffnet das Info-Symbol.
- Archiv: Tag `vX.Y.Z` pushen → Release mit `obsidian-reader.html` + `version.json` (SHA-256).

## Entwicklung
```
npm install
npm run build      # → dist/obsidian-reader.html
npm test           # Build + Smoke-Test (Playwright; einmalig: npx playwright install chromium)
```
Struktur: `src/index.html` (Gerüst), `src/styles.css`, `src/js/*` (util, vault, markdown, search, graph, app), `scripts/build.mjs` (inlined alles, berechnet CSP-Hash). Anforderungen: [docs/PRD.md](docs/PRD.md), Recherche: [docs/RESEARCH.md](docs/RESEARCH.md).
