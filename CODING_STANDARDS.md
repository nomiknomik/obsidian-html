# Review-Regeln

Nur Urteilsfragen; was sich mechanisch prüfen lässt, steht als Check in `test/suites/`.

- Neue oder geänderte gespeicherte Daten (localStorage, IndexedDB) stehen in den Datenschutz-Angaben: `docs/PRD.md` §6 und `README.md` „Datenschutz“.
- Ändert sich das Verhalten, stimmen alle Stellen in `README.md`, `docs/PRD.md` und im Dialog „Über & Updates“ damit überein.
- Tests warten auf einen Zustand (`until`, `waitForFunction`). Feste Wartezeiten nur, um zu zeigen, dass etwas ausbleibt.
