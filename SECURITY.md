# Security

## Reporting a vulnerability

Report a suspected vulnerability privately through GitHub's "Report a vulnerability" form on this repository, not in a public issue.

## Scope

The Fearless Series Planner is a local tool: `planner serve` listens on `127.0.0.1` unless `--host` says otherwise.
It reads the GRID data clone read-only and keeps derived data in the ignored `.cache/` directory.
The API has no accounts, so anyone who can reach the port can use it.

If you expose it beyond your own machine:

- Do not set `ANTHROPIC_API_KEY` on a public instance. Each prep brief is a paid model request; the server allows five new briefs a minute and answers a repeated request from memory, which limits the cost but does not remove it.
- Plans are CPU-bound; at most two run at once and further requests wait up to 20 seconds, then receive 503.
- Responses carry `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and a Content-Security-Policy. Put the app behind HTTPS and your own access controls.
- The browser loads champion names and icons from Riot's Data Dragon (`ddragon.leagueoflegends.com`); no other third-party host is contacted.

An optional Anthropic API key, kept in `.env`, enables the written prep brief; it is never sent anywhere except the model provider and never logged.

## Data

The GRID match data is licensed for the hackathon only.
If you find GRID data or anything derived from it in this repository's history, report it the same way so it can be removed.
