<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo/fearless-horizontal-dark.svg">
    <img alt="Fearless Series Planner" src="docs/brand/logo/fearless-horizontal-light.svg" width="320">
  </picture>
</p>

# How Fearless Series Planner was built with AI agents and JetBrains tools

This is the write-up for the **Best AI-Powered Workflow Story** bonus prize.
It covers how one developer used PyCharm, DataGrip, Junie, JetBrains Air and other coding agents to build the app between 3 and 7 December 2026.
The [demo video](https://youtu.be/VsLbGuKVm1I) shows the same workflow from 1:03; this document gives the detail behind it.

## At a glance

| | |
|---|---|
| Build time | 5 days, solo |
| Merged pull requests | More than 50, each one with CI green on Linux and Windows |
| Commits | About 180, one line each |
| Agents | Claude Code (lead), Junie, Kiro, extra Claude Code sessions |
| IDEs | PyCharm (backend and frontend), DataGrip (DuckDB) |
| Rule | Every agent's work is reviewed by a *different* agent before it merges |

## The team

One person sets direction and approves designs. One lead agent plans and reviews. Several agents write code, each on a task sized and briefed for it.

```mermaid
flowchart TB
    O[Owner<br>direction, design approval, merges] --> L
    L[Claude Code: lead<br>spec, plans, briefs, hard code, review]
    L -->|brief| J[Junie<br>feature tasks, second-opinion reviews]
    L -->|brief| K[Kiro<br>frontend tasks, small chores]
    L -->|brief| C[Claude Code sessions<br>subagents, fixes, read-only reviews]
    J --> R{Review by a<br>different agent}
    K --> R
    C --> R
    R --> CI[CI on Linux and Windows] --> M[Merge into develop]
    P[PyCharm MCP server<br>tests, inspections, run configs, DB] -.-> L
    P -.-> J
```

- **Claude Code** is the lead. It wrote the design and every implementation plan, worked out the hard parts itself (feed ingest, role inference, the next-action model, the series simulator), wrote a brief for each delegated task, and reviewed every diff.
- **Junie** took well-specified feature tasks: the metadata loader, the profile and plan APIs, the Fearless rule engine, map tempo, the historical series API and the translation catalogue. It also ran second-opinion reviews with a model from a different family than the author's.
- **Kiro** took frontend tasks (the map tempo box, the coach checklist, localized champion names, the game-card selection shown in the video) and small chores such as the agent guidelines and parts of this log.
- **Extra Claude Code sessions** worked as subagents on focused pieces, applied review fixes, and ran read-only reviews.

## Two phases, told as they happened

**Days 1 to 4: agents from the command line.**
Claude Code ran in the Claude desktop app. It handed tasks to Junie and Kiro through their command-line tools and reviewed what came back. PyCharm was open alongside, and its MCP server let the agents use the IDE's own tools. Air was first used on 4 December for a read-only Claude Code review of the Plan view.

**Later in the build: every task in JetBrains Air.**
Each task became its own Air session inside PyCharm. The owner opened the session, pasted the brief, and watched the agent's diff next to the code. The review and the fix each ran in a separate session. The video's workflow scenes are screen recordings of this phase.

## The loop: brief → agent → review → fix → CI → merge

### 1. A short brief

Every delegated task starts as a brief of about forty lines with the same sections:

| Section | What it fixes in advance |
|---|---|
| Problem | What the user sees today, in one or two sentences |
| Change | The files to touch and the props or functions they gain |
| Tests (write first) | The tests that must fail before the change and pass after it |
| Checks | The exact commands to run |
| Git | Branch name, the one-line commit message, the changelog line |
| Off-limits | The GRID data, unrelated folders, and "report anything you skipped" |

Naming the files and the off-limits area is what lets several agents work at the same time without touching each other's files.
The last line matters too: agents that are asked to report what they skipped do so, instead of presenting a skipped check as done.

### 2. The agent writes the tests and the code

The agent works test-first in its own branch, or in its own Git worktree when tasks run in parallel. It ends with a report of what it changed and what it did not do.

### 3. A different agent tries to break it

A separate session reviews the branch read-only. Its job is to find defects, not to approve. When the author was a Claude model, the reviewer was often Junie running `gpt-6.2-astra`, because a reviewer from another model family imagines failures the author's own tests did not.

### 4. Fix, check, merge

A new session fixes the confirmed findings and answers the rest with a reason. The pull request then needs every CI check green on Linux and Windows (backend tests, frontend type-check, tests and build, lint, and a repository check that blocks any GRID data file) before it merges.

## A worked example: selecting a game on the Plan page

This is the task shown in the video ([pull request #58](https://github.com/nguyenminh1301/cloud9-x-jetbrains-hackathon/pull/58)).

1. **Problem.** The five game cards on the Plan page looked like buttons but did nothing when clicked.
2. **Brief.** Claude Code wrote the brief: make each card a real button with `aria-pressed`, highlight the selected game's column in the comfort table, default to the next game, add the hint text in all six languages, write the tests first.
3. **Agent.** In an Air session, Kiro wrote the tests and the code, then reported what it changed and what it skipped.
4. **Review.** A Claude Code session reviewed the branch read-only and found **eight problems**, among them:
   - the selection did not reset when the rules preset or a team changed;
   - one render showed a game that was no longer in the plan;
   - the tests would still pass if the highlight or the reset were removed;
   - the selected state relied on colour alone;
   - the hint was not linked to the cards for screen readers;
   - the Korean and Vietnamese wording did not match the table title.
5. **Fix.** A new Claude Code session fixed all eight. All 307 frontend tests passed.
6. **Check and merge.** Keyboard focus was checked by hand in the running app, CI passed on Linux and Windows, and the pull request merged.

<p align="center">
  <img alt="The read-only review session in JetBrains Air inside PyCharm" src="docs/screenshots/air-review.jpg" width="900"><br>
  <em>The read-only review session in Air, inside PyCharm.</em>
</p>

<p align="center">
  <img alt="Pull request 58, merged with all checks passing" src="docs/screenshots/pull-request-checks.jpg" width="900"><br>
  <em>The merged pull request, with its checks.</em>
</p>

## What the independent reviews caught

Reviews by a second agent found real defects in almost every larger task. A few of them:

| Task | Found by | Defect |
|---|---|---|
| Series simulator | Claude Code review subagent | Saves that cost nothing; bans on roles already filled; random draws drifting between the baseline and the candidate, which made comparisons unfair |
| Plan view | Claude Code session in Air | A team could be chosen as its own opponent; low comfort shown by colour only; a loading skeleton flashing on every control change |
| Series board | Junie, `gpt-6.2-astra` | Typing lost while the next step loaded; swapping sides twice changed who drafts first; changing the format silently erased a recording |
| Saved state | Junie, `gpt-6.2-astra` | A replay step being saved as the live series |
| Translations | Claude Code review | Numbers inside translatable text, which would let a translation change a number; a test now rejects digits in every catalogue |

## How each JetBrains tool was used

### PyCharm

- **MCP server.** Enabled on day one, so the agents could call the IDE's own tools. Through it they set the backend's uv virtual environment as the project interpreter, ran inspections (`lint_files` caught an unused import and loose types before review), and created the read-only DuckDB data source.
- **Both halves of the code.** The Python backend and the React and TypeScript frontend were written and tested in PyCharm.
- **Shared run configurations** for the backend tests, `planner setup`, `planner serve` and the frontend dev server and tests, committed in [`.idea/runConfigurations`](.idea/runConfigurations), so a person and an agent run exactly the same commands.
- **Profiler.** A cProfile run read in the IDE showed the opponent's ban list being sorted again on every simulator step. Sorting it once per team cut a real best-of-five plan from 1.6 s to 1.0 s.
- **Inspections** caught mutable default query parameters and shadowed names in the API.

### DataGrip

The app's DuckDB file is opened read-only, so the IDE never locks it against the running server. It was used to check the tables the planner reads and the named SQL in `backend/src/planner/sql/`, with DuckDB set as the project SQL dialect so embedded SQL is checked and completed.

### Junie

Junie took about a dozen tasks and reviews. Its guidelines in [`.junie/guidelines.md`](.junie/guidelines.md) point it at the project rules instead of repeating them. Two behaviours stood out:
- it reported data problems instead of hiding them (the rule engine found 2 of 1,684 games recorded out of the standard draft order, and Junie listed them rather than loosening the rules);
- as a second-opinion reviewer on a different model family, it found classes of defects the author's tests had missed.

### JetBrains Air

Air kept each task in its own session, next to the code, so the brief, the agent's work, the diff and the review sat in one place. The read-only reviews, which caught the most defects, were easiest to run there: a new session, the branch, and the instruction to try to break it.

## Choosing the model for each task

Each delegated task named its model and effort explicitly, chosen by how hard the task was:

| Task | Agent and model |
|---|---|
| Hard: algorithms, the simulator, the model, cross-cutting design | Claude Code, Opus 5.5 |
| Medium: specified features, React components, API routes | Junie `claude-sonnet-5-5` or `gemini-4-carbon` at high effort; Kiro `claude-sonnet-5.5` |
| Easy: docs, configuration, small chores | Kiro `claude-haiku-5.5` |
| Second-opinion review | Junie `gpt-6.2-astra`, high effort, read-only |

The most coupled piece, the hand-off from the replay tour to the board, took five fix rounds; moving the last two rounds to a stronger model closed it.

## Keeping the licensed data safe

The GRID data is licensed for this hackathon only, so the workflow had guardrails from the start:

- Training and retention opt-outs were switched on in PyCharm (covering JetBrains AI and Junie), Kiro and Claude before any agent touched the data.
- Any task that reads the real data stays with Claude Code, whose opt-out is confirmed. Other agents worked on small hand-written fixtures.
- The data lives outside the repository. A repository check in CI fails if a data-like file is staged, and every brief lists the data as off-limits.
- Agents read only the structure of the feeds while planning, never copying rows into plans or logs.

## What worked, and what we would keep

- **A reviewer from a different agent or model family.** It found real defects in almost every larger task, defects the author's own tests had not imagined.
- **Briefs that name files, tests and limits.** They made parallel work safe and made each result quick to review.
- **"Report what you skipped."** It stopped skipped checks from being reported as done.
- **Measure, don't trust.** Every claim about speed or accuracy (the 1.5 s plan, the 45% top-five hit rate) was measured on the real database by the lead agent, not taken from an agent's summary.
- **Spend more where the work is coupled.** Cheap models handled chores well; tightly connected work needed the strongest model.
