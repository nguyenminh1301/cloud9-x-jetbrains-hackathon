# Agent guidelines

This file points coding agents at the project rules. It does not repeat them.

[AGENTS.md](../AGENTS.md) is the entry point for all agent sessions. Read it first.

Before doing any work, read these files:

- [workspace rules](../.agents/rules/workspace.md)
- [base rules](../.agents/rules/base.md)
- [naming rules](../.agents/rules/naming.md)
- [git workflow](../.agents/rules/git_workflow.md), before any branch, commit or pull request
- design spec in `.workspace/plans/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (private workspace), the binding design
- implementation plans in `.workspace/plans/superpowers/plans/` (private workspace), read the current plan before working on a feature

## GRID data licence

The match data is licensed for this hackathon only. [base.md](../.agents/rules/base.md)
section 3 is binding. In short:

- Never commit data or derived data.
- Write derived data only to the ignored `.cache/` directory.
- Tests use small hand-written fixtures, never copied data.
- Never paste data into prompts, issues, PRs or docs, except small illustrative values.
- Run `git diff --cached --name-only` before every commit and check for data files.

## Commits

Each commit message is one line, `<type>(<scope>): <subject>`, with no body and no trailers.
Allowed types and scopes are in [git_workflow.md](../.agents/rules/git_workflow.md).

## Backend checks

Run these in `backend/`:

```bash
uv sync --frozen
uv run pytest
```
