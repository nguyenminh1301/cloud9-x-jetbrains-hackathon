# AI workflow showcase

This is the entry for the Best AI-Powered Workflow Story prize. It describes how the Fearless Series Planner was built by one person directing several coding agents and a set of JetBrains tools, what that setup caught, and what it did not.

The source material is the private dated workflow log kept during the project. Every number below comes from that log. The log records tools, models and findings but not hours, token counts or costs, so this document makes no claim about speed or cost. It contains no raw match records.

## The short version

The prep brief is an optional written summary that may only repeat numbers the planner computed. Its number check passed a sign flip: `+38%` against `−38%`. The log notes that the author's own tests did not imagine this class of defect. A read-only review by a model from a different family found it, and the same review reported 14 findings in total, of which 13 were confirmed and fixed before the pull request. The sections below list more cases like this one.

How the work was organised:

- Claude Code, the lead agent, ran in the Claude desktop app. It planned the work, wrote a brief for every delegated task, reviewed the results, ran the checks and wrote parts such as the series simulator.
- Junie and Kiro took the delegated tasks. Claude Code first called them through their command-line tools; later the owner opened the tasks as JetBrains Air sessions in PyCharm and pasted Claude Code's briefs into them.
- Reviews crossed model families: code written by one model was reviewed by another.
- The log records delegated diffs going through review, then tests, then PyCharm inspections.
- From the series board work on, the policy was to give second-opinion reviews to a model from a different family than the author's.
- The owner made the product decisions and rejected work that did not fit.

## How the work was split

| Who | What they did |
|---|---|
| Owner | Product decisions: the design direction, the six languages with English as the default, and calling the non-coach role "player". The owner rejected the first custom look of the interface and moved it to the owner's existing design language. |
| Claude Code (lead) | Brainstormed the design with the owner and wrote the approved spec and the plans for the data foundation, the simulator and Plan view, the series board and replay, and map tempo with the prep brief. Researched onboarding patterns and proposed the languages. Read the structure of the real feeds before planning. Wrote the feed reader and role inference, the as-of profiles, the next-action model and its hold-out evaluation, the series simulator, the Plan view, the series board and replay, and the prep brief. Timed several delegated routes on the real database. |
| Claude subagents (Sonnet and Opus 5.5) | Implemented single tasks from a specified interface: the keyboard champion search (Sonnet), and in the onboarding work the recommendation reasons as data, routes and saved state, the Start page, the player tour and the five translations. Several also reviewed tasks read-only. |
| Junie | Well-specified tasks: the backend scaffold, the metadata loader, the profile API, the Fearless rule engine, the rules and prediction API, the plan endpoint, the historical series API, the map tempo profile and route, and the catalogue of interface strings. The log records test-first work on the scaffold, the metadata loader, the historical series API and the map tempo profile. Junie also reviewed the series board, the prep brief and three onboarding tasks. |
| Kiro | Small, bounded tasks: the agent guidelines in `.junie/guidelines.md`, the worktree rule in both instruction mirrors, a section of the workflow log, the map tempo box in Scout, the coach checklist and the localized champion names. |
| JetBrains Air in PyCharm 2026.3 | The agent workspace in the IDE. Junie's sessions appear in Air's history, and the later work (the early-game map's interface, its fix rounds and a whole-branch review) ran as Air sessions with Kiro and Claude. |
| PyCharm 2026.3 | The IDE the backend was built in. Its MCP server gave Claude Code inspections, interpreter set-up, run configurations and database connections. A cProfile run read in the IDE found a hot spot in the simulator. |

How the work moved between tools: Claude Code planned in the Claude desktop app and wrote each task as a brief file in the private workspace. Early on it called Junie and Kiro directly from the command line; later the owner opened each task in JetBrains Air, picked the agent there and pasted the brief, so the work and its review stayed visible in the IDE. Claude Code then checked every result with the tests, the running app and, through PyCharm's MCP server, the IDE's own tools.

### Models by task

The aim was to pick the model per task so that quality was good without overspending. The log has no cost data, so it cannot show how well that worked.

- Junie ran `claude-sonnet-5-5` at medium effort at first, then at high effort for the map tempo and string catalogue tasks. It ran `gemini-4-carbon` at high effort for the historical series API and `gpt-6.2-astra` for reviews, at high effort where the log gives the setting.
- Kiro ran `claude-haiku-5.5` for the guidelines, the worktree rule and the log section, and `claude-sonnet-5.5` for the interface tasks.
- Claude subagents ran Sonnet or Opus 5.5. Opus 5.5 did the player tour, the translations, several task reviews and the last two fix rounds of the Start page. Claude Code ran the final whole-branch review on Opus 5.5.
- From the series board work on, each delegated task named its model by its measured strength, whatever the vendor: a strong model for hard work, a sufficient one for routine work, and a model from a different family for second-opinion reviews.
- From the same point, tasks that read the real GRID data stayed with Claude Code, whose training opt-out was confirmed. The map tempo task is a logged case: Junie worked on hand-written rows and was not allowed to read the database.

### Tools the log does not cover

The log does not record work in DataGrip or WebStorm either, so this document makes no claim about them. The DuckDB data source was created and used through PyCharm. The README mentions the shared "frontend dev" and "frontend test" run configurations.

## How context was given

The project keeps its shared memory in files that agents read at the start of a task.

- **A binding spec.** The approved design in the private workspace fixes the audience, the requirement IDs and the constraints. Plans and branches refer to those IDs.
- **Plans with done-criteria.** The features have plans in the private workspace, and several features can share one plan. A plan names the files, the test-first steps, the interfaces and the checks. Claude Code wrote the plans listed in the table above from the spec.
- **Decision records.** A choice made after the spec was approved goes into a decision record, so no agent has to rediscover it. Examples are the role inference and the rule that draft priority is separate from side.
- **Rules files.** `AGENTS.md` and the mirrored `.agents/` and `.claude/` rules cover scope, naming, the Git policy and the data licence. `.junie/guidelines.md` summarises the main rules for Junie and points to the rest. Kiro wrote it from a tight brief, touched no other file and needed no corrections.
- **Briefs.** A brief for a delegated task names the branch, the files, the commit message and what is off-limits. The log records that tight briefs worked well, and that splitting work across agents works best when each brief names the exact files, interfaces and checks.
- **Reports of what was skipped.** Agents were asked to say what they had not done. Junie's notes on the map tempo route said it had not timed the route on the real database, because it was not allowed to read it. Claude Code then timed it.
- **Data checks before planning.** Claude Code read only the structure of the real feeds and measured facts that changed the plans:
  - GRID leaves player roles empty and roster order is unreliable, so the plan gained a role-inference task with a measurable acceptance threshold.
  - The red side drafts first in 240 games in 2026, because side and the right to draft first are chosen separately. This became decision record 0002 and an amendment to the spec.
- **Git worktrees.** Once the owner allowed worktrees, Claude Code ran three lines of work at once: the API branch in the main checkout, and the board and replay branches in their own worktrees. The map tempo and prep brief work was split into three pull requests that ran in parallel in the main checkout and two worktrees.

## Data licence handling

The GRID licence requires training and retention opt-outs for any AI tool that processes the data. The log records these settings as switched off before any agent touched the data:

- PyCharm: "Send detailed code-related data" is off, which covers JetBrains AI and Junie.
- Kiro: "Content collection for service improvement" and "Usage analytics and performance metrics" are off.
- Claude: "Help improve our AI models" is off.

The log records no live call to the Anthropic API for the optional prep brief. A dry run with a stand-in client built the facts from the real database on the owner's machine. This section describes what the log records. It is not an audit of every transfer.

## How the agents reviewed each other

The reviews below were read-only. The log also records a policy from the series board work on: second opinions go to a model from a different family than the author's.

### Defects found by reviewers

| Reviewer | Reviewed | What it found |
|---|---|---|
| Claude Code review subagent | The series simulator, against the spec | Five defects, all confirmed and fixed before merge: saves that cost nothing; bans on roles that were already filled; random draws drifting between baseline and candidate; unvalidated winners; saves offered for a finished draft. |
| Claude Code review session (Sonnet) | The Plan view, before commit | Eight issues, all fixed before commit, including a team that could be chosen as its own opponent, colour-only low-comfort cues, and a skeleton flashing on every control change. |
| Junie (`gpt-6.2-astra`, high effort) | The series board | Eight findings. One was the pending API pull request. The other seven were confirmed and fixed before the pull request: typing was lost while the next step loaded; swapping sides twice changed draft priority; changing the format silently erased a recording; the plan said nothing was locked after game 1; focus was not moved to the winner prompt; and two tests were too weak to catch these. |
| Junie (`gpt-6.2-astra`, high effort) | The prep brief and its number check | Fourteen findings. Thirteen were confirmed and fixed. They included a sign flip passing the check (`+38%` against `−38%`), scores, fractions and spelled-out numbers passing, digits in team names counting as facts, an inherited `ANTHROPIC_BASE_URL` that could redirect the request, cut-off answers treated as success, and a brief that outlived its plan. One finding was declined with a reason: making the brief read the scout filters would make it disagree with the plan it summarises. |
| Junie (`gpt-6.2-astra`) | Saved state and routes | A replay step saved as the live series, found by running the real provider in memory with a synthetic replay. Also: returning to Live erased the recording, and Back and Forward did not move between pages. |
| Junie (`gpt-6.2-astra`) | The Start page and the player replay tour | A tour that could describe the wrong series, and keyboard shortcuts that could change the replay while the tour was open. |
| Claude subagent (Sonnet 5.5) | Localized champion names | The task used the `es_ES` locale instead of the Latin American `es_MX` that the spec asks for. |
| Claude Code (Opus 5.5) | The whole onboarding and languages branch | No blocking issue and two small defects, fixed in one commit. |

Some of these reviews were Claude models reviewing work by Claude models. The cases from another family are the Junie reviews with `gpt-6.2-astra`. In the prep brief and the saved series state, that reviewer found cases that the author's tests had not covered.

### Checks that were not reviews

- **Real data against the code.** The first full build labelled a jungler as support for one team, because junglers also kill few lane minions. The fix picks the jungler first. After it, 250 of 251 players keep one role.
- **Real data against the rules.** Junie's real-data check of the Fearless rule engine found 2 of 1,684 games recorded out of the standard order. It reported them and did not loosen the rules to hide them.
- **Real data against fixtures.** Measuring the draft order exposed a bug in the test fixtures, which alternated drafters by parity. The fixtures now follow the real standard order.
- **CI.** The Windows job caught a portability bug: Windows has no IANA time-zone database, so DuckDB timestamps failed. The `tzdata` package is now installed on Windows only.
- **PyCharm inspections.** `lint_files` caught an unused import and loose types in the feed reader before review. Later passes caught mutable default query parameters and shadowed names.
- **A cProfile run read in PyCharm.** It showed the opponent's ban list being re-sorted on every step. Sorting it once per team cut a real Bo5 plan from 1.6 s to 1.0 s at 96 playouts.
- **A browser check.** Claude Code entered bans by keyboard in the desktop app's built-in browser and stepped through a 3 to 0 replay on the real database. It also checked the Vietnamese Start page, tour and Method focus, the Portuguese Plan page and the Spanish series board.
- **A message check.** Claude Code removed an agent-attribution sentence from a pull request text, as the repository rules require.

### Measured on the real database

The log reports the measurements below, made on the real database. Claude Code timed the profile API, the draft prediction route, the series routes and the map tempo route. The log does not say who timed the plan endpoint.

| What | Result |
|---|---|
| A team pool from the profile API | About 33 ms |
| `POST /api/draft/next` | 45 to 170 ms per call |
| Listing 500 series | 0.13 s |
| One series | 0.04 s |
| Map tempo for one team | 0.03 s |
| `POST /api/plan` for a real Bo5 | About 1.5 s |

## What did not work

- **The first inspection pass was wrong.** PyCharm reported a false "unexpected argument" because no interpreter was set. Claude Code attached the backend's uv environment through `configure_python_interpreter`, and after that the inspections were clean.
- **A "duplicate" that was not.** An inspection reported a 126-line duplicate. It was a stale draft in the private workspace, which was removed.
- **The first interface look.** The owner rejected the first custom look. The interface moved to the owner's design language, and the approved canvas has four screens: Scout, Plan, Series board and Method.
- **Authors' tests missed what reviewers found.** The log's own observation is that read-only reviews by a separate agent found real defects that tests written by the same author had not caught.
- **The most coupled task needed five fix rounds.** The replay hand-off in the onboarding work took five fix rounds. Moving the last rounds to a stronger model closed it.
- **A wrong locale.** One task used `es_ES` although the spec says `es_MX`. A review caught it.
- **A delegated agent could not check the real data.** For the map tempo task Junie was not allowed to read the real database, so it could not time its own route. Claude Code timed it afterwards.
- **The prep brief has no live-use record.** The log shows a dry run with a stand-in client and a review of the number check. It shows no live call, so the quality of the written briefs is not judged here. The check only confirms that each number in a brief was computed. It does not confirm which claim a number supports.
- **No effort or cost data.** The log has no hours, token counts or costs, so nothing here compares the workflow with working alone.

## What was learned

- **Independent review catches what the author's tests miss.** The simulator, Plan view and series board reviews are the examples above.
- **A reviewer from a different model family found a class of defects.** In the prep brief it found cases in the number check that the author's tests did not imagine, and in the onboarding work it again found integration defects.
- **Name the exact files, interfaces and checks in each brief, and ask the agent to report what it skipped.** The second part kept a skipped check from being reported as done.
- **Look at the real data before implementing a feature.** The empty roles and the draft order by side changed the plans before the corresponding features were implemented.
- **Run delegated diffs through review, then tests, then IDE inspections.** The log observes that this sequence caught problems that a single pass would have missed.
- **Spend more on the coupled task.** The replay hand-off took five fix rounds, and a stronger model for the last rounds closed it.
- **Keep handoffs in files.** The spec, plans, decision records and rules files are how this project passed context between agents.

## Where to look

- The design spec and the implementation plans, kept in the private workspace.
- [.junie/guidelines.md](.junie/guidelines.md) and [AGENTS.md](AGENTS.md): the rules files agents load.
- `.idea/runConfigurations/`: the shared run configurations for the backend and the frontend.
- [README.md](README.md): how to run the app.
