---
tags: [start, demo]
aliases: [Startseite, Home]
erstellt: 2026-12-21
---
# Willkommen im Test-Vault

Das ist eine **Testnotiz** mit [[Projekte/Projekt Alpha|Projekt Alpha]] und [[Besprechung 2026-12-01]].
Ein Link auf eine Überschrift: [[Projekt Beta#Ziele]] und ein [[Fehlender Link]].
Markdown-Link: [Beta](Projekte/Projekt%20Beta.md) · Extern: [Obsidian](https://obsidian.md)

Tags im Text: #wichtig und #projekt/alpha. Kein Tag: #123 oder `#code`.

==Hervorgehoben== und ~~durchgestrichen~~. %%Dieser Kommentar ist unsichtbar%%

> [!warning] Achtung Ärzte-Übergabe
> Callout mit **Inhalt** und [[Projekt Beta]].

> [!tip]- Eingeklappter Tipp
> Versteckter Inhalt.

- [x] Erledigt
- [ ] Offen

| Spalte | Link |
|---|---|
| A | [[Projekt Beta\|Beta-Alias]] |

```js
const x = "[[kein Link]] #keintag";
```

## Bilder und PDFs
![[diagramm.png|200]]

![Markdown-Bild](Anhänge/diagramm.png)

![Extern](https://example.com/tracker.png)

![[bericht.pdf]]

## Transklusion
![[Projekt Beta#Ziele]]

<div onclick="alert(1)">HTML <b>erlaubt</b></div><script>alert('xss')</script>
<img src="x" onerror="alert(1)">
