use anyhow::Result;

use super::Git;

pub async fn repack(git: &Git) -> Result<()> {
    git.call(["repack", "-d", "--quiet", "--geometric=2"])
        .bytes()
        .await?;
    Ok(())
}
