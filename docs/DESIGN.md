# Designsystem „Reader“

Ziel: ruhige, Obsidian-nahe Oberfläche. Ein Icon-Set, wenige feste Tokens, keine Emojis in der UI.

## 1. Tokens (`src/styles.css`, `:root`)
| Gruppe | Tokens | Verwendung |
|---|---|---|
| Abstände | `--sp-1` 4 · `--sp-2` 8 · `--sp-3` 12 · `--sp-4` 16 · `--sp-6` 24 px | Innen-/Außenabstände, Lücken zwischen Icon und Text = `--sp-2` (bzw. 6 px in dichten Listen) |
| Radien | `--r-s` 4 · `--r-m` 6 · `--r-l` 8 · `--r-pill` | Buttons/Listenzeilen `--r-m`, Dialoge `--r-l`, Tags `--r-pill` |
| Schrift | `--fs-xs` 11 · `--fs-s` 12 · `--fs-m` 13 · `--fs-base` 14 · `--fs-read` 16 px | Kapitälchen-Überschriften der Seitenleisten `--fs-xs`, UI `--fs-m`, Lesetext `--fs-read` |
| Icons | `--ico-s` 14 · `--ico-m` 16 · `--ico-l` 20 px, `--stroke` 1.75 | Listen/Baum `s`, Buttons `m`, Ribbon `l` |
| Bewegung | `--dur` 120 ms | Hover, Aufklappen (Chevron-Drehung) |
| Farben | `--bg` `--bg2` `--bg3` `--border` `--text` `--text-muted` `--text-faint` `--accent` `--accent-2` `--link` `--error` … | je Theme (`[data-theme=dark|light]`) definiert |

Themes: Dunkel, Hell, Automatisch (folgt Windows). Im hellen Theme werden Callout-Titel abgedunkelt (`color-mix` mit Schwarz), damit sie lesbar bleiben.

Farbregeln: Icons erben die Textfarbe (`currentColor`). Ruhezustand `--text-muted` bzw. `--text-faint`, Hover `--text`, aktiv/Fokus `--accent-2`. Callouts färben Icon + Titel mit ihrer Callout-Farbe `--c`.

## 2. Icon-Set (`src/js/01b-icons.js`)
![Icon-Übersicht](icons.png)

**Zeichenregeln**
- 24×24-Raster, 2 px Schutzzone, optische Mitte 12/12
- nur Konturen: `fill: none`, `stroke: currentColor`, Linienstärke 1.75 (Token `--stroke`)
- runde Linienenden und -ecken, Eckradius 1,5–2 px bei Rechtecken
- Punkte (i, ?, !) als 0,1-px-Linie mit runder Kappe
- Ausnahme: `contrast` (halb gefüllt) als Symbol für Hell/Dunkel

**Verwendung**
- JS: `OR.icon('search')` erzeugt `<svg class="ico">`; Dateityp → `OR.fileIcon(kind)`
- HTML: `<i data-icon="search"></i>`, wird beim Start durch `OR.hydrateIcons()` ersetzt
- Reine Icon-Buttons: Klasse `icon-btn` (28×28, Radius `--r-m`) + immer ein `title` als Tooltip
- In Notiz-HTML (bereinigt durch DOMPurify) sind keine SVGs erlaubt → dort Icons per CSS-Maske (z. B. externer Link)

**Zuordnung**
| Bereich | Icons |
|---|---|
| Ribbon | folder, search, bookmark, bolt (Schnellwechsler), graph, folder-open, reload, contrast, info |
| Dateibaum | chevron-right (dreht 90°), file-text, image, file-pdf, media, file |
| Kopfzeile/Tabs | chevron-left/right, sidebar-left/right, close, plus |
| Rechte Leiste | graph, outline, backlink, link |
| Callouts | pencil (note), info, clipboard (todo), list (abstract/example), flame (tip), check-circle (success), question, warning, x-circle (failure), bolt (danger), bug, quote |
| Status/Datenschutz | lock, shield, eye-off, update, warning |

**Neues Icon hinzufügen:** Pfad im 24er-Raster zeichnen, nach obigen Regeln prüfen, in `OR.ICONS` eintragen, Übersicht neu erzeugen (Skript siehe Commit-Historie / `docs/icons.png`).
