# Project docs

This folder is the single tracked source of truth for *why* and *how* this project is built.
Humans and coding agents read it before changing code.
Private, per-developer working files (scratch plans, progress notes, reports) belong in `.workspace/` instead; see `.workspace/README.md`.

## Layout

| Folder | What goes there | File name |
|---|---|---|
| `superpowers/specs/` | Design docs: what we build and why. One per feature or project. | `YYYY-MM-DD-<topic>-design.md` |
| `superpowers/plans/` | Implementation plans derived from a spec: ordered tasks with done-criteria. | `YYYY-MM-DD-<topic>-plan.md` |
| `decisions/` | Short decision records for choices made after a spec was approved. | `NNNN-<topic>.md` |
| `i18n/` | The glossary of draft terms shared by the interface translations, with each language's review status. | `glossary.md` |
| `submission/` | Material for the hackathon submission, such as the demo video script. | `<topic>.md` |
| `brand/` | The logo: SVG masters, PNG and one-colour exports, web icons, mockup board and usage guide. | `README.md`, `logo/fearless-<variant>-dark.svg` or `-light.svg` |
| `ai-workflow/` | Dated log of how JetBrains tools and coding agents were used; it feeds the hackathon's AI workflow write-up. | `YYYY-MM-DD.md` |

## Conventions

- **Language:** English (submission materials must be in English).
- **Header block:** every spec and plan starts with a metadata table: `Status`, `Date`, `Owner`, `Related`.
  - `Status` is one of `Draft`, `Approved (YYYY-MM-DD)`, `Superseded by <file>`.
- **Stable section IDs:** specs number their sections (`## 4. Constraints`) and requirements carry IDs
  (`F-3`, `C-2`). Plans, PR descriptions and code comments refer to those IDs, never to page positions.
- **Never edit an approved spec silently.** Change it through a decision record in `decisions/`,
  then update the spec and list the record in its `Related` row.
- **Calls the builder made** without an explicit owner decision are marked `*(builder's call)*`
  so the owner can find and override them.
- **No data in docs.** Never paste GRID data excerpts beyond a few illustrative values.
  See `.agents/rules/base.md` §3 and the spec's Constraints section.
- **Tool attribution:** only `ai-workflow/` (and the submission's tools section and `AI_SHOWCASE.md`)
  names the tools and agents used; see `.agents/rules/base.md` §6.
