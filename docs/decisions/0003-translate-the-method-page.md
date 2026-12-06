# 0003 — Translate the Method page

| Field | Value |
|---|---|
| Status | Accepted (2026-12-06) |
| Date | 2026-12-06 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-05-onboarding-and-languages-design.md` (§2 non-goals, F-15); plan `docs/superpowers/plans/2026-12-05-onboarding-and-languages-plan.md`; glossary `docs/i18n/glossary.md` |

## Context

- The onboarding and languages spec translated the Method page's headings and short labels but kept the paragraphs below them in English in every language.
- The reason was drift: the paragraphs describe how the model works (time and patch weighting, the win-rate prior, the next-action mixture, the series simulation), and a translation nobody can review in four of the six languages could stop matching the code.
- Testing the running app, the owner found the English paragraphs out of place on an otherwise translated page.

## Decision

- The Method page body is translated into all six interface languages, like the rest of the interface: the three step explanations, the "no evaluation yet" hint and the training and skipped-games notes.
- The English text in `frontend/src/i18n/locales/en.json` stays the source; the other languages are translated from it with the glossary terms.
- The model's numbers (the 90-day half-life, the per-patch discount, the 50% win-rate prior, game counts) are interpolation values set in `frontend/src/method/MethodView.tsx`, never written into a translation. The catalogue test already fails on any literal digit in a catalogue string, so a translation cannot carry a stale number.
- The command `uv run planner evaluate` and the `backend/` folder stay untranslated inside `<code>` tags.
- The prep brief (F-10) stays English, unchanged.

## Consequences

- When the model changes, the English paragraph and every translation must be updated together; changing only a number needs an edit in `MethodView.tsx` alone.
- The translated paragraphs share the review status of their language in `docs/i18n/glossary.md`.
- The onboarding spec no longer lists the Method body among its non-goals or among the texts that stay English.
