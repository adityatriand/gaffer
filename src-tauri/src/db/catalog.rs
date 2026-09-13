use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

use super::paths;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSummary {
    pub id: String,
    pub name: String,
    pub user_club_id: String,
    pub user_club_name: String,
    pub manager_name: String,
    pub season: i64,
    pub day: i64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub league_name: String,
}

fn open(root: &Path) -> Result<Connection, String> {
    let conn = Connection::open(paths::catalog_db_path(root))
        .map_err(|e| format!("open catalog: {e}"))?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS saves (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          user_club_id TEXT NOT NULL,
          user_club_name TEXT NOT NULL,
          manager_name TEXT NOT NULL,
          season INTEGER NOT NULL,
          day INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        ",
    )
    .map_err(|e| format!("catalog schema: {e}"))?;
    let _ = conn.execute(
        "ALTER TABLE saves ADD COLUMN league_name TEXT NOT NULL DEFAULT ''",
        [],
    );
    Ok(conn)
}

pub fn list_saves(root: &Path) -> Result<Vec<SaveSummary>, String> {
    let conn = open(root)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, user_club_id, user_club_name, manager_name, season, day, created_at, updated_at, league_name
             FROM saves ORDER BY updated_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(SaveSummary {
                id: row.get(0)?,
                name: row.get(1)?,
                user_club_id: row.get(2)?,
                user_club_name: row.get(3)?,
                manager_name: row.get(4)?,
                season: row.get(5)?,
                day: row.get(6)?,
                created_at: row.get(7)?,
                updated_at: row.get(8)?,
                league_name: row.get::<_, String>(9).unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn upsert_save(root: &Path, summary: &SaveSummary) -> Result<(), String> {
    let conn = open(root)?;
    conn.execute(
        "INSERT INTO saves (id, name, user_club_id, user_club_name, manager_name, season, day, created_at, updated_at, league_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name,
           user_club_id=excluded.user_club_id,
           user_club_name=excluded.user_club_name,
           manager_name=excluded.manager_name,
           season=excluded.season,
           day=excluded.day,
           updated_at=excluded.updated_at,
           league_name=excluded.league_name",
        params![
            summary.id,
            summary.name,
            summary.user_club_id,
            summary.user_club_name,
            summary.manager_name,
            summary.season,
            summary.day,
            summary.created_at,
            summary.updated_at,
            summary.league_name,
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_save(root: &Path, save_id: &str) -> Result<(), String> {
    let conn = open(root)?;
    conn.execute("DELETE FROM saves WHERE id = ?1", params![save_id])
        .map_err(|e| e.to_string())?;
    let path = paths::save_db_path(root, save_id);
    let wal = PathBuf::from(format!("{}-wal", path.display()));
    let shm = PathBuf::from(format!("{}-shm", path.display()));
    for p in [&path, &wal, &shm] {
        if p.exists() {
            std::fs::remove_file(p).map_err(|e| format!("delete save file: {e}"))?;
        }
    }
    Ok(())
}

pub fn get_setting(root: &Path, key: &str) -> Result<Option<String>, String> {
    let conn = open(root)?;
    let mut stmt = conn
        .prepare("SELECT value FROM settings WHERE key = ?1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
    match rows.next().map_err(|e| e.to_string())? {
        Some(row) => Ok(Some(row.get(0).map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

pub fn set_setting(root: &Path, key: &str, value: &str) -> Result<(), String> {
    let conn = open(root)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
