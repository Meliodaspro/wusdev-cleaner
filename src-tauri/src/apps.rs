use crate::services::run;
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    path::Path,
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::State;

type Result<T> = std::result::Result<T, &'static str>;
const QUERY: &str = "/usr/bin/dpkg-query";
const SNAP_DIR: &str = "/var/lib/snapd/desktop/applications";
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct App {
    source: &'static str,
    id: String,
    name: String,
    icon: String,
    version: String,
    bytes: Option<u64>,
    protected: bool,
}
#[derive(Serialize)]
pub struct Preview {
    app: App,
    others: Vec<String>,
    token: Option<u64>,
}
#[derive(Default)]
pub struct Pending(Mutex<Session>);
#[derive(Default)]
struct Session {
    seq: u64,
    plan: Option<(App, Instant)>,
    busy: bool,
}
impl Session {
    fn begin(&mut self) -> Result<u64> {
        if self.busy {
            return Err("busy");
        }
        self.seq += 1;
        self.plan = None;
        Ok(self.seq)
    }
    fn discard(&mut self, token: u64) {
        if token == self.seq {
            self.plan = None
        }
    }
    fn take(&mut self, token: u64) -> Result<App> {
        if self.busy || token != self.seq {
            return Err("expired");
        }
        let (app, time) = self.plan.take().ok_or("expired")?;
        if time.elapsed() > Duration::from_secs(120) {
            return Err("expired");
        }
        self.busy = true;
        Ok(app)
    }
}
fn valid(id: &str) -> bool {
    id.len() > 1
        && id.len() < 200
        && id.as_bytes()[0].is_ascii_alphanumeric()
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"+.-".contains(&b))
        && !id.ends_with(['+', '-'])
}
fn desktop(text: &str) -> Option<(&str, Option<&str>)> {
    let entries: Vec<_> = text
        .lines()
        .map(str::trim)
        .skip_while(|l| *l != "[Desktop Entry]")
        .skip(1)
        .take_while(|l| !l.starts_with('['))
        .collect();
    let get = |prefix: &str| entries.iter().find_map(|l| l.strip_prefix(prefix));
    if get("Type=") != Some("Application")
        || get("Hidden=") == Some("true")
        || get("NoDisplay=") == Some("true")
    {
        return None;
    }
    Some((get("Name=")?.trim(), get("X-SnapInstanceName=")))
}
fn icon_name(text: &str) -> String {
    text.lines()
        .find_map(|l| l.strip_prefix("Icon="))
        .unwrap_or_default()
        .trim()
        .into()
}
fn load_icon(icon: &str) -> Option<String> {
    use base64::Engine;
    if icon.is_empty() {
        return None;
    }
    let paths = if icon.starts_with('/') {
        vec![icon.to_string()]
    } else if icon.contains('/') {
        return None;
    } else {
        vec![
            format!("/usr/share/icons/hicolor/64x64/apps/{icon}.png"),
            format!("/usr/share/icons/hicolor/48x48/apps/{icon}.png"),
            format!("/usr/share/icons/hicolor/scalable/apps/{icon}.svg"),
            format!("/usr/share/pixmaps/{icon}.png"),
        ]
    };
    for path in paths {
        let Ok(file) = fs::canonicalize(path) else {
            continue;
        };
        if !["/usr/share/icons", "/usr/share/pixmaps", "/snap"]
            .iter()
            .any(|root| file.starts_with(root))
        {
            continue;
        }
        let Ok(pix) = gdk_pixbuf::Pixbuf::from_file_at_scale(&file, 80, 80, true) else {
            continue;
        };
        let png = pix.save_to_bufferv("png", &[]).ok()?;
        return Some(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png)
        ));
    }
    None
}
fn protected(id: &str) -> bool {
    [
        "wusdev-cleaner",
        "snapd",
        "gnome-shell",
        "gnome-control-center",
        "gnome-terminal",
        "gnome-session",
        "gnome-initial-setup",
        "network-manager",
        "nautilus",
        "ubuntu-desktop",
        "systemd",
        "polkit",
        "dbus",
        "apt",
        "dpkg",
        "update-manager",
        "software-properties",
        "xdg-desktop",
        "gdm",
        "xwayland",
        "ibus",
        "python3",
        "im-config",
        "language-selector",
        "linux-image",
        "linux-headers",
    ]
    .iter()
    .any(|s| id.starts_with(s))
}
fn debs() -> Result<Vec<App>> {
    let owners = run(QUERY, &["-S", "/usr/share/applications/*.desktop"], 15)?;
    let mut names = BTreeMap::new();
    for line in owners.lines() {
        let Some((id, path)) = line.split_once(": ") else {
            continue;
        };
        if !valid(id) || Path::new(path).parent() != Some(Path::new("/usr/share/applications")) {
            continue;
        }
        let Ok(text) = fs::read_to_string(path) else {
            continue;
        };
        if let Some((name, None)) = desktop(&text) {
            names
                .entry(id)
                .or_insert((name.to_string(), icon_name(&text)));
        }
    }
    let db = run(
        QUERY,
        &[
            "-W",
            r"-f=${binary:Package}\t${Version}\t${Installed-Size}\t${Essential}\t${Protected}\t${Priority}\t${db:Status-Abbrev}\n",
        ],
        15,
    )?;
    let mut apps = vec![];
    for line in db.lines() {
        let cols: Vec<_> = line.split('\t').collect();
        if let [id, version, kb, essential, protect, priority, status] = cols.as_slice()
            && status.as_bytes().get(1) == Some(&b'i')
            && let Some((name, icon)) = names.remove(id)
        {
            apps.push(App {
                source: "DEB",
                id: id.to_string(),
                name,
                icon,
                version: version.to_string(),
                bytes: kb.parse::<u64>().ok().and_then(|n| n.checked_mul(1024)),
                protected: protected(id)
                    || *status != "ii "
                    || *essential == "yes"
                    || *protect == "yes"
                    || !matches!(*priority, "optional" | "extra"),
            });
        }
    }
    Ok(apps)
}
fn snaps() -> Result<Vec<App>> {
    let mut rows = BTreeMap::new();
    let entries = match fs::read_dir(SNAP_DIR) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(_) => return Err("denied"),
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|v| v.to_str()) != Some("desktop") {
            continue;
        }
        let Ok(text) = fs::read_to_string(path) else {
            continue;
        };
        let Some((name, Some(id))) = desktop(&text) else {
            continue;
        };
        if !valid(id)
            || !id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            continue;
        }
        let Ok(revision) = fs::read_link(format!("/snap/{id}/current")) else {
            continue;
        };
        let Some(rev) = revision
            .to_str()
            .filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()))
        else {
            continue;
        };
        let desc =
            fs::read_to_string(format!("/snap/{id}/{rev}/meta/snap.yaml")).unwrap_or_default();
        let version = desc
            .lines()
            .find_map(|l| l.strip_prefix("version: "))
            .unwrap_or("—");
        let bytes = fs::metadata(format!("/var/lib/snapd/snaps/{id}_{rev}.snap"))
            .ok()
            .map(|m| m.len());
        rows.entry(id.to_string()).or_insert(App {
            source: "Snap",
            name: name.into(),
            icon: icon_name(&text),
            id: id.into(),
            version: format!("{version} (rev {rev})"),
            bytes,
            protected: protected(id)
                || matches!(
                    id,
                    "snap-store" | "firmware-updater" | "ubuntu-desktop-bootstrap"
                ),
        });
    }
    Ok(rows.into_values().collect())
}
fn lookup(source: &str, id: &str) -> Result<App> {
    let rows = match source {
        "DEB" => debs()?,
        "Snap" => snaps()?,
        _ => return Err("invalid"),
    };
    rows.into_iter()
        .find(|app| app.id == id && !app.protected)
        .ok_or("changed")
}
fn impact(output: &str, id: &str) -> Result<Vec<String>> {
    let mut found = false;
    let mut others = vec![];
    for line in output.lines() {
        if line.starts_with("Inst ") || line.starts_with("Conf ") || line.starts_with("Purg ") {
            return Err("blocked");
        }
        if let Some(rest) = line.strip_prefix("Remv ") {
            let pkg = rest.split_whitespace().next().ok_or("blocked")?;
            if pkg == id {
                found = true
            } else {
                others.push(pkg.into())
            }
        }
    }
    if !found {
        return Err("blocked");
    }
    Ok(others)
}
fn simulate(app: &App) -> Result<Vec<String>> {
    if app.protected || !valid(&app.id) {
        return Err("blocked");
    }
    if app.source == "Snap" {
        return Ok(vec![]);
    }
    let output = run(
        "/usr/bin/apt-get",
        &["--simulate", "remove", "--", &app.id],
        30,
    )?;
    impact(&output, &app.id)
}
fn command(app: &App) -> Result<[&str; 3]> {
    if !valid(&app.id) || app.protected {
        return Err("blocked");
    }
    match app.source {
        "DEB" => Ok(["/usr/bin/dpkg", "--remove", &app.id]),
        "Snap" => Ok(["/usr/bin/snap", "remove", &app.id]),
        _ => Err("invalid"),
    }
}
fn perform(app: App) -> Result<()> {
    let current = lookup(app.source, &app.id)?;
    if current != app || !simulate(&current)?.is_empty() {
        return Err("changed");
    }
    // Never interrupt dpkg with a generic subprocess timeout or request dependency cleanup.
    let status = Command::new("/usr/bin/pkexec")
        .args(command(&current)?)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|_| "missing")?;
    match status.code() {
        Some(0) => Ok(()),
        Some(126 | 127) => Err("denied"),
        _ => Err("failed"),
    }
}
#[tauri::command]
pub async fn applications() -> Result<Vec<App>> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut rows = debs()?;
        rows.extend(snaps()?);
        for app in &mut rows {
            app.icon = load_icon(&app.icon).unwrap_or_default()
        }
        Ok(rows)
    })
    .await
    .map_err(|_| "failed")?
}
#[tauri::command]
pub async fn preview_uninstall(
    pending: State<'_, Pending>,
    source: String,
    id: String,
    version: String,
) -> Result<Preview> {
    let token = pending.0.lock().map_err(|_| "busy")?.begin()?;
    let (app, others) = tauri::async_runtime::spawn_blocking(move || {
        let app = lookup(&source, &id)?;
        if app.version != version {
            return Err("changed");
        }
        let others = simulate(&app)?;
        Ok((app, others))
    })
    .await
    .map_err(|_| "failed")??;
    let mut state = pending.0.lock().map_err(|_| "busy")?;
    if state.seq != token {
        return Err("expired");
    }
    let token = if others.is_empty() {
        state.plan = Some((app.clone(), Instant::now()));
        Some(token)
    } else {
        None
    };
    Ok(Preview { app, others, token })
}
#[tauri::command]
pub fn discard_uninstall(pending: State<Pending>, token: u64) -> Result<()> {
    pending.0.lock().map_err(|_| "busy")?.discard(token);
    Ok(())
}
#[tauri::command]
pub async fn uninstall(pending: State<'_, Pending>, token: u64) -> Result<()> {
    let app = pending.0.lock().map_err(|_| "busy")?.take(token)?;
    let result = tauri::async_runtime::spawn_blocking(move || perform(app)).await;
    pending.0.lock().map_err(|_| "busy")?.busy = false;
    result.map_err(|_| "failed")?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> App {
        App {
            source: "DEB",
            name: "Demo".into(),
            version: "1".into(),
            bytes: Some(1024),
            id: "demo-app".into(),
            protected: false,
            icon: String::new(),
        }
    }
    #[test]
    fn hidden_launchers() {
        assert_eq!(
            desktop(
                "[Desktop Entry]\nName=Visible\nType=Application\n[Desktop Action A]\nName=Other"
            ),
            Some(("Visible", None))
        );
        assert!(
            desktop("[Desktop Entry]\nType=Application\nName=Hidden\nNoDisplay=true").is_none()
        );
    }
    #[test]
    fn dependency_guard() {
        assert_eq!(
            impact("Remv demo-app [1]\nRemv desktop [1]", "demo-app").unwrap(),
            vec!["desktop"]
        );
        assert!(impact("Remv demo-app [1]\nInst other [2]", "demo-app").is_err());
        assert!(impact("unknown", "demo-app").is_err());
        assert!(impact("Remv demo-app [1]", "demo-app").unwrap().is_empty());
    }
    #[test]
    fn exact_commands() {
        let mut app = sample();
        assert_eq!(
            command(&app).unwrap(),
            ["/usr/bin/dpkg", "--remove", "demo-app"]
        );
        app.source = "Snap";
        assert_eq!(
            command(&app).unwrap(),
            ["/usr/bin/snap", "remove", "demo-app"]
        );
        app.protected = true;
        assert!(command(&app).is_err());
        for bad in ["-r", "../test", "a b", "pkg+", "foo;bar", "pkg*"] {
            assert!(!valid(bad))
        }
        assert!(protected("gnome-shell"));
    }
    #[test]
    fn snap_preview_and_cancel() {
        let mut app = sample();
        app.source = "Snap";
        assert_eq!(
            desktop("[Desktop Entry]\nType=Application\nName=Demo\nX-SnapInstanceName=demo-app"),
            Some(("Demo", Some("demo-app")))
        );
        assert!(simulate(&app).unwrap().is_empty());
        let mut state = Session::default();
        let token = state.begin().unwrap();
        state.plan = Some((app, Instant::now()));
        state.discard(token);
        assert!(state.take(token).is_err());
    }
    #[test]
    fn single_use() {
        let mut s = Session::default();
        let first = s.begin().unwrap();
        s.plan = Some((sample(), Instant::now()));
        let second = s.begin().unwrap();
        assert!(s.take(first).is_err());
        s.plan = Some((sample(), Instant::now() - Duration::from_secs(125)));
        assert!(s.take(second).is_err());
        let token = s.begin().unwrap();
        s.plan = Some((sample(), Instant::now()));
        assert!(s.take(token).is_ok());
        assert!(s.begin().is_err());
        s.busy = false;
        assert!(s.take(token).is_err());
    }
}
