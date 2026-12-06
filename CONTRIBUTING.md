# Contributing

Keep changes focused on a concrete outcome for coaching staff.
This repository is public; never include credentials or GRID data in contributions.
Write code identifiers, documentation, comments, commits, issues and PRs in English.
Chat with the owner in Vietnamese.

## Development

The design spec and implementation plans live in the private `.workspace/` folder; lasting decisions are in [docs/decisions/](docs/decisions/) and documentation conventions in [docs/README.md](docs/README.md).
Read AGENTS.md or CLAUDE.md and the applicable rules before working.
Use `.workspace/` for private working output; follow `.workspace/README.md`.
A reusable project script must live in tracked root `scripts/`, not the ignored workspace.
Keep secrets, GRID data, DuckDB files, trained model files and scratch material out of Git.
Development setup commands are added here as the backend and frontend are built.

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
