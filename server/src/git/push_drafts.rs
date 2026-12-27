use std::time::Duration;

use anyhow::Result;

use super::Git;

// The pattern also bounds what --prune may delete.
const DRAFTS: &str = "refs/heads/drafts/*:refs/heads/drafts/*";

pub async fn push_drafts(git: &Git) -> Result<()> {
    git.call(["push", "--quiet", "--prune", "--force", "origin", DRAFTS])
        .timeout(Duration::from_secs(120))
        .bytes()
        .await?;
    Ok(())
}
