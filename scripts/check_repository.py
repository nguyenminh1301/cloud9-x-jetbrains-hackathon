"""Check repository structure, the data boundary, text hygiene, JSON and local Markdown links."""

import ast
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    "README.md", "CONTRIBUTING.md", "SECURITY.md", "CHANGELOG.md", "AGENTS.md", "LICENSE",
    ".editorconfig", ".gitattributes", ".gitignore", ".env.example",
    ".agents/rules/git_workflow.md", ".github/CODEOWNERS", ".github/git-policy.json",
    ".github/pull_request_template.md", ".github/workflows/ci.yml", ".github/workflows/pr-lint.yml",
    "CODE_OF_CONDUCT.md", ".github/dependabot.yml", ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/bug_report.yml", ".github/ISSUE_TEMPLATE/feature_request.yml",
    "CLAUDE.md", ".workspace/README.md", ".workspace/.gitignore", "docs/README.md",
    *[f".workspace/{folder}/.gitkeep" for folder in ("plans", "progress", "reports", "scripts", "tmp")],
]
# GRID data is licensed for the hackathon only; none of it, or anything built from it, may be committed.
DATA_SUFFIXES = {".zst", ".jsonl", ".duckdb", ".wal", ".parquet", ".joblib", ".pkl"}
DATA_DIRS = ("data/", ".cache/")


def main():
    errors = [f"Missing required file: {name}" for name in REQUIRED if not (ROOT / name).is_file()]
    # Compare the files Git knows about, so an untracked local directory such as .claude/worktrees/ cannot fail the check.
    tracked = subprocess.run(["git", "ls-files", "-z", ".agents", ".claude"], cwd=ROOT, capture_output=True, check=True)
    tracked_names = [name for name in tracked.stdout.decode("utf-8").split("\0") if name]
    agent_files = {name.removeprefix(".agents/") for name in tracked_names if name.startswith(".agents/")}
    claude_files = {name.removeprefix(".claude/") for name in tracked_names if name.startswith(".claude/")}
    if agent_files != claude_files:
        errors.append("Agent rule and skill mirrors must contain the same files")
    for name in agent_files & claude_files:
        if (ROOT / ".agents" / name).read_bytes() != (ROOT / ".claude" / name).read_bytes():
            errors.append(f"Agent instruction mirrors differ: {name}")
    scratch_paths = [f".workspace/{folder}/nested/README.md" for folder in ("plans", "progress", "reports", "scripts", "tmp")]
    structure_paths = [name for name in REQUIRED if name.startswith(".workspace/")]
    ignored = subprocess.run(
        ["git", "check-ignore", "--no-index", "--stdin", "-z"], cwd=ROOT,
        input=("\0".join(scratch_paths + structure_paths) + "\0").encode("utf-8"), capture_output=True,
    )
    if ignored.returncode not in (0, 1) or set(ignored.stdout.decode("utf-8").rstrip("\0").split("\0")) != set(scratch_paths):
        errors.append("Workspace ignore rules must preserve structure files and exclude working content")
    result = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=ROOT, capture_output=True, check=True,
    )
    names = sorted(set(name for name in result.stdout.decode("utf-8").split("\0") if name))
    for name in names:
        if name.startswith(DATA_DIRS) or Path(name).suffix.lower() in DATA_SUFFIXES:
            errors.append(f"GRID data or derived data must never be committed: {name}")
    for name in names:
        path = ROOT / name
        if not path.is_file():
            errors.append(f"Tracked file missing: {name}")
            continue
        if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".ico", ".pdf", ".woff", ".woff2"}:
            continue
        raw = path.read_bytes()
        if path.name == ".gitkeep" and not raw:
            continue
        if b"\0" in raw:
            continue
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            errors.append(f"Expected UTF-8: {name}")
            continue
        # IDE project files under .idea/ are rewritten by the IDE without a final newline; only line endings apply.
        needs_final_newline = not name.startswith(".idea/")
        if b"\r" in raw or (needs_final_newline and not raw.endswith(b"\n")):
            errors.append(f"Use LF line endings and a final newline: {name}")
        if path.suffix != ".md" and any(line.rstrip() != line for line in text.splitlines()):
            errors.append(f"Trailing whitespace: {name}")
        if path.suffix == ".json":
            try:
                json.loads(text)
            except json.JSONDecodeError as error:
                errors.append(f"Invalid JSON: {name}: {error}")
        if path.suffix == ".py":
            try:
                ast.parse(text, filename=name)
            except SyntaxError as error:
                errors.append(f"Invalid Python: {name}: {error}")
        if path.suffix == ".md":
            for target in re.findall(r"\]\(([^\s)]+)\)", text):
                if re.match(r"(?:https?://|mailto:|#)", target):
                    continue
                local = target.split("#", 1)[0]
                if local and not (path.parent / local).exists():
                    errors.append(f"Broken local link in {name}: {target}")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    if errors:
        return 1
    print(f"Repository checks passed ({len(names)} files).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
