use anyhow::Result;

use super::Git;

pub async fn set_config(git: &Git, key: &str, value: &str) -> Result<()> {
    git.call(["config", "--local", "--replace-all", key, value])
        .bytes()
        .await?;
    Ok(())
}
