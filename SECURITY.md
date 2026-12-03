# Security

## Reporting a vulnerability

Report a suspected vulnerability privately through GitHub's "Report a vulnerability" form on this repository, not in a public issue.

## Scope

The Fearless Series Planner runs on the user's own machine and listens on the local machine only.
It reads the GRID data clone read-only and keeps derived data in the ignored `.cache/` directory.
An optional Anthropic API key, kept in `.env`, enables the written prep brief; it is never sent anywhere except the model provider and never logged.

## Data

The GRID match data is licensed for the hackathon only.
If you find GRID data or anything derived from it in this repository's history, report it the same way so it can be removed.
