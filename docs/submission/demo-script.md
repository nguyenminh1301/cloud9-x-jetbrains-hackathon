# Demo video script

A script for the demo video. The video runs at most three minutes; this script ends at 2:58. Each row gives the time, what is on screen and what the narrator says.

The order follows what judges are told to look for: start with the problem, show something working within about 90 seconds, show one flow from start to end, and say plainly what works.

## Before recording

- Run `uv run planner setup` so the local database exists, and `uv run planner serve` with the built web UI.
- Record at 1920 by 1080 with the browser zoom set so that table text is readable.
- Choose a series for the replay that was played after 2026-04-01. The model never trained on those games, so the comparison between its prediction and the real pick is honest.
- Take the live flow and the replay from the real app. The only mock-up in the video is the spreadsheet in the first scene, and it uses invented values.
- Text in square brackets in the narration is filled in during rehearsal from what the app shows. Do not invent values.
- Film the Opponent dossier only from a build that contains it, and check that the page shows what its row below lists.
- Each row's narration is sized for about 150 words a minute. A timed take is still needed. If a take runs long, cut words from the narration and keep the screen actions.

## Script

| Time | On screen | Narrator says |
|---|---|---|
| 0:00 to 0:08 | A plain spreadsheet mock-up with champion names in columns, some crossed out, and a game-by-game grid. The values are invented. | "This is how a Fearless draft series is often prepared: in a spreadsheet." |
| 0:08 to 0:20 | The spreadsheet scrolls. A caption appears: "A champion played in one game is locked for both teams for the rest of the series." | "Under Fearless rules a champion picked once is gone for the rest of the series. Coaches track those shrinking pools by hand, across up to five games." |
| 0:20 to 0:28 | The Start page, with the line "Plan a whole Fearless series from real pro games." The cursor clicks "Start with Scout" in the coach card. | "This is the Fearless Series Planner. It runs on your own machine and reads real pro games. I take the coach path." |
| 0:28 to 0:42 | Scout. The cursor picks Cloud9 Kia, then an opponent. One role's pool table is in view, with games, win rate, comfort and last played for each champion. The page scrolls down to the map tempo box and the list "Most banned against them". | "Scout lists each team's real champion pools by role: games, win rate, comfort and when each champion was last played. Further down are the map tempo and the champions other teams ban against them." |
| 0:42 to 1:00 | Plan. The cursor sets a best of five with hard Fearless and opens the plan, which appears in about a second and a half. The series box, the comfort-left matrix and the recommendation cards are in view. The cursor stops on one card and its numeric reason. | "Plan simulates the rest of the series. The matrix shows how much comfort each team has left in each game. Each recommendation comes with its reason in numbers. This card says [champion, game and percentage as shown on the card]." |
| 1:00 to 1:11 | The cursor clicks the "Opponent dossier" button on the Plan page. The dossier opens as a printable page with the opponent's players and top champions, the bans against them, their draft tendencies, their map tempo and the plan's recommendations. Then the browser's print preview shows the same page laid out for paper. | "The Opponent dossier puts the opponent's players and top champions, the bans against them, their draft tendencies, map tempo and our recommendations on one printable page." |
| 1:11 to 1:30 | Series board in Live mode, with the same two teams. The cursor enters the recommended pick for game 1 from the keyboard. A cut, marked "sped up" on screen, jumps to the last pick of game 1 (the draft is 20 actions). The winner prompt appears and the cursor presses B or R. In game 2, the champion search shows a game 1 champion as "Locked: picked in game 1". The cursor clicks "Open the updated plan", which now covers game 2. | "On the board I enter the draft from the keyboard. After game one I record the winner. Every champion played in game one is now locked for both teams, and the plan has moved on to game two." |
| 1:30 to 1:42 | The Series board in Replay mode, before a series is chosen: the intro line "Replays use only games played before the series started" is visible. The cursor then chooses a series played after 2026-04-01. | "Now a real series. Replay mode uses only what was known before the series started, so the advice is what the planner would have said then." |
| 1:42 to 2:05 | The replay steps through a game. At each step the "Most likely next" list shows the model's five champions, and above it the line "Next in the real draft" shows the real pick or ban. The cursor stops on a step where the real champion is in the list. | "Here is the draft, one step at a time. The list is the model's five most likely champions for the team on the clock. The line above it is what the team really did. Here [champion] was in the list: a top-five hit. Some steps are misses, and you see those too." |
| 2:05 to 2:15 | The Fearless locks and the games list on the board, then the plan opened at this point of the series. | "The locks carry across games, and the plan shows what it would have recommended at this point." |
| 2:15 to 2:35 | Method page. The three steps (comfort, next action, simulation) are visible. Then the hold-out result: the window "Tuned before 2026-04-01, scored on 271 games after it", and the table with the model and the popularity baseline. The picks and bans rows of the table stay on screen. | "The Method page shows how the numbers are made. The model was tuned before 1 April 2026 and scored on 271 games after it. About 45 percent of real picks and bans were in its top five, against about 33 percent for a popularity baseline." |
| 2:35 to 2:53 | PyCharm with the backend open. A quick cut-in of the "pytest (backend)" run configuration with passing tests. Then the cProfile result for the simulator, held on screen long enough to read the repeated sort. Then the DuckDB connection in the database tool window, without rows or file paths. Then the build write-up `AI_SHOWCASE.md` in the editor. | "I built it in PyCharm: run configurations for the tests, a profile that showed a repeated sort in the simulator, and database tools for the DuckDB file. The write-up of how I built it is in the repository." |
| 2:53 to 2:58 | The Plan page with a recommendation card in view. The Riot Games notice at the bottom of the main panel is visible. The closing line is shown as text. | "Fearless Series Planner: one plan for the whole series." |

## Notes on what to claim

- Say what the app does today and show it. The recommendations are a statistical ranking from past games. They do not predict who wins, and the video does not suggest they do.
- A replay step where the real champion is in the model's five is a top-five hit. It does not mean the model predicted that pick exactly.
- The hold-out figures are the ones the Method page shows. If the model or the data changes, read them again from that page before recording. The picks-only and bans-only split stays on screen and is not spoken.
- The runtime figure for the plan is the measured one: a real best-of-five plan answers in about one and a half seconds.
- The GRID data is licensed for this hackathon. Show it only as the app displays it, and do not show raw data files, the data folder or file system paths.
