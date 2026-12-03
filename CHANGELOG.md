# Changelog

## Unreleased

### Added

- The approved design for the Fearless Series Planner (`docs/superpowers/specs/`) and the documentation conventions that specs, plans and decision records follow (`docs/README.md`).
- Agent instructions (`AGENTS.md`, `CLAUDE.md` and the mirrored `.agents/` and `.claude/` rules), the private `.workspace/` working directory and the Git policy: branch names, one-line commit messages with allowlisted scopes, and the PR template.
- Repository checks (`scripts/check_repository.py`, `scripts/check_git.py`) and the CI and PR Lint workflows that run them; the repository check fails when GRID data or anything derived from it is about to be committed.
