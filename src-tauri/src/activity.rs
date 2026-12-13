use rustix::process::{Pid, PidfdFlags, Signal, pidfd_open, pidfd_send_signal};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, os::unix::fs::MetadataExt, sync::Mutex, time::Instant};

type Result<T> = std::result::Result<T, &'static str>;
#[derive(Serialize)]
pub struct Process {
    pid: i32,
    name: String,
    state: String,
    uid: u32,
    started: u64,
    rss: u64,
    cpu: Option<f64>,
    mine: bool,
    can_end: bool,
    #[serde(skip)]
    ticks: u64,
}
struct Sample {
    at: Instant,
    ticks: HashMap<(i32, u64), u64>,
}
#[derive(Default)]
pub struct Samples(Mutex<Option<Sample>>);

fn parse_stat(stat: &str, uid: u32, page: u64) -> Option<Process> {
    // comm can itself contain spaces and parentheses. Fields after ')' start at #3.
    let (prefix, fields) = stat.rsplit_once(')')?;
    let (pid, name) = prefix.split_once(" (")?;
    let pid = pid.parse::<i32>().ok()?;
    let f: Vec<_> = fields.split_whitespace().collect();
    let number = |i: usize| f.get(i)?.parse::<u64>().ok();
    let mine = uid == rustix::process::geteuid().as_raw();
    let state = f.first()?.to_string();
    let can_end = mine
        && uid != 0
        && pid > 1
        && pid as u32 != std::process::id()
        && !matches!(state.as_str(), "Z" | "X")
        && !matches!(
            name,
            "systemd"
                | "gnome-shell"
                | "dbus-daemon"
                | "dbus-broker"
                | "WebKitWebProces"
                | "WebKitNetworkPr"
        );
    Some(Process {
        pid,
        name: name.into(),
        state,
        uid,
        started: number(19)?,
        rss: number(21)?.checked_mul(page)?,
        ticks: number(11)?.checked_add(number(12)?)?,
        cpu: None,
        mine,
        can_end,
    })
}
fn read_process(pid: i32, page: u64) -> Option<Process> {
    let path = format!("/proc/{pid}");
    let uid = fs::metadata(&path).ok()?.uid();
    let stat = fs::read(format!("{path}/stat")).ok()?;
    parse_stat(&String::from_utf8_lossy(&stat), uid, page)
}
fn sample(samples: &Samples) -> Result<Vec<Process>> {
    let page = unsafe { libc::sysconf(libc::_SC_PAGESIZE) };
    let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
    if page <= 0 || hz <= 0 {
        return Err("invalid");
    }
    let mut last = samples.0.lock().map_err(|_| "busy")?;
    let mut next = Sample {
        at: Instant::now(),
        ticks: HashMap::new(),
    };
    let mut rows = vec![];
    for entry in fs::read_dir("/proc").map_err(|_| "denied")?.flatten() {
        let Ok(pid) = entry.file_name().to_string_lossy().parse() else {
            continue;
        };
        let Some(mut row) = read_process(pid, page as u64) else {
            continue;
        };
        let key = (pid, row.started);
        if let Some(prev) = last.as_ref()
            && let Some(t) = prev.ticks.get(&key)
        {
            let secs = next.at.duration_since(prev.at).as_secs_f64();
            if (0.1..=12.).contains(&secs) {
                row.cpu = Some(100. * row.ticks.saturating_sub(*t) as f64 / hz as f64 / secs)
            }
        }
        next.ticks.insert(key, row.ticks);
        rows.push(row);
    }
    *last = Some(next);
    Ok(rows)
}
#[tauri::command]
pub async fn processes(app: tauri::AppHandle) -> Result<Vec<Process>> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || sample(&app.state::<Samples>()))
        .await
        .map_err(|_| "failed")?
}
#[tauri::command]
pub fn terminate(pid: i32, started: u64, name: String) -> Result<()> {
    if pid <= 1 {
        return Err("denied");
    }
    // Pin the kernel identity before re-reading /proc so PID reuse cannot redirect the signal.
    let fd = pidfd_open(Pid::from_raw(pid).ok_or("invalid")?, PidfdFlags::empty())
        .map_err(|_| "changed")?;
    let p = read_process(pid, 1).ok_or("changed")?;
    if p.started != started || p.name != name {
        return Err("changed");
    }
    if !p.can_end {
        return Err("denied");
    }
    pidfd_send_signal(fd, Signal::TERM).map_err(|_| "denied")
}

#[derive(Serialize, Deserialize)]
pub struct Unit {
    unit: String,
    description: String,
    load: String,
    active: String,
    sub: String,
    #[serde(skip_deserializing)]
    actions: Vec<&'static str>,
}
const CTL: &str = "/usr/bin/systemctl";
fn scope(user: bool) -> &'static str {
    if user { "--user" } else { "--system" }
}
fn actions(u: &Unit) -> Vec<&'static str> {
    let name = u.unit.as_str();
    if u.load != "loaded"
        || !name.ends_with(".service")
        || name.starts_with('-')
        || name.contains('/')
        || name.contains(char::is_whitespace)
        || [
            "systemd",
            "dbus",
            "user@",
            "getty@",
            "polkit",
            "gnome-session",
            "org.gnome.Shell",
            "gdm",
            "display-manager",
            "NetworkManager",
            "ssh",
            "snapd",
            "accounts-daemon",
            "udisks",
            "logind",
            "initrd",
            "emergency",
            "rescue",
            "serial-getty",
            "poweroff",
            "reboot",
            "halt",
            "suspend",
            "hibernate",
        ]
        .iter()
        .any(|p| name.starts_with(p))
    {
        return vec![];
    }
    match (u.active.as_str(), u.sub.as_str()) {
        ("active", "running") => vec!["restart", "stop"],
        ("inactive", "dead") | ("failed", "failed") => vec!["start"],
        _ => vec![],
    }
}
fn fetch(user: bool) -> Result<Vec<Unit>> {
    let data = crate::services::run(
        CTL,
        &[
            scope(user),
            "list-units",
            "--type=service",
            "--all",
            "--output=json",
            "--no-pager",
        ],
        10,
    )?;
    let mut units: Vec<Unit> = serde_json::from_str(&data).map_err(|_| "invalid")?;
    for u in &mut units {
        u.actions = actions(u)
    }
    Ok(units)
}
#[tauri::command]
pub async fn units(user: bool) -> Result<Vec<Unit>> {
    tauri::async_runtime::spawn_blocking(move || fetch(user))
        .await
        .map_err(|_| "failed")?
}
#[tauri::command]
pub async fn unit_action(user: bool, unit: String, action: String, active: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let current = fetch(user)?
            .into_iter()
            .find(|u| u.unit == unit)
            .ok_or("changed")?;
        if current.active != active || !current.actions.contains(&action.as_str()) {
            return Err("changed");
        }
        crate::services::run(
            CTL,
            &[
                scope(user),
                "--no-pager",
                "--no-block",
                &action,
                "--",
                &unit,
            ],
            60,
        )?;
        Ok(())
    })
    .await
    .map_err(|_| "failed")?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stat_with_parentheses() {
        let p = parse_stat(
            "234 (test ) proc) S 1 0 0 0 0 0 0 0 0 0 30 5 0 0 0 0 0 0 457 900 11",
            0,
            4096,
        )
        .unwrap();
        assert_eq!(
            (p.name.as_str(), p.ticks, p.started, p.rss),
            ("test ) proc", 35, 457, 45056)
        );
        assert!(!p.can_end);
        assert!(parse_stat("12 (bad) R", 0, 4096).is_none());
    }
    #[test]
    fn pid_guards() {
        assert!(terminate(1, 0, String::new()).is_err());
        assert!(terminate(-1, 0, String::new()).is_err());
        let own = read_process(std::process::id() as i32, 1).unwrap();
        assert!(!own.can_end);
        assert_eq!(
            terminate(own.pid, own.started + 1, own.name),
            Err("changed")
        );
    }
    #[test]
    fn terminate_disposable_child() {
        use std::os::unix::process::ExitStatusExt;
        if rustix::process::geteuid().as_raw() == 0 {
            return;
        }
        let mut child = std::process::Command::new("/usr/bin/sleep")
            .arg("3")
            .spawn()
            .unwrap();
        let p = read_process(child.id() as i32, 1).unwrap();
        assert_eq!(
            terminate(p.pid, p.started + 1, p.name.clone()),
            Err("changed")
        );
        assert!(child.try_wait().unwrap().is_none());
        terminate(p.pid, p.started, p.name).unwrap();
        assert_eq!(child.wait().unwrap().signal(), Some(libc::SIGTERM));
    }
    #[test]
    fn unit_guards() {
        let mut u = Unit {
            unit: "demo.service".into(),
            description: String::new(),
            load: "loaded".into(),
            active: "active".into(),
            sub: "running".into(),
            actions: vec![],
        };
        assert_eq!(actions(&u), ["restart", "stop"]);
        u.active = "inactive".into();
        u.sub = "dead".into();
        assert_eq!(actions(&u), ["start"]);
        for name in [
            "--all.service",
            "systemd-logind.service",
            "dbus.service",
            "user@1000.service",
            "demo.timer",
            "demo.service other.service",
        ] {
            u.unit = name.into();
            assert!(actions(&u).is_empty())
        }
    }
}
