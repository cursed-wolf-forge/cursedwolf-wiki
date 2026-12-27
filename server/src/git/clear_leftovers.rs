use std::{fs, path::PathBuf, time::Duration};

use anyhow::Result;

use super::Git;

// A killed Git leaves its lock files, which block every later call, and its
// unfinished objects, which fill the disk.
pub async fn clear_leftovers(git: &Git) -> Result<()> {
    if find_leftovers(git)?.is_empty() {
        return Ok(());
    }
    let Some(_paused) = git.pause(Duration::from_secs(5)).await else {
        tracing::warn!("Git is busy, so its leftover files stay until the next sync");
        return Ok(());
    };
    for path in find_leftovers(git)? {
        tracing::warn!("removing a leftover of a killed Git: {}", path.display());
        match path.is_dir() {
            true => fs::remove_dir_all(path)?,
            false => fs::remove_file(path)?,
        }
    }
    Ok(())
}

fn find_leftovers(git: &Git) -> Result<Vec<PathBuf>> {
    let git_dir = git.work_tree().join(".git");
    let objects = git_dir.join("objects");
    let mut found = list(git_dir.clone(), is_lock)?;
    found.extend(list(objects.clone(), is_unfinished)?);
    for folder in list(objects, |_| true)? {
        if folder.is_dir() {
            found.extend(list(folder, is_unfinished)?);
        }
    }
    let mut folders = vec![git_dir.join("refs")];
    while let Some(folder) = folders.pop() {
        found.extend(list(folder.clone(), is_lock)?);
        folders.extend(list(folder, |_| true)?.into_iter().filter(|p| p.is_dir()));
    }
    Ok(found)
}

fn is_lock(name: &str) -> bool {
    name.ends_with(".lock") || name == "packed-refs.new"
}

fn is_unfinished(name: &str) -> bool {
    name.starts_with("tmp_") || name.starts_with(".tmp-")
}

fn list(folder: PathBuf, matches: impl Fn(&str) -> bool) -> std::io::Result<Vec<PathBuf>> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        // Git removes emptied ref and object folders at any time.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let mut found = Vec::new();
    for entry in entries {
        let entry = entry?;
        if matches(&entry.file_name().to_string_lossy()) {
            found.push(entry.path());
        }
    }
    Ok(found)
}
