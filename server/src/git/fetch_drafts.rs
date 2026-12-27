use std::time::Duration;

use anyhow::Result;

use super::Git;

/// Brings in every draft branch and forgets the ones deleted on the remote.
pub async fn fetch_drafts(git: &Git) -> Result<()> {
    git.call([
        "fetch",
        "--quiet",
        "--prune",
        "--no-tags",
        "--no-write-fetch-head",
        "origin",
        "+refs/heads/drafts/*:refs/remotes/origin/drafts/*",
    ])
    .timeout(Duration::from_secs(60))
    .bytes()
    .await?;
    Ok(())
}
