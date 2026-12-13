use super::*;
use std::hash::{DefaultHasher, Hash, Hasher};

// Only complete download caches. Avoid package stores, project trees and build outputs.
const ROOTS: [(&str, &str, &str); 6] = [
    ("npm", ".npm", "_cacache"),
    ("pip", ".cache/pip", "http-v2"),
    ("pip", ".cache/pip", "http"),
    ("pip", ".cache/pip", "wheels"),
    ("Gradle", ".gradle/caches/modules-2", "files-2.1"),
    ("Cargo", ".cargo/registry", "cache"),
];
fn check(s: &Stat) -> io::Result<()> {
    let user = unsafe { libc::geteuid() };
    let group = unsafe { libc::getegid() };
    if s.st_uid != user || s.st_mode & 2 != 0 || (s.st_mode & 0o020 != 0 && s.st_gid != group) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    Ok(())
}
fn child(fd: &OwnedFd, name: &str) -> io::Result<OwnedFd> {
    let child = openat2(
        fd,
        name,
        OFlags::RDONLY | OFlags::DIRECTORY | OFlags::CLOEXEC,
        Mode::empty(),
        ResolveFlags::NO_SYMLINKS | ResolveFlags::NO_XDEV | ResolveFlags::BENEATH,
    )?;
    check(&fstat(&child)?)?;
    Ok(child)
}
pub(super) fn parent(home: &Path, folder: &str) -> io::Result<OwnedFd> {
    let mut fd = openat2(
        CWD,
        home,
        OFlags::RDONLY | OFlags::DIRECTORY | OFlags::CLOEXEC,
        Mode::empty(),
        ResolveFlags::NO_SYMLINKS,
    )?;
    for part in folder.split('/') {
        fd = child(&fd, part)?
    }
    Ok(fd)
}
#[derive(Default)]
struct Tree {
    files: u64,
    bytes: u64,
    hash: DefaultHasher,
}
impl Tree {
    fn walk(&mut self, fd: &OwnedFd, depth: usize) -> io::Result<()> {
        if depth > 48 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let before = stamp(&fstat(fd)?);
        for entry in Dir::read_from(fd)? {
            let entry = entry?;
            let name = entry
                .file_name()
                .to_str()
                .map_err(|_| io::ErrorKind::InvalidData)?;
            if matches!(name, "." | "..") {
                continue;
            }
            if matches!(
                name,
                ".git"
                    | "node_modules"
                    | "package.json"
                    | "Cargo.toml"
                    | "pyproject.toml"
                    | "build.gradle"
            ) || [".db", ".sqlite", ".sqlite3", ".safetensors"]
                .iter()
                .any(|ext| name.ends_with(ext))
            {
                return Err(io::ErrorKind::InvalidData.into());
            }
            let st = statat(fd, name, AtFlags::SYMLINK_NOFOLLOW)?;
            check(&st)?;
            (depth, name, stamp(&st), st.st_size).hash(&mut self.hash);
            match FileType::from_raw_mode(st.st_mode) {
                FileType::Directory => self.walk(&child(fd, name)?, depth + 1)?,
                FileType::RegularFile if st.st_nlink == 1 => {
                    self.files += 1;
                    self.bytes += st.st_size as u64
                }
                _ => return Err(io::ErrorKind::InvalidData.into()),
            }
        }
        if stamp(&fstat(fd)?) != before {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(())
    }
}
fn snapshot(fd: &OwnedFd, name: &str) -> io::Result<(Stat, Tree)> {
    let root = child(fd, name)?;
    let st = fstat(&root)?;
    let mut tree = Tree::default();
    tree.walk(&root, 0)?;
    Ok((st, tree))
}
pub(super) fn verify(fd: &OwnedFd, name: &str, item: &Item) -> io::Result<()> {
    let (s, tree) = snapshot(fd, name)?;
    if stamp(&s) != item.stamp
        || item.digest != tree.hash.finish()
        || tree.files != item.files
        || tree.bytes != item.bytes
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(())
}
pub(super) fn preview(home: &Path, restore: bool) -> io::Result<Plan> {
    let mut plan = Plan {
        restore,
        ..Default::default()
    };
    for (tool, folder, name) in ROOTS {
        let mut item = Item {
            tool: tool.into(),
            folder: folder.into(),
            name: name.into(),
            ..Default::default()
        };
        let result = if restore {
            dir(home, &format!("{TRASH}/files"), false).and_then(|fd| snapshot(&fd, &item.stored()))
        } else {
            parent(home, folder).and_then(|fd| snapshot(&fd, name))
        };
        match result {
            Ok((s, tree)) if tree.files > 0 => {
                item.stamp = stamp(&s);
                item.digest = tree.hash.finish();
                item.files = tree.files;
                item.bytes = tree.bytes;
                plan.items.push(item)
            }
            Ok(_) => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(_) => plan.skipped += 1,
        }
    }
    plan.items.sort_by_key(|i| std::cmp::Reverse(i.bytes));
    Ok(plan)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, os::unix::fs::symlink};
    struct Home(PathBuf);
    impl Home {
        fn new(tag: &str) -> Self {
            let p = std::env::temp_dir().join(format!("wus-dev-{tag}-{}", std::process::id()));
            fs::create_dir(&p).unwrap();
            for (_, folder, name) in ROOTS {
                let path = p.join(folder).join(name).join("nested");
                fs::create_dir_all(&path).unwrap();
                fs::write(path.join("archive"), b"data").unwrap();
            }
            Self(p)
        }
    }
    impl Drop for Home {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap()
        }
    }
    #[test]
    fn caches_round_trip_without_overwrite() {
        let home = Home::new("restore");
        let p = &home.0;
        let plan = preview(p, false).unwrap();
        assert_eq!(plan.items.len(), 6);
        for item in plan.items {
            assert_eq!((item.files, item.bytes), (1, 4));
            transfer(p, &item, false).unwrap();
        }
        assert!(preview(p, false).unwrap().items.is_empty());
        let plan = preview(p, true).unwrap();
        assert_eq!(plan.items.len(), 6);
        for item in plan.items {
            let path = p.join(&item.folder).join(&item.name);
            fs::create_dir(&path).unwrap();
            assert!(transfer(p, &item, true).is_err());
            fs::remove_dir(&path).unwrap();
            transfer(p, &item, true).unwrap();
            assert_eq!(fs::read(path.join("nested/archive")).unwrap(), b"data");
        }
    }
    #[test]
    fn excludes_changed_and_unsafe_trees() {
        let home = Home::new("changed");
        let p = &home.0;
        let plan = preview(p, false).unwrap();
        let npm = plan.items.iter().find(|i| i.tool == "npm").unwrap();
        let path = p.join(".npm/_cacache/nested");
        fs::write(path.join("archive"), b"changed").unwrap();
        assert!(transfer(p, npm, false).is_err());
        symlink("/proc", path.join("link")).unwrap();
        fs::write(p.join(".cache/pip/http/data.db"), b"db").unwrap();
        fs::create_dir(p.join(".cargo/registry/cache/.git")).unwrap();
        let plan = preview(p, false).unwrap();
        assert_eq!(plan.skipped, 3);
        assert_eq!(plan.items.len(), 3);
        assert!(path.exists());
    }
}
