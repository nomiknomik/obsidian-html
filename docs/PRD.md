# PRD – Obsidian Reader (Offline-HTML-App für Edge)

Version: 1.0 · Stand: 2026-12-21 · Status: V1 umgesetzt

## 1. Problem
Am Arbeitsplatz darf/kann Obsidian nicht installiert werden. Der eigene Vault (Markdown-Ordner) soll trotzdem komfortabel, sicher und ohne Cloud lesbar sein – im vorhandenen Microsoft Edge.

## 2. Ziele
| # | Ziel | Messbar durch |
|---|------|---------------|
| Z1 | Vault lesen wie in Obsidian | Wikilinks, Embeds, Callouts, Tags, Frontmatter werden korrekt dargestellt |
| Z2 | Datenschutz | Kein Datenversand: CSP erlaubt nur die eigene Adresse (`version.json`), keine Telemetrie, keine CDNs |
| Z3 | Sicherheit | Notiz-HTML wird sanitisiert (DOMPurify), externe Bilder blockiert, Script-Hash-CSP |
| Z4 | Kluge Suche | Volltext + Operatoren + Tippfehlertoleranz + Schnellwechsler |
| Z5 | Obsidian-ähnliche Oberfläche | Ribbon, Datei-Explorer, Lesebereich, rechte Seitenleiste, Dark/Light |
| Z6 | Updates abrufbar | Automatische Versionsprüfung beim Start (höchstens einmal am Tag), PWA-Update per Service Worker |
| Z7 | PDFs/Bilder | `![[bild.png|300]]`, `![[dok.pdf]]`, Markdown-Bilder |
| Z8 | Lokaler Graph | Graph der aktuellen Notiz mit Tiefe 1–3, klickbar |

## 3. Nicht-Ziele (V1)
- Schreiben/Bearbeiten (geplant V2, Architektur vorbereitet: Directory-Handle mit `mode: 'readwrite'`)
- Plugins, Dataview, Canvas, Excalidraw
- Sync, Cloud-Speicher, Mehrbenutzer

## 4. Nutzer & Umgebung
- Ein Nutzer, Windows-Arbeitsplatz, Microsoft Edge (Chromium), evtl. ohne Admin-Rechte und mit Firmen-Policies.
- Start per Doppelklick auf `obsidian-reader.html` (file://) – keine Installation.

## 5. Funktionale Anforderungen
**F1 Vault öffnen** – Ordnerauswahl via File System Access API; Fallback `<input webkitdirectory>` (falls per Policy gesperrt); der zuletzt geöffnete Vault öffnet sich beim Start per gespeichertem Handle selbst (ohne Freigabe: ein Klick); Neu-Laden.
**F2 Rendering** – CommonMark/GFM (Tabellen, Tasks, Durchstreichen), Obsidian-Syntax: `[[Link|Alias]]`, `[[Notiz#Überschrift]]`, `![[Embed]]` (Bilder, PDF, Audio/Video, Notiz-Transklusion inkl. Abschnitt, max. Tiefe 3), `==Highlight==`, `%%Kommentar%%`, `#tags`, Callouts `> [!note]` inkl. einklappbar `+/-`, Frontmatter als Eigenschaften, Zeilenumbrüche wie Obsidian; ab V1.7 `mermaid`-Codeblöcke als Diagramm (offline, passend zum Theme, bei Syntaxfehlern Quelltext mit Hinweis).
**F3 Navigation** – Dateibaum, Vor/Zurück (Browser-Historie, Alt+←/→), Gliederung, Rückverweise, ausgehende Links, nicht aufgelöste Links markiert.
**F4 Suche** – Begriffe (UND), `"Phrase"`, `-ausschluss`, `tag:#x`, `path:ordner`, `file:name`; Umlaut-/Akzent-tolerant; Präfix- und Tippfehlertoleranz (Levenshtein); Ranking Titel > Alias > Tag > Überschrift > Text; Snippets mit Treffermarkierung; Schnellwechsler Strg+O/Strg+K (Fuzzy auf Titel/Alias/Pfad).
**F5 Graph** – lokaler Graph (Tiefe 1–3) in der rechten Seitenleiste, globaler Graph als Ansicht; Zoom, Pan, Drag, Klick öffnet Notiz.
**F6 Updates** – „Über & Updates“: Version, Build-Datum; Update-Prüfung beim Start höchstens einmal pro Kalendertag (nur erfolgreiche Suchen zählen) und auf Klick, gegen eine fest einkompilierte URL (`version.json`), sonst kein Netz. Klick auf die Versionsnummer bzw. „Nach Updates suchen“: Web-App installiert die neue Version und startet neu, HTML-Datei verlinkt sie (Link öffnet die Seite, speichern von Hand).
**F7 Darstellung** – Dark/Light, Seitenleisten ein-/ausblenden, lesbare Zeilenbreite.

## 6. Nicht-funktionale Anforderungen
- Eine einzige HTML-Datei, alle Libraries inline, läuft offline.
- Vault mit 5.000 Notizen lädt in < 10 s.
- Datenschutz auf dem Gerät (ab V1.11): Alles, was die App über den Inhalt eines Vaults dauerhaft speichert, ist mit AES-256-GCM verschlüsselt (IndexedDB): der „Schnellstart“-Datensatz (Notiztexte, Dateiliste, Lesezeichen; immer an) sowie offene Tabs und zuletzt geöffnete Notiz. Der Schlüssel liegt nur als `obsidian-reader-schluessel.txt` im Ordner `.obsidian` des Vaults (bis 1.12: Wurzelordner, dort weiterhin gefunden). Ohne diese Datei oder ohne WebCrypto wird nichts über den Inhalt gespeichert. In der Adresse (Browser-Verlauf) steht nur eine laufende Nummer.
- Ab V1.17: aufgeklappte Ordner stehen verschlüsselt im Browser und als Klartext in der Schlüsseldatei; dazu im Browser ein Start-Zähler und, nur für die Sitzung, der Pfad aus `#vault=`.
- Ab V1.16: Design und Sortierung stehen zusätzlich unverschlüsselt als zweite Zeile in der Schlüsseldatei und gelten damit auf allen Rechnern (direkter Ordnerzugriff; Schreibrecht nur für diese Datei).
- Unverschlüsselt: Design, Sortierung von Dateibaum und Suche, Zeitpunkt der letzten erfolgreichen Update-Suche, Diagnose-Log (nur Zahlen, Zeiten, Fehlerarten; localStorage) sowie das Ordner-Handle samt Vault-Name, je geöffnetem Vault ein Ordner-Handle (unterscheidet gleichnamige Ordner) und der Vault-Name in den Eintragsnamen (IndexedDB).
- Grenzen: kein Schutz gegen Personen, die mit dem angemeldeten Windows-Konto arbeiten oder den Vault-Ordner lesen können, gegen Schadsoftware, Arbeitsspeicher und Auslagerungsdatei. Gelöschte Einträge können noch in den Datenbankdateien von Edge liegen.

Ab V1.8 zeigt der Link „Wo liegen meine Daten?“ (Startseite, Statusleiste) Vault-Zugriff, Browser-Speicher und dessen Ort im Edge-Profil. Ab V1.12 dort hinter „Alte unverschlüsselte Daten“: Orte möglicher Klartext-Reste früherer Versionen und Löschanleitung.

## 7. Akzeptanzkriterien V1
1. Ein Obsidian-Vault kann in Edge geöffnet und jede Notiz gelesen werden. ✅
2. Wikilinks navigieren, Bilder und PDFs werden eingebettet angezeigt. ✅
3. Suche findet Treffer auch mit Tippfehler/ohne Umlaute. ✅
4. Lokaler Graph zeigt Nachbarn der aktuellen Notiz. ✅
5. Automatisierter Smoke-Test (Playwright) ohne Netzwerk-Requests grün. ✅

## 8. Roadmap
- V1.17: Aufgeklappte Ordner werden gemerkt; Vault-Pfad aus der Verknüpfung (`#vault=`) zum Einfügen in den Ordnerdialog; ausführlicheres Diagnose-Log.
- V1.16: Design und Sortierung werden in der Schlüsseldatei im Vault gespeichert und gelten auf jedem Rechner.
- V1.15.4: Abgleich mit dem Ordner auch bei offener App (Rückkehr zum Fenster, sonst alle 5 Minuten).
- V1.1 ✅: Sortierung (Dateibaum: Name A–Z/Z–A, Geändert, Größe; Suchtreffer: Relevanz/Name/Geändert), Fußnoten, Block-Referenzen `^id`, Graph-Autozoom.
- V1.2 ✅: Tabs (gespeichert, Strg+Klick/Mittelklick, Alt+1–9, Alt+W), Lesezeichen aus `.obsidian/bookmarks.json` (nur lesen), Formeln (KaTeX). Mermaid auf Wunsch entfernt (nicht genutzt, spart 2,6 MB).
- V1.3 ✅: Installierbare Web-App (PWA) über GitHub Pages, Service Worker (offline), Update-Hinweis beim Öffnen; Repo öffentlich.
- V1.4 ✅: Suche mit vollständiger Obsidian-Syntax (Operatoren, OR, Klammern, Regex, Eigenschaften), automatische Hintergrund-Updates, transparentes App-Symbol, schnelleres Laden (paralleles Einlesen, Suchindex im Leerlauf; 3.000 Notizen ≈ 1,5 s), unlesbare Dateien werden übersprungen.
- V1.15: Sortierung „Erstellt“ in Dateibaum und Suche nach der Property `created` (`2024-03-05`, `2024-03-05T14:30` oder `05.03.2024`); ohne Datum ans Ende.
- V1.13.1: „Geändert neu → alt“ stimmt auch nach dem Abgleich im Hintergrund für Anhänge.
- V1.13: Schlüsseldatei liegt im Ordner `.obsidian` des Vaults.
- V1.14: Letzter Vault öffnet sich beim Start selbst, Schnellstart ohne Schalter.
- V1.15.2: Notizspalte bis 1200 px (vorher 760), breite Diagramme passen meist ohne Rollen.
- V1.15.3: Leerer Ordner wird nicht als letzter Vault gemerkt; während des Öffnens ist der Vault-Knopf gesperrt.
- V1.11: Lokaler Speicher mit Schlüsseldatei verschlüsselt, Schnellstart standardmäßig an.
- V1.10: Mit Schnellstart erscheint der Vault sofort aus dem Zwischenspeicher, der Abgleich mit dem Ordner läuft danach.
- V1.9: Zeitlimits für Datei-, Ordner- und Speicherzugriffe (kein endloses Laden), kopierbares Diagnose-Log. Anhangsordner aus `.obsidian/app.json` wird erst nach der ersten Anzeige durchsucht; Datum/Größe der Anhänge blockieren den Start nicht mehr; angezeigte Einlesezeit enthält das Durchsuchen der Ordner.
- V1.5 ✅: Designsystem mit Tokens und eigenem Icon-Set (44 Icons, Inline-SVG), keine Emojis mehr in der UI – siehe docs/DESIGN.md.
- V1.7 ✅: Mermaid-Diagramme wieder dabei (hebt die Entscheidung aus V1.2 auf); mermaid 13.0.0 ist in die HTML-Datei eingebaut und wird erst beim ersten Diagramm ausgeführt. Dateigröße ca. 3,5 MB (vorher ca. 0,85 MB).
- V1.x: Dataview-Grundfunktionen (Tabellen/Listen), Canvas-Anzeige, Druck/PDF-Export einer Notiz.
- V2: Schreiben (Editor, Speichern via FS Access API `readwrite`), Konfliktschutz über mtime.
