// Only local services. No shell, remote contexts, arbitrary CLI options or deletes.
use serde_json::{Value, json};
use std::{
    io::Read,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

type Result<T> = std::result::Result<T, &'static str>;
const DOCKER: &str = "/usr/bin/docker";
const CURL: &str = "/usr/bin/curl";
const LIMIT: u64 = 8 * 1024 * 1024;

pub(crate) fn run(binary: &str, args: &[&str], seconds: u64) -> Result<String> {
    let mut child = Command::new(binary)
        .args(args)
        .env_remove("DOCKER_CONTEXT")
        .env_remove("DOCKER_HOST")
        .env_remove("DOCKER_TLS_VERIFY")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "missing"
            } else {
                "denied"
            }
        })?;
    let start = Instant::now();
    let mut stdout = child.stdout.take().ok_or("failed")?.take(LIMIT + 1);
    let mut stderr = child.stderr.take().ok_or("failed")?.take(65536);
    let out = thread::spawn(move || {
        let mut buf = String::new();
        stdout.read_to_string(&mut buf).map(|_| buf)
    });
    let err = thread::spawn(move || {
        let mut buf = String::new();
        let _ = stderr.read_to_string(&mut buf);
        buf
    });
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if start.elapsed() < Duration::from_secs(seconds) => {
                thread::sleep(Duration::from_millis(30))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("timeout");
            }
        }
    };
    let text = out.join().map_err(|_| "failed")?.map_err(|_| "invalid")?;
    let error = err.join().unwrap_or_default().to_lowercase();
    if text.len() as u64 > LIMIT {
        return Err("limit");
    }
    if !status.success() {
        return Err(
            if error.contains("permission denied")
                || error.contains("authentication")
                || error.contains("access denied")
            {
                "denied"
            } else if error.contains("cannot connect")
                || error.contains("failed to connect")
                || error.contains("connection refused")
                || error.contains("no such file or directory")
            {
                "offline"
            } else if error.contains("timed out") {
                "timeout"
            } else {
                "failed"
            },
        );
    }
    Ok(text)
}
fn docker(args: &[&str], seconds: u64) -> Result<String> {
    let mut cmd = vec!["--host", "unix:///var/run/docker.sock"];
    cmd.extend(args);
    run(DOCKER, &cmd, seconds)
}
fn docker_rows(kind: &str) -> Result<Value> {
    let output = match kind {
        "containers" => docker(
            &[
                "ps",
                "-a",
                "--no-trunc",
                "--format",
                "{{.ID}}\t{{.Names}}\t{{.State}}\t{{.Image}}\t{{.Ports}}",
            ],
            10,
        )?,
        "images" => docker(
            &[
                "image",
                "ls",
                "--no-trunc",
                "--format",
                "{{.ID}}\t{{.Repository}}:{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}",
            ],
            10,
        )?,
        "volumes" => docker(
            &[
                "volume",
                "ls",
                "--format",
                "{{.Name}}\t{{.Driver}}\t{{.Scope}}",
            ],
            10,
        )?,
        _ => return Err("invalid"),
    };
    parse_rows(kind, &output)
}
fn parse_rows(kind: &str, output: &str) -> Result<Value> {
    let mut rows = vec![];
    for line in output.lines() {
        let fields: Vec<_> = line.split('\t').collect();
        rows.push(match (kind, fields.as_slice()) {
            ("containers", [id, name, state, image, ports]) => {
                json!({"id":id,"name":name,"state":state,"detail":image,"extra":ports})
            }
            ("images", [id, name, size, age]) => {
                json!({"id":id,"name":name,"state":size,"detail":age})
            }
            ("volumes", [name, driver, scope]) => {
                json!({"id":name,"name":name,"state":driver,"detail":scope})
            }
            _ => return Err("invalid"),
        });
    }
    Ok(Value::Array(rows))
}
fn ollama(endpoint: &str, body: Option<Value>) -> Result<Value> {
    let url = format!("http://127.0.0.1:11434/api/{endpoint}");
    let mut args = vec![
        "-q",
        "-fsS",
        "--noproxy",
        "*",
        "--connect-timeout",
        "3",
        "--max-time",
        "60",
        &url,
    ];
    let payload;
    if let Some(body) = body {
        payload = body.to_string();
        args.extend([
            "-H",
            "Content-Type: application/json",
            "--data-binary",
            &payload,
        ]);
    }
    let text = run(CURL, &args, if body_is_read(endpoint) { 10 } else { 65 })?;
    let value: Value = serde_json::from_str(&text).map_err(|_| "invalid")?;
    if value.get("error").is_some() {
        return Err("failed");
    }
    Ok(value)
}
fn body_is_read(endpoint: &str) -> bool {
    matches!(endpoint, "tags" | "ps")
}
fn models(tags: &Value, ps: &Value) -> Result<Value> {
    let loaded = ps["models"].as_array().ok_or("invalid")?;
    let mut rows = vec![];
    for m in tags["models"].as_array().ok_or("invalid")? {
        let name = m["name"].as_str().ok_or("invalid")?;
        let id = m["digest"].as_str().ok_or("invalid")?;
        let active = loaded
            .iter()
            .find(|v| v["name"] == name && v["digest"] == id);
        let d = &m["details"];
        let local = m["remote_host"].is_null()
            && m["remote_model"].is_null()
            && !name.contains("cloud")
            && d["format"] == "gguf";
        rows.push(json!({"id":id,"name":name,"state":if active.is_some(){"loaded"}else if local{"idle"}else{"unknown"},
 "bytes":m["size"],"detail":d["family"],"params":d["parameter_size"],"quant":d["quantization_level"],
 "memory":active.map(|v|&v["size"]),"vram":active.map(|v|&v["size_vram"])}));
    }
    Ok(Value::Array(rows))
}
fn list(kind: &str) -> Result<Value> {
    if kind == "models" {
        models(&ollama("tags", None)?, &ollama("ps", None)?)
    } else {
        docker_rows(kind)
    }
}
fn allowed(kind: &str, id: &str, state: &str, action: &str) -> bool {
    match kind {
        "containers" if id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()) => matches!(
            (state, action),
            ("running", "stop" | "restart") | ("created" | "exited", "start")
        ),
        "models" => matches!((state, action), ("loaded", "unload") | ("idle", "load")),
        _ => false,
    }
}
#[derive(Debug, PartialEq)]
enum Request<'a> {
    Docker([&'a str; 2]),
    Model(Value),
}
fn prepare<'a>(
    rows: &Value,
    kind: &str,
    id: &'a str,
    name: &str,
    action: &'a str,
) -> Result<Request<'a>> {
    let row = rows
        .as_array()
        .ok_or("invalid")?
        .iter()
        .find(|v| v["id"] == id && v["name"] == name)
        .ok_or("changed")?;
    if !allowed(kind, id, row["state"].as_str().ok_or("invalid")?, action) {
        return Err("changed");
    }
    if kind == "containers" {
        return Ok(Request::Docker([action, id]));
    }
    let keep = if action == "load" {
        json!("5m")
    } else {
        json!(0)
    };
    Ok(Request::Model(
        json!({"model":name,"stream":false,"keep_alive":keep}),
    ))
}

fn change(kind: &str, id: &str, name: &str, action: &str) -> Result<()> {
    let rows = list(kind)?;
    match prepare(&rows, kind, id, name, action)? {
        Request::Docker(args) => {
            if action != "start"
                && docker(
                    &[
                        "container",
                        "inspect",
                        "--format",
                        "{{.HostConfig.AutoRemove}}",
                        id,
                    ],
                    10,
                )?
                .trim()
                    != "false"
            {
                return Err("auto_remove");
            }
            docker(&args, 45)?;
        }
        Request::Model(body) => {
            let result = ollama("generate", Some(body))?;
            if result["done"] != true {
                return Err("failed");
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn inventory(kind: String) -> Result<Value> {
    tauri::async_runtime::spawn_blocking(move || list(&kind))
        .await
        .map_err(|_| "failed")?
}
#[tauri::command]
pub async fn change_state(kind: String, id: String, name: String, action: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || change(&kind, &id, &name, &action))
        .await
        .map_err(|_| "failed")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn requests_revalidate_and_never_send_prompts() {
        let id = "d".repeat(64);
        let rows = json!([{"id":id,"name":"web","state":"running"}]);
        assert_eq!(
            prepare(&rows, "containers", &id, "web", "restart"),
            Ok(Request::Docker(["restart", &id]))
        );
        assert_eq!(
            prepare(&rows, "containers", &id, "renamed", "stop"),
            Err("changed")
        );
        let rows = json!([{"id":"abc","name":"demo","state":"idle"}]);
        assert_eq!(
            prepare(&rows, "models", "abc", "demo", "load"),
            Ok(Request::Model(
                json!({"model":"demo","keep_alive":"5m","stream":false})
            ))
        );
        assert!(prepare(&rows, "models", "abc", "demo", "unload").is_err());
        let rows = json!([{"id":"abc","name":"demo","state":"loaded"}]);
        assert_eq!(
            prepare(&rows, "models", "abc", "demo", "unload"),
            Ok(Request::Model(
                json!({"model":"demo","keep_alive":0,"stream":false})
            ))
        );
    }
    #[test]
    fn container_states() {
        let id = "a".repeat(64);
        assert!(allowed("containers", &id, "running", "stop"));
        assert!(allowed("containers", &id, "exited", "start"));
        assert!(!allowed("containers", "--help", "running", "restart"));
        assert!(!allowed("containers", &id, "running", "start"));
        assert!(!allowed("volumes", &id, "running", "stop"));
        assert!(!allowed("models", &id, "idle", "delete"));
    }
    #[test]
    fn parse_inventory() {
        let rows = parse_rows("containers", "abc\tweb\trunning\tapp:1\t\n").unwrap();
        assert_eq!(rows[0]["name"], "web");
        assert_eq!(rows[0]["extra"], "");
        assert!(parse_rows("images", "bad").is_err());
        assert_eq!(parse_rows("volumes", "").unwrap(), json!([]));
    }
    #[test]
    fn memory_and_digest() {
        let tags = json!({"models":[{"name":"demo","digest":"a","details":{"format":"gguf"}}]});
        let ps = json!({"models":[{"name":"demo","digest":"a","size":15,"size_vram":7}]});
        let rows = models(&tags, &ps).unwrap();
        assert_eq!(rows[0]["vram"], 7);
        assert_eq!(rows[0]["state"], "loaded");
        let stale = json!({"models":[{"name":"demo","digest":"b"}]});
        assert_eq!(models(&tags, &stale).unwrap()[0]["state"], "idle");
    }
}
