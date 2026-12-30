## Arbeiten im Repo

- Testen: `npm test` (baut und prüft); eine Suite nach dem Build: `node test/smoke.mjs update`.
- Ein Merge nach `main` veröffentlicht sofort (GitHub Pages).

## Agent skills

### Issue tracker

Issues live in GitHub Issues of `nomiknomik/obsidian-html` (`gh` CLI); external PRs are not a triage surface. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
