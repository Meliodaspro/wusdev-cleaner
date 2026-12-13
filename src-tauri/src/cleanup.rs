mod developer;
// UI selections are indices into a one-use backend snapshot, never paths.
use rustix::{fd::OwnedFd, fs::*, io::Errno};
use serde::Serialize;
use std::{
    fs::File,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::State;

const SIZES: [&str; 4] = ["normal", "large", "x-large", "xx-large"];
const TRASH: &str = ".local/share/Trash";
#[derive(Default, Clone)]
pub struct Plans(Arc<Mutex<Plan>>);
#[derive(Default, Serialize)]
struct Plan {
    token: u64,
    restore: bool,
    items: Vec<Item>,
    skipped: usize,
}
#[derive(Default, Serialize)]
struct Item {
    tool: String,
    files: u64,
    #[serde(skip)]
    digest: u64,
    folder: String,
    name: String,
    bytes: u64,
    #[serde(skip)]
    stamp: (u64, u64, i64, u64),
}
#[derive(Default, Serialize)]
pub struct Outcome {
    moved: usize,
    bytes: u64,
    skipped: usize,
}

impl Item {
    fn parent(&self) -> String {
        if self.tool.is_empty() {
            cache(&self.folder)
        } else {
            self.folder.clone()
        }
    }
    fn stored(&self) -> String {
        if self.tool.is_empty() {
            format!("wusdev_{}_{}", self.folder, self.name)
        } else {
            format!("wusdev_dev_{}_{}", self.tool, self.name)
        }
    }
}
fn home() -> Result<PathBuf, String> {
    let path = std::env::home_dir().ok_or("HOME")?;
    if !path.starts_with("/home")
        || path.components().count() < 3
        || path
            .components()
            .any(|c| c == std::path::Component::ParentDir)
    {
        return Err("HOME".into());
    }
    for (key, default) in [
        ("XDG_CACHE_HOME", ".cache"),
        ("XDG_DATA_HOME", ".local/share"),
    ] {
        if let Some(value) = std::env::var_os(key)
            && !value.is_empty()
            && value != path.join(default)
        {
            return Err("XDG".into());
        }
    }
    Ok(path)
}
fn dir(home: &Path, relative: &str, create: bool) -> io::Result<OwnedFd> {
    let flags = OFlags::DIRECTORY | OFlags::RDONLY | OFlags::CLOEXEC;
    let mut fd = openat2(CWD, home, flags, Mode::empty(), ResolveFlags::NO_SYMLINKS)?;
    for part in relative.split('/') {
        if create
            && let Err(e) = mkdirat(&fd, part, Mode::RWXU)
            && e != Errno::EXIST
        {
            return Err(e.into());
        }
        fd = openat2(
            &fd,
            part,
            flags,
            Mode::empty(),
            ResolveFlags::NO_SYMLINKS | ResolveFlags::NO_XDEV,
        )?;
        let st = fstat(&fd)?;
        if st.st_uid != unsafe { libc::geteuid() } || st.st_mode & 0o022 != 0 {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
    }
    Ok(fd)
}
fn valid(name: &str) -> bool {
    name.strip_suffix(".png")
        .is_some_and(|hash| hash.len() == 32 && hash.bytes().all(|b| b.is_ascii_hexdigit()))
}
fn inspect(fd: &OwnedFd, name: &str) -> io::Result<Stat> {
    let s = statat(fd, name, AtFlags::SYMLINK_NOFOLLOW)?;
    if !FileType::from_raw_mode(s.st_mode).is_file()
        || s.st_nlink != 1
        || s.st_uid != unsafe { libc::geteuid() }
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(s)
}
fn stamp(s: &Stat) -> (u64, u64, i64, u64) {
    (s.st_dev, s.st_ino, s.st_ctime, s.st_ctime_nsec)
}
fn cache(folder: &str) -> String {
    format!(".cache/thumbnails/{folder}")
}
fn preview(home: &Path, restore: bool) -> io::Result<Plan> {
    let mut plan = Plan {
        restore,
        ..Default::default()
    };
    let roots = if restore {
        vec![("", "files".to_string())]
    } else {
        SIZES.map(|f| (f, cache(f))).to_vec()
    };
    for (size, path) in roots {
        let root = if restore {
            format!("{TRASH}/{path}")
        } else {
            path
        };
        let fd = match dir(home, &root, false) {
            Ok(fd) => fd,
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(_) => {
                plan.skipped += 1;
                continue;
            }
        };
        for entry in Dir::read_from(&fd)? {
            let entry = entry?;
            let Ok(raw) = entry.file_name().to_str() else {
                continue;
            };
            let (folder, name) = if restore {
                let Some((f, n)) = raw.strip_prefix("wusdev_").and_then(|v| v.split_once('_'))
                else {
                    continue;
                };
                if !SIZES.contains(&f) {
                    continue;
                }
                (f, n)
            } else {
                (size, raw)
            };
            if !valid(name) {
                continue;
            }
            let Ok(s) = inspect(&fd, raw) else {
                plan.skipped += 1;
                continue;
            };
            plan.items.push(Item {
                folder: folder.into(),
                name: name.into(),
                bytes: s.st_size as u64,
                stamp: stamp(&s),
                files: 1,
                ..Default::default()
            });
        }
    }
    plan.items.sort_by_key(|i| std::cmp::Reverse(i.bytes));
    Ok(plan)
}
fn metadata(home: &Path, item: &Item) -> io::Result<String> {
    let path = home.join(item.parent()).join(&item.name);
    let mut escaped = String::new();
    for &b in path.as_os_str().as_encoded_bytes() {
        if b.is_ascii_alphanumeric() || b"/-._~".contains(&b) {
            escaped.push(b as char)
        } else {
            escaped.push_str(&format!("%{b:02X}"))
        }
    }
    // localtime_r writes to a caller-owned buffer.
    let t = unsafe {
        let now = libc::time(std::ptr::null_mut());
        let mut out = std::mem::zeroed();
        if libc::localtime_r(&now, &mut out).is_null() {
            return Err(io::Error::last_os_error());
        }
        out
    };
    Ok(format!(
        "[Trash Info]\nPath={escaped}\nDeletionDate={:04}-{:02}-{:02}T{:02}:{:02}:{:02}\n",
        t.tm_year + 1900,
        t.tm_mon + 1,
        t.tm_mday,
        t.tm_hour,
        t.tm_min,
        t.tm_sec
    ))
}
fn transfer(home: &Path, item: &Item, restore: bool) -> io::Result<()> {
    let trash = dir(home, &format!("{TRASH}/files"), !restore)?;
    let info = dir(home, &format!("{TRASH}/info"), !restore)?;
    let source = if item.tool.is_empty() {
        dir(home, &item.parent(), restore)?
    } else {
        developer::parent(home, &item.folder)?
    };
    let stored = item.stored();
    let sidecar = format!("{stored}.trashinfo");
    let (from, old, to, new) = if restore {
        (&trash, &stored, &source, &item.name)
    } else {
        (&source, &item.name, &trash, &stored)
    };
    if !item.tool.is_empty() {
        developer::verify(from, old, item)?;
    } else {
        let s = inspect(from, old)?;
        if stamp(&s) != item.stamp || s.st_size as u64 != item.bytes {
            return Err(io::ErrorKind::InvalidData.into());
        }
    }
    if restore {
        inspect(&info, &sidecar)?;
        let file = File::from(openat(
            &info,
            &sidecar,
            OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
            Mode::empty(),
        )?);
        let mut text = String::new();
        file.take(16384).read_to_string(&mut text)?;
        let expected = metadata(home, item)?;
        if !text.starts_with(expected.split_once("DeletionDate=").unwrap().0) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        renameat_with(from, old, to, new, RenameFlags::NOREPLACE)?;
        let _ = unlinkat(&info, &sidecar, AtFlags::empty());
    } else {
        let data = metadata(home, item)?;
        let mut file = File::from(openat(
            &info,
            &sidecar,
            OFlags::CREATE | OFlags::EXCL | OFlags::WRONLY | OFlags::CLOEXEC,
            Mode::RUSR | Mode::WUSR,
        )?);
        let result = file
            .write_all(data.as_bytes())
            .and_then(|_| file.sync_all())
            .and_then(|_| {
                if stamp(&statat(from, old, AtFlags::SYMLINK_NOFOLLOW)?) != item.stamp {
                    return Err(io::ErrorKind::InvalidData.into());
                }
                Ok(renameat_with(from, old, to, new, RenameFlags::NOREPLACE)?)
            });
        if result.is_err() {
            let _ = unlinkat(&info, &sidecar, AtFlags::empty());
        }
        result?;
    }
    Ok(())
}
#[tauri::command]
pub async fn cleanup_preview(
    plans: State<'_, Plans>,
    restore: bool,
    developer: Option<bool>,
) -> Result<serde_json::Value, String> {
    let home = home()?;
    let token = {
        let mut current = plans.0.lock().map_err(|_| "busy")?;
        current.items.clear();
        current.token += 1;
        current.token
    };
    let mut plan = tauri::async_runtime::spawn_blocking(move || {
        if developer.unwrap_or(false) {
            developer::preview(&home, restore)
        } else {
            preview(&home, restore)
        }
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?;
    let mut current = plans.0.lock().map_err(|_| "busy")?;
    if current.token != token {
        return Err("expired".into());
    }
    plan.token = token;
    *current = plan;
    serde_json::to_value(&*current).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn cleanup_apply(
    plans: State<'_, Plans>,
    token: u64,
    selected: Vec<usize>,
) -> Result<Outcome, String> {
    let home = home()?;
    let (restore, items) = {
        let mut current = plans.0.lock().map_err(|_| "busy")?;
        if token != current.token
            || selected.is_empty()
            || selected.iter().any(|&i| i >= current.items.len())
        {
            return Err("expired".into());
        }
        current.token += 1;
        (current.restore, std::mem::take(&mut current.items))
    };
    tauri::async_runtime::spawn_blocking(move || {
        let mut result = Outcome::default();
        for i in selected
            .into_iter()
            .collect::<std::collections::BTreeSet<_>>()
        {
            let item = &items[i];
            if transfer(&home, item, restore).is_ok() {
                result.moved += 1;
                result.bytes += item.bytes
            } else {
                result.skipped += 1
            }
        }
        result
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, os::unix::fs::symlink};
    const NAME: &str = "0123456789abcdef0123456789abcdef.png";
    struct Temp(PathBuf);
    impl Temp {
        fn new(id: &str) -> Self {
            let p = std::env::temp_dir().join(format!("wusdev {id}-{}", std::process::id()));
            fs::create_dir(&p).unwrap();
            dir(&p, &cache("normal"), true).unwrap();
            fs::write(p.join(cache("normal")).join(NAME), b"example").unwrap();
            Self(p)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap()
        }
    }
    #[test]
    fn round_trip_and_no_overwrite() {
        let temp = Temp::new("restore");
        let home = &temp.0;
        let src = home.join(cache("normal")).join(NAME);
        let plan = preview(home, false).unwrap();
        assert_eq!(plan.items.len(), 1);
        transfer(home, &plan.items[0], false).unwrap();
        assert!(!src.exists());
        let sidecar = home.join(format!("{TRASH}/info/wusdev_normal_{NAME}.trashinfo"));
        let info = fs::read_to_string(&sidecar).unwrap();
        assert!(info.contains("wusdev%20restore-") && info.contains("DeletionDate="));
        let restore = preview(home, true).unwrap();
        fs::write(&src, b"new").unwrap();
        assert!(transfer(home, &restore.items[0], true).is_err());
        assert_eq!(fs::read(&src).unwrap(), b"new");
        fs::remove_file(&src).unwrap();
        transfer(home, &restore.items[0], true).unwrap();
        assert_eq!(fs::read(&src).unwrap(), b"example");
        assert!(!sidecar.exists());
    }
    #[test]
    fn reject_changes_and_links() {
        let temp = Temp::new("changed");
        let home = &temp.0;
        let src = home.join(cache("normal")).join(NAME);
        let plan = preview(home, false).unwrap();
        fs::write(&src, b"modified").unwrap();
        assert!(transfer(home, &plan.items[0], false).is_err());
        fs::remove_file(&src).unwrap();
        symlink("/proc/self/status", &src).unwrap();
        symlink("normal", home.join(cache("large"))).unwrap();
        assert!(preview(home, false).unwrap().items.is_empty());
        assert!(transfer(home, &plan.items[0], false).is_err());
        assert!(!valid("../other.png"));
    }
}
