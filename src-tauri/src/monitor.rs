use serde_json::{Value, json};
use std::fs;
fn read(path: &str) -> String {
    fs::read_to_string(path)
        .unwrap_or_default()
        .trim()
        .to_owned()
}
fn temperature() -> Option<f64> {
    for e in fs::read_dir("/sys/class/hwmon").ok()?.flatten() {
        let p = e.path();
        if matches!(
            read(&format!("{}/name", p.display())).as_str(),
            "coretemp" | "k10temp" | "zenpower" | "cpu_thermal"
        ) && let Ok(t) = fs::read_to_string(p.join("temp1_input"))
        {
            return t.trim().parse::<f64>().ok().map(|v| v / 1000.);
        }
    }
    None
}

#[tauri::command]
pub async fn snapshot() -> Result<Value, String> {
    let stat = read("/proc/stat");
    let ticks: Vec<u64> = stat
        .lines()
        .next()
        .unwrap_or("")
        .split_whitespace()
        .skip(1)
        .take(8)
        .filter_map(|s| s.parse().ok())
        .collect();
    if ticks.len() < 5 {
        return Err("CPU".into());
    }
    let mem = read("/proc/meminfo");
    let kb = |key: &str| {
        mem.lines()
            .find_map(|l| l.strip_prefix(key))?
            .split_whitespace()
            .next()?
            .parse::<u64>()
            .ok()
            .map(|n| n * 1024)
    };
    let disk = rustix::fs::statvfs("/").map_err(|e| e.to_string())?;
    let (mut rx, mut tx) = (0u64, 0u64);
    for line in read("/proc/net/dev").lines() {
        if let Some((name, values)) = line.split_once(':') {
            if name.trim() == "lo" {
                continue;
            }
            let v: Vec<u64> = values
                .split_whitespace()
                .filter_map(|n| n.parse().ok())
                .collect();
            if v.len() > 8 {
                rx += v[0];
                tx += v[8]
            }
        }
    }
    let processes = fs::read_dir("/proc")
        .map_err(|e| e.to_string())?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().parse::<u32>().is_ok())
        .count();
    Ok(json!({
    "host":read("/proc/sys/kernel/hostname"),
    "os":read("/etc/os-release").lines().find_map(|l|l.strip_prefix("PRETTY_NAME=")).map(|v|v.trim_matches('"')),
    "kernel":read("/proc/sys/kernel/osrelease"),
    "uptime":read("/proc/uptime").split_whitespace().next().and_then(|n|n.parse::<f64>().ok()),
    "model":read("/proc/cpuinfo").lines().find(|l|l.starts_with("model name")).and_then(|l|l.split_once(':')).map(|(_,v)|v.trim()),
    "ticks":ticks.iter().sum::<u64>(),"idle":ticks[3]+ticks[4],"temp":temperature(),
    "ram":kb("MemTotal:"),"free":kb("MemAvailable:"),"swap":kb("SwapTotal:"),"swapFree":kb("SwapFree:"),
    "disk":disk.f_blocks*disk.f_frsize,"used":(disk.f_blocks-disk.f_bfree)*disk.f_frsize,
    "rx":rx,"tx":tx,"processes":processes
    }))
}
