use rustix::{fd::OwnedFd, fs::*, io::Errno};
use serde::Serialize;
use std::os::unix::ffi::OsStrExt;
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicU8, Ordering::SeqCst},
    },
    time::Instant,
};
use tauri::{State, ipc::Channel};

#[derive(Default)]
pub struct Control(Arc<AtomicU8>);
#[derive(Default, Serialize, Clone)]
struct Group {
    files: u64,
    bytes: u64,
    skipped: u64,
}
#[derive(Default, Serialize, Clone)]
pub struct Report {
    groups: [Group; 13],
    seen: u64,
    skipped: u64,
    ms: u128,
    step: usize,
    cancelled: bool,
    direct: Vec<(String, u64)>,
    folders: Vec<(String, u64, u64)>,
    largest: Vec<(u64, String)>,
}

fn category(path: &Path) -> Option<usize> {
    [
        (".cache/thumbnails", 1),
        (".cache/pip", 8),
        (".cache/google-chrome", 6),
        (".cache/chromium", 6),
        (".cache/mozilla", 6),
        (".cache/BraveSoftware", 6),
        (".cache/microsoft-edge", 6),
        ("snap/firefox/common/.cache/mozilla", 6),
        ("snap/chromium/common/.cache/chromium", 6),
        (".cache", 0),
        (".local/share/Trash", 3),
        (".npm/_cacache", 7),
        (".gradle/caches", 9),
        (".cargo/registry/cache", 10),
        (".local/share/docker/buildkit", 11),
        (".docker/buildx/cache", 11),
    ]
    .into_iter()
    .find_map(|(prefix, i)| path.starts_with(prefix).then_some(i))
}
#[derive(Default)]
struct Usage(std::collections::BTreeMap<String, (u64, u64)>);
impl Usage {
    fn add(&mut self, path: &Path, bytes: u64) {
        let key = if path.components().nth(1).is_some() {
            path.iter().next().unwrap().to_string_lossy()
        } else {
            std::borrow::Cow::Borrowed("")
        };
        let row = self.0.entry(key.into_owned()).or_default();
        row.0 += bytes;
        row.1 += 1;
    }
    fn sorted(self) -> Vec<(String, u64, u64)> {
        let mut rows: Vec<_> = self
            .0
            .into_iter()
            .map(|(name, (bytes, count))| (name, bytes, count))
            .collect();
        rows.sort_by_key(|r| std::cmp::Reverse(r.1));
        rows
    }
}
struct Walker {
    direct: Vec<(String, u64)>,
    usage: Usage,
    state: Arc<AtomicU8>,
    channel: Channel<Report>,
    start: Instant,
    last: Instant,
    report: Report,
}
impl Walker {
    fn skip(&mut self, id: Option<usize>) {
        self.report.skipped += 1;
        if let Some(i) = id {
            self.report.groups[i].skipped += 1
        }
    }
    fn visit(&mut self, fd: OwnedFd, path: &mut PathBuf, group: Option<usize>, depth: u32) {
        let Ok(mut entries) = Dir::read_from(&fd) else {
            return self.skip(group);
        };
        while self.state.load(SeqCst) == 1 {
            let Some(item) = entries.read() else { break };
            let Ok(entry) = item else {
                self.skip(group);
                break;
            };
            if self.last.elapsed().as_millis() >= 180 {
                self.report.ms = self.start.elapsed().as_millis();
                if self.channel.send(self.report.clone()).is_err() {
                    self.state.store(2, SeqCst);
                    break;
                }
                self.last = Instant::now();
            }
            let name = entry.file_name();
            if matches!(name.to_bytes(), b"." | b"..") {
                continue;
            }
            path.push(std::ffi::OsStr::from_bytes(name.to_bytes()));
            let id = group.or_else(|| category(path));
            match statat(&fd, name, AtFlags::SYMLINK_NOFOLLOW) {
                Ok(s) => match FileType::from_raw_mode(s.st_mode) {
                    FileType::Directory => {
                        if depth >= 100 {
                            self.skip(id)
                        } else {
                            match openat2(
                                &fd,
                                name,
                                OFlags::DIRECTORY | OFlags::CLOEXEC | OFlags::RDONLY,
                                Mode::empty(),
                                ResolveFlags::NO_SYMLINKS | ResolveFlags::NO_XDEV,
                            ) {
                                Ok(child) => self.visit(child, path, group, depth + 1),
                                Err(_) => self.skip(id),
                            }
                        }
                    }
                    FileType::RegularFile => {
                        self.report.seen += 1;
                        let bytes = s.st_size as u64;
                        if group.is_none() {
                            if depth == 0 {
                                self.direct.push((path.display().to_string(), bytes));
                            }
                            self.usage.add(path, bytes)
                        }
                        if let Some(i) = id.or_else(|| (bytes >= 100 * 1024 * 1024).then_some(12)) {
                            let g = &mut self.report.groups[i];
                            g.files += 1;
                            g.bytes += bytes;
                            if i == 12 {
                                let list = &mut self.report.largest;
                                list.push((bytes, path.display().to_string()));
                                list.sort_unstable_by_key(|a| std::cmp::Reverse(a.0));
                                list.truncate(20);
                            }
                        }
                    }
                    _ => {}
                },
                Err(_) => self.skip(id),
            }
            path.pop();
        }
    }
    fn run(mut self, home: PathBuf) -> Report {
        for (step, (root, id)) in [
            (home, None),
            ("/tmp".into(), Some(2)),
            ("/var/tmp".into(), Some(2)),
            ("/var/cache/apt/archives".into(), Some(4)),
            ("/var/log/journal".into(), Some(5)),
            ("/run/log/journal".into(), Some(5)),
            ("/var/lib/docker/buildkit".into(), Some(11)),
        ]
        .into_iter()
        .enumerate()
        {
            if self.state.load(SeqCst) != 1 {
                break;
            }
            self.report.step = step;
            match openat2(
                CWD,
                &root,
                OFlags::DIRECTORY | OFlags::CLOEXEC | OFlags::RDONLY,
                Mode::empty(),
                ResolveFlags::NO_SYMLINKS,
            ) {
                Ok(fd) => self.visit(fd, &mut PathBuf::new(), id, 0),
                Err(Errno::NOENT) => {}
                Err(_) => self.skip(id),
            }
        }
        self.finish()
    }
    fn finish(mut self) -> Report {
        self.report.direct = self.direct;
        self.report.ms = self.start.elapsed().as_millis();
        self.report.folders = self.usage.sorted();
        self.report.cancelled = self.state.load(SeqCst) == 2;
        self.report
    }
}
fn open_folder(home: &Path, folder: &str) -> Result<OwnedFd, String> {
    if folder.is_empty() || folder.split('/').any(|s| matches!(s, "" | "." | "..")) {
        return Err("invalid path".into());
    }
    let flags = OFlags::DIRECTORY | OFlags::RDONLY | OFlags::CLOEXEC;
    let root = openat2(CWD, home, flags, Mode::empty(), ResolveFlags::NO_SYMLINKS)
        .map_err(|e| e.to_string())?;
    openat2(
        &root,
        folder,
        flags,
        Mode::empty(),
        ResolveFlags::BENEATH | ResolveFlags::NO_SYMLINKS | ResolveFlags::NO_XDEV,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cancel(control: State<Control>) {
    let _ = control.0.compare_exchange(1, 2, SeqCst, SeqCst);
}
#[tauri::command]
pub async fn start(
    control: State<'_, Control>,
    folder: Option<String>,
    channel: Channel<Report>,
) -> Result<Report, String> {
    let home = std::env::home_dir()
        .filter(|p| {
            p.starts_with("/home")
                && p.components().count() > 2
                && !p.components().any(|c| c == std::path::Component::ParentDir)
        })
        .ok_or("HOME")?;
    let state = control.0.clone();
    state
        .compare_exchange(0, 1, SeqCst, SeqCst)
        .map_err(|_| "busy")?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut walker = Walker {
            direct: Vec::new(),
            usage: Usage::default(),
            state,
            channel,
            start: Instant::now(),
            last: Instant::now(),
            report: Report::default(),
        };
        if let Some(relative) = folder {
            let fd = if relative.is_empty() {
                openat2(
                    CWD,
                    &home,
                    OFlags::DIRECTORY | OFlags::RDONLY | OFlags::CLOEXEC,
                    Mode::empty(),
                    ResolveFlags::NO_SYMLINKS,
                )
                .map_err(|e| e.to_string())?
            } else {
                open_folder(&home, &relative)?
            };
            walker.visit(fd, &mut PathBuf::new(), None, 0);
            Ok(walker.finish())
        } else {
            Ok(walker.run(home))
        }
    })
    .await;
    control.0.store(0, SeqCst);
    result.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folder_boundary() {
        let home = std::env::temp_dir().join(format!("wus-disk-{}", std::process::id()));
        std::fs::create_dir(&home).unwrap();
        std::fs::create_dir(home.join("folder")).unwrap();
        std::os::unix::fs::symlink("/proc", home.join("folder/link")).unwrap();
        assert!(open_folder(&home, "folder").is_ok());
        for path in [
            "/sys",
            "../",
            "folder/../folder",
            "folder/link",
            "folder/link/self",
            "folder//child",
        ] {
            assert!(open_folder(&home, path).is_err());
        }
        std::fs::remove_file(home.join("folder/link")).unwrap();
        std::fs::remove_dir(home.join("folder")).unwrap();
        std::fs::remove_dir(home).unwrap();
    }
    #[test]
    fn aggregate_home() {
        let mut u = Usage::default();
        for (path, n) in [("a/b", 4), ("a/c/d", 3), ("file", 6), (".cache/x", 1)] {
            u.add(Path::new(path), n)
        }
        assert_eq!(
            u.sorted(),
            vec![
                ("a".into(), 7, 2),
                ("".into(), 6, 1),
                (".cache".into(), 1, 1)
            ]
        );
    }
    #[test]
    fn groups() {
        assert_eq!(category(Path::new(".cache/pip/http")), Some(8));
        assert_eq!(category(Path::new(".cache/pipeline")), Some(0));
        assert_eq!(category(Path::new("projects/cache")), None);
    }

    #[test]
    fn ignores_symlinks_and_stops_on_cancel() {
        use std::{fs, os::unix::fs::symlink};
        let root = std::env::temp_dir().join(format!("wus-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        fs::write(root.join("sample"), b"test").unwrap();
        symlink("sample", root.join("link")).unwrap();
        symlink(".", root.join("loop")).unwrap();
        let mut walker = Walker {
            direct: Vec::new(),
            usage: Usage::default(),
            state: Arc::new(AtomicU8::new(1)),
            channel: Channel::new(|_| Ok(())),
            start: Instant::now(),
            last: Instant::now(),
            report: Report::default(),
        };
        for status in [1, 2] {
            walker.state.store(status, SeqCst);
            let fd = open(&root, OFlags::DIRECTORY | OFlags::RDONLY, Mode::empty()).unwrap();
            walker.visit(fd, &mut PathBuf::new(), Some(2), 0);
            assert_eq!(walker.report.seen, 1);
            assert_eq!(walker.report.groups[2].bytes, 4);
            assert_eq!(walker.report.skipped, 0);
        }
        for file in ["sample", "link", "loop"] {
            fs::remove_file(root.join(file)).unwrap();
        }
        fs::remove_dir(root).unwrap();
    }
}
