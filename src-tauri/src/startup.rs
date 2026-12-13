use rustix::fs::*;
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
type Result<T> = std::result::Result<T, &'static str>;
const MASK: &str = "[Desktop Entry]\nType=Application\nHidden=true\nX-WusDev-Mask=true\n";
static EDIT: Mutex<()> = Mutex::new(());
#[derive(Serialize)]
pub struct Entry {
    id: String,
    name: String,
    enabled: bool,
    personal: bool,
    protected: bool,
    revision: String,
    #[serde(skip)]
    content: String,
}
fn roots() -> Result<(PathBuf, PathBuf)> {
    let user = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::home_dir().map(|h| h.join(".config")))
        .ok_or("config")?;
    Ok((PathBuf::from("/etc/xdg/autostart"), user.join("autostart")))
}
fn field<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    text.lines()
        .map(str::trim)
        .skip_while(|l| *l != "[Desktop Entry]")
        .skip(1)
        .take_while(|l| !l.starts_with('['))
        .find_map(|l| {
            let (k, v) = l.split_once('=')?;
            (k.trim() == key).then_some(v.trim())
        })
}
fn change(text: &str, enabled: bool) -> String {
    let mut inside = false;
    let mut result = String::new();
    for line in text.lines() {
        let key = line.trim();
        if key.starts_with('[') {
            inside = key == "[Desktop Entry]";
            if inside {
                result.push_str("[Desktop Entry]\n");
                result.push_str(if enabled {
                    "Hidden=false\nX-GNOME-Autostart-enabled=true\n"
                } else {
                    "Hidden=true\nX-GNOME-Autostart-enabled=false\n"
                });
                continue;
            }
        }
        if inside
            && key
                .split_once('=')
                .is_some_and(|(k, _)| matches!(k.trim(), "Hidden" | "X-GNOME-Autostart-enabled"))
        {
            continue;
        }
        result.push_str(line);
        result.push('\n');
    }
    result
}
fn read(path: &Path) -> Option<String> {
    let fd = openat2(
        CWD,
        path,
        OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NONBLOCK,
        Mode::empty(),
        ResolveFlags::NO_SYMLINKS,
    )
    .ok()?;
    let file = fs::File::from(fd);
    let m = file.metadata().ok()?;
    if !m.is_file() || m.len() > 512 * 1024 {
        return None;
    }
    let mut text = String::new();
    file.take(512 * 1024 + 1).read_to_string(&mut text).ok()?;
    Some(text)
}
fn collect(system: &Path, user: &Path) -> Result<Vec<Entry>> {
    let mut all = BTreeMap::new();
    for root in [system, user] {
        let entries = match fs::read_dir(root) {
            Ok(v) => v,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err("denied"),
        };
        for file in entries.flatten() {
            let Ok(id) = file.file_name().into_string() else {
                continue;
            };
            if !id.ends_with(".desktop") || id.starts_with('.') || id.contains(char::is_control) {
                continue;
            }
            all.insert(id, ());
        }
    }
    let mut rows = vec![];
    for id in all.into_keys() {
        let sys = read(&system.join(&id));
        let personal = user.join(&id).symlink_metadata().is_ok();
        let local = read(&user.join(&id));
        if personal && local.is_none() {
            continue;
        }
        let Some(text) = local.as_ref().or(sys.as_ref()) else {
            continue;
        };
        let base = if field(text, "Exec").is_some() {
            text
        } else {
            sys.as_ref().unwrap_or(text)
        };
        if field(base, "Type") != Some("Application") || field(base, "Exec").is_none() {
            continue;
        }
        let mut hash = DefaultHasher::new();
        (&sys, &local).hash(&mut hash);
        let enabled = field(text, "Hidden") != Some("true")
            && field(text, "X-GNOME-Autostart-enabled") != Some("false");
        let protected = [
            "org.gnome.SettingsDaemon.",
            "gnome-keyring",
            "at-spi-",
            "im-launch",
            "nm-applet",
            "xdg-user-dirs",
            "snap-userd",
            "gnome-initial-setup",
            "polkit",
        ]
        .iter()
        .any(|p| id.starts_with(p))
            || field(base, "X-GNOME-Autostart-Phase").is_some()
            || (!personal && !enabled)
            || (personal && text != MASK && field(text, "Exec").is_none());
        rows.push(Entry {
            name: field(base, "Name").unwrap_or(&id).into(),
            id,
            enabled,
            personal,
            protected,
            revision: hash.finish().to_string(),
            content: text.clone(),
        })
    }
    rows.sort_by_key(|r| (r.protected, r.name.to_lowercase()));
    Ok(rows)
}
fn toggle(system: &Path, user: &Path, id: &str, revision: &str) -> Result<()> {
    let row = collect(system, user)?
        .into_iter()
        .find(|r| r.id == id && r.revision == revision && !r.protected)
        .ok_or("changed")?;
    let flags = OFlags::DIRECTORY | OFlags::RDONLY | OFlags::CLOEXEC;
    let config = openat2(
        CWD,
        user.parent().ok_or("config")?,
        flags,
        Mode::empty(),
        ResolveFlags::NO_SYMLINKS,
    )
    .map_err(|_| "denied")?;
    if let Err(e) = mkdirat(&config, "autostart", Mode::RWXU)
        && e != rustix::io::Errno::EXIST
    {
        return Err("denied");
    }
    let dir = openat2(
        &config,
        "autostart",
        flags,
        Mode::empty(),
        ResolveFlags::NO_SYMLINKS,
    )
    .map_err(|_| "denied")?;
    let m = fstat(&dir).map_err(|_| "denied")?;
    if m.st_uid != rustix::process::geteuid().as_raw() || m.st_mode & 2 != 0 {
        return Err("denied");
    }
    if row.personal && row.content == MASK {
        if read(&user.join(id)).as_deref() != Some(MASK) {
            return Err("changed");
        }
        return unlinkat(&dir, id, AtFlags::empty()).map_err(|_| "denied");
    }
    let content = if row.personal {
        change(&row.content, !row.enabled)
    } else {
        MASK.into()
    };
    let temp = format!(".wusdev-{}-{}", std::process::id(), row.revision);
    let fd = openat(
        &dir,
        &temp,
        OFlags::EXCL | OFlags::CREATE | OFlags::WRONLY | OFlags::CLOEXEC,
        Mode::RUSR | Mode::WUSR,
    )
    .map_err(|_| "denied")?;
    let mut file = fs::File::from(fd);
    let result = (|| {
        file.write_all(content.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|_| "denied")?;
        if row.personal && read(&user.join(id)).as_ref() != Some(&row.content) {
            return Err("changed");
        }
        renameat_with(
            &dir,
            &temp,
            &dir,
            id,
            if row.personal {
                RenameFlags::empty()
            } else {
                RenameFlags::NOREPLACE
            },
        )
        .map_err(|_| "changed")
    })();
    if result.is_err() {
        let _ = unlinkat(&dir, &temp, AtFlags::empty());
    }
    result
}
#[tauri::command]
pub async fn startup_list() -> Result<Vec<Entry>> {
    let (system, user) = roots()?;
    collect(&system, &user)
}
#[tauri::command]
pub async fn startup_switch(id: String, revision: String) -> Result<()> {
    let _guard = EDIT.lock().map_err(|_| "busy")?;
    let (system, user) = roots()?;
    toggle(&system, &user, &id, &revision)
}

#[cfg(test)]
mod tests {
    use super::*;
    const RECORD: &str = "[Desktop Entry]\nName=Example\nType=Application\nExec=/usr/bin/example\n[Desktop Action Item]\nHidden=false\n";
    #[test]
    fn preserves_actions() {
        let disabled = change(RECORD, false);
        assert_eq!(field(&disabled, "Hidden"), Some("true"));
        assert!(disabled.ends_with("[Desktop Action Item]\nHidden=false\n"));
        let enabled = change(&disabled, true);
        assert_eq!(field(&enabled, "Exec"), Some("/usr/bin/example"));
        assert_eq!(field(&enabled, "X-GNOME-Autostart-enabled"), Some("true"));
    }
    #[test]
    fn masks_only_in_user_config() {
        let root = std::env::temp_dir().join(format!("wusdev-start-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let sys = root.join("system");
        let user = root.join("autostart");
        fs::create_dir(&sys).unwrap();
        let id = "example.desktop";
        fs::write(sys.join(id), RECORD).unwrap();
        let get = || collect(&sys, &user).unwrap().remove(0);
        let original = get();
        toggle(&sys, &user, id, &original.revision).unwrap();
        assert!(!get().enabled);
        assert!(toggle(&sys, &user, id, &original.revision).is_err());
        assert!(toggle(&sys, &user, "../example.desktop", &get().revision).is_err());
        toggle(&sys, &user, id, &get().revision).unwrap();
        assert!(get().enabled);
        assert!(!user.join(id).exists());
        assert_eq!(fs::read_to_string(sys.join(id)).unwrap(), RECORD);
        std::os::unix::fs::symlink(sys.join(id), user.join(id)).unwrap();
        assert!(collect(&sys, &user).unwrap().is_empty());
        fs::remove_dir_all(root).unwrap();
    }
}
