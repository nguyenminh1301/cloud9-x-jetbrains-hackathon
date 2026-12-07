---
trigger: always_on

description: Always active. Sets communication, scope, data-licence boundaries and verification standards for the Fearless Series Planner.
---

# Base Rule - Fearless Series Planner

## 1. Communication and scope

- Chat with the owner in Vietnamese.
- Write code identifiers, comments, documentation and GitHub content in English. Hackathon submission material must be in English.
- This repository is a solo entry to the Cloud9 x JetBrains "Sky's The Limit 2026" hackathon, Category 2 (League of Legends). It builds the Fearless Series Planner: a local web app that plans a whole Fearless Draft series from GRID match data.
- The binding design is `.workspace/plans/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (private, not tracked) (the spec). Requirement IDs (`F-1`, `C-2`, …) in it are the stable references for plans, branches and code comments.
- Implementation plans live in `.workspace/plans/superpowers/plans/` (private, not tracked). Read the spec and the current plan before working on a feature. Stop and ask before going against the spec; change it only through a decision record in `.workspace/reports/docs/decisions/` (private).
- Implement only the requested scope; do not add speculative application code, dependencies or abstractions. Stretch features (priority `X` in the spec) wait until every `M` and `S` feature is done.
- The submission deadline is 2027-01-12 11:00 Pacific Time; the internal target is 2027-01-11. Raise schedule risk to the owner as soon as it appears.

## 2. Working standards

- Read `workspace.md` and the current task's progress before acting.
- Apply `naming.md` to every tracked name and explanation; do not make committed artifacts depend on private task context.
- Inspect applicable rules, current files and Git state; preserve unrelated user changes.
- Adapt imported conventions to the current manifests and source; do not inherit another project's commands, architecture or tooling.
- Work in the main checkout, or in a Git worktree under `.worktrees/` as described in `git_workflow.md`.
- Load `git_workflow.md` before branches, commits or PRs.
- Use one agent unless delegation is explicitly requested.
- For small, clear documentation/configuration edits, proceed directly without separate design approval or application-test ceremony.
- Keep Linux and Windows support; judges run the app on their own machines.

## 3. GRID data boundary (licence, non-negotiable)

The match data is licensed only for building, demonstrating and judging this hackathon project (spec §4 C-2). Breaking these rules can disqualify the entry.

- The data clone lives outside the tracked tree and is read through `STL_DATA_DIR`. Never commit any data file, decompressed feed, `meta/` or `series.csv` copy, extract, cache, DuckDB file, trained model file or notebook output containing data.
- Derived data goes only to the ignored `.cache/` directory.
- Before every commit, check `git diff --cached --name-only`; never stage with `git add -A` or `git add .` while data files may be present. `python scripts/check_repository.py` fails on tracked data-like files.
- Tests use small hand-written fixtures, never excerpts copied from the data.
- Never upload data or derived datasets to any hosted service, public demo, issue, PR or chat outside the owner's machine. Small illustrative values in documentation are allowed.
- Models trained on the data are trained locally at setup time and never published.
- An AI service may receive data only when its training and retention opt-out is enabled.
- If data was committed, stop and tell the owner before pushing anything.

## 4. Verification and security

Run checks that cover the changed area; mark unrelated checks as N/A with a reason.
Use the uv-managed Python 3.13 for the backend and the Node/npm versions declared by the frontend once they exist.
Repository checks alone support Python 3.11 or newer.

| Changed area | Required verification |
|--------------|-----------------------|
| Documentation, rules and repository configuration | `python scripts/check_repository.py` and `python scripts/check_git.py --range develop..HEAD` |
| Backend Python source, tests or dependencies | `uv sync --frozen` and `uv run pytest` in `backend/` |
| Frontend TypeScript/React source or dependencies | `npm ci`, `npm run typecheck`, `npm run test` and `npm run build` in `frontend/` |
| Ingest, profiles, model or simulator behaviour | The unit tests above plus the spec's done-criteria for the feature (for example the F-5 hold-out metric or the F-6 latency target), with the measured numbers recorded in the PR description |
| GitHub Actions workflows | `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12`; report explicitly if unavailable locally |

- Commands become binding when the corresponding project exists; until then mark them N/A.
- Unit tests mock LLM clients; no live key or billable request is required.
- Run billable LLM commands only when explicitly requested.
- Keep secrets in `.env` (ignored) and out of Git.
- Report actual command results and unavailable checks.
- Update CHANGELOG.md for each logical change.
- Follow §7 for PRs; do not rewrite published history, change repository visibility, push to `main` or contact other people without authorization.

## 5. Instruction mirrors

`.agents/` and `.claude/` carry identical rule and skill content for their respective entry points.
Update both copies in the same change; do not maintain divergent policies.

## 6. AI tool attribution

- Never credit AI assistants, AI coding tools or their vendors as authors, co-authors or reviewers in code, comments, tests, commit messages, branch names, PR titles and descriptions, issues, review replies or release notes. This forbids "Generated with" lines and co-author trailers.
- **Hackathon exception.** The hackathon judges the use of JetBrains tools and offers a bonus prize for the AI-powered workflow story. Describing that workflow is therefore project content:
  - the README's tools section;
  - `AI_SHOWCASE.md`, the bonus-prize write-up of the build workflow;
  - the spec's JetBrains tool plan (§9);
  - the dated log in `.workspace/reports/docs/ai-workflow/` (private);
  - the committed `.idea/`, `.junie/` and `.air/` folders.
  These files may name JetBrains IDEs, JetBrains Air, Junie and other agents and say what each did. Nowhere else.
- The product's optional LLM features (spec F-10, F-11) are architecture, not attribution, and stay documented.
- The `AGENTS.md`/`.agents/` and `CLAUDE.md`/`.claude/` entry points are paths that tools load by name; keep these names, but keep their content tool-neutral.

## 7. Pull requests

- Open a PR targeting `develop` for every change once the local verification in §4 passes.
- Merge a PR into `develop` with a merge commit (`gh pr merge <number> --merge`) once every CI check on its latest head commit has finished and passed. A failing, cancelled or still-running check blocks the merge, including a failure the change did not cause.
- A failing check is investigated before anything else. Fix it in the PR when the cause is inside the change's scope; otherwise fix it in its own branch and PR first, or stop and report it to the owner. Never merge over a red check.
- Review findings are claims to verify, not instructions. Fix confirmed defects inside the change's scope; answer the rest with a one-line reason.
- Pushing branches, opening PRs and merging into `develop` need the owner's go-ahead for the session. Promotion from `develop` to `main` always requires the owner's authorization.
