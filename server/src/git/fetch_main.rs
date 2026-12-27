use std::time::Duration;

use anyhow::Result;

use super::Git;

/// Fetches `main` and returns the remote's commit.
pub async fn fetch_main(git: &Git) -> Result<String> {
    git.call([
        "fetch",
        "--quiet",
        "--no-tags",
        "--no-write-fetch-head",
        "origin",
        "+refs/heads/main:refs/remotes/origin/main",
    ])
    .timeout(Duration::from_secs(20))
    .bytes()
    .await?;
    git.call(["rev-parse", "--verify", "refs/remotes/origin/main^{commit}"])
        .text()
        .await
}
