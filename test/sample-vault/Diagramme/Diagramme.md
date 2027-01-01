# Diagramme

## Ablauf
```mermaid
flowchart TD
  %% Kommentar im Diagramm
  A[Start] --> B{Termin frei?}
  B -->|ja| C[Buchen]
  B -->|nein| D[Warteliste]
```

## Sequenz
```mermaid
sequenceDiagram
  participant P as Patient
  participant A as Ambulanz
  P->>A: Anmeldung
  A-->>P: Termin
  Note over P,A: Bestätigung per Post
```

## Gantt
```mermaid
gantt
  title Umbauplan
  dateFormat YYYY-MM-DD
  section Planung
  Entwurf    :done, a1, 2026-01-05, 20d
  Abstimmung :active, a2, after a1, 15d
  section Bau
  Rohbau     :a3, after a2, 40d
  Ausbau     :a4, after a3, 30d
```

## Klassen
```mermaid
classDiagram
  Vault "1" --> "*" Notiz
  class Notiz {
    +String titel
    +oeffnen()
  }
```

## Zustände
```mermaid
stateDiagram-v2
  [*] --> Offen
  Offen --> Erledigt : abhaken
  Erledigt --> [*]
```

## Beziehungen
```mermaid
erDiagram
  KUNDE ||--o{ AUFTRAG : erteilt
  AUFTRAG ||--|{ POSITION : enthaelt
  KUNDE {
    string name
    int nummer
  }
```

## Torte
```mermaid
pie title Verteilung
  "Lesen" : 60
  "Suchen" : 25
  "Graph" : 15
```

## Mindmap
```mermaid
mindmap
  root((Reader))
    Suche
      Operatoren
    Graph
    Diagramme
```

## Zeitleiste
```mermaid
timeline
  title Versionen
  2026 : V1 : V1.5
  2027 : V1.7
```

## Breit
```mermaid
flowchart LR
  S1[Aufnahme im Sekretariat] --> S2[Untersuchung in der Ambulanz] --> S3[Besprechung im Team] --> S4[Aufklärung des Patienten] --> S5[Operation im Zentral-OP] --> S6[Überwachung auf Station] --> S7[Entlassung nach Hause]
```

## Verzweigung
```mermaid
flowchart LR
  A[Plan + Blast Radius] --> B{Risiko?}
  B -->|niedrig| C[Code und Prüfung: klein] --> F[Abnahme und Freigabe]
  B -->|mittel| D[Code und Prüfung: mittel] --> F
  B -->|hoch| E[Code und Prüfung: groß] --> G[Menschliches Review] --> F
```

> [!info] Im Callout
> ```mermaid
> flowchart LR
>   X[Callout] --> Y[Diagramm]
> ```

## Fehlerhaft
```mermaid
flowchart TD
  A[ohne Ende --> B
```

## Harmlos gemacht
```mermaid
flowchart LR
  E["<img src='https://example.com/pixel.png' onerror='alert(1)'>Bild"] --> F[Link]
  click F "https://example.com/seite" "Tooltip"
  click E call alert()
```

Text nach den Diagrammen.
