use anyhow::{Result, bail};

use super::{Git, command::stderr_of};

pub async fn is_ancestor(git: &Git, older: &str, newer: &str) -> Result<bool> {
    let output = git
        .call(["merge-base", "--is-ancestor", older, newer])
        .output()
        .await?;
    match output.status.code() {
        Some(0) => Ok(true),
        Some(1) => Ok(false),
        _ => bail!("git merge-base failed: {}", stderr_of(&output)),
    }
}
