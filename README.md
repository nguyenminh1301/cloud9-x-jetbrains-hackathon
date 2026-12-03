# Fearless Series Planner

A local web app that helps professional League of Legends coaching staff plan a whole **Fearless Draft series**, not just one game.
Before a Bo3 or Bo5 it shows both teams' real champion pools from GRID match data, simulates how Fearless rules drain those pools game by game, and recommends which champions to ban, take early or save, each with the numbers behind it.
During the series it tracks every pick and updates the plan.

Built for the Cloud9 x JetBrains "Sky's The Limit 2026" hackathon, Category 2 (League of Legends: Macro Scouting & Draft Management).

## Status

Design approved; the Python backend scaffold with data-directory configuration and a CI job exists, and the data ingest is next.
The design is in [docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md](docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md).

## Data

The app reads the official hackathon GRID data from your own clone of the data repository, set with `STL_DATA_DIR` (see [.env.example](.env.example)).
The data is licensed for the hackathon only, so it is never bundled with or committed to this repository.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Source code is released under the [MIT License](LICENSE). The GRID match data keeps its own licence.

League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, Cloud9, GRID or JetBrains.
