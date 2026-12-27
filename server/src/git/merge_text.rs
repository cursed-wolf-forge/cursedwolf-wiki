use anyhow::{Result, bail};

use super::{Git, command::stderr_of};

#[derive(Debug, PartialEq, Eq)]
pub enum Merge {
    Clean(String),
    Overlap,
}

/// Three-way merge of two edits made from the same base.
pub async fn merge_text(git: &Git, current: &str, base: &str, edited: &str) -> Result<Merge> {
    let folder = tempfile::tempdir_in(git.state_dir().join("tmp"))?;
    for (name, text) in [("current", current), ("base", base), ("edited", edited)] {
        tokio::fs::write(folder.path().join(name), text).await?;
    }
    let output = git
        .call(["merge-file", "-p", "--quiet"])
        .args_in(folder.path(), ["current", "base", "edited"])
        .output()
        .await?;
    match output.status.code() {
        Some(0) => Ok(Merge::Clean(String::from_utf8(output.stdout)?)),
        Some(1..=127) => Ok(Merge::Overlap),
        _ => bail!("git merge-file failed: {}", stderr_of(&output)),
    }
}
