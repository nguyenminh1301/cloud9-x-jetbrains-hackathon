# Contributing

Be kind: this project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Keep changes focused on a concrete outcome for coaching staff.
This repository is public; never include credentials or GRID data in contributions.
Write code identifiers, documentation, comments, commits, issues and PRs in English.

## Development

You need [uv](https://docs.astral.sh/uv/) and Node 24 or newer (see `frontend/.nvmrc`).
The backend reads the hackathon GRID data from your own clone; set `STL_DATA_DIR` as described in the [README](README.md).
The data is licensed for the hackathon only, so it must never be committed, pasted into issues or pull requests, or uploaded anywhere.
Tests use small hand-written fixtures and need no data.

```bash
cd backend && uv sync --frozen && uv run pytest
cd frontend && npm ci && npm run typecheck && npm run lint && npm run test && npm run build
```

Run the app with `uv run planner serve` in `backend/` and, for the web UI with hot reload, `npm run dev` in `frontend/`.
Documentation conventions are in [docs/README.md](docs/README.md).
Coding agents also read [AGENTS.md](AGENTS.md) and the rules in `.agents/rules/`.
Keep secrets, GRID data, DuckDB files, trained model files and scratch material out of Git.
Private working notes belong in the ignored `.workspace/` folder; follow `.workspace/README.md`, and put any reusable script in the tracked `scripts/` directory.

## Branches and commits

Follow the [durable naming and explanation rule](.agents/rules/naming.md) for code, files, tests, documentation, branches and commits.

Follow [.agents/rules/git_workflow.md](.agents/rules/git_workflow.md).
Create each work branch from an up-to-date `develop` and open PRs targeting `develop`.
`main` is the submission branch; only the owner may deliberately push there directly.
PRs into `develop` are merged with a merge commit once every CI check on the latest head commit has passed.

Branch names use `<type>/<scope>/<short-description>` with branch types `feat`, `fix` or `chore`.
Commit messages and PR titles use `<type>(<scope>): <subject>` with required allowlisted scopes, a lowercase subject, at most 80 characters and a target of 72.
Each commit message is exactly one line: no body, verification notes, co-author trailers or agent attribution.
Use one independently reviewable, working commit per logical change.
Update [CHANGELOG.md](CHANGELOG.md) for each logical change; put rationale and verification details in the PR description.
Published history is not rewritten unless the owner explicitly requests it.

## Validation

Run `python scripts/check_repository.py` and `python scripts/check_git.py --range develop..HEAD` before opening a PR.
For workflow edits, also run `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` if Go is available; CI runs the same workflow lint.
Report commands and actual results, with a reason for any unavailable check.
