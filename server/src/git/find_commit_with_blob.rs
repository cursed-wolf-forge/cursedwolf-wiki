use anyhow::Result;

use super::Git;

/// The commit on `main` that gave `file` the content `blob`.
pub async fn find_commit_with_blob(git: &Git, file: &str, blob: &str) -> Result<Option<String>> {
    let find = format!("--find-object={blob}");
    let output = git
        .call(["log", "--format=%H", &find, "refs/heads/main", "--", file])
        .output()
        .await?;
    let commits = String::from_utf8_lossy(&output.stdout);
    Ok(commits.lines().last().map(str::to_owned))
}
