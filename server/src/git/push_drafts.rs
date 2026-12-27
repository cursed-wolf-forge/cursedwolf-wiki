use std::{collections::BTreeSet, time::Duration};

use anyhow::{Result, bail, ensure};

use super::{Git, command::stderr_of};

/// One draft branch to make equal `commit` on the remote, or to delete there.
#[derive(Debug, Clone)]
pub struct DraftPush {
    pub branch: String,
    pub commit: Option<String>,
}

/// Pushes draft branches by force. Fails unless every one was accepted.
pub async fn push_drafts(git: &Git, pushes: &[DraftPush]) -> Result<()> {
    let mut refspecs = BTreeSet::new();
    for push in pushes {
        ensure!(
            push.branch.starts_with("drafts/"),
            "only drafts may be forced"
        );
        refspecs.insert(match &push.commit {
            Some(commit) => format!("+{commit}:refs/heads/{}", push.branch),
            None => format!(":refs/heads/{}", push.branch),
        });
    }
    let output = git
        .call(["push", "--porcelain", "origin"])
        .args(refspecs)
        .timeout(Duration::from_secs(120))
        .output()
        .await?;
    if !output.status.success() {
        bail!("git push of drafts failed: {}", stderr_of(&output));
    }
    Ok(())
}
