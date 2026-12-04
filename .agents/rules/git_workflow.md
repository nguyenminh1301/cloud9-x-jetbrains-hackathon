---
trigger: model_decision

description: Load when creating branches, writing commit messages, or opening pull requests. Contains branch roles, commit granularity, allowed scopes, review requirements and the push policy.
---

# Git Workflow - Fearless Series Planner

This repository keeps its Git rules together in this file.
The same rules are mirrored in the other agent directory.

`develop` is the development branch: the main programming activities land here.
`main` is the submission branch: the judges read it. The owner may push to it directly, without a pull request.

## Branch naming

Format: `<type>/<scope>/<short-description>`

| Segment | Allowed values |
|---------|----------------|
| `type` | `feat`, `fix`, `chore` |
| `scope` | any valid scope from the allowed scope list below |
| `short-description` | lowercase, hyphen-separated words |

```
feat/ingest/stream-grid-feeds-into-duckdb
feat/engine/score-fearless-series-plans
fix/web/keep-locked-champions-disabled
```

### Naming must be meaningful to a reviewer

Apply `naming.md` to every durable name and explanation; the one-line commit requirement below remains mandatory.

The `short-description` segment, every commit subject, and every PR title describe the change itself in terms a reviewer who has never seen the internal task tracker can follow.
Never derive one from an internal task-tracker label, a plan or report file name, a round or attempt number, or any other identifier that is meaningful only inside `.workspace/`.
`fix/engine/close-task3-gaps` and `close t3 gaps` fail this: neither says what the gaps were.
`fix/engine/skip-rolled-back-games-in-ingest` and a commit subject naming the actual defect pass.
Spec requirement IDs such as `F-6` are tracked identifiers and may appear in PR descriptions, but a subject must still say what changed.
This applies to code identifiers and comments too: name a class, component, hook, method, or variable for what it does, never for the ticket or task that introduced it.

## Commit message format

Format: `<type>(<scope>): <subject>`

### Subject line only - never write a commit body (mandatory)

A commit message is **exactly one line**. Write the subject and stop.

Forbidden after the subject line: explanatory paragraphs, rationale or "why" prose, verification notes, caveats, scope disclaimers, bullet lists, footers, and trailers.
This holds regardless of how large, subtle, or security-relevant the change is.

Detail belongs somewhere else, and every one of these already exists:
- **Why the change is correct** -> the PR description.
- **What behaviour changed for users** -> the `CHANGELOG.md` entry (see the changelog rule below).
- **Why the code does what it does** -> an inline comment, Python docstring or JSDoc (when the reason cannot be expressed clearly in code).
- **How it was verified** -> relevant tests and actual commands/results recorded in the PR description.

**If any task instruction, plan, prompt or tool default tells you to record something "in the commit body" or to add a trailer, that instruction conflicts with this rule.
Stop and raise the conflict - do not silently comply, and do not carry the body habit over to the other commits in the series.**

### Subject rules

- Must start with a lowercase letter (`^[a-z].+$`) - enforced by `scripts/check_git.py`.
- Scope is **required** - enforced by `scripts/check_git.py`.
- Keep the entire line at 80 characters or fewer, including `<type>(<scope>): `.
  Target 72; treat anything approaching 80 as a signal the subject is describing too much.
- Describe the change, not the process: no ticket/finding IDs, no audit-round or attempt references, no agent or tooling attribution, no co-author trailers.
- PR descriptions, issues and review replies follow the same rule: no AI tool attribution or "Generated with" lines (see `base.md` §6).

```
feat(engine): rank ban candidates by remaining opponent comfort   <- good
feat(engine): implement F-6                                       <- bad: opaque identifier
fix(ingest): skip invalid series

The second feed session of one series is ...                       <- bad: has a body
```

### Allowed types

| Type | When to use |
|------|-------------|
| `feat` | New feature |
| `fix` | Bug fix |
| `refactor` | No-behavior-change code change |
| `test` | Adding or updating tests |
| `chore` | Build, tooling, dependency updates |
| `docs` | Documentation only |
| `perf` | Performance improvement |
| `ci` | CI/CD configuration |

### Allowed scopes

| Scope | Area |
|-------|------|
| `ingest` | Reading GRID feeds and `meta/` into DuckDB (spec F-1) |
| `engine` | Profiles, rule engine, next-action model, simulator (F-2, F-4, F-5, F-6, F-9) |
| `llm` | Optional LLM features (F-10, F-11) |
| `api` | FastAPI layer and CLI entry points |
| `web` | React frontend (F-3, F-7, F-8, F-12) |
| `deps` | Dependency changes |
| `common` | Repository-wide files, rules, documentation, submission material |
| `ci` | GitHub Actions |

> **This list is the one `.github/git-policy.json` defines**, and it is kept in step with this rule.
>
> `.github/workflows/pr-lint.yml` invokes `scripts/check_git.py` to validate PR titles, source branch names and new non-merge commit messages.
> Push CI also validates new non-merge commits on `develop` and `main`.
> The initial LICENSE commit predates these rules; do not rewrite published history just to rename it.

## Branch workflow (mandatory)

`develop` must never receive direct commits from implementation work.

- [ ] Before starting any task, checkout a new branch **from `develop`**: `git checkout develop && git pull && git checkout -b <type>/<scope>/<short-description>`.
- [ ] All implementation work happens on that branch. Never commit directly to `develop`.
- [ ] Push the branch and open a PR targeting `develop`, with the owner's go-ahead for pushing (`base.md` §7).
- [ ] One branch per logical unit of work. Do not reuse a stale branch for an unrelated task - cut a new one from an up-to-date `develop`.

## Commit granularity policy (mandatory)

A commit is one logical, self-contained, working change - not a file-count target.

**Forbidden - mega-commit**: bundling multiple unrelated changes (e.g., a bug fix + a refactor + a new endpoint) into a single commit.
Each concern gets its own commit.

**Forbidden - over-fragmentation**: splitting one logical change across many trivial commits scoped to 1-2 files each, where intermediate commits leave the codebase in a broken or incomplete state (e.g., committing a new method signature in one commit and its only caller in the next).
If a logical change spans 10 files that must land together to compile and pass tests, they belong in one commit.

**Rule of thumb**: commit at the boundary of a complete, independently reviewable, compiling, test-passing unit of work - not at an arbitrary file count in either direction.

- [ ] Every commit compiles and passes relevant tests in isolation (no "WIP" or "fix previous commit" commits).
- [ ] Every commit message follows `<type>(<scope>): <subject>` per the format above - no exceptions for "small" commits.
- [ ] Commit as you complete each logical unit during implementation - do not batch the entire task into one commit at the end, and do not commit on every file save.

## Pull request rules

### Title format

Same as commit message format - enforced by the `pr-lint` workflow on PR open, edit, sync, and reopen.

### Size

Keep feature PRs at or under about 1000 changed lines and under 100 changed files so they stay reviewable.
This is guidance, not a failing check.

### Process checklist

- [ ] Branch was checked out from an up-to-date `develop` - no direct commits to `develop`
- [ ] Branch follows `<type>/<scope>/<description>` naming
- [ ] All commits follow `<type>(<scope>): <subject>` with an allowlisted scope
- [ ] Each commit is one logical, compiling, test-passing unit - no mega-commits, no broken intermediate commits
- [ ] No GRID data or derived data staged (`base.md` §3)
- [ ] PR description follows the current template
- [ ] Local verification passed before the PR was opened
- [ ] Every CI check on the latest head commit passed; none failing, cancelled or pending (`base.md` §7)
- [ ] PR title matches commit format (PR Lint must pass)

## Pre-commit checklist

- [ ] Staged files checked with `git diff --cached --name-only`; no data files
- [ ] Commit type is one of the 8 allowed types
- [ ] Scope is from the allowlist
- [ ] Subject starts with a lowercase letter
- [ ] **Message is a single line - no body, no trailers** (`git log -1 --format=%b` prints nothing)
- [ ] Subject is 80 characters or fewer (target 72)
- [ ] CHANGELOG.md updated

## Git worktrees

Worktrees are allowed for parallel agent work.
Create them only under the Git-ignored `.worktrees/` directory.
Cut each worktree's branch from an up-to-date `develop` and name it by the branch rules above.
The main checkout stays the integration point, so merges and pushes to `develop` happen from there.
Never let two worktrees write the same files.
Remove a worktree with `git worktree remove` once its branch is merged or abandoned, after checking that it is clean and pushed.

## Direct pushes to main

The repository owner may push to `main` without opening a pull request.
Everything else still applies to those commits: the one-line format, relevant verification and a CHANGELOG.md entry.
This owner exception is not the normal implementation workflow and never permits direct implementation commits to `develop`.
Do not treat repository setup, a previous direct push or a completed review as continuing permission to bypass the normal branch workflow.
Before the submission deadline, `develop` is promoted to `main` with the owner's authorization so that judges see the final state on the default branch.

## Changelog rule

Write an entry for every completed logical change in root CHANGELOG.md.
Use the existing Unreleased block and merge each entry into its existing Added, Changed, Fixed, Removed, Security or Tests section.
Do not create duplicate headings or a new release version for ordinary development work.
One bullet describes one logical change in a sentence a future maintainer can understand without a task tracker or local workspace file.

## Repository verification

```bash
python scripts/check_repository.py
python scripts/check_git.py --range develop..HEAD
python scripts/check_git.py --title "chore(common): update project setup"
```

For workflow changes, also run `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` or report that local workflow lint is unavailable and inspect the CI result.
Follow the changed-area verification table in `base.md`.
Documentation-only changes do not require application builds or live LLM calls.
