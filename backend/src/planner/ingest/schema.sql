CREATE TABLE series (series_id VARCHAR PRIMARY KEY, league VARCHAR, event VARCHAR, stage VARCHAR,
  scheduled_start TIMESTAMPTZ, format VARCHAR);
CREATE TABLE games (game_id VARCHAR PRIMARY KEY, series_id VARCHAR, game_number INTEGER, session INTEGER,
  patch VARCHAR, started_at TIMESTAMPTZ, blue_team_id VARCHAR, red_team_id VARCHAR,
  winner_team_id VARCHAR, valid BOOLEAN, first_team_id VARCHAR);
CREATE TABLE teams (team_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE players (player_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE champions (champion_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE roster (game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, champion_id VARCHAR,
  slot INTEGER, role VARCHAR, role_source VARCHAR);
CREATE TABLE draft_actions (game_id VARCHAR, seq INTEGER, action VARCHAR, team_id VARCHAR, champion_id VARCHAR);
CREATE TABLE objectives (game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, kind VARCHAR,
  target VARCHAR, game_time_s DOUBLE);
CREATE TABLE kills (game_id VARCHAR, game_time_s DOUBLE, killer_player_id VARCHAR, killer_team_id VARCHAR,
  victim_player_id VARCHAR, victim_team_id VARCHAR, x DOUBLE, y DOUBLE, assister_ids VARCHAR[]);
CREATE TABLE ingest_notes (kind VARCHAR, series_id VARCHAR, game_id VARCHAR, detail VARCHAR);
