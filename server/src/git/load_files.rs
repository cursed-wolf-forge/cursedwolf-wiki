use std::collections::BTreeMap;

use anyhow::{Context, Result};

use super::Git;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TreeFile {
    pub mode: String,
    pub blob: String,
}

/// Every regular file under `folder` in a commit, keyed by path. An empty
/// `folder` means the whole tree.
pub async fn load_files(
    git: &Git,
    commit: &str,
    folder: &str,
) -> Result<BTreeMap<String, TreeFile>> {
    let mut args = vec!["ls-tree", "-r", "-z", "--full-tree", commit];
    if !folder.is_empty() {
        args.extend(["--", folder]);
    }
    let listing = git.call(args).bytes().await?;
    let mut files = BTreeMap::new();
    for entry in listing.split(|byte| *byte == 0).filter(|e| !e.is_empty()) {
        // A name that is not UTF-8 cannot be a page or be linked to.
        let Ok(entry) = std::str::from_utf8(entry) else {
            continue;
        };
        let (meta, path) = entry.split_once('\t').context("bad ls-tree entry")?;
        let mut meta = meta.split(' ');
        let mode = meta.next().context("bad ls-tree entry")?;
        let blob = meta.nth(1).context("bad ls-tree entry")?;
        if mode.starts_with("100") {
            let file = TreeFile {
                mode: mode.to_owned(),
                blob: blob.to_owned(),
            };
            files.insert(path.to_owned(), file);
        }
    }
    Ok(files)
}
