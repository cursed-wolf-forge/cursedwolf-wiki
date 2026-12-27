use anyhow::Result;

use super::Git;

pub async fn load_config(git: &Git, key: &str) -> Result<Option<String>> {
    let output = git.call(["config", "--get", key]).output().await?;
    let value = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    Ok((output.status.success() && !value.is_empty()).then_some(value))
}
