use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::os::unix::fs::OpenOptionsExt;
use tauri::Manager;

#[derive(Serialize, Deserialize)]
pub struct Event {
    kind: String,
    action: String,
    target: String,
    status: String,
    bytes: Option<i64>,
    count: Option<i64>,
}
#[derive(Serialize)]
pub struct Entry {
    id: i64,
    at: i64,
    #[serde(flatten)]
    event: Event,
}
fn init(db: &Connection) -> rusqlite::Result<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL DEFAULT(unixepoch()),
 kind TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,status TEXT NOT NULL,bytes INTEGER,n INTEGER);
 CREATE TRIGGER IF NOT EXISTS cap AFTER INSERT ON events BEGIN
 DELETE FROM events WHERE id <= NEW.id - 500; END;")
}
fn connect(app: &tauri::AppHandle) -> Result<Connection, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("history.sqlite3");
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW)
        .open(&path)
        .map_err(|e| e.to_string())?;
    let db = Connection::open_with_flags(
        path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE | rusqlite::OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )
    .map_err(|e| e.to_string())?;
    init(&db).map_err(|e| e.to_string())?;
    Ok(db)
}
fn add(db: &Connection, e: Event) -> rusqlite::Result<()> {
    db.execute(
        "INSERT INTO events(kind,action,target,status,bytes,n) VALUES(?,?,?,?,?,?)",
        params![e.kind, e.action, e.target, e.status, e.bytes, e.count],
    )?;
    Ok(())
}
fn list(db: &Connection) -> rusqlite::Result<Vec<Entry>> {
    let mut q =
        db.prepare("SELECT id,at,kind,action,target,status,bytes,n FROM events ORDER BY id DESC")?;
    q.query_map([], |row| {
        Ok(Entry {
            id: row.get(0)?,
            at: row.get(1)?,
            event: Event {
                kind: row.get(2)?,
                action: row.get(3)?,
                target: row.get(4)?,
                status: row.get(5)?,
                bytes: row.get(6)?,
                count: row.get(7)?,
            },
        })
    })?
    .collect()
}
#[tauri::command]
pub async fn history_list(app: tauri::AppHandle) -> Result<Vec<Entry>, String> {
    list(&connect(&app)?).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn history_add(app: tauri::AppHandle, event: Event) -> Result<(), String> {
    if event.target.len() > 1024
        || event.kind.len() > 32
        || event.action.len() > 32
        || event.status.len() > 20
    {
        return Err("invalid".into());
    }
    add(&connect(&app)?, event).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn history_clear(app: tauri::AppHandle, through: i64) -> Result<(), String> {
    connect(&app)?
        .execute("DELETE FROM events WHERE id<=?", [through])
        .map_err(|e| e.to_string())?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_limit_and_clear() {
        let db = Connection::open_in_memory().unwrap();
        init(&db).unwrap();
        for n in 1..=505 {
            add(
                &db,
                Event {
                    kind: "scan".into(),
                    action: "scan".into(),
                    target: String::new(),
                    status: "ok".into(),
                    bytes: Some(n),
                    count: None,
                },
            )
            .unwrap()
        }
        let rows = list(&db).unwrap();
        assert_eq!(rows.len(), 500);
        assert_eq!(rows[0].event.bytes, Some(505));
        db.execute("DELETE FROM events WHERE id<=?", [504]).unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
    }
}
