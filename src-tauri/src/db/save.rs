use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::path::Path;

use super::paths;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  color TEXT NOT NULL,
  balance INTEGER NOT NULL,
  reputation INTEGER NOT NULL,
  stadium_capacity INTEGER NOT NULL,
  ticket_price INTEGER NOT NULL,
  formation TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  name TEXT NOT NULL,
  age INTEGER NOT NULL,
  nationality TEXT NOT NULL,
  position TEXT NOT NULL,
  pace INTEGER NOT NULL,
  shooting INTEGER NOT NULL,
  passing INTEGER NOT NULL,
  dribbling INTEGER NOT NULL,
  defending INTEGER NOT NULL,
  physical INTEGER NOT NULL,
  goalkeeping INTEGER NOT NULL,
  potential INTEGER NOT NULL,
  injury_proneness INTEGER NOT NULL,
  fitness INTEGER NOT NULL,
  sharpness INTEGER NOT NULL,
  morale INTEGER NOT NULL,
  form INTEGER NOT NULL,
  value INTEGER NOT NULL,
  wage INTEGER NOT NULL,
  is_starter INTEGER NOT NULL DEFAULT 0,
  squad_order INTEGER NOT NULL DEFAULT 0,
  injured_days INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fixtures (
  id TEXT PRIMARY KEY,
  season INTEGER NOT NULL,
  matchday INTEGER NOT NULL,
  home_club_id TEXT NOT NULL,
  away_club_id TEXT NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  home_goals INTEGER,
  away_goals INTEGER,
  played_on_day INTEGER
);
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  day INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS match_events (
  id TEXT PRIMARY KEY,
  fixture_id TEXT NOT NULL,
  minute INTEGER NOT NULL,
  kind TEXT NOT NULL,
  club_id TEXT,
  player_id TEXT,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sponsorships (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  name TEXT NOT NULL,
  weekly_income INTEGER NOT NULL,
  remaining_days INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS marketing (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  campaign TEXT NOT NULL,
  cost INTEGER NOT NULL,
  attendance_boost INTEGER NOT NULL,
  remaining_days INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0
);
"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameState {
    pub save_id: String,
    pub save_name: String,
    pub manager_name: String,
    pub user_club_id: String,
    pub season: i64,
    pub day: i64,
    pub clubs: Vec<Value>,
    pub players: Vec<Value>,
    pub fixtures: Vec<Value>,
    pub news: Vec<Value>,
    pub last_match_events: Vec<Value>,
    #[serde(default, flatten)]
    pub extra: serde_json::Map<String, Value>,
}

fn open(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| format!("open save: {e}"))?;
    conn.execute_batch(SCHEMA)
        .map_err(|e| format!("save schema: {e}"))?;
    Ok(conn)
}

fn i64_field(v: &Value, camel: &str, snake: &str) -> i64 {
    v.get(camel)
        .or_else(|| v.get(snake))
        .and_then(|x| x.as_i64())
        .unwrap_or(0)
}

fn str_field<'a>(v: &'a Value, camel: &str, snake: &str) -> String {
    v.get(camel)
        .or_else(|| v.get(snake))
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn bool_int(v: &Value, camel: &str, snake: &str) -> i64 {
    match v.get(camel).or_else(|| v.get(snake)) {
        Some(Value::Bool(b)) => {
            if *b {
                1
            } else {
                0
            }
        }
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0),
        _ => 0,
    }
}

pub fn write_state(root: &Path, state: &GameState) -> Result<(), String> {
    let path = paths::save_db_path(root, &state.save_id);
    let mut conn = open(&path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    tx.execute_batch(
        "DELETE FROM clubs;
         DELETE FROM players;
         DELETE FROM fixtures;
         DELETE FROM news;
         DELETE FROM match_events;",
    )
    .map_err(|e| e.to_string())?;

    let json = serde_json::to_string(state).map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO meta (key, value) VALUES ('state_json', ?1)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![json],
    )
    .map_err(|e| e.to_string())?;

    for club in &state.clubs {
        tx.execute(
            "INSERT INTO clubs (id, name, short_name, color, balance, reputation, stadium_capacity, ticket_price, formation)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                str_field(club, "id", "id"),
                str_field(club, "name", "name"),
                str_field(club, "shortName", "short_name"),
                str_field(club, "color", "color"),
                i64_field(club, "balance", "balance"),
                i64_field(club, "reputation", "reputation"),
                i64_field(club, "stadiumCapacity", "stadium_capacity"),
                i64_field(club, "ticketPrice", "ticket_price"),
                str_field(club, "formation", "formation"),
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    for player in &state.players {
        tx.execute(
            "INSERT INTO players (
                id, club_id, name, age, nationality, position,
                pace, shooting, passing, dribbling, defending, physical, goalkeeping,
                potential, injury_proneness, fitness, sharpness, morale, form, value, wage,
                is_starter, squad_order, injured_days
             ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24)",
            params![
                str_field(player, "id", "id"),
                str_field(player, "clubId", "club_id"),
                str_field(player, "name", "name"),
                i64_field(player, "age", "age"),
                str_field(player, "nationality", "nationality"),
                str_field(player, "position", "position"),
                i64_field(player, "pace", "pace"),
                i64_field(player, "shooting", "shooting"),
                i64_field(player, "passing", "passing"),
                i64_field(player, "dribbling", "dribbling"),
                i64_field(player, "defending", "defending"),
                i64_field(player, "physical", "physical"),
                i64_field(player, "goalkeeping", "goalkeeping"),
                i64_field(player, "potential", "potential"),
                i64_field(player, "injuryProneness", "injury_proneness"),
                i64_field(player, "fitness", "fitness"),
                i64_field(player, "sharpness", "sharpness"),
                i64_field(player, "morale", "morale"),
                i64_field(player, "form", "form"),
                i64_field(player, "value", "value"),
                i64_field(player, "wage", "wage"),
                bool_int(player, "isStarter", "is_starter"),
                i64_field(player, "squadOrder", "squad_order"),
                i64_field(player, "injuredDays", "injured_days"),
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    for fx in &state.fixtures {
        tx.execute(
            "INSERT INTO fixtures (id, season, matchday, home_club_id, away_club_id, played, home_goals, away_goals, played_on_day)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                str_field(fx, "id", "id"),
                i64_field(fx, "season", "season"),
                i64_field(fx, "matchday", "matchday"),
                str_field(fx, "homeClubId", "home_club_id"),
                str_field(fx, "awayClubId", "away_club_id"),
                bool_int(fx, "played", "played"),
                fx.get("homeGoals").or_else(|| fx.get("home_goals")).and_then(|x| x.as_i64()),
                fx.get("awayGoals").or_else(|| fx.get("away_goals")).and_then(|x| x.as_i64()),
                fx.get("playedOnDay").or_else(|| fx.get("played_on_day")).and_then(|x| x.as_i64()),
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    let mut seen_news = HashSet::new();
    for item in &state.news {
        let id = str_field(item, "id", "id");
        if id.is_empty() || !seen_news.insert(id.clone()) {
            continue;
        }
        tx.execute(
            "INSERT INTO news (id, day, title, body) VALUES (?1,?2,?3,?4)",
            params![
                id,
                i64_field(item, "day", "day"),
                str_field(item, "title", "title"),
                str_field(item, "body", "body"),
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    for ev in &state.last_match_events {
        let id = str_field(ev, "id", "id");
        if id.is_empty() {
            continue;
        }
        tx.execute(
            "INSERT INTO match_events (id, fixture_id, minute, kind, club_id, player_id, text)
             VALUES (?1,?2,?3,?4,?5,?6,?7)
             ON CONFLICT(id) DO UPDATE SET
               fixture_id=excluded.fixture_id,
               minute=excluded.minute,
               kind=excluded.kind,
               club_id=excluded.club_id,
               player_id=excluded.player_id,
               text=excluded.text",
            params![
                id,
                str_field(ev, "fixtureId", "fixture_id"),
                i64_field(ev, "minute", "minute"),
                str_field(ev, "kind", "kind"),
                ev.get("clubId").or_else(|| ev.get("club_id")).and_then(|x| x.as_str()),
                ev.get("playerId").or_else(|| ev.get("player_id")).and_then(|x| x.as_str()),
                str_field(ev, "text", "text"),
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn read_state(root: &Path, save_id: &str) -> Result<GameState, String> {
    let path = paths::save_db_path(root, save_id);
    if !path.exists() {
        return Err("Save file not found".into());
    }
    let conn = open(&path)?;
    let json: String = conn
        .query_row("SELECT value FROM meta WHERE key = 'state_json'", [], |row| {
            row.get(0)
        })
        .map_err(|e| format!("read state_json: {e}"))?;
    serde_json::from_str(&json).map_err(|e| format!("parse state: {e}"))
}
